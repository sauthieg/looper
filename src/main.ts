import { rate, type Rating } from './core/bot';
import { STAGE_LENGTH, stages, starsFor, type Stage } from './core/campaign';
import { stageLevels } from './core/campaign.levels';
import { canPick, createGame, pick, tick } from './core/game';
import { generateLevel, TooManyContainers, type GeneratorParams } from './core/generator';
import { sampleLevels } from './core/levels/sample';
import { beltCapacity, freeCells, isLost } from './core/rules';
import type { GameState, Level, Rules } from './core/types';
import { t } from './i18n';
import { attachPointer } from './input/pointer';
import { createSurface } from './render/canvas';
import { draw } from './render/draw';
import { computeLayout, hitContainerBlock, type BlockHit, type Point } from './render/layout';
import { loadSave, loadSettings, saveSettings, writeSave } from './storage/storage';
import { defaultTuning, mergeTuning, tuningFields, type Tuning } from './tuning';
import { createConfigPanel, readPosition, type Move } from './ui/config';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('Missing #game canvas');
const { ctx, viewport } = createSurface(canvas);

// Settings: defaults, then what the panel last saved, then URL parameters such as `?colors=6`.
const params = new URLSearchParams(location.search);
let tuning = mergeTuning(mergeTuning(defaultTuning, loadSettings()), Object.fromEntries(params));
const intParam = (name: string): number | null => {
  const raw = params.get(name);
  const value = raw === null || raw === '' ? NaN : Number(raw);
  return Number.isInteger(value) ? value : null;
};

const rulesOf = (tuning: Tuning): Rules => ({
  maxLaps: tuning.maxLaps,
  beltLimit: tuning.beltLimit,
  fillOrder: tuning.fillOrder,
  surpriseEvery: tuning.surpriseEvery,
});
/** The level shape the settings ask for: the hidden share only counts when hidden blocks are switched on. */
const shapeOf = (tuning: Tuning): GeneratorParams => ({
  ...tuning,
  hiddenRatio: tuning.hiddenBlocks ? tuning.hiddenRatio : 0,
});
const generate = (levelSeed: number, tuning: Tuning): Level => generateLevel(levelSeed, shapeOf(tuning), rulesOf(tuning));

// A level is either a hand-written sample (`?sample=`) or generated from a seed (`?seed=`).
let sample = intParam('sample');
let seed = intParam('seed') ?? 1;
let speed = 1;
let paused = false;
let hoverPoint: Point | null = null;
/** Last pick that was not allowed, flashed for a moment so the tap is not silently ignored. */
let refused: { hit: BlockHit; until: number } | null = null;
const REFUSAL_FLASH_MS = 450;
/** How many seeds in a row may be stepped over when looking for a winnable level. */
const SKIP_LIMIT = 25;

/** The settings of a campaign stage, in the same form as the ones from the settings panel. */
const tuningOfStage = (stage: Stage, base: Tuning): Tuning => ({
  ...base,
  ...stage.params,
  ...stage.rules,
  hiddenBlocks: stage.params.hiddenRatio > 0,
  hiddenRatio: stage.params.hiddenRatio || base.hiddenRatio,
});

/**
 * Campaign or free play. A plain address plays the campaign from where the player left off;
 * any level or setting in the address (`?seed=`, `?colors=`, ...) means free play instead.
 * `?stage=2&level=3` jumps into the campaign.
 */
const explicit = ['seed', 'sample', 'at', ...tuningFields.map((field) => field.key)].some((key) => params.has(key));
let campaign: { stage: number; level: number } | null = null;
/** A message shown over the board until the next tap: a stage's introduction, or the end. */
let card: { title: string; text: string } | null = null;

/** Points the game at a campaign level: its stage settings and the seed chosen for it. */
function aimAtCampaign(stage: number, levelIndex: number): void {
  const s = Math.min(Math.max(stage, 0), stages.length - 1);
  const levels = stageLevels[s] ?? [];
  const l = Math.min(Math.max(levelIndex, 0), Math.max(levels.length - 1, 0));
  const entered = stages[s];
  if (!entered) return;
  campaign = { stage: s, level: l };
  tuning = tuningOfStage(entered, tuning);
  seed = levels[l]?.seed ?? 1;
  sample = null;
  const text = t.stages[entered.id];
  card = l === 0 ? { title: t.stageTitle(s + 1, text.name), text: text.intro } : null;
}

const save = loadSave();
const starsKey = (stage: number, levelSeed: number): string => `${stage}:${levelSeed}`;
/** Stars the player holds on the levels of a stage, as the level list stands today. */
const stageStars = (stage: number): number =>
  (stageLevels[stage] ?? []).reduce((sum, entry) => sum + (save.stars[starsKey(stage, entry.seed)] ?? 0), 0);

if (!explicit) {
  const stage = intParam('stage');
  const levelNumber = intParam('level');
  if (stage === null) aimAtCampaign(save.stage, save.level);
  else aimAtCampaign(stage - 1, (levelNumber ?? 1) - 1);
}

const samples = (): Level[] => sampleLevels(rulesOf(tuning));
const buildLevel = (): Level =>
  (sample !== null ? samples()[sample] : undefined) ?? generate(seed, tuning);
const snapshot = (game: GameState): Map<number, number> => {
  const cells = new Map<number, number>();
  game.belt.forEach((block, cell) => block && cells.set(block.id, cell));
  return cells;
};

let level: Level;
try {
  level = buildLevel();
} catch {
  // Saved or URL settings that cannot make a level: start from the defaults instead.
  tuning = defaultTuning;
  level = buildLevel();
}
/** How hard the current level is for the automatic players; measured once per level. */
let rating: Rating = rate(level);
let state = createGame(level);
let previousCells = snapshot(state);
let accumulator = 0;

/** Stars earned on the campaign level just won, against its target; null until then. */
let result: { stars: number; target: number } | null = null;

/** Picks made since the level started, kept so the position can be shared and replayed. */
let moves: Move[] = [];

function restart(): void {
  state = createGame(level);
  previousCells = snapshot(state);
  accumulator = 0;
  refused = null;
  moves = [];
  result = null;
}

/** Picks through the game and remembers the move; false if the pick is not allowed. */
function play(container: number, count: number): boolean {
  const tickNow = state.ticks;
  if (!pick(state, container, count)) return false;
  moves.push({ tick: tickNow, container, count });
  return true;
}

// A link can carry a position: replay its picks at the steps they were made, stop where it stopped,
// and wait there paused. The simulation is deterministic, so this is the exact same state.
const shared = readPosition(params);
if (shared) {
  const due = (): void => {
    for (const move of shared.moves) if (move.tick === state.ticks) play(move.container, move.count);
  };
  while (state.ticks < shared.ticks && state.status !== 'outOfLaps') {
    due();
    previousCells = snapshot(state);
    tick(state);
  }
  due();
  paused = true;
}

/** Leaving the shared position: its replay must not come back on the next reload. */
function forgetPosition(): void {
  params.delete('at');
  params.delete('replay');
}

/** Moves to a campaign level, remembers it as the player's progress, and starts it. */
function playCampaign(stage: number, levelIndex: number): void {
  aimAtCampaign(stage, levelIndex);
  if (campaign) {
    save.stage = campaign.stage;
    save.level = campaign.level;
    writeSave(save);
  }
  history.replaceState(null, '', location.pathname);
  for (const key of [...params.keys()]) params.delete(key);
  level = buildLevel();
  rating = rate(level);
  restart();
}

/** The campaign level `delta` steps away, running on into the neighboring stages. */
function campaignStep(from: { stage: number; level: number }, delta: number): { stage: number; level: number } | null {
  const level = from.level + delta;
  if (level >= 0 && level < (stageLevels[from.stage] ?? []).length) return { stage: from.stage, level };
  const stage = from.stage + Math.sign(delta);
  if (stage < 0 || stage >= stages.length) return null;
  return { stage, level: delta > 0 ? 0 : (stageLevels[stage] ?? []).length - 1 };
}

function changeLevel(delta: number): void {
  if (campaign) {
    const next = campaignStep(campaign, delta);
    if (next) return playCampaign(next.stage, next.level);
    if (delta > 0) {
      card = t.campaignComplete;
    }
    return restart();
  }
  const count = samples().length;
  if (sample !== null && sample < count) {
    sample = (sample + delta + count) % count;
    params.set('sample', String(sample));
    level = buildLevel();
    rating = rate(level);
  } else {
    // Generated levels are not all winnable: step over the seeds no automatic player could win.
    for (let tries = 0; tries < SKIP_LIMIT; tries++) {
      seed += delta;
      level = buildLevel();
      rating = rate(level);
      if (rating.winnable) break;
    }
    params.set('seed', String(seed));
  }
  forgetPosition();
  history.replaceState(null, '', `?${params}`);
  restart();
}

const panel = createConfigPanel({
  current: () => ({
    tuning,
    seed,
    sample: sample !== null && sample < samples().length ? sample : null,
    position: { ticks: state.ticks, moves },
  }),
  apply(next, nextSeed) {
    let generated: Level;
    try {
      generated = generate(nextSeed, next);
    } catch (error) {
      if (error instanceof TooManyContainers) return t.tooManyContainers(error.beltSize, error.containers);
      return t.cannotMakeLevel;
    }
    campaign = null;
    card = null;
    tuning = next;
    seed = nextSeed;
    sample = null;
    saveSettings(tuning);
    // The panel now owns the settings: drop URL overrides so a reload shows the same game.
    for (const field of tuningFields) params.delete(field.key);
    params.delete('sample');
    forgetPosition();
    params.set('seed', String(seed));
    history.replaceState(null, '', `?${params}`);
    level = generated;
    rating = rate(level);
    restart();
    return null;
  },
  campaignInfo: () => ({
    stages: stages.map((stage, i) =>
      t.stageLine(i + 1, t.stages[stage.id].name, stageStars(i), (stageLevels[i] ?? []).length * 3),
    ),
    total: t.totalStars(
      stages.reduce((sum, _, i) => sum + stageStars(i), 0),
      stages.length * STAGE_LENGTH * 3,
    ),
  }),
  campaign(stage) {
    if (stage === null) playCampaign(save.stage, save.level);
    else playCampaign(stage, 0);
  },
});

attachPointer(canvas, {
  onTap(point) {
    if (panel.isOpen()) return;
    if (card) {
      card = null;
      return;
    }
    if (state.status === 'won') return changeLevel(1);
    if (isLost(state.status)) return restart();
    const hit = hitContainerBlock(computeLayout(viewport, level), state.containers, point);
    const container = hit && state.containers[hit.container];
    if (hit && container && !play(hit.container, container.blocks.length - hit.index)) {
      refused = { hit, until: performance.now() + REFUSAL_FLASH_MS };
    }
  },
  onHover(point) {
    hoverPoint = point;
  },
});

window.addEventListener('keydown', (event) => {
  if (panel.isOpen() || event.target instanceof HTMLInputElement) return;
  switch (event.key) {
    case 'r':
      return restart();
    case 'n':
      return changeLevel(1);
    case 'b':
      return changeLevel(-1);
    case ' ':
      paused = !paused;
      return;
    case '+':
    case '=':
      speed = Math.min(speed * 1.25, 8);
      return;
    case '-':
      speed = Math.max(speed / 1.25, 0.125);
      return;
  }
});

let last = performance.now();

function frame(now: number): void {
  // Fixed-step simulation; long gaps (background tab) are not replayed.
  const elapsed = Math.min((now - last) / 1000, 0.25);
  last = now;
  if (!paused && !panel.isOpen() && !card) {
    accumulator += elapsed * tuning.ticksPerSecond * speed;
    while (accumulator >= 1) {
      previousCells = snapshot(state);
      tick(state);
      accumulator -= 1;
    }
  }

  // A campaign level just won: count the stars and keep the best ever earned on it.
  const target = campaign ? stageLevels[campaign.stage]?.[campaign.level]?.target : undefined;
  if (campaign && target !== undefined && state.status === 'won' && !result) {
    result = { stars: starsFor(state.picks, target), target };
    const key = starsKey(campaign.stage, seed);
    if (result.stars > (save.stars[key] ?? 0)) {
      save.stars[key] = result.stars;
      writeSave(save);
    }
  }

  const layout = computeLayout(viewport, level);
  if (refused && now >= refused.until) refused = null;
  const hover =
    refused?.hit ??
    (hoverPoint && state.status === 'playing' ? hitContainerBlock(layout, state.containers, hoverPoint) : null);
  const hovered = hover ? state.containers[hover.container] : undefined;
  const capacity = beltCapacity(state);
  const botWins = Object.values(rating.wins).reduce((sum, wins) => sum + wins, 0);
  const stage = campaign ? stages[campaign.stage] : undefined;
  const name =
    campaign && stage
      ? t.hudCampaign(
          campaign.stage + 1,
          stages.length,
          t.stages[stage.id].name,
          campaign.level + 1,
          (stageLevels[campaign.stage] ?? []).length,
        )
      : sample !== null && sample < samples().length
        ? t.hudSample(sample)
        : t.hudSeed(seed);
  const hud = [
    name,
    t.hudRating(t.grades[rating.grade], botWins, rating.games),
    t.hudPicks(state.picks, target),
    t.hudBelt(capacity - freeCells(state), capacity),
    ...(paused ? [t.paused] : []),
    ...(speed === 1 ? [] : [`x${speed.toFixed(2)}`]),
  ].join(' · ');

  draw(ctx, viewport, {
    state,
    layout,
    previousCells,
    alpha: accumulator,
    hover,
    hoverLegal: !!hover && !!hovered && canPick(state, hover.container, hovered.blocks.length - hover.index),
    time: now,
    card,
    result,
    hud,
  });
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
