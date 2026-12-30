// The flow: it joins the parts and is the only one that knows them all. The parts are one game on one level (play.ts)
// with what is chosen in it (acting.ts), what lies over the land (menus.ts), what is on the glass (showing.ts), what one
// hears (hearing.ts), the HUD (hud/) and the land to act on (ui/). Here they get a page, pictures one after another, the hub's word and the save.
import type { Session } from '@toheplay/game-sdk';
import { prefersReducedMotion } from '@toheplay/game-ui';
import type { WebGLRenderer } from 'three';
import { FIRST_LEVEL, levelById } from '../content/levels.ts';
import type { Command, GameEvent } from '../rules/game.ts';
import type { Hex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { MAX_FRAME_MS, READING_PACE } from './clock.ts';
import { createCounting } from './counting.ts';
import { createFrames } from './frames.ts';
import { createHearing } from './hearing.ts';
import { createPresses } from './hud/double.ts';
import { createHud } from './hud/hud.ts';
import { type Glass, measureOf, roomFor } from './hud/where.ts';
import { createMenus } from './menus.ts';
import { createPace, SLOW } from './pace.ts';
import { createPlay, type Play } from './play.ts';
import { readSave, SPEEDS, type Speed, writeSave } from './save.ts';
import type { Pieces } from './scene/pieces.ts';
import { toWorld } from './scene/place.ts';
import { createRenderer, type LevelScene } from './scene/scene.ts';
import { createSettings } from './settings/store.ts';
import { createShowing, type Showing } from './showing.ts';
import { createBoard, NEARER } from './ui/board.ts';
import { copyFor } from './ui/copy.ts';
import { el } from './ui/dom.ts';
import { createPanel } from './ui/panel.ts';

const PLAYER = 0;
/** During a wave the game is kept this often too, so a phone that dies loses seconds. */
const KEEP_EVERY_MS = 3000;
/** What the first picture does not need is asked for this long after it. */
const AFTER_FIRST_MS = 600;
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
  /** How often the HUD was drawn. */
  readonly hudDrawn: number;
}

/** Without a graphics card there is only a line that says so. */
export function startGame({ session, root, pieces, later, first = FIRST_LEVEL }: GameOf): Playing | undefined {
  const copy = copyFor(session.locale);
  let renderer: WebGLRenderer;
  try {
    renderer = createRenderer();
  } catch {
    const line = el('p', 'failed', copy.noGraphics);
    line.setAttribute('role', 'alert');
    root.replaceChildren(line);
    return undefined;
  }
  const saved = readSave(session.lastSave);
  const level = saved.game ? (levelById(saved.game.level) ?? first) : first;
  // A finger or a mouse is what tells a phone from a computer; nothing else about the device is asked.
  const device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  const settings = createSettings(saved.settings, level.id, device);
  const calm = prefersReducedMotion();
  const pace = createPace();
  const hearing = createHearing(session.muted);
  const downs = createPresses();
  let speed: Speed = saved.speed;
  /** The hub let the game stand still; nothing is drawn and nothing answers. */
  let paused = false;
  let glass: Glass = { width: 1, height: 1, insets: session.insets, measure: 1 };
  /** The picture is out of date. Between waves nothing moves, so nothing is drawn and the phone rests. */
  let stale = true;
  let kept = 0;

  // The parts. What they are told to call runs only once all of them are there.
  const board = createBoard(renderer.domElement, copy, {
    map: () => play.level.map,
    view: () => play.scene.view,
    pick: (x, y) => play.scene.pick(x, y, play.state.towers),
    awake: () => !paused && isOnLand(),
    open: () => !paused && isOnLand() && !play.isOver,
    chosen: () => play.acting.chosen,
    middle: () => play.seeing.middle(),
    choose,
    zoom,
    reveal,
  });
  const panel = createPanel(copy, restart);
  const hud = createHud({
    copy,
    calm,
    press,
    point: (id, isOn) => {
      if (id.startsWith('act-')) play.acting.point(id, isOn);
    },
    lost: () => renderer.domElement.focus(),
  });
  const menus = createMenus({
    ...{ copy, session, settings, hud, restart, say: board.say, changed: render, adjusted: adjust },
    now: () => ({
      wave: play.state.wave,
      waves: play.level.waves.length,
      isOver: play.isOver,
      isWorth: !play.isOver && (play.state.wave > 0 || play.state.towers.length > 0),
      pace: pace.last,
    }),
    turned: (from) => {
      if (!isOnLand()) board.letGo();
      else if (from !== 'play') play.acting.arrange();
      render();
    },
  });
  const counting = createCounting({
    ...{ settings, calm, copy, hud, me: PLAYER, changed: render },
    play: () => play,
    go: (hex) => {
      choose(hex);
      reveal(hex);
    },
  });
  const play: Play = createPlay({
    opened: counting.join,
    ...{ renderer, level, me: PLAYER, state: saved.game ?? undefined, pieces, calm, copy, settings, hud },
    ...{ isOnLand, give, changed: render, say: board.say, ring: hearing.play },
    all: () => showing.things(),
    isAwake: () => !paused,
  });
  const showing: Showing = createShowing({
    ...{ me: PLAYER, copy, settings, menus, hud, panel, board, counting, isReading, changed: render },
    play: () => play,
    speed: () => speed,
    measure: () => glass.measure,
  });
  if (saved.dropped) showing.say(copy.dropped);
  hud.adopt('map', play.small.element);
  hud.adopt('panel', panel.element);
  hud.wear(settings.get('palette'));
  hud.dress(pieces);
  // What is said aloud stands beside the land, which sleeps while something lies over it.
  root.replaceChildren(board.element, ...board.voices, hud.element);

  function isOnLand(): boolean {
    return menus.screen === 'play';
  }
  /** Time runs slower while the player looks at a cell during a wave, if they want it so. */
  function isReading(): boolean {
    return play.state.phase === 'wave' && play.acting.chosen !== undefined && settings.get('reading') === 'slow';
  }

  // What the player does.

  const presses: Readonly<Record<string, () => void>> = {
    ...menus.presses,
    speed: () => {
      speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1;
      keep();
      render();
    },
    nearer: () => zoom(NEARER),
    farther: () => zoom(1 / NEARER),
    whole: () => play.scene.view.showWhole(),
    home: () => play.scene.view.goHome(),
    danger: () => {
      const { q, r } = play.level.map.keep;
      play.scene.view.fly(toWorld(q, r));
    },
    wave: () => give({ type: 'wave', player: PLAYER }),
    close: () => void play.acting.stepBack(),
    leave: () => {
      keep();
      session.leave();
    },
  };
  function press(id: string): void {
    if (paused) return;
    if (id.startsWith('act-')) {
      play.acting.act(id, downs.isDouble(performance.now()));
      return;
    }
    presses[id]?.();
    counting.press(id);
    // The call of a wave is a sound of its own.
    if (id !== 'wave') hearing.play('press');
  }
  for (const element of [board.element, hud.element])
    element.addEventListener(
      'pointerdown',
      ({ clientX: x, clientY: y }) => downs.down({ x, y, at: performance.now() }),
      true,
    );
  document.addEventListener('keydown', ({ key, repeat, ctrlKey, metaKey, altKey }) => {
    if (paused) return;
    if (key === 'Escape') {
      if (!menus.back() && !play.acting.stepBack()) choose(undefined);
      return;
    }
    // The buttons of the chosen cell, in their order.
    if (!isOnLand() || repeat || ctrlKey || metaKey || altKey || !/^[1-9]$/.test(key)) return;
    play.acting.actAt(Number(key));
  });

  function choose(hex: Hex | undefined): void {
    if (paused || play.isOver) return;
    showing.say('');
    play.acting.choose(hex);
  }
  function reveal(hex: Hex): void {
    play.seeing.reveal(hex);
    play.acting.arrange();
  }
  /** By a key or a button. Going nearer, one does not lose the chosen cell. */
  function zoom(by: number): void {
    const { chosen } = play.acting;
    const isSeen = chosen && play.seeing.isSeen(chosen);
    play.scene.view.zoom(by);
    if (isSeen && by > 1) reveal(chosen);
    else if (isSeen) play.acting.arrange();
  }

  function give(order: Command): void {
    if (paused) return;
    const before = play.hour;
    if (!play.give(order)) return;
    showing.say('');
    if (order.type === 'wave') {
      board.say(copy.waveOn(play.state.wave));
      hearing.play(play.hour === 'night' && before !== 'night' ? 'nightfall' : 'wave');
    } else hearing.play(order.type === 'upgrade' ? 'raise' : order.type);
    hearing.tap();
    keep();
    render();
  }
  function restart(): void {
    if (paused) return;
    pace.drop();
    play.restart();
    showing.say('');
    keep();
    menus.begin();
  }

  /** What is set takes hold. */
  function heed(): void {
    counting.heed();
    play.scene.setQuality(settings.get('picture'));
    hud.wear(settings.get('palette'));
    size();
    render();
  }
  /** The player set something. */
  function adjust(): void {
    heed();
    keep();
  }
  /**
   * A slow device gets the simple picture, unless the player has chosen one. Between two waves, for it takes a moment.
   * Says whether it is another now.
   */
  function suitPicture(): boolean {
    if ((pace.last ?? SLOW) < SLOW) settings.suit('numbers', 'falls');
    if (settings.isChosen('picture') || settings.get('picture') === 'simple' || (pace.last ?? SLOW) >= SLOW)
      return false;
    settings.suit('picture', 'simple');
    heed();
    return true;
  }

  function keep(): void {
    kept = performance.now();
    session.save(writeSave({ speed, settings: settings.keep(), game: play.state })).then(
      () => {
        showing.unsay(copy.saveFailed);
        render();
      },
      () => {
        showing.say(copy.saveFailed);
        render();
      },
    );
  }

  // What the player is told.

  /** What a step did, told to ears and hands, and to the flow. */
  function hear(events: readonly GameEvent[]): void {
    hearing.hear(events, play.seeing.isSeen);
    counting.hear(events);
    for (const { type } of events) {
      if (type !== 'wave-cleared' && type !== 'won' && type !== 'lost') continue;
      pace.end();
      if (type === 'wave-cleared') {
        const told = copy.cleared(play.state.wave);
        showing.sayAWhile(suitPicture() ? `${told} ${copy.simpler}` : told);
      } else {
        play.acting.letGo();
        play.scene.view.goHome();
      }
      keep();
    }
  }
  /** What a step changed; the HUD is told of it soon enough. */
  function follow(): void {
    stale = true;
    // A wave may bring the next hour; without motion it is there at once.
    play.scene.setHour(play.hour, calm ? undefined : performance.now());
    hearing.accompany(play.hour, settings.get('music'));
    showing.mark();
  }
  /** What an act of the player's changed is seen at once. */
  function render(): void {
    follow();
    showing.tell();
  }

  // Pictures, one after another.

  const frames = createFrames((now, elapsed) => {
    play.scene.view.step(Math.min(elapsed, MAX_FRAME_MS));
    const isRunning = isOnLand() && !menus.isStill;
    const moving = play.state.phase === 'wave' && isRunning;
    if (moving) pace.saw(elapsed);
    const rate = !isRunning ? 0 : isReading() ? speed * READING_PACE : speed;
    const steps = play.advance(now, elapsed, rate, hear);
    if (moving && now - kept > KEEP_EVERY_MS) keep();
    if (steps > 0 && moving) follow();
    showing.draw(now);
    if (!moving && !stale && !play.scene.busy) return;
    stale = false;
    play.draw(now);
  });

  /** Everything takes the size of the glass, and is drawn at once: a canvas is emptied by a new size and would blink. */
  function size(): void {
    const { clientWidth: width, clientHeight: height } = board.element;
    const measure = measureOf(width, height, device === 'touch', settings.get('size'));
    glass = { width, height, insets: session.insets, measure };
    hud.resize(glass);
    play.fit(width, height, roomFor(glass), measure);
    drawNow();
  }
  /** Also while the hub has the game stand still, when no picture follows. */
  function drawNow(): void {
    showing.mark();
    play.draw(0, true);
    showing.tell();
    hud.draw(performance.now());
  }
  // A phone may take the graphics memory back while the game is away; Three.js fills it again, then we draw.
  renderer.domElement.addEventListener('webglcontextrestored', size);
  new ResizeObserver(size).observe(board.element);
  // It is as high as its words need, and stands on the lower edge.
  new ResizeObserver(showing.tell).observe(panel.element);
  size();
  later?.then((models) => {
    if (!models.real && Object.keys(models.monsters).length === 0) return;
    hud.dress(models);
    play.dress(models);
    // The new view knows of no finger, so one that lies on the land would be taken for a tap.
    board.letGo();
    drawNow();
  });

  // The hub's word.

  const run = () => {
    if (!paused && !document.hidden) frames.run();
  };
  const hush = () => hearing.hush(paused || document.hidden);
  // Registered before any await, so no pause is missed (Game Contract §11).
  session.onPause(() => {
    paused = true;
    menus.forget();
    board.letGo();
    frames.halt();
    hush();
  });
  session.onResume(() => {
    paused = false;
    hush();
    run();
  });
  session.onSettings(({ muted, insets }) => {
    hearing.setMuted(muted);
    if (JSON.stringify(insets) !== JSON.stringify(glass.insets)) size();
    render();
  });
  session.onBack(() => {
    const { acting } = play;
    if (menus.screen === 'pause' || (isOnLand() && play.isOver)) return false;
    if (menus.back()) return true;
    if (acting.chosen) {
      // Also while the hub has the game stand still, when nothing can be chosen.
      if (!acting.isBook || !acting.stepBack()) acting.letGo();
      acting.arrange();
      render();
    } else menus.turnTo('pause');
    return true;
  });
  document.addEventListener('visibilitychange', () => {
    hush();
    if (document.hidden) frames.halt();
    else run();
  });

  hush();
  render();
  run();
  // The first picture stands before the rest is asked for.
  setTimeout(() => void Promise.all([menus.load(), hearing.load(), counting.load()]), AFTER_FIRST_MS);
  return {
    get scene() {
      return play.scene;
    },
    get hudDrawn() {
      return hud.drawn;
    },
  };
}
