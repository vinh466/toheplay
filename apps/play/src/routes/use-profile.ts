// The device's profile as the screens see it: the layout watches it through the store's live query (every tab's
// writes) and hands the same value to every route, so the gate and a screen never disagree.
import { createContext, useContext, useEffect, useState } from 'react';
import { deviceStore } from '../store/device.ts';
import type { Profile } from '../store/types.ts';

export type ProfileState =
  | { readonly loading: true }
  | { readonly loading: false; readonly profile: Profile | undefined };

/** For the layout only: watches the profile. */
export function useWatchedProfile(): ProfileState {
  const [state, setState] = useState<ProfileState>({ loading: true });
  useEffect(() => deviceStore().watchProfile((profile) => setState({ loading: false, profile })), []);
  return state;
}

export const ProfileContext = createContext<ProfileState>({ loading: true });

/** The profile the layout watches. */
export function useProfile(): ProfileState {
  return useContext(ProfileContext);
}
