// SixUp — app entry (Phase 4B-3e). Playable PWA with local saves, a 3-icon top bar (Archive, Stats,
// Settings), Practice days, an internal diagnostic log with crash recovery, the isolated Admin Sandbox and
// Easy / Medium / Hard levels with a daily maximum score multiplier (picked on the briefing, locked at Play).
// Phase 4B-3e: each level can be played once a day (18 different cards); the day's best game counts.
// No network calls besides the same-origin data files; the online leaderboard arrives in Phase 4C.

import {
  createGameState, DIFFICULTY_LABELS, DIFFICULTY_LEVELS, formatDuration, getDayNumber, getPublicView, lockSlot,
  reorderUnlocked, swapSlots,
} from "./engine/index.js";
import { ARCHIVE_WINDOW_DAYS, loadManifest, loadPuzzle, resolveAllowedDay } from "./data/loader.js";
import { CLASSIC_SLOT, createLocalStore, summarizeFinishedState } from "./storage/localStore.js";
import { openArchive } from "./ui/archiveDrawer.js";
import { createBoard } from "./ui/board.js";
import { copyText } from "./ui/clipboard.js";
import { mountCountdown } from "./ui/countdown.js";
import { renderCrashScreen } from "./ui/crashScreen.js";
import { ICONS } from "./ui/dom.js";
import { closeAllDialogs, createDrawer, wireDialog } from "./ui/drawer.js";
import { openFeedback } from "./ui/feedback.js";
import { rejectedDayMessage } from "./ui/labels.js";
import {
  createAdminGate, createSandboxController, guardStore, openSandboxTools,
} from "./ui/sandbox.js";
import { renderBriefing, renderError, renderFinish, renderLoading, screenVariant } from "./ui/screens.js";
import { openSettings } from "./ui/settingsDrawer.js";
import { createShareCardBlob, formatShareText, shareCardFile, shareFileName } from "./ui/shareCard.js";
import { openStats } from "./ui/statsDrawer.js";
import { initTheme } from "./ui/theme.js";
import { showToast } from "./ui/toast.js";
import { clearWarningOnMove, updateWarningOnLock, warningText } from "./ui/warningState.js";
import {
  createDiagnosticSnapshot, difficultyLogDetail, errorSummary, formatCrashReport, formatLogLine, logger,
} from "./utils/logger.js";
import { pickDayBest } from "./utils/dayBest.js";
import { APP_VERSION } from "./version.js";

const FINISH_DELAY_MS = 900;
const $ = (id) => document.getElementById(id);
const els = {
  app: $("app"), main: $("main"), brandTitle: $("brand-title"), brandSub: $("brand-sub"),
  hud: $("hud"), timer: $("timer"), shield: $("shield"), howto: $("howto"),
  archiveBtn: $("archive-btn"), statsBtn: $("stats-btn"), settingsBtn: $("settings-btn"),
  practiceStrip: $("practice-strip"), practiceLabel: $("practice-label"), backToday: $("back-today-btn"),
  sandboxBar: $("sandbox-bar"), sandboxTools: $("sandbox-tools-btn"), sandboxExit: $("sandbox-exit-btn"),
};
const baseUrl = new URL("./", document.baseURI);

const store = createLocalStore(undefined, { onError: (info) => logger.warn("storage-error", info) });
store.getOrCreateSyncKey();                                 // anonymous recovery code (Settings, Phase 4C)
const sandbox = createSandboxController();
// Game saves go through the sandbox guard: while Sandbox is on, nothing is loaded from or written to storage.
const gameStore = guardStore(store, () => sandbox.isActive());

const app = {
  today: 0, dayNumber: 0, mode: "daily", sandbox: false,
  manifest: null, puzzle: null, day: null, classicPuzzle: null, state: null, badge: null, selected: null,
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
      showToast(ok ? "Error report copied" : "Couldn't copy — please try again", { type: ok ? "success" : "warning-red" });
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
const theme = initTheme({ store, onChange: (change) => logger.info("theme-change", change) });
const howto = wireDialog(els.howto);
const drawers = {
  archive: createDrawer({ id: "archive-drawer", title: "Archive", className: "drawer--archive" }),
  stats: createDrawer({ id: "stats-drawer", title: "Stats", className: "drawer--stats" }),
  settings: createDrawer({ id: "settings-drawer", title: "Settings", className: "drawer--settings" }),
  feedback: createDrawer({ id: "feedback-drawer", title: "Report a Bug / Suggest an Idea", className: "drawer--feedback" }),
  tools: createDrawer({ id: "sandbox-tools", title: "Sandbox Tools", className: "drawer--tools" }),
};

const board = createBoard({
  onTap: guard(handleTap),
  onReorder: guard(handleReorder),
  onLock: guard(handleLock),
  onDragStart: () => { app.selected = null; },
});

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
    showToast(rejectedDayMessage(resolved.reason), { ms: 3500, type: "warning-yellow" });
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
  Object.assign(app, { dayNumber, mode, puzzle: null, day: null, classicPuzzle: null, state: null, badge: null,
                       selected: null, shareBlob: null });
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
    loaded = await loadPuzzle({ dayNumber, baseUrl, manifest: await getManifest() });
  } catch (error) {
    if (token !== app.loadToken) return;
    logger.error("puzzle-load-failed", { day: dayNumber, mode: variant(), message: error?.message });
    show("error", renderError({ onRetry: guard(() => loadDay(dayNumber, mode)), detail: error?.message }));
    return;
  }
  if (token !== app.loadToken) return;
  app.day = loaded.day;
  app.classicPuzzle = loaded.puzzle;
  // Which game to show: one in progress (resumed with its locked level, multiplier and brake); else the
  // day's best once all three levels are done; else an old classic result; else the briefing.
  const games = dayGames();
  const allDone = DIFFICULTY_LEVELS.every((level) => games.games[level].status === "finished");
  const slot = games.playing
    ?? (allDone ? games.best?.difficulty ?? null : null)
    ?? (games.games[CLASSIC_SLOT].status === "finished" && games.finishedCount === 1 ? CLASSIC_SLOT : null);
  const resumed = slot ? openSlot(slot, games) : false;
  if (!resumed) app.puzzle = app.day.puzzleFor(defaultLevel(games));
  logger.info("puzzle-load", {
    day: dayNumber, mode: variant(), categoryId: app.puzzle.categoryId,
    ...difficultyLogDetail({ ...app.puzzle, sigmaCat: app.day.sigmaCat }), resumed,
    played: DIFFICULTY_LEVELS.filter((level) => games.games[level].status === "finished").length,
  });
  route();
  if (!app.sandbox) backfillHistory();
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
 * Load the saved game of one slot (a level or the old classic game) into app.state. Returns false when the
 * save is missing or broken (a broken save is removed by the store).
 */
function openSlot(slot, games = dayGames()) {
  if (app.sandbox) {
    const state = app.sandboxGames.get(slot);
    if (!state) return false;
    Object.assign(app, { puzzle: state.puzzle, state, badge: null, selected: null });
    return true;
  }
  const locked = slot === CLASSIC_SLOT ? null : games.games[slot]?.locked ?? null;
  const puzzle = slot === CLASSIC_SLOT ? app.classicPuzzle : app.day.puzzleFor(slot, locked);
  const saved = gameStore.loadGame({ dayNumber: app.dayNumber, mode: app.mode, puzzle });
  if (!saved) return false;
  Object.assign(app, { puzzle, state: saved.state, badge: saved.warningBadge, selected: null });
  recordResult();
  return true;
}

/** Briefing picker: switch the level before Play (never after — the level is locked with the game). */
function selectDifficulty(level) {
  if (app.state || !app.day || !isLevelOpen(level)) return;
  app.puzzle = app.day.puzzleFor(level);
  gameStore.setDifficulty(level);                               // remembered for next time (not in Sandbox)
  logger.info("difficulty-select", { day: app.dayNumber, mode: variant(), ...difficultyLogDetail(app.puzzle) });
}

/** Finish screen: start another level of the same day straight away (one tap; it starts its own timer). */
function playLevel(level) {
  if (!app.day || app.state?.status === "playing") return;
  if (!isLevelOpen(level)) {
    showToast(`${DIFFICULTY_LABELS[level]} is already played today`, { type: "warning-yellow" });
    return;
  }
  stopTimer();
  clearTimeout(app.finishTimer);
  Object.assign(app, { state: null, badge: null, selected: null, shareBlob: null });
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
    showToast("That result isn't available any more", { type: "warning-yellow" });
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
});

/** A finished real Daily game goes into the Stats history (never Practice, never Sandbox). */
function recordResult() {
  if (app.sandbox || app.mode !== "daily" || app.state?.status !== "finished") return;
  gameStore.recordDailyResult(resultEntry(app.dayNumber, app.puzzle, app.state));
}

// ---------------------------------------------------------------- screens
function show(view, node) {
  app.stopCountdown?.();
  app.stopCountdown = null;
  els.app.dataset.view = view;
  els.main.replaceChildren(node);
}

function route() {
  renderChrome();
  const screen = variant();
  if (!app.state) {
    const games = app.day ? dayGames() : null;
    show("briefing", renderBriefing({
      puzzle: app.puzzle, mode: app.mode, dayNumber: app.dayNumber, variant: screen, onPlay: guard(play),
      difficulty: app.day
        ? { preview: app.day.preview, selected: app.puzzle.difficulty ?? store.getDifficulty(), onSelect: guard(selectDifficulty),
            games: games.games, onView: guard(viewLevel) }
        : null,
    }));
  } else if (app.state.status === "finished") {
    const view = getPublicView(app.state);
    const games = app.day ? dayGames() : null;
    const modes = games ? { preview: app.day.preview, games: games.games, onPlay: guard(playLevel),
                            onView: guard(viewLevel), best: games.best, finishedCount: games.finishedCount } : null;
    show("finished", renderFinish({ view, variant: screen, onShare: guard(shareResultCard), onCopy: guard(copyResult), modes }));
    // Prepare the share image now, so the share sheet opens straight from the tap (iOS needs that).
    app.shareBlob = createShareCardBlob(view, { dayBest: dayBestFor(games) }).catch((error) => {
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

function renderBoard() {
  board.render({ state: app.state, view: getPublicView(app.state), selected: app.selected, badge: app.badge });
  renderHud();
}

/** Top bar text, Practice strip and Sandbox bar. */
function renderChrome() {
  els.brandTitle.textContent = app.dayNumber ? `SixUp #${app.dayNumber}` : "SixUp";
  els.brandSub.textContent = app.puzzle ? app.puzzle.title : "Loading…";
  document.title = app.puzzle ? `SixUp #${app.dayNumber} — ${app.puzzle.title}` : "SixUp — Daily Sorting Puzzle";
  const practice = !app.sandbox && app.mode === "archive";
  els.practiceStrip.hidden = !practice;
  els.practiceLabel.textContent = practice ? `Practice · Day #${app.dayNumber}` : "";
  els.sandboxBar.hidden = !app.sandbox;
  els.app.classList.toggle("is-practice", practice);
  els.app.classList.toggle("is-sandbox", app.sandbox);
  renderHud();
}

function renderHud() {
  const state = app.state;
  els.hud.hidden = !state;
  if (!state) return;
  const intact = state.shieldIntact;
  els.shield.className = `hud__shield hud__shield--${intact ? "intact" : "broken"}`;
  els.shield.innerHTML = intact ? ICONS.shield : ICONS.shieldBroken;
  els.shield.setAttribute("aria-label", intact ? "Warning shield intact" : "Warning shield broken");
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
  if (app.state || !app.puzzle) return;
  const level = app.puzzle.difficulty;
  if (level && !isLevelOpen(level)) {                          // each level once a day (never twice by a stale tap)
    showToast(`${DIFFICULTY_LABELS[level]} is already played today`, { type: "warning-yellow" });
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
  app.badge = updateWarningOnLock(app.badge, event, state);
  if (app.selected === slotIndex || event.autoLockedSlot?.slotIndex === app.selected || event.finished) {
    app.selected = null;
  }
  logger.info("lock", { slot: slotIndex, result: event.type, autoLock: Boolean(event.autoLockedSlot) });
  save();
  renderBoard();
  if (event.type === "shield-broken") {
    board.shake(slotIndex);
    showToast(`Shield broken · ${warningText(app.badge)}`,
      { type: app.badge?.severity === "yellow" ? "warning-yellow" : "warning-red" });
  }
  if (event.finished) {
    logger.info("game-finish", {
      day: app.dayNumber, mode: variant(), score: state.result.score.total, finalScore: state.result.finalScore,
      ...difficultyLogDetail(app.puzzle), effectiveMultiplier: state.result.effectiveMultiplier,
      accuracy: state.result.accuracy === null ? null : Math.round(state.result.accuracy * 1000) / 1000,
      elapsedMs: state.result.elapsedMs, correctCount: state.result.correctCount, shieldIntact: state.shieldIntact,
    });
    if (app.sandbox && app.puzzle.difficulty) app.sandboxGames.set(app.puzzle.difficulty, state);
    recordResult();
    stopTimer();
    clearTimeout(app.finishTimer);
    app.finishTimer = window.setTimeout(guard(route), FINISH_DELAY_MS);
  }
}

async function copyResult() {
  const ok = await copyText(formatShareText(getPublicView(app.state), undefined, { dayBest: dayBestFor() }));
  logger.info("result-copy", { ok });
  showToast(ok ? "Result copied to clipboard" : "Couldn't copy — please try again",
    { type: ok ? "success" : "warning-red" });
}

async function shareResultCard() {
  const view = getPublicView(app.state);
  const dayBest = dayBestFor();
  const blob = await (app.shareBlob ?? createShareCardBlob(view, { dayBest }));
  if (!blob) {
    logger.warn("share", { outcome: "no-card" });
    showToast("Couldn't create the card — try Copy Text", { type: "warning-red" });
    return;
  }
  const fileName = shareFileName(view);
  try {
    const outcome = await shareCardFile({ blob, fileName, title: `SixUp #${view.dayNumber}`,
                                          text: formatShareText(view, undefined, { dayBest }) });
    logger.info("share", { outcome });
    if (outcome === "downloaded") showToast(`Card saved as ${fileName}`, { type: "success" });
  } catch (error) {
    logger.warn("share", { outcome: "failed", message: error?.message });
    showToast("Couldn't share the card — try Copy Text", { type: "warning-red" });
  }
}

function handleMidnight() {
  if (app.mode !== "daily") return;                         // Practice days do not roll over
  showToast("A new puzzle is ready!", { type: "success", ms: 3000 });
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
// The only way into the Sandbox: 5 quick taps on the version line, then the admin code (never logged).
const adminGate = createAdminGate({ sandbox, log: (level, event) => logger.log(level, event) });

function showSettings() {
  logger.info("drawer-open", { name: "settings" });
  openSettings({
    drawer: drawers.settings, theme, store, copyText, toast: showToast, log,
    onHowTo: () => howto.open(),
    onFeedback: guard(() => {
      logger.info("drawer-open", { name: "feedback" });
      openFeedback({ drawer: drawers.feedback, getSnapshot: snapshot, copyText, toast: showToast, log });
    }),
    onVersionTap: guard(() => {
      const action = adminGate.tap();
      if (action === "exited") afterSandboxOff();             // already on: 5 taps close it, no code needed
      return action;
    }),
    onAdminUnlock: async (code) => {
      const result = await adminGate.unlock(code);
      if (result.ok) guard(afterSandboxOn)();
      return result;
    },
  });
}

// ---------------------------------------------------------------- Admin Sandbox
/** UI follow-up after the admin gate switched the Sandbox on (never called without a verified code). */
function afterSandboxOn() {
  logger.warn("sandbox-on", { day: app.dayNumber });
  closeAllDialogs();
  showToast("Sandbox on · scores are not saved", { type: "warning-yellow", ms: 3000 });
  loadDay(app.dayNumber || getDayNumber(new Date()), app.mode);  // same day, fresh, in memory only
}

function exitSandbox() {
  sandbox.deactivate();
  afterSandboxOff();
}

function afterSandboxOff() {
  logger.info("sandbox-off");
  closeAllDialogs();
  showToast("Sandbox off · your real game is back", { type: "success", ms: 3000 });
  loadDay(getDayNumber(new Date()), "daily");                    // the real daily game, from storage
}

/** Sandbox Tools preview of one day: every level's multiplier, stars, E and pool (no cards). */
const difficultyDetails = (day) => ({
  dayNumber: day.dayNumber, title: day.title, sigmaCat: day.sigmaCat, rows: day.details(),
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
      showToast(ok ? "Log copied" : "Couldn't copy — please try again", { type: ok ? "success" : "warning-red" });
    }),
    onTestCrash: () => {
      logger.warn("sandbox-test-crash");
      crash(new Error("Sandbox test crash (simulated)"));
    },
  });
}

// ---------------------------------------------------------------- wiring
els.archiveBtn.innerHTML = ICONS.calendar;
els.statsBtn.innerHTML = ICONS.chart;
els.settingsBtn.innerHTML = ICONS.gear;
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
