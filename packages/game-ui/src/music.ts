// What plays behind a game, over and over. One loop at a time; the next one fades in while the last fades out.
import type { ClipFile, Clips } from './clips.ts';

/**
 * A loop as it lies in its file. A browser may put some silence before what it decodes, so the file goes on after its end
 * with its own beginning again: wherever one jumps back by exactly `lasts`, the sound is the same.
 */
export interface Loop {
  readonly file: ClipFile;
  /** One round, in seconds. The file holds at least `lasts` + 2 × `LEAD_S`. */
  readonly lasts: number;
  readonly gain?: number;
}

/** Where the round begins in the file: later than any silence a browser puts there. */
export const LEAD_S = 0.15;
const FADE_S = 2.5;

interface Playing {
  readonly loop: Loop;
  readonly source: AudioBufferSourceNode;
  readonly level: GainNode;
  /** When it began to fade in. */
  readonly since: number;
}

export interface Music {
  /** Call it whenever something changed: what is wanted, or whether there is a context that may be heard. */
  update(audio: BaseAudioContext, out: AudioNode, wanted: Loop | undefined): void;
}

export function createMusic(clips: Clips): Music {
  let playing: Playing | undefined;
  let asked: Loop | undefined;

  function begin(audio: BaseAudioContext, out: AudioNode, loop: Loop, clip: AudioBuffer): void {
    const source = audio.createBufferSource();
    const level = audio.createGain();
    source.buffer = clip;
    source.loop = true;
    source.loopStart = LEAD_S;
    source.loopEnd = LEAD_S + loop.lasts;
    level.gain.value = 0;
    level.gain.setValueAtTime(0, audio.currentTime);
    level.gain.linearRampToValueAtTime(loop.gain ?? 1, audio.currentTime + FADE_S);
    source.connect(level).connect(out);
    source.start(0, LEAD_S);
    playing = { loop, source, level, since: audio.currentTime };
  }

  function end(audio: BaseAudioContext): void {
    if (!playing) return;
    const { loop, source, level, since } = playing;
    playing = undefined;
    // From where it is now, for it may still be fading in. Reckoned, for not every browser tells it.
    const now = (loop.gain ?? 1) * Math.min(1, (audio.currentTime - since) / FADE_S);
    level.gain.cancelScheduledValues(audio.currentTime);
    level.gain.setValueAtTime(now, audio.currentTime);
    level.gain.linearRampToValueAtTime(0, audio.currentTime + FADE_S);
    source.onended = () => level.disconnect();
    source.stop(audio.currentTime + FADE_S);
    clips.forget(loop.file);
  }

  return {
    update(audio, out, wanted) {
      asked = wanted;
      if (playing?.loop === wanted) return;
      if (!wanted) {
        end(audio);
        return;
      }
      // The last one plays on until the next is there.
      void clips.ask(audio, wanted.file).then((clip) => {
        if (playing?.loop === wanted) return;
        if (asked !== wanted) {
          clips.forget(wanted.file);
          return;
        }
        end(audio);
        if (clip) begin(audio, out, wanted, clip);
      });
    },
  };
}
