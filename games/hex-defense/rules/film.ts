// A last form at work before one pays for it: a line of enemies as strong as those of the wave ahead walks past the tower
// that has it, by the game's own rules, again and again. Only this tower shoots, or one would not see which shot is its.
// It is only looked at: the game under way knows nothing of it.
import { formOf, statsOf } from '../content/forms.ts';
import { rangeOf } from '../content/units.ts';
import { type Foe, type GameEvent, healthOf, type State } from './game.ts';
import type { Grade } from './grade.ts';
import { UNIT } from './hex.ts';
import type { Level } from './level.ts';
import { type Stand, type Table, tableOf, waysOf } from './table.ts';
import { LINES, type Line } from './worth.ts';

/** How far from the tower one watches, at first and where there is no road so near. */
const NEAR = [2 * UNIT, 3 * UNIT, 4 * UNIT];
/** How many steps nobody is there, before they come again. */
const REST = 24;
/** In how many steps one comes out of nothing, and on how much of the road one goes there. */
const [COMES, GOES] = [8, 500] as const;
/** For who wants no motion: the picture after so many hits, when all of what it does is to be seen. */
const HITS = 6;
/** No film is longer; it only stops what could never end. */
const MOST_STEPS = 3000;

export interface Film {
  /** As it stands: the tower, who walks, what flies, burns and freezes. Another one each time they come again. */
  readonly state: State;
  /** How large one of them is, from 0 to 1. */
  sizeOf(foe: Foe): number;
  /** Goes on by one step. */
  next(): readonly GameEvent[];
  /** Goes on to a moment that shows the most, once. */
  hold(): void;
}

/** None for a tower that reaches no road. */
export function filmOf(level: Level, wave: number, stand: Stand, grade?: Grade): Film | undefined {
  const { pierces, isAround } = stand.form ? formOf(stand.form) : {};
  const range = rangeOf(statsOf(stand));
  // As near to the tower as its road comes, for of a far reach most would be out of the picture.
  const ways = [...NEAR, range]
    .map((watched) => waysOf(level, stand, range, Math.min(watched, range)))
    .find((all) => all?.[0] && all[0].to > all[0].from);
  if (!ways) return undefined;
  // One that goes through armour is seen to do so.
  const line: Line = pierces && !isAround ? 'armour' : 'crowd';
  const health = healthOf(level, wave, LINES[line].enemy, grade);
  const open = () => tableOf(level, wave, [stand], ways, line, health);
  let table: Table = open();
  let rested = 0;
  let isHeld = false;
  function next(): readonly GameEvent[] {
    if (table.isOver && rested++ >= REST) [table, rested] = [open(), 0];
    const { events } = table.next();
    table.keep(table.state.foes);
    return events;
  }
  return {
    get state() {
      return table.state;
    },
    sizeOf: (foe) => Math.min(1, table.state.step / COMES, Math.max(0, (table.endOf(foe) - foe.distance) / GOES)),
    next,
    hold() {
      let hits = 0;
      for (let i = 0; i < MOST_STEPS && !isHeld; i++) {
        hits += next().filter(({ type }) => type === 'hit').length;
        isHeld = hits >= HITS && table.state.shots.length > 0;
      }
      isHeld = true;
    },
  };
}
