import { fewestPicks, rate, type Rating } from './bot';
import { generateLevel, type GeneratorParams } from './generator';
import type { Level, Rules } from './types';

export type StageId =
  | 'belt'
  | 'reserved'
  | 'laps'
  | 'reverse'
  | 'tighter'
  | 'hidden'
  | 'sizes'
  | 'noRoom'
  | 'keys'
  | 'bridge'
  | 'surprise'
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
  /**
   * The control this stage introduces. Its levels are then only those where an automatic
   * player wins in fewer picks with that control than without, or cannot win without it.
   */
  needs?: Control;
}

/** One of the machine's controls: the lever that reverses the belt, the bridge that cuts it in two. */
type Control = 'lever' | 'bridge';

/** Games the planner plays, with and without a control, to tell whether the control pays. */
const GAMES_TO_COMPARE = 6;

function controlPays(level: Level, control: Control): boolean {
  const without: Level =
    control === 'lever' ? { ...level, rules: { ...level.rules, reversible: false } } : { ...level, bridge: null };
  const withIt = fewestPicks(level, GAMES_TO_COMPARE);
  const withoutIt = fewestPicks(without, GAMES_TO_COMPARE);
  return withIt !== null && (withoutIt === null || withIt < withoutIt);
}

/** Whether a generated level actually shows what its stage is about. */
export function fitsStage(stage: Stage, level: Level): boolean {
  const reserved = level.containers.filter((c) => c.goal !== null && c.goal.every((color) => color === c.goal?.[0]));
  return reserved.length >= stage.minReserved && (stage.needs === undefined || controlPays(level, stage.needs));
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
  bridge: false,
};

const free: Rules = {
  maxLaps: 0,
  beltLimit: 0,
  fillOrder: false,
  surpriseEvery: 0,
  reversible: false,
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
    id: 'reverse',
    params: { ...shape, colors: 4, coloredRatio: 0.5 },
    rules: { ...free, maxLaps: 4, reversible: true },
    minReserved: 2,
    needs: 'lever',
  },
  {
    id: 'tighter',
    params: shape,
    rules: { ...free, maxLaps: 4, beltLimit: 7 },
    minReserved: 0,
  },
  {
    id: 'hidden',
    params: { ...shape, hiddenRatio: 0.3 },
    rules: { ...free, maxLaps: 4 },
    minReserved: 0,
  },
  {
    id: 'sizes',
    params: { ...shape, variedSizes: true },
    rules: { ...free, maxLaps: 4 },
    minReserved: 1,
  },
  {
    id: 'noRoom',
    // A single empty container is harsh: more laps and fewer reserved containers than the stages before.
    params: { ...shape, emptyContainers: 1, hiddenRatio: 0.3 },
    rules: { ...free, maxLaps: 6, reversible: true },
    minReserved: 1,
  },
  {
    id: 'keys',
    params: { ...shape, keyLocks: 1, beltSize: 12 },
    rules: { ...free, maxLaps: 4 },
    minReserved: 0,
  },
  {
    id: 'bridge',
    params: { ...shape, bridge: true, beltSize: 12 },
    rules: { ...free, maxLaps: 4 },
    minReserved: 0,
    needs: 'bridge',
  },
  {
    id: 'surprise',
    params: shape,
    rules: { ...free, maxLaps: 6, surpriseEvery: 120 },
    minReserved: 0,
  },
  {
    id: 'sequences',
    params: { ...shape, sequences: 2, bridge: true },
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
    params: { ...shape, colors: 6, keyLocks: 2, sequences: 2, beltSize: 14, bridge: true },
    rules: { ...free, maxLaps: 6, fillOrder: true, reversible: true },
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
/** Nor is any level kept that they mostly lose, as long as enough easier ones exist. */
const HARDEST_DIFFICULTY = 0.75;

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
    // Easiest first; between equally easy levels, the one won in fewer picks.
    .sort(
      (a, b) =>
        a.rating.difficulty - b.rating.difficulty ||
        (a.rating.fewestPicks ?? 0) - (b.rating.fewestPicks ?? 0) ||
        a.seed - b.seed,
    );

  const fair = winnable.filter(({ rating }) => rating.difficulty <= HARDEST_DIFFICULTY).length;
  const count = Math.min(STAGE_LENGTH, winnable.length);
  const last = Math.max(Math.floor((Math.max(fair, count) - 1) * HARDEST_KEPT), count - 1);
  return Array.from({ length: count }, (_, i) => {
    const at = count === 1 ? 0 : Math.round((i * last) / (count - 1));
    return winnable[Math.max(at, i)] ?? winnable[i];
  }).filter((entry): entry is { seed: number; rating: Rating } => entry !== undefined);
}

// ---------------------------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------------------------

/** Best stars earned per level, by `levelKey`. A level not in here has not been won. */
export type Stars = Record<string, number>;

/** Levels of a stage that must be won before the next stage opens: a hard last level never blocks the way. */
export const WINS_TO_OPEN_NEXT_STAGE = 5;

/**
 * Stars are kept per stage and seed, so a rebuilt level list starts its new levels clean; and
 * by the name of the stage rather than its number, so a stage added in the middle moves nothing.
 */
export const levelKey = (stage: number, level: CampaignLevel): string => `${stages[stage]?.id ?? stage}:${level.seed}`;

/** The stages as they were numbered when stars were kept by stage number, to read old saves. */
export const STAGES_BEFORE_NAMES: StageId[] = [
  'belt',
  'reserved',
  'laps',
  'tighter',
  'hidden',
  'sizes',
  'noRoom',
  'keys',
  'surprise',
  'sequences',
  'order',
  'everything',
];

/** What the progress rules need to know: the levels of each stage, in order. */
export type LevelList = CampaignLevel[][];

export function starsOn(stars: Stars, levels: LevelList, stage: number, level: number): number {
  const entry = levels[stage]?.[level];
  return entry ? (stars[levelKey(stage, entry)] ?? 0) : 0;
}

export function stageStars(stars: Stars, levels: LevelList, stage: number): number {
  return (levels[stage] ?? []).reduce((sum, _, level) => sum + starsOn(stars, levels, stage, level), 0);
}

const winsIn = (stars: Stars, levels: LevelList, stage: number): number =>
  (levels[stage] ?? []).filter((_, level) => starsOn(stars, levels, stage, level) > 0).length;

/**
 * The first stage is always open; each later one opens once enough levels of the stage before
 * are won. A stage already played stays open, even when a stage added before it is still to win.
 */
export function isStageOpen(stars: Stars, levels: LevelList, stage: number): boolean {
  if (stage <= 0 || winsIn(stars, levels, stage) > 0) return true;
  const needed = Math.min(WINS_TO_OPEN_NEXT_STAGE, (levels[stage - 1] ?? []).length);
  return isStageOpen(stars, levels, stage - 1) && winsIn(stars, levels, stage - 1) >= needed;
}

/** In an open stage, the first level is open, and each later one opens once the level before is won. */
export function isLevelOpen(stars: Stars, levels: LevelList, stage: number, level: number): boolean {
  if (!isStageOpen(stars, levels, stage)) return false;
  return level <= 0 || starsOn(stars, levels, stage, level - 1) > 0;
}

/** The level after this one, running on into the next stage; null at the very end. */
export function levelAfter(levels: LevelList, stage: number, level: number): { stage: number; level: number } | null {
  if (level + 1 < (levels[stage] ?? []).length) return { stage, level: level + 1 };
  return stage + 1 < levels.length ? { stage: stage + 1, level: 0 } : null;
}

/** Where to resume: the first open level not won yet, or the very last level once everything is won. */
export function firstUnwon(stars: Stars, levels: LevelList): { stage: number; level: number } {
  let last = { stage: 0, level: 0 };
  for (let stage = 0; stage < levels.length; stage++) {
    for (let level = 0; level < (levels[stage] ?? []).length; level++) {
      if (!isLevelOpen(stars, levels, stage, level)) continue;
      last = { stage, level };
      if (starsOn(stars, levels, stage, level) === 0) return last;
    }
  }
  return last;
}
