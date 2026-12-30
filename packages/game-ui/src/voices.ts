// Who sounds at the same moment. A phone's speaker turns forty shots into noise, and each costs time, so many at once are
// heard as a few: each sound has its own limit, and all of them together have one.
import type { ClipFile } from './clips.ts';

/** A recorded sound of a game's own. */
export interface Recording {
  /** The takes of it. One of them each time, and not the same twice running. */
  readonly files: readonly [ClipFile, ...ClipFile[]];
  /** How loud, against the others; 1 as recorded. */
  readonly gain?: number;
  /** How many of it at the same time. Default: 3. */
  readonly most?: number;
  /** The shortest time between two of it, in milliseconds. Default: 40, for two at once are only one that is louder. */
  readonly everyMs?: number;
}

/** All recorded sounds together. The one that began first makes room. */
export const MOST_VOICES = 12;
/** A sound cut short clicks; one that fades this fast does not. */
const LET_GO_S = 0.03;

interface Voice {
  readonly name: string;
  readonly source: AudioBufferSourceNode;
  readonly level: GainNode;
}

export interface Voices {
  /** Whether one more of it may begin now. */
  mayPlay(audio: BaseAudioContext, name: string, recording: Recording): boolean;
  play(audio: BaseAudioContext, out: AudioNode, name: string, clip: AudioBuffer, gain: number, rate: number): void;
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
    play(audio, out, name, clip, gain, rate) {
      if (sounding.length >= MOST_VOICES) {
        const first = sounding.shift();
        first?.level.gain.setTargetAtTime(0, audio.currentTime, LET_GO_S / 3);
        first?.source.stop(audio.currentTime + LET_GO_S);
      }
      const source = audio.createBufferSource();
      const level = audio.createGain();
      source.buffer = clip;
      source.playbackRate.value = rate;
      level.gain.value = gain;
      source.connect(level).connect(out);
      const voice = { name, source, level };
      source.onended = () => {
        sounding = sounding.filter((each) => each !== voice);
        level.disconnect();
      };
      source.start();
      sounding.push(voice);
      began.set(name, audio.currentTime);
    },
  };
}
