#!/usr/bin/env python3
"""Idempotent Airtable v4.25 -> Postgres (7-table schema/postgres.sql) ETL.

Reads all 15 tables from a live Airtable base and builds the exact 7-core-table
Postgres transformation per schema/airtable-mapping.md:
  1. households + users (absorbs Users, Config, Sizes, Brands, Budget Rules)
  2. scenarios          (absorbs Dressing Scenarios + Terms[Occasion])
  3. items              (unifies My Wardrobe + Shopping Shortlist; collapses promoted pairs)
  4. outfits + outfit_items (normalizes 4 link arrays into role edges)
  5. policies           (unifies Rules + Styling Preferences with strict policy_kind)
  6. insights + insight_resolvers (lean Gaps)
  7. activity_log       (Decisions + Questions)
  + media_assets        (wardrobe Photos, watchlist Images, outfit try-ons, user reference photos)

Usage:
  AIRTABLE_TOKEN=... python3 setup/migrate_to_postgres.py --base appXXXX --dry-run
  AIRTABLE_TOKEN=... DATABASE_URL=postgres://... python3 setup/migrate_to_postgres.py --base appXXXX --apply
"""
import argparse
import collections
import json
import os
import re
import sys
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from _airtable import API, call_json, fetch_all  # noqa: E402

NAMESPACE = uuid.UUID("7f3b8c90-2b8d-4f6c-9c7e-1e3c4a2b1d90")
DEAD_CONFIG_KEYS = frozenset({
    "legacy.repo_version", "legacy.schema_version", "migration_validation",
    "Swipe page", "Dress layer", "Repeat limits", "Email sync last checked",
    "schema_version", "repo_version",
})
CANONICAL_CATEGORIES = frozenset({
    "Shirts", "Sweaters", "Pants", "Shorts", "Outerwear",
    "One-pieces", "Sets", "Shoes", "Accessories",
})
CANONICAL_LAYERS = frozenset({"Base", "Shoes", "Dress Jacket", "Warm", "Insulation"})
CANONICAL_REJECTIONS = frozenset({"Fit", "Fabric", "Color", "Style", "Matching", "Other"})
CURRENCY_SYMBOLS = {"$": "USD", "£": "GBP", "€": "EUR", "¥": "JPY", "₹": "INR", "A$": "AUD", "C$": "CAD"}


def stable_uuid(kind, source_id):
    return str(uuid.uuid5(NAMESPACE, f"{kind}:{source_id}"))


def slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", str(text or "").strip().lower()).strip("-") or "unnamed"


def parse_price_cents(price_val, currency_val="", legacy_val=""):
    """Extract (price_cents, original_price_cents, currency_code) cleanly."""
    currency = (str(currency_val or "").strip().upper()[:3] or "")
    if isinstance(price_val, (int, float)):
        return int(round(float(price_val) * 100)), None, currency or "USD"
    raw = str(price_val or legacy_val or "").strip()
    if not raw:
        return None, None, currency or "USD"
    if not currency:
        m_iso = re.search(r"\b(USD|GBP|EUR|JPY|INR|AUD|CAD|CHF|SEK|NOK|DKK|SGD|HKD|NZD)\b", raw.upper())
        if m_iso:
            currency = m_iso.group(1)
        else:
            for sym, code in CURRENCY_SYMBOLS.items():
                if sym in raw:
                    currency = code
                    break
    was_cents = None
    m_was = re.search(r"was\s*[^\d]*([\d,]+(?:\.\d+)?)", raw, re.IGNORECASE)
    if m_was:
        was_cents = int(round(float(m_was.group(1).replace(",", "")) * 100))
        raw = raw[: m_was.start()]
    m_now = re.search(r"([\d,]+(?:\.\d+)?)", raw)
    now_cents = int(round(float(m_now.group(1).replace(",", "")) * 100)) if m_now else None
    return now_cents, was_cents, currency or "USD"


def infer_layer(raw_layer, category):
    val = str(raw_layer or "").strip()
    if val in CANONICAL_LAYERS:
        return val
    if category == "Shoes":
        return "Shoes"
    if category == "Outerwear":
        return "Insulation"
    if category == "Sweaters":
        return "Warm"
    return "Base"


def _clean_rejections(raw):
    if not isinstance(raw, list):
        return []
    return [r for r in raw if r in CANONICAL_REJECTIONS]


def _single_owner(fields, user_map):
    owners = fields.get("Users") or []
    if len(owners) == 1 and owners[0] in user_map:
        return user_map[owners[0]]
    return None


def _pick_weather_band(raw):
    if isinstance(raw, list):
        s = set(raw)
        if "Hot" in s and ("Cold" in s or "Cool" in s or "Pleasant" in s):
            return "Both"
        if "Hot" in s:
            return "Hot"
        if s:
            return "Cold"
        return "Both"
    val = str(raw or "").strip()
    if val in ("Hot", "Cold", "Both"):
        return val
    return "Both"


def transform_base(base_id, base_name, tables_by_name):
    """Pure transformation: 15 Airtable tables -> 7-core-table Postgres payload."""
    household_id = stable_uuid("household", base_id)
    household = {"id": household_id, "name": base_name, "airtable_base_id": base_id}

    # 1. Users (+ Config, Sizes, Brands, Budget Rules absorbed onto users)
    user_map = {}  # airtable recId -> uuid
    users = {}
    for r in tables_by_name.get("Users", []):
        f = r.get("fields", {})
        uid = stable_uuid("user", r["id"])
        user_map[r["id"]] = uid
        users[uid] = {
            "id": uid,
            "household_id": household_id,
            "user_key": f.get("User key") or slugify(f.get("Name") or r["id"]),
            "display_name": f.get("Name") or f.get("User key") or "Member",
            "is_active": bool(f.get("Active", True)),
            "default_currency": "USD",
            "repeat_cap_overall": 5,
            "repeat_exempt_cats": ["Shoes"],
            "tryon_mode": "off",
            "home_location": "",
            "sizes": [],
            "brands": [],
            "budget_rules": [],
            "profile": {},
            "airtable_id": r["id"],
        }

    media_assets = []
    skipped_config = 0
    for r in tables_by_name.get("Config", []):
        f = r.get("fields", {})
        key = str(f.get("Key") or "").strip()
        if not key or key in DEAD_CONFIG_KEYS:
            skipped_config += 1
            continue
        uid = _single_owner(f, user_map)
        if not uid:
            continue
        u = users[uid]
        val = f.get("Value")
        if key == "outfit_repeat_cap_overall":
            try:
                n = int(val)
                if n > 0:
                    u["repeat_cap_overall"] = n
            except (TypeError, ValueError):
                pass
        elif key == "outfit_repeat_cap_exempt_categories":
            try:
                parsed = json.loads(val) if isinstance(val, str) else val
                if isinstance(parsed, list):
                    u["repeat_exempt_cats"] = [c for c in parsed if c in CANONICAL_CATEGORIES]
            except (TypeError, ValueError):
                pass
        elif key == "person_reference_photos":
            u["tryon_mode"] = "ai" if str(val or "").strip().lower() == "ai" else "off"
            for idx, att in enumerate(f.get("Reference photos") or []):
                if att.get("url"):
                    media_assets.append({
                        "id": stable_uuid("media", att.get("id") or f"{r['id']}:{idx}"),
                        "household_id": household_id,
                        "user_id": uid,
                        "entity_type": "user_reference",
                        "entity_id": uid,
                        "storage_url": att["url"],
                        "thumbnail_url": (att.get("thumbnails") or {}).get("large", {}).get("url"),
                        "mime_type": att.get("type") or "image/jpeg",
                        "width": att.get("width"),
                        "height": att.get("height"),
                        "sort_order": idx,
                        "is_primary": idx == 0,
                        "is_generated": False,
                        "airtable_attachment_id": att.get("id"),
                    })
        elif key == "home_location":
            u["home_location"] = str(val or "").strip()
        elif key != "person_name":
            u["profile"][key] = val

    for r in tables_by_name.get("Sizes", []):
        f = r.get("fields", {})
        uid = _single_owner(f, user_map)
        cat = f.get("Category")
        if uid and cat in CANONICAL_CATEGORIES:
            users[uid]["sizes"].append({
                "category": cat,
                "size": str(f.get("Current size") or f.get("Size") or "").strip(),
                "fit_preference": str(f.get("Fit notes") or f.get("Fit preference") or "").strip(),
                "notes": str(f.get("Notes") or f.get("Size scope") or "").strip(),
            })

    for r in tables_by_name.get("Brands", []):
        f = r.get("fields", {})
        owners = [user_map[x] for x in (f.get("Users") or []) if x in user_map] or list(users.keys())
        entry = {
            "name": str(f.get("Brand") or f.get("Name") or "").strip(),
            "url": str(f.get("URL") or f.get("Website") or "").strip() or None,
            "is_favourite": bool(f.get("Favourite")),
            "notes": str(f.get("Notes") or "").strip(),
        }
        if entry["name"]:
            for uid in owners:
                users[uid]["brands"].append(entry)

    for r in tables_by_name.get("Budget Rules", []):
        f = r.get("fields", {})
        uid = _single_owner(f, user_map)
        if not uid:
            continue
        lim = f.get("Limit")
        cents = int(round(float(lim) * 100)) if isinstance(lim, (int, float)) else None
        if cents is not None:
            users[uid]["budget_rules"].append({
                "scope": str(f.get("Scope") or "Per item"),
                "category": f.get("Category") if f.get("Category") in CANONICAL_CATEGORIES else None,
                "max_price_cents": cents,
                "currency": users[uid]["default_currency"],
                "notes": str(f.get("Notes") or "").strip(),
            })

    # 2. Scenarios (Dressing Scenarios + Occasion Terms)
    occasion_meta = {}  # (uid_or_None, occasion_name_lower) -> term fields
    for r in tables_by_name.get("Terms", []):
        f = r.get("fields", {})
        if f.get("Facet") != "Occasion":
            continue
        uid = _single_owner(f, user_map)
        term = str(f.get("Term") or "").strip()
        if term:
            occasion_meta[(uid, term.lower())] = f

    scenarios = []
    scenario_by_airtable = {}
    scenario_lookup = {}  # (uid_or_None, lower_name) -> scenario_id
    item_occasion_lookup = collections.defaultdict(list)  # generic legacy occasion -> all active exact-scope scenarios
    used_slugs = set()
    for r in tables_by_name.get("Dressing Scenarios", []):
        f = r.get("fields", {})
        uid = _single_owner(f, user_map)
        name = str(f.get("Scenario") or f.get("Occasion") or "").strip()
        occ = str(f.get("Occasion") or name).strip()
        if not name:
            continue
        meta = occasion_meta.get((uid, occ.lower())) or occasion_meta.get((None, occ.lower())) or {}
        sid = stable_uuid("scenario", r["id"])
        brief = str(f.get("Brief") or "").strip()
        if not brief:
            parts = [str(f.get(k) or "").strip() for k in ("Goals", "Constraints") if f.get(k)]
            brief = "\n".join(parts)
        target = f.get("Target outfits") or f.get("Outfit target") or 15
        cap = f.get("Repeat cap") or 3
        active_val = f.get("Active")
        is_active = bool(active_val) if active_val is not None else (f.get("Scenario status") != "Past")
        archived = bool(f.get("Archived")) or bool(meta.get("Retired"))
        kind = f.get("Kind") if f.get("Kind") in ("Standing", "Trip", "One-off") else "Standing"
        base_slug = slugify(name)
        slug = base_slug
        suffix = 2
        while (uid, slug) in used_slugs:
            slug = f"{base_slug}-{suffix}"
            suffix += 1
        used_slugs.add((uid, slug))
        scenarios.append({
            "id": sid,
            "household_id": household_id,
            "user_id": uid,
            "name": name,
            "slug": slug,
            "icon": str(f.get("Icon") or meta.get("Icon") or "").strip(),
            "brief": brief,
            "kind": kind,
            "weather_band": _pick_weather_band(f.get("Weather band") or f.get("Weather bands")),
            "target_outfits": max(1, int(target)),
            "repeat_cap": max(1, int(cap)),
            "sort_order": int(f.get("Sort order") or meta.get("Order") or 100),
            "start_date": f.get("Start") or None,
            "end_date": f.get("End") or None,
            "location": str(f.get("Location") or "").strip() or None,
            "is_active": is_active and not archived,
            "archived_at": "1970-01-01T00:00:00Z" if archived else None,
            "airtable_id": r["id"],
        })
        scenario_by_airtable[r["id"]] = sid
        if is_active and not archived:
            item_occasion_lookup[(uid, occ.lower())].append(sid)
        if (uid, occ.lower()) not in scenario_lookup or (kind == "Standing" and is_active and not archived):
            scenario_lookup[(uid, occ.lower())] = sid
        scenario_lookup[(uid, name.lower())] = sid

    def resolve_scenario(uid, occ_name):
        if not occ_name:
            return None
        key = str(occ_name).strip().lower()
        return scenario_lookup.get((uid, key)) or scenario_lookup.get((None, key))

    def resolve_item_scenarios(uid, occ_name):
        # A legacy multi-select occasion is a broad tag, not a single scenario.
        # Expand it to every active matching sub-scenario in the same scope.
        # Keep exact-title/historical fallback consistent with single-link resolution.
        if not occ_name:
            return []
        key = str(occ_name).strip().lower()
        matches = item_occasion_lookup.get((uid, key))
        if matches:
            return list(dict.fromkeys(matches))
        exact = resolve_scenario(uid, occ_name)
        if exact:
            if uid is not None and (uid, key) not in scenario_lookup:
                shared = item_occasion_lookup.get((None, key))
                if shared:
                    return list(dict.fromkeys(shared))
            return [exact]
        return []

    # 3. Unified Items (My Wardrobe + Shopping Shortlist; collapse promoted pairs!)
    watchlist_by_id = {r["id"]: r for r in tables_by_name.get("Shopping Shortlist", [])}
    promoted_watchlist_ids = set()
    items = []
    item_owners = []
    item_scenarios = []
    wardrobe_to_item = {}
    watchlist_to_item = {}

    for r in tables_by_name.get("My Wardrobe", []):
        f = r.get("fields", {})
        owners = [user_map[x] for x in (f.get("Users") or []) if x in user_map]
        uid = owners[0] if len(owners) == 1 else None
        iid = stable_uuid("item", r["id"])
        wardrobe_to_item[r["id"]] = iid

        # Check if promoted from Shopping Shortlist
        src_list = f.get("Watchlist source") or []
        src_wl_id = src_list[0] if len(src_list) == 1 and src_list[0] in watchlist_by_id else None
        wl_fields = {}
        if src_wl_id:
            promoted_watchlist_ids.add(src_wl_id)
            watchlist_to_item[src_wl_id] = iid
            wl_fields = watchlist_by_id[src_wl_id].get("fields", {})

        status = str(f.get("Status") or "Kept").strip() or "Kept"
        acq = str(f.get("Acquisition status") or "").strip()
        if status == "Unconfirmed" and acq == "Ordered":
            stage = "ordered"
        elif status in ("Returned", "Worn out", "Outgrown", "Passed on"):
            stage = "archived"
        else:
            stage = "owned"

        cat = f.get("Category") if f.get("Category") in CANONICAL_CATEGORIES else "Shirts"
        layer = infer_layer(f.get("Layer") or f.get("Type"), cat)
        price_cents, orig_cents, curr = parse_price_cents(
            f.get("Price") if f.get("Price") is not None else wl_fields.get("Price"),
            wl_fields.get("Currency") or "",
            wl_fields.get("Legacy Price") or "",
        )
        is_rejected = bool(f.get("Reject")) or status == "Out of style"

        items.append({
            "id": iid,
            "household_id": household_id,
            "user_id": uid,
            "stage": stage,
            "status": status,
            "was_watchlisted": bool(src_wl_id),
            "brand_name": str(f.get("Brand") or wl_fields.get("Brand") or "").strip(),
            "name": str(f.get("Item") or "Untitled piece").strip(),
            "short_name": str(f.get("Short name") or "").strip(),
            "category": cat,
            "layer": layer,
            "color": str(f.get("Color") or "").strip(),
            "size_label": str(f.get("Size") or "").strip(),
            "weather_mode": f.get("Weather mode") if f.get("Weather mode") in ("Hot", "Cold", "All") else "All",
            "price_cents": price_cents,
            "original_price_cents": orig_cents,
            "currency": curr,
            "purchased_on": f.get("Purchase Date") or None,
            "product_url": str(f.get("Product URL") or wl_fields.get("Product URL") or "").strip() or None,
            "order_ref": str(f.get("Order ref") or "").strip() or None,
            "sku": str(f.get("SKU") or "").strip() or None,
            "decision": wl_fields.get("Decision") if wl_fields.get("Decision") in ("Liked", "Passed") else None,
            "recommendation": wl_fields.get("Recommendation") if wl_fields.get("Recommendation") in ("Buy", "No buy") else None,
            "reason": str(wl_fields.get("Reason") or "").strip(),
            "decided_on": wl_fields.get("Decided on") or None,
            "last_checked_on": wl_fields.get("Last Checked") or None,
            "is_rejected": is_rejected,
            "reject_reason": str(f.get("Reject reason") or "").strip(),
            "rejection_reasons": _clean_rejections(f.get("Rejection reasons")),
            "notes": str(f.get("Notes") or "").strip(),
            "collage_crop": str(f.get("Collage crop") or "").strip() or None,
            "collage_cutout_url": str(f.get("Collage cutout") or "").strip() or None,
            "airtable_wardrobe_id": r["id"],
            "airtable_watchlist_id": src_wl_id,
        })
        if len(owners) > 1:
            for owner_uid in owners:
                item_owners.append({"item_id": iid, "user_id": owner_uid})
        for sid in dict.fromkeys(
            sid for occ_name in f.get("Scenario preference") or []
            for sid in resolve_item_scenarios(uid, occ_name)
        ):
            item_scenarios.append({"item_id": iid, "scenario_id": sid})
        for idx, att in enumerate(f.get("Photos") or []):
            if att.get("url"):
                media_assets.append({
                    "id": stable_uuid("media", att.get("id") or f"{r['id']}:{idx}"),
                    "household_id": household_id,
                    "user_id": uid,
                    "entity_type": "item",
                    "entity_id": iid,
                    "storage_url": att["url"],
                    "thumbnail_url": (att.get("thumbnails") or {}).get("large", {}).get("url"),
                    "mime_type": att.get("type") or "image/jpeg",
                    "width": att.get("width"),
                    "height": att.get("height"),
                    "sort_order": idx,
                    "is_primary": idx == 0,
                    "is_generated": False,
                    "airtable_attachment_id": att.get("id"),
                })

    # Remaining non-promoted Shopping Shortlist items
    for r in tables_by_name.get("Shopping Shortlist", []):
        if r["id"] in promoted_watchlist_ids:
            continue
        f = r.get("fields", {})
        uid = _single_owner(f, user_map)
        iid = stable_uuid("item_wl", r["id"])
        watchlist_to_item[r["id"]] = iid
        wl_status = str(f.get("Status") or "Watchlisted").strip()
        decision = f.get("Decision") if f.get("Decision") in ("Liked", "Passed") else None
        stage = "archived" if (wl_status in ("Archived", "Purchased") or decision == "Passed") else "watchlist"
        cat = f.get("Category") if f.get("Category") in CANONICAL_CATEGORIES else "Shirts"
        layer = infer_layer(f.get("Type") or f.get("Layer"), cat)
        price_cents, orig_cents, curr = parse_price_cents(
            f.get("Price"), f.get("Currency") or "", f.get("Legacy Price") or ""
        )
        if isinstance(f.get("Original price"), (int, float)):
            orig_cents = int(round(float(f["Original price"]) * 100))

        items.append({
            "id": iid,
            "household_id": household_id,
            "user_id": uid,
            "stage": stage,
            "status": "Unconfirmed",
            "was_watchlisted": True,
            "brand_name": str(f.get("Brand") or "").strip(),
            "name": str(f.get("Product") or "Untitled pick").strip(),
            "short_name": str(f.get("Short name") or "").strip(),
            "category": cat,
            "layer": layer,
            "color": str(f.get("Color") or "").strip(),
            "size_label": str(f.get("Size") or "").strip(),
            "weather_mode": f.get("Weather mode") if f.get("Weather mode") in ("Hot", "Cold", "All") else "All",
            "price_cents": price_cents,
            "original_price_cents": orig_cents,
            "currency": curr,
            "purchased_on": None,
            "product_url": str(f.get("Product URL") or "").strip() or None,
            "order_ref": None,
            "sku": None,
            "decision": decision,
            "recommendation": f.get("Recommendation") if f.get("Recommendation") in ("Buy", "No buy") else None,
            "reason": str(f.get("Reason") or "").strip(),
            "decided_on": f.get("Decided on") or None,
            "last_checked_on": f.get("Last Checked") or None,
            "is_rejected": decision == "Passed",
            "reject_reason": str(f.get("Pass reason") or "").strip(),
            "rejection_reasons": _clean_rejections(f.get("Rejection reasons")),
            "notes": str(f.get("Notes") or "").strip(),
            "collage_crop": str(f.get("Collage crop") or "").strip() or None,
            "collage_cutout_url": str(f.get("Collage cutout") or "").strip() or None,
            "airtable_wardrobe_id": None,
            "airtable_watchlist_id": r["id"],
        })
        for sid in dict.fromkeys(
            sid for occ_name in f.get("Scenario preference") or []
            for sid in resolve_item_scenarios(uid, occ_name)
        ):
            item_scenarios.append({"item_id": iid, "scenario_id": sid})
        for idx, att in enumerate(f.get("Images") or []):
            if att.get("url"):
                media_assets.append({
                    "id": stable_uuid("media", att.get("id") or f"{r['id']}:{idx}"),
                    "household_id": household_id,
                    "user_id": uid,
                    "entity_type": "item",
                    "entity_id": iid,
                    "storage_url": att["url"],
                    "thumbnail_url": (att.get("thumbnails") or {}).get("large", {}).get("url"),
                    "mime_type": att.get("type") or "image/jpeg",
                    "width": att.get("width"),
                    "height": att.get("height"),
                    "sort_order": idx,
                    "is_primary": idx == 0,
                    "is_generated": False,
                    "airtable_attachment_id": att.get("id"),
                })

    # 4. Outfits + normalized outfit_items
    outfits = []
    outfit_items = []
    outfit_by_airtable = {}
    fallback_num = collections.Counter()
    for r in tables_by_name.get("Outfits", []):
        f = r.get("fields", {})
        uid = _single_owner(f, user_map)
        if not uid:
            continue
        linked_sc = [scenario_by_airtable[x] for x in (f.get("Dressing Scenarios") or []) if x in scenario_by_airtable]
        sid = linked_sc[0] if linked_sc else resolve_scenario(uid, f.get("Occasion"))
        if not sid and scenarios:
            sid = next((s["id"] for s in scenarios if s["user_id"] in (uid, None)), scenarios[0]["id"])
        oid = stable_uuid("outfit", r["id"])
        outfit_by_airtable[r["id"]] = oid
        num = f.get("No.")
        if not isinstance(num, int) or num <= 0:
            fallback_num[uid] += 1
            num = 10000 + fallback_num[uid]
        outfits.append({
            "id": oid,
            "household_id": household_id,
            "user_id": uid,
            "scenario_id": sid,
            "outfit_number": num,
            "name": str(f.get("Outfit") or "").strip(),
            "is_locked": bool(f.get("Locked")),
            "is_rejected": bool(f.get("Reject")),
            "reject_reason": str(f.get("Reject reason") or "").strip(),
            "rejection_reasons": _clean_rejections(f.get("Rejection reasons")),
            "is_retired": bool(f.get("Retired")),
            "tryon_signature": str(f.get("On-person image signature") or "").strip() or None,
            "tryon_generated_by": str(f.get("On-person image generated by") or "").strip() or None,
            "last_updated_by": str(f.get("Last updated by") or "").strip(),
            "airtable_id": r["id"],
        })
        seen_edges = set()
        for field_name, role in (("Wardrobe Items", "base"), ("Warm layer", "warm"), ("Insulation", "insulation")):
            for wid in f.get(field_name) or []:
                iid = wardrobe_to_item.get(wid)
                if iid and (oid, role, iid) not in seen_edges:
                    seen_edges.add((oid, role, iid))
                    outfit_items.append({"outfit_id": oid, "item_id": iid, "role": role})
        for wlid in f.get("Shopping picks") or []:
            iid = watchlist_to_item.get(wlid)
            if iid:
                wl_layer = next((it["layer"] for it in items if it["id"] == iid), "Base")
                role = "warm" if wl_layer == "Warm" else ("insulation" if wl_layer == "Insulation" else "base")
                if (oid, role, iid) not in seen_edges:
                    seen_edges.add((oid, role, iid))
                    outfit_items.append({"outfit_id": oid, "item_id": iid, "role": role})
        for idx, att in enumerate(f.get("On-person image") or []):
            if att.get("url"):
                media_assets.append({
                    "id": stable_uuid("media", att.get("id") or f"{r['id']}:{idx}"),
                    "household_id": household_id,
                    "user_id": uid,
                    "entity_type": "outfit_tryon",
                    "entity_id": oid,
                    "storage_url": att["url"],
                    "thumbnail_url": (att.get("thumbnails") or {}).get("large", {}).get("url"),
                    "mime_type": att.get("type") or "image/png",
                    "width": att.get("width"),
                    "height": att.get("height"),
                    "sort_order": idx,
                    "is_primary": idx == 0,
                    "is_generated": True,
                    "airtable_attachment_id": att.get("id"),
                })

    # 5. Policies (Rules + Styling Preferences)
    policies = []
    policy_by_airtable = {}
    for r in tables_by_name.get("Rules", []):
        f = r.get("fields", {})
        uid = _single_owner(f, user_map)
        if not uid:
            continue
        raw_kind = str(f.get("Kind") or f.get("Strength") or "Must").strip().lower()
        kind = "limit" if raw_kind == "limit" else ("preference" if raw_kind == "prefer" else "must")
        raw_st = str(f.get("Status") or "Active").strip().lower()
        status = raw_st if raw_st in ("active", "proposed", "superseded", "retired") else "active"
        pid = stable_uuid("policy_rule", r["id"])
        policy_by_airtable[r["id"]] = pid
        policies.append({
            "id": pid,
            "household_id": household_id,
            "user_id": uid,
            "kind": kind,
            "status": status,
            "title": str(f.get("Rule") or f.get("Title") or "").strip(),
            "statement": str(f.get("Statement") or f.get("Rule") or "").strip(),
            "scenario_id": resolve_scenario(uid, (f.get("Occasions") or [None])[0]),
            "categories": [c for c in (f.get("Categories") or ([f["Category"]] if f.get("Category") else [])) if c in CANONICAL_CATEGORIES],
            "weather_band": f.get("Weather mode") if f.get("Weather mode") in ("Hot", "Cold", "All") else None,
            "params": {},
            "source_quote": str(f.get("Source") or f.get("Quote") or "").strip(),
            "source_key": "",
            "airtable_id": r["id"],
        })

    for r in tables_by_name.get("Styling Preferences", []):
        f = r.get("fields", {})
        uid = _single_owner(f, user_map)
        if not uid:
            continue
        pid = stable_uuid("policy_pref", r["id"])
        policies.append({
            "id": pid,
            "household_id": household_id,
            "user_id": uid,
            "kind": "preference",
            "status": "retired" if f.get("Retired") else "active",
            "title": str(f.get("Preference") or f.get("Title") or "").strip(),
            "statement": str(f.get("Context") or f.get("Preference") or "").strip(),
            "scenario_id": resolve_scenario(uid, f.get("Occasion")),
            "categories": [c for c in (f.get("Categories") or []) if c in CANONICAL_CATEGORIES],
            "weather_band": f.get("Weather") if f.get("Weather") in ("Hot", "Cold", "All") else None,
            "params": {},
            "source_quote": str(f.get("Source quote") or f.get("Quote") or "").strip(),
            "source_key": str(f.get("Source key") or "").strip(),
            "airtable_id": r["id"],
        })

    # 6. Insights (Gaps)
    insights = []
    insight_resolvers = []
    for r in tables_by_name.get("Gaps", []):
        f = r.get("fields", {})
        uid = _single_owner(f, user_map)
        if not uid:
            continue
        gid = stable_uuid("insight", r["id"])
        st = f.get("Insight status")
        insights.append({
            "id": gid,
            "household_id": household_id,
            "user_id": uid,
            "scenario_id": resolve_scenario(uid, (f.get("Occasions") or [None])[0]),
            "category": f.get("Category") if f.get("Category") in CANONICAL_CATEGORIES else None,
            "layer": f.get("Layer") if f.get("Layer") in CANONICAL_LAYERS else None,
            "weather_band": _pick_weather_band(f.get("Weather bands")),
            "problem": str(f.get("Gap") or f.get("Missing piece") or "").strip(),
            "solution": str(f.get("Suggested solution") or "").strip(),
            "evidence": str(f.get("Evidence") or f.get("Notes") or "").strip(),
            "status": st if st in ("Open", "Accepted", "Rejected", "Closed") else "Open",
            "airtable_id": r["id"],
        })
        for wid in f.get("Resolver pieces") or []:
            iid = wardrobe_to_item.get(wid)
            if iid:
                insight_resolvers.append({"insight_id": gid, "item_id": iid})

    # 7. Activity Log (Decisions + Questions)
    activity_log = []
    for r in tables_by_name.get("Decisions", []):
        f = r.get("fields", {})
        uid = _single_owner(f, user_map) or (list(users.keys())[0] if users else None)
        if not uid:
            continue
        activity_log.append({
            "id": stable_uuid("decision", r["id"]),
            "household_id": household_id,
            "user_id": uid,
            "kind": "decision",
            "status": "logged",
            "title": str(f.get("Decision") or "").strip(),
            "body": str(f.get("Reason") or "").strip(),
            "answer_text": None,
            "payload": {"legacy_kind": f.get("Kind"), "date": f.get("Date")},
            "airtable_id": r["id"],
        })

    for r in tables_by_name.get("Questions", []):
        f = r.get("fields", {})
        uid = _single_owner(f, user_map) or (list(users.keys())[0] if users else None)
        if not uid:
            continue
        raw_st = str(f.get("Status") or "Open").strip().lower()
        st = "answered" if raw_st == "answered" else ("dismissed" if raw_st == "dismissed" else "open")
        activity_log.append({
            "id": stable_uuid("question", r["id"]),
            "household_id": household_id,
            "user_id": uid,
            "kind": "question",
            "status": st,
            "title": str(f.get("Question") or "").strip(),
            "body": str(f.get("Context") or "").strip(),
            "answer_text": str(f.get("Answer") or "").strip() or None,
            "payload": {},
            "airtable_id": r["id"],
        })

    return {
        "household": household,
        "users": list(users.values()),
        "scenarios": scenarios,
        "items": items,
        "item_owners": item_owners,
        "item_scenarios": item_scenarios,
        "outfits": outfits,
        "outfit_items": outfit_items,
        "policies": policies,
        "insights": insights,
        "insight_resolvers": insight_resolvers,
        "activity_log": activity_log,
        "media_assets": media_assets,
        "diagnostics": {
            "promoted_pairs_collapsed": len(promoted_watchlist_ids),
            "dead_config_rows_skipped": skipped_config,
            "items_by_stage": dict(collections.Counter(i["stage"] for i in items)),
            "policies_by_kind": dict(collections.Counter(p["kind"] for p in policies)),
            "media_by_type": dict(collections.Counter(m["entity_type"] for m in media_assets)),
            "locked_outfits": sum(1 for o in outfits if o["is_locked"]),
        },
    }


def fetch_entire_base(token, base_id):
    meta = call_json(token, f"{API}/meta/bases/{base_id}/tables")["tables"]
    bases = call_json(token, f"{API}/meta/bases")["bases"]
    base_name = next((b["name"] for b in bases if b["id"] == base_id), base_id)
    data = {}
    for t in meta:
        data[t["name"]] = fetch_all(token, f"{API}/{base_id}/{t['id']}", retry_429=True)
    return base_name, data


def apply_to_postgres(bundle, database_url):
    """Idempotently upsert transformed bundle into Postgres (requires psycopg)."""
    try:
        import psycopg
        from psycopg.types.json import Jsonb
    except ImportError:
        sys.exit("Install psycopg (`pip install psycopg[binary]`) to run --apply against Neon Postgres.")

    with psycopg.connect(database_url) as conn:
        with conn.cursor() as cur:
            h = bundle["household"]
            cur.execute(
                """INSERT INTO households (id, name, airtable_base_id)
                   VALUES (%s, %s, %s)
                   ON CONFLICT (airtable_base_id) DO UPDATE SET name = EXCLUDED.name""",
                (h["id"], h["name"], h["airtable_base_id"]),
            )
            for u in bundle["users"]:
                cur.execute(
                    """INSERT INTO users (id, household_id, user_key, display_name, is_active,
                       default_currency, repeat_cap_overall, repeat_exempt_cats, tryon_mode,
                       home_location, sizes, brands, budget_rules, profile, airtable_id)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s::garment_category[],%s,%s,%s,%s,%s,%s,%s)
                       ON CONFLICT (airtable_id) DO UPDATE SET
                         display_name=EXCLUDED.display_name, is_active=EXCLUDED.is_active,
                         repeat_cap_overall=EXCLUDED.repeat_cap_overall,
                         repeat_exempt_cats=EXCLUDED.repeat_exempt_cats,
                         tryon_mode=EXCLUDED.tryon_mode, home_location=EXCLUDED.home_location,
                         sizes=EXCLUDED.sizes, brands=EXCLUDED.brands,
                         budget_rules=EXCLUDED.budget_rules, profile=EXCLUDED.profile""",
                    (u["id"], u["household_id"], u["user_key"], u["display_name"], u["is_active"],
                     u["default_currency"], u["repeat_cap_overall"], u["repeat_exempt_cats"],
                     u["tryon_mode"], u["home_location"], Jsonb(u["sizes"]), Jsonb(u["brands"]),
                     Jsonb(u["budget_rules"]), Jsonb(u["profile"]), u["airtable_id"]),
                )
            for s in bundle["scenarios"]:
                cur.execute(
                    """INSERT INTO scenarios (id, household_id, user_id, name, slug, icon, brief,
                       kind, weather_band, target_outfits, repeat_cap, sort_order, start_date,
                       end_date, location, is_active, archived_at, airtable_id)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                       ON CONFLICT (airtable_id) DO UPDATE SET
                         name=EXCLUDED.name, icon=EXCLUDED.icon, brief=EXCLUDED.brief,
                         weather_band=EXCLUDED.weather_band, target_outfits=EXCLUDED.target_outfits,
                         repeat_cap=EXCLUDED.repeat_cap, sort_order=EXCLUDED.sort_order,
                         is_active=EXCLUDED.is_active, archived_at=EXCLUDED.archived_at""",
                    (s["id"], s["household_id"], s["user_id"], s["name"], s["slug"], s["icon"],
                     s["brief"], s["kind"], s["weather_band"], s["target_outfits"], s["repeat_cap"],
                     s["sort_order"], s["start_date"], s["end_date"], s["location"], s["is_active"],
                     s["archived_at"], s["airtable_id"]),
                )
            for it in bundle["items"]:
                cur.execute(
                    """INSERT INTO items (id, household_id, user_id, stage, status, was_watchlisted,
                       brand_name, name, short_name, category, layer, color, size_label, weather_mode,
                       price_cents, original_price_cents, currency, purchased_on, product_url,
                       order_ref, sku, decision, recommendation, reason, decided_on, last_checked_on,
                       is_rejected, reject_reason, rejection_reasons, notes, collage_crop,
                       collage_cutout_url, airtable_wardrobe_id, airtable_watchlist_id)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::rejection_reason[],%s,%s,%s,%s,%s)
                       ON CONFLICT (id) DO UPDATE SET
                         stage=EXCLUDED.stage, status=EXCLUDED.status, price_cents=EXCLUDED.price_cents,
                         original_price_cents=EXCLUDED.original_price_cents, decision=EXCLUDED.decision,
                         recommendation=EXCLUDED.recommendation, is_rejected=EXCLUDED.is_rejected,
                         reject_reason=EXCLUDED.reject_reason, rejection_reasons=EXCLUDED.rejection_reasons,
                         notes=EXCLUDED.notes""",
                    (it["id"], it["household_id"], it["user_id"], it["stage"], it["status"],
                     it["was_watchlisted"], it["brand_name"], it["name"], it["short_name"],
                     it["category"], it["layer"], it["color"], it["size_label"], it["weather_mode"],
                     it["price_cents"], it["original_price_cents"], it["currency"], it["purchased_on"],
                     it["product_url"], it["order_ref"], it["sku"], it["decision"], it["recommendation"],
                     it["reason"], it["decided_on"], it["last_checked_on"], it["is_rejected"],
                     it["reject_reason"], it["rejection_reasons"], it["notes"], it["collage_crop"],
                     it["collage_cutout_url"], it["airtable_wardrobe_id"], it["airtable_watchlist_id"]),
                )
            for edge in bundle["item_owners"]:
                cur.execute("INSERT INTO item_owners (item_id, user_id) VALUES (%s,%s) ON CONFLICT DO NOTHING",
                            (edge["item_id"], edge["user_id"]))
            for edge in bundle["item_scenarios"]:
                cur.execute("INSERT INTO item_scenarios (item_id, scenario_id) VALUES (%s,%s) ON CONFLICT DO NOTHING",
                            (edge["item_id"], edge["scenario_id"]))
            for o in bundle["outfits"]:
                cur.execute(
                    """INSERT INTO outfits (id, household_id, user_id, scenario_id, outfit_number,
                       name, is_locked, is_rejected, reject_reason, rejection_reasons, is_retired,
                       tryon_signature, tryon_generated_by, last_updated_by, airtable_id)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::rejection_reason[],%s,%s,%s,%s,%s)
                       ON CONFLICT (airtable_id) DO UPDATE SET
                         name=EXCLUDED.name, is_locked=EXCLUDED.is_locked, is_rejected=EXCLUDED.is_rejected,
                         reject_reason=EXCLUDED.reject_reason, rejection_reasons=EXCLUDED.rejection_reasons,
                         is_retired=EXCLUDED.is_retired, tryon_signature=EXCLUDED.tryon_signature""",
                    (o["id"], o["household_id"], o["user_id"], o["scenario_id"], o["outfit_number"],
                     o["name"], o["is_locked"], o["is_rejected"], o["reject_reason"],
                     o["rejection_reasons"], o["is_retired"], o["tryon_signature"],
                     o["tryon_generated_by"], o["last_updated_by"], o["airtable_id"]),
                )
            for edge in bundle["outfit_items"]:
                cur.execute("INSERT INTO outfit_items (outfit_id, item_id, role) VALUES (%s,%s,%s) ON CONFLICT DO NOTHING",
                            (edge["outfit_id"], edge["item_id"], edge["role"]))
            for p in bundle["policies"]:
                cur.execute(
                    """INSERT INTO policies (id, household_id, user_id, kind, status, title, statement,
                       scenario_id, categories, weather_band, params, source_quote, source_key, airtable_id)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s::garment_category[],%s,%s,%s,%s,%s)
                       ON CONFLICT (airtable_id) DO UPDATE SET
                         status=EXCLUDED.status, statement=EXCLUDED.statement, source_quote=EXCLUDED.source_quote""",
                    (p["id"], p["household_id"], p["user_id"], p["kind"], p["status"], p["title"],
                     p["statement"], p["scenario_id"], p["categories"], p["weather_band"],
                     Jsonb(p["params"]), p["source_quote"], p["source_key"], p["airtable_id"]),
                )
            for g in bundle["insights"]:
                cur.execute(
                    """INSERT INTO insights (id, household_id, user_id, scenario_id, category, layer,
                       weather_band, problem, solution, evidence, status, airtable_id)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                       ON CONFLICT (airtable_id) DO UPDATE SET
                         problem=EXCLUDED.problem, solution=EXCLUDED.solution, status=EXCLUDED.status""",
                    (g["id"], g["household_id"], g["user_id"], g["scenario_id"], g["category"],
                     g["layer"], g["weather_band"], g["problem"], g["solution"], g["evidence"],
                     g["status"], g["airtable_id"]),
                )
            for edge in bundle["insight_resolvers"]:
                cur.execute("INSERT INTO insight_resolvers (insight_id, item_id) VALUES (%s,%s) ON CONFLICT DO NOTHING",
                            (edge["insight_id"], edge["item_id"]))
            for a in bundle["activity_log"]:
                cur.execute(
                    """INSERT INTO activity_log (id, household_id, user_id, kind, status, title, body,
                       answer_text, payload, airtable_id)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                       ON CONFLICT (airtable_id) DO NOTHING""",
                    (a["id"], a["household_id"], a["user_id"], a["kind"], a["status"], a["title"],
                     a["body"], a["answer_text"], Jsonb(a["payload"]), a["airtable_id"]),
                )
            for m in bundle["media_assets"]:
                cur.execute(
                    """INSERT INTO media_assets (id, household_id, user_id, entity_type, entity_id,
                       storage_url, thumbnail_url, mime_type, width, height, sort_order, is_primary,
                       is_generated, airtable_attachment_id)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                       ON CONFLICT (airtable_attachment_id) DO NOTHING""",
                    (m["id"], m["household_id"], m["user_id"], m["entity_type"], m["entity_id"],
                     m["storage_url"], m["thumbnail_url"], m["mime_type"], m["width"], m["height"],
                     m["sort_order"], m["is_primary"], m["is_generated"], m["airtable_attachment_id"]),
                )
        conn.commit()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", required=True, help="Airtable base ID (app...)")
    ap.add_argument("--dry-run", action="store_true", help="Transform live Airtable data and print counts only")
    ap.add_argument("--apply", action="store_true", help="Upsert transformed records into DATABASE_URL Postgres")
    args = ap.parse_args()
    if not args.dry_run and not args.apply:
        ap.error("specify --dry-run or --apply")
    token = os.environ.get("AIRTABLE_TOKEN", "")
    if not token:
        sys.exit("Set AIRTABLE_TOKEN in the environment.")
    base_name, raw_tables = fetch_entire_base(token, args.base)
    bundle = transform_base(args.base, base_name, raw_tables)
    summary = {
        "users": len(bundle["users"]),
        "scenarios": len(bundle["scenarios"]),
        "items": len(bundle["items"]),
        "item_owners": len(bundle["item_owners"]),
        "item_scenarios": len(bundle["item_scenarios"]),
        "outfits": len(bundle["outfits"]),
        "outfit_items": len(bundle["outfit_items"]),
        "policies": len(bundle["policies"]),
        "insights": len(bundle["insights"]),
        "insight_resolvers": len(bundle["insight_resolvers"]),
        "activity_log": len(bundle["activity_log"]),
        "media_assets": len(bundle["media_assets"]),
        "diagnostics": bundle["diagnostics"],
    }
    print(json.dumps(summary, indent=2))
    if args.apply:
        db_url = os.environ.get("DATABASE_URL", "")
        if not db_url:
            sys.exit("Set DATABASE_URL to run --apply.")
        apply_to_postgres(bundle, db_url)
        print("Applied idempotent upsert to Postgres successfully.")


if __name__ == "__main__":
    main()
