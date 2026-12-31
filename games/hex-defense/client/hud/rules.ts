// The rules of a game that its map leaves to whoever starts one, as a sheet of its own, so that more than one screen can
// open it. What is chosen lies with the settings of this map, holds from the next game on, and makes that one free play,
// which gives no lamps. Where the map leaves nothing open there is no way here.
import type { Level } from '../../rules/level.ts';
import { isFree, OPTION_IDS, OPTIONS, optionsFor } from '../../rules/options.ts';
import type { Settings } from '../settings/store.ts';
import type { Copy } from '../ui/copy.ts';
import { RULES_WORDS } from '../ui/rules-words.ts';
import { row, sheetOf } from './screens.ts';
import type { Thing } from './what.ts';

type Rules = Pick<Settings, 'here' | 'rule'>;
/** The next game on this map would be free play. */
const willBeFree = (level: Level, { here }: Pick<Settings, 'here'>): boolean =>
  isFree(optionsFor(level.options, here), level.options);

/** The row that leads there, where there is something to choose. */
export function rulesRow(level: Level, rules: Pick<Settings, 'here'>, copy: Copy): Thing[] {
  const words = RULES_WORDS[copy.locale];
  if (!level.options?.open.length) return [];
  return [row('rules', words.title, words.about, willBeFree(level, rules) ? words.free : words.mapsOwn)];
}

export function ruling(level: Level, rules: Pick<Settings, 'here'>, copy: Copy): Thing[] {
  const words = RULES_WORDS[copy.locale];
  const chosen = optionsFor(level.options, rules.here);
  if (!level.options || !chosen) return [];
  const { open } = level.options;
  const isOther = willBeFree(level, rules);
  return [
    ...sheetOf(words.title, copy),
    ...OPTION_IDS.map((id) => {
      const { name, about, values } = words.list[id];
      const value = values[(OPTIONS[id] as readonly unknown[]).indexOf(chosen[id])] ?? '';
      const isOpen = open.includes(id);
      return row(`rule-${id}`, name, isOpen ? about : words.locked, value, !isOpen);
    }),
    row('rule-own', words.back, isOther ? words.next.free : words.next.own, words.reset, !isOther),
  ];
}

/** One of these rows was touched: it goes on to its next value, or all are as the map has them. */
export function rule(level: Level, rules: Rules, row: string): void {
  const chosen = optionsFor(level.options, rules.here);
  if (!level.options || !chosen) return;
  for (const id of OPTION_IDS) {
    if (row !== 'own' && row !== id) continue;
    const values: readonly unknown[] = OPTIONS[id];
    const next = row === 'own' ? undefined : values[(values.indexOf(chosen[id]) + 1) % values.length];
    // The map's own is not kept as a choice: it holds without one, also when the map has another some day.
    rules.rule(id, next === undefined || next === level.options[id] ? undefined : String(next));
  }
}
