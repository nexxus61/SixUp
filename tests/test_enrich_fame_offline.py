"""Offline tests for scripts/enrich_fame.py (standard library only, no network).

Synthetic category files in a temporary folder and fake responses cover both sources:
  * Wikidata API (default): wbgetentities requests of at most 50 QIDs, the User-Agent and the 0.25 s
    pause, len(sitelinks) counts, redirects (resolved by the API or followed with a second request),
    missing entities, API errors, Retry-After / exponential backoff on 429 / 5xx (at most 5 attempts),
    the per-category cache and --resume. The network is replaced by a fake `_open`; `_sleep` is recorded.
  * QLever (--source qlever, responses read through --offline-raw): the flat VALUES query and SPARQL parsing.
  * Phase 4B-3c title lookups for the 4 country categories without QIDs: wbgetentities with
    sites=enwiki&titles=… (at most 50 titles per request), the label -> title alias table, the normalize=yes
    retry of unmatched titles, the category median 0.5 for a title that stays unmatched, the >10 % guard,
    the title cache, --resume / --offline-raw and the report.
Shared: percentile ranks with ties, QIDs from `id` or `sourceRef`, the neutral 0.5 for other categories
without QIDs, fail-fast (nothing written), idempotent re-runs and the "nothing but famePercentile changes"
guarantee. RealPool checks the committed pool: famePercentile on every item or on none, and its ranges
(the country categories either still all at 0.5 or ranked). The Phase 4B-3d popularity layer (pageviews,
Vital Articles, overrides) and scripts/audit_fame.py are tested in test_fame_popularity_offline.py; the
fakes here answer its requests with no data, so the sitelinks expectations still hold.

Run:  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import email.message
import importlib.util
import io
import json
import shutil
import tempfile
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "scripts" / "enrich_fame.py"
TITLE_CATEGORIES = {"countries-gdp-per-capita", "countries-gdp", "country-area", "country-population"}


def load_module():
    spec = importlib.util.spec_from_file_location("enrich_fame", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ef = load_module()


def _no_network(request, timeout, source):                      # safety net: no test reaches the network
    raise AssertionError(f"unexpected network call: {request.full_url}")


ef._open = _no_network
ef._sleep = lambda seconds: None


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

    def test_each_source_reaches_only_its_own_host(self):
        ef.check_host("https://www.wikidata.org/w/api.php?action=wbgetentities")       # default: Wikidata API
        ef.check_host("https://qlever.dev/api/wikidata?query=x", ef.SOURCE_QLEVER)
        for url in ("https://qlever.dev/api/wikidata", "https://query.wikidata.org/sparql",
                    "https://en.wikipedia.org/", "https://example.org/", "http://wikidata.org/w/api.php"):
            with self.assertRaises(ef.FetchError, msg=url):
                ef.check_host(url, ef.SOURCE_WIKIDATA)
        for url in ("https://www.wikidata.org/w/api.php", "https://query.wikidata.org/sparql",
                    "https://en.wikipedia.org/", "https://example.org/"):
            with self.assertRaises(ef.FetchError, msg=url):
                ef.check_host(url, ef.SOURCE_QLEVER)
        self.assertEqual(ef.DEFAULT_SOURCE, ef.SOURCE_WIKIDATA)


class Enrichment(unittest.TestCase):
    def test_famous_items_rank_high_and_nothing_else_changes(self):
        data = category("alpha-height", qid_items(5))
        counts = {"Q100": 40, "Q101": 300, "Q102": 40, "Q103": 90, "Q104": 12}
        source = {"name": f"{ef.WIKIDATA_SOURCE_PREFIX} (alpha-height, 5 items, 1 requests)", "url": ef.WIKIDATA_API_URL,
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
        qlever = dict(source, name=f"{ef.QLEVER_SOURCE_PREFIX} (alpha-height, 5 items)", url=ef.QLEVER_URL)
        switched = ef.enrich_category(again, counts, qlever)     # … and the entry of the other source too
        self.assertEqual([s["name"] for s in switched["sources"]], ["Synthetic source", qlever["name"]])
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
        self.assertTrue(alpha["sources"][-1]["name"].startswith(ef.QLEVER_SOURCE_PREFIX))
        self.assertEqual(alpha["sources"][-1]["url"], ef.QLEVER_URL)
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
        self.assertTrue(ef.cached_covers(raw_dir, "alpha-height", qids, ef.SOURCE_QLEVER))
        self.assertFalse(ef.cached_covers(raw_dir, "alpha-height", qids, ef.SOURCE_WIKIDATA))  # other source
        # --resume with a complete cache makes no network call and writes the enriched files
        self.assertEqual(ef.main(["--root", str(self.root), "--source", "qlever", "--resume"]), 0)
        alpha = json.loads((self.cats / "alpha-height.json").read_text(encoding="utf-8"))
        self.assertEqual([i["famePercentile"] for i in alpha["items"]], [0.0, 0.3333, 0.6667, 1.0])
        self.assertEqual(alpha["sources"][-1]["retrievedAt"], "2026-01-01T00:00:00Z")


# ---------------------------------------------------------------------------- Wikidata API (wbgetentities)
def entity(qid: str, n: int, *, redirect_from: str | None = None) -> dict:
    record = {"type": "item", "id": qid,
              "sitelinks": {f"site{k}wiki": {"site": f"site{k}wiki", "title": f"T{k}", "badges": []} for k in range(n)}}
    if n == 0:
        record["sitelinks"] = []                   # PHP serialises an empty object as []
    if redirect_from:
        record["redirects"] = {"from": redirect_from, "to": qid}
    return record


class FakeResponse(io.BytesIO):
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
        return False


def http_error(code: int, headers: dict | None = None, body: bytes = b"") -> urllib.error.HTTPError:
    message = email.message.Message()
    for key, value in (headers or {}).items():
        message[key] = value
    return urllib.error.HTTPError("https://www.wikidata.org/w/api.php", code, "error", message, io.BytesIO(body))


class FakeWikidata:
    """Serves wbgetentities from {QID: sitelinks}; `redirects` maps an old QID to its target.

    resolve=True answers a redirected QID like the API with redirects=yes (keyed by the requested id,
    `id` and sitelinks of the target, plus `redirects`); resolve=False returns only the redirect stub.
    `failures` is a list of exceptions raised by the first calls, in order.
    """

    def __init__(self, counts: dict[str, int], redirects: dict[str, str] | None = None, *, resolve: bool = True,
                 failures: list[Exception] | None = None, missing: set[str] | None = None):
        self.counts, self.redirects, self.resolve = counts, redirects or {}, resolve
        self.failures = list(failures or [])
        self.missing = missing or set()
        self.requests: list[urllib.request.Request] = []
        self.batches: list[list[str]] = []

    def __call__(self, request, timeout, source):
        self.requests.append(request)
        ef.check_host(request.full_url, source)
        if self.failures:
            raise self.failures.pop(0)
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query)
        ids = query["ids"][0].split("|")
        self.batches.append(ids)
        entities = {}
        for qid in ids:
            if qid in self.missing:
                entities[qid] = {"id": qid, "missing": ""}
            elif qid in self.redirects:
                target = self.redirects[qid]
                entities[qid] = (entity(target, self.counts[target], redirect_from=qid) if self.resolve
                                 else {"id": target, "redirects": {"from": qid, "to": target}})
            else:
                entities[qid] = entity(qid, self.counts[qid])
        return FakeResponse(json.dumps({"entities": entities, "success": 1}).encode("utf-8"))



class WikidataApi(unittest.TestCase):
    def setUp(self):
        self.sleeps: list[float] = []
        patcher = mock.patch.object(ef, "_sleep", self.sleeps.append)
        patcher.start()
        self.addCleanup(patcher.stop)

    def fetch(self, fake: FakeWikidata, qids: list[str]):
        with mock.patch.object(ef, "_open", fake):
            return ef.fetch_wikidata_sitelinks(qids, user_agent=ef.USER_AGENT, label="t", pacer=ef.Pacer(0.25))

    def test_request_url_has_the_wbgetentities_parameters(self):
        url = ef.wbgetentities_url(["Q1", "Q42"])
        parts = urllib.parse.urlsplit(url)
        self.assertEqual(f"{parts.scheme}://{parts.netloc}{parts.path}", "https://www.wikidata.org/w/api.php")
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parts.query).items()}
        self.assertEqual(query, {"action": "wbgetentities", "ids": "Q1|Q42", "props": "sitelinks",
                                 "redirects": "yes", "format": "json"})
        ef.wbgetentities_url([f"Q{i}" for i in range(1, 51)])                     # 50 is the maximum
        for bad in ([], [f"Q{i}" for i in range(1, 52)], ["Q1", "P31"], ["Q1", "Q2|Q3"]):
            with self.assertRaises(ef.DataError, msg=str(bad)[:40]):
                ef.wbgetentities_url(bad)

    def test_chunked_keeps_order_in_batches_of_50(self):
        qids = [f"Q{i}" for i in range(1, 121)]
        batches = ef.chunked(qids)
        self.assertEqual([len(b) for b in batches], [50, 50, 20])
        self.assertEqual([q for b in batches for q in b], qids)
        self.assertEqual(ef.chunked([]), [])
        self.assertEqual([len(b) for b in ef.chunked(qids[:50])], [50])
        self.assertEqual([len(b) for b in ef.chunked(qids[:51])], [50, 1])

    def test_120_qids_take_three_requests_with_user_agent_and_pause(self):
        counts = {f"Q{i}": i % 7 for i in range(1, 121)}
        fake = FakeWikidata(counts)
        sitelinks, redirects, responses = self.fetch(fake, list(counts))
        self.assertEqual(sitelinks, counts)
        self.assertEqual(redirects, {})
        self.assertEqual([len(b) for b in fake.batches], [50, 50, 20])
        self.assertEqual(len(responses), 3)
        self.assertEqual(self.sleeps, [0.25, 0.25], "0.25 s between requests, none before the first")
        for request in fake.requests:
            self.assertEqual(request.get_method(), "GET")
            self.assertEqual(request.get_header("User-agent"), "SixUpDataPipeline/1.0 (https://github.com/nexxus61/SixUp)")
            self.assertEqual(request.get_header("Accept"), "application/json")
            self.assertTrue(request.full_url.startswith("https://www.wikidata.org/w/api.php?"))

    def test_sitelinks_are_counted_with_len(self):
        data = json.dumps({"entities": {"Q1": entity("Q1", 3), "Q2": entity("Q2", 0), "Q3": entity("Q3", 120)}}).encode()
        sitelinks, redirects, unresolved = ef.parse_wbgetentities(data, ["Q1", "Q2", "Q3"], "t")
        self.assertEqual(sitelinks, {"Q1": 3, "Q2": 0, "Q3": 120})
        self.assertEqual((redirects, unresolved), ({}, {}))

    def test_redirect_resolved_by_the_api_counts_the_target(self):
        # keyed by the requested id (the API's behaviour) and, defensively, keyed by the target
        for key in ("Q5", "Q9"):
            data = json.dumps({"entities": {key: entity("Q9", 44, redirect_from="Q5"), "Q1": entity("Q1", 2)}}).encode()
            sitelinks, redirects, unresolved = ef.parse_wbgetentities(data, ["Q5", "Q1"], "t")
            self.assertEqual(sitelinks, {"Q5": 44, "Q1": 2}, key)
            self.assertEqual(redirects, {"Q5": "Q9"}, key)
            self.assertEqual(unresolved, {}, key)
        fake = FakeWikidata({"Q9": 44, "Q1": 2}, {"Q5": "Q9"})
        sitelinks, redirects, _ = self.fetch(fake, ["Q5", "Q1"])
        self.assertEqual((sitelinks, redirects), ({"Q5": 44, "Q1": 2}, {"Q5": "Q9"}))
        self.assertEqual(len(fake.requests), 1)

    def test_unresolved_redirect_is_followed_to_its_target(self):
        fake = FakeWikidata({"Q9": 44, "Q1": 2, "Q20": 7}, {"Q5": "Q9", "Q6": "Q20"}, resolve=False)
        sitelinks, redirects, responses = self.fetch(fake, ["Q5", "Q1", "Q6"])
        self.assertEqual(sitelinks, {"Q5": 44, "Q1": 2, "Q6": 7})
        self.assertEqual(redirects, {"Q5": "Q9", "Q6": "Q20"})
        self.assertEqual(fake.batches, [["Q5", "Q1", "Q6"], ["Q9", "Q20"]])
        self.assertEqual(len(responses), 2)

    def test_redirect_loop_fails(self):
        fake = FakeWikidata({}, {"Q5": "Q6", "Q6": "Q5"}, resolve=False)
        with self.assertRaises(ef.FetchError):
            self.fetch(fake, ["Q5"])

    def test_missing_entity_is_left_out_and_api_errors_raise(self):
        fake = FakeWikidata({"Q1": 4}, missing={"Q404"})
        sitelinks, _, _ = self.fetch(fake, ["Q1", "Q404"])
        self.assertEqual(sitelinks, {"Q1": 4})
        with self.assertRaises(ef.FetchError):
            ef.parse_wbgetentities(json.dumps({"error": {"code": "no-such-entity", "info": "x"}}).encode(), ["Q1"], "t")
        with self.assertRaises(ef.FetchError):
            ef.parse_wbgetentities(b"<html>busy</html>", ["Q1"], "t")
        with self.assertRaises(ef.FetchError):
            ef.parse_wbgetentities(json.dumps({"success": 1}).encode(), ["Q1"], "t")

    def test_429_waits_for_retry_after_then_succeeds(self):
        fake = FakeWikidata({"Q1": 3}, failures=[http_error(429, {"Retry-After": "7"})])
        sitelinks, _, _ = self.fetch(fake, ["Q1"])
        self.assertEqual(sitelinks, {"Q1": 3})
        self.assertEqual(self.sleeps, [7 + ef.RETRY_AFTER_MARGIN_S])

    def test_5xx_backs_off_exponentially_within_five_attempts(self):
        fake = FakeWikidata({"Q1": 3}, failures=[http_error(503), http_error(502), http_error(500), http_error(504)])
        sitelinks, _, _ = self.fetch(fake, ["Q1"])
        self.assertEqual(sitelinks, {"Q1": 3})
        self.assertEqual(self.sleeps, [2.0, 4.0, 8.0, 16.0])
        self.assertEqual(len(fake.requests), ef.HTTP_MAX_ATTEMPTS)

    def test_gives_up_after_five_attempts_and_on_other_errors(self):
        fake = FakeWikidata({"Q1": 3}, failures=[http_error(503)] * 5)
        with self.assertRaises(ef.FetchError):
            self.fetch(fake, ["Q1"])
        self.assertEqual(len(fake.requests), 5)
        fake = FakeWikidata({"Q1": 3}, failures=[http_error(404)])
        with self.assertRaises(ef.FetchError):
            self.fetch(fake, ["Q1"])
        self.assertEqual(len(fake.requests), 1, "a 404 is not retried")
        fake = FakeWikidata({"Q1": 3}, failures=[http_error(429, {"Retry-After": "3600"})])
        with self.assertRaises(ef.FetchError):
            self.fetch(fake, ["Q1"])
        self.assertEqual(len(fake.requests), 1, "a wait above the maximum fails fast")

    def test_retry_after_forms(self):
        self.assertEqual(ef.rate_limit_wait_s({"Retry-After": "5"}, ""), 5.0)
        self.assertEqual(ef.rate_limit_wait_s({}, "Please retry in 12s"), 12.0)
        self.assertIsNone(ef.rate_limit_wait_s({}, ""))
        self.assertEqual(ef.rate_limit_wait_s({"Retry-After": "Wed, 21 Oct 2015 07:28:00 GMT"}, ""), 0.0)  # past date
        self.assertEqual([ef.backoff_s(a) for a in (1, 2, 3, 4)], [2.0, 4.0, 8.0, 16.0])


class WikidataCommandLine(unittest.TestCase):
    """main() with the default source against a fake API: files, sources entry, cache, report, --resume."""

    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="sixup-fame-wd-"))
        self.cats = self.root / "data" / "categories"
        self.cats.mkdir(parents=True)
        self.addCleanup(shutil.rmtree, self.root, True)
        items = qid_items(60)                                   # 60 QIDs -> 2 requests (50 + 10)
        items[3]["id"] = "ISL"                                  # a QID only in sourceRef
        items[3]["sourceRef"] = "Wikidata Q777 P2046"
        self.write("alpha-height", category("alpha-height", items))
        neutral = [{"id": c, "label": c, "sub": "x", "value": v, "display": str(v), "sourceRef": f"World Bank {c}"}
                   for c, v in (("AAA", 1), ("BBB", 5), ("CCC", 9))]
        self.write("countries-x", category("countries-x", neutral))
        self.counts = {f"Q{100 + i}": 10 + i for i in range(60)}
        del self.counts["Q103"]
        self.counts["Q900"] = 1000                              # Q777 redirects to Q900 (the most known)
        self.sleeps: list[float] = []
        for name, value in (("_sleep", self.sleeps.append),):
            patcher = mock.patch.object(ef, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def write(self, cid: str, data: dict) -> None:
        (self.cats / f"{cid}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def snapshot(self) -> dict[str, bytes]:
        return {p.name: p.read_bytes() for p in sorted(self.cats.glob("*.json"))}

    def run_main(self, fake, *extra: str) -> int:
        with mock.patch.object(ef, "_open", fake):
            return ef.main(["--root", str(self.root), *extra])

    def test_default_run_uses_the_wikidata_api(self):
        fake = FakeWikidata(self.counts, {"Q777": "Q900"})
        self.assertEqual(self.run_main(fake), 0)
        self.assertEqual([len(b) for b in fake.batches], [50, 10])
        alpha = json.loads((self.cats / "alpha-height.json").read_text(encoding="utf-8"))
        fame = {item["id"]: item["famePercentile"] for item in alpha["items"]}
        self.assertEqual(fame["ISL"], 1.0, "the redirect target's sitelinks count")
        self.assertEqual(fame["Q100"], 0.0)
        self.assertEqual(fame["Q159"], round(58 / 59, 4))
        source = alpha["sources"][-1]
        self.assertEqual(source["url"], ef.WIKIDATA_API_URL)
        self.assertEqual(source["name"], f"{ef.WIKIDATA_SOURCE_PREFIX} (alpha-height, 60 items, 2 requests)")
        self.assertEqual(set(source), {"name", "url", "retrievedAt", "sha256", "bytes"})
        self.assertEqual(len(source["sha256"]), 64)
        self.assertGreater(source["bytes"], 0)
        neutral = json.loads((self.cats / "countries-x.json").read_text(encoding="utf-8"))
        self.assertEqual({i["famePercentile"] for i in neutral["items"]}, {0.5})
        self.assertEqual(len(neutral["sources"]), 1, "no fame source entry without QIDs")
        report = (self.root / "data" / "reports" / "fame-report.md").read_text(encoding="utf-8")
        self.assertIn("Wikidata API sitelinks", report)
        self.assertIn("Q777 → Q900", report)
        raw = self.root / "data" / "raw" / "fame"
        cache = ef.load_cache(raw / "alpha-height.json")
        self.assertEqual((cache["source"], cache["sha256"], cache["requests"]), (ef.SOURCE_WIKIDATA, source["sha256"], 2))
        self.assertEqual(len(list((raw / "wbgetentities").glob("alpha-height-*.json"))), 2)

        # --resume reuses the complete cache: no request, byte-identical files
        first = self.snapshot()
        idle = FakeWikidata({})
        self.assertEqual(self.run_main(idle, "--resume"), 0)
        self.assertEqual(idle.requests, [])
        self.assertEqual(self.snapshot(), first)
        # --offline-raw reads the same cache
        self.assertEqual(self.run_main(FakeWikidata({}), "--offline-raw", str(raw)), 0)
        self.assertEqual(self.snapshot(), first)

    def test_missing_entity_fails_fast_and_writes_nothing(self):
        fake = FakeWikidata(self.counts, {"Q777": "Q900"}, missing={"Q130"})
        before = self.snapshot()
        self.assertEqual(self.run_main(fake), 1)
        self.assertEqual(self.snapshot(), before)
        self.assertFalse((self.root / "data" / "reports" / "fame-report.md").exists())

    def test_persistent_server_error_fails_fast_and_writes_nothing(self):
        fake = FakeWikidata(self.counts, {"Q777": "Q900"}, failures=[http_error(503)] * 5)
        before = self.snapshot()
        self.assertEqual(self.run_main(fake), 1)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(len(fake.requests), 5)


# ---------------------------------------------------------------------------- Phase 4B-3c: title lookups
def country_items(labels: list[str]) -> list[dict]:
    return [{"id": f"C{i:02d}", "label": label, "sub": "Region", "value": 100 * (i + 1), "display": str(100 * (i + 1)),
             "sourceRef": f"REST Countries v3.1 cca3=C{i:02d}"} for i, label in enumerate(labels)]


def title_entity(qid: str, title: str, n: int) -> dict:
    links = {"enwiki": {"site": "enwiki", "title": title, "badges": []}}
    links.update({f"x{k}wiki": {"site": f"x{k}wiki", "title": f"T{k}", "badges": []} for k in range(n - 1)})
    return {"type": "item", "id": qid, "sitelinks": links}


class FakeTitleWikidata:
    """Serves wbgetentities by enwiki title from {title: (QID, sitelinks)}.

    A batch matches titles exactly (like the API with several titles); `redirects` maps a title to the
    article it redirects to, which only a single-title request with normalize=yes follows.
    """

    def __init__(self, pages: dict[str, tuple[str, int]], redirects: dict[str, str] | None = None,
                 failures: list[Exception] | None = None):
        self.pages, self.redirects = pages, redirects or {}
        self.failures = list(failures or [])
        self.requests: list[urllib.request.Request] = []
        self.queries: list[dict[str, str]] = []

    def __call__(self, request, timeout, source):
        self.requests.append(request)
        ef.check_host(request.full_url, source)
        if self.failures:
            raise self.failures.pop(0)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query).items()}
        self.queries.append(query)
        assert query["sites"] == "enwiki" and "ids" not in query, query
        titles = query["titles"].split("|")
        body: dict = {"entities": {}, "success": 1}
        for n, title in enumerate(titles, 1):
            looked_up = title
            if query.get("normalize") == "yes" and title in self.redirects:
                looked_up = self.redirects[title]
                body["normalized"] = {"n": {"from": title, "to": looked_up}}
            if looked_up in self.pages:
                qid, count = self.pages[looked_up]
                body["entities"][qid] = title_entity(qid, looked_up, count)
            else:
                body["entities"][f"-{n}"] = {"site": "enwiki", "title": title, "missing": ""}
        return FakeResponse(json.dumps(body).encode("utf-8"))


class TitleLookup(unittest.TestCase):
    def setUp(self):
        self.sleeps: list[float] = []
        patcher = mock.patch.object(ef, "_sleep", self.sleeps.append)
        patcher.start()
        self.addCleanup(patcher.stop)

    def fetch(self, fake, titles):
        with mock.patch.object(ef, "_open", fake):
            return ef.fetch_title_sitelinks(titles, user_agent=ef.USER_AGENT, label="t", pacer=ef.Pacer(0.25))

    def test_title_categories_are_the_four_country_categories(self):
        self.assertEqual(ef.TITLE_CATEGORIES, frozenset(TITLE_CATEGORIES))

    def test_labels_map_to_exact_enwiki_titles(self):
        cases = {
            "USA": "United States", "United States": "United States", "UK": "United Kingdom",
            "Czechia": "Czech Republic", "DR Congo": "Democratic Republic of the Congo",
            "Congo, Dem. Rep.": "Democratic Republic of the Congo", "Republic of the Congo": "Republic of the Congo",
            "Congo, Rep.": "Republic of the Congo", "Bahamas": "The Bahamas", "Georgia": "Georgia (country)",
            "Ireland": "Republic of Ireland", "Turkey": "Turkey", "Türkiye": "Turkey",
            "Ivory Coast": "Ivory Coast", "Côte d\u2019Ivoire": "Ivory Coast", "Korea, Rep.": "South Korea",
            "Russian Federation": "Russia", "Viet Nam": "Vietnam", "Netherlands": "Netherlands",
            "  usa ": "United States", "uk": "United Kingdom", "united  kingdom": "United kingdom",
            "Bosnia_and_Herzegovina": "Bosnia and Herzegovina",
        }
        for label, title in cases.items():
            self.assertEqual(ef.item_title({"label": label}), title, label)
        for label, title in ef.COUNTRY_TITLE_ALIASES.items():
            self.assertNotEqual(ef.clean_title(label), title, f"{label}: an alias must change the title")
            self.assertNotIn("|", title)
            self.assertEqual(ef.clean_title(title), title, f"{title}: alias targets are stored clean")

    def test_title_request_url_has_the_wbgetentities_parameters(self):
        url = ef.wbgetentities_titles_url(["United States", "Turkey", "São Tomé and Príncipe"])
        parts = urllib.parse.urlsplit(url)
        self.assertEqual(f"{parts.scheme}://{parts.netloc}{parts.path}", "https://www.wikidata.org/w/api.php")
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parts.query).items()}
        self.assertEqual(query, {"action": "wbgetentities", "sites": "enwiki",
                                 "titles": "United States|Turkey|São Tomé and Príncipe", "props": "sitelinks",
                                 "redirects": "yes", "format": "json"})
        single = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlsplit(
            ef.wbgetentities_titles_url(["Turkey"], normalize=True)).query).items()}
        self.assertEqual(single["normalize"], "yes")
        ef.wbgetentities_titles_url([f"Country {i}" for i in range(50)])          # 50 is the maximum
        for bad, normalize in (([], False), ([f"C{i}" for i in range(51)], False), (["A|B"], False),
                               (["A", " "], False), (["A", "B"], True)):
            with self.assertRaises(ef.DataError, msg=str(bad)[:40]):
                ef.wbgetentities_titles_url(bad, normalize=normalize)

    def test_parse_matches_by_the_enwiki_sitelink(self):
        data = json.dumps({"entities": {
            "Q30": title_entity("Q30", "United States", 300),
            "Q43": title_entity("Q43", "Turkey", 280),
            "-1": {"site": "enwiki", "title": "Atlantis", "missing": ""},
        }, "success": 1}).encode()
        found = ef.parse_wbgetentities_titles(data, ["United States", "Turkey", "Atlantis"], "t")
        self.assertEqual(found, {"United States": ("Q30", 300), "Turkey": ("Q43", 280)})
        normalized = json.dumps({"entities": {"Q43": title_entity("Q43", "Türkiye", 280)},
                                 "normalized": {"n": {"from": "Turkey", "to": "Türkiye"}}}).encode()
        self.assertEqual(ef.parse_wbgetentities_titles(normalized, ["Turkey"], "t"), {"Turkey": ("Q43", 280)})
        with self.assertRaises(ef.FetchError):
            ef.parse_wbgetentities_titles(json.dumps({"error": {"code": "param-missing", "info": "x"}}).encode(), ["A"], "t")
        with self.assertRaises(ef.FetchError):
            ef.parse_wbgetentities_titles(b"<html>busy</html>", ["A"], "t")

    def test_120_titles_take_three_requests_then_one_normalize_retry_per_miss(self):
        titles = [f"Country {i}" for i in range(120)]
        pages = {t: (f"Q{1000 + i}", 20 + i) for i, t in enumerate(titles)}
        del pages["Country 7"], pages["Country 99"]
        pages["Country Seven (renamed)"] = ("Q1007", 77)
        fake = FakeTitleWikidata(pages, redirects={"Country 7": "Country Seven (renamed)"})
        counts, qids, unmatched, responses = self.fetch(fake, titles)
        self.assertEqual([len(q["titles"].split("|")) for q in fake.queries], [50, 50, 20, 1, 1])
        self.assertEqual([q.get("normalize") for q in fake.queries], [None, None, None, "yes", "yes"])
        self.assertEqual(counts["Country 7"], 77, "found through the normalize=yes retry")
        self.assertEqual(qids["Country 7"], "Q1007")
        self.assertEqual(unmatched, ["Country 99"])
        self.assertEqual(len(counts), 119)
        self.assertEqual(len(responses), 5)
        self.assertEqual(self.sleeps, [0.25] * 4, "0.25 s between requests, none before the first")
        for request in fake.requests:
            self.assertEqual(request.get_header("User-agent"), "SixUpDataPipeline/1.0 (https://github.com/nexxus61/SixUp)")
            self.assertTrue(request.full_url.startswith("https://www.wikidata.org/w/api.php?"))

    def test_title_requests_retry_429_and_5xx(self):
        fake = FakeTitleWikidata({"Chad": ("Q657", 250)}, failures=[http_error(429, {"Retry-After": "4"}), http_error(503)])
        counts, _, unmatched, _ = self.fetch(fake, ["Chad"])
        self.assertEqual((counts, unmatched), ({"Chad": 250}, []))
        self.assertEqual(self.sleeps, [4 + ef.RETRY_AFTER_MARGIN_S, 4.0])
        fake = FakeTitleWikidata({}, failures=[http_error(503)] * 5)
        with self.assertRaises(ef.FetchError):
            self.fetch(fake, ["Chad"])
        self.assertEqual(len(fake.requests), ef.HTTP_MAX_ATTEMPTS)

    def test_enrich_by_title_ranks_matched_items_and_keeps_the_median_for_misses(self):
        labels = ["USA", "Chad", "Malta", "Ireland", "Atlantis"] + [f"Land {i}" for i in range(5)]
        data = category("country-area", country_items(labels))
        counts = {"United States": 400, "Chad": 200, "Malta": 200, "Republic of Ireland": 300}
        counts.update({f"Land {i}": 100 + i for i in range(5)})
        source = {"name": f"{ef.WIKIDATA_TITLE_SOURCE_PREFIX} (country-area, 10 items, 1 requests)",
                  "url": ef.WIKIDATA_API_URL, "retrievedAt": "2026-12-19T00:00:00Z", "sha256": "2" * 64, "bytes": 9}
        out, unmatched = ef.enrich_category_by_title(data, counts, source)
        fame = {item["label"]: item["famePercentile"] for item in out["items"]}
        self.assertEqual(unmatched, ["Atlantis"])
        self.assertEqual(fame["Atlantis"], 0.5, "unmatched -> category median")
        self.assertEqual(fame["USA"], 1.0)
        self.assertEqual(fame["Ireland"], 0.875)
        self.assertEqual(fame["Chad"], fame["Malta"])                         # ties share their average rank
        self.assertEqual(fame["Chad"], 0.6875)
        self.assertEqual(fame["Land 0"], 0.0)
        ef.check_unchanged(data, out)
        self.assertEqual([s["name"] for s in out["sources"]], ["Synthetic source", source["name"]])
        again, _ = ef.enrich_category_by_title(out, counts, source)          # a re-run replaces its own entry
        self.assertEqual(len(again["sources"]), 2)
        self.assertNotIn("famePercentile", data["items"][0], "the input is not modified")
        # 1 miss of 10 is allowed (10 %), 2 of 10 is not
        del counts["Chad"]
        with self.assertRaises(ef.DataError):
            ef.enrich_category_by_title(data, counts, source)


class TitleCommandLine(unittest.TestCase):
    """main() with country categories without QIDs: title lookups, cache, report, --resume, fail-fast."""

    LABELS = ["USA", "Czechia", "Chad", "Malta", "Ireland", "Georgia", "Peru", "Laos", "Fiji", "Togo", "Atlantis"]

    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="sixup-fame-titles-"))
        self.cats = self.root / "data" / "categories"
        self.cats.mkdir(parents=True)
        self.addCleanup(shutil.rmtree, self.root, True)
        self.write("country-area", category("country-area", country_items(self.LABELS)))
        self.write("alpha-height", category("alpha-height", qid_items(3)))
        self.write("countries-x", category("countries-x", country_items(["Chad", "Malta", "Peru"])))  # not a title category
        titles = ["United States", "Czech Republic", "Chad", "Malta", "Republic of Ireland", "Georgia (country)",
                  "Peru", "Laos", "Fiji", "Togo"]
        self.pages = {t: (f"Q{500 + i}", 300 - 10 * i) for i, t in enumerate(titles)}
        self.counts = {f"Q{100 + i}": 5 + i for i in range(3)}
        patcher = mock.patch.object(ef, "_sleep", lambda seconds: None)
        patcher.start()
        self.addCleanup(patcher.stop)

    def write(self, cid: str, data: dict) -> None:
        (self.cats / f"{cid}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def snapshot(self) -> dict[str, bytes]:
        return {p.name: p.read_bytes() for p in sorted(self.cats.glob("*.json"))}

    def router(self, title_fake):
        """Wikidata by QID or by title; the 4B-3d popularity requests get no data (pageviews 404, no vital
        article), so every item keeps its sitelinks percentile. They are counted in self.popularity."""
        qid_fake = FakeWikidata(self.counts)
        self.popularity: list[str] = []

        def route(request, timeout, source):
            host = urllib.parse.urlsplit(request.full_url).hostname
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query)
            if host in ("wikimedia.org", "en.wikipedia.org"):
                ef.check_host(request.full_url, source)
                self.popularity.append(request.full_url)
                if host == "wikimedia.org":
                    raise http_error(404, body=b'{"title": "Not found."}')
                pages = [{"ns": 1, "title": t, "missing": True} for t in query["titles"][0].split("|")]
                return FakeResponse(json.dumps({"batchcomplete": True, "query": {"pages": pages}}).encode())
            return (title_fake if "titles" in query else qid_fake)(request, timeout, source)
        return route

    def run_main(self, opener, *extra: str) -> int:
        with mock.patch.object(ef, "_open", opener):
            return ef.main(["--root", str(self.root), *extra])

    def test_country_category_is_ranked_by_enwiki_sitelinks(self):
        fake = FakeTitleWikidata(self.pages)
        self.assertEqual(self.run_main(self.router(fake)), 0)
        titled = [q for q in fake.queries if "titles" in q]
        self.assertEqual(len(titled[0]["titles"].split("|")), 11)
        self.assertEqual(titled[0]["titles"].split("|")[:2], ["United States", "Czech Republic"])
        self.assertEqual([q.get("normalize") for q in titled], [None, "yes"], "one retry, for Atlantis")
        area = json.loads((self.cats / "country-area.json").read_text(encoding="utf-8"))
        fame = {item["label"]: item["famePercentile"] for item in area["items"]}
        self.assertEqual(fame["USA"], 1.0)
        self.assertEqual(fame["Togo"], 0.0)
        self.assertEqual(fame["Atlantis"], 0.5)
        self.assertEqual(fame["Ireland"], round(5 / 9, 4))
        source = area["sources"][-4]
        self.assertEqual(source["name"], f"{ef.WIKIDATA_TITLE_SOURCE_PREFIX} (country-area, 11 items, 2 requests)")
        self.assertEqual(source["url"], ef.WIKIDATA_API_URL)
        self.assertEqual(set(source), {"name", "url", "retrievedAt", "sha256", "bytes"})
        other = json.loads((self.cats / "countries-x.json").read_text(encoding="utf-8"))
        self.assertEqual({i["famePercentile"] for i in other["items"]}, {0.5}, "only TITLE_CATEGORIES use titles")
        report = (self.root / "data" / "reports" / "fame-report.md").read_text(encoding="utf-8")
        self.assertIn("Wikidata API sitelinks (enwiki titles)", report)
        self.assertIn("matched 10/11", report)
        self.assertIn("USA → United States", report)
        self.assertIn("Ireland → Republic of Ireland", report)
        self.assertIn("unmatched (median 0.5): Atlantis", report)
        raw = self.root / "data" / "raw" / "fame"
        cache = ef.load_cache(raw / "country-area.json")
        self.assertEqual((cache["mode"], cache["requests"], cache["unmatched"]), ("titles", 2, ["Atlantis"]))
        self.assertEqual(cache["qids"]["United States"], "Q500")
        self.assertEqual(cache["enwiki"]["United States"], "United States")
        # 4B-3d: the matched enwiki titles were asked for pageviews (10 titles) and vital levels (1 batch);
        # 4B-3f: first resolved in one redirects batch (none of them is a redirect here)
        self.assertEqual(sum(1 for url in self.popularity if "wikimedia.org" in url), 10)
        self.assertIn("/user/Republic_of_Ireland/monthly/", " ".join(self.popularity))
        self.assertEqual([s["name"].split(":")[0] for s in area["sources"][-4:]],
                         ["Wikidata API wbgetentities (enwiki titles)", "English Wikipedia API",
                          "Wikimedia Pageviews API", "English Wikipedia API"])
        self.assertTrue(area["sources"][-3]["name"].startswith(ef.REDIRECTS_SOURCE_PREFIX), "4B-3f redirects")

        first = self.snapshot()
        idle = FakeTitleWikidata({})
        self.assertEqual(self.run_main(self.router(idle), "--resume"), 0)
        self.assertEqual(idle.requests, [], "--resume reuses the title cache")
        self.assertEqual(self.popularity, [], "… and the pageviews and vital caches")
        self.assertEqual(self.snapshot(), first)
        self.assertEqual(self.run_main(self.router(FakeTitleWikidata({})), "--offline-raw", str(raw)), 0)
        self.assertEqual(self.snapshot(), first)

    def test_too_many_unmatched_titles_fail_fast_and_write_nothing(self):
        pages = {t: v for t, v in self.pages.items() if t not in ("Peru", "Laos")}
        before = self.snapshot()
        self.assertEqual(self.run_main(self.router(FakeTitleWikidata(pages))), 1)
        self.assertEqual(self.snapshot(), before)
        self.assertFalse((self.root / "data" / "reports" / "fame-report.md").exists())

    def test_qlever_source_keeps_title_categories_neutral(self):
        raw_in = self.root / "raw-in"
        raw_in.mkdir()
        (raw_in / "alpha-height.json").write_bytes(sparql_json({"Q100": 1, "Q101": 2, "Q102": 3}))
        self.assertEqual(ef.main(["--root", str(self.root), "--source", "qlever", "--offline-raw", str(raw_in)]), 0)
        area = json.loads((self.cats / "country-area.json").read_text(encoding="utf-8"))
        self.assertEqual({i["famePercentile"] for i in area["items"]}, {0.5})


class CountryTitlesInPool(unittest.TestCase):
    """The committed country labels (read-only) resolve to distinct titles; only the known aliases apply."""

    EXPECTED_ALIASES = {"USA": "United States", "UK": "United Kingdom", "Czechia": "Czech Republic",
                        "DR Congo": "Democratic Republic of the Congo", "Bahamas": "The Bahamas",
                        "Georgia": "Georgia (country)", "Ireland": "Republic of Ireland"}

    def test_country_labels_resolve_to_distinct_titles(self):
        used = {}
        for cid in sorted(TITLE_CATEGORIES):
            data = json.loads((REPO / "data" / "categories" / f"{cid}.json").read_text(encoding="utf-8"))
            self.assertFalse(any(ef.item_qid(item) for item in data["items"]), cid)
            titles = [ef.item_title(item) for item in data["items"]]
            self.assertEqual(len(set(titles)), len(titles), f"{cid}: two items share a title")
            for item, title in zip(data["items"], titles):
                if title != item["label"]:
                    used[item["label"]] = title
        self.assertEqual(used, self.EXPECTED_ALIASES)


def _real_pool() -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted((REPO / "data" / "categories").glob("*.json"))]


def _pool_enriched() -> bool:
    return all("famePercentile" in item for data in _real_pool() for item in data["items"])


class RealPool(unittest.TestCase):
    """The committed pool (read-only): famePercentile on every item or on none.

    The ranges hold for the 4B-3c sitelinks ranks and for the 4B-3d scores alike (the top item at or near
    1, the bottom item near 0 — a vital article at the bottom can sit at 0.05 … 0.20 —, many distinct
    values); overrides are few.
    """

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
            if data["id"] in TITLE_CATEGORIES and set(fames) == {0.5}:
                continue                    # not looked up by title yet (before the 4B-3c enrichment run)
            # ranked by sitelinks (4B-3c) or by pageviews + vital bonus (4B-3d); every country is a vital
            # article, so a country category's least known item may carry a bonus of up to 0.20
            self.assertLessEqual(min(fames), 0.25, data["id"])
            self.assertGreaterEqual(max(fames), 0.9, data["id"])
            self.assertGreater(len(set(fames)), len(fames) // 5, data["id"])
            if data["id"] not in TITLE_CATEGORIES:
                self.assertTrue(all(ef.item_qid(item) for item in data["items"]), data["id"])


if __name__ == "__main__":
    unittest.main()
