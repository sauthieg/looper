import { createRunner, type Runner } from './app/runner';
import { readPosition } from './app/share';
import { tensionOf } from './app/tension';
import { createSound } from './audio/sound';
import { createDemonstrator, rate, type Demonstrator, type Rating } from './core/bot';
import {
  firstUnwon,
  isLevelOpen,
  isStageOpen,
  levelAfter,
  levelKey,
  STAGE_LENGTH,
  stages,
  stageStars,
  starsFor,
  starsOn,
  WINS_TO_OPEN_NEXT_STAGE,
  type Stage,
} from './core/campaign';
import { stageLevels } from './core/campaign.levels';
import { canPick } from './core/game';
import { generateLevel, TooManyContainers, type GeneratorParams } from './core/generator';
import { sampleLevels } from './core/levels/sample';
import { beltCapacity, freeCells, isComplete, isLost, nextMachineEvent, travelLimit } from './core/rules';
import type { GameEvent, Level, Rules } from './core/types';
import { t } from './i18n';
import { attachPointer } from './input/pointer';
import { createSurface } from './render/canvas';
import { draw } from './render/draw';
import { createFx } from './render/fx';
import { computeLayout, hitContainerBlock, type BlockHit, type Layout, type Point } from './render/layout';
import { colorOf, MACHINE, PALETTE, SIGNAL, tintOf, WARNING } from './render/shapes';
import { worldNamed, WORLDS, worldOfStage, worldOrDefault, type World } from './render/worlds';
import { loadSave, loadSettings, saveSettings, writeSave } from './storage/storage';
import { defaultTuning, mergeTuning, tuningFields, type Tuning } from './tuning';
import { createConfigPanel } from './ui/config';
import { createScreens, type Action, type StageRow } from './ui/screens';

// ---------------------------------------------------------------------------------------------
// What is being played
// ---------------------------------------------------------------------------------------------

/** Height of the bar above the board, in CSS pixels; the stylesheet uses the same value. */
const BAR_HEIGHT = 44;
/** How long a refused pick stays flashed. */
const REFUSAL_FLASH_MS = 450;
/** Pause between the end of a level and its end screen: time for the last block to land, and for the fireworks. */
const WIN_SCREEN_DELAY_MS = 1700;
const LOSS_SCREEN_DELAY_MS = 900;
/** How many seeds in a row may be stepped over when looking for a winnable free-play level. */
const SKIP_LIMIT = 25;

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('Missing #game canvas');
const { ctx, viewport } = createSurface(canvas);

const params = new URLSearchParams(location.search);
const intParam = (name: string): number | null => {
  const raw = params.get(name);
  const value = raw === null || raw === '' ? NaN : Number(raw);
  return Number.isInteger(value) ? value : null;
};

const save = loadSave();
const sound = createSound(save.muted, save.music);
/** `?unlock` opens every level, for testing. */
const everythingOpen = params.has('unlock');
/**
 * `?world=voyage` and the like play everything in that world, the campaign and the home screen
 * included, to try it. Read once: the address is rewritten as levels change.
 */
const askedWorld = worldNamed(params.get('world'));

/**
 * The campaign level being played; free play, any level with settings chosen in the panel; or
 * the demonstration behind the home screen, where the machine plays by itself.
 */
type Mode = { kind: 'campaign'; stage: number; level: number } | { kind: 'free' } | { kind: 'demo' };
let mode: Mode = { kind: 'free' };

// Free-play settings: defaults, then what the panel last saved, then URL parameters such as `?colors=6`.
let tuning = mergeTuning(mergeTuning(defaultTuning, loadSettings()), Object.fromEntries(params));
let sample = intParam('sample');
let seed = intParam('seed') ?? 1;
/** How hard the free-play level is for the automatic players; campaign levels were rated when chosen. */
let rating: Rating | null = null;

const rulesOf = (settings: Tuning): Rules => ({
  maxLaps: settings.maxLaps,
  beltLimit: settings.beltLimit,
  fillOrder: settings.fillOrder,
  surpriseEvery: settings.surpriseEvery,
  reverseEvery: settings.reverseEvery,
  bridgeEvery: settings.bridgeEvery,
});
/** The level shape the settings ask for: the hidden share only counts when hidden blocks are switched on. */
const shapeOf = (settings: Tuning): GeneratorParams => ({
  ...settings,
  hiddenRatio: settings.hiddenBlocks ? settings.hiddenRatio : 0,
});
const generate = (levelSeed: number, settings: Tuning): Level =>
  generateLevel(levelSeed, shapeOf(settings), rulesOf(settings));
/** The settings of a campaign stage, in the same form as the ones from the settings panel. */
const tuningOfStage = (stage: Stage, base: Tuning): Tuning => ({
  ...base,
  ...stage.params,
  ...stage.rules,
  hiddenBlocks: stage.params.hiddenRatio > 0,
  hiddenRatio: stage.params.hiddenRatio || base.hiddenRatio,
});

const samples = (): Level[] => sampleLevels(rulesOf(tuning));
const freeLevel = (): Level => (sample !== null ? samples()[sample] : undefined) ?? generate(seed, tuning);

// ---------------------------------------------------------------------------------------------
// The game on screen
// ---------------------------------------------------------------------------------------------

/** A level is always loaded, so there is a board behind every screen. */
let runner: Runner = createRunner(generate(1, defaultTuning));
let speed = 1;
let paused = false;
let hoverPoint: Point | null = null;
/** Last pick that was not allowed, flashed for a moment so the tap is not silently ignored. */
let refused: { hit: BlockHit; until: number } | null = null;
const fx = createFx();
/** How far the belt has run, in cells, counting backwards while reversed: it moves the treads. */
let travel = 0;
/** When the music last hit a beat, and when each reading head last played a block. */
let beatAt = -Infinity;
const headsAt = [-Infinity, -Infinity];
/** The key the music plays in: one per stage. */
let mood = 0;
/** Where the level is played. */
let world: World = worldOrDefault(null);
/** Whether the end of the game has had its flourish, and when its end screen is due. */
let outcomeMarked = false;
let endScreenAt: number | null = null;
let endScreenShown = false;

function begin(level: Level, levelMood: number, levelWorld: World): void {
  runner = createRunner(level);
  mood = levelMood;
  world = askedWorld ?? levelWorld;
  sound.setMood(mood);
  resetShell();
}

function restart(): void {
  runner.restart();
  resetShell();
  screens.hide();
}

function resetShell(): void {
  fx.clear();
  tensionNow = 0;
  refused = null;
  paused = false;
  outcomeMarked = false;
  endScreenAt = null;
  endScreenShown = false;
}

/** Rewrites the address to these parameters, or to none. */
function setAddress(search: URLSearchParams | null): void {
  for (const key of [...params.keys()]) params.delete(key);
  search?.forEach((value, key) => params.set(key, value));
  history.replaceState(null, '', search ? `?${params}` : location.pathname);
}

// ---------------------------------------------------------------------------------------------
// Campaign
// ---------------------------------------------------------------------------------------------

const levelOpen = (stage: number, level: number): boolean =>
  everythingOpen || isLevelOpen(save.stars, stageLevels, stage, level);

function playCampaign(stage: number, level: number): void {
  const entered = stages[stage];
  const entry = stageLevels[stage]?.[level];
  if (!entered || !entry) return;
  mode = { kind: 'campaign', stage, level };
  tuning = tuningOfStage(entered, tuning);
  seed = entry.seed;
  sample = null;
  rating = null;
  setAddress(null);
  begin(generate(seed, tuning), stage, worldOfStage(entered.id));

  // The first level of a stage opens on what the stage introduces.
  const text = t.stages[entered.id];
  if (level === 0) {
    screens.show({
      kind: 'message',
      title: t.stageTitle(stage + 1, text.name),
      text: text.intro,
      actions: [{ label: t.start, primary: true, run: () => screens.hide() }],
    });
  } else {
    screens.hide();
  }
}

function showHome(): void {
  if (mode.kind !== 'demo') playDemo();
  const resumeAt = firstUnwon(save.stars, stageLevels);
  const total = stages.reduce((sum, _, stage) => sum + stageStars(save.stars, stageLevels, stage), 0);
  screens.show({
    kind: 'home',
    continueLabel: t.continueAt(resumeAt.stage + 1, resumeAt.level + 1),
    stars: t.totalStars(total, stages.length * STAGE_LENGTH * 3),
    onContinue: () => playCampaign(resumeAt.stage, resumeAt.level),
    onLevels: showLevels,
    onFreePlay: () => {
      playFree();
      panel.open();
    },
  });
}

function showLevels(): void {
  const rows: StageRow[] = stages.map((stage, s) => {
    const levels = stageLevels[s] ?? [];
    const open = everythingOpen || isStageOpen(save.stars, stageLevels, s);
    return {
      title: t.stageTitle(s + 1, t.stages[stage.id].name),
      stars: t.stageStars(stageStars(save.stars, stageLevels, s), levels.length * 3),
      locked: open ? null : t.stageLocked(Math.min(WINS_TO_OPEN_NEXT_STAGE, (stageLevels[s - 1] ?? []).length)),
      levels: levels.map((_, l) => ({
        number: l + 1,
        stars: starsOn(save.stars, stageLevels, s, l),
        open: levelOpen(s, l),
        play: () => playCampaign(s, l),
      })),
    };
  });
  screens.show({ kind: 'levels', stages: rows, onBack: showHome });
}

// ---------------------------------------------------------------------------------------------
// Free play
// ---------------------------------------------------------------------------------------------

function playFree(): void {
  mode = { kind: 'free' };
  let level: Level;
  try {
    level = freeLevel();
  } catch {
    // Saved or URL settings that cannot make a level: start from the defaults instead.
    tuning = defaultTuning;
    level = freeLevel();
  }
  rating = rate(level);
  begin(level, Math.abs(seed), worldOrDefault(tuning.world));
  screens.hide();
}

/** Moves to another free-play level, stepping over the seeds no automatic player could win. */
function changeFreeLevel(delta: number): void {
  const count = samples().length;
  const next = new URLSearchParams();
  if (sample !== null && sample < count) {
    sample = (sample + delta + count) % count;
    next.set('sample', String(sample));
  } else {
    for (let tries = 0; tries < SKIP_LIMIT; tries++) {
      seed += delta;
      if (rate(freeLevel()).winnable) break;
    }
    next.set('seed', String(seed));
  }
  setAddress(next);
  playFree();
}

/** Moves along the campaign without having to win, for testing with the keyboard. */
function changeCampaignLevel(stage: number, level: number, delta: number): void {
  const count = (stageLevels[stage] ?? []).length;
  if (level + delta >= 0 && level + delta < count) return playCampaign(stage, level + delta);
  const other = stage + Math.sign(delta);
  if (other >= 0 && other < stages.length) playCampaign(other, delta > 0 ? 0 : (stageLevels[other] ?? []).length - 1);
}

// ---------------------------------------------------------------------------------------------
// The demonstration behind the home screen
// ---------------------------------------------------------------------------------------------

/** A level where the belt reverses and the bridge comes down, so the machine shows everything it can do. */
const DEMO_TUNING: Tuning = {
  ...defaultTuning,
  beltSize: 14,
  coloredRatio: 0.4,
  maxLaps: 6,
  reverseEvery: 45,
  bridgeEvery: 60,
};
/** It plays a little slower than a level does, and rests a moment between two levels. */
const DEMO_PACE = 0.85;
const DEMO_REST_MS = 2600;
let demoSeed = 1 + Math.floor(Math.random() * 400);
/** The automatic player, how many steps the containers have been still, and what they looked like. */
let demo: { player: Demonstrator; still: number; containers: string } | null = null;
let demoOverAt: number | null = null;

function playDemo(): void {
  mode = { kind: 'demo' };
  demoSeed++;
  // Each level of the demonstration goes to another world.
  begin(generate(demoSeed, DEMO_TUNING), demoSeed, WORLDS[demoSeed % WORLDS.length] ?? world);
  demo = { player: createDemonstrator(demoSeed), still: 0, containers: '' };
  demoOverAt = null;
}

/** After each step of a demonstration: once the belt has settled, the automatic player takes its turn. */
function demonstrate(): void {
  const { state } = runner;
  if (!demo || state.status !== 'playing') return;
  const containers = state.containers.map((c) => `${c.blocks.length}.${c.leaving.length}`).join();
  demo.still = containers === demo.containers ? demo.still + 1 : 0;
  demo.containers = containers;
  const entering = state.containers.some((c) => c.leaving.length > 0);
  const riding = state.belt.some((item) => item !== null);
  if (entering || demo.still <= (riding ? state.belt.length : 3)) return;

  demo.player.play(state);
  demo.still = 0;
}

// ---------------------------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------------------------

const screens = createScreens({
  onMenu: showMenu,
  onRestart: restart,
  onLab: () => panel.open(),
  onSoundToggle: () => {
    sound.setMuted(!sound.muted);
    save.muted = sound.muted;
    writeSave(save);
  },
  isSoundOn: () => !sound.muted,
  onMusicToggle: () => {
    sound.setMusic(!sound.music);
    save.music = sound.music;
    writeSave(save);
  },
  isMusicOn: () => sound.music,
  onPress: () => sound.play('tap'),
});

const panel = createConfigPanel({
  current: () => ({
    tuning,
    seed,
    sample: sample !== null && sample < samples().length ? sample : null,
    position: runner.position,
  }),
  apply(next, nextSeed) {
    try {
      generate(nextSeed, next);
    } catch (error) {
      if (error instanceof TooManyContainers) return t.tooManyContainers(error.beltSize, error.containers);
      return t.cannotMakeLevel;
    }
    tuning = next;
    seed = nextSeed;
    sample = null;
    saveSettings(tuning);
    // The panel now owns the settings: the address only keeps the seed, so a reload shows the same game.
    setAddress(new URLSearchParams({ seed: String(seed) }));
    playFree();
    return null;
  },
});

/** Where "leave this level" goes: the level list in the campaign, the home screen in free play. */
const leave = (): Action =>
  mode.kind === 'campaign' ? { label: t.levels, run: showLevels } : { label: t.home, run: showHome };

function showMenu(): void {
  paused = true;
  screens.show({
    kind: 'message',
    title: t.paused,
    actions: [
      { label: t.resume, primary: true, run: resume },
      { label: t.restart, run: restart },
      leave(),
      ...(mode.kind === 'campaign' ? [{ label: t.home, run: showHome }] : []),
    ],
  });
}

function resume(): void {
  paused = false;
  screens.hide();
}

function showEnd(): void {
  const { state } = runner;
  if (isLost(state.status)) {
    return screens.show({
      kind: 'message',
      title: state.status === 'outOfLaps' ? t.tooManyLaps : t.jammed,
      actions: [{ label: t.retry, primary: true, run: restart }, leave()],
    });
  }

  if (mode.kind !== 'campaign') {
    return screens.show({
      kind: 'message',
      title: t.won,
      actions: [{ label: t.next, primary: true, run: () => changeFreeLevel(1) }, { label: t.replay, run: restart }, leave()],
    });
  }

  // A campaign level won: count the stars and keep the best ever earned on it.
  const { stage, level } = mode;
  const entry = stageLevels[stage]?.[level];
  if (!entry) return;
  const stars = starsFor(state.picks, entry.target);
  const key = levelKey(stage, entry);
  if (stars > (save.stars[key] ?? 0)) {
    save.stars[key] = stars;
    writeSave(save);
  }

  const after = levelAfter(stageLevels, stage, level);
  const next = after && levelOpen(after.stage, after.level) ? after : null;
  const finished = after === null;
  screens.show({
    kind: 'message',
    title: finished ? t.campaignComplete.title : t.won,
    stars,
    text: finished ? t.campaignComplete.text : t.result(state.picks, entry.target),
    actions: [
      ...(next ? [{ label: t.next, primary: true, run: () => playCampaign(next.stage, next.level) }] : []),
      { label: t.replay, primary: next === null, run: restart },
      leave(),
    ],
  });
}

// ---------------------------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------------------------

const busy = (): boolean => screens.isOpen() || panel.isOpen();
const layoutNow = (): Layout => computeLayout(viewport, runner.level, BAR_HEIGHT);
/** Whether the player is the one playing, and may play now. */
const playable = (): boolean => !busy() && mode.kind !== 'demo' && runner.state.status === 'playing';

attachPointer(canvas, {
  onTap(point) {
    if (!playable()) return;
    const layout = layoutNow();
    const hit = hitContainerBlock(layout, runner.state.containers, point);
    const container = hit && runner.state.containers[hit.container];
    if (hit && container) {
      const top = container.blocks.at(-1) ?? 0;
      if (runner.play(hit.container, container.blocks.length - hit.index)) {
        sound.block('pick', top);
      } else {
        sound.play('refuse');
        refused = { hit, until: performance.now() + REFUSAL_FLASH_MS };
      }
    }
  },
  onHover(point) {
    hoverPoint = point;
  },
});

window.addEventListener('keydown', (event) => {
  if (panel.isOpen() || event.target instanceof HTMLInputElement) return;
  if (event.key === 'Escape' && !screens.isOpen()) return showMenu();
  if (screens.isOpen() || mode.kind === 'demo') return;
  const step = (delta: number): void =>
    mode.kind === 'campaign' ? changeCampaignLevel(mode.stage, mode.level, delta) : changeFreeLevel(delta);
  switch (event.key) {
    case 'r':
      return restart();
    case 'n':
      return step(1);
    case 'b':
      return step(-1);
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

// ---------------------------------------------------------------------------------------------
// Flourishes: what the screen and the speakers do about what the game just did
// ---------------------------------------------------------------------------------------------

/** The demonstration is watched, not heard. */
const audible = (): boolean => mode.kind !== 'demo';

function flourishLever(): void {
  const { loop, blockSize } = layoutNow();
  fx.whirl();
  fx.ring(loop.x + loop.w / 2, loop.y + loop.h / 2, MACHINE, blockSize, Math.max(loop.w, loop.h) * 0.62, 0.55, 4);
  fx.jolt(3);
}

function flourishBridge(): void {
  const { bridge, blockSize } = layoutNow();
  if (!bridge) return;
  for (const junction of bridge.junctions) fx.sparks(junction.x, junction.y, MACHINE, 14, 220);
  fx.ring(bridge.center.x, bridge.center.y, MACHINE, blockSize * 0.5, blockSize * 3, 0.45, 3);
  fx.jolt(5);
}

/** Sounds and flourishes for what one step of the game did. `stepSeconds` is how long a step lasts now. */
function react(events: GameEvent[], stepSeconds: number): void {
  if (events.length === 0) return;
  const layout = layoutNow();
  const { slotSize } = layout;
  for (const event of events) {
    // The machine's own moves: the same flourishes and sounds as when the player made them.
    if (event.kind === 'reversed') {
      flourishLever();
      if (audible()) sound.play('reverse');
      continue;
    }
    if (event.kind === 'bridgeDown' || event.kind === 'bridgeUp') {
      flourishBridge();
      if (audible()) sound.play(event.kind === 'bridgeDown' ? 'bridgeClose' : 'bridgeOpen');
      continue;
    }
    const container = runner.state.containers[event.container];
    if (!container) continue;
    const near = layout.containerBlock(container, container.capacity - 1);
    const far = layout.containerBlock(container, 0);
    const middle: Point = { x: (near.x + far.x) / 2, y: (near.y + far.y) / 2 };

    if (event.kind === 'sorted') {
      const tint = tintOf(event.cargo);
      const from = layout.beltPoint(event.fromCell);
      fx.sparks(from.x, from.y, tint, 5, 90);
      if (event.cargo.kind === 'block') {
        // The block lands one step after leaving the belt.
        const to = layout.containerBlock(container, event.place);
        fx.later(stepSeconds * 0.9, () => {
          fx.sparks(to.x, to.y, tint, 9, 130);
          fx.ring(to.x, to.y, tint, slotSize * 0.3, slotSize * 0.95, 0.35, 2);
        });
        if (audible()) sound.block('sort', event.cargo.color, event.place);
      }
    }
    if (event.kind === 'completed') {
      const color = container.blocks.at(-1) ?? 0;
      const tint = colorOf(color);
      fx.later(stepSeconds * 0.9, () => {
        fx.light(event.container);
        fx.ring(middle.x, middle.y, tint, slotSize, slotSize * 3.6, 0.6, 4);
        fx.confetti(middle.x, middle.y, [tint, '#ffffff', SIGNAL], 26, 420);
        fx.jolt(4);
      });
      if (audible()) sound.complete(color);
    }
    if (event.kind === 'unlocked') {
      fx.later(stepSeconds * 0.9, () => {
        fx.light(event.container);
        fx.sparks(near.x, near.y, '#ffffff', 22, 260);
        fx.ring(near.x, near.y, '#ffffff', slotSize * 0.5, slotSize * 2.6, 0.5, 3);
      });
      if (audible()) sound.play('unlock');
    }
    if (event.kind === 'dumped') {
      fx.sparks(near.x, near.y, WARNING, 24, 300);
      fx.ring(middle.x, middle.y, WARNING, slotSize, slotSize * 3, 0.5, 3);
      fx.jolt(9);
      if (audible()) sound.play('dump');
    }
  }
}

/** The level is won: every container goes off in turn round the belt, then fireworks. */
function celebrate(): void {
  if (audible()) sound.play('win');
  const layout = layoutNow();
  const { slotSize } = layout;
  fx.flash('#ffffff', 0.22);
  const filled = runner.state.containers
    .map((container, index) => ({ container, index }))
    .filter(({ container }) => container.blocks.length > 0)
    .sort((a, b) => a.container.cell - b.container.cell);
  filled.forEach(({ container, index }, i) => {
    const near = layout.containerBlock(container, container.capacity - 1);
    const far = layout.containerBlock(container, 0);
    const tint = colorOf(container.blocks[0] ?? 0);
    fx.later(0.15 + i * 0.09, () => {
      fx.light(index);
      fx.ring((near.x + far.x) / 2, (near.y + far.y) / 2, tint, slotSize, slotSize * 4, 0.7, 4);
      fx.confetti(far.x, far.y, [tint, '#ffffff'], 18, 460);
    });
  });
  for (let i = 0; i < 9; i++) {
    fx.later(0.5 + i * 0.3, () => {
      const x = viewport.width * (0.12 + Math.random() * 0.76);
      const y = viewport.height * (0.15 + Math.random() * 0.5);
      const tint = PALETTE[Math.floor(Math.random() * PALETTE.length)] ?? SIGNAL;
      fx.ring(x, y, tint, 4, 70 + Math.random() * 60, 0.7, 3);
      fx.sparks(x, y, tint, 34, 420);
      fx.confetti(x, y, [tint, SIGNAL, '#ffffff'], 16, 380);
    });
  }
}

/** The level is lost: the screen flinches, and the block that ran out of laps bursts. */
function mourn(): void {
  if (audible()) sound.play('lose');
  fx.flash(WARNING, 0.3);
  fx.jolt(14);
  const { state } = runner;
  const layout = layoutNow();
  const limit = travelLimit(state);
  state.belt.forEach((item, cell) => {
    const spent = state.status === 'outOfLaps' && item?.kind === 'block' && item.travelled >= limit;
    if (!item || (state.status === 'outOfLaps' && !spent)) return;
    const p = layout.beltPoint(cell);
    fx.sparks(p.x, p.y, WARNING, spent ? 40 : 8, spent ? 380 : 160);
    if (spent) fx.ring(p.x, p.y, WARNING, layout.blockSize * 0.5, layout.blockSize * 3, 0.6, 4);
  });
}

// ---------------------------------------------------------------------------------------------
// Frame
// ---------------------------------------------------------------------------------------------

/**
 * The music has two reading heads, facing each other across the belt, each in the middle of
 * one half: with the bridge down, each loop keeps its own.
 */
function headCells(): number[] {
  const size = runner.state.belt.length;
  const quarter = Math.floor(size / 4);
  return [quarter, quarter + Math.floor(size / 2)];
}

/** How much of the level is sorted, 0 to 1: the share of its blocks sitting in completed containers. */
function progress(): number {
  const { containers, belt } = runner.state;
  const all =
    containers.reduce((sum, c) => sum + c.blocks.length + c.leaving.length, 0) + belt.filter((item) => item !== null).length;
  const sorted = containers.reduce((sum, c) => sum + (isComplete(c) ? c.blocks.length : 0), 0);
  return all > 0 ? sorted / all : 0;
}

/** After each step of the belt: flourishes, the automatic player's turn if it is playing, and the music. */
function afterStep(events: GameEvent[], nth: number, stepSeconds: number): void {
  react(events, stepSeconds);
  if (mode.kind === 'demo') demonstrate();

  const { state } = runner;
  const now = performance.now();
  if (state.ticks % 4 === 0) beatAt = now;
  const notes = headCells().flatMap((cell, head) => {
    const item = state.belt[cell];
    const before = item ? runner.previousCells.get(item.id) : undefined;
    if (!item || before === undefined || before === cell) return [];
    headsAt[head] = now;
    return [{ color: item.kind === 'block' ? item.color : -1, head }];
  });
  tensionNow = tensionOf(state);
  if (!audible()) return;
  const limit = travelLimit(state);
  const coming = nextMachineEvent(state);
  const moved = events.some((event) => event.kind === 'reversed' || event.kind === 'bridgeDown' || event.kind === 'bridgeUp');
  sound.step({
    index: state.ticks,
    seconds: stepSeconds,
    progress: progress(),
    alarm: limit > 0 && state.belt.some((item) => item?.kind === 'block' && limit - item.travelled <= state.belt.length),
    notes,
    delay: nth * stepSeconds,
    tension: tensionNow,
    // The music builds up to a machine event from the moment it is announced, and lands on the
    // step the machine moves: 0, said outright, since the next move may already be announced.
    eventIn: moved ? 0 : coming?.announced ? coming.steps : null,
  });
}

/** The tension of the game after its last step, and what the screen shows of it. */
let tensionNow = 0;
let tensionShown = 0;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let last = performance.now();
let cursor = '';

function frame(now: number): void {
  // Fixed-step simulation; long gaps (background tab) are not replayed.
  const elapsed = Math.min((now - last) / 1000, 0.25);
  last = now;
  const demoing = mode.kind === 'demo';
  const running = demoing ? screens.current() === 'home' && !panel.isOpen() : !paused && !busy();
  if (running) {
    const pace = tuning.ticksPerSecond * (demoing ? DEMO_PACE : speed);
    const direction = runner.state.direction;
    let nth = 0;
    runner.advance(elapsed * pace, (events) => afterStep(events, nth++, 1 / pace));
    if (runner.state.status === 'playing') travel += elapsed * pace * direction;
  }
  fx.update(elapsed, runner.state.direction, runner.state.split);
  // What the screen shows of the tension follows the game without jumping.
  tensionShown += (tensionNow - tensionShown) * Math.min(1, elapsed * 2.5);

  const { state } = runner;
  if (state.status !== 'playing' && !outcomeMarked) {
    outcomeMarked = true;
    if (state.status === 'won') celebrate();
    else mourn();
  }
  if (demoing) {
    // The demonstration goes on to another level by itself.
    if (state.status !== 'playing') demoOverAt ??= now + DEMO_REST_MS;
    if (demoOverAt !== null && now >= demoOverAt) playDemo();
  } else if (state.status !== 'playing' && !endScreenShown) {
    endScreenAt ??= now + (state.status === 'won' ? WIN_SCREEN_DELAY_MS : LOSS_SCREEN_DELAY_MS);
    if (now >= endScreenAt && !busy()) {
      endScreenShown = true;
      showEnd();
    }
  }

  if (refused && now >= refused.until) refused = null;

  const layout = layoutNow();
  const pointed = hoverPoint && playable() ? hoverPoint : null;
  const hover = refused?.hit ?? (pointed ? hitContainerBlock(layout, state.containers, pointed) : null);
  const hovered = hover ? state.containers[hover.container] : undefined;
  const hoverLegal = !!hover && !!hovered && canPick(state, hover.container, hovered.blocks.length - hover.index);

  const wanted = hover && hoverLegal ? 'pointer' : 'default';
  if (wanted !== cursor) {
    cursor = wanted;
    if (canvas) canvas.style.cursor = wanted;
  }

  draw(ctx, viewport, {
    state,
    layout,
    previousCells: runner.previousCells,
    lastEvents: runner.lastEvents,
    alpha: runner.alpha,
    hover,
    hoverLegal,
    fx,
    top: BAR_HEIGHT,
    time: now,
    travel,
    beat: Math.exp(-Math.max(now - beatAt, 0) / 170),
    spectrum: running && audible() ? sound.spectrum() : null,
    accent: world.accent,
    backdrop: world.backdrop,
    dark: world.dark,
    tension: tensionShown,
    elapsed,
    still: reducedMotion.matches,
    heads: headCells().map((cell, head) => ({ cell, lit: Math.exp(-Math.max(now - (headsAt[head] ?? -Infinity), 0) / 220) })),
  });
  updateBar();
  requestAnimationFrame(frame);
}

function updateBar(): void {
  if (mode.kind === 'demo') return;
  const { state } = runner;
  const capacity = beltCapacity(state);
  const belt = t.barBelt(capacity - freeCells(state), capacity);
  const extras = [...(paused ? [t.paused] : []), ...(speed === 1 ? [] : [`x${speed.toFixed(2)}`])];

  if (mode.kind === 'campaign') {
    const stage = stages[mode.stage];
    const levels = stageLevels[mode.stage] ?? [];
    return screens.setBar({
      title: t.barCampaign(mode.stage + 1, mode.level + 1, levels.length),
      detail: [stage ? t.stages[stage.id].name : '', ...extras].join(' · '),
      picks: t.barPicks(state.picks, levels[mode.level]?.target),
      belt,
      lab: false,
    });
  }
  const wins = rating ? Object.values(rating.wins).reduce((sum, n) => sum + n, 0) : 0;
  screens.setBar({
    title: sample !== null && sample < samples().length ? t.barSample(sample) : t.barSeed(seed),
    detail: [...(rating ? [t.barRating(t.grades[rating.grade], wins, rating.games)] : []), ...extras].join(' · '),
    picks: t.barPicks(state.picks, undefined),
    belt,
    lab: true,
  });
}

// ---------------------------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------------------------

// The address decides where the game opens:
// - a level or a setting (`?seed=`, `?colors=`, a share link): free play, replaying a shared position;
// - `?stage=2&level=3`: that campaign level;
// - nothing: the home screen, over the machine playing by itself.
// The world is a matter of looks: `?world=` alone does not leave the home screen or the campaign.
const settingKeys = tuningFields.map((field) => field.key).filter((key) => key !== 'world');
const asksForFreePlay = ['seed', 'sample', 'at', ...settingKeys].some((key) => params.has(key));
const stageParam = intParam('stage');

if (asksForFreePlay) {
  const shared = readPosition(params);
  playFree();
  if (shared) {
    runner.replay(shared);
    paused = true;
  }
} else if (stageParam !== null) {
  const stage = Math.min(Math.max(stageParam - 1, 0), stages.length - 1);
  const lastLevel = (stageLevels[stage] ?? []).length - 1;
  playCampaign(stage, Math.min(Math.max((intParam('level') ?? 1) - 1, 0), lastLevel));
} else {
  showHome();
}

// Offline play and "add to home screen", once built; a service worker would only get in the way of development.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js');
}

requestAnimationFrame(frame);
