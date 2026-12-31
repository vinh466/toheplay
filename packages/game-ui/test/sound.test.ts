import { describe, expect, it } from 'vitest';
import { createSound } from '../src/sound.ts';
import { noteFrequency, type SoundName, voice } from '../src/tones.ts';

const NAMES: SoundName[] = ['click', 'pop', 'drop', 'merge', 'combo', 'levelUp', 'error', 'fanfare'];

/** An audio context that records the oscillators it starts. */
function fakeAudio(state: AudioContextState = 'suspended') {
  const started: { type: string; frequency: number }[] = [];
  const param = () => ({
    value: 0,
    setValueAtTime(v: number) {
      this.value = v;
    },
    exponentialRampToValueAtTime() {},
    setTargetAtTime(v: number) {
      this.value = v;
    },
  });
  const node = () => ({ connect: (next: unknown) => next ?? node() });
  const context = {
    state,
    currentTime: 0,
    sampleRate: 48000,
    destination: {},
    resumed: 0,
    resume() {
      context.resumed++;
      context.state = 'running';
      return Promise.resolve();
    },
    createGain: () => ({ ...node(), gain: param() }),
    createBuffer: () => ({}),
    createBufferSource: () => ({ ...node(), buffer: null, start() {} }),
    createOscillator() {
      const osc = {
        ...node(),
        type: 'sine',
        frequency: param(),
        start() {
          started.push({ type: osc.type, frequency: osc.frequency.value });
        },
        stop() {},
      };
      return osc;
    },
  };
  return { context, started };
}

function listeners(): Pick<Window, 'addEventListener'> & { added: string[]; fire(): void } {
  const added: string[] = [];
  const handlers: (() => void)[] = [];
  return {
    added,
    fire: () => {
      for (const handler of handlers) handler();
    },
    addEventListener(type: string, handler: EventListenerOrEventListenerObject) {
      added.push(type);
      handlers.push(() =>
        typeof handler === 'function' ? handler(new Event(type)) : handler.handleEvent(new Event(type)),
      );
    },
  };
}

describe('noteFrequency', () => {
  it('starts at C4 and climbs a pentatonic scale, an octave every five steps', () => {
    expect(noteFrequency(0)).toBeCloseTo(261.63, 2);
    expect(noteFrequency(5)).toBeCloseTo(523.26, 1);
    for (let i = 1; i <= 24; i++) expect(noteFrequency(i)).toBeGreaterThan(noteFrequency(i - 1));
  });

  it('clamps outside 0…24', () => {
    expect(noteFrequency(-3)).toBe(noteFrequency(0));
    expect(noteFrequency(99)).toBe(noteFrequency(24));
  });
});

describe('voice', () => {
  it.each(NAMES)('%s has audible, short tones', (name) => {
    const tones = voice(name, 3);
    expect(tones.length).toBeGreaterThan(0);
    for (const tone of tones) {
      expect(tone.frequency).toBeGreaterThan(20);
      expect(tone.duration).toBeGreaterThan(0);
      expect(tone.duration).toBeLessThanOrEqual(1);
      expect(tone.gain).toBeGreaterThan(0);
      expect(tone.gain).toBeLessThanOrEqual(0.5);
    }
  });

  it('a merge sounds higher for a bigger step', () => {
    expect(voice('merge', 6)[0]?.frequency).toBeGreaterThan(voice('merge', 2)[0]?.frequency ?? 0);
  });
});

describe('createSound', () => {
  it('starts the context on a tap, not before', () => {
    const { context } = fakeAudio();
    let made = 0;
    const target = listeners();
    createSound({
      target,
      createContext: () => {
        made++;
        return context as unknown as AudioContext;
      },
    });
    expect(made).toBe(0);
    expect(target.added).toEqual(['online', 'pointerup', 'touchend', 'click', 'keydown']);
    target.fire();
    expect(made).toBe(1);
    expect(context.resumed).toBe(1);
  });

  it("leaves the audio alone while muted: on iOS it would pause the player's music", () => {
    let made = 0;
    const target = listeners();
    const sound = createSound({
      muted: true,
      target,
      createContext: () => {
        made++;
        return fakeAudio().context as unknown as AudioContext;
      },
    });
    target.fire();
    expect(made).toBe(0);
    sound.setMuted(false);
    target.fire();
    expect(made).toBe(1);
  });

  it('plays the tones of a sound', () => {
    const { context, started } = fakeAudio('running');
    const sound = createSound({ target: listeners(), createContext: () => context as unknown as AudioContext });
    sound.play('combo', 2);
    expect(started).toHaveLength(voice('combo', 2).length);
  });

  it('plays nothing while muted, and again once unmuted', () => {
    const { context, started } = fakeAudio('running');
    const sound = createSound({
      muted: true,
      target: listeners(),
      createContext: () => context as unknown as AudioContext,
    });
    expect(sound.muted).toBe(true);
    sound.play('pop');
    expect(started).toHaveLength(0);
    sound.setMuted(false);
    sound.play('pop');
    expect(started).toHaveLength(1);
  });

  it('is silent, not broken, without Web Audio', () => {
    const sound = createSound({ target: listeners() });
    expect(() => sound.play('fanfare')).not.toThrow();
  });
});
