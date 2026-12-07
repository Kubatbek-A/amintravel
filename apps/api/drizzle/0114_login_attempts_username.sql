-- Stage 10, part 56: failed sign-ins are counted per username and per address. The attempts kept by
-- email are of no use any more (they last 15 minutes anyway) and go. The email column and its index
-- stay for one release (the release before writes and reads them while a deploy runs and after a
-- rollback); a separate migration of the next release drops them. `username` has the default '' only
-- so that the release before, which does not know it, can still write its attempts.
DELETE FROM "login_attempts";--> statement-breakpoint
ALTER TABLE "login_attempts" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "login_attempts" ADD COLUMN IF NOT EXISTS "username" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "login_attempts_username_created_at_idx" ON "login_attempts" USING btree ("username","created_at");
