import {
  ANNOUNCE_STEPS,
  completionBarred,
  hasHiddenBlocks,
  isComplete,
  isLocked,
  isOnTrack,
  nextInOrder,
  reservedColor,
  travelLimit,
  upcomingBridge,
  upcomingReverse,
  type Upcoming,
} from '../core/rules';
import type { BeltItem, Container, GameEvent, GameState } from '../core/types';
import { t } from '../i18n';
import { drawBackdrop, type Backdrop } from './backdrops';
import type { Viewport } from './canvas';
import type { Fx } from './fx';
import type { BlockHit, Layout, Point } from './layout';
import {
  alpha,
  BED,
  block,
  cargo,
  colorOf,
  FONT,
  glow,
  key,
  KEY_INK,
  keyTint,
  label,
  MACHINE,
  mark,
  mix,
  NEUTRAL,
  NIGHT,
  padlock,
  RAIL,
  SIGNAL,
  square,
  star,
  TEXT,
  TEXT_DIM,
  tintOf,
  unknown,
  WARNING,
} from './shapes';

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
  fx: Fx;
  /** Height of the bar above the board, under which the fill order is shown. */
  top: number;
  /** Clock for pulsing highlights, in milliseconds. */
  time: number;
  /** How far the belt has run, in cells, counting backwards while it is reversed: this moves its treads. */
  travel: number;
  /** 1 on each beat of the music, fading to 0 before the next. */
  beat: number;
  /** Loudness of the music by pitch, low first, each 0 to 255; null when there is none to show. */
  spectrum: Uint8Array | null;
  /** The color of the stage being played: the lights of the room and of the deck. */
  accent: string;
  /** The place the level is played in. */
  backdrop: Backdrop;
  /** Played in the dark: only the belt and what can be picked are lit. */
  dark: boolean;
  /** How tense the game is, 0 (calm) to 1 (about to lose), eased so that it never jumps. */
  tension: number;
  /** Seconds since the frame before. */
  elapsed: number;
  /** The player asked for reduced motion: the room is drawn, but does not move. */
  still: boolean;
  /** The reading heads of the music: the cell each one watches, and how brightly it was just struck, 0 to 1. */
  heads: { cell: number; lit: number }[];
}

type Ctx = CanvasRenderingContext2D;

type Sorted = Extract<GameEvent, { kind: 'sorted' }>;

/** Ease-out: fast at first, settling at the end. */
const ease = (x: number): number => 1 - (1 - x) * (1 - x);
const between = (from: Point, to: Point, amount: number): Point => ({
  x: from.x + (to.x - from.x) * amount,
  y: from.y + (to.y - from.y) * amount,
});

export function draw(ctx: Ctx, viewport: Viewport, scene: Scene): void {
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  drawRoom(ctx, viewport, scene);

  ctx.save();
  ctx.translate(scene.fx.shake.x, scene.fx.shake.y);
  drawDeck(ctx, scene);
  drawBelt(ctx, scene);
  drawWheels(ctx, scene);
  const next = nextInOrder(scene.state);
  const arriving = scene.lastEvents.filter((event): event is Sorted => event.kind === 'sorted');
  scene.state.containers.forEach((container, index) => {
    const landing = arriving.filter((event) => event.container === index);
    drawContainer(ctx, scene, container, index, container === next, landing);
  });
  scene.state.belt.forEach((item, cell) => item && drawBeltItem(ctx, scene, item, cell));
  for (const event of arriving) drawArrival(ctx, scene, event);
  drawSparks(ctx, scene.fx);
  ctx.restore();

  if (scene.dark) drawDarkness(ctx, viewport, scene, next);
  const { wash } = scene.fx;
  if (wash) {
    ctx.fillStyle = alpha(wash.color, Math.min(wash.strength, 1));
    ctx.fillRect(0, 0, viewport.width, viewport.height);
  }
  drawFillOrder(ctx, scene);
}

// ---------------------------------------------------------------------------------------------
// The room
// ---------------------------------------------------------------------------------------------

/** The place the level is played in, behind everything: it breathes with the beat and stirs with the tension. */
function drawRoom(ctx: Ctx, viewport: Viewport, scene: Scene): void {
  const { loop } = scene.layout;
  drawBackdrop(ctx, scene.backdrop, {
    width: viewport.width,
    height: viewport.height,
    time: scene.time,
    elapsed: scene.elapsed,
    beat: scene.beat,
    tension: scene.tension,
    accent: scene.accent,
    center: { x: loop.x + loop.w / 2, y: loop.y + loop.h / 2 },
    still: scene.still,
  });
}

// ---------------------------------------------------------------------------------------------
// The deck inside the loop: the music's meter, and what the machine is about to do
// ---------------------------------------------------------------------------------------------

function drawDeck(ctx: Ctx, scene: Scene): void {
  const { interior } = scene.layout;
  ctx.beginPath();
  ctx.roundRect(interior.x, interior.y, interior.w, interior.h, interior.r);
  ctx.fillStyle = 'rgba(13, 14, 44, 0.74)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawMeter(ctx, scene);
}

/**
 * How far an announced move of the machine has come, 0 when just announced to 1 when it
 * happens, moving smoothly between steps; null while it is not announced.
 */
function countdown(upcoming: Upcoming | null, progress: number): number | null {
  if (!upcoming?.announced) return null;
  return Math.min(Math.max(1 - (upcoming.steps - progress) / ANNOUNCE_STEPS, 0), 1);
}

/**
 * A ring filling up round a display as the machine's move comes closer, flashing over its last
 * few steps. Drawn in the machine's color: it is a warning, not something to press.
 */
function drawCountdown(ctx: Ctx, at: Point, radius: number, upcoming: Upcoming | null, { alpha: progress, time }: Scene): void {
  const filled = countdown(upcoming, progress);
  if (filled === null || !upcoming) return;
  const width = Math.max(2, radius * 0.2);
  const last = upcoming.steps <= 3;
  const flash = last ? 0.5 + 0.5 * Math.sin(time / 70) : 0;
  glow(ctx, at.x, at.y, radius * 2.2, MACHINE, 0.12 + 0.25 * filled + 0.3 * flash);
  ctx.lineWidth = width;
  ctx.strokeStyle = alpha(MACHINE, 0.22);
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = last ? mix(MACHINE, '#ffffff', 0.5 * flash) : MACHINE;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * filled);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/**
 * The wheel showing which way the belt runs, in levels where it reverses by itself: in the
 * middle of the deck, or, with a bridge taking the middle, one on each side of it, as large as
 * the room left there, the belt's inner rail included. Its ring counts down to the next reversal.
 */
function drawWheels(ctx: Ctx, scene: Scene): void {
  const { layout, state, fx } = scene;
  if (state.rules.reverseEvery <= 0) return;
  const { interior, blockSize, bridge } = layout;
  const wide = interior.w >= interior.h;
  const long = wide ? interior.w : interior.h;
  const short = wide ? interior.h : interior.w;
  const middle: Point = { x: interior.x + interior.w / 2, y: interior.y + interior.h / 2 };
  const along = (point: Point): number => (wide ? point.x : point.y);
  const at = (distance: number): Point => (wide ? { x: distance, y: middle.y } : { x: middle.x, y: distance });

  let radius = Math.min(short * 0.27, blockSize * 0.62);
  let places = [middle];
  if (bridge) {
    const reach = long / 2 + blockSize * 0.29;
    const rooms = [
      [along(middle) - reach, along(bridge.center) - bridge.half],
      [along(bridge.center) + bridge.half, along(middle) + reach],
    ];
    radius = Math.max(Math.min(radius, ...rooms.map(([from = 0, to = 0]) => (to - from) * 0.36)), blockSize * 0.16);
    places = rooms.map(([from = 0, to = 0]) => at((from + to) / 2));
  }
  const upcoming = upcomingReverse(state);
  const near = countdown(upcoming, scene.alpha) ?? 0;
  for (const place of places) {
    ctx.beginPath();
    ctx.arc(place.x, place.y, radius * 1.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8, 9, 30, 0.82)';
    ctx.fill();
    drawCountdown(ctx, place, radius * 1.4, upcoming, scene);
    drawWheel(ctx, place, radius, fx.wheel, state.direction, mix(TEXT_DIM, MACHINE, near));
  }
}

/** Bars along the deck, moving with the music; with the sound off they still follow the beat. */
function drawMeter(ctx: Ctx, { layout, spectrum, beat, time, accent }: Scene): void {
  const { interior, blockSize } = layout;
  const wide = interior.w >= interior.h;
  const long = wide ? interior.w : interior.h;
  const short = wide ? interior.h : interior.w;
  const pitch = Math.max(blockSize * 0.3, 7);
  const count = Math.floor((long - interior.r) / pitch);
  if (count < 3) return;
  const cx = interior.x + interior.w / 2;
  const cy = interior.y + interior.h / 2;
  const thick = pitch * 0.55;

  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * pitch;
    const far = Math.abs(offset) / (long / 2);
    let level: number;
    if (spectrum) {
      // Low notes in the middle, high ones toward the ends.
      const heard = (spectrum[Math.min(spectrum.length - 1, Math.floor(far * spectrum.length * 0.55))] ?? 0) / 255;
      level = heard * heard;
    } else {
      level = beat * (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(i * 1.7 + time / 280))) * (1 - far * 0.6);
    }
    level = Math.max(level, 0.04 + 0.03 * Math.sin(i * 0.9 + time / 900));
    const half = Math.max(1.5, level * short * 0.38);
    ctx.fillStyle = alpha(accent, 0.16 + 0.5 * Math.min(level, 1));
    ctx.beginPath();
    if (wide) ctx.roundRect(cx + offset - thick / 2, cy - half, thick, half * 2, thick / 2);
    else ctx.roundRect(cx - half, cy + offset - thick / 2, half * 2, thick, thick / 2);
    ctx.fill();
  }
}

/** Two arrows chasing each other, the way the belt runs. */
function drawWheel(ctx: Ctx, at: Point, radius: number, turn: number, direction: number, tint: string): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(turn);
  ctx.strokeStyle = tint;
  ctx.fillStyle = tint;
  ctx.lineWidth = radius * 0.24;
  ctx.lineCap = 'round';
  for (const start of [0, Math.PI]) {
    const from = start + 0.5;
    const to = start + Math.PI - 0.55;
    ctx.beginPath();
    ctx.arc(0, 0, radius, from, to);
    ctx.stroke();
    const lead = direction > 0 ? to : from;
    const heading = lead + (direction * Math.PI) / 2;
    const tip: Point = { x: Math.cos(lead) * radius, y: Math.sin(lead) * radius };
    const reach = radius * 0.5;
    ctx.beginPath();
    ctx.moveTo(tip.x + Math.cos(heading) * reach, tip.y + Math.sin(heading) * reach);
    ctx.lineTo(tip.x + Math.cos(heading + 2.2) * reach, tip.y + Math.sin(heading + 2.2) * reach);
    ctx.lineTo(tip.x + Math.cos(heading - 2.2) * reach, tip.y + Math.sin(heading - 2.2) * reach);
    ctx.closePath();
    ctx.fill();
  }
  ctx.lineCap = 'butt';
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Belt
// ---------------------------------------------------------------------------------------------

/** The belt: its rails, its bed, the treads running along it, and the bridge across. */
function drawBelt(ctx: Ctx, scene: Scene): void {
  const { layout } = scene;
  const { loop, blockSize, bridge } = layout;
  const width = blockSize * 1.3;
  const track = (color: string, wide: number): void => {
    ctx.beginPath();
    ctx.roundRect(loop.x, loop.y, loop.w, loop.h, loop.r);
    ctx.strokeStyle = color;
    ctx.lineWidth = wide;
    ctx.stroke();
  };

  if (bridge) {
    // Where the bridge comes down shows faintly while it is up.
    drawLanes(ctx, scene, alpha(RAIL, 0.3), blockSize * 1.12, 1);
    drawLanes(ctx, scene, RAIL, blockSize * 1.12);
  }
  track('rgba(3, 4, 20, 0.5)', width + 8);
  track(RAIL, width);
  track(BED, width - 5);
  // Laid over the belt, the bed of each lane opens the rail where the lane meets it.
  if (bridge) drawLanes(ctx, scene, BED, blockSize * 1.12 - 5);
  drawTreads(ctx, scene);
  if (bridge) drawBridgeMarks(ctx, scene);
  drawHeads(ctx, scene);
}

/** The reading heads: a needle on the inner rail, lighting up when a block plays its note under it. */
function drawHeads(ctx: Ctx, { layout, heads, accent }: Scene): void {
  const { blockSize } = layout;
  for (const { cell, lit } of heads) {
    const p = layout.beltPoint(cell);
    const reach = blockSize * 0.65;
    const base: Point = { x: p.x - p.nx * (reach + blockSize * 0.16), y: p.y - p.ny * (reach + blockSize * 0.16) };
    const tip: Point = { x: p.x - p.nx * (reach - blockSize * 0.1), y: p.y - p.ny * (reach - blockSize * 0.1) };
    const wide = blockSize * 0.13;
    if (lit > 0.02) {
      glow(ctx, p.x, p.y, blockSize * (1.2 + 0.6 * lit), accent, 0.5 * lit);
      ctx.strokeStyle = alpha(TEXT, 0.5 * lit);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - p.nx * reach, p.y - p.ny * reach);
      ctx.lineTo(p.x + p.nx * reach, p.y + p.ny * reach);
      ctx.stroke();
    }
    ctx.fillStyle = lit > 0.3 ? TEXT : accent;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(base.x - p.ny * wide, base.y + p.nx * wide);
    ctx.lineTo(base.x + p.ny * wide, base.y - p.nx * wide);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * The lanes of the bridge, each drawn from both ends toward its middle: a stub past the belt
 * while the bridge is up, all of it once it is down. `out` forces how much is out, 0 to 1.
 */
function drawLanes(ctx: Ctx, { layout, fx }: Scene, color: string, width: number, out?: number): void {
  if (!layout.bridge) return;
  const closed = out ?? fx.bridge;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  for (const { ends } of layout.bridge.lanes) {
    const [from, to] = ends;
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    // The belt itself covers the first part of the lane, up to its inner edge.
    const edge = Math.min((layout.blockSize * 0.65) / length, 0.5);
    const reach = edge + (0.5 - edge) * (0.22 + 0.78 * closed);
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(from.x + (to.x - from.x) * reach, from.y + (to.y - from.y) * reach);
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x + (from.x - to.x) * reach, to.y + (from.y - to.y) * reach);
  }
  ctx.stroke();
}

/** A small arrowhead on the belt, pointing the way it runs. */
function chevron(ctx: Ctx, at: Point, tx: number, ty: number, size: number): void {
  ctx.moveTo(at.x - tx * size - ty * size, at.y - ty * size + tx * size);
  ctx.lineTo(at.x + tx * size * 0.6, at.y + ty * size * 0.6);
  ctx.lineTo(at.x - tx * size + ty * size, at.y - ty * size - tx * size);
}

function drawTreads(ctx: Ctx, { layout, state, fx, travel }: Scene): void {
  const { blockSize } = layout;
  const size = state.belt.length;
  const phase = ((travel % 1) + 1) % 1;
  const closed = fx.bridge;
  const cut = (at: number): boolean =>
    state.bridge !== null && state.bridge.some((cell) => ((at - cell + size) % size) < 1);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.5, blockSize * 0.07);
  for (const onCut of [false, true]) {
    ctx.strokeStyle = `rgba(190, 196, 255, ${onCut ? 0.16 * (1 - closed) : 0.16})`;
    ctx.beginPath();
    for (let i = 0; i < size; i++) {
      const at = (i + phase) % size;
      if (cut(at) !== onCut) continue;
      const p = layout.beltPoint(at);
      chevron(ctx, p, -p.ny * state.direction, p.nx * state.direction, blockSize * 0.17);
    }
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
}

/** On the bridge: its display in the middle, treads on its lanes once down, and a bar across the belt it cuts. */
function drawBridgeMarks(ctx: Ctx, scene: Scene): void {
  const { layout, state, fx, travel } = scene;
  const { bridge, blockSize } = layout;
  if (!bridge) return;
  const closed = fx.bridge;

  // Its display, in the middle: two loops while it is down, one while it is up, and the
  // countdown to its next move around them.
  const { center } = bridge;
  const disc = blockSize * 0.3;
  ctx.beginPath();
  ctx.arc(center.x, center.y, disc, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 9, 30, 0.9)';
  ctx.fill();
  const upcoming = upcomingBridge(state);
  drawCountdown(ctx, center, disc, upcoming, scene);
  const icon = blockSize * 0.24;
  ctx.strokeStyle = mix(TEXT_DIM, MACHINE, countdown(upcoming, scene.alpha) ?? 0);
  ctx.lineWidth = Math.max(1.5, icon * 0.2);
  const [first, second] = bridge.junctions;
  const length = Math.hypot(second.x - first.x, second.y - first.y) || 1;
  const ux = (-(second.y - first.y) / length) * icon;
  const uy = ((second.x - first.x) / length) * icon;
  ctx.beginPath();
  if (closed > 0.5) {
    ctx.arc(center.x - ux * 0.4, center.y - uy * 0.4, icon * 0.26, 0, Math.PI * 2);
    ctx.moveTo(center.x + ux * 0.4 + icon * 0.26, center.y + uy * 0.4);
    ctx.arc(center.x + ux * 0.4, center.y + uy * 0.4, icon * 0.26, 0, Math.PI * 2);
  } else {
    ctx.arc(center.x, center.y, icon * 0.46, 0, Math.PI * 2);
  }
  ctx.stroke();

  if (closed > 0.05) {
    // Treads on the lanes, the way each one runs.
    const phase = ((travel % 1) + 1) % 1;
    ctx.strokeStyle = `rgba(190, 196, 255, ${0.2 * closed})`;
    ctx.lineWidth = Math.max(1.5, blockSize * 0.07);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const { ends } of bridge.lanes) {
      const [from, to] = state.direction > 0 ? ends : [ends[1], ends[0]];
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const marks = Math.max(1, Math.round(length / (blockSize * 1.1)));
      for (let i = 0; i < marks; i++) {
        const at = between(from, to, (i + (state.direction > 0 ? phase : 1 - phase)) / marks);
        chevron(ctx, at, (to.x - from.x) / length, (to.y - from.y) / length, blockSize * 0.17);
      }
    }
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';

    // A bar across the belt where the bridge cuts it.
    ctx.strokeStyle = alpha(MACHINE, closed);
    ctx.lineWidth = Math.max(3, blockSize * 0.1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const junction of bridge.junctions) {
      ctx.moveTo(junction.x - junction.nx * blockSize * 0.45, junction.y - junction.ny * blockSize * 0.45);
      ctx.lineTo(junction.x + junction.nx * blockSize * 0.45, junction.y + junction.ny * blockSize * 0.45);
    }
    ctx.stroke();
    ctx.lineCap = 'butt';
    for (const junction of bridge.junctions) glow(ctx, junction.x, junction.y, blockSize * 1.1, MACHINE, 0.35 * closed);
  }
}

/** Where an item on the belt is drawn: between where it was before the last tick and where it is now. */
function beltItemPoint({ state, layout, previousCells, alpha: progress }: Scene, item: BeltItem, cell: number): Point {
  const previous = previousCells.get(item.id);
  if (previous === undefined) {
    const to = layout.beltPoint(cell);
    const origin = state.containers.find((container) => container.cell === cell);
    // Just picked: it hops in from the container it came from.
    return origin ? between(layout.containerBlock(origin, origin.capacity - 1), to, ease(progress)) : to;
  }
  if (previous === cell) return layout.beltPoint(cell);
  const size = state.belt.length;
  const step = (cell - previous + size) % size;
  if (step === 1) return layout.beltPoint(previous + progress);
  if (step === size - 1) return layout.beltPoint(previous - progress);
  // Neither neighbor: it went over the bridge, straight across.
  return between(layout.beltPoint(previous), layout.beltPoint(cell), progress);
}

function drawBeltItem(ctx: Ctx, scene: Scene, item: BeltItem, cell: number): void {
  const { state, layout, beat, time } = scene;
  let { x, y } = beltItemPoint(scene, item, cell);
  const size = layout.blockSize * 0.9 * (1 + 0.045 * beat);

  const limit = travelLimit(state);
  const laps = limit > 0 && item.kind === 'block' ? Math.max(Math.ceil((limit - item.travelled) / state.belt.length), 0) : null;
  if (laps !== null && laps <= 1) {
    // Its last lap: it glows red and trembles.
    const alarm = 0.5 + 0.5 * Math.sin(time / 90);
    glow(ctx, x, y, size * (1.3 + 0.2 * alarm), WARNING, 0.5 + 0.3 * alarm);
    x += Math.sin(time / 31 + item.id) * size * 0.025;
    y += Math.cos(time / 37 + item.id) * size * 0.025;
  } else {
    glow(ctx, x, y, size * 1.15, tintOf(item), 0.16 + 0.1 * beat);
  }
  cargo(ctx, x, y, size, item);
  if (laps !== null) drawLapsLeft(ctx, x, y, size, laps);
}

/** Laps left before a block loses the game, in a corner badge; the last lap stands out. */
function drawLapsLeft(ctx: Ctx, x: number, y: number, size: number, laps: number): void {
  const last = laps <= 1;
  const bx = x + size * 0.34;
  const by = y - size * 0.36;
  ctx.beginPath();
  ctx.arc(bx, by, size * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = last ? WARNING : NIGHT;
  ctx.fill();
  ctx.strokeStyle = last ? TEXT : 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = Math.max(1, size * 0.035);
  ctx.stroke();
  label(ctx, String(laps), bx, by + size * 0.015, size * 0.28, TEXT);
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
  drawTube(ctx, scene, container, index);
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

/**
 * The body of a container, from the belt outwards: plain when free, rimmed in its color when
 * reserved, in its lock's metal when locked, and lit from within once complete.
 */
function drawTube(ctx: Ctx, { layout, fx, time }: Scene, container: Container, index: number): void {
  const { slotSize } = layout;
  const from = layout.containerBlock(container, container.capacity - 1);
  const to = layout.containerBlock(container, 0);
  const complete = isComplete(container);
  const reserved = reservedColor(container);
  const top = container.blocks.at(-1);
  const tint = isLocked(container)
    ? keyTint(container.lock ?? 0)
    : reserved !== null
      ? colorOf(reserved)
      : complete && top !== undefined
        ? colorOf(top)
        : null;
  const shine = fx.shine(index);

  if (complete && tint) {
    const breath = 0.5 + 0.5 * Math.sin(time / 700 + index);
    for (let place = 0; place < container.capacity; place++) {
      const p = layout.containerBlock(container, place);
      glow(ctx, p.x, p.y, slotSize * (1.5 + 0.9 * shine), tint, 0.2 + 0.08 * breath + 0.6 * shine);
    }
  }

  const line = (color: string, width: number): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  const rim = tint ? alpha(tint, complete ? 1 : isLocked(container) ? 0.55 : 0.8) : 'rgba(255, 255, 255, 0.15)';
  line(rim, slotSize * 1.16 + (complete ? 2 : 0) + 3);
  line(tint ? mix(NIGHT, tint, complete ? 0.34 : 0.14) : '#141540', slotSize * 1.16);
  if (shine > 0.02) line(`rgba(255, 255, 255, ${0.5 * shine})`, slotSize * 1.16);
  ctx.lineCap = 'butt';
}

/** Fill order: the container to fill now sits on a pulsing band, under a star, until it is filled. */
function drawFillNow(ctx: Ctx, { layout, time }: Scene, container: Container): void {
  const { slotSize } = layout;
  const from = layout.containerBlock(container, 0);
  const to = layout.containerBlock(container, container.capacity - 1);
  const pulse = 0.5 + 0.5 * Math.sin(time / 260);
  ctx.globalAlpha = 0.25 + 0.3 * pulse;
  ctx.strokeStyle = colorOf(container.goal?.[0] ?? 0);
  ctx.lineCap = 'round';
  ctx.lineWidth = slotSize * (1.4 + 0.14 * pulse);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 1;

  // Past the outer end, and past the key badge if there is one.
  const at = layout.containerBlock(container, container.key !== null ? -1.8 : -0.85);
  glow(ctx, at.x, at.y, slotSize * 1.1, SIGNAL, 0.35 + 0.25 * pulse);
  star(ctx, at.x, at.y, slotSize * (0.4 + 0.05 * pulse));
}

/**
 * One place of a container: the block in it, or an empty socket. A place with a goal is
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
    square(ctx, p.x, p.y, slotSize * 0.9);
    ctx.fillStyle = 'rgba(4, 5, 22, 0.42)';
    ctx.fill();
    if (expected !== undefined) {
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = tint;
      ctx.fill();
      if (reservedColor(container) === null) {
        // A sequence also shows the expected mark, since hue alone is not enough.
        ctx.globalAlpha = 0.6;
        mark(ctx, expected, p.x, p.y, slotSize * 0.9, tint);
        square(ctx, p.x, p.y, slotSize * 0.9);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = tint;
      ctx.lineWidth = outline;
      ctx.stroke();
    }
    return;
  }

  const size = slotSize * (expected === undefined ? 0.92 : 0.8);
  if (container.hidden[place]) unknown(ctx, p.x, p.y, size);
  else block(ctx, p.x, p.y, size, color);
  if (expected !== undefined) {
    square(ctx, p.x, p.y, slotSize * 0.96);
    ctx.strokeStyle = tint;
    ctx.lineWidth = outline;
    ctx.stroke();
  }

  const { hover } = scene;
  if (hover && hover.container === index && place >= hover.index) {
    // The blocks a tap would pick, in red if that pick is not allowed.
    const ring = scene.hoverLegal ? TEXT : WARNING;
    glow(ctx, p.x, p.y, slotSize * 1.2, ring, 0.3);
    square(ctx, p.x, p.y, slotSize * 0.96);
    ctx.strokeStyle = ring;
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
function drawPadlock(ctx: Ctx, { layout, time }: Scene, container: Container): void {
  const { slotSize } = layout;
  const p = layout.containerBlock(container, container.capacity - 1);
  const tint = keyTint(container.lock ?? 0);
  glow(ctx, p.x, p.y, slotSize * 1.3, tint, 0.22 + 0.1 * Math.sin(time / 600));
  ctx.beginPath();
  ctx.arc(p.x, p.y, slotSize * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = NIGHT;
  ctx.fill();
  ctx.strokeStyle = tint;
  ctx.lineWidth = Math.max(1.5, slotSize * 0.06);
  ctx.stroke();
  padlock(ctx, p.x, p.y - slotSize * 0.04, slotSize * 1.1, tint);
}

/** The key waiting under the bottom block: a badge past the outer end of the container. */
function drawHiddenKey(ctx: Ctx, { layout }: Scene, container: Container): void {
  const p = layout.containerBlock(container, -0.85);
  const tint = keyTint(container.key ?? 0);
  glow(ctx, p.x, p.y, layout.slotSize * 1.1, tint, 0.3);
  ctx.beginPath();
  ctx.arc(p.x, p.y, layout.slotSize * 0.44, 0, Math.PI * 2);
  ctx.fillStyle = tint;
  ctx.fill();
  key(ctx, p.x, p.y, layout.slotSize * 0.72, KEY_INK);
}

/** Items on their way out keep their place, shrunk, until the belt takes them. */
function drawLeaving(ctx: Ctx, { layout }: Scene, container: Container): void {
  const queued = container.leaving.length;
  container.leaving.forEach((item, k) => {
    const p = layout.containerBlock(container, container.blocks.length + queued - 1 - k);
    cargo(ctx, p.x, p.y, layout.slotSize * 0.62, item);
  });
}

// ---------------------------------------------------------------------------------------------
// Movement and flourishes
// ---------------------------------------------------------------------------------------------

/** An item sorted by the last tick, on its way from the belt to its place, or to the lock it opens. */
function drawArrival(ctx: Ctx, { state, layout, alpha: progress }: Scene, event: Sorted): void {
  const container = state.containers[event.container];
  if (!container) return;
  const from = layout.beltPoint(event.fromCell);
  const isBlock = event.cargo.kind === 'block';
  const to = layout.containerBlock(container, isBlock ? event.place : container.capacity - 1);
  const eased = ease(progress);
  const at = between(from, to, eased);
  // It swells a little in flight, and ends at the size of its place.
  const size =
    (layout.blockSize * 0.9 + (layout.slotSize * 0.86 - layout.blockSize * 0.9) * eased) *
    (1 + 0.22 * Math.sin(Math.PI * progress));
  glow(ctx, at.x, at.y, size * 1.4, tintOf(event.cargo), 0.45);
  // A key vanishes into its lock.
  ctx.globalAlpha = isBlock ? 1 : 1 - eased;
  cargo(ctx, at.x, at.y, size, event.cargo);
  ctx.globalAlpha = 1;
}

function drawSparks(ctx: Ctx, fx: Fx): void {
  ctx.globalCompositeOperation = 'lighter';
  for (const ring of fx.rings) {
    const life = ring.age / ring.life;
    ctx.globalAlpha = (1 - life) * (1 - life);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = Math.max(0.5, ring.width * (1 - life * 0.6));
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.from + (ring.to - ring.from) * ease(life), 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const p of fx.particles) {
    if (p.kind !== 'spark') continue;
    const life = p.age / p.life;
    ctx.globalAlpha = 1 - life;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1 - life * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  for (const p of fx.particles) {
    if (p.kind !== 'confetti') continue;
    ctx.globalAlpha = Math.min(1, (1 - p.age / p.life) * 3);
    ctx.fillStyle = p.color;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    // Seen edge-on now and then as it tumbles.
    ctx.fillRect(-p.size / 2, (-p.size / 4) * Math.cos(p.angle * 1.7), p.size, (p.size / 2) * Math.cos(p.angle * 1.7));
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------------------------
// In the dark
// ---------------------------------------------------------------------------------------------

/** How dark the dark is, away from any light: what is unlit still shows, dimly. */
const DARKNESS = 0.66;
/** The dark is drawn at this share of the screen's resolution: it is all soft edges anyway. */
const DARK_RESOLUTION = 0.5;

let darkLayer: HTMLCanvasElement | null = null;
let lightSprite: HTMLCanvasElement | null = null;

/** A pool of light, as a soft disc: clear in the middle, fading out at the edge. */
function lightPool(): HTMLCanvasElement {
  if (lightSprite) return lightSprite;
  lightSprite = document.createElement('canvas');
  lightSprite.width = 128;
  lightSprite.height = 128;
  const paint = lightSprite.getContext('2d');
  if (paint) {
    const fade = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgba(0, 0, 0, 1)');
    fade.addColorStop(0.5, 'rgba(0, 0, 0, 0.85)');
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    paint.fillStyle = fade;
    paint.fillRect(0, 0, 128, 128);
  }
  return lightSprite;
}

/**
 * A world played in the dark: night falls over the board, and light only stays around what
 * matters now: the blocks riding the belt, the top block of every container (what can be
 * picked), the container to fill next, what the machine is announcing, and the pointer. The rest
 * still shows dimly, so nothing a player needs is ever hidden, only quieter.
 */
function drawDarkness(ctx: Ctx, viewport: Viewport, scene: Scene, next: Container | null): void {
  const { state, layout, hover, fx } = scene;
  const width = Math.max(1, Math.round(viewport.width * DARK_RESOLUTION));
  const height = Math.max(1, Math.round(viewport.height * DARK_RESOLUTION));
  darkLayer ??= document.createElement('canvas');
  if (darkLayer.width !== width || darkLayer.height !== height) {
    darkLayer.width = width;
    darkLayer.height = height;
  }
  const dark = darkLayer.getContext('2d');
  if (!dark) return;
  dark.setTransform(DARK_RESOLUTION, 0, 0, DARK_RESOLUTION, 0, 0);
  dark.globalCompositeOperation = 'source-over';
  dark.globalAlpha = 1;
  dark.clearRect(0, 0, viewport.width, viewport.height);
  dark.fillStyle = `rgba(1, 2, 10, ${DARKNESS + 0.12 * scene.tension})`;
  dark.fillRect(0, 0, viewport.width, viewport.height);

  const pool = lightPool();
  dark.globalCompositeOperation = 'destination-out';
  const light = (at: Point, radius: number, strength = 1): void => {
    dark.globalAlpha = Math.min(1, strength);
    dark.drawImage(pool, at.x - radius, at.y - radius, radius * 2, radius * 2);
  };
  const { blockSize, slotSize } = layout;

  // The belt itself glows faintly all round, so its course is never lost.
  for (let cell = 0; cell < state.belt.length; cell++) light(layout.beltPoint(cell), blockSize * 1.1, 0.35);
  // What rides it, brightly.
  state.belt.forEach((item, cell) => item && light(beltItemPoint(scene, item, cell), blockSize * 1.7));
  state.containers.forEach((container, index) => {
    const lit = container === next || fx.shine(index) > 0.05;
    // The whole container dimly, the next to fill and a freshly completed one fully.
    for (let place = 0; place < container.capacity; place++) {
      light(layout.containerBlock(container, place), slotSize * 1.2, lit ? 0.9 : 0.3);
    }
    // Its top block: what a tap would pick.
    if (container.blocks.length > 0) light(layout.containerBlock(container, container.blocks.length - 1), slotSize * 1.9);
    if (hover && hover.container === index) {
      for (let place = hover.index; place < container.blocks.length; place++) {
        light(layout.containerBlock(container, place), slotSize * 1.6);
      }
    }
  });
  for (const event of scene.lastEvents) {
    if (event.kind !== 'sorted') continue;
    const container = state.containers[event.container];
    if (!container) continue;
    light(layout.containerBlock(container, event.cargo.kind === 'block' ? event.place : container.capacity - 1), slotSize * 2);
  }
  // The machine's displays: dimly at rest, fully as soon as it announces something.
  const { interior, bridge } = layout;
  if (state.rules.reverseEvery > 0) {
    const middle: Point = { x: interior.x + interior.w / 2, y: interior.y + interior.h / 2 };
    light(middle, Math.min(interior.w, interior.h) * 0.6, upcomingReverse(state)?.announced ? 1 : 0.5);
  }
  if (bridge) light(bridge.center, blockSize * 1.6, upcomingBridge(state)?.announced || fx.bridge > 0.05 ? 1 : 0.5);

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(darkLayer, 0, 0, viewport.width, viewport.height);
  ctx.restore();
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
  ctx.font = `600 14px ${FONT}`;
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
      square(ctx, cx, y, chip + 6);
      ctx.strokeStyle = SIGNAL;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });
}
