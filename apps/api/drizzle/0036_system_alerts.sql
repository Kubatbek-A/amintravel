-- drizzle-kit (`db:generate --name system_alerts`) by schema.ts, then made safe to run again by
-- hand (stage 6, part 2), as every migration after 0026: the table and its indexes are made only
-- when missing, the function and the trigger of the live updates are replaced.
--
-- `system_alerts`: the alerts of the platform (`system.watch`, once a minute): a row per alert from
-- its opening to its end, one open row of a kind at most; the closed ones are the history. A kind,
-- a code, a number and times — nothing of a customer.
CREATE TABLE IF NOT EXISTS "system_alerts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"code" text,
	"value" integer,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "system_alerts_kind_check" CHECK ("system_alerts"."kind" in ('whatsapp_down', 'whatsapp_unpaired', 'whatsapp_restricted', 'openai_quota', 'openai_key', 'ai_budget', 'ai_failing', 'supplier_auth', 'catalog_stale', 'queue_stuck', 'dead_letter', 'delivery_failed', 'lost_messages', 'disk_low', 'backup_stale', 'backup_check_stale', 'public_down', 'probe')),
	CONSTRAINT "system_alerts_status_check" CHECK ("system_alerts"."status" in ('open', 'resolved')),
	CONSTRAINT "system_alerts_code_check" CHECK ("system_alerts"."code" ~ '^[a-z0-9_.:+-]{1,64}$'),
	CONSTRAINT "system_alerts_resolved_at_check" CHECK (("system_alerts"."status" = 'open') = ("system_alerts"."resolved_at" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "system_alerts_kind_open_key" ON "system_alerts" USING btree ("kind") WHERE "system_alerts"."status" = 'open';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "system_alerts_opened_at_idx" ON "system_alerts" USING btree ("opened_at");--> statement-breakpoint
-- The live updates (migration 0018): an alert opened or closed, or its code changed, is announced
-- to the open panels (`system.alerts`, administrators only); a look that found it again (its
-- `last_seen_at` and `value`, every minute) is not.
CREATE OR REPLACE FUNCTION notify_system_alert_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (OLD.status, OLD.code) IS NOT DISTINCT FROM (NEW.status, NEW.code) THEN
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify('amin_changes', json_build_object('type', 'system.alerts')::text);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS system_alerts_notify_change ON system_alerts;--> statement-breakpoint
CREATE TRIGGER system_alerts_notify_change
AFTER INSERT OR UPDATE ON system_alerts
FOR EACH ROW
EXECUTE FUNCTION notify_system_alert_change();
