// SixUp — Phase 4C-1 cloud runtime. main.js imports this module only when src/cloud/config.js holds a valid
// Supabase URL and anon key, so a page without a configuration never loads it and never makes a request.
// startCloud() builds the client and the sync over the localStore bridge, finishes a Google redirect, keeps the
// queue moving when the connection comes back or the page is shown again, and returns the sync controller.

import { createSupabaseClient } from "./supabaseClient.js";
import { createCloudSync } from "./sync.js";

/**
 * @param {{config: {url: string, anonKey: string}, store: object, callback?: object|null,
 *          log: (level: string, event: string, detail?: object) => void, onChange?: () => void,
 *          onHistoryChange?: () => void, redirectUrl: () => string, preferences: () => object,
 *          win?: Window}} deps
 * @returns {Promise<{cloud: object, callbackResult: {outcome: string}}>}
 */
export async function startCloud({ config, store, callback = null, log, onChange, onHistoryChange, redirectUrl,
                                   preferences, win = globalThis.window }) {
  const storage = store.cloudStorage();
  const client = createSupabaseClient({ url: config.url, anonKey: config.anonKey, storage });
  const cloud = createCloudSync({
    client, store, storage, log, onChange, onHistoryChange, redirectUrl, preferences,
    isOnline: () => win?.navigator?.onLine !== false,
  });
  const callbackResult = await cloud.handleCallback(callback);
  win?.addEventListener?.("online", () => { cloud.sync().catch(() => {}); });
  win?.document?.addEventListener?.("visibilitychange", () => {
    if (win.document.visibilityState === "visible") cloud.sync().catch(() => {});
  });
  if (callbackResult.outcome === "none") cloud.sync().catch(() => {});
  return { cloud, callbackResult };
}
