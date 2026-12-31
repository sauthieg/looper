import { describe, expect, it } from 'vitest';
import { createDemonstrator, playout, rankByDifficulty, rate } from './bot';
import { createGame } from './game';
import { generateLevel, type GeneratorParams } from './generator';
import { ANNOUNCE_STEPS } from './rules';
import { box, noRules, reservedFor } from './testing';
import type { ContainerSpec, Level, Rules } from './types';

const level = (containers: ContainerSpec[], rules: Partial<Rules> = {}, beltSize = 6): Level => ({
  seed: 0,
  beltSize,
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

describe('the machine moving by itself', () => {
  it('plays levels where the belt reverses and the bridge comes down', () => {
    const generated = generateLevel(3, { ...params, beltSize: 12 }, { ...noRules, maxLaps: 4, reverseEvery: 40, bridgeEvery: 50 });
    expect(generated.bridge).not.toBeNull();
    expect(playout(generated, 'planner', 1)).toEqual(playout(generated, 'planner', 1));
    expect(rate(generated).winnable).toBe(true);
  });

  it('does not foresee a move of the machine before it is announced', () => {
    const firstPick = (seed: number, reverseAt: number): number[][] => {
      const state = createGame(generateLevel(seed, params, { ...noRules, maxLaps: 4 }));
      state.nextReverse = reverseAt;
      createDemonstrator(1).play(state);
      return state.containers.map((c) => c.blocks);
    };
    // Just out of sight, a reversal changes nothing to what the player chooses.
    for (let seed = 1; seed <= 12; seed++) expect(firstPick(seed, ANNOUNCE_STEPS + 1)).toEqual(firstPick(seed, Infinity));
  });

  it('takes an announced move of the machine into account', () => {
    // Running on, block 2 goes straight into its container and block 1 into the spare one. Once
    // the belt reverses, block 1 goes straight home instead, and block 2 into the spare one.
    const containers = [
      box(2, [1]),
      box(1, [], { goal: reservedFor(1, 1) }),
      box(3, [], { capacity: 2 }),
      box(5, [2]),
      box(6, [], { goal: reservedFor(2, 1) }),
    ];
    const firstPick = (reverseAt: number): number => {
      const state = createGame(level(containers, {}, 8));
      state.nextReverse = reverseAt;
      createDemonstrator(1).play(state);
      return state.containers.findIndex((c) => c.leaving.length > 0);
    };
    expect(firstPick(Infinity)).toBe(3);
    expect(firstPick(1)).toBe(0);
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

  // Many whole games: a slow machine needs more than the usual few seconds.
  it('finds levels harder once a block may only ride the belt for a few laps', { timeout: 60_000 }, () => {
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
