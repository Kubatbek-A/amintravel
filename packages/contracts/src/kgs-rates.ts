import * as z from 'zod';
import { KGS_RATE_CURRENCIES } from './settings.js';

/*
 * The som rates of Kompas (stage 10, part 59 — the owner, 2026-12-07: «Курс к сому брать у Компас.
 * Раз в день обновлять»). The worker reads them once a day and writes `business.kgsRates`; the block
 * «Курс сома» of the settings shows what is in force, when and where it came from, and what was
 * refused.
 */

/** Where a rate came from: Kompas (`SearchTour_CURRENCIES`), or the value set by hand before. */
export const KGS_RATE_SOURCES = ['kompas', 'manual'] as const;
export type KgsRateSource = (typeof KGS_RATE_SOURCES)[number];

/** Days without a rate of Kompas before the alert (`kgs_rate`, code `stale`). */
export const KGS_RATE_STALE_DAYS = 2;
/** The largest change of a rate in a day the worker takes; a larger one is refused. */
export const KGS_RATE_MAX_DAILY_CHANGE = 0.1;

/** One currency in the block «Курс сома». */
export const KgsRateStatusSchema = z.object({
  currency: z.enum(KGS_RATE_CURRENCIES),
  /** Som for one unit, in force (`business.kgsRates`); null — none: no som price in it. */
  rate: z.number().nullable(),
  /** The last rate recorded by the worker: where from and when; null — none yet. */
  source: z.enum(KGS_RATE_SOURCES).nullable(),
  fetchedAt: z.iso.datetime({ offset: true }).nullable(),
  /** Kompas has no rate of it to som: computed through another of its rates. */
  derived: z.boolean(),
  /** The last value refused after the last accepted one: the new value and the one kept. */
  refused: z
    .object({
      rate: z.number(),
      kept: z.number(),
      at: z.iso.datetime({ offset: true }),
    })
    .nullable(),
});
export type KgsRateStatus = z.infer<typeof KgsRateStatusSchema>;

/** `GET /api/kgs-rates`. */
export const KgsRatesResponseSchema = z.object({
  /** `business.kgsRatesFromKompas`: off — the rates are set by hand. */
  fromKompas: z.boolean(),
  /** No rate of Kompas for KGS_RATE_STALE_DAYS (only while `fromKompas`). */
  stale: z.boolean(),
  currencies: z.array(KgsRateStatusSchema),
});
export type KgsRatesResponse = z.infer<typeof KgsRatesResponseSchema>;

/**
 * What a reading of the rates of Kompas did: `updated` — a rate changed; `unchanged` — the same
 * ones; `refused` — a value was not taken (see `refused`); `failed` — Kompas did not answer or has
 * no rate to som; `manual` — the rates are set by hand, nothing was read; `no_supplier` — Kompas
 * is not connected.
 */
export const KGS_RATE_OUTCOMES = [
  'updated',
  'unchanged',
  'refused',
  'failed',
  'manual',
  'no_supplier',
] as const;
export type KgsRateOutcome = (typeof KGS_RATE_OUTCOMES)[number];

/** `POST /api/kgs-rates/refresh`: what the reading did, and the block as it is now. */
export const KgsRatesRefreshResponseSchema = z.object({
  outcome: z.enum(KGS_RATE_OUTCOMES),
  status: KgsRatesResponseSchema,
});
export type KgsRatesRefreshResponse = z.infer<typeof KgsRatesRefreshResponseSchema>;
