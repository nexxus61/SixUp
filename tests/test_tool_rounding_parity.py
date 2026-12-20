"""Phase 4B-5: JS / Python parity of the approximate-value rounding.

The approximate-value tool (src/engine/tools.js ``roundHalfUpToStep``) rounds a card value ``v`` to a step ``s``
with ``c = floor((v + s/2) / s) * s`` (a true half always rounds up, also for negative values), computed on
integers scaled by ``10^k`` (k = the decimals of v and s) so decimal steps carry no floating-point error.
tests/fixtures/tool_rounding_vectors.json holds the JS results (the JS test checks that the engine still
returns them); this test runs the same formula in Python on positive, negative and half values.
Offline: no network, no JavaScript runtime needed.
"""

import json
import math
import unittest
from pathlib import Path

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "tool_rounding_vectors.json"
MAX_DECIMALS = 10


def js_round(x):
    """JavaScript Math.round: floor(x + 0.5) (Python's round() is banker's rounding)."""
    return math.floor(x + 0.5)


def decimals_of(x):
    """Decimals of a number as written (64.15 -> 2, 1990 -> 0); same tolerance as tools.js decimalsOf."""
    for d in range(MAX_DECIMALS):
        scaled = x * 10 ** d
        if abs(scaled - js_round(scaled)) <= 1e-9 * max(1, abs(scaled)):
            return d
    return MAX_DECIMALS


def round_half_up_to_step(v, s):
    """c = floor((v + s/2) / s) * s on integers scaled by 10^k: floor((2V + S) / (2S)) * S / 10^k."""
    k = max(decimals_of(v), decimals_of(s))
    f = 10 ** k
    big_v = js_round(v * f)
    big_s = js_round(s * f)
    return ((2 * big_v + big_s) // (2 * big_s)) * big_s / f


class ToolRoundingParityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.vectors = json.loads(FIXTURE.read_text(encoding="utf-8"))["vectors"]

    def test_fixture_covers_positive_negative_half_and_decimal_cases(self):
        values = [vec["v"] for vec in self.vectors]
        steps = [vec["s"] for vec in self.vectors]
        self.assertGreaterEqual(len(self.vectors), 40)
        self.assertTrue(any(v < 0 for v in values))
        self.assertTrue(any(v > 0 for v in values))
        self.assertTrue(any(s < 1 for s in steps))
        halves = [vec for vec in self.vectors if (vec["v"] / vec["s"]) % 1 == 0.5]
        self.assertTrue(any(vec["v"] < 0 for vec in halves))
        self.assertTrue(any(vec["v"] > 0 for vec in halves))

    def test_python_formula_matches_the_js_results(self):
        for vec in self.vectors:
            with self.subTest(v=vec["v"], s=vec["s"]):
                self.assertEqual(round_half_up_to_step(vec["v"], vec["s"]), vec["expected"])

    def test_plain_float_formula_agrees_for_integer_values_and_steps(self):
        for vec in self.vectors:
            v, s = vec["v"], vec["s"]
            if float(v).is_integer() and float(s).is_integer():
                with self.subTest(v=v, s=s):
                    self.assertEqual(math.floor((v + s / 2) / s) * s, vec["expected"])

    def test_half_always_rounds_up_toward_plus_infinity(self):
        self.assertEqual(round_half_up_to_step(2.5, 1), 3)
        self.assertEqual(round_half_up_to_step(-2.5, 1), -2)
        self.assertEqual(round_half_up_to_step(-41.25, 0.5), -41)
        self.assertEqual(round_half_up_to_step(64.15, 0.1), 64.2)
        self.assertEqual(round_half_up_to_step(-33.45, 0.1), -33.4)
        self.assertEqual(round_half_up_to_step(-2550, 100), -2500)
        self.assertEqual(round_half_up_to_step(1.005, 0.01), 1.01)


if __name__ == "__main__":
    unittest.main()
