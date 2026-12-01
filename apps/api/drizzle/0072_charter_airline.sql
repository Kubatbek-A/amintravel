-- By hand (stage 10, part 34b; the dialogue of 26.11: «на 7 января... чартерным рейсом» was told
-- «чартерных вариантов в подборке нет, подберёт менеджер» while the search had 9 hotels of Phuket on
-- «Air Astana block»; «С вылетом эйр астана есть варианты?» was answered by the two of five shown).
-- The tours of each direction of the night's calendar (`tours`: their SAMO ids and names - the AI's
-- search asks the supplier for the tours of a charter or of an airline by `TOURS`); drizzle-kit
-- wrote the column, IF NOT EXISTS - run again it changes nothing. And a new version of the ACTIVE
-- `system.sales` (src/ai/prompt-additions.ts, SALES_CHARTER_AIRLINE: the same texts, a test
-- compares them): the line of 0069 «конкретную авиакомпанию... предложи передать запрос менеджеру»
-- replaced - a charter or an airline asked is a new search with its condition, the manager only
-- when it found nothing, «чартерных нет» only when the whole search has none; a text without that
-- line (an administrator's) gets the new lines at its end under their title; a text with them
-- already - nothing. The active version off first (the partial unique index of one active version
-- allows no moment with two); the version before stays in the history.
ALTER TABLE "destination_calendar" ADD COLUMN IF NOT EXISTS "tours" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE TEMPORARY TABLE "prompts_0072" AS
SELECT CASE
  WHEN position($prompt$- Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер, и предложи передать запрос менеджеру.$prompt$ IN "content") > 0
  THEN replace("content", $prompt$- Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер, и предложи передать запрос менеджеру.$prompt$, $prompt$- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours с теми же условиями и charter_only: true; называет авиакомпанию («эйр астана», «Air Astana», «скат») - новый search_tours с airline латиницей, как в названиях туров. Не отвечай по прежнему списку.
- Поиск с этим условием нашёл варианты (flight_asked_found больше 0) - список уходит клиенту: скажи, что это варианты на чартере или на этой авиакомпании.
- Ничего не нашёл: есть flight_dates - назови эти даты с ценой «от» и предложи посмотреть; flight_dates пустой - скажи, что на эти даты такого перелёта нет, и предложи передать запрос менеджеру.
- Клиент просит именно регулярный рейс, а в списке такого нет - предложи передать запрос менеджеру.
- «Чартерных нет», «в подборке только регулярные рейсы» пиши, только когда charter_hotels: 0 - чартеров нет во всём поиске; есть charter_dates - назови эти даты чартера. charter_hotels больше 0, а в списке есть regular_flight: true - чартеров меньше, чем мест в списке: не говори, что чартеров нет.$prompt$)
  ELSE "content" || E'\n\n' || $prompt$Чартер и авиакомпания (дополнение к правилам выше).$prompt$ || E'\n' || $prompt$- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours с теми же условиями и charter_only: true; называет авиакомпанию («эйр астана», «Air Astana», «скат») - новый search_tours с airline латиницей, как в названиях туров. Не отвечай по прежнему списку.
- Поиск с этим условием нашёл варианты (flight_asked_found больше 0) - список уходит клиенту: скажи, что это варианты на чартере или на этой авиакомпании.
- Ничего не нашёл: есть flight_dates - назови эти даты с ценой «от» и предложи посмотреть; flight_dates пустой - скажи, что на эти даты такого перелёта нет, и предложи передать запрос менеджеру.
- Клиент просит именно регулярный рейс, а в списке такого нет - предложи передать запрос менеджеру.
- «Чартерных нет», «в подборке только регулярные рейсы» пиши, только когда charter_hotels: 0 - чартеров нет во всём поиске; есть charter_dates - назови эти даты чартера. charter_hotels больше 0, а в списке есть regular_flight: true - чартеров меньше, чем мест в списке: не говори, что чартеров нет.$prompt$
END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours с теми же условиями и charter_only: true; называет авиакомпанию («эйр астана», «Air Astana», «скат») - новый search_tours с airline латиницей, как в названиях туров. Не отвечай по прежнему списку.$prompt$ IN "content") = 0;--> statement-breakpoint
-- Never over a prompt's 20 000 characters (stage 10, part 47: run again over the text of 0089, whose
-- line this one looks for is changed, the lines would be added once more) - as 0061 and 0081-0089.
DELETE FROM "prompts_0072" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0072");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0072";--> statement-breakpoint
DROP TABLE "prompts_0072";
