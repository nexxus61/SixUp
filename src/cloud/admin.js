// SixUp — account-based admin recognition (supabase/migrations/003_admin_role.sql).
//
// A signed-in, non-anonymous account asks the server once (rpc is_admin): true unlocks the Sandbox / developer tools
// without the 5-tap + admin-code gate. No admin e-mail or id is ever in the client: the list lives in the private
// table sixup_private.admins and the server answers only for the caller.
// * The answer is cached in the bridge storage (sixup:v1:cloud:admin) for that user id only, so an admin keeps the
//   tools offline. The cache is read only while the same non-anonymous user is signed in, and it is dropped as soon
//   as the session ends or another user signs in (client.onAuthChange), or when the server says false.
// * A guest (anonymous) or signed-out page is never an admin and never calls the RPC.
// * The client flag only opens local, isolated tools (the Sandbox never writes saves or uploads anything); the
//   server never trusts it.

import { CloudError } from "./supabaseClient.js";

export const ADMIN_KEY = "cloud:admin";
/** A known answer is asked again after this long (a sync round on focus / reconnect). */
export const ADMIN_RECHECK_MS = 15 * 60_000;

/**
 * @param {{client: object, storage: {get: Function, set: Function, remove: Function}, now?: () => number,
 *          log?: (level: string, event: string, detail?: object) => void, onChange?: (isAdmin: boolean) => void}} deps
 */
export function createAdminState({ client, storage, now = () => Date.now(), log = () => {}, onChange = () => {} }) {
  let checked = null;                          // { userId, atMs } of the last server answer in this page
  let inflight = null;
  let last = false;
  let held = false;                            // a sign-out has begun: no admin until the session changes

  /** The signed-in, non-anonymous user, or null. */
  const accountUser = () => {
    const user = client.getUser();
    return user && typeof user.id === "string" && user.anonymous === false ? user : null;
  };

  function current() {
    const user = accountUser();
    if (!user || held) return false;
    const cached = storage.get(ADMIN_KEY);
    return Boolean(cached && cached.userId === user.id && cached.isAdmin === true);
  }

  function notify() {
    const value = current();
    if (value === last) return;
    last = value;
    try { onChange(value); } catch { /* the UI never breaks auth */ }
  }

  /**
   * Forget the flag at once (sign-out, another account, a refused session). hold: also refuse admin until the
   * session changes (a sign-out still syncing must not ask the server and cache the flag again).
   */
  function clear({ hold = false } = {}) {
    if (hold) held = true;
    checked = null;
    storage.remove(ADMIN_KEY);
    notify();
  }

  // Sign-out or a different user: the cached flag never outlives the session it was given to.
  client.onAuthChange?.(({ session, changedUser }) => {
    if (!session || changedUser) {
      held = false;
      clear();
    } else notify();                             // e.g. a guest linked Google: same id, no longer anonymous
  });

  /**
   * Ask the server (when due). Never throws. Offline, a cached answer for this user stays; a refusal or a server
   * without the function (003 not run) means "not an admin".
   * @param {{force?: boolean}} [options]
   * @returns {Promise<boolean>}
   */
  async function refresh({ force = false } = {}) {
    const user = accountUser();
    if (!user || held) {
      if (storage.get(ADMIN_KEY)) clear();
      return false;
    }
    if (!force && checked?.userId === user.id && now() - checked.atMs < ADMIN_RECHECK_MS) return current();
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const answer = await client.rpc("is_admin");
        if (held || accountUser()?.id !== user.id) return current();   // the account changed while asking
        checked = { userId: user.id, atMs: now() };
        if (answer === true) {
          storage.set(ADMIN_KEY, { userId: user.id, isAdmin: true, checkedAtMs: now() });
          log("info", "cloud-admin", { admin: true });
        } else {
          if (storage.get(ADMIN_KEY)) log("info", "cloud-admin", { admin: false });
          storage.remove(ADMIN_KEY);
        }
      } catch (error) {
        const kind = error instanceof CloudError ? error.kind : "server";
        if (kind === "rejected" || kind === "auth") {
          checked = { userId: user.id, atMs: now() };
          storage.remove(ADMIN_KEY);
        }
        log("warn", "cloud-admin-check-failed", { kind, status: error?.status ?? 0 });
      } finally {
        inflight = null;
      }
      notify();
      return current();
    })();
    return inflight;
  }

  last = current();
  return { isAdmin: current, refresh, clear };
}
