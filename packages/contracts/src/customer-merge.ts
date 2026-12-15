import * as z from 'zod';
import { CONVERSATION_CHANNELS } from './conversations.js';
import { DEAL_ALL_STAGES, DEALS_SEARCH_MAX, DealCustomerSchema } from './deals.js';

/*
 * The merge of two records of one person (stage 8, part 9; the spec of the CRM, section 11.3). It
 * cannot be undone: the panel says what will happen and the word below is asked for by the server
 * too. Nothing here goes to the log.
 */

/** The word that confirms a merge. */
export const CUSTOMER_MERGE_WORD = 'объединить';

/** How many customers the search of the merge offers. */
export const CUSTOMER_MERGE_CANDIDATES = 10;

/** Body of `POST /api/customers/:id/merge`: `:id` stays, `otherId` goes. */
export const CustomerMergeRequestSchema = z.object({
  otherId: z.uuid().transform((id) => id.toLowerCase()),
  confirm: z.string().refine((typed) => typed.trim().toLowerCase() === CUSTOMER_MERGE_WORD, {
    message: `Type «${CUSTOMER_MERGE_WORD}» to confirm`,
  }),
});
export type CustomerMergeRequest = z.infer<typeof CustomerMergeRequestSchema>;

/** Response of the merge. A repeat answers the customer that stayed, with `alreadyMerged`. */
export const CustomerMergeResponseSchema = z.object({
  customerId: z.uuid(),
  alreadyMerged: z.boolean(),
});
export type CustomerMergeResponse = z.infer<typeof CustomerMergeResponseSchema>;

/**
 * Why two customers are not merged: the same record, an erased one, a channel both have, two
 * different numbers, more tags together than a customer can have, a turn of the AI under way on a
 * conversation of the record that goes.
 */
export const CUSTOMER_MERGE_REFUSALS = [
  'same',
  'erased',
  'channel',
  'phone',
  'tags',
  'busy',
] as const;
export type CustomerMergeRefusal = (typeof CUSTOMER_MERGE_REFUSALS)[number];

/** By the refusal: 400 for `same`, 409 for the rest. */
export const CustomerMergeErrorCode = {
  same: 'CUSTOMER_MERGE_SAME',
  erased: 'CUSTOMER_MERGE_ERASED',
  channel: 'CUSTOMER_MERGE_CHANNEL',
  phone: 'CUSTOMER_MERGE_PHONE',
  tags: 'CUSTOMER_MERGE_TAGS',
  busy: 'CUSTOMER_MERGE_BUSY',
} as const satisfies Record<CustomerMergeRefusal, string>;

/** Query of `GET /api/customers/:id/merge-preview`. */
export const CustomerMergePreviewQuerySchema = z.object({
  otherId: z.uuid().transform((id) => id.toLowerCase()),
});
export type CustomerMergePreviewQuery = z.infer<typeof CustomerMergePreviewQuerySchema>;

/** One of the two customers as the window of the merge shows them. */
const MergePartySchema = z.object({
  customer: DealCustomerSchema,
  channels: z.array(z.enum(CONVERSATION_CHANNELS)),
  conversations: z.number().int(),
  leads: z.number().int(),
  deals: z.number().int(),
  notes: z.number().int(),
  tags: z.number().int(),
});

/** Which deal stays when both customers have an open one. */
const MergeOpenDealsSchema = z.object({
  keptId: z.uuid(),
  keptStage: z.enum(DEAL_ALL_STAGES),
  closedId: z.uuid(),
  closedStage: z.enum(DEAL_ALL_STAGES),
});

/** Response of the preview: what the merge would do now. */
export const CustomerMergePreviewSchema = z.object({
  survivor: MergePartySchema,
  other: MergePartySchema,
  refusal: z.enum(CUSTOMER_MERGE_REFUSALS).nullable(),
  tagsAfter: z.number().int(),
  openDeals: MergeOpenDealsSchema.nullable(),
  /**
   * One of the two is marked «Не клиент» and the other is not (stage 10, part 106): the record that
   * stays is a customer, the mark goes. Absent from an API before the part.
   */
  notCustomerDropped: z.boolean().optional(),
});
export type CustomerMergePreview = z.infer<typeof CustomerMergePreviewSchema>;

/** Query of `GET /api/customers/:id/merge-candidates`: part of a name or of a number. */
export const CustomerMergeCandidatesQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2)
    .max(DEALS_SEARCH_MAX)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' }),
});
export type CustomerMergeCandidatesQuery = z.infer<typeof CustomerMergeCandidatesQuerySchema>;

/** Response of the search: never the erased, never the customer itself. */
export const CustomerMergeCandidatesSchema = z.object({
  items: z.array(
    z.object({
      customer: DealCustomerSchema,
      channels: z.array(z.enum(CONVERSATION_CHANNELS)),
    }),
  ),
});
export type CustomerMergeCandidates = z.infer<typeof CustomerMergeCandidatesSchema>;
