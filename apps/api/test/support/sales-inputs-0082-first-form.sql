-- By hand (stage 10, part 42; the dialogue of 01.12.2026 - a search of five as one room before the
-- rooms were known, the photos sent unasked, room only first, «уточнит менеджер» of a bed three
-- times): a new version of the ACTIVE `system.sales` (src/ai/prompt-additions.ts:
-- SALES_INPUTS_LINES, SALES_INPUTS - the same texts, a test compares them): the line of 0058 of the
-- bed and the rooms replaced, the block «Исходные данные, фото, питание и места детям» added at its
-- end only while the text has not its first line. An administrator's text without the line gets
-- the block alone; the same text as the active one (the migration run again) - nothing changes;
-- else the active version off (the partial unique index of one active version allows no moment
-- with two) and the copy the next version, active. The version before stays in the history. No
-- change of the schema.
CREATE TEMPORARY TABLE "prompts_0082" AS
SELECT replace("content",
  $prompt$- До поиска не спрашивай о кровати ребёнку и номерах: другой уровень отелей предложи по найденному.$prompt$,
  $prompt$- До поиска не спрашивай о кровати ребёнку: номер с местом каждому ребёнку код подбирает сам. Номера большой компании (взрослых трое и больше или всех пятеро и больше) спроси до поиска.$prompt$)
  || CASE WHEN position($prompt$Исходные данные, фото, питание и места детям (дополнение к правилам выше).$prompt$ IN "content") = 0
    THEN E'\n\n' || $prompt$Исходные данные, фото, питание и места детям (дополнение к правилам выше).
- До первого поиска нужны: направление, даты или месяц, число ночей, кто едет и возраст каждого ребёнка; у большой компании - кто с кем в номерах.
- Чего-то нет - спроси всё недостающее одним сообщением, а не по вопросу за ход; бюджет, звёзды и питание - необязательной строкой в том же сообщении.
- Пока обязательного нет, не ищи и цены, даже «от», не называй; клиент назвал всё сразу - ищи сразу.
- Город вылета не спрашивай, если клиент его не назвал.
- Фото отправляй, только когда клиент сам просит фото отеля или номера; со списком и с советом фото сам не отправляй.
- Варианты без питания (Room Only) сам не предлагай, пока клиент не попросит.
- Есть дети - номер с местом каждому ребёнку код подбирает сразу: о кровати отвечай по child_bed, не перепроверяй и не извиняйся.$prompt$
    ELSE '' END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0082"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
-- A text the change would make longer than a prompt may be (`prompts_content_check`: 20 000
-- characters; the text of a fresh database: 17 279 after 0081, 18 222 after this) is left as it
-- is - the deploy never fails for it; the rules of the code (AI_RULES) say the same in short.
DELETE FROM "prompts_0082" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0082");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0082";--> statement-breakpoint
DROP TABLE "prompts_0082";
