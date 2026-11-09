/*
 * The deals of the CRM (stage 8; the spec of the CRM, sections 3 and 4): one way of a customer from
 * the first message to the trip. The lists of values are the API's tables' own (a test checks that
 * the two agree).
 */

/** The way of a deal, in order. `lost` stands outside it. */
export const DEAL_STAGES = [
  'new_contact',
  'discovery',
  'offers_shown',
  'tour_chosen',
  'lead',
  'booked',
  'paid',
  'in_trip',
  'returned',
] as const;
/** Every value of `deals.stage`. */
export const DEAL_ALL_STAGES = [...DEAL_STAGES, 'lost'] as const;
export type DealStage = (typeof DEAL_ALL_STAGES)[number];
/** The stages of a closed deal; every other is open. */
export const DEAL_CLOSED_STAGES = ['returned', 'lost'] as const;

/** Who set the current stage: the job `deal.sweep`, or a manager. */
export const DEAL_STAGE_SOURCES = ['auto', 'manager'] as const;
export type DealStageSource = (typeof DEAL_STAGE_SOURCES)[number];

/** The reasons a manager chooses from when a deal is lost; `other` needs a comment. */
export const DEAL_LOST_REASONS = [
  'expensive',
  'wrong_dates',
  'competitor',
  'silent',
  'other',
] as const;
/** The reasons only the system writes: never offered to a manager. */
export const DEAL_SERVICE_LOST_REASONS = ['customer_erased', 'merged'] as const;
/** Every value of `deals.lost_reason`. */
export const DEAL_ALL_LOST_REASONS = [...DEAL_LOST_REASONS, ...DEAL_SERVICE_LOST_REASONS] as const;
export type DealLostReason = (typeof DEAL_ALL_LOST_REASONS)[number];

export const DEAL_EVENT_KINDS = [
  'created',
  'stage',
  'assigned',
  'details',
  'lost',
  'reopened',
  'comment',
] as const;
export type DealEventKind = (typeof DEAL_EVENT_KINDS)[number];
export const DEAL_EVENT_ACTORS = ['auto', 'manager'] as const;
export type DealEventActor = (typeof DEAL_EVENT_ACTORS)[number];
/** Why a stage moved: a code, never a text of the customer. */
export const DEAL_EVENT_FACTS = [
  'customer_message',
  'ai_or_manager_reply',
  'offers_shown',
  'offer_chosen',
  'lead_created',
  'lead_status',
  'migration',
] as const;
export type DealEventFact = (typeof DEAL_EVENT_FACTS)[number];

/** Where a customer came from; empty — not known. */
export const CUSTOMER_SOURCES = [
  'ad',
  'referral',
  'instagram',
  'whatsapp',
  'repeat',
  'other',
] as const;
export type CustomerSource = (typeof CUSTOMER_SOURCES)[number];

export const DEAL_DESTINATION_MAX = 100;
export const DEAL_COMMENT_MAX = 2_000;
export const CUSTOMER_NOTE_MAX = 2_000;
export const CUSTOMER_SOURCE_NOTE_MAX = 200;
export const CUSTOMER_TAG_MAX = 40;
/** Tags of one customer: checked by the API. */
export const CUSTOMER_TAGS_MAX = 20;
export const DEAL_FILTER_NAME_MAX = 60;
/** Saved filters of one manager: checked by the API. */
export const DEAL_FILTERS_MAX = 20;
