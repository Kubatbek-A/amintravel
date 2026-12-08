-- drizzle-kit (`db:generate --name hotel_photo_edits`; it named the file 0112, renamed by hand) by
-- schema.ts, then made safe to run again by hand (stage 10, part 72; task 12, item 25): when a
-- manager last changed a photo of a hotel of «Отели турфирмы» — what it shows, its caption, its
-- place, its type of room, hidden or not. A read of the page of the hotel at Booking.com again
-- leaves such a photo as the manager set it. An addition only: the release before never writes the
-- column (null — as read). A short wait for a lock, as 0119.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "priority_hotel_photos" ADD COLUMN IF NOT EXISTS "edited_at" timestamp with time zone;
