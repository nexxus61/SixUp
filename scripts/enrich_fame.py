#!/usr/bin/env python3
"""SixUp - Phase 4B-3 / 4B-3b / 4B-3c / 4B-3d / 4B-3f: fame enrichment of the verified data pool.

Adds `famePercentile` (0..1, 1 = most famous) to every item of every data/categories/*.json file,
for the difficulty layer of the game engine (src/engine/difficulty.js, docs/game-rules.md §7).

Phase 4B-3d (default) — a popularity score per item, in four steps:
  1. enwiki title + sitelinks: the Wikidata API `wbgetentities` (props=sitelinks) request of 4B-3b / 4B-3c
     already returns `sitelinks.enwiki.title`; it is kept next to the sitelinks count (the 4 country
     categories get it from their title lookup).
  2. 12-month median pageviews: for every enwiki title the Wikimedia Pageviews API
       https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/
       {title}/monthly/{start}/{end}
     over the last 12 complete calendar months (UTC, before --as-of), real users only (`user` agent, no
     bots); the median of the monthly views the API returns. PAGEVIEWS_WORKERS requests run at a time
     with at least PAGEVIEWS_INTERVAL_S between two request starts (<= 20 requests/s), the same
     User-Agent and 429 / 5xx backoff. A title the API answers with 404 (or without a month in the
     window), and an item without an enwiki title, falls back to its in-category sitelinks percentile.
  1b. Redirects (Phase 4B-3f): the Pageviews API does not follow Wikipedia redirects (a redirect title such
     as "Taiwan Island" only gets the few views of the redirect page itself), so the unique enwiki titles are
     resolved first, in one batched pass per category:
       https://en.wikipedia.org/w/api.php?action=query&redirects=1&titles=A|B|…&format=json&formatversion=2
     (<= 50 titles per request, `normalized` and `redirects` followed, also to a section `#…` of the target).
     Pageviews and the Vital Articles lookup then use the target (canonical) title; a title that is not a
     redirect, or whose target is missing, stays as it is. The report lists the resolved titles.
  3. Vital Articles bonus: the categories of the English Wikipedia `Talk:` pages
       https://en.wikipedia.org/w/api.php?action=query&prop=categories&titles=Talk:A|Talk:B|…&cllimit=max
     (<= 50 titles per request, `continue` followed) give the level of `Wikipedia level-N vital articles`
     (also `… vital articles in <topic>`): level 1-3 -> +20, level 4 -> +10, level 5 -> +5, none -> 0
     (on the 0..100 scale). A run that checks >= VITAL_MIN_TITLES_FOR_GUARD titles and finds no vital
     article at all fails (the category names have changed).
  4. Per category: pageviews_percentile = 100 x percentile rank of the median among the items that have
     one (ties share their average rank; an item without one uses 100 x its sitelinks percentile);
     score100 = min(100, pageviews_percentile + vital_bonus); famePercentile = round(score100 / 100, 4).
  Last: data/fame_overrides.json ({"Q23572": 95, "country-area:USA": 80}, values 0..100; keys starting
  with "_" are comments) replaces the result of any matching item with value / 100 — a
  "category_id:item_id" key before a QID key (the item's own QID, from `id` or `sourceRef`).
  --sitelinks-only skips steps 2-3 (the 4B-3c ranking; overrides still apply).

Rules (docs/data-pipeline-standards.md):
  * Python standard library only (urllib.request, json, time, concurrent.futures). Sitelinks sources,
    one at a time:
      --source wikidata (default, Phase 4B-3b): the official Wikidata Action API
          https://www.wikidata.org/w/api.php?action=wbgetentities&ids=Q1|Q2|…&props=sitelinks&format=json
          at most 50 QIDs per request, ~0.25 s between requests, a descriptive User-Agent
          (Wikidata API policy).
      --source qlever: the earlier QLever SPARQL path (one flat `VALUES` query per category,
          <= 150 QIDs, 1.5 s between queries). It gives no enwiki titles, so every item keeps its
          sitelinks percentile (plus overrides).
    Hosts: www.wikidata.org (sitelinks), wikimedia.org (pageviews), en.wikipedia.org (redirects, Talk: categories),
    qlever.dev (--source qlever) — each request only to its own host (allow-list checked on redirects too);
    query.wikidata.org never.
  * Every request: a time limit and at most 5 attempts; HTTP 429 and 5xx are retried after the
    `Retry-After` the server asks for (fail fast when it asks for more than the source's maximum wait)
    or after an exponential backoff (2, 4, 8, 16 s).
  * Fame = Wikidata sitelinks, the measure the pool builders already rank by: len(entities[qid].sitelinks)
    from wbgetentities, or `?item wikibase:sitelinks ?n` from QLever. A redirected QID counts the
    sitelinks of its target entity (wbgetentities resolves it with redirects=yes; a redirect returned
    without sitelinks is fetched again under its target QID).
  * The QID of an item is its `id` (Q123) or the `Wikidata Q123` of its `sourceRef`.
  * Phase 4B-3c — the 4 country categories without QIDs (TITLE_CATEGORIES: World Bank / REST Countries)
    are looked up by their English Wikipedia title on the same API (Wikidata source only):
      https://www.wikidata.org/w/api.php?action=wbgetentities&sites=enwiki&titles=A|B|…&props=sitelinks
      &redirects=yes&format=json
    at most 50 titles per request, same User-Agent, pause and 429 / 5xx backoff. The title of an item is
    its label, or COUNTRY_TITLE_ALIASES[label] for the few labels that are not the exact article title
    (USA -> United States, Czechia -> Czech Republic, DR Congo -> Democratic Republic of the Congo, …;
    a batch of titles is matched exactly, Wikipedia redirects are not followed). A title the batch does
    not match is asked once more on its own with normalize=yes (Wikidata then resolves it against
    en.wikipedia on its side). Fame = len(sitelinks) of the matched item, ranked like every other
    category. A title that still has no match keeps the category median 0.5 (listed in the report);
    more than MAX_UNMATCHED_SHARE unmatched items fail.
  * sitelinks percentile = in-category percentile rank of the sitelinks count: rank / (n - 1) with
    0-based ranks of the ascending order; equal counts share their average rank; one item -> 0.5.
  * Any other category without QIDs (and the title categories with --source qlever) gets the neutral
    0.5 for every item.
  * Nothing else changes: no item is added, removed or reordered and no value, label or display text
    is touched. Each enriched category gets one `sources` entry per source it used (sitelinks, pageviews,
    vital articles; replacing the earlier fame entries on a re-run). Raw responses and per-category caches
    go to data/raw/fame/ (git-ignored); data/raw/fame/components.json keeps every item's inputs for
    scripts/audit_fame.py; data/reports/fame-report.md lists the digests, counts, redirects, the
    popularity coverage and the most / least known items per category.
  * Fail-fast: if any request fails (a pageviews 404 is not a failure), any QID has no sitelinks count
    or data/fame_overrides.json is invalid, no category file is written.

After a run (or after any pool builder rewrote a category file) run:
  python scripts/enrich_fame.py           # (again) — the pool builders do not keep famePercentile
  python scripts/validate_data_pool.py    # refreshes data/manifest.json (sha256 of every file)
  python scripts/audit_fame.py            # docs/fame-audit-report.md (sitelinks vs famePercentile)
The validator blocks the manifest while only some files carry famePercentile (schema drift).
The GitHub Actions workflow .github/workflows/enrich-fame.yml runs all three, then every test.

Usage:
  python scripts/enrich_fame.py [--root PATH] [--source wikidata|qlever] [--offline-raw DIR]
                                [--user-agent TEXT] [--resume] [--sitelinks-only] [--as-of YYYY-MM-DD]
                                [--overrides PATH]
    --offline-raw DIR  read the per-category caches from DIR/<category>.json (+ .redirects.json,
                       .pageviews.json and .vital.json) instead of the network (e.g. data/raw/fame from an
                       earlier run); without a .redirects.json the titles are used unresolved.
    --resume           reuse the caches in data/raw/fame/ of an earlier, interrupted run: sitelinks,
                       redirects and vital caches when they cover every QID / title, pageviews title by title (same
                       12-month window); request only the rest.
    --as-of DATE       the pageviews window ends with the last complete month before DATE (default: today, UTC).
"""

from __future__ import annotations

import argparse
import calendar
import concurrent.futures
import datetime as dt
import email.utils
import hashlib
import http.client
import json
import math
import re
import socket
import statistics
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPT_VERSION = "1.4.0"
GENERATOR = f"scripts/enrich_fame.py v{SCRIPT_VERSION}"
FIELD = "famePercentile"
NEUTRAL_FAME = 0.5
DECIMALS = 4

SOURCE_WIKIDATA = "wikidata"
SOURCE_QLEVER = "qlever"
DEFAULT_SOURCE = SOURCE_WIKIDATA

HTTP_MAX_ATTEMPTS = 5
BACKOFF_BASE_S = 2.0                       # exponential backoff: 2, 4, 8, 16 s
RETRY_AFTER_MARGIN_S = 1
RETRY_IN_RE = re.compile(r"retry in\s*(\d+(?:\.\d+)?)\s*s", re.IGNORECASE)
USER_AGENT = "SixUpDataPipeline/1.0 (https://github.com/nexxus61/SixUp)"

WIKIDATA_API_URL = "https://www.wikidata.org/w/api.php"
WIKIDATA_BATCH = 50                        # wbgetentities: at most 50 ids per request
WIKIDATA_MAX_REDIRECT_HOPS = 3
WIKIDATA_CACHE_FORMAT = "sixup-fame-wbgetentities/1"
QLEVER_URL = "https://qlever.dev/api/wikidata"
MAX_BATCH = 150                            # QLever: QIDs per VALUES query

BLOCKED_HOSTS = frozenset({"query.wikidata.org"})

# Phase 4B-3d: popularity layer (pageviews + Vital Articles) and manual overrides.
SOURCE_PAGEVIEWS = "pageviews"             # network profile only (not a --source choice)
SOURCE_ENWIKI = "enwiki"                   # network profile only (not a --source choice)
SITELINK_SOURCES = (SOURCE_WIKIDATA, SOURCE_QLEVER)
PAGEVIEWS_API_URL = ("https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/"
                     "en.wikipedia/all-access/user")
PAGEVIEWS_MONTHS = 12
PAGEVIEWS_WORKERS = 4                      # requests in flight at a time
PAGEVIEWS_INTERVAL_S = 0.05                # >= 0.05 s between two request starts (<= 20 requests/s)
PAGEVIEWS_CACHE_FORMAT = "sixup-fame-pageviews/1"
ENWIKI_API_URL = "https://en.wikipedia.org/w/api.php"
VITAL_BATCH = 50                           # titles per action=query request
VITAL_MAX_CONTINUE = 20                    # `continue` rounds per batch
VITAL_CACHE_FORMAT = "sixup-fame-vital/1"
# Phase 4B-3f: the Pageviews API counts a title as it is (a redirect page gets only the views of the
# redirect itself), so every enwiki title is resolved to its target article first.
REDIRECT_BATCH = 50                        # titles per action=query&redirects=1 request
REDIRECT_MAX_HOPS = 5                      # normalized / redirect steps followed per title
REDIRECTS_CACHE_FORMAT = "sixup-fame-redirects/1"
REDIRECT_EXAMPLES = 5                      # examples per category in the report
VITAL_CATEGORY_RE = re.compile(r"^Category:Wikipedia level-([1-5]) vital articles(?: in .+)?$")
VITAL_BONUS = {1: 20, 2: 20, 3: 20, 4: 10, 5: 5}   # on the 0..100 scale; not vital -> 0
VITAL_MIN_TITLES_FOR_GUARD = 200           # this many titles and no vital article at all -> fail
SCORE_MAX = 100.0
COMPONENTS_FORMAT = "sixup-fame-components/1"
OVERRIDES_PATH = Path("data") / "fame_overrides.json"
OVERRIDE_ITEM_KEY_RE = re.compile(r"^([a-z0-9][a-z0-9-]*):(\S(?:.*\S)?)$")

QID_RE = re.compile(r"^Q[1-9]\d*$")
SOURCE_REF_QID_RE = re.compile(r"\bWikidata (Q[1-9]\d*)\b")
WIKIDATA_SOURCE_PREFIX = "Wikidata API wbgetentities: sitelinks for famePercentile"
QLEVER_SOURCE_PREFIX = "QLever Wikidata SPARQL: sitelinks for famePercentile"
WIKIDATA_TITLE_SOURCE_PREFIX = "Wikidata API wbgetentities (enwiki titles): sitelinks for famePercentile"
PAGEVIEWS_SOURCE_PREFIX = "Wikimedia Pageviews API: 12-month median user views for famePercentile"
VITAL_SOURCE_PREFIX = "English Wikipedia API: Vital Articles levels (Talk page categories) for famePercentile"
REDIRECTS_SOURCE_PREFIX = "English Wikipedia API: redirect targets of the enwiki titles for famePercentile"
FAME_SOURCE_PREFIXES = (WIKIDATA_SOURCE_PREFIX, WIKIDATA_TITLE_SOURCE_PREFIX, QLEVER_SOURCE_PREFIX,
                        PAGEVIEWS_SOURCE_PREFIX, VITAL_SOURCE_PREFIX, REDIRECTS_SOURCE_PREFIX)

# Phase 4B-3c: categories without QIDs whose items are looked up by English Wikipedia title.
TITLE_SITE = "enwiki"
TITLE_CATEGORIES = frozenset({"countries-gdp", "countries-gdp-per-capita", "country-area", "country-population"})
TITLE_CACHE_FORMAT = "sixup-fame-wbgetentities-titles/1"
MAX_UNMATCHED_SHARE = 0.10                 # more unmatched titles than this share of a category -> fail
MAX_SINGLE_TITLE_REQUESTS = 20             # normalize=yes retries per category (one title each)

# Label -> exact English Wikipedia article title, for the labels that are not the title themselves.
# The pool's 160 country labels (REST Countries common names) were checked on 2026-12-19 against the
# enwiki sitelink of the Wikidata item with their ISO 3166-1 alpha-3 code (P298): every other label is
# already the exact title. "Netherlands" stays as it is: the article (Q55) is the country people know,
# P298 sits on the Kingdom of the Netherlands (Q29999). The World Bank spellings below keep a re-built
# pool matching (they would otherwise only be found through the slower normalize=yes retry).
COUNTRY_TITLE_ALIASES = {
    # REST Countries / pool labels
    "USA": "United States",
    "United States of America": "United States",
    "UK": "United Kingdom",
    "Czechia": "Czech Republic",
    "DR Congo": "Democratic Republic of the Congo",
    "Bahamas": "The Bahamas",
    "Gambia": "The Gambia",
    "Georgia": "Georgia (country)",          # "Georgia" is a disambiguation page
    "Ireland": "Republic of Ireland",        # "Ireland" is the island
    "Türkiye": "Turkey",
    "Turkiye": "Turkey",
    "Côte d'Ivoire": "Ivory Coast",
    "Cote d'Ivoire": "Ivory Coast",
    "Cabo Verde": "Cape Verde",
    "Timor-Leste": "East Timor",
    "Micronesia": "Federated States of Micronesia",
    "Palestine": "State of Palestine",
    "Swaziland": "Eswatini",
    "Holy See": "Vatican City",
    # World Bank country names
    "Congo, Dem. Rep.": "Democratic Republic of the Congo",
    "Congo, Rep.": "Republic of the Congo",
    "Bahamas, The": "The Bahamas",
    "Gambia, The": "The Gambia",
    "Egypt, Arab Rep.": "Egypt",
    "Iran, Islamic Rep.": "Iran",
    "Korea, Rep.": "South Korea",
    "Korea, Dem. People's Rep.": "North Korea",
    "Lao PDR": "Laos",
    "Russian Federation": "Russia",
    "Syrian Arab Republic": "Syria",
    "Venezuela, RB": "Venezuela",
    "Viet Nam": "Vietnam",
    "Yemen, Rep.": "Yemen",
    "Slovak Republic": "Slovakia",
    "Kyrgyz Republic": "Kyrgyzstan",
    "Brunei Darussalam": "Brunei",
    "Micronesia, Fed. Sts.": "Federated States of Micronesia",
    "Sao Tome and Principe": "São Tomé and Príncipe",
    "St. Kitts and Nevis": "Saint Kitts and Nevis",
    "St. Lucia": "Saint Lucia",
    "St. Vincent and the Grenadines": "Saint Vincent and the Grenadines",
}

# Per-source network settings: allowed hosts, request URL, Accept header, time limit per request,
# the longest Retry-After that is waited out, and the pause between two requests. `wikidata` and `qlever`
# are the --source choices (sitelinks); `pageviews` and `enwiki` are the 4B-3d popularity requests.
SOURCES = {
    SOURCE_WIKIDATA: {"hosts": frozenset({"www.wikidata.org"}), "url": WIKIDATA_API_URL,
                      "accept": "application/json", "timeout": 60, "max_wait": 120, "pause": 0.25,
                      "prefix": WIKIDATA_SOURCE_PREFIX, "label": "Wikidata API sitelinks"},
    SOURCE_QLEVER: {"hosts": frozenset({"qlever.dev"}), "url": QLEVER_URL,
                    "accept": "application/sparql-results+json", "timeout": 25, "max_wait": 35, "pause": 1.5,
                    "prefix": QLEVER_SOURCE_PREFIX, "label": "QLever sitelinks"},
    SOURCE_PAGEVIEWS: {"hosts": frozenset({"wikimedia.org"}), "url": PAGEVIEWS_API_URL,
                       "accept": "application/json", "timeout": 30, "max_wait": 60,
                       "pause": PAGEVIEWS_INTERVAL_S, "prefix": PAGEVIEWS_SOURCE_PREFIX,
                       "label": "Wikimedia pageviews"},
    SOURCE_ENWIKI: {"hosts": frozenset({"en.wikipedia.org"}), "url": ENWIKI_API_URL,
                    "accept": "application/json", "timeout": 60, "max_wait": 120, "pause": 0.1,
                    "prefix": VITAL_SOURCE_PREFIX, "label": "English Wikipedia vital articles"},
}

SPARQL_PREFIXES = """PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wikibase: <http://wikiba.se/ontology#>
"""


class FetchError(RuntimeError):
    """A request could not be made or returned unusable data."""


class DataError(RuntimeError):
    """The data does not allow a safe enrichment."""


# --------------------------------------------------------------------------
# HTTP (standard library only, host allow-list, retries, fail-fast)
# --------------------------------------------------------------------------
def check_host(url: str, source: str = DEFAULT_SOURCE) -> None:
    host = (urllib.parse.urlsplit(url).hostname or "").lower()
    allowed = SOURCES[source]["hosts"]
    if host in BLOCKED_HOSTS:
        raise FetchError(f"Blocked host refused: {host}")
    if host not in allowed:
        raise FetchError(f"Host not on the {source} allow-list: {host or '(none)'}")


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def __init__(self, source: str):
        super().__init__()
        self.source = source

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401
        check_host(newurl, self.source)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _open(request: urllib.request.Request, timeout: float, source: str):
    """One HTTP request (patched by the offline tests)."""
    return urllib.request.build_opener(_SafeRedirectHandler(source)).open(request, timeout=timeout)


def _sleep(seconds: float) -> None:
    """time.sleep (patched by the offline tests)."""
    time.sleep(seconds)


def is_retryable(code: int) -> bool:
    return code in (408, 425, 429) or 500 <= code <= 599


def backoff_s(attempt: int) -> float:
    """Exponential backoff after the given failed attempt (1-based): 2, 4, 8, 16 s."""
    return BACKOFF_BASE_S * 2 ** (attempt - 1)


def rate_limit_wait_s(headers, body: str) -> float | None:
    """Seconds a 429 / 5xx response asks for (Retry-After in seconds or as an HTTP date, or 'retry in Ns')."""
    value = None
    try:
        header = str((headers.get("Retry-After") if headers is not None else None) or "").strip()
    except AttributeError:
        header = ""
    if header:
        try:
            value = max(0.0, float(header))
        except ValueError:
            try:
                when = email.utils.parsedate_to_datetime(header)
                value = max(0.0, (when - dt.datetime.now(dt.timezone.utc)).total_seconds())
            except (TypeError, ValueError, IndexError):
                value = None
    match = RETRY_IN_RE.search(body or "")
    if match:
        value = max(value or 0.0, float(match.group(1)))
    return value


class Pacer:
    """Keeps a fixed pause between two requests of one run (no pause before the first)."""

    def __init__(self, pause_s: float):
        self.pause_s = pause_s
        self.requests = 0

    def wait(self) -> None:
        if self.requests and self.pause_s > 0:
            _sleep(self.pause_s)
        self.requests += 1


class RatePacer:
    """Thread-safe pacing for concurrent requests: at least `interval_s` between two request starts.

    Every call reserves the next free start slot under a lock, then sleeps (outside the lock) until it.
    """

    def __init__(self, interval_s: float, clock=time.monotonic):
        self.interval_s = interval_s
        self.clock = clock
        self.requests = 0
        self._next: float | None = None
        self._lock = threading.Lock()

    def wait(self) -> None:
        with self._lock:
            now = self.clock()
            start = now if self._next is None else max(now, self._next)
            self._next = start + self.interval_s
            self.requests += 1
        if start > now:
            _sleep(start - now)


def http_fetch(url: str, *, user_agent: str, label: str, source: str = DEFAULT_SOURCE,
               accept_statuses: frozenset[int] = frozenset(), log_ok: bool = True) -> tuple[int, bytes]:
    """GET with a per-request time limit and at most HTTP_MAX_ATTEMPTS attempts.

    429 / 5xx (and 408 / 425, network errors): wait `Retry-After` (+1 s) when the server names a wait,
    else the exponential backoff, and try again; a wait above the source's maximum fails fast.
    An HTTP error in `accept_statuses` (e.g. a pageviews 404) is returned as (status, body); any other
    HTTP error fails at once.
    """
    check_host(url, source)
    config = SOURCES[source]
    timeout = config["timeout"]
    last_error = "unknown error"
    for attempt in range(1, HTTP_MAX_ATTEMPTS + 1):
        started = time.monotonic()
        wait = backoff_s(attempt)
        try:
            request = urllib.request.Request(url, headers={
                "User-Agent": user_agent, "Accept": config["accept"], "Accept-Encoding": "identity"})
            with _open(request, timeout, source) as response:
                chunks = []
                while True:
                    if time.monotonic() - started > timeout:
                        raise TimeoutError(f"download exceeded {timeout} s")
                    chunk = response.read(65536)
                    if not chunk:
                        break
                    chunks.append(chunk)
                status = int(getattr(response, "status", 0) or 0)
                if log_ok:
                    print(f"  [ok] {label} (HTTP {status}, {time.monotonic() - started:.1f} s)", flush=True)
                return status, b"".join(chunks)
        except urllib.error.HTTPError as exc:
            if exc.code in accept_statuses:
                try:
                    body = exc.read()
                except Exception:  # pragma: no cover - best effort only
                    body = b""
                return exc.code, body or b""
            try:
                body = exc.read(300).decode("utf-8", "replace").strip()
            except Exception:  # pragma: no cover - best effort only
                body = ""
            last_error = f"HTTP {exc.code}" + (f"; first 300 chars: {body!r}" if body else "")
            if not is_retryable(exc.code):
                raise FetchError(f"{label}: {last_error}") from exc
            asked = rate_limit_wait_s(getattr(exc, "headers", None), body)
            if asked is not None:
                if asked > config["max_wait"]:
                    raise FetchError(f"{label}: server asks to wait {asked:g} s (> {config['max_wait']} s), "
                                     f"not waiting; {last_error}") from exc
                wait = asked + RETRY_AFTER_MARGIN_S
        except (urllib.error.URLError, TimeoutError, socket.timeout,
                ConnectionError, http.client.HTTPException) as exc:
            last_error = f"{type(exc).__name__}: {exc}"
        if attempt < HTTP_MAX_ATTEMPTS:
            print(f"  [retry {attempt}/{HTTP_MAX_ATTEMPTS - 1} in {wait:g} s] {label}: {last_error}", flush=True)
            _sleep(wait)
    raise FetchError(f"{label}: failed after {HTTP_MAX_ATTEMPTS} attempts ({last_error})")


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


# --------------------------------------------------------------------------
# Pure helpers (unit-tested offline)
# --------------------------------------------------------------------------
def item_qid(item: dict) -> str | None:
    """The item's Wikidata QID: its id when that is a QID, else 'Wikidata Q…' in its sourceRef."""
    item_id = str(item.get("id", ""))
    if QID_RE.match(item_id):
        return item_id
    match = SOURCE_REF_QID_RE.search(str(item.get("sourceRef", "")))
    return match.group(1) if match else None


def label_key(label: str) -> str:
    """Lookup key of a label: NFC, straight apostrophes, single spaces, case-folded."""
    text = unicodedata.normalize("NFC", str(label)).replace("\u2019", "'").replace("\u2018", "'")
    return " ".join(text.split()).casefold()


_ALIAS_INDEX = {label_key(label): title for label, title in COUNTRY_TITLE_ALIASES.items()}


def clean_title(title: str) -> str:
    """A title as MediaWiki stores it: NFC, spaces for underscores, single spaces, first letter upper case."""
    text = " ".join(unicodedata.normalize("NFC", str(title)).replace("_", " ").split())
    return text[:1].upper() + text[1:]


def item_title(item: dict) -> str:
    """The English Wikipedia title of an item without a QID: the alias of its label, else the label."""
    label = str(item.get("label", ""))
    return clean_title(_ALIAS_INDEX.get(label_key(label), label))


def percentile_ranks(counts: list[float]) -> list[float]:
    """rank / (n - 1) of the ascending order; ties share their average rank; one value -> 0.5."""
    n = len(counts)
    if n == 0:
        return []
    if n == 1:
        return [NEUTRAL_FAME]
    order = sorted(range(n), key=lambda i: (counts[i], i))
    ranks = [0.0] * n
    start = 0
    while start < n:
        end = start
        while end + 1 < n and counts[order[end + 1]] == counts[order[start]]:
            end += 1
        average = (start + end) / 2
        for k in range(start, end + 1):
            ranks[order[k]] = average / (n - 1)
        start = end + 1
    return ranks


def build_query(qids: list[str]) -> str:
    """One flat VALUES query (no UNION) with the direct wikibase:sitelinks predicate."""
    if not qids or len(qids) > MAX_BATCH:
        raise DataError(f"a sitelinks batch needs 1..{MAX_BATCH} QIDs (got {len(qids)})")
    if not all(QID_RE.match(q) for q in qids):
        raise DataError("invalid QID in batch")
    values = " ".join(f"wd:{q}" for q in qids)
    return SPARQL_PREFIXES + f"SELECT ?item ?n WHERE {{ VALUES ?item {{ {values} }} ?item wikibase:sitelinks ?n . }}"


def parse_sitelinks(data: bytes, label: str) -> dict[str, int]:
    """{QID: sitelinks} from a SPARQL JSON response (the highest count wins for a repeated QID)."""
    try:
        parsed = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise FetchError(f"{label}: response is not JSON — first 300 chars: {data[:300]!r}") from exc
    rows = (parsed.get("results") or {}).get("bindings") if isinstance(parsed, dict) else None
    if not isinstance(rows, list):
        keys = ", ".join(sorted(parsed)) if isinstance(parsed, dict) else type(parsed).__name__
        raise FetchError(f"{label}: no results.bindings (top-level keys: {keys}); "
                         f"first 300 chars: {data[:300]!r}")
    out: dict[str, int] = {}
    for row in rows:
        iri = ((row or {}).get("item") or {}).get("value", "")
        raw = ((row or {}).get("n") or {}).get("value")
        qid = iri.rsplit("/", 1)[-1]
        try:
            count = int(float(raw))
        except (TypeError, ValueError):
            continue
        if QID_RE.match(qid) and count >= 0:
            out[qid] = max(count, out.get(qid, -1))
    return out


def chunked(qids: list[str], size: int = WIKIDATA_BATCH) -> list[list[str]]:
    """Consecutive batches of at most `size` QIDs (order kept)."""
    if size < 1:
        raise ValueError("batch size must be >= 1")
    return [qids[i:i + size] for i in range(0, len(qids), size)]


def wbgetentities_url(qids: list[str]) -> str:
    """The wbgetentities request for 1..50 QIDs: sitelinks only, redirects resolved, JSON."""
    if not qids or len(qids) > WIKIDATA_BATCH:
        raise DataError(f"a wbgetentities batch needs 1..{WIKIDATA_BATCH} QIDs (got {len(qids)})")
    if not all(QID_RE.match(q) for q in qids):
        raise DataError("invalid QID in batch")
    params = {"action": "wbgetentities", "ids": "|".join(qids), "props": "sitelinks",
              "redirects": "yes", "format": "json"}
    return WIKIDATA_API_URL + "?" + urllib.parse.urlencode(params)


def enwiki_title_of(links) -> str | None:
    """The English Wikipedia title in a `sitelinks` object (cleaned), or None."""
    own = links.get(TITLE_SITE) if isinstance(links, dict) else None
    title = own.get("title") if isinstance(own, dict) else None
    return clean_title(title) if isinstance(title, str) and title.strip() else None


def parse_wbgetentities(data: bytes, requested: list[str], label: str, *, enwiki: dict[str, str] | None = None
                        ) -> tuple[dict[str, int], dict[str, str], dict[str, str]]:
    """(sitelinks, redirects, unresolved) for the requested QIDs of one wbgetentities response.

    sitelinks:  {requested QID: len(entity.sitelinks)} — for a redirect, the target entity's count.
    redirects:  {requested QID: target QID} for every redirected QID.
    unresolved: {requested QID: target QID} for redirects returned without sitelinks (fetch the target).
    enwiki:     when given, filled with {requested QID: sitelinks.enwiki.title} (Phase 4B-3d).
    A missing entity is left out (the caller fails on it). An API `error` raises FetchError.
    """
    try:
        parsed = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise FetchError(f"{label}: response is not JSON — first 300 chars: {data[:300]!r}") from exc
    if isinstance(parsed, dict) and isinstance(parsed.get("error"), dict):
        error = parsed["error"]
        raise FetchError(f"{label}: API error {error.get('code')!r}: {error.get('info')!r}")
    entities = parsed.get("entities") if isinstance(parsed, dict) else None
    if not isinstance(entities, dict):
        keys = ", ".join(sorted(parsed)) if isinstance(parsed, dict) else type(parsed).__name__
        raise FetchError(f"{label}: no `entities` object (top-level keys: {keys}); "
                         f"first 300 chars: {data[:300]!r}")
    index: dict[str, dict] = {}
    for key, record in entities.items():
        if not isinstance(record, dict):
            continue
        index.setdefault(str(key), record)
        source_id = (record.get("redirects") or {}).get("from") if isinstance(record.get("redirects"), dict) else None
        if source_id:
            index.setdefault(str(source_id), record)
    sitelinks: dict[str, int] = {}
    redirects: dict[str, str] = {}
    unresolved: dict[str, str] = {}
    for qid in requested:
        record = index.get(qid)
        if record is None or "missing" in record:
            continue
        redirect = record.get("redirects") if isinstance(record.get("redirects"), dict) else {}
        target = str(redirect.get("to") or record.get("id") or qid)
        if target != qid:
            if not QID_RE.match(target):
                raise FetchError(f"{label}: {qid} redirects to an invalid id {target!r}")
            redirects[qid] = target
        links = record.get("sitelinks")
        if isinstance(links, (dict, list)):       # an entity without sitelinks may come back as []
            sitelinks[qid] = len(links)
            title = enwiki_title_of(links)
            if enwiki is not None and title:
                enwiki[qid] = title
        elif target != qid:
            unresolved[qid] = target
    return sitelinks, redirects, unresolved


def fetch_wikidata_sitelinks(qids: list[str], *, user_agent: str, label: str, pacer: Pacer,
                             enwiki: dict[str, str] | None = None
                             ) -> tuple[dict[str, int], dict[str, str], list[bytes]]:
    """Sitelinks counts of `qids` from wbgetentities, 50 QIDs per request, redirects followed.

    Returns ({QID: sitelinks}, {QID: redirect target}, the raw responses in request order); `enwiki`,
    when given, is filled with {QID: English Wikipedia title} (of the redirect target for a redirect).
    """
    sitelinks: dict[str, int] = {}
    redirects: dict[str, str] = {}
    responses: list[bytes] = []
    wanted: dict[str, list[str]] = {q: [q] for q in dict.fromkeys(qids)}   # id to request -> item QIDs
    for hop in range(WIKIDATA_MAX_REDIRECT_HOPS + 1):
        if not wanted:
            break
        follow: dict[str, list[str]] = {}
        for batch in chunked(list(wanted)):
            pacer.wait()
            request_label = f"{label} [request {len(responses) + 1}, {len(batch)} QIDs]"
            status, data = http_fetch(wbgetentities_url(batch), user_agent=user_agent,
                                      label=request_label, source=SOURCE_WIKIDATA)
            if status != 200:
                raise FetchError(f"{request_label}: HTTP {status}")
            responses.append(data)
            titles: dict[str, str] = {}
            counts, moved, unresolved = parse_wbgetentities(data, batch, request_label, enwiki=titles)
            for rid, count in counts.items():
                for origin in wanted[rid]:
                    sitelinks[origin] = count
                    if enwiki is not None and rid in titles:
                        enwiki[origin] = titles[rid]
            for rid, target in moved.items():
                for origin in wanted[rid]:
                    redirects[origin] = target
            for rid, target in unresolved.items():
                follow.setdefault(target, []).extend(wanted[rid])
        wanted = follow
    if wanted:
        raise FetchError(f"{label}: redirect chain longer than {WIKIDATA_MAX_REDIRECT_HOPS} hops "
                         f"({', '.join(sorted(wanted))})")
    return sitelinks, redirects, responses


def wbgetentities_titles_url(titles: list[str], *, site: str = TITLE_SITE, normalize: bool = False) -> str:
    """The wbgetentities request for 1..50 article titles of one site: sitelinks only, JSON.

    normalize=True (one title only, as the API requires) lets Wikidata resolve the title against the
    client wiki (capitalisation, Wikipedia redirects) before the lookup.
    """
    if not titles or len(titles) > WIKIDATA_BATCH:
        raise DataError(f"a wbgetentities title batch needs 1..{WIKIDATA_BATCH} titles (got {len(titles)})")
    if any(not str(t).strip() or "|" in str(t) for t in titles):
        raise DataError("invalid title in batch (empty or containing '|')")
    if normalize and len(titles) != 1:
        raise DataError("normalize=yes needs exactly one title")
    params = {"action": "wbgetentities", "sites": site, "titles": "|".join(titles), "props": "sitelinks",
              "redirects": "yes", "format": "json"}
    if normalize:
        params["normalize"] = "yes"
    return WIKIDATA_API_URL + "?" + urllib.parse.urlencode(params)


def parse_wbgetentities_titles(data: bytes, requested: list[str], label: str, *, site: str = TITLE_SITE,
                               enwiki: dict[str, str] | None = None) -> dict[str, tuple[str, int]]:
    """{requested title: (QID, len(sitelinks))} for the titles of one wbgetentities response.

    An entity is matched through its own `site` sitelink title (compared as clean_title()); a
    `normalized` block (normalize=yes) maps a requested title to the title that was looked up. Titles
    the API reports as missing are left out. An API `error` raises FetchError. `enwiki`, when given, is
    filled with {requested title: the matched entity's own `site` title} (Phase 4B-3d).
    """
    try:
        parsed = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise FetchError(f"{label}: response is not JSON — first 300 chars: {data[:300]!r}") from exc
    if isinstance(parsed, dict) and isinstance(parsed.get("error"), dict):
        error = parsed["error"]
        raise FetchError(f"{label}: API error {error.get('code')!r}: {error.get('info')!r}")
    entities = parsed.get("entities") if isinstance(parsed, dict) else None
    if not isinstance(entities, dict):
        keys = ", ".join(sorted(parsed)) if isinstance(parsed, dict) else type(parsed).__name__
        raise FetchError(f"{label}: no `entities` object (top-level keys: {keys}); "
                         f"first 300 chars: {data[:300]!r}")
    by_title: dict[str, tuple[str, int]] = {}
    for key, record in entities.items():
        if not isinstance(record, dict) or "missing" in record:
            continue
        links = record.get("sitelinks")
        if not isinstance(links, dict):
            continue
        own = links.get(site)
        qid = str(record.get("id") or key)
        if isinstance(own, dict) and own.get("title") and QID_RE.match(qid):
            by_title.setdefault(clean_title(own["title"]), (qid, len(links)))
    normalized: dict[str, str] = {}
    block = parsed.get("normalized")
    for entry in (block.values() if isinstance(block, dict) else block if isinstance(block, list) else []):
        if isinstance(entry, dict) and entry.get("from") and entry.get("to"):
            normalized[clean_title(entry["from"])] = clean_title(entry["to"])
    out: dict[str, tuple[str, int]] = {}
    for title in requested:
        key = clean_title(title)
        found = normalized.get(key, key) if normalized.get(key, key) in by_title else key
        match = by_title.get(found)
        if match is not None:
            out[title] = match
            if enwiki is not None:
                enwiki[title] = found
    return out


def fetch_title_sitelinks(titles: list[str], *, user_agent: str, label: str, pacer: Pacer,
                          enwiki: dict[str, str] | None = None
                          ) -> tuple[dict[str, int], dict[str, str], list[str], list[bytes]]:
    """Sitelinks counts of English Wikipedia titles from wbgetentities, 50 titles per request.

    Titles the exact batch lookup misses are asked once more, one at a time, with normalize=yes (at most
    MAX_SINGLE_TITLE_REQUESTS of them). Returns ({title: sitelinks}, {title: QID}, the titles still
    unmatched, the raw responses in request order); `enwiki`, when given, is filled with
    {title: the matched article's exact enwiki title}.
    """
    counts: dict[str, int] = {}
    qids: dict[str, str] = {}
    responses: list[bytes] = []
    wanted = list(dict.fromkeys(titles))

    def request(batch: list[str], normalize: bool) -> None:
        pacer.wait()
        kind = "normalize" if normalize else f"{len(batch)} titles"
        request_label = f"{label} [request {len(responses) + 1}, {kind}]"
        status, data = http_fetch(wbgetentities_titles_url(batch, normalize=normalize), user_agent=user_agent,
                                  label=request_label, source=SOURCE_WIKIDATA)
        if status != 200:
            raise FetchError(f"{request_label}: HTTP {status}")
        responses.append(data)
        for title, (qid, count) in parse_wbgetentities_titles(data, batch, request_label, enwiki=enwiki).items():
            counts[title], qids[title] = count, qid

    for batch in chunked(wanted):
        request(batch, False)
    for title in [t for t in wanted if t not in counts][:MAX_SINGLE_TITLE_REQUESTS]:
        request([title], True)
    unmatched = [t for t in wanted if t not in counts]
    return counts, qids, unmatched, responses


def responses_digest(responses: list[bytes]) -> str:
    """sha256 over the raw responses in request order."""
    digest = hashlib.sha256()
    for data in responses:
        digest.update(data)
    return digest.hexdigest()


# --------------------------------------------------------------------------
# Phase 4B-3d: 12-month median pageviews (Wikimedia Pageviews API)
# --------------------------------------------------------------------------
def pageviews_window(as_of: dt.date, months: int = PAGEVIEWS_MONTHS) -> dict:
    """The last `months` complete calendar months before `as_of`'s month.

    {"start": "YYYYMM0100", "end": "YYYYMMDD00" (last day of the last month), "months": ["YYYYMM", …]}.
    """
    if months < 1:
        raise ValueError("months must be >= 1")
    year, month = as_of.year, as_of.month
    keys: list[str] = []
    for _ in range(months):
        month -= 1
        if month == 0:
            year, month = year - 1, 12
        keys.append(f"{year:04d}{month:02d}")
    keys.reverse()
    last_year, last_month = int(keys[-1][:4]), int(keys[-1][4:])
    last_day = calendar.monthrange(last_year, last_month)[1]
    return {"start": f"{keys[0]}0100", "end": f"{keys[-1]}{last_day:02d}00", "months": keys}


def pageviews_url(title: str, window: dict) -> str:
    """The per-article monthly `user` (no bots) request of one English Wikipedia title."""
    text = clean_title(title)
    if not text:
        raise DataError("empty title for a pageviews request")
    encoded = urllib.parse.quote(text.replace(" ", "_"), safe="")
    return f"{PAGEVIEWS_API_URL}/{encoded}/monthly/{window['start']}/{window['end']}"


def parse_pageviews(data: bytes, window: dict, label: str) -> dict[str, int]:
    """{YYYYMM: views} of the window's months in one Pageviews API response (other months ignored)."""
    try:
        parsed = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise FetchError(f"{label}: response is not JSON — first 300 chars: {data[:300]!r}") from exc
    items = parsed.get("items") if isinstance(parsed, dict) else None
    if not isinstance(items, list):
        keys = ", ".join(sorted(parsed)) if isinstance(parsed, dict) else type(parsed).__name__
        raise FetchError(f"{label}: no `items` list (top-level keys: {keys}); first 300 chars: {data[:300]!r}")
    wanted = set(window["months"])
    views: dict[str, int] = {}
    for entry in items:
        if not isinstance(entry, dict):
            continue
        month = str(entry.get("timestamp", ""))[:6]
        count = entry.get("views")
        if month in wanted and isinstance(count, int) and not isinstance(count, bool) and count >= 0:
            views[month] = count
    return views


def median_views(views: dict[str, int]) -> float | None:
    """The median of the monthly views (None when no month has data)."""
    return float(statistics.median(views.values())) if views else None


def fetch_pageviews(titles: list[str], window: dict, *, user_agent: str, label: str, pacer: RatePacer,
                    workers: int = PAGEVIEWS_WORKERS) -> dict[str, dict]:
    """{title: {"status", "views", "sha256", "bytes"}} for every title, `workers` requests at a time.

    A 404 (no such article, or no data in the window) is a record with status 404 and no views; any
    other failure raises FetchError (the pending requests are cancelled).
    """
    unique = list(dict.fromkeys(titles))
    results: dict[str, dict] = {}

    def one(title: str) -> dict:
        pacer.wait()
        status, data = http_fetch(pageviews_url(title, window), user_agent=user_agent,
                                  label=f"{label} [{title}]", source=SOURCE_PAGEVIEWS,
                                  accept_statuses=frozenset({404}), log_ok=False)
        if status == 404:
            views: dict[str, int] = {}
        elif status == 200:
            views = parse_pageviews(data, window, f"{label} [{title}]")
        else:
            raise FetchError(f"{label} [{title}]: HTTP {status}")
        return {"status": status, "views": views, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}

    if not unique:
        return results
    pool = concurrent.futures.ThreadPoolExecutor(max_workers=max(1, workers))
    try:
        futures = {pool.submit(one, title): title for title in unique}
        for done, future in enumerate(concurrent.futures.as_completed(futures), 1):
            results[futures[future]] = future.result()
            if done % 500 == 0 or done == len(unique):
                print(f"  [pageviews] {label}: {done}/{len(unique)} titles", flush=True)
    except BaseException:
        pool.shutdown(wait=True, cancel_futures=True)
        raise
    pool.shutdown(wait=True)
    return {title: results[title] for title in unique}


def pageviews_digest(titles: list[str], records: dict[str, dict]) -> str:
    """sha256 over "title<TAB>response sha256" lines, in title order (one line per unique title)."""
    digest = hashlib.sha256()
    for title in dict.fromkeys(titles):
        digest.update(f"{title}\t{records[title]['sha256']}\n".encode("utf-8"))
    return digest.hexdigest()


# --------------------------------------------------------------------------
# Phase 4B-3f: enwiki redirects resolved before the pageviews requests
# --------------------------------------------------------------------------
def redirects_url(titles: list[str]) -> str:
    """action=query&redirects=1 for 1..50 article titles (no prop: only the resolution is needed)."""
    if not titles or len(titles) > REDIRECT_BATCH:
        raise DataError(f"a redirects batch needs 1..{REDIRECT_BATCH} titles (got {len(titles)})")
    if any(not str(t).strip() or "|" in str(t) for t in titles):
        raise DataError("invalid title in batch (empty or containing '|')")
    params = {"action": "query", "redirects": "1", "titles": "|".join(titles), "format": "json",
              "formatversion": "2"}
    return ENWIKI_API_URL + "?" + urllib.parse.urlencode(params)


def parse_redirects(data: bytes, requested: list[str], label: str) -> dict[str, dict]:
    """{requested title: {"target": canonical title, "fragment": section or None}} of one response.

    The requested title is followed through `normalized` and `redirects` (at most REDIRECT_MAX_HOPS
    steps) to its page. A title whose page is missing or invalid, or that leads off the wiki
    (`interwiki`), keeps itself as its target (it is looked up as it is, as before Phase 4B-3f). An API
    `error` raises FetchError.
    """
    try:
        parsed = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise FetchError(f"{label}: response is not JSON — first 300 chars: {data[:300]!r}") from exc
    if isinstance(parsed, dict) and isinstance(parsed.get("error"), dict):
        error = parsed["error"]
        raise FetchError(f"{label}: API error {error.get('code')!r}: {error.get('info')!r}")
    query = parsed.get("query") if isinstance(parsed, dict) else None
    if not isinstance(query, dict):
        keys = ", ".join(sorted(parsed)) if isinstance(parsed, dict) else type(parsed).__name__
        raise FetchError(f"{label}: no `query` object (top-level keys: {keys}); first 300 chars: {data[:300]!r}")

    def entries(block: str):
        value = query.get(block)
        value = value.values() if isinstance(value, dict) else value if isinstance(value, list) else []
        return [e for e in value if isinstance(e, dict) and e.get("from") and e.get("to")]

    normalized = {str(e["from"]): str(e["to"]) for e in entries("normalized")}
    redirects = {str(e["from"]): (str(e["to"]), str(e["tofragment"]) if e.get("tofragment") else None)
                 for e in entries("redirects")}
    interwiki = {str(e.get("title")) for e in (query.get("interwiki") or []) if isinstance(e, dict)}
    pages = query.get("pages")
    pages = pages.values() if isinstance(pages, dict) else pages if isinstance(pages, list) else []
    existing = {str(p["title"]) for p in pages                        # formatversion 1 marks them with ""
                if isinstance(p, dict) and p.get("title") and "missing" not in p and "invalid" not in p}
    out: dict[str, dict] = {}
    for title in requested:
        target, fragment = title, None
        for _ in range(REDIRECT_MAX_HOPS):
            if target in normalized:
                target = normalized[target]
            elif target in redirects:
                target, fragment = redirects[target]
            else:
                break
        if target == title or target in interwiki or target not in existing:
            out[title] = {"target": title, "fragment": None}
        else:
            out[title] = {"target": target, "fragment": fragment}
    return out


def fetch_redirect_targets(titles: list[str], *, user_agent: str, label: str, pacer: Pacer
                           ) -> tuple[dict[str, dict], list[bytes]]:
    """({title: {"target", "fragment"}} for every unique title, the raw responses in request order)."""
    unique = list(dict.fromkeys(titles))
    targets: dict[str, dict] = {}
    responses: list[bytes] = []
    for batch in chunked(unique, REDIRECT_BATCH):
        pacer.wait()
        request_label = f"{label} [request {len(responses) + 1}, {len(batch)} titles]"
        status, data = http_fetch(redirects_url(batch), user_agent=user_agent, label=request_label,
                                  source=SOURCE_ENWIKI)
        if status != 200:
            raise FetchError(f"{request_label}: HTTP {status}")
        responses.append(data)
        targets.update(parse_redirects(data, batch, request_label))
    return targets, responses


def redirected_titles(targets: dict[str, dict]) -> list[tuple[str, str, str | None]]:
    """[(title, target, fragment)] of the titles that resolve to another page, in title order."""
    return [(t, r["target"], r.get("fragment")) for t, r in targets.items() if r["target"] != t]


# --------------------------------------------------------------------------
# Phase 4B-3d: Wikipedia Vital Articles (categories of the Talk: pages)
# --------------------------------------------------------------------------
def talk_title(title: str) -> str:
    return "Talk:" + clean_title(title)


def vital_url(talk_titles: list[str], cont: dict | None = None) -> str:
    """action=query&prop=categories for 1..50 Talk: titles (cllimit=max), with a `continue` block."""
    if not talk_titles or len(talk_titles) > VITAL_BATCH:
        raise DataError(f"a vital articles batch needs 1..{VITAL_BATCH} titles (got {len(talk_titles)})")
    if any(not str(t).strip() or "|" in str(t) for t in talk_titles):
        raise DataError("invalid title in batch (empty or containing '|')")
    params = {"action": "query", "prop": "categories", "titles": "|".join(talk_titles), "cllimit": "max",
              "redirects": "1", "format": "json", "formatversion": "2"}
    params.update({str(k): str(v) for k, v in (cont or {}).items()})
    return ENWIKI_API_URL + "?" + urllib.parse.urlencode(params)


def vital_level_of(category_title: str) -> int | None:
    """1..5 for `Category:Wikipedia level-N vital articles` (or `… in <topic>`), else None."""
    match = VITAL_CATEGORY_RE.match(str(category_title).strip())
    return int(match.group(1)) if match else None


def vital_bonus(level: int | None) -> int:
    """Level 1-3 -> 20, level 4 -> 10, level 5 -> 5, anything else -> 0."""
    return VITAL_BONUS.get(level or 0, 0)


def parse_vital(data: bytes, requested: list[str], label: str) -> tuple[dict[str, set[int]], dict | None]:
    """({requested Talk: title: vital levels seen in this response}, the `continue` block or None).

    Requested titles are followed through `normalized` and `redirects` to their page. An API `error`
    raises FetchError.
    """
    try:
        parsed = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise FetchError(f"{label}: response is not JSON — first 300 chars: {data[:300]!r}") from exc
    if isinstance(parsed, dict) and isinstance(parsed.get("error"), dict):
        error = parsed["error"]
        raise FetchError(f"{label}: API error {error.get('code')!r}: {error.get('info')!r}")
    query = parsed.get("query") if isinstance(parsed, dict) else None
    if not isinstance(query, dict):
        keys = ", ".join(sorted(parsed)) if isinstance(parsed, dict) else type(parsed).__name__
        raise FetchError(f"{label}: no `query` object (top-level keys: {keys}); first 300 chars: {data[:300]!r}")
    moves: dict[str, str] = {}
    for block in ("normalized", "redirects"):
        entries = query.get(block)
        entries = entries.values() if isinstance(entries, dict) else entries if isinstance(entries, list) else []
        for entry in entries:
            if isinstance(entry, dict) and entry.get("from") and entry.get("to"):
                moves[str(entry["from"])] = str(entry["to"])
    pages = query.get("pages")
    pages = pages.values() if isinstance(pages, dict) else pages if isinstance(pages, list) else []
    levels_by_page: dict[str, set[int]] = {}
    for page in pages:
        if not isinstance(page, dict) or not page.get("title"):
            continue
        found = levels_by_page.setdefault(str(page["title"]), set())
        for cat in page.get("categories") or []:
            level = vital_level_of(cat.get("title", "")) if isinstance(cat, dict) else None
            if level is not None:
                found.add(level)
    out: dict[str, set[int]] = {}
    for title in requested:
        target, hops = title, 0
        while target in moves and hops < 5:
            target, hops = moves[target], hops + 1
        out[title] = set(levels_by_page.get(target, set()))
    cont = parsed.get("continue")
    return out, (cont if isinstance(cont, dict) and cont else None)


def fetch_vital_levels(titles: list[str], *, user_agent: str, label: str, pacer: Pacer
                       ) -> tuple[dict[str, int], list[bytes]]:
    """({title: vital level 1..5, or 0 when not vital}, the raw responses in request order).

    50 Talk: titles per request; a `continue` block is followed (at most VITAL_MAX_CONTINUE rounds).
    The best (lowest) level wins when a page sits in several.
    """
    unique = list(dict.fromkeys(titles))
    levels: dict[str, int] = {}
    responses: list[bytes] = []
    for batch in chunked(unique, VITAL_BATCH):
        talk = [talk_title(t) for t in batch]
        found: dict[str, set[int]] = {t: set() for t in talk}
        cont: dict | None = None
        for rounds in range(VITAL_MAX_CONTINUE + 1):
            pacer.wait()
            request_label = f"{label} [request {len(responses) + 1}, {len(batch)} titles]"
            status, data = http_fetch(vital_url(talk, cont), user_agent=user_agent, label=request_label,
                                      source=SOURCE_ENWIKI)
            if status != 200:
                raise FetchError(f"{request_label}: HTTP {status}")
            responses.append(data)
            seen, cont = parse_vital(data, talk, request_label)
            for t, more in seen.items():
                found[t] |= more
            if cont is None:
                break
        else:
            raise FetchError(f"{label}: more than {VITAL_MAX_CONTINUE} `continue` rounds for one batch")
        for title, t in zip(batch, talk):
            levels[title] = min(found[t]) if found[t] else 0
    return levels, responses


# --------------------------------------------------------------------------
# Phase 4B-3d: score and overrides
# --------------------------------------------------------------------------
def popularity_scores(sitelinks_pct: list[float], medians: list[float | None], levels: list[int]) -> list[dict]:
    """Per item: {"pageviewsPercentile", "vitalBonus", "score100"} on the 0..100 scale.

    pageviewsPercentile = 100 x percentile rank of the median among the items that have one (ties share
    their average rank); an item without one uses 100 x its sitelinks percentile (None is reported).
    score100 = min(100, that percentile + vital bonus).
    """
    if not len(sitelinks_pct) == len(medians) == len(levels):
        raise DataError("popularity inputs differ in length")
    with_views = [i for i, m in enumerate(medians) if m is not None]
    pv: list[float | None] = [None] * len(medians)
    for i, rank in zip(with_views, percentile_ranks([medians[i] for i in with_views])):
        pv[i] = rank * 100
    out = []
    for i, fallback in enumerate(sitelinks_pct):
        base = pv[i] if pv[i] is not None else fallback * 100
        bonus = vital_bonus(levels[i])
        out.append({"pageviewsPercentile": pv[i], "vitalBonus": bonus, "score100": min(SCORE_MAX, base + bonus)})
    return out


def load_overrides(path: Path) -> dict[str, float]:
    """{key: 0..100} from data/fame_overrides.json; a missing file is {}; keys starting with "_" are comments.

    A key is a QID ("Q23572") or "category_id:item_id"; a value is a number 0..100. Anything else is a
    DataError (the run fails before writing).
    """
    if not path.exists():
        return {}
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise DataError(f"{path}: not valid JSON ({exc})") from exc
    if not isinstance(parsed, dict):
        raise DataError(f"{path}: the top level must be an object")
    out: dict[str, float] = {}
    for key, value in parsed.items():
        if key.startswith("_"):
            continue
        if not (QID_RE.match(key) or OVERRIDE_ITEM_KEY_RE.match(key)):
            raise DataError(f"{path}: key {key!r} is neither a QID nor 'category_id:item_id'")
        if (isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value)
                or not 0 <= value <= SCORE_MAX):
            raise DataError(f"{path}: {key!r} must be a number from 0 to 100 (is {value!r})")
        out[key] = float(value)
    return out


def override_for(overrides: dict[str, float], cid: str, item: dict) -> tuple[str, float] | None:
    """(key, 0..100) of the override for an item: "category_id:item_id" first, then the item's QID."""
    key = f"{cid}:{item.get('id')}"
    if key in overrides:
        return key, overrides[key]
    qid = item_qid(item)
    if qid and qid in overrides:
        return qid, overrides[qid]
    return None


def fame_from_score(score100: float) -> float:
    return round(min(SCORE_MAX, max(0.0, score100)) / SCORE_MAX, DECIMALS)


def enrich_category(data: dict, sitelinks: dict[str, int] | None, source: dict | None) -> dict:
    """A copy of the category with famePercentile on every item.

    sitelinks None = a category without QIDs: every item gets the neutral 0.5. Otherwise every item
    needs a QID with a sitelinks count (DataError if not). `source` replaces an earlier sitelinks
    entry of either source in `sources` (or is appended).
    """
    out = json.loads(json.dumps(data, ensure_ascii=False))
    items = out["items"]
    if sitelinks is None:
        for item in items:
            item[FIELD] = NEUTRAL_FAME
        return out
    counts = []
    for item in items:
        qid = item_qid(item)
        if qid is None:
            raise DataError(f"{out.get('id')}: item {item.get('id')!r} has no QID")
        if qid not in sitelinks:
            raise DataError(f"{out.get('id')}: no sitelinks row for {qid} ({item.get('label')!r})")
        counts.append(sitelinks[qid])
    for item, rank in zip(items, percentile_ranks(counts)):
        item[FIELD] = round(rank, DECIMALS)
    if source is not None:
        kept = [s for s in out.get("sources", []) if not str(s.get("name", "")).startswith(FAME_SOURCE_PREFIXES)]
        out["sources"] = kept + [source]
    return out


def enrich_category_by_title(data: dict, counts: dict[str, int], source: dict | None
                             ) -> tuple[dict, list[str]]:
    """(a copy of the category with famePercentile on every item, the labels left unmatched).

    Every item is looked up under item_title(); matched items are ranked by their sitelinks count among
    themselves, an unmatched item keeps the category median 0.5. More than MAX_UNMATCHED_SHARE unmatched
    items is a DataError. `source` replaces an earlier fame entry in `sources` (or is appended).
    """
    out = json.loads(json.dumps(data, ensure_ascii=False))
    items = out["items"]
    titles = [item_title(item) for item in items]
    matched = [i for i, title in enumerate(titles) if title in counts]
    unmatched = [str(items[i].get("label")) for i in range(len(items)) if titles[i] not in counts]
    if len(unmatched) > MAX_UNMATCHED_SHARE * len(items):
        raise DataError(f"{out.get('id')}: {len(unmatched)} of {len(items)} items have no enwiki title match "
                        f"(> {MAX_UNMATCHED_SHARE:.0%}): {', '.join(unmatched[:10])}")
    for item in items:
        item[FIELD] = NEUTRAL_FAME
    for i, rank in zip(matched, percentile_ranks([counts[titles[i]] for i in matched])):
        items[i][FIELD] = round(rank, DECIMALS)
    if source is not None:
        kept = [s for s in out.get("sources", []) if not str(s.get("name", "")).startswith(FAME_SOURCE_PREFIXES)]
        out["sources"] = kept + [source]
    return out, unmatched


def dump_category(data: dict) -> str:
    """The pool's file format: 2-space JSON, UTF-8 text, trailing newline."""
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def check_unchanged(before: dict, after: dict) -> None:
    """Only famePercentile (and the sitelinks source entry) may differ."""
    if [k for k in before if k != "sources"] != [k for k in after if k != "sources"]:
        raise DataError(f"{before.get('id')}: top-level keys changed")
    for key in before:
        if key not in ("items", "sources") and before[key] != after[key]:
            raise DataError(f"{before.get('id')}: `{key}` changed")
    if len(before["items"]) != len(after["items"]):
        raise DataError(f"{before.get('id')}: item count changed")
    for a, b in zip(before["items"], after["items"]):
        stripped = {k: v for k, v in b.items() if k != FIELD}
        original = {k: v for k, v in a.items() if k != FIELD}
        if stripped != original:
            raise DataError(f"{before.get('id')}: item {a.get('id')!r} changed")
        fame = b.get(FIELD)
        if not isinstance(fame, float) or not 0 <= fame <= 1:
            raise DataError(f"{before.get('id')}: item {a.get('id')!r} has no valid {FIELD}")


# --------------------------------------------------------------------------
# Run
# --------------------------------------------------------------------------
def _enwiki_map(parsed: dict, path: Path) -> dict[str, str] | None:
    """The `enwikiTitles` map of a cache (None when the cache predates Phase 4B-3d)."""
    titles = parsed.get("enwikiTitles")
    if titles is None:
        return None
    if not (isinstance(titles, dict) and all(isinstance(k, str) and isinstance(v, str) and v.strip()
                                             for k, v in titles.items())):
        raise FetchError(f"{path}: invalid `enwikiTitles` in the cache")
    return dict(titles)


def load_cache(path: Path) -> dict:
    """A per-category cache of either source as {source, sitelinks, redirects, enwiki, sha256, bytes, retrievedAt, requests}.

    Wikidata API: the JSON cache this script writes (format WIKIDATA_CACHE_FORMAT; a title category's
    cache, format TITLE_CACHE_FORMAT, is keyed by title and adds `mode: "titles"`, `qids` and `unmatched`).
    `enwiki` ({QID or title: English Wikipedia title}, Phase 4B-3d) is None for a cache written before
    4B-3d and for QLever.
    QLever: the raw SPARQL JSON response (+ <category>.meta.json with its retrieval time).
    """
    data = path.read_bytes()
    try:
        parsed = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise FetchError(f"{path}: cache is not JSON") from exc
    if isinstance(parsed, dict) and parsed.get("format") == TITLE_CACHE_FORMAT:
        sitelinks = parsed.get("sitelinks")
        qids = parsed.get("qids") or {}
        unmatched = parsed.get("unmatched") or []
        if not (isinstance(sitelinks, dict) and all(isinstance(t, str) and t and isinstance(n, int) and n >= 0
                                                     for t, n in sitelinks.items())):
            raise FetchError(f"{path}: invalid `sitelinks` in the title cache")
        if not (isinstance(unmatched, list) and all(isinstance(t, str) for t in unmatched)):
            raise FetchError(f"{path}: invalid `unmatched` in the title cache")
        for key in ("sha256", "retrievedAt"):
            if not isinstance(parsed.get(key), str) or not parsed[key]:
                raise FetchError(f"{path}: cache lacks `{key}`")
        return {"source": SOURCE_WIKIDATA, "mode": "titles", "sitelinks": sitelinks, "qids": dict(qids),
                "unmatched": list(unmatched), "redirects": {}, "enwiki": _enwiki_map(parsed, path),
                "sha256": parsed["sha256"],
                "bytes": int(parsed.get("bytes", 0)), "retrievedAt": parsed["retrievedAt"],
                "requests": int(parsed.get("requests", 0))}
    if isinstance(parsed, dict) and parsed.get("format") == WIKIDATA_CACHE_FORMAT:
        sitelinks = parsed.get("sitelinks")
        redirects = parsed.get("redirects") or {}
        if not (isinstance(sitelinks, dict) and all(QID_RE.match(q) and isinstance(n, int) and n >= 0
                                                     for q, n in sitelinks.items())):
            raise FetchError(f"{path}: invalid `sitelinks` in the cache")
        for key in ("sha256", "retrievedAt"):
            if not isinstance(parsed.get(key), str) or not parsed[key]:
                raise FetchError(f"{path}: cache lacks `{key}`")
        return {"source": SOURCE_WIKIDATA, "sitelinks": sitelinks, "redirects": dict(redirects),
                "enwiki": _enwiki_map(parsed, path), "sha256": parsed["sha256"], "bytes": int(parsed.get("bytes", 0)),
                "retrievedAt": parsed["retrievedAt"], "requests": int(parsed.get("requests", 0))}
    sitelinks = parse_sitelinks(data, str(path))
    retrieved = None
    meta_path = path.with_name(path.stem + ".meta.json")
    if meta_path.exists():
        retrieved = json.loads(meta_path.read_text(encoding="utf-8")).get("retrievedAt")
    return {"source": SOURCE_QLEVER, "sitelinks": sitelinks, "redirects": {}, "enwiki": None,
            "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data),
            "retrievedAt": retrieved or utc_now_iso(), "requests": 1}


def source_entry(cid: str, n_qids: int, cache: dict) -> dict:
    """The category's `sources` entry for its sitelinks requests (core fields only)."""
    if cache.get("mode") == "titles":
        name = f"{WIKIDATA_TITLE_SOURCE_PREFIX} ({cid}, {n_qids} items, {cache['requests']} requests)"
    elif cache["source"] == SOURCE_WIKIDATA:
        name = f"{WIKIDATA_SOURCE_PREFIX} ({cid}, {n_qids} items, {cache['requests']} requests)"
    else:
        name = f"{QLEVER_SOURCE_PREFIX} ({cid}, {n_qids} items)"
    return {"name": name, "url": SOURCES[cache["source"]]["url"], "retrievedAt": cache["retrievedAt"],
            "sha256": cache["sha256"], "bytes": cache["bytes"]}


def fetch_category(cid: str, qids: list[str], *, source: str, user_agent: str, offline_raw: Path | None,
                   raw_dir: Path, pacer: Pacer) -> tuple[dict[str, int], dict, dict]:
    """({QID: sitelinks}, sources entry, cache) for one category, from the network or an offline cache."""
    label = f"{SOURCES[source]['prefix']} ({cid}, {len(qids)} items)"
    if offline_raw is not None:
        cache = load_cache(offline_raw / f"{cid}.json")
    elif source == SOURCE_WIKIDATA:
        enwiki: dict[str, str] = {}
        sitelinks, redirects, responses = fetch_wikidata_sitelinks(qids, user_agent=user_agent, label=label,
                                                                   pacer=pacer, enwiki=enwiki)
        retrieved = utc_now_iso()
        cache = {"source": SOURCE_WIKIDATA, "sitelinks": sitelinks, "redirects": redirects, "enwiki": enwiki,
                 "sha256": responses_digest(responses), "bytes": sum(len(r) for r in responses),
                 "retrievedAt": retrieved, "requests": len(responses)}
        batch_dir = raw_dir / "wbgetentities"
        batch_dir.mkdir(parents=True, exist_ok=True)
        for n, data in enumerate(responses, 1):
            (batch_dir / f"{cid}-{n:02d}.json").write_bytes(data)
        document = {"format": WIKIDATA_CACHE_FORMAT, "endpoint": WIKIDATA_API_URL, "retrievedAt": retrieved,
                    "requests": len(responses), "sha256": cache["sha256"], "bytes": cache["bytes"],
                    "sitelinks": sitelinks, "redirects": redirects, "enwikiTitles": enwiki}
        (raw_dir / f"{cid}.json").write_text(json.dumps(document, indent=1, sort_keys=True, ensure_ascii=False) + "\n",
                                             encoding="utf-8")
        (raw_dir / f"{cid}.meta.json").write_text(json.dumps({"retrievedAt": retrieved}) + "\n", encoding="utf-8")
    else:
        pacer.wait()
        url = QLEVER_URL + "?" + urllib.parse.urlencode({"query": build_query(qids)})
        status, data = http_fetch(url, user_agent=user_agent, label=label, source=SOURCE_QLEVER)
        if status != 200:
            raise FetchError(f"{label}: HTTP {status}")
        retrieved = utc_now_iso()
        raw_dir.mkdir(parents=True, exist_ok=True)
        (raw_dir / f"{cid}.json").write_bytes(data)
        (raw_dir / f"{cid}.meta.json").write_text(json.dumps({"retrievedAt": retrieved}) + "\n", encoding="utf-8")
        cache = load_cache(raw_dir / f"{cid}.json")
    return cache["sitelinks"], source_entry(cid, len(qids), cache), cache


def fetch_title_category(cid: str, titles: list[str], *, user_agent: str, offline_raw: Path | None,
                         raw_dir: Path, pacer: Pacer) -> dict:
    """The title cache of one category (see load_cache), from the Wikidata API or an offline cache."""
    if offline_raw is not None:
        cache = load_cache(offline_raw / f"{cid}.json")
        if cache.get("mode") != "titles":
            raise FetchError(f"{offline_raw / (cid + '.json')}: not a title cache")
        return cache
    label = f"{WIKIDATA_TITLE_SOURCE_PREFIX} ({cid}, {len(titles)} items)"
    enwiki: dict[str, str] = {}
    counts, qids, unmatched, responses = fetch_title_sitelinks(titles, user_agent=user_agent, label=label,
                                                               pacer=pacer, enwiki=enwiki)
    retrieved = utc_now_iso()
    cache = {"source": SOURCE_WIKIDATA, "mode": "titles", "sitelinks": counts, "qids": qids,
             "unmatched": unmatched, "redirects": {}, "enwiki": enwiki, "sha256": responses_digest(responses),
             "bytes": sum(len(r) for r in responses), "retrievedAt": retrieved, "requests": len(responses)}
    batch_dir = raw_dir / "wbgetentities"
    batch_dir.mkdir(parents=True, exist_ok=True)
    for n, data in enumerate(responses, 1):
        (batch_dir / f"{cid}-{n:02d}.json").write_bytes(data)
    document = {"format": TITLE_CACHE_FORMAT, "endpoint": WIKIDATA_API_URL, "site": TITLE_SITE,
                "retrievedAt": retrieved, "requests": len(responses), "sha256": cache["sha256"],
                "bytes": cache["bytes"], "sitelinks": counts, "qids": qids, "unmatched": unmatched,
                "enwikiTitles": enwiki}
    (raw_dir / f"{cid}.json").write_text(json.dumps(document, indent=1, sort_keys=True, ensure_ascii=False) + "\n",
                                         encoding="utf-8")
    (raw_dir / f"{cid}.meta.json").write_text(json.dumps({"retrievedAt": retrieved}) + "\n", encoding="utf-8")
    return cache


def cached_covers(raw_dir: Path, cid: str, qids: list[str], source: str | None = None,
                  need_enwiki: bool = False) -> bool:
    """True when an earlier run's cache for `cid` (and its meta file) has a count for every QID.

    With `source`, the cache must also come from that source (a resumed run never mixes sources). For a
    title category, pass its titles: a title the earlier run left unmatched counts as covered. With
    `need_enwiki`, a cache written before Phase 4B-3d (no enwiki titles) does not count.
    """
    path, meta = raw_dir / f"{cid}.json", raw_dir / f"{cid}.meta.json"
    if not (path.is_file() and meta.is_file()):
        return False
    try:
        cache = load_cache(path)
    except (FetchError, OSError, ValueError):
        return False
    if source is not None and cache["source"] != source:
        return False
    if need_enwiki and cache.get("enwiki") is None:
        return False
    return all(q in cache["sitelinks"] or q in cache.get("unmatched", ()) for q in qids)


def _read_json(path: Path, label: str):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise FetchError(f"{path}: {label} cache is not JSON") from exc


def load_pageviews_cache(path: Path) -> dict:
    """{"window", "retrievedAt", "requests", "titles": {title: record}} of a <category>.pageviews.json."""
    parsed = _read_json(path, "pageviews")
    if not isinstance(parsed, dict) or parsed.get("format") != PAGEVIEWS_CACHE_FORMAT:
        raise FetchError(f"{path}: not a {PAGEVIEWS_CACHE_FORMAT} cache")
    window, titles = parsed.get("window"), parsed.get("titles")
    if not (isinstance(window, dict) and isinstance(window.get("months"), list)
            and isinstance(window.get("start"), str) and isinstance(window.get("end"), str)):
        raise FetchError(f"{path}: invalid `window`")
    if not isinstance(titles, dict):
        raise FetchError(f"{path}: invalid `titles`")
    for title, record in titles.items():
        views = record.get("views") if isinstance(record, dict) else None
        if not (isinstance(views, dict) and record.get("status") in (200, 404)
                and isinstance(record.get("sha256"), str) and all(isinstance(n, int) and n >= 0 for n in views.values())):
            raise FetchError(f"{path}: invalid record for {title!r}")
    if not isinstance(parsed.get("retrievedAt"), str) or not parsed["retrievedAt"]:
        raise FetchError(f"{path}: cache lacks `retrievedAt`")
    return {"window": window, "retrievedAt": parsed["retrievedAt"], "requests": int(parsed.get("requests", 0)),
            "titles": titles}


def pageviews_for_category(cid: str, titles: list[str], window: dict, *, user_agent: str,
                           offline_raw: Path | None, resume: bool, raw_dir: Path, pacer: RatePacer,
                           workers: int = PAGEVIEWS_WORKERS) -> dict:
    """{"window", "retrievedAt", "requests", "titles": {title: record}} for the unique titles of a category.

    --offline-raw: read DIR/<cid>.pageviews.json (its own window; it must cover every title).
    --resume: reuse the records of data/raw/fame/<cid>.pageviews.json with the same window; fetch the rest.
    """
    unique = list(dict.fromkeys(titles))
    name = f"{cid}.pageviews.json"
    if offline_raw is not None:
        cache = load_pageviews_cache(offline_raw / name)
        missing = [t for t in unique if t not in cache["titles"]]
        if missing:
            raise FetchError(f"{offline_raw / name}: no pageviews for {len(missing)} title(s): {', '.join(missing[:5])}")
        return cache
    reused: dict[str, dict] = {}
    previous = None
    if resume and (raw_dir / name).is_file():
        try:
            previous = load_pageviews_cache(raw_dir / name)
        except FetchError:
            previous = None
        if previous is not None and previous["window"].get("months") == window["months"]:
            reused = {t: previous["titles"][t] for t in unique if t in previous["titles"]}
    todo = [t for t in unique if t not in reused]
    if reused:
        print(f"  [cached] {cid}: reusing pageviews of {len(reused)}/{len(unique)} titles", flush=True)
    label = f"{PAGEVIEWS_SOURCE_PREFIX} ({cid})"
    fetched = fetch_pageviews(todo, window, user_agent=user_agent, label=label, pacer=pacer, workers=workers)
    records = {t: (reused.get(t) or fetched[t]) for t in unique}
    retrieved = utc_now_iso() if todo or previous is None else previous["retrievedAt"]
    requests = len(todo) + (previous["requests"] if reused and previous else 0)
    document = {"format": PAGEVIEWS_CACHE_FORMAT, "endpoint": PAGEVIEWS_API_URL, "window": window,
                "retrievedAt": retrieved, "requests": requests, "titles": records}
    raw_dir.mkdir(parents=True, exist_ok=True)
    (raw_dir / name).write_text(json.dumps(document, indent=1, sort_keys=True, ensure_ascii=False) + "\n",
                                encoding="utf-8")
    return {"window": window, "retrievedAt": retrieved, "requests": requests, "titles": records}


def load_redirects_cache(path: Path) -> dict:
    """{"targets": {title: {"target", "fragment"}}, "sha256", "bytes", "retrievedAt", "requests"} of a
    <category>.redirects.json."""
    parsed = _read_json(path, "redirects")
    if not isinstance(parsed, dict) or parsed.get("format") != REDIRECTS_CACHE_FORMAT:
        raise FetchError(f"{path}: not a {REDIRECTS_CACHE_FORMAT} cache")
    targets = parsed.get("targets")
    if not (isinstance(targets, dict) and all(
            isinstance(r, dict) and isinstance(r.get("target"), str) and r["target"].strip()
            and (r.get("fragment") is None or isinstance(r.get("fragment"), str)) for r in targets.values())):
        raise FetchError(f"{path}: invalid `targets`")
    for key in ("sha256", "retrievedAt"):
        if not isinstance(parsed.get(key), str) or not parsed[key]:
            raise FetchError(f"{path}: cache lacks `{key}`")
    return {"targets": {t: {"target": r["target"], "fragment": r.get("fragment")} for t, r in targets.items()},
            "sha256": parsed["sha256"], "bytes": int(parsed.get("bytes", 0)),
            "retrievedAt": parsed["retrievedAt"], "requests": int(parsed.get("requests", 0))}


def redirects_for_category(cid: str, titles: list[str], *, user_agent: str, offline_raw: Path | None,
                           resume: bool, raw_dir: Path, pacer: Pacer) -> dict | None:
    """The redirects cache of a category (see load_redirects_cache), from the network or a cache covering
    every title. --offline-raw without DIR/<cid>.redirects.json (caches of a run before Phase 4B-3f): None,
    the titles are then used as they are."""
    unique = list(dict.fromkeys(titles))
    name = f"{cid}.redirects.json"
    if offline_raw is not None:
        if not (offline_raw / name).is_file():
            print(f"  [offline] {cid}: no {name}; enwiki titles are used unresolved", flush=True)
            return None
        cache = load_redirects_cache(offline_raw / name)
        if not all(t in cache["targets"] for t in unique):
            raise FetchError(f"{offline_raw / name}: does not cover every title")
        return cache
    if resume and (raw_dir / name).is_file():
        try:
            cache = load_redirects_cache(raw_dir / name)
        except FetchError:
            cache = None
        if cache is not None and all(t in cache["targets"] for t in unique):
            print(f"  [cached] {cid}: reusing {raw_dir / name}", flush=True)
            return cache
    targets, responses = fetch_redirect_targets(unique, user_agent=user_agent,
                                                label=f"{REDIRECTS_SOURCE_PREFIX} ({cid})", pacer=pacer)
    cache = {"targets": targets, "sha256": responses_digest(responses), "bytes": sum(len(r) for r in responses),
             "retrievedAt": utc_now_iso(), "requests": len(responses)}
    raw_dir.mkdir(parents=True, exist_ok=True)
    (raw_dir / name).write_text(json.dumps(dict(cache, format=REDIRECTS_CACHE_FORMAT, endpoint=ENWIKI_API_URL),
                                           indent=1, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
    return cache


def load_vital_cache(path: Path) -> dict:
    """{"levels": {title: 0..5}, "sha256", "bytes", "retrievedAt", "requests"} of a <category>.vital.json."""
    parsed = _read_json(path, "vital")
    if not isinstance(parsed, dict) or parsed.get("format") != VITAL_CACHE_FORMAT:
        raise FetchError(f"{path}: not a {VITAL_CACHE_FORMAT} cache")
    levels = parsed.get("levels")
    if not (isinstance(levels, dict) and all(isinstance(n, int) and not isinstance(n, bool) and 0 <= n <= 5
                                             for n in levels.values())):
        raise FetchError(f"{path}: invalid `levels`")
    for key in ("sha256", "retrievedAt"):
        if not isinstance(parsed.get(key), str) or not parsed[key]:
            raise FetchError(f"{path}: cache lacks `{key}`")
    return {"levels": levels, "sha256": parsed["sha256"], "bytes": int(parsed.get("bytes", 0)),
            "retrievedAt": parsed["retrievedAt"], "requests": int(parsed.get("requests", 0))}


def vital_for_category(cid: str, titles: list[str], *, user_agent: str, offline_raw: Path | None, resume: bool,
                       raw_dir: Path, pacer: Pacer) -> dict:
    """The vital cache of a category (see load_vital_cache), from the network or a cache covering every title."""
    unique = list(dict.fromkeys(titles))
    name = f"{cid}.vital.json"
    for folder, allowed in ((offline_raw, True), (raw_dir if resume else None, False)):
        if folder is None:
            continue
        try:
            cache = load_vital_cache(folder / name)
        except (FetchError, OSError):
            if allowed:
                raise
            continue
        if all(t in cache["levels"] for t in unique):
            if not allowed:
                print(f"  [cached] {cid}: reusing {folder / name}", flush=True)
            return cache
        if allowed:
            raise FetchError(f"{folder / name}: does not cover every title")
    levels, responses = fetch_vital_levels(unique, user_agent=user_agent, label=f"{VITAL_SOURCE_PREFIX} ({cid})",
                                           pacer=pacer)
    cache = {"levels": levels, "sha256": responses_digest(responses), "bytes": sum(len(r) for r in responses),
             "retrievedAt": utc_now_iso(), "requests": len(responses)}
    raw_dir.mkdir(parents=True, exist_ok=True)
    (raw_dir / name).write_text(json.dumps(dict(cache, format=VITAL_CACHE_FORMAT, endpoint=ENWIKI_API_URL),
                                           indent=1, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
    return cache


def popularity_report_lines(rows: list[dict], popularity: dict) -> list[str]:
    """The Phase 4B-3d section of the fame report: formula, coverage per category, overrides."""
    window = popularity.get("window")
    lines = ["", "## Popularity layer (Phase 4B-3d)", "",
             f"- Mode: `{popularity['mode']}`"
             + (f"; pageviews window {window_label(window)} (12 complete months, `user` agent, median of the "
                "monthly views)" if window else "") + ".",
             "- `score100 = min(100, pageviews_percentile + vital_bonus)`; `famePercentile = round(score100 / 100, 4)`. "
             "pageviews_percentile = in-category percentile (0-100, ties share their average rank) of the 12-month "
             "median; without an enwiki title or pageviews (404) the item's sitelinks percentile stands in.",
             "- Vital Articles bonus: level 1-3 +20, level 4 +10, level 5 +5.",
             "- Redirects (Phase 4B-3f): every enwiki title is resolved first (`action=query&redirects=1`, 50 titles "
             "per request); pageviews and the Vital Articles lookup use the target article's title.",
             f"- Overrides (`{popularity.get('overridesFile', 'data/fame_overrides.json')}`) are applied last "
             "(value / 100).", "",
             "| Category | Items | enwiki titles | Pageviews | Fallback (sitelinks) | Vital 1-3 / 4 / 5 | Overrides |",
             "|---|---:|---:|---:|---:|---|---:|"]
    for r in rows:
        pop = r.get("popularity")
        if pop is None:
            continue
        lines.append(f"| {r['id']} | {r['n']} | {pop['titles']} | {pop['withViews']} | {pop['fallback']} | "
                     f"{pop['vital13']} / {pop['vital4']} / {pop['vital5']} | {pop['overrides']} |")
    lines += ["", redirect_summary_line(rows)]
    redirected = [r for r in rows if (r.get("popularity") or {}).get("redirects")]
    if redirected:
        lines += ["", "## Redirected enwiki titles (Phase 4B-3f: pageviews of the target)", ""]
        for r in redirected:
            pairs = r["popularity"]["redirects"]
            shown = ", ".join(redirect_label(t, target, fragment) for t, target, fragment in pairs[:REDIRECT_EXAMPLES])
            more = f" (and {len(pairs) - REDIRECT_EXAMPLES} more)" if len(pairs) > REDIRECT_EXAMPLES else ""
            lines.append(f"- **{r['id']}** — {len(pairs)}: {shown}{more}")
    unused = popularity.get("unused") or []
    lines += ["", f"- Overrides applied to no item (no match, or a `category_id:item_id` key took precedence): "
                  f"{', '.join(unused) if unused else 'none'}."]
    lines += ["", "## Most and least known (famePercentile)", ""]
    for r in rows:
        pop = r.get("popularity")
        if pop is None or r["neutral"]:
            continue
        ranked = sorted(zip(pop["fame"], r["labels"]), key=lambda t: (-t[0], t[1]))
        top = ", ".join(f"{label} ({fame:.2f})" for fame, label in ranked[:3])
        low = ", ".join(f"{label} ({fame:.2f})" for fame, label in ranked[-3:])
        lines.append(f"- **{r['id']}** — most: {top}; least: {low}")
    return lines


def redirect_label(title: str, target: str, fragment: str | None) -> str:
    """"Taiwan Island → Taiwan" (a redirect to a section: "A → B#Section")."""
    return f"{title} → {target}" + (f"#{fragment}" if fragment else "")


def redirect_summary_line(rows: list[dict]) -> str:
    """One line: how many items were read under their redirect target, with up to 5 examples."""
    pops = [r["popularity"] for r in rows if r.get("popularity")]
    items = sum(p.get("redirected", 0) for p in pops)
    pairs = [pair for p in pops for pair in p.get("redirects") or []]
    sections = sum(1 for _, _, fragment in pairs if fragment)
    examples = ", ".join(redirect_label(*pair) for pair in pairs[:REDIRECT_EXAMPLES])
    return (f"- Redirects resolved (Phase 4B-3f): {items} item(s) in {sum(1 for p in pops if p.get('redirected'))} "
            f"categories ({len(pairs)} unique enwiki titles, {sections} to a section) were read under their target "
            f"title" + (f" — e.g. {examples}." if examples else "."))


def write_report(path: Path, rows: list[dict], generated_at: str, popularity: dict | None = None) -> None:
    lines = [
        "# SixUp — Fame enrichment report (Phase 4B-3b / 4B-3c / 4B-3d / 4B-3f)", "",
        f"- Generator: `{GENERATOR}`; generated {generated_at}.",
        "- Field: `famePercentile` = in-category percentile rank of Wikidata sitelinks "
        "(`len(sitelinks)` from the Wikidata API `wbgetentities`, or `wikibase:sitelinks` via QLever); "
        "ties share their average rank; 1 = most known.",
        "- Redirected QIDs count the sitelinks of their target entity.",
        f"- Country categories without QIDs ({', '.join(sorted(TITLE_CATEGORIES))}) are looked up by "
        "English Wikipedia title (`sites=enwiki&titles=…`, label or alias); an unmatched title keeps the "
        "category median 0.5.",
        "- Any other category without QIDs gets the neutral 0.5 for every item.", "",
        "## Categories", "",
        "| Category | Items | Source | Requests | Redirects | Sitelinks min / median / max | sha256 |",
        "|---|---:|---|---:|---:|---|---|",
    ]
    for r in rows:
        if r["neutral"]:
            lines.append(f"| {r['id']} | {r['n']} | neutral 0.5 (no QIDs) | — | — | — | — |")
        else:
            c = sorted(n for n in r["counts"] if n is not None)
            label = SOURCES[r["source"]]["label"] + (" (enwiki titles)" if r.get("mode") == "titles" else "")
            lines.append(f"| {r['id']} | {r['n']} | {label} | {r['requests']} | "
                         f"{len(r['redirects'])} | {c[0]} / {c[len(c) // 2]} / {c[-1]} | `{r['sha256']}` |")
    redirected = [(r["id"], q, t) for r in rows if not r["neutral"] for q, t in sorted(r["redirects"].items())]
    if redirected:
        lines += ["", "## Redirected QIDs (counted under their target)", ""]
        lines += [f"- {cid}: {q} → {t}" for cid, q, t in redirected]
    titled = [r for r in rows if r.get("mode") == "titles"]
    if titled:
        lines += ["", "## Title lookups (categories without QIDs)", ""]
        for r in titled:
            matched = sum(1 for n in r["counts"] if n is not None)
            aliases = ", ".join(f"{label} → {title}" for label, title in r["aliases"]) or "none"
            lines.append(f"- **{r['id']}** — matched {matched}/{r['n']}; aliases: {aliases}; "
                         f"unmatched (median 0.5): {', '.join(r['unmatched']) or 'none'}")
    lines += ["", "## Most and least known (by sitelinks)", ""]
    for r in rows:
        if r["neutral"]:
            continue
        ranked = sorted(((n, label) for n, label in zip(r["counts"], r["labels"]) if n is not None),
                        key=lambda t: (-t[0], t[1]))
        top = ", ".join(f"{label} ({n})" for n, label in ranked[:3])
        low = ", ".join(f"{label} ({n})" for n, label in ranked[-3:])
        lines.append(f"- **{r['id']}** — most: {top}; least: {low}")
    if popularity is not None:
        lines += popularity_report_lines(rows, popularity)
    lines.append("")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


def month_label(key: str) -> str:
    return f"{key[:4]}-{key[4:]}"


def window_label(window: dict) -> str:
    return f"{month_label(window['months'][0])}..{month_label(window['months'][-1])}"


def popularity_sources(cid: str, unique_titles: list[str], pv: dict, vital: dict,
                       redirects: dict | None = None, enwiki_titles: list[str] | None = None) -> list[dict]:
    """The `sources` entries of the redirects (4B-3f), pageviews and vital articles requests of one category.

    unique_titles are the titles pageviews and vital articles were read for (the redirect targets);
    enwiki_titles the unique enwiki titles of the items, as resolved by `redirects` (None: no resolution).
    """
    records = pv["titles"]
    with_data = sum(1 for t in unique_titles if records[t]["views"])
    entries: list[dict] = []
    if redirects is not None:
        names = enwiki_titles or []
        moved = sum(1 for t in names if redirects["targets"][t]["target"] != t)
        entries.append({
            "name": f"{REDIRECTS_SOURCE_PREFIX} ({cid}, {len(names)} titles, {moved} redirected, "
                    f"{redirects['requests']} requests)",
            "url": ENWIKI_API_URL, "retrievedAt": redirects["retrievedAt"], "sha256": redirects["sha256"],
            "bytes": redirects["bytes"]})
    return entries + [
        {"name": f"{PAGEVIEWS_SOURCE_PREFIX} ({cid}, {len(unique_titles)} titles, {window_label(pv['window'])}, "
                 f"{with_data} with data)",
         "url": PAGEVIEWS_API_URL, "retrievedAt": pv["retrievedAt"],
         "sha256": pageviews_digest(unique_titles, records),
         "bytes": sum(int(records[t].get("bytes", 0)) for t in unique_titles)},
        {"name": f"{VITAL_SOURCE_PREFIX} ({cid}, {len(unique_titles)} titles, {vital['requests']} requests)",
         "url": ENWIKI_API_URL, "retrievedAt": vital["retrievedAt"], "sha256": vital["sha256"],
         "bytes": vital["bytes"]},
    ]


def write_components(path: Path, categories: list[dict], *, window: dict | None, mode: str, generated_at: str) -> None:
    """data/raw/fame/components.json: every item's inputs and result, for scripts/audit_fame.py."""
    document = {"format": COMPONENTS_FORMAT, "generator": GENERATOR, "generatedAt": generated_at, "mode": mode,
                "window": window, "categories": categories}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(document, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--source", choices=SITELINK_SOURCES, default=DEFAULT_SOURCE,
                        help="wikidata = official Wikidata API wbgetentities (default); qlever = QLever SPARQL")
    parser.add_argument("--offline-raw", type=Path, default=None)
    parser.add_argument("--user-agent", default=USER_AGENT)
    parser.add_argument("--resume", action="store_true",
                        help="reuse the caches in data/raw/fame/ of an earlier run (same source, same window)")
    parser.add_argument("--sitelinks-only", action="store_true",
                        help="skip pageviews and vital articles (the 4B-3c sitelinks ranking; overrides still apply)")
    parser.add_argument("--as-of", type=dt.date.fromisoformat, default=None,
                        help="pageviews window = the 12 complete months before this date (default: today, UTC)")
    parser.add_argument("--overrides", type=Path, default=None,
                        help="override file (default: data/fame_overrides.json under --root)")
    args = parser.parse_args(argv)
    folder = args.root / "data" / "categories"
    files = sorted(folder.glob("*.json"))
    if not files:
        print(f"FAILED: no category files in {folder}", file=sys.stderr)
        return 1
    raw_dir = args.root / "data" / "raw" / "fame"
    pacer = Pacer(SOURCES[args.source]["pause"])
    pv_pacer = RatePacer(PAGEVIEWS_INTERVAL_S)
    vital_pacer = Pacer(SOURCES[SOURCE_ENWIKI]["pause"])
    redirect_pacer = Pacer(SOURCES[SOURCE_ENWIKI]["pause"])
    window = pageviews_window(args.as_of or dt.datetime.now(dt.timezone.utc).date())
    overrides_path = args.overrides or args.root / OVERRIDES_PATH
    outputs: list[tuple[Path, str]] = []
    rows = []
    components: list[dict] = []
    used_overrides: set[str] = set()
    vital_checked = vital_found = 0
    used_window: dict | None = None
    try:
        overrides = load_overrides(overrides_path)
        for path in files:
            data = json.loads(path.read_text(encoding="utf-8"))
            cid = data["id"]
            qids = [item_qid(item) for item in data["items"]]
            if not any(qids) and cid in TITLE_CATEGORIES and args.source == SOURCE_WIKIDATA:
                titles = [item_title(item) for item in data["items"]]
                unique = list(dict.fromkeys(titles))
                offline = args.offline_raw
                if offline is None and args.resume and cached_covers(raw_dir, cid, unique, args.source,
                                                                     need_enwiki=not args.sitelinks_only):
                    offline = raw_dir
                    print(f"  [cached] {cid}: reusing {raw_dir / (cid + '.json')}", flush=True)
                cache = fetch_title_category(cid, unique, user_agent=args.user_agent, offline_raw=offline,
                                             raw_dir=raw_dir, pacer=pacer)
                source = source_entry(cid, len(titles), cache)
                enriched, unmatched = enrich_category_by_title(data, cache["sitelinks"], source)
                enwiki = [(cache.get("enwiki") or {}).get(t) for t in titles]
                counts = [cache["sitelinks"].get(t) for t in titles]
                rows.append({"id": cid, "n": len(titles), "neutral": False, "mode": "titles",
                             "sha256": source["sha256"], "source": cache["source"], "requests": cache["requests"],
                             "redirects": {}, "counts": counts,
                             "labels": [item["label"] for item in data["items"]], "unmatched": unmatched,
                             "aliases": [(item["label"], t) for item, t in zip(data["items"], titles)
                                         if t != clean_title(item["label"])]})
            elif not any(qids):
                if cid in TITLE_CATEGORIES:
                    print(f"  [neutral] {cid}: title lookups need --source wikidata; every item gets 0.5", flush=True)
                enriched = enrich_category(data, None, None)
                enwiki, counts = [None] * len(qids), [None] * len(qids)
                rows.append({"id": cid, "n": len(qids), "neutral": True})
            else:
                unique = list(dict.fromkeys(q for q in qids if q))
                offline = args.offline_raw
                if offline is None and args.resume and cached_covers(
                        raw_dir, cid, unique, args.source,
                        need_enwiki=not args.sitelinks_only and args.source == SOURCE_WIKIDATA):
                    offline = raw_dir
                    print(f"  [cached] {cid}: reusing {raw_dir / (cid + '.json')}", flush=True)
                sitelinks, source, cache = fetch_category(cid, unique, source=args.source, user_agent=args.user_agent,
                                                          offline_raw=offline, raw_dir=raw_dir, pacer=pacer)
                enriched = enrich_category(data, sitelinks, source)
                enwiki = [(cache.get("enwiki") or {}).get(q) for q in qids]
                counts = [sitelinks[q] for q in qids]
                rows.append({"id": cid, "n": len(qids), "neutral": False, "sha256": source["sha256"],
                             "source": cache["source"], "requests": cache["requests"],
                             "redirects": {q: t for q, t in cache["redirects"].items() if q in unique},
                             "counts": counts, "labels": [item["label"] for item in data["items"]]})

            # Phase 4B-3d: pageviews + vital articles, then the overrides
            items = enriched["items"]
            sitelinks_pct = [item[FIELD] for item in items]
            n = len(items)
            medians: list[float | None] = [None] * n
            levels = [0] * n
            present = list(dict.fromkeys(t for t in enwiki if t))
            pv_with_data = 0
            canonical: list[str | None] = list(enwiki)
            moved: list[tuple[str, str, str | None]] = []
            if present and not args.sitelinks_only:
                # Phase 4B-3f: resolve redirects first; pageviews and vital articles use the target title
                redirects = redirects_for_category(cid, present, user_agent=args.user_agent,
                                                   offline_raw=args.offline_raw, resume=args.resume,
                                                   raw_dir=raw_dir, pacer=redirect_pacer)
                target_of = ({t: redirects["targets"][t]["target"] for t in present} if redirects is not None
                             else {t: t for t in present})
                canonical = [target_of[t] if t else None for t in enwiki]
                if redirects is not None:
                    moved = redirected_titles({t: redirects["targets"][t] for t in present})
                targets = list(dict.fromkeys(target_of[t] for t in present))
                pv = pageviews_for_category(cid, targets, window, user_agent=args.user_agent,
                                            offline_raw=args.offline_raw, resume=args.resume, raw_dir=raw_dir,
                                            pacer=pv_pacer)
                used_window = pv["window"]
                medians = [median_views(pv["titles"][t]["views"]) if t else None for t in canonical]
                pv_with_data = sum(1 for t in targets if pv["titles"][t]["views"])
                vital = vital_for_category(cid, targets, user_agent=args.user_agent, offline_raw=args.offline_raw,
                                           resume=args.resume, raw_dir=raw_dir, pacer=vital_pacer)
                levels = [vital["levels"][t] if t else 0 for t in canonical]
                vital_checked += len(targets)
                vital_found += sum(1 for t in targets if vital["levels"][t])
                enriched["sources"] = list(enriched.get("sources", [])) + popularity_sources(
                    cid, targets, pv, vital, redirects, present)
            scores = popularity_scores(sitelinks_pct, medians, levels)
            comp_items = []
            applied = 0
            for item, title, target, count, slp, median, level, score in zip(
                    items, enwiki, canonical, counts, sitelinks_pct, medians, levels, scores):
                override = override_for(overrides, cid, item)
                if override is not None:
                    used_overrides.add(override[0])
                    applied += 1
                    fame = fame_from_score(override[1])
                elif score["pageviewsPercentile"] is None and score["vitalBonus"] == 0:
                    fame = slp                                   # nothing to add: the sitelinks percentile as is
                else:
                    fame = fame_from_score(score["score100"])
                item[FIELD] = fame
                comp_items.append({
                    "id": item.get("id"), "label": item.get("label"), "qid": item_qid(item), "enwikiTitle": title,
                    "pageviewsTitle": target,
                    "sitelinks": count, "sitelinksPercentile": slp, "pageviewsMedian": median,
                    "pageviewsPercentile": None if score["pageviewsPercentile"] is None
                    else round(score["pageviewsPercentile"], 2),
                    "vitalLevel": level, "vitalBonus": score["vitalBonus"], "score100": round(score["score100"], 2),
                    "override": None if override is None else {"key": override[0], "value": override[1]},
                    "famePercentile": fame})
            components.append({"id": cid, "title": data.get("title", cid), "items": comp_items})
            rows[-1]["popularity"] = {
                "titles": sum(1 for t in enwiki if t), "withViews": sum(1 for m in medians if m is not None),
                "uniqueWithViews": pv_with_data, "fallback": sum(1 for m in medians if m is None),
                "vital13": sum(1 for lv in levels if 1 <= lv <= 3), "vital4": levels.count(4),
                "vital5": levels.count(5), "overrides": applied,
                "redirected": sum(1 for t, c in zip(enwiki, canonical) if t and c != t), "redirects": moved,
                "fame": [item[FIELD] for item in items]}
            check_unchanged(data, enriched)
            outputs.append((path, dump_category(enriched)))
        if vital_checked >= VITAL_MIN_TITLES_FOR_GUARD and vital_found == 0:
            raise DataError(f"no vital article among {vital_checked} Talk: pages — have the "
                            "'Wikipedia level-N vital articles' categories been renamed?")
    except (FetchError, DataError, OSError, KeyError, ValueError) as exc:
        print(f"FAILED (nothing written): {exc}", file=sys.stderr)
        return 1
    for path, text in outputs:                      # fail-fast: write only after every category passed
        path.write_text(text, encoding="utf-8")
    generated = utc_now_iso()
    unused = sorted(set(overrides) - used_overrides)
    mode = "sitelinks-only" if args.sitelinks_only or used_window is None else "pageviews+vital"
    write_report(args.root / "data" / "reports" / "fame-report.md", rows, generated,
                 popularity={"mode": mode, "window": used_window, "unused": unused,
                             "overridesFile": str(overrides_path.relative_to(args.root))
                             if overrides_path.is_relative_to(args.root) else str(overrides_path)})
    write_components(raw_dir / "components.json", components, window=used_window, mode=mode, generated_at=generated)
    for key in unused:
        print(f"  [warn] override {key!r} was applied to no item", flush=True)
    enriched_count = sum(1 for r in rows if not r["neutral"])
    unmatched_count = sum(len(r.get("unmatched", [])) for r in rows)
    redirected_count = sum((r.get("popularity") or {}).get("redirected", 0) for r in rows)
    if mode != "sitelinks-only":
        print(redirect_summary_line(rows), flush=True)
    print(f"PASSED: {len(rows)} categories ({enriched_count} by sitelinks, {len(rows) - enriched_count} neutral, "
          f"{unmatched_count} unmatched title(s) at 0.5; mode {mode}; {len(used_overrides)} override(s); "
          f"{redirected_count} item(s) read under their redirect target; {pacer.requests} sitelinks, "
          f"{redirect_pacer.requests} redirects, {pv_pacer.requests} pageviews and {vital_pacer.requests} vital "
          "requests); "
          "now run scripts/validate_data_pool.py and scripts/audit_fame.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
