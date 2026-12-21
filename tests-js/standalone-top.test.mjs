// SixUp — Home Screen app (display-mode: standalone) top edge.
// The status bar style stays "default" (readable dark text on light, light text on dark); instead the app frame
// leaves a small, clean gap below the status bar and keeps the strip under it a solid --bg. A normal browser tab
// never matches display-mode: standalone, so its frame is exactly the safe-area padding of the status-bar fix.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const CSS = read("src/styles/main.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** Every `@media <query> { … }` block (brace-matched) whose query mentions display-mode. */
function displayModeBlocks(css) {
  const blocks = [];
  for (const m of css.matchAll(/@media ([^{]*display-mode[^{]*)\{/g)) {
    let depth = 1;
    let i = m.index + m[0].length;
    for (; depth > 0 && i < css.length; i += 1) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") depth -= 1;
    }
    blocks.push({ query: m[1].trim(), body: css.slice(m.index + m[0].length, i - 1) });
  }
  return blocks;
}
const BLOCKS = displayModeBlocks(CSS);
const gapIn = (body) => Number(/--standalone-top-gap:\s*(\d+)px;/.exec(body)?.[1]);

test("status bar style stays default (never black / black-translucent)", () => {
  const html = read("index.html");
  const styles = [...html.matchAll(/<meta name="apple-mobile-web-app-status-bar-style" content="([^"]*)">/g)].map((m) => m[1]);
  assert.deepEqual(styles, ["default"]);
  assert.doesNotMatch(html, /black-translucent/);
});

test("every display-mode rule is standalone-only, so a browser tab keeps the plain safe-area frame", () => {
  assert.ok(BLOCKS.length >= 3);
  for (const { query } of BLOCKS) assert.match(query, /^\(display-mode: standalone\)/, query);
  const base = /\n\.app \{([^}]*)\}/.exec(CSS)[1];
  assert.match(base, /padding: env\(safe-area-inset-top\) env\(safe-area-inset-right\) env\(safe-area-inset-bottom\) env\(safe-area-inset-left\);/);
  assert.doesNotMatch(base, /standalone-top-gap/);
  // nothing outside the standalone blocks uses the gap
  let outside = CSS;
  for (const { body } of BLOCKS) outside = outside.replace(body, "");
  assert.doesNotMatch(outside, /standalone-top-gap/);
});

test("standalone: the top bar starts a 10–20 px gap below the status bar (16 phone, 18 tablet, 10 short phone)", () => {
  const main = BLOCKS.find((b) => b.query === "(display-mode: standalone)");
  assert.ok(main);
  assert.match(main.body, /\.app \{[^}]*padding-top: calc\(env\(safe-area-inset-top, 0px\) \+ var\(--standalone-top-gap\)\);/);
  assert.equal(gapIn(main.body), 16);
  const tablet = BLOCKS.find((b) => b.query === "(display-mode: standalone) and (min-width: 640px)");
  assert.equal(gapIn(tablet.body), 18);
  const short = BLOCKS.find((b) => b.query === "(display-mode: standalone) and (max-width: 639.98px) and (max-height: 700px)");
  assert.equal(gapIn(short.body), 10);
  for (const gap of [16, 18, 10]) assert.ok(gap >= 10 && gap <= 20);
  // the short-phone step comes after the base one, so it wins on an iPhone SE
  assert.ok(CSS.indexOf(short.query) > CSS.indexOf(main.query));
  // iPad landscape gives the briefing's own top padding back so Play stays on the first screen
  const ipad = BLOCKS.find((b) => b.query === "(display-mode: standalone) and (min-width: 640px) and (max-height: 860px)");
  assert.match(ipad.body, /\.app \.briefing \{ padding-top: 4px; \}/);
});

test("standalone: a solid --bg strip as tall as the status bar keeps the top edge quiet", () => {
  const main = BLOCKS.find((b) => b.query === "(display-mode: standalone)");
  const strip = /\.app::before \{([^}]*)\}/.exec(main.body)[1];
  assert.match(strip, /content: "";/);
  assert.match(strip, /position: fixed;/);
  assert.match(strip, /top: 0; left: 0; right: 0;/);
  assert.match(strip, /height: env\(safe-area-inset-top, 0px\);/);
  assert.match(strip, /background-color: var\(--bg\);/);
  assert.match(strip, /pointer-events: none;/);
  const z = Number(/z-index: (\d+);/.exec(strip)[1]);
  assert.ok(z > 10 && z < 100, "above a dragged card (10), below the crash card (100) and the toast (200)");
  // no gradient, shadow or glow anywhere in the standalone rules
  for (const { body } of BLOCKS) assert.doesNotMatch(body, /gradient|shadow|filter|glow/);
});

test("the top-bar logo is the static badge (no ambient glow next to the status bar)", () => {
  const html = read("index.html");
  const logo = /<span class="([^"]*brand-logo[^"]*)"[^>]*>([\s\S]*?)<\/span><\/span>/.exec(html);
  assert.ok(logo);
  assert.match(logo[1], /logo-badge--static/);
  assert.doesNotMatch(logo[1], /logo-badge--animated/);
  assert.doesNotMatch(logo[2], /logo-badge__glow/);
  assert.doesNotMatch(/\n\.topbar \{([^}]*)\}/.exec(CSS)[1], /shadow|gradient/);
});

test("sw.js: a cache newer than v4 (SemVer since v2.7.0) so installed apps fetch the new standalone frame", () => {
  const [, major, minor] = /^const APP_VERSION = "(\d+)\.(\d+)\.(\d+)";$/m.exec(read("sw.js")).map(Number);
  assert.ok(major > 2 || (major === 2 && minor >= 7), "sixup-v2.7.0 or later replaces the numeric sixup-v4 cache");
});
