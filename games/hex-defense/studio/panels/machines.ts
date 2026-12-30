// Machines play: how often each kind wins, in which wave they fall, and the search for the strength at which the
// ordinary one wins as often as wished.
import { button, el, write } from '../../client/ui/dom.ts';
import { wishOf, withPlay } from '../draft/document.ts';
import { GAMES, KINDS } from '../draft/finished.ts';
import type { Score } from '../work/playing.ts';
import { card, numberField } from './fields.ts';
import type { Actions, Panel } from './model.ts';
import { WORDS } from './words.ts';

export function createMachines(on: Actions): Panel {
  const element = el('div', 'machines');
  const wish = numberField(
    'draft.wish',
    WORDS.wish,
    wishOf,
    // A wish changes no game, so the rules it was made for stay.
    (document, value) => ({ ...document, sketch: { ...document.sketch, wish: value } }),
    on,
  );
  const strength = numberField(
    'play.strength',
    WORDS.strength,
    ({ play }) => play.strength,
    (document, value) => withPlay(document, { strength: value }),
    on,
  );
  const search = button('next', on.search, WORDS.search);
  const tryOut = button('next', on.tryOut, WORDS.tryOut);
  const progress = el('p', 'busy');
  progress.setAttribute('role', 'status');
  const stop = button('soft', on.stop, WORDS.stop);
  const results = el('div', 'results');
  element.append(
    card(WORDS.strength.split(':')[0] ?? '', wish.element, strength.element, search),
    card(WORDS.machines, tryOut, results),
    progress,
    stop,
  );
  let shown = '';

  /** One bar of how much was won, and under it a column for each wave in which games were lost. */
  function resultOf(name: string, wins: number, score: Score | undefined): HTMLElement {
    const box = el('div', 'result');
    const head = el('header');
    head.append(el('b', '', name), el('span', '', WORDS.winsOf(wins, GAMES)));
    const meter = el('div', 'meter');
    const bar = el('i');
    bar.style.width = `${(100 * wins) / GAMES}%`;
    meter.append(bar);
    box.append(head, meter);
    if (!score) return box;
    const most = Math.max(...score.fellAt);
    if (most === 0) {
      box.append(el('small', '', WORDS.neverFell));
      return box;
    }
    const columns = el('div', 'fell');
    columns.setAttribute('role', 'img');
    columns.setAttribute(
      'aria-label',
      `${WORDS.fell}: ${score.fellAt.flatMap((games, i) => (games > 0 ? [WORDS.fellAt(games, i + 1)] : [])).join('; ')}`,
    );
    for (const [i, games] of score.fellAt.entries()) {
      const column = el('div');
      column.title = WORDS.fellAt(games, i + 1);
      const mark = el('i');
      mark.style.height = `${(100 * games) / most}%`;
      column.append(el('b', '', games > 0 ? String(games) : ''), mark, el('small', '', String(i + 1)));
      columns.append(column);
    }
    box.append(el('small', '', WORDS.fell), columns);
    return box;
  }

  return {
    element,
    show(model) {
      const { machines, isReady, wins } = model;
      const { busy, scores, misses } = machines;
      wish.show(model);
      strength.show(model);
      search.disabled = !isReady || busy !== undefined;
      tryOut.disabled = !isReady || busy !== undefined;
      progress.hidden = stop.hidden = busy === undefined;
      if (busy)
        write(progress, `${busy.what === 'search' ? WORDS.searching : WORDS.trying}. ${WORDS.played(busy.played)}`);
      const next = JSON.stringify([wins, scores, misses]);
      if (next === shown) return;
      shown = next;
      if (!wins) {
        results.replaceChildren(el('p', 'hint', WORDS.notPlayed));
        return;
      }
      const said =
        misses.length > 0 ? misses.map((miss) => el('p', 'miss', WORDS.misses[miss])) : [el('p', 'met', WORDS.met)];
      results.replaceChildren(...KINDS.map((who) => resultOf(WORDS.who[who], wins[who], scores?.[who])), ...said);
    },
  };
}
