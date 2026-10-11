import { completionBarred, followsPattern, isComplete, nextInOrder } from '../core/rules';
import { isKey, keyOf, type Color, type GameState } from '../core/types';
import type { Viewport } from './canvas';
import type { BlockHit, Layout } from './layout';

export interface Scene {
  state: GameState;
  layout: Layout;
  /** Belt cell of each block before the last tick, by block id. */
  previousCells: Map<number, number>;
  /** Progress from the last tick to the next one, in [0, 1). */
  alpha: number;
  hover: BlockHit | null;
  hoverLegal: boolean;
  hud: string;
  /** Clock for pulsing highlights, in milliseconds. */
  time: number;
  /** A message shown over the board until the next tap. */
  card: { title: string; text: string } | null;
  /** Stars earned on the level just won, and the target they were measured against. */
  result: { stars: number; target: number } | null;
}

const PALETTE = ['#e5484d', '#3e8ef7', '#46b55a', '#f5c518', '#9b5de5', '#25c2d6', '#e8e4dc', '#ff7ab6'];
const BACKGROUND = '#14161c';
const TRACK = '#262a35';
const TRACK_MARK = '#343947';
const NEUTRAL = '#7a8092';
const TEXT = '#e8eaf0';
const TEXT_DIM = '#9aa0b4';
const WARNING = '#ff5252';
/** Each key and its lock share a metal and a letter. */
const KEY_TINTS = ['#ffc83d', '#d5dbe8', '#ff9a62', '#7fe3c4'];
const KEY_INK = '#2a2010';
const keyTint = (id: number): string => KEY_TINTS[id % KEY_TINTS.length] ?? '#ffc83d';
const keyLetter = (id: number): string => String.fromCharCode(65 + (id % 26));
const UNKNOWN = '#3a3f4d';
const MARK = 'rgba(0, 0, 0, 0.3)';

const colorOf = (color: Color): string => PALETTE[color % PALETTE.length] ?? NEUTRAL;

function square(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
  ctx.beginPath();
  ctx.roundRect(cx - size / 2, cy - size / 2, size, size, size * 0.2);
}

/** Each color also has its own mark, so blocks can be told apart without relying on hue. */
function mark(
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

function key(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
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

function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, earned = true): void {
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

function padlock(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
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

function block(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: Color): void {
  square(ctx, cx, cy, size);
  if (isKey(color)) {
    // A key travels as a metal block with its letter, so it stands out on the dark belt.
    ctx.fillStyle = keyTint(keyOf(color));
    ctx.fill();
    key(ctx, cx, cy - size * 0.12, size * 0.8, KEY_INK);
    label(ctx, keyLetter(keyOf(color)), cx, cy + size * 0.24, size * 0.34, KEY_INK);
    return;
  }
  ctx.fillStyle = colorOf(color);
  ctx.fill();
  mark(ctx, color, cx, cy, size);
}

function label(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, px: number, color: string): void {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(px)}px system-ui, sans-serif`;
  ctx.fillText(text, cx, cy);
}

export function draw(ctx: CanvasRenderingContext2D, viewport: Viewport, scene: Scene): void {
  const { state, layout } = scene;
  const { blockSize, slotSize, loop } = layout;

  ctx.globalAlpha = 1;
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  // Belt track and cell marks.
  ctx.beginPath();
  ctx.roundRect(loop.x, loop.y, loop.w, loop.h, loop.r);
  ctx.strokeStyle = TRACK;
  ctx.lineWidth = blockSize * 1.3;
  ctx.stroke();
  ctx.fillStyle = TRACK_MARK;
  for (let cell = 0; cell < state.belt.length; cell++) {
    const p = layout.beltPoint(cell);
    ctx.beginPath();
    ctx.arc(p.x, p.y, blockSize * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  const turn = state.rules.fillOrder ? nextInOrder(state) : null;

  // Fill order: the one container to fill now, the reserved container of the next color in the
  // order, even if it is locked. It keeps its mark until it is filled.
  const homes = new Set(turn === null ? [] : state.containers.filter((c) => c.color === turn && !isComplete(c)));

  state.containers.forEach((container, c) => {
    // The container to fill now sits on a pulsing band, under a star.
    if (turn !== null && homes.has(container)) {
      const from = layout.containerBlock(container, 0);
      const to = layout.containerBlock(container, container.capacity - 1);
      const pulse = 0.5 + 0.5 * Math.sin(scene.time / 260);
      ctx.globalAlpha = 0.3 + 0.35 * pulse;
      ctx.strokeStyle = colorOf(turn);
      ctx.lineCap = 'round';
      ctx.lineWidth = slotSize * (1.3 + 0.12 * pulse);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.globalAlpha = 1;

      // Past the outer end, and past the key badge if there is one.
      const at = layout.containerBlock(container, container.hidesKey !== null ? -1.8 : -0.85);
      star(ctx, at.x, at.y, slotSize * (0.4 + 0.05 * pulse));
    }

    const outline = Math.max(1.5, slotSize * 0.06);

    for (let index = 0; index < container.capacity; index++) {
      const p = layout.containerBlock(container, index);
      const color = container.blocks[index];
      // What this place is meant to hold: its color in the sequence, or the container's own color.
      const expected = container.pattern?.[index] ?? container.color;
      const reserved = expected !== null;
      const tint = expected === null ? NEUTRAL : colorOf(expected);
      if (color === undefined) {
        // Empty place: tinted if reserved, dashed while the container is locked.
        square(ctx, p.x, p.y, slotSize * 0.92);
        if (expected !== null) {
          ctx.globalAlpha = 0.18;
          ctx.fillStyle = tint;
          ctx.fill();
          if (container.pattern) {
            // A sequence also shows the expected mark, since hue alone is not enough.
            ctx.globalAlpha = 0.55;
            mark(ctx, expected, p.x, p.y, slotSize * 0.92, tint);
            square(ctx, p.x, p.y, slotSize * 0.92);
          }
          ctx.globalAlpha = 1;
        }
        ctx.setLineDash(container.opensWith !== null ? [slotSize * 0.14, slotSize * 0.12] : []);
        ctx.strokeStyle = tint;
        ctx.lineWidth = outline;
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }

      const size = slotSize * (reserved ? 0.82 : 0.92);
      if (container.hidden[index]) {
        square(ctx, p.x, p.y, size);
        ctx.fillStyle = UNKNOWN;
        ctx.fill();
        label(ctx, '?', p.x, p.y, slotSize * 0.5, TEXT_DIM);
      } else {
        block(ctx, p.x, p.y, size, color);
      }
      if (reserved) {
        // Keep the reserved color visible around whatever currently sits there.
        square(ctx, p.x, p.y, slotSize * 0.96);
        ctx.strokeStyle = tint;
        ctx.lineWidth = outline;
        ctx.stroke();
      }
      if (scene.hover && scene.hover.container === c && index >= scene.hover.index) {
        square(ctx, p.x, p.y, slotSize * 0.92);
        ctx.strokeStyle = scene.hoverLegal ? TEXT : WARNING;
        ctx.lineWidth = Math.max(2, slotSize * 0.08);
        ctx.stroke();
      }
    }

    // Fill order: one place left, but this container may not be completed for now. A no-entry
    // sign in that place says why the last block keeps riding past. Never shown when it would
    // give away blocks the player cannot see.
    const oneLeft = container.blocks.length + 1 === container.capacity;
    const single = container.color ?? container.blocks[0] ?? null;
    const ready = container.pattern
      ? followsPattern(container, container.pattern)
      : single !== null && container.blocks.every((b) => b === single);
    const visible = container.opensWith === null && !container.hidden.some(Boolean);
    if (oneLeft && ready && visible && completionBarred(state, container)) {
      const p = layout.containerBlock(container, container.blocks.length);
      const r = slotSize * 0.27;
      ctx.strokeStyle = WARNING;
      ctx.lineWidth = Math.max(2.5, slotSize * 0.09);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.moveTo(p.x - r * 0.7, p.y - r * 0.7);
      ctx.lineTo(p.x + r * 0.7, p.y + r * 0.7);
      ctx.stroke();
    }

    if (container.opensWith !== null) {
      // A padlock on the belt end, in its key's metal and with the key's letter.
      const p = layout.containerBlock(container, container.capacity - 1);
      const tint = keyTint(container.opensWith);
      ctx.beginPath();
      ctx.arc(p.x, p.y, slotSize * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = BACKGROUND;
      ctx.fill();
      ctx.strokeStyle = tint;
      ctx.lineWidth = outline;
      ctx.stroke();
      padlock(ctx, p.x, p.y - slotSize * 0.04, slotSize * 1.1, tint);
      label(ctx, keyLetter(container.opensWith), p.x, p.y + slotSize * 0.13, slotSize * 0.3, KEY_INK);
    }
    if (container.hidesKey !== null) {
      // The key waits under the bottom block: a badge past the outer end of the container.
      const p = layout.containerBlock(container, -0.85);
      ctx.beginPath();
      ctx.arc(p.x, p.y, slotSize * 0.44, 0, Math.PI * 2);
      ctx.fillStyle = keyTint(container.hidesKey);
      ctx.fill();
      key(ctx, p.x, p.y - slotSize * 0.1, slotSize * 0.66, KEY_INK);
      label(ctx, keyLetter(container.hidesKey), p.x, p.y + slotSize * 0.2, slotSize * 0.3, KEY_INK);
    }

    // Blocks on their way out keep their place, shrunk, until the belt takes them.
    const queued = container.leaving.length;
    container.leaving.forEach((leaving, k) => {
      const p = layout.containerBlock(container, container.blocks.length + queued - 1 - k);
      block(ctx, p.x, p.y, slotSize * 0.6, leaving.color);
    });
  });

  // Blocks on the belt, interpolated from where they were before the last tick.
  state.belt.forEach((beltBlock, cell) => {
    if (!beltBlock) return;
    const previous = scene.previousCells.get(beltBlock.id);
    let { x, y } = layout.beltPoint(previous === undefined || previous === cell ? cell : previous + scene.alpha);
    const origin = previous === undefined && state.containers.find((container) => container.cell === cell);
    if (origin) {
      // Just picked: slide in from the container it came from.
      const from = layout.containerBlock(origin, origin.capacity - 1);
      x = from.x + (x - from.x) * scene.alpha;
      y = from.y + (y - from.y) * scene.alpha;
    }
    const size = blockSize * 0.9;
    block(ctx, x, y, size, beltBlock.color);

    if (state.travelLimit > 0 && !isKey(beltBlock.color)) {
      // Laps left before this block loses the game, in a corner badge; the last lap stands out.
      const lapsLeft = Math.max(Math.ceil((state.travelLimit - beltBlock.travelled) / state.belt.length), 0);
      const last = lapsLeft <= 1;
      if (last) {
        square(ctx, x, y, size);
        ctx.strokeStyle = TEXT;
        ctx.lineWidth = Math.max(2, blockSize * 0.08);
        ctx.stroke();
      }
      const bx = x + size * 0.32;
      const by = y - size * 0.32;
      ctx.beginPath();
      ctx.arc(bx, by, size * 0.21, 0, Math.PI * 2);
      ctx.fillStyle = last ? WARNING : BACKGROUND;
      ctx.fill();
      label(ctx, String(lapsLeft), bx, by + size * 0.01, size * 0.27, TEXT);
    }
  });

  ctx.textBaseline = 'middle';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = TEXT_DIM;
  ctx.textAlign = 'left';
  ctx.fillText(scene.hud, 12, 16);

  if (state.rules.fillOrder) {
    // Colors in the order they must be completed: done ones fade, the next one is outlined.
    const chip = 20;
    const gap = 8;
    const next = nextInOrder(state);
    const done = new Set(state.containers.filter(isComplete).map((container) => container.blocks[0]));
    ctx.fillText('Fill order', 12, 43);
    const start = 12 + ctx.measureText('Fill order').width + 12 + chip / 2;
    state.order.forEach((color, i) => {
      const cx = start + i * (chip + gap);
      ctx.globalAlpha = done.has(color) ? 0.3 : 1;
      block(ctx, cx, 43, chip, color);
      ctx.globalAlpha = 1;
      if (color === next) {
        square(ctx, cx, 43, chip + 5);
        ctx.strokeStyle = TEXT;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });
  }

  if (scene.card) {
    // A message card: title, then the text wrapped to a comfortable width.
    const unit = Math.min(viewport.width, viewport.height);
    const size = Math.max(Math.round(unit / 30), 15);
    const width = Math.min(viewport.width - 48, size * 26);
    ctx.fillStyle = 'rgba(10, 11, 15, 0.82)';
    ctx.fillRect(0, 0, viewport.width, viewport.height);
    ctx.font = `${size}px system-ui, sans-serif`;
    const lines: string[] = [];
    let line = '';
    for (const word of scene.card.text.split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(longer).width > width) {
        lines.push(line);
        line = word;
      } else {
        line = longer;
      }
    }
    lines.push(line);

    const top = viewport.height / 2 - (lines.length * size * 1.4) / 2;
    label(ctx, scene.card.title, viewport.width / 2, top - size * 2.2, size * 1.7, TEXT);
    ctx.font = `${size}px system-ui, sans-serif`;
    ctx.fillStyle = TEXT;
    lines.forEach((text, i) => ctx.fillText(text, viewport.width / 2, top + i * size * 1.4));
    ctx.fillStyle = TEXT_DIM;
    ctx.fillText('Tap to continue', viewport.width / 2, top + (lines.length + 1.2) * size * 1.4);
    return;
  }

  if (state.status !== 'playing') {
    const unit = Math.min(viewport.width, viewport.height);
    ctx.fillStyle = 'rgba(10, 11, 15, 0.65)';
    ctx.fillRect(0, 0, viewport.width, viewport.height);
    const title = state.status === 'won' ? 'Sorted!' : state.expired ? 'Too many laps' : 'Jammed';
    label(ctx, title, viewport.width / 2, viewport.height / 2, unit / 9, TEXT);
    ctx.font = `${Math.round(unit / 26)}px system-ui, sans-serif`;
    ctx.fillStyle = TEXT_DIM;
    let below = viewport.height / 2 + unit / 9;
    if (state.status === 'won' && scene.result) {
      // Three stars, the earned ones filled, then how the picks compare to the target.
      const radius = unit / 22;
      for (let i = 0; i < 3; i++) {
        star(ctx, viewport.width / 2 + (i - 1) * radius * 2.6, below, radius, i < scene.result.stars);
      }
      below += radius * 2.4;
      ctx.fillStyle = TEXT_DIM;
      ctx.fillText(`${state.picks} picks, target ${scene.result.target}`, viewport.width / 2, below);
      below += unit / 20;
    }
    ctx.fillStyle = TEXT_DIM;
    ctx.fillText(state.status === 'won' ? 'Tap for the next level' : 'Tap to retry', viewport.width / 2, below);
  }
}
