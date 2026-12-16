// SixUp engine — deterministic pseudo-random numbers (pure ES2022, no DOM, no storage).
//
// hashSeed: FNV-1a 32-bit over the UTF-8 bytes of the input, finished with the
// MurmurHash3 fmix32 avalanche step, so similar strings give unrelated seeds.
// mulberry32: small, fast 32-bit generator returning floats in [0, 1).

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const encoder = new TextEncoder();

/**
 * Deterministic unsigned 32-bit hash of a string or number (numbers are hashed as their
 * decimal string, so hashSeed(42) === hashSeed("42")).
 * @param {string|number} value
 * @returns {number} integer in [0, 2^32)
 */
export function hashSeed(value) {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new TypeError(`hashSeed expects a string or number, got ${typeof value}`);
  }
  let h = FNV_OFFSET;
  for (const byte of encoder.encode(String(value))) {
    h ^= byte;
    h = Math.imul(h, FNV_PRIME);
  }
  // fmix32 (MurmurHash3 finaliser)
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Mulberry32 generator.
 * @param {number} seed 32-bit seed (other numbers are truncated to 32 bits)
 * @returns {() => number} function returning floats in [0, 1)
 */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fisher–Yates shuffle into a new array (the input array is not changed).
 * @template T
 * @param {readonly T[]} array
 * @param {() => number} rng generator returning floats in [0, 1)
 * @returns {T[]}
 */
export function deterministicShuffle(array, rng) {
  const out = Array.from(array);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
