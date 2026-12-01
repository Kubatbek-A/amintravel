-- drizzle-kit (`db:generate --name leads_by_hand`) by schema.ts, then made safe to run again by hand
-- (stage 10, part 46, slice 4; task 3, item 6): a lead a manager writes by hand, from the card of a
-- customer or of a deal, has no conversation and no offer (`conversation_id`, `offer_id` may be
-- empty; DROP NOT NULL changes the catalog only, every lead there is keeps both), and what a manager
-- writes in any lead over what its offer says — the hotel, the place, the date and the nights, who
-- travels, the sum, the date payment is due, the tour. Empty for every lead there is. A lead without
-- an offer is a manager's (`leads_manual_check`).
ALTER TABLE "leads" ALTER COLUMN "conversation_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ALTER COLUMN "offer_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "hotel_name" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "resort_name" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "check_in" date;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "nights" smallint;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "adults" smallint;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "children_ages" smallint[];--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "amount" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "payment_due_on" date;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "tour" text;--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "leads_manual_check";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_manual_check" CHECK (("leads"."offer_id" is not null or "leads"."source" = 'manager') and char_length("leads"."hotel_name") between 1 and 200 and char_length("leads"."resort_name") between 1 and 100 and char_length("leads"."tour") between 1 and 500 and "leads"."nights" between 1 and 60 and "leads"."amount" >= 0 and "leads"."adults" between 1 and 20 and cardinality("leads"."children_ages") <= 10 and 0 <= all("leads"."children_ages") and 17 >= all("leads"."children_ages"));