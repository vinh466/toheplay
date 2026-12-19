// `/play/join`: the entry flow (packet identity-oidc, O6; identity §4.1, §4.4). Signing in with the provider puts the
// account's profile on the device; an account's first sign-in carries an invite (from a link or typed) and a username.
// A device holding another profile is told what a switch does. Inside an in-app browser, the card to open the link in a
// browser comes first (Q-030). Copy: docs/architecture/look.md §5, §6.
import { type FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  type EntryOutcome,
  readTypedCode,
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
import { type EntryCode, entryCode, offerEntryCode } from './entry-code.ts';
import { InAppNotice } from './install-card.tsx';
import { useProfile } from './use-profile.ts';

export const DEAD_CODE = 'Mã mời này không dùng được. Hãy xin mã mới.';

/** What the entry screens say for an outcome that is not `joined`. */
export function outcomeText(outcome: EntryOutcome): string {
  switch (outcome.kind) {
    case 'joined':
      return '';
    case 'no-profile':
      return 'Tài khoản này chưa có hồ sơ trên Tò He. Lần đầu vào cần mã mời.';
    case 'sign-in-failed':
      return 'Đăng nhập chưa xong. Hãy thử lại.';
    case 'username-taken':
      return 'Tên này đã có người dùng. Hãy chọn tên khác.';
    case 'invalid-code':
      return DEAD_CODE;
    case 'malformed':
      return 'Mã hoặc tên chưa đúng dạng.';
    case 'try-later':
      return `Thử nhiều quá. Hãy đợi ${outcome.retryAfter} giây rồi thử lại.`;
    case 'offline':
      return 'Cần có mạng để đăng nhập. Hãy thử lại sau.';
  }
}

/** Starts a sign-in and leaves for the provider; answers the outcome when it could not start. */
async function goSignIn(invite?: { code: string; username: string }): Promise<EntryOutcome | undefined> {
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
    <main className="page">
      <h1>Vào Tò He</h1>
      {/* The invite left the address as the page started: the copied link carries it again. */}
      <InAppNotice
        link={
          fromLink === undefined
            ? `${location.origin}/play/join`
            : `${location.origin}/play/join#invite=${encodeURIComponent(fromLink.code)}`
        }
      />
      {warning ? <SwitchLine warning={warning} /> : null}
      {fromLink === undefined ? <SignIn /> : <InviteFlow key={fromLink.code} invite={fromLink} />}
      {profile.profile?.server === 'created' ? (
        <p>
          <BackToShelf />
        </p>
      ) : null}
    </main>
  );
}

function SwitchLine({ warning }: { warning: SwitchWarning }) {
  const name = warning.username ?? 'hiện tại';
  return (
    <p className="hint">
      Máy này đang giữ hồ sơ “{name}”. Đăng nhập tài khoản khác thì hồ sơ này rời máy. Muốn quay lại, đăng nhập lại bằng
      tài khoản đó. {warning.unsynced} bản lưu chưa gửi lên sẽ nằm riêng trên máy này.
    </p>
  );
}

/** No invite: sign in with an account that has a profile, or type an invite for a first visit. */
function SignIn() {
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [value, setValue] = useState('');
  const [codeError, setCodeError] = useState('');

  const signIn = async () => {
    if (sending) return;
    setSending(true);
    setError('');
    const outcome = await goSignIn();
    if (outcome) {
      setSending(false);
      setError(outcomeText(outcome));
    }
  };
  const typed = (event: FormEvent) => {
    event.preventDefault();
    const code = readTypedCode(value);
    if (code) offerEntryCode({ code });
    else setCodeError('Mã chưa đúng dạng.');
  };

  return (
    <>
      <div className="form">
        <button type="button" className="tohe-primary" disabled={sending} onClick={() => void signIn()}>
          Đăng nhập với Google
        </button>
        <p className="hint" role="alert">
          {error}
        </p>
      </div>
      <form className="form" onSubmit={typed}>
        <label htmlFor="code">Lần đầu vào? Nhập mã mời</label>
        <input
          id="code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <p className="hint" role="alert">
          {codeError}
        </p>
        <button type="submit">Tiếp tục</button>
      </form>
    </>
  );
}

/** An invite: choose a username, then sign in with the provider, which binds the new profile to the account. */
function InviteFlow({ invite }: { invite: EntryCode }) {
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
      <p className="hint" role="alert">
        {DEAD_CODE}
      </p>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setOutcome(undefined);
    const result = await goSignIn({ code: invite.code, username });
    if (result) {
      setSending(false);
      setOutcome(result);
    }
  };

  const hint = outcome
    ? outcomeText(outcome)
    : check === 'malformed'
      ? 'Tên gồm 3 đến 20 ký tự: chữ không dấu, số, dấu _ và dấu chấm.'
      : check === 'taken'
        ? 'Tên này đã có người dùng.'
        : check === 'available'
          ? 'Tên này dùng được.'
          : '';

  return (
    <form className="form" onSubmit={(event) => void submit(event)}>
      <label htmlFor="username">Tên</label>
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
        Tiếp tục với Google
      </button>
    </form>
  );
}
