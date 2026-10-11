import { createRng, type Rng } from './rng';
import type { Color, ContainerSpec, Level, Rules } from './types';

export interface GeneratorParams {
  colors: number;
  /** Blocks per color, and per container. */
  capacity: number;
  /** Containers that start empty and open, on top of one full container per color. */
  emptyContainers: number;
  /** Probability that a container is reserved for one color. */
  coloredRatio: number;
  beltSize: number;
  /** Colors get between `capacity - 1` and `capacity + 1` blocks, and containers the matching sizes. */
  variedSizes: boolean;
  /**
   * How many containers expect a sequence of colors instead of a single one. As many colors are
   * set aside to make those sequences; the other colors still fill one container each.
   */
  sequences: number;
  /** Extra containers, locked until a neighbor is filled; they hide a few blocks. */
  neighborLocks: number;
  /** Extra containers, each locked until its own key, buried under another container's blocks, reaches it. */
  keyLocks: number;
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
  return items;
}

/**
 * Builds a level where the blocks start shuffled inside the containers: one full container
 * per color, plus empty ones. It does not check that the level can actually be solved.
 */
export function generateLevel(seed: number, params: GeneratorParams, rules: Rules): Level {
  const rng = createRng(seed);
  // One key hides under each full container at most.
  const keyLocks = Math.min(params.keyLocks, params.colors);
  const locks = params.neighborLocks + keyLocks;
  const count = params.colors + params.emptyContainers + locks;
  if (count > params.beltSize) {
    throw new Error(`A belt of ${params.beltSize} cells cannot hold ${count} containers`);
  }

  const palette = Array.from({ length: params.colors }, (_, color) => color);
  const sizes = palette.map(() =>
    params.variedSizes ? Math.max(2, params.capacity + rng.int(3) - 1) : params.capacity,
  );
  const blocks: Color[] = shuffle(palette.flatMap((color) => new Array<Color>(sizes[color] ?? 0).fill(color)), rng);

  // Every color has a container of exactly its size, so a winning arrangement always exists on paper.
  const containers: Omit<ContainerSpec, 'cell'>[] = [];
  let taken = 0;
  for (const size of sizes) {
    containers.push({ capacity: size, color: null, blocks: blocks.slice(taken, taken + size), lock: null, opensWith: null, hidesKey: null, pattern: null });
    taken += size;
  }
  const empties: Omit<ContainerSpec, 'cell'>[] = [];
  for (let i = 0; i < locks + params.emptyContainers; i++) {
    const capacity = sizes[rng.int(sizes.length)] ?? params.capacity;
    empties.push({ capacity, color: null, blocks: [], lock: null, opensWith: null, hidesKey: null, pattern: null });
  }

  // Locked containers come on top of the open empty ones, so nothing is trapped behind a lock.
  const locked = empties.slice(0, locks);
  locked.forEach((container, i) => {
    container.lock = i < params.neighborLocks ? 'neighbor' : 'key';
    if (container.lock === 'key') container.opensWith = i - params.neighborLocks;
  });
  // Each key lies under a different open container; every one of those keeps at least a block.
  shuffle([...containers], rng)
    .slice(0, keyLocks)
    .forEach((holder, key) => (holder.hidesKey = key));

  // A locked container hides a few blocks, taken from the top of the open ones.
  for (const container of locked) {
    for (let n = 1 + rng.int(container.capacity); n > 0; n--) {
      const donors = containers.filter((donor) => donor.blocks.length > 1);
      const block = donors[rng.int(Math.max(donors.length, 1))]?.blocks.pop();
      if (block !== undefined) container.blocks.push(block);
    }
  }

  const all = shuffle([...containers, ...empties], rng);
  // Some colors are set aside for sequences: their blocks, shuffled a second time, are the goal
  // of as many containers, which then expect that exact order instead of a single color.
  const sequenced = shuffle([...palette], rng).slice(0, Math.min(params.sequences, params.colors));
  const single = palette.filter((color) => !sequenced.includes(color));
  const goal = shuffle(sequenced.flatMap((color) => new Array<Color>(sizes[color] ?? 0).fill(color)), rng);
  let laid = 0;
  for (const color of sequenced) {
    // The container sized for that color, or a same-sized empty one half of the time.
    const own = containers[color];
    const spare = empties.find((empty) => empty.pattern === null && empty.capacity === own?.capacity);
    const holder = spare && rng.next() < 0.5 ? spare : own;
    if (!holder) continue;
    holder.pattern = goal.slice(laid, laid + holder.capacity);
    laid += holder.capacity;
  }

  // The other colors each fill one container, which can be reserved for a color that fills it exactly.
  const reservable = shuffle([...single], rng);
  for (const container of all) {
    if (container.pattern || rng.next() >= params.coloredRatio) continue;
    const i = reservable.findIndex((color) => sizes[color] === container.capacity);
    if (i >= 0) container.color = reservable.splice(i, 1)[0] ?? null;
  }

  const offset = rng.int(params.beltSize);
  return {
    beltSize: params.beltSize,
    rules,
    // The fill order is about the reserved containers: one entry per reserved color.
    order: shuffle(
      all.flatMap((container) => (container.color === null ? [] : [container.color])),
      rng,
    ),
    containers: all.map((container, i) => ({
      ...container,
      cell: (offset + Math.floor((i * params.beltSize) / count)) % params.beltSize,
    })),
  };
}
