import type { Color, ContainerSpec, Level, Rules } from '../types';

const box = (cell: number, blocks: Color[], color: Color | null = null): ContainerSpec => ({
  capacity: 3,
  color,
  pattern: null,
  cell,
  blocks,
  lock: null,
  opensWith: null,
  hidesKey: null,
});

/** Hand-written levels, reachable from the settings panel or with `?sample=<index>`. */
export function sampleLevels(rules: Rules): Level[] {
  return [
    // Two colors, one spare container.
    { beltSize: 8, rules, order: [0, 1], containers: [box(1, [0, 1, 0]), box(3, [1, 0, 1]), box(6, [])] },
    // Three colors; the first container must end up holding color 0 only.
    {
      beltSize: 8,
      rules,
      order: [2, 0, 1],
      containers: [box(1, [1, 0, 2], 0), box(3, [0, 2, 1]), box(5, [2, 1, 0]), box(7, [])],
    },
    // A sorted container whose blocks still have to move to the container reserved for them.
    { beltSize: 8, rules, order: [0, 1], containers: [box(1, [0, 0, 0]), box(4, [], 0), box(6, [1, 1, 1])] },
  ];
}
