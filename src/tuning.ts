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
  keyLocks: 0,
  maxLaps: 4,
  beltLimit: 0,
  hiddenBlocks: false,
  hiddenRatio: 0.3,
  fillOrder: false,
  surpriseEvery: 0,
  reversible: false,
  bridge: false,
};

/** A setting as the panel shows it; its label and hint are texts looked up by key. */
interface FieldBase {
  key: keyof Tuning;
  group: 'level' | 'machine' | 'constraints' | 'pace';
}
export type Field = FieldBase & ({ kind: 'toggle' } | { kind: 'number'; min: number; max: number; step: number });

/** What the settings panel shows, in order. */
export const tuningFields: Field[] = [
  { key: 'colors', group: 'level', kind: 'number', min: 2, max: 8, step: 1 },
  { key: 'capacity', group: 'level', kind: 'number', min: 2, max: 6, step: 1 },
  { key: 'emptyContainers', group: 'level', kind: 'number', min: 1, max: 4, step: 1 },
  { key: 'coloredRatio', group: 'level', kind: 'number', min: 0, max: 1, step: 0.1 },
  { key: 'beltSize', group: 'level', kind: 'number', min: 4, max: 24, step: 1 },
  { key: 'variedSizes', group: 'level', kind: 'toggle' },
  { key: 'sequences', group: 'level', kind: 'number', min: 0, max: 8, step: 1 },
  { key: 'keyLocks', group: 'level', kind: 'number', min: 0, max: 3, step: 1 },
  { key: 'reversible', group: 'machine', kind: 'toggle' },
  { key: 'bridge', group: 'machine', kind: 'toggle' },
  { key: 'maxLaps', group: 'constraints', kind: 'number', min: 0, max: 12, step: 1 },
  { key: 'beltLimit', group: 'constraints', kind: 'number', min: 0, max: 24, step: 1 },
  { key: 'hiddenBlocks', group: 'constraints', kind: 'toggle' },
  { key: 'hiddenRatio', group: 'constraints', kind: 'number', min: 0, max: 1, step: 0.1 },
  { key: 'fillOrder', group: 'constraints', kind: 'toggle' },
  { key: 'surpriseEvery', group: 'constraints', kind: 'number', min: 0, max: 600, step: 10 },
  { key: 'ticksPerSecond', group: 'pace', kind: 'number', min: 1, max: 20, step: 0.5 },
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
