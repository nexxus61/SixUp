# SixUp — Game Rules Specification

Status: Phase 1 rules, locked; Phase 4B-3 added the difficulty levels and the score multiplier (§7, plus
the notes marked *4B-3* in §1, §4, §5 and §6); Phase 4B-3c widened the multiplier to ×1.00–×2.50, mapped the
1–5 stars straight onto it and gave the 4 country categories real fame data (§7); Phase 4B-3e added the accuracy
brake (`BONUS_THRESHOLD`, effective multiplier), three levels a day with 18 different cards, the day's best game,
`P_ij = 0` for equal values and re-tuned `DIFFICULTY_TARGETS` (§4, §5, §6, §7, notes marked *4B-3e*). This document is the reference for the engine (`src/engine/`) and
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
- *4B-3e:* the three level hands of a day share no card: **18 different cards** (6 + 6 + 6) per day (§7).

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
  final score runs from 0 to 2500 (*4B-3c*; 1750 on the 4B-3 scale). A Classic game has the multiplier ×1.00
  (`finalScore = baseScore`).
- *4B-3e:* the level's multiplier is a **maximum**; the accuracy brake of §7 turns it into the
  `effectiveMultiplier` the base score earned: `finalScore = round(baseScore × effectiveMultiplier)`. This table
  and its bands are unchanged; the maximum final score stays 2500 (base 1000 on a ×2.50 day).

## 5. Monthly Season & Hall of Fame

- Seasons follow the **UTC calendar month** (`seasonKey = "YYYY-MM"`). December 2026 runs from Day 1 to
  Day 17.
- **Monthly score:** the sum of the player's **Best 20 Days** of that month (daily, leaderboard-eligible games
  only). *4B-3:* a day counts with its `finalScore` (§7), so the maximum is 20 × 2500 = 50,000 points (*4B-3c*).
  *4B-3e:* a day counts with its **best** game: the highest `finalScore` among the levels finished that day (§7).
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
    `947 pts · HARD ×1.85 (512 / 1000)`; the image card carries the badge `HARD · ×1.85`. A Classic game keeps
    `512 / 1000`. Four-digit final scores up to `2500` fit the result screen, the stats and the 1080×1350 card.
  - *4B-3e:* the multiplier shown is the **effective** one, e.g. `1731 pts · HARD ×2.08 (832 / 1000)` and the
    badge `HARD · ×2.08 · base 832`. When another level of the same day scored higher, the share text adds
    `Today's best: 1950 pts · MEDIUM` and the image's challenge line reads `Today's best: 1950. Beat it?`.
- *4B-3e:* the final screen shows one score line `Base 832 · Accuracy 72% → ×2.08 = 1731` (at or below the
  threshold: `Base 320 · Accuracy 0% → ×1.00 = 320`; the accuracy is floored to a whole percent, 100 % only at
  1000) under the level pill `HARD ★★★★★ · Up to ×2.50`, and compact buttons for the other levels of the day:
  `Play Medium (Up to ×1.65)` starts a level not played yet in one tap, `Easy ✓ 1102 pts` opens a finished one.
  The breakdown of the base score now starts with `Placement` (the tier points: 880, 700 or 140 per card in
  place) so that "Base" only names the 0..1000 score.

## 7. Difficulty Levels & Score Multiplier (Phase 4B-3, scale 4B-3c, accuracy brake 4B-3e, targets 4B-3f)

- **Levels.** Before Play the player picks **Easy**, **Medium** or **Hard** (default: the last level picked
  while it is still open, Medium the first time). The briefing shows each level's maximum multiplier
  (`Up to ×2.50`) and 1–5 stars for that day, and never a card, value or pair. The level, its maximum multiplier
  and the brake threshold are **locked when Play is pressed** and stored with the game
  (`difficulty: { mode, multiplier, difficultyStars, bonusThreshold, drawVersion }`); a saved game always
  resumes with them — a game saved under the 4B-3 scale (Easy ×1.00–1.40, Medium ×1.15–1.55, Hard ×1.35–1.75)
  keeps its multiplier and still counts with it.
- **Three levels a day (4B-3e).** Each level can be played **once per UTC day** (Daily and each Practice day
  alike), so a player may finish up to three games a day, in any order. Every level has its own save
  (`game:<daily|archive>:<day>:<level>`). The briefing shows a finished level as `✓ 1731 pts` (tap: its
  result) and lets the player pick only the open ones; a level in progress is resumed on load. Once all three
  are finished, the app opens the day's best result.
  - **The day's best counts.** The day's official result is its **best game**: the highest `finalScore` among
    the finished levels (ties: the game finished first, then the easier level). The stats, the monthly Best 20
    Days and the future leaderboard use it.
  - **Streak.** A day extends the streak once, with the **first** level finished that day; finishing a 2nd or
    3rd level the same day never extends it again.
  - Games saved before 4B-3e under the old one-game-per-day key (`game:<mode>:<day>`) are read as the game of
    their level (or as a Classic game), keep their old hand and multiplier and move to their level key when they
    are saved again; old history entries count once.
- **Data.** Every item carries `famePercentile` (0..1, 1 = best known): its in-category percentile rank of
  Wikidata sitelinks (ties share their average rank), from the Wikidata API (`wbgetentities`) run of
  `scripts/enrich_fame.py`. Items with a QID are looked up by QID (`ids=Q…`). *4B-3c:* the 4 categories without
  Wikidata QIDs (`countries-gdp`, `countries-gdp-per-capita`, `country-area`, `country-population`) are looked
  up by English Wikipedia title (`sites=enwiki&titles=A|B|…`, at most 50 per request): the title is the item's
  label, or an alias for the few labels that are not the exact article title (`USA` → `United States`,
  `Czechia` → `Czech Republic`, `DR Congo` → `Democratic Republic of the Congo`, `Georgia` →
  `Georgia (country)`, `Ireland` → `Republic of Ireland`, …). A title that still finds no item keeps the
  category median 0.5 (more than 10 % unmatched fails the run). Until that run lands, those 4 categories are
  neutral: every item 0.5. Missing or invalid values also count as 0.5; a category whose items are all 0.5
  draws all three levels from the whole category, and they differ only by `E` (lowest, median, highest
  candidate).
  - *4B-3d / 4B-3f:* once the Enrich fame workflow has written the popularity data, `famePercentile` is
    `round(min(100, pageviews percentile + Vital Articles bonus) / 100, 4)` (12-month median Wikipedia
    pageviews of the item's enwiki article, in-category percentile; +20 / +10 / +5 for Vital Articles level
    1–3 / 4 / 5; `data/fame_overrides.json` last). *4B-3f:* the Pageviews API does not follow redirects, so every
    enwiki title is first resolved to its target article (`action=query&redirects=1`, 50 titles per request)
    and the pageviews and Vital Articles level are read under that target (`Taiwan Island` → its article).
- **Model** (per card *i*, inside its own category):
  - `z_i` = percentile rank of the value: `rank / (n − 1)` over the whole category (0-based ascending ranks;
    equal values share their average rank; one item → 0.5). No 10–90 % clipping.
  - `u_i = 1 − famePercentile_i`; `σ_i = σ_cat · (0.04 + 0.20 · u_i)`; `σ_cat = 1.0` for every category until a
    calibration is supplied (`sigmaOverrides`, Phase 4C; a value must be a number in (0, 4], else 1.0).
  - A pair is ordered the wrong way with `P_ij = Φ(−|z_i − z_j| / √(σ_i² + σ_j²))`. *4B-3e:* two cards with
    the same value (`v_i = v_j`, so `z_i = z_j`) are right in either order: their `P_ij = 0` (it was 0.5).
    `Φ` is Abramowitz & Stegun 26.2.19 (`1 − ½ · (1 + d₁x + … + d₆x⁶)⁻¹⁶`, |error| < 1.5·10⁻⁷), computed with
    + − × ÷ only (no `Math.exp`), so every device gets bit-identical results.
  - **Expected errors** `E = Σ P_ij` over the 15 pairs of the hand (0 … 7.5).
- **Deterministic level hands.** Candidate `k` of a level uses
  `hashSeed("sixup:day:<YYYY-MM-DD>:<categoryId>:<direction>:<level>:<k>")` with the §1 draw (drawRules, start
  order) on the level's fame pool; 12 candidates (`k = 0 … 11`).
  - *4B-3e — 18 different cards (draw version 2).* The levels are drawn in the order Easy → Medium → Hard, and
    each level's pools leave out the cards already dealt to the easier levels (the fame cut-offs are taken on the
    whole category first). Easy's hand is therefore the same as before; Medium and Hard never repeat a card of
    the day. The smallest category has 31 items, so after Easy and Medium at least 19 cards remain; every
    category draws three disjoint valid hands (checked over 365 days, both directions and extra dates). A game
    saved before 4B-3e (draw version 1, the independent hands) is rebuilt with its old hand.
  - **Easy:** pool = the best known 40 % of the category (at least 6 cards; ties at the cut stay in), widened
    to 60 % → 80 % → 100 % only if no valid hand exists; keeps the candidate with the **lowest** `E`
    (well-known cards, spread-out values).
  - **Medium:** pool = the best known 75 % (then 100 %); keeps the **median** candidate by `E`.
  - **Hard:** the whole category; keeps the candidate with the **highest** `E` (less known cards, closer values).
  - Ties in `E` keep the lowest `k`.
- **Multiplier (4B-3c).** `M = base + range · clamp((E − lo) / (hi − lo), 0, 1)`, clamped to **[1.00, 2.50]** and
  rounded to 0.05 steps (`Math.round(raw · 20) / 20`):

  | Level | base | dynamic range | `E` range `lo … hi` | Multiplier range |
  |---|---|---|---|---|
  | Easy | ×1.00 | +0.40 | 0.25 … 0.72 | ×1.00 … ×1.40 |
  | Medium | ×1.30 | +0.65 | 1.00 … 1.73 | ×1.30 … ×1.95 |
  | Hard | ×1.70 | +0.80 | 2.20 … 4.05 | ×1.70 … ×2.50 |

  (`E` ranges of 4B-3f; 4B-3e used Easy 0.25 … 0.68, Medium 1.00 … 1.68 and the same Hard range; 4B-3c used
  Easy 0.30 … 0.85, Medium 1.10 … 1.88, Hard 2.20 … 3.95.)

  On every day the levels are strictly ordered: Medium ≥ Easy + 0.05 and Hard ≥ Medium + 0.05 (this always stays
  inside each level's own range: Easy ≤ ×1.40 → Medium ≤ ×1.45; Medium ≤ ×1.95 → Hard ≤ ×2.00). The `E` ranges are
  calibrated over 365 days (`node scripts/calibration_summary.mjs`) so that, on days whose category carries
  real fame data, each level sits at its ceiling on about 5–10 % of the days. This multiplier is the level's
  **maximum** of the day (`Up to ×…`); the score uses the accuracy brake below.
  - *4B-3e calibration:* the `E` ranges were re-tuned for the 4B-3d fame data (Wikipedia pageviews + Vital
    Articles) and the disjoint 18-card draw. The 4B-3d dry run (old draw) gave mean `E` 0.43 / 1.35 / 2.94
    and ceiling shares of 1.4 % / 1.1 % / 7.1 %; on the same pool the disjoint draw raises the mean `E` by
    ×1.00 / ×1.03 / ×1.04 (Easy is drawn first, so its hand does not change). Scaling the per-day `E` of the
    disjoint draw so that the old draw reproduces those ceiling shares gives an estimated 7–9 % at the ceiling
    per level with the ranges above (5–7 % if only the mean `E` is scaled). Until the Enrich fame workflow
    writes the pageviews data the pool keeps the 4B-3c sitelinks ranks, whose `E` is higher (0.57 / 1.55 /
    3.20): there Easy and Medium sat at their ceiling on about a quarter of the days and Hard on ~9 %.
  - *4B-3f fine-tuning:* the first real pageviews run (Enrich fame, `dry_run: false`, after 4B-3e) measured
    Easy at its ceiling on 10.1 % (37/365, mean `E` 0.43), Medium on 11.8 % (43/365, mean `E` 1.40) and Hard on
    8.5 % (31/365, mean `E` 3.07). Hard stays as it is; Easy's `hi` moves 0.68 → 0.72 and Medium's 1.68 → 1.73.
    A level reaches its ceiling once the rounded multiplier does, i.e. from `E ≥ lo + 0.9375 · (hi − lo)` for
    Easy (0.653 → 0.691) and `E ≥ lo + (0.625 / 0.65) · (hi − lo)` for Medium (1.654 → 1.702). Mapping the per-day
    `E` tail of the 365 days onto the measured shares (both a pure scale and a scale + shift fitted to the mean
    `E`) gives Easy 27–28 days (7.4–7.7 %) and Medium 27–28 days (7.4–7.7 %), clear of both 5 % and 10 %. (A
    Medium `hi` of 1.76–1.80 would land at 4.9–6.6 %: the Medium tail is dense, since Medium keeps the median
    candidate.) On the sitelinks ranks the new ranges put Easy at its ceiling on 20.8 %, Medium on 19.5 % and Hard
    on 9.0 % of the days. The tests check 5–10 % per level on the pageviews data and a 15–25 % / 15–25 % / 5–10 %
    transition band on the sitelinks ranks.
- **Stars (1–5).** Straight from the final (rounded) multiplier, monotone:

  | Stars | Multiplier |
  |---|---|
  | ★☆☆☆☆ | ≤ ×1.20 |
  | ★★☆☆☆ | ×1.25–1.50 |
  | ★★★☆☆ | ×1.55–1.85 |
  | ★★★★☆ | ×1.90–2.20 |
  | ★★★★★ | ≥ ×2.25 |

  So Easy shows 1–2★, Medium 2–4★ and Hard 3–5★, and since the multipliers rise from Easy to Hard on every day,
  the stars never fall.
- **Accuracy brake (4B-3e).** The bonus grows with the base score: a weak game earns no multiplier.
  - `BONUS_THRESHOLD = 400` (one constant in `src/engine/difficulty.js`).
  - `accuracy = clamp((baseScore − 400) / (1000 − 400), 0, 1)`
  - `effectiveMultiplier = round2(1 + (M − 1) · accuracy)` — rounded to 2 decimals **before** the
    multiplication, so the shown equation always multiplies out.
  - `finalScore = round(baseScore × effectiveMultiplier)`
  - So a base score at or below 400 scores ×1.00 (`finalScore = baseScore`), 1000 scores the full maximum
    (`M`), and the effective multiplier never falls as the base score rises. Example: base 832 on a Hard ×2.50
    day → accuracy 72 % → ×2.08 → 1731.
  - Both roundings run on whole hundredths with integers (`round(100 · (1 + (M − 1) · accuracy))`, then
    `round(baseScore × hundredths / 100)`), so a true …5 always rounds up and every device and a future server
    get the same value (the plain floating-point formula would round a few true .005 values down, e.g. base 402
    at ×2.50 → 1.005).
  - Every game stores `base`, `accuracy`, `maxMultiplier`, `effectiveMultiplier`, `finalScore` and its
    `bonusThreshold`; the final score is always recomputed from base, maximum and the **stored** threshold, so
    a later change of `BONUS_THRESHOLD` never changes an old score. A game saved before 4B-3e has no threshold:
    no brake, `finalScore = round(baseScore × M)` computed on whole 0.05 steps (`round(baseScore × 20M / 20)`,
    so a true .5 always rounds up).
- **Stats.** Days Played (and the number of games), Avg Best (the mean of the daily bests' `finalScore`),
  Streak, Shield Kept and Best — all on each day's best game (*4B-3e*) — and a level summary counting every game
  (`Easy 2 · Medium 5 · Hard 1 · Avg ×1.87`, the mean effective multiplier of the daily bests). The 5-band
  distribution stays on the 0..1000 base score (of each day's best). Practice, Sandbox and broken records are
  never counted; a stored final score is never trusted — it is recomputed from the base score, the level's
  maximum multiplier and the stored threshold.
- **Practice / Sandbox.** Practice days and the Sandbox offer the same levels; their games never count for
  stats, streaks or leaderboards, and the Sandbox writes nothing (not even the level preference; its finished
  levels are remembered in memory for the session only).
