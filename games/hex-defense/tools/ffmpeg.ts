// Sound in and out of files, with ffmpeg: on the path, or where FFMPEG says. For bake-music.ts and bake-sounds.ts. What
// they make is checked in, and no test makes it again: another ffmpeg packs a little differently.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import credits from '../assets/credits.json' with { type: 'json' };

export const RATE = 44_100;
const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
const RAW = ['-f', 'f32le', '-ac', '1', '-ar', String(RATE)];
const MOST = { maxBuffer: 2 ** 30 };
/** One channel: a phone has one speaker, and it is half the size and half the memory. */
const PACKED = ['-c:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', '-fflags', '+bitexact', '-write_xing', '0'];

export type Samples = Float32Array<ArrayBuffer>;

/** Throws if the file is not the one whose author and licence were looked at. `name`: as in assets/credits.json. */
export function samplesOf(path: string, name: string): Samples {
  const known = credits.flatMap(({ files }) => Object.entries(files)).find(([file]) => file === name)?.[1];
  if (createHash('sha256').update(readFileSync(path)).digest('hex') !== known)
    throw new Error(`${name} is not the one in assets/credits.json`);
  const raw = execFileSync(ffmpeg, ['-v', 'error', '-i', path, ...RAW, '-'], MOST);
  return new Float32Array(Uint8Array.from(raw).buffer);
}

/** How loud an ear finds it, in LUFS. */
export function loudnessOf(samples: Samples): number {
  const args = ['-hide_banner', ...RAW, '-i', '-', '-af', 'ebur128', '-f', 'null', '-'];
  const { stderr } = spawnSync(ffmpeg, args, { input: Buffer.from(samples.buffer), ...MOST });
  const loudness = /Summary[\s\S]*?I:\s+(-?[\d.]+) LUFS/.exec(stderr.toString())?.[1];
  if (!loudness) throw new Error('ffmpeg did not say how loud it is');
  return Number(loudness);
}

/** Writes an MP3 and gives its size in bytes. */
export function pack(samples: Samples, out: string): number {
  mkdirSync(dirname(out), { recursive: true });
  execFileSync(ffmpeg, ['-v', 'error', '-y', ...RAW, '-i', '-', ...PACKED, out], {
    input: Buffer.from(samples.buffer),
  });
  return statSync(out).size;
}
