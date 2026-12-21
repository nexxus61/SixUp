// SixUp — app update UI (v2.7.0): the floating "New update ready" banner, the tiny dot on the Settings gear and the
// Settings → App & Updates control. The logic lives in src/pwa/updater.js; this file only draws its state.
//
// The banner never shows while a hand is on the board (the updater holds it). It lives in the page flow just above the
// footer, where it has its own slot, and floats (sticky) 12 px above the bottom safe area only while that strip of the
// screen holds no critical action (AVOID_SELECTOR: Play, the level picker, the share and level buttons, the footer
// links). Otherwise it stays docked in its slot (.is-docked), so it never covers one; while it is docked out of view,
// the Settings gear carries the update dot instead. While it shows, <html> gets .has-update-banner, which lifts the
// toast over it. "×" (Later) hides it for this update until the next visit; the gear then carries the dot and Settings
// still offers "Update now".

import { t } from "../i18n/index.js";
import { h, ICONS } from "./dom.js";

/** Gap kept free between the banner and the screen edge, and between the page content and the banner (px). */
export const BANNER_GAP_PX = 12;
/** Critical actions the floating banner never covers: it stays docked in its slot while one is under it. */
export const AVOID_SELECTOR = "#main .btn, #main .difficulty__option, .site-footer__link";
/** Scrolling: float or dock once the page has come to rest (no flicker while buttons pass by). */
export const SCROLL_SETTLE_MS = 120;

const intersects = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Whether the floating banner would cover a critical action: the strip it floats in (its own width and height, its
 * bottom offset above the viewport's bottom edge) against the boxes of the actions on screen. Pure (tests).
 * @param {{viewportHeight: number, bottomOffset: number, banner: {left: number, right: number, height: number},
 *          targets: Array<{left: number, right: number, top: number, bottom: number, width?: number, height?: number}>}} layout
 */
export function floatWouldCover({ viewportHeight, bottomOffset, banner, targets }) {
  const zone = { left: banner.left, right: banner.right, bottom: viewportHeight - bottomOffset,
                 top: viewportHeight - bottomOffset - banner.height };
  return targets.some((box) => (box.width ?? box.right - box.left) > 0 && (box.height ?? box.bottom - box.top) > 0
    && intersects(zone, box));
}

const spinner = () => '<span class="spinner" aria-hidden="true"></span>';

/**
 * What the Settings update control shows for an updater state (pure: tests read it without a DOM).
 * action: "check" (checkForUpdates), "apply" (applyUpdate), "reload" (no Service Worker: a plain reload), "none".
 * @param {{status: string, version: string, inRound?: boolean}} state
 * @param {{canReload?: boolean}} [options] canReload: a plain reload is safe (saved progress survives it, no hand on)
 */
export function updateControlModel(state, { canReload = false } = {}) {
  const base = { action: "check", label: t("update.check"), icon: "refresh", tone: "neutral", primary: false,
                 disabled: false, busy: false, hidden: false, note: "", announce: "" };
  switch (state.status) {
    case "checking":
      return { ...base, action: "none", label: t("update.checking"), disabled: true, busy: true,
               announce: t("update.checking") };
    case "up-to-date": {
      const label = t("update.upToDate", { version: state.version });
      return { ...base, label, icon: "check", tone: "success", announce: label };
    }
    case "offline":
      return { ...base, label: t("update.offline"), icon: "alert", tone: "warning", announce: t("update.offline") };
    case "available":
      return state.inRound
        ? { ...base, action: "none", label: t("update.afterRound"), icon: "update", tone: "accent", disabled: true }
        : { ...base, action: "apply", label: t("update.now"), icon: "update", tone: "accent", primary: true,
            announce: t("update.banner.text") };
    case "applying":
      return { ...base, action: "none", label: t("update.applying"), tone: "accent", primary: true, disabled: true,
               busy: true, announce: t("update.applying") };
    case "unsupported": {
      const reload = canReload && !state.inRound;
      return { ...base, action: reload ? "reload" : "none", label: t("update.reload"), hidden: !reload,
               note: t("update.unsupported") };
    }
    default:
      return base;
  }
}

/**
 * Settings → App & Updates: the version line (passed in: it is also the 5-tap Admin trigger) and one button that
 * checks, then applies. It follows the updater until it leaves the page (a new Settings drawer replaces it).
 * @param {{updater: object, versionEl: Element, canReload?: () => boolean, onReload?: () => void,
 *          log?: (event: string, detail?: object) => void}} deps
 * @returns {{el: Element, refresh: () => void, destroy: () => void}}
 */
export function renderUpdateSection({ updater, versionEl, canReload = () => false, onReload = () => {}, log = () => {} }) {
  const icon = h("span", { class: "btn__icon", "aria-hidden": "true" });
  const label = h("span", { class: "btn__label" });
  const button = h("button", { class: "btn btn--sm btn--block app-update__btn", type: "button", id: "update-check" },
    icon, label);
  const note = h("p", { class: "form__note app-update__note", id: "update-note", hidden: true });
  const live = h("span", { class: "visually-hidden", id: "update-status", role: "status", "aria-live": "polite" });
  const el = h("section", { class: "settings-block app-update", id: "settings-app", "aria-labelledby": "set-app" },
    h("h3", { class: "settings-block__title", id: "set-app", text: t("settings.app") }),
    versionEl, button, note, live);

  let model = null;
  let unsubscribe = () => {};
  const render = (state) => {
    if (el.isConnected === false && model !== null) {        // replaced by a newer Settings drawer
      unsubscribe();
      return;
    }
    model = updateControlModel(state, { canReload: Boolean(canReload()) });
    button.hidden = model.hidden;
    button.disabled = model.disabled;
    button.setAttribute("aria-busy", String(model.busy));
    button.dataset.tone = model.tone;
    button.dataset.action = model.action;
    button.classList.toggle("btn--primary", model.primary);
    icon.innerHTML = model.busy ? spinner() : ICONS[model.icon] ?? "";
    label.textContent = model.label;
    note.textContent = model.note;
    note.hidden = !model.note;
    live.textContent = model.announce;
  };
  button.addEventListener("click", () => {
    if (!model || button.disabled) return;
    if (model.action === "apply") {
      log("update-tap", { from: "settings" });
      updater.applyUpdate();
    } else if (model.action === "check") {
      log("update-check", { from: "settings" });
      updater.checkForUpdates({ manual: true });
    } else if (model.action === "reload") {
      log("update-reload", { from: "settings" });
      onReload();
    }
  });
  render(updater.getState());
  unsubscribe = updater.subscribe(render);
  return { el, refresh: () => render(updater.getState()), destroy: () => unsubscribe() };
}

/**
 * The floating banner and the Settings gear dot. Call refresh() after a language switch.
 * @param {{updater: object, settingsButton?: Element|null, before?: Element|null, doc?: Document,
 *          log?: (event: string, detail?: object) => void}} deps
 *   before: the element the banner goes in front of (the site footer, inside .app); else it is appended to <body>.
 * @returns {{el: Element, refresh: () => void, relayout: () => void}} relayout: after the screen changed (main.js show())
 */
export function createUpdateBanner({ updater, settingsButton = null, before = null, doc = document, log = () => {} }) {
  const root = doc.documentElement;
  const text = h("p", { class: "update-banner__text", id: "update-banner-text", role: "status", "aria-live": "polite" });
  const applyIcon = h("span", { class: "btn__icon", "aria-hidden": "true" });
  const applyLabel = h("span", { class: "btn__label" });
  const apply = h("button", { class: "btn btn--primary btn--sm update-banner__apply", type: "button",
                              id: "update-banner-apply" }, applyIcon, applyLabel);
  const later = h("button", { class: "update-banner__later", type: "button", id: "update-banner-later",
                              html: ICONS.close });
  const el = h("div", { class: "update-banner", id: "update-banner", role: "region",
                        "aria-labelledby": "update-banner-text", hidden: true },
    h("span", { class: "update-banner__icon", "aria-hidden": "true", html: ICONS.update }),
    text, apply, later);
  if (before?.parentNode) before.parentNode.insertBefore(el, before);
  else doc.body.append(el);

  let shown = false;
  let state = updater.getState();
  /** Slide in (shown) or fade in (floating again after it was docked). */
  const restartEntry = (kind = "is-entering") => {
    el.classList.remove("is-entering", "is-refloat");
    void el.offsetWidth;                                       // restart the animation
    el.classList.add(kind);
  };

  let docked = false;
  let offscreen = false;

  /** The gear: a dot when the banner was closed, or while it waits docked out of view. */
  const paintGear = () => {
    if (!settingsButton) return;
    const dot = Boolean(state.dot) || (shown && offscreen && state.status === "available");
    settingsButton.classList.toggle("has-update", dot);
    const name = dot ? t("nav.settingsUpdate") : t("nav.settings");
    settingsButton.setAttribute("aria-label", name);
    settingsButton.setAttribute("title", name);
  };

  /**
   * Float or dock (never over a critical action), then lift the toast over the banner: its height plus its gaps, or
   * more when it sits higher (docked above the footer). Runs on show, on screen changes, resize and scroll (per frame).
   */
  const layout = () => {
    const win = doc.defaultView;
    const viewport = win?.innerHeight;
    const lift = (height, fromBottom = 0) => root.style.setProperty("--update-banner-space",
      `${Math.max((Math.ceil(height) || 56) + 2 * BANNER_GAP_PX, fromBottom)}px`);
    offscreen = false;
    if (!shown) {
      if (docked) {
        docked = false;
        el.classList.remove("is-docked");
      }
      paintGear();
      return;
    }
    const box = el.getBoundingClientRect();
    if (!Number.isFinite(viewport)) {                          // no layout information: float, lift by its height
      lift(box.height);
      paintGear();
      return;
    }
    const bottomOffset = Number.parseFloat(win.getComputedStyle?.(el)?.bottom ?? "") || BANNER_GAP_PX;
    const cover = floatWouldCover({
      viewportHeight: viewport, bottomOffset, banner: { left: box.left, right: box.right, height: box.height },
      targets: [...doc.querySelectorAll(AVOID_SELECTOR)].map((node) => node.getBoundingClientRect()),
    });
    if (cover !== docked) {
      docked = cover;
      el.classList.toggle("is-docked", docked);
      if (!docked) restartEntry("is-refloat");                 // back to floating: a short fade
    }
    const now = el.getBoundingClientRect();
    offscreen = now.top >= viewport || now.bottom <= 0;
    lift(now.height, Math.ceil(viewport - now.top));
    paintGear();
  };
  let frame = 0;
  const schedule = () => {
    if (!shown || frame) return;
    const raf = doc.defaultView?.requestAnimationFrame;
    if (typeof raf !== "function") {
      layout();
      return;
    }
    frame = raf.call(doc.defaultView, () => {
      frame = 0;
      layout();
    });
  };
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    if (el.parentNode && el.parentNode !== doc.body) observer.observe(el.parentNode);   // the page grew or shrank
  }
  el.addEventListener("animationend", schedule);               // the slide-in transform is gone: measure the real spot
  doc.defaultView?.addEventListener?.("resize", schedule, { passive: true });
  let settle = null;
  doc.defaultView?.addEventListener?.("scroll", () => {
    if (!shown) return;
    clearTimeout(settle);
    settle = setTimeout(schedule, SCROLL_SETTLE_MS);
  }, { passive: true });

  const render = (next) => {
    state = next;
    const applying = state.status === "applying";
    const visible = state.bannerVisible || (applying && shown);
    el.setAttribute("aria-label", t("update.banner.region"));
    later.setAttribute("aria-label", t("update.banner.later"));
    later.setAttribute("title", t("update.banner.later"));
    apply.disabled = applying;
    apply.setAttribute("aria-busy", String(applying));
    applyIcon.innerHTML = applying ? spinner() : "";
    applyIcon.hidden = !applying;
    applyLabel.textContent = applying ? t("update.applying") : t("update.banner.apply");
    later.hidden = applying;
    if (visible && !shown) {
      el.hidden = false;
      restartEntry();
      log("update-banner", { shown: true });
    } else if (!visible && shown) {
      el.hidden = true;
      el.classList.remove("is-entering", "is-refloat");
    }
    shown = visible;
    // empty while hidden: the text arriving with the banner is what screen readers announce (role="status")
    text.textContent = shown ? t("update.banner.text") : "";
    root.classList.toggle("has-update-banner", shown);
    if (!shown) root.style.removeProperty("--update-banner-space");
    layout();
  };

  apply.addEventListener("click", () => {
    log("update-tap", { from: "banner" });
    updater.applyUpdate();
  });
  later.addEventListener("click", () => {
    updater.dismissBanner();
    settingsButton?.focus?.({ preventScroll: true });          // focus lands on the gear, which now carries the dot
  });
  updater.subscribe(render);
  render(state);
  return { el, refresh: () => render(updater.getState()), relayout: layout };
}
