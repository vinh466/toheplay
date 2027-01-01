// How a player moves over a land: what the fingers, the wheel, the keys and the buttons do with the view. No picture is
// needed; that it is all wired to a real page is in looking.ts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PLACE_TITLE, title, wordsOfTitle } from '../client/hud/title.ts';
import { isPressed } from '../client/hud/what.ts';
import { type Box, measureOf, roomFor, shapeOf, stand } from '../client/hud/where.ts';
import { boundsOf } from '../client/scene/camera.ts';
import { withIslets } from '../client/scene/land.ts';
import { surfaceAt, toWorld } from '../client/scene/place.ts';
import { createRig, type Rig } from '../client/scene/rig.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FIRST_LEVEL } from '../content/levels.ts';
import { newGame } from '../rules/game.ts';
import { type Hex, hexKey, UNIT } from '../rules/hex.ts';
import type { GameMap } from '../rules/map.ts';
import { spots } from './bot.ts';
import { landOf, sceneOn } from './drawing.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';
import { apart, GLASSES, widthOf } from './standing.ts';

const LANDS = sketches().map(({ name, map }) => ({ name, map: levelOn(map).map }));

afterEach(() => void vi.unstubAllGlobals());

const PHONE = [360, 560] as const;
/** What the HUD takes of it. */
const ROOM = { top: 88, right: 0, bottom: 144, left: 0 };
const VALLEY = landOf('thung-lung');

/** Lets a picture pass every 16 ms until the view rests; gives how long that took. */
function rest(rig: Rig): number {
  for (let gone = 0; gone < 5000; gone += 16) {
    if (!rig.moving) return gone;
    rig.step(16);
  }
  throw new Error('it never rests');
}

/** A view of a land of its own, without a scene: the ground is flat. */
function rigOn(map: GameMap, [width, height]: readonly [number, number] = PHONE, calm = false) {
  const home = toWorld(map.keep.q, map.keep.r);
  const bounds = boundsOf(map);
  const rig = createRig(bounds, { home, calm, heightAt: () => 0 });
  rig.resize(width, height);
  return { rig, bounds, home };
}

describe('the ground under a finger', () => {
  // Hills, steps, bridges; each looked at from three heights.
  it.each(['ngoi-sao', 'doi-bac-thang', 'thung-lung'])('stays under it on %s, at every height', (name) => {
    const map = landOf(name);
    const { scene } = sceneOn(map);
    scene.resize(...PHONE);
    const { view } = scene;
    let tried = 0;
    // Farther only from near by: where all of the land is nearly in sight, its middle draws the view to itself.
    for (const [cell, by] of [
      [34, 1.25],
      [54, 1.25],
      [130, 0.8],
    ] as const) {
      for (const hex of spots(map).filter((_, i) => i % 11 === 0)) {
        const place = toWorld(hex.q, hex.r);
        const height = surfaceAt(map, hex);
        const at = () => scene.onScreen(place.x, place.z, height);
        const start = () => {
          view.set({ ...place, cell });
          return at();
        };
        const slips = (x: number, y: number) => {
          const now = at();
          return Math.hypot(now.x - x, now.y - y);
        };
        const from = start();
        // At the land's edge the view cannot follow; and behind a hill there is nothing to touch.
        const isFree = [-3, 3].every((by) => {
          view.set({ x: place.x + by, z: place.z + by });
          return view.view.x === place.x + by && view.view.z === place.z + by;
        });
        view.set({ ...place, cell });
        const seen = scene.pick(from.x, from.y, []);
        if (!isFree || !seen || hexKey(seen) !== hexKey(hex)) continue;
        tried += 1;

        view.down(1, from.x, from.y, 0);
        view.move(1, from.x + 9, from.y, 16);
        view.move(1, from.x - 30, from.y - 24, 32);
        expect(slips(from.x - 39, from.y - 24), `dragged, ${hexKey(hex)} at ${cell}`).toBeLessThan(1);
        view.up(1, 200);

        const { x, y } = start();
        view.down(1, x - 40, y - 10, 0);
        view.down(2, x + 40, y + 10, 0);
        view.move(1, x - 40 * by, y - 10 * by, 16);
        view.move(2, x + 40 * by, y + 10 * by, 16);
        expect(view.view.cell / cell, `pinched, ${hexKey(hex)} at ${cell}`).toBeCloseTo(by, 2);
        expect(slips(x, y), `pinched, ${hexKey(hex)} at ${cell}`).toBeLessThan(1);
        view.up(1, 32);
        view.up(2, 32);

        const wheel = start();
        view.zoom(by, wheel.x, wheel.y);
        expect(slips(wheel.x, wheel.y), `wheel, ${hexKey(hex)} at ${cell}`).toBeLessThan(1);
      }
    }
    expect(tried).toBeGreaterThan(20);
  });
});

describe('a touch', () => {
  it('is a tap until it goes 8 px, and then no more', () => {
    const { rig } = rigOn(VALLEY);
    rig.open(false);
    const { view } = rig;
    rig.down(1, 100, 100, 0);
    rig.move(1, 105, 105, 16);
    rig.up(1, 32);
    expect([rig.tapped, rig.view]).toEqual([true, view]);
    rig.down(1, 100, 100, 100);
    rig.move(1, 106, 106, 116);
    rig.move(1, 100, 100, 132);
    rig.up(1, 300);
    expect(rig.tapped, 'it went away and came back').toBe(false);
  });

  it('with two fingers is no tap, whichever leaves first', () => {
    const { rig } = rigOn(VALLEY);
    rig.open(false);
    rig.down(1, 100, 100, 0);
    rig.down(2, 200, 200, 10);
    rig.up(2, 20);
    rig.up(1, 30);
    expect(rig.tapped).toBe(false);
  });

  it('that the browser takes away is no tap and throws nothing', () => {
    const { rig } = rigOn(VALLEY);
    rig.open(false);
    rig.down(1, 100, 300, 0);
    for (let i = 1; i <= 5; i++) rig.move(1, 100, 300 - i * 20, i * 16);
    rig.cancel(1);
    expect([rig.tapped, rig.moving]).toEqual([false, false]);
    rig.down(1, 100, 300, 200);
    rig.cancel(1);
    expect(rig.tapped, 'though it went nowhere').toBe(false);
  });

  it('stops what moves, and does no more', () => {
    const { rig } = rigOn(VALLEY);
    rig.open(false);
    rig.showWhole();
    rig.step(100);
    expect(rig.moving).toBe(true);
    const { view } = rig;
    rig.down(1, 100, 100, 0);
    rig.up(1, 10);
    expect([rig.moving, rig.tapped, rig.view]).toEqual([false, false, view]);
  });

  it('that is quick throws the land a little way, and one that rests first does not', () => {
    const { rig } = rigOn(VALLEY);
    const swipe = (wait: number) => {
      rig.set({ x: 20, z: 40, cell: 54 });
      rig.down(1, 180, 400, 0);
      for (let i = 1; i <= 8; i++) rig.move(1, 180, 400 - i * 12, i * 16);
      const { z } = rig.view;
      rig.up(1, 128 + wait);
      const time = rest(rig);
      return { on: rig.view.z - z, time };
    };
    const thrown = swipe(5);
    expect(thrown.on, 'further the same way').toBeGreaterThan(1);
    expect(thrown.time).toBeLessThan(1600);
    expect(swipe(100)).toEqual({ on: 0, time: 0 });
  });

  it('of a second finger, or one that leaves, makes the land jump nowhere', () => {
    const { rig } = rigOn(VALLEY);
    rig.set({ x: 20, z: 40, cell: 54 });
    rig.down(1, 100, 300, 0);
    rig.move(1, 120, 300, 16);
    const near = (view: typeof rig.view) => ({
      x: expect.closeTo(view.x, 5),
      z: expect.closeTo(view.z, 5),
      cell: view.cell,
    });
    let { view } = rig;
    rig.down(2, 250, 100, 20);
    expect(rig.view).toEqual(near(view));
    rig.move(2, 260, 120, 32);
    ({ view } = rig);
    rig.up(1, 40);
    rig.move(2, 260, 120, 48);
    expect(rig.view).toEqual(near(view));
  });

  it('holds the land no more once the view goes elsewhere, and is no tap then', () => {
    for (const go of [
      (rig: Rig) => rig.goHome(),
      (rig: Rig) => rig.zoom(1.3),
      (rig: Rig) => rig.set({ x: 21, z: 42 }),
      (rig: Rig) => rig.open(false),
    ]) {
      const { rig } = rigOn(VALLEY);
      rig.set({ x: 20, z: 40, cell: 54 });
      rig.down(1, 180, 300, 0);
      rig.move(1, 180, 340, 16);
      go(rig);
      const { goal } = rig;
      for (let i = 1; i < 60; i++) {
        rig.move(1, 180, 340 + i * 3, 16 + i * 16);
        rig.step(16);
      }
      rig.up(1, 1000);
      rest(rig);
      expect(rig.view, String(go)).toEqual(goal);
      expect(rig.tapped, String(go)).toBe(false);
    }
  });

  it('finds the land at rest as soon as it looks so', () => {
    const { rig } = rigOn(VALLEY);
    rig.set({ x: 20, z: 40, cell: 54 });
    rig.down(1, 180, 400, 0);
    for (let i = 1; i <= 8; i++) rig.move(1, 180, 400 - i * 12, i * 16);
    rig.up(1, 130);
    let least = Number.POSITIVE_INFINITY;
    while (rig.moving) {
      const { z } = rig.view;
      rig.step(16);
      // Points of the screen in a picture.
      least = Math.min(least, ((rig.view.z - z) * rig.view.cell) / Math.sqrt(3));
    }
    expect(least, 'it never crawls').toBeGreaterThan(0.25);
    rig.down(1, 180, 300, 2000);
    rig.up(1, 2010);
    expect(rig.tapped).toBe(true);
  });

  it('from afar flies to what it touched, near enough to choose', () => {
    const { rig } = rigOn(VALLEY);
    rig.set({ cell: 1 });
    expect(rig.isFar).toBe(true);
    const { cell, z } = rig.view;
    rig.approach(180, 400);
    rest(rig);
    expect(rig.view.cell).toBe(54);
    expect(rig.isFar).toBe(false);
    expect(rig.view.z).toBeCloseTo(z + (120 / cell / Math.sin((52 * Math.PI) / 180)) * Math.sqrt(3), 0);
  });
});

describe('the view', () => {
  it('never loses the land, wherever one drags it', () => {
    const { rig, bounds } = rigOn(VALLEY);
    let dice = 7;
    const roll = (most: number) => {
      dice = (dice * 16807) % 2147483647;
      return (dice / 2147483647) * most;
    };
    for (let i = 0; i < 400; i++) {
      rig.zoom(0.4 + roll(2), roll(360), roll(560));
      rig.down(1, roll(360), roll(560), i * 100);
      rig.move(1, roll(1500) - 500, roll(1500) - 500, i * 100 + 16);
      rig.up(1, i * 100 + 32);
      rig.step(300);
      const { view, seen } = rig;
      // The land's edge is at most half way from the middle of the screen to its side.
      expect(view.x + seen.across / 2).toBeGreaterThan(bounds.left);
      expect(view.x - seen.across / 2).toBeLessThan(bounds.right);
      expect(view.z + seen.down / 2).toBeGreaterThan(bounds.top);
      expect(view.z - seen.down / 2).toBeLessThan(bounds.bottom);
      expect(view.cell).toBeLessThanOrEqual(130);
    }
  });

  it('has all of the land beside the words of the title, and none of that is left when one comes down', () => {
    for (const [glass, taken] of [
      [[1280, 800], 270],
      [[844, 390], 220],
      [PHONE, 0],
    ] as const) {
      const { rig, bounds } = rigOn(VALLEY);
      const land = (bounds.left + bounds.right) / 2;
      const place = () => {
        rig.resize(glass[0], glass[1], { ...ROOM, right: taken });
        rig.showTitle(true);
      };
      place();
      const { seen, isWhole, moving, view } = rig;
      expect([isWhole, moving]).toEqual([true, false]);
      // As much is free at the left as a game takes at the right, and the land is in the middle of the rest.
      const dots = glass[0] / 2 / seen.across;
      expect((land - seen.x) * dots).toBeCloseTo(taken / 2, 0);
      // Another size of the glass puts it there again.
      rig.resize(...PHONE);
      place();
      expect(rig.view).toEqual(view);
      rig.goHome();
      rest(rig);
      const { view: there } = rig;
      rig.goHome();
      expect(rig.moving).toBe(false);
      expect(rig.view.x).toBeCloseTo(there.x);
      rig.showWhole();
      rest(rig);
      expect(rig.view.x).toBeCloseTo(land);
    }
  });

  it('from afar is the whole land in the middle, and nothing beyond', () => {
    const { rig } = rigOn(VALLEY);
    const whole = rig.view;
    expect(rig.isWhole).toBe(true);
    rig.set({ x: 3, z: 9, cell: 100 });
    expect([rig.isWhole, rig.isFar, rig.isNearest]).toEqual([false, false, false]);
    rig.zoom(0.001, 10, 10);
    expect(rig.view).toEqual(whole);
    rig.showWhole();
    expect(rest(rig), 'it is there already').toBeLessThanOrEqual(750);
    rig.zoom(100);
    rest(rig);
    expect([rig.view.cell, rig.isNearest]).toEqual([130, true]);
  });

  it('shows every cell of the whole land', () => {
    for (const [width, height] of [PHONE, [1280, 500], [700, 200]] as const) {
      const { scene } = sceneOn(VALLEY);
      scene.resize(width, height);
      for (const cell of VALLEY.cells) {
        const { x, z } = toWorld(cell.q, cell.r);
        const at = scene.onScreen(x, z, surfaceAt(VALLEY, cell));
        expect(at.x > 0 && at.x < width && at.y > 0 && at.y < height, `${hexKey(cell)} on ${width} × ${height}`).toBe(
          true,
        );
      }
    }
  });

  // The lands that are to come as well.
  it.each(LANDS)(
    'stands between the words of the title upright, and has open sea under them, but on a square window: $name',
    ({ map }) => {
      const copy = copyFor('vi');
      const words = title({ does: 'play', land: 'Ngã ba đêm', wave: 0, waves: 8, note: '' }, copy);
      const islets = withIslets(map).cells.filter((cell) => !map.byKey.has(hexKey(cell)));
      for (const [width, height, isTouch, insets] of GLASSES.filter(([w, h]) => w !== h)) {
        const glass = { width, height, insets, measure: measureOf(width, height, isTouch, 'auto') };
        const placed = stand(words, { glass, widthOf, copy, pages: new Map(), placers: [PLACE_TITLE] });
        const { scene } = sceneOn(map);
        scene.resize(width, height, roomFor(glass), glass.measure);
        scene.view.showTitle(true, wordsOfTitle(glass));
        const { measure } = glass;
        const boxes = placed.map(({ id, box: { x, y, w, h } }) => ({
          id,
          box: { x: x * measure, y: y * measure, w: w * measure, h: h * measure } satisfies Box,
        }));
        const boxOf = (id: string, side: 'top' | 'bottom'): number => {
          const box = boxes.find((one) => one.id === id)?.box;
          return box ? box.y + (side === 'top' ? 0 : box.h) : Number.NaN;
        };
        if (shapeOf(width / measure, height / measure) === 'upright') {
          const ys = map.cells.map((cell) => {
            const { x, z } = toWorld(cell.q, cell.r);
            return scene.onScreen(x, z, surfaceAt(map, cell)).y;
          });
          expect(Math.min(...ys), `under the name on ${width} × ${height}`).toBeGreaterThan(boxOf('title', 'bottom'));
          expect(Math.max(...ys), `over the button on ${width} × ${height}`).toBeLessThan(boxOf('go', 'top'));
        }
        for (const { q, r } of islets) {
          const { x, z } = toWorld(q, r);
          // All of it: its shore, and the tree on it.
          const spots = [-1.2, 1.2].flatMap((by) => [0, 1.6].map((up) => scene.onScreen(x + by, z + by, up)));
          // The title drifts a little.
          const [xs, ys] = [spots.map((at) => at.x), spots.map((at) => at.y)];
          const [left, top] = [Math.min(...xs) - 6, Math.min(...ys) - 6];
          const islet = { x: left, y: top, w: Math.max(...xs) + 6 - left, h: Math.max(...ys) + 6 - top };
          const under = boxes.find(({ box }) => !apart(box, islet));
          expect(under?.id, `an islet at ${q},${r} on ${width} × ${height}`).toBeUndefined();
        }
      }
    },
  );

  it('goes beyond the edge for a chosen cell only, and not after another game began or it went home', () => {
    for (const calm of [false, true])
      for (const leave of ['open', 'goHome'] as const) {
        const { rig } = rigOn(FIRST_LEVEL.map, PHONE, calm);
        const drag = () => {
          rig.down(1, 100, 300, 0);
          for (const y of [320, 400, 500]) rig.move(1, 100, y, y);
          rig.up(1, 900);
          rest(rig);
          return rig.view;
        };
        const before = drag();
        let asked = 0;
        rig.arrange(() => ({ x: 0, y: asked++ === 0 ? 120 : 0 }));
        rest(rig);
        expect(rig.view, 'it made room').not.toEqual(before);
        if (leave === 'open') rig.open(false);
        else rig.goHome();
        rest(rig);
        expect(drag(), `${leave}, ${calm ? 'calm' : 'moving'}`).toEqual(before);
      }
  });

  it('opens on the whole of a small land, which is home too', () => {
    const { rig } = rigOn(FIRST_LEVEL.map);
    const whole = rig.view;
    rig.open(true);
    expect([rig.view, rig.moving, rig.hasHome, rig.isFar]).toEqual([whole, false, false, false]);
  });

  it('opens on the keep of a large one: a new game after a look at the whole', () => {
    const { rig, home } = rigOn(VALLEY);
    const whole = rig.view;
    rig.open(true);
    rig.step(500);
    expect([rig.view, rig.moving, rig.hasHome]).toEqual([whole, true, true]);
    const { goal } = rig;
    expect(rest(rig)).toBeLessThan(1300);
    const { view } = rig;
    expect([goal, rig.goal], 'known on the way').toEqual([view, view]);
    expect(view.cell).toBe(54);
    expect(Math.hypot(view.x - home.x, view.z - home.z)).toBeLessThan(3);
    // A tap before it goes is a tap on the whole land.
    rig.open(true);
    rig.step(100);
    rig.down(1, 180, 100, 0);
    rig.up(1, 10);
    expect([rig.tapped, rig.moving, rig.view]).toEqual([true, false, whole]);

    rig.open(false);
    expect([rig.view, rig.moving]).toEqual([view, false]);
    rig.showWhole();
    rest(rig);
    rig.goHome();
    rest(rig);
    expect(rig.view).toEqual(view);
  });

  it('is at once where it goes when nothing may move', () => {
    const { rig } = rigOn(VALLEY, PHONE, true);
    rig.open(true);
    expect([rig.view.cell, rig.moving]).toEqual([54, false]);
    for (const go of [() => rig.showWhole(), () => rig.goHome(), () => rig.zoom(1.6), () => rig.approach(10, 10)]) {
      const { view } = rig;
      go();
      expect(rig.view).not.toEqual(view);
      expect(rig.moving).toBe(false);
    }
    rig.set({ x: 20, z: 40, cell: 54 });
    rig.down(1, 180, 400, 0);
    for (let i = 1; i <= 8; i++) rig.move(1, 180, 400 - i * 12, i * 16);
    rig.up(1, 130);
    expect(rig.moving, 'no glide').toBe(false);
    rig.drive(0, 1);
    rig.step(16);
    rig.drive(0, 0);
    expect(rig.moving, 'no rolling out').toBe(false);
  });

  it('keeps its place when the screen changes, and stays whole if it was', () => {
    const { rig } = rigOn(VALLEY);
    for (const [width, height] of [
      [800, 600],
      [360, 300],
    ] as const) {
      rig.resize(width, height);
      expect(rig.isWhole, `${width} × ${height}`).toBe(true);
    }
    rig.set({ x: 20, z: 40, cell: 60 });
    const { view } = rig;
    rig.resize(...PHONE);
    expect(rig.view).toEqual(view);
    expect(rig.isWhole).toBe(false);
  });

  it('flies on from where it is when the screen changes on the way', () => {
    const { rig } = rigOn(VALLEY);
    rig.set({ x: 20, z: 20, cell: 100 });
    rig.fly({ x: 20, z: 50, cell: 100 });
    for (let i = 0; i < 16; i++) rig.step(16);
    const { z } = rig.view;
    expect(z).toBeGreaterThan(25);
    rig.resize(360, 500);
    rig.step(16);
    expect(rig.view.z - z, 'no leap').toBeLessThan(1);
    rest(rig);
    expect(rig.view.z).toBeCloseTo(50, 5);
    // The whole land is another view on another screen.
    rig.showWhole();
    rig.step(200);
    rig.resize(360, 300);
    rest(rig);
    expect(rig.isWhole).toBe(true);
    const { cell } = rig.view;
    rig.zoom(0.5, 0, 0);
    expect(rig.view.cell, 'as far as one can go').toBeCloseTo(cell, 9);
  });

  it('goes on while keys are held, rolls out, and stands when all is let go', () => {
    const { rig } = rigOn(VALLEY);
    rig.set({ x: 20, z: 40, cell: 54 });
    rig.drive(0, -1);
    for (let i = 0; i < 10; i++) rig.step(16);
    const { z } = rig.view;
    expect(z).toBeLessThan(38);
    rig.drive(0, 0);
    expect(rig.moving).toBe(true);
    rest(rig);
    expect(rig.view.z).toBeLessThan(z);
    rig.drive(1, 0);
    rig.down(1, 10, 10, 0);
    rig.letGo();
    const { view } = rig;
    rig.step(16);
    rig.move(1, 90, 90, 32);
    expect([rig.view, rig.moving]).toEqual([view, false]);
  });

  it('comes to a high cell by where it is seen, not by where its foot would be', () => {
    const map = landOf('doi-bac-thang');
    const { scene } = sceneOn(map);
    scene.resize(...PHONE);
    const rows = map.cells.map(({ r }) => r);
    const middle = (Math.min(...rows) + Math.max(...rows)) / 2;
    const free = map.cells.filter(({ ground }) => ground === 'grass');
    const [hill] = free.toSorted((a, b) => b.height - a.height || Math.abs(a.r - middle) - Math.abs(b.r - middle));
    if (!hill) throw new Error('no hill');
    const height = surfaceAt(map, hill);
    expect(height).toBeGreaterThan(1);
    const { x, z } = toWorld(hill.q, hill.r);
    scene.view.set({ x, z: z + 12, cell: 54 });
    scene.view.reveal(x, z, height);
    rest(scene.view);
    expect(scene.onScreen(x, z, height).y, 'about a cell and a half below the upper edge').toBeCloseTo(81, -1);
  });

  it('comes to a chosen cell only as far as it must, and never leaves it at the edge', () => {
    const { scene } = sceneOn(VALLEY);
    scene.resize(...PHONE, ROOM);
    const { view } = scene;
    const [width, height] = PHONE;
    const at = (hex: Hex) => {
      const { x, z } = toWorld(hex.q, hex.r);
      return { x, z, height: surfaceAt(VALLEY, hex) };
    };
    for (const cell of [40, 54, 130]) {
      view.set({ ...at(VALLEY.keep), cell });
      for (const hex of spots(VALLEY).filter((_, i) => i % 7 === 0)) {
        const place = at(hex);
        view.reveal(place.x, place.z, place.height);
        rest(view);
        const seen = scene.onScreen(place.x, place.z, place.height);
        const half = cell / 2;
        const isBeside = seen.x > half && seen.x < width - half;
        const inside = isBeside && seen.y > ROOM.top + half && seen.y < height - ROOM.bottom - half;
        expect(inside, `${hexKey(hex)} at ${cell}: ${JSON.stringify(seen)}`).toBe(true);
        const { view: there } = view;
        view.reveal(place.x, place.z, place.height);
        expect(Math.hypot(view.view.x - there.x, view.view.z - there.z), 'it is in sight already').toBeLessThan(1e-9);
        expect(view.moving).toBe(false);
      }
    }
    view.set({ cell: 1 });
    const [far] = spots(VALLEY);
    view.reveal(at(far as Hex).x, at(far as Hex).z, 0);
    rest(view);
    expect(view.view.cell, 'from afar').toBe(54);
  });
});

describe('the room for the HUD', () => {
  it('is free of land where all of it is shown, and the land goes on beneath it elsewhere', () => {
    const { scene } = sceneOn(VALLEY);
    const [width, height] = PHONE;
    scene.resize(width, height, ROOM);
    scene.view.showWhole();
    rest(scene.view);
    for (const hex of spots(VALLEY)) {
      const { x, z } = toWorld(hex.q, hex.r);
      const seen = scene.onScreen(x, z, surfaceAt(VALLEY, hex));
      const isFree = seen.y > ROOM.top && seen.y < height - ROOM.bottom && seen.x > 0 && seen.x < width;
      expect(isFree, `${hexKey(hex)}: ${JSON.stringify(seen)}`).toBe(true);
    }
    scene.view.set({ ...toWorld(VALLEY.keep.q, VALLEY.keep.r), cell: 54 });
    const { x, z, across, down } = scene.view.seen;
    expect(scene.onScreen(x + across, z, 0).x / width).toBeCloseTo(1, 1);
    expect(Math.abs(scene.onScreen(x, z + down, 0).y / height - 1), 'nearer is larger').toBeLessThan(0.08);
  });

  it('leaves the ground under a finger, and all lengths grow with the points of the glass', () => {
    const { scene } = sceneOn(VALLEY);
    scene.resize(...PHONE, ROOM, 1.2);
    const { view } = scene;
    const place = toWorld(VALLEY.keep.q, VALLEY.keep.r);
    const height = surfaceAt(VALLEY, VALLEY.keep);
    view.set({ cell: 1 });
    expect(view.isFar).toBe(true);
    view.reveal(place.x, place.z, height);
    rest(view);
    expect(view.view.cell).toBeCloseTo(54 * 1.2);
    const from = scene.onScreen(place.x, place.z, height);
    view.down(1, from.x, from.y, 0);
    // From here on it is no tap.
    view.move(1, from.x - 10, from.y, 10);
    view.move(1, from.x - 50, from.y - 30, 30);
    const now = scene.onScreen(place.x, place.z, height);
    expect(Math.hypot(now.x - from.x + 40, now.y - from.y + 30)).toBeLessThan(1);
  });
});

describe('the arrow', () => {
  it('is for enemies on the last six cells of their road', () => {
    const state = newGame(FIRST_LEVEL);
    const length = FIRST_LEVEL.map.roads[0]?.length ?? 0;
    const foe = { id: 0, kind: 'walker', road: 0, maxHealth: 9, health: 9, moved: 0, slow: 0 } as const;
    const at = (distance: number) => isPressed({ ...state, foes: [{ ...foe, distance }] }, FIRST_LEVEL);
    expect([isPressed(state, FIRST_LEVEL), at(0), at(length - 6 * UNIT), at(length - 6 * UNIT + 1)]).toEqual([
      false,
      false,
      false,
      true,
    ]);
  });
});
