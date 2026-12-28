// The game kit (REQ-GAMES-009): the pieces every game uses, framework- and engine-free. The canvas kit is
// `@toheplay/game-ui/canvas`; the HUD's styles are `@toheplay/game-ui/hud.css`.
export { createHaptics, HAPTIC_PATTERNS, type Haptic, type Haptics } from './haptics.ts';
export {
  bump,
  COUNT_MS,
  countUp,
  createHud,
  type Frames,
  formatCompact,
  formatScore,
  type Hud,
  type ScoreBoard,
  type Stat,
} from './hud.ts';
export { prefersReducedMotion } from './motion.ts';
export {
  createSound,
  noteFrequency,
  type Sound,
  type SoundName,
  type SoundOptions,
  type Tone,
  voice,
} from './sound.ts';
export { applyTheme, tokenColor } from './theme.ts';
