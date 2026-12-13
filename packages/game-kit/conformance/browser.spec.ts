// Checks of the browser itself, once per browser and not per game: the pinned PRNG vectors, and the probes that
// record what the browser does with the production headers and the sandbox (decision C4 of packet K10). Each probe
// asserts what the Game Contract states, so a browser that behaves otherwise fails here, not in a game. Since packet
// K5a (H19) every probe runs under the game's own origin (ADR-0008), and the contract records what each browser did.
// Spec: docs/architecture/contracts/game-contract.md §6, §9 and §11; docs/questions.md Q-023.
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { hubOriginFromHash } from '@toheplay/game-sdk';
import { MULBERRY32_VECTORS } from '@toheplay/rules/vectors';
import { kitRoot, openHub, type Servers, startHubServer, startServers, until } from './kit.ts';

const probes = resolve(kitRoot, 'probes');
const PROBE_VERSION = '0.0.0';

/** Records a fact about the browser in the report (annotation) and the output. */
function fact(name: string, value: unknown): void {
  const description = `${name}: ${JSON.stringify(value)}`;
  test.info().annotations.push({ type: 'fact', description });
  console.log(`[fact] ${test.info().project.name} › ${description}`);
}

const probeUrl = (servers: Servers, file: string) => `${servers.games.origin}/${PROBE_VERSION}/${file}`;

async function probeMessage(hub: Awaited<ReturnType<typeof openHub>>, probe: string, timeout = 5_000) {
  const record = await until(
    () => hub.record(),
    (r) => r.fromGame.some((m) => (m.data as { probe?: unknown })?.probe === probe),
    timeout,
  );
  return record.fromGame.find((m) => (m.data as { probe?: unknown })?.probe === probe);
}

test('the pinned Mulberry32 vectors match', async ({ page }) => {
  const hub = await startHubServer();
  try {
    await page.goto(`${hub.origin}/`);
    const values = await page.evaluate(async (vectors) => {
      const rules = await import(`${location.origin}/rules/index.js`);
      return vectors.map((vector) => {
        let state = rules.rngFromSeed(vector.seed);
        return vector.values.map(() => {
          const draw = rules.nextUint32(state);
          state = draw.state;
          return draw.value as number;
        });
      });
    }, MULBERRY32_VECTORS);
    expect(values).toEqual(MULBERRY32_VECTORS.map((vector) => vector.values));
  } finally {
    await hub.close();
  }
});

test.describe('probes', () => {
  test("CORS: the game's own module script runs with Access-Control-Allow-Origin: * and without it", async ({
    browser,
  }) => {
    const outcome: Record<string, { moduleRan: unknown; origin: string | undefined }> = {};
    for (const [label, omit] of [
      ['with *', []],
      ['without', ['Access-Control-Allow-Origin']],
    ] as const) {
      const servers = await startServers(probes, PROBE_VERSION, omit);
      const page = await browser.newPage();
      try {
        const hub = await openHub(page, servers, { gameUrl: probeUrl(servers, 'cors.html') });
        const message = await probeMessage(hub, 'cors');
        const moduleRequest = servers.games.requests.find((r) => r.path.endsWith('/cors-module.js'));
        outcome[label] = {
          moduleRan: (message?.data as { moduleRan?: unknown } | undefined)?.moduleRan,
          origin: moduleRequest?.origin,
        };
      } finally {
        await page.close();
        await servers.close();
      }
    }
    fact('module script ran, Origin header sent', outcome);
    // §6.3: a game's own files are same-origin to it, so the module runs whatever the header says.
    expect(outcome['with *']?.moduleRan).toBe(true);
    expect(outcome.without?.moduleRan).toBe(true);
  });

  test('#hub=: the game reads the hub origin from the fragment, encoded or not', async ({ browser }) => {
    const servers = await startServers(probes, PROBE_VERSION);
    try {
      const outcome: Record<string, { hash: unknown; read: string | undefined }> = {};
      for (const encodeHub of [true, false]) {
        const page = await browser.newPage();
        try {
          const hub = await openHub(page, servers, { gameUrl: probeUrl(servers, 'hash.html'), encodeHub });
          const hash = (await probeMessage(hub, 'hash'))?.data as { hash?: unknown } | undefined;
          outcome[encodeHub ? 'encoded' : 'raw'] = {
            hash: hash?.hash,
            read: typeof hash?.hash === 'string' ? hubOriginFromHash(hash.hash) : undefined,
          };
        } finally {
          await page.close();
        }
      }
      fact('location.hash and the origin the SDK reads', outcome);
      expect(outcome.encoded?.read).toBe(servers.hub.origin);
      expect(outcome.raw?.read).toBe(servers.hub.origin);
    } finally {
      await servers.close();
    }
  });

  test('self-navigation and a transferred MessagePort (Q-023 option 1)', async ({ page }) => {
    const servers = await startServers(probes, PROBE_VERSION);
    try {
      const hub = await openHub(page, servers, { gameUrl: probeUrl(servers, 'port.html') });
      const loaded = (name: string) => async () =>
        (await hub.record()).fromGame.find(
          (m) =>
            (m.data as { probe?: unknown; page?: unknown })?.probe === 'loaded' &&
            (m.data as { page?: unknown }).page === name,
        );
      const first = await until(loaded('first'), Boolean);
      expect(first, 'the first document did not load').toBeTruthy();

      // The hub transfers a port; the first document says hello on it and, on "ack", navigates its own frame.
      await page.evaluate((gameOrigin) => {
        const state = { onPort: [] as unknown[], closed: false, navigatedAt: -1 };
        const channel = new MessageChannel();
        channel.port1.onmessage = (event) => {
          state.onPort.push(event.data);
          if ((event.data as { from?: unknown })?.from === 'first') channel.port1.postMessage('ack');
        };
        channel.port1.addEventListener('close', () => {
          state.closed = true;
        });
        Object.assign(window, { portProbe: { state, port: channel.port1 } });
        const frame = document.querySelector('iframe') as HTMLIFrameElement;
        frame.contentWindow?.postMessage({ probe: 'port' }, gameOrigin, [channel.port2]);
      }, servers.games.origin);
      const after = await until(loaded('after'), Boolean);
      expect(after, 'the frame did not navigate itself').toBeTruthy();

      // The hub posts on its port after the navigation, then asks the new document what it received.
      await page.evaluate(() => {
        const probe = (
          window as unknown as { portProbe: { state: { navigatedAt: number; onPort: unknown[] }; port: MessagePort } }
        ).portProbe;
        probe.state.navigatedAt = probe.state.onPort.length;
        probe.port.postMessage('after-navigation');
      });
      await page.waitForTimeout(500);
      await page.evaluate(
        (gameOrigin) =>
          (document.querySelector('iframe') as HTMLIFrameElement).contentWindow?.postMessage(
            { probe: 'report' },
            gameOrigin,
          ),
        servers.games.origin,
      );
      const report = (await probeMessage(hub, 'after-report'))?.data as
        | { received: { data: unknown; ports: number }[] }
        | undefined;
      const state = await page.evaluate(
        () =>
          (window as unknown as { portProbe: { state: { onPort: unknown[]; closed: boolean; navigatedAt: number } } })
            .portProbe.state,
      );

      const outcome = {
        firstOrigin: first?.origin,
        firstOnPort: state.onPort.slice(0, state.navigatedAt),
        afterOrigin: after?.origin,
        afterPassesSourceCheck: Boolean(after),
        onPortAfterNavigation: state.onPort.slice(state.navigatedAt),
        afterDocumentReceived: report?.received.map((m) => ({ data: m.data, ports: m.ports })),
        port1CloseEvent: state.closed,
      };
      fact('self-navigation and MessagePort', outcome);

      // §6.1: the new document has the game's origin again, and the iframe's contentWindow is the same object, so it
      // passes both checks of §6.2.
      expect(outcome.firstOrigin).toBe(servers.games.origin);
      expect(outcome.afterOrigin).toBe(servers.games.origin);
      // Q-023 option 1: the port works with the first document and stays with it.
      expect(outcome.firstOnPort).toEqual([{ from: 'first' }]);
      expect(outcome.onPortAfterNavigation).toEqual([]);
      expect(report, 'the new document did not report').toBeDefined();
      expect(report?.received.filter((m) => m.ports > 0 || m.data === 'after-navigation')).toEqual([]);
    } finally {
      await servers.close();
    }
  });
  test("the hub's document is out of reach of the game", async ({ page }) => {
    const servers = await startServers(probes, PROBE_VERSION);
    try {
      const hub = await openHub(page, servers, { gameUrl: probeUrl(servers, 'parent.html') });
      const report = (await probeMessage(hub, 'parent'))?.data as Record<string, unknown> | undefined;
      fact("reading the hub's document from the game", report);
      // §6.1: allow-same-origin keeps the game's own origin, never the hub's.
      expect(report?.location).toEqual({ threw: 'SecurityError' });
      expect(report?.document).toEqual({ threw: 'SecurityError' });
      expect(report?.storage).toEqual({ threw: 'SecurityError' });
    } finally {
      await servers.close();
    }
  });

  test("connect-src 'self': the game fetches its own files", async ({ page }) => {
    const servers = await startServers(probes, PROBE_VERSION);
    try {
      const hub = await openHub(page, servers, { gameUrl: probeUrl(servers, 'fetch.html') });
      const report = (await probeMessage(hub, 'fetch'))?.data as Record<string, unknown> | undefined;
      const frame = await hub.frameRecord();
      fact("fetch() of the game's own data.json", { report, violations: frame.violations });
      // §6.3: with a real origin, 'self' matches the game's files.
      expect(report?.result).toEqual({ status: 200, body: { probe: 'data' } });
      expect(frame.violations).toEqual([]);
    } finally {
      await servers.close();
    }
  });

  test("worker-src 'self': a worker from the game's folder runs", async ({ page }) => {
    const servers = await startServers(probes, PROBE_VERSION);
    try {
      const hub = await openHub(page, servers, { gameUrl: probeUrl(servers, 'worker.html') });
      const report = (await probeMessage(hub, 'worker'))?.data as Record<string, unknown> | undefined;
      const frame = await hub.frameRecord();
      fact("new Worker('./worker-script.js')", { report, violations: frame.violations });
      // §11: a worker from the game's folder is same-origin and allowed by worker-src 'self'.
      expect(report?.result).toEqual({ ran: 'worker ran' });
      expect(frame.violations).toEqual([]);
    } finally {
      await servers.close();
    }
  });
});
