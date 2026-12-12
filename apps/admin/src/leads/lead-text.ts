import type { LeadStatus, LeadSummary } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { formatDay } from '../format.js';
import { priceText } from '../search/search-text.js';

/** The color of the badge of a status: what waits for a manager stands out. */
export const STATUS_COLOR: Record<LeadStatus, string> = {
  new: 'red',
  in_progress: 'blue',
  booked: 'violet',
  paid: 'green',
  cancelled: 'gray',
};

/**
 * The prices of a lead in a line: as found, and what the recheck said — the same, a new price, gone,
 * or not confirmed (the supplier did not answer).
 */
export function priceLine(lead: LeadSummary, t: TFunction): string {
  // The sum a manager wrote stands first; a lead by hand has nothing else (stage 10, part 46).
  if (lead.amount !== null) return priceText(lead.amount, lead.currency);
  // An excursion tour (stage 10, part 97): the price from a person, as the AI named it.
  if (lead.source === 'excursion') {
    return t('leads.prices.excursion', { price: priceText(lead.priceAtSearch, lead.currency) });
  }
  if (lead.offerId === null) return t('leads.prices.none');
  const found = priceText(lead.priceAtSearch, lead.currency);
  switch (lead.recheckStatus) {
    case 'same':
      return t('leads.prices.same', { price: found });
    case 'changed':
      return t('leads.prices.changed', {
        found,
        price: lead.priceAtRecheck === null ? '—' : priceText(lead.priceAtRecheck, lead.currency),
      });
    case 'unavailable':
      return t('leads.prices.unavailable', { found });
    case 'unconfirmed':
      return t('leads.prices.unconfirmed', { found });
  }
}

/**
 * Where and when, in a line (stage 10, part 46: a lead by hand may lack any of them): `Анталья,
 * 01.06.2027, ночей: 7`; an empty string when nothing is known.
 */
export function tripLine(
  lead: { resort: string; checkIn: string | null; nights: number | null },
  t: TFunction,
): string {
  return [
    lead.resort === '' ? null : lead.resort,
    lead.checkIn === null ? null : formatDay(lead.checkIn),
    lead.nights === null ? null : t('leads.nights', { count: lead.nights }),
  ]
    .filter((part) => part !== null)
    .join(', ');
}
