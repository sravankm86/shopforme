"""Unit tests for validation/ops.py (synthetic fixtures, no live data)."""
import unittest
from ops import (
    check_postgres_readiness,
    compute_capacity,
    dedupe_item,
    normalize_url,
    preflight_candidates,
)


def base_snapshot():
    return {
        "user_id": "u1",
        "pieces": [
            {"id": "p_shirt_1", "owners": ["u1"], "layer": "Base", "category": "Shirts", "status": "Kept", "acquisition": "", "rejected": False, "tags": ["Office"], "weather_mode": "All"},
            {"id": "p_shirt_hot", "owners": ["u1"], "layer": "Base", "category": "Shirts", "status": "Kept", "acquisition": "", "rejected": False, "tags": ["Office"], "weather_mode": "Hot"},
            {"id": "p_pant_cold", "owners": ["u1"], "layer": "Base", "category": "Pants", "status": "Kept", "acquisition": "", "rejected": False, "tags": ["Office"], "weather_mode": "Cold"},
            {"id": "p_shoe_1", "owners": ["u1"], "layer": "Shoes", "category": "Shoes", "status": "Kept", "acquisition": "", "rejected": False, "tags": ["Office"], "weather_mode": "All"},
            {"id": "p_out", "owners": ["u1"], "layer": "Base", "category": "Shirts", "status": "Out of style", "acquisition": "", "rejected": True, "tags": ["Office"], "weather_mode": "All"},
            {"id": "p_home", "owners": ["u1"], "layer": "Base", "category": "Pants", "status": "Kept", "acquisition": "", "rejected": False, "tags": ["Home"], "weather_mode": "All"},
        ],
        "looks": [
            {
                "id": "o1", "owners": ["u1"], "occasion": "Office", "scenario_kind": "Standing",
                "groups": {"base": ["p_shirt_1", "p_shoe_1"], "warm": [], "insulation": []},
                "shopping_picks": [], "locked": True, "rejected": False, "retired": False, "protected": {},
            },
            {
                "id": "o_rej", "owners": ["u1"], "occasion": "Office", "scenario_kind": "Standing",
                "groups": {"base": ["p_shirt_hot", "p_shoe_1"], "warm": [], "insulation": []},
                "shopping_picks": [], "locked": False, "rejected": True, "retired": False, "protected": {},
            },
        ],
        "before_looks": [],
        "changed_ids": [],
        "limits": {
            "Base": {"overall": 2, "per_occasion": 1},
            "Warm": {"overall": 3, "per_occasion": 2},
            "Insulation": {"overall": 3, "per_occasion": 2},
        },
        "occasion_caps": {"Office": 15, "Home": 10},
        "blank_exceptions": {},
        "targets": {"Office": 5},
    }


class OpsTests(unittest.TestCase):
    def test_capacity_summary(self):
        res = compute_capacity(base_snapshot(), scenario="Office")
        office = res["scenarios"]["Office"]
        self.assertEqual(office["per_piece_remaining"]["p_shirt_1"], 0)
        self.assertEqual(office["per_piece_remaining"]["p_shirt_hot"], 1)
        self.assertIsNone(office["per_piece_remaining"]["p_shoe_1"])
        self.assertEqual(office["by_layer"]["Shoes"]["unlimited"], 1)

    def test_preflight_catches_caps_weather_reject_and_allows_home_no_shoes(self):
        snap = base_snapshot()
        candidates = [
            # 0: valid Home look without shoes
            {"occasion": "Home", "groups": {"base": ["p_home"], "warm": [], "insulation": []}},
            # 1: valid Office look using p_pant_cold + p_shoe_1
            {"occasion": "Office", "groups": {"base": ["p_pant_cold", "p_shoe_1"], "warm": [], "insulation": []}},
            # 2: cumulative cap breach on p_pant_cold (per_occasion cap=1 already consumed by cand 1)
            {"occasion": "Office", "groups": {"base": ["p_pant_cold", "p_shoe_1"], "warm": [], "insulation": []}},
            # 3: mixed Hot + Cold weather conflict
            {"occasion": "Office", "groups": {"base": ["p_shirt_hot", "p_pant_cold", "p_shoe_1"], "warm": [], "insulation": []}},
            # 4: matches rejected exact composition (p_shirt_hot + p_shoe_1)
            {"occasion": "Office", "groups": {"base": ["p_shirt_hot", "p_shoe_1"], "warm": [], "insulation": []}},
            # 5: ineligible Out of style piece
            {"occasion": "Office", "groups": {"base": ["p_out", "p_shoe_1"], "warm": [], "insulation": []}},
        ]
        res = preflight_candidates(snap, candidates)
        self.assertFalse(res["ok"])
        self.assertEqual(res["accepted_count"], 2)
        self.assertEqual([c["index"] for c in res["accepted"]], [0, 1])
        by_idx = {r["index"]: r["reasons"] for r in res["rejected"]}
        self.assertIn("duplicate_composition", by_idx[2])
        self.assertIn("weather_conflict:Hot+Cold", by_idx[3])
        self.assertIn("rejected_exact", by_idx[4])
        self.assertTrue(any(r.startswith("piece_ineligible:p_out") for r in by_idx[5]))

    def test_dedupe_url_normalization_and_returned_block(self):
        self.assertEqual(
            normalize_url("https://Example.com/p/123/?utm_source=ig&color=navy&fbclid=xyz"),
            "https://example.com/p/123?color=navy",
        )
        existing = [
            {"id": "w1", "brand": "Cos", "name": "Merino Polo", "color": "Navy", "size": "M", "status": "Kept", "product_url": "https://cos.com/polo?utm_medium=email"},
            {"id": "w2", "brand": "Zara", "name": "Linen Trousers", "color": "Sand", "size": "32", "status": "Returned", "order_ref": "ORD-99-L1"},
        ]
        r_exact = dedupe_item(existing, {"brand": "Cos", "name": "Merino Polo", "color": "Navy", "size": "M"})
        self.assertEqual(r_exact["action"], "reuse_canonical")
        r_ret = dedupe_item(existing, {"order_ref": "ORD-99-L1", "brand": "Zara", "name": "Linen Trousers"})
        self.assertEqual(r_ret["action"], "block_returned_or_removed")
        r_url_only = dedupe_item(existing, {"brand": "Cos", "name": "Different Variant", "color": "Black", "size": "L", "product_url": "https://cos.com/polo/"})
        self.assertEqual(r_url_only["action"], "ask_user")
        r_new = dedupe_item(existing, {"brand": "Uniqlo", "name": "Oxford Shirt", "color": "White", "size": "M"})
        self.assertEqual(r_new["action"], "create_new")

    def test_export_check_flags_sql_constraint_violations(self):
        data = {
            "Users": [{"id": "recU1", "fields": {"User key": "u1", "Active": True}}],
            "My Wardrobe": [
                {"id": "recW1", "fields": {"Users": ["recU1"], "Category": "Shirts", "Status": "Kept"}},
                {"id": "recW2", "fields": {"Users": ["recU1"], "Category": "Bags", "Status": "Out of style", "Reject": False}},
            ],
            "Shopping Shortlist": [],
            "Outfits": [
                {"id": "recO1", "fields": {"Users": ["recU1"], "No.": 1, "Locked": True, "Reject": True, "Wardrobe Items": ["recW1"]}},
                {"id": "recO2", "fields": {"Users": [], "No.": 1, "Wardrobe Items": ["recMISSING"]}},
            ],
            "Rules": [],
            "Budget Rules": [],
            "Styling Preferences": [],
            "Gaps": [],
            "Sizes": [],
        }
        res = check_postgres_readiness(data)
        self.assertFalse(res["ready_for_postgres"])
        codes = res["issues_by_code"]
        self.assertEqual(codes["noncanonical_category"], 1)
        self.assertEqual(codes["out_of_style_unmarked_reject"], 1)
        self.assertEqual(codes["locked_and_rejected"], 1)
        self.assertEqual(codes["invalid_owner_count"], 1)
        self.assertEqual(codes["dangling_wardrobe_fk"], 1)


if __name__ == "__main__":
    unittest.main()
