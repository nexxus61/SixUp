// SixUp — Service Worker (Add to Home Screen + offline app shell).
// A classic script (never registered with type: "module"), so every Safari / iOS / Android browser runs it.

// The app version (SemVer). Keep it equal to APP_VERSION in src/version.js (a test checks it): bump both for every
// release. The cache is named after it, so a new release installs a fresh cache and the old one is removed when the
// new worker takes over.
const APP_VERSION = "2.8.1";

// Registered by src/pwa.js as ./sw.js, so its scope is the folder that holds index.html: the site root locally
// and /SixUp/ on GitHub Pages. Every path here is relative to this file (no root-absolute path anywhere).
//
// Strategy (updates never get stuck):
//   - HTML pages, JS, CSS, JSON (puzzle data, i18n, manifest): network first, the cache only when offline.
//   - Images and icons: stale-while-revalidate (served from the cache, refreshed in the background).
//
// Never touched (the browser handles them as if there were no Service Worker):
//   - anything that is not a GET, or not on this origin: Supabase (*.supabase.co: auth — Google, Email + Password
//     sign-in, the password recovery email and its /verify link —, REST, RPC), Google OAuth (accounts.google.com, …),
//     Wikidata and GitHub links;
//   - anything outside this scope;
//   - URLs that carry an OAuth or password recovery result (?code=, ?error=, ?access_token=, ?token_hash=,
//     ?type=recovery, …): the app must read them live;
//   - the Turkish share bridge tr/ (tr/index.html): it only redirects to ./?lang=tr, so the browser loads it
//     itself (never the app shell in its place, which would break its ../ paths).
//     (A "#access_token=…" fragment never reaches a Service Worker, and the page reads it itself.)
//
// Update lifecycle (v2.7.0, src/pwa/updater.js):
//   - install precaches the shell into sixup-v<APP_VERSION> and never calls skipWaiting(): while an older worker
//     controls open pages, the new one waits, so a page never runs half old, half new files. (The very first install
//     has no older worker and activates by itself.)
//   - the page shows "New update ready"; one tap posts { type: "SKIP_WAITING" }, the worker activates, the page gets
//     "controllerchange" and reloads once. Nothing in localStorage, sessionStorage, cookies or the sign-in session is
//     ever touched here: only this worker's own sixup-* caches.
//   - activate deletes every other sixup-* cache, then claims the open pages.

const CACHE_PREFIX = "sixup-";
const CACHE_NAME = `${CACHE_PREFIX}v${APP_VERSION}`;

/**
 * The app shell: every module and stylesheet of src/ (tests-js/pwa.test.mjs checks the list is complete), the
 * pages, icons, the category list and the Turkish card names. The category files listed in data/manifest.json
 * are added at install too (see precacheCategories), so the game opens offline right after the first visit.
 */
const SHELL = [
  "./",
  "./index.html",
  "./privacy.html",
  "./terms.html",
  "./manifest.webmanifest",
  "./assets/logo-badge.png",
  "./icons/favicon.svg",
  "./icons/favicon-32x32.png",
  "./icons/favicon-16x16.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-any-192.png",
  "./icons/icon-maskable-192.png",
  "./data/manifest.json",
  "./data/i18n/tr.json",
  "./src/cloud/admin.js",
  "./src/cloud/auth.js",
  "./src/cloud/config.js",
  "./src/cloud/hydration.js",
  "./src/cloud/index.js",
  "./src/cloud/leaderboard.js",
  "./src/cloud/supabaseClient.js",
  "./src/cloud/sync.js",
  "./src/data/loader.js",
  "./src/engine/calendar.js",
  "./src/engine/difficulty.js",
  "./src/engine/drawer.js",
  "./src/engine/game.js",
  "./src/engine/index.js",
  "./src/engine/prng.js",
  "./src/engine/scoring.js",
  "./src/engine/syncKey.js",
  "./src/engine/tools.js",
  "./src/i18n/en.js",
  "./src/i18n/index.js",
  "./src/i18n/tr.js",
  "./src/main.js",
  "./src/pwa.js",
  "./src/pwa/updater.js",
  "./src/storage/localStore.js",
  "./src/styles/main.css",
  "./src/styles/tokens.css",
  "./src/ui/accountSection.js",
  "./src/ui/appUpdate.js",
  "./src/ui/archiveDrawer.js",
  "./src/ui/board.js",
  "./src/ui/clipboard.js",
  "./src/ui/countdown.js",
  "./src/ui/crashScreen.js",
  "./src/ui/dom.js",
  "./src/ui/drawer.js",
  "./src/ui/emailAuth.js",
  "./src/ui/feedback.js",
  "./src/ui/labels.js",
  "./src/ui/leaderboardDrawer.js",
  "./src/ui/linkConfirm.js",
  "./src/ui/logoBadge.js",
  "./src/ui/recordView.js",
  "./src/ui/sandbox.js",
  "./src/ui/screens.js",
  "./src/ui/settingsDrawer.js",
  "./src/ui/shareCard.js",
  "./src/ui/sourceLinks.js",
  "./src/ui/stats.js",
  "./src/ui/statsDrawer.js",
  "./src/ui/theme.js",
  "./src/ui/toast.js",
  "./src/ui/toolLabels.js",
  "./src/ui/toolbar.js",
  "./src/ui/warningState.js",
  "./src/utils/dayBest.js",
  "./src/utils/logger.js",
  "./src/version.js",
];

/** Query / fragment keys of an OAuth or Supabase auth return. */
const AUTH_PARAMS = ["code", "state", "error", "error_code", "error_description", "access_token", "refresh_token",
  "provider_token", "token_hash", "type"];

/** Folders inside the scope the Service Worker never answers for (the Turkish share bridge). */
const BYPASS = ["./tr/"];

const scopeUrl = () => new URL(self.registration?.scope ?? "./", self.location.href);

/** Whether this Service Worker may answer the request at all. */
function handles(request) {
  if (request.method !== "GET") return false;
  if (request.headers?.get?.("range")) return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;               // Supabase, Google, Wikidata, GitHub …
  if (!url.href.startsWith(scopeUrl().href)) return false;
  if (BYPASS.some((path) => url.href.startsWith(new URL(path, scopeUrl()).href))) return false;
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  if (AUTH_PARAMS.some((key) => url.searchParams.has(key) || hash.has(key))) return false;
  if (/\/auth\/|\/callback\b/i.test(url.pathname)) return false;
  return true;
}

const isStaticImage = (url) => /\.(?:png|jpe?g|webp|gif|svg|ico)$/i.test(url.pathname);

/** Only plain, complete, same-origin answers are stored. */
const storable = (response) => response && response.ok && response.status === 200 && response.type === "basic"
  && !/no-store/i.test(response.headers.get("cache-control") ?? "");

/** Cache key: pages are stored without their query string, so "./?utm=…" never fills the cache. */
function cacheKey(request) {
  if (request.mode !== "navigate") return request;
  const url = new URL(request.url);
  url.search = "";
  url.hash = "";
  return url.href;
}

/** Store a copy of the answer. The copy is taken at once, before the page can read (and use up) the body. */
function put(request, response) {
  if (!storable(response)) return Promise.resolve();
  const copy = response.clone();
  return caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey(request), copy));
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    put(request, response).catch(() => {});
    return response;
  } catch (error) {
    const cached = await caches.match(cacheKey(request));
    if (cached) return cached;
    if (request.mode === "navigate") {
      const shell = await caches.match(new URL("./index.html", scopeUrl()).href) ?? await caches.match(scopeUrl().href);
      if (shell) return shell;
    }
    throw error;
  }
}

async function staleWhileRevalidate(request) {
  const cached = await caches.match(request);
  const refresh = fetch(request).then((response) => {
    put(request, response).catch(() => {});
    return response;
  });
  if (cached) {
    refresh.catch(() => {});
    return cached;
  }
  return refresh;
}

/** Add one file to the cache; a missing file or a network error never stops the install (cached later on use). */
async function addQuietly(cache, path) {
  try {
    await cache.add(new Request(new URL(path, self.location.href).href, { cache: "reload" }));
  } catch {
    /* offline or missing */
  }
}

/** The category files named in the (just cached) data/manifest.json; only plain data/categories/*.json paths. */
async function precacheCategories(cache) {
  try {
    const response = await cache.match(new URL("./data/manifest.json", self.location.href).href);
    if (!response) return;
    const manifest = await response.clone().json();
    const files = (Array.isArray(manifest?.categories) ? manifest.categories : [])
      .map((category) => category?.file)
      .filter((file) => typeof file === "string" && /^data\/categories\/[a-z0-9-]+\.json$/.test(file));
    await Promise.all(files.map((file) => addQuietly(cache, `./${file}`)));
  } catch {
    /* a bad manifest only means the categories are cached on use */
  }
}

// No skipWaiting() here: an update waits until the player taps "Update" (the SKIP_WAITING message below).
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(SHELL.map((path) => addQuietly(cache, path)));
    await precacheCategories(cache);
  })());
});

// The page's one-tap "Update" / "Update now": take over from the old worker now.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "SKIP_WAITING") return;
  const done = self.skipWaiting();
  if (typeof event.waitUntil === "function") event.waitUntil(Promise.resolve(done));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (!handles(request)) return;                                        // the browser does the request itself
  const url = new URL(request.url);
  event.respondWith(isStaticImage(url) ? staleWhileRevalidate(request) : networkFirst(request));
});
