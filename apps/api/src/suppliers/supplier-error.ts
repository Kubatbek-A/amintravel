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

/**
 * Text that came from a supplier (an error message, a status line) made safe to keep in an error
 * and a log line: every given secret (as is and URL-encoded) and any `oauth_token=` value are
 * replaced, whitespace is collapsed, the length is capped.
 */
export function sanitizeDetail(text: string, secrets: readonly string[] = []): string {
  let safe = text;
  for (const secret of secrets) {
    if (secret === '') continue;
    for (const form of new Set([secret, encodeURIComponent(secret)])) {
      safe = safe.replaceAll(form, REDACTED);
    }
  }
  safe = safe
    .replace(/(oauth_token=)[^&\s"'<>]*/gi, `$1${REDACTED}`)
    .replace(/\s+/g, ' ')
    .trim();
  return safe.length > MAX_DETAIL_LENGTH ? `${safe.slice(0, MAX_DETAIL_LENGTH)}…` : safe;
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
  }
}
