import type { BeltItem, Cargo, Color, Container, GameState, Status } from './types';

// ---------------------------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------------------------

export const isLocked = (container: Container): boolean => container.lock !== null;
export const isFull = (container: Container): boolean => container.blocks.length >= container.capacity;
export const hasHiddenBlocks = (container: Container): boolean => container.hidden.some(Boolean);

/** The single color a container is reserved for, if its goal is one color repeated. */
export function reservedColor(container: Container): Color | null {
  const [first] = container.goal ?? [];
  return first !== undefined && container.goal?.every((color) => color === first) ? first : null;
}

/**
 * Whether what the container holds can stay where it is: the start of its goal, or, for a free
 * container, blocks of one color only.
 */
export function isOnTrack(container: Container): boolean {
  const { blocks, goal } = container;
  return goal ? blocks.every((color, i) => color === goal[i]) : blocks.every((color) => color === blocks[0]);
}

/**
 * Full of exactly what it should hold. A container still holding a block the player has not
 * seen is never complete: it has to be dug down to that block first.
 */
export function isComplete(container: Container): boolean {
  return isFull(container) && isOnTrack(container) && !hasHiddenBlocks(container);
}

/** In a winning position: complete, or empty when it has no goal. */
export function isSettled(container: Container): boolean {
  return container.blocks.length === 0 ? container.goal === null : isComplete(container);
}

// ---------------------------------------------------------------------------------------------
// Fill order
// ---------------------------------------------------------------------------------------------

/** With the fill-order rule, the container to fill now; null when the rule is off or all are filled. */
export function nextInOrder(state: GameState): Container | null {
  if (!state.rules.fillOrder) return null;
  for (const index of state.order) {
    const container = state.containers[index];
    if (container && !isComplete(container)) return container;
  }
  return null;
}

/**
 * Whether the fill order forbids completing this container for now: while a container of the
 * order is still to be filled, it is the only one of any kind that may be completed.
 */
export function completionBarred(state: GameState, container: Container): boolean {
  const next = nextInOrder(state);
  return next !== null && next !== container;
}

// ---------------------------------------------------------------------------------------------
// Sorting
// ---------------------------------------------------------------------------------------------

/**
 * Whether a block of this color can go on top of what the container holds.
 * - With a goal: only the next color of the goal, and only on a correct start.
 * - Free: anything when empty, otherwise the color of its top block.
 */
function fits(container: Container, color: Color): boolean {
  if (isFull(container)) return false;
  const { blocks, goal } = container;
  if (goal) return isOnTrack(container) && goal[blocks.length] === color;
  return blocks.length === 0 || blocks.at(-1) === color;
}

/** Whether one more fitting block would complete the container. */
function oneFromComplete(container: Container): boolean {
  return container.blocks.length + 1 === container.capacity && isOnTrack(container) && !hasHiddenBlocks(container);
}

/**
 * Whether the container would take this cargo, leaving aside items still on their way out of it.
 * - A key is taken by the lock it opens, and by nothing else.
 * - A locked container takes no block.
 * - A block must fit on top, and must not complete a container the fill order forbids for now.
 */
export function wouldTake(state: GameState, container: Container, cargo: Cargo): boolean {
  if (cargo.kind === 'key') return container.lock === cargo.key;
  if (isLocked(container) || !fits(container, cargo.color)) return false;
  return !(oneFromComplete(container) && completionBarred(state, container));
}

/** Whether cargo passing the container right now is sorted into it. */
export function takes(state: GameState, container: Container, cargo: Cargo): boolean {
  return container.leaving.length === 0 && wouldTake(state, container, cargo);
}

// ---------------------------------------------------------------------------------------------
// Belt
// ---------------------------------------------------------------------------------------------

/** The next cell toward increasing cells; a closed bridge sends its two cells across instead. */
function clockwise(state: GameState, cell: number): number {
  const size = state.belt.length;
  if (state.split && state.bridge) {
    const [a, b] = state.bridge;
    if (cell === a) return (b + 1) % size;
    if (cell === b) return (a + 1) % size;
  }
  return (cell + 1) % size;
}

function counterClockwise(state: GameState, cell: number): number {
  const size = state.belt.length;
  if (state.split && state.bridge) {
    const [a, b] = state.bridge;
    if (cell === (b + 1) % size) return a;
    if (cell === (a + 1) % size) return b;
  }
  return (cell - 1 + size) % size;
}

/** The cell an item on this one moves to, the way the belt runs now. */
export const cellAfter = (state: GameState, cell: number): number =>
  state.direction > 0 ? clockwise(state, cell) : counterClockwise(state, cell);

/** The cell an item arriving on this one comes from. */
export const cellBefore = (state: GameState, cell: number): number =>
  state.direction > 0 ? counterClockwise(state, cell) : clockwise(state, cell);

/** The cells an item starting here goes through, itself first, until it would come back: its loop. */
export function loopFrom(state: GameState, cell: number): number[] {
  const loop = [cell];
  for (let next = cellAfter(state, cell); next !== cell && loop.length < state.belt.length; next = cellAfter(state, next)) {
    loop.push(next);
  }
  return loop;
}

/** Items on the belt or about to enter it. */
export function circulating(state: GameState): BeltItem[] {
  return [
    ...state.belt.filter((cell): cell is BeltItem => cell !== null),
    ...state.containers.flatMap((container) => container.leaving),
  ];
}

/** How many items the belt may carry: its cells, or fewer under the belt-limit rule. */
export function beltCapacity(state: GameState): number {
  const limit = state.rules.beltLimit;
  return limit > 0 ? Math.min(limit, state.belt.length) : state.belt.length;
}

/** Room left on the belt for a new pick. */
export function freeCells(state: GameState): number {
  return beltCapacity(state) - circulating(state).length;
}

/**
 * Room for a pick from the container at this cell: what the belt as a whole may still carry,
 * and, with the bridge closed, no more than the loop that container stands on can hold.
 */
export function roomAt(state: GameState, cell: number): number {
  const free = freeCells(state);
  if (!state.split) return free;
  const loop = new Set(loopFrom(state, cell));
  const riding = [...loop].filter((at) => state.belt[at] !== null).length;
  const leaving = state.containers.reduce((sum, c) => sum + (loop.has(c.cell) ? c.leaving.length : 0), 0);
  return Math.min(free, loop.size - riding - leaving);
}

/** Cells a block may travel before the game is lost; 0 for no limit. */
export function travelLimit(state: GameState): number {
  return state.rules.maxLaps * state.belt.length;
}

// ---------------------------------------------------------------------------------------------
// Outcome
// ---------------------------------------------------------------------------------------------

export const isLost = (status: Status): boolean => status === 'jammed' || status === 'outOfLaps';

/** Whether the board, as it is, wins: nothing riding, every container where it should end. */
export const isSolved = (state: GameState): boolean => circulating(state).length === 0 && state.containers.every(isSettled);

/** Where the game stands, from what is on the board. Running out of laps is final and decided elsewhere. */
export function evaluateStatus(state: GameState): Status {
  if (state.status === 'outOfLaps') return 'outOfLaps';

  const items = circulating(state);
  if (isSolved(state)) return 'won';

  const pickable = state.containers.some((container) => !isLocked(container) && container.blocks.length > 0);
  if (freeCells(state) >= 1 && pickable) return 'playing';

  // No pick is possible: the game only goes on if something can still be sorted.
  const sortable = items.some((item) => state.containers.some((container) => wouldTake(state, container, item)));
  return sortable ? 'playing' : 'jammed';
}

// ---------------------------------------------------------------------------------------------
// The machine's own moves
// ---------------------------------------------------------------------------------------------

/**
 * How many steps ahead the player is told the machine is about to move: about a lap of a
 * typical belt, time enough to hold back a pick or to make one.
 */
export const ANNOUNCE_STEPS = 12;

/** How long the bridge stays down, in laps of the whole belt: a block caught in the wrong loop still survives a lap limit of 4. */
const BRIDGE_DOWN_LAPS = 1.5;

/** Steps the bridge stays down once it has come down. */
export const bridgeDownSteps = (state: GameState): number => Math.max(1, Math.round(BRIDGE_DOWN_LAPS * state.belt.length));

/** What the machine does by itself: reverse the belt, lower the bridge, raise it again. */
export type MachineMove = 'reverse' | 'bridgeDown' | 'bridgeUp';

export interface Upcoming {
  move: MachineMove;
  /** Steps until it happens: 1 means during the next step. A bridge kept waiting by entering blocks stays at 1. */
  steps: number;
  /** Whether the player is told about it yet. */
  announced: boolean;
}

const upcoming = (state: GameState, move: MachineMove, at: number): Upcoming | null => {
  if (state.status !== 'playing' || !Number.isFinite(at)) return null;
  const steps = Math.max(at - state.ticks, 1);
  return { move, steps, announced: steps <= ANNOUNCE_STEPS };
};

/** When the belt next reverses by itself; null if it never does. */
export const upcomingReverse = (state: GameState): Upcoming | null => upcoming(state, 'reverse', state.nextReverse);

/** When the bridge next comes down, or goes back up while it is down; null if it never moves. */
export const upcomingBridge = (state: GameState): Upcoming | null =>
  state.bridge ? upcoming(state, state.split ? 'bridgeUp' : 'bridgeDown', state.nextBridge) : null;

/**
 * The machine's next move, whether announced yet or not, and in how many steps: for the screen,
 * the music and the automatic players. Null when it has nothing more to do.
 */
export function nextMachineEvent(state: GameState): Upcoming | null {
  const both = [upcomingReverse(state), upcomingBridge(state)].filter((event): event is Upcoming => event !== null);
  return both.reduce<Upcoming | null>((soonest, event) => (soonest && soonest.steps <= event.steps ? soonest : event), null);
}
