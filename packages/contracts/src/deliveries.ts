import * as z from 'zod';
import { MESSAGE_AUTHORS } from './conversations.js';
import { ERROR_LOG_MAX_PAGE_SIZE, ERROR_LOG_PAGE_SIZE, ErrorLogCursorSchema } from './error-log.js';

/*
 * The failures of message delivery in the «Ошибки» section (spec, sections 8 «Общее» and 9; stage
 * 3, part 6): outgoing messages the channel did not take — refused, the retries spent, the outcome
 * unknown, the contact taken off the allow-list. Administrators only. The text of a message is
 * never here: the conversation shows it.
 */

/** Query of `GET /api/errors/deliveries`: newest first. */
export const DeliveryFailuresQuerySchema = z.object({
  before: ErrorLogCursorSchema.optional(),
  limit: z.coerce.number().int().min(1).max(ERROR_LOG_MAX_PAGE_SIZE).default(ERROR_LOG_PAGE_SIZE),
});
export type DeliveryFailuresQuery = z.infer<typeof DeliveryFailuresQuerySchema>;

/** One message that did not go out. */
export const DeliveryFailureSchema = z.object({
  messageId: z.uuid(),
  conversationId: z.uuid(),
  customer: z.object({ name: z.string().nullable(), phone: z.string().nullable() }),
  /** Who wrote it: the AI, or a manager (`managerName`: in the panel; null: from the phone). */
  author: z.enum(MESSAGE_AUTHORS),
  managerName: z.string().nullable(),
  /** Why it did not go, in the channel's words; never the customer's data. */
  error: z.string().nullable(),
  /** When it was to go. */
  occurredAt: z.iso.datetime({ offset: true }),
});
export type DeliveryFailure = z.infer<typeof DeliveryFailureSchema>;

/** Response of `GET /api/errors/deliveries`. */
export const DeliveryFailuresResponseSchema = z.object({
  failures: z.array(DeliveryFailureSchema),
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type DeliveryFailuresResponse = z.infer<typeof DeliveryFailuresResponseSchema>;
