import { Inject, Injectable } from '@nestjs/common';
import { eq, type SQL, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  type CatalogCounts,
  type CatalogSyncOutcome,
  type CatalogSyncSummary,
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
  suppliers,
} from '../db/schema.js';
import type {
  SupplierCountry,
  SupplierDeparture,
  SupplierHotel,
  SupplierMeal,
  SupplierResort,
} from '../suppliers/travel-supplier.js';

/**
 * Rows per INSERT. A hotel row is 11 parameters, so a batch stays far below PostgreSQL's 65 535
 * parameters per statement, and one statement of a thousand rows takes milliseconds: the
 * statement timeout (15 s) is never near, and a large country is a handful of statements.
 */
export const CATALOG_WRITE_BATCH = 1_000;

/** A route: a country sold from a departure city. */
export interface CatalogRoute {
  departureExternalId: string;
  countryExternalId: string;
}

/** The ids one sync saw, per table: everything else of the supplier is switched off at its end. */
export interface CatalogSeen {
  departures: readonly string[];
  countries: readonly string[];
  routes: readonly CatalogRoute[];
  resorts: readonly string[];
  meals: readonly string[];
  hotels: readonly string[];
}

/** Rows each table switched off at the end of a sync. */
export type CatalogDeactivated = CatalogCounts;

/**
 * When the resorts or hotels of a country that is still sold would lose more than this many rows
 * at once — and more than `CATALOG_SHRINK_SHARE` of the country's active rows — the loss is held
 * back for one sync: an empty or cut-off answer for one country (an operator's hiccup, `no_results`
 * for a route closed for the night) must not take a country out of search for a whole day. A real
 * shrink is seen again by the next sync, which then takes it (the country is in `heldBefore`).
 */
export const CATALOG_SHRINK_MIN_ROWS = 20;
export const CATALOG_SHRINK_SHARE = 0.3;
/*
 * The same for the routes of a departure city still listed: losing more than half of them at once
 * (an empty `SearchTour_STATES`, `no_results`, for one city) is held back for one sync too. Routes
 * are few, so there is no minimum.
 */

/** What the end of a sync needs besides the ids it saw. */
export interface CatalogFinishInput {
  counts: CatalogCounts;
  skipped: CatalogSyncSummary['skipped'];
  /**
   * Keep the whole catalog active this time, with the reason for the supplier's record: the
   * departure cities or countries fell too sharply to trust (CatalogSync decides). The groups
   * whose own loss is too sharp are still recorded as held, so the next sync passes them as
   * `heldBefore` and holds once any other group whose loss first appears then.
   */
  holdAll?: string;
  /**
   * What the previous sync held back (its `held.countries` and `held.departures`): a shrink seen
   * twice is taken as real.
   */
  heldBefore: { countries: readonly string[]; departures: readonly string[] };
}

export interface CatalogFinish {
  deactivated: CatalogDeactivated;
  summary: CatalogSyncSummary;
}

/** A country (or departure city) whose loss of rows was held back. */
interface HeldGroup {
  group: string;
  rows: number;
}

/**
 * The upsert of one table: insert new rows; update a known row only when one of `data` differs
 * or the row was switched off. An unchanged row is not written at all — no new row version, no
 * trigger, no WAL — so a sync of an unchanged catalog writes nothing.
 */
interface UpsertSpec {
  table: PgTable;
  /** The unique key: supplier and the supplier's id (routes: departure and country). */
  target: PgColumn[];
  /** The columns the supplier's data fills, by their property name in the schema. */
  data: Record<string, PgColumn>;
}

/**
 * Writes a supplier's catalog and the state of its sync. Every write is a statement over a batch
 * of rows, never one per row, and none of them waits for a supplier: the sync calls the supplier
 * first and writes after (stage 2 plan, section 7).
 */
@Injectable()
export class CatalogStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** A sync of the supplier starts now. */
  async startAttempt(supplierId: string): Promise<void> {
    await this.db
      .update(suppliers)
      .set({ lastSyncAttemptAt: sql`now()` })
      .where(eq(suppliers.id, supplierId));
  }

  /** Each write returns how many rows it inserted, changed or switched back on. */
  writeDepartures(supplierId: string, rows: readonly SupplierDeparture[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierDepartures,
        target: [supplierDepartures.supplierId, supplierDepartures.externalId],
        data: { name: supplierDepartures.name, latinName: supplierDepartures.latinName },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        name: row.name,
        latinName: row.latinName ?? null,
      })),
    );
  }

  writeCountries(supplierId: string, rows: readonly SupplierCountry[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierCountries,
        target: [supplierCountries.supplierId, supplierCountries.externalId],
        data: { name: supplierCountries.name, latinName: supplierCountries.latinName },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        name: row.name,
        latinName: row.latinName ?? null,
      })),
    );
  }

  writeRoutes(supplierId: string, rows: readonly CatalogRoute[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierRoutes,
        target: [
          supplierRoutes.supplierId,
          supplierRoutes.departureExternalId,
          supplierRoutes.countryExternalId,
        ],
        data: {},
      },
      rows.map((row) => ({
        supplierId,
        departureExternalId: row.departureExternalId,
        countryExternalId: row.countryExternalId,
      })),
    );
  }

  writeResorts(supplierId: string, rows: readonly SupplierResort[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierResorts,
        target: [supplierResorts.supplierId, supplierResorts.externalId],
        data: {
          countryExternalId: supplierResorts.countryExternalId,
          name: supplierResorts.name,
          latinName: supplierResorts.latinName,
          // The region of the town (stage 10, part 3): a town whose region changed is rewritten.
          regionExternalId: supplierResorts.regionExternalId,
          regionName: supplierResorts.regionName,
          regionLatinName: supplierResorts.regionLatinName,
        },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        countryExternalId: row.countryExternalId,
        name: row.name,
        latinName: row.latinName ?? null,
        regionExternalId: row.region?.externalId ?? null,
        regionName: row.region?.name ?? null,
        regionLatinName: row.region?.latinName ?? null,
      })),
    );
  }

  writeMeals(supplierId: string, rows: readonly SupplierMeal[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierMeals,
        target: [supplierMeals.supplierId, supplierMeals.externalId],
        data: { name: supplierMeals.name, latinName: supplierMeals.latinName },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        name: row.name,
        latinName: row.latinName ?? null,
      })),
    );
  }

  writeHotels(supplierId: string, rows: readonly SupplierHotel[]): Promise<number> {
    return this.#upsert(
      {
        table: supplierHotels,
        target: [supplierHotels.supplierId, supplierHotels.externalId],
        data: {
          countryExternalId: supplierHotels.countryExternalId,
          resortExternalId: supplierHotels.resortExternalId,
          name: supplierHotels.name,
          latinName: supplierHotels.latinName,
          stars: supplierHotels.stars,
          starKey: supplierHotels.starKey,
          starGroupKeys: supplierHotels.starGroupKeys,
          latitude: supplierHotels.latitude,
          longitude: supplierHotels.longitude,
        },
      },
      rows.map((row) => ({
        supplierId,
        externalId: row.externalId,
        countryExternalId: row.countryExternalId,
        resortExternalId: row.resortExternalId,
        name: row.name,
        latinName: row.latinName ?? null,
        stars: row.stars ?? null,
        starKey: row.starKey ?? null,
        starGroupKeys: row.starGroupKeys,
        latitude: row.latitude ?? null,
        longitude: row.longitude ?? null,
      })),
    );
  }

  /** What the last successful sync of the supplier saw; undefined before the first one. */
  async previousSummary(supplierId: string): Promise<CatalogSyncSummary | undefined> {
    const [row] = await this.db
      .select({ counts: suppliers.lastSyncCounts })
      .from(suppliers)
      .where(eq(suppliers.id, supplierId))
      .limit(1);
    return row?.counts ?? undefined;
  }

  /**
   * The end of a complete sync, in one short transaction: every row of the supplier the sync did
   * not see is switched off (never deleted) — except a shrink too sharp to trust (`holdAll`; a
   * country losing more than `CATALOG_SHRINK_*` of its resorts or hotels; a departure city losing
   * more than half of its routes, which keeps the countries only it sells, with their resorts and
   * hotels: no active route points at an inactive country) — and the supplier
   * records the success, what the sync saw and what it held back. Only called after every
   * directory was read and written.
   */
  async finish(
    supplierId: string,
    seen: CatalogSeen,
    input: CatalogFinishInput,
  ): Promise<CatalogFinish> {
    return withTransaction(this.pool, async (tx) => {
      const deactivated: CatalogDeactivated = {
        departures: 0,
        countries: 0,
        routes: 0,
        resorts: 0,
        meals: 0,
        hotels: 0,
      };
      const heldRoutes: HeldGroup[] = [];
      const heldResorts: HeldGroup[] = [];
      const heldHotels: HeldGroup[] = [];
      // Holding the whole catalog switches nothing off, but still works out which groups lost too
      // much: those, and only those, are taken by the next sync.
      const dry = input.holdAll !== undefined;
      const off = async (table: PgTable, unseen: SQL): Promise<number> => {
        if (dry) return 0;
        const result = await tx.execute(
          sql`UPDATE ${table} SET active = false WHERE supplier_id = ${supplierId} AND active AND ${unseen}`,
        );
        return result.rowCount ?? 0;
      };
      const notSeen = (table: PgTable, ids: readonly string[]) =>
        sql`NOT EXISTS (SELECT 1 FROM unnest(${toArray(ids)}::text[]) AS seen(id) WHERE seen.id = ${table}.external_id)`;
      /**
       * One statement for a table whose rows belong to a group (a country, a departure city):
       * the unseen rows (`unseen`, on the alias `t`), their count per group, the groups still
       * listed whose loss is too large (`tooMany`, given the lost and the active rows) and not
       * held back before, and the update of the rest. When the whole catalog is held (`dry`),
       * nothing is updated, and every group whose loss is too large is recorded, held before or
       * not: its loss is held again this time, so the next sync takes it.
       */
      const offGrouped = async (spec: {
        table: PgTable;
        group: 'country_external_id' | 'departure_external_id';
        unseen: SQL;
        listed: readonly string[];
        heldBefore: readonly string[];
        tooMany: (lost: SQL, active: SQL) => SQL;
        held: HeldGroup[];
      }): Promise<number> => {
        const group = sql.raw(spec.group);
        const active = sql`(SELECT count(*) FROM ${spec.table} a WHERE a.supplier_id = ${supplierId} AND a.active AND a.${group} = shrink.grp)`;
        const result = await tx.execute<{ deactivated: number; held: HeldGroup[] }>(sql`
            WITH gone AS (
              SELECT t.id, t.${group} AS grp
              FROM ${spec.table} t
              WHERE t.supplier_id = ${supplierId} AND t.active AND ${spec.unseen}
            ),
            shrink AS (
              SELECT gone.grp, count(*)::int AS rows FROM gone GROUP BY gone.grp
            ),
            held AS (
              SELECT shrink.grp, shrink.rows FROM shrink
              WHERE shrink.grp = ANY(${toArray(spec.listed)}::text[])
                AND NOT (shrink.grp = ANY(${toArray(dry ? [] : spec.heldBefore)}::text[]))
                AND ${spec.tooMany(sql`shrink.rows`, active)}
            ),
            off AS (
              UPDATE ${spec.table} SET active = false FROM gone
              WHERE ${spec.table}.id = gone.id AND gone.grp NOT IN (SELECT held.grp FROM held)
                AND ${sql.raw(dry ? 'false' : 'true')}
              RETURNING 1
            )
            SELECT
              (SELECT count(*) FROM off)::int AS deactivated,
              COALESCE(
                (SELECT json_agg(json_build_object('group', held.grp, 'rows', held.rows) ORDER BY held.grp) FROM held),
                '[]'::json
              ) AS held
          `);
        const [row] = result.rows;
        spec.held.push(...(row?.held ?? []));
        return row?.deactivated ?? 0;
      };
      const unseenIn = (ids: readonly string[]) =>
        sql`NOT EXISTS (SELECT 1 FROM unnest(${toArray(ids)}::text[]) AS seen(id) WHERE seen.id = t.external_id)`;
      const countryShrink = (lost: SQL, active: SQL) =>
        sql`${lost} > GREATEST(${CATALOG_SHRINK_MIN_ROWS}::int, ${CATALOG_SHRINK_SHARE}::numeric * ${active})`;
      deactivated.departures = await off(
        supplierDepartures,
        notSeen(supplierDepartures, seen.departures),
      );
      // Routes before countries: a departure city whose routes are held keeps them, and so the
      // countries only it sells stay active too, with their resorts and hotels.
      deactivated.routes = await offGrouped({
        table: supplierRoutes,
        group: 'departure_external_id',
        unseen: sql`NOT EXISTS (SELECT 1 FROM unnest(${toArray(seen.routes.map((route) => route.departureExternalId))}::text[], ${toArray(seen.routes.map((route) => route.countryExternalId))}::text[]) AS seen(departure, country) WHERE seen.departure = t.departure_external_id AND seen.country = t.country_external_id)`,
        listed: seen.departures,
        heldBefore: input.heldBefore.departures,
        tooMany: (lost, active) => sql`${lost} * 2 > ${active}`,
        held: heldRoutes,
      });
      // Countries not seen but still on an active route: those of the held departure cities
      // (every other unseen route was just switched off). Their directories were not asked for
      // this time, so nothing about their resorts and hotels is known either.
      const kept = (
        await tx.execute<{ id: string }>(
          sql`SELECT DISTINCT country_external_id AS id FROM ${supplierRoutes} WHERE supplier_id = ${supplierId} AND active AND NOT (country_external_id = ANY(${toArray(seen.countries)}::text[]))`,
        )
      ).rows.map((row) => row.id);
      deactivated.countries = await off(
        supplierCountries,
        notSeen(supplierCountries, [...seen.countries, ...kept]),
      );
      const notKept = sql`NOT (t.country_external_id = ANY(${toArray(kept)}::text[]))`;
      deactivated.resorts = await offGrouped({
        table: supplierResorts,
        group: 'country_external_id',
        unseen: sql`${unseenIn(seen.resorts)} AND ${notKept}`,
        listed: seen.countries,
        heldBefore: input.heldBefore.countries,
        tooMany: countryShrink,
        held: heldResorts,
      });
      deactivated.meals = await off(supplierMeals, notSeen(supplierMeals, seen.meals));
      deactivated.hotels = await offGrouped({
        table: supplierHotels,
        group: 'country_external_id',
        unseen: sql`${unseenIn(seen.hotels)} AND ${notKept}`,
        listed: seen.countries,
        heldBefore: input.heldBefore.countries,
        tooMany: countryShrink,
        held: heldHotels,
      });
      const groups = (...held: HeldGroup[][]) =>
        [...new Set(held.flat().map((item) => item.group))].sort();
      const sum = (held: HeldGroup[]) => held.reduce((total, item) => total + item.rows, 0);
      const summary: CatalogSyncSummary = {
        ...input.counts,
        skipped: input.skipped,
        held: {
          all: input.holdAll !== undefined,
          countries: groups(heldResorts, heldHotels),
          departures: groups(heldRoutes),
          routes: sum(heldRoutes),
          resorts: sum(heldResorts),
          hotels: sum(heldHotels),
        },
      };
      await tx
        .update(suppliers)
        .set({
          lastSyncAt: sql`now()`,
          lastSyncOutcome: 'ok',
          lastSyncError: input.holdAll ?? heldText(summary.held),
          lastSyncCounts: summary,
        })
        .where(eq(suppliers.id, supplierId));
      return { deactivated, summary };
    });
  }

  /**
   * A sync that did not complete: the outcome and a sentence about it. The catalog stays as it
   * was — nothing is switched off — and so do the time and the counts of the last success.
   */
  async recordFailure(
    supplierId: string,
    outcome: Exclude<CatalogSyncOutcome, 'ok'>,
    error: string,
  ): Promise<void> {
    await this.db
      .update(suppliers)
      .set({ lastSyncOutcome: outcome, lastSyncError: error })
      .where(eq(suppliers.id, supplierId));
  }

  async #upsert(spec: UpsertSpec, rows: readonly Record<string, unknown>[]): Promise<number> {
    let written = 0;
    const columns = Object.values(spec.data);
    const set: Record<string, unknown> = { active: true };
    for (const [key, column] of Object.entries(spec.data)) {
      set[key] = sql.raw(`excluded.${quoted(column.name)}`);
    }
    // ROW(…) IS DISTINCT FROM ROW(…): null-safe, and one comparison for all the columns.
    const current = sql.join(
      [...columns.map((column) => sql`${column}`), sql`${spec.table}.active`],
      sql`, `,
    );
    const proposed = sql.join(
      [...columns.map((column) => sql.raw(`excluded.${quoted(column.name)}`)), sql`true`],
      sql`, `,
    );
    for (let start = 0; start < rows.length; start += CATALOG_WRITE_BATCH) {
      const batch = rows.slice(start, start + CATALOG_WRITE_BATCH);
      const result = await this.db
        .insert(spec.table)
        .values(batch)
        .onConflictDoUpdate({
          target: spec.target,
          set,
          setWhere: sql`ROW(${current}) IS DISTINCT FROM ROW(${proposed})`,
        });
      written += result.rowCount ?? 0;
    }
    return written;
  }
}

/** The sentence recorded for a held-back shrink of some groups; null when nothing was held. */
function heldText(held: CatalogSyncSummary['held']): string | null {
  const list = (ids: string[]) =>
    ids.slice(0, 5).join(', ') + (ids.length > 5 ? ` and ${ids.length - 5} more` : '');
  const parts: string[] = [];
  if (held.countries.length > 0) {
    parts.push(
      `kept ${held.hotels} hotels and ${held.resorts} resorts of countries ${list(held.countries)} active`,
    );
  }
  if (held.departures.length > 0) {
    parts.push(`kept ${held.routes} routes of departure cities ${list(held.departures)} active`);
  }
  if (parts.length === 0) return null;
  return `${parts.join('; ')}: the supplier listed far fewer than before; the next sync takes it as real if it repeats`;
}

/** A text array parameter: node-postgres sends a JavaScript array as a PostgreSQL array. */
function toArray(values: readonly string[]): SQL {
  return sql`${sql.param([...values])}`;
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
