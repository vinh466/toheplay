// What is on the screen while one plays, as a list: what each thing shows, where it belongs, what it says to who cannot
// see it, and whether it can be pressed. One place decides where it stands (where.ts), one draws it (paint.ts), one
// takes touches and keys (press.ts). All read this list, so what is seen, pressed and spoken cannot differ. It knows no
// picture and no page. A new thing is a line here; what happens when it is pressed is a line in game.ts, by its id.
import type { EnemyKind } from '../../content/units.ts';
import type { Entry } from '../../rules/entry.ts';
import type { Phase, State } from '../../rules/game.ts';
import { UNIT } from '../../rules/hex.ts';
import type { Hour, Level } from '../../rules/level.ts';
import type { Block } from '../scene/place.ts';
import type { Copy } from '../ui/copy.ts';
import type { Boss } from './boss.ts';
import type { Icon } from './icons.ts';
import type { JourneyFace } from './journey.ts';
import type { Lent } from './paint.ts';
import type { Tone } from './skins.ts';
import type { Lay, Stand } from './where.ts';

/**
 * Q-068: what the keep has; the waves; the boss; time; people and the meter; the camera; what is next. Then the small map,
 * a line that tells something, a sign that points out of the screen; and what a screen over the land is made of.
 */
export type Place =
  | 'keep'
  | 'waves'
  | 'boss'
  | 'time'
  | 'people'
  | 'camera'
  | 'next'
  | 'map'
  | 'note'
  | 'edge'
  /** At the chosen cell: its buttons, its card; and the panel, with what there is to choose on it and what closes it. */
  | 'above'
  | 'below'
  | 'card'
  | 'facts'
  | 'choice'
  | 'close'
  | 'ground'
  | 'head'
  | 'middle'
  | 'around'
  | 'sheet'
  | 'corner'
  | 'row'
  /** Beside it stands what tells of it: a wave that comes, a step of the lesson. Then the islands, and more of a result. */
  | 'scout'
  | 'tip'
  | 'isle'
  | 'more'
  /** How strong the enemies shall be, on the plate of an island. */
  | 'grade'
  /** What one's towers do (figures.ts), over the small map. */
  | 'meter';

export interface Bead {
  readonly hour: Hour;
  readonly is: 'done' | 'now' | 'next' | 'to-come';
}
export interface Foes {
  readonly kind: EnemyKind;
  readonly count: number;
  /** The boss that leads them fills more of its picture. */
  readonly leads?: boolean;
}

/** How many of a kind a tower is good for: now, with what is looked at, and at most with what there is here. */
export interface Strength {
  readonly kind: EnemyKind;
  readonly now?: number;
  readonly next: number;
  readonly most: number;
}

/** How a thing looks. */
export type Face =
  /** A tile of the map: a picture, a short text, or a picture with its name under it. */
  | { readonly as: 'tile'; readonly tone: Tone; readonly icon?: Icon; readonly text?: string; readonly name?: string }
  | { readonly as: 'counts'; readonly lives: number; readonly gold: number }
  | { readonly as: 'waves'; readonly beads: readonly Bead[]; readonly text: string }
  /** Who it is, how much of its health is left, and where something happens. */
  | {
      readonly as: 'boss';
      readonly kind: EnemyKind;
      readonly name: string;
      readonly left: number;
      readonly marks: readonly number[];
    }
  | { readonly as: 'coming'; readonly title: string; readonly foes: readonly Foes[]; readonly past?: string }
  /** `line`: a second, smaller one under it. Without a tone it is what to do next. */
  | {
      readonly as: 'button';
      readonly icon: Icon;
      readonly text: string;
      readonly line?: string;
      readonly tone?: Tone;
    }
  /** The name of the game, a tile for each letter. */
  | { readonly as: 'letters'; readonly rows: readonly string[] }
  /** What comes after the first picture, with the file that draws it. */
  | JourneyFace
  | { readonly as: 'note'; readonly text: string }
  /** Points at a place out of sight. */
  | { readonly as: 'sign'; readonly text: string }
  | { readonly as: 'words'; readonly text: string; readonly line: string }
  | { readonly as: 'sheet'; readonly title: string }
  /** One setting: its name, a line about it, and its value. */
  | { readonly as: 'row'; readonly name: string; readonly line: string; readonly value: string }
  /** Something to do at a cell. The next touch does it when it is `ready`, or `sure` for what cannot be taken back. */
  | {
      readonly as: 'act';
      readonly picture?: string;
      readonly icon?: Icon;
      readonly name: string;
      readonly gold?: string;
      readonly is: 'plain' | 'ready' | 'sure' | 'locked';
      readonly isDear: boolean;
      readonly isAside: boolean;
    }
  /** What one would get. `lines`: every sentence that may stand there, for it keeps room for the longest. */
  | {
      readonly as: 'card';
      readonly name: string;
      readonly steps: readonly [number, number];
      readonly line: string;
      readonly lines: readonly string[];
      readonly about?: string;
      readonly strengths?: readonly Strength[];
      readonly numbers?: readonly (readonly [name: string, value: string])[];
      readonly hint: string;
      readonly isTrouble: boolean;
    }
  | {
      readonly as: 'facts';
      readonly title: string;
      readonly line: string;
      /** Both empty for one that fells nobody. */
      readonly about: string;
      readonly strengths: readonly Strength[];
      readonly rows: readonly (readonly [name: string, value: string])[];
      /** What the next levels are called, or that there is none. */
      readonly aheadIs: string;
      readonly ahead: readonly { readonly picture: string; readonly name: string }[];
      /** What it did so far. */
      readonly did?: { readonly about: string; readonly rows: readonly (readonly [name: string, value: string])[] };
    }
  /**
   * Drawn by a function that came with it, after the first picture. `data` is what it shows: another one, another
   * picture. The first of a list may place the whole list, and a panel what is on it.
   */
  | {
      readonly as: 'lent';
      readonly data: unknown;
      readonly draw: Lent;
      readonly stand?: Stand;
      readonly lay?: Lay;
    }
  | { readonly as: 'veil' }
  /** An element of the page itself, which stands where the list says. */
  | { readonly as: 'page' };

export interface Thing {
  readonly id: string;
  /** Of several in one place the first is the most important. */
  readonly place: Place;
  readonly face: Face;
  /** For who cannot see it. Without it the page says the same elsewhere. */
  readonly says?: string;
  /** It can be pressed; `off`: it is there, but leads nowhere now. */
  readonly press?: 'on' | 'off';
  /** Of several of which one holds: whether it is this one. */
  readonly isOn?: boolean;
  /** It is not there, and its place stays free, so that its neighbours do not move under a finger. */
  readonly isGone?: boolean;
  /** Another number than before is bad news: it turns red for a moment. */
  readonly alarm?: number;
  /** For an element of the page: how wide it is for its height. */
  readonly ratio?: number;
  /** Of what more there is to tell at an end: how high it would like to be, and the least it can be read at. */
  readonly height?: number;
  readonly least?: { readonly w: number; readonly h: number };
  /** For a tip: the thing it speaks of, where that is one of the list and no place of the land. */
  readonly by?: string;
  /** Where what it speaks of or points at would be, in the page's points from the picture's upper left corner. */
  readonly at?: { readonly x: number; readonly y: number };
  /** For a tip: what of the land it keeps off where there is room elsewhere, in the same points. */
  readonly off?: Block | undefined;
}

export interface Seen {
  readonly lives: number;
  readonly gold: number;
  /** The last one that was started; 0 before the first. */
  readonly wave: number;
  readonly waves: number;
  readonly phase: Phase;
  readonly speed: number;
  readonly hourOf: (wave: number) => Hour;
  /** The boss that leads a wave, if one does. */
  readonly leaderOf?: (wave: number) => EnemyKind | undefined;
  /** Through which gates a wave comes, where the land has more than one. */
  readonly entryOf?: (wave: number) => Entry | undefined;
  /** Who comes with the next wave, group by group. */
  readonly coming: readonly { readonly enemy: EnemyKind; readonly count: number }[];
  /** The boss of the wave under way. */
  readonly boss?: Boss | undefined;
  /** The player let time stand, and looks at the land. */
  readonly isStill: boolean;
  /** The panel of a tower is open: it takes the place of whatever is not needed to read it. */
  readonly isBook?: boolean;
  readonly note: string;
  /** What the next wave brings is told in full, and takes the place of whatever is not needed to read it. */
  readonly isLooking?: boolean;
  readonly view: {
    readonly isWhole: boolean;
    readonly isNearest: boolean;
    readonly hasHome: boolean;
    /** What only leads to the whole land has gone, a moment after one got there. */
    readonly isSettled: boolean;
  };
  readonly mapRatio: number;
  /** The small map has not come yet: its corner is kept for it. */
  readonly isMapLate?: boolean;
  readonly danger?: { readonly x: number; readonly y: number } | undefined;
}

/** The name of an island on the sea is a button with this before its place in the order. */
export const ISLE = 'isle-';

/** Enemies so near the keep, in cells of their road, are worth a sign. */
const DANGER = 6 * UNIT;
/** Enemies are about to reach the keep. */
export const isPressed = ({ foes }: Pick<State, 'foes'>, { map }: Pick<Level, 'map'>): boolean =>
  foes.some(({ road, distance }) => distance > (map.roads[road]?.length ?? 0) - DANGER);

/** Its bar is drawn again when it has got shorter by one of these. */
const BOSS_STEPS = 200;
/** Of a long game the string shows so many waves around the present one. */
const MOST_BEADS = 10;

function wavesOf({ wave, waves, phase, hourOf }: Seen, copy: Copy): Thing {
  const isOn = phase === 'wave';
  const shown = Math.min(waves, MOST_BEADS);
  const from = Math.max(0, Math.min(waves - shown, wave - 4));
  const beads = Array.from({ length: shown }, (_, i): Bead => {
    const n = from + i + 1;
    const is = n < wave || (n === wave && !isOn) ? 'done' : n === wave ? 'now' : n === wave + 1 && !isOn ? 'next' : '';
    return { hour: hourOf(n), is: is || 'to-come' };
  });
  return {
    id: 'waves',
    place: 'waves',
    face: { as: 'waves', beads, text: waves > shown ? `${wave}/${waves}` : '' },
    says: copy.waveOf(wave, waves),
  };
}

/** Everyone of the next wave, each kind once, in the order they come. */
export function foesOf(groups: Seen['coming']): Foes[] {
  const counts = new Map<EnemyKind, number>();
  for (const { enemy, count } of groups) counts.set(enemy, (counts.get(enemy) ?? 0) + count);
  return [...counts].map(([kind, count]) => ({ kind, count }));
}

/** What is known of a wave before it comes, but for who is in it. */
export type Ahead = Pick<Seen, 'hourOf' | 'leaderOf' | 'entryOf'>;
/**
 * What a wave that comes is called. Nothing on the land tells beforehand that it will be dark, or who leads it. Of its gates
 * the land tells: they are always said, and written only where nothing else is.
 */
export function nameOf(
  wave: number,
  { hourOf, leaderOf, entryOf }: Ahead,
  copy: Copy,
): { title: string; says: string } {
  const isNightfall = hourOf(wave) === 'night' && hourOf(wave - 1) !== 'night';
  const leader = leaderOf?.(wave);
  const entry = entryOf?.(wave);
  const gates = entry && entry.sides.length > 0 && copy.gates(entry.sides, entry.isAll);
  const written = [`${copy.wave} ${wave}`, isNightfall && copy.nightfall, leader && copy.enemies[leader]].filter(
    Boolean,
  );
  const all = [...written, ...(gates ? [gates] : [])].join(' · ');
  return { title: written.length > 1 ? written.join(' · ') : all, says: all };
}

const hornOf = (wave: number, copy: Copy): Thing => ({
  id: 'wave',
  place: 'next',
  face: { as: 'button', icon: 'horn', text: copy.horn },
  says: copy.start(wave),
  press: 'on',
});

export function playing(now: Seen, copy: Copy): Thing[] {
  const { lives, gold, wave, phase, speed, isStill, isBook = false, isLooking = false, note, view, danger, boss } = now;
  const list: Thing[] = [
    {
      id: 'counts',
      place: 'keep',
      face: { as: 'counts', lives, gold },
      says: copy.counts(lives, gold),
      alarm: lives,
    },
    // The panel of a tower takes their place, and what stands under them stays where it is.
    { ...wavesOf(now, copy), isGone: isBook },
  ];
  const tile = (id: string, place: Place, icon: Icon, says: string, more: Partial<Thing> = {}) =>
    list.push({ id, place, face: { as: 'tile', tone: 'tile', icon }, says, press: 'on', ...more });

  tile('pause', 'time', 'pause', copy.pause.open);
  list.push({
    id: 'speed',
    place: 'time',
    face: { as: 'tile', tone: 'tile', text: `${speed}×` },
    says: `${copy.speed} ${speed}×`,
    press: 'on',
  });
  if (boss) {
    const { kind, left, marks } = boss;
    const name = copy.enemies[kind];
    list.push({
      ...{ id: 'boss', place: 'boss', isGone: left === 0 },
      face: { as: 'boss', kind, name, left: Math.ceil(left * BOSS_STEPS) / BOSS_STEPS, marks },
      says: copy.bossLeft(name, Math.ceil(left * 20) * 5),
    });
  }
  if (note) list.push({ id: 'note', place: 'note', face: { as: 'note', text: note } });
  if (danger) {
    const says = copy.look.danger;
    list.push({ id: 'danger', place: 'edge', face: { as: 'sign', text: says }, says, press: 'on', at: danger });
  }

  if (isLooking) list.push(hornOf(wave + 1, copy));
  if (isBook || isLooking) return list.filter(({ place }) => place !== 'note');

  const wide = { press: view.isWhole ? 'off' : 'on', isGone: view.isWhole && view.isSettled } as const;
  tile('nearer', 'camera', 'nearer', copy.look.nearer, { press: view.isNearest ? 'off' : 'on' });
  tile('farther', 'camera', 'farther', copy.look.farther, wide);
  if (view.hasHome) tile('home', 'camera', 'home', copy.look.home);
  tile('whole', 'camera', 'whole', copy.look.whole, wide);
  if (!view.isWhole)
    list.push({ id: 'map', place: 'map', face: { as: 'page' }, ratio: now.mapRatio, isGone: now.isMapLate === true });

  if (isStill) {
    const text = copy.pause.on;
    list.push({ id: 'on', place: 'next', face: { as: 'button', icon: 'play', text }, says: text, press: 'on' });
  } else if (phase === 'ready') {
    const leader = now.leaderOf?.(wave + 1);
    const foes = foesOf(now.coming).map((one) => ({ ...one, leads: one.kind === leader }));
    const { title, says } = nameOf(wave + 1, now, copy);
    const who = foes.map(({ kind, count }) => `${count} ${copy.enemies[kind]}`).join(', ');
    list.push(
      { id: 'coming', place: 'next', face: { as: 'coming', title, foes }, says: `${says}: ${who}`, press: 'on' },
      hornOf(wave + 1, copy),
    );
  }
  return list;
}

/** What stands over the land while the player rests: a honeycomb around "go on". */
export interface Resting {
  readonly wave: number;
  readonly waves: number;
  /** The strength of the game; none where it goes without saying. */
  readonly named?: string | undefined;
  readonly isMuted: boolean;
  /** The player asked for a new game, and was asked back whether this one may go. */
  readonly isSure: boolean;
  /** What went wrong, in place of the hint. */
  readonly trouble?: string | undefined;
}

export function pause({ wave, waves, named, isMuted, isSure, trouble }: Resting, copy: Copy): Thing[] {
  const words = copy.pause;
  const told = [wave > 0 && copy.waveOf(wave, waves), named].filter(Boolean).join(' · ');
  const at = told && `${told}. `;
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
      face: { as: 'words', text: words.title, line: trouble ?? at + words.hint },
      says: `${words.title}. ${trouble ?? at}`,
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
    cell('islands', 'islands', words.islands),
    cell('invite', 'friend', words.invite),
  ];
}
