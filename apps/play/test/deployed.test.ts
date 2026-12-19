import { describe, expect, it } from 'vitest';
import { deployedChromiumArgs, deployedOrigin, refuseNonLocal } from '../e2e/deployed.ts';

describe('deployedOrigin (TOHE_E2E_BASE_URL)', () => {
  it('takes an https origin', () => {
    expect(deployedOrigin('https://play.k3d.localhost:8443/play/', {})).toBe('https://play.k3d.localhost:8443');
  });

  it('refuses http', () => {
    expect(() => deployedOrigin('http://play.k3d.localhost', {})).toThrow(/https/);
  });

  it('refuses a host that names prod, unless TOHE_E2E_ALLOW_PROD=1', () => {
    expect(() => deployedOrigin('https://tohe-prod.example', {})).toThrow(/prod/);
    expect(() => deployedOrigin('https://PROD.example', { TOHE_E2E_ALLOW_PROD: 'yes' })).toThrow(/prod/);
    expect(deployedOrigin('https://tohe-prod.example', { TOHE_E2E_ALLOW_PROD: '1' })).toBe('https://tohe-prod.example');
  });
});

describe('refuseNonLocal', () => {
  it('takes localhost and *.localhost', () => {
    expect(() => refuseNonLocal('https://localhost:8443')).not.toThrow();
    expect(() => refuseNonLocal('https://toheplay.localhost')).not.toThrow();
  });

  it('refuses any other host, a lookalike included', () => {
    expect(() => refuseNonLocal('https://toheplay.io.vn')).toThrow(/localhost/);
    expect(() => refuseNonLocal('https://localhost.example.com')).toThrow(/localhost/);
  });
});

describe('deployedChromiumArgs (TOHE_E2E_CONNECT_TO)', () => {
  it('adds nothing in-process or on an explicit port', () => {
    expect(deployedChromiumArgs(undefined, {})).toEqual([]);
    expect(deployedChromiumArgs('https://toheplay.localhost:8443', {})).toEqual([]);
  });

  it("maps the players' host and its games to the edge on port 443", () => {
    expect(deployedChromiumArgs('https://toheplay.localhost', { TOHE_E2E_CONNECT_TO: '127.0.0.1:40123' })).toEqual([
      '--host-resolver-rules=MAP toheplay.localhost:443 127.0.0.1:40123, MAP *.toheplay.localhost:443 127.0.0.1:40123',
    ]);
  });

  it('maps the in-cluster sign-in provider to its port-forward, when both of its settings are given', () => {
    const env = {
      TOHE_E2E_CONNECT_TO: '127.0.0.1:40123',
      TOHE_E2E_IDP_HOST: 'mock-idp.idp.svc.cluster.local:8080',
      TOHE_E2E_IDP_CONNECT_TO: '127.0.0.1:40124',
    };
    expect(deployedChromiumArgs('https://toheplay.localhost', env)).toEqual([
      '--host-resolver-rules=MAP toheplay.localhost:443 127.0.0.1:40123, MAP *.toheplay.localhost:443 127.0.0.1:40123, ' +
        'MAP mock-idp.idp.svc.cluster.local:8080 127.0.0.1:40124',
    ]);
    const { TOHE_E2E_IDP_CONNECT_TO: _, ...half } = env;
    expect(() => deployedChromiumArgs('https://toheplay.localhost', half)).toThrow(/go together/);
    expect(() =>
      deployedChromiumArgs('https://toheplay.localhost', { ...env, TOHE_E2E_IDP_CONNECT_TO: '10.0.0.5:8080' }),
    ).toThrow(/127\.0\.0\.1/);
    expect(() =>
      deployedChromiumArgs('https://toheplay.localhost', { ...env, TOHE_E2E_IDP_HOST: 'mock idp, MAP * 1.2.3.4' }),
    ).toThrow(/<host>:<port>/);
  });

  it('refuses port 443 without the edge, an edge off loopback, or both a port and an edge', () => {
    expect(() => deployedChromiumArgs('https://toheplay.localhost', {})).toThrow(/needs TOHE_E2E_CONNECT_TO/);
    expect(() => deployedChromiumArgs('https://toheplay.localhost', { TOHE_E2E_CONNECT_TO: '10.0.0.5:443' })).toThrow(
      /127\.0\.0\.1/,
    );
    expect(() =>
      deployedChromiumArgs('https://toheplay.localhost:8443', { TOHE_E2E_CONNECT_TO: '127.0.0.1:40123' }),
    ).toThrow(/default port/);
  });
});
