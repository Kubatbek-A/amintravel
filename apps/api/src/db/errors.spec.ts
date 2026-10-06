import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { findPgError, isUniqueViolation, PgErrorCode } from './errors.js';

const uniqueViolation = (constraint: string): pg.DatabaseError =>
  Object.assign(
    new pg.DatabaseError('duplicate key value violates unique constraint', 0, 'error'),
    {
      code: PgErrorCode.uniqueViolation,
      constraint,
    },
  );

describe('findPgError', () => {
  it('returns the PostgreSQL error itself', () => {
    const error = uniqueViolation('managers_email_lower_key');

    expect(findPgError(error)).toBe(error);
  });

  it('finds the PostgreSQL error behind the wrappers a query library adds', () => {
    const pgError = uniqueViolation('managers_email_lower_key');
    const wrapped = new Error('Failed query', { cause: new Error('retry', { cause: pgError }) });

    expect(findPgError(wrapped)).toBe(pgError);
  });

  it.each([new Error('plain'), 'text', undefined, null, { cause: { cause: {} } }])(
    'returns undefined for %o',
    (value) => {
      expect(findPgError(value)).toBeUndefined();
    },
  );
});

describe('isUniqueViolation', () => {
  it('is true for a unique violation, of any constraint or of the named one', () => {
    const error = new Error('Failed query', { cause: uniqueViolation('managers_email_lower_key') });

    expect(isUniqueViolation(error)).toBe(true);
    expect(isUniqueViolation(error, 'managers_email_lower_key')).toBe(true);
  });

  it('is false for a unique violation of another constraint', () => {
    expect(isUniqueViolation(uniqueViolation('other_key'), 'managers_email_lower_key')).toBe(false);
  });

  it('is false for other PostgreSQL errors and for non-database errors', () => {
    const checkViolation = Object.assign(new pg.DatabaseError('check', 0, 'error'), {
      code: PgErrorCode.checkViolation,
    });

    expect(isUniqueViolation(checkViolation)).toBe(false);
    expect(isUniqueViolation(new Error('x'))).toBe(false);
  });
});
