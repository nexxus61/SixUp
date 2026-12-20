// SixUp 4B-4 tests — English / Türkçe: dictionary parity (keys, {placeholders}, markup), the 31 category texts,
// language detection (saved choice > browser language > English; automatic choice never saved), lazy loading
// (English loads nothing, Türkçe its two files once and in parallel), fallbacks (missing text → English, missing
// card name → English label), Turkish numbers / units / labels, the share card in Turkish, data/i18n/tr.json,
// and that the language never changes the day's cards, levels or scores. No DOM and no network.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  createGameState, DIFFICULTY_LEVELS, getPublicView, lockSlot, selectDailyPuzzleSpec, swapSlots,
} from "../src/engine/index.js";
import { createDayPuzzles, TR_ITEMS_PATH } from "../src/data/loader.js";
import EN from "../src/i18n/en.js";
import TR, { SUB_TERMS } from "../src/i18n/tr.js";
import {
  cleanItemsFile, createI18n, detectLanguage, i18n, LANGUAGE_STORAGE_KEY, languageFromTag, localizeDisplay,
  lookupItemLabel, placeholdersOf, translateSub,
} from "../src/i18n/index.js";
import { createMemoryStorage, serializeGameState } from "../src/storage/localStore.js";
import {
  cardLabel, cardSub, difficultyBadgeText, localSortLabel, localTitle, multiplierEquationText, playLevelText,
  scoreBreakdownText, upToText,
} from "../src/ui/labels.js";
import { buildShareCardModel, drawShareCard, formatShareText } from "../src/ui/shareCard.js";
import { validateRestoreInput } from "../src/ui/settingsDrawer.js";
import { warningText } from "../src/ui/warningState.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T0 = 1_800_000_000_000;
const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
const categories = new Map(manifest.categories.map((c) => [c.id, JSON.parse(readFileSync(join(ROOT, c.file), "utf8"))]));
const specOf = (day) => selectDailyPuzzleSpec(manifest, day);
const dayPuzzles = (day) => createDayPuzzles({ spec: specOf(day), category: categories.get(specOf(day).categoryId) });

const tags = (text) => [...String(text).matchAll(/<\/?([a-z]+)/g)].map((m) => m[0]).sort();
const trNavigator = { languages: ["tr-TR", "en-US"], language: "tr-TR" };
const enNavigator = { languages: ["en-US"], language: "en-US" };

/** A test i18n whose Türkçe loads are counted (and can be held back to check they run in parallel). */
function countingI18n({ storage = createMemoryStorage(), navigator = enNavigator, items = { version: 1, items: {} },
                        failDictionary = false, failItems = false } = {}) {
  const calls = { dictionary: 0, items: 0, warnings: [] };
  const instance = createI18n({
    storage, navigator, root: null,
    importDictionary: async (code) => {
      calls.dictionary += 1;
      if (failDictionary) throw new Error("offline");
      assert.equal(code, "tr");
      return import("../src/i18n/tr.js");
    },
    loadItems: async () => {
      calls.items += 1;
      if (failItems) throw new Error("HTTP 404");
      return items;
    },
    onWarn: (event, detail) => calls.warnings.push({ event, detail }),
  });
  return { instance, calls, storage };
}

// ---------------------------------------------------------------- dictionaries
test("dictionaries: same keys, same {placeholders}, same markup, nothing empty", () => {
  assert.deepEqual(Object.keys(TR).sort(), Object.keys(EN).sort(), "en.js and tr.js have the same keys");
  for (const [key, en] of Object.entries(EN)) {
    const tr = TR[key];
    assert.equal(typeof en, "string", key);
    assert.equal(typeof tr, "string", key);
    assert.ok(en.trim() || key.endsWith(".pts") || key === "share.practice", `en ${key} is empty`);
    assert.ok(tr.trim() || key.endsWith(".pts"), `tr ${key} is empty`);
    assert.deepEqual(placeholdersOf(tr), placeholdersOf(en), `placeholders of ${key}`);
    if (key.endsWith(".html")) assert.deepEqual(tags(tr), tags(en), `markup of ${key}`);
    else assert.doesNotMatch(tr, /<[a-z/]/i, `${key} is plain text`);
  }
  assert.ok(Object.keys(EN).length > 300);
});

test("dictionaries: the 31 categories — English equals the data files, every one has a Turkish title", () => {
  assert.equal(manifest.categories.length, 31);
  for (const [id, data] of categories) {
    assert.equal(EN[`cat.${id}.title`], data.title, `${id} title`);
    assert.equal(EN[`cat.${id}.prompt`], data.prompt, `${id} prompt`);
    assert.equal(EN[`cat.${id}.asc`], data.directions.asc, `${id} asc`);
    assert.equal(EN[`cat.${id}.desc`], data.directions.desc, `${id} desc`);
    for (const field of ["title", "prompt", "asc", "desc"]) {
      assert.ok(TR[`cat.${id}.${field}`]?.trim(), `${id} ${field} in Turkish`);
    }
    assert.notEqual(TR[`cat.${id}.title`], data.title, `${id} title is translated`);
    assert.match(TR[`cat.${id}.asc`], / → /, `${id} asc keeps the "Top → Bottom" form`);
    assert.match(TR[`cat.${id}.desc`], / → /, `${id} desc keeps the "Top → Bottom" form`);
  }
  assert.equal(Object.keys(EN).filter((k) => k.startsWith("cat.")).length, 31 * 4);
});

test("dictionaries: the required Turkish wording", () => {
  assert.equal(TR["level.easy"], "Kolay");
  assert.equal(TR["level.medium"], "Orta");
  assert.equal(TR["level.hard"], "Zor");
  assert.equal(TR["settings.language"], "Language / Dil");
  assert.equal(EN["settings.language"], "Language / Dil");
  for (const [key, value] of Object.entries(SUB_TERMS)) {
    assert.ok(typeof value === "string" && value.trim(), `SUB_TERMS ${key}`);
  }
});

// ---------------------------------------------------------------- detection
test("detection: saved choice > browser language > English; tr, tr-TR, tr_TR → Türkçe", () => {
  const saved = (value) => ({ getItem: (key) => (key === LANGUAGE_STORAGE_KEY ? value : null) });
  assert.deepEqual(detectLanguage({ storage: saved("tr"), navigator: enNavigator }), { lang: "tr", source: "saved" });
  assert.deepEqual(detectLanguage({ storage: saved("en"), navigator: trNavigator }), { lang: "en", source: "saved" });
  assert.deepEqual(detectLanguage({ storage: saved(null), navigator: trNavigator }), { lang: "tr", source: "browser" });
  assert.deepEqual(detectLanguage({ storage: saved("de"), navigator: enNavigator }), { lang: "en", source: "browser" });
  assert.deepEqual(detectLanguage({ storage: { getItem() { throw new Error("blocked"); } }, navigator: trNavigator }),
    { lang: "tr", source: "browser" });
  assert.deepEqual(detectLanguage({ storage: null, navigator: { languages: [], language: "" } }),
    { lang: "en", source: "default" });
  // the first preferred language decides; navigator.language when there is no list
  assert.equal(detectLanguage({ navigator: { languages: ["en-GB", "tr-TR"], language: "en-GB" } }).lang, "en");
  assert.equal(detectLanguage({ navigator: { language: "tr" } }).lang, "tr");
  for (const tag of ["tr", "tr-TR", "TR-tr", "tr_TR", " tr-CY"]) assert.equal(languageFromTag(tag), "tr", tag);
  for (const tag of ["en", "en-US", "trk", "de-TR", "", null]) assert.equal(languageFromTag(tag), "en", String(tag));
});

test("detection: index.html picks the language before the first paint with the same rule", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  assert.ok(html.includes(`localStorage.getItem("${LANGUAGE_STORAGE_KEY}")`));
  assert.ok(html.includes("/^tr(?:[-_]|$)/i"));
  assert.ok(html.includes('document.documentElement.setAttribute("lang", lang)'));
  assert.doesNotMatch(html, /setItem\(\s*["']sixup_lang/, "the page never saves an automatic choice");
  const css = readFileSync(join(ROOT, "src", "styles", "main.css"), "utf8");
  assert.ok(css.includes('html[lang="tr"]:not(.i18n-ready)'), "no English flash while Türkçe loads");
});

test("detection: the automatic choice is never saved; the Settings switch saves it", async () => {
  const { instance, storage } = countingI18n({ navigator: trNavigator });
  const started = instance.init();
  assert.equal(started.lang, "tr");
  assert.equal(started.source, "browser");
  assert.equal(await started.ready, "tr");
  assert.equal(instance.getLanguage(), "tr");
  assert.equal(storage.getItem(LANGUAGE_STORAGE_KEY), null, "auto-detected Türkçe is not written");
  await instance.setLanguage("en");
  assert.equal(storage.getItem(LANGUAGE_STORAGE_KEY), "en");
  assert.equal(instance.getLanguage(), "en");
  // a fresh start keeps the manual choice over the Turkish browser
  const again = countingI18n({ storage, navigator: trNavigator });
  assert.equal(again.instance.init().lang, "en");
  assert.equal(again.calls.dictionary + again.calls.items, 0);
  await assert.rejects(instance.setLanguage("de"));
});

test("detection: <html lang> follows the language and gets .i18n-ready", async () => {
  const attrs = {};
  const classes = new Set();
  const root = { setAttribute: (k, v) => { attrs[k] = v; }, classList: { add: (c) => classes.add(c) } };
  const instance = createI18n({ storage: createMemoryStorage(), navigator: trNavigator, root,
                                importDictionary: () => import("../src/i18n/tr.js"), loadItems: async () => ({}) });
  const started = instance.init();
  assert.equal(attrs.lang, "tr", "set at once, before the files arrive");
  assert.ok(!classes.has("i18n-ready"));
  await started.ready;
  assert.ok(classes.has("i18n-ready"));
  await instance.setLanguage("en");
  assert.equal(attrs.lang, "en");
});

// ---------------------------------------------------------------- lazy loading
test("lazy loading: English loads nothing; Türkçe loads its 2 files once, in parallel", async () => {
  const en = countingI18n({ navigator: enNavigator });
  assert.equal(await en.instance.init().ready, "en");
  assert.deepEqual([en.calls.dictionary, en.calls.items], [0, 0], "English never downloads a byte more");

  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const started = [];
  const instance = createI18n({
    storage: createMemoryStorage(), navigator: trNavigator, root: null,
    importDictionary: async () => { started.push("dictionary"); await gate; return import("../src/i18n/tr.js"); },
    loadItems: async () => { started.push("items"); await gate; return { version: 1, items: {} }; },
  });
  const ready = instance.init().ready;
  await Promise.resolve();
  assert.deepEqual(started.sort(), ["dictionary", "items"], "both requests start before either finishes");
  release();
  assert.equal(await ready, "tr");
  await instance.setLanguage("en");
  await instance.setLanguage("tr");
  await instance.load("tr");
  assert.equal(started.length, 2, "loaded once, then kept in memory");

  // only the module graph of en.js is static: tr.js is a dynamic import, tr.json goes through loader.js
  const source = readFileSync(join(ROOT, "src", "i18n", "index.js"), "utf8");
  assert.match(source, /import\("\.\/tr\.js"\)/);
  assert.doesNotMatch(source, /from\s+["']\.\/tr\.js["']/);
  assert.equal(TR_ITEMS_PATH, "data/i18n/tr.json");
  const main = readFileSync(join(ROOT, "src", "main.js"), "utf8");
  assert.match(main, /loadItems: \(\) => loadTurkishItems\(\{ baseUrl \}\)/);
  assert.match(main, /language\.ready/, "the first screen waits for the language (no English → Turkish jump)");
});

test("fallbacks: missing text → English, missing card name → English label, failed files never break the page", async () => {
  const { instance, calls } = countingI18n({ navigator: trNavigator, failItems: true });
  assert.equal(await instance.init().ready, "tr");
  assert.equal(instance.t("level.hard"), "Zor");
  assert.equal(instance.getItemLabel("movies-year", { id: "Q190050", label: "Fight Club" }), "Fight Club");
  assert.equal(calls.warnings[0].event, "i18n-items-failed");
  assert.equal(instance.t("no.such.key"), "no.such.key");

  const broken = countingI18n({ navigator: trNavigator, failDictionary: true });
  assert.equal(await broken.instance.init().ready, "en", "a missing Turkish dictionary falls back to English");
  assert.equal(broken.instance.t("level.hard"), "Hard");
  assert.equal(broken.calls.warnings[0].event, "i18n-load-failed");
  await assert.rejects(broken.instance.setLanguage("tr"));
  assert.equal(broken.instance.getLanguage(), "en");

  // a Turkish text the dictionary lacks shows the English one
  const partial = createI18n({ storage: null, navigator: trNavigator, root: null, loadItems: async () => ({}),
                               importDictionary: async () => ({ default: { "level.hard": "Zor" } }) });
  await partial.init().ready;
  assert.equal(partial.t("level.hard"), "Zor");
  assert.equal(partial.t("level.easy"), "Easy");
});

test("card names: category:id first, then the QID, else the English label", () => {
  const items = cleanItemsFile({ version: 1, items: {
    "movies-year:Q1": "Scoped", Q1: "Shared", Q2: "Shared two", "capitals-latitude:TUR": "Ankara!",
    TUR: "never used: not a QID", Q3: "", Q4: 5,
  } });
  assert.deepEqual(Object.keys(items).sort(), ["Q1", "Q2", "TUR", "capitals-latitude:TUR", "movies-year:Q1"]);
  assert.equal(lookupItemLabel(items, "movies-year", { id: "Q1", label: "One" }), "Scoped");
  assert.equal(lookupItemLabel(items, "movies-runtime", { id: "Q1", label: "One" }), "Shared");
  assert.equal(lookupItemLabel(items, "books-year", { id: "Q2", label: "Two" }), "Shared two");
  assert.equal(lookupItemLabel(items, "capitals-latitude", { id: "TUR", label: "Ankara" }), "Ankara!");
  assert.equal(lookupItemLabel(items, "country-area", { id: "TUR", label: "Turkey" }), "Turkey");
  assert.equal(lookupItemLabel(items, "books-year", { id: "Q3", label: "Three" }), "Three");
  assert.equal(lookupItemLabel(null, "books-year", { id: "Q3", label: "Three" }), "Three");
  assert.deepEqual(cleanItemsFile(null), {});
  assert.deepEqual(cleanItemsFile({ items: [] }), {});
});

test("data/i18n/tr.json: valid, every key names a real card; tr_overrides.json is an object", () => {
  const doc = JSON.parse(readFileSync(join(ROOT, "data", "i18n", "tr.json"), "utf8"));
  assert.equal(doc.version, 1);
  assert.equal(typeof doc.items, "object");
  const owners = new Map();
  for (const [cid, data] of categories) {
    for (const item of data.items) owners.set(item.id, [...(owners.get(item.id) ?? []), cid]);
  }
  for (const [key, value] of Object.entries(doc.items)) {
    assert.ok(typeof value === "string" && value.trim(), key);
    const scoped = /^([a-z0-9-]+):(.+)$/.exec(key);
    if (scoped) assert.ok(owners.get(scoped[2])?.includes(scoped[1]), `${key} names a card`);
    else assert.ok(/^Q[1-9]\d*$/.test(key) && owners.has(key), `${key} is a QID of a card`);
  }
  const overrides = JSON.parse(readFileSync(join(ROOT, "data", "i18n", "tr_overrides.json"), "utf8"));
  assert.ok(overrides && typeof overrides === "object" && !Array.isArray(overrides));
});

// ---------------------------------------------------------------- formatting
test("formatting: Turkish numbers and units; English unchanged", () => {
  const { instance } = countingI18n();
  const tr = (key, params) => instance.t(key, params);
  return instance.load("tr").then(() => {
    instance.use("tr");
    const cases = [
      ["1,039 m", "1.039 m"], ["1,250 km²", "1.250 km²"], ["64.2° N", "64,2° K"], ["33.9° S", "33,9° G"],
      ["$8.02B", "8,02 milyar $"], ["$450M", "450 milyon $"], ["$27.4T", "27,4 trilyon $"], ["$1,234", "1.234 $"],
      ["499 BCE", "MÖ 499"], ["Atomic #8", "Atom no. 8"], ["142 min", "142 dk"], ["1,350,000,000 million", "1.350.000.000 milyon"],
      ["8.1 billion", "8,1 milyar"], ["74,500 seats", "74.500 koltuk"], ["236 episodes", "236 bölüm"],
      ["1 episode", "1 bölüm"], ["1963", "1963"], ["Ancient", "Ancient"],
    ];
    for (const [en, expected] of cases) {
      assert.equal(localizeDisplay(en, "tr", tr), expected, en);
      assert.equal(localizeDisplay(en, "en", tr), en, `${en} stays English`);
    }
    assert.equal(instance.percent(72), "%72");
    assert.equal(instance.upper("istanbul ılık"), "İSTANBUL ILIK");
    assert.equal(instance.levelUpper("easy"), "KOLAY");
    instance.use("en");
    assert.equal(instance.percent(72), "72%");
    assert.equal(instance.levelUpper("easy"), "EASY");
  });
});

test("formatting: card sub-lines translate generic words only, never names", () => {
  assert.equal(translateSub(SUB_TERMS, "Rock · UK"), `Rock · ${SUB_TERMS.UK}`);
  assert.equal(translateSub(SUB_TERMS, "Unknown Thing"), "Unknown Thing");
  assert.equal(translateSub(null, "Rock · UK"), "Rock · UK");
});

// ---------------------------------------------------------------- UI texts (shared app instance)
/** Play until the game ends: lock the first unlocked slot again and again (wrong locks bounce once). */
function finishGame(puzzle, at = T0 + 7000) {
  let state = createGameState(puzzle, { startedAtMs: T0, mode: "daily" });
  while (state.status === "playing") {
    state = lockSlot(state, state.slots.findIndex((s) => s.lockState === "unlocked"), at).state;
  }
  return state;
}

// The shared app instance loads tr.json once per process: every Turkish card name the tests use is here.
const NAMED = dayPuzzles(6).puzzleFor("easy");
const NAMED_CARD = NAMED.cardsById[NAMED.solutionIds[0]];
const MIDGAME = dayPuzzles(12).puzzleFor("medium");
const midgameStart = () => lockSlot(swapSlots(createGameState(MIDGAME, { startedAtMs: T0, mode: "daily" }), 0, 3),
  0, T0 + 4000).state;
const MIDGAME_CARD = MIDGAME.cardsById[midgameStart().slots[1].cardId];
const SHARED_ITEMS = { [NAMED_CARD.id]: "Türkçe Ad", [`${MIDGAME.categoryId}:${MIDGAME_CARD.id}`]: "Çevrilmiş" };

async function withTurkish(fn) {
  await i18n.init({ storage: createMemoryStorage(), navigator: trNavigator, root: null,
                    loadItems: async () => ({ version: 1, items: SHARED_ITEMS }) }).ready;
  try {
    assert.equal(i18n.getLanguage(), "tr");
    return await fn();
  } finally {
    i18n.use("en");
  }
}

test("UI texts: briefing, finish line and Play buttons in both languages", async () => {
  const finished = { difficulty: "hard", baseScore: 832, accuracy: 0.72, effectiveMultiplier: 2.08, finalScore: 1731,
                     bonusThreshold: 400, score: { total: 832, placement: 300, order: 300, g0: 132, speed: 100 } };
  const english = { upTo: upToText(2.5), play: playLevelText("hard", 2.5), equation: multiplierEquationText(finished),
                    badge: difficultyBadgeText({ difficulty: "hard", multiplier: 2.08 }) };
  assert.equal(english.upTo, "Up to ×2.50");
  assert.equal(english.play, "Play Hard (Up to ×2.50)");
  assert.equal(english.equation, "Base 832 · Accuracy 72% → ×2.08 = 1731");
  await withTurkish(() => {
    assert.equal(upToText(2.5), "En fazla ×2.50");
    assert.equal(playLevelText("hard", 2.5), "Zor Oyna (En fazla ×2.50)");
    assert.equal(multiplierEquationText(finished), "Temel 832 · İsabet %72 → ×2.08 = 1731");
    assert.match(difficultyBadgeText({ difficulty: "hard", multiplier: 2.08 }), /^ZOR /);
    assert.equal(warningText({ severity: "yellow" }), TR["warning.near"]);
    assert.equal(warningText({ severity: "red" }), TR["warning.far"]);
    assert.match(validateRestoreInput("").error, /SIXUP-XXXX-XXXX/);
    assert.notEqual(validateRestoreInput("").error, EN["settings.keyEmpty"]);
  });
  // back in English, everything is as before
  assert.equal(upToText(2.5), english.upTo);
  assert.equal(playLevelText("hard", 2.5), english.play);
  assert.equal(multiplierEquationText(finished), english.equation);
  assert.equal(difficultyBadgeText({ difficulty: "hard", multiplier: 2.08 }), english.badge);
});

test("UI texts: category titles, directions and card names come from the active language", async () => {
  const puzzle = NAMED;
  const card = NAMED_CARD;
  assert.equal(localTitle(puzzle.categoryId, puzzle.title), puzzle.title);
  assert.equal(localSortLabel(puzzle), puzzle.sortLabel);
  assert.equal(cardLabel(puzzle.categoryId, card), card.label);
  assert.equal(cardSub(puzzle.categoryId, card.sub), card.sub);
  await withTurkish(() => {
    assert.equal(localTitle(puzzle.categoryId, puzzle.title), TR[`cat.${puzzle.categoryId}.title`]);
    assert.equal(localSortLabel(puzzle), TR[`cat.${puzzle.categoryId}.${puzzle.direction}`]);
    assert.equal(cardLabel(puzzle.categoryId, card), "Türkçe Ad");
    assert.equal(cardLabel(puzzle.categoryId, puzzle.cardsById[puzzle.solutionIds[1]]),
      puzzle.cardsById[puzzle.solutionIds[1]].label, "no entry → English label");
  });
});

// ---------------------------------------------------------------- the game never changes
function handSnapshot(dayNumber) {
  const day = dayPuzzles(dayNumber);
  return DIFFICULTY_LEVELS.map((level) => {
    const p = day.puzzleFor(level);
    const state = finishGame(p);
    return { level, cards: p.initialOrderIds, solution: p.solutionIds, multiplier: p.multiplier,
             stars: p.difficultyStars, preview: day.preview[level], base: state.result.score.total,
             final: state.result.finalScore, effective: state.result.effectiveMultiplier };
  });
}

test("invariance: the language never changes the 18 cards, the levels, the multipliers or the scores", async () => {
  const days = [1, 6, 37, 180, 365];
  const english = days.map(handSnapshot);
  for (const snap of english) {
    assert.equal(new Set(snap.flatMap((s) => s.cards)).size, 18, "18 different cards a day");
  }
  const turkish = await withTurkish(() => days.map(handSnapshot));
  assert.deepEqual(turkish, english);
  // the engine and the loader never read the language
  const engineDir = join(ROOT, "src", "engine");
  const files = readdirSync(engineDir).filter((f) => statSync(join(engineDir, f)).isFile()).map((f) => join(engineDir, f));
  for (const file of [...files, join(ROOT, "src", "data", "loader.js")]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /(from\s+|import\()["'][^"']*i18n/, file);
  }
});

test("invariance: switching language mid-game keeps the state, the timer start, the shield and the card order", async () => {
  const puzzle = MIDGAME;
  const state = midgameStart();
  const before = { saved: serializeGameState(state), view: getPublicView(state) };
  const labels = await withTurkish(() => {
    assert.deepEqual(serializeGameState(state), before.saved);
    assert.deepEqual(getPublicView(state), before.view);
    return state.slots.map((s) => cardLabel(puzzle.categoryId, puzzle.cardsById[s.cardId]));
  });
  assert.equal(labels[1], "Çevrilmiş", "only the shown name changes");
  assert.deepEqual(serializeGameState(state), before.saved);
  assert.equal(state.startedAtMs, T0);
});

// ---------------------------------------------------------------- share card
function measuringContext() {
  const calls = [];
  const target = {
    calls, font: "",
    measureText(text) {
      const size = Number(/(\d+)px/.exec(this.font)?.[1] ?? 10);
      return { width: String(text).length * size * 0.55 };
    },
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  return new Proxy(target, {
    get(obj, key) {
      if (key in obj) return typeof obj[key] === "function" ? obj[key].bind(obj) : obj[key];
      return (...args) => { calls.push([key, ...args]); };
    },
    set(obj, key, value) { obj[key] = value; calls.push([`set:${String(key)}`, value]); return true; },
  });
}

const finishedView = (puzzle) => getPublicView(finishGame(puzzle, T0 + 9000));

test("share card: Turkish text and image, Turkish letters kept, long titles fit the 1080 px card", async () => {
  const day = dayPuzzles(20);
  const view = finishedView(day.puzzleFor("hard"));
  const englishText = formatShareText(view);
  const englishModel = buildShareCardModel(view);
  await withTurkish(() => {
    const text = formatShareText(view);
    assert.notEqual(text, englishText);
    assert.match(text, new RegExp(`SixUp #${view.dayNumber} · ${TR[`cat.${view.categoryId}.title`].replace(/[()]/g, "\\$&")}`));
    assert.match(text, /🏆 \d+ puan · ZOR ×\d\.\d\d/);
    assert.ok(text.includes(TR["share.challenge"]));
    const model = buildShareCardModel(view);
    assert.deepEqual(Object.keys(model).sort(), Object.keys(englishModel).sort(), "same model shape");
    assert.equal(model.category, TR[`cat.${view.categoryId}.title`]);
    assert.match(model.levelText, /^ZOR · ×\d\.\d\d · temel \d+$/i);
    // a long Turkish title is drawn smaller and never wider than the text column
    const long = { ...model, category: "Çığ Gibi Büyüyen Şehirler: İstanbul'dan Ötesi — Ölçülmüş Nüfus Göstergesi" };
    const ctx = measuringContext();
    drawShareCard(ctx, long, null);
    const drawn = ctx.calls.filter((c) => c[0] === "fillText");
    const titleCall = drawn.find((c) => String(c[1]).startsWith("Çığ"));
    assert.ok(titleCall, "the title is drawn with its Turkish letters");
    const at = ctx.calls.indexOf(titleCall);
    const titleFont = ctx.calls.slice(0, at).filter((c) => c[0] === "set:font").at(-1)[1];
    const size = Number(/(\d+)px/.exec(titleFont)[1]);
    assert.ok(size < 40 && size >= 28, `the title font shrinks (${size}px)`);
    ctx.font = titleFont;
    assert.ok(ctx.measureText(titleCall[1]).width <= 1080 - 2 * 104, "the title stays inside the card");
    for (const word of [TR["card.exact"], TR["card.near"], TR["card.far"]]) {
      assert.ok(drawn.some((c) => c[1] === word) || !model.slots.some((s) => TR[`card.${s.tone}`] === word), word);
    }
    assert.ok(drawn.some((c) => String(c[1]).includes(model.challenge.slice(0, 8))));
  });
});

// ---- Phase 4B-4b: the Sandbox test crash message goes through the dictionaries
test("4B-4b: the simulated crash card text is translated, diagnostics stay English", async () => {
  const { createSimulatedCrash, crashSummaryText, SIMULATED_CRASH_KEY } = await import("../src/ui/crashScreen.js");
  const { errorSummary, formatCrashReport } = await import("../src/utils/logger.js");
  const error = createSimulatedCrash();
  assert.equal(error.message, "Sandbox test crash (simulated)");
  assert.equal(EN[SIMULATED_CRASH_KEY], "Sandbox test crash (simulated)");
  assert.equal(crashSummaryText(error, (key) => EN[key]), "Error: Sandbox test crash (simulated)");  // English unchanged
  assert.equal(crashSummaryText(error, (key) => EN[key]), errorSummary(error));
  assert.equal(crashSummaryText(error, (key) => TR[key]), `Error: ${TR[SIMULATED_CRASH_KEY]}`);
  assert.notEqual(TR[SIMULATED_CRASH_KEY], EN[SIMULATED_CRASH_KEY]);
  // the copied report keeps the English technical text
  assert.match(formatCrashReport({ error, snapshot: { log: [] } }), /Summary: Error: Sandbox test crash \(simulated\)/);
  // a real runtime error is shown as its technical text, never translated
  const real = new TypeError("x is undefined");
  assert.equal(crashSummaryText(real, (key) => TR[key]), "TypeError: x is undefined");
  const lookalike = new Error("Sandbox test crash (simulated)");
  assert.equal(crashSummaryText(lookalike, (key) => TR[key]), "Error: Sandbox test crash (simulated)");
});
