// The band that plays along with the belt. Two things steer it:
// - tension (how close the game is to being lost) sets how urgent it is: calm is a slow chord,
//   a far-off melody and a few low notes with a lot of air between them; tense is a pedal bass
//   pumping eighths, sixteenth hats, a fast arpeggio high up, chords changing every half bar
//   and everything brighter. Tension is smoothed here: it rises within a bar, relaxes over a few.
// - progress (how much of the level is sorted) sets how far it has come: players come in, the
//   melody grows louder, and the phrases end on the home chord, so the end feels like arriving.
// The music is cut into phrases of four or eight bars, each drawn afresh: its chords, its
// variations of the drum patterns, its arpeggio and its melody, with a fill to close it.
// Every chord is made of notes of the key's five-note scale, the same notes the blocks play,
// and that scale has no two notes a half step apart: whatever the blocks play, nothing clashes.

import { hertz, type Voices } from './voices';

/** A way of playing: each key the game plays in has one, so each stage feels different. */
interface Feel {
  /** How late the off sixteenths come, as a share of a step: 0 straight, 0.3 swung. */
  swing: number;
  /**
   * Patterns of one bar, from calm to driving: 'x' a hit, 'g' a soft one, 'o' an open hat.
   * Which one plays depends on how busy the music is.
   */
  kick: string[];
  snare: string[];
  hat: string[];
  bass: string[];
  /** Waveforms of the held chords and of the arpeggio. */
  pad: OscillatorType;
  arp: OscillatorType;
  /** The bass note held under a tense passage: the key note, or its fifth, which pulls home harder. */
  pedal: 0 | 7;
}

const FEELS: Record<'drift' | 'pulse' | 'shuffle' | 'march', Feel> = {
  // Floating, nearly straight, sparse drums: room for the melody.
  drift: {
    swing: 0.06,
    kick: ['................', 'x.........x.....', 'x.....x...x.....', 'x...x...x...x.x.'],
    snare: ['................', '................', '....x.......x...', '....x..g....x.gg'],
    hat: ['................', '..g...g...g...g.', 'x.g.x.gox.g.x.go', 'xgxgxgxoxgxgxgxo'],
    bass: ['x...............', 'x.........x.....', 'x.....x.x.....x.', 'x.x.x.x.x.x.x.x.'],
    pad: 'sawtooth',
    arp: 'sine',
    pedal: 7,
  },
  // A machine: four on the floor, a bass on the off beats.
  pulse: {
    swing: 0,
    kick: ['................', 'x.......x.......', 'x...x...x...x...', 'x...x...x...x..x'],
    snare: ['................', '............x...', '....x.......x...', '....x.......x.g.'],
    hat: ['................', '..x...x...x...x.', 'g.o.g.o.g.o.g.o.', 'xxoxxxoxxxoxxxox'],
    bass: ['x...............', 'x.......x.......', '..x...x...x...x.', 'x.xxx.xxx.xxx.xx'],
    pad: 'square',
    arp: 'square',
    pedal: 7,
  },
  // Swung and broken, the kick off the beat.
  shuffle: {
    swing: 0.3,
    kick: ['................', 'x.........x.....', 'x.....x...x..x..', 'x.x...x...x..x.x'],
    snare: ['................', '....g.......x...', '....x..g....x...', '....x..g.g..x.gx'],
    hat: ['................', 'x...x...x...x...', 'x.xgx.xgx.xgx.xg', 'xgxxxgxoxgxxxgxo'],
    bass: ['x...............', 'x.....x.........', 'x.....x...x.x...', 'x..x..x.x.x..x.x'],
    pad: 'triangle',
    arp: 'triangle',
    pedal: 7,
  },
  // Half time, heavy: the snare on the third beat, rolls of ghost notes.
  march: {
    swing: 0.12,
    kick: ['................', 'x...............', 'x.........x.....', 'x..x......x..x..'],
    snare: ['................', '........x.......', '........x.....g.', '..g.....x..g.ggx'],
    hat: ['................', 'x.......x.......', 'x.x.x.x.x.x.x.x.', 'xxxgxxxgxxxgxxxo'],
    bass: ['x...............', 'x.......x.......', 'x..x....x..x....', 'x.xx.xx.x.xx.xx.'],
    pad: 'sawtooth',
    arp: 'sawtooth',
    pedal: 0,
  },
};

/** A key to play in. Every color is a note of its five-note scale, so nothing ever clashes. */
export interface Mood {
  /** MIDI number of the key note. */
  root: number;
  minor: boolean;
  feel: Feel;
}

export const MOODS: Mood[] = [
  { root: 60, minor: false, feel: FEELS.drift },
  { root: 57, minor: true, feel: FEELS.pulse },
  { root: 65, minor: false, feel: FEELS.shuffle },
  { root: 62, minor: true, feel: FEELS.march },
  { root: 55, minor: false, feel: FEELS.pulse },
  { root: 64, minor: true, feel: FEELS.shuffle },
  { root: 58, minor: false, feel: FEELS.march },
  { root: 59, minor: true, feel: FEELS.drift },
];

export const SCALE = { major: [0, 2, 4, 7, 9], minor: [0, 3, 5, 7, 10] };

/**
 * The chords of each kind of key: a root above the key note and the notes above that root.
 * Every note of every chord is in the key's five-note scale; the first chord is home.
 */
const CHORDS: Record<'major' | 'minor', { root: number; tones: number[] }[]> = {
  major: [
    { root: 0, tones: [0, 4, 7, 14] }, // I add9
    { root: 2, tones: [0, 5, 7, 10] }, // ii7sus4
    { root: 4, tones: [0, 3, 10, 15] }, // iii7 without its fifth
    { root: 7, tones: [0, 2, 7, 9] }, // V6sus2
    { root: 9, tones: [0, 3, 7, 10] }, // vi7
  ],
  minor: [
    { root: 0, tones: [0, 3, 7, 10] }, // i7
    { root: 3, tones: [0, 4, 7, 9] }, // III6
    { root: 5, tones: [0, 5, 7, 10] }, // iv7sus4
    { root: 7, tones: [0, 3, 8, 10] }, // v, the sixth for its fifth
    { root: 10, tones: [0, 2, 7, 9] }, // VII6sus2
  ],
};

/** Four chords per phrase, by their place in `CHORDS`. */
const PROGRESSIONS: Record<'major' | 'minor', number[][]> = {
  major: [
    [0, 4, 1, 3],
    [0, 2, 4, 3],
    [0, 3, 4, 1],
    [4, 1, 3, 0],
    [0, 4, 2, 1],
    [0, 1, 4, 3],
  ],
  minor: [
    [0, 4, 1, 2],
    [0, 1, 4, 3],
    [0, 3, 1, 4],
    [2, 4, 0, 0],
    [0, 2, 4, 3],
    [0, 4, 2, 3],
  ],
};

/** What the band needs to know about one step. */
export interface Beat {
  index: number;
  seconds: number;
  progress: number;
  tension: number;
  eventIn: number | null;
}

export interface Band {
  play(beat: Beat, at: number): void;
  /** Something to celebrate: the next beat resolves on the home chord and the music breathes out. */
  release(): void;
  /** A new key, or a new level: start from a fresh phrase. */
  setMood(mood: Mood, seed: number): void;
  /** The tension as the band hears it, smoothed, 0 to 1: for checks. */
  readonly heat: number;
}

/** A small seeded generator, so the band's choices are varied but can be reproduced. */
function generator(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One bar of a pattern, varied: a hit moved by a step, or a soft one added. The downbeat stays. */
function vary(pattern: string, random: () => number): string {
  if (!pattern.includes('x') || random() < 0.35) return pattern;
  const hits = [...pattern];
  const at = 1 + Math.floor(random() * 15);
  if (random() < 0.5 && hits[at] !== '.') {
    const to = Math.min(15, Math.max(1, at + (random() < 0.5 ? -1 : 1)));
    if (hits[to] === '.') [hits[at], hits[to]] = ['.', hits[at] ?? '.'];
  } else if (hits[at] === '.') {
    hits[at] = 'g';
  }
  return hits.join('');
}

type Fill = 'roll' | 'toms' | 'gap' | 'lift';

/** Everything drawn at the start of a phrase. */
interface Phrase {
  start: number;
  bars: number;
  chords: number[];
  kick: string[];
  snare: string[];
  hat: string[];
  bass: string[];
  /** A kick just before the bar, every other bar. */
  pickup: number | null;
  fill: Fill;
  /** The phrase opens with fewer drums, for contrast. */
  breakdown: boolean;
  /** Arpeggio: which chord tone on each step, and on which steps for each level. */
  arpTones: number[];
  arpSteps: boolean[][];
  /** A two-bar melody: steps from the start of its two bars, and degrees up the scale. */
  motif: { at: number; degree: number }[];
}

export function createBand(voices: Voices, out: AudioNode): Band {
  const { struck, swell, tone, hiss, filter } = voices;

  // The band's own level, a little under the effects', so that a fanfare over a busy bar
  // still has headroom.
  const direct = voices.context.createGain();
  direct.gain.value = 0.85;
  direct.connect(out);
  // Everything but the low end goes through one lowpass that opens with tension: calm is soft,
  // tense is bright. Kick, bass and toms skip it, to stay punchy.
  const shade = filter('lowpass', 2000, direct, 0.7);

  let mood: Mood = MOODS[0] ?? { root: 60, minor: false, feel: FEELS.drift };
  let random = generator(1);
  let phrase: Phrase | null = null;
  /** The tension as heard: the input, smoothed. */
  let heat = 0;
  /** Extra calm after a release, fading away. */
  let relief = 0;
  let releasePending = false;
  /** The recent peak of the input, against which a sharp fall is measured. */
  let peak = 0;
  /** Until this step, the band stays on the home chord after a release. */
  let homeUntil = -1;
  let lastIndex = -1;
  let padChord = '';
  let padUntil = -1;
  let fillPlayed = false;
  /** Steps a chord lasts, as chosen on the last bar line. */
  let chordLength = 0;
  let previousEvent: number | null = null;

  const kind = (): 'major' | 'minor' => (mood.minor ? 'minor' : 'major');
  const scale = (): number[] => SCALE[kind()];
  const chordOf = (place: number): { root: number; tones: number[] } =>
    CHORDS[kind()][place] ?? { root: 0, tones: [0, 4, 7] };
  /** A note up the scale from the key note, by degree; five degrees make an octave. */
  const degreeNote = (degree: number): number =>
    mood.root + (scale()[((degree % 5) + 5) % 5] ?? 0) + 12 * Math.floor(degree / 5);

  const drawPhrase = (start: number, progress: number, tension: number): Phrase => {
    const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)] ?? (list[0] as T);
    const feel = mood.feel;
    const chords = [...pick(PROGRESSIONS[kind()])];
    // Nearly sorted: the phrase closes on the home chord, after the chord that leads to it.
    if (progress >= 0.7) {
      chords[2] = 3;
      chords[3] = 0;
    }
    // The arpeggio's shape: up, down, up and down, or wandering.
    const contour = Math.floor(random() * 4);
    const arpTones = Array.from({ length: 16 }, (_, i) =>
      contour === 0 ? i % 5 : contour === 1 ? 4 - (i % 5) : contour === 2 ? ([0, 1, 2, 3, 2, 1][i % 6] ?? 0) : Math.floor(random() * 5),
    );
    const density = [0.12, 0.28, 0.5, 0.8];
    const arpSteps = density.map((chance) =>
      Array.from({ length: 16 }, (_, i) => random() < chance * (i % 4 === 0 ? 1.6 : i % 2 === 0 ? 1.1 : 0.6)),
    );
    // A melody of three to five notes over two bars, wandering by small steps.
    const count = 3 + Math.floor(random() * 3);
    const slots = new Set<number>([0]);
    while (slots.size < count) slots.add(2 * Math.floor(random() * 14));
    let degree = pick([0, 2, 4, 5]);
    const motif = [...slots]
      .sort((a, b) => a - b)
      .map((at) => {
        const note = { at, degree };
        degree = Math.min(8, Math.max(0, degree + pick([-2, -1, 1, 1, 2])));
        return note;
      });
    return {
      start,
      bars: tension > 0.5 || random() < 0.5 ? 4 : 8,
      chords,
      kick: feel.kick.map((p) => vary(p, random)),
      snare: feel.snare.map((p) => vary(p, random)),
      hat: feel.hat.map((p) => vary(p, random)),
      bass: feel.bass.map((p) => vary(p, random)),
      pickup: random() < 0.5 ? pick([14, 15, 7]) : null,
      fill: pick<Fill>(['roll', 'toms', 'gap', 'lift']),
      breakdown: tension < 0.5 && random() < 0.22,
      arpTones,
      arpSteps,
      motif,
    };
  };

  // --- Voices of the band ---

  const kick = (at: number, loud: number): void => {
    tone('sine', 130, at, 0.22, struck(at, loud, 0.22, direct), 42);
  };

  const snare = (at: number, loud: number): void => {
    hiss(at, 0.13, filter('bandpass', 1900, struck(at, loud, 0.13, shade, 0.5), 0.7));
    if (loud > 0.08) tone('triangle', 190, at, 0.09, struck(at, loud * 0.75, 0.09, shade), 120);
  };

  const hat = (at: number, loud: number, open: boolean): void => {
    const length = open ? 0.16 : 0.045;
    hiss(at, length, filter('highpass', open ? 6500 : 7500, struck(at, loud, length, shade)));
  };

  const crash = (at: number, loud: number): void => {
    hiss(at, 1.1, filter('highpass', 5200, struck(at, loud, 1.1, shade, 0.8)));
  };

  const tom = (note: number, at: number, loud: number): void => {
    tone('sine', hertz(note), at, 0.2, struck(at, loud, 0.2, direct, 0.3), hertz(note) * 0.7);
  };

  const bass = (note: number, at: number, length: number, loud: number): void => {
    tone('sine', hertz(note), at, length, struck(at, loud, length, direct));
    tone('triangle', hertz(note), at, length, filter('lowpass', 420 + loud * 600, struck(at, loud * 0.4, length, direct)));
  };

  /** A held chord; tense chords are shorter, closer and plainer. */
  const pad = (notes: number[], at: number, length: number, loud: number, bright: number, rich: boolean): void => {
    const gain = swell(at, loud, Math.min(0.5, length * 0.4), length + 0.4, shade, 0.6);
    const warm = filter('lowpass', bright, gain);
    for (const note of notes) {
      for (const drift of rich ? [-6, 6] : [0]) {
        tone(mood.feel.pad, hertz(note), at, length + 0.4, warm).detune.value = drift;
      }
    }
  };

  const arp = (note: number, at: number, length: number, loud: number): void => {
    const body = filter('lowpass', Math.min(hertz(note) * 6, 9000), struck(at, loud, length, shade, 0.5));
    tone(mood.feel.arp, hertz(note), at, length, body);
  };

  /** The melody: a soft whistle that swells in, far away in the echo. */
  const lead = (note: number, at: number, length: number, loud: number): void => {
    tone('sine', hertz(note), at, length, swell(at, loud, 0.04, length, shade, 0.8));
  };

  // --- What to play on each step ---

  /** Where the phrase stands: the bar in it, and the chord of this step. */
  const harmony = (index: number, h: number): { bar: number; chord: { root: number; tones: number[] }; chordKey: string; segment: number } => {
    const current = phrase as Phrase;
    const bar = Math.floor((index - current.start) / 16);
    if (index < homeUntil) return { bar, chord: chordOf(0), chordKey: 'home', segment: homeUntil - index };
    // Calm: a chord lasts two bars; moving: one bar; tense: half a bar, twice as fast. Chosen
    // on the bar line only, so that a tension hovering at a threshold does not restrike chords.
    if (index % 16 === 0 || chordLength === 0) chordLength = h < 0.3 ? 32 : h < 0.7 ? 16 : 8;
    const length = chordLength;
    const into = index - current.start;
    const slot = Math.floor(into / length);
    const place = current.chords[slot % 4] ?? 0;
    return { bar, chord: chordOf(place), chordKey: `${place}:${slot}:${length}`, segment: length - (into % length) };
  };

  /** One step of a pattern: its mark at this place of the bar. */
  const at16 = (pattern: string | undefined, place: number): string => pattern?.[place] ?? '.';

  return {
    get heat() {
      return heat;
    },

    release() {
      releasePending = true;
    },

    setMood(next, seed) {
      mood = next;
      random = generator(seed);
      phrase = null;
      padUntil = -1;
      padChord = '';
      homeUntil = -1;
    },

    play({ index, seconds, progress, tension, eventIn }, at) {
      // A new level counts its steps from the start again: the band starts afresh too.
      if (index <= lastIndex - 1 || !phrase) {
        phrase = null;
        padUntil = -1;
        padChord = '';
        homeUntil = -1;
        heat = tension;
        peak = tension;
        relief = 0;
        releasePending = false;
        previousEvent = null;
      }
      lastIndex = index;

      // Tension as heard: rises within a bar, relaxes over three or four. A sharp fall of the
      // input (against its recent peak, which itself fades) is a release in itself.
      if (tension > heat) heat += (tension - heat) * 0.22;
      else heat += (tension - heat) * 0.035;
      peak = Math.max(tension, peak * 0.96);
      if (peak - tension > 0.25) {
        releasePending = true;
        peak = tension;
      }
      relief *= 0.94;
      const p = progress;
      const place = index % 16;

      if (!phrase || index >= phrase.start + phrase.bars * 16) {
        phrase = drawPhrase(index - place, p, Math.max(0, heat - relief));
        fillPlayed = false;
      }

      // The release: on the next beat, home chord, low key note, a cymbal, and room to breathe.
      // The phrase after it starts on the bar after next.
      let releasing = false;
      if (releasePending && place % 4 === 0) {
        releasePending = false;
        releasing = true;
        relief = Math.min(0.45, heat * 0.6 + 0.15);
        homeUntil = index - place + 32;
        phrase = { ...phrase, start: homeUntil, bars: 0 };
      }
      const h = Math.max(0, heat - relief);
      const current = phrase;
      const feel = mood.feel;
      const late = place % 2 === 1 ? feel.swing * seconds : 0;
      const when = at + late;

      // How busy the band is: tension drives it, progress fills it in.
      const busy = Math.min(1, Math.max(h, 0.8 * p));
      let level = busy < 0.18 ? 0 : busy < 0.42 ? 1 : busy < 0.7 ? 2 : 3;
      const { bar, chord, chordKey, segment } = harmony(index, h);
      const lastBar = bar >= 0 && bar === current.bars - 1;
      if (current.breakdown && bar < 2) level = Math.max(0, level - 1);

      shade.frequency.setTargetAtTime(1300 * 2 ** (h * 2.5 + p * 0.6), at, seconds * 2);

      // A machine event coming: a rising noise, a roll that speeds up and a climb up the scale,
      // landing when it happens. One step before, the drums hold their breath.
      const counting = eventIn !== null && eventIn > 0 && eventIn <= 12;
      const breath = eventIn === 1;
      const landing = eventIn === 0 || (previousEvent === 1 && eventIn !== 1 && eventIn !== 0);
      previousEvent = eventIn;
      if (counting) {
        const k = 1 - (eventIn - 1) / 12;
        const next = Math.min(1, k + 1 / 12);
        const sweep = filter('bandpass', 500 * 2 ** (k * 3.5), direct, 2.5);
        sweep.frequency.setValueAtTime(500 * 2 ** (k * 3.5), at);
        sweep.frequency.linearRampToValueAtTime(500 * 2 ** (next * 3.5), at + seconds);
        const rise = voices.context.createGain();
        rise.gain.setValueAtTime(0.02 + 0.16 * k * k, at);
        rise.gain.linearRampToValueAtTime(0.02 + 0.16 * next * next, at + seconds);
        rise.gain.linearRampToValueAtTime(0, at + seconds * 1.25);
        rise.connect(sweep);
        hiss(at, seconds * 1.25, rise);
        const rolling = eventIn <= 4 || (eventIn <= 8 && eventIn % 2 === 0);
        if (rolling) snare(at, 0.05 + 0.1 * k);
        if (eventIn <= 6) {
          const rung = 6 - eventIn;
          const note = degreeNote(rung) + 12;
          tone('square', hertz(note), at, seconds * 0.9, filter('lowpass', 2400, struck(at, 0.035 + 0.02 * k, seconds * 0.9, shade, 0.4)));
        }
      }
      if (landing) {
        tone('sine', 90, at, 0.45, struck(at, 0.5, 0.45, direct), 34);
        crash(at, 0.07);
      }

      const drums = !breath && !landing;
      const filling = lastBar && level >= 1 && place >= (level >= 3 ? 8 : 12) && !counting;

      // --- Held chord ---
      if (chordKey !== padChord || index >= padUntil || releasing) {
        const steps = releasing ? 32 : segment;
        const base = mood.root - 12 + chord.root;
        const tones = chord.tones;
        const tense = h >= 0.6 && !releasing;
        // Calm: spread wide, the root low and two colors an octave up, with air between;
        // tense: close and high. Three notes either way, to keep the nodes down.
        const notes = tense
          ? tones.slice(0, 3).map((t) => base + 12 + (t % 12))
          : [base, base + (tones[1] ?? 7) + 12, base + (tones[3] ?? tones[2] ?? 7) + 12];
        // Calm chords stay in the background; tense ones push forward.
        const loud = releasing ? 0.026 : (tense ? 0.032 : 0.016) + 0.012 * p + 0.02 * h;
        const bright = releasing ? 3200 : 700 + 2600 * h + 900 * p;
        pad(notes, at, steps * seconds, loud, bright, !tense);
        padChord = chordKey;
        padUntil = index + steps;
      }

      // --- Bass ---
      const bassRoot = mood.root - 24 + chord.root;
      const pedal = h >= 0.6 && index >= homeUntil ? mood.root - 24 + feel.pedal : bassRoot;
      const bassMark = at16(current.bass[level], place);
      if (releasing) bass(mood.root - 24, at, seconds * 8, 0.11);
      else if (bassMark !== '.' && (drums || place === 0)) {
        let gap = 1;
        while (gap < 16 - place && at16(current.bass[level], place + gap) === '.') gap++;
        const octave = level === 3 && h > 0.8 && place % 4 === 2 ? 12 : 0;
        const loud = (bassMark === 'g' ? 0.06 : 0.09) + 0.2 * h + 0.04 * p;
        bass(pedal + octave, when, Math.min(gap, 8) * seconds * 0.9, loud);
      } else if (place === 14 && p >= 0.5 && h < 0.6 && segment === 2 && level >= 1) {
        // Walking up to the next chord.
        bass(bassRoot + 12, when, seconds * 1.5, 0.18);
      }

      // --- Drums ---
      if (drums && !releasing) {
        const fill = filling ? current.fill : null;
        if (filling) fillPlayed = true;
        const kickMark = at16(current.kick[level], place);
        if (fill === 'gap' && place >= 14) {
          // Silence before the next phrase.
        } else {
          // A soft heartbeat when calm, a hard one when tense.
          if (kickMark !== '.') kick(when, (kickMark === 'g' ? 0.6 : 1) * (0.2 + 0.1 * p + 0.18 * h));
          else if (bar % 2 === 1 && current.pickup === place && level >= 1) kick(when, 0.16 + 0.12 * h);
          const snareMark = at16(current.snare[level], place);
          if (fill === 'roll') snare(when, 0.05 + 0.03 * (place - 8));
          else if (fill === 'toms' && place % 2 === 0) tom(mood.root - 12 + (chord.tones[(15 - place) % 4] ?? 0), when, 0.3);
          else if (snareMark !== '.') snare(when, snareMark === 'g' ? 0.05 : 0.13 + 0.05 * h);
          let hatMark = at16(current.hat[level], place);
          // Tense: the hats tick every sixteenth whatever the pattern says.
          if (h >= 0.8 && hatMark === '.') hatMark = 'g';
          if (fill === 'lift' && place % 2 === 1) hatMark = 'o';
          const accent = 1 + 0.6 * h;
          if (hatMark !== '.') hat(when, (hatMark === 'g' ? 0.025 : hatMark === 'o' ? 0.05 : 0.06) * accent, hatMark === 'o');
        }
      }
      // A cymbal opens the phrase after a fill.
      if ((place === 0 && bar === 0 && fillPlayed && level >= 2) || releasing) {
        crash(at, releasing ? 0.06 : 0.045);
        if (releasing) kick(at, 0.4);
        fillPlayed = false;
      }

      // --- Arpeggio: once the level is under way or the tension calls for it ---
      if ((p >= 0.45 || h >= 0.35) && !releasing && !breath) {
        const dense = h >= 0.75;
        if (dense || current.arpSteps[level]?.[place]) {
          const turn = bar % 2 === 1 ? 1 : 0;
          const rung = current.arpTones[(place + turn) % 16] ?? 0;
          const tones = [...chord.tones, chord.tones[0] ?? 0].map((t, i) => t + (i === 4 ? 12 : 0));
          const up = 12 + (h >= 0.66 ? 12 : 0) + (p >= 0.85 && h < 0.5 ? 12 : 0);
          const note = mood.root - 12 + chord.root + (tones[rung % tones.length] ?? 0) + up;
          arp(note, when, (dense ? 1.2 : 2.2) * seconds, (dense ? 0.035 : 0.05) + 0.02 * p);
        }
      }

      // --- Melody: only while things are calm enough to listen ---
      if (h < 0.55 && !counting && !releasing) {
        const pair = Math.floor(bar / 2);
        // Calm and early: the melody leaves every third pair of bars empty.
        const silent = pair === 2 && p < 0.5 && h < 0.25;
        const into = (index - current.start) % 32;
        const motif = current.motif;
        const n = motif.findIndex((note) => note.at === into);
        const note = motif[n];
        if (note && !silent) {
          let degree = note.degree + (pair === 1 ? 1 : 0);
          // The last pair answers by coming home.
          if (pair === current.bars / 2 - 1 && n === motif.length - 1) degree = 5;
          const nextAt = motif[n + 1]?.at ?? 32;
          const length = Math.min((nextAt - into) * seconds, 1.4);
          const loud = (0.05 + 0.05 * p) * (1 - h);
          lead(degreeNote(degree) + 12, when, length, loud);
          if (p >= 0.75 && degreeNote(degree) + 24 <= 96) lead(degreeNote(degree) + 24, when, length, loud * 0.4);
        }
      }
    },
  };
}
