import { createRunner, type Runner } from './app/runner';
import { readPosition } from './app/share';
import { createSound } from './audio/sound';
import { rate, type Rating } from './core/bot';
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
import { beltCapacity, freeCells, isLost } from './core/rules';
import type { GameEvent, Level, Rules } from './core/types';
import { t } from './i18n';
import { attachPointer } from './input/pointer';
import { createSurface } from './render/canvas';
import { draw, type Effect } from './render/draw';
import { computeLayout, hitContainerBlock, type BlockHit, type Layout, type Point } from './render/layout';
import { loadSave, loadSettings, saveSettings, writeSave } from './storage/storage';
import { defaultTuning, mergeTuning, tuningFields, type Tuning } from './tuning';
import { createConfigPanel } from './ui/config';
import { createScreens, type Action, type StageRow } from './ui/screens';

// ---------------------------------------------------------------------------------------------
// What is being played
// ---------------------------------------------------------------------------------------------

/** Height of the bar above the board, in CSS pixels; the stylesheet uses the same value. */
const BAR_HEIGHT = 44;
/** How long a refused pick stays flashed, and how long a flourish lasts. */
const REFUSAL_FLASH_MS = 450;
const EFFECT_MS = 600;
/** Pause between the end of a level and its end screen, so the last block is seen landing. */
const END_SCREEN_DELAY_MS = 500;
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
const sound = createSound(save.muted);
/** `?unlock` opens every level, for testing. */
const everythingOpen = params.has('unlock');

/** The campaign level being played, or free play: any level, with settings chosen in the panel. */
type Mode = { kind: 'campaign'; stage: number; level: number } | { kind: 'free' };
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
let effects: (Effect & { start: number })[] = [];
/** When the end screen of the game just finished is due; null while playing. */
let endScreenAt: number | null = null;
let endScreenShown = false;

function begin(level: Level): void {
  runner = createRunner(level);
  resetShell();
}

function restart(): void {
  runner.restart();
  resetShell();
  screens.hide();
}

function resetShell(): void {
  effects = [];
  refused = null;
  paused = false;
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
  begin(generate(seed, tuning));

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
  begin(level);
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
    sound.play('lose');
    return screens.show({
      kind: 'message',
      title: state.status === 'outOfLaps' ? t.tooManyLaps : t.jammed,
      actions: [{ label: t.retry, primary: true, run: restart }, leave()],
    });
  }

  sound.play('win');
  if (mode.kind === 'free') {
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

attachPointer(canvas, {
  onTap(point) {
    if (busy() || runner.state.status !== 'playing') return;
    const hit = hitContainerBlock(layoutNow(), runner.state.containers, point);
    const container = hit && runner.state.containers[hit.container];
    if (!hit || !container) return;
    if (runner.play(hit.container, container.blocks.length - hit.index)) {
      sound.play('pick');
    } else {
      sound.play('refuse');
      refused = { hit, until: performance.now() + REFUSAL_FLASH_MS };
    }
  },
  onHover(point) {
    hoverPoint = point;
  },
});

window.addEventListener('keydown', (event) => {
  if (panel.isOpen() || event.target instanceof HTMLInputElement) return;
  if (event.key === 'Escape' && !screens.isOpen()) return showMenu();
  if (screens.isOpen()) return;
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
// Frame
// ---------------------------------------------------------------------------------------------

/** Sounds and flourishes for what the game just did. */
function react(events: GameEvent[], now: number): void {
  for (const event of events) {
    if (event.kind === 'sorted' && event.cargo.kind === 'block') sound.play('sort', 1 + event.place * 0.07);
    if (event.kind === 'dumped') sound.play('dump');
    if (event.kind === 'completed' || event.kind === 'unlocked') {
      sound.play(event.kind === 'completed' ? 'complete' : 'unlock');
      effects.push({ kind: event.kind, container: event.container, age: 0, start: now });
    }
  }
}

let last = performance.now();

function frame(now: number): void {
  // Fixed-step simulation; long gaps (background tab) are not replayed.
  const elapsed = Math.min((now - last) / 1000, 0.25);
  last = now;
  if (!paused && !busy()) react(runner.advance(elapsed * tuning.ticksPerSecond * speed), now);

  const { state } = runner;
  if (state.status !== 'playing' && !endScreenShown) {
    endScreenAt ??= now + END_SCREEN_DELAY_MS;
    if (now >= endScreenAt && !busy()) {
      endScreenShown = true;
      showEnd();
    }
  }

  effects = effects
    .map((effect) => ({ ...effect, age: (now - effect.start) / EFFECT_MS }))
    .filter((effect) => effect.age < 1);
  if (refused && now >= refused.until) refused = null;

  const layout = layoutNow();
  const pointed = hoverPoint && state.status === 'playing' && !busy() ? hoverPoint : null;
  const hover = refused?.hit ?? (pointed ? hitContainerBlock(layout, state.containers, pointed) : null);
  const hovered = hover ? state.containers[hover.container] : undefined;

  draw(ctx, viewport, {
    state,
    layout,
    previousCells: runner.previousCells,
    lastEvents: runner.lastEvents,
    alpha: runner.alpha,
    hover,
    hoverLegal: !!hover && !!hovered && canPick(state, hover.container, hovered.blocks.length - hover.index),
    effects,
    top: BAR_HEIGHT,
    time: now,
  });
  updateBar();
  requestAnimationFrame(frame);
}

function updateBar(): void {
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
// - nothing: the home screen, over the level the player would continue with.
const asksForFreePlay = ['seed', 'sample', 'at', ...tuningFields.map((field) => field.key)].some((key) =>
  params.has(key),
);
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
  const resumeAt = firstUnwon(save.stars, stageLevels);
  playCampaign(resumeAt.stage, resumeAt.level);
  showHome();
}

// Offline play and "add to home screen", once built; a service worker would only get in the way of development.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js');
}

requestAnimationFrame(frame);
