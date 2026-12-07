-- By hand (stage 10, part 60; the owner of 07.12.2026: «Можно ли делать пересчёт и уже отдавать
-- конечную сумму?»): a new version of the ACTIVE `system.sales` (src/ai/prompt-additions.ts:
-- SALES_GDS_PRICE - the same text, a test compares them): the block «Цена регулярного рейса» added
-- at its end only while the text has not its first line. The same text as the active one (the
-- migration run again) - nothing changes; a text the block would make longer than a prompt may be
-- (`prompts_content_check`: 20 000 characters) is left as it is - the deploy never fails for it;
-- else the active version off (the partial unique index of one active version allows no moment
-- with two) and the copy the next version, active. The version before stays in the history. No
-- change of the schema.
CREATE TEMPORARY TABLE "prompts_0108" AS
SELECT "content" || E'\n\n' || $prompt$Цена регулярного рейса (дополнение к правилам выше).
- Есть flight_fare - туроператор посчитал price с рейсами flight_there и flight_back: называй цену вместе с этими рейсами (номер, время) и багажом; прежнюю цену списка больше не называй.
- Есть other_flights - скажи одной строкой его словами, рейсы и тарифы сам не перечисляй; захочет другой рейс - уточнит менеджер.
- У варианта с regular нет flight_fare - цена по поиску: окончательную цену с перелётом подтвердит менеджер.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Цена регулярного рейса (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
DELETE FROM "prompts_0108" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0108");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0108";--> statement-breakpoint
DROP TABLE "prompts_0108";
