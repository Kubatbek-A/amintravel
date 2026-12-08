-- drizzle-kit (`db:generate --name booking_photos`) by schema.ts, then made safe to run again and
-- put in order by hand (stage 10, part 69; task 12, items 9, 11–16 — the owner, 2026-12-08: the
-- photos of the hotels of «Отели турфирмы» from their pages at Booking.com, kept here): the types
-- of rooms of a hotel as its page shows them; of a photo — where it came from (the rows of before
-- are the agency's own, `own`), its type of room, hidden or not, Booking's id, address and caption
-- as the source; the new kinds of the photos and their places in a group; the reads of the pages;
-- a model's look at a photo of a hotel is a pass of `ai_runs` of its own (`hotel_photo`). Additions
-- only: the release before writes the kinds and the places it knew, which the new checks take, and
-- never the new columns, which have their defaults. A short wait for a lock: a long transaction of
-- the running release fails the deploy instead of stopping the writes behind it.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "priority_hotel_rooms" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"booking_id" bigint NOT NULL,
	"name" text NOT NULL,
	"full_name" text NOT NULL,
	"type_name" text,
	"description" text,
	"adults" smallint,
	"children" smallint,
	"guests" smallint,
	"area" double precision,
	"beds" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extra_beds" smallint,
	"cots" smallint,
	"position" smallint DEFAULT 0 NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "priority_hotel_rooms" DROP CONSTRAINT IF EXISTS "priority_hotel_rooms_texts_check";--> statement-breakpoint
ALTER TABLE "priority_hotel_rooms" ADD CONSTRAINT "priority_hotel_rooms_texts_check" CHECK (char_length("priority_hotel_rooms"."name") between 1 and 300 and char_length("priority_hotel_rooms"."full_name") between 1 and 500 and char_length("priority_hotel_rooms"."type_name") <= 200 and char_length("priority_hotel_rooms"."description") <= 5000);--> statement-breakpoint
ALTER TABLE "priority_hotel_rooms" DROP CONSTRAINT IF EXISTS "priority_hotel_rooms_counts_check";--> statement-breakpoint
ALTER TABLE "priority_hotel_rooms" ADD CONSTRAINT "priority_hotel_rooms_counts_check" CHECK ("priority_hotel_rooms"."adults" >= 0 and "priority_hotel_rooms"."children" >= 0 and "priority_hotel_rooms"."guests" >= 0 and "priority_hotel_rooms"."extra_beds" >= 0 and "priority_hotel_rooms"."cots" >= 0 and "priority_hotel_rooms"."area" > 0);--> statement-breakpoint
ALTER TABLE "priority_hotel_rooms" DROP CONSTRAINT IF EXISTS "priority_hotel_rooms_position_check";--> statement-breakpoint
ALTER TABLE "priority_hotel_rooms" ADD CONSTRAINT "priority_hotel_rooms_position_check" CHECK ("priority_hotel_rooms"."position" between 0 and 999);--> statement-breakpoint
ALTER TABLE "priority_hotel_rooms" DROP CONSTRAINT IF EXISTS "priority_hotel_rooms_hotel_id_priority_hotels_id_fk";--> statement-breakpoint
ALTER TABLE "priority_hotel_rooms" ADD CONSTRAINT "priority_hotel_rooms_hotel_id_priority_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "public"."priority_hotels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "priority_hotel_rooms_hotel_id_booking_id_key" ON "priority_hotel_rooms" USING btree ("hotel_id","booking_id");--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'own' NOT NULL;--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD COLUMN IF NOT EXISTS "room_id" uuid;--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD COLUMN IF NOT EXISTS "hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD COLUMN IF NOT EXISTS "booking_photo_id" bigint;--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD COLUMN IF NOT EXISTS "source_url" text;--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD COLUMN IF NOT EXISTS "source_caption" text;--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD COLUMN IF NOT EXISTS "fetched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" DROP CONSTRAINT IF EXISTS "priority_hotel_photos_room_id_priority_hotel_rooms_id_fk";--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD CONSTRAINT "priority_hotel_photos_room_id_priority_hotel_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."priority_hotel_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "priority_hotel_photos_room_idx" ON "priority_hotel_photos" USING btree ("room_id");--> statement-breakpoint
-- The kinds of part 61 and the new ones; the places of a group of up to a thousand.
ALTER TABLE "priority_hotel_photos" DROP CONSTRAINT IF EXISTS "priority_hotel_photos_kind_check";--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD CONSTRAINT "priority_hotel_photos_kind_check" CHECK ("priority_hotel_photos"."kind" in ('hotel', 'beach', 'pool', 'territory', 'food', 'bar', 'fun', 'kids', 'spa', 'room'));--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" DROP CONSTRAINT IF EXISTS "priority_hotel_photos_position_check";--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD CONSTRAINT "priority_hotel_photos_position_check" CHECK ("priority_hotel_photos"."position" between 0 and 999);--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" DROP CONSTRAINT IF EXISTS "priority_hotel_photos_source_check";--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD CONSTRAINT "priority_hotel_photos_source_check" CHECK ("priority_hotel_photos"."source" in ('booking', 'operator', 'own'));--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" DROP CONSTRAINT IF EXISTS "priority_hotel_photos_room_check";--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD CONSTRAINT "priority_hotel_photos_room_check" CHECK ("priority_hotel_photos"."room_id" is null or "priority_hotel_photos"."kind" = 'room');--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" DROP CONSTRAINT IF EXISTS "priority_hotel_photos_source_texts_check";--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD CONSTRAINT "priority_hotel_photos_source_texts_check" CHECK (char_length("priority_hotel_photos"."source_url") <= 1000 and char_length("priority_hotel_photos"."source_caption") <= 300);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "priority_hotel_reads" (
	"hotel_id" uuid PRIMARY KEY NOT NULL,
	"page_url" text NOT NULL,
	"outcome" text NOT NULL,
	"attempted_at" timestamp with time zone NOT NULL,
	"read_at" timestamp with time zone,
	"next_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "priority_hotel_reads" DROP CONSTRAINT IF EXISTS "priority_hotel_reads_outcome_check";--> statement-breakpoint
ALTER TABLE "priority_hotel_reads" ADD CONSTRAINT "priority_hotel_reads_outcome_check" CHECK ("priority_hotel_reads"."outcome" in ('ok', 'failed', 'check', 'unknown'));--> statement-breakpoint
ALTER TABLE "priority_hotel_reads" DROP CONSTRAINT IF EXISTS "priority_hotel_reads_page_url_check";--> statement-breakpoint
ALTER TABLE "priority_hotel_reads" ADD CONSTRAINT "priority_hotel_reads_page_url_check" CHECK ("priority_hotel_reads"."page_url" like 'https://www.booking.com/hotel/%' and char_length("priority_hotel_reads"."page_url") <= 500);--> statement-breakpoint
ALTER TABLE "priority_hotel_reads" DROP CONSTRAINT IF EXISTS "priority_hotel_reads_hotel_id_priority_hotels_id_fk";--> statement-breakpoint
ALTER TABLE "priority_hotel_reads" ADD CONSTRAINT "priority_hotel_reads_hotel_id_priority_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "public"."priority_hotels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "priority_hotel_reads_next_at_idx" ON "priority_hotel_reads" USING btree ("next_at");--> statement-breakpoint
-- `updated_at` moves with every change (the function of migration 0001).
CREATE OR REPLACE TRIGGER priority_hotel_reads_set_updated_at
BEFORE UPDATE ON priority_hotel_reads
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
-- A model's look at a photo of a hotel: no conversation, as a search of a link.
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_check" CHECK ("ai_runs"."source" in ('chat', 'test_chat', 'hotel_link', 'hotel_facts', 'hotel_photo'));--> statement-breakpoint
SET LOCAL lock_timeout = DEFAULT;
