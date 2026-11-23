-- drizzle-kit (`db:generate --name page_rejected`) by schema.ts, then made safe to run again
-- (stage 10, part 23; the agency's task 1 of 23.11): the page of the site map of Kompas refused when
-- it was read — its heading named another hotel: the address, the name on the page, when. Empty for
-- every row; the worker fills them (KompasPages), the card of a tour shows them.
ALTER TABLE "hotel_links" ADD COLUMN IF NOT EXISTS "page_rejected_url" text;--> statement-breakpoint
ALTER TABLE "hotel_links" ADD COLUMN IF NOT EXISTS "page_rejected_name" text;--> statement-breakpoint
ALTER TABLE "hotel_links" ADD COLUMN IF NOT EXISTS "page_rejected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hotel_links" DROP CONSTRAINT IF EXISTS "hotel_links_page_rejected_check";--> statement-breakpoint
ALTER TABLE "hotel_links" ADD CONSTRAINT "hotel_links_page_rejected_check" CHECK (char_length("hotel_links"."page_rejected_url") <= 500 and char_length("hotel_links"."page_rejected_name") <= 200 and ("hotel_links"."page_rejected_url" is null) = ("hotel_links"."page_rejected_name" is null) and ("hotel_links"."page_rejected_url" is null) = ("hotel_links"."page_rejected_at" is null));
