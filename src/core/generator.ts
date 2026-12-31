import { createRng, type Rng } from './rng';
import type { Bridge, Color, ContainerSpec, Level, Rules } from './types';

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
  /** Extra containers, each locked until its own key, buried under another container's blocks, reaches it. */
  keyLocks: number;
  /** Share of the blocks below the top ones that start with their color hidden; 0 for none. */
  hiddenRatio: number;
}

/** The belt needs a cell for every container, and these settings ask for more containers than that. */
export class TooManyContainers extends Error {
  constructor(
    readonly beltSize: number,
    readonly containers: number,
  ) {
    super(`A belt of ${beltSize} cells cannot hold ${containers} containers`);
  }
}

/** A container being built: everything but its place on the belt and which blocks are hidden. */
type Draft = Pick<ContainerSpec, 'capacity' | 'blocks' | 'goal' | 'lock' | 'key'>;

function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
  return items;
}

const draft = (capacity: number, blocks: Color[] = []): Draft => ({ capacity, blocks, goal: null, lock: null, key: null });

/** Cuts a row of blocks into consecutive piles of the given sizes. */
function deal(blocks: Color[], sizes: number[]): Color[][] {
  let from = 0;
  return sizes.map((size) => {
    const pile = blocks.slice(from, from + size);
    from += size;
    return pile;
  });
}

/** `count` blocks of each color, `counts` being indexed by color. */
const blocksOf = (colors: Color[], counts: number[]): Color[] =>
  colors.flatMap((color) => new Array<Color>(counts[color] ?? 0).fill(color));

/**
 * Builds a level where the blocks start shuffled inside the containers: one full container
 * per color, plus empty ones. It does not check that the level can actually be solved.
 */
export function generateLevel(seed: number, params: GeneratorParams, rules: Rules): Level {
  const rng = createRng(seed);
  // One key hides under each full container at most.
  const keyLocks = Math.min(params.keyLocks, params.colors);
  const count = params.colors + params.emptyContainers + keyLocks;
  if (count > params.beltSize) throw new TooManyContainers(params.beltSize, count);

  const palette = Array.from({ length: params.colors }, (_, color) => color);
  const sizes = palette.map(() => (params.variedSizes ? Math.max(2, params.capacity + rng.int(3) - 1) : params.capacity));

  // Every color has a container of exactly its size, so a winning arrangement always exists on paper.
  const piles = deal(shuffle(blocksOf(palette, sizes), rng), sizes);
  const full = piles.map((pile) => draft(pile.length, pile));
  const empty = Array.from({ length: params.emptyContainers }, () => draft(sizes[rng.int(sizes.length)] ?? params.capacity));
  const locked = Array.from({ length: keyLocks }, () => draft(sizes[rng.int(sizes.length)] ?? params.capacity));

  lockContainers(locked, full, rng);
  const sequenced = giveSequences([...full], [...empty, ...locked], palette, sizes, params.sequences, rng);

  // Containers sit around the belt in this order.
  const all = shuffle([...full, ...empty, ...locked], rng);
  reserve(all, palette.filter((color) => !sequenced.includes(color)), sizes, params.coloredRatio, rng);

  const offset = rng.int(params.beltSize);
  const containers = all.map((container, i) => ({
    ...container,
    hidden: container.blocks.map(() => false),
    cell: (offset + Math.floor((i * params.beltSize) / count)) % params.beltSize,
  }));
  hideBlocks(containers, params.hiddenRatio, rng);

  // The fill order is about the reserved containers.
  const reserved = containers.flatMap((container, i) => (container.goal && !isSequence(container.goal) ? [i] : []));
  const order = shuffle(reserved, rng);
  return { seed, beltSize: params.beltSize, rules, order, containers, bridge: bridgeAcross(params.beltSize, rules) };
}

/**
 * The bridge, only when the machine is to lower it: it cuts the belt into two halves, and
 * containers are spread evenly, so each half has its share. Draws nothing from the generator,
 * so a level without it is exactly what it was before bridges existed.
 */
function bridgeAcross(beltSize: number, rules: Rules): Bridge | null {
  const half = Math.floor(beltSize / 2);
  return rules.bridgeEvery > 0 && half >= 2 ? [half - 1, beltSize - 1] : null;
}

const isSequence = (goal: Color[]): boolean => goal.some((color) => color !== goal[0]);

/**
 * Locks each of the `locked` containers with its own key, hides that key under a different
 * full container, and moves a few blocks behind each lock, taken from the tops of the full
 * containers. Every full container keeps at least one block, so its key stays reachable.
 */
function lockContainers(locked: Draft[], full: Draft[], rng: Rng): void {
  const holders = shuffle([...full], rng);
  locked.forEach((container, key) => {
    container.lock = key;
    const holder = holders[key];
    if (holder) holder.key = key;

    for (let n = 1 + rng.int(container.capacity); n > 0; n--) {
      const donors = full.filter((donor) => donor.blocks.length > 1);
      const block = donors[rng.int(Math.max(donors.length, 1))]?.blocks.pop();
      if (block !== undefined) container.blocks.push(block);
    }
  });
}

/**
 * Sets `howMany` colors aside for sequences and returns them. Their blocks, shuffled a second
 * time, become the goal of as many containers: the one sized for each of those colors, or a
 * same-sized spare one half of the time.
 */
function giveSequences(full: Draft[], spares: Draft[], palette: Color[], sizes: number[], howMany: number, rng: Rng): Color[] {
  const sequenced = shuffle([...palette], rng).slice(0, Math.min(howMany, palette.length));
  const holders = sequenced.flatMap((color) => {
    const own = full[color];
    const spare = spares.find((container) => container.goal === null && container.capacity === own?.capacity);
    const holder = spare && rng.next() < 0.5 ? spare : own;
    // Marked at once, so the same spare is not chosen twice.
    if (holder) holder.goal = [];
    return holder ? [holder] : [];
  });
  const goals = deal(shuffle(blocksOf(sequenced, sizes), rng), holders.map((holder) => holder.capacity));
  holders.forEach((holder, i) => (holder.goal = goals[i] ?? null));
  return sequenced;
}

/** Reserves some containers, each for a color that fills it exactly and that no other container has. */
function reserve(containers: Draft[], colors: Color[], sizes: number[], ratio: number, rng: Rng): void {
  const available = shuffle([...colors], rng);
  for (const container of containers) {
    if (container.goal || rng.next() >= ratio) continue;
    const i = available.findIndex((color) => sizes[color] === container.capacity);
    const [color] = i >= 0 ? available.splice(i, 1) : [];
    if (color !== undefined) container.goal = new Array<Color>(container.capacity).fill(color);
  }
}

/** Hides the wanted share of the blocks that are neither on top nor behind a lock. */
function hideBlocks(containers: ContainerSpec[], ratio: number, rng: Rng): void {
  const buried = containers.flatMap((container) =>
    container.lock !== null ? [] : container.blocks.slice(0, -1).map((_, index) => ({ container, index })),
  );
  for (let n = Math.round(ratio * buried.length); n > 0 && buried.length > 0; n--) {
    const [chosen] = buried.splice(rng.int(buried.length), 1);
    if (chosen) chosen.container.hidden[chosen.index] = true;
  }
}
