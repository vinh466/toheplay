// What is on the glass now, and when it is told again: the HUD's list, made of what the game, the chosen cell and what
// lies over the land each have to show; the line of text; the small map.

import { entryOf } from '../rules/entry.ts';
import { isFree } from '../rules/options.ts';
import type { Counting } from './counting.ts';
import { bossOf, leaderOf } from './hud/boss.ts';
import type { Hud } from './hud/hud.ts';
import { playing, type Thing } from './hud/what.ts';
import type { Menus } from './menus.ts';
import type { Play } from './play.ts';
import type { Speed } from './save.ts';
import { hourOf } from './scene/hours.ts';
import type { LevelScene } from './scene/scene.ts';
import type { Settings } from './settings/store.ts';
import type { Board } from './ui/board.ts';
import type { Copy } from './ui/copy.ts';

/** The small map, the sign of danger and the buttons of the view follow it this often. */
const FIND_EVERY_MS = 100;
/** How long a line stays that only tells what is over. */
const TOLD_MS = 6000;

export interface Showing {
  /** All that is on the glass now. */
  things(): readonly Thing[];
  /** Tells the HUD at once. */
  tell(): void;
  /** What a step or a look changed is told with one of the next pictures. */
  mark(): void;
  /** Before each picture: tells the HUD if there is anything new, and draws it. */
  draw(now: number): void;
  /** A line of text, until something else happens. Without one it is what the game stands at. */
  say(line: string): void;
  /** A line that goes by itself. `isMinor`: a step of the lesson takes its place at once, for that is worth more. */
  sayAWhile(line: string, isMinor: boolean): void;
  /** A line that would go by itself goes at once. */
  passOn(): void;
  /** Takes back a line, if it is still there. */
  unsay(line: string): void;
}

export interface ShowingOf {
  readonly me: number;
  readonly copy: Copy;
  readonly settings: Settings;
  /** Another one when another level is opened. */
  play(): Play;
  readonly menus: Menus;
  readonly hud: Hud;
  readonly board: Board;
  readonly counting: Pick<Counting, 'with'>;
  speed(): Speed;
  /** Time runs slower, for the player reads. */
  isReading(): boolean;
  /** The player has built a tower, in this game or before it, and is not told how any more. */
  isBuilder(): boolean;
  /**
   * The step of the lesson that holds now, with its words: a level teaches as long as it was never won. `isAdrift`: the
   * land is being moved.
   */
  lesson(isAdrift: boolean): { readonly text: string; readonly thing: Thing } | undefined;
  /** A line went by itself. */
  changed(): void;
}

export function createShowing(needs: ShowingOf): Showing {
  const { me, copy, settings, play, menus, hud, board, speed, isReading, isBuilder, lesson, changed, counting } = needs;
  let message = '';
  /** Until when a line stays that goes by itself. */
  let goes: ReturnType<typeof setTimeout> | undefined;
  let isMinor = false;
  /** A step of the lesson stands on the glass. */
  let isTaught = false;
  /** The line that `things` put on the glass last. */
  let said = '';
  /** The land went on since it was last looked at. Once it rests, a step of the lesson looks for its place again. */
  let isAdrift = false;
  let isMarked = true;
  let found = 0;
  let foundFrom: LevelScene['view']['view'] | undefined;
  /** The view that the buttons of the chosen cell were placed for. */
  let placedFrom: LevelScene['view']['goal'] | undefined;

  /** Whoever plays on at once would never see a step that waits for the line before it. */
  const taughtNow = () => ((message && !isMinor) || menus.trouble ? undefined : lesson(isAdrift));

  function line(): string {
    if (message) return message;
    if (menus.trouble) return menus.trouble;
    if (menus.isStill) return copy.pause.still;
    if (isReading()) return copy.slowed;
    const { state, acting, level } = play();
    const isNew = state.wave === 0 && state.towers.length === 0 && !acting.chosen;
    const free = isFree(state.options, level.options) && menus.late?.RULES_WORDS[copy.locale].now;
    return isNew && state.phase === 'ready' ? free || (isBuilder() ? '' : copy.pickCell) : '';
  }

  function things(): readonly Thing[] {
    const over = menus.things(message);
    said = message;
    if (over) return over;
    const taught = taughtNow();
    isTaught = taught !== undefined;
    said = taught?.text ?? line();
    const { level, state, scene, seeing, acting, small, smallRatio } = play();
    const { waves, look } = level;
    const { wave, phase, lives, gold } = state;
    const list = playing(
      {
        ...{ lives, wave, phase, speed: speed(), gold: gold[me] ?? 0, waves: waves.length },
        ...{ isBook: acting.isBook, isStill: menus.isStill, isLooking: menus.isLooking },
        note: taught ? '' : said,
        hourOf: (n) => hourOf(look, n),
        coming: waves[wave]?.groups ?? [],
        leaderOf: (n) => leaderOf(level, n),
        entryOf: (n) => entryOf(level, n),
        boss: bossOf(state, level),
        view: seeing.view(),
        mapRatio: smallRatio,
        isMapLate: !small,
        danger: seeing.danger(state, scene.view.height, hud.boxOf('facts')),
      },
      copy,
    );
    if (menus.isLooking) return counting.with([...list, ...menus.scouting()]);
    return counting.with([...list, ...acting.things(), ...(taught ? [taught.thing] : [])]);
  }

  function tell(): void {
    const { acting, scene, state, small } = play();
    const isOver = menus.screen !== 'play';
    board.element.inert = isOver;
    placedFrom = scene.view.goal;
    const block = acting.chosen && !isOver ? scene.blockAt(acting.chosen, acting.forms()) : undefined;
    hud.near(block, settings.get('where'));
    hud.show(things(), isOver);
    // Seeing all of the land can end a step of the lesson, and nothing else tells who only hears it.
    board.note(said);
    acting.placed();
    small?.show(state, scene.view);
  }

  return {
    things,
    tell,
    mark() {
      isMarked = true;
      board.note(menus.screen === 'play' ? taughtNow()?.text || line() : message);
    },
    draw(now) {
      const { scene, seeing, acting } = play();
      const { view, goal } = scene.view;
      const isSame = !isMarked && view === foundFrom && !seeing.isUnsettled && !isAdrift;
      // What stands around a chosen cell goes with the land. For the rest ten times a second is enough, and nothing at
      // all while nothing changes.
      // So does a step of the lesson, which stands at a cell of its own.
      const isMoved = (acting.chosen !== undefined || isTaught) && goal !== placedFrom;
      if (isMoved || (!isSame && now - found >= FIND_EVERY_MS)) {
        [isMarked, isAdrift, found, foundFrom] = [false, isMoved, now, view];
        tell();
      }
      hud.draw(now);
    },
    say(next) {
      clearTimeout(goes);
      [message, isMinor, goes] = [next, false, undefined];
    },
    sayAWhile(next, minor) {
      clearTimeout(goes);
      [message, isMinor] = [next, minor];
      // Another line lets go of the clock, or it would take that one away.
      goes = setTimeout(() => {
        [message, goes] = ['', undefined];
        changed();
      }, TOLD_MS);
    },
    passOn() {
      if (goes === undefined) return;
      clearTimeout(goes);
      [message, goes] = ['', undefined];
    },
    unsay(old) {
      if (message === old) message = '';
    },
  };
}
