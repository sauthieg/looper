import type { Container, Level } from '../core/types';
import type { Viewport } from './canvas';

export interface Point {
  x: number;
  y: number;
}

/** A point on the belt with its outward normal. */
export interface LoopPoint extends Point {
  nx: number;
  ny: number;
}

interface Loop {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Corner radius. */
  r: number;
}

/** The bridge across the loop: two lanes side by side, each joining two cells of the belt. */
export interface BridgeLayout {
  /** Each lane as the two belt cells it joins, with where they are on screen. */
  lanes: { cells: [number, number]; ends: [Point, Point] }[];
  /** The middle of the bridge, between its lanes. */
  center: Point;
  /** The two points where the bridge meets the belt, between the cells it separates. */
  junctions: [LoopPoint, LoopPoint];
  /** Half the width of the bridge, both lanes together. */
  half: number;
}

export interface Layout {
  /** Size of a block on the belt. */
  blockSize: number;
  /** Size of a block inside a container. */
  slotSize: number;
  loop: Loop;
  /** The room inside the loop, where the machine's controls are. */
  interior: Loop;
  bridge: BridgeLayout | null;
  /** Center of a belt cell; fractional cells give points in between. */
  beltPoint(cell: number): LoopPoint;
  /** Center of the place a container block occupies, index 0 being the bottom (farthest from the belt). */
  containerBlock(container: { cell: number; capacity: number }, index: number): Point;
}

/** Smallest comfortable touch target, in CSS pixels. */
const MIN_TOUCH_TARGET = 44;

/** Room under the top bar for the fill-order strip. */
export const ORDER_STRIP_HEIGHT = 34;
const MAX_BLOCK = 64;
/** Distance from the belt center to the nearest container block, in block sizes. */
const CONTAINER_GAP = 0.75;
const SLOT_RATIO = 0.8;

/** Rounded-rectangle perimeter is linear in the corner radius; this is the part lost per unit of radius. */
const CORNER_LOSS = 8 - 2 * Math.PI;
const CORNER_RATIO = 0.3;

function perimeter(loop: Loop): number {
  return 2 * (loop.w + loop.h) - CORNER_LOSS * loop.r;
}

/** Point at a clockwise distance along the loop, starting at the left end of the top edge. */
function pointOnLoop(loop: Loop, distance: number): LoopPoint {
  const { x, y, w, h, r } = loop;
  const sx = w - 2 * r;
  const sy = h - 2 * r;
  const arc = (Math.PI * r) / 2;
  const total = perimeter(loop);
  let d = ((distance % total) + total) % total;

  const corner = (cx: number, cy: number, start: number): LoopPoint => {
    const a = start + d / r;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) };
  };

  if (d < sx) return { x: x + r + d, y, nx: 0, ny: -1 };
  d -= sx;
  if (d < arc) return corner(x + w - r, y + r, -Math.PI / 2);
  d -= arc;
  if (d < sy) return { x: x + w, y: y + r + d, nx: 1, ny: 0 };
  d -= sy;
  if (d < arc) return corner(x + w - r, y + h - r, 0);
  d -= arc;
  if (d < sx) return { x: x + w - r - d, y: y + h, nx: 0, ny: 1 };
  d -= sx;
  if (d < arc) return corner(x + r, y + h - r, Math.PI / 2);
  d -= arc;
  if (d < sy) return { x, y: y + h - r - d, nx: -1, ny: 0 };
  d -= sy;
  return corner(x + r, y + r, Math.PI);
}

/** `top` is the height taken by the bar above the board. */
export function computeLayout(viewport: Viewport, level: Level, top: number): Layout {
  const pad = Math.min(viewport.width, viewport.height) * 0.04;
  const areaY = top + (level.rules.fillOrder ? ORDER_STRIP_HEIGHT : 0);
  const areaH = viewport.height - areaY;

  // Containers stick out of the loop by a depth proportional to the block size, and the block
  // size follows from the loop perimeter: solve both at once.
  const maxCapacity = Math.max(1, ...level.containers.map((c) => c.capacity));
  // Key badges and the fill-order star sit past the outer end of a container.
  const marked = level.rules.fillOrder || level.containers.some((c) => c.key !== null);
  const depth = CONTAINER_GAP + SLOT_RATIO * (maxCapacity + (marked ? 1.3 : 0));
  const innerW = Math.max(viewport.width - 2 * pad, 1);
  const innerH = Math.max(areaH - 2 * pad, 1);
  const inner = Math.min(innerW, innerH);
  const fill = 0.86;
  const basePerimeter = 2 * (innerW + innerH) - CORNER_LOSS * CORNER_RATIO * inner;
  const perimeterPerBlock = depth * (8 - 2 * CORNER_LOSS * CORNER_RATIO);
  // A level with controls keeps more room inside the loop, where they are.
  const narrowest = level.rules.reversible || level.bridge ? 3.3 : 2.6;
  const blockSize = Math.min(
    (fill * basePerimeter) / (level.beltSize + fill * perimeterPerBlock),
    inner / (2 * depth + (narrowest > 3 ? narrowest : 2)),
    MAX_BLOCK,
  );

  // The loop is only as long as its cells need, so a belt with free room always shows it.
  const maxW = innerW - 2 * depth * blockSize;
  const maxH = innerH - 2 * depth * blockSize;
  const maxPerimeter = 2 * (maxW + maxH) - CORNER_LOSS * CORNER_RATIO * Math.min(maxW, maxH);
  const target = Math.min(maxPerimeter, (level.beltSize * blockSize) / fill);
  // The short side keeps a few blocks of width so the loop does not collapse into a solid bar;
  // the long side then gives the perimeter the cells need.
  const shortMax = Math.min(maxW, maxH);
  const short = Math.min(shortMax, Math.max((shortMax * target) / maxPerimeter, blockSize * narrowest));
  const long = Math.min(
    Math.max(maxW, maxH),
    Math.max(short, (target + CORNER_LOSS * CORNER_RATIO * short) / 2 - short),
  );
  const loopW = maxW >= maxH ? long : short;
  const loopH = maxW >= maxH ? short : long;
  const loop: Loop = {
    x: (viewport.width - loopW) / 2,
    y: areaY + (areaH - loopH) / 2,
    w: loopW,
    h: loopH,
    r: Math.min(loopW, loopH) * CORNER_RATIO,
  };

  const around = perimeter(loop);
  const step = around / level.beltSize;
  // Cells may start anywhere along the loop. With a bridge, they start where its two ends face
  // each other across the narrow side of the loop, so that it crosses straight over.
  let start = 0;
  if (level.bridge) {
    const [a, b] = level.bridge;
    const straight = loop.w - 2 * loop.r;
    // Two points facing each other across the loop are at distances adding up to this.
    const facing = loop.w >= loop.h ? around / 2 + straight : straight;
    const half = around / 2;
    start = ((((facing - (a + b + 1) * step) / 2) % half) + half) % half;
  }
  const beltPoint = (cell: number): LoopPoint => pointOnLoop(loop, cell * step + start);
  const slotSize = blockSize * SLOT_RATIO;

  const inset = blockSize * 0.74;
  const interior: Loop = {
    x: loop.x + inset,
    y: loop.y + inset,
    w: Math.max(loop.w - 2 * inset, 1),
    h: Math.max(loop.h - 2 * inset, 1),
    r: Math.max(loop.r - inset, Math.min(loop.w, loop.h) * 0.08, 3),
  };

  let bridge: BridgeLayout | null = null;
  if (level.bridge) {
    const [a, b] = level.bridge;
    const lane = (from: number, to: number): BridgeLayout['lanes'][number] => ({
      cells: [from, to],
      ends: [beltPoint(from), beltPoint(to)],
    });
    const junctions: [LoopPoint, LoopPoint] = [beltPoint(a + 0.5), beltPoint(b + 0.5)];
    bridge = {
      lanes: [lane(a, (b + 1) % level.beltSize), lane(b, (a + 1) % level.beltSize)],
      center: { x: (junctions[0].x + junctions[1].x) / 2, y: (junctions[0].y + junctions[1].y) / 2 },
      junctions,
      // The lanes are one cell apart, and each a little wider than a block.
      half: step / 2 + blockSize * 0.56,
    };
  }

  return {
    blockSize,
    slotSize,
    loop,
    interior,
    bridge,
    beltPoint,
    containerBlock: ({ cell, capacity }, index) => {
      const p = beltPoint(cell);
      const distance = blockSize * CONTAINER_GAP + slotSize * (capacity - index - 0.5);
      return { x: p.x + p.nx * distance, y: p.y + p.ny * distance };
    },
  };
}

export interface BlockHit {
  container: number;
  /** Index of the block in its container, 0 being the bottom. */
  index: number;
}

export function hitContainerBlock(layout: Layout, containers: Container[], point: Point): BlockHit | null {
  // Targets are larger than the blocks, and never smaller than a fingertip (44 px across);
  // where they overlap, the closest block wins.
  const reach = Math.max(layout.slotSize * 0.7, MIN_TOUCH_TARGET / 2);
  let best: BlockHit | null = null;
  let bestDistance = Infinity;
  for (const [c, container] of containers.entries()) {
    for (let index = 0; index < container.blocks.length; index++) {
      const center = layout.containerBlock(container, index);
      const distance = Math.max(Math.abs(point.x - center.x), Math.abs(point.y - center.y));
      if (distance <= reach && distance < bestDistance) {
        best = { container: c, index };
        bestDistance = distance;
      }
    }
  }
  return best;
}

/** One of the machine's controls: the lever that reverses the belt, the bridge that cuts it in two. */
export type Control = 'lever' | 'bridge';

/** Distance from a point to the segment between two others. */
function distanceToSegment(point: Point, from: Point, to: Point): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const along = ((point.x - from.x) * dx + (point.y - from.y) * dy) / Math.max(dx * dx + dy * dy, 1e-6);
  const t = Math.min(Math.max(along, 0), 1);
  return Math.hypot(point.x - (from.x + t * dx), point.y - (from.y + t * dy));
}

/**
 * The control under a point, whether or not the level has it: the bridge along its lanes, the
 * lever anywhere else inside the loop.
 */
export function hitControl(layout: Layout, point: Point): Control | null {
  const { bridge, interior, blockSize } = layout;
  if (bridge) {
    // The bridge is its two lanes and nothing beyond: what is left beside them is the lever's.
    const reach = Math.max(bridge.half, MIN_TOUCH_TARGET / 2);
    if (distanceToSegment(point, bridge.junctions[0], bridge.junctions[1]) <= reach) return 'bridge';
  }
  // A thin loop leaves little room inside, and a bridge takes most of it: the lever's target
  // then grows over the inner half of the belt, to stay a fingertip wide.
  const grow = Math.max(0, (MIN_TOUCH_TARGET - Math.min(interior.w, interior.h)) / 2, bridge ? blockSize * 0.6 : 0);
  const inside =
    point.x >= interior.x - grow &&
    point.x <= interior.x + interior.w + grow &&
    point.y >= interior.y - grow &&
    point.y <= interior.y + interior.h + grow;
  return inside ? 'lever' : null;
}
