/**
 * The error kinds every supplier adapter reduces its failures to (spec, section 5). The search
 * reacts to the kind, never to a supplier's own codes: `narrow_range` — one retry over a smaller
 * range; `no_results` — an empty answer, not a failure; the rest — the supplier is left out and
 * the result is marked partial.
 */
export const SUPPLIER_ERROR_CODES = [
  /** The supplier refused our token (unknown token, IP not in the token's list, wrong scope). */
  'auth',
  /** No complete answer within the time limit. */
  'timeout',
  /** The supplier rejected a parameter of the request. */
  'bad_request',
  /** The date or nights range is wider than the supplier allows. */
  'narrow_range',
  /** The request was fine; nothing matches it. */
  'no_results',
  /** The supplier could not be reached or answered with a server error. */
  'unavailable',
  /** An answer we do not understand: unknown error code, unexpected form, oversize. */
  'unknown',
] as const;
export type SupplierErrorCode = (typeof SUPPLIER_ERROR_CODES)[number];

/** Longest `detail` an error keeps; the rest is cut and marked with `…`. */
export const MAX_DETAIL_LENGTH = 200;

const REDACTED = '[redacted]';

/** A character as a regular expression: literal, with `\` before the ones that need it. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/**
 * One character of a secret in every form a supplier could echo it in: as is, percent-encoded
 * (its UTF-8 bytes, any case), `+` for a space (URLSearchParams), `\/` for a slash (PHP's
 * json_encode), and a JSON `\uXXXX` escape (PHP escapes non-ASCII so); `"` and `\` JSON-escaped.
 * The whole pattern is matched ignoring case, which also covers lowercase percent-encoding.
 */
function characterForms(character: string): string {
  const forms = [literal(character)];
  const bytes = [...new TextEncoder().encode(character)];
  forms.push(bytes.map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join(''));
  if (character === ' ') forms.push('\\+');
  if (character === '/') forms.push('\\\\/');
  if (character === '"' || character === '\\') forms.push(`\\\\${literal(character)}`);
  // JSON's `\uXXXX`, one per UTF-16 code unit (two for a code point outside the BMP).
  const units = Array.from({ length: character.length }, (_, index) => character.charCodeAt(index));
  forms.push(units.map((unit) => `\\\\u${unit.toString(16).padStart(4, '0')}`).join(''));
  return `(?:${forms.join('|')})`;
}

/** A secret in any of the forms of `characterForms`, mixed freely, ignoring case. */
function secretPattern(secret: string): RegExp {
  return new RegExp([...secret].map(characterForms).join(''), 'gi');
}

/**
 * The value of an `oauth_token` parameter, plain (`oauth_token=…` up to `&`) or itself
 * percent-encoded inside another URL (`oauth_token%3D…` up to `%26`).
 */
const OAUTH_TOKEN_VALUE = /(oauth_token(?:=|%3D))(?:(?!%26)[^&\s"'<>])*/gi;

/**
 * Text that came from a supplier (an error message, a status line) made safe to keep in an error
 * and a log line: every given secret (in any encoding we send it in or a supplier could echo it
 * in) and any `oauth_token` value are replaced, whitespace is collapsed, the length is capped.
 * Redaction comes before the cap, so a cap cannot cut a secret into a piece no longer recognised.
 */
export function sanitizeDetail(text: string, secrets: readonly string[] = []): string {
  let safe = text;
  for (const secret of secrets) {
    if (secret === '') continue;
    safe = safe.replace(secretPattern(secret), REDACTED);
  }
  safe = safe.replace(OAUTH_TOKEN_VALUE, `$1${REDACTED}`).replace(/\s+/g, ' ').trim();
  return safe.length > MAX_DETAIL_LENGTH ? `${safe.slice(0, MAX_DETAIL_LENGTH)}…` : safe;
}

/**
 * Whether `text` holds one of `secrets` in any form of `characterForms` (ignoring case) or an
 * `oauth_token` parameter: what `sanitizeDetail` would redact. For a text that is kept whole or
 * not at all — a link to a photo of a supplier (stage 5, part 6).
 */
export function revealsSecret(text: string, secrets: readonly string[]): boolean {
  if (text.search(OAUTH_TOKEN_VALUE) !== -1) return true;
  return secrets.some((secret) => secret !== '' && text.search(secretPattern(secret)) !== -1);
}

export interface SupplierErrorOptions {
  code: SupplierErrorCode;
  /** The supplier's method the request called (`SearchTour_TOWNFROMS`). */
  action: string;
  /** The supplier's own numeric error code, when it sent one. */
  samoCode?: number;
  /** HTTP status of the answer, when there was one. */
  httpStatus?: number;
  /** A short explanation; run through `sanitizeDetail` with the token before it gets here. */
  detail?: string;
  /**
   * A `timeout` of ours: the call waited for a free slot (our own requests to this supplier held
   * them all), so the supplier never got the whole time limit. Not the supplier's failure.
   */
  busy?: boolean;
}

/**
 * A failed request to a supplier. It carries no request URL, no parameters, no response body and
 * no `cause`: the token travels in the URL and personal data in parameters and bodies, and the
 * log writes an error's message, stack and causes as they are.
 */
export class SupplierError extends Error {
  override readonly name = 'SupplierError';
  readonly code: SupplierErrorCode;
  readonly action: string;
  readonly samoCode: number | undefined;
  readonly httpStatus: number | undefined;
  readonly detail: string | undefined;
  /** The time ran out in the queue for our own slots, not at the supplier (`timeout` only). */
  readonly busy: boolean;

  constructor(options: SupplierErrorOptions) {
    const detail = options.detail === undefined ? undefined : sanitizeDetail(options.detail);
    const facts = [
      options.samoCode === undefined ? undefined : `SAMO error ${options.samoCode}`,
      options.httpStatus === undefined ? undefined : `HTTP ${options.httpStatus}`,
      detail,
    ].filter((fact) => fact !== undefined && fact !== '');
    super(
      `supplier request ${options.action} failed: ${options.code}${facts.length > 0 ? ` (${facts.join('; ')})` : ''}`,
    );
    this.code = options.code;
    this.action = options.action;
    this.samoCode = options.samoCode;
    this.httpStatus = options.httpStatus;
    this.detail = detail;
    this.busy = options.busy === true;
  }
}
