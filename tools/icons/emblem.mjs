// SixUp — the vector master of the 3D "6↑" emblem and every icon variant built from it (pure: strings only).
//
// Geometry: measured from the brand artwork icons/logo-source.png (2048 × 2048) and kept in its pixel space, so
// the vector traces the original silhouette (tests-js/app-icons.test.mjs checks the overlap):
//   - the loop: a circular ring, centre (1023, 1296), inner radius 226, outer radius 453;
//   - the stem: a 227-wide ribbon that runs on the ring's mid circle (radius 339.5) round its lower-left side,
//     leaves it tangentially at 209° and climbs a cubic Bézier (least-squares fit of the artwork's centre line,
//     < 1 px RMS) into the neck of the arrow head;
//   - the head: a symmetric arrow head on x = 1023, tip at y = 299, squared barbs at x = 787 / 1259.
// The emblem's bounding box is x 570…1476, y 299…1749: centred on (1023, 1024), 906 × 1450.
//
// Look (lit from the top left): silver → lavender ring with a rounded (radial) bevel; indigo → violet ribbon
// folded in two facets with a soft specular streak; a two-facet arrow head with a ridge light; a short
// extrusion (side walls) to the bottom right, crisp light rims on edges that face the light, dark rims on
// edges that face away, ambient occlusion where the stem crosses over the loop, a thin deep-indigo contour and a
// soft drop shadow, so the mark reads on #0D1117 as well as on #FFFFFF / #F3F4F6.

export const BRAND_BG = "#0D1117";
export const BOX = Object.freeze({ x: 570, y: 299, width: 906, height: 1450, cx: 1023, cy: 1024 });

const CX = 1023;
const CY = 1296;
const R_IN = 226;
const R_OUT = 453;
const R_MID = (R_IN + R_OUT) / 2;
const HALF = (R_OUT - R_IN) / 2;                       // half the ribbon width (113.5)
const ARC_START = 100;                                 // degrees, screen coordinates (y down): 90° = bottom
const ARC_END = 209;                                   // where the stem leaves the ring
const rad = (deg) => (deg * Math.PI) / 180;

const P0 = [CX + R_MID * Math.cos(rad(ARC_END)), CY + R_MID * Math.sin(rad(ARC_END))];
const D0 = [-Math.sin(rad(ARC_END)), Math.cos(rad(ARC_END))];
const P3 = [1019, 575];
const D3 = (() => { const l = Math.hypot(0.3, 1); return [0.3 / l, -1 / l]; })();
const P1 = [P0[0] + 360 * D0[0], P0[1] + 360 * D0[1]];
const P2 = [P3[0] - 240 * D3[0], P3[1] - 240 * D3[1]];
const P4 = [P3[0] + 60 * D3[0], P3[1] + 60 * D3[1]];  // runs on under the head

const HEAD = {
  tip: [1023, 299], rb1: [1259, 508], rb2: [1259, 672], rn: [1142, 566],
  ln: [904, 566], lb2: [787, 672], lb1: [787, 508], base: [1023, 566],
};

let digits = 1;                                        // decimals written for path coordinates
const f = (n) => Number(n.toFixed(digits)).toString();
const pt = ([x, y]) => `${f(x)} ${f(y)}`;
/** Signed area (screen coordinates): every polygon is written clockwise on screen, so overlapping shapes in one
 *  path join (nonzero rule) instead of cutting holes. */
const area = (points) => points.reduce((sum, [x, y], i) => {
  const [nx, ny] = points[(i + 1) % points.length];
  return sum + x * ny - nx * y;
}, 0) / 2;
const poly = (points) => `M${(area(points) < 0 ? points.slice().reverse() : points).map(pt).join("L")}Z`;

/** Centre line samples {x, y, tx, ty} (unit tangent) from the ribbon's start on the ring up into the head. */
export function centreLine({ arcStep = 1.5, cubicSteps = 96 } = {}) {
  const out = [];
  for (let deg = ARC_START; deg <= ARC_END - 1e-9; deg += arcStep) {
    const t = rad(deg);
    out.push({ x: CX + R_MID * Math.cos(t), y: CY + R_MID * Math.sin(t), tx: -Math.sin(t), ty: Math.cos(t) });
  }
  for (let i = 0; i <= cubicSteps; i += 1) {
    const t = i / cubicSteps;
    const u = 1 - t;
    const x = u ** 3 * P0[0] + 3 * u * u * t * P1[0] + 3 * u * t * t * P2[0] + t ** 3 * P3[0];
    const y = u ** 3 * P0[1] + 3 * u * u * t * P1[1] + 3 * u * t * t * P2[1] + t ** 3 * P3[1];
    const dx = 3 * u * u * (P1[0] - P0[0]) + 6 * u * t * (P2[0] - P1[0]) + 3 * t * t * (P3[0] - P2[0]);
    const dy = 3 * u * u * (P1[1] - P0[1]) + 6 * u * t * (P2[1] - P1[1]) + 3 * t * t * (P3[1] - P2[1]);
    const l = Math.hypot(dx, dy);
    out.push({ x, y, tx: dx / l, ty: dy / l });
  }
  out.push({ x: P4[0], y: P4[1], tx: D3[0], ty: D3[1] });
  return out;
}

/** The outline of the band between two offsets of the centre line (positive = the outer / left side). */
function bandPoints(line, from, to) {
  const at = (p, o) => [p.x + o * p.ty, p.y - o * p.tx];
  return [...line.map((p) => at(p, from)), ...line.slice().reverse().map((p) => at(p, to))];
}
const band = (line, from, to) => poly(bandPoints(line, from, to));

function insidePolygon(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Whether an artwork-space point lies on the emblem (ring, ribbon or head): the exact vector silhouette, used by
 * the tests to compare it with the brand artwork (where the ribbon fades in, it lies on the ring anyway).
 */
export function insideEmblem(x, y) {
  const r = Math.hypot(x - CX, y - CY);
  if (r >= R_IN && r <= R_OUT) return true;
  const { tip, rb1, rb2, rn, ln, lb2, lb1 } = HEAD;
  if (insidePolygon([tip, rb1, rb2, rn, ln, lb2, lb1], x, y)) return true;
  return insidePolygon(RIBBON_OUTLINE, x, y);
}

const RIBBON_OUTLINE = bandPoints(centreLine(), HALF, -HALF);

/**
 * Every path of the emblem, in the 2048-pixel space of the brand artwork. `coarse` writes fewer, integer points
 * (the favicon: still well under 0.02 px off at 32 px).
 */
export function emblemPaths({ coarse = false } = {}) {
  digits = coarse ? 0 : 1;
  const line = coarse ? centreLine({ arcStep: 6, cubicSteps: 24 }) : centreLine();
  const cubicOnly = line.filter((p) => p.y <= P0[1] + 0.01);
  const circle = (r) => `M${f(CX - r)} ${f(CY)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  const { tip, rb1, rb2, rn, ln, lb2, lb1, base } = HEAD;
  const paths = {
    ring: `${circle(R_OUT)}${circle(R_IN)}`,
    ribbon: band(line, HALF, -HALF),
    climb: band(cubicOnly, HALF, -HALF),                // the part of the stem that leaves the ring (shadow caster)
    lightFacet: band(line, HALF, 0),
    darkFacet: band(line, 0, -HALF),
    streak: band(line, HALF * 0.62, HALF * 0.3),
    head: poly([tip, rb1, rb2, rn, ln, lb2, lb1]),
    headLeft: poly([tip, base, ln, lb2, lb1]),
    headRight: poly([tip, rb1, rb2, rn, base]),
    ridge: `M${pt(tip)}L${pt([CX, 548])}`,
    fadeFrom: [CX + R_MID * Math.cos(rad(110)), CY + R_MID * Math.sin(rad(110))],
    fadeTo: [CX + R_MID * Math.cos(rad(165)), CY + R_MID * Math.sin(rad(165))],
  };
  digits = 1;
  return paths;
}

const DEPTH = [9, 15];          // extrusion to the bottom right (side walls), artwork pixels
const DEPTH_STEPS = 10;
const RIM = [6, 10];            // width of the light / dark rims, artwork pixels

function extrusion(href, fill) {
  let out = "";
  for (let i = DEPTH_STEPS; i >= 1; i -= 1) {
    const k = i / DEPTH_STEPS;
    out += `<use href="#${href}" fill="${fill}" transform="translate(${f(DEPTH[0] * k)} ${f(DEPTH[1] * k)})"/>`;
  }
  return out;
}

/**
 * The full 3D emblem as SVG markup (defs + one group) in artwork space. `id` prefixes every id, so several
 * emblems can share a document.
 * @param {{id?: string, shadow?: boolean, contour?: number}} [options]
 *   shadow: the soft drop shadow (off for the favicon-sized simplified mark); contour: contour opacity.
 */
export function emblemMarkup({ id = "e", shadow = true, contour = 0.34 } = {}) {
  const p = emblemPaths();
  const u = (name) => `${id}-${name}`;
  const blur = (name, sd) => `<filter id="${u(name)}" x="400" y="100" width="1300" height="1900" `
    + `filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${sd}"/></filter>`;
  const defs = `<defs>`
    + `<path id="${u("ring")}" d="${p.ring}" fill-rule="evenodd"/>`
    + `<path id="${u("ribbon")}" d="${p.ribbon}"/>`
    + `<path id="${u("head")}" d="${p.head}"/>`
    + `<path id="${u("stem")}" d="${p.ribbon}${p.head}"/>`
    + `<linearGradient id="${u("ringFace")}" gradientUnits="userSpaceOnUse" x1="1420" y1="860" x2="640" y2="1720">`
    + `<stop offset="0" stop-color="#FFFFFF"/><stop offset="0.38" stop-color="#F1F2FF"/>`
    + `<stop offset="0.68" stop-color="#CDD1FA"/><stop offset="1" stop-color="#959CF0"/></linearGradient>`
    + `<radialGradient id="${u("ringBevel")}" gradientUnits="userSpaceOnUse" cx="${CX}" cy="${CY}" r="${R_OUT}">`
    + `<stop offset="0.4989" stop-color="#1E1B4B" stop-opacity="0.38"/>`
    + `<stop offset="0.565" stop-color="#1E1B4B" stop-opacity="0.08"/>`
    + `<stop offset="0.66" stop-color="#FFFFFF" stop-opacity="0"/>`
    + `<stop offset="0.78" stop-color="#FFFFFF" stop-opacity="0.16"/>`
    + `<stop offset="0.9" stop-color="#1E1B4B" stop-opacity="0.04"/>`
    + `<stop offset="1" stop-color="#1E1B4B" stop-opacity="0.3"/></radialGradient>`
    + `<linearGradient id="${u("light")}" gradientUnits="userSpaceOnUse" x1="600" y1="300" x2="1480" y2="1750">`
    + `<stop offset="0" stop-color="#FFFFFF" stop-opacity="0.22"/><stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0"/>`
    + `<stop offset="1" stop-color="#1E1B4B" stop-opacity="0.2"/></linearGradient>`
    + `<linearGradient id="${u("ringSide")}" gradientUnits="userSpaceOnUse" x1="0" y1="840" x2="0" y2="1765">`
    + `<stop offset="0" stop-color="#9097CC"/><stop offset="1" stop-color="#454A86"/></linearGradient>`
    + `<linearGradient id="${u("stemFace")}" gradientUnits="userSpaceOnUse" x1="880" y1="1660" x2="1030" y2="320">`
    + `<stop offset="0" stop-color="#A3AAF6"/><stop offset="0.3" stop-color="#868CF3"/>`
    + `<stop offset="0.56" stop-color="#6A6CF0"/><stop offset="0.8" stop-color="#5951EA"/>`
    + `<stop offset="1" stop-color="#4F46E5"/></linearGradient>`
    + `<linearGradient id="${u("stemSide")}" gradientUnits="userSpaceOnUse" x1="0" y1="300" x2="0" y2="1700">`
    + `<stop offset="0" stop-color="#2E2895"/><stop offset="1" stop-color="#4B4FA8"/></linearGradient>`
    // head facets start at the base in the stem's own facet colours (#5850E9 + the light / dark facet), so the
    // ribbon flows into the head without a seam
    + `<linearGradient id="${u("headLeft")}" gradientUnits="userSpaceOnUse" x1="0" y1="566" x2="0" y2="299">`
    + `<stop offset="0" stop-color="#716AEC"/><stop offset="1" stop-color="#8E93F8"/></linearGradient>`
    + `<linearGradient id="${u("headRight")}" gradientUnits="userSpaceOnUse" x1="0" y1="566" x2="0" y2="299">`
    + `<stop offset="0" stop-color="#4C45C9"/><stop offset="1" stop-color="#4F46DF"/></linearGradient>`
    + `<linearGradient id="${u("fade")}" gradientUnits="userSpaceOnUse" x1="${f(p.fadeFrom[0])}" y1="${f(p.fadeFrom[1])}" `
    + `x2="${f(p.fadeTo[0])}" y2="${f(p.fadeTo[1])}"><stop offset="0" stop-color="#000"/>`
    + `<stop offset="1" stop-color="#FFF"/></linearGradient>`
    + `<mask id="${u("fadeMask")}" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048">`
    + `<rect width="2048" height="2048" fill="url(#${u("fade")})"/></mask>`
    + `<mask id="${u("ringHi")}" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048">`
    + `<use href="#${u("ring")}" fill="#FFF"/><use href="#${u("ring")}" fill="#000" transform="translate(${RIM[0]} ${RIM[1]})"/></mask>`
    + `<mask id="${u("ringLo")}" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048">`
    + `<use href="#${u("ring")}" fill="#FFF"/><use href="#${u("ring")}" fill="#000" transform="translate(${-RIM[0]} ${-RIM[1]})"/></mask>`
    + `<mask id="${u("stemHi")}" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048">`
    + `<use href="#${u("stem")}" fill="#FFF"/><use href="#${u("stem")}" fill="#000" transform="translate(${RIM[0]} ${RIM[1]})"/></mask>`
    + `<mask id="${u("stemLo")}" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048">`
    + `<use href="#${u("stem")}" fill="#FFF"/><use href="#${u("stem")}" fill="#000" transform="translate(${-RIM[0]} ${-RIM[1]})"/></mask>`
    + `<linearGradient id="${u("streakFade")}" gradientUnits="userSpaceOnUse" x1="0" y1="600" x2="0" y2="740">`
    + `<stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#FFF"/></linearGradient>`
    + `<mask id="${u("streakMask")}" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048">`
    + `<rect width="2048" height="2048" fill="url(#${u("streakFade")})"/></mask>`
    + `<clipPath id="${u("ringClip")}"><use href="#${u("ring")}"/></clipPath>`
    + `<clipPath id="${u("stemClip")}"><path d="${p.ribbon}"/><path d="${p.head}"/></clipPath>`
    + blur("b2", 2) + blur("b6", 6) + blur("b10", 10) + blur("b16", 16) + blur("b28", 28)
    + `</defs>`;

  const shadowLayer = shadow
    ? `<g filter="url(#${u("b28")})" opacity="0.42" transform="translate(0 34)">`
      + `<use href="#${u("ring")}" fill="#05060F"/><use href="#${u("stem")}" fill="#05060F"/></g>`
      + `<g filter="url(#${u("b10")})" opacity="0.32" transform="translate(${DEPTH[0]} ${DEPTH[1] + 8})">`
      + `<use href="#${u("ring")}" fill="#05060F"/><use href="#${u("stem")}" fill="#05060F"/></g>`
    : "";
  const contourLayer = contour > 0
    ? `<g fill="none" stroke="#1E1B4B" stroke-opacity="${contour}" stroke-width="12" stroke-linejoin="round">`
      + `<use href="#${u("ring")}"/><use href="#${u("stem")}"/>`
      + `<g transform="translate(${DEPTH[0]} ${DEPTH[1]})"><use href="#${u("ring")}"/><use href="#${u("stem")}"/></g></g>`
    : "";
  const ring = extrusion(u("ring"), `url(#${u("ringSide")})`)
    + `<use href="#${u("ring")}" fill="url(#${u("ringFace")})"/>`
    + `<use href="#${u("ring")}" fill="url(#${u("ringBevel")})"/>`
    + `<use href="#${u("ring")}" fill="url(#${u("light")})"/>`
    + `<g mask="url(#${u("ringHi")})"><use href="#${u("ring")}" fill="#FFFFFF" fill-opacity="0.75"/></g>`
    + `<g mask="url(#${u("ringLo")})"><use href="#${u("ring")}" fill="#14123A" fill-opacity="0.3"/></g>`;
  const occlusion = `<g clip-path="url(#${u("ringClip")})">`
    + `<path d="${p.climb}" fill="#0B0A26" opacity="0.5" filter="url(#${u("b16")})" transform="translate(12 20)"/>`
    + `<path d="${p.head}" fill="#0B0A26" opacity="0.35" filter="url(#${u("b16")})" transform="translate(12 20)"/></g>`;
  const stem = `<g mask="url(#${u("fadeMask")})">`
    + extrusion(u("stem"), `url(#${u("stemSide")})`)
    + `<use href="#${u("ribbon")}" fill="url(#${u("stemFace")})"/>`
    + `<path d="${p.lightFacet}" fill="#FFFFFF" fill-opacity="0.15"/>`
    + `<path d="${p.darkFacet}" fill="#1E1B4B" fill-opacity="0.2"/>`
    + `<g clip-path="url(#${u("stemClip")})"><g mask="url(#${u("streakMask")})">`
    + `<path d="${p.streak}" fill="#FFFFFF" opacity="0.42" filter="url(#${u("b10")})"/></g></g>`
    + `<path d="${p.headLeft}" fill="url(#${u("headLeft")})"/>`
    + `<path d="${p.headRight}" fill="url(#${u("headRight")})"/>`
    + `<g clip-path="url(#${u("stemClip")})"><path d="${p.ridge}" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="7" `
    + `fill="none" filter="url(#${u("b2")})"/></g>`
    + `<use href="#${u("stem")}" fill="url(#${u("light")})"/>`
    + `<g mask="url(#${u("stemHi")})"><use href="#${u("stem")}" fill="#FFFFFF" fill-opacity="0.55"/></g>`
    + `<g mask="url(#${u("stemLo")})"><use href="#${u("stem")}" fill="#100E33" fill-opacity="0.38"/></g>`
    + `</g>`;
  return `${defs}<g>${shadowLayer}${contourLayer}${ring}${occlusion}${stem}</g>`;
}

/**
 * A flat-shaded mark for browser tabs (16–32 px, and favicon.svg): the same silhouette and palette with plain
 * gradients only (no filters, masks or extrusion), and a contour that keeps it sharp on dark and light tab bars.
 * In favicon.svg the contour follows prefers-color-scheme; in the PNG fallbacks it is the deep-indigo one, which
 * also frames the mark on dark bars.
 */
export function faviconMarkup({ id = "f", adaptive = false } = {}) {
  const p = emblemPaths({ coarse: true });
  const u = (name) => `${id}-${name}`;
  const style = adaptive
    ? `<style>.${u("c")}{stroke:#1E1B4B;stroke-opacity:.72}`
      + `@media (prefers-color-scheme:dark){.${u("c")}{stroke:#0D1117;stroke-opacity:.9}}</style>`
    : "";
  return `${style}<defs>`
    + `<linearGradient id="${u("ring")}" gradientUnits="userSpaceOnUse" x1="1420" y1="860" x2="640" y2="1720">`
    + `<stop offset="0" stop-color="#FFFFFF"/><stop offset="0.45" stop-color="#E6E8FE"/>`
    + `<stop offset="1" stop-color="#9AA1F2"/></linearGradient>`
    + `<linearGradient id="${u("stem")}" gradientUnits="userSpaceOnUse" x1="880" y1="1660" x2="1030" y2="320">`
    + `<stop offset="0" stop-color="#A3AAF6"/><stop offset="0.45" stop-color="#7477F2"/>`
    + `<stop offset="1" stop-color="#4F46E5"/></linearGradient>`
    + `<linearGradient id="${u("fade")}" gradientUnits="userSpaceOnUse" x1="${f(p.fadeFrom[0])}" y1="${f(p.fadeFrom[1])}" `
    + `x2="${f(p.fadeTo[0])}" y2="${f(p.fadeTo[1])}"><stop offset="0" stop-color="#000"/>`
    + `<stop offset="1" stop-color="#FFF"/></linearGradient>`
    + `<mask id="${u("m")}" maskUnits="userSpaceOnUse" x="0" y="0" width="2048" height="2048">`
    + `<rect width="2048" height="2048" fill="url(#${u("fade")})"/></mask>`
    + `</defs>`
    + `<g class="${u("c")}" fill="none" stroke="#1E1B4B" stroke-opacity="${adaptive ? ".72" : ".75"}" stroke-width="80" `
    + `stroke-linejoin="round"><path d="${p.ring}"/><path d="${p.ribbon}"/><path d="${p.head}"/></g>`
    + `<path d="${p.ring}" fill-rule="evenodd" fill="url(#${u("ring")})"/>`
    + `<g mask="url(#${u("m")})"><path d="${p.ribbon}" fill="url(#${u("stem")})"/>`
    + `<path d="${p.lightFacet}" fill="#FFFFFF" fill-opacity="0.14"/>`
    + `<path d="${p.darkFacet}" fill="#1E1B4B" fill-opacity="0.18"/>`
    + `<path d="${p.headLeft}" fill="#7C80F5"/><path d="${p.headRight}" fill="#4A41DC"/></g>`;
}

/**
 * The emblem placed on a square canvas of `size` units (rendered at `pixels` × `pixels`).
 * @param {{size?: number, pixels?: number, height: number, background?: string|null, glow?: number,
 *          markup: string, id?: string}} options
 *   height: the emblem's height as a share of the canvas; background: an opaque fill (null = transparent);
 *   glow: peak opacity of the centred indigo glow behind the emblem (0 = none). The generator renders opaque
 *   icons without a background and lays them on the exact brand colour itself.
 */
export function placeEmblem({ size = 1024, pixels = size, height, background = null, glow = 0, markup, id = "p" }) {
  const k = (height * size) / BOX.height;
  const tx = size / 2 - BOX.cx * k;
  const ty = size / 2 - BOX.cy * k;
  const glowLayer = glow > 0
    ? `<radialGradient id="${id}-glow" gradientUnits="userSpaceOnUse" cx="${size / 2}" cy="${size / 2}" r="${f(size * GLOW_RADIUS)}">`
      + GLOW_PROFILE.map(([offset, share]) => `<stop offset="${offset}" stop-color="#6366F1" `
        + `stop-opacity="${Number((glow * share).toFixed(4))}"/>`).join("")
      + `</radialGradient>`
      + `<circle cx="${size / 2}" cy="${size / 2}" r="${f(size * GLOW_RADIUS)}" fill="url(#${id}-glow)"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="0 0 ${size} ${size}">`
    + (background ? `<rect width="${size}" height="${size}" fill="${background}"/>` : "")
    + glowLayer
    + `<g transform="translate(${f(tx)} ${f(ty)}) scale(${Number(k.toFixed(6))})">${markup}</g></svg>`;
}

/** The glow behind the emblem on opaque icons ends at 34 % of the canvas, inside the 40 % maskable safe circle,
 *  with a soft, bell-shaped fall-off (no visible disc edge). */
export const GLOW_RADIUS = 0.34;
const GLOW_PROFILE = [[0, 1], [0.2, 0.9], [0.4, 0.62], [0.6, 0.32], [0.8, 0.1], [1, 0]];

/** A standalone square SVG of the emblem in artwork space (no transform), the emblem `height` of the side. */
export function standaloneSvg({ height, markup, title = "SixUp" }) {
  const side = BOX.height / height;
  const x = BOX.cx - side / 2;
  const y = BOX.cy - side / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(x)} ${f(y)} ${f(side)} ${f(side)}">`
    + `<title>${title}</title>${markup}</svg>\n`;
}

/** Layout of every icon the generator writes (share of the canvas taken by the emblem's height). */
export const ICON_SPECS = Object.freeze({
  any: { height: 0.76, background: null, glow: 0 },                   // transparent, 12 % padding
  maskable: { height: 0.64, background: BRAND_BG, glow: 0.18 },         // all art well inside the 40 % safe circle
  apple: { height: 0.68, background: BRAND_BG, glow: 0.15 },
  favicon: { height: 0.96, background: null, glow: 0 },
});
