// Measures how many pictures a second a machine draws, on a fixed tour over three lands full of towers and enemies: the
// whole land, a flight to the keep, along a road at the width of a finger, and as near as one can go. The HUD is on, as in
// the game, and the last land comes once more without it: what lies between the two is what the HUD costs.

import { createHud, type Hud } from '../client/hud/hud.ts';
import { playing } from '../client/hud/what.ts';
import { measureOf } from '../client/hud/where.ts';
import { toWorld } from '../client/scene/place.ts';
import { readPieces } from '../client/scene/reader.ts';
import { createRenderer, createScene } from '../client/scene/scene.ts';
import { copyFor } from '../client/ui/copy.ts';
import { button, el } from '../client/ui/dom.ts';
import { UNIT } from '../rules/hex.ts';
import { roadPoint } from '../rules/map.ts';
import { everyMonster } from '../test/everyone.ts';
import { levelOn } from '../test/lands.ts';
import { full } from '../test/picturing.ts';
import type { DrawnMap } from '../test/sketches.ts';

export interface Tour {
  readonly lands: readonly { readonly name: string; readonly map: DrawnMap }[];
  readonly models: string;
  /** Goes on for so long on the largest land, to see what warmth does; 0 for one round of all three. */
  readonly minutes: number;
}

/** The first level, the land with the most to draw, and the largest. */
const LANDS = ['first', 'quan-dao', 'thung-lung'];
const LEG_MS = 4000;
/** The first pictures of a leg make what it needs, and are written apart. */
const WARM_MS = 500;
const LEGS = ['cả map', 'bay về thành', 'dọc đường, ô 54', 'dọc đường, ô 130'] as const;

const sorted = (list: readonly number[]) => list.toSorted((a, b) => a - b);
const at = (list: readonly number[], share: number) => sorted(list)[Math.floor(list.length * share)] ?? 0;

const COPY = copyFor('vi');
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
/** In a wave gold changes when an enemy falls. Twice a second is a busy one. */
const GOLD_MS = 500;
/** All that is on the screen in a wave, with an enemy by the keep. */
const seen = (gold: number) =>
  playing(
    {
      ...({
        lives: 20,
        gold,
        wave: 7,
        waves: 30,
        phase: 'wave',
        speed: 1,
        isStill: false,
        note: COPY.waveOn(7),
      } as const),
      hourOf: () => 'day',
      coming: [],
      view: { isWhole: false, isNearest: false, hasHome: true, isSettled: true },
      mapRatio: 1,
      danger: { x: 60, y: 300 },
    },
    COPY,
  );

/** Draws one land leg by leg, and tells for each how long its pictures took. */
async function tour(
  box: HTMLElement,
  { map }: Tour['lands'][number],
  models: string,
  hud: Hud | undefined,
  say: (leg: string) => void,
) {
  const level = levelOn(map);
  const renderer = createRenderer();
  box.replaceChildren(renderer.domElement, ...(hud ? [hud.element] : []));
  const bytes = Uint8Array.from(atob(models), (letter) => letter.charCodeAt(0)).buffer;
  const pieces = { ...(await readPieces(bytes)), monsters: await everyMonster() };
  const began = performance.now();
  const scene = createScene(renderer, { map: level.map, season: 'green', pieces, onSky: () => {} });
  scene.setHour('day');
  scene.resize(renderer.domElement.clientWidth, renderer.domElement.clientHeight);
  const opened = performance.now() - began;
  const { clientWidth: width, clientHeight: height } = renderer.domElement;
  const isTouch = matchMedia('(pointer: coarse)').matches;
  hud?.resize({ width, height, insets: NO_INSETS, measure: measureOf(width, height, isTouch, 'auto') });
  const { view } = scene;
  view.open(false);
  const state = full(level, 40, 150);
  const road = level.map.roads[0];
  const ways = level.map.roads.map(({ length }) => length);
  const rows: string[] = [`mở map ${opened.toFixed(0)} ms`];
  let last = await new Promise(requestAnimationFrame);
  for (const [i, leg] of LEGS.entries()) {
    say(leg);
    if (i === 0) view.showWhole();
    if (i === 1) view.goHome();
    const from = last;
    const times: number[] = [];
    const scripts: number[] = [];
    while (last - from < LEG_MS) {
      const now = await new Promise(requestAnimationFrame);
      const gone = now - last;
      last = now;
      for (const foe of state.foes) foe.distance = (foe.distance + Math.round(gone)) % (ways[foe.road] ?? 1);
      if (i >= 2 && road) {
        const { q, r } = roadPoint(road, (road.length * (now - from)) / LEG_MS);
        view.set({ ...toWorld(q / UNIT, r / UNIT), cell: i === 2 ? 54 : 130 });
      } else view.step(gone);
      const start = performance.now();
      scene.draw(state, 0.5, now, undefined);
      hud?.show(seen(Math.floor(now / GOLD_MS) % 1000));
      hud?.draw(now);
      scripts.push(performance.now() - start);
      if (now - from > WARM_MS) times.push(gone);
    }
    // Counted, and not from the middle one: where pictures come in bunches, that one tells of a speed nobody sees.
    const each = times.reduce((sum, time) => sum + time, 0) / times.length;
    rows.push(
      `${leg}: ${(1000 / each).toFixed(0)} hình/giây, chậm nhất 5%: ${at(times, 0.95).toFixed(0)} ms, máy tính ${at(scripts, 0.5).toFixed(1)} ms`,
    );
  }
  scene.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return rows;
}

export async function measure({ lands, models, minutes }: Tour): Promise<string> {
  const page = el('div', 'tour');
  const picture = el('div');
  const line = el('p');
  const text = el('textarea');
  text.readOnly = true;
  text.hidden = true;
  text.setAttribute('aria-label', 'Kết quả đo');
  page.append(picture, line, text);
  document.body.append(page);
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const card = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'không rõ';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  const rows = [`màn hình ${innerWidth} × ${innerHeight}, ${devicePixelRatio} chấm; ${card}`, navigator.userAgent];
  const long = minutes > 0;
  const chosen = LANDS.slice(long ? -1 : 0).flatMap((name) => lands.find((land) => land.name === name) ?? []);
  // A page nobody sees draws nothing, and its gaps would pass for slowness.
  let hidden = 0;
  const count = () => {
    if (document.hidden) hidden += 1;
  };
  document.addEventListener('visibilitychange', count);
  const hud = createHud({ copy: COPY, calm: false, parts: {}, press: () => {}, point: () => {}, lost: () => {} });
  hud.wear('milk');
  const tours = chosen.map((land) => ({ land, hud: hud as Hud | undefined }));
  const last = chosen.at(-1);
  if (last && !long) tours.push({ land: last, hud: undefined });
  const start = performance.now();
  do {
    for (const { land, hud } of tours) {
      const minute = Math.round((performance.now() - start) / 60_000);
      const name = hud ? land.name : `${land.name}, không HUD`;
      const title = long ? `${name}, phút ${minute}` : name;
      const found = await tour(picture, land, models, hud, (leg) => {
        line.textContent = `Đang đo ${title}: ${leg}. Xin đừng chạm và để màn hình sáng.`;
      });
      rows.push('', title, ...found);
    }
  } while (performance.now() - start < minutes * 60_000);
  // The last picture's card was given back, and a browser shows a white box for it.
  picture.replaceChildren();
  hud.dispose();
  document.removeEventListener('visibilitychange', count);
  rows.push('', `trang bị che ${hidden} lần`);
  text.value = rows.join('\n');
  text.hidden = false;
  line.textContent = 'Đo xong.';
  const copy = button(
    'go',
    () => {
      text.select();
      // The newer way asks for a page of https, and this one is a file.
      document.execCommand('copy');
      line.textContent = 'Đã chép. Dán vào tin nhắn là được.';
    },
    'Chép kết quả',
  );
  page.append(
    copy,
    button('', () => page.remove(), 'Đóng'),
  );
  return text.value;
}
