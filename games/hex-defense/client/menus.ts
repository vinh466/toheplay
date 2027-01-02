// The screens: what can lie over the land, from the title to the end of a level. It says what is on each and what its
// buttons do; while one is open, time stands. Where the way back leads is in back.ts, which island follows in campaign.ts.
import type { Session } from '@toheplay/game-sdk';
import { GRADES, type GradeId } from '../content/grades.ts';
import type { State } from '../rules/game.ts';
import { gradeIn } from '../rules/grade.ts';
import type { Level } from '../rules/level.ts';
import { isFree, OPTION_IDS } from '../rules/options.ts';
import { frontier, islandsOf, isUnderWay, type Lamps, nextAfter, offerOf, waveAt } from './campaign.ts';
import { SURE_MS } from './hud/double.ts';
import type { Hud } from './hud/hud.ts';
import { title } from './hud/title.ts';
import { pause, type Thing } from './hud/what.ts';
import { SETTING_IDS } from './settings/list.ts';
import type { Scope, Settings } from './settings/store.ts';
import type { Copy } from './ui/copy.ts';
import { TITLE_WORDS } from './ui/title-words.ts';
import type { Way } from './veil.ts';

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
  /** Nobody waits for that: it did not come, or was never asked for. */
  readonly isMissing: boolean;
  /** The island whose plate is open. */
  readonly picked: number;
  /** What is still to come, or did not. */
  readonly trouble: string | undefined;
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
  /** The button the keys were on has gone: they go on at the main one of the open screen. */
  hold(): void;
  /** Another level is open: what was chosen for the one before does not hold for it. */
  renew(): void;
  /** Asks for what is not needed for the first picture. */
  load(): Promise<void>;
  /** The title is open: asks for the levels that are still to come, and says so if it lacks them. */
  seek(): void;
}

export interface MenusOf {
  readonly copy: Copy;
  readonly session: Pick<Session, 'muted' | 'setMuted' | 'setLocale'>;
  readonly settings: Settings;
  readonly hud: Pick<Hud, 'focus'>;
  /** What the player sees first. */
  readonly first: Screen;
  /** Of the game that is open, and of the way so far. */
  now(): {
    readonly level: Level;
    readonly state: State;
    readonly lamps: Lamps;
    /** Pictures a second in the last wave. */
    readonly pace: number | undefined;
    /** Those that are here, in their order: only the first, or all. */
    readonly levels: readonly Level[];
    readonly isAll: boolean;
    /** The title cannot offer yet what it should, for its level is still to come. */
    readonly isShort: boolean;
    /** The strength of the next game: the one chosen last. */
    readonly grade: GradeId;
  };
  /** From now on games begin at this strength. */
  choose(grade: GradeId): void;
  /** Asks for the levels that are still to come. Never fails: `now` tells whether they are here. */
  more(): Promise<void>;
  /** The land is left for the title or the islands: a game that waited for its level may take its place. */
  settle(): void;
  /** Out on the sea: where the islands are on the glass, and the way into one. */
  readonly sea: {
    /** In the page's points, for the middle of each one's name; the last is where the sea goes on. */
    places(): readonly Thing['at'][];
    goTo(index: number): void;
  };
  /** The whole picture becomes another: `act` puts it there while a cloud lies over it. `to`: the land it will be. */
  cross(way: Way, act: () => void, to?: Level): void;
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
  const { copy, session, settings, hud, now, sea, cross, choose, play, learned, turned, adjusted, changed, say } =
    needs;
  const { locale } = copy;
  let screen = needs.first;
  let settingsFrom: Screen = 'pause';
  let isStill = false;
  let isLooking = false;
  /** When the player asked for a new game and was asked back. */
  let askedAt: number | undefined;
  let trouble: string | undefined;
  /** What was wanted last of what had not come yet. Whoever went elsewhere meanwhile wants it no longer. */
  let wish = 0;
  let scope: Scope = 'all';
  let late: Late | undefined;
  /** The island whose plate is open. */
  let picked = 0;
  /** On the island of the game under way another strength was chosen than this game has: so a new one is wanted. */
  let isAnew = false;
  /** The rules of the next game lie over the settings. */
  let isRuling = false;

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
        changed();
        console.warn('Hex Defense has only its land so far:', error);
      },
    );
    return loading;
  }
  /** Tells it on the open screen; on the land the HUD's own line does, which is read aloud too. */
  function tell(text: string): void {
    trouble = text;
    if (screen !== 'play') say(text);
    changed();
  }
  /** Does what needs a file: at once, or when it has come. `missing`: what is said if it does not. */
  async function whenHere(
    isHere: () => boolean,
    ask: () => Promise<unknown>,
    act: () => void,
    missing: string,
  ): Promise<void> {
    const own = ++wish;
    if (!isHere()) {
      tell(copy.loading);
      await ask();
      if (own !== wish) return;
    }
    trouble = undefined;
    if (isHere()) act();
    else tell(missing);
  }
  const hasLate = () => late !== undefined;
  const hasAll = () => now().isAll;
  const noSea = TITLE_WORDS[locale].missing;
  /** The title offers something else now, which is told to who only hears it. */
  function arrive(): void {
    changed();
    say(saidOf('go'));
  }
  function seek(): void {
    if (now().isShort) void whenHere(hasAll, needs.more, arrive, noSea);
    else void needs.more();
  }

  function turnTo(next: Screen): void {
    const from = screen;
    // Out of the rules one comes back to the settings they were opened from.
    if (isRuling && next === settingsFrom) {
      isRuling = false;
      changed();
      hud.focus('rules');
      return;
    }
    isRuling = false;
    // The end of a game is told on the title if the page for it did not come.
    const isBare = next === 'end' && !late;
    screen = isBare ? 'title' : next;
    [askedAt, trouble, isLooking, isAnew] = [undefined, isBare ? ended() : undefined, false, false];
    wish++;
    if (screen === 'settings') settingsFrom = from;
    if (screen === 'title' || screen === 'islands') needs.settle();
    if (screen === 'islands') picked = berth();
    turned(from);
    // The keys go on where the eye does: one step out at the button that led in.
    const isOut = screen === 'title' || screen === 'pause';
    if (isOut && (from === 'islands' || from === 'settings')) hud.focus(from);
    else if (screen !== 'play' || from !== 'play') hold();
    if (isBare) {
      say(trouble ?? '');
      // The next end shall have its page.
      void load();
    }
    // After the end one wants to go on to the next island.
    if (isBare || screen === 'end') void needs.more();
    else if (screen === 'title') seek();
  }
  function hold(): void {
    if (screen === 'pause') hud.focus('on');
    else if (screen === 'settings') hud.focus('back');
    else if (screen === 'title') hud.focus('go');
    else if (screen === 'islands') hud.focus('sail');
    else if (screen === 'end') hud.focus(nextOf() ? 'next' : 'again');
    else hud.focus(isStill ? 'on' : 'pause');
  }
  /** How the game ended, in a line. */
  function ended(): string {
    const { state, level } = now();
    return state.phase === 'won'
      ? `${copy.won} ${copy.wonLine(state.lives, level.waves.length)}`
      : `${copy.lost} ${copy.lostLine(state.wave)}`;
  }

  /** The island one looks at first: that of the game under way, else where one goes on, else the last played. */
  function berth(): number {
    const { level, state, lamps, levels } = now();
    const at = isUnderWay(state) ? level : (frontier(levels, lamps) ?? level);
    return Math.max(0, levels.indexOf(at));
  }
  /** The next island after a level that was won. */
  function nextOf(): Level | undefined {
    const { level, state, levels } = now();
    return state.phase === 'won' && !isFree(state.options, level.options) ? nextAfter(levels, level.id) : undefined;
  }

  function begin(): void {
    isStill = false;
    turnTo('play');
  }
  /** Goes on with the game under way: its strength is now the one played last, whatever was looked at meanwhile. */
  function goOn(): void {
    choose(gradeIn(now().state));
    begin();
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

  /** What the strength of a game is called where it is told. "Vừa" goes without saying. */
  const gradeNamed = (id: GradeId): string | undefined =>
    id === 'middle' ? undefined : TITLE_WORDS[locale].grades[id];

  /** What a thing of the open screen says of itself. */
  const saidOf = (id: string): string => things('')?.find((thing) => thing.id === id)?.says ?? '';

  function things(line: string): Thing[] | undefined {
    if (screen === 'play') return undefined;
    const { level, state, lamps, pace, levels, isAll } = now();
    const waves = level.waves.length;
    const text = trouble ?? line;
    if (late && isRuling) return late.ruling(level, settings, state, copy);
    if (late && screen === 'settings')
      return late.settings(settings, scope, copy, pace, late.rulesRow(level, settings, state, copy));
    if (late && screen === 'islands') {
      const isSure = askedAt !== undefined;
      const isle = { picked, isSure, grade: gradeHere(), rulesOf: settings.of };
      return late.sailing({ levels, lamps, level, state, ...isle, places: sea.places(), note: text }, copy);
    }
    if (late && screen === 'end')
      return late.ended({ levels, isAll, level, state }, settings.get('meter') !== 'off', copy);
    if (screen === 'pause') {
      const isSure = askedAt !== undefined;
      const named = gradeNamed(gradeIn(state));
      return pause({ wave: state.wave, waves, named, isMuted: session.muted, isSure, trouble }, copy);
    }
    const { does, level: land } = offerOf(levels, lamps, level, state);
    const named = gradeNamed(does === 'on' ? gradeIn(state) : now().grade);
    const called = [land.text?.name[locale], named].filter(Boolean).join(' · ');
    return title({ does, land: called, wave: waveAt(level, state), waves, note: text }, copy);
  }

  /** What the next wave brings, in full. */
  const scouting = (): Thing[] => late?.scouted(now().level, now().state, copy) ?? [];

  function pick(index: number): void {
    const isle = now().levels[index];
    if (screen !== 'islands' || !isle) return;
    picked = index;
    [askedAt, isAnew] = [undefined, false];
    sea.goTo(index);
    changed();
    say(saidOf('harbour'));
  }
  /** The game under way is on the island one looks at. */
  function isUnder(): boolean {
    const { level, state, levels } = now();
    return isUnderWay(state) && levels[picked] === level;
  }
  /** The strength that is lit on the plate: the game under way keeps its own, until another one is wanted there. */
  const gradeHere = (): GradeId => (isUnder() && !isAnew ? gradeIn(now().state) : now().grade);
  function grade(id: GradeId): void {
    isAnew = isUnder() && id !== gradeIn(now().state);
    askedAt = undefined;
    choose(id);
    changed();
    // What the large button does may be another thing now.
    say(saidOf('sail'));
  }
  function sail(): void {
    const { state, lamps, levels } = now();
    const isle = levels[picked];
    if (!isle || !islandsOf(levels, lamps, state)[picked]?.isOpen) return;
    if (isUnder() && gradeHere() === gradeIn(state)) cross('down', goOn);
    else sure('sail', () => cross('down', () => play(isle), isle));
  }

  /** Another land has another picture. */
  function goOver(to: Level): void {
    if (to === now().level) play(to);
    else cross('over', () => play(to), to);
  }

  const presses: Menus['presses'] = {
    pause: () => turnTo('pause'),
    on: begin,
    aside: () => {
      // After the end there is nothing to build and nothing to go on with.
      isStill = isUnderWay(now().state) || now().state.phase === 'ready';
      turnTo('play');
    },
    again: () =>
      sure('again', () => {
        choose(gradeIn(now().state));
        play(now().level);
      }),
    settings: () => void whenHere(hasLate, load, () => turnTo('settings'), copy.settings.missing),
    islands: () =>
      void whenHere(
        () => hasLate() && hasAll(),
        () => Promise.all([load(), needs.more()]),
        () => cross('up', () => turnTo('islands')),
        noSea,
      ),
    back: () => {
      if (screen === 'islands') cross('down', () => turnTo('title'));
      else turnTo(screen === 'settings' ? settingsFrom : 'title');
    },
    sound: () => {
      askedAt = undefined;
      session.setMuted(!session.muted);
    },
    language: () => session.setLocale(locale === 'en' ? 'vi' : 'en'),
    scope: () => {
      scope = scope === 'all' ? 'map' : 'all';
      changed();
    },
    rules: () => {
      isRuling = true;
      changed();
      hud.focus('back');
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
    ...Object.fromEntries(
      [...OPTION_IDS, 'own'].map((id) => [
        `rule-${id}`,
        () => {
          late?.rule(now().level, settings, id);
          adjusted();
          say(saidOf(`rule-${id}`));
        },
      ]),
    ),
    go: () => {
      const { level, state, lamps, levels } = now();
      const offer = offerOf(levels, lamps, level, state);
      if (offer.does === 'on') goOn();
      else goOver(offer.level);
    },
    // Who won goes on as strong as they just played.
    next: () => {
      choose(gradeIn(now().state));
      goOver(nextOf() ?? now().level);
    },
    ...Object.fromEntries(GRADES.map((id) => [`grade-${id}`, () => grade(id)])),
    sail,
    before: () => pick(picked - 1),
    after: () => pick(picked + 1),
    // The name of the wave stays read as it is; who comes is told when it is open.
    coming: () =>
      void whenHere(
        hasLate,
        load,
        () => {
          isLooking = now().state.phase === 'ready';
          changed();
          if (!isLooking) return;
          say(scouting()[0]?.says ?? '');
          hud.focus('seen');
        },
        copy.unknown,
      ),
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
    get isMissing() {
      return !loading;
    },
    get trouble() {
      return trouble;
    },
    turnTo,
    begin,
    lookAway() {
      const was = isLooking;
      [isLooking, trouble] = [false, undefined];
      wish++;
      return was;
    },
    scouting,
    things,
    presses,
    pick,
    pickNext: (by) => pick(picked + by),
    forget() {
      if (askedAt === undefined) return;
      askedAt = undefined;
      changed();
    },
    hold,
    renew() {
      scope = 'all';
      askedAt = undefined;
    },
    load,
    seek,
  };
}
