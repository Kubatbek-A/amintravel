-- drizzle-kit (`db:generate --name customer_name`) by schema.ts, then made safe to run again by
-- hand (stage 5, part 6c), as every migration after 0026 (`reopenMigrationsFrom` in the tests): the
-- column and the index are added only when missing, the check is dropped when there and added again.
--
-- `customers.manual_name`: the name a manager gives the customer in the panel (the owner's decision
-- of 2026-10-16: WhatsApp gives no names of the phone's address book); shown before every other;
-- null — none, the automatic one is shown. No default: the table is not rewritten.
-- `conversations_unread_idx`: the conversations with messages no manager read, for the badge of
-- «Диалоги» in the menu (`GET /api/conversations/unread`): partial — as small as they are few.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "manual_name" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversations_unread_idx" ON "conversations" USING btree ("last_message_at") WHERE "conversations"."unread_count" > 0;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_manual_name_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_manual_name_check" CHECK (char_length("customers"."manual_name") between 1 and 100);
