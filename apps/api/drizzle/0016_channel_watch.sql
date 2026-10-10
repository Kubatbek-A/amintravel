CREATE TABLE "channel_watch" (
	"channel" text PRIMARY KEY NOT NULL,
	"session" text NOT NULL,
	"session_since" timestamp with time zone NOT NULL,
	"restriction" text,
	"restricted_until" timestamp with time zone,
	"restarted_at" timestamp with time zone,
	"restart_reason" text,
	"restarts_in_row" integer DEFAULT 0 NOT NULL,
	"reconciled_at" timestamp with time zone,
	"checked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "channel_watch_channel_check" CHECK ("channel_watch"."channel" in ('whatsapp')),
	CONSTRAINT "channel_watch_session_check" CHECK ("channel_watch"."session" in ('none', 'unavailable', 'STOPPED', 'STARTING', 'SCAN_QR_CODE', 'PASSKEY_REQUIRED', 'PASSKEY_CONFIRMATION_REQUIRED', 'WORKING', 'FAILED')),
	CONSTRAINT "channel_watch_restriction_check" CHECK ("channel_watch"."restriction" in ('timelock', 'capping')),
	CONSTRAINT "channel_watch_restricted_until_check" CHECK ("channel_watch"."restricted_until" is null or "channel_watch"."restriction" is not null),
	CONSTRAINT "channel_watch_restart_reason_check" CHECK ("channel_watch"."restart_reason" in ('session', 'send_failures', 'silence')),
	CONSTRAINT "channel_watch_restarted_at_check" CHECK (("channel_watch"."restarted_at" is null) = ("channel_watch"."restart_reason" is null)),
	CONSTRAINT "channel_watch_restarts_in_row_check" CHECK ("channel_watch"."restarts_in_row" >= 0)
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "mode_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "attention" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "attention_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "held_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "messages_held_at_idx" ON "messages" USING btree ("held_at") WHERE "messages"."held_at" is not null;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_attention_check" CHECK ("conversations"."attention" in ('late_message'));--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_attention_at_check" CHECK (("conversations"."attention" is null) = ("conversations"."attention_at" is null));--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_reaction_check" CHECK (char_length("messages"."reaction") <= 100);