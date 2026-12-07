-- Part 56: the usernames migration 0113 will give, «роль — будущее имя пользователя», before the
-- deploy. Read only; prints no email. The SELECT is the one of 0113_manager_usernames.sql; the test
-- manager-usernames-migration.int-spec.ts runs this file and compares. `taken_twice` must be false
-- in every row: true means 0113 fails on its unique index and the deploy stops.
-- On the server: sudo -u deploy docker compose exec -T db psql -U amin -d amin < 56-usernames-preview.sql
SELECT "role", "username", count(*) OVER (PARTITION BY "username") > 1 AS "taken_twice"
FROM (
  SELECT "role", "created_at", "id", CASE WHEN "rank" = 1 THEN "stem" ELSE left("stem", 30 - length("rank"::text)) || "rank" END AS "username"
  FROM (
    SELECT "role", "created_at", "id", "stem", row_number() OVER (PARTITION BY "stem" ORDER BY "created_at", "id") AS "rank"
    FROM (
      SELECT "role", "created_at", "id", CASE WHEN length("cleaned") >= 3 THEN "cleaned" ELSE 'user' || "ordinal" END AS "stem"
      FROM (
        SELECT "role", "created_at", "id",
          left(regexp_replace(regexp_replace(lower(split_part("email", '@', 1)), '[^a-z0-9._-]', '', 'g'), '^[._-]+', ''), 30) AS "cleaned",
          row_number() OVER (ORDER BY "created_at", "id") AS "ordinal"
        FROM "managers"
      ) AS cleaned
    ) AS stems
  ) AS ranked
) AS named
ORDER BY "created_at", "id";
