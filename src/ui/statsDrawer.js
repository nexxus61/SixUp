// SixUp — Stats drawer (numbers come from the pure computeStats() in stats.js).

import { formatMultiplier } from "../engine/index.js";
import { h, ICONS } from "./dom.js";
import { difficultyBadgeText } from "./labels.js";
import { computeStats } from "./stats.js";

const MODE_NAMES = [["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"], ["classic", "Classic"]];

/**
 * "Easy 2 · Medium 5 · Hard 1 · Avg ×1.87": games played per level (levels with no game are left out; Classic
 * only when played) and the mean effective multiplier of the daily bests (0.01 grid, Phase 4B-3e).
 */
export function modeSummaryText(stats) {
  const parts = MODE_NAMES.filter(([key]) => stats.modes[key] > 0).map(([key, name]) => `${name} ${stats.modes[key]}`);
  return [...parts, `Avg ${formatMultiplier(stats.avgMultiplier)}`].join(" · ");
}

function kpi(label, value, sub, id) {
  return h("div", { class: "kpi", id },
    h("span", { class: "kpi__value", text: value }),
    h("span", { class: "kpi__label", text: label }),
    sub ? h("span", { class: "kpi__sub", text: sub }) : null);
}

/**
 * @param {{drawer: object, history: object[], today: number, onPlayToday: () => void}} deps
 */
export function openStats({ drawer, history, today, onPlayToday }) {
  const stats = computeStats(history, today);
  if (stats.empty) {
    drawer.setContent(h("div", { class: "stats-empty" },
      h("span", { class: "stats-empty__icon", "aria-hidden": "true", html: ICONS.chart }),
      h("p", { class: "stats-empty__title", text: "No stats yet" }),
      h("p", { class: "stats-empty__text", text: "Finish a daily puzzle to start your stats and your streak. Practice games are not counted." }),
      h("button", { class: "btn btn--primary btn--block", type: "button", id: "stats-play-today",
                    onclick: () => { drawer.close(); onPlayToday(); }, text: "Play Today's Puzzle" })));
    drawer.open();
    return;
  }
  drawer.setContent(
    h("div", { class: "kpi-grid" },
      kpi("Days Played", String(stats.played), stats.games > stats.played ? `${stats.games} games` : null, "kpi-played"),
      kpi("Avg Best", String(stats.avgScore), null, "kpi-avg"),
      kpi("Streak", String(stats.streak), `Best: ${stats.bestStreak}`, "kpi-streak"),
      kpi("Shield Kept", `${stats.shieldKeptPct}%`, null, "kpi-shield")),
    h("p", { class: "stats-modes", id: "stats-modes", text: modeSummaryText(stats) }),
    h("section", { class: "dist", "aria-labelledby": "dist-title" },
      h("h3", { class: "settings-block__title", id: "dist-title", text: "Score Distribution (base 0–1000)" }),
      h("ul", { class: "dist__list", role: "list" }, stats.distribution.map((row) => h("li", {
        class: "dist__row", "aria-label": `${row.label}: ${row.count} game${row.count === 1 ? "" : "s"}`,
      },
      h("span", { class: "dist__label", text: row.label }),
      h("span", { class: "dist__track", "aria-hidden": "true" },
        h("span", { class: `dist__fill${row.count ? "" : " is-zero"}`, style: `--fill:${(row.ratio * 100).toFixed(1)}%` })),
      h("span", { class: "dist__count", text: String(row.count) }))))),
    stats.best ? h("p", { class: "stats-best", id: "stats-best" },
      h("strong", { text: `Best: ${stats.best.score}` }),
      ` · #${stats.best.dayNumber} ${stats.best.title}`.trimEnd(),
      stats.best.difficulty ? ` · ${difficultyBadgeText({ difficulty: stats.best.difficulty,
        multiplier: stats.best.effectiveMultiplier ?? stats.best.multiplier })}` : "") : null,
    h("p", { class: "form__note", text: "Daily games only: each day counts with its best level. Practice and Sandbox games are never counted." }));
  drawer.open();
}
