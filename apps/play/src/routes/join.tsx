// `/play/join`: the entry flow (packet K5b, B2 and B12; identity §4.1, §4.3, §4.4). An invite takes a username; a link
// code asks to confirm; a device holding another profile is told what a switch does first. Placeholder copy `[A]`.
import { type FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  type Entry,
  type EntryCode,
  type EntryOutcome,
  readTypedCode,
  type SwitchWarning,
  USERNAME_CHECK_DELAY_MS,
  USERNAME_PATTERN,
  type UsernameCheck,
} from '../sync/entry.ts';
import { newEntry } from '../sync/runtime.ts';
import { clearEntryCode, entryCode } from './entry-code.ts';
import { useProfile } from './use-profile.ts';

const NEEDS_NETWORK = 'Cần có mạng để vào lần đầu.';
const DEAD_CODE = 'Mã này không dùng được. Hãy xin mã mới.';

function outcomeText(outcome: EntryOutcome, field: 'code' | 'username'): string {
  switch (outcome.kind) {
    case 'joined':
      return '';
    case 'username-taken':
      return 'Tên này đã có người dùng. Hãy chọn tên khác.';
    case 'invalid-code':
      return DEAD_CODE;
    case 'malformed':
      return field === 'username' ? 'Mã hoặc tên chưa đúng dạng.' : 'Mã chưa đúng dạng.';
    case 'try-later':
      return `Thử nhiều quá. Hãy đợi ${outcome.retryAfter} giây rồi thử lại.`;
    case 'offline':
      return NEEDS_NETWORK;
  }
}

export function Join() {
  const fromLink = useSyncExternalStore(entryCode.subscribe, entryCode.get);
  const [typed, setTyped] = useState<EntryCode>();
  const entry = useMemo(() => newEntry(), []);
  const profile = useProfile();
  const [joinedId, setJoinedId] = useState<string>();
  const navigate = useNavigate();
  const code = fromLink ?? typed;
  const heldId = profile.loading ? undefined : profile.profile?.id;
  const created = !profile.loading && profile.profile?.server === 'created';
  // Leave once the gate sees the profile the redemption wrote, so it does not send the player back here.
  useEffect(() => {
    if (joinedId !== undefined && created && heldId === joinedId) {
      clearEntryCode();
      navigate('/', { replace: true });
    }
  }, [joinedId, created, heldId, navigate]);
  if (profile.loading) return null;
  const onJoined = (outcome: EntryOutcome) => {
    if (outcome.kind === 'joined') setJoinedId(outcome.profile.id);
  };
  return (
    <main className="page">
      <h1>Vào Tò He</h1>
      {code === undefined ? (
        <CodeForm onCode={setTyped} />
      ) : code.kind === 'invite' ? (
        <InviteFlow key={code.code} entry={entry} code={code.code} onDone={onJoined} />
      ) : (
        <LinkFlow key={code.code} entry={entry} code={code.code} onDone={onJoined} />
      )}
      {profile.profile?.server === 'created' ? (
        <p>
          <Link to="/">Về danh sách trò chơi</Link>
        </p>
      ) : null}
    </main>
  );
}

/** A code typed by hand: 20 characters is an invite, 10 a link code. */
function CodeForm({ onCode }: { onCode: (code: EntryCode) => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const code = readTypedCode(value);
    if (code) onCode(code);
    else setError('Mã chưa đúng dạng.');
  };
  return (
    <form className="form" onSubmit={submit}>
      <label htmlFor="code">Mã mời hoặc mã liên kết</label>
      <input
        id="code"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <p className="hint" role="alert">
        {error}
      </p>
      <button type="submit">Tiếp tục</button>
    </form>
  );
}

/** B12: when the device holds another profile, the player confirms the switch first. */
function useSwitchWarning(entry: Entry): SwitchWarning | undefined | 'loading' {
  const [warning, setWarning] = useState<SwitchWarning | undefined | 'loading'>('loading');
  useEffect(() => {
    let live = true;
    void entry.switchWarning().then((found) => live && setWarning(found));
    return () => {
      live = false;
    };
  }, [entry]);
  return warning;
}

function SwitchLine({ warning }: { warning: SwitchWarning }) {
  const name = warning.username ?? 'hiện tại';
  return (
    <p>
      Hồ sơ “{name}” chỉ quay lại máy này được bằng mã liên kết. {warning.unsynced} bản lưu chưa đồng bộ.
    </p>
  );
}

interface FlowProps {
  readonly entry: Entry;
  readonly code: string;
  readonly onDone: (outcome: EntryOutcome) => void;
}

function InviteFlow({ entry, code, onDone }: FlowProps) {
  const warning = useSwitchWarning(entry);
  const [confirmed, setConfirmed] = useState(false);
  const [username, setUsername] = useState('');
  const [check, setCheck] = useState<UsernameCheck | 'checking' | undefined>();
  const [outcome, setOutcome] = useState<EntryOutcome>();
  const [sending, setSending] = useState(false);
  const latest = useRef('');

  // 500 ms after the last key, ask whether the name is free (B2).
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
      void entry.checkUsername(code, username).then((result) => {
        if (latest.current === username) setCheck(result);
      });
    }, USERNAME_CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [entry, code, username]);

  if (warning === 'loading') return null;
  if (warning && !confirmed) {
    return (
      <div className="form">
        <SwitchLine warning={warning} />
        <button type="button" onClick={() => setConfirmed(true)}>
          Vẫn dùng mã mời này
        </button>
        <Link to="/">Huỷ</Link>
      </div>
    );
  }
  if (check === 'invalid-code' || outcome?.kind === 'invalid-code') {
    return (
      <p className="hint" role="alert">
        {DEAD_CODE}
      </p>
    );
  }

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (sending) return;
    setSending(true);
    const result = await entry.redeemInvite(code, username);
    setSending(false);
    setOutcome(result);
    // After an answer that may have been lost, the retry sends the same username: the field shows it, locked.
    const pinned = entry.pinnedUsername(code);
    if (pinned !== undefined) setUsername(pinned);
    onDone(result);
  };

  const hint =
    outcome && outcome.kind !== 'joined'
      ? outcomeText(outcome, 'username')
      : check === 'malformed'
        ? 'Tên gồm 3 đến 20 ký tự: chữ không dấu, số, dấu _ và dấu chấm.'
        : check === 'taken'
          ? 'Tên này đã có người dùng.'
          : check === 'available'
            ? 'Tên này dùng được.'
            : '';

  return (
    <form className="form" onSubmit={(event) => void submit(event)}>
      <label htmlFor="username">Tên của bạn</label>
      <input
        id="username"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={20}
        readOnly={entry.pinnedUsername(code) !== undefined}
        value={username}
        onChange={(event) => {
          setUsername(event.target.value);
          setOutcome(undefined);
        }}
      />
      <p className="hint" role="status">
        {hint}
      </p>
      <button type="submit" disabled={sending || !USERNAME_PATTERN.test(username.trim())}>
        {outcome?.kind === 'offline' ? 'Thử lại' : 'Vào chơi'}
      </button>
    </form>
  );
}

function LinkFlow({ entry, code, onDone }: FlowProps) {
  const warning = useSwitchWarning(entry);
  const [outcome, setOutcome] = useState<EntryOutcome>();
  const [sending, setSending] = useState(false);
  if (warning === 'loading') return null;

  const confirm = async () => {
    if (sending) return;
    setSending(true);
    const result = await entry.redeemLinkCode(code);
    setSending(false);
    setOutcome(result);
    onDone(result);
  };

  if (outcome?.kind === 'invalid-code') {
    return (
      <p className="hint" role="alert">
        {DEAD_CODE}
      </p>
    );
  }
  return (
    <div className="form">
      <p>Máy này sẽ dùng hồ sơ của mã liên kết này.</p>
      {warning ? <SwitchLine warning={warning} /> : null}
      <p className="hint" role="alert">
        {outcome ? outcomeText(outcome, 'code') : ''}
      </p>
      <button type="button" disabled={sending} onClick={() => void confirm()}>
        {outcome?.kind === 'offline' ? 'Thử lại' : 'Đồng ý'}
      </button>
    </div>
  );
}
