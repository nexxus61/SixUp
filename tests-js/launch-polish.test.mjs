// SixUp — launch polish: Open Graph / Twitter share previews (icons/og-card.png), the bilingual EN | TR legal
// pages (privacy.html, terms.html) and the player-first README. No DOM and no network: the pages' own language
// scripts run in a vm sandbox against a tiny fake document built from their HTML.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { LANGUAGE_STORAGE_KEY, legalPageHref } from "../src/i18n/index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const SITE = "https://nexxus61.github.io/SixUp/";
const OG_IMAGE = `${SITE}icons/og-card.png`;
const LEGAL = ["privacy.html", "terms.html"];

const head = (html) => /<head>([\s\S]*?)<\/head>/.exec(html)[1];
/** content of <meta property|name="key">, or undefined; fails when the tag is there twice */
function meta(html, key) {
  const found = [...head(html).matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)">/g)].filter((m) => m[1] === key);
  assert.ok(found.length <= 1, `${key} appears ${found.length} times`);
  return found[0]?.[2];
}
const visibleText = (html) => html.replace(/<script>[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

// ---------------------------------------------------------------------------- og-card.png
function pngChunks(buf) {
  const chunks = [];
  for (let at = 8; at < buf.length;) {
    const length = buf.readUInt32BE(at);
    chunks.push(buf.toString("ascii", at + 4, at + 8));
    at += 12 + length;
  }
  return chunks;
}

test("og-card.png: 1200 × 630 PNG, opaque, well under 300 KB (WhatsApp previews)", () => {
  const file = join(ROOT, "icons", "og-card.png");
  const buf = readFileSync(file);
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "PNG signature");
  assert.deepEqual([buf.readUInt32BE(16), buf.readUInt32BE(20)], [1200, 630]);
  assert.ok(![4, 6].includes(buf[25]), "no alpha channel");
  const chunks = pngChunks(buf);
  assert.equal(chunks[0], "IHDR");
  assert.equal(chunks.at(-1), "IEND", "complete file");
  assert.ok(!chunks.includes("tRNS"), "no transparent palette entries");
  const size = statSync(file).size;
  assert.ok(size < 300 * 1024, `og-card.png is ${size} bytes`);
  assert.ok(size > 20 * 1024, "a real picture, not a placeholder");
});

test("sw.js: og-card.png is not precached (lean install); the legal pages are", () => {
  const source = read("sw.js");
  const shell = [...(/const SHELL = \[([\s\S]*?)\];/.exec(source)[1]).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(!source.includes("og-card"), "og-card.png stays out of sw.js");
  assert.ok(shell.includes("./privacy.html") && shell.includes("./terms.html"));
  assert.ok(!shell.some((path) => /README|\.md$/i.test(path)));
});

// ---------------------------------------------------------------------------- Open Graph / Twitter
test("index.html: canonical URL, description and full Open Graph / Twitter Card tags", () => {
  const html = read("index.html");
  assert.ok(head(html).includes(`<link rel="canonical" href="${SITE}">`));
  const description = meta(html, "description");
  assert.ok(description && description.length >= 70 && description.length <= 170, description);
  assert.equal(meta(html, "og:type"), "website");
  assert.equal(meta(html, "og:site_name"), "SixUp");
  assert.equal(meta(html, "og:url"), SITE);
  assert.equal(meta(html, "og:title"), "SixUp — Daily 6-Card Ranking Trivia");
  assert.ok(meta(html, "og:description")?.length > 40);
  assert.equal(meta(html, "og:image"), OG_IMAGE);
  assert.equal(meta(html, "og:image:type"), "image/png");
  assert.equal(meta(html, "og:image:width"), "1200");
  assert.equal(meta(html, "og:image:height"), "630");
  assert.ok(meta(html, "og:image:alt")?.includes("SixUp"));
  assert.equal(meta(html, "og:locale"), "en_US");
  assert.equal(meta(html, "og:locale:alternate"), "tr_TR");
  assert.equal(meta(html, "twitter:card"), "summary_large_image");
  assert.equal(meta(html, "twitter:title"), meta(html, "og:title"));
  assert.equal(meta(html, "twitter:description"), meta(html, "og:description"));
  assert.equal(meta(html, "twitter:image"), OG_IMAGE);
  assert.equal(meta(html, "twitter:image:alt"), meta(html, "og:image:alt"));
  // the Search Console tag and the app title are untouched
  assert.ok(head(html).includes('<meta name="google-site-verification" content="HyFhPjQSTj5msNh8HRMxkGmgcs8P3PNdGSpzkG2JXMc" />'));
  assert.match(html, /<title>SixUp — Daily Sorting Puzzle<\/title>/);
});

test("privacy.html / terms.html: canonical + Open Graph / Twitter tags that reuse og-card.png", () => {
  for (const page of LEGAL) {
    const html = read(page);
    const title = /<title>([^<]+)<\/title>/.exec(html)[1];
    assert.ok(head(html).includes(`<link rel="canonical" href="${SITE}${page}">`), page);
    assert.equal(meta(html, "og:type"), "website", page);
    assert.equal(meta(html, "og:site_name"), "SixUp", page);
    assert.equal(meta(html, "og:url"), `${SITE}${page}`, page);
    assert.equal(meta(html, "og:title"), title, page);
    assert.ok(meta(html, "og:description")?.length > 40, page);
    assert.equal(meta(html, "og:image"), OG_IMAGE, page);
    assert.equal(meta(html, "og:image:width"), "1200", page);
    assert.equal(meta(html, "og:image:height"), "630", page);
    assert.equal(meta(html, "twitter:card"), "summary_large_image", page);
    assert.equal(meta(html, "twitter:title"), title, page);
    assert.equal(meta(html, "twitter:image"), OG_IMAGE, page);
  }
});

test("absolute URLs in meta / canonical tags point only at the published game, and its files exist", () => {
  for (const page of ["index.html", ...LEGAL]) {
    const tags = [...head(read(page)).matchAll(/<(?:meta|link) [^>]*>/g)].map((m) => m[0]);
    for (const tag of tags) {
      for (const [, url] of tag.matchAll(/(?:content|href)="(https?:\/\/[^"]+)"/g)) {
        assert.ok(url.startsWith(SITE), `${page}: ${url}`);
        const local = url.slice(SITE.length) || "index.html";
        assert.ok(existsSync(join(ROOT, local)), `${page}: ${url} → missing ${local}`);
      }
    }
  }
});

// ---------------------------------------------------------------------------- bilingual legal pages
/** The English and Turkish documents of a legal page. */
function blocks(html) {
  const en = /<div class="doc" id="en" lang="en" data-lang-block="en" data-title="([^"]+)">([\s\S]*?)\n      <\/div>\n/.exec(html);
  const tr = /<div class="doc" id="tr" lang="tr" data-lang-block="tr" data-title="([^"]+)">([\s\S]*?)\n      <\/div>\n/.exec(html);
  assert.ok(en && tr, "both language blocks");
  return { en: { title: en[1], html: en[2], at: en.index }, tr: { title: tr[1], html: tr[2], at: tr.index } };
}
const count = (html, re) => (html.match(re) ?? []).length;

test("legal pages: English is the static default, readable with JavaScript off; a full Turkish text follows", () => {
  for (const page of LEGAL) {
    const html = read(page);
    const { en, tr } = blocks(html);
    assert.match(html, /<html lang="en">/, page);
    assert.ok(en.at < tr.at, `${page}: English first`);
    assert.equal(en.title, /<title>([^<]+)<\/title>/.exec(html)[1], `${page}: static <title> is the English one`);
    // nothing hides a block in the static HTML: only the <head> script's data-doc-lang does
    for (const block of [en, tr]) assert.doesNotMatch(html.slice(block.at, block.at + 200), /\shidden\b|style=/, page);
    assert.doesNotMatch(html, /<html[^>]*data-doc-lang/, `${page}: no static data-doc-lang`);
    assert.ok(html.includes('html[data-doc-lang="en"] [data-lang-block="tr"],\n    html[data-doc-lang="tr"] [data-lang-block="en"] { display: none; }'), page);
    assert.ok(!html.includes("Türkçe özet"), `${page}: the short summary is gone`);
    // every section, sub-heading, list item and paragraph is translated (same structure, same outside links)
    for (const [name, re] of [["sections", /<section /g], ["h2", /<h2 /g], ["h3", /<h3>/g], ["li", /<li>/g], ["strong", /<strong>/g]]) {
      assert.equal(count(tr.html, re), count(en.html, re), `${page}: ${name}`);
    }
    assert.equal(count(tr.html, /<p[ >]/g), count(en.html, /<p[ >]/g) + 1, `${page}: paragraphs (+ the translation note)`);
    const links = (block) => [...block.html.matchAll(/href="([^"?]+)/g)].map((m) => m[1]).sort();
    assert.deepEqual(links(tr), links(en), `${page}: same links`);
    assert.match(tr.html, /İngilizce metin esas alınır/, `${page}: translation note`);
    // unique ids across both blocks, and every aria-labelledby points at one of them
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${page}: unique ids`);
    for (const [, ref] of html.matchAll(/aria-labelledby="([^"]+)"/g)) assert.ok(ids.includes(ref), `${page}: ${ref}`);
  }
});

test("privacy.html: the Turkish text carries every clause (data, Limited Use, 30 days, under 13, GDPR / KVKK)", () => {
  const { tr } = blocks(read("privacy.html"));
  const text = visibleText(tr.html);
  for (const phrase of [
    "Gizlilik Politikası", "Yürürlük tarihi: 21 Aralık 2026", "localStorage", "Anonim misafir oturum kimliği",
    "isteğe bağlı takma ad", "günlük skorları", "telemetry_v2", "openid", "email", "profile", "e-posta adresi",
    "temel profil bilgileriniz", "Gmail", "Teknik veriler", "Cihazlar arası skor senkronizasyonu", "Liderlik tabloları",
    "Oyun zorluğu kalibrasyonu", "asla satılmaz, kiralanmaz veya paylaşılmaz", "Google API Hizmetleri Kullanıcı Verileri Politikası",
    "Sınırlı Kullanım (Limited Use)", "Supabase", "Google OAuth", "GitHub Pages", "satır düzeyinde güvenlik", "HTTPS",
    "Çıkış yapma", "Yerel verileri temizleme", "Google erişimini iptal etme", "Hesabın ve tüm bulut verilerinin silinmesi",
    "30 gün içinde", "GDPR", "KVKK", "13 yaşından küçük", "Kullanım Koşulları",
  ]) assert.ok(text.includes(phrase), `Turkish privacy policy mentions: ${phrase}`);
  assert.ok(tr.html.includes('href="mailto:sametkadioglu1504@gmail.com?subject=SixUp%20veri%20silme%20talebi"'));
  assert.equal(tr.title, "Gizlilik Politikası — SixUp");
});

test("terms.html: the Turkish text carries every clause (as is, guardian, fair play, CC0, liability, contact)", () => {
  const { tr } = blocks(read("terms.html"));
  const text = visibleText(tr.html);
  for (const phrase of [
    "Kullanım Koşulları", "Kabul ve uygunluk", "13 yaşından küçük", "ebeveyninizin veya vasinizin izniyle",
    "“olduğu gibi” ve “mevcut olduğu şekliyle”", "Kesintisiz çalışma garantisi yoktur", "Verilerin kalıcılığı garanti edilmez",
    "Hata Bildir / Fikir Öner", "sorumlu değildir", "feragat edilemeyen", "Misafir oturumları", "Google ile giriş (isteğe bağlı)",
    "Sorumluluğunuz", "sıfırlanabilir veya gizlenebilir", "botlar, otomatik betikler", "sunucu tarafında doğrulanır",
    "Günlük, Haftalık ve Aylık liderlik tablolarından kaldırılabilir", "geliştiriciye aittir", "Wikidata", "Wikipedia", "CC0",
    "zamanla güncellenebilir", "İletişim", "Gizlilik Politikası",
  ]) assert.ok(text.includes(phrase), `Turkish terms mention: ${phrase}`);
  assert.ok(tr.html.includes('href="mailto:sametkadioglu1504@gmail.com"'));
  assert.equal(tr.title, "Kullanım Koşulları — SixUp");
});

test("legal pages: identical theme + language scripts, styles, header switch and switcher script", () => {
  const [privacy, terms] = LEGAL.map(read);
  const shell = (page) => /<script>[\s\S]*?<\/style>/.exec(page)[0];
  const header = (page) => /<header class="top">[\s\S]*?<\/header>/.exec(page)[0];
  const switcher = (page) => /<script>\n {4}\/\/ EN \| TR switch[\s\S]*?<\/script>/.exec(page)[0];
  assert.equal(shell(terms), shell(privacy));
  assert.equal(header(terms), header(privacy));
  assert.equal(switcher(terms), switcher(privacy));
  const nav = /<nav class="lang-switch" aria-label="Language \/ Dil">([\s\S]*?)<\/nav>/.exec(header(privacy))[1];
  assert.match(nav, /<a class="lang-switch__opt" href="#en" hreflang="en" lang="en" title="English" data-lang-opt="en" aria-current="true">EN<\/a>/);
  assert.match(nav, /<a class="lang-switch__opt" href="#tr" hreflang="tr" lang="tr" title="Türkçe" data-lang-opt="tr">TR<\/a>/);
  assert.ok(shell(privacy).includes('.lang-switch__opt[aria-current="true"] { color: var(--on-accent); background: var(--accent); }'));
  // the language script reads the app's own key and never guesses from the browser
  const langScript = /<script>\n {4}\/\/ Language of this page[\s\S]*?<\/script>/.exec(privacy)[0];
  assert.ok(langScript.includes(`localStorage.getItem("${LANGUAGE_STORAGE_KEY}")`));
  assert.doesNotMatch(langScript, /navigator|setItem/);
  assert.ok(switcher(privacy).includes(`var KEY = "${LANGUAGE_STORAGE_KEY}";`));
  // each page links the other one, and the links follow the language
  assert.ok(privacy.includes('<a href="./terms.html" data-lang-link="./terms.html" data-tr="Kullanım Koşulları">Terms of Service</a>'));
  assert.ok(terms.includes('<a href="./privacy.html" data-lang-link="./privacy.html" data-tr="Gizlilik Politikası">Privacy Policy</a>'));
});

// ---- a tiny fake DOM, built from the page's own markup
class FakeElement {
  constructor(tag, attrs, text) {
    this.tagName = tag;
    this.attrs = new Map(Object.entries(attrs));
    this.textContent = text;
    this.listeners = {};
  }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  removeAttribute(name) { this.attrs.delete(name); }
  hasAttribute(name) { return this.attrs.has(name); }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  click() {
    const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    this.listeners.click?.call(this, event);
    return event;
  }
}

function parseElements(body) {
  const elements = [];
  for (const [, tag, attrText, text] of body.matchAll(/<([a-z][a-z0-9]*)\s([^>]*)>([^<]*)/g)) {
    const attrs = Object.fromEntries([...attrText.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], m[2] ?? ""]));
    elements.push(new FakeElement(tag, attrs, text));
  }
  return elements;
}

function fakeStorage(initial = {}, { blockRead = false, blockWrite = false } = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem(key) { if (blockRead) throw new Error("blocked"); return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { if (blockWrite) throw new Error("blocked"); map.set(key, String(value)); },
  };
}

/** Run the page's <head> language script and its EN | TR switcher, as a browser would. */
function openPage(page, { search = "", storage = fakeStorage(), languages = ["en-US"] } = {}) {
  const html = read(page);
  const body = /<body>([\s\S]*)<\/body>/.exec(html)[1];
  const elements = parseElements(body);
  const root = new FakeElement("html", { lang: "en" }, "");
  const select = (selector) => {
    const exact = /^\[([\w-]+)="([^"]*)"\]$/.exec(selector);
    if (exact) return elements.filter((el) => el.getAttribute(exact[1]) === exact[2]);
    const has = /^\[([\w-]+)\]$/.exec(selector);
    if (has) return elements.filter((el) => el.hasAttribute(has[1]));
    throw new Error(`unsupported selector ${selector}`);
  };
  const document = {
    documentElement: root,
    title: /<title>([^<]+)<\/title>/.exec(html)[1],
    querySelectorAll: select,
    querySelector: (selector) => select(selector)[0] ?? null,
  };
  const location = { href: `${SITE}${page}${search}`, search };
  const history = {
    calls: [],
    replaceState(state, title, url) {
      this.calls.push(url);
      location.href = url;
      location.search = new URL(url).search;
    },
  };
  const window = { location, history, localStorage: storage, navigator: { languages, language: languages[0] } };
  const context = vm.createContext({ window, document, navigator: window.navigator, URL, URLSearchParams });
  const langScript = /<script>\n {4}\/\/ Language of this page[\s\S]*?\n {2}<\/script>/.exec(html)[0].replace(/<\/?script>/g, "");
  const switcher = /<script>\n {4}\/\/ EN \| TR switch[\s\S]*?\n {2}<\/script>/.exec(html)[0].replace(/<\/?script>/g, "");
  vm.runInContext(langScript, context);
  const firstPaint = root.getAttribute("data-doc-lang");                 // what the CSS shows before the body exists
  vm.runInContext(switcher, context);
  const byText = (text) => elements.find((el) => el.textContent === text);
  return {
    firstPaint, root, document, storage, history, location, elements,
    lang: () => root.getAttribute("lang"),
    shown: () => root.getAttribute("data-doc-lang"),
    option: (code) => elements.find((el) => el.getAttribute("data-lang-opt") === code),
    current: () => elements.filter((el) => el.getAttribute("aria-current") === "true").map((el) => el.getAttribute("data-lang-opt")),
    langLinks: () => elements.filter((el) => el.hasAttribute("data-lang-link")).map((el) => el.getAttribute("href")),
    byText,
  };
}

test("legal pages: English by default — no saved language, a Turkish browser and storage blocked change nothing", () => {
  for (const page of LEGAL) {
    for (const options of [{}, { languages: ["tr-TR", "tr"] }, { storage: fakeStorage({}, { blockRead: true }) },
      { storage: fakeStorage({ [LANGUAGE_STORAGE_KEY]: "de" }) }, { search: "?lang=de" }]) {
      const view = openPage(page, options);
      assert.equal(view.firstPaint, "en", page);
      assert.equal(view.lang(), "en", page);
      assert.equal(view.shown(), "en", page);
      assert.deepEqual(view.current(), ["en"], page);
      assert.ok(view.document.title.endsWith("— SixUp") && !/Gizlilik|Koşulları/.test(view.document.title), page);
      assert.ok(view.byText("Back to the game"), `${page}: English header`);
      assert.deepEqual(view.history.calls, [], `${page}: nothing rewritten`);
      assert.equal(view.storage.map.get?.(LANGUAGE_STORAGE_KEY) ?? null, options.storage?.map?.get(LANGUAGE_STORAGE_KEY) ?? null,
        `${page}: never saves on its own`);
    }
  }
});

test("legal pages: Türkçe when the player chose it in SixUp (sixup_lang) or the link asks with ?lang=tr", () => {
  const titles = { "privacy.html": "Gizlilik Politikası — SixUp", "terms.html": "Kullanım Koşulları — SixUp" };
  const other = { "privacy.html": "./terms.html", "terms.html": "./privacy.html" };
  for (const page of LEGAL) {
    for (const options of [{ storage: fakeStorage({ [LANGUAGE_STORAGE_KEY]: "tr" }) }, { search: "?lang=tr" },
      { search: "?lang=tr", storage: fakeStorage({ [LANGUAGE_STORAGE_KEY]: "en" }) }]) {
      const view = openPage(page, options);
      assert.equal(view.firstPaint, "tr", `${page}: Turkish before the first paint`);
      assert.equal(view.lang(), "tr");
      assert.equal(view.document.title, titles[page]);
      assert.deepEqual(view.current(), ["tr"]);
      assert.ok(view.byText("Oyuna dön"), `${page}: Turkish header`);
      assert.ok(view.langLinks().every((href) => href === `${other[page]}?lang=tr`), view.langLinks().join());
      assert.deepEqual(view.history.calls, [], "the page does not save or rewrite on load");
    }
    // ?lang=en wins over a saved Türkçe
    const english = openPage(page, { search: "?lang=en", storage: fakeStorage({ [LANGUAGE_STORAGE_KEY]: "tr" }) });
    assert.equal(english.shown(), "en");
    assert.ok(english.langLinks().every((href) => href === `${other[page]}?lang=en`));
  }
});

test("legal pages: EN | TR clicks switch text, <html lang>, <title> and save the choice for the game", () => {
  for (const page of LEGAL) {
    const view = openPage(page);
    const english = view.document.title;
    const event = view.option("tr").click();
    assert.equal(event.defaultPrevented, true, "no jump to #tr with JavaScript on");
    assert.equal(view.lang(), "tr");
    assert.equal(view.shown(), "tr");
    assert.match(view.document.title, /^(Gizlilik Politikası|Kullanım Koşulları) — SixUp$/);
    assert.deepEqual(view.current(), ["tr"]);
    assert.equal(view.storage.map.get(LANGUAGE_STORAGE_KEY), "tr", "saved under the app's own key");
    assert.ok(view.byText("Oyuna dön") && !view.byText("Back to the game"));
    view.option("en").click();
    assert.equal(view.lang(), "en");
    assert.equal(view.document.title, english);
    assert.equal(view.storage.map.get(LANGUAGE_STORAGE_KEY), "en");
    assert.ok(view.byText("Back to the game"));
    assert.deepEqual(view.history.calls, [], "a plain URL stays as it is");

    // a ?lang= in the address is dropped once the choice is saved (a reload keeps the saved language)
    const linked = openPage(page, { search: "?lang=tr" });
    linked.option("en").click();
    assert.deepEqual(linked.history.calls, [`${SITE}${page}`]);
    assert.equal(linked.storage.map.get(LANGUAGE_STORAGE_KEY), "en");

    // storage blocked: the choice rides in the address instead
    const blocked = openPage(page, { storage: fakeStorage({}, { blockWrite: true }) });
    blocked.option("tr").click();
    assert.equal(blocked.shown(), "tr");
    assert.deepEqual(blocked.history.calls, [`${SITE}${page}?lang=tr`]);
  }
});

test("game → legal pages: links carry ?lang=tr in Türkçe and stay plain in English", () => {
  assert.equal(legalPageHref("./privacy.html", "tr"), "./privacy.html?lang=tr");
  assert.equal(legalPageHref("./terms.html", "tr"), "./terms.html?lang=tr");
  assert.equal(legalPageHref("./privacy.html", "en"), "./privacy.html");
  assert.equal(legalPageHref("./terms.html", undefined), "./terms.html");
});

test("sw.js: a legal page opened with ?lang=tr is served from the precache offline", async () => {
  const pages = new Map();
  const listeners = {};
  const caches = new Map();
  const open = async (name) => {
    if (!caches.has(name)) caches.set(name, new Map());
    const cache = caches.get(name);
    return {
      put: async (req, res) => { cache.set(typeof req === "string" ? req : req.url, res); },
      match: async (req) => cache.get(typeof req === "string" ? req : req.url),
      add: async (req) => { cache.set(req.url, await sandbox.fetch(req)); },
    };
  };
  let online = true;
  const sandbox = {
    self: { location: new URL(`${SITE}sw.js`), registration: { scope: SITE }, addEventListener: (t, fn) => { listeners[t] = fn; },
      skipWaiting: async () => {}, clients: { claim: async () => {} } },
    caches: { open, keys: async () => [...caches.keys()], delete: async (n) => caches.delete(n),
      match: async (req) => { for (const c of caches.values()) { const r = c.get(typeof req === "string" ? req : req.url); if (r) return r; } return undefined; } },
    URL, URLSearchParams, Request, Response, Promise,
    fetch: async (req) => {
      if (!online) throw new TypeError("offline");
      const url = typeof req === "string" ? req : req.url;
      pages.set(url, true);
      if (url.endsWith("data/manifest.json")) return new Response("{}", { status: 200 });
      return new Response(`page ${url}`, { status: 200 });
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(read("sw.js"), sandbox);
  let done;
  listeners.install({ waitUntil: (p) => { done = p; } });
  await done;
  assert.ok(!pages.has(OG_IMAGE), "the share card is never downloaded by the install");
  online = false;
  for (const page of LEGAL) {
    let response;
    listeners.fetch({ request: { url: `${SITE}${page}?lang=tr`, method: "GET", mode: "navigate", headers: new Headers() },
      respondWith: (p) => { response = p; } });
    assert.equal(await (await response).text(), `page ${SITE}${page}`, page);
  }
});

// ---------------------------------------------------------------------------- README
test("README: player-first header, install steps, Turkish details block and the development docs", () => {
  const readme = read("README.md");
  const top = readme.slice(0, readme.indexOf("## Development"));
  assert.ok(readme.includes("## Development"), "developer documentation kept in its own section");
  assert.ok(top.includes("icons/og-card.png"), "visual header");
  assert.ok(top.includes('<a href="https://nexxus61.github.io/SixUp/"><strong>▶ Play SixUp Now</strong></a>'), "Play link in the header");
  assert.ok(top.includes("[**▶ Play SixUp Now**](https://nexxus61.github.io/SixUp/)"), "Play link in the overview");
  for (const phrase of ["Easy", "Medium", "Hard", "Blind Mode", "Daily", "Weekly", "Monthly", "Google", "Turkish",
    "Offline-ready app (PWA)", "Install as an App (Add to Home Screen)", "iPhone & iPad", "Android", "Desktop", "Add to Home Screen",
    "Install app"]) assert.ok(top.includes(phrase), `README top mentions: ${phrase}`);
  assert.match(readme, /<details>\s*<summary><strong>🇹🇷 Türkçe Bilgi ve Kurulum<\/strong><\/summary>[\s\S]*?Ana Ekrana Ekle[\s\S]*?<\/details>/);
  // every local file, folder or image the README points at exists
  const targets = [...readme.matchAll(/\]\((?!https?:|mailto:|#)([^)\s]+)\)/g), ...readme.matchAll(/(?:src|href)="(?!https?:|mailto:|#)([^"]+)"/g)]
    .map((m) => m[1]);
  assert.ok(targets.length > 10 && targets.includes("icons/og-card.png"));
  for (const target of targets) assert.ok(existsSync(join(ROOT, target.split("#")[0])), `README link: ${target}`);
  // the in-page links reach a heading or an anchor
  for (const anchor of ["#how-to-play", "#install-as-an-app-add-to-home-screen", "#turkce"]) assert.ok(readme.includes(`href="${anchor}"`), anchor);
  assert.ok(readme.includes('<a name="turkce"></a>') && readme.includes("## How to play") && readme.includes("## Install as an App (Add to Home Screen)"));
  for (const doc of ["docs/game-rules.md", "docs/supabase-setup.md", "CLAUDE.md"]) assert.ok(readme.includes(doc), doc);
});
