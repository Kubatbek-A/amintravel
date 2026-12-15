-- By hand from what drizzle-kit generated (`generate --name follow_ups` in a copy of the folder of
-- the migrations, as the plan of the part tells why), made safe to run again (stage 10, part 107 —
-- the owner: «что у нас происходит с клиентами которые говорят я подумаю, или перестают отвечать
-- … мне бы добавить календарь»): the follow-ups of the customers (`follow_ups`) and their history
-- (`follow_up_events`). The reminders of the deals of part 46 (`deals.reminder_on`, `reminder_text`)
-- come over as a manager's follow-ups: an open deal's open, a closed deal's done by its close. The
-- columns stay: the release before writes them while the new one comes, and reads none of this.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "follow_ups" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"deal_id" uuid,
	"due_on" date NOT NULL,
	"due_time" text,
	"reason" text NOT NULL,
	"approx" boolean DEFAULT false NOT NULL,
	"note" text,
	"author" text NOT NULL,
	"created_by" uuid,
	"assignee_id" uuid,
	"since_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone,
	"outcome" text,
	"done_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follow_ups_reason_check" CHECK ("follow_ups"."reason" in ('thinking', 'will_write', 'silent', 'manager')),
	CONSTRAINT "follow_ups_author_check" CHECK ("follow_ups"."author" in ('bot', 'manager')),
	CONSTRAINT "follow_ups_outcome_check" CHECK ("follow_ups"."outcome" in ('done', 'wrote', 'answered', 'not_relevant', 'customer_wrote', 'deal_closed')),
	CONSTRAINT "follow_ups_done_check" CHECK (("follow_ups"."done_at" is null) = ("follow_ups"."outcome" is null) and ("follow_ups"."done_by" is null or "follow_ups"."done_at" is not null)),
	CONSTRAINT "follow_ups_note_check" CHECK (char_length("follow_ups"."note") between 1 and 300),
	CONSTRAINT "follow_ups_due_time_check" CHECK ("follow_ups"."due_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "follow_up_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"follow_up_id" uuid,
	"customer_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"actor" text NOT NULL,
	"manager_id" uuid,
	"reason" text,
	"due_on" date,
	"from_due_on" date,
	"outcome" text,
	CONSTRAINT "follow_up_events_kind_check" CHECK ("follow_up_events"."kind" in ('created', 'changed', 'done', 'deleted')),
	CONSTRAINT "follow_up_events_actor_check" CHECK ("follow_up_events"."actor" in ('bot', 'manager', 'system')),
	CONSTRAINT "follow_up_events_reason_check" CHECK ("follow_up_events"."reason" in ('thinking', 'will_write', 'silent', 'manager')),
	CONSTRAINT "follow_up_events_outcome_check" CHECK ("follow_up_events"."outcome" in ('done', 'wrote', 'answered', 'not_relevant', 'customer_wrote', 'deal_closed'))
);--> statement-breakpoint
ALTER TABLE "follow_ups" DROP CONSTRAINT IF EXISTS "follow_ups_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" DROP CONSTRAINT IF EXISTS "follow_ups_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" DROP CONSTRAINT IF EXISTS "follow_ups_created_by_managers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_created_by_managers_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" DROP CONSTRAINT IF EXISTS "follow_ups_assignee_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_assignee_id_managers_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" DROP CONSTRAINT IF EXISTS "follow_ups_done_by_managers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_done_by_managers_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_events" DROP CONSTRAINT IF EXISTS "follow_up_events_follow_up_id_follow_ups_id_fk";--> statement-breakpoint
ALTER TABLE "follow_up_events" ADD CONSTRAINT "follow_up_events_follow_up_id_follow_ups_id_fk" FOREIGN KEY ("follow_up_id") REFERENCES "public"."follow_ups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_events" DROP CONSTRAINT IF EXISTS "follow_up_events_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_up_events" ADD CONSTRAINT "follow_up_events_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_events" DROP CONSTRAINT IF EXISTS "follow_up_events_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_up_events" ADD CONSTRAINT "follow_up_events_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_ups_open_due_idx" ON "follow_ups" USING btree ("due_on","id") WHERE "follow_ups"."done_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_ups_open_customer_idx" ON "follow_ups" USING btree ("customer_id") WHERE "follow_ups"."done_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_ups_customer_id_idx" ON "follow_ups" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_ups_deal_id_idx" ON "follow_ups" USING btree ("deal_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_ups_done_idx" ON "follow_ups" USING btree ("done_at","id") WHERE "follow_ups"."done_at" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_up_events_customer_id_idx" ON "follow_up_events" USING btree ("customer_id","at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_up_events_follow_up_id_idx" ON "follow_up_events" USING btree ("follow_up_id");--> statement-breakpoint
-- The reminders of the deals: a manager's follow-ups, by the time the manager last touched the deal
-- (when the reminder was set is not kept). A closed deal's is done by its close. Once: a run again
-- finds the follow-up of the deal on that day.
WITH moved AS (
  INSERT INTO "follow_ups" ("customer_id", "deal_id", "due_on", "reason", "note", "author",
    "since_at", "done_at", "outcome", "created_at")
  SELECT d.customer_id, d.id, d.reminder_on, 'manager', d.reminder_text, 'manager', d.touched_at,
    CASE WHEN d.stage IN ('returned', 'lost') THEN coalesce(d.closed_at, now()) END,
    CASE WHEN d.stage IN ('returned', 'lost') THEN 'deal_closed' END,
    d.touched_at
  FROM "deals" d
  WHERE d.reminder_on IS NOT NULL AND d.reminder_text IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM "follow_ups" f
      WHERE f.deal_id = d.id AND f.reason = 'manager' AND f.due_on = d.reminder_on
    )
  RETURNING "id", "customer_id", "due_on", "done_at"
)
INSERT INTO "follow_up_events" ("follow_up_id", "customer_id", "at", "kind", "actor", "reason",
  "due_on", "outcome")
SELECT id, customer_id, now(), 'created', 'system', 'manager', due_on, NULL FROM moved
UNION ALL
SELECT id, customer_id, done_at, 'done', 'system', 'manager', due_on, 'deal_closed' FROM moved
WHERE done_at IS NOT NULL;--> statement-breakpoint
CREATE OR REPLACE TRIGGER follow_ups_set_updated_at BEFORE UPDATE ON "follow_ups" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
-- A change of a follow-up tells the panels of its customer (0046): the calendar, the card, the queue.
CREATE OR REPLACE TRIGGER follow_ups_notify_change AFTER INSERT OR UPDATE OR DELETE ON "follow_ups" FOR EACH ROW EXECUTE FUNCTION notify_customer_change();
