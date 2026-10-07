import { describe, expect, it } from 'vitest';
import {
  MAX_DETAIL_LENGTH,
  sanitizeDetail,
  SUPPLIER_ERROR_CODES,
  SupplierError,
} from './supplier-error.js';

const TOKEN = 'fake+token/LEAKCHECK==';

describe('sanitizeDetail', () => {
  it('removes the token as is and URL-encoded', () => {
    const text = `apiKey provided, but invalid: ${TOKEN} (${encodeURIComponent(TOKEN)})`;

    const safe = sanitizeDetail(text, [TOKEN]);

    expect(safe).toBe('apiKey provided, but invalid: [redacted] ([redacted])');
    expect(safe).not.toContain('LEAKCHECK');
  });

  it('removes any oauth_token value, even one it was not told about', () => {
    const text =
      'GET /export/default.php?samo_action=api&oauth_token=other-LEAKCHECK&type=json failed';

    expect(sanitizeDetail(text)).toBe(
      'GET /export/default.php?samo_action=api&oauth_token=[redacted]&type=json failed',
    );
  });

  it('collapses whitespace and caps the length', () => {
    const safe = sanitizeDetail(`a\n\n  b\t${'x'.repeat(500)}`);

    expect(safe.startsWith('a b x')).toBe(true);
    expect(safe).toHaveLength(MAX_DETAIL_LENGTH + 1);
    expect(safe.endsWith('…')).toBe(true);
  });
});

describe('SupplierError', () => {
  it('has the common codes of the spec', () => {
    expect(SUPPLIER_ERROR_CODES).toEqual([
      'auth',
      'timeout',
      'bad_request',
      'narrow_range',
      'no_results',
      'unavailable',
      'unknown',
    ]);
  });

  it('says what failed in its message, with the SAMO code, the status and the detail', () => {
    const error = new SupplierError({
      code: 'narrow_range',
      action: 'SearchTour_PRICES',
      samoCode: 101,
      httpStatus: 200,
      detail: 'reduce the date range',
    });

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('SupplierError');
    expect(error.message).toBe(
      'supplier request SearchTour_PRICES failed: narrow_range (SAMO error 101; HTTP 200; reduce the date range)',
    );
    expect(error).toMatchObject({
      code: 'narrow_range',
      action: 'SearchTour_PRICES',
      samoCode: 101,
      httpStatus: 200,
      detail: 'reduce the date range',
    });
    expect(error.cause).toBeUndefined();
  });

  it('keeps the message short when there is nothing more to say', () => {
    expect(new SupplierError({ code: 'timeout', action: 'SearchTour_TOWNFROMS' }).message).toBe(
      'supplier request SearchTour_TOWNFROMS failed: timeout',
    );
  });

  it('sanitizes the detail it is given once more', () => {
    const error = new SupplierError({
      code: 'unknown',
      action: 'SearchTour_TOWNFROMS',
      detail: `see ?oauth_token=LEAKCHECK ${'y'.repeat(400)}`,
    });

    expect(error.message).not.toContain('LEAKCHECK');
    expect(error.detail).toHaveLength(MAX_DETAIL_LENGTH + 1);
  });
});
