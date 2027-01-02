// Hex Defense on the hub (packet td-slice): from the shelf to the map, a tower and a wave by keys and by finger, on
// without a network, and back with the save on the server. The map is a 3D canvas, so the test reads the game from its
// save.
import type { Locator, Page } from '@playwright/test';
import { PUSH_SPACING_MS } from '../src/sync/numbers.ts';
import { deviceProfile, deviceRecord, expect, join, seedSave, serverRow, test, url } from './support.ts';

const ID = 'hex-defense';

interface Kept {
  readonly speed: number;
  readonly game: {
    readonly phase: string;
    readonly step: number;
    readonly gold: number[];
    readonly wave: number;
    readonly towers: { readonly q: number; readonly r: number; readonly kind: string; readonly level: number }[];
  } | null;
}

const horn = (wave: number) => `Blow the horn, start wave ${wave}`;

const frame = (page: Page) => page.frameLocator('iframe.game-frame');

async function profileId(page: Page): Promise<string> {
  const profile = await deviceProfile(page);
  if (!profile) throw new Error('no profile on this device');
  return profile.id;
}

const kept = async (page: Page) => (await deviceRecord(page, await profileId(page), ID))?.data as Kept | undefined;
const towers = async (page: Page) => (await kept(page))?.game?.towers.map(({ kind, level }) => `${kind} ${level}`);

test('the game says hello as soon as its models are there', async ({ page, backend }) => {
  // It opens the game three times.
  test.slow();
  await page.addInitScript(() => {
    const seen = window as unknown as { hello?: number };
    addEventListener('message', ({ data }) => {
      if (data?.type === 'hello') seen.hello ??= performance.timeOrigin + performance.now();
    });
  });
  await join(page, backend);
  const board = frame(page).locator('#board');
  const waits: number[] = [];
  // A busy machine makes one start slow. What waits for itself is slow every time.
  for (let i = 0; i < 3; i++) {
    await page.goto(url(ID));
    await expect(board).toBeVisible();
    const hello = await page.evaluate(() => (window as unknown as { hello: number }).hello);
    const { script, models } = await board.evaluate(() => {
      const came = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const [own] = [...document.scripts].filter(({ src }) => src).map(({ src }) => src);
      const script = came.find(({ name }) => name === own)?.responseEnd;
      return {
        script: script === undefined ? undefined : performance.timeOrigin + script,
        models: came.filter(({ name }) => name.endsWith('.glb')).length,
      };
    });
    if (script === undefined) throw new Error('no script');
    expect(models).toBeGreaterThan(1);
    waits.push(Math.round(hello - script));
  }
  // Without them it begins only after 1500 ms (client/main.ts), so before that they were there.
  expect(Math.min(...waits), `waited ${waits.join(', ')} ms`).toBeLessThan(1000);
});

test('from the shelf, a tower and a wave, offline and back, with the save synced', async ({
  page,
  context,
  backend,
}) => {
  // It waits for the hub's spaced pushes.
  test.slow();
  await join(page, backend);
  await page.goto(url(''));
  await page.getByRole('link', { name: /Hex Defense/ }).click();
  await expect(page).toHaveURL(url(ID));
  const game = frame(page);
  const board = game.locator('#board');
  await expect(board).toBeVisible();

  // The keys: from the gate, the first grass cell to the right.
  await board.press('ArrowRight');
  await game.getByRole('button', { name: /^Bow/ }).click();
  await expect.poll(() => towers(page)).toEqual(['arrow 0']);
  // One builds elsewhere next, so its buttons are gone; back on the same cell are those of the tower.
  await expect(game.getByRole('button', { name: /^Bow/ })).toBeHidden();
  await board.press('ArrowRight');
  await expect(game.locator('#card')).toContainText('Bow, level 1');
  await game.getByRole('button', { name: /^Raise, 60 gold/ }).click();
  await expect.poll(() => towers(page)).toEqual(['arrow 1']);
  expect((await kept(page))?.game?.gold).toEqual([40]);

  await context.setOffline(true);
  await game.getByRole('button', { name: horn(1) }).click();
  await expect(game.getByText('Wave 1 is coming.')).toBeVisible();
  // Or all of the wave would come at the time for reading.
  await expect(game.getByRole('button', { name: /^Raise/ }), 'who calls a wave has done reading').toBeHidden();
  await game.getByRole('button', { name: 'Speed 1×' }).click();
  await game.getByRole('button', { name: 'Speed 2×' }).click();
  await expect(game.getByRole('button', { name: horn(2) })).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => (await kept(page))?.game?.phase).toBe('ready');
  const offline = await kept(page);
  expect(offline?.game?.wave).toBe(1);
  expect(offline?.speed).toBe(3);

  await context.setOffline(false);
  const id = await profileId(page);
  await expect
    .poll(
      async () => {
        const row = await serverRow(backend, id, ID);
        return row && JSON.parse(row.data);
      },
      { timeout: PUSH_SPACING_MS + 10_000 },
    )
    .toEqual(offline);

  // Coming back finds the title, and one touch from there the same map, ready for the next wave.
  await page.reload();
  const goOn = game.getByRole('button', { name: /^Go on\. Little island/ });
  await expect(goOn).toBeVisible();
  await goOn.click();
  await expect(game.getByRole('button', { name: horn(2) })).toBeVisible();
  expect(await kept(page)).toEqual(offline);
});

test('a finger chooses a cell, builds and sells, and lets go of the cell with a second tap', async ({
  page,
  backend,
}) => {
  // As many touches as the others that are slow: 18 to 27 seconds in WebKit on a busy machine.
  test.slow();
  await join(page, backend);
  await page.goto(url(ID));
  const game = frame(page);
  const board = game.locator('#board');
  await expect(board).toBeVisible();
  const box = await board.boundingBox();
  if (!box) throw new Error('the map has no box');
  // The map fills its canvas from the middle; below the middle road lies grass.
  await board.click({ position: { x: box.width / 2, y: box.height * 0.62 } });
  const cannon = game.getByRole('button', { name: /^Cannon/ });
  await expect(cannon).toBeEnabled();
  await cannon.click();
  await expect.poll(() => towers(page)).toEqual(['cannon 0']);
  await board.click({ position: { x: box.width / 2, y: box.height * 0.62 } });
  await expect(game.getByRole('button', { name: /^Raise, .*gold short/ }), 'not enough gold').toBeVisible();
  // Selling asks, and two touches at once are one that slipped.
  await game.getByRole('button', { name: /^Sell, gives/ }).click();
  const sure = game.getByRole('button', { name: /^Really sell\?/ });
  await expect(sure).toBeVisible();
  expect(await towers(page)).toEqual(['cannon 0']);
  await page.waitForTimeout(600);
  await sure.click();
  await expect.poll(() => towers(page)).toEqual([]);
  await board.click({ position: { x: box.width / 2, y: box.height * 0.62 } });
  await expect(cannon).toBeVisible();
  await board.click({ position: { x: box.width / 2, y: box.height * 0.62 } });
  await expect(game.getByRole('button', { name: horn(1) })).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 740 } });

  test('one goes nearer and over the land without building, and back to all of it', async ({ page, backend }) => {
    await join(page, backend);
    await page.goto(url(ID));
    const game = frame(page);
    const board = game.locator('#board');
    const small = game.locator('.small');
    const call = game.getByText('Tap a grass cell to build a tower.');
    await expect(call).toBeVisible();
    await expect(small, 'all of the first level is on the screen').toBeHidden();
    await game.getByRole('button', { name: 'Nearer' }).tap();
    await expect(small).toBeVisible();

    const box = await board.boundingBox();
    if (!box) throw new Error('the map has no box');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    /** Where the view is, as the small map shows it. */
    const look = () => small.evaluate((it) => (it as HTMLCanvasElement).toDataURL());
    const before = await look();
    // The rest of the gestures, by real touches: games/hex-defense/test/looking.ts.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 10, y + 40);
    await page.mouse.move(x + 20, y + 120);
    await page.mouse.up();
    await expect.poll(look, 'the land went along').not.toBe(before);
    await expect(call, 'and nothing was chosen').toBeVisible();

    await game.getByRole('button', { name: 'The whole map' }).tap();
    await expect(small).toBeHidden();
    // Back at once to a game that goes on.
    await board.tap({ position: { x: box.width / 2, y: box.height * 0.62 } });
    // With a finger the first touch shows what it would be, the second builds it.
    const cannon = game.getByRole('button', { name: /^Cannon/ });
    await cannon.tap();
    await expect(game.locator('#card')).toContainText('Tap again to build');
    expect((await towers(page)) ?? []).toEqual([]);
    await cannon.tap();
    await expect.poll(() => towers(page)).toEqual(['cannon 0']);
  });
});

test.describe('what counts the damage', () => {
  // The game's worker would answer with the file it stored, before the server of this test is asked.
  test.use({ serviceWorkers: 'block' });

  test('does not come at first, and is asked for again with the next wave', async ({ page, backend }) => {
    let asked = 0;
    await page.route('**/counted-*.js', (route) => {
      asked += 1;
      return asked === 1 ? route.fulfill({ status: 503 }) : route.continue();
    });
    await join(page, backend);
    await page.goto(url(ID));
    const game = frame(page);
    await game.locator('#board').press('ArrowRight');
    await game.getByRole('button', { name: /^Bow/ }).click();
    await expect.poll(() => towers(page)).toEqual(['arrow 0']);
    await expect.poll(() => asked).toBe(1);
    await game.getByRole('button', { name: horn(1) }).click();
    await expect(game.locator('#meter')).toHaveText(/^Your towers deal \d+ a second/);
    expect(asked).toBe(2);
  });
});

test.describe('the models', () => {
  // As above.
  test.use({ serviceWorkers: 'block' });
  const MODELS = '**/world-*.glb';

  test('do not come, and the first wave is played with plain shapes', async ({ page, backend }) => {
    // It plays a whole wave.
    test.slow();
    let asked = 0;
    await page.route(MODELS, (route) => {
      asked += 1;
      return route.fulfill({ status: 404 });
    });
    await join(page, backend);
    await page.goto(url(ID));
    const game = frame(page);
    await game.locator('#board').press('ArrowRight');
    await game.getByRole('button', { name: /^Bow/ }).click();
    await expect.poll(() => towers(page)).toEqual(['arrow 0']);
    await game.getByRole('button', { name: horn(1) }).click();
    await game.getByRole('button', { name: 'Speed 1×' }).click();
    await game.getByRole('button', { name: 'Speed 2×' }).click();
    await expect(game.getByRole('button', { name: horn(2) })).toBeVisible({ timeout: 60_000 });
    expect(asked).toBeGreaterThan(0);
  });

  test('come late, and take the place of the plain shapes in the game under way', async ({ page, backend }) => {
    // A picture of the land takes a busy machine up to 2.5 s, and it takes several.
    test.slow();
    const looking = { timeout: 20_000 };
    const late = Promise.withResolvers<void>();
    await page.route(MODELS, async (route) => {
      await late.promise;
      await route.continue();
    });
    await join(page, backend);
    await page.goto(url(ID));
    const board = frame(page).locator('#board');
    await board.press('ArrowRight');
    await frame(page).getByRole('button', { name: /^Bow/ }).click();
    await expect.poll(() => towers(page)).toEqual(['arrow 0']);
    await board.press('ArrowRight');
    // Between waves the picture stands still once the block is up and the buttons that lead nowhere are gone, so another
    // picture is other shapes.
    await expect(frame(page).getByLabel('The whole map', { exact: true })).toBeHidden();
    let plain = await board.screenshot();
    const isStill = async () => {
      const before = plain;
      plain = await board.screenshot();
      return plain.equals(before);
    };
    await expect.poll(isStill, { ...looking, message: 'it comes to stand still' }).toBe(true);
    late.resolve();
    await expect.poll(async () => (await board.screenshot()).equals(plain), looking).toBe(false);
    expect(await towers(page)).toEqual(['arrow 0']);
    await expect(frame(page).locator('#card'), 'and the cell is still chosen').toContainText('Bow, level 1');
  });
});

test('a game from before the rules changed is gone, with a line that says so, and the speed stays', async ({
  page,
  backend,
}) => {
  const profile = await join(page, backend);
  // The save as it was before levels were files.
  const tower = { q: 2, r: 0, kind: 'arrow', level: 0, player: 0, spent: 50, cooldown: 0 };
  const state = { map: 'first', step: 900, phase: 'ready', lives: 18, gold: [90], wave: 1, waveStep: 0, nextId: 11 };
  const game = { ...state, towers: [tower], foes: [], shots: [] };
  await seedSave(backend, profile.id, ID, { version: 1, speed: 2, game });
  await page.goto(url(ID));
  const hub = frame(page);
  await expect(hub.getByText('The rules have changed, so your last game cannot go on.')).toBeVisible();
  await hub.getByRole('button', { name: /^Play\. Little island/ }).click();
  await expect(hub.getByRole('button', { name: 'Speed 2×' })).toBeVisible();
  await hub.getByRole('button', { name: horn(1) }).click();
  await expect(hub.getByText('Wave 1 is coming.')).toBeVisible();
  await expect(hub.getByText('The rules have changed')).toHaveCount(0);
});

test('the game holds the whole screen, "back" rests it, and the player leaves from there', async ({
  page,
  backend,
}) => {
  await join(page, backend);
  const game = frame(page);
  const back = () => page.evaluate(() => history.back());
  const enter = async () => {
    await page.goto(url(''));
    await page.getByRole('link', { name: /Hex Defense/ }).click();
    await expect(game.getByRole('button', { name: horn(1) })).toBeVisible();
  };
  await enter();
  const box = await page.locator('iframe.game-frame').boundingBox();
  expect(box, 'nothing of the hub is beside it').toEqual({ x: 0, y: 0, ...page.viewportSize() });
  await back();
  await expect(game.getByRole('button', { name: 'Go on' })).toBeVisible();
  await back();
  await expect(page).toHaveURL(url(''));
  await expect(page.locator('iframe.game-frame')).toHaveCount(0);

  await enter();
  await game.getByRole('button', { name: 'Pause' }).click();
  await game.getByRole('button', { name: 'Leave' }).click();
  await expect(page).toHaveURL(url(''));

  // From the islands to the title, and out: the title is where one leaves.
  await enter();
  await game.getByRole('button', { name: 'Pause' }).click();
  await game.getByRole('button', { name: 'Islands' }).click();
  await expect(game.getByRole('button', { name: /^Go ashore|^Go on/ })).toBeVisible();
  await back();
  await expect(game.getByRole('button', { name: /^Play\. Little island/ })).toBeVisible();
  await back();
  await expect(page).toHaveURL(url(''));
  await expect(page.locator('iframe.game-frame')).toHaveCount(0);
});

test.describe('the settings', () => {
  interface WithSettings {
    readonly settings: { readonly all: Record<string, string>; readonly maps: Record<string, Record<string, string>> };
  }
  const settings = async (page: Page) => ((await kept(page)) as (Kept & WithSettings) | undefined)?.settings;

  for (const { width, height, by, dots } of [
    { width: 360, height: 780, by: 'touch', dots: 2 },
    { width: 780, height: 360, by: 'keys', dots: 1 },
    { width: 1280, height: 800, by: 'mouse', dots: 1 },
  ] as const) {
    test.describe(`by ${by} at ${width} × ${height}`, () => {
      test.use({ hasTouch: by === 'touch', deviceScaleFactor: dots, viewport: { width, height } });

      test('are set for every map or only this one, and stay', async ({ page, backend }) => {
        // The 3D map is drawn without a graphics card here.
        test.slow();
        await join(page, backend);
        await page.goto(url(ID));
        const game = frame(page);
        const sheet = game.getByRole('dialog', { name: 'Settings' });
        const row = (name: string) => game.getByRole('button', { name });
        const press = async (target: Locator) => {
          if (by === 'touch') await target.tap();
          else if (by === 'mouse') await target.click();
          else await target.press('Enter');
        };
        /** A row of the sheet: on a low glass the last ones stand behind the row that turns to them. */
        const turnedTo = async (name: string) => {
          if ((await row(name).count()) === 0) await press(row('More'));
          await expect(row(name)).toBeVisible();
          return row(name);
        };
        /** Dots of the picture for each point of the screen. */
        const sharpness = () =>
          game.locator('#board').evaluate((it) => (it as HTMLCanvasElement).width / it.clientWidth);
        const open = async () => {
          await press(row('Pause'));
          await press(row('Settings'));
          await expect(sheet).toBeVisible();
        };
        await open();
        if (dots === 2) expect(await sharpness()).toBeCloseTo(2, 1);

        // Every row is on the glass and wide enough for a finger.
        for (const one of await game.locator('.hands button').all()) {
          const { inside, small } = await one.evaluate((it) => {
            const { left, right, top, bottom, width, height } = it.getBoundingClientRect();
            const within = left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
            return { inside: within, small: Math.min(width, height) };
          });
          expect(inside, `${await one.getAttribute('id')} is on the screen`).toBe(true);
          expect(small, `${await one.getAttribute('id')} is large enough`).toBeGreaterThanOrEqual(43.9);
        }

        await press(await turnedTo('Slower as you read: Yes'));
        await expect.poll(async () => (await settings(page))?.all).toEqual({ reading: 'same' });
        await press(await turnedTo('Colours: Milk'));
        await press(await turnedTo('Holds for: Every map'));
        await press(await turnedTo('Picture: Fine'));
        await turnedTo('Picture: Simple. For this map only.');
        const picture = by === 'touch' ? 'picture.touch' : 'picture.mouse';
        const set = { all: { reading: 'same', palette: 'night' }, maps: { first: { [picture]: 'simple' } } };
        await expect.poll(() => settings(page)).toEqual(set);
        await page.keyboard.press('Escape');
        await expect(row('Leave')).toBeVisible();
        await press(row('Go on'));
        await expect(row(horn(1))).toBeVisible();

        await page.reload();
        await open();
        await turnedTo('Slower as you read: No');
        await turnedTo('Colours: Night glass');
        await turnedTo('Picture: Simple. For this map only.');
        if (dots === 2) expect(await sharpness()).toBeCloseTo(1.5, 1);
        await press(await turnedTo('Back as it was: Reset'));
        await turnedTo('Slower as you read: Yes');
        await turnedTo('Colours: Milk');
        await turnedTo('Picture: Fine');
        await expect.poll(() => settings(page)).toEqual({ all: {}, maps: {} });
        if (dots === 2) expect(await sharpness()).toBeCloseTo(2, 1);
        await press(row('Close'));
        await expect(sheet).toBeHidden();
      });
    });
  }

  test.describe('while one reads', () => {
    test.use({ viewport: { width: 360, height: 640 } });

    test('time slows and a line says so, until it is switched off', async ({ page, backend }) => {
      test.slow();
      await join(page, backend);
      await page.goto(url(ID));
      const game = frame(page);
      const board = game.locator('#board');
      const note = game.getByText('Enemies slow down while you look');
      const step = async () => (await kept(page))?.game?.step ?? 0;
      /** How far the game goes from one time it is kept to the next: every three seconds of a wave. */
      const stretch = async () => {
        const marks: number[] = [await step()];
        while (marks.length < 3) {
          await expect.poll(step, { intervals: [200], timeout: 20_000 }).toBeGreaterThan(marks.at(-1) as number);
          marks.push(await step());
        }
        return (marks[2] as number) - (marks[1] as number);
      };
      await expect(board).toBeVisible();
      await board.press('ArrowRight');
      await expect(note).toBeHidden();
      await board.press('Escape');
      await game.getByRole('button', { name: horn(1) }).click();
      await board.press('ArrowRight');
      await expect(note).toBeVisible();
      const slow = await stretch();

      // The cell stays chosen meanwhile.
      for (const name of ['Pause', 'Settings', 'Slower as you read: Yes', 'Close', 'Go on'])
        await game.getByRole('button', { name }).click();
      await expect(game.getByRole('button', { name: /^Bow/ })).toBeVisible();
      await expect(note).toBeHidden();
      // A fifth, by the clock; how fast this machine draws is the same for both.
      expect(await stretch()).toBeGreaterThan(slow * 2);
    });
  });
});
