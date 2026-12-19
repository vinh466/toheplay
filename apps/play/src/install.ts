// Which install card the shelf shows (look §6, REQ-PLAY-007): a pure choice from what the browser tells, and the
// page's `beforeinstallprompt`, taken as early as the page runs so a prompt that comes before the shelf is not lost.

/** The `localStorage` key set when the player closes the card on this device. */
export const INSTALL_CLOSED_KEY = 'toheplay.install.closed';

export type InstallCard = 'none' | 'install' | 'iphone' | 'in-app';

export interface BrowserFacts {
  /** `matchMedia('(display-mode: standalone)').matches`, or `navigator.standalone === true`. */
  readonly standalone: boolean;
  /** The player closed the card on this device. */
  readonly closed: boolean;
  readonly userAgent: string;
  /** `navigator.maxTouchPoints`: an iPad asks for the desktop site and sends a Mac user agent. */
  readonly maxTouchPoints: number;
  /** A `beforeinstallprompt` event arrived. */
  readonly promptReady: boolean;
}

const IN_APP = /Zalo|FBAN|FBAV|Instagram|Line\//;
const OTHER_IOS_BROWSER = /CriOS|FxiOS|EdgiOS/;

/** The card to show, in the order of look §6. */
export function chooseInstallCard(facts: BrowserFacts): InstallCard {
  if (facts.standalone || facts.closed) return 'none';
  if (IN_APP.test(facts.userAgent)) return 'in-app';
  if (facts.promptReady) return 'install';
  const apple = /iPhone|iPad/.test(facts.userAgent) || (/Macintosh/.test(facts.userAgent) && facts.maxTouchPoints > 1);
  if (apple && !OTHER_IOS_BROWSER.test(facts.userAgent)) return 'iphone';
  return 'none';
}

/** The part of `BeforeInstallPromptEvent` the card uses; the type is not in TypeScript's DOM library. */
export interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPrompt | undefined;
const listeners = new Set<() => void>();

/** Keeps the page's `beforeinstallprompt` for the card. Call once, first thing on the page. */
export function captureInstallPrompt(target: Window = window): void {
  target.addEventListener('beforeinstallprompt', (event) => {
    // Without this the browser shows its own banner; the card offers it instead.
    event.preventDefault();
    deferred = event as InstallPrompt;
    for (const listener of [...listeners]) listener();
  });
  target.addEventListener('appinstalled', () => {
    deferred = undefined;
    for (const listener of [...listeners]) listener();
  });
}

export const installPrompt = {
  current: (): InstallPrompt | undefined => deferred,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Shows the browser's prompt; it can be used once, so the card goes whatever happens. Never rejects. */
  async use(): Promise<void> {
    const event = deferred;
    if (!event) return;
    deferred = undefined;
    try {
      await event.prompt();
      await event.userChoice;
    } catch {
      // The browser refused the prompt: nothing to show the player but the card going.
    } finally {
      for (const listener of [...listeners]) listener();
    }
  },
};

/** What this page's browser tells. */
export function browserFacts(): BrowserFacts {
  let closed = false;
  try {
    closed = localStorage.getItem(INSTALL_CLOSED_KEY) === '1';
  } catch {
    // Storage refused: the card shows.
  }
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    standalone: matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
    closed,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    promptReady: deferred !== undefined,
  };
}

export function closeInstallCard(): void {
  try {
    localStorage.setItem(INSTALL_CLOSED_KEY, '1');
  } catch {
    // Storage refused: the card goes for this page only.
  }
}
