// SixUp — v2.8.0 cross-device progress: the signed-in account's own daily results come back from Supabase to this
// device (Archive, Stats / streaks, today's finished levels), so a new device or a fresh install continues where the
// player left off.
//
// * Source: the player's own daily_runs rows (RLS policy daily_runs_select_own; the filter below asks for them only),
//   from the launch day on. The columns are the server-checked result; record_json adds the details (time, tools, …).
// * Every row is rebuilt as a history entry and validated / rescored by the store like any local one. A broken row, a
//   row outside the calendar or one whose record names another day or level is skipped, never fatal.
// * The results are stored apart from the device's own history (store.setCloudRuns), under the account's id: they are
//   visible only while that account's session is on this device, and forgotten on sign-out or an account switch. The
//   saves of this device (card order, tile strip) are never touched.
// * Shared device: when another account (Google / email, not a guest) signs in, the results the previous account
//   played here are set aside with their saves and waiting uploads, and come back when that account returns.

import {
  BONUS_THRESHOLD, DIFFICULTY_LEVELS, EPOCH_UTC, getDayNumber, getUtcDateString, SCORING_VERSION, SHIELDS_MAX,
} from "../engine/index.js";
import { ARCHIVE_WINDOW_DAYS } from "../data/loader.js";

/** The Google / email accounts that used this device (whose results may be set aside for another account). */
export const MEMBERS_KEY = "cloud:members";
export const MAX_MEMBERS = 20;
/** Rows per request, and the most requests of one round (3 levels a day: more than 18 years). */
export const PAGE_SIZE = 500;
export const MAX_PAGES = 40;
const COLUMNS = "puzzle_date,mode,scoring_version,base_score,errors,max_multiplier,tool_tax_pct,created_at,record_json";

/** true when a daily_runs row's date is its record's day under the current calendar epoch. */
export function isOnCalendar(row) {
  const day = row?.record_json?.dayNumber;
  return Number.isSafeInteger(day) && day >= 1 && typeof row.puzzle_date === "string"
    && row.puzzle_date === getUtcDateString(day);
}

/**
 * The history entry of a daily_runs row (not validated yet: the store does that), or null when the row cannot be
 * one. The columns win over the record; a detail the record does not have stays unknown.
 */
export function entryFromRun(row) {
  const record = row?.record_json;
  if (!record || typeof record !== "object" || Array.isArray(record) || !isOnCalendar(row)) return null;
  const level = row.mode ?? record.difficulty;
  if (!DIFFICULTY_LEVELS.includes(level) || (record.difficulty ?? level) !== level) return null;
  if ((row.scoring_version ?? record.scoringVersion) !== SCORING_VERSION) return null;
  const errors = row.errors ?? record.errors;
  const multiplier = Number(row.max_multiplier ?? record.multiplier ?? record.maxMultiplier);
  const createdAtMs = Date.parse(row.created_at ?? "");
  return {
    ...record,
    mode: "daily", difficulty: level, scoringVersion: SCORING_VERSION, score: row.base_score ?? record.score,
    errors, multiplier, maxMultiplier: multiplier, toolTaxPct: row.tool_tax_pct ?? record.toolTaxPct,
    bonusThreshold: record.bonusThreshold ?? BONUS_THRESHOLD, shieldIntact: errors === 0,
    correctCount: record.correctCount ?? (errors <= SHIELDS_MAX[level] ? 6 : null),
    finishedAtMs: Number.isFinite(record.finishedAtMs) ? record.finishedAtMs
      : Number.isFinite(createdAtMs) ? createdAtMs : null,
  };
}

/** Every own daily_runs row of the account since the launch, newest day first. Throws a CloudError. */
export async function fetchOwnRuns(client, userId, { pageSize = PAGE_SIZE } = {}) {
  const rows = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const batch = await client.select("daily_runs", `select=${COLUMNS}&user_id=eq.${encodeURIComponent(userId)}`
      + `&puzzle_date=gte.${EPOCH_UTC}&order=puzzle_date.desc,mode.asc&limit=${pageSize}&offset=${page * pageSize}`);
    if (!Array.isArray(batch)) return page === 0 ? null : rows;
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return rows;
}

/**
 * @param {{store: object, storage: {get: Function, set: Function, remove: Function},
 *          readOwners: () => object, writeOwners: (owners: object) => void,
 *          readQueue: () => object[], writeQueue: (queue: object[]) => void, now?: () => number,
 *          log?: Function}} deps
 *   owners: "5:hard" → the player who uploaded this device's result; queue: the waiting upload jobs (sync.js).
 */
export function createHydration({ store, storage, readOwners, writeOwners, readQueue, writeQueue,
                                  now = () => Date.now(), log = () => {} }) {
  const readMembers = () => {
    const list = storage.get(MEMBERS_KEY);
    return Array.isArray(list) ? list.filter((id) => typeof id === "string") : [];
  };

  /** Move the results and waiting uploads of the other accounts out of the way of this one. */
  function setOthersAside(userId, members) {
    const owners = readOwners();
    let queue = readQueue();
    let moved = false;
    for (const other of members) {
      if (other === userId) continue;
      const keys = Object.keys(owners).filter((key) => owners[key] === other);
      const jobs = queue.filter((job) => job.uid === other);
      if (!store.stashResults(other, keys, jobs)) continue;
      for (const key of keys) delete owners[key];
      queue = queue.filter((job) => job.uid !== other);
      moved = true;
    }
    if (!moved) return false;
    writeOwners(owners);
    writeQueue(queue);
    return true;
  }

  /** Forget who uploaded a result this device does not hold itself (it only came from another account's cloud). */
  function pruneOwners(userId) {
    const owners = readOwners();
    const gone = Object.keys(owners).filter((key) => {
      const [day, level] = key.split(":");
      return owners[key] !== userId && !store.getDeviceEntry(Number(day), level);
    });
    if (!gone.length) return;
    for (const key of gone) delete owners[key];
    writeOwners(owners);
  }

  function bringBack(userId) {
    const { keys, jobs } = store.restoreStash(userId);
    if (keys.length) {
      const owners = readOwners();
      for (const key of keys) owners[key] = userId;
      writeOwners(owners);
    }
    if (jobs.length) {
      const queue = readQueue();
      const known = new Set(queue.map((job) => job.id));
      writeQueue([...queue, ...jobs.filter((job) => !known.has(job.id))]);
    }
    return keys.length > 0;
  }

  let oldCopies = null;                                      // { userId, keys }: see findOldCopies()

  /**
   * Before v2.8.0 the cloud results were copied into the device history. On the first start of this version with a
   * signed-in account, a result it owns inside the save window but without any finished save here is such a copy (it
   * was never played on this device): merge() moves it to the account's results once the server confirms it.
   */
  function findOldCopies(userId) {
    if (store.hasCloudRuns(userId)) return null;
    const oldest = getDayNumber(new Date(now())) - ARCHIVE_WINDOW_DAYS;
    const owners = readOwners();
    const keys = store.getDeviceHistory()
      .filter((e) => owners[`${e.dayNumber}:${e.difficulty}`] === userId && e.dayNumber >= oldest
        && !store.hasFinishedSave(e.dayNumber, e.difficulty))
      .map((e) => `${e.dayNumber}:${e.difficulty}`);
    return keys.length ? { userId, keys: new Set(keys) } : null;
  }

  return {
    /** Once at start-up, with the saved session's user: adopt() plus the clean-up of pre-v2.8.0 copies. */
    start(user) {
      const changed = this.adopt(user);
      if (user?.anonymous === false) oldCopies = findOldCopies(user.id);
      return changed;
    },

    /**
     * The session's user is now this one (null: signed out). Forgets the cloud results of anybody else and, for a
     * Google / email account, swaps the results other accounts played here for its own. A guest or a signed-out
     * player keeps seeing what was played on this device. Returns true when the visible results changed.
     */
    adopt(user) {
      const userId = typeof user?.id === "string" ? user.id : null;
      let changed = store.clearCloudRuns({ except: userId });
      pruneOwners(userId);
      if (userId && user.anonymous === false) {
        const members = readMembers();
        const next = [...members.filter((id) => id !== userId), userId].slice(-MAX_MEMBERS);
        if (JSON.stringify(next) !== JSON.stringify(members)) storage.set(MEMBERS_KEY, next);
        const aside = setOthersAside(userId, members);
        const back = bringBack(userId);
        if (aside || back) log("info", "cloud-account-results", { setAside: aside, broughtBack: back });
        changed = aside || back || changed;
      }
      return changed;
    },

    /** Merge the account's rows (fetchOwnRuns) into what this device shows. Returns { changed, results }. */
    merge(userId, rows) {
      const entries = rows.map(entryFromRun).filter(Boolean);
      const owners = readOwners();
      if (oldCopies?.userId === userId) {
        for (const { dayNumber, difficulty } of entries) {
          if (oldCopies.keys.has(`${dayNumber}:${difficulty}`) && !store.hasFinishedSave(dayNumber, difficulty)) {
            store.dropDeviceEntry(dayNumber, difficulty);
          }
        }
      }
      oldCopies = null;
      const before = store.getHistory().length;
      const changed = store.setCloudRuns(userId, entries);
      // the account uploaded these: this device never sends them again
      let ownersChanged = false;
      for (const { dayNumber, difficulty } of entries) {
        const key = `${dayNumber}:${difficulty}`;
        if (owners[key] || !store.getHistoryEntry(dayNumber, difficulty)) continue;
        owners[key] = userId;
        ownersChanged = true;
      }
      if (ownersChanged) writeOwners(owners);
      return { changed, results: Math.max(0, store.getHistory().length - before) };
    },
  };
}
