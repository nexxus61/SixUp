// SixUp — Phase 4C-1 Leaderboard drawer: Daily | Weekly (best 5 days) | Monthly (best 20 days).
// A plain list (rank · name · score) that never overflows at 320 px: names are cut with an ellipsis and the score
// column keeps its width. The player's own row is highlighted ("You"); when it is below the top rows it follows
// them after a gap. A row the server marks is_admin carries an ADMIN pill after the name (the name is cut first,
// the pill always stays whole). Rows come from the database functions (src/cloud/leaderboard.js); this file only
// draws them, and the name is always plain text (textContent), never markup.

import { getUtcDateString } from "../engine/index.js";
import { i18n, t } from "../i18n/index.js";
import { LEADERBOARD_KINDS, leaderboardWindow, splitLeaderboard } from "../cloud/leaderboard.js";
import { h, ICONS } from "./dom.js";

/** "20 Dec" / "20 Ara": a puzzle day's UTC date in the active language. */
export function puzzleDateText(dayNumber) {
  return new Date(`${getUtcDateString(dayNumber)}T00:00:00Z`)
    .toLocaleDateString(i18n.locale(), { day: "numeric", month: "short", timeZone: "UTC" });
}

/** A score with the language's digit grouping ("11,700" / "11.700"). */
export const scoreText = (score) => new Intl.NumberFormat(i18n.locale()).format(score);

/** The line under the tabs: which days a board covers and how it counts. */
export function leaderboardWindowText(kind, today) {
  const { fromDay, toDay } = leaderboardWindow(kind, today);
  if (kind === "daily") return t("lb.window.daily", { day: toDay, date: puzzleDateText(toDay) });
  return t(`lb.window.${kind}`, { from: puzzleDateText(fromDay), to: puzzleDateText(toDay) });
}

/** The visible text of the admin badge (the same in every language; its title / spoken name is t("lb.admin")). */
export const ADMIN_BADGE_TEXT = "ADMIN";

/**
 * The ADMIN pill of a leaderboard row: a crown icon and "ADMIN" in a gradient pill, titled "Admin" / "Yönetici".
 * Drawn only for a row the server marked is_admin (normalizeLeaderboard → isAdmin === true).
 */
export function adminBadge() {
  return h("span", { class: "lb-admin", title: t("lb.admin") },
    h("span", { class: "lb-admin__icon", "aria-hidden": "true", html: ICONS.crown }),
    h("span", { class: "lb-admin__text", text: ADMIN_BADGE_TEXT }));
}

function row(entry) {
  const admin = entry.isAdmin === true;
  return h("li", {
    class: `lb-row${entry.isMe ? " is-me" : ""}${admin ? " is-admin" : ""}`,
    "aria-label": t(admin ? "lb.rowAriaAdmin" : "lb.rowAria", { rank: entry.rank, name: entry.name, score: scoreText(entry.score) }),
    ...(entry.isMe ? { "aria-current": "true" } : {}),
  },
  h("span", { class: "lb-row__rank", "aria-hidden": "true", text: String(entry.rank) }),
  h("span", { class: "lb-row__name", "aria-hidden": "true" },
    h("span", { class: "lb-row__text", text: entry.name }),
    admin ? adminBadge() : null,
    entry.isMe ? h("span", { class: "lb-row__you", text: t("lb.you") }) : null),
  h("span", { class: "lb-row__score", "aria-hidden": "true", text: scoreText(entry.score) }));
}

/**
 * @param {{drawer: object, cloud: {leaderboard: (kind: string, day: number) => Promise<object[]>},
 *          today: number, kind?: string, onKind?: (kind: string) => void, log?: Function,
 *          nameHint?: boolean}} deps  nameHint: add "Set your nickname in Settings." (the player has none yet)
 */
export function openLeaderboard({ drawer, cloud, today, kind = "daily", onKind = () => {}, log = () => {},
                                  nameHint = true }) {
  let current = LEADERBOARD_KINDS.includes(kind) ? kind : "daily";
  let token = 0;
  const cache = new Map();

  const tabs = LEADERBOARD_KINDS.map((each) => h("button", {
    class: "lb-tab", type: "button", role: "tab", id: `lb-tab-${each}`, "aria-controls": "lb-panel",
    dataset: { kind: each },
    onclick: () => select(each),
  },
  h("span", { class: "lb-tab__name", text: t(`lb.tab.${each}`) }),
  h("span", { class: "lb-tab__sub", text: t(`lb.tabSub.${each}`) })));
  const tablist = h("div", { class: "lb-tabs", role: "tablist", "aria-label": t("lb.title") }, tabs);
  const windowLine = h("p", { class: "lb-window", id: "lb-window" });
  const panel = h("div", { class: "lb-panel", id: "lb-panel", role: "tabpanel", "aria-live": "polite" });
  const meLine = h("p", { class: "lb-me", id: "lb-me" });

  function markTabs() {
    for (const tab of tabs) {
      const on = tab.dataset.kind === current;
      tab.setAttribute("aria-selected", String(on));
      tab.classList.toggle("is-active", on);
    }
    panel.setAttribute("aria-labelledby", `lb-tab-${current}`);
    windowLine.textContent = leaderboardWindowText(current, today);
  }

  function showRows(rows) {
    panel.removeAttribute("aria-busy");
    if (!rows.length) {
      panel.replaceChildren(h("p", { class: "lb-state", text: t(current === "daily" ? "lb.empty.daily" : "lb.empty.other") }));
      meLine.textContent = "";
      return;
    }
    const { top, me, meOutside } = splitLeaderboard(rows);
    panel.replaceChildren(h("ol", { class: "lb-list", role: "list" },
      top.map(row),
      meOutside ? h("li", { class: "lb-gap", "aria-hidden": "true", text: "⋯" }) : null,
      meOutside ? row(me) : null));
    const rank = me ? t("lb.yourRank", { rank: me.rank, score: scoreText(me.score) }) : "";
    meLine.textContent = !me ? t("lb.notRanked") : nameHint ? `${rank} · ${t("lb.nameHint")}` : rank;
  }

  function showError() {
    panel.removeAttribute("aria-busy");
    meLine.textContent = "";
    panel.replaceChildren(h("div", { class: "lb-state lb-state--error" },
      h("p", { text: t("lb.error") }),
      h("button", { class: "btn btn--sm", type: "button", id: "lb-retry", text: t("lb.retry"),
                    onclick: () => { cache.delete(current); load(); } })));
  }

  async function load() {
    const mine = ++token;
    const kindNow = current;
    if (cache.has(kindNow)) {
      showRows(cache.get(kindNow));
      return;
    }
    panel.setAttribute("aria-busy", "true");
    panel.replaceChildren(h("p", { class: "lb-state", text: t("lb.loading") }));
    meLine.textContent = "";
    try {
      const rows = await cloud.leaderboard(kindNow, today);
      cache.set(kindNow, rows);
      log("leaderboard-load", { kind: kindNow, rows: rows.length });
      if (mine === token) showRows(rows);
    } catch (error) {
      log("leaderboard-failed", { kind: kindNow, reason: error?.kind ?? "server" });
      if (mine === token) showError();
    }
  }

  function select(next) {
    if (!LEADERBOARD_KINDS.includes(next) || (next === current && panel.childElementCount)) return;
    current = next;
    onKind(next);
    markTabs();
    load();
  }

  markTabs();
  drawer.setContent(
    h("div", { class: "lb" },
      tablist,
      windowLine,
      panel,
      meLine,
      h("p", { class: "form__note lb-note" },
        h("span", { class: "lb-note__icon", "aria-hidden": "true", html: ICONS.trophy }),
        t("lb.note"))));
  drawer.open();
  load();
  return { select, current: () => current };
}
