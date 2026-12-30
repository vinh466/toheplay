// What is on the glass now, and when it is told again: the HUD's list, made of what the game, the chosen cell and what
// lies over the land each have to show; the line of text; the small map.
import type { Counting } from './counting.ts';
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
import type { Panel } from './ui/panel.ts';

/** The small map, the sign of danger and the buttons of the view follow it this often. */
const FIND_EVERY_MS = 100;
/** About as high as the panel is, in the HUD's points, before it can be measured. */
const PANEL = 132;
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
  /** A line that only tells what is over: it goes by itself. */
  sayAWhile(line: string): void;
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
  readonly panel: Panel;
  readonly board: Board;
  readonly counting: Pick<Counting, 'with'>;
  speed(): Speed;
  /** Time runs slower, for the player reads. */
  isReading(): boolean;
  /** Dots of the page in one of the HUD's points. */
  measure(): number;
  /** A line went by itself. */
  changed(): void;
}

export function createShowing(needs: ShowingOf): Showing {
  const { me, copy, settings, play, menus, hud, panel, board, speed, isReading, measure, changed, counting } = needs;
  let message = '';
  let isMarked = true;
  let found = 0;
  let foundFrom: LevelScene['view']['view'] | undefined;
  /** The view that the buttons of the chosen cell were placed for. */
  let placedFrom: LevelScene['view']['goal'] | undefined;

  function line(): string {
    if (message) return message;
    if (menus.isStill) return copy.pause.still;
    if (isReading()) return copy.slowed;
    const { state, acting } = play();
    const isNew = state.wave === 0 && state.towers.length === 0 && !acting.chosen;
    return isNew && state.phase === 'ready' ? copy.pickCell : '';
  }

  function things(): readonly Thing[] {
    const over = menus.things();
    if (over) return over;
    const { level, state, scene, seeing, acting, small } = play();
    const { waves, look } = level;
    const { wave, phase, lives, gold } = state;
    // An open panel may hide the keep.
    const { height, room } = scene.view;
    const lowest = panel.isEmpty ? height : height - room.bottom;
    const list = playing(
      {
        ...{ lives, wave, phase, speed: speed(), gold: gold[me] ?? 0, waves: waves.length },
        ...{ isBook: acting.isBook, isStill: menus.isStill, note: line() },
        hourOf: (n) => hourOf(look, n),
        coming: waves[wave]?.groups ?? [],
        panel: panel.isEmpty ? undefined : panel.element.offsetHeight / measure() || PANEL,
        view: seeing.view(),
        mapRatio: small.ratio,
        danger: seeing.danger(state, lowest, hud.boxOf('facts')),
      },
      copy,
    );
    return counting.with([...list, ...acting.things()]);
  }

  function tell(): void {
    const { acting, scene, state, small } = play();
    const isOver = menus.screen !== 'play';
    board.element.inert = isOver;
    placedFrom = scene.view.goal;
    const block = acting.chosen && !isOver ? scene.blockAt(acting.chosen, acting.forms()) : undefined;
    hud.near(block, settings.get('where'));
    hud.show(things(), isOver);
    acting.placed();
    small.show(state, scene.view);
  }

  return {
    things,
    tell,
    mark() {
      isMarked = true;
      panel.show(play().state);
      board.note(line());
    },
    draw(now) {
      const { scene, seeing, acting } = play();
      const { view, goal } = scene.view;
      const isSame = !isMarked && view === foundFrom && !seeing.isUnsettled;
      // What stands around a chosen cell goes with the land. For the rest ten times a second is enough, and nothing at
      // all while nothing changes.
      const isMoved = acting.chosen !== undefined && goal !== placedFrom;
      if (isMoved || (!isSame && now - found >= FIND_EVERY_MS)) {
        [isMarked, found, foundFrom] = [false, now, view];
        tell();
      }
      hud.draw(now);
    },
    say(next) {
      message = next;
    },
    sayAWhile(next) {
      message = next;
      setTimeout(() => {
        if (message !== next) return;
        message = '';
        changed();
      }, TOLD_MS);
    },
    unsay(old) {
      if (message === old) message = '';
    },
  };
}
