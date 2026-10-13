ALTER TABLE "messages" DROP CONSTRAINT "messages_direction_status_check";--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_direction_status_check" CHECK (("messages"."direction" = 'in' or "messages"."author" = 'system') = ("messages"."status" = 'received'));--> statement-breakpoint
-- Written by hand below drizzle-kit's statements (it models neither functions nor triggers): a lead
-- is announced on `amin_changes` (migration 0018) when its transaction commits, whichever process
-- wrote it — `lead.created` when it is stored, `lead.updated` when it changes or its history gets
-- a status or a comment (`lead_events`; the event of its creation is announced by the lead itself)
-- — by its id and its conversation's only: never a name, a phone or a price (stage 4, part 3).
CREATE FUNCTION notify_lead_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD IS NOT DISTINCT FROM NEW THEN
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object(
      'type', CASE WHEN TG_OP = 'INSERT' THEN 'lead.created' ELSE 'lead.updated' END,
      'leadId', NEW.id,
      'conversationId', NEW.conversation_id
    )::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION notify_lead_event() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  owner uuid;
BEGIN
  IF NEW.from_status IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT conversation_id INTO owner FROM leads WHERE id = NEW.lead_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object('type', 'lead.updated', 'leadId', NEW.lead_id, 'conversationId', owner)::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER leads_notify_change
AFTER INSERT OR UPDATE ON leads
FOR EACH ROW
EXECUTE FUNCTION notify_lead_change();
--> statement-breakpoint
CREATE TRIGGER lead_events_notify_change
AFTER INSERT ON lead_events
FOR EACH ROW
EXECUTE FUNCTION notify_lead_event();
