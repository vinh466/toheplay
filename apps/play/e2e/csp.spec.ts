// The players' host's Content Security Policy in a browser (packet K9b, E5): the entry page and the hub load under the
// policy the `web` image sends, with no violation (support.ts fails a test on any). Only a deployed stack serves that
// image, so this runs against one (TOHE_E2E_BASE_URL); the harness's own Play server sends no policy.
import { hexToRgb, TOKENS } from '@toheplay/ui/contrast';
import { againstDeployedStack, e2eOrigins } from './harness.ts';
import { expect, test } from './support.ts';

/**
 * The policy deploy/docker/web.Caddyfile sends with `gameOrigins`, its TOHE_GAME_ORIGINS: the chart sets them from
 * `knownGames`, each `https://game-<id>.<players' host>` (ADR-0010, decision 5).
 */
function playersPolicy(gameOrigins: readonly string[]): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src 'self' data: ${gameOrigins.join(' ')}`,
    "font-src 'self'",
    "connect-src 'self'",
    `frame-src ${gameOrigins.join(' ')}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

test.skip(!againstDeployedStack(), "the policy is the web image's: only a deployed stack sends it");

test("the entry page and the hub load under the players' host's policy with no violation", async ({ page }) => {
  const { play: origin, games } = e2eOrigins();
  // The deployed stack's known games are the suite's, each on game-<id>.<players' host>.
  const policy = playersPolicy(Object.values(games));

  const entry = await page.goto(`${origin}/`);
  expect(entry?.status()).toBe(200);
  expect(await entry?.headerValue('content-security-policy')).toBe(policy);
  await expect(page.getByRole('link', { name: 'Vào chơi' })).toBeVisible();
  // The site's stylesheet is a file of its own, which style-src 'self' lets in: its button is styled.
  const styled = `rgb(${hexToRgb(TOKENS.light.brand).join(', ')})`;
  await expect(page.getByRole('link', { name: 'Vào chơi' })).toHaveCSS('background-color', styled);

  const hub = await page.goto(`${origin}/play/`);
  expect(hub?.status()).toBe(200);
  expect(await hub?.headerValue('content-security-policy')).toBe(policy);
  // No profile on this device: the hub's script ran and shows the entry flow.
  await expect(page.getByRole('heading', { name: 'Vào Tò He' })).toBeVisible();
  // The hub's worker registers under worker-src 'self'.
  await expect
    .poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration('/play/'))?.active)))
    .toBe(true);
});
