-- drizzle-kit (`db:generate --name crm_deals`) by schema.ts, then made safe to run again by hand
-- (stage 8, part 1), as every migration after 0026; the transfer and the triggers are written by
-- hand below drizzle-kit's statements.
--
-- The CRM: deals, their history, the notes and the tags of a customer, the saved filters. Only
-- additions: the release before this one works over the new schema. The tables are small, so plain
-- CREATE INDEX (CONCURRENTLY cannot run in the migrator's transaction): the coordinator counts
-- `conversations` and `leads` before the deploy.
CREATE TABLE IF NOT EXISTS "customer_notes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"deal_id" uuid,
	"manager_id" uuid,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_notes_text_check" CHECK (char_length("customer_notes"."text") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customer_tags" (
	"customer_id" uuid NOT NULL,
	"tag" text NOT NULL,
	CONSTRAINT "customer_tags_pkey" PRIMARY KEY("customer_id","tag"),
	CONSTRAINT "customer_tags_tag_check" CHECK (char_length("customer_tags"."tag") between 1 and 40 and "customer_tags"."tag" = lower("customer_tags"."tag"))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deal_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"deal_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"actor" text NOT NULL,
	"manager_id" uuid,
	"from_stage" text,
	"to_stage" text,
	"fact" text,
	"comment" text,
	CONSTRAINT "deal_events_kind_check" CHECK ("deal_events"."kind" in ('created', 'stage', 'assigned', 'details', 'lost', 'reopened', 'comment')),
	CONSTRAINT "deal_events_actor_check" CHECK ("deal_events"."actor" in ('auto', 'manager')),
	CONSTRAINT "deal_events_from_stage_check" CHECK ("deal_events"."from_stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned', 'lost')),
	CONSTRAINT "deal_events_to_stage_check" CHECK ("deal_events"."to_stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned', 'lost')),
	CONSTRAINT "deal_events_fact_check" CHECK ("deal_events"."fact" in ('customer_message', 'ai_or_manager_reply', 'offers_shown', 'offer_chosen', 'lead_created', 'lead_status', 'migration')),
	CONSTRAINT "deal_events_comment_check" CHECK (char_length("deal_events"."comment") between 1 and 2000)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"previous_deal_id" uuid,
	"stage" text NOT NULL,
	"stage_source" text DEFAULT 'auto' NOT NULL,
	"stage_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"facts_since" timestamp with time zone NOT NULL,
	"assigned_manager_id" uuid,
	"destination" text,
	"trip_from" date,
	"trip_to" date,
	"amount" numeric(12, 2),
	"currency" text,
	"details_by_manager" boolean DEFAULT false NOT NULL,
	"payment_due_on" date,
	"lost_reason" text,
	"lost_comment" text,
	"lost_from_stage" text,
	"closed_at" timestamp with time zone,
	"touched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deals_stage_check" CHECK ("deals"."stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned', 'lost')),
	CONSTRAINT "deals_stage_source_check" CHECK ("deals"."stage_source" in ('auto', 'manager')),
	CONSTRAINT "deals_destination_check" CHECK (char_length("deals"."destination") between 1 and 100),
	CONSTRAINT "deals_amount_check" CHECK (("deals"."amount" is null) = ("deals"."currency" is null) and "deals"."amount" >= 0),
	CONSTRAINT "deals_lost_check" CHECK (("deals"."stage" = 'lost') = ("deals"."lost_reason" is not null) and ("deals"."stage" = 'lost') = ("deals"."lost_from_stage" is not null) and ("deals"."lost_comment" is null or "deals"."stage" = 'lost')),
	CONSTRAINT "deals_lost_reason_check" CHECK ("deals"."lost_reason" in ('expensive', 'wrong_dates', 'competitor', 'silent', 'other', 'customer_erased', 'merged')),
	CONSTRAINT "deals_lost_from_stage_check" CHECK ("deals"."lost_from_stage" in ('new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead', 'booked', 'paid', 'in_trip', 'returned')),
	CONSTRAINT "deals_lost_comment_check" CHECK (char_length("deals"."lost_comment") between 1 and 2000),
	CONSTRAINT "deals_closed_check" CHECK (("deals"."closed_at" is not null) = ("deals"."stage" in ('returned', 'lost')))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "saved_deal_filters" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid NOT NULL,
	"name" text NOT NULL,
	"filter" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_deal_filters_name_check" CHECK (char_length("saved_deal_filters"."name") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "source" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "source_note" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "deal_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_notes" DROP CONSTRAINT IF EXISTS "customer_notes_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_notes" DROP CONSTRAINT IF EXISTS "customer_notes_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_notes" DROP CONSTRAINT IF EXISTS "customer_notes_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_tags" DROP CONSTRAINT IF EXISTS "customer_tags_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_tags" ADD CONSTRAINT "customer_tags_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_events" DROP CONSTRAINT IF EXISTS "deal_events_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "deal_events" ADD CONSTRAINT "deal_events_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_events" DROP CONSTRAINT IF EXISTS "deal_events_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "deal_events" ADD CONSTRAINT "deal_events_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_conversation_id_conversations_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_previous_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_previous_deal_id_deals_id_fk" FOREIGN KEY ("previous_deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_assigned_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_assigned_manager_id_managers_id_fk" FOREIGN KEY ("assigned_manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_deal_filters" DROP CONSTRAINT IF EXISTS "saved_deal_filters_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "saved_deal_filters" ADD CONSTRAINT "saved_deal_filters_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "leads_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_notes_customer_id_idx" ON "customer_notes" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_notes_deal_id_idx" ON "customer_notes" USING btree ("deal_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_tags_tag_idx" ON "customer_tags" USING btree ("tag");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deal_events_deal_id_idx" ON "deal_events" USING btree ("deal_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deals_open_customer_key" ON "deals" USING btree ("customer_id") WHERE "deals"."stage" not in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_open_stage_idx" ON "deals" USING btree ("stage","stage_changed_at","id") WHERE "deals"."stage" not in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_open_assigned_idx" ON "deals" USING btree ("assigned_manager_id","stage_changed_at","id") WHERE "deals"."stage" not in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_closed_idx" ON "deals" USING btree ("closed_at","id") WHERE "deals"."stage" in ('returned', 'lost');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_customer_id_idx" ON "deals" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_conversation_id_idx" ON "deals" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_payment_due_idx" ON "deals" USING btree ("payment_due_on") WHERE "deals"."stage" = 'booked';--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "saved_deal_filters_manager_id_name_key" ON "saved_deal_filters" USING btree ("manager_id","name");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversations_waiting_idx" ON "conversations" USING btree ("last_customer_message_at") WHERE "conversations"."status" = 'open' and "conversations"."mode" = 'human' and "conversations"."last_message_at" = "conversations"."last_customer_message_at";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "leads_deal_id_idx" ON "leads" USING btree ("deal_id") WHERE "leads"."deal_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "leads_unlinked_idx" ON "leads" USING btree ("created_at") WHERE "leads"."deal_id" is null;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_source_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_source_check" CHECK ("customers"."source" in ('ad', 'referral', 'instagram', 'whatsapp', 'repeat', 'other'));--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_source_note_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_source_note_check" CHECK (char_length("customers"."source_note") between 1 and 200);--> statement-breakpoint
-- The transfer (the spec of the CRM, section 13). One statement per kind of source: the deal, the
-- link of its leads, the source of its customer and its event are written together, so a run again
-- touches only customers that have no deal, and never links a later lead (that is the job's). A
-- customer with `erased_at` never gets a deal, and their leads stay without one.
--
-- The leads: one deal per customer. The main lead is the newest paid one, else the newest not
-- cancelled, else (every lead cancelled) the newest; it gives the sum, the dates and the place.
WITH ranked AS (
  SELECT
    l.id,
    l.customer_id,
    l.conversation_id,
    l.status,
    l.currency,
    l.created_at,
    l.assigned_manager_id,
    coalesce(l.price_at_recheck, l.price_at_search) AS amount,
    o.check_in,
    (o.check_in + o.nights::int) AS trip_to,
    nullif(left(btrim(o.resort_name), 100), '') AS destination,
    min(l.created_at) OVER (PARTITION BY l.customer_id) AS first_at,
    max(l.updated_at) OVER (PARTITION BY l.customer_id) AS last_updated_at,
    bool_or(l.status <> 'cancelled' AND (o.check_in + o.nights::int) >= (now() AT TIME ZONE 'Asia/Bishkek')::date) OVER (PARTITION BY l.customer_id) AS has_live,
    row_number() OVER (
      PARTITION BY l.customer_id
      ORDER BY CASE l.status WHEN 'paid' THEN 0 WHEN 'cancelled' THEN 2 ELSE 1 END, l.created_at DESC, l.id DESC
    ) AS main_rank,
    first_value(l.conversation_id) OVER (
      PARTITION BY l.customer_id ORDER BY l.created_at DESC, l.id DESC
    ) AS newest_conversation_id
  FROM leads l
  JOIN customers c ON c.id = l.customer_id
  JOIN offers o ON o.id = l.offer_id
  WHERE c.erased_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.customer_id = l.customer_id)
),
planned AS (
  SELECT
    main.*,
    main.newest_conversation_id AS deal_conversation_id,
    v.created_at AS conversation_created_at,
    v.assigned_manager_id AS conversation_manager_id,
    v.channel,
    coalesce(status_change.at, main.created_at) AS status_at,
    coalesce(last_event.at, main.last_updated_at) AS last_event_at,
    CASE
      WHEN main.status = 'cancelled' THEN 'lost'
      WHEN main.status IN ('new', 'in_progress') THEN 'lead'
      WHEN main.status = 'booked' THEN 'booked'
      WHEN main.check_in > (now() AT TIME ZONE 'Asia/Bishkek')::date THEN 'paid'
      WHEN main.trip_to >= (now() AT TIME ZONE 'Asia/Bishkek')::date THEN 'in_trip'
      WHEN main.has_live THEN 'paid'
      ELSE 'returned'
    END AS stage
  FROM ranked main
  JOIN conversations v ON v.id = main.newest_conversation_id
  LEFT JOIN LATERAL (
    SELECT max(e.created_at) AS at FROM lead_events e
    WHERE e.lead_id = main.id AND e.to_status = main.status AND e.from_status IS DISTINCT FROM e.to_status
  ) status_change ON true
  LEFT JOIN LATERAL (
    SELECT max(e.created_at) AS at FROM lead_events e
    JOIN leads x ON x.id = e.lead_id
    WHERE x.customer_id = main.customer_id
  ) last_event ON true
  WHERE main.main_rank = 1
),
timed AS (
  SELECT
    planned.*,
    CASE stage
      WHEN 'lost' THEN last_event_at
      WHEN 'returned' THEN greatest(trip_to::timestamp AT TIME ZONE 'Asia/Bishkek', first_at)
      WHEN 'in_trip' THEN greatest(check_in::timestamp AT TIME ZONE 'Asia/Bishkek', first_at)
      ELSE greatest(status_at, first_at)
    END AS moved_at
  FROM planned
),
inserted AS (
  INSERT INTO deals (
    customer_id, conversation_id, stage, stage_source, stage_changed_at, facts_since,
    assigned_manager_id, destination, trip_from, trip_to, amount, currency,
    lost_reason, lost_comment, lost_from_stage, closed_at, touched_at, created_at
  )
  SELECT
    customer_id, deal_conversation_id, stage, 'auto', moved_at, conversation_created_at,
    coalesce(assigned_manager_id, conversation_manager_id), destination, check_in, trip_to, amount, currency,
    CASE WHEN stage = 'lost' THEN 'other' END,
    CASE WHEN stage = 'lost' THEN 'Перенос: заявка была отменена' END,
    CASE WHEN stage = 'lost' THEN 'lead' END,
    CASE WHEN stage IN ('lost', 'returned') THEN moved_at END,
    first_at, first_at
  FROM timed
  RETURNING id, customer_id, conversation_id, stage, created_at
),
linked AS (
  UPDATE leads l SET deal_id = i.id
  FROM inserted i
  WHERE l.customer_id = i.customer_id AND l.deal_id IS NULL
  RETURNING l.id
),
sourced AS (
  UPDATE customers c SET source = 'instagram'
  FROM inserted i
  JOIN conversations v ON v.id = i.conversation_id
  WHERE c.id = i.customer_id AND c.source IS NULL AND v.channel = 'instagram'
  RETURNING c.id
)
INSERT INTO deal_events (deal_id, at, kind, actor, to_stage, fact)
SELECT id, created_at, 'created', 'auto', stage, 'migration' FROM inserted;
--> statement-breakpoint
-- The conversations without leads, of the last 60 days; a preexisting contact gets its deal when it
-- writes again. Of two conversations of one person, the one written to last.
WITH planned AS (
  SELECT DISTINCT ON (v.customer_id) v.id, v.customer_id, v.created_at
  FROM conversations v
  JOIN customers c ON c.id = v.customer_id
  WHERE c.erased_at IS NULL
    AND NOT v.preexisting
    AND v.last_customer_message_at >= now() - interval '60 days'
    AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.customer_id = v.customer_id)
  ORDER BY v.customer_id, v.last_customer_message_at DESC, v.id DESC
),
inserted AS (
  INSERT INTO deals (customer_id, conversation_id, stage, stage_source, stage_changed_at, facts_since, touched_at, created_at)
  SELECT customer_id, id, 'new_contact', 'auto', created_at, created_at, created_at, created_at FROM planned
  RETURNING id, customer_id, conversation_id, stage, created_at
),
sourced AS (
  UPDATE customers c SET source = 'instagram'
  FROM inserted i
  JOIN conversations v ON v.id = i.conversation_id
  WHERE c.id = i.customer_id AND c.source IS NULL AND v.channel = 'instagram'
  RETURNING c.id
)
INSERT INTO deal_events (deal_id, at, kind, actor, to_stage, fact)
SELECT id, created_at, 'created', 'auto', stage, 'migration' FROM inserted;
--> statement-breakpoint
-- The announcements on `amin_changes`, after the transfer: it announces no deal. By ids only. The
-- job writes `synced_at` every minute: that alone is not a change for a panel.
CREATE OR REPLACE FUNCTION notify_deal_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  unsynced deals;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    unsynced := OLD;
    unsynced.synced_at := NEW.synced_at;
    IF unsynced IS NOT DISTINCT FROM NEW THEN
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object(
      'type', CASE WHEN TG_OP = 'INSERT' THEN 'deal.created' ELSE 'deal.updated' END,
      'dealId', NEW.id,
      'customerId', NEW.customer_id
    )::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_customer_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  owner uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    owner := OLD.customer_id;
  ELSE
    owner := NEW.customer_id;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object('type', 'customer.updated', 'customerId', owner)::text
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER deals_notify_change
AFTER INSERT OR UPDATE ON deals
FOR EACH ROW
EXECUTE FUNCTION notify_deal_change();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER customer_notes_notify_change
AFTER INSERT OR UPDATE OR DELETE ON customer_notes
FOR EACH ROW
EXECUTE FUNCTION notify_customer_change();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER customer_tags_notify_change
AFTER INSERT OR UPDATE OR DELETE ON customer_tags
FOR EACH ROW
EXECUTE FUNCTION notify_customer_change();
