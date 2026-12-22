// SixUp — app entry (Phase 4B-3e). Playable PWA with local saves, a 3-icon top bar (Archive, Stats,
// Settings), Practice days, an internal diagnostic log with crash recovery, the isolated Admin Sandbox and
// Easy / Medium / Hard levels with a daily maximum score multiplier (picked on the briefing, locked at Play).
// Phase 4B-3e: each level can be played once a day (18 different cards); the day's best game counts.
// No network calls besides the same-origin data files, unless the optional cloud is configured (Phase 4C-1:
// src/cloud/ — guest / Google / Email + Password account, cloud saves with an offline queue, Daily / Weekly /
// Monthly leaderboards and v2 telemetry; lazily loaded, the game never waits for it and works the same without it).
// Phase 4B-4: English / Türkçe (src/i18n/). The language only changes texts: switching it mid-game keeps the
// game state, timer, shield and card order, and never changes the day's cards, levels or scores.
// v2.7.0: one-tap in-app updates (src/pwa/updater.js + src/ui/appUpdate.js): a new release waits in the Service
// Worker, a "New update ready" banner shows outside a hand (never on the board), Settings → App & Updates checks on
// demand; applying reloads once and keeps every save, the account session, the language and the theme.
// v2.8.0: the signed-in account's results from other devices (src/cloud/hydration.js) show up without a reload:
// refreshProgress() redraws the open Archive / Stats and today's briefing or result when they arrive or go.
// v2.8.1: a link that carries a session (a password reset link this device did not ask for, or one somebody sent) never
// signs in by itself: showLinkConfirm() asks first, and a "no" leaves the session and the results as they are.

import {
  createGameState, DIFFICULTY_LEVELS, EPOCH_UTC, formatDuration, getDayNumber, getPublicView, isV2Puzzle, lockSlot,
  reorderUnlocked, swapSlots, useGameTool,
} from "./engine/index.js";
import {
  ARCHIVE_WINDOW_DAYS, loadManifest, loadPuzzle, loadTurkishItems, resolveAllowedDay,
} from "./data/loader.js";
import { i18n, legalPageHref, t, takeLanguageParam, tn } from "./i18n/index.js";
import { pageCloudConfig, takeAuthCallback } from "./cloud/config.js";
import { CLASSIC_SLOT, cleanHistoryEntry, createLocalStore, summarizeFinishedState } from "./storage/localStore.js";
import { createUpdateBanner } from "./ui/appUpdate.js";
import { openArchive } from "./ui/archiveDrawer.js";
import { createBoard } from "./ui/board.js";
import { copyText } from "./ui/clipboard.js";
import { mountCountdown } from "./ui/countdown.js";
import { createSimulatedCrash, renderCrashScreen } from "./ui/crashScreen.js";
import { ICONS } from "./ui/dom.js";
import { closeAllDialogs, createDrawer, wireDialog } from "./ui/drawer.js";
import { openNewPassword } from "./ui/emailAuth.js";
import { openFeedback } from "./ui/feedback.js";
import { openLeaderboard } from "./ui/leaderboardDrawer.js";
import { openLinkConfirm } from "./ui/linkConfirm.js";
import { buildRecordView } from "./ui/recordView.js";
import { cardLabel, levelName, localTitle, rejectedDayMessage } from "./ui/labels.js";
import {
  createAdminGate, createSandboxController, guardStore, openSandboxTools,
} from "./ui/sandbox.js";
import {
  renderBriefing, renderError, renderFinish, renderLoading, screenVariant, showShareFeedback,
} from "./ui/screens.js";
import { openSettings } from "./ui/settingsDrawer.js";
import {
  createShareCardBlob, formatShareText, hasTiles, shareCardFile, shareFileName, shareResultText,
} from "./ui/shareCard.js";
import { openStats } from "./ui/statsDrawer.js";
import { initTheme } from "./ui/theme.js";
import { hideToast, showToast } from "./ui/toast.js";
import { compareResultText, toolBadges } from "./ui/toolLabels.js";
import { createToolbar } from "./ui/toolbar.js";
import { clearWarningOnMove, updateWarningOnLock, warningFromLockEvent, warningText } from "./ui/warningState.js";
import {
  createDiagnosticSnapshot, difficultyLogDetail, errorSummary, formatCrashReport, formatLogLine, logger,
} from "./utils/logger.js";
import { pickDayBest } from "./utils/dayBest.js";
import { APP_VERSION } from "./version.js";
import { createUpdater } from "./pwa/updater.js";

const FINISH_DELAY_MS = 900;
const $ = (id) => document.getElementById(id);
const els = {
  app: $("app"), main: $("main"), brandTitle: $("brand-title"), brandSub: $("brand-sub"),
  hud: $("hud"), timer: $("timer"), shield: $("shield"), howto: $("howto"),
  archiveBtn: $("archive-btn"), statsBtn: $("stats-btn"), settingsBtn: $("settings-btn"),
  leaderboardBtn: $("leaderboard-btn"),
  practiceStrip: $("practice-strip"), practiceLabel: $("practice-label"), backToday: $("back-today-btn"),
  sandboxBar: $("sandbox-bar"), sandboxTools: $("sandbox-tools-btn"), sandboxExit: $("sandbox-exit-btn"),
};
const baseUrl = new URL("./", document.baseURI);

// Language first: Türkçe starts loading its texts and card names now, next to the manifest and the day's file
// (loadDay waits for both, so a Turkish page never shows English first). English loads nothing extra.
// A "?lang=en|tr" link (the /tr/ share bridge, the legal pages) picks the language and is saved like a Settings
// choice; only "lang" leaves the address (an OAuth ?code= / #access_token=… stays for takeAuthCallback below).
const languageLink = takeLanguageParam(window.location.href);
if (languageLink) window.history.replaceState(window.history.state, "", languageLink.cleanUrl);
const language = i18n.init({
  urlLanguage: languageLink?.lang ?? null,
  loadItems: () => loadTurkishItems({ baseUrl }),
  onWarn: (event, detail) => logger.warn(event, detail),
});
logger.info("language", { lang: language.lang, source: language.source });

const store = createLocalStore(undefined, { onError: (info) => logger.warn("storage-error", info) });
// Launch epoch: saves numbered under another Day #1 (the pre-launch test days) are removed once, before any read.
const epochReset = store.adoptEpoch();
if (epochReset.reset) logger.info("epoch-reset", { epoch: EPOCH_UTC, removed: epochReset.removed });
store.getOrCreateSyncKey();                                 // anonymous recovery code (Settings, Phase 4C)

// Phase 4C-1: the optional cloud (Supabase). Off without a configuration (src/cloud/config.js): then nothing is
// loaded and no request is made. A return from Google (?code=… / #access_token=… / ?error=…) or from a password
// recovery email (#access_token=…&type=recovery / ?token_hash=…&type=recovery) is taken off the URL before anything
// reads it, so no token stays in the address bar or the history (?day= is kept; ?lang= was taken off above). That is
// also before any question about the link: a player who says no has a clean address already.
const cloudConfig = pageCloudConfig(window);
const authReturn = takeAuthCallback(window.location.href);
if (authReturn) window.history.replaceState(window.history.state, "", authReturn.cleanUrl);
logger.info("cloud", { enabled: cloudConfig.enabled, reason: cloudConfig.reason ?? null, authReturn: authReturn?.callback.kind ?? null });
const sandbox = createSandboxController();
// The only way into the Sandbox: 5 quick taps on the version line, then the admin code (never logged) — or, while a
// signed-in account the server lists as admin is active (rpc is_admin, cached per user id), no code at all.
const adminGate = createAdminGate({
  sandbox, isCloudAdmin: () => cloud?.isAdmin() === true, log: (level, event) => logger.log(level, event),
});
// Game saves go through the sandbox guard: while Sandbox is on, nothing is loaded from or written to storage.
const gameStore = guardStore(store, () => sandbox.isActive());

const app = {
  today: 0, dayNumber: 0, mode: "daily", sandbox: false,
  manifest: null, puzzle: null, day: null, classicPuzzle: null, state: null, badge: null, selected: null,
  record: null,                                             // a result without its save here (recordView.js), or null
  shownGames: "",                                           // the day's results the current screen was drawn with
  toolPick: null,                                           // v2: { type, first } while a tool waits for its card(s)
  timerId: 0, finishTimer: 0, loadToken: 0,
  stopCountdown: null, shareBlob: null, crashed: false, backfilled: false,
  sandboxGames: new Map(),                                  // Sandbox only: this session's finished levels (memory)
};

// ---------------------------------------------------------------- crash recovery
function snapshot() {
  return createDiagnosticSnapshot({
    appVersion: APP_VERSION, dayNumber: app.dayNumber || null, mode: variant(),
    categoryId: app.puzzle?.categoryId ?? null, difficulty: app.puzzle ?? undefined,
    viewport: `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio || 1}x`,
    theme: `${theme.getResolved()} (${theme.getPreference()})`,
    userAgent: navigator.userAgent, entries: logger.entries(),
  });
}

function crash(error) {
  if (app.crashed) return;
  app.crashed = true;
  stopTimer();
  clearTimeout(app.finishTimer);
  app.stopCountdown?.();
  logger.error("crash", { error: errorSummary(error) });
  console.error(error);
  closeAllDialogs();
  renderCrashScreen({
    error,
    onReload: () => window.location.reload(),
    onCopy: async () => {
      const ok = await copyText(formatCrashReport({ error, snapshot: snapshot() }));
      showToast(ok ? t("toast.crashCopied") : t("toast.copyFailed"), { type: ok ? "success" : "warning-red" });
    },
  });
}

/** Wrap a handler: an unexpected exception shows the crash card instead of leaving a broken page. */
function guard(fn) {
  return (...args) => {
    try {
      const result = fn(...args);
      if (result && typeof result.catch === "function") result.catch(crash);
      return result;
    } catch (error) {
      crash(error);
      return undefined;
    }
  };
}

const isOwnScript = (fileName) => {
  try {
    const url = new URL(fileName);
    return url.origin === window.location.origin && url.pathname.split("/").includes("src");
  } catch {
    return false;
  }
};

window.addEventListener("error", (event) => {
  logger.error("window-error", {
    message: event.message, source: String(event.filename || "").split("/").pop(), line: event.lineno, col: event.colno,
  });
  if (isOwnScript(event.filename)) crash(event.error ?? new Error(event.message));
});
window.addEventListener("unhandledrejection", (event) => {
  logger.error("unhandled-rejection", { message: errorSummary(event.reason) });
});

// ---------------------------------------------------------------- theme, drawers, board
const theme = initTheme({ store, onChange: (change) => {
  logger.info("theme-change", change);
  cloud?.pushPreferences();
} });
const howto = wireDialog(els.howto);

// ---------------------------------------------------------------- app updates (v2.7.0)
// The updater only offers a release that waits behind an older Service Worker; the banner stays away from the board.
const updater = createUpdater({ log: (level, event, detail) => logger[level]?.(event, detail) });
const updateBanner = createUpdateBanner({ updater, settingsButton: els.settingsBtn, before: $("site-footer"),
                                         log: (event, detail) => logger.info(event, detail) });
const DRAWER_TITLES = { archive: "archive.title", stats: "stats.title", settings: "settings.title",
                        feedback: "feedback.title", tools: "tools.title", leaderboard: "lb.title",
                        password: "account.recovery.title", link: "account.link.title" };
const drawers = {
  archive: createDrawer({ id: "archive-drawer", title: t(DRAWER_TITLES.archive), className: "drawer--archive" }),
  stats: createDrawer({ id: "stats-drawer", title: t(DRAWER_TITLES.stats), className: "drawer--stats" }),
  settings: createDrawer({ id: "settings-drawer", title: t(DRAWER_TITLES.settings), className: "drawer--settings" }),
  feedback: createDrawer({ id: "feedback-drawer", title: t(DRAWER_TITLES.feedback), className: "drawer--feedback" }),
  tools: createDrawer({ id: "sandbox-tools", title: t(DRAWER_TITLES.tools), className: "drawer--tools" }),
  leaderboard: createDrawer({ id: "leaderboard-drawer", title: t(DRAWER_TITLES.leaderboard),
                              className: "drawer--leaderboard" }),
  password: createDrawer({ id: "password-drawer", title: t(DRAWER_TITLES.password), className: "drawer--password" }),
  link: createDrawer({ id: "link-drawer", title: t(DRAWER_TITLES.link), className: "drawer--link",
                       onClose: guard(declineLink) }),
};

// ---------------------------------------------------------------- cloud (Phase 4C-1)
let cloud = null;                                          // the sync controller once loaded
let settingsView = null;                                   // the open Settings drawer (account block refresh)
let passwordView = null;                                   // the open Set New Password drawer (recovery link)
let leaderboardKind = "daily";
const cloudLog = (level, event, detail) => logger.log(level, event, detail);
const cloudReady = cloudConfig.enabled
  ? import("./cloud/index.js")
    .then(({ startCloud }) => startCloud({
      config: cloudConfig, store, callback: authReturn?.callback ?? null, log: cloudLog,
      redirectUrl: () => baseUrl.href,
      preferences: () => ({ locale: i18n.getLanguage(), theme: theme.getPreference() }),
      onChange: () => onCloudChange(),
      onHistoryChange: guard(refreshProgress),
    }))
    .then(({ cloud: started, callbackResult }) => {
      cloud = started;
      onCloudChange();
      guard(afterAuthReturn)(callbackResult);
      return cloud;
    })
    .catch((error) => {
      logger.warn("cloud-start-failed", { message: error?.message });
      guard(revokeAdminSandbox)();
      return null;
    })
  : Promise.resolve(null);
// No cloud on this page: a Sandbox an admin account opened earlier in this tab does not survive (before the first load).
if (!cloudConfig.enabled) adminGate.revokeAdmin();

/** Account or sync state changed: refresh Settings; a Sandbox opened by an admin account closes with its access. */
function onCloudChange() {
  if (drawers.settings.isOpen()) settingsView?.refreshAccount(cloud);
  // the new password was saved, or the recovery session ended (sign-out, another account): nothing left to set
  if (drawers.password.isOpen() && !cloud?.recoveryPending()) drawers.password.close();
  if (cloud) guard(revokeAdminSandbox)();
}

/** The admin account is gone (sign-out, another account, the server said no): close the Sandbox it opened. */
function revokeAdminSandbox() {
  if (adminGate.revokeAdmin()) afterSandboxOff();
}

/**
 * The outcome of a return from Google or from a password recovery email: a toast, the move to the Google account that
 * already has scores, the Set New Password drawer, or the question before a link signs in to another account.
 */
async function afterAuthReturn({ outcome }) {
  if (outcome === "signed-in") showToast(t("account.signedInToast"), { type: "success" });
  else if (outcome === "linked") showToast(t("account.linkedToast"), { type: "success" });
  else if (outcome === "error") showToast(t("account.authFailed"), { type: "warning-red", ms: 4000 });
  else if (outcome === "recovery") await showNewPassword();
  else if (outcome === "confirm-link") showLinkConfirm();
  else if (outcome === "link-expired") showToast(t("account.recovery.expired"), { type: "warning-red", ms: 6000 });
  else if (outcome === "link-failed") showToast(t("account.recovery.failed"), { type: "warning-red", ms: 6000 });
  else if (outcome === "identity-taken") {
    showToast(t("account.switching"), { type: "warning-yellow", ms: 4000 });
    try {
      window.location.assign(await cloud.useExistingAccount());
    } catch (error) {
      logger.warn("cloud-switch-failed", { kind: error?.kind ?? "server" });
      showToast(t("account.redirectFailed"), { type: "warning-red" });
    }
  }
}

/** A finished real Daily v2 hand goes into the upload queue (works offline; v1 and classic games are skipped). */
function submitToCloud(dayNumber, level) {
  if (!cloudConfig.enabled) return;
  const entry = store.getDeviceEntry(dayNumber, level);
  if (!entry) return;
  if (cloud) cloud.submit(entry);
  else cloudReady.then((ready) => ready?.submit(entry));
}

const board = createBoard({
  onTap: guard(handleTap),
  onReorder: guard(handleReorder),
  onLock: guard(handleLock),
  onDragStart: () => { app.selected = null; },
});

// Phase 4B-5: the tactical tool bar sits under the board (v2 hands only; hidden otherwise).
const toolbar = createToolbar({ onPick: guard(handleToolPick), onCancel: guard(cancelToolPick) });
board.el.append(toolbar.el);

const variant = () => screenVariant(app.mode, app.sandbox);
/** Engine mode of a new game: Sandbox games are never leaderboard-eligible. */
const engineMode = () => (app.sandbox ? "archive" : app.mode);

// ---------------------------------------------------------------- loading
let manifestPromise = null;
function getManifest() {
  manifestPromise ??= loadManifest({ baseUrl }).then((manifest) => {
    app.manifest = manifest;
    return manifest;
  }).catch((error) => {
    manifestPromise = null;
    throw error;
  });
  return manifestPromise;
}

/** Keep ?day=N in the address for a Practice day (reload resumes it); never in Sandbox. */
function syncUrl() {
  const url = new URL(window.location.href);
  if (app.mode === "archive") url.searchParams.set("day", String(app.dayNumber));
  else url.searchParams.delete("day");
  if (url.href !== window.location.href) window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

/** First load: today, or a Practice day from ?day= (the future-day guard refuses anything else). */
function boot() {
  app.today = getDayNumber(new Date());
  const params = new URLSearchParams(window.location.search);
  const resolved = resolveAllowedDay(params.get("day"), app.today);
  if (resolved.rejected) {
    params.delete("day");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
    logger.warn("day-rejected", { reason: resolved.reason });
    language.ready.then(guard(() => showToast(rejectedDayMessage(resolved.reason), { ms: 3500, type: "warning-yellow" })));
  }
  return loadDay(resolved.dayNumber, resolved.mode);
}

/**
 * Load and show one day. mode: "daily" (today) or "archive" (Practice). Callers outside Sandbox pass only
 * days accepted by resolveAllowedDay(); Sandbox may open any day, always in memory only.
 */
async function loadDay(dayNumber, mode) {
  stopTimer();
  clearTimeout(app.finishTimer);
  app.today = getDayNumber(new Date());
  app.sandbox = sandbox.isActive();
  Object.assign(app, { dayNumber, mode, puzzle: null, day: null, classicPuzzle: null, state: null, record: null,
                       badge: null, selected: null, shareBlob: null, loadError: null });
  app.sandboxGames = new Map();
  if (!app.sandbox) {
    gameStore.pruneGames(app.today - ARCHIVE_WINDOW_DAYS);
    syncUrl();
  }
  renderChrome();
  show("loading", renderLoading());
  const token = ++app.loadToken;
  let loaded;
  try {
    // the language's files (Türkçe only) load in parallel and never fail this (they fall back to English)
    [loaded] = await Promise.all([
      getManifest().then((manifest) => loadPuzzle({ dayNumber, baseUrl, manifest })),
      language.ready,
    ]);
  } catch (error) {
    if (token !== app.loadToken) return;
    logger.error("puzzle-load-failed", { day: dayNumber, mode: variant(), message: error?.message });
    app.loadError = { dayNumber, mode, detail: error?.message };
    showError();
    return;
  }
  if (token !== app.loadToken) return;
  app.day = loaded.day;
  app.classicPuzzle = loaded.puzzle;
  const games = dayGames();
  const resumed = openDefaultGame(games);
  logger.info("puzzle-load", {
    day: dayNumber, mode: variant(), categoryId: app.puzzle.categoryId,
    ...difficultyLogDetail({ ...app.puzzle, sigmaCat: app.day.sigmaCat }), resumed,
    played: DIFFICULTY_LEVELS.filter((level) => games.games[level].status === "finished").length,
  });
  route();
  if (!app.sandbox) backfillHistory();
}

/**
 * Which game of the day to show: one in progress (resumed with its locked level, multiplier and brake); else the
 * day's best once all three levels are done; else an old classic result; else the briefing (returns false).
 */
function openDefaultGame(games) {
  const allDone = DIFFICULTY_LEVELS.every((level) => games.games[level].status === "finished");
  const slot = games.playing
    ?? (allDone ? games.best?.difficulty ?? null : null)
    ?? (games.games[CLASSIC_SLOT].status === "finished" && games.finishedCount === 1 ? CLASSIC_SLOT : null);
  if (slot && openSlot(slot, games)) return true;
  const picked = app.puzzle?.difficulty;                        // keep the level picked on an open briefing
  Object.assign(app, { state: null, record: null, badge: null, selected: null });
  app.puzzle = app.day.puzzleFor(picked && isLevelOpen(picked, games) ? picked : defaultLevel(games));
  return false;
}

/** The error screen of a failed load (again after a language switch). */
function showError() {
  const { dayNumber, mode, detail } = app.loadError;
  show("error", renderError({ onRetry: guard(() => loadDay(dayNumber, mode)), detail }));
}

const EMPTY_GAME = Object.freeze({ status: "unplayed" });

/**
 * The games of the shown day: { playing, best, games: { easy, medium, hard, classic }, finishedCount }.
 * Real days read the saves (store.getDaySummary); the Sandbox reads only this session's games in memory.
 */
function dayGames() {
  const stored = app.sandbox ? null : gameStore.getDaySummary({ dayNumber: app.dayNumber, mode: app.mode });
  if (stored) return stored;
  const games = { easy: EMPTY_GAME, medium: EMPTY_GAME, hard: EMPTY_GAME, [CLASSIC_SLOT]: EMPTY_GAME };
  for (const [level, state] of app.sandboxGames) {
    games[level] = { status: "finished", difficulty: level, ...summarizeFinishedState(state), finishedAtMs: state.finishedAtMs };
  }
  const finished = DIFFICULTY_LEVELS.map((level) => games[level]).filter((g) => g.status === "finished");
  return { status: finished.length ? "finished" : "unplayed", playing: null, best: pickDayBest(finished), games,
           finishedCount: finished.length };
}

/**
 * A level can still be played today: none of its games is finished or in progress. (In the Sandbox the
 * games of the session count; Sandbox Tools → Replay still repeats the current level.)
 */
function isLevelOpen(level, games = dayGames()) {
  return games.games[level]?.status === "unplayed";
}

/** The level picked on the briefing: the last one chosen when it is still open, else the first open one. */
function defaultLevel(games) {
  const preferred = store.getDifficulty();
  if (isLevelOpen(preferred, games)) return preferred;
  return DIFFICULTY_LEVELS.find((level) => isLevelOpen(level, games)) ?? preferred;
}

/**
 * Load the saved game of one slot (a level or the old classic game) into app.state. A level whose result is known
 * without its save (synced from another device) opens as app.record instead. Returns false when there is neither
 * (a broken save is removed by the store).
 */
function openSlot(slot, games = dayGames()) {
  if (app.sandbox) {
    const state = app.sandboxGames.get(slot);
    if (!state) return false;
    Object.assign(app, { puzzle: state.puzzle, state, record: null, badge: null, selected: null });
    return true;
  }
  if (games.games[slot]?.summaryOnly) return openRecord(slot);
  const locked = slot === CLASSIC_SLOT ? null : games.games[slot]?.locked ?? null;
  const puzzle = slot === CLASSIC_SLOT ? app.classicPuzzle : app.day.puzzleFor(slot, locked);
  const saved = gameStore.loadGame({ dayNumber: app.dayNumber, mode: app.mode, puzzle });
  if (!saved) return dayGames().games[slot]?.summaryOnly ? openRecord(slot) : false;
  Object.assign(app, { puzzle, state: saved.state, record: null, badge: saved.warningBadge, selected: null });
  recordResult();
  return true;
}

/** Show the recorded result of a daily level whose card order is not on this device. */
function openRecord(level) {
  const entry = store.getHistoryEntry(app.dayNumber, level);
  if (!entry) return false;
  const puzzle = app.day.puzzleFor(level);
  Object.assign(app, { puzzle, state: null, record: buildRecordView(entry, puzzle), badge: null, selected: null });
  return true;
}

/** What a screen shows of the day's levels: status and recorded score of each (to redraw only on a change). */
const gamesSignature = (games) => DIFFICULTY_LEVELS.map((level) => {
  const { status, finalScore = null, summaryOnly = false } = games.games[level];
  return `${status}:${finalScore}:${summaryOnly}`;
}).join("|");

/**
 * The results this player sees changed (v2.8.0): the account's results arrived from the cloud, or the account signed
 * out / changed. Open drawers and today's briefing or result follow at once, keeping the scroll position. A hand in
 * progress goes on, unless its level turns out to be finished on another device already (it could not count).
 */
function refreshProgress() {
  if (drawers.stats.isOpen()) showStats();
  if (drawers.archive.isOpen()) showArchive();
  if (!app.day || app.sandbox || sandbox.isActive() || app.mode !== "daily") return;
  const view = els.app.dataset.view;
  const games = dayGames();
  const level = app.puzzle?.difficulty;
  if (view === "board") {
    if (app.state?.status !== "playing" || games.games[level]?.status !== "finished") return;
    stopTimer();
    board.release();
    logger.info("level-played-elsewhere", { day: app.dayNumber, level });
    openSlot(level, games);
    route();
    showToast(t("toast.playedElsewhere", { level: levelName(level) }), { type: "warning-yellow", ms: 4500 });
    return;
  }
  if ((view !== "briefing" && view !== "finished") || gamesSignature(games) === app.shownGames) return;
  const scrollY = window.scrollY;
  const focusId = els.main.contains(document.activeElement) ? document.activeElement.id : "";
  const keep = view === "finished" && games.games[level]?.status === "finished";
  if (!keep || !openSlot(level, games)) openDefaultGame(games);
  logger.info("progress-refresh", { day: app.dayNumber, played: games.finishedCount });
  route();
  window.scrollTo(0, scrollY);
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

/** Briefing picker: switch the level before Play (never after — the level is locked with the game). */
function selectDifficulty(level) {
  if (app.state || app.record || !app.day || !isLevelOpen(level)) return;
  app.puzzle = app.day.puzzleFor(level);
  gameStore.setDifficulty(level);                               // remembered for next time (not in Sandbox)
  logger.info("difficulty-select", { day: app.dayNumber, mode: variant(), ...difficultyLogDetail(app.puzzle) });
}

/** Finish screen: start another level of the same day straight away (one tap; it starts its own timer). */
function playLevel(level) {
  if (!app.day || app.state?.status === "playing") return;
  if (!isLevelOpen(level)) {
    showToast(t("level.alreadyPlayed", { level: levelName(level) }), { type: "warning-yellow" });
    return;
  }
  stopTimer();
  clearTimeout(app.finishTimer);
  Object.assign(app, { state: null, record: null, badge: null, selected: null, shareBlob: null });
  app.puzzle = app.day.puzzleFor(level);
  gameStore.setDifficulty(level);
  logger.info("level-switch", { day: app.dayNumber, mode: variant(), ...difficultyLogDetail(app.puzzle) });
  play();
}

/** Briefing card / finish chip: show the result of a level already finished today. */
function viewLevel(level) {
  if (app.state?.status === "playing") return;
  clearTimeout(app.finishTimer);
  if (!openSlot(level)) {
    showToast(t("toast.resultGone"), { type: "warning-yellow" });
    return;
  }
  logger.info("level-view", { day: app.dayNumber, mode: variant(), ...difficultyLogDetail(app.puzzle) });
  route();
}

/** Open a day from the Archive. Outside Sandbox the future-day guard applies as always. */
function openDay(day) {
  const today = getDayNumber(new Date());
  if (sandbox.isActive()) {
    logger.info("sandbox-open-day", { day });
    return loadDay(day, day === today ? "daily" : "archive");
  }
  const resolved = resolveAllowedDay(day, today);
  if (resolved.rejected) {
    showToast(rejectedDayMessage(resolved.reason), { ms: 3500, type: "warning-yellow" });
    return undefined;
  }
  logger.info(resolved.mode === "archive" ? "practice-open" : "daily-open", { day: resolved.dayNumber });
  return loadDay(resolved.dayNumber, resolved.mode);
}

function goToday() {
  logger.info("back-to-today", { from: app.dayNumber });
  return loadDay(getDayNumber(new Date()), "daily");
}

/** Saves from before this version have no Stats entry yet: rebuild those once (same-origin data only). */
async function backfillHistory() {
  if (app.backfilled) return;
  app.backfilled = true;
  const days = store.listUnrecordedDailyDays();
  for (const day of days) {
    try {
      const loaded = await loadPuzzle({ dayNumber: day, baseUrl, manifest: await getManifest() });
      if (sandbox.isActive()) return;
      for (const level of [...DIFFICULTY_LEVELS, null]) {
        const locked = store.peekGame({ dayNumber: day, mode: "daily", level });
        if (!locked) continue;
        const puzzle = locked.difficulty ? loaded.day.puzzleFor(locked.difficulty, locked) : loaded.puzzle;
        const saved = store.loadGame({ dayNumber: day, mode: "daily", puzzle });
        if (saved?.state.status === "finished") store.recordDailyResult(resultEntry(day, puzzle, saved.state));
      }
    } catch (error) {
      logger.warn("history-backfill-failed", { day, message: error?.message });
    }
  }
  if (days.length) logger.info("history-backfill", { days: days.length });
}

/**
 * History entry of a finished game: base score plus its level, maximum multiplier and brake threshold (the
 * store recomputes accuracy, effective multiplier and final score from them).
 */
const resultEntry = (dayNumber, puzzle, state) => ({
  dayNumber, categoryId: puzzle.categoryId, title: puzzle.title, score: state.result.score.total,
  shieldIntact: state.shieldIntact, correctCount: state.result.correctCount, elapsedMs: state.result.elapsedMs,
  finishedAtMs: state.finishedAtMs,
  ...(puzzle.difficulty ? { difficulty: puzzle.difficulty, multiplier: puzzle.multiplier,
                            difficultyStars: puzzle.difficultyStars,
                            ...(state.result.bonusThreshold === null ? {} : { bonusThreshold: state.result.bonusThreshold }) }
    : {}),
  ...(state.result.scoringVersion === 2 ? v2RecordFields(summarizeFinishedState(state)) : {}),
});

/** Phase 4B-5: the v2 record fields of a finished game for its history entry. */
function v2RecordFields(summary) {
  const { scoringVersion, errors, shieldsBroken, kBeforeFirstError, errorLog, toolsUsed, toolTaxPct, effBeforeTax,
          secondShieldRuleApplied, approxShown, rangeShown, snapshotAtError2, mV1, shadowScoreV1 } = summary;
  return { scoringVersion, errors, shieldsBroken, kBeforeFirstError, errorLog, toolsUsed, toolTaxPct, effBeforeTax,
           secondShieldRuleApplied, approxShown, rangeShown, snapshotAtError2, mV1, shadowScoreV1 };
}

/** A finished real Daily game goes into the Stats history (never Practice, never Sandbox). */
function recordResult() {
  if (app.sandbox || app.mode !== "daily" || app.state?.status !== "finished") return;
  const entry = resultEntry(app.dayNumber, app.puzzle, app.state);
  gameStore.recordDailyResult(entry);
  if (cleanHistoryEntry(entry)) submitToCloud(app.dayNumber, app.puzzle.difficulty ?? null);
}

// ---------------------------------------------------------------- screens
function show(view, node) {
  app.stopCountdown?.();
  app.stopCountdown = null;
  els.app.dataset.view = view;
  els.main.replaceChildren(node);
  // a hand on the board: the update banner is held (shown again on the finish screen) and no reload may happen
  updater.setInRound(view === "board");
  updateBanner.relayout();                                     // a new screen: float or dock the banner again
}

function route() {
  if (app.state?.status !== "playing") app.toolPick = null;
  renderChrome();
  const screen = variant();
  const games = app.day ? dayGames() : null;
  app.shownGames = games ? gamesSignature(games) : "";
  if (!app.state && !app.record) {
    show("briefing", renderBriefing({
      puzzle: app.puzzle, mode: app.mode, dayNumber: app.dayNumber, variant: screen, onPlay: guard(play),
      difficulty: app.day
        ? { preview: app.day.preview, selected: app.puzzle.difficulty ?? store.getDifficulty(), onSelect: guard(selectDifficulty),
            games: games.games, onView: guard(viewLevel) }
        : null,
    }));
  } else if (app.record || app.state.status === "finished") {
    const view = finishedView();
    const mine = app.record ? null : games?.games[app.puzzle.difficulty];
    const modes = games ? { preview: app.day.preview, games: games.games, onPlay: guard(playLevel),
                            onView: guard(viewLevel), best: games.best, finishedCount: games.finishedCount } : null;
    show("finished", renderFinish({ view, variant: screen, onShareResult: guard(shareResult), onShareCard: guard(shareResultCard), modes,
                                     officialScore: mine?.officialDiffers ? mine.finalScore : null }));
    // Prepare the share image now, so the share sheet opens straight from the tap (iOS needs that).
    app.shareBlob = !hasTiles(view) ? null : createShareCardBlob(view, { dayBest: dayBestFor(games) }).catch((error) => {
      logger.warn("share-card-failed", { message: error?.message });
      return null;
    });
    const timeNode = document.getElementById("countdown-time");
    if (timeNode) app.stopCountdown = mountCountdown(timeNode, { onRollover: guard(handleMidnight) });
  } else {
    show("board", board.el);
    renderBoard();
    startTimer();
  }
}

/** The finished game on screen: the played hand, or the recorded result of a level played on another device. */
const finishedView = () => app.record ?? getPublicView(app.state);

function renderBoard() {
  const view = getPublicView(app.state);
  const v2 = isV2Puzzle(app.state.puzzle);
  board.render({ state: app.state, view, selected: app.selected, badge: app.badge,
                 toolBadges: v2 ? toolBadges(app.state.toolsUsed, app.state.puzzle) : null, pick: app.toolPick });
  toolbar.render({ tools: v2 ? view.tools : null, pick: app.toolPick, playing: app.state.status === "playing" });
  renderHud();
}

/** Top bar text, Practice strip and Sandbox bar. */
function renderChrome() {
  els.brandTitle.textContent = app.dayNumber ? t("app.dayTitle", { day: app.dayNumber }) : t("app.name");
  const title = app.puzzle ? localTitle(app.puzzle.categoryId, app.puzzle.title) : null;
  els.brandSub.textContent = title ?? t("app.loading");
  document.title = title ? `${t("app.dayTitle", { day: app.dayNumber })} — ${title}` : t("app.documentTitle");
  const practice = !app.sandbox && app.mode === "archive";
  els.practiceStrip.hidden = !practice;
  els.practiceLabel.textContent = practice ? t("practice.strip", { day: app.dayNumber }) : "";
  els.sandboxBar.hidden = !app.sandbox;
  els.app.classList.toggle("is-practice", practice);
  els.app.classList.toggle("is-sandbox", app.sandbox);
  renderHud();
}

function renderHud() {
  const state = app.state;
  els.hud.hidden = !state;
  if (!state) return;
  if (isV2Puzzle(state.puzzle)) {                            // Phase 4B-5: one icon per shield of the level
    const max = state.puzzle.shieldsMax;
    const left = Math.max(0, max - state.errors);
    els.shield.className = `hud__shield hud__shields${left === 0 ? " hud__shield--broken" : ""}`;
    els.shield.innerHTML = Array.from({ length: max }, (_, i) => (i < left
      ? `<span class="hud__shield-icon is-intact">${ICONS.shield}</span>`
      : `<span class="hud__shield-icon is-broken">${ICONS.shieldBroken}</span>`)).join("");
    els.shield.setAttribute("aria-label", t("hud.shields", { left, max }));
  } else {
    const intact = state.shieldIntact;
    els.shield.className = `hud__shield hud__shield--${intact ? "intact" : "broken"}`;
    els.shield.innerHTML = intact ? ICONS.shield : ICONS.shieldBroken;
    els.shield.setAttribute("aria-label", t(intact ? "hud.shieldIntact" : "hud.shieldBroken"));
  }
  if (state.status === "finished") els.timer.textContent = formatDuration(state.result.elapsedMs);
  else tick();
}

// ---------------------------------------------------------------- timer (real clock: now − startedAtMs)
function tick() {
  if (app.state?.status === "playing") {
    els.timer.textContent = formatDuration(Math.max(0, Date.now() - app.state.startedAtMs));
  }
}

function startTimer() {
  stopTimer();
  tick();
  app.timerId = window.setInterval(tick, 100);
}

function stopTimer() {
  window.clearInterval(app.timerId);
  app.timerId = 0;
}

// ---------------------------------------------------------------- actions
function save() {
  if (app.state) {
    gameStore.saveGame({ dayNumber: app.dayNumber, mode: app.mode, state: app.state, warningBadge: app.badge });
  }
}

/** The day's best game for the share card and text, once two or more levels are finished; else null. */
function dayBestFor(games = app.day ? dayGames() : null) {
  return games && games.finishedCount >= 2 ? games.best : null;
}

function play() {
  if (app.state || app.record || !app.puzzle) return;
  const level = app.puzzle.difficulty;
  if (level && !isLevelOpen(level)) {                          // each level once a day (never twice by a stale tap)
    showToast(t("level.alreadyPlayed", { level: levelName(level) }), { type: "warning-yellow" });
    route();
    return;
  }
  app.state = createGameState(app.puzzle, { startedAtMs: Date.now(), mode: engineMode() });
  app.badge = null;
  app.selected = null;
  logger.info("game-start", { day: app.dayNumber, mode: variant(), ...difficultyLogDetail(app.puzzle) });
  save();
  route();
}

/** Sandbox only: start the current puzzle again from scratch, straight onto the board. */
function replay() {
  if (!sandbox.isActive() || !app.puzzle) return;
  stopTimer();
  clearTimeout(app.finishTimer);
  app.state = createGameState(app.puzzle, { startedAtMs: Date.now(), mode: "archive" });
  app.badge = null;
  app.selected = null;
  logger.info("sandbox-replay", { day: app.dayNumber, ...difficultyLogDetail(app.puzzle) });
  route();
}

function commitMove(next, type, from, to) {
  app.selected = null;
  if (next !== app.state) {
    app.state = next;
    app.badge = clearWarningOnMove(app.badge, next);
    logger.info("card-move", { type, from, to });
    save();
  }
  renderBoard();
}

function handleTap(slotIndex) {
  const state = app.state;
  if (state?.status !== "playing") return;
  if (app.toolPick) {
    handleToolTarget(slotIndex);
    return;
  }
  if (state.slots[slotIndex].lockState !== "unlocked") {
    app.selected = null;
    renderBoard();
  } else if (app.selected === null) {
    app.selected = slotIndex;
    renderBoard();
  } else if (app.selected === slotIndex) {
    app.selected = null;
    renderBoard();
  } else {
    commitMove(swapSlots(state, app.selected, slotIndex), "swap", app.selected, slotIndex);
  }
}

function handleReorder(fromIndex, toIndex) {
  if (app.state?.status !== "playing") return;
  commitMove(reorderUnlocked(app.state, fromIndex, toIndex), "drag", fromIndex, toIndex);
}

function handleLock(slotIndex) {
  if (app.state?.status !== "playing") return;
  const { state, event } = lockSlot(app.state, slotIndex, Date.now());
  if (event.type === "noop") return;
  app.state = state;
  app.toolPick = null;
  app.badge = updateWarningOnLock(app.badge, event, state);
  if (app.selected === slotIndex || event.autoLockedSlot?.slotIndex === app.selected || event.finished) {
    app.selected = null;
  }
  logger.info("lock", { slot: slotIndex, result: event.type, autoLock: Boolean(event.autoLockedSlot) });
  save();
  renderBoard();
  if (event.type === "shield-broken") {
    board.shake(slotIndex);
    // 4B-5c: the last shield turns blind mode on (the board shows the blind-mode strip from now on)
    const left = !isV2Puzzle(state.puzzle) ? ""
      : event.blindMode ? ` · ${t("toast.blindMode")}` : ` · ${tn("toast.shieldsLeft", event.shieldsLeft)}`;
    showToast(t("toast.shieldBroken", { warning: warningText(app.badge) }) + left,
      { type: app.badge?.severity === "yellow" ? "warning-yellow" : "warning-red", ms: event.blindMode ? 3200 : 2200 });
    if (event.blindMode) logger.info("blind-mode", { day: app.dayNumber, mode: variant(), errors: event.errors });
  } else if (event.type === "out-of-shields") {               // v2: no shield left, the hand ends (partial)
    board.shake(slotIndex);
    showToast(t("toast.outOfShields", { warning: warningText(warningFromLockEvent({ ...event, type: "shield-broken" })) }),
      { type: "warning-red" });
  }
  if (event.finished) {
    logger.info("game-finish", {
      day: app.dayNumber, mode: variant(), score: state.result.score.total, finalScore: state.result.finalScore,
      ...difficultyLogDetail(app.puzzle), effectiveMultiplier: state.result.effectiveMultiplier,
      accuracy: state.result.accuracy === null ? null : Math.round(state.result.accuracy * 1000) / 1000,
      elapsedMs: state.result.elapsedMs, correctCount: state.result.correctCount, shieldIntact: state.shieldIntact,
      ...(isV2Puzzle(state.puzzle) ? {
        scoringVersion: 2, errors: state.result.errors, won: state.result.won, toolTaxPct: state.result.toolTaxPct,
        blindMode: Boolean(state.blindMode), blindWrong: event.blindWrong ?? null,
        secondShieldRuleApplied: state.result.secondShieldRuleApplied, shadowScoreV1: state.result.shadowScoreV1,
      } : {}),
    });
    if (app.sandbox && app.puzzle.difficulty) app.sandboxGames.set(app.puzzle.difficulty, state);
    recordResult();
    stopTimer();
    clearTimeout(app.finishTimer);
    app.finishTimer = window.setTimeout(guard(showFinishedHand), FINISH_DELAY_MS);
  }
}

/** The hand just ended: the result screen opens with no shield / tool toast left over it (4B-5c). */
function showFinishedHand() {
  hideToast();
  route();
}

// ---------------------------------------------------------------- tactical tools (Phase 4B-5, v2 hands)
const TOOL_REFUSALS = { "locked-target": "tools.refused.locked", "both-locked": "tools.refused.bothLocked",
                        "already-used": "tools.refused.used" };

/** Tap on a tool button: start picking its card(s); a second tap on the same tool cancels. */
function handleToolPick(type) {
  if (app.state?.status !== "playing" || !isV2Puzzle(app.state.puzzle)) return;
  app.toolPick = app.toolPick?.type === type ? null : { type, first: null };
  app.selected = null;
  renderBoard();
}

function cancelToolPick() {
  if (!app.toolPick) return;
  app.toolPick = null;
  renderBoard();
}

/** A card tap while a tool is picking: the value tool's card, or the 1st / 2nd card of a compare. */
function handleToolTarget(slotIndex) {
  const pick = app.toolPick;
  const slot = app.state.slots[slotIndex];
  const id = slot.cardId;
  let targets;
  if (pick.type === "compare") {
    if (!pick.first) {
      app.toolPick = { ...pick, first: id };
      renderBoard();
      return;
    }
    if (pick.first === id) {                                   // the same card again: pick the first one anew
      app.toolPick = { ...pick, first: null };
      renderBoard();
      return;
    }
    targets = [pick.first, id];
  } else {
    targets = [id];
  }
  const { state, event } = useGameTool(app.state, { type: pick.type, targets }, Date.now());
  if (event.type === "noop") {
    logger.info("tool-refused", { type: pick.type, reason: event.reason });
    if (event.reason === "locked-target" || event.reason === "both-locked") {
      if (pick.type === "compare") app.toolPick = { ...pick, first: null };
    } else {
      app.toolPick = null;
    }
    showToast(t(TOOL_REFUSALS[event.reason] ?? "tools.refused.used"), { type: "warning-yellow" });
    renderBoard();
    return;
  }
  app.state = state;
  app.toolPick = null;
  logger.info("tool-use", { type: event.entry.type, taxPct: event.entry.taxPct, usedAtSec: event.entry.usedAtSec });
  save();
  renderBoard();
  if (event.entry.type === "compare") {
    const { categoryId, cardsById } = state.puzzle;
    showToast(compareResultText(event.entry, (cardId) => cardLabel(categoryId, cardsById[cardId])), { type: "success", ms: 3200 });
  }
}

/**
 * Share Result: the share text (score line, grid, language-matched link) through the system share sheet, or
 * copied with an inline "Copied!" where Web Share is missing or fails. navigator.share runs before any await,
 * inside the tap's user activation.
 */
async function shareResult() {
  const text = formatShareText(finishedView(), undefined, { dayBest: dayBestFor() });
  const outcome = await shareResultText({ text });
  logger.info("result-share", { outcome });
  if (outcome === "failed") {
    showToast(t("toast.copyFailed"), { type: "warning-red" });
    return;
  }
  showShareFeedback({ label: document.getElementById("share-result-label"),
                      button: document.getElementById("share-result-btn"),
                      status: document.getElementById("share-status") }, outcome);
}

async function shareResultCard() {
  const view = finishedView();
  const dayBest = dayBestFor();
  const blob = await (app.shareBlob ?? createShareCardBlob(view, { dayBest }));
  if (!blob) {
    logger.warn("share", { outcome: "no-card" });
    showToast(t("toast.cardFailed"), { type: "warning-red" });
    return;
  }
  const fileName = shareFileName(view);
  try {
    const outcome = await shareCardFile({ blob, fileName, title: t("app.dayTitle", { day: view.dayNumber }),
                                          text: formatShareText(view, undefined, { dayBest }) });
    logger.info("share", { outcome });
    if (outcome === "downloaded") showToast(t("toast.cardSaved", { file: fileName }), { type: "success" });
  } catch (error) {
    logger.warn("share", { outcome: "failed", message: error?.message });
    showToast(t("toast.shareFailed"), { type: "warning-red" });
  }
}

function handleMidnight() {
  if (app.mode !== "daily") return;                         // Practice days do not roll over
  showToast(t("toast.newPuzzle"), { type: "success", ms: 3000 });
  logger.info("day-rollover");
  loadDay(getDayNumber(new Date()), "daily");
}

// ---------------------------------------------------------------- drawers
async function manifestOrNull() {
  try {
    return await getManifest();
  } catch (error) {
    logger.warn("manifest-unavailable", { message: error?.message });
    return null;
  }
}

async function showArchive() {
  logger.info("drawer-open", { name: "archive" });
  openArchive({
    drawer: drawers.archive, manifest: await manifestOrNull(), today: getDayNumber(new Date()),
    currentDay: app.dayNumber, currentMode: app.mode,
    getSummary: (query) => store.getGameSummary(query),
    onOpenDay: guard(openDay),
  });
}

function showStats() {
  logger.info("drawer-open", { name: "stats" });
  openStats({
    drawer: drawers.stats, history: store.getHistory(), today: getDayNumber(new Date()),
    onPlayToday: guard(() => {
      if (app.mode === "daily" && app.dayNumber === getDayNumber(new Date())) return undefined;
      return goToday();
    }),
  });
}

const log = (event, detail) => logger.info(event, detail);

async function showLeaderboard() {
  if (!cloudConfig.enabled) return;
  logger.info("drawer-open", { name: "leaderboard" });
  const ready = cloud ?? await cloudReady;
  if (!ready) {
    showToast(t("lb.error"), { type: "warning-red" });
    return;
  }
  openLeaderboard({
    drawer: drawers.leaderboard, cloud: ready, today: getDayNumber(new Date()), kind: leaderboardKind, log,
    nameHint: !ready.account().displayName,
    onKind: (kind) => { leaderboardKind = kind; },
  });
}

/** Settings → Sign in with Google: a guest links Google to the same account; signed out, a plain sign-in. */
async function startGoogle() {
  try {
    const url = await cloud?.googleUrl();
    logger.info("cloud-google-start", { ok: Boolean(url) });
    if (url) window.location.assign(url);
  } catch (error) {
    logger.warn("cloud-google-failed", { kind: error?.kind ?? "server", status: error?.status ?? 0 });
    showToast(t("account.redirectFailed"), { type: "warning-red" });
  }
}

async function signOutCloud() {
  await cloud?.signOut();
  showToast(t("account.signedOutToast"), { type: "success" });
}

/**
 * The Settings drawer. carry: the account block's state of the drawer this one replaces (a language switch keeps an
 * open email form, what was typed in it and its messages, now in the new language).
 */
function showSettings({ carry = null } = {}) {
  logger.info("drawer-open", { name: "settings" });
  settingsView = openSettings({
    drawer: drawers.settings, theme, store, copyText, toast: showToast, log,
    account: cloudConfig.enabled ? {
      cloud, onGoogle: startGoogle, onSignOut: signOutCloud,
      admin: { isSandboxActive: () => sandbox.isActive(), onOpen: guard(openAdminTools) },
      onRecovery: guard(showNewPassword),
    } : null,
    accountCarry: carry,
    updates: {
      updater,
      // no Service Worker here: a plain reload is offered only when saved progress survives it and no hand is on
      canReload: () => store.persistent && els.app.dataset.view !== "board",
      onReload: () => window.location.reload(),
    },
    onHowTo: () => howto.open(),
    onFeedback: guard(() => {
      logger.info("drawer-open", { name: "feedback" });
      openFeedback({ drawer: drawers.feedback, getSnapshot: snapshot, copyText, toast: showToast, log });
    }),
    onVersionTap: guard(() => {
      const action = adminGate.tap();
      if (action === "exited") afterSandboxOff();             // already on: 5 taps close it, no code needed
      else if (action === "admin") afterSandboxOn();          // a cloud admin: open at once, no code
      return action;
    }),
    onAdminUnlock: async (code) => {
      const result = await adminGate.unlock(code);
      if (result.ok) guard(afterSandboxOn)();
      return result;
    },
    onLanguage: async (next) => {
      const from = i18n.getLanguage();
      await i18n.setLanguage(next);                            // saves "sixup_lang"; refreshLanguage re-renders
      logger.info("language-change", { from, to: next });
      cloud?.pushPreferences();
    },
  });
  cloud?.refreshAdmin();                                       // a known answer is asked again only when due
}

/**
 * Set New Password: opened by a password recovery link (or Settings → Set your new password while it is due). Saving
 * or "Not now" closes it; a language switch draws it again with what was typed (carry).
 */
async function showNewPassword({ carry = null } = {}) {
  const ready = cloud ?? await cloudReady;
  if (!ready?.recoveryPending()) return;
  logger.info("drawer-open", { name: "password" });
  passwordView = openNewPassword({
    drawer: drawers.password, cloud: ready, toast: showToast, log, carry,
    onDone: () => drawers.password.close(),
    onDismiss: () => {
      ready.dismissRecovery();
      drawers.password.close();
    },
  });
}

/**
 * "Sign in with this link?" (v2.8.1): Sign In moves this device to the link's account (then Set New Password for a
 * reset link); closing the drawer in any other way keeps everything as it is (declineLink).
 */
function showLinkConfirm() {
  const link = cloud?.pendingLink();
  if (!link) return;
  logger.info("drawer-open", { name: "link" });
  openLinkConfirm({
    drawer: drawers.link, link,
    onAccept: async () => {
      const { outcome } = await cloud.acceptLink();
      if (outcome === "offline" && drawers.link.isOpen()) return false;
      drawers.link.close();
      if (outcome === "offline") declineLink();                // closed while it was trying: a "no" after all
      else if (outcome === "recovery") await showNewPassword();
      else if (outcome === "signed-in") showToast(t("account.email.signedInToast"), { type: "success" });
      return true;
    },
    onCancel: () => drawers.link.close(),
  });
}

/** The link question was closed without Sign In (after a sign-in there is no waiting link: nothing to do). */
function declineLink() {
  if (cloud?.declineLink()) showToast(t("account.link.declinedToast"), { type: "success", ms: 3500 });
}

/** Settings → Open Sandbox / Sandbox Tools of a cloud admin (the gate checks the account again). */
function openAdminTools() {
  if (sandbox.isActive()) {
    drawers.settings.close();
    return showSandboxTools();
  }
  if (adminGate.openAsAdmin().ok) afterSandboxOn();
}

// ---------------------------------------------------------------- Admin Sandbox
/** UI follow-up after the admin gate switched the Sandbox on (never without a verified code or admin account). */
function afterSandboxOn() {
  logger.warn("sandbox-on", { day: app.dayNumber });
  closeAllDialogs();
  showToast(t("toast.sandboxOn"), { type: "warning-yellow", ms: 3000 });
  loadDay(app.dayNumber || getDayNumber(new Date()), app.mode);  // same day, fresh, in memory only
}

function exitSandbox() {
  sandbox.deactivate();
  afterSandboxOff();
}

function afterSandboxOff() {
  logger.info("sandbox-off");
  closeAllDialogs();
  showToast(t("toast.sandboxOff"), { type: "success", ms: 3000 });
  loadDay(getDayNumber(new Date()), "daily");                    // the real daily game, from storage
}

/** Sandbox Tools preview of one day: every level's multiplier, stars, E and pool (no cards). */
const difficultyDetails = (day) => ({
  dayNumber: day.dayNumber, title: day.title, categoryId: day.categoryId, sigmaCat: day.sigmaCat, rows: day.details(),
});

async function showSandboxTools() {
  if (!sandbox.isActive()) return;
  logger.info("drawer-open", { name: "sandbox-tools" });
  openSandboxTools({
    drawer: drawers.tools, manifest: await manifestOrNull(), today: getDayNumber(new Date()),
    currentDay: app.dayNumber, logger,
    difficulty: app.day ? difficultyDetails(app.day) : null,
    onPreviewDay: async (day) => {
      const { day: preview } = await loadPuzzle({ dayNumber: day, baseUrl, manifest: await getManifest() });
      logger.info("sandbox-difficulty-preview", { day, categoryId: preview.categoryId, sigmaCat: preview.sigmaCat });
      return difficultyDetails(preview);
    },
    onReplay: guard(() => {
      drawers.tools.close();
      replay();
    }),
    onJump: guard((day) => {
      if (!sandbox.isActive()) return;                       // the future-day guard is skipped only here
      drawers.tools.close();
      logger.info("sandbox-jump", { day });
      loadDay(day, day === getDayNumber(new Date()) ? "daily" : "archive");
    }),
    onCopyLog: guard(async () => {
      const ok = await copyText(logger.entries().map(formatLogLine).join("\n"));
      showToast(ok ? t("toast.logCopied") : t("toast.copyFailed"), { type: ok ? "success" : "warning-red" });
    }),
    onTestCrash: () => {
      logger.warn("sandbox-test-crash");
      crash(createSimulatedCrash());
    },
  });
}

// ---------------------------------------------------------------- language (Phase 4B-4)
/** The static texts of index.html (top bar, strips, How to Play) in the active language. */
function applyStaticTexts() {
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-html]")) el.innerHTML = t(el.dataset.i18nHtml);  // trusted dictionary markup
  for (const el of document.querySelectorAll("[data-i18n-aria]")) el.setAttribute("aria-label", t(el.dataset.i18nAria));
  for (const el of document.querySelectorAll("[data-i18n-title]")) el.setAttribute("title", t(el.dataset.i18nTitle));
  // the footer's Privacy Policy / Terms of Service open in the game's language
  for (const el of document.querySelectorAll("[data-i18n-href]")) el.setAttribute("href", legalPageHref(el.dataset.i18nHref, i18n.getLanguage()));
}

/**
 * Re-render every text in the new language without touching the game: the state, the running timer
 * (real clock), the shield, the card order and the level stay as they are. Open drawers are relabelled; the
 * Settings drawer (where the switch lives) is filled again; a half-written feedback form keeps its text.
 */
function refreshLanguage() {
  applyStaticTexts();
  updateBanner.refresh();                                      // banner texts, the gear's "update ready" label
  for (const [name, drawer] of Object.entries(drawers)) drawer.relabel(t(DRAWER_TITLES[name]));
  renderChrome();
  const view = els.app.dataset.view;
  if (view === "board" && app.state) renderBoard();
  else if ((view === "briefing" || view === "finished") && app.puzzle) route();
  else if (view === "error" && app.loadError) showError();
  else if (view === "loading") show("loading", renderLoading());
  if (drawers.settings.isOpen()) {
    const lang = i18n.getLanguage();
    showSettings({ carry: settingsView?.accountState?.() ?? null });
    drawers.settings.el.querySelector(`[data-lang="${lang}"]`)?.focus();
  }
  if (drawers.password.isOpen()) showNewPassword({ carry: passwordView?.state() ?? null });
  if (drawers.link.isOpen()) showLinkConfirm();
  if (drawers.archive.isOpen()) showArchive();
  if (drawers.stats.isOpen()) showStats();
  if (drawers.tools.isOpen()) showSandboxTools();
  if (drawers.leaderboard.isOpen()) showLeaderboard();
}
i18n.onChange(guard(refreshLanguage));

// ---------------------------------------------------------------- wiring
els.archiveBtn.innerHTML = ICONS.calendar;
els.statsBtn.innerHTML = ICONS.chart;
els.settingsBtn.innerHTML = ICONS.gear;
els.leaderboardBtn.innerHTML = ICONS.trophy;
els.leaderboardBtn.hidden = !cloudConfig.enabled;
els.leaderboardBtn.addEventListener("click", guard(showLeaderboard));
els.archiveBtn.addEventListener("click", guard(showArchive));
els.statsBtn.addEventListener("click", guard(showStats));
els.settingsBtn.addEventListener("click", guard(showSettings));
els.backToday.addEventListener("click", guard(goToday));
els.sandboxTools.addEventListener("click", guard(showSandboxTools));
els.sandboxExit.addEventListener("click", guard(exitSandbox));

// ---------------------------------------------------------------- day change (UTC midnight)
document.addEventListener("visibilitychange", guard(() => {
  if (document.visibilityState !== "visible") return;
  tick();
  const idle = !app.state || app.state.status === "finished";
  if (app.mode === "daily" && idle && app.puzzle && getDayNumber(new Date()) !== app.today) {
    loadDay(getDayNumber(new Date()), "daily");
  }
}));

logger.info("app-open", {
  version: APP_VERSION, viewport: `${window.innerWidth}×${window.innerHeight}`,
  storage: store.persistent ? "local" : "memory", sandbox: sandbox.isActive(),
});
if (!store.persistent) logger.warn("storage-unavailable");
guard(boot)();
updater.start();                                             // registers ./sw.js after load, then watches for updates
