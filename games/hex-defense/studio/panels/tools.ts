// What one draws with: the brushes for land and cover, the lists of roads and rivers.
import { button, el, icon } from '../../client/ui/dom.ts';
import { gatesOf } from '../draft/document.ts';
import { type LineKind, removeLine } from '../draft/points.ts';
import { choices } from './fields.ts';
import type { Actions, CoverMark, Model, Panel, Tool } from './model.ts';
import { WORDS } from './words.ts';

const ICONS: Readonly<Record<Tool, string>> = {
  hand: 'M4 12h16M12 4v16M4 12l3-3M4 12l3 3M20 12l-3-3M20 12l-3 3M12 4L9 7M12 4l3 3M12 20l-3-3M12 20l3-3',
  land: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  cover: 'M12 3l5.5 8h-3l4 6h-13l4-6h-3zM12 17v4',
  ways: 'M7 21c0-6 10-6 10-10 0-4-8-3-8-8',
  rivers: 'M3 8c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0',
};
const TOOLS = Object.keys(ICONS) as Tool[];
const HEIGHTS = [' ', '0', '1', '2', '3', '4'] as const;
const COVERS: readonly CoverMark[] = ['t', 'o', '.', ' '];

export function createTools(on: Actions): Panel {
  const element = el('section', 'card tools');
  const row = el('div', 'toolbar');
  row.setAttribute('role', 'radiogroup');
  row.setAttribute('aria-label', 'Cọ');
  const buttons = TOOLS.map((tool, i) => {
    const one = button('tool', () => on.choose(tool));
    one.append(icon(ICONS[tool]), el('span', '', WORDS.tools[tool]));
    one.setAttribute('role', 'radio');
    one.dataset.tool = tool;
    one.title = `${WORDS.tools[tool]} (${i + 1})`;
    row.append(one);
    return { tool, one };
  });
  const hint = el('p', 'hint');

  const height = choices<string>(
    WORDS.height,
    HEIGHTS.map((mark) => [mark, mark === ' ' ? WORDS.sea : mark]),
    ({ brushes }) => brushes.height,
    (mark) => on.brush({ height: mark }),
  );
  const cover = choices<CoverMark>(
    WORDS.tools.cover,
    COVERS.map((mark) => [mark, WORDS.cover[mark]]),
    ({ brushes }) => brushes.cover,
    (mark) => on.brush({ cover: mark }),
  );
  const size = choices<number>(
    WORDS.size,
    [0, 1, 2, 3].map((rings) => [rings, String(rings * 2 + 1)]),
    ({ brushes }) => brushes.size,
    (rings) => on.brush({ size: rings }),
  );
  const sized = el('div', 'labelled');
  sized.append(el('span', '', WORDS.size), size.element);
  const lines = el('div', 'lines');
  element.append(row, hint, height.element, cover.element, sized, lines);
  let shown = '';

  function linesOf({ document: { sketch }, tool, line, pin, pending }: Model): Node[] {
    const isRoad = tool === 'ways';
    const kind: LineKind = isRoad ? 'ways' : 'rivers';
    const gates = gatesOf(sketch).map((gate) => gate.join());
    const rows = (sketch[kind] ?? []).map((points, i) => {
      const at = el('div', 'row');
      const gate = gates.indexOf((points[0] ?? []).join()) + 1;
      const name = isRoad ? WORDS.way(i + 1, gate) : WORDS.river(i + 1);
      const pick = button('pick', () => on.chooseLine(kind, i));
      pick.append(el('span', '', name), el('small', '', WORDS.points(points.length)));
      if (!pending && line?.kind === kind && line.index === i) pick.setAttribute('aria-current', 'true');
      const gone = button('small', () => on.edit((document) => removeLine(document, kind, i)), WORDS.remove);
      gone.setAttribute('aria-label', `${WORDS.remove} ${name}`);
      at.append(pick, gone);
      return at;
    });
    const chosen = line?.kind === kind ? sketch[kind]?.[line.index] : undefined;
    const waits =
      pending && (pending.kind === 'rivers' ? WORDS.setSpring : pending.from ? WORDS.setNext : WORDS.setGate);
    const [from] = chosen ?? [];
    return [
      ...rows,
      ...(waits ? [el('p', 'waits', waits)] : []),
      button('soft', () => on.begin({ kind }), isRoad ? WORDS.newGate : WORDS.newRiver),
      ...(isRoad && from ? [button('soft', () => on.begin({ kind, from }), WORDS.another)] : []),
      ...(pin && pin.kind === kind ? [button('soft', on.removePin, WORDS.removePin)] : []),
    ];
  }

  return {
    element,
    show(model) {
      const { tool } = model;
      for (const { tool: its, one } of buttons) one.setAttribute('aria-checked', String(its === tool));
      hint.textContent = WORDS.hints[tool];
      height.element.hidden = tool !== 'land';
      cover.element.hidden = tool !== 'cover';
      sized.hidden = tool !== 'land' && tool !== 'cover';
      lines.hidden = tool !== 'ways' && tool !== 'rivers';
      for (const field of [height, cover, size]) field.show(model);
      if (lines.hidden) return;
      const next = JSON.stringify([
        tool,
        model.document.sketch.ways,
        model.document.sketch.rivers,
        model.line,
        model.pin,
        model.pending,
      ]);
      if (next !== shown) lines.replaceChildren(...linesOf(model));
      shown = next;
    },
  };
}
