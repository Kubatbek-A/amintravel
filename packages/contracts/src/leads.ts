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
/**
 * Who made the lead: the AI (`create_lead`), a manager by hand, or the AI of an excursion tour of
 * the agency (stage 10, part 97: `create_excursion_lead` — no offer, its tour and date in the
 * fields of the lead).
 */
export const LEAD_SOURCES = ['ai', 'manager', 'excursion'] as const;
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
/** The filters of the queue by the holder of the customer (stage 10, part 57). */
export const LEAD_HOLDER_FILTERS = ['none', 'mine'] as const;
export type LeadHolderFilter = (typeof LEAD_HOLDER_FILTERS)[number];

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
  /**
   * Whose (stage 10, part 57): `none` — the leads of the customers nobody holds; `mine` — of the
   * customers the manager asking holds; not given — all.
   */
  holder: z.enum(LEAD_HOLDER_FILTERS).optional(),
});
export type LeadsQuery = z.infer<typeof LeadsQuerySchema>;

/** A lead as the queue of the «Заявки» section shows it. */
export const LeadSummarySchema = z.object({
  id: z.uuid(),
  /** The conversation; null for a lead a manager wrote by hand (stage 10, part 46). */
  conversationId: z.uuid().nullable(),
  /** The offer the customer chose; null for a lead by hand. */
  offerId: z.uuid().nullable(),
  customerId: z.uuid(),
  source: z.enum(LEAD_SOURCES),
  status: z.enum(LEAD_STATUSES),
  /** As the customer gave it. */
  customerName: z.string(),
  /** Digits of the international number, from the channel; null when it has none. */
  phone: z.string().nullable(),
  /**
   * What the manager wrote, else what the offer says (stage 10, part 46): the hotel and the place
   * (empty when neither is known), the date and the nights (null when not known).
   */
  hotel: z.string(),
  resort: z.string(),
  checkIn: z.iso.date().nullable(),
  nights: z.int().nullable(),
  /** Who travels as the manager wrote it; null — as the offer has it, or not known. */
  adults: z.int().nullable(),
  childrenAges: z.array(z.int()).nullable(),
  /** The sum a manager wrote, in `currency`; null — the price of the offer. */
  amount: z.number().nullable(),
  paymentDueOn: z.iso.date().nullable(),
  /** The tour in a manager's words: the room, the meal, the operator. */
  tour: z.string().nullable(),
  /** The price when the offer was found, and the one the recheck found (null when none). */
  priceAtSearch: z.number(),
  priceAtRecheck: z.number().nullable(),
  recheckStatus: z.enum(RECHECK_STATUSES),
  currency: z.string(),
  /** The holder of the customer (stage 10, part 57); null — nobody holds the customer. */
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
  /** The offer as it was found (the snapshot the AI showed); null for a lead by hand. */
  offer: OfferSummarySchema.nullable(),
  supplierBookingRef: z.string().nullable(),
  commissionAmount: z.number().nullable(),
  note: z.string().nullable(),
  /** The latest LEAD_EVENTS_MAX entries, oldest first. */
  events: z.array(LeadEventViewSchema),
});
export type LeadDetails = z.infer<typeof LeadDetailsSchema>;

/** The longest hotel, place and tour a manager writes in a lead (stage 10, part 46). */
export const LEAD_HOTEL_MAX = 200;
export const LEAD_RESORT_MAX = 100;
export const LEAD_TOUR_MAX = 500;
export const LEAD_NIGHTS_MAX = 60;
/** The largest sum `leads.amount` (numeric 12, 2) takes, rounded down. */
export const LEAD_AMOUNT_MAX = 9_999_999_999;

/** One line a manager typed: trimmed, never NUL. */
const leadLine = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' });

/** A date of a lead: a day of the years 2000 to 2100. */
const LeadDateSchema = z.iso
  .date()
  .refine((date) => Number(date.slice(0, 4)) >= 2000 && Number(date.slice(0, 4)) <= 2100, {
    message: 'The year is out of range',
  });

/**
 * What a manager writes in a lead over its offer (stage 10, part 46; task 3, item 6), each null to
 * take it away: the hotel, the place, the date and the nights, who travels, the sum (with its
 * currency; the lead's own when not given), the date payment is due, the tour, the manager.
 */
const LEAD_FIELDS = {
  hotel: leadLine(LEAD_HOTEL_MAX).nullable().optional(),
  resort: leadLine(LEAD_RESORT_MAX).nullable().optional(),
  checkIn: LeadDateSchema.nullable().optional(),
  nights: z.int().min(1).max(LEAD_NIGHTS_MAX).nullable().optional(),
  adults: z.int().min(1).max(20).nullable().optional(),
  childrenAges: z.array(z.int().min(0).max(17)).max(10).nullable().optional(),
  amount: z.number().min(0).max(LEAD_AMOUNT_MAX).multipleOf(0.01).nullable().optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  paymentDueOn: LeadDateSchema.nullable().optional(),
  tour: leadLine(LEAD_TOUR_MAX).nullable().optional(),
  assignedManagerId: z
    .uuid()
    .transform((id) => id.toLowerCase())
    .nullable()
    .optional(),
};

/**
 * Body of `POST /api/leads`: a lead by hand (stage 10, part 46), of a deal (`dealId`, an open one)
 * or of a customer (`customerId`: their open deal, or a new one at «Заявка»), with what is known.
 * Its status is `new`; the manager asking holds it unless another is named.
 */
export const LeadCreateSchema = z
  .strictObject({
    dealId: z
      .uuid()
      .transform((id) => id.toLowerCase())
      .optional(),
    customerId: z
      .uuid()
      .transform((id) => id.toLowerCase())
      .optional(),
    ...LEAD_FIELDS,
    note: z.string().trim().min(1).max(LEAD_NOTE_MAX).optional(),
  })
  .refine(({ dealId, customerId }) => (dealId === undefined) !== (customerId === undefined), {
    message: 'A deal or a customer, one of the two',
  })
  .refine(
    ({ amount, currency }) => currency === undefined || (amount !== undefined && amount !== null),
    { path: ['currency'], message: 'A currency goes with a sum' },
  );
export type LeadCreate = z.infer<typeof LeadCreateSchema>;
export type LeadCreateInput = z.input<typeof LeadCreateSchema>;

/** Response of `POST /api/leads`: the new lead's id (its card is `GET /leads/:id`). */
export const LeadCreatedSchema = z.object({ id: z.uuid(), dealId: z.uuid() });
export type LeadCreated = z.infer<typeof LeadCreatedSchema>;

export const LeadErrorCode = {
  /** 404: `POST /leads` names a deal or a customer that is not there. */
  ownerNotFound: 'LEAD_OWNER_NOT_FOUND',
  /** 400: the manager to hold the lead does not exist or is not active. */
  managerUnknown: 'LEAD_MANAGER_UNKNOWN',
  /** 400: a lead with an offer keeps the currency of its prices (stage 10, part 46). */
  currencyFixed: 'LEAD_CURRENCY_FIXED',
} as const;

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
    ...LEAD_FIELDS,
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
  .refine(
    ({ amount, currency }) => currency === undefined || (amount !== undefined && amount !== null),
    { path: ['currency'], message: 'A currency goes with a sum' },
  )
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
export type LeadUpdateInput = z.input<typeof LeadUpdateSchema>;
