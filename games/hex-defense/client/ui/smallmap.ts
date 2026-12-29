// The land in small: its roads, who is on it, and what part of it is on the screen. A touch on it goes there.
import type { State } from '../../rules/game.ts';
import { type Hex, UNIT } from '../../rules/hex.ts';
import type { Season } from '../../rules/level.ts';
import { type GameMap, type Ground, roadPoint } from '../../rules/map.ts';
import { el } from './dom.ts';

/** On the ground, in the picture's own units. */
export interface Place {
  readonly x: number;
  readonly z: number;
}

export interface SmallMapAsks {
  place(hex: Hex): Place;
  /** Someone wants to see a place; `isFirst`: a touch, and not one that goes on. */
  go(place: Place, isFirst: boolean): void;
}

export interface SmallMap {
  readonly element: HTMLCanvasElement;
  /** 0 while it is not there. */
  readonly width: number;
  readonly height: number;
  show(state: State, eye: Seeing): void;
}

export interface Seeing {
  readonly view: Place;
  readonly width: number;
  readonly height: number;
  readonly seen: { readonly across: number; readonly down: number };
  readonly isWhole: boolean;
}

const GRASS: Readonly<Record<Season, string>> = { green: '#5d9a5a', autumn: '#a8894a', snow: '#dfe3f0' };
const GROUND: Readonly<Record<Exclude<Ground, 'grass'>, string>> = {
  road: '#e8c9b2',
  tree: '#2c6b55',
  rock: '#7d7896',
  river: '#4aa6cf',
};
const INK = {
  foe: '#ff4f3f',
  tower: '#171b34',
  keep: '#4f7bff',
  gate: '#8a4df0',
  edge: '#1a1f3c',
  view: '#ffffff',
} as const;
/** It takes at most so much of the picture's width and height, and never more than so many points. */
const PART = 0.32;
const LARGEST = 150;
/** A finger that goes on farther than this drags the view along. */
const SLOP = 4;

export function createSmallMap(map: GameMap, season: Season, asks: SmallMapAsks): SmallMap {
  const element = el('canvas', 'small');
  // Everything it shows or does can be had by the buttons, the keys and the arrow.
  element.setAttribute('aria-hidden', 'true');
  element.hidden = true;
  const places = map.cells.map((cell) => ({ ...asks.place(cell), ground: cell.ground }));
  const [xs, zs] = [places.map(({ x }) => x), places.map(({ z }) => z)];
  // A cell's corner is 1 from its middle.
  const [left, top] = [Math.min(...xs) - 1.2, Math.min(...zs) - 1.2];
  const [wide, high] = [Math.max(...xs) + 1.2 - left, Math.max(...zs) + 1.2 - top];

  const land = document.createElement('canvas');
  let scale = 0;
  let dots = 0;

  /** The land itself, once for each size. */
  function size(width: number, height: number): void {
    const next = Math.min(LARGEST, width * PART) / wide;
    const fits = Math.min(next, Math.min(LARGEST, height * PART) / high);
    const now = Math.min(2, window.devicePixelRatio);
    if (fits === scale && now === dots) return;
    [scale, dots] = [fits, now];
    for (const one of [element, land]) {
      one.width = Math.round(wide * scale * dots);
      one.height = Math.round(high * scale * dots);
    }
    element.style.width = `${wide * scale}px`;
    element.style.height = `${high * scale}px`;
    const pen = land.getContext('2d');
    if (!pen) return;
    pen.setTransform(scale * dots, 0, 0, scale * dots, -left * scale * dots, -top * scale * dots);
    // First a dark edge around all, then the cells, each a little too large so that no gap shows.
    for (const [grown, ink] of [[1.7, INK.edge] as const, [1.06, undefined] as const]) {
      for (const { x, z, ground } of places) {
        pen.fillStyle = ink ?? (ground === 'grass' ? GRASS[season] : GROUND[ground]);
        pen.beginPath();
        for (let i = 0; i < 6; i++) {
          const turn = (Math.PI / 3) * (i + 0.5);
          pen.lineTo(x + Math.cos(turn) * grown, z + Math.sin(turn) * grown);
        }
        pen.fill();
      }
    }
  }

  let from: { x: number; y: number } | undefined;
  const go = (event: PointerEvent, isFirst: boolean) => {
    const box = element.getBoundingClientRect();
    asks.go({ x: left + (event.clientX - box.left) / scale, z: top + (event.clientY - box.top) / scale }, isFirst);
  };
  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    element.setPointerCapture(event.pointerId);
    from = { x: event.clientX, y: event.clientY };
    go(event, true);
  });
  element.addEventListener('pointermove', (event) => {
    if (!from || Math.hypot(event.clientX - from.x, event.clientY - from.y) < SLOP) return;
    // From here on it goes along with every move.
    from = { x: Number.POSITIVE_INFINITY, y: 0 };
    go(event, false);
  });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    element.addEventListener(type, () => {
      from = undefined;
    });
  }

  return {
    element,
    get width() {
      return element.hidden ? 0 : wide * scale;
    },
    get height() {
      return element.hidden ? 0 : high * scale;
    },
    show(state, { view, width, height, seen, isWhole }) {
      element.hidden = isWhole;
      if (isWhole) return;
      size(width, height);
      const pen = element.getContext('2d');
      if (!pen) return;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, element.width, element.height);
      pen.drawImage(land, 0, 0);
      pen.setTransform(dots, 0, 0, dots, 0, 0);
      const mark = ({ x, z }: Place, radius: number, ink: string, isRound = true) => {
        const [atX, atY] = [(x - left) * scale, (z - top) * scale];
        pen.fillStyle = ink;
        pen.beginPath();
        if (isRound) pen.arc(atX, atY, radius, 0, 2 * Math.PI);
        else pen.rect(atX - radius, atY - radius, 2 * radius, 2 * radius);
        pen.fill();
      };
      for (const gate of map.gates) mark(asks.place(gate), 3, INK.gate);
      mark(asks.place(map.keep), 3.5, INK.keep, false);
      for (const tower of state.towers) mark(asks.place(tower), 1.6, INK.tower, false);
      for (const { road, distance } of state.foes) {
        const way = map.roads[road];
        if (!way) continue;
        const { q, r } = roadPoint(way, distance);
        mark(asks.place({ q: q / UNIT, r: r / UNIT }), 1.8, INK.foe);
      }
      const [across, down] = [seen.across * scale, seen.down * scale];
      const [x, y] = [(view.x - left) * scale, (view.z - top) * scale];
      // Never quite off the small map, or one side of the frame would be missing.
      const [x1, x2] = [Math.max(1, x - across), Math.min(wide * scale - 1, x + across)];
      const [y1, y2] = [Math.max(1, y - down), Math.min(high * scale - 1, y + down)];
      // Dark under light, so it is seen on snow too.
      for (const [ink, thick] of [[INK.edge, 3.5] as const, [INK.view, 1.5] as const]) {
        pen.strokeStyle = ink;
        pen.lineWidth = thick;
        pen.strokeRect(x1, y1, x2 - x1, y2 - y1);
      }
    },
  };
}
