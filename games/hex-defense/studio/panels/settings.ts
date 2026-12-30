// How the tool draws, how the land is lit and dressed, and what one begins with.
import { copyFor } from '../../client/ui/copy.ts';
import { button, el } from '../../client/ui/dom.ts';
import { TOWERS, type TowerKind } from '../../content/units.ts';
import { HOURS, SEASONS } from '../../rules/level.ts';
import { type Document, type PlayData, type SketchData, withPlay, withSketch } from '../draft/document.ts';
import { card, choices, type Field, numberField, options } from './fields.ts';
import type { Actions, Panel } from './model.ts';
import { WORDS } from './words.ts';

const { towers: NAMES } = copyFor('vi');
const KINDS = Object.keys(TOWERS) as TowerKind[];

export function createSettings(on: Actions): Panel {
  const element = el('div', 'settings');
  const sketch = (name: 'woods' | 'clear' | 'bends' | 'seed', label: string) =>
    numberField(
      `draft.${name}`,
      label,
      (document) => document.sketch[name],
      (document, value) => withSketch(document, { [name]: value } as Partial<SketchData>),
      on,
    );
  const play = (name: 'gold' | 'lives', label: string) =>
    numberField(
      `play.${name}`,
      label,
      (document) => document.play[name],
      (document, value) => withPlay(document, { [name]: value } as Partial<PlayData>),
      on,
    );
  const drawn = [
    sketch('woods', `${WORDS.woods} %`),
    sketch('clear', WORDS.clear),
    sketch('bends', `${WORDS.bends} %`),
    sketch('seed', WORDS.seed),
  ];
  const begun = [play('gold', WORDS.gold), play('lives', WORDS.lives)];
  // Not by chance: a step further is as good, and undoing brings the last one back.
  const roll = button(
    'soft',
    () => on.edit((document) => withSketch(document, { seed: (document.sketch.seed + 1) % 1_000_000 })),
    WORDS.roll,
  );

  const check = (label: string, read: (document: Document) => boolean, set: (is: boolean) => void): Field => {
    const holder = el('label', 'check');
    const box = el('input');
    box.type = 'checkbox';
    box.addEventListener('change', () => set(box.checked));
    holder.append(box, el('span', '', label));
    return {
      element: holder,
      show: ({ document }) => {
        box.checked = read(document);
      },
    };
  };
  const bridges = check(
    WORDS.bridges,
    (document) => document.sketch.bridges,
    (is) => on.edit((document) => withSketch(document, { bridges: is })),
  );
  const towers = KINDS.map((kind) =>
    check(
      NAMES[kind],
      (document) => document.play.towers.includes(kind),
      (is) =>
        on.edit((document) =>
          withPlay(document, {
            towers: KINDS.filter((one) => (one === kind ? is : document.play.towers.includes(one))),
          }),
        ),
    ),
  );
  const opened = el('div', 'checks');
  opened.dataset.path = 'play.towers';
  opened.append(...towers.map((one) => one.element));

  const season = choices(
    WORDS.season,
    SEASONS.map((one) => [one, WORDS.seasons[one]] as const),
    ({ document }) => document.play.look.season,
    (one) => on.edit((document) => withPlay(document, { look: { ...document.play.look, season: one } })),
  );
  const hours = createHours(on);

  const grid = (fields: readonly Field[]) => {
    const holder = el('div', 'grid');
    holder.append(...fields.map((field) => field.element));
    return holder;
  };
  element.append(
    card(WORDS.drawing, grid(drawn), roll, bridges.element),
    card(WORDS.begin, grid(begun), el('h3', '', WORDS.towers), opened),
    card(WORDS.scene, season.element, hours.element),
  );
  return {
    element,
    show(model) {
      for (const field of [...drawn, ...begun, bridges, ...towers, season, hours]) field.show(model);
    },
  };
}

/** From which wave on it is which hour. */
function createHours(on: Actions): Field {
  const element = el('div', 'hours');
  let rows: Field[] = [];
  let shown = -1;
  const change = (make: (hours: PlayData['look']['hours']) => PlayData['look']['hours'], run?: string) =>
    on.edit(
      (document) => withPlay(document, { look: { ...document.play.look, hours: make(document.play.look.hours) } }),
      run,
    );

  function rowAt(i: number): Field {
    const row = el('div', 'row');
    const hour = options(
      WORDS.scene,
      HOURS.map((one) => [one, WORDS.hours[one]] as const),
    );
    hour.addEventListener('change', () => {
      const next = HOURS.find((one) => one === hour.value) ?? 'day';
      change((hours) => hours.map((one, k) => (k === i ? { ...one, hour: next } : one)));
    });
    // People count waves from one; the file from none.
    const from = numberField(
      `play.look.hours.${i}.from`,
      WORDS.fromWave,
      ({ play }) => (play.look.hours[i]?.from ?? 0) + 1,
      (document, value) => {
        const { look } = document.play;
        const next = look.hours.map((one, k) => (k === i ? { ...one, from: value - 1 } : one));
        return withPlay(document, { look: { ...look, hours: next } });
      },
      on,
    );
    row.append(hour, from.element);
    if (i > 0) row.append(button('small', () => change((hours) => hours.filter((_, k) => k !== i)), WORDS.remove));
    return {
      element: row,
      show(model) {
        hour.value = model.document.play.look.hours[i]?.hour ?? 'day';
        from.show(model);
      },
    };
  }
  const add = button(
    'soft',
    () => change((hours) => [...hours, { from: (hours.at(-1)?.from ?? -1) + 1, hour: 'night' }]),
    WORDS.addHour,
  );
  return {
    element,
    show(model) {
      const { length } = model.document.play.look.hours;
      if (length !== shown) {
        rows = Array.from({ length }, (_, i) => rowAt(i));
        element.replaceChildren(...rows.map((row) => row.element), add);
        shown = length;
      }
      for (const row of rows) row.show(model);
    },
  };
}
