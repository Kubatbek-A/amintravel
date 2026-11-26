-- drizzle-kit (`db:generate --name message_deferral`) by schema.ts, then made safe to run again
-- (stage 10, part 36): the AI's reply a message goes with (`part_of`: the parts of its list and
-- its photos are one message of the limit of a contact in an hour with it), when a message that
-- waits for that limit may go (`deferred_until`, shown in the panel), and why a message was
-- cancelled (`cancel_reason`: `stale`). The panel is told of a change of `deferred_until` too: the
-- function of the trigger of migration 0018, with the field in the list of `message.updated`.
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "part_of" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "deferred_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "messages" DROP CONSTRAINT IF EXISTS "messages_cancel_reason_check";--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_cancel_reason_check" CHECK ("messages"."cancel_reason" in ('stale'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_message_change() RETURNS trigger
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
           OLD.error, OLD.transcript, OLD.deferred_until)
        IS DISTINCT FROM (NEW.text, NEW.edited_at, NEW.deleted_at, NEW.reaction, NEW.held_at,
           NEW.occurred_at, NEW.error, NEW.transcript, NEW.deferred_until) THEN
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
