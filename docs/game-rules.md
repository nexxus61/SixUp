# SixUp — Game Rules Specification (v2)

Status: **locked v2 specification** (Phase 4B-5). This document is the single reference for the engine
(`src/engine/`), the UI and a future server (Phase 4C). Earlier phases are folded in: Phase 1 rules, the
difficulty levels and multiplier (4B-3, scale 4B-3c, accuracy brake and 18 cards 4B-3e, targets 4B-3f), the
popularity pipeline (4B-3b/d/f) and the Turkish language (4B-4). Phase 4B-5 added the shields per level, the
tactical tools, scoring v2 and this full text; Phase 4B-5b reversed the tool tax (Easy −10 %, Medium −7 %,
Hard −4 % per tool, §4, §6–§8); Phase 4B-5c added **blind mode** (Blind Lock: the hand goes on, unchecked, once the
last shield breaks, §2, §3, §5, §11, §12) without changing a formula, a band or a tax; **v2.9.0** removed the
second-shield rule, so one multiplier rule holds for every level, won and partial hands alike (§3, §6, §8, §11). Change
it only by an explicit decision.

Terms: *card* = one item of a category; *slot* = one of the 6 positions (slot 1 at the top); *solution* = the
6 cards sorted in the day's direction; *hand* = one game of one level; *level* (mode) = Easy, Medium or Hard.

Contents: 1 Daily cycle and card pool · 2 A hand's flow · 3 Shields · 4 Tactical tools · 5 `baseScore` ·
6 `finalScore` · 7 Design rationale · 8 Worked examples · 9 Difficulty model and calibration · 10 Popularity
pipeline and language · 11 UI, constants, save schema, compatibility and offline telemetry · 12 Test invariants
and known limitations.

---

## 1. Daily cycle and card pool (unchanged)

- **Pool.** 31 categories, 3,517 items (`data/manifest.json`, `data/categories/*.json`, read only).
- **Epoch.** `EPOCH_UTC = "2026-12-21"` (Monday, the public launch) is **SixUp #1** (Day #1). `dayNumber = floor((utcMidnight(now) − epoch) / 86 400 000) + 1`,
  never below 1. The puzzle rotates at **UTC midnight** for every player worldwide.
- **Category cycle (31 days).** The 31 categories, sorted by `id`, are played once per cycle:
  `cycleIndex = floor((dayNumber − 1) / 31)`, `posInCycle = (dayNumber − 1) % 31`.
  - Each cycle's order is a Fisher–Yates shuffle seeded with `hashSeed("sixup:cycle:<cycleIndex>")`.
  - **No category is repeated within 3 consecutive days**, across cycle boundaries too. If one of the previous
    cycle's last 3 categories lands in the new cycle's first 3 slots, it is swapped with the first later slot
    (index ≥ 3) that holds a category not in that tail.
- **Direction alternates per cycle:** even `cycleIndex` → the category's `normalSort`; odd → the opposite
  (`asc ↔ desc`). The label shown is the category's `directions[direction]` (e.g. "North → South").
- **A hand (6 cards).** Generator `mulberry32`; up to 500 random 6-card attempts; a hand is valid when every one
  of its 15 pairs passes the category's `drawRules`, with a deterministic backtracking search as the fallback:
  `allowEqual: false` → `a ≠ b`; `minGapAbs` → `|a − b| ≥ minGapAbs`; `minGapPct` → `|a − b| / min(|a|, |b|) ×
  100 ≥ minGapPct` (`a ≠ b` when `min(|a|, |b|) = 0`). The rules are identical to
  `scripts/validate_data_pool.py`, including its 1e-9 float tolerance.
- **Start order.** A seeded shuffle of the solution, reshuffled while 4 or more cards sit in their solution slot;
  after 50 tries the solution rotated by one slot is used.
- **Three levels, 18 different cards.** Every day has an Easy, a Medium and a Hard hand (§9). They are drawn in
  the order Easy → Medium → Hard, each leaving out the cards already dealt (draw version 2), so a day deals
  **18 different cards**. Every player gets the same cards, start order and maximum multiplier on the same UTC
  day and level. The **Classic** hand (one hand, no level) is kept only for games saved before levels existed.
- **Right to play.** Each level can be played **once per UTC day** (Daily and each Practice day alike): up to
  three hands a day, in any order. Each level has its own save (`game:<daily|archive>:<day>:<level>`).
- **Streak.** A day extends the streak once, with the **first** level finished that day.
- **Official score of the day.** The day's best game: the highest `finalScore` among its finished levels (ties:
  the game finished first, then the easier level). Stats, the monthly Best 20 Days and the future leaderboard
  use it.
- **Archive (Practice).** The last 7 days (`today − 1` down to `max(1, today − 7)`) are playable as practice:
  `isLeaderboardEligible = false`; never counted for the leaderboard, the season, the Hall of Fame or streaks.
- **Sandbox (admin).** Same levels and **exactly the same shields and tools as the daily game** (each level's
  own shields + 1 value tool + 1 compare; not unlimited). It writes nothing and never counts.
- **Monthly season & Hall of Fame.** Seasons follow the UTC calendar month (`seasonKey = "YYYY-MM"`; December
  2026 runs from Day 1 to Day 11). Monthly score = the sum of the player's **Best 20 Days** (each day with its
  best `finalScore`, daily eligible games only). The **Top 3 players of every month** are permanently shown in
  the Hall of Fame. Players are anonymous; the Sync Key `SIXUP-XXXX-XXXX` restores a player on another device.

## 2. A hand's flow

1. **Play.** The level, its maximum multiplier `M`, the brake threshold and the scoring version are locked when
   Play is pressed; the timer starts (real clock, `t = nowMs − startedAtMs`, seconds, fractional).
2. **Move.** Drag-and-drop moves an unlocked card; the unlocked cards shift around it and **skip over locked
   slots**. Tap-to-swap swaps two unlocked cards.
3. **Lock** cards one at a time with the lock button.
   - **Right lock** (the card is in its solution slot): it stays locked (`locked-correct`).
   - **Wrong lock:** `errors` (`b`) grows by 1, a shield breaks, the card **bounces back** (stays unlocked) and a
     hint is shown (§3). The wrong lock that breaks the level's **last** shield (`errors = SHIELDS_MAX[mode]`:
     Easy / Medium the 2nd, Hard the 1st) also turns **blind mode** on.
4. **Blind mode (Phase 4B-5c, Blind Lock).** The hand does **not** end when the shields are gone (`blindMode = true`):
   - unlocked cards still move (drag, tap-to-swap) and the unused tools still work on them;
   - every lock is a **blind lock** (`blind-locked`, the `blindLocked` state): it is **not checked** — no green / red,
     no bounce, no distance or direction hint, no error yet. A blind-locked card counts as locked: it never moves
     and a value tool cannot target it (a compare needs at least one unlocked card, as for any locked card);
   - the board shows `No shields left · Blind mode: locks reveal at finish` /
     `Kalkan bitti · Kör mod: kilitler el sonunda açılır`, and a blind-locked card looks neutral (dim dashed frame,
     closed lock, no result colour).
5. **Auto-finish.** When 5 cards are locked (`locked-correct` + `blind-locked`), the 6th locks itself in the last
   free slot (in blind mode as `blind-locked`) and the hand ends:
   - no blind lock (every lock was checked) → **won**;
   - blind mode, **every blind lock in its solution slot** → **won** with `errors = SHIELDS_MAX[mode]` (Easy / Medium
     `b = 2`, Hard `b = 1`);
   - blind mode, **at least one blind lock wrong** → **partial finish**: `errors` grows by the number of wrong blind
     locks (at least 2: two cards swap places), each one added to `errorLog` with `blind: true`; `shieldsBroken`
     stays `SHIELDS_MAX[mode]`. `s` and `p` are read from the final board; `ℓ` counts only the right locks made before
     blind mode (`correctLocks`).
6. **Tools** (§4) can be used at any moment between Play and the end; the clock never stops.

Counters: `errors` (`b`) = wrong locks so far, wrong blind locks included once the hand is judged (at most
`MAX_ERRORS = SHIELDS_MAX + 6`: Easy / Medium 8, Hard 7); `shieldsBroken = Math.min(errors, SHIELDS_MAX[mode])` (never
above the level's shields).

| Hand result | Easy / Medium (2 shields) | Hard (1 shield) | `base` band |
|---|---|---|---|
| Won, `b = 0` (Perfect Shield) | ✓ | ✓ | 880–1000 |
| Won, `b = 1` | ✓ | ✓ (all blind locks right) | 790–879 |
| Won, `b = 2` | ✓ (all blind locks right) | — | 700–789 |
| Partial: a wrong blind lock | `b = 4 … 8` | `b = 3 … 7` | ≤ 688 |

*Before 4B-5c* a wrong lock with no shield left ended the hand at once (Easy / Medium at the 3rd error, Hard at the
2nd: `out-of-shields`). Saves of such hands — and of a v2 hand that went on making checked locks after its last
shield — keep that rule when they are loaded (§11).

## 3. Shields

| Level | `SHIELDS_MAX` | Wrong-lock hint | Blind mode from |
|---|---|---|---|
| Easy | 2 | direction (`▲` / `▼`, where the true slot is) **and** distance (`1 spot` / `2+ spots`) | the 2nd error |
| Medium | 2 | distance only (`1 spot` / `2+ spots`) | the 2nd error |
| Hard | 1 | distance only (`1 spot` / `2+ spots`) | the 1st error |

- Distance: `yellow` = the solution slot is 1 slot away, `red` = 2 or more. Direction (Easy): `▲` = the true slot
  is higher (towards slot 1), `▼` = lower. The hint stays on the card until it moves or is locked.
- The HUD shows one shield icon per shield of the level (intact / broken).
- **The last shield** still gives its hint and bounces the card back; then blind mode starts (§2): a blind lock
  never gives a hint, and the wrong blind locks only show on the result screen, with every card's right / wrong
  reveal as usual (`Blind locks: 3 of 4 right` / `Kör kilit: 4 kilitten 3 doğru`).
- **What a broken shield costs.** Base points only: the lower band of the win (790 or 700 instead of 880) or the partial
  formula (§5). `shieldsBroken` never touches the multiplier, on any level: a `b = 2` win and a partial finish keep the
  bonus of their base score like every other hand (§6). *Until v2.8.1* a second-shield rule set `eff = 1.00` once 2
  shields were broken, which could only happen on Easy and Medium; it was removed in v2.9.0.
- **Easy's directional hint — information per wrong lock** (the true slot uniform over the 5 other slots):

  | Wrong lock in slot | distance only (bits) | distance + direction (bits) |
  |---|---|---|
  | 1 or 6 (edge) | 0.722 | 0.722 |
  | 2 or 5 | 0.971 | 1.371 |
  | 3 or 4 | 0.971 | 1.922 |
  | Mean over the 6 slots | **0.888** | **1.338** (+51 %) |

## 4. Tactical tools

| Level | Value tool | `w` | `σ = w/√12` | Compare | Tax per tool (`TOOL_TAX_PCT`) |
|---|---|---|---|---|---|
| Easy | exact value | 0 | 0 | ✓ | −10 % |
| Medium | approximate value | 0.10 | 0.029 | ✓ | −7 % |
| Hard | shifted range | 0.25 | 0.072 | ✓ | −4 % |

(`σ = w/√12` is the spread of the true percentile inside a window of width `w`: the information order is exact
> approximate > range, and since 4B-5b the tax follows it — the strongest hint pays the most, §7.)

**Rules of use.**
- Each hand has **1 value tool + 1 compare** (a level's other value tools are refused). A used tool is disabled.
- Usable at any moment from Play to the end of the hand; the clock never stops.
- A value tool cannot target a locked card. A compare needs two different cards, at least one of them unlocked.
- The result stays on its card(s) until the hand ends; the tax is paid even if it did not help (§6).
- Results come from the engine (`src/engine/tools.js`), are the same for every player of the day, and are never
  stored as trusted data: a save keeps `{ type, targets, usedAtSec }` and the result is recomputed on load.

### 4.1 Compare (Easy −10 %, Medium −7 %, Hard −4 %)
Shows which of the two cards comes first in the day's direction (`▲` on the card that comes first, `▼` on the
other, and a toast "First: A · then: B"). Equal values show `=`, **without a refund**: the lock engine accepts only
one order of two equal cards (ties sorted by id), so the "both orders right" condition of a refund is never met.
*4B-4b check:* the daily pool deals **0 equal pairs in 730 days × 3 levels** (2,190 hands), so `=` only appears with
synthetic data.

### 4.2 Exact value (Easy, `w = 0`, `σ = 0`)
The card's true value in its category's unit and the active language's format (`1,250 km²` / `1.250 km²`,
`499 BCE` / `MÖ 499`), shown as `= value`.

### 4.3 Approximate value (Medium, `w = 0.10`, `σ = 0.029`)
- `P(x)`: the category's percentile function (value → `[0, 1]`) over its sorted values, linear interpolation,
  equal values sharing their average rank; flat beyond the extremes. Natural resolution = `10^−d`, `d` = the most
  decimals any value of the category has (years 1, latitude 0.01, …).
- Steps `s ∈ {1, 2, 5} × 10^n`, from small to large, all with `s ≥ 2 × naturalResolution`
  (`APPROX_MIN_STEP_FACTOR = 2`).
- For each step: centre `c = floor((v + s/2) / s) · s` (half always up, consistent for negatives), cell
  `[c − s/2, c + s/2)`, cell width `P(c + s/2) − P(c − s/2)`.
- The **largest** step whose cell width is ≤ 0.10 is chosen; if none qualifies, the smallest allowed step.
- **`[min, max]` rule (4B-5 decision):** a step whose centre falls outside the category's `[min, max]` is skipped
  (beyond the extremes `P` is flat, so a huge cell would pass and show a number no card can have — `~$0` for an
  $8 B GDP, `~−50°` for −41.3°). The choice is made by **skipping steps**, never by clamping the centre to the
  exact `min` / `max`, so the shown value never reveals an extreme.
- **Year guard (4B-5 decision):** in a year category a centre `c = 0` for `v ≠ 0` moves one step finer, again while
  it is still 0 (`−490 → ~400 BCE` with this pool: `~500 BCE` would lie below its `min` −499). Other units keep
  `~0` (`~0°` latitude is a real answer).
- Shown as `~c` in the category's unit and the active language (`~1990`, `~4,800 m` / `~4.800 m`).

### 4.4 Shifted range (Hard, `w = 0.25`, `σ = 0.072`)
In this order:
1. Deterministic shift `u = hashSeed("sixup:tool:range:<date>:<mode>:<cardId>") / 2³² ∈ [0, 1)`: every player
   sees the same range that day.
2. `z = P(v)`, `z_lo = z − u · 0.25`, `z_hi = z_lo + 0.25`.
3. A window outside `[0, 1]` is moved back inside, keeping its width.
4. While the window holds fewer than **3 distinct values** (`RANGE_MIN_DISTINCT`), it widens by 0.01 per side.
5. `Q(z)` (the inverse percentile, linear interpolation) turns it into values, rounded **outward** to a nice step:
   `lo` down, `hi` up, so `lo ≤ v ≤ hi` and `lo < hi` always hold.
6. While the effective width `P(hi) − P(lo)` exceeds `1.5 · 0.25` (`RANGE_MAX_WIDTH_FACTOR`), a finer step is used.
7. **Collisions** (on the rounded, shown ends): a shown `lo` or `hi` equal to the value of another card of the
   hand, or both ends on the category bounds.
   - **7a (4B-5 decision):** first the finer steps of the same window are tried; each must still keep
     `lo ≤ v ≤ hi`, `lo < hi`, ≥ 3 distinct values, a width ≤ `1.5 · w` (finer grids are not nested in coarser
     ones) and a step ≥ the natural resolution (`refined: true`).
   - Then `u = (u + 0.61803398875) mod 1` and back to step 1; at most **20 tries** (`RANGE_MAX_ATTEMPTS`).
8. **Fallback after 20 tries:** the first try's colliding end is pushed outward one step at a time until it is free
   or reaches the category bound; this overrides the `1.5 · w` limit and the save keeps `actualWidth` and
   `fallbackUsed`. *4B-5 decision:* the push runs with the display step and every finer step, and the **narrowest**
   valid range wins.
9. **One-sided ends:** `lo` on the category minimum shows `≤ hi` (`≤ 1850`), `hi` on the maximum shows `≥ lo`
   (`≥ 35M`). No range rests on both bounds at once.

Full-pool scan (365 days × 18 cards, all 31 categories; `tests-js/phase-4b5.test.mjs`): every range keeps
`lo ≤ v ≤ hi`, `lo < hi`, no shown end on another card of the hand, never both bounds; `u` is deterministic. Step 7a
cut the fallback from **72 / 6,570 cards (1.10 %, widest 0.933)** to **20 / 6,570 (0.30 %, widest 0.528)**; 7a
resolved 352 collisions; 6,304 cards need a single try.

**Python / JS rounding.** Every rounding uses the explicit formula `floor((v + s/2) / s) · s` on integers scaled by
`10^k` (`k` = the decimals of `v` and `s`): `floor((2V + S) / (2S)) · S / 10^k`, with `floor` / `ceil` to the step for
the range ends. `tests/test_tool_rounding_parity.py` checks the same vectors (positive, negative, exact halves,
decimals; `tests/fixtures/tool_rounding_vectors.json`) give identical results in Python and JS.

## 5. `baseScore` (0–1000)

- **Speed factor (unchanged):** `f(t) = t ≤ 10 ? 1 : 60 / (t + 50)` (the same as v1's `1 / (1 + (t − 10)/60)`).
- **Half-up rounding:** `halfUp(x) = Math.floor(x + 0.5)` for every integer rounding.
- **Variables:** `k` = correct locks before the first error (0–4; the automatic 6th lock is not counted; equal to
  v1's `G₀` / `preShieldCorrectCount`); `s` = cards in their solution slot at the end (0–4 in a partial finish);
  `p` = correctly ordered pairs of the 15 (0–14); `ℓ` = correct locks at the end (`ℓ ≤ s`) — *4B-5c:* only the
  checked locks made before blind mode, a blind lock never counts; `t` = seconds. A partial hand has
  `SHIELDS_MAX + 2 … MAX_ERRORS` errors in blind mode (`SHIELDS_MAX + 1` for a pre-4B-5c save); neither this
  formula nor §6 reads how many errors it made.

| Result | Formula | Band |
|---|---|---|
| Won, `b = 0` | `halfUp(880 + 120 · f(t))` (`PERFECT_BASE`, `PERFECT_SPEED`) | 880–1000 |
| Won, `b = 1` | `halfUp(790 + 10 · k + 49 · f(t))` (`BAND_B[0]`, `W_K`, `W_F`) | 790–879 |
| Won, `b = 2` | `halfUp(700 + 10 · k + 49 · f(t))` (`BAND_B[1]`) | 700–789 |
| Partial (a wrong blind lock) | `halfUp(140 · s + 2 · p + 15 · ℓ + 40 · f(t))` (`PARTIAL_WEIGHTS`) | ≤ 688 |

The bands never overlap: `partial ≤ 688 < 700 ≤ b2 ≤ 789 < 790 ≤ b1 ≤ 879 < 880 ≤ perfect ≤ 1000`
(highest partial: `140·4 + 2·14 + 15·4 + 40 = 688`).

## 6. `finalScore`

Four steps, all in **integer percent** (no floating-point multiplier ever reaches the score):

1. `base` (§5).
2. `effPct = 100`; if `base > 400` (`BONUS_THRESHOLD`):
   `effPct = 100 + floor(((mPct − 100) · (base − 400) + 300) / 600)` (`mPct = 100 · M`, half up). The base score is the
   only condition: the same rule for Easy, Medium and Hard, for a win and for a partial finish.
3. Tax `C = taxedTools · TOOL_TAX_PCT[mode]` (at most `2 · TOOL_TAX_PCT[mode]`, else an error);
   `shownPct = floor((effPct · (100 − C) + 50) / 100)`.
4. `final = floor((base · shownPct + 50) / 100)`.

Only **one multiplier** is shown, `shownPct / 100` (no intermediate product): `×1.07 (incl. −10% tool)` /
`×1.07 (araç −%10 dahil)`. It may be below ×1.00 (×0.90 / ×0.80 on an Easy ×1.00 day).

| Level | no tool | 1 tool | 2 tools |
|---|---|---|---|
| Easy | ×1.00–1.40 | ×0.90–1.26 | ×0.80–1.12 |
| Medium | ×1.00–1.95 | ×0.93–1.81 | ×0.86–1.68 |
| Hard | ×1.00–2.50 | ×0.96–2.40 | ×0.92–2.30 |

Reference implementation (`src/engine/scoring.js`, `computeBaseScoreV2` / `applyScoringV2`, followed exactly):

```js
const f = t => (t <= 10 ? 1 : 60 / (t + 50));
const halfUp = x => Math.floor(x + 0.5);

function baseScore(h) {
  const F = f(h.t);
  if (h.won && h.errors === 0) return halfUp(880 + 120 * F);
  if (h.won) return halfUp((h.errors === 1 ? 790 : 700) + 10 * h.k + 49 * F);
  return halfUp(140 * h.s + 2 * h.p + 15 * h.l + 40 * F); // partial
}

function finalScore(h, mode, mPct /* e.g. 195 */) {
  const base = baseScore(h);
  let effPct = 100;
  if (base > 400) {
    effPct = 100 + Math.floor(((mPct - 100) * (base - 400) + 300) / 600);
  }
  const C = h.taxedTools * TOOL_TAX_PCT[mode];
  if (C > 2 * TOOL_TAX_PCT[mode]) {
    throw new Error(`Invalid tool tax C=${C} for mode=${mode}`);
  }
  const shownPct = Math.floor((effPct * (100 - C) + 50) / 100);
  return { base, effPct, shownPct, final: Math.floor((base * shownPct + 50) / 100) };
}
```

Reference values (Medium ×1.65, no tool): `847` (won, `b = 1`) → ×1.48 = `1254`; `757` (won, `b = 2`) → ×1.39 = `1052`;
`663` (partial, 4 of 6) → ×1.28 = `849`; `343` (partial, 2 of 6) → ×1.00 = `343`.

**Ordering guarantees** (same level, same `M`, same tools): `effPct` never falls as `base` rises, so a higher `base` never
scores a lower `finalScore` (without a tool always a higher one; the tax can round two neighbours to the same score) and
the bands carry through: perfect > `b = 1` > `b = 2` > every partial finish. The one tie between two bands (Easy ×1.05,
2 tools, 880 and 879 → `730`) needs a perfect hand of 4 hours. Losing on purpose never pays more than winning, and
breaking the 2nd shield never more than stopping at the first. Hands with a different number of tools are not covered:
the tool tax is the player's own choice and can reorder them (as before v2.9.0).

## 7. Design rationale

- **Why Easy keeps the direction.** It adds 51 % information per wrong lock (0.888 → 1.338 bits, §3) without a
  price; Easy is the learning level, and its multiplier ceiling (×1.40) keeps the gain small.
- **Why the tax comes after the multiplier.** At `base = 1000` a base point is worth
  `dFinal/dBase = M + base · (M − 1) / 600` final points (the accuracy brake's slope): Easy **2.07**, Medium
  **3.53**, Hard **5.00**. A tax on `base` would be amplified up to 5× on Hard and cost a different share on each
  level; a tax on the multiplier costs the same share of the final score everywhere.
- **Why the strongest hint pays the most (4B-5b decision).** The tax follows the information a tool gives, not
  the level's multiplier: Easy's exact value removes a card's whole uncertainty (`σ = 0`) and costs **−10 %**,
  Medium's approximate value (`σ = 0.029`) **−7 %**, Hard's shifted range (`σ = 0.072`) only **−4 %**. Hard keeps its
  appeal: a player who reaches for help there still keeps most of the ×1.70–2.50 bonus (×0.92–2.30 with both tools),
  while Easy, the learning level, is not won by revealing values. The 4B-5 rates (3 / 8 / 12 %) rose with the
  multiplier and made Hard's help the dearest in points. The exact rates are a product decision: they will be
  monitored with **Phase 4C telemetry** (§11) and change only by a new decision.
- **Break-even tax `C*`** (Poisson error model: the tax at which one tool's expected gain equals its cost):

  | Level | `C*` average player | `C*` expert | Tax for 1 / 2 tools |
  |---|---|---|---|
  | Easy | 4.2 % | 2.0 % | 10 % / 20 % |
  | Medium | 14.8 % | 6.7 % | 7 % / 14 % |
  | Hard | 21.4 % | 13.9 % | 4 % / 8 % |

  On Easy a tool costs more than it gains for every player (10 % > `C*`); on Medium one tool pays for an average
  player and is about even for an expert (7 % vs 6.7 %), and two (14 %) sit just under the average `C*`; on Hard
  one or two tools (4 / 8 %) pay for every player (below the expert's 13.9 %).
- **Difficulty calibration is preserved.** The `E → M` ranges, the stars and the 18-card draw are unchanged (§9);
  v2 only changes how a hand's result turns into a score.

## 8. Worked examples (all checked by `tests-js/phase-4b5.test.mjs`)

| # | Level, `M` | Hand | Tools | `base` | `effPct` | `C` | `shownPct` | `finalScore` |
|---|---|---|---|---|---|---|---|---|
| 1 | Easy ×1.20 | won, `b = 0`, `t = 25` | 1 / 0 | 976 | 119 | 10 / 0 | 107 / 119 | **1044** / 1161 |
| 2 | Medium ×1.80 | won, `b = 2`, `k = 1`, `t = 40` | 1 / 0 | 743 | 146 | 7 / 0 | 136 / 146 | **1010** / 1085 |
| 3 | Hard ×2.30 | won, `b = 1`, `k = 3`, `t = 18` | 2 / 1 / 0 | 863 | 200 | 8 / 4 / 0 | 184 / 192 / 200 | **1588** / 1657 / 1726 |
| 4 | Hard ×2.30 | partial (blind, `b = 4`; pre-4B-5c: the 2nd error), `s = 3`, `p = 10`, `ℓ = 2`, `t = 60` | 1 / 0 | 492 | 120 | 4 / 0 | 115 / 120 | **566** / 590 |
| 5 | Easy ×1.00 | won, `b = 0`, `base = 1000` | 2 | 1000 | 100 | 20 | 80 | **800** |
| 6 | Medium ×1.95 | partial (blind, `b = 4`; pre-4B-5c: the 3rd error), `s = 4`, `p = 14`, `ℓ = 4`, `t = 10` | 0 | 688 | 146 | 0 | 146 | **1004** |

Example 6 is the best partial finish there is. It still loses to every win of the same day and tools: the lowest `b = 2`
win (`base = 700`) scores `700 × 1.48 = 1036`.

*Before v2.9.0* the second-shield rule gave Example 2 `effPct = 100` (691 / 743) and Example 6 688; the other examples
are unchanged. *4B-5b:* the hands with a tool, under the 4B-5 rates (3 / 8 / 12 %) and that rule, scored 1122, 684, 1312 /
1519, 522 and 940.

## 9. Difficulty model and calibration (unchanged)

Difficulty Levels & Score Multiplier (Phase 4B-3, scale 4B-3c, accuracy brake 4B-3e, targets 4B-3f).

- **Levels.** Before Play the player picks **Easy**, **Medium** or **Hard** (default: the last level picked while
  it is still open, Medium the first time). The briefing shows each level's maximum multiplier (`Up to ×2.50`) and
  1–5 stars for that day, and never a card, value or pair. The level, its maximum multiplier, the brake threshold,
  the draw version and the scoring version are **locked when Play is pressed** and stored with the game
  (`difficulty: { mode, multiplier, difficultyStars, bonusThreshold, drawVersion, scoringVersion }`); a saved game
  always resumes with them — a game saved under the 4B-3 scale (Easy ×1.00–1.40, Medium ×1.15–1.55, Hard
  ×1.35–1.75) keeps its multiplier and still counts with it.
- **Three levels a day (4B-3e).** Each level once per UTC day, with its own save; the briefing shows a finished
  level as `✓ 1731 pts` (tap: its result) and lets the player pick only the open ones; a level in progress is
  resumed on load; once all three are finished, the app opens the day's best result (§1). Games saved before 4B-3e
  under the old one-game-per-day key (`game:<mode>:<day>`) are read as the game of their level (or as a Classic
  game), keep their old hand and multiplier and move to their level key when saved again.
- **Model** (per card *i*, inside its own category):
  - `z_i` = percentile rank of the value: `rank / (n − 1)` over the whole category (0-based ascending ranks; equal
    values share their average rank; one item → 0.5). No 10–90 % clipping.
  - `u_i = 1 − famePercentile_i`; `σ_i = σ_cat · (0.04 + 0.20 · u_i)`; `σ_cat = 1.0` for every category until a
    calibration is supplied (`sigmaOverrides`, Phase 4C; a value must be a number in (0, 4], else 1.0).
  - A pair is ordered the wrong way with `P_ij = Φ(−|z_i − z_j| / √(σ_i² + σ_j²))`. *4B-3e:* two cards with the same
    value (`v_i = v_j`, so `z_i = z_j`) are right in either order: their `P_ij = 0` (it was 0.5). `Φ` is Abramowitz &
    Stegun 26.2.19 (`1 − ½ · (1 + d₁x + … + d₆x⁶)⁻¹⁶`, |error| < 1.5·10⁻⁷), computed with + − × ÷ only (no
    `Math.exp`), so every device gets bit-identical results.
  - **Expected errors** `E = Σ P_ij` over the 15 pairs of the hand (0 … 7.5).
- **Deterministic level hands.** Candidate `k` of a level uses
  `hashSeed("sixup:day:<YYYY-MM-DD>:<categoryId>:<direction>:<level>:<k>")` with the §1 draw (drawRules, start
  order) on the level's fame pool; 12 candidates (`k = 0 … 11`).
  - *4B-3e — 18 different cards (draw version 2).* The levels are drawn in the order Easy → Medium → Hard, and each
    level's pools leave out the cards already dealt to the easier levels (the fame cut-offs are taken on the whole
    category first). Easy's hand is therefore the same as before; Medium and Hard never repeat a card of the day.
    The smallest category has 31 items, so after Easy and Medium at least 19 cards remain; every category draws
    three disjoint valid hands (checked over 365 days, both directions and extra dates). A game saved before 4B-3e
    (draw version 1, the independent hands) is rebuilt with its old hand.
  - **Easy:** pool = the best known 40 % of the category (at least 6 cards; ties at the cut stay in), widened to
    60 % → 80 % → 100 % only if no valid hand exists; keeps the candidate with the **lowest** `E`.
  - **Medium:** pool = the best known 75 % (then 100 %); keeps the **median** candidate by `E`.
  - **Hard:** the whole category; keeps the candidate with the **highest** `E`.
  - Ties in `E` keep the lowest `k`.
- **Multiplier (4B-3c).** `M = base + range · clamp((E − lo) / (hi − lo), 0, 1)`, clamped to **[1.00, 2.50]** and
  rounded to 0.05 steps (`Math.round(raw · 20) / 20`):

  | Level | base | dynamic range | `E` range `lo … hi` | Multiplier range |
  |---|---|---|---|---|
  | Easy | ×1.00 | +0.40 | 0.25 … 0.72 | ×1.00 … ×1.40 |
  | Medium | ×1.30 | +0.65 | 1.00 … 1.73 | ×1.30 … ×1.95 |
  | Hard | ×1.70 | +0.80 | 2.20 … 4.05 | ×1.70 … ×2.50 |

  (`E` ranges of 4B-3f; 4B-3e used Easy 0.25 … 0.68, Medium 1.00 … 1.68 and the same Hard range; 4B-3c used Easy
  0.30 … 0.85, Medium 1.10 … 1.88, Hard 2.20 … 3.95.)

  On every day the levels are strictly ordered: Medium ≥ Easy + 0.05 and Hard ≥ Medium + 0.05 (this always stays
  inside each level's own range: Easy ≤ ×1.40 → Medium ≤ ×1.45; Medium ≤ ×1.95 → Hard ≤ ×2.00). The `E` ranges are
  calibrated over 365 days (`node scripts/calibration_summary.mjs`) so that, on days whose category carries real
  fame data, each level sits at its ceiling on about 5–10 % of the days. This multiplier is the level's **maximum**
  of the day (`Up to ×…`); the score uses the accuracy brake (v1) or step 2 of §6 (v2).
  - *4B-3e calibration:* the `E` ranges were re-tuned for the 4B-3d fame data (Wikipedia pageviews + Vital
    Articles) and the disjoint 18-card draw. The 4B-3d dry run (old draw) gave mean `E` 0.43 / 1.35 / 2.94 and
    ceiling shares of 1.4 % / 1.1 % / 7.1 %; on the same pool the disjoint draw raises the mean `E` by ×1.00 /
    ×1.03 / ×1.04 (Easy is drawn first, so its hand does not change). Scaling the per-day `E` of the disjoint draw
    so that the old draw reproduces those ceiling shares gives an estimated 7–9 % at the ceiling per level with the
    ranges above (5–7 % if only the mean `E` is scaled). On the 4B-3c sitelinks ranks, whose `E` is higher
    (0.57 / 1.55 / 3.20), Easy and Medium sat at their ceiling on about a quarter of the days and Hard on ~9 %.
  - *4B-3f fine-tuning:* the first real pageviews run (Enrich fame, `dry_run: false`, after 4B-3e) measured Easy at
    its ceiling on 10.1 % (37/365, mean `E` 0.43), Medium on 11.8 % (43/365, mean `E` 1.40) and Hard on 8.5 % (31/365,
    mean `E` 3.07). Hard stays as it is; Easy's `hi` moves 0.68 → 0.72 and Medium's 1.68 → 1.73. A level reaches its
    ceiling once the rounded multiplier does, i.e. from `E ≥ lo + 0.9375 · (hi − lo)` for Easy (0.653 → 0.691) and
    `E ≥ lo + (0.625 / 0.65) · (hi − lo)` for Medium (1.654 → 1.702). Mapping the per-day `E` tail of the 365 days onto
    the measured shares gives Easy 27–28 days (7.4–7.7 %) and Medium 27–28 days (7.4–7.7 %), clear of both 5 % and
    10 %. On the sitelinks ranks the new ranges put Easy at its ceiling on 20.8 %, Medium on 19.5 % and Hard on
    9.0 % of the days. The tests check 5–10 % per level on the pageviews data and a 15–25 % / 15–25 % / 5–10 %
    transition band on the sitelinks ranks.
  - **Live 365-day calibration** (pageviews fame data, current pool):

    | Level | `M` range | days at the ceiling | mean `E` | mean stars |
    |---|---|---|---|---|
    | Easy | ×1.00–1.40 | 7.4 % | 0.43 | 1.28★ |
    | Medium | ×1.30–1.95 | 6.6 % | 1.40 | 2.90★ |
    | Hard | ×1.70–2.50 | 8.2 % | 3.06 | 4.00★ |

- **Stars (1–5).** Straight from the final (rounded) multiplier, monotone:

  | Stars | Multiplier |
  |---|---|
  | ★☆☆☆☆ | ≤ ×1.20 |
  | ★★☆☆☆ | ×1.25–1.50 |
  | ★★★☆☆ | ×1.55–1.85 |
  | ★★★★☆ | ×1.90–2.20 |
  | ★★★★★ | ≥ ×2.25 |

  So Easy shows 1–2★, Medium 2–4★ and Hard 3–5★, and the stars never fall from Easy to Hard.
- **Accuracy brake (4B-3e; v1 games).** `BONUS_THRESHOLD = 400` (`src/engine/difficulty.js`).
  - `accuracy = clamp((baseScore − 400) / (1000 − 400), 0, 1)`
  - `effectiveMultiplier = round2(1 + (M − 1) · accuracy)` — rounded to 2 decimals **before** the multiplication.
  - `finalScore = round(baseScore × effectiveMultiplier)`; final scores run from 0 to 2500.
  - Example: base 832 on a Hard ×2.50 day → accuracy 72 % → ×2.08 → 1731 (`Base 832 · Accuracy 72% → ×2.08 = 1731`).
  - Both roundings run on whole hundredths with integers, so a true …5 always rounds up on every device.
  - A v1 game stores `base`, `accuracy`, `maxMultiplier`, `effectiveMultiplier`, `finalScore` and its
    `bonusThreshold`; the final score is recomputed from the **stored** threshold. A game saved before 4B-3e has no
    threshold: no brake, `finalScore = round(baseScore × M)` on whole 0.05 steps. v2 games use §6 instead.
- **Stats.** Days Played (and the number of games), Avg Best (the mean of the daily bests' `finalScore`), Streak,
  Shield Kept and Best — all on each day's best game — and a level summary counting every game
  (`Easy 2 · Medium 5 · Hard 1 · Avg ×1.87`, the mean effective multiplier of the daily bests). The 5-band
  distribution stays on the 0..1000 base score. Practice, Sandbox and broken records are never counted; a stored
  final score is never trusted — it is recomputed (`recomputeRecordScore`: v2 from base, `M` and the tax; v1 from
  base, `M` and the stored threshold).

## 10. Popularity pipeline and language support (unchanged)

- **`famePercentile`** (0..1, 1 = best known) on every item, written by `scripts/enrich_fame.py` in the manual
  **Enrich fame** workflow.
  - 4B-3b: the in-category percentile rank of Wikidata sitelinks (ties share their average rank) from the Wikidata
    API (`wbgetentities`). Items with a QID are looked up by QID (`ids=Q…`). *4B-3c:* the 4 categories without
    Wikidata QIDs (`countries-gdp`, `countries-gdp-per-capita`, `country-area`, `country-population`) are looked up
    by English Wikipedia title (`sites=enwiki&titles=A|B|…`, at most 50 per request): the item's label, or an alias
    (`USA` → `United States`, `Czechia` → `Czech Republic`, `DR Congo` → `Democratic Republic of the Congo`,
    `Georgia` → `Georgia (country)`, `Ireland` → `Republic of Ireland`, …). A title that finds no item keeps the
    category median 0.5 (more than 10 % unmatched fails the run). Missing or invalid values count as 0.5; a
    category whose items are all 0.5 draws all three levels from the whole category.
  - *4B-3d / 4B-3f:* `famePercentile = round(min(100, pageviews percentile + Vital Articles bonus) / 100, 4)` —
    12-month median Wikipedia pageviews of the item's enwiki article (in-category percentile; sitelinks percentile
    for no title / 404), +20 / +10 / +5 for Vital Articles level 1–3 / 4 / 5, `data/fame_overrides.json` last.
    *4B-3f:* the Pageviews API does not follow redirects, so every enwiki title is first resolved to its target
    article (`action=query&redirects=1`, 50 titles per request) and the pageviews and Vital Articles level are read
    under that target (`Taiwan Island` → its article).
- **Language.** English (default) and Türkçe: the saved `sixup_lang` choice, else the browser's first language
  (`tr…` → Türkçe), else English; the automatic choice is never saved. Türkçe texts (`src/i18n/tr.js`) and card
  names (`data/i18n/tr.json`) load lazily. The language never touches the engine: same cards, levels, tools and
  scores. Tool results are formatted in the active language (§4).

## 11. UI, constants, save schema, compatibility and offline telemetry

**UI (EN + TR).**
- Briefing: the three level boxes side by side; under the selected one a one-line strip — `2 shields · exact
  value −10% · compare −10%` / `2 shields · approx value −7% · compare −7%` / `1 shield · range −4% · compare −4%`
  (`2 kalkan · tam değer −%10 · kıyaslama −%10`, `2 kalkan · yaklaşık değer −%7 · kıyaslama −%7`,
  `1 kalkan · aralık −%4 · kıyaslama −%4`), no overflow at 320 px. Every tax shown (strip, tool bar, result line) is
  read from `TOOL_TAX_PCT`; the How to Play text quotes the same rates (checked by a test).
- Board: shield icons in the HUD; the hint badge on a bounced card; a two-button tool bar under the board with the
  tax above each name; picking a target shows what to tap and a **Cancel** button (one tap; tapping the tool again
  also cancels); result chips stay on the cards (`= 1963`, `~1990`, `1950–1975`, `⇅ ▲` / `⇅ ▼`).
- Board in blind mode (4B-5c): the strip `No shields left · Blind mode: locks reveal at finish` /
  `Kalkan bitti · Kör mod: kilitler el sonunda açılır` above the cards; blind-locked cards neutral (dim dashed frame,
  closed lock); the toast of the last shield ends with `Blind mode` / `Kör mod`.
- Result: one score line `Base 863 → ×1.92 (incl. −4% tool) = 1657`, the shield result (`🛡️ Perfect Shield`,
  `💥 1/2 shields`, `💥 Out of shields`), and for a hand that went blind `Blind locks: 3 of 4 right`. A result at or
  below 400 points shows `×1.00` like any other multiplier, without a note (the second-shield note of 4B-5c went with its
  rule in v2.9.0).
- The shield / tool toast on screen is cleared the moment the hand ends and the result screen opens.
- On a Practice (or Sandbox) day the result screen's level buttons are headed `OTHER PRACTICE LEVELS` /
  `DİĞER PRATİK SEVİYELERİ` instead of `MORE LEVELS TODAY` / `BUGÜN DİĞER SEVİYELER`.
- Share text and the 1080×1350 card: the v2 shield result, plus **🔍** when at least one tool was used (no effect on
  the score). Spoiler-free: no names, values, ranks or tool results.

**Constants (one source: `src/engine/scoring.js`).**

| Constant | Value |
|---|---|
| `SCORING_VERSION` | 2 (saves without it are v1) |
| `SHIELDS_MAX` | `{ easy: 2, medium: 2, hard: 1 }` |
| `SHIELD_DIRECTIONAL` | `{ easy: true, medium: false, hard: false }` |
| `MAX_ERRORS` | `{ easy: 8, medium: 8, hard: 7 }` (`SHIELDS_MAX + 6`, 4B-5c) |
| `PERFECT_BASE`, `PERFECT_SPEED` | 880, 120 |
| `BAND_B` | `[790, 700]` (`b = 1`, `b = 2`) |
| `W_K`, `W_F` | 10, 49 |
| `PARTIAL_WEIGHTS` | 140 / 2 / 15 / 40 |
| `BONUS_THRESHOLD` | 400 |
| `TOOL_TAX_PCT` | `{ easy: 10, medium: 7, hard: 4 }` (4B-5b) |
| `LEGACY_TOOL_TAX_PCT` | `{ easy: 3, medium: 8, hard: 12 }` (the 4B-5 rates, read from older v2 saves only) |
| `REVEAL_W` | `{ exact: 0, approx: 0.10, range: 0.25 }` |
| `APPROX_MIN_STEP_FACTOR` | 2 |
| `RANGE_MIN_DISTINCT` | 3 |
| `RANGE_MAX_WIDTH_FACTOR` | 1.5 |
| `RANGE_MAX_ATTEMPTS` | 20 |

**Save schema (v2 game record).** Kept fields: `baseScore`, `accuracy` (null in v2), `maxMultiplier`,
`effectiveMultiplier` (= `shownPct / 100`), `finalScore`, `bonusThreshold`. New fields:
- `scoringVersion` (2); `errors`, `shieldsBroken`, `kBeforeFirstError`;
- `errorLog[]`: `{ lockIndex, cardId, distance, direction }` per error;
- `toolsUsed[]`: `{ type, targets, result, taxPct, refunded, usedAtSec }` (the game save keeps
  `{ type, targets, usedAtSec }`; results are recomputed on load);
- `toolTaxPct`, `effBeforeTax` (saves from before v2.9.0 also carry `secondShieldRuleApplied`: ignored and dropped);
- `approxShown` (`{ cardId, center, step, display }`), `rangeShown` (`{ cardId, lo, hi, kind, display, actualWidth,
  fallbackUsed }`);
- `snapshotAtError2`: `{ s, p, l, t }` taken unconditionally when `errors === 2`, on every level; *4B-5c:* on Hard,
  whose 2nd error can only be a wrong blind lock, it is the board at the end of a partial blind hand;
- *4B-5c:* the game save keeps `blindMode`, the `blind-locked` slots and their `blind-locked` / `auto-blind-locked`
  lock-history entries; `errorLog` entries of wrong blind locks carry `blind: true` (their `lockIndex` is the card's
  blind lock). On load the history is replayed: a blind lock must still sit in its slot, blind-locked, and a finished
  blind hand is judged again by the engine (a stored result is never trusted);
- `mV1` (the day's v1 multiplier, today equal to `maxMultiplier`) and `shadowScoreV1`.

A stored final score is never trusted: stats recompute it from the stored fields (`recomputeRecordScore`).

**Backward compatibility.** Saves without `scoringVersion` are v1 (one Warning Shield, then neutral locks; System 2 +
`2·P`) with their 4B-3e brake; games from before 4B-3e keep the brake-free rule; a v1 game in progress resumes as
v1. New hands are v2. *4B-5c:* a v2 save without `blindMode` is from before blind mode; its lock history decides
(checked locks or `out-of-shields` after the last shield → the old rule, kept for that hand; otherwise blind mode).
Cloud: `supabase/migrations/002_phase_4b5c_blind_lock.sql` lets the server accept `errors` up to `MAX_ERRORS`
(the bands and the v2 scoring of `001_phase_4c.sql` are unchanged). *4B-5b:* a v2 save with a `toolTaxPct` of the 4B-5 rates (Easy 3 / 6, Medium 8 / 16, Hard
12 / 24) keeps its tool count and is rescored at the current `TOOL_TAX_PCT` (`taxedToolsFromPct`), as the game replay
already does; within 2 tools the two sets never give the same `toolTaxPct`. `SCORING_VERSION` stays 2.
*v2.9.0:* results of any earlier day whose bonus the second-shield rule had taken away (Easy / Medium, 2 or more errors,
`base > 400`) are rescored by the rule of §6: on the device whenever they are read (`recomputeRecordScore`: Stats, Archive,
the day's best, a reopened result, the results of the account), in the cloud once by
`supabase/migrations/008_remove_second_shield_penalty.sql`. No score goes down; `errors`, `shieldsBroken`, the card order
and `shadowScoreV1` stay as saved, and `SCORING_VERSION` stays 2.

**Offline telemetry (no network until Phase 4C).**
- `shadowScoreV1` = the same hand under the **v1 rules**, with `mV1` and **no tax**: `errors = 0` → v1 perfect
  (`880 + round(120 · S)`); `errors = 1` → v1 shield broken (`700 + 15 · G₀ + round(119 · S)`); `errors ≥ 2` (a
  `b = 2` win, or a partial finish) → v1 ended the hand at its 2nd error, so the v1 partial formula
  runs on `snapshotAtError2` (`140 · s + 2 · p + 15 · G₀ + round(40 · S)` with `s, p, t` of the snapshot) with the v1
  brake and `mV1`. *Note:* the v1 15-point term uses `kBeforeFirstError` (`G₀`, exactly v1's `calculateScore`),
  while v2's partial formula uses `ℓ` (correct locks at the end).
- **Medium calibration** (after at least 2,000 Medium hands):
  `ΔM = −Σ(F_i − 1.10 · S_i) / Σ_active(B_i · a_i)`, with `F_i` the **untaxed** v2 final score of hand *i* (`C = 0`, no
  tool tax: `S_i` is untaxed too, so the tools cancel out), `S_i` its `shadowScoreV1`, `B_i` its base score and
  `a_i = max(0, (B_i − 400) / 600)`; `Σ_active` runs over the hands whose bonus is active
  (`B_i > 400`). Applied only if a player-level
  bootstrap 95 % CI excludes 0 and `|ΔM| ≥ 0.02`; rounded to 0.01; a fixed offset `[1.30 + ΔM, 1.95 + ΔM]`, at most
  −0.10 in total; the 365-day `Easy < Medium` test must still pass. The model expectation of 4B-5 (`ΔM ≈ −0.06`) is from
  before v2.9.0, which raises `F` of the 2-error and partial hands. The `b = 2` rate is a monitoring indicator only.
- **Tax monitoring** (Phase 4C telemetry) per level and player from `C*` (§7): the tool use rate and the net effect
  of a tool on the expected final score. The 4B-5b rates deliberately sit apart (Easy a net cost, Hard a net gain)
  instead of the old −5 % … 0 % band; any change of a rate is a new explicit decision (older saves are rescored as
  above).

## 12. Test invariants and known limitations

**Invariants** (`tests-js/phase-4b5.test.mjs`, `tests-js/phase-4b5-ui.test.mjs`, `tests-js/unified-multiplier.test.mjs`,
`tests/test_tool_rounding_parity.py`):
- Bands `partial ≤ 688 < 700 ≤ b2 ≤ 789 < 790 ≤ b1 ≤ 879 < 880 ≤ perfect ≤ 1000` over a grid of `t`, `k`, `s`, `p`, `ℓ`.
- One multiplier rule (v2.9.0): for a given base score, `M` and tax, `effPct`, `shownPct` and `finalScore` are the same
  for every number of errors, on every level; `base ≤ 400` is always `×1.00` before the tax. With the same `M` and tools
  perfect > `b = 1` > `b = 2` > partial (one rounding tie, never a reversal: §6). The client and the server give the same numbers on all 1,030,029
  inputs (`supabase/tests/008_remove_second_shield_penalty.sql`).
- Blind mode (4B-5c): the last shield (Easy / Medium 2nd, Hard 1st) turns it on and the hand goes on; a blind lock
  gives no feedback, cannot move and cannot be a value tool's target; Easy / Medium with every blind lock right →
  `b = 2` win (700–789), a wrong one → partial (≤ 688); Hard with every blind lock right → `b = 1` win (790–879), a wrong
  one → partial; the bonus of §6 in every case; `errors ≤ MAX_ERRORS`; a blind hand round-trips through a save; edited blind saves are rejected; a
  pre-4B-5c v2 save keeps its old rule.
- `shieldsBroken ≤ SHIELDS_MAX[mode]`; `C ≤ 2 · TOOL_TAX_PCT[mode]` (an error otherwise).
- `finalScore === Math.floor((base · shownPct + 50) / 100)` exactly; the 6 examples of §8.
- `shadowScoreV1` for perfect, 1 error, `b = 2` win and partial (with `snapshotAtError2`; on Hard the board at the
  end of a blind partial); v1 and pre-4B-3e saves unchanged.
- Tools: the 365 × 18 range scan (§4.4), the 730-day equal-pair check, the approximate step `≥ 2 ×` natural
  resolution and its centre inside `[min, max]`, consistent rounding of negatives (southern latitudes, BCE years),
  JS / Python rounding parity.

**Known limitations.**
- `C*` and the expected Medium shift come from a Poisson error model and an assumed ~350-point mean partial hand, under
  the second-shield rule of that time; they are estimates until real telemetry exists (§11).
- The shadow score differs in behaviour, not only in formula: a v1 player would have played differently after the
  shield broke, so `shadowScoreV1` is a reference, not a counterfactual.
- Easy's directional hint is not priced separately (§7).
- The range fallback (step 8) can exceed `1.5 · w` on 0.30 % of the cards (widest 0.528); the save records it.
- Blind mode (4B-5c): the partial `errors` grows by the wrong blind locks, which the v2 formula does not read.
  `scripts/export_telemetry.py` (v1.2.0) accepts `errors ≤ MAX_ERRORS` (Easy / Medium 8, Hard 7), so
  blind partial hands stay in the ΔM / C* export; only rows above `MAX_ERRORS` are skipped (`bad-base-or-errors`).
- Telemetry keeps `tax_free_final_v2` as the player's version of the game reported it. The export scores every hand again
  from its base score, so hands from before and after v2.9.0 are compared under one rule; a hand reported under the old
  rule is not counted as a mismatch.
