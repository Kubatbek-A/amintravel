import * as z from 'zod';
import { boundedList } from './search.js';

/*
 * The «Поставщики» section (spec, section 9): each supplier with its state, switched on and off by
 * an administrator, its commission, and the sync of its catalog asked for by a button. Suppliers
 * themselves come from migrations: the section neither creates nor removes one.
 */

/**
 * How the last catalog sync of a supplier ended: `ok`, a supplier error kind, `internal` (a failure
 * on our side: the database, a bug) or `interrupted` (stopped before it finished). The API keeps
 * the same list for its column (`CATALOG_SYNC_OUTCOMES` of apps/api/src/db/schema.ts); a test there
 * checks that the two agree.
 */
export const CATALOG_SYNC_OUTCOMES = [
  'ok',
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'no_results',
  'unavailable',
  'unknown',
  'internal',
  'interrupted',
] as const;
export type CatalogSyncOutcome = (typeof CATALOG_SYNC_OUTCOMES)[number];

const count = () => z.int().min(0);

/** The most suppliers a list holds (suppliers come from migrations: a handful). */
export const SUPPLIERS_MAX = 100;
/** The most ids of one kind a sync reports as held back. */
export const CATALOG_HELD_IDS_MAX = 1_000;

/**
 * What the last successful sync saw: rows of each kind, rows of the supplier's answers it could
 * not read (`skipped`), and what it held back (`held`: rows the supplier no longer listed but that
 * stayed active, a shrink too sharp to trust at once — `all` for the whole catalog, otherwise the
 * countries and departure cities whose rows were kept, by the supplier's ids).
 */
export const CatalogSyncSummarySchema = z.object({
  departures: count(),
  countries: count(),
  routes: count(),
  resorts: count(),
  meals: count(),
  hotels: count(),
  skipped: z.object({ resorts: count(), meals: count(), hotels: count() }),
  held: z.object({
    all: z.boolean(),
    countries: boundedList(z.string(), CATALOG_HELD_IDS_MAX),
    departures: boundedList(z.string(), CATALOG_HELD_IDS_MAX),
    routes: count(),
    resorts: count(),
    hotels: count(),
  }),
});
export type CatalogSyncSummary = z.infer<typeof CatalogSyncSummarySchema>;

/**
 * A sync of the supplier that is in the queue: `queued` — waiting for the worker, `running` — under
 * way, `waiting_retry` — an attempt failed and the next one starts at `retryAt`. One at a time per
 * supplier: a new request for a sync waits for this one.
 */
export const CATALOG_SYNC_JOB_STATES = ['queued', 'running', 'waiting_retry'] as const;
export type CatalogSyncJobState = (typeof CATALOG_SYNC_JOB_STATES)[number];

export const CatalogSyncJobSchema = z.object({
  state: z.enum(CATALOG_SYNC_JOB_STATES),
  /** When the sync was asked for (the daily job or a button). ISO 8601 with time zone. */
  requestedAt: z.iso.datetime({ offset: true }),
  /** With `waiting_retry`: when the next attempt starts; null otherwise. */
  retryAt: z.iso.datetime({ offset: true }).nullable(),
});
export type CatalogSyncJob = z.infer<typeof CatalogSyncJobSchema>;

/** The catalog of a supplier: how its syncs went and whether one is in the queue now. */
export const SupplierCatalogStateSchema = z.object({
  /** When the last successful sync finished: the catalog is as of this moment. */
  lastSuccessAt: z.iso.datetime({ offset: true }).nullable(),
  /** When the last sync, successful or not, started. */
  lastAttemptAt: z.iso.datetime({ offset: true }).nullable(),
  /** How the last sync ended; null before the first one. */
  outcome: z.enum(CATALOG_SYNC_OUTCOMES).nullable(),
  /**
   * The failure of the last sync in a sentence (English, for the technical details), or on `ok`
   * what it held back; null when there is nothing to say.
   */
  error: z.string().nullable(),
  /** What the last successful sync saw; null before the first one. */
  summary: CatalogSyncSummarySchema.nullable(),
  /** The sync in the queue; null when none is. */
  job: CatalogSyncJobSchema.nullable(),
});
export type SupplierCatalogState = z.infer<typeof SupplierCatalogStateSchema>;

/** The largest commission, percent. */
export const COMMISSION_PERCENT_MAX = 100;
/** Decimals a commission may have: the column is `numeric(5, 2)`. */
export const COMMISSION_FRACTION_DIGITS = 2;

/** Our commission on a supplier's prices, percent: 0 to 100, at most two decimals. */
export const CommissionPercentSchema = z
  .number()
  .min(0)
  .max(COMMISSION_PERCENT_MAX)
  .refine((value) => Number(value.toFixed(COMMISSION_FRACTION_DIGITS)) === value, {
    message: `At most ${COMMISSION_FRACTION_DIGITS} decimals`,
  });

/** A supplier as the «Поставщики» section shows it. Never its address or token. */
export const SupplierViewSchema = z.object({
  id: z.uuid(),
  /** Stable machine name (`kompas`). */
  code: z.string(),
  name: z.string(),
  /** `N` of its `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN` variables. */
  envIndex: z.int(),
  /** Both variables are set: requests can be made. */
  configured: z.boolean(),
  /** Switched on by an administrator: searches ask it. */
  enabled: z.boolean(),
  /** Null until an administrator sets it. */
  commissionPercent: z.number().nullable(),
  /**
   * The descriptions of hotels are asked of it (stage 5, part 6): switched on by an administrator
   * once the probe has shown that the supplier gives them; off by default.
   */
  hotelDetails: z.boolean(),
  catalog: SupplierCatalogStateSchema,
});
export type SupplierView = z.infer<typeof SupplierViewSchema>;

/** Response of `GET /api/suppliers`. */
export const SupplierListResponseSchema = z.object({
  /** Every supplier, in the order of their environment numbers. */
  suppliers: boundedList(SupplierViewSchema, SUPPLIERS_MAX),
  /**
   * Numbers `N` whose `SUPPLIER_<N>_*` variables are set while no supplier refers to them: those
   * variables are not used by anything (a supplier is code plus a migration, not a variable).
   */
  unusedEnvIndexes: boundedList(z.int(), SUPPLIERS_MAX),
});
export type SupplierListResponse = z.infer<typeof SupplierListResponseSchema>;

/** Body of `PATCH /api/suppliers/:id`: any of the fields, at least one. Null clears the commission. */
export const UpdateSupplierRequestSchema = z
  .object({
    enabled: z.boolean().optional(),
    commissionPercent: CommissionPercentSchema.nullable().optional(),
    hotelDetails: z.boolean().optional(),
  })
  .refine(
    (body) =>
      body.enabled !== undefined ||
      body.commissionPercent !== undefined ||
      body.hotelDetails !== undefined,
    {
      message: 'Nothing to change',
    },
  );
export type UpdateSupplierRequest = z.infer<typeof UpdateSupplierRequestSchema>;

/** Response of `PATCH /api/suppliers/:id`. */
export const UpdateSupplierResponseSchema = z.object({ supplier: SupplierViewSchema });
export type UpdateSupplierResponse = z.infer<typeof UpdateSupplierResponseSchema>;

/**
 * Response of `POST /api/suppliers/:id/sync`: `queued` — a sync was put in the queue now; false —
 * one was already there (queued, running or waiting for a retry: `supplier.catalog.job` says which
 * and until when), and that one will do.
 */
export const SyncSupplierResponseSchema = z.object({
  queued: z.boolean(),
  supplier: SupplierViewSchema,
});
export type SyncSupplierResponse = z.infer<typeof SyncSupplierResponseSchema>;

/** `code` values of ApiError the «Поставщики» routes answer with. The admin panel translates by code. */
export const SuppliersErrorCode = {
  /** 404: no supplier with this id. */
  notFound: 'SUPPLIER_NOT_FOUND',
  /** 409: the supplier's address and token are not set: there is nothing to sync with. */
  notConfigured: 'SUPPLIER_NOT_CONFIGURED',
} as const;
