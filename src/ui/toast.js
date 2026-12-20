// SixUp — short status message (also announced to screen readers through role="status").
// type sets a thin semantic border: "info" (default), "success", "warning-yellow" or "warning-red".

export const TOAST_TYPES = Object.freeze(["info", "success", "warning-yellow", "warning-red"]);

let hideTimer = null;

export function showToast(text, { type = "info", ms = 2200, el = document.getElementById("toast") } = {}) {
  if (!el) return;
  const kind = TOAST_TYPES.includes(type) ? type : "info";
  el.textContent = text;
  el.className = `toast toast--${kind} is-visible`;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => el.classList.remove("is-visible"), ms);
}

/**
 * Hide the toast at once (Phase 4B-5c: when a hand ends and the result screen opens, a shield / tool toast must not
 * hang over the result cards).
 */
export function hideToast({ el = document.getElementById("toast") } = {}) {
  clearTimeout(hideTimer);
  hideTimer = null;
  if (!el) return;
  el.classList.remove("is-visible");
  el.textContent = "";
}
