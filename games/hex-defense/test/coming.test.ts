// The models that come late, when another level is open by then than the one they were asked for (client/models.ts).
import { describe, expect, it } from 'vitest';
import { createModels } from '../client/models.ts';
import type { Monster, Monsters } from '../client/scene/monsters.ts';
import { type Pieces, standIns } from '../client/scene/pieces.ts';
import type { EnemyKind } from '../content/units.ts';
import type { Level } from '../rules/level.ts';

const monster = {} as Monster;
const some = (...kinds: EnemyKind[]): Monsters => Object.fromEntries(kinds.map((kind) => [kind, monster]));
/** The three that stand on every card, and whoever comes in the level beside them. */
const CARD = ['walker', 'shell', 'brute'] as const;
const levelWith = (...kinds: EnemyKind[]): Pick<Level, 'waves'> => ({
  waves: [{ groups: kinds.map((enemy) => ({ enemy, count: 1, gap: 1, after: 0, gate: 0 })), health: 100, reward: 0 }],
});
const real = (monsters: Monsters): Pieces => ({ ...standIns(), real: true, monsters });

/** Models that are asked for, and come when the test says so. */
function open(pieces: Pieces, later?: Promise<Pieces>) {
  const told: string[][] = [];
  const asked: { kinds: readonly EnemyKind[]; come(monsters: Monsters): void }[] = [];
  const models = createModels({
    pieces,
    later,
    came: ({ monsters }) => told.push(Object.keys(monsters).sort()),
    load: (kinds) => new Promise((come) => asked.push({ kinds, come })),
  });
  return { models, told, asked };
}
const settled = () => new Promise((resolve) => setTimeout(resolve));

describe('the models', () => {
  it('are asked for only where the open level lacks one, and once', async () => {
    const { models, asked, told } = open(real(some(...CARD)));
    models.need(levelWith('walker'));
    expect(asked).toEqual([]);
    models.need(levelWith('runner'));
    models.need(levelWith('runner', 'walker'));
    expect(asked.map(({ kinds }) => kinds)).toEqual([['runner']]);
    asked[0]?.come(some('runner'));
    await settled();
    expect(told).toEqual([['brute', 'runner', 'shell', 'walker']]);
    models.need(levelWith('runner'));
    expect(asked).toHaveLength(1);
  });

  it('come to the level that is open then, and are kept for one that is not', async () => {
    const { models, asked, told } = open(real(some(...CARD)));
    models.need(levelWith('runner'));
    // The player has gone to a level without them.
    models.need(levelWith('walker'));
    asked[0]?.come(some('runner'));
    await settled();
    expect(told, 'nothing on the open level changes').toEqual([]);
    expect(models.pieces.monsters.runner).toBe(monster);
  });

  it('are asked for again when they did not come', async () => {
    const { models, asked, told } = open(real(some(...CARD)));
    models.need(levelWith('runner'));
    asked[0]?.come({});
    await settled();
    expect(told).toEqual([]);
    models.need(levelWith('runner'));
    expect(asked).toHaveLength(2);
  });

  it('of the first level are waited for before more are asked', async () => {
    let come: (pieces: Pieces) => void = () => {};
    const { models, asked, told } = open(standIns(), new Promise((resolve) => (come = resolve)));
    models.need(levelWith('runner'));
    expect(asked).toEqual([]);
    come(real(some(...CARD)));
    await settled();
    expect(told).toEqual([['brute', 'shell', 'walker']]);
    expect(models.pieces.real).toBe(true);
    expect(asked.map(({ kinds }) => kinds)).toEqual([['runner']]);
  });

  it('that never came leave the plain shapes, and nobody is told', async () => {
    const { models, told } = open(standIns(), Promise.resolve(standIns()));
    models.need(levelWith('walker'));
    await settled();
    expect(told).toEqual([]);
    expect(models.pieces.real).toBe(false);
  });
});
