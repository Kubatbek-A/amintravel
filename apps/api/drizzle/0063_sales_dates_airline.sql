-- By hand (stage 10, part 24; the agency's tasks 3 and 8 of 23.11: «в январе только 27-е» while the
-- dates of the window had four; the airline asked of one variant, then «у остальных тоже»; the
-- owner, 2026-11-23: the manner — by the prompts): a new version of the ACTIVE `system.sales` = its
-- text, a blank line and the block «Даты и авиакомпания списка» (src/ai/prompt-additions.ts,
-- SALES_DATES_AIRLINE: the same text, a test compares them) — only while the active text has not
-- the block's first line, as 0061: an administrator's text gets the block too; run again, it adds
-- nothing. The active version off first (the partial unique index of one active version allows no
-- moment with two); the version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0063" AS
SELECT "content" || E'\n\n' || $prompt$Даты и авиакомпания списка (дополнение к правилам выше).
— Не пиши «только на эту дату» и «других дат нет», если поля dates нет или в нём больше одной даты.
— Список на одну дату, а в dates есть другие — назови дату списка и одной строкой другие даты из dates с ценой «от».
— Есть dates_room — цены dates за один номер этого состава: так и скажи.
— У всех вариантов списка одна airline — она уже в шапке списка: в ответе её не повторяй.
— Клиент спросил об авиакомпании — ответь сразу про все варианты списка по их airline, а не про один.
— У варианта airline null — скажи, что его авиакомпанию подтвердит менеджер.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Даты и авиакомпания списка (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0063");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0063";--> statement-breakpoint
DROP TABLE "prompts_0063";
