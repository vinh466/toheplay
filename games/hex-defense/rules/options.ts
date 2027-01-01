// What a map lets one do beyond building and raising: last forms, how many of each, and choosing whom a tower aims at. A
// level may say it (`play.options` in its file); without that there is none of it. These are the settings of the game
// and not of a player: they are put into the state once, when a game starts, and the rules read them there.
import { FORM_IDS, FORMS, type FormId } from '../content/forms.ts';
import type { TowerKind } from '../content/units.ts';
import type { Reader } from './read.ts';

export interface Options {
  /** How many last forms a tower may choose from. */
  readonly forms: 0 | 2 | 3;
  /** Whether each player may have one tower of each form, or any number. */
  readonly each: 'once' | 'any';
  /** Whether one may say whom a tower aims at. */
  readonly aims: boolean;
}
export type OptionId = keyof Options;

/** For each option what there is to choose from. The first holds where a map that has options says nothing of it. */
export const OPTIONS: { readonly [Id in OptionId]: readonly [Options[Id], ...Options[Id][]] } = {
  forms: [3, 2, 0],
  each: ['once', 'any'],
  aims: [true, false],
};
export const OPTION_IDS = Object.keys(OPTIONS) as OptionId[];
const eachOf = (what: <Id extends OptionId>(id: Id) => Options[Id]): Options => ({
  forms: what('forms'),
  each: what('each'),
  aims: what('aims'),
});

/** What a map says of them, and which of them whoever starts a game may choose otherwise. All others are locked. */
export interface MapOptions extends Options {
  readonly open: readonly OptionId[];
}

/** Each value may be missing, and so may the list of those that are open. */
export function readOptions(read: Reader, value: unknown): MapOptions {
  const path = 'play.options';
  const given = read.record(value, path, [...OPTION_IDS, 'open']);
  const listed = given.open === undefined ? [] : read.list(given.open, `${path}.open`, OPTION_IDS.length);
  const open = listed.map((id, i) => read.oneOf(id, `${path}.open.${i}`, OPTION_IDS));
  if (new Set(listed).size !== listed.length) read.wrong(`${path}.open`);
  const own = eachOf((id) =>
    given[id] === undefined ? OPTIONS[id][0] : read.oneOf(given[id], `${path}.${id}`, OPTIONS[id]),
  );
  return { ...own, open };
}

/**
 * What holds in a game: what whoever starts it chose, where the map leaves that open and it is known here; else what the
 * map says. A map without options has none, whatever is chosen.
 */
export const optionsFor = (
  map: MapOptions | undefined,
  chosen: Readonly<Partial<Record<OptionId, unknown>>> = {},
): Options | undefined =>
  map &&
  eachOf(
    (id) =>
      // A save has words, a state the values themselves.
      (map.open.includes(id) ? OPTIONS[id].find((one) => String(one) === String(chosen[id])) : undefined) ?? map[id],
  );

/** Other rules than the map's own: free play. A map's strength is found with its own. */
export const isFree = (options: Options | undefined, map: MapOptions | undefined): boolean =>
  options !== undefined && OPTION_IDS.some((id) => options[id] !== map?.[id]);

/** The last forms that a tower of this kind may choose from. */
export const formsFor = (kind: TowerKind, options: Options | undefined): FormId[] =>
  FORM_IDS.filter((id) => FORMS[id].of === kind).slice(0, options?.forms ?? 0);
