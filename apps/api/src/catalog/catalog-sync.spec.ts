import { DrizzleQueryError } from 'drizzle-orm/errors';
import pg from 'pg';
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

  /** A driver error with its SQLSTATE, wrapped the way Drizzle wraps it. */
  const fromDatabase = (code: string): Error => {
    const driver = new pg.DatabaseError('statement failed', 0, 'error');
    driver.code = code;
    return new DrizzleQueryError('UPDATE supplier_hotels SET …', [], driver);
  };

  it('retries our own passing failures: the database may be back on the next attempt', () => {
    expect(isRetryableSyncFailure(new Error('Connection terminated unexpectedly'))).toBe(true);
    expect(
      isRetryableSyncFailure(
        new DrizzleQueryError('SELECT 1', [], new Error('Connection terminated unexpectedly')),
      ),
    ).toBe(true);
    const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), {
      code: 'ECONNREFUSED',
    });
    expect(isRetryableSyncFailure(new DrizzleQueryError('SELECT 1', [], refused))).toBe(true);
    const reset = Object.assign(new Error('write EPIPE'), { code: 'EPIPE' });
    expect(isRetryableSyncFailure(reset)).toBe(true);
    expect(isRetryableSyncFailure(new Error('timeout exceeded when trying to connect'))).toBe(true);
  });

  it.each([
    ['08006', 'connection failure'],
    ['53300', 'too many connections'],
    ['57P01', 'administrator shutdown'],
    ['57014', 'statement timeout'],
    ['40001', 'serialization failure'],
    ['40P01', 'deadlock'],
    ['XX000', 'internal error'],
  ])('retries a database error %s (%s)', (code) => {
    expect(isRetryableSyncFailure(fromDatabase(code))).toBe(true);
  });

  it.each([
    ['21000', 'cardinality violation'],
    ['22P02', 'invalid text representation'],
    ['22001', 'string data right truncation'],
    ['23505', 'unique violation'],
    ['23514', 'check violation'],
    ['42P01', 'undefined table'],
    ['42703', 'undefined column'],
  ])('does not retry a database error %s (%s): it fails the same way each time', (code) => {
    expect(isRetryableSyncFailure(fromDatabase(code))).toBe(false);
    // Unwrapped, and deeper down the cause chain.
    const driver = (fromDatabase(code) as Error & { cause: Error }).cause;
    expect(isRetryableSyncFailure(driver)).toBe(false);
    expect(isRetryableSyncFailure(new Error('sync failed', { cause: fromDatabase(code) }))).toBe(
      false,
    );
  });

  it('does not retry a TypeError: a bug of ours fails the same way each time', () => {
    expect(isRetryableSyncFailure(new TypeError('Cannot read properties of undefined'))).toBe(
      false,
    );
    expect(
      isRetryableSyncFailure(new Error('wrapped', { cause: new TypeError('x is not a function') })),
    ).toBe(false);
  });

  it('does not retry a RangeError either: an invalid date or length of ours fails each time', () => {
    expect(isRetryableSyncFailure(new RangeError('Invalid time value'))).toBe(false);
  });

  it('survives a cause chain that loops', () => {
    const first = new Error('first');
    const second = new Error('second', { cause: first });
    first.cause = second;

    expect(isRetryableSyncFailure(first)).toBe(true);
  });

  it('retries a refusal of the sync itself only when it says it may pass', () => {
    expect(
      isRetryableSyncFailure(new CatalogSyncError('unknown', 'no departure cities', true)),
    ).toBe(true);
    expect(isRetryableSyncFailure(new CatalogSyncError('unknown', 'lasting', false))).toBe(false);
  });
});
