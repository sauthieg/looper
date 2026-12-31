/** Index into the color palette. */
export type Color = number;

/** What can ride the belt: a block of some color, or the key to one lock. */
export type Cargo = { kind: 'block'; color: Color } | { kind: 'key'; key: number };

/** Something on the belt, or about to enter it. */
export type BeltItem = Cargo & {
  /** Stable identity, so a renderer can follow an item from tick to tick. */
  id: number;
  /** Cells travelled since it entered the belt; 0 while it still sits next to where it came from. */
  travelled: number;
};

/** A container as a level describes it. */
export interface ContainerSpec {
  capacity: number;
  /** Belt cell the container sits next to. */
  cell: number;
  /** Blocks from bottom to top; blocks are picked from, and sorted onto, the top. */
  blocks: Color[];
  /** For each block, whether its color is still unknown to the player. */
  hidden: boolean[];
  /**
   * The exact content the container must end with, bottom to top: one color repeated for a
   * reserved container, several for a sequence. Null for a free container, which may end
   * empty or full of any single color.
   */
  goal: Color[] | null;
  /** Number of the key that opens the container; null when it is not locked. */
  lock: number | null;
  /** Number of the key lying under the blocks, released when the container is emptied. */
  key: number | null;
}

/** A container during a game. */
export interface Container extends ContainerSpec {
  /** Picked items waiting to enter the belt, next one first. */
  leaving: BeltItem[];
}

/** Optional constraints; each can be switched on or off independently. */
export interface Rules {
  /** Laps a block may ride the belt before the game is lost; 0 for no limit. */
  maxLaps: number;
  /** Most items allowed on the belt at once, even if it has more cells; 0 for no limit. */
  beltLimit: number;
  /** Containers with a goal must be filled in the level's order. */
  fillOrder: boolean;
  /** Every this many ticks, a filled container is dumped back onto the belt; 0 for never. */
  surpriseEvery: number;
  /** About every this many belt steps, the belt reverses by itself; 0 for never. */
  reverseEvery: number;
  /**
   * About this many belt steps after it last went up, the bridge comes down by itself, cutting
   * the belt in two, then goes back up a little later; 0 for never. The level needs a bridge.
   */
  bridgeEvery: number;
}

/**
 * A bridge across the loop, between two junctions: one after each of these two cells. Closed,
 * it cuts the belt into two smaller loops, each cell leading across the bridge instead of on to
 * its neighbor.
 */
export type Bridge = [number, number];

export interface Level {
  /** The seed the level was generated from, 0 for one written by hand: it also times the machine's events. */
  seed: number;
  /** Number of cells around the belt, which is also how many items it can hold. */
  beltSize: number;
  rules: Rules;
  /** Indices of the containers to fill first, in order, when `rules.fillOrder` is on. */
  order: number[];
  containers: ContainerSpec[];
  /** The bridge the machine lowers and raises by itself; null without one. */
  bridge: Bridge | null;
}

/** `jammed`: the belt is full and nothing on it can be sorted. `outOfLaps`: a block rode too long. */
export type Status = 'playing' | 'won' | 'jammed' | 'outOfLaps';

export interface GameState {
  /** One entry per belt cell, null when free. */
  belt: (BeltItem | null)[];
  /** Which way the belt runs: 1 toward increasing cells, -1 the other way. */
  direction: 1 | -1;
  bridge: Bridge | null;
  /** Whether the bridge is closed, so that the belt runs as two separate loops. */
  split: boolean;
  containers: Container[];
  rules: Rules;
  order: number[];
  ticks: number;
  /** Tick at which the next surprise dump is due. */
  nextSurprise: number;
  /** Tick at which the belt next reverses by itself; Infinity for never. */
  nextReverse: number;
  /**
   * Tick at which the bridge next moves: comes down while it is up, goes back up while it is
   * down; Infinity for never. Coming down waits for picked blocks to finish entering the belt.
   */
  nextBridge: number;
  /** State of the seeded generator that spaces the machine's events: a plain number, so the game can be copied. */
  chance: number;
  picks: number;
  nextId: number;
  status: Status;
}

/** Something that happened during a step, for whoever shows or sounds the game. */
export type GameEvent =
  /** An item left the belt for a container: a block into `place`, or a key into its lock. */
  | { kind: 'sorted'; container: number; cargo: Cargo; place: number; fromCell: number }
  | { kind: 'completed'; container: number }
  | { kind: 'unlocked'; container: number }
  /** A filled container was emptied back onto the belt by a surprise dump. */
  | { kind: 'dumped'; container: number }
  /** The machine's own moves: the belt changed direction, the bridge came down or went up. */
  | { kind: 'reversed' }
  | { kind: 'bridgeDown' }
  | { kind: 'bridgeUp' };
