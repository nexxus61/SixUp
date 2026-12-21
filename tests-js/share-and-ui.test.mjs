// SixUp 4B-2a tests — share text, share card model and drawing, share/download decision, source links,
// UTC countdown, logo badge markup and the static assets. No DOM and no network.
// Run: node --test "tests-js/**/*.test.mjs"

import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { mock, test } from "node:test";
import { fileURLToPath } from "node:url";

import { createGameState, getPublicView, lockSlot, swapSlots } from "../src/engine/index.js";
import { loadPuzzle } from "../src/data/loader.js";
import {
  DAY_MS, formatCountdown, getNextPuzzleCountdown, mountCountdown, msUntilNextUtcMidnight,
} from "../src/ui/countdown.js";
import {
  LOGO_HEAD_LENGTH, LOGO_HEAD_PATH, LOGO_MAIN_LENGTH, LOGO_MAIN_PATH, LOGO_SRC, logoBadgeMarkup, nextLogoId,
} from "../src/ui/logoBadge.js";
import { isPerfectFinish } from "../src/ui/screens.js";
import {
  CARD_HEIGHT, CARD_WIDTH, SHARE_URL, buildShareCardModel, drawShareCard, formatShareText, shareCardFile,
  shareFileName, slotTones, tileStrip,
} from "../src/ui/shareCard.js";
import { sanitizeSourceUrl, sourceRefToUrl } from "../src/ui/sourceLinks.js";
import { TOAST_TYPES } from "../src/ui/toast.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const T0 = 1_800_000_000_000;
const SOLUTION = ["A", "B", "C", "D", "E", "F"];

function syntheticPuzzle(initialOrderIds = ["B", "A", "D", "C", "F", "E"]) {
  const cardsById = {};
  SOLUTION.forEach((id, i) => {
    cardsById[id] = { id, label: `Secret Card ${id}`, sub: `Secret Place ${id}`, value: 4321 + 77 * i,
                      display: `${4321 + 77 * i} m`, sourceRef: `Wikidata Q${900 + i} P2044` };
  });
  return { dayNumber: 12, dateUtc: "2026-12-26", categoryId: "synthetic", title: "Synthetic Heights",
           prompt: "Sort these.", unit: "m", direction: "asc", sortLabel: "Lowest → Highest", cardsById,
           initialOrderIds, solutionIds: [...SOLUTION], sourceNote: "Synthetic source note." };
}

function placeAndLock(state, i, nowMs) {
  const k = state.slots.findIndex((s) => s.cardId === state.puzzle.solutionIds[i]);
  return lockSlot(k === i ? state : swapSlots(state, i, k), i, nowMs);
}

function perfectView(mode = "daily", ms = 18_400) {
  let s = createGameState(syntheticPuzzle(), { startedAtMs: T0, mode });
  for (let i = 0; i < 5; i += 1) s = placeAndLock(s, i, T0 + (ms * (i + 1)) / 5).state;
  return getPublicView(s);
}

function brokenView(mode = "daily") {
  // A locked right, then D locked in slot 2 (1 off) breaks the shield; the rest locked as they stand
  let s = createGameState(syntheticPuzzle(), { startedAtMs: T0, mode });
  s = placeAndLock(s, 0, T0 + 1000).state;
  s = lockSlot(s, 2, T0 + 2000).state;
  for (const [i, t] of [[1, 3000], [2, 4000], [3, 5000], [4, 40_200]]) s = lockSlot(s, i, T0 + t).state;
  return getPublicView(s);
}

function secretsOf(view) {
  return Object.values(view.slots).flatMap((c) => [c.label, c.sub, String(c.value), c.display, c.sourceRef]);
}

// ===========================================================================
// Share text
// ===========================================================================
test("share text: perfect shield (classic game: one Warning Shield)", () => {
  const view = perfectView();
  assert.equal(formatShareText(view), [
    "6️⃣ SixUp #12 — Synthetic Heights",
    "🏆 985 / 1000 · ⏱️ 18.4s",                                // 880 + round(120 / (1 + 8.4 / 60))
    "🟩🟩🟩🟩🟩🟩",
    "🛡️ 1/1 · 🔥 Flawless",
    "",
    "https://nexxus61.github.io/SixUp/",
  ].join("\n"));
  assert.equal(tileStrip(view), "🟩🟩🟩🟩🟩🟩");
  assert.equal(formatShareText(view, "https://example.test/").split("\n")[5], "https://example.test/");
});

test("share text: broken shield and practice label", () => {
  const view = brokenView();
  const lines = formatShareText(view).split("\n");
  assert.equal(lines[0], "6️⃣ SixUp #12 — Synthetic Heights");
  assert.equal(lines[1], `🏆 ${view.score.total} / 1000 · ⏱️ 40.2s`);
  assert.equal(lines[2], "🟩🟩🟨🟨🟨🟨");
  assert.equal(lines[2], view.slots.map((s) => s.slotEmoji).join(""), "the same squares as the engine's reveal");
  assert.equal(lines[3], "🛡️ 0/1");
  assert.equal(formatShareText(brokenView("archive")).split("\n")[0], "6️⃣ SixUp #12 (Practice) — Synthetic Heights");
  assert.equal(formatShareText(perfectView("archive")).split("\n")[0], "6️⃣ SixUp #12 (Practice) — Synthetic Heights");
  assert.throws(() => formatShareText(getPublicView(createGameState(syntheticPuzzle(), { startedAtMs: T0 }))), TypeError);
});

test("share text: no spoilers and no technical jargon", () => {
  for (const view of [perfectView(), brokenView(), brokenView("archive")]) {
    const text = formatShareText(view);
    for (const secret of secretsOf(view)) assert.ok(!text.includes(secret), `leaks ${secret}`);
    for (const jargon of ["Order", "G₀", "G0", "/15", "Base", "Speed"]) assert.ok(!text.includes(jargon), `jargon ${jargon}`);
    assert.equal(text.split("\n").length, 6, "4 lines, a blank line, the link");
  }
});

test("share text and card: real Day #5 puzzle stays spoiler-free", async () => {
  const fetchFn = async (url) => {
    const file = join(ROOT, new URL(url).pathname.replace(/^\/SixUp\//, ""));
    return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(file, "utf8")) };
  };
  const { puzzle } = await loadPuzzle({ dayNumber: 5, baseUrl: "https://nexxus61.github.io/SixUp/", fetchFn });
  let s = createGameState(puzzle, { startedAtMs: T0 });
  while (s.status === "playing") s = lockSlot(s, s.slots.findIndex((x) => x.lockState === "unlocked"), T0 + 9000).state;
  const view = getPublicView(s);
  const text = formatShareText(view);
  const model = JSON.stringify(buildShareCardModel(view));
  for (const secret of secretsOf(view)) {
    assert.ok(!text.includes(secret), `text leaks ${secret}`);
    assert.ok(!model.includes(secret), `card leaks ${secret}`);
  }
});

// ===========================================================================
// Share card
// ===========================================================================
test("share card model: data only, no card names, values or ranks", () => {
  const view = brokenView("archive");
  const model = buildShareCardModel(view);
  assert.deepEqual(model, {
    heading: "SixUp #12", practice: true, category: "Synthetic Heights",
    direction: { top: "Lowest", bottom: "Highest" }, scoreText: String(view.score.total), maxText: " / 1000",
    timeText: "00:40.2", shieldIntact: false, shieldText: "Shield Broken", toolsUsed: false,
    slots: [{ slot: 1, tone: "exact" }, { slot: 2, tone: "exact" }, { slot: 3, tone: "near" },
            { slot: 4, tone: "near" }, { slot: 5, tone: "near" }, { slot: 6, tone: "near" }],
    challenge: `Can you beat my ${view.score.total}?`, url: "nexxus61.github.io/SixUp",
  });
  assert.deepEqual(slotTones(perfectView()), Array(6).fill("exact"));
  assert.equal(shareFileName(view), "sixup-day-12.png");
  assert.equal(buildShareCardModel(perfectView()).shieldText, "Perfect Shield");
});

/** A recording 2D context, enough for drawShareCard. */
function recordingContext() {
  const calls = [];
  const target = {
    calls,
    measureText: (t) => ({ width: String(t).length * 20 }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  return new Proxy(target, {
    get(obj, key) {
      if (key in obj) return obj[key];
      return (...args) => { calls.push([key, ...args]); };
    },
    set(obj, key, value) { calls.push([`set:${String(key)}`, value]); return true; },
  });
}

test("share card drawing: 1080×1350, all texts spoiler-free, slot bars coloured by distance", () => {
  assert.deepEqual([CARD_WIDTH, CARD_HEIGHT], [1080, 1350]);
  for (const view of [perfectView(), brokenView("archive")]) {
    const ctx = recordingContext();
    drawShareCard(ctx, buildShareCardModel(view), null);
    const texts = ctx.calls.filter(([k]) => k === "fillText").map(([, t]) => t);
    const drawn = texts.join("\n");
    for (const secret of secretsOf(view)) assert.ok(!drawn.includes(secret), `draws ${secret}`);
    assert.ok(texts.includes("SixUp #12"));
    assert.ok(texts.includes(String(view.score.total)) && texts.includes(" / 1000"));
    assert.ok(texts.includes(`Can you beat my ${view.score.total}?`));
    assert.ok(texts.includes("nexxus61.github.io/SixUp"));
    for (let n = 1; n <= 6; n += 1) assert.ok(texts.includes(`#${n}`), `bar #${n}`);
    assert.equal(texts.includes("Practice"), view.mode === "archive");
    assert.ok(texts.includes(view.shieldIntact ? "Perfect Shield" : "Shield Broken"));
    const fills = ctx.calls.filter(([k]) => k === "set:fillStyle").map(([, v]) => v);
    const expected = slotTones(view).map((t) => ({ exact: "#10B981", near: "#F59E0B", far: "#EF4444" })[t]);
    const barColours = fills.filter((f) => ["#10B981", "#F59E0B", "#EF4444"].includes(f));
    assert.deepEqual(barColours, expected);
    assert.equal(fills[0], "#0D1117");                                       // Midnight Slate background
  }
});

test("share / download: system share sheet when files can be shared, download otherwise", async () => {
  const blob = new Blob(["png"], { type: "image/png" });
  const downloads = [];
  const doc = {
    body: { append() {} },
    createElement: () => ({ style: {}, click() { downloads.push(this.download); }, remove() {} }),
  };
  const urlApi = { createObjectURL: () => "blob:sixup", revokeObjectURL() {} };
  const base = { blob, fileName: "sixup-day-12.png", title: "SixUp #12", text: "t", doc, urlApi };
  const shared = [];
  const nav = (canShare, error) => ({
    canShare: () => canShare,
    share: async (data) => { shared.push(data); if (error) { const e = new Error(error); e.name = error; throw e; } },
  });

  assert.equal(await shareCardFile({ ...base, nav: nav(true) }), "shared");
  assert.equal(shared[0].files[0].name, "sixup-day-12.png");
  assert.equal(shared[0].files[0].type, "image/png");
  assert.equal(shared[0].title, "SixUp #12");
  assert.equal(downloads.length, 0);

  assert.equal(await shareCardFile({ ...base, nav: nav(true, "AbortError") }), "cancelled");     // closed: silent
  assert.equal(downloads.length, 0);

  assert.equal(await shareCardFile({ ...base, nav: nav(true, "NotAllowedError") }), "downloaded");
  assert.equal(await shareCardFile({ ...base, nav: nav(false) }), "downloaded");                  // desktop
  assert.equal(await shareCardFile({ ...base, nav: {} }), "downloaded");                           // no Web Share
  assert.deepEqual(downloads, ["sixup-day-12.png", "sixup-day-12.png", "sixup-day-12.png"]);
});

// ===========================================================================
// Source links
// ===========================================================================
test("sanitizeSourceUrl: only absolute http(s) URLs", () => {
  assert.equal(sanitizeSourceUrl("https://www.wikidata.org/wiki/Q42"), "https://www.wikidata.org/wiki/Q42");
  assert.equal(sanitizeSourceUrl("http://example.org/a?b=1"), "http://example.org/a?b=1");
  assert.equal(sanitizeSourceUrl("  HTTPS://Example.org/x "), "https://example.org/x");
  for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<b>x</b>", "vbscript:x", "ftp://x.org",
                     "//example.org", "/relative", "example.org", "", "   ", "https://", "http://user:pw@evil.org/",
                     "https://exa mple.org", null, undefined, 42, {}]) {
    assert.equal(sanitizeSourceUrl(bad), null, JSON.stringify(bad));
  }
});

test("sourceRefToUrl: explicit URL first, else the item's Wikidata page", () => {
  assert.equal(sourceRefToUrl("Wikidata Q90 P625"), "https://www.wikidata.org/wiki/Q90#P625");
  assert.equal(sourceRefToUrl("Wikidata Q243"), "https://www.wikidata.org/wiki/Q243");
  assert.equal(sourceRefToUrl("REST Countries cca3=ISL; Wikidata Q1764 P625"), "https://www.wikidata.org/wiki/Q1764#P625");
  assert.equal(sourceRefToUrl("PubChem periodic table Z=18; Wikidata Q696"), "https://www.wikidata.org/wiki/Q696");
  assert.equal(sourceRefToUrl("Wikidata Q2 P2044/P2048"), "https://www.wikidata.org/wiki/Q2#P2044");
  assert.equal(sourceRefToUrl("See https://example.org/page)."), "https://example.org/page");
  for (const none of ["World Bank NY.GDP.MKTP.CD BRB 2023", "REST Countries v3.1 cca3=MLT", "javascript:alert(1)",
                      "Wikidata Q0", "wikidata q42", "", null]) {
    assert.equal(sourceRefToUrl(none), null, String(none));
  }
});

test("source links on the real pool: 27 of 31 categories, every link a safe Wikidata page", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "data", "manifest.json"), "utf8"));
  const without = [];
  for (const c of manifest.categories) {
    const items = JSON.parse(readFileSync(join(ROOT, c.file), "utf8")).items;
    const urls = items.map((it) => sourceRefToUrl(it.sourceRef));
    if (urls.every((u) => u === null)) { without.push(c.id); continue; }
    assert.ok(urls.every((u) => u && /^https:\/\/www\.wikidata\.org\/wiki\/Q[1-9]\d*(#P[1-9]\d*)?$/.test(u)), c.id);
  }
  assert.deepEqual(without.sort(), ["countries-gdp", "countries-gdp-per-capita", "country-area", "country-population"]);
});

// ===========================================================================
// UTC countdown
// ===========================================================================
test("countdown: HH:MM:SS to the next UTC midnight", () => {
  const at = (h, m, s, ms = 0) => Date.UTC(2026, 11, 19, h, m, s, ms);
  assert.equal(getNextPuzzleCountdown(at(12, 0, 0)).text, "12:00:00");
  assert.equal(getNextPuzzleCountdown(at(21, 30, 15, 250)).text, "02:29:45");     // 2:29:44.75 rounds up
  assert.equal(getNextPuzzleCountdown(at(0, 0, 1)).text, "23:59:59");
  assert.equal(getNextPuzzleCountdown(at(23, 59, 59, 500)).text, "00:00:01");     // never 00:00:00 before midnight
  assert.equal(getNextPuzzleCountdown(at(23, 59, 59, 999)).ms, 1);
  // exactly at midnight a full day remains (the new puzzle has just arrived)
  assert.deepEqual(getNextPuzzleCountdown(Date.UTC(2026, 11, 20)), { ms: DAY_MS, text: "24:00:00" });
  // time zones do not matter: Istanbul 02:30 on Dec 20 is 23:30 UTC on Dec 19
  assert.equal(getNextPuzzleCountdown(Date.parse("2026-12-20T02:30:00+03:00")).text, "00:30:00");
  assert.equal(msUntilNextUtcMidnight(at(18, 0, 0)), 6 * 3600 * 1000);
  assert.equal(formatCountdown(0), "00:00:00");
  assert.equal(formatCountdown(-500), "00:00:00");
  assert.throws(() => msUntilNextUtcMidnight(Number.NaN), TypeError);
});

test("countdown: live node updates and one rollover call at midnight", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let now = Date.UTC(2026, 11, 19, 23, 59, 58, 0);
    const node = { textContent: "" };
    let rollovers = 0;
    const stop = mountCountdown(node, { now: () => now, onRollover: () => { rollovers += 1; } });
    assert.equal(node.textContent, "00:00:02");
    now += 1000; mock.timers.tick(1005);
    assert.equal(node.textContent, "00:00:01");
    now += 1000; mock.timers.tick(1005);
    assert.equal(rollovers, 1);
    now += 1000; mock.timers.tick(5000);
    assert.equal(rollovers, 1);
    stop();
    const node2 = { textContent: "" };
    const stop2 = mountCountdown(node2, { now: () => Date.UTC(2026, 11, 19, 10, 0, 0) });
    stop2();
    mock.timers.tick(10_000);
    assert.equal(node2.textContent, "14:00:00");
  } finally {
    mock.timers.reset();
  }
});

// ===========================================================================
// Logo badge, toast, finish helpers
// ===========================================================================
test("logo badge: unique mask ids, relative image path, geometry constants", () => {
  const a = logoBadgeMarkup({ animated: true });
  const b = logoBadgeMarkup({ animated: true });
  const idOf = (m) => m.match(/<mask id="([^"]+)-draw"/)[1];
  assert.notEqual(idOf(a), idOf(b));
  for (const m of [a, b]) {
    const id = idOf(m);
    assert.ok(m.includes(`mask="url(#${id}-draw)"`) && m.includes(`<mask id="${id}-lum"`) && m.includes(`url(#${id}-sheen)`));
    assert.equal((m.match(/href="\.\/assets\/logo-badge\.png"/g) ?? []).length, 3);
    assert.ok(m.includes(`d="${LOGO_MAIN_PATH}"`) && m.includes(`d="${LOGO_HEAD_PATH}"`));
    assert.ok(m.includes('class="lb-full"') && m.includes('class="lb-reveal"') && m.includes('class="lb-sheen"'));
  }
  assert.ok(nextLogoId() !== nextLogoId());
  const still = logoBadgeMarkup({ animated: false });
  assert.ok(still.includes('<img class="logo-badge__img" src="./assets/logo-badge.png"') && !still.includes("<svg"));
  assert.equal(LOGO_SRC, "./assets/logo-badge.png");
  // main stroke length: 268° arc of radius 86 + cubic + line (numerically)
  const bez = (t, p) => p.reduce((acc, [x, y], i) => {
    const k = [1, 3, 3, 1][i] * (1 - t) ** (3 - i) * t ** i;
    return [acc[0] + k * x, acc[1] + k * y];
  }, [0, 0]);
  const pts = [[170, 324], [170, 288], [197, 222], [241, 176]];
  let cubic = 0; let prev = bez(0, pts);
  for (let i = 1; i <= 4000; i += 1) { const q = bez(i / 4000, pts); cubic += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; }
  const length = 86 * (268 * Math.PI / 180) + cubic + Math.hypot(12, 26);
  assert.ok(LOGO_MAIN_LENGTH >= length && LOGO_MAIN_LENGTH - length < 2, `${LOGO_MAIN_LENGTH} vs ${length}`);
  assert.equal(LOGO_HEAD_LENGTH, 106);
});

test("logo + toast CSS: dash lengths match, reduced motion turns every animation off, dark toast", () => {
  const css = readFileSync(join(ROOT, "src", "styles", "main.css"), "utf8");
  assert.ok(css.includes(`stroke-dasharray: ${LOGO_MAIN_LENGTH}; stroke-dashoffset: ${LOGO_MAIN_LENGTH};`));
  assert.ok(css.includes(`stroke-dasharray: ${LOGO_HEAD_LENGTH}; stroke-dashoffset: ${LOGO_HEAD_LENGTH};`));
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  for (const rule of [".logo-badge *, .logo-badge *::after { animation: none !important; }",
                      ".logo-badge--animated .lb-full { opacity: 1; }", "stroke-dashoffset: 0;"]) {
    assert.ok(reduced.includes(rule), rule);
  }
  for (const kf of ["lb-draw", "lb-fade-in", "lb-settle", "lb-sheen", "lb-sheen-double", "lb-ambient", "lb-breathe"]) {
    assert.ok(css.includes(`@keyframes ${kf} `), kf);
  }
  assert.ok(css.includes("background: var(--toast-bg); color: var(--text);"));
  assert.ok(css.includes(".toast--success { --toast-border: #10B981; }"));
  assert.ok(css.includes(".toast--warning-yellow { --toast-border: #F59E0B; }"));
  assert.ok(css.includes(".toast--warning-red { --toast-border: #EF4444; }"));
  const tokens = readFileSync(join(ROOT, "src", "styles", "tokens.css"), "utf8");
  const dark = tokens.slice(tokens.indexOf(':root[data-theme="dark"]'), tokens.indexOf("@media (prefers-color-scheme: dark)"));
  assert.ok(dark.includes("--toast-bg: #1F2631;"));
  assert.ok(tokens.slice(0, tokens.indexOf(':root[data-theme="dark"]')).includes("--toast-bg: #FFFFFF;"));
  assert.deepEqual([...TOAST_TYPES], ["info", "success", "warning-yellow", "warning-red"]);
});

test("finish helpers: perfect finish detection", () => {
  assert.equal(isPerfectFinish(perfectView()), true);
  assert.equal(isPerfectFinish(brokenView()), false);
  assert.equal(isPerfectFinish({ correctCount: 6, score: { total: 880 } }), true);     // 6/6 after a shield break
});

test("assets: renamed logo source, new icons wired, no old placeholders", () => {
  const files = readdirSync(join(ROOT, "assets")).sort();
  assert.deepEqual(files, ["logo-badge.png", "logo-source.jpeg"]);        // the app icons live in icons/
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  assert.match(html, /<link rel="icon" type="image\/png" sizes="32x32" href="\.\/icons\/favicon-32x32\.png">/);
  assert.match(html, /class="logo-badge logo-badge--static brand-logo" style="--lb-size:28px"/);
  assert.match(html, /<img class="logo-badge__img" src="\.\/assets\/logo-badge\.png" alt="" width="28" height="28"/);
  // the one SVG the page links is the tab favicon (no old assets/icon.svg placeholder)
  assert.deepEqual([...html.matchAll(/(?:href|src)="([^"]+\.svg)"/g)].map((m) => m[1]), ["./icons/favicon.svg"]);
  const manifest = JSON.parse(readFileSync(join(ROOT, "manifest.webmanifest"), "utf8"));
  assert.ok(manifest.icons.every((i) => i.type === "image/png" && existsSync(join(ROOT, i.src.split("?")[0]))));
  assert.deepEqual(manifest.icons.map((i) => `${i.sizes}/${i.purpose}`),
    ["192x192/any", "512x512/any", "192x192/maskable", "384x384/maskable", "512x512/maskable"]);
  assert.equal(SHARE_URL, "https://nexxus61.github.io/SixUp/");
});
