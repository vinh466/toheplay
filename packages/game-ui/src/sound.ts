// The sound of a game (Web Audio): the kit's own synthesised sounds, a game's recorded ones, and the music behind them.
// The audio context starts on a tap or a key, as iOS requires. A game follows the hub's sound setting:
// `setMuted(session.muted)`, then on each `onSettings`; and stands still with the game: `setPaused`.
import { type ClipFile, createClips } from './clips.ts';
import { createMusic, type Loop } from './music.ts';
import { playTone, type SoundName, voice } from './tones.ts';
import { createVoices, partOf, type Recording, type Take } from './voices.ts';

/** What has a volume of its own. */
export type SoundGroup = 'effects' | 'music';

/** `Name`: a game's recorded sounds; `LoopName`: its loops. */
export interface Sound<Name extends string = never, LoopName extends string = never> {
  /** One of the kit's own. `step` raises the pitch along a pentatonic scale (for example the merged value's exponent). */
  play(name: SoundName, step?: number): void;
  /** One of the game's recordings; `rate` 1 as recorded. Silent while it is not loaded, and loads it then. */
  playRecorded(name: Name, options?: { readonly gain?: number; readonly rate?: number }): void;
  /** So that the first one is not silent. Nothing is fetched while muted, nor before the first tap. */
  load(names: readonly Name[]): void;
  /** What plays behind everything; nothing for silence. The last one fades into it. */
  setMusic(name: LoopName | undefined): void;
  /** 0 to 1. Music at 0 is not even fetched. */
  setVolume(group: SoundGroup, volume: number): void;
  /** While the game stands still, or is out of sight: all sound stands still, and goes on where it was. */
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  readonly muted: boolean;
}

const VOLUME = 0.45;

/** Events that may start the audio context. A finger counts when it lifts, not when it lands. */
const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;

export interface SoundOptions<Name extends string = never, LoopName extends string = never> {
  /** Silent from the start: `session.muted`. */
  readonly muted?: boolean;
  readonly recordings?: Readonly<Record<Name, Recording>>;
  readonly loops?: Readonly<Record<LoopName, Loop>>;
  /** Where the unlock listeners go, and the one that hears that the network is back. Default: `window`. */
  readonly target?: Pick<Window, 'addEventListener'>;
  /** Default: `AudioContext`, when the browser has one. */
  readonly createContext?: () => AudioContext;
}

interface Desk {
  readonly audio: AudioContext;
  readonly master: GainNode;
  readonly groups: Readonly<Record<SoundGroup, GainNode>>;
}

export function createSound<Name extends string = never, LoopName extends string = never>(
  options: SoundOptions<Name, LoopName> = {},
): Sound<Name, LoopName> {
  const create = options.createContext ?? (typeof AudioContext === 'undefined' ? undefined : () => new AudioContext());
  let desk: Desk | undefined;
  let muted = options.muted ?? false;
  let paused = false;
  const volumes: Record<SoundGroup, number> = { effects: 1, music: 1 };
  const target = options.target ?? (typeof window === 'undefined' ? undefined : window);
  const clips = createClips(target);
  const voices = createVoices();
  const music = createMusic(clips);
  let wanted: LoopName | undefined;
  /** What to load, once it may be. */
  const waiting = new Set<ClipFile>();
  /** The last take of each. */
  const takes = new Map<string, number>();

  const ensure = (): Desk | undefined => {
    if (!create) return undefined;
    if (!desk) {
      const audio = create();
      const gain = (value: number, out: AudioNode) => {
        const node = audio.createGain();
        node.gain.value = value;
        node.connect(out);
        return node;
      };
      const master = gain(muted ? 0 : VOLUME, audio.destination);
      desk = { audio, master, groups: { effects: gain(volumes.effects, master), music: gain(volumes.music, master) } };
      settle();
    }
    const { audio } = desk;
    // Not only 'suspended': iOS may report 'interrupted'. A refused resume is tried again on the next tap.
    if (!paused && audio.state !== 'running' && audio.state !== 'closed') audio.resume().catch(() => undefined);
    return desk;
  };

  /** Brings what is heard in line with what is wanted. Without a context there is nothing to do yet. */
  function settle(): void {
    if (!desk) return;
    const { audio, groups } = desk;
    if (!muted) {
      for (const file of waiting) void clips.ask(audio, file);
      waiting.clear();
    }
    const isHeard = !muted && volumes.music > 0;
    music.update(audio, groups.music, isHeard && wanted !== undefined ? options.loops?.[wanted] : undefined);
  }

  // Started inside a user gesture, so later sounds can play from timers; the listeners stay, so a tap also brings the
  // sound back after iOS interrupted it.
  const wake = () => {
    // A muted game leaves the audio alone: on iOS, starting Web Audio pauses the player's own music.
    if (muted || paused || desk?.audio.state === 'running') return;
    const audio = ensure()?.audio;
    if (!audio) return;
    // A silent sample inside the gesture: the long-standing way to wake Web Audio on iOS.
    const blank = audio.createBufferSource();
    blank.buffer = audio.createBuffer(1, 1, audio.sampleRate);
    blank.connect(audio.destination);
    blank.start();
  };
  for (const type of UNLOCK_EVENTS) target?.addEventListener(type, wake, { capture: true, passive: true });

  /**
   * Without waiting for the next tap, if there was one: the tap that turns the sound on comes before it is on, and one may
   * come before this is loaded. A browser that wants a new tap gets it from the listeners.
   */
  const wakeIfTouched = () => {
    if (desk || globalThis.navigator?.userActivation?.hasBeenActive) wake();
  };
  wakeIfTouched();

  /** Soon, but not at once: a jump clicks. */
  const turn = (node: GainNode, value: number, { currentTime }: AudioContext) =>
    node.gain.setTargetAtTime(value, currentTime, 0.02);

  return {
    play(name, step = 0) {
      if (muted || paused) return;
      const open = ensure();
      if (open) for (const tone of voice(name, step)) playTone(open.audio, open.groups.effects, tone);
    },
    playRecorded(name, { gain = 1, rate = 1 } = {}) {
      const recording = options.recordings?.[name];
      if (muted || paused || volumes.effects === 0 || !recording) return;
      const open = ensure();
      if (!open || !voices.mayPlay(open.audio, name, recording)) return;
      const all = recording.takes;
      const last = takes.get(name);
      // Any but the last one. Only a sound: nothing of the game hangs on this chance.
      const take =
        last === undefined || all.length === 1
          ? Math.floor(Math.random() * all.length)
          : (last + 1 + Math.floor(Math.random() * (all.length - 1))) % all.length;
      const { file, from, lasts } = partOf(all[take] as Take);
      const clip = clips.get(file);
      if (!clip) {
        void clips.ask(open.audio, file);
        return;
      }
      takes.set(name, take);
      voices.play(open.audio, open.groups.effects, name, {
        clip,
        from,
        lasts,
        gain: gain * (recording.gain ?? 1),
        rate: rate * (recording.rate ?? 1),
        isKept: recording.isKept,
      });
    },
    load(names) {
      for (const name of names)
        for (const take of options.recordings?.[name].takes ?? []) waiting.add(partOf(take).file);
      settle();
    },
    setMusic(name) {
      wanted = name;
      settle();
    },
    setVolume(group, volume) {
      const next = Math.min(1, Math.max(0, volume));
      if (next === volumes[group]) return;
      volumes[group] = next;
      if (desk) turn(desk.groups[group], volumes[group], desk.audio);
      settle();
    },
    setPaused(value) {
      paused = value;
      if (!desk || desk.audio.state === 'closed') return;
      const { audio } = desk;
      // WebKit still says 'running' until it has come to rest, so a game that goes on at once is looked at again then.
      const goOn = () => {
        if (!paused && !muted) ensure();
      };
      if (paused) audio.suspend().then(goOn, goOn);
      else goOn();
    },
    setMuted(value) {
      muted = value;
      if (desk) turn(desk.master, value ? 0 : VOLUME, desk.audio);
      wakeIfTouched();
      settle();
    },
    get muted() {
      return muted;
    },
  };
}
