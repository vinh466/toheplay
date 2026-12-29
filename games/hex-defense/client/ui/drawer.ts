// The drawer with the settings: every line of the list, drawn from it. It is the browser's own dialog, so it holds the
// focus, closes with Esc and gives the focus back.
import { SETTING_IDS, SETTINGS } from '../settings/list.ts';
import type { Scope, Settings } from '../settings/store.ts';
import type { Copy } from './copy.ts';
import { button, el, write } from './dom.ts';

export interface Drawer {
  /** The dialog, to be put in the page. */
  readonly element: HTMLElement;
  readonly isOpen: boolean;
  open(): void;
}

export interface DrawerAsks {
  /** A setting has another value. */
  changed(): void;
  /** It was opened or closed. */
  turned(): void;
}

export function createDrawer(copy: Copy, settings: Settings, asks: DrawerAsks): Drawer {
  const words = copy.settings;
  const element = el('dialog', 'drawer');
  element.setAttribute('aria-labelledby', 'drawer-title');
  const title = el('h2', '', words.title);
  title.id = 'drawer-title';
  const head = el('div', 'head');
  const shut = button('', () => element.close(), copy.close);
  head.append(title, shut);

  /** One of several, as buttons side by side: the browser's own radio buttons, so arrows and screen readers work. */
  function choice(name: string, label: string, options: readonly (readonly [value: string, word: string])[]) {
    const box = el('fieldset');
    const legend = el('legend', '', label);
    const row = el('div', 'options');
    const inputs = options.map(([value, word]) => {
      const input = el('input');
      input.type = 'radio';
      input.name = name;
      input.value = value;
      const option = el('label');
      option.append(input, el('span', '', word));
      row.append(option);
      return input;
    });
    box.append(legend, row);
    const show = (value: string) => {
      for (const input of inputs) input.checked = input.value === value;
    };
    // Not `change`: the option that is lit already must be taken too, for another scope. An arrow key also clicks; a
    // space on the lit one does not.
    const onChoose = (take: (value: string) => void) => {
      for (const input of inputs) {
        input.addEventListener('click', () => take(input.value));
        input.addEventListener('keydown', (event) => {
          if (event.key === ' ' && input.checked) take(input.value);
        });
      }
    };
    return { box, legend, show, onChoose };
  }

  let scope: Scope = 'all';
  const where = choice('scope', words.scope, [
    ['all', words.all],
    ['map', words.map],
  ]);
  where.onChoose((value) => {
    scope = value === 'map' ? 'map' : 'all';
  });

  const lines = SETTING_IDS.map((id) => {
    const { name, about, options } = words.list[id];
    const words_: Readonly<Record<string, string>> = options;
    const line = choice(
      id,
      name,
      SETTINGS[id].options.map((option) => [option, words_[option] ?? option]),
    );
    const own = el('small');
    line.legend.append(' ', own);
    const more = el('p', '', about);
    more.id = `about-${id}`;
    line.box.setAttribute('aria-describedby', more.id);
    line.box.append(more);
    line.onChoose((value) => {
      settings.choose(id, value, scope);
      show();
      asks.changed();
    });
    return { id, own, line };
  });

  const back = button(
    'wide',
    () => {
      settings.reset();
      show();
      // This button is off now, and an element that is off holds no focus.
      shut.focus();
      asks.changed();
    },
    words.back,
  );
  const reach = el('p', '', words.reach);
  reach.id = 'about-back';
  back.setAttribute('aria-describedby', reach.id);

  function show(): void {
    where.show(scope);
    for (const { id, own, line } of lines) {
      line.show(settings.get(id));
      write(own, settings.isOwn(id) ? words.map : '');
    }
    back.disabled = !settings.changed;
  }

  element.append(head, where.box, ...lines.map(({ line }) => line.box), back, reach);
  element.addEventListener('close', asks.turned);
  // A touch beside it closes it too: one that begins and ends there, on the dialog itself and not on something in it.
  const isBeside = (event: MouseEvent): boolean => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    return event.target === element && (x < left || x > right || y < top || y > bottom);
  };
  let began = false;
  element.addEventListener('pointerdown', (event) => {
    began = isBeside(event);
  });
  element.addEventListener('click', (event) => {
    if (began && isBeside(event)) element.close();
    began = false;
  });

  return {
    element,
    get isOpen() {
      return element.open;
    },
    open() {
      if (element.open) return;
      scope = 'all';
      show();
      element.showModal();
      asks.turned();
    },
  };
}
