import { rate, type Rating } from './bot';
import { generateLevel, type GeneratorParams } from './generator';
import type { Level, Rules } from './types';

export type StageId =
  | 'belt'
  | 'reserved'
  | 'laps'
  | 'tighter'
  | 'hidden'
  | 'noRoom'
  | 'keys'
  | 'sequences'
  | 'order'
  | 'everything';

/** A run of levels sharing the same settings, built around one new idea. */
export interface Stage {
  /** Names the stage; its title and introduction are texts looked up by this. */
  id: StageId;
  params: GeneratorParams;
  rules: Rules;
  /**
   * Fewest reserved containers a level of this stage must have. Reserving is left to chance by
   * the generator, so a stage built on reserved containers has to ask for them.
   */
  minReserved: number;
}

/** Whether a generated level actually shows what its stage is about. */
export function fitsStage(stage: Stage, level: Level): boolean {
  const reserved = level.containers.filter((c) => c.goal !== null && c.goal.every((color) => color === c.goal?.[0]));
  return reserved.length >= stage.minReserved;
}

const shape: GeneratorParams = {
  colors: 5,
  capacity: 4,
  emptyContainers: 2,
  coloredRatio: 0.3,
  beltSize: 10,
  variedSizes: false,
  sequences: 0,
  keyLocks: 0,
  hiddenRatio: 0,
};

const free: Rules = {
  maxLaps: 0,
  beltLimit: 0,
  fillOrder: false,
  surpriseEvery: 0,
};

/**
 * The campaign: difficulty rises gradually and each stage introduces a single mechanism,
 * earlier ones coming back a few at a time rather than all at once.
 */
export const stages: Stage[] = [
  {
    id: 'belt',
    params: { ...shape, colors: 3, capacity: 3, coloredRatio: 0, beltSize: 8 },
    rules: free,
    minReserved: 0,
  },
  {
    id: 'reserved',
    params: { ...shape, colors: 4, coloredRatio: 0.5 },
    rules: free,
    minReserved: 2,
  },
  {
    id: 'laps',
    params: { ...shape, colors: 4, coloredRatio: 0.5 },
    rules: { ...free, maxLaps: 6 },
    minReserved: 2,
  },
  {
    id: 'tighter',
    params: shape,
    rules: { ...free, maxLaps: 4 },
    minReserved: 0,
  },
  {
    id: 'hidden',
    params: { ...shape, hiddenRatio: 0.3 },
    rules: { ...free, maxLaps: 4 },
    minReserved: 0,
  },
  {
    id: 'noRoom',
    // A single empty container is harsh: more laps and fewer reserved containers than the stages before.
    params: { ...shape, emptyContainers: 1, hiddenRatio: 0.3 },
    rules: { ...free, maxLaps: 6 },
    minReserved: 1,
  },
  {
    id: 'keys',
    params: { ...shape, keyLocks: 1, beltSize: 12 },
    rules: { ...free, maxLaps: 4 },
    minReserved: 0,
  },
  {
    id: 'sequences',
    params: { ...shape, sequences: 2 },
    rules: { ...free, maxLaps: 4 },
    minReserved: 0,
  },
  {
    id: 'order',
    params: { ...shape, colors: 4, coloredRatio: 0.5 },
    rules: { ...free, maxLaps: 6, fillOrder: true },
    minReserved: 2,
  },
  {
    id: 'everything',
    params: { ...shape, colors: 6, keyLocks: 2, sequences: 2, beltSize: 14 },
    rules: { ...free, maxLaps: 6, fillOrder: true },
    minReserved: 2,
  },
];

/** A campaign level: the seed it is generated from, and the number of picks to aim for. */
export interface CampaignLevel {
  seed: number;
  target: number;
}

/**
 * Stars earned by winning in that many picks: one for winning, two within one and a half times
 * the target, three for matching or beating it.
 */
export function starsFor(picks: number, target: number): 1 | 2 | 3 {
  if (picks <= target) return 3;
  return picks <= Math.ceil(target * 1.5) ? 2 : 1;
}

/** Levels per stage. */
export const STAGE_LENGTH = 7;
/** Seeds tried when choosing the levels of a stage. */
const CANDIDATES = 80;
/** The hardest fifth of the winnable seeds is left out: the automatic players barely win them. */
const HARDEST_KEPT = 0.8;

/**
 * Chooses the levels of a stage: among the seeds that show its mechanism and that an automatic
 * player can win, a spread from the
 * easiest to nearly the hardest, in rising order. Slow (it rates every candidate), so the result
 * is stored in `campaign.levels.ts` rather than computed while playing.
 */
export function selectSeeds(stage: Stage): { seed: number; rating: Rating }[] {
  const winnable = Array.from({ length: CANDIDATES }, (_, i) => i + 1)
    .map((seed) => ({ seed, level: generateLevel(seed, stage.params, stage.rules) }))
    .filter(({ level }) => fitsStage(stage, level))
    .map(({ seed, level }) => ({ seed, rating: rate(level) }))
    .filter(({ rating }) => rating.winnable)
    .sort((a, b) => a.rating.difficulty - b.rating.difficulty || a.seed - b.seed);

  const count = Math.min(STAGE_LENGTH, winnable.length);
  const last = Math.floor((winnable.length - 1) * HARDEST_KEPT);
  return Array.from({ length: count }, (_, i) => {
    const at = count === 1 ? 0 : Math.round((i * last) / (count - 1));
    return winnable[Math.max(at, i)] ?? winnable[i];
  }).filter((entry): entry is { seed: number; rating: Rating } => entry !== undefined);
}
