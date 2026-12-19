// SixUp — tiny DOM helpers and inline SVG icons (no dependencies).

/**
 * Create an element. props: class, text, html (trusted static markup only), dataset, attributes, on* handlers.
 * Children: nodes, strings (as text) or falsy values (skipped).
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "text") el.textContent = value;
    else if (key === "html") el.innerHTML = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const svg = (body, viewBox = "0 0 24 24") =>
  `<svg viewBox="${viewBox}" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = Object.freeze({
  // open: outline body, shackle lifted and open on the right; closed: solid body, shackle down
  lockOpen: svg('<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V6.5a4 4 0 0 1 7.8-1.3"/>'),
  lockClosed: svg('<path d="M8 11V7.5a4 4 0 0 1 8 0V11"/><rect x="4" y="11" width="16" height="10" rx="2.5" '
                  + 'fill="currentColor"/>'),
  shield: svg('<path d="M12 3 5 6v5.5c0 4.3 3 7.9 7 9.5 4-1.6 7-5.2 7-9.5V6z" fill="currentColor" fill-opacity=".18"/>'
              + '<path d="m9 12 2 2 4-4"/>'),
  shieldBroken: svg('<path d="M12 3 5 6v5.5c0 4.3 3 7.9 7 9.5 4-1.6 7-5.2 7-9.5V6z" fill="currentColor" fill-opacity=".14"/>'
                    + '<path d="m12.5 5.5-2 4.5 3 2-2.5 4.5"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2'
           + 'M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>'),
});
