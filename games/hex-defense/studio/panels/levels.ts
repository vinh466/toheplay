// What can be opened: the levels of the game, what this browser alone keeps, and lands to begin from.
import { button, el } from '../../client/ui/dom.ts';
import type { Listed } from '../bench/lists.ts';
import { TROUBLES } from '../draft/faults.ts';
import type { Actions, Panel } from './model.ts';
import { WORDS } from './words.ts';

export function createLevels({ open, create, forget, exportDraft }: Actions): Panel {
  const element = el('details', 'card levels');
  const name = el('summary', '', WORDS.open);
  const list = el('div', 'list');
  element.append(name, button('soft', create, WORDS.create), list);
  // Built again only when what is in it is another, so it does not lose its place while one draws.
  let shown = '';

  const part = (title: string, all: readonly Listed[], now: string, canForget: boolean) => {
    if (all.length === 0) return [];
    const rows = all.flatMap(({ key, name: called, isChanged, isUnwon, trouble }) => {
      const row = el('div', 'row');
      const one = button('pick', () => {
        element.open = false;
        open(key);
      });
      const marks = [...(isChanged ? [WORDS.changed] : []), ...(isUnwon ? [WORDS.unwon] : [])];
      one.append(el('span', '', called), ...(marks.length > 0 ? [el('small', '', marks.join(', '))] : []));
      one.dataset.key = key;
      if (isUnwon) one.title = WORDS.unwonHint;
      if (key === now) one.setAttribute('aria-current', 'true');
      row.append(one);
      if (canForget || isChanged) row.append(button('small', () => forget(key), WORDS.forget));
      if (!trouble) return [row];
      // Not deleted and not opened: why, and how to take it along.
      const why = el('div', 'row why');
      why.append(
        el('small', '', `${WORDS.unreadable} ${TROUBLES[trouble]}`),
        button('small', () => exportDraft(key), WORDS.exportDraft),
      );
      return [row, why];
    });
    return [el('h3', '', title), ...rows];
  };
  return {
    element,
    show({ lists, key }) {
      const next = JSON.stringify([lists, key]);
      if (next === shown) return;
      shown = next;
      list.replaceChildren(
        ...part(WORDS.levels, lists.levels, key, false),
        ...part(WORDS.drafts, lists.drafts, key, true),
        ...part(WORDS.starts, lists.starts, key, false),
      );
    },
  };
}
