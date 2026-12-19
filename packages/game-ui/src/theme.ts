// The hub's theme in a game (ADR-0013): `applyTheme` sets `data-theme` on the root, which @toheplay/ui/tokens.css
// reads, so the look's custom properties follow the session and not only the device. A game calls it with
// `session.theme`, then on each `onSettings`. Canvas drawing reads the same
// values with `tokenColor`.
/** Sets the theme on `root` (the document's by default): the tokens and `color-scheme` follow it. */
export function applyTheme(theme: 'light' | 'dark', root: HTMLElement = document.documentElement): void {
  root.dataset.theme = theme;
}

/** A look token's value now, such as `tokenColor('ink')` for `--tohe-ink`; `fallback` when it is not set. */
export function tokenColor(name: string, fallback = '#000000', root: Element = document.documentElement): string {
  const value = getComputedStyle(root).getPropertyValue(`--tohe-${name}`).trim();
  return value === '' ? fallback : value;
}
