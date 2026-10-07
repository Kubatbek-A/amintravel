import { describe, expect, it } from 'vitest';
import { SUPPLIER_ERROR_CODES, SupplierError } from '../suppliers/supplier-error.js';
import { CatalogSyncError, isRetryableSyncFailure } from './catalog-sync.js';

describe('isRetryableSyncFailure', () => {
  it.each(SUPPLIER_ERROR_CODES.map((code) => [code, code === 'timeout' || code === 'unavailable']))(
    'a supplier failure %s is retried: %s',
    (code, retried) => {
      const error = new SupplierError({ code, action: 'SearchTour_HOTELS' });

      expect(isRetryableSyncFailure(error)).toBe(retried);
    },
  );

  it('retries our own failures: the database may be back on the next attempt', () => {
    expect(isRetryableSyncFailure(new Error('Connection terminated unexpectedly'))).toBe(true);
  });

  it('retries a refusal of the sync itself only when it says it may pass', () => {
    expect(
      isRetryableSyncFailure(new CatalogSyncError('unknown', 'no departure cities', true)),
    ).toBe(true);
    expect(isRetryableSyncFailure(new CatalogSyncError('unknown', 'lasting', false))).toBe(false);
  });
});
