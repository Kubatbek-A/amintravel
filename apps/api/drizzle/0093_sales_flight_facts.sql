-- By hand (stage 10, part 51; the owner of 01.12.2026: «нужно всегда корректно отвечать по доп
-- вопросам как еда в самолете, вес, время»): a new version of the ACTIVE `system.sales`
-- (src/ai/prompt-additions.ts: SALES_FLIGHT_LINES, SALES_FLIGHT - the same texts, a test compares
-- them): the time of a regular flight the booking told (flight_note) is named, the manager confirms
-- it - in the line of 0089; the block «Вопросы о перелёте» added at its end only while the text has
-- not its first line. An administrator's text without the line gets the block alone; the same text
-- as the active one (the migration run again) - nothing changes; else the active version off (the
-- partial unique index of one active version allows no moment with two) and the copy the next
-- version, active. The version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0093" AS
SELECT replace("content",
    $prompt$ Точный рейс и время подтвердит менеджер.$prompt$,
    $prompt$ Есть flight_note - назови рейс и время по flight_there и flight_back и скажи, что окончательно их подтвердит менеджер; рейса в flight_there и flight_back нет - точный рейс и время подтвердит менеджер.$prompt$)
  || CASE WHEN position($prompt$Вопросы о перелёте (дополнение к правилам выше).$prompt$ IN "content") = 0
    THEN E'\n\n' || $prompt$Вопросы о перелёте (дополнение к правилам выше).
- О перелёте (время, номер рейса, аэропорт, багаж и ручная кладь, самолёт, сколько лететь, прямой ли рейс) отвечай сразу по flight_there и flight_back варианта (get_offer_details): назови, что в них есть; «пока не подтверждено» о том, что есть в данных, не пиши.
- «Уточнит менеджер» - только о том, чего в данных нет (поле null или его нет), одной строкой после известного.
- Сравнивают перелёты или авиакомпании вариантов - вызови get_offer_details каждого и сравни по этим полям.
- Питания на борту в данных тура нет: сначала search_knowledge_base, в базе нет - уточнит менеджер; питание отеля (BB, HB, AI) - не питание в самолёте.$prompt$
    ELSE '' END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0093"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
-- A text the change would make longer than a prompt may be (`prompts_content_check`: 20 000
-- characters; the text of a fresh database: 14 429 before this, 15 274 after; the server's 14 594
-- before it, 15 439 after) is left as it is - the deploy never fails for it.
DELETE FROM "prompts_0093" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0093");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0093";--> statement-breakpoint
DROP TABLE "prompts_0093";
