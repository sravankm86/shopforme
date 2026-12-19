#!/usr/bin/env python3
"""Deterministic, storage-agnostic wardrobe ops CLI for agents (stdlib only).

Subcommands (work on normalized snapshots today, Airtable via --base, and
Postgres once a PostgresStore adapter is wired):
  capacity      Exact per-piece and per-layer remaining capacity upper bounds
  preflight     Validate candidate outfits before writing (tags, weather, caps, dupes, rejects)
  dedupe        Cross-status duplicate check before adding a wardrobe/watchlist item
  export-check  Verify live Airtable base readiness for migration to schema/postgres.sql
"""
import argparse
import collections
import json
import os
import re
import sys
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "setup"))

from audit import LAYERS, audit  # noqa: E402
from repeat_caps import category_exempt, resolve_repeat_caps  # noqa: E402

CANONICAL_CATEGORIES = frozenset({
    "Shirts", "Sweaters", "Pants", "Shorts", "Outerwear",
    "One-pieces", "Sets", "Shoes", "Accessories",
})
CANONICAL_STATUSES = frozenset({
    "", "Unconfirmed", "Kept", "Return started", "Returned",
    "Worn out", "Outgrown", "Passed on", "Out of style",
})
SOLE_OWNER_TABLES = ("Outfits", "Rules", "Budget Rules", "Styling Preferences", "Gaps")
TRACKING_PARAMS = frozenset({
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "fbclid", "gclid", "mc_cid", "mc_eid", "ref", "ref_", "srsltid",
})


def normalize_url(url):
    if not url:
        return ""
    text = str(url).strip()
    if not text:
        return ""
    parts = urlsplit(text)
    if not parts.netloc:
        return text.lower().rstrip("/")
    kept = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=False)
            if k.lower() not in TRACKING_PARAMS]
    path = re.sub(r"/+$", "", parts.path) or "/"
    return urlunsplit((parts.scheme.lower() or "https", parts.netloc.lower(), path, urlencode(sorted(kept)), ""))


def _norm_token(value):
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def compute_capacity(snapshot, scenario=None):
    """Return exact per-piece remaining capacity plus layer/weather upper bounds."""
    report = audit(snapshot)
    pieces = {p["id"]: p for p in snapshot["pieces"]}
    raw_cap = report["per_piece_remaining_upper_bound"]
    scenarios = [scenario] if scenario else sorted(raw_cap.keys())
    summary = {}
    for occ in scenarios:
        occ_cap = raw_cap.get(occ, {})
        by_layer = collections.defaultdict(lambda: {"pieces": 0, "remaining_sum": 0, "unlimited": 0})
        by_weather = collections.Counter()
        for pid, rem in occ_cap.items():
            p = pieces.get(pid, {})
            layer = p.get("layer") or "Unknown"
            by_layer[layer]["pieces"] += 1
            if rem is None:
                by_layer[layer]["unlimited"] += 1
            else:
                by_layer[layer]["remaining_sum"] += rem
            by_weather[p.get("weather_mode") or "All"] += 1
        summary[occ] = {
            "per_piece_remaining": occ_cap,
            "by_layer": dict(by_layer),
            "by_weather": dict(by_weather),
            "active_owned": report["active_by_occasion"].get(occ, 0),
            "locked_vs_target": report["locked_vs_target"].get(occ),
        }
    return {
        "user_id": snapshot["user_id"],
        "scenarios": summary,
        "existing_violations": len(report["violations"]),
    }


def _physical_composition(pieces_by_id, groups, shopping_picks):
    return (
        tuple(
            tuple(sorted({pieces_by_id.get(pid, {}).get("physical_id") or pid for pid in groups.get(g, [])}))
            for g in LAYERS
        )
        + (tuple(sorted(set(shopping_picks or []))),)
    )


def preflight_candidates(snapshot, candidates):
    """Deterministically check candidate outfits before writing to the DB."""
    user = snapshot["user_id"]
    pieces = {p["id"]: p for p in snapshot["pieces"]}
    aliases = snapshot.get("occasion_aliases", {})
    limits = snapshot["limits"]
    repeat_caps = resolve_repeat_caps(snapshot)
    exceptions = snapshot.get("blank_exceptions", {})

    # Track live usage, compositions, and historical rejections from existing looks
    usage = collections.defaultdict(int)
    per_occ = collections.defaultdict(int)
    live_combos = set()
    rejected_combos = set()
    for o in snapshot["looks"] + snapshot.get("before_looks", []):
        if o["owners"] != [user]:
            continue
        comp = _physical_composition(pieces, o["groups"], o.get("shopping_picks"))
        if o["rejected"]:
            rejected_combos.add(comp)
    for o in snapshot["looks"]:
        if o["owners"] != [user] or o["rejected"] or o["retired"] or o.get("shopping_picks"):
            continue
        occ = aliases.get(o["occasion"], o["occasion"])
        live_combos.add(_physical_composition(pieces, o["groups"], []))
        for pid in {p for g in LAYERS for p in o["groups"].get(g, [])}:
            usage[pid] += 1
            per_occ[(pid, occ)] += 1

    accepted, rejected_out = [], []
    for idx, cand in enumerate(candidates):
        reasons = []
        occ = aliases.get(cand.get("occasion", ""), cand.get("occasion", ""))
        groups = {g: list(cand.get("groups", {}).get(g, [])) for g in LAYERS}
        picks = list(cand.get("shopping_picks", []))
        if not occ:
            reasons.append("missing_occasion")
        all_ids = [pid for g in LAYERS for pid in groups[g]]
        if not all_ids and not picks:
            reasons.append("empty_outfit")

        # Validate piece scope, eligibility, scenario tags, layer role, and weather compatibility
        base_modes = set()
        has_base_garment = False
        has_shoes = False
        for g in LAYERS:
            for pid in groups[g]:
                p = pieces.get(pid)
                if not p or (p["owners"] and user not in p["owners"]):
                    reasons.append(f"piece_scope:{pid}")
                    continue
                eligible = (not p["rejected"]) and (
                    p["status"] in ("", "Kept")
                    or (p["status"] == "Unconfirmed" and p.get("acquisition") == "Ordered")
                )
                if not eligible:
                    reasons.append(f"piece_ineligible:{pid}")
                tags = {aliases.get(t, t) for t in p.get("tags", [])}
                if tags and occ and occ not in tags:
                    reasons.append(f"occasion_violation:{pid}")
                elif not tags and not exceptions.get(pid):
                    reasons.append(f"untagged:{pid}")

                layer = p.get("layer") or ""
                if g == "base":
                    if layer == "Shoes" or p.get("category") == "Shoes":
                        has_shoes = True
                    elif layer in ("Base", "Dress Jacket", ""):
                        has_base_garment = True
                    else:
                        reasons.append(f"wrong_role:{pid}:{layer}->base")
                    mode = p.get("weather_mode") or "All"
                    if mode in ("Hot", "Cold"):
                        base_modes.add(mode)
                elif g == "warm" and layer and layer != "Warm":
                    reasons.append(f"wrong_role:{pid}:{layer}->warm")
                elif g == "insulation" and layer and layer != "Insulation":
                    reasons.append(f"wrong_role:{pid}:{layer}->insulation")

        if not picks:
            if not has_base_garment:
                reasons.append("missing_base_piece")
            if occ.lower() != "home" and not has_shoes:
                reasons.append("missing_shoes")
        if len(base_modes) > 1:
            reasons.append("weather_conflict:Hot+Cold")

        comp = _physical_composition(pieces, groups, picks)
        if comp in rejected_combos:
            reasons.append("rejected_exact")
        if not picks and comp in live_combos:
            reasons.append("duplicate_composition")

        # Cap check for owned live candidates (cumulative with already-accepted batch candidates)
        if not picks and not reasons:
            for pid in set(all_ids):
                p = pieces[pid]
                if category_exempt(p, repeat_caps["exempt_categories"]):
                    continue
                role = p["layer"]
                if role not in limits:
                    reasons.append(f"limit_unknown:{pid}")
                    continue
                cap = limits[role] or {"overall": repeat_caps["overall"], "per_occasion": None}
                overall_cap = cap["overall"] if cap.get("overall") is not None else repeat_caps["overall"]
                if overall_cap is not None and usage[pid] + 1 > overall_cap:
                    reasons.append(f"overall_cap:{pid}:{usage[pid]+1}>{overall_cap}")
                occ_cap = cap.get("by_occasion", {}).get(occ, cap.get("per_occasion"))
                if occ_cap is not None and per_occ[(pid, occ)] + 1 > occ_cap:
                    reasons.append(f"occasion_cap:{pid}:{per_occ[(pid, occ)]+1}>{occ_cap}")

        if reasons:
            rejected_out.append({"index": idx, "occasion": occ, "reasons": reasons})
        else:
            accepted.append({"index": idx, "occasion": occ, "groups": groups, "shopping_picks": picks})
            if not picks:
                live_combos.add(comp)
                for pid in set(all_ids):
                    usage[pid] += 1
                    per_occ[(pid, occ)] += 1

    return {
        "ok": len(rejected_out) == 0,
        "accepted_count": len(accepted),
        "rejected_count": len(rejected_out),
        "accepted": accepted,
        "rejected": rejected_out,
    }


def dedupe_item(existing_items, incoming):
    """Cross-status duplicate check before adding a wardrobe or watchlist item."""
    in_order = _norm_token(incoming.get("order_ref"))
    in_sku = _norm_token(incoming.get("sku"))
    in_url = normalize_url(incoming.get("product_url"))
    in_brand = _norm_token(incoming.get("brand"))
    in_name = _norm_token(incoming.get("name") or incoming.get("short_name"))
    in_color = _norm_token(incoming.get("color"))
    in_size = _norm_token(incoming.get("size"))
    in_tokens = set(in_name.split()) if in_name else set()

    exact, ambiguous = [], []
    for item in existing_items:
        ex_order = _norm_token(item.get("order_ref"))
        ex_sku = _norm_token(item.get("sku"))
        ex_url = normalize_url(item.get("product_url"))
        ex_brand = _norm_token(item.get("brand"))
        ex_name = _norm_token(item.get("name") or item.get("short_name"))
        ex_color = _norm_token(item.get("color"))
        ex_size = _norm_token(item.get("size"))
        ex_tokens = set(ex_name.split()) if ex_name else set()
        status = item.get("status") or ""
        blocked_status = status in ("Returned", "Passed on", "Archived", "Return started")

        signals = []
        if in_order and ex_order and in_order == ex_order:
            signals.append("order_ref")
        if in_sku and ex_sku and in_sku == ex_sku:
            signals.append("sku")
        if in_url and ex_url and in_url == ex_url:
            signals.append("url")
        if in_brand and ex_brand and in_brand == ex_brand and in_name and ex_name:
            if in_name == ex_name and (not in_color or not ex_color or in_color == ex_color) and (not in_size or not ex_size or in_size == ex_size):
                signals.append("brand_style_color_size")
            elif in_tokens and ex_tokens:
                overlap = len(in_tokens & ex_tokens) / max(1, len(in_tokens | ex_tokens))
                if overlap >= 0.6 and (not in_color or not ex_color or in_color == ex_color):
                    signals.append("brand_similar_name")

        if not signals:
            continue
        entry = {"id": item["id"], "status": status, "blocked_status": blocked_status, "signals": signals}
        if "order_ref" in signals or "sku" in signals or "brand_style_color_size" in signals:
            exact.append(entry)
        else:
            # URL alone or similar style name requires confirmation (may be different color/size/quantity)
            ambiguous.append(entry)

    if exact:
        action = "block_returned_or_removed" if any(e["blocked_status"] for e in exact) else "reuse_canonical"
    elif ambiguous:
        action = "ask_user"
    else:
        action = "create_new"
    return {"action": action, "exact_matches": exact, "ambiguous_matches": ambiguous}


def check_postgres_readiness(tables_by_name):
    """Validate Airtable records against schema/postgres.sql invariants."""
    issues = []
    counts = {name: len(rows) for name, rows in tables_by_name.items()}
    user_ids = {r["id"] for r in tables_by_name.get("Users", [])}
    ward_ids = {r["id"] for r in tables_by_name.get("My Wardrobe", [])}
    shop_ids = {r["id"] for r in tables_by_name.get("Shopping Shortlist", [])}

    for tbl in SOLE_OWNER_TABLES:
        for r in tables_by_name.get(tbl, []):
            owners = r.get("fields", {}).get("Users") or []
            if len(owners) != 1:
                issues.append({"code": "invalid_owner_count", "table": tbl, "record_id": r["id"], "owner_count": len(owners)})
            elif owners[0] not in user_ids:
                issues.append({"code": "dangling_user_fk", "table": tbl, "record_id": r["id"], "target": owners[0]})

    for tbl in ("My Wardrobe", "Shopping Shortlist", "Gaps", "Sizes", "Budget Rules"):
        for r in tables_by_name.get(tbl, []):
            cat = r.get("fields", {}).get("Category")
            if cat and cat not in CANONICAL_CATEGORIES:
                issues.append({"code": "noncanonical_category", "table": tbl, "record_id": r["id"], "value": cat})

    for r in tables_by_name.get("My Wardrobe", []):
        f = r.get("fields", {})
        status = f.get("Status") or ""
        if status not in CANONICAL_STATUSES:
            issues.append({"code": "unknown_piece_status", "table": "My Wardrobe", "record_id": r["id"], "value": status})
        if status == "Out of style" and not f.get("Reject"):
            issues.append({"code": "out_of_style_unmarked_reject", "table": "My Wardrobe", "record_id": r["id"]})

    seen_outfit_no = collections.defaultdict(list)
    for r in tables_by_name.get("Outfits", []):
        f = r.get("fields", {})
        if f.get("Locked") and f.get("Reject"):
            issues.append({"code": "locked_and_rejected", "table": "Outfits", "record_id": r["id"]})
        owners = f.get("Users") or []
        num = f.get("No.")
        if len(owners) == 1 and num is not None:
            seen_outfit_no[(owners[0], num)].append(r["id"])
        for link_field in ("Wardrobe Items", "Warm layer", "Insulation"):
            for target in f.get(link_field) or []:
                if target not in ward_ids:
                    issues.append({"code": "dangling_wardrobe_fk", "table": "Outfits", "record_id": r["id"], "field": link_field, "target": target})
        for target in f.get("Shopping picks") or []:
            if target not in shop_ids:
                issues.append({"code": "dangling_watchlist_fk", "table": "Outfits", "record_id": r["id"], "target": target})

    for (uid, num), rids in seen_outfit_no.items():
        if len(rids) > 1:
            issues.append({"code": "duplicate_outfit_number", "table": "Outfits", "user_id": uid, "number": num, "records": rids})

    return {
        "ready_for_postgres": len(issues) == 0,
        "table_counts": counts,
        "issue_count": len(issues),
        "issues_by_code": dict(collections.Counter(i["code"] for i in issues)),
        "issues": issues,
    }


def fetch_airtable_for_export_check(token, base_id):
    """Projected read of an Airtable base (no attachments/lookups downloaded)."""
    from _airtable import API, call_json, fetch_all

    projections = {
        "Users": ["User key", "Active"],
        "My Wardrobe": ["Users", "Category", "Status", "Reject", "Acquisition status"],
        "Shopping Shortlist": ["Users", "Category", "Status", "Decision"],
        "Outfits": ["Users", "No.", "Locked", "Reject", "Retired", "Wardrobe Items", "Warm layer", "Insulation", "Shopping picks"],
        "Rules": ["Users", "Status"],
        "Budget Rules": ["Users", "Category"],
        "Styling Preferences": ["Users"],
        "Gaps": ["Users", "Category", "Insight status"],
        "Sizes": ["Users", "Category"],
    }
    meta = call_json(token, f"{API}/meta/bases/{base_id}/tables")["tables"]
    by_name = {t["name"]: t for t in meta}
    data = {}
    for tname, wanted in projections.items():
        if tname not in by_name:
            continue
        existing_fields = {fl["name"] for fl in by_name[tname]["fields"]}
        fields = [fn for fn in wanted if fn in existing_fields]
        # Airtable accepts repeated fields[] query params via list of tuples
        params = [("fields[]", fn) for fn in fields]
        data[tname] = fetch_all(token, f"{API}/{base_id}/{by_name[tname]['id']}", params=params, retry_429=True)
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_cap = sub.add_parser("capacity", help="Compute remaining piece capacity upper bounds")
    p_cap.add_argument("snapshot", help="Path to normalized snapshot JSON")
    p_cap.add_argument("--scenario", help="Optional single occasion filter")

    p_pre = sub.add_parser("preflight", help="Validate candidate outfits before writing")
    p_pre.add_argument("snapshot", help="Path to normalized snapshot JSON")
    p_pre.add_argument("candidates", help="Path to candidate outfits JSON array")

    p_ded = sub.add_parser("dedupe", help="Check an incoming piece against existing inventory")
    p_ded.add_argument("existing", help="Path to JSON array of existing items")
    p_ded.add_argument("incoming", help="Path to JSON object for incoming item")

    p_exp = sub.add_parser("export-check", help="Validate Airtable base readiness for schema/postgres.sql")
    p_exp.add_argument("--base", help="Live Airtable base ID (uses AIRTABLE_TOKEN with fields[] projection)")
    p_exp.add_argument("--file", help="Offline JSON file mapping table name -> records list")

    args = parser.parse_args()
    if args.cmd == "capacity":
        res = compute_capacity(json.load(open(args.snapshot, encoding="utf-8")), scenario=args.scenario)
    elif args.cmd == "preflight":
        res = preflight_candidates(
            json.load(open(args.snapshot, encoding="utf-8")),
            json.load(open(args.candidates, encoding="utf-8")),
        )
    elif args.cmd == "dedupe":
        res = dedupe_item(
            json.load(open(args.existing, encoding="utf-8")),
            json.load(open(args.incoming, encoding="utf-8")),
        )
    elif args.cmd == "export-check":
        if args.file:
            tables_data = json.load(open(args.file, encoding="utf-8"))
        elif args.base:
            token = os.environ.get("AIRTABLE_TOKEN", "")
            if not token:
                sys.exit("Set AIRTABLE_TOKEN to run export-check against a live base.")
            tables_data = fetch_airtable_for_export_check(token, args.base)
        else:
            sys.exit("Provide --base or --file for export-check.")
        res = check_postgres_readiness(tables_data)
    print(json.dumps(res, indent=2))
    return 0 if (res.get("ok", True) and res.get("ready_for_postgres", True)) else 1


if __name__ == "__main__":
    sys.exit(main())
