// SixUp — 3D ceramic logo badge with the signature reveal (inline SVG <mask> + CSS, no dependencies).
//
// Animated badge timeline (styles in main.css, all disabled under prefers-reduced-motion):
//   0.00–0.95s  spiral draw: a masked stroke starts at the white curl tip of the "6", runs clockwise round
//               the ring, climbs the stem and finally shoots up through the arrow head
//   0.85–1.35s  settle: the unmasked 3D layer fades in while the art scales 0.97 → 1, then a ceramic sheen
//   idle        every ~5 s a soft diagonal sheen plus a faint indigo ambient glow behind the badge
// The final frame never depends on the mask animation: the full 3D layer always fades in on its own.
//
// Geometry (512-unit space of assets/logo-badge.png, measured from the artwork): ring centre (256, 324),
// mid radius 86; the white curl tip shows at -88°, where the ring comes out from under the stem; arrow tip (256, 76).

export const LOGO_SRC = "./assets/logo-badge.png";
export const LOGO_MAIN_PATH = "M259 238.1 A86 86 0 1 1 170 324 C170 288 197 222 241 176 L253 150";
export const LOGO_HEAD_PATH = "M256 170 V64";
export const LOGO_MAIN_LENGTH = 599;   // 402.3 (268° arc) + 167.2 (cubic) + 28.6 (line), rounded up
export const LOGO_HEAD_LENGTH = 106;

let sequence = 0;

/** A page-unique id prefix, so several badges never share <mask> ids. */
export function nextLogoId() {
  sequence += 1;
  return `sixup-logo-${sequence}`;
}

const escapeAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * The inner markup of a badge (pure, no DOM). Static badges are a plain <img>; animated ones an inline SVG
 * with a draw mask, the unmasked 3D layer and a sheen masked by the logo's own luminance.
 * @param {{id?: string, animated?: boolean, src?: string}} options
 */
export function logoBadgeMarkup({ id = nextLogoId(), animated = false, src = LOGO_SRC } = {}) {
  const href = escapeAttr(src);
  if (!animated) {
    return `<span class="logo-badge__face"><img class="logo-badge__img" src="${href}" alt="" draggable="false" decoding="async"></span>`;
  }
  const draw = `${id}-draw`;
  const lum = `${id}-lum`;
  const sheen = `${id}-sheen`;
  return `<span class="logo-badge__glow" aria-hidden="true"></span>`
    + `<span class="logo-badge__face">`
    + `<svg class="logo-badge__art" viewBox="0 0 512 512" aria-hidden="true" focusable="false">`
    + `<defs>`
    + `<mask id="${draw}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">`
    + `<path class="lb-main" d="${LOGO_MAIN_PATH}" fill="none" stroke="#fff" stroke-width="84" stroke-linecap="butt" stroke-linejoin="round"/>`
    + `<path class="lb-head" d="${LOGO_HEAD_PATH}" fill="none" stroke="#fff" stroke-width="132" stroke-linecap="butt"/>`
    + `</mask>`
    + `<mask id="${lum}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">`
    + `<image href="${href}" width="512" height="512"/>`
    + `</mask>`
    + `<linearGradient id="${sheen}" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0.38" stop-color="#fff" stop-opacity="0"/>`
    + `<stop offset="0.5" stop-color="#fff" stop-opacity="0.6"/>`
    + `<stop offset="0.62" stop-color="#fff" stop-opacity="0"/>`
    + `</linearGradient>`
    + `</defs>`
    + `<image class="lb-full" href="${href}" width="512" height="512"/>`
    + `<image class="lb-reveal" href="${href}" width="512" height="512" mask="url(#${draw})"/>`
    + `<g mask="url(#${lum})"><rect class="lb-sheen" width="512" height="512" fill="url(#${sheen})"/></g>`
    + `</svg></span>`;
}

/**
 * The 3D logo badge element.
 * @param {{size?: number, animated?: boolean, celebrate?: boolean, breathe?: boolean, radius?: string,
 *          label?: string|null}} [options]
 *   animated: signature spiral reveal + idle sheen; celebrate: fast reveal + double sheen (implies animated);
 *   breathe: gentle pulse of the static badge (loading); radius: CSS radius (default 22%);
 *   label: accessible name, or null when the badge is decorative.
 */
export function createLogoBadge({ size = 72, animated = false, celebrate = false, breathe = false, radius,
                                  label = "SixUp" } = {}) {
  const isAnimated = animated || celebrate;
  const el = document.createElement("span");
  el.className = ["logo-badge", isAnimated ? "logo-badge--animated" : "logo-badge--static",
                  celebrate ? "logo-badge--celebrate" : "", breathe && !isAnimated ? "logo-badge--breathe" : ""]
    .filter(Boolean).join(" ");
  el.style.setProperty("--lb-size", `${size}px`);
  if (radius) el.style.setProperty("--lb-radius", radius);
  if (label) {
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", label);
  } else {
    el.setAttribute("aria-hidden", "true");
  }
  el.innerHTML = logoBadgeMarkup({ animated: isAnimated });
  return el;
}
