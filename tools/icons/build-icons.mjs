// SixUp — icon generator: renders the vector emblem (tools/icons/emblem.mjs) into every platform icon.
//
//   node tools/icons/build-icons.mjs
//
// An offline design tool, not part of the app (the app has no build step and loads none of this): it needs
// Playwright with Chromium (`require("playwright")`), which renders the SVG at 4× (8× for the favicons) of the
// target size; the supersampled pixels are averaged here with premultiplied alpha (an exact box filter: clean
// anti-aliasing, no resampling ringing) and written as lossless PNGs by tools/icons/png.mjs.
//
// Output (icons/):
//   icon-any-192.png, icon-any-512.png          purpose "any": transparent, emblem only (12 % padding)
//   icon-maskable-192/384/512.png               purpose "maskable": opaque, exact #0D1117 edge to edge, emblem and
//                                               glow inside the 40 % safe circle (a window clears anything past 39 %)
//   apple-touch-icon.png (180)                  opaque, exact #0D1117, no baked corners (iOS masks it)
//   favicon-32x32.png, favicon-16x16.png        transparent, flat-shaded tab mark with a deep-indigo contour
//   favicon.svg                                 the same tab mark as a vector, contour adapts to the colour scheme
// and tools/icons/sixup-emblem.svg, the full 3D master as a standalone vector.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { BRAND_BG, ICON_SPECS, emblemMarkup, faviconMarkup, placeEmblem, standaloneSvg } from "./emblem.mjs";
import { encodePng } from "./png.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ICONS = join(ROOT, "icons");

export const JOBS = [
  { file: "icon-any-192.png", size: 192, spec: "any" },
  { file: "icon-any-512.png", size: 512, spec: "any" },
  { file: "icon-maskable-192.png", size: 192, spec: "maskable" },
  { file: "icon-maskable-384.png", size: 384, spec: "maskable" },
  { file: "icon-maskable-512.png", size: 512, spec: "maskable" },
  { file: "apple-touch-icon.png", size: 180, spec: "apple" },
  { file: "favicon-32x32.png", size: 32, spec: "favicon" },
  { file: "favicon-16x16.png", size: 16, spec: "favicon" },
];

const MASKABLE_WINDOW = [0.38, 0.39];    // full art up to 38 % of the side from the centre, nothing past 39 %
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

/** Render an SVG at size × factor in Chromium and box-average it down: premultiplied RGB (0–255) + alpha (0–1). */
async function renderAveraged(page, svg, size, factor) {
  const base64 = await page.evaluate(async ({ svg: source, size: s, factor: k }) => {
    const n = s * k;
    const img = new Image();
    img.src = `data:image/svg+xml;base64,${btoa(source)}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = n;
    canvas.height = n;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, n, n);
    const d = ctx.getImageData(0, 0, n, n).data;
    const out = new Float32Array(s * s * 4);
    for (let y = 0; y < s; y += 1) {
      for (let x = 0; x < s; x += 1) {
        let r = 0; let g = 0; let b = 0; let a = 0;
        for (let j = 0; j < k; j += 1) {
          for (let i = 0; i < k; i += 1) {
            const p = ((y * k + j) * n + (x * k + i)) * 4;
            const alpha = d[p + 3] / 255;
            r += d[p] * alpha; g += d[p + 1] * alpha; b += d[p + 2] * alpha; a += alpha;
          }
        }
        const q = (y * s + x) * 4;
        const m = k * k;
        out[q] = r / m; out[q + 1] = g / m; out[q + 2] = b / m; out[q + 3] = a / m;
      }
    }
    const bytes = new Uint8Array(out.buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }, { svg, size, factor });
  const buf = Buffer.from(base64, "base64");
  return new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
}

/** Straight-alpha RGBA bytes on a transparent canvas; sub-visible alpha (≤ 1/255) is cleared to 0. */
function transparentPixels(layer, size) {
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    const alpha = layer[i * 4 + 3];
    const a8 = Math.round(alpha * 255);
    if (a8 <= 1) continue;
    for (let c = 0; c < 3; c += 1) rgba[i * 4 + c] = Math.max(0, Math.min(255, Math.round(layer[i * 4 + c] / alpha)));
    rgba[i * 4 + 3] = a8;
  }
  return rgba;
}

/** Opaque RGBA bytes: the layer over the exact brand colour, optionally faded out by a centred circular window. */
function opaquePixels(layer, size, background, window = null) {
  const bg = hex(background);
  const rgba = new Uint8Array(size * size * 4);
  let reach = 0;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = y * size + x;
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / size;
      let w = 1;
      if (window) w = Math.max(0, Math.min(1, (window[1] - r) / (window[1] - window[0])));
      const alpha = layer[i * 4 + 3];
      if (alpha * 255 >= 0.5) reach = Math.max(reach, r);
      for (let c = 0; c < 3; c += 1) {
        const v = layer[i * 4 + c] * w + bg[c] * (1 - alpha * w);
        rgba[i * 4 + c] = Math.max(0, Math.min(255, Math.round(v)));
      }
      rgba[i * 4 + 3] = 255;
    }
  }
  return { rgba, reach };
}

export function svgFor(spec, size) {
  const { height, glow } = ICON_SPECS[spec];
  const markup = spec === "favicon" ? faviconMarkup({ id: "f" }) : emblemMarkup({ id: "e" });
  return placeEmblem({ size: 1024, pixels: size, height, glow, markup });
}

async function main() {
  const require = createRequire(import.meta.url);
  const { chromium } = require("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent("<!doctype html><title>icons</title>");
  try {
    for (const job of JOBS) {
      const factor = job.spec === "favicon" ? 8 : 4;
      const layer = await renderAveraged(page, svgFor(job.spec, job.size * factor), job.size, factor);
      const { background } = ICON_SPECS[job.spec];
      let png;
      let note = "";
      if (background) {
        const { rgba, reach } = opaquePixels(layer, job.size, BRAND_BG,
          job.spec === "maskable" ? MASKABLE_WINDOW : null);
        png = encodePng({ width: job.size, height: job.size, rgba }, { alpha: false });
        note = `opaque on ${BRAND_BG}, art reaches r = ${reach.toFixed(3)}`;
      } else {
        png = encodePng({ width: job.size, height: job.size, rgba: transparentPixels(layer, job.size) });
        note = "transparent";
      }
      writeFileSync(join(ICONS, job.file), png);
      console.log(`${job.file.padEnd(24)} ${String(job.size).padStart(3)} px  ${String(png.length).padStart(6)} B  ${note}`);
    }
  } finally {
    await browser.close();
  }
  writeFileSync(join(ICONS, "favicon.svg"),
    standaloneSvg({ height: ICON_SPECS.favicon.height, markup: faviconMarkup({ id: "f", adaptive: true }) }));
  writeFileSync(join(ROOT, "tools", "icons", "sixup-emblem.svg"),
    standaloneSvg({ height: ICON_SPECS.any.height, markup: emblemMarkup({ id: "e" }) }));
  console.log("favicon.svg, tools/icons/sixup-emblem.svg");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
