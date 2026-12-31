import { createGame, pick, tick } from '../core/game';
import type { GameEvent, GameState, Level } from '../core/types';

/**
 * A pick, and the simulation step it was made at. With the level, enough to replay a game
 * exactly: the machine's own moves follow from the level and the steps.
 */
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
  /** Lets time pass, in steps (fractions add up), telling after each whole step what it did. */
  advance(steps: number, each: (events: GameEvent[]) => void): void;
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

  /** Picks and, if that was allowed, remembers it as a move made at this step. */
  const play = (container: number, count: number): boolean => {
    const done = pick(state, container, count);
    if (done) moves.push({ tick: state.ticks, container, count });
    return done;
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
    advance(steps, each) {
      alpha += steps;
      while (alpha >= 1) {
        each(step());
        alpha -= 1;
      }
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
