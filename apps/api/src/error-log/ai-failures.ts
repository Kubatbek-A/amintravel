import {
  AI_FAILURES_DAYS,
  type AiFailureKind,
  type AiFailuresQuery,
  type AiFailuresResponse,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';

interface FailureRow extends Record<string, unknown> {
  id: string;
  kind: AiFailureKind;
  conversation_id: string;
  customer_name: string | null;
  model: string | null;
  tool: string | null;
  code: string | null;
  occurred_at: string | Date;
  micros: string;
}

/**
 * The failures of the AI in the «Ошибки» section (stage 4, part 5; the carries of parts 2 and 4):
 * the passes of turns that failed (`ai_runs.status = 'failed'`, its code; the passes of the test
 * chat — without a conversation, stage 6, part 5b — are not failures of the AI with customers) and the calls of tools
 * that ended with an error, within the last AI_FAILURES_DAYS days, newest first, page by page by
 * the time and the id. Each half reads its own index — the time of the runs
 * (`ai_runs_created_at_idx`, a range of days), the failed calls (`tool_calls_error_created_at_idx`,
 * partial) — at most a page each, then the two are merged. The customer is named by the name they
 * gave, never by their number; the code is ours, never a text of the model or of a supplier.
 */
@Injectable()
export class AiFailures {
  constructor(@InjectDb() private readonly db: Db) {}

  async page(query: AiFailuresQuery): Promise<AiFailuresResponse> {
    const cursor = query.before === undefined ? undefined : readTimeCursor(query.before);
    const older = (time: SQL, id: SQL): SQL =>
      cursor === undefined ? sql`true` : olderThan(time, id, cursor);
    const limit = query.limit + 1;
    const { rows } = await withoutCustomerData('read the failures of the AI', () =>
      this.db.execute<FailureRow>(sql`
        SELECT f.id, f.kind, f.conversation_id, cu.name AS customer_name, f.model, f.tool, f.code,
          f.occurred_at, (extract(epoch from f.occurred_at) * 1000000)::bigint::text AS micros
        FROM (
          (
            SELECT r.id, 'run' AS kind, r.conversation_id, r.model, NULL::text AS tool,
              r.error AS code, r.created_at AS occurred_at
            FROM ai_runs r
            WHERE r.status = 'failed' AND r.conversation_id IS NOT NULL
              AND r.created_at > now() - make_interval(days => ${sql.raw(String(AI_FAILURES_DAYS))})
              AND ${older(sql`r.created_at`, sql`r.id`)}
            ORDER BY r.created_at DESC, r.id DESC
            LIMIT ${limit}
          )
          UNION ALL
          (
            SELECT t.id, 'tool' AS kind, r.conversation_id, NULL::text AS model, t.name AS tool,
              t.error AS code, t.created_at AS occurred_at
            FROM tool_calls t
            JOIN ai_runs r ON r.id = t.ai_run_id
            WHERE t.status = 'error' AND r.conversation_id IS NOT NULL
              AND t.created_at > now() - make_interval(days => ${sql.raw(String(AI_FAILURES_DAYS))})
              AND ${older(sql`t.created_at`, sql`t.id`)}
            ORDER BY t.created_at DESC, t.id DESC
            LIMIT ${limit}
          )
        ) f
        JOIN conversations c ON c.id = f.conversation_id
        JOIN customers cu ON cu.id = c.customer_id
        ORDER BY f.occurred_at DESC, f.id DESC
        LIMIT ${limit}
      `),
    );
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      failures: page.map((row) => ({
        id: row.id,
        kind: row.kind,
        conversationId: row.conversation_id,
        customerName: row.customer_name,
        model: row.model,
        tool: row.tool,
        // A failed pass always has its code (AiRunLog.fail); a call without one says so.
        code: row.code ?? 'unknown',
        occurredAt: new Date(row.occurred_at).toISOString(),
      })),
      nextBefore:
        rows.length > query.limit && last !== undefined
          ? writeTimeCursor({ micros: last.micros, id: last.id })
          : null,
    };
  }
}
