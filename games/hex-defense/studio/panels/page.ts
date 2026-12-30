// The page around the land: which panel is where, the tabs at the right, the colours, and the keys.
import { SKINS } from '../../client/hud/skins.ts';
import { el } from '../../client/ui/dom.ts';
import type { Said } from '../draft/faults.ts';
import { createBar } from './bar.ts';
import { markFields } from './fields.ts';
import { createFound, createLooks } from './found.ts';
import { createLevels } from './levels.ts';
import { createMachines } from './machines.ts';
import type { Actions, Model, Panel, Tool } from './model.ts';
import { createSettings } from './settings.ts';
import { createTools } from './tools.ts';
import { createWaves } from './waves.ts';
import { WORDS } from './words.ts';

export interface Page {
  show(model: Model): void;
  /** Puts the land into the middle. */
  hold(stage: { readonly element: HTMLElement; zoom(by: number): void; showWhole(): void }): void;
  /** Leads to the field of a value that is wrong. */
  lead(fault: Said): void;
}

export function createPage(root: HTMLElement, on: Actions & { clear(): void }, talk: HTMLElement): Page {
  for (const [name, value] of Object.entries(colours())) document.documentElement.style.setProperty(name, value);
  const [bar, waves, machines] = [createBar(on), createWaves(on), createMachines(on)];
  const lefts = [createLevels(on), createTools(on), createSettings(on)];
  const found = createFound(on);
  let panels: readonly Panel[] = [bar, ...lefts, waves, machines, found];

  const left = el('aside', 'side left');
  left.append(...lefts.map((panel) => panel.element));
  const middle = el('div', 'middle');
  const right = el('aside', 'side right');
  const tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'tablist');
  const pages = [
    { panel: waves, name: WORDS.waves },
    { panel: machines, name: WORDS.machines },
  ].map(({ panel, name }) => {
    const tab = el('button', 'tab', name);
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.addEventListener('click', () => turnTo(panel));
    tabs.append(tab);
    return { panel, tab };
  });
  function turnTo(panel: Panel): void {
    for (const page of pages) {
      page.tab.setAttribute('aria-selected', String(page.panel === panel));
      page.panel.element.hidden = page.panel !== panel;
    }
  }
  turnTo(waves);
  // Only this scrolls, so nothing is seen above the tabs or between them and what is below.
  const below = el('div', 'below');
  below.append(waves.element, machines.element);
  right.append(tabs, below);
  root.replaceChildren(bar.element, left, middle, right, talk);
  addEventListener('keydown', (event) => press(event, on));

  return {
    show(model) {
      for (const panel of panels) panel.show(model);
      markFields(root, model.faults);
    },
    hold(stage) {
      const looks = createLooks(on, stage);
      panels = [...panels, looks];
      middle.replaceChildren(stage.element, found.element, looks.element);
    },
    lead({ path }) {
      const field = path === undefined ? null : root.querySelector<HTMLElement>(`[data-path="${path}"]`);
      if (!field) return;
      for (const { panel } of pages) if (panel.element.contains(field)) turnTo(panel);
      field.scrollIntoView({ block: 'center' });
      field.focus();
    },
  };
}

const TOOLS: readonly Tool[] = ['hand', 'land', 'cover', 'ways', 'rivers'];

function press(event: KeyboardEvent, on: Actions & { clear(): void }): void {
  // The game of a try has keys of its own.
  if (document.querySelector('dialog[open]')) return;
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && !event.altKey) {
    const isRedo = key === 'y' || (key === 'z' && event.shiftKey);
    if (!isRedo && key !== 'z') return;
    event.preventDefault();
    // A field that is written in shows what is typed, and not what is so.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    if (isRedo) on.redo();
    else on.undo();
    return;
  }
  if (event.target instanceof Element && event.target.closest('input, select')) return;
  const tool = TOOLS[Number(key) - 1];
  if (tool) on.choose(tool);
  else if (key === 'escape') on.clear();
}

/** The game's own colours, for the styles. */
function colours(): Record<string, string> {
  const { stuffs, soft, gold, bad, good, track } = SKINS.milk;
  const { plate, tile, next, off } = stuffs;
  return {
    '--plate': plate.face,
    '--plate-low': plate.low,
    '--ink': plate.ink,
    '--tile': tile.face,
    '--tile-low': tile.low,
    '--on-tile': tile.ink,
    '--next': next.face,
    '--next-low': next.low,
    '--on-next': next.ink,
    '--off': off.face,
    '--on-off': off.ink,
    '--soft': soft,
    '--gold': gold,
    '--bad': bad,
    '--good': good,
    '--track': track,
  };
}
