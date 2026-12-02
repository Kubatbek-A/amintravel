import { describe, expect, it } from 'vitest';
import {
  httpStatusKind,
  isSamoAuthText,
  networkErrorCode,
  networkErrorKind,
  readSamoError,
  SAMO_AUTH_TEXTS,
  SAMO_ERROR_KINDS,
  samoAuthDetail,
  samoErrorKind,
  samoReportKind,
  UNDOCUMENTED_AUTH_TEXT,
} from './samo-errors.js';

describe('samoErrorKind', () => {
  it('follows the table of the SAMO reference, section 1 «Ошибки»', () => {
    const byKind = (kind: string) =>
      [...SAMO_ERROR_KINDS].filter(([, value]) => value === kind).map(([code]) => code);

    expect(byKind('narrow_range')).toEqual([101, 102, 105]);
    // Stage 10, part 51: 5000051 — the flights of a draft are being searched (section 16).
    expect(byKind('no_results')).toEqual([2, 3, 2101, 2102, 2105, 2110, 5000033, 5000051]);
    expect(byKind('bad_request')).toEqual([
      2103, 2104, 2106, 2107, 2108, 2109, 2111, 2112, 2113, 2114,
    ]);
  });

  it.each([1, 100, 1000204, 2115, 999])(
    'calls the code %d, which is not in the table, unknown',
    (code) => {
      expect(samoErrorKind(code)).toBe('unknown');
    },
  );
});

describe('isSamoAuthText', () => {
  it.each([
    'apiKey not provided',
    'apiKey provided, but invalid',
    'apiKey provided, but invalid, blacklisted source',
    'apiKey provided, but invalid, blacklisted address (88.33.77.99)',
    'apiKey provided, but invalid, unknown source',
    'apiKey provided, but invalid, contact touroperator',
    'apiKey provided, but insufficient scope',
    'apiKey provided, but invalid, forbidden gateway address',
    'apiKey expired',
  ])('recognizes %j (onlinest:api:errors)', (text) => {
    expect(isSamoAuthText(text)).toBe(true);
    expect(samoReportKind({ message: text }, 403)).toBe('auth');
    expect(samoReportKind({ message: text }, 200)).toBe('auth');
  });

  it('does not take other texts for access errors', () => {
    expect(isSamoAuthText('Search is unavailable for this route')).toBe(false);
  });
});

describe('samoAuthDetail', () => {
  it.each(SAMO_AUTH_TEXTS)('keeps the documented text %j and nothing around it', (text) => {
    expect(samoAuthDetail(`<html><body>LEAKCHECK ${text} LEAKCHECK</body></html>`)).toBe(text);
  });

  it.each(['88.33.77.99', '2001:db8::1'])(
    'keeps the address after blacklisted address when it is an IP address (%s)',
    (address) => {
      expect(
        samoAuthDetail(`apiKey provided, but invalid, blacklisted address (${address}) LEAKCHECK`),
      ).toBe(`apiKey provided, but invalid, blacklisted address (${address})`);
    },
  );

  it.each(['LEAKCHECK', '88.33.77.999', 'dead:beef:LEAK', '1.2.3.4 LEAKCHECK'])(
    'drops what is in the parentheses when it is not an IP address (%j)',
    (inside) => {
      expect(samoAuthDetail(`apiKey provided, but invalid, blacklisted address (${inside})`)).toBe(
        'apiKey provided, but invalid, blacklisted address',
      );
    },
  );

  it('reduces an access text that is none of the documented ones to a fixed text', () => {
    expect(samoAuthDetail('apiKey LEAKCHECK refused')).toBe(UNDOCUMENTED_AUTH_TEXT);
  });
});

describe('readSamoError', () => {
  it('reads an error with a code and the action under the method name (onlinest:api, Person_Create)', () => {
    const body = {
      Person_Create: {
        error: 1000204,
        action: 'Person_Create',
        message: 'ADDRESS:The field is required',
      },
    };

    expect(readSamoError('Person_Create', body)).toEqual({
      samoCode: 1000204,
      message: 'ADDRESS:The field is required',
    });
  });

  it('reads an error with a code and no action (release 2025.09, SearchTour_TOURS)', () => {
    const body = {
      SearchTour_TOURS: { error: 5000033, message: 'Search is unavailable for this route' },
    };

    const report = readSamoError('SearchTour_TOURS', body);

    expect(report).toEqual({ samoCode: 5000033, message: 'Search is unavailable for this route' });
    expect(samoReportKind(report!, 200)).toBe('no_results');
    expect(samoReportKind(report!, 500)).toBe('no_results');
  });

  it('reads an error that is only a text (onlinest:api:processing: {error: "…"})', () => {
    const report = readSamoError('SearchTour_TOWNFROMS', { error: 'apiKey provided, but invalid' });

    expect(report).toEqual({ message: 'apiKey provided, but invalid' });
    expect(samoReportKind(report!, 200)).toBe('auth');
  });

  it('reads an access text right under the method name (the JSON form is not documented)', () => {
    const report = readSamoError('SearchTour_TOWNFROMS', {
      SearchTour_TOWNFROMS: 'apiKey provided, but invalid, blacklisted address (88.33.77.99)',
    });

    expect(report).toEqual({
      message: 'apiKey provided, but invalid, blacklisted address (88.33.77.99)',
    });
    expect(samoReportKind(report!, 200)).toBe('auth');
  });

  it('reads a code sent as a string and an error with a code but no message', () => {
    expect(readSamoError('SearchTour_PRICES', { SearchTour_PRICES: { error: '101' } })).toEqual({
      samoCode: 101,
      message: '',
    });
  });

  it('calls a text-only error that is not about access unknown', () => {
    const report = readSamoError('SearchTour_PRICES', {
      SearchTour_PRICES: {
        error: 'Значение параметра "Список ночей" не входит в список допустимых.',
      },
    });

    expect(samoReportKind(report!, 200)).toBe('unknown');
  });

  it.each([
    [503, 'unavailable'],
    [429, 'unavailable'],
    [500, 'unavailable'],
    [403, 'auth'],
    [400, 'unknown'],
    [404, 'unknown'],
  ])('lets the status %d decide for a text-only error from outside SAMO: %s', (status, kind) => {
    const report = readSamoError('SearchTour_TOWNFROMS', { error: 'Service Unavailable' });

    expect(samoReportKind(report!, status)).toBe(kind);
  });

  it('finds no error in a successful answer', () => {
    const body = {
      SearchTour_TOWNFROMS: [{ id: '2', name: 'Moscow', nameAlt: 'Москва', stateKey: '1895' }],
    };

    expect(readSamoError('SearchTour_TOWNFROMS', body)).toBeUndefined();
    expect(readSamoError('SearchTour_TOWNFROMS', null)).toBeUndefined();
    expect(readSamoError('SearchTour_TOWNFROMS', [])).toBeUndefined();
    expect(readSamoError('SearchTour_ADULT', { SearchTour_ADULT: 2 })).toBeUndefined();
  });

  it.each(['', 0, '0', false, null])(
    'finds no error in a successful answer whose error field is %j',
    (error) => {
      const body = { SearchTour_TOWNFROMS: [{ id: '2', name: 'Moscow' }], error };

      expect(readSamoError('SearchTour_TOWNFROMS', body)).toBeUndefined();
      expect(
        readSamoError('SearchTour_TOWNFROMS', { SearchTour_TOWNFROMS: { error, message: '' } }),
      ).toBeUndefined();
    },
  );
});

describe('httpStatusKind', () => {
  it.each([
    [401, 'auth'],
    [403, 'auth'],
    [408, 'unavailable'],
    [429, 'unavailable'],
    [500, 'unavailable'],
    [502, 'unavailable'],
    [503, 'unavailable'],
    [200, 'unknown'],
    [302, 'unknown'],
    [404, 'unknown'],
  ])('calls a status %d without a recognized error body %s', (status, kind) => {
    expect(httpStatusKind(status)).toBe(kind);
  });
});

describe('networkErrorCode', () => {
  const fetchFailure = (code: string) =>
    new TypeError('fetch failed', {
      cause: Object.assign(new Error(`connect ${code} 127.0.0.1:9`), { code }),
    });

  it('finds the code of the failure under the fetch error', () => {
    expect(networkErrorCode(fetchFailure('ECONNREFUSED'))).toBe('ECONNREFUSED');
    expect(networkErrorCode(fetchFailure('UND_ERR_SOCKET'))).toBe('UND_ERR_SOCKET');
  });

  it('finds nothing in an error without a code', () => {
    expect(networkErrorCode(new TypeError('fetch failed'))).toBeUndefined();
    expect(networkErrorCode('not an error')).toBeUndefined();
  });

  it('calls a network timeout a timeout and any other failure unavailable', () => {
    expect(networkErrorKind('UND_ERR_CONNECT_TIMEOUT')).toBe('timeout');
    expect(networkErrorKind('ETIMEDOUT')).toBe('timeout');
    expect(networkErrorKind('ECONNREFUSED')).toBe('unavailable');
    expect(networkErrorKind('ENOTFOUND')).toBe('unavailable');
    expect(networkErrorKind(undefined)).toBe('unavailable');
  });
});
