// The land in small: its roads, who is on it, and what part of it is on the screen. A touch on it goes there. In the late
// file: until it comes its corner stays free, and the buttons, the keys and the sign of danger lead everywhere.
import { isBoss } from '../../content/units.ts';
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

export interface SmallMapOf {
  /** What of the ground is in it, in the picture's own units. */
  readonly left: number;
  readonly top: number;
  readonly wide: number;
  readonly high: number;
  place(hex: Hex): Place;
  /** The roads of the wave that comes, on a land with several gates: the same that have arrows on the land. */
  leads(state: State): readonly number[];
  /** Someone wants to see a place; `isFirst`: a touch, and not one that goes on. */
  go(place: Place, isFirst: boolean): void;
}

export interface SmallMap {
  readonly element: HTMLCanvasElement;
  show(state: State, eye: Seeing): void;
}

/** What is in the picture: its middle on the ground, and half of what is seen across, and up and down. */
export interface Seeing {
  readonly seen: Place & { readonly across: number; readonly down: number };
}

const GRASS: Readonly<Record<Season, string>> = {
  green: '#5d9a5a',
  'early-autumn': '#8fae58',
  harvest: '#b9a552',
  autumn: '#b8934e',
  'late-autumn': '#87986a',
  snow: '#dfe3f0',
};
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
/** A finger that goes on farther than this drags the view along. */
const SLOP = 4;

export function createSmallMap(map: GameMap, season: Season, asks: SmallMapOf): SmallMap {
  const { left, top, wide, high } = asks;
  const element = el('canvas', 'small');
  // Everything it shows or does can be had by the buttons, the keys and the arrow.
  element.setAttribute('aria-hidden', 'true');
  element.hidden = true;
  const places = map.cells.map((cell) => ({ ...asks.place(cell), ground: cell.ground }));

  const land = document.createElement('canvas');
  let scale = 0;
  let dots = 0;

  /** The land itself, once for each size. */
  function size(): void {
    const next = element.clientWidth / wide;
    const now = Math.min(2, window.devicePixelRatio);
    if (next === scale && now === dots) return;
    [scale, dots] = [next, now];
    for (const one of [element, land]) {
      one.width = Math.round(wide * scale * dots);
      one.height = Math.round(high * scale * dots);
    }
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
    show(state, { seen }) {
      if (element.hidden) return;
      size();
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
      const leads = asks.leads(state);
      for (const gate of map.gates) {
        // The next wave's has a pale ring, for its arrows may lie far from what one sees of the land.
        if (gate.roads.some((road) => leads.includes(road))) {
          mark(asks.place(gate), 6, INK.edge);
          mark(asks.place(gate), 5, INK.view);
        }
        mark(asks.place(gate), 3, INK.gate);
      }
      mark(asks.place(map.keep), 3.5, INK.keep, false);
      for (const tower of state.towers) mark(asks.place(tower), 1.6, INK.tower, false);
      for (const { kind, road, distance } of state.foes) {
        const way = map.roads[road];
        if (!way) continue;
        const { q, r } = roadPoint(way, distance);
        mark(asks.place({ q: q / UNIT, r: r / UNIT }), isBoss(kind) ? 3.4 : 1.8, INK.foe);
      }
      const [across, down] = [seen.across * scale, seen.down * scale];
      const [x, y] = [(seen.x - left) * scale, (seen.z - top) * scale];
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
