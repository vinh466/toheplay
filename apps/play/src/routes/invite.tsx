// `/play/invite`: a link for a friend (ADR-0022), to the shelf or straight into one game. From a player the owner let
// invite, it also lets new people in, as many as they choose (ADR-0025); from anybody else it opens for those who have an account. Copy:
// docs/architecture/look.md §5.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { games } from '../config.ts';
import type { HubGame } from '../hub-game.ts';
import { api } from '../sync/runtime.ts';
import { BackToShelf } from './back-to-shelf.tsx';
import { inviteLink } from './invite-link.ts';

const COPIED_MS = 2_000;
/** How many new people one link may let in at most; the server holds to it (identity §4.7). */
const MAX_USES = 20;

/** Whether this player may let new people in; `undefined` until the server has said so, or while it cannot be asked. */
function useCanInvite(): { readonly canInvite: boolean | undefined; readonly offline: boolean } {
  const [answer, setAnswer] = useState<{ canInvite: boolean | undefined; offline: boolean }>({
    canInvite: undefined,
    offline: false,
  });
  useEffect(() => {
    let live = true;
    void api.getMe().then((me) => {
      if (live)
        setAnswer(me.ok ? { canInvite: me.body.canInvite, offline: false } : { canInvite: undefined, offline: true });
    });
    return () => {
      live = false;
    };
  }, []);
  return answer;
}

/** Makes links: with an invite from a player who may, for friends with an account from everyone else. */
function useLinks() {
  const { canInvite, offline } = useCanInvite();
  const [link, setLink] = useState<string>();
  const [uses, setUses] = useState(1);
  const [making, setMaking] = useState(false);
  const [error, setError] = useState('');

  const clear = () => {
    setLink(undefined);
    setError('');
  };

  const make = async (to: string) => {
    if (making || canInvite === undefined) return;
    setError('');
    if (!canInvite) {
      setLink(inviteLink(location.origin, to));
      return;
    }
    setMaking(true);
    const made = await api.createInvite({ uses });
    setMaking(false);
    if (made.ok) setLink(inviteLink(location.origin, to, made.body.code));
    else
      setError(
        made.status === 429
          ? 'That is many links for one day. Make more tomorrow.'
          : 'The link was not made. Try again.',
      );
  };

  return { canInvite, offline, link, making, error, clear, make, uses, setUses };
}

export function Invite() {
  const links = useLinks();
  const [to, setTo] = useState('');
  return (
    <main className="page">
      <h1>Invite a friend</h1>
      <fieldset className="choices" disabled={links.making}>
        <legend>The link opens</legend>
        {[{ id: '', title: 'All games' }, ...games.map((game) => ({ id: game.id, title: game.title.en }))].map(
          ({ id, title }) => (
            <label key={id}>
              <input
                type="radio"
                name="to"
                value={id}
                checked={to === id}
                onChange={() => {
                  setTo(id);
                  links.clear();
                }}
              />
              {title}
            </label>
          ),
        )}
      </fieldset>
      <LinkMaker links={links} to={to} />
      <p>
        <BackToShelf />
      </p>
    </main>
  );
}

/** The same over a game that asked for it (ADR-0024): a link to that game. The game is paused under it. */
export function InviteSheet({ game, close }: { game: HubGame; close: () => void }) {
  const links = useLinks();
  const sheet = useRef<HTMLDialogElement>(null);
  // Closed before it is taken away, so the keyboard goes back to the game.
  useLayoutEffect(() => {
    const dialog = sheet.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={sheet}
      className="sheet"
      aria-labelledby="invite-title"
      onClose={(event) => {
        if (!event.currentTarget.open) close();
      }}
    >
      <h2 id="invite-title">Invite a friend to {game.title.en}</h2>
      <LinkMaker links={links} to={game.id} />
      <button type="button" onClick={close}>
        Back to the game
      </button>
    </dialog>
  );
}

function LinkMaker({ links, to }: { links: ReturnType<typeof useLinks>; to: string }) {
  const { canInvite, offline, link, making, error, clear, make, uses, setUses } = links;
  if (link !== undefined) return <Made link={link} letsIn={canInvite === true ? uses : 0} again={clear} />;
  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault();
        void make(to);
      }}
    >
      {canInvite ? (
        <label className="count">
          New people it lets in
          <input
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={MAX_USES}
            value={Number.isNaN(uses) ? '' : uses}
            disabled={making}
            onChange={(event) => setUses(event.target.valueAsNumber)}
          />
        </label>
      ) : null}
      <button type="submit" className="tohe-primary" disabled={making || canInvite === undefined}>
        Make a link
      </button>
      <p className="hint" role="alert">
        {offline ? 'You need to be online to make a link.' : error}
      </p>
    </form>
  );
}

function Made({ link, letsIn, again }: { link: string; letsIn: number; again: () => void }) {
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
      // The browser refused: the link stands in the field to be copied by hand.
    }
  };
  return (
    <div className="form">
      <label htmlFor="link">Invite link</label>
      <input id="link" readOnly value={link} onFocus={(event) => event.target.select()} />
      <p>
        {letsIn === 0
          ? 'Only for friends who already have an account.'
          : `For ${letsIn === 1 ? 'one new person' : `${letsIn} new people`}, within 7 days. Friends with an account can use it too.`}
      </p>
      <div className="install-actions">
        {'share' in navigator ? (
          // Closing the phone's sheet rejects, and is no fault.
          <button
            type="button"
            className="tohe-primary"
            onClick={() => void navigator.share({ url: link }).catch(() => {})}
          >
            Send
          </button>
        ) : null}
        <button
          type="button"
          className={'share' in navigator ? undefined : 'tohe-primary'}
          onClick={() => void copy()}
          aria-live="polite"
        >
          {copied ? 'Copied' : 'Copy link'}
        </button>
        <button type="button" onClick={again}>
          Make another
        </button>
      </div>
    </div>
  );
}
