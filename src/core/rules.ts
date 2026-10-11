import { isKey, keyOf, type BeltBlock, type Color, type Container, type GameState, type Status } from './types';

/** Blocks already in place in a container that expects a sequence: all of them, or none of the wrong ones. */
export function followsPattern(container: Container, pattern: Color[]): boolean {
  return container.blocks.every((color, i) => color === pattern[i]);
}

/**
 * Full of a single color (its own color, for a reserved container), or of its whole sequence.
 * A container still holding a block the player has not seen is never complete: it has to be
 * dug down to that block first.
 */
export function isComplete(container: Container): boolean {
  if (container.hidden.some(Boolean)) return false;
  if (container.pattern) {
    return container.blocks.length === container.capacity && followsPattern(container, container.pattern);
  }
  const [first] = container.blocks;
  return (
    first !== undefined &&
    container.blocks.length === container.capacity &&
    container.blocks.every((color) => color === first) &&
    (container.color === null || container.color === first)
  );
}

/** In a winning position: complete, or empty for a container that expects nothing in particular. */
export function isSettled(container: Container): boolean {
  if (container.blocks.length > 0) return isComplete(container);
  return container.color === null && container.pattern === null;
}

/**
 * With the fill-order rule, the color whose reserved container has to be filled next; null once
 * all are. The order only lists colors that have a reserved container.
 */
export function nextInOrder(state: GameState): Color | null {
  const done = new Set(
    state.containers.filter((c) => c.color !== null && isComplete(c)).map((c) => c.color),
  );
  return state.order.find((color) => !done.has(color)) ?? null;
}

/**
 * With the fill-order rule, whether this container is barred from being completed for now:
 * as long as a reserved container is still to be filled, the next one in the order is the only
 * container of any kind that may be completed.
 */
export function completionBarred(state: GameState, container: Container): boolean {
  if (!state.rules.fillOrder) return false;
  const turn = nextInOrder(state);
  return turn !== null && container.color !== turn;
}

/** Whether the container's content lets this block in, regardless of blocks still leaving it. */
export function matches(state: GameState, container: Container, color: Color): boolean {
  if (isKey(color)) return container.lock === 'key' && container.opensWith === keyOf(color);
  if (container.lock !== null) return false;
  if (container.blocks.length >= container.capacity) return false;
  if (container.pattern) {
    // Only the next color of the sequence, and only on top of a correct start.
    const next = followsPattern(container, container.pattern) && container.pattern[container.blocks.length] === color;
    const last = container.blocks.length + 1 === container.capacity && !container.hidden.some(Boolean);
    return next && !(last && completionBarred(state, container));
  }
  if (container.color !== null && container.color !== color) return false;
  const top = container.blocks.at(-1);
  if (top !== undefined && top !== color) return false;

  // The block that would complete a container has to wait for its turn. With a block still
  // unseen underneath, the container cannot be completed, so nothing is held back.
  const completes =
    container.blocks.length + 1 === container.capacity &&
    container.blocks.every((b) => b === color) &&
    !container.hidden.some(Boolean);
  return !(completes && completionBarred(state, container));
}

/** Whether a block passing the container is sorted into it. */
export function accepts(state: GameState, container: Container, color: Color): boolean {
  return container.leaving.length === 0 && matches(state, container, color);
}

/** Blocks on the belt or about to enter it. */
export function circulating(state: GameState): BeltBlock[] {
  return [
    ...state.belt.filter((cell): cell is BeltBlock => cell !== null),
    ...state.containers.flatMap((container) => container.leaving),
  ];
}

/** How many blocks the belt may carry: its cells, or fewer under the belt-limit rule. */
export function beltCapacity(state: GameState): number {
  const limit = state.rules.beltLimit;
  return limit > 0 ? Math.min(limit, state.belt.length) : state.belt.length;
}

/** Room left on the belt for a new pick. */
export function freeCells(state: GameState): number {
  return beltCapacity(state) - circulating(state).length;
}

export function evaluateStatus(state: GameState): Status {
  if (state.expired) return 'lost';

  const blocks = circulating(state);
  if (blocks.length === 0 && state.containers.every(isSettled)) return 'won';

  const pickable = state.containers.some((c) => c.lock === null && c.blocks.length > 0);
  if (freeCells(state) >= 1 && pickable) return 'playing';

  // No pick is possible: the game only goes on if something can still be sorted.
  const sortable = blocks.some((block) =>
    state.containers.some((container) => matches(state, container, block.color)),
  );
  return sortable ? 'playing' : 'lost';
}
