// SixUp — the official result of a day (pure: no DOM, no storage, no network).
//
// Phase 4B-3e: a player may finish Easy, Medium and Hard once each per UTC day. The day's official result is
// the finished game with the highest final score; the stats, the archive and the future leaderboard use it.
// Ties keep the game finished first (then the easier level), so a later equal score never replaces it.

const LEVEL_ORDER = Object.freeze(["easy", "medium", "hard"]);

const rank = (level) => {
  const index = LEVEL_ORDER.indexOf(level);
  return index === -1 ? -1 : index;                 // a classic game (no level) sorts before Easy
};

const finishedAt = (game) => (Number.isFinite(game?.finishedAtMs) ? game.finishedAtMs : Infinity);

/**
 * True when game a is a better official result than game b: higher finalScore; on a tie the one finished
 * first; then the easier level.
 */
export function isBetterGame(a, b) {
  if (!b) return true;
  if (a.finalScore !== b.finalScore) return a.finalScore > b.finalScore;
  if (finishedAt(a) !== finishedAt(b)) return finishedAt(a) < finishedAt(b);
  return rank(a.difficulty) < rank(b.difficulty);
}

/**
 * The day's best game among finished games with an integer finalScore, or null.
 * @template {{finalScore: number|null, finishedAtMs?: number|null, difficulty?: string|null}} T
 * @param {readonly (T|null|undefined)[]} games
 * @returns {T|null}
 */
export function pickDayBest(games) {
  let best = null;
  for (const game of Array.isArray(games) ? games : []) {
    if (!game || !Number.isInteger(game.finalScore)) continue;
    if (isBetterGame(game, best)) best = game;
  }
  return best;
}
