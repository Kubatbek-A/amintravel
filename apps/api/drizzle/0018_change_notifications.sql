-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit does not model
-- functions or triggers. Every change of what the «Диалоги» section and the alerts of the channels
-- show is announced on the channel `amin_changes` (src/db/change-notifications.ts) when its
-- transaction commits — whichever process made it, web or worker, and whatever the path (Drizzle,
-- raw SQL, psql). The web role listens and tells the open admin panels over WebSocket (stage 3,
-- part 6). A notification names rows by their UUIDs only, never a number, a name or a text: the
-- panel reads the rows themselves through the API, which checks the session. A rolled-back
-- transaction announces nothing; one that repeats the same notification announces it once.
CREATE FUNCTION notify_conversation_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD IS NOT DISTINCT FROM NEW THEN
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object('type', 'conversation.updated', 'conversationId', NEW.id)::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- A message: `message.created` when stored, `message.status` when its status moves, and
-- `message.updated` when anything else the conversation shows changes. The columns message.send
-- keeps for itself (the lease, the time of typing, the id of the channel) announce nothing: a column
-- the panel shows that is added later must be added to this list. A message held for the channel
-- or given back changes the count of the alerts too (`channel.status`).
CREATE FUNCTION notify_message_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  kind text;
  held_changed boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    kind := 'message.created';
    held_changed := NEW.held_at IS NOT NULL;
  ELSE
    held_changed := OLD.held_at IS DISTINCT FROM NEW.held_at;
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      kind := 'message.status';
    ELSIF (OLD.text, OLD.edited_at, OLD.deleted_at, OLD.reaction, OLD.held_at, OLD.occurred_at,
           OLD.error, OLD.transcript)
        IS DISTINCT FROM (NEW.text, NEW.edited_at, NEW.deleted_at, NEW.reaction, NEW.held_at,
           NEW.occurred_at, NEW.error, NEW.transcript) THEN
      kind := 'message.updated';
    ELSE
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object(
      'type', kind,
      'conversationId', NEW.conversation_id,
      'messageId', NEW.id,
      'author', NEW.author
    )::text
  );
  IF held_changed THEN
    PERFORM pg_notify(
      'amin_changes',
      json_build_object('type', 'channel.status', 'channel', NEW.channel)::text
    );
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- A file of a message is stored or fails (media.fetch): its message changed. A file is added
-- together with its message, which already announces `message.created`.
CREATE FUNCTION notify_attachment_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  owner record;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NULL;
  END IF;
  SELECT conversation_id, author INTO owner FROM messages WHERE id = NEW.message_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object(
      'type', 'message.updated',
      'conversationId', owner.conversation_id,
      'messageId', NEW.message_id,
      'author', owner.author
    )::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- What the watchdog saw of a channel, as far as the alerts show it: the session, a restriction,
-- a restart. Its checks every minute (`checked_at`) and the reconcile's progress announce nothing.
CREATE FUNCTION notify_channel_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (OLD.session, OLD.session_since, OLD.restriction, OLD.restricted_until, OLD.restarted_at)
        IS NOT DISTINCT FROM (NEW.session, NEW.session_since, NEW.restriction,
        NEW.restricted_until, NEW.restarted_at) THEN
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object('type', 'channel.status', 'channel', NEW.channel)::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER conversations_notify_change
AFTER INSERT OR UPDATE ON conversations
FOR EACH ROW
EXECUTE FUNCTION notify_conversation_change();
--> statement-breakpoint
CREATE TRIGGER messages_notify_change
AFTER INSERT OR UPDATE ON messages
FOR EACH ROW
EXECUTE FUNCTION notify_message_change();
--> statement-breakpoint
CREATE TRIGGER attachments_notify_change
AFTER UPDATE ON attachments
FOR EACH ROW
EXECUTE FUNCTION notify_attachment_change();
--> statement-breakpoint
CREATE TRIGGER channel_watch_notify_change
AFTER INSERT OR UPDATE ON channel_watch
FOR EACH ROW
EXECUTE FUNCTION notify_channel_change();
