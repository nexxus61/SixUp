// SixUp — Archive drawer: today plus the last 7 UTC days (never before Day #1).
// Tapping today opens the real Daily puzzle; tapping a past day opens it as Practice.
// Phase 4B-4: texts, dates and category titles in the active language.

import {
  DIFFICULTY_LEVELS, formatMultiplier, getArchiveDayNumbers, getUtcDateString, selectDailyPuzzleSpec,
} from "../engine/index.js";
import { ARCHIVE_WINDOW_DAYS } from "../data/loader.js";
import { i18n, t } from "../i18n/index.js";
import { h, ICONS } from "./dom.js";
import { localTitle } from "./labels.js";

/** "Dec 18" (UTC) for a day number; "18 Ara" in Turkish. */
export function shortUtcDate(dayNumber) {
  const [, month, day] = getUtcDateString(dayNumber).split("-").map(Number);
  return t("archive.date", { month: i18n.month(month - 1), day });
}

/** Today first, then up to 7 earlier days, newest first. */
export function archiveDayList(todayDayNumber, windowDays = ARCHIVE_WINDOW_DAYS) {
  return [todayDayNumber, ...getArchiveDayNumbers(todayDayNumber, windowDays)];
}

/**
 * Badge text of a finished game: "1731 pts · ×2.08" with a level (the effective multiplier since 4B-3e, else
 * the level's), "846 / 1000" for a classic game; "· 2/3" when more than one level of the day is finished.
 */
function finishedText(summary) {
  const count = Number.isInteger(summary.finishedCount) && summary.finishedCount > 1 ? ` · ${summary.finishedCount}/3` : "";
  if (DIFFICULTY_LEVELS.includes(summary.difficulty) && Number.isInteger(summary.finalScore)) {
    const multiplier = typeof summary.effectiveMultiplier === "number" ? summary.effectiveMultiplier : summary.multiplier;
    return `${t("archive.pts", { score: summary.finalScore, mult: formatMultiplier(multiplier) })}${count}`;
  }
  return Number.isInteger(summary.score) ? `${summary.score} / 1000${count}` : `${t("archive.completed")}${count}`;
}

/**
 * Badge for a row: { text, tone: "unplayed"|"progress"|"done", shield: null|"intact"|"broken" }.
 * @param {{status: string, score?: number|null, finalScore?: number|null, multiplier?: number,
 *          difficulty?: string, shieldIntact?: boolean|null}} summary
 */
export function archiveBadge(summary) {
  if (summary?.status === "playing") return { text: t("archive.inProgress"), tone: "progress", shield: null };
  if (summary?.status === "finished") {
    const shield = summary.shieldIntact === true ? "intact" : summary.shieldIntact === false ? "broken" : null;
    return { text: finishedText(summary), tone: "done", shield };
  }
  return { text: t("archive.unplayed"), tone: "unplayed", shield: null };
}

/**
 * Rows of the drawer (pure apart from the injected getSummary).
 * Today shows the Daily saves. A past day shows its Practice saves, or — when it was never practised — the
 * result of the real Daily games played on that day. getSummary({ dayNumber, mode }) is the whole day
 * (store.getGameSummary without a level): the game in progress, else the day's best game (4B-3e).
 * @param {{manifest: object, today: number, getSummary: (o: {dayNumber: number, mode: string}) => object}} input
 */
export function buildArchiveRows({ manifest, today, getSummary }) {
  return archiveDayList(today).map((dayNumber) => {
    const isToday = dayNumber === today;
    let summary;
    if (isToday) summary = getSummary({ dayNumber, mode: "daily" });
    else {
      summary = getSummary({ dayNumber, mode: "archive" });
      if (summary.status === "unplayed") {
        const daily = getSummary({ dayNumber, mode: "daily" });
        if (daily.status === "finished") summary = daily;
      }
    }
    const spec = selectDailyPuzzleSpec(manifest, dayNumber);
    return {
      dayNumber, isToday, title: localTitle(spec.categoryId, spec.title),
      dateLabel: shortUtcDate(dayNumber), badge: archiveBadge(summary),
    };
  });
}

/**
 * @param {{drawer: object, manifest: object|null, today: number, currentDay: number, currentMode: string,
 *          getSummary: Function, onOpenDay: (day: number) => void}} deps
 */
export function openArchive({ drawer, manifest, today, currentDay, currentMode, getSummary, onOpenDay }) {
  if (!manifest) {
    drawer.setContent(h("p", { class: "drawer__empty", text: t("archive.unavailable") }));
    drawer.open();
    return;
  }
  const rows = buildArchiveRows({ manifest, today, getSummary });
  drawer.setContent(
    h("p", { class: "drawer__intro", text: t("archive.intro") }),
    h("ul", { class: "archive-list", role: "list" }, rows.map((row) => {
      const current = row.dayNumber === currentDay && (row.isToday ? currentMode === "daily" : currentMode === "archive");
      return h("li", {},
        h("button", {
          class: `archive-row${row.isToday ? " archive-row--today" : ""}${current ? " is-current" : ""}`,
          type: "button", dataset: { day: String(row.dayNumber) }, "aria-current": current ? "true" : null,
          "aria-label": t(row.isToday ? "archive.rowAriaToday" : "archive.rowAria",
            { day: row.dayNumber, title: row.title, date: row.dateLabel, badge: row.badge.text }),
          onclick: () => { drawer.close(); onOpenDay(row.dayNumber); },
        },
        h("span", { class: "archive-row__num", text: `#${row.dayNumber}` }),
        h("span", { class: "archive-row__text" },
          h("span", { class: "archive-row__title", text: row.title }),
          h("span", { class: "archive-row__meta", text: row.isToday ? `${row.dateLabel} · ${t("archive.today")}` : row.dateLabel })),
        h("span", { class: `badge badge--${row.badge.tone}` },
          row.badge.shield ? h("span", { class: `badge__shield badge__shield--${row.badge.shield}`, "aria-hidden": "true",
                                         html: row.badge.shield === "intact" ? ICONS.shield : ICONS.shieldBroken }) : null,
          row.badge.text)));
    })));
  drawer.open();
}
