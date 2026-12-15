#!/usr/bin/env python3
"""SixUp - Phase 3, Group 3A (screen): verified data pool builder.

Builds four categories in data/categories/:

  movies-year.json         Movies: Release Year       (P577 earliest exact year, P57 director)
  movies-runtime.json      Movies: Runtime            (P2047 in minutes, P57 director)
  tv-series-debut.json     TV Series: Debut Year      (P580, else P577; genre + country)
  tv-series-episodes.json  TV Series: Total Episodes  (P1113, finished series only: P582)

Rules (docs/data-pipeline-standards.md):
  * Python standard library only. Hosts: qlever.dev (Wikidata SPARQL) and gitlab.com
    (REST Countries source file). en.wikipedia.org, www.wikidata.org and
    query.wikidata.org are never contacted (also not through redirects).
  * Every request: 25 s limit, at most 2 retries. HTTP 429 asking for <= 35 s is waited
    out (N + 2 s, inside the retry budget); a longer requested wait fails fast.
  * Sitelinks: the direct `wikibase:sitelinks` predicate is primary;
    `^schema:about/wikibase:sitelinks` is a one-time fallback.
  * QLever budget (30 s of query time per 60 s), two light stages:
      1. an index of QID + sitelinks + label only (no dates, runtimes, GROUP BY or UNION);
         names, same-named rivals and the top candidates are decided in Python;
      2. VALUES batches for the top candidates only: films P577 / P2047 / P31 / P57 for the
         top 200 (<= 100 per batch); series P580 / P577 / P582 / P1113 for the top 320
         (<= 120 per batch), then P31 / P136 / P495 for the filtered top <= 160.
    No global rdfs:label search. Failed requests list every attempt (timeout vs. 429).
  * The pool keeps small gaps and equal values; `drawRules` tell the game engine.
  * Fail-fast: if any fetch or validation fails, no category file is written.

Usage:
  python scripts/fetch_group3a_screen.py [--root PATH]
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import http.client
import json
import math
import random
import re
import socket
import statistics
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPT_VERSION = "1.4.1"
GROUP = "group3a"
GENERATOR = f"scripts/fetch_group3a_screen.py v{SCRIPT_VERSION}"

# --------------------------------------------------------------------------
# Network settings (fail-fast)
# --------------------------------------------------------------------------
HTTP_TIMEOUT_S = 25
HTTP_MAX_RETRIES = 2
RETRY_BACKOFF_S = (1.5, 3.0)
RETRYABLE_HTTP_CODES = {408, 425, 429, 500, 502, 503, 504}
RATE_LIMIT_MAX_WAIT_S = 35
RATE_LIMIT_MARGIN_S = 2
RETRY_IN_RE = re.compile(r"retry in\s*(\d+(?:\.\d+)?)\s*s", re.IGNORECASE)
USER_AGENT = "SixUp-DataBuilder/1.0 (+https://github.com/nexxus61/sixup)"

ALLOWED_HOSTS = frozenset({"qlever.dev", "gitlab.com"})
BLOCKED_HOSTS = frozenset({"en.wikipedia.org", "www.wikidata.org", "query.wikidata.org"})

QLEVER_URL = "https://qlever.dev/api/wikidata"
REST_COUNTRIES_URLS = (
    "https://gitlab.com/restcountries/restcountries/-/raw/master/"
    "src/main/resources/countriesV3.1.json",
    "https://gitlab.com/api/v4/projects/restcountries%2Frestcountries/repository/files/"
    "src%2Fmain%2Fresources%2FcountriesV3.1.json/raw?ref=master",
)

SITELINK_PATHS = (
    ("direct wikibase:sitelinks", "wikibase:sitelinks"),
    ("schema:about fallback", "^schema:about/wikibase:sitelinks"),
)
SITELINKS_TOKEN = "%SITELINKS%"

# --------------------------------------------------------------------------
# Category settings
# --------------------------------------------------------------------------
MAX_YEAR = 2025                          # newer (or future) years are excluded
ENRICH_LIMIT = 160                       # director / genre / country only for the top candidates
QID_BATCH = 160                          # QIDs per VALUES query

# Q24869 (feature film) is left out: almost every feature film is also typed Q11424, so it
# only doubled the rows. The two animation classes catch films typed without Q11424.
FILM_CLASSES = (
    "Q11424",    # film
    "Q202866",   # animated feature film
    "Q20650540", # anime film
)
FILM_CLASSES_VALUES = " ".join(f"wd:{q}" for q in FILM_CLASSES)
SHORT_FILM_CLASS = "Q24862"              # short film: never in the pool
FILM_RIVAL_RATIO = 0.4                   # a same-named rival must have >= 40 % of the sitelinks
FILM_ROW_MIN_SITELINKS = 30              # film index floor (also the same-named rival floor)
FILM_DETAIL_LIMIT = 200                  # stage 2: P577 / P2047 / P31 / P57 only for the top 200
FILM_BATCH = 100                         # QIDs per stage-2 film batch
MOVIE_YEAR_RANGE, MOVIE_YEAR_TARGET, MOVIE_YEAR_MIN_SITELINKS = (110, 130), 120, 45
MOVIE_RUNTIME_RANGE, MOVIE_RUNTIME_TARGET, MOVIE_RUNTIME_MIN_SITELINKS = (100, 130), 120, 45
RUNTIME_MIN, RUNTIME_MAX = 70, 260
RUNTIME_CONFLICT_MIN = 10                # theatrical vs. extended cut

SERIES_CLASSES = (
    "Q5398426",  # television series
    "Q581714",   # animated series
    "Q1259759",  # miniseries
    "Q63952888", # anime television series (direct P31: no subclass path in the light index)
    "Q117467246",  # animated television series (The Simpsons, Family Guy: direct P31 only)
)
SERIES_ROW_MIN_SITELINKS = 20            # series index floor (also used to find same-named rivals)
SERIES_DETAIL_MIN_SITELINKS = 30         # stage 2 only for series with >= 30 sitelinks ...
SERIES_DETAIL_LIMIT = 320                # ... and at most the top 320 of them
SERIES_BATCH = 120                       # QIDs per stage-2 series batch
DEBUT_RANGE, DEBUT_TARGET, DEBUT_MIN_SITELINKS = (100, 130), 120, 35
EPISODES_RANGE, EPISODES_TARGET, EPISODES_MIN_SITELINKS = (80, 120), 100, 30
EPISODES_MIN, EPISODES_MAX = 5, 500
EPISODES_CONFLICT_PCT, EPISODES_CONFLICT_ABS = 2.0, 2

DRAW_RULES = {
    "movies-year": {"allowEqual": False, "minGapAbs": 1},
    "movies-runtime": {"allowEqual": False, "minGapAbs": 5},
    "tv-series-debut": {"allowEqual": False, "minGapAbs": 1},
    "tv-series-episodes": {"allowEqual": False, "minGapPct": 10},
}

TIME_UNITS_TO_MIN = {
    "http://www.wikidata.org/entity/Q7727": 1.0,         # minute
    "http://www.wikidata.org/entity/Q25235": 60.0,       # hour
    "http://www.wikidata.org/entity/Q11574": 1.0 / 60,   # second
}
RANK_PREFERRED = "http://wikiba.se/ontology#PreferredRank"
MIN_TIME_PRECISION = 9                   # 9 = exact year

YEAR_IN_NAME_RE = re.compile(r"\b(1[89]\d\d|20\d\d)\b")
PAREN_RE = re.compile(r"[()\[\]]")

# Series kinds that are not scripted series (P31 and P136 labels, English, case-folded).
SERIES_DENY_RULES_COMMON = (
    ("News, talk, game, award or reality programme",
     r"\bnews\b|\btalk show\b|\bchat show\b|\blate-night\b|\bgame show\b|\bquiz\b|"
     r"\baward|\bceremony\b|\breality\b|\bcompetition\b|\bcontest\b|\bvariety show\b"),
)
SERIES_DENY_RULES = SERIES_DENY_RULES_COMMON + (
    ("Soap opera or telenovela (daily serial)", r"\bsoap opera\b|\btelenovela\b|\bdaily serial\b"),
)
# Short genre for `sub` (never "Miniseries": that would give the episode count away).
GENRE_RULES = (
    (r"\banime\b", "Anime"),
    (r"\bsitcom\b|\bsituation comedy\b", "Comedy"),
    (r"\bscience fiction\b|\bsci-fi\b", "Sci-Fi"),
    (r"\bsuperhero\b", "Superhero"),
    (r"\bfantasy\b", "Fantasy"),
    (r"\bhorror\b", "Horror"),
    (r"\bcrime\b|\bpolice\b|\bdetective\b", "Crime"),
    (r"\bthriller\b|\bmystery\b", "Thriller"),
    (r"\bmedical\b", "Medical Drama"),
    (r"\blegal\b|\bcourtroom\b", "Legal Drama"),
    (r"\bhistorical\b|\bperiod drama\b", "Historical"),
    (r"\bwar\b", "War"),
    (r"\bwestern\b", "Western"),
    (r"\bdocumentary\b", "Documentary"),
    (r"\bcomedy\b", "Comedy"),
    (r"\banimat|\bcartoon\b", "Animation"),
    (r"\baction\b|\badventure\b", "Action"),
    (r"\bdrama\b", "Drama"),
)
GENRE_DEFAULT = "Series"
# The only short-name override: the spec's examples write "USA" ("Drama · USA").
COUNTRY_SHORT_OVERRIDES = {"USA": "USA", "GBR": "UK"}
SHORT_COUNTRY_ORDER = ("USA", "UK")      # shown together as "USA / UK" when both apply

REPORT_CHECKS = {
    "movies-year": ("The Godfather", "Titanic", "Inception", "The Matrix", "Jurassic Park",
                    "Spirited Away"),
    "movies-runtime": ("The Godfather", "Titanic", "Inception", "The Matrix"),
    "tv-series-debut": ("Breaking Bad", "Friends", "Game of Thrones", "The Simpsons",
                        "Stranger Things", "Squid Game"),
    "tv-series-episodes": ("Breaking Bad", "Friends", "Game of Thrones", "Lost", "Seinfeld",
                           "Chernobyl"),
}
# Known traps: these must NOT be in the pool (exact name match).
REPORT_ABSENT_CHECKS = {
    "movies-year": ("Dune", "The Lion King", "2001: A Space Odyssey", "1917"),
    "movies-runtime": ("Dune", "The Lion King"),
    "tv-series-debut": ("The Office", "Shameless", "Terra e paixão"),
    "tv-series-episodes": ("The Simpsons", "One Piece", "Grey's Anatomy", "The Office", "Family Guy"),
}


class FetchError(RuntimeError):
    """A source could not be fetched or returned unusable data."""


class DataError(RuntimeError):
    """Fetched data does not meet the category requirements."""


# --------------------------------------------------------------------------
# HTTP (standard library only, host allow-list, fail-fast)
# --------------------------------------------------------------------------
def check_host(url: str) -> None:
    host = (urllib.parse.urlsplit(url).hostname or "").lower()
    if host in BLOCKED_HOSTS:
        raise FetchError(f"Blocked host refused: {host}")
    if host not in ALLOWED_HOSTS:
        raise FetchError(f"Host not on the allow-list: {host or '(none)'}")


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401
        check_host(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_OPENER = urllib.request.build_opener(_SafeRedirectHandler())


def rate_limit_wait_s(headers, body: str) -> float | None:
    """Seconds a 429 response asks for (Retry-After header or 'retry in Ns'), if given."""
    value = None
    try:
        header = (headers.get("Retry-After") if headers is not None else None) or ""
        value = float(header.strip()) if header.strip() else None
    except (TypeError, ValueError, AttributeError):
        value = None
    match = RETRY_IN_RE.search(body or "")
    if match:
        value = max(value or 0.0, float(match.group(1)))
    return value


def http_fetch(url: str, *, accept: str = "application/json", label: str = "") -> tuple[int, bytes]:
    """GET with a 25 s limit per attempt and at most HTTP_MAX_RETRIES retries.

    HTTP 429 with a short requested wait (<= 35 s) sleeps N + 2 s and retries; a longer
    requested wait raises FetchError at once. Returns (HTTP status, body).
    """
    check_host(url)
    name = label or url
    last_error = "unknown error"
    history: list[str] = []          # one short line per attempt: "attempt 1: timeout"

    def summary() -> str:
        return "; ".join(history)

    for attempt in range(HTTP_MAX_RETRIES + 1):
        started = time.monotonic()
        try:
            request = urllib.request.Request(url, headers={
                "User-Agent": USER_AGENT, "Accept": accept, "Accept-Encoding": "identity"})
            with _OPENER.open(request, timeout=HTTP_TIMEOUT_S) as response:
                chunks = []
                while True:
                    if time.monotonic() - started > HTTP_TIMEOUT_S:
                        raise TimeoutError(f"download exceeded {HTTP_TIMEOUT_S} s")
                    chunk = response.read(65536)
                    if not chunk:
                        break
                    chunks.append(chunk)
                status = int(getattr(response, "status", 0) or 0)
                print(f"  [ok] {name} (HTTP {status}, {time.monotonic() - started:.1f} s)", flush=True)
                return status, b"".join(chunks)
        except urllib.error.HTTPError as exc:
            try:
                body = exc.read(300).decode("utf-8", "replace").strip()
            except Exception:  # pragma: no cover - best effort only
                body = ""
            last_error = f"HTTP {exc.code}" + (f"; first 300 chars: {body!r}" if body else "")
            history.append(f"attempt {attempt + 1}: HTTP {exc.code}"
                           + (f" ({body[:80]!r})" if body else ""))
            if exc.code not in RETRYABLE_HTTP_CODES:
                raise FetchError(f"{name}: {last_error} [{summary()}]") from exc
            if exc.code == 429:
                asked = rate_limit_wait_s(getattr(exc, "headers", None), body)
                if asked is not None and asked > RATE_LIMIT_MAX_WAIT_S:
                    raise FetchError(f"{name}: rate limited for {asked:g} s (> "
                                     f"{RATE_LIMIT_MAX_WAIT_S} s), not waiting; {last_error} "
                                     f"[{summary()}]") from exc
                if asked is not None and attempt < HTTP_MAX_RETRIES:
                    wait = asked + RATE_LIMIT_MARGIN_S
                    print(f"  [rate limit {attempt + 1}/{HTTP_MAX_RETRIES}] {name}: waiting "
                          f"{wait:g} s ({last_error})", flush=True)
                    time.sleep(wait)
                    continue
        except (urllib.error.URLError, TimeoutError, socket.timeout,
                ConnectionError, http.client.HTTPException) as exc:
            last_error = f"{type(exc).__name__}: {exc}"
            kind = "timeout" if isinstance(exc, (TimeoutError, socket.timeout)) or "timed out" in str(exc) \
                else type(exc).__name__
            history.append(f"attempt {attempt + 1}: {kind} ({str(exc)[:80]})")
        if attempt < HTTP_MAX_RETRIES:
            wait = RETRY_BACKOFF_S[min(attempt, len(RETRY_BACKOFF_S) - 1)]
            print(f"  [retry {attempt + 1}/{HTTP_MAX_RETRIES}] {name}: {last_error}", flush=True)
            time.sleep(wait)
    raise FetchError(f"{name}: failed after {HTTP_MAX_RETRIES + 1} attempts ({summary()}); "
                     f"last error: {last_error}")


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


# --------------------------------------------------------------------------
# Raw store (data/raw/ is git-ignored; digests go into the JSON files and the report)
# --------------------------------------------------------------------------
class RawStore:
    def __init__(self, root: Path):
        self.dir = root / "data" / "raw" / GROUP
        self.records: dict[str, dict] = {}
        self.sparql_log: list[str] = []
        self.sitelinks_path = SITELINK_PATHS[0][1]

    def save(self, key: str, filename: str, url: str, data: bytes, name: str) -> None:
        self.dir.mkdir(parents=True, exist_ok=True)
        (self.dir / filename).write_bytes(data)
        self.records[key] = {"name": name, "url": url, "retrievedAt": utc_now_iso(),
                             "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}

    def pick(self, *prefixes: str) -> list[dict]:
        return [dict(rec) for key, rec in self.records.items()
                if any(key == p or key.startswith(p + ":") for p in prefixes)]


# --------------------------------------------------------------------------
# SPARQL helpers
# --------------------------------------------------------------------------
SPARQL_PREFIXES = """PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX p: <http://www.wikidata.org/prop/>
PREFIX ps: <http://www.wikidata.org/prop/statement/>
PREFIX psv: <http://www.wikidata.org/prop/statement/value/>
PREFIX pq: <http://www.wikidata.org/prop/qualifier/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX schema: <http://schema.org/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
"""


def bval(row: dict, key: str) -> str | None:
    cell = row.get(key)
    return cell.get("value") if isinstance(cell, dict) else None


def bval_lang(row: dict, key: str) -> str:
    """Language tag of a literal binding ('en', 'mul', ...), '' if none."""
    cell = row.get(key)
    return (cell.get("xml:lang") or "") if isinstance(cell, dict) else ""


def lang_rank(lang: str) -> int:
    """Lower is better: an English label beats the multilingual default (@mul)."""
    return {"en": 0, "mul": 1}.get(lang, 2)


def take_label(record: dict, label: str, lang: str) -> None:
    """Keeps the best label seen so far on record['label'] / record['labelLang']."""
    if not label:
        return
    if not record.get("label") or lang_rank(lang) < lang_rank(record.get("labelLang", "")):
        record["label"], record["labelLang"] = label, lang


def qid_of(uri: str | None) -> str | None:
    if not uri:
        return None
    tail = uri.rsplit("/", 1)[-1]
    return tail if re.fullmatch(r"Q\d+", tail) else None


def to_float(text) -> float | None:
    try:
        value = float(text)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def describe_response(status: int, data: bytes) -> str:
    text = data[:300].decode("utf-8", "replace")
    try:
        parsed = json.loads(data.decode("utf-8"))
        keys = ", ".join(sorted(parsed)) if isinstance(parsed, dict) else type(parsed).__name__
        res = parsed.get("results") if isinstance(parsed, dict) else None
        extra = f"; results keys: {', '.join(sorted(res))}" if isinstance(res, dict) else ""
    except ValueError:
        keys, extra = "(not JSON)", ""
    return f"HTTP {status}; top-level keys: {keys}{extra}; first 300 chars: {text!r}"


def run_sparql(store: RawStore, key: str, filename: str, description: str,
               query: str) -> tuple[list[dict], str]:
    url = QLEVER_URL + "?" + urllib.parse.urlencode({"query": SPARQL_PREFIXES + query})
    status, data = http_fetch(url, accept="application/sparql-results+json", label=description)
    diag = describe_response(status, data)
    try:
        parsed = json.loads(data.decode("utf-8"))
    except ValueError as exc:
        raise FetchError(f"{description}: response is not JSON — {diag}") from exc
    rows = (parsed.get("results") or {}).get("bindings") if isinstance(parsed, dict) else None
    if not isinstance(rows, list):
        raise FetchError(f"{description}: response has no results.bindings — {diag}")
    store.save(key, filename, QLEVER_URL, data, description)
    store.sparql_log.append(f"{description}: {len(rows)} rows (HTTP {status})")
    return rows, diag


def run_sparql_sitelinks(store: RawStore, key: str, filename: str, description: str,
                         template: str) -> list[dict]:
    """Direct wikibase:sitelinks first; ^schema:about/wikibase:sitelinks once as fallback."""
    attempts = []
    for i, (path_name, path) in enumerate(SITELINK_PATHS):
        query = template.replace(SITELINKS_TOKEN, path)
        rows, diag = run_sparql(store, f"{key}:{i}", filename.replace(".json", f"-{i}.json"),
                                f"{description} [{path_name}]", query)
        if rows:
            store.sitelinks_path = path
            if i > 0:
                store.sparql_log.append(f"{description}: schema:about fallback used")
            return rows
        print(f"  [warn] {description} [{path_name}]: 0 rows — {diag}", flush=True)
        attempts.append(f"[{path_name}] 0 rows, {diag}")
    raise DataError(f"{description}: no usable rows with either sitelinks path. "
                    + " || ".join(attempts))


def values_clause(var: str, qids: list[str]) -> str:
    return f"VALUES ?{var} {{ " + " ".join(f"wd:{q}" for q in qids) + " }"


def parse_rdf_year(text: str | None) -> int | None:
    """RDF (astronomical) year -> historical year (no year 0)."""
    m = re.match(r"^\s*([+-]?)(\d{1,})-", text or "") or re.match(r"^\s*([+-]?)(\d{1,})$", text or "")
    if not m:
        return None
    year = int(m.group(2)) * (-1 if m.group(1) == "-" else 1)
    return year if year > 0 else year - 1


def add_exclusion(exclusions: dict, reason: str, entry: str) -> None:
    exclusions.setdefault(reason, []).append(entry)


def name_problem(label: str, *, year_category: bool) -> str | None:
    if not label.strip():
        return "No English label"
    if PAREN_RE.search(label):
        return "Name with parentheses"
    if year_category and YEAR_IN_NAME_RE.search(label):
        return "Name contains a year (would give the answer away)"
    return None


def rival_names(items: list[dict], min_sitelinks: int,
                ratio: float | None = None) -> dict[str, list[str]]:
    """Same name inside the fetched rows (no extra query): qid -> rival QIDs.

    An item is excluded when another item with the same name has >= min_sitelinks and, if
    `ratio` is set, at least ratio x the item's own sitelinks. So Dune 1984 / 2021 both go,
    but a 25-sitelink older film does not remove a 130-sitelink Titanic.
    """
    by_label: dict[str, list[dict]] = {}
    for it in items:
        by_label.setdefault(it["label"].strip().casefold(), []).append(it)
    out = {}
    for group in by_label.values():
        for it in group:
            rivals = sorted(o["qid"] for o in group if o["qid"] != it["qid"]
                            and o["sitelinks"] >= min_sitelinks
                            and (ratio is None or o["sitelinks"] >= ratio * it["sitelinks"]))
            if rivals:
                out[it["qid"]] = rivals
    return out


def first_rule_match(texts: list[str], rules) -> tuple[str, str] | None:
    for reason, pattern in rules:
        for text in texts:
            if text and re.search(pattern, text.casefold()):
                return reason, text
    return None


def fmt_year(year: int) -> str:
    return str(year) if year > 0 else f"{-year} BCE"


# --------------------------------------------------------------------------
# Films — two light stages (QLever budget: 30 s of query time per 60 s)
#   Stage 1: a light index (QID, sitelinks, label) — no dates, runtimes, GROUP BY or UNION.
#            Names, same-named remakes and the top 200 are decided in Python.
#   Stage 2: P577 / P2047 / P31 and P57 only for those <= 200 QIDs, in VALUES batches of <= 100.
# --------------------------------------------------------------------------
FILMS_INDEX_QUERY = f"""# group3a:films-index
SELECT ?film ?sl ?label WHERE {{
  VALUES ?cls {{ {FILM_CLASSES_VALUES} }}
  ?film wdt:P31 ?cls .
  ?film {SITELINKS_TOKEN} ?sl .
  FILTER(?sl >= {FILM_ROW_MIN_SITELINKS})
  ?film rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
}}"""

# Stage 2 asks ONE property per query: QLever does not push an outer VALUES into UNION
# branches, so a combined P577 / P2047 / P31 query scanned the whole graph (> 25 s for
# 100 films). Each flat query below is a plain VALUES + one statement chain.
FILM_PROP_QUERIES = {
    "P577": """# group3a:films-p577
SELECT ?film ?st ?t ?prec ?rank WHERE {{
  {values}
  ?film p:P577 ?st .
  ?st wikibase:rank ?rank .
  ?st psv:P577 ?tv .
  ?tv wikibase:timeValue ?t ;
      wikibase:timePrecision ?prec .
  FILTER(?prec >= 9 && ?rank != wikibase:DeprecatedRank)
}}""",
    "P2047": """# group3a:films-p2047
SELECT ?film ?st ?amount ?unit ?rank WHERE {{
  {values}
  ?film p:P2047 ?st .
  ?st wikibase:rank ?rank .
  ?st psv:P2047 ?qv .
  ?qv wikibase:quantityAmount ?amount ;
      wikibase:quantityUnit ?unit .
  FILTER(?rank != wikibase:DeprecatedRank)
}}""",
    "P31": """# group3a:films-p31
SELECT ?film ?cls WHERE {{
  {values}
  ?film wdt:P31 ?cls .
}}""",
}

DIRECTORS_QUERY = """# group3a:directors
SELECT ?item ?dir ?dirLabel ?dirLinks WHERE {{
  {values}
  ?item wdt:P57 ?dir .
  ?dir rdfs:label ?dirLabel .
  FILTER(LANG(?dirLabel) IN ("en", "mul"))
  OPTIONAL {{ ?dir {sitelinks} ?dirLinks }}
}}"""
RANK_DEPRECATED = "http://wikiba.se/ontology#DeprecatedRank"


def run_values(store: RawStore, key: str, description: str, template: str, var: str,
               qids: list[str], size: int) -> tuple[list[dict], int]:
    """Runs one flat VALUES query per batch of <= size QIDs. Returns (rows, batches)."""
    rows_all: list[dict] = []
    batches = 0
    for start in range(0, len(qids), size):
        batch = qids[start:start + size]
        batches += 1
        rows, _ = run_sparql(store, f"{key}:{batches}", f"{key}-{batches}.json",
                             f"{description} (batch {batches}, {len(batch)} items)",
                             template.format(values=values_clause(var, batch)))
        rows_all.extend(rows)
    return rows_all, batches


def collect_index(rows: list[dict], var: str) -> dict[str, dict]:
    """Stage-1 rows (?{var} ?sl ?label) -> {qid: {qid, label (en > mul), sitelinks}}.

    One item can come back several times (several classes, @en and @mul labels)."""
    index: dict[str, dict] = {}
    for row in rows:
        qid = qid_of(bval(row, var))
        links = to_float(bval(row, "sl"))
        if not qid or links is None:
            continue
        rec = index.setdefault(qid, {"qid": qid, "label": "", "labelLang": "", "sitelinks": int(links)})
        rec["sitelinks"] = max(rec["sitelinks"], int(links))
        take_label(rec, (bval(row, "label") or "").strip(), bval_lang(row, "label"))
    return {q: r for q, r in index.items() if r["label"]}


class FilmDetailResolver:
    """Stage 2 for films: earliest exact P577, P2047 runtimes and P31 classes.

    Three flat single-property queries per batch of <= 100 films (no UNION)."""

    def __init__(self, store: RawStore):
        self.store = store
        self.batches = 0
        self.rows = 0

    def lookup(self, films: dict[str, dict], qids: list[str]) -> None:
        for qid in qids:
            films[qid].update({"year": None, "runtimes": {}, "classes": set(), "detailed": True})
        for prop, template in FILM_PROP_QUERIES.items():
            rows, batches = run_values(self.store, f"qlever-films-{prop.lower()}",
                                       f"QLever Wikidata SPARQL: film {prop}", template, "film",
                                       qids, FILM_BATCH)
            self.batches += batches
            self.rows += len(rows)
            for row in rows:
                film = films.get(qid_of(bval(row, "film")) or "")
                if film is None or not film.get("detailed"):
                    continue
                if prop == "P31":
                    if qid_of(bval(row, "cls")):
                        film["classes"].add(qid_of(bval(row, "cls")))
                    continue
                if bval(row, "rank") == RANK_DEPRECATED:
                    continue
                if prop == "P577":
                    prec = int(to_float(bval(row, "prec")) or 0)
                    year = parse_rdf_year(bval(row, "t"))
                    if prec >= MIN_TIME_PRECISION and year is not None and \
                            (film["year"] is None or year < film["year"]):
                        film["year"] = year
                elif prop == "P2047" and bval(row, "st"):
                    factor = TIME_UNITS_TO_MIN.get(bval(row, "unit") or "")
                    amount = to_float(bval(row, "amount"))
                    if factor is not None and amount is not None:
                        film["runtimes"][bval(row, "st")] = (amount * factor,
                                                             bval(row, "rank") == RANK_PREFERRED)


def resolve_runtime(runtimes: dict) -> tuple[int | None, str]:
    """Runtime in minutes, or (None, reason). All non-deprecated values must agree within 10 min."""
    if not runtimes:
        return None, "No runtime (P2047) in a time unit"
    values = [m for m, _ in runtimes.values()]
    if max(values) - min(values) > RUNTIME_CONFLICT_MIN:
        return None, f"Runtime conflict > {RUNTIME_CONFLICT_MIN} min (e.g. theatrical vs. extended cut)"
    preferred = [m for m, pref in runtimes.values() if pref]
    value = int(round(statistics.median(preferred or values)))
    if not RUNTIME_MIN <= value <= RUNTIME_MAX:
        return None, f"Runtime outside {RUNTIME_MIN}–{RUNTIME_MAX} min"
    return value, ""


class DirectorResolver:
    """P57 directors for the stage-2 films only (cached, batches <= 100)."""

    def __init__(self, store: RawStore):
        self.store = store
        self.cache: dict[str, list[tuple[int, str]]] = {}
        self.batches = 0

    def lookup(self, qids: list[str]) -> None:
        todo = [q for q in dict.fromkeys(qids) if q not in self.cache]
        for start in range(0, len(todo), FILM_BATCH):
            batch = todo[start:start + FILM_BATCH]
            self.batches += 1
            n = self.batches
            rows, _ = run_sparql(self.store, f"qlever-directors:{n}", f"qlever-directors-{n}.json",
                                 f"QLever Wikidata SPARQL: film directors P57 (batch {n}, "
                                 f"{len(batch)} films)",
                                 DIRECTORS_QUERY.format(values=values_clause("item", batch),
                                                        sitelinks=self.store.sitelinks_path))
            found: dict[str, dict[str, dict]] = {q: {} for q in batch}
            for row in rows:
                qid, d = qid_of(bval(row, "item")), qid_of(bval(row, "dir"))
                name = (bval(row, "dirLabel") or "").strip()
                if qid in found and d and name:
                    rec = found[qid].setdefault(d, {"links": 0})
                    rec["links"] = max(rec["links"], int(to_float(bval(row, "dirLinks")) or 0))
                    take_label(rec, name, bval_lang(row, "dirLabel"))
            for qid, dirs in found.items():
                self.cache[qid] = sorted(((r["links"], r["label"]) for r in dirs.values()),
                                         key=lambda x: (-x[0], x[1]))

    def sub(self, qid: str) -> str | None:
        names = [n for _, n in self.cache.get(qid, [])]
        return director_sub(names)


def director_sub(names: list[str]) -> str | None:
    """'Christopher Nolan', 'Lana & Lilly Wachowski', 'Joel Coen & Ethan Coen' (max 2)."""
    names = [n for n in names if n and not re.search(r"\d", n)]
    if not names:
        return None
    if len(names) == 1:
        return names[0]
    a, b = names[0], names[1]
    a_parts, b_parts = a.split(), b.split()
    if len(a_parts) > 1 and len(b_parts) > 1 and a_parts[-1] == b_parts[-1]:
        joined = f"{' '.join(a_parts[:-1])} & {' '.join(b_parts[:-1])} {a_parts[-1]}"
    else:
        joined = f"{a} & {b}"
    return joined if len(joined) <= 34 else a


def select_with_enrichment(ranked: list[dict], target: int, lookup, check) -> list[dict]:
    """Top candidates only: enrichment is fetched for at most ENRICH_LIMIT of them."""
    pool = ranked[:max(target, ENRICH_LIMIT)][:ENRICH_LIMIT]
    lookup([c["qid"] for c in pool])
    chosen = []
    for c in pool:
        out = check(c)
        if out is not None:
            chosen.append(out)
        if len(chosen) == target:
            break
    return chosen


def build_movies(store: RawStore, now_year: int) -> tuple[dict, dict]:
    print("Fetching the film index (QID, sitelinks, label) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, "qlever-films-index", "qlever-films-index.json",
                                "QLever Wikidata SPARQL: film index (QID, sitelinks, label)",
                                FILMS_INDEX_QUERY)
    films = collect_index(rows, "film")
    rivals = rival_names(list(films.values()), FILM_ROW_MIN_SITELINKS, FILM_RIVAL_RATIO)
    max_year = min(MAX_YEAR, now_year)
    by_rank = sorted(films.values(), key=lambda f: (-f["sitelinks"], f["label"]))
    pool_min = min(MOVIE_YEAR_MIN_SITELINKS, MOVIE_RUNTIME_MIN_SITELINKS)
    # Stage 1 decisions in Python (no extra query): parentheses and same-named remakes.
    # A year in the name only matters for the year category, so it is checked there.
    candidates = [f["qid"] for f in by_rank
                  if f["sitelinks"] >= pool_min and not PAREN_RE.search(f["label"])
                  and f["qid"] not in rivals][:FILM_DETAIL_LIMIT]
    print(f"Fetching film details and directors for the top {len(candidates)} films...", flush=True)
    details = FilmDetailResolver(store)
    details.lookup(films, candidates)
    directors = DirectorResolver(store)
    directors.lookup(candidates)
    detailed = set(candidates)

    def ranked_for(min_sitelinks: int, exclusions: dict, kind: str) -> list[dict]:
        out = []
        for film in by_rank:
            if film["sitelinks"] < min_sitelinks:
                continue
            tag = film["label"]
            problem = name_problem(tag, year_category=(kind == "year"))
            if problem:
                add_exclusion(exclusions, problem, tag)
                continue
            if film["qid"] in rivals:
                add_exclusion(exclusions, f"Same name as another film with ≥ {FILM_ROW_MIN_SITELINKS} "
                                          f"sitelinks and ≥ {FILM_RIVAL_RATIO:.0%} of its sitelinks "
                                          f"(remake / ambiguous)",
                              f"{tag} ({film['qid']}; also {', '.join(rivals[film['qid']])})")
                continue
            if film["qid"] not in detailed:
                continue                    # below the top-200 detail limit: never asked
            if SHORT_FILM_CLASS in film["classes"]:
                add_exclusion(exclusions, f"Short film (P31 {SHORT_FILM_CLASS})", tag)
                continue
            if kind == "year":
                if film["year"] is None:
                    add_exclusion(exclusions, "No exact release year (P577, precision ≥ year)", tag)
                    continue
                if film["year"] > max_year:
                    add_exclusion(exclusions, f"Release year after {max_year}", f"{tag} ({film['year']})")
                    continue
                out.append({**film, "value": film["year"]})
            else:
                value, reason = resolve_runtime(film["runtimes"])
                if value is None:
                    add_exclusion(exclusions, reason, tag)
                    continue
                out.append({**film, "value": value})
        return out

    results = {}
    for cid, kind, min_sl, target in (("movies-year", "year", MOVIE_YEAR_MIN_SITELINKS, MOVIE_YEAR_TARGET),
                                      ("movies-runtime", "runtime", MOVIE_RUNTIME_MIN_SITELINKS,
                                       MOVIE_RUNTIME_TARGET)):
        exclusions: dict[str, list[str]] = {}
        chosen = []
        ranked = ranked_for(min_sl, exclusions, kind)
        for c in ranked:
            sub = directors.sub(c["qid"])
            if not sub:
                add_exclusion(exclusions, "No director (P57) with an English name", c["label"])
                continue
            chosen.append({**c, "sub": sub})
            if len(chosen) == target:
                break
        items = [{
            "id": c["qid"],
            "label": c["label"],
            "sub": c["sub"],
            "value": c["value"],
            "display": fmt_year(c["value"]) if kind == "year" else f"{c['value']} min",
            "sourceRef": f"Wikidata {c['qid']} {'P577' if kind == 'year' else 'P2047'}",
        } for c in chosen]
        results[cid] = {"items": items, "exclusions": exclusions,
                        "stats": {"rows": len(rows), "films": len(films), "eligible": len(ranked),
                                  "detailed": len(candidates),
                                  "minSitelinks": min((c["sitelinks"] for c in chosen), default=0)}}
    results["_directorBatches"] = directors.batches
    results["_detailBatches"] = details.batches
    return results, films


TRACE_QUERY = """# group3a:trace
SELECT ?name ?item ?sitelinks ?cls ?clsLabel WHERE {{
  VALUES ?name {{ {names} }}
  ?item rdfs:label ?name .
  ?item {sitelinks} ?sitelinks .
  FILTER(?sitelinks >= 20)
  OPTIONAL {{
    ?item wdt:P31 ?cls .
    ?cls rdfs:label ?clsLabel .
    FILTER(LANG(?clsLabel) IN ("en", "mul"))
  }}
}}"""


def sparql_literal(text: str, lang: str) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"@' + lang


def exclusion_reason_for(label: str, exclusions: dict) -> str | None:
    for reason, entries in exclusions.items():
        if any(e == label or e.startswith(label + " (") for e in entries):
            return reason
    return None


def trace_missing(store: RawStore, cid: str, names: list[str], exclusions: dict,
                  row_qids: set[str]) -> list[str]:
    """Live, exact-label lookup for missing key items: QID, P31, label language, reason.

    Only for names that are missing (a handful of exact literals, no global scan).
    Diagnostic only: it never fails the build.
    """
    if not names:
        return []
    literals = " ".join(sparql_literal(n, lang) for n in names for lang in ("en", "mul"))
    try:
        rows, _ = run_sparql(store, f"qlever-trace-{cid}", f"qlever-trace-{cid}.json",
                             f"QLever Wikidata SPARQL: missing key item trace ({cid})",
                             TRACE_QUERY.format(names=literals, sitelinks=store.sitelinks_path))
    except Exception as exc:  # diagnostics must never break the build
        return [f"Trace failed: {exc}"]
    found: dict[str, dict] = {}
    for row in rows:
        qid = qid_of(bval(row, "item"))
        if not qid:
            continue
        rec = found.setdefault(qid, {"name": bval(row, "name") or "", "langs": set(), "classes": set(),
                                     "sitelinks": int(to_float(bval(row, "sitelinks")) or 0)})
        rec["langs"].add(bval_lang(row, "name") or "?")
        if bval(row, "clsLabel"):
            rec["classes"].add(bval(row, "clsLabel"))
    lines = []
    for name in names:
        hits = sorted(((q, r) for q, r in found.items() if r["name"].casefold() == name.casefold()),
                      key=lambda x: -x[1]["sitelinks"])
        if not hits:
            lines.append(f"{name}: no Wikidata item with this @en/@mul label and ≥ 20 sitelinks")
            continue
        for qid, rec in hits[:2]:
            reason = exclusion_reason_for(rec["name"], exclusions)
            if reason:
                verdict = f"excluded — {reason}"
            elif qid in row_qids:
                verdict = ("in the film index but not selected (ranked below the target or the "
                           f"top-{FILM_DETAIL_LIMIT} detail limit)")
            else:
                verdict = "not in the film index (class or sitelinks)"
            lines.append(f"{name}: {qid}, {rec['sitelinks']} sitelinks — label language: "
                         f"{', '.join(sorted(rec['langs']))} — P31: {', '.join(sorted(rec['classes'])) or 'none'}"
                         f" — {verdict}")
    return lines


# --------------------------------------------------------------------------
# TV series — the same two light stages
#   Stage 1: index (QID, sitelinks, label); names and same-named adaptations in Python.
#   Stage 2: P580 / P577 / P582 / P1113 for the top <= 320 (sitelinks >= 30), batches <= 120;
#            then P31 / P136 / P495 for the filtered top <= 160 per category.
# --------------------------------------------------------------------------
SERIES_INDEX_QUERY = f"""# group3a:series-index
SELECT ?series ?sl ?label WHERE {{
  VALUES ?cls {{ {" ".join("wd:" + q for q in SERIES_CLASSES)} }}
  ?series wdt:P31 ?cls .
  ?series {SITELINKS_TOKEN} ?sl .
  FILTER(?sl >= {SERIES_ROW_MIN_SITELINKS})
  ?series rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
}}"""

# Flat single-property queries (no UNION; see FILM_PROP_QUERIES). P577 is asked only for
# series without an exact P580 start year.
SERIES_PROP_QUERIES = {
    "P580": """# group3a:series-p580
SELECT ?series ?st ?t ?prec ?rank WHERE {{
  {values}
  ?series p:P580 ?st .
  ?st wikibase:rank ?rank .
  ?st psv:P580 ?tv .
  ?tv wikibase:timeValue ?t ;
      wikibase:timePrecision ?prec .
  FILTER(?prec >= 9 && ?rank != wikibase:DeprecatedRank)
}}""",
    "P577": """# group3a:series-p577
SELECT ?series ?st ?t ?prec ?rank WHERE {{
  {values}
  ?series p:P577 ?st .
  ?st wikibase:rank ?rank .
  ?st psv:P577 ?tv .
  ?tv wikibase:timeValue ?t ;
      wikibase:timePrecision ?prec .
  FILTER(?prec >= 9 && ?rank != wikibase:DeprecatedRank)
}}""",
    "P582": """# group3a:series-p582
SELECT ?series ?st ?t ?prec ?rank WHERE {{
  {values}
  ?series p:P582 ?st .
  ?st wikibase:rank ?rank .
  ?st psv:P582 ?tv .
  ?tv wikibase:timeValue ?t ;
      wikibase:timePrecision ?prec .
  FILTER(?prec >= 9 && ?rank != wikibase:DeprecatedRank)
}}""",
    "P1113": """# group3a:series-p1113
SELECT ?series ?st ?amount ?rank WHERE {{
  {values}
  ?series p:P1113 ?st .
  ?st wikibase:rank ?rank .
  ?st psv:P1113 ?qv .
  ?qv wikibase:quantityAmount ?amount .
  FILTER(?rank != wikibase:DeprecatedRank)
}}""",
}

SERIES_META_QUERIES = {
    "P31": """# group3a:series-p31
SELECT ?item ?val ?valLabel WHERE {{
  {values}
  ?item wdt:P31 ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
}}""",
    "P136": """# group3a:series-p136
SELECT ?item ?val ?valLabel WHERE {{
  {values}
  ?item wdt:P136 ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
}}""",
    "P495": """# group3a:series-p495
SELECT ?item ?val ?valLabel ?iso WHERE {{
  {values}
  ?item wdt:P495 ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
  OPTIONAL {{ ?val wdt:P298 ?iso }}
}}""",
}


class SeriesDetailResolver:
    """Stage 2 for series: P580, P577 (only where P580 has no exact year), P582 and P1113.

    One flat single-property query per batch of <= 120 series (no UNION)."""

    def __init__(self, store: RawStore):
        self.store = store
        self.batches = 0
        self.rows = 0

    def _fetch(self, series: dict[str, dict], prop: str, qids: list[str]) -> None:
        if not qids:
            return
        rows, batches = run_values(self.store, f"qlever-series-{prop.lower()}",
                                   f"QLever Wikidata SPARQL: series {prop}", SERIES_PROP_QUERIES[prop],
                                   "series", qids, SERIES_BATCH)
        self.batches += batches
        self.rows += len(rows)
        for row in rows:
            item = series.get(qid_of(bval(row, "series")) or "")
            st = bval(row, "st")
            if item is None or "statements" not in item or not st:
                continue
            if bval(row, "rank") == RANK_DEPRECATED:
                continue
            item["statements"][st] = {
                "prop": prop,
                "year": parse_rdf_year(bval(row, "t")),
                "precision": int(to_float(bval(row, "prec")) or 0),
                "amount": to_float(bval(row, "amount")),
                "preferred": bval(row, "rank") == RANK_PREFERRED,
            }

    def lookup(self, series: dict[str, dict], qids: list[str]) -> None:
        for qid in qids:
            series[qid]["statements"] = {}
        self._fetch(series, "P580", qids)
        no_start = [q for q in qids if not exact_years(series[q], "P580")]
        self._fetch(series, "P577", no_start)
        self._fetch(series, "P582", qids)
        self._fetch(series, "P1113", qids)


def exact_years(item: dict, prop: str) -> list[int]:
    return sorted(s["year"] for s in item["statements"].values()
                  if s["prop"] == prop and s["year"] is not None
                  and s["precision"] >= MIN_TIME_PRECISION)


def resolve_debut(item: dict) -> tuple[int | None, str]:
    for prop in ("P580", "P577"):
        years = exact_years(item, prop)
        if years:
            return years[0], prop
    return None, "No exact debut year (P580 / P577, precision ≥ year)"


def resolve_end(item: dict, max_year: int) -> tuple[int | None, str]:
    """End year of a FINISHED series, or (None, reason)."""
    ends = [s for s in item["statements"].values() if s["prop"] == "P582"]
    if not ends:
        return None, "Ongoing, or no exact end year (P582)"
    starts = [s for s in item["statements"].values() if s["prop"] == "P580"]
    start_years = [s["year"] for s in starts if s["year"] is not None]
    end_years = [s["year"] for s in ends if s["year"] is not None]
    if len(starts) > len(ends) or (start_years and end_years and max(start_years) > max(end_years)):
        return None, "Cancelled and revived (P580 after the last P582): ongoing or unclear"
    years = exact_years(item, "P582")
    if not years:
        return None, "End date (P582) not exact to the year"
    end = years[-1]
    if end > max_year:
        return None, f"Ends after {max_year} (not finished)"
    return end, ""


def resolve_episodes(item: dict) -> tuple[int | None, str]:
    stmts = [s for s in item["statements"].values() if s["prop"] == "P1113" and s["amount"] is not None]
    if not stmts:
        return None, "No episode count (P1113)"
    values = [s["amount"] for s in stmts]
    hi, lo = max(values), min(values)
    if hi - lo > max(hi * EPISODES_CONFLICT_PCT / 100.0, EPISODES_CONFLICT_ABS):
        return None, (f"Episode count conflict > max({EPISODES_CONFLICT_PCT:g}%, "
                      f"{EPISODES_CONFLICT_ABS} episodes)")
    preferred = [s["amount"] for s in stmts if s["preferred"]]
    value = int(round(statistics.median(preferred or values)))
    if not EPISODES_MIN <= value <= EPISODES_MAX:
        return None, f"Episode count outside {EPISODES_MIN}–{EPISODES_MAX}"
    return value, ""


def fetch_rest_countries(store: RawStore) -> dict[str, str]:
    """{ISO alpha-3: REST Countries short common name}."""
    print("Fetching REST Countries v3.1 source file (GitLab)...", flush=True)
    errors = []
    for url in REST_COUNTRIES_URLS:
        try:
            _, data = http_fetch(url, label="REST Countries countriesV3.1.json")
            parsed = json.loads(data.decode("utf-8"))
        except FetchError as exc:
            errors.append(str(exc))
            continue
        except ValueError:
            errors.append(f"{url}: response is not valid JSON")
            continue
        if not isinstance(parsed, list) or len(parsed) < 150:
            errors.append(f"{url}: unexpected structure")
            continue
        store.save("rest", "rest-countries-v3.1.json", url, data,
                   "REST Countries v3.1 source file (official GitLab repository)")
        names = {}
        for c in parsed:
            if isinstance(c, dict):
                iso = str(c.get("cca3") or "").upper()
                name = ((c.get("name") or {}).get("common") or "").strip()
                if len(iso) == 3 and name:
                    names[iso] = COUNTRY_SHORT_OVERRIDES.get(iso, name)
        return names
    raise FetchError("REST Countries could not be fetched: " + " | ".join(errors))


class SeriesMetaResolver:
    """P31 classes, P136 genres and P495 countries for the top candidates only."""

    def __init__(self, store: RawStore, iso_to_name: dict[str, str]):
        self.store = store
        self.iso_to_name = iso_to_name
        self.cache: dict[str, dict] = {}
        self.batches = 0
        self.unmapped = 0

    def lookup(self, qids: list[str]) -> None:
        """Three flat queries (P31, P136, P495 + ISO), each in batches of <= 160 (no UNION)."""
        todo = [q for q in dict.fromkeys(qids) if q not in self.cache]
        if not todo:
            return
        found: dict[str, dict[str, dict]] = {q: {"P31": {}, "P136": {}, "P495": {}} for q in todo}
        for kind, template in SERIES_META_QUERIES.items():
            rows, batches = run_values(self.store, f"qlever-series-{kind.lower()}",
                                       f"QLever Wikidata SPARQL: series {kind}", template, "item",
                                       todo, QID_BATCH)
            self.batches += batches
            for row in rows:
                qid = qid_of(bval(row, "item"))
                label = (bval(row, "valLabel") or "").strip()
                val = bval(row, "val") or label
                if qid not in found or not label:
                    continue
                rec = found[qid][kind].setdefault(val, {})
                take_label(rec, label, bval_lang(row, "valLabel"))
                if kind == "P495" and bval(row, "iso"):
                    rec["iso"] = (bval(row, "iso") or "").upper()
        for qid, meta in found.items():
            countries = []
            for rec in meta["P495"].values():
                short = self.iso_to_name.get(rec.get("iso", ""))
                if not short:
                    self.unmapped += 1
                countries.append(short or rec["label"])
            self.cache[qid] = {"P31": sorted(r["label"] for r in meta["P31"].values()),
                               "P136": sorted(r["label"] for r in meta["P136"].values()),
                               "P495": sorted(set(countries))}

    def get(self, qid: str) -> dict:
        return self.cache.get(qid, {"P31": [], "P136": [], "P495": []})


def series_genre(meta: dict) -> str:
    """Anime (class or genre) first, then the P136 genre, then a genre-like P31 class."""
    rules = [(g, pat) for pat, g in GENRE_RULES]
    texts = meta["P31"] + meta["P136"]
    if first_rule_match(texts, rules[:1]):
        return "Anime"
    for source in (meta["P136"], meta["P31"]):
        hit = first_rule_match(source, rules)
        if hit:
            return hit[0]
    return GENRE_DEFAULT


def series_sub(meta: dict) -> str:
    """'Drama · USA', 'Anime · Japan' — short genre + short country (never 'Miniseries')."""
    genre = series_genre(meta)
    place = series_place(meta["P495"])
    return f"{genre} · {place}" if place else genre


def series_place(countries: list[str]) -> str:
    """One main country; at most two short codes ("USA / UK") so small screens never overflow."""
    if not countries:
        return ""
    if len(countries) == 1:
        return countries[0]
    codes = [c for c in SHORT_COUNTRY_ORDER if c in countries]
    if len(codes) >= 2:
        return " / ".join(codes[:2])
    return codes[0] if codes else countries[0]


def build_series(store: RawStore, now_year: int, iso_to_name: dict[str, str]) -> dict:
    print("Fetching the TV series index (QID, sitelinks, label) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, "qlever-series-index", "qlever-series-index.json",
                                "QLever Wikidata SPARQL: TV series index (QID, sitelinks, label)",
                                SERIES_INDEX_QUERY)
    series = collect_index(rows, "series")
    rivals = rival_names(list(series.values()), SERIES_ROW_MIN_SITELINKS)
    meta = SeriesMetaResolver(store, iso_to_name)
    max_year = min(MAX_YEAR, now_year)
    by_rank = sorted(series.values(), key=lambda x: (-x["sitelinks"], x["label"]))
    # Stage 1 decisions in Python; stage 2 only for the top 320 (enough left after ongoing
    # series are dropped for the 100 finished series of the episodes category).
    candidates = [it["qid"] for it in by_rank
                  if it["sitelinks"] >= SERIES_DETAIL_MIN_SITELINKS
                  and name_problem(it["label"], year_category=True) is None
                  and it["qid"] not in rivals][:SERIES_DETAIL_LIMIT]
    print(f"Fetching series details for the top {len(candidates)} series...", flush=True)
    details = SeriesDetailResolver(store)
    details.lookup(series, candidates)
    detailed = set(candidates)

    def ranked_for(min_sitelinks: int, exclusions: dict, kind: str) -> list[dict]:
        out = []
        for item in by_rank:
            if item["sitelinks"] < min_sitelinks:
                continue
            tag = item["label"]
            problem = name_problem(tag, year_category=True)
            if problem:
                add_exclusion(exclusions, problem, tag)
                continue
            if item["qid"] in rivals:
                add_exclusion(exclusions, f"Same name as another series with ≥ {SERIES_ROW_MIN_SITELINKS} "
                                          f"sitelinks (adaptation / ambiguous; both excluded)",
                              f"{tag} ({item['qid']}; also {', '.join(rivals[item['qid']])})")
                continue
            if item["qid"] not in detailed:
                continue                    # below the top-320 detail limit: never asked
            if kind == "debut":
                year, how = resolve_debut(item)
                if year is None:
                    add_exclusion(exclusions, how, tag)
                    continue
                if year > max_year:
                    add_exclusion(exclusions, f"Debut after {max_year}", f"{tag} ({year})")
                    continue
                out.append({**item, "value": year, "prop": how})
            else:
                end, reason = resolve_end(item, max_year)
                if end is None:
                    add_exclusion(exclusions, reason, tag)
                    continue
                value, reason = resolve_episodes(item)
                if value is None:
                    add_exclusion(exclusions, reason, tag)
                    continue
                out.append({**item, "value": value, "prop": "P1113"})
        return out

    def check_for(exclusions: dict, rules):
        def check(c: dict) -> dict | None:
            m = meta.get(c["qid"])
            hit = first_rule_match(m["P31"] + m["P136"], rules)
            if hit:
                add_exclusion(exclusions, hit[0], f"{c['label']} ({hit[1]})")
                return None
            return {**c, "sub": series_sub(m)}
        return check

    results = {}
    for cid, kind, min_sl, target, rules in (
            ("tv-series-debut", "debut", DEBUT_MIN_SITELINKS, DEBUT_TARGET, SERIES_DENY_RULES),
            ("tv-series-episodes", "episodes", EPISODES_MIN_SITELINKS, EPISODES_TARGET,
             SERIES_DENY_RULES)):
        exclusions: dict[str, list[str]] = {}
        ranked = ranked_for(min_sl, exclusions, kind)
        chosen = select_with_enrichment(ranked, target, meta.lookup, check_for(exclusions, rules))
        items = [{
            "id": c["qid"],
            "label": c["label"],
            "sub": c["sub"],
            "value": c["value"],
            "display": fmt_year(c["value"]) if kind == "debut" else f"{c['value']} episodes",
            "sourceRef": f"Wikidata {c['qid']} {c['prop']}" + (" + P582" if kind == "episodes" else ""),
        } for c in chosen]
        results[cid] = {"items": items, "exclusions": exclusions,
                        "stats": {"rows": len(rows), "series": len(series), "eligible": len(ranked),
                                  "detailed": len(candidates),
                                  "minSitelinks": min((c["sitelinks"] for c in chosen), default=0)}}
    results["_metaBatches"] = meta.batches
    results["_detailBatches"] = details.batches
    results["_unmapped"] = meta.unmapped
    return results


# --------------------------------------------------------------------------
# Category files and validation
# --------------------------------------------------------------------------
CATEGORY_SPECS = {
    # id: (title, prompt, unit, asc label, desc label, range)
    "movies-year": ("Movies: Release Year", "Sort these movies by release year.", "year",
                    "Oldest → Newest", "Newest → Oldest", MOVIE_YEAR_RANGE),
    "movies-runtime": ("Movies: Runtime", "Sort these movies by runtime.", "min",
                       "Shortest → Longest", "Longest → Shortest", MOVIE_RUNTIME_RANGE),
    "tv-series-debut": ("TV Series: Debut Year", "Sort these TV series by the year they first aired.",
                        "year", "Oldest → Newest", "Newest → Oldest", DEBUT_RANGE),
    "tv-series-episodes": ("TV Series: Total Episodes", "Sort these TV series by total episodes.",
                           "episodes", "Fewest episodes → Most episodes",
                           "Most episodes → Fewest episodes", EPISODES_RANGE),
}
YEAR_CATEGORIES = ("movies-year", "tv-series-debut")


def make_category(cid: str, source_note: str, sources: list[dict], items: list[dict],
                  generated_at: str) -> dict:
    title, prompt, unit, asc_label, desc_label, _ = CATEGORY_SPECS[cid]
    ordered = sorted(items, key=lambda x: (x["value"], x["label"]))
    return {
        "id": cid,
        "group": GROUP,
        "title": title,
        "prompt": prompt,
        "unit": unit,
        "normalSort": "asc",
        "directions": {"asc": asc_label, "desc": desc_label},
        "drawRules": dict(DRAW_RULES[cid]),
        "sourceNote": source_note,
        "sources": sources,
        "generatedAt": generated_at,
        "generator": GENERATOR,
        "itemCount": len(ordered),
        "items": ordered,
    }


def _walk_empty(value, path: str, errors: list[str]) -> None:
    if value is None:
        errors.append(f"{path}: null")
    elif isinstance(value, str):
        if not value.strip():
            errors.append(f"{path}: empty text")
    elif isinstance(value, float):
        if not math.isfinite(value):
            errors.append(f"{path}: not a finite number")
    elif isinstance(value, dict):
        if not value:
            errors.append(f"{path}: empty object")
        for k, v in value.items():
            _walk_empty(v, f"{path}.{k}", errors)
    elif isinstance(value, list):
        if not value:
            errors.append(f"{path}: empty list")
        for i, v in enumerate(value):
            _walk_empty(v, f"{path}[{i}]", errors)


def expected_display(cid: str, value: int) -> str:
    if cid in YEAR_CATEGORIES:
        return fmt_year(value)
    return f"{value} min" if cid == "movies-runtime" else f"{value} episodes"


def validate_category(cat: dict) -> list[str]:
    errors: list[str] = []
    cid = cat.get("id")
    _walk_empty(cat, cid or "category", errors)
    if cid not in CATEGORY_SPECS:
        return errors + [f"unknown category id: {cid}"]
    if cat.get("normalSort") != "asc":
        errors.append("normalSort must be 'asc'")
    if cat.get("drawRules") != DRAW_RULES[cid]:
        errors.append("drawRules do not match the category specification")
    items = cat.get("items") or []
    lo, hi = CATEGORY_SPECS[cid][5]
    if not lo <= len(items) <= hi:
        errors.append(f"item count {len(items)} is outside {lo}-{hi}")
    if cat.get("itemCount") != len(items):
        errors.append("itemCount does not match items")
    ids, labels = set(), set()
    for i, item in enumerate(items):
        for key in ("id", "label", "sub", "display", "sourceRef"):
            if not isinstance(item.get(key), str) or not item[key].strip():
                errors.append(f"items[{i}].{key}: missing or not text")
        value = item.get("value")
        if isinstance(value, bool) or not isinstance(value, int):
            errors.append(f"items[{i}].value: must be a whole number")
            continue
        label, sub = str(item.get("label", "")), str(item.get("sub", ""))
        if item.get("display") != expected_display(cid, value):
            errors.append(f"items[{i}].display does not match the value")
        if PAREN_RE.search(label):
            errors.append(f"items[{i}].label contains parentheses: {label}")
        if cid in YEAR_CATEGORIES:
            if not 1800 <= value <= MAX_YEAR:
                errors.append(f"items[{i}].value outside 1800..{MAX_YEAR}: {value}")
            if YEAR_IN_NAME_RE.search(label):
                errors.append(f"items[{i}].label contains a year: {label}")
        if cid == "movies-runtime" and not RUNTIME_MIN <= value <= RUNTIME_MAX:
            errors.append(f"items[{i}].value outside {RUNTIME_MIN}..{RUNTIME_MAX}: {value}")
        if cid == "tv-series-episodes":
            if not EPISODES_MIN <= value <= EPISODES_MAX:
                errors.append(f"items[{i}].value outside {EPISODES_MIN}..{EPISODES_MAX}: {value}")
            if "miniseries" in sub.casefold() or "mini-series" in sub.casefold():
                errors.append(f"items[{i}].sub gives the episode count away: {sub}")
        if re.search(r"\d", sub):
            errors.append(f"items[{i}].sub contains digits (could give the value away): {sub}")
        if item.get("id") in ids:
            errors.append(f"items[{i}].id duplicated: {item.get('id')}")
        ids.add(item.get("id"))
        if label.casefold() in labels:
            errors.append(f"items[{i}].label duplicated: {label}")
        labels.add(label.casefold())
    return errors


# --------------------------------------------------------------------------
# Report
# --------------------------------------------------------------------------
def md(text) -> str:
    return str(text).replace("|", "\\|").replace("\n", " ")


def item_table(items: list[dict], title: str) -> list[str]:
    lines = [f"**{title}**", "", "| label | sub | display | sourceRef |", "|---|---|---|---|"]
    for it in items:
        lines.append(f"| {md(it['label'])} | {md(it['sub'])} | {md(it['display'])} | {md(it['sourceRef'])} |")
    return lines + [""]


def find_label(items: list[dict], name: str) -> dict | None:
    return next((it for it in items if it["label"].casefold() == name.casefold()), None)


def category_section(cat: dict, info: dict, rng: random.Random) -> list[str]:
    items = cat["items"]
    lo, hi = CATEGORY_SPECS[cat["id"]][5]
    lines = [f"### {cat['id']} — {cat['title']}", "",
             f"- Items: **{len(items)}** (allowed {lo}–{hi})",
             f"- sourceNote: {cat['sourceNote']}",
             f"- drawRules: `{json.dumps(cat['drawRules'])}`",
             f"- normalSort: `{cat['normalSort']}` (asc: {cat['directions']['asc']}; "
             f"desc: {cat['directions']['desc']})"]
    lines += [f"- {n}" for n in info.get("notes", [])] + [""]
    lines += ["**Key item check**", "", "| check | result | item |", "|---|---|---|"]
    for name, found in info["checks"]:
        lines.append(f"| {md(name)} | PASS | {md(found['label'])} — {md(found['sub'])} — {md(found['display'])} |"
                     if found else f"| {md(name)} | FAIL | not in pool |")
    if info.get("missingTrace"):
        lines += ["", "**Missing key item trace (live Wikidata via QLever)**", ""]
        lines += [f"- {md(t)}" for t in info["missingTrace"]]
    lines += ["", "**Must-be-excluded check**", "", "| item | result |", "|---|---|"]
    for name, found in info["absent"]:
        lines.append(f"| {md(name)} | " + (f"FAIL — still in pool ({md(found['display'])})"
                                            if found else "PASS — not in pool") + " |")
    lines.append("")
    if items:
        by_value = sorted(items, key=lambda x: (x["value"], x["label"]))
        lines += item_table(by_value[:3], "Lowest 3")
        lines += item_table(list(reversed(by_value[-3:])), "Highest 3")
        lines += item_table(rng.sample(items, min(6, len(items))), "Random 6 samples")
    exclusions = info.get("exclusions") or {}
    if exclusions:
        lines += ["**Excluded during verification (not draw-rule related)**", ""]
        for reason, names in sorted(exclusions.items()):
            shown = ", ".join(names[:25]) + (f", … (+{len(names) - 25} more)" if len(names) > 25 else "")
            lines.append(f"- {md(reason)}: {len(names)} — {md(shown)}")
        lines.append("")
    errors = info.get("errors") or []
    if errors:
        lines.append(f"**Null/broken record test: FAIL ({len(errors)} problems)**")
        lines += [f"- {md(e)}" for e in errors[:30]]
    else:
        lines.append("**Null/broken record test: PASS — 0 null or broken records**")
    return lines + [""]


def write_report(path: Path, generated_at: str, store: RawStore, sections: list[tuple[dict, dict]],
                 status: str, warnings: list[str], failure: str | None) -> None:
    lines = ["# SixUp — Group 3A (Movies and TV Series) Verification Report", "",
             f"- Status: **{status}**", f"- Generated (UTC): {generated_at}",
             f"- Generator: {GENERATOR}",
             "- Pool rule: no item is removed for small gaps or equal values; "
             "the game engine applies `drawRules` when drawing cards.",
             f"- Years: only Wikidata time precision ≥ 9 (exact year); nothing after {MAX_YEAR}.", ""]
    if failure:
        lines += ["## Failure", "", "```", failure.strip()[-3000:], "```", ""]
    if warnings:
        lines += ["## Warnings", ""] + [f"- {md(w)}" for w in warnings] + [""]
    if sections:
        lines += ["## Summary", "", "| category | items | allowed | drawRules | null/broken |",
                  "|---|---|---|---|---|"]
        for cat, info in sections:
            lo, hi = CATEGORY_SPECS[cat["id"]][5]
            result = "0 (PASS)" if not info.get("errors") else f"{len(info['errors'])} (FAIL)"
            lines.append(f"| {cat['id']} | {len(cat['items'])} | {lo}–{hi} | "
                         f"`{json.dumps(cat['drawRules'])}` | {result} |")
        lines.append("")
    lines += ["## Raw source digests (data/raw/ is not committed)", "",
              "| source | retrieved (UTC) | bytes | SHA-256 |", "|---|---|---|---|"]
    for rec in store.records.values():
        lines.append(f"| {md(rec['name'])} | {rec['retrievedAt']} | {rec['bytes']:,} | `{rec['sha256']}` |")
    if not store.records:
        lines.append("| (no source was fetched) | – | – | – |")
    lines.append("")
    if store.sparql_log:
        lines += ["## SPARQL attempts (QLever)", ""] + [f"- {md(e)}" for e in store.sparql_log] + [""]
    if sections:
        lines += ["## Categories", ""]
        for cat, info in sections:
            lines += category_section(cat, info, random.Random(f"{generated_at[:10]}-{cat['id']}"))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
def build_all(store: RawStore, generated_at: str, warnings: list[str]) -> list[tuple[dict, dict]]:
    day, now_year = generated_at[:10], int(generated_at[:4])
    movies, films = build_movies(store, now_year)
    iso_to_name = fetch_rest_countries(store)
    series = build_series(store, now_year, iso_to_name)

    notes = {
        "movies-year": (
            f"Release year — Wikidata P577 (earliest publication date with an exact year, time "
            f"precision ≥ 9) via QLever; director P57. Films (P31 = Q11424 / Q202866 / Q20650540, "
            f"no short films) with ≥ "
            f"{MOVIE_YEAR_MIN_SITELINKS} sitelinks; names with a year, names in parentheses, "
            f"same-named remakes (both copies) and years after {MAX_YEAR} excluded. Retrieved {day}.",
            ["qlever-films-index", "qlever-films-p577", "qlever-films-p2047", "qlever-films-p31",
             "qlever-directors"]),
        "movies-runtime": (
            f"Runtime in minutes — Wikidata P2047 via QLever (unit-converted); director P57. Films "
            f"with ≥ {MOVIE_RUNTIME_MIN_SITELINKS} sitelinks and {RUNTIME_MIN}–{RUNTIME_MAX} min; "
            f"films whose runtimes differ by more than {RUNTIME_CONFLICT_MIN} min (theatrical vs. "
            f"extended cut) and same-named remakes excluded. Retrieved {day}.",
            ["qlever-films-index", "qlever-films-p577", "qlever-films-p2047", "qlever-films-p31",
             "qlever-directors"]),
        "tv-series-debut": (
            f"Debut year — Wikidata P580 (start time), else P577 (publication date), exact year "
            f"only, via QLever; genre P136 and country of origin P495 (REST Countries short names). "
            f"TV, animated and miniseries with ≥ {DEBUT_MIN_SITELINKS} sitelinks; news, talk, game, "
            f"award and reality programmes, soap operas and telenovelas, same-named adaptations (both copies) and years after "
            f"{MAX_YEAR} excluded. Retrieved {day}.",
            ["qlever-series-index", "qlever-series-p580", "qlever-series-p577", "qlever-series-p582",
             "qlever-series-p1113", "qlever-series-p31", "qlever-series-p136", "qlever-series-p495",
             "rest"]),
        "tv-series-episodes": (
            f"Total episodes — Wikidata P1113 via QLever; finished series only (exact P582 end year "
            f"≤ {MAX_YEAR}); ongoing series excluded. {EPISODES_MIN}–{EPISODES_MAX} episodes, ≥ "
            f"{EPISODES_MIN_SITELINKS} sitelinks; episode counts must agree within "
            f"max({EPISODES_CONFLICT_PCT:g}%, {EPISODES_CONFLICT_ABS}); talk, news, game, reality, "
            f"soap opera and telenovela excluded; genre P136 and country P495. Retrieved {day}.",
            ["qlever-series-index", "qlever-series-p580", "qlever-series-p577", "qlever-series-p582",
             "qlever-series-p1113", "qlever-series-p31", "qlever-series-p136", "qlever-series-p495",
             "rest"]),
    }
    sections = []
    for cid, result in (("movies-year", movies["movies-year"]),
                        ("movies-runtime", movies["movies-runtime"]),
                        ("tv-series-debut", series["tv-series-debut"]),
                        ("tv-series-episodes", series["tv-series-episodes"])):
        note, keys = notes[cid]
        cat = make_category(cid, note, store.pick(*keys), result["items"], generated_at)
        st = result["stats"]
        checks = []
        for name in REPORT_CHECKS[cid]:
            found = find_label(cat["items"], name)
            if not found:
                warnings.append(f"{cid} check: '{name}' is not in the pool (see exclusions)")
            checks.append((name, found))
        absent = []
        for name in REPORT_ABSENT_CHECKS[cid]:
            found = find_label(cat["items"], name)
            if found:
                warnings.append(f"{cid} check: '{name}' must not be in the pool")
            absent.append((name, found))
        total = st.get("films", st.get("series"))
        info = {"checks": checks, "absent": absent, "exclusions": result["exclusions"],
                "notes": [f"Stage 1 index rows: {st['rows']}; titles: {total}; stage 2 details asked "
                          f"for the top {st['detailed']} only; eligible after details: {st['eligible']}; "
                          f"lowest kept sitelinks: {st['minSitelinks']}"]}
        missing = [name for name, found in checks if not found]
        if missing and cid.startswith("movies-"):
            info["missingTrace"] = trace_missing(store, cid, missing, result["exclusions"], set(films))
        info["errors"] = validate_category(cat)
        sections.append((cat, info))
    sections[0][1]["notes"].append(f"Film detail lookups (flat P577 / P2047 / P31 queries, no UNION): "
                                   f"{movies['_detailBatches']} query(ies) of ≤ "
                                   f"{FILM_BATCH}; director lookups: {movies['_directorBatches']} batch(es)")
    sections[2][1]["notes"].append(f"Series detail lookups (flat P580 / P577 / P582 / P1113 queries, "
                                   f"no UNION): {series['_detailBatches']} query(ies) of ≤ "
                                   f"{SERIES_BATCH}; genre/country lookups (flat P31 / P136 / P495): {series['_metaBatches']} query(ies); "
                                   f"{series['_unmapped']} country entries without an ISO match "
                                   f"kept the Wikidata label")
    return sections


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--root", default=str(Path(__file__).resolve().parent.parent))
    args = parser.parse_args(argv)
    root = Path(args.root)
    generated_at = utc_now_iso()
    store = RawStore(root)
    warnings: list[str] = []
    report = root / "data" / "reports" / f"{GROUP}-report.md"
    sections: list[tuple[dict, dict]] = []
    try:
        sections = build_all(store, generated_at, warnings)
        failed = [cat["id"] for cat, info in sections if info["errors"]]
        if failed:
            raise DataError("Validation failed for: " + ", ".join(failed) + "; " + " | ".join(
                f"{cat['id']}: {e}" for cat, info in sections for e in info["errors"][:5]))
    except Exception:
        failure = traceback.format_exc()
        print(failure, file=sys.stderr, flush=True)
        write_report(report, generated_at, store, sections, "FAILED — no category file was written",
                     warnings, failure)
        return 1
    out_dir = root / "data" / "categories"
    out_dir.mkdir(parents=True, exist_ok=True)
    for cat, _ in sections:
        (out_dir / f"{cat['id']}.json").write_text(
            json.dumps(cat, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote data/categories/{cat['id']}.json ({cat['itemCount']} items)", flush=True)
    status = "PASSED" if not warnings else "PASSED with warnings"
    write_report(report, generated_at, store, sections, status, warnings, None)
    print(f"Wrote data/reports/{GROUP}-report.md — {status}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
