// The conformance checks of one built game against protocol 1, in each browser (decision C4 of packet K10; one origin
// per game and the storage checks since packet K5a, H19). The CLI hands the games over in TOHE_CONFORMANCE_GAMES.
// Spec: docs/architecture/contracts/game-contract.md.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { BACK_TIMEOUT_MS, exactGameMessageSchema, HANDSHAKE_TIMEOUT_MS, PROTOCOL_VERSION } from '@toheplay/contract';
import { filesOnDemand, listBuildFiles } from '@toheplay/game-sdk/build';
import { gamePath } from '../src/server.ts';
import {
  builtFile,
  foreignCacheEntries,
  gamesFromEnv,
  gameUrl,
  goBack,
  type HubPage,
  keepHubOffline,
  listStorage,
  openHub,
  pause,
  readManifest,
  resume,
  type Servers,
  sendSettings,
  startServers,
  until,
  WORKER_WAIT_MS,
  waitForWorker,
} from './kit.ts';

/** How many times the kit taps a game to make it save. */
const TAPS = 3;
/** How long the kit waits for something that should not happen, such as a save while paused. */
const QUIET_MS = 500;
/** How many times a player may have to go back before the game lets go (ADR-0018, decision 7). */
const MAX_BACKS = 3;
/** What a phone with a notch and a home bar takes, held upright. */
const NOTCH = { top: 47, right: 0, bottom: 34, left: 0 };

for (const game of gamesFromEnv()) {
  const manifest = readManifest(game.dist);
  const prefix = gamePath(manifest.version);
  const whole = manifest.screen === 'whole';

  test.describe(`${manifest.id}@${manifest.version} (${relative(process.cwd(), game.dist) || '.'})`, () => {
    let servers: Servers;

    test.beforeAll(async () => {
      servers = await startServers(game.dist, manifest.version);
    });

    test.afterAll(async () => {
      await servers?.close();
    });

    const open = (
      page: Parameters<typeof openHub>[0],
      save: unknown = null,
      theme: 'light' | 'dark' | null = 'light',
      insets = whole ? NOTCH : null,
      from = servers,
    ) =>
      openHub(page, from, {
        gameUrl: gameUrl(from, manifest),
        id: manifest.id,
        version: manifest.version,
        saveBytes: manifest.budgets.saveBytes,
        save,
        theme,
        insets,
      });

    const tap = (hub: HubPage, selector: string, force = false) =>
      hub.page.frameLocator('iframe').locator(selector).click({ force, timeout: 5_000 });

    const savesSeen = async (hub: HubPage) => (await hub.record()).saves.length;

    /**
     * The usual session: handshake, taps, pause, settings while paused, resume, settings, a quiet moment. Interacts
     * only after `ready`.
     */
    async function playSession(page: Parameters<typeof openHub>[0]) {
      const hub = await open(page);
      const ready = await hub.waitForReady();
      if (ready) {
        if (game.tap) for (let i = 0; i < TAPS; i++) await tap(hub, game.tap);
        await pause(hub);
        await sendSettings(hub, 'dark', false);
        await resume(hub);
        await sendSettings(hub, 'dark', true);
        if (game.tap) await tap(hub, game.tap);
      }
      await page.waitForTimeout(QUIET_MS);
      return { hub, ready };
    }

    test('the handshake completes within 10 s', async ({ page }) => {
      const hub = await open(page);
      const ready = await hub.waitForReady();
      const record = await hub.record();
      expect(record.initAt, 'the hub answered no hello with init').not.toBeNull();
      expect(ready, 'no ready within the handshake limit').toBe(true);
      expect(record.readyAt).toBeLessThanOrEqual(HANDSHAKE_TIMEOUT_MS);
    });

    test('the first message is a hello that matches the manifest', async ({ page }) => {
      const hub = await open(page);
      const record = await until(
        () => hub.record(),
        (r) => r.fromGame.length > 0,
        HANDSHAKE_TIMEOUT_MS,
      );
      expect(record.fromGame[0]?.data).toEqual({
        tohe: true,
        type: 'hello',
        protocol: PROTOCOL_VERSION,
        id: manifest.id,
        version: manifest.version,
      });
    });

    test('every message the game sends passes the exact schema', async ({ page }) => {
      const { hub } = await playSession(page);
      const schema = exactGameMessageSchema(manifest.budgets.saveBytes);
      const { fromGame } = await hub.record();
      expect(fromGame.length, 'the game sent nothing').toBeGreaterThan(0);
      const refused = fromGame
        .map(({ data }) => ({ data, result: schema.safeParse(data) }))
        .filter(({ result }) => !result.success)
        .map(({ data, result }) => ({ data, issues: result.error?.issues }));
      expect(refused).toEqual([]);
    });

    test('a save round-trips, and every save gets its answer', async ({ page, context }) => {
      test.skip(!manifest.capabilities.includes('save'), 'the manifest does not declare save');
      const hub = await open(page);
      expect(await hub.waitForReady(), 'no ready within the handshake limit').toBe(true);
      if (game.tap) for (let i = 0; i < TAPS; i++) await tap(hub, game.tap);
      // Read the record only once every save sent so far has its answer, and again after a quiet spell, so a save
      // still in flight is never read as "unanswered" (a slow CI runner showed that race).
      const settled = (r: Awaited<ReturnType<typeof hub.record>>) => {
        const sent = r.fromGame.filter(({ data }) => (data as { type?: unknown }).type === 'save').length;
        const answers = r.toGame.filter(({ data }) => data.type === 'saved').length;
        return sent > 0 && answers === sent;
      };
      await until(() => hub.record(), settled);
      await page.waitForTimeout(QUIET_MS);
      const record = await until(() => hub.record(), settled);
      expect(
        record.saves.length,
        'the game declares save but sent none; give the kit a --tap selector that makes it save',
      ).toBeGreaterThan(0);

      // Every save is answered once, and the answer reaches the game's document on the session's port.
      const saves = record.fromGame.flatMap(({ data }) =>
        (data as { type?: unknown }).type === 'save' ? [(data as { requestId: string }).requestId] : [],
      );
      expect(new Set(saves).size, 'a requestId was reused').toBe(saves.length);
      const answered = record.toGame.filter(({ data }) => data.type === 'saved').map(({ data }) => data.requestId);
      expect(answered).toEqual(saves);
      const frame = await until(
        () => hub.frameRecord(),
        (r) => r.received.filter((m) => m.type === 'saved').length >= saves.length,
      );
      expect(frame.received.filter((m) => m.type === 'saved' && m.via === 'port').map((m) => m.requestId)).toEqual(
        saves,
      );

      // The last save comes back in init, and the game starts from it cleanly: no error that the same game did not
      // also raise without a save. The game's own faults are the error check's, so each check fails for one reason.
      const known = new Set([...frame.errors, ...hub.pageErrors]);
      const again = await open(await context.newPage(), record.saves.at(-1));
      expect(await again.waitForReady(), 'no ready with the last save in init').toBe(true);
      await again.page.waitForTimeout(QUIET_MS);
      const after = await again.frameRecord();
      expect(
        after.errors.filter((e) => !known.has(e)),
        'new errors when starting from a save',
      ).toEqual([]);
      expect(
        again.pageErrors.filter((e) => !known.has(e)),
        'new page errors when starting from a save',
      ).toEqual([]);
    });

    test('pause and resume are delivered, and a paused game does not save', async ({ page }) => {
      const hub = await open(page);
      expect(await hub.waitForReady(), 'no ready within the handshake limit').toBe(true);
      const received = (type: string) => async () =>
        (await hub.frameRecord()).received.some((m) => m.type === type && m.via === 'port');

      await pause(hub);
      expect(await until(received('pause'), Boolean), 'pause did not reach the game').toBe(true);
      if (game.tap) {
        const before = await savesSeen(hub);
        await tap(hub, game.tap, true);
        await page.waitForTimeout(QUIET_MS);
        expect(await savesSeen(hub), 'the game saved while paused').toBe(before);
      }

      await resume(hub);
      expect(await until(received('resume'), Boolean), 'resume did not reach the game').toBe(true);
      if (game.tap && manifest.capabilities.includes('save')) {
        const before = await savesSeen(hub);
        await tap(hub, game.tap);
        const after = await until(
          () => savesSeen(hub),
          (n) => n > before,
        );
        expect(after, 'the game did not save after resume').toBeGreaterThan(before);
      }
    });

    test('settings reach the game during play, and it goes on (ADR-0013)', async ({ page }) => {
      const hub = await open(page);
      expect(await hub.waitForReady(), 'no ready within the handshake limit').toBe(true);
      await sendSettings(hub, 'dark', true);
      await sendSettings(hub, 'light', false);
      const settings = await until(
        async () => (await hub.frameRecord()).received.filter((m) => m.type === 'settings' && m.via === 'port').length,
        (n) => n >= 2,
      );
      expect(settings, 'settings did not reach the game').toBe(2);
      if (game.tap && manifest.capabilities.includes('save')) {
        const before = await savesSeen(hub);
        await tap(hub, game.tap);
        expect(
          await until(
            () => savesSeen(hub),
            (n) => n > before,
          ),
          'the game stopped saving after settings',
        ).toBeGreaterThan(before);
      }
      const frame = await hub.frameRecord();
      expect(frame.errors, 'uncaught errors in the game').toEqual([]);
    });

    test('starts on an init without a theme, from a hub before ADR-0013', async ({ page }) => {
      const hub = await open(page, null, null);
      expect(await hub.waitForReady(), 'no ready on an init without a theme').toBe(true);
      expect((await hub.frameRecord()).errors, 'uncaught errors in the game').toEqual([]);
    });

    // Only a game that holds the whole screen is asked for these (ADR-0018, decision 7).
    if (whole) {
      test('starts without insets, from a hub that sends none', async ({ page }) => {
        const hub = await open(page, null, 'light', null);
        expect(await hub.waitForReady(), 'no ready on an init without insets').toBe(true);
        expect((await hub.frameRecord()).errors, 'uncaught errors in the game').toEqual([]);
      });

      test('answers "back" within a second, running and paused', async ({ page }) => {
        for (const paused of [false, true]) {
          const hub = await open(paused ? await page.context().newPage() : page);
          expect(await hub.waitForReady(), 'no ready within the handshake limit').toBe(true);
          if (paused) await pause(hub);
          const answer = await goBack(hub, BACK_TIMEOUT_MS * 2);
          const when = paused ? 'paused' : 'running';
          expect(answer, `no answer to "back" while ${when}`).toBeDefined();
          expect(typeof answer?.stay, `"stay" while ${when}`).toBe('boolean');
          expect(answer?.after, `ms until the answer while ${when}`).toBeLessThanOrEqual(BACK_TIMEOUT_MS);
        }
      });

      test(`lets the player go after ${MAX_BACKS} times "back" at most`, async ({ page }) => {
        const hub = await open(page);
        expect(await hub.waitForReady(), 'no ready within the handshake limit').toBe(true);
        let free = false;
        for (let i = 0; i < MAX_BACKS && !free; i++) {
          const answer = await goBack(hub, BACK_TIMEOUT_MS * 2);
          free = answer?.stay === false || (await hub.record()).left;
        }
        expect(free, `the game still holds the player after ${MAX_BACKS} times "back"`).toBe(true);
      });
    }

    // Only a game that names files on demand is asked for these (ADR-0019, decision 5).
    if (manifest.onDemand) {
      const onDemand = () => filesOnDemand(listBuildFiles(game.dist), manifest).map((file) => resolve(game.dist, file));
      /** Those of `urls` that are files on demand, each once. */
      const wanted = (urls: readonly string[]) => {
        const files = onDemand();
        const found = urls.map((url) => builtFile(url, `${servers.games.origin}${prefix}`, game.dist));
        return [...new Set(found)].filter((file) => file !== undefined && files.includes(file));
      };
      /** What the server was asked for from one moment to another. */
      const served = (from: number, to = Number.POSITIVE_INFINITY) =>
        servers.games.requests
          .filter(({ at }) => at >= from && at < to)
          .map(({ path }) => `${servers.games.origin}${path}`);

      test('asks for none of its files on demand before ready', async ({ page }) => {
        const from = Date.now();
        const hub = await open(page);
        expect(await hub.waitForReady(), 'no ready within the handshake limit').toBe(true);
        // One it asked for just before may still be under way.
        await page.waitForTimeout(QUIET_MS);
        const { readyAt, fetchedBefore } = await hub.frameRecord();
        // Each knows what the others do not: `fetch` what it was told in the moment before `ready`, the page what its
        // elements asked for, the server what a worker did.
        const byPage = await (await hub.gameFrame()).evaluate(
          (at) =>
            performance
              .getEntriesByType('resource')
              .filter(({ startTime }) => startTime < at)
              .map(({ name }) => name),
          readyAt?.own ?? Number.POSITIVE_INFINITY,
        );
        const early = wanted([...fetchedBefore, ...byPage, ...served(from, readyAt?.clock)]);
        expect(early, 'files on demand asked for before ready').toEqual([]);
      });

      test('its worker fetches none of its files on demand by itself', async ({ page }) => {
        const from = Date.now();
        const hub = await open(page);
        expect(await hub.waitForReady(), 'no ready within the handshake limit').toBe(true);
        const worker = await (await hub.gameFrame()).evaluate(waitForWorker, WORKER_WAIT_MS);
        expect(worker, "the game's service worker").toBe('activated');
        await page.waitForTimeout(QUIET_MS);
        const fetched = wanted(served(from));
        // What the page asks for is the game's own affair, and the kit may hear of it a little later than the server.
        const byWorker = await until(
          async () => {
            const byPage = wanted(hub.requests.map(({ url }) => url));
            return fetched.filter((file) => !byPage.includes(file));
          },
          (files) => files.length === 0,
          QUIET_MS,
        );
        expect(byWorker, 'files on demand that the page did not ask for').toEqual([]);
      });

      test('starts, saves and is kept for offline without its files on demand', async ({ page }) => {
        const files = onDemand();
        const without = mkdtempSync(join(tmpdir(), 'toheplay-without-'));
        cpSync(game.dist, without, { recursive: true, filter: (file) => !files.includes(file) });
        const own = await startServers(without, manifest.version);
        try {
          const hub = await open(page, null, 'light', whole ? NOTCH : null, own);
          expect(await hub.waitForReady(), 'no ready without the files on demand').toBe(true);
          if (game.tap && manifest.capabilities.includes('save')) {
            await tap(hub, game.tap);
            expect(
              await until(
                () => savesSeen(hub),
                (n) => n > 0,
              ),
              'no save without the files on demand',
            ).toBeGreaterThan(0);
          }
          expect((await hub.frameRecord()).errors, 'uncaught errors in the game').toEqual([]);
          const worker = await (await hub.gameFrame()).evaluate(waitForWorker, WORKER_WAIT_MS);
          expect(worker, "the game's service worker, which must not need them").toBe('activated');
        } finally {
          await own.close();
          rmSync(without, { recursive: true, force: true });
        }
      });
    }

    test(`no request leaves ${prefix} on the game's origin`, async ({ page }) => {
      const { hub } = await playSession(page);
      const inside = `${servers.games.origin}${prefix}`;
      const outside = hub.requests
        .filter((r) => r.fromGame && !/^(data|blob):/.test(r.url))
        .map((r) => r.url)
        .filter((url) => !url.startsWith(inside));
      expect(outside, 'requests from the game outside its folder').toEqual([]);
      const served = servers.games.requests.map((r) => r.path).filter((path) => !path.startsWith(prefix));
      expect(served, 'requests the games host saw outside the folder').toEqual([]);
    });

    // Contract §11: a game writes no cookie (ADR-0008, decision 6.4). The kit sees only what the game does during its
    // run; a write later, or on a condition the run never meets, passes, so the rule also rests on review (Q-010).
    test('no cookie', async ({ page, context }) => {
      const { hub } = await playSession(page);
      const frame = await hub.gameFrame();
      const recorded = (await hub.frameRecord()).storage.filter((call) => /cookie/i.test(call.api));
      const listing = await listStorage(frame);
      expect(recorded, 'calls that write a cookie').toEqual([]);
      expect(listing.cookie, "document.cookie in the game's document").toBe('');
      expect(await context.cookies(), "the browser context's cookies").toEqual([]);
    });

    // Contract §11: a game persists only through save(): nothing in Web Storage, IndexedDB or the origin private file
    // system (Q-025), and nothing in Cache Storage but its own built files (ADR-0008, decision 7). Same limit as the
    // cookie check.
    test('no storage outside save()', async ({ page }) => {
      const { hub } = await playSession(page);
      const frame = await hub.gameFrame();
      const folderUrl = `${servers.games.origin}${prefix}`;
      const calls = (await hub.frameRecord()).storage;
      const recorded = calls.filter(
        (call) =>
          !/cookie/i.test(call.api) &&
          // A Cache call is allowed only when every URL it names is a built file of the game.
          !(
            call.api.startsWith('Cache.') &&
            (call.urls ?? []).every((url) => builtFile(url, folderUrl, game.dist) !== undefined)
          ),
      );
      const listing = await listStorage(frame);
      expect(
        recorded,
        'calls that write Web Storage, IndexedDB, the origin private file system, or a cache entry that is not built',
      ).toEqual([]);
      expect(listing.problems, 'storage the kit could not list').toEqual([]);
      expect(listing.localStorage, 'localStorage keys').toEqual([]);
      expect(listing.sessionStorage, 'sessionStorage keys').toEqual([]);
      expect(listing.databases, 'IndexedDB databases').toEqual([]);
      expect(foreignCacheEntries(listing, folderUrl, game.dist), 'cache entries that are not built files').toEqual([]);
    });

    // Contract §11 (packet K5c, O7; owner, 2026-12-13): a game opened once plays offline. The kit loads it online,
    // waits for its service worker, goes offline and opens the hub again. Every file of the game's folder must then be
    // answered by its worker (`respondWith`), so a pass never rests on the HTTP cache: Chromium serves a game from it
    // offline, WebKit does not (the offline note, §4 row 1o; the self-test's pass-through worker).
    test('plays offline after one online load', async ({ page, context }) => {
      const hub = await open(page);
      expect(await hub.waitForReady(), 'no ready online').toBe(true);
      expect(await keepHubOffline(hub), "the fake hub's own worker").toBe('activated');
      const worker = await (await hub.gameFrame()).evaluate(waitForWorker, WORKER_WAIT_MS);
      expect(worker, "the game's service worker").toBe('activated');

      await context.setOffline(true);
      try {
        const offlinePage = await context.newPage();
        const folderUrl = `${servers.games.origin}${prefix}`;
        const answered: { url: string; byWorker: boolean }[] = [];
        offlinePage.on('response', (response) => {
          if (response.url().startsWith(folderUrl)) {
            answered.push({ url: response.url(), byWorker: response.fromServiceWorker() });
          }
        });
        const again = await open(offlinePage);
        expect(await again.waitForReady(), 'no ready offline').toBe(true);
        const controlled = await (await again.gameFrame()).evaluate(() => Boolean(navigator.serviceWorker?.controller));
        expect(controlled, "offline, the game's document is not controlled by its service worker").toBe(true);
        expect(answered.length, "offline, no file of the game's folder was answered").toBeGreaterThan(0);
        expect(
          answered.filter((r) => !r.byWorker).map((r) => r.url),
          "offline, files of the game's folder its service worker did not answer",
        ).toEqual([]);
        if (game.tap && manifest.capabilities.includes('save')) {
          await tap(again, game.tap);
          expect(
            await until(
              () => savesSeen(again),
              (n) => n > 0,
            ),
            'no save offline',
          ).toBeGreaterThan(0);
        }
      } finally {
        await context.setOffline(false);
      }
    });

    test('no CSP violation and no uncaught error', async ({ page }) => {
      const { hub } = await playSession(page);
      const frame = await hub.frameRecord();
      expect(frame.violations, 'CSP violations in the game').toEqual([]);
      expect(frame.errors, 'uncaught errors in the game').toEqual([]);
      expect(hub.pageErrors, 'uncaught errors in the page').toEqual([]);
    });
  });
}
