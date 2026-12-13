// Registers the game's service worker after `init` (packet K5c, O5; Game Contract §11).

/** Where a game's worker is, relative to its entry: `tohe-game-sw` writes it there. */
export const DEFAULT_WORKER_URL = './sw.js';

/** What registration uses of `navigator`, so tests can hand it a fake. */
export interface WorkerNavigator {
  readonly onLine?: boolean;
  readonly serviceWorker?: Pick<ServiceWorkerContainer, 'register'>;
}

/** How a registration ended. */
export type WorkerRegistration = 'registered' | 'skipped' | 'failed';

/**
 * Registers `url` as the game's service worker, with its default scope: the worker's own folder, `/<version>/`. It
 * does nothing when the browser has no service workers or the page is offline. It never throws and never rejects: a
 * failure is written to the console as a warning, since the game plays on without offline files.
 */
export async function registerWorker(
  url: string,
  nav: WorkerNavigator | undefined = globalThis.navigator,
): Promise<WorkerRegistration> {
  if (!nav?.serviceWorker || nav.onLine === false) return 'skipped';
  try {
    await nav.serviceWorker.register(url);
    return 'registered';
  } catch (error) {
    console.warn(`tohe: the game's service worker ${url} did not register; the game will not play offline`, error);
    return 'failed';
  }
}
