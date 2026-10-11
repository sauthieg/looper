import {
  completionBarred,
  hasHiddenBlocks,
  isComplete,
  isLocked,
  isOnTrack,
  nextInOrder,
  reservedColor,
  travelLimit,
} from '../core/rules';
import type { BeltItem, Container, GameEvent, GameState } from '../core/types';
import { t } from '../i18n';
import type { Viewport } from './canvas';
import type { BlockHit, Layout } from './layout';
import {
  BACKGROUND,
  block,
  cargo,
  colorOf,
  key,
  KEY_INK,
  keyTint,
  label,
  mark,
  NEUTRAL,
  padlock,
  square,
  star,
  TEXT,
  TEXT_DIM,
  TRACK,
  TRACK_MARK,
  UNKNOWN,
  WARNING,
} from './shapes';

/** A short-lived flourish on a container, `age` going from 0 to 1 over its life. */
export interface Effect {
  kind: 'completed' | 'unlocked';
  container: number;
  age: number;
}

/** Everything one frame shows. */
export interface Scene {
  state: GameState;
  layout: Layout;
  /** Belt cell of each item before the last tick, by item id. */
  previousCells: Map<number, number>;
  /** What the last tick did: items sorted then are drawn on their way into their container. */
  lastEvents: GameEvent[];
  /** Progress from the last tick to the next one, in [0, 1). */
  alpha: number;
  hover: BlockHit | null;
  hoverLegal: boolean;
  effects: Effect[];
  /** Height of the bar above the board, under which the fill order is shown. */
  top: number;
  /** Clock for pulsing highlights, in milliseconds. */
  time: number;
}

type Ctx = CanvasRenderingContext2D;

type Sorted = Extract<GameEvent, { kind: 'sorted' }>;

/** Ease-out: fast at first, settling at the end. */
const ease = (x: number): number => 1 - (1 - x) * (1 - x);

export function draw(ctx: Ctx, viewport: Viewport, scene: Scene): void {
  ctx.globalAlpha = 1;
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, viewport.width, viewport.height);

  drawBelt(ctx, scene);
  const next = nextInOrder(scene.state);
  const arriving = scene.lastEvents.filter((event): event is Sorted => event.kind === 'sorted');
  scene.state.containers.forEach((container, index) => {
    const landing = arriving.filter((event) => event.container === index);
    drawContainer(ctx, scene, container, index, container === next, landing);
  });
  scene.state.belt.forEach((item, cell) => item && drawBeltItem(ctx, scene, item, cell));
  for (const event of arriving) drawArrival(ctx, scene, event);
  for (const effect of scene.effects) drawEffect(ctx, scene, effect);
  drawFillOrder(ctx, scene);
}

// ---------------------------------------------------------------------------------------------
// Belt
// ---------------------------------------------------------------------------------------------

/** The track and a dot per cell. */
function drawBelt(ctx: Ctx, { state, layout }: Scene): void {
  const { loop, blockSize } = layout;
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
}

/** An item on the belt, drawn between where it was before the last tick and where it is now. */
function drawBeltItem(ctx: Ctx, scene: Scene, item: BeltItem, cell: number): void {
  const { state, layout } = scene;
  const previous = scene.previousCells.get(item.id);
  let { x, y } = layout.beltPoint(previous === undefined || previous === cell ? cell : previous + scene.alpha);

  const origin = previous === undefined && state.containers.find((container) => container.cell === cell);
  if (origin) {
    // Just picked: slide in from the container it came from.
    const from = layout.containerBlock(origin, origin.capacity - 1);
    x = from.x + (x - from.x) * scene.alpha;
    y = from.y + (y - from.y) * scene.alpha;
  }
  const size = layout.blockSize * 0.9;
  cargo(ctx, x, y, size, item);

  const limit = travelLimit(state);
  if (limit > 0 && item.kind === 'block') {
    drawLapsLeft(ctx, x, y, size, Math.max(Math.ceil((limit - item.travelled) / state.belt.length), 0));
  }
}

/** Laps left before a block loses the game, in a corner badge; the last lap stands out. */
function drawLapsLeft(ctx: Ctx, x: number, y: number, size: number, laps: number): void {
  const last = laps <= 1;
  if (last) {
    square(ctx, x, y, size);
    ctx.strokeStyle = TEXT;
    ctx.lineWidth = Math.max(2, size * 0.09);
    ctx.stroke();
  }
  const bx = x + size * 0.32;
  const by = y - size * 0.32;
  ctx.beginPath();
  ctx.arc(bx, by, size * 0.21, 0, Math.PI * 2);
  ctx.fillStyle = last ? WARNING : BACKGROUND;
  ctx.fill();
  label(ctx, String(laps), bx, by + size * 0.01, size * 0.27, TEXT);
}

// ---------------------------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------------------------

function drawContainer(
  ctx: Ctx,
  scene: Scene,
  container: Container,
  index: number,
  isNext: boolean,
  landing: Sorted[],
): void {
  if (isNext) drawFillNow(ctx, scene, container);
  for (let place = 0; place < container.capacity; place++) {
    // A block still on its way in is drawn flying, not in its place.
    const inFlight = landing.some((event) => event.cargo.kind === 'block' && event.place === place);
    drawPlace(ctx, scene, container, index, place, inFlight);
  }
  if (completionBarred(scene.state, container)) drawNoEntry(ctx, scene, container);
  if (isLocked(container)) drawPadlock(ctx, scene, container);
  if (container.key !== null) drawHiddenKey(ctx, scene, container);
  drawLeaving(ctx, scene, container);
}

/** Fill order: the container to fill now sits on a pulsing band, under a star, until it is filled. */
function drawFillNow(ctx: Ctx, { layout, time }: Scene, container: Container): void {
  const { slotSize } = layout;
  const from = layout.containerBlock(container, 0);
  const to = layout.containerBlock(container, container.capacity - 1);
  const pulse = 0.5 + 0.5 * Math.sin(time / 260);
  ctx.globalAlpha = 0.3 + 0.35 * pulse;
  ctx.strokeStyle = colorOf(container.goal?.[0] ?? 0);
  ctx.lineCap = 'round';
  ctx.lineWidth = slotSize * (1.3 + 0.12 * pulse);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 1;

  // Past the outer end, and past the key badge if there is one.
  const at = layout.containerBlock(container, container.key !== null ? -1.8 : -0.85);
  star(ctx, at.x, at.y, slotSize * (0.4 + 0.05 * pulse));
}

/**
 * One place of a container: the block in it, or an empty outline. A place with a goal is
 * outlined in the color it expects, whatever sits there.
 */
function drawPlace(
  ctx: Ctx,
  scene: Scene,
  container: Container,
  index: number,
  place: number,
  inFlight: boolean,
): void {
  const { slotSize } = scene.layout;
  const p = scene.layout.containerBlock(container, place);
  const color = inFlight ? undefined : container.blocks[place];
  const expected = container.goal?.[place];
  const tint = expected === undefined ? NEUTRAL : colorOf(expected);
  const outline = Math.max(1.5, slotSize * 0.06);

  if (color === undefined) {
    square(ctx, p.x, p.y, slotSize * 0.92);
    if (expected !== undefined) {
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = tint;
      ctx.fill();
      if (reservedColor(container) === null) {
        // A sequence also shows the expected mark, since hue alone is not enough.
        ctx.globalAlpha = 0.55;
        mark(ctx, expected, p.x, p.y, slotSize * 0.92, tint);
        square(ctx, p.x, p.y, slotSize * 0.92);
      }
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = tint;
    ctx.lineWidth = outline;
    ctx.stroke();
    return;
  }

  const size = slotSize * (expected === undefined ? 0.92 : 0.82);
  if (container.hidden[place]) {
    square(ctx, p.x, p.y, size);
    ctx.fillStyle = UNKNOWN;
    ctx.fill();
    label(ctx, '?', p.x, p.y, slotSize * 0.5, TEXT_DIM);
  } else {
    block(ctx, p.x, p.y, size, color);
  }
  if (expected !== undefined) {
    square(ctx, p.x, p.y, slotSize * 0.96);
    ctx.strokeStyle = tint;
    ctx.lineWidth = outline;
    ctx.stroke();
  }

  const { hover } = scene;
  if (hover && hover.container === index && place >= hover.index) {
    // The blocks a tap would pick, in red if that pick is not allowed.
    square(ctx, p.x, p.y, slotSize * 0.92);
    ctx.strokeStyle = scene.hoverLegal ? TEXT : WARNING;
    ctx.lineWidth = Math.max(2, slotSize * 0.08);
    ctx.stroke();
  }
}

/**
 * Fill order: one place left, but this container may not be completed for now. A no-entry sign
 * in that place says why its last block keeps riding past. Never shown when it would give away
 * blocks the player cannot see.
 */
function drawNoEntry(ctx: Ctx, { layout }: Scene, container: Container): void {
  const oneLeft = container.blocks.length + 1 === container.capacity;
  const started = container.goal !== null || container.blocks.length > 0;
  if (!oneLeft || !started || !isOnTrack(container) || isLocked(container) || hasHiddenBlocks(container)) return;

  const p = layout.containerBlock(container, container.blocks.length);
  const r = layout.slotSize * 0.27;
  ctx.strokeStyle = WARNING;
  ctx.lineWidth = Math.max(2.5, layout.slotSize * 0.09);
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.moveTo(p.x - r * 0.7, p.y - r * 0.7);
  ctx.lineTo(p.x + r * 0.7, p.y + r * 0.7);
  ctx.stroke();
}

/** A padlock on the belt end of a locked container, in its key's metal. */
function drawPadlock(ctx: Ctx, { layout }: Scene, container: Container): void {
  const { slotSize } = layout;
  const p = layout.containerBlock(container, container.capacity - 1);
  const tint = keyTint(container.lock ?? 0);
  ctx.beginPath();
  ctx.arc(p.x, p.y, slotSize * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = BACKGROUND;
  ctx.fill();
  ctx.strokeStyle = tint;
  ctx.lineWidth = Math.max(1.5, slotSize * 0.06);
  ctx.stroke();
  padlock(ctx, p.x, p.y - slotSize * 0.04, slotSize * 1.1, tint);
}

/** The key waiting under the bottom block: a badge past the outer end of the container. */
function drawHiddenKey(ctx: Ctx, { layout }: Scene, container: Container): void {
  const p = layout.containerBlock(container, -0.85);
  ctx.beginPath();
  ctx.arc(p.x, p.y, layout.slotSize * 0.44, 0, Math.PI * 2);
  ctx.fillStyle = keyTint(container.key ?? 0);
  ctx.fill();
  key(ctx, p.x, p.y, layout.slotSize * 0.72, KEY_INK);
}

/** Items on their way out keep their place, shrunk, until the belt takes them. */
function drawLeaving(ctx: Ctx, { layout }: Scene, container: Container): void {
  const queued = container.leaving.length;
  container.leaving.forEach((item, k) => {
    const p = layout.containerBlock(container, container.blocks.length + queued - 1 - k);
    cargo(ctx, p.x, p.y, layout.slotSize * 0.6, item);
  });
}

// ---------------------------------------------------------------------------------------------
// Movement and flourishes
// ---------------------------------------------------------------------------------------------

/** An item sorted by the last tick, on its way from the belt to its place, or to the lock it opens. */
function drawArrival(ctx: Ctx, { state, layout, alpha }: Scene, event: Sorted): void {
  const container = state.containers[event.container];
  if (!container) return;
  const from = layout.beltPoint(event.fromCell);
  const isBlock = event.cargo.kind === 'block';
  const to = layout.containerBlock(container, isBlock ? event.place : container.capacity - 1);
  const progress = ease(alpha);
  const size = layout.blockSize * 0.9 + (layout.slotSize * 0.86 - layout.blockSize * 0.9) * progress;
  // A key vanishes into its lock.
  ctx.globalAlpha = isBlock ? 1 : 1 - progress;
  cargo(ctx, from.x + (to.x - from.x) * progress, from.y + (to.y - from.y) * progress, size, event.cargo);
  ctx.globalAlpha = 1;
}

/** A container just completed glows along its length; a lock just opened bursts into a ring. */
function drawEffect(ctx: Ctx, { state, layout }: Scene, effect: Effect): void {
  const container = state.containers[effect.container];
  if (!container) return;
  const { slotSize } = layout;
  const fade = 1 - effect.age;
  ctx.globalAlpha = fade;
  ctx.strokeStyle = TEXT;
  if (effect.kind === 'completed') {
    const from = layout.containerBlock(container, 0);
    const to = layout.containerBlock(container, container.capacity - 1);
    ctx.lineCap = 'round';
    ctx.lineWidth = slotSize * (1.1 + 0.5 * effect.age);
    ctx.globalAlpha = fade * 0.5;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.lineCap = 'butt';
  } else {
    const p = layout.containerBlock(container, container.capacity - 1);
    ctx.lineWidth = Math.max(2, slotSize * 0.08 * fade);
    ctx.beginPath();
    ctx.arc(p.x, p.y, slotSize * (0.5 + 0.9 * ease(effect.age)), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------------------------
// Fill order
// ---------------------------------------------------------------------------------------------

/** Under the top bar: the containers to fill, in order, by their color. Filled ones fade, the next is outlined. */
function drawFillOrder(ctx: Ctx, { state, top }: Scene): void {
  if (!state.rules.fillOrder) return;
  const chip = 20;
  const gap = 8;
  const y = top + 17;
  const next = nextInOrder(state);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = TEXT_DIM;
  ctx.fillText(t.fillOrder, 12, y);
  const start = 12 + ctx.measureText(t.fillOrder).width + 12 + chip / 2;
  state.order.forEach((index, i) => {
    const container = state.containers[index];
    const color = container?.goal?.[0];
    if (!container || color === undefined) return;
    const cx = start + i * (chip + gap);
    ctx.globalAlpha = isComplete(container) ? 0.3 : 1;
    block(ctx, cx, y, chip, color);
    ctx.globalAlpha = 1;
    if (container === next) {
      square(ctx, cx, y, chip + 5);
      ctx.strokeStyle = TEXT;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });
}
