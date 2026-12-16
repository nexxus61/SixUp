"""Offline tests for scripts/validate_data_pool.py (standard library only, no network).

Synthetic pools in a temporary folder cover: a clean pool (manifest written), broken
records, schema drift, impossible or invalid drawRules, inventory problems (leftover and
missing files), warnings (answer leak, mobile overflow, value/display mismatch) and a
read-only smoke run over the real data/categories folder.

Run:  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "scripts" / "validate_data_pool.py"
WORKFLOW = REPO / ".github" / "workflows" / "build-data.yml"
IDS = ("alpha-height", "beta-year", "gamma-area")


def load_module():
    spec = importlib.util.spec_from_file_location("validate_data_pool", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def item(n: int, value, *, unit: str = "m", label: str | None = None, sub: str = "Somewhere") -> dict:
    display = str(value) if unit == "year" else f"{value:,} {unit}"
    return {"id": f"Q{1000 + n}", "label": label or f"Item {n:03d}", "sub": sub, "value": value,
            "display": display, "sourceRef": f"Synthetic source Q{1000 + n}"}


def category(cid: str, *, unit: str = "m", values=None, rules=None) -> dict:
    values = values if values is not None else [100 + 40 * i for i in range(40)]
    items = [item(i, v, unit=unit) for i, v in enumerate(values)]
    return {"id": cid, "group": "groupX", "title": f"Synthetic {cid}", "prompt": "Sort these.",
            "unit": unit, "normalSort": "asc", "directions": {"asc": "Low → High", "desc": "High → Low"},
            "drawRules": rules or ({"allowEqual": False, "minGapAbs": 1} if unit == "year"
                                   else {"allowEqual": False, "minGapPct": 5}),
            "sourceNote": "Synthetic test data.",
            "sources": [{"name": "fake", "url": "https://example.invalid/", "retrievedAt": "2026-01-01T00:00:00Z",
                         "sha256": "0" * 64, "bytes": 1}],
            "generatedAt": "2026-01-01T00:00:00Z", "generator": "test", "itemCount": len(items), "items": items}


class ValidateDataPoolTests(unittest.TestCase):
    def setUp(self):
        self.v = load_module()
        self.root = Path(tempfile.mkdtemp(prefix="sixup-audit-test-"))
        self.folder = self.root / "data" / "categories"
        self.folder.mkdir(parents=True)
        self.v.EXPECTED_CATEGORIES = IDS
        self.pool = {"alpha-height": category("alpha-height"),
                     "beta-year": category("beta-year", unit="year", values=list(range(1900, 1960))),
                     "gamma-area": category("gamma-area", unit="km²", values=[10 * 2 ** i for i in range(20)])}

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def write(self, raw: dict[str, str] | None = None) -> None:
        for cid, data in self.pool.items():
            (self.folder / f"{cid}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        for name, text in (raw or {}).items():
            (self.folder / name).write_text(text, encoding="utf-8")

    def run_main(self, raw: dict[str, str] | None = None) -> tuple[int, str]:
        self.write(raw)
        code = self.v.main(["--root", str(self.root), "--hands", "200"])
        report = (self.root / "data" / "reports" / "pool-audit-report.md").read_text(encoding="utf-8")
        return code, report

    @property
    def manifest(self) -> Path:
        return self.root / "data" / "manifest.json"

    # -- clean pool -----------------------------------------------------------------
    def test_clean_pool_writes_manifest_and_changes_nothing(self):
        self.write()
        before = {p.name: p.read_bytes() for p in self.folder.iterdir()}
        code = self.v.main(["--root", str(self.root), "--hands", "200"])
        self.assertEqual(code, 0)
        self.assertEqual({p.name: p.read_bytes() for p in self.folder.iterdir()}, before)
        report = (self.root / "data" / "reports" / "pool-audit-report.md").read_text(encoding="utf-8")
        self.assertIn("Status: **PASSED**", report)
        self.assertIn("| id | items | normalSort | drawRules | min → max | draw 1000/1000 | warns | status |", report)
        self.assertIn("| alpha-height | 40 | asc | minGapPct 5, allowEqual false | 100 m → 1,660 m | 200/200 | 0 | PASS |",
                      report)
        self.assertIn("PASS — all 3 files share one schema", report)
        self.assertIn("minGapPct → |a − b| / min(|a|, |b|) × 100 ≥ minGapPct", report)
        manifest = json.loads(self.manifest.read_text(encoding="utf-8"))
        self.assertEqual((manifest["categoryCount"], manifest["itemCount"]), (3, 120))
        entry = manifest["categories"][0]
        self.assertEqual(set(entry), {"id", "file", "title", "itemCount", "normalSort", "drawRules", "sha256"})
        self.assertEqual(entry["file"], "data/categories/alpha-height.json")
        self.assertEqual(entry["sha256"], hashlib.sha256(before["alpha-height.json"]).hexdigest())

    # -- broken records ---------------------------------------------------------------
    def test_broken_records_fail(self):
        items = self.pool["alpha-height"]["items"]
        items[0]["sub"] = None
        items[1]["value"] = "42"
        items[2]["display"] = ""
        del items[3]["sourceRef"]
        items[4]["id"] = items[5]["id"]
        items[6]["label"] = items[7]["label"].upper()
        items[8]["label"] = "Q123456"
        items[9]["label"] = "Tom &amp; Jerry"
        items[10]["sub"] = "Bad � text"
        items[11]["label"] = "Tab\there"
        items[12]["sub"] = "Trailing "
        items[13]["label"] = "&#39;Quoted&#39;"
        raw = json.dumps(self.pool["alpha-height"]).replace('"value": 1660', '"value": NaN')
        self.pool.pop("alpha-height")
        code, report = self.run_main({"alpha-height.json": raw})
        self.assertEqual(code, 1)
        self.assertFalse(self.manifest.exists())
        fails = report.split("## FAIL", 1)[1].split("## WARN", 1)[0]
        for expected in ("NaN/Infinity literal(s) in the file: NaN", "`sub` is null",
                         "`value` is not a finite number ('42')", "`display` is empty", "`sourceRef` missing",
                         f"duplicate id 'Q1005' (2×)", "duplicate label (case-insensitive): 'ITEM 007', 'Item 007'",
                         "`label` is a raw Wikidata QID ('Q123456')", "`label` has an HTML entity ('Tom &amp; Jerry')",
                         "`label` has an HTML entity ('&#39;Quoted&#39;')",
                         "`sub` has a broken character U+FFFD", "`label` has a tab or line break",
                         "`sub` has leading or trailing spaces ('Trailing ')", "`value` is not a finite number (nan)"):
            self.assertIn(expected, fails)
        self.assertIn("Status: **FAILED**", report)
        self.assertIn("NOT written", report)

    # -- schema drift -----------------------------------------------------------------
    def test_schema_drift_is_listed_and_blocks_manifest(self):
        self.pool["beta-year"]["note"] = "extra top-level key"
        self.pool["gamma-area"]["items"][0]["extra"] = 1
        self.pool["gamma-area"]["sources"][0]["cacheKey"] = "raw.json"
        self.pool["alpha-height"]["directions"] = {"asc": "Up", "desc": "Down", "up": "x"}
        code, report = self.run_main()
        self.assertEqual(code, 1)
        self.assertFalse(self.manifest.exists())
        schema = report.split("## Schema", 1)[1].split("## FAIL", 1)[0]
        self.assertIn("top-level keys: 1 file(s) differ from the shape used by 2 file(s) (extra note:string) — beta-year",
                      schema)
        self.assertIn("item keys: 1 file(s) differ", schema)
        self.assertIn("extra extra:number", schema)
        self.assertIn("sources entries: 1 file(s) differ from the shape used by 2 file(s) (extra cacheKey:string) — "
                      "gamma-area", schema)
        self.assertIn("directions: 1 file(s) differ", schema)
        self.assertIn("FAIL: 1;", report)                       # directions also fail the header check
        self.assertIn("schema differences: 4", report)
        self.assertIn("Status: **FAILED**", report)

    def test_schema_only_status(self):
        self.pool["gamma-area"]["sources"][0]["cacheKey"] = "raw.json"
        code, report = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("Status: **NOT CLEAN — 0 FAIL, but schema differences (manifest blocked)**", report)
        self.assertFalse(self.manifest.exists())

    def test_optional_source_fields_are_accepted_other_differences_are_not(self):
        # Group 1-2 style: extra tracking fields on some entries, even mixed inside one file
        alpha = self.pool["alpha-height"]["sources"]
        alpha[0].update({"querySha256": "1" * 64, "rawFile": "data/raw/alpha.json"})
        alpha.append({**alpha[0], "name": "second"})
        del alpha[1]["querySha256"]
        self.pool["beta-year"]["sources"][0]["rawFile"] = "data/raw/beta.json"
        code, report = self.run_main()
        self.assertEqual(code, 0, report)
        self.assertTrue(self.manifest.exists())
        self.assertIn("PASS — all 3 files share one schema", report)
        self.assertIn("INFO — optional `sources` tracking fields (querySha256, rawFile) in 2 file(s), accepted: "
                      "alpha-height, beta-year", report)
        self.assertIn("`sources` entries must carry the core fields (name, url, retrievedAt, sha256, bytes)", report)
        # any other difference is still caught
        self.manifest.unlink()
        self.pool["gamma-area"]["sources"][0]["debug"] = "x"                       # unknown sources field
        self.pool["gamma-area"]["items"][0]["note"] = "x"                          # unknown item field
        self.pool["beta-year"]["sources"][0]["rawFile"] = 7                        # optional field, wrong type
        code, report = self.run_main()
        self.assertEqual(code, 1)
        self.assertFalse(self.manifest.exists())
        schema = report.split("## Schema", 1)[1].split("## FAIL", 1)[0]
        self.assertIn("extra debug:string", schema)
        self.assertIn("extra rawFile:number", schema)
        self.assertIn("item keys: 1 file(s) differ", schema)
        self.assertIn("extra note:string", schema)
        self.assertNotIn("querySha256", schema.split("INFO", 1)[0])

    def test_missing_source_core_field_fails(self):
        for cid in IDS:                                                           # even when all files agree
            del self.pool[cid]["sources"][0]["sha256"]
        self.pool["gamma-area"]["sources"][0]["url"] = " "
        code, report = self.run_main()
        self.assertEqual(code, 1)
        self.assertFalse(self.manifest.exists())
        self.assertIn("alpha-height: `sources` entry #1 lacks core field(s) sha256 (required: name, url, "
                      "retrievedAt, sha256, bytes)", report)
        self.assertIn("gamma-area: `sources` entry #1 lacks core field(s) url, sha256", report)

    def test_value_types_int_and_float_are_one_schema_type(self):
        self.pool["gamma-area"]["items"][0]["value"] = 10.5
        self.pool["gamma-area"]["items"][0]["display"] = "10.5 km²"
        code, report = self.run_main()
        self.assertEqual(code, 0, report)

    # -- drawRules --------------------------------------------------------------------
    def test_impossible_and_invalid_draw_rules_fail(self):
        self.pool["alpha-height"] = category("alpha-height", values=[100, 101, 102, 103, 104, 105, 106, 107],
                                             rules={"allowEqual": False, "minGapAbs": 3})
        self.pool["beta-year"]["drawRules"] = {"allowEqual": False, "minGap": 1}
        self.pool["gamma-area"]["normalSort"] = "up"
        self.pool["gamma-area"]["sourceNote"] = " "
        code, report = self.run_main()
        self.assertEqual(code, 1)
        self.assertFalse(self.manifest.exists())
        self.assertIn("alpha-height: drawRules stress test: 0/200 hands of 6 (no 6 cards can satisfy the rules "
                      "together (largest compatible set 3))", report)
        self.assertIn("beta-year: `drawRules`: unknown key(s) minGap", report)
        self.assertIn("beta-year: `drawRules`: needs `minGapAbs` or `minGapPct`", report)
        self.assertIn("gamma-area: `normalSort` is 'up' (asc/desc expected)", report)
        self.assertIn("gamma-area: `sourceNote` missing or empty", report)

    def test_pair_rules_and_stress_statistics(self):
        v = self.v
        self.assertTrue(v.pair_ok(100, 110, {"allowEqual": False, "minGapPct": 10}))
        self.assertFalse(v.pair_ok(100, 109, {"allowEqual": False, "minGapPct": 10}))
        self.assertTrue(v.pair_ok(-0.5, 0.3, {"allowEqual": False, "minGapAbs": 0.8}))
        self.assertFalse(v.pair_ok(1900, 1900, {"allowEqual": False, "minGapAbs": 0}))
        self.assertTrue(v.pair_ok(1900, 1900, {"allowEqual": True, "minGapAbs": 0}))
        self.assertFalse(v.pair_ok(0, 0, {"allowEqual": True, "minGapPct": 5}))
        self.write()
        first = self.v.audit(self.root, hands=300)
        second = self.v.audit(self.root, hands=300)
        stats = [(r["cat"].stem, r["draw"]["ok"], r["draw"]["attempts"], r["draw"]["unique"]) for r in first["rows"]]
        self.assertEqual(stats, [(r["cat"].stem, r["draw"]["ok"], r["draw"]["attempts"], r["draw"]["unique"])
                                 for r in second["rows"]])           # fixed seed: same result
        self.assertEqual(dict((s[0], s[3]) for s in stats)["beta-year"], 60)
        code, report = self.run_main()
        self.assertIn("| beta-year | 60 | 60 | 200/200 |", report)

    # -- inventory --------------------------------------------------------------------
    def test_leftover_and_missing_files_fail(self):
        self.pool["companies-revenue"] = category("companies-revenue")
        del self.pool["gamma-area"]
        code, report = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("missing category file(s): gamma-area.json", report)
        self.assertIn("unexpected / leftover file(s): companies-revenue.json", report)
        self.assertFalse(self.manifest.exists())

    # -- warnings ---------------------------------------------------------------------
    def test_warnings_do_not_block_manifest(self):
        years = self.pool["beta-year"]["items"]
        years[0]["label"] = "Expo 1900"                              # same as the answer
        years[1]["sub"] = "Founded after 1850 · Europe"
        self.pool["alpha-height"]["items"][0]["label"] = "L" * 56
        self.pool["alpha-height"]["items"][1]["sub"] = "S" * 46
        self.pool["alpha-height"]["items"][2]["display"] = "999 m"    # value 180
        self.pool["alpha-height"]["items"][3]["display"] = "220"      # no unit
        heights = self.pool["alpha-height"]["items"]
        heights[4]["value"], heights[4]["display"] = -5, "-5 m"
        code, report = self.run_main()
        self.assertEqual(code, 0, report)
        self.assertTrue(self.manifest.exists())
        warns = report.split("## WARN", 1)[1]
        self.assertIn("answer leak: 'Expo 1900' (Q1000) `label` contains year 1900 ('Expo 1900') — same as the answer",
                      warns)
        self.assertIn("`sub` contains year 1850", warns)
        self.assertIn("label 56 chars (> 55)", warns)
        self.assertIn("sub 46 chars (> 45)", warns)
        self.assertIn("display '999 m' does not match value 180", warns)
        self.assertIn("display '220' has no unit ('m')", warns)
        self.assertIn("value -5 is <= 0 for unit 'm'", warns)
        self.assertIn("Status: **PASSED with warnings**", report)

    def test_display_parsing(self):
        parse = self.v.display_number
        for text, value in (("$2.80B", 2797501328), ("$4.00T", 4002587541846), ("12.1° S", -12.05),
                            ("499 BCE", -499), ("6.11 million", 6111175), ("2,404 m", 2404),
                            ("Atomic #18", 18), ("$191M", 191000000)):
            number, tolerance = parse(text)
            self.assertLessEqual(abs(number - value), tolerance, text)
        number, tolerance = parse("$2.80B")
        self.assertGreater(abs(number - 2.9e9), tolerance)

    # -- workflow ---------------------------------------------------------------------
    def test_workflow_offers_audit(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertRegex(text, r"(?m)^\s*- audit\s*$")
        self.assertIn('audit) script="scripts/validate_data_pool.py"', text)
        self.assertIn("report=data/reports/pool-audit-report.md", text)
        self.assertIn("files=data/reports/pool-audit-report.md data/manifest.json", text)
        self.assertIn("files=data/categories/*.json data/reports/*.md", text)        # groups unchanged
        self.assertIn('python -u "$SCRIPT"', text)                                    # non-zero exit fails the job
        self.assertIn('cat "$REPORT" >> "$GITHUB_STEP_SUMMARY"', text)
        self.assertIn('git push origin "HEAD:${GITHUB_REF_NAME}"', text)

    # -- real pool --------------------------------------------------------------------
    def test_real_pool_inventory_and_records(self):
        v = load_module()
        folder = REPO / "data" / "categories"
        before = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in folder.glob("*.json")}
        result = v.audit(REPO, hands=50)
        self.assertEqual(len(result["rows"]), 31)
        self.assertEqual(result["inventory"], [])
        self.assertFalse((folder / "companies-revenue.json").exists())
        self.assertEqual([(r["cat"].stem, f) for r in result["rows"] for f in r["fails"]], [])
        self.assertEqual({p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in folder.glob("*.json")}, before)


if __name__ == "__main__":
    unittest.main()
