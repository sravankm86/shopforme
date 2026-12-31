import json, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_base

HERE = os.path.dirname(os.path.abspath(__file__))
SCHEMA = os.path.join(HERE, "..", "schema", "wardrobe-base.schema.json")

class SelectChoices(unittest.TestCase):
    def test_appends_missing_choice_and_keeps_ids(self):
        existing = [{"id": "selKept", "name": "Kept", "color": "blueLight2"}, {"id": "selOld", "name": "Returned"}]
        self.assertEqual(build_base.missing_select_choices(existing, ["Kept", "Out of style"]), ["Out of style"])
        merged = build_base.merged_select_choices(existing, ["Kept", "Out of style"])
        self.assertEqual([c["name"] for c in merged], ["Kept", "Returned", "Out of style"])
        self.assertEqual(merged[0]["id"], "selKept")
        self.assertEqual(merged[1]["id"], "selOld")
        self.assertNotIn("id", merged[2])
        self.assertTrue(merged[2]["color"])

    def test_leaves_complete_and_unidentified_choices_alone(self):
        existing = [{"id": "selKept", "name": "Kept"}]
        self.assertIsNone(build_base.merged_select_choices(existing, ["Kept"]))
        self.assertIsNone(build_base.merged_select_choices([{"name": "Kept"}], ["Out of style"]))
        self.assertIsNone(build_base.merged_select_choices([], ["Out of style"]))

    def test_schema_keeps_out_of_style(self):
        with open(SCHEMA) as f:
            schema = json.load(f)
        self.assertEqual(schema["version"], "4.25")
        status = next(f for t in schema["tables"] if t["name"] == "My Wardrobe" for f in t["fields"] if f["name"] == "Status")
        self.assertIn("Out of style", status["choices"])
        self.assertEqual(status["choices"], ["Unconfirmed", "Kept", "Return started", "Returned", "Outgrown", "Passed on", "Out of style"])
        terms = [t for t in schema["seed"]["Terms"] if t["Facet"] == "Piece status" and t["Term"] == "Out of style"]
        self.assertEqual(len(terms), 1)
        with open(os.path.join(HERE, "..", "schema", "CHANGES.md")) as f:
            changes = f.read()
        self.assertIn("Current version: 4.25", changes)
        scenario = next(t for t in schema["tables"] if t["name"] == "Dressing Scenarios")
        names = [f["name"] for f in scenario["fields"]]
        for field in ("Icon", "Brief", "Weather band", "Target outfits", "Repeat cap", "Active", "Sort order", "Archived"):
            self.assertIn(field, names)
        for dead in ("Outfit target", "Weather bands", "Frequency", "Climate", "Formality", "Style DNA"):
            self.assertNotIn(dead, names)
        shop = next(t for t in schema["tables"] if t["name"] == "Shopping Shortlist")
        shop_names = [f["name"] for f in shop["fields"]]
        self.assertIn("Currency", shop_names)
        self.assertIn("Original price", shop_names)
        self.assertNotIn("Legacy Price", shop_names)
        outfits = next(t for t in schema["tables"] if t["name"] == "Outfits")
        outfit_names = [f["name"] for f in outfits["fields"]]
        for dead in ("Look", "Good", "Rating", "Human override", "Images", "Warm layer (old text)", "Insulation (old text)"):
            self.assertNotIn(dead, outfit_names)
        all_field_names = {f["name"] for t in schema["tables"] for f in t["fields"]}
        self.assertNotIn("Migration key", all_field_names)
        self.assertNotIn("Rejection archive", json.dumps(schema))

if __name__ == "__main__":
    unittest.main()
