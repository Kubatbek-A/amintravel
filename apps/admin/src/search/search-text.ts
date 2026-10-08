import type { RecheckResponse, SearchSupplierStatus, SearchUnknown } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { formatDecimal } from '../format.js';

/** Names of an unknown answer shown at most; the rest are counted. */
export const UNKNOWN_OPTIONS_SHOWN = 30;

/** `1234.5` and `USD` → `1 234,5 USD`. */
export function priceText(price: number, currency: string): string {
  return `${formatDecimal(price)} ${currency}`;
}

/**
 * How a supplier took part in the search, in a sentence. A supplier whose every failure was our own
 * queue (`busy`: the requests waited for slots our other searches held) did not fail to answer:
 * that is said apart from «не ответил».
 */
export function supplierStatusText(status: SearchSupplierStatus, t: TFunction): string {
  const { name, offers } = status;
  if (status.busy && status.outcome === 'failed') return t('search.suppliers.busyFailed', { name });
  const reason = status.busy
    ? t('search.suppliers.busy')
    : status.narrowed
      ? t('search.suppliers.narrowed')
      : status.error === null
        ? ''
        : t(`search.errorKinds.${status.error}`);
  switch (status.outcome) {
    case 'ok':
      return t('search.suppliers.ok', { name, offers });
    case 'partial':
      return reason === ''
        ? t('search.suppliers.partialNoReason', { name, offers })
        : t('search.suppliers.partial', { name, offers, reason });
    case 'failed':
      return reason === ''
        ? t('search.suppliers.failedNoReason', { name })
        : t('search.suppliers.failed', { name, reason });
    case 'not_searched':
      return status.skipReason === null
        ? t('search.suppliers.notSearchedNoReason', { name })
        : t('search.suppliers.notSearched', {
            name,
            reason: t(`search.skipReasons.${status.skipReason}`),
          });
  }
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
