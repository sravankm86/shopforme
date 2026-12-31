"""Synthetic migration regression: a broad legacy occasion must not collapse."""
import unittest
from migrate_to_postgres import stable_uuid, transform_base


def rec(id, **fields):
    return {"id": id, "fields": fields}


class ScenarioTagMigrationTest(unittest.TestCase):
    def test_expands_broad_tags_without_crossing_profiles_or_inventing_untagged_preferences(self):
        fixtures = {
            "Users": [rec("u1", Name="Member A", Active=True), rec("u2", Name="Member B", Active=True)],
            "Dressing Scenarios": [
                rec("s1", Users=["u1"], Scenario="Hot events", Occasion="Event", Active=True, Kind="Standing", **{"Weather band":"Hot"}),
                rec("s2", Users=["u1"], Scenario="Cold events", Occasion="Event", Active=True, Kind="Standing", **{"Weather band":"Cold"}),
                rec("s3", Users=["u1"], Scenario="Archived events", Occasion="Event", Active=False, Archived=True, Kind="Standing"),
                rec("s4", Users=["u2"], Scenario="Other events", Occasion="Event", Active=True, Kind="Standing"),
            ],
            "My Wardrobe": [
                rec("w1", Users=["u1"], Item="Confirmed piece", Status="Kept", **{"Scenario preference":["Event"]}),
                rec("w2", Users=["u1"], Item="Untitled tag", Status="Kept", **{"Scenario preference":[]}),
                rec("w3", Users=["u1"], Item="Specifically tagged", Status="Kept", **{"Scenario preference":["Hot events"]}),
            ],
            "Shopping Shortlist": [
                rec("p1", Users=["u1"], Product="Potential piece", **{"Scenario preference":["Event"]}),
            ],
            "Outfits": [
                rec("o1", Users=["u1"], Outfit="Saved look", **{"No.":1,"Wardrobe Items":["w1"],"Dressing Scenarios":["s1"]}),
            ],
        }
        bundle=transform_base("synthetic","Synthetic",fixtures)
        def tags(source_id,kind="item"):
            return {e["scenario_id"] for e in bundle["item_scenarios"] if e["item_id"]==stable_uuid(kind,source_id)}
        expected={stable_uuid("scenario","s1"),stable_uuid("scenario","s2")}
        self.assertEqual(tags("w1"),expected)
        self.assertEqual(tags("w2"),set())
        self.assertEqual(tags("w3"),{stable_uuid("scenario","s1")})
        self.assertEqual(tags("p1","item_wl"),expected)
        self.assertEqual(bundle["outfits"][0]["scenario_id"],stable_uuid("scenario","s1"))


if __name__ == "__main__":
    unittest.main()
