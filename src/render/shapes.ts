import type { Cargo, Color } from '../core/types';

// Colors and the small drawings everything on the board is made of.

export const PALETTE = ['#ff4d5e', '#3d8bff', '#35d07f', '#ffc933', '#a76bff', '#22d3ee', '#eef0f7', '#ff7ac3'];
export const NIGHT = '#0a0b1e';
export const DUSK = '#17143c';
/** The belt: its bed, and the rails along its edges. */
export const BED = '#12143a';
export const RAIL = '#3b3f86';
export const NEUTRAL = '#8f93c4';
export const TEXT = '#f1f0ff';
export const TEXT_DIM = '#9a9bd0';
export const WARNING = '#ff3355';
/** What the player can press, and stars: the button-like lights, the star of the fill order. */
export const SIGNAL = '#ffd23f';
/** The machine announcing and making its own moves: never yellow, since nothing of it can be pressed. */
export const MACHINE = '#ff8a2a';
/** Each key and its lock share a metal. Colors only, no letters or numbers: nothing says which to open first. */
export const KEY_TINTS = ['#ffc83d', '#d5dbe8', '#ff9a62', '#7fe3c4'];
export const KEY_INK = '#2a2010';
export const keyTint = (id: number): string => KEY_TINTS[id % KEY_TINTS.length] ?? '#ffc83d';
const UNKNOWN = '#2b2e5c';
export const FONT = 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif';

export const colorOf = (color: Color): string => PALETTE[color % PALETTE.length] ?? NEUTRAL;

// ---------------------------------------------------------------------------------------------
// Color arithmetic
// ---------------------------------------------------------------------------------------------

type Rgb = [number, number, number];

function rgbOf(hex: string): Rgb {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** The color part of the way toward another: 0 leaves it, 1 replaces it. */
export function mix(hex: string, toward: string, amount: number): string {
  const from = rgbOf(hex);
  const to = rgbOf(toward);
  const [r, g, b] = from.map((channel, i) => Math.round(channel + ((to[i] ?? channel) - channel) * amount));
  return `rgb(${r}, ${g}, ${b})`;
}

export const lighter = (hex: string, amount: number): string => mix(hex, '#ffffff', amount);
export const darker = (hex: string, amount: number): string => mix(hex, '#05061a', amount);

export function alpha(hex: string, opacity: number): string {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

/** Whether dark ink reads better than light ink on this color. */
function isLight(hex: string): boolean {
  const [r, g, b] = rgbOf(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

// ---------------------------------------------------------------------------------------------
// Sprites: drawn once, large, then stamped at any size
// ---------------------------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D;

/** Side of a block in its sprite, and the room left around it for its shadow. */
const FACE = 128;
const MARGIN = 28;
const sprites = new Map<string, HTMLCanvasElement>();

function sprite(name: string, side: number, paint: (ctx: Ctx) => void): HTMLCanvasElement {
  const known = sprites.get(name);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx);
  sprites.set(name, canvas);
  return canvas;
}

/** A thick tile lit from above: a darker side below, a glossy face on top. */
function tile(tint: string): HTMLCanvasElement {
  return sprite(`tile:${tint}`, FACE + 2 * MARGIN, (ctx) => {
    const at = MARGIN;
    const radius = FACE * 0.24;
    const lift = FACE * 0.07;

    ctx.shadowColor = 'rgba(2, 3, 20, 0.55)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 7;
    ctx.fillStyle = darker(tint, 0.45);
    ctx.beginPath();
    ctx.roundRect(at, at + lift, FACE, FACE - lift, radius);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    const face = ctx.createLinearGradient(0, at, 0, at + FACE - lift);
    face.addColorStop(0, lighter(tint, 0.24));
    face.addColorStop(0.5, tint);
    face.addColorStop(1, darker(tint, 0.14));
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.roundRect(at, at, FACE, FACE - lift, radius);
    ctx.fill();

    const gloss = ctx.createLinearGradient(0, at, 0, at + FACE * 0.46);
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = gloss;
    ctx.beginPath();
    ctx.roundRect(at + FACE * 0.07, at + FACE * 0.05, FACE * 0.86, FACE * 0.42, radius * 0.75);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(at + 1.5, at + 1.5, FACE - 3, FACE - lift - 3, radius - 1.5);
    ctx.stroke();
  });
}

function stamp(ctx: Ctx, image: HTMLCanvasElement, cx: number, cy: number, size: number): void {
  const side = (size * image.width) / FACE;
  ctx.drawImage(image, cx - side / 2, cy - side / 2, side, side);
}

/** A soft light of a color, added to what is under it. */
export function glow(ctx: Ctx, cx: number, cy: number, radius: number, tint: string, strength: number): void {
  if (strength <= 0 || radius <= 0) return;
  const image = sprite(`glow:${tint}`, 96, (paint) => {
    const fade = paint.createRadialGradient(48, 48, 0, 48, 48, 48);
    fade.addColorStop(0, alpha(tint, 0.9));
    fade.addColorStop(0.35, alpha(tint, 0.35));
    fade.addColorStop(1, alpha(tint, 0));
    paint.fillStyle = fade;
    paint.fillRect(0, 0, 96, 96);
  });
  const before = ctx.globalCompositeOperation;
  const opacity = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = opacity * Math.min(strength, 1);
  ctx.drawImage(image, cx - radius, cy - radius, radius * 2, radius * 2);
  ctx.globalAlpha = opacity;
  ctx.globalCompositeOperation = before;
}

// ---------------------------------------------------------------------------------------------
// Small drawings
// ---------------------------------------------------------------------------------------------

export function square(ctx: Ctx, cx: number, cy: number, size: number): void {
  ctx.beginPath();
  ctx.roundRect(cx - size / 2, cy - size / 2, size, size, size * 0.24);
}

/** Each color also has its own mark, so blocks can be told apart without relying on hue. */
export function mark(ctx: Ctx, color: Color, cx: number, cy: number, size: number, ink: string): void {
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

/** The ink a color's mark is drawn in on its block: dark on light colors, light on dark ones. */
const inkOn = (tint: string): string => (isLight(tint) ? 'rgba(24, 18, 60, 0.6)' : 'rgba(255, 255, 255, 0.92)');

export function key(ctx: Ctx, cx: number, cy: number, size: number, color: string): void {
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

export function star(ctx: Ctx, cx: number, cy: number, radius: number, tint = SIGNAL): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 === 0 ? radius : radius * 0.48;
    ctx.lineTo(cx + d * Math.cos(a), cy + d * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = tint;
  ctx.fill();
}

export function padlock(ctx: Ctx, cx: number, cy: number, size: number, color: string): void {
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

/** The face of a tile sits a little above its middle, on top of its side. */
const FACE_SHIFT = 0.035;

/** A block in its color, with its mark. */
export function block(ctx: Ctx, cx: number, cy: number, size: number, color: Color): void {
  const tint = colorOf(color);
  stamp(ctx, tile(tint), cx, cy, size);
  mark(ctx, color, cx, cy - size * FACE_SHIFT, size, inkOn(tint));
}

/** A block whose color the player has not seen yet. */
export function unknown(ctx: Ctx, cx: number, cy: number, size: number): void {
  stamp(ctx, tile(UNKNOWN), cx, cy, size);
  label(ctx, '?', cx, cy - size * FACE_SHIFT, size * 0.56, 'rgba(210, 212, 255, 0.55)');
}

/** What rides the belt: a block, or a key drawn as a block in its metal so it stands out on the dark belt. */
export function cargo(ctx: Ctx, cx: number, cy: number, size: number, item: Cargo): void {
  if (item.kind === 'block') return block(ctx, cx, cy, size, item.color);
  stamp(ctx, tile(keyTint(item.key)), cx, cy, size);
  key(ctx, cx, cy - size * FACE_SHIFT, size * 0.9, KEY_INK);
}

/** The color a piece of cargo shines in. */
export const tintOf = (item: Cargo): string => (item.kind === 'block' ? colorOf(item.color) : keyTint(item.key));

export function label(ctx: Ctx, text: string, cx: number, cy: number, px: number, color: string): void {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(px)}px ${FONT}`;
  ctx.fillText(text, cx, cy);
}
