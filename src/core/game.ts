import { accepts, circulating, evaluateStatus, freeCells, isComplete, isSettled } from './rules';
import { createRng } from './rng';
import { isKey, keyColor, type BeltBlock, type Color, type Container, type GameState, type Level } from './types';

export function createGame(level: Level): GameState {
  const state: GameState = {
    belt: new Array<BeltBlock | null>(level.beltSize).fill(null),
    containers: level.containers.map((spec) => ({
      ...spec,
      blocks: [...spec.blocks],
      leaving: [],
      hidden: spec.blocks.map(() => false),
    })),
    rules: level.rules,
    order: level.order,
    travelLimit: level.rules.maxLaps * level.beltSize,
    expired: false,
    ticks: 0,
    nextSurprise: level.rules.surpriseEvery,
    picks: 0,
    nextId: 1,
    status: 'playing',
  };
  hideBlocks(state, level);
  state.status = evaluateStatus(state);
  return state;
}

/** Hides the wanted share of the blocks that are not on top, the same ones every time for a given level. */
function hideBlocks(state: GameState, level: Level): void {
  // Behind a lock nothing shows at all, until it opens.
  for (const container of state.containers) if (container.lock) container.hidden.fill(true);
  const buried = state.containers.flatMap((container) =>
    container.lock ? [] : container.blocks.slice(0, -1).map((_, index) => ({ container, index })),
  );
  const rng = createRng(level.beltSize * 7919 + buried.length);
  for (let n = Math.round(level.rules.hiddenRatio * buried.length); n > 0 && buried.length > 0; n--) {
    const [chosen] = buried.splice(rng.int(buried.length), 1);
    if (chosen) chosen.container.hidden[chosen.index] = true;
  }
}

/** Whether the top `count` blocks of a container can be sent to the belt. */
export function canPick(state: GameState, containerIndex: number, count: number): boolean {
  const container = state.containers[containerIndex];
  if (
    state.status !== 'playing' ||
    container === undefined ||
    container.lock !== null ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > container.blocks.length ||
    freeCells(state) < count
  ) {
    return false;
  }
  const top = container.blocks.at(-1);
  return !state.rules.sameColorPicks || container.blocks.slice(-count).every((color) => color === top);
}

/** Sends the top `count` blocks of a container to the belt, top block first. */
export function pick(state: GameState, containerIndex: number, count: number): boolean {
  const container = state.containers[containerIndex];
  if (container === undefined || !canPick(state, containerIndex, count)) return false;

  release(state, container, count);
  state.picks++;
  state.status = evaluateStatus(state);
  return true;
}

function release(state: GameState, container: Container, count: number): void {
  const enqueue = (color: Color): void => {
    container.leaving.push({ id: state.nextId++, color, fresh: true, travelled: 0 });
  };
  container.blocks.splice(container.blocks.length - count, count).reverse().forEach(enqueue);
  // The picked blocks are gone, and whatever is now on top shows its color.
  container.hidden.length = container.blocks.length;
  if (container.hidden.length > 0) container.hidden[container.hidden.length - 1] = false;

  if (container.blocks.length === 0 && container.hidesKey !== null) {
    enqueue(keyColor(container.hidesKey));
    container.hidesKey = null;
  }
}

/** Advances the simulation by one step: sort, move the belt by one cell, let leaving blocks in. */
export function tick(state: GameState): void {
  if (state.expired) return;
  state.ticks++;
  sortIntoContainers(state);

  // A block that used up its laps had a last chance to be sorted just above. Keys never expire.
  const limit = state.travelLimit;
  if (limit > 0 && state.belt.some((b) => b !== null && !isKey(b.color) && b.travelled >= limit)) {
    state.expired = true;
    state.status = 'lost';
    return;
  }
  advanceBelt(state);

  for (const container of state.containers) {
    if (container.leaving.length > 0 && state.belt[container.cell] === null) {
      state.belt[container.cell] = container.leaving.shift() ?? null;
    }
  }
  openNeighborLocks(state);
  surpriseDump(state);
  state.status = evaluateStatus(state);
}

function sortIntoContainers(state: GameState): void {
  for (const container of state.containers) {
    const block = state.belt[container.cell];
    if (!block || block.fresh || !accepts(state, container, block.color)) continue;
    if (isKey(block.color)) unlock(container);
    else {
      container.blocks.push(block.color);
      container.hidden.push(false);
    }
    state.belt[container.cell] = null;
  }
}

function advanceBelt(state: GameState): void {
  const { belt } = state;
  const size = belt.length;

  // While a group is leaving a container, the block arriving at its cell is held back.
  const held = new Set<number>();
  for (const container of state.containers) {
    if (container.leaving.length > 0) held.add((container.cell - 1 + size) % size);
  }

  // A block moves if the next cell is free or is being vacated this tick. Resolve that
  // backwards from a cell known not to move; without one the ring is full and rotates.
  const anchor = belt.findIndex((block, cell) => block === null || held.has(cell));
  const moves = new Array<boolean>(size).fill(anchor < 0);
  for (let k = 1; anchor >= 0 && k < size; k++) {
    const cell = (anchor - k + size) % size;
    const next = (cell + 1) % size;
    moves[cell] =
      belt[cell] !== null && !held.has(cell) && (belt[next] === null || moves[next] === true);
  }

  const advanced = new Array<BeltBlock | null>(size).fill(null);
  belt.forEach((block, cell) => {
    if (!block) return;
    if (moves[cell]) {
      block.fresh = false;
      block.travelled++;
    }
    advanced[moves[cell] ? (cell + 1) % size : cell] = block;
  });
  state.belt = advanced;
}

/** Opens a container and shows what it held. */
function unlock(container: Container): void {
  container.lock = null;
  container.opensWith = null;
  container.hidden.fill(false);
}

/** A neighbor lock opens once the container before or after it along the belt is filled. */
function openNeighborLocks(state: GameState): void {
  const ring = [...state.containers].sort((a, b) => a.cell - b.cell);
  ring.forEach((container, i) => {
    if (container.lock !== 'neighbor') return;
    const before = ring[(i - 1 + ring.length) % ring.length];
    const after = ring[(i + 1) % ring.length];
    if ((before && isComplete(before)) || (after && isComplete(after))) unlock(container);
  });
}

/** From time to time a filled container is emptied back onto the belt, if the belt has room for it. */
function surpriseDump(state: GameState): void {
  const every = state.rules.surpriseEvery;
  if (every <= 0 || state.ticks < state.nextSurprise) return;
  state.nextSurprise = state.ticks + every;

  // Never snatch a win away at the last moment.
  if (circulating(state).length === 0 && state.containers.every(isSettled)) return;

  const filled = state.containers.filter((c) => isComplete(c) && c.blocks.length <= freeCells(state));
  const victim = filled[state.ticks % Math.max(filled.length, 1)];
  if (victim) release(state, victim, victim.blocks.length);
}
