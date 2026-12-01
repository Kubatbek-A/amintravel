-- By hand (stage 10, part 22; the agency's task 7 of 23.11: the bot asked the ages of the children
-- four times and never searched; the owner, 2026-11-23: «боту нужно быть гибче», the manner — by
-- the prompts): a new version of the ACTIVE `system.sales` = its text, a blank line and the block
-- «Один вопрос — один раз» (src/ai/prompt-additions.ts, SALES_FLEXIBILITY: the same text, a test
-- compares them) — only while the active text has not the block's first line, as 0058: an
-- administrator's text gets the block too; run again, it adds nothing. The active version off
-- first (the partial unique index of one active version allows no moment with two); the version
-- before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0061" AS
SELECT "content" || E'\n\n' || $prompt$Один вопрос — один раз (дополнение к правилам выше).
— Один и тот же вопрос задавай клиенту один раз.
— Клиент ответил неточно или «не знаю» — возьми разумное допущение, скажи о нём одной строкой и ищи.
— Переспрашивай, только если без ответа искать совсем нельзя: не названо направление.
— Возраст детей не назван совсем — спроси его один раз, вместе с остальными вопросами.
— Возраст назван неточно или клиент его не знает — поставь возраст сам и не переспрашивай: поиску нужен возраст каждого ребёнка числом.
— «До 12 лет», «школьники», «не знаю» — 11 лет каждому: это старшая детская категория, и цена не окажется ниже настоящей.
— «Маленькие», «дошкольники» — 5 лет; «младенец», «до 2 лет» — 1 год.
— «Подростки» без возраста — считай их взрослыми в номере родителей: цена не окажется ниже настоящей.
— Возраст взят допущением — в ответе со списком напиши об этом двумя строками: «Посчитала для детей 11 лет.» и «Напишите точный возраст — пересчитаю, цена может быть ниже.» (возраст — тот, что взят).
— Клиент потом назвал точный возраст — ищи заново с ним.
— Заявка по поиску с таким возрастом — передай этот возраст create_lead в children_ages_assumed.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Один вопрос — один раз (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
-- Stage 10, part 47: run again over a text of after 0064 (its first line has the short hyphen since)
-- the block would come once more; a text it would make longer than a prompt may be (20 000) is left
-- as it is. Applied everywhere before this line; it changes only the runs again of the tests.
DELETE FROM "prompts_0061" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0061");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0061";--> statement-breakpoint
DROP TABLE "prompts_0061";
