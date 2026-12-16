import * as z from 'zod';
import { CONVERSATION_CHANNELS } from './conversations.js';
import { DEAL_ALL_STAGES, DealCustomerSchema } from './deals.js';

/*
 * The calendar of the follow-ups (stage 10, part 107 — the owner: «что у нас происходит с
 * клиентами которые говорят я подумаю, или перестают отвечать или которые говорят напишу позже
 * или через три дня … мне бы добавить календарь очень удобный», «также чтобы менеджер мог тоже сам
 * это добавлять и управлять всем этим»). A follow-up is a day on which a manager writes to a
 * customer: the customer is thinking, promised to write, is silent after an offer, or a manager
 * wants to be reminded. The bot and the code only set them; nobody but a manager writes to the
 * customer by them («Пишет менеджер»: the bot never writes first).
 */

/**
 * Why: `thinking` — «подумаю», «посоветуюсь»; `will_write` — «напишу через три дня», «после
 * зарплаты»; `silent` — no answer after an offer (the code sets it); `manager` — a manager's own
 * reminder (the reminders of the deals of part 46 came over as these).
 */
export const FOLLOW_UP_REASONS = ['thinking', 'will_write', 'silent', 'manager'] as const;
export type FollowUpReason = (typeof FOLLOW_UP_REASONS)[number];

/** Who set it: the bot (and the code), or a manager. A manager's change makes it a manager's. */
export const FOLLOW_UP_AUTHORS = ['bot', 'manager'] as const;
export type FollowUpAuthor = (typeof FOLLOW_UP_AUTHORS)[number];

/**
 * How it ended: a manager's «Готово» with its outcome (`done` — none told, `wrote` — «Написал»,
 * `answered` — «Клиент ответил», `not_relevant` — «Не актуально»); by itself — the customer wrote
 * before the day (`customer_wrote`, the bot's only), the deal closed (`deal_closed`).
 */
export const FOLLOW_UP_OUTCOMES = [
  'done',
  'wrote',
  'answered',
  'not_relevant',
  'customer_wrote',
  'deal_closed',
] as const;
export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number];
/** The outcomes a manager chooses. */
export const FOLLOW_UP_MANAGER_OUTCOMES = ['done', 'wrote', 'answered', 'not_relevant'] as const;
export type FollowUpManagerOutcome = (typeof FOLLOW_UP_MANAGER_OUTCOMES)[number];

/** The history of a follow-up: set, changed (a new day too), done, deleted. */
export const FOLLOW_UP_EVENT_KINDS = ['created', 'changed', 'done', 'deleted'] as const;
export type FollowUpEventKind = (typeof FOLLOW_UP_EVENT_KINDS)[number];
/** Who did it: the bot, a manager, or the system (the transfer, a closed deal, a message). */
export const FOLLOW_UP_ACTORS = ['bot', 'manager', 'system'] as const;
export type FollowUpActor = (typeof FOLLOW_UP_ACTORS)[number];

/** The longest words of a follow-up: what the customer said, or a manager's note. */
export const FOLLOW_UP_NOTE_MAX = 300;
/** The days after the last reply with an offer that make a customer «Молчит» (the owner's three). */
export const FOLLOW_UP_SILENT_DAYS = 3;
/** «Подумаю» without a day: the bot sets the follow-up this many days ahead. */
export const FOLLOW_UP_THINKING_DAYS = 2;
/** A time the code does not understand: this many days ahead, «примерно». */
export const FOLLOW_UP_UNCLEAR_DAYS = 7;
/** The farthest day the bot sets (about six months). */
export const FOLLOW_UP_BOT_DAYS_MAX = 183;
/** The farthest day a manager sets. */
export const FOLLOW_UP_DAYS_MAX = 730;
/** The rows of one read of the calendar. */
export const FOLLOW_UP_LIST_MAX = 500;
/**
 * The rows of one read of a week or a month (stage 10, part 109): the grid shows every day of it,
 * so it asks for more than a list does.
 */
export const FOLLOW_UP_RANGE_MAX = 2_000;
/** The follow-ups of one bulk action. */
export const FOLLOW_UP_BULK_MAX = 200;
/** The days of the calendar are those of Bishkek. */
export const FOLLOW_UP_TIME_ZONE = 'Asia/Bishkek';
/** Whose follow-ups: one's own and nobody's, or everybody's (as the queue, TODAY_SCOPES). */
export const FOLLOW_UP_SCOPES = ['mine_or_none', 'all'] as const;
export type FollowUpScope = (typeof FOLLOW_UP_SCOPES)[number];

const DAY_MS = 86_400_000;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: FOLLOW_UP_TIME_ZONE });

/** Today in Bishkek, `YYYY-MM-DD`. */
export function followUpToday(now: Date = new Date()): string {
  return dayFormat.format(now);
}

/** The day `days` after `day` (before it, below zero). */
export function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The day of the week: 1 — Monday … 7 — Sunday. */
export function weekdayOf(day: string): number {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** The next `weekday` (1 — Monday … 7 — Sunday) after `day`: never `day` itself. */
export function nextWeekday(day: string, weekday: number): string {
  const ahead = (weekday - weekdayOf(day) + 7) % 7;
  return shiftDay(day, ahead === 0 ? 7 : ahead);
}

/** The Monday of the week of `day`. */
export function weekStart(day: string): string {
  return shiftDay(day, 1 - weekdayOf(day));
}

/** The first day of the month of `day`. */
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** The last day of the month of `day`. */
export function monthEnd(day: string): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** The same day of the month `months` later, the last day of a shorter month. */
export function shiftMonths(day: string, months: number): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7)) - 1 + months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const date = Math.min(Number(day.slice(8, 10)), last);
  return new Date(Date.UTC(year, month, date)).toISOString().slice(0, 10);
}

/** A time of the day, `HH:MM`. */
export const FollowUpTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);

const IdSchema = z.uuid().transform((id) => id.toLowerCase());
const NoteSchema = z
  .string()
  .trim()
  .min(1)
  .max(FOLLOW_UP_NOTE_MAX)
  .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' });

/**
 * Body of `POST /api/follow-ups`: the customer, the day, a time if any, why, a few words, who
 * writes (absent — the customer's holder, else the manager asking; null — the customer's holder,
 * whoever that is then).
 */
export const FollowUpCreateSchema = z.strictObject({
  customerId: IdSchema,
  dueOn: z.iso.date(),
  dueTime: FollowUpTimeSchema.nullable().optional(),
  reason: z.enum(FOLLOW_UP_REASONS),
  note: NoteSchema.nullable().optional(),
  assigneeId: IdSchema.nullable().optional(),
});
export type FollowUpCreate = z.infer<typeof FollowUpCreateSchema>;
export type FollowUpCreateInput = z.input<typeof FollowUpCreateSchema>;

/** Body of `PATCH /api/follow-ups/:id`: what changes, at least one. */
export const FollowUpUpdateSchema = z
  .strictObject({
    dueOn: z.iso.date().optional(),
    dueTime: FollowUpTimeSchema.nullable().optional(),
    reason: z.enum(FOLLOW_UP_REASONS).optional(),
    note: NoteSchema.nullable().optional(),
    assigneeId: IdSchema.nullable().optional(),
  })
  .refine((update) => Object.values(update).some((value) => value !== undefined), {
    message: 'Nothing to change',
  });
export type FollowUpUpdate = z.infer<typeof FollowUpUpdateSchema>;
export type FollowUpUpdateInput = z.input<typeof FollowUpUpdateSchema>;

/** Body of `POST /api/follow-ups/:id/done`: the outcome, «Готово» without one by default. */
export const FollowUpDoneSchema = z.strictObject({
  outcome: z.enum(FOLLOW_UP_MANAGER_OUTCOMES).default('done'),
});
export type FollowUpDone = z.infer<typeof FollowUpDoneSchema>;
export type FollowUpDoneInput = z.input<typeof FollowUpDoneSchema>;

/**
 * What a bulk action does: `shift` — so many days after today or after its own day, whichever is
 * later («+1 день», «+3 дня»); `move` — to the day; `done`; `assign` — to the manager (null — the
 * customer's holder).
 */
export const FollowUpBulkActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('shift'), days: z.int().min(1).max(60) }),
  z.strictObject({ kind: z.literal('move'), dueOn: z.iso.date() }),
  z.strictObject({
    kind: z.literal('done'),
    outcome: z.enum(FOLLOW_UP_MANAGER_OUTCOMES).default('done'),
  }),
  z.strictObject({ kind: z.literal('assign'), assigneeId: IdSchema.nullable() }),
]);
export type FollowUpBulkAction = z.infer<typeof FollowUpBulkActionSchema>;

/** Body of `POST /api/follow-ups/bulk`: the follow-ups chosen and the action. */
export const FollowUpBulkSchema = z.strictObject({
  ids: z.array(IdSchema).min(1).max(FOLLOW_UP_BULK_MAX),
  action: FollowUpBulkActionSchema,
});
export type FollowUpBulk = z.infer<typeof FollowUpBulkSchema>;
export type FollowUpBulkInput = z.input<typeof FollowUpBulkSchema>;

/** Response of `POST /api/follow-ups/bulk`: how many changed, how many were left (done, not one's). */
export const FollowUpBulkResponseSchema = z.object({
  changed: z.int().min(0),
  skipped: z.int().min(0),
});
export type FollowUpBulkResponse = z.infer<typeof FollowUpBulkResponseSchema>;

/** The statuses of the calendar: the open follow-ups, or the done ones («Выполненные»). */
export const FOLLOW_UP_STATUSES = ['open', 'done'] as const;
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];

const blankless = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

/**
 * Query of `GET /api/follow-ups`: the open ones by their day (`from`…`to`), or the done ones by the
 * day they were done; `overdue` — only those before today; and the filters of the calendar.
 */
export const FollowUpsQuerySchema = z.object({
  status: z.enum(FOLLOW_UP_STATUSES).default('open'),
  from: z.preprocess(blankless, z.iso.date().optional()),
  to: z.preprocess(blankless, z.iso.date().optional()),
  overdue: z.preprocess(blankless, z.enum(['1']).optional()),
  scope: z.enum(FOLLOW_UP_SCOPES).default('mine_or_none'),
  /** Who writes: a manager, or `none` — nobody. */
  manager: z.preprocess(blankless, z.union([z.literal('none'), IdSchema]).optional()),
  reason: z.preprocess(blankless, z.enum(FOLLOW_UP_REASONS).optional()),
  channel: z.preprocess(blankless, z.enum(CONVERSATION_CHANNELS).optional()),
  stage: z.preprocess(blankless, z.enum(DEAL_ALL_STAGES).optional()),
  /** The place of the deal: its words anywhere in it, any case. */
  destination: z.preprocess(blankless, z.string().trim().min(1).max(100).optional()),
  limit: z.coerce.number().int().min(1).max(FOLLOW_UP_RANGE_MAX).default(FOLLOW_UP_LIST_MAX),
});
export type FollowUpsQuery = z.infer<typeof FollowUpsQuerySchema>;

/** Query of `GET /api/follow-ups/counts`: the scope, as the menu reads it. */
export const FollowUpCountsQuerySchema = z.object({
  scope: z.enum(FOLLOW_UP_SCOPES).default('mine_or_none'),
});
export type FollowUpCountsQuery = z.infer<typeof FollowUpCountsQuerySchema>;

/** Response of `GET /api/follow-ups/counts`: the open follow-ups of today and those overdue. */
export const FollowUpCountsSchema = z.object({
  today: z.int().min(0),
  overdue: z.int().min(0),
});
export type FollowUpCounts = z.infer<typeof FollowUpCountsSchema>;

const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });

/** One follow-up as the calendar, the card and the chat show it. */
export const FollowUpRowSchema = z.object({
  id: z.uuid(),
  dueOn: z.iso.date(),
  /** `HH:MM`; null — any time of the day. */
  dueTime: z.string().nullable(),
  reason: z.enum(FOLLOW_UP_REASONS),
  /** The day was worked out of «после зарплаты», «в следующем месяце»: about then. */
  approx: z.boolean(),
  note: z.string().nullable(),
  author: z.enum(FOLLOW_UP_AUTHORS),
  /** Since when: the customer said it, the offer went unanswered, the manager set it. */
  setAt: Iso,
  createdAt: Iso,
  /** Who writes: the manager chosen, else the customer's holder; null — nobody. */
  holder: ManagerRefSchema.nullable(),
  /** The manager chosen for it; null — the customer's holder, whoever that is. */
  assignee: ManagerRefSchema.nullable(),
  /** The manager who set it; null — the bot, the code, the transfer. */
  createdBy: ManagerRefSchema.nullable(),
  doneAt: Iso.nullable(),
  outcome: z.enum(FOLLOW_UP_OUTCOMES).nullable(),
  doneBy: ManagerRefSchema.nullable(),
  customer: DealCustomerSchema,
  /** The conversation to write in: the deal's, else the one the customer wrote to last. */
  conversationId: z.uuid().nullable(),
  channel: z.enum(CONVERSATION_CHANNELS).nullable(),
  /** The open deal of the customer, else the deal of the follow-up. */
  deal: z
    .object({
      id: z.uuid(),
      stage: z.enum(DEAL_ALL_STAGES),
      destination: z.string().nullable(),
      tripFrom: z.iso.date().nullable(),
      tripTo: z.iso.date().nullable(),
      amount: z.number().nullable(),
      currency: z.string().nullable(),
      closedAt: Iso.nullable(),
    })
    .nullable(),
  /** What the customer was offered: the newest lead, else the last offer shown; null — nothing. */
  offer: z
    .object({
      source: z.enum(['lead', 'offer']),
      hotel: z.string(),
      checkIn: z.iso.date().nullable(),
      nights: z.int().nullable(),
      price: z.number().nullable(),
      currency: z.string().nullable(),
    })
    .nullable(),
  /** The customer's latest message, in any conversation; null — none. */
  lastCustomerMessageAt: Iso.nullable(),
  /** The manager asking may change it (theirs, nobody's, or an administrator). */
  canChange: z.boolean(),
  /** … and delete it (an administrator; a manager — their own and the bot's). */
  canDelete: z.boolean(),
});
export type FollowUpRow = z.infer<typeof FollowUpRowSchema>;

/** Response of `GET /api/follow-ups`: the rows, whether there are more, and today in Bishkek. */
export const FollowUpsResponseSchema = z.object({
  rows: z.array(FollowUpRowSchema),
  more: z.boolean(),
  today: z.iso.date(),
});
export type FollowUpsResponse = z.infer<typeof FollowUpsResponseSchema>;

/** One entry of the history of the follow-ups of a customer. */
export const FollowUpEventSchema = z.object({
  id: z.uuid(),
  followUpId: z.uuid().nullable(),
  at: Iso,
  kind: z.enum(FOLLOW_UP_EVENT_KINDS),
  actor: z.enum(FOLLOW_UP_ACTORS),
  manager: ManagerRefSchema.nullable(),
  reason: z.enum(FOLLOW_UP_REASONS).nullable(),
  /** The day after the event; with `fromDueOn` — moved from that day. */
  dueOn: z.iso.date().nullable(),
  fromDueOn: z.iso.date().nullable(),
  outcome: z.enum(FOLLOW_UP_OUTCOMES).nullable(),
});
export type FollowUpEvent = z.infer<typeof FollowUpEventSchema>;

/** How many done follow-ups and entries of the history the card of a customer shows. */
export const FOLLOW_UP_CARD_DONE_MAX = 20;
export const FOLLOW_UP_CARD_EVENTS_MAX = 100;

/** Response of `GET /api/follow-ups/customers/:id`: the open ones, the latest done, the history. */
export const CustomerFollowUpsSchema = z.object({
  open: z.array(FollowUpRowSchema),
  done: z.array(FollowUpRowSchema),
  history: z.array(FollowUpEventSchema),
  today: z.iso.date(),
});
export type CustomerFollowUps = z.infer<typeof CustomerFollowUpsSchema>;

/** The error codes of the follow-ups. */
export const FollowUpErrorCode = {
  /** 404: no such follow-up. */
  notFound: 'FOLLOW_UP_NOT_FOUND',
  /** 404: no such customer. */
  customerNotFound: 'FOLLOW_UP_CUSTOMER_NOT_FOUND',
  /** 409: the customer's data were erased. */
  customerErased: 'FOLLOW_UP_CUSTOMER_ERASED',
  /** 409: the contact is marked «Не клиент» (stage 10, part 106). */
  notCustomer: 'FOLLOW_UP_NOT_CUSTOMER',
  /** 409: the follow-up is done already. */
  done: 'FOLLOW_UP_DONE',
  /** 400: the day is before today in Bishkek, or too far. */
  badDay: 'FOLLOW_UP_BAD_DAY',
  /** 400: no such active manager to write. */
  managerUnknown: 'FOLLOW_UP_MANAGER_UNKNOWN',
  /** 403: another manager's follow-up, or one the manager may not delete. */
  forbidden: 'FOLLOW_UP_FORBIDDEN',
} as const;
