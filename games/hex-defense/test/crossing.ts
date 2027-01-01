// The ways between two screens as one sees them, in a real browser and in real time: node test/crossing.ts <folder> [how
// often slower, 1 or 6] [which ways]. For each way a sheet of pictures 50 ms apart, and in a table how long it takes, how
// long there is nothing but cloud, and how long the picture stands still. It judges nothing, for a machine that is busy is slower: a person reads it. The page
// is that of travelling.ts, with the whole game.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type Browser, chromium, type Page } from '@playwright/test';
import { RULES } from '../rules/level.ts';
import { complaintsOf } from './page.ts';
import { roamingPage } from './roaming-page.ts';

const [folder, slower = '1', only = ''] = process.argv.slice(2);
if (!folder) throw new Error('node test/crossing.ts <folder> [1 or 6] [names of ways]');
const GLASS = { width: 390, height: 780 };
const EVERY_MS = 50;
/** A picture that differs from the last by less than this, in parts of 255 for each dot, is the same. */
const SAME = 0.35;
/** A cloud has no edges: neighbours in a picture of it differ by less than this. */
const SOFT = 1.6;

/** Two levels are held, so three are open; the third begins and ends by night. */
const save = {
  ...{ version: 3, rules: RULES, speed: 1, hash: null, game: null },
  settings: { all: { 'picture.touch': 'fine' }, maps: {} },
  lamps: { first: ['held', 'whole'], 'ho-giua-lang': ['held'] },
};

interface Walk {
  readonly name: string;
  /** What is done before the pictures begin. */
  before(page: Page): Promise<void>;
  /** What is pressed. */
  readonly id: string;
  /** What is there when it is done. */
  readonly there: string;
}
const press = (page: Page, id: string) => page.locator(`#${id}`).click();
const rest = (page: Page, long = 1600) => page.waitForTimeout(long * Math.max(1, Number(slower) / 2));
const sail = async (page: Page) => {
  await press(page, 'islands');
  await rest(page);
};
const WALKS: readonly Walk[] = [
  { name: 'title to islands', before: async () => {}, id: 'islands', there: 'harbour' },
  { name: 'islands to title', before: sail, id: 'back', there: 'go' },
  {
    name: 'islands to a land',
    async before(page) {
      await sail(page);
      await press(page, 'before');
      // As long as one looks at an island.
      await rest(page, 2500);
    },
    ...{ id: 'sail', there: 'wave' },
  },
  {
    name: 'land to islands',
    async before(page) {
      await press(page, 'go');
      await rest(page, 2500);
      await press(page, 'pause');
      await rest(page, 700);
    },
    ...{ id: 'islands', there: 'harbour' },
  },
  { name: 'title to its land', before: async () => {}, id: 'go', there: 'wave' },
];

interface Shot {
  readonly at: number;
  readonly data: string;
}
/** All pictures the browser shows, with their times, until it is told to stop. */
async function film(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const shots: Shot[] = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    shots.push({ at: (metadata.timestamp ?? 0) * 1000, data });
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
  return {
    shots,
    async stop() {
      await cdp.send('Page.stopScreencast');
      await cdp.detach();
    },
  };
}

/** What the page tells of a way: when it was pressed, when the veil began to open, and when it had gone. */
interface Told {
  readonly pressed: number;
  readonly opens: number;
  /** The browser had drawn the first picture of what comes: only then does its cloud move. Long without a graphics card. */
  readonly drawn: number;
  readonly gone: number;
}
const watch = (page: Page) =>
  page.evaluate(() => {
    const told = { pressed: 0, opens: 0, drawn: 0, gone: 0 };
    const now = () => performance.timeOrigin + performance.now();
    addEventListener(
      'click',
      ({ timeStamp }) => {
        told.pressed ||= performance.timeOrigin + timeStamp;
      },
      true,
    );
    const veil = document.querySelector<HTMLElement>('.veil');
    if (veil)
      new MutationObserver(() => {
        if (veil.style.pointerEvents === 'none' && !told.opens) {
          told.opens = now();
          requestAnimationFrame(() => {
            told.drawn = now();
          });
        }
        if (veil.hidden) told.gone ||= now();
      }).observe(veil, { attributes: true });
    Object.assign(window, { told });
  });
const told = (page: Page) => page.evaluate(() => (window as unknown as { told: Told }).told);

/** How much each picture differs from the last one that was seen to differ, and the sheet. In a page of its own, for it can read pictures. */
async function lay(browser: Browser, name: string, from: number, shots: readonly Shot[], long: number) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const own = shots.filter(({ at }) => at <= from + long);
  const before = own.filter(({ at }) => at <= from).slice(-1);
  const during = [...before, ...own.filter(({ at }) => at > from)];
  const changes = await page.evaluate(
    async ({ pictures, all, title, same }) => {
      const load = async (data: string) => {
        const image = new Image();
        image.src = `data:image/jpeg;base64,${data}`;
        await image.decode();
        return image;
      };
      const images = await Promise.all(pictures.map(load));
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [78, 156];
      const pen = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
      let last: Uint8ClampedArray | undefined;
      const found = images.map((image) => {
        pen.drawImage(image, 0, 0, canvas.width, canvas.height);
        const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
        const was = last;
        last ??= data;
        const by = was
          ? data.reduce((sum, value, i) => sum + Math.abs(value - (was[i] as number)), 0) / data.length
          : 0;
        // What goes slowly goes too: it is told from where it was last seen to have gone.
        if (by > same) last = data;
        let edges = 0;
        for (let i = 4; i < data.length; i += 4) edges += Math.abs((data[i] as number) - (data[i - 4] as number));
        return { by, edges: edges / (data.length / 4) };
      });
      document.body.style.cssText = 'margin:8px;background:#1d1d1d;color:#ddd;font:13px sans-serif';
      const sheet = document.createElement('div');
      sheet.style.cssText = 'display:grid;grid-template-columns:repeat(12,1fr);gap:8px';
      for (const { index, text } of all) {
        const one = document.createElement('figure');
        one.style.margin = '0';
        const image = (images[index] as HTMLImageElement).cloneNode() as HTMLImageElement;
        image.style.cssText = 'width:100%;display:block';
        one.append(image, text);
        sheet.append(one);
      }
      const head = document.createElement('p');
      head.textContent = title;
      document.body.append(head, sheet);
      return found;
    },
    {
      pictures: during.map(({ data }) => data),
      all: Array.from({ length: Math.floor(long / EVERY_MS) + 1 }, (_, i) => {
        const at = from + i * EVERY_MS;
        const index = Math.max(
          0,
          during.findLastIndex((shot) => shot.at <= at),
        );
        return { index, text: `${i * EVERY_MS} ms` };
      }),
      title: `${name}, CPU ${slower}× slower`,
      same: SAME,
    },
  );
  await page.screenshot({
    path: join(folder as string, `${name.replaceAll(' ', '-')}-${slower}x.png`),
    fullPage: true,
  });
  await page.close();
  const seen = during.map(({ at }, i) => ({ at: Math.max(0, at - from), ...(changes[i] ?? { by: 0, edges: 99 }) }));
  return { seen };
}

/** From when to when no edge is seen. */
function covered(seen: readonly { readonly at: number; readonly edges: number }[]): string {
  const first = seen.findIndex(({ edges }) => edges < SOFT);
  if (first < 0) return 'never';
  const after = seen.slice(first).find(({ edges }) => edges >= SOFT);
  return `${Math.round(seen[first]?.at ?? 0)} to ${after ? Math.round(after.at) : 'the end'}`;
}

/** The longest times without a change that one can see, before all is at rest. */
function stills(seen: readonly { readonly at: number; readonly by: number }[], end: number): string[] {
  const moved = [0, ...seen.filter(({ by }) => by > SAME).map(({ at }) => at)].filter((at) => at <= end);
  return moved
    .flatMap((at, i) => {
      const next = moved[i + 1];
      return next !== undefined && next - at > 100 ? [`${Math.round(at)} to ${Math.round(next)}`] : [];
    })
    .slice(0, 6);
}

const place = mkdtempSync(join(tmpdir(), 'crossing-'));
const file = join(place, 'page.html');
const browser = await chromium.launch();
let complaints: readonly string[] = [];
try {
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, await roamingPage());
  const context = await browser.newContext({ viewport: GLASS, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await context.newPage();
  complaints = complaintsOf(page);
  await page.addInitScript((own) => Object.assign(window, { given: own }), { levels: 'own', save } as unknown);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(slower) });
  for (const { name, before, id, there } of WALKS) {
    if (only && !only.split(',').some((part) => name.includes(part))) continue;
    await page.goto(`${pathToFileURL(file)}`);
    await page.waitForFunction(() => 'roaming' in window);
    // The title stands for as long as one looks at it.
    await rest(page, 4000);
    await before(page);
    await watch(page);
    const camera = await film(page);
    await page.waitForTimeout(200);
    await press(page, id);
    await page.locator(`#${there}`).waitFor({ state: 'attached' });
    await rest(page, 1400);
    await camera.stop();
    const { pressed, opens, drawn, gone } = await told(page);
    const long = Math.min(2350, Math.max(900, (gone || pressed + 900) - pressed + 300));
    const { seen } = await lay(browser, name, pressed, camera.shots, long);
    const end = gone ? gone - pressed : 900;
    const parts = [
      gone ? `opens after ${Math.round(opens - pressed)} ms, open after ${Math.round(gone - pressed)} ms` : 'no veil',
      `${seen.filter(({ at }) => at > 0 && at <= end).length} pictures`,
      `nothing but cloud: ${covered(seen)}${gone ? `, of it ${Math.round(drawn - opens)} to draw the first picture` : ''}`,
      `still: ${stills(seen, end).join(', ') || 'never over 100 ms'}`,
    ];
    console.log(`${name} (${slower}×): ${parts.join('; ')}`);
  }
} finally {
  if (complaints.length > 0) console.log(`The page complained: ${complaints.join('\n').slice(0, 2000)}`);
  await browser.close();
  rmSync(place, { recursive: true });
}
