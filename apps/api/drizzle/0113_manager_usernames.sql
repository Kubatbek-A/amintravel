-- Stage 10, part 56: accounts sign in by a username, not an email (owner, 2026-12-07). Each account
-- gets the part of its email before «@», lower-cased, with only a-z 0-9 . - _ left, no . - _ at the
-- start, at most 30 characters; shorter than 3 — `user<N>` (N: the account's place by created_at, id).
-- The same name twice: the first account (by created_at, id) keeps it, the next ones get 2, 3, ... at
-- the end. The same SELECT is in docs/superpowers/plans/2026-11-17-stage-10/56-usernames-preview.sql.
-- The email column and its unique index stay for one release (the release before reads them while a
-- deploy runs and after a rollback); the column only becomes optional, new accounts have none. A
-- separate migration of the next release drops them. Sessions and passwords are not touched. Should two rules still give one name (an `ana2@` next to a
-- second `ana@`), the unique index below fails and the whole migration rolls back.
ALTER TABLE "managers" ADD COLUMN IF NOT EXISTS "username" text;--> statement-breakpoint
UPDATE "managers" AS m SET "username" = named."username"
FROM (
  SELECT "id", CASE WHEN "rank" = 1 THEN "stem" ELSE left("stem", 30 - length("rank"::text)) || "rank" END AS "username"
  FROM (
    SELECT "id", "stem", row_number() OVER (PARTITION BY "stem" ORDER BY "created_at", "id") AS "rank"
    FROM (
      SELECT "id", "created_at", CASE WHEN length("cleaned") >= 3 THEN "cleaned" ELSE 'user' || "ordinal" END AS "stem"
      FROM (
        SELECT "id", "created_at",
          left(regexp_replace(regexp_replace(lower(split_part("email", '@', 1)), '[^a-z0-9._-]', '', 'g'), '^[._-]+', ''), 30) AS "cleaned",
          row_number() OVER (ORDER BY "created_at", "id") AS "ordinal"
        FROM "managers"
      ) AS cleaned
    ) AS stems
  ) AS ranked
) AS named
WHERE m."id" = named."id" AND m."username" IS NULL;--> statement-breakpoint
ALTER TABLE "managers" ALTER COLUMN "username" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "managers" DROP CONSTRAINT IF EXISTS "managers_username_check";--> statement-breakpoint
ALTER TABLE "managers" ADD CONSTRAINT "managers_username_check" CHECK ("managers"."username" ~ '^[a-z0-9][a-z0-9._-]{2,29}$');--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "managers_username_key" ON "managers" USING btree ("username");--> statement-breakpoint
ALTER TABLE "managers" ALTER COLUMN "email" DROP NOT NULL;
