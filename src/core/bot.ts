import { canPick, createGame, pick, tick } from './game';
import { createRng, type Rng } from './rng';
import { isComplete, matches } from './rules';
import type { Color, Container, GameState, Level } from './types';

/**
 * How carefully an automatic player chooses its picks.
 * - `random`: any allowed pick.
 * - `sensible`: only picks whose blocks all have somewhere to go, when there is one.
 * - `greedy`: weighs where each block would land, and avoids undoing finished work.
 */
export type Skill = 'random' | 'sensible' | 'greedy';
export const SKILLS: Skill[] = ['random', 'sensible', 'greedy'];

export interface Playout {
  won: boolean;
  picks: number;
}

interface Move {
  container: number;
  count: number;
}

/** Containers in the order a block leaving `source` passes them, the source itself last. */
function downstream(state: GameState, source: Container): Container[] {
  const size = state.belt.length;
  const distance = (c: Container): number => (c === source ? size : (c.cell - source.cell + size) % size);
  return [...state.containers].sort((a, b) => distance(a) - distance(b));
}

/** Where a block of this color leaving `source` would be sorted, as things stand; null if nowhere. */
function destination(state: GameState, route: Container[], source: Container, color: Color): Container | null {
  return route.find((c) => c !== source && matches(state, c, color)) ?? null;
}

/** Whether the container already holds only what it is meant to end up with. */
function onTrack(container: Container): boolean {
  if (container.hidden.some(Boolean)) return false;
  if (container.pattern) return container.blocks.every((color, i) => color === container.pattern?.[i]);
  const [first] = container.blocks;
  return container.blocks.every((color) => color === first) && (container.color === null || container.color === first);
}

function worth(state: GameState, move: Move): number {
  const source = state.containers[move.container];
  if (!source) return -Infinity;
  const route = downstream(state, source);
  const stranded = state.travelLimit > 0 ? -8 : -2;
  let value = 0;

  // Taking apart something that is already right is rarely a good idea.
  if (onTrack(source) && source.blocks.length > 1) value -= isComplete(source) ? 12 : 5;

  const first = source.blocks.length - move.count;
  source.blocks.slice(first).forEach((color, i) => {
    // A block the player cannot see could be anything: sending it out is a gamble.
    if (source.hidden[first + i]) {
      value += stranded / 2;
      return;
    }
    const target = destination(state, route, source, color);
    if (!target) value += stranded;
    else if (target.blocks.length === 0 && !target.pattern && target.color === null) value -= 0.5;
    else if (onTrack(target)) value += 3 + target.blocks.length / target.capacity;
    else value -= 1;
  });
  return value;
}

function choose(state: GameState, skill: Skill, rng: Rng): Move | null {
  const moves: Move[] = [];
  state.containers.forEach((container, c) => {
    for (let count = 1; count <= container.blocks.length; count++) {
      if (canPick(state, c, count)) moves.push({ container: c, count });
    }
  });
  if (moves.length === 0) return null;
  const any = (list: Move[]): Move | null => list[rng.int(list.length)] ?? null;
  if (skill === 'random') return any(moves);

  if (skill === 'sensible') {
    const homed = moves.filter((move) => {
      const source = state.containers[move.container];
      if (!source) return false;
      const route = downstream(state, source);
      const first = source.blocks.length - move.count;
      return source.blocks
        .slice(first)
        .every((color, i) => !source.hidden[first + i] && destination(state, route, source, color));
    });
    return any(homed.length > 0 ? homed : moves.filter((move) => move.count === 1));
  }

  let best: Move | null = null;
  let bestValue = -Infinity;
  for (const move of moves) {
    const value = worth(state, move) + rng.next() * 2;
    if (value > bestValue) {
      best = move;
      bestValue = value;
    }
  }
  return best;
}

/** Lets the belt run until a whole lap passes without anything entering or leaving a container. */
function settle(state: GameState): void {
  const signature = (): number =>
    state.containers.reduce((sum, c, i) => sum + (c.blocks.length + c.leaving.length * 31) * (i + 1), 0) +
    state.containers.filter((c) => c.opensWith !== null).length * 7919;
  let last = signature();
  let quiet = 0;
  while (state.status === 'playing' && quiet <= state.belt.length) {
    tick(state);
    const now = signature();
    quiet = now === last && state.containers.every((c) => c.leaving.length === 0) ? quiet + 1 : 0;
    last = now;
  }
}

/**
 * Plays one whole game of the level, with the real rules. The player is patient: it waits for
 * the belt to settle before each pick, so it never relies on fast fingers.
 */
export function playout(level: Level, skill: Skill, seed: number): Playout {
  const state = createGame(level);
  const rng = createRng(seed);
  const blocks = level.containers.reduce((sum, c) => sum + c.blocks.length, 0);
  const patience = blocks * 12;
  let idle = 0;

  while (state.status === 'playing' && state.picks < patience && idle < 3) {
    const move = choose(state, skill, rng);
    if (move && pick(state, move.container, move.count)) idle = 0;
    else idle++;
    settle(state);
  }
  return { won: state.status === 'won', picks: state.picks };
}

export interface Rating {
  /** Games played by each kind of automatic player. */
  playouts: number;
  wins: Record<Skill, number>;
  /** At least one automatic player won. Not finding a win does not prove there is none. */
  winnable: boolean;
  /** Fewest picks among the wins. */
  fewestPicks: number | null;
  /** From 0, everyone wins, to 1, nobody does; careless players count for less than careful ones. */
  difficulty: number;
  grade: Grade;
}

const WEIGHTS: Record<Skill, number> = { random: 0.2, sensible: 0.3, greedy: 0.5 };
/** A difficulty in words; `noWin` when no automatic player won. */
export type Grade = 'veryEasy' | 'easy' | 'medium' | 'hard' | 'veryHard' | 'noWin';
const GRADES: [number, Grade][] = [
  [0.2, 'veryEasy'],
  [0.4, 'easy'],
  [0.6, 'medium'],
  [0.8, 'hard'],
  [Infinity, 'veryHard'],
];

/**
 * Measures a level, with the rules it comes with, by letting automatic players of three skill
 * levels play it. Always the same result for the same level.
 */
export function rate(level: Level, playouts = 12): Rating {
  const wins: Record<Skill, number> = { random: 0, sensible: 0, greedy: 0 };
  let fewestPicks: number | null = null;
  let ease = 0;
  SKILLS.forEach((skill, s) => {
    for (let k = 0; k < playouts; k++) {
      const result = playout(level, skill, 1 + s * 1000 + k);
      if (!result.won) continue;
      wins[skill]++;
      fewestPicks = Math.min(fewestPicks ?? Infinity, result.picks);
    }
    ease += (WEIGHTS[skill] * wins[skill]) / playouts;
  });

  const difficulty = 1 - ease;
  const winnable = fewestPicks !== null;
  const grade = winnable ? (GRADES.find(([limit]) => difficulty < limit)?.[1] ?? 'veryHard') : 'noWin';
  return { playouts, wins, winnable, fewestPicks, difficulty, grade };
}

/** Rates several levels and returns the winnable ones, easiest first. */
export function rankByDifficulty<T>(items: T[], levelOf: (item: T) => Level): { item: T; rating: Rating }[] {
  return items
    .map((item) => ({ item, rating: rate(levelOf(item)) }))
    .filter(({ rating }) => rating.winnable)
    .sort((a, b) => a.rating.difficulty - b.rating.difficulty);
}

/**
 * Fewest picks in which the careful automatic players win the level, over many more games than
 * a rating plays; null if they never win. Used as the target a player is measured against.
 */
export function fewestPicks(level: Level, games = 150): number | null {
  let fewest: number | null = null;
  for (let k = 0; k < games; k++) {
    const result = playout(level, k % 3 === 0 ? 'sensible' : 'greedy', 5000 + k);
    if (result.won) fewest = Math.min(fewest ?? Infinity, result.picks);
  }
  return fewest;
}
