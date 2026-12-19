#!/usr/bin/env python3
"""SixUp - Phase 4B-3 / 4B-3b / 4B-3c: fame enrichment of the verified data pool.

Adds `famePercentile` (0..1, 1 = most famous) to every item of every data/categories/*.json file,
for the difficulty layer of the game engine (src/engine/difficulty.js, docs/game-rules.md §7).

Rules (docs/data-pipeline-standards.md):
  * Python standard library only (urllib.request, json, time). Two sources, one at a time:
      --source wikidata (default, Phase 4B-3b): the official Wikidata Action API
          https://www.wikidata.org/w/api.php?action=wbgetentities&ids=Q1|Q2|…&props=sitelinks&format=json
          at most 50 QIDs per request, ~0.25 s between requests, a descriptive User-Agent
          (Wikidata API policy). Only www.wikidata.org is contacted.
      --source qlever: the earlier QLever SPARQL path (one flat `VALUES` query per category,
          <= 150 QIDs, 1.5 s between queries). Only qlever.dev is contacted.
    en.wikipedia.org and query.wikidata.org are never contacted; the host allow-list is checked on
    redirects too.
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
    en.wikipedia on its side; this script still contacts www.wikidata.org only). Fame = len(sitelinks)
    of the matched item, ranked like every other category. A title that still has no match keeps the
    category median 0.5 (listed in the report); more than MAX_UNMATCHED_SHARE unmatched items fail.
  * famePercentile = in-category percentile rank of the sitelinks count: rank / (n - 1) with
    0-based ranks of the ascending order; equal counts share their average rank; one item -> 0.5.
    Rounded to 4 decimals.
  * Any other category without QIDs (and the title categories with --source qlever) gets the neutral
    0.5 for every item.
  * Nothing else changes: no item is added, removed or reordered and no value, label or display text
    is touched. Each enriched category gets one `sources` entry for its sitelinks requests (replacing an
    earlier fame entry of either source on a re-run). Raw responses and a per-category cache go to
    data/raw/fame/ (git-ignored); data/reports/fame-report.md lists the digests, counts, redirects and
    the most / least known items per category.
  * Fail-fast: if any request fails or any QID has no sitelinks count, no category file is written.

After a run (or after any pool builder rewrote a category file) run:
  python scripts/enrich_fame.py           # (again) — the pool builders do not keep famePercentile
  python scripts/validate_data_pool.py    # refreshes data/manifest.json (sha256 of every file)
The validator blocks the manifest while only some files carry famePercentile (schema drift).
The GitHub Actions workflow .github/workflows/enrich-fame.yml runs both, then every test.

Usage:
  python scripts/enrich_fame.py [--root PATH] [--source wikidata|qlever] [--offline-raw DIR]
                                [--user-agent TEXT] [--resume]
    --offline-raw DIR  read the per-category caches from DIR/<category>.json instead of the network
                       (e.g. data/raw/fame from an earlier run, either source); same output, no network call.
    --resume           request only the categories whose data/raw/fame/<category>.json (from an earlier,
                       interrupted run of the same source) is missing or lacks a QID; reuse the others.
"""

from __future__ import annotations

import argparse
import datetime as dt
import email.utils
import hashlib
import http.client
import json
import re
import socket
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPT_VERSION = "1.2.0"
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

BLOCKED_HOSTS = frozenset({"en.wikipedia.org", "query.wikidata.org"})

QID_RE = re.compile(r"^Q[1-9]\d*$")
SOURCE_REF_QID_RE = re.compile(r"\bWikidata (Q[1-9]\d*)\b")
WIKIDATA_SOURCE_PREFIX = "Wikidata API wbgetentities: sitelinks for famePercentile"
QLEVER_SOURCE_PREFIX = "QLever Wikidata SPARQL: sitelinks for famePercentile"
WIKIDATA_TITLE_SOURCE_PREFIX = "Wikidata API wbgetentities (enwiki titles): sitelinks for famePercentile"
FAME_SOURCE_PREFIXES = (WIKIDATA_SOURCE_PREFIX, WIKIDATA_TITLE_SOURCE_PREFIX, QLEVER_SOURCE_PREFIX)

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
# the longest Retry-After that is waited out, and the pause between two requests.
SOURCES = {
    SOURCE_WIKIDATA: {"hosts": frozenset({"www.wikidata.org"}), "url": WIKIDATA_API_URL,
                      "accept": "application/json", "timeout": 60, "max_wait": 120, "pause": 0.25,
                      "prefix": WIKIDATA_SOURCE_PREFIX, "label": "Wikidata API sitelinks"},
    SOURCE_QLEVER: {"hosts": frozenset({"qlever.dev"}), "url": QLEVER_URL,
                    "accept": "application/sparql-results+json", "timeout": 25, "max_wait": 35, "pause": 1.5,
                    "prefix": QLEVER_SOURCE_PREFIX, "label": "QLever sitelinks"},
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


def http_fetch(url: str, *, user_agent: str, label: str, source: str = DEFAULT_SOURCE) -> tuple[int, bytes]:
    """GET with a per-request time limit and at most HTTP_MAX_ATTEMPTS attempts.

    429 / 5xx (and 408 / 425, network errors): wait `Retry-After` (+1 s) when the server names a wait,
    else the exponential backoff, and try again; a wait above the source's maximum fails fast.
    Any other HTTP error fails at once.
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
                print(f"  [ok] {label} (HTTP {status}, {time.monotonic() - started:.1f} s)", flush=True)
                return status, b"".join(chunks)
        except urllib.error.HTTPError as exc:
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


def parse_wbgetentities(data: bytes, requested: list[str], label: str
                        ) -> tuple[dict[str, int], dict[str, str], dict[str, str]]:
    """(sitelinks, redirects, unresolved) for the requested QIDs of one wbgetentities response.

    sitelinks:  {requested QID: len(entity.sitelinks)} — for a redirect, the target entity's count.
    redirects:  {requested QID: target QID} for every redirected QID.
    unresolved: {requested QID: target QID} for redirects returned without sitelinks (fetch the target).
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
        elif target != qid:
            unresolved[qid] = target
    return sitelinks, redirects, unresolved


def fetch_wikidata_sitelinks(qids: list[str], *, user_agent: str, label: str, pacer: Pacer
                             ) -> tuple[dict[str, int], dict[str, str], list[bytes]]:
    """Sitelinks counts of `qids` from wbgetentities, 50 QIDs per request, redirects followed.

    Returns ({QID: sitelinks}, {QID: redirect target}, the raw responses in request order).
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
            counts, moved, unresolved = parse_wbgetentities(data, batch, request_label)
            for rid, count in counts.items():
                for origin in wanted[rid]:
                    sitelinks[origin] = count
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


def parse_wbgetentities_titles(data: bytes, requested: list[str], label: str, *, site: str = TITLE_SITE
                               ) -> dict[str, tuple[str, int]]:
    """{requested title: (QID, len(sitelinks))} for the titles of one wbgetentities response.

    An entity is matched through its own `site` sitelink title (compared as clean_title()); a
    `normalized` block (normalize=yes) maps a requested title to the title that was looked up. Titles
    the API reports as missing are left out. An API `error` raises FetchError.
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
        match = by_title.get(normalized.get(key, key)) or by_title.get(key)
        if match is not None:
            out[title] = match
    return out


def fetch_title_sitelinks(titles: list[str], *, user_agent: str, label: str, pacer: Pacer
                          ) -> tuple[dict[str, int], dict[str, str], list[str], list[bytes]]:
    """Sitelinks counts of English Wikipedia titles from wbgetentities, 50 titles per request.

    Titles the exact batch lookup misses are asked once more, one at a time, with normalize=yes (at most
    MAX_SINGLE_TITLE_REQUESTS of them). Returns ({title: sitelinks}, {title: QID}, the titles still
    unmatched, the raw responses in request order).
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
        for title, (qid, count) in parse_wbgetentities_titles(data, batch, request_label).items():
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
def load_cache(path: Path) -> dict:
    """A per-category cache of either source as {source, sitelinks, redirects, sha256, bytes, retrievedAt, requests}.

    Wikidata API: the JSON cache this script writes (format WIKIDATA_CACHE_FORMAT; a title category's
    cache, format TITLE_CACHE_FORMAT, is keyed by title and adds `mode: "titles"`, `qids` and `unmatched`).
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
                "unmatched": list(unmatched), "redirects": {}, "sha256": parsed["sha256"],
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
                "sha256": parsed["sha256"], "bytes": int(parsed.get("bytes", 0)),
                "retrievedAt": parsed["retrievedAt"], "requests": int(parsed.get("requests", 0))}
    sitelinks = parse_sitelinks(data, str(path))
    retrieved = None
    meta_path = path.with_name(path.stem + ".meta.json")
    if meta_path.exists():
        retrieved = json.loads(meta_path.read_text(encoding="utf-8")).get("retrievedAt")
    return {"source": SOURCE_QLEVER, "sitelinks": sitelinks, "redirects": {},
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
        sitelinks, redirects, responses = fetch_wikidata_sitelinks(qids, user_agent=user_agent, label=label,
                                                                   pacer=pacer)
        retrieved = utc_now_iso()
        cache = {"source": SOURCE_WIKIDATA, "sitelinks": sitelinks, "redirects": redirects,
                 "sha256": responses_digest(responses), "bytes": sum(len(r) for r in responses),
                 "retrievedAt": retrieved, "requests": len(responses)}
        batch_dir = raw_dir / "wbgetentities"
        batch_dir.mkdir(parents=True, exist_ok=True)
        for n, data in enumerate(responses, 1):
            (batch_dir / f"{cid}-{n:02d}.json").write_bytes(data)
        document = {"format": WIKIDATA_CACHE_FORMAT, "endpoint": WIKIDATA_API_URL, "retrievedAt": retrieved,
                    "requests": len(responses), "sha256": cache["sha256"], "bytes": cache["bytes"],
                    "sitelinks": sitelinks, "redirects": redirects}
        (raw_dir / f"{cid}.json").write_text(json.dumps(document, indent=1, sort_keys=True) + "\n", encoding="utf-8")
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
    counts, qids, unmatched, responses = fetch_title_sitelinks(titles, user_agent=user_agent, label=label,
                                                               pacer=pacer)
    retrieved = utc_now_iso()
    cache = {"source": SOURCE_WIKIDATA, "mode": "titles", "sitelinks": counts, "qids": qids,
             "unmatched": unmatched, "redirects": {}, "sha256": responses_digest(responses),
             "bytes": sum(len(r) for r in responses), "retrievedAt": retrieved, "requests": len(responses)}
    batch_dir = raw_dir / "wbgetentities"
    batch_dir.mkdir(parents=True, exist_ok=True)
    for n, data in enumerate(responses, 1):
        (batch_dir / f"{cid}-{n:02d}.json").write_bytes(data)
    document = {"format": TITLE_CACHE_FORMAT, "endpoint": WIKIDATA_API_URL, "site": TITLE_SITE,
                "retrievedAt": retrieved, "requests": len(responses), "sha256": cache["sha256"],
                "bytes": cache["bytes"], "sitelinks": counts, "qids": qids, "unmatched": unmatched}
    (raw_dir / f"{cid}.json").write_text(json.dumps(document, indent=1, sort_keys=True, ensure_ascii=False) + "\n",
                                         encoding="utf-8")
    (raw_dir / f"{cid}.meta.json").write_text(json.dumps({"retrievedAt": retrieved}) + "\n", encoding="utf-8")
    return cache


def cached_covers(raw_dir: Path, cid: str, qids: list[str], source: str | None = None) -> bool:
    """True when an earlier run's cache for `cid` (and its meta file) has a count for every QID.

    With `source`, the cache must also come from that source (a resumed run never mixes sources). For a
    title category, pass its titles: a title the earlier run left unmatched counts as covered.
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
    return all(q in cache["sitelinks"] or q in cache.get("unmatched", ()) for q in qids)


def write_report(path: Path, rows: list[dict], generated_at: str) -> None:
    lines = [
        "# SixUp — Fame enrichment report (Phase 4B-3b / 4B-3c)", "",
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
    lines.append("")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--source", choices=sorted(SOURCES), default=DEFAULT_SOURCE,
                        help="wikidata = official Wikidata API wbgetentities (default); qlever = QLever SPARQL")
    parser.add_argument("--offline-raw", type=Path, default=None)
    parser.add_argument("--user-agent", default=USER_AGENT)
    parser.add_argument("--resume", action="store_true",
                        help="reuse data/raw/fame/<id>.json of the same source when it covers every QID")
    args = parser.parse_args(argv)
    folder = args.root / "data" / "categories"
    files = sorted(folder.glob("*.json"))
    if not files:
        print(f"FAILED: no category files in {folder}", file=sys.stderr)
        return 1
    raw_dir = args.root / "data" / "raw" / "fame"
    pacer = Pacer(SOURCES[args.source]["pause"])
    outputs: list[tuple[Path, str]] = []
    rows = []
    try:
        for path in files:
            data = json.loads(path.read_text(encoding="utf-8"))
            cid = data["id"]
            qids = [item_qid(item) for item in data["items"]]
            if not any(qids) and cid in TITLE_CATEGORIES and args.source == SOURCE_WIKIDATA:
                titles = [item_title(item) for item in data["items"]]
                unique = list(dict.fromkeys(titles))
                offline = args.offline_raw
                if offline is None and args.resume and cached_covers(raw_dir, cid, unique, args.source):
                    offline = raw_dir
                    print(f"  [cached] {cid}: reusing {raw_dir / (cid + '.json')}", flush=True)
                cache = fetch_title_category(cid, unique, user_agent=args.user_agent, offline_raw=offline,
                                             raw_dir=raw_dir, pacer=pacer)
                source = source_entry(cid, len(titles), cache)
                enriched, unmatched = enrich_category_by_title(data, cache["sitelinks"], source)
                rows.append({"id": cid, "n": len(titles), "neutral": False, "mode": "titles",
                             "sha256": source["sha256"], "source": cache["source"], "requests": cache["requests"],
                             "redirects": {}, "counts": [cache["sitelinks"].get(t) for t in titles],
                             "labels": [item["label"] for item in data["items"]], "unmatched": unmatched,
                             "aliases": [(item["label"], t) for item, t in zip(data["items"], titles)
                                         if t != clean_title(item["label"])]})
            elif not any(qids):
                if cid in TITLE_CATEGORIES:
                    print(f"  [neutral] {cid}: title lookups need --source wikidata; every item gets 0.5", flush=True)
                enriched = enrich_category(data, None, None)
                rows.append({"id": cid, "n": len(qids), "neutral": True})
            else:
                unique = list(dict.fromkeys(q for q in qids if q))
                offline = args.offline_raw
                if offline is None and args.resume and cached_covers(raw_dir, cid, unique, args.source):
                    offline = raw_dir
                    print(f"  [cached] {cid}: reusing {raw_dir / (cid + '.json')}", flush=True)
                sitelinks, source, cache = fetch_category(cid, unique, source=args.source, user_agent=args.user_agent,
                                                          offline_raw=offline, raw_dir=raw_dir, pacer=pacer)
                enriched = enrich_category(data, sitelinks, source)
                rows.append({"id": cid, "n": len(qids), "neutral": False, "sha256": source["sha256"],
                             "source": cache["source"], "requests": cache["requests"],
                             "redirects": {q: t for q, t in cache["redirects"].items() if q in unique},
                             "counts": [sitelinks[q] for q in qids],
                             "labels": [item["label"] for item in data["items"]]})
            check_unchanged(data, enriched)
            outputs.append((path, dump_category(enriched)))
    except (FetchError, DataError, OSError, KeyError, ValueError) as exc:
        print(f"FAILED (nothing written): {exc}", file=sys.stderr)
        return 1
    for path, text in outputs:                      # fail-fast: write only after every category passed
        path.write_text(text, encoding="utf-8")
    write_report(args.root / "data" / "reports" / "fame-report.md", rows, utc_now_iso())
    enriched_count = sum(1 for r in rows if not r["neutral"])
    unmatched_count = sum(len(r.get("unmatched", [])) for r in rows)
    print(f"PASSED: {len(rows)} categories ({enriched_count} by sitelinks, {len(rows) - enriched_count} neutral, "
          f"{unmatched_count} unmatched title(s) at 0.5; "
          f"{pacer.requests} network requests); now run scripts/validate_data_pool.py to refresh data/manifest.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
