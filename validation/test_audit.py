import copy
import unittest
from audit import audit


def piece(id, tags, layer="Base"):
    return dict(id=id, owners=["u"], status="Kept", acquisition="Owned", rejected=False, layer=layer, tags=tags)


def look(id, items, **kwargs):
    o = dict(id=id, owners=["u"], occasion="Office", scenario_kind="Standing",
             locked=False, rejected=False, retired=False, shopping_picks=[],
             groups=dict(base=items, warm=[], insulation=[]), protected={"name": id})
    o.update(kwargs)
    return o


def sample():
    return dict(user_id="u", pieces=[piece("a", ["Office"]), piece("b", ["Office"]), piece("c", ["Office"])],
                looks=[look("l1", ["a", "b"], locked=True)], before_looks=[look("l1", ["a", "b"], locked=True)],
                changed_ids=[], limits={"Base": dict(per_occasion=2, overall=3), "Shoes": None},
                occasion_caps={"Office": 10}, targets={"Office": 5}, blank_exceptions={})


class AuditTests(unittest.TestCase):
    def test_clean_target_and_capacity(self):
        result = audit(sample())
        self.assertEqual(result["violations"], [])
        self.assertEqual(result["locked_vs_target"]["Office"]["shortfall"], 4)
        self.assertEqual(result["per_piece_remaining_upper_bound"]["Office"]["a"], 1)

    def test_blank_and_exception(self):
        s = sample()
        s["pieces"][0]["tags"] = []
        self.assertIn("untagged", [i["code"] for i in audit(s)["violations"]])
        s["blank_exceptions"]["a"] = "decision-approved"
        self.assertFalse(audit(s)["violations"])
        self.assertEqual(len(audit(s)["blank_exceptions_used"]), 1)

    def test_wrong_occasion_and_unknown_status(self):
        s = sample()
        s["pieces"][0]["tags"] = ["Home"]
        s["pieces"][1]["status"] = "Unknown"
        self.assertEqual({"occasion_violation", "piece_ineligible"}, {i["code"] for i in audit(s)["violations"]})

    def test_lock_protection(self):
        s = sample()
        s["looks"][0]["protected"]["name"] = "changed"
        self.assertIn("locked_changed", [i["code"] for i in audit(s)["violations"]])

    def test_repeats_duplicate_rejected(self):
        s = sample()
        s["looks"] += [look("l2", ["a", "b"]), look("l3", ["a", "c"]),
                       look("old", ["a", "c"], rejected=True)]
        s["changed_ids"] = ["l2", "l3"]
        result = audit(s)
        self.assertTrue({"duplicate_composition", "rejected_exact", "occasion_repeat_cap"} <= {i["code"] for i in result["violations"]})
        self.assertEqual(result["max_occasion_uses"], 3)
        self.assertTrue(result["batch_violation_count"])

    def test_once_across_layers_and_exempt(self):
        s = sample()
        s["pieces"][0]["layer"] = "Shoes"
        s["looks"][0]["groups"]["warm"] = ["a"]
        s["before_looks"] = copy.deepcopy(s["looks"])
        result = audit(s)
        self.assertFalse(result["violations"])
        self.assertEqual(result["max_overall_uses"], 1)
        self.assertIsNone(result["per_piece_remaining_upper_bound"]["Office"]["a"])


if __name__ == "__main__":
    unittest.main()
