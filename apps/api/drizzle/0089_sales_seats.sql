-- By hand (stage 10, part 47; the dialogue of 01.12.2026 - «а это чартерные рейсы?» told «в данных
-- не уточнено» of a block tour, «по этому отелю мест мало» of few seats on the flight there, the
-- excursion and the New Year dinner not told): a new version of the ACTIVE `system.sales`
-- (src/ai/prompt-additions.ts: SALES_SEATS_LINES, SALES_SEATS - the same texts, a test compares
-- them): the two lines of regular_flight of 0069 and its words in the line of 0072 replaced by
-- flight_kind; «чартером» of the request of 0072 is a request instead of what is shown, never the
-- question «а первый чартером?»; the block «Места, вид рейса, экскурсия и ужин» added at its end only while the text
-- has not its first line. An administrator's text without the lines gets the block alone; the
-- same text as the active one (the migration run again) - nothing changes; else the active version
-- off (the partial unique index of one active version allows no moment with two) and the copy the
-- next version, active. The version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0089" AS
SELECT replace(
  replace(
    replace(
      replace("content",
        $prompt$- Вариант с regular_flight: true летит регулярным рейсом: чартера у этого отеля на эти даты нет.$prompt$,
        $prompt$- Вид рейса - flight_kind варианта: charter - чартер, regular - регулярный рейс (чартера у этого отеля на эти даты нет); весь список - flight_kinds.$prompt$),
      $prompt$- О таком варианте прямо скажи клиенту, что перелёт регулярным рейсом, а точный рейс и время подтвердит менеджер.$prompt$,
      $prompt$- О варианте с regular прямо скажи, что перелёт регулярным рейсом. Спросили о показанном, чартер ли это, - ответь сразу по flight_kind про все варианты, без нового поиска: «Да, все варианты на чартерном рейсе Air Astana» или «№1-№3 - чартер, №4 - регулярный рейс»; «не уточнено» и «уточнит менеджер» о виде рейса не пиши. Точный рейс и время подтвердит менеджер.$prompt$),
    $prompt$а в списке есть regular_flight: true - чартеров меньше$prompt$,
    $prompt$а в списке есть flight_kind: regular - чартеров меньше$prompt$),
  $prompt$- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours с теми же условиями и charter_only: true;$prompt$,
  $prompt$- Клиент просит чартер вместо показанного («хочу чартерным рейсом», «найдите чартером») - сразу новый search_tours с теми же условиями и charter_only: true; вопрос о показанном («это чартер?», «а первый чартером?») - не просьба: ответ по flight_kind, без поиска;$prompt$)
  || CASE WHEN position($prompt$Места, вид рейса, экскурсия и ужин (дополнение к правилам выше).$prompt$ IN "content") = 0
    THEN E'\n\n' || $prompt$Места, вид рейса, экскурсия и ужин (дополнение к правилам выше).
- «Мест мало» - о том, к чему относится поле: flight_seats - о рейсе, hotel_places - об отеле; «по этому отелю мест мало», когда мало только на рейсе, не пиши.
- Есть flight_seats_all - мало мест на рейсе у всех вариантов: скажи это один раз про весь список («На этот рейс мест осталось мало»).
- «Места есть» сам не говори: только на вопрос клиента о местах, по этим полям; наличие подтвердит менеджер при брони.
- Включённую экскурсию советуемого варианта (excursions) можно назвать одной строкой как плюс тура; платные сам не предлагай.
- Спросили, что за экскурсия, - назови её, что в неё входит по program, длительность и что она в цене; чего нет в данных (время начала, гид, язык) - уточнит менеджер, не придумывай.
- Спросили о новогоднем ужине - скажи, что знаешь: обязательный ли он, день, сумма за всех («на весь состав») и уже ли она в price; на людей сумму не дели; программу и меню уточнит менеджер, оставь пометку note_for_manager.$prompt$
    ELSE '' END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0089"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
-- A text the change would make longer than a prompt may be (`prompts_content_check`: 20 000
-- characters; the text of a fresh database: 18 271 after 0088, 19 722 after this; the server's
-- 18 436 before it, 19 887 after) is left as it is - the deploy never fails for it; the fields and the rules of
-- the code (AI_RULES, the descriptions of the tools) say the same in short.
DELETE FROM "prompts_0089" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0089");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0089";--> statement-breakpoint
DROP TABLE "prompts_0089";
