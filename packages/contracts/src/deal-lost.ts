/*
 * The reasons a deal is lost (the spec of the CRM, section 3). A file of their own: the leads need
 * them too — a cancelled lead may lose its deal — and `deals.ts` imports the statuses of the leads.
 */

/** The reasons a manager chooses from when a deal is lost; `other` needs a comment. */
export const DEAL_LOST_REASONS = [
  'expensive',
  'wrong_dates',
  'competitor',
  'silent',
  'other',
] as const;
/**
 * The reasons only the system writes: never offered to a manager. `not_customer` (stage 10, part
 * 106): the contact was marked «Не клиент» — the deal was no request, «Аналитика» counts it nowhere.
 */
export const DEAL_SERVICE_LOST_REASONS = ['customer_erased', 'merged', 'not_customer'] as const;
/** Every value of `deals.lost_reason`. */
export const DEAL_ALL_LOST_REASONS = [...DEAL_LOST_REASONS, ...DEAL_SERVICE_LOST_REASONS] as const;
export type DealLostReason = (typeof DEAL_ALL_LOST_REASONS)[number];

export const DEAL_COMMENT_MAX = 2_000;
