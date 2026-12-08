-- By hand (stage 10, part 71; task 12, item 26 - the owner: «И должно сразу распределяться, что за
-- фото: номер, пляж, фасад, еда, развлечения и т.д. И номера должны быть по категориям»): a new
-- version of the ACTIVE `system.sales` (src/ai/prompt-additions.ts: SALES_PHOTOS - the same text, a
-- test compares them): the block «Фото отеля и номеров» added at its end only while the text has
-- not its first line. The same text as the active one (the migration run again) - nothing changes;
-- a text the block would make longer than a prompt may be (`prompts_content_check`: 20 000
-- characters) is left as it is - the deploy never fails for it; else the active version off (the
-- partial unique index of one active version allows no moment with two) and the copy the next
-- version, active. The version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0121" AS
SELECT "content" || E'\n\n' || $prompt$Фото отеля и номеров (дополнение к правилам выше).
- Фото отправляй, только когда клиент сам просит, и именно то, что он просит: отель, номер этого варианта или вид - пляж, бассейн, территория, ресторан и еда, бар, развлечения, для детей, спа и спорт.
- «Как разместят с ребёнком», «где доп. кровать», «номер на троих» - фото номера этой категории: на одного, двоих, троих, с детьми, с доп. кроватью, смежные.
- Фото категории с example: true - пример номера такой вместимости в этом отеле, а не обязательно номер тура: так и скажи и назови тип номера; с tour_room: true - это номер тура.
- Другой номер за номер тура не выдавай: фото именно этого номера нет - скажи одной строкой; есть example_show - предложи показать пример номера на этот состав.
- Таких фото нет - скажи одной строкой, другие фото вместо них не отправляй. Прислать фото позже не обещай.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Фото отеля и номеров (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
DELETE FROM "prompts_0121" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0121");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0121";--> statement-breakpoint
DROP TABLE "prompts_0121";
