// SixUp — shield-break warning badge (pure helper, no DOM).
//
// When a lock breaks the shield, the card bounces back and keeps a badge ("1 spot away" / "2+ spots away").
// The badge stays until the warned card moves, and is cleared at once when:
//   1. the warned card itself is moved (drag-and-drop or tap-to-swap),
//   2. another card is dragged and the warned card is shifted to a different slot as a result,
//   3. the warned card is locked again without being moved, or the game finishes.
// If two unrelated cards swap and the warned card stays in its slot, the badge stays.

import { t } from "../i18n/index.js";

/** @typedef {{cardId: string, slotIndex: number, severity: "yellow"|"red", distance: number}} WarningBadge */

/**
 * Badge from a lockSlot() event, or null for any other event.
 * @param {{type: string, slotIndex?: number, cardId?: string, severity?: string, distance?: number}} event
 * @returns {WarningBadge|null}
 */
export function warningFromLockEvent(event) {
  if (event?.type !== "shield-broken") return null;
  return { cardId: event.cardId, slotIndex: event.slotIndex, severity: event.severity, distance: event.distance };
}

/**
 * After a move (reorderUnlocked or swapSlots): keep the badge only if the warned card is still in its slot.
 * @param {WarningBadge|null} badge
 * @param {{status: string, slots: {cardId: string}[]}} nextState
 */
export function clearWarningOnMove(badge, nextState) {
  if (!badge) return null;
  if (nextState.status !== "playing") return null;
  return nextState.slots[badge.slotIndex]?.cardId === badge.cardId ? badge : null;
}

/**
 * After a lockSlot(): a new shield break creates a badge; locking the warned card's slot or finishing the
 * game clears it; locking another card keeps it.
 * @param {WarningBadge|null} badge
 * @param {{type: string, slotIndex?: number}} event lockSlot(...).event
 * @param {{status: string, slots: {cardId: string}[]}} nextState lockSlot(...).state
 */
export function updateWarningOnLock(badge, event, nextState) {
  if (event?.type === "shield-broken") return warningFromLockEvent(event);
  if (!badge) return null;
  if (nextState.status !== "playing") return null;
  if (event?.type === "noop") return badge;
  if (event?.slotIndex === badge.slotIndex) return null;
  return clearWarningOnMove(badge, nextState);
}

/** Text shown on the badge ("1 spot away" / "2+ spots away", in the active language). */
export function warningText(badge) {
  if (!badge) return "";
  return t(badge.severity === "yellow" ? "warning.near" : "warning.far");
}
