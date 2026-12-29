// The panel below the map: what one can do now, for the chosen cell or for the whole map. It is shown a state and says
// what was asked for; it changes nothing by itself.
import { TOWERS, type TowerKind } from '../../content/units.ts';
import { allowed, type Command, type State, sellValue, type Tower, towerAt, upgradeCost } from '../../rules/game.ts';
import type { Hex } from '../../rules/hex.ts';
import type { Level } from '../../rules/level.ts';
import type { Copy } from './copy.ts';
import { button, el, write } from './dom.ts';

export interface Panel {
  readonly element: HTMLElement;
  /** `message` takes the place of the panel's own line. */
  show(state: State, chosen: Hex | undefined, message: string): void;
  /** The tower whose button was last looked at, for its reach on the map. */
  readonly hinted: TowerKind;
}

export interface PanelAsks {
  order(command: Command): void;
  /** Let go of the chosen cell. */
  close(): void;
  again(): void;
  /** `hinted` is another. */
  hint(): void;
  /** The keys go on from the map, when the button they were on is gone. */
  focusMap(): void;
}

export function createPanel(copy: Copy, level: Level, player: number, asks: PanelAsks): Panel {
  const element = el('div', 'panel');
  const firstTower = level.towers[0] as TowerKind;
  const unit = copy.gold.toLowerCase();
  let hinted = firstTower;
  /** What the panel is for. It is built again only when this changes: WebKit drops a click whose button is new. */
  let shown = '';
  let message = '';
  /** The panel's line, and what it says when there is no message. */
  let said = el('span');
  let says = () => '';
  /** The buttons that give an order: each is open while its order is allowed. */
  const orders = new Map<HTMLButtonElement, Command>();

  function act(choice: HTMLButtonElement, name: string, order?: Command): HTMLButtonElement {
    choice.dataset.act = name;
    if (order) orders.set(choice, order);
    return choice;
  }

  function head(text: () => string, strong = '', close = false): HTMLElement {
    const box = el('div', 'head');
    const line = el('p');
    said = el('span');
    says = text;
    if (strong) line.append(el('b', '', strong), ' ');
    line.append(said);
    box.append(line);
    if (close) box.append(act(button('', asks.close, copy.close), 'close'));
    return box;
  }

  function waveParts(state: State): Node[] {
    if (state.phase === 'wave') return [head(() => copy.waveOn(state.wave))];
    const go = button('go wide', () => asks.order({ type: 'wave', player }), copy.start(state.wave + 1));
    return [head(() => copy.pickCell), act(go, 'wave')];
  }

  function buildParts({ q, r }: Hex): Node[] {
    const row = el('div', 'row');
    for (const kind of level.towers) {
      const order: Command = { type: 'build', player, q, r, kind };
      const price = `${TOWERS[kind][0]?.cost ?? 0} ${unit}`;
      const name = el('b', '', copy.towers[kind]);
      const choice = button('choice', () => asks.order(order), name, el('small', '', price));
      choice.title = copy.about[kind];
      const hint = () => {
        hinted = kind;
        write(said, message || says());
        asks.hint();
      };
      choice.addEventListener('pointerenter', hint);
      choice.addEventListener('focus', hint);
      row.append(act(choice, kind, order));
    }
    return [head(() => `${copy.towers[hinted]}: ${copy.about[hinted]}`, '', true), row];
  }

  function towerParts(tower: Tower): Node[] {
    const row = el('div', 'row');
    const cost = upgradeCost(tower);
    const at = { player, q: tower.q, r: tower.r };
    const upgrade: Command = { type: 'upgrade', ...at };
    const sell: Command = { type: 'sell', ...at };
    const up =
      cost === undefined
        ? button('choice', () => {}, copy.highest)
        : button('choice go', () => asks.order(upgrade), el('b', '', copy.upgrade), el('small', '', `${cost} ${unit}`));
    const back = el('small', '', `+${sellValue(tower)} ${unit}`);
    const away = button('choice', () => asks.order(sell), el('b', '', copy.sell), back);
    row.append(act(up, 'upgrade', upgrade), act(away, 'sell'));
    return [head(() => '', copy.level(copy.towers[tower.kind], tower.level + 1), true), row];
  }

  function endParts(state: State): Node[] {
    const won = state.phase === 'won';
    const text = won ? copy.wonLine(state.lives) : copy.lostLine(state.wave);
    return [head(() => text, won ? copy.won : copy.lost), act(button('go wide', asks.again, copy.again), 'again')];
  }

  function partsFor(state: State, chosen: Hex | undefined, tower: Tower | undefined): Node[] {
    if (state.phase === 'won' || state.phase === 'lost') return endParts(state);
    if (tower) return towerParts(tower);
    return chosen ? buildParts(chosen) : waveParts(state);
  }

  return {
    element,
    show(state, chosen, next) {
      message = next;
      const tower = chosen && towerAt(state, chosen);
      const key = JSON.stringify(chosen ? [chosen, tower?.kind, tower?.level] : [state.phase, state.wave]);
      const active = document.activeElement;
      const focused = active instanceof HTMLElement && element.contains(active) ? active.dataset.act : undefined;
      if (key !== shown) {
        shown = key;
        hinted = firstTower;
        orders.clear();
        element.replaceChildren(...partsFor(state, chosen, tower));
      }
      write(said, message || says());
      // Gold comes in during a wave: the buttons it opens change in place.
      for (const [choice, order] of orders) choice.disabled = !allowed(level, state, order);
      // The keys go on from the same button if it is still there and open, and from the map if not.
      if (!focused) return;
      const same = element.querySelector<HTMLElement>(`[data-act="${focused}"]:enabled`);
      if (!same) asks.focusMap();
      else if (document.activeElement !== same) same.focus();
    },
    get hinted() {
      return hinted;
    },
  };
}
