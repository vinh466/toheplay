// The panel with all there is to know of the tower that stands at a chosen cell, as things of the HUD (what.ts). It comes
// after the first picture, with what plays the worth of a tower.
import { statsOf } from '../../content/forms.ts';
import { isShooterKind, lightOf, rangeOf, TOWERS } from '../../content/units.ts';
import { towerAt } from '../../rules/game.ts';
import { formsFor } from '../../rules/options.ts';
import { roadSeen, waveAhead } from '../../rules/worth.ts';
import { nameOf } from '../scene/formed.ts';
import type { Copy } from '../ui/copy.ts';
import { calledOf, factsOf, formIn } from './actions.ts';
import { aboutOf, canRise, type Looking, spoken, strengthsOf } from './chosen.ts';
import type { Thing } from './what.ts';

export const closing = (copy: Copy): Thing => ({
  id: 'close',
  place: 'close',
  face: { as: 'tile', tone: 'tile', icon: 'close' },
  says: copy.close,
  press: 'on',
});

export function facts({ level, state, cell, trials, forms }: Looking, copy: Copy): Thing[] {
  const tower = towerAt(state, cell);
  if (!tower || !trials) return [];
  const words = copy.act;
  const { kind } = tower;
  const own = formIn(tower);
  const last = TOWERS[kind].length - 1;
  const isShooting = isShooterKind(kind);
  const worth = (at: number) => trials.worthOf(state, cell, kind, at, own.form);
  const strengths = isShooting ? strengthsOf(undefined, worth(tower.level), [worth(last)]) : [];
  const stats = statsOf(own);
  const title = calledOf(own, copy, forms);
  const line = aboutOf(tower, copy, forms);
  const about = isShooting ? words.worth(waveAhead(level, state)) : '';
  const [does, far] = isShooting ? (['sees', rangeOf(stats)] as const) : (['lights', lightOf(stats)] as const);
  const road = words.fact.cells(String(roadSeen(level, cell, far)));
  const rows = [...factsOf(own, copy, forms), [words.fact[does], road] as const];
  const levels = TOWERS[kind]
    .map((_, at) => ({ at, picture: nameOf({ kind, level: at }), name: words.levelAt(at + 1) }))
    .filter(({ at }) => at > tower.level)
    .map(({ picture, name }) => ({ picture, name }));
  // After the last level come its last forms, where there are any.
  const final = canRise(own) || own.form || !forms ? [] : formsFor(kind, state.options);
  const ahead = [
    ...levels,
    ...final.map((form) => ({ picture: nameOf({ ...own, form }), name: forms?.names[form] ?? '' })),
  ];
  const aheadIs = levels.length > 0 ? words.ahead : final.length > 0 ? (forms?.ahead ?? '') : copy.highest;
  const worths = isShooting ? `${about} ${spoken(strengths, copy)}. ` : '';
  return [
    {
      id: 'facts',
      place: 'facts',
      face: { as: 'facts', title, line, about, strengths, rows, ahead, aheadIs },
      says: `${title}. ${line} ${worths}${rows.map((row) => row.join(' ')).join(', ')}.`,
    },
    closing(copy),
  ];
}
