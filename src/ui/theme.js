// SixUp — theme handling. The saved preference is "system" | "dark" | "light" (src/storage/localStore.js);
// the page shows the resolved theme through <html data-theme>. index.html applies it before the first paint.
// The theme is chosen in Settings (System / Dark / Light).

export const THEME_COLORS = Object.freeze({ dark: "#0D1117", light: "#F8FAFC" });
export const THEME_OPTIONS = Object.freeze([
  Object.freeze({ value: "system", label: "System" }),
  Object.freeze({ value: "dark", label: "Dark" }),
  Object.freeze({ value: "light", label: "Light" }),
]);

/** "dark" or "light" for a preference and the device setting (pure). */
export function resolveTheme(preference, prefersDark) {
  if (preference === "dark" || preference === "light") return preference;
  return prefersDark ? "dark" : "light";
}

/**
 * Apply the saved preference now and follow device changes while it is "system".
 * Returns { apply, getPreference, setPreference, getResolved }.
 */
export function initTheme({ store, root = document.documentElement, win = window, onChange } = {}) {
  const media = typeof win.matchMedia === "function" ? win.matchMedia("(prefers-color-scheme: dark)") : null;
  const meta = win.document.querySelector('meta[name="theme-color"]');

  const apply = () => {
    const theme = resolveTheme(store.getTheme(), Boolean(media?.matches));
    root.setAttribute("data-theme", theme);
    meta?.setAttribute("content", THEME_COLORS[theme]);
    return theme;
  };

  media?.addEventListener?.("change", () => {
    if (store.getTheme() === "system") apply();
  });
  apply();

  return {
    apply,
    getPreference: () => store.getTheme(),
    getResolved: () => (root.getAttribute("data-theme") === "dark" ? "dark" : "light"),
    setPreference(preference) {
      store.setTheme(preference);
      const resolved = apply();
      onChange?.({ preference, resolved });
      return resolved;
    },
  };
}
