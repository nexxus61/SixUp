#!/usr/bin/env python3
"""SixUp - Phase 3, Group 5A (economy and technology): verified data pool builder.

Builds five categories in data/categories/:

  countries-gdp.json             Countries: Total GDP              (World Bank NY.GDP.MKTP.CD)
  countries-gdp-per-capita.json  Countries: GDP per Capita         (World Bank NY.GDP.PCAP.CD)
  movies-box-office.json         Movies: Worldwide Box Office      (Wikidata P2142, US dollars)
  websites-apps-launch.json      Websites & Apps: Launch Year      (Wikidata P571 / P577)
  olympic-host-cities.json       Olympic Host Cities: Year         (Wikidata P580 / P585 + P276)

Rules (docs/data-pipeline-standards.md):
  * Python standard library only. Hosts: api.worldbank.org (World Bank Open Data API),
    qlever.dev (Wikidata SPARQL) and gitlab.com (REST Countries source file).
    en.wikipedia.org, www.wikidata.org and query.wikidata.org are never contacted.
  * Every request: 25 s limit, at most 2 retries. HTTP 429 asking for <= 35 s is waited
    out (N + 2 s, inside the retry budget); a longer requested wait fails fast.
  * World Bank: the latest non-empty value per economy (mrv=5); only REST Countries
    `independent == true` states (aggregates and regions are not in REST Countries);
    values 3 or more years older than the reference year (the most common latest year)
    are excluded; the years used are listed in the report.
  * QLever, two light stages per category (sitelinks: direct `wikibase:sitelinks`
    first, `^schema:about/wikibase:sitelinks` once as fallback):
      0. websites only: one flat query per parent class for its direct subclasses
         (wdt:P279) with English labels; only streaming / messaging / social / search /
         e-commerce subclasses are kept (no QID is guessed);
      1. an index of QID + sitelinks + label (@en / @mul) only — no dates, amounts,
         GROUP BY or UNION; parentheses, a year in a website name and same-named rivals
         are decided in Python;
      2. for the top candidates only (films 240, websites 220): one flat VALUES query per
         property (<= 120 QIDs per batch, never UNION).
  * Box office: only US dollar values (Q4917) without a P3005 qualifier or with a
    worldwide one (world / Earth / worldwide); country-level grosses are never used as
    worldwide; preferred rank first; values more than 10 % apart are excluded.
  * Olympic Games are not P31 instances of Q159821 / Q82414: stage 1 is four small flat
    queries (P3450, P179, inverse P527, P361) with VALUES ?series { Summer Winter },
    merged by QID; only main Games labels ("1992 Summer Olympics") are kept, sub-pages,
    bids, Paralympics and Youth Games are dropped; Summer / Winter comes from the series.
  * Host city from P276: venues (stadium, arena, rink, ski area ...) are removed by their
    P31 class; several settlements -> the one with >= 1.8 x the sitelinks of the next
    (Sochi over Krasnaya Polyana), else ambiguous; no settlement but exactly one venue ->
    that venue's P131 (Munich Olympic Stadium -> Munich). Cancelled Games do not count
    as a hosting; future and awarded Games do.
  * Olympic Games: the card label is the host city only; cancelled Games (1916, 1940,
    1944) and Games after 2024 are excluded, and every city that appears for more than
    one Games in the data (Paris, Tokyo, Cortina d'Ampezzo ...) is removed completely.
  * Country names: REST Countries short common names (USA, UK, ...).
  * The pool keeps small gaps and equal values; `drawRules` tell the game engine.
  * Fail-fast: if any fetch or validation fails, no category file is written.

Usage:
  python scripts/fetch_group5a_economy_tech.py [--root PATH]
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
import sys
import time
import traceback
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPT_VERSION = "1.2.0"
GROUP = "group5a"
GENERATOR = f"scripts/fetch_group5a_economy_tech.py v{SCRIPT_VERSION}"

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

ALLOWED_HOSTS = frozenset({"api.worldbank.org", "qlever.dev", "gitlab.com"})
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
VALUES_BATCH = 120                       # QIDs per stage-2 VALUES query
RIVAL_RATIO = 0.4                        # a same-named rival must have >= 40 % of the sitelinks
MIN_TIME_PRECISION = 9                   # 9 = exact year
RANK_DEPRECATED = "http://wikiba.se/ontology#DeprecatedRank"
RANK_PREFERRED = "http://wikiba.se/ontology#PreferredRank"
YEAR_IN_NAME_RE = re.compile(r"\b(1\d{3}|20\d{2})\b")   # four-digit years only
PAREN_RE = re.compile(r"[()\[\]]")

COUNTRY_SHORT_OVERRIDES = {"USA": "USA", "GBR": "UK"}
SHORT_COUNTRY_ORDER = ("USA", "UK")      # shown together as "USA / UK" when both apply

WORLD_BANK_URL = ("https://api.worldbank.org/v2/country/all/indicator/{indicator}"
                  "?format=json&per_page=2000&mrv=5")
WORLD_BANK_MAX_PAGES = 10
USD = "Q4917"                            # United States dollar
SHORT_FILM = "Q24862"
WORLDWIDE_PLACES = {"Q16502": "world", "Q2": "Earth", "Q13780930": "worldwide"}
SUMMER_GAMES, WINTER_GAMES = "Q159821", "Q82414"
CANCELLED_GAMES = (1916, 1940, 1944)
# P276 places: a venue unless one of its classes is a settlement.
VENUE_RE = (r"stadium|arena|venue|\bhall\b|rink|\bski\b|resort|track|\bjump|\bpark\b|theatre|theater|"
            r"building|facility|center|centre|\boval\b|coliseum|mountain|slope")
SETTLEMENT_RE = (r"\bcity\b|\btown\b|village|municipality|commune|comune|settlement|\bcapital\b|metropol|"
                 r"borough|locality|hamlet|census-designated place|county seat")
DOMINANT_HOST_RATIO = 1.8
MAIN_GAMES_RE = re.compile(r"^\d{4}\s+(Summer|Winter)\s+Olympics$")
GAMES_NOISE_RE = re.compile(r"\bat the\b|medal|\bbid|opening|closing|paralympic|youth|torch", re.IGNORECASE)

CATEGORIES = {
    "countries-gdp": {
        "source": "worldbank", "marker": "gdp", "noun": "country",
        "title": "Countries: Total GDP",
        "prompt": "Sort these countries by their total GDP (current US dollars).",
        "indicator": "NY.GDP.MKTP.CD", "select": "value", "minPopulation": None, "staleYears": 3,
        "count": (130, 160), "target": 150, "range": (1, 10 ** 15), "format": "usd_short",
        "unit": "US dollars", "drawRules": {"allowEqual": False, "minGapPct": 10},
        "directions": {"asc": "Smallest → Largest", "desc": "Largest → Smallest"},
    },
    "countries-gdp-per-capita": {
        "source": "worldbank", "marker": "gdppc", "noun": "country",
        "title": "Countries: GDP per Capita",
        "prompt": "Sort these countries by their GDP per person (current US dollars).",
        # The 150 largest economies by total GDP (keeps Luxembourg, Singapore ...);
        # micro-states under 50,000 people are excluded first.
        "indicator": "NY.GDP.PCAP.CD", "select": "gdp", "minPopulation": 50000, "staleYears": 3,
        "count": (130, 160), "target": 150, "range": (1, 10 ** 7), "format": "usd_int",
        "unit": "US dollars", "drawRules": {"allowEqual": False, "minGapPct": 10},
        "directions": {"asc": "Lowest → Highest", "desc": "Highest → Lowest"},
    },
    "movies-box-office": {
        "source": "qlever", "kind": "boxoffice", "marker": "movies", "noun": "film",
        "title": "Movies: Worldwide Box Office",
        "prompt": "Sort these films by their worldwide box office gross.",
        "classes": ("Q11424", "Q202866", "Q20650540"),      # film, animated film, (as specified)
        "indexFloor": 30, "minSitelinks": 45, "rivalMin": 30, "detailLimit": 240,
        "prop": "P2142", "tolerancePct": 10,
        "count": (90, 120), "target": 110, "range": (100_000_000, 10 ** 11), "format": "usd_short",
        "unit": "US dollars", "drawRules": {"allowEqual": False, "minGapPct": 8},
        "directions": {"asc": "Lowest → Highest", "desc": "Highest → Lowest"},
    },
    "websites-apps-launch": {
        "source": "qlever", "kind": "launch", "marker": "websites", "noun": "website or app",
        "title": "Websites & Apps: Launch Year",
        "prompt": "Sort these websites and apps by the year they launched.",
        # website, social networking service, web search engine, web browser, mobile app,
        # Q193424 and video hosting service (as specified); Q42253 is not used.
        "classes": ("Q35127", "Q3220391", "Q4182287", "Q6368", "Q620615", "Q193424", "Q1268865"),
        "subclassParents": ("Q35127", "Q620615"),
        "subclassAllow": (r"stream|messag|video|music|social|search engine|e-?commerce|online shop|marketplace|"
                          r"chat|encyclopedia|wiki|web application|online service|code|software"),
        "subclassDeny": r"news|government|universit|porn|adult|game|fictional|defunct|former",
        "indexFloor": 35, "minSitelinks": 35, "rivalMin": 35, "detailLimit": 220,
        "prop": "P571", "conflict": 2,
        "count": (85, 120), "target": 110, "range": (1990, 2023), "format": "year",
        "unit": "year", "drawRules": {"allowEqual": False, "minGapAbs": 1},
        "directions": {"asc": "Oldest → Newest", "desc": "Newest → Oldest"},
    },
    "olympic-host-cities": {
        "source": "qlever", "kind": "olympics", "marker": "olympics", "noun": "Olympic Games",
        "title": "Olympic Host Cities: Year",
        "prompt": "Sort these Olympic host cities by the year they hosted the Games.",
        "classes": (SUMMER_GAMES, WINTER_GAMES),
        "indexFloor": 25, "minSitelinks": 25, "rivalMin": None, "detailLimit": 120,
        "prop": "P580",
        # Stage 1: the Games are linked to the series, not P31 instances of it.
        "seriesLinks": (("p3450", "?item wdt:P3450 ?series ."), ("p179", "?item wdt:P179 ?series ."),
                        ("p527", "?series wdt:P527 ?item ."), ("p361", "?item wdt:P361 ?series .")),
        "count": (24, 45), "target": 45, "range": (1896, 2024), "format": "year",
        "unit": "year", "drawRules": {"allowEqual": False, "minGapAbs": 2},
        "directions": {"asc": "Oldest → Newest", "desc": "Newest → Oldest"},
    },
}
CATEGORY_IDS = tuple(CATEGORIES)

# -- Class (P31) traps, matched on @en / @mul labels (third element: exemption) ---------
CLASS_DENY = {
    "movies-box-office": (),
    "websites-apps-launch": (
        ("Newspaper, news site or TV channel (P31)",
         r"^(online )?news (website|portal)$|newspaper|news agency|television (channel|network|station)|"
         r"broadcaster|radio station|\bmagazine\b"),             # "social news website" (Reddit) is not news
        ("Government website or body (P31)", r"government|ministry|\bagency\b"),
        ("University or school (P31)", r"universit|college|\bschool\b"),
        ("Video game (P31)", r"^video game$|video game series|^(online|browser|mobile) game$|massively multiplayer"),
        ("Pornographic or adult website (P31)", r"pornograph|adult website|adult entertainment"),
        ("Fictional (P31)", r"fictional"),
    ),
    "olympic-host-cities": (),
}
# Websites: short platform type (first rule that any P31 label matches).
PLATFORM_RULES = (
    (r"software forge|code hosting|version control|repository", "Web Platform"),   # GitHub, not social
    (r"social network|social media|social news|microblog", "Social Media"),
    (r"search engine", "Search Engine"),
    (r"web browser", "Browser"),
    (r"stream|video hosting|video sharing|video on demand|music service", "Streaming"),
    (r"messag|\bchat\b|voip|voice over ip", "Messaging"),
    (r"e-?commerce|online shop|marketplace|retail", "E-Commerce"),
    (r"website|web service|wiki|encyclopedia|forum|portal|web application|blog|repository|platform",
     "Web Platform"),
    (r"\bapp\b|application", "App"),
)

COUNTRY_PART_ISO = {"england": "GBR", "scotland": "GBR", "wales": "GBR", "northern ireland": "GBR"}
HISTORICAL_COUNTRY_ISO = {
    "soviet union": "RUS", "russian empire": "RUS", "west germany": "DEU", "east germany": "DEU",
    "german empire": "DEU", "weimar republic": "DEU", "nazi germany": "DEU", "czechoslovakia": "CZE",
    "kingdom of denmark": "DNK", "kingdom of the netherlands": "NLD", "kingdom of italy": "ITA",
    "kingdom of great britain": "GBR", "united kingdom of great britain and ireland": "GBR",
}

# (name, ID or None, level[, other names]): "key" = warning if missing, "info" = traced only.
# The ID is the ISO alpha-3 code for World Bank categories and the QID for Wikidata ones.
REPORT_CHECKS = {
    "countries-gdp": (("USA", "USA", "key"), ("China", "CHN", "key"), ("Germany", "DEU", "key"),
                      ("Japan", "JPN", "key"), ("India", "IND", "key"), ("UK", "GBR", "key"),
                      ("France", "FRA", "key"), ("Brazil", "BRA", "key"), ("Turkey", "TUR", "key")),
    "countries-gdp-per-capita": (("Luxembourg", "LUX", "key"), ("Switzerland", "CHE", "key"),
                                 ("Norway", "NOR", "key"), ("USA", "USA", "key"), ("Singapore", "SGP", "key"),
                                 ("Germany", "DEU", "key"), ("Japan", "JPN", "key"), ("Turkey", "TUR", "key"),
                                 ("Brazil", "BRA", "key"), ("India", "IND", "key")),
    "movies-box-office": (("Avatar", "Q24871", "key"), ("Avengers: Endgame", "Q23781155", "key"),
                          ("Titanic", "Q44578", "key"), ("Jurassic Park", "Q167726", "key"),
                          ("The Dark Knight", "Q163872", "key"), ("Inception", "Q25188", "key"),
                          ("Frozen", "Q246283", "key"), ("Oppenheimer", "Q108839994", "key")),
    "websites-apps-launch": (("Google", "Q9366", "key", ("Google Search",)), ("YouTube", "Q866", "key"),
                             ("ChatGPT", "Q115564437", "key"), ("Threads", None, "key"),
                             ("Wikipedia", "Q52", "info"),            # live: only "Wikimedia content project"
                             ("Facebook", "Q355", "key"),
                             ("Instagram", "Q209330", "key"), ("WhatsApp", "Q1049511", "key"),
                             ("Reddit", "Q1136", "key"), ("GitHub", "Q364", "key"),
                             ("LinkedIn", "Q213660", "key"),
                             ("TikTok", "Q48938223", "info"), ("Spotify", "Q689141", "info"),
                             ("Netflix", "Q907311", "info"), ("Discord", None, "info"),
                             ("Amazon", "Q3884", "info"), ("Steam", "Q337535", "info")),
    "olympic-host-cities": (("Barcelona", None, "key"), ("Sydney", None, "key"), ("Rio de Janeiro", None, "key"),
                            ("Seoul", None, "key"), ("Munich", None, "key"), ("Sarajevo", None, "key"),
                            ("Sochi", None, "key"), ("Montreal", None, "key"), ("Atlanta", None, "key"),
                            ("Nagano", None, "key"), ("Vancouver", None, "key"),
                            ("Lillehammer", None, "info")),           # 1994: spread over many venues
}
REPORT_ABSENT_CHECKS = {
    "countries-gdp": ("World", "European Union", "Puerto Rico", "Hong Kong"),
    "countries-gdp-per-capita": ("Monaco", "Liechtenstein", "San Marino"),
    "movies-box-office": (),
    "websites-apps-launch": ("Vine", "The New York Times", "World of Warcraft", "Pornhub"),
    "olympic-host-cities": ("Paris", "London", "Tokyo", "Los Angeles", "Athens", "Beijing", "St. Moritz",
                            "Lake Placid", "Innsbruck", "Cortina d'Ampezzo"),
}
# Words ignored when a report check name is matched to a label.
CHECK_STOPWORDS = frozenset({"the", "a", "of"})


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
# Shared Wikidata helpers
# --------------------------------------------------------------------------
def collect_index(rows: list[dict]) -> dict[str, dict]:
    """One record per QID (rows repeat per class and label language); en label beats mul."""
    items: dict[str, dict] = {}
    for row in rows:
        qid = qid_of(bval(row, "item"))
        sl = to_float(bval(row, "sl"))
        label = (bval(row, "label") or "").strip()
        if not qid or sl is None:
            continue
        rec = items.setdefault(qid, {"qid": qid, "sitelinks": int(sl), "label": ""})
        rec["sitelinks"] = max(rec["sitelinks"], int(sl))
        take_label(rec, label, bval_lang(row, "label"))
    return {q: r for q, r in items.items() if r["label"]}


def year_query(marker: str, prop: str, values: str) -> str:
    return f"""# group5a:{marker}-{prop.lower()}
SELECT ?item ?st ?t ?prec ?rank WHERE {{
  {values}
  ?item p:{prop} ?st .
  ?st wikibase:rank ?rank .
  ?st psv:{prop} ?tv .
  ?tv wikibase:timeValue ?t ;
      wikibase:timePrecision ?prec .
  FILTER(?prec >= {MIN_TIME_PRECISION} && ?rank != wikibase:DeprecatedRank)
}}"""


def exists_query(marker: str, prop: str, values: str) -> str:
    return f"""# group5a:{marker}-{prop.lower()}
SELECT ?item ?end WHERE {{
  {values}
  ?item wdt:{prop} ?end .
}}"""


def label_query(marker: str, prop: str, values: str) -> str:
    return f"""# group5a:{marker}-{prop.lower()}
SELECT ?item ?val ?valLabel WHERE {{
  {values}
  ?item wdt:{prop} ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
}}"""


def country_query(marker: str, tag: str, path: str, values: str) -> str:
    return f"""# group5a:{marker}-{tag}
SELECT ?item ?val ?valLabel ?iso WHERE {{
  {values}
  ?item {path} ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
  OPTIONAL {{ ?val wdt:P298 ?iso }}
}}"""


def trace_query(marker: str, values: str) -> str:
    """Missing key items only (a handful of QIDs): label, sitelinks and P31 classes."""
    return f"""# group5a:{marker}-trace
SELECT ?item ?label ?sl ?cls ?clsLabel WHERE {{
  {values}
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
  OPTIONAL {{ ?item wikibase:sitelinks ?sl }}
  OPTIONAL {{ ?item wdt:P31 ?cls . ?cls rdfs:label ?clsLabel . FILTER(LANG(?clsLabel) = "en") }}
}}"""


class Stage2:
    """Runs flat single-property VALUES queries for one category, batch by batch."""

    def __init__(self, store: RawStore, marker: str, noun: str):
        self.store, self.marker, self.noun = store, marker, noun
        self.queries = 0
        self.asked: dict[str, int] = {}

    def run(self, tag: str, build, qids: list[str]) -> list[dict]:
        rows_all: list[dict] = []
        self.asked[tag] = len(qids)
        key = f"qlever-{self.marker}-{tag}"
        for n, start in enumerate(range(0, len(qids), VALUES_BATCH), 1):
            batch = qids[start:start + VALUES_BATCH]
            rows, _ = run_sparql(self.store, f"{key}:{n}", f"{key}-{n}.json",
                                 f"QLever Wikidata SPARQL: {self.noun} {tag.upper()} "
                                 f"(batch {n}, {len(batch)} items)",
                                 build(values_clause("item", batch)))
            self.queries += 1
            rows_all.extend(rows)
        return rows_all


def collect_years(rows: list[dict]) -> dict[str, dict[str, tuple[int, bool]]]:
    """qid -> {statement: (year, preferred)}; exact years only, deprecated rank skipped."""
    out: dict[str, dict[str, tuple[int, bool]]] = {}
    for row in rows:
        qid, st = qid_of(bval(row, "item")), bval(row, "st")
        if not qid or not st or bval(row, "rank") == RANK_DEPRECATED:
            continue
        if int(to_float(bval(row, "prec")) or 0) < MIN_TIME_PRECISION:
            continue
        year = parse_rdf_year(bval(row, "t"))
        if year is not None:
            out.setdefault(qid, {})[st] = (year, bval(row, "rank") == RANK_PREFERRED)
    return out


def choose_year(statements: dict[str, tuple[int, bool]], tolerance: int,
                prefer_rank: bool = False, refound_gap: int | None = None) -> tuple[int | None, str | None]:
    """Earliest exact year. With prefer_rank, preferred-rank years that agree within
    `tolerance` win and normal-rank re-founding years are ignored (Nintendo 1889) —
    unless the preferred year is more than `refound_gap` years after another exact
    year (Torino FC 1906 / 2005): then it is a conflict ("refounded ..."). Without
    preferred years every value must agree within `tolerance`."""
    if not statements:
        return None, "none"
    preferred = sorted({y for y, p in statements.values() if p})
    if prefer_rank and preferred and preferred[-1] - preferred[0] <= tolerance:
        earlier = sorted({y for y, p in statements.values() if not p and y < preferred[0] - (refound_gap or 0)})
        if refound_gap is not None and earlier:
            return None, "refounded " + " / ".join(str(y) for y in earlier + preferred)
        return preferred[0], None
    years = sorted({y for y, _ in statements.values()})
    if years[-1] - years[0] > tolerance:
        return None, " / ".join(str(y) for y in years)
    return min(preferred or years), None


def collect_labels(rows: list[dict]) -> dict[str, dict[str, dict]]:
    """qid -> {value IRI: {label (en > mul), iso}}."""
    out: dict[str, dict[str, dict]] = {}
    for row in rows:
        qid = qid_of(bval(row, "item"))
        label = (bval(row, "valLabel") or "").strip()
        if not qid or not label:
            continue
        rec = out.setdefault(qid, {}).setdefault(bval(row, "val") or label, {})
        take_label(rec, label, bval_lang(row, "valLabel"))
        if bval(row, "iso"):
            rec["iso"] = (bval(row, "iso") or "").strip().upper()
    return out


def label_list(found: dict[str, dict[str, dict]], qid: str) -> list[str]:
    return sorted({r["label"] for r in found.get(qid, {}).values()})


def country_names(found: dict[str, dict[str, dict]], qid: str,
                  iso_to_name: dict[str, str], counter: dict) -> list[tuple[str, str, bool]]:
    """[(short name, ISO or '', historical)]: REST Countries short name when the ISO code
    maps; historical states without a code (Kingdom of Prussia) map to today's country."""
    out = []
    for rec in found.get(qid, {}).values():
        iso, historical = rec.get("iso", ""), False
        part = COUNTRY_PART_ISO.get(rec["label"].casefold())
        if not iso_to_name.get(iso) and part:
            iso = part                                   # England -> UK, present-day
        if not iso_to_name.get(iso):
            key = re.sub(r"[‐-―−]", "-", rec["label"].casefold())
            iso, historical = HISTORICAL_COUNTRY_ISO.get(key, ""), True
        short = iso_to_name.get(iso)
        if not short:
            counter["unmapped"] = counter.get("unmapped", 0) + 1
        out.append((short or rec["label"], iso if short else "", historical and bool(short)))
    return sorted(set(out))


def place_of(countries: list[tuple]) -> str:
    """One country; two short ones at most ("USA / UK"). Present-day ISO countries first;
    a historical state counts only when no present-day country is given (Baku State
    University: Azerbaijan, not "Azerbaijan / Russia")."""
    if not countries:
        return ""
    modern = sorted({c[0] for c in countries if c[1] and not (len(c) > 2 and c[2])})
    historical = sorted({c[0] for c in countries if c[1] and len(c) > 2 and c[2]})
    names = modern or historical or sorted({c[0] for c in countries})
    if len(names) == 1:
        return names[0]
    ordered = [c for c in SHORT_COUNTRY_ORDER if c in names] + [n for n in names if n not in SHORT_COUNTRY_ORDER]
    return " / ".join(ordered[:2])


def class_problem(labels: list[str], rules) -> tuple[str, str] | None:
    """First (reason, label) whose pattern matches a P31 label, unless the rule's
    exemption pattern matches any label of the item (a university that is also a
    research institute)."""
    for rule in rules:
        reason, pattern = rule[0], rule[1]
        exempt = rule[2] if len(rule) > 2 else None
        if exempt and any(re.search(exempt, t.casefold()) for t in labels):
            continue
        hit = next((t for t in labels if re.search(pattern, t.casefold())), None)
        if hit:
            return reason, hit
    return None


# --------------------------------------------------------------------------
# REST Countries with region, population and independence (World Bank categories)
# --------------------------------------------------------------------------
def fetch_rest_countries(store: RawStore) -> dict[str, dict]:
    """{ISO alpha-3: {name (short), region, population, independent}}."""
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
        out = {}
        for c in parsed:
            if not isinstance(c, dict):
                continue
            iso = str(c.get("cca3") or "").upper()
            name = ((c.get("name") or {}).get("common") or "").strip()
            if len(iso) == 3 and name:
                population = c.get("population")
                out[iso] = {"name": COUNTRY_SHORT_OVERRIDES.get(iso, name),
                            "region": str(c.get("region") or "").strip(),
                            "population": population if isinstance(population, (int, float)) else None,
                            "independent": c.get("independent") is True}
        return out
    raise FetchError("REST Countries could not be fetched: " + " | ".join(errors))


# --------------------------------------------------------------------------
# World Bank Open Data API
# --------------------------------------------------------------------------
def fetch_world_bank(store: RawStore, indicator: str) -> list[dict]:
    """All pages of one indicator (mrv=5: the five most recent years per economy)."""
    rows: list[dict] = []
    page, pages = 1, 1
    while page <= pages:
        url = WORLD_BANK_URL.format(indicator=indicator) + (f"&page={page}" if page > 1 else "")
        print(f"Fetching World Bank {indicator} (page {page})...", flush=True)
        status, data = http_fetch(url, label=f"World Bank {indicator}")
        try:
            parsed = json.loads(data.decode("utf-8"))
        except ValueError:
            raise FetchError(f"World Bank {indicator}: response is not JSON — {describe_response(status, data)}")
        if not (isinstance(parsed, list) and len(parsed) >= 2 and isinstance(parsed[0], dict)
                and isinstance(parsed[1], list)):
            raise FetchError(f"World Bank {indicator}: unexpected structure — {describe_response(status, data)}")
        pages = int(parsed[0].get("pages") or 1)
        if pages > WORLD_BANK_MAX_PAGES:
            raise FetchError(f"World Bank {indicator}: {pages} pages (more than {WORLD_BANK_MAX_PAGES})")
        store.save(f"worldbank-{indicator}:{page}", f"worldbank-{indicator}-{page}.json", url, data,
                   f"World Bank Open Data API: {indicator} (page {page} of {pages})")
        rows.extend(r for r in parsed[1] if isinstance(r, dict))
        page += 1
    if not rows:
        raise DataError(f"World Bank {indicator}: no rows")
    return rows


def world_bank_series(rows: list[dict]) -> dict[str, dict]:
    """ISO alpha-3 -> {"name": World Bank name, "values": {year: value}} (empty values skipped)."""
    out: dict[str, dict] = {}
    for r in rows:
        iso = str(r.get("countryiso3code") or "").upper()
        year = str(r.get("date") or "")
        if len(iso) != 3 or not year.isdigit():
            continue
        rec = out.setdefault(iso, {"name": str((r.get("country") or {}).get("value") or iso), "values": {}})
        value = r.get("value")
        if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value):
            rec["values"][int(year)] = float(value)
    return out


def fmt_usd_short(value: int) -> str:
    """$27.7T, $1.12T, $450B, $18.4B, $836M — three significant digits."""
    scales = ((10 ** 12, "T"), (10 ** 9, "B"), (10 ** 6, "M"), (10 ** 3, "K"))
    for n, (scale, suffix) in enumerate(scales):
        if value >= scale:
            x = value / scale
            text = f"{x:.{2 if x < 10 else 1 if x < 100 else 0}f}"
            if float(text) >= 1000 and n > 0:               # 999.6B -> $1.00T
                scale, suffix = scales[n - 1]
                x = value / scale
                text = f"{x:.2f}"
            return f"${text}{suffix}"
    return f"${value:,}"


def fmt_value(spec: dict, value: int) -> str:
    if spec["format"] == "usd_short":
        return fmt_usd_short(value)
    if spec["format"] == "usd_int":
        return f"${value:,}"
    return str(value)


def build_world_bank(store: RawStore, cid: str, countries: dict[str, dict], cache: dict) -> dict:
    spec = CATEGORIES[cid]
    indicator = spec["indicator"]
    if indicator not in cache:
        cache[indicator] = world_bank_series(fetch_world_bank(store, indicator))
    series = cache[indicator]
    exclusions: dict[str, list[str]] = {}
    eligible = {}
    for iso, rec in sorted(series.items(), key=lambda x: x[1]["name"]):
        info = countries.get(iso)
        if not rec["values"]:
            add_exclusion(exclusions, "No value in the five most recent years", rec["name"])
        elif info is None:
            add_exclusion(exclusions, "Aggregate or region code (not in REST Countries)", rec["name"])
        elif not info["independent"]:
            add_exclusion(exclusions, "Not an independent state (REST Countries)", info["name"])
        elif spec["minPopulation"] and (info["population"] or 0) < spec["minPopulation"]:
            add_exclusion(exclusions, f"Population under {spec['minPopulation']:,} (REST Countries micro-state)",
                          f"{info['name']} {int(info['population'] or 0):,}")
        elif info["region"] not in ("Africa", "Americas", "Asia", "Europe", "Oceania"):
            add_exclusion(exclusions, "No region (REST Countries)", info["name"])
        else:
            year = max(rec["values"])
            eligible[iso] = {"name": info["name"], "region": info["region"], "year": year,
                             "value": int(round(rec["values"][year]))}
    latest = {}
    for c in eligible.values():
        latest[c["year"]] = latest.get(c["year"], 0) + 1
    reference = max(latest, key=lambda y: (latest[y], y)) if latest else 0
    fresh = {}
    for iso, c in eligible.items():
        if reference - c["year"] >= spec["staleYears"]:
            add_exclusion(exclusions, f"Latest value {spec['staleYears']}+ years older than {reference}",
                          f"{c['name']} {c['year']}")
        elif c["value"] <= 0:
            add_exclusion(exclusions, "Value not positive", c["name"])
        else:
            fresh[iso] = c
    if spec["select"] == "gdp":                       # rank by total GDP (same World Bank source)
        if "NY.GDP.MKTP.CD" not in cache:
            cache["NY.GDP.MKTP.CD"] = world_bank_series(fetch_world_bank(store, "NY.GDP.MKTP.CD"))
        gdp = cache["NY.GDP.MKTP.CD"]
        size = {iso: (gdp.get(iso, {}).get("values") or {0: 0.0}) for iso in fresh}
        order = sorted(fresh, key=lambda iso: -size[iso][max(size[iso])])
        basis = "total GDP"
    else:
        order = sorted(fresh, key=lambda iso: -fresh[iso]["value"])
        basis = "value"
    chosen = order[:spec["target"]]
    for iso in order[spec["target"]:]:
        add_exclusion(exclusions, f"Outside the top {spec['target']} by {basis}", fresh[iso]["name"])
    items = [{
        "id": iso,
        "label": fresh[iso]["name"],
        "sub": fresh[iso]["region"],
        "value": fresh[iso]["value"],
        "display": fmt_value(spec, fresh[iso]["value"]),
        "sourceRef": f"World Bank {indicator} {iso} {fresh[iso]['year']}",
    } for iso in chosen]
    used = {}
    for iso in chosen:
        used[fresh[iso]["year"]] = used.get(fresh[iso]["year"], 0) + 1
    return {"items": items, "exclusions": exclusions,
            "notes": [f"World Bank {indicator}: {len(series)} economies; {len(eligible)} independent states with "
                      f"data; reference year {reference} (latest year of most countries); "
                      f"latest years of eligible states: "
                      + ", ".join(f"{y}: {n}" for y, n in sorted(latest.items(), reverse=True)),
                      "Years used in the pool: " + ", ".join(f"{y}: {n}" for y, n in sorted(used.items(), reverse=True))
                      + f"; selection: top {spec['target']} by {basis}"]}


# --------------------------------------------------------------------------
# QLever: stage 0, stage 1 and stage-2 queries
# --------------------------------------------------------------------------
def index_query(spec: dict, classes: tuple | None = None) -> str:
    classes = classes or spec["classes"]
    if len(classes) == 1:
        cls_lines = f"?item wdt:P31 wd:{classes[0]} ."
    else:
        cls_lines = ("VALUES ?cls { " + " ".join(f"wd:{q}" for q in classes) + " }\n"
                     "  ?item wdt:P31 ?cls .")
    return f"""# group5a:{spec['marker']}-index
SELECT ?item ?sl ?label WHERE {{
  {cls_lines}
  ?item {SITELINKS_TOKEN} ?sl .
  FILTER(?sl >= {spec['indexFloor']})
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
}}"""


def series_query(spec: dict, tag: str, link: str) -> str:
    """Olympics stage 1: one relation to the Summer / Winter series (no UNION)."""
    return f"""# group5a:{spec['marker']}-index-{tag}
SELECT ?item ?series ?sl ?label WHERE {{
  VALUES ?series {{ {" ".join(f"wd:{q}" for q in spec["classes"])} }}
  {link}
  ?item {SITELINKS_TOKEN} ?sl .
  FILTER(?sl >= {spec['indexFloor']})
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
}}"""


def place_sitelinks_query(marker: str, values: str) -> str:
    return f"""# group5a:{marker}-place-sitelinks
SELECT ?item ?sl WHERE {{
  {values}
  ?item wikibase:sitelinks ?sl .
}}"""


def main_games(label: str) -> bool:
    """"1992 Summer Olympics" yes; "Swimming at the 2024 Summer Olympics", "2020 Summer
    Paralympics", "2010 Summer Youth Olympics", "Bids for the 2024 Summer Olympics" no."""
    if MAIN_GAMES_RE.match(label.strip()):
        return True
    return bool(re.search(r"(Summer|Winter) Olympics", label)) and not GAMES_NOISE_RE.search(label)


def series_index(store: RawStore, spec: dict) -> tuple[list[dict], dict[str, set], list[str]]:
    """Four flat relation queries merged by QID. One empty answer is fine; all four empty
    is a DataError."""
    rows_all, series, notes = [], {}, []
    for tag, link in spec["seriesLinks"]:
        try:
            rows = run_sparql_sitelinks(store, f"qlever-{spec['marker']}-index-{tag}",
                                        f"qlever-{spec['marker']}-index-{tag}.json",
                                        f"QLever Wikidata SPARQL: {spec['noun']} index via {tag.upper()}",
                                        series_query(spec, tag, link))
        except DataError:
            rows = []
        notes.append(f"{tag.upper()}: {len(rows)} rows")
        for row in rows:
            qid, ser = qid_of(bval(row, "item")), qid_of(bval(row, "series"))
            if qid and ser:
                series.setdefault(qid, set()).add(ser)
        rows_all.extend(rows)
    if not rows_all:
        raise DataError(f"QLever Wikidata SPARQL: {spec['noun']} index: all four relation queries "
                        f"(P3450, P179, P527, P361) returned 0 rows")
    return rows_all, series, notes


def subclass_query(marker: str, parent: str) -> str:
    """Stage 0: direct subclasses of one class with their English label (no VALUES, no UNION)."""
    return f"""# group5a:{marker}-subclasses
SELECT ?cls ?clsLabel WHERE {{
  ?cls wdt:P279 wd:{parent} .
  ?cls rdfs:label ?clsLabel .
  FILTER(LANG(?clsLabel) = "en")
}}"""


def discover_classes(store: RawStore, spec: dict) -> dict:
    """Base classes + direct subclasses whose English label matches `subclassAllow` and not
    `subclassDeny` (streaming / messaging services ... without guessing QIDs)."""
    out = {"classes": tuple(spec["classes"]), "kept": [], "dropped": []}
    classes = list(spec["classes"])
    for parent in spec.get("subclassParents", ()):
        rows, _ = run_sparql(store, f"qlever-{spec['marker']}-subclasses:{parent}",
                             f"qlever-{spec['marker']}-subclasses-{parent}.json",
                             f"QLever Wikidata SPARQL: subclasses of {parent} (stage 0)",
                             subclass_query(spec["marker"], parent))
        for row in rows:
            cls, label = qid_of(bval(row, "cls")), (bval(row, "clsLabel") or "").strip()
            if not cls or not label or cls in classes:
                continue
            folded = label.casefold()
            if re.search(spec["subclassAllow"], folded) and not re.search(spec["subclassDeny"], folded):
                out["kept"].append(f"{label} {cls}")
                classes.append(cls)
            else:
                out["dropped"].append(f"{label} {cls}")
    out["classes"] = tuple(classes)
    return out


def stage1_problem(cid: str, label: str) -> str | None:
    if not label.strip():
        return "No English label"
    if PAREN_RE.search(label):
        return "Name with parentheses"
    if CATEGORIES[cid]["kind"] == "launch" and YEAR_IN_NAME_RE.search(label):
        return "Name contains a four-digit year (would give the answer away)"
    return None


def boxoffice_query(marker: str, values: str) -> str:
    """P2142 amount + unit + rank + optional P3005 (valid in place) qualifier."""
    return f"""# group5a:{marker}-p2142
SELECT ?item ?st ?amount ?unit ?rank ?place WHERE {{
  {values}
  ?item p:P2142 ?st .
  ?st wikibase:rank ?rank .
  ?st psv:P2142 ?qv .
  ?qv wikibase:quantityAmount ?amount .
  OPTIONAL {{ ?qv wikibase:quantityUnit ?unit }}
  OPTIONAL {{ ?st pq:P3005 ?place }}
  FILTER(?rank != wikibase:DeprecatedRank)
}}"""


def director_query(marker: str, values: str) -> str:
    return f"""# group5a:{marker}-p57
SELECT ?item ?dir ?dirLabel ?dirLinks WHERE {{
  {values}
  ?item wdt:P57 ?dir .
  ?dir rdfs:label ?dirLabel .
  FILTER(LANG(?dirLabel) IN ("en", "mul"))
  OPTIONAL {{ ?dir wikibase:sitelinks ?dirLinks }}
}}"""


def collect_box_office(rows: list[dict]) -> dict[str, dict[str, dict]]:
    """qid -> {statement: {amount, unit, preferred, places}} (deprecated rank skipped)."""
    out: dict[str, dict[str, dict]] = {}
    for row in rows:
        qid, st = qid_of(bval(row, "item")), bval(row, "st")
        amount = to_float(bval(row, "amount"))
        if not qid or not st or amount is None or bval(row, "rank") == RANK_DEPRECATED:
            continue
        rec = out.setdefault(qid, {}).setdefault(st, {"amount": amount, "unit": qid_of(bval(row, "unit")) or "",
                                                       "preferred": bval(row, "rank") == RANK_PREFERRED,
                                                       "places": set()})
        if qid_of(bval(row, "place")):
            rec["places"].add(qid_of(bval(row, "place")))
    return out


def choose_box_office(statements: dict[str, dict], tolerance_pct: float) -> tuple[float | None, str | None]:
    """Worldwide US dollar gross: no P3005 or only worldwide places; preferred rank first;
    the agreeing values must be within `tolerance_pct` (the largest one is used)."""
    if not statements:
        return None, "none"
    usd = [s for s in statements.values() if s["unit"] == USD]
    if not usd:
        return None, "currency"
    world = [s for s in usd if s["places"] <= set(WORLDWIDE_PLACES)]
    if not world:
        return None, "local"
    preferred = [s["amount"] for s in world if s["preferred"]]
    values = preferred or [s["amount"] for s in world]
    if (max(values) - min(values)) > tolerance_pct / 100 * max(values):
        return None, " / ".join(fmt_usd_short(int(round(v))) for v in sorted(set(values)))
    return max(values), None


def platform_of(classes: list[str]) -> str:
    for pattern, short in PLATFORM_RULES:
        if any(re.search(pattern, c.casefold()) for c in classes):
            return short
    return "Web Platform"


# --------------------------------------------------------------------------
# QLever categories
# --------------------------------------------------------------------------
def stage1(store: RawStore, cid: str) -> dict:
    """Stage 0 (if any) + the light index + Python decisions; returns the candidates."""
    spec = CATEGORIES[cid]
    marker, noun = spec["marker"], spec["noun"]
    stage0 = discover_classes(store, spec)
    print(f"Fetching the {noun} index (QID, sitelinks, label; {len(stage0['classes'])} classes) "
          f"from QLever...", flush=True)
    series, series_notes = {}, []
    if spec.get("seriesLinks"):
        rows, series, series_notes = series_index(store, spec)
    else:
        rows = run_sparql_sitelinks(store, f"qlever-{marker}-index", f"qlever-{marker}-index.json",
                                    f"QLever Wikidata SPARQL: {noun} index (QID, sitelinks, label)",
                                    index_query(spec, stage0["classes"]))
    items = collect_index(rows)
    rivals = (rival_names(list(items.values()), spec["rivalMin"], RIVAL_RATIO)
              if spec["rivalMin"] is not None else {})
    ranked = sorted(items.values(), key=lambda x: (-x["sitelinks"], x["label"]))
    exclusions: dict[str, list[str]] = {}
    candidates = []
    for it in ranked:
        if it["sitelinks"] < spec["minSitelinks"]:
            break                                     # rows below the floor only serve the rival check
        problem = stage1_problem(cid, it["label"])
        if problem:
            add_exclusion(exclusions, problem, it["label"])
            continue
        if spec.get("seriesLinks") and not main_games(it["label"]):
            add_exclusion(exclusions, "Not a main Games item (sub-page, results, bid, Paralympics or Youth Games)",
                          it["label"])
            continue
        if it["qid"] in rivals:
            add_exclusion(exclusions, f"Same name as another {noun} with ≥ {RIVAL_RATIO:.0%} of its "
                          f"sitelinks (ambiguous; both excluded)", f"{it['label']} {it['qid']}")
            continue
        candidates.append(it)
        if len(candidates) == spec["detailLimit"]:
            break
    return {"spec": spec, "stage0": stage0, "rows": rows, "items": items, "ranked": ranked,
            "candidates": candidates, "exclusions": exclusions, "stage2": Stage2(store, marker, noun),
            "series": series, "seriesNotes": series_notes}


def finish(s1: dict, chosen: list[dict], measured_qids: list[str], p31: dict, counter: dict,
           extra_notes: list[str]) -> dict:
    spec = s1["spec"]
    stage2 = s1["stage2"]
    items_out = [{
        "id": c["qid"],
        "label": c["label"],
        "sub": c["sub"],
        "value": c["value"],
        "display": fmt_value(spec, c["value"]),
        "sourceRef": f"Wikidata {c['qid']} {c['prop']}",
    } for c in chosen]
    asked = ", ".join(f"{k.upper()} {v}" for k, v in stage2.asked.items())
    stage0 = s1["stage0"]
    notes = [f"Stage 1 index rows: {len(s1['rows'])}; distinct items: {len(s1['items'])}; stage 2 asked for "
             f"the top {len(s1['candidates'])} only (limit {spec['detailLimit']}); valid value in range: "
             f"{len(measured_qids)}; lowest kept sitelinks: "
             f"{min((c['sitelinks'] for c in chosen), default=0)}",
             f"Stage 2: {stage2.queries} flat VALUES query(ies), no UNION (QIDs asked per property: {asked})"]
    if spec.get("subclassParents"):
        notes.append(f"Stage 0: {len(stage0['kept'])} subclass(es) added "
                     f"({', '.join(stage0['kept'][:12]) or 'none'}{' …' if len(stage0['kept']) > 12 else ''}); "
                     f"{len(stage0['dropped'])} not used")
    if counter.get("unmapped"):
        notes.append(f"{counter['unmapped']} country entries without an ISO or historical-state match kept "
                     f"the Wikidata label")
    return {"items": items_out, "exclusions": s1["exclusions"], "notes": notes + extra_notes,
            "trace": {"index": s1["items"], "rank": {it["qid"]: n for n, it in enumerate(s1["ranked"], 1)},
                      "candidates": {c["qid"] for c in s1["candidates"]}, "dated": set(measured_qids),
                      "p31": p31, "classes": stage0["classes"]}}


def build_movies(store: RawStore, cid: str, iso_to_name: dict[str, str]) -> dict:
    s1 = stage1(store, cid)
    spec, ex, stage2, marker = s1["spec"], s1["exclusions"], s1["stage2"], s1["spec"]["marker"]
    qids = [c["qid"] for c in s1["candidates"]]
    print(f"Fetching P2142 for the top {len(qids)} films...", flush=True)
    gross = collect_box_office(stage2.run("p2142", lambda v: boxoffice_query(marker, v), qids))
    lo, hi = spec["range"]
    measured = []
    for c in s1["candidates"]:
        value, problem = choose_box_office(gross.get(c["qid"], {}), spec["tolerancePct"])
        if problem == "none":
            add_exclusion(ex, "No box office (P2142)", c["label"])
        elif problem == "currency":
            add_exclusion(ex, "Box office not in US dollars (P2142 unit)", c["label"])
        elif problem == "local":
            add_exclusion(ex, "Only country or region box office (P3005), no worldwide gross", c["label"])
        elif problem:
            add_exclusion(ex, f"Worldwide US dollar values differ by more than {spec['tolerancePct']}%",
                          f"{c['label']} {problem}")
        elif not lo <= round(value) <= hi:
            add_exclusion(ex, f"Worldwide gross under {fmt_usd_short(lo)}", f"{c['label']} {fmt_usd_short(int(round(value)))}")
        else:
            measured.append({**c, "value": int(round(value)), "prop": "P2142"})
    mq = [c["qid"] for c in measured]
    p31 = collect_labels(stage2.run("p31", lambda v: label_query(marker, "P31", v), mq))
    directors: dict[str, dict[str, dict]] = {}
    for r in stage2.run("p57", lambda v: director_query(marker, v), mq):
        qid, d = qid_of(bval(r, "item")), bval(r, "dir")
        label = (bval(r, "dirLabel") or "").strip()
        if qid and d and label:
            rec = directors.setdefault(qid, {}).setdefault(d, {"links": 0})
            take_label(rec, label, bval_lang(r, "dirLabel"))
            rec["links"] = max(rec["links"], int(to_float(bval(r, "dirLinks")) or 0))
    chosen = []
    for c in measured:
        if any(qid_of(v) == SHORT_FILM for v in p31.get(c["qid"], {})):
            add_exclusion(ex, "Short film (P31 Q24862)", c["label"])
            continue
        names = [d["label"] for d in sorted(directors.get(c["qid"], {}).values(),
                                            key=lambda d: (-d["links"], d["label"]))]
        if not names:
            add_exclusion(ex, "No director (P57)", c["label"])
            continue
        sub = " & ".join(names[:2])
        if PAREN_RE.search(sub):
            add_exclusion(ex, "Director name with parentheses", f"{c['label']}: {sub}")
            continue
        chosen.append({**c, "sub": sub})
        if len(chosen) == spec["target"]:
            break
    return finish(s1, chosen, mq, p31, {}, [])


def build_websites(store: RawStore, cid: str, iso_to_name: dict[str, str]) -> dict:
    s1 = stage1(store, cid)
    spec, ex, stage2, marker = s1["spec"], s1["exclusions"], s1["stage2"], s1["spec"]["marker"]
    qids = [c["qid"] for c in s1["candidates"]]
    print(f"Fetching P571 / P577 for the top {len(qids)} websites and apps...", flush=True)
    founded = collect_years(stage2.run("p571", lambda v: year_query(marker, "P571", v), qids))
    released = collect_years(stage2.run("p577", lambda v: year_query(marker, "P577", v), qids))
    lo, hi = spec["range"]
    measured = []
    for c in s1["candidates"]:
        prop, stmts = ("P571", founded[c["qid"]]) if founded.get(c["qid"]) else ("P577", released.get(c["qid"], {}))
        year, problem = choose_year(stmts, spec["conflict"], True)
        if problem == "none":
            add_exclusion(ex, "No exact launch year (P571 / P577, time precision ≥ 9)", c["label"])
        elif problem:
            add_exclusion(ex, f"{prop} values differ by more than {spec['conflict']} years", f"{c['label']} {problem}")
        elif not lo <= year <= hi:
            add_exclusion(ex, f"Year outside {lo}–{hi}", f"{c['label']} {year}")
        else:
            measured.append({**c, "value": year, "prop": prop})
    mq = [c["qid"] for c in measured]
    ended = {qid_of(bval(r, "item")) for r in stage2.run("p576", lambda v: exists_query(marker, "P576", v), mq)}
    p31 = collect_labels(stage2.run("p31", lambda v: label_query(marker, "P31", v), mq))
    chosen = []
    for c in measured:
        if c["qid"] in ended:
            add_exclusion(ex, "Closed or discontinued (P576)", c["label"])
            continue
        classes = label_list(p31, c["qid"])
        hit = class_problem(classes, CLASS_DENY[cid])
        if hit:
            add_exclusion(ex, hit[0], f"{c['label']}: {hit[1]}")
            continue
        chosen.append({**c, "sub": platform_of(classes)})
        if len(chosen) == spec["target"]:
            break
    return finish(s1, chosen, mq, p31, {}, [])


def is_venue(classes: list[str]) -> bool:
    """A P276 place is a venue when a class says so and no class says it is a settlement."""
    folded = [c.casefold() for c in classes]
    return any(re.search(VENUE_RE, c) for c in folded) and not any(re.search(SETTLEMENT_RE, c) for c in folded)


def host_city(raw: list[tuple[str, str]], classes: dict, links: dict) -> tuple[str | None, str, list[str]]:
    """(host place QID or None, how, settlements) for one Games.

    how: "single", "dominant", "venue-p131" (the caller resolves P131), "several",
    "venues" or "none"."""
    settlements = [q for q, _ in raw if not is_venue(label_list(classes, q))]
    venues = [q for q, _ in raw if is_venue(label_list(classes, q))]
    if len(settlements) == 1:
        return settlements[0], "single", settlements
    if len(settlements) > 1:
        ranked = sorted(settlements, key=lambda q: -links.get(q, 0))
        top, second = links.get(ranked[0], 0), links.get(ranked[1], 0)
        if top and top >= DOMINANT_HOST_RATIO * second:
            return ranked[0], "dominant", settlements
        return None, "several", settlements
    if len(venues) == 1:
        return venues[0], "venue-p131", settlements
    return None, ("venues" if venues else "none"), settlements


def build_olympics(store: RawStore, cid: str, iso_to_name: dict[str, str]) -> dict:
    s1 = stage1(store, cid)
    spec, ex, stage2, marker = s1["spec"], s1["exclusions"], s1["stage2"], s1["spec"]["marker"]
    qids = [c["qid"] for c in s1["candidates"]]
    print(f"Fetching dates and host places for {len(qids)} Olympic Games...", flush=True)
    starts = collect_years(stage2.run("p580", lambda v: year_query(marker, "P580", v), qids))
    points = collect_years(stage2.run("p585", lambda v: year_query(marker, "P585", v), qids))
    places = collect_labels(stage2.run("p276", lambda v: label_query(marker, "P276", v), qids))
    games_country = collect_labels(stage2.run("p17", lambda v: country_query(marker, "p17", "wdt:P17", v), qids))
    # Step A: classes and sitelinks of every P276 place, then countries — flat VALUES each.
    place_qids = sorted({qid_of(iri) for g in places.values() for iri in g if qid_of(iri)})
    classes = collect_labels(stage2.run("place-p31", lambda v: label_query(marker, "P31", v).replace(
        f"# group5a:{marker}-p31", f"# group5a:{marker}-place-p31"), place_qids))
    links = {qid_of(bval(r, "item")): int(to_float(bval(r, "sl")) or 0)
             for r in stage2.run("place-sitelinks", lambda v: place_sitelinks_query(marker, v), place_qids)}
    place_country = collect_labels(stage2.run("place-p17", lambda v: country_query(marker, "place-p17",
                                                                                   "wdt:P17", v), place_qids))
    games = []
    for c in s1["candidates"]:
        prop, stmts = ("P580", starts[c["qid"]]) if starts.get(c["qid"]) else ("P585", points.get(c["qid"], {}))
        year, problem = choose_year(stmts, 1, True)
        raw = [(qid_of(iri), rec["label"]) for iri, rec in sorted(places.get(c["qid"], {}).items()) if qid_of(iri)]
        host, how, settlements = host_city(raw, classes, links)
        games.append({**c, "year": year, "problem": problem, "prop": prop, "raw": raw, "host": host, "how": how,
                      "settlements": settlements, "series": s1["series"].get(c["qid"], set())})
    # Step D: one venue and no settlement -> the venue's P131 (one flat query for those venues).
    venue_qids = sorted({g["host"] for g in games if g["how"] == "venue-p131"})
    p131 = collect_labels(stage2.run("place-p131", lambda v: label_query(marker, "P131", v).replace(
        f"# group5a:{marker}-p131", f"# group5a:{marker}-place-p131"), venue_qids)) if venue_qids else {}
    p131_country = collect_labels(stage2.run("place-p131-p17", lambda v: country_query(
        marker, "place-p131-p17", "wdt:P131/wdt:P17", v), venue_qids)) if venue_qids else {}
    labels = {q: lab for g in games for q, lab in g["raw"]}
    for g in games:
        g["city"], g["country"] = None, []
        if g["how"] in ("single", "dominant"):
            g["city"] = (g["host"], labels[g["host"]])
            g["country"] = country_names(place_country, g["host"], iso_to_name, {})
        elif g["how"] == "venue-p131":
            towns = [(qid_of(iri), rec["label"]) for iri, rec in sorted(p131.get(g["host"], {}).items())]
            if len(towns) == 1:
                g["city"], g["how"] = towns[0], "venue-p131"
                g["country"] = country_names(p131_country, g["host"], iso_to_name, {})
                g["settlements"] = [towns[0][0]]
                labels[towns[0][0]] = towns[0][1]
            else:
                g["how"] = "venue-unresolved"
    # Step E: a city that hosted more than one Games is ambiguous (every copy goes); every
    # settlement of a Games counts — future and awarded Games too — but cancelled Games do not.
    seen: dict[str, int] = {}
    for g in games:
        if g["year"] in CANCELLED_GAMES:
            continue
        for q in set(g["settlements"]):
            for key in {q, labels.get(q, q).casefold()}:
                seen[key] = seen.get(key, 0) + 1
    lo, hi = spec["range"]
    measured, chosen = [], []
    counter: dict = {}
    for g in games:
        city = g["city"][1] if g["city"] else ""
        entry = f"{city} — {g['label']}" if city else g["label"]
        if g["problem"]:
            add_exclusion(ex, "No exact year (P580 / P585, time precision ≥ 9)" if g["problem"] == "none"
                          else "Start dates differ (P580 / P585)", entry)
            continue
        if g["year"] in CANCELLED_GAMES:
            add_exclusion(ex, "Cancelled Games (1916, 1940, 1944)", entry)
            continue
        if g["year"] > hi:
            add_exclusion(ex, f"Future Games (after {hi})", entry)
            continue
        if g["year"] < lo:
            add_exclusion(ex, f"Year before {lo}", entry)
            continue
        if not g["city"]:
            reason = {"several": "Several host settlements, none dominant (P276)",
                      "venues": "Only venues in P276, more than one (no single host city)",
                      "venue-unresolved": "One venue in P276 without a single P131 town",
                      "none": "No host city (P276)"}[g["how"]]
            add_exclusion(ex, reason, g["label"] + (": " + ", ".join(sorted(lab for _, lab in g["raw"]))
                                                    if g["raw"] else ""))
            continue
        q, city = g["city"]
        if seen.get(q, 0) > 1 or seen.get(city.casefold(), 0) > 1:
            add_exclusion(ex, "Host city of more than one Olympic Games (ambiguous; every copy excluded)", entry)
            continue
        summer, winter = SUMMER_GAMES in g["series"], WINTER_GAMES in g["series"]
        if summer == winter:
            add_exclusion(ex, "Not clearly Summer or Winter Games (series link)", entry)
            continue
        if PAREN_RE.search(city) or YEAR_IN_NAME_RE.search(city) or "olympi" in city.casefold():
            add_exclusion(ex, "City label with parentheses, a year or the Games name", entry)
            continue
        measured.append(g["qid"])
        place = place_of(g["country"]) or place_of(country_names(games_country, g["qid"], iso_to_name, counter))
        if not place:
            add_exclusion(ex, "No country (P17)", entry)
            continue
        chosen.append({**g, "label": city, "value": g["year"],
                       "sub": f"{'Summer' if summer else 'Winter'} Olympics · {place}"})
        if len(chosen) == spec["target"]:
            break
    hows = {}
    for g in chosen:
        hows[g["how"]] = hows.get(g["how"], 0) + 1
    return finish(s1, chosen, measured, {}, counter,
                  ["Stage 1 relation queries (merged by QID): " + "; ".join(s1["seriesNotes"]),
                   f"Host city: {len(place_qids)} P276 places checked; venues removed by P31; kept Games by "
                   "rule: " + ", ".join(f"{k} {v}" for k, v in sorted(hows.items())) +
                   f" (dominant = ≥ {DOMINANT_HOST_RATIO} x the sitelinks of the next settlement)"])


# --------------------------------------------------------------------------
# Report
# --------------------------------------------------------------------------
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


def md(text) -> str:
    return str(text).replace("|", "\\|").replace("\n", " ")


def item_table(items: list[dict], title: str) -> list[str]:
    lines = [f"**{title}**", "", "| label | sub | display | sourceRef |", "|---|---|---|---|"]
    for it in items:
        lines.append(f"| {md(it['label'])} | {md(it['sub'])} | {md(it['display'])} | {md(it['sourceRef'])} |")
    return lines + [""]


def check_key(name: str) -> str:
    """'Apple Inc.' -> 'apple', 'Club Atlético Boca Juniors' -> 'boca juniors' (report checks only)."""
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().casefold()
    words = re.findall(r"[a-z0-9]+", text)
    return " ".join(w for w in words if w not in CHECK_STOPWORDS)


def exclusion_for_label(exclusions: dict, label: str) -> str | None:
    for reason, entries in sorted(exclusions.items()):
        for entry in entries:
            if entry == label or entry.startswith(label + " ") or entry.startswith(label + ":"):
                return f"{reason} — {entry}"
    return None


def trace_missing(store: RawStore, cid: str, result: dict,
                  missing: list[tuple[str, str | None]]) -> list[dict]:
    """QID, P31 and reason for key items that are not in the pool. Uses what the run
    already fetched; one small VALUES query only for configured QIDs that were not even
    in the stage-1 index. A failed trace query never fails the run."""
    spec, tr = CATEGORIES[cid], result["trace"]
    index, out, ask = tr["index"], [], []
    for name, qid in missing:
        rec = index.get(qid) if qid else None
        if rec is None:
            hits = [r for r in index.values() if check_key(r["label"]) == check_key(name)]
            rec = max(hits, key=lambda r: r["sitelinks"]) if hits else None
        if rec is None:
            entry = {"name": name, "qid": qid or "–", "label": "–", "p31": "–",
                     "reason": "not in the stage-1 index (no QID configured for a trace query)"}
            if qid:
                ask.append(qid)
            out.append(entry)
            continue
        q = rec["qid"]
        reason = exclusion_for_label(result["exclusions"], rec["label"])
        if not reason:
            if q not in tr["candidates"]:
                reason = (f"ranked #{tr['rank'].get(q, '?')} in the stage-1 index; stage 2 asks only "
                          f"the top {spec['detailLimit']} candidates")
            elif q in tr["dated"]:
                reason = f"passed every check, but the pool was already full ({spec['target']} items)"
            else:
                reason = "no reason recorded"
        out.append({"name": name, "qid": q, "label": rec["label"],
                    "p31": ", ".join(label_list(tr["p31"], q)) or "not asked (no valid value in range)",
                    "reason": reason})
    if not ask:
        return out
    marker = spec["marker"]
    try:
        rows, _ = run_sparql(store, f"qlever-{marker}-trace:1", f"qlever-{marker}-trace.json",
                             f"QLever Wikidata SPARQL: missing key {spec['noun']} trace ({len(ask)} QIDs)",
                             trace_query(marker, values_clause("item", ask)))
    except (FetchError, DataError) as exc:
        for entry in out:
            if entry["qid"] in ask:
                entry["reason"] = f"not in the stage-1 index; trace query failed: {str(exc)[:160]}"
        return out
    found: dict[str, dict] = {}
    for row in rows:
        q = qid_of(bval(row, "item"))
        if not q:
            continue
        rec = found.setdefault(q, {"label": "", "sl": None, "cls": set()})
        take_label(rec, (bval(row, "label") or "").strip(), bval_lang(row, "label"))
        if to_float(bval(row, "sl")) is not None:
            rec["sl"] = int(to_float(bval(row, "sl")))
        if bval(row, "clsLabel"):
            rec["cls"].add(bval(row, "clsLabel").strip())
    for entry in out:
        q = entry["qid"]
        if q not in ask:
            continue
        rec = found.get(q)
        if rec is None:
            entry["reason"] = "not in the stage-1 index; QID not found on QLever"
            continue
        entry["label"], entry["p31"] = rec["label"] or "–", ", ".join(sorted(rec["cls"])) or "none"
        if rec["sl"] is not None and rec["sl"] < spec["minSitelinks"]:
            entry["reason"] = (f"not in the stage-1 index: {rec['sl']} sitelinks, below the floor of "
                               f"{spec['minSitelinks']}")
        else:
            classes = result["trace"].get("classes") or spec["classes"]
            shown = " / ".join(classes[:8]) + (f" … ({len(classes)} classes)" if len(classes) > 8 else "")
            entry["reason"] = "not in the stage-1 index: none of its P31 classes is in the class list " + shown
    return out


def category_section(cat: dict, info: dict, rng: random.Random) -> list[str]:
    items = cat["items"]
    lo, hi = CATEGORIES[cat["id"]]["count"]
    lines = [f"### {cat['id']} — {cat['title']}", "",
             f"- Items: **{len(items)}** (allowed {lo}–{hi})",
             f"- sourceNote: {cat['sourceNote']}",
             f"- drawRules: `{json.dumps(cat['drawRules'])}`",
             f"- normalSort: `{cat['normalSort']}` (asc: {cat['directions']['asc']}; "
             f"desc: {cat['directions']['desc']})"]
    lines += [f"- {n}" for n in info.get("notes", [])] + [""]
    lines += ["**Key item check**", "", "| check | result | item |", "|---|---|---|"]
    for name, found, why, level in info["checks"]:
        if found:
            lines.append(f"| {md(name)} | PASS | {md(found['label'])} — {md(found['sub'])} — "
                         f"{md(found['display'])} |")
        else:
            lines.append(f"| {md(name)} | {'FAIL' if level == 'key' else 'INFO'} | not in pool"
                         + (f": {md(why)}" if why else " (not in the stage-1 index or below the cut)") + " |")
    for dump in info.get("dumps", []):
        lines += ["", f"**{dump['prop']} statement dump: {md(dump['name'])} ({dump['qid']})** — pool value: "
                  + (md(dump["pool"]) if dump["pool"] else "not in pool"), ""]
        if dump["error"]:
            lines.append(f"- dump query failed: {md(dump['error'])}")
        elif not dump["statements"]:
            lines.append(f"- no {dump['prop']} statement returned")
        else:
            lines += ["| statement | year | time value | precision | rank |", "|---|---|---|---|---|"]
            for st in dump["statements"]:
                lines.append(f"| {md(st['statement'])} | {st['year']} | {md(st['time'])} | {st['precision']} | "
                             f"{st['rank']} |")
    if info.get("trace"):
        lines += ["", "**Missing key item trace**", "", "| check | ID | label | P31 | reason |",
                  "|---|---|---|---|---|"]
        for t in info["trace"]:
            lines.append(f"| {md(t['name'])} | {md(t['qid'])} | {md(t['label'])} | {md(t['p31'])} | "
                         f"{md(t['reason'])} |")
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
    lines = ["# SixUp — Group 5A (Economy and Technology: GDP, Box Office, Websites, Olympics) "
             "Verification Report", "",
             f"- Status: **{status}**", f"- Generated (UTC): {generated_at}",
             f"- Generator: {GENERATOR}",
             "- Pool rule: no item is removed for small gaps or equal values; "
             "the game engine applies `drawRules` when drawing cards.",
             "- World Bank: latest value per country (five most recent years); values 3+ years older "
             "than the reference year are excluded; years used are listed per category.",
             "- Years: only Wikidata time precision ≥ 9 (exact year). Box office: US dollars, worldwide only.",
             f"- QLever: light stage-1 index per category; stage 2 for the top candidates only, one flat "
             f"VALUES query per property (≤ {VALUES_BATCH} QIDs, no UNION).",
             ""]
    if failure:
        lines += ["## Failure", "", "```", failure.strip()[-3000:], "```", ""]
    if warnings:
        lines += ["## Warnings", ""] + [f"- {md(w)}" for w in warnings] + [""]
    if sections:
        lines += ["## Summary", "", "| category | items | allowed | drawRules | null/broken |",
                  "|---|---|---|---|---|"]
        for cat, info in sections:
            lo, hi = CATEGORIES[cat["id"]]["count"]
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
# Category files and validation
# --------------------------------------------------------------------------
def make_category(cid: str, source_note: str, sources: list[dict], items: list[dict],
                  generated_at: str) -> dict:
    spec = CATEGORIES[cid]
    ordered = sorted(items, key=lambda x: (x["value"], x["label"]))
    return {
        "id": cid,
        "group": GROUP,
        "title": spec["title"],
        "prompt": spec["prompt"],
        "unit": spec["unit"],
        "normalSort": "asc",
        "directions": dict(spec["directions"]),
        "drawRules": dict(spec["drawRules"]),
        "sourceNote": source_note,
        "sources": sources,
        "generatedAt": generated_at,
        "generator": GENERATOR,
        "itemCount": len(ordered),
        "items": ordered,
    }


def validate_category(cat: dict) -> list[str]:
    errors: list[str] = []
    cid = cat.get("id")
    _walk_empty(cat, cid or "category", errors)
    if cid not in CATEGORIES:
        return errors + [f"unknown category id: {cid}"]
    spec = CATEGORIES[cid]
    if cat.get("normalSort") != "asc":
        errors.append("normalSort must be 'asc'")
    if cat.get("drawRules") != spec["drawRules"]:
        errors.append("drawRules do not match the category specification")
    if cat.get("directions") != spec["directions"]:
        errors.append("directions do not match the category specification")
    items = cat.get("items") or []
    lo, hi = spec["count"]
    if not lo <= len(items) <= hi:
        errors.append(f"item count {len(items)} is outside {lo}-{hi}")
    if cat.get("itemCount") != len(items):
        errors.append("itemCount does not match items")
    vlo, vhi = spec["range"]
    ids, labels = set(), set()
    for i, item in enumerate(items):
        for key in ("id", "label", "sub", "display", "sourceRef"):
            if not isinstance(item.get(key), str) or not item[key].strip():
                errors.append(f"items[{i}].{key}: missing or not text")
        value = item.get("value")
        if isinstance(value, bool) or not isinstance(value, int):
            errors.append(f"items[{i}].value: must be a whole number")
            continue
        label, sub, ref = str(item.get("label", "")), str(item.get("sub", "")), str(item.get("sourceRef", ""))
        if item.get("display") != fmt_value(spec, value):
            errors.append(f"items[{i}].display does not match the value")
        if not vlo <= value <= vhi:
            errors.append(f"items[{i}].value outside {vlo}..{vhi}: {value}")
        if PAREN_RE.search(label):
            errors.append(f"items[{i}].label contains parentheses: {label}")
        if spec["format"] == "year" and YEAR_IN_NAME_RE.search(label):
            errors.append(f"items[{i}].label contains a year: {label}")
        if re.search(r"\d", sub) or PAREN_RE.search(sub):
            errors.append(f"items[{i}].sub contains digits or parentheses: {sub}")
        if spec["source"] == "worldbank":
            if not re.fullmatch(rf"World Bank {re.escape(spec['indicator'])} {item.get('id')} \d{{4}}", ref):
                errors.append(f"items[{i}].sourceRef does not match the id and indicator")
        elif not re.fullmatch(rf"Wikidata {item.get('id')} P\d+", ref):
            errors.append(f"items[{i}].sourceRef does not match the id")
        if item.get("id") in ids:
            errors.append(f"items[{i}].id duplicated: {item.get('id')}")
        ids.add(item.get("id"))
        if label.casefold() in labels:
            errors.append(f"items[{i}].label duplicated: {label}")
        labels.add(label.casefold())
    return errors


def find_label(items: list[dict], name: str, qid: str | None = None, loose: bool = False) -> dict | None:
    """By ID first, then exact (loosely normalised) name; with loose=True also a label that
    contains every word of the name ("Google" = "Google Search")."""
    if qid:
        hit = next((it for it in items if it["id"] == qid), None)
        if hit:
            return hit
    key = check_key(name)
    hit = next((it for it in items if check_key(it["label"]) == key), None)
    if hit or not loose:
        return hit
    words = set(key.split())
    return next((it for it in items if words and words <= set(check_key(it["label"]).split())), None)


def simple_trace(cid: str, result: dict, missing: list[tuple[str, str | None]],
                 countries: dict[str, dict]) -> list[dict]:
    """World Bank and Olympic checks: the exclusion reason, if any (no extra query)."""
    out = []
    for name, ident in missing:
        label = countries.get(ident, {}).get("name", name) if ident else name
        reason = exclusion_for_label(result["exclusions"], label) or exclusion_for_label(result["exclusions"], name)
        out.append({"name": name, "qid": ident or "–", "label": label, "p31": "–",
                    "reason": reason or "not in the source data"})
    return out


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
SOURCE_NOTES = {
    "countries-gdp": (
        "Total GDP in current US dollars — World Bank Open Data API, indicator NY.GDP.MKTP.CD (latest "
        "value per country of the five most recent years; values {stale}+ years older than the "
        "reference year excluded). Independent states only (REST Countries `independent`; aggregates and "
        "regions excluded); region and short names from REST Countries. The {target} largest economies. "
        "Retrieved {day}."),
    "countries-gdp-per-capita": (
        "GDP per person in current US dollars — World Bank Open Data API, indicator NY.GDP.PCAP.CD (latest "
        "value per country of the five most recent years; values {stale}+ years older than the "
        "reference year excluded). Independent states with at least 50,000 people (REST Countries), the "
        "{target} largest economies by total GDP; region and short names from REST Countries. Retrieved {day}."),
    "movies-box-office": (
        "Worldwide box office — Wikidata P2142 via QLever, US dollar values (Q4917) only, without a P3005 "
        "place qualifier or with a worldwide one (world / Earth / worldwide); country or region grosses are "
        "never used; preferred rank first, values more than 10% apart excluded. Films (P31 Q11424 / "
        "Q202866 / Q20650540) with ≥ 45 sitelinks and ≥ $100M; short films, names with parentheses and "
        "same-named remakes excluded; director P57 (at most two). Retrieved {day}."),
    "websites-apps-launch": (
        "Launch year — Wikidata P571 (inception; else P577 publication date), exact year, values within 2 "
        "years, via QLever. Websites, social networks, search engines, browsers, mobile apps, video hosting "
        "and stage-0 subclasses (streaming, messaging, e-commerce, encyclopedia, wiki, software ...) with "
        "≥ 35 sitelinks, launched {lo}–{hi}; "
        "closed services (P576), news sites and TV channels, government sites, universities, video games, "
        "adult sites, names with a year or parentheses and same-named rivals excluded. Platform type from "
        "P31. Retrieved {day}."),
    "olympic-host-cities": (
        "Year of the Games — Wikidata P580 (else P585), exact year, via QLever; host city P276 (the card "
        "shows the city only) and its country (P276/P17, else P17 of the Games; REST Countries short "
        "names). Summer and Winter Olympic Games (linked to Q159821 / Q82414 by P3450, P179, P527 or "
        "P361; main Games items only) with ≥ 25 sitelinks, {lo}–{hi}; "
        "cancelled Games (1916, 1940, 1944) and future Games excluded; venues in P276 removed by their P31 "
        "class (a settlement with ≥ 1.8 x the sitelinks of the next one is the host; one venue alone -> its "
        "P131 town); every city that hosted more than one Games (cancelled Games not counted, future and "
        "awarded Games counted) excluded. Retrieved {day}."),
}
BUILDERS = {"boxoffice": build_movies, "launch": build_websites, "olympics": build_olympics}


def build_all(store: RawStore, generated_at: str, warnings: list[str]) -> list[tuple[dict, dict]]:
    day = generated_at[:10]
    countries = fetch_rest_countries(store)
    iso_to_name = {iso: c["name"] for iso, c in countries.items()}
    cache: dict = {}
    sections = []
    for cid in CATEGORY_IDS:
        spec = CATEGORIES[cid]
        if spec["source"] == "worldbank":
            result = build_world_bank(store, cid, countries, cache)
            prefixes = [f"worldbank-{spec['indicator']}"] + (["worldbank-NY.GDP.MKTP.CD"] if spec["select"] == "gdp"
                                                             else [])
            sources = [dict(rec) for key, rec in store.records.items()
                       if any(key.startswith(p + ":") for p in prefixes)] + store.pick("rest")
        else:
            result = BUILDERS[spec["kind"]](store, cid, iso_to_name)
            sources = [dict(rec) for key, rec in store.records.items()
                       if key.startswith(f"qlever-{spec['marker']}-")] + store.pick("rest")
        lo, hi = spec["range"]
        note = SOURCE_NOTES[cid].format(lo=lo, hi=hi, day=day, target=spec["target"],
                                        stale=spec.get("staleYears", ""))
        cat = make_category(cid, note, sources, result["items"], generated_at)
        found_by = {}
        for check in REPORT_CHECKS[cid]:
            name, ident = check[0], check[1]
            names = (name,) + (tuple(check[3]) if len(check) > 3 else ())
            found_by[name] = next((hit for n in names
                                   if (hit := find_label(cat["items"], n, ident, loose=True))), None)
        missing = [(c[0], c[1]) for c in REPORT_CHECKS[cid] if not found_by[c[0]]]
        if spec["source"] == "worldbank" or spec["kind"] == "olympics":
            trace = simple_trace(cid, result, missing, countries)
        else:
            trace = trace_missing(store, cid, result, missing)
        reasons = {t["name"]: t["reason"] for t in trace}
        checks = []
        for name, _, level, *_ in REPORT_CHECKS[cid]:
            found, why = found_by[name], reasons.get(name)
            if not found and level == "key":
                warnings.append(f"{cid} check: '{name}' is not in the pool ({why})")
            checks.append((name, found, why, level))
        absent = []
        for name in REPORT_ABSENT_CHECKS[cid]:
            found = find_label(cat["items"], name)
            if found:
                warnings.append(f"{cid} check: '{name}' must not be in the pool")
            absent.append((name, found))
        info = {"checks": checks, "absent": absent, "exclusions": result["exclusions"], "trace": trace,
                "notes": result["notes"]}
        info["errors"] = validate_category(cat)
        sections.append((cat, info))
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
