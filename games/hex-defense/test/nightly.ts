// How bright the road is by night where it is lit and where it is dark, read off the glass: for engines.ts. That the
// right cells are lit is in lightmap.test.ts; here it must be seen, in every season.

import { surfaceAt, toWorld } from '../client/scene/place.ts';
import { readPieces } from '../client/scene/reader.ts';
import { createRenderer, createScene } from '../client/scene/scene.ts';
import { LEVELS } from '../content/levels.ts';
import { newGame } from '../rules/game.ts';
import { type Hex, hexKey, sameHex } from '../rules/hex.ts';
import { SEASONS, type Season } from '../rules/level.ts';
import { isNight, litBy } from '../rules/light.ts';
import { spots } from './bot.ts';

/** Relative luminance, 0 to 1, of the cells of the roads: each whole, with what grows beside the road. */
export interface Seen {
  readonly season: Season;
  readonly lit: readonly number[];
  readonly dark: readonly number[];
}

const SIZE = { width: 480, height: 640 } as const;

const linear = (value = 0): number =>
  value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4;

/** One lamp of each level on the first level that has a night. */
export async function lookAtNight(models: string): Promise<Seen[]> {
  const level = LEVELS.find(({ look, waves }) => isNight(look, waves.length));
  if (!level) throw new Error('no level has a night');
  const { map } = level;
  const pieces = await readPieces(Uint8Array.from(atob(models), (letter) => letter.charCodeAt(0)).buffer);
  const state = newGame(level);
  // The best cells are beside each other; these are apart.
  state.towers = [0, 1, 2].map((raised) => {
    const { q, r } = spots(map)[raised * 9] ?? { q: 0, r: 0 };
    return { q, r, kind: 'lamp', level: raised, player: 0, spent: 0, cooldown: 0 };
  });
  const isLit = litBy(map, state.towers);
  const seen: Seen[] = [];
  for (const season of SEASONS) {
    const renderer = createRenderer();
    const scene = createScene(renderer, { map, season, pieces, calm: true, onSky: () => {} });
    // Without shadows: they fall on lit cells and on dark ones.
    scene.setQuality('simple');
    scene.setHour('night');
    await scene.loadLight();
    scene.resize(SIZE.width, SIZE.height);
    scene.draw(state, 0, 0, undefined);
    const glass = new OffscreenCanvas(renderer.domElement.width, renderer.domElement.height);
    const pen = glass.getContext('2d', { willReadFrequently: true });
    if (!pen) throw new Error('no canvas');
    pen.drawImage(renderer.domElement, 0, 0);
    const [lit, dark]: [number[], number[]] = [[], []];
    const dots = glass.width / SIZE.width;
    const lightAt = (x: number, z: number, height: number): number => {
      const at = scene.onScreen(x, z, height);
      const [red, green, blue] = pen.getImageData(Math.round(at.x * dots), Math.round(at.y * dots), 1, 1).data;
      return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
    };
    const cells = new Map(map.roads.flatMap((road) => road.cells.map((cell) => [hexKey(cell), cell])));
    for (const [key, cell] of cells) {
      // A gate stands there, or the keep.
      if (map.roads.some((road) => sameHex(road.cells[0] as Hex, cell) || sameHex(road.cells.at(-1) as Hex, cell)))
        continue;
      const { x, z } = toWorld(cell.q, cell.r);
      // Its middle and a ring around it: the road and the ground beside it, whichever way it turns.
      const around = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6);
      const spots = [[0, 0], ...around.map((turn) => [0.5 * Math.cos(turn), 0.5 * Math.sin(turn)])];
      const height = surfaceAt(map, cell);
      const all = spots.map(([right = 0, down = 0]) => lightAt(x + right, z + down, height));
      (isLit.has(key) ? lit : dark).push(all.reduce((sum, one) => sum + one, 0) / all.length);
    }
    scene.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    seen.push({ season, lit, dark });
  }
  return seen;
}
