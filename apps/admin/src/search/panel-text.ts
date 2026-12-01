import type { PanelCharge, PanelOffer, SearchSupplierStatus } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { formatDecimal } from '../format.js';
import type { PanelCurrency, ShownPrice } from './panel-model.js';
import { priceText } from './search-text.js';

/*
 * The words of the «Поиск туров» page (stage 10, part 45): a price in the currency chosen, what is
 * in it, why a supplier has no tours or did not answer, the colour of a supplier's label.
 */

/** The main line of a price and the line under it: the other currency, when there is one. */
export function priceLines(
  price: ShownPrice,
  currency: PanelCurrency,
  t: TFunction,
): { main: string; sub: string | null } {
  const own = priceText(price.amount, price.currency);
  if (price.kgs === null) return { main: own, sub: null };
  const kgs = formatDecimal(price.kgs, 0);
  return currency === 'KGS'
    ? { main: t('search.panel.inKgs', { value: kgs }), sub: own }
    : { main: own, sub: t('search.panel.kgs', { value: kgs }) };
}

const chargesText = (charges: readonly PanelCharge[]): string =>
  charges.map((one) => `${one.name} — ${priceText(one.amount, one.currency)}`).join('; ');

/**
 * What the price holds of the required extras (stage 10, part 41): «в т.ч. доплата 200 USD»; none
 * required; not known (a room did not answer); not asked yet — null, and `pending` while asked.
 */
export function extrasLine(price: ShownPrice, pending: boolean, t: TFunction): string | null {
  const other =
    price.otherCurrency.length === 0
      ? ''
      : `; ${t('search.panel.extraOther', { price: chargesText(price.otherCurrency) })}`;
  if (price.extra !== null) {
    return `${t('search.panel.withExtra', { price: priceText(price.extra, price.currency) })}${other}`;
  }
  if (price.status === 'none') return t('search.panel.extrasNone');
  if (price.status === 'found') return other.slice(2) || t('search.panel.extrasNone');
  if (price.status === 'unknown') return t('search.panel.extrasUnknown');
  return pending ? t('search.panel.extrasPending') : null;
}

/** The required extras of a price in one line: «NEW YEAR GALA DINNER — 200 USD». */
export const requiredText = (price: ShownPrice): string => chargesText(price.required);

/** Why a supplier is «туров нет»: its reason of not being asked, else that it found nothing. */
export function noneReason(status: SearchSupplierStatus, t: TFunction): string {
  // It found tours, and the filters of the list hide them all.
  if (status.offers > 0) return t('search.panel.noneFiltered');
  return status.outcome === 'not_searched' && status.skipReason !== null
    ? t(`search.skipReasons.${status.skipReason}`)
    : t('search.panel.noneAnswered');
}

/** Why a supplier «не ответил»: our own queue, else the kind of its failure. */
export function failedReason(status: SearchSupplierStatus, t: TFunction): string | null {
  if (status.busy) return t('search.suppliers.busy');
  if (status.error !== null) return t(`search.errorKinds.${status.error}`);
  if (status.skipReason === 'request_cap') return t('search.skipReasons.request_cap');
  return status.narrowed ? t('search.suppliers.narrowed') : null;
}

/** Why a supplier answered not in full. */
export function partialReason(status: SearchSupplierStatus, t: TFunction): string | null {
  if (status.busy) return t('search.suppliers.busy');
  if (status.narrowed) return t('search.suppliers.narrowed');
  return status.error === null ? null : t(`search.errorKinds.${status.error}`);
}

/** The colours of the suppliers' labels, of the theme of the panel, in the order of the summary. */
const SUPPLIER_COLORS = ['blue', 'teal', 'grape', 'orange', 'cyan', 'pink', 'lime', 'indigo'];

/** The colour of a supplier's label: by its place among the suppliers of the search. */
export function supplierColor(code: string, order: readonly string[]): string {
  const at = order.indexOf(code);
  return SUPPLIER_COLORS[(at < 0 ? order.length : at) % SUPPLIER_COLORS.length]!;
}

/** The party of a variant: «2 взр», «2 взр + 1 реб». */
export function partyText(
  offer: Pick<PanelOffer, 'adults' | 'childrenAges'>,
  t: TFunction,
): string {
  return offer.childrenAges.length === 0
    ? t('search.panel.party', { adults: offer.adults })
    : t('search.panel.partyChildren', {
        adults: offer.adults,
        children: offer.childrenAges.length,
      });
}

/** The colour of a rating of the guests out of 10: green from 8, yellow from 7, else grey. */
export const ratingColor = (score: number): string =>
  score >= 8 ? 'green' : score >= 7 ? 'yellow' : 'gray';
