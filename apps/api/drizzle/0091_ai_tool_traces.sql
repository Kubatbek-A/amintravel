-- drizzle-kit (`db:generate --name ai_tool_traces`) by schema.ts, then made safe to run again by
-- hand (stage 10, part 49; the task of 01.12.2026, item 7 — the owner: a trace of the run without
-- the customer's data, 30 days, kept when the customer is erased): the tool, the parameters of the
-- search, what came back without a text, how long. A new table only; nothing else changes.
CREATE TABLE IF NOT EXISTS "ai_tool_traces" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"ai_run_id" uuid NOT NULL,
	"step" smallint NOT NULL,
	"name" text NOT NULL,
	"params" jsonb NOT NULL,
	"result" jsonb NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"duration_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_tool_traces_status_check" CHECK ("ai_tool_traces"."status" in ('ok', 'error')),
	CONSTRAINT "ai_tool_traces_step_check" CHECK ("ai_tool_traces"."step" >= 1),
	CONSTRAINT "ai_tool_traces_name_check" CHECK (char_length("ai_tool_traces"."name") between 1 and 64),
	CONSTRAINT "ai_tool_traces_error_check" CHECK (char_length("ai_tool_traces"."error") between 1 and 200),
	CONSTRAINT "ai_tool_traces_duration_ms_check" CHECK ("ai_tool_traces"."duration_ms" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ai_tool_traces" DROP CONSTRAINT IF EXISTS "ai_tool_traces_ai_run_id_ai_runs_id_fk";--> statement-breakpoint
ALTER TABLE "ai_tool_traces" ADD CONSTRAINT "ai_tool_traces_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_tool_traces_ai_run_id_idx" ON "ai_tool_traces" USING btree ("ai_run_id","step");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_tool_traces_created_at_idx" ON "ai_tool_traces" USING btree ("created_at");
