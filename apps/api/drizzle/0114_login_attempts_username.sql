-- Stage 10, part 56: failed sign-ins are counted per username and per address. The attempts kept by
-- email are of no use any more (they last 15 minutes anyway) and go.
DELETE FROM "login_attempts";--> statement-breakpoint
DROP INDEX "login_attempts_email_created_at_idx";--> statement-breakpoint
ALTER TABLE "login_attempts" DROP COLUMN "email";--> statement-breakpoint
ALTER TABLE "login_attempts" ADD COLUMN "username" text NOT NULL;--> statement-breakpoint
CREATE INDEX "login_attempts_username_created_at_idx" ON "login_attempts" USING btree ("username","created_at");
