// SixUp — app entry (Phase 4B-1: playable core PWA + local saves). No network calls besides the
// same-origin data files; the online leaderboard arrives in Phase 4C.

import {
  createGameState, formatDuration, getDayNumber, getPublicView, lockSlot, reorderUnlocked, swapSlots,
} from "./engine/index.js";
import { ARCHIVE_WINDOW_DAYS, loadPuzzle, resolveAllowedDay } from "./data/loader.js";
import { createLocalStore } from "./storage/localStore.js";
import { createBoard } from "./ui/board.js";
import { mountCountdown } from "./ui/countdown.js";
import { ICONS } from "./ui/dom.js";
import { rejectedDayMessage } from "./ui/labels.js";
import { renderBriefing, renderError, renderFinish, renderLoading } from "./ui/screens.js";
import { createShareCardBlob, formatShareText, shareCardFile, shareFileName } from "./ui/shareCard.js";
import { initTheme } from "./ui/theme.js";
import { showToast } from "./ui/toast.js";
import { clearWarningOnMove, updateWarningOnLock, warningText } from "./ui/warningState.js";

const FINISH_DELAY_MS = 900;
const $ = (id) => document.getElementById(id);
const els = {
  app: $("app"), main: $("main"), brandTitle: $("brand-title"), brandSub: $("brand-sub"),
  hud: $("hud"), timer: $("timer"), shield: $("shield"), help: $("help-btn"), theme: $("theme-btn"),
  howto: $("howto"),
};

const store = createLocalStore();
store.getOrCreateSyncKey();                                 // anonymous recovery code, kept for 4B-2 / 4C

const app = {
  today: 0, dayNumber: 0, mode: "daily", requestedDay: false,
  puzzle: null, state: null, badge: null, selected: null,
  timerId: 0, finishTimer: 0, loadToken: 0,
  stopCountdown: null, shareBlob: null,
};

const board = createBoard({
  onTap: handleTap,
  onReorder: handleReorder,
  onLock: handleLock,
  onDragStart: () => { app.selected = null; },
});

// ---------------------------------------------------------------- boot
async function boot() {
  stopTimer();
  clearTimeout(app.finishTimer);
  app.today = getDayNumber(new Date());
  const params = new URLSearchParams(window.location.search);
  const resolved = resolveAllowedDay(params.get("day"), app.today);
  if (resolved.rejected) {
    params.delete("day");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
    showToast(rejectedDayMessage(resolved.reason), { ms: 3500, type: "warning-yellow" });
  }
  app.dayNumber = resolved.dayNumber;
  app.mode = resolved.mode;
  app.requestedDay = resolved.mode === "archive";
  app.puzzle = null;
  app.state = null;
  app.badge = null;
  app.selected = null;
  store.pruneGames(app.today - ARCHIVE_WINDOW_DAYS);

  renderHeader();
  show("loading", renderLoading());
  const token = ++app.loadToken;
  let loaded;
  try {
    loaded = await loadPuzzle({ dayNumber: app.dayNumber, baseUrl: new URL("./", document.baseURI) });
  } catch (error) {
    if (token !== app.loadToken) return;
    console.error(error);
    show("error", renderError({ onRetry: boot, detail: error?.message }));
    return;
  }
  if (token !== app.loadToken) return;
  app.puzzle = loaded.puzzle;
  const saved = store.loadGame({ dayNumber: app.dayNumber, mode: app.mode, puzzle: app.puzzle });
  if (saved) {
    app.state = saved.state;
    app.badge = saved.warningBadge;
  }
  route();
}

// ---------------------------------------------------------------- screens
function show(view, node) {
  app.stopCountdown?.();
  app.stopCountdown = null;
  els.app.dataset.view = view;
  els.main.replaceChildren(node);
}

function route() {
  renderHeader();
  if (!app.state) {
    show("briefing", renderBriefing({ puzzle: app.puzzle, mode: app.mode, dayNumber: app.dayNumber, onPlay: play }));
  } else if (app.state.status === "finished") {
    const view = getPublicView(app.state);
    show("finished", renderFinish({ view, onShare: shareResultCard, onCopy: copyResult }));
    // Prepare the share image now, so the share sheet opens straight from the tap (iOS needs that).
    app.shareBlob = createShareCardBlob(view).catch((error) => { console.error(error); return null; });
    const timeNode = document.getElementById("countdown-time");
    if (timeNode) app.stopCountdown = mountCountdown(timeNode, { onRollover: handleMidnight });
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

function renderHeader() {
  els.brandTitle.textContent = app.dayNumber ? `SixUp #${app.dayNumber}` : "SixUp";
  if (app.puzzle) {
    els.brandSub.textContent = app.mode === "archive" ? `${app.puzzle.title} · Practice` : app.puzzle.title;
    document.title = `SixUp #${app.dayNumber} — ${app.puzzle.title}`;
  } else {
    els.brandSub.textContent = "Loading…";
  }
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
    store.saveGame({ dayNumber: app.dayNumber, mode: app.mode, state: app.state, warningBadge: app.badge });
  }
}

function play() {
  if (app.state || !app.puzzle) return;
  app.state = createGameState(app.puzzle, { startedAtMs: Date.now(), mode: app.mode });
  app.badge = null;
  app.selected = null;
  save();
  route();
}

function commitMove(next) {
  app.selected = null;
  if (next !== app.state) {
    app.state = next;
    app.badge = clearWarningOnMove(app.badge, next);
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
    commitMove(swapSlots(state, app.selected, slotIndex));
  }
}

function handleReorder(fromIndex, toIndex) {
  if (app.state?.status !== "playing") return;
  commitMove(reorderUnlocked(app.state, fromIndex, toIndex));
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
  save();
  renderBoard();
  if (event.type === "shield-broken") {
    board.shake(slotIndex);
    showToast(`Shield broken · ${warningText(app.badge)}`,
      { type: app.badge?.severity === "yellow" ? "warning-yellow" : "warning-red" });
  }
  if (event.finished) {
    stopTimer();
    clearTimeout(app.finishTimer);
    app.finishTimer = window.setTimeout(route, FINISH_DELAY_MS);
  }
}

async function copyResult() {
  const text = formatShareText(getPublicView(app.state));
  const ok = await copyText(text);
  showToast(ok ? "Result copied to clipboard" : "Couldn't copy — please try again",
    { type: ok ? "success" : "warning-red" });
}

async function shareResultCard() {
  const view = getPublicView(app.state);
  const blob = await (app.shareBlob ?? createShareCardBlob(view));
  if (!blob) {
    showToast("Couldn't create the card — try Copy Text", { type: "warning-red" });
    return;
  }
  const fileName = shareFileName(view);
  try {
    const outcome = await shareCardFile({ blob, fileName, title: `SixUp #${view.dayNumber}`, text: formatShareText(view) });
    if (outcome === "downloaded") showToast(`Card saved as ${fileName}`, { type: "success" });
  } catch (error) {
    console.error(error);
    showToast("Couldn't share the card — try Copy Text", { type: "warning-red" });
  }
}

function handleMidnight() {
  if (app.requestedDay) return;                              // archive days do not roll over
  showToast("A new puzzle is ready!", { type: "success", ms: 3000 });
  boot();
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall back below */ }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none;";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- How to Play dialog
function openHowTo() {
  const dialog = els.howto;
  if (dialog.open) return;
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

function closeHowTo() {
  const dialog = els.howto;
  if (typeof dialog.close === "function") dialog.close();
  else dialog.removeAttribute("open");
}

els.help.addEventListener("click", openHowTo);
els.howto.addEventListener("click", (e) => {
  if (e.target === els.howto || e.target.closest("[data-close]")) closeHowTo();
});

// ---------------------------------------------------------------- day change (UTC midnight)
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  tick();
  const idle = !app.state || app.state.status === "finished";
  if (!app.requestedDay && idle && app.puzzle && getDayNumber(new Date()) !== app.today) boot();
});

initTheme({ store, button: els.theme });
boot();
