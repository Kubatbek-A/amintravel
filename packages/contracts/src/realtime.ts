import * as z from 'zod';
import { MESSAGE_AUTHORS } from './conversations.js';
import { HANDOFF_REASONS } from './leads.js';

/*
 * The live updates of the admin panel (spec, section 9 «WebSocket»; stage 3, part 6): one
 * WebSocket per tab at REALTIME_PATH, opened with the session cookie from the panel's own origin.
 * An event says what changed by ids only — never a number, a name or a text: the panel reads the
 * rows through the API, which checks the session and the role as for any request. Nothing goes from
 * the panel to the server over it.
 */

/** Where the panel opens its WebSocket (same origin as the panel). */
export const REALTIME_PATH = '/api/events';

/**
 * Close codes the server uses beyond the standard ones: the session is gone (signed out, expired,
 * switched off) — sign in again; the manager must change the password first; too many tabs of one
 * manager. The panel does not reconnect after these.
 */
export const RealtimeCloseCode = {
  sessionEnded: 4401,
  passwordChangeRequired: 4403,
  tooManyConnections: 4429,
} as const;

const MessageEvent = <T extends 'message.created' | 'message.updated' | 'message.status'>(
  type: T,
) =>
  z.object({
    type: z.literal(type),
    conversationId: z.uuid(),
    messageId: z.uuid(),
    /** Who wrote the message: the panel tells a manager of a new message of a customer. */
    author: z.enum(MESSAGE_AUTHORS),
  });

/** A lead by hand (stage 10, part 46) has no conversation: null. */
const LeadEvent = <T extends 'lead.created' | 'lead.updated'>(type: T) =>
  z.object({ type: z.literal(type), leadId: z.uuid(), conversationId: z.uuid().nullable() });

/**
 * - `conversation.updated` — the conversation changed (a new message, its mode, status, unread
 *   count, assignment, mark);
 * - `message.created`, `message.updated` (text, deletion, reaction, file, hold), `message.status`;
 * - `channel.status` — what the alerts show changed (the session, a restriction, held messages);
 * - `lead.created`, `lead.updated` (its status, its fields, a comment) — a lead of the conversation
 *   (stage 4, part 3);
 * - `conversation.handoff` — the AI handed the conversation to a manager, and why: the panel tells
 *   the managers (stage 4, part 5);
 * - `system.alerts` — an alert of the platform opened, closed or changed its code (stage 6, part
 *   2): administrators only;
 * - `deal.created`, `deal.updated` — a deal changed, `customer.updated` — the notes or the tags of
 *   a customer changed (stage 8, part 1);
 * - `resync` — the server may have missed changes (its connection to the database was lost): the
 *   panel reads everything again, as after a reconnection of its own.
 */
export const RealtimeEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('conversation.updated'), conversationId: z.uuid() }),
  MessageEvent('message.created'),
  MessageEvent('message.updated'),
  MessageEvent('message.status'),
  z.object({ type: z.literal('channel.status'), channel: z.literal('whatsapp') }),
  LeadEvent('lead.created'),
  LeadEvent('lead.updated'),
  z.object({
    type: z.literal('conversation.handoff'),
    conversationId: z.uuid(),
    reason: z.enum(HANDOFF_REASONS),
  }),
  z.object({ type: z.literal('system.alerts') }),
  z.object({ type: z.literal('deal.created'), dealId: z.uuid(), customerId: z.uuid() }),
  z.object({ type: z.literal('deal.updated'), dealId: z.uuid(), customerId: z.uuid() }),
  z.object({ type: z.literal('customer.updated'), customerId: z.uuid() }),
  z.object({ type: z.literal('resync') }),
]);
export type RealtimeEvent = z.infer<typeof RealtimeEventSchema>;
