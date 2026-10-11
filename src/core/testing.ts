import type { Rules } from './types';

/** Every optional rule switched off, as a base for tests. */
export const noRules: Rules = {
  maxLaps: 0,
  beltLimit: 0,
  sameColorPicks: false,
  hiddenRatio: 0,
  fillOrder: false,
  surpriseEvery: 0,
};
