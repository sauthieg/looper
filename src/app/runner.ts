import { createGame, pick, tick } from '../core/game';
import type { GameEvent, GameState, Level } from '../core/types';

/** A pick, and the simulation step it was made at: enough, with the level, to replay a game exactly. */
export interface Move {
  tick: number;
  container: number;
  count: number;
}

/** Where a game stands: the steps simulated so far and the picks made on the way. */
export interface Position {
  ticks: number;
  moves: Move[];
}

/**
 * One level being played: the game itself, plus what the screen needs to show it moving and
 * what a share link needs to bring it back.
 */
export interface Runner {
  readonly level: Level;
  readonly state: GameState;
  /** Belt cell of each item before the last step, by item id, to draw it on its way. */
  readonly previousCells: Map<number, number>;
  /** What the last step did, to draw blocks on their way into containers. */
  readonly lastEvents: GameEvent[];
  /** Progress toward the next step, in [0, 1). */
  readonly alpha: number;
  readonly position: Position;
  /** Starts the level again. */
  restart(): void;
  /** Picks through the game and remembers the move; false if the pick is not allowed. */
  play(container: number, count: number): boolean;
  /** Lets time pass, in steps (fractions add up), and returns what happened. */
  advance(steps: number): GameEvent[];
  /** Replays the picks of a position at the steps they were made, and stops where it stopped. */
  replay(position: Position): void;
}

export function createRunner(level: Level): Runner {
  let state = createGame(level);
  let previousCells = new Map<number, number>();
  let lastEvents: GameEvent[] = [];
  let alpha = 0;
  let moves: Move[] = [];

  const step = (): GameEvent[] => {
    previousCells = new Map();
    state.belt.forEach((item, cell) => item && previousCells.set(item.id, cell));
    lastEvents = tick(state);
    return lastEvents;
  };

  const restart = (): void => {
    state = createGame(level);
    previousCells = new Map();
    lastEvents = [];
    alpha = 0;
    moves = [];
  };

  const play = (container: number, count: number): boolean => {
    const at = state.ticks;
    if (!pick(state, container, count)) return false;
    moves.push({ tick: at, container, count });
    return true;
  };

  return {
    level,
    get state() {
      return state;
    },
    get previousCells() {
      return previousCells;
    },
    get lastEvents() {
      return lastEvents;
    },
    get alpha() {
      return alpha;
    },
    get position() {
      return { ticks: state.ticks, moves };
    },
    restart,
    play,
    advance(steps) {
      const events: GameEvent[] = [];
      alpha += steps;
      while (alpha >= 1) {
        events.push(...step());
        alpha -= 1;
      }
      return events;
    },
    replay(position) {
      // The simulation is deterministic, so the same picks at the same steps give the same state.
      restart();
      const due = (): void => {
        for (const move of position.moves) if (move.tick === state.ticks) play(move.container, move.count);
      };
      while (state.ticks < position.ticks && state.status !== 'outOfLaps') {
        due();
        step();
      }
      due();
    },
  };
}
