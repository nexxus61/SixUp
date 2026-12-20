"""Offline tests for Phase 4B-3d: the popularity layer of scripts/enrich_fame.py and scripts/audit_fame.py.

Standard library only, no network: the HTTP layer (`_open`) is replaced by fakes of the three APIs
(Wikidata wbgetentities with enwiki sitelinks, the Wikimedia Pageviews API, the English Wikipedia
action=query API for the Talk: page categories); `_sleep` is recorded.

Covered:
  * the 12-month window, the pageviews URL, the median of the monthly `user` views, months outside the
    window ignored, 404 -> no data, 429 / 5xx retries, concurrent requests, the thread-safe pacer;
  * Vital Articles: the request, level 1-5 categories (also `… in <topic>`), the +20 / +10 / +5 bonus,
    normalized titles and redirects, `continue` rounds, the best level winning;
  * the score: in-category pageviews percentile (ties share their average rank), the sitelinks fallback
    for items without an enwiki title or with a 404, min(100, percentile + bonus), round(score / 100, 4);
  * data/fame_overrides.json: validation, "category_id:item_id" before the QID, applied last, unused keys;
  * main(): sources entries, components.json, report, --resume, --offline-raw, --sitelinks-only,
    fail-fast (invalid overrides, failing pageviews, the "no vital article at all" guard);
  * scripts/audit_fame.py: the >= 0.35 deviation, top / bottom 3, the report and the job summary.

Run:  python -m unittest discover -s tests -v
"""

from __future__ import annotations

import datetime as dt
import email.message
import importlib.util
import io
import json
import shutil
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parent.parent


def load(name: str):
    spec = importlib.util.spec_from_file_location(name, REPO / "scripts" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ef = load("enrich_fame")
af = load("audit_fame")


def _no_network(request, timeout, source):                      # safety net: no test reaches the network
    raise AssertionError(f"unexpected network call: {request.full_url}")


ef._open = _no_network
ef._sleep = lambda seconds: None

AS_OF = "2026-12-20"
WINDOW = ef.pageviews_window(dt.date(2026, 12, 20))
UA = "SixUpDataPipeline/1.0 (https://github.com/nexxus61/SixUp)"


# ---------------------------------------------------------------------------- fakes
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
    return urllib.error.HTTPError("https://example.invalid/", code, "error", message, io.BytesIO(body))


def monthly(values: list[int], months: list[str] = WINDOW["months"]) -> dict[str, int]:
    return dict(zip(months, values))


class FakePageviews:
    """Serves the per-article monthly endpoint from {title: {YYYYMM: views}}; a title not listed is a 404.

    Every response also carries one month outside the window (it must be ignored). `failures` maps a title
    to the exceptions its first requests raise, in order.
    """

    def __init__(self, views: dict[str, dict[str, int]], failures: dict[str, list[Exception]] | None = None):
        self.views = views
        self.failures = {k: list(v) for k, v in (failures or {}).items()}
        self.titles: list[str] = []
        self.requests = []
        self.windows: set[tuple[str, str]] = set()
        self.lock = threading.Lock()

    def __call__(self, request, timeout, source):
        ef.check_host(request.full_url, source)
        path = urllib.parse.urlsplit(request.full_url).path
        prefix = urllib.parse.urlsplit(ef.PAGEVIEWS_API_URL).path + "/"
        assert path.startswith(prefix), path
        encoded, granularity, start, end = path[len(prefix):].split("/")
        assert granularity == "monthly" and len(start) == len(end) == 10, path
        self.windows.add((start, end))
        title = urllib.parse.unquote(encoded).replace("_", " ")
        with self.lock:
            self.requests.append(request)
            self.titles.append(title)
            queue = self.failures.get(title)
            failure = queue.pop(0) if queue else None
        if failure is not None:
            raise failure
        if title not in self.views:
            raise http_error(404, body=json.dumps({"title": "Not found.", "detail": "no data"}).encode())
        items = [{"project": "en.wikipedia", "article": encoded, "granularity": "monthly",
                  "timestamp": f"{month}0100", "access": "all-access", "agent": "user", "views": n}
                 for month, n in self.views[title].items()]
        items.append({"timestamp": "2024010100", "views": 10 ** 9, "agent": "user"})   # outside the window
        return FakeResponse(json.dumps({"items": items}).encode("utf-8"))


class FakeVital:
    """Serves action=query&prop=categories for Talk: pages from {talk title: [category titles]}.

    At most `chunk` (page, category) pairs per response, then a `continue` block (clcontinue = offset).
    `normalize` / `redirects` map a requested title to the page it resolves to.
    """

    def __init__(self, categories: dict[str, list[str]], chunk: int = 500, normalize: dict | None = None,
                 redirects: dict | None = None):
        self.categories, self.chunk = categories, chunk
        self.normalize, self.redirects = normalize or {}, redirects or {}
        self.queries: list[dict[str, str]] = []
        self.requests = []

    def __call__(self, request, timeout, source):
        ef.check_host(request.full_url, source)
        self.requests.append(request)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query).items()}
        self.queries.append(query)
        assert (query["action"], query["prop"], query["cllimit"]) == ("query", "categories", "max"), query
        requested = query["titles"].split("|")
        normalized = [{"from": t, "to": self.normalize[t]} for t in requested if t in self.normalize]
        pages_titles = [self.normalize.get(t, t) for t in requested]
        redirected = [{"from": t, "to": self.redirects[t]} for t in pages_titles if t in self.redirects]
        pages_titles = [self.redirects.get(t, t) for t in pages_titles]
        pairs = [(t, c) for t in pages_titles for c in self.categories.get(t, [])]
        offset = int(query.get("clcontinue", 0))
        window = pairs[offset:offset + self.chunk]
        pages = []
        for t in pages_titles:
            page = {"ns": 1, "title": t}
            if t not in self.categories:
                page["missing"] = True
            cats = [{"ns": 14, "title": c} for pt, c in window if pt == t]
            if cats:
                page["categories"] = cats
            pages.append(page)
        body: dict = {"batchcomplete": offset + self.chunk >= len(pairs),
                      "query": {"normalized": normalized, "redirects": redirected, "pages": pages}}
        if offset + self.chunk < len(pairs):
            body["continue"] = {"clcontinue": str(offset + self.chunk), "continue": "||"}
        return FakeResponse(json.dumps(body).encode("utf-8"))


def wd_entity(qid: str, n: int, title: str | None) -> dict:
    links = {f"x{k}wiki": {"site": f"x{k}wiki", "title": f"T{k}", "badges": []} for k in range(n)}
    if title:
        links.pop("x0wiki", None)
        links["enwiki"] = {"site": "enwiki", "title": title, "badges": []}
    return {"type": "item", "id": qid, "sitelinks": links}


class FakeWikidataTitles:
    """wbgetentities by QID from {QID: (sitelinks, enwiki title or None)}."""

    def __init__(self, entities: dict[str, tuple[int, str | None]]):
        self.entities = entities
        self.requests = []

    def __call__(self, request, timeout, source):
        ef.check_host(request.full_url, source)
        self.requests.append(request)
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query)
        ids = query["ids"][0].split("|")
        body = {"entities": {q: wd_entity(q, *self.entities[q]) for q in ids}, "success": 1}
        return FakeResponse(json.dumps(body).encode("utf-8"))


class FakeRedirects:
    """Serves action=query&redirects=1 (Phase 4B-3f) from {title: target} or {title: (target, fragment)}.

    `normalize` maps a requested title to its normalized form first; a page in `missing` does not exist.
    Every other title is an existing article that is not a redirect.
    """

    def __init__(self, redirects: dict | None = None, normalize: dict | None = None, missing=()):
        self.redirects = {k: (v if isinstance(v, tuple) else (v, None)) for k, v in (redirects or {}).items()}
        self.normalize, self.missing = normalize or {}, set(missing)
        self.queries: list[dict[str, str]] = []
        self.requests = []

    def __call__(self, request, timeout, source):
        ef.check_host(request.full_url, source)
        self.requests.append(request)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query).items()}
        self.queries.append(query)
        assert (query["action"], query["redirects"], query["format"]) == ("query", "1", "json"), query
        assert "prop" not in query, query
        requested = query["titles"].split("|")
        assert 1 <= len(requested) <= 50, len(requested)
        normalized = [{"from": t, "to": self.normalize[t]} for t in requested if t in self.normalize]
        titles = [self.normalize.get(t, t) for t in requested]
        redirected = []
        for t in titles:
            if t in self.redirects:
                entry = {"from": t, "to": self.redirects[t][0]}
                if self.redirects[t][1]:
                    entry["tofragment"] = self.redirects[t][1]
                redirected.append(entry)
        pages = []
        for t in dict.fromkeys(self.redirects.get(t, (t, None))[0] for t in titles):
            page = {"ns": 0, "title": t}
            if t in self.missing:
                page["missing"] = True
            else:
                page["pageid"] = 1000 + len(pages)
            pages.append(page)
        body = {"batchcomplete": True, "query": {"normalized": normalized, "redirects": redirected, "pages": pages}}
        return FakeResponse(json.dumps(body).encode("utf-8"))


class Router:
    """Sends each request to the fake of its host; en.wikipedia.org: Talk: categories (prop=categories) to the
    vital fake, redirect resolution (4B-3f) to the redirects fake (by default: no title is a redirect)."""

    def __init__(self, wikidata, pageviews, vital, redirects=None):
        self.by_host = {"www.wikidata.org": wikidata, "wikimedia.org": pageviews, "en.wikipedia.org": vital}
        self.redirects = redirects if redirects is not None else FakeRedirects()

    def __call__(self, request, timeout, source):
        parts = urllib.parse.urlsplit(request.full_url)
        if parts.hostname == "en.wikipedia.org" and "prop" not in urllib.parse.parse_qs(parts.query):
            return self.redirects(request, timeout, source)
        return self.by_host[parts.hostname](request, timeout, source)

    def count(self) -> int:
        return sum(len(fake.requests) for fake in self.by_host.values()) + len(self.redirects.requests)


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


# ---------------------------------------------------------------------------- pageviews
class Pageviews(unittest.TestCase):
    def setUp(self):
        self.sleeps: list[float] = []
        patcher = mock.patch.object(ef, "_sleep", self.sleeps.append)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_window_is_the_last_twelve_complete_months(self):
        self.assertEqual(WINDOW["months"][0], "202512")
        self.assertEqual(WINDOW["months"][-1], "202611")
        self.assertEqual(len(WINDOW["months"]), 12)
        self.assertEqual((WINDOW["start"], WINDOW["end"]), ("2025120100", "2026113000"))
        january = ef.pageviews_window(dt.date(2026, 1, 1))
        self.assertEqual((january["months"][0], january["months"][-1], january["end"]), ("202501", "202512", "2025123100"))
        leap = ef.pageviews_window(dt.date(2024, 3, 31))
        self.assertEqual((leap["start"], leap["end"]), ("2023030100", "2024022900"))
        self.assertEqual(len(set(leap["months"])), 12)

    def test_url_is_the_per_article_monthly_user_endpoint(self):
        url = ef.pageviews_url("Game of Thrones", WINDOW)
        self.assertEqual(url, "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/"
                              "all-access/user/Game_of_Thrones/monthly/2025120100/2026113000")
        self.assertIn("/AC%2FDC/", ef.pageviews_url("AC/DC", WINDOW), "a slash in a title is encoded")
        self.assertIn("/C%C3%B4te_d%27Ivoire/", ef.pageviews_url("Côte d'Ivoire", WINDOW))
        self.assertIn("/Go%2C_Dog._Go%21/", ef.pageviews_url("Go, Dog. Go!", WINDOW))
        ef.check_host(url, ef.SOURCE_PAGEVIEWS)
        for other in ("https://www.wikidata.org/w/api.php", "https://en.wikipedia.org/w/api.php"):
            with self.assertRaises(ef.FetchError):
                ef.check_host(other, ef.SOURCE_PAGEVIEWS)
        with self.assertRaises(ef.FetchError):
            ef.check_host(url, ef.SOURCE_WIKIDATA)

    def test_median_of_the_window_months(self):
        values = [50, 10, 40, 20, 30, 1000, 60, 70, 80, 90, 100, 5]
        data = json.dumps({"items": [{"timestamp": f"{m}0100", "views": v} for m, v in monthly(values).items()]
                          + [{"timestamp": "2025110100", "views": 10 ** 9}]}).encode()
        views = ef.parse_pageviews(data, WINDOW, "t")
        self.assertEqual(len(views), 12, "the month before the window is ignored")
        self.assertEqual(ef.median_views(views), 55.0)               # even count: mean of 50 and 60
        self.assertEqual(ef.median_views({"202601": 7, "202602": 3, "202603": 900}), 7.0)
        self.assertIsNone(ef.median_views({}))
        with self.assertRaises(ef.FetchError):
            ef.parse_pageviews(b"<html>busy</html>", WINDOW, "t")
        with self.assertRaises(ef.FetchError):
            ef.parse_pageviews(json.dumps({"detail": "x"}).encode(), WINDOW, "t")

    def test_concurrent_fetch_with_404_and_retries(self):
        views = {f"Page {i}": monthly([i + 1] * 12) for i in range(30)}
        fake = FakePageviews(views, failures={"Page 3": [http_error(429, {"Retry-After": "2"})],
                                              "Page 7": [http_error(503)]})
        titles = list(views) + ["Missing page"]
        with mock.patch.object(ef, "_open", fake):
            records = ef.fetch_pageviews(titles + ["Page 1"], WINDOW, user_agent=UA, label="t",
                                         pacer=ef.RatePacer(0), workers=4)
        self.assertEqual(list(records), titles, "one record per unique title, in title order")
        self.assertEqual(records["Missing page"]["status"], 404)
        self.assertEqual(records["Missing page"]["views"], {})
        self.assertEqual(ef.median_views(records["Page 9"]["views"]), 10.0)
        self.assertEqual(sorted(set(fake.titles)), sorted(titles))
        self.assertEqual(len(fake.titles), len(titles) + 2, "two retried requests")
        self.assertIn(2 + ef.RETRY_AFTER_MARGIN_S, self.sleeps)
        self.assertIn(2.0, self.sleeps)
        for request in fake.requests:
            self.assertEqual(request.get_header("User-agent"), UA)
        fake = FakePageviews(views, failures={"Page 2": [http_error(503)] * 5})
        with mock.patch.object(ef, "_open", fake), self.assertRaises(ef.FetchError):
            ef.fetch_pageviews(list(views), WINDOW, user_agent=UA, label="t", pacer=ef.RatePacer(0), workers=3)
        fake = FakePageviews(views, failures={"Page 2": [http_error(400)]})
        with mock.patch.object(ef, "_open", fake), self.assertRaises(ef.FetchError):
            ef.fetch_pageviews(["Page 2"], WINDOW, user_agent=UA, label="t", pacer=ef.RatePacer(0), workers=1)

    def test_rate_pacer_spaces_request_starts(self):
        pacer = ef.RatePacer(0.05, clock=lambda: 100.0)
        for _ in range(3):
            pacer.wait()
        self.assertEqual([round(x, 9) for x in self.sleeps], [0.05, 0.1])
        self.assertEqual(pacer.requests, 3)
        self.assertLessEqual(1 / ef.PAGEVIEWS_INTERVAL_S, 20, "at most 20 requests per second")
        self.assertGreaterEqual(ef.PAGEVIEWS_WORKERS, 2)


# ---------------------------------------------------------------------------- vital articles
class VitalArticles(unittest.TestCase):
    def test_levels_and_bonus(self):
        cases = {"Category:Wikipedia level-1 vital articles": 1, "Category:Wikipedia level-3 vital articles": 3,
                 "Category:Wikipedia level-4 vital articles in Geography": 4,
                 "Category:Wikipedia level-5 vital articles": 5, "Category:Wikipedia vital articles": None,
                 "Category:Wikipedia level-6 vital articles": None, "Category:B-Class film articles": None}
        for title, level in cases.items():
            self.assertEqual(ef.vital_level_of(title), level, title)
        self.assertEqual([ef.vital_bonus(level) for level in (1, 2, 3, 4, 5, 0, None)], [20, 20, 20, 10, 5, 0, 0])

    def test_request_url(self):
        url = ef.vital_url(["Talk:Chad", "Talk:Game of Thrones"], {"clcontinue": "12|B", "continue": "||"})
        parts = urllib.parse.urlsplit(url)
        self.assertEqual(f"{parts.scheme}://{parts.netloc}{parts.path}", "https://en.wikipedia.org/w/api.php")
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parts.query).items()}
        self.assertEqual(query, {"action": "query", "prop": "categories", "titles": "Talk:Chad|Talk:Game of Thrones",
                                 "cllimit": "max", "redirects": "1", "format": "json", "formatversion": "2",
                                 "clcontinue": "12|B", "continue": "||"})
        ef.check_host(url, ef.SOURCE_ENWIKI)
        ef.vital_url([f"Talk:T{i}" for i in range(50)])
        for bad in ([], [f"Talk:T{i}" for i in range(51)], ["Talk:A|B"]):
            with self.assertRaises(ef.DataError):
                ef.vital_url(bad)

    def test_fetch_follows_continue_normalized_and_redirects(self):
        lv = lambda n, topic="": f"Category:Wikipedia level-{n} vital articles" + (f" in {topic}" if topic else "")
        titles = [f"Topic {i}" for i in range(60)] + ["Old name", "lower case"]
        cats = {f"Talk:Topic {i}": ["Category:Start-Class articles", lv(4 if i % 2 else 5)] for i in range(60)}
        cats["Talk:Topic 0"] = [lv(3, "People"), lv(5)]                 # the best level wins
        cats["Talk:New name"] = [lv(2)]
        cats["Talk:Lower case"] = ["Category:Stub-Class articles"]
        fake = FakeVital(cats, chunk=40, redirects={"Talk:Old name": "Talk:New name"},
                         normalize={"Talk:Lower case": "Talk:Lower case"})
        titles.append("No talk page")
        sleeps = []
        with mock.patch.object(ef, "_open", fake), mock.patch.object(ef, "_sleep", sleeps.append):
            levels, responses = ef.fetch_vital_levels(titles, user_agent=UA, label="t", pacer=ef.Pacer(0.1))
        self.assertEqual(levels["Topic 0"], 3)
        self.assertEqual(levels["Topic 1"], 4)
        self.assertEqual(levels["Topic 2"], 5)
        self.assertEqual(levels["Old name"], 2, "followed through the redirect")
        self.assertEqual(levels["lower case"], 0)
        self.assertEqual(levels["No talk page"], 0)
        self.assertEqual(len(levels), len(titles))
        batches = [q["titles"].split("|") for q in fake.queries if "clcontinue" not in q]
        self.assertEqual([len(b) for b in batches], [50, 13])
        self.assertTrue(all(t.startswith("Talk:") for b in batches for t in b))
        self.assertGreater(len(fake.queries), 2, "continue rounds were followed")
        self.assertEqual(len(responses), len(fake.queries))
        self.assertEqual(sleeps, [0.1] * (len(fake.queries) - 1))
        with self.assertRaises(ef.FetchError):
            ef.parse_vital(json.dumps({"error": {"code": "x", "info": "y"}}).encode(), ["Talk:A"], "t")
        with self.assertRaises(ef.FetchError):
            ef.parse_vital(b"busy", ["Talk:A"], "t")


# ---------------------------------------------------------------------------- score and overrides
class Score(unittest.TestCase):
    def test_pageviews_percentile_plus_bonus_with_sitelinks_fallback(self):
        sitelinks_pct = [0.0, 0.8, 0.2, 0.6, 0.4, 1.0]
        medians = [9000.0, None, 5000.0, 100.0, 5000.0, None]
        levels = [2, 0, 4, 5, 0, 0]
        scores = ef.popularity_scores(sitelinks_pct, medians, levels)
        self.assertEqual([s["pageviewsPercentile"] for s in scores], [100.0, None, 50.0, 0.0, 50.0, None])
        self.assertEqual([s["vitalBonus"] for s in scores], [20, 0, 10, 5, 0, 0])
        self.assertEqual([s["score100"] for s in scores], [100.0, 80.0, 60.0, 5.0, 50.0, 100.0])
        self.assertEqual([ef.fame_from_score(s["score100"]) for s in scores], [1.0, 0.8, 0.6, 0.05, 0.5, 1.0])
        self.assertEqual(ef.fame_from_score(33.33333), 0.3333)
        only = ef.popularity_scores([0.25], [12.0], [3])
        self.assertEqual(only[0]["score100"], 70.0, "a single item with views sits at the median")
        with self.assertRaises(ef.DataError):
            ef.popularity_scores([0.1], [], [])

    def test_overrides_file_validation(self):
        folder = Path(tempfile.mkdtemp(prefix="sixup-ovr-"))
        self.addCleanup(shutil.rmtree, folder, True)
        path = folder / "fame_overrides.json"
        self.assertEqual(ef.load_overrides(path), {}, "a missing file is no override")
        path.write_text(json.dumps({"_comment": "why", "Q23572": 95, "country-area:USA": 80.5,
                                    "movies-year:Q42": 0}), encoding="utf-8")
        self.assertEqual(ef.load_overrides(path), {"Q23572": 95.0, "country-area:USA": 80.5, "movies-year:Q42": 0.0})
        for bad in ([], {"Q1": 101}, {"Q1": -1}, {"Q1": True}, {"Q1": "50"}, {"q1": 5}, {"USA": 5},
                    {"Country-Area:USA": 5}, {"country-area:": 5}, {"Q1": None}):
            path.write_text(json.dumps(bad), encoding="utf-8")
            with self.assertRaises(ef.DataError, msg=str(bad)):
                ef.load_overrides(path)
        path.write_text("{oops", encoding="utf-8")
        with self.assertRaises(ef.DataError):
            ef.load_overrides(path)

    def test_category_item_key_wins_over_the_qid(self):
        overrides = {"Q100": 70.0, "alpha:Q100": 30.0, "Q777": 90.0, "country-area:USA": 60.0}
        self.assertEqual(ef.override_for(overrides, "alpha", {"id": "Q100"}), ("alpha:Q100", 30.0))
        self.assertEqual(ef.override_for(overrides, "beta", {"id": "Q100"}), ("Q100", 70.0))
        self.assertEqual(ef.override_for(overrides, "gamma", {"id": "ISL", "sourceRef": "Wikidata Q777 P2046"}),
                         ("Q777", 90.0), "the QID of the sourceRef")
        self.assertEqual(ef.override_for(overrides, "country-area", {"id": "USA", "sourceRef": "REST"}),
                         ("country-area:USA", 60.0))
        self.assertIsNone(ef.override_for(overrides, "country-gdp", {"id": "USA", "sourceRef": "World Bank"}))

    def test_committed_overrides_file_is_valid(self):
        path = REPO / "data" / "fame_overrides.json"
        self.assertTrue(path.is_file())
        self.assertIsInstance(json.loads(path.read_text(encoding="utf-8")), dict)
        ef.load_overrides(path)


# ---------------------------------------------------------------------------- main()
ENTITIES = {"Q100": (10, "Item A"), "Q101": (50, "Item B"), "Q102": (20, "Item C"), "Q103": (40, "Item D"),
            "Q104": (30, "Item E"), "Q105": (60, None)}
VIEWS = {"Item A": monthly([9000] * 12), "Item C": monthly([4000, 6000] * 6), "Item D": monthly([100] * 11),
         "Item E": monthly([5000] * 12)}                      # Item B: 404 (falls back to its sitelinks rank)
LV = "Category:Wikipedia level-{} vital articles"
VITAL = {"Talk:Item A": [LV.format(2)], "Talk:Item B": ["Category:C-Class articles"],
         "Talk:Item C": [LV.format(4) + " in Geography"], "Talk:Item D": [LV.format(5)], "Talk:Item E": []}


class PopularityCommandLine(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(prefix="sixup-fame-pop-"))
        self.addCleanup(shutil.rmtree, self.root, True)
        self.cats = self.root / "data" / "categories"
        self.cats.mkdir(parents=True)
        self.write("alpha-height", category("alpha-height", qid_items(6)))
        neutral = [{"id": c, "label": c, "sub": "x", "value": v, "display": str(v), "sourceRef": f"World Bank {c}"}
                   for c, v in (("AAA", 1), ("BBB", 5), ("CCC", 9))]
        self.write("countries-x", category("countries-x", neutral))
        self.overrides = self.root / "data" / "fame_overrides.json"
        self.overrides.write_text(json.dumps({"_comment": "test", "Q102": 90, "Q104": 70, "alpha-height:Q104": 30,
                                              "Q999": 50, "countries-x:BBB": 100}), encoding="utf-8")
        patcher = mock.patch.object(ef, "_sleep", lambda seconds: None)
        patcher.start()
        self.addCleanup(patcher.stop)

    def write(self, cid: str, data: dict) -> None:
        (self.cats / f"{cid}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def snapshot(self) -> dict[str, bytes]:
        return {p.name: p.read_bytes() for p in sorted(self.cats.glob("*.json"))}

    def router(self, views=VIEWS, vital=VITAL, **pageview_kwargs) -> Router:
        return Router(FakeWikidataTitles(ENTITIES), FakePageviews(views, **pageview_kwargs), FakeVital(vital))

    def run_main(self, router, *extra: str) -> int:
        with mock.patch.object(ef, "_open", router):
            return ef.main(["--root", str(self.root), "--as-of", AS_OF, *extra])

    def fame(self, cid: str = "alpha-height") -> dict[str, float]:
        data = json.loads((self.cats / f"{cid}.json").read_text(encoding="utf-8"))
        return {item["id"]: item["famePercentile"] for item in data["items"]}

    def test_full_run_scores_overrides_sources_components_and_report(self):
        router = self.router()
        self.assertEqual(self.run_main(router), 0)
        # sitelinks pct: Q100 0, Q101 .8, Q102 .2, Q103 .6, Q104 .4, Q105 1 — pageviews pct among A, C, D, E:
        # D 0, C 50, E 50, A 100; bonus A +20, C +10, D +5; B (404) and Q105 (no enwiki) keep their sitelinks rank;
        # overrides: Q102 -> 90 (QID), Q104 -> 30 (category:item beats its QID 70)
        self.assertEqual(self.fame(), {"Q100": 1.0, "Q101": 0.8, "Q102": 0.9, "Q103": 0.05, "Q104": 0.3, "Q105": 1.0})
        self.assertEqual(self.fame("countries-x"), {"AAA": 0.5, "BBB": 1.0, "CCC": 0.5}, "overrides reach neutral items")
        alpha = json.loads((self.cats / "alpha-height.json").read_text(encoding="utf-8"))
        names = [s["name"] for s in alpha["sources"]]
        self.assertEqual(len(names), 5)
        self.assertTrue(names[1].startswith(ef.WIKIDATA_SOURCE_PREFIX))
        self.assertEqual(names[2], f"{ef.REDIRECTS_SOURCE_PREFIX} (alpha-height, 5 titles, 0 redirected, 1 requests)")
        self.assertEqual(names[3], f"{ef.PAGEVIEWS_SOURCE_PREFIX} (alpha-height, 5 titles, 2025-12..2026-11, 4 with data)")
        self.assertEqual(names[4], f"{ef.VITAL_SOURCE_PREFIX} (alpha-height, 5 titles, 1 requests)")
        for entry in alpha["sources"]:
            self.assertEqual(set(entry), {"name", "url", "retrievedAt", "sha256", "bytes"})
            self.assertEqual(len(entry["sha256"]), 64)
        self.assertEqual(alpha["sources"][2]["url"], "https://en.wikipedia.org/w/api.php")
        self.assertEqual(alpha["sources"][3]["url"], ef.PAGEVIEWS_API_URL)
        self.assertEqual(alpha["sources"][4]["url"], "https://en.wikipedia.org/w/api.php")
        pv_fake = router.by_host["wikimedia.org"]
        self.assertEqual(sorted(pv_fake.titles), ["Item A", "Item B", "Item C", "Item D", "Item E"])
        components = json.loads((self.root / "data" / "raw" / "fame" / "components.json").read_text(encoding="utf-8"))
        self.assertEqual((components["format"], components["mode"]), ("sixup-fame-components/1", "pageviews+vital"))
        self.assertEqual(components["window"]["months"], WINDOW["months"])
        items = {i["id"]: i for i in components["categories"][0]["items"]}
        self.assertEqual(items["Q100"]["enwikiTitle"], "Item A")
        self.assertEqual(items["Q100"]["pageviewsMedian"], 9000.0)
        self.assertEqual(items["Q102"]["pageviewsMedian"], 5000.0)
        self.assertEqual(items["Q103"]["pageviewsMedian"], 100.0, "11 months of data: their median")
        self.assertIsNone(items["Q101"]["pageviewsMedian"])
        self.assertIsNone(items["Q101"]["pageviewsPercentile"])
        self.assertEqual(items["Q101"]["sitelinksPercentile"], 0.8)
        self.assertIsNone(items["Q105"]["enwikiTitle"])
        self.assertEqual((items["Q100"]["vitalLevel"], items["Q100"]["vitalBonus"], items["Q100"]["score100"]), (2, 20, 100.0))
        self.assertEqual(items["Q102"]["override"], {"key": "Q102", "value": 90.0})
        self.assertEqual(items["Q104"]["override"], {"key": "alpha-height:Q104", "value": 30.0})
        self.assertEqual(items["Q104"]["score100"], 50.0, "the formula result is kept next to the override")
        report = (self.root / "data" / "reports" / "fame-report.md").read_text(encoding="utf-8")
        self.assertIn("## Popularity layer (Phase 4B-3d)", report)
        self.assertIn("| alpha-height | 6 | 5 | 4 | 2 | 1 / 1 / 1 | 2 |", report)
        self.assertIn("took precedence): Q104, Q999.", report, "Q104 is shadowed by alpha-height:Q104")

        # --resume reuses every cache (no request at all) and gives byte-identical files
        first = self.snapshot()
        idle = self.router(views={}, vital={})
        self.assertEqual(self.run_main(idle, "--resume"), 0)
        self.assertEqual(idle.count(), 0)
        self.assertEqual(self.snapshot(), first)
        # --offline-raw reads the same caches
        raw = self.root / "data" / "raw" / "fame"
        idle = self.router(views={}, vital={})
        self.assertEqual(self.run_main(idle, "--offline-raw", str(raw)), 0)
        self.assertEqual(idle.count(), 0)
        self.assertEqual(self.snapshot(), first)

    def test_resume_fetches_only_the_missing_pageviews(self):
        self.assertEqual(self.run_main(self.router()), 0)
        raw = self.root / "data" / "raw" / "fame"
        cache = json.loads((raw / "alpha-height.pageviews.json").read_text(encoding="utf-8"))
        del cache["titles"]["Item C"]
        (raw / "alpha-height.pageviews.json").write_text(json.dumps(cache), encoding="utf-8")
        first = self.snapshot()
        router = self.router()
        self.assertEqual(self.run_main(router, "--resume"), 0)
        self.assertEqual(router.by_host["wikimedia.org"].titles, ["Item C"])
        self.assertEqual(len(router.by_host["www.wikidata.org"].requests), 0)
        self.assertEqual(self.fame(), {"Q100": 1.0, "Q101": 0.8, "Q102": 0.9, "Q103": 0.05, "Q104": 0.3, "Q105": 1.0})
        self.assertEqual({k: v for k, v in first.items() if k != "alpha-height.json"},
                         {k: v for k, v in self.snapshot().items() if k != "alpha-height.json"})
        # another window: nothing is reused
        router = self.router()
        with mock.patch.object(ef, "_open", router):
            self.assertEqual(ef.main(["--root", str(self.root), "--as-of", "2027-02-01", "--resume"]), 0)
        self.assertEqual(len(router.by_host["wikimedia.org"].titles), 5)

    def test_sitelinks_only_skips_pageviews_and_vital(self):
        router = self.router()
        self.assertEqual(self.run_main(router, "--sitelinks-only"), 0)
        self.assertEqual((len(router.by_host["wikimedia.org"].requests), len(router.by_host["en.wikipedia.org"].requests),
                          len(router.redirects.requests)), (0, 0, 0))
        self.assertEqual(self.fame(), {"Q100": 0.0, "Q101": 0.8, "Q102": 0.9, "Q103": 0.6, "Q104": 0.3, "Q105": 1.0})
        alpha = json.loads((self.cats / "alpha-height.json").read_text(encoding="utf-8"))
        self.assertEqual(len(alpha["sources"]), 2)
        # a full run after it adds the three popularity entries (redirects, pageviews, vital articles); a
        # sitelinks-only run removes them again
        self.assertEqual(self.run_main(self.router()), 0)
        self.assertEqual(len(json.loads((self.cats / "alpha-height.json").read_text(encoding="utf-8"))["sources"]), 5)
        self.assertEqual(self.run_main(self.router(), "--sitelinks-only"), 0)
        self.assertEqual(len(json.loads((self.cats / "alpha-height.json").read_text(encoding="utf-8"))["sources"]), 2)

    def test_fail_fast_writes_nothing(self):
        before = self.snapshot()
        self.overrides.write_text(json.dumps({"Q100": 150}), encoding="utf-8")
        router = self.router()
        self.assertEqual(self.run_main(router), 1)
        self.assertEqual(router.count(), 0, "invalid overrides fail before any request")
        self.assertEqual(self.snapshot(), before)
        self.overrides.write_text("{}\n", encoding="utf-8")
        router = self.router(failures={"Item C": [http_error(500)] * 5})
        self.assertEqual(self.run_main(router), 1)
        self.assertEqual(self.snapshot(), before)
        self.assertFalse((self.root / "data" / "reports" / "fame-report.md").exists())
        self.assertFalse((self.root / "data" / "raw" / "fame" / "components.json").exists())

    def test_no_vital_article_at_all_fails_when_enough_titles_were_checked(self):
        before = self.snapshot()
        with mock.patch.object(ef, "VITAL_MIN_TITLES_FOR_GUARD", 5):
            self.assertEqual(self.run_main(self.router(vital={})), 1)
        self.assertEqual(self.snapshot(), before)
        with mock.patch.object(ef, "VITAL_MIN_TITLES_FOR_GUARD", 6):
            self.assertEqual(self.run_main(self.router(vital={})), 0)

    def test_audit_runs_on_the_components_of_a_real_run(self):
        self.assertEqual(self.run_main(self.router()), 0)
        out = self.root / "docs" / "fame-audit-report.md"
        summary = self.root / "summary.md"
        self.assertEqual(af.main(["--root", str(self.root), "--step-summary", str(summary)]), 0)
        report = out.read_text(encoding="utf-8")
        # sitelinks -> fame: Q100 0 -> 1 (+1.00), Q102 .2 -> .9 (+.70), Q103 .6 -> .05 (-.55); Q101/Q104/Q105 < .35;
        # countries-x BBB .5 -> 1 (+.50, its override)
        self.assertIn("**4 flagged**", report)
        self.assertIn("| alpha-height | 6 | 5 | 4 | 3 | 2 | 3 |", report)
        flagged = report.split("## alpha-height")[1].split("## countries-x")[0]
        self.assertLess(flagged.index("Item 0 (`Q100`)"), flagged.index("Item 2 (`Q102`)"))
        self.assertLess(flagged.index("Item 2 (`Q102`)"), flagged.index("Item 3 (`Q103`)"))
        self.assertIn("+1.00", flagged)
        self.assertIn("-0.55", flagged)
        self.assertIn("| 90 |", flagged, "the override value is shown")
        self.assertIn("| BBB (`BBB`) | — | 0.50 | — | — | — | 100 | 1.00 | +0.50 |", report.split("## countries-x")[1])
        text = summary.read_text(encoding="utf-8")
        self.assertIn("## Fame audit", text)
        self.assertIn("**4 moved by ≥ 0.35**", text)


# ---------------------------------------------------------------------------- audit_fame.py
def comp(label: str, slp: float, fame: float, **extra) -> dict:
    item = {"id": label, "label": label, "qid": None, "enwikiTitle": label, "sitelinks": 10,
            "sitelinksPercentile": slp, "pageviewsMedian": extra.pop("median", None), "pageviewsPercentile": None,
            "vitalLevel": 0, "vitalBonus": 0, "score100": fame * 100, "override": None, "famePercentile": fame}
    item.update(extra)
    return item


class Audit(unittest.TestCase):
    def components(self, items: list[dict]) -> dict:
        return {"format": af.COMPONENTS_FORMAT, "generator": "test", "generatedAt": "2026-12-20T00:00:00Z",
                "mode": "pageviews+vital", "window": WINDOW,
                "categories": [{"id": "movies-year", "title": "Movies", "items": items}]}

    def test_deviation_threshold_is_inclusive_and_sorted(self):
        items = [comp("Exactly", 0.20, 0.55), comp("Just below", 0.20, 0.5499), comp("Down", 0.90, 0.10),
                 comp("Up", 0.05, 0.95), comp("Same", 0.5, 0.5)]
        self.assertEqual([i["label"] for i in af.deviations(items)], ["Up", "Down", "Exactly"])
        self.assertEqual([i["label"] for i in af.deviations(items, 0.9)], ["Up"])
        self.assertAlmostEqual(af.delta(items[2]), -0.8)
        self.assertEqual(af.THRESHOLD, 0.35)

    def test_top_and_bottom_three(self):
        items = [comp(f"I{i}", 0.5, f, median=m) for i, (f, m) in
                 enumerate([(0.9, 10), (1.0, 5), (1.0, 50), (0.1, 3), (0.0, 1), (0.0, None), (0.5, 7)])]
        top, bottom = af.top_and_bottom(items)
        self.assertEqual([i["label"] for i in top], ["I2", "I1", "I0"], "ties: more pageviews first")
        self.assertEqual([i["label"] for i in bottom], ["I5", "I4", "I3"], "least known first")
        top, bottom = af.top_and_bottom(items[:2])
        self.assertEqual(([i["label"] for i in top], [i["label"] for i in bottom]), (["I1", "I0"], ["I0", "I1"]))

    def test_report_and_summary(self):
        items = [comp("Go, Dog. Go!", 0.95, 0.30, median=900.0, enwikiTitle="Go, Dog. Go! (TV series)"),
                 comp("Game of Thrones", 0.55, 1.0, median=1_200_000.0, vitalLevel=4, vitalBonus=10),
                 comp("Fixed", 0.10, 0.80, override={"key": "Q1", "value": 80.0}),
                 comp("Quiet", 0.40, 0.45)]
        report = af.build_report(self.components(items), generated_at="2026-12-20T00:00:00Z")
        self.assertIn("# SixUp — Fame audit report (Phase 4B-3d)", report)
        self.assertIn("pageviews window: 2025-12..2026-11", report)
        self.assertIn("| movies-year | 4 | 4 | 2 | 1 | 1 | 3 |", report)
        self.assertIn("- Most known: Game of Thrones (`Game of Thrones`) 1.00; Fixed (`Fixed`) 0.80; Quiet (`Quiet`) 0.45", report)
        self.assertIn("- Least known: Go, Dog. Go! (`Go, Dog. Go!`) — enwiki “Go, Dog. Go! (TV series)” 0.30", report)
        self.assertIn("| 1,200,000 |", report)
        self.assertIn("L4 (+10)", report)
        self.assertIn("| 80 | 0.80 | +0.70 |", report)
        self.assertNotIn("| Quiet (`Quiet`)", report)
        summary = af.build_summary(self.components(items))
        self.assertIn("**3 moved by ≥ 0.35**", summary)
        self.assertIn("| movies-year | 2/4 | 1 | 1 | 3 |", summary)
        self.assertLess(summary.index("Fixed"), summary.index("Go, Dog. Go!"), "largest change first")

    def test_main_writes_the_report_and_fails_without_components(self):
        root = Path(tempfile.mkdtemp(prefix="sixup-audit-"))
        self.addCleanup(shutil.rmtree, root, True)
        self.assertEqual(af.main(["--root", str(root)]), 1)
        self.assertFalse((root / "docs" / "fame-audit-report.md").exists())
        path = root / "data" / "raw" / "fame" / "components.json"
        path.parent.mkdir(parents=True)
        path.write_text(json.dumps({"format": "other"}), encoding="utf-8")
        self.assertEqual(af.main(["--root", str(root)]), 1)
        bad = self.components([comp("X", 0.5, 1.5)])
        path.write_text(json.dumps(bad), encoding="utf-8")
        self.assertEqual(af.main(["--root", str(root)]), 1)
        path.write_text(json.dumps(self.components([comp("A", 0.0, 0.9), comp("B", 0.5, 0.5)])), encoding="utf-8")
        summary = root / "summary.md"
        summary.write_text("earlier steps\n", encoding="utf-8")
        with mock.patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": str(summary)}):
            self.assertEqual(af.main(["--root", str(root)]), 0)
        self.assertIn("**1 flagged**", (root / "docs" / "fame-audit-report.md").read_text(encoding="utf-8"))
        text = summary.read_text(encoding="utf-8")
        self.assertTrue(text.startswith("earlier steps\n"), "the job summary is appended to")
        self.assertIn("## Fame audit", text)


if __name__ == "__main__":
    unittest.main()
