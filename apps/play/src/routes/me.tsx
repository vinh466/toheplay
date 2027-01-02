// `/play/me`: the profile screen (packet identity-oidc, O6; identity §4.3, §4.5). The username, signing this device
// out, and deleting the profile. Copy: docs/architecture/look.md §5.
import { type FormEvent, useEffect, useState } from 'react';
import { deviceStore } from '../store/device.ts';
import { signOut, switchWarning } from '../sync/entry.ts';
import { api, entryOptions } from '../sync/runtime.ts';
import { forgetProfile } from '../sync/transactions.ts';
import { BackToShelf } from './back-to-shelf.tsx';
import { useProfile } from './use-profile.ts';

export function Me() {
  const state = useProfile();
  const profile = state.loading ? undefined : state.profile;
  const [unsynced, setUnsynced] = useState(0);
  const [signOutError, setSignOutError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [typed, setTyped] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let live = true;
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
      setSignOutError('You need to be online to sign out.');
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
    setDeleteError(answer.status === 400 ? 'That is not the name.' : 'You need to be online to delete your profile.');
  };

  return (
    <main className="page">
      <h1>{profile.username ?? 'Profile'}</h1>

      <section>
        <h2>Sign out</h2>
        <p>
          Your profile leaves this device. Sign in with Google to get it back.
          {unsynced > 0 ? ` Saves not sent yet, ${unsynced} of them, stay apart on this device.` : ''}
        </p>
        <p className="hint" role="alert">
          {signOutError}
        </p>
        <button type="button" disabled={signingOut} onClick={() => void leave()}>
          Sign out
        </button>
      </section>

      <section className="danger">
        <h2>Delete profile</h2>
        <form className="form" onSubmit={(event) => void remove(event)}>
          <label htmlFor="confirm-username">Type your name to delete your profile and every save</label>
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
            Delete profile
          </button>
        </form>
      </section>

      <p>
        <BackToShelf />
      </p>
    </main>
  );
}
