// The music behind each hour. Made by tools/bake-music.ts from what tools/music.ts takes; whose it is, is in
// assets/credits.json.
import type { Loop } from '@toheplay/game-ui';
import type { Hour } from '../../rules/level.ts';

export const LOOPS: Readonly<Record<Hour, Loop>> = {
  day: { file: new URL('./music/day.mp3', import.meta.url), lasts: 44.31 },
  dusk: { file: new URL('./music/dusk.mp3', import.meta.url), lasts: 44.31 },
  night: { file: new URL('./music/night.mp3', import.meta.url), lasts: 44.31 },
};
