// The settings as a list, like those of what.ts. Nobody needs them for the first picture, so they are a file of their own,
// asked for once it stands.
import { SETTING_IDS, SETTINGS } from '../settings/list.ts';
import type { Scope, Settings } from '../settings/store.ts';
import type { Copy } from '../ui/copy.ts';
import { SETTINGS_WORDS } from '../ui/settings-words.ts';
import type { Thing } from './what.ts';

/**
 * The settings, each a row that goes on to its next value; then for which maps a choice holds, and the way back.
 * `pace`: how many pictures a second the last wave had.
 */
export function settings(store: Settings, scope: Scope, copy: Copy, pace?: number): Thing[] {
  const words = SETTINGS_WORDS[copy.locale];
  const row = (id: string, name: string, line: string, value: string, isOff = false): Thing => ({
    id,
    place: 'row',
    face: { as: 'row', name, line, value },
    says: `${name}: ${value}. ${line}`,
    press: isOff ? 'off' : 'on',
  });
  return [
    { id: 'aside', place: 'ground', face: { as: 'veil' } },
    { id: 'sheet', place: 'sheet', face: { as: 'sheet', title: copy.settings.title }, says: copy.settings.title },
    {
      id: 'back',
      place: 'corner',
      face: { as: 'tile', tone: 'tile', icon: 'back' },
      says: copy.close,
      press: 'on',
    },
    ...SETTING_IDS.map((id) => {
      const { name, about, options } = words.list[id];
      const value: string = (options as Readonly<Record<string, string>>)[store.get(id)] ?? '';
      const line = store.isOwn(id) ? words.own : about;
      return row(`set-${id}`, name, id === 'picture' && pace ? words.pace(pace) : line, value);
    }),
    row('scope', words.scope, words.scopeLine, scope === 'map' ? words.map : words.all),
    row('reset', words.back, words.reach, words.do, !store.changed),
  ];
}

/** The value after the one that holds. */
export function nextOf(store: Settings, id: (typeof SETTING_IDS)[number]): string {
  const options: readonly string[] = SETTINGS[id].options;
  return options[(options.indexOf(store.get(id)) + 1) % options.length] as string;
}
