-- drizzle-kit (`db:generate --name hotel_copies`) by schema.ts, then made safe to run again by
-- hand (stage 6, part 5f), as every migration after 0026: the checks are dropped when there and
-- the new one added again.
--
-- A hotel listed two or three times by Kompas (the same name with a «,», «#» or «*» appended, an
-- id of its own each time): every copy stands under one representative in `hotel_matches` — a row
-- of the same supplier, which the check of part 5c refused. A hotel under itself is still refused.
-- The rows are written by the nightly `hotel.sync` (HotelMatches.run); nothing to backfill here.
ALTER TABLE "hotel_matches" DROP CONSTRAINT IF EXISTS "hotel_matches_suppliers_check";--> statement-breakpoint
ALTER TABLE "hotel_matches" DROP CONSTRAINT IF EXISTS "hotel_matches_self_check";--> statement-breakpoint
ALTER TABLE "hotel_matches" ADD CONSTRAINT "hotel_matches_self_check" CHECK (not ("hotel_matches"."supplier_id" = "hotel_matches"."twin_supplier_id" and "hotel_matches"."external_id" = "hotel_matches"."twin_external_id"));
