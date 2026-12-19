// The canvas kit (REQ-GAMES-009, Q-026): the slice of Phaser v1's two canvas games used, on a plain 2D canvas.
export { createLoop, type FrameClock, type Loop, MAX_STEP_S } from './loop.ts';
export { createParticles, MAX_PARTICLES, type Particle, type Particles } from './particles.ts';
export { cellAt, cellOrigin, type Grid, onPointer, type Point, type PointerHandlers } from './pointer.ts';
export { EFFECTS_SALT, effectsRandom } from './random.ts';
export { createShake, SHAKES, type Shake, type ShakeTier } from './shake.ts';
export { createStage, MAX_DPR, type Stage, type StageOptions } from './stage.ts';
export {
  createTextureCache,
  DEFAULT_TEXTURE_LIMIT,
  roundedRect,
  type TextureCache,
  type TextureOptions,
} from './textures.ts';
export { createTweens, type Easing, ease, type TweenSpec, type Tweens } from './tween.ts';
