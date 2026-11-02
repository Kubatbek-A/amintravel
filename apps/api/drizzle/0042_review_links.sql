-- Stage 6, part 5h: the pages with reviews are chosen from the results of the search by their
-- titles, at Booking.com, else at Trip.com. The hotels the old check refused or found nothing for
-- are searched again; a manager's choice stays.
UPDATE "hotel_links"
SET "booking_status" = 'pending', "booking_checked_at" = NULL
WHERE "booking_status" IN ('none', 'rejected') AND "booking_set_by" IS NULL;
