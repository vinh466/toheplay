// The waves: who comes, how many, how fast one after the other, when, and through which gate.
import { copyFor } from '../../client/ui/copy.ts';
import { button, el, icon } from '../../client/ui/dom.ts';
import { ENEMIES, type EnemyKind } from '../../content/units.ts';
import type { Group, Wave } from '../../rules/level.ts';
import { type Document, gatesOf, withPlay } from '../draft/document.ts';
import { type Field, numberField, options } from './fields.ts';
import type { Actions, Panel } from './model.ts';
import { WORDS } from './words.ts';

const { enemies: NAMES } = copyFor('vi');
const KINDS = Object.keys(ENEMIES) as EnemyKind[];
const UP = 'M12 19V6M6.5 11L12 5.5l5.5 5.5';
const DOWN = 'M12 5v13M6.5 13l5.5 5.5 5.5-5.5';
const COPY = 'M9 9h11v11H9zM5 15H4V4h11v1';
const AWAY = 'M6 6l12 12M18 6L6 18';
const FRESH: Group = { enemy: 'walker', count: 10, gap: 20, after: 0, gate: 0 };

const withWaves = (document: Document, change: (waves: readonly Wave[]) => readonly Wave[]): Document =>
  withPlay(document, { waves: change(document.play.waves) });
const withWave = (document: Document, at: number, change: Partial<Wave>): Document =>
  withWaves(document, (waves) => waves.map((wave, i) => (i === at ? { ...wave, ...change } : wave)));
const withGroup = (document: Document, at: number, k: number, change: Partial<Group>): Document =>
  withWave(document, at, {
    groups: (document.play.waves[at]?.groups ?? []).map((group, i) => (i === k ? { ...group, ...change } : group)),
  });

export function createWaves(on: Actions): Panel {
  const element = el('div', 'waves');
  let fields: Field[] = [];
  let shown = '';

  const tiny = (path: string, label: string, press: () => void) => {
    const one = button('tiny', press);
    one.append(icon(path));
    one.setAttribute('aria-label', label);
    one.title = label;
    return one;
  };
  /** A number in a row without its name beside it: the head of the column has it. */
  const bare = (field: Field, label: string): Field => {
    field.element.classList.add('bare');
    field.element.querySelector('input')?.setAttribute('aria-label', label);
    return field;
  };

  function groupRow(at: number, k: number, gates: number): HTMLElement {
    const row = el('div', 'row group');
    const name = `${WORDS.wave(at + 1)}, nhóm ${k + 1}`;
    const enemy = options(
      `${name}: ${WORDS.enemy}`,
      KINDS.map((kind) => [kind, NAMES[kind]] as const),
    );
    enemy.dataset.path = `play.waves.${at}.groups.${k}.enemy`;
    enemy.addEventListener('change', () =>
      on.edit((document) => withGroup(document, at, k, { enemy: enemy.value as EnemyKind })),
    );
    const number = (what: 'count' | 'gap' | 'after') =>
      bare(
        numberField(
          `play.waves.${at}.groups.${k}.${what}`,
          WORDS[what],
          ({ play }) => play.waves[at]?.groups[k]?.[what] ?? 0,
          (document, value) => withGroup(document, at, k, { [what]: value }),
          on,
        ),
        `${name}: ${WORDS[what]}`,
      );
    const numbers = [number('count'), number('gap'), number('after')];
    const gate = options(
      `${name}: ${WORDS.gate}`,
      Array.from({ length: gates }, (_, i) => [i, String(i + 1)] as const),
    );
    gate.dataset.path = `play.waves.${at}.groups.${k}.gate`;
    gate.addEventListener('change', () =>
      on.edit((document) => withGroup(document, at, k, { gate: Number(gate.value) })),
    );
    fields.push(...numbers, {
      element: row,
      show({ document }) {
        const group = document.play.waves[at]?.groups[k];
        enemy.value = group?.enemy ?? '';
        gate.value = String(group?.gate ?? 0);
      },
    });
    const remove = () =>
      on.edit((document) =>
        withWave(document, at, { groups: (document.play.waves[at]?.groups ?? []).filter((_, i) => i !== k) }),
      );
    row.append(enemy, ...numbers.map((one) => one.element), gate, tiny(AWAY, `${WORDS.remove} ${name}`, remove));
    return row;
  }

  function waveCard(at: number, groups: number, count: number, gates: number): HTMLElement {
    const box = el('section', 'card wave');
    box.dataset.path = `play.waves.${at}.groups`;
    const name = WORDS.wave(at + 1);
    const move = (to: number) =>
      on.edit((document) => withWaves(document, (waves) => waves.toSpliced(at, 1).toSpliced(to, 0, waves[at] as Wave)));
    const head = el('header');
    head.append(
      el('h3', '', name),
      ...(at > 0 ? [tiny(UP, `${name}: ${WORDS.earlier}`, () => move(at - 1))] : []),
      ...(at < count - 1 ? [tiny(DOWN, `${name}: ${WORDS.later}`, () => move(at + 1))] : []),
      tiny(COPY, `${name}: ${WORDS.copyWave}`, () =>
        on.edit((document) => withWaves(document, (waves) => waves.toSpliced(at, 0, waves[at] as Wave))),
      ),
      tiny(AWAY, `${WORDS.remove} ${name}`, () =>
        on.edit((document) => withWaves(document, (waves) => waves.toSpliced(at, 1))),
      ),
    );
    const number = (what: 'health' | 'reward') =>
      numberField(
        `play.waves.${at}.${what}`,
        WORDS[what],
        ({ play }) => play.waves[at]?.[what] ?? 0,
        (document, value) => withWave(document, at, { [what]: value }),
        on,
      );
    const own = [number('health'), number('reward')];
    fields.push(...own);
    const grid = el('div', 'grid');
    grid.append(...own.map((one) => one.element));
    const heads = el('div', 'row group heads');
    heads.append(
      ...[WORDS.enemy, WORDS.count, WORDS.gap, WORDS.after, WORDS.gate, ''].map((text) => el('span', '', text)),
    );
    const add = button(
      'soft',
      () =>
        on.edit((document) => withWave(document, at, { groups: [...(document.play.waves[at]?.groups ?? []), FRESH] })),
      WORDS.addGroup,
    );
    box.append(head, grid, heads, ...Array.from({ length: groups }, (_, k) => groupRow(at, k, gates)), add);
    return box;
  }

  return {
    element,
    show(model) {
      const { waves } = model.document.play;
      const gates = Math.max(1, gatesOf(model.document.sketch).length);
      // Built again only when there is a wave, a group or a gate more or less, so a field keeps the keyboard.
      const next = JSON.stringify([gates, waves.map(({ groups }) => groups.length)]);
      if (next !== shown) {
        fields = [];
        const last = waves.at(-1);
        const add = button(
          'soft',
          () =>
            on.edit((document) =>
              withWaves(document, (all) => [...all, last ?? { groups: [FRESH], health: 100, reward: 25 }]),
            ),
          WORDS.addWave,
        );
        add.dataset.path = 'play.waves';
        element.replaceChildren(
          el('p', 'hint', WORDS.steps),
          ...waves.map(({ groups }, i) => waveCard(i, groups.length, waves.length, gates)),
          add,
        );
        shown = next;
      }
      for (const field of fields) field.show(model);
    },
  };
}
