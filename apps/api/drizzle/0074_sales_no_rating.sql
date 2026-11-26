-- By hand (stage 10, part 35a; the owner, 2026-11-26: «не надо указывать и говорить про рейтинг на
-- букинге»; the dialogue of 26.11: «Twinpalms Phuket выделяется оценкой гостей 9.3/10 на
-- Booking.com»): a new version of the ACTIVE `system.sales` with the two lines of the rating of the
-- guests changed (src/ai/prompt-additions.ts, SALES_RATING_LINES) and the block «Рейтинг и отзывы»
-- at its end (SALES_NO_RATING: the same texts, a test compares them), only while the text has not
-- the first line of the block: an administrator's text without the lines gets the block alone, and
-- run again the migration changes nothing. The active version off first (the partial unique index
-- of one active version allows no moment with two); the version before stays in the history. No
-- change of the schema.
CREATE TEMPORARY TABLE "prompts_0074" AS
SELECT replace(replace("content", $prompt$ Хотят спокойно отдохнуть - высокая оценка гостей.$prompt$, ''),
  $prompt$11. Сомневается в отеле - покажи: оценка гостей, фото, ссылка на отель.$prompt$,
  $prompt$11. Сомневается в отеле - покажи: фото, ссылка на отель.$prompt$)
  || E'\n\n' || $prompt$Рейтинг и отзывы (дополнение к правилам выше).
- Оценку гостей, рейтинг и число отзывов отеля не называй: цифр («9,3», «/10») и сайтов с оценками (Booking.com) в ответах инструментов нет, не придумывай их.
- Клиент спрашивает рейтинг или отзывы - ответь, что отзывы гостей можно посмотреть на странице отеля по ссылке (пришли hotel_link из get_offer_details), или предложи уточнить у менеджера.
- Отель советуй по данным варианта (agency_advice, beach_line, room_choice, meal, stars), а не по отзывам.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Рейтинг и отзывы (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0074");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0074";--> statement-breakpoint
DROP TABLE "prompts_0074";
