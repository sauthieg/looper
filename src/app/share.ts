import { tuningFields, type Tuning } from '../tuning';
import type { Position } from './runner';

/**
 * Address of the page with the level and every setting spelled out as URL parameters, and
 * optionally the position reached: opening it replays the picks and stops at the same step.
 */
export function shareLink(tuning: Tuning, seed: number, sample: number | null, position?: Position): string {
  const params = new URLSearchParams(sample === null ? { seed: String(seed) } : { sample: String(sample) });
  if (position) {
    params.set('at', String(position.ticks));
    params.set('replay', position.moves.map((m) => `${m.tick}.${m.container}.${m.count}`).join('_'));
  }
  for (const field of tuningFields) {
    const value = tuning[field.key];
    params.set(field.key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
  }
  return `${location.origin}${location.pathname}?${params}`;
}

/** Reads back the position carried by a link made with `shareLink`, if any. */
export function readPosition(params: URLSearchParams): Position | null {
  const ticks = Number(params.get('at') ?? NaN);
  if (!Number.isInteger(ticks) || ticks < 0) return null;
  const moves = (params.get('replay') ?? '')
    .split('_')
    .map((entry) => entry.split('.').map(Number))
    .filter((parts) => parts.length === 3 && parts.every(Number.isInteger))
    .map(([tick = 0, container = 0, count = 0]) => ({ tick, container, count }));
  return { ticks, moves };
}
