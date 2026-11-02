-- drizzle-kit (`db:generate --name review_ratings`) by schema.ts, then made safe to run again by
-- hand (stage 6, part 5i), as every migration after 0026: the checks are dropped when there and
-- added again.
--
-- Booking.com only (the owner, 2026-11-02: «trip.com не нужен. только букинг»): a page at Trip.com
-- found by part 5h or set by a manager goes, and the hotel is searched again at Booking.com.
-- The rating of the guests on the page (tenths of a point out of 10) and how many reviews it is of
-- — read from the text the search engine keeps of the page. The pages the worker found before have
-- no rating: they are searched again too; a manager's page at Booking.com stays.
ALTER TABLE "hotel_links" DROP CONSTRAINT IF EXISTS "hotel_links_booking_url_check";--> statement-breakpoint
ALTER TABLE "hotel_links" ADD COLUMN IF NOT EXISTS "review_score" smallint;--> statement-breakpoint
ALTER TABLE "hotel_links" ADD COLUMN IF NOT EXISTS "review_count" integer;--> statement-breakpoint
UPDATE "hotel_links" SET "booking_status" = 'pending', "booking_url" = NULL, "booking_checked_at" = NULL, "booking_set_by" = NULL WHERE "booking_url" NOT LIKE 'https://www.booking.com/hotel/%';--> statement-breakpoint
UPDATE "hotel_links" SET "booking_status" = 'pending', "booking_url" = NULL, "booking_checked_at" = NULL WHERE "booking_status" = 'found' AND "booking_set_by" IS NULL AND "review_score" IS NULL;--> statement-breakpoint
ALTER TABLE "hotel_links" DROP CONSTRAINT IF EXISTS "hotel_links_review_check";--> statement-breakpoint
ALTER TABLE "hotel_links" ADD CONSTRAINT "hotel_links_review_check" CHECK ("hotel_links"."review_score" between 0 and 100 and "hotel_links"."review_count" >= 0 and ("hotel_links"."review_count" is null or "hotel_links"."review_score" is not null));--> statement-breakpoint
ALTER TABLE "hotel_links" ADD CONSTRAINT "hotel_links_booking_url_check" CHECK ("hotel_links"."booking_url" like 'https://www.booking.com/hotel/%' and char_length("hotel_links"."booking_url") <= 500);
