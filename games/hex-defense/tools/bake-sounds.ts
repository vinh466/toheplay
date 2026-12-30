// Makes the one file with all short sounds, and the list of where each lies in it: node tools/bake-sounds.ts. It needs
// ffmpeg (ffmpeg.ts).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { EffectName } from '../client/sound/effects.ts';
import { pack, RATE, type Samples, samplesOf } from './ffmpeg.ts';
import { RECIPES, type Recipe } from './sounds.ts';

const SOURCE = new URL('../assets/source/', import.meta.url);
const OUT = new URL('../client/sound/', import.meta.url);
/** Nothing between two of them: browsers differ by up to 0.05 s in where a file begins. */
const APART_S = 0.1;
/** The end of each fades out this long. */
const FADES_S = 0.06;
/** An ear judges a short sound by its loudest moment, about so long. */
const MOMENT_S = 0.05;
const LOUD = 0.2;
/** A crack is louder than its loudest moment is long; past this it would be cut off. */
const PEAK = 0.89;

const count = (seconds: number) => Math.round(seconds * RATE);

/** The loudest moment of a sound, as the root of its mean square. */
export function loudestOf(samples: Float32Array): number {
  const window = Math.min(count(MOMENT_S), samples.length);
  let [sum, most] = [0, 0];
  samples.forEach((sample, i) => {
    sum += sample ** 2 - (i >= window ? (samples[i - window] as number) ** 2 : 0);
    most = Math.max(most, sum);
  });
  return Math.sqrt(most / window);
}

/** One layer over another, each at its own speed. `read` gives a file's samples. */
export function mix({ layers, lasts }: Recipe, take: number, read: (file: string) => Float32Array): Samples {
  const mixed = new Float32Array(count(lasts));
  for (const { file, gain = 1, rate = 1, at = 0 } of layers) {
    const samples = read(file.replace('#', String(take)));
    for (let i = count(at); i < mixed.length; i++) {
      const place = (i - count(at)) * rate;
      const [before, part] = [Math.floor(place), place % 1];
      if (before + 1 >= samples.length) break;
      const here = (samples[before] as number) * (1 - part) + (samples[before + 1] as number) * part;
      mixed[i] = (mixed[i] as number) + here * gain;
    }
  }
  const peak = mixed.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
  if (peak === 0) throw new Error(`nothing to hear in ${layers.map(({ file }) => file)}`);
  const gain = Math.min(LOUD / loudestOf(mixed), PEAK / peak);
  return mixed.map((sample, i) => sample * gain * Math.min(1, (mixed.length - i) / count(FADES_S)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const known = new Map<string, Samples>();
  const read = (file: string): Samples => {
    const samples =
      known.get(file) ?? samplesOf(fileURLToPath(new URL(file, SOURCE)), file.slice(file.indexOf('/') + 1));
    known.set(file, samples);
    return samples;
  };
  const places: Partial<Record<EffectName, number[][]>> = {};
  const parts: Samples[] = [];
  let at = APART_S;
  for (const [name, recipe] of Object.entries(RECIPES) as [EffectName, Recipe][]) {
    places[name] = Array.from({ length: recipe.takes ?? 1 }, (_, take) => {
      parts.push(new Float32Array(count(APART_S)), mix(recipe, take + 1, read));
      const place = [Number(at.toFixed(3)), recipe.lasts];
      at += recipe.lasts + APART_S;
      return place;
    });
  }
  const whole = new Float32Array(count(at));
  parts.reduce((from, part) => {
    whole.set(part, from);
    return from + part.length;
  }, 0);
  const size = pack(whole, fileURLToPath(new URL('effects.mp3', OUT)));
  writeFileSync(new URL('effects.json', OUT), `${JSON.stringify(places, null, 2)}\n`);
  console.log(
    `${Object.keys(places).length} sounds, ${parts.length / 2} takes, ${at.toFixed(1)} s, ${Math.round(size / 1000)} kB`,
  );
  console.log([...known.keys()].join('\n'));
}
