import { describe, expect, it } from 'vitest';
import { createGame } from './game';
import { accepts, isComplete, isSettled, nextInOrder } from './rules';
import { noRules } from './testing';
import { keyColor, type Color, type ContainerSpec, type GameState, type Rules } from './types';

const box = (blocks: Color[], over: Partial<ContainerSpec> = {}): ContainerSpec => ({
  capacity: 3,
  color: null,
  cell: 0,
  blocks,
  pattern: null,
  lock: null,
  opensWith: null,
  hidesKey: null,
  ...over,
});

const game = (containers: ContainerSpec[], rules: Partial<Rules> = {}, order: Color[] = []): GameState =>
  createGame({
    beltSize: 8,
    rules: { ...noRules, ...rules },
    order,
    containers: containers.map((c, cell) => ({ ...c, cell })),
  });

/** Whether the first container of a one-off game accepts the color. */
const takes = (spec: ContainerSpec, color: Color): boolean => {
  const state = game([spec, box([9])]);
  const [container] = state.containers;
  return container !== undefined && accepts(state, container, color);
};

describe('accepts', () => {
  it('empty uncolored container accepts any color', () => {
    expect(takes(box([]), 0)).toBe(true);
    expect(takes(box([]), 2)).toBe(true);
  });

  it('non-empty container accepts only the color of its top block', () => {
    expect(takes(box([1, 2]), 2)).toBe(true);
    expect(takes(box([1, 2]), 1)).toBe(false);
  });

  it('reserved container accepts only its color', () => {
    expect(takes(box([], { color: 1 }), 1)).toBe(true);
    expect(takes(box([], { color: 1 }), 2)).toBe(false);
  });

  it('reserved container refuses its color while another color is on top', () => {
    expect(takes(box([2], { color: 1 }), 1)).toBe(false);
    expect(takes(box([2], { color: 1 }), 2)).toBe(false);
    expect(takes(box([2, 1], { color: 1 }), 1)).toBe(true);
  });

  it('full container accepts nothing', () => {
    expect(takes(box([2, 2, 2]), 2)).toBe(false);
  });

  it('locked container accepts no block', () => {
    expect(takes(box([], { lock: 'neighbor' }), 1)).toBe(false);
    expect(takes(box([], { lock: 'key' }), 1)).toBe(false);
    expect(takes(box([], { lock: 'neighbor' }), keyColor(0))).toBe(false);
    expect(takes(box([]), keyColor(0))).toBe(false);
  });

  it('a key lock accepts its own key only', () => {
    expect(takes(box([], { lock: 'key', opensWith: 1 }), keyColor(1))).toBe(true);
    expect(takes(box([], { lock: 'key', opensWith: 1 }), keyColor(0))).toBe(false);
  });

  it('with the fill order, refuses the completing block until its color is next', () => {
    const state = game([box([0, 0]), box([1, 1]), box([1])], { fillOrder: true }, [1, 0]);
    const [zeros, ones, started] = state.containers;
    expect(nextInOrder(state)).toBe(1);
    expect(zeros && accepts(state, zeros, 0)).toBe(false);
    expect(ones && accepts(state, ones, 1)).toBe(true);
    // A block that does not complete the container is always welcome.
    expect(started && accepts(state, started, 1)).toBe(true);
  });
});

describe('color sequences', () => {
  const pattern = [0, 1, 2];

  it('takes the next color of the sequence only', () => {
    expect(takes(box([], { pattern }), 0)).toBe(true);
    expect(takes(box([], { pattern }), 1)).toBe(false);
    expect(takes(box([0], { pattern }), 1)).toBe(true);
    expect(takes(box([0], { pattern }), 0)).toBe(false);
  });

  it('takes nothing on top of a wrong start', () => {
    expect(takes(box([1], { pattern }), 1)).toBe(false);
    expect(takes(box([0, 2], { pattern }), 2)).toBe(false);
  });

  it('is complete only with the whole sequence, and never settled empty', () => {
    const [done, mixed, empty] = game([box([0, 1, 2], { pattern }), box([0, 2, 1], { pattern }), box([], { pattern })]).containers;
    expect(done && isComplete(done)).toBe(true);
    expect(mixed && isComplete(mixed)).toBe(false);
    expect(empty && isSettled(empty)).toBe(false);
  });
});

describe('isComplete and isSettled', () => {
  const [empty, full, reserved, emptyReserved, partial, mixed, wrong] = game([
    box([]),
    box([1, 1, 1]),
    box([1, 1, 1], { color: 1 }),
    box([], { color: 1 }),
    box([1, 1]),
    box([1, 2, 1]),
    box([1, 1, 1], { color: 2 }),
  ]).containers;

  it('complete means full of one color, the right one if reserved', () => {
    expect([full, reserved].map((c) => c && isComplete(c))).toEqual([true, true]);
    expect([empty, partial, mixed, wrong].map((c) => c && isComplete(c))).toEqual([false, false, false, false]);
  });

  it('settled also allows an empty uncolored container, but not an empty reserved one', () => {
    expect(empty && isSettled(empty)).toBe(true);
    expect(emptyReserved && isSettled(emptyReserved)).toBe(false);
    expect(partial && isSettled(partial)).toBe(false);
  });
});
