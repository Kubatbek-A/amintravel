-- drizzle-kit (`db:generate --name test_chat`) by schema.ts, then made safe to run again by hand
-- (stage 6, part 5b), as every migration after 0026: the table, the column and the indexes are made
-- only when missing, the checks are dropped when there and added again.
--
-- `ai_test_turns`: the turns of the test chat of the «AI» section — the administrator's history of
-- the test, the reply, the report and the offers shown; a day of life (the cleanup). The pass of
-- a turn is a row of `ai_runs` without a conversation (`source` = 'test_chat'): the cost counts
-- with the customers' passes, in the daily limit and the costs by day.
CREATE TABLE IF NOT EXISTS "ai_test_turns" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"request" jsonb NOT NULL,
	"ai_run_id" uuid,
	"reply" text,
	"report" jsonb,
	"error" text,
	"shown" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "ai_test_turns_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "ai_test_turns_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE set null ON UPDATE no action,
	CONSTRAINT "ai_test_turns_status_check" CHECK ("ai_test_turns"."status" in ('queued', 'running', 'done', 'failed')),
	CONSTRAINT "ai_test_turns_error_check" CHECK (char_length("ai_test_turns"."error") between 1 and 100),
	CONSTRAINT "ai_test_turns_finished_at_check" CHECK (("ai_test_turns"."status" in ('queued', 'running')) = ("ai_test_turns"."finished_at" is null))
);
--> statement-breakpoint
-- A pass of the test chat has no conversation.
ALTER TABLE "ai_runs" ALTER COLUMN "conversation_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'chat' NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_test_turns_created_at_idx" ON "ai_test_turns" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_test_turns_pending_idx" ON "ai_test_turns" USING btree ("manager_id") WHERE "ai_test_turns"."status" in ('queued', 'running');--> statement-breakpoint
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_check" CHECK ("ai_runs"."source" in ('chat', 'test_chat'));--> statement-breakpoint
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_conversation_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_conversation_check" CHECK (("ai_runs"."source" = 'test_chat') = ("ai_runs"."conversation_id" is null));
