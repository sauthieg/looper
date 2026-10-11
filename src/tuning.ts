import type { GeneratorParams } from './core/generator';
import type { Rules } from './core/types';

export interface Tuning extends GeneratorParams, Rules {
  /** Whether `hiddenRatio` applies at all. */
  hiddenBlocks: boolean;
  /** Belt speed, in cells per second. */
  ticksPerSecond: number;
}

export const defaultTuning: Tuning = {
  ticksPerSecond: 6.5,
  colors: 5,
  capacity: 4,
  emptyContainers: 2,
  coloredRatio: 0.3,
  beltSize: 10,
  variedSizes: false,
  sequences: 0,
  neighborLocks: 0,
  keyLocks: 0,
  maxLaps: 4,
  beltLimit: 0,
  sameColorPicks: false,
  hiddenBlocks: false,
  hiddenRatio: 0.3,
  fillOrder: false,
  surpriseEvery: 0,
};

interface FieldBase {
  key: keyof Tuning;
  label: string;
  group: 'Level' | 'Constraints' | 'Pace';
  hint?: string;
}
export type Field = FieldBase & ({ kind: 'toggle' } | { kind: 'number'; min: number; max: number; step: number });

/** What the settings panel shows, in order. */
export const tuningFields: Field[] = [
  { key: 'colors', label: 'Colors', group: 'Level', kind: 'number', min: 2, max: 8, step: 1 },
  { key: 'capacity', label: 'Blocks per color', group: 'Level', kind: 'number', min: 2, max: 6, step: 1 },
  { key: 'emptyContainers', label: 'Empty containers', group: 'Level', kind: 'number', min: 1, max: 4, step: 1 },
  { key: 'coloredRatio', label: 'Reserved containers', group: 'Level', kind: 'number', min: 0, max: 1, step: 0.1, hint: 'share of containers that accept one color only' },
  { key: 'beltSize', label: 'Belt cells', group: 'Level', kind: 'number', min: 4, max: 24, step: 1 },
  { key: 'variedSizes', label: 'Varied container sizes', group: 'Level', kind: 'toggle', hint: 'each color fills one size exactly' },
  { key: 'sequences', label: 'Sequence containers', group: 'Level', kind: 'number', min: 0, max: 8, step: 1, hint: 'containers expecting colors in a set order; 2 or more to mix colors' },
  { key: 'neighborLocks', label: 'Neighbor locks', group: 'Level', kind: 'number', min: 0, max: 3, step: 1, hint: 'extra containers hiding blocks, opened when a neighbor is filled' },
  { key: 'keyLocks', label: 'Key locks', group: 'Level', kind: 'number', min: 0, max: 3, step: 1, hint: 'extra containers hiding blocks, each opened by its own buried key' },
  { key: 'maxLaps', label: 'Max laps', group: 'Constraints', kind: 'number', min: 0, max: 12, step: 1, hint: '0 = no limit' },
  { key: 'beltLimit', label: 'Max blocks on belt', group: 'Constraints', kind: 'number', min: 0, max: 24, step: 1, hint: '0 = as many as cells' },
  { key: 'sameColorPicks', label: 'Same-color picks only', group: 'Constraints', kind: 'toggle' },
  { key: 'hiddenBlocks', label: 'Hidden blocks', group: 'Constraints', kind: 'toggle', hint: 'a color shows when the block above is removed' },
  { key: 'hiddenRatio', label: 'Hidden share', group: 'Constraints', kind: 'number', min: 0, max: 1, step: 0.1, hint: 'of the blocks below the top ones' },
  { key: 'fillOrder', label: 'Fill in a given order', group: 'Constraints', kind: 'toggle' },
  { key: 'surpriseEvery', label: 'Surprise dump every', group: 'Constraints', kind: 'number', min: 0, max: 600, step: 10, hint: 'belt steps; 0 = never' },
  { key: 'ticksPerSecond', label: 'Belt speed', group: 'Pace', kind: 'number', min: 1, max: 20, step: 0.5, hint: 'cells per second' },
];

/** Applies overrides (saved settings, URL parameters, form values) on top of a base, ignoring anything invalid. */
export function mergeTuning(base: Tuning, overrides: Record<string, unknown>): Tuning {
  const merged: Record<string, number | boolean> = { ...base };
  for (const field of tuningFields) {
    const raw = overrides[field.key];
    if (field.kind === 'toggle') {
      if (raw === true || raw === 'true' || raw === '1') merged[field.key] = true;
      if (raw === false || raw === 'false' || raw === '0') merged[field.key] = false;
    } else if ((typeof raw === 'number' || typeof raw === 'string') && raw !== '') {
      const value = Number(raw);
      if (Number.isFinite(value)) merged[field.key] = Math.min(Math.max(value, field.min), field.max);
    }
  }
  return merged as unknown as Tuning;
}
