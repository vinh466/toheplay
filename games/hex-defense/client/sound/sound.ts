// The sound of the game: the kit's own short ones, and the music behind each hour. A file of its own, asked for once the
// first picture stands, for nobody hears anything before the first touch.
import { createSound, type Sound } from '@toheplay/game-ui';
import type { Hour } from '../../rules/level.ts';
import type { ValueOf } from '../settings/list.ts';
import { LOOPS } from './loops.ts';

/** How loud the music is, by the player's setting. */
const MUSIC: Readonly<Record<ValueOf<'music'>, number>> = { off: 0, quiet: 0.3, medium: 0.6, loud: 1 };

export interface GameSound extends Pick<Sound<never, Hour>, 'play' | 'setMuted' | 'setPaused'> {
  /** What is to be heard behind the game. */
  accompany(hour: Hour, music: ValueOf<'music'>): void;
}

export function createGameSound(muted: boolean): GameSound {
  const sound = createSound<never, Hour>({ muted, loops: LOOPS });
  return {
    ...{ play: sound.play, setMuted: sound.setMuted, setPaused: sound.setPaused },
    accompany(hour, music) {
      sound.setVolume('music', MUSIC[music]);
      sound.setMusic(hour);
    },
  };
}
