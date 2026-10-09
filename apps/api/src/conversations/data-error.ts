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
    /** Without a PostgreSQL error: the error's name and Node code (`ECONNRESET`), never its text. */
    readonly failure?: string,
  ) {
    super(
      failure === undefined
        ? `could not ${operation}: database error ${code ?? 'unknown'}${constraint === undefined ? '' : ` (${constraint})`}`
        : `could not ${operation}: ${failure}`,
    );
  }
}

/**
 * The name of an error and the Node `code` found on it or its causes (Drizzle wraps driver
 * errors): `TypeError`, `DrizzleQueryError ECONNRESET`. No message, no data.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const name = /^[A-Za-z0-9_]{1,60}$/.test(error.name) ? error.name : 'Error';
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Z0-9_]{1,60}$/.test(code)) return `${name} ${code}`;
    current = current.cause;
  }
  return name;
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
    if (pgError === undefined) {
      throw new ConversationsDataError(operation, undefined, undefined, describeError(error));
    }
    throw new ConversationsDataError(operation, pgError.code, pgError.constraint);
  }
}
