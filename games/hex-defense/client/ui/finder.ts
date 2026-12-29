// Finding one's way on a land larger than the screen: four buttons, a small map that one can touch, and an arrow at the
// edge for what must not happen unseen. It lies over the picture and is told ten times a second what there is.
import type { State } from '../../rules/game.ts';
import { type Hex, UNIT } from '../../rules/hex.ts';
import type { Level } from '../../rules/level.ts';
import { NEARER } from './board.ts';
import type { Copy } from './copy.ts';
import { button, el, icon } from './dom.ts';
import { createSmallMap, type Place } from './smallmap.ts';

/** The view, as far as finding one's way needs it. */
export interface Eye {
  readonly view: { readonly x: number; readonly z: number; readonly cell: number };
  readonly width: number;
  readonly height: number;
  readonly seen: { readonly across: number; readonly down: number };
  readonly isWhole: boolean;
  readonly isNearest: boolean;
  readonly hasHome: boolean;
  goHome(): void;
  showWhole(): void;
  fly(to: { x: number; z: number }): void;
  set(to: { x: number; z: number }): void;
}

export interface FinderAsks {
  view(): Eye;
  awake(): boolean;
  /** Nearer or farther by a factor, about what one looks at. */
  zoom(by: number): void;
  /** Where a cell is on the ground. */
  place(hex: Hex): Place;
  /** Where a cell is on the screen, from the picture's upper left corner. */
  onScreen(hex: Hex): { readonly x: number; readonly y: number };
  focusMap(): void;
  /** Tells a screen reader. */
  say(text: string): void;
}

export interface Finder {
  readonly parts: readonly HTMLElement[];
  show(state: State): void;
}

/** Enemies so near the keep, in cells of their road, are worth an arrow. */
const DANGER = 6 * UNIT;
/** How far the arrow stays from the edges: above, the line about slowed time; below, the buttons. */
const MARGIN = { side: 8, top: 40, bottom: 72 } as const;

const ICONS = {
  nearer: 'M12 5v14M5 12h14',
  farther: 'M5 12h14',
  whole: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  home: 'M5 20V5h3v3h2.5V5h3v3H16V5h3v15h-5v-5h-4v5z',
  arrow: 'M4 12h15M13 6l6 6-6 6',
} as const;

/** Enemies are about to reach the keep. */
export const isPressed = ({ foes }: State, { map }: Pick<Level, 'map'>): boolean =>
  foes.some(({ road, distance }) => distance > (map.roads[road]?.length ?? 0) - DANGER);

/** From the middle of the screen towards a place out of sight, as far as there is room; `turn` in degrees. */
export function edgePoint(
  to: { readonly x: number; readonly y: number },
  room: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number },
): { readonly x: number; readonly y: number; readonly turn: number } {
  const [x, y] = [(room.left + room.right) / 2, (room.top + room.bottom) / 2];
  const [right, down] = [to.x - x, to.y - y];
  const share = Math.min(
    1,
    right === 0 ? 1 : (right > 0 ? room.right - x : x - room.left) / Math.abs(right),
    down === 0 ? 1 : (down > 0 ? room.bottom - y : y - room.top) / Math.abs(down),
  );
  return { x: x + right * share, y: y + down * share, turn: (Math.atan2(down, right) * 180) / Math.PI };
}

export function createFinder(copy: Copy, level: Level, asks: FinderAsks): Finder {
  /** What goes away while it has the keys gives them to the map: on nothing at all they would be dead. */
  const giveKeys = (one: HTMLElement) => {
    if (one === document.activeElement) asks.focusMap();
  };
  const hide = (one: HTMLElement, isHidden: boolean) => {
    if (isHidden) giveKeys(one);
    one.hidden = isHidden;
  };
  /** `aria-disabled` and not `disabled`: the keys stay on it, and a touch on it does not fall through to the land. */
  const close = (one: HTMLElement, isClosed: boolean) => {
    // Reached by keys it stays (style.css), pressed with a mouse it fades.
    if (isClosed && !one.matches(':focus-visible, :last-child')) giveKeys(one);
    one.setAttribute('aria-disabled', String(isClosed));
  };
  const press = (name: 'nearer' | 'farther' | 'whole' | 'home', key: string, act: (view: Eye) => void) => {
    const one = button(
      '',
      () => {
        if (asks.awake() && one.getAttribute('aria-disabled') !== 'true') act(asks.view());
      },
      icon(ICONS[name]),
    );
    one.setAttribute('aria-label', copy.look[name]);
    one.title = `${copy.look[name]} (${key})`;
    return one;
  };
  const farther = press('farther', '−', () => asks.zoom(1 / NEARER));
  const nearer = press('nearer', '+', () => asks.zoom(NEARER));
  const whole = press('whole', '0', (view) => view.showWhole());
  const home = press('home', 'H', (view) => view.goHome());
  const row = el('div', 'looks');
  row.append(home, whole, farther, nearer);

  const small = createSmallMap(level.map, level.look.season, {
    place: asks.place,
    go: (place, isFirst) => {
      if (!asks.awake()) return;
      if (isFirst) asks.view().fly(place);
      else asks.view().set(place);
    },
  });

  const { keep } = level.map;
  const sign = icon(ICONS.arrow);
  const danger = button(
    'danger',
    () => {
      if (!asks.awake()) return;
      asks.view().fly(asks.place(keep));
    },
    sign,
    copy.look.danger,
  );
  danger.hidden = true;
  /** The wave whose danger has been told: once is enough. */
  let told = 0;

  function point(state: State, { width, height }: Eye): void {
    // A new game began.
    if (state.wave < told) told = 0;
    const at = asks.onScreen(keep);
    const isSeen = at.x >= 0 && at.x <= width && at.y >= 0 && at.y <= height;
    hide(danger, isSeen || !isPressed(state, level));
    if (danger.hidden) return;
    if (told !== state.wave) asks.say(copy.look.danger);
    told = state.wave;
    const half = { across: danger.offsetWidth / 2, down: danger.offsetHeight / 2 };
    const { side, top } = MARGIN;
    const spot = edgePoint(at, {
      left: side + half.across,
      right: width - side - half.across,
      top: top + half.down,
      // On a very low map it lies over the buttons, but all of it can be read.
      bottom: Math.max(top + half.down, height - MARGIN.bottom - half.down),
    });
    const x = spot.x - half.across;
    // Never over the small map.
    const lowest = x < small.width + 2 * side ? height - small.height - 2 * side : height;
    const y = Math.min(spot.y + half.down, lowest) - 2 * half.down;
    danger.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
    sign.style.rotate = `${Math.round(spot.turn)}deg`;
  }

  return {
    parts: [small.element, row, danger],
    show(state) {
      const view = asks.view();
      close(nearer, view.isNearest);
      close(farther, view.isWhole);
      close(whole, view.isWhole);
      hide(home, !view.hasHome);
      small.show(state, view);
      point(state, view);
    },
  };
}
