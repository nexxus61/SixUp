// SixUp — "Next puzzle in HH:MM:SS" (time left until the next UTC midnight).
// The calculation is pure and DOM-free; mountCountdown() only drives a text node.

export const DAY_MS = 86_400_000;

/** Milliseconds until the next UTC midnight, in (0, DAY_MS]. Exactly at midnight a full day remains. */
export function msUntilNextUtcMidnight(nowMs) {
  if (!Number.isFinite(nowMs)) throw new TypeError("nowMs must be a finite number");
  return (Math.floor(nowMs / DAY_MS) + 1) * DAY_MS - nowMs;
}

/** "HH:MM:SS" with seconds rounded up, so the display never shows 00:00:00 before the new puzzle. */
export function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

/** { ms, text } for a moment in time. */
export function getNextPuzzleCountdown(nowMs) {
  const ms = msUntilNextUtcMidnight(nowMs);
  return { ms, text: formatCountdown(ms) };
}

/**
 * Keep a node showing the countdown, updating on every second boundary. Calls onRollover once when a UTC
 * midnight passes. Returns stop().
 */
export function mountCountdown(node, { now = () => Date.now(), onRollover } = {}) {
  let timer = 0;
  let stopped = false;
  const startDay = Math.floor(now() / DAY_MS);
  const tick = () => {
    if (stopped) return;
    const t = now();
    node.textContent = getNextPuzzleCountdown(t).text;
    if (Math.floor(t / DAY_MS) !== startDay) {
      stopped = true;
      onRollover?.();
      return;
    }
    timer = setTimeout(tick, 1000 - (t % 1000) + 5);
  };
  tick();
  return () => { stopped = true; clearTimeout(timer); };
}
