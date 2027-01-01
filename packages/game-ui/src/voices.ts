// Who sounds at the same moment. A phone's speaker turns forty shots into noise, and each costs time, so many at once are
// heard as a few: each sound has its own limit, and all of them together have one.
import type { ClipFile } from './clips.ts';

/** A part of a file, in seconds. Many short sounds in one file are fetched and decoded once. */
export interface Part {
  readonly file: ClipFile;
  readonly from: number;
  readonly lasts: number;
}
export type Take = ClipFile | Part;
export const partOf = (take: Take): Part =>
  typeof take === 'string' || take instanceof URL ? { file: take, from: 0, lasts: Number.POSITIVE_INFINITY } : take;

/** A recorded sound of a game's own. */
export interface Recording {
  /** One of them each time, and not the same twice running. */
  readonly takes: readonly [Take, ...Take[]];
  /** How loud, against the others; 1 as recorded. */
  readonly gain?: number;
  /** How fast, against what was recorded: 2 is an octave higher. So one recording can be two sounds. Default: 1. */
  readonly rate?: number;
  /** How many of it at the same time. Default: 3. */
  readonly most?: number;
  /** The shortest time between two of it, in milliseconds. Default: 40, for two at once are only one that is louder. */
  readonly everyMs?: number;
  /** It never makes room for another: for what a player must not miss. */
  readonly isKept?: boolean;
}

/** All recorded sounds together. The one that began first makes room, unless it is kept. */
export const MOST_VOICES = 12;
/** A sound cut short clicks; one that fades this fast does not. */
const LET_GO_S = 0.03;

interface Voice {
  readonly name: string;
  readonly source: AudioBufferSourceNode;
  readonly level: GainNode;
  readonly isKept: boolean;
}

export interface Playable extends Pick<Part, 'from' | 'lasts'> {
  readonly clip: AudioBuffer;
  readonly gain: number;
  readonly rate: number;
  readonly isKept?: boolean | undefined;
}

export interface Voices {
  /** Whether one more of it may begin now. */
  mayPlay(audio: BaseAudioContext, name: string, recording: Recording): boolean;
  play(audio: BaseAudioContext, out: AudioNode, name: string, what: Playable): void;
}

export function createVoices(): Voices {
  let sounding: Voice[] = [];
  const began = new Map<string, number>();
  return {
    mayPlay(audio, name, { most = 3, everyMs = 40 }) {
      const last = began.get(name);
      if (last !== undefined && (audio.currentTime - last) * 1000 < everyMs) return false;
      return sounding.filter((voice) => voice.name === name).length < most;
    },
    play(audio, out, name, { clip, from, lasts, gain, rate, isKept = false }) {
      if (sounding.length >= MOST_VOICES) {
        const first = sounding.find((voice) => !voice.isKept) ?? sounding[0];
        sounding = sounding.filter((voice) => voice !== first);
        first?.level.gain.setTargetAtTime(0, audio.currentTime, LET_GO_S / 3);
        first?.source.stop(audio.currentTime + LET_GO_S);
      }
      const source = audio.createBufferSource();
      const level = audio.createGain();
      source.buffer = clip;
      source.playbackRate.value = rate;
      level.gain.value = gain;
      source.connect(level).connect(out);
      const voice = { name, source, level, isKept };
      source.onended = () => {
        sounding = sounding.filter((each) => each !== voice);
        level.disconnect();
      };
      source.start(0, from, Math.min(lasts, clip.duration - from));
      sounding.push(voice);
      began.set(name, audio.currentTime);
    },
  };
}
