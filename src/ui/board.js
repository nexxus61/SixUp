// SixUp — game board: 6 fixed slot numbers, cards, direction anchors and pointer interactions.
//
// Interactions (Pointer Events, no keyboard shortcuts in this phase):
//  * Drag an unlocked card (anywhere but its lock button). Locked cards stay put; the other unlocked cards
//    slide to show where everything will land. The preview uses the engine's own reorderUnlocked(), so
//    what you see while dragging is exactly what you get on release.
//  * Tap an unlocked card to select it, tap another unlocked card to swap, tap it again to cancel.
//  * The lock button is a separate touch target, so a drag or a tap on the card never locks it.
//  * Phase 4B-5c: in blind mode a strip above the board says so, and a blind-locked card looks neutral (dim
//    frame, closed lock, no right / wrong colour) until the hand ends.

import { reorderUnlocked } from "../engine/index.js";
import { t } from "../i18n/index.js";
import { h, ICONS } from "./dom.js";
import { cardLabel, cardSub, labelSizeClass, localSortLabel, splitSortLabel } from "./labels.js";
import { warningText } from "./warningState.js";

const DRAG_THRESHOLD_PX = 8;

/**
 * @param {{onTap: (slot: number) => void, onReorder: (from: number, to: number) => void,
 *          onLock: (slot: number) => void, onDragStart?: () => void}} handlers
 */
export function createBoard(handlers) {
  const anchorTop = h("div", { class: "anchor anchor--top" });
  const anchorBottom = h("div", { class: "anchor anchor--bottom" });
  const list = h("ol", { class: "board" });
  const blindStrip = h("p", { class: "blind-strip", id: "blind-strip", role: "status", hidden: "hidden" });
  const el = h("section", { class: "board-wrap" }, blindStrip, anchorTop, list, anchorBottom);

  let model = null;          // { state, view, selected, badge, toolBadges?, pick? }
  let drag = null;           // active pointer gesture

  const cardEls = () => [...list.querySelectorAll(".card")];

  // -------------------------------------------------------------------- rendering
  function render(next) {
    model = next;
    const { state, view, selected, badge, toolBadges = null, pick = null } = next;
    // Phase 4B-4: names, sub-lines and anchors in the active language (re-rendered on a language switch; the
    // state, the order and the locks are never touched here)
    list.setAttribute("aria-label", t("board.list"));
    el.setAttribute("aria-label", t("board.region"));
    const { categoryId } = state.puzzle;
    const { top, bottom } = splitSortLabel(localSortLabel(state.puzzle), state.puzzle.direction);
    anchorTop.replaceChildren(h("span", { class: "anchor__arrow", "aria-hidden": "true", text: "▲" }), top);
    anchorBottom.replaceChildren(h("span", { class: "anchor__arrow", "aria-hidden": "true", text: "▼" }), bottom);
    const playing = state.status === "playing";
    const blind = Boolean(view.blindMode) && playing;
    blindStrip.hidden = !blind;
    blindStrip.textContent = blind ? t("board.blindStrip") : "";
    el.classList.toggle("is-blind", blind);

    list.replaceChildren(...view.slots.map((slot, i) => {
      const unlocked = slot.lockState === "unlocked";
      const warned = badge && badge.slotIndex === i && badge.cardId === slot.cardId ? badge : null;
      const classes = ["card", `card--${slot.lockState}`];
      if (selected === i && unlocked) classes.push("is-selected");
      if (warned) classes.push(`warn--${warned.severity}`);
      if (pick) classes.push(pick.first === slot.cardId ? "is-picked" : "is-pickable");
      const chips = toolBadges?.get(slot.cardId) ?? [];
      const stateText = t(unlocked ? "board.unlocked" : slot.lockState === "blind-locked" ? "board.blindLocked" : "board.locked");
      const label = cardLabel(categoryId, slot);
      const sub = cardSub(categoryId, slot.sub);
      const toolsAria = chips.map((chip) => t("tools.badgeAria", { tool: t(`tools.name.${chip.kind}`), result: chip.text }));
      const card = h("div", {
        class: classes.join(" "),
        dataset: { slot: String(i), cardId: slot.cardId },
        role: "group",
        "aria-label": [warned
          ? t("board.cardWarned", { slot: i + 1, label, state: stateText, warning: warningText(warned) })
          : t("board.card", { slot: i + 1, label, state: stateText }), ...toolsAria].join(", "),
      },
      h("span", { class: "card__handle", "aria-hidden": "true", text: "⋮⋮" }),
      h("div", { class: "card__text" },
        h("span", { class: `card__label ${labelSizeClass(label)}`.trim(), text: label }),
        sub ? h("span", { class: "card__sub", text: sub }) : null),
      warned ? h("span", { class: `card__badge badge--${warned.severity}`, text: warningText(warned) }) : null,
      chips.length ? h("span", { class: "card__tools", "aria-hidden": "true" },
        chips.map((chip) => h("span", { class: `tool-chip tool-chip--${chip.kind}`, text: chip.text }))) : null,
      h("button", {
        class: "lock-btn",
        type: "button",
        dataset: { slot: String(i) },
        disabled: !unlocked || !playing,
        "aria-label": unlocked ? t("board.lock", { slot: i + 1, label }) : t("board.isLocked", { slot: i + 1 }),
        html: unlocked ? ICONS.lockOpen : ICONS.lockClosed,
      }));
      return h("li", { class: "slot" }, h("span", { class: "slot__num", "aria-hidden": "true", text: String(i + 1) }), card);
    }));
  }

  /** Horizontal shake on the card in slotIndex (after a shield break). */
  function shake(slotIndex) {
    const card = cardEls()[slotIndex];
    if (!card) return;
    card.classList.remove("shake");
    void card.offsetWidth;                                  // restart the animation
    card.classList.add("shake");
    const done = () => card.classList.remove("shake");
    card.addEventListener("animationend", done, { once: true });
    setTimeout(done, 450);                                  // no animationend when motion is reduced
  }

  // -------------------------------------------------------------------- dragging
  function beginDrag() {
    const cards = cardEls();
    const items = [...list.children];
    drag.active = true;
    drag.tops = items.map((li) => li.getBoundingClientRect().top);
    drag.height = items[drag.from].getBoundingClientRect().height;
    drag.cards = cards;
    drag.open = model.state.slots.map((s, i) => (s.lockState === "unlocked" ? i : -1)).filter((i) => i >= 0);
    cards.forEach((c) => c.classList.remove("is-selected"));
    drag.card.classList.add("is-dragging");
    list.classList.add("is-drag-active");
    document.body.classList.add("is-dragging");
    handlers.onDragStart?.();
  }

  function moveDrag(dy) {
    const { tops, from, height, open } = drag;
    const offset = Math.min(Math.max(dy, tops[0] - tops[from]), tops[tops.length - 1] - tops[from]);
    drag.card.style.transform = `translateY(${offset}px) scale(1.02)`;
    const centre = tops[from] + offset + height / 2;
    let target = from;
    let best = Infinity;
    for (const i of open) {
      const distance = Math.abs(tops[i] + height / 2 - centre);
      if (distance < best) { best = distance; target = i; }
    }
    if (target !== drag.target) {
      drag.target = target;
      const preview = reorderUnlocked(model.state, from, target);
      const newIndex = new Map(preview.slots.map((s, i) => [s.cardId, i]));
      drag.cards.forEach((card, i) => {
        if (i === from) return;
        const j = newIndex.get(model.state.slots[i].cardId);
        card.style.transform = j === i ? "" : `translateY(${tops[j] - tops[i]}px)`;
      });
    }
  }

  function endGesture() {
    if (drag?.card?.hasPointerCapture?.(drag.pointerId)) {
      try { drag.card.releasePointerCapture(drag.pointerId); } catch { /* already released */ }
    }
    list.classList.remove("is-drag-active");
    document.body.classList.remove("is-dragging");
    drag = null;
  }

  list.addEventListener("pointerdown", (e) => {
    if (drag || !model || model.state.status !== "playing") return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest(".lock-btn")) return;              // the lock button is its own target
    const card = e.target.closest(".card");
    if (!card || !list.contains(card)) return;
    const from = Number(card.dataset.slot);
    drag = {
      pointerId: e.pointerId, card, from, target: from, startX: e.clientX, startY: e.clientY, active: false,
      movable: model.state.slots[from].lockState === "unlocked",
    };
    try { card.setPointerCapture(e.pointerId); } catch { /* not supported: events still bubble */ }
  });

  list.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.active) {
      if (!drag.movable || Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      beginDrag();
    }
    e.preventDefault();
    moveDrag(dy);
  });

  list.addEventListener("pointerup", (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { active, from, target } = drag;
    endGesture();
    if (!active) {
      handlers.onTap(from);
    } else if (target !== from) {
      handlers.onReorder(from, target);
    } else {
      render(model);                                         // dropped where it started: reset the visuals
    }
  });

  const cancel = (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const wasActive = drag.active;
    endGesture();
    if (wasActive) render(model);
  };
  list.addEventListener("pointercancel", cancel);
  list.addEventListener("lostpointercapture", (e) => {
    if (drag && e.pointerId === drag.pointerId && drag.active) cancel(e);
  });

  list.addEventListener("click", (e) => {
    const button = e.target.closest(".lock-btn");
    if (!button || button.disabled || !list.contains(button)) return;
    handlers.onLock(Number(button.dataset.slot));
  });

  list.addEventListener("contextmenu", (e) => {
    if (e.target.closest(".card")) e.preventDefault();       // long-press menus would break dragging
  });

  return {
    el, render, shake, isDragging: () => Boolean(drag?.active),
    /** Drop a press or drag in progress without a move (the board leaves the screen under the finger). */
    release() { if (drag) endGesture(); },
  };
}
