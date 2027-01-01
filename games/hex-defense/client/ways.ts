// The ways between the screens, once what comes after the first picture is here (late.ts): the sea between the islands
// (voyage.ts), the cloud over what is built (veil.ts), and the land one may go to next, made while there is time for it.
import type { WebGLRenderer } from 'three';
import type { Level } from '../rules/level.ts';
import { islandsOf, isUnderWay, nextAfter, offerOf } from './campaign.ts';
import type { Hud } from './hud/hud.ts';
import { wordsOfTitle } from './hud/title.ts';
import type { Glass } from './hud/where.ts';
import type { Living } from './living.ts';
import type { Menus, MenusOf } from './menus.ts';
import type { Models } from './models.ts';
import type { Play } from './play.ts';
import { hourOf } from './scene/hours.ts';
import { needsLight, seekLight } from './scene/lightmap.ts';
import type { Pieces } from './scene/pieces.ts';
import { createVeil, type Veil } from './veil.ts';
import { createVoyage, type Voyage, type VoyageOf } from './voyage.ts';

export interface Ways {
  readonly voyage: Voyage;
  readonly veil: Veil;
  readonly cross: MenusOf['cross'];
  /** Another screen is open. Between the islands the sea has the picture. */
  turned(from: Menus['screen'], glass: Glass): void;
  /** Another screen is open, or another island is looked at: what may be next is made, and the title lives. */
  heed(): void;
  /** Before each picture of the land, so many milliseconds after the last. True: it must be drawn anew. */
  step(elapsed: number): boolean;
  /** The game on this land if it was made meanwhile, with the shapes there are now; any other is given back. */
  take(land: Level | undefined): Play | undefined;
}
export interface WaysOf extends Pick<VoyageOf, 'calm' | 'isDouble'>, Pick<MenusOf, 'now' | 'settings'> {
  readonly renderer: WebGLRenderer;
  readonly hud: Hud;
  /** What holds the picture of the land. */
  readonly ground: HTMLElement;
  readonly menus: Menus;
  readonly models: Pick<Models, 'pieces'>;
  /** The hub lets the game go on. */
  isAwake(): boolean;
  play(): Play;
  /** A new game on a land, beside the one that is played. */
  make(land: Level): Play;
  /** One waits for what is under the cloud; and then it is there. `here`: what is told of it, for who only hears it. */
  late(isLate: boolean, here: string): void;
}

export function createWays(of: WaysOf): Ways {
  const { renderer, calm, hud, menus, models, now, play, make } = of;
  /** The game on the next land, made while the cloud closes, and what of. */
  let made: { readonly play: Play; readonly pieces: Pieces } | undefined;
  /** The title has shown its land from high above since one last was on it. */
  let isFromAbove = menus.screen === 'title';

  const veil = createVeil({
    ...{ calm, picture: renderer.domElement, hud: hud.element },
    late(isLate) {
      const isle = menus.screen === 'islands' ? menus.things('')?.find(({ id }) => id === 'harbour') : undefined;
      of.late(isLate, isle?.says ?? '');
    },
  });
  // Over the land and the HUD.
  of.ground.parentElement?.append(veil.element);
  const voyage = createVoyage({
    ...{ renderer, calm, isFine: () => of.settings.get('picture') === 'fine', isDouble: of.isDouble, pick: menus.pick },
    ...{ pieces: () => models.pieces, over: hud.element },
    isAwake: () => of.isAwake() && !veil.isShut,
    meet(land) {
      const { level, state } = play();
      const { groups = [] } = land?.waves[0] ?? level.waves[state.wave] ?? {};
      // Who has no model yet comes as a plain shape, and need not come sooner.
      hud.meet(groups.map(({ enemy }) => enemy).filter((kind) => models.pieces.monsters[kind]));
    },
  });

  /** Nobody wants it any longer. */
  function giveBack(): void {
    made?.play.dispose();
    made = undefined;
  }
  function ahead(): Level | undefined {
    const { screen, picked } = menus;
    const { level, levels, lamps, state } = now();
    if (screen === 'islands') return levels[picked];
    if (screen === 'end') return nextAfter(levels, level.id);
    return screen === 'title' ? offerOf(levels, lamps, level, state).level : undefined;
  }

  function heed(): void {
    const land = ahead();
    voyage.lookAt(land === now().level ? undefined : land);
    const { screen } = menus;
    // Under a cloud that closes it goes once that is closed; one that opens has done so already. The settings lie over
    // what was there, which waits as it is.
    if (screen === 'title') living?.begin();
    else if (screen === 'play' && !veil.isShut) living?.leave(false);
  }

  let living: Living | undefined;
  if (!calm)
    import('./living.ts').then(
      ({ createLiving }) => {
        living = createLiving({ renderer, ground: of.ground, play });
        of.ground.after(living.element);
        heed();
      },
      // The title is as it was, only still.
      (error) => console.warn('Hex Defense has a title that stands still:', error),
    );

  return {
    voyage,
    veil,
    heed,
    turned(from, glass) {
      const { screen, picked } = menus;
      const { levels, lamps, state } = now();
      if (from === 'islands') voyage.close();
      if (screen === 'islands') {
        const shores = islandsOf(levels, lamps, state).map(({ level: land, isOpen }) => ({ land, isOpen }));
        voyage.open(shores, picked, glass);
      }
      if (screen === 'play') voyage.rest();
      const { view } = play().scene;
      if (screen === 'title' && from !== 'settings') view.showTitle(from === 'islands', wordsOfTitle(glass));
      // A new land is seen from high above first, and so is one that lay behind the title.
      const isAbove = isFromAbove || !isUnderWay(state);
      if (screen === 'play' && (from === 'islands' || from === 'end') && isAbove) view.goHome();
      isFromAbove = screen === 'title' || (isFromAbove && screen !== 'play');
      heed();
    },
    step(elapsed) {
      const { screen } = menus;
      const { levels, level } = now();
      // Away from the land there is time to make the islands one may go to next.
      const isDrawnOver = screen !== 'play' && voyage.makeReady(levels, levels.indexOf(level));
      const isLit = screen !== 'settings' && living?.step(elapsed);
      if (screen !== 'play') veil.prepare();
      return isDrawnOver || isLit === true;
    },
    cross(way, act, to) {
      const { level, hour } = play();
      veil.cross({
        way,
        // The cloud lies in the light of where one goes to, or of where one is.
        hour: to ? hourOf(to.look, 0) : (living?.hour ?? hour),
        at: way === 'down' ? voyage.middle() : undefined,
        make() {
          if (!to || to === level) return;
          giveBack();
          made = { play: make(to), pieces: models.pieces };
          const { scene, camera } = made.play.scene.parts;
          renderer.compile(scene, camera);
        },
        change: act,
        isQuiet: !to || to === level,
        shut() {
          if (menus.screen !== 'title' && menus.screen !== 'settings') living?.leave(true);
        },
        wait: to && needsLight(to) ? seekLight() : undefined,
      });
    },
    take(land) {
      if (made?.play.level !== land || made?.pieces !== models.pieces) giveBack();
      const next = made?.play;
      made = undefined;
      return next;
    },
  };
}
