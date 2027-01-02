// The page of "Chơi thử": the game as a player gets it, without the hub, on the level that the Studio hands over. That
// the maker won is read from what the game saves, so the game itself needs to know nothing of the Studio.
import type { JsonValue, Session } from '@toheplay/game-sdk';
import '../client/ui/style.css';
import { startGame } from '../client/game.ts';
import { loadLetters } from '../client/hud/hud.ts';
import { enemiesOf } from '../client/scene/monsters.ts';
import { loadPieces } from '../client/scene/pieces.ts';
import { readLevel } from '../rules/level.ts';
import type { FromTry, ToTry } from './panels/trying.ts';

const root = document.querySelector<HTMLElement>('#game');
if (!root) throw new Error('#game is missing from try.html');

const tell = (what: FromTry) => parent.postMessage(what, location.origin);

function hasWon(save: JsonValue): boolean {
  const { game } = save as { game?: { phase?: unknown } | null };
  return game?.phase === 'won';
}

/** What the hub would do. */
function sessionOf(): Session {
  let muted = false;
  let hear: Parameters<Session['onSettings']>[0] = () => {};
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    seed: 1,
    lastSave: null,
    locale: 'vi',
    get muted() {
      return muted;
    },
    theme: 'light',
    insets,
    setMuted: (is) => {
      muted = is;
      hear({ theme: 'light', muted, insets });
    },
    setLocale: () => {},
    invite: () => {},
    leave: () => tell({ type: 'leave' }),
    onBack: () => () => {},
    save: (data) => {
      if (hasWon(data)) tell({ type: 'won' });
      return Promise.resolve();
    },
    onPause: () => () => {},
    onResume: () => () => {},
    onSettings: (callback) => {
      hear = callback;
      return () => {};
    },
  };
}

addEventListener('message', async ({ origin, source, data }: MessageEvent<ToTry>) => {
  if (origin !== location.origin || source !== parent || data.type !== 'level') return;
  const { level } = readLevel(data.file);
  // The Studio lets one play only what is whole.
  if (!level) throw new Error('this is no level');
  const pieces = await loadPieces(enemiesOf(level));
  await loadLetters().catch(() => {});
  const playing = startGame({ session: sessionOf(), root, pieces, first: level });
  // For tests: what the page of tools/try.ts gives them too.
  if (playing) Object.assign(window, { playing, level });
});
tell({ type: 'ready' });
