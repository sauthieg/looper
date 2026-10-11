import { describe, expect, it } from 'vitest';
import { canPick, createGame, pick, tick } from './game';
import { noRules } from './testing';
import { keyColor, type Color, type ContainerSpec, type GameState, type Level, type Rules } from './types';

const level = (
  containers: ContainerSpec[],
  beltSize = 6,
  rules: Partial<Rules> = {},
  order: Color[] = [],
): Level => ({ beltSize, rules: { ...noRules, ...rules }, order, containers });

const box = (
  cell: number,
  blocks: Color[],
  capacity = Math.max(blocks.length, 1),
  over: Partial<ContainerSpec> = {},
): ContainerSpec => ({ cell, blocks, capacity, color: null, pattern: null, lock: null, opensWith: null, hidesKey: null, ...over });

const colors = (state: GameState): (Color | null)[] => state.belt.map((b) => b?.color ?? null);

const place = (state: GameState, cell: number, color: Color, travelled = 0): void => {
  state.belt[cell] = { id: state.nextId++, color, fresh: false, travelled };
};

const ticks = (state: GameState, count: number): void => {
  for (let i = 0; i < count; i++) tick(state);
};

describe('pick', () => {
  it('requires enough room on the belt for the whole group', () => {
    const state = createGame(level([box(0, [0, 1, 2, 3])], 3));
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

  it('takes blocks from the top and counts one pick per group', () => {
    const state = createGame(level([box(0, [0, 1, 2, 3])]));
    pick(state, 0, 2);
    expect(state.containers[0]?.blocks).toEqual([0, 1]);
    expect(state.containers[0]?.leaving.map((b) => b.color)).toEqual([3, 2]);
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

  it('inserts a group as contiguous blocks, top block leading', () => {
    const state = createGame(level([box(0, [9, 0, 1, 2])]));
    pick(state, 0, 3);
    ticks(state, 3);
    expect(colors(state)).toEqual([0, 1, 2, null, null, null]);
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
    const state = createGame(level([box(2, [1, 1], 3)]));
    pick(state, 0, 1);
    ticks(state, 2);
    expect(state.containers[0]?.blocks).toEqual([1]);
    expect(colors(state)).toEqual([null, null, null, 1, null, null]);
    ticks(state, 6);
    expect(state.containers[0]?.blocks).toEqual([1, 1]);
    expect(colors(state).every((c) => c === null)).toBe(true);
  });

  it('sorts a block into a container whose top block matches and lets others through', () => {
    const state = createGame(level([box(0, [9, 2, 1]), box(2, [1], 2)]));
    pick(state, 0, 2);
    ticks(state, 5);
    expect(state.containers[1]?.blocks).toEqual([1, 1]);
    expect(colors(state)).toEqual([null, null, null, 2, null, null]);
  });

  it('lets the first color claim an empty container', () => {
    const state = createGame(level([box(0, [9, 2, 1]), box(2, [], 2)]));
    pick(state, 0, 2);
    ticks(state, 12);
    expect(state.containers[1]?.blocks).toEqual([1]);
    expect(colors(state).filter((c) => c !== null)).toEqual([2]);
  });
});

describe('status', () => {
  it('is not won while a full container is mixed', () => {
    const state = createGame(level([box(0, [0, 1]), box(3, [1, 0]), box(5, [], 2)]));
    expect(state.status).toBe('playing');
  });

  it('is won when every container is empty or full of one color', () => {
    const state = createGame(level([box(0, [0, 1]), box(3, [1, 0]), box(5, [], 2)]));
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
    expect(state.status).toBe('lost');
  });

  it('keeps playing while a block on a full belt can still be sorted', () => {
    const state = createGame(level([box(0, [1, 0, 0]), box(1, [0], 3)], 2));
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
    expect(state.status).toBe('lost');
    expect(state.expired).toBe(true);
  });

  it('lap limit: still sorts a block arriving at the end of its last lap', () => {
    const state = createGame(level([box(2, [1, 1], 3)], 6, { maxLaps: 1 }));
    pick(state, 0, 1);
    ticks(state, 8);
    expect(state.containers[0]?.blocks).toEqual([1, 1]);
    expect(state.status).toBe('playing');
  });

  it('belt limit: caps the blocks on the belt below its number of cells', () => {
    const state = createGame(level([box(0, [0, 1, 2, 3])], 6, { beltLimit: 2 }));
    expect(canPick(state, 0, 3)).toBe(false);
    expect(pick(state, 0, 2)).toBe(true);
    expect(canPick(state, 0, 1)).toBe(false);
  });

  it('same-color picks: a group may not mix colors', () => {
    const state = createGame(level([box(0, [0, 1, 1])], 6, { sameColorPicks: true }));
    expect(canPick(state, 0, 2)).toBe(true);
    expect(canPick(state, 0, 3)).toBe(false);
  });

  it('hidden blocks: never the top one, and a block shows once it is uncovered', () => {
    const state = createGame(level([box(0, [0, 1, 2])], 6, { hiddenRatio: 1 }));
    expect(state.containers[0]?.hidden).toEqual([true, true, false]);
    pick(state, 0, 1);
    expect(state.containers[0]?.hidden).toEqual([true, false]);
    expect(createGame(level([box(0, [0, 1, 2])])).containers[0]?.hidden).toEqual([false, false, false]);
  });

  it('hidden blocks: hides the wanted share, the same blocks on every start', () => {
    const containers = [box(0, [0, 1, 2, 3, 4, 5]), box(2, [0, 1, 2, 3, 4, 5])];
    const hidden = (): boolean[] =>
      createGame(level(containers, 6, { hiddenRatio: 0.3 })).containers.flatMap((c) => c.hidden);
    // 10 blocks are not on top: 30% of them is 3.
    expect(hidden().filter(Boolean)).toHaveLength(3);
    expect(hidden()).toEqual(hidden());
  });

  it('fill order: the block completing a reserved container rides until its turn', () => {
    // The first container is reserved for a color that never shows up, so it takes nothing back.
    const containers = [
      box(0, [0, 1], 2, { color: 7 }),
      box(2, [0], 2, { color: 0 }),
      box(4, [1], 2, { color: 1 }),
    ];
    const state = createGame(level(containers, 6, { fillOrder: true }, [0, 1]));
    pick(state, 0, 1);
    ticks(state, 12);
    expect(state.containers[2]?.blocks).toEqual([1]);

    pick(state, 0, 1);
    ticks(state, 14);
    expect(state.containers.map((c) => c.blocks)).toEqual([[], [0, 0], [1, 1]]);
  });

  it('neighbor lock: opens when a container next to it is filled', () => {
    const containers = [box(0, [0], 2), box(1, [], 2, { lock: 'neighbor' }), box(4, [1, 0])];
    const state = createGame(level(containers));
    expect(canPick(state, 1, 1)).toBe(false);
    pick(state, 2, 1);
    ticks(state, 6);
    expect(state.containers[0]?.blocks).toEqual([0, 0]);
    expect(state.containers[1]?.lock).toBeNull();

    pick(state, 2, 1);
    ticks(state, 6);
    expect(state.containers[1]?.blocks).toEqual([1]);
  });

  it('key lock: emptying the container that hides the key releases it, and it opens its own lock only', () => {
    const containers = [
      box(0, [5], 2, { hidesKey: 1 }),
      box(2, [], 1),
      box(3, [], 1, { lock: 'key', opensWith: 0 }),
      box(4, [], 1, { lock: 'key', opensWith: 1 }),
    ];
    const state = createGame(level(containers));
    pick(state, 0, 1);
    expect(state.containers[0]?.leaving.map((b) => b.color)).toEqual([5, keyColor(1)]);
    ticks(state, 10);
    expect(state.containers.map((c) => c.lock)).toEqual([null, null, 'key', null]);
    expect(state.containers.map((c) => c.blocks)).toEqual([[], [5], [], []]);
    expect(state.status).toBe('won');
  });

  it('color sequences: a container is rebuilt in its expected order', () => {
    // [0, 1] has to become [1, 0]: both blocks go out, and only come back in the right order.
    const state = createGame(level([box(0, [0, 1], 2, { pattern: [1, 0] })]));
    pick(state, 0, 2);
    ticks(state, 20);
    expect(state.containers.map((c) => c.blocks)).toEqual([[1, 0]]);
    expect(state.status).toBe('won');
  });

  it('locks: the blocks behind a lock stay hidden until it opens', () => {
    const containers = [box(0, [0], 2), box(1, [2, 3], 2, { lock: 'neighbor' }), box(4, [1, 0])];
    const state = createGame(level(containers));
    expect(state.containers[1]?.hidden).toEqual([true, true]);
    pick(state, 2, 1);
    ticks(state, 6);
    expect(state.containers[1]?.lock).toBeNull();
    expect(state.containers[1]?.hidden).toEqual([false, false]);
  });

  it('surprise dump: empties a filled container back onto the belt', () => {
    const state = createGame(level([box(0, [1, 1]), box(3, [2], 2)], 6, { surpriseEvery: 3 }));
    ticks(state, 3);
    expect(state.containers[0]?.blocks).toEqual([]);
    const leaving = state.containers[0]?.leaving.length ?? 0;
    expect(leaving + colors(state).filter((c) => c === 1).length).toBe(2);
    expect(state.picks).toBe(0);
  });
});
