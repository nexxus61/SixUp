"""Offline tests for scripts/fetch_group1_geo.py (standard library only, no network).

Every HTTP call is replaced by a fake that imitates the real sources. The fake
QLever server returns rows only for the sitelinks path it "supports", so the
tests cover the primary direct path (wikibase:sitelinks, confirmed on
qlever.dev), the one-time ^schema:about fallback, a server that returns 0 rows,
and a malformed response.

Run:  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import importlib.util
import json
import random
import shutil
import tempfile
import unittest
import urllib.parse
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "fetch_group1_geo.py"
INVERSE = "^schema:about/wikibase:sitelinks"
ANCHORS = ["CHN", "IND", "USA", "DEU", "GBR", "FRA", "TUR", "CAN"]
NORMAL = "http://wikiba.se/ontology#NormalRank"
PREFERRED = "http://wikiba.se/ontology#PreferredRank"


def load_module():
    spec = importlib.util.spec_from_file_location("fetch_group1_geo", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def build_fixtures(wd: str) -> dict:
    """Synthetic data with deliberate defects the script must catch."""
    rnd = random.Random(1)
    codes = ANCHORS + ["JPN", "ISR", "NRU"] + [f"X{chr(65 + i // 26)}{chr(65 + i % 26)}"
                                               for i in range(182)]
    subs = ["Western Europe", "Southern Asia", "Eastern Asia", "Middle Africa",
            "Australia and New Zealand", "Caribbean", "Western Asia"]
    countries, country_rows, capital_rows, wb_rows = [], [], [], []
    for i, code in enumerate(codes):
        area = 5.0 if i % 20 == 5 else rnd.uniform(1000, 9_000_000)        # micro-states
        lat, lon = rnd.uniform(-60, 70), rnd.uniform(-170, 170)
        capitals = [f"Cap{code}"] if i % 37 else [f"Cap{code}", f"Cap{code}B"]  # multiple capitals
        countries.append({
            "cca3": code, "name": {"common": f"Land {code}"}, "independent": True, "unMember": True,
            "region": "Europe", "subregion": subs[i % len(subs)], "area": area,
            "capital": capitals, "capitalInfo": {"latlng": [lat, lon]},
        })
        qid = f"Q{1000 + i}"
        country_rows.append({"item": {"type": "uri", "value": wd + qid},
                             "iso3": {"type": "literal", "value": code},
                             "sitelinks": {"type": "literal", "value": str(400 - i)}})
        wd_lat = lat + (0.5 if i % 23 == 3 else 0.01)                       # coordinate mismatch
        capital_rows.append({
            "country": {"value": wd + qid}, "iso3": {"value": code}, "st": {"value": f"s{i}"},
            "cap": {"value": wd + f"Q9{i}"}, "rank": {"value": NORMAL},
            "capSitelinks": {"value": str(300 - i)},
            "coords": {"value": f"Point({lon} {wd_lat})"},
            "capCountries": {"value": wd + qid},
            # i == 41: capital shared with another UN member (must be excluded).
            # FRA: Paris is also listed for the retired ISO code FXX (Metropolitan
            # France), which is not a UN member and must NOT exclude Paris.
            "capitalOfIsos": {"value": code + ("|XAA" if i == 41 else "")
                                             + ("|FXX" if code == "FRA" else "")},
            "disputedCount": {"value": "1" if i == 40 else "0"},            # disputed capital
            "natureCount": {"value": "0"},
        })
        for year in range(2020, 2027):
            if year == 2026 or (year == 2025 and i % 50 == 7):              # incomplete years
                continue
            wb_rows.append({"countryiso3code": code, "date": str(year),
                            "value": rnd.randint(50_000, 1_400_000_000)})
    mountain_rows = []
    names = ["Mount Fuji", "Matterhorn", "Mount Vesuvius", "Mount Ararat"]
    for i in range(220):
        elev = rnd.randint(800, 8849)
        values = f"{elev}|{wd}Q11573|{PREFERRED}|e1"
        if i % 9 == 0:   # same height in feet
            values += f"||{elev * 3.28084}|{wd}Q3710|{NORMAL}|e2"
        if i % 31 == 0:  # source conflict
            values += f"||{elev + 300}|{wd}Q11573|{NORMAL}|e3"
        mountain_rows.append({
            "m": {"value": wd + f"Q7{i}"},
            "label": {"value": names[i] if i < len(names) else f"Peak {i}"},
            "sitelinks": {"value": str(200 - i // 2)},
            "elevations": {"value": values},
            # Q1000 is China's item in country_rows -> must become the REST short name.
            "countries": {"value": (f"{wd}Q1000|People's Republic of China||{wd}Q39|Switzerland"
                                    if i % 2 else f"{wd}Q38|Italy||{wd}Q39|Switzerland")},
        })
    return {"countries": countries, "country_rows": country_rows, "capital_rows": capital_rows,
            "wb_rows": wb_rows, "mountain_rows": mountain_rows}


class FakeNetwork:
    """Imitates GitLab, World Bank and QLever.

    qlever_mode:
      "direct"  - only the direct wikibase:sitelinks predicate returns rows (real qlever.dev)
      "inverse" - only ^schema:about/wikibase:sitelinks returns rows
      "none"    - every query returns 0 rows
      "broken"  - QLever answers JSON without results.bindings
    """

    def __init__(self, module, fixtures: dict, qlever_mode: str):
        self.g1, self.fx, self.mode = module, fixtures, qlever_mode
        self.calls: list[dict] = []

    @staticmethod
    def _sparql(rows: list[dict]) -> bytes:
        return json.dumps({"head": {"vars": []}, "results": {"bindings": rows}}).encode()

    def __call__(self, url: str, *, accept: str = "application/json", label: str = ""):
        self.g1.check_host(url)
        host = urllib.parse.urlsplit(url).hostname
        call = {"host": host, "url": url, "accept": accept, "query": ""}
        self.calls.append(call)
        if host == "gitlab.com":
            return 200, json.dumps(self.fx["countries"]).encode()
        if host == "api.worldbank.org":
            meta = {"page": 1, "pages": 1, "lastupdated": "2026-07-01"}
            return 200, json.dumps([meta, self.fx["wb_rows"]]).encode()
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["query"][0]
        call["query"] = query
        if self.mode == "broken":
            return 200, json.dumps({"exception": "Unknown prefix", "query": "..."}).encode()
        if "sitelinks-probe" in query:
            return 200, self._sparql([] if self.mode == "none" else
                                     [{"path": {"value": "schema:about"}, "count": {"value": "1"}}])
        uses_inverse = INVERSE in query
        supported = (self.mode == "inverse" and uses_inverse) or (self.mode == "direct" and not uses_inverse)
        if self.mode == "none":
            supported = False
        if "P2044" in query:
            rows = self.fx["mountain_rows"]
        elif "P36" in query:
            rows = self.fx["capital_rows"]
            if not supported:  # OPTIONAL sitelinks: rows come back, but without sitelinks
                rows = [{k: v for k, v in r.items() if k != "capSitelinks"} for r in rows]
                return 200, self._sparql(rows if self.mode != "none" else [])
        else:
            rows = self.fx["country_rows"]
        return 200, self._sparql(rows if supported else [])


class Group1OfflineTests(unittest.TestCase):
    def setUp(self):
        self.g1 = load_module()
        self.fixtures = build_fixtures(self.g1.WD)
        self.root = Path(tempfile.mkdtemp(prefix="sixup-test-"))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def run_script(self, mode: str) -> tuple[int, FakeNetwork, str]:
        fake = FakeNetwork(self.g1, self.fixtures, mode)
        self.g1.http_fetch = fake
        code = self.g1.main(["--root", str(self.root)])
        report = (self.root / "data" / "reports" / "group1-report.md").read_text(encoding="utf-8")
        return code, fake, report

    def qlever_calls(self, fake: FakeNetwork) -> list[dict]:
        return [c for c in fake.calls if c["host"] == "qlever.dev"]

    def category_files(self) -> list[Path]:
        return sorted((self.root / "data" / "categories").glob("*.json"))

    # -- QLever path ---------------------------------------------------------
    def test_direct_path_is_primary_and_enough(self):
        code, fake, report = self.run_script("direct")
        self.assertEqual(code, 0, report)
        calls = self.qlever_calls(fake)
        self.assertEqual(len(calls), 3, "one query each: countries, capitals, mountains")
        for call in calls:
            self.assertEqual(call["accept"], "application/sparql-results+json")
            self.assertNotIn(INVERSE, call["query"])
            self.assertIn("wikibase:sitelinks", call["query"])
            self.assertIn("PREFIX schema: <http://schema.org/>", call["query"])
            self.assertNotIn("P5102", call["query"])
            self.assertNotIn("%SITELINKS%", call["query"])
        self.assertEqual([p.name for p in self.category_files()],
                         ["capitals-latitude.json", "country-area.json",
                          "country-population.json", "mountain-peaks.json"])
        self.assertIn("SPARQL attempts (QLever)", report)
        self.assertNotIn("fallback used", report)

    def test_outputs_have_draw_rules_and_no_empty_values(self):
        code, _, report = self.run_script("direct")
        self.assertEqual(code, 0, report)
        expected_counts = {"country-area": (120, 140), "country-population": (120, 140),
                           "capitals-latitude": (110, 130), "mountain-peaks": (100, 140)}
        for path in self.category_files():
            data = json.loads(path.read_text(encoding="utf-8"))
            lo, hi = expected_counts[data["id"]]
            self.assertTrue(lo <= data["itemCount"] <= hi, data["id"])
            self.assertEqual(data["drawRules"], self.g1.DRAW_RULES[data["id"]])
            self.assertEqual(self.g1.validate_category(data, (lo, hi)), [])
        mountains = json.loads((self.root / "data/categories/mountain-peaks.json").read_text())
        self.assertIn("Elevation above sea level — Wikidata (via QLever)", mountains["sourceNote"])
        population = json.loads((self.root / "data/categories/country-population.json").read_text())
        self.assertIn("2024", population["sourceNote"])  # 2026 absent, 2025 incomplete for CAN

    def test_deliberate_defects_are_caught(self):
        code, _, report = self.run_script("direct")
        self.assertEqual(code, 0, report)
        self.assertIn("Multiple or missing capitals (REST Countries)", report)
        self.assertIn("Coordinate mismatch > 0.3°", report)
        self.assertIn("Disputed capital (P1310 'statement disputed by')", report)
        self.assertIn("Disputed capital (also a capital of another country)", report)
        self.assertIn("Elevation source conflict", report)
        self.assertIn("Micro-state", report)

    # -- Fallback ------------------------------------------------------------
    def test_schema_about_fallback_used_once_when_primary_gives_zero_rows(self):
        code, fake, report = self.run_script("inverse")
        self.assertEqual(code, 0, report)
        calls = self.qlever_calls(fake)
        self.assertEqual(len(calls), 6, "primary + one fallback for each of the 3 queries")
        for first, second in zip(calls[0::2], calls[1::2]):
            self.assertNotIn(INVERSE, first["query"])
            self.assertIn("wikibase:sitelinks", first["query"])
            self.assertIn(INVERSE, second["query"])
        self.assertEqual(report.count("schema:about fallback used"), 3)

    # -- Diagnostics ---------------------------------------------------------
    def test_zero_rows_everywhere_fails_with_diagnostics(self):
        code, fake, report = self.run_script("none")
        self.assertEqual(code, 1)
        self.assertEqual(self.category_files(), [])
        calls = self.qlever_calls(fake)
        self.assertEqual(len(calls), 3, "primary + fallback + probe, then stop")
        self.assertIn("no usable rows with either sitelinks path", report)
        self.assertIn("HTTP 200", report)
        self.assertIn("top-level keys: head, results", report)
        self.assertIn("first 300 chars", report)
        self.assertIn("Probe on Q2", report)

    def test_missing_bindings_fails_with_status_keys_and_raw_text(self):
        code, _, report = self.run_script("broken")
        self.assertEqual(code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("no results.bindings", report)
        self.assertIn("HTTP 200", report)
        self.assertIn("top-level keys: exception, query", report)
        self.assertIn("Unknown prefix", report)

    # -- Capitals and mountains --------------------------------------------
    def test_capital_policy_exceptions_and_paris_tokyo_checks(self):
        code, _, report = self.run_script("direct")
        self.assertEqual(code, 0, report)
        self.assertIn("Policy exception: Capital not internationally recognized: 1 — CapISR", report)
        self.assertIn("Policy exception: No official capital: 1 — CapNRU", report)
        capitals = json.loads((self.root / "data/categories/capitals-latitude.json").read_text())
        ids = {item["id"] for item in capitals["items"]}
        self.assertTrue({"FRA", "JPN"} <= ids)
        self.assertFalse({"ISR", "NRU"} & ids)
        self.assertIn("| Land FRA (FRA) | PASS |", report)
        self.assertIn("| Land JPN (JPN) | PASS |", report)

    def test_retired_iso_code_fxx_does_not_exclude_paris(self):
        fra_rows = [r for r in self.fixtures["capital_rows"] if r["iso3"]["value"] == "FRA"]
        self.assertIn("FXX", fra_rows[0]["capitalOfIsos"]["value"])  # scenario is really present
        code, _, report = self.run_script("direct")
        self.assertEqual(code, 0, report)
        capitals = json.loads((self.root / "data/categories/capitals-latitude.json").read_text())
        self.assertIn("FRA", {item["id"] for item in capitals["items"]})
        self.assertNotIn("also: FXX", report)
        self.assertNotIn("no verified capital for FRA", report)
        # A capital shared with a real UN member is still excluded.
        self.assertIn("— also: XAA", report)

    def test_mountain_sub_uses_short_country_names(self):
        code, _, report = self.run_script("direct")
        self.assertEqual(code, 0, report)
        mountains = json.loads((self.root / "data/categories/mountain-peaks.json").read_text())
        subs = [item["sub"] for item in mountains["items"]]
        self.assertFalse(any("People's Republic of China" in sub for sub in subs))
        self.assertTrue(any("Land CHN" in sub for sub in subs))
        self.assertTrue(any(sub == "Italy / Switzerland" for sub in subs))  # no ISO match: label kept
        self.assertIn("had no ISO match", report)

    # -- Guards --------------------------------------------------------------
    def test_blocked_and_unknown_hosts_are_refused(self):
        for url in ("https://en.wikipedia.org/x", "https://www.wikidata.org/x",
                    "https://query.wikidata.org/sparql", "https://example.com/"):
            with self.assertRaises(self.g1.FetchError):
                self.g1.check_host(url)
        for url in ("https://gitlab.com/x", "https://qlever.dev/api/wikidata",
                    "https://api.worldbank.org/v2/x"):
            self.g1.check_host(url)


if __name__ == "__main__":
    unittest.main()
