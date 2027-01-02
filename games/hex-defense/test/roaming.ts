// The page of travelling.ts: the real game with the road of islands to come and any save, without the hub, and with a
// count of what the page holds. A test says what it wants before the page loads (`given`), and asks `roaming`.
import type { JsonValue, Locale, Session } from '@toheplay/game-sdk';
import '../client/ui/style.css';
import { type Roaming as Game, startGame } from '../client/game.ts';
import { ENEMY_LOOKS } from '../client/scene/looks.ts';
import type { Monsters } from '../client/scene/monsters.ts';
import { surfaceAt, toWorld } from '../client/scene/place.ts';
import { readPieces } from '../client/scene/reader.ts';
import { LEVELS } from '../content/levels.ts';
import type { EnemyKind } from '../content/units.ts';
import type { Hex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import type { Cells } from '../sketch/draw.ts';
import { spots } from './bot.ts';
import { countContexts, countListeners, type Held } from './counting.ts';
import { everyMonster } from './everyone.ts';
import { campaignOf } from './lands.ts';

export interface Given {
  /** So many levels, the first one of the game among them; or those of the game as they are. */
  readonly levels: number | 'own';
  readonly save?: JsonValue;
  readonly locale?: Locale;
  readonly insets?: Session['insets'];
  /** Of each level only so many waves, and so many lives: for a walk that wants its end soon. */
  readonly waves?: number;
  readonly lives?: number;
  /** Only the first level is here at the start. The others come, or do not, when the test says so. */
  readonly isLate?: boolean;
  /** Whose model is not here at the start, and does not come the first times it is asked for. */
  readonly lacks?: { readonly kind: EnemyKind; readonly times: number };
}
interface Data {
  readonly drawings: readonly { readonly name: string; readonly map: Cells }[];
  readonly models: string;
}

const { drawings, models }: Data = JSON.parse(document.querySelector('#data')?.textContent ?? '');
const given: Given = (window as unknown as { given?: Given }).given ?? { levels: 2 };
const root = document.querySelector<HTMLElement>('#game');
if (!root) throw new Error('the page is not that of travelling.ts');

const held = countContexts();
const listeners = countListeners();
const levels = (given.levels === 'own' ? LEVELS : campaignOf(given.levels, drawings)).map(
  (level): Level => ({
    ...level,
    lives: given.lives ?? level.lives,
    waves: level.waves.slice(0, given.waves ?? level.waves.length),
  }),
);
const hub = { back: () => false, pause: () => {}, resume: () => {}, left: 0, muted: true, tell: () => {} };
let kept: JsonValue = given.save ?? null;
const insets = given.insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
const session: Session = {
  ...{ seed: 1, lastSave: kept, locale: given.locale ?? 'vi', theme: 'dark', insets },
  get muted() {
    return hub.muted;
  },
  setMuted: (muted) => {
    hub.muted = muted;
    hub.tell();
  },
  setLocale: () => {},
  invite: () => {},
  leave: () => {
    hub.left += 1;
  },
  save: (data) => {
    // As the hub does: what comes back is a copy, and nothing that JSON cannot hold.
    kept = JSON.parse(JSON.stringify(data));
    return Promise.resolve();
  },
  onBack: (hear) => {
    hub.back = hear;
    return () => {};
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

/** Who waits for the levels after the first. */
let waiting: { readonly come: () => void; readonly fail: () => void }[] = [];
const all = () =>
  new Promise<readonly Level[] | undefined>((resolve) => {
    waiting.push({ come: () => resolve(levels), fail: () => resolve(undefined) });
  });
const answer = (how: 'come' | 'fail'): number => {
  const asked = waiting;
  waiting = [];
  for (const one of asked) one[how]();
  return asked.length;
};

/** What the page gives to a test. */
export interface Roaming {
  readonly game: Game;
  readonly levels: readonly {
    readonly id: string;
    readonly hash: string;
    readonly name: string;
    readonly cells: number;
  }[];
  readonly kept: JsonValue;
  /** How often the game was left. */
  readonly left: number;
  back(): boolean;
  pause(): void;
  resume(): void;
  /** On the graphics card, the land's and the HUD's together. */
  held(): Held;
  listeners(): Readonly<Record<string, number>>;
  /** Where the middle of a cell of the open level is on the page. */
  where(hex: Hex): { readonly x: number; readonly y: number };
  /** Cells one may build on, built or not, the ones with most of the road about them first. */
  readonly free: () => readonly Hex[];
  enter(index: number): void;
  /** The levels after the first come, or do not; says how many had asked for them. */
  answer(how: 'come' | 'fail'): number;
  /** How often the model that is lacking was asked for. */
  readonly asked: number;
}

let asked = 0;
/** The network without the model of one kind, for as long as the test says. */
function lose(monsters: Monsters): Monsters {
  const { lacks } = given;
  if (!lacks) return monsters;
  const { fetch } = window;
  window.fetch = (file, ...more) => {
    if (file !== ENEMY_LOOKS[lacks.kind].file) return fetch(file, ...more);
    asked += 1;
    return asked > lacks.times ? fetch(file, ...more) : Promise.reject(new Error('lost on the way'));
  };
  const { [lacks.kind]: _lost, ...others } = monsters;
  return others;
}

const bytes = Uint8Array.from(atob(models), (letter) => letter.charCodeAt(0)).buffer;
Promise.all([readPieces(bytes), everyMonster()]).then(([world, monsters]) => {
  const here = given.isLate ? { levels: levels.slice(0, 1), all } : { levels };
  const game = startGame({ session, root, pieces: { ...world, monsters: lose(monsters) }, ...here });
  if (!game) return;
  const roaming: Roaming = {
    game,
    levels: levels.map(({ id, hash, text, map }) => ({ id, hash, name: text?.name.vi ?? '', cells: map.cells.length })),
    get kept() {
      return kept;
    },
    get left() {
      return hub.left;
    },
    back: () => hub.back(),
    pause: () => hub.pause(),
    resume: () => hub.resume(),
    held() {
      const sum = { ...held[0] } as Record<string, number>;
      for (const one of held.slice(1))
        for (const [name, count] of Object.entries(one)) sum[name] = (sum[name] ?? 0) + count;
      return sum as Held;
    },
    listeners,
    where({ q, r }) {
      const { map } = game.level;
      const { x, z } = toWorld(q, r);
      return game.scene.onScreen(x, z, surfaceAt(map, { q, r }));
    },
    free: () => spots(game.level.map).map(({ q, r }) => ({ q, r })),
    enter(index) {
      const level = levels[index];
      if (level) game.enter(level);
    },
    answer,
    get asked() {
      return asked;
    },
  };
  Object.assign(window, { roaming });
});
