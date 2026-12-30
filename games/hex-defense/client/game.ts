// The flow: it holds the state, gives commands to the rules, moves them with the clock, and keeps every command before
// the player can leave. It is the only one that knows the rules, the scene (scene/), the HUD (hud/) and what of the page
// lies over the land (ui/) together.
import type { Session } from '@toheplay/game-sdk';
import { createHaptics, prefersReducedMotion } from '@toheplay/game-ui';
import type { WebGLRenderer } from 'three';
import { FIRST_LEVEL, levelById } from '../content/levels.ts';
import { TOWERS } from '../content/units.ts';
import { type Command, command, type GameEvent, levelOf, newGame, type State, step, towerAt } from '../rules/game.ts';
import { type Hex, hexKey, sameHex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { createTrials } from '../rules/trial.ts';
import { createClock, MAX_FRAME_MS, READING_PACE } from './clock.ts';
import { createFrames } from './frames.ts';
import { type Action, actionsOf, type Form, formsAt } from './hud/actions.ts';
import { around, facts, type Looking } from './hud/chosen.ts';
import { createPresses } from './hud/double.ts';
import { createHud } from './hud/hud.ts';
import { isPressed, pause, playing, type Thing } from './hud/what.ts';
import { type Glass, measureOf, roomFor } from './hud/where.ts';
import { createPace, SLOW } from './pace.ts';
import { readSave, SPEEDS, type Speed, writeSave } from './save.ts';
import { hourOf } from './scene/hours.ts';
import type { Pieces } from './scene/pieces.ts';
import { surfaceAt, toWorld } from './scene/place.ts';
import { createRenderer, createScene, type LevelScene, type Preview } from './scene/scene.ts';
import { SETTING_IDS } from './settings/list.ts';
import { createSettings, type Scope } from './settings/store.ts';
import type { GameSound } from './sound/sound.ts';
import { createBoard, NEARER } from './ui/board.ts';
import { copyFor } from './ui/copy.ts';
import { el } from './ui/dom.ts';
import { createPanel } from './ui/panel.ts';
import { createSmallMap } from './ui/smallmap.ts';

const PLAYER = 0;
/** During a wave the game is kept this often too, so a phone that dies loses seconds. */
const KEEP_EVERY_MS = 3000;

/** The small map, the sign of danger and the buttons of the view follow it this often. */
const FIND_EVERY_MS = 100;
/** A finger may be on its way to press again what leads to the whole land, so it goes only this long after one is there. */
const SETTLES_MS = 1000;
/** About as high as the panel is, in the HUD's points, before it can be measured. */
const PANEL = 132;
/** The settings are asked for this long after the first picture. */
const AFTER_FIRST_MS = 600;
/** So long after it was asked, a second touch is an answer. */
const SURE_MS = 500;
/** Between two such answers there is time for a picture. */
const FORESEE_MS = 40;
/** How long a line stays that only tells what is over. */
const TOLD_MS = 6000;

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

/** What the player has open: the land, or something over it. Time goes on only on the land. */
type Screen = 'play' | 'pause' | 'settings';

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
  const pace = createPace();
  let chosen: Hex | undefined;
  /** What was touched first at the chosen cell, and when: the next touch does it. */
  let touched: { readonly id: string; readonly at: number } | undefined;
  /** What a mouse is on there. */
  let pointed: string | undefined;
  const downs = createPresses();
  /** The panel with all about the chosen tower is open. */
  let isBook = false;
  const trials = createTrials(level);
  /** The hub let the game stand still; nothing is drawn and nothing answers. */
  let paused = false;
  let screen: Screen = 'play';
  let glass: Glass = { width: 1, height: 1, insets: session.insets, measure: 1 };
  /** The player let time stand and looks at the land; one may build. */
  let isStill = false;
  /** When the player asked for a new game and was asked back. */
  let askedAt: number | undefined;
  /** The settings did not come. */
  let trouble: string | undefined;
  let scope: Scope = 'all';
  let message = saved.dropped ? copy.dropped : '';
  /** The picture is out of date. Between waves nothing moves, so nothing is drawn and the phone rests. */
  let stale = true;
  /** So is what follows the view: the small map, the sign of danger, the buttons of the camera. */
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

  /** Comes after the first picture. */
  let sound: GameSound | undefined;
  const haptics = createHaptics({ enabled: !session.muted });

  const over = () => state.phase === 'won' || state.phase === 'lost';
  const isRunning = () => screen === 'play' && !isStill;
  const board = createBoard(canvas, copy, {
    map,
    view: () => scene.view,
    pick: (x, y) => scene.pick(x, y, state.towers),
    awake: () => !paused && screen === 'play',
    open: () => !paused && screen === 'play' && !over(),
    chosen: () => chosen,
    middle,
    choose,
    zoom,
    reveal,
  });
  const small = createSmallMap(map, level.look.season, {
    place: ({ q, r }) => toWorld(q, r),
    go: (place, isFirst) => {
      if (paused) return;
      if (isFirst) scene.view.fly(place);
      else scene.view.set(place);
    },
  });
  const panel = createPanel(copy, restart);
  const hud = createHud({
    copy,
    calm,
    parts: { map: small.element, panel: panel.element },
    press: (id) => {
      if (paused) return;
      if (id.startsWith('act-')) act(id, downs.isDouble(performance.now()));
      else {
        presses[id]?.();
        // The call of a wave is a sound of its own.
        if (id !== 'wave') sound?.play('press');
      }
    },
    point,
    lost: () => canvas.focus(),
  });
  hud.wear(settings.get('palette'));
  hud.dress(pieces);
  // What is said aloud stands beside the land, which sleeps while something lies over it.
  root.replaceChildren(board.element, ...board.voices, hud.element);
  for (const element of [board.element, hud.element])
    element.addEventListener(
      'pointerdown',
      ({ clientX: x, clientY: y }) => downs.down({ x, y, at: performance.now() }),
      true,
    );
  document.addEventListener('keydown', ({ key, repeat, ctrlKey, metaKey, altKey }) => {
    if (paused) return;
    if (key === 'Escape') {
      if (screen === 'settings') turnTo('pause');
      else if (screen === 'pause') turnTo('play');
      else if (!stepBack()) choose(undefined);
      return;
    }
    // The buttons of the chosen cell, in their order.
    if (screen !== 'play' || isBook || repeat || ctrlKey || metaKey || altKey || !/^[1-9]$/.test(key)) return;
    const action = actions()[Number(key) - 1];
    if (!action) return;
    if (hud.boxOf(action.id)) act(action.id, false);
    else {
      // The land was moved away with them. Nobody pays for what they do not see.
      arrange();
      render();
    }
  });

  /** The music goes with the hour and the player's setting. */
  function accompany(): void {
    sound?.accompany(hourOf(level.look, state.wave), settings.get('music'));
  }
  /** Nobody is there to hear it. */
  const hush = () => sound?.setPaused(paused || document.hidden);
  async function loadSound(): Promise<void> {
    try {
      const { createGameSound } = await import('./sound/sound.ts');
      sound = createGameSound(session.muted);
    } catch (error) {
      console.warn('Thủ Thành is silent:', error);
    }
    hush();
    accompany();
  }

  // Not needed for the first picture.
  let screens: typeof import('./hud/screens.ts') | undefined;
  async function loadScreens(): Promise<void> {
    if (screens) return;
    try {
      screens = await import('./hud/screens.ts');
    } catch (error) {
      console.warn('Thủ Thành has no settings yet:', error);
    }
    if (screen !== 'settings') return;
    if (screens) turnTo('settings');
    else {
      turnTo('pause');
      trouble = copy.settings.missing;
      board.say(trouble);
      render();
    }
  }

  /** What happens when a thing of the HUD is pressed, by its id. */
  const presses: Readonly<Record<string, (() => void) | undefined>> = {
    pause: () => turnTo('pause'),
    speed: () => {
      speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1;
      keep();
      render();
    },
    nearer: () => zoom(NEARER),
    farther: () => zoom(1 / NEARER),
    whole: () => scene.view.showWhole(),
    home: () => scene.view.goHome(),
    danger: () => scene.view.fly(toWorld(map.keep.q, map.keep.r)),
    wave: () => give({ type: 'wave', player: PLAYER }),
    on: () => {
      isStill = false;
      turnTo('play');
    },
    aside: () => {
      // After the end there is nothing to build and nothing to go on with.
      isStill = !over();
      turnTo('play');
    },
    again: () => {
      // What was built and won so far is worth a second touch, and a double tap is not one.
      const isWorth = !over() && (state.wave > 0 || state.towers.length > 0);
      if (isWorth && askedAt === undefined) {
        askedAt = performance.now();
        board.say(copy.pause.sure);
        render();
      } else if (!isWorth || performance.now() - (askedAt ?? 0) > SURE_MS) restart();
    },
    settings: () => turnTo('settings'),
    back: () => turnTo('pause'),
    close: () => void stepBack(),
    leave: () => {
      keep();
      session.leave();
    },
    sound: () => {
      askedAt = undefined;
      session.setMuted(!session.muted);
    },
    scope: () => {
      scope = scope === 'all' ? 'map' : 'all';
      render();
    },
    reset: () => {
      settings.reset();
      adjust();
    },
    ...Object.fromEntries(
      SETTING_IDS.map((id) => [
        `set-${id}`,
        () => {
          if (screens) settings.choose(id, screens.nextOf(settings, id), scope);
          adjust();
          board.say(things().find((thing) => thing.id === `set-${id}`)?.says ?? '');
        },
      ]),
    ),
  };

  const actions = (): Action[] => (chosen && !over() ? actionsOf(level, state, PLAYER, chosen, copy) : []);

  /** What the player looks at, by a touch or with a mouse. */
  function looking(): Looking | undefined {
    if (!chosen || over()) return undefined;
    const all = actions();
    const at = all.find(({ id }) => id === (touched?.id ?? pointed));
    return {
      ...{ level, state, cell: chosen, trials, actions: all, at: at?.id, says: settings.get('says') },
      isReady: at?.asks ? touched !== undefined : at !== undefined,
      isPointed: touched === undefined,
    };
  }

  function point(id: string, isOn: boolean): void {
    if (!id.startsWith('act-')) return;
    if (isOn) {
      pointed = id;
      if (touched?.id !== id) touched = undefined;
    } else if (pointed === id) pointed = undefined;
    render();
  }

  /**
   * The first touch shows what it would be, the second does it; a mouse has shown it already, unless this is the second
   * half of a double click. Selling always asks.
   */
  function act(id: string, isDouble: boolean): void {
    const action = actions().find((one) => one.id === id);
    if (!action) return;
    if (!action.order) {
      sound?.play('press');
      [isBook, touched, pointed] = [true, undefined, undefined];
      arrange();
      render();
      hud.focus('close');
      return;
    }
    const isAgain = touched?.id === id;
    const isMeant = action.asks
      ? isAgain && performance.now() - (touched?.at ?? 0) > SURE_MS
      : isAgain || (!isDouble && (pointed === id || settings.get('touches') === 'one'));
    if (isMeant && action.can === 'yes') {
      give(action.order);
      return;
    }
    sound?.play(isMeant ? 'refused' : 'press');
    if (!isAgain) touched = { id, at: performance.now() };
    render();
    board.say(things().find((thing) => thing.id === 'card')?.says ?? '');
  }

  /** Out of what is open at the chosen cell, one step at a time; false when nothing is. */
  function stepBack(): boolean {
    if (!isBook && !touched) return false;
    const wasBook = isBook;
    // Who closes it with keys goes on from where it was opened.
    const hadKeys = document.activeElement?.id === 'close';
    [isBook, touched] = [false, undefined];
    if (wasBook) arrange();
    render();
    if (wasBook && hadKeys) hud.focus('act-facts');
    return true;
  }

  function letGo(): void {
    [chosen, touched, pointed, isBook] = [undefined, undefined, undefined, false];
  }

  /** The land glides so far that all that stands around the chosen cell is on the glass, and comes back without one. */
  function arrange(): void {
    // Under the pause and the settings there is nothing to make room for; `turnTo` asks again.
    if (screen !== 'play') return;
    if (!chosen) {
      scene.arrange();
      return;
    }
    const list = things();
    let isNew = true;
    scene.arrange(chosen, formsAt(level, state, chosen), (block) => {
      const by = hud.glide(list, block, settings.get('where'), isNew);
      isNew = false;
      return by;
    });
  }

  /** What is set takes hold. */
  function heed(): void {
    scene.setQuality(settings.get('picture'));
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
    if (settings.isChosen('picture') || settings.get('picture') === 'simple' || (pace.last ?? SLOW) >= SLOW)
      return false;
    settings.suit('picture', 'simple');
    heed();
    return true;
  }

  function turnTo(next: Screen): void {
    const before = screen;
    screen = next;
    askedAt = undefined;
    trouble = undefined;
    if (next !== 'play') board.letGo();
    if (next === 'settings') void loadScreens();
    if (next === 'play' && before !== 'play') arrange();
    render();
    // The keys go on where the eye does.
    if (next === 'pause') hud.focus(before === 'settings' ? 'settings' : 'on');
    else if (next === 'settings') hud.focus('back');
    else if (before !== 'play') hud.focus(isStill ? 'on' : 'pause');
  }

  /** Time runs slower while the player looks at a cell during a wave, if they want it so. */
  const isReading = () => state.phase === 'wave' && chosen !== undefined && settings.get('reading') === 'slow';

  /** The view has shown the whole land since then. */
  let wholeSince = Number.NEGATIVE_INFINITY;
  const isSettled = () => {
    const isOnIt = ['farther', 'whole'].includes(document.activeElement?.id ?? '');
    const isByKeys = isOnIt && document.activeElement?.matches(':focus-visible');
    return !isByKeys && performance.now() - wholeSince > SETTLES_MS;
  };
  let wasSettled = true;

  /** The wave whose danger has been told: once is enough. */
  let warned = 0;
  function danger() {
    if (state.wave < warned) warned = 0;
    if (!isPressed(state, level)) return undefined;
    const at = onScreen(map.keep);
    const { width, height, room } = scene.view;
    // An open panel may hide the keep.
    const lowest = panel.isEmpty ? height : height - room.bottom;
    const book = hud.boxOf('facts');
    const isUnder = book && at.x > book.x && at.x < book.x + book.w && at.y > book.y && at.y < book.y + book.h;
    if (!isUnder && at.x >= 0 && at.x <= width && at.y >= 0 && at.y <= lowest) return undefined;
    if (warned !== state.wave) board.say(copy.look.danger);
    warned = state.wave;
    return at;
  }

  function line(): string {
    if (message) return message;
    if (isStill) return copy.pause.still;
    if (isReading()) return copy.slowed;
    const isNew = state.wave === 0 && state.towers.length === 0 && !chosen;
    return isNew && state.phase === 'ready' ? copy.pickCell : '';
  }

  function things(): Thing[] {
    const { wave, phase, lives, gold } = state;
    const waves = level.waves.length;
    if (screens && screen === 'settings') return screens.settings(settings, scope, copy, pace.last);
    if (screen !== 'play')
      return pause({ wave, waves, isMuted: session.muted, isSure: askedAt !== undefined, trouble }, copy);
    const seen = looking();
    const near = seen && (isBook ? facts(seen, copy) : around(seen, copy));
    const { isWhole, isNearest, hasHome } = scene.view;
    if (!isWhole) wholeSince = Number.POSITIVE_INFINITY;
    else if (wholeSince === Number.POSITIVE_INFINITY) wholeSince = performance.now();
    wasSettled = isSettled();
    const list = playing(
      {
        isBook,
        lives,
        gold: gold[PLAYER] ?? 0,
        wave,
        waves,
        phase,
        speed,
        hourOf: (n) => hourOf(level.look, n),
        coming: level.waves[wave]?.groups ?? [],
        isStill,
        note: line(),
        panel: panel.isEmpty ? undefined : panel.element.offsetHeight / glass.measure || PANEL,
        view: { isWhole, isNearest, hasHome, isSettled: wasSettled },
        mapRatio: small.ratio,
        danger: danger(),
      },
      copy,
    );
    return near ? [...list, ...near] : list;
  }

  /** The view that the buttons of the chosen cell were placed for. */
  let placedFrom = scene.view.goal;
  function tell(): void {
    const isOver = screen !== 'play';
    board.element.inert = isOver;
    placedFrom = scene.view.goal;
    hud.near(
      chosen && !isOver ? scene.blockAt(chosen, formsAt(level, state, chosen)) : undefined,
      settings.get('where'),
    );
    hud.show(things(), isOver);
    // A mouse is told that it came to a button, but not that the button went.
    if (pointed && !hud.boxOf(pointed)) pointed = undefined;
    small.show(state, scene.view);
  }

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

  /** What an act of the player's changed is seen at once. */
  function render(): void {
    follow();
    tell();
  }

  /** What a step changed; `find` tells the HUD of it soon enough. */
  function follow(): void {
    stale = true;
    unfound = true;
    // A wave may bring the next hour; without motion it is there at once.
    scene.setHour(hourOf(level.look, state.wave), calm ? undefined : performance.now());
    accompany();
    panel.show(state);
    board.note(line());
  }

  /** A line that only tells what is over goes by itself. */
  function tellAWhile(told: string): void {
    message = told;
    setTimeout(() => {
      if (message !== told) return;
      message = '';
      render();
    }, TOLD_MS);
  }

  function give(order: Command): void {
    if (paused) return;
    const hour = hourOf(level.look, state.wave);
    if (!command(level, state, order)) return;
    message = '';
    // One raises again and again, but builds elsewhere next. And who calls a wave has done reading: with a cell still
    // chosen all of it would come at the slower time.
    if (order.type !== 'upgrade') letGo();
    touched = undefined;
    if (order.type === 'wave') board.say(copy.waveOn(state.wave));
    if (order.type === 'wave')
      sound?.play(hourOf(level.look, state.wave) === 'night' && hour !== 'night' ? 'nightfall' : 'wave');
    else sound?.play(order.type === 'upgrade' ? 'raise' : order.type);
    if (!calm) scene.answer(order, performance.now());
    haptics.play('tap');
    arrange();
    keep();
    render();
  }

  function restart(): void {
    if (paused) return;
    state = newGame(level);
    pace.drop();
    scene.clear();
    letGo();
    message = '';
    isStill = false;
    scene.view.open(true);
    keep();
    turnTo('play');
  }

  function onScreen({ q, r }: Hex) {
    const { x, z } = toWorld(q, r);
    return scene.onScreen(x, z, surfaceAt(map, { q, r }));
  }

  function middle(): Hex | undefined {
    const { width, height, room } = scene.view;
    const off = (hex: Hex) => {
      const { x, y } = onScreen(hex);
      return Math.hypot(x - (width + room.left - room.right) / 2, y - (height + room.top - room.bottom) / 2);
    };
    const free = map.cells.filter(({ ground }) => ground === 'grass').map((hex) => ({ hex, off: off(hex) }));
    return free.toSorted((a, b) => a.off - b.off)[0]?.hex;
  }

  function reveal({ q, r }: Hex): void {
    const { x, z } = toWorld(q, r);
    scene.view.reveal(x, z, surfaceAt(map, { q, r }));
    arrange();
  }

  /** By a key or a button. Going nearer, one does not lose the chosen cell. */
  function zoom(by: number): void {
    const { view } = scene;
    const at = chosen && onScreen(chosen);
    const isSeen = at && at.x >= 0 && at.x <= view.width && at.y >= 0 && at.y <= view.height;
    view.zoom(by);
    if (chosen && isSeen && by > 1) reveal(chosen);
    else if (chosen && isSeen) arrange();
  }

  function choose(hex: Hex | undefined): void {
    if (paused || over()) return;
    const cell = hex && map.byKey.get(hexKey(hex));
    const same = hex && chosen && sameHex(hex, chosen);
    message = '';
    // The land was moved so far that its buttons went: a tap on it brings them back.
    const isAway = same && !isBook && !hud.boxOf(actions()[0]?.id ?? '');
    // A tap on the road, on a tree or on the chosen cell lets go of the choice.
    letGo();
    if (cell && (!same || isAway) && cell.ground === 'grass') {
      chosen = { q: cell.q, r: cell.r };
      sound?.play('tile');
    }
    arrange();
    if (cell) {
      const tower = towerAt(state, cell);
      board.say(tower ? copy.level(copy.towers[tower.kind], tower.level + 1) : copy.cell[cell.ground]);
    }
    render();
    if (chosen) foresee(chosen, formsAt(level, state, chosen));
  }

  /** What each tower is worth here is found before it is asked, one between two pictures, so that a card is there at once. */
  function foresee(cell: Hex, [form, ...rest]: readonly Form[]): void {
    if (!form || settings.get('says') !== 'worth') return;
    setTimeout(() => {
      if (chosen !== cell) return;
      trials.worthOf(state, cell, form.kind, form.level);
      foresee(cell, rest);
    }, FORESEE_MS);
  }

  const isSeen = (place: Hex): boolean => {
    const { x, y } = onScreen(place);
    const { width, height } = scene.view;
    return x >= 0 && x <= width && y >= 0 && y <= height;
  };

  /** What a step did, told to ears and hands, and to the flow. */
  function hear(events: readonly GameEvent[]): void {
    sound?.hear(events, isSeen);
    for (const event of events) {
      if (event.type === 'leak') haptics.play('error');
      if (event.type === 'wave-cleared' || event.type === 'won' || event.type === 'lost') pace.end();
      if (event.type === 'wave-cleared') {
        const told = copy.cleared(state.wave);
        tellAWhile(suitPicture() ? `${told} ${copy.simpler}` : told);
      }
      if (event.type === 'won') haptics.play('success');
      if (event.type === 'won' || event.type === 'lost') {
        letGo();
        scene.view.goHome();
      }
      if (event.type === 'wave-cleared' || event.type === 'won' || event.type === 'lost') {
        keep();
      }
    }
  }

  function preview(): Preview | undefined {
    if (!chosen) return undefined;
    const tower = towerAt(state, chosen);
    const all = actions();
    const at = all.find(({ id }) => id === (touched?.id ?? pointed));
    const form = at?.form;
    const range = form ? (TOWERS[form.kind][form.level]?.range ?? 0) : 0;
    const canBuild = at ? at.can === 'yes' : all.some(({ can }) => can === 'yes');
    return {
      hex: chosen,
      range: tower ? levelOf(tower).range : range,
      wider: tower && range,
      ghost: form,
      as: tower ? 'mine' : canBuild ? 'can' : 'dear',
    };
  }

  const clock = createClock();
  let found = 0;
  let foundFrom = scene.view.view;
  /** Ten times a second is enough for what lies over the picture, and nothing at all while nothing changes. */
  function find(now: number): void {
    const { view } = scene.view;
    const isSame = !unfound && view === foundFrom && wasSettled === isSettled();
    // What stands around a chosen cell goes with the land.
    const isMoved = chosen !== undefined && scene.view.goal !== placedFrom;
    if (!isMoved && (isSame || now - found < FIND_EVERY_MS)) return;
    [unfound, found, foundFrom] = [false, now, view];
    tell();
  }

  const frames = createFrames((now, elapsed) => {
    scene.view.step(Math.min(elapsed, MAX_FRAME_MS));
    const rate = !isRunning() ? 0 : isReading() ? speed * READING_PACE : speed;
    const { steps, between } = clock.advance(elapsed, rate);
    const moving = state.phase === 'wave' && isRunning();
    if (moving) pace.saw(elapsed);
    for (let i = 0; i < steps; i++) {
      // Between waves the rules stand still, so a map left open costs nothing and changes nothing.
      if (state.phase !== 'wave') break;
      const events = step(level, state);
      if (!calm) scene.show(events, now);
      hear(events);
    }
    if (moving && now - kept > KEEP_EVERY_MS) keep();
    if (steps > 0 && moving) follow();
    find(now);
    hud.draw(now);
    if (!moving && !stale && !scene.busy) return;
    stale = false;
    scene.draw(state, state.phase === 'wave' ? between : 1, calm ? 0 : now, preview());
  });

  // A phone may take the graphics memory back while the game is away; Three.js fills it again, then we draw.
  canvas.addEventListener('webglcontextrestored', () => size());
  let isOpen = false;
  function fit(): void {
    const { clientWidth: width, clientHeight: height } = board.element;
    const measure = measureOf(width, height, device === 'touch', settings.get('size'));
    glass = { width, height, insets: session.insets, measure };
    scene.resize(width, height, roomFor(glass), measure);
    hud.resize(glass);
    // Only now is it known how much of the land there is room for.
    if (!isOpen && width > 0 && height > 0) {
      isOpen = true;
      scene.view.open(!saved.game);
    }
    if (chosen) arrange();
    unfound = true;
  }
  /** At once, for a canvas is emptied by its new size and would blink; and while the game is paused no picture follows. */
  function drawNow(): void {
    scene.draw(state, 1, 0, preview());
    tell();
    hud.draw(performance.now());
  }
  function size(): void {
    fit();
    drawNow();
  }
  new ResizeObserver(size).observe(board.element);
  // It is as high as its words need, and stands on the lower edge.
  new ResizeObserver(tell).observe(panel.element);
  size();
  later?.then((models) => {
    if (!models.real && Object.keys(models.monsters).length === 0) return;
    const { view, goal } = scene.view;
    scene.dispose();
    scene = open(models);
    hud.dress(models);
    // The new view knows of no finger, so one that lies on the land would be taken for a tap.
    board.letGo();
    fit();
    if (isOpen) {
      scene.view.set(view);
      // It may have been on its way to the keep.
      scene.view.fly(goal);
      // The new view has not made room yet.
      if (chosen) arrange();
    }
    drawNow();
  });

  const run = () => {
    if (!paused && !document.hidden) frames.run();
  };
  // Registered before any await, so no pause is missed (Game Contract §11).
  session.onPause(() => {
    paused = true;
    askedAt = undefined;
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
    sound?.setMuted(muted);
    haptics.setEnabled(!muted);
    if (JSON.stringify(insets) !== JSON.stringify(glass.insets)) size();
    render();
  });
  session.onBack(() => {
    if (screen === 'settings') turnTo('pause');
    else if (screen === 'pause' || over()) return false;
    else if (chosen) {
      // Also while the hub has the game stand still, when nothing can be chosen.
      if (!isBook || !stepBack()) letGo();
      arrange();
      render();
    } else turnTo('pause');
    return true;
  });
  document.addEventListener('visibilitychange', () => {
    hush();
    if (document.hidden) frames.halt();
    else run();
  });

  render();
  run();
  // The first picture stands before the rest is asked for.
  setTimeout(() => void Promise.all([loadScreens(), loadSound()]), AFTER_FIRST_MS);
  return {
    get scene() {
      return scene;
    },
    get hudDrawn() {
      return hud.drawn;
    },
  };
}
