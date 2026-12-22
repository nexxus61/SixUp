// SixUp — Phase 4C-1 cloud sync: the bridge between localStore.js (the source of truth on the device) and Supabase.
//
// * A finished real Daily v2 hand becomes two upload jobs — its daily_runs row (the leaderboards) and its
//   telemetry_v2 row (ΔM / C* calibration). Jobs wait in a localStorage queue (sixup:v1:cloud:queue) while the
//   device is offline or signed out and are sent as soon as a connection is back; a job the server rejects is
//   dropped (logged), never retried forever.
// * The one exception (v2.8.1): a device clock ahead of UTC deals a day the server has not reached yet, and the server
//   refuses its date. Such a job is an honest result sent too early: it stays in the queue, does not use up its tries,
//   and waits for its UTC day (from the server's own clock when the answer shows it, else with a growing pause of
//   15 min … 6 h). One refusal holds every job from that day on, so a round never repeats the question.
// * The first time a player id is seen on this device, every local v2 result that no player has uploaded yet is
//   queued for it ("owners" remember who uploaded what, so after a sign-out a new guest never re-uploads them).
// * Results of the account kept in the cloud come back to this device in every round (hydration.js, v2.8.0): Archive,
//   Stats / streaks and today's finished levels follow at once. They are validated and rescored like any local entry,
//   kept apart from the device's own results and tied to the account (gone after a sign-out).
// * A guest account is created only when there is something to upload (zero friction, no empty accounts).
// Only v2 hands (scoringVersion 2) of real Daily games go up: Practice, Sandbox and v1 games never do.
// * Launch epoch (004_launch_epoch.sql): a pulled row counts only when its puzzle_date is its record's day under
//   the current calendar (getUtcDateString(record.dayNumber)); pre-launch test rows (2026-12-15 … 2026-12-20, the
//   old #1–#6) never come back as launch days.
// * Admin accounts (003_admin_role.sql): each round asks rpc is_admin for a signed-in, non-anonymous account
//   (admin.js); isAdmin() is cached per user id and dropped on sign-out or an account switch.
// * Email + Password (src/cloud/auth.js): sign-up, sign-in, the recovery email and the new password. A session from
//   an email sign-in is kept exactly like a Google one (same storage, same auth listeners, then a sync round: guest
//   import, upload, pull, profile, is_admin). A guest of this device is handed over first, as when a guest moves to
//   an existing Google account: its cloud rows are removed and its local results go up to the account (a new
//   account also takes over the guest's nickname). A recovery link signs the player in and leaves a "set a new
//   password" flag (sixup:v1:cloud:recovery, this user only, 1 hour) until the password is saved or dismissed.
// * Links never switch the account by themselves (v2.8.1). Anybody can send a link that carries a session of their own
//   (#access_token=…, ?token_hash=…); followed silently, it would sign the player in to a stranger's account and move
//   the guest's results there. Such a session is only checked, held in memory (pendingLink) and offered to the player:
//   acceptLink() signs in, declineLink() drops it and leaves the session and the results as they are. No question for
//   the account that is signed in already, nor for the reset link this device asked for in the last hour
//   (sixup:v1:cloud:reset). A Google return (?code=…) needs this browser's PKCE verifier, so it is never asked about.

import {
  applyScoringV2, DIFFICULTY_LEVELS, EPOCH_UTC, getUtcDateString, multiplierPct, SCORING_VERSION, SHIELDS_MAX,
  taxedToolsFromPct,
} from "../engine/index.js";
import { createAdminState } from "./admin.js";
import { authErrorCode, normalizeEmail, validateCredentials, validateEmail, validatePassword } from "./auth.js";
import { isEmailLinkError, isIdentityTaken, OAUTH_PROVIDER } from "./config.js";
import { createHydration, fetchOwnRuns, isOnCalendar } from "./hydration.js";
import { leaderboardRequest, normalizeLeaderboard } from "./leaderboard.js";
import { CloudError } from "./supabaseClient.js";

export const QUEUE_KEY = "cloud:queue";
export const OWNERS_KEY = "cloud:owners";
export const PROFILE_KEY = "cloud:profile";
export const RECOVERY_KEY = "cloud:recovery";
/** A recovery link asks for a new password for this long (then the player is simply signed in). */
export const RECOVERY_MAX_AGE_MS = 60 * 60_000;
/** The password reset asked for on this device: { email, atMs }. Supabase's reset links work for an hour. */
export const RESET_KEY = "cloud:reset";
export const RESET_MAX_AGE_MS = 60 * 60_000;
/** The provider name of an email + password identity in Supabase Auth. */
export const EMAIL_PROVIDER = "email";
export const MAX_QUEUE = 300;
export const MAX_SERVER_TRIES = 8;
export const RETRY_BASE_MS = 30_000;
export const RETRY_MAX_MS = 10 * 60_000;
/** A job refused as a future date, when the server's clock is unknown: the first pause and the longest one. */
export const EARLY_RETRY_BASE_MS = 15 * 60_000;
export const EARLY_RETRY_MAX_MS = 6 * 60 * 60_000;
/** The longest retry timer (a setTimeout of more than 24.8 days would fire at once). */
export const TIMER_MAX_MS = 6 * 60 * 60_000;
export const NAME_MIN = 2;
export const NAME_MAX = 20;
const NAME_CHARS = /^[\p{L}\p{N} _.'-]+$/u;

/** "6:hard": one result of one day and level. */
export const resultKey = (dayNumber, mode) => `${dayNumber}:${mode}`;

/** true for a clean history entry that may go to the cloud (a finished v2 Daily hand of a level). */
export function isCloudEntry(entry) {
  return Boolean(entry) && entry.scoringVersion === SCORING_VERSION && DIFFICULTY_LEVELS.includes(entry.difficulty)
    && Number.isInteger(entry.dayNumber) && entry.dayNumber >= 1 && Number.isInteger(entry.baseScore)
    && Number.isInteger(entry.errors) && Number.isInteger(entry.toolTaxPct) && Number.isFinite(entry.maxMultiplier);
}

export { isOnCalendar };

/** The daily_runs row of a clean v2 entry (user_id is added when sent; the server recomputes the final score). */
export function toDailyRunRow(entry) {
  if (!isCloudEntry(entry)) throw new RangeError("not a v2 daily result");
  return {
    puzzle_date: getUtcDateString(entry.dayNumber), mode: entry.difficulty, scoring_version: SCORING_VERSION,
    base_score: entry.baseScore, errors: entry.errors, max_multiplier: entry.maxMultiplier,
    effective_multiplier: entry.effectiveMultiplier, final_score: entry.finalScore, tool_tax_pct: entry.toolTaxPct,
    tools_count: Math.min(2, Array.isArray(entry.toolsUsed) ? entry.toolsUsed.length : 0),
    record_json: entry,
  };
}

/**
 * The telemetry_v2 row of a clean v2 entry (docs/game-rules.md §11, offline telemetry): the shadow v1 score, the
 * snapshot at the 2nd error, the tools and what they showed, and the untaxed v2 final score (C = 0) used by the
 * Medium ΔM calibration and the C* tax monitoring (scripts/export_telemetry.py).
 */
export function toTelemetryRow(entry) {
  if (!isCloudEntry(entry)) throw new RangeError("not a v2 daily result");
  const mode = entry.difficulty;
  const taxFree = applyScoringV2({ baseScore: entry.baseScore, errors: entry.errors, taxedTools: 0 }, mode,
    multiplierPct(entry.maxMultiplier));
  return {
    puzzle_date: getUtcDateString(entry.dayNumber), mode, won: entry.errors <= SHIELDS_MAX[mode],
    errors: entry.errors, shields_broken: Math.min(entry.errors, SHIELDS_MAX[mode]),
    k_before_first_error: entry.kBeforeFirstError ?? null, snapshot_at_error2: entry.snapshotAtError2 ?? null,
    m_v1: entry.mV1 ?? null, shadow_score_v1: entry.shadowScoreV1 ?? null, tax_free_final_v2: taxFree.final,
    tools_used: Array.isArray(entry.toolsUsed) ? entry.toolsUsed : [], approx_shown: entry.approxShown ?? null,
    range_shown: entry.rangeShown ?? null, base_score: entry.baseScore, max_multiplier: entry.maxMultiplier,
    tool_tax_pct: entry.toolTaxPct,
  };
}

/** The number of taxed tools behind a row (for the logs / checks; the server checks it too). */
export const taxedToolsOf = (row) => taxedToolsFromPct(row.tool_tax_pct, row.mode);

/**
 * A nickname typed in Settings: trimmed, inner spaces collapsed, 2–20 letters / digits / space _ . ' -.
 * @returns {{ok: true, name: string} | {ok: false, error: "length"|"chars"}}
 */
export function validateDisplayName(input) {
  const name = String(input ?? "").replace(/\s+/g, " ").trim();
  const length = [...name].length;
  if (length < NAME_MIN || length > NAME_MAX) return { ok: false, error: "length" };
  if (!NAME_CHARS.test(name)) return { ok: false, error: "chars" };
  return { ok: true, name };
}

/** Backoff of a job after `tries` failures: 30 s, 60 s, 120 s … at most 10 minutes. */
export const retryDelayMs = (tries) => Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, tries - 1));

/** What check_run() and the telemetry trigger say (supabase/migrations) about a day before the launch or after today. */
const DATE_REFUSAL = /^puzzle_date (\d{4}-\d{2}-\d{2}) is outside the played days/;

/**
 * true when the server refused a row only because its puzzle day has not started there yet (the device clock runs
 * ahead). The same message about a day before the launch is final, like every other refusal.
 */
export function isFutureDateRefusal(error, row) {
  const date = error?.kind === "rejected" ? DATE_REFUSAL.exec(String(error.message ?? ""))?.[1] : null;
  return Boolean(date) && date === row?.puzzle_date && date >= EPOCH_UTC;
}

/** The first moment of a "2026-12-24" puzzle day (UTC). */
const dayStartMs = (date) => Date.parse(`${date}T00:00:00Z`);

/**
 * How long a refused future-dated row waits: until its day starts on the server's clock (plus a minute), or, when that
 * clock is unknown, 15 min, 30 min, 1 h … at most 6 h.
 */
export function earlyWaitMs(date, serverMs, refusals) {
  const left = Number.isFinite(serverMs) ? dayStartMs(date) - serverMs : 0;
  if (left > 0) return left + 60_000;
  return Math.min(EARLY_RETRY_MAX_MS, EARLY_RETRY_BASE_MS * 2 ** Math.max(0, refusals - 1));
}

/**
 * @param {{client: object, store: object, storage?: {get: Function, set: Function, remove: Function},
 *          now?: () => number, log?: (level: string, event: string, detail?: object) => void,
 *          isOnline?: () => boolean, onChange?: () => void, onHistoryChange?: () => void,
 *          redirectUrl?: () => string, preferences?: () => ({locale: string, theme: string}),
 *          setTimer?: Function, clearTimer?: Function}} deps
 */
export function createCloudSync({ client, store, storage = store.cloudStorage(), now = () => Date.now(),
                                  log = () => {}, isOnline = () => true, onChange = () => {},
                                  onHistoryChange = () => {}, redirectUrl = () => "", preferences = null,
                                  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  let status = "idle";                       // idle | syncing | offline | error
  let running = null;
  let again = false;
  let retryTimer = null;
  let prefsPushedFor = null;
  let profile = readProfile();
  let carryName = null;                      // { userId, displayName }: a released guest's nickname for a new account
  let pendingLink = null;                    // { session, recovery, busy }: a link's session the player has not accepted

  const emit = () => {
    try { onChange(); } catch { /* the UI never breaks the sync */ }
  };
  const admin = createAdminState({ client, storage, now, log, onChange: emit });
  const setStatus = (next) => {
    if (status !== next) {
      status = next;
      emit();
    }
  };

  // ---------------------------------------------------------------- queue and owners
  const readQueue = () => {
    const queue = storage.get(QUEUE_KEY);
    return Array.isArray(queue) ? queue.filter((job) => job && typeof job.id === "string" && job.row) : [];
  };
  const writeQueue = (queue) => storage.set(QUEUE_KEY, queue.slice(-MAX_QUEUE));
  const readOwners = () => {
    const owners = storage.get(OWNERS_KEY);
    return owners && typeof owners === "object" && !Array.isArray(owners) ? owners : {};
  };
  const writeOwners = (owners) => storage.set(OWNERS_KEY, owners);
  function readProfile() {
    const saved = storage.get(PROFILE_KEY);
    return saved && typeof saved.userId === "string" ? saved : null;
  }
  const currentUid = () => client.getUser()?.id ?? null;

  /** true while a recovery link's account still has to choose its new password (this user only, 1 hour). */
  function recoveryPending() {
    const user = client.getUser();
    const saved = storage.get(RECOVERY_KEY);
    return Boolean(user && user.anonymous === false && saved && saved.userId === user.id && Number.isFinite(saved.atMs)
      && now() - saved.atMs < RECOVERY_MAX_AGE_MS);
  }
  /** The reset asked for on this device in the last hour ({ email, atMs }), or null. */
  function resetRequest() {
    const saved = storage.get(RESET_KEY);
    const age = now() - saved?.atMs;
    return typeof saved?.email === "string" && age >= 0 && age < RESET_MAX_AGE_MS ? saved : null;
  }
  if (storage.get(RESET_KEY) && !resetRequest()) storage.remove(RESET_KEY);   // the address is not kept any longer

  const hydration = createHydration({ store, storage, readOwners, writeOwners, readQueue, writeQueue, now, log });
  const historyChanged = () => {
    try { onHistoryChange(); } catch { /* the UI never breaks the sync */ }
  };
  client.onAuthChange?.(({ session, changedUser }) => {
    // the flag never outlives the session it was given to (sign-out, another account, a refused refresh token)
    if (!session || changedUser) storage.remove(RECOVERY_KEY);
    // nor does one account's progress: another user (or nobody) never sees it, not even for a moment
    if (hydration.adopt(session?.user ?? null)) historyChanged();
  });

  /** Queue the two jobs of one entry for a player (null: whoever signs in next). Replaces older copies. */
  function enqueueEntry(entry, uid) {
    const key = resultKey(entry.dayNumber, entry.difficulty);
    const jobs = [
      { id: `run:${key}`, table: "daily_runs", key, uid, row: toDailyRunRow(entry), tries: 0, nextAtMs: 0 },
      { id: `tel:${key}`, table: "telemetry_v2", key, uid, row: toTelemetryRow(entry), tries: 0, nextAtMs: 0 },
    ];
    const ids = new Set(jobs.map((job) => job.id));
    writeQueue([...readQueue().filter((job) => !ids.has(job.id)), ...jobs]);
  }

  /** Queue every local v2 result nobody has uploaded yet for this player (the first sign-in on a device). */
  function importLocal(uid) {
    const owners = readOwners();
    let count = 0;
    for (const entry of store.getDeviceHistory()) {
      if (!isCloudEntry(entry)) continue;
      const key = resultKey(entry.dayNumber, entry.difficulty);
      if (owners[key]) continue;
      owners[key] = uid;
      enqueueEntry(entry, uid);
      count += 1;
    }
    if (count) {
      writeOwners(owners);
      log("info", "cloud-import", { results: count });
    }
    return count;
  }

  const hasUnowned = () => {
    const owners = readOwners();
    return store.getDeviceHistory().some((entry) => isCloudEntry(entry) && !owners[resultKey(entry.dayNumber, entry.difficulty)]);
  };

  /** When a waiting job may be sent (device clock). */
  function dueAtMs(job) {
    // the clock was set back since the server refused the job's date: now it can be trusted to know that day
    if (job.refusals && now() < job.refusedAtMs) return dayStartMs(job.row.puzzle_date);
    return job.nextAtMs;
  }

  /**
   * The server has not reached `date` yet: this player's jobs from that day on wait for their day. They keep their
   * tries: nothing is wrong with them. Returns the shortest wait.
   */
  function holdEarlyJobs(uid, date, serverMs) {
    const waits = [];
    writeQueue(readQueue().map((job) => {
      if (job.uid !== uid || job.row.puzzle_date < date) return job;
      const refusals = (job.refusals ?? 0) + 1;
      const waitMs = earlyWaitMs(job.row.puzzle_date, serverMs, refusals);
      waits.push(waitMs);
      return { ...job, refusals, refusedAtMs: now(), nextAtMs: now() + waitMs };
    }));
    log("warn", "cloud-job-early", { date, jobs: waits.length, waitMin: Math.round(Math.min(...waits) / 60_000) });
    return Math.min(...waits);
  }

  /** Send the jobs of this player (adopting jobs queued before any sign-in). Stops at the first network error. */
  async function flush(uid) {
    let queue = readQueue();
    const owners = readOwners();
    let ownersChanged = false;
    for (const job of queue) {
      if (job.uid !== null) continue;
      if (owners[job.key] && owners[job.key] !== uid) {
        job.drop = true;                                     // already uploaded by another player of this device
        continue;
      }
      job.uid = uid;
      if (!owners[job.key]) {
        owners[job.key] = uid;
        ownersChanged = true;
      }
    }
    if (ownersChanged) writeOwners(owners);
    queue = queue.filter((job) => !job.drop);
    writeQueue(queue);

    let sent = 0;
    let waitMs = null;
    let heldFrom = null;                                     // the first day the server has not reached (this round)
    for (const job of [...queue]) {
      if (job.uid !== uid || (heldFrom && job.row.puzzle_date >= heldFrom)) continue;
      const dueMs = dueAtMs(job);
      if (dueMs > now()) {
        waitMs = Math.min(waitMs ?? Infinity, dueMs - now());
        continue;
      }
      try {
        await client.insert(job.table, [{ ...job.row, user_id: uid }],
          { onConflict: "user_id,puzzle_date,mode", ignoreDuplicates: true });
        queue = readQueue().filter((each) => each.id !== job.id);
        writeQueue(queue);
        sent += 1;
      } catch (error) {
        const kind = error instanceof CloudError ? error.kind : "server";
        if (kind === "network" || kind === "auth") throw error;
        if (isFutureDateRefusal(error, job.row)) {
          heldFrom = job.row.puzzle_date;
          waitMs = Math.min(waitMs ?? Infinity, holdEarlyJobs(uid, heldFrom, error.serverMs));
          continue;
        }
        queue = readQueue();
        const stored = queue.find((each) => each.id === job.id);
        if (!stored) continue;
        if (kind === "rejected" || stored.tries + 1 >= MAX_SERVER_TRIES) {
          log("warn", "cloud-job-dropped", { table: job.table, status: error?.status ?? 0, code: error?.code ?? "" });
          writeQueue(queue.filter((each) => each.id !== job.id));
          continue;
        }
        stored.tries += 1;
        stored.nextAtMs = now() + retryDelayMs(stored.tries);
        waitMs = Math.min(waitMs ?? Infinity, retryDelayMs(stored.tries));
        writeQueue(queue);
        log("warn", "cloud-job-retry", { table: job.table, status: error?.status ?? 0, tries: stored.tries });
      }
    }
    if (sent) log("info", "cloud-upload", { jobs: sent });
    if (waitMs !== null) scheduleRetry(waitMs);
    return sent;
  }

  /** Bring the account's results to this device (hydration.js): Archive, Stats and today's finished levels. */
  async function pull(uid) {
    const rows = await fetchOwnRuns(client, uid);
    if (!rows || currentUid() !== uid) return;               // the player changed while the rows were on their way
    const { changed, results } = hydration.merge(uid, rows);
    if (changed) {
      log("info", "cloud-pull", { results });
      historyChanged();
    }
  }

  async function loadProfile(uid) {
    const rows = await client.select("profiles", `select=display_name,locale,theme&id=eq.${encodeURIComponent(uid)}`);
    const row = Array.isArray(rows) ? rows[0] : null;
    profile = { userId: uid, displayName: typeof row?.display_name === "string" ? row.display_name : null };
    storage.set(PROFILE_KEY, profile);
    emit();
    return profile;
  }

  async function pushPreferencesFor(uid) {
    const prefs = preferences?.();
    const name = carryName?.userId === uid ? carryName.displayName : null;
    if (!prefs && !name) return;
    await client.insert("profiles", [{ id: uid, ...(prefs ? { locale: prefs.locale, theme: prefs.theme } : {}),
                                       ...(name ? { display_name: name } : {}) }],
      { onConflict: "id", merge: true });
    if (name) {
      carryName = null;
      profile = { userId: uid, displayName: name };
      storage.set(PROFILE_KEY, profile);
      log("info", "cloud-nickname-carried");
      emit();
    }
  }

  /**
   * Hand a guest of this device over to the account that signs in now (as useExistingAccount does for Google): its
   * cloud rows are removed (no duplicate on the leaderboards) and its local results are released, so the next sync
   * uploads them to the account. A network error stops it (nothing released); any other refusal is only logged.
   */
  async function releaseGuest(uid) {
    const filter = `user_id=eq.${encodeURIComponent(uid)}`;
    try {
      await client.remove("daily_runs", filter);
      await client.remove("telemetry_v2", filter);
    } catch (error) {
      log("warn", "cloud-guest-cleanup-failed", { kind: error?.kind ?? "server" });
      if (error?.kind === "network") throw error;
    }
    const owners = readOwners();
    for (const key of Object.keys(owners)) if (owners[key] === uid) delete owners[key];
    writeOwners(owners);
    writeQueue(readQueue().filter((job) => job.uid !== uid));
  }

  /** A failed email auth request: one stable error code for the UI, logged without the email or the password. */
  function authFailure(action, error) {
    let code = authErrorCode(error);
    if (code === "session-expired" && action !== "update") code = "failed";   // only a password change has a session
    log("warn", "cloud-email-auth-failed", { action, code, kind: error?.kind ?? "server", status: error?.status ?? 0 });
    return { ok: false, error: code };
  }

  /** Keep the session of an email sign-in / sign-up: release a guest of this device, then sign in like Google. */
  async function finishEmailSignIn(next, action) {
    if (running) await running.catch(() => {});           // a guest upload in flight lands before the hand-over
    const current = client.getUser();
    const guest = current?.anonymous && current.id !== next.user?.id ? current : null;
    const guestName = guest && profile?.userId === guest.id ? profile.displayName : null;
    if (guest) {
      try {
        await releaseGuest(guest.id);
        log("info", "cloud-guest-released");
      } catch (error) {
        await client.discardSession(next);                 // nothing changed on this device: the guest stays
        return authFailure(action, error);
      }
    }
    await client.applySession(next);
    prefsPushedFor = null;
    if (action === "signup" && guestName) carryName = { userId: next.user.id, displayName: guestName };
    log("info", action === "signup" ? "cloud-email-signed-up" : "cloud-email-signed-in", { provider: EMAIL_PROVIDER });
    emit();
    api.sync().catch(() => {});
    return { ok: true, outcome: action === "signup" ? "signed-up" : "signed-in" };
  }

  /**
   * Sign in to the account of a link: a guest of this device is handed over first, and a recovery link then asks for
   * the new password. strict: a network error during the hand-over stops it (thrown) with nothing changed.
   */
  async function enterLink({ session: next, recovery }, { strict = false } = {}) {
    if (running) await running.catch(() => {});
    const current = client.getUser();
    if (current?.anonymous && current.id !== next.user.id) {
      try {
        await releaseGuest(current.id);
        log("info", "cloud-guest-released");
      } catch (error) {
        if (strict) throw error;
        // offline: the guest's results stay its own (logged in releaseGuest)
      }
    }
    pendingLink = null;
    await client.applySession(next);
    prefsPushedFor = null;
    storage.remove(RESET_KEY);
    if (recovery) storage.set(RECOVERY_KEY, { userId: next.user.id, atMs: now() });
    log("info", recovery ? "cloud-recovery" : "cloud-link-signed-in");
    emit();
    api.sync().catch(() => {});
    return { outcome: recovery ? "recovery" : "signed-in" };
  }

  /**
   * A link brought a session of its own (#access_token=…, ?token_hash=…): a password recovery email, or any link
   * somebody sent. It is checked, but it signs in at once only when that changes nothing the player did not ask for:
   * the account is signed in already, or this device (as a guest or signed out) asked for that reset email. Everything
   * else waits for the player's answer (acceptLink / declineLink).
   */
  async function linkReturn(callback) {
    const recovery = callback.kind === "otp" || callback.recovery === true;
    let next;
    try {
      next = callback.kind === "otp" ? await client.verifyOtp({ type: callback.type, tokenHash: callback.tokenHash })
        : await client.sessionFromTokens(callback);
    } catch (error) {
      const kind = error?.kind ?? "server";
      log("warn", recovery ? "cloud-recovery-failed" : "cloud-link-failed", { kind, status: error?.status ?? 0 });
      emit();
      if (!recovery) return { outcome: "error" };
      return { outcome: kind === "rejected" || kind === "auth" ? "link-expired" : "link-failed" };
    }
    const link = { session: next, recovery, busy: false };
    const current = client.getUser();
    const asked = recovery && (!current || current.anonymous) && next.user.email !== null
      && resetRequest()?.email === normalizeEmail(next.user.email);
    if (current?.id === next.user.id || asked) return enterLink(link);
    pendingLink = link;
    log("info", "cloud-link-confirm", { recovery, current: !current ? "none" : current.anonymous ? "guest" : "account" });
    emit();
    return { outcome: "confirm-link" };
  }

  function scheduleRetry(ms) {
    if (retryTimer !== null) clearTimer(retryTimer);
    retryTimer = setTimer(() => {
      retryTimer = null;
      api.sync().catch(() => {});
    }, Math.min(TIMER_MAX_MS, Math.max(1000, ms)));
  }

  /** One full round: sign in as a guest when needed, import, upload, pull, profile. Never throws. */
  async function round() {
    if (!isOnline()) {
      setStatus("offline");
      return;
    }
    setStatus("syncing");
    try {
      let session = client.getSession();
      if (!session && (readQueue().length || hasUnowned())) {
        session = await client.ensureSession();
        log("info", "cloud-guest-created");
      }
      if (!session) {
        setStatus("idle");
        return;
      }
      if (!currentUid()) await client.reloadUser();          // a session restored without its user
      const id = currentUid();
      if (!id) throw new CloudError("no user", { kind: "auth" });
      await admin.refresh();                                 // never throws; offline keeps the cached answer
      importLocal(id);
      await flush(id);
      await pull(id);
      if (profile?.userId !== id) await loadProfile(id);
      if (prefsPushedFor !== id) {
        await pushPreferencesFor(id);
        prefsPushedFor = id;
      }
      setStatus("idle");
    } catch (error) {
      const kind = error instanceof CloudError ? error.kind : "server";
      log("warn", "cloud-sync-failed", { kind, status: error?.status ?? 0 });
      setStatus(kind === "network" ? "offline" : "error");
      if (kind === "network" || kind === "server") scheduleRetry(RETRY_BASE_MS);
    }
  }

  // the saved session may belong to nobody any more, or to an account first seen by this version
  const adoptedAtStart = hydration.start(client.getUser());

  const api = {
    /** A snapshot for Settings. */
    account() {
      const user = client.getUser();
      const uid = user?.id ?? null;
      const google = Boolean(user?.providers?.includes(OAUTH_PROVIDER));
      const emailLogin = Boolean(user?.providers?.includes(EMAIL_PROVIDER));
      return {
        signedIn: Boolean(user), anonymous: user ? user.anonymous : true, email: user?.email ?? null,
        google,
        // how the account signs in (Settings status line): "google", "email" or null (guest / signed out)
        method: !user || user.anonymous ? null : google ? "google" : emailLogin ? EMAIL_PROVIDER : null,
        recovery: recoveryPending(),
        isAdmin: admin.isAdmin(),
        displayName: profile && profile.userId === uid ? profile.displayName : null,
        status,
        // results (not jobs: a hand's run and telemetry rows count once) still waiting for an upload
        pending: new Set(readQueue().filter((job) => job.uid === null || job.uid === uid).map((job) => job.key)).size,
      };
    },

    /** true while a signed-in, non-anonymous account the server lists as admin is active (cached per user id). */
    isAdmin: () => admin.isAdmin(),

    /** Ask the server again when the last answer is older than ADMIN_RECHECK_MS (Settings opened). Never throws. */
    refreshAdmin: () => admin.refresh(),

    /** Run a sync round (at most one at a time; a call during a round runs one more round after it). */
    sync() {
      if (running) {
        again = true;
        return running;
      }
      running = (async () => {
        do {
          again = false;
          await round();
        } while (again);
      })().finally(() => { running = null; });
      return running;
    },

    /** A finished real Daily hand: queue it now (even offline), then sync. Returns false for a non-v2 entry. */
    submit(entry) {
      if (!isCloudEntry(entry)) return false;
      const uid = currentUid();
      const key = resultKey(entry.dayNumber, entry.difficulty);
      const owners = readOwners();
      if (owners[key] && owners[key] !== uid) return false;
      if (uid && !owners[key]) {
        owners[key] = uid;
        writeOwners(owners);
      }
      enqueueEntry(entry, uid);
      emit();
      api.sync().catch(() => {});
      return true;
    },

    /**
     * Finish a redirect back from Google or from a password recovery email.
     * { outcome: "signed-in" | "linked" | "identity-taken" | "error" | "recovery" | "link-expired" | "link-failed" |
     *   "confirm-link" | "none" }. "identity-taken": the Google account already has a SixUp player —
     * useExistingAccount() moves there. "recovery": signed in from the reset email, a new password is due
     * (account().recovery). "confirm-link": nothing changed yet, the player decides (pendingLink()).
     */
    async handleCallback(callback) {
      if (!callback) return { outcome: "none" };
      const pending = client.pendingPkce();
      try {
        if (callback.kind === "error") {
          client.clearPkce();
          // the move to an existing account releases the guest: only for a Google link started in this browser
          const taken = pending?.mode === "link" && isIdentityTaken(callback);
          log("warn", "cloud-auth-error", { code: callback.code || callback.error || "unknown" });
          if (!taken && isEmailLinkError(callback)) return { outcome: "link-expired" };
          return { outcome: taken ? "identity-taken" : "error" };
        }
        if (callback.kind !== "code") return await linkReturn(callback);
        await client.exchangeCode(callback.code);
        const linked = pending?.mode === "link";
        log("info", linked ? "cloud-linked" : "cloud-signed-in", { provider: OAUTH_PROVIDER });
        emit();
        api.sync().catch(() => {});
        return { outcome: linked ? "linked" : "signed-in" };
      } catch (error) {
        log("warn", "cloud-auth-failed", { kind: error?.kind ?? "server", status: error?.status ?? 0 });
        emit();
        return { outcome: "error" };
      }
    },

    /**
     * The link that waits for the player's answer, or null: { email, recovery, current: "none" | "guest" | "account",
     * currentEmail, results }. results: how many results of this device would move to the link's account.
     */
    pendingLink() {
      if (!pendingLink) return null;
      const user = client.getUser();
      const owners = readOwners();
      const results = store.getDeviceHistory().filter((entry) => {
        const owner = owners[resultKey(entry.dayNumber, entry.difficulty)];
        return isCloudEntry(entry) && (!owner || (user?.anonymous && owner === user.id));
      }).length;
      return {
        email: pendingLink.session.user.email, recovery: pendingLink.recovery,
        current: !user ? "none" : user.anonymous ? "guest" : "account",
        currentEmail: user && !user.anonymous ? user.email : null, results,
      };
    },

    /**
     * The player said yes: sign in to the link's account. { outcome: "recovery" | "signed-in" }; "offline": nothing
     * changed and the link still waits; "none": no link is waiting (or its sign-in is already running).
     */
    async acceptLink() {
      const link = pendingLink;
      if (!link || link.busy) return { outcome: "none" };
      link.busy = true;
      try {
        return await enterLink(link, { strict: true });
      } catch {
        link.busy = false;
        return { outcome: "offline" };
      }
    },

    /** The player said no: drop the link's session; this device's own session and results stay. false: no link. */
    declineLink() {
      const link = pendingLink;
      if (!link || link.busy) return false;
      pendingLink = null;
      log("info", "cloud-link-declined", { recovery: link.recovery });
      emit();
      client.discardSession(link.session).catch(() => {});
      api.sync().catch(() => {});
      return true;
    },

    /**
     * The URL of "Sign in with Google": a guest links Google to the same account (its results stay); signed out,
     * a plain Google sign-in. null when already signed in with Google.
     */
    async googleUrl() {
      const user = client.getUser();
      const redirectTo = redirectUrl();
      if (user && !user.anonymous) return null;
      if (user) return client.linkIdentityUrl({ provider: OAUTH_PROVIDER, redirectTo });
      return client.signInWithOAuthUrl({ provider: OAUTH_PROVIDER, redirectTo });
    },

    /**
     * The Google account already belongs to another player: remove this guest's cloud rows, hand its local results
     * back to the queue (they are uploaded to the Google account after the sign-in) and return the sign-in URL.
     */
    async useExistingAccount() {
      const user = client.getUser();
      if (user?.anonymous) {
        await releaseGuest(user.id);
        await client.signOut();
        log("info", "cloud-guest-released");
      }
      return client.signInWithOAuthUrl({ provider: OAUTH_PROVIDER, redirectTo: redirectUrl() });
    },

    /**
     * Sign out on this device: the results played here stay (a later guest never re-uploads them), the ones that only
     * came from the account's cloud go (hydration.adopt) until it signs in again.
     */
    async signOut() {
      admin.clear({ hold: true });                           // admin access ends before anything else
      await api.sync().catch(() => {});
      await client.signOut();
      profile = null;
      storage.remove(PROFILE_KEY);
      storage.remove(RECOVERY_KEY);
      storage.remove(RESET_KEY);
      prefsPushedFor = null;
      carryName = null;
      log("info", "cloud-signed-out");
      emit();
    },

    // ---- Email + Password. Each returns { ok: true, … } or { ok: false, error } with an error code of
    // src/cloud/auth.js (AUTH_ERROR_CODES) and never throws. Inputs are checked before any request is sent.

    /**
     * Create an email + password account. "Confirm email" is off, so it comes back signed in:
     * { ok: true, outcome: "signed-up" }. Should the project ever require a confirmation, there is no session yet:
     * { ok: true, outcome: "confirm-email" } (the player confirms, then signs in).
     */
    async signUpWithEmail(email, password) {
      const check = validateCredentials(email, password);
      if (!check.ok) return check;
      if (!isOnline()) return { ok: false, error: "offline" };
      let result;
      try {
        result = await client.signUpWithPassword({ email: check.email, password });
      } catch (error) {
        return authFailure("signup", error);
      }
      if (!result.session) {
        // with "Confirm email" on, an address that already has an account comes back without identities
        if (result.identities === 0) return authFailure("signup", { code: "user_already_exists" });
        log("info", "cloud-email-confirm-required");
        return { ok: true, outcome: "confirm-email" };
      }
      return finishEmailSignIn(result.session, "signup");
    },

    /** Sign in with email + password: { ok: true, outcome: "signed-in" } or { ok: false, error }. */
    async signInWithEmail(email, password) {
      const check = validateCredentials(email, password);
      if (!check.ok) return check;
      if (!isOnline()) return { ok: false, error: "offline" };
      let next;
      try {
        next = await client.signInWithPassword({ email: check.email, password });
      } catch (error) {
        return authFailure("signin", error);
      }
      return finishEmailSignIn(next, "signin");
    },

    /**
     * Send the password recovery email; its link comes back to the page's own folder (redirectUrl(), the same
     * address as the Google sign-in). { ok: true, email } even for an unknown address (the server does not say).
     * The address is remembered for an hour, so the link opened on this device signs in without a question.
     */
    async requestPasswordReset(email) {
      const check = validateEmail(email);
      if (!check.ok) return check;
      if (!isOnline()) return { ok: false, error: "offline" };
      try {
        await client.recoverPassword({ email: check.email, redirectTo: redirectUrl() });
      } catch (error) {
        return authFailure("reset", error);
      }
      storage.set(RESET_KEY, { email: check.email, atMs: now() });
      log("info", "cloud-password-reset-sent");
      return { ok: true, email: check.email };
    },

    /** Save the new password of the signed-in account (after a recovery link); ends the recovery mode. */
    async updatePassword(newPassword) {
      const check = validatePassword(newPassword);
      if (!check.ok) return check;
      if (!isOnline()) return { ok: false, error: "offline" };
      const user = client.getUser();
      if (!user || user.anonymous) return { ok: false, error: "session-expired" };
      try {
        await client.updateUser({ password: newPassword });
      } catch (error) {
        return authFailure("update", error);
      }
      storage.remove(RECOVERY_KEY);
      log("info", "cloud-password-updated");
      emit();
      return { ok: true };
    },

    /** true while a recovery link's account still has to choose a new password. */
    recoveryPending,

    /** "Not now": stop asking for a new password (the player stays signed in). */
    dismissRecovery() {
      storage.remove(RECOVERY_KEY);
      log("info", "cloud-recovery-dismissed");
      emit();
    },

    /** Save a nickname (creates the guest account if needed). { ok: true, name } | { ok: false, error }. */
    async saveDisplayName(input) {
      const check = validateDisplayName(input);
      if (!check.ok) return check;
      if (!isOnline()) return { ok: false, error: "offline" };
      try {
        await client.ensureSession();
        const uid = currentUid();
        const prefs = preferences?.() ?? {};
        await client.insert("profiles", [{ id: uid, display_name: check.name,
                                           ...(prefs.locale ? { locale: prefs.locale } : {}),
                                           ...(prefs.theme ? { theme: prefs.theme } : {}) }],
          { onConflict: "id", merge: true });
        profile = { userId: uid, displayName: check.name };
        storage.set(PROFILE_KEY, profile);
        log("info", "cloud-nickname-saved");
        emit();
        return { ok: true, name: check.name };
      } catch (error) {
        log("warn", "cloud-nickname-failed", { kind: error?.kind ?? "server", status: error?.status ?? 0 });
        return { ok: false, error: error?.kind === "network" ? "offline" : error?.kind === "rejected" ? "rejected" : "failed" };
      }
    },

    /** Language or theme changed in Settings: update the profile (only when signed in). */
    async pushPreferences() {
      const uid = currentUid();
      if (!uid || !isOnline()) return;
      try {
        await pushPreferencesFor(uid);
        prefsPushedFor = uid;
      } catch (error) {
        log("warn", "cloud-preferences-failed", { kind: error?.kind ?? "server" });
      }
    },

    /** One leaderboard ending on a puzzle day: clean rows (see leaderboard.js). Throws a CloudError. */
    async leaderboard(kind, dayNumber) {
      const { name, args } = leaderboardRequest(kind, dayNumber);
      return normalizeLeaderboard(await client.rpc(name, args));
    },

    /** Stop the retry timer (tests). */
    dispose() {
      if (retryTimer !== null) clearTimer(retryTimer);
      retryTimer = null;
    },
  };
  if (adoptedAtStart) historyChanged();
  return api;
}
