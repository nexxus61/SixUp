// SixUp — theme handling. The saved preference is "system" | "dark" | "light" (src/storage/localStore.js);
// the page shows the resolved theme through <html data-theme>. index.html applies it before the first paint.

import { ICONS } from "./dom.js";

export const THEME_COLORS = Object.freeze({ dark: "#0D1117", light: "#F3F6FA" });

/** "dark" or "light" for a preference and the device setting (pure). */
export function resolveTheme(preference, prefersDark) {
  if (preference === "dark" || preference === "light") return preference;
  return prefersDark ? "dark" : "light";
}

/**
 * Wire the theme button. Pressing it saves the opposite of the theme on screen as an explicit choice.
 * While the preference is "system", device changes are followed live.
 */
export function initTheme({ store, button, root = document.documentElement, win = window }) {
  const media = typeof win.matchMedia === "function" ? win.matchMedia("(prefers-color-scheme: dark)") : null;
  const meta = win.document.querySelector('meta[name="theme-color"]');

  const apply = () => {
    const theme = resolveTheme(store.getTheme(), Boolean(media?.matches));
    root.setAttribute("data-theme", theme);
    meta?.setAttribute("content", THEME_COLORS[theme]);
    const next = theme === "dark" ? "light" : "dark";
    button.innerHTML = theme === "dark" ? ICONS.sun : ICONS.moon;
    button.setAttribute("aria-label", `Switch to ${next} theme`);
    button.title = `Switch to ${next} theme`;
    return theme;
  };

  media?.addEventListener?.("change", () => {
    if (store.getTheme() === "system") apply();
  });
  button.addEventListener("click", () => {
    const current = root.getAttribute("data-theme") === "dark" ? "dark" : "light";
    store.setTheme(current === "dark" ? "light" : "dark");
    apply();
  });
  return apply();
}
