// The install card on the shelf (look §6, REQ-PLAY-007): one of three, chosen once on load; the install card can come
// later, when the browser offers its prompt. Its buttons are quiet: on the shelf, brand is for Play (look §7, item 4).
// Copy: docs/architecture/look.md §6.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  browserFacts,
  type InstallCard as Card,
  chooseInstallCard,
  closeInstallCard,
  installPrompt,
} from '../install.ts';

const TITLE = 'Install Tò He';
const LINE = 'Opens from your home screen, like an app.';
const COPIED_MS = 2_000;

export function InstallCard() {
  const [closed, setClosed] = useState(false);
  // The prompt may arrive after load: the choice is made again when it does.
  const prompt = useSyncExternalStore(installPrompt.subscribe, installPrompt.current);
  const [facts] = useState(browserFacts);
  const card: Card = closed ? 'none' : chooseInstallCard({ ...facts, promptReady: prompt !== undefined });
  const close = () => {
    closeInstallCard();
    setClosed(true);
  };

  switch (card) {
    case 'none':
      return null;
    case 'install':
      return (
        <section className="install" aria-labelledby="install-title">
          <h2 id="install-title">{TITLE}</h2>
          <p>{LINE}</p>
          <div className="install-actions">
            <button type="button" onClick={() => void installPrompt.use()}>
              Install
            </button>
            <button type="button" onClick={close}>
              Not now
            </button>
          </div>
        </section>
      );
    case 'iphone':
      return <IphoneCard close={close} />;
    case 'in-app':
      return <InAppCard />;
  }
}

function IphoneCard({ close }: { close: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  return (
    <section className="install" aria-labelledby="install-title">
      <h2 id="install-title">{TITLE}</h2>
      <p>{LINE}</p>
      <div className="install-actions">
        <button type="button" onClick={() => sheet.current?.showModal()}>
          Show me how
        </button>
        <button type="button" onClick={close}>
          Not now
        </button>
      </div>
      <dialog ref={sheet} className="sheet" aria-labelledby="install-steps-title">
        <h2 id="install-steps-title">{TITLE}</h2>
        <ol>
          <li>
            Tap Safari’s “Share” button: a square with an arrow pointing up, in the bottom or the top bar. If you do not
            see it, tap ⋯ first.
          </li>
          <li>Choose “Add to Home Screen”. Scroll the list down if you do not see it.</li>
          <li>Turn on “Open as Web App”, then tap “Add”.</li>
        </ol>
        <p className="sheet-note">
          The app on your home screen does not see what you played in Safari. Open it and sign in with Google once more.
        </p>
        <button
          type="button"
          className="tohe-primary"
          onClick={() => {
            sheet.current?.close();
            close();
          }}
        >
          Got it
        </button>
      </dialog>
    </section>
  );
}

/**
 * The in-app card alone, for `/play/join` (Q-030): a player who opens an invite inside Zalo or Facebook sees it before
 * signing in, since Google may refuse an embedded browser. `link` is what **Copy link** copies.
 */
export function InAppNotice({ link }: { link: string }) {
  const [facts] = useState(browserFacts);
  return chooseInstallCard(facts) === 'in-app' ? <InAppCard link={link} /> : null;
}

function InAppCard({ link = location.href }: { link?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // The browser refused: the player can still copy it from the ⋯ menu.
    }
  };
  return (
    <section className="install" aria-labelledby="install-title">
      <h2 id="install-title">Open in a browser</h2>
      <p>Tap ⋯ at the top and choose to open in a browser. Or copy the link and paste it into Chrome or Safari.</p>
      <div className="install-actions">
        <button type="button" onClick={() => void copy()} aria-live="polite">
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
    </section>
  );
}
