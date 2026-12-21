// SixUp — cross-platform app icons: the manifest's separate "any" / "maskable" sets, the iOS apple-touch-icon, the
// tab favicons (SVG + PNG), their links on every page (also when installed from the tr/ bridge), the Service Worker
// cache and pixel-level checks of every PNG (decoded by tools/icons/png.mjs). No browser and no network.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { BOX, BRAND_BG, ICON_SPECS, emblemMarkup, faviconMarkup, insideEmblem, standaloneSvg }
  from "../tools/icons/emblem.mjs";
import { decodePng, encodePng } from "../tools/icons/png.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const png = (path) => decodePng(readFileSync(join(ROOT, path)));
const SITE = "https://nexxus61.github.io/SixUp/";
const BG = [0x0d, 0x11, 0x17];
const PAGES = { "index.html": SITE, "tr/index.html": `${SITE}tr/`, "privacy.html": SITE, "terms.html": SITE };
const MANIFEST = JSON.parse(read("manifest.webmanifest"));

const ANY = ["./icons/icon-any-192.png", "./icons/icon-any-512.png"];
const MASKABLE = ["./icons/icon-maskable-192.png", "./icons/icon-maskable-384.png", "./icons/icon-maskable-512.png"];

/** Walk every pixel: fn(x, y, [r, g, b, a], rNorm) with rNorm = distance from the centre / side. */
function eachPixel({ width, height, rgba }, fn) {
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const r = Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2) / width;
      fn(x, y, [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]], r);
    }
  }
}
const diffFromBg = ([r, g, b]) => Math.max(Math.abs(r - BG[0]), Math.abs(g - BG[1]), Math.abs(b - BG[2]));
const isBorder = (x, y, w, h, band = 1) => x < band || y < band || x >= w - band || y >= h - band;

/** Bounding box (as shares of the side) of the pixels that pass `keep`. */
function bbox(image, keep) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  let count = 0;
  eachPixel(image, (x, y, px) => {
    if (!keep(px)) return;
    count += 1;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
  });
  const s = image.width;
  return { count, left: x0 / s, top: y0 / s, right: 1 - x1 / s, bottom: 1 - y1 / s,
           cx: (x0 + x1) / 2 / s, cy: (y0 + y1) / 2 / s, height: (y1 - y0) / s };
}

// ---------------------------------------------------------------------------- the PNG codec itself
test("png codec: RGBA and RGB round trips, and it reads every shipped PNG (RGB, RGBA, palette)", () => {
  const rgba = new Uint8Array(5 * 3 * 4).map((_, i) => (i * 37) % 256);
  const back = decodePng(encodePng({ width: 5, height: 3, rgba }));
  assert.deepEqual([back.width, back.height, back.colorType, back.hasAlpha], [5, 3, 6, true]);
  assert.deepEqual([...back.rgba], [...rgba]);
  const opaque = rgba.map((v, i) => (i % 4 === 3 ? 255 : v));
  const rgb = decodePng(encodePng({ width: 5, height: 3, rgba: opaque }, { alpha: false }));
  assert.deepEqual([rgb.colorType, rgb.hasAlpha], [2, false]);
  assert.deepEqual([...rgb.rgba], [...opaque]);
  assert.throws(() => encodePng({ width: 5, height: 3, rgba }, { alpha: false }), /not opaque/);
  const card = png("icons/og-card.png");
  assert.deepEqual([card.width, card.height, card.colorType], [1200, 630, 3]);
  const badge = png("assets/logo-badge.png");
  assert.deepEqual([badge.width, badge.height, badge.colorType, badge.hasAlpha], [256, 256, 2, false]);
});

// ---------------------------------------------------------------------------- manifest
test("manifest: separate purpose \"any\" (192, 512) and \"maskable\" (192, 384, 512) PNG entries, never \"any maskable\"", () => {
  for (const icon of MANIFEST.icons) {
    assert.equal(icon.type, "image/png", icon.src);
    assert.ok(["any", "maskable"].includes(icon.purpose), `one purpose per entry: ${icon.src} → "${icon.purpose}"`);
    assert.doesNotMatch(JSON.stringify(icon), /any maskable|maskable any/);
    assert.match(icon.sizes, /^\d+x\d+$/, "one exact size per entry");
    const image = png(icon.src);
    assert.equal(`${image.width}x${image.height}`, icon.sizes, `${icon.src}: real pixels match the declared sizes`);
  }
  const by = (purpose) => MANIFEST.icons.filter((i) => i.purpose === purpose);
  assert.deepEqual(by("any").map((i) => [i.src, i.sizes]), [[ANY[0], "192x192"], [ANY[1], "512x512"]]);
  assert.deepEqual(by("maskable").map((i) => [i.src, i.sizes]),
    [[MASKABLE[0], "192x192"], [MASKABLE[1], "384x384"], [MASKABLE[2], "512x512"]]);
  assert.doesNotMatch(read("manifest.webmanifest"), /any maskable|maskable any/);
});

test("manifest: colours are the dark --bg #0D1117; id / start_url / scope resolve to /SixUp/ from every page", () => {
  assert.equal(MANIFEST.background_color, "#0D1117");
  assert.equal(MANIFEST.theme_color, "#0D1117");
  assert.equal(BRAND_BG, "#0D1117");
  const tokens = read("src/styles/tokens.css");
  const dark = tokens.slice(tokens.indexOf(':root[data-theme="dark"]'));
  assert.match(dark, /--bg: #0D1117;/);
  assert.equal(MANIFEST.display, "standalone");
  for (const [page, pageUrl] of Object.entries(PAGES)) {
    const href = /<link rel="manifest" href="([^"]+)">/.exec(read(page))?.[1];
    assert.ok(href, `${page} links the manifest`);
    const manifestUrl = new URL(href, pageUrl).href;
    assert.equal(manifestUrl, `${SITE}manifest.webmanifest`, page);
    // members resolve against the manifest's own URL, so installing from /SixUp/tr/ gives the same app
    assert.equal(new URL(MANIFEST.id, manifestUrl).href, SITE);
    assert.equal(new URL(MANIFEST.start_url, manifestUrl).href, SITE);
    assert.equal(new URL(MANIFEST.scope, manifestUrl).href, SITE);
    assert.ok(pageUrl.startsWith(new URL(MANIFEST.scope, manifestUrl).href), `${page} is inside the app scope`);
    for (const icon of MANIFEST.icons) assert.ok(new URL(icon.src, manifestUrl).href.startsWith(`${SITE}icons/`));
  }
});

// ---------------------------------------------------------------------------- HTML entrypoints
test("pages: index, tr bridge, privacy and terms link the same favicons, apple-touch-icon and manifest", () => {
  const expected = {
    manifest: `${SITE}manifest.webmanifest`,
    "icon image/png 32x32": `${SITE}icons/favicon-32x32.png`,
    "icon image/png 16x16": `${SITE}icons/favicon-16x16.png`,
    "icon image/svg+xml": `${SITE}icons/favicon.svg`,
    "apple-touch-icon 180x180": `${SITE}icons/apple-touch-icon.png`,
  };
  for (const [page, pageUrl] of Object.entries(PAGES)) {
    const html = read(page);
    const head = /<head>([\s\S]*?)<\/head>/.exec(html)[1];
    const links = {};
    for (const [tag] of head.matchAll(/<link [^>]*>/g)) {
      const rel = /rel="([^"]+)"/.exec(tag)[1];
      if (!["icon", "apple-touch-icon", "manifest"].includes(rel)) continue;
      const key = [rel, /type="([^"]+)"/.exec(tag)?.[1], /sizes="([^"]+)"/.exec(tag)?.[1]].filter(Boolean).join(" ");
      const href = /href="([^"]+)"/.exec(tag)[1];
      assert.ok(href.startsWith(page.startsWith("tr/") ? "../" : "./"), `${page}: relative ${href}`);
      assert.ok(existsSync(join(ROOT, dirname(page), href)), `${page}: missing ${href}`);
      links[key] = new URL(href, pageUrl).href;
      if (rel !== "manifest" && /sizes="(\d+)x(\d+)"/.test(tag)) {
        const [, w, h] = /sizes="(\d+)x(\d+)"/.exec(tag);
        const image = png(join(dirname(page), href));
        assert.deepEqual([image.width, image.height], [Number(w), Number(h)], `${page}: ${href} sizes`);
      }
    }
    assert.deepEqual(links, expected, page);
    assert.match(head, /<meta name="theme-color" content="#0D1117">/, page);
    assert.doesNotMatch(head, /apple-touch-startup-image|rel="shortcut icon"|favicon\.ico/, page);
    for (const old of ["icon-192.png", "icon-512.png", "icon-512-maskable.png", "favicon-32.png"]) {
      assert.ok(!html.includes(old), `${page}: stale ${old}`);
    }
    // every image the page shows from icons/ exists
    for (const [, src] of html.matchAll(/<img [^>]*src="([^"]*icons\/[^"]+)"/g)) {
      assert.ok(existsSync(join(ROOT, dirname(page), src)), `${page}: ${src}`);
    }
  }
  // the legal pages show the opaque tile (like the in-app badge); the dark tr/ bridge the floating emblem
  for (const page of ["privacy.html", "terms.html"]) {
    assert.ok(read(page).includes('<img src="./icons/apple-touch-icon.png" alt="" width="32" height="32">'), page);
  }
  assert.ok(read("tr/index.html").includes('<img src="../icons/icon-any-192.png" alt="" width="72" height="72">'));
});

test("files: old icons are gone, no root favicon.ico, the generated SVGs match tools/icons/emblem.mjs", () => {
  for (const old of ["icon-192.png", "icon-512.png", "icon-512-maskable.png", "favicon-32.png"]) {
    assert.equal(existsSync(join(ROOT, "icons", old)), false, old);
  }
  assert.equal(existsSync(join(ROOT, "favicon.ico")), false);
  assert.equal(read("icons/favicon.svg"),
    standaloneSvg({ height: ICON_SPECS.favicon.height, markup: faviconMarkup({ id: "f", adaptive: true }) }));
  assert.equal(read("tools/icons/sixup-emblem.svg"),
    standaloneSvg({ height: ICON_SPECS.any.height, markup: emblemMarkup({ id: "e" }) }));
});

test("favicon.svg: small, self-contained, scalable, transparent, contour follows the colour scheme", () => {
  const svg = read("icons/favicon.svg");
  assert.ok(Buffer.byteLength(svg) < 8 * 1024, `${Buffer.byteLength(svg)} bytes`);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[\d. -]+">/);
  assert.doesNotMatch(svg, /<svg[^>]* (?:width|height)=/, "no fixed size: it scales to the tab");
  assert.doesNotMatch(svg, /<script|<image|href="http|xlink:href|<foreignObject|<filter/);
  assert.doesNotMatch(svg.replace(/<mask[\s\S]*?<\/mask>/g, ""), /<rect/, "no background rectangle (only the fade mask's)");
  assert.match(svg, /@media \(prefers-color-scheme:dark\)/);
  const [x, y, w, h] = /viewBox="([^"]+)"/.exec(svg)[1].split(" ").map(Number);
  assert.equal(w, h, "square");
  assert.ok(Math.abs(x + w / 2 - BOX.cx) < 0.1 && Math.abs(y + h / 2 - BOX.cy) < 0.1, "emblem centred");
  assert.ok(Math.abs(BOX.height / h - ICON_SPECS.favicon.height) < 1e-3, "emblem fills 96 % of the tab icon");
});

// ---------------------------------------------------------------------------- pixels: maskable
test("maskable PNGs: fully opaque, exact #0D1117 edge to edge, every non-background pixel inside the 80 % safe circle", () => {
  for (const file of MASKABLE) {
    const image = png(file);
    assert.equal(image.colorType, 2, `${file}: stored as RGB, no alpha channel at all`);
    let outside = 0; let visible = 0; let edgeOff = 0; let maxR = 0;
    eachPixel(image, (x, y, px, r) => {
      assert.equal(px[3], 255);
      const d = diffFromBg(px);
      if (isBorder(x, y, image.width, image.height, 2) && d !== 0) edgeOff += 1;
      if (d !== 0) {
        maxR = Math.max(maxR, r);
        if (r >= 0.4) outside += 1;
      }
      if (d > 24) visible += 1;
    });
    assert.equal(edgeOff, 0, `${file}: edges and corners are exact #0D1117 (no white or off-colour frame)`);
    assert.equal(outside, 0, `${file}: nothing outside the safe circle (radius 40 % of the side)`);
    assert.ok(maxR < 0.39, `${file}: art and glow end at r = ${maxR.toFixed(3)}, before the safe-circle edge`);
    assert.ok(visible > image.width * image.height * 0.08, `${file}: the emblem is there (${visible} px)`);
    const box = bbox(image, (px) => diffFromBg(px) > 24);
    assert.ok(Math.abs(box.cx - 0.5) < 0.03 && Math.abs(box.cy - 0.5) < 0.03, `${file}: centred`);
    assert.ok(box.height > 0.55 && box.height < 0.68, `${file}: emblem height ${box.height.toFixed(3)}`);
    // the ring's hole shows the background: a floating emblem, not a filled badge
    const holeX = Math.round(image.width / 2);
    const holeY = Math.round(image.height / 2 + ((1296 - BOX.cy) / BOX.height) * ICON_SPECS.maskable.height * image.height);
    const hole = image.rgba.subarray((holeY * image.width + holeX) * 4, (holeY * image.width + holeX) * 4 + 3);
    assert.ok(diffFromBg([...hole]) < 40, `${file}: ring hole is dark`);
  }
});

// ---------------------------------------------------------------------------- pixels: any
test("any PNGs: transparent edges and corners (no tile, no frame), centred floating emblem with ~12 % padding", () => {
  for (const file of ANY) {
    const image = png(file);
    assert.equal(image.colorType, 6, `${file}: RGBA`);
    const s = image.width;
    const band = Math.round(s * 0.04);
    let edgeAlpha = 0; let transparent = 0;
    eachPixel(image, (x, y, px) => {
      if (isBorder(x, y, s, s, band) && px[3] !== 0) edgeAlpha += 1;
      if (px[3] === 0) transparent += 1;
    });
    assert.equal(edgeAlpha, 0, `${file}: the outer 4 % is fully transparent (alpha 0)`);
    for (const [x, y] of [[0, 0], [s - 1, 0], [0, s - 1], [s - 1, s - 1]]) {
      assert.equal(image.rgba[(y * s + x) * 4 + 3], 0, `${file}: corner ${x},${y}`);
    }
    assert.ok(transparent > s * s * 0.5, `${file}: mostly transparent, no backing square`);
    const solid = bbox(image, (px) => px[3] >= 128);
    assert.ok(solid.count > s * s * 0.12, `${file}: emblem present`);
    assert.ok(Math.abs(solid.cx - 0.5) < 0.02 && Math.abs(solid.cy - 0.5) < 0.02, `${file}: centred`);
    for (const side of ["top", "bottom"]) {
      assert.ok(solid[side] >= 0.1 && solid[side] <= 0.13, `${file}: ${side} padding ${solid[side].toFixed(3)}`);
    }
    const any = bbox(image, (px) => px[3] > 0);
    for (const side of ["left", "right", "top", "bottom"]) {
      assert.ok(any[side] >= 0.04, `${file}: shadow and glow never touch the ${side} edge (${any[side].toFixed(3)})`);
    }
    // the hole of the ring is see-through
    const holeY = Math.round(s / 2 + ((1296 - BOX.cy) / BOX.height) * ICON_SPECS.any.height * s);
    assert.equal(image.rgba[(holeY * s + Math.round(s / 2)) * 4 + 3], 0, `${file}: ring hole transparent`);
    // no white frame or rim anywhere near the edge
    let whiteNearEdge = 0;
    eachPixel(image, (x, y, px) => {
      if (isBorder(x, y, s, s, Math.round(s * 0.08)) && px[3] > 0 && Math.min(px[0], px[1], px[2]) > 200) whiteNearEdge += 1;
    });
    assert.equal(whiteNearEdge, 0, `${file}: no white pixels near the edge`);
  }
});

// ---------------------------------------------------------------------------- pixels: apple-touch-icon
test("apple-touch-icon: 180 × 180, fully opaque, exact #0D1117 edges, no baked rounded corners", () => {
  const image = png("icons/apple-touch-icon.png");
  assert.deepEqual([image.width, image.height, image.colorType], [180, 180, 2]);
  let edgeOff = 0;
  eachPixel(image, (x, y, px, r) => {
    assert.equal(px[3], 255);
    if ((isBorder(x, y, 180, 180, 4) || r > 0.45) && diffFromBg(px) !== 0) edgeOff += 1;
  });
  assert.equal(edgeOff, 0, "edges, corners and everything past r = 0.45 are exact #0D1117");
  const box = bbox(image, (px) => diffFromBg(px) > 24);
  assert.ok(Math.abs(box.cx - 0.5) < 0.03 && Math.abs(box.cy - 0.5) < 0.03, "centred");
  assert.ok(box.height > 0.62 && box.height < 0.74, `emblem height ${box.height.toFixed(3)}`);
});

// ---------------------------------------------------------------------------- pixels: favicons
test("favicon PNGs: 16 and 32 px, transparent corners, the emblem fills the tab icon", () => {
  for (const [file, size] of [["icons/favicon-16x16.png", 16], ["icons/favicon-32x32.png", 32]]) {
    const image = png(file);
    assert.deepEqual([image.width, image.height, image.colorType], [size, size, 6], file);
    for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) {
      assert.equal(image.rgba[(y * size + x) * 4 + 3], 0, `${file}: corner ${x},${y} transparent (no dark box)`);
    }
    let transparent = 0;
    eachPixel(image, (x, y, px) => { if (px[3] === 0) transparent += 1; });
    assert.ok(transparent > size * size * 0.3, `${file}: no backing square`);
    const box = bbox(image, (px) => px[3] >= 128);
    assert.ok(box.height >= 0.85, `${file}: emblem height ${box.height.toFixed(3)}`);
    // indigo arrow at the top and a silver ring at the bottom
    const top = bbox(image, (px) => px[3] >= 128 && px[2] > px[0] + 40);
    assert.ok(top.top < 0.15, `${file}: indigo arrow head at the top`);
    const silver = bbox(image, (px) => px[3] >= 200 && Math.min(px[0], px[1], px[2]) > 200);
    assert.ok(silver.count > 0 && silver.bottom < 0.3, `${file}: silver ring at the bottom`);
  }
});

// ---------------------------------------------------------------------------- brand fidelity
test("brand: the vector emblem traces the original 3D artwork (icons/logo-source.png), silhouette IoU ≥ 0.97", () => {
  const source = png("icons/logo-source.png");
  let inter = 0; let union = 0;
  for (let y = 4; y < 2048; y += 8) {
    for (let x = 4; x < 2048; x += 8) {
      const i = (y * 2048 + x) * 4;
      const art = Math.max(source.rgba[i], source.rgba[i + 1], source.rgba[i + 2]) > 70;
      const vec = insideEmblem(x, y);
      if (art && vec) inter += 1;
      if (art || vec) union += 1;
    }
  }
  assert.ok(inter / union >= 0.97, `IoU ${(inter / union).toFixed(4)}`);
  // colours: the rendered icon keeps the silver loop and the indigo arrow
  const icon = png(ANY[1]);
  const at = (ax, ay) => {
    const k = (ICON_SPECS.any.height * 512) / BOX.height;
    const x = Math.round(256 + (ax - BOX.cx) * k);
    const y = Math.round(256 + (ay - BOX.cy) * k);
    return [...icon.rgba.subarray((y * 512 + x) * 4, (y * 512 + x) * 4 + 4)];
  };
  const ringRight = at(1023 + 339, 1296);
  assert.ok(ringRight[3] === 255 && Math.min(...ringRight.slice(0, 3)) > 200, `silver loop ${ringRight}`);
  const head = at(1150, 560);
  assert.ok(head[3] === 255 && head[2] > head[0] + 60 && head[2] > 150, `indigo arrow head ${head}`);
});

// ---------------------------------------------------------------------------- Service Worker
test("sw.js: precaches the new favicons and icons, never the old ones, in a cache named after the app version", () => {
  const sw = read("sw.js");
  // v5 was the last numeric cache; since v2.7.0 the cache is sixup-v<APP_VERSION> (tests-js/app-updater.test.mjs)
  assert.match(sw, /^const CACHE_NAME = `\$\{CACHE_PREFIX\}v\$\{APP_VERSION\}`;$/m);
  assert.doesNotMatch(sw, /CACHE_VERSION/);
  const shell = [...(/const SHELL = \[([\s\S]*?)\];/.exec(sw)[1]).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  for (const file of ["./icons/favicon.svg", "./icons/favicon-32x32.png", "./icons/favicon-16x16.png",
                      "./icons/apple-touch-icon.png", "./icons/icon-any-192.png", "./icons/icon-maskable-192.png"]) {
    assert.ok(shell.includes(file), file);
    assert.ok(existsSync(join(ROOT, file)), file);
  }
  assert.ok(!/icon-192\.png|icon-512\.png|icon-512-maskable|favicon-32\.png/.test(sw), "no stale icon paths");
  assert.ok(!shell.some((path) => path.includes("tools/")), "the icon generator is never served");
});
