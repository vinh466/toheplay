// Synthesised sounds (Web Audio), from v1's kit (its packages/game-kit/src/sfx.ts): no files to download, licence or
// cache, and a pitch can follow the game (a bigger merge sounds higher). The audio context starts on a tap or a key,
// as iOS requires. A game follows the hub's sound setting: `setMuted(session.muted)`, then on each `onSettings`.

export type SoundName = 'click' | 'pop' | 'drop' | 'merge' | 'combo' | 'levelUp' | 'error' | 'fanfare';

export interface Sound {
  /** `step` raises the pitch along a pentatonic scale (for example the merged value's exponent). */
  play(name: SoundName, step?: number): void;
  setMuted(muted: boolean): void;
  readonly muted: boolean;
}

const PENTATONIC = [0, 2, 4, 7, 9];
const C4 = 261.63;
const VOLUME = 0.45;

/** The frequency of the n-th note of a C-major pentatonic scale from C4, n from 0 to 24: always pleasant together. */
export function noteFrequency(step: number): number {
  const index = Math.max(0, Math.min(Math.floor(step), 24));
  const semitones = Math.floor(index / 5) * 12 + (PENTATONIC[index % 5] ?? 0);
  return C4 * 2 ** (semitones / 12);
}

export interface Tone {
  readonly type: OscillatorType;
  readonly frequency: number;
  readonly glideTo?: number;
  readonly duration: number;
  readonly gain: number;
  readonly delay?: number;
}

/** The tones of each sound: data, so a test can read them without an audio context. */
export function voice(name: SoundName, step = 0): Tone[] {
  switch (name) {
    case 'click':
      return [{ type: 'sine', frequency: 1200, duration: 0.05, gain: 0.15 }];
    case 'pop':
      return [{ type: 'sine', frequency: 700, glideTo: 1100, duration: 0.12, gain: 0.3 }];
    case 'drop':
      return [{ type: 'triangle', frequency: 240, glideTo: 140, duration: 0.11, gain: 0.35 }];
    case 'merge': {
      const f = noteFrequency(step);
      return [
        { type: 'triangle', frequency: f, duration: 0.28, gain: 0.32 },
        { type: 'sine', frequency: f * 2, duration: 0.2, gain: 0.12 },
      ];
    }
    case 'combo':
      return [0, 1, 2].map((i) => ({
        type: 'triangle',
        frequency: noteFrequency(step + i * 2),
        duration: 0.16,
        gain: 0.25,
        delay: i * 0.07,
      }));
    case 'levelUp':
      return [
        ...[0, 1, 2, 3, 4, 5].map(
          (i): Tone => ({
            type: 'triangle',
            frequency: noteFrequency(4 + i * 2),
            duration: 0.12,
            gain: 0.22,
            delay: i * 0.05,
          }),
        ),
        ...[0, 2, 4].map(
          (offset): Tone => ({
            type: 'sine',
            frequency: noteFrequency(15 + offset),
            duration: 0.6,
            gain: 0.12,
            delay: 0.32,
          }),
        ),
      ];
    case 'error':
      return [{ type: 'square', frequency: 150, glideTo: 110, duration: 0.16, gain: 0.08 }];
    case 'fanfare':
      return [0, 2, 4, 7].map((offset, i) => ({
        type: 'triangle',
        frequency: noteFrequency(5 + offset),
        duration: i === 3 ? 0.5 : 0.18,
        gain: 0.3,
        delay: i * 0.11,
      }));
  }
}

/** Events that may start the audio context. A finger counts when it lifts, not when it lands. */
const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;

export interface SoundOptions {
  /** Silent from the start: `session.muted`. */
  readonly muted?: boolean;
  /** Where the unlock listeners go. Default: `window`. */
  readonly target?: Pick<Window, 'addEventListener'>;
  /** Default: `AudioContext`, when the browser has one. */
  readonly createContext?: () => AudioContext;
}

export function createSound(options: SoundOptions = {}): Sound {
  const create = options.createContext ?? (typeof AudioContext === 'undefined' ? undefined : () => new AudioContext());
  let context: AudioContext | undefined;
  let master: GainNode | undefined;
  let muted = options.muted ?? false;

  const ensure = (): AudioContext | undefined => {
    if (!create) return undefined;
    if (!context) {
      context = create();
      master = context.createGain();
      master.gain.value = muted ? 0 : VOLUME;
      master.connect(context.destination);
    }
    // Not only 'suspended': iOS may report 'interrupted'. A refused resume is tried again on the next tap.
    if (context.state !== 'running' && context.state !== 'closed') context.resume().catch(() => undefined);
    return context;
  };

  // Started inside a user gesture, so later sounds can play from timers; the listeners stay, so a tap also brings the
  // sound back after iOS interrupted it.
  const target = options.target ?? (typeof window === 'undefined' ? undefined : window);
  const unlock = () => {
    // A muted game leaves the audio alone: on iOS, starting Web Audio pauses the player's own music.
    if (muted || context?.state === 'running') return;
    const audio = ensure();
    if (!audio) return;
    // A silent sample inside the gesture: the long-standing way to wake Web Audio on iOS.
    const blank = audio.createBufferSource();
    blank.buffer = audio.createBuffer(1, 1, audio.sampleRate);
    blank.connect(audio.destination);
    blank.start();
  };
  for (const type of UNLOCK_EVENTS) target?.addEventListener(type, unlock, { capture: true, passive: true });

  const tone = (audio: AudioContext, out: GainNode, { type, frequency, glideTo, duration, gain, delay = 0 }: Tone) => {
    const start = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const env = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, start + duration * 0.6);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env).connect(out);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  };

  return {
    play(name, step = 0) {
      if (muted) return;
      const audio = ensure();
      if (!audio || !master) return;
      for (const t of voice(name, step)) tone(audio, master, t);
    },
    setMuted(value) {
      muted = value;
      if (master && context) master.gain.setTargetAtTime(value ? 0 : VOLUME, context.currentTime, 0.02);
    },
    get muted() {
      return muted;
    },
  };
}
