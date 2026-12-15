import * as z from 'zod';
import {
  CONVERSATION_CHANNELS,
  CONVERSATION_MODES,
  CONVERSATION_STATUSES,
  ConversationNumberSchema,
} from './conversations.js';
import { CUSTOMER_NAME_MAX } from './conversations.js';
import { ErrorLogCursorSchema } from './error-log.js';
import { NOT_CUSTOMER_KINDS } from './not-customer.js';
import { normalizePhoneNumber } from './phone-numbers.js';
import {
  CUSTOMER_NOTE_MAX,
  CUSTOMER_SOURCE_NOTE_MAX,
  CUSTOMER_SOURCES,
  CUSTOMER_TAG_MAX,
  CUSTOMER_TAGS_MAX,
  DEAL_ALL_LOST_REASONS,
  DEAL_ALL_STAGES,
  DealCustomerSchema,
  DealNoteViewSchema,
} from './deals.js';

/*
 * The card of a customer (stage 8, part 8; the spec of the CRM, sections 7 and 8.6): the customer,
 * the source, the tags, the notes, all the conversations and all the deals. Notes and comments are
 * a manager's; nothing here goes to the log or to an event.
 */

const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });

/**
 * The mark «Не клиент» of a customer (stage 10, part 106): the kind, a manager's words (null — none;
 * gone with an erasure), when and who marked (null — a manager since deleted).
 */
export const NotCustomerViewSchema = z.object({
  kind: z.enum(NOT_CUSTOMER_KINDS),
  note: z.string().nullable(),
  at: Iso,
  by: ManagerRefSchema.nullable(),
});
export type NotCustomerView = z.infer<typeof NotCustomerViewSchema>;

/** How many tags `GET /crm/tags` suggests. */
export const CRM_TAGS_SUGGESTED = 20;

/**
 * A tag: lower case, no spaces around it, no control character (PostgreSQL refuses NUL, and the
 * rest are not text). Lowered before the length is checked: that is what is stored.
 */
export const CustomerTagSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(CUSTOMER_TAG_MAX)
  .regex(/^\P{Cc}*$/u, { message: 'A control character is not allowed' })
  .refine((tag) => /[^\p{Cc}\p{Cf}\p{Z}]/u.test(tag), {
    message: 'A tag must have a visible character',
  });

/** A manager's words about the source; NUL would be a 500. */
const SourceNoteSchema = z
  .string()
  .trim()
  .min(1)
  .max(CUSTOMER_SOURCE_NOTE_MAX)
  .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' });

/** The list of a customer's tags as given: repeats are gone before the limit is counted. */
const TagListSchema = z
  .array(CustomerTagSchema)
  .transform((tags) => [...new Set(tags)])
  .refine((tags) => tags.length <= CUSTOMER_TAGS_MAX, {
    message: `No more than ${CUSTOMER_TAGS_MAX} tags`,
  });

/** A conversation on the card of a customer. */
export const CustomerConversationSchema = z.object({
  id: z.uuid(),
  channel: z.enum(CONVERSATION_CHANNELS),
  status: z.enum(CONVERSATION_STATUSES),
  mode: z.enum(CONVERSATION_MODES),
  lastMessageAt: Iso.nullable(),
  /** The number of WhatsApp of the conversation; null for Instagram (stage 10, part 54). */
  whatsappNumber: ConversationNumberSchema.nullable(),
});
export type CustomerConversation = z.infer<typeof CustomerConversationSchema>;

/** A deal on the card of a customer, shortly: the rest is in its own card. */
export const CustomerDealSchema = z.object({
  id: z.uuid(),
  stage: z.enum(DEAL_ALL_STAGES),
  destination: z.string().nullable(),
  tripFrom: z.iso.date().nullable(),
  tripTo: z.iso.date().nullable(),
  amount: z.number().nullable(),
  currency: z.string().nullable(),
  lostReason: z.enum(DEAL_ALL_LOST_REASONS).nullable(),
  assignedManager: ManagerRefSchema.nullable(),
  closedAt: Iso.nullable(),
  createdAt: Iso,
});
export type CustomerDeal = z.infer<typeof CustomerDealSchema>;

/** Query of `GET /api/crm/tags`. */
export const CrmTagsQuerySchema = z.object({ prefix: CustomerTagSchema.optional() });
export type CrmTagsQuery = z.infer<typeof CrmTagsQuerySchema>;

/** Response of `GET /api/crm/tags`: the tags alone, never who has them. */
export const CrmTagsResponseSchema = z.object({ tags: z.array(z.string()) });
export type CrmTagsResponse = z.infer<typeof CrmTagsResponseSchema>;

/*
 * Customers by hand (stage 10, part 46; task 3 of 2026-12-01): the list of the «Клиенты» section and
 * a customer a manager adds — one who phoned or came in.
 */

/** Customers on a page of the list. */
export const CUSTOMERS_PAGE_SIZE = 50;
/** The longest search text of the list. */
export const CUSTOMERS_SEARCH_MAX = 100;
/** The longest Instagram username (Instagram's own limit). */
export const INSTAGRAM_USERNAME_MAX = 30;

/** Text a manager typed: trimmed, one line, never a control character (NUL would be a 500). */
const lineOf = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^\P{Cc}*$/u, { message: 'A control character is not allowed' });

/**
 * An Instagram username as typed — `@name`, `name`, `instagram.com/name/` — in the stored form:
 * lower case, without `@` and the address; undefined for anything Instagram would not allow.
 */
export function normalizeInstagramUsername(text: string): string | undefined {
  const bare = text
    .trim()
    .replace(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/^@/, '')
    .toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(bare) ? bare : undefined;
}

/** A phone number as typed, in the stored form (`phone-numbers.ts`); anything else is refused. */
export const PhoneInputSchema = z.string().transform((text, context) => {
  const phone = normalizePhoneNumber(text);
  if (phone === undefined) {
    context.addIssue({ code: 'custom', message: 'Not an international phone number' });
    return z.NEVER;
  }
  return phone;
});

/** An Instagram username as typed, in the stored form. */
export const InstagramInputSchema = z.string().transform((text, context) => {
  const username = normalizeInstagramUsername(text);
  if (username === undefined) {
    context.addIssue({ code: 'custom', message: 'Not an Instagram username' });
    return z.NEVER;
  }
  return username;
});

/**
 * Body of `POST /api/customers`: the name (as the manager gives it, `manualName`), the number,
 * the Instagram username, the source and the words about it, the tags. A number or a username
 * another customer already has gives that customer, and no second one is made.
 */
export const CustomerCreateSchema = z.strictObject({
  name: lineOf(CUSTOMER_NAME_MAX),
  phone: PhoneInputSchema.optional(),
  instagram: InstagramInputSchema.optional(),
  source: z.enum(CUSTOMER_SOURCES).optional(),
  sourceNote: SourceNoteSchema.optional(),
  tags: TagListSchema.optional(),
});
export type CustomerCreate = z.infer<typeof CustomerCreateSchema>;
export type CustomerCreateInput = z.input<typeof CustomerCreateSchema>;

/** Whether the customer has an open deal: `yes`, `no`; not given — either. */
export const CUSTOMER_OPEN_DEAL_FILTERS = ['yes', 'no'] as const;

/**
 * Query of `GET /api/customers`: the latest contact first, page by page. `q` — a part of a name, of
 * the Instagram username or of a tag; only digits (as a number is written) — of a number. `manager`
 * — the holder of the customer (stage 10, part 57); `none` — the customers nobody holds.
 */
export const CustomersQuerySchema = z.object({
  // A search of spaces alone is no search: the whole list, not a refusal.
  q: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    lineOf(CUSTOMERS_SEARCH_MAX).optional(),
  ),
  source: z.enum(CUSTOMER_SOURCES).optional(),
  tag: CustomerTagSchema.optional(),
  manager: z.union([z.literal('none'), z.uuid().transform((id) => id.toLowerCase())]).optional(),
  openDeal: z.enum(CUSTOMER_OPEN_DEAL_FILTERS).optional(),
  /** `yes` — the archive only; otherwise the archived customers are left out. */
  archived: z.enum(['yes']).optional(),
  before: ErrorLogCursorSchema.optional(),
});
export type CustomersQuery = z.infer<typeof CustomersQuerySchema>;

/** The open deal of a customer in the list, shortly; `assignedManager` — the customer's holder. */
export const CustomerOpenDealSchema = z.object({
  id: z.uuid(),
  stage: z.enum(DEAL_ALL_STAGES),
  assignedManager: ManagerRefSchema.nullable(),
});

/** A customer as the list of the «Клиенты» section shows it. */
export const CustomerListItemSchema = z.object({
  customer: DealCustomerSchema,
  instagram: z.string().nullable(),
  source: z.enum(CUSTOMER_SOURCES).nullable(),
  tags: z.array(z.string()),
  /** The customer's latest message in any channel; when there is none, when they were added. */
  lastContactAt: Iso,
  /** The holder of the customer (stage 10, part 57); null — nobody. */
  assignedManager: ManagerRefSchema.nullable(),
  openDeal: CustomerOpenDealSchema.nullable(),
  /** In the archive since then; null — not archived. */
  archivedAt: Iso.nullable(),
  createdAt: Iso,
});
export type CustomerListItem = z.infer<typeof CustomerListItemSchema>;

/** Response of `GET /api/customers`. */
export const CustomersResponseSchema = z.object({
  customers: z.array(CustomerListItemSchema),
  /** Pass as `before` for the next page; null when there is none. */
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type CustomersResponse = z.infer<typeof CustomersResponseSchema>;

/** By what an existing customer was found instead of adding one. */
export const CUSTOMER_MATCHES = ['phone', 'instagram'] as const;
export type CustomerMatch = (typeof CUSTOMER_MATCHES)[number];

/**
 * Response of `POST /api/customers`: `created` — added (201); otherwise (200) the customer who has
 * this number or username already, and by which of the two (`matchedBy`).
 */
export const CustomerCreateResponseSchema = z.object({
  created: z.boolean(),
  matchedBy: z.enum(CUSTOMER_MATCHES).nullable(),
  customer: CustomerListItemSchema,
});
export type CustomerCreateResponse = z.infer<typeof CustomerCreateResponseSchema>;

/** Numbers of one customer (stage 10, part 46): the first is `phone`, the rest `extraPhones`. */
export const CUSTOMER_PHONES_MAX = 5;
export const CUSTOMER_EMAIL_MAX = 200;
export const CUSTOMER_CITY_MAX = 100;
/** The earliest year of a birthday a manager writes. */
export const CUSTOMER_BIRTH_YEAR_MIN = 1900;

/** The numbers as typed, in the stored form, the repeats gone; the first is the main one. */
const PhoneListSchema = z
  .array(PhoneInputSchema)
  .transform((phones) => [...new Set(phones)])
  .refine((phones) => phones.length <= CUSTOMER_PHONES_MAX, {
    message: `No more than ${CUSTOMER_PHONES_MAX} numbers`,
  });

/** An e-mail: one word with `@`, lower case, as the database checks it. */
const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(CUSTOMER_EMAIL_MAX)
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, { message: 'Not an e-mail' });

/** A birthday: a real day between 1900 and today. */
const BirthdaySchema = z.iso
  .date()
  .refine(
    (date) =>
      Number(date.slice(0, 4)) >= CUSTOMER_BIRTH_YEAR_MIN &&
      date <= new Date().toISOString().slice(0, 10),
    { message: 'The birthday is out of range' },
  );

/**
 * Body of `PATCH /api/customers/:id`: what a manager changes in place — the name (`manualName`;
 * null takes it away), the numbers as a whole (the first is the main one; an empty list takes them
 * all away), the Instagram username, the e-mail, the birthday, the city (null takes each away), the
 * tags as a whole, the source and the words about it, «AI не отвечает этому клиенту» (stage 10,
 * part 20), the archive (stage 10, part 46: true puts the customer there, false brings them back).
 * At least one field; each change goes into the history of the customer.
 */
export const CustomerUpdateSchema = z
  .strictObject({
    name: lineOf(CUSTOMER_NAME_MAX).nullable().optional(),
    phones: PhoneListSchema.optional(),
    instagram: InstagramInputSchema.nullable().optional(),
    email: EmailSchema.nullable().optional(),
    birthday: BirthdaySchema.nullable().optional(),
    city: lineOf(CUSTOMER_CITY_MAX).nullable().optional(),
    tags: TagListSchema.optional(),
    source: z.enum(CUSTOMER_SOURCES).nullable().optional(),
    sourceNote: SourceNoteSchema.nullable().optional(),
    aiOff: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .refine((update) => Object.values(update).some((value) => value !== undefined), {
    message: 'Nothing to change',
  });
export type CustomerUpdate = z.infer<typeof CustomerUpdateSchema>;
export type CustomerUpdateInput = z.input<typeof CustomerUpdateSchema>;

/** What the history of a customer records (the API's table's own list; a test checks). */
export const CUSTOMER_CHANGE_FIELDS = [
  'created',
  'name',
  'phones',
  'instagram',
  'email',
  'birthday',
  'city',
  'source',
  'sourceNote',
  'tags',
  'note',
  'archived',
  'aiOff',
  'manager',
  // «Не клиент» (stage 10, part 106): the kind before and after; null — a customer.
  'notCustomer',
] as const;
export type CustomerChangeField = (typeof CUSTOMER_CHANGE_FIELDS)[number];

/** The latest entries of the history the card shows. */
export const CUSTOMER_CHANGES_MAX = 100;

/**
 * One entry of the history: who (null — the system, or a manager since deleted), when, what, the
 * value before and after as text (null — none). The numbers and the tags are joined by `, `; the
 * source is its code; the archive and the mark of the AI are `true` or `false`.
 */
export const CustomerChangeViewSchema = z.object({
  id: z.uuid(),
  at: Iso,
  manager: ManagerRefSchema.nullable(),
  field: z.enum(CUSTOMER_CHANGE_FIELDS),
  before: z.string().nullable(),
  after: z.string().nullable(),
});
export type CustomerChangeView = z.infer<typeof CustomerChangeViewSchema>;

/** Body of `PATCH /api/notes/:id`: the new text of a note (its author or an administrator). */
export const NoteUpdateSchema = z.strictObject({
  text: z
    .string()
    .trim()
    .min(1)
    .max(CUSTOMER_NOTE_MAX)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' }),
});
export type NoteUpdate = z.infer<typeof NoteUpdateSchema>;

/**
 * Response of `GET /api/customers/:id`. The card of an erased customer has the accounts only
 * (the spec of the CRM, section 11.1): no name, no number, no tags, no notes, no note about the
 * source; the source itself is a category and stays.
 */
export const CustomerCardSchema = z.object({
  customer: DealCustomerSchema,
  /** Every number, the main one first (stage 10, part 46). */
  phones: z.array(z.string()),
  /** The username a manager wrote, else the one Instagram gave. */
  instagram: z.string().nullable(),
  email: z.string().nullable(),
  birthday: z.iso.date().nullable(),
  city: z.string().nullable(),
  /** In the archive since then; null — not archived. */
  archivedAt: Iso.nullable(),
  /** The latest CUSTOMER_CHANGES_MAX entries of the history, newest first. */
  changes: z.array(CustomerChangeViewSchema),
  source: z.enum(CUSTOMER_SOURCES).nullable(),
  sourceNote: z.string().nullable(),
  /**
   * «AI не отвечает этому клиенту» (stage 10, part 20): every conversation of the customer is the
   * managers'.
   */
  aiOff: z.boolean(),
  /**
   * «Не клиент» (stage 10, part 106): out of the CRM and «Аналитика», the bot does not answer; null
   * — a customer. Absent from an API before the part.
   */
  notCustomer: NotCustomerViewSchema.nullable().optional(),
  /** The holder of the customer (stage 10, part 57): one for all their conversations, leads, deals. */
  assignedManager: ManagerRefSchema.nullable(),
  tags: z.array(z.string()),
  /** The latest DEAL_NOTES_MAX notes, newest first. */
  notes: z.array(DealNoteViewSchema),
  conversations: z.array(CustomerConversationSchema),
  /** Newest first. */
  deals: z.array(CustomerDealSchema),
  createdAt: Iso,
});
export type CustomerCard = z.infer<typeof CustomerCardSchema>;

/*
 * The holder of a customer — «Ответственный» (stage 10, part 57; task 10): one for every
 * conversation, lead and deal of the customer. Nobody is chosen automatically: a manager or an
 * administrator takes the customer («Взять себе») or changes the holder anywhere.
 */

/**
 * Body of `PUT /api/customers/:id/manager`: the new holder (null — nobody). `expected` — the holder
 * the manager saw (null — nobody): given, the change is made only while the customer still has
 * that one — two pressing «Взять себе» at once, the first takes the customer, the second is told
 * who (`held`).
 */
export const CustomerHolderChangeSchema = z.strictObject({
  managerId: z
    .uuid()
    .transform((id) => id.toLowerCase())
    .nullable(),
  expected: z
    .uuid()
    .transform((id) => id.toLowerCase())
    .nullable()
    .optional(),
});
export type CustomerHolderChange = z.infer<typeof CustomerHolderChangeSchema>;
export type CustomerHolderChangeInput = z.input<typeof CustomerHolderChangeSchema>;

/** `changed`; `unchanged` — it was so; `held` — another holder than the one expected, kept. */
export const CUSTOMER_HOLDER_OUTCOMES = ['changed', 'unchanged', 'held'] as const;
export type CustomerHolderOutcome = (typeof CUSTOMER_HOLDER_OUTCOMES)[number];

/** Response of `PUT /api/customers/:id/manager`: what it did and the holder now. */
export const CustomerHolderResponseSchema = z.object({
  outcome: z.enum(CUSTOMER_HOLDER_OUTCOMES),
  holder: ManagerRefSchema.nullable(),
});
export type CustomerHolderResponse = z.infer<typeof CustomerHolderResponseSchema>;

/** Why a customer nobody holds waits for a manager: a lead in work, a conversation of a manager. */
export const UNHELD_REASONS = ['lead', 'handoff'] as const;
export type UnheldReason = (typeof UNHELD_REASONS)[number];

/** How long a customer with a lead may wait for a holder, in the hours of work (task 5: 15 minutes). */
export const UNHELD_LEAD_MINUTES = 15;
/** The longest list «Без ответственного». */
export const UNHELD_MAX = 200;

/** A customer nobody holds who waits for a manager. */
export const UnheldCustomerSchema = z.object({
  customer: DealCustomerSchema,
  reason: z.enum(UNHELD_REASONS),
  /** Since when: the oldest lead in work, else the oldest conversation handed to a manager. */
  since: Iso,
  /** The conversation to open; null — the customer has none. */
  conversationId: z.uuid().nullable(),
  /** The open deal; null — none. */
  dealId: z.uuid().nullable(),
  /** A lead waits longer than UNHELD_LEAD_MINUTES of the hours of work. */
  overdue: z.boolean(),
});
export type UnheldCustomer = z.infer<typeof UnheldCustomerSchema>;

/** Response of `GET /api/customers/unheld`: the oldest first, at most UNHELD_MAX; the counts of all. */
export const UnheldCustomersResponseSchema = z.object({
  customers: z.array(UnheldCustomerSchema),
  count: z.int().min(0),
  overdue: z.int().min(0),
});
export type UnheldCustomersResponse = z.infer<typeof UnheldCustomersResponseSchema>;

export const CustomerErrorCode = {
  /** 404: no such customer. */
  notFound: 'CUSTOMER_NOT_FOUND',
  /** 409: another customer has this number or Instagram username (stage 10, part 46). */
  contactTaken: 'CUSTOMER_CONTACT_TAKEN',
  /** 422: the holder named is not an active manager (stage 10, part 57). */
  managerUnknown: 'CUSTOMER_MANAGER_UNKNOWN',
  /**
   * 409: «Не клиент» is refused while the contact has a booking or money (stage 10, part 106): an
   * open deal at «Бронь», «Оплата», «В поездке», a paid lead of it, a booked lead.
   */
  notCustomerBooked: 'CUSTOMER_NOT_CUSTOMER_BOOKED',
} as const;
