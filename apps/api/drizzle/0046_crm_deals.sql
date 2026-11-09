-- drizzle-kit (`db:generate --name crm_deals`) by schema.ts, then made safe to run again by hand
-- (stage 8, part 1), as every migration after 0026.
--
-- The CRM: deals, their history, the notes and the tags of a customer, the saved filters. Only
-- additions: the release before this one works over the new schema.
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
ALTER TABLE "customers" ADD CONSTRAINT "customers_source_note_check" CHECK (char_length("customers"."source_note") between 1 and 200);
