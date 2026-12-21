// SixUp — PWA (manifest, icons, Service Worker), privacy policy page and Search Console verification.
// No DOM and no network: sw.js runs in a vm sandbox with a fake Cache Storage and a fake fetch.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import en from "../src/i18n/en.js";
import tr from "../src/i18n/tr.js";
import { registerServiceWorker, SERVICE_WORKER_URL } from "../src/pwa.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");

function pngSize(path) {
  const buf = readFileSync(path);
  assert.equal(buf.toString("ascii", 1, 4), "PNG", path);
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}
const pngHasAlpha = (path) => [4, 6].includes(readFileSync(path)[25]);    // colour type 4 / 6 = with alpha

// ---------------------------------------------------------------------------- Search Console
test("search console: the verification meta tag sits inside <head> of index.html", () => {
  const html = read("index.html");
  const head = /<head>([\s\S]*?)<\/head>/.exec(html)[1];
  assert.ok(head.includes('<meta name="google-site-verification" content="HyFhPjQSTj5msNh8HRMxkGmgcs8P3PNdGSpzkG2JXMc" />'));
});

// ---------------------------------------------------------------------------- icons & manifest
test("icons: master logo in icons/, every generated icon has the right size; opaque where the platform needs it", () => {
  assert.equal(existsSync(join(ROOT, "5D7F69BF-2224-4193-B154-97C625A65BAC.png")), false, "upload removed from root");
  assert.deepEqual(pngSize(join(ROOT, "icons", "logo-source.png")), [2048, 2048]);
  // opaque: maskable (Android / Samsung masks) and apple-touch-icon (iOS turns transparency black);
  // transparent: purpose "any" (splash screens, Windows, macOS, install dialogs) and the tab favicons
  const expected = {
    "icon-maskable-192.png": [192, 192, false], "icon-maskable-384.png": [384, 384, false],
    "icon-maskable-512.png": [512, 512, false], "apple-touch-icon.png": [180, 180, false],
    "icon-any-192.png": [192, 192, true], "icon-any-512.png": [512, 512, true],
    "favicon-32x32.png": [32, 32, true], "favicon-16x16.png": [16, 16, true],
  };
  for (const [name, [w, h, alpha]] of Object.entries(expected)) {
    const file = join(ROOT, "icons", name);
    assert.deepEqual(pngSize(file), [w, h], name);
    assert.equal(pngHasAlpha(file), alpha, `${name}: ${alpha ? "transparent background" : "opaque"}`);
  }
  assert.deepEqual(readdirSync(join(ROOT, "icons")).sort(), ["apple-touch-icon.png", "favicon-16x16.png",
    "favicon-32x32.png", "favicon.svg", "icon-any-192.png", "icon-any-512.png", "icon-maskable-192.png",
    "icon-maskable-384.png", "icon-maskable-512.png", "logo-source.png", "og-card-tr.png", "og-card.png"]);
});

test("manifest: relative start_url / scope, standalone, palette colours, any + maskable icons", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.name, "SixUp");
  assert.equal(manifest.short_name, "SixUp");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.background_color, "#0D1117");                    // Midnight Slate dark default
  assert.equal(manifest.theme_color, "#0D1117");
  assert.match(read("src/styles/tokens.css"), /--bg: #0D1117;/);
  assert.deepEqual(manifest.icons.map((i) => [i.src, i.sizes, i.purpose]), [
    ["./icons/icon-any-192.png", "192x192", "any"],
    ["./icons/icon-any-512.png", "512x512", "any"],
    ["./icons/icon-maskable-192.png", "192x192", "maskable"],
    ["./icons/icon-maskable-384.png", "384x384", "maskable"],
    ["./icons/icon-maskable-512.png", "512x512", "maskable"],
  ]);
  for (const icon of manifest.icons) {
    assert.equal(icon.type, "image/png");
    assert.deepEqual(pngSize(join(ROOT, icon.src)), icon.sizes.split("x").map(Number));
  }
});

test("index.html: PWA / iOS tags, relative paths only and the Privacy Policy / Terms of Service footer links", () => {
  const html = read("index.html");
  for (const tag of [
    '<link rel="manifest" href="./manifest.webmanifest">',
    '<link rel="apple-touch-icon" sizes="180x180" href="./icons/apple-touch-icon.png">',
    '<link rel="icon" type="image/png" sizes="32x32" href="./icons/favicon-32x32.png">',
    '<link rel="icon" type="image/png" sizes="16x16" href="./icons/favicon-16x16.png">',
    '<link rel="icon" type="image/svg+xml" href="./icons/favicon.svg">',
    '<meta name="theme-color" content="#0D1117">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
    '<meta name="apple-mobile-web-app-title" content="SixUp">',
  ]) assert.ok(html.includes(tag), tag);
  const footer = /<footer class="site-footer"[^>]*>([\s\S]*?)<\/footer>/.exec(html)[1];
  assert.match(footer, /<a class="site-footer__link" href="\.\/privacy\.html" data-i18n="footer\.privacy" data-i18n-href="\.\/privacy\.html">Privacy Policy<\/a>\s*<a class="site-footer__link" href="\.\/terms\.html" data-i18n="footer\.terms" data-i18n-href="\.\/terms\.html">Terms of Service<\/a>/);
  // main.js points the footer links at the game's language (./privacy.html?lang=tr in Türkçe)
  assert.match(read("src/main.js"), /querySelectorAll\("\[data-i18n-href\]"\)\) el\.setAttribute\("href", legalPageHref\(el\.dataset\.i18nHref, i18n\.getLanguage\(\)\)\)/);
  // the only absolute hrefs are the canonical URL and its EN / TR alternates; every asset stays relative
  const absolute = [
    '<link rel="canonical" href="https://nexxus61.github.io/SixUp/">',
    '<link rel="alternate" hreflang="en" href="https://nexxus61.github.io/SixUp/">',
    '<link rel="alternate" hreflang="tr" href="https://nexxus61.github.io/SixUp/tr/">',
    '<link rel="alternate" hreflang="x-default" href="https://nexxus61.github.io/SixUp/">',
  ];
  let relativeOnly = html;
  for (const tag of absolute) {
    assert.ok(relativeOnly.includes(tag), tag);
    relativeOnly = relativeOnly.replace(tag, "");
  }
  for (const [, url] of relativeOnly.matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert.ok(url.startsWith("./"), `relative path expected: ${url}`);
    assert.ok(existsSync(join(ROOT, url.split("?")[0])), `missing file: ${url}`);
  }
  assert.equal(en["footer.privacy"], "Privacy Policy");
  assert.equal(tr["footer.privacy"], "Gizlilik Politikası");
  assert.equal(en["footer.terms"], "Terms of Service");
  assert.equal(tr["footer.terms"], "Kullanım Koşulları");
  // the footer (both links) steps aside during a hand, like the scroll-free board needs
  assert.match(read("src/styles/main.css"), /\.app\[data-view="board"\] \.site-footer \{ display: none; \}/);
});

test("settings: the drawer links to ./privacy.html and ./terms.html in both languages", () => {
  const drawer = read("src/ui/settingsDrawer.js");
  assert.match(drawer, /h\("a", \{ class: "row-btn", id: "settings-privacy", href: legalPageHref\("\.\/privacy\.html", i18n\.getLanguage\(\)\) \}/);
  assert.match(drawer, /t\("settings\.privacy"\)/);
  assert.equal(en["settings.privacy"], "Privacy Policy");
  assert.equal(tr["settings.privacy"], "Gizlilik Politikası");
  assert.match(drawer, /h\("a", \{ class: "row-btn", id: "settings-terms", href: legalPageHref\("\.\/terms\.html", i18n\.getLanguage\(\)\) \}/);
  assert.match(drawer, /t\("settings\.terms"\)/);
  assert.ok(drawer.indexOf('id: "settings-privacy"') < drawer.indexOf('id: "settings-terms"'), "Terms right after Privacy");
  assert.equal(en["settings.terms"], "Terms of Service");
  assert.equal(tr["settings.terms"], "Kullanım Koşulları");
});

// ---------------------------------------------------------------------------- privacy policy
test("privacy.html: standalone, themed, relative assets and the content Google OAuth verification needs", () => {
  const html = read("privacy.html");
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>Privacy Policy — SixUp<\/title>/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.ok(html.includes('"sixup:v1:theme"'), "same theme key as the app");
  assert.ok(html.includes('href="./src/styles/tokens.css"'), "shares the app's light / dark tokens");
  for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(?:https:\/\/|mailto:|#)/.test(url)) continue;
    assert.ok(url.startsWith("./"), `relative path expected: ${url}`);
    assert.ok(existsSync(join(ROOT, url.split("#")[0])), `missing file: ${url}`);
  }
  for (const [, attrs] of html.matchAll(/<a ([^>]*href="https:[^"]*"[^>]*)>/g)) {
    if (attrs.includes('href="https://nexxus61.github.io/SixUp/"')) continue;
    assert.match(attrs, /target="_blank" rel="noopener noreferrer"/, attrs);
  }
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  for (const phrase of [
    "localStorage", "Anonymous guest session ID", "Optional nickname", "Daily scores", "telemetry_v2",
    "openid", "email", "profile", "email address", "Supabase", "Google OAuth",
    "Cross-device score sync", "Leaderboards", "Game difficulty calibration",
    "no advertising, no advertising trackers", "never sold, rented or shared",
    "Google API Services User Data Policy", "Limited Use",
    "Sign out", "Clear local data", "Full account and cloud data deletion", "within 30 days", "under 13",
    "GDPR", "KVKK",
  ]) assert.ok(text.includes(phrase), `privacy policy mentions: ${phrase}`);
  assert.ok(html.includes('href="mailto:sametkadioglu1504@gmail.com'));
  assert.ok(html.includes('href="./terms.html"'), "links the Terms of Service");
  assert.doesNotMatch(html, /(?:href|src)="\/(?!\/)/, "no root-absolute path");
});

// ---------------------------------------------------------------------------- terms of service
test("terms.html: same shell as privacy.html, relative assets, cross-linked, and the essential terms", () => {
  const html = read("terms.html");
  const privacy = read("privacy.html");
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>Terms of Service — SixUp<\/title>/);
  assert.ok(html.includes('<link rel="canonical" href="https://nexxus61.github.io/SixUp/terms.html">'));
  // identical theme script and page styles: the two pages look and behave the same
  const shell = (page) => /<script>[\s\S]*?<\/style>/.exec(page)[0];
  assert.equal(shell(html), shell(privacy));
  for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(?:https:\/\/|mailto:|#)/.test(url)) continue;
    assert.ok(url.startsWith("./"), `relative path expected: ${url}`);
    assert.ok(existsSync(join(ROOT, url.split("#")[0])), `missing file: ${url}`);
  }
  for (const [, attrs] of html.matchAll(/<a ([^>]*href="https:[^"]*"[^>]*)>/g)) {
    if (attrs.includes('href="https://nexxus61.github.io/SixUp/"')) continue;
    assert.match(attrs, /target="_blank" rel="noopener noreferrer"/, attrs);
  }
  assert.ok(html.includes('href="./privacy.html"'), "links the Privacy Policy");
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  for (const phrase of [
    "Acceptance and eligibility", "children under 13", "“as is” and “as available”", "no guarantee of uptime",
    "no guarantee of data persistence", "Guest sessions", "Google Sign-In", "responsible for the activity",
    "reset or hidden", "bots, automated scripts", "validated server-side",
    "removed from the Daily, Weekly and Monthly leaderboards", "belong to the developer", "Wikidata", "Wikipedia",
    "may be updated over time", "parent or guardian", "CC0", "not liable",
  ]) assert.ok(text.includes(phrase), `terms mention: ${phrase}`);
  assert.ok(html.includes('href="mailto:sametkadioglu1504@gmail.com"'));
  assert.doesNotMatch(html, /(?:href|src)="\/(?!\/)/, "no root-absolute path");
});

// ---------------------------------------------------------------------------- Service Worker registration
test("registerServiceWorker: registers ./sw.js with scope ./ and updateViaCache none after load, and is a no-op where unsupported", () => {
  const calls = [];
  const listeners = {};
  const nav = { serviceWorker: { register: (url, opts) => { calls.push([url, opts]); return Promise.resolve({ scope: "x" }); } } };
  const win = { document: { readyState: "loading" }, addEventListener: (type, fn) => { listeners[type] = fn; } };
  assert.equal(registerServiceWorker({ navigator: nav, location: { protocol: "https:" }, window: win }), true);
  assert.deepEqual(calls, []);
  listeners.load();
  assert.deepEqual(calls, [["./sw.js", { scope: "./", updateViaCache: "none" }]]);
  assert.equal(SERVICE_WORKER_URL, "./sw.js");

  assert.equal(registerServiceWorker({ navigator: {}, location: { protocol: "https:" }, window: win }), false);
  assert.equal(registerServiceWorker({ navigator: nav, location: { protocol: "file:" }, window: win }), false);
  const failing = { serviceWorker: { register: () => Promise.reject(new Error("blocked")) } };
  const logs = [];
  registerServiceWorker({ navigator: failing, location: { protocol: "https:" },
    window: { document: { readyState: "complete" } }, log: (level, event) => logs.push([level, event]) });
  return new Promise((resolve) => setTimeout(resolve, 0)).then(() => assert.deepEqual(logs, [["warn", "sw-register-failed"]]));
});

test("main.js registers the Service Worker through the app updater (v2.7.0)", () => {
  const main = read("src/main.js");
  assert.match(main, /import \{ createUpdater \} from "\.\/pwa\/updater\.js";/);
  assert.match(main, /\nupdater\.start\(\);/);
  assert.match(read("src/pwa/updater.js"), /import \{ registerServiceWorker, serviceWorkerSupported \} from "\.\.\/pwa\.js";/);
});

// ---------------------------------------------------------------------------- sw.js behaviour
const ORIGIN = "https://nexxus61.github.io";
const SCOPE = `${ORIGIN}/SixUp/`;

function fakeCaches(store = new Map()) {
  const key = (req) => (typeof req === "string" ? req : req.url);
  const open = async (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const cache = store.get(name);
    return {
      put: async (req, res) => { cache.set(key(req), res); },
      match: async (req) => cache.get(key(req)),
      add: async (req) => {
        const res = await sandbox.fetch(req);
        if (!res.ok) throw new TypeError("bad response");
        cache.set(key(req), res);
      },
    };
  };
  let sandbox;
  return {
    store,
    bind: (sb) => { sandbox = sb; },
    api: {
      open,
      keys: async () => [...store.keys()],
      delete: async (name) => store.delete(name),
      match: async (req) => {
        for (const cache of store.values()) if (cache.has(key(req))) return cache.get(key(req));
        return undefined;
      },
    },
  };
}

function loadWorker({ network = () => new Response("net", { status: 200 }) } = {}) {
  const listeners = {};
  const fetched = [];
  const caches = fakeCaches();
  const self = {
    location: new URL(`${SCOPE}sw.js`),
    registration: { scope: SCOPE },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const sandbox = {
    self, caches: caches.api, URL, URLSearchParams, Request, Response, Promise, console,
    fetch: async (req) => {
      const url = typeof req === "string" ? req : req.url;
      fetched.push(url);
      const res = await network(url);
      // a real same-origin answer has type "basic"; undici's own Response reports "default"
      if (res && new URL(url).origin === ORIGIN) Object.defineProperty(res, "type", { value: "basic" });
      return res;
    },
  };
  caches.bind(sandbox);
  vm.createContext(sandbox);
  vm.runInContext(read("sw.js"), sandbox, { filename: "sw.js" });

  const dispatchFetch = (url, { method = "GET", mode = "cors" } = {}) => {
    let responded = null;
    const request = { url, method, mode, headers: new Headers() };
    listeners.fetch({ request, respondWith: (p) => { responded = p; } });
    return responded;
  };
  const lifecycle = async (type) => {
    let done;
    listeners[type]({ waitUntil: (p) => { done = p; } });
    await done;
  };
  return { listeners, fetched, caches, dispatchFetch, lifecycle };
}

test("sw.js: never intercepts cross-origin requests (Supabase, Google OAuth, Wikidata) or non-GET requests", () => {
  const sw = loadWorker();
  for (const url of [
    "https://abcdefghijklmnopqrst.supabase.co/rest/v1/daily_runs?select=*",
    "https://abcdefghijklmnopqrst.supabase.co/auth/v1/token?grant_type=pkce",
    "https://accounts.google.com/o/oauth2/v2/auth?client_id=x",
    "https://oauth2.googleapis.com/token",
    "https://www.wikidata.org/wiki/Q90",
  ]) assert.equal(sw.dispatchFetch(url), null, url);
  assert.equal(sw.dispatchFetch(`${SCOPE}src/main.js`, { method: "POST" }), null);
  assert.equal(sw.dispatchFetch(`${ORIGIN}/OtherRepo/index.html`), null, "outside the scope");
  assert.deepEqual(sw.fetched, []);
});

test("sw.js: never intercepts OAuth return navigations (?code=, ?error=, #access_token=)", () => {
  const sw = loadWorker();
  for (const url of [
    `${SCOPE}?code=abc123`,
    `${SCOPE}index.html?code=abc123&state=xyz`,
    `${SCOPE}?error=access_denied&error_description=nope`,
    `${SCOPE}#access_token=t&refresh_token=r&expires_in=3600`,
    `${SCOPE}#error=server_error`,
  ]) assert.equal(sw.dispatchFetch(url, { mode: "navigate" }), null, url);
});

test("sw.js: network first for pages, JS and JSON (fresh copy cached), cache fallback offline", async () => {
  let online = true;
  const sw = loadWorker({ network: (url) => {
    if (!online) throw new TypeError("offline");
    if (url === `${SCOPE}data/manifest.json`) return new Response(read("data/manifest.json"), { status: 200 });
    return new Response(`fresh ${url}`, { status: 200 });
  } });
  await sw.lifecycle("install");
  await sw.lifecycle("activate");
  const current = `sixup-v${/^const APP_VERSION = "(\d+\.\d+\.\d+)";$/m.exec(read("sw.js"))[1]}`;
  const shell = [...sw.caches.store.get(current).keys()];
  assert.ok(shell.includes(SCOPE) && shell.includes(`${SCOPE}index.html`) && shell.includes(`${SCOPE}src/main.js`));
  const categories = JSON.parse(read("data/manifest.json")).categories.map((c) => `${SCOPE}${c.file}`);
  assert.ok(categories.length > 0 && categories.every((url) => shell.includes(url)), "category files precached");
  assert.ok(shell.every((url) => url.startsWith(SCOPE)), "precache stays inside /SixUp/");

  const js = `${SCOPE}src/ui/board.js`;
  assert.equal(await (await sw.dispatchFetch(js)).text(), `fresh ${js}`);
  await new Promise((r) => setTimeout(r, 0));
  online = false;
  assert.equal(await (await sw.dispatchFetch(js)).text(), `fresh ${js}`, "served from the cache offline");
  const data = `${SCOPE}data/categories/albums-year.json`;
  assert.equal(await (await sw.dispatchFetch(data)).text(), `fresh ${data}`, "puzzle data offline from the precache");
  await assert.rejects(sw.dispatchFetch(`${SCOPE}data/reports/never-cached.md`), /offline/, "uncached → network error");
  const page = await sw.dispatchFetch(`${SCOPE}?utm_source=x`, { mode: "navigate" });
  assert.equal(await page.text(), `fresh ${SCOPE}`, "offline: the page is cached without its query string");
  const unknown = await sw.dispatchFetch(`${SCOPE}not-cached-yet`, { mode: "navigate" });
  assert.equal(await unknown.text(), `fresh ${SCOPE}index.html`, "offline navigation falls back to the app shell");
});

test("sw.js: the activate step drops old SixUp caches only, and every precached file exists", async () => {
  const sw = loadWorker();
  sw.caches.store.set("sixup-v0", new Map());
  sw.caches.store.set("sixup-v4", new Map());
  sw.caches.store.set("sixup-v5", new Map());                 // the last numeric cache, before SemVer (v2.7.0)
  sw.caches.store.set("sixup-v2.6.9", new Map());             // an older SemVer release
  sw.caches.store.set("other-app", new Map());
  await sw.lifecycle("activate");
  assert.deepEqual([...sw.caches.store.keys()].sort(), ["other-app"]);
  const source = read("sw.js");
  const list = /const SHELL = \[([\s\S]*?)\];/.exec(source)[1];
  const paths = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(paths.length >= 8);
  for (const path of paths) {
    assert.ok(path.startsWith("./"), path);
    if (path !== "./") assert.ok(existsSync(join(ROOT, path)), `missing precache file: ${path}`);
  }
  assert.doesNotMatch(source, /["'`]\/(?!\/)/, "no root-absolute path in sw.js");
  const srcFiles = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? srcFiles(`${dir}/${e.name}`) : /\.(?:js|css)$/.test(e.name) ? [`./${dir}/${e.name}`] : []);
  for (const file of srcFiles("src")) assert.ok(paths.includes(file), `add ${file} to SHELL in sw.js`);
  for (const file of ["./data/manifest.json", "./data/i18n/tr.json", "./privacy.html", "./terms.html", "./index.html"]) {
    assert.ok(paths.includes(file), file);
  }
});
