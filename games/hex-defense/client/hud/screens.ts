// What stands over the land while the player rests: the pause, a honeycomb around "go on", and the settings. Lists, as in
// what.ts. They are not needed for the first picture, so they are a file of their own, asked for once it stands.
import { SETTING_IDS, SETTINGS } from '../settings/list.ts';
import type { Scope, Settings } from '../settings/store.ts';
import type { Copy } from '../ui/copy.ts';
import type { Icon } from './icons.ts';
import type { Tone } from './skins.ts';
import type { Thing } from './what.ts';

export interface Resting {
  readonly wave: number;
  readonly waves: number;
  readonly isMuted: boolean;
  /** The player asked for a new game, and was asked back whether this one may go. */
  readonly isSure: boolean;
}

export function pause({ wave, waves, isMuted, isSure }: Resting, copy: Copy): Thing[] {
  const words = copy.pause;
  const at = wave > 0 ? `${copy.waveOf(wave, waves)}. ` : '';
  const cell = (id: string, icon: Icon, name: string, tone: Tone = 'tile'): Thing => ({
    id,
    place: 'around',
    face: { as: 'tile', tone, icon, name },
    says: name,
    press: 'on',
  });
  return [
    { id: 'aside', place: 'ground', face: { as: 'veil' }, says: words.aside, press: 'on' },
    {
      id: 'title',
      place: 'head',
      face: { as: 'words', text: words.title, line: at + words.hint },
      says: `${words.title}. ${at}`,
    },
    {
      id: 'on',
      place: 'middle',
      face: { as: 'tile', tone: 'next', icon: 'play', name: words.on },
      says: words.on,
      press: 'on',
    },
    cell('again', 'again', isSure ? words.sure : words.again, isSure ? 'away' : 'tile'),
    cell('settings', 'gear', copy.settings.title),
    cell('leave', 'door', words.leave),
    cell('sound', isMuted ? 'mute' : 'sound', isMuted ? words.muted : words.loud),
  ];
}

/** The settings, each a row that goes on to its next value; then for which maps a choice holds, and the way back. */
export function settings(store: Settings, scope: Scope, copy: Copy): Thing[] {
  const words = copy.settings;
  const row = (id: string, name: string, line: string, value: string, isOff = false): Thing => ({
    id,
    place: 'row',
    face: { as: 'row', name, line, value },
    says: `${name}: ${value}. ${line}`,
    press: isOff ? 'off' : 'on',
  });
  return [
    { id: 'aside', place: 'ground', face: { as: 'veil' } },
    { id: 'sheet', place: 'sheet', face: { as: 'sheet', title: words.title }, says: words.title },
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
      return row(`set-${id}`, name, about, store.isOwn(id) ? `${value} · ${words.here}` : value);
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
