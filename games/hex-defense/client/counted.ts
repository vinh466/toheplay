// All that counting.ts passes on, once it has come: it feeds the numbers over the enemies and the figures in the HUD
// with what each step did, makes the first only for who wants them, and gives them back when they are turned off.
import type { State } from '../rules/game.ts';
import type { Counting, CountingOf } from './counting.ts';
import { FAMILY } from './hud/brush.ts';
import { createFigures } from './hud/figures.ts';
import type { Numbers } from './scene/numbers.ts';
import type { LevelScene } from './scene/scene.ts';

export function createCounted({ settings, calm, copy, me, hud, play, go, changed }: CountingOf): Counting {
  let scene: LevelScene | undefined;
  let of: State | undefined;
  let numbers: Numbers | undefined;
  /** The last wave when they were asked for. */
  let asked = 0;
  // A finger leaves its last button lit in some browsers, so there only a finger that is down counts.
  const held = matchMedia('(hover: hover)').matches ? ':is(:hover, :active, :focus-visible)' : ':active';
  const isHeld = () => hud.element.querySelector(`[id^="tower-"]${held}`) !== null;
  const figures = createFigures({ me, copy, isHeld });

  async function heed(): Promise<void> {
    if (settings.get('numbers') === 'off') {
      scene?.lay(undefined);
      numbers?.dispose();
      numbers = undefined;
      return;
    }
    if (numbers) return;
    asked = play().state.wave;
    try {
      const { createNumbers } = await import('./scene/numbers.ts');
      // It may have been turned off, or made, meanwhile.
      if (numbers || settings.get('numbers') === 'off') return;
      numbers = createNumbers({ family: FAMILY, calm });
      scene?.lay(numbers);
    } catch (error) {
      console.warn('Hex Defense shows no damage:', error);
    }
  }

  return {
    load: heed,
    join(next, state) {
      // The models of this game may only have come. What was dealt on another land has no place on this one.
      if (state !== of) numbers?.clear();
      [scene, of] = [next, state];
      if (numbers) next.lay(numbers);
    },
    hear(events) {
      const { level, scene, state } = play();
      const how = settings.get('numbers');
      // They did not come. As in counting.ts: once more with each wave.
      if (how !== 'off' && !numbers && asked !== state.wave) void heed();
      // From far away nobody could read them all, but that one fell is worth knowing.
      if (how !== 'off') numbers?.hear(events, scene.view.isFar ? 'falls' : how, level.map, scene.onScreen);
      figures.hear(state);
    },
    heed: () => void heed(),
    with(things) {
      const { state, acting } = play();
      return figures.with(things, state, settings.get('meter'), acting.chosen);
    },
    press(id) {
      const to = figures.press(id);
      if (to === 'folded') changed();
      else if (to) go(to);
    },
  };
}
