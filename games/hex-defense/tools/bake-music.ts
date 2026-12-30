// Cuts one round out of each piece of music (tools/music.ts), so that it goes over into itself, and packs it: node
// tools/bake-music.ts <folder with the pieces>. It needs ffmpeg (ffmpeg.ts).
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEAD_S } from '@toheplay/game-ui';
import { LOOPS } from '../client/sound/loops.ts';
import type { Hour } from '../rules/level.ts';
import { loudnessOf, pack, RATE, samplesOf } from './ffmpeg.ts';
import { ROUNDS } from './music.ts';

/** How long the end of a round takes to become what comes before its beginning. */
const OVER_S = 1.2;
/** All are equally loud, as an ear hears it. The player's own volume does the rest. */
const LUFS = -20;
/** One round and a little of the next: at every place it is the same as a round later. */
export function roundOf(piece: Float32Array, from: number, lasts: number): Float32Array<ArrayBuffer> {
  const [start, round, over] = [from, lasts, OVER_S].map((seconds) => Math.round(seconds * RATE)) as [
    number,
    number,
    number,
  ];
  if (start < over || start + round > piece.length) throw new Error('the round does not lie within the piece');
  const once = Float32Array.from({ length: round }, (_, i) => {
    const here = piece[start + i] as number;
    const part = (i - (round - over)) / over;
    if (part <= 0) return here;
    // The two are alike but not the same, so neither may be missed: together they are as loud all the way.
    const [out, into] = [Math.cos((part * Math.PI) / 2), Math.sin((part * Math.PI) / 2)];
    return here * out + (piece[start + i - round] as number) * into;
  });
  return Float32Array.from({ length: round + Math.round(2 * LEAD_S * RATE) }, (_, i) => once[i % round] as number);
}

function bakeRound(folder: string, hour: Hour): void {
  const { file, from } = ROUNDS[hour];
  const samples = roundOf(samplesOf(join(folder, file), file), from, LOOPS[hour].lasts);
  const gain = 10 ** ((LUFS - loudnessOf(samples)) / 20);
  const size = pack(
    samples.map((sample) => sample * gain),
    fileURLToPath(LOOPS[hour].file),
  );
  console.log(`${hour}: ${file}, ${LOOPS[hour].lasts} s, ${Math.round(size / 1000)} kB`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  if (!folder) throw new Error('node tools/bake-music.ts <folder with the pieces>');
  for (const hour of Object.keys(ROUNDS) as Hour[]) bakeRound(folder, hour);
}
