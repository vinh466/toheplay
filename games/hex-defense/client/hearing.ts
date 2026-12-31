// What ears and hands get: the sounds and the music, which come after the first picture, and the phone's tremble. Without
// them the game goes on in silence.
import { createHaptics } from '@toheplay/game-ui';
import type { GameEvent } from '../rules/game.ts';
import type { Hex } from '../rules/hex.ts';
import type { Hour } from '../rules/level.ts';
import type { ValueOf } from './settings/list.ts';
import type { EffectName } from './sound/effects.ts';
import type { GameSound } from './sound/sound.ts';

export interface Hearing {
  /** Asks for the sounds. */
  load(): Promise<void>;
  play(name: EffectName): void;
  /** What a step did. */
  hear(events: readonly GameEvent[], isSeen: (place: Hex) => boolean): void;
  /** An order was carried out. */
  tap(): void;
  /** The music that goes with the hour and the player's setting. */
  accompany(hour: Hour, music: ValueOf<'music'>): void;
  setMuted(isMuted: boolean): void;
  /** Nobody is there to hear it. */
  hush(isHushed: boolean): void;
}

export function createHearing(isMutedAtFirst: boolean): Hearing {
  const haptics = createHaptics({ enabled: !isMutedAtFirst });
  let sound: GameSound | undefined;
  let isMuted = isMutedAtFirst;
  let isHushed = false;
  let music: Parameters<GameSound['accompany']> | undefined;
  return {
    async load() {
      try {
        const { createGameSound } = await import('./sound/sound.ts');
        sound = createGameSound(isMuted);
      } catch (error) {
        console.warn('Hex Defense is silent:', error);
      }
      sound?.setPaused(isHushed);
      if (music) sound?.accompany(...music);
    },
    play: (name) => sound?.play(name),
    hear(events, isSeen) {
      sound?.hear(events, isSeen);
      for (const { type } of events) {
        if (type === 'leak') haptics.play('error');
        if (type === 'won') haptics.play('success');
      }
    },
    tap: () => haptics.play('tap'),
    accompany(...next) {
      music = next;
      sound?.accompany(...next);
    },
    setMuted(next) {
      isMuted = next;
      sound?.setMuted(next);
      haptics.setEnabled(!next);
    },
    hush(next) {
      isHushed = next;
      sound?.setPaused(next);
    },
  };
}
