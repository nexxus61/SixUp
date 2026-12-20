#!/usr/bin/env python3
"""SixUp - Phase 4B-4: Turkish card names (data/i18n/tr.json) from Wikidata labels.

Reads every data/categories/*.json file (read only: nothing in the pool changes) and writes
  * data/i18n/tr.json            {"version": 1, "generator", "generatedAt", "items": {key: Turkish label}}
  * data/reports/i18n-tr-report.md   coverage per category, translated / original counts, long labels
for the Türkçe interface (src/i18n/index.js: getItemLabel() looks up "category_id:item_id" first, then the
bare QID, and falls back to the English `label`). Only labels that differ from the English one are written,
so the file stays small; a card without an entry simply shows its English name.

Sources (Python standard library only, the HTTP layer of scripts/enrich_fame.py: host allow-list,
descriptive User-Agent, 0.25 s between requests, Retry-After / exponential backoff on 429 / 5xx, at most 5
attempts, fail-fast):
  * the 27 categories with QIDs (the item `id`, or `Wikidata Q…` in its `sourceRef` for the capitals):
      https://www.wikidata.org/w/api.php?action=wbgetentities&ids=Q1|Q2|…&props=labels&languages=tr
      &redirects=yes&format=json                                  (at most 50 QIDs per request)
  * the 4 country categories without QIDs (World Bank / REST Countries ids), by their English Wikipedia
    title (the label, or enrich_fame.COUNTRY_TITLE_ALIASES), as in enrich_fame.py:
      https://www.wikidata.org/w/api.php?action=wbgetentities&sites=enwiki&titles=A|B|…
      &props=labels|sitelinks&languages=tr&sitefilter=enwiki&redirects=yes&format=json
    (at most 50 titles per request; a title the batch misses is asked once more on its own with
    normalize=yes; more than 10 % unmatched titles in a category fails the run).
  `languages=tr` without `languagefallback`: an entity without a Turkish label returns none (never English).

Three groups of categories (CATEGORY_GROUPS):
  1. full      — countries (4), capitals, elements, historical events, inventions, landmarks (2), mountains,
                 islands, bridges, solar system, famous people: every Turkish label is used.
  2. selective — books, paintings, films (3), TV series (2), universities, stadiums, football clubs: the
                 Turkish label is used only when it is a real local title, i.e. when it still differs from the
                 English label after ignoring case, accents, punctuation and spacing ("Fight Club" →
                 "Dövüş Kulübü" is used; "Amélie" / "Amelie" is not).
  3. original  — bands, albums, video games, websites / apps, companies, Olympic host cities: always the original
                 name; only an entry of data/i18n/tr_overrides.json gives one a Turkish name. (Phase 4B-4b: the
                 Olympic cards carry the QID of the Games, whose Turkish label is "1904 Yaz Olimpiyatları" — the
                 answer; the city names come from scoped "olympic-host-cities:Q…" overrides instead.)
Every label is cleaned first: NFC, single spaces, a trailing disambiguation in parentheses ("(film)",
"(dizi)", "(roman)", …) removed unless the English label has one too; in groups 1-2 a lower-case first letter
is upper-cased the Turkish way ("hidrojen" → "Hidrojen", "ışık" → "Işık", "iPhone"-style names stay in
group 3). A label that is empty or identical to the English one is not written.

Year-spoiler filter (Phase 4B-4b): on a card of a year category (unit "year") or whose numeric answer lies in
1000–2099, a Wikidata label is rejected — the card keeps its English name — when it holds a 4-digit year
(1000–2099) that the English label does not, or the card's own answer (str(abs(int(value))), e.g. "1893" or the
"499" of 499 BCE) that the English label does not ("FC Basel" → "FC Basel 1893", "Russo-Georgian War" → "2008
Güney Osetya Savaşı"). A year the English label already shows is kept ("2001: A Space Odyssey" → "2001: Bir Uzay
Destanı"). Rejections are listed in the report's "Rejected as spoiler" section. Overrides are explicit decisions
and are not filtered.

Last, data/i18n/tr_overrides.json ({"Q42": "Douglas Adams", "country-area:USA": "ABD", "Q2": null}; keys
starting with "_" are comments) replaces the result of a matching item: a string sets the Turkish name, null
keeps the English one. A "category_id:item_id" key wins over a QID key (the item's own QID). Overrides that
match no item are listed in the report (never an error: the pool may have changed).

Keys of tr.json: the bare QID when every category that holds the QID ends with the same Turkish name, else
"category_id:item_id" (also for every item without a QID: capitals and countries use their ISO3 ids).

Raw caches go to data/raw/i18n/ (git-ignored). Fail-fast: if any request fails, an override file is invalid or
a country category has too many unmatched titles, nothing is written. The GitHub Actions workflow
.github/workflows/build-i18n.yml runs this script, writes the report to the job summary and (unless dry_run)
commits data/i18n/tr.json and the report to main.

Usage:
  python scripts/build_i18n_tr.py [--root PATH] [--offline-raw DIR] [--resume] [--user-agent TEXT]
                                  [--overrides PATH]
    --offline-raw DIR  read the per-category label caches DIR/<category>.json (e.g. data/raw/i18n of an
                       earlier run) instead of the network.
    --resume           reuse the caches in data/raw/i18n/ that cover every QID / title of their category.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import enrich_fame as ef  # noqa: E402  (shared HTTP layer, QID / title helpers and the country aliases)

SCRIPT_VERSION = "1.1.0"
GENERATOR = f"scripts/build_i18n_tr.py v{SCRIPT_VERSION}"
FORMAT_VERSION = 1
LANG = "tr"
OUTPUT_PATH = Path("data") / "i18n" / "tr.json"
OVERRIDES_PATH = Path("data") / "i18n" / "tr_overrides.json"
REPORT_PATH = Path("data") / "reports" / "i18n-tr-report.md"
RAW_DIR = Path("data") / "raw" / "i18n"
CACHE_FORMAT = "sixup-i18n-tr-labels/1"
LONG_LABEL = 45                       # report labels of this many characters or more
MAX_LABEL = 120                       # longer labels (Wikidata or overrides) are refused
MAX_UNMATCHED_SHARE = ef.MAX_UNMATCHED_SHARE
MAX_SINGLE_TITLE_REQUESTS = ef.MAX_SINGLE_TITLE_REQUESTS
EXAMPLES = 3                          # translated examples per category in the report
SOURCE_LABEL = "Wikidata API wbgetentities (labels, languages=tr)"

GROUP_FULL = "full"
GROUP_SELECTIVE = "selective"
GROUP_ORIGINAL = "original"
GROUP_NAMES = {GROUP_FULL: "Full Turkish", GROUP_SELECTIVE: "Selective / culture", GROUP_ORIGINAL: "Original kept"}
CATEGORY_GROUPS = {
    # 1. full Turkish
    "countries-gdp": GROUP_FULL, "countries-gdp-per-capita": GROUP_FULL, "country-area": GROUP_FULL,
    "country-population": GROUP_FULL, "capitals-latitude": GROUP_FULL, "chemical-elements": GROUP_FULL,
    "historical-events": GROUP_FULL, "inventions": GROUP_FULL, "landmarks-built": GROUP_FULL,
    "landmarks-height": GROUP_FULL, "mountain-peaks": GROUP_FULL, "islands-area": GROUP_FULL,
    "bridges-length": GROUP_FULL, "solar-system-bodies": GROUP_FULL, "famous-people-born": GROUP_FULL,
    # 2. selective / culture
    "books-year": GROUP_SELECTIVE, "paintings-year": GROUP_SELECTIVE, "movies-box-office": GROUP_SELECTIVE,
    "movies-runtime": GROUP_SELECTIVE, "movies-year": GROUP_SELECTIVE, "tv-series-debut": GROUP_SELECTIVE,
    "tv-series-episodes": GROUP_SELECTIVE, "universities-founded": GROUP_SELECTIVE,
    "stadiums-capacity": GROUP_SELECTIVE, "football-clubs-founded": GROUP_SELECTIVE,
    # 3. original names kept
    "bands-formed": GROUP_ORIGINAL, "albums-year": GROUP_ORIGINAL, "video-games-year": GROUP_ORIGINAL,
    "websites-apps-launch": GROUP_ORIGINAL, "companies-founded": GROUP_ORIGINAL,
    # the Olympic cards' QIDs are the Games ("1904 Yaz Olimpiyatları" would give the answer away): city names
    # come only from data/i18n/tr_overrides.json ("olympic-host-cities:Q…")
    "olympic-host-cities": GROUP_ORIGINAL,
}
TITLE_CATEGORIES = ef.TITLE_CATEGORIES
QID_RE = ef.QID_RE
ITEM_KEY_RE = re.compile(r"^([a-z0-9][a-z0-9-]*):(\S(?:.*\S)?)$")
TRAILING_PAREN_RE = re.compile(r"\s*\(([^()]*)\)$")
YEAR_RE = re.compile(r"(?<!\d)(1\d{3}|20\d{2})(?!\d)")   # a 4-digit year 1000–2099, not part of a longer number
YEAR_UNITS = {"year"}
YEAR_VALUE_RANGE = (1000, 2099)

FetchError = ef.FetchError
DataError = ef.DataError


# --------------------------------------------------------------------------
# Pure helpers (unit-tested offline)
# --------------------------------------------------------------------------
def clean_spaces(text: str) -> str:
    """NFC, straight apostrophes kept as they are, single spaces, trimmed."""
    return " ".join(unicodedata.normalize("NFC", str(text)).split())


def strip_disambiguation(label: str, english: str) -> str:
    """Drop one trailing "(…)" ("Titanik (film)" → "Titanik") unless the English label ends with one too."""
    if TRAILING_PAREN_RE.search(english or ""):
        return label
    stripped = TRAILING_PAREN_RE.sub("", label).strip()
    return stripped or label


def turkish_capitalize(text: str) -> str:
    """Upper-case a lower-case first letter with Turkish rules (i → İ, ı → I); anything else unchanged."""
    if not text or not text[0].islower():
        return text
    first = {"i": "İ", "ı": "I"}.get(text[0], text[0].upper())
    return first + text[1:]


def compare_key(text: str) -> str:
    """Case-, accent-, punctuation- and spacing-free form ("L'Étranger" → "letranger"); ı / İ fold to i."""
    folded = unicodedata.normalize("NFKD", str(text).replace("ı", "i").replace("İ", "I").casefold())
    letters = [c for c in folded if not unicodedata.combining(c) and (c.isalnum() or c.isspace())]
    return "".join("".join(letters).split())


def clean_label(raw, english: str, group: str) -> str | None:
    """The Turkish label to write for one item of a group, or None (no label, refused, or same as English)."""
    if group == GROUP_ORIGINAL or not isinstance(raw, str):
        return None
    label = strip_disambiguation(clean_spaces(raw), english)
    if not label or len(label) > MAX_LABEL:
        return None
    label = turkish_capitalize(label)
    english = clean_spaces(english)
    if label == english:
        return None
    if group == GROUP_SELECTIVE and compare_key(label) == compare_key(english):
        return None
    return label


def is_year_context(category: dict, item: dict) -> bool:
    """True for a card whose answer is a year: a year category, or a numeric answer in 1000–2099."""
    if str(category.get("unit", "")).strip().lower() in YEAR_UNITS:
        return True
    value = item.get("value")
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return YEAR_VALUE_RANGE[0] <= value <= YEAR_VALUE_RANGE[1]


def _number_in(token: str, text: str) -> bool:
    return re.search(rf"(?<!\d){re.escape(token)}(?!\d)", text) is not None


def spoiler_reason(label: str, english: str, value) -> str | None:
    """Why a Turkish label gives a year card's answer away (None when it does not).

    Rejected: a 4-digit year (1000–2099) that the English label does not hold, or the card's own answer
    (str(abs(int(value)))) that the English label does not hold. Call it only in a year context.
    """
    english = clean_spaces(english)
    for year in YEAR_RE.findall(label):
        if not _number_in(year, english):
            return f"year {year}"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        answer = str(abs(int(value)))
        if _number_in(answer, label) and not _number_in(answer, english):
            return f"answer {answer}"
    return None


def item_title(item: dict) -> str:
    """The English Wikipedia title of a country item (its label, or the alias of enrich_fame.py)."""
    return ef.item_title(item)


def wbgetentities_labels_url(qids: list[str]) -> str:
    """The labels request for 1..50 QIDs (Turkish only, redirects resolved)."""
    if not qids or len(qids) > ef.WIKIDATA_BATCH:
        raise DataError(f"a wbgetentities batch needs 1..{ef.WIKIDATA_BATCH} QIDs (got {len(qids)})")
    if not all(QID_RE.match(q) for q in qids):
        raise DataError("invalid QID in batch")
    params = {"action": "wbgetentities", "ids": "|".join(qids), "props": "labels", "languages": LANG,
              "redirects": "yes", "format": "json"}
    return ef.WIKIDATA_API_URL + "?" + urllib.parse.urlencode(params)


def wbgetentities_title_labels_url(titles: list[str], *, normalize: bool = False) -> str:
    """The labels request for 1..50 English Wikipedia titles (plus their enwiki sitelink, to match them)."""
    if not titles or len(titles) > ef.WIKIDATA_BATCH:
        raise DataError(f"a wbgetentities title batch needs 1..{ef.WIKIDATA_BATCH} titles (got {len(titles)})")
    if any(not str(t).strip() or "|" in str(t) for t in titles):
        raise DataError("invalid title in batch (empty or containing '|')")
    if normalize and len(titles) != 1:
        raise DataError("normalize=yes needs exactly one title")
    params = {"action": "wbgetentities", "sites": ef.TITLE_SITE, "titles": "|".join(titles),
              "props": "labels|sitelinks", "languages": LANG, "sitefilter": ef.TITLE_SITE,
              "redirects": "yes", "format": "json"}
    if normalize:
        params["normalize"] = "yes"
    return ef.WIKIDATA_API_URL + "?" + urllib.parse.urlencode(params)


def _entities(data: bytes, label: str) -> tuple[dict, dict]:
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
        raise FetchError(f"{label}: no `entities` object (top-level keys: {keys})")
    return parsed, entities


def tr_label_of(record: dict) -> str | None:
    labels = record.get("labels")
    own = labels.get(LANG) if isinstance(labels, dict) else None
    value = own.get("value") if isinstance(own, dict) else None
    return value if isinstance(value, str) and value.strip() else None


def parse_labels(data: bytes, requested: list[str], label: str) -> tuple[dict[str, str | None], list[str]]:
    """({requested QID: Turkish label or None}, [QIDs the API reports missing]) of one wbgetentities response.

    A redirected QID gets its target's label (the API resolves it with redirects=yes and names the origin in
    `redirects.from`).
    """
    _, entities = _entities(data, label)
    index: dict[str, dict] = {}
    for key, record in entities.items():
        if not isinstance(record, dict):
            continue
        index.setdefault(str(key), record)
        redirect = record.get("redirects")
        if isinstance(redirect, dict) and redirect.get("from"):
            index.setdefault(str(redirect["from"]), record)
    labels: dict[str, str | None] = {}
    missing: list[str] = []
    for qid in requested:
        record = index.get(qid)
        if record is None or "missing" in record:
            missing.append(qid)
            continue
        labels[qid] = tr_label_of(record)
    return labels, missing


def parse_title_labels(data: bytes, requested: list[str], label: str) -> dict[str, dict]:
    """{requested title: {"qid", "label"}} of one title lookup, matched by the entity's own enwiki title."""
    parsed, entities = _entities(data, label)
    by_title: dict[str, dict] = {}
    for key, record in entities.items():
        if not isinstance(record, dict) or "missing" in record:
            continue
        links = record.get("sitelinks")
        own = links.get(ef.TITLE_SITE) if isinstance(links, dict) else None
        qid = str(record.get("id") or key)
        if isinstance(own, dict) and own.get("title") and QID_RE.match(qid):
            by_title.setdefault(ef.clean_title(own["title"]), {"qid": qid, "label": tr_label_of(record)})
    normalized: dict[str, str] = {}
    block = parsed.get("normalized")
    for entry in (block.values() if isinstance(block, dict) else block if isinstance(block, list) else []):
        if isinstance(entry, dict) and entry.get("from") and entry.get("to"):
            normalized[ef.clean_title(entry["from"])] = ef.clean_title(entry["to"])
    out: dict[str, dict] = {}
    for title in requested:
        key = ef.clean_title(title)
        match = by_title.get(normalized.get(key, key)) or by_title.get(key)
        if match is not None:
            out[title] = match
    return out


def load_overrides(path: Path) -> dict[str, str | None]:
    """data/i18n/tr_overrides.json: {"Q…" | "category_id:item_id": "Turkish name" | null}; "_" keys skipped."""
    if not path.exists():
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except ValueError as exc:
        raise DataError(f"{path}: not valid JSON ({exc})") from exc
    if not isinstance(raw, dict):
        raise DataError(f"{path}: must be a JSON object")
    out: dict[str, str | None] = {}
    for key, value in raw.items():
        if key.startswith("_"):
            continue
        if not (QID_RE.match(key) or ITEM_KEY_RE.match(key)):
            raise DataError(f"{path}: invalid key {key!r} (use Q123 or category_id:item_id)")
        if value is None:
            out[key] = None
            continue
        if not isinstance(value, str) or not clean_spaces(value) or len(clean_spaces(value)) > MAX_LABEL:
            raise DataError(f"{path}: {key!r} must be a non-empty name of at most {MAX_LABEL} characters or null")
        out[key] = clean_spaces(value)
    return out


def override_for(overrides: dict, cid: str, item: dict) -> tuple[str, str | None] | None:
    """(key, value) of the override that applies to an item: "cid:id" first, then its QID; else None."""
    scoped = f"{cid}:{item.get('id')}"
    if scoped in overrides:
        return scoped, overrides[scoped]
    qid = ef.item_qid(item)
    if qid and qid in overrides:
        return qid, overrides[qid]
    return None


def resolve_category(category: dict, raw_labels: dict[str, str | None], overrides: dict) -> dict:
    """Per-item decisions of one category.

    raw_labels: {QID or title: Wikidata Turkish label or None}. Returns {"rows": [...], "used_overrides": set}
    where each row is {"item", "qid", "english", "raw", "label", "via", "spoiler"} and via is "wikidata",
    "override", "override-english", "no-label", "same", "spoiler", "group" or "unmatched". A "spoiler" row
    (year-spoiler filter) keeps its reason and the rejected label in `spoiler` even when an override wins.
    """
    cid = category["id"]
    group = CATEGORY_GROUPS.get(cid)
    if group is None:
        raise DataError(f"{cid}: no group in CATEGORY_GROUPS (add the new category to one of the 3 groups)")
    rows = []
    used: set[str] = set()
    for item in category["items"]:
        english = str(item.get("label", ""))
        qid = ef.item_qid(item)
        lookup = item_title(item) if cid in TITLE_CATEGORIES else qid
        raw = raw_labels.get(lookup) if lookup else None
        if group == GROUP_ORIGINAL:
            label, via = None, "group"
        elif lookup is None or lookup not in raw_labels:
            label, via = None, "unmatched"
        elif raw is None:
            label, via = None, "no-label"
        else:
            label = clean_label(raw, english, group)
            via = "wikidata" if label else "same"
        spoiler = None
        if label and is_year_context(category, item):
            reason = spoiler_reason(label, english, item.get("value"))
            if reason:
                spoiler = {"label": label, "reason": reason}
                label, via = None, "spoiler"
        hit = override_for(overrides, cid, item)
        if hit:
            key, value = hit
            used.add(key)
            if value is None:
                label, via = None, "override-english"
            else:
                label = value if value != clean_spaces(english) else None
                via = "override" if label else "override-english"
        rows.append({"item": item, "qid": qid, "english": english, "raw": raw, "label": label, "via": via,
                     "spoiler": spoiler})
    return {"category": cid, "group": group, "rows": rows, "used_overrides": used}


def build_items(results: list[dict]) -> dict[str, str]:
    """The tr.json `items`: bare QID when every category holding it agrees, else "category_id:item_id"."""
    by_qid: dict[str, list[str | None]] = {}
    for result in results:
        for row in result["rows"]:
            if row["qid"] and QID_RE.match(str(row["item"].get("id", ""))):
                by_qid.setdefault(row["qid"], []).append(row["label"])
    shared = {q for q, labels in by_qid.items() if labels[0] is not None and all(x == labels[0] for x in labels)}
    items: dict[str, str] = {}
    for result in results:
        cid = result["category"]
        for row in result["rows"]:
            if row["label"] is None:
                continue
            item_id = str(row["item"].get("id", ""))
            if QID_RE.match(item_id) and item_id in shared:
                items[item_id] = row["label"]
            else:
                items[f"{cid}:{item_id}"] = row["label"]
    return dict(sorted(items.items()))


def output_document(items: dict[str, str], generated_at: str) -> dict:
    return {"version": FORMAT_VERSION, "generator": GENERATOR, "generatedAt": generated_at, "items": items}


def category_stats(result: dict) -> dict:
    rows = result["rows"]
    translated = sum(1 for r in rows if r["label"])
    vias = {}
    for r in rows:
        vias[r["via"]] = vias.get(r["via"], 0) + 1
    return {
        "category": result["category"], "group": result["group"], "items": len(rows),
        "translated": translated, "original": len(rows) - translated,
        "coverage": round(100.0 * translated / len(rows), 1) if rows else 0.0,
        "wikidata": vias.get("wikidata", 0), "overrides": vias.get("override", 0) + vias.get("override-english", 0),
        "no_label": vias.get("no-label", 0), "same": vias.get("same", 0), "unmatched": vias.get("unmatched", 0),
        "spoilers": [(r["english"], r["spoiler"]["label"], r["spoiler"]["reason"], r["label"])
                     for r in rows if r.get("spoiler")],
        "examples": [(r["english"], r["label"]) for r in rows if r["label"]][:EXAMPLES],
        "long": [(r["english"], r["label"]) for r in rows if r["label"] and len(r["label"]) >= LONG_LABEL],
    }


def _md(text: str) -> str:
    return str(text).replace("|", "\\|")


def render_report(results: list[dict], items: dict[str, str], *, generated_at: str, sources: list[dict],
                  unused_overrides: list[str], dry_note: str = "") -> str:
    stats = [category_stats(r) for r in sorted(results, key=lambda r: (list(GROUP_NAMES).index(r["group"]),
                                                                        r["category"]))]
    total = sum(s["items"] for s in stats)
    translated = sum(s["translated"] for s in stats)
    lines = [
        "# Turkish card names report (data/i18n/tr.json)",
        "",
        f"Generated by `{GENERATOR}` at {generated_at}.{(' ' + dry_note) if dry_note else ''}",
        "",
        f"- Cards: **{total}** in {len(stats)} categories; Turkish names written: **{translated}** "
        f"({(100.0 * translated / total if total else 0):.1f} %); `tr.json` entries: **{len(items)}** "
        "(a QID shared by several categories is written once).",
        "- Every other card shows its English name (fallback in `getItemLabel()`).",
        f"- Year-spoiler filter: **{sum(len(s['spoilers']) for s in stats)}** Wikidata labels rejected (a year or "
        "the card's answer that the English name does not show).",
        "- Groups: **Full Turkish** — every Wikidata Turkish label; **Selective / culture** — only a real local "
        "title (not just case / accents / punctuation); **Original kept** — never, except "
        "`data/i18n/tr_overrides.json`.",
        "",
        "## Coverage per category",
        "",
        "| Category | Group | Cards | Turkish | Original | Coverage | Wikidata | Overrides | No tr label | "
        "Same as English | Unmatched | Spoilers |",
        "| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for s in stats:
        lines.append(f"| `{s['category']}` | {GROUP_NAMES[s['group']]} | {s['items']} | {s['translated']} | "
                     f"{s['original']} | {s['coverage']:.1f} % | {s['wikidata']} | {s['overrides']} | "
                     f"{s['no_label']} | {s['same']} | {s['unmatched']} | {len(s['spoilers'])} |")
    lines += ["", "## Rejected as spoiler", "",
              "Wikidata labels of year cards that show a year or the card's answer the English name does not; "
              "the card keeps its English name unless an override names it.", ""]
    spoiler_rows = [(s["category"], *row) for s in stats for row in s["spoilers"]]
    if spoiler_rows:
        lines += ["| Category | English | Rejected Wikidata label | Reason | Shown |", "| :--- | :--- | :--- | :--- | :--- |"]
        lines += [f"| `{c}` | {_md(en)} | {_md(rejected)} | {reason} | {_md(shown or en)} |"
                  for c, en, rejected, reason, shown in spoiler_rows]
    else:
        lines.append("None.")
    lines += ["", f"## Long Turkish names ({LONG_LABEL}+ characters)", ""]
    long_rows = [(s["category"], en, tr) for s in stats for en, tr in s["long"]]
    if long_rows:
        lines += ["| Category | English | Turkish | Length |", "| :--- | :--- | :--- | ---: |"]
        lines += [f"| `{c}` | {_md(en)} | {_md(tr)} | {len(tr)} |" for c, en, tr in long_rows]
    else:
        lines.append("None.")
    lines += ["", "## Examples", ""]
    for s in stats:
        if s["examples"]:
            joined = "; ".join(f"{_md(en)} → {_md(tr)}" for en, tr in s["examples"])
            lines.append(f"- `{s['category']}`: {joined}")
    lines += ["", "## Overrides", ""]
    if unused_overrides:
        lines.append("Entries of `data/i18n/tr_overrides.json` that match no card (check them): "
                     + ", ".join(f"`{k}`" for k in unused_overrides) + ".")
    else:
        lines.append("Every override matches a card (or the file is empty).")
    lines += ["", "## Sources", ""]
    if sources:
        lines += ["| Category | Source | Requests | Retrieved | SHA-256 of the responses |",
                  "| :--- | :--- | ---: | :--- | :--- |"]
        for src in sources:
            lines.append(f"| `{src['category']}` | {src['source']} | {src['requests']} | {src['retrievedAt']} | "
                         f"`{src['sha256']}` |")
    else:
        lines.append("No Wikidata request (every category is in the Original kept group).")
    return "\n".join(lines) + "\n"


# --------------------------------------------------------------------------
# Network (through the HTTP layer of enrich_fame.py) and caches
# --------------------------------------------------------------------------
def fetch_qid_labels(qids: list[str], *, user_agent: str, label: str, pacer: ef.Pacer
                     ) -> tuple[dict[str, str | None], list[str], list[bytes]]:
    labels: dict[str, str | None] = {}
    missing: list[str] = []
    responses: list[bytes] = []
    for batch in ef.chunked(list(dict.fromkeys(qids))):
        pacer.wait()
        request_label = f"{label} [request {len(responses) + 1}, {len(batch)} QIDs]"
        status, data = ef.http_fetch(wbgetentities_labels_url(batch), user_agent=user_agent, label=request_label,
                                     source=ef.SOURCE_WIKIDATA)
        if status != 200:
            raise FetchError(f"{request_label}: HTTP {status}")
        responses.append(data)
        found, gone = parse_labels(data, batch, request_label)
        labels.update(found)
        missing += gone
    return labels, missing, responses


def fetch_title_labels(titles: list[str], *, user_agent: str, label: str, pacer: ef.Pacer
                       ) -> tuple[dict[str, str | None], dict[str, str], list[str], list[bytes]]:
    labels: dict[str, str | None] = {}
    qids: dict[str, str] = {}
    responses: list[bytes] = []
    wanted = list(dict.fromkeys(titles))

    def request(batch: list[str], normalize: bool) -> None:
        pacer.wait()
        kind = "normalize" if normalize else f"{len(batch)} titles"
        request_label = f"{label} [request {len(responses) + 1}, {kind}]"
        status, data = ef.http_fetch(wbgetentities_title_labels_url(batch, normalize=normalize),
                                     user_agent=user_agent, label=request_label, source=ef.SOURCE_WIKIDATA)
        if status != 200:
            raise FetchError(f"{request_label}: HTTP {status}")
        responses.append(data)
        for title, match in parse_title_labels(data, batch, request_label).items():
            labels[title], qids[title] = match["label"], match["qid"]

    for batch in ef.chunked(wanted):
        request(batch, False)
    for title in [t for t in wanted if t not in labels][:MAX_SINGLE_TITLE_REQUESTS]:
        request([title], True)
    unmatched = [t for t in wanted if t not in labels]
    return labels, qids, unmatched, responses


def lookups_of(category: dict) -> list[str]:
    """The QIDs (or, for a country category, the enwiki titles) whose labels a category needs."""
    cid = category["id"]
    if CATEGORY_GROUPS.get(cid) == GROUP_ORIGINAL:
        return []
    if cid in TITLE_CATEGORIES:
        return list(dict.fromkeys(item_title(item) for item in category["items"]))
    return list(dict.fromkeys(q for q in (ef.item_qid(item) for item in category["items"]) if q))


def read_cache(path: Path, cid: str) -> dict | None:
    try:
        cache = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(cache, dict) or cache.get("format") != CACHE_FORMAT or cache.get("category") != cid:
        return None
    if not isinstance(cache.get("labels"), dict):
        return None
    return cache


def category_labels(category: dict, *, user_agent: str, pacer: ef.Pacer, raw_dir: Path,
                    offline_dir: Path | None, resume: bool) -> tuple[dict[str, str | None], dict | None]:
    """(labels {QID or title: Turkish label or None}, source entry or None) of one category."""
    cid = category["id"]
    wanted = lookups_of(category)
    if not wanted:
        return {}, None
    cache_path = (offline_dir or raw_dir) / f"{cid}.json"
    if offline_dir is not None or resume:
        cache = read_cache(cache_path, cid)
        if cache is not None and all(w in cache["labels"] or w in cache.get("unmatched", []) for w in wanted):
            print(f"[cache] {cid}: {len(wanted)} {'titles' if cid in TITLE_CATEGORIES else 'QIDs'} "
                  f"from {cache_path}", flush=True)
            return cache["labels"], {"category": cid, "source": cache.get("source", SOURCE_LABEL),
                                     "requests": cache.get("requests", 0), "retrievedAt": cache.get("retrievedAt", "?"),
                                     "sha256": cache.get("sha256", "?")}
        if offline_dir is not None:
            raise DataError(f"{cid}: no usable cache in {cache_path} (offline run)")
    label = f"{cid} labels"
    unmatched: list[str] = []
    if cid in TITLE_CATEGORIES:
        labels, _, unmatched, responses = fetch_title_labels(wanted, user_agent=user_agent, label=label, pacer=pacer)
        if len(unmatched) > MAX_UNMATCHED_SHARE * len(wanted):
            raise DataError(f"{cid}: {len(unmatched)} of {len(wanted)} titles have no Wikidata item "
                            f"(> {MAX_UNMATCHED_SHARE:.0%}): {', '.join(unmatched[:10])}")
        source = f"{SOURCE_LABEL}, by enwiki title"
    else:
        labels, missing, responses = fetch_qid_labels(wanted, user_agent=user_agent, label=label, pacer=pacer)
        unmatched = missing
        source = SOURCE_LABEL
    entry = {"category": cid, "source": source, "requests": len(responses), "retrievedAt": ef.utc_now_iso(),
             "sha256": ef.responses_digest(responses)}
    raw_dir.mkdir(parents=True, exist_ok=True)
    (raw_dir / f"{cid}.json").write_text(json.dumps({
        "format": CACHE_FORMAT, "category": cid, **{k: entry[k] for k in ("source", "requests", "retrievedAt", "sha256")},
        "labels": labels, "unmatched": unmatched,
    }, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    return labels, entry


def load_categories(root: Path) -> list[dict]:
    files = sorted((root / "data" / "categories").glob("*.json"))
    if not files:
        raise DataError(f"no category files in {root / 'data' / 'categories'}")
    categories = []
    for path in files:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or not isinstance(data.get("items"), list) or not data.get("id"):
            raise DataError(f"{path}: not a category file")
        categories.append(data)
    return categories


def write_json(path: Path, document: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build data/i18n/tr.json (Turkish card names) from Wikidata.")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--offline-raw", type=Path, default=None)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--user-agent", default=ef.USER_AGENT)
    parser.add_argument("--overrides", type=Path, default=None)
    args = parser.parse_args(argv)
    root = args.root.resolve()
    try:
        categories = load_categories(root)
        overrides = load_overrides(args.overrides or root / OVERRIDES_PATH)
        unknown = sorted(c["id"] for c in categories if c["id"] not in CATEGORY_GROUPS)
        if unknown:
            raise DataError(f"categories without a group: {', '.join(unknown)} (add them to CATEGORY_GROUPS)")
        pacer = ef.Pacer(ef.SOURCES[ef.SOURCE_WIKIDATA]["pause"])
        results, sources = [], []
        for category in categories:
            labels, source = category_labels(category, user_agent=args.user_agent, pacer=pacer,
                                             raw_dir=root / RAW_DIR, offline_dir=args.offline_raw,
                                             resume=args.resume)
            if source:
                sources.append(source)
            results.append(resolve_category(category, labels, overrides))
        used = set().union(*(r["used_overrides"] for r in results)) if results else set()
        unused = sorted(set(overrides) - used)
        items = build_items(results)
        generated_at = ef.utc_now_iso()
        report = render_report(results, items, generated_at=generated_at, sources=sources, unused_overrides=unused)
    except (FetchError, DataError) as exc:
        print(f"ERROR: {exc}\nNothing was written.", file=sys.stderr)
        return 1
    write_json(root / OUTPUT_PATH, output_document(items, generated_at))
    (root / REPORT_PATH).parent.mkdir(parents=True, exist_ok=True)
    (root / REPORT_PATH).write_text(report, encoding="utf-8")
    translated = sum(1 for r in results for row in r["rows"] if row["label"])
    print(f"Wrote {OUTPUT_PATH} ({len(items)} entries, {translated} Turkish card names) and {REPORT_PATH}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
