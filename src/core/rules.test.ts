import { describe, expect, it } from 'vitest';
import { createGame } from './game';
import { completionBarred, isComplete, isSettled, nextInOrder, reservedColor, takes } from './rules';
import { box, noRules, reservedFor } from './testing';
import type { Cargo, Color, ContainerSpec, GameState, Rules } from './types';

const block = (color: Color): Cargo => ({ kind: 'block', color });
const key = (number: number): Cargo => ({ kind: 'key', key: number });

/** A game holding these containers, placed one after the other along an eight-cell belt. */
const game = (containers: ContainerSpec[], rules: Partial<Rules> = {}, order: number[] = []): GameState =>
  createGame({
    seed: 0,
    beltSize: 8,
    rules: { ...noRules, ...rules },
    order,
    containers: containers.map((c, cell) => ({ ...c, cell })),
    bridge: null,
  });

const three = (blocks: Color[], over: Partial<ContainerSpec> = {}): ContainerSpec => box(0, blocks, { capacity: 3, ...over });

/** Whether a lone container takes the cargo. */
const taken = (spec: ContainerSpec, cargo: Cargo): boolean => {
  const state = game([spec, three([9])]);
  const [container] = state.containers;
  return container !== undefined && takes(state, container, cargo);
};

describe('a free container', () => {
  it('takes any color when empty', () => {
    expect(taken(three([]), block(0))).toBe(true);
    expect(taken(three([]), block(2))).toBe(true);
  });

  it('takes only the color of its top block otherwise', () => {
    expect(taken(three([1, 2]), block(2))).toBe(true);
    expect(taken(three([1, 2]), block(1))).toBe(false);
  });

  it('takes nothing when full', () => {
    expect(taken(three([2, 2, 2]), block(2))).toBe(false);
  });
});

describe('a container with a goal', () => {
  const red = reservedFor(1, 3);
  const sequence = [0, 1, 2];

  it('reserved for a color, takes that color only', () => {
    expect(taken(three([], { goal: red }), block(1))).toBe(true);
    expect(taken(three([], { goal: red }), block(2))).toBe(false);
    expect(taken(three([1], { goal: red }), block(1))).toBe(true);
  });

  it('takes nothing on top of a block that does not belong', () => {
    expect(taken(three([2], { goal: red }), block(1))).toBe(false);
    expect(taken(three([2], { goal: red }), block(2))).toBe(false);
    // Even with its own color on top: the wrong block underneath has to come out first.
    expect(taken(three([2, 1], { goal: red }), block(1))).toBe(false);
  });

  it('with a sequence, takes the next color of the sequence only', () => {
    expect(taken(three([], { goal: sequence }), block(0))).toBe(true);
    expect(taken(three([], { goal: sequence }), block(1))).toBe(false);
    expect(taken(three([0], { goal: sequence }), block(1))).toBe(true);
    expect(taken(three([0, 2], { goal: sequence }), block(2))).toBe(false);
  });

  it('knows the color it is reserved for, if any', () => {
    const [reserved, mixed, free] = game([three([], { goal: red }), three([], { goal: sequence }), three([])]).containers;
    expect(reserved && reservedColor(reserved)).toBe(1);
    expect(mixed && reservedColor(mixed)).toBeNull();
    expect(free && reservedColor(free)).toBeNull();
  });
});

describe('locks and keys', () => {
  it('a locked container takes no block, and no key but its own', () => {
    expect(taken(three([], { lock: 1 }), block(1))).toBe(false);
    expect(taken(three([], { lock: 1 }), key(1))).toBe(true);
    expect(taken(three([], { lock: 1 }), key(0))).toBe(false);
  });

  it('an open container takes no key', () => {
    expect(taken(three([]), key(0))).toBe(false);
  });
});

describe('blocks leaving', () => {
  it('a container takes nothing while items are still on their way out of it', () => {
    const state = game([three([2]), three([9])]);
    const [container] = state.containers;
    container?.leaving.push({ kind: 'block', color: 0, id: 1, travelled: 0 });
    expect(container && takes(state, container, block(2))).toBe(false);
  });
});

describe('complete and settled', () => {
  const [empty, full, reserved, emptyReserved, partial, mixed, wrong, sequence] = game([
    three([]),
    three([1, 1, 1]),
    three([1, 1, 1], { goal: reservedFor(1, 3) }),
    three([], { goal: reservedFor(1, 3) }),
    three([1, 1]),
    three([1, 2, 1]),
    three([1, 1, 1], { goal: reservedFor(2, 3) }),
    three([0, 1, 2], { goal: [0, 1, 2] }),
  ]).containers;

  it('complete means full of exactly what the container should hold', () => {
    expect([full, reserved, sequence].map((c) => c && isComplete(c))).toEqual([true, true, true]);
    expect([empty, partial, mixed, wrong].map((c) => c && isComplete(c))).toEqual([false, false, false, false]);
  });

  it('is never complete while a block is still unseen', () => {
    const [container] = game([three([1, 1, 1], { hidden: [true, false, false] })]).containers;
    expect(container && isComplete(container)).toBe(false);
  });

  it('settled also allows an empty container without a goal, but not an empty one with a goal', () => {
    expect(empty && isSettled(empty)).toBe(true);
    expect(emptyReserved && isSettled(emptyReserved)).toBe(false);
    expect(partial && isSettled(partial)).toBe(false);
  });
});

describe('fill order', () => {
  const rules = { fillOrder: true };
  const blue = reservedFor(1, 3);
  const red = reservedFor(0, 3);

  it('names the next container to fill, and nothing when the rule is off', () => {
    const containers = [three([0, 0], { goal: red }), three([1, 1], { goal: blue })];
    const state = game(containers, rules, [1, 0]);
    expect(nextInOrder(state)).toBe(state.containers[1]);
    expect(nextInOrder(game(containers, {}, [1, 0]))).toBeNull();
  });

  it('moves on once a container is filled', () => {
    const state = game([three([0, 0], { goal: red }), three([1, 1, 1], { goal: blue })], rules, [1, 0]);
    expect(nextInOrder(state)).toBe(state.containers[0]);
  });

  it('only holds back the last block: earlier places fill whatever the turn', () => {
    const state = game([three([0], { goal: red }), three([0, 0], { goal: red }), three([1], { goal: blue })], rules, [2, 0]);
    const [started, oneLeft] = state.containers;
    expect(started && takes(state, started, block(0))).toBe(true);
    expect(oneLeft && takes(state, oneLeft, block(0))).toBe(false);
  });

  it('bars every other completion while a container of the order is still to be filled', () => {
    const state = game([three([5, 5]), three([2, 3], { goal: [2, 3, 4] }), three([1], { goal: blue })], rules, [2]);
    const [free, sequence, next] = state.containers;
    expect(free && completionBarred(state, free)).toBe(true);
    expect(free && takes(state, free, block(5))).toBe(false);
    expect(sequence && takes(state, sequence, block(4))).toBe(false);
    expect(next && completionBarred(state, next)).toBe(false);
  });

  it('frees everything once the containers of the order are filled', () => {
    const state = game([three([5, 5]), three([2, 3], { goal: [2, 3, 4] }), three([1, 1, 1], { goal: blue })], rules, [2]);
    const [free, sequence] = state.containers;
    expect(free && takes(state, free, block(5))).toBe(true);
    expect(sequence && takes(state, sequence, block(4))).toBe(true);
  });

  it('does not hold back a block that fills a container without completing it', () => {
    // A different color at the bottom: the last place can be taken, the container is just not done.
    const state = game([three([2, 0]), three([1], { goal: blue })], rules, [1]);
    const [mixed] = state.containers;
    expect(mixed && takes(state, mixed, block(0))).toBe(true);
  });

  it('does not hold back the last block over a block the player has not seen', () => {
    const state = game([three([5, 5], { hidden: [true, false] }), three([1], { goal: blue })], rules, [1]);
    const [free] = state.containers;
    expect(free && takes(state, free, block(5))).toBe(true);
  });
});
