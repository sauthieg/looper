import { beltCapacity, circulating, freeCells, travelLimit, wouldTake } from '../core/rules';
import type { BeltItem, GameState } from '../core/types';

// How close the game is to being lost, from 0 (nothing at stake) to 1 (about to lose), read
// from the position alone. The music follows it: it does not need to be exact, only to rise
// when a player would start to worry and fall when the worry goes away.

const clamp = (value: number): number => Math.min(Math.max(value, 0), 1);

/**
 * How full the belt is against what it may carry. Curved, so a belt a third full is still
 * relaxed and a nearly full one weighs a lot.
 */
function fullness(state: GameState): number {
  const capacity = beltCapacity(state);
  return capacity > 0 ? clamp(circulating(state).length / capacity) ** 1.6 : 0;
}

/**
 * How close the riding blocks are to running out of laps. The closest one decides: a block
 * on its last lap is serious, one about to finish it is the end of the game. Each further
 * block on its last lap adds a little.
 */
function lapDanger(state: GameState, riding: BeltItem[]): number {
  const limit = travelLimit(state);
  if (limit <= 0) return 0;
  const lap = state.belt.length;
  let worst = 0;
  let lastLaps = 0;
  for (const item of riding) {
    if (item.kind !== 'block') continue;
    const left = limit - item.travelled;
    // Far from the end: a slow creep with the share of the ride used. On the last lap and a
    // half: a steep climb to 1 when a single cell is left.
    const creep = 0.35 * clamp(item.travelled / limit) ** 2;
    const close = clamp(1 - (left - 1) / (1.5 * lap));
    const danger = Math.max(creep, close ** 1.3);
    if (left <= lap) lastLaps++;
    worst = Math.max(worst, danger);
  }
  return clamp(worst + 0.08 * Math.max(lastLaps - 1, 0));
}

/**
 * Riding blocks that no container would take right now: they keep going round, taking room
 * and laps. Weighs more on a crowded belt, where they block everything else.
 */
function stranded(state: GameState, riding: BeltItem[]): number {
  const stuck = riding.filter(
    (item) => item.kind === 'block' && !state.containers.some((container) => wouldTake(state, container, item)),
  ).length;
  if (stuck === 0) return 0;
  const share = clamp(stuck / Math.max(3, beltCapacity(state) * 0.5));
  return share * (0.5 + 0.5 * fullness(state));
}

/**
 * How little room is left for a pick: none at all is the worst, a single free cell is tight.
 * Measured against at most four cells, so an empty belt is never tight, whatever its size.
 */
function cramped(state: GameState): number {
  const free = freeCells(state);
  if (free <= 0) return 1;
  return clamp(1 - free / Math.min(4, beltCapacity(state))) ** 1.2;
}

/**
 * The tension of a position, 0 to 1. Each worry is weighed on its own, then they are combined
 * so that any one of them can raise the tension and several together raise it further,
 * without ever passing 1.
 */
export function tensionOf(state: GameState): number {
  const riding = state.belt.filter((item): item is BeltItem => item !== null);
  const worries: [weight: number, amount: number][] = [
    [0.97, lapDanger(state, riding)],
    [0.55, fullness(state)],
    [0.45, stranded(state, riding)],
    [0.5, cramped(state)],
  ];
  const calm = worries.reduce((left, [weight, amount]) => left * (1 - weight * amount), 1);
  const tension = clamp(1 - calm);
  return Number.isFinite(tension) ? tension : 0;
}
