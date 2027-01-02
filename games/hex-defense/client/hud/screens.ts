// The settings as a list, like those of what.ts. Nobody needs them for the first picture, so they are a file of their own,
// asked for once it stands.
import { SETTING_IDS, SETTINGS } from '../settings/list.ts';
import type { Scope, Settings } from '../settings/store.ts';
import type { Copy } from '../ui/copy.ts';
import { SETTINGS_WORDS } from '../ui/settings-words.ts';
import type { Thing } from './what.ts';

/** A line of a sheet: a touch goes on to its next value. */
export const row = (id: string, name: string, line: string, value: string, isOff = false): Thing => ({
  id,
  place: 'row',
  face: { as: 'row', name, line, value },
  says: `${name}: ${value}. ${line}`,
  press: isOff ? 'off' : 'on',
});
/** What such lines stand on, with the way back. */
export const sheetOf = (title: string, copy: Copy): Thing[] => [
  { id: 'aside', place: 'ground', face: { as: 'veil' } },
  { id: 'sheet', place: 'sheet', face: { as: 'sheet', title }, says: title },
  { id: 'back', place: 'corner', face: { as: 'tile', tone: 'tile', icon: 'back' }, says: copy.close, press: 'on' },
];

/**
 * The settings, each a row that goes on to its next value; then for which maps a choice holds, and the way back.
 * `pace`: how many pictures a second the last wave had; `rules`: the row that leads to those of the next game.
 */
export function settings(
  store: Settings,
  scope: Scope,
  copy: Copy,
  pace?: number,
  rules: readonly Thing[] = [],
): Thing[] {
  const words = SETTINGS_WORDS[copy.locale];
  return [
    ...sheetOf(copy.settings.title, copy),
    ...rules,
    ...SETTING_IDS.map((id) => {
      const { name, about, options } = words.list[id];
      const value: string = (options as Readonly<Record<string, string>>)[store.get(id)] ?? '';
      const line = store.isOwn(id) ? words.own : about;
      return row(`set-${id}`, name, id === 'picture' && pace ? words.pace(pace) : line, value);
    }),
    row('language', words.language, words.languageLine, words.languageName),
    row('scope', words.scope, words.scopeLine, scope === 'map' ? words.map : words.all),
    row('reset', words.back, words.reach, words.do, !store.changed),
  ];
}

/** The value after the one that holds. */
export function nextOf(store: Settings, id: (typeof SETTING_IDS)[number]): string {
  const options: readonly string[] = SETTINGS[id].options;
  return options[(options.indexOf(store.get(id)) + 1) % options.length] as string;
}
