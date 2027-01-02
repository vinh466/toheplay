// The flow: it joins the parts and is the only one that knows them all. The parts are one game on one level (play.ts)
// with what is chosen in it (acting.ts), what lies over the land (menus.ts), what is on the glass (showing.ts), what one
// hears (hearing.ts), the HUD (hud/) and the land to act on (ui/). Here they get a page, pictures one after another, the hub's word and the save.
import type { Session } from '@toheplay/game-sdk';
import { prefersReducedMotion } from '@toheplay/game-ui';
import type { WebGLRenderer } from 'three';
import { FIRST_LEVEL } from '../content/first.ts';
import { gradeCalled } from '../content/grades.ts';
import { isBoss } from '../content/units.ts';
import type { Command, GameEvent } from '../rules/game.ts';
import type { Hex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { stepOut } from './back.ts';
import { frontier, hasBuilt, hasLamp, isFirstTime, isTouched, isUnderWay, lampsOf, withLamps } from './campaign.ts';
import { MAX_FRAME_MS, READING_PACE } from './clock.ts';
import { createCounting } from './counting.ts';
import { createFrames } from './frames.ts';
import { createHearing } from './hearing.ts';
import { createPresses } from './hud/double.ts';
import { createHud } from './hud/hud.ts';
import { wordsOfTitle } from './hud/title.ts';
import { ISLE } from './hud/what.ts';
import { type Glass, measureOf, roomFor } from './hud/where.ts';
import { createMenus, type Menus } from './menus.ts';
import { createModels } from './models.ts';
import { createPace, SLOW } from './pace.ts';
import { createPlay, type Play } from './play.ts';
import { readSave, SPEEDS, type Speed, writeSave } from './save.ts';
import { needsLight, seekLight } from './scene/lightmap.ts';
import type { Pieces } from './scene/pieces.ts';
import { toWorld } from './scene/place.ts';
import { createRenderer, type LevelScene } from './scene/scene.ts';
import { createSettings } from './settings/store.ts';
import { createShowing, type Showing } from './showing.ts';
import { createBoard, NEARER } from './ui/board.ts';
import { copyFor } from './ui/copy.ts';
import { el } from './ui/dom.ts';
import type { Veil } from './veil.ts';
import type { Voyage } from './voyage.ts';
import type { Ways } from './ways.ts';

const PLAYER = 0;
/** During a wave the game is kept this often too, so a phone that dies loses seconds. */
const KEEP_EVERY_MS = 3000;
/** What the first picture does not need is asked for this long after it. */
const AFTER_FIRST_MS = 600;
/** The end of a level comes by itself, perhaps under a finger that was on its way: so long it takes no touch. */
const LANDS_MS = 500;
/** So long after the hammer the bells of a last form begin. */
const RINGS_MS = 180;
interface Basics {
  readonly session: Session;
  readonly root: HTMLElement;
  readonly pieces: Pieces;
  /** The models, if they had not come when the game had to start. */
  readonly later?: Promise<Pieces> | undefined;
}
/** What is played, in its order: `all` asks for the rest, if it had not come when the game had to start. */
interface Campaign {
  readonly levels: readonly Level[];
  readonly all?: (() => Promise<readonly Level[] | undefined>) | undefined;
  readonly first?: undefined;
}
/** One land alone, for tools that try it. */
interface Trial {
  readonly first: Level;
  readonly levels?: undefined;
  readonly all?: undefined;
}
export type GameOf = Basics & (Campaign | Trial);

/** For tools and tests. */
export interface Playing {
  readonly scene: LevelScene;
  /** How often the HUD was drawn. */
  readonly hudDrawn: number;
}

/** For tests of the way from level to level. */
export interface Roaming extends Playing {
  readonly level: Level;
  /** Begins a level, as the islands do. */
  enter(level: Level): void;
}

/** Without a graphics card there is only a line that says so. */
export function startGame(given: GameOf): Roaming | undefined {
  const { session, root, pieces, later, first, all } = given;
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
  let levels = given.levels ?? [given.first];
  let isAll = !all;
  const saved = readSave(session.lastSave, levels);
  let { lamps, otherSpeed, stranded, grade } = saved;
  /**
   * The stranded game is on a level that has not come yet. It stays in the save whatever is played meanwhile, and takes
   * its place again once its level is here and nothing else is under way.
   */
  let isWaiting = !isAll && stranded !== undefined && levels.every(({ id }) => id !== stranded?.game.level);
  // Behind the title lies the last land, or else the one where one goes on.
  const level = levels.find(({ id }) => id === saved.game?.level) ?? landAhead();
  // A finger or a mouse is what tells a phone from a computer; nothing else about the device is asked.
  const device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  const settings = createSettings(saved.settings, level.id, device);
  const calm = prefersReducedMotion();
  const pace = createPace();
  const hearing = createHearing(session.muted);
  const downs = createPresses();
  /** The player has built a tower, in this game or before it. */
  let isBuilder = hasBuilt(saved);
  let speed: Speed = saved.speed;
  /** The hub let the game stand still; nothing is drawn and nothing answers. */
  let paused = false;
  let glass: Glass = { width: 1, height: 1, insets: session.insets, measure: 1 };
  /** The picture is out of date. Between waves nothing moves, so nothing is drawn and the phone rests. */
  let stale = true;
  let kept = 0;
  let endedAt = Number.NEGATIVE_INFINITY;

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
  const hud = createHud({
    copy,
    calm,
    press,
    point: (id, isOn) => {
      if (id.startsWith('act-')) play.acting.point(id, isOn);
    },
    lost: () => (isOnLand() ? renderer.domElement.focus() : menus.hold()),
  });
  const now = () => ({
    level: play.level,
    state: play.state,
    lamps,
    pace: pace.last,
    levels,
    isAll,
    isShort: isShort(),
    grade: gradeCalled(grade),
  });
  const menus = createMenus({
    ...{ copy, session, settings, hud, play: enter, say: board.say, changed: render, adjusted: adjust },
    ...{ more: reach, settle },
    choose: (id) => {
      // A word that only a newer game knows is "Vừa" here, and stays until another is chosen.
      if (id === gradeCalled(grade)) return;
      grade = id;
      keep();
    },
    // Who comes for the first time is in the first level at once; everybody else is asked by the title.
    first: isFirstTime(saved) ? 'play' : 'title',
    now,
    sea: {
      places: () => voyage?.places() ?? [],
      goTo: (index) => {
        voyage?.goTo(index);
        ways?.heed();
      },
    },
    cross: (way, act, to) => (ways ? ways.cross(way, act, to) : act()),
    learned: ({ PLACES, lateFaces, createWays }) => {
      const { isDouble } = downs;
      ways = createWays({
        ...{ renderer, calm, isDouble, hud, menus, models, settings, now, make, ground: board.element },
        isAwake: () => !paused,
        late: (isLate, here) => (isLate ? board.say(copy.loading) : board.sayInstead(here, copy.loading)),
        play: () => play,
      });
      ({ voyage, veil } = ways);
      adoptMap();
      hud.adopt('sea', voyage.element);
      hud.learn(PLACES, lateFaces);
      ways.heed();
      // There is more at a chosen cell now, and it needs room.
      play.acting.arrange();
      // The lesson was waiting for it.
      render();
    },
    turned,
  });
  const counting = createCounting({
    ...{ settings, calm, copy, hud, me: PLAYER, changed: render },
    play: () => play,
    go: (hex) => {
      choose(hex);
      reveal(hex);
    },
  });
  /** The sea between the islands comes after the first picture. */
  let voyage: Voyage | undefined;
  /** And so does the cloud between two pictures. */
  let veil: Veil | undefined;
  let ways: Ways | undefined;
  const openPlay = (on: Level, state?: Play['state']): Play =>
    createPlay({
      opened: counting.join,
      ground: voyage?.groundOf(on),
      ...{ renderer, level: on, me: PLAYER, state, pieces: models.pieces, calm, copy, settings, hud },
      ...{ isOnLand, give, changed: render, say: board.say, ring: hearing.play },
      grade: () => gradeCalled(grade),
      all: () => showing.things(),
      isAwake: () => !paused,
      late: () => menus.late,
      isMissing: () => menus.isMissing,
    });
  const models = createModels({ pieces, later, came: dress });
  // One in which nothing was done yet begins anew, by what was chosen since: its rules and its strength.
  let play = openPlay(level, saved.game && isTouched(saved.game) ? saved.game : undefined);
  const showing: Showing = createShowing({
    ...{ me: PLAYER, copy, settings, menus, hud, board, counting, isReading, lesson, changed: render },
    play: () => play,
    speed: () => speed,
    isBuilder: () => isBuilder,
  });
  if (saved.dropped && !isWaiting) showing.say(copy.dropped);
  hud.wear(settings.get('palette'));
  hud.dress(pieces);
  // What is said aloud stands beside the land, which sleeps while something lies over it.
  root.replaceChildren(board.element, ...board.voices, hud.element);

  /** The small map of this land takes its corner, once it is there. */
  function adoptMap(): void {
    if (play.small) hud.adopt('map', play.small.element);
  }
  function isOnLand(): boolean {
    return menus.screen === 'play';
  }
  /** The land is left for a screen, or a screen for the land. */
  function turned(from: Menus['screen']): void {
    if (from === 'play') {
      showing.passOn();
      keep();
    }
    ways?.turned(from, glass);
    // The title saw the land from high above, and one comes down from there.
    if (isOnLand() && from === 'title') play.scene.view.goHome();
    if (!isOnLand()) board.letGo();
    else if (from !== 'play') play.acting.arrange();
    // Who goes on with a game hears who is on the road. After a pause one knows it.
    if (isOnLand() && (from === 'title' || from === 'islands')) {
      const boss = showing.things().find(({ id, isGone }) => id === 'boss' && !isGone);
      if (boss?.says) board.say(boss.says);
    }
    render();
  }
  /** A level teaches for as long as its keep was never held; a land that is only tried does not. */
  function lesson(isAdrift: boolean): ReturnType<Parameters<typeof createShowing>[0]['lesson']> {
    const { late, isStill, isLooking } = menus;
    const { level: on, state, acting, seeing } = play;
    if (!late || first || isStill || isLooking || !levels.includes(on) || hasLamp(lamps, on.id, 'held'))
      return undefined;
    // A free cell keeps the room of its card before there is one.
    const around = () => acting.things().flatMap(({ id, isGone }) => (isGone ? [] : [id]));
    const isAtOnce = device === 'mouse' || settings.get('touches') === 'one';
    const { hasSeenAll } = seeing;
    const learning = { levels, level: on, state, me: PLAYER, chosen: acting.chosen, hasSeenAll, isBuilder, around };
    return late.taught(learning, isAtOnce, seeing.placeOf, copy, seeing.keepAt(isAdrift));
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
      otherSpeed = undefined;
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
    invite: () => session.invite(),
    leave: () => {
      keep();
      session.leave();
    },
  };
  function press(id: string, isByHand: boolean): void {
    if (paused || veil?.isClosing || performance.now() - endedAt < LANDS_MS) return;
    if (id.startsWith('act-')) {
      play.acting.act(id, isByHand && downs.isDouble());
      return;
    }
    // What came under the finger after the first half of a double tap: nobody has seen it yet, let alone meant it.
    if (isByHand && downs.isStray(id)) return;
    if (id.startsWith(ISLE)) menus.pick(Number(id.slice(ISLE.length)));
    else presses[id]?.();
    counting.press(id);
    // The call of a wave is a sound of its own.
    if (id !== 'wave') hearing.play('press');
  }
  for (const element of [board.element, hud.element])
    element.addEventListener(
      'pointerdown',
      ({ clientX: x, clientY: y, timeStamp: at, target }) =>
        downs.down({ x, y, at, seen: performance.now(), on: (target as Element).id }),
      true,
    );
  document.addEventListener('keydown', ({ key, repeat, ctrlKey, metaKey, altKey }) => {
    if (paused || veil?.isClosing) return;
    if (key === 'Escape') {
      if (menus.screen === 'pause') menus.begin();
      else if (!isOnLand()) {
        // From the title there is no farther out by keys: to leave has a button of its own.
        if (menus.screen !== 'title') goBack();
      } else if (menus.isLooking) presses.seen?.();
      else if (!play.acting.stepBack()) choose(undefined);
      return;
    }
    if (menus.screen === 'islands') {
      // The way goes up on a glass that stands, and to the right on one that lies.
      if (key === 'ArrowRight' || key === 'ArrowUp') menus.pickNext(1);
      else if (key === 'ArrowLeft' || key === 'ArrowDown') menus.pickNext(-1);
      return;
    }
    // The buttons of the chosen cell, in their order.
    if (!isOnLand() || repeat || ctrlKey || metaKey || altKey || !/^[1-9]$/.test(key)) return;
    play.acting.actAt(Number(key));
  });

  function choose(hex: Hex | undefined): void {
    if (paused || play.isOver) return;
    showing.say('');
    menus.lookAway();
    // What tells how much a tower is worth is asked for again, if it did not come.
    void menus.load();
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
    isBuilder ||= order.type === 'build';
    showing.say('');
    if (order.type === 'wave') {
      // Once with each wave, for a network that was gone only for a moment.
      void menus.load();
      models.need(play.level);
      menus.lookAway();
      board.say(copy.waveOn(play.state.wave));
      hearing.play(play.hour === 'night' && before !== 'night' ? 'nightfall' : 'wave');
    } else {
      const { type } = order;
      hearing.play(type === 'upgrade' || type === 'form' ? 'raise' : type === 'aim' ? 'press' : type);
      // A last form is won once: it rings on.
      if (type === 'form') setTimeout(hearing.play, RINGS_MS, 'cleared');
    }
    hearing.tap();
    if (!isWaiting) stranded = undefined;
    keep();
    render();
  }
  /** A new game on this level. The land that is left gives back all it holds, and the page stays as it is. */
  function enter(next: Level): void {
    if (paused) return;
    pace.drop();
    voyage?.close();
    showing.say('');
    if (next === play.level) {
      play.restart();
      // Who had no model yet may have one this time.
      models.need(next);
    } else open(next);
    keep();
    menus.begin();
  }
  /** Another land in the place of this one, with the game that was left on it, or a new one. */
  function open(next: Level, state?: Play['state']): void {
    board.letGo();
    // Before the last one goes: they share what the graphics card made of our shaders.
    const following = ways?.take(state ? undefined : next) ?? make(next, state);
    play.dispose();
    menus.renew();
    play = following;
    adoptMap();
    models.need(next);
    heed();
    showTitle();
  }

  function make(next: Level, state?: Play['state']): Play {
    settings.turnTo(next.id);
    return openPlay(next, state);
  }

  // The levels that come after the first picture.

  /** What the title should speak of is not here yet: the game under way, or where one goes on. */
  function isShort(): boolean {
    return !isAll && !isUnderWay(play.state) && (isWaiting || !frontier(levels, lamps));
  }
  /** All levels are asked for. With them it shows which game goes on, and what the title offers. */
  async function reach(): Promise<void> {
    const came = isAll ? undefined : await all?.();
    // Somebody else may have asked for them too.
    if (!came || isAll) return;
    [levels, isAll] = [came, true];
    setTimeout(seekNight, AFTER_FIRST_MS);
    if (isWaiting && !readSave(stranded, levels).game) {
      isWaiting = false;
      showing.say(copy.dropped);
    }
    if (menus.screen === 'title') {
      settle();
      // Behind the title lies the land where one goes on, as if it had been here from the start.
      const next = landAhead();
      if (next !== play.level && !isTouched(play.state)) open(next);
    }
    render();
  }
  /** What shows a night is here before one gets to a land that has one, but never before the first picture. */
  function seekNight(): void {
    if (levels.some(needsLight)) void seekLight();
  }
  /** The game that waited for its level takes its place again, unless another is under way. */
  function settle(): void {
    if (!isWaiting || !isAll || isUnderWay(play.state)) return;
    const { game } = readSave(stranded, levels);
    [stranded, isWaiting] = [undefined, false];
    if (game) open(levels.find(({ id }) => id === game.level) ?? FIRST_LEVEL, game);
  }
  /** Where one goes on, or the last there is. */
  function landAhead(): Level {
    return frontier(levels, lamps) ?? levels.at(-1) ?? FIRST_LEVEL;
  }
  /** One step out for the way back of the device; false when the next one is out of the game. */
  function goBack(): boolean {
    // Who wants out does not wait for a way that has just begun.
    veil?.finish();
    const { screen, settingsFrom, isLooking } = menus;
    const next = stepOut({ screen, settingsFrom, isOpen: isLooking || play.acting.chosen !== undefined });
    if (next === 'leave') return false;
    if (screen === 'islands') menus.presses.back?.();
    else if (next !== 'close') menus.turnTo(next);
    else {
      // Also while the hub has the game stand still, when nothing can be chosen.
      menus.lookAway();
      play.acting.letGo();
      play.acting.arrange();
      render();
    }
    return true;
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
    play.heed();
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
    const own = { speed, otherSpeed, settings: settings.keep(), grade, lamps, beside: saved.beside };
    session.save(writeSave({ ...own, game: play.state, stranded }, levels)).then(
      () => {
        // While another game waits for its level, this one is not kept.
        if (isWaiting && isUnderWay(play.state)) showing.say(copy.saveFailed);
        else showing.unsay(copy.saveFailed);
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
    for (const event of events) {
      const { type } = event;
      if (type === 'came') board.say(copy.bossComes(copy.enemies[event.kind]));
      if (type === 'kill' && isBoss(event.kind)) board.say(copy.bossFalls(copy.enemies[event.kind]));
      if (type !== 'wave-cleared' && type !== 'won' && type !== 'lost') continue;
      pace.end();
      if (type === 'wave-cleared') {
        const told = copy.cleared(play.state.wave);
        const isSimpler = suitPicture();
        showing.sayAWhile(isSimpler ? `${told} ${copy.simpler}` : told, !isSimpler);
      } else {
        play.acting.letGo();
        play.scene.view.goHome();
        lamps = withLamps(lamps, play.level.id, lampsOf(play.state, play.level));
        endedAt = performance.now();
        // It keeps the game itself.
        menus.turnTo('end');
        continue;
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
    veil?.step(now);
    if (veil?.isShut) {
      if (!veil.isLeaving) showing.draw(now);
      return;
    }
    if (voyage?.isOpen) {
      // Their names go with the islands.
      if (voyage.busy || stale) {
        stale = false;
        voyage.draw(now);
        showing.tell();
      } else voyage.drift(now);
      showing.draw(now);
      return;
    }
    if (ways?.step(elapsed)) stale = true;
    play.scene.view.step(Math.min(elapsed, MAX_FRAME_MS));
    const isRunning = isOnLand() && !menus.isStill && !veil?.isOn;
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

  /** The title has all of its land, whatever the glass. */
  function showTitle(): void {
    if (menus.screen === 'title') play.scene.view.showTitle(true, wordsOfTitle(glass));
  }
  /** Everything takes the size of the glass, and is drawn at once: a canvas is emptied by a new size and would blink. */
  function size(): void {
    const { clientWidth: width, clientHeight: height } = board.element;
    const measure = measureOf(width, height, device === 'touch', settings.get('size'));
    glass = { width, height, insets: session.insets, measure };
    hud.resize(glass);
    play.fit(width, height, roomFor(glass), measure);
    showTitle();
    voyage?.fit(glass);
    drawNow();
  }
  /** Also while the hub has the game stand still, when no picture follows. */
  function drawNow(): void {
    showing.mark();
    // Nobody sees it, and it is drawn when the cloud opens.
    if (veil?.isShut) {
      stale = true;
      return;
    }
    if (voyage?.isOpen) voyage.show();
    else play.draw(0, true);
    showing.tell();
    hud.draw(performance.now());
  }
  // A phone may take the graphics memory back while the game is away; Three.js fills it again, then we draw.
  renderer.domElement.addEventListener('webglcontextrestored', size);
  new ResizeObserver(size).observe(board.element);
  size();
  /** Better models have come. */
  function dress(better: Pieces): void {
    hud.dress(better);
    play.dress(better);
    // The new view knows of no finger, so one that lies on the land would be taken for a tap.
    board.letGo();
    drawNow();
  }
  models.need(level);

  // The hub's word.

  const run = () => {
    if (!paused && !document.hidden) frames.run();
  };
  const hush = () => hearing.hush(paused || document.hidden);
  // Registered before any await, so no pause is missed (Game Contract §11).
  session.onPause(() => {
    veil?.finish();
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
  session.onBack(goBack);
  document.addEventListener('visibilitychange', () => {
    hush();
    if (document.hidden) frames.halt();
    else run();
  });

  hush();
  render();
  run();
  if (menus.screen === 'title') menus.seek();
  // The first picture stands before the rest is asked for.
  setTimeout(() => {
    seekNight();
    void Promise.all([menus.load(), hearing.load(), counting.load()]);
  }, AFTER_FIRST_MS);
  return {
    get level() {
      return play.level;
    },
    enter,
    get scene() {
      return play.scene;
    },
    get hudDrawn() {
      return hud.drawn;
    },
  };
}
