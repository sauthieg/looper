import type { Color, ContainerSpec, Level, Rules } from '../types';

const CAPACITY = 3;

const box = (cell: number, blocks: Color[], reserved: Color | null = null): ContainerSpec => ({
  capacity: CAPACITY,
  cell,
  blocks,
  hidden: blocks.map(() => false),
  goal: reserved === null ? null : new Array<Color>(CAPACITY).fill(reserved),
  lock: null,
  key: null,
});

/** Hand-written levels, reachable with `?sample=<index>`. */
export function sampleLevels(rules: Rules): Level[] {
  return [
    // Two colors, one spare container.
    { seed: 0, beltSize: 8, rules, order: [], bridge: null, containers: [box(1, [0, 1, 0]), box(3, [1, 0, 1]), box(6, [])] },
    // Three colors; the first container must end up holding color 0 only.
    {
      seed: 0,
      beltSize: 8,
      rules,
      order: [0],
      bridge: null,
      containers: [box(1, [1, 0, 2], 0), box(3, [0, 2, 1]), box(5, [2, 1, 0]), box(7, [])],
    },
    // A sorted container whose blocks still have to move to the container reserved for them.
    { seed: 0, beltSize: 8, rules, order: [1], bridge: null, containers: [box(1, [0, 0, 0]), box(4, [], 0), box(6, [1, 1, 1])] },
  ];
}
