import { canPick, createGame, pick, tick } from './game';
import { createRng, type Rng } from './rng';
import {
  ANNOUNCE_STEPS,
  hasHiddenBlocks,
  isComplete,
  isLocked,
  isLost,
  isOnTrack,
  loopFrom,
  travelLimit,
  wouldTake,
} from './rules';
import type { Color, Container, GameState, Level } from './types';

/**
 * How carefully an automatic player chooses its picks.
 * - `random`: any allowed pick.
 * - `sensible`: only picks whose blocks all have somewhere to go, when there is one.
 * - `greedy`: weighs where each block would land, and avoids undoing finished work.
 * - `planner`: tries every pick on a copy of the game, lets the belt settle, and keeps the one
 *   that leaves the best position. Much slower, and much closer to a thoughtful player.
 */
export type Skill = 'random' | 'sensible' | 'greedy' | 'planner';
export const SKILLS: Skill[] = ['random', 'sensible', 'greedy', 'planner'];

export interface Playout {
  won: boolean;
  picks: number;
}

interface Move {
  container: number;
  count: number;
}

/**
 * Containers in the order a block leaving `source` passes them, the source itself last. With
 * the bridge closed, the containers of the other loop are out of reach and left out.
 */
function downstream(state: GameState, source: Container): Container[] {
  const order = new Map(loopFrom(state, source.cell).map((cell, i) => [cell, i]));
  const reached = state.containers.filter((c) => c !== source && order.has(c.cell));
  return [...reached.sort((a, b) => (order.get(a.cell) ?? 0) - (order.get(b.cell) ?? 0)), source];
}

/** Where a block of this color leaving `source` would be sorted, as things stand; null if nowhere. */
function destination(state: GameState, route: Container[], source: Container, color: Color): Container | null {
  return route.find((c) => c !== source && wouldTake(state, c, { kind: 'block', color })) ?? null;
}

/** Whether the container holds only what it is meant to end up with, as far as the player can tell. */
const onTrack = (container: Container): boolean => isOnTrack(container) && !hasHiddenBlocks(container);

function worth(state: GameState, move: Move): number {
  const source = state.containers[move.container];
  if (!source) return -Infinity;
  const route = downstream(state, source);
  const stranded = travelLimit(state) > 0 ? -8 : -2;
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
    else if (target.blocks.length === 0 && target.goal === null) value -= 0.5;
    else if (onTrack(target)) value += 3 + target.blocks.length / target.capacity;
    else value -= 1;
  });
  return value;
}

/** How many blocks, from the bottom, already sit where they could stay. */
function settledDepth(container: Container): number {
  const wanted = (i: number): Color | undefined => (container.goal ? container.goal[i] : container.blocks[0]);
  let depth = 0;
  while (depth < container.blocks.length && !container.hidden[depth] && container.blocks[depth] === wanted(depth)) {
    depth++;
  }
  return depth;
}

/** How promising a position is: blocks gathered where they belong, little in the way, room to move. */
function appraise(state: GameState): number {
  if (state.status === 'won') return 1e6;
  if (isLost(state.status)) return -1e6;
  let value = 0;
  for (const container of state.containers) {
    const depth = settledDepth(container);
    const above = container.blocks.length - depth;
    // Gathering pays more than proportionally; anything on top of a good start is in the way.
    value += depth * depth - above * (depth > 0 ? 2 : 1);
    if (isComplete(container)) value += 6;
    if (container.blocks.length === 0 && !isLocked(container)) value += 2;
    if (isLocked(container)) value -= 6;
    if (container.key !== null) value -= 3;
  }
  // Blocks still riding have no home yet: a liability, worse under a lap limit.
  const riding = state.belt.filter((item) => item !== null).length;
  return value - riding * (travelLimit(state) > 0 ? 6 : 3);
}

/** The position as text, to recognise one already seen. */
const fingerprint = (state: GameState): string =>
  state.containers.map((c) => `${c.blocks.join(',')}${isLocked(c) ? 'L' : ''}`).join('|') +
  `#${state.belt.filter((item) => item !== null).length}${state.direction < 0 ? 'R' : ''}${state.split ? 'S' : ''}`;

function allowedMoves(state: GameState): Move[] {
  const moves: Move[] = [];
  state.containers.forEach((container, c) => {
    for (let count = 1; count <= container.blocks.length; count++) {
      if (canPick(state, c, count)) moves.push({ container: c, count });
    }
  });
  return moves;
}

/**
 * What the player can know of the game ahead: the copy a careful player imagines. It has no
 * idea when the machine will next reverse the belt or lower the bridge until that is announced,
 * so those moves are pushed out of sight; an announced one stays. The bridge going back up is
 * no surprise: it always stays down for the same time.
 */
function foresee(state: GameState): GameState {
  const trial = structuredClone(state);
  const unannounced = (at: number): boolean => at - state.ticks > ANNOUNCE_STEPS;
  if (unannounced(trial.nextReverse)) trial.nextReverse = Infinity;
  if (!trial.split && unannounced(trial.nextBridge)) trial.nextBridge = Infinity;
  // Nor does it know when the machine will move after that.
  trial.rules = { ...trial.rules, reverseEvery: 0, bridgeEvery: 0 };
  return trial;
}

/** Tries each pick on a copy of the game and returns the one leading to the best new position. */
function plan(state: GameState, rng: Rng, seen: Set<string>): Move | null {
  let best: Move | null = null;
  let bestValue = -Infinity;
  for (const move of allowedMoves(state)) {
    const trial = foresee(state);
    pick(trial, move.container, move.count);
    settle(trial);
    // The copy reveals what the pick uncovers; the planner must not learn it before the player would.
    trial.containers.forEach((container, c) => {
      state.containers[c]?.hidden.forEach((wasHidden, i) => {
        if (wasHidden && i < container.hidden.length) container.hidden[i] = true;
      });
    });
    // Going back to a position already seen is going round in circles.
    const value = appraise(trial) - (seen.has(fingerprint(trial)) ? 40 : 0) + rng.next();
    if (value > bestValue) {
      best = move;
      bestValue = value;
    }
  }
  return best;
}

/** Whether every block of the pick has somewhere to go, as far as the player can tell. */
function allHomed(state: GameState, move: Move): boolean {
  const source = state.containers[move.container];
  if (!source) return false;
  const route = downstream(state, source);
  const first = source.blocks.length - move.count;
  return source.blocks.slice(first).every((color, i) => !source.hidden[first + i] && destination(state, route, source, color));
}

function choose(state: GameState, skill: Skill, rng: Rng): Move | null {
  const moves = allowedMoves(state);
  if (moves.length === 0) return null;
  const any = (list: Move[]): Move | null => list[rng.int(list.length)] ?? null;
  if (skill === 'random') return any(moves);

  if (skill === 'sensible') {
    const homed = moves.filter((move) => allHomed(state, move));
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

/** A careful player taking one pick at a time on a game someone else runs: the game showing itself off. */
export interface Demonstrator {
  /** Makes its next pick on the game; false if it found none to make. */
  play(state: GameState): boolean;
}

export function createDemonstrator(seed: number): Demonstrator {
  const rng = createRng(seed);
  const seen = new Set<string>();
  return {
    play(state) {
      seen.add(fingerprint(state));
      const move = plan(state, rng, seen);
      return move !== null && pick(state, move.container, move.count);
    },
  };
}

/** Lets the belt run until a whole lap passes without anything entering or leaving a container. */
function settle(state: GameState): void {
  const signature = (): number =>
    state.containers.reduce((sum, c, i) => sum + (c.blocks.length + c.leaving.length * 31) * (i + 1), 0) +
    state.containers.filter(isLocked).length * 7919;
  let last = signature();
  let quiet = 0;
  // The limit is far beyond what any belt needs to settle: a guard, not a rule.
  for (let ticks = 0; state.status === 'playing' && quiet <= state.belt.length && ticks < 400 * state.belt.length; ticks++) {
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
  const patience = blocks * (skill === 'planner' ? 5 : 12);
  const seen = new Set<string>();
  let idle = 0;

  while (state.status === 'playing' && state.picks < patience && idle < 3) {
    seen.add(fingerprint(state));
    const move = skill === 'planner' ? plan(state, rng, seen) : choose(state, skill, rng);
    if (move && pick(state, move.container, move.count)) idle = 0;
    else idle++;
    settle(state);
  }
  return { won: state.status === 'won', picks: state.picks };
}

export interface Rating {
  /** Games played in all, by all the automatic players. */
  games: number;
  wins: Record<Skill, number>;
  /** At least one automatic player won. Not finding a win does not prove there is none. */
  winnable: boolean;
  /** Fewest picks among the wins. */
  fewestPicks: number | null;
  /** From 0, everyone wins, to 1, nobody does; careless players count for less than careful ones. */
  difficulty: number;
  grade: Grade;
}

/** How much each player's win rate counts, and how many games it plays: the planner is slow, so few. */
const WEIGHTS: Record<Skill, number> = { random: 0.1, sensible: 0.2, greedy: 0.3, planner: 0.4 };
const GAMES: Record<Skill, number> = { random: 12, sensible: 12, greedy: 12, planner: 4 };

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
 * Measures a level, with the rules it comes with, by letting automatic players of four skill
 * levels play it. Always the same result for the same level.
 */
export function rate(level: Level): Rating {
  const wins: Record<Skill, number> = { random: 0, sensible: 0, greedy: 0, planner: 0 };
  let fewestPicks: number | null = null;
  let ease = 0;
  let games = 0;
  SKILLS.forEach((skill, s) => {
    for (let k = 0; k < GAMES[skill]; k++) {
      const result = playout(level, skill, 1 + s * 1000 + k);
      if (!result.won) continue;
      wins[skill]++;
      fewestPicks = Math.min(fewestPicks ?? Infinity, result.picks);
    }
    games += GAMES[skill];
    ease += (WEIGHTS[skill] * wins[skill]) / GAMES[skill];
  });

  const difficulty = 1 - ease;
  const winnable = fewestPicks !== null;
  const grade = winnable ? (GRADES.find(([limit]) => difficulty < limit)?.[1] ?? 'veryHard') : 'noWin';
  return { games, wins, winnable, fewestPicks, difficulty, grade };
}

/** Rates several levels and returns the winnable ones, easiest first. */
export function rankByDifficulty<T>(items: T[], levelOf: (item: T) => Level): { item: T; rating: Rating }[] {
  return items
    .map((item) => ({ item, rating: rate(levelOf(item)) }))
    .filter(({ rating }) => rating.winnable)
    .sort((a, b) => a.rating.difficulty - b.rating.difficulty);
}

/**
 * Fewest picks in which the planner wins the level, over many more games than a rating plays;
 * null if it never wins. Used as the target a player is measured against.
 */
export function fewestPicks(level: Level, games = 40): number | null {
  let fewest: number | null = null;
  for (let k = 0; k < games; k++) {
    const result = playout(level, 'planner', 5000 + k);
    if (result.won) fewest = Math.min(fewest ?? Infinity, result.picks);
  }
  return fewest;
}
