/** Seeded random number generator (mulberry32). The core never uses Math.random. */
export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [0, max). */
  int(max: number): number;
}

/**
 * One draw from a generator kept as a plain number, for state that must stay plain data: the
 * float drawn, in [0, 1), and the number to keep for the next draw.
 */
export function drawFrom(state: number): { value: number; state: number } {
  const a = ((state >>> 0) + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: a };
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    const drawn = drawFrom(a);
    a = drawn.state;
    return drawn.value;
  };
  return { next, int: (max) => Math.floor(next() * max) };
}
