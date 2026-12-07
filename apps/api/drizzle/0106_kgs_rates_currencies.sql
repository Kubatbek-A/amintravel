-- By hand (stage 10, part 59; the owner of 07.12.2026: «оставить валюты только сом, доллар и
-- евро»): the rates of roubles and tenge go from the stored `business.kgsRates` (the server had
-- `{"USD": 87.5, "EUR": 100, "RUB": 1.4, "KZT": 0.2}`), else the value would no longer pass its
-- schema and no rate at all would be in force. The change is in the history (no administrator:
-- `manager_id` empty). A value without them — nothing changes (the migration run again too).
INSERT INTO "settings_history" ("key", "old_value", "new_value")
SELECT "key", "value", "value" - 'RUB' - 'KZT'
FROM "settings"
WHERE "key" = 'business.kgsRates' AND jsonb_typeof("value") = 'object'
  AND ("value" ? 'RUB' OR "value" ? 'KZT');--> statement-breakpoint
UPDATE "settings"
SET "value" = "value" - 'RUB' - 'KZT', "updated_by" = NULL, "updated_at" = now()
WHERE "key" = 'business.kgsRates' AND jsonb_typeof("value") = 'object'
  AND ("value" ? 'RUB' OR "value" ? 'KZT');
