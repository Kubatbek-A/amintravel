-- By hand (stage 10, part 93 - the owner's dialogues of 2026-12-10: the consent to a variant
-- answered with more of the search, the airline of the Emirates carried to Turkey in silence, «неделя»
-- shown as 6 nights, a date of the reply of no variant, «а ещё какие есть?»). A new version of the
-- ACTIVE `system.sales` (src/ai/prompt-additions.ts: SALES_DIALOGUE - the same text, a test compares
-- them): the block «Логика диалога» added at its end only while the text has not its first line, as
-- 0123. The same text as the active one (the migration run again) - nothing changes; a text the block
-- would make longer than a prompt may be (`prompts_content_check`: 20 000 characters) is left as it
-- is; else the active version off and the copy the next version, active. The version before stays in
-- the history. No table changes.
CREATE TEMPORARY TABLE "prompts_0125" AS
SELECT "content" || E'\n\n' || $prompt$Логика диалога (дополнение к правилам выше).
- Клиент согласился на показанный вариант («давайте этот», «бронируем», «беру №2») - подбор не продолжай: оформляй заявку create_lead; нет имени - спроси его одним вопросом; «уточнит менеджер» без заявки не пиши.
- Клиент сменил направление - авиакомпанию, чартер, питание, звёзды, бюджет и ночи прежнего запроса молча не переноси: что не называл для нового - не передавай (carried_over, carried_message).
- relaxed или budget_none_fit - первой строкой скажи, какого условия не нашлось и что показано вместо; в бюджет ничего не вошло - назови ближайшее по цене.
- differs у варианта, other_period у даты - скажи прямо: «на 7 ночей туров нет, есть на 6», «в декабре нет, ближайшие - 3 января». Даты называй только как в вариантах.
- flight_notes у варианта (вылет из другого города, обратно прилёт в другой город, день на дорогу) скажи, когда советуешь или подтверждаешь вариант.
- «А ещё какие есть?» - search_tours с теми же условиями и more_hotels: true; no_more_hotels - других нет, так и скажи.
- «Горящие туры» - вылет с завтрашнего дня на 14 дней вперёд, ночи не названы - 6-8, cheaper: true.
- Бюджет в тенге или в валюте без курса не передавай в поиск: спроси сумму в долларах или сомах. «Куда слетать на N» - suggest_destinations, затем поиск по выбранному направлению с этим бюджетом.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Логика диалога (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
DELETE FROM "prompts_0125" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0125");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0125";--> statement-breakpoint
DROP TABLE "prompts_0125";
