import * as z from 'zod';
import {
  CONVERSATION_CHANNELS,
  CONVERSATION_MODES,
  CONVERSATION_STATUSES,
} from './conversations.js';
import { CUSTOMER_NAME_MAX } from './conversations.js';
import { ErrorLogCursorSchema } from './error-log.js';
import { normalizePhoneNumber } from './phone-numbers.js';
import {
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

/**
 * Body of `PATCH /api/customers/:id`: the whole list of tags, the source, the note about it; null
 * takes the source or the note away; «AI не отвечает этому клиенту» on or off (stage 10, part 20).
 * The name is `PUT /customers/:id/name`. At least one field.
 */
export const CustomerUpdateSchema = z
  .strictObject({
    tags: TagListSchema.optional(),
    source: z.enum(CUSTOMER_SOURCES).nullable().optional(),
    sourceNote: SourceNoteSchema.nullable().optional(),
    aiOff: z.boolean().optional(),
  })
  .refine((update) => Object.values(update).some((value) => value !== undefined), {
    message: 'Nothing to change',
  });
export type CustomerUpdate = z.infer<typeof CustomerUpdateSchema>;

/** A conversation on the card of a customer. */
export const CustomerConversationSchema = z.object({
  id: z.uuid(),
  channel: z.enum(CONVERSATION_CHANNELS),
  status: z.enum(CONVERSATION_STATUSES),
  mode: z.enum(CONVERSATION_MODES),
  lastMessageAt: Iso.nullable(),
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

/**
 * Response of `GET /api/customers/:id`. The card of an erased customer has the accounts only
 * (the spec of the CRM, section 11.1): no name, no number, no tags, no notes, no note about the
 * source; the source itself is a category and stays.
 */
export const CustomerCardSchema = z.object({
  customer: DealCustomerSchema,
  source: z.enum(CUSTOMER_SOURCES).nullable(),
  sourceNote: z.string().nullable(),
  /**
   * «AI не отвечает этому клиенту» (stage 10, part 20): every conversation of the customer is the
   * managers'.
   */
  aiOff: z.boolean(),
  tags: z.array(z.string()),
  /** The latest DEAL_NOTES_MAX notes, newest first. */
  notes: z.array(DealNoteViewSchema),
  conversations: z.array(CustomerConversationSchema),
  /** Newest first. */
  deals: z.array(CustomerDealSchema),
  createdAt: Iso,
});
export type CustomerCard = z.infer<typeof CustomerCardSchema>;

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
 * — the manager of the customer's open deal.
 */
export const CustomersQuerySchema = z.object({
  q: lineOf(CUSTOMERS_SEARCH_MAX).optional(),
  source: z.enum(CUSTOMER_SOURCES).optional(),
  tag: CustomerTagSchema.optional(),
  manager: z
    .uuid()
    .transform((id) => id.toLowerCase())
    .optional(),
  openDeal: z.enum(CUSTOMER_OPEN_DEAL_FILTERS).optional(),
  before: ErrorLogCursorSchema.optional(),
});
export type CustomersQuery = z.infer<typeof CustomersQuerySchema>;

/** The open deal of a customer in the list, shortly. */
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
  openDeal: CustomerOpenDealSchema.nullable(),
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

export const CustomerErrorCode = {
  /** 404: no such customer. */
  notFound: 'CUSTOMER_NOT_FOUND',
} as const;
