// The game on the screen: it owns the state, turns taps into commands, moves the rules with the clock, and keeps every
// command before the player can leave. Rules: ../rules; picture: view.ts.
import type { Session } from '@toheplay/game-sdk';
import { createHaptics, createSound, prefersReducedMotion } from '@toheplay/game-ui';
import { FIRST_LEVEL, levelById } from '../content/levels.ts';
import { TOWERS, type TowerKind } from '../content/units.ts';
import {
  allowed,
  type Command,
  command,
  type GameEvent,
  levelOf,
  newGame,
  type State,
  sellValue,
  step,
  type Tower,
  towerAt,
  upgradeCost,
} from '../rules/game.ts';
import { fromOffset, type Hex, hexKey, sameHex } from '../rules/hex.ts';
import { createClock } from './clock.ts';
import { copyFor } from './copy.ts';
import { hourOf } from './hours.ts';
import { readSave, SPEEDS, type Speed, writeSave } from './save.ts';
import { createView, firstRange, type Preview, type View } from './view.ts';

const PLAYER = 0;
/** During a wave the game is kept this often too, so a phone that dies loses seconds. */
const KEEP_EVERY_MS = 3000;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

export function startGame(session: Session, root: HTMLElement): void {
  const copy = copyFor(session.locale);
  const saved = readSave(session.lastSave);
  let speed: Speed = saved.speed;
  let state: State = saved.game ?? newGame(FIRST_LEVEL);
  const level = levelById(state.level) ?? FIRST_LEVEL;
  const { map } = level;
  let selected: Hex | undefined;
  let paused = false;
  let message = saved.dropped ? copy.dropped : '';
  /** The picture is out of date. Between waves nothing moves, so nothing is drawn and the phone rests. */
  let stale = true;

  let view: View;
  try {
    view = createView(map, (sky) => {
      document.body.style.background = sky;
    });
  } catch {
    const line = el('p', 'failed', copy.noGraphics);
    line.setAttribute('role', 'alert');
    root.replaceChildren(line);
    return;
  }

  const calm = prefersReducedMotion();
  const sound = createSound({ muted: session.muted });
  const haptics = createHaptics({ enabled: !session.muted });
  let shade = session.theme;
  const theme = (value: 'light' | 'dark') => {
    shade = value;
    view.setHour(hourOf(shade, state.wave));
    stale = true;
  };
  theme(session.theme);

  // The frame around the map.
  const stat = (label: string) => {
    const box = el('div', 'stat');
    const value = el('b');
    box.append(el('span', '', label), value);
    return { box, value };
  };
  const lives = stat(copy.lives);
  const gold = stat(copy.gold);
  const wave = stat(copy.wave);
  const speedButton = el('button');
  speedButton.type = 'button';
  speedButton.id = 'speed';
  const stats = el('div', 'stats');
  stats.append(lives.box, gold.box, wave.box, speedButton);
  const board = el('div', 'board');
  const { canvas } = view;
  canvas.id = 'board';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', copy.board);
  const panel = el('div', 'panel');
  const spoken = el('p', 'unseen');
  spoken.setAttribute('aria-live', 'polite');
  board.append(canvas, spoken);
  root.replaceChildren(stats, board, panel);

  let kept = 0;
  const keep = () => {
    kept = performance.now();
    session.save(writeSave({ speed, game: state })).then(
      () => {
        if (message === copy.saveFailed) message = '';
        render();
      },
      () => {
        message = copy.saveFailed;
        render();
      },
    );
  };

  const over = () => state.phase === 'won' || state.phase === 'lost';

  function give(order: Command): void {
    if (paused || !command(level, state, order)) return;
    message = '';
    if (order.type === 'sell') selected = undefined;
    sound.play(order.type === 'wave' ? 'pop' : 'merge');
    haptics.play('tap');
    keep();
    render();
  }

  function button(className: string, onPress: () => void, ...content: (string | Node)[]): HTMLButtonElement {
    const element = el('button', className);
    element.type = 'button';
    element.append(...content);
    element.addEventListener('click', onPress);
    return element;
  }

  /** Writes a text only when it differs: WebKit drops a click whose button changed between the press and the release. */
  function write(element: HTMLElement, text: string): void {
    if (element.textContent !== text) element.textContent = text;
  }

  /** What the panel is for. It is built again only when this changes, for the same reason. */
  let shown = '';

  function render(): void {
    stale = true;
    // A wave may bring the next hour; without motion it is there at once.
    view.setHour(hourOf(shade, state.wave), calm ? undefined : performance.now());
    write(lives.value, String(state.lives));
    write(gold.value, String(state.gold[PLAYER] ?? 0));
    write(wave.value, `${state.wave}/${level.waves.length}`);
    write(speedButton, copy.speed(speed));
    const tower = selected && towerAt(state, selected);
    const key = JSON.stringify(selected ? [selected, tower?.kind, tower?.level] : [state.phase, state.wave]);
    const focused = panel.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.act
      : undefined;
    if (key !== shown) {
      shown = key;
      orders.clear();
      const parts = over() ? endPanel() : tower ? towerPanel(tower) : selected ? buildPanel(selected) : wavePanel();
      panel.replaceChildren(...parts);
    }
    write(said, message || says());
    // Gold comes in during a wave: the buttons it opens change in place.
    for (const [button, order] of orders) button.disabled = !allowed(level, state, order);
    // The keys go on from the same button if it is still there and open, and from the map if not.
    if (focused && document.activeElement !== panel.querySelector(`[data-act="${focused}"]:enabled`)) {
      (panel.querySelector<HTMLElement>(`[data-act="${focused}"]:enabled`) ?? canvas).focus();
    }
  }

  /** The panel's line, and what it says when there is no message. */
  let said = el('span');
  let says = () => '';
  function head(text: () => string, strong = '', close = false): HTMLElement {
    const box = el('div', 'head');
    const p = el('p');
    said = el('span');
    says = text;
    if (strong) p.append(el('b', '', strong), ' ');
    p.append(said);
    box.append(p);
    if (close)
      box.append(
        act(
          button('', () => select(undefined), copy.close),
          'close',
        ),
      );
    return box;
  }
  /** The panel's buttons that give an order: each is open while its order is allowed. */
  const orders = new Map<HTMLButtonElement, Command>();
  const act = (element: HTMLButtonElement, name: string, order?: Command) => {
    element.dataset.act = name;
    if (order) orders.set(element, order);
    return element;
  };

  function wavePanel(): Node[] {
    if (state.phase === 'wave') return [head(() => copy.waveOn(state.wave))];
    const go = button('go wide', () => give({ type: 'wave', player: PLAYER }), copy.start(state.wave + 1));
    return [head(() => copy.pickCell), act(go, 'wave')];
  }

  function buildPanel(hex: Hex): Node[] {
    const row = el('div', 'row');
    for (const kind of level.towers) {
      const order: Command = { type: 'build', player: PLAYER, q: hex.q, r: hex.r, kind };
      const choice = button('choice', () => give(order), el('b', '', copy.towers[kind]), el('small', '', price(kind)));
      choice.title = copy.about[kind];
      choice.addEventListener('pointerenter', () => hint(kind));
      choice.addEventListener('focus', () => hint(kind));
      row.append(act(choice, kind, order));
    }
    return [head(() => `${copy.towers[hinted]}: ${copy.about[hinted]}`, '', true), row];
  }

  const firstTower = level.towers[0] as TowerKind;
  let hinted = firstTower;
  function hint(kind: TowerKind): void {
    hinted = kind;
    write(said, message || says());
    stale = true;
  }
  const price = (kind: TowerKind) => `${TOWERS[kind][0]?.cost ?? 0} ${copy.gold.toLowerCase()}`;

  function towerPanel(tower: Tower): Node[] {
    const row = el('div', 'row');
    const cost = upgradeCost(tower);
    const at = { player: PLAYER, q: tower.q, r: tower.r };
    const unit = copy.gold.toLowerCase();
    const upgrade: Command = { type: 'upgrade', ...at };
    const up =
      cost === undefined
        ? button('choice', () => {}, copy.highest)
        : button('choice go', () => give(upgrade), el('b', '', copy.upgrade), el('small', '', `${cost} ${unit}`));
    const sell = button(
      'choice',
      () => give({ type: 'sell', ...at }),
      el('b', '', copy.sell),
      el('small', '', `+${sellValue(tower)} ${unit}`),
    );
    row.append(act(up, 'upgrade', upgrade), act(sell, 'sell'));
    return [head(() => '', copy.level(copy.towers[tower.kind], tower.level + 1), true), row];
  }

  function endPanel(): Node[] {
    const won = state.phase === 'won';
    const again = button('go wide', restart, copy.again);
    const text = won ? copy.wonLine(state.lives) : copy.lostLine(state.wave);
    return [head(() => text, won ? copy.won : copy.lost), act(again, 'again')];
  }

  function restart(): void {
    if (paused) return;
    state = newGame(level);
    selected = undefined;
    message = '';
    keep();
    render();
  }

  function select(hex: Hex | undefined): void {
    if (paused || over()) return;
    const cell = hex && map.byKey.get(hexKey(hex));
    const same = hex && selected && sameHex(hex, selected);
    message = '';
    // A tap on the road, on a tree or on the chosen cell lets go of the choice.
    selected = cell && !same && cell.ground === 'grass' ? { q: cell.q, r: cell.r } : undefined;
    hinted = firstTower;
    if (cell) {
      const tower = towerAt(state, cell);
      spoken.textContent = tower ? copy.level(copy.towers[tower.kind], tower.level + 1) : copy.cell[cell.ground];
    }
    render();
  }

  // A phone may take the graphics memory back while the game is away; Three.js fills it again, then we draw.
  canvas.addEventListener('webglcontextrestored', () => {
    stale = true;
  });
  canvas.addEventListener('click', (event) => select(view.pick(event.clientX, event.clientY, state.towers)));
  canvas.addEventListener('keydown', (event) => {
    const turn = ARROWS[event.key];
    if (event.key === 'Escape') return select(undefined);
    if (turn === undefined || paused || over()) return;
    event.preventDefault();
    const from = selected ?? (map.gates[0] as Hex);
    // What cannot hold a tower is stepped over; the map's edge stops the walk.
    for (let next = stepTo(from, turn); map.byKey.has(hexKey(next)); next = stepTo(next, turn)) {
      if (map.byKey.get(hexKey(next))?.ground === 'grass') return select(next);
    }
  });

  speedButton.addEventListener('click', () => {
    if (paused) return;
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1;
    keep();
    render();
  });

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
      if (event.type === 'won' || event.type === 'lost') selected = undefined;
      if (event.type === 'wave-cleared' || event.type === 'won' || event.type === 'lost') keep();
    }
    if (kills > 0) sound.play('pop');
  }

  const clock = createClock();
  let last = 0;
  let request = 0;
  function tick(now: number): void {
    request = requestAnimationFrame(tick);
    const { steps, between } = clock.advance(last === 0 ? 0 : now - last, speed);
    last = now;
    const moving = state.phase === 'wave';
    for (let i = 0; i < steps; i++) {
      // Between waves the rules stand still, so a map left open costs nothing and changes nothing.
      if (state.phase !== 'wave') break;
      const events = step(level, state);
      if (!calm) view.show(events, now);
      hear(events);
    }
    if (state.phase === 'wave' && now - kept > KEEP_EVERY_MS) keep();
    if (steps > 0 && moving) render();
    if (!moving && !stale && !view.busy) return;
    stale = false;
    view.draw(state, state.phase === 'wave' ? between : 1, calm ? 0 : now, preview());
  }

  function preview(): Preview | undefined {
    if (!selected) return undefined;
    const tower = towerAt(state, selected);
    return { hex: selected, range: tower ? levelOf(tower).range : firstRange(hinted) };
  }

  const size = () => {
    view.resize(board.clientWidth, board.clientHeight);
    // A canvas is emptied by its new size: drawn at once, or it blinks.
    view.draw(state, 1, 0, preview());
  };
  new ResizeObserver(size).observe(board);
  size();

  const run = () => {
    if (request !== 0 || paused || document.hidden) return;
    last = 0;
    request = requestAnimationFrame(tick);
  };
  const halt = () => {
    cancelAnimationFrame(request);
    request = 0;
  };
  // Registered before any await, so no pause is missed (Game Contract §11).
  session.onPause(() => {
    paused = true;
    halt();
  });
  session.onResume(() => {
    paused = false;
    run();
  });
  session.onSettings((settings) => {
    theme(settings.theme);
    sound.setMuted(settings.muted);
    haptics.setEnabled(!settings.muted);
    if (paused) view.draw(state, 1, 0, preview());
  });
  document.addEventListener('visibilitychange', () => (document.hidden ? halt() : run()));

  render();
  run();
}

/** Columns and rows to move for each arrow key. */
const ARROWS: Readonly<Record<string, readonly [columns: number, rows: number]>> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
};

/** The next cell for an arrow key, keeping the column of a map whose odd rows sit half a cell to the right. */
function stepTo(hex: Hex, [columns, rows]: readonly [number, number]): Hex {
  return fromOffset(hex.q + (hex.r - (hex.r & 1)) / 2 + columns, hex.r + rows);
}
