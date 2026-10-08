/*
 * Money of the offers: prices to the cent, som prices and conversions, exactly (pure functions).
 * The search, the recheck and the supplier adapters count with these, so the same price gives the
 * same cents everywhere.
 */

/*
 * Money is counted in whole cents (tyiyn) with integers, never with floating arithmetic: a number
 * is read from its shortest decimal form (`String`) as digits and a power of ten, products and
 * quotients are exact BigInt values, and the result is rounded to the cent half up — as Postgres
 * `round(numeric, 2)` does — so 1.15 USD at 87.5 is 100.63 som, not the 100.62 of a float.
 */

/** A finite number exactly as its shortest decimal form writes it: `units / 10^scale`. */
function decimalOf(value: number): { units: bigint; scale: number } {
  if (!Number.isFinite(value)) throw new RangeError(`not a finite number: ${value}`);
  const [mantissa = '0', exponent = '0'] = String(value).toLowerCase().split('e');
  const negative = mantissa.startsWith('-');
  const [whole = '0', fraction = ''] = mantissa.replace('-', '').split('.');
  let units = BigInt(whole + fraction);
  let scale = fraction.length - Number(exponent);
  if (scale < 0) {
    units *= 10n ** BigInt(-scale);
    scale = 0;
  }
  return { units: negative ? -units : units, scale };
}

/** `numerator / denominator` (denominator above zero) to a whole number, halves away from zero. */
function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  const magnitude = numerator < 0n ? -numerator : numerator;
  const quotient = (2n * magnitude + denominator) / (2n * denominator);
  return numerator < 0n ? -quotient : quotient;
}

/** A number in whole cents, rounded half up: exact, so two prices compare to the cent. */
export function centsOf(value: number): bigint {
  const { units, scale } = decimalOf(value);
  return divideHalfUp(units * 100n, 10n ** BigInt(scale));
}

/** Whole cents as a number of two decimals at most (parsing the decimal text rounds correctly). */
const fromCents = (cents: bigint): number => Number(`${cents}e-2`);

/** A price to the cent, the precision the offers table keeps; halves of a cent round up. */
export const toCents = (value: number): number => fromCents(centsOf(value));

/** `price × rate` to the cent, exactly, halves up. */
export function multiplyToCents(price: number, rate: number): number {
  const { units, scale } = decimalOf(rate);
  return fromCents(divideHalfUp(centsOf(price) * units, 10n ** BigInt(scale)));
}

/** `price × rate ÷ divisor` to the cent, exactly, halves up; `divisor` is above zero. */
export function convertToCents(price: number, rate: number, divisor: number): number {
  const by = decimalOf(rate);
  const over = decimalOf(divisor);
  return fromCents(
    divideHalfUp(
      centsOf(price) * by.units * 10n ** BigInt(over.scale),
      over.units * 10n ** BigInt(by.scale),
    ),
  );
}
