-- drizzle-kit (`db:generate --name instagram_account`) by schema.ts, then made safe to run again
-- (stage 10, part 29): the Instagram account of Zernio in the database instead of
-- ZERNIO_ACCOUNT_ID (one row, made by the first process that reads it), the marks of the return
-- from Zernio's page of consent, and the mark `channel_down` of a conversation.
CREATE TABLE IF NOT EXISTS "instagram_account" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"account_id" text,
	"username" text,
	"platform_user_id" text,
	"connected_at" timestamp with time zone,
	"connected_by" uuid,
	"needs_reconnect_since" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "instagram_connect_marks" (
	"hash" text PRIMARY KEY NOT NULL,
	"manager_id" uuid NOT NULL,
	"profile_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "instagram_account" DROP CONSTRAINT IF EXISTS "instagram_account_connected_by_managers_id_fk";--> statement-breakpoint
ALTER TABLE "instagram_account" ADD CONSTRAINT "instagram_account_connected_by_managers_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instagram_account" DROP CONSTRAINT IF EXISTS "instagram_account_id_check";--> statement-breakpoint
ALTER TABLE "instagram_account" ADD CONSTRAINT "instagram_account_id_check" CHECK ("instagram_account"."id" = 1);--> statement-breakpoint
ALTER TABLE "instagram_account" DROP CONSTRAINT IF EXISTS "instagram_account_account_id_check";--> statement-breakpoint
ALTER TABLE "instagram_account" ADD CONSTRAINT "instagram_account_account_id_check" CHECK (char_length("instagram_account"."account_id") between 1 and 100);--> statement-breakpoint
ALTER TABLE "instagram_account" DROP CONSTRAINT IF EXISTS "instagram_account_username_check";--> statement-breakpoint
ALTER TABLE "instagram_account" ADD CONSTRAINT "instagram_account_username_check" CHECK (char_length("instagram_account"."username") between 1 and 100);--> statement-breakpoint
ALTER TABLE "instagram_account" DROP CONSTRAINT IF EXISTS "instagram_account_platform_user_id_check";--> statement-breakpoint
ALTER TABLE "instagram_account" ADD CONSTRAINT "instagram_account_platform_user_id_check" CHECK (char_length("instagram_account"."platform_user_id") between 1 and 100);--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" DROP CONSTRAINT IF EXISTS "instagram_connect_marks_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" ADD CONSTRAINT "instagram_connect_marks_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" DROP CONSTRAINT IF EXISTS "instagram_connect_marks_hash_check";--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" ADD CONSTRAINT "instagram_connect_marks_hash_check" CHECK ("instagram_connect_marks"."hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" DROP CONSTRAINT IF EXISTS "instagram_connect_marks_profile_id_check";--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" ADD CONSTRAINT "instagram_connect_marks_profile_id_check" CHECK (char_length("instagram_connect_marks"."profile_id") between 1 and 100);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "instagram_connect_marks_expires_at_idx" ON "instagram_connect_marks" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "conversations" DROP CONSTRAINT IF EXISTS "conversations_attention_check";--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_attention_check" CHECK ("conversations"."attention" in ('late_message', 'ai_no_key', 'ai_budget', 'preexisting', 'ai_failed', 'channel_down'));
