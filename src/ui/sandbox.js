// SixUp — Admin Sandbox mode: unlimited, fully isolated testing.
//
// * Opened and closed ONLY by tapping the version line in Settings 5 times within 3 seconds. There is no URL
//   parameter, query string or hash for it: an address can never switch it on.
// * The on/off flag lives in sessionStorage only, so closing the tab always returns to normal mode.
// * While active, guardStore() turns every game/history write into a no-op and every game load into
//   "nothing saved": sandbox games live in memory only and never touch the real Daily or Practice saves,
//   the streak or the stats. The future-day guard may be skipped only here (Jump to Day).
// * isSandboxActive() is the gate Phase 4C will use to keep sandbox scores off the online leaderboard.

import { getUtcDateString, selectDailyPuzzleSpec } from "../engine/index.js";
import { createMemoryStorage } from "../storage/localStore.js";
import { formatLogLine } from "../utils/logger.js";
import { h } from "./dom.js";

export const SANDBOX_SESSION_KEY = "sixup:v1:sandbox";
export const SANDBOX_TAPS = 5;
export const SANDBOX_WINDOW_MS = 3000;
export const MAX_SANDBOX_DAY = 99_999;

const fallbackSession = createMemoryStorage();          // when sessionStorage is blocked

function globalSessionStorage() {
  try {
    const session = globalThis.sessionStorage;
    if (!session) return fallbackSession;
    session.getItem(SANDBOX_SESSION_KEY);
    return session;
  } catch {
    return fallbackSession;
  }
}

/** True while Sandbox mode is on in this tab. Reads sessionStorage only — never the URL. */
export function isSandboxActive(session = globalSessionStorage()) {
  try {
    return session.getItem(SANDBOX_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * On/off switch kept in sessionStorage.
 * @param {{session?: Storage, onChange?: (active: boolean) => void}} [options]
 */
export function createSandboxController({ session = globalSessionStorage(), onChange } = {}) {
  const set = (active) => {
    try {
      if (active) session.setItem(SANDBOX_SESSION_KEY, "1");
      else session.removeItem(SANDBOX_SESSION_KEY);
    } catch { /* blocked: stays as it was */ }
    const now = isSandboxActive(session);
    onChange?.(now);
    return now;
  };
  return {
    isActive: () => isSandboxActive(session),
    activate: () => set(true),
    deactivate: () => set(false),
    toggle: () => set(!isSandboxActive(session)),
  };
}

/**
 * Counts taps; tap() returns true on the `taps`-th tap when all of them fall within `windowMs`
 * (first to last). The counter then starts again.
 */
export function createTapTrigger({ taps = SANDBOX_TAPS, windowMs = SANDBOX_WINDOW_MS, now = () => Date.now() } = {}) {
  let times = [];
  return {
    tap() {
      const t = now();
      times = times.filter((previous) => t - previous <= windowMs);
      times.push(t);
      if (times.length >= taps) {
        times = [];
        return true;
      }
      return false;
    },
    reset() { times = []; },
    get count() { return times.length; },
  };
}

const WRITES = new Set(["saveGame", "recordDailyResult", "clearGame", "pruneGames"]);

/**
 * A view of the local store for game code: while isActive() is true, writes do nothing (and report
 * false) and loadGame returns null, so a sandbox session can never change or resume real saves.
 * Everything else (reads such as getHistory, getTheme) passes straight through.
 */
export function guardStore(store, isActive) {
  return new Proxy(store, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value !== "function") return value;
      if (WRITES.has(prop)) return (...args) => (isActive() ? (prop === "pruneGames" ? 0 : false) : value.apply(target, args));
      if (prop === "loadGame") return (...args) => (isActive() ? null : value.apply(target, args));
      return value.bind(target);
    },
  });
}

/** A Day # typed in the Tools drawer: an integer 1..MAX_SANDBOX_DAY, or null. */
export function parseSandboxDay(input) {
  const text = String(input ?? "").trim().replace(/^#/, "");
  if (!/^\d{1,6}$/.test(text)) return null;
  const day = Number(text);
  return day >= 1 && day <= MAX_SANDBOX_DAY ? day : null;
}

/**
 * The day on which a category is played in the category cycle that contains `nearDay` (every category
 * appears exactly once per cycle). May be a future day — only Sandbox may open those.
 */
export function findCategoryDay(manifest, categoryId, nearDay) {
  const size = manifest.categories.length;
  const first = Math.floor((Math.max(1, nearDay) - 1) / size) * size + 1;
  for (let day = first; day < first + size; day += 1) {
    if (selectDailyPuzzleSpec(manifest, day).categoryId === categoryId) return day;
  }
  return null;
}

// ---------------------------------------------------------------------------- Tools drawer (DOM)
/**
 * @param {{drawer: object, manifest: object|null, today: number, currentDay: number, logger: object,
 *          onReplay: () => void, onJump: (day: number) => void, onCopyLog: () => void,
 *          onTestCrash: () => void}} deps
 */
export function openSandboxTools({ drawer, manifest, today, currentDay, logger, onReplay, onJump, onCopyLog, onTestCrash }) {
  const categories = manifest ? [...manifest.categories].sort((a, b) => a.title.localeCompare(b.title)) : [];
  const select = h("select", { class: "field__input", id: "sandbox-category", "aria-label": "Category" },
    categories.map((c) => h("option", { value: c.id, text: c.title })));
  const dayInput = h("input", {
    class: "field__input", id: "sandbox-day", type: "number", inputmode: "numeric", min: "1",
    max: String(MAX_SANDBOX_DAY), value: String(currentDay), "aria-label": "Day number",
  });
  const hint = h("p", { class: "form__note", id: "sandbox-jump-hint" });
  const error = h("p", { class: "field__error", role: "alert", hidden: true });

  const describe = (day) => {
    if (!manifest || !day) return "";
    const when = day === today ? "today" : day > today ? "future" : "past";
    return `Day #${day} · ${getUtcDateString(day)} UTC · ${when}`;
  };
  const syncFromDay = () => {
    const day = parseSandboxDay(dayInput.value);
    if (day && manifest) select.value = selectDailyPuzzleSpec(manifest, day).categoryId;
    hint.textContent = describe(day);
  };
  select.addEventListener("change", () => {
    const day = manifest ? findCategoryDay(manifest, select.value, today) : null;
    if (day) dayInput.value = String(day);
    hint.textContent = describe(day);
    error.hidden = true;
  });
  dayInput.addEventListener("input", () => { syncFromDay(); error.hidden = true; });
  syncFromDay();

  const list = h("ol", { class: "log-list", id: "sandbox-log", "aria-live": "off" });
  const count = h("span", { class: "log-count" });
  const renderLog = () => {
    const entries = logger.entries().reverse();
    list.replaceChildren(...entries.map((entry) => h("li", { class: `log-list__item log-list__item--${entry.level}`,
                                                           text: formatLogLine(entry) })));
    count.textContent = `${entries.length} / ${logger.maxEntries}`;
  };
  const unsubscribe = logger.subscribe(() => { if (drawer.isOpen()) renderLog(); });
  drawer.el.addEventListener("close", unsubscribe, { once: true });
  renderLog();

  drawer.setContent(
    h("section", { class: "settings-block" },
      h("h3", { class: "settings-block__title", text: "Replay" }),
      h("button", { class: "btn btn--block", type: "button", id: "sandbox-replay", onclick: onReplay,
                    text: "Replay Current Puzzle" })),
    h("section", { class: "settings-block" },
      h("h3", { class: "settings-block__title", text: "Jump to Day / Category" }),
      h("div", { class: "jump" },
        h("label", { class: "field" }, h("span", { class: "field__label", text: "Category (31)" }), select),
        h("label", { class: "field jump__day" }, h("span", { class: "field__label", text: "Day #" }), dayInput)),
      hint, error,
      h("button", {
        class: "btn btn--primary btn--block", type: "button", id: "sandbox-jump",
        onclick: () => {
          const day = parseSandboxDay(dayInput.value);
          if (!day) {
            error.textContent = `Enter a day number from 1 to ${MAX_SANDBOX_DAY}.`;
            error.hidden = false;
            return;
          }
          onJump(day);
        },
        text: "Load Puzzle",
      })),
    h("section", { class: "settings-block" },
      h("div", { class: "settings-block__row" },
        h("h3", { class: "settings-block__title", text: "Live Diagnostic Log" }), count),
      list,
      h("div", { class: "form__actions" },
        h("button", { class: "btn", type: "button", id: "sandbox-copy-log", onclick: onCopyLog, text: "Copy Log" }),
        h("button", { class: "btn btn--danger", type: "button", id: "sandbox-test-crash", onclick: onTestCrash,
                      text: "Test Crash Screen" }))));
  drawer.open();
}
