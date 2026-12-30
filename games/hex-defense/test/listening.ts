// Whether the music goes over into itself, asked of a browser: each decodes a file in its own way, and some put silence
// before it. For engines.ts.
import { LEAD_S } from '@toheplay/game-ui';
import { LOOPS } from '../client/sound/loops.ts';
import type { Hour } from '../rules/level.ts';

export interface Heard {
  readonly hour: string;
  /** How far the place one jumps from is from the place one jumps to, against how loud it is: 0 for the same. */
  readonly apart: number;
  /** The file holds all of the round, whatever was put before it. */
  readonly isWhole: boolean;
  /** How loud, on the average: 1 is the most there is. */
  readonly loudness: number;
}

export async function hearLoops(): Promise<Heard[]> {
  return Promise.all(
    (Object.keys(LOOPS) as Hour[]).map(async (hour) => {
      const { file, lasts } = LOOPS[hour];
      const audio = new OfflineAudioContext(1, 1, 48_000);
      const clip = await audio.decodeAudioData(await (await fetch(file)).arrayBuffer());
      const samples = clip.getChannelData(0);
      const at = (seconds: number) => Math.round(seconds * clip.sampleRate);
      const [round, near] = [at(lasts), at(0.05)];
      let [off, all] = [0, 0];
      // A tenth of a second about the jump.
      for (let i = at(LEAD_S) - near; i < at(LEAD_S) + near; i++) {
        const [here, later] = [samples[i] ?? 0, samples[i + round] ?? 0];
        off += (here - later) ** 2;
        all += here ** 2;
      }
      const power = samples.reduce((sum, one) => sum + one ** 2, 0) / samples.length;
      return {
        hour,
        apart: Math.sqrt(off / all),
        isWhole: samples.length >= at(LEAD_S) + round + near,
        loudness: Math.sqrt(power),
      };
    }),
  );
}
