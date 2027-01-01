# @toheplay/game-ui

The game kit (REQ-GAMES-009): what every game uses, with no framework and no engine. It stands on `@toheplay/rules`,
for the seeded PRNG, and its shell on `@toheplay/game-sdk`. Packet:
[game-ui](../../docs/plans/p3-mvp/packets/game-ui.md).

```ts
import '@toheplay/ui/tokens.css';
import '@toheplay/game-ui/hud.css';
import { applyTheme, createHaptics, createHud, createSound } from '@toheplay/game-ui';
import { createLoop, createStage, createTweens, effectsRandom } from '@toheplay/game-ui/canvas';

const session = await connect({ manifest });
const sound = createSound({ muted: session.muted });
const haptics = createHaptics({ enabled: !session.muted });
applyTheme(session.theme);
session.onSettings(({ theme, muted }) => {
  applyTheme(theme);
  sound.setMuted(muted);
  haptics.setEnabled(!muted);
});

const board = createHud({ parent: document.body }).score({ score: 'Điểm', best: 'Kỷ lục' });
// The canvas takes its size from CSS, with no border or padding, and `touch-action: none`.
const stage = createStage(document.querySelector('canvas')!);
const random = effectsRandom(session.seed); // the effects' own stream: never the rules' generator
const loop = createLoop((dt, time) => {
  tweens.update(time);
  stage.clear();
  // draw
});
// On the loop's play time, so a pause does not end the tweens under way.
const tweens = createTweens(() => loop.time);
session.onPause(() => loop.stop());
session.onResume(() => loop.start());
loop.start();
```

- **`.`:** `createHud` (stats that count up, score and best), `createSound` (eight synthesised sounds, and a game's own), `createHaptics`,
  `applyTheme` and `tokenColor`, `prefersReducedMotion`.
- **`./canvas`:** `createLoop`, `createTweens` and `ease`, `createStage`, `createTextureCache` and `roundedRect`,
  `cellAt` and `onPointer`, `createParticles`, `createShake`, `effectsRandom`.
- **A game's own sounds** are files it names; the kit fetches them after the first tap, never while muted:

  ```ts
  const sound = createSound({
    muted: session.muted,
    recordings: {
      shot: { takes: [new URL('./shot-1.mp3', import.meta.url), new URL('./shot-2.mp3', import.meta.url)] },
      // Many short ones in one file are one request. Vite would put a file below 4 kB into the script.
      hit: { takes: [{ file: new URL('./all.mp3', import.meta.url), from: 0.1, lasts: 0.3 }] },
    },
    loops: { day: { file: new URL('./day.mp3', import.meta.url), lasts: 44.31 } },
  });
  sound.load(['shot']);
  sound.playRecorded('shot');
  sound.setMusic('day'); // fades from the last one
  sound.setVolume('music', 0.6);
  session.onPause(() => sound.setPaused(true)); // and when the page is hidden
  ```

  Take MP3: not every browser decodes M4A or Opus. A loop's file must go on after its end with its own beginning for
  `2 * LEAD_S` seconds, or there is a gap where a browser puts silence first.
- **Tweens** resolve `true` when they end and `false` when `cancelAll` ends them, so a sequence can stop:
  `if (!(await tweens.add(slide))) return;`.
- **Pictures** are drawn with `textures.draw(ctx, key, x, y, w, h, paint)`: `paint` runs when the picture is not
  kept, so one dropped from the cache comes back. Put everything it depends on (value, theme, size) in the key.
- **`./hud.css`:** the HUD on the look's tokens.
- **`./shell` and `./soft.css`:** all of a small game that is not the game (the hub, the whole screen, menu, pause, sound,
  saves, the card at the end), and a soft look by day and by night from one number, `--hue`. `templates/game` shows both;
  [the recipe](../../docs/guides/recipes/a-new-game.md) begins with them. A game that wants more of its own goes without.

Players who prefer reduced motion get no count-up, particles, shake or bump, read from the system unless a game says
otherwise. A muted game leaves the audio alone, since on iOS starting Web Audio pauses the player's own music.
