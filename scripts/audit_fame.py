#!/usr/bin/env python3
"""SixUp - Phase 4B-3d: fame audit (sitelinks percentile vs the new famePercentile).

Reads data/raw/fame/components.json, which scripts/enrich_fame.py writes after a successful run (every
item's sitelinks count and percentile, enwiki title, 12-month median pageviews and their percentile,
Vital Articles level and bonus, override and final famePercentile), and writes:

  * docs/fame-audit-report.md — per category: coverage, the items whose famePercentile moved by at least
    THRESHOLD (0.35 = 35 points) away from their old sitelinks percentile (largest change first), and
    the 3 most and 3 least known items by famePercentile;
  * a short summary appended to $GITHUB_STEP_SUMMARY (or --step-summary PATH) when one is set.

A flagged item is not an error: it is a candidate for review. Fix a wrong score with an entry in
data/fame_overrides.json ({"Q23572": 95} or {"category_id:item_id": 40}, 0..100) and run
scripts/enrich_fame.py again. Standard library only, no network; the category files are not read or
changed.

Usage:
  python scripts/audit_fame.py [--root PATH] [--components PATH] [--out PATH] [--threshold 0.35]
                               [--step-summary PATH]
Exit code 0 = report written; 1 = the components file is missing or invalid.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
from pathlib import Path

VERSION = "1.0.0"
GENERATOR = f"scripts/audit_fame.py v{VERSION}"
COMPONENTS_FORMAT = "sixup-fame-components/1"
THRESHOLD = 0.35
TOP_N = 3
SUMMARY_TOP = 15
EPSILON = 1e-9


class AuditError(RuntimeError):
    """The components file cannot be audited."""


def load_components(path: Path) -> dict:
    if not path.is_file():
        raise AuditError(f"{path} not found: run scripts/enrich_fame.py first")
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise AuditError(f"{path}: not valid JSON ({exc})") from exc
    if not isinstance(parsed, dict) or parsed.get("format") != COMPONENTS_FORMAT:
        raise AuditError(f"{path}: not a {COMPONENTS_FORMAT} file")
    categories = parsed.get("categories")
    if not isinstance(categories, list):
        raise AuditError(f"{path}: `categories` must be a list")
    for category in categories:
        items = category.get("items") if isinstance(category, dict) else None
        if not isinstance(items, list):
            raise AuditError(f"{path}: a category has no `items` list")
        for item in items:
            for key in ("sitelinksPercentile", "famePercentile"):
                value = item.get(key) if isinstance(item, dict) else None
                if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 1:
                    raise AuditError(f"{path}: {category.get('id')}: item {item!r:.80} has no valid `{key}`")
    return parsed


def delta(item: dict) -> float:
    """famePercentile - sitelinksPercentile (positive = better known than sitelinks said)."""
    return float(item["famePercentile"]) - float(item["sitelinksPercentile"])


def deviations(items: list[dict], threshold: float = THRESHOLD) -> list[dict]:
    """The items with |famePercentile - sitelinksPercentile| >= threshold, largest change first."""
    flagged = [item for item in items if abs(delta(item)) >= threshold - EPSILON]
    return sorted(flagged, key=lambda item: (-abs(delta(item)), str(item.get("label"))))


def top_and_bottom(items: list[dict], n: int = TOP_N) -> tuple[list[dict], list[dict]]:
    """(the n most known, the n least known) by famePercentile; ties by pageviews median, then label."""
    def key(item):
        median = item.get("pageviewsMedian")
        return (-float(item["famePercentile"]), -(median if isinstance(median, (int, float)) else -1),
                str(item.get("label")))
    ranked = sorted(items, key=key)
    return ranked[:n], ranked[::-1][:n]


def md(text) -> str:
    return str(text).replace("|", "\\|").replace("\n", " ")


def fmt_views(value) -> str:
    return "—" if value is None else f"{value:,.0f}"


def fmt_pct(value) -> str:
    return "—" if value is None else f"{value:.1f}"


def fmt_vital(item: dict) -> str:
    level = item.get("vitalLevel") or 0
    return f"L{level} (+{item.get('vitalBonus', 0)})" if level else "—"


def item_name(item: dict) -> str:
    title = item.get("enwikiTitle")
    extra = f" — enwiki “{title}”" if title and title != item.get("label") else ""
    return f"{item.get('label')} (`{item.get('id')}`){extra}"


def category_stats(category: dict, threshold: float) -> dict:
    items = category["items"]
    return {"id": category.get("id"), "title": category.get("title"), "n": len(items),
            "titles": sum(1 for i in items if i.get("enwikiTitle")),
            "views": sum(1 for i in items if i.get("pageviewsMedian") is not None),
            "vital": sum(1 for i in items if i.get("vitalLevel")),
            "overrides": sum(1 for i in items if i.get("override")),
            "flagged": deviations(items, threshold)}


def build_report(components: dict, threshold: float = THRESHOLD, generated_at: str | None = None) -> str:
    stats = [category_stats(c, threshold) for c in components["categories"]]
    total_items = sum(s["n"] for s in stats)
    total_flagged = sum(len(s["flagged"]) for s in stats)
    window = components.get("window")
    window_text = (f"{window['months'][0][:4]}-{window['months'][0][4:]}..{window['months'][-1][:4]}-"
                   f"{window['months'][-1][4:]}" if isinstance(window, dict) and window.get("months") else "—")
    lines = [
        "# SixUp — Fame audit report (Phase 4B-3d)", "",
        f"- Generator: `{GENERATOR}`; generated {generated_at or utc_now()}; "
        f"input from `{components.get('generator', '?')}` ({components.get('generatedAt', '?')}).",
        f"- Mode: `{components.get('mode', '?')}`; pageviews window: {window_text}.",
        "- `famePercentile = round(min(100, pageviews_percentile + vital_bonus) / 100, 4)`; overrides from "
        "`data/fame_overrides.json` last. The old value is the in-category **sitelinks** percentile.",
        f"- Flagged: |famePercentile − sitelinks percentile| ≥ {threshold:.2f} ({threshold * 100:.0f} points). "
        "A flagged item is a candidate for review, not an error: correct a wrong score with "
        "`data/fame_overrides.json` (`\"Q…\": 0-100` or `\"category_id:item_id\": 0-100`).",
        f"- Totals: {len(stats)} categories, {total_items} items, **{total_flagged} flagged**.", "",
        "## Summary", "",
        "| Category | Items | enwiki titles | Pageviews | Vital | Overrides | Flagged |",
        "|---|---:|---:|---:|---:|---:|---:|",
    ]
    for s in stats:
        lines.append(f"| {md(s['id'])} | {s['n']} | {s['titles']} | {s['views']} | {s['vital']} | "
                     f"{s['overrides']} | {len(s['flagged'])} |")
    for category, s in zip(components["categories"], stats):
        lines += ["", f"## {md(s['id'])} — {md(s['title'])}", ""]
        top, bottom = top_and_bottom(category["items"])
        lines.append("- Most known: " + "; ".join(f"{md(item_name(i))} {i['famePercentile']:.2f}" for i in top))
        lines.append("- Least known: " + "; ".join(f"{md(item_name(i))} {i['famePercentile']:.2f}" for i in bottom))
        if not s["flagged"]:
            lines += ["", f"No item moved by {threshold:.2f} or more."]
            continue
        lines += ["", f"{len(s['flagged'])} item(s) moved by {threshold:.2f} or more:", "",
                  "| Item | Sitelinks | Sitelinks pct | Pageviews median | Pageviews pct | Vital | Override | "
                  "Fame | Δ |",
                  "|---|---:|---:|---:|---:|---|---:|---:|---:|"]
        for i in s["flagged"]:
            override = i.get("override")
            sitelinks = i.get("sitelinks")
            lines.append(f"| {md(item_name(i))} | {'—' if sitelinks is None else sitelinks} | "
                         f"{i['sitelinksPercentile']:.2f} | {fmt_views(i.get('pageviewsMedian'))} | "
                         f"{fmt_pct(i.get('pageviewsPercentile'))} | {fmt_vital(i)} | "
                         f"{'—' if not override else format(override['value'], 'g')} | "
                         f"{i['famePercentile']:.2f} | {delta(i):+.2f} |")
    lines.append("")
    return "\n".join(lines)


def build_summary(components: dict, threshold: float = THRESHOLD, top: int = SUMMARY_TOP) -> str:
    """The short Markdown for the Actions job summary: per-category counts and the largest changes."""
    stats = [category_stats(c, threshold) for c in components["categories"]]
    flagged = [(s["id"], i) for s in stats for i in s["flagged"]]
    flagged.sort(key=lambda t: (-abs(delta(t[1])), t[0], str(t[1].get("label"))))
    lines = ["## Fame audit (sitelinks → pageviews + vital articles)", "",
             f"- {sum(s['n'] for s in stats)} items in {len(stats)} categories; **{len(flagged)} moved by "
             f"≥ {threshold:.2f}**; full list in `docs/fame-audit-report.md`.", "",
             "| Category | Pageviews | Vital | Overrides | Flagged |", "|---|---:|---:|---:|---:|"]
    for s in stats:
        lines.append(f"| {md(s['id'])} | {s['views']}/{s['n']} | {s['vital']} | {s['overrides']} | {len(s['flagged'])} |")
    if flagged:
        lines += ["", f"Largest changes (top {min(top, len(flagged))}):", "",
                  "| Category | Item | Sitelinks pct | Fame | Δ |", "|---|---|---:|---:|---:|"]
        for cid, i in flagged[:top]:
            lines.append(f"| {md(cid)} | {md(item_name(i))} | {i['sitelinksPercentile']:.2f} | "
                         f"{i['famePercentile']:.2f} | {delta(i):+.2f} |")
    lines.append("")
    return "\n".join(lines)


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--components", type=Path, default=None,
                        help="default: data/raw/fame/components.json under --root")
    parser.add_argument("--out", type=Path, default=None, help="default: docs/fame-audit-report.md under --root")
    parser.add_argument("--threshold", type=float, default=THRESHOLD)
    parser.add_argument("--step-summary", type=Path, default=None,
                        help="append the summary here (default: $GITHUB_STEP_SUMMARY when set)")
    args = parser.parse_args(argv)
    if not 0 < args.threshold <= 1:
        print("FAILED: --threshold must be in (0, 1]", file=sys.stderr)
        return 1
    components_path = args.components or args.root / "data" / "raw" / "fame" / "components.json"
    out = args.out or args.root / "docs" / "fame-audit-report.md"
    try:
        components = load_components(components_path)
    except AuditError as exc:
        print(f"FAILED: {exc}", file=sys.stderr)
        return 1
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(build_report(components, args.threshold), encoding="utf-8")
    summary_path = args.step_summary or (Path(os.environ["GITHUB_STEP_SUMMARY"])
                                         if os.environ.get("GITHUB_STEP_SUMMARY") else None)
    summary = build_summary(components, args.threshold)
    if summary_path is not None:
        with summary_path.open("a", encoding="utf-8") as handle:
            handle.write(summary + "\n")
    flagged = sum(len(deviations(c["items"], args.threshold)) for c in components["categories"])
    print(f"PASSED: {flagged} item(s) moved by >= {args.threshold:.2f}; report {out}"
          + (f"; summary appended to {summary_path}" if summary_path else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
