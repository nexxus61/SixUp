// SixUp — language layer (Phase 4B-4): English (default) and Türkçe. Zero dependencies, no build step.
//
// Which language (3 steps, see detectLanguage()):
//   1. a choice the player saved in Settings: localStorage "sixup_lang" = "en" | "tr";
//   2. else the browser's first language (navigator.languages[0], else navigator.language): "tr", "tr-TR", … → "tr",
//      anything else → "en". This automatic choice is never written to storage;
//   3. <html lang="en|tr"> always follows the active language (index.html sets it before the first paint too,
//      with the same rule — keep the two in sync).
// Lazy loading: src/i18n/en.js is the only dictionary in the start-up bundle. src/i18n/tr.js (UI texts) and
// data/i18n/tr.json (card names from Wikidata, scripts/build_i18n_tr.py; fetched by loadTurkishItems() in
// src/data/loader.js, which main.js passes in as `loadItems`) are requested only when Türkçe is active, once
// each, in parallel (main.js starts them next to the day's category file), and kept in memory.
// English players never download either file.
//
// Pure presentation: nothing here touches the engine, the draw, the difficulty or the score. A missing Turkish
// text falls back to English (t()), a missing card name to the card's English label (getItemLabel()).

import EN from "./en.js";

export const LANGUAGES = Object.freeze(["en", "tr"]);
export const DEFAULT_LANGUAGE = "en";
export const LANGUAGE_STORAGE_KEY = "sixup_lang";
export const LANGUAGE_NAMES = Object.freeze({ en: "English", tr: "Türkçe" });
export const LOCALES = Object.freeze({ en: "en-US", tr: "tr-TR" });
/** Categories whose sub-line names a person, a band or a studio: never run through the term list. */
export const NAME_SUB_CATEGORIES = Object.freeze(new Set([
  "albums-year", "books-year", "movies-box-office", "movies-runtime", "movies-year", "paintings-year",
  "video-games-year",
]));

const QID_RE = /^Q[1-9]\d*$/;
const TR_CODE_RE = /^tr(?:[-_]|$)/i;
const SUB_SPLIT_RE = /( · | \/ )/;
const NUM = "(\\d[\\d,]*(?:\\.\\d+)?)";
const DISPLAY_RULES = [
  [new RegExp(`^Atomic #(\\d+)$`), (m) => ["display.atomic", m[1]]],
  [new RegExp(`^${NUM} BCE$`), (m) => ["display.bce", m[1]]],
  [new RegExp(`^${NUM}° ([NS])$`), (m) => [m[2] === "N" ? "display.north" : "display.south", m[1]]],
  [new RegExp(`^\\$${NUM}([MBT]?)$`), (m) => [`display.usd${m[2]}`, m[1]]],
  [new RegExp(`^${NUM} (million|billion|min|seats|episodes|episode)$`), (m) => [`display.${m[2]}`, m[1]]],
];

export const isLanguage = (value) => LANGUAGES.includes(value);

/** "tr" for a Turkish language tag ("tr", "tr-TR", "tr_TR", any case), else "en". */
export function languageFromTag(tag) {
  return typeof tag === "string" && TR_CODE_RE.test(tag.trim()) ? "tr" : "en";
}

/** The browser's preferred language tag: navigator.languages[0], else navigator.language, else "". */
export function browserLanguageTag(nav) {
  try {
    const first = Array.isArray(nav?.languages) ? nav.languages.find((tag) => typeof tag === "string" && tag) : null;
    return first ?? (typeof nav?.language === "string" ? nav.language : "");
  } catch {
    return "";
  }
}

/** The language saved in Settings ("en" | "tr"), or null (nothing saved, junk, or storage blocked). */
export function readSavedLanguage(storage) {
  try {
    const value = storage?.getItem?.(LANGUAGE_STORAGE_KEY);
    return isLanguage(value) ? value : null;
  } catch {
    return null;
  }
}

/** The language a "?lang=en|tr" link asks for ("en" | "tr"), or null. Same rule as index.html's pre-paint script. */
export function languageFromSearch(search) {
  const match = /[?&]lang=(en|tr)(?:&|$)/.exec(typeof search === "string" ? search : "");
  return match ? match[1] : null;
}

const paramKey = (part) => {
  const key = part.split("=")[0].replace(/\+/g, " ");
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
};

/**
 * A "?lang=…" link (the /tr/ share bridge, the legal pages): { lang, cleanUrl }. cleanUrl is the address without
 * its lang parameter(s); every other query parameter and the #fragment stay byte for byte, so an OAuth return
 * (?code=…&state=…, #access_token=…) is left for takeAuthCallback(). lang is "en" | "tr", or null for an unknown
 * value (removed all the same). null when the address has no lang parameter.
 */
export function takeLanguageParam(href) {
  if (typeof href !== "string") return null;
  const hashAt = href.indexOf("#");
  const beforeHash = hashAt === -1 ? href : href.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : href.slice(hashAt);
  const queryAt = beforeHash.indexOf("?");
  if (queryAt === -1) return null;
  const parts = beforeHash.slice(queryAt + 1).split("&");
  const isLang = (part) => paramKey(part) === "lang";
  if (!parts.some(isLang)) return null;
  const query = parts.filter((part) => part !== "" && !isLang(part)).join("&");
  return {
    lang: languageFromSearch(beforeHash.slice(queryAt)),
    cleanUrl: `${beforeHash.slice(0, queryAt)}${query ? `?${query}` : ""}${hash}`,
  };
}

/**
 * A link from the game to privacy.html or terms.html in the game's language. Those pages show English unless
 * "?lang=tr" asks otherwise or Türkçe was saved in Settings, so a Turkish game (saved or detected) passes it on.
 */
export function legalPageHref(href, lang) {
  return lang === "tr" ? `${href}?lang=tr` : href;
}

/**
 * The language to start with: { lang, source: "saved" | "browser" | "default" }. A saved choice always wins;
 * otherwise the browser's first language decides. Never writes anything.
 */
export function detectLanguage({ storage, navigator: nav } = {}) {
  const saved = readSavedLanguage(storage);
  if (saved) return { lang: saved, source: "saved" };
  const tag = browserLanguageTag(nav);
  return tag ? { lang: languageFromTag(tag), source: "browser" } : { lang: DEFAULT_LANGUAGE, source: "default" };
}

/** Fill {name} placeholders (unknown placeholders stay as they are; values are inserted as plain text). */
export function formatTemplate(text, params) {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name) => (params[name] === undefined || params[name] === null
    ? whole : String(params[name])));
}

/** The {placeholder} names of a text, sorted (the en/tr parity test compares them). */
export function placeholdersOf(text) {
  return [...new Set([...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
}

/**
 * A card's name in a translation map: first "categoryId:item.id", then item.id itself when it is a Wikidata QID,
 * else the card's own (English) label. Empty or non-string entries never win.
 * @param {Record<string, string>|null} items data/i18n/tr.json `items`
 * @param {string} categoryId
 * @param {{id: string, label: string}} item
 */
export function lookupItemLabel(items, categoryId, item) {
  const label = item?.label ?? "";
  if (!items || !item || typeof item.id !== "string") return label;
  const scoped = items[`${categoryId}:${item.id}`];
  if (typeof scoped === "string" && scoped.trim()) return scoped;
  if (QID_RE.test(item.id)) {
    const shared = items[item.id];
    if (typeof shared === "string" && shared.trim()) return shared;
  }
  return label;
}

/** A card sub-line with every known term replaced ("Rock · UK" → "Rock · Birleşik Krallık"). */
export function translateSub(terms, sub) {
  if (!terms || typeof sub !== "string" || !sub) return sub;
  return sub.split(SUB_SPLIT_RE).map((part, i) => (i % 2 === 1 ? part : terms[part] ?? part)).join("");
}

/** Swap the separators of an English number for Turkish ones: "1,250.5" → "1.250,5". */
export function trNumber(text) {
  return String(text).replace(/[,.]/g, (c) => (c === "," ? "." : ","));
}

/**
 * The category files' display strings in another language: units and words through the dictionary,
 * numbers with that language's separators ("1,039 m" → "1.039 m", "$8.02B" → "8,02 milyar $", "499 BCE" →
 * "MÖ 499"). English (and anything unknown) comes back unchanged.
 * @param {string} display
 * @param {string} lang
 * @param {(key: string, params: object) => string} translate t() of that language
 */
export function localizeDisplay(display, lang, translate) {
  if (lang === "en" || typeof display !== "string" || !display) return display;
  for (const [pattern, pick] of DISPLAY_RULES) {
    const match = pattern.exec(display);
    if (match) {
      const [key, number] = pick(match);
      return translate(key, { n: trNumber(number) });
    }
  }
  const plain = new RegExp(`^${NUM}(\\s.*)?$`).exec(display);
  return plain ? `${trNumber(plain[1])}${plain[2] ?? ""}` : display;
}

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Only "items" entries that are non-empty strings survive (a broken file gives an empty map). */
export function cleanItemsFile(json) {
  const items = json && typeof json === "object" && json.items && typeof json.items === "object" ? json.items : {};
  const out = {};
  for (const [key, value] of Object.entries(items)) {
    if (typeof value === "string" && value.trim()) out[key] = value;
  }
  return out;
}

/**
 * One language state. The app uses the shared instance `i18n` below; tests create their own.
 * @param {{storage?: Storage|null, navigator?: object, root?: Element|null,
 *          loadItems?: () => Promise<object>,
 *          importDictionary?: (lang: string) => Promise<{default: object, SUB_TERMS?: object}>,
 *          onWarn?: (event: string, detail?: object) => void}} [options]
 *   loadItems: reads data/i18n/tr.json (the app passes loadTurkishItems); without it Türkçe has no card names.
 */
export function createI18n(options = {}) {
  const deps = { ...options };
  const dicts = { en: EN };
  const terms = { en: null };
  let items = null;                    // tr.json items (Türkçe only)
  let lang = DEFAULT_LANGUAGE;
  let ready = false;
  const loads = new Map();
  const listeners = new Set();

  const storage = () => (deps.storage === undefined ? defaultStorage() : deps.storage);
  const root = () => (deps.root === undefined ? globalThis.document?.documentElement ?? null : deps.root);
  const warn = (event, detail) => deps.onWarn?.(event, detail);

  function importDictionary(code) {
    if (deps.importDictionary) return deps.importDictionary(code);
    if (code === "tr") return import("./tr.js");
    return Promise.reject(new Error(`no dictionary for ${code}`));
  }

  async function readItems() {
    try {
      if (typeof deps.loadItems !== "function") throw new Error("no card-name loader");
      return cleanItemsFile(await deps.loadItems());
    } catch (error) {
      warn("i18n-items-failed", { message: error?.message });   // the UI stays Turkish, card names English
      return {};
    }
  }

  /** Load a language's files once (en: nothing to load). Rejects when its UI dictionary cannot be loaded. */
  function load(code) {
    if (!isLanguage(code)) return Promise.reject(new RangeError(`unknown language ${code}`));
    if (dicts[code]) return Promise.resolve();
    if (!loads.has(code)) {
      const job = Promise.all([importDictionary(code), code === "tr" ? readItems() : Promise.resolve(null)])
        .then(([module, map]) => {
          const dict = module?.default;
          if (!dict || typeof dict !== "object") throw new Error(`dictionary ${code} is empty`);
          dicts[code] = dict;
          terms[code] = module.SUB_TERMS ?? null;
          if (code === "tr") items = map ?? {};
        })
        .catch((error) => {
          loads.delete(code);                                   // a later attempt may succeed
          throw error;
        });
      loads.set(code, job);
    }
    return loads.get(code);
  }

  function apply(code) {
    const changed = code !== lang || !ready;
    lang = code;
    ready = true;
    const el = root();
    if (el) {
      el.setAttribute?.("lang", code);
      el.classList?.add?.("i18n-ready");
    }
    if (changed) for (const fn of [...listeners]) fn(code);
  }

  function t(key, params) {
    const own = dicts[lang]?.[key];
    const text = typeof own === "string" ? own : EN[key];
    return formatTemplate(typeof text === "string" ? text : key, params);
  }

  const api = {
    /**
     * Detect the language, set <html lang> and start loading its files. { lang, source, ready: Promise }.
     * urlLanguage: the language of a "?lang=en|tr" link (takeLanguageParam). It wins and is saved like a
     * Settings choice (source "link"); anything else is ignored.
     */
    init(overrides = {}) {
      const { urlLanguage, ...rest } = overrides;                // one start only: never kept in deps
      Object.assign(deps, rest);
      const fromLink = isLanguage(urlLanguage) ? urlLanguage : null;
      if (fromLink) {
        try {
          storage()?.setItem?.(LANGUAGE_STORAGE_KEY, fromLink);
        } catch {
          warn("i18n-save-failed", { lang: fromLink });
        }
      }
      const detected = fromLink ? { lang: fromLink, source: "link" }
        : detectLanguage({ storage: storage(), navigator: deps.navigator ?? globalThis.navigator });
      root()?.setAttribute?.("lang", detected.lang);
      const done = detected.lang === DEFAULT_LANGUAGE
        ? Promise.resolve().then(() => apply(DEFAULT_LANGUAGE))
        : load(detected.lang).then(() => apply(detected.lang)).catch((error) => {
          warn("i18n-load-failed", { lang: detected.lang, message: error?.message });
          apply(DEFAULT_LANGUAGE);                               // never leave the page half translated
        });
      return { ...detected, ready: done.then(() => lang) };
    },
    /**
     * Settings: switch language now and remember the choice (the only place "sixup_lang" is written).
     * Resolves with the active language; rejects (nothing changes) when Türkçe cannot be loaded.
     */
    async setLanguage(code, { save = true } = {}) {
      await load(code);
      if (save) {
        try {
          storage()?.setItem?.(LANGUAGE_STORAGE_KEY, code);
        } catch {
          warn("i18n-save-failed", { lang: code });
        }
      }
      apply(code);
      return code;
    },
    /** Make an already loaded language active without saving it (tests). */
    use(code) {
      if (!dicts[code]) throw new Error(`language ${code} is not loaded`);
      apply(code);
    },
    load,
    getLanguage: () => lang,
    isReady: () => ready,
    locale: () => LOCALES[lang],
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    t,
    /** t() of key.one / key.other by count n ({n} is filled in). */
    tn(key, n, params = {}) {
      return t(`${key}.${n === 1 ? "one" : "other"}`, { ...params, n });
    },
    has: (key) => typeof (dicts[lang]?.[key] ?? EN[key]) === "string",
    /** Upper case with the language's rules (Turkish: i → İ). */
    upper: (text) => String(text).toLocaleUpperCase(LOCALES[lang]),
    compare: (a, b) => String(a).localeCompare(String(b), LOCALES[lang]),
    levelName: (level) => t(`level.${["easy", "medium", "hard"].includes(level) ? level : "classic"}`),
    levelUpper: (level) => api.upper(api.levelName(level)),
    percent: (n) => t("number.percent", { n }),
    month: (index) => t(`month.${index}`),
    /** A category text in the active language: "title" | "prompt" | "asc" | "desc"; English = the data file's. */
    category(categoryId, field, fallback) {
      if (lang === DEFAULT_LANGUAGE) return fallback;
      const text = dicts[lang]?.[`cat.${categoryId}.${field}`];
      return typeof text === "string" ? text : fallback;
    },
    getItemLabel: (categoryId, item) => (lang === DEFAULT_LANGUAGE ? item?.label ?? "" : lookupItemLabel(items, categoryId, item)),
    itemSub(categoryId, sub) {
      if (lang === DEFAULT_LANGUAGE || NAME_SUB_CATEGORIES.has(categoryId)) return sub;
      return translateSub(terms[lang], sub);
    },
    display: (text) => localizeDisplay(text, lang, t),
    /** The loaded card-name map (Türkçe), for tests and diagnostics. */
    itemsMap: () => items,
  };
  return api;
}

/** The app's shared language state. */
export const i18n = createI18n();
export const t = (key, params) => i18n.t(key, params);
export const tn = (key, n, params) => i18n.tn(key, n, params);
export const getLanguage = () => i18n.getLanguage();
export const getItemLabel = (categoryId, item) => i18n.getItemLabel(categoryId, item);
