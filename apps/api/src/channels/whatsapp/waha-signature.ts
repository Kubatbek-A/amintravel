import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Secret } from '../../config/secret.js';

/**
 * The headers WAHA signs a webhook with (docs/discovery/07-channels-refresh.md, section 3.4): the
 * HMAC of the body in hex, and its algorithm, `sha512`.
 */
export const WAHA_HMAC_HEADER = 'x-webhook-hmac';
export const WAHA_HMAC_ALGORITHM_HEADER = 'x-webhook-hmac-algorithm';

/** A SHA-512 HMAC in hex: 128 hex digits. */
const SHA512_HEX = /^[0-9a-f]{128}$/i;

/**
 * Whether the body of a webhook is the one WAHA signed with our key: HMAC-SHA512 of the bytes as
 * they came, before any parsing, compared in constant time. An algorithm other than `sha512`, or
 * a signature that is missing or malformed, is never valid.
 */
export function hasValidWahaSignature(
  body: Buffer,
  signature: string | undefined,
  algorithm: string | undefined,
  key: Secret,
): boolean {
  if (signature === undefined || !SHA512_HEX.test(signature)) return false;
  if (algorithm !== undefined && algorithm.toLowerCase() !== 'sha512') return false;
  const expected = createHmac('sha512', key.reveal()).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
