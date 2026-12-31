import type { Point } from './layout';
import { alpha, DUSK, glow, NIGHT } from './shapes';

/** The places a level can be played in. */
export type Backdrop = 'night' | 'warp' | 'aurora' | 'embers';
export const BACKDROPS: Backdrop[] = ['night', 'warp', 'aurora', 'embers'];

/** What a backdrop needs to know to draw one frame. */
export interface BackdropFrame {
  /** Size of the canvas in CSS pixels; the context is already scaled for devicePixelRatio. */
  width: number;
  height: number;
  /** Clock, in milliseconds. */
  time: number;
  /** Seconds since the previous frame. */
  elapsed: number;
  /** 1 on each beat of the music, fading to 0 before the next. */
  beat: number;
  /** How tense the game is, 0 (calm) to 1 (about to lose). */
  tension: number;
  /** The color of the level, as '#rrggbb'. */
  accent: string;
  /** The middle of the machine on screen. */
  center: Point;
  /** The player asked for reduced motion: draw the place, but nothing moves. */
  still: boolean;
}

type Ctx = CanvasRenderingContext2D;

/**
 * Every place is a still picture painted once (`layerFor`), then a handful of moving things
 * drawn over it each frame. Each place is dark and low in contrast on purpose: the board is
 * drawn on top and must stay readable. Tension changes speed, density and tint, slowly; only
 * the beat is quick, and it is kept gentle so that nothing ever flashes.
 */
export function drawBackdrop(ctx: Ctx, backdrop: Backdrop, frame: BackdropFrame): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.setLineDash([]);
  ctx.drawImage(layerFor(backdrop, frame), 0, 0, frame.width, frame.height);

  const moving = { ...frame, time: frame.still ? STILL_TIME : frame.time, beat: frame.still ? 0 : frame.beat };
  const step = frame.still ? 0 : Math.min(frame.elapsed, 0.1);
  switch (backdrop) {
    case 'night':
      moveNight(ctx, moving);
      break;
    case 'warp':
      moveWarp(ctx, moving, step);
      break;
    case 'aurora':
      moveAurora(ctx, moving);
      break;
    case 'embers':
      moveEmbers(ctx, moving, step);
      break;
  }
  calmBehindMachine(ctx, backdrop, frame);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------------------------

/** The moment a place is drawn at when nothing moves: one that looks good. */
const STILL_TIME = 12000;

/** The same numbers every time, so fixed parts (far lights, grid) are the same on each visit. */
function seeded(start: number): () => number {
  let seed = start;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** A color part of the way toward another, as '#rrggbb' so that `alpha` can still read it. */
function tint(hex: string, toward: string, amount: number): string {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(toward.slice(1), 16);
  const channel = (shift: number): string => {
    const from = (a >> shift) & 255;
    const to = (b >> shift) & 255;
    return Math.round(from + (to - from) * amount)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

/** The accent as the game gets tenser: slowly pushed toward red. */
const strained = (accent: string, tension: number): string => tint(accent, '#ff3355', tension * 0.4);

/** Paints a still layer once for each place, window size and accent, like the old room. */
const layers = new Map<Backdrop, { key: string; canvas: HTMLCanvasElement }>();

function layerFor(backdrop: Backdrop, frame: BackdropFrame): HTMLCanvasElement {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const key = `${frame.width}x${frame.height}@${ratio}:${frame.accent}`;
  const kept = layers.get(backdrop);
  if (kept?.key === key) return kept.canvas;

  const canvas = kept?.canvas ?? document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(frame.width * ratio));
  canvas.height = Math.max(1, Math.round(frame.height * ratio));
  const paint = canvas.getContext('2d');
  if (paint) {
    paint.scale(ratio, ratio);
    const { width, height, accent } = frame;
    const painters: Record<Backdrop, () => void> = {
      night: () => paintNight(paint, width, height),
      warp: () => paintWarp(paint, width, height, accent),
      aurora: () => paintAurora(paint, width, height, accent),
      embers: () => paintEmbers(paint, width, height, accent),
    };
    painters[backdrop]();
  }
  layers.set(backdrop, { key, canvas });
  return canvas;
}

/** A scatter of small far lights, always the same ones. */
function scatterLights(ctx: Ctx, width: number, height: number, start: number, per: number, rgb: string, top = 0, bottom = height): void {
  const chance = seeded(start);
  for (let i = 0; i < Math.round((width * (bottom - top)) / per); i++) {
    ctx.fillStyle = `rgba(${rgb}, ${0.05 + chance() * 0.22})`;
    ctx.beginPath();
    ctx.arc(chance() * width, top + chance() * (bottom - top), 0.5 + chance() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Dark corners, so the eye stays on the machine. */
function darkEdges(ctx: Ctx, width: number, height: number, rgb: string, strength: number): void {
  const reach = Math.hypot(width, height) / 2;
  const edges = ctx.createRadialGradient(width / 2, height / 2, reach * 0.45, width / 2, height / 2, reach);
  edges.addColorStop(0, `rgba(${rgb}, 0)`);
  edges.addColorStop(1, `rgba(${rgb}, ${strength})`);
  ctx.fillStyle = edges;
  ctx.fillRect(0, 0, width, height);
}

/** What shows through behind the machine: the ground color of each place, to keep it calm. */
const GROUNDS: Record<Backdrop, string> = {
  night: '#0e0e2c',
  warp: '#05061a',
  aurora: '#07102a',
  embers: '#120806',
};

/** Softens whatever moves right behind the board, so that the middle is the calmest part. */
function calmBehindMachine(ctx: Ctx, backdrop: Backdrop, { width, height, center }: BackdropFrame): void {
  const reach = Math.min(width, height) * 0.62 + Math.max(width, height) * 0.08;
  const calm = ctx.createRadialGradient(center.x, center.y, reach * 0.25, center.x, center.y, reach);
  calm.addColorStop(0, alpha(GROUNDS[backdrop], 0.62));
  calm.addColorStop(1, alpha(GROUNDS[backdrop], 0));
  ctx.fillStyle = calm;
  ctx.fillRect(0, 0, width, height);
}

// ---------------------------------------------------------------------------------------------
// Night: the original room
// ---------------------------------------------------------------------------------------------

function paintNight(ctx: Ctx, width: number, height: number): void {
  const sky = ctx.createLinearGradient(0, 0, width * 0.3, height);
  sky.addColorStop(0, NIGHT);
  sky.addColorStop(1, DUSK);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  scatterLights(ctx, width, height, 7, 9000, '200, 205, 255');
  darkEdges(ctx, width, height, '4, 4, 16', 0.6);
}

/** Two slow lights drift behind the machine and breathe with the music. */
function moveNight(ctx: Ctx, { width, height, time, beat, tension, accent, center }: BackdropFrame): void {
  const reach = Math.max(width, height);
  glow(ctx, center.x + Math.cos(time / 7300) * width * 0.22, center.y + Math.sin(time / 9100) * height * 0.2, reach * 0.6, accent, 0.17 + 0.05 * beat + 0.05 * tension);
  glow(ctx, center.x - Math.cos(time / 8700) * width * 0.3, center.y - Math.sin(time / 6100) * height * 0.26, reach * 0.45, '#3d5bff', 0.12);
}

// ---------------------------------------------------------------------------------------------
// Warp: flying through space
// ---------------------------------------------------------------------------------------------

/** A star as an angle and a distance from the middle, in half-diagonals, so a resize costs nothing. */
interface Star {
  angle: number;
  distance: number;
  speed: number;
}

const STARS: Star[] = Array.from({ length: 170 }, () => ({
  angle: Math.random() * Math.PI * 2,
  distance: Math.random(),
  speed: 0.5 + Math.random(),
}));

function paintWarp(ctx: Ctx, width: number, height: number, accent: string): void {
  ctx.fillStyle = '#04051a';
  ctx.fillRect(0, 0, width, height);
  const reach = Math.hypot(width, height) / 2;
  const haze = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, reach * 0.8);
  haze.addColorStop(0, alpha(accent, 0.22));
  haze.addColorStop(0.5, alpha(tint(accent, '#1a1060', 0.6), 0.07));
  haze.addColorStop(1, alpha(accent, 0));
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, width, height);
  darkEdges(ctx, width, height, '2, 2, 12', 0.5);
}

/** Stars stream out from the middle: faster and with longer tails as the game gets tenser. */
function moveWarp(ctx: Ctx, { width, height, beat, tension, accent, center }: BackdropFrame, step: number): void {
  const reach = Math.hypot(width, height) / 2;
  const pace = 0.16 + tension * 0.75 + beat * 0.04;
  const tail = 0.05 + tension * 0.3 + beat * 0.04;
  const buckets: [number, number, number][][] = [[], [], [], []];
  for (const star of STARS) {
    star.distance += (0.03 + star.distance * 1.1) * star.speed * pace * step;
    if (star.distance > 1.05) {
      star.distance = 0.02 + Math.random() * 0.06;
      star.angle = Math.random() * Math.PI * 2;
    }
    const fade = Math.min(1, Math.max(0, star.distance - 0.08) * 2.2);
    const bucket = Math.min(3, Math.floor(fade * 4));
    buckets[bucket]?.push([star.angle, star.distance, star.speed]);
  }
  const color = tint('#cfd6ff', strained(accent, tension), 0.35 + tension * 0.25);
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.4;
  buckets.forEach((stars, level) => {
    if (stars.length === 0) return;
    ctx.strokeStyle = alpha(color, 0.2 + level * 0.16);
    ctx.beginPath();
    for (const [angle, distance, speed] of stars) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const from = distance * reach * (1 - Math.min(0.9, tail * speed * (0.4 + distance)));
      ctx.moveTo(center.x + cos * from, center.y + sin * from);
      ctx.lineTo(center.x + cos * distance * reach, center.y + sin * distance * reach);
    }
    ctx.stroke();
  });
}

// ---------------------------------------------------------------------------------------------
// Aurora: slow ribbons of light across the sky
// ---------------------------------------------------------------------------------------------

function paintAurora(ctx: Ctx, width: number, height: number, accent: string): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#050a1e');
  sky.addColorStop(0.6, tint('#0a1432', accent, 0.08));
  sky.addColorStop(1, '#070a1c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  scatterLights(ctx, width, height, 23, 11000, '200, 225, 255', 0, height * 0.75);
  darkEdges(ctx, width, height, '3, 5, 16', 0.5);
}

/** Each ribbon: where it sits, how wide, how fast it drifts, and its color relative to the accent. */
const RIBBONS = [
  { band: 0.22, wave: 0.07, thick: 0.22, drift: 1, toward: '#35e0a0' },
  { band: 0.36, wave: 0.08, thick: 0.2, drift: -0.7, toward: '#6a8cff' },
  { band: 0.5, wave: 0.06, thick: 0.18, drift: 0.5, toward: '#8a5cff' },
];

/**
 * Each ribbon is a curtain: a row of thin vertical strips sharing one soft gradient, each lifted
 * by the wave at its place. The strips vary in strength, which gives the folds of light.
 */
function moveAurora(ctx: Ctx, { width, height, time, beat, tension, accent }: BackdropFrame): void {
  const seconds = time / 1000;
  const speed = 0.06 + tension * 0.16;
  const strip = Math.max(8, width / 90);
  ctx.globalCompositeOperation = 'lighter';
  RIBBONS.forEach((ribbon, index) => {
    const color = strained(tint(accent, ribbon.toward, 0.8), tension);
    const thick = height * ribbon.thick;
    const strength = 0.15 + 0.06 * beat + 0.07 * tension;
    const curtain = ctx.createLinearGradient(0, 0, 0, thick);
    curtain.addColorStop(0, alpha(color, 0));
    curtain.addColorStop(0.22, alpha(color, strength));
    curtain.addColorStop(0.5, alpha(color, strength * 0.4));
    curtain.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = curtain;

    const phase = seconds * speed * ribbon.drift * Math.PI * 2;
    for (let x = 0; x < width; x += strip) {
      const u = x / width;
      const flow = Math.sin(u * 4.1 + phase + index * 2) * 0.6 + Math.sin(u * 9.3 - phase * 1.7 + index) * 0.25;
      const y = height * (ribbon.band + ribbon.wave * flow);
      ctx.globalAlpha = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(u * 23 + phase * 2.3 + index * 5));
      ctx.translate(0, y);
      ctx.fillRect(x, 0, strip, thick);
      ctx.translate(0, -y);
    }
    ctx.globalAlpha = 1;
  });
}

// ---------------------------------------------------------------------------------------------
// Embers: sparks rising from a warm dark ground
// ---------------------------------------------------------------------------------------------

/** A spark in shares of the screen, so it survives any resize. */
interface Spark {
  x: number;
  y: number;
  rise: number;
  size: number;
  sway: number;
}

const SPARKS: Spark[] = Array.from({ length: 150 }, () => ({
  x: Math.random(),
  y: Math.random(),
  rise: 0.5 + Math.random(),
  size: 0.9 + Math.random() * 1.9,
  sway: Math.random() * Math.PI * 2,
}));

function paintEmbers(ctx: Ctx, width: number, height: number, accent: string): void {
  const ground = ctx.createLinearGradient(0, 0, 0, height);
  ground.addColorStop(0, '#0b0606');
  ground.addColorStop(0.7, '#1a0a06');
  ground.addColorStop(1, tint('#2a0e06', accent, 0.06));
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, width, height);
  darkEdges(ctx, width, height, '6, 2, 2', 0.55);
}

/** More and faster sparks as tension rises; the heat at the bottom breathes with the beat. */
function moveEmbers(ctx: Ctx, { width, height, time, beat, tension, accent }: BackdropFrame, step: number): void {
  const heat = tint('#ff6a20', accent, 0.1);
  const hot = strained(tint('#ffa040', accent, 0.1), tension);
  glow(ctx, width / 2, height * 1.02, Math.max(width, height) * 0.7, heat, 0.3 + 0.07 * beat + 0.1 * tension);

  const count = Math.round(45 + 105 * tension);
  const speed = 0.04 + tension * 0.14;
  const levels: Spark[][] = [[], [], []];
  for (let i = 0; i < count; i++) {
    const spark = SPARKS[i];
    if (!spark) continue;
    spark.y -= speed * spark.rise * step;
    spark.x += Math.sin(time / 1300 + spark.sway) * 0.012 * step;
    if (spark.y < -0.03) {
      spark.y = 1.03;
      spark.x = Math.random();
    }
    levels[Math.min(2, Math.floor(spark.y * 3))]?.push(spark);
  }
  // Brighter near the ground, faded out by the time they reach the top.
  const opacity = [0.25, 0.5, 0.8];
  levels.forEach((sparks, level) => {
    ctx.fillStyle = alpha(hot, (opacity[level] ?? 0.3) * (1 + beat * 0.25));
    ctx.beginPath();
    for (const spark of sparks) {
      const x = spark.x * width;
      ctx.moveTo(x + spark.size, spark.y * height);
      ctx.arc(x, spark.y * height, spark.size, 0, Math.PI * 2);
    }
    ctx.fill();
  });
}
