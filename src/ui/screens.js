// SixUp — briefing, finish summary, loading skeleton and error screens. Phase 4B-4: every text in the active
// language (src/i18n/index.js), card names and values included; rendering again after a language switch is safe.

import {
  DIFFICULTY_LABELS, DIFFICULTY_LEVELS, formatDuration, formatMultiplier, isV2Puzzle, MAX_SCORE,
} from "../engine/index.js";
import { i18n, t } from "../i18n/index.js";
import { h, ICONS } from "./dom.js";
import {
  cardLabel, doneLevelText, levelName, localPrompt, localSortLabel, localTitle, multiplierEquationText, playLevelText,
  rankChangeText, scoreBreakdownText, shieldResultText, splitSortLabel, starsText, upToText,
} from "./labels.js";
import { createLogoBadge } from "./logoBadge.js";
import { sourceRefToUrl } from "./sourceLinks.js";
import { levelToolsStrip } from "./toolLabels.js";

/** "daily" | "practice" | "sandbox" for a game mode and the sandbox flag. */
export function screenVariant(mode, sandbox = false) {
  if (sandbox) return "sandbox";
  return mode === "archive" ? "practice" : "daily";
}

const BRIEFING_EYEBROW = {
  daily: () => t("briefing.eyebrow.daily"),
  practice: (day) => t("briefing.eyebrow.practice", { day }),
  sandbox: (day) => t("briefing.eyebrow.sandbox", { day }),
};
const BRIEFING_NOTE = {
  practice: () => t("briefing.note.practice"),
  sandbox: () => t("briefing.note.sandbox"),
};

/** True when a level of the day can still be picked: no game of it is finished or in progress. */
const isOpen = (games, level) => !games?.[level] || games[level].status === "unplayed";

/**
 * Easy / Medium / Hard picker (native radio buttons: arrow keys and screen readers work without extra code).
 * Spoiler-free: each option shows only its level, 1–5 stars and the day's maximum multiplier ("Up to ×2.50")
 * — never a card. Phase 4B-3e: a level already played today is a "✓ 1731 pts" card instead (a button that
 * opens its result when onView is given); only the levels not played yet can be picked.
 * @param {{preview: Record<string, {multiplier: number, difficultyStars: number}>, selected: string,
 *          onSelect: (level: string) => void, games?: Record<string, {status: string, finalScore?: number|null}>,
 *          onView?: (level: string) => void}} options
 */
export function renderDifficultyPicker({ preview, selected, onSelect, games = null, onView = null }) {
  const options = DIFFICULTY_LEVELS.map((level) => {
    const entry = preview[level];
    const stars = entry.difficultyStars;
    if (!isOpen(games, level)) {
      const done = games[level].status === "finished";
      const text = done ? doneLevelText(games[level]) : t("level.inProgress");
      return h("button", {
        class: `difficulty__option is-done${done ? "" : " is-progress"}`, type: "button", "data-level": level,
        id: `difficulty-${level}`, disabled: done && onView ? null : "disabled",
        "aria-label": done ? t("picker.doneAria", { level: levelName(level), score: text.replace("✓ ", "") })
          : t("picker.progressAria", { level: levelName(level), text }),
        onclick: done && onView ? () => onView(level) : null,
      },
      h("span", { class: "difficulty__name", text: levelName(level) }),
      h("span", { class: "difficulty__stars", "aria-hidden": "true", text: starsText(stars) }),
      h("span", { class: "difficulty__mult difficulty__done", text }));
    }
    const input = h("input", {
      class: "difficulty__input", type: "radio", name: "difficulty", value: level, id: `difficulty-${level}`,
    });
    input.checked = level === selected;
    return h("label", { class: `difficulty__option${level === selected ? " is-selected" : ""}`, for: `difficulty-${level}`,
                        "data-level": level },
      input,
      h("span", { class: "difficulty__name", text: levelName(level) }),
      h("span", { class: "difficulty__stars", "aria-hidden": "true", text: starsText(stars) }),
      h("span", { class: "visually-hidden", text: t("picker.stars", { stars }) }),
      h("span", { class: "difficulty__mult", text: upToText(entry.multiplier) }));
  });
  const fieldset = h("fieldset", { class: "difficulty", id: "difficulty-picker" },
    h("legend", { class: "difficulty__legend", text: t("picker.legend") }),
    h("div", { class: "difficulty__options" }, options));
  fieldset.addEventListener("change", (event) => {
    const level = event.target?.value;
    if (!DIFFICULTY_LEVELS.includes(level)) return;
    for (const option of options) option.classList.toggle("is-selected", option.dataset.level === level);
    const strip = fieldset.parentNode?.querySelector("#level-strip");
    if (strip) strip.textContent = levelToolsStrip(level) ?? "";
    onSelect?.(level);
  });
  return fieldset;
}

/**
 * Start screen, shown until the player presses Play.
 * difficulty: { preview, selected, onSelect } for the picker (omitted → no picker).
 */
export function renderBriefing({ puzzle, mode, dayNumber, onPlay, variant = screenVariant(mode), difficulty = null }) {
  const { top, bottom } = splitSortLabel(localSortLabel(puzzle), puzzle.direction);
  const eyebrow = (BRIEFING_EYEBROW[variant] ?? BRIEFING_EYEBROW.daily)(dayNumber);
  const prompt = localPrompt(puzzle.categoryId, puzzle.prompt);
  const v2 = isV2Puzzle(puzzle);
  // Phase 4B-5: one line under the picker for the selected level ("2 shields · exact value −10% · compare −10%")
  const stripText = difficulty && v2 ? levelToolsStrip(difficulty.selected) : null;
  return h("section", { class: "briefing", "aria-labelledby": "briefing-title" },
    h("div", { class: "briefing__head" },
      createLogoBadge({ size: 72, animated: true, label: t("briefing.logo") }),
      h("p", { class: "eyebrow", text: eyebrow }),
      h("h1", { class: "briefing__title", id: "briefing-title", text: localTitle(puzzle.categoryId, puzzle.title) }),
      h("div", { class: "direction-badge", "aria-label": t("briefing.order", { top, bottom }) },
        h("span", { text: `▲ ${top}` }), h("span", { "aria-hidden": "true", text: "→" }), h("span", { text: `▼ ${bottom}` })),
      prompt ? h("p", { class: "briefing__prompt", text: prompt }) : null),
    h("div", { class: "rules" },
      h("h2", { class: "rules__title", text: t("briefing.rulesTitle") }),
      h("ul", { class: "rules__list" },
        h("li", { text: t("briefing.rule.move") }),
        h("li", { text: t("briefing.rule.lock") }),
        v2 ? h("li", { text: t("briefing.rule.shields") }) : h("li", { text: t("briefing.rule.shield") }),
        h("li", { text: t("briefing.rule.finish") }),
        h("li", { text: t("briefing.rule.speed") }),
        h("li", { class: "hof-note", text: t("briefing.rule.hof") }))),
    difficulty ? renderDifficultyPicker(difficulty) : null,
    stripText ? h("p", { class: "level-strip", id: "level-strip", text: stripText }) : null,
    BRIEFING_NOTE[variant] ? h("p", { class: "briefing__hint", text: BRIEFING_NOTE[variant]() }) : null,
    h("button", { class: "btn btn--primary btn--block", type: "button", id: "play-btn", onclick: onPlay,
                  text: t("briefing.play") }),
    h("p", { class: "briefing__hint", text: difficulty ? t("briefing.hint.levels") : t("briefing.hint.timer") }));
}

function revealTone(card) {
  const off = Math.abs(card.delta);
  return off === 0 ? "correct" : off === 1 ? "near" : "far";
}

function sourceLink(card, label) {
  const href = sourceRefToUrl(card.sourceRef);
  if (!href) return h("span", { class: "reveal__src-none", "aria-hidden": "true" });
  return h("a", {
    class: "reveal__src", href, target: "_blank", rel: "noopener noreferrer",
    "aria-label": t("finish.verifyFor", { label }), title: t("finish.verify"), text: "↗",
  });
}

/** True for a flawless finish (all six in place, or the maximum score). */
export function isPerfectFinish(view) {
  return view.correctCount === 6 || view.score.total === MAX_SCORE;
}

/** Big score of the finish screen: the final score (with a level) or the 0..1000 score (classic). */
function finishScore(view) {
  if (!DIFFICULTY_LABELS[view.difficulty] || !Number.isInteger(view.finalScore)) {
    return h("h1", { class: "finish__score", id: "finish-score", "aria-label": t("finish.scoreAria", { score: view.score.total }) },
      String(view.score.total), h("small", { text: " / 1000" }));
  }
  return h("h1", { class: "finish__score", id: "finish-score",
                   "aria-label": t("finish.finalAria", { final: view.finalScore, base: view.score.total,
                                                         mult: formatMultiplier(view.effectiveMultiplier ?? view.multiplier).slice(1) }) },
    String(view.finalScore), h("small", { text: t("finish.pts") }));
}

/**
 * The finish note on the 2nd-shield rule (Phase 4B-5c), or null when none is due:
 *   won with the 2nd-shield rule                 → "2nd shield saved the run; multiplier bonus disabled."
 *   partial with the 2nd-shield rule, base > 400 → "Multiplier bonus disabled after 2 broken shields."
 *   partial with base ≤ 400                      → no note (below 400 there is no multiplier bonus anyway).
 */
export function secondShieldNoteKey(view) {
  if (view?.scoringVersion !== 2 || !view.secondShieldRuleApplied) return null;
  if (view.won) return "finish.secondShield";
  const threshold = Number.isInteger(view.bonusThreshold) ? view.bonusThreshold : 400;
  return view.score.total > threshold ? "finish.secondShieldLost" : null;
}

/** "Blind locks: 3 of 4 right" for a hand that ended in blind mode (Phase 4B-5c), else null. */
export function blindResultText(view) {
  const blind = (view?.slots ?? []).filter((slot) => slot.lockState === "blind-locked");
  if (!blind.length) return null;
  return t("finish.blindResult", { right: blind.filter((slot) => slot.correct).length, total: blind.length });
}

/**
 * "More modes today" (Phase 4B-3e): one compact button per other level — "Play Medium (Up to ×1.65)" for a
 * level not played yet, "Easy ✓ 1102 pts" (opens that result) for one already finished — and the day's best
 * once two or more levels are finished.
 * @param {{current: string|null, preview: object, games: object|null, onPlay: (level: string) => void,
 *          onView?: (level: string) => void, best?: {finalScore: number, difficulty: string|null}|null,
 *          finishedCount?: number}} modes
 */
export function renderOtherModes({ current, preview, games, onPlay, onView = null, best = null, finishedCount = 0,
                                   practice = false }) {
  const buttons = DIFFICULTY_LEVELS.filter((level) => level !== current).map((level) => {
    if (isOpen(games, level)) {
      return h("button", { class: "btn btn--compact mode-btn", type: "button", id: `play-${level}-btn`,
                           "data-level": level, onclick: () => onPlay(level), text: playLevelText(level, preview[level].multiplier) });
    }
    const done = games[level].status === "finished";
    return h("button", {
      class: "btn btn--compact mode-btn is-done", type: "button", id: `view-${level}-btn`, "data-level": level,
      disabled: done && onView ? null : "disabled", onclick: done && onView ? () => onView(level) : null,
      text: `${levelName(level)} ${done ? doneLevelText(games[level]) : t("level.inProgressChip")}`,
    });
  });
  if (!buttons.length) return null;
  const bestLine = best && finishedCount >= 2 && Number.isInteger(best.finalScore)
    ? h("p", { class: "modes__best", id: "day-best", text: t("modes.best", { score: best.finalScore })
        + (DIFFICULTY_LABELS[best.difficulty] ? ` · ${i18n.levelUpper(best.difficulty)}` : "") })
    : null;
  // 4B-5c: a Practice (or Sandbox) day is not "today": its own heading
  return h("section", { class: "modes", id: "other-modes", "aria-label": t(practice ? "modes.regionPractice" : "modes.region") },
    h("p", { class: "modes__title", text: t(practice ? "modes.titlePractice" : "modes.title") }),
    h("div", { class: "modes__buttons" }, buttons),
    bestLine);
}

/**
 * Finish summary: score, the accuracy line, shield, breakdown, the other levels of the day, the 6 cards in
 * their true order with source links, Share Result (primary: the text + game link through the share sheet,
 * else copied) + Share Card (secondary: the PNG card), the category source note and the countdown to the next
 * puzzle. modes: renderOtherModes() options (omitted → no level buttons). officialScore: the recorded score of the
 * level when another device saved it first (this hand's own score then does not count). A result synced from another
 * device (view.recordOnly, recordView.js) gets renderRecord() instead.
 */
export function renderFinish({ view, onShareResult, onShareCard, variant = screenVariant(view.mode), modes = null,
                               officialScore = null }) {
  if (view.recordOnly) return renderRecord({ view, onShareResult, onShareCard, modes });
  const eyebrow = t(`finish.eyebrow.${variant === "sandbox" || variant === "practice" ? variant : "daily"}`);
  const note = variant === "sandbox" || variant === "practice" ? t(`finish.note.${variant}`) : null;
  const v2 = view.scoringVersion === 2;
  const clean = v2 ? view.errors === 0 : view.shieldIntact;
  const noteKey = secondShieldNoteKey(view);
  const blindText = v2 ? blindResultText(view) : null;
  const shield = v2
    ? h("span", { class: `pill ${clean ? "pill--shield" : "pill--broken"}`, id: "finish-shield", text: shieldResultText(view) })
    : clean
      ? h("span", { class: "pill pill--shield", text: t("finish.perfectShield") })
      : h("span", { class: "pill pill--broken", text: t("finish.brokenShield", { count: view.preShieldCorrectCount }) });
  return h("section", { class: "finish", "aria-labelledby": "finish-score" },
    isPerfectFinish(view)
      ? h("div", { class: "finish__logo" }, createLogoBadge({ size: 56, celebrate: true, label: t("finish.perfectLogo") }))
      : null,
    h("p", { class: "eyebrow", text: eyebrow }),
    finishScore(view),
    multiplierEquationText(view)
      ? h("div", { class: "finish__equation", id: "finish-equation" },
        h("span", { class: `pill pill--level pill--${view.difficulty}` },
          `${i18n.levelUpper(view.difficulty)} `,
          h("span", { class: "pill__stars", "aria-hidden": "true", text: starsText(view.difficultyStars) }),
          ` · ${upToText(view.multiplier)}`),
        h("p", { class: "finish__math", id: "finish-math", text: multiplierEquationText(view) }),
        noteKey ? h("p", { class: "finish__rule-note", id: "second-shield-note", text: t(noteKey) }) : null)
      : null,
    Number.isInteger(officialScore)
      ? h("p", { class: "finish__synced", id: "official-score", text: t("finish.officialScore", { score: officialScore }) })
      : null,
    h("div", { class: "finish__meta" },
      shield,
      h("span", { class: "pill", text: `⏱ ${formatDuration(view.elapsedMs)}` }),
      h("span", { class: "pill", text: t("finish.correct", { count: view.correctCount }) }),
      blindText ? h("span", { class: "pill pill--blind", id: "finish-blind", text: blindText }) : null),
    h("p", { class: "finish__breakdown", text: scoreBreakdownText(view) }),
    modes ? renderOtherModes({ current: view.difficulty, practice: variant === "practice" || variant === "sandbox", ...modes })
      : null,
    h("ol", { class: "reveal", "aria-label": t("finish.correctOrder") },
      view.actualOrder.map((card) => {
        const label = cardLabel(view.categoryId, card);
        return h("li", { class: `reveal__item reveal__item--${revealTone(card)}` },
          h("span", { class: "reveal__rank", text: `#${card.actualRank}` }),
          h("div", { class: "reveal__text" },
            h("span", { class: "reveal__label", text: label }),
            h("span", { class: "reveal__change", text: `${card.slotEmoji} ${rankChangeText(card)}` })),
          h("span", { class: "reveal__value", text: i18n.display(card.display) }),
          sourceLink(card, label));
      })),
    shareActions({ onShareResult, onShareCard }),
    view.sourceNote ? h("p", { class: "finish__note", text: t("finish.source", { note: view.sourceNote }) }) : null,
    note ? h("p", { class: "finish__note", text: note }) : null,
    countdownLine());
}

/** Share Result (primary) + Share Card (left out without onShareCard: Share Result then takes the whole row). */
function shareActions({ onShareResult, onShareCard }) {
  return h("div", { class: `finish__actions${onShareCard ? "" : " finish__actions--single"}` },
    h("button", { class: "btn btn--primary", type: "button", id: "share-result-btn",
                  "aria-label": t("finish.shareResultAria"), onclick: onShareResult },
      h("span", { class: "btn__icon", "aria-hidden": "true", html: ICONS.share }),
      h("span", { class: "btn__label", id: "share-result-label", text: t("finish.shareResult") })),
    onShareCard ? h("button", { class: "btn", type: "button", id: "share-card-btn", "aria-label": t("finish.shareCardAria"),
                                onclick: onShareCard },
      h("span", { class: "btn__icon", "aria-hidden": "true", html: ICONS.image }),
      h("span", { class: "btn__label", text: t("finish.shareCard") })) : null,
    h("p", { class: "visually-hidden", id: "share-status", role: "status", "aria-live": "polite" }));
}

const countdownLine = () => h("p", { class: "countdown", id: "countdown" },
  t("finish.nextPuzzle"), h("span", { class: "countdown__time", id: "countdown-time", text: "--:--:--" }));

/**
 * v2.8.0 — a level finished on another device (view: buildRecordView()): the same score, multiplier line, shields,
 * time and level buttons, with a note instead of the card list. Share Card is offered only when the 6 tiles are known.
 */
function renderRecord({ view, onShareResult, onShareCard, modes = null }) {
  const noteKey = secondShieldNoteKey(view);
  return h("section", { class: "finish finish--record", id: "record-summary", "aria-labelledby": "finish-score" },
    view.won && view.errors === 0
      ? h("div", { class: "finish__logo" }, createLogoBadge({ size: 56, label: t("finish.perfectLogo") }))
      : null,
    h("p", { class: "eyebrow", text: t("finish.eyebrow.daily") }),
    finishScore(view),
    h("div", { class: "finish__equation", id: "finish-equation" },
      h("span", { class: `pill pill--level pill--${view.difficulty}` },
        `${i18n.levelUpper(view.difficulty)} `,
        h("span", { class: "pill__stars", "aria-hidden": "true", text: starsText(view.difficultyStars) }),
        ` · ${upToText(view.multiplier)}`),
      h("p", { class: "finish__math", id: "finish-math", text: multiplierEquationText(view) }),
      noteKey ? h("p", { class: "finish__rule-note", id: "second-shield-note", text: t(noteKey) }) : null),
    h("div", { class: "finish__meta" },
      h("span", { class: `pill ${view.errors === 0 ? "pill--shield" : "pill--broken"}`, id: "finish-shield",
                  text: shieldResultText(view) }),
      Number.isFinite(view.elapsedMs) ? h("span", { class: "pill", text: `⏱ ${formatDuration(view.elapsedMs)}` }) : null,
      Number.isInteger(view.correctCount)
        ? h("span", { class: "pill", text: t("finish.correct", { count: view.correctCount }) }) : null),
    h("p", { class: "finish__synced", id: "record-note", text: t("finish.synced") }),
    modes ? renderOtherModes({ current: view.difficulty, ...modes }) : null,
    shareActions({ onShareResult, onShareCard: view.slots ? onShareCard : null }),
    countdownLine());
}

/** Inline feedback on Share Result, per outcome of shareResultText(); "cancelled" and "failed" show none. */
export const SHARE_FEEDBACK_KEYS = Object.freeze({ shared: "finish.shared", copied: "finish.copied" });
export const SHARE_FEEDBACK_MS = 2000;

/**
 * Show "Copied!" / "Shared!" on the Share Result button for a moment, and announce it through the polite
 * status line (the button keeps its aria-label). Returns false when the outcome has no feedback.
 * @param {{label: HTMLElement|null, button?: HTMLElement|null, status?: HTMLElement|null}} parts
 */
export function showShareFeedback({ label, button = null, status = null }, outcome,
                                  { ms = SHARE_FEEDBACK_MS, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const key = SHARE_FEEDBACK_KEYS[outcome];
  if (!key || !label) return false;
  const text = t(key);
  clearTimer(label.shareFeedbackTimer);
  label.textContent = text;
  button?.classList.toggle("btn--done", true);
  if (status) status.textContent = text;
  label.shareFeedbackTimer = setTimer(() => {
    label.textContent = t("finish.shareResult");
    button?.classList.toggle("btn--done", false);
    if (status) status.textContent = "";
  }, ms);
  label.shareFeedbackTimer?.unref?.();                          // never keeps a test process alive
  return true;
}

export function renderLoading() {
  return h("div", { class: "skeleton", role: "status", "aria-label": t("loading.aria") },
    h("div", { class: "skeleton__logo" }, createLogoBadge({ size: 56, breathe: true, label: null })),
    h("div", { class: "skeleton__bar" }),
    ...Array.from({ length: 6 }, () => h("div", { class: "skeleton__card" })),
    h("div", { class: "skeleton__bar" }));
}

export function renderError({ onRetry, detail }) {
  return h("div", { class: "error-box", role: "alert" },
    h("h2", { text: t("error.title") }),
    h("p", { text: t("error.text") }),
    detail ? h("p", { class: "error-box__detail", text: detail }) : null,
    h("button", { class: "btn btn--primary", type: "button", id: "retry-btn", onclick: onRetry, text: t("error.retry") }));
}
