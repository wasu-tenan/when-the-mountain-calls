// A small seeded random number generator (mulberry32) plus the few helpers the pass
// generator uses. The same seed gives the same pass, the same quest, the same clue:
// that is what makes a run reproducible and the screenshots repeatable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  const next = createRandom(seed);
  return {
    next,
    /** Integer in [0, n). */
    int(n) { return Math.floor(next() * n); },
    /** Integer in [min, max] inclusive. */
    range(min, max) { return min + Math.floor(next() * (max - min + 1)); },
    /** One element of an array. */
    pick(list) { return list[Math.floor(next() * list.length)]; },
    /** True with probability p. */
    chance(p) { return next() < p; },
    /** A shuffled copy of an array. */
    shuffle(list) {
      const out = list.slice();
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        const t = out[i]; out[i] = out[j]; out[j] = t;
      }
      return out;
    },
  };
}
