import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Secret } from '../../config/secret.js';

/**
 * The header Meta signs a webhook with (docs/discovery/10-instagram-unified-login.md, section 4):
 * `sha256=<hex of HMAC-SHA256 of the body>`, the key being the secret of the Meta app.
 */
export const INSTAGRAM_SIGNATURE_HEADER = 'x-hub-signature-256';

/** `sha256=` and 64 hex digits. */
const SIGNATURE = /^sha256=([0-9a-f]{64})$/i;

/**
 * Whether the body of a webhook is the one Meta signed with the app's secret: HMAC-SHA256 of the
 * bytes as they came, before any parsing, compared in constant time. A signature that is missing
 * or malformed is never valid.
 */
export function hasValidInstagramSignature(
  body: Buffer,
  signature: string | undefined,
  secret: Secret,
): boolean {
  const hex = signature === undefined ? undefined : SIGNATURE.exec(signature.trim())?.[1];
  if (hex === undefined) return false;
  const expected = createHmac('sha256', secret.reveal()).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(hex, 'hex'));
}

/** Whether two words are the same, in constant time whatever their lengths. */
export function sameWord(given: string, expected: Secret): boolean {
  const a = createHmac('sha256', 'instagram-verify-token').update(given).digest();
  const b = createHmac('sha256', 'instagram-verify-token').update(expected.reveal()).digest();
  return timingSafeEqual(a, b);
}
