import { describe, expect, it } from 'vitest';
import { createGame } from '../core/game';
import { box, noRules, reservedFor } from '../core/testing';
import type { Color, ContainerSpec, GameState, Level, Rules } from '../core/types';
import { tensionOf } from './tension';

// Cast, so that fields the level gains later need not be listed here: tension only reads the
// belt, the containers and the rules.
const game = (containers: ContainerSpec[], beltSize: number, rules: Partial<Rules> = {}): GameState =>
  createGame({ seed: 1, beltSize, rules: { ...noRules, ...rules }, order: [], containers, bridge: null } as Level);

/** Puts a block on the belt, as if it had already travelled that far. */
const ride = (state: GameState, cell: number, color: Color, travelled = 1): void => {
  state.belt[cell] = { kind: 'block', id: state.nextId++, color, travelled };
};

/** Containers that take only color 0, so other colors ride with nowhere to go. */
const onlyZero = (): ContainerSpec[] => [
  box(0, [0, 0], { capacity: 4, goal: reservedFor(0, 4) }),
  box(5, [1, 2], { capacity: 2 }),
];

describe('tensionOf', () => {
  it('is 0 on an empty belt with nothing at stake', () => {
    expect(tensionOf(game(onlyZero(), 10, { maxLaps: 4 }))).toBe(0);
    expect(tensionOf(game(onlyZero(), 10, { beltLimit: 3 }))).toBe(0);
  });

  it('stays low for a few fresh blocks that have somewhere to go', () => {
    const state = game(onlyZero(), 10, { maxLaps: 4 });
    ride(state, 3, 0);
    ride(state, 7, 0);
    expect(tensionOf(state)).toBeLessThan(0.15);
  });

  it('rises as the belt fills against what it may carry', () => {
    const loose = game(onlyZero(), 10);
    ride(loose, 3, 0);
    const limited = game(onlyZero(), 10, { beltLimit: 3 });
    ride(limited, 3, 0);
    ride(limited, 4, 0);
    expect(tensionOf(limited)).toBeGreaterThan(tensionOf(loose) + 0.3);
  });

  it('rises with blocks that no container would take', () => {
    const sortable = game(onlyZero(), 12);
    const stuck = game(onlyZero(), 12);
    for (const cell of [2, 4, 6, 8]) {
      ride(sortable, cell, 0);
      ride(stuck, cell, 3);
    }
    expect(tensionOf(stuck)).toBeGreaterThan(tensionOf(sortable) + 0.1);
  });

  it('is decided by the block closest to its lap limit, and nears 1 at the very end', () => {
    const fresh = game(onlyZero(), 10, { maxLaps: 4 });
    ride(fresh, 3, 0, 1);
    const lastLap = game(onlyZero(), 10, { maxLaps: 4 });
    ride(lastLap, 3, 0, 1);
    ride(lastLap, 6, 0, 32);
    const end = game(onlyZero(), 10, { maxLaps: 4 });
    ride(end, 3, 0, 1);
    ride(end, 6, 0, 39);
    expect(tensionOf(lastLap)).toBeGreaterThan(tensionOf(fresh) + 0.3);
    expect(tensionOf(end)).toBeGreaterThan(0.9);
  });

  it('is high when no pick fits and stays within 0 and 1', () => {
    const state = game(onlyZero(), 4, { maxLaps: 2 });
    for (const cell of [0, 1, 2, 3]) ride(state, cell, 3, 6);
    const tension = tensionOf(state);
    expect(tension).toBeGreaterThan(0.9);
    expect(tension).toBeLessThanOrEqual(1);
  });
});
