import type { Cargo, Color } from '../core/types';

// Colors and the small drawings everything on the board is made of.

export const PALETTE = ['#e5484d', '#3e8ef7', '#46b55a', '#f5c518', '#9b5de5', '#25c2d6', '#e8e4dc', '#ff7ab6'];
export const BACKGROUND = '#14161c';
export const TRACK = '#262a35';
export const TRACK_MARK = '#343947';
export const NEUTRAL = '#7a8092';
export const TEXT = '#e8eaf0';
export const TEXT_DIM = '#9aa0b4';
export const WARNING = '#ff5252';
/** Each key and its lock share a metal. Colors only, no letters or numbers: nothing says which to open first. */
export const KEY_TINTS = ['#ffc83d', '#d5dbe8', '#ff9a62', '#7fe3c4'];
export const KEY_INK = '#2a2010';
export const keyTint = (id: number): string => KEY_TINTS[id % KEY_TINTS.length] ?? '#ffc83d';
export const UNKNOWN = '#3a3f4d';
export const MARK = 'rgba(0, 0, 0, 0.3)';

export const colorOf = (color: Color): string => PALETTE[color % PALETTE.length] ?? NEUTRAL;

export function square(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
  ctx.beginPath();
  ctx.roundRect(cx - size / 2, cy - size / 2, size, size, size * 0.2);
}

/** Each color also has its own mark, so blocks can be told apart without relying on hue. */
export function mark(
  ctx: CanvasRenderingContext2D,
  color: Color,
  cx: number,
  cy: number,
  size: number,
  ink = MARK,
): void {
  const r = size * 0.23;
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineWidth = size * 0.11;
  ctx.beginPath();
  switch (color % PALETTE.length) {
    case 0:
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      break;
    case 1:
      ctx.moveTo(cx, cy - r * 1.1);
      ctx.lineTo(cx + r * 1.15, cy + r * 0.9);
      ctx.lineTo(cx - r * 1.15, cy + r * 0.9);
      break;
    case 2:
      ctx.rect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
      break;
    case 3:
      ctx.moveTo(cx, cy - r * 1.25);
      ctx.lineTo(cx + r * 1.25, cy);
      ctx.lineTo(cx, cy + r * 1.25);
      ctx.lineTo(cx - r * 1.25, cy);
      break;
    case 4:
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const d = i % 2 === 0 ? r * 1.3 : r * 0.55;
        ctx.lineTo(cx + d * Math.cos(a), cy + d * Math.sin(a));
      }
      break;
    case 5:
      ctx.rect(cx - r * 1.15, cy - r * 0.38, r * 2.3, r * 0.76);
      ctx.rect(cx - r * 0.38, cy - r * 1.15, r * 0.76, r * 2.3);
      break;
    case 6:
      ctx.arc(cx, cy, r * 0.9, 0, Math.PI * 2);
      ctx.stroke();
      return;
    default:
      ctx.rect(cx - r * 1.15, cy - r * 0.85, r * 2.3, r * 0.6);
      ctx.rect(cx - r * 1.15, cy + r * 0.25, r * 2.3, r * 0.6);
  }
  ctx.fill();
}

export function key(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx - size * 0.17, cy, size * 0.13, 0, Math.PI * 2);
  ctx.moveTo(cx - size * 0.04, cy);
  ctx.lineTo(cx + size * 0.3, cy);
  ctx.moveTo(cx + size * 0.16, cy);
  ctx.lineTo(cx + size * 0.16, cy + size * 0.13);
  ctx.moveTo(cx + size * 0.28, cy);
  ctx.lineTo(cx + size * 0.28, cy + size * 0.13);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

export function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, earned = true): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 === 0 ? radius : radius * 0.45;
    ctx.lineTo(cx + d * Math.cos(a), cy + d * Math.sin(a));
  }
  ctx.closePath();
  if (earned) {
    ctx.fillStyle = TEXT;
    ctx.fill();
  } else {
    ctx.strokeStyle = NEUTRAL;
    ctx.lineWidth = Math.max(1.5, radius * 0.12);
    ctx.stroke();
  }
}

export function padlock(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = size * 0.08;
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.06, size * 0.14, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(cx - size * 0.22, cy - size * 0.06, size * 0.44, size * 0.32, size * 0.06);
  ctx.fill();
}

/** A block in its color, with its mark. */
export function block(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: Color): void {
  square(ctx, cx, cy, size);
  ctx.fillStyle = colorOf(color);
  ctx.fill();
  mark(ctx, color, cx, cy, size);
}

/** What rides the belt: a block, or a key drawn as a block in its metal so it stands out on the dark belt. */
export function cargo(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, item: Cargo): void {
  if (item.kind === 'block') return block(ctx, cx, cy, size, item.color);
  square(ctx, cx, cy, size);
  ctx.fillStyle = keyTint(item.key);
  ctx.fill();
  key(ctx, cx, cy, size * 0.9, KEY_INK);
}

export function label(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, px: number, color: string): void {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(px)}px system-ui, sans-serif`;
  ctx.fillText(text, cx, cy);
}
