// SixUp — short status message (also announced to screen readers through role="status").

let hideTimer = null;

export function showToast(text, { ms = 2200, el = document.getElementById("toast") } = {}) {
  if (!el) return;
  el.textContent = text;
  el.classList.add("is-visible");
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => el.classList.remove("is-visible"), ms);
}
