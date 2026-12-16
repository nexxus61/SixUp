#!/usr/bin/env python3
"""SixUp - Phase 3, Group 3B (culture): verified data pool builder.

Builds four categories in data/categories/:

  video-games-year.json  Video Games: Release Year       (P577; developer P178, else publisher P123)
  books-year.json        Famous Books: First Published   (P577; author P50)
  albums-year.json       Iconic Albums: Release Year     (P577; performer P175)
  paintings-year.json    Famous Paintings: Year Created  (P571; artist P170)

Rules (docs/data-pipeline-standards.md):
  * Python standard library only. Only qlever.dev (Wikidata SPARQL) is contacted;
    en.wikipedia.org, www.wikidata.org and query.wikidata.org never (also not via redirects).
  * Every request: 25 s limit, at most 2 retries. HTTP 429 asking for <= 35 s is waited
    out (N + 2 s, inside the retry budget); a longer requested wait fails fast.
  * Sitelinks: direct `wikibase:sitelinks` first, `^schema:about/wikibase:sitelinks` once
    as fallback. Labels: `LANG(...) IN ("en", "mul")`, the English label wins.
  * QLever budget (30 s / 60 s): one query per category (earliest exact year aggregated in
    SPARQL), one creator + class lookup for the top <= 160 candidates; no global label search
    (same-named rivals are found in the rows already fetched).
  * Pool keeps small gaps and equal values; `drawRules` tell the game engine.
  * Fail-fast: if any fetch or validation fails, no category file is written.

Usage:
  python scripts/fetch_group3b_culture.py [--root PATH]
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
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPT_VERSION = "1.2.0"
GROUP = "group3b"
GENERATOR = f"scripts/fetch_group3b_culture.py v{SCRIPT_VERSION}"

# --------------------------------------------------------------------------
# Network settings (fail-fast) — identical to the other groups
# --------------------------------------------------------------------------
HTTP_TIMEOUT_S = 25
HTTP_MAX_RETRIES = 2
RETRY_BACKOFF_S = (1.5, 3.0)
RETRYABLE_HTTP_CODES = {408, 425, 429, 500, 502, 503, 504}
RATE_LIMIT_MAX_WAIT_S = 35
RATE_LIMIT_MARGIN_S = 2
RETRY_IN_RE = re.compile(r"retry in\s*(\d+(?:\.\d+)?)\s*s", re.IGNORECASE)
USER_AGENT = "SixUp-DataBuilder/1.0 (+https://github.com/nexxus61/sixup)"

ALLOWED_HOSTS = frozenset({"qlever.dev"})
BLOCKED_HOSTS = frozenset({"en.wikipedia.org", "www.wikidata.org", "query.wikidata.org"})
QLEVER_URL = "https://qlever.dev/api/wikidata"

SITELINK_PATHS = (
    ("direct wikibase:sitelinks", "wikibase:sitelinks"),
    ("schema:about fallback", "^schema:about/wikibase:sitelinks"),
)
SITELINKS_TOKEN = "%SITELINKS%"

MAX_YEAR = 2025
ENRICH_LIMIT = 160                       # creator / class lookups only for the top candidates
QID_BATCH = 160
MIN_TIME_PRECISION = 9                   # 9 = exact year
RIVAL_RATIO = 0.4                        # a same-named rival needs >= 40 % of the sitelinks

YEAR_IN_NAME_RE = re.compile(r"\b\d{4}\b")          # any 4-digit number (1984, 1989, 2077)
PAREN_RE = re.compile(r"[()\[\]]")
NO_CREATOR_RE = re.compile(r"\b(anonymous|unknown|unidentified)\b", re.IGNORECASE)
GENERIC_PAINTING_RE = re.compile(
    r"^(the\s+)?(self-portrait|portrait|portrait of a (man|woman|young man|young woman|lady|"
    r"girl|boy|gentleman)|still life|landscape|annunciation|madonna and child|virgin and child|"
    r"crucifixion|adoration of the magi|untitled|composition|nude|seascape|holy family|pietà|"
    r"pieta|lamentation|deposition)$", re.IGNORECASE)

CATEGORIES = {
    "video-games-year": {
        "title": "Video Games: Release Year", "prompt": "Sort these video games by release year.",
        "classes": ("Q7889",), "prop": "P577", "years": (1950, MAX_YEAR),
        "rowMin": 25, "poolMin": 35, "range": (100, 130), "target": 120,
        "rivalMin": 25, "creators": ("P178", "P123"), "creatorName": "developer (P178), else publisher (P123)",
        "deny": (("Expansion pack or downloadable content", r"\bexpansion pack\b|\bdownloadable content\b"),
                 # A series class alone means "not a single game"; Tetris is also an arcade game.
                 ("Video game series (not a single game)", r"\bvideo game series\b|\bfranchise\b",
                  r"\barcade video game\b|\barcade video game machine\b")),
        "conflictYears": None, "generic": None,
        "checks": ("Minecraft", "Tetris", "Super Mario Bros.", "Grand Theft Auto V",
                   "The Legend of Zelda: Breath of the Wild", "Half-Life", "Portal"),
        "absent": ("Cyberpunk 2077", "Doom", "God of War"),
    },
    "books-year": {
        "title": "Famous Books: First Published", "prompt": "Sort these books by first publication year.",
        "classes": ("Q7725634", "Q8261", "Q47461344"), "prop": "P577", "years": (1450, MAX_YEAR),
        "rowMin": 25, "poolMin": 40, "range": (100, 130), "target": 120,
        "rivalMin": 25, "creators": ("P50",), "creatorName": "author (P50)",
        "deny": (
            ("Religious or sacred text", r"\breligious\b|\bsacred\b|\bscripture|\bholy book\b|\bbible\b|"
                                         r"\bquran\b|\bkoran\b|\bsutra\b|\bveda\b|\bgospel\b"),
            ("Encyclopedia or dictionary", r"\bencyclop|\bdictionar|\balmanac\b"),
            ("Magazine, newspaper or periodical", r"\bmagazine\b|\bnewspaper\b|\bperiodical\b|"
                                                  r"\bjournal\b|\bnewsletter\b"),
            ("Manga, comic or book series", r"\bmanga\b|\bcomic|\bgraphic novel\b|\bseries\b|"
                                            r"\bfranchise\b"),
            # UN human rights texts reached the pool through "written work" (pool audit, v1.2.0).
            ("International treaty, declaration or legal text",
             r"\btreat(?:y|ies)\b|\bcharter\b|\bdeclaration\b|\bconstitution\b|\bstatute\b|"
             r"\blegislation\b|\bcovenant\b|\bconvention\b|\bgeneral assembly resolution\b|"
             r"\blegal (?:document|instrument|text)\b|\bhuman rights instrument\b"),
        ),
        "conflictYears": None, "generic": None,
        "checks": ("Pride and Prejudice", "Don Quixote",
                   ("Frankenstein", ("Frankenstein", "Frankenstein; or, The Modern Prometheus")),
                   "The Great Gatsby", "The Hobbit",
                   "Harry Potter and the Philosopher's Stone", "Crime and Punishment"),
        "absent": ("1984", "Bible", "Encyclopædia Britannica"),
    },
    "albums-year": {
        "title": "Iconic Albums: Release Year", "prompt": "Sort these albums by release year.",
        "classes": ("Q208569", "Q482994"), "prop": "P577", "years": (1950, MAX_YEAR),
        "rowMin": 20, "poolMin": 30, "range": (100, 130), "target": 120,
        "rivalMin": 20, "creators": ("P175",), "creatorName": "performer (P175)",
        # Big discographies filled the pool (Rumours fell out): look at the top 220 in two
        # light batches (<= 150 each) and keep at most 3 albums per artist, by sitelinks.
        "enrichLimit": 220, "batch": 110, "maxPerCreator": 3,
        "deny": (("Compilation, live, soundtrack, single or EP",
                  r"\bcompilation\b|\bgreatest hits\b|\blive album\b|\bconcert\b|\bsoundtrack\b|"
                  r"\bsingle\b|\bextended play\b|\bep\b|\bremix\b|\bbox set\b|\bvideo album\b|"
                  r"\bmixtape\b|\bdemo album\b"),),
        "conflictYears": None, "generic": None,
        "checks": ("Thriller", "Abbey Road", "The Dark Side of the Moon", "Nevermind", "Back in Black",
                   "Rumours", "OK Computer"),
        "absent": ("1989", "1999"),
    },
    "paintings-year": {
        "title": "Famous Paintings: Year Created", "prompt": "Sort these paintings by the year they were made.",
        "classes": ("Q3305213", "Q134194", "Q219423"),     # painting, fresco, mural / wall painting
        "prop": "P571", "years": (1300, MAX_YEAR),
        "rowMin": 20, "poolMin": 25, "range": (90, 120), "target": 105,
        "rivalMin": 20, "creators": ("P170",), "creatorName": "artist (P170)",
        "deny": (), "conflictYears": 2, "generic": GENERIC_PAINTING_RE,
        # Documented exceptions, decided in stage 1 by QID (found by the pool audit).
        "documented": {"Q311243": "Upstream Wikidata English label is vandalized"},
        # The Scream (Q471379) is a group of four versions, not one dated painting.
        "checks": ("The Starry Night", "Las Meninas", "Guernica", "Girl with a Pearl Earring",
                   "The Persistence of Memory", "The Last Supper", "American Gothic"),
        "absent": ("Self-Portrait", "The Annunciation"),
    },
}
DRAW_RULES = {cid: {"allowEqual": False, "minGapAbs": 1} for cid in CATEGORIES}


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
            if exc.code not in RETRYABLE_HTTP_CODES:
                raise FetchError(f"{name}: {last_error}") from exc
            if exc.code == 429:
                asked = rate_limit_wait_s(getattr(exc, "headers", None), body)
                if asked is not None and asked > RATE_LIMIT_MAX_WAIT_S:
                    raise FetchError(f"{name}: rate limited for {asked:g} s (> "
                                     f"{RATE_LIMIT_MAX_WAIT_S} s), not waiting; {last_error}") from exc
                if asked is not None and attempt < HTTP_MAX_RETRIES:
                    wait = asked + RATE_LIMIT_MARGIN_S
                    print(f"  [rate limit {attempt + 1}/{HTTP_MAX_RETRIES}] {name}: waiting "
                          f"{wait:g} s ({last_error})", flush=True)
                    time.sleep(wait)
                    continue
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


def find_label(items: list[dict], name: str) -> dict | None:
    return next((it for it in items if it["label"].casefold() == name.casefold()), None)


# --------------------------------------------------------------------------
# One query per category: earliest (and latest) exact year aggregated in SPARQL
# --------------------------------------------------------------------------
def category_query(cid: str) -> str:
    cfg = CATEGORIES[cid]
    classes = " ".join(f"wd:{q}" for q in cfg["classes"])
    prop = cfg["prop"]
    return f"""# group3b:{cid}
SELECT ?item ?label ?sitelinks ?first ?last WHERE {{
  {{
    SELECT ?item ?sitelinks (MIN(?t) AS ?first) (MAX(?t) AS ?last) WHERE {{
      {{
        SELECT DISTINCT ?item ?sitelinks WHERE {{
          VALUES ?cls {{ {classes} }}
          ?item wdt:P31 ?cls .
          ?item {SITELINKS_TOKEN} ?sitelinks .
          FILTER(?sitelinks >= {cfg["rowMin"]})
        }}
      }}
      ?item p:{prop} ?st .
      ?st wikibase:rank ?rank .
      FILTER(?rank != wikibase:DeprecatedRank)
      ?st psv:{prop} ?tv .
      ?tv wikibase:timeValue ?t ;
          wikibase:timePrecision ?prec .
      FILTER(?prec >= {MIN_TIME_PRECISION})
    }}
    GROUP BY ?item ?sitelinks
  }}
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN ("en", "mul"))
}}"""


META_QUERY = """# group3b:meta:{cid}
SELECT ?item ?kind ?val ?valLabel ?valLinks WHERE {{
  {values}
  {unions}
  ?val rdfs:label ?valLabel .
  FILTER(LANG(?valLabel) IN ("en", "mul"))
  OPTIONAL {{ ?val {sitelinks} ?valLinks }}
}}"""


def collect_items(rows: list[dict]) -> dict[str, dict]:
    items: dict[str, dict] = {}
    for row in rows:
        qid = qid_of(bval(row, "item"))
        label = (bval(row, "label") or "").strip()
        links = to_float(bval(row, "sitelinks"))
        if not qid or not label or links is None:
            continue
        item = items.setdefault(qid, {"qid": qid, "label": label, "labelLang": bval_lang(row, "label"),
                                      "sitelinks": int(links), "first": None, "last": None})
        take_label(item, label, bval_lang(row, "label"))
        first, last = parse_rdf_year(bval(row, "first")), parse_rdf_year(bval(row, "last"))
        if first is not None and (item["first"] is None or first < item["first"]):
            item["first"] = first
        if last is not None and (item["last"] is None or last > item["last"]):
            item["last"] = last
    return items


class MetaResolver:
    """P31 classes and creator labels for the top candidates only (one batch of <= 160)."""

    def __init__(self, store: RawStore, cid: str):
        self.store, self.cid = store, cid
        self.props = ("P31",) + CATEGORIES[cid]["creators"]
        self.cache: dict[str, dict[str, list[tuple[int, str]]]] = {}
        self.batches = 0

    def lookup(self, qids: list[str]) -> None:
        todo = [q for q in dict.fromkeys(qids) if q not in self.cache]
        unions = "\n  UNION\n  ".join(f'{{ ?item wdt:{p} ?val . BIND("{p}" AS ?kind) }}' for p in self.props)
        size = CATEGORIES[self.cid].get("batch", QID_BATCH)
        for start in range(0, len(todo), size):
            batch = todo[start:start + size]
            self.batches += 1
            n = self.batches
            rows, _ = run_sparql(
                self.store, f"qlever-meta-{self.cid}:{n}", f"qlever-meta-{self.cid}-{n}.json",
                f"QLever Wikidata SPARQL: {self.cid} classes and {CATEGORIES[self.cid]['creatorName']} "
                f"(batch {n}, {len(batch)} items)",
                META_QUERY.format(cid=self.cid, values=values_clause("item", batch), unions=unions,
                                  sitelinks=self.store.sitelinks_path))
            found: dict[str, dict[str, dict[str, dict]]] = {q: {p: {} for p in self.props} for q in batch}
            for row in rows:
                qid, kind = qid_of(bval(row, "item")), bval(row, "kind")
                label = (bval(row, "valLabel") or "").strip()
                val = bval(row, "val") or label
                if qid not in found or kind not in self.props or not label:
                    continue
                rec = found[qid][kind].setdefault(val, {"links": 0})
                rec["links"] = max(rec["links"], int(to_float(bval(row, "valLinks")) or 0))
                take_label(rec, label, bval_lang(row, "valLabel"))
            for qid, kinds in found.items():
                self.cache[qid] = {p: sorted(((r["links"], r["label"]) for r in vals.values()),
                                             key=lambda x: (-x[0], x[1]))
                                   for p, vals in kinds.items()}

    def classes(self, qid: str) -> list[str]:
        return [name for _, name in self.cache.get(qid, {}).get("P31", [])]

    def creator_names(self, qid: str) -> list[str]:
        """Names of the first creator property that has any (used for the per-artist limit)."""
        for prop in CATEGORIES[self.cid]["creators"]:
            names = [n for _, n in self.cache.get(qid, {}).get(prop, []) if not NO_CREATOR_RE.search(n)]
            if names:
                return names
        return []

    def creator_sub(self, qid: str) -> str | None:
        """First creator property with a usable name (games: developer, else publisher); max 2."""
        for prop in CATEGORIES[self.cid]["creators"]:
            names = [n for _, n in self.cache.get(qid, {}).get(prop, []) if not NO_CREATOR_RE.search(n)]
            if names:
                return join_names(names)
        return None


def class_problem(classes: list[str], rules) -> tuple[str, str] | None:
    """First (reason, class) hit. A rule may carry a third 'unless' pattern: when any class
    matches it, the rule does not apply (a series that is also an arcade game is a game)."""
    folded = [c.casefold() for c in classes]
    for rule in rules:
        reason, pattern = rule[0], rule[1]
        unless = rule[2] if len(rule) > 2 else None
        if unless and any(re.search(unless, c) for c in folded):
            continue
        for cls, low in zip(classes, folded):
            if re.search(pattern, low):
                return reason, cls
    return None


def join_names(names: list[str]) -> str:
    """'Nintendo', 'Mary Shelley', 'Lennon & McCartney' — at most two names, never overflowing."""
    if len(names) == 1:
        return names[0]
    joined = f"{names[0]} & {names[1]}"
    return joined if len(joined) <= 30 else names[0]


def build_category(store: RawStore, cid: str, now_year: int) -> dict:
    cfg = CATEGORIES[cid]
    print(f"Fetching {cid} ({cfg['prop']}) from QLever...", flush=True)
    rows = run_sparql_sitelinks(store, f"qlever-{cid}", f"qlever-{cid}.json",
                                f"QLever Wikidata SPARQL: {cfg['title']} ({cfg['prop']} earliest exact year)",
                                category_query(cid))
    items = collect_items(rows)
    rivals = rival_names(list(items.values()), cfg["rivalMin"], RIVAL_RATIO)
    lo_year, hi_year = cfg["years"][0], min(cfg["years"][1], now_year)
    exclusions: dict[str, list[str]] = {}
    ranked = []
    for item in sorted(items.values(), key=lambda x: (-x["sitelinks"], x["label"])):
        if item["sitelinks"] < cfg["poolMin"]:
            continue
        tag = item["label"]
        documented = cfg.get("documented", {}).get(item["qid"])
        if documented:
            short = tag if len(tag) <= 40 else tag[:40].rstrip() + "…"
            add_exclusion(exclusions, f"Documented exception: {documented}", f"{item['qid']} ({short!r})")
            continue
        problem = name_problem(tag, year_category=True)
        if problem:
            add_exclusion(exclusions, problem, tag)
            continue
        if cfg["generic"] is not None and cfg["generic"].match(tag.strip()):
            add_exclusion(exclusions, "Generic or shared title (ambiguous)", tag)
            continue
        if item["qid"] in rivals:
            add_exclusion(exclusions, f"Same name as another work with ≥ {cfg['rivalMin']} sitelinks and "
                                      f"≥ {RIVAL_RATIO:.0%} of its sitelinks (remake / ambiguous)",
                          f"{tag} ({item['qid']}; also {', '.join(rivals[item['qid']])})")
            continue
        year = item["first"]
        if year is None:
            add_exclusion(exclusions, f"No exact year ({cfg['prop']}, precision ≥ year)", tag)
            continue
        if cfg["conflictYears"] is not None and item["last"] - year > cfg["conflictYears"]:
            add_exclusion(exclusions, f"Year disputed ({cfg['prop']} values differ by more than "
                                      f"{cfg['conflictYears']} years)", f"{tag} ({year}–{item['last']})")
            continue
        if year < lo_year:
            add_exclusion(exclusions, f"Before {lo_year}", f"{tag} ({fmt_year(year)})")
            continue
        if year > hi_year:
            add_exclusion(exclusions, f"After {hi_year}", f"{tag} ({year})")
            continue
        ranked.append({**item, "value": year})

    meta = MetaResolver(store, cid)
    pool = ranked[:cfg.get("enrichLimit", ENRICH_LIMIT)]
    meta.lookup([c["qid"] for c in pool])
    chosen = []
    per_creator: dict[str, int] = {}
    cap = cfg.get("maxPerCreator")
    capped = 0
    for c in pool:
        classes = meta.classes(c["qid"])
        hit = class_problem(classes, cfg["deny"])
        if hit:
            add_exclusion(exclusions, hit[0], f"{c['label']} ({hit[1]})")
            continue
        sub = meta.creator_sub(c["qid"])
        if not sub:
            add_exclusion(exclusions, f"No {cfg['creatorName']} with an @en/@mul name", c["label"])
            continue
        if cap:
            names = meta.creator_names(c["qid"])
            full = [n for n in names if per_creator.get(n, 0) >= cap]
            if full:
                add_exclusion(exclusions, f"Artist limit (max {cap} albums per artist, by sitelinks)",
                              f"{c['label']} ({full[0]})")
                capped += 1
                continue
            for n in names:
                per_creator[n] = per_creator.get(n, 0) + 1
        chosen.append({**c, "sub": sub})
        if len(chosen) == cfg["target"]:
            break
    out = [{
        "id": c["qid"],
        "label": c["label"],
        "sub": c["sub"],
        "value": c["value"],
        "display": fmt_year(c["value"]),
        "sourceRef": f"Wikidata {c['qid']} {cfg['prop']}",
    } for c in chosen]
    return {"items": out, "exclusions": exclusions, "rowQids": set(items),
            "stats": {"rows": len(rows), "works": len(items), "eligible": len(ranked),
                      "batches": meta.batches, "capped": capped, "pool": len(pool),
                      "minSitelinks": min((c["sitelinks"] for c in chosen), default=0)}}


# --------------------------------------------------------------------------
# Missing key items: light live trace (exact @en/@mul labels only; never fatal)
# --------------------------------------------------------------------------
TRACE_QUERY = """# group3b:trace
SELECT ?name ?item ?sitelinks ?clsLabel WHERE {{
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
                verdict = "returned by the category query but not selected (ranked below the target)"
            else:
                verdict = "not returned by the category query (class, exact date or sitelinks)"
            lines.append(f"{name}: {qid}, {rec['sitelinks']} sitelinks — label language: "
                         f"{', '.join(sorted(rec['langs']))} — P31: "
                         f"{', '.join(sorted(rec['classes'])) or 'none'} — {verdict}")
    return lines


# --------------------------------------------------------------------------
# Category files, validation and report
# --------------------------------------------------------------------------
def make_category(cid: str, source_note: str, sources: list[dict], items: list[dict],
                  generated_at: str) -> dict:
    cfg = CATEGORIES[cid]
    ordered = sorted(items, key=lambda x: (x["value"], x["label"]))
    return {
        "id": cid,
        "group": GROUP,
        "title": cfg["title"],
        "prompt": cfg["prompt"],
        "unit": "year",
        "normalSort": "asc",
        "directions": {"asc": "Oldest → Newest", "desc": "Newest → Oldest"},
        "drawRules": dict(DRAW_RULES[cid]),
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
    cfg = CATEGORIES[cid]
    if cat.get("normalSort") != "asc":
        errors.append("normalSort must be 'asc'")
    if cat.get("drawRules") != DRAW_RULES[cid]:
        errors.append("drawRules do not match the category specification")
    items = cat.get("items") or []
    lo, hi = cfg["range"]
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
        if not cfg["years"][0] <= value <= cfg["years"][1]:
            errors.append(f"items[{i}].value outside {cfg['years'][0]}..{cfg['years'][1]}: {value}")
        if item.get("display") != fmt_year(value):
            errors.append(f"items[{i}].display does not match the value")
        if PAREN_RE.search(label):
            errors.append(f"items[{i}].label contains parentheses: {label}")
        if YEAR_IN_NAME_RE.search(label):
            errors.append(f"items[{i}].label contains a 4-digit number: {label}")
        if YEAR_IN_NAME_RE.search(sub):
            errors.append(f"items[{i}].sub contains a 4-digit number (could give the year away): {sub}")
        if item.get("id") in ids:
            errors.append(f"items[{i}].id duplicated: {item.get('id')}")
        ids.add(item.get("id"))
        if label.casefold() in labels:
            errors.append(f"items[{i}].label duplicated: {label}")
        labels.add(label.casefold())
    return errors


def category_section(cat: dict, info: dict, rng: random.Random) -> list[str]:
    items = cat["items"]
    lo, hi = CATEGORIES[cat["id"]]["range"]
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
    lines = ["# SixUp — Group 3B (Games, Books, Albums and Paintings) Verification Report", "",
             f"- Status: **{status}**", f"- Generated (UTC): {generated_at}",
             f"- Generator: {GENERATOR}",
             "- Pool rule: no item is removed for small gaps or equal values; "
             "the game engine applies `drawRules` when drawing cards.",
             f"- Years: only Wikidata time precision ≥ 9 (exact year); nothing after {MAX_YEAR}. "
             "Labels: @en preferred, @mul accepted.", ""]
    if failure:
        lines += ["## Failure", "", "```", failure.strip()[-3000:], "```", ""]
    if warnings:
        lines += ["## Warnings", ""] + [f"- {md(w)}" for w in warnings] + [""]
    if sections:
        lines += ["## Summary", "", "| category | items | allowed | drawRules | null/broken |",
                  "|---|---|---|---|---|"]
        for cat, info in sections:
            lo, hi = CATEGORIES[cat["id"]]["range"]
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


SOURCE_NOTES = {
    "video-games-year": "Release year — Wikidata P577 (earliest publication date with an exact year) via "
                        "QLever; video games (P31 = Q7889) with ≥ {poolMin} sitelinks; sub = developer (P178), "
                        "else publisher (P123). Names with a 4-digit number, names in parentheses and "
                        "same-named remakes (rival ≥ {rivalMin} sitelinks and ≥ 40%: both copies), expansions "
                        "and pure game series excluded (a series that is also an arcade game stays); "
                        "{lo}–{hi}. Retrieved {day}.",
    "books-year": "First published — Wikidata P577 (earliest exact year) via QLever; literary works, novels "
                  "and written works with ≥ {poolMin} sitelinks; author (P50) required. Religious texts, "
                  "encyclopedias, periodicals, manga, comics, book series and treaties, declarations or other legal "
                  "texts excluded; names with a 4-digit "
                  "number or parentheses excluded; {lo}–{hi}. Retrieved {day}.",
    "albums-year": "Release year — Wikidata P577 (earliest exact year) via QLever; studio albums and albums "
                   "with ≥ {poolMin} sitelinks; performer (P175) required. Compilation, live, soundtrack, "
                   "single and EP releases, names with a 4-digit number or parentheses and same-named albums "
                   "(rival ≥ {rivalMin} sitelinks and ≥ 40%: both copies) excluded; at most 3 albums per "
                   "artist (by sitelinks); {lo}–{hi}. "
                   "Retrieved {day}.",
    "paintings-year": "Year created — Wikidata P571 (inception, exact year) via QLever; paintings, "
                      "frescos and murals (P31 = Q3305213 / Q134194 / Q219423) with ≥ {poolMin} sitelinks; artist (P170) required. Paintings whose "
                      "P571 values differ by more than 2 years, generic or shared titles, names in "
                      "parentheses and documented exceptions (Q311243: vandalized English label) excluded; "
                      "{lo}–{hi}. Retrieved {day}.",
}


def check_names(entry) -> tuple[str, tuple[str, ...]]:
    """A key check is a name or (display name, alternative labels)."""
    return (entry, (entry,)) if isinstance(entry, str) else (entry[0], tuple(entry[1]))


def find_key_item(items: list[dict], names: tuple[str, ...]) -> dict | None:
    """Exact label, or a long official title that starts with the name and ';'
    ("Frankenstein; or, The Modern Prometheus" for "Frankenstein")."""
    for name in names:
        found = find_label(items, name)
        if found:
            return found
    for name in names:
        prefix = name.casefold() + ";"
        found = next((it for it in items if it["label"].casefold().startswith(prefix)), None)
        if found:
            return found
    return None


def build_all(store: RawStore, generated_at: str, warnings: list[str]) -> list[tuple[dict, dict]]:
    day, now_year = generated_at[:10], int(generated_at[:4])
    sections = []
    for cid, cfg in CATEGORIES.items():
        result = build_category(store, cid, now_year)
        note = SOURCE_NOTES[cid].format(poolMin=cfg["poolMin"], rivalMin=cfg["rivalMin"],
                                        lo=cfg["years"][0], hi=cfg["years"][1], day=day)
        cat = make_category(cid, note, store.pick(f"qlever-{cid}", f"qlever-meta-{cid}"),
                            result["items"], generated_at)
        checks, alternatives = [], {}
        for entry in cfg["checks"]:
            name, names = check_names(entry)
            alternatives[name] = names
            found = find_key_item(cat["items"], names)
            if not found:
                warnings.append(f"{cid} check: '{name}' is not in the pool (see exclusions)")
            checks.append((name, found))
        absent = []
        for name in cfg["absent"]:
            found = find_label(cat["items"], name)
            if found:
                warnings.append(f"{cid} check: '{name}' must not be in the pool")
            absent.append((name, found))
        st = result["stats"]
        info = {"checks": checks, "absent": absent, "exclusions": result["exclusions"],
                "notes": [f"Query rows: {st['rows']}; works: {st['works']}; eligible before enrichment: "
                          f"{st['eligible']}; classes and {cfg['creatorName']} asked for the top ≤ "
                          f"{cfg.get('enrichLimit', ENRICH_LIMIT)} only ({st['pool']} asked, "
                          f"{st['batches']} batch(es)); lowest kept sitelinks: {st['minSitelinks']}"]
                + ([f"Artist limit: at most {cfg['maxPerCreator']} albums per artist (by sitelinks); "
                    f"{st['capped']} albums skipped by the limit"] if cfg.get("maxPerCreator") else [])}
        missing = [n for name, found in checks if not found for n in alternatives[name]]
        if missing:
            info["missingTrace"] = trace_missing(store, cid, missing, result["exclusions"], result["rowQids"])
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
