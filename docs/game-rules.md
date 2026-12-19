# SixUp — Game Rules Specification

Status: Phase 1 rules, locked; Phase 4B-3 added the difficulty levels and the score multiplier (§7, plus
the notes marked *4B-3* in §1, §4, §5 and §6). This document is the reference for the engine (`src/engine/`) and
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
- *4B-3:* the hand above is the **Classic** hand, kept only for games saved before difficulty levels existed.
  New games are dealt one of the three level hands of §7 (Easy / Medium / Hard); every player gets the same
  cards, start order and multiplier on the same UTC day **and level**.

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
- *4B-3:* this table is the **base score** (`baseScore`, 0..1000). The game's result is
  `finalScore = round(baseScore × multiplier)` with the multiplier of the level picked before Play (§7), so a
  final score runs from 0 to 1750. A Classic game has the multiplier ×1.00 (`finalScore = baseScore`).

## 5. Monthly Season & Hall of Fame

- Seasons follow the **UTC calendar month** (`seasonKey = "YYYY-MM"`). December 2026 runs from Day 1 to
  Day 17.
- **Monthly score:** the sum of the player's **Best 20 Days** of that month (daily, leaderboard-eligible games
  only). *4B-3:* a day counts with its `finalScore` (§7), so the maximum is 20 × 1750 = 35,000 points.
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
  - *4B-3:* a game with a level shows its final score, level and multiplier, e.g.
    `691 pts · HARD ×1.35 (512 / 1000)`; the image card carries the badge `HARD · ×1.35`. A Classic game keeps
    `512 / 1000`.

## 7. Difficulty Levels & Score Multiplier (Phase 4B-3)

- **Levels.** Before Play the player picks **Easy**, **Medium** or **Hard** (default: the last level picked,
  Medium the first time). The briefing shows each level's multiplier (`×1.25`) and 1–5 stars for that day, and
  never a card, value or pair. The level and its multiplier are **locked when Play is pressed** and stored with
  the game (`difficulty: { mode, multiplier, difficultyStars }`); a saved game always resumes with them.
- **Data.** Every item carries `famePercentile` (0..1, 1 = best known): its in-category percentile rank of
  Wikidata sitelinks (ties share their average rank). The 4 categories without Wikidata QIDs
  (`countries-gdp`, `countries-gdp-per-capita`, `country-area`, `country-population`) are neutral: 0.5.
  Missing or invalid values also count as 0.5. *(4B-3: the code ships first; until the enrichment run of
  `scripts/enrich_fame.py` lands, no item carries `famePercentile`, so every card counts as 0.5: all three
  levels then draw from the whole category and differ only by `E` — lowest, median and highest candidate.)*
- **Model** (per card *i*, inside its own category):
  - `z_i` = percentile rank of the value: `rank / (n − 1)` over the whole category (0-based ascending ranks;
    equal values share their average rank; one item → 0.5). No 10–90 % clipping.
  - `u_i = 1 − famePercentile_i`; `σ_i = σ_cat · (0.04 + 0.20 · u_i)`; `σ_cat = 1.0` for every category until a
    calibration is supplied (`sigmaOverrides`, Phase 4C; a value must be a number in (0, 4], else 1.0).
  - A pair is ordered the wrong way with `P_ij = Φ(−|z_i − z_j| / √(σ_i² + σ_j²))` (equal `z` → 0.5).
    `Φ` is Abramowitz & Stegun 26.2.19 (`1 − ½ · (1 + d₁x + … + d₆x⁶)⁻¹⁶`, |error| < 1.5·10⁻⁷), computed with
    + − × ÷ only (no `Math.exp`), so every device gets bit-identical results.
  - **Expected errors** `E = Σ P_ij` over the 15 pairs of the hand (0 … 7.5).
- **Deterministic level hands.** Candidate `k` of a level uses
  `hashSeed("sixup:day:<YYYY-MM-DD>:<categoryId>:<direction>:<level>:<k>")` with the §1 draw (drawRules, start
  order) on the level's fame pool; 12 candidates (`k = 0 … 11`).
  - **Easy:** pool = the best known 40 % of the category (at least 6 cards; ties at the cut stay in), widened
    to 60 % → 80 % → 100 % only if no valid hand exists; keeps the candidate with the **lowest** `E`
    (well-known cards, spread-out values).
  - **Medium:** pool = the best known 75 % (then 100 %); keeps the **median** candidate by `E`.
  - **Hard:** the whole category; keeps the candidate with the **highest** `E` (less known cards, closer values).
  - Ties in `E` keep the lowest `k`.
- **Multiplier.** `M = base + 0.40 · clamp((E − lo) / (hi − lo), 0, 1)`, clamped to **[1.00, 1.75]** and rounded
  to 0.05 steps (`Math.round(raw · 20) / 20`):

  | Level | base | `E` range `lo … hi` | Multiplier range |
  |---|---|---|---|
  | Easy | ×1.00 | 0.30 … 1.20 | ×1.00 … ×1.40 |
  | Medium | ×1.15 | 1.10 … 1.95 | ×1.15 … ×1.55 |
  | Hard | ×1.35 | 2.20 … 4.10 | ×1.35 … ×1.75 |

  On every day the levels are strictly ordered: Medium ≥ Easy + 0.05 and Hard ≥ Medium + 0.05 (this always stays
  inside each level's own range). The `E` ranges were set by simulation; they are to be re-checked once the
  `famePercentile` data run has landed.
- **Stars (1–5).** `1 + floor(5 · (0.6 · (M − 1) / 0.75 + 0.4 · min(E / 4, 1)))`, capped at 5; Medium never
  shows fewer stars than Easy, Hard never fewer than Medium.
- **Final score.** `finalScore = round(baseScore × M)`, computed on whole 0.05 steps
  (`round(baseScore × 20M / 20)`) so that a true .5 always rounds up (the binary value of 1.15 is slightly
  below 1.15 and would round `50 × 1.15 = 57.5` down).
- **Stats.** Played, Avg Score (of `finalScore`), Streak, Shield Kept, Best (`finalScore`) and a level summary
  (`Easy 2 · Medium 5 · Hard 1 · Avg ×1.24`). The 5-band distribution stays on the 0..1000 base score. Practice,
  Sandbox and broken records are never counted; a stored final score is never trusted — it is recomputed
  from the base score and the level's multiplier.
- **Practice / Sandbox.** Practice days and the Sandbox offer the same levels; their games never count for
  stats, streaks or leaderboards, and the Sandbox writes nothing (not even the level preference).
