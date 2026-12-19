#!/usr/bin/env python3
"""SixUp - Phase 4B-3: one-off fame enrichment of the verified data pool.

Adds `famePercentile` (0..1, 1 = most famous) to every item of every data/categories/*.json file,
for the difficulty layer of the game engine (src/engine/difficulty.js, docs/game-rules.md §7).

Rules (docs/data-pipeline-standards.md):
  * Python standard library only. Only qlever.dev (Wikidata SPARQL) is contacted;
    en.wikipedia.org, www.wikidata.org and query.wikidata.org never (also not via redirects).
  * Every request: 25 s limit, at most 2 retries; HTTP 429 asking for <= 35 s is waited out.
  * Fame = Wikidata sitelinks (`?item wikibase:sitelinks ?n`, the direct predicate), the measure
    the pool builders already rank by. One flat `VALUES` query per category (<= 150 QIDs, no UNION),
    with a short pause between queries (QLever budget: 30 s of query time per 60 s).
  * The QID of an item is its `id` (Q123) or the `Wikidata Q123` of its `sourceRef`.
  * famePercentile = in-category percentile rank of the sitelinks count: rank / (n - 1) with
    0-based ranks of the ascending order; equal counts share their average rank; one item -> 0.5.
    Rounded to 4 decimals.
  * Categories without QIDs (World Bank, REST Countries) get the neutral 0.5 for every item.
  * Nothing else changes: no item is added, removed or reordered and no value, label or display text
    is touched. Each enriched category gets one `sources` entry for its sitelinks query (replaced on
    a re-run). Raw responses go to data/raw/fame/ (git-ignored); data/reports/fame-report.md
    lists the digests, counts and the most / least known items per category.
  * Fail-fast: if any query fails or any QID has no sitelinks row, no category file is written.

After a run (or after any pool builder rewrote a category file) run:
  python scripts/enrich_fame.py           # (again) — the pool builders do not keep famePercentile
  python scripts/validate_data_pool.py    # refreshes data/manifest.json (sha256 of every file)
The validator blocks the manifest while only some files carry famePercentile (schema drift).

Usage:
  python scripts/enrich_fame.py [--root PATH] [--offline-raw DIR] [--user-agent TEXT] [--resume]
    --offline-raw DIR  read the per-category responses from DIR/<category>.json instead of the network
                       (e.g. data/raw/fame from an earlier run); same output, no network call.
    --resume           query only the categories whose data/raw/fame/<category>.json (from an earlier,
                       rate-limited run) is missing or lacks a QID; reuse the others.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import http.client
import json
import re
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPT_VERSION = "1.0.0"
GENERATOR = f"scripts/enrich_fame.py v{SCRIPT_VERSION}"
FIELD = "famePercentile"
NEUTRAL_FAME = 0.5
DECIMALS = 4

HTTP_TIMEOUT_S = 25
HTTP_MAX_RETRIES = 2
RETRY_BACKOFF_S = (1.5, 3.0)
RETRYABLE_HTTP_CODES = {408, 425, 429, 500, 502, 503, 504}
RATE_LIMIT_MAX_WAIT_S = 35
RATE_LIMIT_MARGIN_S = 2
QUERY_PAUSE_S = 1.5
RETRY_IN_RE = re.compile(r"retry in\s*(\d+(?:\.\d+)?)\s*s", re.IGNORECASE)
USER_AGENT = "SixUp-DataBuilder/1.0 (+https://github.com/nexxus61/sixup)"

ALLOWED_HOSTS = frozenset({"qlever.dev"})
BLOCKED_HOSTS = frozenset({"en.wikipedia.org", "www.wikidata.org", "query.wikidata.org"})
QLEVER_URL = "https://qlever.dev/api/wikidata"
MAX_BATCH = 150

QID_RE = re.compile(r"^Q[1-9]\d*$")
SOURCE_REF_QID_RE = re.compile(r"\bWikidata (Q[1-9]\d*)\b")
SOURCE_NAME_PREFIX = "QLever Wikidata SPARQL: sitelinks for famePercentile"

SPARQL_PREFIXES = """PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wikibase: <http://wikiba.se/ontology#>
"""


class FetchError(RuntimeError):
    """A query could not be run or returned unusable data."""


class DataError(RuntimeError):
    """The data does not allow a safe enrichment."""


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


def http_fetch(url: str, *, user_agent: str, label: str) -> tuple[int, bytes]:
    """GET with a 25 s limit per attempt and at most HTTP_MAX_RETRIES retries."""
    check_host(url)
    last_error = "unknown error"
    for attempt in range(HTTP_MAX_RETRIES + 1):
        started = time.monotonic()
        try:
            request = urllib.request.Request(url, headers={
                "User-Agent": user_agent, "Accept": "application/sparql-results+json",
                "Accept-Encoding": "identity"})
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
                print(f"  [ok] {label} (HTTP {status}, {time.monotonic() - started:.1f} s)", flush=True)
                return status, b"".join(chunks)
        except urllib.error.HTTPError as exc:
            try:
                body = exc.read(300).decode("utf-8", "replace").strip()
            except Exception:  # pragma: no cover - best effort only
                body = ""
            last_error = f"HTTP {exc.code}" + (f"; first 300 chars: {body!r}" if body else "")
            if exc.code not in RETRYABLE_HTTP_CODES:
                raise FetchError(f"{label}: {last_error}") from exc
            if exc.code == 429:
                asked = rate_limit_wait_s(getattr(exc, "headers", None), body)
                if asked is not None and asked > RATE_LIMIT_MAX_WAIT_S:
                    raise FetchError(f"{label}: rate limited for {asked:g} s (> {RATE_LIMIT_MAX_WAIT_S} s), "
                                     f"not waiting; {last_error}") from exc
                if asked is not None and attempt < HTTP_MAX_RETRIES:
                    time.sleep(asked + RATE_LIMIT_MARGIN_S)
                    continue
        except (urllib.error.URLError, TimeoutError, socket.timeout,
                ConnectionError, http.client.HTTPException) as exc:
            last_error = f"{type(exc).__name__}: {exc}"
        if attempt < HTTP_MAX_RETRIES:
            wait = RETRY_BACKOFF_S[min(attempt, len(RETRY_BACKOFF_S) - 1)]
            print(f"  [retry {attempt + 1}/{HTTP_MAX_RETRIES}] {label}: {last_error}", flush=True)
            time.sleep(wait)
    raise FetchError(f"{label}: failed after {HTTP_MAX_RETRIES + 1} attempts ({last_error})")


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


def enrich_category(data: dict, sitelinks: dict[str, int] | None, source: dict | None) -> dict:
    """A copy of the category with famePercentile on every item.

    sitelinks None = a category without QIDs: every item gets the neutral 0.5. Otherwise every item
    needs a QID with a sitelinks count (DataError if not). `source` replaces an earlier sitelinks
    entry in `sources` (or is appended).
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
        kept = [s for s in out.get("sources", []) if not str(s.get("name", "")).startswith(SOURCE_NAME_PREFIX)]
        out["sources"] = kept + [source]
    return out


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
def fetch_category(cid: str, qids: list[str], *, user_agent: str, offline_raw: Path | None,
                   raw_dir: Path) -> tuple[dict[str, int], dict, bytes]:
    label = f"{SOURCE_NAME_PREFIX} ({cid}, {len(qids)} items)"
    if offline_raw is not None:
        data = (offline_raw / f"{cid}.json").read_bytes()
        retrieved = None
        meta_path = offline_raw / f"{cid}.meta.json"
        if meta_path.exists():
            retrieved = json.loads(meta_path.read_text(encoding="utf-8")).get("retrievedAt")
        retrieved = retrieved or utc_now_iso()
    else:
        url = QLEVER_URL + "?" + urllib.parse.urlencode({"query": build_query(qids)})
        status, data = http_fetch(url, user_agent=user_agent, label=label)
        if status != 200:
            raise FetchError(f"{label}: HTTP {status}")
        retrieved = utc_now_iso()
        raw_dir.mkdir(parents=True, exist_ok=True)
        (raw_dir / f"{cid}.json").write_bytes(data)
        (raw_dir / f"{cid}.meta.json").write_text(json.dumps({"retrievedAt": retrieved}) + "\n", encoding="utf-8")
    sitelinks = parse_sitelinks(data, label)
    source = {"name": label, "url": QLEVER_URL, "retrievedAt": retrieved,
              "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}
    return sitelinks, source, data


def cached_covers(raw_dir: Path, cid: str, qids: list[str]) -> bool:
    """True when an earlier run's raw response for `cid` (and its meta file) has a row for every QID."""
    path, meta = raw_dir / f"{cid}.json", raw_dir / f"{cid}.meta.json"
    if not (path.is_file() and meta.is_file()):
        return False
    try:
        sitelinks = parse_sitelinks(path.read_bytes(), cid)
    except (FetchError, OSError):
        return False
    return all(q in sitelinks for q in qids)


def write_report(path: Path, rows: list[dict], generated_at: str) -> None:
    lines = [
        "# SixUp — Fame enrichment report (Phase 4B-3)", "",
        f"- Generator: `{GENERATOR}`; generated {generated_at}.",
        "- Field: `famePercentile` = in-category percentile rank of Wikidata sitelinks "
        "(`wikibase:sitelinks`, via QLever); ties share their average rank; 1 = most known.",
        "- Categories without QIDs get the neutral 0.5 for every item.", "",
        "## Categories", "",
        "| Category | Items | Source | Sitelinks min / median / max | sha256 |",
        "|---|---:|---|---|---|",
    ]
    for r in rows:
        if r["neutral"]:
            lines.append(f"| {r['id']} | {r['n']} | neutral 0.5 (no QIDs) | — | — |")
        else:
            c = sorted(r["counts"])
            lines.append(f"| {r['id']} | {r['n']} | QLever sitelinks | {c[0]} / {c[len(c) // 2]} / {c[-1]} | "
                         f"`{r['sha256']}` |")
    lines += ["", "## Most and least known (by sitelinks)", ""]
    for r in rows:
        if r["neutral"]:
            continue
        ranked = sorted(zip(r["counts"], r["labels"]), key=lambda t: (-t[0], t[1]))
        top = ", ".join(f"{label} ({n})" for n, label in ranked[:3])
        low = ", ".join(f"{label} ({n})" for n, label in ranked[-3:])
        lines.append(f"- **{r['id']}** — most: {top}; least: {low}")
    lines.append("")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--offline-raw", type=Path, default=None)
    parser.add_argument("--user-agent", default=USER_AGENT)
    parser.add_argument("--resume", action="store_true",
                        help="reuse data/raw/fame/<id>.json from an earlier run when it covers every QID")
    args = parser.parse_args(argv)
    folder = args.root / "data" / "categories"
    files = sorted(folder.glob("*.json"))
    if not files:
        print(f"FAILED: no category files in {folder}", file=sys.stderr)
        return 1
    raw_dir = args.root / "data" / "raw" / "fame"
    outputs: list[tuple[Path, str]] = []
    rows = []
    try:
        for n, path in enumerate(files):
            data = json.loads(path.read_text(encoding="utf-8"))
            cid = data["id"]
            qids = [item_qid(item) for item in data["items"]]
            if not any(qids):
                enriched = enrich_category(data, None, None)
                rows.append({"id": cid, "n": len(qids), "neutral": True})
            else:
                unique = list(dict.fromkeys(q for q in qids if q))
                offline = args.offline_raw
                if offline is None and args.resume and cached_covers(raw_dir, cid, unique):
                    offline = raw_dir
                    print(f"  [cached] {cid}: reusing {raw_dir / (cid + '.json')}", flush=True)
                if n and offline is None:
                    time.sleep(QUERY_PAUSE_S)
                sitelinks, source, raw = fetch_category(cid, unique, user_agent=args.user_agent,
                                                        offline_raw=offline, raw_dir=raw_dir)
                enriched = enrich_category(data, sitelinks, source)
                rows.append({"id": cid, "n": len(qids), "neutral": False, "sha256": source["sha256"],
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
    print(f"PASSED: {len(rows)} categories ({enriched_count} by sitelinks, {len(rows) - enriched_count} neutral); "
          "now run scripts/validate_data_pool.py to refresh data/manifest.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
