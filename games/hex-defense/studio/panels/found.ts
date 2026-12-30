// What is still wrong, over the land: how much, and what is not said on the land itself. Each line leads to its place, on
// the land or in a panel. And what the view offers: nearer, farther, all of it, and at which hour.
import { button, el, icon, write } from '../../client/ui/dom.ts';
import { HOURS } from '../../rules/level.ts';
import { areSaidThere, type Said } from '../draft/faults.ts';
import { choices } from './fields.ts';
import type { Actions, Panel } from './model.ts';
import { WORDS } from './words.ts';

/** More lines than this would cover the land; the first ones are enough to go on. */
const MOST = 6;

export function createFound({ show }: Pick<Actions, 'show'>): Panel {
  const element = el('section', 'found');
  element.setAttribute('role', 'status');
  let first: Said | undefined;
  const title = button('pick', () => first && show(first));
  title.title = WORDS.lead;
  const list = el('div', 'list');
  const below = el('small', '', WORDS.lastGood);
  element.append(title, below, list);
  let shown = '';
  return {
    element,
    show({ faults, hasLand }) {
      element.hidden = faults.length === 0;
      below.hidden = !hasLand;
      const next = JSON.stringify(faults);
      if (next === shown) return;
      shown = next;
      [first] = faults;
      write(title, WORDS.faults(faults.length));
      // What is said on the land is not said here again, so this covers as little of it as can be.
      const rest = areSaidThere(faults) ? faults.filter(({ at }) => !at) : faults;
      // Thirty cells with the same thing wrong are one line.
      const kinds = [...new Map(rest.map((fault) => [fault.text, fault])).values()];
      list.replaceChildren(...kinds.slice(0, MOST).map((fault) => button('pick', () => show(fault), fault.text)));
    },
  };
}

export function createLooks(
  { setHour }: Pick<Actions, 'setHour'>,
  view: { zoom(by: number): void; showWhole(): void },
): Panel {
  const element = el('div', 'looks');
  const look = (path: string, label: string, press: () => void) => {
    const one = button('tiny', press);
    one.append(icon(path));
    one.setAttribute('aria-label', label);
    one.title = label;
    return one;
  };
  const hour = choices(
    WORDS.scene,
    HOURS.map((one) => [one, WORDS.hours[one]] as const),
    (model) => model.hour,
    setHour,
  );
  element.append(
    hour.element,
    look('M12 5v14M5 12h14', WORDS.nearer, () => view.zoom(1.4)),
    look('M5 12h14', WORDS.farther, () => view.zoom(1 / 1.4)),
    look('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', WORDS.whole, view.showWhole),
  );
  return { element, show: hour.show };
}
