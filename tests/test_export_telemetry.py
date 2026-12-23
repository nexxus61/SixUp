"""Phase 4C-1: scripts/export_telemetry.py — the v2 telemetry export for the ΔM and C* calibration.

Offline: the fixture tests/fixtures/telemetry_v2_sample.json stands in for Supabase, and the Supabase path is
tested with a fake urlopen (no network). The integer v2 scoring is checked against the six worked examples of
docs/game-rules.md §8 (untaxed and taxed), so the Python copy cannot drift from src/engine/scoring.js.
"""

import csv
import importlib.util
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIXTURE = ROOT / "tests" / "fixtures" / "telemetry_v2_sample.json"
SPEC = importlib.util.spec_from_file_location("export_telemetry", ROOT / "scripts" / "export_telemetry.py")
et = importlib.util.module_from_spec(SPEC)
sys.modules["export_telemetry"] = et
SPEC.loader.exec_module(et)


def hand(player, mode, base, errors, m_pct, shadow, tools=0):
    """A prepared hand built through prepare_hands (the same path as real rows)."""
    rows = [{"user_id": player, "puzzle_date": "2026-12-20", "mode": mode, "base_score": base, "errors": errors,
             "max_multiplier": m_pct / 100, "tool_tax_pct": tools * et.TOOL_TAX_PCT[mode], "shadow_score_v1": shadow}]
    hands, skipped = et.prepare_hands(rows)
    assert not skipped, skipped
    return hands[0]


class ScoringParityTest(unittest.TestCase):
    def test_constants_are_the_locked_v2_values(self):
        self.assertEqual(et.TOOL_TAX_PCT, {"easy": 10, "medium": 7, "hard": 4})
        self.assertEqual(et.LEGACY_TOOL_TAX_PCT, {"easy": 3, "medium": 8, "hard": 12})
        self.assertEqual(et.SHIELDS_MAX, {"easy": 2, "medium": 2, "hard": 1})
        # Phase 4B-5c: the shields, then up to 6 wrong blind locks (src/engine/scoring.js MAX_ERRORS)
        self.assertEqual(et.MAX_ERRORS, {"easy": 8, "medium": 8, "hard": 7})
        self.assertEqual(et.MAX_ERRORS, {m: et.SHIELDS_MAX[m] + 6 for m in et.MODES})
        self.assertEqual(et.BONUS_THRESHOLD, 400)

    def test_six_worked_examples(self):
        # (mode, base, errors, mPct, {taxed tools: (shownPct, final)}) — docs/game-rules.md §8
        examples = [
            ("easy", 976, 0, 120, {1: (107, 1044), 0: (119, 1161)}),
            ("medium", 743, 2, 180, {1: (136, 1010), 0: (146, 1085)}),
            ("hard", 863, 1, 230, {2: (184, 1588), 1: (192, 1657), 0: (200, 1726)}),
            ("hard", 492, 2, 230, {1: (115, 566), 0: (120, 590)}),
            ("easy", 1000, 0, 100, {2: (80, 800)}),
            ("medium", 688, 4, 195, {0: (146, 1004)}),
        ]
        for mode, base, errors, m_pct, cases in examples:
            for tools, (shown, final) in cases.items():
                got = et.score_v2(mode, base, errors, m_pct, tools * et.TOOL_TAX_PCT[mode])
                self.assertEqual((got["shown_pct"], got["final"]), (shown, final), (mode, base, tools))

    def test_one_multiplier_rule_for_every_level_and_number_of_errors(self):
        # v2.9.0: only base > 400 opens the bonus (the reference values of applyScoringV2, Medium ×1.65)
        for base, errors, eff, final in [(847, 1, 148, 1254), (757, 2, 139, 1052), (663, 4, 128, 849), (343, 4, 100, 343)]:
            got = et.score_v2("medium", base, errors, 165, 0)
            self.assertEqual((got["eff_pct"], got["final"]), (eff, final), (base, errors))
        for mode in et.MODES:
            for base in (0, 400, 401, 688, 757, 1000):
                scores = {tuple(et.score_v2(mode, base, errors, 180, 0).values()) for errors in range(et.MAX_ERRORS[mode] + 1)}
                self.assertEqual(len(scores), 1, (mode, base))
            with self.assertRaises(ValueError):
                et.score_v2(mode, 500, et.MAX_ERRORS[mode] + 1, 180, 0)

    def test_taxed_tools_reads_current_and_legacy_rates(self):
        self.assertEqual([et.taxed_tools(c, "hard") for c in (0, 4, 8, 12, 24)], [0, 1, 2, 1, 2])
        self.assertEqual(et.taxed_tools(16, "medium"), 2)
        with self.assertRaises(ValueError):
            et.taxed_tools(5, "easy")

    def test_multiplier_values_from_postgrest(self):
        self.assertEqual([et.m_pct_of(v) for v in (1.95, "1.95", 2.3, "2.30", 1)], [195, 195, 230, 230, 100])


class PrepareHandsTest(unittest.TestCase):
    def setUp(self):
        self.rows = et.load_fixture(FIXTURE)
        self.hands, self.skipped = et.prepare_hands(self.rows, salt="s")

    def test_invalid_rows_are_skipped_with_a_reason(self):
        self.assertEqual(len(self.hands), 10)
        self.assertEqual(self.skipped, {"bad-mode": 1, "bad-multiplier-or-tax": 1})

    def test_untaxed_final_is_recomputed_and_mismatches_flagged(self):
        medium = [h["tax_free_final_v2"] for h in self.hands if h["mode"] == "medium"]
        self.assertEqual(medium, [1728, 1085, 1398, 565, 1800])
        flagged = [h for h in self.hands if h["reported_mismatch"]]
        self.assertEqual(len(flagged), 1)
        self.assertEqual((flagged[0]["tax_free_final_v2"], flagged[0]["tax_free_final_reported"]), (2300, 9999))

    def test_a_hand_reported_under_the_old_shield_rule_is_rescored_and_no_mismatch(self):
        # hands 1 and 3 of the fixture: 2 and 3 errors on Medium, reported ×1.00 by a client before v2.9.0
        self.assertEqual([(h["tax_free_final_reported"], h["tax_free_final_v2"], h["reported_mismatch"])
                          for h in (self.hands[1], self.hands[3])], [(743, 1085, False), (500, 565, False)])
        row = dict(self.rows[1], tax_free_final_v2=1085)
        self.assertFalse(et.prepare_hands([row])[0][0]["reported_mismatch"], "a v2.9.0 client reports the new score")
        self.assertTrue(et.prepare_hands([dict(row, tax_free_final_v2=744)])[0][0]["reported_mismatch"])
        one_error = dict(self.rows[2], tax_free_final_v2=863)
        self.assertTrue(et.prepare_hands([one_error])[0][0]["reported_mismatch"], "1 error always had its bonus")

    def test_derived_fields(self):
        first = self.hands[0]
        self.assertEqual(first["accuracy_a"], 0.96)
        self.assertTrue(first["bonus_active"])
        self.assertEqual(first["b_times_a"], 936.96)
        self.assertEqual(first["f_minus_110s"], -142.0)
        two_errors = self.hands[1]                          # Medium, 2 errors: base 743 > 400, so the bonus is active
        self.assertTrue(two_errors["bonus_active"])
        self.assertAlmostEqual(two_errors["b_times_a"], 743 * 343 / 600, places=4)
        taxed = self.hands[2]                               # Medium, 1 tool (7 %)
        self.assertEqual((taxed["taxed_tools"], taxed["final_v2"], taxed["tax_free_final_v2"]), (1, 1303, 1398))

    def test_blind_mode_partial_hands_are_kept(self):
        # Phase 4B-5c: a blind partial hand ends with SHIELDS_MAX + 2 … MAX_ERRORS errors and must reach ΔM / C*
        rows = [{"user_id": "u", "puzzle_date": "2026-12-20", "mode": mode, "base_score": base, "errors": errors,
                 "max_multiplier": m_pct / 100, "tool_tax_pct": 0}
                for mode, base, errors, m_pct in [("easy", 64, 8, 120), ("medium", 628, 4, 180), ("medium", 60, 8, 180),
                                                  ("hard", 619, 3, 230), ("hard", 30, 7, 230), ("easy", 600, 3, 120),
                                                  ("hard", 492, 2, 230)]]
        hands, skipped = et.prepare_hands(rows)
        self.assertEqual(skipped, {})
        self.assertEqual(len(hands), 7)
        self.assertTrue(all(not h["won"] for h in hands))
        self.assertEqual([h["shields_broken"] for h in hands], [2, 2, 2, 1, 1, 2, 1])
        medium = hands[1]                                   # Medium above 400: ×1.30 → 816 (as the server, v2.9.0)
        self.assertEqual((medium["bonus_active"], medium["tax_free_final_v2"]), (True, 816))
        self.assertEqual((hands[2]["bonus_active"], hands[2]["tax_free_final_v2"]), (False, 60))
        hard = hands[3]                                     # Hard keeps its bonus above 400: ×1.47 → 910
        self.assertEqual((hard["bonus_active"], hard["tax_free_final_v2"]), (True, 910))
        self.assertEqual(hands[4]["tax_free_final_v2"], 30)

    def test_errors_above_max_errors_are_skipped(self):
        rows = [{"user_id": "u", "puzzle_date": "2026-12-20", "mode": mode, "base_score": 100, "errors": errors,
                 "max_multiplier": 1.2 if mode == "easy" else 2.3, "tool_tax_pct": 0}
                for mode, errors in [("easy", 9), ("medium", 9), ("hard", 8), ("hard", -1)]]
        hands, skipped = et.prepare_hands(rows)
        self.assertEqual((hands, skipped), ([], {"bad-base-or-errors": 4}))

    def test_players_are_pseudonymous(self):
        ids = {h["player"] for h in self.hands}
        self.assertEqual(len(ids), 3)
        self.assertTrue(all(len(p) == 12 and all(c in "0123456789abcdef" for c in p) for p in ids))
        raw = {r["user_id"] for r in self.rows}
        self.assertFalse(ids & raw)
        other, _ = et.prepare_hands(self.rows, salt="t")
        self.assertNotEqual(ids, {h["player"] for h in other}, "the salt changes every pseudonym")


class DeltaMTest(unittest.TestCase):
    def test_fixture_value_matches_the_formula(self):
        hands, _ = et.prepare_hands(et.load_fixture(FIXTURE))
        report = et.delta_m_report(hands, iterations=400, seed=7)
        # Σ(F − 1.10·S) = +31; Σ_active(B·a) = every hand above 400, whatever its errors
        expected = -31 / (976 * 0.96 + 743 * 343 / 600 + 863 * 463 / 600 + 500 * 100 / 600 + 1000)
        self.assertAlmostEqual(report["delta_m"], expected, places=5)
        self.assertEqual((report["hands"], report["players"], report["active_hands"]), (5, 3, 5))
        lo, hi = report["ci95"]
        self.assertLessEqual(lo, report["delta_m"])
        self.assertGreaterEqual(hi, report["delta_m"])
        self.assertFalse(report["applicable"])
        self.assertIn("fewer than 2000 Medium hands", report["reasons_not_applicable"])
        self.assertEqual(report, et.delta_m_report(hands, iterations=400, seed=7), "deterministic for a seed")

    def _many(self, shadow, players=40, per_player=50):
        # base 1000, no error, ×1.50 → F = 1500, B·a = 1000: ΔM = −(1500 − 1.10·S) / 1000
        return [hand(f"p{i}", "medium", 1000, 0, 150, shadow) for i in range(players) for _ in range(per_player)]

    def test_rule_applies_and_rounds(self):
        report = et.delta_m_report(self._many(1400), iterations=200, seed=1)   # ΔM = +0.04
        self.assertTrue(report["applicable"])
        self.assertEqual(report["recommended_offset"], 0.04)
        self.assertEqual(report["recommended_range"], [1.34, 1.99])
        report = et.delta_m_report(self._many(1300), iterations=200, seed=1)   # ΔM = −0.07
        self.assertEqual(report["recommended_offset"], -0.07)
        self.assertEqual(report["recommended_range"], [1.23, 1.88])

    def test_rule_caps_at_minus_0_10_and_ignores_small_values(self):
        self.assertEqual(et.delta_m_report(self._many(1200), 100, 1)["recommended_offset"], -0.10)  # ΔM = −0.18
        small = et.delta_m_report(self._many(1355), 100, 1)                                        # ΔM = −0.0095
        self.assertFalse(small["applicable"])
        self.assertIn("|ΔM| < 0.02", small["reasons_not_applicable"])
        self.assertEqual(et.round_offset(-0.065), -0.07)

    def test_ci_including_zero_blocks_the_rule(self):
        # 4 players, 500 hands each: two at ΔM ≈ +0.10, two at ΔM ≈ −0.10 → the player bootstrap straddles 0
        hands = [hand(f"p{i}", "medium", 1000, 0, 150, 1455 if i % 2 else 1273) for i in range(4) for _ in range(500)]
        report = et.delta_m_report(hands, iterations=300, seed=3)
        self.assertEqual(report["hands"], 2000)
        self.assertLess(report["ci95"][0], 0)
        self.assertGreater(report["ci95"][1], 0)
        self.assertFalse(report["applicable"])
        self.assertIn("the 95 % CI does not exclude 0", report["reasons_not_applicable"])

    def test_no_active_hand_gives_no_estimate(self):
        report = et.delta_m_report([hand("p", "medium", 300, 0, 150, 280)], 50, 1)
        self.assertIsNone(report["delta_m"])
        self.assertIsNone(report["ci95"])


class CStarTest(unittest.TestCase):
    def test_break_even_and_net_effect(self):
        hands = [hand("a", "medium", 1000, 0, 180, 0, tools=0), hand("b", "medium", 1000, 0, 180, 0, tools=0),
                 hand("c", "medium", 900, 0, 180, 0, tools=1), hand("d", "medium", 863, 1, 180, 0, tools=2)]
        report = et.c_star_report(hands)["medium"]
        f0 = 1800                                            # 1000 × 1.80
        f1 = et.score_v2("medium", 900, 0, 180, 0)["final"]
        f2 = et.score_v2("medium", 863, 1, 180, 0)["final"]
        self.assertEqual(report["hands_by_taxed_tools"], {"0": 2, "1": 1, "2": 1})
        self.assertEqual(report["tool_use_rate"], 0.5)
        self.assertAlmostEqual(report["c_star_pct_one_tool"], (1 - f0 / f1) * 100, places=3)
        self.assertAlmostEqual(report["c_star_pct_per_tool_two_tools"], (1 - f0 / f2) / 2 * 100, places=3)
        self.assertAlmostEqual(report["net_effect_pct_one_tool"], (f1 * 0.93 / f0 - 1) * 100, places=3)
        self.assertEqual(report["current_tax_pct_per_tool"], 7)
        empty = et.c_star_report([])["hard"]
        self.assertEqual((empty["hands"], empty["tool_use_rate"], empty["c_star_pct_one_tool"]), (0, None, None))

    def test_b2_rate(self):
        hands, _ = et.prepare_hands(et.load_fixture(FIXTURE))
        self.assertEqual(et.c_star_report(hands)["medium"]["b2_rate"], 0.2)


class CliTest(unittest.TestCase):
    def test_fixture_export_writes_csv_and_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = io.StringIO()
            with redirect_stdout(out):
                code = et.main(["--input", str(FIXTURE), "--out-dir", tmp, "--bootstrap", "100", "--salt", "x"])
            self.assertEqual(code, 0)
            self.assertIn("10 hands, 3 players (2 rows skipped)", out.getvalue())
            with open(Path(tmp) / "telemetry_hands.csv", newline="", encoding="utf-8") as handle:
                rows = list(csv.DictReader(handle))
            self.assertEqual(len(rows), 10)
            self.assertEqual(list(rows[0]), et.HAND_COLUMNS)
            self.assertEqual(rows[0]["bonus_active"], "true")
            self.assertEqual(rows[0]["k_before_first_error"], "")
            with open(Path(tmp) / "telemetry_players.csv", newline="", encoding="utf-8") as handle:
                players = list(csv.DictReader(handle))
            self.assertEqual(sum(int(p["hands"]) for p in players), 10)
            summary = json.loads((Path(tmp) / "calibration_summary.json").read_text(encoding="utf-8"))
            self.assertEqual(summary["hands"], 10)
            self.assertEqual(summary["reported_mismatches"], 1)
            self.assertEqual(set(summary["c_star"]), {"easy", "medium", "hard"})
            self.assertEqual(len(json.loads((Path(tmp) / "telemetry_hands.json").read_text(encoding="utf-8"))), 10)

    def test_csv_only_and_errors(self):
        with tempfile.TemporaryDirectory() as tmp:
            with redirect_stdout(io.StringIO()):
                self.assertEqual(et.main(["--input", str(FIXTURE), "--out-dir", tmp, "--format", "csv",
                                          "--bootstrap", "10"]), 0)
            self.assertFalse((Path(tmp) / "telemetry_hands.json").exists())
            self.assertTrue((Path(tmp) / "calibration_summary.json").exists())
            err = io.StringIO()
            with redirect_stderr(err):
                self.assertEqual(et.main(["--out-dir", tmp]), 2)
                self.assertEqual(et.main(["--input", str(Path(tmp) / "missing.json"), "--out-dir", tmp]), 2)
                self.assertEqual(et.main(["--source", "supabase", "--out-dir", tmp], env={}), 2)
            self.assertIn("SUPABASE_SERVICE_ROLE_KEY", err.getvalue())

    def test_supabase_source_pages_with_the_service_key(self):
        rows = et.load_fixture(FIXTURE)
        requests = []

        class Response:
            def __init__(self, body):
                self.body = body

            def read(self):
                return self.body

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

        def opener(request, timeout):
            requests.append(request)
            query = dict(p.split("=", 1) for p in request.full_url.split("?", 1)[1].split("&"))
            offset, limit = int(query["offset"]), int(query["limit"])
            return Response(json.dumps(rows[offset:offset + limit]).encode("utf-8"))

        fetched = et.fetch_supabase("https://ref.supabase.co/", "service-key", since="2026-12-16", page_size=5,
                                    opener=opener)
        self.assertEqual(len(fetched), len(rows))
        self.assertEqual(len(requests), 3, "5 + 5 + 2 rows")
        first = requests[0]
        self.assertTrue(first.full_url.startswith("https://ref.supabase.co/rest/v1/telemetry_v2?select=%2A"))
        self.assertIn("puzzle_date=gte.2026-12-16", first.full_url)
        self.assertEqual(first.get_header("Apikey"), "service-key")
        self.assertEqual(first.get_header("Authorization"), "Bearer service-key")
        self.assertTrue(first.get_header("User-agent").startswith("SixUp-telemetry-export/"))

        with tempfile.TemporaryDirectory() as tmp, redirect_stdout(io.StringIO()):
            env = {"SUPABASE_URL": "https://ref.supabase.co", "SUPABASE_SERVICE_ROLE_KEY": "k"}
            self.assertEqual(et.main(["--source", "supabase", "--out-dir", tmp, "--bootstrap", "10"],
                                     opener=opener, env=env), 0)

        def broken(request, timeout):
            raise OSError("proxy refused")

        with self.assertRaises(et.ExportError):
            et.fetch_supabase("https://ref.supabase.co", "k", opener=broken)


if __name__ == "__main__":
    unittest.main()
