// The Play zone (packets K5a, K5b): a React SPA at /play, in React Router's data mode (ADR-0006).
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { captureInstallPrompt } from './install.ts';
import { Auth } from './routes/auth.tsx';
import { captureEntryCode, captureSignInRedirect } from './routes/entry-code.ts';
import { GameList } from './routes/game-list.tsx';
import { Invite } from './routes/invite.tsx';
import { Join } from './routes/join.tsx';
import { Layout } from './routes/layout.tsx';
import { Me } from './routes/me.tsx';
import { NotFound } from './routes/not-found.tsx';
import { PlayRoute } from './routes/play.tsx';
import { registerHubWorker } from './sw/register.ts';
import { startSync } from './sync/runtime.ts';

// An invite in the fragment, and the provider's redirect query on /play/auth, are taken and removed from the address
// before anything else runs, the router included (identity TH-39).
captureSignInRedirect();
captureEntryCode();
addEventListener('hashchange', captureEntryCode);
// The browser's install prompt may come before the shelf renders (look §6).
captureInstallPrompt();

const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <Layout />,
      children: [
        { index: true, element: <GameList /> },
        // `join`, `auth`, `me` and `invite` are not game ids: a game id is lower-case kebab-case, and no game may take these.
        { path: 'join', element: <Join /> },
        { path: 'auth', element: <Auth /> },
        { path: 'me', element: <Me /> },
        { path: 'invite', element: <Invite /> },
        { path: ':gameId', element: <PlayRoute /> },
        { path: '*', element: <NotFound /> },
      ],
    },
  ],
  // With the trailing slash, a link to the shelf is `/play/`, inside the hub worker's scope (look §5), not `/play`.
  { basename: '/play/' },
);

if (__TOHE_E2E__) void import('./test-hook.ts');

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');
createRoot(root).render(<RouterProvider router={router} />);
startSync();
registerHubWorker();
