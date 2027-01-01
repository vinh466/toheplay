// What one's towers did, for who wants to know: the small meter and its list, a line on the card of a tower and one about
// the last wave, and a part of "Chi tiết". It reads the tallies of the game (rules/tally.ts) and adds things to the HUD's
// list; it changes nothing in the game. It comes after the first picture (counting.ts). No page here, so a test asks it.
import { isShooterKind, STEPS_PER_SECOND, TOWERS } from '../../content/units.ts';
import { type State, towerAt } from '../../rules/game.ts';
import { type Hex, hexKey } from '../../rules/hex.ts';
import type { Deeds, Work } from '../../rules/tally.ts';
import { nameOf } from '../scene/formed.ts';
import type { ValueOf } from '../settings/list.ts';
import type { Copy } from '../ui/copy.ts';
import { FIGURES_WORDS } from '../ui/figures-words.ts';
import { FORMS_WORDS } from '../ui/forms-words.ts';
import { calledOf, formIn } from './actions.ts';
import { drawHead, drawRow, drawSheet } from './figures-paint.ts';
import type { Thing } from './what.ts';
import type { Stand } from './where.ts';

/** "Now" is over so many steps, looked at every so many. */
const [NOW_STEPS, SAMPLE_STEPS] = [5 * STEPS_PER_SECOND, STEPS_PER_SECOND / 2];
/** Numbers that change faster than this cannot be read. */
export const FRESH_MS = 500;
/** The strongest first; but a row that moves is not found again, so not more often than this. */
export const ORDER_MS = 2000;

export interface Figures {
  /** A step is over. */
  hear(state: State): void;
  /** The list, with what there is to tell. `chosen` is the cell the player looks at. */
  with(things: readonly Thing[], state: State, how: ValueOf<'meter'>, chosen: Hex | undefined): readonly Thing[];
  /** A button was pressed: the tower it leads to, `folded` if it opened or closed the list, or it is not ours. */
  press(id: string): Hex | 'folded' | undefined;
}

export interface FiguresOf {
  readonly me: number;
  readonly copy: Pick<Copy, 'locale' | 'towers' | 'level' | 'highest'>;
  /** A finger, a mouse or the keys are on the list: its rows stay where they are. */
  isHeld(): boolean;
  readonly clock?: () => number;
}

/** A whole number, in groups from five digits on. The space between them never breaks a line. */
export const told = (value: number): string => {
  const text = String(Math.round(value));
  return text.length < 5 ? text : text.replace(/\B(?=(\d{3})+$)/g, '\u00a0');
};
export const secondsOf = (halfSteps: number): number => halfSteps / 2 / STEPS_PER_SECOND;
export const dealtBy = ({ dealt }: Pick<Deeds, 'dealt'>): number =>
  Object.values(dealt).reduce((sum, health) => sum + health, 0);

/** How large the meter is, its list, and what is over the first row. */
const [PILL, LIST, OVER] = [{ w: 112, h: 36 }, { w: 208, narrow: 184, row: 44 }, 26] as const;
/** On an upright phone the land has the larger part, so only so many rows; elsewhere more. */
const [FEW, MANY] = [5, 8];
const GAP = 6;

/**
 * At the lower end of the left edge, over the small map; or beside it, where a low glass leaves no room for the list over
 * it. The list grows upwards from the meter, so a second touch there closes it, and has so many rows as there is room
 * for. `things`: the meter; or its plate, the rows and the meter.
 */
export const standMeter: Stand = (things, { shape, left, from, end, map, mapEnd, finger, isFree, put, hex, fold }) => {
  const [head, sheet] = [things.at(-1), things.length > 1 ? things[0] : undefined];
  if (!head) return end;
  // A finger takes a little more of it than one sees.
  const more = Math.max(0, finger - PILL.h) / 2;
  const each = Math.max(LIST.row, finger);
  const slotsAt = (low: number, over: number) => Math.floor((low - PILL.h - more - from - over) / each);
  const above = { x: left, low: end - Math.max(0, more - GAP) };
  // The same whether the list is open or not.
  const isBeside = map !== undefined && (shape === 'low' || slotsAt(above.low, 0) < 2);
  const { x, low } = isBeside ? { x: map.x + map.w + GAP, low: mapEnd } : above;
  const pill = { x, y: low - PILL.h, w: PILL.w, h: PILL.h };
  // A row and the tile that turns to the others, or it is no list. Its title is the first that it can do without.
  const over = slotsAt(low, OVER) > 1 ? OVER : 4;
  const slots = Math.min(shape === 'upright' ? FEW : MANY, slotsAt(low, over));
  const rows = sheet && slots > 1 ? fold(things.slice(1, -1), slots) : [];
  const y = pill.y - more - rows.length * each - over;
  const plate = [LIST.w, LIST.narrow].map((w) => ({ x, y, w, h: low - y })).find(isFree);
  const isOpen = sheet?.face.as === 'lent' && rows.length > 0 && plate !== undefined;
  if (isOpen) {
    put(over === OVER ? sheet : { ...sheet, face: { ...sheet.face, draw: drawSheet('') } }, plate);
    rows.forEach((row, i) => {
      const at = { x: x + 4, y: y + over + i * each, w: plate.w - 8, h: each };
      put(row, row.face.as === 'lent' ? at : hex(x + plate.w / 2, at.y + each / 2, 20));
    });
    put(head, { ...pill, w: plate.w });
    // Where the list has no room now the meter leads nowhere, and says so.
  } else if (isFree(pill)) put(sheet ? { ...head, press: 'off' } : head, pill);
  return isBeside ? end : (isOpen ? y : pill.y - more) - GAP;
};

/** For who wants a line after each wave: where it has no room beside those who come next, the meter tells the same. */
const standInstead: Stand = (things, edge) => (edge.isTold ? edge.end : standMeter(things, edge));

interface Sample {
  readonly step: number;
  readonly wave: number;
  readonly all: number;
  /** By the line of the tower in the tally, not by its cell: another tower may be built there, and begins at nothing. */
  readonly towers: ReadonlyMap<Work, number>;
}

/** All that is shown, as it was at one moment: what stands on one glass is of one time. */
interface Look {
  readonly at: number;
  readonly of: string;
  readonly now: number;
  readonly wave: number;
  readonly towers: ReadonlyMap<string, Work & { readonly now: number }>;
}

export function createFigures({ me, copy, isHeld, clock = () => performance.now() }: FiguresOf): Figures {
  const words = FIGURES_WORDS[copy.locale];
  let of: State | undefined;
  let samples: Sample[] = [];
  let look: Look | undefined;
  let order: readonly string[] = [];
  let ordered = Number.NEGATIVE_INFINITY;
  /** The player opened or closed it. */
  let isOpen: boolean | undefined;
  let was: ValueOf<'meter'> | undefined;

  const isOn = (state: State) => state.phase === 'wave';
  /** By itself it opens only while a wave runs: between two of them one builds, and it would lie over the land. */
  const isListOpen = (): boolean => isOpen ?? (was === 'open' && of !== undefined && isOn(of));
  const waveOf = ({ tally, wave }: State): number => {
    const deeds = tally?.waves[wave - 1]?.players[me];
    return deeds ? dealtBy(deeds) : 0;
  };

  function sample(state: State): Sample {
    const towers = new Map(Object.values(state.tally?.towers ?? {}).map((work) => [work, work.wave]));
    return { step: state.step, wave: state.wave, all: waveOf(state), towers };
  }

  /** Over the last seconds; over fewer when there were no more, but never over less than one. */
  function perSecond(state: State, read: (from: Sample) => number | undefined, now: number): number {
    const [first] = samples;
    if (!first || !isOn(state)) return 0;
    return (now - (read(first) ?? 0)) / Math.max(1, (state.step - first.step) / STEPS_PER_SECOND);
  }

  function lookAt(state: State): Look {
    const now = clock();
    const key = `${state.wave} ${state.phase} ${state.towers.length}`;
    if (look && state === of && look.of === key && now - look.at < FRESH_MS) return look;
    hear(state);
    const wave = waveOf(state);
    const towers = new Map(
      Object.entries(state.tally?.towers ?? {}).map(([tower, work]) => [
        tower,
        { ...work, now: perSecond(state, (from) => from.towers.get(work), work.wave) },
      ]),
    );
    look = { at: now, of: key, now: perSecond(state, ({ all }) => all, wave), wave, towers };
    return look;
  }

  function hear(state: State): void {
    const last = samples.at(-1);
    // Another game, or another wave, which begins at nothing.
    const isNew = state !== of || !last || last.step > state.step || last.wave !== state.wave;
    if (isNew) samples = [];
    of = state;
    if (!isNew && state.step - last.step < SAMPLE_STEPS) return;
    samples.push(sample(state));
    while ((samples[1]?.step ?? state.step) <= state.step - NOW_STEPS) samples.shift();
  }

  /** The towers in the order of the list. */
  function rowsOf(state: State, { towers }: Look): string[] {
    // One that only lights deals nothing: a row of noughts would say it is worth nothing.
    const mine = state.towers.filter(({ player, kind }) => player === me && isShooterKind(kind)).map(hexKey);
    const now = clock();
    const known = new Set(order);
    const isOld = now - ordered >= ORDER_MS && !isHeld();
    if (isOld) {
      const worth = (key: string) => towers.get(key)?.wave ?? 0;
      order = mine.toSorted((a, b) => worth(b) - worth(a));
      ordered = now;
    } else order = [...order.filter((key) => mine.includes(key)), ...mine.filter((key) => !known.has(key))];
    return [...order];
  }

  function meter(state: State, isAside: boolean, stand: Stand): Thing[] {
    const seen = lookAt(state);
    const isFolded = isAside || !isListOpen();
    const isRunning = isOn(state);
    const count = told(isRunning ? seen.now : seen.wave);
    const text = { count, unit: isRunning ? words.each : '', isOpen: !isFolded };
    const says = isRunning ? words.meter(count) : words.dealt(state.wave, count);
    const head: Thing = {
      id: 'meter',
      place: 'meter',
      face: { as: 'lent', data: text, draw: drawHead(text), stand },
      says: isAside ? `${says}.` : `${says}. ${isFolded ? words.open : words.close}`,
      press: isAside ? 'off' : 'on',
    };
    if (isFolded) return [head];
    const keys = rowsOf(state, seen);
    const most = Math.max(1, ...keys.map((key) => seen.towers.get(key)?.wave ?? 0));
    const title = words.during(state.wave);
    const rows = keys.flatMap((key): Thing[] => {
      const tower = state.towers.find((one) => hexKey(one) === key);
      const wave = seen.towers.get(key)?.wave ?? 0;
      if (!tower || !isShooterKind(tower.kind)) return [];
      const forms = FORMS_WORDS[copy.locale];
      const name = calledOf(formIn(tower), copy, forms);
      const short = tower.form ? name : copy.towers[tower.kind];
      const row = { kind: tower.kind, picture: nameOf(tower), name, short, count: told(wave), share: wave / most };
      return [
        {
          id: `tower-${key}`,
          place: 'meter',
          face: { as: 'lent', data: row, draw: drawRow(row) },
          says: words.row(name, row.count),
          press: 'on',
        },
      ];
    });
    const sheet: Thing = {
      id: 'meter-sheet',
      place: 'meter',
      face: { as: 'lent', data: title, draw: drawSheet(title), stand },
      says: title,
    };
    return [sheet, ...rows, head];
  }

  /** What the tower on this cell did, on its card or in its panel. */
  function about(thing: Thing, state: State, cell: Hex): Thing {
    const tower = towerAt(state, cell);
    const work = tower && lookAt(state).towers.get(hexKey(cell));
    if (!work || !tower || !isShooterKind(tower.kind)) return thing;
    const isHelping = (TOWERS[tower.kind][tower.level]?.slow ?? 0) > 0;
    const isRunning = isOn(state);
    const { face, says } = thing;
    // Whatever else the card has to say goes before it, but that there is no higher level: the steps on the card show it.
    const isFree = face.as === 'card' && (face.hint === '' || face.hint === copy.highest);
    if (isFree && !thing.isGone && state.wave > 0) {
      const hint = isRunning ? words.now(told(work.now), isHelping) : words.last(told(work.wave), isHelping);
      return { ...thing, face: { ...face, hint }, says: `${says} ${hint}` };
    }
    if (face.as !== 'facts' || state.wave === 0) return thing;
    const { fact } = words;
    const rows: (readonly [string, string])[] = [
      ...(isRunning ? [[fact.now, told(work.now)] as const] : []),
      [fact.wave(isRunning), told(work.wave)],
      [fact.all, told(work.all)],
      [fact.felled, fact.count(told(work.felled))],
      ...(isHelping ? [[fact.held, fact.seconds(told(secondsOf(work.held ?? 0)))] as const] : []),
      ...(isHelping ? [[fact.added, told(work.added ?? 0)] as const] : []),
    ];
    const did = { about: isHelping ? words.did.helping : words.did.plain, rows };
    const spoken = `${did.about} ${rows.map((row) => row.join(' ')).join(', ')}.`;
    return { ...thing, face: { ...face, did }, says: `${says} ${spoken}` };
  }

  /** What was dealt in the last wave, and who got through, with those who come next. */
  function past(thing: Thing, { tally, wave }: State): Thing {
    const book = tally?.waves[wave - 1];
    const deeds = book?.players[me];
    if ((thing.face.as !== 'coming' && thing.face.as !== 'scout') || !deeds) return thing;
    const through = Object.values(book.through).reduce((sum, count) => sum + count, 0);
    const line = words.past(wave, told(dealtBy(deeds)), through);
    return { ...thing, face: { ...thing.face, past: line }, says: `${thing.says}. ${line}` };
  }

  return {
    hear(state) {
      if (state.tally) hear(state);
    },
    with(things, state, how, chosen) {
      if (!state.tally) return things;
      if (how !== was) isOpen = undefined;
      was = how;
      const list = things.map((thing) => {
        if (chosen && (thing.id === 'card' || thing.id === 'facts')) return about(thing, state, chosen);
        // The wave that comes, small or told in full.
        return how !== 'off' ? past(thing, state) : thing;
      });
      const has = (id: string) => things.some((thing) => thing.id === id);
      const isAfter = how === 'after' && !isOn(state);
      const isWanted = (how === 'small' || how === 'open' || isAfter) && state.wave > 0;
      // Where only lights stand there is nothing to count, and the list would have no row.
      const isCounting = state.towers.some(({ player, kind }) => player === me && isShooterKind(kind));
      if (!isWanted || has('facts') || has('scout') || !isCounting) return list;
      // At a chosen cell its card has the room.
      return [...list, ...meter(state, chosen !== undefined, isAfter ? standInstead : standMeter)];
    },
    press(id) {
      if (id === 'meter') {
        isOpen = !isListOpen();
        ordered = Number.NEGATIVE_INFINITY;
        return 'folded';
      }
      const key = id.startsWith('tower-') ? id.slice('tower-'.length) : undefined;
      return of?.towers.find((tower) => hexKey(tower) === key);
    },
  };
}
