import { drawFrom } from './rng';
import {
  bridgeDownSteps,
  cellAfter,
  cellBefore,
  evaluateStatus,
  roomAt,
  isComplete,
  isLocked,
  isSolved,
  takes,
  travelLimit,
} from './rules';
import type { BeltItem, Cargo, Container, GameEvent, GameState, Level } from './types';

export function createGame(level: Level): GameState {
  const state: GameState = {
    belt: new Array<BeltItem | null>(level.beltSize).fill(null),
    direction: 1,
    bridge: level.bridge,
    split: false,
    containers: level.containers.map((spec) => ({
      ...spec,
      blocks: [...spec.blocks],
      // Behind a lock nothing shows at all, until it opens.
      hidden: spec.blocks.map((_, i) => spec.lock !== null || spec.hidden[i] === true),
      leaving: [],
    })),
    rules: level.rules,
    order: level.order,
    ticks: 0,
    nextSurprise: level.rules.surpriseEvery,
    nextReverse: Infinity,
    nextBridge: Infinity,
    // Kept apart from the generator's own draws, which started from the same seed.
    chance: (level.seed ^ 0x5bd1e995) >>> 0,
    picks: 0,
    nextId: 1,
    status: 'playing',
  };
  state.nextReverse = interval(state, level.rules.reverseEvery);
  state.nextBridge = level.bridge ? interval(state, level.rules.bridgeEvery) : Infinity;
  state.status = evaluateStatus(state);
  return state;
}

// ---------------------------------------------------------------------------------------------
// Picking
// ---------------------------------------------------------------------------------------------

/**
 * Whether the top `count` blocks of a container can be sent to the belt. A pick is the top
 * block, alone or with the blocks of the same color directly under it, and needs room on the
 * belt for all of them: on its own loop, when the bridge is closed.
 */
export function canPick(state: GameState, containerIndex: number, count: number): boolean {
  const container = state.containers[containerIndex];
  if (state.status !== 'playing' || container === undefined || isLocked(container)) return false;
  if (!Number.isInteger(count) || count < 1 || count > container.blocks.length) return false;
  if (roomAt(state, container.cell) < count) return false;
  const top = container.blocks.at(-1);
  return container.blocks.slice(-count).every((color) => color === top);
}

/** Sends the top `count` blocks of a container to the belt; false if that pick is not allowed. */
export function pick(state: GameState, containerIndex: number, count: number): boolean {
  const container = state.containers[containerIndex];
  if (container === undefined || !canPick(state, containerIndex, count)) return false;

  release(state, container, count);
  state.picks++;
  state.status = evaluateStatus(state);
  return true;
}

/** Queues the top `count` blocks of a container for the belt, top block first, then its key if it is now empty. */
function release(state: GameState, container: Container, count: number): void {
  const enqueue = (cargo: Cargo): void => {
    container.leaving.push({ ...cargo, id: state.nextId++, travelled: 0 });
  };
  const picked = container.blocks.splice(container.blocks.length - count, count);
  for (const color of picked.reverse()) enqueue({ kind: 'block', color });

  // Whatever is now on top shows its color.
  container.hidden.length = container.blocks.length;
  if (container.hidden.length > 0) container.hidden[container.hidden.length - 1] = false;

  if (container.blocks.length === 0 && container.key !== null) {
    enqueue({ kind: 'key', key: container.key });
    container.key = null;
  }
}

// ---------------------------------------------------------------------------------------------
// One step of the simulation
// ---------------------------------------------------------------------------------------------

/**
 * Advances the simulation by one step:
 * 1. items standing next to a container that takes them are sorted into it;
 * 2. a block that has used up its laps loses the game;
 * 3. the belt moves by one cell;
 * 4. each container with items leaving lets one onto its cell;
 * 5. a surprise dump happens if one is due;
 * 6. the belt reverses by itself if that is due;
 * 7. the bridge comes down or goes back up by itself if that is due.
 *
 * Returns what happened, for whoever shows or sounds the game; the game itself does not need it.
 */
export function tick(state: GameState): GameEvent[] {
  if (state.status === 'outOfLaps') return [];
  state.ticks++;
  const events = sortIntoContainers(state);

  if (someBlockOutOfLaps(state)) {
    state.status = 'outOfLaps';
    return events;
  }
  advanceBelt(state);
  letLeavingItemsIn(state);
  events.push(...surpriseDump(state));
  events.push(...reverseByItself(state));
  events.push(...moveBridgeByItself(state));
  state.status = evaluateStatus(state);
  return events;
}

function sortIntoContainers(state: GameState): GameEvent[] {
  const events: GameEvent[] = [];
  state.containers.forEach((container, index) => {
    const item = state.belt[container.cell];
    // An item that has not moved yet is still next to the container it just left.
    if (!item || item.travelled === 0 || !takes(state, container, item)) return;

    events.push({ kind: 'sorted', container: index, cargo: item, place: container.blocks.length, fromCell: container.cell });
    state.belt[container.cell] = null;
    if (item.kind === 'key') {
      unlock(container);
      events.push({ kind: 'unlocked', container: index });
      return;
    }
    container.blocks.push(item.color);
    container.hidden.push(false);
    if (isComplete(container)) events.push({ kind: 'completed', container: index });
  });
  return events;
}

/** Opens a container and shows what it held. */
function unlock(container: Container): void {
  container.lock = null;
  container.hidden.fill(false);
}

/** A block that used up its laps had a last chance to be sorted just before this. Keys never run out. */
function someBlockOutOfLaps(state: GameState): boolean {
  const limit = travelLimit(state);
  return limit > 0 && state.belt.some((item) => item?.kind === 'block' && item.travelled >= limit);
}

function advanceBelt(state: GameState): void {
  const { belt } = state;
  const size = belt.length;

  // While a group is leaving a container, the item arriving at its cell is held back.
  const held = new Set<number>();
  for (const container of state.containers) {
    if (container.leaving.length > 0) held.add(cellBefore(state, container.cell));
  }

  // An item moves if the next cell is free or is being vacated this tick. In each loop of the
  // belt, resolve that backwards from a cell known not to move; without one the loop is full
  // and rotates as a whole.
  const moves = new Array<boolean>(size).fill(false);
  const visited = new Array<boolean>(size).fill(false);
  for (let start = 0; start < size; start++) {
    if (visited[start]) continue;
    const loop: number[] = [];
    for (let cell = start; !visited[cell]; cell = cellAfter(state, cell)) {
      visited[cell] = true;
      loop.push(cell);
    }
    const anchor = loop.findIndex((cell) => belt[cell] === null || held.has(cell));
    for (let k = 1; k <= loop.length; k++) {
      const cell = loop[(anchor - k + 2 * loop.length) % loop.length] ?? start;
      if (anchor < 0) moves[cell] = true;
      else if (k < loop.length) {
        const next = cellAfter(state, cell);
        moves[cell] = belt[cell] !== null && !held.has(cell) && (belt[next] === null || moves[next] === true);
      }
    }
  }

  const advanced = new Array<BeltItem | null>(size).fill(null);
  belt.forEach((item, cell) => {
    if (!item) return;
    if (moves[cell]) item.travelled++;
    advanced[moves[cell] ? cellAfter(state, cell) : cell] = item;
  });
  state.belt = advanced;
}

function letLeavingItemsIn(state: GameState): void {
  for (const container of state.containers) {
    if (container.leaving.length > 0 && state.belt[container.cell] === null) {
      state.belt[container.cell] = container.leaving.shift() ?? null;
    }
  }
}

/** From time to time a filled container is emptied back onto the belt, if the belt has room for it. */
function surpriseDump(state: GameState): GameEvent[] {
  const every = state.rules.surpriseEvery;
  if (every <= 0 || state.ticks < state.nextSurprise) return [];
  state.nextSurprise = state.ticks + every;

  // Never snatch a win away at the last moment.
  if (isSolved(state)) return [];

  const filled = state.containers.filter((c) => isComplete(c) && c.blocks.length <= roomAt(state, c.cell));
  const victim = filled[state.ticks % Math.max(filled.length, 1)];
  if (!victim) return [];
  release(state, victim, victim.blocks.length);
  return [{ kind: 'dumped', container: state.containers.indexOf(victim) }];
}

// ---------------------------------------------------------------------------------------------
// The machine's own moves
// ---------------------------------------------------------------------------------------------

/** How far apart the machine's moves fall: each interval between 0.7 and 1.3 times what the rule asks. */
const JITTER = 0.3;

/**
 * Steps until the machine's next move of a kind that comes about every `every` steps; Infinity
 * for never. Draws from the game's own seeded generator, so the same game always moves alike.
 */
function interval(state: GameState, every: number): number {
  if (every <= 0) return Infinity;
  const drawn = drawFrom(state.chance);
  state.chance = drawn.state;
  return Math.max(1, Math.round(every * (1 - JITTER + 2 * JITTER * drawn.value)));
}

/** The machine only moves while the game is on, and never once the board is won: it would only be noise. */
const machineMayMove = (state: GameState): boolean => state.status === 'playing' && !isSolved(state);

function reverseByItself(state: GameState): GameEvent[] {
  if (state.ticks < state.nextReverse || !machineMayMove(state)) return [];
  state.direction = state.direction > 0 ? -1 : 1;
  state.nextReverse = state.ticks + interval(state, state.rules.reverseEvery);
  return [{ kind: 'reversed' }];
}

/**
 * Lowers the bridge when it is due, and raises it again after a fixed while. It only comes down
 * once every picked block is on the belt: a group still entering was let out for the room of the
 * whole belt, not of the half it would now be stuck in, and could wait there for ever.
 */
function moveBridgeByItself(state: GameState): GameEvent[] {
  if (!state.bridge || state.ticks < state.nextBridge || !machineMayMove(state)) return [];
  if (state.split) {
    state.split = false;
    state.nextBridge = state.ticks + interval(state, state.rules.bridgeEvery);
    return [{ kind: 'bridgeUp' }];
  }
  if (state.containers.some((container) => container.leaving.length > 0)) return [];
  state.split = true;
  state.nextBridge = state.ticks + bridgeDownSteps(state);
  return [{ kind: 'bridgeDown' }];
}
