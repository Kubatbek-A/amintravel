-- drizzle-kit (`db:generate --name hotels`) by schema.ts, then made safe to run again by hand
-- (stage 6, part 5c), as every migration after 0026: the tables, the columns and the indexes are
-- made only when missing, the checks are dropped when there and added again.
--
-- The hotels across the suppliers: `hotel_matches` — a hotel of one supplier and the same hotel at
-- the supplier whose site has the pages (Kompas); `hotel_links` — the page of a hotel at Kompas and
-- its page at Booking.com (found by the worker, or set by a manager), by the hotel that stands for
-- the pair. A description of a hotel (`supplier_hotel_details`) may come from the page of the hotel
-- at Kompas (`source` = 'page'), with its rooms and notes. An offer remembers the key of the hotel it
-- stands for (`hotel_key`): the AI gets one offer per hotel. A pass of `ai_runs` may be the search
-- of a link at Booking.com (`source` = 'hotel_link'): without a conversation, as the test chat. A
-- photo of a hotel sent to the customer is an attachment at a public address (`status` = 'linked',
-- `source_url`), no file of ours.
CREATE TABLE IF NOT EXISTS "hotel_matches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"twin_supplier_id" uuid NOT NULL,
	"twin_external_id" text NOT NULL,
	"score" numeric(3, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_matches_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "hotel_matches_twin_supplier_id_suppliers_id_fk" FOREIGN KEY ("twin_supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "hotel_matches_suppliers_check" CHECK ("hotel_matches"."supplier_id" <> "hotel_matches"."twin_supplier_id"),
	CONSTRAINT "hotel_matches_score_check" CHECK ("hotel_matches"."score" between 0 and 1)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "hotel_links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text,
	"country" text,
	"resort" text,
	"stars" smallint,
	"page_url" text,
	"page_source" text,
	"booking_url" text,
	"booking_status" text DEFAULT 'pending' NOT NULL,
	"booking_checked_at" timestamp with time zone,
	"booking_set_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_links_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "hotel_links_booking_set_by_managers_id_fk" FOREIGN KEY ("booking_set_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action,
	CONSTRAINT "hotel_links_texts_check" CHECK (char_length("hotel_links"."name") <= 200 and char_length("hotel_links"."country") <= 100 and char_length("hotel_links"."resort") <= 100),
	CONSTRAINT "hotel_links_stars_check" CHECK ("hotel_links"."stars" between 1 and 5),
	CONSTRAINT "hotel_links_page_url_check" CHECK (("hotel_links"."page_url" like 'https://%' or "hotel_links"."page_url" like 'http://127.0.0.1:%') and char_length("hotel_links"."page_url") <= 500),
	CONSTRAINT "hotel_links_page_source_check" CHECK ("hotel_links"."page_source" in ('offer', 'sitemap')),
	CONSTRAINT "hotel_links_page_check" CHECK (("hotel_links"."page_url" is null) = ("hotel_links"."page_source" is null)),
	CONSTRAINT "hotel_links_booking_url_check" CHECK ("hotel_links"."booking_url" like 'https://www.booking.com/hotel/%' and char_length("hotel_links"."booking_url") <= 500),
	CONSTRAINT "hotel_links_booking_status_check" CHECK ("hotel_links"."booking_status" in ('pending', 'found', 'rejected', 'none', 'manual')),
	CONSTRAINT "hotel_links_booking_check" CHECK (("hotel_links"."booking_status" in ('found', 'manual')) = ("hotel_links"."booking_url" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "hotel_matches_supplier_id_external_id_key" ON "hotel_matches" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "hotel_matches_twin_idx" ON "hotel_matches" USING btree ("twin_supplier_id","twin_external_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "hotel_links_supplier_id_external_id_key" ON "hotel_links" USING btree ("supplier_id","external_id");--> statement-breakpoint
-- `updated_at` of the links moves with every change (the function of migration 0001).
CREATE OR REPLACE TRIGGER hotel_links_set_updated_at
BEFORE UPDATE ON hotel_links
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
-- A description from the page of the hotel at Kompas: its source, its rooms and its notes.
ALTER TABLE "supplier_hotel_details" ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'supplier' NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD COLUMN IF NOT EXISTS "rooms" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD COLUMN IF NOT EXISTS "notes" text;--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_source_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_rooms_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_notes_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_none_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_source_check" CHECK ("supplier_hotel_details"."source" in ('supplier', 'page'));--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_rooms_check" CHECK (jsonb_typeof("supplier_hotel_details"."rooms") = 'array' and jsonb_array_length("supplier_hotel_details"."rooms") <= 30);--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_notes_check" CHECK (char_length("supplier_hotel_details"."notes") <= 1000);--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_none_check" CHECK ("supplier_hotel_details"."status" = 'found' or ("supplier_hotel_details"."description" is null and "supplier_hotel_details"."location" is null and "supplier_hotel_details"."transfer" is null and "supplier_hotel_details"."photos" = '[]'::jsonb and "supplier_hotel_details"."address" is null and ("supplier_hotel_details"."amenities" is null or "supplier_hotel_details"."amenities" = '[]'::jsonb) and "supplier_hotel_details"."rooms" = '[]'::jsonb and "supplier_hotel_details"."notes" is null));--> statement-breakpoint
-- The hotel an offer stands for; empty for an offer stored before.
ALTER TABLE "offers" ADD COLUMN IF NOT EXISTS "hotel_key" text;--> statement-breakpoint
-- A photo of a hotel sent to the customer: an attachment at a public address, no file of ours.
ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "source_url" text;--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_status_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_status_check" CHECK ("attachments"."status" in ('pending', 'stored', 'failed', 'expired', 'linked'));--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_source_url_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_source_url_check" CHECK (("attachments"."status" = 'linked') = ("attachments"."source_url" is not null));--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_source_url_form_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_source_url_form_check" CHECK ("attachments"."source_url" like 'https://%' and char_length("attachments"."source_url") <= 500);--> statement-breakpoint
-- A pass of the search of a link at Booking.com: no conversation, as a pass of the test chat.
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_check" CHECK ("ai_runs"."source" in ('chat', 'test_chat', 'hotel_link'));--> statement-breakpoint
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_conversation_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_conversation_check" CHECK (("ai_runs"."source" = 'chat') = ("ai_runs"."conversation_id" is not null));
