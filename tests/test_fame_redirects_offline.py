"""Offline tests for Phase 4B-3f: enwiki redirects resolved before the pageviews requests (scripts/enrich_fame.py).

The Wikimedia Pageviews API does not follow Wikipedia redirects: a redirect title such as "Taiwan Island" only
gets the views of the redirect page itself. enrich_fame.py therefore resolves every unique enwiki title with
one batched English Wikipedia request per 50 titles (action=query&redirects=1) and reads pageviews and the
Vital Articles level under the target title.

Standard library only, no network: the HTTP layer (`_open`) is replaced by the fakes of
tests/test_fame_popularity_offline.py (Wikidata wbgetentities, Pageviews API, Talk: categories) plus its
FakeRedirects; `_sleep` is a no-op.

Covered:
  * the request (action=query, redirects=1, no prop, <= 50 titles, '|' refused) and the batching;
  * parse_redirects: a redirect, a normalized title, a redirect to a section (#fragment), a chain, a missing
    target, an interwiki title and an API error;
  * main(): the redirect title resolves to its target, pageviews are read for the target only (the redirect
    title is never asked), the score equals the one of the target title, the components file, the sources
    entry, the report line and examples, the redirects cache with --resume and --offline-raw, and older
    caches without a .redirects.json.

Run:  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import importlib.util
import json
import shutil
import tempfile
import unittest
import urllib.parse
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent


def _load(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# The fakes of the 4B-3d tests (loaded under another name, so their tests do not run twice from here).
pop = _load("_sixup_fame_popularity_fakes", HERE / "test_fame_popularity_offline.py")
ef = pop.ef                                    # its enrich_fame module: _open is the no-network guard

UA = pop.UA
REDIRECT_TITLE = "Item C Island"               # Q102's enwiki title in this file: a redirect to "Item C"
ENTITIES = dict(pop.ENTITIES, Q102=(20, REDIRECT_TITLE))
# The redirect page itself has a handful of views (what the API returns for a redirect title): never used.
VIEWS = dict(pop.VIEWS, **{REDIRECT_TITLE: pop.monthly([3] * 12)})


def query_of(request) -> dict[str, str]:
    return {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query).items()}


class RedirectRequests(unittest.TestCase):
    def test_url_is_one_batched_query_with_redirects(self):
        url = ef.redirects_url(["Taiwan Island", "Bali Island", "C++"])
        parts = urllib.parse.urlsplit(url)
        self.assertEqual((parts.scheme, parts.hostname, parts.path), ("https", "en.wikipedia.org", "/w/api.php"))
        query = dict(urllib.parse.parse_qsl(parts.query))
        self.assertEqual(query, {"action": "query", "redirects": "1", "titles": "Taiwan Island|Bali Island|C++",
                                 "format": "json", "formatversion": "2"})
        ef.check_host(url, ef.SOURCE_ENWIKI)
        self.assertEqual(ef.REDIRECT_BATCH, 50)
        ef.redirects_url([f"T{i}" for i in range(50)])
        for bad in ([], [f"T{i}" for i in range(51)], ["A|B"], [" "]):
            with self.assertRaises(ef.DataError):
                ef.redirects_url(bad)

    def test_fetch_batches_fifty_titles_per_request(self):
        titles = [f"Page {i}" for i in range(120)] + ["Page 3"]          # a repeated title is asked once
        fake = pop.FakeRedirects({"Page 7": "Page Seven", "Page 99": ("Page Ninety", "History")})
        pacer = ef.Pacer(0.1)
        with mock.patch.object(ef, "_open", fake):
            targets, responses = ef.fetch_redirect_targets(titles, user_agent=UA, label="t", pacer=pacer)
        self.assertEqual([len(q["titles"].split("|")) for q in fake.queries], [50, 50, 20])
        self.assertEqual((pacer.requests, len(responses)), (3, 3))
        self.assertEqual(len(targets), 120)
        self.assertEqual(targets["Page 7"], {"target": "Page Seven", "fragment": None})
        self.assertEqual(targets["Page 99"], {"target": "Page Ninety", "fragment": "History"})
        self.assertEqual(targets["Page 0"], {"target": "Page 0", "fragment": None})
        self.assertEqual(ef.redirected_titles(targets),
                         [("Page 7", "Page Seven", None), ("Page 99", "Page Ninety", "History")])
        self.assertTrue(all(r.headers.get("User-agent") == UA for r in fake.requests))

    def test_parse_follows_normalized_redirects_chains_and_keeps_missing_targets(self):
        body = {"batchcomplete": True, "query": {
            "normalized": [{"from": "taiwan Island", "to": "Taiwan Island"}],
            "redirects": [{"from": "Taiwan Island", "to": "Taiwan"},
                          {"from": "Bali Island", "to": "Bali"},
                          {"from": "Old name", "to": "Middle name"}, {"from": "Middle name", "to": "New name"},
                          {"from": "Mount X", "to": "Range Y", "tofragment": "Peaks"},
                          {"from": "Broken", "to": "Nowhere"}],
            "interwiki": [{"title": "fr:Paris", "iw": "fr"}],
            "pages": [{"ns": 0, "title": "Taiwan", "pageid": 1}, {"ns": 0, "title": "Bali", "pageid": 2},
                      {"ns": 0, "title": "New name", "pageid": 3}, {"ns": 0, "title": "Range Y", "pageid": 4},
                      {"ns": 0, "title": "Nowhere", "missing": True}, {"ns": 0, "title": "Plain", "pageid": 5},
                      {"ns": 0, "title": "Gone", "missing": ""}]}}                # formatversion 1 style
        requested = ["taiwan Island", "Bali Island", "Old name", "Mount X", "Broken", "fr:Paris", "Plain", "Gone"]
        out = ef.parse_redirects(json.dumps(body).encode(), requested, "t")
        self.assertEqual({t: r["target"] for t, r in out.items()}, {
            "taiwan Island": "Taiwan", "Bali Island": "Bali", "Old name": "New name", "Mount X": "Range Y",
            "Broken": "Broken", "fr:Paris": "fr:Paris", "Plain": "Plain", "Gone": "Gone"})
        self.assertEqual(out["Mount X"]["fragment"], "Peaks")
        self.assertIsNone(out["Bali Island"]["fragment"])
        with self.assertRaises(ef.FetchError):
            ef.parse_redirects(b'{"error": {"code": "toomanyvalues", "info": "x"}}', ["A"], "t")
        with self.assertRaises(ef.FetchError):
            ef.parse_redirects(b"<html>", ["A"], "t")
        with self.assertRaises(ef.FetchError):
            ef.parse_redirects(b'{"batchcomplete": true}', ["A"], "t")


class RedirectedPageviews(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="sixup-fame-redirects-"))
        self.addCleanup(shutil.rmtree, self.root, True)
        self.cats = self.root / "data" / "categories"
        self.cats.mkdir(parents=True)
        (self.cats / "alpha-height.json").write_text(
            json.dumps(pop.category("alpha-height", pop.qid_items(6)), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8")
        (self.root / "data" / "fame_overrides.json").write_text("{}\n", encoding="utf-8")
        self.raw = self.root / "data" / "raw" / "fame"
        patcher = mock.patch.object(ef, "_sleep", lambda seconds: None)
        patcher.start()
        self.addCleanup(patcher.stop)

    def router(self, entities=ENTITIES, redirects=None) -> "pop.Router":
        vital = dict(pop.VITAL)
        vital["Talk:" + REDIRECT_TITLE] = []        # the Talk: page of the redirect is not vital; its target is
        fake = pop.FakeRedirects({REDIRECT_TITLE: "Item C"} if redirects is None else redirects)
        return pop.Router(pop.FakeWikidataTitles(entities), pop.FakePageviews(VIEWS), pop.FakeVital(vital), fake)

    def run_main(self, router, *extra: str) -> int:
        with mock.patch.object(ef, "_open", router):
            return ef.main(["--root", str(self.root), "--as-of", pop.AS_OF, *extra])

    def fame(self) -> dict[str, float]:
        data = json.loads((self.cats / "alpha-height.json").read_text(encoding="utf-8"))
        return {item["id"]: item["famePercentile"] for item in data["items"]}

    def components(self) -> dict[str, dict]:
        document = json.loads((self.raw / "components.json").read_text(encoding="utf-8"))
        return {i["id"]: i for i in document["categories"][0]["items"]}

    def test_redirect_title_resolves_and_pageviews_come_from_the_target(self):
        router = self.router()
        self.assertEqual(self.run_main(router), 0)
        # one redirects request for the 5 unique enwiki titles, before any pageviews request
        self.assertEqual(len(router.redirects.queries), 1)
        self.assertEqual(sorted(router.redirects.queries[0]["titles"].split("|")),
                         ["Item A", "Item B", REDIRECT_TITLE, "Item D", "Item E"])
        pv = router.by_host["wikimedia.org"]
        self.assertEqual(sorted(pv.titles), ["Item A", "Item B", "Item C", "Item D", "Item E"],
                         "pageviews are asked for the target, never for the redirect title")
        self.assertNotIn(REDIRECT_TITLE, pv.titles)
        vital_titles = "|".join(q["titles"] for q in router.by_host["en.wikipedia.org"].queries)
        self.assertIn("Talk:Item C", vital_titles)
        self.assertNotIn("Talk:" + REDIRECT_TITLE, vital_titles)
        # the same score as when the enwiki title is the target itself (pop's full run): Q102 pct 50 + level 4 (+10)
        item = self.components()["Q102"]
        self.assertEqual((item["enwikiTitle"], item["pageviewsTitle"]), (REDIRECT_TITLE, "Item C"))
        self.assertEqual(item["pageviewsMedian"], 5000.0, "median of the target's 4000 / 6000 months, not 3")
        self.assertEqual((item["pageviewsPercentile"], item["vitalLevel"], item["score100"]), (50.0, 4, 60.0))
        self.assertEqual(self.fame()["Q102"], 0.6)
        self.assertEqual(self.components()["Q100"]["pageviewsTitle"], "Item A", "not a redirect: unchanged")

        # without the resolution (an older cache set) the redirect title's 3 views would rank last
        before = self.fame()
        self.assertEqual(self.run_main(self.router(redirects={})), 0)
        self.assertEqual(self.components()["Q102"]["pageviewsMedian"], 3.0)
        self.assertLess(self.fame()["Q102"], before["Q102"])

    def test_sources_report_cache_resume_and_offline(self):
        self.assertEqual(self.run_main(self.router()), 0)
        alpha = json.loads((self.cats / "alpha-height.json").read_text(encoding="utf-8"))
        names = [s["name"] for s in alpha["sources"]]
        self.assertEqual(names[2], f"{ef.REDIRECTS_SOURCE_PREFIX} (alpha-height, 5 titles, 1 redirected, 1 requests)")
        self.assertEqual(alpha["sources"][2]["url"], "https://en.wikipedia.org/w/api.php")
        self.assertEqual(names[3], f"{ef.PAGEVIEWS_SOURCE_PREFIX} (alpha-height, 5 titles, 2025-12..2026-11, 4 with data)")
        report = (self.root / "data" / "reports" / "fame-report.md").read_text(encoding="utf-8")
        self.assertIn("- Redirects resolved (Phase 4B-3f): 1 item(s) in 1 categories (1 unique enwiki titles, "
                      "0 to a section) were read under their target title — e.g. Item C Island → Item C.", report)
        self.assertIn("## Redirected enwiki titles (Phase 4B-3f: pageviews of the target)", report)
        self.assertIn("- **alpha-height** — 1: Item C Island → Item C", report)
        cache = ef.load_redirects_cache(self.raw / "alpha-height.redirects.json")
        self.assertEqual(cache["targets"][REDIRECT_TITLE], {"target": "Item C", "fragment": None})
        self.assertEqual(cache["requests"], 1)

        first = {p.name: p.read_bytes() for p in self.cats.glob("*.json")}
        idle = self.router(redirects={})
        self.assertEqual(self.run_main(idle, "--resume"), 0)
        self.assertEqual(idle.count(), 0, "--resume reuses the redirects cache too")
        self.assertEqual({p.name: p.read_bytes() for p in self.cats.glob("*.json")}, first)
        offline = self.root / "offline"
        shutil.copytree(self.raw, offline)
        idle = self.router(redirects={})
        self.assertEqual(self.run_main(idle, "--offline-raw", str(offline)), 0)
        self.assertEqual(idle.count(), 0)
        self.assertEqual({p.name: p.read_bytes() for p in self.cats.glob("*.json")}, first)

        # caches of a run before 4B-3f (no .redirects.json): titles unresolved, the redirect title's views missing
        (offline / "alpha-height.redirects.json").unlink()
        self.assertEqual(self.run_main(self.router(redirects={}), "--offline-raw", str(offline)), 1,
                         "the old pageviews cache has no record for the unresolved redirect title")

    def test_redirect_to_a_section_is_listed_as_such(self):
        router = self.router(redirects={REDIRECT_TITLE: ("Item C", "Geography")})
        self.assertEqual(self.run_main(router), 0)
        self.assertEqual(self.components()["Q102"]["pageviewsTitle"], "Item C")
        report = (self.root / "data" / "reports" / "fame-report.md").read_text(encoding="utf-8")
        self.assertIn("(1 unique enwiki titles, 1 to a section)", report)
        self.assertIn("Item C Island → Item C#Geography", report)

    def test_failing_redirect_request_writes_nothing(self):
        before = (self.cats / "alpha-height.json").read_bytes()
        router = self.router()
        failing = pop.FakeRedirects()

        def broken(request, timeout, source):
            failing.requests.append(request)
            raise pop.http_error(500)
        router.redirects = broken
        router.redirects.requests = failing.requests
        self.assertEqual(self.run_main(router), 1)
        self.assertEqual(len(failing.requests), ef.HTTP_MAX_ATTEMPTS)
        self.assertEqual(router.by_host["wikimedia.org"].requests, [], "no pageviews before the redirects")
        self.assertEqual((self.cats / "alpha-height.json").read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
