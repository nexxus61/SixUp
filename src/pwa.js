// SixUp — Service Worker registration (Add to Home Screen + offline app shell).
// The worker lives next to index.html ("./sw.js"), so its scope is "./": "/" locally, "/SixUp/" on GitHub Pages.
// It never touches cross-origin requests (the cloud backend, Google sign-in) or OAuth return URLs (see sw.js).
// v2.7.0: registered with updateViaCache "none", so every update check (src/pwa/updater.js) asks the server for sw.js
// itself and never trusts an HTTP-cached copy (Safari, iOS / iPadOS Home Screen apps, Chrome, Samsung Internet).
// sw.js is a classic script: no { type: "module" }, which older Safari / WebViews cannot run.

export const SERVICE_WORKER_URL = "./sw.js";
export const SERVICE_WORKER_OPTIONS = Object.freeze({ scope: "./", updateViaCache: "none" });

/** Whether this page can use a Service Worker at all (http(s) page and a browser that has them). Never throws. */
export function serviceWorkerSupported({ navigator: nav = globalThis.navigator, location: loc = globalThis.location } = {}) {
  try {
    return Boolean(nav?.serviceWorker) && typeof nav.serviceWorker.register === "function"
      && Boolean(loc) && /^https?:$/.test(loc.protocol);
  } catch {
    return false;
  }
}

/**
 * Register the Service Worker once the page has loaded. Does nothing where Service Workers are unavailable
 * (old browsers, file://, private modes that block them). Never throws.
 * @param {{navigator?: object, location?: object, window?: object, log?: (level: string, event: string, detail?: object) => void,
 *          onRegistered?: (registration: object) => void, onError?: (error: unknown) => void}} [env]
 *   onRegistered: the ServiceWorkerRegistration (the updater listens to it); onError: the registration failed.
 * @returns {boolean} whether a registration was scheduled
 */
export function registerServiceWorker({ navigator: nav = globalThis.navigator, location: loc = globalThis.location,
                                        window: win = globalThis.window, log = () => {}, onRegistered = () => {},
                                        onError = () => {} } = {}) {
  try {
    if (!serviceWorkerSupported({ navigator: nav, location: loc })) return false;
    const run = () => {
      let pending;
      try {
        pending = Promise.resolve(nav.serviceWorker.register(SERVICE_WORKER_URL, { ...SERVICE_WORKER_OPTIONS }));
      } catch (error) {
        pending = Promise.reject(error);
      }
      pending.then((reg) => {
        log("info", "sw-registered", { scope: reg?.scope ?? "" });
        try {
          onRegistered(reg);
        } catch (error) {
          log("warn", "sw-updater-failed", { message: String(error?.message ?? error) });
        }
      }, (error) => {
        log("warn", "sw-register-failed", { message: String(error?.message ?? error) });
        try {
          onError(error);
        } catch {
          /* a failing listener never breaks the page */
        }
      });
    };
    if (win?.document?.readyState === "complete" || typeof win?.addEventListener !== "function") run();
    else win.addEventListener("load", run, { once: true });
    return true;
  } catch (error) {
    log("warn", "sw-register-failed", { message: String(error?.message ?? error) });
    return false;
  }
}
