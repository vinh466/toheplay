// Thủ Thành's entry: connects to the hub, then starts the game. Spec: docs/product/games/hex-defense.md.
import { connect, GameSdkError } from '@toheplay/game-sdk';
import '@toheplay/ui/fonts.css';
import './ui/style.css';
import manifest from '../game.json' with { type: 'json' };
import { startGame } from './game.ts';
import { copyFor } from './ui/copy.ts';

const root = document.querySelector<HTMLElement>('#game');
if (!root) throw new Error('#game is missing from index.html');

connect({ manifest }).then(
  (session) => {
    document.documentElement.lang = session.locale;
    document.title = manifest.title[session.locale];
    startGame(session, root);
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
