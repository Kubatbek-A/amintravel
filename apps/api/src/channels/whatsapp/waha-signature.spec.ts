import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { hasValidWahaSignature } from './waha-signature.js';

const KEY = new Secret('test-webhook-key-0123456789abcdef0123');
const body = Buffer.from('{"id":"evt_01","event":"message.any","payload":{}}');
const sign = (bytes: Buffer, key = KEY.reveal()) =>
  createHmac('sha512', key).update(bytes).digest('hex');

describe('the signature of a WAHA webhook', () => {
  it('accepts the HMAC-SHA512 of the body as it came, in either case of hex', () => {
    expect(hasValidWahaSignature(body, sign(body), 'sha512', KEY)).toBe(true);
    expect(hasValidWahaSignature(body, sign(body).toUpperCase(), 'SHA512', KEY)).toBe(true);
    expect(hasValidWahaSignature(body, sign(body), undefined, KEY)).toBe(true);
  });

  it('refuses a body changed after signing, even by a space', () => {
    const changed = Buffer.from('{"id":"evt_01", "event":"message.any","payload":{}}');

    expect(hasValidWahaSignature(changed, sign(body), 'sha512', KEY)).toBe(false);
  });

  it('refuses a body signed with another key', () => {
    expect(
      hasValidWahaSignature(body, sign(body, 'another-key-0123456789abcdef0123'), 'sha512', KEY),
    ).toBe(false);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['too short', sign(body).slice(0, 127)],
    ['not hex', `${sign(body).slice(0, 127)}z`],
    ['base64', createHmac('sha512', KEY.reveal()).update(body).digest('base64')],
  ])('refuses a signature that is %s', (_name, signature) => {
    expect(hasValidWahaSignature(body, signature, 'sha512', KEY)).toBe(false);
  });

  it('refuses another algorithm', () => {
    expect(hasValidWahaSignature(body, sign(body), 'sha256', KEY)).toBe(false);
  });
});
