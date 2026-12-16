"""Offline tests for scripts/fetch_group5b_finance.py (standard library only, no network).

Every HTTP call is replaced by a fake that imitates the SEC EDGAR XBRL Frames API,
QLever and GitLab (REST Countries). The synthetic data covers: CY2025 with CY2024
fallback, a frame answering HTTP 404, integer vs. zero-padded CIKs, the tag order
(Revenues > contract revenue > IFRS Revenue), a Revenues / contract-revenue gap,
companies under $5B, dissolved companies, sports clubs and government bodies,
several Wikidata items with one CIK, big SEC filers without a Wikidata match,
names with parentheses and same-named rivals.

Run:  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import email.message
import gzip
import importlib.util
import io
import json
import random
import re
import shutil
import tempfile
import unittest
import urllib.error
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "scripts" / "fetch_group5b_finance.py"
WORKFLOW = REPO / ".github" / "workflows" / "build-data.yml"
STANDARDS = REPO / "docs" / "data-pipeline-standards.md"
INVERSE = "^schema:about/wikibase:sitelinks"
WD = "http://www.wikidata.org/entity/"
REV, INCL, EXCL, IFRS = ("Revenues", "RevenueFromContractWithCustomerIncludingAssessedTax",
                         "RevenueFromContractWithCustomerExcludingAssessedTax", "Revenue")
SEC_UA = "SixUpProject contact@nexxus61.github.io"


def load_module():
    spec = importlib.util.spec_from_file_location("fetch_group5b_finance", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def code(n: int) -> str:
    return chr(65 + (n // 26) % 26) + "x" + chr(97 + n % 26) + chr(97 + (n // 676) % 26)


def v(value) -> dict:
    return {"value": str(value)}


def lv(text, lang: str = "en") -> dict:
    return {"type": "literal", "value": str(text), "xml:lang": lang}


def iri(qid: str) -> dict:
    return {"value": WD + qid}


def hq(text: str) -> str:
    return f"Q9{zlib.crc32(text.encode()) % 99999}"


# --------------------------------------------------------------------------
# Synthetic sources
# --------------------------------------------------------------------------
def build_fixtures() -> dict:
    rnd = random.Random(7)
    fx: dict = {"sec": {}, "missing": {("CY2025", "ifrs-full", IFRS)}, "wd": {}, "rest": []}

    def sec(period, tag, cik, val, entity, taxonomy="us-gaap"):
        fx["sec"].setdefault((period, taxonomy, tag), []).append(
            {"accn": "0000000000-25-000001", "cik": cik, "entityName": entity, "loc": "US-CA",
             "end": f"{period[2:]}-12-31", "val": val})

    def wd(qid, label, sl, ciks, *, industries=("software industry",), country=("United States of America", "USA"),
           p31=("public company",), ended=False):
        fx["wd"][qid] = {"label": label, "sl": sl, "ciks": list(ciks), "P452": list(industries),
                         "P31": list(p31), "countries": [country] if country else [], "ended": ended}

    usa = ("United States of America", "USA")
    # name, QID, CIK in Wikidata (padded or not), SEC CIK (int), sitelinks, SEC rows
    wd("Q312", "Apple", 400, ["0000320193"], industries=("consumer electronics",))
    sec("CY2025", REV, 320193, 416161000000, "Apple Inc.")
    sec("CY2024", REV, 320193, 391035000000, "Apple Inc.")
    wd("Q2283", "Microsoft", 399, ["0000789019"])
    sec("CY2024", EXCL, 789019, 261802000000, "MICROSOFT CORP")              # only CY2024, contract tag
    wd("Q3884", "Amazon", 398, ["0001018724"], industries=("e-commerce", "retail"))
    sec("CY2025", REV, 1018724, 670038000000, "AMAZON COM INC")
    wd("Q20800404", "Alphabet Inc.", 397, ["0001652044"], industries=("internet",))
    sec("CY2025", REV, 1652044, 371399000000, "ALPHABET INC.")
    wd("Q483551", "Walmart", 396, ["0000104169"], industries=("retail",))
    sec("CY2025", REV, 104169, 680985000000, "Walmart Inc.")
    sec("CY2025", INCL, 104169, 674538000000, "Walmart Inc.")                 # lower priority
    wd("Q182477", "Nvidia", 395, ["0001045810"], industries=("semiconductor industry",))
    sec("CY2025", REV, 1045810, 130497000000, "NVIDIA CORP")
    wd("Q380", "Meta Platforms", 394, ["0001326801"], industries=("social media",))
    sec("CY2025", REV, 1326801, 164501000000, "Meta Platforms, Inc.")
    wd("Q478214", "Tesla, Inc.", 393, ["0001318605"], industries=("automotive industry",))
    sec("CY2025", REV, 1318605, 97690000000, "Tesla, Inc.")
    wd("Q907311", "Netflix", 392, ["0001065280"], industries=("entertainment",))
    sec("CY2025", REV, 1065280, 39000969000, "NETFLIX INC")
    wd("Q483915", "Nike, Inc.", 391, ["0000320187"], industries=("sportswear",))
    sec("CY2025", REV, 320187, 51362000000, "NIKE, Inc.")
    wd("Q3295867", "The Coca-Cola Company", 390, ["21344"], industries=("beverage industry",))   # not padded
    sec("CY2025", REV, 21344, 47061000000, "COCA COLA CO")
    wd("Q38076", "McDonald's", 389, ["0000063908"], industries=("fast food restaurant",))
    sec("CY2025", REV, 63908, 25920000000, "MCDONALDS CORP")
    wd("Q156238", "ExxonMobil", 388, ["0000034088"], industries=("petroleum industry",))
    sec("CY2025", REV, 34088, 349585000000, "EXXON MOBIL CORP")
    wd("Q154950", "Shell plc", 387, ["0001306965"], industries=("petroleum industry",),
       country=("United Kingdom", "GBR"))
    sec("CY2024", IFRS, 1306965, 284312000000, "Shell plc", taxonomy="ifrs-full")         # IFRS filer
    wd("Q41187", "Sony", 386, ["0000313838"], industries=("consumer electronics",),
       country=("Japan", "JPN"))                                                           # no frame row
    # Toyota (Q53268): not in the P5531 index at all (traced)
    wd("Q9000201", "Gap Test Corp", 385, ["0009000201"], industries=("retail",))
    sec("CY2025", REV, 9000201, 10000000000, "GAP TEST CORP")
    sec("CY2025", INCL, 9000201, 30000000000, "GAP TEST CORP")               # > 2 x Revenues
    # traps
    wd("Q9000210", "Lehman Brothers", 384, ["0000806085"], industries=("financial services",), ended=True)
    sec("CY2024", REV, 806085, 20000000000, "LEHMAN BROTHERS HOLDINGS INC")
    wd("Q9000211", "Small Brand", 383, ["0009000211"])
    sec("CY2025", REV, 9000211, 3000000000, "SMALL BRAND INC")
    wd("Q9000212", "Test Football Inc", 382, ["0009000212"], p31=("public company", "football club"))
    sec("CY2025", REV, 9000212, 6000000000, "TEST FOOTBALL INC")
    wd("Q9000213", "Test Agency Corp", 381, ["0009000213"], p31=("government agency",))
    sec("CY2025", REV, 9000213, 7000000000, "TEST AGENCY CORP")
    wd("Q9000214", "Test Holdings (old)", 380, ["0009000214"])
    sec("CY2025", REV, 9000214, 8000000000, "TEST HOLDINGS")
    wd("Q9000215", "Delta", 379, ["0009000215"])
    sec("CY2025", REV, 9000215, 9000000000, "DELTA ONE")
    wd("Q9000216", "Delta", 300, ["0009000216"])
    sec("CY2025", REV, 9000216, 9500000000, "DELTA TWO")
    wd("Q9000217", "Walmart Stores", 40, ["0000104169"])                      # same CIK, fewer sitelinks
    wd("Q9000218", "Nowhere Corp", 378, ["0009000218"], industries=(), country=None)
    sec("CY2025", REV, 9000218, 9000000000, "NOWHERE CORP")
    sec("CY2025", REV, 9999999, 80000000000, "ANONYMOUS WHOLESALE LLC")       # no Wikidata match
    sec("CY2025", REV, 9999998, -5, "NEGATIVE ROW")                            # ignored
    sec("CY2024", REV, 9999997, 0, "ZERO ROW")
    sectors = ("software industry", "retail", "bank", "automotive industry", "petroleum industry", "")
    places = (usa, ("United Kingdom", "GBR"), ("Japan", "JPN"), ("Germany", "DEU"))
    for i in range(150):
        cik = 2000000 + i
        wd(f"Q{9100000 + i}", f"Company {code(i)}", 299 - i, [str(cik).zfill(10)],
           industries=(sectors[i % 6],) if sectors[i % 6] else (), country=places[i % 4])
        period = "CY2025" if i % 3 else "CY2024"
        sec(period, (REV, INCL, EXCL)[i % 3], cik, int(rnd.uniform(5.5e9, 2e11)), f"COMPANY {i}")
    fx["rest"] = [{"cca3": iso, "name": {"common": name}, "region": "Europe", "population": 1_000_000,
                   "independent": True}
                  for iso, name in [("USA", "United States"), ("GBR", "United Kingdom"), ("JPN", "Japan"),
                                    ("DEU", "Germany")]] + [
                  {"cca3": f"Y{chr(65 + i // 26)}{chr(65 + i % 26)}", "name": {"common": f"Filler {i}"},
                   "region": "Asia", "population": 1_000_000, "independent": True} for i in range(160)]
    return fx


class FakeResponse:
    def __init__(self, body: bytes, headers: dict | None = None, status: int = 200):
        self.status, self.data = status, io.BytesIO(body)
        self.headers = email.message.Message()
        for key, value in (headers or {}).items():
            self.headers[key] = value

    def read(self, n: int = -1) -> bytes:
        return self.data.read(n)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class FakeNetwork:
    """SEC EDGAR, QLever and GitLab. mode: direct / inverse / none / sec-404."""

    def __init__(self, module, fixtures: dict, mode: str = "direct", real_fetch=None):
        self.g, self.fx, self.mode, self.real_fetch = module, fixtures, mode, real_fetch
        self.calls: list[dict] = []
        self.sec_headers: list[dict] = []       # headers of the real SEC Request objects
        module._OPENER = self                    # SEC requests reach open() through http_fetch

    def open(self, request, timeout):
        """Fake urllib opener for data.sec.gov: answers gzip-compressed JSON or HTTP 404."""
        url = request.full_url
        self.sec_headers.append(dict(request.header_items()))
        m = re.fullmatch(r"https://data\.sec\.gov/api/xbrl/frames/([a-z-]+)/(\w+)/USD/(CY\d{4})\.json", url)
        assert m, url
        taxonomy, tag, period = m.groups()
        if self.mode == "sec-404" or (period, taxonomy, tag) in self.fx["missing"]:
            raise urllib.error.HTTPError(url, 404, "Not Found", email.message.Message(), io.BytesIO(b"{}"))
        rows = self.fx["sec"].get((period, taxonomy, tag), [])
        raw = json.dumps({"taxonomy": taxonomy, "tag": tag, "ccp": period, "uom": "USD",
                          "pts": len(rows), "data": rows}).encode()
        return FakeResponse(gzip.compress(raw), {"Content-Encoding": "gzip"})

    @staticmethod
    def _sparql(rows: list[dict]) -> bytes:
        return json.dumps({"head": {"vars": []}, "results": {"bindings": rows}}).encode()

    def __call__(self, url: str, *, accept: str = "application/json", label: str = ""):
        self.g.check_host(url)
        host = urllib.parse.urlsplit(url).hostname
        call = {"host": host, "url": url, "accept": accept, "query": "", "values": []}
        self.calls.append(call)
        if host == "gitlab.com":
            return 200, json.dumps(self.fx["rest"]).encode()
        if host == "data.sec.gov":
            return self.real_fetch(url, accept=accept, label=label)
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)["query"][0]
        call["query"] = query
        if self.mode == "none":
            return 200, self._sparql([])
        m = re.search(r"# group5b:companies-([a-z0-9-]+)\n", query)
        if not m:
            raise AssertionError("unexpected query: " + query[:200])
        tag = m.group(1)
        call["tag"] = tag
        vm = re.search(r"VALUES \?item \{([^}]*)\}", query)
        values = re.findall(r"wd:(Q\d+)", vm.group(1)) if vm else []
        call["values"] = values
        data = self.fx["wd"]
        if tag == "index":
            supported = (self.mode == "inverse") == (INVERSE in query)
            rows = [{"item": iri(q), "cik": v(c), "sl": v(e["sl"]), "label": lv(e["label"])}
                    for q, e in data.items() for c in e["ciks"]]
            return 200, self._sparql(rows if supported else [])
        if tag == "p576":
            return 200, self._sparql([{"item": iri(q), "end": v("2008-01-01T00:00:00Z")}
                                      for q in values if data[q]["ended"]])
        if tag in ("p31", "p452"):
            return 200, self._sparql([{"item": iri(q), "val": iri(hq(t)), "valLabel": lv(t)}
                                      for q in values for t in data[q][tag.upper()]])
        if tag == "p17":
            return 200, self._sparql([{"item": iri(q), "val": iri(hq(n)), "valLabel": lv(n), "iso": v(i)}
                                      for q in values for n, i in data[q]["countries"]])
        if tag == "trace":
            known = {"Q53268": {"label": "Toyota", "sl": 380, "ciks": []}}
            rows = []
            for q in values:
                e = data.get(q) or known.get(q)
                if e:
                    rows += [{"item": iri(q), "label": lv(e["label"]), "sl": v(e["sl"]),
                              **({"cik": v(c)} if c else {})} for c in (e["ciks"] or [None])]
            return 200, self._sparql(rows)
        raise AssertionError("unexpected query: " + query[:200])


class Group5BOfflineTests(unittest.TestCase):
    def setUp(self):
        self.g = load_module()
        self.real_fetch = self.g.http_fetch
        self.real_opener = self.g._OPENER
        self.fixtures = build_fixtures()
        self.root = Path(tempfile.mkdtemp(prefix="sixup-g5b-test-"))
        self.sleeps: list[float] = []
        self.g.time.sleep = self.sleeps.append

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def run_script(self, mode: str = "direct") -> tuple[int, FakeNetwork, str]:
        fake = FakeNetwork(self.g, self.fixtures, mode, self.real_fetch)
        self.g.http_fetch = fake
        exit_code = self.g.main(["--root", str(self.root)])
        report = (self.root / "data" / "reports" / "group5b-report.md").read_text(encoding="utf-8")
        return exit_code, fake, report

    def ok_run(self) -> tuple[FakeNetwork, str]:
        exit_code, fake, report = self.run_script("direct")
        self.assertEqual(exit_code, 0, report)
        return fake, report

    def category(self) -> dict:
        return json.loads((self.root / "data" / "categories" / "companies-revenue.json").read_text(encoding="utf-8"))

    def item(self, label: str) -> dict:
        found = [it for it in self.category()["items"] if it["label"] == label]
        self.assertEqual(len(found), 1, label)
        return found[0]

    def labels(self) -> set[str]:
        return {it["label"] for it in self.category()["items"]}

    def category_files(self) -> list[Path]:
        return sorted((self.root / "data" / "categories").glob("*.json"))

    # -- SEC EDGAR ---------------------------------------------------------------------
    def test_sec_frames_requests_pacing_and_404(self):
        fake, report = self.ok_run()
        sec = [c["url"] for c in fake.calls if c["host"] == "data.sec.gov"]
        expected = [f"https://data.sec.gov/api/xbrl/frames/{tax}/{tag}/USD/{period}.json"
                    for period in ("CY2025", "CY2024")
                    for tax, tag in (("us-gaap", REV), ("us-gaap", INCL), ("us-gaap", EXCL), ("ifrs-full", IFRS))]
        self.assertEqual(sec, expected)
        self.assertEqual(len(self.sleeps), 7)                                # pacing between the 8 SEC calls
        self.assertTrue(all(0.1 < s <= 0.15 for s in self.sleeps), self.sleeps)
        self.assertIn("ifrs-full:Revenue CY2025: HTTP 404 — skipped", report)
        self.assertEqual(len(fake.sec_headers), 8)
        for headers in fake.sec_headers:
            self.assertEqual(headers["User-agent"], SEC_UA)
            self.assertEqual(headers["Accept-encoding"], "gzip, deflate")
        self.assertIn(f"- SEC User-Agent actually sent: '{SEC_UA}'", report)
        self.assertNotIn("Python-urllib", report)
        self.assertIn("us-gaap:Revenues CY2025: ", report)

    def test_sec_user_agent_and_404_in_http_fetch(self):
        seen = []

        class Ok:
            status = 200

            def __init__(self):
                self.data = [b"{}", b""]

            def read(self, _n):
                return self.data.pop(0)

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

        class Opener:
            def open(self, request, timeout):
                seen.append((request.full_url, request.get_header("User-agent")))
                if request.full_url.endswith("missing.json"):
                    raise urllib.error.HTTPError(request.full_url, 404, "Not Found", email.message.Message(),
                                                 io.BytesIO(b"not found"))
                return Ok()

        self.g._OPENER = Opener()
        self.g.http_fetch("https://data.sec.gov/api/xbrl/frames/us-gaap/Revenues/USD/CY2025.json")
        self.g.http_fetch("https://qlever.dev/api/wikidata?query=x")
        self.assertEqual(seen[0][1], SEC_UA)
        self.assertNotEqual(seen[1][1], SEC_UA)
        with self.assertRaises(self.g.NotFoundError):
            self.g.http_fetch("https://data.sec.gov/api/xbrl/frames/us-gaap/X/USD/missing.json")
        self.assertTrue(issubclass(self.g.NotFoundError, self.g.FetchError))

    def test_sec_fetch_request_headers_gzip_and_403(self):
        g = self.g
        self.assertEqual(g.SEC_USER_AGENT, SEC_UA)
        for bad in ("(", ")", "noreply", "/1.0", "Pipeline"):
            self.assertNotIn(bad, g.SEC_USER_AGENT)
        payload = {"data": [{"cik": 320193, "val": 391035000000}]}
        answers = [FakeResponse(gzip.compress(json.dumps(payload).encode()), {"Content-Encoding": "gzip"}),
                   FakeResponse(json.dumps(payload).encode()),                               # not compressed
                   FakeResponse(zlib.compress(json.dumps(payload).encode()), {"Content-Encoding": "deflate"})]
        seen = []

        class Opener:
            def open(self, request, timeout):
                seen.append(request)
                if not answers:
                    raise urllib.error.HTTPError(request.full_url, 403, "Forbidden", email.message.Message(),
                                                 io.BytesIO(b"Your Request Originates from an Undeclared "
                                                            b"Automated Tool"))
                return answers.pop(0)

        g._OPENER = Opener()
        url = "https://data.sec.gov/api/xbrl/frames/us-gaap/Revenues/USD/CY2025.json"
        for _ in range(3):
            status, body = g.sec_fetch(url, "frame")
            self.assertEqual((status, json.loads(body)), (200, payload))
        request = seen[0]
        self.assertIsInstance(request, urllib.request.Request)
        self.assertEqual(request.get_header("User-agent"), SEC_UA)
        self.assertEqual(request.unredirected_hdrs.get("User-agent"), SEC_UA)
        self.assertEqual(request.get_header("Accept-encoding"), "gzip, deflate")
        # urllib's own header processing keeps our value and adds no Python-urllib default
        handler = urllib.request.HTTPSHandler()
        handler.add_parent(self.real_opener)
        handler.do_request_(request)
        agents = [value for key, value in request.header_items() if key.lower() == "user-agent"]
        self.assertEqual(agents, [SEC_UA])
        self.assertEqual(self.real_opener.addheaders, [])
        self.assertEqual(g.SEC_SENT_USER_AGENTS, [SEC_UA])
        with self.assertRaises(g.FetchError) as ctx:                                  # 403: UA in message
            g.sec_fetch(url, "frame")
        self.assertIn("HTTP 403", str(ctx.exception))
        self.assertIn(f"User-Agent sent: '{SEC_UA}'", str(ctx.exception))
        g._OPENER = Opener()                                                           # non-SEC host
        answers.append(FakeResponse(b"{}"))
        g.http_fetch("https://qlever.dev/api/wikidata?query=x")
        self.assertEqual(seen[-1].get_header("User-agent"), g.USER_AGENT)
        self.assertEqual(seen[-1].get_header("Accept-encoding"), "identity")

    def test_all_frames_missing_fails_and_writes_nothing(self):
        exit_code, _, report = self.run_script("sec-404")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("SEC EDGAR XBRL frames: no frame returned data", report)

    def test_cik_normalisation_year_and_tag_choice(self):
        g = self.g
        self.assertEqual(g.cik10(320193), "0000320193")
        self.assertEqual(g.cik10("0000320193"), "0000320193")
        self.assertEqual(g.cik10("21344"), "0000021344")
        self.assertIsNone(g.cik10(None))
        _, report = self.ok_run()
        apple = self.item("Apple")
        self.assertEqual((apple["value"], apple["display"]), (416161000000, "$416B"))          # CY2025 wins
        self.assertEqual(apple["sourceRef"], "SEC EDGAR CY2025 us-gaap:Revenues CIK 0000320193; Wikidata Q312")
        ms = self.item("Microsoft")                                                      # CY2024 fallback
        self.assertEqual(ms["sourceRef"], f"SEC EDGAR CY2024 us-gaap:{EXCL} CIK 0000789019; Wikidata Q2283")
        walmart = self.item("Walmart")                                                   # Revenues first
        self.assertEqual((walmart["value"], walmart["display"], walmart["sub"]), (680985000000, "$681B", "Retail · USA"))
        self.assertEqual(walmart["sourceRef"], "SEC EDGAR CY2025 us-gaap:Revenues CIK 0000104169; Wikidata Q483551")
        self.assertEqual(self.item("The Coca-Cola Company")["sourceRef"].split(";")[0],
                         "SEC EDGAR CY2025 us-gaap:Revenues CIK 0000021344")              # "21344" in Wikidata
        shell = self.item("Shell plc")
        self.assertEqual((shell["sourceRef"].split(";")[0], shell["sub"]),
                         ("SEC EDGAR CY2024 ifrs-full:Revenue CIK 0001306965", "Energy · UK"))
        gap = self.item("Gap Test Corp")
        self.assertEqual((gap["value"], gap["sourceRef"].split(";")[0]),
                         (30000000000, f"SEC EDGAR CY2025 us-gaap:{INCL} CIK 0009000201"))
        self.assertIn(f"Revenues tag less than half of contract revenue: 1 — Gap Test Corp: Revenues $10.0B vs "
                      f"{INCL} $30.0B (larger used)", report)
        self.assertRegex(report, r"Pool by SEC year: CY2025 \d+, CY2024 \d+; by tag: us-gaap:Revenues \d+")

    # -- Wikidata matching -------------------------------------------------------------
    def test_wikidata_stage_one_is_one_flat_query(self):
        fake, _ = self.ok_run()
        index = [c for c in fake.calls if c.get("tag") == "index"]
        self.assertEqual(len(index), 1)
        q = index[0]["query"]
        for needed in ("?item wdt:P5531 ?cik .", "wikibase:sitelinks ?sl", "FILTER(?sl >= 35)",
                       'FILTER(LANG(?label) IN ("en", "mul"))'):
            self.assertIn(needed, q)
        for banned in ("UNION", "VALUES", "OPTIONAL", "GROUP BY", "P571", "P576", "P452", "timeValue"):
            self.assertNotIn(banned, q)
        values_calls = [c for c in fake.calls if c["host"] == "qlever.dev" and "VALUES ?item" in c["query"]]
        self.assertEqual({c["tag"] for c in values_calls}, {"p576", "p31", "p452", "p17", "trace"})
        for call in values_calls:
            self.assertNotIn("UNION", call["query"])
            self.assertLessEqual(len(call["values"]), 120)
            if call["tag"] != "trace":
                body = call["query"].split("# group5b:", 1)[1]
                self.assertEqual(len(re.findall(r"\?item (p|wdt|wikibase):", body)), 1)
        asked = {q for c in values_calls if c["tag"] == "p576" for q in c["values"]}
        self.assertLessEqual(len(asked), 180)
        self.assertNotIn("Q9000211", asked)                                  # under $5B: never asked
        self.assertNotIn("Q9000214", asked)                                  # parentheses: decided in Python

    def test_outputs_and_exclusions(self):
        _, report = self.ok_run()
        data = self.category()
        self.assertEqual(data["itemCount"], 120)
        self.assertEqual(data["drawRules"], {"allowEqual": False, "minGapPct": 10})
        self.assertEqual(data["directions"], {"asc": "Lowest → Highest", "desc": "Highest → Lowest"})
        self.assertEqual(data["normalSort"], "asc")
        self.assertEqual(data["group"], "group5b")
        self.assertEqual(self.g.validate_category(data), [])
        self.assertTrue(all(it["value"] >= 5_000_000_000 for it in data["items"]))
        self.assertEqual(self.item("ExxonMobil")["sub"], "Energy · USA")
        self.assertEqual(self.item("Apple")["sub"], "Tech · USA")
        self.assertFalse({"Lehman Brothers", "Small Brand", "Test Football Inc", "Test Agency Corp",
                          "Test Holdings (old)", "Delta", "Walmart Stores", "Nowhere Corp"} & self.labels())
        self.assertIn("Dissolved, closed or acquired (P576): 1 — Lehman Brothers", report)
        self.assertIn("Revenue under $5.00B: 1 — Small Brand $3.00B", report)
        self.assertIn("Sports club or team (P31): 1 — Test Football Inc: football club", report)
        self.assertIn("Government body or public agency (P31): 1 — Test Agency Corp: government agency", report)
        self.assertIn("Name with parentheses: 1 — Test Holdings (old)", report)
        self.assertIn("Same name as another company with ≥ 40% of its sitelinks (ambiguous; both excluded): 2 — "
                      "Delta Q9000215, Delta Q9000216", report)
        self.assertIn("No sector (P452) or country (P17): 1 — Nowhere Corp", report)
        self.assertRegex(report, r"No SEC revenue for CY2025 or CY2024 \(P5531 CIK not in the frames, or the CIK "
                                 r"belongs to a better-known item\): 2 — Sony Q41187, Walmart Stores Q9000217")
        self.assertIn("no Wikidata P5531 match with ≥ 35 sitelinks (anonymous / little-known filers, not used): 1",
                      report)
        self.assertNotIn("ANONYMOUS", json.dumps(data))
        for heading in ("Key item check", "Missing key item trace", "Must-be-excluded check", "Lowest 3",
                        "Highest 3", "Random 6 samples", "Excluded during verification", "Raw source digests",
                        "Null/broken record test: PASS — 0 null or broken records", "Group 5B"):
            self.assertIn(heading, report)
        self.assertIn("| Lehman Brothers | PASS — not in pool |", report)
        self.assertNotIn("| FAIL", report)
        self.assertNotIn("## Warnings", report)
        self.assertTrue(any(s["name"].startswith("SEC EDGAR XBRL frame") and s["sha256"] for s in data["sources"]))

    def test_info_checks_are_traced(self):
        fake, report = self.ok_run()
        self.assertIn("| Shell | PASS | Shell plc", report)
        self.assertIn("| Toyota | INFO | not in pool: not in the P5531 index: no SEC CIK (P5531) on Wikidata |", report)
        self.assertIn("| Sony | INFO | not in pool: No SEC revenue for CY2025 or CY2024", report)
        self.assertEqual([c["values"] for c in fake.calls if c.get("tag") == "trace"], [["Q53268"]])

    def test_missing_key_item_warns_with_reason(self):
        self.fixtures["sec"][("CY2025", "us-gaap", REV)] = [
            r for r in self.fixtures["sec"][("CY2025", "us-gaap", REV)] if r["cik"] != 1065280]   # Netflix
        _, report = self.ok_run()
        self.assertIn("| Netflix | FAIL | not in pool: No SEC revenue for CY2025 or CY2024", report)
        self.assertIn("| Netflix | Q907311 | Netflix | CIK 0001065280 |", report)
        self.assertIn("PASSED with warnings", report)

    def test_qlever_zero_rows_and_fallback(self):
        exit_code, _, report = self.run_script("none")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("no usable rows with either sitelinks path", report)
        shutil.rmtree(self.root / "data", ignore_errors=True)
        exit_code, _, report = self.run_script("inverse")
        self.assertEqual(exit_code, 0, report)
        self.assertEqual(report.count("schema:about fallback used"), 1)

    def test_failed_validation_writes_no_category_file(self):
        self.g.CATEGORIES["companies-revenue"]["target"] = 50
        exit_code, _, report = self.run_script("direct")
        self.assertEqual(exit_code, 1)
        self.assertEqual(self.category_files(), [])
        self.assertIn("item count 50 is outside 100-130", report)

    # -- Guards ------------------------------------------------------------------------
    def test_helpers(self):
        g = self.g
        frames = {"CY2025": {"0000000001": {REV: {"val": 10e9, "entity": "", "end": "", "taxonomy": "us-gaap"},
                                            EXCL: {"val": 15e9, "entity": "", "end": "", "taxonomy": "us-gaap"}}},
                  "CY2024": {"0000000001": {REV: {"val": 9e9, "entity": "", "end": "", "taxonomy": "us-gaap"}},
                             "0000000002": {IFRS: {"val": 7e9, "entity": "", "end": "", "taxonomy": "ifrs-full"}}}}
        rec = g.choose_revenue(frames, "0000000001")
        self.assertEqual((rec["period"], rec["tag"], rec["val"], rec["gap"]), ("CY2025", REV, 10e9, None))  # 1.5x
        rec = g.choose_revenue(frames, "0000000002")
        self.assertEqual((rec["period"], rec["taxonomy"], rec["tag"]), ("CY2024", "ifrs-full", IFRS))
        self.assertIsNone(g.choose_revenue(frames, "0000000003"))
        for value, text in ((680985000000, "$681B"), (391035000000, "$391B"), (18430000000, "$18.4B")):
            self.assertEqual(g.fmt_usd_short(value), text)

    def test_hosts_and_rate_limit(self):
        for url in ("https://en.wikipedia.org/wiki/X", "https://www.wikidata.org/wiki/Q1",
                    "https://query.wikidata.org/sparql", "https://example.com/", "https://api.worldbank.org/v2"):
            with self.assertRaises(self.g.FetchError):
                self.g.check_host(url)
        for url in ("https://data.sec.gov/api", "https://qlever.dev/api/wikidata", "https://gitlab.com/x"):
            self.g.check_host(url)
        fake, _ = self.ok_run()
        for call in fake.calls:
            self.assertIn(call["host"], {"data.sec.gov", "qlever.dev", "gitlab.com"})

        class Opener:
            def open(self, request, timeout):
                headers = email.message.Message()
                raise urllib.error.HTTPError(request.full_url, 429, "Too Many Requests", headers,
                                             io.BytesIO(b"Please retry in 3600s"))

        self.g._OPENER = Opener()
        with self.assertRaises(self.g.FetchError) as ctx:
            self.real_fetch("https://data.sec.gov/api/x")
        self.assertIn("rate limited for 3600 s", str(ctx.exception))

    def test_workflow_and_standards(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertRegex(text, r"(?m)^\s*- group5b\s*$")
        self.assertIn('group5b) script="scripts/fetch_group5b_finance.py"', text)
        self.assertIn("GITHUB_STEP_SUMMARY", text)
        self.assertIn("data/categories/*.json data/reports/*.md", text)
        standards = STANDARDS.read_text(encoding="utf-8")
        self.assertIn("`data.sec.gov` (official SEC EDGAR", standards)
        self.assertIn(SEC_UA, standards)
        self.assertIn("at least 0.15 s between SEC requests", standards)


if __name__ == "__main__":
    unittest.main()
