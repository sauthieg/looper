import type { StageId } from '../core/campaign';
import type { Backdrop } from './backdrops';

// Worlds: where a level is played. Purely a matter of drawing: the game itself knows nothing of
// them, and the same level plays the same in every world.

export type WorldId = 'studio' | 'tundra' | 'forge' | 'voyage' | 'blackout';

export interface World {
  id: WorldId;
  backdrop: Backdrop;
  /** The light of the place: the deck, the reading heads, the room. Never yellow nor orange, which mean "press" and "the machine". */
  accent: string;
  /** Played in the dark, with light only around what matters: the belt and what can be picked. */
  dark: boolean;
}

/** Every world, from the calmest to the boldest. */
export const WORLDS: World[] = [
  // The original room.
  { id: 'studio', backdrop: 'night', accent: '#7c6cff', dark: false },
  // Under the northern lights.
  { id: 'tundra', backdrop: 'aurora', accent: '#35d07f', dark: false },
  // Over the embers.
  { id: 'forge', backdrop: 'embers', accent: '#d47cff', dark: false },
  // Flying through space.
  { id: 'voyage', backdrop: 'warp', accent: '#6aa8ff', dark: false },
  // The lights are out: only the belt and what can be picked are lit.
  { id: 'blackout', backdrop: 'night', accent: '#9fb4ff', dark: true },
];

export const WORLD_IDS: WorldId[] = WORLDS.map((w) => w.id);

export function worldNamed(id: string | null | undefined): World | undefined {
  return WORLDS.find((w) => w.id === id);
}

/** The world of each campaign stage: the original room at first, then a change of place every stage or two. */
const STAGE_WORLDS: Record<StageId, WorldId> = {
  belt: 'studio',
  reserved: 'studio',
  laps: 'tundra',
  reverse: 'tundra',
  tighter: 'forge',
  hidden: 'blackout',
  sizes: 'voyage',
  noRoom: 'forge',
  keys: 'tundra',
  bridge: 'voyage',
  surprise: 'forge',
  sequences: 'tundra',
  order: 'blackout',
  everything: 'voyage',
};

const firstWorld = WORLDS[0] as World;

/** Where the levels of a campaign stage are played. */
export const worldOfStage = (stage: StageId): World => worldNamed(STAGE_WORLDS[stage]) ?? firstWorld;

/** The world a free-play setting names, or the first one. */
export const worldOrDefault = (id: string | null | undefined): World => worldNamed(id) ?? firstWorld;
