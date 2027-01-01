// The game on the screen: it draws the state and turns touches into moves. All that is decided is in rules/.
import { el, type Playing, type Shell } from '@toheplay/game-ui/shell';
import { isWon, type Move, reach, restore, rules, type State, sideOf } from '../rules/index.ts';
import { WORDS } from './words.ts';

export function play(shell: Shell): Playing {
  const words = WORDS[shell.locale];
  let state: State = restore(shell.session.lastSave) ?? rules.init(shell.session.seed);
  let lamps: HTMLButtonElement[] = [];

  /** A new board: its elements are made once, then only their state changes. */
  const build = () => {
    const side = sideOf(state.round);
    lamps = state.lit.map((_, at) => {
      const lamp = el('button', 'lamp');
      lamp.type = 'button';
      lamp.id = `lamp-${at}`;
      lamp.setAttribute('aria-label', words.lamp(Math.floor(at / side) + 1, (at % side) + 1));
      lamp.addEventListener('click', () => touch(at));
      return lamp;
    });
    const board = el('div', 'board', ...lamps);
    board.style.setProperty('--side', String(side));
    shell.stage.replaceChildren(board);
    shell.setPlace(words.place(state.round));
    draw();
  };

  const draw = (from?: number) => {
    const first = from === undefined ? [] : reach(from, sideOf(state.round));
    for (const [at, lamp] of lamps.entries()) {
      // The one under the finger first, then those beside it: light goes outwards.
      lamp.style.transitionDelay = first.indexOf(at) > 0 ? '60ms' : '0ms';
      lamp.setAttribute('aria-pressed', String(state.lit[at]));
    }
    const dark = state.lit.filter((on) => !on).length;
    shell.say(dark === 0 ? '' : words.left(dark));
  };

  const move = (next: Move) => {
    state = rules.apply(state, next);
    shell.save({ ...state });
  };

  const touch = (at: number) => {
    if (isWon(state)) return;
    move({ type: 'touch', lamp: at });
    draw(at);
    if (isWon(state)) won();
    else {
      shell.sound.play(state.lit[at] ? 'pop' : 'drop');
      shell.haptics.play('tap');
    }
  };

  const won = () => {
    shell.sound.play('fanfare');
    shell.haptics.play('success');
    shell.finish({
      title: words.won,
      text: words.wonIn(state.touches),
      next: words.next,
      onNext: () => {
        move({ type: 'next' });
        shell.turn(build);
      },
    });
  };

  build();
  // Left with a finished board: the card is still to be answered.
  if (isWon(state)) won();

  return {
    again: () => {
      state = rules.init(state.rng);
      shell.save({ ...state });
      shell.turn(build);
    },
  };
}
