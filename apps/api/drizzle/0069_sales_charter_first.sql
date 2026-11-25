-- By hand (stage 10, part 31; the agency, 2026-11-25: «Лучше отправлять чартерные рейсы, а не
-- регулярные»; the owner: a scheduled flight only when there is no charter, the manner - by the
-- prompts): a new version of the ACTIVE `system.sales` with the block «Чартер и регулярный рейс»
-- at its end (src/ai/prompt-additions.ts, SALES_CHARTER: the same text, a test compares them),
-- only while the text has not its first line: an administrator's text gets it too, and run again
-- the migration changes nothing. The active version off first (the partial unique index of one
-- active version allows no moment with two); the version before stays in the history. No change of
-- the schema.
CREATE TEMPORARY TABLE "prompts_0069" AS
SELECT "content" || E'\n\n' || $prompt$Чартер и регулярный рейс (дополнение к правилам выше).
- Список уже собран так, что чартерные рейсы и готовые пакеты идут раньше регулярных: у отеля с чартером на даты клиента регулярного варианта в списке нет.
- Вариант с regular_flight: true летит регулярным рейсом: чартера у этого отеля на эти даты нет.
- О таком варианте прямо скажи клиенту, что перелёт регулярным рейсом, а точный рейс и время подтвердит менеджер.
- Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер, и предложи передать запрос менеджеру.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Чартер и регулярный рейс (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0069");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0069";--> statement-breakpoint
DROP TABLE "prompts_0069";
