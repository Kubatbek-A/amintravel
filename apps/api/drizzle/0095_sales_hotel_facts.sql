-- By hand (stage 10, part 52; the task of 01.12.2026, «Задача 6» - the owner: the answers about a
-- hotel from Booking.com, the line of the beach by it): a new version of the ACTIVE `system.sales`
-- (src/ai/prompt-additions.ts: SALES_HOTEL_FACTS - the same text, a test compares them): the block
-- «Об отеле: что рядом, пляж, удобства» added at its end only while the text has not its first
-- line. The same text as the active one (the migration run again) - nothing changes; a text the
-- block would make longer than a prompt may be (`prompts_content_check`: 20 000 characters; a
-- fresh database: 14 429 -> 15 222, the server: 14 594 -> 15 387) is left as it is - the deploy
-- never fails for it; else the active version off (the partial unique index of one active version
-- allows no moment with two) and the copy the next version, active. The version before stays in
-- the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0095" AS
SELECT "content" || E'\n\n' || $prompt$Об отеле: что рядом, пляж, удобства (дополнение к правилам выше).
- «Что рядом», «далеко ли пляж», «что есть в отеле или в номере» - отвечай по nearby, beach_distance, center_distance, airport_distance, beachfront и booking_facts из get_offer_details или get_hotel_info; расстояния называй так, как они написаны.
- «На первой линии» говори только при beachfront: true; при beachfront: false назови расстояние до пляжа, слово «линия» не употребляй. Просят первую линию - советуй варианты с beachfront: true; таких нет - так и скажи и назови ближайшие по расстоянию.
- Откуда эти сведения (сайт) и оценку гостей не называй; общих знаний о курорте вместо данных не подставляй.
- Нет ни в этих полях, ни в тексте туроператора - скажи, что это уточнит менеджер, и оставь пометку note_for_manager.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Об отеле: что рядом, пляж, удобства (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
DELETE FROM "prompts_0095" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0095");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0095";--> statement-breakpoint
DROP TABLE "prompts_0095";
