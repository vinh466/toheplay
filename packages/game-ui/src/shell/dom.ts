/** An element with a class and its children. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
}

/** A button; `main` for the one action to take. */
export function button(text: string, press: () => void, kind: 'main' | 'quiet' = 'quiet'): HTMLButtonElement {
  const made = el('button', `tohe-button is-${kind}`, text);
  made.type = 'button';
  made.addEventListener('click', press);
  return made;
}
