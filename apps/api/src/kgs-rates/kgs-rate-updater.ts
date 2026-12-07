import { isDeepStrictEqual } from 'node:util';
import {
  KGS_RATE_CURRENCIES,
  KGS_RATE_STALE_DAYS,
  type KgsRateOutcome,
  type KgsRates,
  type KgsRatesResponse,
  SETTINGS,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  kgsRates,
  settings,
  settingsHistory,
  supplierDepartures,
  supplierRoutes,
} from '../db/schema.js';
import { DESTINATION_DEPARTURES } from '../destinations/destination-calendar.js';
import { HOTEL_PAGES_SUPPLIER } from '../hotels/hotel-matches.js';
import { MANAGER_ACCESS_LOCK_SQL } from '../managers/manager-accounts.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierCurrencyRate } from '../suppliers/travel-supplier.js';
import { kgsRateFinding } from '../system/system-rules.js';
import {
  bishkekDate,
  changePercent,
  rateRefusal,
  type SupplierKgsRate,
  supplierKgsRates,
} from './kgs-rate-math.js';

/*
 * The som rates of Kompas (stage 10, part 59 — the owner, 2026-12-07: «Курс к сому брать у Компас.
 * Раз в день обновлять»). The worker's job `kgs.rates` (hourly; it reads Kompas only while today's
 * rates in Bishkek are not taken yet: once a day, from the night on) and the button «Обновить
 * сейчас» call `refresh`. The rate in force stays `business.kgsRates`: its readers do not change,
 * only who writes it. One rate for the agency, for every supplier.
 */

/** The supplier whose rates are read: Kompas, by its code — as the hotel pages find it. */
export const KGS_RATE_SUPPLIER = HOTEL_PAGES_SUPPLIER;
/** Directions tried, one after another, until one answers with a som rate. */
export const KGS_RATE_DIRECTIONS = 3;

/** Where the updater writes its lines. PinoLogger fits it. */
export interface KgsRateLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

const RATES_KEY = 'business.kgsRates';
const SWITCH_KEY = 'business.kgsRatesFromKompas';

@Injectable()
export class KgsRateUpdater {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findByCode' | 'adapterFor'>,
    @Inject(SettingsService)
    private readonly settings: Pick<SettingsService, 'current' | 'invalidate'>,
    @InjectPinoLogger(KgsRateUpdater.name) private readonly logger: KgsRateLogger,
  ) {}

  /**
   * The job: reads Kompas unless today's (Bishkek) rates of every currency are Kompas's already.
   */
  async daily(now = new Date(), signal?: AbortSignal): Promise<{ outcome: KgsRateOutcome }> {
    if (!(await this.settings.current(SWITCH_KEY))) return { outcome: 'manual' };
    const rows = await this.db.select().from(kgsRates);
    const today = bishkekDate(now);
    const done = KGS_RATE_CURRENCIES.every((currency) =>
      rows.some(
        (row) =>
          row.currency === currency &&
          row.source === 'kompas' &&
          bishkekDate(row.fetchedAt) === today,
      ),
    );
    if (done) return { outcome: 'unchanged' };
    return { outcome: await this.refresh(now, signal) };
  }

  /**
   * Reads the rates of Kompas and takes each one that is valid and within a tenth of the rate in
   * force; a value refused is recorded with the rate kept (the alert `kgs_rate`). Kompas silent or
   * without a som rate — nothing changes (`failed`). The rates set by hand (the switch off) are
   * never touched.
   */
  async refresh(now = new Date(), signal?: AbortSignal): Promise<KgsRateOutcome> {
    if (!(await this.settings.current(SWITCH_KEY))) return 'manual';
    const supplier = await this.suppliers.findByCode(KGS_RATE_SUPPLIER);
    const adapter =
      supplier === undefined || !supplier.enabled ? undefined : this.suppliers.adapterFor(supplier);
    if (supplier === undefined || adapter?.listCurrencyRates === undefined) return 'no_supplier';
    const directions = await this.db
      .select({
        departure: supplierRoutes.departureExternalId,
        country: supplierRoutes.countryExternalId,
      })
      .from(supplierRoutes)
      .innerJoin(
        supplierDepartures,
        and(
          eq(supplierDepartures.supplierId, supplierRoutes.supplierId),
          eq(supplierDepartures.externalId, supplierRoutes.departureExternalId),
        ),
      )
      .where(
        and(
          eq(supplierRoutes.supplierId, supplier.id),
          eq(supplierRoutes.active, true),
          eq(supplierDepartures.active, true),
          inArray(supplierDepartures.name, [...DESTINATION_DEPARTURES]),
        ),
      )
      .orderBy(
        desc(sql`${supplierDepartures.name} = ${DESTINATION_DEPARTURES[0]}`),
        supplierRoutes.departureExternalId,
        supplierRoutes.countryExternalId,
      )
      .limit(KGS_RATE_DIRECTIONS);
    let found: Partial<Record<(typeof KGS_RATE_CURRENCIES)[number], SupplierKgsRate>> = {};
    for (const direction of directions) {
      signal?.throwIfAborted();
      let rates: SupplierCurrencyRate[];
      try {
        rates = await adapter.listCurrencyRates(
          direction.departure,
          direction.country,
          signal === undefined ? {} : { signal },
        );
      } catch (error) {
        if (signal?.aborted === true) throw error;
        this.logger.warn(
          { code: error instanceof SupplierError ? error.code : 'error' },
          'kgs rates of a direction not read',
        );
        continue;
      }
      found = supplierKgsRates(rates);
      if (Object.keys(found).length > 0) break;
    }
    if (Object.keys(found).length === 0) {
      this.logger.warn({ directions: directions.length }, 'kgs rates: kompas gave no som rate');
      return 'failed';
    }
    const outcome = await withTransaction(this.pool, (tx) => this.#take(tx, found, now));
    this.settings.invalidate();
    return outcome;
  }

  /** Under the lock of the administrators' changes: the switch again, then each rate. */
  async #take(
    tx: Tx,
    found: Partial<Record<(typeof KGS_RATE_CURRENCIES)[number], SupplierKgsRate>>,
    now: Date,
  ): Promise<KgsRateOutcome> {
    await tx.execute(sql.raw(MANAGER_ACCESS_LOCK_SQL));
    const stored = new Map(
      (
        await tx
          .select({ key: settings.key, value: settings.value })
          .from(settings)
          .where(inArray(settings.key, [RATES_KEY, SWITCH_KEY]))
      ).map((row) => [row.key, row.value]),
    );
    const on = SETTINGS[SWITCH_KEY].schema.safeParse(stored.get(SWITCH_KEY));
    if (!(on.success ? on.data : SETTINGS[SWITCH_KEY].default)) return 'manual';
    const parsed = SETTINGS[RATES_KEY].schema.safeParse(stored.get(RATES_KEY));
    const current: KgsRates = parsed.success ? parsed.data : {};
    const next: KgsRates = { ...current };
    let refused = false;
    for (const currency of KGS_RATE_CURRENCIES) {
      const rate = found[currency];
      if (rate === undefined) continue;
      const kept = current[currency];
      const refusal = rateRefusal(rate.rate, kept);
      if (refusal !== undefined) {
        refused = true;
        this.logger.warn(
          {
            currency,
            rate: rate.rate,
            kept: kept ?? null,
            reason: refusal,
            percent: kept === undefined ? null : changePercent(rate.rate, kept),
          },
          'kgs rate of kompas refused: the rate in force stays',
        );
        if (kept !== undefined && Number.isFinite(rate.rate)) {
          await tx
            .update(kgsRates)
            .set({ refusedRate: rate.rate, refusedKept: kept, refusedAt: now })
            .where(eq(kgsRates.currency, currency));
        }
        continue;
      }
      next[currency] = rate.rate;
      const row = {
        rate: rate.rate,
        derived: rate.derived,
        source: 'kompas' as const,
        fetchedAt: now,
      };
      await tx
        .insert(kgsRates)
        .values({ currency, ...row })
        .onConflictDoUpdate({ target: kgsRates.currency, set: row });
    }
    const changed = !isDeepStrictEqual(next, current);
    if (changed) {
      await tx
        .insert(settings)
        .values({ key: RATES_KEY, value: next, updatedBy: null })
        .onConflictDoUpdate({ target: settings.key, set: { value: next, updatedBy: null } });
      await tx.insert(settingsHistory).values({
        key: RATES_KEY,
        oldValue: stored.get(RATES_KEY) ?? null,
        newValue: next,
        managerId: null,
      });
      this.logger.info({ from: current, to: next }, 'kgs rates of kompas taken');
    }
    if (refused) return 'refused';
    return changed ? 'updated' : 'unchanged';
  }

  /** What the block «Курс сома» shows. */
  async status(now = new Date()): Promise<KgsRatesResponse> {
    const [fromKompas, rates, rows] = await Promise.all([
      this.settings.current(SWITCH_KEY),
      this.settings.current(RATES_KEY),
      this.db.select().from(kgsRates),
    ]);
    const finding = fromKompas
      ? kgsRateFinding(
          rows.map((row) => ({ fetchedAt: row.fetchedAt, refused: null })),
          now,
        )
      : null;
    return {
      fromKompas,
      stale: finding !== null && finding.value !== null && finding.value >= KGS_RATE_STALE_DAYS,
      currencies: KGS_RATE_CURRENCIES.map((currency) => {
        const row = rows.find((one) => one.currency === currency);
        const refused =
          row !== undefined &&
          row.refusedAt !== null &&
          row.refusedRate !== null &&
          row.refusedKept !== null &&
          row.refusedAt.getTime() > row.fetchedAt.getTime()
            ? { rate: row.refusedRate, kept: row.refusedKept, at: row.refusedAt.toISOString() }
            : null;
        return {
          currency,
          rate: rates[currency] ?? null,
          source: row?.source ?? null,
          fetchedAt: row?.fetchedAt.toISOString() ?? null,
          derived: row?.derived ?? false,
          refused,
        };
      }),
    };
  }
}
