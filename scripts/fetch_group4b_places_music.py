#!/usr/bin/env python3
"""SixUp - Phase 3, Group 4B (places and music): verified data pool builder.

Builds four categories in data/categories/:

  stadiums-capacity.json  World Stadiums: Seating Capacity  (P1083; country P17)
  bridges-length.json     Famous Bridges: Total Length      (P2043 in metres; country P17)
  islands-area.json       World Islands: Surface Area       (P2046 in km²; country P17)
  bands-formed.json       Famous Bands: Year Formed         (P571; genre P136 + country P495)

Rules (docs/data-pipeline-standards.md):
  * Python standard library only. Hosts: qlever.dev (Wikidata SPARQL) and gitlab.com
    (REST Countries source file). en.wikipedia.org, www.wikidata.org and
    query.wikidata.org are never contacted (also not through redirects).
  * Every request: 25 s limit, at most 2 retries. HTTP 429 asking for <= 35 s is waited
    out (N + 2 s, inside the retry budget); a longer requested wait fails fast.
  * Sitelinks: the direct `wikibase:sitelinks` predicate is primary;
    `^schema:about/wikibase:sitelinks` is a one-time fallback.
  * Stage 0 (stadiums, bridges, islands): one small flat query for the direct subclasses
    (wdt:P279) of the main class with their English labels; unwanted subclasses (aqueduct,
    archipelago, indoor arena ...) are dropped in Python, the rest join the stage-1 class
    list (steel arch bridge -> Sydney Harbour Bridge, island of Japan -> Honshu). No QID
    is guessed.
  * QLever budget (30 s of query time per 60 s), two light stages per category:
      1. an index of QID + sitelinks + label (@en / @mul) only — no dates, measurements,
         GROUP BY or UNION; labels deduplicated (en > mul); parentheses, generic stadium
         names, a year in a band name and same-named rivals are decided in Python;
      2. for the top <= 200 candidates only: one flat VALUES query per property
         (<= 120 QIDs per batch, never UNION — QLever does not push VALUES into UNION
         branches): the measured value (P1083 / P2043 / P2046 with its unit) or P571,
         then P576, P5817, P31, P17 / P495, P136.
  * Measurements: units converted in Python (length -> metres, area -> km²); unknown
    units are excluded, never guessed. Preferred-rank values first; otherwise every
    value must agree within the category tolerance (stadiums max(5 %, 2,000 seats),
    bridges max(5 %, 20 m), islands 5 %). Bands: P571 like Group 4A clubs (preferred
    years first; more than 20 years after an earlier exact year = re-founded, conflict).
  * Country names: REST Countries short common names (USA, UK, ...), mapped by ISO
    alpha-3; England, Scotland, Wales and Northern Ireland count as UK; present-day
    countries before historical states; at most two countries.
  * Value dumps: every P571 statement (year, precision, rank) of a few named items is
    printed in the report (Kraftwerk Q44892) to show where a surprising year comes from.
  * The pool keeps small gaps and equal values; `drawRules` tell the game engine.
  * Missing key items are traced (QID, P31, reason) in the report; "info" checks are
    traced but never raise a warning.
  * Fail-fast: if any fetch or validation fails, no category file is written.

Usage:
  python scripts/fetch_group4b_places_music.py [--root PATH]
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

SCRIPT_VERSION = "1.1.1"
GROUP = "group4b"
GENERATOR = f"scripts/fetch_group4b_places_music.py v{SCRIPT_VERSION}"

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
DETAIL_LIMIT = 200                       # stage 2 only for the top <= 200 candidates per category
VALUES_BATCH = 120                       # QIDs per stage-2 VALUES query
RIVAL_RATIO = 0.4                        # a same-named rival must have >= 40 % of the sitelinks
MIN_TIME_PRECISION = 9                   # 9 = exact year
RANK_DEPRECATED = "http://wikiba.se/ontology#DeprecatedRank"
RANK_PREFERRED = "http://wikiba.se/ontology#PreferredRank"
YEAR_IN_NAME_RE = re.compile(r"\b(1\d{3}|20\d{2})\b")   # four-digit years only
PAREN_RE = re.compile(r"[()\[\]]")
WD_ENTITY = "http://www.wikidata.org/entity/"

COUNTRY_SHORT_OVERRIDES = {"USA": "USA", "GBR": "UK"}
SHORT_COUNTRY_ORDER = ("USA", "UK")      # shown together as "USA / UK" when both apply

# Units -> factor to the category unit. Only these units are accepted; anything else is
# excluded ("unit not convertible"), never guessed.
LENGTH_UNITS_TO_M = {
    "Q11573": 1.0,          # metre
    "Q828224": 1000.0,      # kilometre
    "Q174728": 0.01,        # centimetre
    "Q3710": 0.3048,        # foot
    "Q482798": 0.9144,      # yard
    "Q253276": 1609.344,    # mile
}
AREA_UNITS_TO_KM2 = {
    "Q712226": 1.0,         # square kilometre
    "Q25343": 1e-6,         # square metre
    "Q35852": 0.01,         # hectare
    "Q232291": 2.589988110336,  # square mile
    "Q81292": 0.0040468564224,  # acre
}

CATEGORIES = {
    "stadiums-capacity": {
        "marker": "stadiums", "noun": "stadium",
        "title": "World Stadiums: Seating Capacity",
        "prompt": "Sort these stadiums by their seating capacity.",
        "classes": ("Q483110", "Q1154710"),               # stadium, football stadium
        "subclassOf": "Q483110",                           # stage 0: + football / multi-purpose ...
        "subclassDeny": r"arena|indoor|racecourse|velodrome|swimming",
        "kind": "quantity", "prop": "P1083", "units": None,  # a count: any unit (seat, person, 1)
        "range": (25000, 160000), "tolerancePct": 5, "toleranceAbs": 2000,
        "minSitelinks": 35, "count": (100, 120), "target": 110, "detailLimit": DETAIL_LIMIT,
        "endedProps": ("P576", "P5817"), "countryProp": "P17", "labelProps": ("P31",),
        "unitText": "seats", "drawRules": {"allowEqual": False, "minGapPct": 5},
        "directions": {"asc": "Smallest → Largest", "desc": "Largest → Smallest"},
    },
    "bridges-length": {
        "marker": "bridges", "noun": "bridge",
        "title": "Famous Bridges: Total Length",
        "prompt": "Sort these bridges by their total length.",
        # bridge, suspension bridge, cable-stayed bridge, arch bridge, viaduct
        "classes": ("Q12280", "Q12570", "Q158555", "Q158438", "Q181348"),
        "subclassOf": "Q12280",                            # stage 0: + steel arch, truss, road bridge ...
        "subclassDeny": r"aqueduct|canal|waterway|fictional|demolished|proposed|destroyed",
        "kind": "quantity", "prop": "P2043", "units": LENGTH_UNITS_TO_M,
        "range": (100, 200000), "tolerancePct": 5, "toleranceAbs": 20,
        "minSitelinks": 15, "count": (90, 110), "target": 100, "detailLimit": DETAIL_LIMIT,
        "endedProps": ("P576", "P5817"), "countryProp": "P17", "labelProps": ("P31",),
        "unitText": "m", "drawRules": {"allowEqual": False, "minGapPct": 5},
        "directions": {"asc": "Shortest → Longest", "desc": "Longest → Shortest"},
    },
    "islands-area": {
        "marker": "islands", "noun": "island",
        "title": "World Islands: Surface Area",
        "prompt": "Sort these islands by their surface area.",
        "classes": ("Q23442",),                            # island
        "subclassOf": "Q23442",                            # stage 0: + island of Japan ...
        "subclassDeny": r"archipelago|island group|fictional|mythical|artificial|former|submerged|peninsula",
        "kind": "quantity", "prop": "P2046", "units": AREA_UNITS_TO_KM2,
        "range": (10, 2500000), "tolerancePct": 5, "toleranceAbs": 0,
        "minSitelinks": 50, "count": (100, 130), "target": 120, "detailLimit": DETAIL_LIMIT,
        "endedProps": (), "countryProp": "P17", "labelProps": ("P31",),
        "unitText": "km²", "drawRules": {"allowEqual": False, "minGapPct": 10},
        "directions": {"asc": "Smallest → Largest", "desc": "Largest → Smallest"},
    },
    "bands-formed": {
        "marker": "bands", "noun": "band",
        "title": "Famous Bands: Year Formed",
        "prompt": "Sort these bands by the year they were formed.",
        "classes": ("Q215380", "Q5741069", "Q2088357"),    # musical group, rock band, musical ensemble
        "kind": "year", "prop": "P571", "conflict": 2, "preferRank": True, "refoundGap": 20,
        "range": (1955, 2020),
        "minSitelinks": 50, "count": (110, 130), "target": 120, "detailLimit": DETAIL_LIMIT,
        "endedProps": (), "countryProp": "P495", "labelProps": ("P31", "P136"),
        "unitText": "", "drawRules": {"allowEqual": False, "minGapAbs": 1},
        "directions": {"asc": "Oldest → Newest", "desc": "Newest → Oldest"},
    },
}
CATEGORY_IDS = tuple(CATEGORIES)

# -- Name rules (stage 1, no query) -----------------------------------------
NAME_RULES = {
    "bridges-length": (
        ("Aqueduct, not a bridge (name)", r"aqueduct"),
    ),
    "stadiums-capacity": (
        ("Generic stadium name (Olympic Stadium, National Stadium, Olympiastadion)",
         r"^(the )?(olympic|national|municipal|city|central|state) stadium$|^olympiastadion$|"
         r"^stadio olimpico$|^estadio (olimpico|nacional)$|^stade olympique$|^national arena$"),
    ),
}

# -- Class (P31) traps, matched on @en / @mul class labels (third element: exemption) ---
CLASS_DENY = {
    "stadiums-capacity": (
        ("Demolished, former or planned stadium (P31)", r"demolished|former\b|defunct|proposed|planned"),
    ),
    "bridges-length": (
        ("Aqueduct, not a bridge (P31)", r"aqueduct"),
        ("Demolished, former or planned bridge (P31)", r"demolished|former\b|defunct|proposed|planned|unbuilt"),
    ),
    "islands-area": (
        ("Continent or mainland, not an island (P31)", r"continent|mainland"),
        ("Archipelago or island group, not a single island (P31)",
         r"archipelago|island group|group of islands"),
        ("Fictional, legendary or phantom island (P31)", r"fictional|mythical|mythological|legendary|phantom"),
        ("Country entry, not a single island (P31)", r"sovereign state|^country$|island (country|nation)"),
    ),
    "bands-formed": (
        ("Orchestra or choir, not a band (P31)", r"orchestra|choir|chorus|philharmonic"),
        ("Fictional band (P31)", r"fictional"),
        ("Solo artist, not a group (P31)", r"^human$"),
    ),
}
# P5817 (state of use): demolished, closed, under construction ...
STATE_DENY = (r"demolish|under construction|planned|proposed|closed|abandoned|destroyed|disused|ruin|"
              r"collapsed|not in use|unbuilt|dismantled")

# -- Bands: short genre from P136. Each label counts for the first rule it matches; the
#    genre with most labels wins, ties go by this order (Metallica: Metal, Queen: Rock).
GENRE_RULES = (
    ("Metal", r"metal"),
    ("Punk", r"punk"),
    ("Hip hop", r"hip hop|hip-hop|\brap\b|trap music"),
    # Pop before Electronic (Exo: K-pop + EDM -> Pop); "pop rock" / "pop punk" are not Pop.
    ("Pop", r"(?<!synth-)\bpop\b(?! rock| punk)|k-pop|j-pop|europop|bubblegum"),   # synth-pop: Electronic
    ("Electronic", r"electronic|\bhouse\b|techno|trance|\bedm\b|electro|synth-?pop|industrial|dubstep|"
                   r"drum and bass|ambient"),
    ("Reggae", r"reggae|\bska\b"),
    ("R&B", r"r&b|rhythm and blues|\bsoul\b|\bfunk"),
    ("Jazz", r"jazz"),
    ("Folk", r"\bfolk(?! rock)"),
    ("Country", r"\bcountry\b(?! rock)"),
    ("Disco", r"disco"),
    ("Blues", r"blues(?! rock)"),             # blues / folk / country rock = Rock
    ("Rock", r"rock|grunge|britpop|shoegaze|new wave"),
    ("Latin", r"latin|salsa|cumbia|reggaeton"),
    ("Classical", r"classical"),
)

# Constituent countries without an ISO code -> their present-day state (not historical).
COUNTRY_PART_ISO = {"england": "GBR", "scotland": "GBR", "wales": "GBR", "northern ireland": "GBR"}
# Historical states and kingdom-wide entities without an ISO code -> today's country.
HISTORICAL_COUNTRY_ISO = {
    "soviet union": "RUS", "russian empire": "RUS", "west germany": "DEU", "east germany": "DEU",
    "german empire": "DEU", "weimar republic": "DEU", "czechoslovakia": "CZE",
    "kingdom of denmark": "DNK", "kingdom of the netherlands": "NLD", "realm of new zealand": "NZL",
    "kingdom of great britain": "GBR", "united kingdom of great britain and ireland": "GBR",
    "ottoman empire": "TUR", "austria-hungary": "AUT", "kingdom of italy": "ITA",
}

# (name, QID or None, level). "key": a missing item is a warning; "info": traced only.
# Matched by QID first, then by name (exact, then all name words in the label).
REPORT_CHECKS = {
    # (name, QID or None, level[, other names])
    "stadiums-capacity": (("Wembley Stadium", None, "key"), ("Maracanã", None, "key"),
                          ("Santiago Bernabéu", "Q164027", "key", ("Bernabéu", "Estadio Santiago Bernabéu")),
                          ("Old Trafford", None, "key"),
                          ("San Siro", "Q133566", "info", ("Stadio Giuseppe Meazza",)),
                          ("Allianz Arena", None, "key"),
                          ("Camp Nou", None, "info")),                 # renovation: capacity in flux
    "bridges-length": (("Golden Gate Bridge", "Q44440", "key"), ("Brooklyn Bridge", "Q125006", "key"),
                       ("Tower Bridge", "Q83125", "key"), ("Sydney Harbour Bridge", None, "key"),
                       ("Millau Viaduct", None, "key"), ("Akashi Kaikyō Bridge", None, "key"),
                       ("Øresund Bridge", None, "key"), ("Bosphorus Bridge", None, "info")),
    # Greenland, Madagascar, Iceland and Cuba are also sovereign / country entries in Group 1
    # (countries-area): info only, so the pools do not repeat each other.
    "islands-area": (("Great Britain", "Q23666", "key"), ("Honshu", "Q13989", "key"),
                     ("Borneo", "Q36117", "key"), ("Java", "Q3757", "key"), ("Sumatra", "Q3492", "key"),
                     ("Crete", "Q34374", "key"), ("Sicily", None, "info"), ("Cyprus", None, "info"),
                     ("Greenland", "Q223", "info"), ("Madagascar", None, "info"), ("Iceland", None, "info"),
                     ("Cuba", None, "info")),
    "bands-formed": (("The Beatles", "Q1299", "key"), ("Pink Floyd", "Q2306", "key"), ("Queen", "Q15862", "key"),
                     ("The Rolling Stones", "Q11036", "key"), ("Led Zeppelin", "Q2331", "key"),
                     ("Metallica", "Q15920", "key"), ("Nirvana", "Q11649", "key"), ("Radiohead", "Q44190", "key"),
                     ("Coldplay", "Q45188", "key"), ("Linkin Park", "Q261", "key"),
                     ("Daft Punk", "Q185828", "key"), ("BTS", "Q13580495", "key"),
                     ("ABBA", "Q1394", "info")),                     # 1972 / 2016 reunion conflict
}
# Documented exceptions for upstream Wikidata errors, decided in stage 1 before any stage-2
# query (like Group 2's Q9188). Each one was confirmed in a live report.
DOCUMENTED_EXCLUSIONS = {
    "stadiums-capacity": {
        "Q641448": "Upstream Wikidata English label is vandalized (Arena Pantaloneta)",
    },
    "bands-formed": {
        # The live P571 dump of Q44892 showed one statement only: 1961.
        "Q44892": "Upstream Wikidata P571 is factually incorrect (lists 1961 instead of 1970)",
    },
}
# Every P571 statement of these items is printed in the report (no hand-written numbers).
VALUE_DUMPS = {"bands-formed": (("Q44892", "Kraftwerk"),)}
REPORT_ABSENT_CHECKS = {
    "stadiums-capacity": ("Olympic Stadium", "National Stadium", "Olympiastadion"),
    "bridges-length": ("Ponte Morandi", "Aqueduct of Segovia"),
    "islands-area": ("Australia", "Antarctica", "British Isles", "Atlantis"),
    "bands-formed": ("Berlin Philharmonic", "Vienna Boys' Choir", "Spinal Tap"),
}
# Words ignored when a report check name is matched to a label.
CHECK_STOPWORDS = frozenset({"the", "a", "of", "de", "do", "del"})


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
# REST Countries (short common names by ISO alpha-3)
# --------------------------------------------------------------------------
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


# --------------------------------------------------------------------------
# Stage 1: light index (QID + sitelinks + label) — no dates, measurements, GROUP BY or UNION
# --------------------------------------------------------------------------
def subclass_query(marker: str, parent: str) -> str:
    """Stage 0: direct subclasses of one class with their English label (no VALUES, no UNION)."""
    return f"""# group4b:{marker}-subclasses
SELECT ?cls ?clsLabel WHERE {{
  ?cls wdt:P279 wd:{parent} .
  ?cls rdfs:label ?clsLabel .
  FILTER(LANG(?clsLabel) = "en")
}}"""


def discover_classes(store: RawStore, spec: dict) -> dict:
    """Base classes + direct subclasses whose English label passes `subclassDeny`.
    Subclasses without an English label are skipped (they cannot be checked)."""
    out = {"classes": tuple(spec["classes"]), "kept": [], "dropped": []}
    parent = spec.get("subclassOf")
    if not parent:
        return out
    rows, _ = run_sparql(store, f"qlever-{spec['marker']}-subclasses", f"qlever-{spec['marker']}-subclasses.json",
                         f"QLever Wikidata SPARQL: subclasses of {parent} ({spec['noun']}, stage 0)",
                         subclass_query(spec["marker"], parent))
    labels: dict[str, str] = {}
    for row in rows:
        cls, label = qid_of(bval(row, "cls")), (bval(row, "clsLabel") or "").strip()
        if cls and label:
            labels[cls] = label
    classes = list(spec["classes"])
    for cls, label in sorted(labels.items(), key=lambda x: x[1].casefold()):
        if re.search(spec["subclassDeny"], label.casefold()):
            out["dropped"].append(f"{label} {cls}")
        else:
            out["kept"].append(f"{label} {cls}")
            if cls not in classes:
                classes.append(cls)
    out["classes"] = tuple(classes)
    return out


def index_query(spec: dict, classes: tuple | None = None) -> str:
    classes = classes or spec["classes"]
    if len(classes) == 1:
        cls_lines = f"?item wdt:P31 wd:{classes[0]} ."
    else:
        cls_lines = ("VALUES ?cls { " + " ".join(f"wd:{q}" for q in classes) + " }\n"
                     "  ?item wdt:P31 ?cls .")
    return f"""# group4b:{spec['marker']}-index
SELECT ?item ?sl ?label WHERE {{
  {cls_lines}
  ?item {SITELINKS_TOKEN} ?sl .
  FILTER(?sl >= {spec['minSitelinks']})
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
}}"""


def stage1_problem(cid: str, label: str) -> str | None:
    if not label.strip():
        return "No English label"
    if PAREN_RE.search(label):
        return "Name with parentheses"
    if CATEGORIES[cid]["kind"] == "year" and YEAR_IN_NAME_RE.search(label):
        return "Name contains a four-digit year (would give the answer away)"
    folded = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode()
    hit = first_rule_match([folded], NAME_RULES.get(cid, ()))
    return hit[0] if hit else None


# --------------------------------------------------------------------------
# Stage 2: one flat VALUES query per property (never UNION), <= 120 QIDs per batch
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
    return f"""# group4b:{marker}-{prop.lower()}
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
    return f"""# group4b:{marker}-{prop.lower()}
SELECT ?item ?end WHERE {{
  {values}
  ?item wdt:{prop} ?end .
}}"""


def label_query(marker: str, prop: str, values: str) -> str:
    return f"""# group4b:{marker}-{prop.lower()}
SELECT ?item ?val ?valLabel WHERE {{
  {values}
  ?item wdt:{prop} ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
}}"""


def country_query(marker: str, tag: str, path: str, values: str) -> str:
    return f"""# group4b:{marker}-{tag}
SELECT ?item ?val ?valLabel ?iso WHERE {{
  {values}
  ?item {path} ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
  OPTIONAL {{ ?val wdt:P298 ?iso }}
}}"""


def trace_query(marker: str, values: str) -> str:
    """Missing key items only (a handful of QIDs): label, sitelinks and P31 classes."""
    return f"""# group4b:{marker}-trace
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


def quantity_query(marker: str, prop: str, values: str) -> str:
    return f"""# group4b:{marker}-{prop.lower()}
SELECT ?item ?st ?amount ?unit ?rank WHERE {{
  {values}
  ?item p:{prop} ?st .
  ?st wikibase:rank ?rank .
  ?st psv:{prop} ?qv .
  ?qv wikibase:quantityAmount ?amount .
  OPTIONAL {{ ?qv wikibase:quantityUnit ?unit }}
  FILTER(?rank != wikibase:DeprecatedRank)
}}"""


def collect_quantities(rows: list[dict], units: dict[str, float] | None) -> dict[str, dict[str, tuple]]:
    """qid -> {statement: (value in the category unit or None, preferred, unit QID)}.
    units=None: a count (stadium seats) — the unit is not used."""
    out: dict[str, dict[str, tuple]] = {}
    for row in rows:
        qid, st = qid_of(bval(row, "item")), bval(row, "st")
        amount = to_float(bval(row, "amount"))
        if not qid or not st or amount is None or bval(row, "rank") == RANK_DEPRECATED:
            continue
        unit = qid_of(bval(row, "unit")) or "Q199"
        if units is None:
            value = amount
        else:
            factor = units.get(unit)
            value = amount * factor if factor is not None else None
        out.setdefault(qid, {})[st] = (value, bval(row, "rank") == RANK_PREFERRED, unit)
    return out


def tolerance_of(spec: dict, values: list[float]) -> float:
    return max(spec["tolerancePct"] / 100 * max(values), spec["toleranceAbs"])


def median_low(values: list[float]) -> float:
    ordered = sorted(values)
    return ordered[(len(ordered) - 1) // 2]


def choose_measure(statements: dict[str, tuple], spec: dict) -> tuple[float | None, str | None]:
    """One real value: preferred-rank values first (if they agree within the tolerance),
    else all values must agree; the lower median of the agreeing values is used."""
    if not statements:
        return None, "none"
    known = [(v, p) for v, p, _ in statements.values() if v is not None]
    if not known:
        return None, "unit: " + ", ".join(sorted({u for _, _, u in statements.values()}))
    preferred = [v for v, p in known if p]
    if preferred and max(preferred) - min(preferred) <= tolerance_of(spec, preferred):
        return median_low(preferred), None
    values = [v for v, _ in known]
    if max(values) - min(values) > tolerance_of(spec, values):
        return None, " / ".join(f"{round(v):,}" for v in sorted(set(values)))
    return median_low(values), None


def genre_of(genres: list[str]) -> str:
    counts: dict[str, int] = {}
    for text in genres:
        folded = text.casefold()
        name = next((g for g, pattern in GENRE_RULES if re.search(pattern, folded)), None)
        if name:
            counts[name] = counts.get(name, 0) + 1
    if not counts:
        return ""
    order = [g for g, _ in GENRE_RULES]
    return min(counts, key=lambda g: (-counts[g], order.index(g)))


def dump_query(marker: str, prop: str, values: str) -> str:
    """Every statement of a property, unfiltered (any precision and rank), for the report."""
    return f"""# group4b:{marker}-dump
SELECT ?item ?st ?t ?prec ?rank WHERE {{
  {values}
  ?item p:{prop} ?st .
  ?st wikibase:rank ?rank .
  ?st psv:{prop} ?tv .
  ?tv wikibase:timeValue ?t ;
      wikibase:timePrecision ?prec .
}}"""


def value_dumps(store: RawStore, cid: str, items: list[dict]) -> list[dict]:
    """P571 statements of the VALUE_DUMPS items as fetched (diagnostic; never fails the run)."""
    targets = VALUE_DUMPS.get(cid, ())
    if not targets:
        return []
    spec = CATEGORIES[cid]
    marker, prop = spec["marker"], spec["prop"]
    out = []
    try:
        rows, _ = run_sparql(store, f"qlever-{marker}-dump:1", f"qlever-{marker}-dump.json",
                             f"QLever Wikidata SPARQL: {prop} statement dump ({len(targets)} items)",
                             dump_query(marker, prop, values_clause("item", [q for q, _ in targets])))
        error = None
    except (FetchError, DataError) as exc:
        rows, error = [], str(exc)[:200]
    for qid, name in targets:
        statements = sorted(
            ({"statement": (bval(r, "st") or "").rsplit("/", 1)[-1],
              "year": parse_rdf_year(bval(r, "t")), "time": bval(r, "t") or "",
              "precision": int(to_float(bval(r, "prec")) or 0),
              "rank": (bval(r, "rank") or "").rsplit("#", 1)[-1]}
             for r in rows if qid_of(bval(r, "item")) == qid),
            key=lambda x: (x["year"] is None, x["year"] or 0, x["statement"]))
        pooled = next((it for it in items if it["id"] == qid), None)
        out.append({"qid": qid, "name": name, "prop": prop, "error": error, "statements": statements,
                    "pool": pooled["display"] if pooled else None})
    return out


def fmt_value(spec: dict, value: int) -> str:
    if spec["kind"] == "year":
        return fmt_year(value)
    return f"{value:,} {spec['unitText']}"


# --------------------------------------------------------------------------
# One category: stage 1 index -> Python filters -> stage 2 flat VALUES -> checks
# --------------------------------------------------------------------------
def build_category(store: RawStore, cid: str, iso_to_name: dict[str, str]) -> dict:
    spec = CATEGORIES[cid]
    marker, noun, prop = spec["marker"], spec["noun"], spec["prop"]
    stage0 = discover_classes(store, spec)
    print(f"Fetching the {noun} index (QID, sitelinks, label; {len(stage0['classes'])} classes) "
          f"from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, f"qlever-{marker}-index", f"qlever-{marker}-index.json",
                                f"QLever Wikidata SPARQL: {noun} index (QID, sitelinks, label)",
                                index_query(spec, stage0["classes"]))
    items = collect_index(rows)
    rivals = rival_names(list(items.values()), spec["minSitelinks"], RIVAL_RATIO)
    ranked = sorted(items.values(), key=lambda x: (-x["sitelinks"], x["label"]))
    exclusions: dict[str, list[str]] = {}

    # Stage 1 decisions in Python (no query); stage 2 only for the top <= 200 left.
    candidates = []
    for it in ranked:
        problem = stage1_problem(cid, it["label"])
        documented = DOCUMENTED_EXCLUSIONS.get(cid, {}).get(it["qid"])
        if documented:
            add_exclusion(exclusions, f"Documented exception: {documented}", f"{it['label']} {it['qid']}")
            continue
        if problem:
            add_exclusion(exclusions, problem, it["label"])
            continue
        if it["qid"] in rivals:
            add_exclusion(exclusions, f"Same name as another {noun} with ≥ {RIVAL_RATIO:.0%} of its "
                          f"sitelinks (ambiguous; both excluded)", f"{it['label']} {it['qid']}")
            continue
        candidates.append(it)
        if len(candidates) == spec["detailLimit"]:
            break
    print(f"Fetching {prop} for the top {len(candidates)} {noun} candidates...", flush=True)
    stage2 = Stage2(store, marker, noun)
    lo, hi = spec["range"]
    measured = []
    if spec["kind"] == "year":
        years = collect_years(stage2.run(prop.lower(), lambda v: year_query(marker, prop, v),
                                         [c["qid"] for c in candidates]))
        for c in candidates:
            year, problem = choose_year(years.get(c["qid"], {}), spec["conflict"], spec["preferRank"],
                                        spec.get("refoundGap"))
            if problem == "none":
                add_exclusion(exclusions, f"No exact year ({prop}, time precision ≥ 9)", c["label"])
            elif problem and problem.startswith("refounded "):
                add_exclusion(exclusions, f"Preferred {prop} more than {spec['refoundGap']} years after an "
                              f"earlier exact year (re-founded; conflict)", f"{c['label']} {problem[10:]}")
            elif problem:
                add_exclusion(exclusions, f"{prop} values differ by more than {spec['conflict']} years",
                              f"{c['label']} {problem}")
            elif not lo <= year <= hi:
                add_exclusion(exclusions, f"Year outside {lo}–{hi}", f"{c['label']} {year}")
            else:
                measured.append({**c, "value": year})
    else:
        stmts = collect_quantities(stage2.run(prop.lower(), lambda v: quantity_query(marker, prop, v),
                                              [c["qid"] for c in candidates]), spec["units"])
        tol = (f"max({spec['tolerancePct']}%, {spec['toleranceAbs']:,} {spec['unitText']})"
               if spec["toleranceAbs"] else f"{spec['tolerancePct']}%")
        for c in candidates:
            value, problem = choose_measure(stmts.get(c["qid"], {}), spec)
            if problem == "none":
                add_exclusion(exclusions, f"No {prop} value", c["label"])
            elif problem and problem.startswith("unit: "):
                add_exclusion(exclusions, f"{prop} unit not convertible to {spec['unitText']}",
                              f"{c['label']} {problem[6:]}")
            elif problem:
                add_exclusion(exclusions, f"{prop} values differ by more than {tol}", f"{c['label']} {problem}")
            elif not lo <= round(value) <= hi:
                add_exclusion(exclusions, f"Value outside {lo:,}–{hi:,} {spec['unitText']}",
                              f"{c['label']} {round(value):,}")
            else:
                measured.append({**c, "value": int(round(value))})

    # The other properties only for the measured candidates, again one flat query each.
    qids = [c["qid"] for c in measured]
    ended = set()
    if "P576" in spec["endedProps"]:
        ended = {qid_of(bval(r, "item")) for r in stage2.run("p576", lambda v: exists_query(marker, "P576", v),
                                                              qids)}
    states = {}
    if "P5817" in spec["endedProps"]:
        states = collect_labels(stage2.run("p5817", lambda v: label_query(marker, "P5817", v), qids))
    labels = {lp: collect_labels(stage2.run(lp.lower(), lambda v, lp=lp: label_query(marker, lp, v), qids))
              for lp in spec["labelProps"]}
    cp = spec["countryProp"]
    countries = collect_labels(stage2.run(cp.lower(), lambda v: country_query(marker, cp.lower(),
                                                                              f"wdt:{cp}", v), qids))
    counter: dict = {}
    chosen = []
    for c in measured:
        qid, label = c["qid"], c["label"]
        if qid in ended:
            add_exclusion(exclusions, "Demolished, dissolved or closed (P576)", label)
            continue
        state = next((t for t in label_list(states, qid) if re.search(STATE_DENY, t.casefold())), None)
        if state:
            add_exclusion(exclusions, "Demolished, closed or under construction (P5817)", f"{label}: {state}")
            continue
        hit = class_problem(label_list(labels["P31"], qid), CLASS_DENY[cid])
        if hit:
            add_exclusion(exclusions, hit[0], f"{label}: {hit[1]}")
            continue
        place = place_of(country_names(countries, qid, iso_to_name, counter))
        if cid == "bands-formed":
            sub = " · ".join(x for x in (genre_of(label_list(labels["P136"], qid)), place) if x)
            if not sub:
                add_exclusion(exclusions, "No genre (P136) or country of origin (P495)", label)
                continue
        else:
            if not place:
                add_exclusion(exclusions, "No country (P17)", label)
                continue
            sub = place
        if re.search(r"\d", sub) or PAREN_RE.search(sub):
            add_exclusion(exclusions, "Sub text with digits or parentheses", f"{label}: {sub}")
            continue
        chosen.append({**c, "sub": sub})
        if len(chosen) == spec["target"]:
            break
    items_out = [{
        "id": c["qid"],
        "label": c["label"],
        "sub": c["sub"],
        "value": c["value"],
        "display": fmt_value(spec, c["value"]),
        "sourceRef": f"Wikidata {c['qid']} {prop}",
    } for c in chosen]
    return {"items": items_out, "exclusions": exclusions, "stage0": stage0,
            "trace": {"index": items, "rank": {it["qid"]: n for n, it in enumerate(ranked, 1)},
                      "classes": stage0["classes"],
                      "candidates": {c["qid"] for c in candidates}, "dated": set(qids),
                      "p31": labels["P31"]},
            "stats": {"rows": len(rows), "titles": len(items), "detailed": len(candidates),
                      "dated": len(measured), "queries": stage2.queries, "asked": stage2.asked,
                      "unmapped": counter.get("unmapped", 0),
                      "minSitelinks": min((c["sitelinks"] for c in chosen), default=0)}}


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
        "unit": "year" if spec["kind"] == "year" else spec["unitText"],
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
        label, sub = str(item.get("label", "")), str(item.get("sub", ""))
        if item.get("display") != fmt_value(spec, value):
            errors.append(f"items[{i}].display does not match the value")
        if not vlo <= value <= vhi:
            errors.append(f"items[{i}].value outside {vlo}..{vhi}: {value}")
        if PAREN_RE.search(label):
            errors.append(f"items[{i}].label contains parentheses: {label}")
        if spec["kind"] == "year" and YEAR_IN_NAME_RE.search(label):
            errors.append(f"items[{i}].label contains a year: {label}")
        if re.search(r"\d", sub) or PAREN_RE.search(sub):
            errors.append(f"items[{i}].sub contains digits or parentheses: {sub}")
        if sub.count(" / ") > 1:
            errors.append(f"items[{i}].sub names more than two countries: {sub}")
        if item.get("sourceRef") != f"Wikidata {item.get('id')} {spec['prop']}":
            errors.append(f"items[{i}].sourceRef does not match the id and property")
        if item.get("id") in ids:
            errors.append(f"items[{i}].id duplicated: {item.get('id')}")
        ids.add(item.get("id"))
        if label.casefold() in labels:
            errors.append(f"items[{i}].label duplicated: {label}")
        labels.add(label.casefold())
    return errors


def find_label(items: list[dict], name: str, qid: str | None = None, loose: bool = False) -> dict | None:
    """By QID first, then exact (loosely normalised) name; with loose=True also a label that
    contains every word of the name ("Camp Nou" = "Spotify Camp Nou")."""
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
        lines += ["", "**Missing key item trace**", "", "| check | QID | label | P31 | reason |",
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
    lines = ["# SixUp — Group 4B (Places and Music: Stadiums, Bridges, Islands, Bands) "
             "Verification Report", "",
             f"- Status: **{status}**", f"- Generated (UTC): {generated_at}",
             f"- Generator: {GENERATOR}",
             "- Pool rule: no item is removed for small gaps or equal values; "
             "the game engine applies `drawRules` when drawing cards.",
             "- Years: only Wikidata time precision ≥ 9 (exact year). Measurements: units converted "
             "in Python (metres, km²); unknown units excluded.",
             f"- QLever: light stage-1 index per category; stage 2 for the top ≤ {DETAIL_LIMIT} "
             f"candidates only, one flat VALUES query per property (≤ {VALUES_BATCH} QIDs, no UNION).",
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
# Main
# --------------------------------------------------------------------------
SOURCE_NOTES = {
    "stadiums-capacity": (
        "Seating capacity — Wikidata P1083 (maximum capacity; preferred-rank values first, else all "
        "values within max(5%, 2,000 seats)) via QLever; country P17 (REST Countries short names). "
        "Stadiums and football stadiums (P31 Q483110 / Q1154710 and the direct subclasses of Q483110, "
        "without arenas, indoor venues, racecourses, velodromes and pools) with ≥ {min} sitelinks and "
        "{lo:,}–{hi:,} seats; demolished, closed or unfinished stadiums (P576, P5817), generic names "
        "such as Olympic Stadium or National Stadium, names with parentheses and same-named rivals "
        "excluded. Retrieved {day}."),
    "bridges-length": (
        "Total length — Wikidata P2043 (length, converted to metres; preferred-rank values first, "
        "else all values within max(5%, 20 m)) via QLever; country P17 (REST Countries short names, at "
        "most two). Bridges, suspension, cable-stayed and arch bridges and viaducts (P31 Q12280 / "
        "Q12570 / Q158555 / Q158438 / Q181348 and the direct subclasses of Q12280, without aqueducts, "
        "canals and waterways) with ≥ {min} sitelinks and {lo:,}–{hi:,} m; aqueducts, demolished "
        "or unfinished bridges (P576, P5817), names with parentheses and same-named rivals excluded. "
        "Retrieved {day}."),
    "islands-area": (
        "Surface area — Wikidata P2046 (area, converted to km²; preferred-rank values first, else all "
        "values within 5%) via QLever; country P17 (REST Countries short names, at most two). Islands "
        "(P31 Q23442 and its direct subclasses, without archipelagos, artificial, former and submerged "
        "islands) with ≥ {min} sitelinks and {lo:,}–{hi:,} km²; continents and mainlands, "
        "archipelagos and island groups, fictional islands, country entries, names with parentheses "
        "and same-named rivals excluded. Retrieved {day}."),
    "bands-formed": (
        "Year formed — Wikidata P571 (inception, exact year; preferred-rank years first, else all "
        "values within 2 years; a preferred year more than 20 years after an earlier one counts as a "
        "conflict) via QLever; genre P136 and country of origin P495 (REST Countries short names; "
        "England, Scotland, Wales and Northern Ireland as UK). "
        "Musical groups, rock bands and musical ensembles (P31 Q215380 / Q5741069 / Q2088357) with "
        "≥ {min} sitelinks, formed {lo}–{hi}; orchestras, choirs, fictional bands, solo artists, names "
        "with a four-digit year or parentheses and same-named rivals excluded. Retrieved {day}."),
}


def build_all(store: RawStore, generated_at: str, warnings: list[str]) -> list[tuple[dict, dict]]:
    day = generated_at[:10]
    iso_to_name = fetch_rest_countries(store)
    sections = []
    for cid in CATEGORY_IDS:
        spec = CATEGORIES[cid]
        result = build_category(store, cid, iso_to_name)
        lo, hi = spec["range"]
        note = SOURCE_NOTES[cid].format(min=spec["minSitelinks"], lo=lo, hi=hi, day=day)
        sources = [dict(rec) for key, rec in store.records.items()
                   if key.startswith(f"qlever-{spec['marker']}-")] + store.pick("rest")
        cat = make_category(cid, note, sources, result["items"], generated_at)
        found_by = {}
        for check in REPORT_CHECKS[cid]:
            name, qid = check[0], check[1]
            names = (name,) + (tuple(check[3]) if len(check) > 3 else ())
            found_by[name] = next((hit for n in names
                                   if (hit := find_label(cat["items"], n, qid, loose=True))), None)
        trace = trace_missing(store, cid, result,
                              [(c[0], c[1]) for c in REPORT_CHECKS[cid] if not found_by[c[0]]])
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
        st = result["stats"]
        asked = ", ".join(f"{k.upper()} {v}" for k, v in st["asked"].items())
        stage0 = result["stage0"]
        stage0_note = ([f"Stage 0: {len(stage0['kept'])} direct subclass(es) of {spec['subclassOf']} added to "
                        f"the {len(spec['classes'])} base class(es) ({', '.join(stage0['kept'][:12]) or 'none'}"
                        f"{' …' if len(stage0['kept']) > 12 else ''}); {len(stage0['dropped'])} dropped "
                        f"({', '.join(stage0['dropped'][:12]) or 'none'}{' …' if len(stage0['dropped']) > 12 else ''})"]
                       if spec.get("subclassOf") else [])
        info = {"checks": checks, "absent": absent, "exclusions": result["exclusions"], "trace": trace,
                "dumps": value_dumps(store, cid, cat["items"]),
                "notes": [f"Stage 1 index rows: {st['rows']}; distinct items: {st['titles']}; stage 2 "
                          f"asked for the top {st['detailed']} only (limit {spec['detailLimit']}); "
                          f"valid {spec['prop']} in range: {st['dated']}; "
                          f"lowest kept sitelinks: {st['minSitelinks']}",
                          f"Stage 2: {st['queries']} flat VALUES query(ies), no UNION "
                          f"(QIDs asked per property: {asked}); {st['unmapped']} country entries "
                          f"without an ISO or historical-state match kept the Wikidata label"] + stage0_note}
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
