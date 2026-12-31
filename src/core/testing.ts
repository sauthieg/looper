import type { Color, ContainerSpec, Rules } from './types';

/** Every optional rule switched off, as a base for tests. */
export const noRules: Rules = {
  maxLaps: 0,
  beltLimit: 0,
  fillOrder: false,
  surpriseEvery: 0,
  reverseEvery: 0,
  bridgeEvery: 0,
};

/**
 * A container for tests: free, open, nothing hidden, just big enough for its blocks unless
 * told otherwise.
 */
export function box(cell: number, blocks: Color[], over: Partial<ContainerSpec> = {}): ContainerSpec {
  return {
    cell,
    blocks,
    capacity: Math.max(blocks.length, 1),
    hidden: blocks.map(() => false),
    goal: null,
    lock: null,
    key: null,
    ...over,
  };
}

/** The goal of a container reserved for one color. */
export const reservedFor = (color: Color, capacity: number): Color[] => new Array<Color>(capacity).fill(color);
