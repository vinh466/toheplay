// What is counted aloud: the damage over the enemies (scene/numbers.ts), and what one's towers did (hud/figures.ts). All
// of it comes after the first picture (counted.ts); until then, and without it, the game goes on and nothing is counted.
import type { GameEvent, State } from '../rules/game.ts';
import type { Hex } from '../rules/hex.ts';
import type { Hud } from './hud/hud.ts';
import type { Thing } from './hud/what.ts';
import type { Play } from './play.ts';
import type { LevelScene } from './scene/scene.ts';
import type { Settings } from './settings/store.ts';
import type { Copy } from './ui/copy.ts';

export interface Counting {
  /** Asks for what the settings ask for. */
  load(): Promise<void>;
  /** This scene is on the glass from now on, and shows this game. */
  join(scene: LevelScene, of: State): void;
  /** What a step did. */
  hear(events: readonly GameEvent[]): void;
  /** Something was set. */
  heed(): void;
  /** What is on the glass while one plays, with the figures there are. */
  with(things: readonly Thing[]): readonly Thing[];
  /** A button was pressed; it may be one of the figures'. */
  press(id: string): void;
}

export interface CountingOf {
  readonly settings: Settings;
  readonly calm: boolean;
  readonly copy: Copy;
  readonly me: number;
  readonly hud: Pick<Hud, 'element'>;
  play(): Play;
  /** To this tower. */
  go(tower: Hex): void;
  changed(): void;
}

export function createCounting(needs: CountingOf): Counting {
  let counted: Counting | undefined;
  let shown: Parameters<Counting['join']> | undefined;
  /** It did not come, and this was the last wave then. */
  let missed: number | undefined;

  async function load(): Promise<void> {
    missed = undefined;
    try {
      const { createCounted } = await import('./counted.ts');
      counted = createCounted(needs);
      if (shown) counted.join(...shown);
      needs.changed();
      await counted.load();
    } catch (error) {
      console.warn('Hex Defense does not count:', error);
      missed = needs.play().state.wave;
    }
  }

  return {
    load,
    join(...next) {
      shown = next;
      counted?.join(...next);
    },
    hear(events) {
      counted?.hear(events);
      // Once with each wave, for a network that was gone only for a moment.
      if (missed !== undefined && missed !== needs.play().state.wave) void load();
    },
    heed: () => counted?.heed(),
    with: (things) => counted?.with(things) ?? things,
    press: (id) => counted?.press(id),
  };
}
