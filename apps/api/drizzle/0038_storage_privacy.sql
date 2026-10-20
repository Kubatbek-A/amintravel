-- drizzle-kit (`db:generate --name storage_privacy`) by schema.ts, then made safe to run again by
-- hand (stage 6, part 4), as every migration after 0026: the table, the column and the index are
-- made only when missing, the check is dropped when there and added again.
--
-- Before the working number, while the tables are small: a plain CREATE INDEX holds the writes to
-- `attachments` for the milliseconds it builds (CONCURRENTLY cannot run in the migrator's
-- transaction, the map of stage 6, section 6).
--
-- `file_removals`: the files of our storage no row refers to any more, still to remove — written in
-- the transaction that lets the file go, removed after the commit with the file.
CREATE TABLE IF NOT EXISTS "file_removals" (
	"storage_key" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- `customers.erased_at`: when an administrator erased the customer's data. No default: the table is
-- not rewritten.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "erased_at" timestamp with time zone;--> statement-breakpoint
-- The stored files by their age: the retention of the attachments (`storage.attachmentDays`).
CREATE INDEX IF NOT EXISTS "attachments_stored_created_at_idx" ON "attachments" USING btree ("created_at") WHERE "attachments"."status" = 'stored';--> statement-breakpoint
-- `expired`: the file went, the attachment stays.
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_status_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_status_check" CHECK ("attachments"."status" in ('pending', 'stored', 'failed', 'expired'));
