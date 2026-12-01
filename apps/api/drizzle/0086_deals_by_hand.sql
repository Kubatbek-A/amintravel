-- drizzle-kit (`db:generate --name deals_by_hand`) by schema.ts, then made safe to run again by hand
-- (stage 10, part 46, slice 3; task 3, items 5 and 6): a deal a manager opens for a customer who has
-- not written — one who phoned or came in — has no conversation until the customer writes
-- (`deal.sweep` fills it then): `deals.conversation_id` may be empty. Nothing is rewritten: every
-- deal there is keeps its conversation, and DROP NOT NULL is a change of the catalog only. Who
-- travels (`adults`, `children_ages`), empty for every deal there is.
ALTER TABLE "deals" ALTER COLUMN "conversation_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN IF NOT EXISTS "adults" smallint;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN IF NOT EXISTS "children_ages" smallint[];--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_tourists_check";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_tourists_check" CHECK ("deals"."adults" between 1 and 20 and cardinality("deals"."children_ages") <= 10 and 0 <= all("deals"."children_ages") and 17 >= all("deals"."children_ages"));