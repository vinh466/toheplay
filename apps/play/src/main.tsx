// The Play zone (packets K5a, K5b): a React SPA at /play, in React Router's data mode (ADR-0006).
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { captureEntryCode } from './routes/entry-code.ts';
import { GameList } from './routes/game-list.tsx';
import { Join } from './routes/join.tsx';
import { Layout } from './routes/layout.tsx';
import { Me } from './routes/me.tsx';
import { NotFound } from './routes/not-found.tsx';
import { PlayRoute } from './routes/play.tsx';
import { registerHubWorker } from './sw/register.ts';
import { startSync } from './sync/runtime.ts';

// A code in the fragment is taken and removed before anything else runs (identity TH-39).
captureEntryCode();
addEventListener('hashchange', captureEntryCode);

const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <Layout />,
      children: [
        { index: true, element: <GameList /> },
        // `join` and `me` are not game ids: a game id is lower-case kebab-case, and no game may take these two.
        { path: 'join', element: <Join /> },
        { path: 'me', element: <Me /> },
        { path: ':gameId', element: <PlayRoute /> },
        { path: '*', element: <NotFound /> },
      ],
    },
  ],
  { basename: '/play' },
);

if (__TOHE_E2E__) void import('./test-hook.ts');

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');
createRoot(root).render(<RouterProvider router={router} />);
startSync();
registerHubWorker();
