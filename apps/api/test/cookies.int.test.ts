// Identity spec §10: T-19, the API reads only `__Host-` cookies (§5.2; ADR-0008 §6, condition 2), and no code outside
// platform/http.ts reads or sets a cookie (packet K8b, B6).
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  call,
  count,
  DEVICE_COOKIE_NAME,
  devicesOf,
  getMe,
  type Harness,
  LINK_CODES_PATH,
  newPlayer,
  redeem,
  startHarness,
} from './support/identity-harness.ts';

let h: Harness;

beforeAll(async () => {
  h = await startHarness();
});

afterAll(async () => {
  await h?.stop();
});

beforeEach(async () => {
  await h.owner.resetLimits();
});

const SOURCE_ROOT = fileURLToPath(new URL('../src/', import.meta.url));

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.[cm]?[jt]sx?$/.test(name)) out.push(path);
  }
  return out;
}

describe('cookies.int', () => {
  it('a valid credential in a cookie without the __Host- prefix is ignored; no code outside platform/http.ts reads a cookie', async () => {
    const player = await newPlayer(h);
    const forged = randomBytes(32).toString('base64url');
    const me = { status: 200, body: { profileId: player.profileId } };
    const none = { status: 404, body: { error: 'not_found' } };

    // What a game's origin under the players' domain could set: plain and __Secure- cookies of the same name.
    for (const cookieHeader of [
      `tohe_dev=${player.cookie}`,
      `__Secure-tohe_dev=${player.cookie}`,
      `__host-tohe_dev=${player.cookie}`,
      `${DEVICE_COOKIE_NAME}=${forged}; tohe_dev=${player.cookie}`,
    ]) {
      expect(await getMe(h.app, undefined, { cookieHeader }), cookieHeader).toMatchObject(none);
      expect(await call(h.app, 'POST', LINK_CODES_PATH, {}, { cookieHeader }), cookieHeader).toMatchObject(none);
    }
    expect(
      await getMe(h.app, undefined, { cookieHeader: `tohe_dev=${forged}; ${DEVICE_COOKIE_NAME}=${player.cookie}` }),
    ).toMatchObject(me);

    // A redemption with only a plain cookie does not switch that device: it makes a new one.
    const [deviceId] = await devicesOf(h.db, player.profileId);
    const devices = await count(h.db, 'devices');
    const invite = await h.owner.createInvite();
    const redeemed = await redeem(h.app, { code: invite.code }, { cookieHeader: `tohe_dev=${player.cookie}` });
    expect(redeemed.status).toBe(201);
    expect(await count(h.db, 'devices')).toBe(devices + 1);
    expect(await devicesOf(h.db, player.profileId)).toEqual([deviceId]);
    expect(await getMe(h.app, player.cookie)).toMatchObject(me);

    // The rule holds for later code too: only platform/http.ts imports hono/cookie or reads the Cookie header.
    const readers: string[] = [];
    for (const file of sources(SOURCE_ROOT)) {
      const text = readFileSync(file, 'utf8');
      const reads =
        /['"]hono\/cookie['"]/.test(text) ||
        /\b(getCookie|getSignedCookie|setCookie|setSignedCookie|deleteCookie)\b/.test(text) ||
        /(header|headers\.get)\(\s*['"](set-)?cookie['"]/i.test(text);
      if (reads) readers.push(relative(SOURCE_ROOT, file).split('\\').join('/'));
    }
    expect(readers).toEqual(['platform/http.ts']);
  });
});
