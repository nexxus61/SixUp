// SixUp — Admin Sandbox mode: unlimited, fully isolated testing.
//
// * Opened ONLY from Settings: 5 taps on the version line within 3 seconds show a small Admin Access box,
//   and the Sandbox opens only when the typed admin code's SHA-256 digest (Web Crypto) matches
//   ADMIN_PASSPHRASE_SHA256. Only the digest is in the code; the code itself is never stored, shown or
//   logged. While the Sandbox is on, 5 taps (or Exit) close it without a code. There is no URL parameter,
//   query string or hash for it: an address can never switch it on.
//   Admin accounts (the cloud rpc is_admin, 003_admin_role.sql): while a signed-in account
//   the server lists as admin is active, the 5 taps (or Settings → Open Sandbox) open it at once, without the code;
//   the code prompt is then never shown. A Sandbox opened that way closes when the admin access ends (sign-out,
//   another account, the server says no). The code stays as the fallback for everyone else (local / offline tests).
// * The on/off flag lives in sessionStorage only, so closing the tab always returns to normal mode.
// * While active, guardStore() turns every game/history write into a no-op and every game load into
//   "nothing saved": sandbox games live in memory only and never touch the real Daily or Practice saves,
//   the streak or the stats. The future-day guard may be skipped only here (Jump to Day).
// * isSandboxActive() is the gate Phase 4C will use to keep sandbox scores off the online leaderboard.

import {
  DIFFICULTY_LABELS, formatMultiplier, getUtcDateString, selectDailyPuzzleSpec,
} from "../engine/index.js";
import { createMemoryStorage } from "../storage/localStore.js";
import { formatLogLine } from "../utils/logger.js";
import { i18n, t } from "../i18n/index.js";
import { h } from "./dom.js";
import { levelName, localTitle } from "./labels.js";

export const SANDBOX_SESSION_KEY = "sixup:v1:sandbox";
/** How the Sandbox was opened in this tab: "code" (admin code) or "admin" (admin account). */
export const SANDBOX_SOURCE_KEY = "sixup:v1:sandbox:via";
export const SANDBOX_SOURCES = Object.freeze(["code", "admin"]);
export const SANDBOX_TAPS = 5;
export const SANDBOX_WINDOW_MS = 3000;
export const MAX_SANDBOX_DAY = 99_999;
export const INVALID_ADMIN_CODE = "Invalid admin code";
/** SHA-256 (hex, UTF-8) of the admin code. Never put the code itself anywhere in the repository. */
export const ADMIN_PASSPHRASE_SHA256 = "fea6b293b354940d5d6a6176d247752583fa5abdfa4000540baa4a170979e22b";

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
  const set = (active, source = "code") => {
    try {
      if (active) {
        session.setItem(SANDBOX_SESSION_KEY, "1");
        session.setItem(SANDBOX_SOURCE_KEY, SANDBOX_SOURCES.includes(source) ? source : "code");
      } else {
        session.removeItem(SANDBOX_SESSION_KEY);
        session.removeItem(SANDBOX_SOURCE_KEY);
      }
    } catch { /* blocked: stays as it was */ }
    const now = isSandboxActive(session);
    onChange?.(now);
    return now;
  };
  return {
    isActive: () => isSandboxActive(session),
    /** "code" | "admin" while on (a flag without a source counts as "code"), null while off. */
    source() {
      if (!isSandboxActive(session)) return null;
      try {
        return session.getItem(SANDBOX_SOURCE_KEY) === "admin" ? "admin" : "code";
      } catch {
        return "code";
      }
    },
    activate: (source = "code") => set(true, source),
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

// ---------------------------------------------------------------------------- admin code lock
const HEX_64 = /^[0-9a-f]{64}$/;

/** Lower-case hex SHA-256 of a string's UTF-8 bytes, with the Web Crypto API. */
export async function sha256Hex(text, subtle = globalThis.crypto?.subtle) {
  if (!subtle?.digest) throw new Error("Web Crypto is not available");
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * True when the SHA-256 of `input` equals `expectedHash`. Fails closed: an empty input, a malformed
 * expected hash or a missing Web Crypto API all give false. The input is never stored or logged.
 * @param {string} input what the player typed (compared exactly, case-sensitive)
 * @param {string} [expectedHash] 64 hex characters
 * @param {{subtle?: SubtleCrypto}} [options]
 */
export async function verifyAdminPassphrase(input, expectedHash = ADMIN_PASSPHRASE_SHA256,
                                            { subtle = globalThis.crypto?.subtle } = {}) {
  const expected = String(expectedHash ?? "").toLowerCase();
  if (typeof input !== "string" || input.length === 0 || input.length > 256 || !HEX_64.test(expected)) return false;
  let actual;
  try {
    actual = await sha256Hex(input, subtle);
  } catch {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  return diff === 0;
}

/**
 * The only way into the Sandbox.
 *  tap(): "none" (not yet 5 quick taps) | "prompt" (Sandbox off: ask for the admin code; nothing opens) |
 *         "admin" (Sandbox off and a cloud admin is signed in: it is now on, no code) |
 *         "exited" (Sandbox was on: it is now off, no code needed).
 *  unlock(code): checks the code; on a match the Sandbox is switched on. Only the outcome is logged,
 *         never the code. Returns { ok: true } or { ok: false, error: "Invalid admin code" }.
 *  openAsAdmin(): Settings → Open Sandbox of a cloud admin. { ok: true } (on, or already on) |
 *         { ok: false, error: "not-admin" }.
 *  revokeAdmin(): the admin access ended: a Sandbox opened through it is switched off (true); one opened with the
 *         code stays (false).
 * @param {{sandbox: ReturnType<typeof createSandboxController>, expectedHash?: string,
 *          verify?: typeof verifyAdminPassphrase, trigger?: ReturnType<typeof createTapTrigger>,
 *          isCloudAdmin?: () => boolean, log?: (level: "info"|"warn", event: string) => void}} deps
 *   isCloudAdmin: true only while a signed-in, non-anonymous account the server lists as admin is active.
 */
export function createAdminGate({ sandbox, expectedHash = ADMIN_PASSPHRASE_SHA256, verify = verifyAdminPassphrase,
                                  trigger = createTapTrigger(), isCloudAdmin = () => false, log = () => {} }) {
  const cloudAdmin = () => {
    try {
      return isCloudAdmin() === true;
    } catch {
      return false;
    }
  };
  return {
    tap() {
      if (!trigger.tap()) return "none";
      if (sandbox.isActive()) {
        sandbox.deactivate();
        return "exited";
      }
      if (cloudAdmin()) {
        log("info", "admin-account-unlock");
        sandbox.activate("admin");
        return "admin";
      }
      log("info", "admin-prompt");
      return "prompt";
    },
    async unlock(code) {
      const ok = await verify(code, expectedHash);
      if (!ok) {
        log("warn", "admin-unlock-failed");
        return { ok: false, error: INVALID_ADMIN_CODE };
      }
      log("info", "admin-unlock");
      sandbox.activate("code");
      return { ok: true };
    },
    openAsAdmin() {
      if (!cloudAdmin()) return { ok: false, error: "not-admin" };
      if (sandbox.isActive()) return { ok: true, already: true };
      log("info", "admin-account-unlock");
      sandbox.activate("admin");
      return { ok: true };
    },
    revokeAdmin() {
      if (sandbox.source() !== "admin" || cloudAdmin()) return false;
      log("info", "admin-account-revoked");
      sandbox.deactivate();
      return true;
    },
  };
}

const WRITES = new Set(["saveGame", "recordDailyResult", "clearGame", "pruneGames", "setDifficulty"]);
const READS = new Set(["loadGame", "peekGame", "getDaySummary"]);   // "nothing saved" while the Sandbox is on

/**
 * A view of the local store for game code: while isActive() is true, writes do nothing (and report
 * false) and loadGame / peekGame / getDaySummary return null, so a sandbox session can never change or resume real saves
 * (the difficulty preference is not written either).
 * Everything else (reads such as getHistory, getTheme) passes straight through.
 */
export function guardStore(store, isActive) {
  return new Proxy(store, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value !== "function") return value;
      if (WRITES.has(prop)) return (...args) => (isActive() ? (prop === "pruneGames" ? 0 : false) : value.apply(target, args));
      if (READS.has(prop)) return (...args) => (isActive() ? null : value.apply(target, args));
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
 * Text rows of the Sandbox difficulty preview (pure): one per level with its multiplier, stars, E and pool.
 * Texts in the active language (Phase 4B-4); `categoryId`, when given, localizes the title.
 * @param {{dayNumber: number, title: string, categoryId?: string, sigmaCat: number, rows: {level: string,
 *          multiplier: number, difficultyStars: number, expectedErrors: number, poolShare: number,
 *          poolSize: number}[]}} details
 */
export function difficultyPreviewLines(details) {
  const title = details.categoryId ? localTitle(details.categoryId, details.title) : details.title;
  return {
    heading: t("tools.heading", { day: details.dayNumber, title, sigma: details.sigmaCat.toFixed(2) }),
    rows: details.rows.map((row) => ({
      level: row.level,
      text: `${DIFFICULTY_LABELS[row.level] ? levelName(row.level) : row.level} ${formatMultiplier(row.multiplier)} · `
        + `${"★".repeat(row.difficultyStars)}${"☆".repeat(5 - row.difficultyStars)} · E ${row.expectedErrors.toFixed(2)} · `
        + `${row.poolShare >= 1 ? t("tools.fullPool") : t("tools.topPool", { pct: Math.round(row.poolShare * 100) })}`
        + ` (${row.poolSize})`,
    })),
  };
}

/**
 * @param {{drawer: object, manifest: object|null, today: number, currentDay: number, logger: object,
 *          onReplay: () => void, onJump: (day: number) => void, onCopyLog: () => void,
 *          onTestCrash: () => void, difficulty?: object|null,
 *          onPreviewDay?: ((day: number) => Promise<object>)|null}} deps
 */
export function openSandboxTools({
  drawer, manifest, today, currentDay, logger, onReplay, onJump, onCopyLog, onTestCrash,
  difficulty = null, onPreviewDay = null,
}) {
  const categories = manifest
    ? manifest.categories.map((c) => ({ id: c.id, title: localTitle(c.id, c.title) }))
      .sort((a, b) => i18n.compare(a.title, b.title))
    : [];
  const select = h("select", { class: "field__input", id: "sandbox-category", "aria-label": t("tools.categoryAria") },
    categories.map((c) => h("option", { value: c.id, text: c.title })));
  const dayInput = h("input", {
    class: "field__input", id: "sandbox-day", type: "number", inputmode: "numeric", min: "1",
    max: String(MAX_SANDBOX_DAY), value: String(currentDay), "aria-label": t("tools.dayAria"),
  });
  const hint = h("p", { class: "form__note", id: "sandbox-jump-hint" });
  const error = h("p", { class: "field__error", role: "alert", hidden: true });

  const describe = (day) => {
    if (!manifest || !day) return "";
    const when = day === today ? "today" : day > today ? "future" : "past";
    return t("tools.describe", { day, date: getUtcDateString(day), when: t(`tools.when.${when}`) });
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

  // Difficulty preview: which multiplier each level gives on a day (current puzzle first)
  const previewHeading = h("p", { class: "form__note", id: "sandbox-preview-heading" });
  const previewList = h("ul", { class: "preview-list", id: "sandbox-preview", role: "list" });
  const showPreview = (details) => {
    if (!details) {
      previewHeading.textContent = t("tools.noPuzzle");
      previewList.replaceChildren();
      return;
    }
    const lines = difficultyPreviewLines(details);
    previewHeading.textContent = lines.heading;
    previewList.replaceChildren(...lines.rows.map((row) => h("li", {
      class: `preview-list__item preview-list__item--${row.level}`, text: row.text,
    })));
  };
  showPreview(difficulty);
  const previewButton = onPreviewDay ? h("button", {
    class: "btn btn--block", type: "button", id: "sandbox-preview-day",
    onclick: async () => {
      const day = parseSandboxDay(dayInput.value);
      if (!day) {
        error.textContent = t("tools.dayRange", { max: MAX_SANDBOX_DAY });
        error.hidden = false;
        return;
      }
      previewButton.disabled = true;
      try {
        showPreview(await onPreviewDay(day));
      } catch (failure) {
        previewHeading.textContent = t("tools.previewFailed", { message: failure?.message ?? failure });
        previewList.replaceChildren();
      } finally {
        previewButton.disabled = false;
      }
    },
    text: t("tools.previewButton"),
  }) : null;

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
      h("h3", { class: "settings-block__title", text: t("tools.replay") }),
      h("button", { class: "btn btn--block", type: "button", id: "sandbox-replay", onclick: onReplay,
                    text: t("tools.replayButton") })),
    h("section", { class: "settings-block" },
      h("h3", { class: "settings-block__title", text: t("tools.jump") }),
      h("div", { class: "jump" },
        h("label", { class: "field" }, h("span", { class: "field__label", text: t("tools.category", { count: categories.length }) }), select),
        h("label", { class: "field jump__day" }, h("span", { class: "field__label", text: t("tools.day") }), dayInput)),
      hint, error,
      h("button", {
        class: "btn btn--primary btn--block", type: "button", id: "sandbox-jump",
        onclick: () => {
          const day = parseSandboxDay(dayInput.value);
          if (!day) {
            error.textContent = t("tools.dayRange", { max: MAX_SANDBOX_DAY });
            error.hidden = false;
            return;
          }
          onJump(day);
        },
        text: t("tools.load"),
      })),
    h("section", { class: "settings-block" },
      h("h3", { class: "settings-block__title", text: t("tools.preview") }),
      previewHeading, previewList, previewButton),
    h("section", { class: "settings-block" },
      h("div", { class: "settings-block__row" },
        h("h3", { class: "settings-block__title", text: t("tools.log") }), count),
      list,
      h("div", { class: "form__actions" },
        h("button", { class: "btn", type: "button", id: "sandbox-copy-log", onclick: onCopyLog, text: t("tools.copyLog") }),
        h("button", { class: "btn btn--danger", type: "button", id: "sandbox-test-crash", onclick: onTestCrash,
                      text: t("tools.testCrash") }))));
  drawer.open();
}
