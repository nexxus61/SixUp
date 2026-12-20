// SixUp — Service Worker registration (Add to Home Screen + offline app shell).
// The worker lives next to index.html ("./sw.js"), so its scope is "./": "/" locally, "/SixUp/" on GitHub Pages.
// It never touches cross-origin requests (the cloud backend, Google sign-in) or OAuth return URLs (see sw.js).

export const SERVICE_WORKER_URL = "./sw.js";

/**
 * Register the Service Worker once the page has loaded. Does nothing where Service Workers are unavailable
 * (old browsers, file://, private modes that block them). Never throws.
 * @param {{navigator?: object, location?: object, window?: object, log?: (level: string, event: string, detail?: object) => void}} [env]
 * @returns {boolean} whether a registration was scheduled
 */
export function registerServiceWorker({ navigator: nav = globalThis.navigator, location: loc = globalThis.location,
                                        window: win = globalThis.window, log = () => {} } = {}) {
  try {
    if (!nav?.serviceWorker || typeof nav.serviceWorker.register !== "function") return false;
    if (!loc || !/^https?:$/.test(loc.protocol)) return false;
    const run = () => {
      nav.serviceWorker.register(SERVICE_WORKER_URL, { scope: "./" })
        .then((reg) => log("info", "sw-registered", { scope: reg?.scope ?? "" }))
        .catch((error) => log("warn", "sw-register-failed", { message: String(error?.message ?? error) }));
    };
    if (win?.document?.readyState === "complete" || typeof win?.addEventListener !== "function") run();
    else win.addEventListener("load", run, { once: true });
    return true;
  } catch (error) {
    log("warn", "sw-register-failed", { message: String(error?.message ?? error) });
    return false;
  }
}
