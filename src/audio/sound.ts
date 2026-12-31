// The belt is a music loop. Every step of the simulation is a sixteenth note: the band plays
// along (see music.ts), urgent when the game is close to being lost, fuller as the level gets
// sorted, and each block is a note of its color, heard when it passes a reading head, when it
// is picked and when it lands. Everything is synthesized: nothing to download, nothing to license.

import { createBand, MOODS, SCALE, type Mood } from './music';
import { createVoices, hertz } from './voices';

/** One-off sounds that are not about a block. */
export type Effect = 'tap' | 'refuse' | 'reverse' | 'bridgeClose' | 'bridgeOpen' | 'unlock' | 'dump' | 'win' | 'lose';

/** What the music needs to know about one step of the belt. */
export interface Step {
  /** Steps since the level started: sixteen to a bar. */
  index: number;
  /** How long a step lasts, in seconds, at the current pace. */
  seconds: number;
  /** How much of the level is sorted, 0 to 1: the band fills in as it rises. */
  progress: number;
  /** A block is on its last lap. */
  alarm: boolean;
  /** Blocks passing a reading head on this step: their color, and which head (0 or 1). */
  notes: { color: number; head: number }[];
  /** Seconds from now at which the step is heard: several steps may be worked out at once. */
  delay: number;
  /** How close the game is to being lost, 0 to 1 (`tensionOf`): the band gets urgent as it rises. 0 when absent. */
  tension?: number;
  /** Belt steps until the next machine event, if one is announced: the band builds up to it. */
  eventIn?: number | null;
}

/** A number the scheduling can rely on: finite, and within bounds. */
const bounded = (value: number | undefined, low: number, high: number, otherwise: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(value, low), high) : otherwise;

// ---------------------------------------------------------------------------------------------
// The instrument
// ---------------------------------------------------------------------------------------------

/**
 * Everything that makes sound, on any audio context, at the times its caller gives: the live
 * game plays it as it goes, and it can just as well be rendered ahead of time to be checked.
 */
export interface Instrument {
  readonly analyser: AnalyserNode;
  setMood(mood: number): void;
  setMusic(on: boolean): void;
  step(step: Step, at: number): void;
  effect(name: Effect, at: number): void;
  /** A block picked, or a block landing in the place of that number in its container. */
  block(what: 'pick' | 'sort', color: number, at: number, place?: number): void;
  /** A container completed with blocks of that color: a fanfare, and the music resolves. */
  complete(color: number, at: number): void;
  /** The tension as the music hears it, smoothed: for checks. */
  readonly heat: number;
}

export function createInstrument(context: BaseAudioContext, destination: AudioNode = context.destination): Instrument {
  // Voices go to the band or to the effects, both to the master; a part of each also goes
  // through an echo and a room, for depth.
  const master = context.createGain();
  master.gain.value = 0.85;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -16;
  limiter.knee.value = 12;
  limiter.ratio.value = 5;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.18;
  const analyser = context.createAnalyser();
  analyser.fftSize = 128;
  analyser.smoothingTimeConstant = 0.78;
  master.connect(limiter).connect(analyser).connect(destination);

  const band = context.createGain();
  const effects = context.createGain();
  band.connect(master);
  effects.connect(master);

  const echo = context.createDelay(1);
  echo.delayTime.value = 0.45;
  const echoBack = context.createGain();
  echoBack.gain.value = 0.32;
  const echoTone = context.createBiquadFilter();
  echoTone.type = 'lowpass';
  echoTone.frequency.value = 2400;
  echo.connect(echoTone).connect(echoBack).connect(echo);
  const echoOut = context.createGain();
  echoOut.gain.value = 0.3;
  echo.connect(echoOut).connect(master);

  const room = context.createConvolver();
  room.buffer = roomSound(context);
  const roomOut = context.createGain();
  roomOut.gain.value = 0.34;
  room.connect(roomOut).connect(master);

  /** What is sent on to the echo and the room. */
  const send = context.createGain();
  send.connect(echo);
  send.connect(room);

  const voices = createVoices(context, send);
  const { struck, tone, hiss, filter } = voices;
  const music = createBand(voices, band);

  let mood = MOODS[0] as Mood;
  let moods = 0;
  let playing = true;

  const scale = (): number[] => (mood.minor ? SCALE.minor : SCALE.major);
  /** The note of a color: up the five-note scale, into the next octave past the fifth color. */
  const noteOf = (color: number): number => {
    const degree = ((color % 8) + 8) % 8;
    return mood.root + (scale()[degree % 5] ?? 0) + 12 * Math.floor(degree / 5);
  };

  // --- Voices of the effects ---

  /** A plucked string: what a block sounds like on the belt. */
  const pluck = (note: number, at: number, loud: number, out: AudioNode, length = 0.5): void => {
    const frequency = hertz(note);
    const body = filter('lowpass', Math.min(frequency * 5, 9000), struck(at, loud, length, out, 0.5));
    tone('triangle', frequency, at, length, body);
    tone('sine', frequency * 2, at, length * 0.6, struck(at, loud * 0.35, length * 0.6, out));
  };

  /** A small bell: a block landing where it belongs. */
  const bell = (note: number, at: number, loud: number, out: AudioNode, length = 0.9): void => {
    const frequency = hertz(note);
    tone('sine', frequency, at, length, struck(at, loud, length, out, 0.7));
    tone('sine', frequency * 2.76, at, length * 0.35, struck(at, loud * 0.4, length * 0.35, out, 0.4));
    tone('sine', frequency * 5.4, at, length * 0.15, struck(at, loud * 0.2, length * 0.15, out));
  };

  /** A soft held chord: the win's home chord. */
  const pad = (notes: number[], at: number, length: number): void => {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.05, at + Math.min(0.5, length * 0.4));
    gain.gain.setValueAtTime(0.05, at + length * 0.8);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length + 0.5);
    const warm = filter('lowpass', 1100, gain);
    gain.connect(band);
    const share = context.createGain();
    share.gain.value = 0.6;
    gain.connect(share).connect(send);
    for (const note of notes) {
      for (const drift of [-5, 6]) {
        const oscillator = context.createOscillator();
        oscillator.type = 'sawtooth';
        oscillator.frequency.value = hertz(note);
        oscillator.detune.value = drift;
        oscillator.connect(warm);
        oscillator.start(at);
        oscillator.stop(at + length + 0.6);
      }
    }
  };

  const kick = (at: number): void => void tone('sine', 130, at, 0.22, struck(at, 0.55, 0.22, band), 42);

  /** Air rushing past: the belt changing its mind. */
  const whoosh = (at: number, length: number, from: number, to: number, loud: number): void => {
    const sweep = filter('bandpass', from, struck(at, loud, length, effects, 0.6), 2.2);
    sweep.frequency.setValueAtTime(from, at);
    sweep.frequency.exponentialRampToValueAtTime(to, at + length);
    hiss(at, length, sweep);
  };

  const thud = (at: number, loud: number): void => void tone('sine', 110, at, 0.16, struck(at, loud, 0.16, effects), 48);

  return {
    analyser,

    get heat() {
      return music.heat;
    },

    setMood(index) {
      const place = ((index % MOODS.length) + MOODS.length) % MOODS.length;
      mood = MOODS[place] ?? mood;
      // Each stage in its own key and its own way of playing, and fresh phrases each time.
      music.setMood(mood, 1 + place * 7919 + 104729 * moods++);
    },

    setMusic(on) {
      playing = on;
    },

    step({ index, seconds, progress, alarm, notes, tension, eventIn }, at) {
      const when = bounded(at, 0, Infinity, 0);
      const pace = bounded(seconds, 0.02, 2, 0.125);
      const place = ((index % 16) + 16) % 16;
      // The echo answers three steps later, whatever the pace.
      echo.delayTime.setTargetAtTime(Math.min(Math.max(pace * 3, 0.05), 0.95), when, 0.05);

      if (playing) {
        music.play(
          {
            index,
            seconds: pace,
            progress: bounded(progress, 0, 1, 0),
            tension: bounded(tension, 0, 1, 0),
            eventIn: typeof eventIn === 'number' && Number.isFinite(eventIn) ? Math.max(0, Math.round(eventIn)) : null,
          },
          when,
        );
      }
      // A block on its last lap: a clock ticking, sound on or music off.
      if (alarm && place % 2 === 0) {
        tone('square', place % 4 === 0 ? 1568 : 1175, when, 0.04, struck(when, 0.05, 0.04, effects));
      }
      // The blocks under the reading heads: the second head plays an octave up, and softer.
      for (const { color, head } of notes) {
        if (color < 0) bell(mood.root + 24, when, 0.08, effects, 0.5);
        else pluck(noteOf(color) + 12 * head, when, head === 0 ? 0.2 : 0.13, effects);
      }
    },

    block(what, color, at, place = 0) {
      if (what === 'pick') {
        pluck(noteOf(color) - 12, at, 0.24, effects, 0.3);
        hiss(at, 0.03, filter('highpass', 3000, struck(at, 0.07, 0.03, effects)));
        return;
      }
      bell(noteOf(color) + 12, at, Math.min(0.2 + place * 0.02, 0.3), effects);
    },

    complete(color, at) {
      // The color's note, then up its scale: a small fanfare.
      const steps = scale();
      const degree = ((color % 8) + 8) % 8;
      [0, 2, 4, 5].forEach((up, i) => {
        const rung = (degree % 5) + up;
        const note = mood.root + (steps[rung % 5] ?? 0) + 12 * (Math.floor(degree / 5) + Math.floor(rung / 5));
        bell(note + 12, at + i * 0.075, 0.2, effects, 1.2);
      });
      hiss(at, 0.5, filter('highpass', 6000, struck(at, 0.05, 0.5, effects, 0.8)));
      // And the band answers it: home chord on the next beat.
      if (playing) music.release();
    },

    effect(name, at) {
      const root = mood.root;
      switch (name) {
        case 'tap':
          tone('sine', 880, at, 0.05, struck(at, 0.12, 0.05, effects));
          break;
        case 'refuse':
          tone('square', 98, at, 0.12, filter('lowpass', 500, struck(at, 0.2, 0.12, effects)));
          thud(at, 0.2);
          break;
        case 'reverse':
          // A record pulled backwards.
          whoosh(at, 0.42, 300, 3800, 0.3);
          tone('sawtooth', hertz(root - 12), at, 0.4, filter('lowpass', 1400, struck(at, 0.14, 0.4, effects, 0.5)), hertz(root));
          thud(at + 0.36, 0.3);
          break;
        case 'bridgeClose':
          thud(at, 0.4);
          pluck(root - 12, at, 0.2, effects, 0.3);
          pluck(root - 5, at + 0.09, 0.22, effects, 0.4);
          hiss(at, 0.06, filter('bandpass', 2500, struck(at, 0.14, 0.06, effects)));
          break;
        case 'bridgeOpen':
          thud(at, 0.3);
          pluck(root - 5, at, 0.2, effects, 0.3);
          pluck(root - 12, at + 0.09, 0.22, effects, 0.4);
          whoosh(at, 0.2, 2400, 700, 0.12);
          break;
        case 'unlock':
          [0, 7, 12, 19].forEach((up, i) => {
            const frequency = hertz(root + 12 + up);
            const when = at + i * 0.06;
            tone('sine', frequency, when, 0.7, struck(when, 0.16, 0.7, effects, 0.8));
            tone('sine', frequency * 3.5, when, 0.2, struck(when, 0.08, 0.2, effects, 0.5));
          });
          break;
        case 'dump':
          thud(at, 0.4);
          [4, 3, 2, 1, 0].forEach((degree, i) => pluck(root + (scale()[degree] ?? 0), at + i * 0.055, 0.16, effects, 0.25));
          whoosh(at, 0.35, 2000, 250, 0.2);
          break;
        case 'win': {
          // The home chord, held, and a run up two octaves of the scale.
          const third = mood.minor ? 3 : 4;
          pad([root - 12, root - 5, root + third, root + 7], at, 2.4);
          const run = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10];
          run.forEach((rung, i) => {
            const note = root + (scale()[rung % 5] ?? 0) + 12 * Math.floor(rung / 5);
            bell(note + 12, at + i * 0.085, 0.2, effects, 1.6);
          });
          kick(at);
          hiss(at, 1.4, filter('highpass', 5000, struck(at, 0.08, 1.4, effects, 0.9)));
          break;
        }
        case 'lose': {
          // The record slowing to a stop.
          const closing = filter('lowpass', 1800, struck(at, 0.22, 1.1, effects, 0.5));
          closing.frequency.setValueAtTime(1800, at);
          closing.frequency.exponentialRampToValueAtTime(140, at + 1.1);
          for (const up of [0, mood.minor ? 3 : 4, 7]) tone('sawtooth', hertz(root - 12 + up), at, 1.1, closing, hertz(root - 31 + up));
          thud(at + 0.05, 0.4);
          break;
        }
      }
    },
  };
}

/** The sound of a room, to give notes a tail: noise dying away. */
function roomSound(context: BaseAudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate * 2.2);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.6;
  }
  return buffer;
}

// ---------------------------------------------------------------------------------------------
// The live sound of the game
// ---------------------------------------------------------------------------------------------

export interface Sound {
  /** Plays a one-off sound. Silent when muted. */
  play(name: Effect): void;
  /** A block picked, or landing in the place of that number in its container. */
  block(what: 'pick' | 'sort', color: number, place?: number): void;
  /** A container completed with blocks of that color. */
  complete(color: number): void;
  /** One step of the belt: the music moves on by a sixteenth note. */
  step(step: Step): void;
  /** The key the music plays in, by number: each stage has its own. */
  setMood(mood: number): void;
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  readonly music: boolean;
  setMusic(on: boolean): void;
  /** How loud the sound is right now, by pitch, low first; null when nothing can be heard. */
  spectrum(): Uint8Array | null;
}

/**
 * Browsers only allow sound after the player has touched the page, so the audio context is
 * created by the first sound that follows a tap, never by the music on its own.
 */
export function createSound(startMuted: boolean, startMusic: boolean): Sound {
  let context: AudioContext | null = null;
  let instrument: Instrument | null = null;
  let muted = startMuted;
  let music = startMusic;
  let mood = 0;
  let heard: Uint8Array<ArrayBuffer> | null = null;

  /** The instrument, if there is one to play on; `wake` creates it, which only a tap may do. */
  const ready = (wake: boolean): { instrument: Instrument; now: number } | null => {
    if (muted) return null;
    try {
      if (!context) {
        if (!wake) return null;
        context = new AudioContext();
        instrument = createInstrument(context);
        instrument.setMood(mood);
        instrument.setMusic(music);
        heard = new Uint8Array(instrument.analyser.frequencyBinCount);
      }
      if (context.state === 'suspended') {
        if (!wake) return null;
        void context.resume();
      }
      return instrument ? { instrument, now: context.currentTime } : null;
    } catch {
      // No audio on this device: the game is fully playable without it.
      return null;
    }
  };

  /** Plays something, never letting a failure of the sound reach the game. */
  const safely = (wake: boolean, run: (instrument: Instrument, now: number) => void): void => {
    const live = ready(wake);
    if (!live) return;
    try {
      run(live.instrument, live.now + 0.012);
    } catch {
      // A sound that cannot be made is a sound not heard, no more.
    }
  };

  return {
    play: (name) => safely(true, (i, now) => i.effect(name, now)),
    block: (what, color, place) => safely(what === 'pick', (i, now) => i.block(what, color, now, place)),
    complete: (color) => safely(false, (i, now) => i.complete(color, now)),
    step: (step) => safely(false, (i, now) => i.step(step, now + step.delay)),
    setMood(next) {
      mood = next;
      instrument?.setMood(next);
    },
    get muted() {
      return muted;
    },
    setMuted(next) {
      muted = next;
      // Silence at once, rather than letting the last bar ring out.
      if (context) void (next ? context.suspend() : context.resume());
    },
    get music() {
      return music;
    },
    setMusic(on) {
      music = on;
      instrument?.setMusic(on);
    },
    spectrum() {
      if (muted || !instrument || !heard || context?.state !== 'running') return null;
      instrument.analyser.getByteFrequencyData(heard);
      return heard;
    },
  };
}
