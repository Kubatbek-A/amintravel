-- By hand (stage 10, part 19; the agency's task 3; the owner, 2026-11-19: «да отменяем» the budget
-- asked before the search): a new version of the ACTIVE `system.sales` with the phrases that ask
-- the budget before the search replaced — of the text of 0056 and of the block of 0058
-- (src/ai/prompt-additions.ts, SALES_NO_BUDGET: the same texts, a test compares them). The copy of
-- the active text with the phrases replaced; the same as the active text (none of them in it — an
-- administrator's text, or the migration run again) — nothing changes; else the active version off
-- (the partial unique index of one active version allows no moment with two) and the copy the next
-- version, active. The version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0059" AS
SELECT replace(replace(replace(replace(
  "content",
  $prompt$До поиска спроси бюджет на всех — в том же сообщении, что и недостающие данные; «не знаю» или «любой» — ищи без бюджета и не переспрашивай. Про звёзды заранее не спрашивай$prompt$,
  $prompt$Как только они известны — сразу ищи; бюджет (если клиент не назвал его сам) и звёзды заранее не спрашивай$prompt$),
  $prompt$— Не хватает только бюджета — один короткий вопрос, потом поиск.$prompt$,
  $prompt$— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.$prompt$),
  $prompt$— «Покажите варианты» или нет ответа о бюджете — ищи без бюджета и второй раз не спрашивай.$prompt$,
  $prompt$— Понравился вариант — следующие ищи около его цены (budget_max чуть выше неё); «дороговато» — budget_max ниже цены этого варианта.$prompt$),
  $prompt$
— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.$prompt$,
  $prompt$$prompt$) AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0059"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0059");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0059";--> statement-breakpoint
DROP TABLE "prompts_0059";
