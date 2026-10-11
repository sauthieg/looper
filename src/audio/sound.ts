/** The sounds of the game, by what they are for. */
export type SoundName = 'pick' | 'refuse' | 'sort' | 'complete' | 'unlock' | 'dump' | 'win' | 'lose' | 'tap';

/** A note: when it starts after the sound is asked for, how long it lasts, its pitch and its loudness. */
interface Note {
  at: number;
  for: number;
  hertz: number;
  /** Pitch at the end of the note, for a slide; the same as `hertz` when left out. */
  to?: number;
  shape?: OscillatorType;
  volume?: number;
}

const note = (hertz: number, at = 0, length = 0.12, extra: Partial<Note> = {}): Note => ({ hertz, at, for: length, ...extra });

/** Every sound is a few synthesized notes: nothing to download, nothing to license. */
const SOUNDS: Record<SoundName, Note[]> = {
  tap: [note(520, 0, 0.05, { volume: 0.25 })],
  pick: [note(330, 0, 0.07, { to: 440, shape: 'triangle' })],
  refuse: [note(150, 0, 0.14, { shape: 'sawtooth', volume: 0.3 })],
  sort: [note(620, 0, 0.09, { shape: 'triangle' })],
  complete: [note(523), note(659, 0.08), note(784, 0.16, 0.22)],
  unlock: [note(392, 0, 0.1, { shape: 'square', volume: 0.25 }), note(784, 0.1, 0.2, { shape: 'square', volume: 0.25 })],
  dump: [note(440, 0, 0.3, { to: 180, shape: 'sawtooth', volume: 0.3 })],
  win: [note(523), note(659, 0.1), note(784, 0.2), note(1047, 0.3, 0.4)],
  lose: [note(330, 0, 0.2, { shape: 'triangle' }), note(247, 0.18, 0.2, { shape: 'triangle' }), note(165, 0.36, 0.45, { shape: 'triangle' })],
};

export interface Sound {
  /** Plays a sound; `pitch` shifts it, 1 being as written. Silent when muted or before the first tap. */
  play(name: SoundName, pitch?: number): void;
  readonly muted: boolean;
  setMuted(muted: boolean): void;
}

/**
 * Browsers only allow sound after the player has touched the page, so the audio context is
 * created on the first sound asked for, which always follows a tap.
 */
export function createSound(startMuted: boolean): Sound {
  let context: AudioContext | null = null;
  let muted = startMuted;

  const play = (name: SoundName, pitch = 1): void => {
    if (muted) return;
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') void context.resume();
      const now = context.currentTime;
      for (const n of SOUNDS[name]) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = now + n.at;
        oscillator.type = n.shape ?? 'sine';
        oscillator.frequency.setValueAtTime(n.hertz * pitch, start);
        if (n.to !== undefined) oscillator.frequency.exponentialRampToValueAtTime(n.to * pitch, start + n.for);
        // A quick rise and a smooth fall, so notes do not click.
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(n.volume ?? 0.4, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + n.for);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + n.for + 0.02);
      }
    } catch {
      // No audio on this device: the game is fully playable without it.
    }
  };

  return {
    play,
    get muted() {
      return muted;
    },
    setMuted(next) {
      muted = next;
    },
  };
}
