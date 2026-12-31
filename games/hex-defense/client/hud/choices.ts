// The sheet for what needs a choice at a tower: which last form it takes, and whom it aims at. A tile only shows, and for
// a form the amber button takes it, for it stays to the end of the game; an aim changes nothing for good, so there the
// tile is all it needs. As things of the HUD (what.ts), like the panel with the facts (chosen.ts), whose place it has.
// It comes after the first picture. No page here, so a test asks it.
import { AIMS, type FormId, formOf, statsOf } from '../../content/forms.ts';
import { isShooter } from '../../content/units.ts';
import { allowed, type Command, type State, type Tower, towerAt, upgradeCost } from '../../rules/game.ts';
import type { Level } from '../../rules/level.ts';
import { formsFor } from '../../rules/options.ts';
import { aimOf } from '../../rules/shooting.ts';
import { waveAhead } from '../../rules/worth.ts';
import type { Copy } from '../ui/copy.ts';
import type { FormsWords } from '../ui/forms-words.ts';
import { type Action, calledOf, formIn, opening, told } from './actions.ts';
import { layAims, layForms } from './choices-lay.ts';
import { drawAim, drawForm, drawSheet, drawTake } from './choices-paint.ts';
import { type Looking, pictureOf, strengthsOf } from './chosen.ts';
import type { Thing } from './what.ts';

/** A last form that a tower of the highest level may take, and what is in the way. */
export interface Choice {
  readonly form: FormId;
  readonly price: number;
  readonly missing: number;
  /** The player has one, and may have no other. */
  readonly isTaken: boolean;
  readonly can: boolean;
  readonly order: Command;
}
/** None below the highest level, once it has one, and where there are none. */
export function choicesOf(level: Level, state: State, tower: Tower): Choice[] {
  if (tower.form || upgradeCost(tower) !== undefined) return [];
  const gold = state.gold[tower.player] ?? 0;
  const rich = { ...state, gold: state.gold.map(() => Number.MAX_SAFE_INTEGER) };
  return formsFor(tower.kind, state.options).map((form) => {
    const order = { type: 'form', player: tower.player, q: tower.q, r: tower.r, form } as const;
    const price = formOf(form).cost;
    const isTaken = !allowed(level, rich, order);
    return { form, price, missing: Math.max(0, price - gold), isTaken, can: allowed(level, state, order), order };
  });
}

/** What a tower offers beside raising and selling: a last form until it has one, and whom it aims at. */
export const moreAt =
  (words: FormsWords) =>
  (level: Level, state: State, tower: Tower): Action[] => {
    const forms = choicesOf(level, state, tower);
    // Its price is on the sheet. Where each one it could take is taken, one may still read why.
    const left = forms.flatMap(({ isTaken, missing }) => (isTaken ? [] : [missing]));
    const { player, q, r } = tower;
    return [
      ...(forms.length > 0 ? [opening('form', words.form, left.length > 0 ? Math.min(...left) : 0)] : []),
      // One aim holds, so any other can be ordered, unless its player may not say or it takes nobody first.
      ...(AIMS.some((aim) => allowed(level, state, { type: 'aim', player, q, r, aim }))
        ? [opening('aim', words.aim.name)]
        : []),
    ];
  };

/** The button that takes the form one looks at, and the tiles. */
export const TAKE = 'act-take';
const FORM = 'act-form-';
const AIM = 'act-aim-';
/** What a touch on the sheet means: another form is looked at, or an order. The aim that holds already is neither. */
export function meant(
  id: string,
  tower: Tower,
  picked: FormId | undefined,
): { picked: FormId } | { order: Command } | undefined {
  const { player, q, r } = tower;
  if (id.startsWith(FORM)) return { picked: id.slice(FORM.length) as FormId };
  const aim = AIMS.find((one) => id === AIM + one);
  if (aim) return aim === aimOf(tower) ? undefined : { order: { type: 'aim', player, q, r, aim } };
  return picked && { order: { type: 'form', player, q, r, form: picked } };
}

/** Shown first is one that can be had, or that will be with more gold, or else the first. */
export function firstOf(level: Level, state: State, tower: Tower): FormId | undefined {
  const choices = choicesOf(level, state, tower);
  return (choices.find(({ can }) => can) ?? choices.find(({ isTaken }) => !isTaken) ?? choices[0])?.form;
}

const closing = (copy: Copy): Thing => ({
  id: 'close',
  place: 'close',
  face: { as: 'tile', tone: 'tile', icon: 'close' },
  says: copy.close,
  press: 'on',
});

/** `hasLooks`: their pictures are here. */
export function choosing(
  looking: Looking,
  picked: FormId | undefined,
  hasLooks: boolean,
  words: FormsWords,
  copy: Copy,
): Thing[] {
  const { level, state, cell, trials } = looking;
  const tower = towerAt(state, cell);
  const choices = tower ? choicesOf(level, state, tower) : [];
  const at = choices.find(({ form }) => form === picked) ?? choices[0];
  if (!tower || !at) return [];
  const [name, about] = [words.names[at.form], words.about[at.form]];
  const wave = waveAhead(level, state);
  const worth = trials && ((form?: FormId) => trials.worthOf(state, cell, tower.kind, tower.level, form));
  // The bars are as long for one as for another, so that one can compare from tile to tile.
  const strengths =
    worth &&
    strengthsOf(
      worth(),
      worth(at.form),
      choices.map(({ form }) => worth(form)),
    ).map((one) => ({ ...one, text: [told(one.now ?? 0, copy), told(one.next, copy)] as const }));
  const each = words.worth(wave, state.phase === 'ready');
  const missing = copy.act.missing(at.missing);
  const take = at.isTaken ? words.once : at.missing > 0 ? missing : words.take(name);
  const changes = (strengths ?? [])
    .map(
      ({ kind, now = 0, next, text }) => `${copy.enemies[kind]} ${(next < now ? words.less : copy.act.from)(...text)}`,
    )
    .join(', ');
  const sheet = {
    title: words.title(copy.towers[tower.kind]),
    note: words.note,
    line: about,
    lines: choices.map(({ form }) => words.about[form]),
    about: each,
    strengths,
  };
  return [
    {
      id: 'facts',
      place: 'facts',
      face: { as: 'lent', data: sheet, draw: drawSheet(sheet), lay: layForms(sheet) },
      says: `${sheet.title}. ${sheet.note} ${name}: ${about}${changes ? ` ${each} ${changes}.` : ''}`,
    },
    closing(copy),
    ...choices.map(({ form, price, missing, isTaken }): Thing => {
      const isPicked = form === at.form;
      const why = isTaken ? words.taken : '';
      const tile = { picture: pictureOf({ ...formIn(tower), form }), hasLooks, name: words.names[form], why };
      const face = { ...tile, gold: String(price), isDear: missing > 0, isPicked };
      const says = [tile.name, why || copy.act.gold(price, false), ...(isPicked ? [words.picked] : [])].join(', ');
      return {
        id: `${FORM}${form}`,
        place: 'choice',
        face: { as: 'lent', data: face, draw: drawForm(face) },
        says: `${says}. ${words.about[form]}`,
        press: 'on',
      };
    }),
    {
      id: TAKE,
      place: 'choice',
      face: { as: 'lent', data: { take, can: at.can }, draw: drawTake(take, at.can ? String(at.price) : '') },
      says: at.can ? `${take}, ${copy.act.gold(at.price, false)}. ${words.note}` : take,
      press: at.can ? 'on' : 'off',
    },
  ];
}

const isFrost = (tower: Tower): boolean => {
  const stats = statsOf(tower);
  return isShooter(stats) && stats.slow > 0;
};

export function aiming({ state, cell }: Looking, words: FormsWords, copy: Copy): Thing[] {
  const tower = towerAt(state, cell);
  if (!tower) return [];
  const { title, names, about, frost, any, holds } = words.aim;
  const held = aimOf(tower);
  const note = `${isFrost(tower) ? frost : ''} ${any}`.trim();
  const name = tower.form ? calledOf(formIn(tower), copy, words) : copy.towers[tower.kind];
  const sheet = { title: title(name), line: about[held], note, lines: AIMS.map((aim) => about[aim]) };
  return [
    {
      id: 'facts',
      place: 'facts',
      face: { as: 'lent', data: sheet, draw: drawSheet(sheet), lay: layAims(sheet) },
      says: `${sheet.title} ${names[held]}: ${sheet.line} ${note}`,
    },
    closing(copy),
    ...AIMS.map((aim): Thing => {
      const face = { aim, name: names[aim], isPicked: aim === held };
      return {
        id: `${AIM}${aim}`,
        place: 'choice',
        face: { as: 'lent', data: face, draw: drawAim(face) },
        says: `${names[aim]}${aim === held ? `, ${holds}` : ''}. ${about[aim]}`,
        press: 'on',
      };
    }),
  ];
}
