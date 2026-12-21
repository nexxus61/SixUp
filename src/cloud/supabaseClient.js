// SixUp — a small Supabase client for Phase 4C-1 (no npm dependency, no build step).
//
// Only what the game needs, over plain fetch():
//   Auth (GoTrue, /auth/v1): anonymous sign-in, refresh, Google sign-in and identity linking with PKCE, the code
//                            exchange after the redirect, email + password sign-up / sign-in, the password recovery
//                            email and its return, a password change, the current user, sign-out;
//   Data (PostgREST, /rest/v1): insert (ignore duplicates / merge), select, delete and RPC calls.
// fetch, the storage and the clock are injected (tests pass fakes: no network). The session lives in the bridge
// storage of localStore.js (sixup:v1:cloud:session); tokens are never logged. Every failure is a CloudError with
// a kind: "network" (offline, timeout — retry later), "auth" (no valid session), "rejected" (4xx: the server
// refused the data — do not retry), "server" (5xx — retry later).

export const SESSION_KEY = "cloud:session";
export const PKCE_KEY = "cloud:pkce";
/** Refresh the access token this many seconds before it expires. */
export const REFRESH_MARGIN_SEC = 60;
export const REQUEST_TIMEOUT_MS = 15_000;
/** A PKCE verifier older than this is ignored (an abandoned sign-in). */
export const PKCE_MAX_AGE_MS = 30 * 60_000;

export class CloudError extends Error {
  constructor(message, { kind = "server", status = 0, code = "" } = {}) {
    super(message);
    this.name = "CloudError";
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}

/** base64url without padding. */
export function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const b64 = typeof btoa === "function" ? btoa(binary) : Buffer.from(binary, "binary").toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A PKCE pair: a 64-character verifier and its S256 challenge (RFC 7636). */
export async function createPkcePair(crypto = globalThis.crypto) {
  const bytes = crypto.getRandomValues(new Uint8Array(48));
  const verifier = base64Url(bytes);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

/** The few user fields the game keeps: id, guest or not, e-mail and sign-in providers. */
export function slimUser(user) {
  if (!user || typeof user.id !== "string") return null;
  const providers = Array.isArray(user.identities)
    ? [...new Set(user.identities.map((i) => i?.provider).filter((p) => typeof p === "string"))]
    : Array.isArray(user.app_metadata?.providers) ? user.app_metadata.providers.filter((p) => typeof p === "string") : [];
  const anonymous = user.is_anonymous === true || (user.is_anonymous === undefined && providers.length === 0);
  return { id: user.id, anonymous, email: typeof user.email === "string" && user.email ? user.email : null, providers };
}

/** A stored session from a GoTrue token response (or null when it is not one). */
export function sessionFromResponse(json, nowMs) {
  if (!json || typeof json.access_token !== "string" || typeof json.refresh_token !== "string") return null;
  const expiresAt = Number.isFinite(json.expires_at) ? json.expires_at
    : Math.floor(nowMs / 1000) + (Number.isFinite(json.expires_in) ? json.expires_in : 3600);
  return { accessToken: json.access_token, refreshToken: json.refresh_token, expiresAt, user: slimUser(json.user) };
}

/**
 * @param {{url: string, anonKey: string, fetchFn?: Function, storage: {get: Function, set: Function, remove: Function},
 *          now?: () => number, crypto?: Crypto, timeoutMs?: number}} options
 */
export function createSupabaseClient({ url, anonKey, fetchFn = globalThis.fetch?.bind(globalThis), storage,
                                       now = () => Date.now(), crypto = globalThis.crypto,
                                       timeoutMs = REQUEST_TIMEOUT_MS }) {
  if (!url || !anonKey) throw new TypeError("createSupabaseClient needs url and anonKey");
  if (typeof fetchFn !== "function") throw new TypeError("createSupabaseClient needs fetch");
  let session = readSession();
  let refreshing = null;
  const listeners = new Set();

  function readSession() {
    const saved = storage.get(SESSION_KEY);
    return saved && typeof saved.accessToken === "string" && typeof saved.refreshToken === "string"
      && Number.isFinite(saved.expiresAt) ? saved : null;
  }
  function setSession(next) {
    const before = session?.user?.id ?? null;
    session = next;
    if (next) storage.set(SESSION_KEY, next);
    else storage.remove(SESSION_KEY);
    const after = next?.user?.id ?? null;
    for (const fn of [...listeners]) {
      try { fn({ session: next, changedUser: before !== after }); } catch { /* a listener never breaks auth */ }
    }
    return next;
  }

  /** One HTTP request: JSON in and out, a timeout, CloudErrors for every failure. */
  async function request(path, { method = "GET", body, token = null, headers = {} } = {}) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let response;
    try {
      response = await fetchFn(`${url}${path}`, {
        method,
        headers: {
          apikey: anonKey, Authorization: `Bearer ${token ?? anonKey}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller?.signal,
      });
    } catch (error) {
      throw new CloudError(`network: ${error?.message ?? error}`, { kind: "network" });
    } finally {
      if (timer) clearTimeout(timer);
    }
    const text = await response.text().catch(() => "");
    let json = null;
    if (text) {
      try { json = JSON.parse(text); } catch { json = null; }
    }
    if (!response.ok) {
      const message = json?.msg ?? json?.message ?? json?.error_description ?? json?.error ?? `HTTP ${response.status}`;
      const code = String(json?.error_code ?? json?.code ?? "");
      const kind = response.status === 401 ? "auth" : response.status >= 500 || response.status === 429 ? "server"
        : "rejected";
      throw new CloudError(String(message), { kind, status: response.status, code });
    }
    return json;
  }

  async function refreshSession() {
    if (!session) throw new CloudError("no session", { kind: "auth" });
    if (!refreshing) {
      const refreshToken = session.refreshToken;
      refreshing = request("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: refreshToken } })
        .then((json) => {
          const next = sessionFromResponse(json, now());
          if (!next) throw new CloudError("bad refresh response", { kind: "server" });
          if (!next.user) next.user = session?.user ?? null;
          return setSession(next);
        })
        .catch((error) => {
          // an invalid / revoked refresh token ends the session; a network error keeps it for a later try
          if (error instanceof CloudError && (error.kind === "rejected" || error.kind === "auth")) setSession(null);
          throw error instanceof CloudError ? error : new CloudError(String(error?.message ?? error));
        })
        .finally(() => { refreshing = null; });
    }
    return refreshing;
  }

  /** The current session with a fresh access token, or null when signed out. */
  async function validSession() {
    if (!session) return null;
    if (session.expiresAt - REFRESH_MARGIN_SEC <= Math.floor(now() / 1000)) await refreshSession();
    return session;
  }

  /** A request as the signed-in user (anon key when signed out and auth is optional); one retry after a 401. */
  async function authed(path, options = {}, { required = true } = {}) {
    const current = await validSession();
    if (!current && required) throw new CloudError("no session", { kind: "auth" });
    try {
      return await request(path, { ...options, token: current?.accessToken ?? null });
    } catch (error) {
      if (!(error instanceof CloudError) || error.status !== 401 || !current) throw error;
      const renewed = await refreshSession();
      return request(path, { ...options, token: renewed.accessToken });
    }
  }

  async function startPkce(mode) {
    const pair = await createPkcePair(crypto);
    storage.set(PKCE_KEY, { verifier: pair.verifier, mode, atMs: now() });
    return pair;
  }

  const query = (params) => new URLSearchParams(params).toString();

  return {
    url,
    getSession: () => session,
    getUser: () => session?.user ?? null,
    /** Called with { session, changedUser } whenever the session changes. Returns an unsubscribe function. */
    onAuthChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /** A new guest account (Supabase Auth → Anonymous sign-ins must be on). */
    async signInAnonymously() {
      const json = await request("/auth/v1/signup", { method: "POST", body: { data: {} } });
      const next = sessionFromResponse(json, now());
      if (!next) throw new CloudError("bad sign-up response", { kind: "server" });
      if (next.user) next.user.anonymous = true;
      return setSession(next);
    },

    /** The session, signing in as a guest first when there is none. */
    async ensureSession() {
      return (await validSession()) ?? this.signInAnonymously();
    },

    refreshSession,

    /** Reload the user (after linking an identity the guest becomes a Google account with the same id). */
    async reloadUser() {
      const json = await authed("/auth/v1/user");
      const user = slimUser(json);
      if (user && session) setSession({ ...session, user });
      return user;
    },

    /** The URL of a new Google sign-in (PKCE). The page then navigates there. */
    async signInWithOAuthUrl({ provider, redirectTo }) {
      const { challenge } = await startPkce("signin");
      return `${url}/auth/v1/authorize?${query({ provider, redirect_to: redirectTo, code_challenge: challenge,
                                                 code_challenge_method: "s256" })}`;
    },

    /**
     * The URL that links Google to the current (guest) account (Supabase Auth → Manual linking must be on).
     * The account keeps its id, so its runs stay where they are.
     */
    async linkIdentityUrl({ provider, redirectTo }) {
      if (!session) throw new CloudError("no session", { kind: "auth" });
      const { challenge } = await startPkce("link");
      const json = await authed(`/auth/v1/user/identities/authorize?${query({
        provider, redirect_to: redirectTo, code_challenge: challenge, code_challenge_method: "s256",
        skip_http_redirect: "true",
      })}`);
      if (typeof json?.url !== "string") throw new CloudError("no authorize url", { kind: "server" });
      return json.url;
    },

    /** The pending PKCE sign-in ({ mode: "signin" | "link" }) or null. */
    pendingPkce() {
      const saved = storage.get(PKCE_KEY);
      if (!saved || typeof saved.verifier !== "string" || !Number.isFinite(saved.atMs)) return null;
      if (now() - saved.atMs > PKCE_MAX_AGE_MS) return null;
      return { mode: saved.mode === "link" ? "link" : "signin" };
    },

    /** Finish a PKCE redirect: exchange ?code= for a session. */
    async exchangeCode(code) {
      const saved = storage.get(PKCE_KEY);
      storage.remove(PKCE_KEY);
      if (!saved || typeof saved.verifier !== "string") throw new CloudError("no pending sign-in", { kind: "rejected" });
      const json = await request("/auth/v1/token?grant_type=pkce", {
        method: "POST", body: { auth_code: code, code_verifier: saved.verifier },
      });
      const next = sessionFromResponse(json, now());
      if (!next) throw new CloudError("bad token response", { kind: "server" });
      return setSession(next);
    },

    /** Finish an implicit-flow redirect (#access_token=…): keep the tokens, then load the user. */
    async setSessionFromTokens({ accessToken, refreshToken, expiresIn, expiresAt }) {
      storage.remove(PKCE_KEY);
      setSession({ accessToken, refreshToken,
                   expiresAt: Number.isFinite(expiresAt) ? expiresAt : Math.floor(now() / 1000) + (expiresIn ?? 3600),
                   user: null });
      await this.reloadUser();
      return session;
    },

    /** Forget a pending sign-in (a failed redirect). */
    clearPkce: () => storage.remove(PKCE_KEY),

    // ---- Email + Password (Supabase Auth → Providers → Email). These calls return a session WITHOUT keeping it:
    // the sync layer first releases a guest of this device (its token is still needed for that), then keeps the new
    // session with applySession() — the same setSession() as a Google sign-in (storage, listeners, admin check).

    /**
     * A new email + password account (POST /signup with the anon key, never a guest's token).
     * { session, user }: session is null when the project asks to confirm the email first ("Confirm email" on).
     */
    async signUpWithPassword({ email, password }) {
      const json = await request("/auth/v1/signup", { method: "POST", body: { email, password, data: {} } });
      const next = sessionFromResponse(json, now());
      const raw = json?.access_token ? json.user : json;
      // with "Confirm email" on, an address that already has an account comes back as a user without identities
      return { session: next, user: next?.user ?? slimUser(raw),
               identities: Array.isArray(raw?.identities) ? raw.identities.length : null };
    },

    /** Sign in with email + password (POST /token?grant_type=password). Returns the new session (not kept yet). */
    async signInWithPassword({ email, password }) {
      const json = await request("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
      const next = sessionFromResponse(json, now());
      if (!next?.user) throw new CloudError("bad token response", { kind: "server" });
      return next;
    },

    /**
     * Send the password recovery email (POST /recover). No PKCE challenge on purpose: the link then returns with
     * #access_token=…&type=recovery, which works in whatever browser opens the email (a PKCE link only works in the
     * browser that asked for it). redirectTo is the page's own folder, exactly like the Google sign-in.
     */
    async recoverPassword({ email, redirectTo }) {
      const suffix = redirectTo ? `?${query({ redirect_to: redirectTo })}` : "";
      await request(`/auth/v1/recover${suffix}`, { method: "POST", body: { email } });
    },

    /** A ?token_hash=…&type=recovery link (custom email templates): verify it and return its session (not kept). */
    async verifyOtp({ type, tokenHash }) {
      const json = await request("/auth/v1/verify", { method: "POST", body: { type, token_hash: tokenHash } });
      const next = sessionFromResponse(json, now());
      if (!next?.user) throw new CloudError("bad verify response", { kind: "server" });
      return next;
    },

    /** The session of an implicit-flow return (#access_token=…), its user loaded with that token (not kept yet). */
    async sessionFromTokens({ accessToken, refreshToken, expiresIn, expiresAt }) {
      const json = await request("/auth/v1/user", { token: accessToken });
      const user = slimUser(json);
      if (!user) throw new CloudError("bad user response", { kind: "server" });
      return { accessToken, refreshToken, user,
               expiresAt: Number.isFinite(expiresAt) ? expiresAt : Math.floor(now() / 1000) + (expiresIn ?? 3600) };
    },

    /**
     * Keep a session returned by one of the calls above: stored and announced exactly like a Google sign-in.
     * The session it replaces (a released guest, another account) is signed out on the server, best effort.
     */
    async applySession(next) {
      if (!next || typeof next.accessToken !== "string" || typeof next.refreshToken !== "string") {
        throw new CloudError("no session to apply", { kind: "server" });
      }
      const previous = session?.accessToken ?? null;
      storage.remove(PKCE_KEY);
      setSession(next);
      if (previous && previous !== next.accessToken) {
        try {
          await request("/auth/v1/logout?scope=local", { method: "POST", token: previous });
        } catch { /* the old tokens expire on their own */ }
      }
      return session;
    },

    /** Sign a session that was never kept out on the server (best effort; e.g. a sign-in abandoned half-way). */
    async discardSession(unused) {
      if (!unused?.accessToken || unused.accessToken === session?.accessToken) return;
      try {
        await request("/auth/v1/logout?scope=local", { method: "POST", token: unused.accessToken });
      } catch { /* it expires on its own */ }
    },

    /**
     * Change the signed-in user (PUT /user), e.g. { password } after a recovery link. The session keeps its tokens
     * (a password change does not end it) and gets the updated user.
     */
    async updateUser(attributes) {
      const json = await authed("/auth/v1/user", { method: "PUT", body: attributes });
      const user = slimUser(json);
      if (user && session) setSession({ ...session, user });
      return user;
    },

    /** Sign out on this device. The local session is dropped even when the server cannot be reached. */
    async signOut() {
      const token = session?.accessToken;
      setSession(null);
      if (!token) return;
      try {
        await request("/auth/v1/logout?scope=local", { method: "POST", token });
      } catch { /* the tokens expire on their own */ }
    },

    /**
     * INSERT rows. onConflict + ignoreDuplicates → ON CONFLICT DO NOTHING (the first result is kept);
     * onConflict + merge → ON CONFLICT DO UPDATE of the given columns. Returns the rows when returning.
     */
    async insert(table, rows, { onConflict = null, ignoreDuplicates = false, merge = false, returning = false } = {}) {
      const prefer = [returning ? "return=representation" : "return=minimal"];
      if (ignoreDuplicates) prefer.push("resolution=ignore-duplicates");
      else if (merge) prefer.push("resolution=merge-duplicates");
      const suffix = onConflict ? `?${query({ on_conflict: onConflict })}` : "";
      return authed(`/rest/v1/${table}${suffix}`, { method: "POST", body: rows, headers: { Prefer: prefer.join(",") } });
    },

    /** SELECT with a PostgREST query string (e.g. "select=record_json&order=puzzle_date.desc"). */
    async select(table, queryString) {
      return authed(`/rest/v1/${table}?${queryString}`);
    },

    /** DELETE with a PostgREST filter (RLS limits it to the user's own rows). */
    async remove(table, queryString) {
      return authed(`/rest/v1/${table}?${queryString}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    },

    /** Call a database function. Signed out, it runs with the anon key (leaderboards are public). */
    async rpc(name, args = {}) {
      return authed(`/rest/v1/rpc/${name}`, { method: "POST", body: args }, { required: false });
    },
  };
}
