"""Unit tests for setup/migrate_to_postgres.py (synthetic data only)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from migrate_to_postgres import parse_price_cents, transform_base


class MigrateToPostgresTests(unittest.TestCase):
    def test_price_parsing(self):
        self.assertEqual(parse_price_cents(58.5, "GBP"), (5850, None, "GBP"))
        self.assertEqual(parse_price_cents("", "", "58 GBP (sale, was 105 GBP)"), (5800, 10500, "GBP"))
        self.assertEqual(parse_price_cents("$44.99", ""), (4499, None, "USD"))

    def test_collapses_promoted_pair_and_skips_dead_config(self):
        tables = {
            "Users": [{"id": "recU1", "fields": {"Name": "Alex", "User key": "alex", "Active": True}}],
            "Config": [
                {"id": "recC1", "fields": {"Key": "legacy.repo_version", "Value": "3.6", "Users": ["recU1"]}},
                {"id": "recC2", "fields": {"Key": "outfit_repeat_cap_overall", "Value": "6", "Users": ["recU1"]}},
            ],
            "Terms": [{"id": "recT1", "fields": {"Facet": "Occasion", "Term": "Office", "Icon": "💼", "Order": 1, "Users": ["recU1"]}}],
            "Dressing Scenarios": [
                {"id": "recS1", "fields": {"Scenario": "Office", "Occasion": "Office", "Kind": "Standing", "Target outfits": 12, "Repeat cap": 3, "Active": True, "Users": ["recU1"]}},
                {"id": "recS2", "fields": {"Scenario": "Offsite Trip", "Occasion": "Office", "Kind": "Trip", "Target outfits": 5, "Repeat cap": 3, "Active": True, "Users": ["recU1"]}},
            ],
            "Shopping Shortlist": [
                {"id": "recWL1", "fields": {"Product": "Navy Blazer", "Brand": "Cos", "Category": "Outerwear", "Status": "Purchased", "Decision": "Liked", "Price": 150, "Currency": "USD", "Users": ["recU1"]}},
                {"id": "recWL2", "fields": {"Product": "Linen Shirt", "Brand": "Zara", "Category": "Shirts", "Status": "Watchlisted", "Price": 50, "Original price": 80, "Currency": "EUR", "Users": ["recU1"]}},
            ],
            "My Wardrobe": [
                {"id": "recW1", "fields": {"Item": "Navy Blazer", "Category": "Outerwear", "Layer": "Warm", "Status": "Kept", "Watchlist source": ["recWL1"], "Scenario preference": ["Office"], "Users": ["recU1"]}},
                {"id": "recW2", "fields": {"Item": "Old Tee", "Category": "Shirts", "Layer": "Base", "Status": "Out of style", "Users": ["recU1"]}},
            ],
            "Outfits": [
                {"id": "recO1", "fields": {"Outfit": "Look 1", "No.": 1, "Occasion": "Office", "Locked": True, "Wardrobe Items": ["recW1"], "Shopping picks": ["recWL2"], "Users": ["recU1"]}},
            ],
            "Rules": [{"id": "recR1", "fields": {"Rule": "No brown with black", "Kind": "Must", "Status": "Active", "Users": ["recU1"]}}],
            "Styling Preferences": [{"id": "recSP1", "fields": {"Preference": "Relaxed fit", "Source quote": "prefer relaxed", "Users": ["recU1"]}}],
            "Gaps": [{"id": "recG1", "fields": {"Gap": "Need navy chinos", "Insight status": "Open", "Category": "Pants", "Users": ["recU1"]}}],
            "Decisions": [{"id": "recD1", "fields": {"Decision": "Locked #1", "Reason": "Great fit", "Users": ["recU1"]}}],
            "Questions": [{"id": "recQ1", "fields": {"Question": "Hot or cold?", "Status": "Open", "Users": ["recU1"]}}],
        }
        b = transform_base("appTEST0000000001", "Test Base", tables)
        # Promoted pair (recW1 + recWL1) collapsed into 1 item; total items = 3 (not 4)
        self.assertEqual(len(b["items"]), 3)
        self.assertEqual(b["diagnostics"]["promoted_pairs_collapsed"], 1)
        self.assertEqual(b["diagnostics"]["dead_config_rows_skipped"], 1)
        self.assertEqual(b["users"][0]["repeat_cap_overall"], 6)
        self.assertEqual(b["scenarios"][0]["icon"], "💼")
        self.assertEqual([s["slug"] for s in b["scenarios"]], ["office", "offsite-trip"])
        # Out of style item enforces is_rejected=True
        out_item = next(i for i in b["items"] if i["airtable_wardrobe_id"] == "recW2")
        self.assertTrue(out_item["is_rejected"])
        # Watchlist item keeps typed Original price
        wl_item = next(i for i in b["items"] if i["airtable_watchlist_id"] == "recWL2")
        self.assertEqual(wl_item["stage"], "watchlist")
        self.assertEqual(wl_item["price_cents"], 5000)
        self.assertEqual(wl_item["original_price_cents"], 8000)
        # Policies unify Rules + Styling Preferences cleanly
        self.assertEqual(b["diagnostics"]["policies_by_kind"], {"must": 1, "preference": 1})
        # Outfit links both owned recW1 and watchlist recWL2 in unified outfit_items
        self.assertEqual(len(b["outfit_items"]), 2)


if __name__ == "__main__":
    unittest.main()
