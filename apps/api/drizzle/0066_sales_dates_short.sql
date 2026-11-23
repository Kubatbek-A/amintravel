-- By hand (stage 10, part 27; the live `ai-eval` of 23.11 after parts 22-26: the reply with the
-- list named every other date of the window in one line, eleven of them - `reply_too_long`,
-- `style_lines` in ru-124, ru-125, ru-37): a new version of the ACTIVE `system.sales` with the
-- line of the other dates of the block of 0063 (its dashes short since 0064) replaced - 2-3
-- cheapest other dates of cheapest_dates with the price «от», the rest without a list, every date
-- only when the customer asks (src/ai/prompt-additions.ts, SALES_DATES_SHORT: the same texts, a
-- test compares them). As 0059: the copy of the active text with the line replaced; the same as
-- the active text (no such line - an administrator's text, or the migration run again) - nothing
-- changes; else the active version off (the partial unique index of one active version allows no
-- moment with two) and the copy the next version, active. The version before stays in the
-- history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0066" AS
SELECT replace(
  "content",
  $prompt$- Список на одну дату, а в dates есть другие - назови дату списка и одной строкой другие даты из dates с ценой «от».$prompt$,
  $prompt$- Список на одну дату, а в dates есть другие - назови дату списка и 2-3 другие самые дешёвые даты из cheapest_dates с ценой «от».
- Остальные даты не перечисляй: скажи «есть и другие даты января», а все даты называй, только если клиент попросит.$prompt$) AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0066"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0066");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0066";--> statement-breakpoint
DROP TABLE "prompts_0066";
