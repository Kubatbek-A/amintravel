import * as z from 'zod';
import { CONVERSATION_CHANNELS, MESSAGE_AUTHORS, MESSAGE_TYPES } from './conversations.js';
import {
  CUSTOMER_SOURCES,
  DEAL_ALL_STAGES,
  DEAL_SORTS,
  DealCustomerSchema,
  DealsCursorSchema,
  DealsFilterSchema,
  DealSummarySchema,
} from './deals.js';
import { LEAD_STATUSES } from './leads.js';
import {
  TODAY_ATTENTIONS,
  TODAY_CAUSES,
  TODAY_ITEMS_MAX,
  TODAY_KINDS,
  TODAY_SCOPES,
  TodayReminderSchema,
} from './today.js';
import { UNHELD_REASONS } from './customers-crm.js';

/*
 * The CRM on one page (stage 10, part 62; task 11): one row is one customer with their current
 * affair — the open deal, else the latest one. The rules are those of «Сегодня», «Сделки» and
 * «Без ответственного»; only the showing is new.
 */

const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });

/**
 * The tabs of the list: `action` — the queue «Сегодня»; `unheld` — the customers nobody holds who
 * wait for a manager; `mine` — the customers in work the manager holds; `open` — every customer in
 * work (an open deal, or none yet); `closed` — returned, lost, or in the archive.
 */
export const CRM_TABS = ['action', 'unheld', 'mine', 'open', 'closed'] as const;
export type CrmTab = (typeof CRM_TABS)[number];

/** The filters of the list, as those of «Сделки» without the view (the tabs are it), with the leads. */
export const CrmFilterSchema = DealsFilterSchema.omit({ view: true }).extend({
  /** Customers with a lead of this status. */
  leadStatus: z.enum(LEAD_STATUSES).optional(),
});
export type CrmFilter = z.infer<typeof CrmFilterSchema>;

/** Query of `GET /api/crm/counts`: the filters and the scope of the queue. */
export const CrmCountsQuerySchema = CrmFilterSchema.extend({
  /** The tab whose stages are counted. */
  tab: z.enum(CRM_TABS).default('action'),
  scope: z.enum(TODAY_SCOPES).default('mine_or_none'),
});
export type CrmCountsQuery = z.infer<typeof CrmCountsQuerySchema>;

/** Query of `GET /api/crm/rows`: a tab, its filters, the order and the page. */
export const CrmRowsQuerySchema = CrmCountsQuerySchema.extend({
  sort: z.enum(DEAL_SORTS).default('moved'),
  /** The page after this row (not for `action`: the queue is read whole, up to `limit`). */
  before: DealsCursorSchema.optional(),
  /** `action`: the cases of one kind. */
  kind: z.enum(TODAY_KINDS).optional(),
  /** `action`: how many of the first cases, as «Сегодня» gives them. */
  limit: z.coerce.number().int().min(1).max(TODAY_ITEMS_MAX).default(50),
}).refine((query) => query.before === undefined || query.before.startsWith(`${query.sort}_`), {
  path: ['before'],
  message: 'The cursor is of another order',
});
export type CrmRowsQuery = z.infer<typeof CrmRowsQuerySchema>;

/** Rows on a page of the tabs but `action`. */
export const CRM_PAGE_SIZE = 50;

/** What a customer waits for now: the case of the queue «Сегодня». */
export const CrmActionSchema = z.object({
  kind: z.enum(TODAY_KINDS),
  since: Iso,
  attention: z.enum(TODAY_ATTENTIONS).nullable(),
  /** Where the case comes from (stage 10, part 103); absent from an API before the part. */
  cause: z.enum(TODAY_CAUSES).nullable().optional(),
  /** `ai_question`: the words of the AI's note; null — none. */
  question: z.string().nullable().optional(),
  /**
   * The conversation of the case — where the customer waits; null for a deal without one (stage 10,
   * part 103: the card opens its chat).
   */
  conversationId: z.uuid().nullable().optional(),
  /**
   * The junior cases of the customer the row shows under this one, counted and found by their
   * filter too: a reminder, a payment (stage 10, part 103).
   */
  also: z.array(z.enum(TODAY_KINDS)).optional(),
  paymentDueOn: z.iso.date().nullable(),
  /** The follow-up that is due (stage 10, part 107). */
  reminder: TodayReminderSchema.nullable(),
});
export type CrmAction = z.infer<typeof CrmActionSchema>;

/** One customer of the list with the current affair. */
export const CrmRowSchema = z.object({
  customer: DealCustomerSchema,
  instagram: z.string().nullable(),
  source: z.enum(CUSTOMER_SOURCES).nullable(),
  tags: z.array(z.string()),
  /** «Ответственный» (task 10). */
  holder: ManagerRefSchema.nullable(),
  archivedAt: Iso.nullable(),
  /** The conversation of the deal, else the one the customer wrote to last. */
  conversationId: z.uuid().nullable(),
  channel: z.enum(CONVERSATION_CHANNELS).nullable(),
  /** The open deal, else the latest; null — the customer has none. */
  deal: DealSummarySchema.nullable(),
  /** The latest message of that conversation, cut short. */
  lastMessage: z
    .object({
      author: z.enum(MESSAGE_AUTHORS),
      type: z.enum(MESSAGE_TYPES),
      text: z.string().nullable(),
      at: Iso,
    })
    .nullable(),
  /** The newest lead of the customer and how many there are. */
  lead: z
    .object({
      id: z.uuid(),
      status: z.enum(LEAD_STATUSES),
      hotel: z.string(),
      price: z.number().nullable(),
      currency: z.string(),
      count: z.int().min(1),
    })
    .nullable(),
  /** What is to be done now (the queue «Сегодня»); null — nothing. */
  action: CrmActionSchema.nullable(),
  /** Nobody holds the customer, and they wait for a manager. */
  unheld: z.object({ reason: z.enum(UNHELD_REASONS), since: Iso, overdue: z.boolean() }).nullable(),
  /** The latest contact: the customer's message, else when they were added. */
  lastContactAt: Iso,
});
export type CrmRow = z.infer<typeof CrmRowSchema>;

/** Response of `GET /api/crm/rows`. */
export const CrmRowsResponseSchema = z.object({
  rows: z.array(CrmRowSchema),
  nextBefore: DealsCursorSchema.nullable(),
  /** `action`: every case under the filters, and of each kind. */
  queue: z
    .object({ total: z.int().min(0), counts: z.record(z.enum(TODAY_KINDS), z.int().min(0)) })
    .nullable(),
});
export type CrmRowsResponse = z.infer<typeof CrmRowsResponseSchema>;

/** Response of `GET /api/crm/counts`: every tab under the filters, and the stages of one tab. */
export const CrmCountsSchema = z.object({
  tabs: z.record(z.enum(CRM_TABS), z.int().min(0)),
  stages: z.record(z.enum(DEAL_ALL_STAGES), z.int().min(0)),
  /** Customers of the tab without a deal. */
  noDeal: z.int().min(0),
});
export type CrmCounts = z.infer<typeof CrmCountsSchema>;
