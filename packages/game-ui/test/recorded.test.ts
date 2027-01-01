// A game's recorded sounds and its music, on an audio context that only writes down what it was told.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSound, LEAD_S, MOST_VOICES } from '../src/index.ts';

interface Gain {
  value: number;
  ramps: { to: number; at: number }[];
}
interface Source {
  buffer: { file: string } | null;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  rate: number;
  startedAt: number;
  /** What `start` was told: when, from where, how long. */
  played: readonly (number | undefined)[];
  stopsAt: number | undefined;
  level: { gain: Gain } | undefined;
  onended: (() => void) | null;
}

function fakeAudio() {
  const sources: Source[] = [];
  const gain = () => {
    const param = {
      // As in a browser: 1 until it is told, and what is planned is not there yet.
      value: 1,
      ramps: [] as { to: number; at: number }[],
      setValueAtTime: (to: number, at: number) => {
        param.ramps.push({ to, at });
      },
      setTargetAtTime: (value: number) => {
        param.value = value;
      },
      linearRampToValueAtTime: (to: number, at: number) => {
        param.ramps.push({ to, at });
      },
      cancelScheduledValues: () => {
        param.ramps = [];
      },
    };
    return param;
  };
  const audio = {
    state: 'suspended' as AudioContextState,
    currentTime: 0,
    sampleRate: 48_000,
    destination: {},
    resume: async () => {
      audio.state = 'running';
    },
    // As WebKit does: it says so only once it has come to rest.
    suspend: async () => {
      await Promise.resolve();
      audio.state = 'suspended';
    },
    createGain: () => {
      const node = { gain: gain(), connect: (next: unknown) => next, disconnect() {} };
      return node;
    },
    createBuffer: () => ({ file: 'blank' }),
    createBufferSource: () => {
      const source: Source & Record<string, unknown> = {
        ...{
          buffer: null,
          loop: false,
          loopStart: 0,
          loopEnd: 0,
          rate: 1,
          startedAt: 0,
          played: [],
          stopsAt: undefined,
        },
        ...{ level: undefined, onended: null },
        playbackRate: {
          set value(rate: number) {
            source.rate = rate;
          },
        },
        connect(next: { gain: Gain }) {
          source.level = next;
          return next;
        },
        start(...played: number[]) {
          source.played = played;
          source.startedAt = audio.currentTime;
          sources.push(source);
        },
        stop(at: number) {
          source.stopsAt = at;
        },
      };
      return source;
    },
    decodeAudioData: async (bytes: ArrayBuffer) => ({ file: new TextDecoder().decode(bytes), duration: 60 }),
  };
  return {
    audio,
    /** What was started, but for the silent sample that wakes the context. */
    heard: () => sources.filter(({ buffer }) => buffer?.file !== 'blank'),
    /** Time goes on, and what has ended says so. */
    pass(seconds: number) {
      audio.currentTime += seconds;
      for (const source of sources)
        if ((source.stopsAt ?? Number.POSITIVE_INFINITY) <= audio.currentTime) source.onended?.();
    },
  };
}

const asked: string[] = [];
/** Files that do not come. */
const missing = new Set<string>();

beforeEach(() => {
  asked.length = 0;
  missing.clear();
  vi.stubGlobal('fetch', async (file: string) => {
    asked.push(file);
    return missing.has(file) ? new Response(null, { status: 404 }) : new Response(file);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** All that is under way has come. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

function open({ muted = false } = {}) {
  const fake = fakeAudio();
  let made = 0;
  const listeners = new Map<string, () => void>();
  const target = {
    addEventListener: (type: string, listener: EventListenerOrEventListenerObject) =>
      listeners.set(type, listener as () => void),
  } as Pick<Window, 'addEventListener'>;
  const sound = createSound({
    muted,
    target,
    createContext: () => {
      made += 1;
      return fake.audio as unknown as AudioContext;
    },
    recordings: {
      shot: { takes: ['shot-1', 'shot-2', 'shot-3'], most: 2, gain: 0.5, everyMs: 50 },
      many: { takes: ['many'], most: 99, everyMs: 0 },
      part: { takes: [{ file: 'many', from: 2, lasts: 0.5 }], most: 1, isKept: true },
      deep: { takes: ['many'], rate: 0.5 },
    },
    loops: { day: { file: 'day', lasts: 40 }, night: { file: 'night', lasts: 50, gain: 0.8 } },
  });
  const hears = (type: string) => () => listeners.get(type)?.();
  return { ...fake, sound, tap: hears('pointerup'), networkIsBack: hears('online'), made: () => made };
}

describe('recorded sounds', () => {
  it('are fetched after the first tap, once each, and then play at their loudness', async () => {
    const { sound, tap, heard } = open();
    sound.load(['shot']);
    await settled();
    expect(asked).toEqual([]);
    tap();
    await settled();
    expect(asked.toSorted()).toEqual(['shot-1', 'shot-2', 'shot-3']);
    sound.playRecorded('shot', { gain: 0.5, rate: 1.1 });
    expect(heard()).toHaveLength(1);
    expect(heard()[0]?.level?.gain.value).toBe(0.25);
    expect(heard()[0]?.rate).toBe(1.1);
    expect(asked).toHaveLength(3);
  });

  it('may be another one at a speed of its own', async () => {
    const { sound, tap, heard } = open();
    sound.load(['deep']);
    tap();
    await settled();
    sound.playRecorded('deep', { rate: 1.5 });
    expect(heard()[0]?.rate).toBe(0.75);
  });

  it('never play the same take twice running', async () => {
    const { sound, tap, heard, pass } = open();
    sound.load(['shot']);
    tap();
    await settled();
    for (let i = 0; i < 40; i++) {
      sound.playRecorded('shot');
      const last = heard().at(-1);
      if (last) last.stopsAt = 0;
      pass(1);
    }
    const files = heard().map(({ buffer }) => buffer?.file);
    expect(files).toHaveLength(40);
    expect(new Set(files).size).toBe(3);
    for (const [i, file] of files.entries()) if (i > 0) expect(file).not.toBe(files[i - 1]);
  });

  it('many at once are heard as a few, and two at the same moment as one', async () => {
    const { sound, tap, heard, pass } = open();
    sound.load(['shot']);
    tap();
    await settled();
    for (let i = 0; i < 10; i++) sound.playRecorded('shot');
    expect(heard()).toHaveLength(1);
    pass(0.06);
    for (let i = 0; i < 10; i++) sound.playRecorded('shot');
    pass(0.06);
    sound.playRecorded('shot');
    expect(heard(), 'its own limit').toHaveLength(2);
  });

  it('all together have a limit too: the first makes room, softly', async () => {
    const { sound, tap, heard, pass } = open();
    sound.load(['many']);
    tap();
    await settled();
    for (let i = 0; i < MOST_VOICES + 3; i++) {
      sound.playRecorded('many');
      pass(0.001);
    }
    const stopped = heard().map(({ stopsAt }) => stopsAt !== undefined);
    expect(stopped).toEqual([true, true, true, ...Array(MOST_VOICES).fill(false)]);
    expect(heard()[0]?.stopsAt).toBeGreaterThan(MOST_VOICES * 0.001);
  });

  it('are parts of a file too, and one that is kept makes no room', async () => {
    const { sound, tap, heard, pass } = open();
    sound.load(['many', 'part']);
    tap();
    await settled();
    expect(asked, 'once for both').toEqual(['many']);
    sound.playRecorded('part');
    expect(heard()[0]?.played).toEqual([0, 2, 0.5]);
    for (let i = 0; i < MOST_VOICES; i++) {
      sound.playRecorded('many');
      pass(0.001);
    }
    expect(
      heard()
        .map(({ stopsAt }) => stopsAt !== undefined)
        .slice(0, 3),
    ).toEqual([false, true, false]);
  });

  it('are silence when they do not come, and are not asked for at every shot', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    missing.add('many');
    const { sound, tap, heard } = open();
    tap();
    for (let i = 0; i < 5; i++) {
      sound.playRecorded('many');
      await settled();
    }
    expect(heard()).toEqual([]);
    expect(asked).toEqual(['many']);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('are asked for again once the network is back', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    missing.add('many');
    const { sound, tap, heard, networkIsBack } = open();
    tap();
    sound.playRecorded('many');
    await settled();
    missing.clear();
    sound.playRecorded('many');
    await settled();
    expect(asked, 'nobody told it').toEqual(['many']);
    networkIsBack();
    sound.playRecorded('many');
    await settled();
    expect(asked).toEqual(['many', 'many']);
    sound.playRecorded('many');
    expect(heard()).toHaveLength(1);
  });

  it('cost nothing while muted: no context, no file', async () => {
    const { sound, tap, heard, made } = open({ muted: true });
    sound.load(['shot']);
    sound.setMusic('day');
    tap();
    sound.playRecorded('shot');
    await settled();
    expect([made(), asked, heard()]).toEqual([0, [], []]);
    sound.setMuted(false);
    tap();
    await settled();
    expect(asked.toSorted()).toEqual(['day', 'shot-1', 'shot-2', 'shot-3']);
  });
});

describe('the music', () => {
  it('goes round between two places exactly one round apart', async () => {
    const { sound, tap, heard } = open();
    sound.setMusic('day');
    tap();
    await settled();
    expect(heard()).toHaveLength(1);
    expect(heard()[0]).toMatchObject({ loop: true, loopStart: LEAD_S, loopEnd: LEAD_S + 40 });
    expect(heard()[0]?.level?.gain.ramps.at(-1)?.to).toBe(1);
  });

  it('fades into the next, and the last one plays on until that is there', async () => {
    const { sound, tap, heard, pass } = open();
    sound.setMusic('day');
    tap();
    await settled();
    pass(10);
    sound.setMusic('night');
    expect(heard()[0]?.stopsAt).toBeUndefined();
    await settled();
    const [day, night] = heard();
    expect(night?.buffer?.file).toBe('night');
    expect(night?.level?.gain.ramps.at(-1)?.to).toBe(0.8);
    expect(day?.level?.gain.ramps.at(-1)?.to).toBe(0);
    expect(day?.stopsAt).toBe(night?.level?.gain.ramps.at(-1)?.at);
  });

  it('fades out from as loud as it had become, not from full', async () => {
    const { sound, tap, heard, pass } = open();
    sound.setMusic('night');
    tap();
    await settled();
    expect(heard()[0]?.level?.gain.value).toBe(0);
    pass(1);
    sound.setMusic(undefined);
    expect(heard()[0]?.level?.gain.ramps.map(({ to }) => to)).toEqual([expect.closeTo((0.8 * 1) / 2.5, 5), 0]);
  });

  it('is the one asked for last, however late each comes', async () => {
    const { sound, tap, heard } = open();
    tap();
    sound.setMusic('day');
    sound.setMusic('night');
    sound.setMusic('night');
    await settled();
    expect(heard().map(({ buffer }) => buffer?.file)).toEqual(['night']);
  });

  it('at no volume is not fetched, and ends when it is turned down to none', async () => {
    const { sound, tap, heard } = open();
    sound.setVolume('music', 0);
    sound.setMusic('day');
    tap();
    await settled();
    expect(asked).toEqual([]);
    sound.setVolume('music', 0.5);
    await settled();
    expect(heard()).toHaveLength(1);
    sound.setVolume('music', 0);
    expect(heard()[0]?.stopsAt).toBeGreaterThan(0);
  });

  it('that did not come without a network begins the next time it is wanted, once that is back', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    missing.add('day');
    const { sound, tap, heard, networkIsBack } = open();
    sound.setMusic('day');
    tap();
    await settled();
    missing.clear();
    networkIsBack();
    await settled();
    expect(heard()).toEqual([]);
    // A game says at every step what is to be heard.
    sound.setMusic('day');
    await settled();
    expect(heard().map(({ buffer }) => buffer?.file)).toEqual(['day']);
  });

  it('ends when it is muted, and begins again after', async () => {
    const { sound, tap, heard } = open();
    sound.setMusic('day');
    tap();
    await settled();
    sound.setMuted(true);
    expect(heard()[0]?.stopsAt).toBeGreaterThan(0);
    sound.setMuted(false);
    await settled();
    expect(heard()).toHaveLength(2);
  });
});

describe('the touch that comes first', () => {
  const touched = (hasBeenActive: boolean) => vi.stubGlobal('navigator', { userActivation: { hasBeenActive } });

  it('is enough when it turns the sound on, though it was still muted then', async () => {
    touched(true);
    const { sound, tap, heard, made } = open({ muted: true });
    sound.setMusic('day');
    tap();
    expect(made()).toBe(0);
    sound.setMuted(false);
    await settled();
    expect(heard()).toHaveLength(1);
  });

  it('is enough when it came before the sound was loaded', async () => {
    touched(true);
    const { sound, audio, heard } = open();
    sound.setMusic('day');
    await settled();
    expect(audio.state).toBe('running');
    expect(heard()).toHaveLength(1);
  });

  it('is waited for: nothing begins without one', async () => {
    touched(false);
    const { sound, made } = open({ muted: true });
    sound.setMusic('day');
    sound.setMuted(false);
    await settled();
    expect(made()).toBe(0);
  });

  it('is enough when a sound is played before any listener heard of it', async () => {
    const { sound, heard } = open();
    sound.setMusic('day');
    sound.playRecorded('many');
    await settled();
    expect(heard().map(({ buffer }) => buffer?.file)).toEqual(['day']);
  });
});

describe('a game that stands still', () => {
  it('is heard again although it went on before the sound had come to rest', async () => {
    const { sound, tap, audio } = open();
    tap();
    await settled();
    sound.setPaused(true);
    sound.setPaused(false);
    await settled();
    expect(audio.state).toBe('running');
  });

  it('is heard again when it was muted meanwhile, once the sound is on', async () => {
    const { sound, tap, audio } = open();
    tap();
    await settled();
    sound.setMuted(true);
    sound.setPaused(true);
    await settled();
    sound.setPaused(false);
    await settled();
    expect(audio.state).toBe('suspended');
    sound.setMuted(false);
    await settled();
    expect(audio.state).toBe('running');
  });

  it('has its sound stand still, a tap does not wake it, and it goes on after', async () => {
    const { sound, tap, audio, heard } = open();
    sound.load(['shot']);
    sound.setMusic('day');
    tap();
    await settled();
    sound.setPaused(true);
    await settled();
    expect(audio.state).toBe('suspended');
    tap();
    sound.play('pop');
    sound.playRecorded('shot');
    expect(audio.state).toBe('suspended');
    expect(heard()).toHaveLength(1);
    sound.setPaused(false);
    await settled();
    expect(audio.state).toBe('running');
    expect(heard()[0]?.stopsAt).toBeUndefined();
  });
});
