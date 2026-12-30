// What can be opened: the levels of the game, what this browser alone keeps, and lands to begin from.
import { button, el } from '../../client/ui/dom.ts';
import type { Actions, Listed, Panel } from './model.ts';
import { WORDS } from './words.ts';

export function createLevels({ open, create, forget }: Actions): Panel {
  const element = el('details', 'card levels');
  const name = el('summary', '', WORDS.open);
  const list = el('div', 'list');
  element.append(name, button('soft', create, WORDS.create), list);
  // Built again only when what is in it is another, so it does not lose its place while one draws.
  let shown = '';

  const part = (title: string, all: readonly Listed[], now: string, canForget: boolean) => {
    if (all.length === 0) return [];
    const rows = all.map(({ key, name: called, isChanged }) => {
      const row = el('div', 'row');
      const one = button('pick', () => {
        element.open = false;
        open(key);
      });
      one.append(el('span', '', called), ...(isChanged ? [el('small', '', WORDS.changed)] : []));
      one.dataset.key = key;
      if (key === now) one.setAttribute('aria-current', 'true');
      row.append(one);
      if (canForget || isChanged) row.append(button('small', () => forget(key), WORDS.forget));
      return row;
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
