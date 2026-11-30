-- By hand (stage 10, part 40; the owner, 2026-11-30: a search waits for its suppliers 90 s): the
-- time of one request to a supplier (`search.supplierTimeoutSeconds`, its default now 90) stored
-- below 90 - it is 30 on the server - becomes 90, so that a request that waited for a slot is not
-- cut before the search is; the change is written to the history of the settings without a
-- manager. A value of 90 and more stays; run again - nothing changes. No change of the schema.
INSERT INTO "settings_history" ("key", "old_value", "new_value", "manager_id")
SELECT "key", "value", '90'::jsonb, NULL
FROM "settings"
WHERE "key" = 'search.supplierTimeoutSeconds'
  AND jsonb_typeof("value") = 'number'
  AND ("value" #>> '{}')::numeric < 90;--> statement-breakpoint
UPDATE "settings" SET "value" = '90'::jsonb, "updated_by" = NULL
WHERE "key" = 'search.supplierTimeoutSeconds'
  AND jsonb_typeof("value") = 'number'
  AND ("value" #>> '{}')::numeric < 90;
