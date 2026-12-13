// The client IP of identity §6, and the key a rate limiter files it under.
//
// X-Forwarded-For is a list each proxy appends to. With N trusted proxies in front of the API, the entry the last
// trusted proxy added is the N-th from the right; everything left of it was written by the client and is never
// trusted. N is configured per host (TOHE_TRUSTED_PROXY_HOPS for the players' host). With N = 0, a header shorter
// than N, or an entry that is not an IP address, the socket's address is used.
import { isIPv4, isIPv6 } from 'node:net';
import type { Context } from 'hono';

export interface ClientIpInput {
  // Every X-Forwarded-For header of the request, joined with ", " (what Headers.get returns), or undefined.
  readonly forwardedFor: string | undefined;
  // The TCP peer's address, or undefined when there is no socket (a request built in a test).
  readonly socketAddress: string | undefined;
  readonly trustedHops: number;
}

const UNKNOWN = 'unknown';

// The client's address, normalised (an IPv4-mapped IPv6 address becomes IPv4, an IPv6 zone is dropped). Returns
// "unknown" only when neither the header nor the socket gives an address.
export function clientIp({ forwardedFor, socketAddress, trustedHops }: ClientIpInput): string {
  if (trustedHops > 0 && forwardedFor !== undefined) {
    const entries = forwardedFor.split(',').map((entry) => entry.trim());
    const entry = entries.length >= trustedHops ? entries[entries.length - trustedHops] : undefined;
    const address = entry === undefined ? undefined : normaliseAddress(entry);
    if (address !== undefined) return address;
  }
  return (socketAddress === undefined ? undefined : normaliseAddress(socketAddress)) ?? UNKNOWN;
}

// The limiter key of an address: IPv4 whole, IPv6 by its /64 prefix, so rotating addresses inside one allocation
// shares one counter (identity §6, TH-08).
export function ipKey(address: string): string {
  if (!isIPv6(address)) return address;
  const groups = expandIPv6(address);
  return `${groups.slice(0, 4).join(':')}::/64`;
}

// The client IP of a Hono request on @hono/node-server, read through `trustedHops` proxies.
export function requestClientIp(c: Context, trustedHops: number): string {
  return clientIp({ forwardedFor: c.req.header('x-forwarded-for'), socketAddress: socketAddressOf(c), trustedHops });
}

interface NodeBindings {
  readonly incoming?: { readonly socket?: { readonly remoteAddress?: string } };
  readonly server?: NodeBindings;
}

function socketAddressOf(c: Context): string | undefined {
  const env = c.env as NodeBindings | undefined;
  const bindings = env?.server ?? env;
  return bindings?.incoming?.socket?.remoteAddress;
}

function normaliseAddress(raw: string): string | undefined {
  let value = raw;
  // "[2001:db8::1]" as some proxies write it; ports are not accepted.
  if (value.startsWith('[') && value.endsWith(']')) value = value.slice(1, -1);
  const zone = value.indexOf('%');
  if (zone !== -1) value = value.slice(0, zone);
  if (isIPv4(value)) return value;
  if (!isIPv6(value)) return undefined;
  const groups = expandIPv6(value);
  // An IPv4-mapped address (::ffff:a.b.c.d, also written in hex, ::ffff:0102:0304) is that IPv4 address.
  if (groups.slice(0, 5).every((group) => group === '0000') && groups[5] === 'ffff') {
    const high = Number.parseInt(groups[6] ?? '0', 16);
    const low = Number.parseInt(groups[7] ?? '0', 16);
    return [high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');
  }
  return groups.map((group) => group.replace(/^0+(?=.)/, '')).join(':');
}

// Eight lower-case groups of four hex digits. Input must already pass isIPv6.
function expandIPv6(address: string): string[] {
  let value = address.toLowerCase();
  // A trailing dotted IPv4 part ("::ffff:1.2.3.4", "64:ff9b::1.2.3.4") becomes two hex groups.
  const dotted = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  if (dotted?.[1] !== undefined) {
    const [a = 0, b = 0, c = 0, d = 0] = dotted[1].split('.').map(Number);
    const hex = `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
    value = value.slice(0, dotted.index) + hex;
  }
  const [head = '', tail] = value.split('::');
  const left = head === '' ? [] : head.split(':');
  const right = tail === undefined || tail === '' ? [] : tail.split(':');
  const missing = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array<string>(missing).fill('0'), ...right].map((group) => group.padStart(4, '0'));
}
