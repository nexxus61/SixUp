// SixUp — internal diagnostic log (pure: no DOM, no storage, no network).
//
// A ring buffer keeps the last `maxEntries` structured events { ts, level, event, detail } in memory only.
// Every detail is passed through redactSensitive() before it is stored, so a log line can never carry the
// player's sync key or a puzzle answer (correct order, values, solution) — not even by accident.
// Bug reports and the crash screen only ever include the last SNAPSHOT_LOG_ENTRIES redacted entries.

export const DEFAULT_MAX_ENTRIES = 50;
export const SNAPSHOT_LOG_ENTRIES = 20;
export const LOG_LEVELS = Object.freeze(["info", "warn", "error"]);
export const REDACTED_KEY = "[REDACTED_KEY]";

/** "SIXUP-XXXX-XXXX" codes, also when written without dashes or with spaces ("sixup 7kqm x2hd"). */
const SYNC_KEY_TEXT = /SIXUP[\s_-]*[A-Z0-9]{4}[\s_-]*[A-Z0-9]{4}/gi;
/** Field names that are never written to the log (compared case-insensitively, without _ and -). */
const SENSITIVE_FIELDS = new Set([
  "synckey", "answer", "answers", "solution", "solutionids", "correctorder", "values", "value",
  "cardsbyid", "actualorder", "actualrank", "finalorderids",
]);
const MAX_STRING = 300;
const MAX_DEPTH = 4;
const MAX_ITEMS = 20;

const isSensitiveField = (name) => SENSITIVE_FIELDS.has(String(name).toLowerCase().replace(/[_-]/g, ""));

/** Mask every sync-key-shaped code in a string. */
export function redactText(text) {
  return String(text).replace(SYNC_KEY_TEXT, REDACTED_KEY);
}

/**
 * A log-safe copy of any value: strings are masked and shortened, sensitive fields are dropped, depth and
 * array length are capped, functions/symbols are skipped, Errors become { name, message }.
 * @param {unknown} value
 */
export function redactSensitive(value, depth = 0) {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === "string") {
    const masked = redactText(value);
    return masked.length > MAX_STRING ? `${masked.slice(0, MAX_STRING)}…` : masked;
  }
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (typeof value !== "object") return undefined;                // functions, symbols
  if (value instanceof Error) {
    return { name: redactText(value.name || "Error"), message: redactSensitive(value.message || "", depth + 1) };
  }
  if (depth >= MAX_DEPTH) return "[…]";
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ITEMS).map((item) => redactSensitive(item, depth + 1) ?? null);
  }
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (isSensitiveField(key)) continue;
    const clean = redactSensitive(child, depth + 1);
    if (clean !== undefined) out[redactText(key)] = clean;
  }
  return out;
}

/**
 * @param {{maxEntries?: number, now?: () => number}} [options]
 */
export function createLogger({ maxEntries = DEFAULT_MAX_ENTRIES, now = () => Date.now() } = {}) {
  if (!Number.isInteger(maxEntries) || maxEntries < 1) throw new RangeError("maxEntries must be an integer >= 1");
  const buffer = [];
  const listeners = new Set();

  function log(level, event, detail = null) {
    const entry = Object.freeze({
      ts: Number(now()),
      level: LOG_LEVELS.includes(level) ? level : "info",
      event: redactText(String(event || "event")).slice(0, 80),
      detail: detail === null || detail === undefined ? null : redactSensitive(detail),
    });
    buffer.push(entry);
    if (buffer.length > maxEntries) buffer.splice(0, buffer.length - maxEntries);
    for (const listener of listeners) {
      try { listener(entry); } catch { /* a broken listener never breaks logging */ }
    }
    return entry;
  }

  return {
    maxEntries,
    log,
    info: (event, detail) => log("info", event, detail),
    warn: (event, detail) => log("warn", event, detail),
    error: (event, detail) => log("error", event, detail),
    /** Oldest first. */
    entries: () => [...buffer],
    /** The newest n entries, oldest first. */
    recent: (n = SNAPSHOT_LOG_ENTRIES) => buffer.slice(Math.max(0, buffer.length - n)),
    clear: () => { buffer.length = 0; },
    /** Live updates (e.g. the Sandbox log view). Returns unsubscribe(). */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The app-wide logger. */
export const logger = createLogger();

/** "17:42:03.215 INFO puzzle-load {"day":5}" (UTC time). */
export function formatLogLine(entry) {
  const time = Number.isFinite(entry?.ts) ? new Date(entry.ts).toISOString().slice(11, 23) : "--:--:--.---";
  const detail = entry?.detail === null || entry?.detail === undefined ? "" : ` ${JSON.stringify(entry.detail)}`;
  return `${time} ${String(entry?.level ?? "info").toUpperCase()} ${entry?.event ?? ""}${detail}`;
}

/** A short browser summary such as "Safari 18.2 · iPadOS/macOS" from a user-agent string. */
export function shortBrowser(userAgent = "") {
  const ua = String(userAgent);
  const pick = (re) => re.exec(ua)?.[1]?.split(".").slice(0, 2).join(".");
  let browser = "Unknown browser";
  if (/Edg\//.test(ua)) browser = `Edge ${pick(/Edg\/([\d.]+)/)}`;
  else if (/OPR\//.test(ua)) browser = `Opera ${pick(/OPR\/([\d.]+)/)}`;
  else if (/Firefox\/|FxiOS\//.test(ua)) browser = `Firefox ${pick(/(?:Firefox|FxiOS)\/([\d.]+)/)}`;
  else if (/CriOS\//.test(ua)) browser = `Chrome ${pick(/CriOS\/([\d.]+)/)}`;
  else if (/Chrome\//.test(ua)) browser = `Chrome ${pick(/Chrome\/([\d.]+)/)}`;
  else if (/Safari\//.test(ua)) browser = `Safari ${pick(/Version\/([\d.]+)/) ?? ""}`.trim();
  let os = "";
  if (/iPhone/.test(ua)) os = "iOS";
  else if (/iPad/.test(ua)) os = "iPadOS";
  else if (/Android/.test(ua)) os = "Android";
  else if (/Mac OS X|Macintosh/.test(ua)) os = "macOS/iPadOS";
  else if (/Windows/.test(ua)) os = "Windows";
  else if (/Linux/.test(ua)) os = "Linux";
  return os ? `${browser} · ${os}` : browser;
}

/**
 * Environment summary for bug reports and the crash screen. Only the listed, harmless fields are kept;
 * the log part is the last SNAPSHOT_LOG_ENTRIES redacted entries.
 * @param {{appVersion: string, dayNumber?: number|null, mode?: string, categoryId?: string|null,
 *          viewport?: string, theme?: string, userAgent?: string, entries?: object[]}} input
 */
export function createDiagnosticSnapshot({
  appVersion, dayNumber = null, mode = "unknown", categoryId = null, viewport = "unknown", theme = "unknown",
  userAgent = "", entries = [], difficulty = undefined,
} = {}) {
  const level = difficulty === undefined ? null : difficultyLogDetail(difficulty);
  return {
    ...(level ? { difficulty: level.difficulty, multiplier: level.multiplier } : {}),
    appVersion: String(appVersion ?? "unknown"),
    dayNumber: Number.isInteger(dayNumber) ? dayNumber : null,
    mode: redactText(String(mode)),
    categoryId: typeof categoryId === "string" ? redactText(categoryId) : null,
    viewport: redactText(String(viewport)),
    theme: redactText(String(theme)),
    browser: shortBrowser(userAgent),
    log: (Array.isArray(entries) ? entries : []).slice(-SNAPSHOT_LOG_ENTRIES).map((entry) => ({
      ts: Number.isFinite(entry?.ts) ? entry.ts : null,
      level: LOG_LEVELS.includes(entry?.level) ? entry.level : "info",
      event: redactText(String(entry?.event ?? "")),
      detail: entry?.detail === null || entry?.detail === undefined ? null : redactSensitive(entry.detail),
    })),
  };
}

/**
 * Difficulty fields for log events and snapshots (Phase 4B-3): { difficulty, multiplier[, sigmaCat] }.
 * difficulty is "easy" | "medium" | "hard" or "classic" (a game without a level); multiplier is rounded to
 * 0.01; sigmaCat (the category's calibration) is added only when given as a finite number. Never cards,
 * values or answers.
 * @param {{difficulty?: string|null, multiplier?: number, sigmaCat?: number}|null} source a puzzle, a view or
 *   any object with those fields
 */
export function difficultyLogDetail(source) {
  const level = ["easy", "medium", "hard"].includes(source?.difficulty) ? source.difficulty : "classic";
  const raw = Number(source?.multiplier);
  const multiplier = level !== "classic" && Number.isFinite(raw) ? Math.round(raw * 100) / 100 : 1;
  const detail = { difficulty: level, multiplier };
  if (typeof source?.sigmaCat === "number" && Number.isFinite(source.sigmaCat)) detail.sigmaCat = source.sigmaCat;
  return detail;
}

function levelText(snapshot) {
  if (!snapshot.difficulty) return "";
  return ` · ${snapshot.difficulty.toUpperCase()} ×${Number(snapshot.multiplier).toFixed(2)}`;
}

/** Plain-text lines of a snapshot (used in bug reports and crash reports). */
export function formatSnapshot(snapshot) {
  const puzzle = snapshot.dayNumber ? `Day #${snapshot.dayNumber} · ${snapshot.mode}` : snapshot.mode;
  const lines = [
    `App: SixUp v${snapshot.appVersion}`,
    `Puzzle: ${puzzle}${snapshot.categoryId ? ` · ${snapshot.categoryId}` : ""}${levelText(snapshot)}`,
    `Screen: ${snapshot.viewport}`,
    `Theme: ${snapshot.theme}`,
    `Browser: ${snapshot.browser}`,
    `Recent log (${snapshot.log.length}):`,
    ...snapshot.log.map(formatLogLine),
  ];
  return lines.join("\n");
}

/** Short one-line summary of an error, safe to show and to copy. */
export function errorSummary(error) {
  if (error instanceof Error) return redactText(`${error.name || "Error"}: ${error.message || "(no message)"}`).slice(0, 240);
  if (typeof error === "string") return redactText(error).slice(0, 240);
  try {
    return redactText(JSON.stringify(redactSensitive(error))).slice(0, 240);
  } catch {
    return "Unknown error";
  }
}

/** The text copied by the crash screen's "Copy Error Report" button. */
export function formatCrashReport({ error, snapshot }) {
  const stack = error instanceof Error && typeof error.stack === "string"
    ? error.stack.split("\n").slice(0, 6).map((line) => redactText(line.trim())).join("\n")
    : "";
  return [
    "SixUp crash report",
    `Summary: ${errorSummary(error)}`,
    stack ? `Stack:\n${stack}` : null,
    "",
    formatSnapshot(snapshot),
  ].filter((line) => line !== null).join("\n");
}
