// Short vibrations where the device has them (Android browsers); nothing elsewhere (iOS Safari). From v1's kit. In
// tiers, like the rest of the feel: `celebrate` is for the rarest moments. A muted game stays still too `[A]`: the
// hub has one switch, and a phone that buzzes is not silent.

export type Haptic = 'tap' | 'bump' | 'success' | 'celebrate' | 'error';

export const HAPTIC_PATTERNS: Readonly<Record<Haptic, number | readonly number[]>> = {
  tap: 8,
  bump: 18,
  success: [12, 40, 24],
  celebrate: [24, 50, 24, 50, 70],
  error: [30, 30, 30],
};

export interface Haptics {
  play(kind: Haptic): void;
  setEnabled(enabled: boolean): void;
  readonly enabled: boolean;
}

type VibrateNavigator = Pick<Navigator, 'vibrate'> & { readonly userActivation?: { readonly hasBeenActive: boolean } };

export function createHaptics(options: { enabled?: boolean; navigator?: VibrateNavigator | undefined } = {}): Haptics {
  let enabled = options.enabled ?? true;
  const nav = 'navigator' in options ? options.navigator : typeof navigator === 'undefined' ? undefined : navigator;
  return {
    play(kind) {
      if (!enabled || typeof nav?.vibrate !== 'function') return;
      // Before the first touch in the frame Chrome refuses, and logs an error.
      if (nav.userActivation && !nav.userActivation.hasBeenActive) return;
      try {
        nav.vibrate(HAPTIC_PATTERNS[kind] as number | number[]);
      } catch {
        // Some browsers throw without a recent gesture: a vibration is a nicety, never an error.
      }
    },
    setEnabled(value) {
      enabled = value;
    },
    get enabled() {
      return enabled;
    },
  };
}
