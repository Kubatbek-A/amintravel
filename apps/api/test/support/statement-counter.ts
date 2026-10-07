import type pg from 'pg';

/** The SQL statements a pool's connections ran, in order (text only, never the parameters). */
export interface StatementLog {
  readonly statements: string[];
  /** Forgets what was recorded so far. */
  reset(): void;
}

/**
 * Records every statement the pool's connections send, including those of transactions (which
 * run on a checked-out client, not through `pool.query`). Install it before the pool opens its
 * first connection.
 */
export function recordStatements(pool: pg.Pool): StatementLog {
  const statements: string[] = [];
  pool.on('connect', (client) => {
    const query = client.query.bind(client) as (...args: unknown[]) => unknown;
    (client as { query: unknown }).query = (...args: unknown[]) => {
      const [first] = args;
      const text =
        typeof first === 'string' ? first : (first as { text?: unknown } | undefined)?.text;
      if (typeof text === 'string') statements.push(text);
      return query(...args);
    };
  });
  return {
    statements,
    reset: () => {
      statements.length = 0;
    },
  };
}
