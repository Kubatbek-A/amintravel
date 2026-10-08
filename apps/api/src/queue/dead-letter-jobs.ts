import {
  DEAD_LETTER_MAX_FIELDS,
  type DeadLetterJob,
  type DeadLetterJobsQuery,
  type DeadLetterJobsResponse,
  type DeadLetterSource,
  type RedriveOutcome,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { inArray, type SQL, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { PgBoss } from 'pg-boss';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { suppliers } from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';
import { PGBOSS_SCHEMA } from './pgboss-sql.js';
import { QUEUE } from './queue.module.js';
import { DEAD_LETTER_QUEUE } from './queues.js';

/** pg-boss's tables (migration 0003); the schema name is a constant of ours, never input. */
const JOB_TABLE = sql.raw(`${PGBOSS_SCHEMA}.job`);
const QUEUE_TABLE = sql.raw(`${PGBOSS_SCHEMA}.queue`);
/** The longest error message shown; a stack is never read. */
const MAX_MESSAGE_LENGTH = 1_000;
const MAX_NAME_LENGTH = 200;
const MAX_KEY_LENGTH = 100;
/** A value of a job's data is shown only when it is an id. */
const UUID_PATTERN = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

interface JobRow extends Record<string, unknown> {
  id: string;
  source_name: string | null;
  // Timestamps come as text: drizzle's node-postgres session turns pg's date parsers off.
  created_on: string;
  source_created_on: string | null;
  source_retry_count: number | null;
  keep_until: string;
  error_name: string | null;
  error_message: string | null;
  /** `[key, id or null]` for the first DEAD_LETTER_MAX_FIELDS keys, in key order. */
  fields: [string, string | null][];
  field_count: number;
  redrive_conflict: boolean;
  micros: string;
}

interface FoundJob extends Record<string, unknown> {
  state: string;
  source_name: string | null;
  routable: boolean;
}

/**
 * The dead-letter queue as the «Ошибки» section shows it: jobs that failed for good, newest first,
 * read straight from pg-boss's job table (pg-boss has no paged listing), and the two things an
 * administrator does with one — send it back to its queue (`redrive`, pg-boss's own) or delete it.
 *
 * A job's data is never shown as it is: it can hold personal data (a phone number, the text of a
 * message, from stage 3 on). The listing takes from the database only the top-level keys and the
 * values that are ids; everything else stays in the database.
 */
@Injectable()
export class DeadLetterJobs {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(QUEUE) private readonly boss: PgBoss,
    @InjectPinoLogger(DeadLetterJobs.name) private readonly logger: PinoLogger,
  ) {}

  /** A page of the dead-letter queue, newest first; `nextBefore` is null on the last page. */
  async page(query: DeadLetterJobsQuery): Promise<DeadLetterJobsResponse> {
    const cursor = query.before === undefined ? undefined : readTimeCursor(query.before);
    const conditions: SQL[] = [sql`j.name = ${DEAD_LETTER_QUEUE}`];
    if (query.source !== undefined) conditions.push(sql`j.source_name = ${query.source}`);
    if (cursor !== undefined) conditions.push(olderThan(sql`j.created_on`, sql`j.id`, cursor));
    const { rows } = await this.db.execute<JobRow>(sql`
      SELECT j.id, j.source_name, j.created_on, j.source_created_on, j.source_retry_count,
        j.keep_until,
        left(o.error ->> 'name', ${MAX_NAME_LENGTH}) AS error_name,
        left(coalesce(
          o.error ->> 'message',
          o.error -> 'value' ->> 'message',
          CASE WHEN jsonb_typeof(o.error -> 'value') = 'string' THEN o.error ->> 'value' END,
          CASE WHEN jsonb_typeof(o.error) = 'string' THEN o.error #>> '{}' END
        ), ${MAX_MESSAGE_LENGTH}) AS error_message,
        (
          SELECT coalesce(jsonb_agg(jsonb_build_array(
            left(f.key, ${MAX_KEY_LENGTH}),
            CASE WHEN jsonb_typeof(f.value) = 'string' AND f.value #>> '{}' ~* ${UUID_PATTERN}
              THEN lower(f.value #>> '{}') END
          ) ORDER BY f.key), '[]'::jsonb)
          FROM (
            SELECT key, value FROM jsonb_each(o.object) ORDER BY key LIMIT ${DEAD_LETTER_MAX_FIELDS}
          ) f
        ) AS fields,
        (SELECT count(*)::int FROM jsonb_object_keys(o.object)) AS field_count,
        (j.state = 'failed' AND j.output ->> 'reason' = 'redrive_conflict') IS TRUE
          AS redrive_conflict,
        ${microsOf(sql`j.created_on`)} AS micros
      FROM ${JOB_TABLE} j
      CROSS JOIN LATERAL (
        SELECT
          -- A job failed by an earlier redrive keeps its own error in source_output.
          coalesce(j.source_output, j.output) AS error,
          CASE WHEN jsonb_typeof(j.data) = 'object' THEN j.data ELSE '{}'::jsonb END AS object
      ) o
      WHERE ${sql.join(conditions, sql` AND `)}
      ORDER BY j.created_on DESC, j.id DESC
      LIMIT ${query.limit + 1}
    `);
    const page = rows.slice(0, query.limit);
    const labels = await this.#labels(page);
    const last = page.at(-1);
    return {
      jobs: page.map((row): DeadLetterJob => ({
        id: row.id,
        source: row.source_name,
        failedAt: new Date(row.created_on).toISOString(),
        firstQueuedAt:
          row.source_created_on === null ? null : new Date(row.source_created_on).toISOString(),
        attempts: row.source_retry_count === null ? null : row.source_retry_count + 1,
        error: { name: row.error_name, message: row.error_message },
        data: row.fields.map(([key, value]) => ({
          key,
          value,
          label: value === null ? null : (labels.get(value) ?? null),
        })),
        moreFields: Math.max(0, row.field_count - row.fields.length),
        redriveConflict: row.redrive_conflict,
        keepUntil: new Date(row.keep_until).toISOString(),
      })),
      nextBefore:
        rows.length > query.limit && last !== undefined
          ? writeTimeCursor({ micros: last.micros, id: last.id })
          : null,
    };
  }

  /** How many jobs wait in the dead-letter queue, by the queue they came from, most first. */
  async sources(): Promise<DeadLetterSource[]> {
    const { rows } = await this.db.execute<{ name: string | null; count: number }>(sql`
      SELECT source_name AS name, count(*)::int AS count
      FROM ${JOB_TABLE}
      WHERE name = ${DEAD_LETTER_QUEUE}
      GROUP BY source_name
      ORDER BY count(*) DESC, source_name
    `);
    return rows;
  }

  /**
   * Sends the job back to the queue it came from as a new job (pg-boss `redrive`), at most once:
   * a second call finds nothing and answers `gone`. A job an earlier redrive could not move (its
   * queue held a job it may hold once) is made a candidate again first (pg-boss `retry`).
   */
  async redrive(id: string, actorId: string): Promise<RedriveOutcome> {
    let job: FoundJob | undefined;
    // `failed`: the line is written whatever happens, also when pg-boss throws.
    let outcome: RedriveOutcome | 'failed' = 'failed';
    try {
      job = await this.#find(id);
      if (!job) outcome = 'gone';
      else if (!job.routable) outcome = 'unroutable';
      else {
        if (job.state === 'failed') await this.boss.retry(DEAD_LETTER_QUEUE, id);
        const moved = await this.boss.redrive(DEAD_LETTER_QUEUE, { ids: [id], limit: 1 });
        // Nothing moved. pg-boss skips a job another redrive holds (`SKIP LOCKED`), so the job is
        // read again after that statement is done (`FOR UPDATE`): gone — the other one moved it;
        // still here — its queue refused it (pg-boss marks it `redrive_conflict`).
        outcome = moved > 0 ? 'redriven' : (await this.#find(id, true)) ? 'conflict' : 'gone';
      }
      return outcome;
    } finally {
      this.logger.info(
        { jobId: id, queue: job?.source_name ?? null, outcome, managerId: actorId },
        'dead-letter job redriven',
      );
    }
  }

  /** Deletes the job for good; false when there is no such job (already redriven or deleted). */
  async remove(id: string, actorId: string): Promise<boolean> {
    const { rows } = await this.db.execute<{ source_name: string | null }>(sql`
      DELETE FROM ${JOB_TABLE}
      WHERE name = ${DEAD_LETTER_QUEUE} AND id = ${id}::uuid
      RETURNING source_name
    `);
    const deleted = rows.length > 0;
    this.logger.info(
      { jobId: id, queue: rows[0]?.source_name ?? null, deleted, managerId: actorId },
      'dead-letter job deleted',
    );
    return deleted;
  }

  /** The job in the dead-letter queue; `wait`: after any statement that holds it is done. */
  async #find(id: string, wait = false): Promise<FoundJob | undefined> {
    const { rows } = await this.db.execute<FoundJob>(sql`
      SELECT j.state, j.source_name, (q.name IS NOT NULL) AS routable
      FROM ${JOB_TABLE} j
      LEFT JOIN ${QUEUE_TABLE} q ON q.name = j.source_name
      WHERE j.name = ${DEAD_LETTER_QUEUE} AND j.id = ${id}::uuid
      ${wait ? sql`FOR UPDATE OF j` : sql``}
    `);
    return rows[0];
  }

  /** The names of the suppliers among the ids the page shows. */
  async #labels(rows: readonly JobRow[]): Promise<Map<string, string>> {
    const ids = [...new Set(rows.flatMap((row) => row.fields.flatMap(([, value]) => value ?? [])))];
    if (ids.length === 0) return new Map();
    const found = await this.db
      .select({ id: suppliers.id, name: suppliers.name })
      .from(suppliers)
      .where(inArray(suppliers.id, ids));
    return new Map(found.map((row) => [row.id, row.name]));
  }
}
