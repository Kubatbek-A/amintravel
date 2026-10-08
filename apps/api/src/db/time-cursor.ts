import { type SQL, sql, type SQLWrapper } from 'drizzle-orm';

/**
 * The paging of a list newest first by a time column and the id (`ErrorLogCursorSchema` of
 * @amin/contracts): `<microseconds since 1970>_<id>`. The time is kept to the microsecond, as
 * PostgreSQL keeps it — a JavaScript Date would round it to the millisecond and skip or repeat
 * entries of the same millisecond — and the cursor holds the time itself, so an entry deleted
 * meanwhile (a redriven job) does not end the paging.
 */
export interface TimeCursor {
  /** Microseconds since 1970-01-01 UTC, as decimal digits. */
  micros: string;
  id: string;
}

export function writeTimeCursor(cursor: TimeCursor): string {
  return `${cursor.micros}_${cursor.id}`;
}

/** A cursor that passed `ErrorLogCursorSchema`. */
export function readTimeCursor(text: string): TimeCursor {
  const separator = text.indexOf('_');
  return { micros: text.slice(0, separator), id: text.slice(separator + 1) };
}

/** The microseconds of a `timestamptz` column as text: exact (`extract` returns numeric). */
export function microsOf(column: SQLWrapper): SQL<string> {
  return sql<string>`(extract(epoch from ${column}) * 1000000)::bigint::text`;
}

/** Rows older than the cursor in the order `time DESC, id DESC`. */
export function olderThan(time: SQLWrapper, id: SQLWrapper, cursor: TimeCursor): SQL {
  return sql`(${time}, ${id}) < ('epoch'::timestamptz + ${cursor.micros}::bigint * interval '1 microsecond', ${cursor.id}::uuid)`;
}
