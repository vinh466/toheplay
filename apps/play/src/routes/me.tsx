// `/play/me`: the profile screen (packet K5b, B13; identity §4.3 step 1, §4.5). The username and avatar, a link code
// for another device, and deleting the profile. Placeholder copy `[A]`.
import { type FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { deviceStore } from '../store/device.ts';
import { normalizeCode } from '../sync/entry.ts';
import { api } from '../sync/runtime.ts';
import { forgetProfile } from '../sync/transactions.ts';
import { useProfile } from './use-profile.ts';

interface ShownCode {
  readonly code: string;
  readonly expiresAt: number;
}

/** `K7M2Q9XRTB` as `K7M2Q 9XRTB`: two groups of 5, as a person reads it aloud. */
function groups(code: string): string {
  const plain = normalizeCode(code);
  return `${plain.slice(0, 5)} ${plain.slice(5)}`;
}

function remaining(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function Me() {
  const state = useProfile();
  const profile = state.loading ? undefined : state.profile;
  const [avatar, setAvatar] = useState<string>();
  const [shown, setShown] = useState<ShownCode>();
  const [codeError, setCodeError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [typed, setTyped] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let live = true;
    void api.getMe().then((me) => {
      if (live && me.ok) setAvatar(me.body.avatar);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!shown) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [shown]);

  if (!profile) return null;

  const makeCode = async () => {
    setCodeError('');
    const answer = await api.createLinkCode();
    if (answer.ok) {
      setShown({ code: answer.body.code, expiresAt: Date.parse(answer.body.expiresAt) });
      setNow(Date.now());
    } else if (answer.status === 429) {
      setCodeError(`Đã tạo nhiều mã quá. Hãy đợi ${answer.retryAfter ?? 60} giây.`);
    } else {
      setCodeError('Cần có mạng để tạo mã.');
    }
  };

  const remove = async (event: FormEvent) => {
    event.preventDefault();
    if (deleting) return;
    setDeleting(true);
    setDeleteError('');
    const answer = await api.deleteMe({ username: typed.trim() });
    setDeleting(false);
    if (answer.ok) {
      // The gate shows /play/join once the profile is gone.
      await deviceStore().transaction((tx) => forgetProfile(tx, profile.id));
      return;
    }
    setDeleteError(answer.status === 400 ? 'Tên không khớp.' : 'Cần có mạng để xoá hồ sơ.');
  };

  const left = shown ? shown.expiresAt - now : 0;
  const link = shown ? `${location.origin}/play/join#link=${normalizeCode(shown.code)}` : '';

  return (
    <main className="page">
      <h1>{profile.username ?? 'Hồ sơ'}</h1>
      <p>Hình đại diện: {avatar ?? '…'}</p>

      <section>
        <h2>Mã liên kết</h2>
        <p>Dùng mã này để mở hồ sơ của bạn trên máy khác.</p>
        {shown && left > 0 ? (
          <>
            <p className="link-code" data-code={normalizeCode(shown.code)}>
              {groups(shown.code)}
            </p>
            <p>
              <code className="link">{link}</code>
            </p>
            <p role="timer">Còn {remaining(left)}</p>
          </>
        ) : null}
        <p className="hint" role="alert">
          {codeError}
        </p>
        <button type="button" onClick={() => void makeCode()}>
          Mã liên kết
        </button>
      </section>

      <section className="danger">
        <h2>Xoá hồ sơ</h2>
        <form className="form" onSubmit={(event) => void remove(event)}>
          <label htmlFor="confirm-username">Gõ tên của bạn để xoá hồ sơ và mọi bản lưu</label>
          <input
            id="confirm-username"
            autoComplete="off"
            autoCapitalize="none"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <p className="hint" role="alert">
            {deleteError}
          </p>
          <button type="submit" disabled={deleting || typed.trim() === ''}>
            Xoá hồ sơ
          </button>
        </form>
      </section>

      <p>
        <Link to="/">Về danh sách trò chơi</Link>
      </p>
    </main>
  );
}
