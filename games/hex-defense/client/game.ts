// The flow: it holds the state, gives commands to the rules, moves them with the clock, and keeps every command before
// the player can leave. It is the only one that knows the rules, the scene (scene/) and the panels (ui/) together.
import type { Session } from '@toheplay/game-sdk';
import { createHaptics, createSound, prefersReducedMotion } from '@toheplay/game-ui';
import type { WebGLRenderer } from 'three';
import { FIRST_LEVEL, levelById } from '../content/levels.ts';
import { TOWERS } from '../content/units.ts';
import {
  allowed,
  type Command,
  command,
  type GameEvent,
  levelOf,
  newGame,
  type State,
  step,
  towerAt,
} from '../rules/game.ts';
import { type Hex, hexKey, sameHex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { createClock, MAX_FRAME_MS, READING_PACE } from './clock.ts';
import { createFrames } from './frames.ts';
import { readSave, SPEEDS, type Speed, writeSave } from './save.ts';
import { hourOf } from './scene/hours.ts';
import type { Pieces } from './scene/pieces.ts';
import { surfaceAt, toWorld } from './scene/place.ts';
import { createRenderer, createScene, type LevelScene, type Preview } from './scene/scene.ts';
import { createSettings } from './settings/store.ts';
import { createBoard } from './ui/board.ts';
import { copyFor } from './ui/copy.ts';
import { el } from './ui/dom.ts';
import { createDrawer } from './ui/drawer.ts';
import { createFinder } from './ui/finder.ts';
import { createPanel } from './ui/panel.ts';
import { createStats } from './ui/stats.ts';

const PLAYER = 0;
/** During a wave the game is kept this often too, so a phone that dies loses seconds. */
const KEEP_EVERY_MS = 3000;

/** The small map, the arrow and the buttons of the view follow it this often. */
const FIND_EVERY_MS = 100;

export interface GameOf {
  readonly session: Session;
  readonly root: HTMLElement;
  readonly pieces: Pieces;
  /** The models, if they had not come when the game had to start. */
  readonly later?: Promise<Pieces> | undefined;
  /** What a new game plays. */
  readonly first?: Level;
}

/** For tools and tests. */
export interface Playing {
  readonly scene: LevelScene;
}

/** Without a graphics card there is only a line that says so. */
export function startGame({ session, root, pieces, later, first = FIRST_LEVEL }: GameOf): Playing | undefined {
  const copy = copyFor(session.locale);
  const saved = readSave(session.lastSave);
  let speed: Speed = saved.speed;
  let state: State = saved.game ?? newGame(first);
  const level = saved.game ? (levelById(saved.game.level) ?? first) : first;
  const { map } = level;
  // A finger or a mouse is what tells a phone from a computer; nothing else about the device is asked.
  const device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  const settings = createSettings(saved.settings, level.id, device);
  let chosen: Hex | undefined;
  let paused = false;
  let message = saved.dropped ? copy.dropped : '';
  /** The picture is out of date. Between waves nothing moves, so nothing is drawn and the phone rests. */
  let stale = true;
  /** So are the small map and the buttons of the view. */
  let unfound = true;

  let renderer: WebGLRenderer;
  try {
    renderer = createRenderer();
  } catch {
    const line = el('p', 'failed', copy.noGraphics);
    line.setAttribute('role', 'alert');
    root.replaceChildren(line);
    return undefined;
  }
  const calm = prefersReducedMotion();
  const open = (from: Pieces): LevelScene => {
    const opened = createScene(renderer, {
      map,
      season: level.look.season,
      pieces: from,
      calm,
      onSky: (sky) => {
        document.documentElement.style.setProperty('--sky', sky);
      },
    });
    opened.setQuality(settings.get('picture'));
    opened.setHour(hourOf(level.look, state.wave));
    return opened;
  };
  let scene = open(pieces);
  const canvas = renderer.domElement;

  const sound = createSound({ muted: session.muted });
  const haptics = createHaptics({ enabled: !session.muted });

  const over = () => state.phase === 'won' || state.phase === 'lost';
  const stats = createStats(
    copy,
    () => {
      if (paused) return;
      speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1;
      keep();
      render();
    },
    // Also while the hub has paused the game: a setting is no order, and the game stands still all the same.
    () => drawer.open(),
  );
  const board = createBoard(canvas, copy, {
    map,
    view: () => scene.view,
    pick: (x, y) => scene.pick(x, y, state.towers),
    awake: () => !paused,
    open: () => !paused && !over(),
    chosen: () => chosen,
    middle,
    choose,
    zoom,
    reveal,
  });
  const finder = createFinder(copy, level, {
    view: () => scene.view,
    awake: () => !paused,
    place: ({ q, r }) => toWorld(q, r),
    onScreen,
    zoom,
    focusMap: () => canvas.focus(),
    say: board.say,
  });
  board.element.append(...finder.parts);
  const panel = createPanel(copy, level, PLAYER, {
    order: give,
    close: () => choose(undefined),
    again: restart,
    hint: () => {
      stale = true;
    },
    focusMap: () => canvas.focus(),
  });
  const drawer = createDrawer(copy, settings, {
    changed: () => {
      scene.setQuality(settings.get('picture'));
      size();
      keep();
      render();
    },
    turned: render,
  });
  root.replaceChildren(stats.element, board.element, panel.element, drawer.element);

  /** Time runs slower while the player looks at something during a wave, if they want it so. */
  const isReading = () =>
    state.phase === 'wave' && (chosen !== undefined || drawer.isOpen) && settings.get('reading') === 'slow';

  let kept = 0;
  function keep(): void {
    kept = performance.now();
    session.save(writeSave({ speed, settings: settings.keep(), game: state })).then(
      () => {
        if (message === copy.saveFailed) message = '';
        render();
      },
      () => {
        message = copy.saveFailed;
        render();
      },
    );
  }

  function render(): void {
    stale = true;
    unfound = true;
    // A wave may bring the next hour; without motion it is there at once.
    scene.setHour(hourOf(level.look, state.wave), calm ? undefined : performance.now());
    const { lives, gold, wave } = state;
    stats.show({ lives, gold: gold[PLAYER] ?? 0, wave, waves: level.waves.length, speed });
    panel.show(state, chosen, message);
    board.note(isReading() ? copy.slowed : '');
  }

  function give(order: Command): void {
    if (paused || !command(level, state, order)) return;
    message = '';
    if (order.type === 'sell') chosen = undefined;
    sound.play(order.type === 'wave' ? 'pop' : 'merge');
    haptics.play('tap');
    keep();
    render();
  }

  function restart(): void {
    if (paused) return;
    state = newGame(level);
    chosen = undefined;
    message = '';
    scene.view.open(true);
    keep();
    render();
  }

  function onScreen({ q, r }: Hex) {
    const { x, z } = toWorld(q, r);
    return scene.onScreen(x, z, surfaceAt(map, { q, r }));
  }

  function middle(): Hex | undefined {
    const { width, height } = scene.view;
    const off = (hex: Hex) => {
      const { x, y } = onScreen(hex);
      return Math.hypot(x - width / 2, y - height / 2);
    };
    const free = map.cells.filter(({ ground }) => ground === 'grass').map((hex) => ({ hex, off: off(hex) }));
    return free.toSorted((a, b) => a.off - b.off)[0]?.hex;
  }

  function reveal({ q, r }: Hex): void {
    const { x, z } = toWorld(q, r);
    scene.view.reveal(x, z, surfaceAt(map, { q, r }));
  }

  /** By a key or a button. Going nearer, one does not lose the chosen cell. */
  function zoom(by: number): void {
    const { view } = scene;
    const at = chosen && onScreen(chosen);
    const isSeen = at && at.x >= 0 && at.x <= view.width && at.y >= 0 && at.y <= view.height;
    view.zoom(by);
    if (chosen && isSeen && by > 1) reveal(chosen);
  }

  function choose(hex: Hex | undefined): void {
    if (paused || over()) return;
    const cell = hex && map.byKey.get(hexKey(hex));
    const same = hex && chosen && sameHex(hex, chosen);
    message = '';
    // A tap on the road, on a tree or on the chosen cell lets go of the choice.
    chosen = cell && !same && cell.ground === 'grass' ? { q: cell.q, r: cell.r } : undefined;
    if (cell) {
      const tower = towerAt(state, cell);
      board.say(tower ? copy.level(copy.towers[tower.kind], tower.level + 1) : copy.cell[cell.ground]);
    }
    render();
  }

  function hear(events: readonly GameEvent[]): void {
    let kills = 0;
    for (const event of events) {
      if (event.type === 'kill') kills += 1;
      if (event.type === 'leak') {
        sound.play('error');
        haptics.play('error');
      }
      if (event.type === 'wave-cleared') {
        message = copy.cleared(state.wave);
        sound.play('levelUp');
      }
      if (event.type === 'won') {
        sound.play('fanfare');
        haptics.play('success');
      }
      if (event.type === 'won' || event.type === 'lost') {
        chosen = undefined;
        scene.view.goHome();
      }
      if (event.type === 'wave-cleared' || event.type === 'won' || event.type === 'lost') keep();
    }
    if (kills > 0) sound.play('pop');
  }

  function preview(): Preview | undefined {
    if (!chosen) return undefined;
    const tower = towerAt(state, chosen);
    const { q, r } = chosen;
    const canBuild = level.towers.some((kind) => allowed(level, state, { type: 'build', player: PLAYER, q, r, kind }));
    return {
      hex: chosen,
      range: (tower ? levelOf(tower) : TOWERS[panel.hinted][0])?.range ?? 0,
      as: tower ? 'mine' : canBuild ? 'can' : 'dear',
    };
  }

  const clock = createClock();
  let found = 0;
  let foundFrom = scene.view.view;
  /** Ten times a second is enough for what lies over the picture, and nothing at all while nothing changes. */
  function find(now: number): void {
    const { view } = scene.view;
    if ((!unfound && view === foundFrom) || now - found < FIND_EVERY_MS) return;
    [unfound, found, foundFrom] = [false, now, view];
    finder.show(state);
  }

  const frames = createFrames((now, elapsed) => {
    scene.view.step(Math.min(elapsed, MAX_FRAME_MS));
    const { steps, between } = clock.advance(elapsed, isReading() ? speed * READING_PACE : speed);
    const moving = state.phase === 'wave';
    for (let i = 0; i < steps; i++) {
      // Between waves the rules stand still, so a map left open costs nothing and changes nothing.
      if (state.phase !== 'wave') break;
      const events = step(level, state);
      if (!calm) scene.show(events, now);
      hear(events);
    }
    if (state.phase === 'wave' && now - kept > KEEP_EVERY_MS) keep();
    if (steps > 0 && moving) render();
    find(now);
    if (!moving && !stale && !scene.busy) return;
    stale = false;
    scene.draw(state, state.phase === 'wave' ? between : 1, calm ? 0 : now, preview());
  });

  // A phone may take the graphics memory back while the game is away; Three.js fills it again, then we draw.
  canvas.addEventListener('webglcontextrestored', () => size());
  let isOpen = false;
  function fit(): void {
    const { clientWidth, clientHeight } = board.element;
    scene.resize(clientWidth, clientHeight);
    // Only now is it known how much of the land there is room for.
    if (!isOpen && clientWidth > 0 && clientHeight > 0) {
      isOpen = true;
      scene.view.open(!saved.game);
    }
    unfound = true;
  }
  /** At once, for a canvas is emptied by its new size and would blink; and while the game is paused no picture follows. */
  const drawNow = () => scene.draw(state, 1, 0, preview());
  function size(): void {
    fit();
    drawNow();
  }
  new ResizeObserver(size).observe(board.element);
  size();
  later?.then((models) => {
    if (!models.real) return;
    const { view, goal } = scene.view;
    scene.dispose();
    scene = open(models);
    // The new view knows of no finger, so one that lies on the land would be taken for a tap.
    board.letGo();
    fit();
    if (isOpen) {
      scene.view.set(view);
      // It may have been on its way to the keep.
      scene.view.fly(goal);
    }
    drawNow();
  });

  const run = () => {
    if (!paused && !document.hidden) frames.run();
  };
  // Registered before any await, so no pause is missed (Game Contract §11).
  session.onPause(() => {
    paused = true;
    board.letGo();
    frames.halt();
  });
  session.onResume(() => {
    paused = false;
    run();
  });
  session.onSettings((settings) => {
    sound.setMuted(settings.muted);
    haptics.setEnabled(!settings.muted);
  });
  document.addEventListener('visibilitychange', () => (document.hidden ? frames.halt() : run()));

  render();
  run();
  return {
    get scene() {
      return scene;
    },
  };
}
