-- drizzle-kit (`db:generate --name beach_line`) by schema.ts, then made safe to run again (stage
-- 10, part 7; the agency's correction 3): the line of the beach of a hotel of the agency's list —
-- 1 the first, 2 the second, 3 the third and farther — never of a chain. Unknown (null) for every
-- row until the agency fills it in «AI → Отели турфирмы».
ALTER TABLE "priority_hotels" ADD COLUMN IF NOT EXISTS "beach_line" smallint;--> statement-breakpoint
ALTER TABLE "priority_hotels" DROP CONSTRAINT IF EXISTS "priority_hotels_beach_line_check";--> statement-breakpoint
ALTER TABLE "priority_hotels" ADD CONSTRAINT "priority_hotels_beach_line_check" CHECK ("priority_hotels"."beach_line" is null or ("priority_hotels"."beach_line" between 1 and 3 and "priority_hotels"."kind" = 'hotel'));
