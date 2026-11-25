import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { CatalogCounts, CatalogSyncOutcome, CatalogSyncSummary } from '../db/schema.js';
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import type {
  SupplierCallOptions,
  SupplierHotel,
  SupplierListing,
  SupplierMeal,
  SupplierResort,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import { type CatalogDeactivated, type CatalogRoute, CatalogStore } from './catalog-store.js';

/**
 * Requests a sync has under way at once unless its caller says otherwise: the supplier transport's
 * own default limit. The transport would hold any request beyond its limit in its queue, and the
 * wait there counts against the request's time limit, so a sync that handed it all of a country's
 * requests at once would time out the last of them on a large catalog. CatalogJobs passes the
 * setting the transport reads (`search.supplierConcurrency`), so both follow it.
 */
// Two, as before part 31 of stage 10 raised the transport's default for the search by days:
// the nightly sync is in no hurry and stays gentle with the supplier (CatalogJobs caps it too).
export const CATALOG_SYNC_REQUESTS_AT_A_TIME = 2;

/** The supplier a sync is for: its id (the catalog rows) and code (the log lines). */
export interface CatalogSyncTarget {
  id: string;
  code: string;
}

export interface CatalogSyncResult {
  /** Rows of each kind the supplier listed (each once, however many routes listed it). */
  counts: CatalogCounts;
  /** Rows inserted, changed or switched back on. */
  written: CatalogCounts;
  /** Rows switched off: the supplier no longer lists them. */
  deactivated: CatalogDeactivated;
  /** Rows of the supplier's answers that could not be read and were left out. */
  skipped: CatalogSyncSummary['skipped'];
  /** Rows the supplier no longer listed but that stayed active this time (see CatalogStore). */
  held: CatalogSyncSummary['held'];
}

/** Where the sync writes its lines. PinoLogger fits it. */
export interface CatalogSyncLogger {
  debug(fields: Record<string, unknown>, message: string): void;
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * A sync refused by the sync itself, with the outcome it records and whether another attempt may
 * go better: an answer that would wipe out the catalog (no departure cities at all) is much more
 * likely an operator's maintenance than the truth, and passes.
 */
export class CatalogSyncError extends Error {
  override readonly name = 'CatalogSyncError';

  constructor(
    readonly outcome: Exclude<CatalogSyncOutcome, 'ok'>,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/**
 * Supplier failures a later attempt may not meet: no answer in time, the supplier down. A refused
 * token (`auth`), a request the supplier rejects (`bad_request`) or an answer we do not understand
 * (`unknown`) comes back the same until someone changes something, so retrying it only spends the
 * supplier's requests.
 */
const RETRYABLE_SUPPLIER_CODES: ReadonlySet<string> = new Set(['timeout', 'unavailable']);

/**
 * PostgreSQL error classes (the first two characters of SQLSTATE) of a statement that fails the
 * same way however often it runs: cardinality (21), data (22), integrity constraint (23), syntax
 * or schema (42). Our bug, not a passing state of the database; connection (08), resources (53),
 * operator intervention (57), rollback (40) and internal (XX) errors stay retryable.
 */
const LASTING_SQLSTATE = /^(?:21|22|23|42)[0-9A-Z]{3}$/;

/**
 * Whether a failed sync is worth another attempt by the queue: a passing supplier failure, our own
 * passing failure (the database restarting, a connection lost or timed out), an interrupted job
 * and a refusal the sync marks as passing are; a lasting supplier failure is not, and neither is
 * a lasting failure of ours (`isLastingOwnFailure`): retrying it would spend a full sync's
 * supplier requests on each attempt to fail the same way.
 */
export function isRetryableSyncFailure(error: unknown): boolean {
  if (error instanceof SupplierError) return RETRYABLE_SUPPLIER_CODES.has(error.code);
  if (error instanceof CatalogSyncError) return error.retryable;
  return !isLastingOwnFailure(error);
}

/**
 * A failure of ours that comes back the same on every attempt: a PostgreSQL error of a lasting
 * class (`LASTING_SQLSTATE`), or a `TypeError` or `RangeError` (a bug in our code), found on the error or along
 * its `cause` chain — Drizzle wraps the driver's error in its own.
 */
function isLastingOwnFailure(error: unknown): boolean {
  const visited = new Set<unknown>();
  for (let current = error; current instanceof Error && !visited.has(current);) {
    visited.add(current);
    if (current instanceof TypeError || current instanceof RangeError) return true;
    const code: unknown = (current as { code?: unknown }).code;
    if (typeof code === 'string' && LASTING_SQLSTATE.test(code)) return true;
    current = current.cause;
  }
  return false;
}

/**
 * The departure cities or the countries fell to less than half of the last successful sync's, or
 * the meal groups vanished: the whole catalog stays active this time (CatalogStore.finish,
 * `holdAll`). The last success records the smaller numbers even when it holds, so the next sync
 * that sees the same takes it as real, while a further collapse is held once more.
 */
function globalShrink(
  previous: CatalogSyncSummary | undefined,
  departures: number,
  countries: number,
  meals: number,
): string | undefined {
  if (!previous) return undefined;
  if (meals === 0 && previous.meals > 0) {
    return `kept the whole catalog active: the supplier listed no meal groups, last time ${previous.meals}; the next sync takes it as real if it repeats`;
  }
  if (departures * 2 >= previous.departures && countries * 2 >= previous.countries)
    return undefined;
  return `kept the whole catalog active: the supplier listed ${departures} departure cities and ${countries} countries, last time ${previous.departures} and ${previous.countries}; the next sync takes it as real if it repeats`;
}

/**
 * Reads a supplier's whole catalog and writes it: departure cities, then the countries of each
 * (the routes), then country by country the resorts, meal groups and hotels of every departure
 * city that sells it. At most one country's answers are held at a time: they are merged, written,
 * and dropped before the next country is asked for. An entity listed under several departure
 * cities is written once; one listed under several countries keeps the first. Requests run as
 * many at a time as the supplier's transport allows; the first failure cancels the others and
 * fails the sync. Rows the supplier no longer lists are switched off only at the end of a
 * complete sync, and a shrink too sharp to trust is held back for one sync (CatalogStore.finish);
 * a failed sync changes nothing it did not write.
 */
@Injectable()
export class CatalogSync {
  constructor(
    private readonly store: CatalogStore,
    @InjectPinoLogger(CatalogSync.name) private readonly logger: CatalogSyncLogger,
  ) {}

  /**
   * Syncs the supplier's catalog through its adapter, recording the attempt and its outcome on
   * the supplier, with at most `requestsAtATime` requests under way (read once, at the start).
   * Rejects with the failure, after recording it; with `signal` aborted, with the signal's reason
   * (outcome `interrupted`).
   */
  async sync(
    supplier: CatalogSyncTarget,
    adapter: TravelSupplier,
    signal?: AbortSignal,
    requestsAtATime = CATALOG_SYNC_REQUESTS_AT_A_TIME,
  ): Promise<CatalogSyncResult> {
    const started = performance.now();
    await this.store.startAttempt(supplier.id);
    try {
      const result = await this.#sync(supplier, adapter, signal, requestsAtATime);
      this.logger.info(
        { supplier: supplier.code, ...result, ms: Math.round(performance.now() - started) },
        'catalog synced',
      );
      return result;
    } catch (error) {
      const outcome = failureOutcome(error, signal);
      this.logger.warn(
        {
          supplier: supplier.code,
          outcome,
          retry: outcome === 'interrupted' || isRetryableSyncFailure(error),
          err: error,
          ms: Math.round(performance.now() - started),
        },
        'catalog sync failed',
      );
      try {
        await this.store.recordFailure(supplier.id, outcome, failureText(error, outcome));
      } catch (recordError) {
        // The sync's own failure is what the caller must see; this one is only logged.
        this.logger.warn(
          { supplier: supplier.code, err: recordError },
          'catalog sync failure not recorded',
        );
      }
      throw error;
    }
  }

  async #sync(
    supplier: CatalogSyncTarget,
    adapter: TravelSupplier,
    outer: AbortSignal | undefined,
    requestsAtATime: number,
  ): Promise<CatalogSyncResult> {
    // Cancels the requests still running when one of their siblings fails.
    const siblings = new AbortController();
    const signal = outer ? AbortSignal.any([outer, siblings.signal]) : siblings.signal;
    const options: SupplierCallOptions = { signal };
    const limit = new ConcurrencyLimit(requestsAtATime);
    /** A request that starts only when one of the sync's slots is free. */
    const call = <T>(request: () => Promise<T>): Promise<T> => limit.run(request, signal);
    const together = async <T>(calls: Promise<T>[]): Promise<T[]> => {
      try {
        return await Promise.all(calls);
      } catch (error) {
        siblings.abort(error);
        throw error;
      }
    };
    const id = supplier.id;
    const previous = await this.store.previousSummary(id);
    const skipped = { resorts: 0, meals: 0, hotels: 0 };
    /** The rows of a listing; its unreadable rows counted and logged (where, never what). */
    const readable = <T>(
      listing: SupplierListing<T>,
      kind: keyof typeof skipped,
      departureId: string,
      countryId: string,
    ): T[] => {
      if (listing.skipped > 0) {
        skipped[kind] += listing.skipped;
        this.logger.warn(
          {
            supplier: supplier.code,
            kind,
            departure: departureId,
            country: countryId,
            skipped: listing.skipped,
            fields: listing.problems,
          },
          'catalog rows skipped',
        );
      }
      return listing.items;
    };

    const departures = unique(
      await call(() => adapter.listDepartures(options)),
      (row) => row.externalId,
    );
    if (departures.length === 0) {
      throw new CatalogSyncError(
        'unknown',
        'the supplier lists no departure cities; the catalog is kept as it was',
        true,
      );
    }
    const written = { departures: 0, countries: 0, routes: 0, resorts: 0, meals: 0, hotels: 0 };
    written.departures = await this.store.writeDepartures(id, departures);
    signal.throwIfAborted();

    const listed = await together(
      departures.map((departure) =>
        call(() => adapter.listCountries(departure.externalId, options)),
      ),
    );
    const routes: CatalogRoute[] = [];
    // Country id → the departure cities that sell it, in the order the supplier lists them.
    const sellers = new Map<string, string[]>();
    const countries = unique(
      listed.flatMap((countriesOfDeparture, index) => {
        const departureId = departures[index]!.externalId;
        for (const country of unique(countriesOfDeparture, (row) => row.externalId)) {
          routes.push({ departureExternalId: departureId, countryExternalId: country.externalId });
          const known = sellers.get(country.externalId);
          if (known) known.push(departureId);
          else sellers.set(country.externalId, [departureId]);
        }
        return countriesOfDeparture;
      }),
      (row) => row.externalId,
    );
    written.countries = await this.store.writeCountries(id, countries);
    written.routes = await this.store.writeRoutes(id, routes);
    signal.throwIfAborted();

    // Every resort and hotel written by this sync: one listed under a second country keeps the
    // first (otherwise each sync would move it back and forth, rewriting it twice).
    const seenResorts = new Set<string>();
    const seenHotels = new Set<string>();
    // Meal groups are the supplier's, not a country's: a handful, kept until the end.
    const meals = new Map<string, SupplierMeal>();
    for (const [countryId, departureIds] of sellers) {
      const answers = await together(
        departureIds.map((departureId) =>
          Promise.all([
            call(() => adapter.listResorts(departureId, countryId, options)),
            call(() => adapter.listMeals(departureId, countryId, options)),
            call(() => adapter.listHotels(departureId, countryId, options)),
          ]),
        ),
      );
      const resorts = new Map<string, SupplierResort>();
      const hotels = new Map<string, SupplierHotel>();
      answers.forEach(([resortList, mealList, hotelList], index) => {
        const departureId = departureIds[index]!;
        for (const resort of readable(resortList, 'resorts', departureId, countryId)) {
          if (!seenResorts.has(resort.externalId) && !resorts.has(resort.externalId)) {
            resorts.set(resort.externalId, resort);
          }
        }
        for (const meal of readable(mealList, 'meals', departureId, countryId)) {
          if (!meals.has(meal.externalId)) meals.set(meal.externalId, meal);
        }
        for (const hotel of readable(hotelList, 'hotels', departureId, countryId)) {
          if (!seenHotels.has(hotel.externalId) && !hotels.has(hotel.externalId)) {
            hotels.set(hotel.externalId, hotel);
          }
        }
      });
      written.resorts += await this.store.writeResorts(id, [...resorts.values()]);
      written.hotels += await this.store.writeHotels(id, [...hotels.values()]);
      for (const resortId of resorts.keys()) seenResorts.add(resortId);
      for (const hotelId of hotels.keys()) seenHotels.add(hotelId);
      this.logger.debug(
        {
          supplier: supplier.code,
          country: countryId,
          departures: departureIds.length,
          resorts: resorts.size,
          hotels: hotels.size,
        },
        'catalog country synced',
      );
      signal.throwIfAborted();
    }
    written.meals = await this.store.writeMeals(id, [...meals.values()]);

    const seen = {
      departures: departures.map((row) => row.externalId),
      countries: countries.map((row) => row.externalId),
      routes,
      resorts: [...seenResorts],
      meals: [...meals.keys()],
      hotels: [...seenHotels],
    };
    const counts: CatalogCounts = {
      departures: seen.departures.length,
      countries: seen.countries.length,
      routes: seen.routes.length,
      resorts: seen.resorts.length,
      meals: seen.meals.length,
      hotels: seen.hotels.length,
    };
    signal.throwIfAborted();
    const holdAll = globalShrink(previous, counts.departures, counts.countries, counts.meals);
    // What the previous sync held per group — a sync that held the whole catalog records the
    // groups whose own loss was too sharp too: those are taken now, any other is held once.
    const heldBefore = {
      countries: previous?.held.countries ?? [],
      departures: previous?.held.departures ?? [],
    };
    const { deactivated, summary } = await this.store.finish(id, seen, {
      counts,
      skipped,
      heldBefore,
      ...(holdAll === undefined ? {} : { holdAll }),
    });
    if (
      summary.held.all ||
      summary.held.countries.length > 0 ||
      summary.held.departures.length > 0
    ) {
      this.logger.warn({ supplier: supplier.code, held: summary.held }, 'catalog shrink held');
    }
    return { counts, written, deactivated, skipped, held: summary.held };
  }
}

/** The first of each id, in order. */
function unique<T>(rows: readonly T[], key: (row: T) => string): T[] {
  const byKey = new Map<string, T>();
  for (const row of rows) if (!byKey.has(key(row))) byKey.set(key(row), row);
  return [...byKey.values()];
}

function failureOutcome(
  error: unknown,
  signal: AbortSignal | undefined,
): Exclude<CatalogSyncOutcome, 'ok'> {
  if (signal?.aborted) return 'interrupted';
  if (error instanceof SupplierError) return error.code;
  if (error instanceof CatalogSyncError) return error.outcome;
  return 'internal';
}

/**
 * The sentence the admin panel shows. A supplier error's message names the method, the code and
 * the supplier's words, never the request or the token; our own failure stays in the log, where
 * it is written whole.
 */
function failureText(error: unknown, outcome: CatalogSyncOutcome): string {
  if (outcome === 'interrupted') return 'the sync was stopped before it finished';
  if (error instanceof SupplierError || error instanceof CatalogSyncError) return error.message;
  return 'internal error; the worker log has the details';
}
