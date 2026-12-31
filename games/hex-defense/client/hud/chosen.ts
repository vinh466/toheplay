// What stands at a chosen cell, as things of the HUD (what.ts): a button for each action, a card that says what one would
// get, and the panel with all there is to know. It is told what the player looks at; it gives no order itself.
import { type FormId, statsOf } from '../../content/forms.ts';
import { isShooterKind, lightOf, rangeOf, TOWERS, type TowerKind } from '../../content/units.ts';
import { type State, towerAt } from '../../rules/game.ts';
import type { Hex } from '../../rules/hex.ts';
import type { Level } from '../../rules/level.ts';
import { litBy } from '../../rules/light.ts';
import { formsFor } from '../../rules/options.ts';
import type { Trials } from '../../rules/trial.ts';
import { LINE_IDS, LINES, roadSeen, type Worth, waveAhead } from '../../rules/worth.ts';
import type { ValueOf } from '../settings/list.ts';
import type { Copy } from '../ui/copy.ts';
import type { FormsWords } from '../ui/forms-words.ts';
import { type Action, calledOf, type Form, factsOf, formIn, told } from './actions.ts';
import type { Icon } from './icons.ts';
import type { Strength, Thing } from './what.ts';

export interface Looking {
  readonly level: Level;
  readonly state: State;
  readonly cell: Hex;
  readonly actions: readonly Action[];
  /** The action that is looked at. */
  readonly at?: string | undefined;
  /** The next touch on it does it. */
  readonly isReady: boolean;
  /** By a mouse, which says "click". */
  readonly isPointed: boolean;
  readonly says: ValueOf<'says'>;
  /** What plays the worth of a tower. Until it comes, and without it, its plain numbers are told. */
  readonly trials: Pick<Trials, 'worthOf'> | undefined;
  /** It did not come, so nobody waits for it. */
  readonly isMissing?: boolean;
  /** The words of the last forms, which come with that. */
  readonly forms?: FormsWords | undefined;
}

const ICON: Readonly<Record<string, Icon>> = {
  ...{ 'act-raise': 'raise', 'act-sell': 'sell', 'act-facts': 'facts' },
  ...{ 'act-form': 'form', 'act-aim': 'aim' },
};
export const pictureOf = ({ kind, level, form }: Form): string => form ?? `${kind}${level}`;

function spoken(strengths: readonly Strength[], copy: Copy): string {
  const { from } = copy.act;
  return strengths
    .map(({ kind, now, next }) => {
      const text = told(next, copy);
      return `${copy.enemies[kind]} ${now === undefined ? text : from(told(now, copy), text)}`;
    })
    .join(', ');
}

/** Of what is not known yet, or of nobody. */
const NOTHING: Worth = { crowd: 0, armour: 0, large: 0 };
/** How many of each it is good for: now, with what is looked at, and at most with what there is here. */
export function strengthsOf(now: Worth | undefined, next: Worth, all: readonly Worth[]): Strength[] {
  return LINE_IDS.map((line) => ({
    kind: LINES[line].enemy,
    ...(now && { now: now[line] }),
    next: next[line],
    most: Math.max(next[line], ...all.map((each) => each[line])),
  }));
}

/**
 * What one that lights is there for: how much of the road, and how far around. For what is only looked at (`isNew`) it
 * is how much more, for beside the keep or another light it may be nothing, and by day one cannot see that. `before`:
 * what stands there now.
 */
function lightsOf(looking: Looking, form: Form, isNew: boolean, before: Form | undefined, copy: Copy) {
  const { level, state, cell } = looking;
  const { fact } = copy.act;
  const lit = isNew ? litBy(level.map, state.towers) : undefined;
  const road = roadSeen(level, cell, lightOf(TOWERS[form.kind][form.level]), lit);
  return [[isNew ? fact.lightsMore : fact.lights, fact.cells(String(road))] as const, ...changed(form, before, copy)];
}

/** The numbers of a tower, and what they were before it was raised. */
function changed(form: Form, before: Form | undefined, copy: Copy): (readonly [string, string])[] {
  const old = before ? factsOf(before, copy) : [];
  return factsOf(form, copy)
    .slice(0, 3)
    .map(([fact, value], i) => {
      const was = old[i]?.[1];
      return [fact, was === undefined || was === value ? value : `${bare(was)} → ${value}`];
    });
}

const levelsOf = (kind: TowerKind): number[] => TOWERS[kind].map((_, level) => level);
/** There is a level after its own. */
const canRise = ({ kind, level }: Form): boolean => level < TOWERS[kind].length - 1;
const aboutOf = ({ kind, form }: Form, copy: Copy, forms: FormsWords | undefined): string =>
  (form && forms?.about[form]) ?? copy.about[kind];

function card(looking: Looking, copy: Copy): Thing | undefined {
  const { level, state, cell, actions, at, isReady, isPointed, says, trials, isMissing } = looking;
  const words = copy.act;
  const tower = towerAt(state, cell);
  const own: Form | undefined = tower && formIn(tower);
  const action = actions.find(({ id }) => id === at);
  const first = actions.find(({ form }) => form)?.form;
  const form = action?.form ?? own ?? first;
  if (!form) return undefined;
  // A free cell keeps the card's room until something is looked at.
  const isGone = !own && !action;
  const name = (form.form && looking.forms?.names[form.form]) ?? copy.towers[form.kind];
  const about = aboutOf(form, copy, looking.forms);
  const isNew = action?.form !== undefined;
  const before = isNew ? own : undefined;

  let strengths: Strength[] | undefined;
  let numbers: (readonly [string, string])[] | undefined;
  if (says !== 'line' && !isGone && !isShooterKind(form.kind)) {
    // It fells nobody: noughts would say that it is worth nothing.
    numbers = lightsOf(looking, form, isNew, before, copy);
  } else if (says === 'worth' && trials) {
    const worth = (of: Form) => trials.worthOf(state, cell, of.kind, of.level, of.form);
    const others = own
      ? [own.form ? own : { ...own, level: levelsOf(own.kind).length - 1 }]
      : actions.flatMap((one) => one.form ?? []);
    strengths = isGone
      ? strengthsOf(undefined, NOTHING, [])
      : strengthsOf(before && worth(before), worth(form), others.map(worth));
  } else if (says !== 'line') {
    numbers = changed(form, before, copy);
  }

  const isAsking = action?.asks === true && isReady;
  let hint = '';
  if (action && action.can === 'dear') hint = words.missing(action.missing);
  else if (action && isAsking) hint = words.sell(action.gain ?? 0);
  else if (action?.form && isReady) hint = (isPointed ? words.click : words.again)[own ? 'raise' : 'build'];
  else if (own && !canRise(own)) {
    // Where it may still take a last form the button says so, unless what knows them has not come.
    if (own.form || formsFor(own.kind, state.options).length === 0) hint = copy.highest;
    else if (!looking.forms) hint = isMissing ? words.worthMissing : copy.loading;
  }

  const wave = waveAhead(level, state);
  const steps = [form.level + 1, TOWERS[form.kind].length] as const;
  const what = strengths
    ? `${words.worth(wave)} ${spoken(strengths, copy)}`
    : (numbers ?? []).map((one) => one.join(' '));
  return {
    id: 'card',
    place: 'card',
    face: {
      as: 'card',
      name,
      steps,
      line: about,
      lines: own ? [about] : actions.flatMap(({ form }) => (form ? copy.about[form.kind] : [])),
      ...(strengths && { about: words.worth(wave), strengths }),
      ...(numbers && { numbers }),
      hint,
      isTrouble: action?.can === 'dear',
    },
    says: `${calledOf(form, copy, looking.forms)}. ${about} ${[what].flat().join(', ')}. ${isAsking ? `${words.sure} ` : ''}${hint}`,
    ...(isGone && { isGone }),
  };
}

/** A number without its unit, which stands once at the end of the line. */
const bare = (value: string) => (/^[+\d]/.test(value) ? (value.split(' ')[0] ?? value) : value);

/** The buttons and the card. */
export function around(looking: Looking, copy: Copy): Thing[] {
  const { actions, at, isReady } = looking;
  const buttons = actions.map((action): Thing => {
    const { id, side, name, price, gain, can, form } = action;
    const isAt = id === at;
    const isSure = isAt && isReady && action.asks === true;
    const isTower = form && id !== 'act-raise';
    const amount = price ?? gain;
    const says = [
      isSure ? copy.act.sure : name,
      ...(amount === undefined ? [] : [copy.act.gold(amount, gain !== undefined)]),
      ...(can === 'dear' ? [copy.act.missing(action.missing)] : []),
    ].join(', ');
    return {
      id,
      place: side,
      face: {
        as: 'act',
        ...(isTower ? { picture: pictureOf(form) } : { icon: ICON[id] ?? 'facts' }),
        name: isTower ? '' : isSure ? copy.act.sure : name,
        ...(amount !== undefined && { gold: `${gain === undefined ? '' : '+'}${amount}` }),
        is: isAt ? (can === 'dear' ? 'locked' : isReady ? (action.asks ? 'sure' : 'ready') : 'plain') : 'plain',
        isDear: can === 'dear',
        // While one is looked at, the others step back.
        isAside: at !== undefined && !isAt,
      },
      says,
      press: 'on',
    };
  });
  const own = card(looking, copy);
  return own ? [...buttons, own] : buttons;
}

/** All there is to know of the tower that stands there. */
export function facts({ level, state, cell, trials, isMissing = false, forms }: Looking, copy: Copy): Thing[] {
  const tower = towerAt(state, cell);
  if (!tower) return [];
  const words = copy.act;
  const { kind } = tower;
  const own = formIn(tower);
  const levels = levelsOf(kind);
  const isShooting = isShooterKind(kind);
  const [now, most] =
    trials && isShooting
      ? [tower.level, levels.length - 1].map((at) => trials.worthOf(state, cell, kind, at, own.form))
      : [];
  const instead = !isShooting || trials ? undefined : isMissing ? '–' : '…';
  const strengths = isShooting ? strengthsOf(undefined, now ?? NOTHING, [most ?? NOTHING]) : [];
  const stats = statsOf(own);
  const title = calledOf(own, copy, forms);
  const line = aboutOf(own, copy, forms);
  const about = !isShooting ? '' : instead === '–' ? words.worthMissing : words.worth(waveAhead(level, state));
  const [does, far] = isShooting ? (['sees', rangeOf(stats)] as const) : (['lights', lightOf(stats)] as const);
  const road = words.fact.cells(String(roadSeen(level, cell, far)));
  const rows = [...factsOf(own, copy, forms), [words.fact[does], road] as const];
  const ahead = levels
    .filter((at) => at > tower.level)
    .map((at) => ({ picture: pictureOf({ kind, level: at }), name: words.levelAt(at + 1) }));
  // After the last level come its last forms, where there are any.
  const last = canRise(own) || own.form || !forms ? [] : formsFor(kind, state.options);
  const lastAhead = last.map((form: FormId) => ({ picture: form, name: forms?.names[form] ?? '' }));
  const aheadIs = ahead.length > 0 ? words.ahead : last.length > 0 ? (forms?.ahead ?? '') : copy.highest;
  return [
    {
      id: 'facts',
      place: 'facts',
      face: { as: 'facts', title, line, about, strengths, instead, rows, ahead: [...ahead, ...lastAhead], aheadIs },
      says: `${title}. ${line} ${instead === '…' ? '' : `${about} ${now ? `${spoken(strengths, copy)}. ` : ''}`}${rows.map((row) => row.join(' ')).join(', ')}.`,
    },
    {
      id: 'close',
      place: 'close',
      face: { as: 'tile', tone: 'tile', icon: 'close' },
      says: copy.close,
      press: 'on',
    },
  ];
}
