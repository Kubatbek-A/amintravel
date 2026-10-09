import { findPgError } from '../db/errors.js';

/**
 * A write of the conversations layer the database refused. Its message names the operation, the
 * PostgreSQL code and the constraint only: Drizzle's own error repeats the statement with its
 * parameters (the customer's number, name and text), and a job's error message is stored by pg-boss
 * and shown in «Ошибки» (stage 2, part 6).
 */
export class ConversationsDataError extends Error {
  override readonly name = 'ConversationsDataError';

  constructor(
    operation: string,
    readonly code: string | undefined,
    readonly constraint: string | undefined,
  ) {
    super(
      `could not ${operation}: database error ${code ?? 'unknown'}${constraint === undefined ? '' : ` (${constraint})`}`,
    );
  }
}

/** Runs `work`; any error it throws comes out as a ConversationsDataError, without the data. */
export async function withoutCustomerData<T>(
  operation: string,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const pgError = findPgError(error);
    throw new ConversationsDataError(operation, pgError?.code, pgError?.constraint);
  }
}
