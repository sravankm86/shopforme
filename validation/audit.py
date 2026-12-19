"""Read-only outfit audit. See README.md for the normalized snapshot contract."""
import argparse
import collections
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from repeat_caps import category_exempt, resolve_repeat_caps

LAYERS = ("base", "warm", "insulation")
INELIGIBLE = {"Return started", "Returned", "Worn out", "Outgrown", "Passed on", "Out of style"}


def audit(snapshot):
    user = snapshot["user_id"]
    pieces = {p["id"]: p for p in snapshot["pieces"]}
    looks = snapshot["looks"]
    prior = {o["id"]: o for o in snapshot["before_looks"]}
    changed = set(snapshot["changed_ids"])
    limits = snapshot["limits"]  # resolved applicable limits, null means explicitly unlimited
    repeat_caps = resolve_repeat_caps(snapshot)
    occasion_caps = snapshot["occasion_caps"]
    exceptions = snapshot["blank_exceptions"]  # piece ID -> recorded evidence ID
    targets = snapshot["targets"]
    aliases = snapshot.get("occasion_aliases", {})
    issues, blank_used = [], []
    usage, per_occasion, standing, locked, total = (collections.defaultdict(set) for _ in range(5))
    combos = collections.defaultdict(list)

    def issue(code, records, detail):
        issues.append({"code": code, "records": list(records), "detail": detail,
                       "touches_batch": bool(changed.intersection(records))})

    def occasion(o):
        return aliases.get(o["occasion"], o["occasion"])

    def links(o):
        return [p for group in LAYERS for p in o["groups"][group]]

    def composition(o):
        # Preserve role membership; a common source ID identifies a promoted physical piece.
        return tuple(tuple(sorted({pieces.get(p, {}).get("physical_id") or p for p in o["groups"][g]}))
                     for g in LAYERS) + (tuple(sorted(set(o["shopping_picks"]))),)

    def live(o):
        return not o["rejected"] and not o["retired"] and not o["shopping_picks"]

    def applicable(p):
        return not p["owners"] or user in p["owners"]

    def eligible(p):
        return (not p["rejected"] and
                (p["status"] in ("", "Kept") or
                 (p["status"] == "Unconfirmed" and p["acquisition"] == "Ordered")))

    ids = [o["id"] for o in looks]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate outfit IDs in snapshot")
    if len(pieces) != len(snapshot["pieces"]):
        raise ValueError("duplicate piece IDs in snapshot")
    after = {o["id"]: o for o in looks}
    for oid, o in prior.items():
        if o["owners"] != [user]:
            issue("baseline_owner", [oid], "baseline outfit is not solely owned by resolved user")
            continue
        if o["locked"]:
            other = after.get(oid)
            fields = ("owners", "occasion", "groups", "shopping_picks", "locked", "rejected", "retired", "scenario_kind", "protected")
            if not other or any(o[k] != other[k] for k in fields):
                issue("locked_changed", [oid], "locked record missing or protected fields changed")
    rejected = {composition(o) for o in looks if o["owners"] == [user] and o["rejected"]}
    # Historical rejection in baseline remains relevant even if a record was changed after.
    rejected |= {composition(o) for o in prior.values() if o["owners"] == [user] and o["rejected"]}
    for o in looks:
        oid = o["id"]
        if o["owners"] != [user]:
            issue("outfit_owner", [oid], "not solely owned by resolved user")
            continue
        if o["locked"] and o["rejected"]:
            issue("both_judgments", [oid], "Locked and Reject both set")
        if o["rejected"] or o["retired"]:
            continue
        occ = occasion(o)
        if not occ:
            issue("missing_occasion", [oid], "no occasion")
        for pid in set(links(o)):
            p = pieces.get(pid)
            if not p or not applicable(p):
                issue("piece_scope", [oid], pid)
                continue
            if not eligible(p):
                issue("piece_ineligible", [oid], pid + ": " + p["status"])
            tags = {aliases.get(t, t) for t in p["tags"]}
            if tags and occ not in tags:
                issue("occasion_violation", [oid], pid + " not tagged " + occ)
            elif not tags:
                if exceptions.get(pid):
                    blank_used.append({"outfit": oid, "piece": pid, "evidence": exceptions[pid]})
                else:
                    issue("untagged", [oid], pid)
        signature = composition(o)
        if signature in rejected:
            issue("rejected_exact", [oid], "matches a rejected physical composition")
        if not live(o):
            continue
        combos[signature].append(oid)
        total[occ].add(oid)
        if o["locked"]:
            locked[occ].add(oid)
        if o["scenario_kind"] == "Standing":
            standing[occ].add(oid)
        for pid in set(links(o)):
            usage[pid].add(oid)
            per_occasion[(pid, occ)].add(oid)
    for same in combos.values():
        if len(same) > 1:
            issue("duplicate_composition", same, "same physical composition across active owned looks")
    for pid, used in usage.items():
        if pid not in pieces or not applicable(pieces[pid]):
            continue
        role = pieces[pid]["layer"]
        if category_exempt(pieces[pid], repeat_caps["exempt_categories"]):
            continue
        if role not in limits:
            issue("limit_unknown", sorted(used), pid + " has no resolved limit or exemption")
            continue
        cap = limits[role]
        if cap is None:
            cap = {"overall": repeat_caps["overall"], "per_occasion": None}
        n = cap["overall"] if cap.get("overall") is not None else repeat_caps["overall"]
        if n is not None and len(used) > n:
            issue("overall_cap", sorted(used), f"{pid}: {len(used)} > {n}")
        for (p, occ), subset in per_occasion.items():
            m = cap.get("by_occasion", {}).get(occ, cap.get("per_occasion"))
            if p == pid and m is not None and len(subset) > m:
                issue("occasion_repeat_cap", sorted(subset), f"{pid} / {occ}: {len(subset)} > {m}")
    for occ, cap in occasion_caps.items():
        if cap is not None and len(standing[occ]) > cap:
            issue("standing_cap", sorted(standing[occ]), f"{occ}: {len(standing[occ])} > {cap}")
    for oid in changed - set(after):
        issue("missing_expected_write", [oid], "expected outfit absent")
    # Per-piece usage/remaining capacity: upper bounds only; caller checks role combinations and other Musts.
    capacity = {}
    for pid, p in pieces.items():
        if not applicable(p) or not eligible(p):
            continue
        if category_exempt(p, repeat_caps["exempt_categories"]):
            cap = None
        elif p["layer"] not in limits:
            continue
        else:
            cap = limits[p["layer"]]
            if cap is None:
                cap = {"overall": repeat_caps["overall"], "per_occasion": None}
        tags = {aliases.get(t, t) for t in p["tags"]}
        if not tags and not exceptions.get(pid):
            continue
        for occ in set(targets) | set(occasion_caps) | set(total):
            if tags and occ not in tags:
                continue
            overall = None if cap is None or cap["overall"] is None else max(0, cap["overall"] - len(usage[pid]))
            per = None if cap is None else cap.get("by_occasion", {}).get(occ, cap.get("per_occasion"))
            remaining = [v for v in (overall, None if per is None else max(0, per-len(per_occasion[pid, occ]))) if v is not None]
            capacity.setdefault(occ, {})[pid] = min(remaining) if remaining else None
    return {
        "outfit_records": len(looks), "expected_changed": len(changed),
        "active_owned": sum(len(v) for v in total.values()),
        "active_by_occasion": {k: len(v) for k, v in sorted(total.items())},
        "locked_vs_target": {k: {"locked": len(locked[k]), "target": n,
                                  "shortfall": None if n is None else max(0, n-len(locked[k]))}
                             for k, n in targets.items()},
        "max_overall_uses": max(map(len, usage.values()), default=0),
        "max_occasion_uses": max(map(len, per_occasion.values()), default=0),
        "per_piece_remaining_upper_bound": capacity,
        "blank_exceptions_used": blank_used, "violations": issues,
        "batch_violation_count": sum(i["touches_batch"] for i in issues),
        "other_violation_count": sum(not i["touches_batch"] for i in issues),
        "manual_checks_required": ["other scoped Musts and weather/role fit", "near-rejected cores and actual combination feasibility",
                                   "watchlist dependency transfer", "exact images/order/accessibility and import source coverage",
                                   "authorized source evidence and expected field write readback"]
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", help="private normalized JSON snapshot; never commit personal data")
    args = parser.parse_args()
    try:
        with open(args.snapshot, encoding="utf-8") as source:
            result = audit(json.load(source))
    except (ValueError, TypeError, KeyError, OSError) as error:
        print("Incomplete snapshot: " + str(error), file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2))
    return 1 if result["violations"] else 0


if __name__ == "__main__":
    sys.exit(main())
