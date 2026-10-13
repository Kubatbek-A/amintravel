import type { LeadStatus, LeadSummary } from '@amin/contracts';
import type { TFunction } from 'i18next';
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
