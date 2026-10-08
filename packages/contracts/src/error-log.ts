import * as z from 'zod';
import type { SupplierErrorKind } from './search.js';

/*
 * The «Ошибки» section (spec, section 9): failed requests to suppliers and jobs of the queue that
 * failed for good. Failures of message delivery and of the AI's tools join it in stages 3–4, each
 * as a list of its own next to these two.
 */

/** Entries on a page unless the request asks for another number. */
export const ERROR_LOG_PAGE_SIZE = 50;
export const ERROR_LOG_MAX_PAGE_SIZE = 200;

/**
 * The supplier error kinds the log records: all but `no_results`, which is an empty answer, not a
 * failure. The API's table has the same list (a test checks that the two agree).
 */
export const LOGGED_SUPPLIER_ERROR_CODES = [
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'unavailable',
  'unknown',
] as const satisfies readonly SupplierErrorKind[];
export type LoggedSupplierErrorCode = (typeof LOGGED_SUPPLIER_ERROR_CODES)[number];

/**
 * Where the next, older page starts: the time of the last entry of the page, in microseconds since
 * 1970-01-01 UTC, and its id (`1760000000123456_0199…`). Opaque to the admin panel: it passes back
 * the `nextBefore` it got. An entry removed meanwhile does not break the paging, since the cursor
 * holds the time itself.
 */
export const ErrorLogCursorSchema = z
  .string()
  .regex(/^\d{1,18}_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

const PageLimitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(ERROR_LOG_MAX_PAGE_SIZE)
  .default(ERROR_LOG_PAGE_SIZE);

/** Query of `GET /api/errors/suppliers`: newest first, optionally of one supplier or one code. */
export const SupplierErrorsQuerySchema = z.object({
  supplierId: z.uuid().optional(),
  code: z.enum(LOGGED_SUPPLIER_ERROR_CODES).optional(),
  before: ErrorLogCursorSchema.optional(),
  limit: PageLimitSchema,
});
export type SupplierErrorsQuery = z.infer<typeof SupplierErrorsQuerySchema>;

/** One failed request to a supplier: what the supplier's client knew, never the request itself. */
export const SupplierErrorEntrySchema = z.object({
  id: z.uuid(),
  supplierId: z.uuid(),
  supplierName: z.string(),
  /** The supplier's method (`SearchTour_PRICES`). */
  action: z.string(),
  code: z.enum(LOGGED_SUPPLIER_ERROR_CODES),
  /** The supplier's own error number, when it sent one. */
  samoCode: z.int().nullable(),
  httpStatus: z.int().nullable(),
  /** A short explanation without the token, the request or the answer's body. */
  detail: z.string().nullable(),
  /** From the start of the request to the failure, the wait for a free slot included. */
  durationMs: z.int().min(0),
  /** ISO 8601 with time zone. */
  occurredAt: z.iso.datetime({ offset: true }),
});
export type SupplierErrorEntry = z.infer<typeof SupplierErrorEntrySchema>;

/** Response of `GET /api/errors/suppliers`. */
export const SupplierErrorsResponseSchema = z.object({
  entries: z.array(SupplierErrorEntrySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type SupplierErrorsResponse = z.infer<typeof SupplierErrorsResponseSchema>;

/** A supplier's failures at a glance: how many in the last day and the latest one. */
export const SupplierErrorSummarySchema = z.object({
  supplierId: z.uuid(),
  /** The supplier's machine name (`kompas`). */
  code: z.string(),
  name: z.string(),
  /** Failed requests within the 24 hours before the answer. */
  lastDay: z.int().min(0),
  /** The latest failure the log keeps (30 days); null when there is none. */
  latest: z
    .object({
      code: z.enum(LOGGED_SUPPLIER_ERROR_CODES),
      action: z.string(),
      detail: z.string().nullable(),
      occurredAt: z.iso.datetime({ offset: true }),
    })
    .nullable(),
});
export type SupplierErrorSummary = z.infer<typeof SupplierErrorSummarySchema>;

/** Jobs of one queue of origin waiting in the dead-letter queue; `name` null: not recorded. */
export const DeadLetterSourceSchema = z.object({
  name: z.string().nullable(),
  count: z.int().min(0),
});
export type DeadLetterSource = z.infer<typeof DeadLetterSourceSchema>;

/** Response of `GET /api/errors/summary`: what the tabs of the section count. */
export const ErrorLogSummarySchema = z.object({
  /** Every supplier, in the order of their environment numbers. */
  suppliers: z.array(SupplierErrorSummarySchema),
  jobs: z.object({
    total: z.int().min(0),
    /** Most first. */
    sources: z.array(DeadLetterSourceSchema),
  }),
});
export type ErrorLogSummary = z.infer<typeof ErrorLogSummarySchema>;

/** Query of `GET /api/errors/jobs`: newest first, optionally of one queue of origin. */
export const DeadLetterJobsQuerySchema = z.object({
  source: z.string().min(1).max(100).optional(),
  before: ErrorLogCursorSchema.optional(),
  limit: PageLimitSchema,
});
export type DeadLetterJobsQuery = z.infer<typeof DeadLetterJobsQuerySchema>;

/** Top-level fields of a job's data that a dead-letter entry shows, at most this many. */
export const DEAD_LETTER_MAX_FIELDS = 10;

/**
 * A field of a job's data. Only an id is shown (`value`), with the name of what it refers to when
 * the API knows it (`label`: a supplier); any other value can be personal (a phone number, the
 * text of a message) and stays hidden (`value` null).
 */
export const JobDataFieldSchema = z.object({
  key: z.string(),
  value: z.string().nullable(),
  label: z.string().nullable(),
});
export type JobDataField = z.infer<typeof JobDataFieldSchema>;

/** A job that failed for good and waits in the dead-letter queue. */
export const DeadLetterJobSchema = z.object({
  /** Its id in the dead-letter queue (a redriven job gets a new one in its own queue). */
  id: z.uuid(),
  /** The queue it came from; null when pg-boss did not record it. */
  source: z.string().nullable(),
  /** When it arrived in the dead-letter queue. */
  failedAt: z.iso.datetime({ offset: true }),
  /** When the job was first put in its queue; null when not recorded. */
  firstQueuedAt: z.iso.datetime({ offset: true }).nullable(),
  /** How many times it ran; null when not recorded. */
  attempts: z.int().min(0).nullable(),
  /** The error of its last run, without the stack. */
  error: z.object({ name: z.string().nullable(), message: z.string().nullable() }),
  data: z.array(JobDataFieldSchema),
  /** Fields of the data beyond DEAD_LETTER_MAX_FIELDS, not shown. */
  moreFields: z.int().min(0),
  /**
   * An earlier redrive found its queue holding a job it may not have twice (one catalog sync per
   * supplier): the job stays here until a new redrive succeeds or it is deleted.
   */
  redriveConflict: z.boolean(),
  /** When pg-boss deletes it if nobody acts. */
  keepUntil: z.iso.datetime({ offset: true }),
});
export type DeadLetterJob = z.infer<typeof DeadLetterJobSchema>;

/** Response of `GET /api/errors/jobs`. */
export const DeadLetterJobsResponseSchema = z.object({
  jobs: z.array(DeadLetterJobSchema),
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type DeadLetterJobsResponse = z.infer<typeof DeadLetterJobsResponseSchema>;

/**
 * What `POST /api/errors/jobs/:id/redrive` did: `redriven` — the job is back in its queue as a new
 * job; `conflict` — its queue already has the job it may hold once (a sync of the same supplier),
 * nothing moved; `unroutable` — its queue no longer exists or was not recorded; `gone` — no such
 * job in the dead-letter queue (already redriven or deleted): nothing to do, so a repeated click
 * is harmless.
 */
export const REDRIVE_OUTCOMES = ['redriven', 'conflict', 'unroutable', 'gone'] as const;
export type RedriveOutcome = (typeof REDRIVE_OUTCOMES)[number];

export const RedriveResponseSchema = z.object({ outcome: z.enum(REDRIVE_OUTCOMES) });
export type RedriveResponse = z.infer<typeof RedriveResponseSchema>;

/** Response of `DELETE /api/errors/jobs/:id`: false when there was no such job (already gone). */
export const DeleteDeadLetterJobResponseSchema = z.object({ deleted: z.boolean() });
export type DeleteDeadLetterJobResponse = z.infer<typeof DeleteDeadLetterJobResponseSchema>;
