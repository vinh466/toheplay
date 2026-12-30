// Cuts one round out of each piece of music (tools/music.ts), so that it goes over into itself, and packs it: node
// tools/bake-music.ts <folder with the pieces>. It needs ffmpeg, on the path or where FFMPEG says. The results are checked
// in, and no test makes them again: another ffmpeg packs a little differently.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEAD_S } from '@toheplay/game-ui';
import credits from '../assets/credits.json' with { type: 'json' };
import { LOOPS } from '../client/sound/loops.ts';
import type { Hour } from '../rules/level.ts';
import { ROUNDS } from './music.ts';

const RATE = 44_100;
/** How long the end of a round takes to become what comes before its beginning. */
const OVER_S = 1.2;
/** All are equally loud, as an ear hears it. The player's own volume does the rest. */
const LUFS = -20;
/** One channel: a phone has one speaker, and it is half the size and half the memory. */
const PACKED = ['-c:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', '-fflags', '+bitexact', '-write_xing', '0'];

const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const RAW = ['-f', 'f32le', '-ac', '1', '-ar', String(RATE)];

function samplesOf(file: string): Float32Array {
  const raw = execFileSync(ffmpeg, ['-v', 'error', '-i', file, ...RAW, '-'], { maxBuffer: 2 ** 30 });
  return new Float32Array(Uint8Array.from(raw).buffer);
}

function loudnessOf(samples: Float32Array): number {
  const input = Buffer.from(samples.buffer);
  const { stderr } = spawnSync(ffmpeg, ['-hide_banner', ...RAW, '-i', '-', '-af', 'ebur128', '-f', 'null', '-'], {
    input,
    maxBuffer: 2 ** 30,
  });
  const loudness = /Summary[\s\S]*?I:\s+(-?[\d.]+) LUFS/.exec(stderr.toString())?.[1];
  if (!loudness) throw new Error('ffmpeg did not say how loud it is');
  return Number(loudness);
}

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
  const source = join(folder, file);
  const known = credits.flatMap(({ files }) => Object.entries(files)).find(([name]) => name === file)?.[1];
  if (createHash('sha256').update(readFileSync(source)).digest('hex') !== known)
    throw new Error(`${file} is not the one in assets/credits.json`);
  const samples = roundOf(samplesOf(source), from, LOOPS[hour].lasts);
  const gain = 10 ** ((LUFS - loudnessOf(samples)) / 20);
  const input = Buffer.from(samples.map((sample) => sample * gain).buffer);
  const out = fileURLToPath(LOOPS[hour].file);
  mkdirSync(dirname(out), { recursive: true });
  execFileSync(ffmpeg, ['-v', 'error', '-y', ...RAW, '-i', '-', ...PACKED, out], { input });
  console.log(`${hour}: ${file}, ${LOOPS[hour].lasts} s, ${Math.round(statSync(out).size / 1000)} kB`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  if (!folder) throw new Error('node tools/bake-music.ts <folder with the pieces>');
  for (const hour of Object.keys(ROUNDS) as Hour[]) bakeRound(folder, hour);
}
