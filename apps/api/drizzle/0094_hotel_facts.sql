-- drizzle-kit (`db:generate --name hotel_facts`) by schema.ts, then made safe to run again by hand
-- (stage 10, part 52; the task of 01.12.2026, «Задача 6» — the owner: the answers about a hotel
-- from Booking.com): the facts of a hotel read at Booking.com, one row a hotel (`hotel_links`, the
-- hotel that stands for the pair) and a source, apart from the supplier's description; a read is
-- a pass of `ai_runs` of its own (`source` = 'hotel_facts', no conversation). Additions only: the
-- table and its index are made only when missing, the checks dropped when there and added again.
CREATE TABLE IF NOT EXISTS "hotel_facts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"hotel_link_id" uuid NOT NULL,
	"source" text NOT NULL,
	"status" text NOT NULL,
	"page_url" text NOT NULL,
	"facts" jsonb NOT NULL,
	"answer" text,
	"seen" jsonb NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_facts_hotel_link_id_hotel_links_id_fk" FOREIGN KEY ("hotel_link_id") REFERENCES "public"."hotel_links"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
ALTER TABLE "hotel_facts" DROP CONSTRAINT IF EXISTS "hotel_facts_source_check";--> statement-breakpoint
ALTER TABLE "hotel_facts" ADD CONSTRAINT "hotel_facts_source_check" CHECK ("hotel_facts"."source" in ('booking'));--> statement-breakpoint
ALTER TABLE "hotel_facts" DROP CONSTRAINT IF EXISTS "hotel_facts_status_check";--> statement-breakpoint
ALTER TABLE "hotel_facts" ADD CONSTRAINT "hotel_facts_status_check" CHECK ("hotel_facts"."status" in ('found', 'empty', 'rejected'));--> statement-breakpoint
ALTER TABLE "hotel_facts" DROP CONSTRAINT IF EXISTS "hotel_facts_page_url_check";--> statement-breakpoint
ALTER TABLE "hotel_facts" ADD CONSTRAINT "hotel_facts_page_url_check" CHECK ("hotel_facts"."page_url" like 'https://www.booking.com/hotel/%' and char_length("hotel_facts"."page_url") <= 500);--> statement-breakpoint
ALTER TABLE "hotel_facts" DROP CONSTRAINT IF EXISTS "hotel_facts_answer_check";--> statement-breakpoint
ALTER TABLE "hotel_facts" ADD CONSTRAINT "hotel_facts_answer_check" CHECK (char_length("hotel_facts"."answer") <= 20000);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "hotel_facts_hotel_link_id_source_key" ON "hotel_facts" USING btree ("hotel_link_id","source");--> statement-breakpoint
-- `updated_at` moves with every change (the function of migration 0001).
CREATE OR REPLACE TRIGGER hotel_facts_set_updated_at
BEFORE UPDATE ON hotel_facts
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
-- A read of the facts of a hotel: no conversation, as a search of a link.
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_check" CHECK ("ai_runs"."source" in ('chat', 'test_chat', 'hotel_link', 'hotel_facts'));
