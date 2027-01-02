// The page of try.ts: a bar to choose a land, an hour and a season, and the real game below it, without the hub. What is
// chosen is in the address, so a page can be passed on and opened again. Opened with nothing chosen it is the whole
// game, from island to island, and what one has won stays in the browser.

import type { JsonValue, Session } from '@toheplay/game-sdk';
import { everyMonster } from '../test/everyone.ts';
import '../client/ui/style.css';
import './trying.css';
import { type Playing, startGame } from '../client/game.ts';
import { type Pieces, standIns } from '../client/scene/pieces.ts';
import { surfaceAt, toWorld } from '../client/scene/place.ts';
import { readPieces } from '../client/scene/reader.ts';
import { button, el } from '../client/ui/dom.ts';
import { LEVELS } from '../content/levels.ts';
import { ENEMIES, type EnemyKind } from '../content/units.ts';
import type { Hex } from '../rules/hex.ts';
import { HOURS, type Hour, SEASONS, type Season } from '../rules/level.ts';
import type { Cells } from '../sketch/draw.ts';
import { levelOn } from '../test/lands.ts';
import { measure } from './touring.ts';

interface Data {
  readonly lands: readonly { readonly name: string; readonly map: Cells }[];
  readonly models: string;
}
const { lands, models }: Data = JSON.parse(document.querySelector('#data')?.textContent ?? '');
const bar = document.querySelector<HTMLElement>('#trying');
const root = document.querySelector<HTMLElement>('#game');
if (!bar || !root) throw new Error('the page is not that of try.ts');

const asked = new URLSearchParams(location.hash.slice(1));
/** The game as players get it: every level that is in it, in their own seasons and hours. */
const WHOLE = 'whole';
const isWhole = asked.size === 0 || asked.get('land') === WHOLE;
const land = lands.find(({ name }) => name === asked.get('land')) ?? lands[0];
if (!land) throw new Error('no lands');
const season = SEASONS.find((one) => one === asked.get('season')) ?? 'green';
const hour = HOURS.find((one) => one === asked.get('hour')) ?? 'day';

const WORDS: Readonly<Record<Season | Hour, string>> = {
  green: 'Mùa xanh',
  'early-autumn': 'Chớm thu',
  harvest: 'Mùa lúa chín',
  autumn: 'Mùa thu',
  'late-autumn': 'Cuối thu',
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
    [[WHOLE, 'Cả game'], ...lands.map(({ name }) => [name, name] as const)],
    isWhole ? WHOLE : land.name,
  ),
  ...(isWhole ? [] : [choice('season', 'Mùa', words(SEASONS), season), choice('hour', 'Giờ', words(HOURS), hour)]),
  button('', () => measure({ lands, models, minutes: 0 }), 'Đo máy này'),
  button('', () => measure({ lands, models, minutes: 20 }), 'Đo 20 phút'),
);

// The game alone, as large as the page.
if (asked.has('bare')) {
  bar.hidden = true;
  document.documentElement.style.setProperty('--bar', '0px');
}

/** What the hub would do, for tests. */
const hub = { pause: () => {}, resume: () => {}, back: () => false, tell: () => {}, left: 0, muted: true };
/** With `#insets=47,0,34,0` there is a notch: above, right, below, left. */
const [top = 0, right = 0, bottom = 0, left = 0] = (asked.get('insets') ?? '').split(',').map(Number);
const insets = { top, right, bottom, left };
/** With `#late` in the address the models come when a test says so. */
const late = asked.has('late') ? Promise.withResolvers<Pieces>() : undefined;
/** What was saved last. Of the whole game it stays in the browser, where that lets a page keep something. */
let kept: JsonValue = null;
const SAVE = 'thu-thanh/try';
if (isWhole)
  try {
    kept = JSON.parse(localStorage.getItem(SAVE) ?? 'null');
  } catch {
    // Then one begins anew.
  }
const session: Session = {
  seed: 1,
  lastSave: kept,
  locale: asked.get('locale') === 'en' ? 'en' : 'vi',
  get muted() {
    return hub.muted;
  },
  theme: 'dark',
  insets,
  setMuted: (muted) => {
    hub.muted = muted;
    hub.tell();
  },
  setLocale: () => {},
  invite: () => {},
  leave: () => {
    hub.left += 1;
  },
  onBack: (hear) => {
    hub.back = hear;
    return () => {};
  },
  save: (data) => {
    kept = data;
    if (isWhole)
      try {
        localStorage.setItem(SAVE, JSON.stringify(data));
      } catch {
        // It goes on without.
      }
    return Promise.resolve();
  },
  onPause: (hear) => {
    hub.pause = hear;
    return () => {};
  },
  onResume: (hear) => {
    hub.resume = hear;
    return () => {};
  },
  onSettings: (hear) => {
    hub.tell = () => hear({ theme: 'dark', muted: hub.muted, insets });
    return () => {};
  },
};
const bytes = Uint8Array.from(atob(models), (letter) => letter.charCodeAt(0)).buffer;
/** What the page gives to a test. */
export interface Trying extends Playing {
  readonly kept: JsonValue;
  readonly muted: boolean;
  /** How often the game was left. */
  readonly left: number;
  /** The player goes back; true if that stayed in the game. */
  back(): boolean;
  pause(): void;
  resume(): void;
  /** The models come. */
  arrive(): void;
  /** Where the middle of a cell is on the page. */
  where(hex: Hex): { readonly x: number; readonly y: number };
}
Promise.all([readPieces(bytes), everyMonster()]).then(([world, monsters]) => {
  const pieces = { ...world, monsters };
  const drawn = levelOn(land.map, { season, hours: [{ from: 0, hour }] });
  // For tests: how much the keep bears, how much gold there is, whether towers have last forms, how many come in each
  // group, and who comes alone in the first wave.
  const foes = asked.get('foes');
  const alone = (Object.keys(ENEMIES) as EnemyKind[]).find((kind) => kind === asked.get('alone'));
  const level = {
    ...drawn,
    lives: Number(asked.get('lives') ?? drawn.lives),
    gold: Number(asked.get('gold') ?? drawn.gold),
    ...(asked.has('forms') && { options: { forms: 3, each: 'once', aims: true, open: [] } as const }),
    waves: drawn.waves.map((wave, i) => ({
      ...wave,
      groups:
        alone && i === 0
          ? [{ enemy: alone, count: 1, gap: 1, after: 0, gate: 0 }]
          : wave.groups.map((group) => ({ ...group, count: foes ? Number(foes) : group.count })),
    })),
  };
  const playing = startGame({
    session,
    root,
    pieces: late ? standIns() : pieces,
    later: late?.promise,
    ...(isWhole ? { levels: LEVELS } : { first: level }),
  });
  if (!playing) return;
  const trying: Trying = {
    get scene() {
      return playing.scene;
    },
    get hudDrawn() {
      return playing.hudDrawn;
    },
    get kept() {
      return kept;
    },
    get muted() {
      return hub.muted;
    },
    get left() {
      return hub.left;
    },
    back: () => hub.back(),
    pause: () => hub.pause(),
    resume: () => hub.resume(),
    arrive: () => late?.resolve(pieces),
    where: ({ q, r }) => {
      const { x, z } = toWorld(q, r);
      const at = playing.scene.onScreen(x, z, surfaceAt(level.map, { q, r }));
      const box = document.querySelector('#board')?.getBoundingClientRect();
      return { x: at.x + (box?.left ?? 0), y: at.y + (box?.top ?? 0) };
    },
  };
  Object.assign(window, { trying });
});
