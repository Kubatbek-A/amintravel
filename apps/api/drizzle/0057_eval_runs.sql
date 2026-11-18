-- drizzle-kit (`db:generate --name eval_runs`) by schema.ts, then made safe to run again (stage 10,
-- part 10): the runs of the test dialogues of the AI from the panel. A table of its own, used by
-- nothing old.
CREATE TABLE IF NOT EXISTS "ai_eval_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid,
	"status" text DEFAULT 'queued' NOT NULL,
	"scenario_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"budget_usd" numeric(10, 4) NOT NULL,
	"prompt" jsonb,
	"model" text,
	"effort" text,
	"total" integer DEFAULT 0 NOT NULL,
	"done" integer DEFAULT 0 NOT NULL,
	"clean" integer,
	"cost_usd" numeric(12, 8) DEFAULT 0 NOT NULL,
	"results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "ai_eval_runs" DROP CONSTRAINT IF EXISTS "ai_eval_runs_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "ai_eval_runs" ADD CONSTRAINT "ai_eval_runs_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_eval_runs" DROP CONSTRAINT IF EXISTS "ai_eval_runs_status_check";--> statement-breakpoint
ALTER TABLE "ai_eval_runs" ADD CONSTRAINT "ai_eval_runs_status_check" CHECK ("ai_eval_runs"."status" in ('queued', 'running', 'done', 'failed', 'stopped'));--> statement-breakpoint
ALTER TABLE "ai_eval_runs" DROP CONSTRAINT IF EXISTS "ai_eval_runs_budget_check";--> statement-breakpoint
ALTER TABLE "ai_eval_runs" ADD CONSTRAINT "ai_eval_runs_budget_check" CHECK ("ai_eval_runs"."budget_usd" > 0 and "ai_eval_runs"."budget_usd" <= 10);--> statement-breakpoint
ALTER TABLE "ai_eval_runs" DROP CONSTRAINT IF EXISTS "ai_eval_runs_error_check";--> statement-breakpoint
ALTER TABLE "ai_eval_runs" ADD CONSTRAINT "ai_eval_runs_error_check" CHECK (char_length("ai_eval_runs"."error") between 1 and 100);--> statement-breakpoint
ALTER TABLE "ai_eval_runs" DROP CONSTRAINT IF EXISTS "ai_eval_runs_finished_at_check";--> statement-breakpoint
ALTER TABLE "ai_eval_runs" ADD CONSTRAINT "ai_eval_runs_finished_at_check" CHECK (("ai_eval_runs"."status" in ('queued', 'running')) = ("ai_eval_runs"."finished_at" is null));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_eval_runs_created_at_idx" ON "ai_eval_runs" USING btree ("created_at");
