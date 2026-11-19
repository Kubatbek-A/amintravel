import * as z from 'zod';
import {
  CONVERSATION_CHANNELS,
  CONVERSATION_MODES,
  CONVERSATION_STATUSES,
} from './conversations.js';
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

export const CustomerErrorCode = {
  /** 404: no such customer. */
  notFound: 'CUSTOMER_NOT_FOUND',
} as const;
