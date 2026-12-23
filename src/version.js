// SixUp — the app version (Semantic Versioning, MAJOR.MINOR.PATCH), shown as "SixUp v2.9.0" in Settings, in the
// diagnostic snapshot and in bug reports.
//
// Release rule (CLAUDE.md → Versioning): bump APP_VERSION here AND the same constant at the top of sw.js in the same
// commit (tests-js/app-updater.test.mjs fails when they differ). The Service Worker's cache is named after it
// (sixup-v2.9.0), so every release installs a fresh cache and installed apps offer the one-tap "Update" banner.
//   2.x.y  patch: bug fixes, CSS / icon polish, small data fixes
//   2.x.0  minor: new features, scoring updates, new puzzle pools, leaderboard features
//   3.0.0  major: major new game modes or structural overhauls

export const APP_VERSION = "2.9.0";
