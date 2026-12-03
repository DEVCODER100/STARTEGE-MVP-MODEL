"""Offline tests with a fake model. No network, no cost."""
import json
import tempfile
import unittest
from pathlib import Path

import adgen

WORDS = ["lantern", "harbor", "violin", "cactus", "glacier", "pepper", "compass", "orchard", "anvil", "meadow",
         "rocket", "teapot", "walrus", "ribbon", "quarry", "saddle", "beacon", "tunnel", "mosaic", "pillow"]


def fake_model(goal_type="other", quote=None, headline="Fresh bread, close by"):
    def call(system, content, temperature, max_tokens):
        if "the researcher" in system:
            data = {"benefits": [], "goal_type": goal_type, "goal_quote": quote}
        elif "the idea maker" in system:
            data = {"banned": list("abcde"), "concepts": [{"title": w, "idea": f"{w} {w[::-1]} {w}"} for w in WORDS]}
        elif "the critic" in system:
            data = {"verdicts": [{"id": f"r{r}-{i}", "pass": True} for r in (1, 2) for i in (1, 2, 3, 4)]}
        elif "the art director" in system:
            data = {"ads": [{"concept_id": f"r1-{i}", "headline": headline, "cta": "Buy now",
                             "image_prompt": "A loaf.", "layout": {"text_zone": "middle"}} for i in (1, 2, 3)]}
        else:
            data = {"checks": [{"concept_id": f"r1-{i}", "ok": True} for i in (1, 2, 3)]}
        return json.dumps(data)

    return call


class PipelineTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.history = Path(tmp.name) / "history.json"
        self.brief = {"business_description": "A neighbourhood bakery."}

    def test_no_cta_without_clear_goal_and_space_is_reserved(self):
        result = adgen.run(fake_model("sales", "buy our bread"), self.brief, self.history)
        self.assertFalse(result["cta_allowed"])  # the quote is not in the input
        self.assertEqual([a["cta"] for a in result["ads"]], [None] * 3)
        self.assertEqual(result["ads"][0]["layout"]["text_zone"], "bottom")
        self.assertIn("negative space", result["ads"][0]["image_prompt"])

    def test_cta_with_stated_goal(self):
        self.brief["goal"] = "Get more sales"
        result = adgen.run(fake_model("sales", "more sales"), self.brief, self.history)
        self.assertEqual(result["ads"][0]["cta"], "Buy now")

    def test_invented_number_is_withheld(self):
        result = adgen.run(fake_model(headline="50% off bread"), self.brief, self.history)
        self.assertEqual(result["ads"], [])
        self.assertEqual(len(result["withheld_ads"]), 3)

    def test_saved_concepts_are_not_repeated(self):
        adgen.run(fake_model(), self.brief, self.history)
        again = adgen.run(fake_model(), self.brief, self.history)
        self.assertEqual(again["ads"], [])
        self.assertTrue(all(c["reason"] == "repeats a saved concept" for c in again["concepts"]))
        self.assertGreaterEqual(len(adgen.load_history(self.history)), 40)

    def test_usage_is_totalled(self):
        totals = adgen.new_usage()
        adgen.add_usage(totals, {"prompt_tokens": 10, "completion_tokens": 5, "cost": 0.01})
        adgen.add_usage(totals, {"prompt_tokens": 1})
        line = adgen.usage_line("m", totals)
        self.assertIn("2 calls, 11 input tokens, 5 output tokens, cost $0.0100 (incomplete", line)

    def run_with_checks(self, checks):
        base = fake_model()
        calls = []

        def call(system, *args):
            calls.append(system)
            if "the art director" in system:
                return json.dumps({"ads": [{"concept_id": f"r1-{i}", "headline": f"Bread number {WORDS[i]}",
                                            "image_prompt": "A loaf."} for i in (1, 2, 3, 4)]})
            if "the fact checker" in system:
                return json.dumps({"checks": checks})
            return base(system, *args)

        return adgen.run(call, self.brief, self.history), calls

    def test_flagged_headline_is_rewritten_without_extra_calls(self):
        checks = [{"concept_id": "r1-1", "ok": False, "problem": "claim", "fixed_headline": "Bread, nearby"}]
        checks += [{"concept_id": f"r1-{i}", "ok": True} for i in (2, 3, 4)]
        result, calls = self.run_with_checks(checks)
        self.assertEqual([a["concept_id"] for a in result["ads"]], ["r1-1", "r1-2", "r1-3"])
        self.assertEqual(result["ads"][0]["headline"], "Bread, nearby")
        self.assertEqual(result["ads"][0]["rewritten_from"]["problem"], "claim")
        self.assertEqual(len(calls), 5)

    def test_unfixable_ad_is_replaced_by_next_best(self):
        checks = [{"concept_id": "r1-1", "ok": False, "problem": "claim", "fixed_headline": None}]
        checks += [{"concept_id": f"r1-{i}", "ok": True} for i in (2, 3, 4)]
        result, calls = self.run_with_checks(checks)
        self.assertEqual([a["concept_id"] for a in result["ads"]], ["r1-2", "r1-3", "r1-4"])
        self.assertEqual(result["warnings"], [])
        self.assertEqual(len(calls), 5)

    def test_idea_maker_and_critic_get_the_bans(self):
        _, calls = self.run_with_checks([])
        for role in ("the idea maker", "the critic"):
            system = next(c for c in calls if role in c)
            self.assertIn("text-based", system)
        self.assertIn("polygraph", next(c for c in calls if "the critic" in c))


if __name__ == "__main__":
    unittest.main()
