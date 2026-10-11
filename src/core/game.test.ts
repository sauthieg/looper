import { describe, expect, it } from 'vitest';
import { canPick, createGame, pick, tick } from './game';
import { box, noRules, reservedFor } from './testing';
import type { Color, ContainerSpec, GameState, Level, Rules } from './types';

const level = (
  containers: ContainerSpec[],
  beltSize = 6,
  rules: Partial<Rules> = {},
  order: number[] = [],
): Level => ({ beltSize, rules: { ...noRules, ...rules }, order, containers });

/** The belt as colors, keys showing as 'key'. */
const colors = (state: GameState): (Color | 'key' | null)[] =>
  state.belt.map((item) => (item === null ? null : item.kind === 'key' ? 'key' : item.color));

const leaving = (state: GameState, container: number): (Color | 'key')[] =>
  (state.containers[container]?.leaving ?? []).map((item) => (item.kind === 'key' ? 'key' : item.color));

/** Puts a block on the belt as if it had already travelled, so it is no longer next to where it came from. */
const place = (state: GameState, cell: number, color: Color, travelled = 1): void => {
  state.belt[cell] = { kind: 'block', id: state.nextId++, color, travelled };
};

const ticks = (state: GameState, count: number): void => {
  for (let i = 0; i < count; i++) tick(state);
};

describe('pick', () => {
  it('requires enough room on the belt for the whole group', () => {
    const state = createGame(level([box(0, [5, 5, 5, 5], { capacity: 5 })], 3));
    expect(canPick(state, 0, 3)).toBe(true);
    expect(canPick(state, 0, 4)).toBe(false);
    expect(pick(state, 0, 2)).toBe(true);
    // Leaving blocks already claim their cells.
    expect(canPick(state, 0, 2)).toBe(false);
    expect(canPick(state, 0, 1)).toBe(true);
  });

  it('rejects counts outside the container', () => {
    const state = createGame(level([box(0, [0, 1])]));
    expect(canPick(state, 0, 0)).toBe(false);
    expect(canPick(state, 0, 3)).toBe(false);
    expect(canPick(state, 1, 1)).toBe(false);
  });

  it('may not mix colors: the top block, alone or with the same color directly under it', () => {
    const state = createGame(level([box(0, [1, 0, 1, 1])]));
    expect(canPick(state, 0, 1)).toBe(true);
    expect(canPick(state, 0, 2)).toBe(true);
    expect(canPick(state, 0, 3)).toBe(false);
    expect(canPick(state, 0, 4)).toBe(false);
  });

  it('takes blocks from the top and counts one pick per group', () => {
    const state = createGame(level([box(0, [0, 1, 3, 3])]));
    pick(state, 0, 2);
    expect(state.containers[0]?.blocks).toEqual([0, 1]);
    expect(leaving(state, 0)).toEqual([3, 3]);
    expect(state.picks).toBe(1);
  });
});

describe('tick', () => {
  it('lets a block in at its container cell, then moves it one cell per tick', () => {
    const state = createGame(level([box(2, [0, 1])]));
    pick(state, 0, 1);
    tick(state);
    expect(colors(state)).toEqual([null, null, 1, null, null, null]);
    tick(state);
    expect(colors(state)).toEqual([null, null, null, 1, null, null]);
  });

  it('inserts a group as contiguous blocks', () => {
    const state = createGame(level([box(0, [9, 1, 1, 1])]));
    pick(state, 0, 3);
    ticks(state, 3);
    expect(colors(state)).toEqual([1, 1, 1, null, null, null]);
  });

  it('holds back arriving blocks until the whole group is on the belt', () => {
    const state = createGame(level([box(0, [9, 1, 1])]));
    place(state, 4, 7);
    place(state, 5, 8);
    pick(state, 0, 2);

    tick(state);
    expect(colors(state)).toEqual([1, null, null, null, 7, 8]);
    tick(state);
    expect(colors(state)).toEqual([1, 1, null, null, 7, 8]);
    // Group fully placed: the held blocks follow it.
    tick(state);
    expect(colors(state)).toEqual([8, 1, 1, null, null, 7]);
  });

  it('rotates a full belt', () => {
    const state = createGame(level([box(0, [9])], 3));
    place(state, 0, 0);
    place(state, 1, 1);
    place(state, 2, 2);
    tick(state);
    expect(colors(state)).toEqual([2, 0, 1]);
  });

  it('does not put a block straight back, but takes it after a lap', () => {
    const state = createGame(level([box(2, [1, 1], { capacity: 3 })]));
    pick(state, 0, 1);
    ticks(state, 2);
    expect(state.containers[0]?.blocks).toEqual([1]);
    expect(colors(state)).toEqual([null, null, null, 1, null, null]);
    ticks(state, 6);
    expect(state.containers[0]?.blocks).toEqual([1, 1]);
    expect(colors(state).every((c) => c === null)).toBe(true);
  });

  it('sorts a block into a container whose top block matches and lets others through', () => {
    const state = createGame(level([box(0, [9, 2, 1]), box(2, [1], { capacity: 2 })]));
    pick(state, 0, 1);
    tick(state);
    pick(state, 0, 1);
    ticks(state, 4);
    expect(state.containers[1]?.blocks).toEqual([1, 1]);
    expect(colors(state)).toEqual([null, null, null, 2, null, null]);
  });

  it('lets the first color claim an empty container', () => {
    const state = createGame(level([box(0, [9, 2, 1]), box(2, [], { capacity: 2 })]));
    pick(state, 0, 1);
    tick(state);
    pick(state, 0, 1);
    ticks(state, 11);
    expect(state.containers[1]?.blocks).toEqual([1]);
    expect(colors(state).filter((c) => c !== null)).toEqual([2]);
  });
});

describe('status', () => {
  it('is not won while a full container is mixed', () => {
    const state = createGame(level([box(0, [0, 1]), box(3, [1, 0]), box(5, [], { capacity: 2 })]));
    expect(state.status).toBe('playing');
  });

  it('is won when every container is empty or full of one color', () => {
    const state = createGame(level([box(0, [0, 1]), box(3, [1, 0]), box(5, [], { capacity: 2 })]));
    pick(state, 0, 1);
    ticks(state, 8);
    pick(state, 1, 1);
    ticks(state, 8);
    pick(state, 1, 1);
    ticks(state, 8);
    expect(state.containers.map((c) => c.blocks)).toEqual([[0, 0], [], [1, 1]]);
    expect(state.status).toBe('won');
  });

  it('is lost when the belt is full and nothing can be sorted', () => {
    const state = createGame(level([box(0, [0, 1, 1]), box(1, [0, 0])], 2));
    pick(state, 0, 2);
    expect(state.status).toBe('jammed');
  });

  it('keeps playing while a block on a full belt can still be sorted', () => {
    const state = createGame(level([box(0, [1, 0, 0]), box(1, [0], { capacity: 3 })], 2));
    pick(state, 0, 2);
    expect(state.status).toBe('playing');
  });
});

describe('optional rules', () => {
  it('lap limit: loses when a block uses up its laps without being sorted', () => {
    const state = createGame(level([box(2, [1, 0])], 6, { maxLaps: 1 }));
    pick(state, 0, 1);
    ticks(state, 7);
    expect(state.status).toBe('playing');
    tick(state);
    expect(state.status).toBe('outOfLaps');
  });

  it('lap limit: still sorts a block arriving at the end of its last lap', () => {
    const state = createGame(level([box(2, [1, 1], { capacity: 3 })], 6, { maxLaps: 1 }));
    pick(state, 0, 1);
    ticks(state, 8);
    expect(state.containers[0]?.blocks).toEqual([1, 1]);
    expect(state.status).toBe('playing');
  });

  it('belt limit: caps the blocks on the belt below its number of cells', () => {
    const state = createGame(level([box(0, [5, 5, 5, 5], { capacity: 5 })], 6, { beltLimit: 2 }));
    expect(canPick(state, 0, 3)).toBe(false);
    expect(pick(state, 0, 2)).toBe(true);
    expect(canPick(state, 0, 1)).toBe(false);
  });

  it('hidden blocks: a block shows once it is uncovered', () => {
    const state = createGame(level([box(0, [0, 1, 2], { hidden: [true, true, false] })]));
    expect(state.containers[0]?.hidden).toEqual([true, true, false]);
    pick(state, 0, 1);
    expect(state.containers[0]?.hidden).toEqual([true, false]);
  });

  it('fill order: the block completing a reserved container rides until its turn', () => {
    // The first container is reserved for a color that never shows up, so it takes nothing back.
    const containers = [
      box(0, [0, 1], { capacity: 2, goal: reservedFor(7, 2) }),
      box(2, [0], { capacity: 2, goal: reservedFor(0, 2) }),
      box(4, [1], { capacity: 2, goal: reservedFor(1, 2) }),
    ];
    const state = createGame(level(containers, 6, { fillOrder: true }, [1, 2]));
    pick(state, 0, 1);
    ticks(state, 12);
    expect(state.containers[2]?.blocks).toEqual([1]);

    pick(state, 0, 1);
    ticks(state, 14);
    expect(state.containers.map((c) => c.blocks)).toEqual([[], [0, 0], [1, 1]]);
  });

  it('key lock: emptying the container that hides the key releases it, and it opens its own lock only', () => {
    const containers = [
      box(0, [5], { capacity: 2, key: 1 }),
      box(2, [], { capacity: 1 }),
      box(3, [], { capacity: 1, lock: 0 }),
      box(4, [], { capacity: 1, lock: 1 }),
    ];
    const state = createGame(level(containers));
    pick(state, 0, 1);
    expect(leaving(state, 0)).toEqual([5, 'key']);
    ticks(state, 10);
    expect(state.containers.map((c) => c.lock)).toEqual([null, null, 0, null]);
    expect(state.containers.map((c) => c.blocks)).toEqual([[], [5], [], []]);
    expect(state.status).toBe('won');
  });

  it('color sequences: a container is rebuilt in its expected order', () => {
    // [0, 1] has to become [1, 0]: both blocks go out, and only come back in the right order.
    const state = createGame(level([box(0, [0, 1], { capacity: 2, goal: [1, 0] })]));
    pick(state, 0, 1);
    tick(state);
    pick(state, 0, 1);
    ticks(state, 20);
    expect(state.containers.map((c) => c.blocks)).toEqual([[1, 0]]);
    expect(state.status).toBe('won');
  });

  it('key lock: the blocks behind a lock stay hidden until it opens', () => {
    const containers = [box(0, [5], { capacity: 2, key: 0 }), box(2, [], { capacity: 1 }), box(4, [2, 3], { capacity: 2, lock: 0 })];
    const state = createGame(level(containers));
    expect(state.containers[2]?.hidden).toEqual([true, true]);
    expect(canPick(state, 2, 1)).toBe(false);
    pick(state, 0, 1);
    ticks(state, 10);
    expect(state.containers[2]?.lock).toBeNull();
    expect(state.containers[2]?.hidden).toEqual([false, false]);
  });

  it('surprise dump: empties a filled container back onto the belt', () => {
    const state = createGame(level([box(0, [1, 1]), box(3, [2], { capacity: 2 })], 6, { surpriseEvery: 3 }));
    ticks(state, 3);
    expect(state.containers[0]?.blocks).toEqual([]);
    expect(leaving(state, 0).length + colors(state).filter((c) => c === 1).length).toBe(2);
    expect(state.picks).toBe(0);
  });
});
