// What an agent may ask for, as it writes it (packet dev-form, V6). All steps are read before the first is done: a word
// written wrong at the end costs nothing.
export type Step =
  | { readonly verb: 'open'; readonly game: string }
  | { readonly verb: 'scene'; readonly game: string; readonly scene: string }
  | { readonly verb: 'tap'; readonly name: string }
  | { readonly verb: 'tap-at'; readonly x: number; readonly y: number }
  | { readonly verb: 'key'; readonly key: string }
  | { readonly verb: 'run'; readonly seconds: number }
  | { readonly verb: 'see' }
  | { readonly verb: 'shot'; readonly name: string }
  | { readonly verb: 'keep'; readonly scene: string }
  | { readonly verb: 'new' }
  | { readonly verb: 'close' };

export const USAGE = `usage: pnpm agent <dev | uat> <step>...     each step in quotes, done in turn

  open <game>          opens a game where its player left it; "open" alone opens the shelf
  scene <game>/<name>  opens a game with the save of games/<game>/scenes/<name>.json
  tap <name>           taps the button or link of this name, or of the first whose name has it
  tap <x>,<y>          taps a place, as a picture of "shot" counts
  key <key>            presses a key, such as ArrowLeft or Enter
  run <seconds>        lets the game go on; between two steps its time stands still
  see                  says every word on the screen
  shot [name]          saves a picture and says where
  keep <name>          writes the game's last save as a scene, and says how old it is
  new                  goes on as a new player without any save (dev only)
  close                closes the browser

  example: pnpm agent dev "scene hex-defense/giua-dot" "tap Chơi tiếp" "run 5" see shot`;

/** The agent's phone (browser.ts): a place beyond it is none. */
export const SCREEN = { width: 390, height: 780 } as const;
export const isOnScreen = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < SCREEN.width && y < SCREEN.height;

/**
 * How many seconds a step may take before it counts as one without an end, such as an endless loop in the game: several
 * times what the slowest of its kind took on a machine with three times the work it can do.
 */
export function limitOf(step: Step): number {
  if (step.verb === 'run') return 30 + 5 * step.seconds;
  // These build first, and wait for the game (screen.ts). Less than the two minutes after which an agent's shell gives up.
  return ['open', 'scene', 'new'].includes(step.verb) ? 75 : 30;
}

const NAME = /^[a-z0-9][a-z0-9-]*$/;
/** Longer than any wave; whoever wants more asks again. */
const LONGEST_RUN = 120;

const wrong = (text: string, why: string): never => {
  throw new Error(`"${text}": ${why}\n\n${USAGE}`);
};

export function readStep(text: string): Step {
  const [verb = '', ...words] = text.trim().split(/\s+/);
  const rest = words.join(' ');
  const named = (what: string): string =>
    NAME.test(rest) ? rest : wrong(text, `${what} is lower-case letters, digits and dashes`);
  const alone = <T extends Step>(step: T): T => (rest === '' ? step : wrong(text, `${verb} takes nothing`));
  switch (verb) {
    case 'open':
      return { verb, game: rest === '' ? '' : named('a game') };
    case 'scene': {
      const [game = '', scene = '', more] = rest.split('/');
      if (!NAME.test(game) || !NAME.test(scene) || more !== undefined) wrong(text, 'a scene is <game>/<name>');
      return { verb, game, scene };
    }
    case 'tap': {
      const place = /^(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)$/.exec(rest);
      if (place) {
        const [x, y] = [Number(place[1]), Number(place[2])];
        if (!isOnScreen(x, y)) wrong(text, `the screen is ${SCREEN.width} wide and ${SCREEN.height} high`);
        return { verb: 'tap-at', x, y };
      }
      return rest === '' ? wrong(text, 'tap what?') : { verb, name: rest };
    }
    case 'key':
      return rest === '' ? wrong(text, 'which key?') : { verb, key: rest };
    case 'run': {
      const seconds = Number(rest);
      if (!(seconds > 0 && seconds <= LONGEST_RUN)) wrong(text, `from 0 to ${LONGEST_RUN} seconds`);
      return { verb, seconds };
    }
    case 'see':
    case 'new':
    case 'close':
      return alone({ verb });
    case 'shot':
      return { verb, name: rest === '' ? '' : named('a picture') };
    case 'keep':
      return { verb, scene: named('a scene') };
    default:
      return wrong(text, 'no such step');
  }
}
