-- drizzle-kit (`db:generate --name customer_merges`) by schema.ts, then made safe to run again by
-- hand (stage 8, part 9). What a merge of two customers left: ids and numbers, no name, no number.
-- A table of its own, used by nothing old: the image before this one runs over it unchanged.
CREATE TABLE IF NOT EXISTS "customer_merges" (
	"merged_customer_id" uuid PRIMARY KEY NOT NULL,
	"into_customer_id" uuid NOT NULL,
	"manager_id" uuid,
	"counts" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "customer_merges" DROP CONSTRAINT IF EXISTS "customer_merges_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_merges" ADD CONSTRAINT "customer_merges_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;
