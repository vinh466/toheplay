// `/play/me`: the profile screen (packet identity-oidc, O6; identity §4.3, §4.5). The username and avatar, signing
// this device out, and deleting the profile. Placeholder copy `[A]`.
import { type FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { deviceStore } from '../store/device.ts';
import { signOut, switchWarning } from '../sync/entry.ts';
import { api, entryOptions } from '../sync/runtime.ts';
import { forgetProfile } from '../sync/transactions.ts';
import { useProfile } from './use-profile.ts';

export function Me() {
  const state = useProfile();
  const profile = state.loading ? undefined : state.profile;
  const [avatar, setAvatar] = useState<string>();
  const [unsynced, setUnsynced] = useState(0);
  const [signOutError, setSignOutError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [typed, setTyped] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let live = true;
    void api.getMe().then((me) => {
      if (live && me.ok) setAvatar(me.body.avatar);
    });
    void switchWarning(deviceStore()).then((warning) => {
      if (live) setUnsynced(warning?.unsynced ?? 0);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!profile) return null;

  const leave = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');
    const outcome = await signOut(entryOptions());
    // Signed out: the gate shows /play/join once the profile is gone from the device.
    if (outcome.kind === 'offline') {
      setSigningOut(false);
      setSignOutError('Cần có mạng để đăng xuất.');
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

  return (
    <main className="page">
      <h1>{profile.username ?? 'Hồ sơ'}</h1>
      <p>Hình đại diện: {avatar ?? '…'}</p>

      <section>
        <h2>Đăng xuất</h2>
        <p>
          Máy này sẽ không còn giữ hồ sơ của bạn. Đăng nhập lại bằng tài khoản Google để quay lại.
          {unsynced > 0 ? ` ${unsynced} bản lưu chưa đồng bộ sẽ được cất riêng trên máy này.` : ''}
        </p>
        <p className="hint" role="alert">
          {signOutError}
        </p>
        <button type="button" disabled={signingOut} onClick={() => void leave()}>
          Đăng xuất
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
