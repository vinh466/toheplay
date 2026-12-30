// Synthesised sounds, from v1's kit (its packages/game-kit/src/sfx.ts): no files to download, licence or cache, and a
// pitch can follow the game (a bigger merge sounds higher).

export type SoundName = 'click' | 'pop' | 'drop' | 'merge' | 'combo' | 'levelUp' | 'error' | 'fanfare';

const PENTATONIC = [0, 2, 4, 7, 9];
const C4 = 261.63;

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

export function playTone(audio: AudioContext, out: AudioNode, tone: Tone): void {
  const { type, frequency, glideTo, duration, gain, delay = 0 } = tone;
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
}
