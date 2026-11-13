import * as z from 'zod';
import { DEAL_COMMENT_MAX, DEAL_LOST_REASONS } from './deal-lost.js';
import { ErrorLogCursorSchema } from './error-log.js';
import { OfferSummarySchema, RECHECK_STATUSES } from './search.js';

/*
 * Leads (spec, sections 4 «Продажа», 7 «Заявка» and 9; stage 4, part 3): a customer chose an offer
 * the AI showed, and a manager takes it from there. Every signed-in manager, of either role, sees
 * and changes every lead (the owner's answer 4). The lists of values are the API's tables' own (a
 * test checks that the two agree).
 */

/** The way of a lead: new → in progress → booked → paid, or cancelled. */
export const LEAD_STATUSES = ['new', 'in_progress', 'booked', 'paid', 'cancelled'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
/** Who made the lead: the AI (`create_lead`), or a manager by hand. */
export const LEAD_SOURCES = ['ai', 'manager'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

/**
 * Why the AI handed a conversation to a manager (spec, section 7 «Передача менеджеру»): `lead` — a
 * lead was made; `asked` — the AI called `handoff_to_human` (the customer asked for a person, or
 * the AI cannot help); `ai_failed` — the AI's turn failed twice in a row (part 4).
 */
export const HANDOFF_REASONS = ['lead', 'asked', 'ai_failed'] as const;
export type HandoffReason = (typeof HANDOFF_REASONS)[number];

/** Leads on a page of the list. */
export const LEADS_PAGE_SIZE = 50;
/** The latest events of a lead's history its card shows. */
export const LEAD_EVENTS_MAX = 100;
/** The longest comment, booking number and note a manager writes. */
export const LEAD_COMMENT_MAX = 2_000;
export const LEAD_BOOKING_REF_MAX = 100;
export const LEAD_NOTE_MAX = 2_000;
/** The largest commission `leads.commission_amount` (numeric 12, 2) takes, rounded down. */
export const LEAD_COMMISSION_MAX = 9_999_999_999;

const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });

/** Query of `GET /api/leads`: newest first, all or of one status, page by page. */
/** The longest text of the search of the leads (stage 9, part 2). */
export const LEADS_SEARCH_MAX = 100;

/**
 * Query of `GET /api/leads`; `q` — a part of the customer's name on the lead or of the hotel
 * (stage 9, part 2).
 */
export const LeadsQuerySchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  before: ErrorLogCursorSchema.optional(),
  q: z
    .string()
    .trim()
    .min(1)
    .max(LEADS_SEARCH_MAX)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' })
    .optional(),
});
export type LeadsQuery = z.infer<typeof LeadsQuerySchema>;

/** A lead as the queue of the «Заявки» section shows it. */
export const LeadSummarySchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  customerId: z.uuid(),
  source: z.enum(LEAD_SOURCES),
  status: z.enum(LEAD_STATUSES),
  /** As the customer gave it. */
  customerName: z.string(),
  /** Digits of the international number, from the channel; null when it has none. */
  phone: z.string().nullable(),
  hotel: z.string(),
  resort: z.string(),
  checkIn: z.iso.date(),
  nights: z.int(),
  /** The price when the offer was found, and the one the recheck found (null when none). */
  priceAtSearch: z.number(),
  priceAtRecheck: z.number().nullable(),
  recheckStatus: z.enum(RECHECK_STATUSES),
  currency: z.string(),
  /** The manager who holds it; null until a manager takes the conversation or changes the lead. */
  assignedManager: ManagerRefSchema.nullable(),
  createdAt: Iso,
  updatedAt: Iso,
});
export type LeadSummary = z.infer<typeof LeadSummarySchema>;

/** Response of `GET /api/leads`. */
export const LeadsResponseSchema = z.object({
  leads: z.array(LeadSummarySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type LeadsResponse = z.infer<typeof LeadsResponseSchema>;

/** One entry of a lead's history: its creation, a change of status, a comment. */
export const LeadEventViewSchema = z.object({
  id: z.uuid(),
  /** Who: null for the AI and the system. */
  manager: ManagerRefSchema.nullable(),
  /** Null for the creation. */
  fromStatus: z.enum(LEAD_STATUSES).nullable(),
  toStatus: z.enum(LEAD_STATUSES),
  comment: z.string().nullable(),
  createdAt: Iso,
});
export type LeadEventView = z.infer<typeof LeadEventViewSchema>;

/** Response of `GET /api/leads/:id` and `PATCH /api/leads/:id`: the card of a lead. */
export const LeadDetailsSchema = LeadSummarySchema.extend({
  /** The offer as it was found (the snapshot the AI showed). */
  offer: OfferSummarySchema,
  supplierBookingRef: z.string().nullable(),
  commissionAmount: z.number().nullable(),
  note: z.string().nullable(),
  /** The latest LEAD_EVENTS_MAX entries, oldest first. */
  events: z.array(LeadEventViewSchema),
});
export type LeadDetails = z.infer<typeof LeadDetailsSchema>;

/**
 * Body of `PATCH /api/leads/:id`: what a manager changes — the status (written in the history,
 * with the comment if one is given), a comment alone, the supplier's booking number, the
 * commission, the note (null clears the last three). At least one. With `status: 'cancelled'`, the
 * reason the deal closes for when this was its last lead (the spec of the CRM, section 5.6);
 * `other` needs `lostComment`. There is no `confirmPaid` here: a paid lead keeps its deal open.
 */
export const LeadUpdateSchema = z
  .strictObject({
    status: z.enum(LEAD_STATUSES).optional(),
    comment: z.string().trim().min(1).max(LEAD_COMMENT_MAX).optional(),
    supplierBookingRef: z.string().trim().min(1).max(LEAD_BOOKING_REF_MAX).nullable().optional(),
    commissionAmount: z
      .number()
      .min(0)
      .max(LEAD_COMMISSION_MAX)
      .multipleOf(0.01)
      .nullable()
      .optional(),
    note: z.string().trim().min(1).max(LEAD_NOTE_MAX).nullable().optional(),
    lostReason: z.enum(DEAL_LOST_REASONS).optional(),
    lostComment: z
      .string()
      .trim()
      .min(1)
      .max(DEAL_COMMENT_MAX)
      .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' })
      .optional(),
  })
  .refine((update) => Object.values(update).some((value) => value !== undefined), {
    message: 'Nothing to change',
  })
  .refine(({ status, lostReason }) => lostReason === undefined || status === 'cancelled', {
    path: ['lostReason'],
    message: 'A reason goes with the cancelling of the lead',
  })
  .refine(({ lostReason, lostComment }) => lostComment === undefined || lostReason !== undefined, {
    path: ['lostComment'],
    message: 'A comment goes with a reason',
  })
  .refine(({ lostReason, lostComment }) => lostReason !== 'other' || lostComment !== undefined, {
    path: ['lostComment'],
    message: 'The reason `other` needs a comment',
  });
export type LeadUpdate = z.infer<typeof LeadUpdateSchema>;
