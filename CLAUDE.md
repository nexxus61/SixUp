# CLAUDE.md — SixUp

SixUp (`6↑`) is a zero-cost, serverless daily sorting puzzle, shipped as a mobile-first PWA. It runs on GitHub Pages (static hosting), uses GitHub Actions for the data pipeline, and uses Supabase (Phase 4C+) for the free, anonymous leaderboard and feedback inbox.

## Rules for every change
- **No npm dependencies and no build step.** Plain ES2022 modules in `src/` and plain CSS in `src/styles/`. All asset/module paths must stay relative (`./...`) so the app works at both `/` and `/SixUp/`. `package.json` stays `{"type": "module"}`.
- **Tests:** Write JS unit tests for Node's built-in runner (`node --test "tests-js/**/*.test.mjs"`) in `tests-js/`.
- **Engine code (`src/engine/`) is pure & locked:** No DOM, no `localStorage`, no network. Do not modify engine logic during UI phases unless explicitly instructed.
- **Locked areas — read only, never modify:**
  - `data/categories/*.json` and `data/manifest.json`
  - Python data pipeline (`scripts/`), its tests (`tests/`), and `.github/workflows/`
  - `docs/game-rules.md` (the rule specification — never change without an explicit decision)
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
| 4B-2b | Next | `favicon.ico` + `?v=2` cache fix, streamlined 3-icon top bar (Archive, Stats, Settings), 7-day Archive (Practice), Stats, Settings (Theme, How to Play, `SIXUP-XXXX-XXXX` Sync Key, Bug/Idea report), Diagnostic Logger (`logger.js`) + Crash Screen, 5-tap Admin Sandbox mode |
| 4C | Planned | Supabase integration: post-first-game username & preset SVG avatars, daily leaderboard, monthly Best 20 Days & Hall of Fame, server-side validation, live DB feedback inbox, real `is_admin` |
| 5 | Planned | Daily/Monthly/Yearly #1 cosmetics & frames, optional haptics/audio, keyboard shortcuts, Service Worker offline mode, 4-platform device & RLS security audit |
| 6 | Planned | README showcase, promo material, global launch |

## Checks before a PR
- `node --test "tests-js/**/*.test.mjs"`
- `python -m unittest discover -s tests -v`
- For UI PRs: run Playwright visual verification across phone/tablet/desktop (dark & light) in `/tmp` without committing screenshots to the repo.
