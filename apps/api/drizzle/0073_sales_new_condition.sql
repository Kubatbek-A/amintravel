-- By hand (stage 10, part 34c; the dialogue of 26.11, Phu Quoc from Almaty: «эйр астаной подборку
-- отправьте» was answered «в прошлой подборке были №4 и №5» without a search, «А виндхам гарден
-- есть?» after Air Astana by №1 of another flight): a new version of the ACTIVE `system.sales` with
-- the block «Новое условие клиента» at its end (src/ai/prompt-additions.ts, SALES_NEW_CONDITION:
-- the same text, a test compares them), only while the text has not its first line: an
-- administrator's text gets it too, and run again the migration changes nothing. The lines of 0072
-- on the charter and the airline asked are not repeated. The active version off first (the partial
-- unique index of one active version allows no moment with two); the version before stays in the
-- history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0073" AS
SELECT "content" || E'\n\n' || $prompt$Новое условие клиента (дополнение к правилам выше).
- Клиент назвал новое условие - отель, даты, ночи, состав, питание, звёзды, бюджет, курорт - или просит «другие варианты», «подборку отправьте»: сразу новый поиск с этим условием и прежними остальными (search_tours; отель - find_hotel_tours) и новый список. Чартер и авиакомпания - по правилу выше.
- Авиакомпанию или чартер, названные раньше в диалоге, передавай и в следующие поиски (airline, charter_only), пока клиент их не снимет.
- На прежний список ссылайся, только когда клиент спрашивает о его вариантах (номер, «а у первого что входит?»); «в прошлой подборке были №4 и №5» вместо нового поиска не пиши.
- Клиент спрашивает об отеле («а Wyndham Garden есть?»), а в диалоге названа авиакомпания или чартер - find_hotel_tours с этим отелем, теми же датами и airline или charter_only, даже если отель был в показанной подборке с другим перелётом.
- find_hotel_tours с перелётом: found - отель есть с этим перелётом, назови цену; found_other_flight - на эти даты отель только с другими авиакомпаниями: скажи прямо («На 09.01 этот отель только с Sunday Airlines»), назови даты из flight_dates с ценой «от» и предложи их или другие отели этой авиакомпании (search_tours с airline); found_other_dates - на даты клиента нет, это ближайшие даты отеля с этим перелётом.
- list_unchanged или shown_before - новый поиск дал те же варианты, что клиент уже видел: скажи это прямо и назови, сколько их всего (flight_asked_found, иначе сколько вариантов в списке).
- Авиакомпанию варианта называй так, как в его airline: так она написана в списке клиента.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Новое условие клиента (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0073");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0073";--> statement-breakpoint
DROP TABLE "prompts_0073";
