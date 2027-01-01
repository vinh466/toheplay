// Acting on a chosen cell: which one it is, what was touched there, and what the next touch does. It gives no order to
// the rules itself, and draws nothing: it says what stands around the cell (`things`) and on it (`preview`).
import { statsOf } from '../content/forms.ts';
import { lightOf, rangeOf } from '../content/units.ts';
import { allowed, type Command, type State, towerAt } from '../rules/game.ts';
import { type Hex, hexKey, sameHex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import type { Trials } from '../rules/trial.ts';
import { type Action, actionsOf, calledOf, type Form, formIn, formsAt, type Panel } from './hud/actions.ts';
import { around, type Looking } from './hud/chosen.ts';
import { SURE_MS } from './hud/double.ts';
import type { Hud } from './hud/hud.ts';
import type { Thing } from './hud/what.ts';
import type { Late } from './menus.ts';
import type { LevelScene, Preview } from './scene/scene.ts';
import type { Settings } from './settings/store.ts';
import type { Copy } from './ui/copy.ts';

/** Between two answers that are found before they are asked for, there is time for a picture. */
const FORESEE_MS = 40;

export interface Acting {
  readonly chosen: Hex | undefined;
  /** A panel of the chosen tower is open. */
  readonly isBook: boolean;
  /** Another cell, or none. The chosen one again lets go of it, and so does one that can hold nothing. */
  choose(hex: Hex | undefined): void;
  /** A button of the cell is pressed. `isDouble`: by the second half of a double click. */
  act(id: string, isDouble: boolean): void;
  /** Its button by number, from 1. */
  actAt(number: number): void;
  /** A mouse came to one of its buttons, or left it. */
  point(id: string, isOn: boolean): void;
  /** Out of what is open at the cell, one step at a time; false when nothing is. */
  stepBack(): boolean;
  letGo(): void;
  /** This order was carried out. */
  done(order: Command): void;
  /** The land glides so far that all that stands around the cell is on the glass, and comes back without one. */
  arrange(): void;
  /** What stands around the cell, for the HUD. */
  things(): Thing[];
  /** What of it the scene shows on the land. */
  preview(): Preview | undefined;
  /** The HUD has placed its buttons: a mouse is told that it came to one, but not that the button went. */
  placed(): void;
  /** What stands or may stand there, for the room it takes. */
  forms(): Form[];
}

/** What of it comes after the first picture. */
export type ActingLate = Pick<Late, 'createTrials' | 'FORMS_WORDS' | 'moreAt' | 'openSheet'>;

export interface ActingOf {
  readonly level: Level;
  readonly me: number;
  readonly copy: Copy;
  readonly settings: Settings;
  readonly hud: Pick<Hud, 'boxOf' | 'focus' | 'glide'>;
  state(): State;
  scene(): LevelScene;
  /** All that stands on the glass with the cell, to find how far the land must glide. */
  all(): readonly Thing[];
  /** Nothing lies over the land. */
  isOnLand(): boolean;
  /** What came after the first picture, once it did. */
  late(): ActingLate | undefined;
  /** That did not come, and nobody waits for it. */
  isMissing(): boolean;
  /** Asks for the looks of the last forms again, if they did not come. */
  seek(): void;
  give(order: Command): void;
  say(text: string): void;
  ring(sound: 'press' | 'refused' | 'tile'): void;
  /** Something else is to be seen now. */
  changed(): void;
}

export function createActing(needs: ActingOf): Acting {
  const { level, me, copy, settings, hud, state, scene, all, isOnLand, late, isMissing, seek } = needs;
  const { give, say, ring, changed } = needs;
  let chosen: Hex | undefined;
  /** What was touched first, and when: the next touch does it. */
  let touched: { readonly id: string; readonly at: number } | undefined;
  /** What a mouse is on. */
  let pointed: string | undefined;
  /** The panel that is open, and for one with a choice its sheet. */
  let open: Panel | undefined;
  let sheet: ReturnType<ActingLate['openSheet']> | undefined;
  let played: Trials | undefined;
  const trials = () => {
    played ??= late()?.createTrials(level);
    return played;
  };

  const isOver = () => state().phase === 'won' || state().phase === 'lost';
  const wordsNow = () => late()?.FORMS_WORDS[copy.locale];
  /** What there is to choose at a tower comes after the first picture: until then the card says that it is on its way. */
  const actions = (): Action[] =>
    chosen && !isOver() ? actionsOf(level, state(), me, chosen, copy, late()?.moreAt(copy)) : [];
  const lookedAt = (list: readonly Action[]) => list.find(({ id }) => id === (touched?.id ?? pointed));

  function looking(): Looking | undefined {
    if (!chosen || isOver()) return undefined;
    const list = actions();
    const at = lookedAt(list);
    return {
      ...{
        level,
        state: state(),
        cell: chosen,
        trials: trials(),
        isMissing: isMissing(),
        actions: list,
        at: at?.id,
        says: settings.get('says'),
        forms: wordsNow(),
      },
      isReady: at?.asks ? touched !== undefined : at !== undefined,
      isPointed: touched === undefined,
    };
  }
  function things(): Thing[] {
    const seen = looking();
    if (!seen) return [];
    return (sheet?.things ?? around)(seen, copy);
  }
  const forms = (): Form[] => (chosen ? formsAt(level, state(), chosen) : []);

  function letGo(): void {
    [chosen, touched, pointed, open, sheet] = [undefined, undefined, undefined, undefined, undefined];
  }

  function arrange(): void {
    // Under what lies over the land there is nothing to make room for; who takes it away asks again.
    if (!isOnLand()) return;
    if (!chosen) {
      scene().arrange();
      return;
    }
    const list = all();
    let isNew = true;
    scene().arrange(chosen, forms(), (block) => {
      const by = hud.glide(list, block, settings.get('where'), isNew);
      isNew = false;
      return by;
    });
  }

  /**
   * The first touch shows what it would be, the second does it; a mouse has shown it already, unless this is the second
   * half of a double click. Selling always asks.
   */
  function act(id: string, isDouble: boolean): void {
    if (open) {
      // What came under a finger that was still at the button before it: nobody has read it yet.
      if (!isDouble) pressOn(id);
      return;
    }
    const action = actions().find((one) => one.id === id);
    if (!action) return;
    if (action.opens) {
      const tower = chosen && towerAt(state(), chosen);
      if (isDouble || !tower) return;
      seek();
      sheet = late()?.openSheet(action.opens, level, state(), tower, copy);
      ring(sheet ? 'press' : 'refused');
      if (!sheet) {
        // It is asked for again with each chosen cell.
        say(isMissing() ? copy.act.worthMissing : copy.loading);
        return;
      }
      [open, touched, pointed] = [action.opens, undefined, undefined];
      arrange();
      changed();
      hud.focus('close');
      return;
    }
    if (!action.order) return;
    const isAgain = touched?.id === id;
    const isMeant = action.asks
      ? isAgain && performance.now() - (touched?.at ?? 0) > SURE_MS
      : isAgain || (!isDouble && (pointed === id || settings.get('touches') === 'one'));
    if (isMeant && action.can === 'yes') {
      give(action.order);
      return;
    }
    ring(isMeant ? 'refused' : 'press');
    if (!isAgain) touched = { id, at: performance.now() };
    changed();
    say(things().find((thing) => thing.id === 'card')?.says ?? '');
  }

  /** On the panel of a choice: a tile shows a form, the button takes it; and one touch sets an aim. */
  function pressOn(id: string): void {
    const tower = chosen && towerAt(state(), chosen);
    const order = tower && sheet?.press(id, tower);
    if (order && allowed(level, state(), order)) give(order);
    else {
      ring(order ? 'refused' : 'press');
      changed();
    }
    // Nothing is left to say of one that is taken: the tower is there.
    say(things().find((thing) => thing.id === 'facts')?.says ?? '');
  }

  /** What each tower is worth here is found before it is asked, one between two pictures, so that a card is there at once. */
  function foresee(cell: Hex, [form, ...rest]: readonly Form[]): void {
    if (!form || settings.get('says') !== 'worth') return;
    setTimeout(() => {
      if (chosen !== cell) return;
      trials()?.worthOf(state(), cell, form.kind, form.level, form.form);
      foresee(cell, rest);
    }, FORESEE_MS);
  }

  return {
    get chosen() {
      return chosen;
    },
    get isBook() {
      return open !== undefined;
    },
    choose(hex) {
      const cell = hex && level.map.byKey.get(hexKey(hex));
      const same = hex && chosen && sameHex(hex, chosen);
      // The land was moved so far that its buttons went: a tap on it brings them back.
      const isAway = same && !open && !hud.boxOf(actions()[0]?.id ?? '');
      // A tap on the road, on a tree or on the chosen cell lets go of the choice.
      letGo();
      if (cell && (!same || isAway) && cell.ground === 'grass') {
        chosen = { q: cell.q, r: cell.r };
        ring('tile');
      }
      arrange();
      if (cell) {
        const tower = towerAt(state(), cell);
        if (tower) seek();
        say(tower ? calledOf(formIn(tower), copy, wordsNow()) : copy.cell[cell.ground]);
      }
      changed();
      if (chosen) foresee(chosen, forms());
    },
    act,
    actAt(number) {
      // On the panel of a choice they are its tiles.
      const action = open ? things().filter(({ place }) => place === 'choice')[number - 1] : actions()[number - 1];
      if (!action) return;
      if (hud.boxOf(action.id)) act(action.id, false);
      else {
        // The land was moved away with them. Nobody pays for what they do not see.
        arrange();
        changed();
      }
    },
    point(id, isOn) {
      if (isOn) {
        pointed = id;
        if (touched?.id !== id) touched = undefined;
      } else if (pointed === id) pointed = undefined;
      changed();
    },
    stepBack() {
      if (!open && !touched) return false;
      const was = open;
      // Who closes it with keys, from any part of it, goes on from where it was opened.
      const hadKeys = was && things().some(({ id }) => id === document.activeElement?.id);
      [open, sheet, touched] = [undefined, undefined, undefined];
      if (was) arrange();
      changed();
      if (hadKeys) hud.focus(`act-${was}`);
      return true;
    },
    letGo,
    done({ type }) {
      // One raises again and again, but builds elsewhere next. And who calls a wave has done reading: with a cell still
      // chosen all of it would come at the slower time. A last form ends it: now one looks at the tower. An aim is set
      // while one compares.
      if (type !== 'upgrade' && type !== 'aim') letGo();
      touched = undefined;
      arrange();
    },
    arrange,
    things,
    preview() {
      if (!chosen) return undefined;
      const tower = towerAt(state(), chosen);
      const list = actions();
      const at = lookedAt(list);
      const form = sheet?.form && tower ? { ...formIn(tower), form: sheet.form } : at?.form;
      const next = form && statsOf(form);
      const now = tower ? statsOf(formIn(tower)) : next;
      const canBuild = at ? at.can === 'yes' : list.some(({ can }) => can === 'yes');
      return {
        hex: chosen,
        range: rangeOf(now),
        wider: tower && rangeOf(next),
        lights: lightOf(now),
        lightsWider: tower && lightOf(next),
        ghost: form,
        film: isOnLand() ? sheet?.filmOf(trials(), state(), chosen) : undefined,
        as: tower ? 'mine' : canBuild ? 'can' : 'dear',
      };
    },
    placed() {
      if (pointed && !hud.boxOf(pointed)) pointed = undefined;
    },
    forms,
  };
}
