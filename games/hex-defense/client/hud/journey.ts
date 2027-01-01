// The screens around a game, each a list of things as in what.ts: the islands, the end of a level, what the next wave
// brings, and a step of the lesson. They come after the first picture, with where they stand (journey-where.ts) and how
// they look (journey-paint.ts). Pure: they are told what there is, and know no save and no flow.
import { GRADES, type GradeId } from '../../content/grades.ts';
import { LAMPS, type Lamp } from '../../content/lamps.ts';
import type { EnemyKind, TowerKind } from '../../content/units.ts';
import type { Copy } from '../ui/copy.ts';
import { JOURNEY_WORDS } from '../ui/journey-words.ts';
import { TITLE_WORDS } from '../ui/title-words.ts';
import { natureOf } from './foes.ts';
import type { Icon } from './icons.ts';
import type { Tone } from './skins.ts';
import { type Ahead, foesOf, ISLE, nameOf, type Seen, type Thing } from './what.ts';

/** Someone who comes, or who got through: the picture, how many, what it is good at and what stops it. */
export interface Known {
  readonly kind: EnemyKind;
  readonly name: string;
  readonly count: number;
  readonly good: string;
  /** Empty for a boss and for those it calls: what stops them is for the player to find out. */
  readonly stops: string;
}

/** All that can stand on the plate of an island, whichever is chosen: the plate has one size for all of them. */
export interface Ashore {
  readonly names: readonly string[];
  readonly hints: readonly string[];
  readonly abouts: readonly string[];
  /** Under the words of the large button. */
  readonly lines: readonly string[];
}

/** How the things of these screens look (journey-paint.ts). */
export type JourneyFace =
  /** A line beside what it speaks of. */
  | { readonly as: 'tip'; readonly text: string }
  /** `past`: a line about the wave before, for whoever counts. */
  | { readonly as: 'scout'; readonly title: string; readonly foes: readonly Known[]; readonly past?: string }
  /** An island's name on the sea, over its lamps, lit or not, or over a lock. */
  | {
      readonly as: 'isle';
      readonly name: string;
      readonly lamps: readonly boolean[];
      readonly isOpen: boolean;
      readonly isPicked: boolean;
    }
  | { readonly as: 'sum'; readonly text: string }
  /** The plate of the chosen island. `about`: what the chosen strength means; nothing where there is none to choose. */
  | {
      readonly as: 'harbour';
      readonly name: string;
      readonly hint: string;
      readonly about: string;
      readonly ashore: Ashore;
    }
  /** On it, where the strengths would be: what opens an island that is closed. */
  | { readonly as: 'shut'; readonly text: string }
  /** One of the strengths, side by side: which of how many, and the one that is chosen, both from 0. */
  | { readonly as: 'grade'; readonly text: string; readonly at: number; readonly of: number; readonly chosen: number }
  /** How it ended. */
  | { readonly as: 'ending'; readonly title: string; readonly lines: readonly string[]; readonly about: string }
  /** `order`: they light one after the other. */
  | { readonly as: 'lamp'; readonly text: string; readonly isLit: boolean; readonly order: number }
  | { readonly as: 'known'; readonly who: Known };

const button = (id: string, icon: Icon, text: string, more: { line?: string; tone?: Tone; isOff?: boolean } = {}) => {
  const { line, tone, isOff = false } = more;
  return {
    id,
    place: 'next',
    face: { as: 'button', icon, text, ...(line && { line }), ...(tone && { tone }) },
    says: line ? `${text}. ${line}` : text,
    press: isOff ? 'off' : 'on',
  } as const satisfies Thing;
};
const small = (id: string, place: 'corner' | 'scout', icon: Icon, says: string, press: 'on' | 'off' = 'on'): Thing => ({
  id,
  place,
  face: { as: 'tile', tone: 'tile', icon },
  says,
  press,
});

/** The land that is still to come has only a word. */
const SOON = (name: string): JourneyFace => ({ as: 'isle', name, lamps: [], isOpen: true, isPicked: false });

export interface Isle {
  /** Nothing for a land that is only tried. */
  readonly name: string | undefined;
  readonly hint: string;
  readonly lamps: readonly Lamp[];
  readonly isOpen: boolean;
  /** A game at "Khó" there would be one by other rules than the map's, which gives no lamps. */
  readonly isFree?: boolean;
  /** Where its name is on the glass, in the page's points; nothing where it is out of sight. */
  readonly at: Thing['at'];
}
export interface Sailing {
  readonly isles: readonly Isle[];
  readonly picked: number;
  /** The game that is under way, and on which of them. */
  readonly under:
    | { readonly index: number; readonly wave: number; readonly waves: number; readonly grade: GradeId }
    | undefined;
  /** To leave that game was asked for, and asked back. */
  readonly isSure: boolean;
  /** The strength that is chosen for the picked one: of the game under way, or of the next. */
  readonly grade: GradeId;
  /** Where the sea goes on after the last one. */
  readonly beyond: Thing['at'];
  readonly note: string;
}

export function islands(sailing: Sailing, copy: Copy): Thing[] {
  const { isles, picked, under, isSure, grade, beyond, note } = sailing;
  const words = JOURNEY_WORDS[copy.locale];
  const nameOf = (index: number) => isles[index]?.name ?? words.land(index + 1);
  const here = isles[picked];
  if (!here) return [];
  const lit = isles.reduce((sum, { lamps }) => sum + lamps.length, 0);
  const all = isles.length * LAMPS.length;
  const lampsOf = ({ lamps }: Isle) => (lamps.length > 0 ? lamps.map((lamp) => words.lamp[lamp]).join(', ') : '');

  /** Of the game under way: where it is, and what one would leave. */
  const lines = under
    ? [words.wave(under.wave, under.waves), words.dropped(nameOf(under.index), under.wave, under.waves)]
    : [];
  const [wave = '', dropped = ''] = lines;
  let sail: Thing = button('sail', 'play', words.enter);
  if (!here.isOpen) sail = button('sail', 'lock', words.closed, { tone: 'off', isOff: true });
  else if (under?.index === picked && under.grade === grade) sail = button('sail', 'play', words.on, { line: wave });
  else if (under && isSure) sail = button('sail', 'door', words.drop, { line: dropped, tone: 'away' });
  else if (under?.index === picked) sail = button('sail', 'again', words.anew);
  else if (here.lamps.length > 0) sail = button('sail', 'again', words.again);

  const isMore = !here.isFree && !here.lamps.includes('hard');
  const names = TITLE_WORDS[copy.locale].grades;
  const grades = GRADES.map(
    (id, at): Thing => ({
      id: `grade-${id}`,
      place: 'grade',
      face: { as: 'grade', text: names[id], at, of: GRADES.length, chosen: GRADES.indexOf(grade) },
      says: `${names[id]}. ${words.grade[id](isMore)}`,
      press: 'on',
      isOn: id === grade,
    }),
  );
  const opens = here.isOpen ? '' : words.opens(nameOf(picked - 1));
  const hint = here.isOpen ? here.hint : '';
  const strength = here.isOpen ? words.strength(names[grade]) : '';
  const told = [words.place(picked + 1, isles.length), nameOf(picked), hint, opens, strength, lampsOf(here)]
    .filter(Boolean)
    .join('. ')
    // Some are whole sentences already.
    .replaceAll(/([.?])\. /g, '$1 ');
  const ashore: Ashore = {
    names: isles.map((_, i) => nameOf(i)),
    hints: isles.map((isle) => isle.hint),
    abouts: GRADES.map((id) => words.grade[id](true)),
    lines,
  };
  return [
    { id: 'sea', place: 'ground', face: { as: 'page' }, ratio: 1 },
    small('back', 'corner', 'back', copy.close),
    { id: 'sum', place: 'corner', face: { as: 'sum', text: `${lit}/${all}` }, says: words.lamps(lit, all) },
    ...(note ? [{ id: 'note', place: 'note', face: { as: 'note', text: note } } as const] : []),
    ...isles.flatMap((isle, i): Thing[] => {
      const { lamps, isOpen, at } = isle;
      if (!at) return [];
      const name = nameOf(i);
      const lit = LAMPS.map((lamp) => lamps.includes(lamp));
      const says = `${name}. ${isOpen ? lampsOf(isle) : words.closed}`;
      const face: JourneyFace = { as: 'isle', name, isOpen, isPicked: i === picked, lamps: lit };
      return [{ id: `${ISLE}${i}`, place: 'isle', face, says, press: 'on', at }];
    }),
    ...(beyond ? [{ id: 'soon', place: 'isle', face: SOON(words.soon), at: beyond } as const] : []),
    {
      id: 'harbour',
      place: 'head',
      face: { as: 'harbour', name: nameOf(picked), hint, about: here.isOpen ? words.grade[grade](isMore) : '', ashore },
      says: told,
    },
    ...(isles.length > 1
      ? [
          small('before', 'corner', 'back', words.before, picked === 0 ? 'off' : 'on'),
          small('after', 'corner', 'next', words.after, picked === isles.length - 1 ? 'off' : 'on'),
        ]
      : []),
    ...(here.isOpen ? grades : [{ id: 'shut', place: 'grade', face: { as: 'shut', text: opens } } as const]),
    sail,
  ];
}

export interface Ended {
  readonly isWon: boolean;
  readonly lives: number;
  /** The wave it came to, of so many. */
  readonly wave: number;
  readonly waves: number;
  readonly lamps: readonly Lamp[];
  /** Those this game could have won. */
  readonly winnable: readonly Lamp[];
  /** Who got through, the worst first. */
  readonly through: readonly { readonly kind: EnemyKind; readonly count: number }[];
  readonly towers: readonly TowerKind[];
  /** What is said where other rules than the map's gave no lamps: in the place of these. */
  readonly free?: string | undefined;
  /** No island comes after it so far: told to who won it. */
  readonly isLast: boolean;
  /** The next island, if there is one and it was won. */
  readonly next: { readonly name: string | undefined; readonly number: number } | undefined;
  /** A list that stands under what happened, for whoever counts more of a game than this. */
  readonly more?: readonly Thing[];
}

export function ending(ended: Ended, copy: Copy): Thing[] {
  const { isWon, lives, wave, waves, lamps, winnable, free, through, towers, isLast, next, more = [] } = ended;
  const words = JOURNEY_WORDS[copy.locale];
  const title = isWon ? copy.won : copy.lost;
  const line = isWon ? copy.wonLine(lives, waves) : copy.lostLine(wave);
  const lines = isWon && free ? [line, free] : isWon && isLast ? [line, `${words.soon}.`] : [line];
  const about = !isWon && through.length > 0 ? words.through : '';
  const again = button('again', 'again', words.again, isWon && next ? { tone: 'tile' } : {});
  const onwards = next && button('next', 'next', words.next, { line: next.name ?? words.land(next.number) });
  return [
    { id: 'ending', place: 'head', face: { as: 'ending', title, lines, about }, says: [title, ...lines].join(' ') },
    ...(isWon
      ? (free ? [] : winnable).map((lamp, order): Thing => {
          const isLit = lamps.includes(lamp);
          const says = `${words.lamp[lamp]}: ${isLit ? words.lit : words.unlit}`;
          return {
            id: `lamp-${lamp}`,
            place: 'middle',
            face: { as: 'lamp', text: words.lamp[lamp], isLit, order },
            says,
          };
        })
      : through.map(({ kind, count }): Thing => {
          const who = knownOf(kind, count, towers, copy);
          return { id: `through-${kind}`, place: 'around', face: { as: 'known', who }, says: tell(who) };
        })),
    ...more.map((thing) => ({ ...thing, place: 'more' as const })),
    ...(isWon && onwards ? [onwards, again] : [again]),
    button('islands', 'islands', words.title, { tone: 'tile' }),
  ];
}

function knownOf(kind: EnemyKind, count: number, open: readonly TowerKind[], copy: Copy): Known {
  const words = JOURNEY_WORDS[copy.locale];
  const { trait, harm, stops, isPair, callsArmoured, escapesPoison } = natureOf(kind, open);
  return {
    ...{ kind, name: copy.enemies[kind], count },
    good: words.good[trait](harm, callsArmoured || escapesPoison),
    stops: stops
      ? words.stops(
          stops.map((tower) => copy.towers[tower]),
          isPair,
        )
      : '',
  };
}
const tell = ({ name, count, good, stops }: Known) => `${count} ${name}. ${good}.${stops && ` ${stops}.`}`;

/** What the next wave brings, in full. */
export function scouting(
  groups: Seen['coming'],
  wave: number,
  towers: readonly TowerKind[],
  copy: Copy,
  of: Ahead = { hourOf: () => 'day' },
): Thing[] {
  const foes = foesOf(groups).map(({ kind, count }) => knownOf(kind, count, towers, copy));
  const { title, says: name } = nameOf(wave, of, copy);
  const says = `${name}. ${foes.map(tell).join(' ')}`;
  return [
    { id: 'scout', place: 'scout', face: { as: 'scout', title, foes }, says },
    small('seen', 'scout', 'close', JOURNEY_WORDS[copy.locale].close),
  ];
}

/** One line of the lesson, at a place of the land or at another thing of the list. */
export const tip = (text: string, where: Pick<Thing, 'at' | 'by' | 'off'>): Thing => ({
  id: 'tip',
  place: 'tip',
  face: { as: 'tip', text },
  ...where,
});
