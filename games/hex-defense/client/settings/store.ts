// What the player set, and which value holds: this map's own, else the one for every map, else what
// suits this device, else the base. A value or a
// setting nobody knows any more is passed over, and kept: another device may have a newer game that knows it.
import { SETTINGS, type Setting, type SettingId, type ValueOf } from './list.ts';

type Values = Readonly<Record<string, string>>;

/** As it lies in the save. */
export interface KeptSettings {
  readonly all: Values;
  /** By the level's id. */
  readonly maps: Readonly<Record<string, Values>>;
}

export type Device = 'touch' | 'mouse';
export type Scope = 'all' | 'map';

export interface Settings {
  /** Another map is played: from now on "this map" is that one. */
  turnTo(map: string): void;
  get<Id extends SettingId>(id: Id): ValueOf<Id>;
  /** This map has a value of its own. */
  isOwn(id: SettingId): boolean;
  /** The player chose a value, for this map or for all. */
  isChosen(id: SettingId): boolean;
  /** What suits this device best, as the game found out; it is not kept, for a save travels to others. */
  suit<Id extends SettingId>(id: Id, value: ValueOf<Id> | undefined): void;
  /** Something is not as it was at first. */
  readonly changed: boolean;
  /** For every map also lets go of this map's own, or the choice would seem to do nothing. */
  choose(id: SettingId, value: string, scope: Scope): void;
  /** What this map has of its own, among it the rules that were chosen for its next game (rules/options.ts). */
  readonly here: Values;
  /** The same of any map. */
  of(map: string): Values;
  /** Chooses one of them; without a value the map's own holds again. */
  rule(id: string, value: string | undefined): void;
  /** Everything as it was at first, for every map and every device. */
  reset(): void;
  keep(): KeptSettings;
}

/** More than all levels and settings to come need. A save with more was not written by the game. */
const MOST_LETTERS = 8000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readValues = (raw: unknown): Values =>
  isRecord(raw)
    ? Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
    : {};

/** Never throws: what does not read is left out, and all of it if there is far too much. */
export function readSettings(raw: unknown): KeptSettings {
  if (!isRecord(raw) || JSON.stringify(raw).length > MOST_LETTERS) return { all: {}, maps: {} };
  const maps = Object.entries(isRecord(raw.maps) ? raw.maps : {})
    .map(([id, values]) => [id, readValues(values)] as const)
    .filter(([, values]) => Object.keys(values).length > 0);
  return { all: readValues(raw.all), maps: Object.fromEntries(maps) };
}

export function createSettings(kept: KeptSettings, map: string, device: Device): Settings {
  const all = new Map(Object.entries(kept.all));
  const maps = new Map(Object.entries(kept.maps).map(([id, values]) => [id, new Map(Object.entries(values))]));
  /** What a map has of its own; a map without anything is not kept. */
  const ownOf = (id: string): Map<string, string> => {
    const own = maps.get(id) ?? new Map<string, string>();
    maps.set(id, own);
    return own;
  };
  let here = ownOf(map);

  const suited = new Map<SettingId, string>();

  const settingOf = (id: SettingId): Setting => SETTINGS[id];
  const keyOf = (id: SettingId): string => (settingOf(id).byDevice ? `${id}.${device}` : id);
  const known = (values: ReadonlyMap<string, string>, id: SettingId): string | undefined => {
    const value = values.get(keyOf(id));
    return value !== undefined && settingOf(id).options.includes(value) ? value : undefined;
  };

  return {
    turnTo(next) {
      here = ownOf(next);
    },
    get: <Id extends SettingId>(id: Id) =>
      (known(here, id) ?? known(all, id) ?? suited.get(id) ?? settingOf(id).base) as ValueOf<Id>,
    isOwn: (id) => known(here, id) !== undefined,
    isChosen: (id) => (known(here, id) ?? known(all, id)) !== undefined,
    suit(id, value) {
      if (value === undefined) suited.delete(id);
      else suited.set(id, value);
    },
    get changed() {
      return all.size > 0 || [...maps.values()].some((values) => values.size > 0);
    },
    choose(id, value, scope) {
      if (!settingOf(id).options.includes(value)) return;
      if (scope === 'map') here.set(keyOf(id), value);
      else {
        all.set(keyOf(id), value);
        here.delete(keyOf(id));
      }
    },
    get here() {
      return Object.fromEntries(here);
    },
    of: (id) => Object.fromEntries(maps.get(id) ?? []),
    rule(id, value) {
      if (value === undefined) here.delete(id);
      else here.set(id, value);
    },
    reset() {
      all.clear();
      for (const values of maps.values()) values.clear();
    },
    keep: () => ({
      all: Object.fromEntries(all),
      maps: Object.fromEntries(
        [...maps].filter(([, values]) => values.size > 0).map(([id, values]) => [id, Object.fromEntries(values)]),
      ),
    }),
  };
}
