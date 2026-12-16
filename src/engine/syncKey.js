// SixUp engine — anonymous cross-device recovery code "SIXUP-XXXX-XXXX".
// Pure ES2022: no DOM, no storage, no network.

/** 31 symbols: A–Z and 2–9 without the look-alikes 0, O, 1, I and L. */
export const SYNC_KEY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const SYNC_KEY_PREFIX = "SIXUP";
export const SYNC_KEY_PATTERN = new RegExp(`^${SYNC_KEY_PREFIX}-[${SYNC_KEY_ALPHABET}]{4}-[${SYNC_KEY_ALPHABET}]{4}$`);
const BODY_LENGTH = 8;
// Largest multiple of 31 that fits in a byte: bytes >= 248 are rejected (no modulo bias).
const ACCEPT_BELOW = 256 - (256 % SYNC_KEY_ALPHABET.length);

function defaultRandomBytes(length) {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) throw new Error("crypto.getRandomValues is not available");
  return cryptoApi.getRandomValues(new Uint8Array(length));
}

/**
 * A new random recovery code, e.g. "SIXUP-7KQM-X2HD" (31^8 ≈ 8.5 × 10^11 codes).
 * @param {(length: number) => Uint8Array|number[]} [randomBytesFn] source of random bytes (tests)
 */
export function generateSyncKey(randomBytesFn = defaultRandomBytes) {
  let body = "";
  for (let rounds = 0; body.length < BODY_LENGTH; rounds += 1) {
    if (rounds > 1000) throw new Error("random byte source keeps returning rejected bytes");
    for (const byte of randomBytesFn(BODY_LENGTH * 2)) {
      if (!Number.isInteger(byte) || byte < 0 || byte > 255) throw new TypeError("random bytes must be 0..255");
      if (byte < ACCEPT_BELOW) body += SYNC_KEY_ALPHABET[byte % SYNC_KEY_ALPHABET.length];
      if (body.length === BODY_LENGTH) break;
    }
  }
  return `${SYNC_KEY_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
}

/**
 * Canonical "SIXUP-XXXX-XXXX" or null. Tolerates spaces, lower case, missing or extra dashes and a
 * missing "SIXUP" prefix; look-alike characters (0, O, 1, I, L) are rejected, not guessed.
 * @param {unknown} input
 */
export function normalizeSyncKey(input) {
  if (typeof input !== "string") return null;
  let compact = input.toUpperCase().replace(/[\s\-_]+/g, "");
  if (compact.length === SYNC_KEY_PREFIX.length + BODY_LENGTH && compact.startsWith(SYNC_KEY_PREFIX)) {
    compact = compact.slice(SYNC_KEY_PREFIX.length);
  }
  if (compact.length !== BODY_LENGTH || ![...compact].every((ch) => SYNC_KEY_ALPHABET.includes(ch))) return null;
  return `${SYNC_KEY_PREFIX}-${compact.slice(0, 4)}-${compact.slice(4)}`;
}

/** True when normalizeSyncKey(input) gives a code. */
export function isValidSyncKey(input) {
  return normalizeSyncKey(input) !== null;
}
