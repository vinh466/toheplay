// `/play/join`: the entry flow (packet identity-oidc, O6; identity §4.1, §4.4). Signing in with the provider puts the
// account's profile on the device; an account's first sign-in carries an invite, from a link, and a username. Without an
// invite there is one button and not a word of what is behind it (ADR-0022).
// A device holding another profile is told what a switch does. Inside an in-app browser, the card to open the link in a
// browser comes first (Q-030). Copy: docs/architecture/look.md §5, §6.
import { type FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import {
  type EntryOutcome,
  type SwitchWarning,
  startSignIn,
  switchWarning,
  USERNAME_CHECK_DELAY_MS,
  USERNAME_PATTERN,
  type UsernameCheck,
  UsernameChecker,
} from '../sync/entry.ts';
import { api, entryOptions } from '../sync/runtime.ts';
import { BackToShelf } from './back-to-shelf.tsx';
import { type EntryCode, entryCode } from './entry-code.ts';
import { InAppNotice } from './install-card.tsx';
import { useProfile } from './use-profile.ts';
import { keepWanted, wantedIn } from './wanted-game.ts';

export const DEAD_CODE = 'This invite link no longer works. Ask for a new one.';

/** What the entry screens say for an outcome that is not `joined`. */
export function outcomeText(outcome: EntryOutcome): string {
  switch (outcome.kind) {
    case 'joined':
      return '';
    case 'no-profile':
      return 'This page is not available.';
    case 'sign-in-failed':
      return 'The sign-in did not finish. Try again.';
    case 'username-taken':
      return 'Someone has this name. Choose another.';
    case 'invalid-code':
      return DEAD_CODE;
    case 'malformed':
      return 'The invite link or the name is not valid.';
    case 'try-later':
      return `Too many tries. Wait ${outcome.retryAfter} seconds, then try again.`;
    case 'offline':
      return 'You need to be online to sign in. Try again later.';
  }
}

/** Starts a sign-in and leaves for the provider; answers the outcome when it could not start. */
async function goSignIn(
  wanted: string | undefined,
  invite?: { code: string; username: string },
): Promise<EntryOutcome | undefined> {
  keepWanted(wanted);
  const started = await startSignIn(entryOptions(), invite);
  if (started.kind === 'redirect') {
    location.assign(started.url);
    return undefined;
  }
  return started;
}

export function Join() {
  const fromLink = useSyncExternalStore(entryCode.subscribe, entryCode.get);
  const profile = useProfile();
  const wanted = wantedIn(useLocation().state);
  const [warning, setWarning] = useState<SwitchWarning | undefined | 'loading'>('loading');
  useEffect(() => {
    let live = true;
    void switchWarning(entryOptions().store).then((found) => live && setWarning(found));
    return () => {
      live = false;
    };
  }, []);
  if (profile.loading || warning === 'loading') return null;
  return (
    <main className="page door">
      <h1>{fromLink === undefined ? 'Tò He' : 'You are invited to Tò He'}</h1>
      {/* The invite left the address as the page started: the copied link carries it again. */}
      <InAppNotice
        link={`${location.origin}/play/${wanted ?? 'join'}${fromLink === undefined ? '' : `#invite=${encodeURIComponent(fromLink.code)}`}`}
      />
      {warning ? <SwitchLine warning={warning} /> : null}
      {fromLink === undefined ? (
        <SignIn wanted={wanted} />
      ) : (
        <InviteFlow key={fromLink.code} invite={fromLink} wanted={wanted} />
      )}
      {profile.profile?.server === 'created' ? (
        <p>
          <BackToShelf />
        </p>
      ) : null}
    </main>
  );
}

function SwitchLine({ warning }: { warning: SwitchWarning }) {
  const name = warning.username ?? 'now on it';
  return (
    <p className="hint">
      This device holds the profile “{name}”. If you sign in with another account, it leaves this device; sign in with
      its account again to get it back. Saves not sent yet, {warning.unsynced} of them, stay apart on this device.
    </p>
  );
}

/** One button: for an account that has a profile. `quiet` beside the way in of an invite. */
function SignIn({ wanted, quiet = false }: { wanted: string | undefined; quiet?: boolean }) {
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const signIn = async () => {
    if (sending) return;
    setSending(true);
    setError('');
    const outcome = await goSignIn(wanted);
    if (outcome) {
      setSending(false);
      setError(outcomeText(outcome));
    }
  };

  return (
    <div className="form">
      <button
        type="button"
        className={quiet ? undefined : 'tohe-primary'}
        disabled={sending}
        onClick={() => void signIn()}
      >
        {quiet ? 'I already have an account' : 'Sign in with Google'}
      </button>
      <p className="hint" role="alert">
        {error}
      </p>
    </div>
  );
}

/** An invite: choose a username, then sign in with the provider, which binds the new profile to the account. */
function InviteFlow({ invite, wanted }: { invite: EntryCode; wanted: string | undefined }) {
  const checker = useMemo(() => new UsernameChecker(api), []);
  const [username, setUsername] = useState(invite.username ?? '');
  const [check, setCheck] = useState<UsernameCheck | 'checking' | undefined>();
  const [outcome, setOutcome] = useState<EntryOutcome>();
  const [sending, setSending] = useState(false);
  const latest = useRef('');

  // 500 ms after the last key, ask whether the name is free (identity §4.1, start).
  useEffect(() => {
    latest.current = username;
    if (username.trim() === '') {
      setCheck(undefined);
      return;
    }
    if (!USERNAME_PATTERN.test(username.trim())) {
      setCheck('malformed');
      return;
    }
    setCheck('checking');
    const timer = setTimeout(() => {
      void checker.check(invite.code, username).then((result) => {
        if (latest.current === username) setCheck(result);
      });
    }, USERNAME_CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [checker, invite.code, username]);

  if (check === 'invalid-code' || outcome?.kind === 'invalid-code') {
    return (
      <>
        <p className="hint" role="alert">
          {DEAD_CODE}
        </p>
        <SignIn wanted={wanted} quiet />
      </>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setOutcome(undefined);
    const result = await goSignIn(wanted, { code: invite.code, username });
    if (result) {
      setSending(false);
      setOutcome(result);
    }
  };

  const hint = outcome
    ? outcomeText(outcome)
    : check === 'malformed'
      ? '3 to 20 characters: letters without accents, numbers, _ and dots.'
      : check === 'taken'
        ? 'Someone has this name.'
        : check === 'available'
          ? 'This name is free.'
          : '';

  return (
    <>
      <form className="form" onSubmit={(event) => void submit(event)}>
        <label htmlFor="username">Name</label>
        <input
          id="username"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
            setOutcome(undefined);
          }}
        />
        <p className="hint" role="status">
          {hint}
        </p>
        <button
          type="submit"
          className="tohe-primary"
          disabled={sending || check === 'taken' || !USERNAME_PATTERN.test(username.trim())}
        >
          Continue with Google
        </button>
      </form>
      <SignIn wanted={wanted} quiet />
    </>
  );
}
