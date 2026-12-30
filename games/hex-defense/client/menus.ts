// The screens: what can lie over the land, from the title to the end of a level. It says what is on each and what its
// buttons do; while one is open, time stands. Where the way back leads is in back.ts, which island follows in campaign.ts.
import type { Session } from '@toheplay/game-sdk';
import type { State } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';
import { frontier, islandsOf, isUnderWay, type Lamps, nextAfter, offerOf, waveAt } from './campaign.ts';
import { SURE_MS } from './hud/double.ts';
import type { Hud } from './hud/hud.ts';
import { title } from './hud/title.ts';
import { pause, type Thing } from './hud/what.ts';
import { SETTING_IDS } from './settings/list.ts';
import type { Scope, Settings } from './settings/store.ts';
import type { Copy } from './ui/copy.ts';
import { TITLE_WORDS } from './ui/title-words.ts';

/** What the player has open: the land, or something over it. */
export type Screen = 'play' | 'pause' | 'settings' | 'title' | 'islands' | 'end';
/** What comes after the first picture. */
export type Late = typeof import('./late.ts');

export interface Menus {
  readonly screen: Screen;
  readonly settingsFrom: Screen;
  /** The player let time stand and looks at the land; one may build. */
  readonly isStill: boolean;
  /** The coming wave is told in full. */
  readonly isLooking: boolean;
  /** What came after the first picture, once it did. */
  readonly late: Late | undefined;
  /** The island whose plate is open. */
  readonly picked: number;
  turnTo(screen: Screen): void;
  /** A game begins, or goes on: nothing lies over the land, and time runs. */
  begin(): void;
  /** Puts away what tells of the coming wave; false when it was not open. */
  lookAway(): boolean;
  /** What tells of the coming wave in full. */
  scouting(): Thing[];
  /** What is on the open screen; nothing while the land is open. `line`: what the player should know. */
  things(line: string): Thing[] | undefined;
  /** What each button does, by its id. */
  readonly presses: Readonly<Record<string, () => void>>;
  /** By the arrow keys, from island to island. */
  pickNext(by: 1 | -1): void;
  pick(index: number): void;
  /** Lets go of a question that was not answered. */
  forget(): void;
  /** Another level is open: what was chosen for the one before does not hold for it. */
  renew(): void;
  /** Asks for what is not needed for the first picture. */
  load(): Promise<void>;
}

export interface MenusOf {
  readonly copy: Copy;
  readonly session: Pick<Session, 'muted' | 'setMuted'>;
  readonly settings: Settings;
  readonly hud: Pick<Hud, 'focus'>;
  /** What the player sees first. */
  readonly first: Screen;
  readonly levels: readonly Level[];
  /** Of the game that is open, and of the way so far. */
  now(): {
    readonly level: Level;
    readonly state: State;
    readonly lamps: Lamps;
    /** Pictures a second in the last wave. */
    readonly pace: number | undefined;
  };
  /** Out on the sea: where the islands are on the glass, and the way into one. */
  readonly sea: {
    /** In the page's points, for the middle of each one's name; the last is where the sea goes on. */
    places(): readonly Thing['at'][];
    goTo(index: number): void;
    /** The view goes down to an island; then `done`. */
    dive(index: number, done: () => void): void;
  };
  /** A new game on this level. */
  play(level: Level): void;
  /** What came after the first picture is here. */
  learned(late: Late): void;
  /** Another screen is open. */
  turned(from: Screen): void;
  /** The player set something. */
  adjusted(): void;
  changed(): void;
  say(text: string): void;
}

export function createMenus(needs: MenusOf): Menus {
  const { copy, session, settings, hud, levels, now, sea, play, learned, turned, adjusted, changed, say } = needs;
  const { locale } = copy;
  let screen = needs.first;
  let settingsFrom: Screen = 'pause';
  let isStill = false;
  let isLooking = false;
  /** When the player asked for a new game and was asked back. */
  let askedAt: number | undefined;
  /** Something did not come. */
  let trouble: string | undefined;
  let scope: Scope = 'all';
  let late: Late | undefined;
  /** The island whose plate is open. */
  let picked = 0;

  let loading: Promise<void> | undefined;
  /** Once at a time; what did not come is asked for again the next time. */
  function load(): Promise<void> {
    loading ??= import('./late.ts').then(
      (came) => {
        late = came;
        learned(came);
      },
      (error) => {
        loading = undefined;
        console.warn('Thủ Thành has only its land so far:', error);
      },
    );
    return loading;
  }
  /** Opens what may not have come yet, or says that it did not. */
  async function open(next: 'settings' | 'islands', missing: string): Promise<void> {
    const from = screen;
    if (!late) await load();
    if (screen !== from) return;
    if (late) turnTo(next);
    else {
      trouble = missing;
      say(missing);
      changed();
    }
  }

  function turnTo(next: Screen): void {
    const from = screen;
    // The end of a game is told on the title if the page for it did not come.
    screen = next === 'end' && !late ? 'title' : next;
    [askedAt, trouble, isLooking] = [undefined, undefined, false];
    if (screen === 'settings') settingsFrom = from;
    if (screen === 'islands') picked = berth();
    turned(from);
    // The keys go on where the eye does.
    if (screen === 'pause') hud.focus(from === 'settings' ? 'settings' : 'on');
    else if (screen === 'settings') hud.focus('back');
    else if (screen === 'title') hud.focus(from === 'islands' || from === 'settings' ? from : 'go');
    else if (screen === 'islands') hud.focus('sail');
    else if (screen === 'end') hud.focus(nextOf() ? 'next' : 'again');
    else if (from !== 'play') hud.focus(isStill ? 'on' : 'pause');
  }

  /** The island one looks at first: that of the game under way, else where one goes on, else the last played. */
  function berth(): number {
    const { level, state, lamps } = now();
    const at = isUnderWay(state) ? level : (frontier(levels, lamps) ?? level);
    return Math.max(0, levels.indexOf(at));
  }
  /** The next island after a level that was won. */
  const nextOf = (): Level | undefined => (now().state.phase === 'won' ? nextAfter(levels, now().level.id) : undefined);

  function begin(): void {
    isStill = false;
    turnTo('play');
  }
  /** What was built and won so far is worth a second touch, and a double tap is not one. */
  function sure(id: string, act: () => void): void {
    if (!isUnderWay(now().state)) act();
    else if (askedAt === undefined) {
      askedAt = performance.now();
      say(saidOf(id));
      changed();
    } else if (performance.now() - askedAt > SURE_MS) act();
  }

  /** What a thing of the open screen says of itself. */
  const saidOf = (id: string): string => things('')?.find((thing) => thing.id === id)?.says ?? '';

  function things(line: string): Thing[] | undefined {
    if (screen === 'play') return undefined;
    const { level, state, lamps, pace } = now();
    const waves = level.waves.length;
    const text = trouble ?? line;
    if (late && screen === 'settings') return late.settings(settings, scope, copy, pace);
    if (late && screen === 'islands') {
      const isSure = askedAt !== undefined;
      return late.sailing({ levels, lamps, level, state, picked, isSure, places: sea.places(), note: text }, copy);
    }
    if (late && screen === 'end') return late.ended({ levels, level, state }, settings.get('meter') !== 'off', copy);
    if (screen === 'pause') {
      const isSure = askedAt !== undefined;
      return pause({ wave: state.wave, waves, isMuted: session.muted, isSure, trouble }, copy);
    }
    const { does, level: land } = offerOf(levels, lamps, level, state);
    return title({ does, land: land.text?.name[locale] ?? '', wave: waveAt(level, state), waves, note: text }, copy);
  }

  /** What the next wave brings, in full. */
  const scouting = (): Thing[] => late?.scouted(now().level, now().state, copy) ?? [];

  function pick(index: number): void {
    const isle = levels[index];
    if (screen !== 'islands' || !isle) return;
    picked = index;
    askedAt = undefined;
    sea.goTo(index);
    changed();
    say(saidOf('harbour'));
  }
  function sail(): void {
    const isle = levels[picked];
    const { level, state, lamps } = now();
    if (!isle || !islandsOf(levels, lamps)[picked]?.isOpen) return;
    if (isle === level && isUnderWay(state)) {
      sea.dive(picked, begin);
      return;
    }
    sure('sail', () => sea.dive(picked, () => play(isle)));
  }

  const presses: Menus['presses'] = {
    pause: () => turnTo('pause'),
    on: begin,
    aside: () => {
      // After the end there is nothing to build and nothing to go on with.
      isStill = isUnderWay(now().state) || now().state.phase === 'ready';
      turnTo('play');
    },
    again: () => sure('again', () => play(now().level)),
    settings: () => void open('settings', copy.settings.missing),
    islands: () => void open('islands', TITLE_WORDS[locale].missing),
    back: () => turnTo(screen === 'settings' ? settingsFrom : 'title'),
    sound: () => {
      askedAt = undefined;
      session.setMuted(!session.muted);
    },
    scope: () => {
      scope = scope === 'all' ? 'map' : 'all';
      changed();
    },
    reset: () => {
      settings.reset();
      adjusted();
    },
    ...Object.fromEntries(
      SETTING_IDS.map((id) => [
        `set-${id}`,
        () => {
          if (late) settings.choose(id, late.nextOf(settings, id), scope);
          adjusted();
          say(saidOf(`set-${id}`));
        },
      ]),
    ),
    go: () => {
      const { level, state, lamps } = now();
      const offer = offerOf(levels, lamps, level, state);
      if (offer.does === 'on') begin();
      else play(offer.level);
    },
    next: () => play(nextOf() ?? now().level),
    sail,
    before: () => pick(picked - 1),
    after: () => pick(picked + 1),
    ...Object.fromEntries(levels.map((_, i) => [`isle-${i}`, () => pick(i)])),
    coming: () => {
      // The name of the wave stays read as it is; who comes is told when it is open.
      void load().then(() => {
        if (!late || screen !== 'play' || now().state.phase !== 'ready') return;
        isLooking = true;
        changed();
        say(scouting()[0]?.says ?? '');
        hud.focus('seen');
      });
    },
    seen: () => {
      isLooking = false;
      changed();
      hud.focus('coming');
    },
  };

  return {
    get screen() {
      return screen;
    },
    get settingsFrom() {
      return settingsFrom;
    },
    get isStill() {
      return isStill;
    },
    get isLooking() {
      return isLooking;
    },
    get late() {
      return late;
    },
    get picked() {
      return picked;
    },
    turnTo,
    begin,
    lookAway() {
      const was = isLooking;
      isLooking = false;
      return was;
    },
    scouting,
    things,
    presses,
    pick,
    pickNext: (by) => pick(picked + by),
    forget() {
      askedAt = undefined;
    },
    renew() {
      scope = 'all';
      askedAt = undefined;
    },
    load,
  };
}
