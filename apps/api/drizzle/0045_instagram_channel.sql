-- drizzle-kit (`db:generate --name instagram_channel`) by schema.ts, then made safe to run again by
-- hand (stage 7, the quick test of Instagram), as every migration after 0026: each check is
-- dropped when there and added again.
--
-- Instagram Direct is a channel: every check that lists the channels takes `instagram`, and the
-- identities of a customer take `instagram` (the IGSID) and `instagram_username`.
ALTER TABLE "channel_events" DROP CONSTRAINT IF EXISTS "channel_events_channel_check";--> statement-breakpoint
ALTER TABLE "channel_watch" DROP CONSTRAINT IF EXISTS "channel_watch_channel_check";--> statement-breakpoint
ALTER TABLE "conversations" DROP CONSTRAINT IF EXISTS "conversations_channel_check";--> statement-breakpoint
ALTER TABLE "customer_identities" DROP CONSTRAINT IF EXISTS "customer_identities_channel_check";--> statement-breakpoint
ALTER TABLE "customer_identities" DROP CONSTRAINT IF EXISTS "customer_identities_kind_check";--> statement-breakpoint
ALTER TABLE "messages" DROP CONSTRAINT IF EXISTS "messages_channel_check";--> statement-breakpoint
ALTER TABLE "channel_events" ADD CONSTRAINT "channel_events_channel_check" CHECK ("channel_events"."channel" in ('whatsapp', 'instagram'));--> statement-breakpoint
ALTER TABLE "channel_watch" ADD CONSTRAINT "channel_watch_channel_check" CHECK ("channel_watch"."channel" in ('whatsapp', 'instagram'));--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_channel_check" CHECK ("conversations"."channel" in ('whatsapp', 'instagram'));--> statement-breakpoint
ALTER TABLE "customer_identities" ADD CONSTRAINT "customer_identities_channel_check" CHECK ("customer_identities"."channel" in ('whatsapp', 'instagram'));--> statement-breakpoint
ALTER TABLE "customer_identities" ADD CONSTRAINT "customer_identities_kind_check" CHECK ("customer_identities"."kind" in ('phone', 'lid', 'instagram', 'instagram_username'));--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_channel_check" CHECK ("messages"."channel" in ('whatsapp', 'instagram'));
