import { isIP } from 'node:net';
import type { SupplierErrorCode } from '../supplier-error.js';

/**
 * SAMO error codes we know and what they mean for us: the table «Ошибки» of
 * `docs/discovery/06-samo-api-reference.md`, section 1 (price search errors, as refined in SAMO
 * 2022.09, and 5000033 from 2025.09). A code not listed here is `unknown`.
 */
export const SAMO_ERROR_KINDS: ReadonlyMap<number, SupplierErrorCode> = new Map([
  // Prices were found by the first stage, none survived the second (places, stop-sale).
  [2, 'no_results'],
  // No additional data found.
  [3, 'no_results'],
  // Narrow the dates / the nights / the dates or the nights.
  [101, 'narrow_range'],
  [102, 'narrow_range'],
  [105, 'narrow_range'],
  // No tours, tour not found, no programs, no hotels matching the filters.
  [2101, 'no_results'],
  [2102, 'no_results'],
  [2105, 'no_results'],
  [2110, 'no_results'],
  // A filter value the supplier does not accept: promotion, program group, currency, meal,
  // room, category, tour start from / till / both, duration.
  [2103, 'bad_request'],
  [2104, 'bad_request'],
  [2106, 'bad_request'],
  [2107, 'bad_request'],
  [2108, 'bad_request'],
  [2109, 'bad_request'],
  [2111, 'bad_request'],
  [2112, 'bad_request'],
  [2113, 'bad_request'],
  [2114, 'bad_request'],
  // Search is unavailable for this route (Search*_TOURS).
  [5000033, 'no_results'],
  // The flights of a scheduled flight of a draft are being searched (`Booking_GetFreights`, stage
  // 10, part 51; reference, section 16): nothing yet — no failure of the supplier; asked again.
  [5000051, 'no_results'],
]);

export function samoErrorKind(samoCode: number): SupplierErrorCode {
  return SAMO_ERROR_KINDS.get(samoCode) ?? 'unknown';
}

/**
 * Access errors come as text only, every one of them with `apiKey` in it (`apiKey not provided`,
 * `apiKey provided, but invalid, blacklisted address (…)`, `apiKey expired`, …), so the match is
 * by that substring, wherever in the answer the text is.
 */
export function isSamoAuthText(text: string): boolean {
  return text.includes('apiKey');
}

/**
 * The documented access texts: reference, section 1 «Ошибки», «Ошибки авторизации»
 * (onlinest:api:errors).
 */
export const SAMO_AUTH_TEXTS = Object.freeze([
  'apiKey not provided',
  'apiKey provided, but invalid',
  'apiKey provided, but invalid, blacklisted source',
  'apiKey provided, but invalid, blacklisted address',
  'apiKey provided, but invalid, unknown source',
  'apiKey provided, but invalid, contact touroperator',
  'apiKey provided, but insufficient scope',
  'apiKey provided, but invalid, forbidden gateway address',
  'apiKey expired',
] as const);

/** What an access text that is none of the documented ones is reduced to. */
export const UNDOCUMENTED_AUTH_TEXT = 'apiKey refused (an undocumented text)';

/**
 * The detail of an access error, from a plain-text body or a JSON message alike: never the text
 * itself (it can echo the token in any encoding), only the longest documented text it contains
 * (or UNDOCUMENTED_AUTH_TEXT when there is none), and, after
 * `blacklisted address`, the address in parentheses when it is an IPv4 or IPv6 address
 * (`apiKey provided, but invalid, blacklisted address (88.33.77.99)`).
 */
export function samoAuthDetail(text: string): string {
  const [phrase] = SAMO_AUTH_TEXTS.filter((known) => text.includes(known)).sort(
    (one, other) => other.length - one.length,
  );
  if (phrase === undefined) return UNDOCUMENTED_AUTH_TEXT;
  if (phrase.endsWith('blacklisted address')) {
    const after = text.slice(text.indexOf(phrase) + phrase.length);
    const address = /^ \(([0-9A-Fa-f:.]{2,45})\)/.exec(after)?.[1];
    if (address !== undefined && isIP(address) !== 0) return `${phrase} (${address})`;
  }
  return phrase;
}

/** What an answer says about a failure, before it is turned into a SupplierError. */
export interface SamoErrorReport {
  /** The numeric code, when the answer has one. */
  samoCode?: number;
  /** The supplier's text: shown (sanitized) as the error's detail. */
  message: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A code sent as a number or as a string of digits; anything else is no code. */
function numericCode(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  if (typeof value === 'string' && /^\d{1,9}$/.test(value)) return Number(value);
  return undefined;
}

/** What an `error` field holds when there is no error: absent, empty, zero, false or null. */
const NO_ERROR: readonly unknown[] = [undefined, null, '', 0, '0', false];

/** `{ error, message }` (with or without `action`) or `{ error: 'text' }`. */
function reportOf(value: Record<string, unknown>): SamoErrorReport | undefined {
  if (NO_ERROR.includes(value['error'])) return undefined;
  const samoCode = numericCode(value['error']);
  const message = typeof value['message'] === 'string' ? value['message'] : undefined;
  if (samoCode !== undefined) return { samoCode, message: message ?? '' };
  if (typeof value['error'] === 'string') return { message: value['error'] };
  return message === undefined ? undefined : { message };
}

/**
 * Recognizes the three documented forms of an error answer:
 * - `{"Person_Create":{"error":1000204,"action":"Person_Create","message":"…"}}` (onlinest:api);
 * - `{"SearchTour_TOURS":{"error":5000033,"message":"…"}}` (release 2025.09);
 * - `{"error":"…"}` (onlinest:api:processing).
 * The JSON form of the access errors is not documented, so an access text right under the method
 * name (`{"SearchTour_TOWNFROMS":"apiKey …"}`) counts too. Returns undefined for an answer that
 * is not an error.
 */
export function readSamoError(action: string, body: unknown): SamoErrorReport | undefined {
  if (!isRecord(body)) return undefined;
  const underAction = body[action];
  if (typeof underAction === 'string' && isSamoAuthText(underAction)) {
    return { message: underAction };
  }
  if (isRecord(underAction)) {
    const report = reportOf(underAction);
    if (report) return report;
  }
  // No answer under the method, the supplier's words of why under `api` (stage 10, part 41 —
  // Crystal Bay, 2026-12-01: `{"api":{"error":0,"action":"Booking_Init","message":"Module does not
  // exist or is not enabled: Booking;"}}`): a failure in those words, not «the answer has no …».
  const api = body['api'];
  if (
    underAction === undefined &&
    isRecord(api) &&
    typeof api['message'] === 'string' &&
    api['message'].trim() !== ''
  ) {
    return { message: api['message'] };
  }
  return reportOf(body);
}

/**
 * The kind of a recognized error answer with the HTTP status it came with. An access text wins
 * over a code (access errors have no code anyway), and a code over the status. A text without a
 * code that is not about access says nothing by itself: with a success status (the plain-language
 * messages about bad parameters of SAMO 2026.02) it is `unknown`; otherwise the status decides —
 * `{"error":"Service Unavailable"}` from a proxy under a 503 is `unavailable` (httpStatusKind).
 */
export function samoReportKind(report: SamoErrorReport, httpStatus: number): SupplierErrorCode {
  if (isSamoAuthText(report.message)) return 'auth';
  if (report.samoCode !== undefined) return samoErrorKind(report.samoCode);
  return httpStatus >= 200 && httpStatus < 300 ? 'unknown' : httpStatusKind(httpStatus);
}

/**
 * The kind of an answer whose body is not a recognized SAMO error (an HTML page of a proxy, a
 * body that is not JSON): by its HTTP status. 401 and 403 are a refusal of access (the live
 * check of 2026-10-05 got 403 for an address not in the token's list); 408, 429 and 5xx are a
 * server that cannot serve now; anything else — a success status included — is an answer we do
 * not understand.
 */
export function httpStatusKind(status: number): SupplierErrorCode {
  if (status === 401 || status === 403) return 'auth';
  if (status === 408 || status === 429 || status >= 500) return 'unavailable';
  return 'unknown';
}

/**
 * Network failures `fetch` reports (its `TypeError: fetch failed` has the system or undici error
 * as `cause`), by their code only: the error objects themselves carry the request URL.
 */
const NETWORK_TIMEOUT_CODES = new Set([
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

/** The code of a network failure: on the error or on one of its causes, a few levels deep. */
export function networkErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && isRecord(current); depth += 1) {
    const code = current['code'];
    if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(code)) return code;
    current = current['cause'];
  }
  return undefined;
}

export function networkErrorKind(code: string | undefined): SupplierErrorCode {
  return code !== undefined && NETWORK_TIMEOUT_CODES.has(code) ? 'timeout' : 'unavailable';
}
