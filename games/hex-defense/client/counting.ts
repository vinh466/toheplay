// What is counted aloud: the damage over the enemies (scene/numbers.ts), and what one's towers did (hud/figures.ts). All
// of it comes after the first picture (counted.ts); until then, and without it, the game goes on and nothing is counted.
import type { GameEvent } from '../rules/game.ts';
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
  /** This scene is on the glass from now on. */
  join(scene: LevelScene): void;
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
  let scene: LevelScene | undefined;
  return {
    async load() {
      try {
        const { createCounted } = await import('./counted.ts');
        counted = createCounted(needs);
        if (scene) counted.join(scene);
        needs.changed();
        await counted.load();
      } catch (error) {
        console.warn('Thủ Thành does not count:', error);
      }
    },
    join(next) {
      scene = next;
      counted?.join(next);
    },
    hear: (events) => counted?.hear(events),
    heed: () => counted?.heed(),
    with: (things) => counted?.with(things) ?? things,
    press: (id) => counted?.press(id),
  };
}
