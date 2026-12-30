// The small parts all panels are made of: a field for a whole number, a row of choices, a card with a title.
import { el } from '../../client/ui/dom.ts';
import type { Document } from '../draft/document.ts';
import type { Said } from '../draft/faults.ts';
import { rangeOf } from '../draft/limits.ts';
import type { Actions, Model } from './model.ts';

/** Shows itself anew from the model. */
export interface Field {
  readonly element: HTMLElement;
  show(model: Model): void;
}

/**
 * A whole number of the level. What is typed counts at once if it is one, also one out of its range: that is a fault,
 * and is said at the field. Leaving it closes the step for undoing, and puts back what is no number.
 */
export function numberField(
  path: string,
  label: string,
  read: (document: Document) => number,
  change: (document: Document, value: number) => Document,
  { edit, settle }: Pick<Actions, 'edit' | 'settle'>,
): Field {
  const element = el('label', 'field');
  const input = el('input');
  input.inputMode = 'numeric';
  input.autocomplete = 'off';
  input.dataset.path = path;
  const range = rangeOf(path);
  if (range) input.title = `${label}: ${range.least} – ${range.most}`;
  element.append(el('span', '', label), input);
  let now = 0;
  input.addEventListener('input', () => {
    const text = input.value.trim();
    if (!/^-?\d{1,9}$/.test(text)) return;
    edit((document) => change(document, Number(text)), path);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
    const by = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    edit((document) => change(document, now + by), path);
    input.value = String(now);
  });
  input.addEventListener('blur', () => {
    settle();
    input.value = String(now);
  });
  return {
    element,
    show({ document }) {
      now = read(document);
      if (input !== input.ownerDocument.activeElement) input.value = String(now);
    },
  };
}

/** One of a few, side by side. */
export function choices<Value extends string | number>(
  label: string,
  options: readonly (readonly [value: Value, text: string])[],
  read: (model: Model) => Value,
  choose: (value: Value) => void,
): Field {
  const element = el('div', 'choices');
  element.setAttribute('role', 'radiogroup');
  element.setAttribute('aria-label', label);
  const buttons = options.map(([value, text]) => {
    const one = el('button', '', text);
    one.type = 'button';
    one.setAttribute('role', 'radio');
    one.addEventListener('click', () => choose(value));
    element.append(one);
    return { value, one };
  });
  return {
    element,
    show(model) {
      const now = read(model);
      for (const { value, one } of buttons) one.setAttribute('aria-checked', String(value === now));
    },
  };
}

export function options<Value extends string | number>(
  label: string,
  list: readonly (readonly [value: Value, text: string])[],
): HTMLSelectElement {
  const select = el('select');
  select.setAttribute('aria-label', label);
  select.title = label;
  select.append(
    ...list.map(([value, text]) => {
      const option = el('option', '', text);
      option.value = String(value);
      return option;
    }),
  );
  return select;
}

export function card(title: string, ...content: readonly (Node | string)[]): HTMLElement {
  const element = el('section', 'card');
  element.append(el('h2', '', title), ...content);
  return element;
}

/** Marks every field whose value is wrong, with the words beside it. */
export function markFields(root: HTMLElement, faults: readonly Said[]): void {
  const wrong = new Map(
    faults.flatMap((fault) => (fault.path === undefined ? [] : [[fault.path, fault.text] as const])),
  );
  for (const field of root.querySelectorAll<HTMLElement>('[data-path]')) {
    const text = wrong.get(field.dataset.path ?? '');
    const holder = field.closest<HTMLElement>('.field, .row') ?? field;
    const known = holder.nextElementSibling;
    const line =
      known?.classList.contains('said') && known.getAttribute('data-for') === field.dataset.path ? known : undefined;
    if (text === undefined) {
      field.removeAttribute('aria-invalid');
      line?.remove();
      continue;
    }
    field.setAttribute('aria-invalid', 'true');
    if (line) {
      if (line.textContent !== text) line.textContent = text;
      continue;
    }
    const said = el('p', 'said', text);
    said.dataset.for = field.dataset.path;
    holder.after(said);
  }
}
