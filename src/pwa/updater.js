// SixUp — in-app update controller (v2.7.0). No DOM rendering, no storage: it only talks to the Service Worker.
//
// How an update reaches a player:
//   1. src/pwa.js registers ./sw.js with updateViaCache "none" (the update check always asks the server for sw.js).
//   2. A release changes APP_VERSION in sw.js, so the browser installs the new worker next to the old one. The new
//      worker never calls skipWaiting() on install (sw.js): it waits while the old one controls this page.
//   3. This controller sees the waiting worker and reports "available" — only when an older worker is active: the very
//      first install (no controller yet) is never offered as an update.
//   4. The banner (src/ui/appUpdate.js) shows "New update ready" — never while a hand is on the board (setInRound):
//      it is held silently and shown on the finish screen, the briefing or in Settings.
//   5. One tap (applyUpdate): { type: "SKIP_WAITING" } to the waiting worker, then exactly one reload on
//      "controllerchange" (or after APPLY_FALLBACK_MS if a browser never sends it). localStorage, sessionStorage,
//      cookies and the sign-in session are never touched: scores, stats, language, theme and the account stay.
// Checks: once after start-up, again when the app comes back to the foreground (visibilitychange, pageshow from the
// back-forward cache) at most every AUTO_CHECK_INTERVAL_MS, and on demand from Settings (checkForUpdates()).
// Without Service Workers (private modes, old WebViews, file://) the status is "unsupported" and nothing throws.

import { registerServiceWorker, serviceWorkerSupported } from "../pwa.js";
import { APP_VERSION } from "../version.js";

export const UPDATE_STATUSES = Object.freeze(["idle", "checking", "up-to-date", "available", "applying", "offline",
  "unsupported"]);
/** Automatic checks (start-up, back to the foreground) run at most this often; a tap in Settings always checks. */
export const AUTO_CHECK_INTERVAL_MS = 10 * 60 * 1000;
/** The first automatic check waits a moment after the registration, so it never competes with the day's data. */
export const STARTUP_CHECK_DELAY_MS = 3000;
/** One update check (the sw.js request) gives up after this long: "Offline — try again later". */
export const CHECK_TIMEOUT_MS = 15_000;
/** A new worker found by a check gets this long to finish its precache before the check reports. */
export const INSTALL_TIMEOUT_MS = 60_000;
/** "Up to date" / "Offline" stay this long in Settings, then the button reads "Check for updates" again. */
export const RESULT_MS = 5000;
/** A manual check shows "Checking..." at least this long (no flicker on a fast network). */
export const MIN_CHECK_MS = 600;
/** If "controllerchange" never arrives after SKIP_WAITING, the page reloads anyway after this long. */
export const APPLY_FALLBACK_MS = 4000;
export const SKIP_WAITING_TYPE = "SKIP_WAITING";

/** The banner shows for an update that is ready, not dismissed for this worker, and never while a hand is played. */
export function shouldShowBanner({ status, dismissed, inRound }) {
  return status === "available" && !dismissed && !inRound;
}

const noop = () => {};

/**
 * @param {{navigator?: object, location?: object, window?: object, document?: object, now?: () => number,
 *          setTimeout?: Function, clearTimeout?: Function, reload?: () => void, register?: Function,
 *          log?: (level: string, event: string, detail?: object) => void, version?: string,
 *          minCheckMs?: number, startupDelayMs?: number}} [env]
 * @returns {{start: () => boolean, attach: (registration: object) => void, checkForUpdates: (options?: {manual?: boolean}) => Promise<string>,
 *            applyUpdate: () => boolean, dismissBanner: () => void, setInRound: (inRound: boolean) => void,
 *            subscribe: (listener: (state: object) => void) => () => void, getState: () => object}}
 */
export function createUpdater({
  navigator: nav = globalThis.navigator, location: loc = globalThis.location, window: win = globalThis.window,
  document: doc = globalThis.document, now = () => Date.now(),
  setTimeout: setTimer = (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: clearTimer = (id) => globalThis.clearTimeout(id),
  reload = () => win?.location?.reload(), register = registerServiceWorker, log = noop, version = APP_VERSION,
  minCheckMs = MIN_CHECK_MS, startupDelayMs = STARTUP_CHECK_DELAY_MS,
} = {}) {
  const supported = serviceWorkerSupported({ navigator: nav, location: loc });
  const listeners = new Set();
  const tracked = new Set();
  let status = supported ? "idle" : "unsupported";
  let registration = null;
  let resolveRegistration = noop;
  const registrationReady = new Promise((resolve) => { resolveRegistration = resolve; });
  let offered = null;                    // the waiting worker offered as the update
  let dismissedWorker = null;            // the banner was closed for this worker (this page load only)
  let inRound = false;
  let applying = false;
  let reloaded = false;
  let started = false;
  let lastCheckAt = -Infinity;
  let checkPromise = null;
  let resultTimer = null;
  let fallbackTimer = null;

  const safe = (fn, fallback = null) => {
    try {
      return fn();
    } catch {
      return fallback;
    }
  };
  const controller = () => safe(() => nav.serviceWorker.controller ?? null);
  const isOffline = () => safe(() => nav.onLine === false, false);

  /** A worker that waits to replace an older one: installed, and something older is in charge (never a first install). */
  function isUpdateWorker(worker) {
    if (!worker || !registration) return false;
    const state = safe(() => worker.state);
    if (state && state !== "installed") return false;
    const ctrl = controller();
    const active = safe(() => registration.active ?? null);
    return Boolean((ctrl && ctrl !== worker) || (active && active !== worker));
  }

  /** The waiting update, if any: the registration's waiting worker, else a tracked worker that just installed. */
  function findUpdate() {
    const waiting = safe(() => registration?.waiting ?? null);
    if (isUpdateWorker(waiting)) return waiting;
    for (const worker of tracked) if (isUpdateWorker(worker)) return worker;
    return null;
  }

  const isDismissed = () => offered !== null && dismissedWorker === offered;

  function snapshot() {
    const ready = status === "available";
    const dismissed = ready && isDismissed();
    return {
      status, version, supported, inRound, dismissed,
      bannerVisible: shouldShowBanner({ status, dismissed, inRound }),
      updateReady: ready || status === "applying",
      canApply: ready && !inRound,
      dot: ready && dismissed && !inRound,
    };
  }

  function emit() {
    const state = snapshot();
    for (const listener of [...listeners]) {
      try {
        listener(state);
      } catch (error) {
        log("warn", "update-listener-failed", { message: String(error?.message ?? error) });
      }
    }
  }

  function setStatus(next) {
    if (resultTimer !== null) {
      clearTimer(resultTimer);
      resultTimer = null;
    }
    if (next === "up-to-date" || next === "offline") {
      resultTimer = setTimer(() => {
        resultTimer = null;
        if (status === next) setStatus("idle");
      }, RESULT_MS);
    }
    if (next === status) return;
    status = next;
    emit();
  }

  /** Offer the waiting update (true), or drop an offer whose worker is gone (another tab applied it). */
  function refreshAvailability() {
    for (const worker of [...tracked]) {
      const state = safe(() => worker.state);
      if (state === "redundant" || state === "activated") tracked.delete(worker);
    }
    if (applying) return true;
    const worker = findUpdate();
    if (worker) {
      if (worker !== offered) {
        offered = worker;
        log("info", "update-available", { version });
      }
      if (status === "available") emit();
      else setStatus("available");
      return true;
    }
    if (offered) offered = null;
    if (status === "available") setStatus("idle");
    return false;
  }

  function track(worker) {
    if (!worker || tracked.has(worker)) return;
    tracked.add(worker);
    safe(() => worker.addEventListener("statechange", () => refreshAvailability()));
  }

  function reloadOnce(reason) {
    if (reloaded) return;
    reloaded = true;
    if (fallbackTimer !== null) clearTimer(fallbackTimer);
    fallbackTimer = null;
    log("info", "update-reload", { reason });
    safe(() => reload());
  }

  function onControllerChange() {
    // Ours: the worker we told to take over is in charge now, so the page reloads on the new files (once).
    if (applying) reloadOnce("controllerchange");
    // Not ours: the first install claimed this page, or another tab applied the update. Never a reload here.
    else refreshAvailability();
  }

  /** Listen to a registration (called by start() once ./sw.js is registered; tests pass a fake one). */
  function attach(reg) {
    if (!reg || registration) return;
    registration = reg;
    resolveRegistration(reg);
    safe(() => reg.addEventListener("updatefound", () => {
      track(safe(() => reg.installing));
      refreshAvailability();
    }));
    safe(() => nav.serviceWorker.addEventListener("controllerchange", onControllerChange));
    track(safe(() => reg.installing));
    track(safe(() => reg.waiting));
    const ready = refreshAvailability();
    // start-up check, only for an app that was installed before (a first install has just fetched the newest)
    if (!ready && safe(() => reg.active)) setTimer(() => { checkForUpdates({ manual: false }); }, startupDelayMs);
  }

  function fail(error) {
    log("warn", "update-unavailable", { message: String(error?.message ?? error ?? "") });
    resolveRegistration(null);
    if (!registration) setStatus("unsupported");
  }

  const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
    const timer = setTimer(() => reject(new Error("timeout")), ms);
    Promise.resolve(promise).then((value) => { clearTimer(timer); resolve(value); },
      (error) => { clearTimer(timer); reject(error); });
  });

  const waitForInstalled = (worker, ms) => new Promise((resolve) => {
    const settled = () => safe(() => worker.state) !== "installing";
    if (settled()) {
      resolve();
      return;
    }
    const timer = setTimer(resolve, ms);
    safe(() => worker.addEventListener("statechange", () => {
      if (!settled()) return;
      clearTimer(timer);
      resolve();
    }));
  });

  const pause = (ms) => (ms > 0 ? new Promise((resolve) => { setTimer(resolve, ms); }) : Promise.resolve());

  /** One update check against the server: "available" | "up-to-date" | "offline" | "unsupported". */
  function runCheck() {
    lastCheckAt = now();
    checkPromise = (async () => {
      try {
        const reg = registration ?? await withTimeout(registrationReady, CHECK_TIMEOUT_MS);
        if (!reg) return "unsupported";
        await withTimeout(Promise.resolve().then(() => reg.update()), CHECK_TIMEOUT_MS);
        const installing = safe(() => reg.installing);
        if (installing) {
          track(installing);
          await waitForInstalled(installing, INSTALL_TIMEOUT_MS);
        }
        return refreshAvailability() ? "available" : "up-to-date";
      } catch (error) {
        log("info", "update-check-failed", { message: String(error?.message ?? error) });
        return "offline";
      } finally {
        checkPromise = null;
      }
    })();
    return checkPromise;
  }

  /**
   * Look for an update. manual (Settings): "Checking..." → "available" / "up-to-date" / "offline", shown for a moment.
   * manual false (start-up, foreground): silent, at most every AUTO_CHECK_INTERVAL_MS; only a found update shows.
   * Never rejects.
   * @returns {Promise<"available"|"up-to-date"|"offline"|"unsupported"|"applying"|"throttled">}
   */
  async function checkForUpdates({ manual = true } = {}) {
    if (status === "unsupported") return "unsupported";
    if (applying) return "applying";
    if (registration && refreshAvailability()) return "available";
    if (!manual) {
      if (checkPromise) return checkPromise;
      if (now() - lastCheckAt < AUTO_CHECK_INTERVAL_MS || isOffline()) return isOffline() ? "offline" : "throttled";
      return runCheck();
    }
    if (isOffline()) {
      setStatus("offline");
      return "offline";
    }
    const startedAt = now();
    setStatus("checking");
    const result = await (checkPromise ?? runCheck());
    await pause(minCheckMs - (now() - startedAt));
    if (applying) return "applying";
    if (refreshAvailability()) return "available";
    if (result === "unsupported") {
      setStatus("unsupported");
      return result;
    }
    const shown = result === "offline" ? "offline" : "up-to-date";
    setStatus(shown);
    return shown;
  }

  /**
   * One tap on Update / Update now: the waiting worker takes over and the page reloads exactly once. Refused (false)
   * during a hand, without a waiting update, or when already applying (a double tap).
   */
  function applyUpdate() {
    if (applying || reloaded) return false;
    if (inRound) {
      log("info", "update-deferred", { reason: "in-round" });
      return false;
    }
    const worker = (isUpdateWorker(offered) ? offered : null) ?? findUpdate();
    if (!worker) return false;
    applying = true;
    log("info", "update-apply", { version });
    setStatus("applying");
    try {
      worker.postMessage({ type: SKIP_WAITING_TYPE });
    } catch (error) {
      log("warn", "update-message-failed", { message: String(error?.message ?? error) });
    }
    fallbackTimer = setTimer(() => reloadOnce("timeout"), APPLY_FALLBACK_MS);
    return true;
  }

  /** "Later" / ×: hide the banner for this update until the next visit; Settings still offers "Update now". */
  function dismissBanner() {
    if (status !== "available" || !offered || isDismissed()) return;
    dismissedWorker = offered;
    log("info", "update-dismissed");
    emit();
  }

  /** The board is on screen (a hand is played): hold the banner, refuse to reload. */
  function setInRound(next) {
    const flag = Boolean(next);
    if (flag === inRound) return;
    inRound = flag;
    emit();
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** Register ./sw.js (after load) and listen for updates and for the app coming back to the foreground. */
  function start() {
    if (started) return status !== "unsupported";
    started = true;
    if (!supported) {
      resolveRegistration(null);
      return false;
    }
    const scheduled = register({ navigator: nav, location: loc, window: win, log, onRegistered: attach, onError: fail });
    if (!scheduled) {
      fail(new Error("not scheduled"));
      return false;
    }
    const foreground = () => { checkForUpdates({ manual: false }); };
    safe(() => doc.addEventListener("visibilitychange", () => {
      if (doc.visibilityState === "visible") foreground();
    }));
    safe(() => win.addEventListener("pageshow", (event) => {
      if (event?.persisted) foreground();
    }));
    return true;
  }

  return { start, attach, checkForUpdates, applyUpdate, dismissBanner, setInRound, subscribe, getState: snapshot };
}
