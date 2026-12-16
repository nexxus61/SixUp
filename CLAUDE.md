# CLAUDE.md — SixUp

**SixUp** (6↑) is a zero-cost, serverless daily sorting puzzle, shipped as a PWA. It runs on GitHub Pages
(static hosting), uses GitHub Actions for the data pipeline and Supabase for the free, anonymous leaderboard.

## Rules for every change
- **No npm dependencies and no build step.** Write plain ES2022 modules in `src/`. Write tests for Node's
  built-in runner (`node --test "tests-js/**/*.test.mjs"`) in `tests-js/`. `package.json` stays `{"type": "module"}`.
- **Engine code** (`src/engine/`) is pure: no DOM, no `localStorage`, no network.
- **Locked areas — read only, never modify:**
  - `data/categories/*.json` and `data/manifest.json`;
  - the Python data pipeline (`scripts/`), its tests (`tests/`) and `.github/workflows/`.
- **Game rules:** `docs/game-rules.md` is the specification. Implement it as written and do not change it
  without an explicit decision.
- **No live network calls** in code or tests.

## Phases
Order: `4A-1` → `4A-2` → `4B` → `4C` → `Phase 5` → `Phase 6`. Each sub-phase is one small PR from a
clean branch off `main`.

| Phase | Scope |
|---|---|
| 4A-1 | Rules spec, seeded PRNG, UTC calendar, drawRules 6-card drawer, 365-day real-pool test |
| 4A-2 | Lock state machine, System 2 + 2·P scoring, spoiler-free share card, `SIXUP-XXXX-XXXX` sync key |
| 4B | Mobile-first PWA UI: drag/tap, themes, `localStorage` saves and streaks, final reveal, 7-day archive |
| 4C | Supabase daily leaderboard, community stats, monthly Best 20 Days season, Hall of Fame, Pages deploy |
| 5 | Device tests on 4 platforms, Service Worker offline mode, performance and RLS security audit |
| 6 | README showcase, promo material, global launch |

## Checks before a PR
```
node --test "tests-js/**/*.test.mjs"
python -m unittest discover -s tests -v
```
