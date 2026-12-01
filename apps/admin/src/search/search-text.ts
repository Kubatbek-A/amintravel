import type { RecheckResponse, SearchUnknown } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { formatDecimal } from '../format.js';

/** Names of an unknown answer shown at most; the rest are counted. */
export const UNKNOWN_OPTIONS_SHOWN = 30;

/** `1234.5` and `USD` → `1 234,5 USD`. */
export function priceText(price: number, currency: string): string {
  return `${formatDecimal(price)} ${currency}`;
}

/** A name no supplier knows: what was not found, and the names that would work there. */
export function unknownText(unknown: SearchUnknown, t: TFunction): string[] {
  const lines: string[] = [
    t(`search.unknown.${unknown.field}`, { values: unknown.values.join(', ') }),
  ];
  if (unknown.options.length > 0) {
    const shown = unknown.options.slice(0, UNKNOWN_OPTIONS_SHOWN).join(', ');
    const rest = unknown.options.length - UNKNOWN_OPTIONS_SHOWN;
    lines.push(
      t('search.unknown.options', {
        options: rest > 0 ? t('search.unknown.more', { options: shown, count: rest }) : shown,
      }),
    );
  }
  return lines;
}

/** What a recheck found, in a sentence, and the colour to show it in. */
export function recheckText(
  result: RecheckResponse,
  t: TFunction,
): { text: string; color: string } {
  switch (result.status) {
    case 'same':
      return {
        text: t('search.recheck.same', { price: priceText(result.price, result.currency) }),
        color: 'green',
      };
    case 'changed': {
      const price = priceText(
        result.newPrice ?? result.price,
        result.newCurrency ?? result.currency,
      );
      const kgs =
        result.newPriceKgs === null
          ? ''
          : ` (${t('search.results.priceKgs', { value: formatDecimal(result.newPriceKgs, 0) })})`;
      return { text: t('search.recheck.changed', { price: price + kgs }), color: 'orange' };
    }
    case 'unavailable':
      return { text: t('search.recheck.unavailable'), color: 'red' };
    case 'unconfirmed':
      return {
        text:
          result.error === null
            ? t('search.recheck.unconfirmedOff')
            : t('search.recheck.unconfirmed', { reason: t(`search.errorKinds.${result.error}`) }),
        color: 'gray',
      };
  }
}
