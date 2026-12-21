// SixUp — iOS / iPadOS Home Screen status bar: no pure #000000 band above the app in either theme.
// Every colour the browser can paint the status bar, the overscroll area or the launch screen with must be the
// exact --bg of the active theme: the theme-color meta (pre-paint and on every theme change), the manifest colours,
// the html and body backgrounds. The status bar style stays "default" (never "black", which forces #000000; never
// "black-translucent", whose white text would vanish on the light theme).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { THEME_COLORS, initTheme } from "../src/ui/theme.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const head = (html) => /<head>([\s\S]*?)<\/head>/.exec(html)[1];

/** --bg declared inside the first CSS block that opens with `selector {`. */
function bgOf(css, selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `tokens.css: ${selector}`);
  const block = css.slice(start, css.indexOf("}", start));
  return /--bg:\s*(#[0-9A-Fa-f]{6});/.exec(block)[1];
}

const TOKENS = read("src/styles/tokens.css");
const BG = {
  light: bgOf(TOKENS, ":root"),
  dark: bgOf(TOKENS, ':root[data-theme="dark"]'),
  darkFallback: bgOf(TOKENS, ":root:not([data-theme])"),
};

test("THEME_COLORS are the exact --bg tokens of the dark and light themes", () => {
  assert.deepEqual(BG, { light: "#F8FAFC", dark: "#0D1117", darkFallback: "#0D1117" });
  assert.equal(THEME_COLORS.dark, BG.dark);
  assert.equal(THEME_COLORS.light, BG.light);
});

test("manifest theme_color and background_color are the dark theme's --bg (never pure black)", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.theme_color, BG.dark);
  assert.equal(manifest.background_color, BG.dark);
  assert.equal(manifest.display, "standalone");
});

test("index.html: edge-to-edge viewport, default status bar style, theme-color starts on the dark --bg", () => {
  const h = head(read("index.html"));
  assert.match(h, /<meta name="viewport" content="[^"]*\bviewport-fit=cover\b[^"]*">/);
  const styles = [...h.matchAll(/<meta name="apple-mobile-web-app-status-bar-style" content="([^"]*)">/g)].map((m) => m[1]);
  assert.deepEqual(styles, ["default"], "one status bar style tag, and it is default");
  assert.doesNotMatch(read("index.html"), /status-bar-style" content="black/);
  const themeColors = [...h.matchAll(/<meta name="theme-color" content="([^"]*)"[^>]*>/g)].map((m) => m[1]);
  assert.deepEqual(themeColors, [BG.dark], "one theme-color tag, on the dark --bg");
  assert.ok(!/#000000|#000\b/i.test(h), "no pure black anywhere in <head>");
});

for (const page of ["index.html", "privacy.html", "terms.html"]) {
  /** Runs the page's pre-paint theme script with a saved preference and a device setting. */
  const prePaint = (savedTheme, systemDark) => {
    const html = read(page);
    const script = [...head(html).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
      .find((code) => code.includes("sixup:v1:theme"));
    assert.ok(script, `${page}: pre-paint theme script`);
    const attrs = {};
    const meta = { content: BG.dark, setAttribute(name, value) { this[name] = value; } };
    const listeners = [];
    const media = { matches: systemDark, addEventListener: (type, fn) => listeners.push(fn) };
    vm.runInNewContext(script, {
      window: {
        localStorage: { getItem: (key) => (key === "sixup:v1:theme" ? savedTheme : null) },
        matchMedia: () => media,
      },
      document: {
        documentElement: { setAttribute: (name, value) => { attrs[name] = value; } },
        querySelector: (selector) => (selector === 'meta[name="theme-color"]' ? meta : null),
      },
    });
    return { theme: attrs["data-theme"], color: meta.content, attrs, meta, listeners };
  };

  test(`${page}: pre-paint theme-color is the --bg of the saved or device theme`, () => {
    for (const [saved, systemDark, theme] of [
      ["dark", false, "dark"], ["light", true, "light"],
      [null, true, "dark"], [null, false, "light"], ["system", true, "dark"], ["system", false, "light"],
    ]) {
      const out = prePaint(saved, systemDark);
      assert.equal(out.theme, theme, `${page}: ${saved} / system dark ${systemDark}`);
      assert.equal(out.color, theme === "dark" ? BG.dark : BG.light, `${page}: ${saved} / system dark ${systemDark}`);
    }
  });

  if (page !== "index.html") {
    // index.html hands live changes to src/ui/theme.js; the legal pages follow the device themselves
    test(`${page}: with the system theme, theme-color follows the device switching dark / light`, () => {
      const out = prePaint("system", true);
      assert.equal(out.listeners.length, 1);
      out.listeners[0]({ matches: false });
      assert.equal(out.meta.content, BG.light);
      assert.equal(out.attrs["data-theme"], "light");
      out.listeners[0]({ matches: true });
      assert.equal(out.meta.content, BG.dark);
      assert.equal(out.attrs["data-theme"], "dark");
      const again = prePaint("light", true);
      assert.equal(again.listeners.length, 0, "an explicit choice never follows the device");
    });
  }
}

test("theme.js keeps theme-color on the active --bg on every toggle and device change", () => {
  let saved = "system";
  let changeListener = null;
  const media = { matches: true, addEventListener: (type, fn) => { changeListener = fn; } };
  const meta = { content: "", setAttribute(name, value) { this[name] = value; } };
  const root = { attrs: {}, setAttribute(name, value) { this.attrs[name] = value; }, getAttribute(name) { return this.attrs[name]; } };
  const win = { matchMedia: () => media, document: { querySelector: () => meta } };
  const theme = initTheme({ store: { getTheme: () => saved, setTheme: (p) => { saved = p; } }, root, win });
  assert.equal(meta.content, BG.dark);
  theme.setPreference("light");
  assert.equal(meta.content, BG.light);
  assert.equal(root.attrs["data-theme"], "light");
  theme.setPreference("dark");
  assert.equal(meta.content, BG.dark);
  theme.setPreference("system");
  media.matches = false;
  changeListener();
  assert.equal(meta.content, BG.light);
});

test("html and body both paint the theme background (no #000000 / #FFFFFF under the status bar or on overscroll)", () => {
  const css = read("src/styles/main.css");
  assert.match(css, /^html, body \{[^}]*background-color: var\(--bg\);[^}]*\}/m);
  // the critical inline style of index.html uses the same hex values as --bg, at zero specificity
  const h = head(read("index.html"));
  assert.ok(h.includes(`:where(html[data-theme="dark"]) { background-color: ${BG.dark}; }`));
  assert.ok(h.includes(`:where(html[data-theme="light"]) { background-color: ${BG.light}; }`));
  for (const page of ["privacy.html", "terms.html"]) {
    const style = /<style>([\s\S]*?)<\/style>/.exec(head(read(page)))[1];
    assert.match(style, /\n {4}html \{[^}]*background-color: var\(--bg\);[^}]*\}/, `${page}: html`);
    assert.match(style, /\n {4}body \{[^}]*background: var\(--bg\);[^}]*\}/, `${page}: body`);
  }
});

test("safe-area insets pad the app frame and the legal pages (0 in a normal tab, the notch / status bar in a Home Screen app)", () => {
  const css = read("src/styles/main.css");
  assert.match(css, /\.app \{[^}]*padding: env\(safe-area-inset-top\) env\(safe-area-inset-right\) env\(safe-area-inset-bottom\) env\(safe-area-inset-left\);/);
  for (const page of ["privacy.html", "terms.html"]) {
    assert.match(read(page), /padding: env\(safe-area-inset-top\) env\(safe-area-inset-right\) env\(safe-area-inset-bottom\) env\(safe-area-inset-left\);/);
  }
});
