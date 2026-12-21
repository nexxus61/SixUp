// SixUp finish-screen sharing tests — Share Result (primary: navigator.share({ text }) with a clipboard
// fallback and inline "Copied!") and Share Card (secondary: the PNG card, shared or downloaded).
// No real DOM and no network: a tiny fake DOM for h(), fake navigators and a fake clipboard.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { createGameState, getPublicView, lockSlot, swapSlots } from "../src/engine/index.js";
import EN from "../src/i18n/en.js";
import { i18n } from "../src/i18n/index.js";
import TR from "../src/i18n/tr.js";
import { createMemoryStorage } from "../src/storage/localStore.js";
import {
  SHARE_URL, SHARE_URL_TR, formatShareText, shareCardFile, shareResultText,
} from "../src/ui/shareCard.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const T0 = 1_800_000_000_000;
const SOLUTION = ["A", "B", "C", "D", "E", "F"];

function syntheticPuzzle() {
  const cardsById = {};
  SOLUTION.forEach((id, i) => {
    cardsById[id] = { id, label: `Secret Card ${id}`, sub: `Secret Place ${id}`, value: 4321 + 77 * i,
                      display: `${4321 + 77 * i} m`, sourceRef: `Wikidata Q${900 + i} P2044` };
  });
  return { dayNumber: 12, dateUtc: "2027-01-01", categoryId: "synthetic", title: "Synthetic Heights",
           prompt: "Sort these.", unit: "m", direction: "asc", sortLabel: "Lowest → Highest", cardsById,
           initialOrderIds: ["B", "A", "D", "C", "F", "E"], solutionIds: [...SOLUTION], sourceNote: "Synthetic note." };
}

/** A finished hand with one broken shield (no perfect-finish logo, so the fake DOM stays small). */
function finishedView() {
  const placeAndLock = (state, i, nowMs) => {
    const k = state.slots.findIndex((x) => x.cardId === state.puzzle.solutionIds[i]);
    return lockSlot(k === i ? state : swapSlots(state, i, k), i, nowMs).state;
  };
  let s = createGameState(syntheticPuzzle(), { startedAtMs: T0, mode: "daily" });
  s = placeAndLock(s, 0, T0 + 1000);
  s = lockSlot(s, 2, T0 + 2000).state;                          // D in slot 2: 1 off, a broken shield
  while (s.status === "playing") s = placeAndLock(s, s.slots.findIndex((x) => x.lockState === "unlocked"), T0 + 9000);
  return getPublicView(s);
}

/** A navigator whose share() records its data and optionally throws an error of the given name. */
function fakeNav({ error = null, canShare } = {}) {
  const calls = [];
  const nav = {
    calls,
    share: async (data) => {
      calls.push(data);
      if (error) { const e = new Error(error); e.name = error; throw e; }
    },
  };
  if (canShare !== undefined) nav.canShare = () => canShare;
  return nav;
}

/** A clipboard stand-in for copyText(): records the copied texts, answers ok. */
function fakeCopy(ok = true) {
  const texts = [];
  const copy = async (text) => { texts.push(text); return ok; };
  copy.texts = texts;
  return copy;
}

async function inTurkish(fn) {
  await i18n.init({ storage: createMemoryStorage(), navigator: { languages: ["tr-TR"] }, root: null,
    loadItems: async () => ({ version: 1, items: {} }) }).ready;
  try {
    assert.equal(i18n.getLanguage(), "tr");
    return await fn();
  } finally {
    i18n.use("en");
  }
}

/** The smallest DOM the h() helper needs (as in phase-4b5.test.mjs). */
function installFakeDom() {
  class Node {}
  class Text extends Node { constructor(text) { super(); this.textContent = String(text); } }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: tag.toUpperCase(), children: [], attributes: {}, dataset: {}, listeners: {},
                            className: "", textContent: "", innerHTML: "", style: { setProperty() {} } });
      const el = this;
      this.classList = {
        toggle(name, on) {
          const set = new Set(el.className.split(/\s+/).filter(Boolean));
          if (on) set.add(name); else set.delete(name);
          el.className = [...set].join(" ");
        },
        contains: (name) => el.className.split(/\s+/).includes(name),
      };
    }
    setAttribute(name, value) { this.attributes[name] = value; if (name.startsWith("data-")) this.dataset[name.slice(5)] = value; }
    getAttribute(name) { return this.attributes[name] ?? null; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    append(...nodes) { this.children.push(...nodes); }
    get innerText() { return [this.textContent, ...this.children.map((c) => c.innerText ?? c.textContent)].join(" ").trim(); }
    all(predicate, out = []) {
      if (predicate(this)) out.push(this);
      for (const child of this.children) if (child instanceof Element) child.all(predicate, out);
      return out;
    }
    byId(id) { return this.all((el) => el.attributes.id === id)[0] ?? null; }
  }
  globalThis.Node = Node;
  globalThis.document = { createElement: (tag) => new Element(tag), createTextNode: (text) => new Text(text) };
  return () => { delete globalThis.Node; delete globalThis.document; };
}

// ---------------------------------------------------------------------------------------------------------
// shareResultText — the share sheet with the text only, then the clipboard
// ---------------------------------------------------------------------------------------------------------
test("Share Result: navigator.share({ text }) with the English share text and link — no files, no title", async () => {
  const view = finishedView();
  const text = formatShareText(view);
  assert.equal(text.split("\n").at(-1), SHARE_URL);
  const nav = fakeNav({ canShare: true });
  const copy = fakeCopy();
  assert.equal(await shareResultText({ text, nav, copy }), "shared");
  assert.equal(nav.calls.length, 1);
  assert.deepEqual(Object.keys(nav.calls[0]), ["text"], "text only: no files, no title, no url");
  assert.equal(nav.calls[0].text, text);
  assert.match(nav.calls[0].text, /^6️⃣ SixUp #12 — /);
  assert.equal(copy.texts.length, 0, "nothing copied after a real share");

  // canShare is optional: a navigator with share() only shares too
  const plain = fakeNav();
  assert.equal(await shareResultText({ text, nav: plain, copy }), "shared");
  assert.deepEqual(plain.calls, [{ text }]);
});

test("Share Result in Türkçe: the Turkish share text ends with the /SixUp/tr/ link", async () => {
  const view = finishedView();
  await inTurkish(async () => {
    const text = formatShareText(view);
    assert.equal(text.split("\n").at(-1), SHARE_URL_TR);
    const nav = fakeNav({ canShare: true });
    assert.equal(await shareResultText({ text, nav, copy: fakeCopy() }), "shared");
    assert.deepEqual(nav.calls, [{ text }]);
    assert.ok(nav.calls[0].text.endsWith("/SixUp/tr/"));
  });
});

test("Share Result: closing the share sheet (AbortError) is silent — no clipboard write", async () => {
  const copy = fakeCopy();
  const nav = fakeNav({ error: "AbortError", canShare: true });
  assert.equal(await shareResultText({ text: "t", nav, copy }), "cancelled");
  assert.equal(nav.calls.length, 1);
  assert.equal(copy.texts.length, 0, "a dismissed sheet never copies");
});

test("Share Result: no Web Share → the same text is copied (\"copied\")", async () => {
  const text = formatShareText(finishedView());
  for (const nav of [{}, undefined, null, { share: "not a function" }]) {
    const copy = fakeCopy();
    assert.equal(await shareResultText({ text, nav, copy }), "copied");
    assert.deepEqual(copy.texts, [text], "exactly the share text, once");
  }
});

test("Share Result: a non-abort error or canShare() = false falls back to copying; a failed copy → \"failed\"", async () => {
  for (const error of ["NotAllowedError", "TypeError", "DataError"]) {
    const copy = fakeCopy();
    const nav = fakeNav({ error, canShare: true });
    assert.equal(await shareResultText({ text: "result", nav, copy }), "copied", error);
    assert.deepEqual(copy.texts, ["result"]);
  }
  const refused = fakeNav({ canShare: false });
  const copy = fakeCopy();
  assert.equal(await shareResultText({ text: "result", nav: refused, copy }), "copied");
  assert.equal(refused.calls.length, 0, "share() is not called when canShare({ text }) says no");
  assert.equal(await shareResultText({ text: "result", nav: {}, copy: fakeCopy(false) }), "failed");
});

// ---------------------------------------------------------------------------------------------------------
// Share Card — the PNG card keeps its share / download behaviour
// ---------------------------------------------------------------------------------------------------------
test("Share Card: the PNG is still shared as a file where possible, else downloaded", async () => {
  const blob = new Blob(["png"], { type: "image/png" });
  const downloads = [];
  const doc = { body: { append() {} },
                createElement: () => ({ style: {}, click() { downloads.push(this.download); }, remove() {} }) };
  const urlApi = { createObjectURL: () => "blob:sixup", revokeObjectURL() {} };
  const base = { blob, fileName: "sixup-day-12.png", title: "SixUp #12", text: "t", doc, urlApi };

  const nav = fakeNav({ canShare: true });
  assert.equal(await shareCardFile({ ...base, nav }), "shared");
  assert.equal(nav.calls[0].files[0].name, "sixup-day-12.png");
  assert.equal(nav.calls[0].files[0].type, "image/png");
  assert.equal(await shareCardFile({ ...base, nav: fakeNav({ error: "AbortError", canShare: true }) }), "cancelled");
  assert.equal(await shareCardFile({ ...base, nav: fakeNav({ canShare: false }) }), "downloaded");
  assert.equal(await shareCardFile({ ...base, nav: {} }), "downloaded");
  assert.deepEqual(downloads, ["sixup-day-12.png", "sixup-day-12.png"]);
});

// ---------------------------------------------------------------------------------------------------------
// The finish screen: two buttons, primary left, secondary right, in both languages
// ---------------------------------------------------------------------------------------------------------
test("finish screen: Share Result (primary, left) + Share Card (neutral, right), wired to their handlers", async () => {
  const restore = installFakeDom();
  try {
    const { renderFinish } = await import("../src/ui/screens.js");
    const { ICONS } = await import("../src/ui/dom.js");
    const calls = [];
    const root = renderFinish({ view: finishedView(), onShareResult: () => calls.push("result"),
                                onShareCard: () => calls.push("card") });
    const actions = root.all((el) => el.className === "finish__actions")[0];
    assert.ok(actions, "the action row is there");
    const buttons = actions.children.filter((el) => el.tagName === "BUTTON");
    assert.deepEqual(buttons.map((b) => b.attributes.id), ["share-result-btn", "share-card-btn"]);
    const [result, card] = buttons;
    assert.equal(result.className, "btn btn--primary");
    assert.equal(card.className, "btn", "the card button is neutral");
    assert.equal(result.innerText, "Share Result");
    assert.equal(card.innerText, "Share Card");
    assert.equal(result.attributes["aria-label"], EN["finish.shareResultAria"]);
    assert.equal(card.attributes["aria-label"], EN["finish.shareCardAria"]);
    assert.ok(result.attributes["aria-label"].startsWith("Share Result"), "the accessible name contains the label");
    assert.ok(card.attributes["aria-label"].startsWith("Share Card"));
    assert.equal(result.children[0].innerHTML, ICONS.share);
    assert.equal(card.children[0].innerHTML, ICONS.image);
    assert.equal(result.children[0].attributes["aria-hidden"], "true");
    const status = actions.children.find((el) => el.attributes.id === "share-status");
    assert.deepEqual([status.attributes.role, status.attributes["aria-live"]], ["status", "polite"]);
    assert.equal(root.byId("copy-btn"), null, "the old Copy Text button is gone");
    assert.equal(root.byId("share-btn"), null);

    result.listeners.click[0]();
    card.listeners.click[0]();
    assert.deepEqual(calls, ["result", "card"]);

    await inTurkish(async () => {
      const tr = renderFinish({ view: finishedView(), onShareResult() {}, onShareCard() {} });
      assert.equal(tr.byId("share-result-btn").innerText, "Sonucu Paylaş");
      assert.equal(tr.byId("share-card-btn").innerText, "Kartı Paylaş");
      assert.equal(tr.byId("share-result-btn").attributes["aria-label"], TR["finish.shareResultAria"]);
      assert.ok(TR["finish.shareResultAria"].startsWith("Sonucu Paylaş"));
      assert.ok(TR["finish.shareCardAria"].startsWith("Kartı Paylaş"));
    });
  } finally {
    restore();
  }
});

test("Copied! / Kopyalandı! inline feedback on Share Result, then the label comes back", async () => {
  const restore = installFakeDom();
  try {
    const { renderFinish, showShareFeedback, SHARE_FEEDBACK_MS } = await import("../src/ui/screens.js");
    const root = renderFinish({ view: finishedView(), onShareResult() {}, onShareCard() {} });
    const parts = { label: root.byId("share-result-label"), button: root.byId("share-result-btn"),
                    status: root.byId("share-status") };
    const timers = [];
    const setTimer = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
    const clearTimer = () => {};

    assert.equal(showShareFeedback(parts, "copied", { setTimer, clearTimer }), true);
    assert.equal(parts.label.textContent, "Copied!");
    assert.equal(parts.status.textContent, "Copied!", "announced politely");
    assert.ok(parts.button.classList.contains("btn--done"));
    assert.equal(timers[0].ms, SHARE_FEEDBACK_MS);
    assert.ok(SHARE_FEEDBACK_MS >= 1200 && SHARE_FEEDBACK_MS <= 3000, "brief");
    timers[0].fn();
    assert.equal(parts.label.textContent, "Share Result");
    assert.equal(parts.status.textContent, "");
    assert.ok(!parts.button.classList.contains("btn--done"));

    assert.equal(showShareFeedback(parts, "shared", { setTimer, clearTimer }), true);
    assert.equal(parts.label.textContent, "Shared!");
    timers[1].fn();
    for (const quiet of ["cancelled", "failed"]) {
      assert.equal(showShareFeedback(parts, quiet, { setTimer, clearTimer }), false, `${quiet}: no feedback`);
      assert.equal(parts.label.textContent, "Share Result");
      assert.equal(parts.status.textContent, "");
    }

    await inTurkish(async () => {
      assert.equal(showShareFeedback(parts, "copied", { setTimer, clearTimer }), true);
      assert.equal(parts.label.textContent, "Kopyalandı!");
      timers.at(-1).fn();
      assert.equal(parts.label.textContent, "Sonucu Paylaş");
    });
  } finally {
    restore();
  }
});

// ---------------------------------------------------------------------------------------------------------
// Wiring, strings and other views
// ---------------------------------------------------------------------------------------------------------
test("main.js: Share Result builds the text and calls shareResultText before any await; Share Card keeps the PNG", () => {
  const main = read("src/main.js");
  assert.match(main, /onShareResult: guard\(shareResult\), onShareCard: guard\(shareResultCard\)/);
  const start = main.indexOf("async function shareResult()");
  const body = main.slice(start, main.indexOf("\n}\n", start));
  const firstAwait = body.indexOf("await ");
  assert.ok(firstAwait > 0 && body.slice(firstAwait).startsWith("await shareResultText({ text })"),
            "navigator.share runs inside the tap's user activation");
  assert.ok(!/files/.test(body), "no files beside the text");
  assert.match(body, /toast\.copyFailed/, "a failed copy says so");
  assert.ok(!/copyResult|copy-btn|toast\.resultCopied/.test(main), "the Copy Text path is gone");
  const card = main.slice(main.indexOf("async function shareResultCard()"));
  assert.match(card.slice(0, 1200), /shareCardFile\(\{ blob, fileName/);

  const shareCard = read("src/ui/shareCard.js");
  const fn = shareCard.slice(shareCard.indexOf("export async function shareResultText"));
  assert.match(fn, /nav\.share\(\{ text \}\)/);
});

test("i18n: Share Result / Share Card labels, aria-labels and feedback exist in EN and TR, no Copy Text left", () => {
  const keys = ["finish.shareResult", "finish.shareResultAria", "finish.shareCard", "finish.shareCardAria",
                "finish.copied", "finish.shared"];
  for (const key of keys) {
    assert.equal(typeof EN[key], "string", `en ${key}`);
    assert.equal(typeof TR[key], "string", `tr ${key}`);
    assert.ok(EN[key].length > 0 && TR[key].length > 0);
  }
  assert.deepEqual([EN["finish.shareResult"], EN["finish.shareCard"], EN["finish.copied"], EN["finish.shared"]],
                   ["Share Result", "Share Card", "Copied!", "Shared!"]);
  assert.deepEqual([TR["finish.shareResult"], TR["finish.shareCard"], TR["finish.copied"], TR["finish.shared"]],
                   ["Sonucu Paylaş", "Kartı Paylaş", "Kopyalandı!", "Paylaşıldı!"]);
  for (const dict of [EN, TR]) {
    assert.equal(dict["finish.copy"], undefined);
    assert.equal(dict["finish.share"], undefined);
    for (const [key, value] of Object.entries(dict)) {
      assert.ok(!/Copy Text|Metni Kopyala/.test(value), `${key} still names the removed Copy Text button`);
    }
  }
  assert.match(EN["toast.cardFailed"], /Share Result/);
  assert.match(TR["toast.cardFailed"], /Sonucu Paylaş/);
});

test("other views: Archive, Stats and Settings carry no share / copy-result buttons", () => {
  for (const path of ["src/ui/archiveDrawer.js", "src/ui/statsDrawer.js", "src/ui/stats.js", "src/ui/settingsDrawer.js"]) {
    const src = read(path);
    assert.ok(!/finish\.share|finish\.copy|shareResultText|formatShareText/.test(src), path);
  }
  const screens = read("src/ui/screens.js");
  assert.equal((screens.match(/id: "share-result-btn"/g) ?? []).length, 1, "one Share Result button, on the finish screen");
});

test("CSS: the two finish buttons sit in two equal columns on one line, without overflow", () => {
  const css = read("src/styles/main.css");
  assert.match(css, /\.finish__actions \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(css, /\.finish__actions \.btn \{[^}]*min-width: 0;[^}]*white-space: nowrap;/);
  assert.match(css, /\.finish__actions \.btn__label \{[^}]*text-overflow: ellipsis;/);
});
