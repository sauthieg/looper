/** Index into the color palette. */
export type Color = number;

/**
 * A key rides the belt like a block, under a negative pseudo-color that carries its number.
 * Each key opens the one lock with the same number.
 */
export const keyColor = (key: number): Color => -1 - key;
export const isKey = (color: Color): boolean => color < 0;
export const keyOf = (color: Color): number => -1 - color;

/** `neighbor`: opens when a container next to it is filled. `key`: opens when its own key passes it. */
export type Lock = 'neighbor' | 'key';

export interface ContainerSpec {
  capacity: number;
  /** Color the container is reserved for, or null for an uncolored container. */
  color: Color | null;
  /**
   * Colors the container must end up holding, bottom to top, instead of a single color; null
   * for an ordinary container. It then only takes the next color of the sequence.
   */
  pattern: Color[] | null;
  /** Belt cell the container sits next to. */
  cell: number;
  /** Blocks from bottom to top; blocks are picked from, and sorted onto, the end. */
  blocks: Color[];
  /** A locked container gives and takes nothing, and keeps its blocks hidden. */
  lock: Lock | null;
  /** For a key lock, the number of the key that opens it. */
  opensWith: number | null;
  /** Number of the key lying under the blocks, released when the container is emptied. */
  hidesKey: number | null;
}

export interface Container extends ContainerSpec {
  /** Picked blocks waiting to enter the belt, next one first. */
  leaving: BeltBlock[];
  /** For each block, whether its color is still unknown to the player. */
  hidden: boolean[];
}

/** Optional constraints; each can be switched on or off independently. */
export interface Rules {
  /** Laps a block may ride the belt before the game is lost; 0 for no limit. */
  maxLaps: number;
  /** Most blocks allowed on the belt at once, even if it has more cells; 0 for no limit. */
  beltLimit: number;
  /** A pick may only take blocks of one color. */
  sameColorPicks: boolean;
  /** Share of the blocks below the top ones that start with their color hidden; 0 for none. */
  hiddenRatio: number;
  /** Containers must be filled color by color, in the level's order. */
  fillOrder: boolean;
  /** Every this many ticks, a filled container is dumped back onto the belt; 0 for never. */
  surpriseEvery: number;
}

export interface Level {
  /** Number of cells around the belt, which is also how many blocks it can hold. */
  beltSize: number;
  rules: Rules;
  /** Colors of the reserved containers, in the order they must be filled when `rules.fillOrder` is on. */
  order: Color[];
  containers: ContainerSpec[];
}

export interface BeltBlock {
  /** Stable identity, so a renderer can follow a block from tick to tick. */
  id: number;
  color: Color;
  /** Still next to the container it was picked from; it cannot be sorted until it has moved on. */
  fresh: boolean;
  /** Cells travelled since it entered the belt. */
  travelled: number;
}

export type Status = 'playing' | 'won' | 'lost';

export interface GameState {
  /** One entry per belt cell, null when free. Blocks move toward increasing cells. */
  belt: (BeltBlock | null)[];
  containers: Container[];
  rules: Rules;
  order: Color[];
  /** Cells a block may travel before the game is lost; 0 for no limit. */
  travelLimit: number;
  /** A block reached the travel limit without being sorted. */
  expired: boolean;
  ticks: number;
  /** Tick at which the next surprise dump is due. */
  nextSurprise: number;
  picks: number;
  nextId: number;
  status: Status;
}
