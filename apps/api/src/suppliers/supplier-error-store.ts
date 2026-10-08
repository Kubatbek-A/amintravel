import type {
  LoggedSupplierErrorCode,
  SupplierErrorEntry,
  SupplierErrorsQuery,
  SupplierErrorsResponse,
  SupplierErrorSummary,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, ne, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { supplierErrors, suppliers } from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';

/** A failed request as the log writes it. */
export interface SupplierErrorRecord {
  supplierId: string;
  action: string;
  code: LoggedSupplierErrorCode;
  samoCode: number | null;
  httpStatus: number | null;
  detail: string | null;
  durationMs: number;
  occurredAt: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The `supplier_errors` table: written in batches by SupplierErrorLog, read by the «Ошибки»
 * section. Every read goes by an index (`supplier_errors_*_idx`) and is bounded by its page size.
 */
@Injectable()
export class SupplierErrorStore {
  constructor(@InjectDb() private readonly db: Db) {}

  /**
   * Writes a batch in one statement. A row whose supplier no longer exists is left out instead of
   * failing the batch (only tests remove suppliers, and a row may wait a few seconds to be
   * written). Returns the number of rows written.
   */
  async insert(records: readonly SupplierErrorRecord[]): Promise<number> {
    if (records.length === 0) return 0;
    const rows = records.map((record) => ({
      supplier_id: record.supplierId,
      action: record.action,
      code: record.code,
      samo_code: record.samoCode,
      http_status: record.httpStatus,
      detail: record.detail,
      duration_ms: record.durationMs,
      occurred_at: record.occurredAt.toISOString(),
    }));
    const result = await this.db.execute(sql`
      INSERT INTO ${supplierErrors}
        (supplier_id, action, code, samo_code, http_status, detail, duration_ms, occurred_at)
      SELECT r.supplier_id, r.action, r.code, r.samo_code, r.http_status, r.detail, r.duration_ms,
        r.occurred_at
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r (
        supplier_id uuid, action text, code text, samo_code integer, http_status smallint,
        detail text, duration_ms integer, occurred_at timestamptz
      )
      WHERE EXISTS (SELECT 1 FROM ${suppliers} s WHERE s.id = r.supplier_id)
    `);
    return result.rowCount ?? 0;
  }

  /** A page of the log, newest first; `nextBefore` is null on the last page. */
  async page(query: SupplierErrorsQuery): Promise<SupplierErrorsResponse> {
    const cursor = query.before === undefined ? undefined : readTimeCursor(query.before);
    const rows = await this.db
      .select({
        id: supplierErrors.id,
        supplierId: supplierErrors.supplierId,
        supplierName: suppliers.name,
        action: supplierErrors.action,
        code: supplierErrors.code,
        samoCode: supplierErrors.samoCode,
        httpStatus: supplierErrors.httpStatus,
        detail: supplierErrors.detail,
        durationMs: supplierErrors.durationMs,
        occurredAt: supplierErrors.occurredAt,
        micros: microsOf(supplierErrors.occurredAt),
      })
      .from(supplierErrors)
      .innerJoin(suppliers, eq(suppliers.id, supplierErrors.supplierId))
      .where(
        and(
          query.supplierId === undefined
            ? undefined
            : eq(supplierErrors.supplierId, query.supplierId),
          query.code === undefined ? undefined : eq(supplierErrors.code, query.code),
          cursor === undefined
            ? undefined
            : olderThan(supplierErrors.occurredAt, supplierErrors.id, cursor),
        ),
      )
      .orderBy(desc(supplierErrors.occurredAt), desc(supplierErrors.id))
      // One more than asked: whether an older page exists, without counting the table.
      .limit(query.limit + 1);
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      entries: page.map((row): SupplierErrorEntry => ({
        id: row.id,
        supplierId: row.supplierId,
        supplierName: row.supplierName,
        action: row.action,
        code: row.code,
        samoCode: row.samoCode,
        httpStatus: row.httpStatus,
        detail: row.detail,
        durationMs: row.durationMs,
        occurredAt: row.occurredAt.toISOString(),
      })),
      nextBefore:
        rows.length > query.limit && last !== undefined
          ? writeTimeCursor({ micros: last.micros, id: last.id })
          : null,
    };
  }

  /**
   * Every supplier with its failures of the 24 hours before `now` and its latest failure: two
   * lookups per supplier by `supplier_errors_supplier_id_occurred_at_idx`. The count leaves out
   * `narrow_range`: the search narrows the range on its own, so it is not a failure to act on
   * (it stays in the list and can be the latest).
   */
  async summary(now = new Date()): Promise<SupplierErrorSummary[]> {
    const dayAgo = new Date(now.getTime() - DAY_MS);
    const lastDay = this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(supplierErrors)
      .where(
        and(
          eq(supplierErrors.supplierId, suppliers.id),
          gt(supplierErrors.occurredAt, dayAgo),
          ne(supplierErrors.code, 'narrow_range'),
        ),
      );
    const rows = await this.db
      .select({
        supplierId: suppliers.id,
        code: suppliers.code,
        name: suppliers.name,
        lastDay: sql<number>`(${lastDay})`,
        latest: sql<{
          code: LoggedSupplierErrorCode;
          action: string;
          detail: string | null;
          occurredAt: string;
        } | null>`(
          SELECT json_build_object(
            'code', e.code, 'action', e.action, 'detail', e.detail, 'occurredAt', e.occurred_at
          )
          FROM ${supplierErrors} e
          -- Qualified by hand: a column inside raw SQL renders without its table here, and a bare
          -- "id" would be e.id.
          WHERE e.supplier_id = ${suppliers}.id
          ORDER BY e.occurred_at DESC, e.id DESC
          LIMIT 1
        )`,
      })
      .from(suppliers)
      .orderBy(asc(suppliers.envIndex));
    return rows.map((row) => ({
      ...row,
      latest:
        row.latest === null
          ? null
          : { ...row.latest, occurredAt: new Date(row.latest.occurredAt).toISOString() },
    }));
  }
}
