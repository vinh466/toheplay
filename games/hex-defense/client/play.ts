// One game on one level: its state, its picture, its clock, and what is chosen in it. It can go away and gives back what
// it holds of the graphics card; the page, the HUD and the sound outlive it (game.ts).
import type { WebGLRenderer } from 'three';
import type { GradeId } from '../content/grades.ts';
import { leadsOf } from '../rules/entry.ts';
import { type Command, command, type GameEvent, type State, start, step } from '../rules/game.ts';
import type { Hour, Level } from '../rules/level.ts';
import { type Acting, type ActingLate, type ActingOf, createActing } from './acting.ts';
import { isTouched } from './campaign.ts';
import { createClock } from './clock.ts';
import type { Late } from './menus.ts';
import { boundsOf, type Room } from './scene/camera.ts';
import { needsForms } from './scene/formed.ts';
import type { Ground } from './scene/ground.ts';
import { hourOf } from './scene/hours.ts';
import { needsLight } from './scene/lightmap.ts';
import type { Pieces } from './scene/pieces.ts';
import { toWorld } from './scene/place.ts';
import { createScene, type LevelScene } from './scene/scene.ts';
import { createSeeing, type Seeing } from './seeing.ts';
import type { SmallMap } from './ui/smallmap.ts';

export interface Play {
  readonly level: Level;
  readonly state: State;
  readonly scene: LevelScene;
  readonly seeing: Seeing;
  readonly acting: Acting;
  /** It comes after the first picture. Its corner is kept for it: how wide it is for its height is known before. */
  readonly small: SmallMap | undefined;
  readonly smallRatio: number;
  readonly hour: Hour;
  readonly isOver: boolean;
  /** Carries out an order; false when the rules refuse it. */
  give(order: Command): boolean;
  /** The same level from its start. */
  restart(): void;
  /** Something was set. If it was the rules, a game in which nothing was done yet begins anew by them. */
  heed(): void;
  /** Lets time go on, `rate` times as fast as on the wall, and says how many steps that was. What each did is told. */
  advance(now: number, elapsed: number, rate: number, tell: (events: readonly GameEvent[]) => void): number;
  /** Draws the land. `isStanding`: as after the last whole step, with nothing under way. */
  draw(now: number, isStanding?: boolean): void;
  fit(width: number, height: number, room: Room, measure: number): void;
  /** The models have come, and take the place of the plain shapes where one looks now. */
  dress(pieces: Pieces): void;
  dispose(): void;
}

/** What acting on a cell needs and only the page has. */
type FromPage = Omit<ActingOf, 'level' | 'state' | 'scene' | 'late' | 'seek'>;

export interface PlayOf extends FromPage {
  readonly renderer: WebGLRenderer;
  readonly level: Level;
  /** A game under way; without one a new one begins. */
  readonly state: State | undefined;
  /** How strong the enemies of a game that begins are. */
  grade(): GradeId;
  readonly pieces: Pieces;
  /** The land of this level, if it was made with these pieces before it was wanted. */
  readonly ground?: Ground | undefined;
  readonly calm: boolean;
  /** The hub lets the game go on. */
  isAwake(): boolean;
  /** What came after the first picture, once it did. */
  late(): (ActingLate & Pick<Late, 'createSmallMap'>) | undefined;
  /** Told of each scene of this game: the first, and the one with the models that came late. The game is not here yet. */
  opened?(scene: LevelScene, state: State): void;
}

/** How far the small map goes beyond the land. */
const SMALL_EDGE = 0.34;

export function createPlay({ renderer, level, pieces, ground, calm, isAwake, ...page }: PlayOf): Play {
  const { map, look } = level;
  /** By the rules that were chosen for this map, where it leaves some open. */
  const begin = () => start(level, { ...page.settings.here, grade: page.grade() });
  let state = page.state ?? begin();
  const clock = createClock();
  /** How far the picture is between the last step and the next. */
  let between = 1;

  // Asked for when the land is opened, so that the lamps burn when the night comes, and one sees before what they light.
  const loadLight = (of: LevelScene) => {
    if (needsLight(level)) void of.loadLight().then(page.changed);
  };

  const loadForms = async (of: LevelScene) => {
    if (!needsForms(level) || !(await of.loadForms())) return;
    // What may stand at the chosen cell is higher now.
    acting.arrange();
    page.changed();
  };

  const open = (from: Pieces, made?: Ground): LevelScene => {
    const opened = createScene(renderer, {
      map,
      season: look.season,
      pieces: from,
      ground: made,
      calm,
      leads: (state) => leadsOf(level, state),
      onSky: (sky) => {
        document.documentElement.style.setProperty('--land-sky', sky);
      },
    });
    opened.setQuality(page.settings.get('picture'));
    opened.setHour(hourOf(look, state.wave));
    loadLight(opened);
    void loadForms(opened);
    page.opened?.(opened, state);
    return opened;
  };
  let scene = open(pieces, ground);
  let size: Parameters<LevelScene['resize']> | undefined;
  /** The view was opened: only when the glass is measured is it known how much of the land there is room for. */
  let isOpen = false;

  const seeing = createSeeing({ level, scene: () => scene, warn: () => page.say(page.copy.look.danger) });
  const acting = createActing({
    ...{ ...page, level, state: () => state, scene: () => scene },
    seek: () => void loadForms(scene),
  });
  const { left, right, top, bottom } = boundsOf(map);
  const wide = right - left + 2 * SMALL_EDGE;
  const high = bottom - top + 2 * SMALL_EDGE;
  let small: SmallMap | undefined;
  const createSmall = () =>
    page.late()?.createSmallMap(map, look.season, {
      ...{ left: left - SMALL_EDGE, top: top - SMALL_EDGE, wide, high },
      place: ({ q, r }) => toWorld(q, r),
      leads: (now) => leadsOf(level, now),
      go: (place, isFirst) => {
        if (!isAwake()) return;
        if (isFirst) scene.view.fly(place);
        else scene.view.set(place);
      },
    });

  return {
    level,
    get state() {
      return state;
    },
    get scene() {
      return scene;
    },
    seeing,
    acting,
    get small() {
      small ??= createSmall();
      return small;
    },
    smallRatio: wide / high,
    get hour() {
      return hourOf(look, state.wave);
    },
    get isOver() {
      return state.phase === 'won' || state.phase === 'lost';
    },
    give(order) {
      if (!command(level, state, order)) return false;
      if (!calm) scene.answer(order, performance.now());
      acting.done(order);
      // Once with each wave, for a network that was gone only for a moment.
      if (order.type === 'wave') {
        loadLight(scene);
        void loadForms(scene);
      }
      return true;
    },
    heed() {
      const next = begin();
      if (!isTouched(state) && JSON.stringify(next.options) !== JSON.stringify(state.options)) state = next;
    },
    restart() {
      state = begin();
      scene.clear();
      acting.letGo();
      scene.view.open(true);
    },
    advance(now, elapsed, rate, tell) {
      const { steps, between: rest } = clock.advance(elapsed, rate);
      between = rest;
      for (let i = 0; i < steps; i++) {
        // Between waves the rules stand still, so a map left open costs nothing and changes nothing.
        if (state.phase !== 'wave') break;
        const events = step(level, state);
        if (!calm) scene.show(events, now);
        tell(events);
      }
      return steps;
    },
    draw(now, isStanding = false) {
      scene.draw(state, state.phase === 'wave' && !isStanding ? between : 1, calm ? 0 : now, acting.preview());
    },
    fit(...next) {
      size = next;
      const [width, height] = next;
      scene.resize(...next);
      if (!isOpen && width > 0 && height > 0) {
        isOpen = true;
        scene.view.open(!page.state);
      }
      if (acting.chosen) acting.arrange();
    },
    dress(models) {
      const { view, goal } = scene.view;
      scene.dispose();
      scene = open(models);
      if (!size) return;
      scene.resize(...size);
      if (!isOpen) return;
      scene.view.set(view);
      // It may have been on its way to the keep.
      scene.view.fly(goal);
      // The new view has not made room yet.
      if (acting.chosen) acting.arrange();
    },
    dispose() {
      acting.letGo();
      scene.dispose();
    },
  };
}
