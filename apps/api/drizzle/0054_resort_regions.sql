-- drizzle-kit (`db:generate --name resort_regions`) by schema.ts, then made safe to run again
-- (stage 10, part 3): the region of each town of a supplier's catalog — the direction of the AI's
-- search. Empty until the next sync of the catalog writes it.
ALTER TABLE "supplier_resorts" ADD COLUMN IF NOT EXISTS "region_external_id" text;--> statement-breakpoint
ALTER TABLE "supplier_resorts" ADD COLUMN IF NOT EXISTS "region_name" text;--> statement-breakpoint
ALTER TABLE "supplier_resorts" ADD COLUMN IF NOT EXISTS "region_latin_name" text;
