import pg from 'pg';

/** SQLSTATE codes the application branches on (PostgreSQL appendix A). */
export const PgErrorCode = {
  /** A row a foreign key `ON DELETE RESTRICT` refers to was to be removed. */
  restrictViolation: '23001',
  uniqueViolation: '23505',
  foreignKeyViolation: '23503',
  checkViolation: '23514',
  /** The statement ran into `statement_timeout`. */
  queryCanceled: '57014',
} as const;

/**
 * Drizzle wraps every driver error in its own error and keeps the PostgreSQL error on `cause`,
 * so `code` is not on what a caller catches. Walks the cause chain to the PostgreSQL error.
 */
export function findPgError(error: unknown): pg.DatabaseError | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current !== null && current !== undefined; depth += 1) {
    if (current instanceof pg.DatabaseError) return current;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/** True when `error` is, or wraps, a unique violation — of one named constraint or index if given. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const pgError = findPgError(error);
  if (pgError?.code !== PgErrorCode.uniqueViolation) return false;
  return constraint === undefined || pgError.constraint === constraint;
}
