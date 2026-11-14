import { describe, expect, it } from 'vitest';
import { fewestPicks, playout, rankByDifficulty, rate } from './bot';
import { generateLevel, type GeneratorParams } from './generator';
import { box, noRules, reservedFor } from './testing';
import type { ContainerSpec, Level, Rules } from './types';

const level = (containers: ContainerSpec[], rules: Partial<Rules> = {}): Level => ({
  beltSize: 6,
  rules: { ...noRules, ...rules },
  order: [],
  containers,
  bridge: null,
});

const params: GeneratorParams = {
  colors: 5,
  capacity: 4,
  emptyContainers: 2,
  coloredRatio: 0.3,
  beltSize: 10,
  variedSizes: false,
  sequences: 0,
  keyLocks: 0,
  hiddenRatio: 0,
  bridge: false,
};

describe('playout', () => {
  const swap = level([box(0, [0, 1]), box(2, [1, 0]), box(4, [], { capacity: 2 })]);

  it('plays the same game again for the same seed', () => {
    expect(playout(swap, 'random', 7)).toEqual(playout(swap, 'random', 7));
  });

  it('wins a small level', () => {
    expect(playout(swap, 'greedy', 1).won).toBe(true);
  });

  it('cannot win a level with no winning position', () => {
    // The reserved container needs two blocks of a color that only has one.
    const stuck = level([box(0, [0, 1]), box(2, [], { goal: reservedFor(1, 2) })]);
    expect(playout(stuck, 'greedy', 1).won).toBe(false);
    expect(playout(stuck, 'planner', 1).won).toBe(false);
  });

  it('plans its way through a level in fewer picks than a careless player', () => {
    const generated = generateLevel(3, params, { ...noRules, maxLaps: 4 });
    const planned = playout(generated, 'planner', 1);
    const careless = playout(generated, 'greedy', 1);
    expect(planned.won).toBe(true);
    if (careless.won) expect(planned.picks).toBeLessThanOrEqual(careless.picks);
  });
});

describe('the machine controls', () => {
  it('reverses the belt when that saves picks', () => {
    // Both blocks belong just behind their container. Clockwise, each lands in a spare container
    // first and has to be picked again; the other way round, each goes straight home.
    const containers = [
      box(2, [0, 1]),
      box(1, [], { goal: reservedFor(0, 1) }),
      box(0, [], { goal: reservedFor(1, 1) }),
      box(3, [], { capacity: 2 }),
      box(4, [], { capacity: 2 }),
    ];
    expect(fewestPicks(level(containers), 8)).toBe(4);
    expect(fewestPicks(level(containers, { reversible: true }), 8)).toBe(2);
  });

  it('plays levels with a bridge', () => {
    const generated = generateLevel(3, { ...params, bridge: true }, { ...noRules, maxLaps: 4 });
    expect(playout(generated, 'planner', 1).won).toBe(true);
  });
});

describe('rate', () => {
  it('is the same every time for the same level', () => {
    const generated = generateLevel(3, params, { ...noRules, maxLaps: 4 });
    expect(rate(generated)).toEqual(rate(generated));
  });

  it('finds no win where there is none', () => {
    const rating = rate(level([box(0, [0, 1]), box(2, [], { goal: reservedFor(1, 2) })]));
    expect(rating).toMatchObject({ winnable: false, fewestPicks: null, difficulty: 1, grade: 'noWin' });
  });

  it('finds levels harder once a block may only ride the belt for a few laps', () => {
    const average = (rules: Partial<Rules>): number => {
      const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
      const total = seeds.reduce(
        (sum, seed) => sum + rate(generateLevel(seed, params, { ...noRules, ...rules })).difficulty,
        0,
      );
      return total / seeds.length;
    };
    expect(average({ maxLaps: 4 })).toBeGreaterThan(average({}));
  });
});

describe('rankByDifficulty', () => {
  it('keeps the winnable levels, easiest first', () => {
    const rules = { ...noRules, maxLaps: 4 };
    const ranked = rankByDifficulty([1, 2, 3, 4, 5, 6], (seed) =>
      generateLevel(seed, { ...params, emptyContainers: 1 }, rules),
    );
    expect(ranked.every(({ rating }) => rating.winnable)).toBe(true);
    const difficulties = ranked.map(({ rating }) => rating.difficulty);
    expect(difficulties).toEqual([...difficulties].sort((a, b) => a - b));
  });
});
