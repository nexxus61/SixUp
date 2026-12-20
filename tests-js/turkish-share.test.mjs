// SixUp — Turkish share previews: icons/og-card-tr.png, the tr/ share bridge (Turkish Open Graph card, then the
// game in Türkçe via ../?lang=tr), the game's ?lang= start (saved, taken off the address, OAuth untouched) and
// language-aware share links. No DOM and no network: page scripts and sw.js run in vm sandboxes.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { takeAuthCallback } from "../src/cloud/config.js";
import { createDayPuzzles } from "../src/data/loader.js";
import { createGameState, getPublicView, lockSlot, selectDailyPuzzleSpec } from "../src/engine/index.js";
import {
  createI18n, i18n, LANGUAGE_STORAGE_KEY, languageFromSearch, takeLanguageParam,
} from "../src/i18n/index.js";
import { createMemoryStorage } from "../src/storage/localStore.js";
import {
  buildShareCardModel, formatShareText, SHARE_URL, SHARE_URL_DISPLAY, SHARE_URL_DISPLAY_TR, SHARE_URL_TR,
  shareUrlDisplayFor, shareUrlFor,
} from "../src/ui/shareCard.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const SITE = "https://nexxus61.github.io/SixUp/";
const BRIDGE = `${SITE}tr/`;
const head = (html) => /<head>([\s\S]*?)<\/head>/.exec(html)[1];
function meta(html, key) {
  const found = [...head(html).matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)">/g)].filter((m) => m[1] === key);
  assert.ok(found.length <= 1, `${key} appears ${found.length} times`);
  return found[0]?.[2];
}

// ---------------------------------------------------------------------------- og-card-tr.png
function pngInfo(path) {
  const buf = readFileSync(join(ROOT, path));
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${path}: PNG signature`);
  const chunks = [];
  for (let at = 8; at < buf.length; at += 12 + buf.readUInt32BE(at)) chunks.push(buf.toString("ascii", at + 4, at + 8));
  return { size: [buf.readUInt32BE(16), buf.readUInt32BE(20)], colorType: buf[25], chunks, bytes: statSync(join(ROOT, path)).size, buf };
}

test("og-card-tr.png: 1200 × 630 PNG, opaque, under 300 KB, a different picture from the English card", () => {
  const tr = pngInfo("icons/og-card-tr.png");
  const en = pngInfo("icons/og-card.png");
  assert.deepEqual(tr.size, [1200, 630]);
  assert.ok(![4, 6].includes(tr.colorType), "no alpha channel");
  assert.ok(!tr.chunks.includes("tRNS"), "no transparent palette entries");
  assert.equal(tr.chunks[0], "IHDR");
  assert.equal(tr.chunks.at(-1), "IEND");
  assert.ok(tr.bytes < 300 * 1024 && tr.bytes > 20 * 1024, `og-card-tr.png is ${tr.bytes} bytes`);
  assert.deepEqual(tr.size, en.size, "same template size as the English card");
  assert.equal(tr.colorType, en.colorType, "same encoding as the English card");
  assert.ok(!tr.buf.equals(en.buf), "localized, not a copy");
});

// ---------------------------------------------------------------------------- tr/index.html
test("tr/index.html: Turkish title, description, canonical, hreflang and Open Graph / Twitter tags", () => {
  const html = read("tr/index.html");
  assert.match(html, /^<!doctype html>\n<html lang="tr">/);
  const title = /<title>([^<]+)<\/title>/.exec(html)[1];
  assert.equal(title, "SixUp — Günlük 6 Kart Sıralama Oyunu");
  assert.match(meta(html, "description"), /günlük 6 kart sıralama/i);
  const h = head(html);
  assert.ok(h.includes(`<link rel="canonical" href="${BRIDGE}">`));
  assert.ok(h.includes(`<link rel="alternate" hreflang="en" href="${SITE}">`));
  assert.ok(h.includes(`<link rel="alternate" hreflang="tr" href="${BRIDGE}">`));
  assert.ok(h.includes(`<link rel="alternate" hreflang="x-default" href="${SITE}">`));
  assert.equal(meta(html, "og:type"), "website");
  assert.equal(meta(html, "og:site_name"), "SixUp");
  assert.equal(meta(html, "og:url"), BRIDGE);
  assert.equal(meta(html, "og:title"), title);
  assert.match(meta(html, "og:description"), /^Her gün yeni bir bulmaca/);
  assert.equal(meta(html, "og:locale"), "tr_TR");
  assert.equal(meta(html, "og:locale:alternate"), "en_US");
  assert.equal(meta(html, "og:image"), `${SITE}icons/og-card-tr.png`);
  assert.equal(meta(html, "og:image:type"), "image/png");
  assert.equal(meta(html, "og:image:width"), "1200");
  assert.equal(meta(html, "og:image:height"), "630");
  assert.match(meta(html, "og:image:alt"), /Günlük 6 Kart Sıralama Oyunu/);
  assert.equal(meta(html, "twitter:card"), "summary_large_image");
  assert.equal(meta(html, "twitter:title"), title);
  assert.equal(meta(html, "twitter:description"), meta(html, "og:description"));
  assert.equal(meta(html, "twitter:image"), `${SITE}icons/og-card-tr.png`);
  assert.equal(meta(html, "twitter:image:alt"), meta(html, "og:image:alt"));
});

test("tr/index.html: redirects to ../?lang=tr (JS + meta refresh + link), tags first, relative assets only", () => {
  const html = read("tr/index.html");
  const h = head(html);
  assert.ok(h.includes('<script>window.location.replace("../?lang=tr");</script>'));
  assert.ok(h.includes('<meta http-equiv="refresh" content="0; url=../?lang=tr">'));
  assert.ok(html.includes('<a href="../?lang=tr">Oyuna devam et →</a>'), "fallback link");
  assert.equal(new URL("../?lang=tr", BRIDGE).href, `${SITE}?lang=tr`, "the target is the game in Türkçe");
  // crawlers that read only the start of the page get every preview tag before any redirect
  const lastTag = Math.max(h.lastIndexOf('<meta property="og:'), h.lastIndexOf('<meta name="twitter:'));
  assert.ok(lastTag < h.indexOf("<script>") && lastTag < h.indexOf('http-equiv="refresh"'));
  assert.equal([...html.matchAll(/<script/g)].length, 1, "one inline script, nothing loaded");
  assert.match(html, /background: #0D1117;/, "dark fallback page");
  // every other href / src is relative and exists; absolute URLs only point at the published game
  for (const [, url] of html.matchAll(/(?:href|src|content)="([^"]+)"/g)) {
    if (/^https?:/.test(url)) {
      assert.ok(url.startsWith(SITE), url);
      assert.ok(existsSync(join(ROOT, url.slice(SITE.length) || "index.html")), url);
    } else if (/^\.\.?\//.test(url)) {
      assert.ok(existsSync(join(ROOT, "tr", url.split("?")[0])), `missing file: ${url}`);
    }
  }
  assert.doesNotMatch(html, /(?:href|src)="\/(?!\/)/, "no root-absolute path");
});

test("index.html ↔ tr/index.html: hreflang cross-links", () => {
  for (const page of ["index.html", "tr/index.html"]) {
    const h = head(read(page));
    assert.ok(h.includes(`<link rel="alternate" hreflang="en" href="${SITE}">`), page);
    assert.ok(h.includes(`<link rel="alternate" hreflang="tr" href="${BRIDGE}">`), page);
  }
});

// ---------------------------------------------------------------------------- sw.js
function loadWorker() {
  const listeners = {};
  const store = new Map();
  const fetched = [];
  let online = true;
  const key = (req) => (typeof req === "string" ? req : req.url);
  const caches = {
    open: async (name) => {
      if (!store.has(name)) store.set(name, new Map());
      const cache = store.get(name);
      return {
        put: async (req, res) => { cache.set(key(req), res); },
        match: async (req) => cache.get(key(req)),
        add: async (req) => { cache.set(key(req), await sandbox.fetch(req)); },
      };
    },
    keys: async () => [...store.keys()],
    delete: async (name) => store.delete(name),
    match: async (req) => { for (const c of store.values()) if (c.has(key(req))) return c.get(key(req)); return undefined; },
  };
  const sandbox = {
    self: { location: new URL(`${SITE}sw.js`), registration: { scope: SITE }, addEventListener: (t, fn) => { listeners[t] = fn; },
      skipWaiting: async () => {}, clients: { claim: async () => {} } },
    caches, URL, URLSearchParams, Request, Response, Promise,
    fetch: async (req) => {
      if (!online) throw new TypeError("offline");
      fetched.push(key(req));
      const res = new Response(key(req).endsWith("data/manifest.json") ? "{}" : `page ${key(req)}`, { status: 200 });
      Object.defineProperty(res, "type", { value: "basic" });
      return res;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(read("sw.js"), sandbox);
  const dispatch = (url, mode = "navigate") => {
    let responded = null;
    listeners.fetch({ request: { url, method: "GET", mode, headers: new Headers() }, respondWith: (p) => { responded = p; } });
    return responded;
  };
  const install = async () => { let done; listeners.install({ waitUntil: (p) => { done = p; } }); await done; };
  return { dispatch, install, fetched, goOffline: () => { online = false; } };
}

test("sw.js: never answers for the tr/ bridge and never downloads og-card-tr.png; ./?lang=tr works offline", async () => {
  const source = read("sw.js");
  assert.ok(!source.includes("og-card"), "no share card in sw.js");
  assert.match(source, /const BYPASS = \["\.\/tr\/"\];/);
  const sw = loadWorker();
  await sw.install();
  assert.ok(!sw.fetched.some((url) => url.includes("og-card")), "no share card in the precache");
  assert.ok(!sw.fetched.some((url) => url.startsWith(BRIDGE)), "the bridge is not precached");
  for (const url of [BRIDGE, `${BRIDGE}index.html`, `${BRIDGE}?utm_source=whatsapp`]) {
    assert.equal(sw.dispatch(url), null, `${url}: left to the browser`);
  }
  for (const url of [`${SITE}icons/og-card-tr.png`, `${SITE}icons/og-card.png`, `${SITE}trivia.json`]) {
    const answer = sw.dispatch(url, "no-cors");
    assert.notEqual(answer, null, `${url}: normal handling (only the tr/ folder is skipped)`);
    await answer;
  }
  sw.goOffline();
  const page = await sw.dispatch(`${SITE}?lang=tr`);
  assert.equal(await page.text(), `page ${SITE}`, "the redirect target opens from the precache offline");
});

// ---------------------------------------------------------------------------- ?lang= in the game
test("takeLanguageParam: removes only lang, keeps other parameters and OAuth returns byte for byte", () => {
  assert.deepEqual(takeLanguageParam(`${SITE}?lang=tr`), { lang: "tr", cleanUrl: SITE });
  assert.deepEqual(takeLanguageParam(`${SITE}?lang=en`), { lang: "en", cleanUrl: SITE });
  assert.deepEqual(takeLanguageParam(`${SITE}?day=5&lang=tr`), { lang: "tr", cleanUrl: `${SITE}?day=5` });
  assert.deepEqual(takeLanguageParam(`${SITE}?lang=de`), { lang: null, cleanUrl: SITE }, "unknown value: removed, not used");
  assert.deepEqual(takeLanguageParam(`${SITE}?lang=tr&lang=en`), { lang: "tr", cleanUrl: SITE });
  for (const href of [SITE, `${SITE}?language=tr`, `${SITE}?flang=tr`, `${SITE}#lang=tr`, `${SITE}?day=5`, null]) {
    assert.equal(takeLanguageParam(href), null, String(href));
  }

  // PKCE return: ?code=&state= stay, and takeAuthCallback still reads them
  const code = takeLanguageParam(`${SITE}?lang=tr&code=abc-123&state=xyz`);
  assert.deepEqual(code, { lang: "tr", cleanUrl: `${SITE}?code=abc-123&state=xyz` });
  assert.equal(takeAuthCallback(code.cleanUrl).callback.code, "abc-123");
  // implicit return: the #access_token fragment is untouched
  const hash = "#access_token=AT&refresh_token=RT&expires_in=3600&token_type=bearer";
  const tokens = takeLanguageParam(`${SITE}?lang=en${hash}`);
  assert.deepEqual(tokens, { lang: "en", cleanUrl: `${SITE}${hash}` });
  assert.equal(takeAuthCallback(tokens.cleanUrl).callback.refreshToken, "RT");
  // error return: encoding kept exactly as it came
  const raw = "error=server_error&error_code=identity_already_exists&error_description=Identity+is+already%20linked";
  const error = takeLanguageParam(`${SITE}?${raw}&lang=tr`);
  assert.deepEqual(error, { lang: "tr", cleanUrl: `${SITE}?${raw}` });
  assert.equal(takeAuthCallback(error.cleanUrl).callback.code, "identity_already_exists");
  // a lang inside another value or the fragment is not a lang parameter
  assert.deepEqual(takeLanguageParam(`${SITE}?state=lang%3Dtr&lang=tr#x=lang=en`), { lang: "tr", cleanUrl: `${SITE}?state=lang%3Dtr#x=lang=en` });

  assert.equal(languageFromSearch("?lang=tr"), "tr");
  assert.equal(languageFromSearch("?a=1&lang=en"), "en");
  assert.equal(languageFromSearch("?lang=trx"), null);
  assert.equal(languageFromSearch(""), null);
});

test("i18n.init: a ?lang= link wins over the saved choice and the browser, is saved, and is used once only", async () => {
  const storage = createMemoryStorage();
  storage.setItem(LANGUAGE_STORAGE_KEY, "en");
  const warnings = [];
  const instance = createI18n({ storage, navigator: { languages: ["en-US"] }, root: null,
    importDictionary: () => import("../src/i18n/tr.js"), loadItems: async () => ({ version: 1, items: {} }),
    onWarn: (event) => warnings.push(event) });
  const started = instance.init({ urlLanguage: "tr" });
  assert.deepEqual([started.lang, started.source], ["tr", "link"]);
  assert.equal(await started.ready, "tr");
  assert.equal(storage.getItem(LANGUAGE_STORAGE_KEY), "tr", "saved like a Settings choice");
  // the next start reads the saved choice; urlLanguage was not kept
  const again = instance.init({});
  assert.deepEqual([again.lang, again.source], ["tr", "saved"]);
  // ?lang=en on a Turkish browser
  const en = createI18n({ storage: createMemoryStorage(), navigator: { languages: ["tr-TR"] }, root: null });
  assert.deepEqual([en.init({ urlLanguage: "en" }).lang, en.init().source], ["en", "saved"]);
  // junk is ignored (browser rule), and a blocked storage still switches (with a warning)
  const junk = createI18n({ storage: createMemoryStorage(), navigator: { languages: ["en-US"] }, root: null });
  assert.equal(junk.init({ urlLanguage: "de" }).source, "browser");
  const blocked = createI18n({ storage: { getItem: () => null, setItem: () => { throw new Error("blocked"); } },
    navigator: { languages: ["en-US"] }, root: null, importDictionary: () => import("../src/i18n/tr.js"),
    loadItems: async () => ({ version: 1, items: {} }), onWarn: (event) => warnings.push(event) });
  assert.equal(await blocked.init({ urlLanguage: "tr" }).ready, "tr");
  assert.deepEqual(warnings, ["i18n-save-failed"]);
});

test("main.js: the lang parameter is taken off the address before i18n starts and before the OAuth return is read", () => {
  const main = read("src/main.js");
  const take = main.indexOf("const languageLink = takeLanguageParam(window.location.href);");
  const replace = main.indexOf('if (languageLink) window.history.replaceState(window.history.state, "", languageLink.cleanUrl);');
  const init = main.indexOf("const language = i18n.init({\n  urlLanguage: languageLink?.lang ?? null,");
  const auth = main.indexOf("takeAuthCallback(window.location.href)");
  assert.ok(take > 0 && take < replace && replace < init && init < auth, "order: take → replaceState → init → OAuth");
});

/** Run index.html's pre-paint language script. */
function prePaint({ search = "", saved = null, languages = ["en-US"], blocked = false } = {}) {
  const html = read("index.html");
  const script = /<script>\n {4}\/\/ Phase 4B-4: pick the language[\s\S]*?\n {2}<\/script>/.exec(html)[0].replace(/<\/?script>/g, "");
  const attrs = {};
  const writes = [];
  const localStorage = {
    getItem: (key) => { if (blocked) throw new Error("blocked"); return key === "sixup_lang" ? saved : null; },
    setItem: (key, value) => writes.push([key, value]),
  };
  const navigator = { languages, language: languages[0] };
  vm.runInContext(script, vm.createContext({
    window: { localStorage, location: { search } }, navigator,
    document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } },
  }));
  assert.deepEqual(writes, [], "the pre-paint script never saves");
  return attrs.lang;
}

test("index.html pre-paint: ?lang= first (no English flash for a Turkish link), then the saved choice, then the browser", () => {
  assert.equal(prePaint({ search: "?lang=tr" }), "tr");
  assert.equal(prePaint({ search: "?lang=tr", saved: "en" }), "tr");
  assert.equal(prePaint({ search: "?day=4&lang=en", saved: "tr", languages: ["tr-TR"] }), "en");
  assert.equal(prePaint({ search: "?lang=tr", blocked: true }), "tr");
  assert.equal(prePaint({ search: "?lang=de", saved: "tr" }), "tr", "junk falls back to the saved choice");
  assert.equal(prePaint({ search: "?language=tr" }), "en");
  assert.equal(prePaint({ saved: "tr" }), "tr");
  assert.equal(prePaint({ languages: ["tr-TR"] }), "tr");
  assert.equal(prePaint({}), "en");
  assert.ok(read("index.html").includes("/[?&]lang=(en|tr)(?:&|$)/"), "same rule as languageFromSearch()");
  assert.ok(read("src/i18n/index.js").includes("/[?&]lang=(en|tr)(?:&|$)/"));
});

// ---------------------------------------------------------------------------- share links
const manifest = JSON.parse(read("data/manifest.json"));
function finishedView(day = 20) {
  const spec = selectDailyPuzzleSpec(manifest, day);
  const category = JSON.parse(read(manifest.categories.find((c) => c.id === spec.categoryId).file));
  const puzzle = createDayPuzzles({ spec, category }).puzzleFor("hard");
  let state = createGameState(puzzle, { startedAtMs: 1_800_000_000_000, mode: "daily" });
  while (state.status === "playing") {
    state = lockSlot(state, state.slots.findIndex((s) => s.lockState === "unlocked"), 1_800_000_009_000).state;
  }
  return getPublicView(state);
}

test("share links: the Turkish bridge in Türkçe, the game itself in English; an explicit URL still wins", async () => {
  assert.equal(SHARE_URL_TR, BRIDGE);
  assert.equal(shareUrlFor("tr"), BRIDGE);
  assert.equal(shareUrlFor("en"), SHARE_URL);
  assert.equal(shareUrlFor(undefined), SHARE_URL);
  assert.equal(shareUrlDisplayFor("tr"), SHARE_URL_DISPLAY_TR);
  assert.equal(shareUrlDisplayFor("en"), SHARE_URL_DISPLAY);
  assert.equal(SHARE_URL_DISPLAY_TR, "nexxus61.github.io/SixUp/tr");

  const view = finishedView();
  assert.equal(i18n.getLanguage(), "en");
  assert.equal(formatShareText(view).split("\n").at(-1), SHARE_URL);
  assert.equal(buildShareCardModel(view).url, SHARE_URL_DISPLAY);
  await i18n.init({ storage: createMemoryStorage(), navigator: { languages: ["tr-TR"] }, root: null,
    loadItems: async () => ({ version: 1, items: {} }) }).ready;
  try {
    assert.equal(i18n.getLanguage(), "tr");
    const text = formatShareText(view);
    assert.equal(text.split("\n").at(-1), BRIDGE);
    assert.ok(!text.includes(`${SITE}\n`) && !text.endsWith(SITE), "no English link in a Turkish share");
    assert.equal(formatShareText(view, undefined, { dayBest: null }).split("\n").at(-1), BRIDGE, "main.js passes undefined");
    assert.equal(formatShareText(view, "https://example.test/").split("\n").at(-1), "https://example.test/");
    assert.equal(buildShareCardModel(view).url, SHARE_URL_DISPLAY_TR);
  } finally {
    i18n.use("en");
  }
  assert.equal(formatShareText(view).split("\n").at(-1), SHARE_URL, "back in English");
});

test("README: the Turkish section plays and installs through the /tr/ bridge", () => {
  const readme = read("README.md");
  const turkish = /<details>[\s\S]*?<\/details>/.exec(readme)[0];
  assert.ok(turkish.includes("[**▶ Hemen Oyna**](https://nexxus61.github.io/SixUp/tr/)"));
  assert.ok(turkish.includes("[nexxus61.github.io/SixUp/tr](https://nexxus61.github.io/SixUp/tr/)"));
  assert.ok(!/\]\(https:\/\/nexxus61\.github\.io\/SixUp\/\)/.test(turkish), "no English game link left in the Turkish block");
});
