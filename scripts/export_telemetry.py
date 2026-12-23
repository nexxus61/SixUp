#!/usr/bin/env python3
"""SixUp Phase 4C-1 — export the v2 telemetry for the ΔM and C* calibration (docs/game-rules.md §7, §11).

Reads the ``telemetry_v2`` rows (supabase/migrations/001_phase_4c.sql) from Supabase or from a local JSON fixture and
writes analysis-ready files:

* ``telemetry_hands.csv``   one row per hand: a pseudonymous player id, the level, errors, base score ``B``, the
                            day's maximum multiplier, taxed tools, the **untaxed** v2 final score ``F`` (recomputed
                            here with the integer v2 rules, ``C = 0``), the v1 shadow score ``S``, ``a = max(0,
                            (B − 400) / 600)``, whether the bonus is active (``B > 400``), ``B · a`` and
                            ``F − 1.10 · S``;
* ``telemetry_players.csv`` per player and level: hands, tool use rate, mean untaxed / taxed final score;
* ``calibration_summary.json`` per level: hands, players, tool use, the empirical break-even tax ``C*`` and the net
                            effect of a tool at the current tax, the ``b = 2`` rate; for Medium the
                            ``ΔM = −Σ(F_i − 1.10 · S_i) / Σ_active(B_i · a_i)`` estimate with a player-level bootstrap
                            95 % CI and whether the §11 rule would apply it (≥ 2,000 Medium hands, CI excludes 0,
                            ``|ΔM| ≥ 0.02``; rounded to 0.01, at most −0.10 in total).

The script only reports: it never changes the rules, the multiplier ranges or the tax (each is an explicit decision).

Usage::

    python scripts/export_telemetry.py --input tests/fixtures/telemetry_v2_sample.json --out-dir out/
    SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=… \\
        python scripts/export_telemetry.py --source supabase --out-dir out/ --salt "$EXPORT_SALT"

Reading every player's rows needs the **service role** key (row level security limits any other key to one player's
own rows); keep it in an environment variable, never in a file. User ids are replaced by a salted SHA-256
pseudonym (12 hex digits) in every output. Standard library only.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import random
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

VERSION = "1.2.0"

# The locked v2 constants (src/engine/scoring.js, docs/game-rules.md §11) — read only here.
MODES = ("easy", "medium", "hard")
SHIELDS_MAX = {"easy": 2, "medium": 2, "hard": 1}
# Phase 4B-5c (Blind Lock): the most errors a hand can end with — the shields, then up to 6 wrong blind locks judged at
# the end (scoring.js MAX_ERRORS = SHIELDS_MAX + 6). A blind partial hand has SHIELDS_MAX + 2 … MAX_ERRORS errors; a
# hand saved before 4B-5c ended at SHIELDS_MAX + 1. Since v2.9.0 errors never move the multiplier.
MAX_ERRORS = {"easy": 8, "medium": 8, "hard": 7}
TOOL_TAX_PCT = {"easy": 10, "medium": 7, "hard": 4}
LEGACY_TOOL_TAX_PCT = {"easy": 3, "medium": 8, "hard": 12}
MAX_TAXED_TOOLS = 2
# A level's maximum multiplier in whole percent: the 0.05 grid of its current range or its LEGACY_MULTIPLIER_RANGES
# entry (difficulty.js isValidMultiplier).
M_PCT_RANGE = {"easy": (100, 140), "medium": (115, 195), "hard": (135, 250)}
BONUS_THRESHOLD = 400
MAX_BASE = 1000

# The §11 Medium calibration rule.
DELTA_M_MIN_HANDS = 2000
DELTA_M_MIN_ABS = 0.02
DELTA_M_MAX_TOTAL = -0.10
SHADOW_FACTOR = 1.10

PAGE_SIZE = 1000
USER_AGENT = f"SixUp-telemetry-export/{VERSION}"

HAND_COLUMNS = [
    "player", "puzzle_date", "mode", "won", "errors", "shields_broken", "k_before_first_error", "base_score",
    "max_multiplier", "m_pct", "taxed_tools", "tool_tax_pct", "tools_used", "final_v2", "tax_free_final_v2",
    "tax_free_final_reported", "reported_mismatch", "shadow_score_v1", "bonus_active", "accuracy_a", "b_times_a",
    "f_minus_110s",
]
PLAYER_COLUMNS = ["player", "mode", "hands", "tool_hands", "tool_use_rate", "mean_tax_free_final", "mean_final_v2"]


class ExportError(Exception):
    """A problem the user must fix (bad input, missing credentials, HTTP failure)."""


# ------------------------------------------------------------------------------------------------------------
# v2 scoring (integer percent, exactly applyScoringV2)
# ------------------------------------------------------------------------------------------------------------
def m_pct_of(max_multiplier) -> int:
    """1.95 → 195 (half up on the 0.01 grid; numeric(6,2) values arrive as numbers or strings)."""
    return int(Decimal(str(max_multiplier)).scaleb(2).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def score_v2(mode: str, base: int, errors: int, m_pct: int, tax_pct: int) -> dict:
    """effPct, shownPct and the final score of the v2 rules (docs/game-rules.md §6): one rule for every level.

    ``errors`` is only checked, as applyScoringV2 does: the base score alone decides the bonus (v2.9.0).
    """
    if not 0 <= errors <= MAX_ERRORS[mode]:
        raise ValueError(f"errors {errors} is impossible on {mode}")
    eff = 100
    if base > BONUS_THRESHOLD:
        eff = 100 + ((m_pct - 100) * (base - BONUS_THRESHOLD) + 300) // (MAX_BASE - BONUS_THRESHOLD)
    shown = (eff * (100 - tax_pct) + 50) // 100
    return {"eff_pct": eff, "shown_pct": shown, "final": (base * shown + 50) // 100}


def taxed_tools(tax_pct: int, mode: str) -> int:
    """taxedToolsFromPct: current rate first, then the 4B-5 rate; anything else is an error."""
    if not isinstance(tax_pct, int) or tax_pct < 0:
        raise ValueError(f"tool_tax_pct {tax_pct!r} is not a whole number of {mode} tools")
    for rate in (TOOL_TAX_PCT[mode], LEGACY_TOOL_TAX_PCT[mode]):
        if tax_pct % rate == 0 and tax_pct // rate <= MAX_TAXED_TOOLS:
            return tax_pct // rate
    raise ValueError(f"tool_tax_pct {tax_pct} is not a whole number of {mode} tools")


def pseudonym(user_id: str, salt: str) -> str:
    return hashlib.sha256(f"{salt}:{user_id}".encode("utf-8")).hexdigest()[:12]


# ------------------------------------------------------------------------------------------------------------
# Input
# ------------------------------------------------------------------------------------------------------------
def load_fixture(path: Path) -> list[dict]:
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ExportError(f"cannot read {path}: {error}") from error
    rows = data.get("rows") if isinstance(data, dict) else data
    if not isinstance(rows, list):
        raise ExportError(f"{path}: expected a JSON array of telemetry_v2 rows (or {{\"rows\": [...]}})")
    return rows


def fetch_supabase(url: str, key: str, *, since: str | None = None, until: str | None = None,
                   page_size: int = PAGE_SIZE, opener=urllib.request.urlopen) -> list[dict]:
    """Every telemetry_v2 row through PostgREST, page by page (limit / offset, oldest first)."""
    if not url or not key:
        raise ExportError("--source supabase needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment")
    base = url.rstrip("/") + "/rest/v1/telemetry_v2"
    filters = [("select", "*"), ("order", "created_at.asc,id.asc")]
    if since:
        filters.append(("puzzle_date", f"gte.{since}"))
    if until:
        filters.append(("puzzle_date", f"lte.{until}"))
    rows: list[dict] = []
    offset = 0
    while True:
        query = urllib.parse.urlencode(filters + [("limit", str(page_size)), ("offset", str(offset))])
        request = urllib.request.Request(f"{base}?{query}", headers={
            "apikey": key, "Authorization": f"Bearer {key}", "Accept": "application/json", "User-Agent": USER_AGENT,
        })
        try:
            with opener(request, timeout=60) as response:
                page = json.loads(response.read().decode("utf-8"))
        except Exception as error:  # urllib raises several types; the message is enough for a CLI
            raise ExportError(f"Supabase request failed at offset {offset}: {error}") from error
        if not isinstance(page, list):
            raise ExportError("Supabase answered with something that is not a list of rows")
        rows.extend(page)
        if len(page) < page_size:
            return rows
        offset += page_size


# ------------------------------------------------------------------------------------------------------------
# Hands
# ------------------------------------------------------------------------------------------------------------
def prepare_hands(rows: list[dict], salt: str = "") -> tuple[list[dict], dict]:
    """Clean hands with the derived fields, and the count of skipped rows per reason."""
    hands: list[dict] = []
    skipped: dict[str, int] = {}

    def skip(reason: str) -> None:
        skipped[reason] = skipped.get(reason, 0) + 1

    for row in rows:
        if not isinstance(row, dict):
            skip("not-an-object")
            continue
        mode = row.get("mode")
        base = row.get("base_score")
        errors = row.get("errors")
        if mode not in MODES:
            skip("bad-mode")
            continue
        if not isinstance(base, int) or not 0 <= base <= MAX_BASE or not isinstance(errors, int) \
                or not 0 <= errors <= MAX_ERRORS[mode]:
            skip("bad-base-or-errors")
            continue
        try:
            m_pct = m_pct_of(row.get("max_multiplier"))
            tools = taxed_tools(row.get("tool_tax_pct", 0) or 0, mode)
        except (ValueError, ArithmeticError, TypeError):
            skip("bad-multiplier-or-tax")
            continue
        lo, hi = M_PCT_RANGE[mode]
        if not lo <= m_pct <= hi or m_pct % 5:
            skip("bad-multiplier-or-tax")
            continue
        untaxed = score_v2(mode, base, errors, m_pct, 0)
        taxed = score_v2(mode, base, errors, m_pct, tools * TOOL_TAX_PCT[mode])
        shields_broken = min(errors, SHIELDS_MAX[mode])
        active = base > BONUS_THRESHOLD
        a = max(0.0, (base - BONUS_THRESHOLD) / (MAX_BASE - BONUS_THRESHOLD))
        shadow = row.get("shadow_score_v1")
        shadow = shadow if isinstance(shadow, int) else None
        reported = row.get("tax_free_final_v2")
        reported = reported if isinstance(reported, int) else None
        # A client before v2.9.0 took the bonus away at the 2nd broken shield and reported the base score itself: that
        # row is rescored here like every other one, and it is no mismatch.
        old_rule = shields_broken >= 2 and reported == base
        tools_used = row.get("tools_used")
        hands.append({
            "player": pseudonym(str(row.get("user_id", "")), salt),
            "puzzle_date": str(row.get("puzzle_date", "")),
            "mode": mode,
            "won": errors <= SHIELDS_MAX[mode],
            "errors": errors,
            "shields_broken": shields_broken,
            "k_before_first_error": row.get("k_before_first_error"),
            "base_score": base,
            "max_multiplier": m_pct / 100,
            "m_pct": m_pct,
            "taxed_tools": tools,
            "tool_tax_pct": tools * TOOL_TAX_PCT[mode],
            "tools_used": len(tools_used) if isinstance(tools_used, list) else 0,
            "final_v2": taxed["final"],
            "tax_free_final_v2": untaxed["final"],
            "tax_free_final_reported": reported,
            "reported_mismatch": reported is not None and reported != untaxed["final"] and not old_rule,
            "shadow_score_v1": shadow,
            "bonus_active": active,
            "accuracy_a": round(a, 6),
            "b_times_a": round(base * a, 6) if active else 0.0,
            "f_minus_110s": None if shadow is None else round(untaxed["final"] - SHADOW_FACTOR * shadow, 6),
        })
    return hands, skipped


# ------------------------------------------------------------------------------------------------------------
# ΔM (Medium) with a player-level bootstrap
# ------------------------------------------------------------------------------------------------------------
def _delta_m_parts(hands: list[dict]) -> tuple[float, float]:
    num = sum(h["tax_free_final_v2"] - SHADOW_FACTOR * h["shadow_score_v1"] for h in hands)
    den = sum(h["base_score"] * h["accuracy_a"] for h in hands if h["bonus_active"])
    return num, den


def delta_m(hands: list[dict]) -> float | None:
    """ΔM = −Σ(F − 1.10·S) / Σ_active(B·a) over Medium hands with a shadow score (None without an active hand)."""
    num, den = _delta_m_parts(hands)
    return None if den <= 0 else -num / den


def bootstrap_ci(hands: list[dict], iterations: int = 2000, seed: int = 4242) -> tuple[float, float] | None:
    """Percentile 95 % CI of ΔM, resampling players (all of a player's hands together)."""
    by_player: dict[str, list[dict]] = {}
    for hand in hands:
        by_player.setdefault(hand["player"], []).append(hand)
    players = sorted(by_player)
    if not players or iterations <= 0:
        return None
    parts = {p: _delta_m_parts(by_player[p]) for p in players}
    rng = random.Random(seed)
    values = []
    for _ in range(iterations):
        num = den = 0.0
        for _ in players:
            n, d = parts[players[rng.randrange(len(players))]]
            num += n
            den += d
        if den > 0:
            values.append(-num / den)
    if not values:
        return None
    values.sort()
    return _percentile(values, 0.025), _percentile(values, 0.975)


def _percentile(sorted_values: list[float], q: float) -> float:
    pos = q * (len(sorted_values) - 1)
    lo, hi = math.floor(pos), math.ceil(pos)
    return sorted_values[lo] + (sorted_values[hi] - sorted_values[lo]) * (pos - lo)


def round_offset(value: float) -> float:
    """Rounded to 0.01 (half away from zero) and at most −0.10 in total (§11)."""
    rounded = float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
    return max(DELTA_M_MAX_TOTAL, rounded)


def delta_m_report(hands: list[dict], iterations: int, seed: int) -> dict:
    medium = [h for h in hands if h["mode"] == "medium" and h["shadow_score_v1"] is not None]
    value = delta_m(medium)
    ci = bootstrap_ci(medium, iterations, seed) if value is not None else None
    reasons = []
    if len(medium) < DELTA_M_MIN_HANDS:
        reasons.append(f"fewer than {DELTA_M_MIN_HANDS} Medium hands")
    if ci is None or ci[0] <= 0 <= ci[1]:
        reasons.append("the 95 % CI does not exclude 0")
    if value is None or abs(value) < DELTA_M_MIN_ABS:
        reasons.append(f"|ΔM| < {DELTA_M_MIN_ABS}")
    applicable = not reasons
    return {
        "hands": len(medium),
        "players": len({h["player"] for h in medium}),
        "active_hands": sum(1 for h in medium if h["bonus_active"]),
        "delta_m": None if value is None else round(value, 6),
        "ci95": None if ci is None else [round(ci[0], 6), round(ci[1], 6)],
        "bootstrap": {"iterations": iterations, "seed": seed, "unit": "player"},
        "applicable": applicable,
        "reasons_not_applicable": reasons,
        "recommended_offset": round_offset(value) if applicable else None,
        "recommended_range": ([round(1.30 + round_offset(value), 2), round(1.95 + round_offset(value), 2)]
                              if applicable else None),
        "note": "A recommendation only: changing the Medium range is an explicit decision, and the 365-day "
                "Easy < Medium test must still pass.",
    }


# ------------------------------------------------------------------------------------------------------------
# C* and tool use per level
# ------------------------------------------------------------------------------------------------------------
def _mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def c_star_report(hands: list[dict]) -> dict:
    """Per level: the empirical break-even tax of one tool and the net effect of a tool at the current tax.

    C*₁ = 1 − mean F(0 tools) / mean F(1 tool); per tool with two tools C*₂ = (1 − mean F(0) / mean F(2)) / 2,
    F untaxed. A tool pays (on average) when its tax is below C*. Players reach for tools on hard hands, so this
    naive estimate is biased low; compare it per player (telemetry_players.csv) before any decision.
    """
    report = {}
    for mode in MODES:
        level = [h for h in hands if h["mode"] == mode]
        groups = {t: [h["tax_free_final_v2"] for h in level if h["taxed_tools"] == t] for t in range(MAX_TAXED_TOOLS + 1)}
        means = {t: _mean(v) for t, v in groups.items()}
        rate = TOOL_TAX_PCT[mode]
        c1 = (1 - means[0] / means[1]) * 100 if means[0] is not None and means[1] else None
        c2 = (1 - means[0] / means[2]) / 2 * 100 if means[0] is not None and means[2] else None
        net1 = (means[1] * (1 - rate / 100) / means[0] - 1) * 100 if means[0] and means[1] is not None else None
        net2 = (means[2] * (1 - 2 * rate / 100) / means[0] - 1) * 100 if means[0] and means[2] is not None else None
        report[mode] = {
            "hands": len(level),
            "players": len({h["player"] for h in level}),
            "hands_by_taxed_tools": {str(t): len(v) for t, v in groups.items()},
            "tool_use_rate": round(sum(1 for h in level if h["taxed_tools"] > 0) / len(level), 6) if level else None,
            "mean_tax_free_final_by_tools": {str(t): None if m is None else round(m, 3) for t, m in means.items()},
            "current_tax_pct_per_tool": rate,
            "c_star_pct_one_tool": None if c1 is None else round(c1, 3),
            "c_star_pct_per_tool_two_tools": None if c2 is None else round(c2, 3),
            "net_effect_pct_one_tool": None if net1 is None else round(net1, 3),
            "net_effect_pct_two_tools": None if net2 is None else round(net2, 3),
            "b2_rate": (round(sum(1 for h in level if h["won"] and h["errors"] == 2) / len(level), 6)
                        if level else None),
            "mean_final_v2": None if not level else round(_mean([h["final_v2"] for h in level]), 3),
        }
    return report


def player_rows(hands: list[dict]) -> list[dict]:
    groups: dict[tuple[str, str], list[dict]] = {}
    for hand in hands:
        groups.setdefault((hand["player"], hand["mode"]), []).append(hand)
    rows = []
    for (player, mode), items in sorted(groups.items()):
        tool_hands = sum(1 for h in items if h["taxed_tools"] > 0)
        rows.append({
            "player": player, "mode": mode, "hands": len(items), "tool_hands": tool_hands,
            "tool_use_rate": round(tool_hands / len(items), 6),
            "mean_tax_free_final": round(_mean([h["tax_free_final_v2"] for h in items]), 3),
            "mean_final_v2": round(_mean([h["final_v2"] for h in items]), 3),
        })
    return rows


def summarize(hands: list[dict], skipped: dict, *, source: str, iterations: int, seed: int,
              generated_at: str | None = None) -> dict:
    return {
        "generated_at": generated_at or datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "script_version": VERSION,
        "source": source,
        "hands": len(hands),
        "players": len({h["player"] for h in hands}),
        "skipped_rows": skipped,
        "reported_mismatches": sum(1 for h in hands if h["reported_mismatch"]),
        "constants": {"tool_tax_pct": TOOL_TAX_PCT, "shields_max": SHIELDS_MAX, "max_errors": MAX_ERRORS,
                      "bonus_threshold": BONUS_THRESHOLD},
        "delta_m_medium": delta_m_report(hands, iterations, seed),
        "c_star": c_star_report(hands),
    }


# ------------------------------------------------------------------------------------------------------------
# Output
# ------------------------------------------------------------------------------------------------------------
def _csv_value(value):
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    return value


def write_csv(path: Path, columns: list[str], rows: list[dict]) -> None:
    with open(path, "w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(columns)
        for row in rows:
            writer.writerow([_csv_value(row.get(c)) for c in columns])


def write_outputs(out_dir: Path, hands: list[dict], summary: dict, fmt: str) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    written = []
    if fmt in ("csv", "both"):
        for name, columns, rows in (("telemetry_hands.csv", HAND_COLUMNS, hands),
                                    ("telemetry_players.csv", PLAYER_COLUMNS, player_rows(hands))):
            write_csv(out_dir / name, columns, rows)
            written.append(out_dir / name)
    if fmt in ("json", "both"):
        (out_dir / "telemetry_hands.json").write_text(json.dumps(hands, ensure_ascii=False, indent=1) + "\n",
                                                      encoding="utf-8")
        written.append(out_dir / "telemetry_hands.json")
    (out_dir / "calibration_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n",
                                                      encoding="utf-8")
    written.append(out_dir / "calibration_summary.json")
    return written


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Export SixUp v2 telemetry for the ΔM / C* calibration.")
    parser.add_argument("--source", choices=("fixture", "supabase"), default="fixture")
    parser.add_argument("--input", type=Path, help="JSON fixture: an array of telemetry_v2 rows (--source fixture)")
    parser.add_argument("--out-dir", type=Path, default=Path("telemetry-export"))
    parser.add_argument("--format", choices=("csv", "json", "both"), default="both")
    parser.add_argument("--salt", default=os.environ.get("EXPORT_SALT", ""),
                        help="salt of the player pseudonyms (default: $EXPORT_SALT)")
    parser.add_argument("--since", help="first puzzle date (YYYY-MM-DD), Supabase only")
    parser.add_argument("--until", help="last puzzle date (YYYY-MM-DD), Supabase only")
    parser.add_argument("--bootstrap", type=int, default=2000, help="bootstrap iterations of the ΔM CI")
    parser.add_argument("--seed", type=int, default=4242)
    return parser


def main(argv: list[str] | None = None, *, opener=urllib.request.urlopen, env=None) -> int:
    args = build_parser().parse_args(argv)
    env = os.environ if env is None else env
    try:
        if args.source == "fixture":
            if not args.input:
                raise ExportError("--source fixture needs --input")
            rows = load_fixture(args.input)
            source = f"fixture:{args.input.name}"
        else:
            rows = fetch_supabase(env.get("SUPABASE_URL", ""), env.get("SUPABASE_SERVICE_ROLE_KEY", ""),
                                  since=args.since, until=args.until, opener=opener)
            source = "supabase"
        hands, skipped = prepare_hands(rows, args.salt)
        summary = summarize(hands, skipped, source=source, iterations=args.bootstrap, seed=args.seed)
        written = write_outputs(args.out_dir, hands, summary, args.format)
    except ExportError as error:
        print(f"export_telemetry: {error}", file=sys.stderr)
        return 2
    dm = summary["delta_m_medium"]
    print(f"export_telemetry {VERSION}: {summary['hands']} hands, {summary['players']} players "
          f"({sum(skipped.values())} rows skipped) from {source}")
    print(f"  Medium ΔM = {dm['delta_m']} (95% CI {dm['ci95']}, {dm['hands']} hands) — "
          f"{'applicable: offset ' + str(dm['recommended_offset']) if dm['applicable'] else 'not applicable'}")
    for mode, row in summary["c_star"].items():
        print(f"  {mode:6} hands {row['hands']:>6}  tool use {row['tool_use_rate']}  C*₁ {row['c_star_pct_one_tool']} %"
              f"  tax {row['current_tax_pct_per_tool']} %")
    for path in written:
        print(f"  wrote {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
