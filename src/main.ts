import { canPick, createGame, pick, tick } from './core/game';
import { generateLevel } from './core/generator';
import { sampleLevels } from './core/levels/sample';
import { beltCapacity, freeCells } from './core/rules';
import type { GameState, Level, Rules } from './core/types';
import { attachPointer } from './input/pointer';
import { createSurface } from './render/canvas';
import { draw } from './render/draw';
import { computeLayout, hitContainerBlock, type BlockHit, type Point } from './render/layout';
import { loadSettings, saveSettings } from './storage/storage';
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

const rulesOf = (t: Tuning): Rules => ({
  maxLaps: t.maxLaps,
  beltLimit: t.beltLimit,
  sameColorPicks: t.sameColorPicks,
  hiddenRatio: t.hiddenBlocks ? t.hiddenRatio : 0,
  fillOrder: t.fillOrder,
  surpriseEvery: t.surpriseEvery,
});

// A level is either a hand-written sample (`?sample=`) or generated from a seed (`?seed=`).
let sample = intParam('sample');
let seed = intParam('seed') ?? 1;
let speed = 1;
let paused = false;
let hoverPoint: Point | null = null;
/** Last pick that was not allowed, flashed for a moment so the tap is not silently ignored. */
let refused: { hit: BlockHit; until: number } | null = null;
const REFUSAL_FLASH_MS = 450;

const samples = (): Level[] => sampleLevels(rulesOf(tuning));
const buildLevel = (): Level =>
  (sample !== null ? samples()[sample] : undefined) ?? generateLevel(seed, tuning, rulesOf(tuning));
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
let state = createGame(level);
let previousCells = snapshot(state);
let accumulator = 0;

/** Picks made since the level started, kept so the position can be shared and replayed. */
let moves: Move[] = [];

function restart(): void {
  state = createGame(level);
  previousCells = snapshot(state);
  accumulator = 0;
  refused = null;
  moves = [];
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
  while (state.ticks < shared.ticks && !state.expired) {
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

function changeLevel(delta: number): void {
  const count = samples().length;
  if (sample !== null && sample < count) {
    sample = (sample + delta + count) % count;
    params.set('sample', String(sample));
  } else {
    seed += delta;
    params.set('seed', String(seed));
  }
  forgetPosition();
  history.replaceState(null, '', `?${params}`);
  level = buildLevel();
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
      generated = generateLevel(nextSeed, next, rulesOf(next));
    } catch (error) {
      return error instanceof Error ? error.message : 'These settings cannot make a level';
    }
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
    restart();
    return null;
  },
});

attachPointer(canvas, {
  onTap(point) {
    if (panel.isOpen()) return;
    if (state.status === 'won') return changeLevel(1);
    if (state.status === 'lost') return restart();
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
  if (!paused && !panel.isOpen()) {
    accumulator += elapsed * tuning.ticksPerSecond * speed;
    while (accumulator >= 1) {
      previousCells = snapshot(state);
      tick(state);
      accumulator -= 1;
    }
  }

  const layout = computeLayout(viewport, level);
  if (refused && now >= refused.until) refused = null;
  const hover =
    refused?.hit ??
    (hoverPoint && state.status === 'playing' ? hitContainerBlock(layout, state.containers, hoverPoint) : null);
  const hovered = hover ? state.containers[hover.container] : undefined;
  const capacity = beltCapacity(state);
  const name = sample !== null && sample < samples().length ? `Sample ${sample}` : `Seed ${seed}`;

  draw(ctx, viewport, {
    state,
    layout,
    previousCells,
    alpha: accumulator,
    hover,
    hoverLegal: !!hover && !!hovered && canPick(state, hover.container, hovered.blocks.length - hover.index),
    time: now,
    hud: `${name} · Picks ${state.picks} · Belt ${capacity - freeCells(state)}/${capacity}${paused ? ' · Paused' : ''}${speed === 1 ? '' : ` · x${speed.toFixed(2)}`}`,
  });
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
