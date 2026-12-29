// The flow: it holds the state, gives commands to the rules, moves them with the clock, and keeps every command before
// the player can leave. It is the only one that knows the rules, the scene (scene/) and the panels (ui/) together.
import type { Session } from '@toheplay/game-sdk';
import { createHaptics, createSound, prefersReducedMotion } from '@toheplay/game-ui';
import type { WebGLRenderer } from 'three';
import { FIRST_LEVEL, levelById } from '../content/levels.ts';
import { TOWERS } from '../content/units.ts';
import { type Command, command, type GameEvent, levelOf, newGame, type State, step, towerAt } from '../rules/game.ts';
import { type Hex, hexKey, sameHex } from '../rules/hex.ts';
import { createClock, READING_PACE } from './clock.ts';
import { createFrames } from './frames.ts';
import { readSave, SPEEDS, type Speed, writeSave } from './save.ts';
import { hourOf } from './scene/hours.ts';
import type { Pieces } from './scene/pieces.ts';
import { createRenderer, createScene, type LevelScene, type Preview } from './scene/scene.ts';
import { createSettings } from './settings/store.ts';
import { createBoard } from './ui/board.ts';
import { copyFor } from './ui/copy.ts';
import { el } from './ui/dom.ts';
import { createDrawer } from './ui/drawer.ts';
import { createPanel } from './ui/panel.ts';
import { createStats } from './ui/stats.ts';

const PLAYER = 0;
/** During a wave the game is kept this often too, so a phone that dies loses seconds. */
const KEEP_EVERY_MS = 3000;

/** `later`: the models, if they had not come when the game had to start. */
export function startGame(session: Session, root: HTMLElement, pieces: Pieces, later?: Promise<Pieces>): void {
  const copy = copyFor(session.locale);
  const saved = readSave(session.lastSave);
  let speed: Speed = saved.speed;
  let state: State = saved.game ?? newGame(FIRST_LEVEL);
  const level = levelById(state.level) ?? FIRST_LEVEL;
  const { map } = level;
  // A finger or a mouse is what tells a phone from a computer; nothing else about the device is asked.
  const device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
  const settings = createSettings(saved.settings, level.id, device);
  let chosen: Hex | undefined;
  let paused = false;
  let message = saved.dropped ? copy.dropped : '';
  /** The picture is out of date. Between waves nothing moves, so nothing is drawn and the phone rests. */
  let stale = true;

  let renderer: WebGLRenderer;
  try {
    renderer = createRenderer();
  } catch {
    const line = el('p', 'failed', copy.noGraphics);
    line.setAttribute('role', 'alert');
    root.replaceChildren(line);
    return;
  }
  const open = (from: Pieces): LevelScene => {
    const opened = createScene(renderer, {
      map,
      season: level.look.season,
      pieces: from,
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

  const calm = prefersReducedMotion();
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
    pick: (x, y) => scene.pick(x, y, state.towers),
    open: () => !paused && !over(),
    chosen: () => chosen,
    choose,
  });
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
    keep();
    render();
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
      if (event.type === 'won' || event.type === 'lost') chosen = undefined;
      if (event.type === 'wave-cleared' || event.type === 'won' || event.type === 'lost') keep();
    }
    if (kills > 0) sound.play('pop');
  }

  function preview(): Preview | undefined {
    if (!chosen) return undefined;
    const tower = towerAt(state, chosen);
    return { hex: chosen, range: (tower ? levelOf(tower) : TOWERS[panel.hinted][0])?.range ?? 0 };
  }

  const clock = createClock();
  const frames = createFrames((now, elapsed) => {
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
    if (!moving && !stale && !scene.busy) return;
    stale = false;
    scene.draw(state, state.phase === 'wave' ? between : 1, calm ? 0 : now, preview());
  });

  // A phone may take the graphics memory back while the game is away; Three.js fills it again, then we draw.
  canvas.addEventListener('webglcontextrestored', () => size());
  function size(): void {
    scene.resize(board.element.clientWidth, board.element.clientHeight);
    // A canvas is emptied by its new size: drawn at once, or it blinks.
    scene.draw(state, 1, 0, preview());
  }
  new ResizeObserver(size).observe(board.element);
  size();
  later?.then((models) => {
    if (!models.real) return;
    scene.dispose();
    scene = open(models);
    size();
  });

  const run = () => {
    if (!paused && !document.hidden) frames.run();
  };
  // Registered before any await, so no pause is missed (Game Contract §11).
  session.onPause(() => {
    paused = true;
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
}
