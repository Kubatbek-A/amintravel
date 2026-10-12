import type { IncomingMessage } from 'node:http';
import { BlockList, isIPv4, isIPv6 } from 'node:net';
import type { TLSSocket } from 'node:tls';

/**
 * The peers allowed to say through X-Forwarded-* headers what the browser asked for: loopback and
 * private networks (the reverse proxy on the Docker network) — the same as TRUSTED_PROXIES of the
 * HTTP application (`loopback`, `uniquelocal`), which Fastify applies to every other request.
 */
const TRUSTED = new BlockList();
TRUSTED.addSubnet('127.0.0.0', 8, 'ipv4');
TRUSTED.addSubnet('10.0.0.0', 8, 'ipv4');
TRUSTED.addSubnet('172.16.0.0', 12, 'ipv4');
TRUSTED.addSubnet('192.168.0.0', 16, 'ipv4');
TRUSTED.addAddress('::1', 'ipv6');
TRUSTED.addSubnet('fc00::', 7, 'ipv6');

/** True for an address the reverse proxy may have: loopback or a private network. */
export function isTrustedProxy(address: string | undefined): boolean {
  if (address === undefined) return false;
  // An IPv4 peer of a dual-stack socket: `::ffff:172.18.0.5`.
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address)?.[1];
  if (mapped !== undefined) return TRUSTED.check(mapped, 'ipv4');
  if (isIPv4(address)) return TRUSTED.check(address, 'ipv4');
  if (isIPv6(address)) return TRUSTED.check(address, 'ipv6');
  return false;
}

/** The last value of a header a proxy may have appended to: `a, b` → `b`. */
function lastValue(header: string | string[] | undefined): string | undefined {
  const text = Array.isArray(header) ? header.at(-1) : header;
  const value = text?.split(',').at(-1)?.trim();
  return value === '' ? undefined : value;
}

/**
 * The origin of this site as the browser sees it, the way Fastify reads `request.protocol` and
 * `request.host` for any other request (SameOriginGuard): the forwarded scheme and host when a
 * trusted proxy sent the request, the connection's own otherwise.
 */
export function siteOrigin(request: IncomingMessage): string {
  const trusted = isTrustedProxy(request.socket.remoteAddress);
  const encrypted = (request.socket as Partial<TLSSocket>).encrypted === true;
  const scheme =
    (trusted ? lastValue(request.headers['x-forwarded-proto']) : undefined) ??
    (encrypted ? 'https' : 'http');
  const host =
    (trusted ? lastValue(request.headers['x-forwarded-host']) : undefined) ??
    request.headers.host ??
    '';
  return `${scheme}://${host}`;
}

/**
 * True when the request comes from a page of this site. A browser sends `Origin` with every
 * WebSocket it opens: a request without one is not the admin panel's, and a page of another site
 * (Cross-Site WebSocket Hijacking — the browser would send the manager's cookie) is refused.
 */
export function comesFromSite(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (origin === undefined) return false;
  try {
    return new URL(origin).origin === new URL(siteOrigin(request)).origin;
  } catch {
    return false;
  }
}
