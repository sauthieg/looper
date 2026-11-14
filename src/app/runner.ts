import { createGame, pick, reverse, switchBridge, tick } from '../core/game';
import type { GameEvent, GameState, Level } from '../core/types';

/**
 * What the player did, and the simulation step it was done at: a pick, the lever, or the
 * bridge. With the level, enough to replay a game exactly.
 */
export type Move = { tick: number } & ({ kind: 'pick'; container: number; count: number } | { kind: 'reverse' } | { kind: 'bridge' });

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
  /** Reverses the belt and remembers it; false if the level has no lever. */
  reverse(): boolean;
  /** Closes or opens the bridge and remembers it; false if that cannot be done now. */
  switchBridge(): boolean;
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

  /** Does something to the game and, if it was allowed, remembers it as a move made at this step. */
  const remember = (move: Move, done: boolean): boolean => {
    if (done) moves.push(move);
    return done;
  };
  const play = (container: number, count: number): boolean =>
    remember({ tick: state.ticks, kind: 'pick', container, count }, pick(state, container, count));
  const flip = (): boolean => remember({ tick: state.ticks, kind: 'reverse' }, reverse(state));
  const bridge = (): boolean => remember({ tick: state.ticks, kind: 'bridge' }, switchBridge(state));
  const redo = (move: Move): boolean =>
    move.kind === 'pick' ? play(move.container, move.count) : move.kind === 'reverse' ? flip() : bridge();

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
    reverse: flip,
    switchBridge: bridge,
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
        for (const move of position.moves) if (move.tick === state.ticks) redo(move);
      };
      while (state.ticks < position.ticks && state.status !== 'outOfLaps') {
        due();
        step();
      }
      due();
    },
  };
}
