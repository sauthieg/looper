// Everything on screen that the game itself knows nothing about: sparks, confetti, rings of
// light, the screen shaking. Short-lived, purely decorative, and free to use chance.

export interface Particle {
  kind: 'spark' | 'confetti';
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds lived, and seconds to live. */
  age: number;
  life: number;
  size: number;
  color: string;
  /** Confetti tumble as they fall. */
  angle: number;
  spin: number;
}

/** A circle of light growing from one radius to another. */
export interface Ring {
  x: number;
  y: number;
  from: number;
  to: number;
  age: number;
  life: number;
  width: number;
  color: string;
}

export interface Fx {
  readonly particles: Particle[];
  readonly rings: Ring[];
  /** How far the screen is shaken right now, in pixels. */
  readonly shake: { x: number; y: number };
  /** A color washing over the whole screen, fading out; null when there is none. */
  readonly wash: { color: string; strength: number } | null;
  /** How brightly a container still shines from being completed or opened, 0 to 1. */
  shine(container: number): number;
  /** How far the bridge is down, 0 to 1, moving toward where the game has it. */
  readonly bridge: number;
  /** The wheel showing which way the belt runs: its turn, in radians. */
  readonly wheel: number;

  /** Lets time pass, in seconds. `direction` is the way the belt runs, `split` whether the bridge is closed. */
  update(seconds: number, direction: number, split: boolean): void;
  sparks(x: number, y: number, color: string, count: number, power: number): void;
  confetti(x: number, y: number, colors: string[], count: number, power: number): void;
  ring(x: number, y: number, color: string, from: number, to: number, life?: number, width?: number): void;
  /** Shakes the screen by about that many pixels. */
  jolt(pixels: number): void;
  flash(color: string, strength: number): void;
  light(container: number): void;
  /** Gives the wheel a push, when the belt reverses. */
  whirl(): void;
  /** Runs something in a while, unless the effects are cleared first. */
  later(seconds: number, run: () => void): void;
  clear(): void;
}

const MAX_PARTICLES = 700;

export function createFx(): Fx {
  let particles: Particle[] = [];
  let rings: Ring[] = [];
  let pending: { at: number; run: () => void }[] = [];
  const shines = new Map<number, number>();
  const shake = { x: 0, y: 0 };
  let tremor = 0;
  let wash: { color: string; strength: number } | null = null;
  let clock = 0;
  let bridge = 0;
  let wheel = 0;
  let push = 0;

  const add = (particle: Particle): void => {
    if (particles.length < MAX_PARTICLES) particles.push(particle);
  };

  return {
    get particles() {
      return particles;
    },
    get rings() {
      return rings;
    },
    shake,
    get wash() {
      return wash;
    },
    shine: (container) => shines.get(container) ?? 0,
    get bridge() {
      return bridge;
    },
    get wheel() {
      return wheel;
    },

    update(seconds, direction, split) {
      clock += seconds;
      const due = pending.filter((entry) => entry.at <= clock);
      pending = pending.filter((entry) => entry.at > clock);
      for (const entry of due) entry.run();

      for (const p of particles) {
        p.age += seconds;
        p.x += p.vx * seconds;
        p.y += p.vy * seconds;
        if (p.kind === 'confetti') {
          p.vy += 520 * seconds;
          p.vx *= 1 - 1.2 * seconds;
          p.angle += p.spin * seconds;
        } else {
          p.vx *= 1 - 3.2 * seconds;
          p.vy *= 1 - 3.2 * seconds;
        }
      }
      particles = particles.filter((p) => p.age < p.life);
      for (const ring of rings) ring.age += seconds;
      rings = rings.filter((ring) => ring.age < ring.life);

      for (const [container, level] of shines) {
        if (level <= 0.01) shines.delete(container);
        else shines.set(container, level * Math.exp(-2.2 * seconds));
      }

      tremor *= Math.exp(-9 * seconds);
      shake.x = tremor < 0.3 ? 0 : (Math.random() * 2 - 1) * tremor;
      shake.y = tremor < 0.3 ? 0 : (Math.random() * 2 - 1) * tremor;
      if (wash) {
        wash.strength *= Math.exp(-3.5 * seconds);
        if (wash.strength < 0.01) wash = null;
      }

      bridge += ((split ? 1 : 0) - bridge) * Math.min(1, seconds * 10);
      push *= Math.exp(-4 * seconds);
      wheel += direction * (0.5 + push) * seconds;
    },

    sparks(x, y, color, count, power) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = power * (0.35 + Math.random() * 0.65);
        add({
          kind: 'spark',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: 0.35 + Math.random() * 0.4,
          size: 1.5 + Math.random() * 2.5,
          color,
          angle: 0,
          spin: 0,
        });
      }
    },

    confetti(x, y, colors, count, power) {
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
        const speed = power * (0.4 + Math.random() * 0.6);
        add({
          kind: 'confetti',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: 1.1 + Math.random() * 0.9,
          size: 4 + Math.random() * 4,
          color: colors[Math.floor(Math.random() * colors.length)] ?? '#ffffff',
          angle: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 14,
        });
      }
    },

    ring(x, y, color, from, to, life = 0.5, width = 3) {
      rings.push({ x, y, from, to, age: 0, life, width, color });
    },

    jolt(pixels) {
      tremor = Math.max(tremor, pixels);
    },

    flash(color, strength) {
      wash = { color, strength };
    },

    light(container) {
      shines.set(container, 1);
    },

    whirl() {
      push = 16;
    },

    later(seconds, run) {
      pending.push({ at: clock + seconds, run });
    },

    clear() {
      particles = [];
      rings = [];
      pending = [];
      shines.clear();
      tremor = 0;
      wash = null;
      push = 0;
    },
  };
}
