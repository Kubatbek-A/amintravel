-- drizzle-kit (`db:generate --name hotel_links_shown`) by schema.ts, then made safe to run again by
-- hand (stage 10, part 49; the task of 01.12.2026, item 1 — the owner: the night's searches of the
-- links only of the hotels really shown): when a hotel was last shown to a customer or opened by a
-- manager, and how many times. Additions only. The hotels the conversations were shown (their
-- numbers, `conversation_offers`: the offers of the last 30 days) are marked once — the time of the
-- latest showing and how many — so the night does not start from nothing; a hotel marked already
-- is left as it is.
ALTER TABLE "hotel_links" ADD COLUMN IF NOT EXISTS "shown_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hotel_links" ADD COLUMN IF NOT EXISTS "shown_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hotel_links" DROP CONSTRAINT IF EXISTS "hotel_links_shown_count_check";--> statement-breakpoint
ALTER TABLE "hotel_links" ADD CONSTRAINT "hotel_links_shown_count_check" CHECK ("hotel_links"."shown_count" >= 0);--> statement-breakpoint
UPDATE "hotel_links" AS h SET "shown_at" = s."last", "shown_count" = s."times"
FROM (
  SELECT coalesce(o."hotel_key", o."supplier_id"::text || ':' || o."hotel_external_id") AS "key",
    max(co."shown_at") AS "last", count(*)::integer AS "times"
  FROM "conversation_offers" co
  JOIN "offers" o ON o."id" = co."offer_id"
  GROUP BY 1
) AS s
WHERE h."shown_at" IS NULL AND s."key" = h."supplier_id"::text || ':' || h."external_id";
