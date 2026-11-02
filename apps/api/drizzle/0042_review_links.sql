-- drizzle-kit (`db:generate --name review_links`) by schema.ts, then made safe to run again by
-- hand (stage 6, part 5h), as every migration after 0026: the check is dropped when there and
-- added again.
--
-- The page with reviews of a hotel is at Booking.com, else at Trip.com: `booking_url` takes both.
-- The pages are chosen from the results of the search by their titles now; the hotels the old
-- check refused or found nothing for are searched again — a manager's choice stays.
ALTER TABLE "hotel_links" DROP CONSTRAINT IF EXISTS "hotel_links_booking_url_check";--> statement-breakpoint
ALTER TABLE "hotel_links" ADD CONSTRAINT "hotel_links_booking_url_check" CHECK (("hotel_links"."booking_url" like 'https://www.booking.com/hotel/%' or "hotel_links"."booking_url" like 'https://www.trip.com/hotels/%') and char_length("hotel_links"."booking_url") <= 500);--> statement-breakpoint
UPDATE "hotel_links" SET "booking_status" = 'pending', "booking_checked_at" = NULL WHERE "booking_status" IN ('none', 'rejected') AND "booking_set_by" IS NULL;
