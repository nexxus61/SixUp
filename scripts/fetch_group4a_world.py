#!/usr/bin/env python3
"""SixUp - Phase 3, Group 4A (world): verified data pool builder.

Builds four categories in data/categories/:

  companies-founded.json       Famous Companies: Year Founded    (P571; sector P452 + country P17)
  universities-founded.json    World Universities: Year Founded  (P571; country P17)
  football-clubs-founded.json  Football Clubs: Year Founded      (P571; country P17)
  famous-people-born.json      Famous People: Birth Year         (P569; occupation P106 + country P27)

Rules (docs/data-pipeline-standards.md):
  * Python standard library only. Hosts: qlever.dev (Wikidata SPARQL) and gitlab.com
    (REST Countries source file). en.wikipedia.org, www.wikidata.org and
    query.wikidata.org are never contacted (also not through redirects).
  * Every request: 25 s limit, at most 2 retries. HTTP 429 asking for <= 35 s is waited
    out (N + 2 s, inside the retry budget); a longer requested wait fails fast.
  * Sitelinks: the direct `wikibase:sitelinks` predicate is primary;
    `^schema:about/wikibase:sitelinks` is a one-time fallback.
  * QLever budget (30 s of query time per 60 s), two light stages per category:
      1. an index of QID + sitelinks + label (@en / @mul) only — no dates, GROUP BY or
         UNION; labels deduplicated (en > mul); parentheses, a year in the name, title /
         team-type names and same-named rivals are decided in Python with no query;
      2. for the top <= 200 candidates only: one flat VALUES query per property
         (<= 120 QIDs per batch, never UNION — QLever does not push VALUES into UNION
         branches): P571 / P569, then P576, P31, P17 / P27, P452, P106, P39, P19/P17.
    No global rdfs:label search. Failed requests list every attempt (timeout vs. 429).
  * Country names: REST Countries short common names (USA, UK, ...), mapped by ISO alpha-3.
  * The pool keeps small gaps and equal values; `drawRules` tell the game engine.
  * Fail-fast: if any fetch or validation fails, no category file is written.

Usage:
  python scripts/fetch_group4a_world.py [--root PATH]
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

SCRIPT_VERSION = "1.0.0"
GROUP = "group4a"
GENERATOR = f"scripts/fetch_group4a_world.py v{SCRIPT_VERSION}"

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
YEAR_IN_NAME_RE = re.compile(r"\b(1\d{3}|20\d{2})\b")   # four-digit years only: "Schalke 04" stays
PAREN_RE = re.compile(r"[()\[\]]")
DRAW_RULES = {"allowEqual": False, "minGapAbs": 1}
DIRECTIONS = {"asc": "Oldest → Newest", "desc": "Newest → Oldest"}

COUNTRY_SHORT_OVERRIDES = {"USA": "USA", "GBR": "UK"}
SHORT_COUNTRY_ORDER = ("USA", "UK")      # shown together as "USA / UK" when both apply

CATEGORIES = {
    "companies-founded": {
        "marker": "companies", "noun": "company",
        "title": "Famous Companies: Year Founded",
        "prompt": "Sort these companies by the year they were founded.",
        "classes": ("Q4830453", "Q891723", "Q783794", "Q6881511"),  # business, public co., company, enterprise
        "yearProp": "P571", "range": (1700, 2020), "minSitelinks": 45,
        "count": (110, 130), "target": 120, "conflict": 2, "dissolved": True,
        "countryProp": "P17", "labelProps": ("P31", "P452"),
    },
    "universities-founded": {
        "marker": "universities", "noun": "university",
        "title": "World Universities: Year Founded",
        "prompt": "Sort these universities by the year they were founded.",
        "classes": ("Q3918", "Q875538", "Q902104"),  # university, public university, private university
        "yearProp": "P571", "range": (1000, 2020), "minSitelinks": 40,
        "count": (100, 130), "target": 120, "conflict": 2, "dissolved": True,
        "countryProp": "P17", "labelProps": ("P31",),
    },
    "football-clubs-founded": {
        "marker": "clubs", "noun": "football club",
        "title": "Football Clubs: Year Founded",
        "prompt": "Sort these football clubs by the year they were founded.",
        "classes": ("Q476028",),  # association football club
        "yearProp": "P571", "range": (1850, 2020), "minSitelinks": 40,
        "count": (100, 130), "target": 120, "conflict": 2, "dissolved": True,
        "countryProp": "P17", "labelProps": ("P31",),
    },
    "famous-people-born": {
        "marker": "people", "noun": "person",
        "title": "Famous People: Birth Year",
        "prompt": "Sort these people by the year they were born.",
        "classes": ("Q5",),  # human; the high floor keeps the light index fast
        "yearProp": "P569", "range": (1400, 1995), "minSitelinks": 110,
        "count": (120, 130), "target": 125, "conflict": 1, "dissolved": False,
        "countryProp": "P27", "labelProps": ("P31", "P106", "P39"), "birthCountry": True,
    },
}
CATEGORY_IDS = tuple(CATEGORIES)

# -- Name rules (stage 1, no query) -----------------------------------------
# "Juniors" is not a youth marker in names: Boca Juniors and Argentinos Juniors are senior clubs.
NAME_RULES = {
    "football-clubs-founded": (
        ("Women's, youth or reserve team (name)",
         r"\b(women|womens|ladies|femen\w*|f[ée]minin\w*|frauen|youth|reserves?|academy|"
         r"u-?\d\d|under-\d\d|sub-\d\d)\b|\s(b|ii)$"),
    ),
    "universities-founded": (
        ("Faculty, department or institute of a university (name)",
         r"^(faculty|department|school|college|institute|centre|center)\s+of\b.*\buniversit|"
         r",\s*universit"),
    ),
    "famous-people-born": (
        ("Monarch, pope or saint (title or regnal number in the name)",
         r"^(pope|saint|st\.?|king|queen|emperor|empress|prince|princess|sultan|tsar|czar|caliph|imam|"
         r"prophet)\b|\s(i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xiv|xvi{0,3}|xix|xxi{0,3})\.?$"),
    ),
}

# -- Class (P31) traps, matched on @en / @mul class labels ---------------------------
CLASS_DENY = {
    "companies-founded": (
        ("Government body or public agency (P31)",
         r"government|ministry|\bagency\b|public body|state organ|regulator|central bank|"
         r"public administration|\bauthority\b"),
        ("University or school (P31)", r"universit|college|\bschool\b|academy|educational institution"),
        ("Sports club or team (P31)",
         r"sports? club|sports team|football club|association football|basketball|baseball team|"
         r"ice hockey|multi-sport"),
        ("Political party (P31)", r"political party|political organi"),
        ("Newspaper, magazine or media outlet (P31)",
         r"newspaper|magazine|periodical|news agency|publication|\bjournal\b|broadcaster|"
         r"television (channel|network|station)|radio (station|network)|news website"),
        ("Non-profit, international or religious organisation (P31)",
         r"non-?profit|non-governmental|charit|\bfoundation\b|international organi|intergovernmental|"
         r"religious|church|museum|hospital|trade union"),
        ("Defunct or former company (P31)", r"defunct|former\b|dissolved|bankrupt"),
    ),
    "universities-founded": (
        ("Faculty, department or institute of a university (P31)",
         r"\bfaculty\b|academic department|university department|constituent college|medical school|"
         r"law school|business school|graduate school|school of|research institute|university hospital"),
        ("Multi-campus university system (P31)", r"university system"),
        ("Defunct or former university (P31)", r"defunct|former\b|historical universit"),
    ),
    "football-clubs-founded": (
        ("National team (P31)", r"national (association )?football team|national team|national under"),
        ("Women's, youth or reserve team (P31)",
         r"women'?s|ladies|youth|reserve|under-\d|\bu-?\d\d\b|junior|\bb team|second team|academy"),
        ("Futsal or beach soccer team (P31)", r"futsal|beach soccer"),
        ("Defunct or former club (P31)", r"defunct|former\b"),
    ),
    "famous-people-born": (
        ("Fictional, mythological or legendary figure (P31)",
         r"fictional|mythical|mythological|legendary|deity|\bgod\b|goddess|character"),
    ),
}

# -- Companies: short sector from P452 (first rule that any industry label matches) --------
SECTOR_RULES = (
    (r"telecommunication|mobile network|telecom", "Telecom"),
    (r"software|internet|information technology|computer|semiconductor|electronics|technology|"
     r"e-commerce|online|social media|search engine|cloud", "Tech"),
    (r"video game", "Video games"),
    (r"automotive|automobile|motor vehicle|car manufactur|\bvehicle", "Automotive"),
    (r"aerospace|aircraft|defen[cs]e industry|arms industry", "Aerospace"),
    (r"airline|air transport", "Airline"),
    (r"\btoy", "Toys"),
    (r"sportswear|sporting goods", "Sportswear"),
    (r"fashion|clothing|apparel|textile|footwear|luxury", "Fashion"),
    (r"beverage|soft drink|brewing|\bbeer\b|brewery|distill|\bwine|coffee", "Beverages"),
    (r"fast food|restaurant", "Restaurants"),
    (r"\bfood|confection|chocolate|dairy", "Food"),
    (r"retail|supermarket|department store|furniture|hypermarket|wholesale", "Retail"),
    (r"petroleum|\boil\b|natural gas|energy|electric utility|electricity|electric power", "Energy"),
    (r"\bbank", "Banking"),
    (r"insurance", "Insurance"),
    (r"financ|investment|asset management|payment", "Finance"),
    (r"pharmaceutic|biotech|health ?care|medical", "Pharma"),
    (r"cosmetic|personal care", "Cosmetics"),
    (r"media|publishing|entertainment|\bfilm|television|broadcasting|music industry", "Media"),
    (r"chemical", "Chemicals"),
    (r"steel|metal|mining", "Mining & metals"),
    (r"logistics|shipping|courier|transport|railway", "Logistics"),
    (r"hotel|hospitality|tourism", "Hospitality"),
    (r"construction|engineering", "Construction"),
    (r"conglomerate", "Conglomerate"),
)

# -- People: occupation (P106) — science, arts, literature, music, philosophy, sport,
#    exploration, film, business and history only. The first rule (in this order) that
#    any occupation label matches becomes the short occupation.
OCCUPATION_RULES = (
    (r"association football player|footballer|soccer player", "Footballer"),
    (r"basketball player", "Basketball player"),
    (r"tennis player", "Tennis player"),
    (r"racing driver|formula one driver", "Racing driver"),
    (r"\bboxer\b", "Boxer"),
    (r"chess player", "Chess player"),
    (r"golfer", "Golfer"),
    (r"cyclist", "Cyclist"),
    (r"swimmer", "Swimmer"),
    (r"athlete|sprinter|runner", "Athlete"),
    (r"astronaut|cosmonaut", "Astronaut"),
    (r"explorer|navigator", "Explorer"),
    (r"composer", "Composer"),
    (r"painter", "Painter"),
    (r"sculptor", "Sculptor"),
    (r"playwright|dramatist", "Playwright"),
    (r"\bpoet\b", "Poet"),
    (r"novelist", "Novelist"),
    (r"physicist", "Physicist"),
    (r"chemist", "Chemist"),
    (r"mathematician", "Mathematician"),
    (r"astronomer", "Astronomer"),
    (r"biologist|naturalist|botanist|zoologist|geneticist", "Biologist"),
    (r"psychoanalyst", "Psychoanalyst"),
    (r"psychologist|psychiatrist|neurologist", "Psychologist"),
    (r"physician", "Physician"),
    (r"inventor", "Inventor"),
    (r"engineer", "Engineer"),
    (r"economist", "Economist"),
    (r"philosopher", "Philosopher"),
    (r"architect", "Architect"),
    (r"film director|filmmaker", "Film director"),
    (r"\bactor\b|\bactress\b", "Actor"),
    (r"rapper", "Rapper"),
    (r"singer", "Singer"),
    (r"musician|guitarist|pianist|violinist", "Musician"),
    (r"dancer|choreographer", "Dancer"),
    (r"entrepreneur|businessperson|business magnate|industrialist|business executive", "Entrepreneur"),
    (r"historian", "Historian"),
    (r"writer|author|essayist", "Writer"),
)
# Any of these: excluded at once (religious figures, monarchs, dictators, crime).
OCCUPATION_STRONG_DENY = (
    ("Religious figure: prophet, saint or clergy (P106)",
     r"prophet|\bpope\b|\bsaint\b|religious leader|cleric|\bpriest|\bimam\b|\brabbi\b|\bbishop|"
     r"archbishop|cardinal|preacher|pastor|missionary|\bmonk\b|\bnun\b|friar|religious reformer|caliph"),
    ("Monarch, dictator or revolutionary (P106)",
     r"monarch|sovereign|emperor|empress|\bking\b|\bqueen\b|\btsar\b|sultan|dictator|revolutionary|"
     r"warlord|military leader|military commander|guerrilla"),
    ("Crime or violence (P106)",
     r"criminal|terrorist|murderer|serial killer|mobster|gangster|drug lord|assassin"),
)
# Counted against the allowed occupations: excluded when they are at least as many.
OCCUPATION_WEAK_DENY = (r"politician|statesperson|statesman|diplomat|activist|military officer|"
                        r"army officer|naval officer|\bsoldier\b|military personnel|theologian|lawyer")
# Head of state or government (P39): excluded.
POSITION_DENY = (r"^president of (?!.*\b(society|academy|association|club|federation|committee|union|"
                 r"university|college|institute|board|bank|company|court|foundation)\b)|prime minister|"
                 r"chancellor of (germany|austria|the federal republic)|head of (state|government)|"
                 r"monarch|^king of|^queen of|emperor|empress|\btsar\b|\bczar\b|sultan|caliph|^pope$|"
                 r"f[uü]hrer|dictator|chairman of the (central committee|communist|chinese communist|"
                 r"council of people)|general secretary of the|premier of|supreme leader|governor-general")

REPORT_CHECKS = {
    "companies-founded": ("Apple", "Microsoft", "Nintendo", "Toyota", "Coca-Cola", "IKEA", "LEGO",
                          "Sony", "Samsung", "Nike"),
    "universities-founded": ("University of Oxford", "University of Bologna", "Harvard University",
                             "Massachusetts Institute of Technology", "Stanford University",
                             "University of Tokyo", "Sorbonne University"),
    "football-clubs-founded": ("Real Madrid", "FC Barcelona", "Manchester United", "Liverpool",
                               "Bayern Munich", "AC Milan", "Juventus", "Galatasaray", "Boca Juniors",
                               "FC Schalke 04"),
    "famous-people-born": ("Leonardo da Vinci", "Albert Einstein", "Isaac Newton", "William Shakespeare",
                           "Marie Curie", "Wolfgang Amadeus Mozart", "Nikola Tesla", "Lionel Messi"),
}
REPORT_ABSENT_CHECKS = {
    "companies-founded": ("Lehman Brothers", "Enron", "Pan Am", "The New York Times", "BBC"),
    "universities-founded": ("University of Paris", "Harvard Medical School"),
    "football-clubs-founded": ("TSV 1860 Munich", "TSG 1899 Hoffenheim", "Brazil national football team",
                               "FC Barcelona Femení"),
    "famous-people-born": ("Adolf Hitler", "Joseph Stalin", "Napoleon", "Jesus", "Muhammad",
                           "Elizabeth II", "Sherlock Holmes"),
}
# Words ignored when a report check name is matched to a label ("Apple" = "Apple Inc.").
CHECK_STOPWORDS = frozenset({"the", "inc", "company", "corporation", "corp", "co", "ltd", "group", "plc",
                             "ag", "se", "sa", "motor", "electronics", "fc", "f", "c", "cf", "sk", "s", "k",
                             "afc", "club", "atletico", "calcio", "ac"})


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
# Stage 1: light index (QID + sitelinks + label) — no dates, GROUP BY or UNION
# --------------------------------------------------------------------------
def index_query(spec: dict) -> str:
    classes = spec["classes"]
    if len(classes) == 1:
        cls_lines = f"?item wdt:P31 wd:{classes[0]} ."
    else:
        cls_lines = ("VALUES ?cls { " + " ".join(f"wd:{q}" for q in classes) + " }\n"
                     "  ?item wdt:P31 ?cls .")
    return f"""# group4a:{spec['marker']}-index
SELECT ?item ?sl ?label WHERE {{
  {cls_lines}
  ?item {SITELINKS_TOKEN} ?sl .
  FILTER(?sl >= {spec['minSitelinks']})
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
}}"""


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


def stage1_problem(cid: str, label: str) -> str | None:
    if not label.strip():
        return "No English label"
    if PAREN_RE.search(label):
        return "Name with parentheses"
    if YEAR_IN_NAME_RE.search(label):
        return "Name contains a four-digit year (would give the answer away)"
    hit = first_rule_match([label], NAME_RULES.get(cid, ()))
    return hit[0] if hit else None


# --------------------------------------------------------------------------
# Stage 2: one flat VALUES query per property (never UNION), <= 120 QIDs per batch
# --------------------------------------------------------------------------
def year_query(marker: str, prop: str, values: str) -> str:
    return f"""# group4a:{marker}-{prop.lower()}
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
    return f"""# group4a:{marker}-{prop.lower()}
SELECT ?item ?end WHERE {{
  {values}
  ?item wdt:{prop} ?end .
}}"""


def label_query(marker: str, prop: str, values: str) -> str:
    return f"""# group4a:{marker}-{prop.lower()}
SELECT ?item ?val ?valLabel WHERE {{
  {values}
  ?item wdt:{prop} ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
}}"""


def country_query(marker: str, tag: str, path: str, values: str) -> str:
    return f"""# group4a:{marker}-{tag}
SELECT ?item ?val ?valLabel ?iso WHERE {{
  {values}
  ?item {path} ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
  OPTIONAL {{ ?val wdt:P298 ?iso }}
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


def choose_year(statements: dict[str, tuple[int, bool]], tolerance: int) -> tuple[int | None, str | None]:
    """Earliest exact year (preferred rank first); all values must agree within `tolerance`."""
    if not statements:
        return None, "none"
    years = sorted({y for y, _ in statements.values()})
    if years[-1] - years[0] > tolerance:
        return None, " / ".join(str(y) for y in years)
    preferred = [y for y, p in statements.values() if p]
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
                  iso_to_name: dict[str, str], counter: dict) -> list[tuple[str, str]]:
    """[(short name, ISO or '')]: REST Countries short name when the ISO code maps."""
    out = []
    for rec in found.get(qid, {}).values():
        iso = rec.get("iso", "")
        short = iso_to_name.get(iso)
        if not short:
            counter["unmapped"] = counter.get("unmapped", 0) + 1
        out.append((short or rec["label"], iso if short else ""))
    return sorted(set(out))


def place_of(countries: list[tuple[str, str]]) -> str:
    """One country; two short ones at most ("USA / UK"); ISO-mapped names before labels."""
    if not countries:
        return ""
    mapped = [name for name, iso in countries if iso]
    names = mapped or [name for name, _ in countries]
    if len(names) == 1:
        return names[0]
    ordered = [c for c in SHORT_COUNTRY_ORDER if c in names] + sorted(n for n in names
                                                                      if n not in SHORT_COUNTRY_ORDER)
    return " / ".join(ordered[:2])


def person_place(citizenship: list[tuple[str, str]], birth: list[tuple[str, str]]) -> str:
    """P27 citizenship with an ISO code; several -> the birth country (P19/P17) if among them;
    none (historical states such as the Republic of Florence) -> the birth country."""
    cit = sorted({name for name, iso in citizenship if iso})
    born = sorted({name for name, iso in birth if iso})
    if len(cit) == 1:
        return cit[0]
    if len(cit) > 1:
        shared = [b for b in born if b in cit]
        return shared[0] if len(shared) == 1 else place_of([(c, "ISO") for c in cit])
    return born[0] if len(born) == 1 else ""


def sector_of(industries: list[str]) -> str:
    for pattern, short in SECTOR_RULES:
        if any(re.search(pattern, text.casefold()) for text in industries):
            return short
    return ""


def occupation_of(occupations: list[str]) -> str:
    for pattern, short in OCCUPATION_RULES:
        if any(re.search(pattern, text.casefold()) for text in occupations):
            return short
    return ""


def person_problem(occupations: list[str], positions: list[str]) -> tuple[str, str] | None:
    hit = first_rule_match(occupations, OCCUPATION_STRONG_DENY)
    if hit:
        return hit
    pos = next((p for p in positions if re.search(POSITION_DENY, p.casefold())), None)
    if pos:
        return "Head of state or government (P39)", pos
    allowed = [o for o in occupations if any(re.search(p, o.casefold()) for p, _ in OCCUPATION_RULES)]
    if not allowed:
        return ("No occupation in science, arts, literature, music, philosophy, sport, exploration, "
                "film, business or history (P106)"), ", ".join(occupations[:3]) or "none"
    weak = [o for o in occupations if re.search(OCCUPATION_WEAK_DENY, o.casefold())]
    if len(weak) >= len(allowed):
        return "Mainly a political, military or religious figure (P106)", ", ".join(weak[:3])
    return None


# --------------------------------------------------------------------------
# One category: stage 1 index -> Python filters -> stage 2 flat VALUES -> checks
# --------------------------------------------------------------------------
def build_category(store: RawStore, cid: str, iso_to_name: dict[str, str]) -> dict:
    spec = CATEGORIES[cid]
    marker, noun, prop = spec["marker"], spec["noun"], spec["yearProp"]
    print(f"Fetching the {noun} index (QID, sitelinks, label) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, f"qlever-{marker}-index", f"qlever-{marker}-index.json",
                                f"QLever Wikidata SPARQL: {noun} index (QID, sitelinks, label)",
                                index_query(spec))
    items = collect_index(rows)
    rivals = rival_names(list(items.values()), spec["minSitelinks"], RIVAL_RATIO)
    ranked = sorted(items.values(), key=lambda x: (-x["sitelinks"], x["label"]))
    exclusions: dict[str, list[str]] = {}

    # Stage 1 decisions in Python (no query); stage 2 only for the top <= 200 left.
    candidates = []
    for it in ranked:
        problem = stage1_problem(cid, it["label"])
        if problem:
            add_exclusion(exclusions, problem, it["label"])
            continue
        if it["qid"] in rivals:
            add_exclusion(exclusions, f"Same name as another {noun} with ≥ {RIVAL_RATIO:.0%} of its "
                          f"sitelinks (ambiguous; both excluded)", f"{it['label']} {it['qid']}")
            continue
        candidates.append(it)
        if len(candidates) == DETAIL_LIMIT:
            break
    print(f"Fetching {prop} for the top {len(candidates)} {noun} candidates...", flush=True)
    stage2 = Stage2(store, marker, noun)
    years = collect_years(stage2.run(prop.lower(), lambda v: year_query(marker, prop, v),
                                     [c["qid"] for c in candidates]))
    lo, hi = spec["range"]
    dated = []
    for c in candidates:
        year, problem = choose_year(years.get(c["qid"], {}), spec["conflict"])
        if problem == "none":
            add_exclusion(exclusions, f"No exact year ({prop}, time precision ≥ 9)", c["label"])
        elif problem:
            add_exclusion(exclusions, f"{prop} values differ by more than {spec['conflict']} "
                          f"year{'s' if spec['conflict'] > 1 else ''}", f"{c['label']} {problem}")
        elif not lo <= year <= hi:
            add_exclusion(exclusions, f"Year outside {lo}–{hi}", f"{c['label']} {year}")
        else:
            dated.append({**c, "value": year})

    # The other properties only for the dated candidates, again one flat query each.
    qids = [c["qid"] for c in dated]
    ended = set()
    if spec["dissolved"]:
        ended = {qid_of(bval(r, "item")) for r in stage2.run("p576", lambda v: exists_query(marker, "P576", v),
                                                              qids)}
    labels = {lp: collect_labels(stage2.run(lp.lower(), lambda v, lp=lp: label_query(marker, lp, v), qids))
              for lp in spec["labelProps"]}
    cp = spec["countryProp"]
    countries = collect_labels(stage2.run(cp.lower(), lambda v: country_query(marker, cp.lower(),
                                                                              f"wdt:{cp}", v), qids))
    births = {}
    if spec.get("birthCountry"):
        births = collect_labels(stage2.run("p19-p17", lambda v: country_query(marker, "p19-p17",
                                                                              "wdt:P19/wdt:P17", v), qids))
    counter: dict = {}
    chosen = []
    for c in dated:
        qid, label = c["qid"], c["label"]
        if qid in ended:
            add_exclusion(exclusions, "Dissolved or closed (P576)", label)
            continue
        hit = first_rule_match(label_list(labels["P31"], qid), CLASS_DENY[cid])
        if hit:
            add_exclusion(exclusions, hit[0], f"{label}: {hit[1]}")
            continue
        place = place_of(country_names(countries, qid, iso_to_name, counter))
        if cid == "famous-people-born":
            occupations = label_list(labels["P106"], qid)
            problem = person_problem(occupations, label_list(labels["P39"], qid))
            if problem:
                add_exclusion(exclusions, problem[0], f"{label}: {problem[1]}")
                continue
            place = person_place(country_names(countries, qid, iso_to_name, counter),
                                 country_names(births, qid, iso_to_name, counter))
            sub = " · ".join(x for x in (occupation_of(occupations), place) if x)
        elif cid == "companies-founded":
            sub = " · ".join(x for x in (sector_of(label_list(labels["P452"], qid)), place) if x)
            if not sub:
                add_exclusion(exclusions, "No sector (P452) or country (P17)", label)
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
        "display": fmt_year(c["value"]),
        "sourceRef": f"Wikidata {c['qid']} {prop}",
    } for c in chosen]
    return {"items": items_out, "exclusions": exclusions,
            "stats": {"rows": len(rows), "titles": len(items), "detailed": len(candidates),
                      "dated": len(dated), "queries": stage2.queries, "asked": stage2.asked,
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
        "unit": "year",
        "normalSort": "asc",
        "directions": dict(DIRECTIONS),
        "drawRules": dict(DRAW_RULES),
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


def validate_category(cat: dict) -> list[str]:
    errors: list[str] = []
    cid = cat.get("id")
    _walk_empty(cat, cid or "category", errors)
    if cid not in CATEGORIES:
        return errors + [f"unknown category id: {cid}"]
    spec = CATEGORIES[cid]
    if cat.get("normalSort") != "asc":
        errors.append("normalSort must be 'asc'")
    if cat.get("drawRules") != DRAW_RULES:
        errors.append("drawRules do not match the category specification")
    if cat.get("directions") != DIRECTIONS:
        errors.append("directions do not match the category specification")
    items = cat.get("items") or []
    lo, hi = spec["count"]
    if not lo <= len(items) <= hi:
        errors.append(f"item count {len(items)} is outside {lo}-{hi}")
    if cat.get("itemCount") != len(items):
        errors.append("itemCount does not match items")
    ylo, yhi = spec["range"]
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
        if item.get("display") != fmt_year(value):
            errors.append(f"items[{i}].display does not match the value")
        if not ylo <= value <= yhi:
            errors.append(f"items[{i}].value outside {ylo}..{yhi}: {value}")
        if PAREN_RE.search(label):
            errors.append(f"items[{i}].label contains parentheses: {label}")
        if YEAR_IN_NAME_RE.search(label):
            errors.append(f"items[{i}].label contains a year: {label}")
        if re.search(r"\d", sub) or PAREN_RE.search(sub):
            errors.append(f"items[{i}].sub contains digits or parentheses: {sub}")
        if item.get("sourceRef") != f"Wikidata {item.get('id')} {spec['yearProp']}":
            errors.append(f"items[{i}].sourceRef does not match the id and property")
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


def check_key(name: str) -> str:
    """'Apple Inc.' -> 'apple', 'Club Atlético Boca Juniors' -> 'boca juniors' (report checks only)."""
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().casefold()
    words = re.findall(r"[a-z0-9]+", text)
    return " ".join(w for w in words if w not in CHECK_STOPWORDS)


def find_label(items: list[dict], name: str) -> dict | None:
    key = check_key(name)
    return next((it for it in items if check_key(it["label"]) == key), None)


def exclusion_of(exclusions: dict, name: str) -> str | None:
    """The verification reason of a missing key item, if it was seen and excluded."""
    key = check_key(name)
    for reason, entries in sorted(exclusions.items()):
        for entry in entries:
            head = re.split(r":| Q\d+\b| \d{4}\b", entry, maxsplit=1)[0]
            if check_key(head) == key:
                return f"{reason} — {entry}"
    return None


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
    for name, found, why in info["checks"]:
        if found:
            lines.append(f"| {md(name)} | PASS | {md(found['label'])} — {md(found['sub'])} — "
                         f"{md(found['display'])} |")
        else:
            lines.append(f"| {md(name)} | FAIL | not in pool" + (f": {md(why)}" if why else
                         " (not in the stage-1 index or below the cut)") + " |")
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
    lines = ["# SixUp — Group 4A (World: Companies, Universities, Football Clubs, People) "
             "Verification Report", "",
             f"- Status: **{status}**", f"- Generated (UTC): {generated_at}",
             f"- Generator: {GENERATOR}",
             "- Pool rule: no item is removed for small gaps or equal values; "
             "the game engine applies `drawRules` when drawing cards.",
             "- Years: only Wikidata time precision ≥ 9 (exact year).",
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
    "companies-founded": (
        "Founding year — Wikidata P571 (inception, exact year, all values within 2 years) via QLever; "
        "sector P452 and country P17 (REST Countries short names). Businesses, companies, public "
        "companies and enterprises (P31 Q4830453 / Q783794 / Q891723 / Q6881511) with ≥ {min} "
        "sitelinks, founded {lo}–{hi}; dissolved companies (P576), government bodies, universities, "
        "sports clubs, political parties, newspapers and other media outlets, names with a year or "
        "parentheses and same-named rivals excluded. Retrieved {day}."),
    "universities-founded": (
        "Founding year — Wikidata P571 (inception, exact year, all values within 2 years) via QLever; "
        "country P17 (REST Countries short names). Universities (P31 Q3918 / Q875538 / Q902104) with "
        "≥ {min} sitelinks, founded {lo}–{hi}; closed universities (P576), faculties, departments, "
        "institutes and university systems, names with a year or parentheses and same-named rivals "
        "excluded. Retrieved {day}."),
    "football-clubs-founded": (
        "Founding year — Wikidata P571 (inception, exact year, all values within 2 years) via QLever; "
        "country P17 (REST Countries short names). Association football clubs (P31 Q476028) with "
        "≥ {min} sitelinks, founded {lo}–{hi}; national teams, women's, youth and reserve teams, "
        "dissolved clubs (P576), names with a four-digit year or parentheses and same-named rivals "
        "excluded. Retrieved {day}."),
    "famous-people-born": (
        "Birth year — Wikidata P569 (date of birth, exact year, all values within 1 year) via QLever; "
        "occupation P106 and country of citizenship P27 (else country of the place of birth P19/P17; "
        "REST Countries short names). Humans (P31 Q5) with ≥ {min} sitelinks, born {lo}–{hi}, "
        "whose occupations are in science, arts, literature, music, philosophy, sport, exploration, "
        "film, business or history; heads of state or government (P39), monarchs, dictators, "
        "revolutionaries, religious figures, mainly political or military figures, fictional or "
        "legendary figures and same-named rivals excluded. Retrieved {day}."),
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
        checks = []
        for name in REPORT_CHECKS[cid]:
            found = find_label(cat["items"], name)
            why = None if found else exclusion_of(result["exclusions"], name)
            if not found:
                warnings.append(f"{cid} check: '{name}' is not in the pool"
                                + (f" ({why})" if why else ""))
            checks.append((name, found, why))
        absent = []
        for name in REPORT_ABSENT_CHECKS[cid]:
            found = find_label(cat["items"], name)
            if found:
                warnings.append(f"{cid} check: '{name}' must not be in the pool")
            absent.append((name, found))
        st = result["stats"]
        asked = ", ".join(f"{k.upper()} {v}" for k, v in st["asked"].items())
        info = {"checks": checks, "absent": absent, "exclusions": result["exclusions"],
                "notes": [f"Stage 1 index rows: {st['rows']}; distinct items: {st['titles']}; stage 2 "
                          f"asked for the top {st['detailed']} only; exact year in range: {st['dated']}; "
                          f"lowest kept sitelinks: {st['minSitelinks']}",
                          f"Stage 2: {st['queries']} flat VALUES query(ies), no UNION "
                          f"(QIDs asked per property: {asked}); {st['unmapped']} country entries "
                          f"without an ISO match kept the Wikidata label"]}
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
