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
export interface DealDetailsDraft {
  destination: string;
  tripFrom: string;
  tripTo: string;
  amount: string;
  currency: string;
  paymentDueOn: string;
}

export const draftOf = (card: DealCard): DealDetailsDraft => ({
  destination: card.destination ?? '',
  tripFrom: card.tripFrom ?? '',
  tripTo: card.tripTo ?? '',
  amount: card.amount === null ? '' : String(card.amount).replace('.', ','),
  currency: card.currency ?? '',
  paymentDueOn: card.paymentDueOn ?? '',
});

export const sameDraft = (a: DealDetailsDraft, b: DealDetailsDraft): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * The form after the deal changed under it: what the manager typed stays, every field they did not
 * touch takes the new value; otherwise a save would send the old values back.
 */
export function rebaseDraft(
  draft: DealDetailsDraft,
  base: DealDetailsDraft,
  fresh: DealDetailsDraft,
): DealDetailsDraft {
  const next = { ...fresh };
  for (const field of Object.keys(fresh) as (keyof DealDetailsDraft)[]) {
    if (draft[field] !== base[field]) next[field] = draft[field];
  }
  // A sum is one value with its currency: touching either keeps both as the manager has them.
  if (draft.amount !== base.amount || draft.currency !== base.currency) {
    next.amount = draft.amount;
    next.currency = draft.currency;
  }
  return next;
}

const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim());

/**
 * What the form changes, for `DealUpdateSchema` to check: only what differs from `base`, a sum
 * always with its currency. A sum that is no number stays NaN, so the schema refuses it.
 */
export function detailsChange(
  base: DealDetailsDraft,
  draft: DealDetailsDraft,
): Record<string, unknown> {
  const change: Record<string, unknown> = {};
  for (const field of ['destination', 'tripFrom', 'tripTo', 'paymentDueOn'] as const) {
    if (orNull(draft[field]) !== orNull(base[field])) change[field] = orNull(draft[field]);
  }
  if (
    orNull(draft.amount) !== orNull(base.amount) ||
    orNull(draft.currency) !== orNull(base.currency)
  ) {
    change.amount = parseDecimal(draft.amount) ?? null;
    change.currency = orNull(draft.currency)?.toUpperCase() ?? null;
  }
  return change;
}
