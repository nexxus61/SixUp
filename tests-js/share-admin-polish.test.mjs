// SixUp polish tests — the emoji Share Result text (EN + TR), the server-verified ADMIN badge on the leaderboards
// (supabase/migrations/005_leaderboard_admin_badge.sql, src/cloud/leaderboard.js, src/ui/leaderboardDrawer.js, CSS),
// the 320 px top bar and the Service Worker cache version. No DOM and no network: a tiny fake DOM for h().
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { createGameState, getPublicView, lockSlot, selectDailyPuzzleSpec, swapSlots, useGameTool } from "../src/engine/index.js";
import { createDayPuzzles } from "../src/data/loader.js";
import { normalizeLeaderboard } from "../src/cloud/leaderboard.js";
import EN from "../src/i18n/en.js";
import { i18n, placeholdersOf } from "../src/i18n/index.js";
import TR from "../src/i18n/tr.js";
import { createMemoryStorage } from "../src/storage/localStore.js";
import {
  SHARE_URL, SHARE_URL_TR, TILE_EMOJI, formatShareText, isFlawless, shareDetailText, shareTimeText, tileStrip,
} from "../src/ui/shareCard.js";
import { ICONS } from "../src/ui/dom.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const T0 = 1_800_000_000_000;
const manifest = JSON.parse(read("data/manifest.json"));

function dayPuzzles(dayNumber) {
  const spec = selectDailyPuzzleSpec(manifest, dayNumber);
  const category = JSON.parse(read(manifest.categories.find((c) => c.id === spec.categoryId).file));
  return createDayPuzzles({ spec, category });
}

/** Move the card that belongs in slot i there, then lock slot i. */
function lockRight(state, i, nowMs) {
  const at = state.slots.findIndex((slot) => slot.cardId === state.puzzle.solutionIds[i]);
  return lockSlot(at === i ? state : swapSlots(state, i, at), i, nowMs).state;
}

/** Lock an open slot that holds a wrong card (a shield breaks, or a wrong blind lock in blind mode). */
function lockWrong(state, nowMs) {
  let s = state;
  let i = s.slots.findIndex((slot, k) => slot.lockState === "unlocked" && slot.cardId !== s.puzzle.solutionIds[k]);
  if (i < 0) {                                              // every open card is right: swap two of them first
    const open = s.slots.map((slot, k) => (slot.lockState === "unlocked" ? k : -1)).filter((k) => k >= 0);
    s = swapSlots(s, open[0], open[1]);
    i = open[0];
  }
  return lockSlot(s, i, nowMs).state;
}

/** Lock every open slot from 0 up with its right card (blind locks once in blind mode). */
function finishRight(state, nowMs) {
  let s = state;
  for (let i = 0; i < 6 && s.status === "playing"; i += 1) if (s.slots[i].lockState === "unlocked") s = lockRight(s, i, nowMs);
  return s;
}

const flawlessEasy = () => getPublicView(finishRight(createGameState(dayPuzzles(1).puzzleFor("easy"), { startedAtMs: T0 }), T0 + 36_850));

function shieldSaveMedium() {
  const s = lockWrong(createGameState(dayPuzzles(1).puzzleFor("medium"), { startedAtMs: T0 }), T0 + 4000);
  return getPublicView(finishRight(s, T0 + 52_000));
}

/** Hard: the only shield breaks at once (blind mode), then all 6 cards are blind-locked in their right spot. */
function blindWonHard() {
  const s = lockWrong(createGameState(dayPuzzles(1).puzzleFor("hard"), { startedAtMs: T0 }), T0 + 3000);
  assert.equal(s.blindMode, true);
  return getPublicView(finishRight(s, T0 + 64_000));
}

/** Easy: both shields break, then the board is right except slots 1 and 2 (swapped) and all are blind-locked. */
function blindPartialEasy() {
  let s = createGameState(dayPuzzles(1).puzzleFor("easy"), { startedAtMs: T0 });
  s = lockWrong(lockWrong(s, T0 + 2000), T0 + 3000);
  assert.equal(s.blindMode, true);
  for (let i = 0; i < 6; i += 1) {
    const at = s.slots.findIndex((slot) => slot.cardId === s.puzzle.solutionIds[i]);
    if (at !== i) s = swapSlots(s, i, at);
  }
  s = swapSlots(s, 0, 1);
  for (let i = 0; i < 6 && s.status === "playing"; i += 1) if (s.slots[i].lockState === "unlocked") s = lockSlot(s, i, T0 + 41_000).state;
  assert.equal(s.status, "finished");
  return getPublicView(s);
}

function toolsEasy() {
  const puzzle = dayPuzzles(1).puzzleFor("easy");
  let s = createGameState(puzzle, { startedAtMs: T0 });
  s = useGameTool(s, { type: "exact", targets: [puzzle.solutionIds[2]] }, T0 + 500).state;
  s = useGameTool(s, { type: "compare", targets: [puzzle.solutionIds[4], puzzle.solutionIds[5]] }, T0 + 700).state;
  return getPublicView(finishRight(s, T0 + 29_000));
}

async function inTurkish(fn) {
  await i18n.init({ storage: createMemoryStorage(), navigator: { languages: ["tr-TR"] }, root: null,
    loadItems: async () => ({ version: 1, items: {} }) }).ready;
  try {
    assert.equal(i18n.getLanguage(), "tr");
    await fn();
  } finally {
    i18n.use("en");
  }
}

/** Every card fact a share must never carry: names, sub-lines, values, value texts and sources. */
const secretsOf = (view) => view.actualOrder.flatMap((card) => [card.label, card.sub, String(card.value), card.display,
  card.sourceRef]).filter((secret) => typeof secret === "string" && secret.length > 2);

function assertShape(text, url) {
  const lines = text.split("\n");
  assert.equal(lines.at(-1), url, "the link alone on the last line");
  assert.equal(lines.at(-2), "", "a blank line before the link (link previews unfurl)");
  const body = lines.slice(0, -2);
  assert.ok(body.length >= 4 && body.length <= 5, `4–5 short lines before the link, got ${body.length}`);
  assert.ok(body.every((line) => line.trim() && !line.includes("http")), "one link only");
  assert.match(body[2], /^[🟩🟨🟥]{6}$/u, "the 6-tile strip");
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Share Result text
// ---------------------------------------------------------------------------------------------------------------
test("share text: a flawless run, English and Türkçe, with the language-matched link", async () => {
  const view = flawlessEasy();
  const title = view.title;
  assert.equal(formatShareText(view), [
    `6️⃣ SixUp #1 — ${title}`,
    `🏆 ${view.finalScore} pts · ⭐ Easy · ⏱️ 36.8s`,
    "🟩🟩🟩🟩🟩🟩",
    "🛡️ 2/2 · 🔥 Flawless",
    "",
    "https://nexxus61.github.io/SixUp/",
  ].join("\n"));
  assertShape(formatShareText(view), SHARE_URL);
  assert.equal(isFlawless(view), true);
  await inTurkish(() => {
    const trTitle = TR[`cat.${view.categoryId}.title`];
    assert.ok(trTitle && trTitle !== title, "a Turkish category title");
    assert.equal(formatShareText(view), [
      `6️⃣ SixUp #1 — ${trTitle}`,
      `🏆 ${view.finalScore} puan · ⭐ Kolay · ⏱️ 36.8s`,
      "🟩🟩🟩🟩🟩🟩",
      "🛡️ 2/2 · 🔥 Kusursuz",
      "",
      "https://nexxus61.github.io/SixUp/tr/",
    ].join("\n"));
    assertShape(formatShareText(view), SHARE_URL_TR);
  });
});

test("share text: a shield save shows the shields kept, never Flawless", async () => {
  const view = shieldSaveMedium();
  assert.equal(view.won, true);
  assert.equal(view.errors, 1);
  const lines = formatShareText(view).split("\n");
  assert.equal(lines[1], `🏆 ${view.finalScore} pts · ⭐ Medium · ⏱️ 52.0s`);
  assert.equal(lines[2], "🟩🟩🟩🟩🟩🟩", "every card ended in its spot");
  assert.equal(lines[3], "🛡️ 1/2");
  assert.equal(isFlawless(view), false);
  assertShape(lines.join("\n"), SHARE_URL);
  await inTurkish(() => {
    const tr = formatShareText(view).split("\n");
    assert.equal(tr[1], `🏆 ${view.finalScore} puan · ⭐ Orta · ⏱️ 52.0s`);
    assert.equal(tr[3], "🛡️ 1/2");
    assert.ok(!tr.join("\n").includes("Kusursuz"));
  });
});

test("share text: blind locks — a won blind run and a partial one, tiles from the real final board", async () => {
  const won = blindWonHard();
  assert.equal(won.won, true);
  let lines = formatShareText(won).split("\n");
  assert.equal(lines[1], `🏆 ${won.finalScore} pts · ⭐ Hard · ⏱️ 1:04.0`, "a minute or more: m:ss.t");
  assert.equal(lines[2], "🟩🟩🟩🟩🟩🟩");
  assert.equal(lines[3], "🛡️ 0/1 · 🕶️ 6/6");
  assertShape(lines.join("\n"), SHARE_URL);

  const partial = blindPartialEasy();
  assert.equal(partial.won, false);
  lines = formatShareText(partial).split("\n");
  assert.equal(lines[2], "🟨🟨🟩🟩🟩🟩", "the swapped pair is 1 off, as on the result screen");
  assert.equal(lines[2], partial.slots.map((slot) => slot.slotEmoji).join(""));
  const blind = partial.slots.filter((slot) => slot.lockState === "blind-locked");
  assert.equal(lines[3], `🛡️ 0/2 · 🕶️ ${blind.filter((slot) => slot.correct).length}/${blind.length}`);
  assert.equal(lines[3], "🛡️ 0/2 · 🕶️ 4/6");
  await inTurkish(() => assert.equal(formatShareText(partial).split("\n")[3], "🛡️ 0/2 · 🕶️ 4/6"));
  // no blind lock, no 🕶️
  assert.doesNotMatch(formatShareText(shieldSaveMedium()), /🕶️/);
  assert.doesNotMatch(formatShareText(flawlessEasy()), /🕶️/);
});

test("share text: 🔍 with the tool count (EN + TR); a flawless run with tools stays Flawless", async () => {
  const view = toolsEasy();
  assert.equal(view.toolsUsed.length, 2);
  assert.equal(shareDetailText(view), "🛡️ 2/2 · 🔍 2 tools · 🔥 Flawless");
  await inTurkish(() => assert.equal(shareDetailText(view), "🛡️ 2/2 · 🔍 2 araç · 🔥 Kusursuz"));
  assert.doesNotMatch(formatShareText(flawlessEasy()), /🔍/);
});

test("share text: spoiler-free in both languages — no card name, sub-line, value, source or tool result", async () => {
  const views = [flawlessEasy(), shieldSaveMedium(), blindWonHard(), blindPartialEasy(), toolsEasy()];
  const check = (view, text) => {
    for (const secret of secretsOf(view)) assert.ok(!text.includes(secret), `leaks ${secret}`);
    for (const tool of view.toolsUsed ?? []) {
      for (const shown of [tool.result?.text, tool.result?.display].filter(Boolean)) assert.ok(!text.includes(shown), "tool result");
    }
    assert.doesNotMatch(text, /#\d+ → |Actual|Gerçek/, "no ranks");
  };
  for (const view of views) check(view, formatShareText(view));
  await inTurkish(() => { for (const view of views) check(view, formatShareText(view)); });
});

test("share text: the day's best line (EN + TR), practice label and the compact time", async () => {
  const view = flawlessEasy();
  const best = { finalScore: view.finalScore + 700, difficulty: "medium" };
  let lines = formatShareText(view, undefined, { dayBest: best }).split("\n");
  assert.equal(lines[4], `👑 Today's best: ${best.finalScore} pts · Medium`);
  assertShape(lines.join("\n"), SHARE_URL);
  await inTurkish(() => {
    lines = formatShareText(view, undefined, { dayBest: best }).split("\n");
    assert.equal(lines[4], `👑 Günün en iyisi: ${best.finalScore} puan · Orta`);
    assertShape(lines.join("\n"), SHARE_URL_TR);
  });
  const practice = getPublicView(finishRight(createGameState(dayPuzzles(1).puzzleFor("easy"),
    { startedAtMs: T0, mode: "archive" }), T0 + 9000));
  assert.match(formatShareText(practice), /^6️⃣ SixUp #1 \(Practice\) — /);
  await inTurkish(() => assert.match(formatShareText(practice), /^6️⃣ SixUp #1 \(Pratik\) — /));
  assert.equal(shareTimeText(36_850), "36.8s");
  assert.equal(shareTimeText(0), "0.0s");
  assert.equal(shareTimeText(59_999), "59.9s");
  assert.equal(shareTimeText(60_000), "1:00.0");
  assert.equal(shareTimeText(605_300), "10:05.3");
  assert.equal(shareTimeText(-5), "0.0s");
  assert.deepEqual({ ...TILE_EMOJI }, { exact: "🟩", near: "🟨", far: "🟥" });
  assert.equal(tileStrip(view), "🟩🟩🟩🟩🟩🟩");
});

test("share text: Share Result keeps navigator.share({ text }) first, then the clipboard (main.js: the hand on screen, or the synced result)", () => {
  const main = read("src/main.js");
  const start = main.indexOf("const text = formatShareText(finishedView()");
  assert.ok(start > 0);
  assert.ok(main.includes("const finishedView = () => app.record ?? getPublicView(app.state);"));
  assert.ok(main.slice(start, start + 200).includes("await shareResultText({ text })"));
  const share = read("src/ui/shareCard.js");
  assert.match(share, /await nav\.share\(\{ text \}\);/);
  assert.match(share, /return \(await copy\(text\)\) \? "copied" : "failed";/);
});

// ---------------------------------------------------------------------------------------------------------------
// 2. i18n: the new keys in both dictionaries, the old share keys gone
// ---------------------------------------------------------------------------------------------------------------
test("i18n: share and admin-badge keys exist in EN and TR with the same placeholders", () => {
  for (const key of ["share.flawless", "share.tools.one", "share.tools.other", "share.best", "share.pts",
                     "lb.admin", "lb.rowAriaAdmin"]) {
    assert.equal(typeof EN[key], "string", `en ${key}`);
    assert.equal(typeof TR[key], "string", `tr ${key}`);
    assert.deepEqual(placeholdersOf(TR[key]), placeholdersOf(EN[key]), key);
  }
  assert.equal(EN["lb.admin"], "Admin");
  assert.equal(TR["lb.admin"], "Yönetici");
  assert.equal(EN["share.flawless"], "Flawless");
  assert.equal(TR["share.flawless"], "Kusursuz");
  for (const key of ["share.challenge", "share.perfectShield", "share.brokenShield", "share.shieldsWon", "share.outOfShields"]) {
    assert.ok(!(key in EN) && !(key in TR), `${key} is no longer used`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// 3. Leaderboard ADMIN badge: rows, drawer, CSS
// ---------------------------------------------------------------------------------------------------------------
test("leaderboard rows: isAdmin only from the server's boolean is_admin, never from a name", () => {
  const rows = normalizeLeaderboard([
    { rank: 1, display_name: "Alice", score: 2000, is_me: false, is_admin: true },
    { rank: 2, display_name: "ADMIN", score: 1900, is_me: false, is_admin: false },
    { rank: 3, display_name: "Admin Bob", score: 1800, is_me: false },
    { rank: 4, display_name: "Carol", score: 1700, is_me: true, is_admin: "true" },
    { rank: 5, display_name: "Dan", score: 1600, is_me: false, is_admin: 1 },
    { rank: 6, display_name: "Eve", score: 1500, is_me: false, is_admin: null },
  ]);
  assert.deepEqual(rows.map((row) => [row.name, row.isAdmin]),
    [["Alice", true], ["ADMIN", false], ["Admin Bob", false], ["Carol", false], ["Dan", false], ["Eve", false]]);
  assert.deepEqual(Object.keys(rows[0]).sort(), ["isAdmin", "isMe", "name", "rank", "score"]);
});

/** A tiny DOM for h(): elements with children, attributes, classes and textContent (innerHTML kept as a string). */
function installFakeDom() {
  class Node {}
  class Text extends Node { constructor(text) { super(); this.textContent = String(text); } }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: tag.toUpperCase(), children: [], attributes: {}, dataset: {}, listeners: {},
                            className: "", hidden: false, innerHTML: "" });
      this._text = "";
      const el = this;
      this.classList = { toggle() {}, contains: (name) => el.className.split(/\s+/).includes(name) };
    }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return [this._text, ...this.children.map((c) => c.textContent)].join(""); }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] ?? null; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this._text = ""; this.children = nodes.filter(Boolean); }
    get childElementCount() { return this.children.filter((c) => c instanceof Element).length; }
    all(predicate, out = []) {
      if (predicate(this)) out.push(this);
      for (const child of this.children) if (child instanceof Element) child.all(predicate, out);
      return out;
    }
  }
  globalThis.Node = Node;
  globalThis.document = { createElement: (tag) => new Element(tag), createTextNode: (text) => new Text(text) };
  return () => { delete globalThis.Node; delete globalThis.document; };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function drawBoard(rows) {
  const { openLeaderboard } = await import("../src/ui/leaderboardDrawer.js");
  const drawer = { body: null, setContent: (...nodes) => { drawer.body = nodes[0]; }, open() {} };
  openLeaderboard({ drawer, cloud: { leaderboard: async () => rows }, today: 1, nameHint: false });
  await flush();
  return drawer.body.all((el) => el.tagName === "LI" && el.className.split(" ").includes("lb-row"));
}

const badgesOf = (li) => li.all((el) => el.className === "lb-admin");

test("leaderboard drawer: the ADMIN pill (crown icon + text, titled Admin) only on rows the server marked", async () => {
  const restore = installFakeDom();
  try {
    const spoof = '<span class="lb-admin">ADMIN</span>';
    const rows = normalizeLeaderboard([
      { rank: 1, display_name: "A really long admin nickname", score: 2400, is_me: true, is_admin: true },
      { rank: 2, display_name: "ADMIN", score: 2100, is_me: false, is_admin: false },
      { rank: 3, display_name: spoof, score: 1900, is_me: false },
      { rank: 4, display_name: "Deniz", score: 1700, is_me: false, is_admin: true },
    ]);
    const list = await drawBoard(rows);
    assert.equal(list.length, 4);
    const [admin, named, spoofed, second] = list;

    const [badge] = badgesOf(admin);
    assert.ok(badge, "the admin row has the pill");
    assert.equal(badge.tagName, "SPAN");
    assert.equal(badge.getAttribute("title"), "Admin");
    const [icon, label] = badge.children;
    assert.equal(icon.className, "lb-admin__icon");
    assert.equal(icon.getAttribute("aria-hidden"), "true");
    assert.equal(icon.innerHTML, ICONS.crown);
    assert.match(ICONS.crown, /^<svg [^>]*aria-hidden="true"/);
    assert.equal(label.className, "lb-admin__text");
    assert.equal(label.textContent, "ADMIN");
    assert.equal(admin.getAttribute("aria-label"), "Rank 1: A really long admin (Admin), 2,400 points");
    assert.ok(admin.className.split(" ").includes("is-admin"));

    // inside the name cell: the name (cut by CSS), then the pill, then the You chip — never inside the name text
    const cell = admin.all((el) => el.className === "lb-row__name")[0];
    assert.deepEqual(cell.children.map((c) => c.className), ["lb-row__text", "lb-admin", "lb-row__you"]);
    assert.equal(cell.children[0].textContent, "A really long admin", "cut to 20 characters, no trailing space");
    assert.equal(badgesOf(cell.children[0]).length, 0);

    assert.equal(badgesOf(named).length, 0, "a player named ADMIN gets no badge");
    assert.equal(named.getAttribute("aria-label"), "Rank 2: ADMIN, 2,100 points");
    assert.equal(badgesOf(spoofed).length, 0, "markup in a name stays text");
    assert.equal(spoofed.all((el) => el.className === "lb-row__text")[0].textContent, [...spoof].slice(0, 20).join(""));
    assert.ok(!spoofed.className.split(" ").includes("is-admin"));
    assert.equal(badgesOf(second).length, 1, "every server-marked row");

    await i18n.setLanguage("tr", { save: false });
    try {
      const [trAdmin] = await drawBoard(rows);
      assert.equal(badgesOf(trAdmin)[0].getAttribute("title"), "Yönetici");
      assert.equal(badgesOf(trAdmin)[0].children[1].textContent, "ADMIN");
      assert.equal(trAdmin.getAttribute("aria-label"), "Sıra 1: A really long admin (Yönetici), 2.400 puan");
    } finally {
      await i18n.setLanguage("en", { save: false });
    }
  } finally {
    restore();
  }
});

test("leaderboard CSS: compact gradient pill that never shrinks, 3.5 s transform-only sweep, off with reduced motion", () => {
  const css = read("src/styles/main.css");
  const rule = (selector) => {
    const at = css.indexOf(`${selector} {`);
    assert.ok(at >= 0, selector);
    return css.slice(at, css.indexOf("}", at));
  };
  const pill = rule(".lb-admin");
  for (const decl of ["display: inline-flex", "align-items: center", "gap: 3px", "flex-shrink: 0", "border-radius: 999px",
                      "padding: 2px 7px", "font-size: 0.65rem", "font-weight: 800", "letter-spacing: 0.08em",
                      "line-height: 1.1", "text-transform: uppercase", "overflow: hidden", "color: #FFFFFF",
                      "border: 1px solid var(--admin-border)", "box-shadow: var(--admin-shadow)", "white-space: nowrap"]) {
    assert.ok(pill.includes(decl), decl);
  }
  assert.match(pill, /background: linear-gradient\(115deg, #BE123C 0%, #E11D48 36%, #EA580C 74%, #F59E0B 100%\)/);
  assert.match(rule(".lb-admin__icon svg"), /width: 10px; height: 10px/);
  const sweep = rule(".lb-admin::after");
  assert.match(sweep, /animation: admin-sweep 3\.5s ease-in-out [\d.]+s infinite/);
  assert.match(sweep, /position: absolute/);
  assert.match(sweep, /will-change: transform/);
  const keyframes = css.slice(css.indexOf("@keyframes admin-sweep"), css.indexOf("}\n}", css.indexOf("@keyframes admin-sweep")));
  assert.ok(keyframes.length > 0);
  assert.deepEqual([...new Set([...keyframes.matchAll(/\{ ([a-z-]+):/g)].map((m) => m[1]))], ["transform"], "transform only");
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(reduced.slice(0, reduced.indexOf("\n}")), /\.lb-admin::after \{ animation: none; display: none; \}/);
  // the name is cut first; the pill and the You chip keep their width
  const text = rule(".lb-row__text");
  for (const decl of ["min-width: 0", "white-space: nowrap", "overflow: hidden", "text-overflow: ellipsis"]) assert.ok(text.includes(decl), decl);
  assert.match(rule(".lb-row__name"), /min-width: 0/);
  // light and dark tokens for the rim and the glow
  const tokens = read("src/styles/tokens.css");
  assert.equal((tokens.match(/--admin-border:/g) ?? []).length, 3, "light, dark, dark by device");
  assert.equal((tokens.match(/--admin-shadow:/g) ?? []).length, 3);
});

// ---------------------------------------------------------------------------------------------------------------
// 4. SQL: 005 adds is_admin, keeps the 004 boards and the grants; 001 can run again after it
// ---------------------------------------------------------------------------------------------------------------
const MIGRATIONS = "supabase/migrations";
const SQL005 = read(`${MIGRATIONS}/005_leaderboard_admin_badge.sql`);
const statements = (sql) => sql.replace(/^\s*--.*$/gm, "");

test("005 SQL: drops and re-creates the 4 leaderboard functions with is_admin, in one transaction", () => {
  const sql = statements(SQL005);
  assert.match(sql, /^\s*begin;/);
  assert.match(sql, /commit;\s*$/);
  for (const fn of ["public.get_leaderboard_daily(date, int)", "public.get_leaderboard_weekly(date, int)",
                    "public.get_leaderboard_monthly(date, int)", "sixup_private.leaderboard(date, date, int, int)"]) {
    const drop = sql.indexOf(`drop function if exists ${fn};`);
    const name = fn.slice(0, fn.indexOf("("));
    const create = sql.indexOf(`create or replace function ${name}(`);
    assert.ok(drop > 0 && create > drop, `${fn}: dropped, then created`);
  }
  const returns = [...sql.matchAll(/returns table \(([^)]*)\)/g)].map((m) => m[1]);
  assert.deepEqual(returns, Array(4).fill("rank int, display_name text, score int, is_me boolean, is_admin boolean"));
  assert.ok(sql.includes("exists (select 1 from sixup_private.admins a where a.user_id = x.user_id)"));
  assert.equal((sql.match(/security definer set search_path = ''/g) ?? []).length, 4);
  assert.doesNotMatch(sql.replace("on delete cascade", ""), /\bdelete\b|\btruncate\b|drop table|drop schema|alter table [^;]* drop/i,
    "no data is touched");
  assert.doesNotMatch(sql, /@|[0-9a-f]{8}-[0-9a-f]{4}-/i, "no admin e-mail or id");
});

test("005 SQL: the helper is the 004 board plus is_admin (windows, launch filter, ties, limit, is_me unchanged)", () => {
  const helper = (text) => {
    const start = text.indexOf("create or replace function sixup_private.leaderboard(");
    return text.slice(start, text.indexOf("$$;", start));
  };
  const v4 = helper(read(`${MIGRATIONS}/004_launch_epoch.sql`));
  const v5 = helper(SQL005);
  assert.ok(v5.includes("and r.puzzle_date >= sixup_private.epoch_date()"), "launch filter kept");
  assert.equal(v5
    .replace("is_me boolean, is_admin boolean)", "is_me boolean)")
    .replace("coalesce(x.user_id = auth.uid(), false),\n         exists (select 1 from sixup_private.admins a where a.user_id = x.user_id)\n",
             "coalesce(x.user_id = auth.uid(), false)\n"), v4, "otherwise identical to 004");
  const wrapper = (text, kind) => {
    const start = text.indexOf(`create or replace function public.get_leaderboard_${kind}(`);
    return text.slice(start, text.indexOf("$$;", start));
  };
  const v1 = read(`${MIGRATIONS}/001_phase_4c.sql`);
  for (const kind of ["daily", "weekly", "monthly"]) {
    assert.equal(wrapper(SQL005, kind).replace(", is_admin boolean)", ")"), wrapper(v1, kind), `${kind}: same window and limit`);
  }
});

test("005 SQL: the admins table and the private helper stay closed; the 3 RPCs keep their grants", () => {
  const sql = statements(SQL005);
  for (const role of ["public", "anon", "authenticated"]) {
    assert.ok(sql.includes(`revoke all on table sixup_private.admins from ${role};`), role);
  }
  assert.doesNotMatch(sql, /grant [^;]* on (table )?sixup_private\.admins/i);
  assert.doesNotMatch(sql, /grant [^;]* sixup_private\.leaderboard/i);
  assert.ok(sql.includes("revoke all on function sixup_private.leaderboard(date, date, int, int) from public, anon, authenticated;"));
  assert.ok(sql.includes("revoke all on all functions in schema sixup_private from public, anon, authenticated;"));
  for (const kind of ["daily", "weekly", "monthly"]) {
    assert.ok(sql.includes(`revoke all on function public.get_leaderboard_${kind}(date, int) from public;`), kind);
    assert.ok(sql.includes(`grant execute on function public.get_leaderboard_${kind}(date, int) to anon, authenticated;`), kind);
  }
  assert.ok(sql.indexOf("grant execute") > sql.lastIndexOf("create or replace function"), "grants after the last create");
});

test("001 SQL: drops the leaderboard functions before re-creating them, so it can run again after 005", () => {
  const sql = statements(read(`${MIGRATIONS}/001_phase_4c.sql`));
  const create = sql.indexOf("create or replace function sixup_private.leaderboard(");
  for (const fn of ["public.get_leaderboard_daily(date, int)", "public.get_leaderboard_weekly(date, int)",
                    "public.get_leaderboard_monthly(date, int)", "sixup_private.leaderboard(date, date, int, int)"]) {
    const drop = sql.indexOf(`drop function if exists ${fn};`);
    assert.ok(drop > 0 && drop < create, fn);
  }
});

test("docs: 005 is listed after 004 in the Supabase setup and in CLAUDE.md", () => {
  const setup = read("docs/supabase-setup.md");
  assert.ok(setup.includes("005_leaderboard_admin_badge.sql"));
  assert.ok(setup.indexOf("005_leaderboard_admin_badge.sql") > setup.indexOf("004_launch_epoch.sql"));
  assert.ok(read("CLAUDE.md").includes("005_leaderboard_admin_badge.sql"));
});

// ---------------------------------------------------------------------------------------------------------------
// 5. 320 px top bar and the Service Worker cache
// ---------------------------------------------------------------------------------------------------------------
test("top bar: narrow phones (≤ 360 px) tighten the gaps, the HUD and the 4 icons so 320 px never scrolls sideways", () => {
  const css = read("src/styles/main.css");
  const start = css.indexOf("@media (max-width: 360px) {");
  assert.ok(start > 0);
  const block = css.slice(start, css.indexOf("\n}", start));
  for (const decl of [".topbar { column-gap: 5px; }", ".topbar__actions { gap: 2px; }",
                      ".topbar__actions .icon-btn { width: 32px; height: 32px; border-radius: 10px; }",
                      ".hud { gap: 4px; padding: 3px 6px; }"]) assert.ok(block.includes(decl), decl);
  // the width budget at 320 px (page padding 14 px each side): logo 28 + 3 gaps + HUD + 4 icons + 3 icon gaps
  const content = 320 - 2 * 14;
  const hud = 2 * 6 + 2 * 1 + 4 + 62 + 2 * 15;            // padding, border, gap, timer (6.2ch at 15 px), 2 shields
  const used = 28 + 3 * 5 + hud + 4 * 32 + 3 * 2;
  assert.ok(used <= content, `${used} px of ${content} px`);
  assert.match(css, /@media \(max-width: 339\.98px\) \{\n  \.app:not\(\[data-view="board"\]\) \.topbar:has\(\.hud:not\(\[hidden\]\)\):has\(\.icon-btn--lb:not\(\[hidden\]\)\) \.brand__title \{ display: none; \}/);
});

test("sw.js: a cache newer than v3 (SemVer since v2.7.0) so installed apps fetch the new share text, badge and layout; every src file is precached", () => {
  const sw = read("sw.js");
  const [, major, minor] = /^const APP_VERSION = "(\d+)\.(\d+)\.(\d+)";$/m.exec(sw).map(Number);
  assert.ok(major > 2 || (major === 2 && minor >= 7), "sixup-v2.7.0 or later replaces the numeric sixup-v3 … v5 caches");
  const shell = /const SHELL = \[([\s\S]*?)\];/.exec(sw)[1];
  for (const file of ["./src/ui/shareCard.js", "./src/ui/leaderboardDrawer.js", "./src/cloud/leaderboard.js",
                      "./src/ui/dom.js", "./src/styles/main.css", "./src/styles/tokens.css", "./src/i18n/tr.js"]) {
    assert.ok(shell.includes(`"${file}"`), file);
  }
});
