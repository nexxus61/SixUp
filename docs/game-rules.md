# SixUp — Game Rules Specification

Status: Phase 1 rules, locked. This document is the reference for the engine (`src/engine/`) and
the UI. Terms: *card* = one item of a category; *slot* = one of the 6 positions; *solution* = the 6
cards sorted in the day's direction.

## 1. Daily Puzzle & Epoch

- `EPOCH_UTC = "2026-12-15"` is **Day #1**. `dayNumber = floor((utcMidnight(now) − epoch) / 86 400 000) + 1`,
  never below 1. The puzzle rotates at **UTC midnight** for every player worldwide.
- **Category cycle (31 days).** The 31 categories of `data/manifest.json`, sorted by `id`, are played once per
  cycle: `cycleIndex = floor((dayNumber − 1) / 31)`, `posInCycle = (dayNumber − 1) % 31`.
  - Each cycle's order is a Fisher–Yates shuffle seeded with `hashSeed("sixup:cycle:<cycleIndex>")`.
  - **No category is repeated within 3 consecutive days**, across cycle boundaries too. If one of the
    previous cycle's last 3 categories lands in the new cycle's first 3 slots, it is swapped with the first
    later slot (index ≥ 3) that holds a category not in that tail.
- **Direction alternates per cycle:** even `cycleIndex` → the category's `normalSort`; odd `cycleIndex` →
  the opposite (`asc ↔ desc`). The sort label shown to the player is the category's `directions[direction]`
  (e.g. "North → South").
- **Hand (6 cards).** Seed = `hashSeed("sixup:day:<YYYY-MM-DD>:<categoryId>:<direction>")`, generator
  `mulberry32`. Up to 500 random 6-card attempts; a hand is valid when every one of its 15 pairs passes the
  category's `drawRules`; a deterministic backtracking search is the guaranteed fallback.
  - `allowEqual: false` → `a ≠ b`
  - `minGapAbs` → `|a − b| ≥ minGapAbs`
  - `minGapPct` → `|a − b| / min(|a|, |b|) × 100 ≥ minGapPct` (`a ≠ b` when `min(|a|, |b|) = 0`)
  - These rules are identical to `scripts/validate_data_pool.py`, including its 1e-9 float tolerance.
- **Start order.** A seeded shuffle of the solution. It is reshuffled while 4 or more cards already sit in
  their solution slot; if that still happens after 50 tries, the solution rotated by one slot is used.
- Every player gets the same 6 cards in the same start order on the same UTC day.

## 2. Archive Mode

- The last 7 days are playable: `today − 1` down to `max(1, today − 7)`, newest first. On Day 1 the
  archive is empty.
- Archive games are **practice only**: `isLeaderboardEligible = false`. They never count toward the daily
  leaderboard, the monthly season, the Hall of Fame or streaks.

## 3. Gameplay & Warning Shield

- 6 slots hold the 6 cards in the start order. The player arranges the cards and **locks them one at a time**.
- **Moving cards:**
  - Drag-and-drop moves an unlocked card to a new slot; the unlocked cards shift around it and
    **skip over locked slots**, which never move.
  - Tap-to-swap directly swaps two unlocked cards.
- **One Warning Shield** per game.
  - **Shield intact.**
    - **Correct lock:** the card stays locked, and its correctness is not shown (`locked-correct`, displayed neutrally).
    - **Wrong lock:** the shield **breaks**. The card bounces back (unlocked) and only the distance severity is shown:
      `yellow` = its solution slot is 1 slot away, `red` = 2 or more slots away.
  - **Shield broken.** Every later lock stays locked and gives no feedback (`locked-neutral`), right or wrong.
- **Auto-finish:** locking the 5th card automatically locks the 6th card in the last free slot and ends the game.
- **Timer:** real clock, `t = nowMs − startedAtMs`. It starts when the player presses **Play** and the
  cards are revealed for the first time, and it stops at the final lock (seconds, fractional).
- **Terms used in scoring:**
  - `C` = number of cards in their solution slot at the end (0..6; exactly 5 is impossible).
  - `G0` = number of correct locks made before the shield broke (0..4 when the shield broke).
  - `P` = Order Accuracy: of the 15 card pairs, the number whose relative order in the final arrangement
    matches the solution (0..15).

## 4. Scoring (System 2 + 2·P, max 1000)

Speed factor: `S(t) = 1` for `t ≤ 10 s`, else `S(t) = 1 / (1 + (t − 10) / 60)`.

| Result | Score | Range |
|---|---|---|
| 6/6, shield intact | `880 + round(120 · S(t))` | 880..1000 |
| 6/6, shield broken | `700 + 15·G0 + round(119 · S(t))` | 700..879 |
| Partial, `C ∈ 0..4` | `140·C + 2·P + 15·G0 + round(40 · S(t))` | 0..699 |

- The speed bonus also applies to a `0/6` result.
- The bands never overlap. The highest partial score is 688: `C = 4`, `P = 14`, `G0 = 4`, `S = 1`.

## 5. Monthly Season & Hall of Fame

- Seasons follow the **UTC calendar month** (`seasonKey = "YYYY-MM"`). December 2026 runs from Day 1 to
  Day 17.
- **Monthly score:** the sum of the player's **Best 20 Days** of that month (daily, leaderboard-eligible games
  only). The maximum is 20 × 1000 = 20,000 points.
- Players are anonymous. A cross-device **Sync Key** `SIXUP-XXXX-XXXX` restores the same player on another
  device.
- **Hall of Fame:** the **Top 3 players of every month (🥇 🥈 🥉) are permanently showcased** in the
  Monthly Hall of Fame. The UI explicitly tells players about this during the season.

## 6. Final Screen & Share Card

- **Final screen:** for every card it reveals
  - the actual value (`display`);
  - the actual rank, the player's rank and the delta;
  - the `sourceRef` (with the category `sourceNote`) for verification.
- **Share card:** spoiler-free (no labels, values or ranks).
  - One square per slot: `🟩` = in its solution slot, `🟨` = 1 slot away, `🟥` = 2 or more slots away.
  - The shield line is `🛡️ Perfect Shield` when the shield stayed intact, or `💥 Shield (G₀: X)` with the
    number of correct locks made before it broke.
