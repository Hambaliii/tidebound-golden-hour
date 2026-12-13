// Tidebound: Golden Hour Fishing — seeded pseudo-random generator.
//
// The whole simulation draws randomness through this module instead of
// Math.random, so a run is reproducible from its seed: the same seed
// always rolls the same weather, bites, species, and weights. That
// makes balance testing and bug reports deterministic.

/**
 * Create a mulberry32-style generator from a numeric seed.
 *
 * mulberry32 is a tiny 32-bit generator with good-enough distribution
 * for game rolls and a period of 2^32. Each call advances the internal
 * state by a fixed odd increment, then scrambles it with multiply-xor
 * shifts so successive values look unrelated.
 *
 * @param {number} seed Any number; it is folded to an unsigned 32-bit int.
 * @returns {{next: function, range: function, int: function,
 *            pick: function, chance: function}}
 */
export function createRandom(seed) {
  // Fold the seed into an unsigned 32-bit integer state.
  let state = (seed >>> 0) || 0x9e3779b9;

  /** Next float in [0, 1). The core mulberry32 step. */
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Float in [a, b). Used for timers, weights, and particle spreads. */
  function range(a, b) {
    return a + next() * (b - a);
  }

  /** Integer in [a, b], both ends inclusive. */
  function int(a, b) {
    const lo = Math.ceil(a);
    const hi = Math.floor(b);
    return lo + Math.floor(next() * (hi - lo + 1));
  }

  /** One uniformly chosen element of a non-empty array. */
  function pick(array) {
    if (!array || array.length === 0) return undefined;
    return array[Math.floor(next() * array.length)];
  }

  /** True with probability p (clamped to [0, 1]). */
  function chance(p) {
    const probability = Math.max(0, Math.min(1, p));
    return next() < probability;
  }

  return { next, range, int, pick, chance };
}
