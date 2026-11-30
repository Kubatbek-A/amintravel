-- By hand (stage 10, part 41; the dialogue of 30.11 - the gala dinner of Innvista told «считайте
-- её непроверенной», no total; the owner, 2026-12-01 - the optional extras not offered, the
-- required ones always told, the final price): a new version of the ACTIVE `system.sales`
-- (src/ai/prompt-additions.ts: SALES_EXTRAS_LINES, SALES_EXTRAS - the same texts, a test compares
-- them): the line of 0058 of the extras replaced, the block «Цена с доплатами и новогодний ужин»
-- added at its end only while the text has not its first line. An administrator's text without the
-- line gets the block alone; the same text as the active one (the migration run again) - nothing
-- changes; else the active version off (the partial unique index of one active version allows no
-- moment with two) and the copy the next version, active. The version before stays in the history.
-- No change of the schema.
CREATE TEMPORARY TABLE "prompts_0081" AS
SELECT replace("content",
  $prompt$- Платные доп. услуги не перечисляй списком и не предлагай в каждом ответе: предложи одну-две к месту или когда клиент спросит.$prompt$,
  $prompt$- Необязательные платные услуги (трансфер, VIP, Fast Track, смена питания) сам не предлагай: только на прямой вопрос клиента, с ценой. Об обязательных доплатах говори всегда.$prompt$)
  || CASE WHEN position($prompt$Цена с доплатами и новогодний ужин (дополнение к правилам выше).$prompt$ IN "content") = 0
    THEN E'\n\n' || $prompt$Цена с доплатами и новогодний ужин (дополнение к правилам выше).
- Цена клиенту - окончательная, со всеми обязательными расходами: называй итог price, а из чего он сложен - следующей строкой.
- Просят посчитать с обязательной доплатой («пересчитайте с гала-ужином») - назови итог одной суммой, без «считайте её непроверенной».
- Поездка через Новый год, а об ужине ничего (new_year_dinner unknown) - ужин по этому отелю уточнит менеджер, оставь пометку note_for_manager; «ужина нет» не говори.$prompt$
    ELSE '' END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0081"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
-- A text the change would make longer than a prompt may be (`prompts_content_check`: 20 000
-- characters; the text of a fresh database: 16 737 after 0079, 17 279 after this) is left as it is - the deploy
-- never fails for it; the rule of the code (AI_RULES) says the same in short.
DELETE FROM "prompts_0081" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0081");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0081";--> statement-breakpoint
DROP TABLE "prompts_0081";
