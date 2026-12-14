// Which deployed stack the E2E suite may drive (packet K5b, B11; review round 2, L6). No heavy imports, so the unit
// tests check it on Node.

/** The players' origin of a deployed stack to test instead of the harness's own. */
export const BASE_URL_ENV = 'TOHE_E2E_BASE_URL';
/** Lets `TOHE_E2E_BASE_URL` name a prod host. */
export const ALLOW_PROD_ENV = 'TOHE_E2E_ALLOW_PROD';

/**
 * The deployed stack's origin. It must be `https://`, and a host that names prod is refused unless
 * `TOHE_E2E_ALLOW_PROD=1`: the tests make invites and profiles in that stack's database.
 */
export function deployedOrigin(baseUrl: string, env: Readonly<Record<string, string | undefined>>): string {
  const url = new URL(baseUrl);
  if (url.protocol !== 'https:') throw new Error(`e2e: ${BASE_URL_ENV} must be an https:// origin`);
  if (/prod/i.test(url.hostname) && env[ALLOW_PROD_ENV] !== '1') {
    throw new Error(
      `e2e: ${BASE_URL_ENV} names a prod host (${url.hostname}), and the suite writes to its database. ` +
        `Set ${ALLOW_PROD_ENV}=1 only if that is really meant.`,
    );
  }
  return url.origin;
}
