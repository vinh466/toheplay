// Which deployed stack the E2E suite may drive, and how Chromium reaches it (packets K5b, B11, review round 2, L6;
// K9b, E3 and E4). No heavy imports, so the unit tests check it on Node.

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

/**
 * Where the browser connects for a deployed stack on port 443, as `127.0.0.1:<port>`: the k3d cluster's load balancer
 * (packet K9b, E3). The stack's origins keep the default port, as the API's origin check and the games' frame-ancestors
 * expect; only the connection goes elsewhere, like `curl --connect-to`.
 */
export const CONNECT_TO_ENV = 'TOHE_E2E_CONNECT_TO';

/**
 * Refuses a deployed stack that is not on this machine: its host must be `localhost` or a `*.localhost` name (packet
 * K9b, E4). The suite makes invites and profiles in that stack's database, so it never drives a shared one.
 */
export function refuseNonLocal(origin: string): void {
  const { hostname } = new URL(origin);
  if (hostname !== 'localhost' && !hostname.endsWith('.localhost')) {
    throw new Error(`e2e: ${BASE_URL_ENV} must be a localhost or *.localhost origin, not ${hostname}`);
  }
}

/**
 * Chromium's `--host-resolver-rules` for a deployed stack on the default port: the players' host and every `*.<host>`
 * (each game's `game-<id>.<host>`, ADR-0010) on 443 go to `TOHE_E2E_CONNECT_TO`. Without a port in the base URL, the
 * address is required, so the suite never reaches whatever else listens on this machine's port 443. Nothing when the
 * base URL names a port.
 */
export function deployedChromiumArgs(
  baseUrl: string | undefined,
  env: Readonly<Record<string, string | undefined>>,
): string[] {
  if (!baseUrl) return [];
  const url = new URL(baseUrl);
  const connectTo = env[CONNECT_TO_ENV];
  if (url.port !== '') {
    if (connectTo) throw new Error(`e2e: ${CONNECT_TO_ENV} needs a ${BASE_URL_ENV} on the default port`);
    return [];
  }
  if (!connectTo) {
    throw new Error(`e2e: ${BASE_URL_ENV} on port 443 needs ${CONNECT_TO_ENV}=127.0.0.1:<port>, the stack's edge`);
  }
  if (!/^127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(connectTo)) {
    throw new Error(`e2e: ${CONNECT_TO_ENV} must be 127.0.0.1:<port>, not ${connectTo}`);
  }
  const host = url.hostname;
  return [`--host-resolver-rules=MAP ${host}:443 ${connectTo}, MAP *.${host}:443 ${connectTo}`];
}
