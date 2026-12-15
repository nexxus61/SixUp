#!/usr/bin/env python3
"""SixUp - Phase 3, Group 1 (geography): verified data pool builder.

Builds four category files in data/categories/ and one verification report in
data/reports/, using only the Python standard library.

Rules this script follows:
  * No data is written from memory. Every value is fetched live at run time.
  * Allowed hosts: gitlab.com (REST Countries source file), qlever.dev
    (Wikidata via QLever) and api.worldbank.org. en.wikipedia.org,
    www.wikidata.org and query.wikidata.org are never contacted. (Wikidata
    IRIs such as http://www.wikidata.org/entity/ appear in SPARQL PREFIX
    lines only as RDF identifiers; they are not network addresses.)
  * Fail fast: every HTTP request has a 25 s limit and at most 2 short retries.
  * Pool vs. game engine: items are NOT removed because of small gaps or equal
    values. Gap/equality rules are written into each file as "drawRules" and
    are applied by the game engine when it draws cards.
  * No empty or null metadata. All texts are plain English.

Usage:
  python scripts/fetch_group1_geo.py [--root PATH]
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

SCRIPT_VERSION = "1.2.1"
GROUP = "group1"

# --------------------------------------------------------------------------
# Network settings (fail-fast)
# --------------------------------------------------------------------------
HTTP_TIMEOUT_S = 25
HTTP_MAX_RETRIES = 2
RETRY_BACKOFF_S = (1.5, 3.0)
RETRYABLE_HTTP_CODES = {408, 425, 429, 500, 502, 503, 504}
USER_AGENT = "SixUp-DataBuilder/1.0 (+https://github.com/nexxus61/sixup)"

ALLOWED_HOSTS = frozenset({"gitlab.com", "qlever.dev", "api.worldbank.org"})
BLOCKED_HOSTS = frozenset({"en.wikipedia.org", "www.wikidata.org", "query.wikidata.org"})

REST_COUNTRIES_URLS = (
    "https://gitlab.com/restcountries/restcountries/-/raw/master/"
    "src/main/resources/countriesV3.1.json",
    "https://gitlab.com/api/v4/projects/restcountries%2Frestcountries/repository/files/"
    "src%2Fmain%2Fresources%2FcountriesV3.1.json/raw?ref=master",
)
QLEVER_URL = "https://qlever.dev/api/wikidata"
WORLD_BANK_URL = "https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL"

# --------------------------------------------------------------------------
# Selection settings
# --------------------------------------------------------------------------
AREA_RANGE, AREA_TARGET = (120, 140), 130
POP_RANGE, POP_TARGET = (120, 140), 130
CAPITAL_RANGE, CAPITAL_TARGET = (110, 130), 120
MOUNTAIN_RANGE, MOUNTAIN_TARGET = (100, 140), 130

MICROSTATE_MAX_AREA_KM2 = 1000.0  # countries smaller than this count as micro-states
MICROSTATE_KEEP = 3               # keep only the best-known micro-states (by sitelinks)

POP_YEAR_LOOKBACK = 6             # years checked below the current year (newest first)

CAPITAL_MAX_DIFF_DEG = 0.3        # REST Countries vs Wikidata P625 tolerance

MOUNTAIN_MIN_ELEVATION_M = 1000
MOUNTAIN_MIN_SITELINKS = 35
MOUNTAIN_CONFLICT_PCT = 1.0       # elevation sources conflict when the spread is
MOUNTAIN_CONFLICT_ABS_M = 25.0    # larger than max(1 % of elevation, 25 m)

# ISO 3166-1 alpha-3 codes that must be present in every country category.
ANCHOR_COUNTRIES = ("CHN", "IND", "USA", "DEU", "GBR", "FRA", "TUR", "CAN")
REPORT_COUNTRY_CHECKS = ("CHN", "DEU", "GBR", "CAN")
REPORT_CAPITAL_CHECKS = REPORT_COUNTRY_CHECKS + ("FRA", "JPN")   # + Paris, Tokyo
CAPITAL_ANCHORS = ANCHOR_COUNTRIES + ("JPN",)

# Capital policy exceptions (ISO alpha-3 -> reason). These are policy decisions,
# not data: the values themselves are still fetched live. Live signals (P1310
# dispute qualifier, capital shared with / located in another country) are
# applied in addition to this list.
CAPITAL_POLICY_EXCLUSIONS = {
    "ISR": "Capital not internationally recognized",
    "NRU": "No official capital",
}
REPORT_MOUNTAIN_CHECKS = ("Fuji", "Matterhorn", "Vesuvius", "Ararat")

DRAW_RULES = {
    "country-area": {"allowEqual": False, "minGapPct": 5},
    "country-population": {"allowEqual": False, "minGapPct": 12},
    "capitals-latitude": {"allowEqual": False, "minGapAbs": 0.8},
    "mountain-peaks": {"allowEqual": False, "minGapAbs": 25},
}

SUBREGION_SHORT = {
    "Northern Africa": "North Africa",
    "Western Africa": "West Africa",
    "Middle Africa": "Central Africa",
    "Eastern Africa": "East Africa",
    "Southern Africa": "Southern Africa",
    "Northern America": "North America",
    "North America": "North America",
    "Central America": "Central America",
    "Caribbean": "Caribbean",
    "South America": "South America",
    "Central Asia": "Central Asia",
    "Eastern Asia": "East Asia",
    "South-Eastern Asia": "Southeast Asia",
    "Southern Asia": "South Asia",
    "Western Asia": "West Asia",
    "Northern Europe": "Northern Europe",
    "Western Europe": "Western Europe",
    "Southern Europe": "Southern Europe",
    "Eastern Europe": "Eastern Europe",
    "Central Europe": "Central Europe",
    "Southeast Europe": "Southeast Europe",
    "Australia and New Zealand": "Oceania",
    "Melanesia": "Oceania",
    "Micronesia": "Oceania",
    "Polynesia": "Oceania",
}

# Wikidata vocabulary (identifiers only)
WD = "http://www.wikidata.org/entity/"
RANK_PREFERRED = "http://wikiba.se/ontology#PreferredRank"
LENGTH_UNITS_TO_M = {
    WD + "Q11573": 1.0,      # metre
    WD + "Q3710": 0.3048,    # foot
    WD + "Q828224": 1000.0,  # kilometre
}
MOUNTAIN_TYPES = (
    "Q8502",    # mountain
    "Q8072",    # volcano
    "Q207326",  # summit
    "Q169358",  # stratovolcano
    "Q190869",  # shield volcano
    "Q1197120", # somma volcano
)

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


def http_get(url: str, *, accept: str = "application/json", label: str = "") -> bytes:
    """GET that returns only the response body (see http_fetch)."""
    return http_fetch(url, accept=accept, label=label)[1]


def http_fetch(url: str, *, accept: str = "application/json", label: str = "") -> tuple[int, bytes]:
    """GET with a 25 s limit per attempt and at most HTTP_MAX_RETRIES retries.

    Returns (HTTP status code, response body).
    """
    check_host(url)
    name = label or url
    last_error = "unknown error"
    for attempt in range(HTTP_MAX_RETRIES + 1):
        started = time.monotonic()
        try:
            request = urllib.request.Request(
                url,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": accept,
                    "Accept-Encoding": "identity",
                },
            )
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
            if exc.code not in RETRYABLE_HTTP_CODES:
                raise FetchError(f"{name}: {last_error}") from exc
        except (urllib.error.URLError, TimeoutError, socket.timeout,
                ConnectionError, http.client.HTTPException) as exc:
            last_error = f"{type(exc).__name__}: {exc}"
        if attempt < HTTP_MAX_RETRIES:
            wait = RETRY_BACKOFF_S[min(attempt, len(RETRY_BACKOFF_S) - 1)]
            print(f"  [retry {attempt + 1}/{HTTP_MAX_RETRIES}] {name}: {last_error}", flush=True)
            time.sleep(wait)
    raise FetchError(f"{name}: failed after {HTTP_MAX_RETRIES + 1} attempts ({last_error})")


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class RawStore:
    """Saves raw downloads to data/raw/ (git-ignored) and records proof of retrieval."""

    def __init__(self, raw_dir: Path):
        self.raw_dir = raw_dir
        self.records: dict[str, dict] = {}
        self.sparql_log: list[str] = []

    def save(self, key: str, filename: str, url: str, data: bytes, description: str,
             query: str | None = None) -> dict:
        self.raw_dir.mkdir(parents=True, exist_ok=True)
        (self.raw_dir / filename).write_bytes(data)
        record = {
            "name": description,
            "url": url,
            "retrievedAt": utc_now_iso(),
            "bytes": len(data),
            "sha256": sha256_hex(data),
            "rawFile": f"data/raw/{filename}",
        }
        if query is not None:
            record["querySha256"] = sha256_hex(query.encode("utf-8"))
        self.records[key] = record
        return record

    def pick(self, *keys: str) -> list[dict]:
        out = []
        for key in keys:
            for k, rec in self.records.items():
                if k == key or k.startswith(key + ":"):
                    out.append(dict(rec))
        return out


# --------------------------------------------------------------------------
# Source fetchers
# --------------------------------------------------------------------------
def fetch_rest_countries(store: RawStore) -> list[dict]:
    print("Fetching REST Countries v3.1 source file (GitLab)...", flush=True)
    errors = []
    for url in REST_COUNTRIES_URLS:
        try:
            data = http_get(url, label="REST Countries countriesV3.1.json")
        except FetchError as exc:
            errors.append(str(exc))
            continue
        try:
            parsed = json.loads(data.decode("utf-8"))
        except ValueError:
            errors.append(f"{url}: response is not valid JSON")
            continue
        if not isinstance(parsed, list) or len(parsed) < 150:
            errors.append(f"{url}: unexpected structure")
            continue
        store.save("rest", "rest-countries-v3.1.json", url, data,
                   "REST Countries v3.1 source file (official GitLab repository)")
        return parsed
    raise FetchError("REST Countries could not be fetched: " + " | ".join(errors))


def describe_response(status: int, data: bytes, parsed=None) -> str:
    """Short diagnostic text: HTTP status, top-level JSON keys, first 300 raw characters."""
    if isinstance(parsed, dict):
        keys = ", ".join(sorted(map(str, parsed.keys()))) or "(none)"
        results = parsed.get("results")
        if isinstance(results, dict):
            keys += f"; results keys: {', '.join(sorted(map(str, results.keys()))) or '(none)'}"
    elif isinstance(parsed, list):
        keys = f"(top level is a list of {len(parsed)})"
    else:
        keys = "(not JSON)"
    head = data[:300].decode("utf-8", "replace").replace("\n", " ")
    return f"HTTP {status}; top-level keys: {keys}; first 300 chars: {head!r}"


def run_sparql(store: RawStore, key: str, filename: str, description: str,
               query: str) -> tuple[list[dict], str]:
    """Runs one SPARQL query on QLever. Returns (bindings, diagnostic text).

    The request is a GET with the standard `query` parameter and the header
    `Accept: application/sparql-results+json`.
    """
    full_query = SPARQL_PREFIXES + query
    url = QLEVER_URL + "?" + urllib.parse.urlencode({"query": full_query})
    status, data = http_fetch(url, accept="application/sparql-results+json", label=description)
    store.save(key, filename, QLEVER_URL, data, description, query=full_query)
    parsed = None
    try:
        parsed = json.loads(data.decode("utf-8"))
    except ValueError:
        pass
    diag = describe_response(status, data, parsed)
    bindings = None
    if isinstance(parsed, dict) and isinstance(parsed.get("results"), dict):
        bindings = parsed["results"].get("bindings")
    if not isinstance(bindings, list):
        store.sparql_log.append(f"{description}: no results.bindings — {diag}")
        raise FetchError(f"{description}: response has no results.bindings — {diag}")
    store.sparql_log.append(f"{description}: {len(bindings)} rows (HTTP {status})")
    if not bindings:
        print(f"  [warn] {description}: 0 rows — {diag}", flush=True)
    return bindings, diag


# Standard for all groups: on qlever.dev the direct predicate `?item wikibase:sitelinks ?n`
# works (confirmed in the live run of 2026-12-15); ^schema:about/wikibase:sitelinks gave 0 rows.
# The direct path is primary; the schema:about path is tried once only as a fallback.
SITELINK_PATHS = (
    ("direct wikibase:sitelinks", "wikibase:sitelinks"),
    ("schema:about fallback", "^schema:about/wikibase:sitelinks"),
)
SITELINKS_TOKEN = "%SITELINKS%"

SITELINKS_PROBE_QUERY = """# sitelinks-probe: which sitelinks path exists for Earth (Q2)?
SELECT ?path (COUNT(?n) AS ?count) WHERE {
  { ?doc schema:about wd:Q2 . ?doc wikibase:sitelinks ?n . BIND("schema:about" AS ?path) }
  UNION
  { wd:Q2 wikibase:sitelinks ?n . BIND("direct" AS ?path) }
}
GROUP BY ?path"""


def run_sparql_sitelinks(store: RawStore, key: str, filename: str, description: str,
                         template: str, usable=lambda rows: bool(rows)) -> list[dict]:
    """Runs a query with the primary sitelinks path, then (once) the fallback path."""
    if SITELINKS_TOKEN not in template:
        raise ValueError("query template has no sitelinks token")
    attempts = []
    for i, (path_name, path) in enumerate(SITELINK_PATHS):
        query = template.replace(SITELINKS_TOKEN, path)
        attempt_key = key if i == 0 else f"{key}:fallback"
        attempt_file = filename if i == 0 else filename.replace(".json", "-fallback.json")
        rows, diag = run_sparql(store, attempt_key, attempt_file,
                                f"{description} [{path_name}]", query)
        if usable(rows):
            if i > 0:
                store.sparql_log.append(f"{description}: primary path gave no usable rows; "
                                        f"{path_name} used")
            return rows
        attempts.append(f"[{path_name}] {len(rows)} rows, {diag}")
    probe = ""
    try:
        probe_rows, probe_diag = run_sparql(store, f"{key}:probe", filename.replace(".json", "-probe.json"),
                                            f"{description} [sitelinks probe]", SITELINKS_PROBE_QUERY)
        found = {bval(r, "path"): bval(r, "count") for r in probe_rows}
        probe = f" | Probe on Q2: {found or 'no sitelinks triples found'} ({probe_diag})"
    except Exception as exc:  # the probe must never hide the real problem
        probe = f" | Probe failed: {exc}"
    raise DataError(f"{description}: no usable rows with either sitelinks path. "
                    + " || ".join(attempts) + probe)


def fetch_world_bank(store: RawStore, year_from: int, year_to: int) -> tuple[dict, str]:
    """Returns ({(iso3, year): population}, lastupdated)."""
    print("Fetching World Bank SP.POP.TOTL...", flush=True)
    values: dict[tuple[str, int], int] = {}
    last_updated = ""
    page = 1
    while True:
        url = (f"{WORLD_BANK_URL}?format=json&per_page=20000"
               f"&date={year_from}:{year_to}&page={page}")
        data = http_get(url, label=f"World Bank SP.POP.TOTL page {page}")
        try:
            parsed = json.loads(data.decode("utf-8"))
        except ValueError as exc:
            raise FetchError("World Bank: response is not valid JSON") from exc
        if (not isinstance(parsed, list) or len(parsed) < 2
                or not isinstance(parsed[0], dict) or not isinstance(parsed[1], list)):
            raise FetchError(f"World Bank: unexpected response: {data[:200]!r}")
        meta, rows = parsed[0], parsed[1]
        store.save(f"worldbank:{page}", f"worldbank-SP.POP.TOTL-page{page}.json", url, data,
                   f"World Bank Open Data API, SP.POP.TOTL (page {page})")
        last_updated = str(meta.get("lastupdated") or last_updated)
        for row in rows:
            iso3 = str(row.get("countryiso3code") or "").upper()
            year = str(row.get("date") or "")
            value = row.get("value")
            if len(iso3) == 3 and year.isdigit() and isinstance(value, (int, float)) and value > 0:
                values[(iso3, int(year))] = int(round(value))
        pages = int(meta.get("pages") or 1)
        if page >= pages:
            break
        page += 1
        if page > 10:
            raise FetchError("World Bank: too many pages")
    if not values:
        raise FetchError("World Bank: no population values returned")
    return values, last_updated


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def bval(row: dict, key: str) -> str | None:
    cell = row.get(key)
    if isinstance(cell, dict):
        value = cell.get("value")
        if value is not None and str(value) != "":
            return str(value)
    return None


def qid_of(iri: str | None) -> str:
    return iri.rsplit("/", 1)[-1] if iri else ""


def short_region(subregion: str | None, region: str | None) -> str:
    if subregion and subregion in SUBREGION_SHORT:
        return SUBREGION_SHORT[subregion]
    if subregion:
        return subregion
    return region or ""


def to_float(value) -> float | None:
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def fmt_area(km2: float) -> str:
    if km2 >= 100:
        return f"{round(km2):,} km²"
    text = f"{km2:,.2f}".rstrip("0").rstrip(".")
    return f"{text} km²"


def fmt_population(n: int) -> str:
    if n >= 1_000_000_000:
        return f"{n / 1e9:.2f} billion"
    if n >= 100_000_000:
        return f"{n / 1e6:.0f} million"
    if n >= 10_000_000:
        return f"{n / 1e6:.1f} million"
    if n >= 1_000_000:
        return f"{n / 1e6:.2f} million"
    return f"{n:,}"


def fmt_latitude(lat: float) -> str:
    r = round(lat, 1)
    if r > 0:
        return f"{r:.1f}° N"
    if r < 0:
        return f"{abs(r):.1f}° S"
    return "0.0°"


def fmt_elevation(m: int) -> str:
    return f"{m:,} m"


def lon_diff(a: float, b: float) -> float:
    return abs((a - b + 180.0) % 360.0 - 180.0)


_POINT_RE = re.compile(r"point\s*\(\s*([-+0-9.eE]+)\s+([-+0-9.eE]+)\s*\)", re.IGNORECASE)


def parse_wkt_point(text: str) -> tuple[float, float] | None:
    """Returns (lat, lon) from a WKT 'Point(lon lat)' literal."""
    match = _POINT_RE.search(text or "")
    if not match:
        return None
    lon, lat = to_float(match.group(1)), to_float(match.group(2))
    if lat is None or lon is None or not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
        return None
    return lat, lon


def select_with_anchors(ranked: list[dict], target: int, anchors: tuple[str, ...],
                        key: str = "id") -> tuple[list[dict], list[str]]:
    """Top `target` items by rank; anchors that are eligible are always kept."""
    chosen = list(ranked[:target])
    chosen_ids = {item[key] for item in chosen}
    forced = []
    for item in ranked[target:]:
        if item[key] in anchors and item[key] not in chosen_ids:
            forced.append(item[key])
            # drop the lowest-ranked non-anchor to keep the target size
            for i in range(len(chosen) - 1, -1, -1):
                if chosen[i][key] not in anchors:
                    chosen_ids.discard(chosen[i][key])
                    del chosen[i]
                    break
            chosen.append(item)
            chosen_ids.add(item[key])
    return chosen, forced


def add_exclusion(exclusions: dict, reason: str, label: str) -> None:
    exclusions.setdefault(reason, []).append(label)


# --------------------------------------------------------------------------
# Countries: shared pool (UN members, recognition by Wikidata sitelinks)
# --------------------------------------------------------------------------
def parse_un_members(raw: list[dict]) -> dict[str, dict]:
    members = {}
    for c in raw:
        if not isinstance(c, dict):
            continue
        if c.get("independent") is not True or c.get("unMember") is not True:
            continue
        cca3 = str(c.get("cca3") or "").upper()
        name = ((c.get("name") or {}).get("common") or "").strip()
        if len(cca3) != 3 or not name:
            continue
        capital_info = c.get("capitalInfo") or {}
        members[cca3] = {
            "id": cca3,
            "name": name,
            "sub": short_region(c.get("subregion"), c.get("region")),
            "area": to_float(c.get("area")),
            "capitals": [str(x).strip() for x in (c.get("capital") or []) if str(x).strip()],
            "capitalLatLng": capital_info.get("latlng") if isinstance(capital_info, dict) else None,
        }
    return members


COUNTRY_SITELINKS_QUERY = """SELECT ?item ?iso3 ?sitelinks WHERE {
  ?item wdt:P298 ?iso3 .
  ?item %SITELINKS% ?sitelinks .
  MINUS { ?item wdt:P576 ?dissolved }
}"""


def fetch_country_sitelinks(store: RawStore) -> tuple[dict[str, dict], dict[str, str]]:
    """Returns ({iso3: {qid, sitelinks}}, {qid: iso3}) - best item per ISO code."""
    print("Fetching country recognition (sitelinks) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, "qlever-countries", "qlever-country-sitelinks.json",
                                "QLever Wikidata SPARQL: country sitelinks (P298)",
                                COUNTRY_SITELINKS_QUERY)
    best: dict[str, dict] = {}
    qid_to_iso: dict[str, str] = {}
    for row in rows:
        iso3 = (bval(row, "iso3") or "").upper()
        qid = qid_of(bval(row, "item"))
        links = to_float(bval(row, "sitelinks"))
        if len(iso3) != 3 or not qid or links is None:
            continue
        qid_to_iso[qid] = iso3
        if iso3 not in best or links > best[iso3]["sitelinks"]:
            best[iso3] = {"qid": qid, "sitelinks": int(links)}
    if len(best) < 150:
        sample = json.dumps(rows[0], ensure_ascii=False)[:300] if rows else "(no rows)"
        raise DataError(f"Country sitelinks: only {len(best)} countries usable from "
                        f"{len(rows)} rows. First row: {sample}")
    return best, qid_to_iso


def build_country_pool(members: dict[str, dict], sitelinks: dict[str, dict]) -> tuple[list[dict], dict]:
    exclusions: dict[str, list[str]] = {}
    ranked = []
    for cca3, c in members.items():
        if cca3 not in sitelinks:
            add_exclusion(exclusions, "No Wikidata match for recognition rank", c["name"])
            continue
        if not c["sub"]:
            add_exclusion(exclusions, "No region in source", c["name"])
            continue
        ranked.append({**c, "qid": sitelinks[cca3]["qid"], "sitelinks": sitelinks[cca3]["sitelinks"]})
    ranked.sort(key=lambda x: (-x["sitelinks"], x["name"]))

    pool, micro_kept = [], 0
    for c in ranked:
        if c["area"] is not None and c["area"] < MICROSTATE_MAX_AREA_KM2:
            if micro_kept >= MICROSTATE_KEEP:
                add_exclusion(exclusions, f"Micro-state (area < {MICROSTATE_MAX_AREA_KM2:,.0f} km²) "
                                          f"beyond the best-known {MICROSTATE_KEEP}", c["name"])
                continue
            micro_kept += 1
        pool.append(c)
    return pool, exclusions


def build_area(pool: list[dict], base_exclusions: dict) -> tuple[list[dict], dict, list[str]]:
    exclusions = {k: list(v) for k, v in base_exclusions.items()}
    eligible = []
    for c in pool:
        if c["area"] is None or c["area"] <= 0:
            add_exclusion(exclusions, "No valid area in source", c["name"])
            continue
        eligible.append(c)
    chosen, forced = select_with_anchors(eligible, AREA_TARGET, ANCHOR_COUNTRIES)
    items = []
    for c in chosen:
        value = int(round(c["area"])) if c["area"] >= 100 else round(c["area"], 2)
        items.append({
            "id": c["id"],
            "label": c["name"],
            "sub": c["sub"],
            "value": value,
            "display": fmt_area(c["area"]),
            "sourceRef": f"REST Countries v3.1 cca3={c['id']}",
        })
    return items, exclusions, forced


def build_population(pool: list[dict], base_exclusions: dict, wb: dict, now_year: int
                     ) -> tuple[list[dict], dict, list[str], int, list[str]]:
    exclusions = {k: list(v) for k, v in base_exclusions.items()}
    year_log = []
    pool_ids = {c["id"] for c in pool}
    anchors_in_pool = [a for a in ANCHOR_COUNTRIES if a in pool_ids]
    chosen_year = None
    for year in range(now_year, now_year - POP_YEAR_LOOKBACK - 1, -1):
        available = [c for c in pool if (c["id"], year) in wb]
        missing_anchor = [a for a in anchors_in_pool if (a, year) not in wb]
        year_log.append(f"{year}: {len(available)} of {len(pool)} pool countries have data"
                        + (f"; missing anchors: {', '.join(missing_anchor)}" if missing_anchor else ""))
        if len(available) >= POP_RANGE[0] and not missing_anchor:
            chosen_year = year
            break
    if chosen_year is None:
        raise DataError("Population: no single year has data for enough countries. "
                        + " / ".join(year_log))
    eligible = []
    for c in pool:
        if (c["id"], chosen_year) not in wb:
            add_exclusion(exclusions, f"No World Bank value for {chosen_year}", c["name"])
            continue
        eligible.append(c)
    chosen, forced = select_with_anchors(eligible, POP_TARGET, ANCHOR_COUNTRIES)
    items = []
    for c in chosen:
        n = wb[(c["id"], chosen_year)]
        items.append({
            "id": c["id"],
            "label": c["name"],
            "sub": c["sub"],
            "value": n,
            "display": fmt_population(n),
            "sourceRef": f"World Bank SP.POP.TOTL {c['id']} {chosen_year}",
        })
    return items, exclusions, forced, chosen_year, year_log


# --------------------------------------------------------------------------
# Capitals: REST Countries capitalInfo cross-checked with Wikidata P625
# --------------------------------------------------------------------------
CAPITALS_QUERY = """SELECT ?country ?iso3 ?st ?cap ?rank ?capSitelinks
  (GROUP_CONCAT(DISTINCT STR(?coord); SEPARATOR="|") AS ?coords)
  (GROUP_CONCAT(DISTINCT STR(?cc); SEPARATOR="|") AS ?capCountries)
  (GROUP_CONCAT(DISTINCT ?otherIso; SEPARATOR="|") AS ?capitalOfIsos)
  (COUNT(DISTINCT ?disputedBy) AS ?disputedCount)
WHERE {
  ?country wdt:P298 ?iso3 .
  MINUS { ?country wdt:P576 ?dissolved }
  ?country p:P36 ?st .
  ?st ps:P36 ?cap ;
      wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  MINUS { ?st pq:P582 ?endTime }
  OPTIONAL { ?st pq:P1310 ?disputedBy }
  OPTIONAL { ?cap wdt:P625 ?coord }
  OPTIONAL { ?cap wdt:P17 ?cc . MINUS { ?cc wdt:P576 ?ccDissolved } }
  OPTIONAL { ?cap %SITELINKS% ?capSitelinks }
  OPTIONAL { ?otherCountry wdt:P36 ?cap ;
                           wdt:P298 ?otherIso .
             MINUS { ?otherCountry wdt:P576 ?otherDissolved } }
}
GROUP BY ?country ?iso3 ?st ?cap ?rank ?capSitelinks"""


def build_capitals(store: RawStore, members: dict[str, dict], sitelinks: dict[str, dict],
                   qid_to_iso: dict[str, str]) -> tuple[list[dict], dict, list[str], dict]:
    print("Fetching capital statements and coordinates from QLever...", flush=True)
    # Sitelinks are OPTIONAL here, so a broken path would not give 0 rows but rows
    # without any capital sitelinks; that also counts as "not usable".
    rows = run_sparql_sitelinks(
        store, "qlever-capitals", "qlever-capitals-p36-p625.json",
        "QLever Wikidata SPARQL: capitals (P36) with coordinates (P625)", CAPITALS_QUERY,
        usable=lambda rs: any(bval(r, "capSitelinks") for r in rs))
    statements: dict[str, list[dict]] = {}
    for row in rows:
        country_qid = qid_of(bval(row, "country"))
        cap_qid = qid_of(bval(row, "cap"))
        if not country_qid or not cap_qid:
            continue
        coords = [p for p in (parse_wkt_point(t) for t in (bval(row, "coords") or "").split("|")) if p]
        statements.setdefault(country_qid, []).append({
            "cap": cap_qid,
            "preferred": bval(row, "rank") == RANK_PREFERRED,
            "sitelinks": int(to_float(bval(row, "capSitelinks")) or 0),
            "coords": coords,
            "capCountries": [qid_of(x) for x in (bval(row, "capCountries") or "").split("|") if x],
            "capitalOfIsos": {x.upper() for x in (bval(row, "capitalOfIsos") or "").split("|") if x},
            "disputed": int(to_float(bval(row, "disputedCount")) or 0),
        })

    exclusions: dict[str, list[str]] = {}
    diffs = []
    eligible = []
    for cca3, c in members.items():
        tag = f"{c['capitals'][0] if c['capitals'] else '(none)'} ({c['name']})"
        if cca3 in CAPITAL_POLICY_EXCLUSIONS:
            add_exclusion(exclusions, f"Policy exception: {CAPITAL_POLICY_EXCLUSIONS[cca3]}", tag)
            continue
        if cca3 not in sitelinks:
            add_exclusion(exclusions, "No Wikidata match for the country", tag)
            continue
        if len(c["capitals"]) != 1:
            add_exclusion(exclusions, "Multiple or missing capitals (REST Countries)", tag)
            continue
        latlng = c["capitalLatLng"]
        if not (isinstance(latlng, list) and len(latlng) >= 2
                and to_float(latlng[0]) is not None and to_float(latlng[1]) is not None):
            add_exclusion(exclusions, "No capital coordinates in REST Countries", tag)
            continue
        rc_lat, rc_lon = float(latlng[0]), float(latlng[1])

        stmts = statements.get(sitelinks[cca3]["qid"], [])
        if any(s["preferred"] for s in stmts):
            stmts = [s for s in stmts if s["preferred"]]
        caps = {s["cap"] for s in stmts}
        if not caps:
            add_exclusion(exclusions, "No current capital in Wikidata (P36)", tag)
            continue
        if len(caps) > 1:
            add_exclusion(exclusions, "Multiple capitals (Wikidata P36)", tag)
            continue
        s = stmts[0]
        # Only real dispute signals; de facto / de jure qualifiers (P5102) are not a reason.
        if any(st["disputed"] for st in stmts):
            add_exclusion(exclusions, "Disputed capital (P1310 'statement disputed by')", tag)
            continue
        # Only active UN member states count as "another country". Retired or
        # historical ISO codes (e.g. FXX, Metropolitan France) are ignored.
        claimed_by = sorted((set().union(*(st["capitalOfIsos"] for st in stmts)) & set(members)) - {cca3})
        if claimed_by:
            add_exclusion(exclusions, "Disputed capital (also a capital of another country)",
                          f"{tag} — also: {', '.join(claimed_by)}")
            continue
        other_countries = sorted({qid_to_iso.get(q) for st in stmts for q in st["capCountries"]}
                                 - {None, cca3})
        if other_countries:
            add_exclusion(exclusions, "Disputed capital (located in another country per P17)",
                          f"{tag} — also: {', '.join(other_countries)}")
            continue
        if not s["coords"]:
            add_exclusion(exclusions, "No Wikidata coordinate (P625)", tag)
            continue
        best = min(
            (max(abs(lat - rc_lat), lon_diff(lon, rc_lon)) for lat, lon in s["coords"]),
        )
        if best > CAPITAL_MAX_DIFF_DEG:
            add_exclusion(exclusions, f"Coordinate mismatch > {CAPITAL_MAX_DIFF_DEG}°", tag)
            continue
        diffs.append(best)
        eligible.append({
            "id": cca3,
            "label": c["capitals"][0],
            "country": c["name"],
            "lat": rc_lat,
            "capQid": s["cap"],
            "rank": s["sitelinks"],
        })

    eligible.sort(key=lambda x: (-x["rank"], x["label"]))
    deduped, seen = [], set()
    for e in eligible:
        key = e["label"].casefold()
        if key in seen:
            add_exclusion(exclusions, "Duplicate capital name (lower-ranked copy)",
                          f"{e['label']} ({e['country']})")
            continue
        seen.add(key)
        deduped.append(e)

    chosen, forced = select_with_anchors(deduped, CAPITAL_TARGET, CAPITAL_ANCHORS)
    items = []
    for e in chosen:
        items.append({
            "id": e["id"],
            "label": e["label"],
            "sub": e["country"],
            "value": round(e["lat"], 2),
            "display": fmt_latitude(e["lat"]),
            "sourceRef": f"REST Countries cca3={e['id']}; Wikidata {e['capQid']} P625",
        })
    stats = {
        "eligible": len(deduped),
        "maxDiff": max(diffs) if diffs else 0.0,
        "meanDiff": statistics.fmean(diffs) if diffs else 0.0,
    }
    return items, exclusions, forced, stats


# --------------------------------------------------------------------------
# Mountains: one QLever query
# --------------------------------------------------------------------------
def mountains_query() -> str:
    types = " ".join(f"wd:{q}" for q in MOUNTAIN_TYPES)
    return f"""SELECT ?m ?label ?sitelinks
  (GROUP_CONCAT(DISTINCT ?elev; SEPARATOR="||") AS ?elevations)
  (GROUP_CONCAT(DISTINCT ?ctry; SEPARATOR="||") AS ?countries)
WHERE {{
  VALUES ?type {{ {types} }}
  ?m wdt:P31 ?type .
  ?m {SITELINKS_TOKEN} ?sitelinks .
  FILTER(?sitelinks >= {MOUNTAIN_MIN_SITELINKS})
  MINUS {{ ?m wdt:P376 ?body . FILTER(?body != wd:Q2) }}
  ?m rdfs:label ?label .
  FILTER(LANG(?label) = "en")
  FILTER(!CONTAINS(?label, "(") && !CONTAINS(?label, ")"))
  ?m wdt:P17 ?c .
  MINUS {{ ?c wdt:P576 ?cDissolved }}
  ?c rdfs:label ?cLabel .
  FILTER(LANG(?cLabel) = "en")
  ?m p:P2044 ?est .
  ?est wikibase:rank ?erank .
  FILTER(?erank != wikibase:DeprecatedRank)
  ?est psv:P2044 ?ev .
  ?ev wikibase:quantityAmount ?amount ;
      wikibase:quantityUnit ?unit .
  BIND(CONCAT(STR(?amount), "|", STR(?unit), "|", STR(?erank), "|", STR(?est)) AS ?elev)
  BIND(CONCAT(STR(?c), "|", STR(?cLabel)) AS ?ctry)
}}
GROUP BY ?m ?label ?sitelinks"""


def short_country_names(entries: str, qid_to_iso: dict[str, str],
                        iso_to_name: dict[str, str]) -> tuple[list[str], int]:
    """Maps 'iri|Wikidata label' entries to REST Countries short common names.

    Returns (sorted names, number of entries that kept the Wikidata label).
    """
    names, unmapped = set(), 0
    for part in entries.split("||"):
        if "|" not in part:
            continue
        iri, label = part.split("|", 1)
        iso = qid_to_iso.get(qid_of(iri.strip()))
        short = iso_to_name.get(iso) if iso else None
        if short:
            names.add(short)
        elif label.strip():
            names.add(label.strip())
            unmapped += 1
    return sorted(names), unmapped


def build_mountains(store: RawStore, qid_to_iso: dict[str, str],
                    iso_to_name: dict[str, str]) -> tuple[list[dict], dict, dict]:
    print("Fetching mountains from QLever (single query)...", flush=True)
    rows = run_sparql_sitelinks(store, "qlever-mountains", "qlever-mountains.json",
                                "QLever Wikidata SPARQL: mountains, volcanoes and summits (P2044)",
                                mountains_query())
    exclusions: dict[str, list[str]] = {}
    by_qid: dict[str, dict] = {}
    for row in rows:
        qid = qid_of(bval(row, "m"))
        label = (bval(row, "label") or "").strip()
        links = to_float(bval(row, "sitelinks"))
        if not qid or not label or links is None:
            continue
        if qid in by_qid:  # should not happen after GROUP BY; keep the first
            continue
        by_qid[qid] = {
            "qid": qid,
            "label": label,
            "sitelinks": int(links),
            "elevations": bval(row, "elevations") or "",
            "countries": bval(row, "countries") or "",
        }

    eligible = []
    unmapped_total = 0
    for m in by_qid.values():
        tag = m["label"]
        if re.search(r"[()]", m["label"]):
            add_exclusion(exclusions, "Ambiguous name with parentheses", tag)
            continue
        all_values, preferred, normal = [], [], []
        for part in m["elevations"].split("||"):
            fields = part.split("|")
            if len(fields) < 3:
                continue
            amount, unit, rank = to_float(fields[0]), fields[1], fields[2]
            factor = LENGTH_UNITS_TO_M.get(unit)
            if amount is None or factor is None:
                continue
            metres = amount * factor
            all_values.append(metres)
            (preferred if rank == RANK_PREFERRED else normal).append(metres)
        if not all_values:
            add_exclusion(exclusions, "No elevation in a length unit", tag)
            continue
        spread = max(all_values) - min(all_values)
        limit = max(max(all_values) * MOUNTAIN_CONFLICT_PCT / 100.0, MOUNTAIN_CONFLICT_ABS_M)
        if spread > limit:
            add_exclusion(exclusions,
                          f"Elevation source conflict > max({MOUNTAIN_CONFLICT_PCT:g}%, "
                          f"{MOUNTAIN_CONFLICT_ABS_M:g} m)", f"{tag} (spread {spread:,.0f} m)")
            continue
        elevation = int(round(statistics.median(preferred or normal)))
        if elevation < MOUNTAIN_MIN_ELEVATION_M:
            add_exclusion(exclusions, f"Below {MOUNTAIN_MIN_ELEVATION_M:,} m", tag)
            continue
        countries, unmapped = short_country_names(m["countries"], qid_to_iso, iso_to_name)
        unmapped_total += unmapped
        if not countries:
            add_exclusion(exclusions, "No country (P17)", tag)
            continue
        eligible.append({**m, "elevation": elevation, "sub": " / ".join(countries)})

    eligible.sort(key=lambda x: (-x["sitelinks"], x["label"]))
    deduped, seen = [], set()
    for m in eligible:
        key = m["label"].casefold()
        if key in seen:
            add_exclusion(exclusions, "Duplicate name (lower-ranked copy)", m["label"])
            continue
        seen.add(key)
        deduped.append(m)

    chosen = deduped[:MOUNTAIN_TARGET]
    items = [{
        "id": m["qid"],
        "label": m["label"],
        "sub": m["sub"],
        "value": m["elevation"],
        "display": fmt_elevation(m["elevation"]),
        "sourceRef": f"Wikidata {m['qid']}",
    } for m in chosen]
    stats = {"rows": len(rows), "eligible": len(deduped), "unmappedCountries": unmapped_total,
             "minSitelinks": min((m["sitelinks"] for m in chosen), default=0)}
    return items, exclusions, stats


# --------------------------------------------------------------------------
# Category files and validation
# --------------------------------------------------------------------------
def make_category(cid: str, title: str, prompt: str, unit: str, normal_sort: str,
                  asc_label: str, desc_label: str, source_note: str, sources: list[dict],
                  items: list[dict], generated_at: str) -> dict:
    ordered = sorted(items, key=lambda x: (x["value"], x["label"]),
                     reverse=(normal_sort == "desc"))
    return {
        "id": cid,
        "group": GROUP,
        "title": title,
        "prompt": prompt,
        "unit": unit,
        "normalSort": normal_sort,
        "directions": {"asc": asc_label, "desc": desc_label},
        "drawRules": dict(DRAW_RULES[cid]),
        "sourceNote": source_note,
        "sources": sources,
        "generatedAt": generated_at,
        "generator": f"scripts/fetch_group1_geo.py v{SCRIPT_VERSION}",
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


def validate_category(cat: dict, count_range: tuple[int, int]) -> list[str]:
    errors: list[str] = []
    _walk_empty(cat, cat.get("id", "category"), errors)
    if cat.get("normalSort") not in ("asc", "desc"):
        errors.append("normalSort must be 'asc' or 'desc'")
    items = cat.get("items") or []
    lo, hi = count_range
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
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            errors.append(f"items[{i}].value: not a finite number")
        if item.get("id") in ids:
            errors.append(f"items[{i}].id duplicated: {item.get('id')}")
        ids.add(item.get("id"))
        label_key = str(item.get("label", "")).casefold()
        if label_key in labels:
            errors.append(f"items[{i}].label duplicated: {item.get('label')}")
        labels.add(label_key)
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
    lines.append("")
    return lines


def category_section(cat: dict, info: dict, rng: random.Random) -> list[str]:
    items = cat["items"]
    by_value = sorted(items, key=lambda x: (x["value"], x["label"]))
    lo, hi = info["range"]
    lines = [f"### {cat['id']} — {cat['title']}", ""]
    lines.append(f"- Items: **{len(items)}** (allowed {lo}–{hi})")
    lines.append(f"- sourceNote: {cat['sourceNote']}")
    lines.append(f"- drawRules: `{json.dumps(cat['drawRules'])}`")
    lines.append(f"- normalSort: `{cat['normalSort']}` "
                 f"(asc: {cat['directions']['asc']}; desc: {cat['directions']['desc']})")
    for note in info.get("notes", []):
        lines.append(f"- {note}")
    lines.append("")

    checks = info.get("checks") or []
    if checks:
        lines += ["**Key item check**", "", "| check | result | item |", "|---|---|---|"]
        for name, found in checks:
            if found:
                lines.append(f"| {md(name)} | PASS | {md(found['label'])} — {md(found['sub'])} — "
                             f"{md(found['display'])} |")
            else:
                lines.append(f"| {md(name)} | FAIL | not in pool |")
        lines.append("")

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
    lines.append("")
    return lines


def write_report(path: Path, generated_at: str, store: RawStore, sections: list[tuple[dict, dict]],
                 status: str, warnings: list[str], failure: str | None) -> None:
    lines = ["# SixUp — Group 1 (Geography) Verification Report", ""]
    lines.append(f"- Status: **{status}**")
    lines.append(f"- Generated (UTC): {generated_at}")
    lines.append(f"- Generator: scripts/fetch_group1_geo.py v{SCRIPT_VERSION}")
    lines.append("- Pool rule: no item is removed for small gaps or equal values; "
                 "the game engine applies `drawRules` when drawing cards.")
    lines.append("")
    if failure:
        lines += ["## Failure", "", "```", failure.strip()[-3000:], "```", ""]
    if warnings:
        lines += ["## Warnings", ""] + [f"- {md(w)}" for w in warnings] + [""]

    if sections:
        lines += ["## Summary", "", "| category | items | allowed | drawRules | null/broken |",
                  "|---|---|---|---|---|"]
        for cat, info in sections:
            lo, hi = info["range"]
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
            rng = random.Random(f"{generated_at[:10]}-{cat['id']}")
            lines += category_section(cat, info, rng)

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
def find_by_id(items: list[dict], item_id: str) -> dict | None:
    return next((it for it in items if it["id"] == item_id), None)


def find_by_label(items: list[dict], word: str) -> dict | None:
    word = word.casefold()
    return next((it for it in items if word in it["label"].casefold()), None)


def country_checks(items: list[dict], members: dict[str, dict],
                   codes: tuple[str, ...] = REPORT_COUNTRY_CHECKS) -> list[tuple[str, dict | None]]:
    out = []
    for code in codes:
        name = members.get(code, {}).get("name", code)
        out.append((f"{name} ({code})", find_by_id(items, code)))
    return out


def build_all(root: Path, store: RawStore, generated_at: str, warnings: list[str]
              ) -> list[tuple[dict, dict]]:
    retrieved_day = generated_at[:10]
    now_year = int(generated_at[:4])

    raw_countries = fetch_rest_countries(store)
    members = parse_un_members(raw_countries)
    if len(members) < 180:
        raise DataError(f"REST Countries: only {len(members)} independent UN members found")
    sitelinks, qid_to_iso = fetch_country_sitelinks(store)
    pool, pool_exclusions = build_country_pool(members, sitelinks)

    wb, wb_updated = fetch_world_bank(store, now_year - POP_YEAR_LOOKBACK, now_year)
    capital_items, capital_excl, capital_forced, capital_stats = build_capitals(
        store, members, sitelinks, qid_to_iso)
    iso_to_name = {str(c.get("cca3") or "").upper(): ((c.get("name") or {}).get("common") or "").strip()
                   for c in raw_countries if isinstance(c, dict)}
    iso_to_name = {k: v for k, v in iso_to_name.items() if len(k) == 3 and v}
    mountain_items, mountain_excl, mountain_stats = build_mountains(store, qid_to_iso, iso_to_name)

    sections: list[tuple[dict, dict]] = []

    # a) country-area
    area_items, area_excl, area_forced = build_area(pool, pool_exclusions)
    area = make_category(
        "country-area", "Country Area", "Sort these countries by total area.", "km²", "asc",
        "Smallest → Largest", "Largest → Smallest",
        f"Total area in km² — REST Countries v3.1 (official GitLab source file); "
        f"UN member states ranked by recognition (Wikidata sitelinks via QLever). "
        f"Retrieved {retrieved_day}.",
        store.pick("rest", "qlever-countries"), area_items, generated_at)
    sections.append((area, {
        "range": AREA_RANGE, "exclusions": area_excl,
        "checks": country_checks(area["items"], members),
        "notes": [f"Micro-state rule: area < {MICROSTATE_MAX_AREA_KM2:,.0f} km², "
                  f"best-known {MICROSTATE_KEEP} kept"]
                 + ([f"Anchor countries added to reach the required set: {', '.join(area_forced)}"]
                    if area_forced else []),
    }))

    # b) country-population
    pop_items, pop_excl, pop_forced, pop_year, year_log = build_population(
        pool, pool_exclusions, wb, now_year)
    population = make_category(
        "country-population", "Country Population", "Sort these countries by population.",
        "people", "asc", "Fewest people → Most people", "Most people → Fewest people",
        f"Total population in {pop_year} (single year for all countries) — World Bank Open Data "
        f"API, indicator SP.POP.TOTL (last updated {wb_updated or 'not stated'}). "
        f"Retrieved {retrieved_day}.",
        store.pick("rest", "qlever-countries", "worldbank"), pop_items, generated_at)
    if pop_year < now_year - 1:
        warnings.append(f"Population uses {pop_year}; {now_year} and {now_year - 1} were not "
                        f"complete for enough countries.")
    sections.append((population, {
        "range": POP_RANGE, "exclusions": pop_excl,
        "checks": country_checks(population["items"], members),
        "notes": [f"Year used: **{pop_year}** (newest year with complete data)",
                  "Years checked: " + " / ".join(year_log)]
                 + ([f"Anchor countries added: {', '.join(pop_forced)}"] if pop_forced else []),
    }))

    # c) capitals-latitude
    capitals = make_category(
        "capitals-latitude", "Capital Latitude", "Sort these capitals from north to south.",
        "degrees", "desc", "South → North", "North → South",
        f"Capital latitude (north positive, south negative) — REST Countries v3.1 capitalInfo, "
        f"cross-checked with Wikidata P625 via QLever (max difference {CAPITAL_MAX_DIFF_DEG}°; "
        f"multiple and disputed capitals excluded). Retrieved {retrieved_day}.",
        store.pick("rest", "qlever-countries", "qlever-capitals"), capital_items, generated_at)
    sections.append((capitals, {
        "range": CAPITAL_RANGE, "exclusions": capital_excl,
        "checks": country_checks(capitals["items"], members, REPORT_CAPITAL_CHECKS),
        "notes": [f"Cross-check passed for {capital_stats['eligible']} capitals; "
                  f"max difference {capital_stats['maxDiff']:.3f}°, "
                  f"mean {capital_stats['meanDiff']:.3f}°"]
                 + ([f"Anchor capitals added: {', '.join(capital_forced)}"] if capital_forced else []),
    }))

    # d) mountain-peaks
    mountains = make_category(
        "mountain-peaks", "Mountain Peaks", "Sort these mountains by elevation.", "m", "asc",
        "Lowest → Highest", "Highest → Lowest",
        f"Elevation above sea level — Wikidata (via QLever). Retrieved {retrieved_day}.",
        store.pick("qlever-mountains"), mountain_items, generated_at)
    mountain_checks = [(w, find_by_label(mountains["items"], w)) for w in REPORT_MOUNTAIN_CHECKS]
    for name, found in mountain_checks:
        if not found:
            warnings.append(f"Mountain check: '{name}' is not in the pool")
    sections.append((mountains, {
        "range": MOUNTAIN_RANGE, "exclusions": mountain_excl, "checks": mountain_checks,
        "notes": [f"Rules: Earth only, no parentheses in name, elevation ≥ "
                  f"{MOUNTAIN_MIN_ELEVATION_M:,} m, country (P17) required, sitelinks ≥ "
                  f"{MOUNTAIN_MIN_SITELINKS}, source conflict limit max({MOUNTAIN_CONFLICT_PCT:g}%, "
                  f"{MOUNTAIN_CONFLICT_ABS_M:g} m)",
                  f"Query rows: {mountain_stats['rows']}; eligible: {mountain_stats['eligible']}; "
                  f"top {len(mountains['items'])} by sitelinks kept "
                  f"(lowest kept sitelinks: {mountain_stats['minSitelinks']})",
                  f"Country names in `sub`: REST Countries short names via ISO code; "
                  f"{mountain_stats['unmappedCountries']} country entries had no ISO match "
                  f"and kept the Wikidata label"],
    }))

    # validation
    for cat, info in sections:
        info["errors"] = validate_category(cat, info["range"])
        if cat["id"] in ("country-area", "country-population"):
            missing = [code for code in ANCHOR_COUNTRIES if not find_by_id(cat["items"], code)]
            if missing:
                info["errors"].append(f"required countries missing: {', '.join(missing)}")
        elif cat["id"] == "capitals-latitude":
            missing = [code for code in REPORT_CAPITAL_CHECKS if not find_by_id(cat["items"], code)]
            if missing:
                warnings.append("Capital check: no verified capital for "
                                + ", ".join(missing) + " (see exclusions)")
    return sections


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build SixUp Group 1 (geography) data pool.")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent,
                        help="Repository root (default: parent of the scripts folder)")
    args = parser.parse_args(argv)

    root: Path = args.root.resolve()
    categories_dir = root / "data" / "categories"
    report_path = root / "data" / "reports" / f"{GROUP}-report.md"
    store = RawStore(root / "data" / "raw")
    generated_at = utc_now_iso()
    warnings: list[str] = []
    sections: list[tuple[dict, dict]] = []
    failure: str | None = None

    try:
        sections = build_all(root, store, generated_at, warnings)
    except Exception:  # report every failure, then exit non-zero
        failure = traceback.format_exc()
        print(failure, file=sys.stderr, flush=True)

    all_valid = failure is None and sections and all(not info["errors"] for _, info in sections)
    if all_valid:
        categories_dir.mkdir(parents=True, exist_ok=True)
        for cat, _ in sections:
            out = categories_dir / f"{cat['id']}.json"
            out.write_text(json.dumps(cat, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"Wrote {out.relative_to(root)} ({len(cat['items'])} items)", flush=True)
        status = "PASSED" + (" with warnings" if warnings else "")
    else:
        status = "FAILED — no category file was written"
        for cat, info in sections:
            for err in info.get("errors") or []:
                print(f"[{cat['id']}] {err}", file=sys.stderr, flush=True)

    write_report(report_path, generated_at, store, sections, status, warnings, failure)
    print(f"Wrote {report_path.relative_to(root)} — {status}", flush=True)
    return 0 if all_valid else 1


if __name__ == "__main__":
    sys.exit(main())
