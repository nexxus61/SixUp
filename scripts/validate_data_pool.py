#!/usr/bin/env python3
"""SixUp — read-only audit of the verified data pool (data/categories/*.json).

Standard library only, no network. The category files are only read, never changed.

Checks
  1. Inventory and schema: exactly the 31 expected category files (no leftovers such as
     companies-revenue.json); one shared schema (top-level keys and value types, the
     structure of `directions`, `drawRules` and `sources` entries, item keys and types);
     `sources` entries need the core fields; querySha256 / rawFile are optional;
     valid and non-empty `normalSort`, `drawRules` and `sourceNote`.
  2. Items (FAIL): null, NaN / Infinity, empty strings, non-numeric `value`, missing
     `display` or `sourceRef`; duplicate `id` or case-insensitive duplicate `label` in one
     category; raw QIDs, HTML entities, U+FFFD, tab / newline or leading / trailing
     spaces in `label` or `sub`.
  3. WARN: a 4-digit year 1000–2026 in `label` / `sub` of a year category (answer leak);
     mobile card overflow (label > 55 or sub > 45 characters); `value` vs `display`
     mismatch (unexpected value <= 0, missing unit, displayed number that does not round
     from the value).
  4. drawRules stress test: per category random.Random(42), 1,000 hands of 6 cards; one
     attempt = 6 distinct random cards, valid when every pair passes the rules; at most
     MAX_ATTEMPTS attempts per hand. A category FAILs unless 1000/1000 hands are drawn.
     minGapPct: abs(a - b) / min(abs(a), abs(b)) * 100 >= minGapPct (a != b when
     min(abs(a), abs(b)) == 0); minGapAbs: abs(a - b) >= minGapAbs;
     allowEqual false: a != b.
  5. Output: data/reports/pool-audit-report.md always; data/manifest.json only with
     0 FAIL and a fully shared schema.

Usage:
  python scripts/validate_data_pool.py [--root PATH] [--hands 1000] [--seed 42]
Exit code 0 = 0 FAIL and schema shared; 1 = otherwise.
"""

from __future__ import annotations

import argparse
import collections
import datetime as dt
import hashlib
import json
import math
import random
import re
import sys
from pathlib import Path

VERSION = "1.1.0"
GENERATOR = f"scripts/validate_data_pool.py v{VERSION}"

EXPECTED_CATEGORIES = (
    # Group 1
    "capitals-latitude", "country-area", "country-population", "mountain-peaks",
    # Group 2
    "chemical-elements", "historical-events", "inventions", "landmarks-built", "landmarks-height",
    "solar-system-bodies",
    # Group 3A
    "movies-runtime", "movies-year", "tv-series-debut", "tv-series-episodes",
    # Group 3B
    "albums-year", "books-year", "paintings-year", "video-games-year",
    # Group 4A
    "companies-founded", "famous-people-born", "football-clubs-founded", "universities-founded",
    # Group 4B
    "bands-formed", "bridges-length", "islands-area", "stadiums-capacity",
    # Group 5A
    "countries-gdp", "countries-gdp-per-capita", "movies-box-office", "olympic-host-cities",
    "websites-apps-launch",
)

HAND_SIZE = 6
HANDS = 1000
SEED = 42
MAX_ATTEMPTS = 500                 # random 6-card attempts per hand before the hand fails
LABEL_MAX = 55
SUB_MAX = 45
YEAR_LEAK_RE = re.compile(r"(?<!\d)(1\d{3}|20[01]\d|202[0-6])(?!\d)")
QID_RE = re.compile(r"^Q\d+$")
ENTITY_RE = re.compile(r"&(?:amp|quot|lt|gt|apos|nbsp|#\d+|#x[0-9A-Fa-f]+);")
CONTROL_RE = re.compile(r"[\n\r\t]")
DRAW_KEYS = {"allowEqual", "minGapAbs", "minGapPct"}
# `sources` entries: the shared core is required in every file; Group 1-2 internal tracking
# fields are optional (they do not count as schema drift when they are strings).
SOURCE_CORE_KEYS = {"name": "string", "url": "string", "retrievedAt": "string", "sha256": "string",
                    "bytes": "number"}
SOURCE_OPTIONAL_KEYS = {"querySha256": "string", "rawFile": "string"}
# unit -> text the display must contain (units shown on the card)
UNIT_MARKERS = {
    "m": " m", "km": " km", "km²": " km²", "min": " min", "seats": " seats", "episodes": " episode",
    "US dollars": "$", "degrees": "°", "atomic number": "#",
}
NUMBER_RE = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(T|B|M|K|thousand|million|billion|trillion)?(?![A-Za-z])")
SCALE = {None: 1, "K": 1e3, "thousand": 1e3, "M": 1e6, "million": 1e6, "B": 1e9, "billion": 1e9,
         "T": 1e12, "trillion": 1e12}


# --------------------------------------------------------------------------
# Loading
# --------------------------------------------------------------------------
class Category:
    def __init__(self, path: Path):
        self.path = path
        self.stem = path.stem
        self.raw = path.read_bytes()
        self.sha256 = hashlib.sha256(self.raw).hexdigest()
        self.bad_constants: list[str] = []
        self.data = None
        self.error = None
        try:
            self.data = json.loads(self.raw.decode("utf-8"), parse_constant=self._constant)
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            self.error = f"{type(exc).__name__}: {exc}"

    def _constant(self, name: str):
        self.bad_constants.append(name)       # NaN / Infinity / -Infinity
        return float(name.replace("Infinity", "inf"))

    @property
    def items(self) -> list:
        items = self.data.get("items") if isinstance(self.data, dict) else None
        return items if isinstance(items, list) else []


# --------------------------------------------------------------------------
# Schema
# --------------------------------------------------------------------------
def type_name(value) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "bool"
    if isinstance(value, (int, float)):
        return "number"               # int and float are both "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    if isinstance(value, dict):
        return "object"
    return type(value).__name__


def shape(value) -> str:
    """Key names and types of an object, e.g. "{asc:string, desc:string}"."""
    if not isinstance(value, dict):
        return type_name(value)
    return "{" + ", ".join(f"{k}:{type_name(v)}" for k, v in sorted(value.items())) + "}"


def schema_signature(data: dict) -> dict[str, str]:
    """One string per structural element; drawRules gap keys are validated separately."""
    sig = {"top-level keys": shape(data)}
    sig["directions"] = shape(data.get("directions"))
    rules = data.get("drawRules")
    sig["drawRules"] = "object" if isinstance(rules, dict) else type_name(rules)
    sources = data.get("sources")
    if isinstance(sources, list):
        sig["sources entries"] = " | ".join(sorted({shape(core_source(s)) for s in sources})) or "(empty)"
    else:
        sig["sources entries"] = type_name(sources)
    sig["item keys"] = " | ".join(sorted({shape(it) for it in data.get("items") or []})) or "(no items)"
    return sig


def core_source(entry):
    """A `sources` entry without the optional tracking fields (kept when their type is wrong)."""
    if not isinstance(entry, dict):
        return entry
    return {k: v for k, v in entry.items()
            if not (k in SOURCE_OPTIONAL_KEYS and type_name(v) == SOURCE_OPTIONAL_KEYS[k])}


def schema_drift(categories: list[Category]) -> list[str]:
    """Every element where a file differs from the majority shape, listed one by one."""
    sigs = {c.stem: schema_signature(c.data) for c in categories if isinstance(c.data, dict)}
    drift = []
    for element in ("top-level keys", "directions", "drawRules", "sources entries", "item keys"):
        counts = collections.Counter(sig[element] for sig in sigs.values())
        if len(counts) <= 1:
            continue
        reference, ref_n = counts.most_common(1)[0]
        ref_parts = set(re.findall(r"(\w+):(\w+)", reference))
        for variant, n in counts.most_common()[1:]:
            files = sorted(stem for stem, sig in sigs.items() if sig[element] == variant)
            parts = set(re.findall(r"(\w+):(\w+)", variant))
            extra = sorted(f"{k}:{t}" for k, t in parts - ref_parts)
            missing = sorted(f"{k}:{t}" for k, t in ref_parts - parts)
            detail = "; ".join(filter(None, [f"extra {', '.join(extra)}" if extra else "",
                                              f"missing {', '.join(missing)}" if missing else "",
                                              "entries differ inside the file: " + variant
                                              if " | " in variant else ""]))
            drift.append(f"{element}: {n} file(s) differ from the shape used by {ref_n} file(s)"
                         f" ({detail or variant}) — {', '.join(files)}")
    return drift


# --------------------------------------------------------------------------
# Category checks
# --------------------------------------------------------------------------
def is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def nonempty_str(value) -> bool:
    return isinstance(value, str) and value.strip() != ""


def check_header(cat: Category) -> list[str]:
    d = cat.data
    fails = []
    if d.get("id") != cat.stem:
        fails.append(f"id {d.get('id')!r} does not match the file name {cat.stem!r}")
    for key in ("title", "prompt", "unit", "sourceNote", "group", "generator", "generatedAt"):
        if not nonempty_str(d.get(key)):
            fails.append(f"`{key}` missing or empty")
    if d.get("normalSort") not in ("asc", "desc"):
        fails.append(f"`normalSort` is {d.get('normalSort')!r} (asc/desc expected)")
    directions = d.get("directions")
    if not (isinstance(directions, dict) and set(directions) == {"asc", "desc"}
            and all(nonempty_str(v) for v in directions.values())):
        fails.append("`directions` must hold non-empty `asc` and `desc` texts")
    fails += [f"`drawRules`: {p}" for p in draw_rule_problems(d.get("drawRules"))]
    sources = d.get("sources")
    if not (isinstance(sources, list) and sources):
        fails.append("`sources` missing or empty")
    else:
        for n, entry in enumerate(sources, 1):
            if not isinstance(entry, dict):
                fails.append(f"`sources` entry #{n} is {type_name(entry)}, not an object")
                continue
            bad = [k for k, t in SOURCE_CORE_KEYS.items()
                   if type_name(entry.get(k)) != t or (t == "string" and not entry[k].strip())]
            if bad:
                fails.append(f"`sources` entry #{n} lacks core field(s) {', '.join(bad)} "
                             f"(required: {', '.join(SOURCE_CORE_KEYS)})")
    if d.get("itemCount") != len(cat.items):
        fails.append(f"itemCount {d.get('itemCount')!r} != {len(cat.items)} items")
    if not cat.items:
        fails.append("no items")
    return fails


def draw_rule_problems(rules) -> list[str]:
    if not isinstance(rules, dict):
        return ["missing or not an object"]
    problems = []
    unknown = sorted(set(rules) - DRAW_KEYS)
    if unknown:
        problems.append("unknown key(s) " + ", ".join(unknown))
    if not isinstance(rules.get("allowEqual"), bool):
        problems.append("`allowEqual` must be true or false")
    gaps = [k for k in ("minGapAbs", "minGapPct") if k in rules]
    if not gaps:
        problems.append("needs `minGapAbs` or `minGapPct`")
    for key in gaps:
        if not is_number(rules[key]) or rules[key] < 0:
            problems.append(f"`{key}` must be a number >= 0 (is {rules[key]!r})")
    return problems


def text_problems(field: str, text) -> list[str]:
    if not isinstance(text, str):
        return [f"`{field}` is {type_name(text)}"]
    problems = []
    if text.strip() == "":
        problems.append(f"`{field}` is empty")
    if QID_RE.match(text.strip()):
        problems.append(f"`{field}` is a raw Wikidata QID ({text!r})")
    if ENTITY_RE.search(text):
        problems.append(f"`{field}` has an HTML entity ({text!r})")
    if "\ufffd" in text:
        problems.append(f"`{field}` has a broken character U+FFFD ({text!r})")
    if CONTROL_RE.search(text):
        problems.append(f"`{field}` has a tab or line break ({text!r})")
    if text != text.strip():
        problems.append(f"`{field}` has leading or trailing spaces ({text!r})")
    return problems


def check_items(cat: Category) -> list[str]:
    fails = []
    if cat.bad_constants:
        fails.append(f"NaN/Infinity literal(s) in the file: {', '.join(sorted(set(cat.bad_constants)))}")
    ids = collections.Counter()
    labels: dict[str, list[str]] = collections.defaultdict(list)
    for n, item in enumerate(cat.items, 1):
        if not isinstance(item, dict):
            fails.append(f"item #{n} is {type_name(item)}, not an object")
            continue
        name = f"item #{n} {item.get('id')!r}"
        problems = []
        for key, value in item.items():
            if value is None:
                problems.append(f"`{key}` is null")
            elif isinstance(value, float) and not math.isfinite(value):
                problems.append(f"`{key}` is {value}")
            elif isinstance(value, str) and value.strip() == "" and key not in ("label", "sub"):
                problems.append(f"`{key}` is empty")
        if not is_number(item.get("value")):
            problems.append(f"`value` is not a finite number ({item.get('value')!r})")
        for key in ("id", "display", "sourceRef"):
            if key not in item:
                problems.append(f"`{key}` missing")
        for key in ("label", "sub"):
            if key not in item:
                problems.append(f"`{key}` missing")
            elif item[key] is not None:
                problems += text_problems(key, item[key])
        if problems:
            fails.append(f"{name}: " + "; ".join(dict.fromkeys(problems)))
        if item.get("id") is not None:
            ids[str(item["id"])] += 1
        if isinstance(item.get("label"), str):
            labels[item["label"].strip().casefold()].append(item["label"])
    fails += [f"duplicate id {i!r} ({n}×)" for i, n in sorted(ids.items()) if n > 1]
    fails += [f"duplicate label (case-insensitive): {', '.join(repr(x) for x in group)}"
              for group in labels.values() if len(group) > 1]
    return fails


def is_year_category(cat: Category) -> bool:
    values = [it.get("value") for it in cat.items if isinstance(it, dict)]
    return cat.data.get("unit") == "year" and bool(values) and all(
        isinstance(v, int) and not isinstance(v, bool) for v in values)


def display_number(display: str) -> tuple[float, float] | None:
    """(number shown, rounding tolerance) from "$2.80B", "2,404 m", "12.1° S", "499 BCE"."""
    match = NUMBER_RE.search(display)
    if not match:
        return None
    digits, suffix = match.group(1), match.group(2)
    scale = SCALE[suffix]
    decimals = len(digits.split(".")[1]) if "." in digits else 0
    number = float(digits.replace(",", "")) * scale
    if re.search(r"\b(BCE|BC)\b|°\s*[SW]\b", display):
        number = -number
    tolerance = 0.5 * 10 ** -decimals * scale if (decimals or suffix) else 0.5
    return number, tolerance * (1 + 1e-9) + 1e-9


def check_warnings(cat: Category) -> list[str]:
    warns = []
    unit = cat.data.get("unit")
    year_cat = is_year_category(cat)
    for item in cat.items:
        if not isinstance(item, dict):
            continue
        label, sub = item.get("label"), item.get("sub")
        name = f"{item.get('label')!r} ({item.get('id')})"
        if year_cat:
            for field, text in (("label", label), ("sub", sub)):
                if isinstance(text, str):
                    years = YEAR_LEAK_RE.findall(text)
                    if years:
                        hint = " — same as the answer" if str(item.get("value")) in years else ""
                        warns.append(f"answer leak: {name} `{field}` contains year {', '.join(years)}"
                                     f" ({text!r}){hint}")
        if isinstance(label, str) and len(label) > LABEL_MAX:
            warns.append(f"mobile overflow: {name} label {len(label)} chars (> {LABEL_MAX})")
        if isinstance(sub, str) and len(sub) > SUB_MAX:
            warns.append(f"mobile overflow: {name} sub {len(sub)} chars (> {SUB_MAX}) ({sub!r})")
        value, display = item.get("value"), item.get("display")
        if not (is_number(value) and isinstance(display, str)):
            continue
        if value <= 0 and unit not in ("year", "degrees"):
            warns.append(f"value/display: {name} value {value} is <= 0 for unit {unit!r}")
        marker = UNIT_MARKERS.get(unit)
        if marker and marker not in display:
            warns.append(f"value/display: {name} display {display!r} has no unit ({marker.strip()!r})")
        shown = display_number(display)
        if shown is None:
            warns.append(f"value/display: {name} display {display!r} shows no number")
        elif abs(shown[0] - value) > shown[1]:
            warns.append(f"value/display: {name} display {display!r} does not match value {value}")
    return warns


# --------------------------------------------------------------------------
# drawRules stress test
# --------------------------------------------------------------------------
def pair_ok(a: float, b: float, rules: dict) -> bool:
    if not rules.get("allowEqual", False) and a == b:
        return False
    gap = abs(a - b)
    if "minGapAbs" in rules and gap < rules["minGapAbs"] - 1e-9:
        return False
    if "minGapPct" in rules:
        low = min(abs(a), abs(b))
        if low == 0:
            if a == b:
                return False
        elif gap / low * 100 < rules["minGapPct"] - 1e-9:
            return False
    return True


def max_compatible(values: list[float], rules: dict) -> int:
    """Greedy on sorted unique values: the size of a large rule-compatible set (exact for
    minGapAbs, and for minGapPct when all values share one sign)."""
    chosen: list[float] = []
    for value in sorted(set(values)):
        if all(pair_ok(value, c, rules) for c in chosen):
            chosen.append(value)
    return len(chosen)


def stress_test(cat: Category, hands: int, seed: int, max_attempts: int) -> dict:
    rules = cat.data.get("drawRules") if isinstance(cat.data.get("drawRules"), dict) else {}
    values = [it["value"] for it in cat.items if isinstance(it, dict) and is_number(it.get("value"))]
    result = {"hands": hands, "ok": 0, "attempts": 0, "unique": len(set(values)),
              "maxSet": max_compatible(values, rules) if values else 0}
    if draw_rule_problems(rules) or len(values) < HAND_SIZE or result["maxSet"] < HAND_SIZE:
        result["note"] = ("invalid drawRules" if draw_rule_problems(rules) else
                          f"no {HAND_SIZE} cards can satisfy the rules together "
                          f"(largest compatible set {result['maxSet']})")
        result["avgAttempts"] = None
        return result
    rnd = random.Random(seed)
    for _ in range(hands):
        for attempt in range(1, max_attempts + 1):
            hand = rnd.sample(values, HAND_SIZE)
            if all(pair_ok(hand[i], hand[j], rules) for i in range(HAND_SIZE) for j in range(i + 1, HAND_SIZE)):
                result["ok"] += 1
                break
        result["attempts"] += attempt
    result["avgAttempts"] = result["attempts"] / hands
    return result


# --------------------------------------------------------------------------
# Run
# --------------------------------------------------------------------------
def fmt_rules(rules) -> str:
    if not isinstance(rules, dict):
        return "—"
    parts = [f"{k} {rules[k]:g}" for k in ("minGapAbs", "minGapPct") if is_number(rules.get(k))]
    return ", ".join(parts + [f"allowEqual {str(rules.get('allowEqual')).lower()}"])


def audit(root: Path, hands: int = HANDS, seed: int = SEED, max_attempts: int = MAX_ATTEMPTS,
          expected: tuple[str, ...] | None = None) -> dict:
    expected = tuple(EXPECTED_CATEGORIES if expected is None else expected)
    folder = root / "data" / "categories"
    files = sorted(folder.glob("*.json"))
    cats = [Category(p) for p in files]
    present = {c.stem for c in cats}
    inventory = []
    missing = sorted(set(expected) - present)
    extra = sorted(present - set(expected))
    if missing:
        inventory.append("missing category file(s): " + ", ".join(f"{m}.json" for m in missing))
    if extra:
        inventory.append("unexpected / leftover file(s): " + ", ".join(f"{e}.json" for e in extra))
    if len(files) != len(expected):
        inventory.append(f"{len(files)} category files found, {len(expected)} expected")
    rows = []
    for cat in cats:
        row = {"cat": cat, "fails": [], "warns": [], "draw": None}
        if cat.error or not isinstance(cat.data, dict):
            row["fails"].append(f"cannot read JSON: {cat.error or 'top level is not an object'}")
        else:
            row["fails"] += check_header(cat) + check_items(cat)
            row["warns"] += check_warnings(cat)
            row["draw"] = stress_test(cat, hands, seed, max_attempts)
            if row["draw"]["ok"] < hands:
                row["fails"].append(f"drawRules stress test: {row['draw']['ok']}/{hands} hands of {HAND_SIZE}"
                                    + (f" ({row['draw']['note']})" if row["draw"].get("note") else ""))
        rows.append(row)
    drift = schema_drift([c for c in cats if isinstance(c.data, dict)])
    fail_count = len(inventory) + sum(len(r["fails"]) for r in rows)
    return {"rows": rows, "inventory": inventory, "drift": drift, "fails": fail_count,
            "warns": sum(len(r["warns"]) for r in rows), "hands": hands, "seed": seed,
            "maxAttempts": max_attempts, "expected": len(expected)}


def build_manifest(result: dict) -> dict:
    categories = []
    for row in result["rows"]:
        cat, d = row["cat"], row["cat"].data
        categories.append({"id": d["id"], "file": f"data/categories/{cat.path.name}", "title": d["title"],
                           "itemCount": d["itemCount"], "normalSort": d["normalSort"],
                           "drawRules": d["drawRules"], "sha256": cat.sha256})
    return {"generator": GENERATOR, "categoryCount": len(categories),
            "itemCount": sum(c["itemCount"] for c in categories), "categories": categories}


def md(text) -> str:
    return str(text).replace("|", "\\|").replace("\n", " ")


def write_report(path: Path, result: dict, manifest_written: bool, generated_at: str) -> None:
    rows, hands = result["rows"], result["hands"]
    ok = result["fails"] == 0 and not result["drift"]
    if ok:
        status = "PASSED" + (" with warnings" if result["warns"] else "")
    elif result["fails"]:
        status = "FAILED"
    else:
        status = "NOT CLEAN — 0 FAIL, but schema differences (manifest blocked)"
    total_items = sum(len(r["cat"].items) for r in rows)
    lines = ["# SixUp — Data Pool Audit Report", "",
             f"- Status: **{status}**", f"- Generated (UTC): {generated_at}", f"- Generator: {GENERATOR}",
             "- Read-only audit: no category file is changed; no network call.",
             f"- Categories: {len(rows)} files (expected {result['expected']}); cards: {total_items}.",
             f"- FAIL: {result['fails']}; WARN: {result['warns']}; schema differences: {len(result['drift'])}.",
             f"- drawRules stress test: random.Random({result['seed']}) per category, {hands} hands of "
             f"{HAND_SIZE} cards; one attempt = {HAND_SIZE} distinct random cards, valid when every pair passes; "
             f"at most {result['maxAttempts']} attempts per hand.",
             "- Rule definitions: allowEqual false → a ≠ b; minGapAbs → |a − b| ≥ minGapAbs; "
             "minGapPct → |a − b| / min(|a|, |b|) × 100 ≥ minGapPct (a ≠ b when min(|a|, |b|) = 0).",
             "- Schema: top-level keys and item keys must match exactly; `value` type is \"number\" (int "
             "and float alike); `drawRules` gap keys (minGapAbs / minGapPct) are checked by the rules check, "
             "not as schema drift; `sources` entries must carry the core fields "
             f"({', '.join(SOURCE_CORE_KEYS)}) and may carry the optional tracking fields "
             f"({', '.join(SOURCE_OPTIONAL_KEYS)}); any other `sources` field difference is drift.",
             f"- Manifest: {'data/manifest.json written' if manifest_written else 'NOT written (FAIL or schema difference)'}.",
             "", "## Summary", "",
             "| id | items | normalSort | drawRules | min → max | draw 1000/1000 | warns | status |",
             "|---|---:|---|---|---|---|---:|---|"]
    for row in rows:
        cat, d = row["cat"], row["cat"].data if isinstance(row["cat"].data, dict) else {}
        items = [it for it in cat.items if isinstance(it, dict) and is_number(it.get("value"))]
        span = "—"
        if items:
            low = min(items, key=lambda it: it["value"])
            high = max(items, key=lambda it: it["value"])
            span = f"{low.get('display', low['value'])} → {high.get('display', high['value'])}"
        draw = row["draw"]
        draw_text = f"{draw['ok']}/{hands}" if draw else "—"
        state = "FAIL" if row["fails"] else ("WARN" if row["warns"] else "PASS")
        lines.append(f"| {md(cat.stem)} | {len(cat.items)} | {md(d.get('normalSort', '—'))} | "
                     f"{md(fmt_rules(d.get('drawRules')))} | {md(span)} | {draw_text} | {len(row['warns'])} | {state} |")
    lines += ["", "## drawRules stress test", "",
              "| id | unique values | largest compatible set | hands drawn | avg attempts per hand |",
              "|---|---:|---:|---|---:|"]
    for row in rows:
        draw = row["draw"]
        if draw:
            avg = f"{draw['avgAttempts']:.2f}" if draw["avgAttempts"] is not None else "—"
            lines.append(f"| {md(row['cat'].stem)} | {draw['unique']} | {draw['maxSet']} | "
                         f"{draw['ok']}/{hands} | {avg} |")
    lines += ["", "## Inventory", ""]
    lines += [f"- FAIL: {md(x)}" for x in result["inventory"]] or [
        f"- PASS — exactly the {result['expected']} expected category files; no leftover file."]
    lines += ["", "## Schema", ""]
    lines += [f"- DIFFERENCE: {md(x)}" for x in result["drift"]] or [
        f"- PASS — all {len(rows)} files share one schema (top-level keys and types, `directions`, "
        "`sources` entries, item keys and types)."]
    optional = sorted(r["cat"].stem for r in rows if isinstance(r["cat"].data, dict)
                      and any(isinstance(e, dict) and set(e) & set(SOURCE_OPTIONAL_KEYS)
                              for e in r["cat"].data.get("sources") or []))
    if optional:
        lines.append(f"- INFO — optional `sources` tracking fields ({', '.join(SOURCE_OPTIONAL_KEYS)}) in "
                     f"{len(optional)} file(s), accepted: {', '.join(optional)}")
    lines += ["", "## FAIL", ""]
    fails = [f"- {md(r['cat'].stem)}: {md(f)}" for r in rows for f in r["fails"]]
    lines += fails or [f"- None — 0 broken records, valid headers, every category draws {hands}/{hands} hands."]
    lines += ["", "## WARN", ""]
    if result["warns"]:
        kinds = collections.Counter(w.split(":", 1)[0] for r in rows for w in r["warns"])
        lines.append("- By kind: " + ", ".join(f"{k} {n}" for k, n in sorted(kinds.items())))
        lines.append("")
        for row in rows:
            if row["warns"]:
                lines += [f"### {row['cat'].stem} ({len(row['warns'])})", ""]
                lines += [f"- {md(w)}" for w in row["warns"]] + [""]
    else:
        lines.append("- None.")
    lines += ["", "## Totals", "",
              f"- Categories: {len(rows)}; cards: {total_items}; "
              f"year categories: {sum(1 for r in rows if isinstance(r['cat'].data, dict) and is_year_category(r['cat']))}.",
              f"- Categories PASS / WARN / FAIL: {sum(1 for r in rows if not r['fails'] and not r['warns'])} / "
              f"{sum(1 for r in rows if not r['fails'] and r['warns'])} / {sum(1 for r in rows if r['fails'])}.",
              f"- Hands drawn: {sum(r['draw']['ok'] for r in rows if r['draw'])} of {hands * len(rows)}.", ""]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--hands", type=int, default=HANDS)
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--max-attempts", type=int, default=MAX_ATTEMPTS)
    args = parser.parse_args(argv)
    generated_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    result = audit(args.root, args.hands, args.seed, args.max_attempts)
    clean = result["fails"] == 0 and not result["drift"]
    manifest_path = args.root / "data" / "manifest.json"
    if clean:
        manifest_path.write_text(json.dumps(build_manifest(result), ensure_ascii=False, indent=2) + "\n",
                                 encoding="utf-8")
    report = args.root / "data" / "reports" / "pool-audit-report.md"
    write_report(report, result, clean, generated_at)
    print(f"{"PASSED" if clean else ("FAILED" if result["fails"] else "NOT CLEAN")}: {result['fails']} FAIL, {result['warns']} WARN, "
          f"{len(result['drift'])} schema difference(s); report {report}"
          + ("; manifest written" if clean else "; manifest NOT written"))
    return 0 if clean else 1


if __name__ == "__main__":
    sys.exit(main())
