import { tuningFields, type Tuning } from '../tuning';
import type { Move, Position } from './runner';

/**
 * Address of the page with the level and every setting spelled out as URL parameters, and
 * optionally the position reached: opening it replays the picks and stops at the same step.
 */
export function shareLink(tuning: Tuning, seed: number, sample: number | null, position?: Position): string {
  const params = new URLSearchParams(sample === null ? { seed: String(seed) } : { sample: String(sample) });
  if (position) {
    params.set('at', String(position.ticks));
    params.set('replay', position.moves.map(written).join('_'));
  }
  for (const field of tuningFields) {
    const value = tuning[field.key];
    params.set(field.key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
  }
  return `${location.origin}${location.pathname}?${params}`;
}

/** A move as a link carries it: `step.container.count` for a pick, `step.r` for the lever, `step.b` for the bridge. */
const written = (move: Move): string =>
  move.kind === 'pick' ? `${move.tick}.${move.container}.${move.count}` : `${move.tick}.${move.kind === 'reverse' ? 'r' : 'b'}`;

function read(entry: string): Move | null {
  const [at, what, count] = entry.split('.');
  const tick = Number(at);
  if (at === undefined || at === '' || !Number.isInteger(tick)) return null;
  if (what === 'r') return { tick, kind: 'reverse' };
  if (what === 'b') return { tick, kind: 'bridge' };
  const container = Number(what);
  const blocks = Number(count);
  if (what === undefined || count === undefined || !Number.isInteger(container) || !Number.isInteger(blocks)) return null;
  return { tick, kind: 'pick', container, count: blocks };
}

/** Reads back the position carried by a link made with `shareLink`, if any. */
export function readPosition(params: URLSearchParams): Position | null {
  const ticks = Number(params.get('at') ?? NaN);
  if (!Number.isInteger(ticks) || ticks < 0) return null;
  const moves = (params.get('replay') ?? '')
    .split('_')
    .map(read)
    .filter((move): move is Move => move !== null);
  return { ticks, moves };
}
