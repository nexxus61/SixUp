# CLAUDE.md — SixUp

SixUp (`6↑`) is a zero-cost, serverless daily sorting puzzle, shipped as a mobile-first PWA. It runs on GitHub Pages (static hosting), uses GitHub Actions for the data pipeline, and uses Supabase (Phase 4C+) for the free, anonymous leaderboard and feedback inbox.

## Rules for every change
- **No npm dependencies and no build step.** Plain ES2022 modules in `src/` and plain CSS in `src/styles/`. All asset/module paths must stay relative (`./...`) so the app works at both `/` and `/SixUp/`. `package.json` stays `{"type": "module"}`.
- **Tests:** Write JS unit tests for Node's built-in runner (`node --test "tests-js/**/*.test.mjs"`) in `tests-js/`.
- **Engine code (`src/engine/`) is pure & locked:** No DOM, no `localStorage`, no network. Do not modify engine logic during UI phases unless explicitly instructed. Phase 4B-3 was such an instruction: it added `src/engine/difficulty.js` (Easy/Medium/Hard hands, `E`, multiplier, stars, `finalScore`) and its hooks in `game.js`/`scoring.js`; the lock state machine, the Warning Shield, System 2 + `2·P` and the Sync Key are unchanged. Phase 4B-3c was another: it changed only the multiplier scale, the `E` targets and the star mapping in `difficulty.js`.
- **Locked areas — read only, never modify:**
  - `data/categories/*.json` and `data/manifest.json` (Phase 4B-3 adds `famePercentile` to every item with `scripts/enrich_fame.py`; since 4B-3b it reads Wikidata sitelinks from the official Wikidata API (`wbgetentities`) and runs in the manual **Enrich fame (Wikidata API)** workflow (`.github/workflows/enrich-fame.yml`), which validates, runs every test with no skips, prints the 365-day calibration and commits the data to `main`. Since 4B-3c the 4 country categories without QIDs are looked up by English Wikipedia title (`sites=enwiki&titles=…`, label or `COUNTRY_TITLE_ALIASES`); until the workflow runs again they stay neutral 0.5. After any pool builder rewrites a category, run the workflow again)
  - Python data pipeline (`scripts/`), its tests (`tests/`), and `.github/workflows/` (Phase 4B-3c was an explicit instruction to extend `scripts/enrich_fame.py`, its tests and `scripts/calibration_summary.mjs`)
  - `docs/game-rules.md` (the rule specification — never change without an explicit decision; §7 holds the difficulty levels, the 4B-3c multiplier scale and the star mapping)
- **No live network calls** in code or tests until Phase 4C (Supabase). External links (e.g., Wikidata verification, GitHub Issue) are opened only by user click (`target="_blank" rel="noopener noreferrer"`).
- **UI language:** English for all user-facing strings. Visual identity: Concept C (Midnight Slate, `#0D1117` dark default with system/light fallback, `#6366F1` indigo accent, 3D glossy ceramic `6↑` logo in `assets/logo-source.jpeg`).

## Phases
Each sub-phase is one small, tested PR from a clean branch off `main`.

| Phase | Status | Scope |
| :--- | :--- | :--- |
| 1–3 | Done | Data pipeline (31 categories, 3,517 items, 169 Python tests) |
| 4A-1 | Done | Rules spec, seeded PRNG, UTC calendar, drawRules 6-card drawer, 365-day pool test |
| 4A-2 | Done | Lock state machine, System 2 + `2·P` scoring, spoiler-free share format, `SIXUP-XXXX-XXXX` sync key |
| 4B-1 (PR #27) | Done | Core mobile-first PWA UI: drag/tap, themes, answer-free `localStorage` saves, future-day guard, scroll-free board |
| 4B-2a (PR #28) | Done | 3D ceramic `6↑` logo & SVG-mask spiral reveal + sheen animation, `#1F2631` dark toast, Wikidata source links, UTC countdown, `1080×1350` `<canvas>` PNG share card |
| 4B-2b (PR #29) | Done | `favicon.ico` + `?v=2` cache fix, streamlined 3-icon top bar (Archive, Stats, Settings), 7-day Archive (Practice), Stats, Settings (Theme, How to Play, `SIXUP-XXXX-XXXX` Sync Key, Bug/Idea report), Diagnostic Logger (`logger.js`) + Crash Screen, 5-tap Admin Sandbox mode (SHA-256 admin code) |
| 4B-3 (PR #30) | Done | `famePercentile` (Wikidata sitelinks via QLever, `scripts/enrich_fame.py`; data run pending), `src/engine/difficulty.js` (percentile `z`, `σ = σ_cat·(0.04+0.20·u)`, `Φ` without `Math.exp`, `E` over 15 pairs, Easy/Medium/Hard hands, `×1.00–×1.75` multiplier on 0.05 steps (scale superseded by 4B-3c), 1–5 stars, `finalScore = round(base × M)`, `sigmaOverrides` gate for 4C), briefing picker, finish/share card badge, stats on `finalScore`, logger fields, Sandbox level preview; `docs/game-rules.md` §7 |
| 4B-3b (PR #31) | Done | `scripts/enrich_fame.py` on the official Wikidata API (`wbgetentities`, ≤ 50 QIDs per request, descriptive User-Agent, 0.25 s pause, `Retry-After` / exponential backoff on 429 / 5xx, max 5 attempts, redirects followed; `--source qlever` kept), one-click `enrich-fame.yml` (`workflow_dispatch`, `dry_run`), `scripts/calibration_summary.mjs` (365-day min / median / max multiplier and ceiling share per level), tie-aware real-pool fame tests |
| 4B-3c | In review | Multiplier scale `×1.00–×2.50` on 0.05 steps — Easy `1.00 + 0.40` (`×1.00–1.40`), Medium `1.30 + 0.65` (`×1.30–1.95`), Hard `1.70 + 0.80` (`×1.70–2.50`), `E` targets Easy `0.30…0.85` / Medium `1.10…1.88` / Hard `2.20…3.95` (5–10 % of real-fame days at each ceiling); stars straight from the multiplier (`≤1.20` 1★, `1.25–1.50` 2★, `1.55–1.85` 3★, `1.90–2.20` 4★, `≥2.25` 5★); `MAX_FINAL_SCORE = 2500`; 4B-3 saves keep their multiplier (`LEGACY_MULTIPLIER_RANGES`); `enrich_fame.py` looks up the 4 country categories by enwiki title (≤ 50 titles per `wbgetentities` request, alias table, `normalize=yes` retry, unmatched → median 0.5, > 10 % unmatched fails); calibration summary shows the real-fame ceiling share and star counts |
| 4C | Planned | Supabase integration: post-first-game username & preset SVG avatars, daily leaderboard, monthly Best 20 Days & Hall of Fame, server-side validation, live DB feedback inbox, real `is_admin` |
| 5 | Planned | Daily/Monthly/Yearly #1 cosmetics & frames, optional haptics/audio, keyboard shortcuts, Service Worker offline mode, 4-platform device & RLS security audit |
| 6 | Planned | README showcase, promo material, global launch |

## Checks before a PR
- `node --test "tests-js/**/*.test.mjs"`
- `python -m unittest discover -s tests -v`
- Data changes: `python scripts/validate_data_pool.py` (must print PASSED and rewrite `data/manifest.json`)
- For UI PRs: run Playwright visual verification across phone/tablet/desktop (dark & light) in `/tmp` without committing screenshots to the repo.
