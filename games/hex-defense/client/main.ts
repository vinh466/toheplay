// Thủ Thành's entry: connects to the hub, then starts the game. Spec: docs/product/games/hex-defense.md.
import { connect, GameSdkError } from '@toheplay/game-sdk';
import '@toheplay/ui/fonts.css';
import './ui/style.css';
import manifest from '../game.json' with { type: 'json' };
import { startGame } from './game.ts';
import { loadPieces, standIns } from './scene/pieces.ts';
import { copyFor } from './ui/copy.ts';

const root = document.querySelector<HTMLElement>('#game');
if (!root) throw new Error('#game is missing from index.html');

/** On a slow line the game does not wait longer than this for its models: it starts with plain shapes. */
const PATIENCE_MS = 1500;

const models = loadPieces();
const first = await Promise.race([
  models,
  new Promise<undefined>((resolve) => setTimeout(resolve, PATIENCE_MS, undefined)),
]);

// Only now, for from here on a pause must be heard at once (Game Contract §11).
connect({ manifest }).then(
  (session) => {
    document.documentElement.lang = session.locale;
    document.title = manifest.title[session.locale];
    startGame(session, root, first ?? standIns(), first ? undefined : models);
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
