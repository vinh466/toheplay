// What is heard of a game: which sound each thing that happens has, and how loud it is against the others. All lie
// in one file, equally loud, that tools/bake-sounds.ts makes of what tools/sounds.ts says.
import type { Recording } from '@toheplay/game-ui';
import type { ShooterKind } from '../../content/units.ts';
import places from './effects.json' with { type: 'json' };

export type EffectName =
  | `shot-${ShooterKind}`
  | `lands-${ShooterKind}`
  | 'breaks-ice'
  | 'off-armour'
  | 'falls'
  | 'gets-through'
  | 'boss-comes'
  | 'boss-acts'
  | 'boss-falls'
  | 'build'
  | 'raise'
  | 'sell'
  | 'press'
  | 'tile'
  | 'refused'
  | 'wave'
  | 'cleared'
  | 'nightfall'
  | 'won'
  | 'lost';

/** What lies in the one file. */
export type Recorded = keyof typeof places;
/** Where each take lies in it, in seconds: from, and how long. */
const PLACES: Readonly<Record<Recorded, readonly (readonly number[])[]>> = places;
const FILE = new URL('./effects.mp3', import.meta.url);

type Heard = Omit<Recording, 'takes'> & { readonly like?: Recorded };
/**
 * How loud each is, and how many of it at once: what happens all the time is the quietest. What has no recording of its
 * own says which one it is `like`, and at which `rate`. So a new tower needs no new recording, but does not compile
 * without a sound of its shot and of where it lands.
 */
const HEARD: { readonly [Name in EffectName]: Name extends Recorded ? Heard : Heard & { readonly like: Recorded } } = {
  'shot-arrow': { gain: 0.22, everyMs: 70 },
  'shot-cannon': { gain: 0.5, everyMs: 90 },
  'shot-frost': { gain: 0.3, everyMs: 90 },
  'lands-arrow': { gain: 0.16, everyMs: 80 },
  'lands-cannon': { gain: 0.6, everyMs: 90 },
  'lands-frost': { gain: 0.25, everyMs: 90 },
  'breaks-ice': { gain: 0.5, most: 2, everyMs: 120 },
  'off-armour': { gain: 0.16, most: 2, everyMs: 130 },
  falls: { gain: 0.45, everyMs: 90 },
  'gets-through': { gain: 1, most: 2, everyMs: 300, isKept: true },
  'boss-comes': { gain: 0.9, most: 1, isKept: true },
  'boss-acts': { gain: 0.8, most: 2, everyMs: 200, isKept: true },
  'boss-falls': { gain: 0.9, most: 1, isKept: true },
  build: { gain: 0.8 },
  raise: { gain: 0.8 },
  sell: { gain: 0.7 },
  press: { gain: 0.28 },
  tile: { gain: 0.4 },
  refused: { gain: 0.6 },
  wave: { gain: 0.6, most: 1 },
  cleared: { gain: 0.6, most: 1 },
  nightfall: { gain: 0.45, most: 1 },
  won: { gain: 0.7, most: 1 },
  lost: { gain: 0.7, most: 1 },
  'shot-poison': { gain: 0.3, everyMs: 90 },
  'lands-poison': { gain: 0.22, everyMs: 90 },
};
export const EFFECT_NAMES = Object.keys(HEARD) as EffectName[];

export const EFFECTS = Object.fromEntries(
  EFFECT_NAMES.map((name) => {
    const { like = name as Recorded, ...heard }: Heard = HEARD[name];
    const takes = PLACES[like].map(([from = 0, lasts = 0]) => ({ file: FILE, from, lasts }));
    return [name, { ...heard, takes }];
  }),
) as unknown as Readonly<Record<EffectName, Recording>>;
