// `/play/auth`: the provider's way back (packet identity-oidc, O6; identity §4.1, finish). main.tsx took the redirect's
// query off the URL before the router started; this screen sends it to the API once, with the invite the tab kept, and
// shows what came of it. Placeholder copy `[A]`.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { type Finished, finishSignIn } from '../sync/entry.ts';
import { entryOptions } from '../sync/runtime.ts';
import { clearEntryCode, offerEntryCode, takeSignInRedirect } from './entry-code.ts';
import { outcomeText } from './join.tsx';
import { useProfile } from './use-profile.ts';

// One finish per page load, whatever React renders twice: the provider's code is single use.
let finishing: Promise<Finished> | null | undefined;

function finishOnce(): Promise<Finished> | null {
  if (finishing === undefined) {
    const query = takeSignInRedirect();
    finishing = query === undefined ? null : finishSignIn(entryOptions(), query);
  }
  return finishing;
}

export function Auth() {
  const [finished, setFinished] = useState<Finished | null>();
  const profile = useProfile();
  const navigate = useNavigate();

  useEffect(() => {
    let live = true;
    const run = finishOnce();
    if (run === null) setFinished(null);
    else
      void run.then((result) => {
        if (!live) return;
        const { outcome, invite } = result;
        // Another try of a first sign-in starts from the username screen, with the invite and the name it had.
        if (invite && outcome.kind !== 'joined' && outcome.kind !== 'invalid-code') {
          offerEntryCode(outcome.kind === 'username-taken' ? { code: invite.code } : invite);
        }
        setFinished(result);
      });
    return () => {
      live = false;
    };
  }, []);

  // Leave once the gate sees the profile the sign-in wrote, so it does not send the player to /play/join.
  const joined = finished?.outcome.kind === 'joined' ? finished.outcome.profile.id : undefined;
  const heldId = profile.loading ? undefined : profile.profile?.id;
  const created = !profile.loading && profile.profile?.server === 'created';
  useEffect(() => {
    if (joined !== undefined && created && heldId === joined) {
      clearEntryCode();
      navigate('/', { replace: true });
    }
  }, [joined, created, heldId, navigate]);

  if (finished === undefined || joined !== undefined) {
    return (
      <main className="page">
        <p role="status">Đang đăng nhập…</p>
      </main>
    );
  }
  return (
    <main className="page">
      <h1>Vào Tò He</h1>
      <p className="hint" role="alert">
        {finished === null ? 'Không có lượt đăng nhập nào đang chờ.' : outcomeText(finished.outcome)}
      </p>
      <p>
        <Link to="/join" replace>
          Thử lại
        </Link>
      </p>
    </main>
  );
}
