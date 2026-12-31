// The few building blocks every sound is made of, shared by the effects and the band. Each
// call creates short-lived nodes that stop on their own, so nothing piles up over a level.

/** Frequency of a note given as a MIDI number. */
export const hertz = (note: number): number => 440 * 2 ** ((note - 69) / 12);

export interface Voices {
  readonly context: BaseAudioContext;
  /** A gain that rises at once and dies away: the shape of every struck or plucked sound. */
  struck(at: number, peak: number, length: number, out: AudioNode, wet?: number): GainNode;
  /** A gain that swells in and fades out: the shape of a blown or bowed sound. */
  swell(at: number, peak: number, rise: number, length: number, out: AudioNode, wet?: number): GainNode;
  tone(shape: OscillatorType, frequency: number, at: number, length: number, into: AudioNode, slideTo?: number): OscillatorNode;
  hiss(at: number, length: number, into: AudioNode): void;
  filter(type: BiquadFilterType, frequency: number, into: AudioNode, q?: number): BiquadFilterNode;
}

/**
 * The voices of one audio context. `send` leads to the echo and the room: a voice with some
 * `wet` reaches it through one shared gain per amount, rather than a gain of its own per note,
 * which sounds the same and keeps the number of nodes down.
 */
export function createVoices(context: BaseAudioContext, send: AudioNode): Voices {
  const noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const grains = noise.getChannelData(0);
  for (let i = 0; i < grains.length; i++) grains[i] = Math.random() * 2 - 1;

  const sends = new Map<number, GainNode>();
  const wetSend = (amount: number): GainNode => {
    let share = sends.get(amount);
    if (!share) {
      share = context.createGain();
      share.gain.value = amount;
      share.connect(send);
      sends.set(amount, share);
    }
    return share;
  };

  /** Gains ramp exponentially, which cannot reach or start from 0. */
  const audible = (value: number): number => Math.max(value, 0.0001);

  return {
    context,

    struck(at, peak, length, out, wet = 0) {
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(audible(peak), at + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(length, 0.01));
      gain.connect(out);
      if (wet > 0) gain.connect(wetSend(wet));
      return gain;
    },

    swell(at, peak, rise, length, out, wet = 0) {
      const gain = context.createGain();
      const top = Math.min(Math.max(rise, 0.005), length * 0.6);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(audible(peak), at + top);
      gain.gain.setValueAtTime(audible(peak), at + Math.max(length * 0.7, top));
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      gain.connect(out);
      if (wet > 0) gain.connect(wetSend(wet));
      return gain;
    },

    tone(shape, frequency, at, length, into, slideTo) {
      const oscillator = context.createOscillator();
      oscillator.type = shape;
      oscillator.frequency.setValueAtTime(frequency, at);
      if (slideTo !== undefined) oscillator.frequency.exponentialRampToValueAtTime(slideTo, at + Math.max(length, 0.01));
      oscillator.connect(into);
      oscillator.start(at);
      oscillator.stop(at + length + 0.05);
      return oscillator;
    },

    hiss(at, length, into) {
      const source = context.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      source.connect(into);
      source.start(at, Math.random() * 0.5);
      source.stop(at + length + 0.05);
    },

    filter(type, frequency, into, q = 0.8) {
      const node = context.createBiquadFilter();
      node.type = type;
      node.frequency.value = frequency;
      node.Q.value = q;
      node.connect(into);
      return node;
    },
  };
}
