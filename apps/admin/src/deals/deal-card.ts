import {
  DEAL_OPEN_STAGES,
  type DealCard,
  type DealLeadView,
  type DealReopen,
  type DealStage,
  type LeadStatus,
} from '@amin/contracts';
import { parseDecimal } from '../format.js';

/** A stage a manager sets; `lost` goes through closing with a reason. */
export type SettableStage = Exclude<DealStage, 'lost'>;

const mainLeadOf = (card: DealCard): DealLeadView | undefined =>
  card.leads.find((lead) => lead.id === card.mainLeadId);

/**
 * The status the main lead gets if a manager sets this stage, when that puts the payment on or
 * takes it off (the first table of 5.6, the same as `mainLeadStatusFor` in the API); undefined when
 * the stage leaves the payment as it is.
 */
export function paidLeadBecomes(card: DealCard, stage: SettableStage): LeadStatus | undefined {
  const main = mainLeadOf(card);
  if (main === undefined) return undefined;
  if (main.status === 'paid') {
    if (stage === 'lead') return 'in_progress';
    if (stage === 'booked') return 'booked';
    return undefined;
  }
  return stage === 'paid' || stage === 'in_trip' || stage === 'returned' ? 'paid' : undefined;
}

/** Closing this deal as lost needs `confirmPaid` (section 5.7). */
export const hasMoney = (card: DealCard): boolean =>
  card.stage === 'paid' ||
  card.stage === 'in_trip' ||
  card.leads.some((lead) => lead.status === 'paid');

/**
 * The deal stays at «Бронь» with no lead in it booked: the second of two bookings went while it was
 * not the main one, and the rule does not take the stage off by itself (the carry-over of part 4).
 */
export const bookedWithoutBooking = (card: DealCard): boolean =>
  card.stage === 'booked' &&
  card.leads.length > 0 &&
  !card.leads.some((lead) => lead.status === 'booked' || lead.status === 'paid');

/** Where a closed deal goes back to by default: the stage it was lost from, or the trip. */
export function reopenStageOf(card: DealCard): DealReopen['stage'] {
  const left = DEAL_OPEN_STAGES.find((stage) => stage === card.lostFromStage);
  if (left !== undefined) return left;
  return card.stage === 'returned' ? 'in_trip' : 'lead';
}

/** The fields of the form of a trip, as typed. */
/**
 * A sum as a manager types it in place (stage 10, part 46): `1 500`, `1500,50 USD`, `2400 eur`; the
 * currency, when not typed, is the deal's own, else USD. Empty — no sum (null); anything else —
 * undefined, refused under the field.
 */
export function sumOf(
  text: string,
  currency: string | null,
): { amount: number; currency: string } | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const match = /^([\d\s\u00a0]+(?:[.,]\d{1,2})?)\s*([a-zA-Z]{3})?$/.exec(trimmed);
  if (match === null) return undefined;
  const amount = parseDecimal(match[1]!.replace(/[\s\u00a0]/g, ''));
  if (amount === undefined || Number.isNaN(amount)) return undefined;
  return { amount, currency: match[2]?.toUpperCase() ?? currency ?? 'USD' };
}

/**
 * The ages of the children as typed: `5, 9` or `5 9`; empty — none (an empty list). Undefined for
 * anything else: not a number, not a whole one, past 17.
 */
export function agesOf(text: string): number[] | undefined {
  const parts = text.split(/[\s,;]+/).filter((part) => part !== '');
  const ages = parts.map(Number);
  return ages.every((age) => Number.isInteger(age) && age >= 0 && age <= 17) && ages.length <= 10
    ? ages
    : undefined;
}
