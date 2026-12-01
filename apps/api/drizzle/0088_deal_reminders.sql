-- drizzle-kit (`db:generate --name deal_reminders`) by schema.ts, then made safe to run again by
-- hand (stage 10, part 46, slice 5; task 3, item 7): a manager's reminder on a deal — the day and
-- the text («перезвонить»), shown in «Сегодня» from that day. Additions only, empty for every deal
-- there is; the index is partial (open deals with a reminder) and small.
ALTER TABLE "deals" ADD COLUMN IF NOT EXISTS "reminder_on" date;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN IF NOT EXISTS "reminder_text" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deals_reminder_idx" ON "deals" USING btree ("reminder_on") WHERE "deals"."reminder_on" is not null and "deals"."stage" not in ('returned', 'lost');--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_reminder_check";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_reminder_check" CHECK (("deals"."reminder_on" is null) = ("deals"."reminder_text" is null) and char_length("deals"."reminder_text") between 1 and 200);