// The sound of the game: what is heard when something happens, and the music behind each hour. A file of its own, asked
// for once the first picture stands, for nobody hears anything before the first touch.
import { createSound, type Sound } from '@toheplay/game-ui';
import { isBoss } from '../../content/units.ts';
import type { GameEvent } from '../../rules/game.ts';
import { type Hex, UNIT } from '../../rules/hex.ts';
import type { Hour } from '../../rules/level.ts';
import type { ValueOf } from '../settings/list.ts';
import { EFFECT_NAMES, EFFECTS, type EffectName } from './effects.ts';
import { LOOPS } from './loops.ts';

/** How loud the music is, by the player's setting. */
const MUSIC: Readonly<Record<ValueOf<'music'>, number>> = { off: 0, quiet: 0.3, medium: 0.6, loud: 1 };
/** What happens where one does not look is heard from afar. */
const AFAR = 0.35;

export interface GameSound extends Pick<Sound, 'setMuted' | 'setPaused'> {
  play(name: EffectName): void;
  /** What a step did. `isSeen` says whether a place of the map is on the glass. */
  hear(events: readonly GameEvent[], isSeen: (place: Hex) => boolean): void;
  /** What is to be heard behind the game. */
  accompany(hour: Hour, music: ValueOf<'music'>): void;
}

/** What each event sounds like, and where it is: in cells, or nowhere. */
export function soundsOf(event: GameEvent): readonly { readonly name: EffectName; readonly place?: Hex }[] {
  const cellOf = ({ q, r }: Hex): Hex => ({ q: q / UNIT, r: r / UNIT });
  switch (event.type) {
    case 'shot':
      return [{ name: `shot-${event.kind}`, place: event.from }];
    case 'landed':
      return [{ name: `lands-${event.kind}`, place: cellOf(event.at) }];
    case 'hit':
      // What works from within strikes no ice.
      if (event.isPoison) return [];
      if (event.brokeIce) return [{ name: 'breaks-ice', place: cellOf(event.at) }];
      return event.isBlunted ? [{ name: 'off-armour', place: cellOf(event.at) }] : [];
    case 'kill':
      return [{ name: isBoss(event.kind) ? 'boss-falls' : 'falls', place: cellOf(event.at) }];
    case 'leak':
      return [{ name: 'gets-through' }];
    case 'came':
      return [{ name: 'boss-comes' }];
    case 'deed':
      return [{ name: 'boss-acts', place: cellOf(event.at) }];
    case 'wave-cleared':
      return [{ name: 'cleared' }];
    default:
      return [{ name: event.type }];
  }
}

export function createGameSound(muted: boolean): GameSound {
  const sound = createSound<EffectName, Hour>({ muted, recordings: EFFECTS, loops: LOOPS });
  sound.load(EFFECT_NAMES);
  return {
    ...{ setMuted: sound.setMuted, setPaused: sound.setPaused },
    play: (name) => sound.playRecorded(name),
    hear(events, isSeen) {
      if (sound.muted) return;
      for (const { name, place } of events.flatMap(soundsOf))
        sound.playRecorded(name, { gain: !place || isSeen(place) ? 1 : AFAR });
    },
    accompany(hour, music) {
      sound.setVolume('music', MUSIC[music]);
      sound.setMusic(hour);
    },
  };
}
