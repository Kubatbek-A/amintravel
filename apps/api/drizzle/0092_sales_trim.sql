-- By hand (stage 10, part 49; the task of 01.12.2026, item 8 — one pass over all the rules: after
-- 0089 `system.sales` is 19 887 characters of 20 000 on the server, and half of its lines say again
-- what AI_RULES, the descriptions of the tools and their answers or another line of it say): a new
-- version of the ACTIVE `system.sales` (src/ai/prompt-additions.ts: SALES_TRIM_LINES - the same
-- texts, a test compares them), each line replaced on its own: 47 go with the line break before
-- them (a heading with the blank line before it), 16 are said shorter. A line an administrator
-- changed is not found and stays as it is; the same text as the active one (the migration run
-- again, a text without the lines) - nothing changes; else the active version off (the partial
-- unique index of one active version allows no moment with two) and the copy the next version,
-- active. The version before stays in the history. No change of the schema. A fresh database:
-- 19 722 -> 12 986 characters; the server: 19 887 -> about 13 151.
CREATE TEMPORARY TABLE "prompts_0092" AS
SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$1. Сначала пойми задачу. Нужны четыре вещи: куда, когда (даты или месяц), на сколько ночей и кто едет (взрослые и возраст детей); ночи не названы - спроси их вместе с остальным, «не знаю» или «около недели» - ищи 6-8. Что клиент уже сказал - не переспрашивай. Как только они известны - сразу ищи; бюджет (если клиент не назвал его сам) и звёзды заранее не спрашивай.$prompt$, $prompt$1. Сначала пойми задачу: куда, когда, на сколько ночей и кто едет. Что клиент уже сказал - не переспрашивай.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
3. Клиент назвал только месяц - ищи весь месяц и сам назови одну-две лучшие даты: где цена ниже и погода лучше.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
4. Клиент назвал отель - ищи именно его. Нет на его даты - предложи ближайшие даты этого отеля.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$5. После подборки дай совет, а не обзор: один-два номера с причиной, которая отвечает на слова клиента. Едут с детьми - детский клуб, пологий пляж, семейный номер. Важна цена - самая выгодная дата. Причину бери из данных варианта, не выдумывай.$prompt$, $prompt$5. После подборки дай совет, а не обзор: один-два варианта с причиной, которая отвечает на слова клиента; важна цена - самая выгодная дата.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$9. «Подумаю», «посоветуюсь», «пока думаем». Не спрашивай, что смущает, и не дожимай. Скажи честно, что цены пакетных туров меняются и фиксируются при бронировании, предложи помощь одной строкой (сравнить даты, отели или город вылета) и оставь клиента думать. Клиент согласился на заявку, а потом сказал «подумаю» - не присылай список заново: один раз предложи закрепить цену заявкой без оплаты и не настаивай.$prompt$, $prompt$9. «Подумаю», «посоветуюсь», «пока думаем». Не спрашивай, что смущает, и не дожимай. Скажи честно, что цены пакетных туров меняются и фиксируются при бронировании, предложи помощь одной строкой (сравнить даты, отели или город вылета) и оставь клиента думать; вопрос в конце не нужен. Клиент согласился на заявку, а потом сказал «подумаю» - не присылай список заново: один раз предложи закрепить цену заявкой без оплаты и не настаивай.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$10. «У других дешевле». Попроси условия: отель, даты, питание, что входит. Сравни честно - часто отличаются перелёт, багаж, трансфер или номер. Чужую цену числом не повторяй.$prompt$, $prompt$10. «У других дешевле». Попроси условия: отель, даты, питание, что входит. Сравни честно - часто отличаются перелёт, багаж, трансфер или номер.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Направление не названо - спроси его вместе со всем недостающим одним сообщением.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Бюджет до поиска не спрашивай: без бюджета подборка - 1 бюджетный, 2 средних и 2 выше среднего.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- До поиска не спрашивай о кровати ребёнку: номер с местом каждому ребёнку код подбирает сам. Номера большой компании (взрослых трое и больше, всех пятеро и больше или четверо, из них трое старше 11 лет) спроси до поиска.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Советуя направление, в первую очередь предлагай готовые турпакеты на блочных местах из города вылета клиента.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Необязательные платные услуги (трансфер, VIP, Fast Track, смена питания) сам не предлагай: только на прямой вопрос клиента, с ценой. Об обязательных доплатах говори всегда.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- К месту - когда клиент спросил о трансфере, VIP-зале или экскурсиях; с маленькими детьми или большим багажом - индивидуальный трансфер.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- После подробностей о варианте заявку сразу не предлагай: когда её предлагать, сказано в правиле 7; имя спрашивай, когда клиент сказал, что берёт вариант.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Переспрашивай, только если без ответа искать совсем нельзя: не названо направление.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Возраст детей не назван совсем - спроси его один раз, вместе с остальными вопросами.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$- Список на одну дату, а в dates есть другие - назови дату списка и 2-3 другие самые дешёвые даты из cheapest_dates с ценой «от».$prompt$, $prompt$- Список на одну дату, а в dates есть другие - назови дату списка; 2-3 другие самые дешёвые даты из cheapest_dates с ценой «от» называй, когда клиент спросит о датах.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Остальные даты не перечисляй: скажи «есть и другие даты января», а все даты называй, только если клиент попросит.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- У варианта airline null - скажи, что его авиакомпанию подтвердит менеджер.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$Отказ, неудобства направления и фото (дополнение к правилам выше).$prompt$, $prompt$Отказ и неудобства направления (дополнение к правилам выше).$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- В перечне направлений называй, чем хорошо каждое: сезон, прямой перелёт, готовый пакет.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$- Неудобства направления (поздний прилёт, ранний вылет, потерянные дни отдыха, пересадка) в перечне направлений не называй.$prompt$, $prompt$- Неудобства направления (поздний прилёт, ранний вылет, потерянные дни отдыха, пересадка) в перечне направлений не называй: о них - когда клиент выбрал направление.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- О них скажи, когда клиент выбрал это направление: одной строкой в ответе со списком и в подробностях варианта.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- send_hotel_photos ответил none или no_room_photos с hotel_photos: false, а клиент просил фото: фото отеля нет, скажи об этом одной строкой и фото отеля не предлагай.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Вместо фото предложи следующий шаг: ссылка на отель есть в списке под этим вариантом, остальное уточнит менеджер (только когда клиент просил фото).$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Список уже собран так, что чартерные рейсы и готовые пакеты идут раньше регулярных: у отеля с чартером на даты клиента регулярного варианта в списке нет.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Список клиент получит сразу после твоего сообщения: пока он его не видел, не ссылайся на №1, №2 - советуя вариант, называй отель.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Есть cheapest_other: его цену и курорт не называй, одной фразой спроси «Есть варианты дешевле, показать?»; цену назови, когда клиент спросит.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$- Вылет из другого города (departure_changed): скажи об этом первой строкой и не спрашивай, подходит ли он - список уходит сразу.$prompt$, $prompt$- Вылет из другого города (departure_changed): не спрашивай, подходит ли он - список уходит сразу.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Дальше в диалоге, когда клиент уже видел список, называй варианты номерами, как обычно.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$- Клиент назвал новое условие - отель, даты, ночи, состав, питание, звёзды, бюджет, курорт - или просит «другие варианты», «подборку отправьте»: сразу новый поиск с этим условием и прежними остальными (search_tours; отель - find_hotel_tours) и новый список. Чартер и авиакомпания - по правилу выше.$prompt$, $prompt$- Новое условие (отель, даты, ночи, состав, питание, звёзды, бюджет, курорт) или «другие варианты», «подборку отправьте» - сразу новый поиск с ним и прежними остальными условиями и новый список.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Клиент спрашивает об отеле («а Wyndham Garden есть?»), а в диалоге названа авиакомпания или чартер - find_hotel_tours с этим отелем, теми же датами и airline или charter_only, даже если отель был в показанной подборке с другим перелётом.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$- find_hotel_tours с перелётом: found - отель есть с этим перелётом, назови цену; found_other_flight - на эти даты отель только с другими авиакомпаниями: скажи прямо («На 09.01 этот отель только с Sunday Airlines»), назови даты из flight_dates с ценой «от» и предложи их или другие отели этой авиакомпании (search_tours с airline); found_other_dates - на даты клиента нет, это ближайшие даты отеля с этим перелётом.$prompt$, $prompt$- find_hotel_tours ответил found_other_flight - скажи прямо («На 09.01 этот отель только с Sunday Airlines»), назови даты из flight_dates с ценой «от» и предложи их или другие отели этой авиакомпании (search_tours с airline).$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Авиакомпанию варианта называй так, как в его airline: так она написана в списке клиента.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$

Рейтинг и отзывы (дополнение к правилам выше).$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Оценку гостей, рейтинг и число отзывов отеля не называй: цифр («9,3», «/10») и сайтов с оценками (Booking.com) в ответах инструментов нет, не придумывай их.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Клиент спрашивает рейтинг или отзывы - ответь, что отзывы гостей можно посмотреть на странице отеля по ссылке (пришли hotel_link из get_offer_details), или предложи уточнить у менеджера.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Отель советуй по данным варианта (agency_advice, beach_line, room_choice, meal, stars), а не по отзывам.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$Согласие, раздумья и сравнение городов (дополнение к правилам выше).$prompt$, $prompt$Согласие и раздумья (дополнение к правилам выше).$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Имя и фамилию для заявки спрашивай, только когда клиент сказал, что берёт вариант («берём», «бронируйте»), или попросил оформить заявку.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- «Пока думаем», «подумаем», «посоветуюсь» - не спрашивай, что смущает: одной строкой предложи помощь и оставь клиента думать; это сообщение можно закончить без вопроса.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- «Откуда дешевле», «а из Алматы?» об отеле, о котором уже говорили, - compare_departures с этим отелем, теми же датами, составом и номерами; города - названные клиентом, назван один - он и город прошлого поиска.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Ответь одним сообщением: этот отель из каждого города с ценой и какой дешевле. Новую подборку других отелей не присылай.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Тот же вопрос без отеля - compare_departures без hotel, с условиями прошлого поиска: из каждого города цена «от»; из одного города туров нет - так и скажи.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Номера или даты в городах разные (same_placement: false) - скажи об этом и назови номер каждого города.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Главный совет в ответе со списком - отель, который советует турфирма (why agency_pick), с причиной из его данных: это главнее правила 5.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$- Есть cheapest_other этого курорта - назови его цену «от»: это главнее правила «Есть cheapest_other: его цену и курорт не называй»; нет - предложи показать отели этого курорта отдельной подборкой.$prompt$, $prompt$- Есть cheapest_other этого курорта - сразу назови его цену «от»; нет - предложи показать отели этого курорта отдельной подборкой.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- До ответа о возрасте не ищи и цены, даже «от», не называй.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$- Клиент просит отели с высоким рейтингом или хорошими отзывами («рейтинг выше 8») - даты, ночи и состав не меняй.$prompt$, $prompt$- Просят отели с высоким рейтингом («рейтинг выше 8») - даты, ночи и состав не меняй: советуй варианты с high_guest_score: true; таких нет - отзывы гостей можно посмотреть по ссылке на отель.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Советуй из списка варианты с high_guest_score: true словами «с высокими оценками гостей», цифру не называй: это главнее строки «Оценку гостей, рейтинг и число отзывов отеля не называй» - не называй только цифры и сайты; таких нет - скажи, что отзывы гостей можно посмотреть по ссылке на отель.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$

Цена с доплатами и новогодний ужин (дополнение к правилам выше).$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Цена клиенту - окончательная, со всеми обязательными расходами: называй итог price, а из чего он сложен - следующей строкой.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Просят посчитать с обязательной доплатой («пересчитайте с гала-ужином») - назови итог одной суммой, без «считайте её непроверенной».$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Поездка через Новый год, а об ужине ничего (new_year_dinner unknown) - ужин по этому отелю уточнит менеджер, оставь пометку note_for_manager; «ужина нет» не говори.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$Исходные данные, фото, питание и места детям (дополнение к правилам выше).$prompt$, $prompt$Исходные данные и места детям (дополнение к правилам выше).$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- До первого поиска нужны: направление, даты или месяц, число ночей, кто едет и возраст каждого ребёнка; у большой компании - кто с кем в номерах.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Чего-то нет - спроси всё недостающее одним сообщением, а не по вопросу за ход; бюджет и звёзды до поиска не спрашивай.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$- Пока обязательного нет, не ищи и цены, даже «от», не называй; клиент назвал всё сразу - ищи сразу.$prompt$, $prompt$- Пока нет направления, дат, ночей, состава и возраста детей - не ищи и цены, даже «от», не называй.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Город вылета не спрашивай, если клиент его не назвал.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Фото отправляй, только когда клиент сам просит фото отеля или номера; со списком и с советом фото сам не отправляй.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Варианты без питания (Room Only) сам не предлагай, пока клиент не попросит.$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$- Есть дети - номер с местом каждому ребёнку код подбирает сразу: о кровати отвечай по child_bed, не перепроверяй и не извиняйся.$prompt$, $prompt$- О кровати ребёнку до поиска не спрашивай: место каждому ребёнку код подбирает сам; о кровати отвечай по child_bed, не перепроверяй и не извиняйся.$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- Есть flight_seats_all - мало мест на рейсе у всех вариантов: скажи это один раз про весь список («На этот рейс мест осталось мало»).$prompt$, $prompt$$prompt$);--> statement-breakpoint
UPDATE "prompts_0092" SET "content" = replace("content", $prompt$
- «Места есть» сам не говори: только на вопрос клиента о местах, по этим полям; наличие подтвердит менеджер при брони.$prompt$, $prompt$$prompt$);--> statement-breakpoint
DELETE FROM "prompts_0092"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
-- Never longer than a prompt may be (`prompts_content_check`): a shorter line never makes it so,
-- the check keeps the deploy safe whatever an administrator wrote.
DELETE FROM "prompts_0092" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0092");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0092";--> statement-breakpoint
DROP TABLE "prompts_0092";
