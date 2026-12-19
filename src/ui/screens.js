// SixUp — briefing, finish summary, loading skeleton and error screens.

import { DIFFICULTY_LABELS, DIFFICULTY_LEVELS, formatDuration, formatMultiplier, MAX_SCORE } from "../engine/index.js";
import { h, ICONS } from "./dom.js";
import {
  difficultyBadgeText, multiplierEquationText, rankChangeText, scoreBreakdownText, splitSortLabel, starsText,
} from "./labels.js";
import { createLogoBadge } from "./logoBadge.js";
import { sourceRefToUrl } from "./sourceLinks.js";

/** "daily" | "practice" | "sandbox" for a game mode and the sandbox flag. */
export function screenVariant(mode, sandbox = false) {
  if (sandbox) return "sandbox";
  return mode === "archive" ? "practice" : "daily";
}

const BRIEFING_EYEBROW = {
  daily: () => "TODAY'S PUZZLE",
  practice: (day) => `PRACTICE · DAY #${day}`,
  sandbox: (day) => `SANDBOX · DAY #${day}`,
};
const BRIEFING_NOTE = {
  practice: "Practice never counts for stats, streaks or ranks.",
  sandbox: "Sandbox game: nothing is saved.",
};

/**
 * Easy / Medium / Hard picker (native radio buttons: arrow keys and screen readers work without extra code).
 * Spoiler-free: each option shows only its level, 1–5 stars and the day's multiplier — never a card.
 * @param {{preview: Record<string, {multiplier: number, difficultyStars: number}>, selected: string,
 *          onSelect: (level: string) => void}} options
 */
export function renderDifficultyPicker({ preview, selected, onSelect }) {
  const options = DIFFICULTY_LEVELS.map((level) => {
    const entry = preview[level];
    const input = h("input", {
      class: "difficulty__input", type: "radio", name: "difficulty", value: level, id: `difficulty-${level}`,
    });
    input.checked = level === selected;
    const stars = entry.difficultyStars;
    return h("label", { class: `difficulty__option${level === selected ? " is-selected" : ""}`, for: `difficulty-${level}`,
                        "data-level": level },
      input,
      h("span", { class: "difficulty__name", text: DIFFICULTY_LABELS[level] }),
      h("span", { class: "difficulty__stars", "aria-hidden": "true", text: starsText(stars) }),
      h("span", { class: "visually-hidden", text: `, ${stars} of 5 stars, score multiplier ` }),
      h("span", { class: "difficulty__mult", text: formatMultiplier(entry.multiplier) }));
  });
  const fieldset = h("fieldset", { class: "difficulty", id: "difficulty-picker" },
    h("legend", { class: "difficulty__legend", text: "DIFFICULTY · SCORE MULTIPLIER" }),
    h("div", { class: "difficulty__options" }, options));
  fieldset.addEventListener("change", (event) => {
    const level = event.target?.value;
    if (!DIFFICULTY_LEVELS.includes(level)) return;
    for (const option of options) option.classList.toggle("is-selected", option.dataset.level === level);
    onSelect?.(level);
  });
  return fieldset;
}

/**
 * Start screen, shown until the player presses Play.
 * difficulty: { preview, selected, onSelect } for the picker (omitted → no picker).
 */
export function renderBriefing({ puzzle, mode, dayNumber, onPlay, variant = screenVariant(mode), difficulty = null }) {
  const { top, bottom } = splitSortLabel(puzzle.sortLabel, puzzle.direction);
  const eyebrow = (BRIEFING_EYEBROW[variant] ?? BRIEFING_EYEBROW.daily)(dayNumber);
  return h("section", { class: "briefing", "aria-labelledby": "briefing-title" },
    h("div", { class: "briefing__head" },
      createLogoBadge({ size: 72, animated: true, label: "SixUp logo" }),
      h("p", { class: "eyebrow", text: eyebrow }),
      h("h1", { class: "briefing__title", id: "briefing-title", text: puzzle.title }),
      h("div", { class: "direction-badge", "aria-label": `Order from ${top} at the top to ${bottom} at the bottom` },
        h("span", { text: `▲ ${top}` }), h("span", { "aria-hidden": "true", text: "→" }), h("span", { text: `▼ ${bottom}` })),
      puzzle.prompt ? h("p", { class: "briefing__prompt", text: puzzle.prompt }) : null),
    h("div", { class: "rules" },
      h("h2", { class: "rules__title", text: "QUICK RULES" }),
      h("ul", { class: "rules__list" },
        h("li", { text: "Drag a card, or tap two cards to swap them." }),
        h("li", { text: "Lock cards one at a time. Locked cards stay put." }),
        h("li", { text: "1 Warning Shield: your first wrong lock bounces back with a hint (1 spot or 2+ spots away)." }),
        h("li", { text: "Locking the 5th card locks the 6th and ends the game." }),
        h("li", { text: "Speed bonus: full for the first 10 seconds, then it fades." }),
        h("li", { class: "hof-note", text: "Top 3 monthly players are featured in the Hall of Fame." }))),
    difficulty ? renderDifficultyPicker(difficulty) : null,
    BRIEFING_NOTE[variant] ? h("p", { class: "briefing__hint", text: BRIEFING_NOTE[variant] }) : null,
    h("button", { class: "btn btn--primary btn--block", type: "button", id: "play-btn", onclick: onPlay, text: "Play Puzzle" }),
    h("p", { class: "briefing__hint", text: difficulty
      ? "Timer starts and your level locks when you press Play"
      : "Timer starts when you press Play" }));
}

function revealTone(card) {
  const off = Math.abs(card.delta);
  return off === 0 ? "correct" : off === 1 ? "near" : "far";
}

function sourceLink(card) {
  const href = sourceRefToUrl(card.sourceRef);
  if (!href) return h("span", { class: "reveal__src-none", "aria-hidden": "true" });
  return h("a", {
    class: "reveal__src", href, target: "_blank", rel: "noopener noreferrer",
    "aria-label": `Verify source for ${card.label}`, title: "Verify source", text: "↗",
  });
}

/** True for a flawless finish (all six in place, or the maximum score). */
export function isPerfectFinish(view) {
  return view.correctCount === 6 || view.score.total === MAX_SCORE;
}

/** Big score of the finish screen: the final score (with a level) or the 0..1000 score (classic). */
function finishScore(view) {
  const badge = difficultyBadgeText(view);
  if (!badge) {
    return h("h1", { class: "finish__score", id: "finish-score", "aria-label": `${view.score.total} out of 1000` },
      String(view.score.total), h("small", { text: " / 1000" }));
  }
  return h("h1", { class: "finish__score", id: "finish-score",
                   "aria-label": `${view.finalScore} points: ${view.score.total} out of 1000 times ${formatMultiplier(view.multiplier).slice(1)}` },
    String(view.finalScore), h("small", { text: " pts" }));
}

/**
 * Finish summary: score, shield, breakdown, the 6 cards in their true order with source links,
 * Share Card + Copy Text, the category source note and the countdown to the next puzzle.
 */
export function renderFinish({ view, onShare, onCopy, variant = screenVariant(view.mode) }) {
  const eyebrow = variant === "sandbox" ? "SANDBOX RESULT" : variant === "practice" ? "PRACTICE RESULT" : "TODAY'S RESULT";
  const note = variant === "sandbox" ? "Sandbox game: not saved and never counted."
    : variant === "practice" ? "Practice game: not counted for stats, streaks or leaderboards." : null;
  const shield = view.shieldIntact
    ? h("span", { class: "pill pill--shield", text: "🛡️ Perfect Shield" })
    : h("span", { class: "pill pill--broken", text: `💥 Shield (G₀: ${view.preShieldCorrectCount})` });
  return h("section", { class: "finish", "aria-labelledby": "finish-score" },
    isPerfectFinish(view)
      ? h("div", { class: "finish__logo" }, createLogoBadge({ size: 56, celebrate: true, label: "Perfect game" }))
      : null,
    h("p", { class: "eyebrow", text: eyebrow }),
    finishScore(view),
    multiplierEquationText(view)
      ? h("p", { class: "finish__equation", id: "finish-equation" },
        h("span", { class: `pill pill--level pill--${view.difficulty}`, text: difficultyBadgeText(view) }),
        h("span", { class: "finish__math", text: `${multiplierEquationText(view)}` }))
      : null,
    h("div", { class: "finish__meta" },
      shield,
      h("span", { class: "pill", text: `⏱ ${formatDuration(view.elapsedMs)}` }),
      h("span", { class: "pill", text: `${view.correctCount}/6 correct` })),
    h("p", { class: "finish__breakdown", text: scoreBreakdownText(view) }),
    h("ol", { class: "reveal", "aria-label": "The correct order" },
      view.actualOrder.map((card) => h("li", { class: `reveal__item reveal__item--${revealTone(card)}` },
        h("span", { class: "reveal__rank", text: `#${card.actualRank}` }),
        h("div", { class: "reveal__text" },
          h("span", { class: "reveal__label", text: card.label }),
          h("span", { class: "reveal__change", text: `${card.slotEmoji} ${rankChangeText(card)}` })),
        h("span", { class: "reveal__value", text: card.display }),
        sourceLink(card)))),
    h("div", { class: "finish__actions" },
      h("button", { class: "btn btn--primary", type: "button", id: "share-btn", onclick: onShare }, "Share Card"),
      h("button", { class: "btn", type: "button", id: "copy-btn", onclick: onCopy },
        h("span", { class: "btn__icon", "aria-hidden": "true", html: ICONS.copy }), "Copy Text")),
    view.sourceNote ? h("p", { class: "finish__note", text: `Source: ${view.sourceNote}` }) : null,
    note ? h("p", { class: "finish__note", text: note }) : null,
    h("p", { class: "countdown", id: "countdown" },
      "Next puzzle in ", h("span", { class: "countdown__time", id: "countdown-time", text: "--:--:--" })));
}

export function renderLoading() {
  return h("div", { class: "skeleton", role: "status", "aria-label": "Loading today's puzzle" },
    h("div", { class: "skeleton__logo" }, createLogoBadge({ size: 56, breathe: true, label: null })),
    h("div", { class: "skeleton__bar" }),
    ...Array.from({ length: 6 }, () => h("div", { class: "skeleton__card" })),
    h("div", { class: "skeleton__bar" }));
}

export function renderError({ onRetry, detail }) {
  return h("div", { class: "error-box", role: "alert" },
    h("h2", { text: "Couldn't load the puzzle" }),
    h("p", { text: "Check your connection and try again." }),
    detail ? h("p", { class: "error-box__detail", text: detail }) : null,
    h("button", { class: "btn btn--primary", type: "button", id: "retry-btn", onclick: onRetry, text: "Retry" }));
}
