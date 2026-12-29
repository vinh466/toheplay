// The page of try.ts: a bar to choose a land, an hour and a season, and the real game below it, without the hub. What is
// chosen is in the address, so a page can be passed on and opened again.
import type { JsonValue, Session } from '@toheplay/game-sdk';
import '../client/ui/style.css';
import './trying.css';
import { type Playing, startGame } from '../client/game.ts';
import { readPieces } from '../client/scene/pieces.ts';
import { surfaceAt, toWorld } from '../client/scene/place.ts';
import { button, el } from '../client/ui/dom.ts';
import type { Hex } from '../rules/hex.ts';
import { HOURS, type Hour, SEASONS, type Season } from '../rules/level.ts';
import { levelOn } from '../test/lands.ts';
import type { DrawnMap } from '../test/sketches.ts';
import { measure } from './touring.ts';

interface Data {
  readonly lands: readonly { readonly name: string; readonly map: DrawnMap }[];
  readonly models: string;
}
const { lands, models }: Data = JSON.parse(document.querySelector('#data')?.textContent ?? '');
const bar = document.querySelector<HTMLElement>('#trying');
const root = document.querySelector<HTMLElement>('#game');
if (!bar || !root) throw new Error('the page is not that of try.ts');

const asked = new URLSearchParams(location.hash.slice(1));
const land = lands.find(({ name }) => name === asked.get('land')) ?? lands[0];
if (!land) throw new Error('no lands');
const season = SEASONS.find((one) => one === asked.get('season')) ?? 'green';
const hour = HOURS.find((one) => one === asked.get('hour')) ?? 'day';

const WORDS: Readonly<Record<Season | Hour, string>> = {
  green: 'Mùa xanh',
  autumn: 'Mùa thu',
  snow: 'Mùa tuyết',
  day: 'Ngày',
  dusk: 'Chiều',
  night: 'Đêm',
};

function choice(
  name: string,
  label: string,
  options: readonly (readonly [value: string, text: string])[],
  now: string,
) {
  const select = el('select');
  select.setAttribute('aria-label', label);
  select.append(
    ...options.map(([value, text]) => {
      const option = el('option', '', text);
      option.value = value;
      option.selected = value === now;
      return option;
    }),
  );
  select.addEventListener('change', () => {
    asked.set(name, select.value);
    location.hash = asked.toString();
    location.reload();
  });
  return select;
}

const words = (list: readonly (Season | Hour)[]) => list.map((one) => [one, WORDS[one]] as const);
bar.append(
  choice(
    'land',
    'Map',
    lands.map(({ name }) => [name, name]),
    land.name,
  ),
  choice('season', 'Mùa', words(SEASONS), season),
  choice('hour', 'Giờ', words(HOURS), hour),
  button('', () => measure({ lands, models, minutes: 0 }), 'Đo máy này'),
  button('', () => measure({ lands, models, minutes: 20 }), 'Đo 20 phút'),
);

/** What was saved last, for tests. */
let kept: JsonValue = null;
const session: Session = {
  seed: 1,
  lastSave: null,
  locale: asked.get('locale') === 'en' ? 'en' : 'vi',
  muted: true,
  theme: 'dark',
  save: (data) => {
    kept = data;
    return Promise.resolve();
  },
  onPause: () => () => {},
  onResume: () => () => {},
  onSettings: () => () => {},
};
const bytes = Uint8Array.from(atob(models), (letter) => letter.charCodeAt(0)).buffer;
/** What the page gives to a test. */
export interface Trying extends Playing {
  readonly kept: JsonValue;
  /** Where the middle of a cell is on the page. */
  where(hex: Hex): { readonly x: number; readonly y: number };
}
readPieces(bytes).then((pieces) => {
  const level = levelOn(land.map, { season, hours: [{ from: 0, hour }] });
  const playing = startGame({
    session,
    root,
    pieces,
    first: level,
  });
  if (!playing) return;
  const trying: Trying = {
    get scene() {
      return playing.scene;
    },
    get kept() {
      return kept;
    },
    where: ({ q, r }) => {
      const { x, z } = toWorld(q, r);
      const at = playing.scene.onScreen(x, z, surfaceAt(level.map, { q, r }));
      const box = document.querySelector('#board')?.getBoundingClientRect();
      return { x: at.x + (box?.left ?? 0), y: at.y + (box?.top ?? 0) };
    },
  };
  Object.assign(window, { trying });
});
