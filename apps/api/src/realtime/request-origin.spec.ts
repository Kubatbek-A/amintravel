import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { comesFromSite, isTrustedProxy, siteOrigin } from './request-origin.js';

/** A request as the HTTP server gives it to the upgrade: headers and the peer's address. */
const request = (remoteAddress: string, headers: Record<string, string>) =>
  ({ headers, socket: { remoteAddress } }) as unknown as IncomingMessage;

describe('the origin of a WebSocket request', () => {
  it.each([
    ['127.0.0.1', true],
    ['::1', true],
    ['::ffff:172.18.0.5', true],
    ['10.1.2.3', true],
    ['192.168.1.20', true],
    ['fd12:3456::1', true],
    ['172.32.0.1', false],
    ['203.0.113.7', false],
    ['::ffff:203.0.113.7', false],
    ['2001:db8::1', false],
    ['not an address', false],
  ])('trusts %s as a proxy: %s', (address, trusted) => {
    expect(isTrustedProxy(address)).toBe(trusted);
  });

  it('takes the scheme and host a trusted proxy forwards, the last of each', () => {
    const forwarded = {
      host: 'web:3000',
      'x-forwarded-proto': 'http, https',
      'x-forwarded-host': 'evil.example, admin.example',
    };

    expect(siteOrigin(request('172.18.0.5', forwarded))).toBe('https://admin.example');
    expect(siteOrigin(request('203.0.113.7', forwarded))).toBe('http://web:3000');
  });

  it('admits a page of this site only, and nothing without an Origin', () => {
    const site = { host: '127.0.0.1:3000' };

    expect(comesFromSite(request('127.0.0.1', { ...site, origin: 'http://127.0.0.1:3000' }))).toBe(
      true,
    );
    expect(comesFromSite(request('127.0.0.1', { ...site, origin: 'https://evil.example' }))).toBe(
      false,
    );
    expect(comesFromSite(request('127.0.0.1', { ...site, origin: 'null' }))).toBe(false);
    expect(comesFromSite(request('127.0.0.1', site))).toBe(false);
  });
});
