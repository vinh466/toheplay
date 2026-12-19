import { describe, expect, it } from 'vitest';
import { createHaptics, HAPTIC_PATTERNS } from '../src/haptics.ts';

function phone(active = true) {
  const calls: unknown[] = [];
  return {
    calls,
    navigator: {
      userActivation: { hasBeenActive: active },
      vibrate(pattern: number | number[]) {
        calls.push(pattern);
        return true;
      },
    } as Pick<Navigator, 'vibrate'>,
  };
}

describe('createHaptics', () => {
  it('vibrates the pattern of each kind', () => {
    const { calls, navigator } = phone();
    const haptics = createHaptics({ navigator });
    haptics.play('tap');
    haptics.play('celebrate');
    expect(calls).toEqual([HAPTIC_PATTERNS.tap, HAPTIC_PATTERNS.celebrate]);
  });

  it('keeps the rarest moments the longest', () => {
    const total = (p: number | readonly number[]) => (typeof p === 'number' ? p : p.reduce((a, b) => a + b, 0));
    expect(total(HAPTIC_PATTERNS.celebrate)).toBeGreaterThan(total(HAPTIC_PATTERNS.success));
    expect(total(HAPTIC_PATTERNS.success)).toBeGreaterThan(total(HAPTIC_PATTERNS.tap));
  });

  it('stays still when disabled, and before the first touch', () => {
    const off = phone();
    const haptics = createHaptics({ navigator: off.navigator, enabled: false });
    haptics.play('tap');
    expect(off.calls).toEqual([]);
    haptics.setEnabled(true);
    haptics.play('tap');
    expect(off.calls).toHaveLength(1);
    const early = phone(false);
    createHaptics({ navigator: early.navigator }).play('tap');
    expect(early.calls).toEqual([]);
  });

  it('is a no-op without vibrate (iOS Safari), and swallows a refusal', () => {
    expect(() => createHaptics({ navigator: undefined }).play('bump')).not.toThrow();
    const throwing = {
      vibrate() {
        throw new Error('no gesture');
      },
    } as Pick<Navigator, 'vibrate'>;
    expect(() => createHaptics({ navigator: throwing }).play('bump')).not.toThrow();
  });
});
