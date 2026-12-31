import { describe, expect, it } from 'vitest';
import { canPick, createGame, pick, tick } from './game';
import { ANNOUNCE_STEPS, bridgeDownSteps, nextMachineEvent, upcomingBridge, upcomingReverse } from './rules';
import { box, noRules, reservedFor } from './testing';
import type { Color, ContainerSpec, GameState, Level, Rules } from './types';

const level = (
  containers: ContainerSpec[],
  beltSize = 6,
  rules: Partial<Rules> = {},
  order: number[] = [],
): Level => ({ seed: 0, beltSize, rules: { ...noRules, ...rules }, order, containers, bridge: null });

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

/** Turns the belt the other way at once, as the machine does when a reversal is due. */
const reverse = (state: GameState): void => {
  state.direction = state.direction > 0 ? -1 : 1;
};

/** Lowers or raises the bridge at once, as the machine does when that is due. */
const switchBridge = (state: GameState): void => {
  state.split = !state.split;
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

describe('a reversed belt', () => {
  const onBelt = (containers: ContainerSpec[], beltSize = 6): GameState => createGame(level(containers, beltSize));

  it('makes the blocks on the belt turn back', () => {
    const state = onBelt([box(0, [9, 8])]);
    place(state, 2, 5);
    tick(state);
    expect(colors(state)).toEqual([null, null, null, 5, null, null]);
    reverse(state);
    ticks(state, 2);
    expect(colors(state)).toEqual([null, 5, null, null, null, null]);
  });

  it('sends a pick the short way round to a container just behind', () => {
    // Clockwise, the block would meet the empty container first; the other way it finds its own color.
    const state = onBelt([box(1, [7, 1]), box(3, [], { capacity: 2 }), box(5, [1], { capacity: 2 })]);
    reverse(state);
    pick(state, 0, 1);
    ticks(state, 4);
    expect(state.containers[2]?.blocks).toEqual([1, 1]);
    expect(state.containers[1]?.blocks).toEqual([]);
  });

  it('holds back the block arriving from the new side while a group leaves', () => {
    const state = onBelt([box(2, [9, 1, 1])]);
    place(state, 3, 7);
    reverse(state);
    pick(state, 0, 2);
    tick(state);
    expect(colors(state)).toEqual([null, null, 1, 7, null, null]);
    tick(state);
    expect(colors(state)).toEqual([null, 1, 1, 7, null, null]);
    tick(state);
    expect(colors(state)).toEqual([1, 1, 7, null, null, null]);
  });

  it('keeps counting the cells travelled, whichever way they go', () => {
    const state = createGame(level([box(0, [9, 8])], 4, { maxLaps: 1 }));
    place(state, 1, 5);
    ticks(state, 2);
    reverse(state);
    ticks(state, 2);
    expect(state.status).toBe('outOfLaps');
  });
});

describe('the bridge', () => {
  /** Eight cells; closed, the bridge makes two loops: cells 4 to 7, and cells 0 to 3. */
  const bridged = (containers: ContainerSpec[], rules: Partial<Rules> = {}): GameState =>
    createGame({ ...level(containers, 8, rules), bridge: [3, 7] });

  it('keeps each block in its own loop while closed', () => {
    const state = bridged([box(0, [9, 8])]);
    place(state, 2, 1);
    place(state, 6, 2);
    switchBridge(state);
    ticks(state, 2);
    // Cell 3 leads back to cell 0, and cell 7 back to cell 4.
    expect(colors(state)).toEqual([1, null, null, null, 2, null, null, null]);
    ticks(state, 4);
    expect(colors(state)).toEqual([1, null, null, null, 2, null, null, null]);
  });

  it('lets blocks go all the way round again once opened', () => {
    const state = bridged([box(0, [9, 8])]);
    place(state, 3, 1);
    switchBridge(state);
    tick(state);
    expect(colors(state)[0]).toBe(1);
    switchBridge(state);
    ticks(state, 4);
    expect(colors(state)[4]).toBe(1);
  });

  it('keeps a block away from the containers of the other loop', () => {
    const state = bridged([box(1, [7, 1]), box(2, [], { capacity: 2 }), box(5, [1], { capacity: 2 })]);
    switchBridge(state);
    pick(state, 0, 1);
    ticks(state, 12);
    // Its own color waits in the other loop: it lands in the empty container of this one.
    expect(state.containers[1]?.blocks).toEqual([1]);
    expect(state.containers[2]?.blocks).toEqual([1]);
  });

  it('runs both loops the other way when the belt is reversed', () => {
    const state = bridged([box(0, [9, 8])]);
    place(state, 0, 1);
    place(state, 4, 2);
    switchBridge(state);
    reverse(state);
    tick(state);
    expect(colors(state)).toEqual([null, null, null, 1, null, null, null, 2]);
  });

  it('rotates a full loop on its own', () => {
    const state = bridged([box(0, [9, 8])]);
    [0, 1, 2, 3].forEach((cell) => place(state, cell, cell));
    place(state, 5, 9);
    switchBridge(state);
    tick(state);
    expect(colors(state)).toEqual([3, 0, 1, 2, null, null, 9, null]);
  });

  it('holds back the block coming over the bridge while a group leaves', () => {
    const state = bridged([box(0, [9, 1, 1])]);
    place(state, 3, 7);
    switchBridge(state);
    pick(state, 0, 2);
    ticks(state, 2);
    expect(colors(state).slice(0, 4)).toEqual([1, 1, null, 7]);
    tick(state);
    expect(colors(state).slice(0, 4)).toEqual([7, 1, 1, null]);
  });

  it('only lets out as many blocks as their own loop has room for', () => {
    const state = bridged([box(0, [9, 1, 1, 1], { capacity: 4 })]);
    place(state, 1, 7);
    place(state, 2, 7);
    switchBridge(state);
    // Four cells in this loop, two taken: room for two more, whatever the other loop holds.
    expect(canPick(state, 0, 3)).toBe(false);
    expect(canPick(state, 0, 2)).toBe(true);
  });
});

describe('the machine moving by itself', () => {
  /** Eight cells with a bridge, a few blocks to pick, and the machine moving about every `every` steps. */
  const machine = (rules: Partial<Rules>, seed = 3): Level => ({
    ...level([box(0, [9, 1, 1, 1], { capacity: 4 }), box(4, [], { capacity: 4 })], 8, { maxLaps: 0, ...rules }),
    seed,
    bridge: [3, 7],
  });
  /** Runs a game for a number of steps, picking one block whenever it can, and lists what the machine did. */
  const run = (lvl: Level, steps: number): string[] => {
    const state = createGame(lvl);
    const seen: string[] = [];
    for (let i = 0; i < steps; i++) {
      if (i % 9 === 0) pick(state, 0, 1);
      for (const event of tick(state)) {
        if (event.kind === 'reversed' || event.kind === 'bridgeDown' || event.kind === 'bridgeUp') {
          seen.push(`${state.ticks}:${event.kind}`);
        }
      }
    }
    return seen;
  };

  it('does nothing when the rules do not ask for it', () => {
    const state = createGame(machine({}));
    expect(nextMachineEvent(state)).toBeNull();
    expect(run(machine({}), 300)).toEqual([]);
  });

  it('moves at the same steps for the same level and picks, at other steps for another seed', () => {
    const rules = { reverseEvery: 30, bridgeEvery: 40 };
    const once = run(machine(rules), 400);
    expect(once.some((event) => event.endsWith('reversed'))).toBe(true);
    expect(once.some((event) => event.endsWith('bridgeDown'))).toBe(true);
    expect(run(machine(rules), 400)).toEqual(once);
    expect(run(machine(rules, 4), 400)).not.toEqual(once);
  });

  it('spaces its reversals between 0.7 and 1.3 times what the rule asks', () => {
    const steps = run(machine({ reverseEvery: 40 }), 2000).map((event) => Number(event.split(':')[0]));
    const gaps = steps.map((at, i) => at - (steps[i - 1] ?? 0));
    expect(gaps.length).toBeGreaterThan(30);
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(28);
      expect(gap).toBeLessThanOrEqual(52);
    }
  });

  it('announces its next move a few steps ahead, then makes it', () => {
    const state = createGame(machine({ reverseEvery: 30 }));
    const due = state.nextReverse;
    expect(upcomingReverse(state)).toEqual({ move: 'reverse', steps: due, announced: due <= ANNOUNCE_STEPS });
    ticks(state, due - ANNOUNCE_STEPS);
    expect(nextMachineEvent(state)).toEqual({ move: 'reverse', steps: ANNOUNCE_STEPS, announced: true });
    ticks(state, ANNOUNCE_STEPS - 1);
    expect(state.direction).toBe(1);
    expect(tick(state)).toContainEqual({ kind: 'reversed' });
    expect(state.direction).toBe(-1);
  });

  it('waits for picked blocks to finish entering before lowering the bridge', () => {
    const state = createGame(machine({ bridgeEvery: 20 }));
    ticks(state, state.nextBridge - 2);
    pick(state, 0, 3);
    ticks(state, 2);
    // Due now, but blocks are still entering: it waits, and says it is about to come down.
    expect(state.split).toBe(false);
    expect(state.containers[0]?.leaving.length).toBeGreaterThan(0);
    expect(upcomingBridge(state)).toMatchObject({ move: 'bridgeDown', steps: 1 });
    // It comes down in the very step the last of them gets onto the belt.
    while (!state.split) {
      expect(state.containers[0]?.leaving.length).toBeGreaterThan(0);
      tick(state);
    }
    expect(state.containers[0]?.leaving).toEqual([]);
  });

  it('raises the bridge again after a while, and lowers it again later', () => {
    const state = createGame(machine({ bridgeEvery: 20 }));
    ticks(state, state.nextBridge);
    expect(state.split).toBe(true);
    expect(upcomingBridge(state)).toMatchObject({ move: 'bridgeUp', steps: bridgeDownSteps(state) });
    ticks(state, bridgeDownSteps(state) - 1);
    expect(state.split).toBe(true);
    expect(tick(state)).toContainEqual({ kind: 'bridgeUp' });
    expect(state.split).toBe(false);
    expect(upcomingBridge(state)?.move).toBe('bridgeDown');
  });

  it('never moves once the game is over', () => {
    // Already sorted: the game is won from the start, and the machine stays still.
    const won = createGame({ ...level([box(0, [1, 1])], 8, { reverseEvery: 5, bridgeEvery: 5 }), bridge: [3, 7] });
    expect(won.status).toBe('won');
    expect(nextMachineEvent(won)).toBeNull();
    for (let i = 0; i < 30; i++) expect(tick(won)).toEqual([]);
    expect(won.direction).toBe(1);
    expect(won.split).toBe(false);
  });

  it('can be copied with the rest of the game', () => {
    const state = createGame(machine({ reverseEvery: 30, bridgeEvery: 40 }));
    const copy = structuredClone(state);
    ticks(state, 200);
    ticks(copy, 200);
    expect(copy).toEqual(state);
  });
});
