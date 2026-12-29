// The few things every part of the page needs to make and change elements.

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

export function button(className: string, onPress: () => void, ...content: (string | Node)[]): HTMLButtonElement {
  const element = el('button', className);
  element.type = 'button';
  element.append(...content);
  element.addEventListener('click', onPress);
  return element;
}

/** A picture of lines on a square of 24, in the colour of the words around it. */
export function icon(path: string): SVGSVGElement {
  const space = 'http://www.w3.org/2000/svg';
  const picture = document.createElementNS(space, 'svg');
  picture.setAttribute('viewBox', '0 0 24 24');
  picture.setAttribute('aria-hidden', 'true');
  const lines = document.createElementNS(space, 'path');
  lines.setAttribute('d', path);
  picture.append(lines);
  return picture;
}

/** Writes a text only when it differs: WebKit drops a click whose button changed between the press and the release. */
export function write(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}
