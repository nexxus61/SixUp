"""Offline tests for scripts/enrich_fame.py (standard library only, no network).

Synthetic category files in a temporary folder and fake QLever responses read through
--offline-raw cover: percentile ranks with ties, QIDs from `id` or `sourceRef`, the flat VALUES query,
the neutral 0.5 for categories without QIDs, fail-fast (nothing written), idempotent re-runs and the
"nothing but famePercentile changes" guarantee and --resume. RealPool checks the committed pool: famePercentile
on every item or on none, and (once the enrichment run has landed) its ranges.

Run:  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "scripts" / "enrich_fame.py"
NEUTRAL_CATEGORIES = {"countries-gdp-per-capita", "countries-gdp", "country-area", "country-population"}


def load_module():
    spec = importlib.util.spec_from_file_location("enrich_fame", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ef = load_module()


def category(cid: str, items: list[dict]) -> dict:
    return {
        "id": cid, "group": "test", "title": cid.title(), "prompt": "Sort.", "unit": "m", "normalSort": "asc",
        "directions": {"asc": "Low → High", "desc": "High → Low"},
        "drawRules": {"allowEqual": False, "minGapAbs": 1}, "sourceNote": "Synthetic.",
        "sources": [{"name": "Synthetic source", "url": "https://qlever.dev/api/wikidata",
                     "retrievedAt": "2026-12-16T00:00:00Z", "sha256": "0" * 64, "bytes": 1}],
        "generatedAt": "2026-12-16T00:00:00Z", "generator": "test", "itemCount": len(items), "items": items,
    }


def qid_items(n: int, start: int = 100) -> list[dict]:
    return [{"id": f"Q{start + i}", "label": f"Item {i}", "sub": "Sub", "value": 10 * (i + 1),
             "display": f"{10 * (i + 1)} m", "sourceRef": f"Wikidata Q{start + i} P2048"} for i in range(n)]


def sparql_json(counts: dict[str, int]) -> bytes:
    rows = [{"item": {"type": "uri", "value": f"http://www.wikidata.org/entity/{q}"},
             "n": {"type": "literal", "value": str(n)}} for q, n in counts.items()]
    return json.dumps({"head": {"vars": ["item", "n"]}, "results": {"bindings": rows}}).encode("utf-8")


class PureHelpers(unittest.TestCase):
    def test_percentile_ranks_ties_single_empty(self):
        self.assertEqual(ef.percentile_ranks([]), [])
        self.assertEqual(ef.percentile_ranks([7]), [0.5])
        self.assertEqual(ef.percentile_ranks([10, 30, 20]), [0.0, 1.0, 0.5])
        # equal counts share the average of their ranks (1 and 2 of 0..3 -> 1.5 / 3 = 0.5)
        self.assertEqual(ef.percentile_ranks([5, 9, 9, 1]), [1 / 3, 5 / 6, 5 / 6, 0.0])
        self.assertEqual(ef.percentile_ranks([4, 4, 4]), [0.5, 0.5, 0.5])

    def test_item_qid_from_id_or_source_ref(self):
        self.assertEqual(ef.item_qid({"id": "Q42", "sourceRef": "x"}), "Q42")
        self.assertEqual(ef.item_qid({"id": "ISL", "sourceRef": "Wikidata Q1764 P625"}), "Q1764")
        self.assertIsNone(ef.item_qid({"id": "BRB", "sourceRef": "World Bank NY.GDP.MKTP.CD BRB 2025"}))
        self.assertIsNone(ef.item_qid({"id": "Q0", "sourceRef": ""}))

    def test_query_is_one_flat_values_block_with_direct_sitelinks(self):
        query = ef.build_query(["Q1", "Q2", "Q3"])
        self.assertIn("VALUES ?item { wd:Q1 wd:Q2 wd:Q3 }", query)
        self.assertIn("?item wikibase:sitelinks ?n", query)
        self.assertNotIn("UNION", query)
        self.assertNotIn("schema:about", query)
        with self.assertRaises(ef.DataError):
            ef.build_query([f"Q{i}" for i in range(1, ef.MAX_BATCH + 2)])
        with self.assertRaises(ef.DataError):
            ef.build_query(["Q1", "wd:Q2"])
        with self.assertRaises(ef.DataError):
            ef.build_query([])

    def test_parse_sitelinks_and_broken_responses(self):
        self.assertEqual(ef.parse_sitelinks(sparql_json({"Q1": 12, "Q2": 3}), "t"), {"Q1": 12, "Q2": 3})
        with self.assertRaises(ef.FetchError):
            ef.parse_sitelinks(b"<html>busy</html>", "t")
        with self.assertRaises(ef.FetchError):
            ef.parse_sitelinks(json.dumps({"error": "timeout"}).encode(), "t")

    def test_only_qlever_is_allowed(self):
        ef.check_host("https://qlever.dev/api/wikidata?query=x")
        for url in ("https://www.wikidata.org/w/api.php", "https://query.wikidata.org/sparql",
                    "https://en.wikipedia.org/", "https://example.org/"):
            with self.assertRaises(ef.FetchError, msg=url):
                ef.check_host(url)


class Enrichment(unittest.TestCase):
    def test_famous_items_rank_high_and_nothing_else_changes(self):
        data = category("alpha-height", qid_items(5))
        counts = {"Q100": 40, "Q101": 300, "Q102": 40, "Q103": 90, "Q104": 12}
        source = {"name": f"{ef.SOURCE_NAME_PREFIX} (alpha-height, 5 items)", "url": ef.QLEVER_URL,
                  "retrievedAt": "2026-12-19T00:00:00Z", "sha256": "1" * 64, "bytes": 10}
        out = ef.enrich_category(data, counts, source)
        fame = {item["id"]: item["famePercentile"] for item in out["items"]}
        self.assertEqual(fame, {"Q100": 0.375, "Q101": 1.0, "Q102": 0.375, "Q103": 0.75, "Q104": 0.0})
        ef.check_unchanged(data, out)
        self.assertEqual([i["value"] for i in out["items"]], [i["value"] for i in data["items"]])
        self.assertEqual(len(out["sources"]), 2)
        again = ef.enrich_category(out, counts, source)          # a re-run replaces its own source entry
        self.assertEqual(len(again["sources"]), 2)
        self.assertEqual(again["items"], out["items"])
        self.assertNotIn("famePercentile", data["items"][0], "the input is not modified")

    def test_category_without_qids_is_neutral(self):
        items = [{"id": code, "label": code, "sub": "x", "value": v, "display": str(v), "sourceRef": f"World Bank {code}"}
                 for code, v in (("AAA", 1), ("BBB", 2), ("CCC", 3))]
        out = ef.enrich_category(category("countries-x", items), None, None)
        self.assertEqual({i["famePercentile"] for i in out["items"]}, {0.5})
        self.assertEqual(len(out["sources"]), 1)

    def test_missing_sitelinks_row_is_an_error(self):
        with self.assertRaises(ef.DataError):
            ef.enrich_category(category("alpha-height", qid_items(3)), {"Q100": 5, "Q101": 6}, None)

    def test_check_unchanged_catches_edits(self):
        data = category("alpha-height", qid_items(3))
        out = ef.enrich_category(data, {"Q100": 1, "Q101": 2, "Q102": 3}, None)
        out["items"][1]["value"] = 999
        with self.assertRaises(ef.DataError):
            ef.check_unchanged(data, out)


class CommandLine(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="sixup-fame-"))
        self.cats = self.root / "data" / "categories"
        self.cats.mkdir(parents=True)
        self.raw = self.root / "raw-in"
        self.raw.mkdir()
        self.write("alpha-height", category("alpha-height", qid_items(4)))
        neutral = [{"id": c, "label": c, "sub": "x", "value": v, "display": str(v), "sourceRef": f"REST Countries cca3={c}"}
                   for c, v in (("AAA", 1), ("BBB", 5), ("CCC", 9))]
        self.write("beta-area", category("beta-area", neutral))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def write(self, cid: str, data: dict) -> None:
        (self.cats / f"{cid}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def snapshot(self) -> dict[str, bytes]:
        return {p.name: p.read_bytes() for p in sorted(self.cats.glob("*.json"))}

    def test_offline_run_writes_every_file_and_a_report(self):
        (self.raw / "alpha-height.json").write_bytes(sparql_json({"Q100": 8, "Q101": 80, "Q102": 800, "Q103": 8000}))
        self.assertEqual(ef.main(["--root", str(self.root), "--offline-raw", str(self.raw)]), 0)
        alpha = json.loads((self.cats / "alpha-height.json").read_text(encoding="utf-8"))
        beta = json.loads((self.cats / "beta-area.json").read_text(encoding="utf-8"))
        self.assertEqual([i["famePercentile"] for i in alpha["items"]], [0.0, 0.3333, 0.6667, 1.0])
        self.assertEqual({i["famePercentile"] for i in beta["items"]}, {0.5})
        self.assertTrue(alpha["sources"][-1]["name"].startswith(ef.SOURCE_NAME_PREFIX))
        self.assertEqual(len(alpha["sources"][-1]["sha256"]), 64)
        report = (self.root / "data" / "reports" / "fame-report.md").read_text(encoding="utf-8")
        self.assertIn("alpha-height", report)
        self.assertIn("neutral 0.5", report)
        # format kept: 2-space JSON with a trailing newline; a second run changes nothing
        first = self.snapshot()
        self.assertEqual(ef.main(["--root", str(self.root), "--offline-raw", str(self.raw)]), 0)
        self.assertEqual(self.snapshot(), first)

    def test_fail_fast_writes_nothing(self):
        (self.raw / "alpha-height.json").write_bytes(sparql_json({"Q100": 8, "Q101": 80}))   # 2 rows missing
        before = self.snapshot()
        self.assertEqual(ef.main(["--root", str(self.root), "--offline-raw", str(self.raw)]), 1)
        self.assertEqual(self.snapshot(), before)
        self.assertFalse((self.root / "data" / "reports" / "fame-report.md").exists())

    def test_resume_reuses_only_complete_cached_responses(self):
        raw_dir = self.root / "data" / "raw" / "fame"
        raw_dir.mkdir(parents=True)
        qids = ["Q100", "Q101", "Q102", "Q103"]
        (raw_dir / "alpha-height.json").write_bytes(sparql_json({"Q100": 8, "Q101": 80, "Q102": 800, "Q103": 8000}))
        self.assertFalse(ef.cached_covers(raw_dir, "alpha-height", qids))          # no meta file yet
        (raw_dir / "alpha-height.meta.json").write_text('{"retrievedAt": "2026-01-01T00:00:00Z"}\n', encoding="utf-8")
        self.assertTrue(ef.cached_covers(raw_dir, "alpha-height", qids))
        self.assertFalse(ef.cached_covers(raw_dir, "alpha-height", qids + ["Q999"]))  # a QID is missing
        self.assertFalse(ef.cached_covers(raw_dir, "beta-area", qids))              # nothing cached
        # --resume with a complete cache makes no network call and writes the enriched files
        self.assertEqual(ef.main(["--root", str(self.root), "--resume"]), 0)
        alpha = json.loads((self.cats / "alpha-height.json").read_text(encoding="utf-8"))
        self.assertEqual([i["famePercentile"] for i in alpha["items"]], [0.0, 0.3333, 0.6667, 1.0])
        self.assertEqual(alpha["sources"][-1]["retrievedAt"], "2026-01-01T00:00:00Z")


def _real_pool() -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted((REPO / "data" / "categories").glob("*.json"))]


def _pool_enriched() -> bool:
    return all("famePercentile" in item for data in _real_pool() for item in data["items"])


class RealPool(unittest.TestCase):
    """The committed pool (read-only): famePercentile on every item or on none."""

    def test_fame_is_on_every_item_or_on_none(self):
        pool = _real_pool()
        self.assertEqual(len(pool), 31)
        flags = {"famePercentile" in item for data in pool for item in data["items"]}
        self.assertEqual(len(flags), 1, "only part of the pool carries famePercentile: re-run scripts/enrich_fame.py")

    @unittest.skipUnless(_pool_enriched(), "pool not enriched yet: run scripts/enrich_fame.py, then validate_data_pool.py")
    def test_every_item_has_a_fame_percentile(self):
        for data in _real_pool():
            fames = [item.get("famePercentile") for item in data["items"]]
            self.assertTrue(all(isinstance(f, float) and 0 <= f <= 1 for f in fames), data["id"])
            if data["id"] in NEUTRAL_CATEGORIES:
                self.assertEqual(set(fames), {0.5}, data["id"])
            else:
                self.assertEqual((min(fames), max(fames)), (0.0, 1.0), data["id"])
                self.assertTrue(all(ef.item_qid(item) for item in data["items"]), data["id"])


if __name__ == "__main__":
    unittest.main()
