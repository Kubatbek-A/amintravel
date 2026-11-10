import type { DealStage, DealSummary } from '@amin/contracts';
import { formatDay } from '../format.js';
import { priceText } from '../search/search-text.js';

/** An empty cell of the table. */
export const NOTHING = '—';

/** The color of a stage: what is new stands out, what is closed does not. */
export const STAGE_COLOR: Record<DealStage, string> = {
  new_contact: 'red',
  discovery: 'orange',
  offers_shown: 'yellow',
  tour_chosen: 'lime',
  lead: 'blue',
  booked: 'violet',
  paid: 'green',
  in_trip: 'teal',
  returned: 'gray',
  lost: 'dark',
};

/** The dates of a trip: a window, one day (only one is known, or they are equal), or nothing. */
export function tripDates({ tripFrom, tripTo }: Pick<DealSummary, 'tripFrom' | 'tripTo'>): string {
  const day = tripFrom ?? tripTo;
  if (day === null) return NOTHING;
  if (tripFrom === null || tripTo === null || tripFrom === tripTo) return formatDay(day);
  return `${formatDay(tripFrom)} – ${formatDay(tripTo)}`;
}

/** The sum of a deal in its own currency. */
export function amountText({ amount, currency }: Pick<DealSummary, 'amount' | 'currency'>): string {
  return amount === null || currency === null ? NOTHING : priceText(amount, currency);
}

const DAY_MS = 86_400_000;

/** Whole days since the last move of a deal. */
export function idleDays(movedAt: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(movedAt)) / DAY_MS));
}
