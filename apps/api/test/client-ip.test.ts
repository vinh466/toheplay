// Identity spec T-62 (unit), and the request wrapper on top.
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { clientIp, ipKey, requestClientIp } from '../src/platform/client-ip.ts';

describe('client-ip', () => {
  it('keys IPv6 by /64, IPv4 by address; takes the N-th X-Forwarded-For entry from the right for N trusted hops, per host; ignores entries further left; falls back to the socket address', () => {
    // IPv4 by the whole address, IPv6 by its /64.
    expect(ipKey('203.0.113.7')).toBe('203.0.113.7');
    expect(ipKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:0db8:0001:0002::/64');
    expect(ipKey('2001:db8:1:2::1')).toBe(ipKey('2001:db8:1:2:ffff:ffff:ffff:ffff'));
    expect(ipKey('2001:db8:1:2::1')).not.toBe(ipKey('2001:db8:1:3::1'));
    expect(ipKey('::1')).toBe('0000:0000:0000:0000::/64');

    const header = '198.51.100.1, 203.0.113.5, 192.0.2.10';
    // The players' host behind one proxy, and a host with one hop more (the console behind its access proxy).
    expect(clientIp({ forwardedFor: header, socketAddress: '10.0.0.1', trustedHops: 1 })).toBe('192.0.2.10');
    expect(clientIp({ forwardedFor: header, socketAddress: '10.0.0.1', trustedHops: 2 })).toBe('203.0.113.5');
    expect(clientIp({ forwardedFor: header, socketAddress: '10.0.0.1', trustedHops: 3 })).toBe('198.51.100.1');

    // Entries left of the trusted one are the client's own words: changing them changes nothing.
    for (const forged of ['1.2.3.4', '1.2.3.4, 5.6.7.8', 'garbage', '']) {
      expect(clientIp({ forwardedFor: `${forged}, 192.0.2.10`, socketAddress: '10.0.0.1', trustedHops: 1 })).toBe(
        '192.0.2.10',
      );
    }

    // N = 0, no header, a header shorter than N, or an entry that is not an address: the socket address.
    expect(clientIp({ forwardedFor: header, socketAddress: '10.0.0.1', trustedHops: 0 })).toBe('10.0.0.1');
    expect(clientIp({ forwardedFor: undefined, socketAddress: '10.0.0.1', trustedHops: 1 })).toBe('10.0.0.1');
    expect(clientIp({ forwardedFor: '192.0.2.10', socketAddress: '10.0.0.1', trustedHops: 2 })).toBe('10.0.0.1');
    expect(clientIp({ forwardedFor: '192.0.2.10, nonsense', socketAddress: '10.0.0.1', trustedHops: 1 })).toBe(
      '10.0.0.1',
    );
    expect(clientIp({ forwardedFor: undefined, socketAddress: undefined, trustedHops: 1 })).toBe('unknown');

    // Normalised forms: IPv4-mapped IPv6 is IPv4; brackets and zones dropped; IPv6 spelled one way.
    expect(clientIp({ forwardedFor: undefined, socketAddress: '::ffff:192.0.2.1', trustedHops: 0 })).toBe('192.0.2.1');
    expect(clientIp({ forwardedFor: '::ffff:102:304', socketAddress: undefined, trustedHops: 1 })).toBe('1.2.3.4');
    expect(clientIp({ forwardedFor: '::FFFF:c000:0201', socketAddress: undefined, trustedHops: 1 })).toBe('192.0.2.1');
    expect(ipKey(clientIp({ forwardedFor: '::ffff:102:304', socketAddress: undefined, trustedHops: 1 }))).toBe(
      '1.2.3.4',
    );
    expect(clientIp({ forwardedFor: '[2001:db8::1]', socketAddress: undefined, trustedHops: 1 })).toBe(
      '2001:db8:0:0:0:0:0:1',
    );
    expect(clientIp({ forwardedFor: 'fe80::1%eth0', socketAddress: undefined, trustedHops: 1 })).toBe(
      'fe80:0:0:0:0:0:0:1',
    );
    expect(clientIp({ forwardedFor: '2001:DB8:0:0::1', socketAddress: undefined, trustedHops: 1 })).toBe(
      clientIp({ forwardedFor: '2001:db8::1', socketAddress: undefined, trustedHops: 1 }),
    );
  });

  it('reads the header and the node socket of a Hono request', async () => {
    const app = new Hono().get('/', (c) => c.text(requestClientIp(c, 1)));
    const env = { incoming: { socket: { remoteAddress: '::ffff:127.0.0.1' } } };
    const viaProxy = await app.request('/', { headers: { 'x-forwarded-for': '1.1.1.1, 192.0.2.44' } }, env);
    expect(await viaProxy.text()).toBe('192.0.2.44');
    const direct = await app.request('/', {}, env);
    expect(await direct.text()).toBe('127.0.0.1');
    const noSocket = await app.request('/');
    expect(await noSocket.text()).toBe('unknown');
  });
});
