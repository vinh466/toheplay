// Tap Merge's entry: connects to the hub, then starts the game. Spec: docs/product/games/tap-merge.md.
import { connect, GameSdkError } from '@toheplay/game-sdk';
import '@toheplay/ui/fonts.css';
import './look.css';
import '@toheplay/game-ui/hud.css';
import './style.css';
import manifest from '../game.json' with { type: 'json' };
import { copyFor } from './copy.ts';
import { startGame } from './game.ts';
import { createMenu } from './menu.ts';

const root = document.querySelector<HTMLElement>('#game');
if (!root) throw new Error('#game is missing from index.html');

// On the page before anything is waited for: the game's own loading screen.
const menu = createMenu(document.body, manifest.title.en);

connect({ manifest }).then(
  (session) => {
    document.documentElement.lang = session.locale;
    startGame(session, root, menu);
  },
  (error: unknown) => {
    // No session, so no locale: the first language.
    const copy = copyFor('en');
    const code = error instanceof GameSdkError ? error.code : undefined;
    const message = code === 'no-hub' ? copy.noHub : code === 'handshake-timeout' ? copy.timeout : copy.broken;
    const line = document.createElement('p');
    line.className = 'failed';
    line.setAttribute('role', 'alert');
    line.textContent = message;
    menu.close();
    root.replaceChildren(line);
  },
);
