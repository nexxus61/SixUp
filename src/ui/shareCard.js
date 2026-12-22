// SixUp — spoiler-free share text and the 1080×1350 share card image (HTML5 canvas, no libraries).
//
// Nothing here reveals a card name, value or rank: the text and the image only carry the day, category,
// score, time, shield result and, per slot, how far the player's card was from its true spot.
// Phase 4B-4: every text in the active language (src/i18n/index.js); long Turkish lines shrink to fit the card.

import { formatDuration } from "../engine/index.js";
import { i18n, t } from "../i18n/index.js";
import { difficultyBadgeText, localSortLabel, localTitle, shieldResultText, splitSortLabel } from "./labels.js";
import { copyText } from "./clipboard.js";
import { LOGO_SRC } from "./logoBadge.js";

export const SHARE_URL = "https://nexxus61.github.io/SixUp/";
export const SHARE_URL_DISPLAY = "nexxus61.github.io/SixUp";
/** The Turkish share bridge (tr/index.html): a Turkish link preview, then the game in Türkçe (../?lang=tr). */
export const SHARE_URL_TR = "https://nexxus61.github.io/SixUp/tr/";
export const SHARE_URL_DISPLAY_TR = "nexxus61.github.io/SixUp/tr";

/** The playable link of a shared result: the Turkish bridge in Türkçe, the game itself in English. */
export const shareUrlFor = (lang) => (lang === "tr" ? SHARE_URL_TR : SHARE_URL);
/** The short address printed on the share card image, in the same language. */
export const shareUrlDisplayFor = (lang) => (lang === "tr" ? SHARE_URL_DISPLAY_TR : SHARE_URL_DISPLAY);
export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
export const TONES = Object.freeze({
  exact: { color: "#10B981", label: "Exact" },
  near: { color: "#F59E0B", label: "1 off" },
  far: { color: "#EF4444", label: "2+ off" },
});

function assertFinished(view) {
  if (view?.status !== "finished") throw new TypeError("a finished game view is required");
}

/** True when a v2 hand used at least one tactical tool. */
export const usedTools = (view) => view.scoringVersion === 2 && Array.isArray(view.toolsUsed) && view.toolsUsed.length > 0;

/** "exact" | "near" | "far" for each of the player's 6 slots. */
export function slotTones(view) {
  return view.slots.map((slot) => {
    const off = Math.abs(slot.delta);
    return off === 0 ? "exact" : off === 1 ? "near" : "far";
  });
}

/** One square per slot in the share text: the card's final distance from its true spot (as on the result screen). */
export const TILE_EMOJI = Object.freeze({ exact: "🟩", near: "🟨", far: "🟥" });

/** true when the view knows each slot's distance (false for some results synced from another device, recordView.js). */
export const hasTiles = (view) => Array.isArray(view?.slots) && view.slots.length > 0;

/** The 6-tile strip of a finished hand, slot 1 → 6, e.g. "🟩🟩🟨🟩🟥🟩" (no names, values or ranks); null if unknown. */
export const tileStrip = (view) => (hasTiles(view) ? slotTones(view).map((tone) => TILE_EMOJI[tone]).join("") : null);

/** A compact time for the share text: "36.8s" under a minute, else "1:05.3" (tenths cut, as on the timer). */
export function shareTimeText(elapsedMs) {
  const tenths = Math.floor(Math.max(0, Number(elapsedMs) || 0) / 100);
  const seconds = Math.floor(tenths / 10);
  if (seconds < 60) return `${seconds}.${tenths % 10}s`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}.${tenths % 10}`;
}

/** True when all 6 cards ended in their true spot and no shield was spent. */
export function isFlawless(view) {
  const clean = view.scoringVersion === 2 ? view.errors === 0 : view.shieldIntact === true;
  return clean && hasTiles(view) && view.slots.every((slot) => slot.delta === 0);
}

/** Shields kept / the level's shields: v2 "2/2", "1/2", "0/1"; a v1 hand has its one Warning Shield. */
function shieldsKept(view) {
  if (view.scoringVersion !== 2) return { kept: view.shieldIntact ? 1 : 0, max: 1 };
  const max = Number.isInteger(view.shieldsMax) ? view.shieldsMax : 0;
  const broken = Number.isInteger(view.shieldsBroken) ? view.shieldsBroken : Math.min(view.errors ?? 0, max);
  return { kept: Math.max(0, max - broken), max };
}

/**
 * The detail line: "🛡️ 2/2" (shields kept), "🕶️ 3/4" (blind locks right, only when the hand went blind),
 * "🔍 1 tool" (when a tactical tool was used) and "🔥 Flawless" (6 right with no shield spent).
 */
export function shareDetailText(view) {
  const { kept, max } = shieldsKept(view);
  const blind = (view.slots ?? []).filter((slot) => slot.lockState === "blind-locked");
  return [
    `🛡️ ${kept}/${max}`,
    blind.length ? `🕶️ ${blind.filter((slot) => slot.correct).length}/${blind.length}` : null,
    usedTools(view) ? `🔍 ${i18n.tn("share.tools", view.toolsUsed.length)}` : null,
    isFlawless(view) ? `🔥 ${t("share.flawless")}` : null,
  ].filter(Boolean).join(" · ");
}

/**
 * Share text (Share Result), a spoiler-free emoji scorecard, e.g.
 *   6️⃣ SixUp #1 — Famous Books
 *   🏆 603 pts · ⭐ Easy · ⏱️ 36.8s
 *   🟩🟩🟩🟩🟩🟩
 *   🛡️ 2/2 · 🔥 Flawless
 *
 *   https://nexxus61.github.io/SixUp/          (https://nexxus61.github.io/SixUp/tr/ in Türkçe)
 * In Türkçe: "6️⃣ SixUp #1 — Ünlü Kitaplar", "🏆 603 puan · ⭐ Kolay · ⏱️ 36.8s", "🔥 Kusursuz". A classic game
 * (no level) reads "🏆 846 / 1000 · ⏱️ 18.4s". The link stays alone on the last line, after a blank line, so the
 * messaging apps unfurl its preview card. Never a card name, value, rank or tool result.
 * dayBest: the day's best game ({ finalScore, difficulty }) when two or more levels are finished; when it is
 * another game than this one, a "👑 Today's best: 1950 pts · Medium" line follows the detail line.
 * A result synced from another device may not know its tiles or its time: that line / part is left out.
 */
export function formatShareText(view, shareUrl = shareUrlFor(i18n.getLanguage()), { dayBest = null } = {}) {
  assertFinished(view);
  const practice = view.mode === "archive" ? t("share.practice") : "";
  const time = Number.isFinite(view.elapsedMs) ? ` · ⏱️ ${shareTimeText(view.elapsedMs)}` : "";
  const stats = leveled(view)
    ? `🏆 ${t("share.pts", { score: view.finalScore })} · ⭐ ${i18n.levelName(view.difficulty)}${time}`
    : `🏆 ${view.score.total} / 1000${time}`;
  const best = otherBest(view, dayBest);
  return [
    `6️⃣ SixUp #${view.dayNumber}${practice} — ${localTitle(view.categoryId, view.title)}`,
    stats,
    tileStrip(view),
    shareDetailText(view),
    best ? `👑 ${t("share.best", { score: best.finalScore })}${best.difficulty ? ` · ${i18n.levelName(best.difficulty)}` : ""}` : null,
    "",
    shareUrl,
  ].filter((line) => line !== null).join("\n");
}

/** True when the view carries a difficulty level and a final score (Phase 4B-3). */
function leveled(view) {
  return Boolean(difficultyBadgeText(view)) && Number.isInteger(view.finalScore);
}

/** The multiplier the final score was earned with (the effective one since 4B-3e, else the level's). */
const effectiveOf = (view) => (typeof view.effectiveMultiplier === "number" ? view.effectiveMultiplier : view.multiplier);

/** The day's best game when it is a different, higher-scoring game than the shared one, else null. */
function otherBest(view, dayBest) {
  if (!dayBest || !Number.isInteger(dayBest.finalScore)) return null;
  const own = leveled(view) ? view.finalScore : view.score.total;
  const same = (dayBest.difficulty ?? null) === (view.difficulty ?? null);
  return !same && dayBest.finalScore > own ? dayBest : null;
}

/**
 * Everything the image shows, as plain data (no card labels, values or ranks).
 * dayBest (optional): the day's best game; the challenge line then names the day's best final score.
 */
export function buildShareCardModel(view, { dayBest = null } = {}) {
  assertFinished(view);
  const { top, bottom } = splitSortLabel(localSortLabel(view), view.direction);
  const level = leveled(view);
  const score = level ? view.finalScore : view.score.total;
  const best = otherBest(view, dayBest);
  return {
    heading: `SixUp #${view.dayNumber}`,
    practice: view.mode === "archive",
    category: localTitle(view.categoryId, view.title),
    direction: { top, bottom },
    // "HARD · ×2.08 · base 832" (effective multiplier) — only for a game with a level
    ...(level ? { levelText: `${difficultyBadgeText({ difficulty: view.difficulty, multiplier: effectiveOf(view) })}`
                             + ` · ${t("card.base", { base: view.score.total })}` } : {}),
    scoreText: String(score),
    maxText: level ? t("card.pts") : " / 1000",
    timeText: Number.isFinite(view.elapsedMs) ? formatDuration(view.elapsedMs) : "–",
    shieldIntact: view.scoringVersion === 2 ? view.errors === 0 : view.shieldIntact,
    shieldText: view.scoringVersion === 2 ? shieldResultText(view, "card")
      : t(view.shieldIntact ? "card.perfectShield" : "card.brokenShield"),
    toolsUsed: usedTools(view),                             // 🔍 marker (Phase 4B-5)
    slots: slotTones(view).map((tone, i) => ({ slot: i + 1, tone })),
    challenge: best ? t("card.best", { score: best.finalScore }) : t("card.challenge", { score }),
    url: shareUrlDisplayFor(i18n.getLanguage()),
  };
}

export function shareFileName(view) {
  return `sixup-day-${view.dayNumber}.png`;
}

// ---------------------------------------------------------------------------
// Canvas drawing
// ---------------------------------------------------------------------------
const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const font = (weight, size) => `${weight} ${size}px ${FONT_STACK}`;
const C = {
  bg: "#0D1117", card: "#161B22", border: "#2B3340", text: "#F0F6FC", muted: "#8B949E", soft: "#C9D1D9",
  indigo: "#6366F1", indigoText: "#A5B4FC", indigoLink: "#818CF8", amber: "#FBBF24", green: "#34D399", red: "#F87171",
};

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * The largest font size from `size` down to `min` (2 px steps) at which `text` fits `maxWidth`; sets ctx.font.
 * Long Turkish titles shrink first and are only cut with "…" (fitText) below the minimum.
 */
function fitFont(ctx, text, maxWidth, weight, size, min) {
  let current = size;
  ctx.font = font(weight, current);
  while (current > min && ctx.measureText(text).width > maxWidth) {
    current -= 2;
    ctx.font = font(weight, current);
  }
  return current;
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function triangle(ctx, x, cy, size, up, color) {
  ctx.beginPath();
  if (up) {
    ctx.moveTo(x, cy + size * 0.45); ctx.lineTo(x + size, cy + size * 0.45); ctx.lineTo(x + size / 2, cy - size * 0.5);
  } else {
    ctx.moveTo(x, cy - size * 0.45); ctx.lineTo(x + size, cy - size * 0.45); ctx.lineTo(x + size / 2, cy + size * 0.5);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function bolt(ctx, cx, cy, s, color) {
  ctx.beginPath();
  ctx.moveTo(cx + 0.1 * s, cy - 0.5 * s);
  ctx.lineTo(cx - 0.32 * s, cy + 0.08 * s);
  ctx.lineTo(cx - 0.02 * s, cy + 0.08 * s);
  ctx.lineTo(cx - 0.12 * s, cy + 0.5 * s);
  ctx.lineTo(cx + 0.32 * s, cy - 0.1 * s);
  ctx.lineTo(cx + 0.02 * s, cy - 0.1 * s);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function shield(ctx, cx, cy, s, color, broken) {
  ctx.save();
  ctx.translate(cx - s / 2, cy - s / 2);
  ctx.scale(s / 24, s / 24);
  ctx.beginPath();
  ctx.moveTo(12, 2.5); ctx.lineTo(4.5, 5.5); ctx.lineTo(4.5, 11.2);
  ctx.bezierCurveTo(4.5, 15.8, 7.7, 19.6, 12, 21.5);
  ctx.bezierCurveTo(16.3, 19.6, 19.5, 15.8, 19.5, 11.2);
  ctx.lineTo(19.5, 5.5); ctx.closePath();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.22; ctx.fill(); ctx.globalAlpha = 1;
  ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.stroke();
  ctx.beginPath();
  if (broken) { ctx.moveTo(12.6, 5.6); ctx.lineTo(10.4, 10.6); ctx.lineTo(13.6, 12.6); ctx.lineTo(11.2, 17.4); }
  else { ctx.moveTo(8.6, 12); ctx.lineTo(11, 14.4); ctx.lineTo(15.6, 9.6); }
  ctx.stroke();
  ctx.restore();
}

/** 🔍 marker (Phase 4B-5): a magnifier in a round 68 px pill, drawn (no emoji font needed). */
const TOOL_PILL = 68;
function toolPill(ctx, x, y) {
  roundRect(ctx, x, y, TOOL_PILL, TOOL_PILL, TOOL_PILL / 2);
  ctx.fillStyle = "rgba(99, 102, 241, 0.20)";
  ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = "rgba(99, 102, 241, 0.55)"; ctx.stroke();
  const cx = x + TOOL_PILL / 2 - 4; const cy = y + TOOL_PILL / 2 - 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, Math.PI * 2);
  ctx.lineWidth = 5; ctx.strokeStyle = C.indigoText; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 9.5, cy + 9.5); ctx.lineTo(cx + 20, cy + 20);
  ctx.lineCap = "round"; ctx.stroke();
  ctx.lineCap = "butt";
}

function pillWidth(ctx, text, size = 32) {
  ctx.font = font(700, size);
  return 26 + 36 + 14 + ctx.measureText(text).width + 30;
}

function pill(ctx, x, y, text, icon, textColor, size = 32) {
  const w = pillWidth(ctx, text, size);
  roundRect(ctx, x, y, w, 68, 34);
  ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
  ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = C.border; ctx.stroke();
  icon(x + 26 + 18, y + 34);
  ctx.font = font(700, size);
  ctx.fillStyle = textColor;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 26 + 36 + 14, y + 35);
  return w;
}

/**
 * Draw the card. Pure drawing: needs a 2D context and, optionally, the loaded logo image.
 * @param {CanvasRenderingContext2D} ctx
 * @param {ReturnType<typeof buildShareCardModel>} model
 * @param {CanvasImageSource|null} logo
 */
export function drawShareCard(ctx, model, logo = null) {
  const W = CARD_WIDTH;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // background + faint indigo ambient glow at the top
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, CARD_HEIGHT);
  const glow = ctx.createRadialGradient(W / 2, -40, 40, W / 2, -40, 820);
  glow.addColorStop(0, "rgba(99, 102, 241, 0.30)");
  glow.addColorStop(1, "rgba(99, 102, 241, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, CARD_HEIGHT);

  // main card
  roundRect(ctx, 56, 56, W - 112, CARD_HEIGHT - 112, 56);
  ctx.fillStyle = C.card;
  ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = C.border; ctx.stroke();

  // header: logo, title, category, direction
  const lx = 112; const ly = 112; const ls = 136;
  ctx.save();
  roundRect(ctx, lx, ly, ls, ls, 30);
  ctx.fillStyle = C.bg; ctx.fill();
  ctx.clip();
  if (logo) ctx.drawImage(logo, lx, ly, ls, ls);
  ctx.restore();
  roundRect(ctx, lx, ly, ls, ls, 30);
  ctx.lineWidth = 2; ctx.strokeStyle = "rgba(148, 163, 184, 0.28)"; ctx.stroke();

  const tx = lx + ls + 34;
  const textMax = W - 56 - 48 - tx;
  ctx.font = font(800, 58);
  ctx.fillStyle = C.text;
  ctx.fillText(model.heading, tx, 168);
  if (model.practice) {
    const practice = t("card.practice");
    const hw = ctx.measureText(model.heading).width;
    ctx.font = font(700, 26);
    const pw = ctx.measureText(practice).width + 36;
    roundRect(ctx, tx + hw + 18, 128, pw, 46, 23);
    ctx.fillStyle = "rgba(99, 102, 241, 0.20)"; ctx.fill();
    ctx.fillStyle = C.indigoText;
    ctx.fillText(practice, tx + hw + 36, 160);
  }
  fitFont(ctx, model.category, textMax, 650, 40, 28);
  ctx.fillStyle = C.soft;
  ctx.fillText(fitText(ctx, model.category, textMax), tx, 220);

  let dirSize = 30;
  const dirWidth = () => {
    ctx.font = font(700, dirSize);
    return dirSize * 0.9 * 2 + ctx.measureText(` ${model.direction.top}  →  `).width
      + ctx.measureText(` ${model.direction.bottom}`).width;
  };
  while (dirSize > 20 && dirWidth() > textMax) dirSize -= 2;
  let dx = tx;
  const dy = 262;
  triangle(ctx, dx, dy - dirSize * 0.33, dirSize * 0.9, true, C.indigoLink);
  dx += dirSize * 0.9;
  ctx.fillStyle = C.indigoLink;
  const first = ` ${model.direction.top}  →  `;
  ctx.fillText(first, dx, dy);
  dx += ctx.measureText(first).width;
  triangle(ctx, dx, dy - dirSize * 0.33, dirSize * 0.9, false, C.indigoLink);
  dx += dirSize * 0.9;
  ctx.fillText(fitText(ctx, ` ${model.direction.bottom}`, W - 104 - dx), dx, dy);

  ctx.fillStyle = C.border;
  ctx.fillRect(112, 312, W - 224, 2);

  // difficulty badge (Phase 4B-3): "HARD · ×1.35 · base 880", centred under the divider
  const scoreSize = model.levelText ? 184 : 220;
  if (model.levelText) {
    ctx.font = font(800, 30);
    const text = fitText(ctx, model.levelText, W - 300);
    const bw = ctx.measureText(text).width + 56;
    roundRect(ctx, (W - bw) / 2, 336, bw, 54, 27);
    ctx.fillStyle = "rgba(99, 102, 241, 0.20)"; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(99, 102, 241, 0.55)"; ctx.stroke();
    ctx.fillStyle = C.indigoText;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(text, W / 2, 364);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
  }

  // score
  ctx.font = font(850, scoreSize);
  const sw = ctx.measureText(model.scoreText).width;
  ctx.font = font(700, 64);
  const mw = ctx.measureText(model.maxText).width;
  const sx = (W - sw - mw) / 2;
  ctx.font = font(850, scoreSize);
  ctx.fillStyle = C.text;
  ctx.fillText(model.scoreText, sx, model.levelText ? 552 : 538);
  ctx.font = font(700, 64);
  ctx.fillStyle = C.muted;
  ctx.fillText(model.maxText, sx + sw, model.levelText ? 552 : 538);

  // time + shield pills (a longer shield text shrinks both pills' font until they fit the card)
  const shieldColor = model.shieldIntact ? C.green : C.red;
  const extra = model.toolsUsed ? TOOL_PILL + 20 : 0;       // the 🔍 pill after the shield (Phase 4B-5)
  let pillSize = 32;
  while (pillSize > 24
         && pillWidth(ctx, model.timeText, pillSize) + 20 + pillWidth(ctx, model.shieldText, pillSize) + extra > W - 224) {
    pillSize -= 2;
  }
  const w1 = pillWidth(ctx, model.timeText, pillSize);
  const w2 = pillWidth(ctx, model.shieldText, pillSize);
  let px = (W - w1 - 20 - w2 - extra) / 2;
  px += pill(ctx, px, 576, model.timeText, (cx, cy) => bolt(ctx, cx, cy, 38, C.amber), C.text, pillSize) + 20;
  px += pill(ctx, px, 576, model.shieldText, (cx, cy) => shield(ctx, cx, cy, 38, shieldColor, !model.shieldIntact),
    shieldColor, pillSize) + 20;
  if (model.toolsUsed) toolPill(ctx, px, 576);

  // six spoiler-free slot bars
  const bx = 132; const bw = W - 264; const bh = 58; const gap = 14; const by = 686;
  model.slots.forEach(({ slot, tone }, i) => {
    const y = by + i * (bh + gap);
    roundRect(ctx, bx, y, bw, bh, 18);
    ctx.fillStyle = TONES[tone].color;
    ctx.fill();
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(13, 17, 23, 0.92)";
    ctx.font = font(800, 30);
    ctx.textAlign = "left";
    ctx.fillText(`#${slot}`, bx + 26, y + bh / 2 + 1);
    ctx.font = font(700, 26);
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(13, 17, 23, 0.72)";
    ctx.fillText(t(`card.${tone}`), bx + bw - 26, y + bh / 2 + 1);
  });

  // challenge + link
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  fitFont(ctx, model.challenge, W - 224, 800, 48, 32);
  ctx.fillStyle = C.text;
  ctx.fillText(fitText(ctx, model.challenge, W - 224), W / 2, 1180);
  ctx.font = font(700, 34);
  ctx.fillStyle = C.indigoLink;
  ctx.fillText(model.url, W / 2, 1236);
  ctx.restore();
}

/** Load an image (resolves null when it cannot be loaded, so the card still renders). */
export function loadImage(src, ImageCtor = globalThis.Image) {
  return new Promise((resolve) => {
    if (typeof ImageCtor !== "function") { resolve(null); return; }
    const img = new ImageCtor();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Render the card to a new 1080×1350 canvas. */
export async function renderShareCardCanvas(view, { doc = document, logoSrc = LOGO_SRC, dayBest = null } = {}) {
  const model = buildShareCardModel(view, { dayBest });
  const canvas = doc.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const logo = await loadImage(logoSrc);
  drawShareCard(canvas.getContext("2d"), model, logo);
  return canvas;
}

/** PNG blob of the card. */
export async function createShareCardBlob(view, options) {
  const canvas = await renderShareCardCanvas(view, options);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("could not encode the card"))), "image/png");
  });
}

/** Save a blob through a temporary <a download> link. */
export function downloadBlob(blob, fileName, doc = document, urlApi = URL) {
  const href = urlApi.createObjectURL(blob);
  const a = doc.createElement("a");
  a.href = href;
  a.download = fileName;
  a.rel = "noopener";
  a.style.display = "none";
  doc.body.append(a);
  a.click();
  a.remove();
  const timer = setTimeout(() => urlApi.revokeObjectURL(href), 4000);
  timer?.unref?.();                                            // never keeps a test process alive
}

/**
 * Share the PNG with the system share sheet when files can be shared, otherwise download it.
 * @returns {Promise<"shared"|"cancelled"|"downloaded">}
 */
export async function shareCardFile({ blob, fileName, title, text, nav = globalThis.navigator, doc = globalThis.document,
                                      FileCtor = globalThis.File, urlApi = URL }) {
  const file = typeof FileCtor === "function" ? new FileCtor([blob], fileName, { type: "image/png" }) : null;
  if (file && typeof nav?.share === "function" && typeof nav?.canShare === "function" && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title, text });
      return "shared";
    } catch (error) {
      if (error?.name === "AbortError") return "cancelled";       // the player closed the share sheet
      // any other refusal (e.g. NotAllowedError): fall back to a download below
    }
  }
  downloadBlob(blob, fileName, doc, urlApi);
  return "downloaded";
}

/**
 * Share Result (the finish screen's primary button): the spoiler-free text — score line, grid and the
 * language-matched game link — through the system share sheet, `navigator.share({ text })` only. No `files`
 * (iOS Safari then drops the text or the link preview) and no `title` (it would repeat the first line).
 * Call it straight from the tap, before any await, so the share sheet keeps the user activation.
 * Closing the sheet (AbortError) is silent: no message and no clipboard write. Without Web Share (most desktop
 * browsers), when it refuses this text, or on any other error the same text is copied to the clipboard.
 * @returns {Promise<"shared"|"cancelled"|"copied"|"failed">}
 */
export async function shareResultText({ text, nav = globalThis.navigator, copy = copyText }) {
  if (typeof nav?.share === "function" && (typeof nav.canShare !== "function" || nav.canShare({ text }))) {
    try {
      await nav.share({ text });
      return "shared";
    } catch (error) {
      if (error?.name === "AbortError") return "cancelled";       // the player closed the share sheet
      // NotAllowedError, TypeError, …: copy the same text below
    }
  }
  return (await copy(text)) ? "copied" : "failed";
}
