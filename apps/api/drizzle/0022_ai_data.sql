CREATE TABLE "ai_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"turn_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"trigger_message_id" uuid,
	"reply_message_id" uuid,
	"model" text NOT NULL,
	"effort" text NOT NULL,
	"prompt_versions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"steps" smallint DEFAULT 0 NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"cache_read_tokens" integer DEFAULT 0 NOT NULL,
	"cache_write_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"reasoning_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(12, 8) DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "ai_runs_status_check" CHECK ("ai_runs"."status" in ('running', 'replied', 'superseded', 'failed', 'interrupted')),
	CONSTRAINT "ai_runs_tokens_check" CHECK ("ai_runs"."steps" >= 0 and "ai_runs"."input_tokens" >= 0 and "ai_runs"."cache_read_tokens" >= 0 and "ai_runs"."cache_write_tokens" >= 0 and "ai_runs"."output_tokens" >= 0 and "ai_runs"."reasoning_tokens" >= 0),
	CONSTRAINT "ai_runs_cost_usd_check" CHECK ("ai_runs"."cost_usd" >= 0),
	CONSTRAINT "ai_runs_duration_ms_check" CHECK ("ai_runs"."duration_ms" >= 0),
	CONSTRAINT "ai_runs_error_check" CHECK (char_length("ai_runs"."error") between 1 and 100),
	CONSTRAINT "ai_runs_finished_at_check" CHECK (("ai_runs"."status" = 'running') = ("ai_runs"."finished_at" is null))
);
--> statement-breakpoint
CREATE TABLE "ai_turns" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"lease_until" timestamp with time zone NOT NULL,
	"restarts" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "ai_turns_status_check" CHECK ("ai_turns"."status" in ('running', 'done', 'interrupted', 'failed')),
	CONSTRAINT "ai_turns_restarts_check" CHECK ("ai_turns"."restarts" >= 0),
	CONSTRAINT "ai_turns_finished_at_check" CHECK (("ai_turns"."status" = 'running') = ("ai_turns"."finished_at" is null))
);
--> statement-breakpoint
CREATE TABLE "conversation_offers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"offer_id" uuid NOT NULL,
	"shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_offers_number_check" CHECK ("conversation_offers"."number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "lead_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"lead_id" uuid NOT NULL,
	"manager_id" uuid,
	"from_status" text,
	"to_status" text NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_events_from_status_check" CHECK ("lead_events"."from_status" in ('new', 'in_progress', 'booked', 'paid', 'cancelled')),
	CONSTRAINT "lead_events_to_status_check" CHECK ("lead_events"."to_status" in ('new', 'in_progress', 'booked', 'paid', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"source" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"price_at_search" numeric(12, 2) NOT NULL,
	"price_at_recheck" numeric(12, 2),
	"recheck_status" text NOT NULL,
	"currency" text NOT NULL,
	"customer_name" text NOT NULL,
	"phone" text,
	"supplier_booking_ref" text,
	"commission_amount" numeric(12, 2),
	"assigned_manager_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leads_source_check" CHECK ("leads"."source" in ('ai', 'manager')),
	CONSTRAINT "leads_status_check" CHECK ("leads"."status" in ('new', 'in_progress', 'booked', 'paid', 'cancelled')),
	CONSTRAINT "leads_recheck_status_check" CHECK ("leads"."recheck_status" in ('same', 'changed', 'unavailable', 'unconfirmed')),
	CONSTRAINT "leads_price_at_recheck_check" CHECK (("leads"."recheck_status" in ('same', 'changed')) = ("leads"."price_at_recheck" is not null)),
	CONSTRAINT "leads_prices_check" CHECK ("leads"."price_at_search" >= 0 and "leads"."price_at_recheck" >= 0 and "leads"."commission_amount" >= 0),
	CONSTRAINT "leads_customer_name_check" CHECK (char_length("leads"."customer_name") between 1 and 200),
	CONSTRAINT "leads_phone_check" CHECK ("leads"."phone" ~ '^[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
CREATE TABLE "prompts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"key" text NOT NULL,
	"version" integer NOT NULL,
	"content" text NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prompts_key_check" CHECK ("prompts"."key" in ('system.role', 'system.sales', 'system.channel.whatsapp', 'service.greeting', 'service.handoff', 'service.after_lead')),
	CONSTRAINT "prompts_version_check" CHECK ("prompts"."version" >= 1),
	CONSTRAINT "prompts_content_check" CHECK (char_length("prompts"."content") between 1 and 20000)
);
--> statement-breakpoint
CREATE TABLE "tool_calls" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"ai_run_id" uuid NOT NULL,
	"step" smallint NOT NULL,
	"name" text NOT NULL,
	"input" jsonb NOT NULL,
	"output" jsonb,
	"status" text NOT NULL,
	"error" text,
	"duration_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tool_calls_status_check" CHECK ("tool_calls"."status" in ('ok', 'error')),
	CONSTRAINT "tool_calls_step_check" CHECK ("tool_calls"."step" >= 1),
	CONSTRAINT "tool_calls_name_check" CHECK (char_length("tool_calls"."name") between 1 and 64),
	CONSTRAINT "tool_calls_error_check" CHECK (char_length("tool_calls"."error") between 1 and 200),
	CONSTRAINT "tool_calls_duration_ms_check" CHECK ("tool_calls"."duration_ms" >= 0)
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "ai_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "ai_series_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "ai_failures" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "handoff_final" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "searches" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_turn_id_ai_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."ai_turns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_trigger_message_id_messages_id_fk" FOREIGN KEY ("trigger_message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_reply_message_id_messages_id_fk" FOREIGN KEY ("reply_message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_turns" ADD CONSTRAINT "ai_turns_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_offers" ADD CONSTRAINT "conversation_offers_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_offers" ADD CONSTRAINT "conversation_offers_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_assigned_manager_id_managers_id_fk" FOREIGN KEY ("assigned_manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_created_by_managers_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_runs_conversation_id_created_at_idx" ON "ai_runs" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_runs_turn_id_idx" ON "ai_runs" USING btree ("turn_id");--> statement-breakpoint
CREATE INDEX "ai_runs_created_at_idx" ON "ai_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ai_runs_trigger_message_id_idx" ON "ai_runs" USING btree ("trigger_message_id") WHERE "ai_runs"."trigger_message_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_runs_reply_message_id_key" ON "ai_runs" USING btree ("reply_message_id") WHERE "ai_runs"."reply_message_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_turns_running_key" ON "ai_turns" USING btree ("conversation_id") WHERE "ai_turns"."status" = 'running';--> statement-breakpoint
CREATE INDEX "ai_turns_conversation_id_idx" ON "ai_turns" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_offers_conversation_id_number_key" ON "conversation_offers" USING btree ("conversation_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_offers_conversation_id_offer_id_key" ON "conversation_offers" USING btree ("conversation_id","offer_id");--> statement-breakpoint
CREATE INDEX "conversation_offers_offer_id_idx" ON "conversation_offers" USING btree ("offer_id");--> statement-breakpoint
CREATE INDEX "lead_events_lead_id_idx" ON "lead_events" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_conversation_id_offer_id_key" ON "leads" USING btree ("conversation_id","offer_id");--> statement-breakpoint
CREATE INDEX "leads_offer_id_idx" ON "leads" USING btree ("offer_id");--> statement-breakpoint
CREATE INDEX "leads_customer_id_idx" ON "leads" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "leads_created_at_idx" ON "leads" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "leads_status_created_at_idx" ON "leads" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "prompts_key_version_key" ON "prompts" USING btree ("key","version");--> statement-breakpoint
CREATE UNIQUE INDEX "prompts_key_active_key" ON "prompts" USING btree ("key") WHERE "prompts"."active";--> statement-breakpoint
CREATE INDEX "tool_calls_ai_run_id_idx" ON "tool_calls" USING btree ("ai_run_id","step");--> statement-breakpoint
CREATE INDEX "tool_calls_created_at_idx" ON "tool_calls" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "tool_calls_error_created_at_idx" ON "tool_calls" USING btree ("created_at") WHERE "tool_calls"."status" = 'error';--> statement-breakpoint
ALTER TABLE "searches" ADD CONSTRAINT "searches_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "searches_conversation_id_idx" ON "searches" USING btree ("conversation_id","created_at") WHERE "searches"."conversation_id" is not null;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_ai_failures_check" CHECK ("conversations"."ai_failures" >= 0);--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_ai_due_at_check" CHECK (("conversations"."ai_due_at" is null) = ("conversations"."ai_series_started_at" is null));--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_handoff_final_check" CHECK (not "messages"."handoff_final" or "messages"."author" = 'ai');