// The Play zone (packet K5a): a React SPA at /play, in React Router's data mode (ADR-0006).
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { GameList } from './routes/game-list.tsx';
import { Layout } from './routes/layout.tsx';
import { NotFound } from './routes/not-found.tsx';
import { PlayRoute } from './routes/play.tsx';
import { registerHubWorker } from './sw/register.ts';

const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <Layout />,
      children: [
        { index: true, element: <GameList /> },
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
registerHubWorker();
