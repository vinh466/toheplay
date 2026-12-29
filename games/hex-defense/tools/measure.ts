// What a picture costs a phone: draw calls and triangles for the first level and the sixteen lands, whole and from where
// one plays, each with 40 towers and 150 enemies, and for three of them script time on a processor six times slower: node
// tools/measure.ts. It fails when a count is a fifth over its budget (docs/product/games/hex-defense.md), or when the page complains of anything, a
// shader for instance. Times are written down and never fail here: they say something only on a quiet machine.
// `--pictures <folder>` keeps a picture of each land at each hour, for a person to look at; `--only <name>` does one
// land.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { build, type Rolldown } from 'vite';
import { HOURS, SEASONS } from '../rules/level.ts';
import { complaintsOf } from '../test/page.ts';
import type * as Picturing from '../test/picturing.ts';
import { sketches } from '../test/sketches.ts';
import { BAKED } from './bake.ts';

const BUDGET = { calls: 60, triangles: 350_000, script: 30 } as const;
/** A budget is a wish, this is the end. */
const SLACK = 1.2;
const PHONE = { width: 360, height: 640, dots: 2 } as const;
const SLOWER = 6;

const { values } = parseArgs({
  options: {
    pictures: { type: 'string' },
    only: { type: 'string' },
    plain: { type: 'boolean' },
    size: { type: 'string', default: '1080' },
  },
});

const result = (await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    lib: {
      entry: fileURLToPath(new URL('../test/picturing.ts', import.meta.url)),
      formats: ['iife'],
      name: 'picturing',
    },
  },
})) as Rolldown.RolldownOutput[];
const code = result[0]?.output[0].code;
if (!code) throw new Error('the picture did not build');
const models = values.plain ? undefined : readFileSync(BAKED).toString('base64');
const lands = sketches()
  .map((land, i) => ({ ...land, name: land.name.replace('.json', ''), season: SEASONS[i % SEASONS.length] ?? 'green' }))
  .filter(({ name }) => !values.only || name.startsWith(values.only));
if (lands.length === 0) throw new Error('no such land');

const browser = await chromium.launch();
const failures: string[] = [];
const complaints: string[][] = [];
type Land = (typeof lands)[number];

async function open() {
  const page = await browser.newPage();
  complaints.push(complaintsOf(page));
  await page.addScriptTag({ content: code as string });
  const picture = ({ map, season }: Land, order: Omit<Picturing.Order, 'map' | 'models' | 'season'>) =>
    page.evaluate((asked) => (globalThis as unknown as { picturing: typeof Picturing }).picturing.picture(asked), {
      ...order,
      map,
      models,
      season,
    });
  return { page, picture };
}

/** The whole land, and cells as wide as at the start of a game on a phone. */
const VIEWS = [undefined, 54] as const;
const FULL = { hour: 'day', foes: 150, towers: 40, ...PHONE, picture: false } as const;
try {
  console.log(`${' '.repeat(20)}  the whole land                      near, on its longest road`);
  console.log(`land                ${'  calls shadows triangles shadows'.repeat(2)}`);
  // One picture tells the counts, so the lands go side by side.
  const waiting = lands.flatMap((land) => VIEWS.map((cell) => ({ land, cell })));
  const counted = new Map<string, Picturing.Cost>();
  const key = (name: string, cell: number | undefined) => `${name} ${cell}`;
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      const { picture } = await open();
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const { land, cell } = next;
        counted.set(key(land.name, cell), await picture(land, { ...FULL, times: 1, ...(cell && { cell }) }));
      }
    }),
  );
  for (const { name } of lands) {
    const costs = VIEWS.map((cell) => counted.get(key(name, cell)) as Picturing.Cost);
    const row = costs.flatMap((cost) => [cost.calls, cost.callsWithShadows, cost.triangles, cost.trianglesWithShadows]);
    console.log(name.padEnd(20), ...row.map((value, i) => String(value).padStart([6, 7, 9, 7][i % 4] ?? 0)));
    const over = (what: 'calls' | 'triangles', much: number) => {
      if (much > BUDGET[what] * SLACK) failures.push(`${name}: ${much} ${what}, budget ${BUDGET[what]}`);
    };
    for (const cost of costs) {
      over('calls', cost.calls);
      // The one picture that draws the shadows again must hold too.
      over('triangles', cost.trianglesWithShadows);
    }
  }

  // Times want the machine for themselves: the first level, the largest land and the one with the most to draw.
  const most = (of: (land: Land) => number) => lands.toSorted((a, b) => of(b) - of(a))[0] as Land;
  const largest = most(({ map }) => map.land.join('').replaceAll(' ', '').length);
  const busiest = most(({ name }) => counted.get(key(name, undefined))?.calls ?? 0);
  const { page, picture } = await open();
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: SLOWER });
  for (const land of new Set([lands[0] as Land, largest, busiest])) {
    const { script, slowest, open } = await picture(land, { ...FULL, times: 15 });
    console.log(
      `${land.name}: ${script.toFixed(1)} ms of script a picture, ${slowest.toFixed(1)} the slowest, made in ${open.toFixed(0)} ms, CPU × ${SLOWER}`,
    );
  }
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  if (values.pictures) {
    mkdirSync(values.pictures, { recursive: true });
    const side = Number(values.size);
    const look = { width: side, height: side, dots: 1, foes: 24, towers: 9, picture: true, times: 1 };
    for (const land of lands) {
      for (const hour of HOURS) {
        const { picture: made } = await picture(land, { ...look, hour });
        writeFileSync(
          join(values.pictures, `${land.name}-${hour}.png`),
          Buffer.from(made?.split(',')[1] ?? '', 'base64'),
        );
      }
    }
  }
} finally {
  await browser.close();
}
failures.push(...complaints.flat());
console.log(`budget: ${BUDGET.calls} calls, ${BUDGET.triangles} triangles, ${BUDGET.script} ms of script`);
if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
