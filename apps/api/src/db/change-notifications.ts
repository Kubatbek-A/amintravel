import type { RealtimeEvent } from '@amin/contracts';
import { sql } from 'drizzle-orm';
import type { Tx } from './client.js';

/**
 * The channel of PostgreSQL's `LISTEN/NOTIFY` on which the database announces every change of what
 * the «Диалоги» section, the leads and the alerts of the channels show (migration 0018: triggers on
 * `conversations`, `messages`, `attachments` and `channel_watch`; migration 0024: on `leads` and
 * `lead_events`). A notification is sent when its transaction commits, by whichever process wrote,
 * and names rows by their UUIDs only: its payload is a `RealtimeEvent` of @amin/contracts. The web
 * role listens (ChangeListener) and passes the events on to the open admin panels (stage 3, part 6).
 */
export const CHANGES_CHANNEL = 'amin_changes';

/**
 * Announces an event no trigger tells — the AI handing a conversation to a manager
 * (`conversation.handoff`) — when `tx` commits; nothing when it rolls back. Ids and codes only.
 */
export async function announce(tx: Tx, event: RealtimeEvent): Promise<void> {
  await tx.execute(sql`SELECT pg_notify(${CHANGES_CHANNEL}, ${JSON.stringify(event)})`);
}
