#!/usr/bin/env python3
"""SixUp - Phase 3, Group 5B (finance), part 1: verified data pool builder.

Builds one category in data/categories/:

  companies-revenue.json  Global Companies: Annual Revenue
                          (SEC EDGAR XBRL Frames, US dollars; brand names from Wikidata P5531)

Rules (docs/data-pipeline-standards.md):
  * Python standard library only. Hosts: data.sec.gov (official SEC EDGAR XBRL API),
    qlever.dev (Wikidata SPARQL) and gitlab.com (REST Countries source file).
    en.wikipedia.org, www.wikidata.org and query.wikidata.org are never contacted.
  * Every request: 25 s limit, at most 2 retries. HTTP 429 asking for <= 35 s is waited
    out (N + 2 s, inside the retry budget); a longer requested wait fails fast.
  * SEC fair access: every data.sec.gov request sends the plain declared
    "User-Agent: SixUpProject contact@nexxus61.github.io" (it replaces urllib's default
    "Python-urllib/x.y" header completely) and "Accept-Encoding: gzip, deflate"; gzip or
    deflate answers are unpacked with the standard library. SEC requests are at least
    0.15 s apart (<= 10 per second). The User-Agent actually sent is written to the report
    and to every non-retryable HTTP error message (e.g. 403).
  * Revenue: SEC XBRL frames CY2025 and CY2024 for us-gaap:Revenues,
    RevenueFromContractWithCustomerIncludingAssessedTax, ...ExcludingAssessedTax and
    ifrs-full:Revenue (USD). A frame that answers HTTP 404 is logged and skipped; no frame
    at all is a DataError. Per CIK (10-digit, zero-padded): CY2025 if present, else
    CY2024; inside a year the tag order above, values > 0 only; when Revenues is less
    than half of the contract revenue, the larger (contract) value is used and listed.
  * Brands: QLever, stage 1 = one flat query (P5531 CIK + sitelinks >= 35 + @en/@mul
    label; no dates, no UNION); companies need >= $5B revenue; one QID per CIK (most
    sitelinks); stage 2 for the top <= 180 only, one flat VALUES query per property
    (P576, P31, P452, P17).
  * Country names: REST Countries short common names (USA, UK, ...), present-day first.
  * The pool keeps small gaps and equal values; `drawRules` tell the game engine.
  * Fail-fast: if any fetch or validation fails, no category file is written.

Usage:
  python scripts/fetch_group5b_finance.py [--root PATH]
"""

from __future__ import annotations

import argparse
import datetime as dt
import gzip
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
import zlib
from pathlib import Path

SCRIPT_VERSION = "1.0.1"
GROUP = "group5b"
GENERATOR = f"scripts/fetch_group5b_finance.py v{SCRIPT_VERSION}"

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

ALLOWED_HOSTS = frozenset({"data.sec.gov", "qlever.dev", "gitlab.com"})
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
# SEC EDGAR (fair access)
# --------------------------------------------------------------------------
SEC_HOST = "data.sec.gov"
SEC_USER_AGENT = "SixUpProject contact@nexxus61.github.io"   # SEC fair access: "Name email"
SEC_ACCEPT_ENCODING = "gzip, deflate"
SEC_SENT_USER_AGENTS: list[str] = []    # User-Agent values actually sent to data.sec.gov
SEC_MIN_INTERVAL_S = 0.15                # <= 10 requests per second
SEC_FRAME_URL = "https://data.sec.gov/api/xbrl/frames/{taxonomy}/{tag}/USD/{period}.json"
SEC_PERIODS = ("CY2025", "CY2024")       # newest first
SEC_CONCEPTS = (                         # priority order inside one year
    ("us-gaap", "Revenues"),
    ("us-gaap", "RevenueFromContractWithCustomerIncludingAssessedTax"),
    ("us-gaap", "RevenueFromContractWithCustomerExcludingAssessedTax"),
    ("ifrs-full", "Revenue"),
)
CONTRACT_TAGS = ("RevenueFromContractWithCustomerIncludingAssessedTax",
                 "RevenueFromContractWithCustomerExcludingAssessedTax")
TAG_GAP_RATIO = 2.0                      # contract revenue > 2 x Revenues -> the larger is used

# --------------------------------------------------------------------------
# Category settings
# --------------------------------------------------------------------------
VALUES_BATCH = 120                       # QIDs per stage-2 VALUES query
RIVAL_RATIO = 0.4
PAREN_RE = re.compile(r"[()\[\]]")
YEAR_IN_NAME_RE = re.compile(r"\b(1\d{3}|20\d{2})\b")
COUNTRY_SHORT_OVERRIDES = {"USA": "USA", "GBR": "UK"}
SHORT_COUNTRY_ORDER = ("USA", "UK")

CATEGORIES = {
    "companies-revenue": {
        "marker": "companies", "noun": "company",
        "title": "Global Companies: Annual Revenue",
        "prompt": "Sort these companies by their annual revenue (US dollars).",
        "minSitelinks": 35, "minRevenue": 5_000_000_000, "detailLimit": 180,
        "count": (100, 130), "target": 120, "range": (5_000_000_000, 10 ** 13),
        "unit": "US dollars", "drawRules": {"allowEqual": False, "minGapPct": 10},
        "directions": {"asc": "Lowest → Highest", "desc": "Highest → Lowest"},
    },
}
CATEGORY_IDS = tuple(CATEGORIES)

CLASS_DENY = {
    "companies-revenue": (
        ("Sports club or team (P31)",
         r"sports? club|sports team|football club|association football|basketball team|baseball team|"
         r"ice hockey team|multi-sport"),
        ("Government body or public agency (P31)",
         r"government|ministry|\bagency\b|public body|state organ|regulator|central bank|public administration"),
        ("Non-profit, university or religious organisation (P31)",
         r"non-?profit|non-governmental|charit|\bfoundation\b|universit|college|religious|church|museum|"
         r"hospital|trade union|political party"),
        ("Defunct or former company (P31)", r"defunct|former\b|dissolved|bankrupt"),
    ),
}

# Sector from P452 (Group 4A table: Tech first, then Conglomerate, Consumer goods, Industrial ...).
SECTOR_RULES = (
    (r"software|internet|information technology|computer|computing|semiconductor|electronics|"
     r"technology|e-commerce|online|social media|search engine|cloud", "Tech"),     # Microsoft
    (r"conglomerate", "Conglomerate"),
    (r"consumer goods|fast-moving consumer|household (goods|products)", "Consumer goods"),
    (r"\bindustrial\b|heavy industry|machinery|electrical equipment|automation", "Industrial"),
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
    (r"telecommunication|mobile network|telecom", "Telecom"),
    (r"pharmaceutic|biotech|health ?care|medical", "Pharma"),
    (r"cosmetic|personal care", "Cosmetics"),
    (r"media|publishing|entertainment|\bfilm|television|broadcasting|music industry", "Media"),
    (r"chemical", "Chemicals"),
    (r"steel|metal|mining", "Mining & metals"),
    (r"logistics|shipping|courier|transport|railway", "Logistics"),
    (r"hotel|hospitality|tourism", "Hospitality"),
    (r"construction|engineering", "Construction"),
)

COUNTRY_PART_ISO = {"england": "GBR", "scotland": "GBR", "wales": "GBR", "northern ireland": "GBR"}
HISTORICAL_COUNTRY_ISO = {
    "soviet union": "RUS", "russian empire": "RUS", "west germany": "DEU", "east germany": "DEU",
    "german empire": "DEU", "weimar republic": "DEU", "nazi germany": "DEU", "czechoslovakia": "CZE",
    "kingdom of denmark": "DNK", "kingdom of the netherlands": "NLD", "kingdom of italy": "ITA",
    "kingdom of great britain": "GBR", "united kingdom of great britain and ireland": "GBR",
}

# (name, QID or None, level). "key": warning if missing; "info": traced only (IFRS filers or
# companies whose XBRL tags may differ).
REPORT_CHECKS = {
    "companies-revenue": (("Apple", "Q312", "key"), ("Microsoft", "Q2283", "key"), ("Amazon", "Q3884", "key"),
                          ("Alphabet", "Q20800404", "key"), ("Walmart", "Q483551", "key"),
                          ("Nvidia", "Q182477", "key"), ("Meta", "Q380", "key"), ("Tesla", "Q478214", "key"),
                          ("Netflix", "Q907311", "key"), ("Nike", "Q483915", "key"),
                          ("Coca-Cola", "Q3295867", "key"), ("McDonald's", "Q38076", "key"),
                          ("ExxonMobil", "Q156238", "key"),
                          ("Shell", "Q154950", "info"), ("Toyota", "Q53268", "info"), ("Sony", "Q41187", "info")),
}
REPORT_ABSENT_CHECKS = {
    "companies-revenue": ("Lehman Brothers", "Enron", "Twitter"),
}
CHECK_STOPWORDS = frozenset({"the", "inc", "company", "corporation", "corp", "co", "ltd", "group", "plc",
                             "platforms", "holdings", "se", "ag", "sa"})


class FetchError(RuntimeError):
    """A source could not be fetched or returned unusable data."""


class NotFoundError(FetchError):
    """HTTP 404 (an SEC frame that does not exist): logged and skipped by the caller."""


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
_OPENER.addheaders = []                  # no default "Python-urllib/x.y" User-Agent at all


def build_request(url: str, accept: str) -> urllib.request.Request:
    """One GET request with an explicit User-Agent (SEC: the declared fair-access value).

    The User-Agent is set as a normal header and as an unredirected header, so neither a
    redirect nor urllib's default `Python-urllib/x.y` can replace it.
    """
    sec = urllib.parse.urlsplit(url).hostname == SEC_HOST
    agent = SEC_USER_AGENT if sec else USER_AGENT
    request = urllib.request.Request(url, headers={
        "User-Agent": agent, "Accept": accept,
        "Accept-Encoding": SEC_ACCEPT_ENCODING if sec else "identity"})
    request.add_unredirected_header("User-Agent", agent)
    return request


def sent_user_agent(request: urllib.request.Request) -> str:
    return request.get_header("User-agent") or request.unredirected_hdrs.get("User-agent", "") or "(none)"


def decode_body(body: bytes, encoding: str | None) -> bytes:
    """Unpack a gzip / deflate answer (standard library); anything else is returned as is."""
    encoding = (encoding or "").strip().lower()
    if encoding in ("gzip", "x-gzip") or (not encoding and body[:2] == b"\x1f\x8b"):
        return gzip.decompress(body)
    if encoding == "deflate":
        try:
            return zlib.decompress(body)
        except zlib.error:
            return zlib.decompress(body, -zlib.MAX_WBITS)    # raw deflate stream
    return body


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
            request = build_request(url, accept)
            agent = sent_user_agent(request)
            if urllib.parse.urlsplit(url).hostname == SEC_HOST and agent not in SEC_SENT_USER_AGENTS:
                SEC_SENT_USER_AGENTS.append(agent)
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
                headers = getattr(response, "headers", None)
                encoding = headers.get("Content-Encoding") if headers is not None else None
                try:
                    body = decode_body(b"".join(chunks), encoding)
                except (OSError, EOFError, zlib.error) as exc:
                    raise FetchError(f"{name}: could not unpack {encoding or 'gzip'} answer: {exc}") from exc
                print(f"  [ok] {name} (HTTP {status}, {time.monotonic() - started:.1f} s)", flush=True)
                return status, body
        except urllib.error.HTTPError as exc:
            try:
                body = exc.read(300).decode("utf-8", "replace").strip()
            except Exception:  # pragma: no cover - best effort only
                body = ""
            last_error = f"HTTP {exc.code}" + (f"; first 300 chars: {body!r}" if body else "")
            history.append(f"attempt {attempt + 1}: HTTP {exc.code}"
                           + (f" ({body[:80]!r})" if body else ""))
            if exc.code == 404:
                raise NotFoundError(f"{name}: {last_error} [{summary()}]") from exc
            if exc.code not in RETRYABLE_HTTP_CODES:
                raise FetchError(f"{name}: {last_error} [{summary()}]; User-Agent sent: "
                                 f"{agent!r}") from exc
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


def exists_query(marker: str, prop: str, values: str) -> str:
    return f"""# group5b:{marker}-{prop.lower()}
SELECT ?item ?end WHERE {{
  {values}
  ?item wdt:{prop} ?end .
}}"""


def label_query(marker: str, prop: str, values: str) -> str:
    return f"""# group5b:{marker}-{prop.lower()}
SELECT ?item ?val ?valLabel WHERE {{
  {values}
  ?item wdt:{prop} ?val .
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
}}"""


def country_query(marker: str, tag: str, path: str, values: str) -> str:
    return f"""# group5b:{marker}-{tag}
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


# --------------------------------------------------------------------------
# SEC EDGAR XBRL Frames
# --------------------------------------------------------------------------
_SEC_LAST_REQUEST = [0.0]


def sec_fetch(url: str, label: str) -> tuple[int, bytes]:
    """Fair access: at least SEC_MIN_INTERVAL_S between SEC requests (User-Agent and
    Accept-Encoding for data.sec.gov are set in build_request, used by http_fetch)."""
    wait = SEC_MIN_INTERVAL_S - (time.monotonic() - _SEC_LAST_REQUEST[0])
    if _SEC_LAST_REQUEST[0] and wait > 0:
        time.sleep(wait)
    try:
        return http_fetch(url, label=label)
    finally:
        _SEC_LAST_REQUEST[0] = time.monotonic()


def cik10(value) -> str | None:
    """320193, "320193" and "0000320193" -> "0000320193"."""
    digits = re.sub(r"\D", "", str(value if value is not None else ""))
    return str(int(digits)).zfill(10) if digits else None


def fetch_sec_frames(store: RawStore) -> tuple[dict, list[str]]:
    """{period: {cik10: {tag: {val, entity, end, taxonomy}}}} and one log line per frame."""
    frames: dict[str, dict[str, dict]] = {p: {} for p in SEC_PERIODS}
    log, fetched = [], 0
    for period in SEC_PERIODS:
        for taxonomy, tag in SEC_CONCEPTS:
            url = SEC_FRAME_URL.format(taxonomy=taxonomy, tag=tag, period=period)
            name = f"SEC EDGAR XBRL frame {taxonomy}:{tag} USD {period}"
            print(f"Fetching {name}...", flush=True)
            try:
                status, data = sec_fetch(url, name)
            except NotFoundError:
                log.append(f"{taxonomy}:{tag} {period}: HTTP 404 — skipped")
                continue
            try:
                parsed = json.loads(data.decode("utf-8"))
            except ValueError:
                raise FetchError(f"{name}: response is not JSON — {describe_response(status, data)}")
            rows = parsed.get("data") if isinstance(parsed, dict) else None
            if not isinstance(rows, list):
                raise FetchError(f"{name}: no data list — {describe_response(status, data)}")
            store.save(f"sec-{period}-{taxonomy}-{tag}", f"sec-{period}-{taxonomy}-{tag}.json", url, data, name)
            fetched += 1
            kept = 0
            for r in rows:
                if not isinstance(r, dict):
                    continue
                cik, val = cik10(r.get("cik")), r.get("val")
                if not cik or isinstance(val, bool) or not isinstance(val, (int, float)) or val <= 0:
                    continue
                rec = frames[period].setdefault(cik, {})
                if tag not in rec or val > rec[tag]["val"]:
                    rec[tag] = {"val": float(val), "entity": str(r.get("entityName") or ""),
                                "end": str(r.get("end") or ""), "taxonomy": taxonomy}
                    kept += 1
            log.append(f"{taxonomy}:{tag} {period}: {len(rows)} rows, {kept} positive USD values")
    if not fetched or not any(frames.values()):
        raise DataError("SEC EDGAR XBRL frames: no frame returned data (" + "; ".join(log) + ")")
    return frames, log


def choose_revenue(frames: dict, cik: str) -> dict | None:
    """Newest year first; inside the year the SEC_CONCEPTS order. If Revenues is less than
    half of the contract revenue, the larger contract value is used (gap=True)."""
    for period in SEC_PERIODS:
        tags = frames.get(period, {}).get(cik)
        if not tags:
            continue
        taxonomy, tag = next((t, g) for t, g in SEC_CONCEPTS if g in tags)
        chosen = {"period": period, "taxonomy": taxonomy, "tag": tag, **tags[tag], "gap": None}
        contract = [(tags[g]["val"], g) for g in CONTRACT_TAGS if g in tags]
        if tag == "Revenues" and contract:
            big, big_tag = max(contract)
            if big > TAG_GAP_RATIO * tags["Revenues"]["val"]:
                chosen.update({"taxonomy": "us-gaap", "tag": big_tag, **tags[big_tag],
                               "gap": f"Revenues {fmt_usd_short(int(round(tags['Revenues']['val'])))} vs "
                                      f"{big_tag} {fmt_usd_short(int(round(big)))}"})
        return chosen
    return None


# --------------------------------------------------------------------------
# QLever: stage 1 (P5531 index) and stage 2
# --------------------------------------------------------------------------
def cik_index_query(spec: dict) -> str:
    return f"""# group5b:{spec['marker']}-index
SELECT ?item ?cik ?sl ?label WHERE {{
  ?item wdt:P5531 ?cik .
  ?item {SITELINKS_TOKEN} ?sl .
  FILTER(?sl >= {spec['minSitelinks']})
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
}}"""


def company_trace_query(marker: str, values: str) -> str:
    """Missing key items only: label, sitelinks and CIK (a handful of QIDs)."""
    return f"""# group5b:{marker}-trace
SELECT ?item ?label ?sl ?cik WHERE {{
  {values}
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
  OPTIONAL {{ ?item wikibase:sitelinks ?sl }}
  OPTIONAL {{ ?item wdt:P5531 ?cik }}
}}"""


def sector_of(industries: list[str]) -> str:
    for pattern, short in SECTOR_RULES:
        if any(re.search(pattern, text.casefold()) for text in industries):
            return short
    return ""


def build_companies(store: RawStore, cid: str, iso_to_name: dict[str, str]) -> dict:
    spec = CATEGORIES[cid]
    marker, noun = spec["marker"], spec["noun"]
    frames, frame_log = fetch_sec_frames(store)
    print("Fetching the Wikidata P5531 (SEC CIK) index from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, f"qlever-{marker}-index", f"qlever-{marker}-index.json",
                                f"QLever Wikidata SPARQL: {noun} index (P5531 CIK, sitelinks, label)",
                                cik_index_query(spec))
    items = collect_index(rows)
    ciks_of: dict[str, set] = {}
    for row in rows:
        qid, cik = qid_of(bval(row, "item")), cik10(bval(row, "cik"))
        if qid in items and cik:
            ciks_of.setdefault(qid, set()).add(cik)
            items[qid].setdefault("ciks", set()).add(cik)
    exclusions: dict[str, list[str]] = {}
    # One QID per CIK: the one with most sitelinks.
    owner: dict[str, str] = {}
    for qid, cset in ciks_of.items():
        for cik in cset:
            other = owner.get(cik)
            if other is None or (items[qid]["sitelinks"], items[qid]["label"]) > \
                    (items[other]["sitelinks"], items[other]["label"]):
                owner[cik] = qid
    revenue: dict[str, dict] = {}
    for cik, qid in owner.items():
        rec = choose_revenue(frames, cik)
        if rec and (qid not in revenue or rec["val"] > revenue[qid]["val"]):
            revenue[qid] = {**rec, "cik": cik}
    for qid, cset in sorted(ciks_of.items(), key=lambda x: -items[x[0]]["sitelinks"]):
        if qid not in revenue:
            add_exclusion(exclusions, "No SEC revenue for CY2025 or CY2024 (P5531 CIK not in the frames, or "
                          "the CIK belongs to a better-known item)", f"{items[qid]['label']} {qid}")
    matched_ciks = set(owner)
    unmatched_big = sorted((cik for period in SEC_PERIODS for cik in frames[period]
                            if cik not in matched_ciks and (choose_revenue(frames, cik) or {}).get("val", 0)
                            >= spec["minRevenue"]))
    unmatched_big = sorted(set(unmatched_big))
    rivals = rival_names([items[q] for q in revenue], spec["minSitelinks"], RIVAL_RATIO)
    ranked = sorted((items[q] for q in revenue), key=lambda x: (-x["sitelinks"], x["label"]))
    candidates = []
    for it in ranked:
        rec = revenue[it["qid"]]
        if rec["val"] < spec["minRevenue"]:
            add_exclusion(exclusions, f"Revenue under {fmt_usd_short(spec['minRevenue'])}",
                          f"{it['label']} {fmt_usd_short(int(round(rec['val'])))}")
            continue
        if PAREN_RE.search(it["label"]):
            add_exclusion(exclusions, "Name with parentheses", it["label"])
            continue
        if it["qid"] in rivals:
            add_exclusion(exclusions, f"Same name as another {noun} with ≥ {RIVAL_RATIO:.0%} of its sitelinks "
                          f"(ambiguous; both excluded)", f"{it['label']} {it['qid']}")
            continue
        candidates.append(it)
        if len(candidates) == spec["detailLimit"]:
            break
    qids = [c["qid"] for c in candidates]
    print(f"Fetching P576 / P31 / P452 / P17 for the top {len(qids)} companies...", flush=True)
    stage2 = Stage2(store, marker, noun)
    ended = {qid_of(bval(r, "item")) for r in stage2.run("p576", lambda v: exists_query(marker, "P576", v), qids)}
    p31 = collect_labels(stage2.run("p31", lambda v: label_query(marker, "P31", v), qids))
    p452 = collect_labels(stage2.run("p452", lambda v: label_query(marker, "P452", v), qids))
    p17 = collect_labels(stage2.run("p17", lambda v: country_query(marker, "p17", "wdt:P17", v), qids))
    counter: dict = {}
    chosen, gaps = [], []
    for c in candidates:
        qid, label, rec = c["qid"], c["label"], revenue[c["qid"]]
        if qid in ended:
            add_exclusion(exclusions, "Dissolved, closed or acquired (P576)", label)
            continue
        hit = class_problem(label_list(p31, qid), CLASS_DENY[cid])
        if hit:
            add_exclusion(exclusions, hit[0], f"{label}: {hit[1]}")
            continue
        place = place_of(country_names(p17, qid, iso_to_name, counter))
        sub = " · ".join(x for x in (sector_of(label_list(p452, qid)), place) if x)
        if not sub:
            add_exclusion(exclusions, "No sector (P452) or country (P17)", label)
            continue
        if rec["gap"]:
            gaps.append(f"{label}: {rec['gap']} (larger used)")
        chosen.append({**c, "sub": sub, "value": int(round(rec["val"])), "rec": rec})
        if len(chosen) == spec["target"]:
            break
    items_out = [{
        "id": c["qid"],
        "label": c["label"],
        "sub": c["sub"],
        "value": c["value"],
        "display": fmt_usd_short(c["value"]),
        "sourceRef": f"SEC EDGAR {c['rec']['period']} {c['rec']['taxonomy']}:{c['rec']['tag']} CIK "
                     f"{c['rec']['cik']}; Wikidata {c['qid']}",
    } for c in chosen]
    by_year, by_tag = {}, {}
    for c in chosen:
        by_year[c["rec"]["period"]] = by_year.get(c["rec"]["period"], 0) + 1
        key = f"{c['rec']['taxonomy']}:{c['rec']['tag']}"
        by_tag[key] = by_tag.get(key, 0) + 1
    asked = ", ".join(f"{k.upper()} {v}" for k, v in stage2.asked.items())
    notes = [
        "SEC frames: " + "; ".join(frame_log),
        "SEC CIKs with a positive revenue: " + ", ".join(f"{p} {len(frames[p])}" for p in SEC_PERIODS),
        f"Pool by SEC year: " + ", ".join(f"{p} {by_year.get(p, 0)}" for p in SEC_PERIODS)
        + "; by tag: " + ", ".join(f"{k} {v}" for k, v in sorted(by_tag.items(), key=lambda x: -x[1])),
        f"Wikidata P5531 index: {len(rows)} rows, {len(items)} items, {len(owner)} CIKs; companies with SEC "
        f"revenue: {len(revenue)}; stage 2 asked for the top {len(candidates)} only (limit {spec['detailLimit']}); "
        f"QIDs asked per property: {asked}",
        f"SEC CIKs with ≥ {fmt_usd_short(spec['minRevenue'])} revenue but no Wikidata P5531 match with ≥ "
        f"{spec['minSitelinks']} sitelinks (anonymous / little-known filers, not used): {len(unmatched_big)}",
        "Revenues tag less than half of contract revenue: "
        + (f"{len(gaps)} — " + "; ".join(gaps[:15]) if gaps else "none in the pool"),
    ]
    if counter.get("unmapped"):
        notes.append(f"{counter['unmapped']} country entries without an ISO match kept the Wikidata label")
    return {"items": items_out, "exclusions": exclusions, "notes": notes, "revenue": revenue, "index": items,
            "rank": {it["qid"]: n for n, it in enumerate(ranked, 1)}, "candidates": set(qids),
            "chosenRec": {c["qid"]: c["rec"] for c in chosen}}


def trace_companies(store: RawStore, cid: str, result: dict, missing: list[tuple[str, str | None]]) -> list[dict]:
    """QID, CIK / SEC value and the reason for key items that are not in the pool."""
    spec = CATEGORIES[cid]
    out, ask = [], []
    for name, qid in missing:
        rec = result["index"].get(qid) if qid else None
        if rec is None:
            out.append({"name": name, "qid": qid or "–", "label": "–", "p31": "–",
                        "reason": "not in the P5531 index (no QID configured)" if not qid else ""})
            if qid:
                ask.append(qid)
            continue
        rev = result["revenue"].get(qid)
        sec = (f"CIK {', '.join(sorted(rec.get('ciks', [])))}" +
               (f"; SEC {rev['period']} {rev['tag']} {fmt_usd_short(int(round(rev['val'])))}" if rev else ""))
        reason = exclusion_for_label(result["exclusions"], rec["label"])
        if not reason and rev and qid not in result["candidates"]:
            reason = (f"ranked #{result['rank'].get(qid, '?')} by sitelinks; stage 2 asks only the top "
                      f"{spec['detailLimit']}")
        if not reason and qid in result["candidates"]:
            reason = f"passed every check, but the pool was already full ({spec['target']} items)"
        out.append({"name": name, "qid": qid, "label": rec["label"], "p31": sec,
                    "reason": reason or "no SEC revenue for CY2025 or CY2024"})
    if not ask:
        return out
    try:
        rows, _ = run_sparql(store, f"qlever-{spec['marker']}-trace:1", f"qlever-{spec['marker']}-trace.json",
                             f"QLever Wikidata SPARQL: missing key {spec['noun']} trace ({len(ask)} QIDs)",
                             company_trace_query(spec["marker"], values_clause("item", ask)))
    except (FetchError, DataError) as exc:
        for entry in out:
            if entry["qid"] in ask:
                entry["reason"] = f"not in the P5531 index; trace query failed: {str(exc)[:160]}"
        return out
    found: dict[str, dict] = {}
    for row in rows:
        q = qid_of(bval(row, "item"))
        if not q:
            continue
        rec = found.setdefault(q, {"label": "", "sl": None, "ciks": set()})
        take_label(rec, (bval(row, "label") or "").strip(), bval_lang(row, "label"))
        if to_float(bval(row, "sl")) is not None:
            rec["sl"] = int(to_float(bval(row, "sl")))
        if cik10(bval(row, "cik")):
            rec["ciks"].add(cik10(bval(row, "cik")))
    for entry in out:
        if entry["qid"] not in ask:
            continue
        rec = found.get(entry["qid"])
        if rec is None:
            entry["reason"] = "not in the P5531 index; QID not found on QLever"
            continue
        entry["label"] = rec["label"] or "–"
        entry["p31"] = "CIK " + ", ".join(sorted(rec["ciks"])) if rec["ciks"] else "no CIK"
        if not rec["ciks"]:
            entry["reason"] = "not in the P5531 index: no SEC CIK (P5531) on Wikidata"
        elif rec["sl"] is not None and rec["sl"] < spec["minSitelinks"]:
            entry["reason"] = f"not in the P5531 index: {rec['sl']} sitelinks, below {spec['minSitelinks']}"
        else:
            entry["reason"] = "not in the P5531 index (no @en / @mul label row)"
    return out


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
    lines = ["# SixUp — Group 5B (Finance, part 1: Company Revenue) Verification Report", "",
             f"- Status: **{status}**", f"- Generated (UTC): {generated_at}",
             f"- Generator: {GENERATOR}",
             "- Pool rule: no item is removed for small gaps or equal values; "
             "the game engine applies `drawRules` when drawing cards.",
             f"- SEC EDGAR: XBRL frames {' / '.join(SEC_PERIODS)} (newest first), "
             f"Accept-Encoding '{SEC_ACCEPT_ENCODING}', ≥ {SEC_MIN_INTERVAL_S} s between SEC requests; "
             "year and tag counts per category.",
             "- SEC User-Agent actually sent: " + (", ".join(f"'{a}'" for a in SEC_SENT_USER_AGENTS)
                                                   or f"none (no SEC request was made; configured '{SEC_USER_AGENT}')"),
             f"- QLever: one flat P5531 index; stage 2 for the top candidates only, one flat VALUES query per "
             f"property (≤ {VALUES_BATCH} QIDs, no UNION).",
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
# Category file and validation
# --------------------------------------------------------------------------
def make_category(cid: str, source_note: str, sources: list[dict], items: list[dict],
                  generated_at: str) -> dict:
    spec = CATEGORIES[cid]
    ordered = sorted(items, key=lambda x: (x["value"], x["label"]))
    return {
        "id": cid, "group": GROUP, "title": spec["title"], "prompt": spec["prompt"], "unit": spec["unit"],
        "normalSort": "asc", "directions": dict(spec["directions"]), "drawRules": dict(spec["drawRules"]),
        "sourceNote": source_note, "sources": sources, "generatedAt": generated_at, "generator": GENERATOR,
        "itemCount": len(ordered), "items": ordered,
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
    ref_re = re.compile(r"SEC EDGAR CY20\d\d (us-gaap|ifrs-full):[A-Za-z]+ CIK \d{10}; Wikidata (Q\d+)")
    for i, item in enumerate(items):
        for key in ("id", "label", "sub", "display", "sourceRef"):
            if not isinstance(item.get(key), str) or not item[key].strip():
                errors.append(f"items[{i}].{key}: missing or not text")
        value = item.get("value")
        if isinstance(value, bool) or not isinstance(value, int):
            errors.append(f"items[{i}].value: must be a whole number")
            continue
        label, sub = str(item.get("label", "")), str(item.get("sub", ""))
        if item.get("display") != fmt_usd_short(value):
            errors.append(f"items[{i}].display does not match the value")
        if not vlo <= value <= vhi:
            errors.append(f"items[{i}].value outside {vlo}..{vhi}: {value}")
        if PAREN_RE.search(label):
            errors.append(f"items[{i}].label contains parentheses: {label}")
        if re.search(r"\d", sub) or PAREN_RE.search(sub):
            errors.append(f"items[{i}].sub contains digits or parentheses: {sub}")
        m = ref_re.fullmatch(str(item.get("sourceRef", "")))
        if not m or m.group(2) != item.get("id"):
            errors.append(f"items[{i}].sourceRef does not match the SEC / Wikidata pattern")
        if item.get("id") in ids:
            errors.append(f"items[{i}].id duplicated: {item.get('id')}")
        ids.add(item.get("id"))
        if label.casefold() in labels:
            errors.append(f"items[{i}].label duplicated: {label}")
        labels.add(label.casefold())
    return errors


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
SOURCE_NOTES = {
    "companies-revenue": (
        "Annual revenue in US dollars — SEC EDGAR XBRL Frames API (data.sec.gov), calendar-year frames "
        "CY2025 (else CY2024), tags in this order: us-gaap:Revenues, RevenueFromContractWithCustomer"
        "IncludingAssessedTax, ...ExcludingAssessedTax, ifrs-full:Revenue (when Revenues is less than half "
        "of the contract revenue the larger value is used). Companies matched by SEC CIK (Wikidata P5531, "
        "≥ {min} sitelinks, brand name from Wikidata), ≥ $5B revenue, the {target} best-known by sitelinks; "
        "dissolved companies (P576), sports clubs, government bodies, non-profits, names with parentheses "
        "and same-named rivals excluded; sector P452 and country P17 (REST Countries short names). "
        "Retrieved {day}."),
}


def build_all(store: RawStore, generated_at: str, warnings: list[str]) -> list[tuple[dict, dict]]:
    day = generated_at[:10]
    countries = fetch_rest_countries(store)
    iso_to_name = {iso: c["name"] for iso, c in countries.items()}
    sections = []
    for cid in CATEGORY_IDS:
        spec = CATEGORIES[cid]
        result = build_companies(store, cid, iso_to_name)
        sources = [dict(rec) for key, rec in store.records.items()
                   if key.startswith("sec-") or key.startswith(f"qlever-{spec['marker']}-")] + store.pick("rest")
        note = SOURCE_NOTES[cid].format(min=spec["minSitelinks"], target=spec["target"], day=day)
        cat = make_category(cid, note, sources, result["items"], generated_at)
        found_by = {name: find_label(cat["items"], name, qid, loose=True) for name, qid, _ in REPORT_CHECKS[cid]}
        trace = trace_companies(store, cid, result,
                                [(name, qid) for name, qid, _ in REPORT_CHECKS[cid] if not found_by[name]])
        reasons = {t["name"]: t["reason"] for t in trace}
        checks = []
        for name, _, level in REPORT_CHECKS[cid]:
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
