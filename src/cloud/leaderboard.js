// SixUp — Phase 4C-1 leaderboard helpers (pure: no DOM, no network).
// The three boards are computed by the database (supabase/migrations/001_phase_4c.sql, 004_launch_epoch.sql and
// 005_leaderboard_admin_badge.sql); this module only names the RPC of a tab, its date window and cleans the rows
// it returns. A row's is_admin flag is computed by the server alone (sixup_private.admins); the client never
// derives it from a name or any other field.
//   Daily   — the day's official score: the best final score of the player's levels that day;
//   Weekly  — the sum of the player's best 5 day scores in the last 7 days (today included);
//   Monthly — the sum of the player's best 20 day scores in the last 30 days (today included).

import { getUtcDateString } from "../engine/index.js";

export const LEADERBOARD_KINDS = Object.freeze(["daily", "weekly", "monthly"]);
export const LEADERBOARD_LIMIT = 50;
export const LEADERBOARD_WINDOWS = Object.freeze({
  daily: Object.freeze({ days: 1, bestDays: 1, rpc: "get_leaderboard_daily", dateArg: "p_date" }),
  weekly: Object.freeze({ days: 7, bestDays: 5, rpc: "get_leaderboard_weekly", dateArg: "p_end_date" }),
  monthly: Object.freeze({ days: 30, bestDays: 20, rpc: "get_leaderboard_monthly", dateArg: "p_end_date" }),
});
export const MAX_NAME_LENGTH = 20;

function assertKind(kind) {
  if (!LEADERBOARD_KINDS.includes(kind)) throw new RangeError(`unknown leaderboard ${kind}`);
}

/** The RPC call of one board ending on a puzzle day: { name, args }. */
export function leaderboardRequest(kind, dayNumber, limit = LEADERBOARD_LIMIT) {
  assertKind(kind);
  const window = LEADERBOARD_WINDOWS[kind];
  return { name: window.rpc, args: { [window.dateArg]: getUtcDateString(dayNumber), p_limit: limit } };
}

/** The puzzle days a board covers (never before Day #1): { fromDay, toDay, days, bestDays }. */
export function leaderboardWindow(kind, dayNumber) {
  assertKind(kind);
  const { days, bestDays } = LEADERBOARD_WINDOWS[kind];
  return { fromDay: Math.max(1, dayNumber - days + 1), toDay: dayNumber, days, bestDays };
}

/**
 * Clean RPC rows: { rank, name, score, isMe, isAdmin } sorted by rank (the server's order inside a rank is kept);
 * rows that are not well-formed are dropped, names are cut to 20 characters (no trailing space) and only the first
 * is_me row is kept.
 * isAdmin is true only for a server row whose is_admin is the boolean true (an older server without the column,
 * "true" as text or any other value → false); a display name never makes a badge.
 */
export function normalizeLeaderboard(rows) {
  if (!Array.isArray(rows)) return [];
  let me = false;
  const out = [];
  for (const [index, row] of rows.entries()) {
    const rank = Number(row?.rank);
    const score = Number(row?.score);
    if (!Number.isInteger(rank) || rank < 1 || !Number.isInteger(score) || score < 0) continue;
    const name = typeof row.display_name === "string" && row.display_name.trim()
      ? [...row.display_name.trim()].slice(0, MAX_NAME_LENGTH).join("").trimEnd() : "Player";
    const isMe = row.is_me === true && !me;
    if (isMe) me = true;
    out.push({ rank, name, score, isMe, isAdmin: row.is_admin === true, index });
  }
  return out.sort((a, b) => a.rank - b.rank || a.index - b.index).map(({ index, ...row }) => row);
}

/**
 * The rows to show: the top rows, then — when the player's own row is not among them — a gap and their row.
 * @returns {{top: object[], me: object|null, meOutside: boolean}}
 */
export function splitLeaderboard(rows, limit = LEADERBOARD_LIMIT) {
  const top = rows.slice(0, limit);
  const me = rows.find((row) => row.isMe) ?? null;
  const meOutside = Boolean(me) && !top.includes(me);
  return { top: meOutside ? top.filter((row) => !row.isMe) : top, me, meOutside };
}
