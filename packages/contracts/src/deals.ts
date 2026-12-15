import * as z from 'zod';
import { CONVERSATION_CHANNELS, CONVERSATION_STATUSES } from './conversations.js';
import { DEAL_ALL_LOST_REASONS, DEAL_COMMENT_MAX, DEAL_LOST_REASONS } from './deal-lost.js';
import { LEAD_STATUSES } from './leads.js';

export * from './deal-lost.js';

/*
 * The deals of the CRM (stage 8; the spec of the CRM, sections 3, 4 and 7): one way of a customer
 * from the first message to the trip. The lists of values are the API's tables' own (a test checks
 * that the two agree).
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
/** The stages of an open deal, in order: what `POST /deals/:id/reopen` takes. */
export const DEAL_OPEN_STAGES = [
  'new_contact',
  'discovery',
  'offers_shown',
  'tour_chosen',
  'lead',
  'booked',
  'paid',
  'in_trip',
] as const;

/** Who set the current stage: the job `deal.sweep`, or a manager. */
export const DEAL_STAGE_SOURCES = ['auto', 'manager'] as const;
export type DealStageSource = (typeof DEAL_STAGE_SOURCES)[number];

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

/**
 * Where a customer came from; empty — not known. `call` and `office` (stage 10, part 46): a
 * customer who phoned or came in, added by a manager.
 */
export const CUSTOMER_SOURCES = [
  'ad',
  'referral',
  'instagram',
  'whatsapp',
  'repeat',
  'other',
  'call',
  'office',
] as const;
export type CustomerSource = (typeof CUSTOMER_SOURCES)[number];

export const DEAL_DESTINATION_MAX = 100;
export const CUSTOMER_NOTE_MAX = 2_000;
export const CUSTOMER_SOURCE_NOTE_MAX = 200;
export const CUSTOMER_TAG_MAX = 40;
/** Tags of one customer: checked by the API. */
export const CUSTOMER_TAGS_MAX = 20;
export const DEAL_FILTER_NAME_MAX = 60;
/** Saved filters of one manager: checked by the API. */
export const DEAL_FILTERS_MAX = 20;

/** Deals on a page of the list. */
export const DEALS_PAGE_SIZE = 50;
/** The latest entries of a deal's history its card shows. */
export const DEAL_EVENTS_MAX = 100;
/** The latest notes of the customer the card of a deal shows. */
export const DEAL_NOTES_MAX = 100;
/** The longest search text. */
export const DEALS_SEARCH_MAX = 100;
/** The largest `minSilentDays` and `minIdleDays`: ten years. */
export const DEAL_FILTER_DAYS_MAX = 3_650;
/** The largest sum `deals.amount` (numeric 12, 2) takes, rounded down. */
export const DEAL_AMOUNT_MAX = 9_999_999_999;
/**
 * The years of the dates a manager gives. The cursor of `tripFrom` holds six digits of a day from
 * 1970: a date after the year 4707 would break the next page, and a year this far is a typo anyway.
 */
export const DEAL_DATE_YEAR_MIN = 2000;
export const DEAL_DATE_YEAR_MAX = 2100;

/** Which deals the list shows: `open` is every stage but `returned` and `lost`. */
export const DEAL_VIEWS = ['open', 'closed', 'all'] as const;
export type DealView = (typeof DEAL_VIEWS)[number];

/**
 * The orders of the list, each one way (the spec of the CRM, section 7.1): `moved` and `created`
 * newest first, `silent` the longest silent first, `stage` by the way of a deal with `lost` last,
 * `tripFrom` the nearest first, `amount` the largest first and in its own currency. Empty values
 * come last.
 */
export const DEAL_SORTS = ['moved', 'silent', 'stage', 'tripFrom', 'amount', 'created'] as const;
export type DealSort = (typeof DEAL_SORTS)[number];

const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });

/** Text a manager typed: trimmed, and never NUL, which PostgreSQL refuses (a 500 otherwise). */
const typed = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' });

const CURSOR_ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** What a cursor holds for each order: microseconds, a rank, a day from 1970, a sum or nothing. */
const CURSOR_VALUES: Record<DealSort, string> = {
  moved: '\\d{1,18}',
  silent: '\\d{1,18}',
  created: '\\d{1,18}',
  stage: '\\d{1,2}|null',
  tripFrom: '-?\\d{1,6}|null',
  amount: '\\d{1,10}(?:\\.\\d{1,2})?|null',
};

/** The paging of the list: `<sort>_<value>_<id>`, the value as the database orders it. */
export const DealsCursorSchema = z
  .string()
  .regex(
    new RegExp(
      `^(?:${DEAL_SORTS.map((sort) => `${sort}_(?:${CURSOR_VALUES[sort]})`).join('|')})_${CURSOR_ID}$`,
    ),
  );

/** One stage from the address (`stages=lead`), several (`stages=lead&stages=booked`), or a list. */
const StagesSchema = z.preprocess(
  (value) => (typeof value === 'string' ? [value] : value),
  z.array(z.enum(DEAL_ALL_STAGES)).min(1).max(DEAL_ALL_STAGES.length),
);

/** A count of days from the address or a saved filter. */
const FilterDaysSchema = z.coerce.number().int().min(0).max(DEAL_FILTER_DAYS_MAX);

/** The filters of the list a manager may also save: everything but the search. */
const DEAL_FILTER_FIELDS = {
  view: z.enum(DEAL_VIEWS).optional(),
  stages: StagesSchema.optional(),
  /** `me` — the manager asking; `none` — nobody's; `mine_or_none` — either; or a manager's id. */
  assignee: z
    .union([z.enum(['me', 'none', 'mine_or_none']), z.uuid().transform((id) => id.toLowerCase())])
    .optional(),
  channel: z.enum(CONVERSATION_CHANNELS).optional(),
  destination: typed(DEAL_DESTINATION_MAX).optional(),
  /** `YYYY-MM`: deals whose window of dates meets the month. */
  tripMonth: z
    .string()
    .regex(/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/)
    .optional(),
  minSilentDays: FilterDaysSchema.optional(),
  minIdleDays: FilterDaysSchema.optional(),
  tag: typed(CUSTOMER_TAG_MAX).toLowerCase().optional(),
  source: z.enum(CUSTOMER_SOURCES).optional(),
};

/** The filters of the list (section 7.1). `q` — names and number; only digits — the number. */
export const DealsFilterSchema = z.object({
  ...DEAL_FILTER_FIELDS,
  view: z.enum(DEAL_VIEWS).default('open'),
  q: typed(DEALS_SEARCH_MAX).optional(),
});
export type DealsFilter = z.infer<typeof DealsFilterSchema>;

/** Query of `GET /api/deals`: the filters, the order and the page. */
export const DealsQuerySchema = DealsFilterSchema.extend({
  sort: z.enum(DEAL_SORTS).default('moved'),
  before: DealsCursorSchema.optional(),
}).refine((query) => query.before === undefined || query.before.startsWith(`${query.sort}_`), {
  path: ['before'],
  message: 'The cursor is of another order',
});
export type DealsQuery = z.infer<typeof DealsQuerySchema>;

/** Query of `GET /api/deals/counts`: the filters of the list without the stage. */
export const DealCountsQuerySchema = DealsFilterSchema.omit({ stages: true });
export type DealCountsQuery = z.infer<typeof DealCountsQuerySchema>;

/** The customer of a deal: the same fields as a conversation has. */
export const DealCustomerSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  manualName: z.string().nullable(),
  phone: z.string().nullable(),
  contactName: z.string().nullable(),
  whatsappName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  /** Set: the panel shows «Удалённый клиент»; the names and the number are gone. */
  erasedAt: Iso.nullable(),
});

/** The latest entry of a deal's history. */
export const DealLastActionSchema = z.object({
  kind: z.enum(DEAL_EVENT_KINDS),
  actor: z.enum(DEAL_EVENT_ACTORS),
  /** Null for the job and the system (the job names the manager it assigned). */
  manager: ManagerRefSchema.nullable(),
  at: Iso,
});

/** A deal as the table of the «Сделки» section shows it. */
export const DealSummarySchema = z.object({
  id: z.uuid(),
  customer: DealCustomerSchema,
  /**
   * The conversation the customer wrote to last; null for a deal a manager opened for a customer who
   * has not written (stage 10, part 46).
   */
  conversationId: z.uuid().nullable(),
  channel: z.enum(CONVERSATION_CHANNELS).nullable(),
  /** The name of the number of WhatsApp of that conversation (stage 10, part 54); null — none. */
  numberName: z.string().nullable().optional(),
  stage: z.enum(DEAL_ALL_STAGES),
  stageSource: z.enum(DEAL_STAGE_SOURCES),
  stageChangedAt: Iso,
  destination: z.string().nullable(),
  tripFrom: z.iso.date().nullable(),
  tripTo: z.iso.date().nullable(),
  amount: z.number().nullable(),
  currency: z.string().nullable(),
  paymentDueOn: z.iso.date().nullable(),
  /** Who travels (stage 10, part 46): the adults and each child's age; null — not known. */
  adults: z.int().nullable(),
  childrenAges: z.array(z.int()).nullable(),
  /**
   * A manager's reminder (stage 10, part 46): always null since stage 10, part 107 — the reminders
   * are the follow-ups of the customer (`/follow-ups`); kept for the panels of the release before.
   */
  reminder: z.object({ on: z.iso.date(), text: z.string() }).nullable(),
  lostReason: z.enum(DEAL_ALL_LOST_REASONS).nullable(),
  assignedManager: ManagerRefSchema.nullable(),
  /** The last move: of the stage, of a manager, or a message of the deal's conversation. */
  movedAt: Iso,
  lastCustomerMessageAt: Iso.nullable(),
  closedAt: Iso.nullable(),
  createdAt: Iso,
  lastAction: DealLastActionSchema.nullable(),
});
export type DealSummary = z.infer<typeof DealSummarySchema>;

/** Response of `GET /api/deals`. */
export const DealsResponseSchema = z.object({
  deals: z.array(DealSummarySchema),
  /** Pass as `before` with the same `sort` for the next page; null when there is none. */
  nextBefore: DealsCursorSchema.nullable(),
});
export type DealsResponse = z.infer<typeof DealsResponseSchema>;

/** Response of `GET /api/deals/assignees`: who a deal can be given to, nothing but the id and name. */
export const DealAssigneesResponseSchema = z.object({ managers: z.array(ManagerRefSchema) });
export type DealAssigneesResponse = z.infer<typeof DealAssigneesResponseSchema>;

/** Response of `GET /api/deals/counts`: every stage, zero when none. */
export const DealCountsSchema = z.object({
  counts: z.record(z.enum(DEAL_ALL_STAGES), z.int().min(0)),
  total: z.int().min(0),
});
export type DealCounts = z.infer<typeof DealCountsSchema>;

/** One entry of a deal's history. `fact` is a code; `comment` is a manager's. */
export const DealEventViewSchema = z.object({
  id: z.uuid(),
  at: Iso,
  kind: z.enum(DEAL_EVENT_KINDS),
  actor: z.enum(DEAL_EVENT_ACTORS),
  manager: ManagerRefSchema.nullable(),
  fromStage: z.enum(DEAL_ALL_STAGES).nullable(),
  toStage: z.enum(DEAL_ALL_STAGES).nullable(),
  fact: z.enum(DEAL_EVENT_FACTS).nullable(),
  comment: z.string().nullable(),
});
export type DealEventView = z.infer<typeof DealEventViewSchema>;

/** A note of the customer; `dealId` — the deal it was written on, when it was. */
export const DealNoteViewSchema = z.object({
  id: z.uuid(),
  dealId: z.uuid().nullable(),
  manager: ManagerRefSchema.nullable(),
  text: z.string(),
  createdAt: Iso,
});
export type DealNoteView = z.infer<typeof DealNoteViewSchema>;

/** A lead of the deal, shortly: the rest is in its own card. */
export const DealLeadViewSchema = z.object({
  id: z.uuid(),
  status: z.enum(LEAD_STATUSES),
  hotel: z.string(),
  resort: z.string(),
  /** Null for a lead by hand without a date (stage 10, part 46). */
  checkIn: z.iso.date().nullable(),
  nights: z.int().nullable(),
  /**
   * The sum a manager wrote, else the price of the recheck, or of the search without one; null for
   * a lead by hand without a sum.
   */
  price: z.number().nullable(),
  currency: z.string(),
  createdAt: Iso,
});
export type DealLeadView = z.infer<typeof DealLeadViewSchema>;

/** Response of `GET /api/deals/:id`: the card of a deal. */
export const DealCardSchema = DealSummarySchema.extend({
  previousDealId: z.uuid().nullable(),
  touchedAt: Iso,
  detailsByManager: z.boolean(),
  lostComment: z.string().nullable(),
  lostFromStage: z.enum(DEAL_STAGES).nullable(),
  /** Every conversation of the customer. */
  conversations: z.array(
    z.object({
      id: z.uuid(),
      channel: z.enum(CONVERSATION_CHANNELS),
      status: z.enum(CONVERSATION_STATUSES),
      /** The name of its number of WhatsApp (stage 10, part 54); null — Instagram. */
      numberName: z.string().nullable().optional(),
    }),
  ),
  /** The newest paid lead, else the newest not cancelled; null when there is none. */
  mainLeadId: z.uuid().nullable(),
  /** The leads of the deal, newest first. */
  leads: z.array(DealLeadViewSchema),
  /** The latest DEAL_NOTES_MAX notes of the customer, newest first. */
  notes: z.array(DealNoteViewSchema),
  /** The latest DEAL_EVENTS_MAX entries, oldest first. */
  events: z.array(DealEventViewSchema),
});
export type DealCard = z.infer<typeof DealCardSchema>;

/**
 * What a saved filter holds: the filters of the list, never the search — it may be a name or a
 * number, and an erasure does not reach saved filters (section 4.2). A key it does not know is
 * refused, so nothing else can be stored in its place.
 */
export const SavedDealFilterSchema = z.strictObject(DEAL_FILTER_FIELDS);
export type SavedDealFilter = z.infer<typeof SavedDealFilterSchema>;

/** Body of `POST /api/deal-filters`. */
export const DealFilterCreateSchema = z.strictObject({
  name: typed(DEAL_FILTER_NAME_MAX),
  filter: SavedDealFilterSchema,
});
export type DealFilterCreate = z.infer<typeof DealFilterCreateSchema>;

/** A saved filter of the manager. */
export const DealFilterViewSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  filter: SavedDealFilterSchema,
  createdAt: Iso,
});
export type DealFilterView = z.infer<typeof DealFilterViewSchema>;

/** Response of `GET /api/deal-filters`. */
export const DealFiltersResponseSchema = z.object({ filters: z.array(DealFilterViewSchema) });
export type DealFiltersResponse = z.infer<typeof DealFiltersResponseSchema>;

export const DealFilterErrorCode = {
  /** 404: no such saved filter of this manager. */
  notFound: 'DEAL_FILTER_NOT_FOUND',
  /** 409: the manager already has a filter of this name. */
  nameTaken: 'DEAL_FILTER_NAME_TAKEN',
  /** 409: the manager has DEAL_FILTERS_MAX filters. */
  limitReached: 'DEAL_FILTERS_LIMIT_REACHED',
} as const;

const DealIdSchema = z.uuid().transform((id) => id.toLowerCase());

/** A date a manager gives, within the years of DEAL_DATE_YEAR_MIN and DEAL_DATE_YEAR_MAX. */
const DealDateSchema = z.iso.date().refine(
  (date) => {
    const year = Number(date.slice(0, 4));
    return year >= DEAL_DATE_YEAR_MIN && year <= DEAL_DATE_YEAR_MAX;
  },
  { message: 'The year is out of range' },
);

/** The longest text of a reminder on a deal (stage 10, part 46). */
export const DEAL_REMINDER_MAX = 200;

/** The most adults and children of one trip. */
export const TOURISTS_ADULTS_MAX = 20;
export const TOURISTS_CHILDREN_MAX = 10;

/** The adults of a trip. */
export const AdultsSchema = z.int().min(1).max(TOURISTS_ADULTS_MAX);
/** The age of each child of a trip, in years: 0 to 17. */
export const ChildrenAgesSchema = z.array(z.int().min(0).max(17)).max(TOURISTS_CHILDREN_MAX);

/** A sum with its currency: both or neither, as `deals_amount_check` has it. */
const AmountSchema = z.number().min(0).max(DEAL_AMOUNT_MAX).multipleOf(0.01);
const CurrencySchema = z.string().regex(/^[A-Z]{3}$/);

/**
 * Body of `POST /api/deals`: a new deal by hand — on a conversation (`conversationId`), or for a
 * customer (`customerId`, stage 10, part 46: one who phoned or came in, with or without a
 * conversation) with what is known already: the stage, the manager (the one asking otherwise), the
 * place, the dates, who travels, the sum with its currency, the date payment is due, a comment.
 */
export const DealCreateSchema = z.union([
  z.strictObject({ conversationId: DealIdSchema }),
  z
    .strictObject({
      customerId: DealIdSchema,
      stage: z.enum(DEAL_OPEN_STAGES).optional(),
      assignedManagerId: DealIdSchema.nullable().optional(),
      destination: typed(DEAL_DESTINATION_MAX).optional(),
      tripFrom: DealDateSchema.optional(),
      tripTo: DealDateSchema.optional(),
      adults: AdultsSchema.optional(),
      childrenAges: ChildrenAgesSchema.optional(),
      amount: AmountSchema.optional(),
      currency: CurrencySchema.optional(),
      paymentDueOn: DealDateSchema.optional(),
      comment: typed(DEAL_COMMENT_MAX).optional(),
    })
    .refine(({ tripFrom, tripTo }) => !tripFrom || !tripTo || tripFrom <= tripTo, {
      path: ['tripTo'],
      message: 'The trip ends before it starts',
    })
    .refine(({ amount, currency }) => (amount === undefined) === (currency === undefined), {
      path: ['currency'],
      message: 'A sum goes with its currency',
    }),
]);
export type DealCreate = z.infer<typeof DealCreateSchema>;
export type DealCreateInput = z.input<typeof DealCreateSchema>;

/**
 * Body of `PATCH /api/deals/:id`: any stage but `lost` (`POST .../lose` closes a deal with its
 * reason), the manager (null takes the deal off them), the place, the dates, the sum with its
 * currency, the date payment is due, and a comment for the history. At least one.
 */
export const DealUpdateSchema = z
  .strictObject({
    stage: z.enum(DEAL_STAGES).optional(),
    assignedManagerId: DealIdSchema.nullable().optional(),
    destination: typed(DEAL_DESTINATION_MAX).nullable().optional(),
    tripFrom: DealDateSchema.nullable().optional(),
    tripTo: DealDateSchema.nullable().optional(),
    amount: z.number().min(0).max(DEAL_AMOUNT_MAX).multipleOf(0.01).nullable().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .optional(),
    paymentDueOn: DealDateSchema.nullable().optional(),
    /** Who travels (stage 10, part 46): null takes it away. */
    adults: AdultsSchema.nullable().optional(),
    childrenAges: ChildrenAgesSchema.nullable().optional(),
    /** A reminder: the day and the text; null takes it away («Готово»). */
    reminder: z
      .strictObject({ on: DealDateSchema, text: typed(DEAL_REMINDER_MAX) })
      .nullable()
      .optional(),
    comment: typed(DEAL_COMMENT_MAX).optional(),
  })
  .refine((update) => Object.values(update).some((value) => value !== undefined), {
    message: 'Nothing to change',
  })
  .refine(({ tripFrom, tripTo }) => !tripFrom || !tripTo || tripFrom <= tripTo, {
    path: ['tripTo'],
    message: 'The trip ends before it starts',
  })
  .refine(
    ({ amount, currency }) =>
      (amount === undefined) === (currency === undefined) &&
      (amount === null) === (currency === null),
    { path: ['currency'], message: 'A sum goes with its currency' },
  );
export type DealUpdate = z.infer<typeof DealUpdateSchema>;
export type DealUpdateInput = z.input<typeof DealUpdateSchema>;

/** Body of `POST /api/deals/:id/lose`: a reason, a comment (needed for `other`), confirmPaid. */
export const DealLoseSchema = z
  .strictObject({
    reason: z.enum(DEAL_LOST_REASONS),
    comment: typed(DEAL_COMMENT_MAX).optional(),
    /** Closing a deal with money on it needs this: the paid lead stays, the money is a manager's. */
    confirmPaid: z.boolean().optional(),
  })
  .refine(({ reason, comment }) => reason !== 'other' || comment !== undefined, {
    path: ['comment'],
    message: 'The reason `other` needs a comment',
  });
export type DealLose = z.infer<typeof DealLoseSchema>;

/** Body of `POST /api/deals/:id/reopen`: the open stage the deal returns to. */
export const DealReopenSchema = z.strictObject({ stage: z.enum(DEAL_OPEN_STAGES) });
export type DealReopen = z.infer<typeof DealReopenSchema>;

/** Body of `POST /api/deals/:id/notes`. */
export const DealNoteCreateSchema = z.strictObject({ text: typed(CUSTOMER_NOTE_MAX) });
export type DealNoteCreate = z.infer<typeof DealNoteCreateSchema>;

export const DealErrorCode = {
  /** 404: no such deal. */
  notFound: 'DEAL_NOT_FOUND',
  /** 404: `POST /deals` names a conversation that does not exist. */
  conversationNotFound: 'DEAL_CONVERSATION_NOT_FOUND',
  /** 404: `POST /deals` names a customer that does not exist (stage 10, part 46). */
  customerNotFound: 'DEAL_CUSTOMER_NOT_FOUND',
  /** 409: the customer already has an open deal. */
  openExists: 'DEAL_OPEN_EXISTS',
  /** 409: the deal is closed: only `reopen` changes its stage. */
  closed: 'DEAL_CLOSED',
  /** 409: `reopen` of a deal that is open. */
  notClosed: 'DEAL_NOT_CLOSED',
  /** 409: the customer's data were erased: no text, no new deal. */
  customerErased: 'DEAL_CUSTOMER_ERASED',
  /** 409: the deal has money on it and `confirmPaid` was not given. */
  paidConfirmRequired: 'DEAL_PAID_CONFIRM_REQUIRED',
  /** 409: the last lead of the deal is being cancelled, and the deal needs a reason to close. */
  lostReasonRequired: 'DEAL_LOST_REASON_REQUIRED',
  /** 400: the manager to assign does not exist or is not active. */
  managerUnknown: 'DEAL_MANAGER_UNKNOWN',
  /** 400: `tripTo` before `tripFrom`, against the date the deal already has. */
  datesInverted: 'DEAL_DATES_INVERTED',
  /** 404: no such note. */
  noteNotFound: 'DEAL_NOTE_NOT_FOUND',
  /** 403: only its author or an administrator deletes a note. */
  noteForbidden: 'DEAL_NOTE_FORBIDDEN',
  /** 409: `reopen` of a deal closed by a merge of its customers: its leads went to the other. */
  merged: 'DEAL_MERGED',
  /**
   * 409: the customer is marked «Не клиент» (stage 10, part 106): no new deal, no lead by hand, no
   * deal back in work until «Это клиент».
   */
  notCustomer: 'DEAL_NOT_CUSTOMER',
} as const;
