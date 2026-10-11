import { describe, expect, it } from 'vitest';
import { createRng } from './rng';

const draw = (seed: number, count: number): number[] => {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => rng.next());
};

describe('createRng', () => {
  it('is deterministic for a given seed', () => {
    expect(draw(42, 20)).toEqual(draw(42, 20));
  });

  it('differs between seeds', () => {
    expect(draw(1, 20)).not.toEqual(draw(2, 20));
  });

  it('stays within bounds', () => {
    const rng = createRng(7);
    for (let i = 0; i < 1000; i++) {
      const n = rng.int(5);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(5);
    }
  });
});
