-- drizzle-kit (`db:generate --name hotel_amenities`) by schema.ts, then made safe to run again by
-- hand (stage 5, part 6b), as every migration after 0026 (`reopenMigrationsFrom` in the tests): the
-- columns are added only when missing, the checks are dropped when there and added again.
--
-- The address and the features of a hotel as a supplier gives them (SAMO `Hotels_DETAILS`:
-- `address`, `attributes`; Crystal Bay gives them where it has no description). No default: a row
-- written before keeps null features, and `HotelDetails` takes it as old and asks the supplier
-- again; nothing is rewritten. A row of «none» has neither an address nor a feature.
ALTER TABLE "supplier_hotel_details" ADD COLUMN IF NOT EXISTS "address" text;--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD COLUMN IF NOT EXISTS "amenities" jsonb;--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_none_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_address_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_amenities_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_address_check" CHECK (char_length("supplier_hotel_details"."address") <= 300);--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_amenities_check" CHECK (jsonb_typeof("supplier_hotel_details"."amenities") = 'array' and jsonb_array_length("supplier_hotel_details"."amenities") <= 60);--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_none_check" CHECK ("supplier_hotel_details"."status" = 'found' or ("supplier_hotel_details"."description" is null and "supplier_hotel_details"."location" is null and "supplier_hotel_details"."transfer" is null and "supplier_hotel_details"."photos" = '[]'::jsonb and "supplier_hotel_details"."address" is null and ("supplier_hotel_details"."amenities" is null or "supplier_hotel_details"."amenities" = '[]'::jsonb)));
