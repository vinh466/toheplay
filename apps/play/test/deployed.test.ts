import { describe, expect, it } from 'vitest';
import { deployedOrigin } from '../e2e/deployed.ts';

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
