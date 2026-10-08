import { describe, expect, it } from 'vitest';
import {
  DeadLetterJobSchema,
  DeadLetterJobsQuerySchema,
  ERROR_LOG_PAGE_SIZE,
  ErrorLogCursorSchema,
  LOGGED_SUPPLIER_ERROR_CODES,
  RedriveResponseSchema,
  SupplierErrorEntrySchema,
  SupplierErrorsQuerySchema,
} from './error-log.js';
import { SUPPLIER_ERROR_KINDS } from './search.js';

const ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const CURSOR = `1760000000123456_${ID}`;

describe('the error log contracts', () => {
  it('logs every supplier error kind but an empty answer', () => {
    expect([...LOGGED_SUPPLIER_ERROR_CODES]).toEqual(
      SUPPLIER_ERROR_KINDS.filter((kind) => kind !== 'no_results'),
    );
  });

  it('pages by the default size unless asked otherwise, reading the query string', () => {
    expect(SupplierErrorsQuerySchema.parse({})).toEqual({ limit: ERROR_LOG_PAGE_SIZE });
    expect(
      SupplierErrorsQuerySchema.parse({
        supplierId: ID,
        code: 'auth',
        before: CURSOR,
        limit: '10',
      }),
    ).toEqual({ supplierId: ID, code: 'auth', before: CURSOR, limit: 10 });
    expect(DeadLetterJobsQuerySchema.parse({ source: 'catalog.sync', before: CURSOR })).toEqual({
      source: 'catalog.sync',
      before: CURSOR,
      limit: ERROR_LOG_PAGE_SIZE,
    });
  });

  it.each([
    ['a page of nothing', { limit: '0' }],
    ['a page over the cap', { limit: '201' }],
    ['a fractional page size', { limit: '1.5' }],
    ['a supplier that is not an id', { supplierId: 'kompas' }],
    ['an empty answer as a code', { code: 'no_results' }],
    ['an unknown code', { code: 'teapot' }],
    ['a cursor that is only an id', { before: ID }],
    ['a cursor with a negative time', { before: `-1_${ID}` }],
  ])('refuses %s', (_name, query) => {
    expect(SupplierErrorsQuerySchema.safeParse(query).success).toBe(false);
  });

  it.each([
    ['an empty queue name', { source: '' }],
    ['a queue name too long to be one', { source: 'q'.repeat(101) }],
  ])('refuses a list of jobs with %s', (_name, query) => {
    expect(DeadLetterJobsQuerySchema.safeParse(query).success).toBe(false);
  });

  it('reads the cursor it hands out, and nothing else', () => {
    expect(ErrorLogCursorSchema.safeParse(CURSOR).success).toBe(true);
    expect(ErrorLogCursorSchema.safeParse(`${CURSOR} `).success).toBe(false);
    expect(ErrorLogCursorSchema.safeParse(`1760000000123456_${ID.toUpperCase()}`).success).toBe(
      false,
    );
  });

  it('describes a failed request without anything the request carried', () => {
    const entry = SupplierErrorEntrySchema.parse({
      id: ID,
      supplierId: ID,
      supplierName: 'Kompas',
      action: 'SearchTour_PRICES',
      code: 'narrow_range',
      samoCode: 101,
      httpStatus: 200,
      detail: 'too wide',
      durationMs: 1200,
      occurredAt: '2026-10-08T05:00:00.000Z',
    });

    expect(Object.keys(entry).sort()).toEqual(
      [
        'action',
        'code',
        'detail',
        'durationMs',
        'httpStatus',
        'id',
        'occurredAt',
        'samoCode',
        'supplierId',
        'supplierName',
      ].sort(),
    );
  });

  it('describes a dead-letter job with its hidden fields counted', () => {
    const job = DeadLetterJobSchema.parse({
      id: ID,
      source: 'catalog.sync',
      failedAt: '2026-10-08T05:00:00.000Z',
      firstQueuedAt: null,
      attempts: 4,
      error: { name: 'SupplierError', message: 'supplier request failed: auth' },
      data: [{ key: 'supplierId', value: ID, label: 'Kompas' }],
      moreFields: 0,
      redriveConflict: false,
      keepUntil: '2027-10-08T05:00:00.000Z',
    });

    expect(job.data).toEqual([{ key: 'supplierId', value: ID, label: 'Kompas' }]);
  });

  it('answers a redrive with one of its outcomes', () => {
    expect(RedriveResponseSchema.parse({ outcome: 'gone' })).toEqual({ outcome: 'gone' });
    expect(RedriveResponseSchema.safeParse({ outcome: 'done' }).success).toBe(false);
  });
});
