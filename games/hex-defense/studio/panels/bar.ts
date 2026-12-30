// The bar above: which level it is, undoing, what is still missing, and what one does with the level.
import { button, el, icon, write } from '../../client/ui/dom.ts';
import type { Finished } from '../draft/finished.ts';
import type { Actions, Panel } from './model.ts';
import { WORDS } from './words.ts';

const UNDO = 'M9 7L4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-3';
const REDO = 'M15 7l4.5 4.5L15 16M19 11.5h-9a5 5 0 0 0 0 10h3';
const YES = 'M5.5 12.5l4.3 4.5L18.5 7.5';
const NO = 'M12 6v7M12 17.5h.01';

export function createBar(on: Actions): Panel {
  const element = el('header', 'bar');
  const id = el('input');
  id.setAttribute('aria-label', WORDS.id);
  id.title = WORDS.idHint;
  id.autocomplete = 'off';
  id.spellcheck = false;
  id.dataset.path = 'id';
  id.addEventListener('input', () => on.edit((document) => ({ ...document, id: id.value.trim() }), 'id'));
  id.addEventListener('blur', on.settle);
  const named = el('label', 'field name');
  named.append(id);

  const pressed = (path: string, label: string, press: () => void) => {
    const one = button('tiny', press);
    one.append(icon(path));
    one.setAttribute('aria-label', label);
    one.title = label;
    return one;
  };
  const undo = pressed(UNDO, WORDS.undo, on.undo);
  const redo = pressed(REDO, WORDS.redo, on.redo);

  const checks = el('div', 'done');
  const chips = (['sound', 'played', 'won'] as const).map((what) => {
    const chip = el('span', 'chip');
    chip.dataset.check = what;
    checks.append(chip);
    return { what, chip };
  });
  const isDone = ({ isSound, isPlayed, isWon }: Finished) => ({ sound: isSound, played: isPlayed, won: isWon });
  const took = el('small', 'took');
  took.title = WORDS.tookLong;

  const file = el('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.hidden = true;
  file.addEventListener('change', () => {
    const [chosen] = file.files ?? [];
    if (chosen) on.openFile(chosen);
    // The same file can be opened again.
    file.value = '';
  });
  const open = button('soft', () => file.click(), WORDS.openFile);
  const exported = button('soft', on.exportFile, WORDS.exportFile);
  const play = button('soft', on.play, WORDS.play);
  const write_ = button('next', on.write, WORDS.write);
  element.append(named, undo, redo, checks, took, file, open, exported, play, write_);

  return {
    element,
    show({ document, isNamed, canUndo, canRedo, finished, isReady, machines, took: last }) {
      if (id !== id.ownerDocument.activeElement) id.value = document.id;
      id.readOnly = isNamed;
      undo.disabled = !canUndo;
      redo.disabled = !canRedo;
      const done = isDone(finished);
      for (const { what, chip } of chips) {
        const state = done[what] ? 'yes' : 'no';
        if (chip.dataset.state === state) continue;
        chip.dataset.state = state;
        chip.replaceChildren(icon(done[what] ? YES : NO), el('span', '', WORDS.checks[what]));
        chip.title = `${WORDS.checks[what]}: ${done[what] ? WORDS.has : WORDS.lacks}`;
      }
      write(took, last ? WORDS.took(Math.round(last.handed), Math.round(last.full)) : '');
      // What they find may be another strength than the one that would be won.
      play.disabled = !isReady || machines.busy !== undefined;
      play.title = machines.busy ? WORDS.playWaits : '';
      write_.disabled = !isReady || !finished.isPlayed || !finished.isWon;
    },
  };
}
