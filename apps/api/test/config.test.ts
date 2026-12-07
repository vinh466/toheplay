import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/platform/config.ts';

const DATABASE_URL = 'postgres://user:secret-password@127.0.0.1:55432/toheplay';

describe('loadConfig', () => {
  it('applies the defaults', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      databaseUrl: DATABASE_URL,
      host: '127.0.0.1',
      port: 7100,
      logLevel: 'info',
      playersOrigin: 'https://toheplay.localhost:8443',
      trustedProxyHops: 1,
    });
  });

  it('reads every variable', () => {
    expect(
      loadConfig({
        DATABASE_URL: 'postgresql://db.internal/tohe',
        TOHE_API_HOST: '0.0.0.0',
        TOHE_API_PORT: '8080',
        LOG_LEVEL: 'debug',
        TOHE_PLAYERS_ORIGIN: 'https://tohe.example',
        TOHE_TRUSTED_PROXY_HOPS: '2',
      }),
    ).toEqual({
      databaseUrl: 'postgresql://db.internal/tohe',
      host: '0.0.0.0',
      port: 8080,
      logLevel: 'debug',
      playersOrigin: 'https://tohe.example',
      trustedProxyHops: 2,
    });
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it.each([
    ['DATABASE_URL', 'mysql://127.0.0.1/toheplay'],
    ['DATABASE_URL', 'not a url'],
    ['TOHE_API_PORT', '0'],
    ['TOHE_API_PORT', '65536'],
    ['TOHE_API_PORT', '71.5'],
    ['TOHE_API_PORT', 'http'],
    ['TOHE_API_HOST', ''],
    ['LOG_LEVEL', 'verbose'],
    ['TOHE_PLAYERS_ORIGIN', 'http://toheplay.localhost:8443'],
    ['TOHE_PLAYERS_ORIGIN', 'https://toheplay.localhost:8443/'],
    ['TOHE_PLAYERS_ORIGIN', 'https://toheplay.localhost:8443/play'],
    ['TOHE_PLAYERS_ORIGIN', 'toheplay.localhost'],
    ['TOHE_TRUSTED_PROXY_HOPS', '-1'],
    ['TOHE_TRUSTED_PROXY_HOPS', '1.5'],
    ['TOHE_TRUSTED_PROXY_HOPS', '11'],
  ])('rejects %s=%j', (name, value) => {
    expect(() => loadConfig({ DATABASE_URL, [name]: value })).toThrow(
      new RegExp(`^invalid configuration:\\n  ${name}:`),
    );
  });

  it('never repeats the value of a variable in its error', () => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL: 'mysql://user:secret-password@host/db' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/DATABASE_URL/);
    expect(message).not.toMatch(/secret-password/);
  });
});
