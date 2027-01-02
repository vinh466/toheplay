// Every route of the hub, behind the gate (packet K5b, B2; save sync §7, rule 3): until the device holds its profile
// on the server, every path but `/play/auth` (the provider's way back) shows `/play/join`, and no game starts.
import { Navigate, Outlet, useLocation } from 'react-router';
import { needsEntry } from '../sync/entry.ts';
import { Waiting } from './delayed.tsx';
import { ProfileContext, useWatchedProfile } from './use-profile.ts';
import { gameAt } from './wanted-game.ts';

export function Layout() {
  const state = useWatchedProfile();
  const { pathname } = useLocation();
  if (state.loading) return <Waiting text="Loading…" />;
  if (needsEntry(state.profile) && pathname !== '/join' && pathname !== '/auth') {
    return <Navigate to="/join" replace state={{ game: gameAt(pathname) }} />;
  }
  return (
    <ProfileContext.Provider value={state}>
      <Outlet />
    </ProfileContext.Provider>
  );
}
