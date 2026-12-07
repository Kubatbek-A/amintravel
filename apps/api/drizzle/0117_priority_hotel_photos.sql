-- By hand, made safe to run again (stage 10, part 61; task 12, item 3 — the owner, 2026-12-07: the
-- agency's own photos of its hotels, first for the customer): the photos a manager uploads to a
-- hotel of «Отели турфирмы» — a JPEG file of the storage of the files of messages, what it shows,
-- a caption, its place. Additions only.
CREATE TABLE IF NOT EXISTS "priority_hotel_photos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"hotel_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"caption" text,
	"position" smallint DEFAULT 0 NOT NULL,
	"storage_key" text NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "priority_hotel_photos_kind_check" CHECK ("priority_hotel_photos"."kind" in ('hotel', 'room', 'beach', 'territory')),
	CONSTRAINT "priority_hotel_photos_caption_check" CHECK (char_length("priority_hotel_photos"."caption") <= 150),
	CONSTRAINT "priority_hotel_photos_position_check" CHECK ("priority_hotel_photos"."position" between 0 and 99),
	CONSTRAINT "priority_hotel_photos_size_check" CHECK ("priority_hotel_photos"."size" > 0)
);
--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" DROP CONSTRAINT IF EXISTS "priority_hotel_photos_hotel_id_priority_hotels_id_fk";--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD CONSTRAINT "priority_hotel_photos_hotel_id_priority_hotels_id_fk" FOREIGN KEY ("hotel_id") REFERENCES "public"."priority_hotels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "priority_hotel_photos_hotel_idx" ON "priority_hotel_photos" USING btree ("hotel_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "priority_hotel_photos_storage_key_key" ON "priority_hotel_photos" USING btree ("storage_key");
