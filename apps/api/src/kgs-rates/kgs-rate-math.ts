import {
  KGS_RATE_CURRENCIES,
  KGS_RATE_FRACTION_DIGITS,
  KGS_RATE_MAX,
  KGS_RATE_MAX_DAILY_CHANGE,
  KGS_RATE_MIN,
  type KgsRateCurrency,
} from '@amin/contracts';
import type { SupplierCurrencyRate } from '../suppliers/travel-supplier.js';

/*
 * The som rates out of the rates of a supplier (stage 10, part 59), and whether a new one is taken.
 * Pure: the worker's job (KgsRateUpdater) reads and writes around them.
 */

/** A som rate of the supplier: som for one unit; `derived` — through another currency. */
export interface SupplierKgsRate {
  rate: number;
  derived: boolean;
}

/** To KGS_RATE_FRACTION_DIGITS decimals, as the setting keeps it. */
const rounded = (value: number): number => Number(value.toFixed(KGS_RATE_FRACTION_DIGITS));

/**
 * Som for one unit of `currency` by the supplier's rates: its own rate to som (`from` it to KGS),
 * else the reverse one (KGS to it), else through a third currency X — `currency → X` times
 * `X → KGS` (the owner, 2026-12-07: «если прямого курса евро к сому у Компаса нет — считать через
 * курсы самого Компаса»; Kompas has the direct rates of USD and EUR today, so this is a fallback).
 * Undefined when none of them is there.
 */
export function supplierKgsRate(
  rates: readonly SupplierCurrencyRate[],
  currency: string,
): SupplierKgsRate | undefined {
  const direct = rates.find((one) => one.from === currency && one.to === 'KGS');
  if (direct) return { rate: rounded(direct.rate), derived: false };
  const reverse = rates.find((one) => one.from === 'KGS' && one.to === currency);
  if (reverse && reverse.rate > 0) return { rate: rounded(1 / reverse.rate), derived: false };
  for (const toOther of rates.filter((one) => one.from === currency && one.to !== 'KGS')) {
    const otherToKgs = rates.find((one) => one.from === toOther.to && one.to === 'KGS');
    if (otherToKgs) return { rate: rounded(toOther.rate * otherToKgs.rate), derived: true };
  }
  return undefined;
}

/** The som rates of KGS_RATE_CURRENCIES the supplier has. */
export function supplierKgsRates(
  rates: readonly SupplierCurrencyRate[],
): Partial<Record<KgsRateCurrency, SupplierKgsRate>> {
  const result: Partial<Record<KgsRateCurrency, SupplierKgsRate>> = {};
  for (const currency of KGS_RATE_CURRENCIES) {
    const rate = supplierKgsRate(rates, currency);
    if (rate !== undefined) result[currency] = rate;
  }
  return result;
}

/**
 * Why a new rate is not taken: `invalid` — not a number within the range of the setting (more
 * than zero); `jump` — more than KGS_RATE_MAX_DAILY_CHANGE away from the rate in force. Undefined —
 * taken. A currency without a rate in force takes any valid one.
 */
export function rateRefusal(
  next: number,
  current: number | undefined,
): 'invalid' | 'jump' | undefined {
  if (!Number.isFinite(next) || next < KGS_RATE_MIN || next > KGS_RATE_MAX) return 'invalid';
  if (current === undefined || !(current > 0)) return undefined;
  return Math.abs(next - current) / current > KGS_RATE_MAX_DAILY_CHANGE ? 'jump' : undefined;
}

/** The change from `current` to `next`, in whole percent (for the alert). */
export function changePercent(next: number, current: number): number {
  return Math.round((Math.abs(next - current) / current) * 100);
}

/** Bishkek is UTC+6 all year. */
const BISHKEK_OFFSET_MS = 6 * 60 * 60 * 1000;

/** The date in Bishkek (`YYYY-MM-DD`) of a moment. */
export function bishkekDate(at: Date): string {
  return new Date(at.getTime() + BISHKEK_OFFSET_MS).toISOString().slice(0, 10);
}
