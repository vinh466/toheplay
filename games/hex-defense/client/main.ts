// Thủ Thành's entry: connects to the hub, then starts the game. Spec: docs/product/games/hex-defense.md.
import { connect, GameSdkError } from '@toheplay/game-sdk';
import './ui/style.css';
import { FIRST_LEVEL } from '../content/first.ts';
import manifest from '../game.json' with { type: 'json' };
import type { Level } from '../rules/level.ts';
import { startGame } from './game.ts';
import { loadLetters } from './hud/hud.ts';
import { askLevels } from './later.ts';
import { enemiesOf } from './scene/monsters.ts';
import { loadPieces, type Pieces, standIns } from './scene/pieces.ts';
import { copyFor } from './ui/copy.ts';

const root = document.querySelector<HTMLElement>('#game');
if (!root) throw new Error('#game is missing from index.html');

/** How long the game waits for its models before it starts with plain shapes. */
const PATIENCE_MS = 1500;
/** The hub gives a page ten seconds to answer. Where the script itself came late, there is no time left to wait. */
const LATEST_MS = 6000;

const models = loadPieces(enemiesOf(FIRST_LEVEL));
let levels: readonly Level[] | undefined;
askLevels().then(
  (all) => {
    levels = all;
  },
  // The game asks again.
  () => {},
);
// They come meanwhile. The HUD looks again when they are there.
void loadLetters().catch(() => {});
// Never `await` out here: what reads the models imports from this same file (vite.config.ts), so it would wait for the
// end of this file, and this file for it.
void Promise.race([
  models,
  new Promise<undefined>((resolve) =>
    setTimeout(resolve, Math.min(PATIENCE_MS, LATEST_MS - performance.now()), undefined),
  ),
]).then(start);

/** Only now, for from here on a pause must be heard at once (Game Contract §11). */
function start(first: Pieces | undefined): void {
  if (!root) return;
  connect({ manifest }).then(
    (session) => {
      document.documentElement.lang = session.locale;
      document.title = manifest.title[session.locale];
      startGame({
        ...{ session, root, pieces: first ?? standIns(), later: first ? undefined : models },
        ...{ levels: levels ?? [FIRST_LEVEL], all: levels ? undefined : askLevels },
      });
    },
    (error: unknown) => {
      // No session, so no locale: the players' language.
      const copy = copyFor('vi');
      const code = error instanceof GameSdkError ? error.code : undefined;
      const message = code === 'no-hub' ? copy.noHub : code === 'handshake-timeout' ? copy.timeout : copy.broken;
      const line = document.createElement('p');
      line.className = 'failed';
      line.setAttribute('role', 'alert');
      line.textContent = message;
      root.replaceChildren(line);
    },
  );
}
