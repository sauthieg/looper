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
import type { Fx } from './fx';
import type { BlockHit, Control, Layout, Point } from './layout';
import {
  alpha,
  BED,
  block,
  cargo,
  colorOf,
  DUSK,
  FONT,
  glow,
  key,
  KEY_INK,
  keyTint,
  label,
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
  /** The machine control under the pointer, if the level has it, and the one just refused. */
  control: Control | null;
  refusedControl: Control | null;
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
  drawLever(ctx, scene);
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

let room: { size: string; canvas: HTMLCanvasElement } | null = null;

/** The night behind everything: painted once per window size, then only stamped. */
function roomFor(viewport: Viewport): HTMLCanvasElement {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const size = `${viewport.width}x${viewport.height}@${ratio}`;
  if (room?.size === size) return room.canvas;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width * ratio));
  canvas.height = Math.max(1, Math.round(viewport.height * ratio));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(ratio, ratio);
    const { width, height } = viewport;
    const sky = ctx.createLinearGradient(0, 0, width * 0.3, height);
    sky.addColorStop(0, NIGHT);
    sky.addColorStop(1, DUSK);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // A few far lights, always the same ones.
    let seed = 7;
    const chance = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < Math.round((width * height) / 9000); i++) {
      ctx.fillStyle = `rgba(200, 205, 255, ${0.05 + chance() * 0.22})`;
      ctx.beginPath();
      ctx.arc(chance() * width, chance() * height, 0.5 + chance() * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    const reach = Math.hypot(width, height) / 2;
    const edges = ctx.createRadialGradient(width / 2, height / 2, reach * 0.45, width / 2, height / 2, reach);
    edges.addColorStop(0, 'rgba(4, 4, 16, 0)');
    edges.addColorStop(1, 'rgba(4, 4, 16, 0.6)');
    ctx.fillStyle = edges;
    ctx.fillRect(0, 0, width, height);
  }
  room = { size, canvas };
  return canvas;
}

function drawRoom(ctx: Ctx, viewport: Viewport, { layout, time, beat, accent }: Scene): void {
  const { width, height } = viewport;
  ctx.drawImage(roomFor(viewport), 0, 0, width, height);

  // Two slow lights drift behind the machine and breathe with the music.
  const cx = layout.loop.x + layout.loop.w / 2;
  const cy = layout.loop.y + layout.loop.h / 2;
  const reach = Math.max(width, height);
  glow(ctx, cx + Math.cos(time / 7300) * width * 0.22, cy + Math.sin(time / 9100) * height * 0.2, reach * 0.6, accent, 0.11 + 0.05 * beat);
  glow(ctx, cx - Math.cos(time / 8700) * width * 0.3, cy - Math.sin(time / 6100) * height * 0.26, reach * 0.45, '#3d5bff', 0.08);
}

// ---------------------------------------------------------------------------------------------
// The deck inside the loop: the music's meter and the lever
// ---------------------------------------------------------------------------------------------

function drawDeck(ctx: Ctx, scene: Scene): void {
  const { layout, state } = scene;
  const { interior } = layout;
  const lever = state.rules.reversible;
  const lit = lever && scene.control === 'lever';
  const refused = scene.refusedControl === 'lever';

  ctx.beginPath();
  ctx.roundRect(interior.x, interior.y, interior.w, interior.h, interior.r);
  ctx.fillStyle = 'rgba(13, 14, 44, 0.74)';
  ctx.fill();
  ctx.strokeStyle = refused ? WARNING : lit ? SIGNAL : lever ? alpha(SIGNAL, 0.32) : 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = lit || refused ? 2 : 1.5;
  ctx.stroke();

  drawMeter(ctx, scene);
}

/**
 * The lever: a wheel in the middle of the deck. With a bridge, which takes the middle, a wheel
 * on each side of it instead, as large as the room left there, the belt's inner rail included.
 */
function drawLever(ctx: Ctx, scene: Scene): void {
  const { layout, state, fx } = scene;
  if (!state.rules.reversible) return;
  const { interior, blockSize, bridge } = layout;
  const lit = scene.control === 'lever';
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
  for (const place of places) {
    ctx.beginPath();
    ctx.arc(place.x, place.y, radius * 1.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8, 9, 30, 0.82)';
    ctx.fill();
    if (lit) glow(ctx, place.x, place.y, radius * 3, SIGNAL, 0.3);
    drawWheel(ctx, place, radius, fx.wheel, state.direction, lit ? '#fff3c4' : SIGNAL);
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

/** On the bridge: treads on its lanes once closed, a bar across the belt it cuts, and its outline to tap. */
function drawBridgeMarks(ctx: Ctx, scene: Scene): void {
  const { layout, state, fx, travel, time } = scene;
  const { bridge, blockSize } = layout;
  if (!bridge) return;
  const closed = fx.bridge;
  const hovered = scene.control === 'bridge';
  const refused = scene.refusedControl === 'bridge';

  // The outline of the whole bridge, once the pointer is on it or a tap on it was refused.
  const pulse = 0.5 + 0.5 * Math.sin(time / 420);
  if (hovered || refused) {
    ctx.strokeStyle = refused ? WARNING : SIGNAL;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (const { ends } of bridge.lanes) {
      const [from, to] = ends;
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const sx = ((to.y - from.y) / length) * blockSize * 0.56;
      const sy = (-(to.x - from.x) / length) * blockSize * 0.56;
      const inset = (blockSize * 0.65) / length;
      for (const side of [-1, 1]) {
        const a = between(from, to, inset);
        const b = between(from, to, 1 - inset);
        ctx.moveTo(a.x + sx * side, a.y + sy * side);
        ctx.lineTo(b.x + sx * side, b.y + sy * side);
      }
    }
    ctx.stroke();
  }

  // Its button, in the middle: the machine's light, like everything that can be pressed.
  const { center } = bridge;
  const button = blockSize * 0.24;
  glow(ctx, center.x, center.y, button * (3.2 + 0.8 * pulse), refused ? WARNING : SIGNAL, 0.35 + 0.2 * pulse);
  ctx.beginPath();
  ctx.arc(center.x, center.y, button, 0, Math.PI * 2);
  ctx.fillStyle = refused ? WARNING : hovered ? '#fff3c4' : SIGNAL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 11, 30, 0.75)';
  ctx.lineWidth = Math.max(1.5, button * 0.22);
  ctx.lineCap = 'round';
  // Two loops while the bridge is down, one while it is up.
  const [first, second] = bridge.junctions;
  const length = Math.hypot(second.x - first.x, second.y - first.y) || 1;
  const ux = (-(second.y - first.y) / length) * button;
  const uy = ((second.x - first.x) / length) * button;
  ctx.beginPath();
  if (closed > 0.5) {
    ctx.arc(center.x - ux * 0.4, center.y - uy * 0.4, button * 0.26, 0, Math.PI * 2);
    ctx.moveTo(center.x + ux * 0.4 + button * 0.26, center.y + uy * 0.4);
    ctx.arc(center.x + ux * 0.4, center.y + uy * 0.4, button * 0.26, 0, Math.PI * 2);
  } else {
    ctx.arc(center.x, center.y, button * 0.46, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.lineCap = 'butt';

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
    ctx.strokeStyle = alpha(SIGNAL, closed);
    ctx.lineWidth = Math.max(3, blockSize * 0.1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const junction of bridge.junctions) {
      ctx.moveTo(junction.x - junction.nx * blockSize * 0.45, junction.y - junction.ny * blockSize * 0.45);
      ctx.lineTo(junction.x + junction.nx * blockSize * 0.45, junction.y + junction.ny * blockSize * 0.45);
    }
    ctx.stroke();
    ctx.lineCap = 'butt';
    for (const junction of bridge.junctions) glow(ctx, junction.x, junction.y, blockSize * 1.1, SIGNAL, 0.35 * closed);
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
