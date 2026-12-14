// Registers the game's service worker after `init` (packet K5c, O5; Game Contract §11).

/** The worker's file at the top of the game's folder, `/<version>/sw.js`: `tohe-game-sw` writes it there. */
export const WORKER_FILE = 'sw.js';

/** What registration uses of `navigator`, so tests can hand it a fake. */
export interface WorkerNavigator {
  readonly onLine?: boolean;
  readonly serviceWorker?: Pick<ServiceWorkerContainer, 'register'>;
}

/** How a registration ended. */
export type WorkerRegistration = 'registered' | 'skipped' | 'failed';

/** A worker's script URL and its scope, both absolute. */
export interface WorkerLocation {
  readonly script: string;
  readonly scope: string;
}

/**
 * Where the game's worker is and what it controls: the game's folder, `/<version>/`, found from the entry document's
 * URL and the manifest's `entry`, which may sit in a subfolder (`play/index.html`). `file` is relative to the folder.
 */
export function workerLocation(entry: string, documentUrl: string, file: string = WORKER_FILE): WorkerLocation {
  const depth = entry.split('/').length - 1;
  const scope = new URL(`./${'../'.repeat(depth)}`, documentUrl).href;
  return { script: new URL(file, scope).href, scope };
}

/**
 * Registers the worker at `where`, scoped to the game's folder. It does nothing when the browser has no service
 * workers or the page is offline. It never throws and never rejects: a failure is written to the console as a
 * warning, since the game plays on without offline files.
 */
export async function registerWorker(
  where: WorkerLocation,
  nav: WorkerNavigator | undefined = globalThis.navigator,
): Promise<WorkerRegistration> {
  if (!nav?.serviceWorker || nav.onLine === false) return 'skipped';
  try {
    await nav.serviceWorker.register(where.script, { scope: where.scope });
    return 'registered';
  } catch (error) {
    console.warn(
      `tohe: the game's service worker ${where.script} did not register; the game will not play offline`,
      error,
    );
    return 'failed';
  }
}
