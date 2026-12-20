// SixUp — native dark-mode signals: every HTML page tells the browser it supports both colour schemes
// (`color-scheme: dark light`) and tells Dark Reader-style extensions (Dark Reader, Noir) that it ships its own
// dark theme (`darkreader-lock`), so they leave SixUp's colours and surfaces alone.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const head = (html) => /<head>([\s\S]*?)<\/head>/.exec(html)[1];

const PAGES = ["index.html", "privacy.html", "terms.html", "tr/index.html"];
const COLOR_SCHEME = '<meta name="color-scheme" content="dark light">';
const DARKREADER_LOCK = '<meta name="darkreader-lock">';

test("every HTML page signals its built-in dark / light theme once, in <head>", () => {
  for (const page of PAGES) {
    const html = read(page);
    const h = head(html);
    assert.equal(h.split(COLOR_SCHEME).length - 1, 1, `${page}: one color-scheme "dark light" tag`);
    assert.equal(h.split(DARKREADER_LOCK).length - 1, 1, `${page}: one darkreader-lock tag`);
    // no other color-scheme / darkreader-lock tag anywhere on the page (in <head> or out of it)
    assert.equal([...html.matchAll(/<meta name="color-scheme"/g)].length, 1, `${page}: no duplicate color-scheme`);
    assert.equal([...html.matchAll(/<meta name="darkreader-lock"/g)].length, 1, `${page}: no duplicate darkreader-lock`);
  }
});

test("legal pages keep the same dark-mode signals as each other", () => {
  const signals = (page) => head(read(page)).match(/<meta name="(?:color-scheme|darkreader-lock|theme-color)"[^>]*>/g);
  assert.deepEqual(signals("terms.html"), signals("privacy.html"));
});
