/**
 * The channel of PostgreSQL's `LISTEN/NOTIFY` on which the database announces every change of what
 * the «Диалоги» section and the alerts of the channels show (migration 0018: triggers on
 * `conversations`, `messages`, `attachments` and `channel_watch`). A notification is sent when its
 * transaction commits, by whichever process wrote, and names rows by their UUIDs only: its payload
 * is a `RealtimeEvent` of @amin/contracts (`conversation.updated`, `message.created`,
 * `message.updated`, `message.status`, `channel.status`). The web role listens (ChangeListener) and
 * passes the events on to the open admin panels (stage 3, part 6).
 */
export const CHANGES_CHANNEL = 'amin_changes';
