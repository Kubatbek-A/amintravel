-- By hand (stage 10, part 38; the live `ai-eval` ru-150 of 28.11 after part 37: «ребёнку 8» after
-- a Kyrgyz message was read as Russian, the line of the turn said so as a hint, the line of 0077
-- said the hint is «only a hint», and the reply went in Kyrgyz): a new version of the ACTIVE
-- `system.style` with the line of the language of the block of 0077 replaced - the firm line of
-- the turn «Последнее сообщение клиента - на …» is no hint, «Язык клиента, по оценке системы» a
-- hint when the last message told no language (src/ai/prompt-additions.ts, STYLE_LANGUAGE_LINE:
-- the same texts, a test compares them). As 0066: the copy of the active text with the line
-- replaced; the same as the active text (no such line - an administrator's text, or the migration
-- run again) - nothing changes; else the active version off (the partial unique index of one
-- active version allows no moment with two) and the copy the next version, active. The version
-- before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0078" AS
SELECT replace(
  "content",
  $prompt$- Строка «Язык клиента, по оценке системы» - только подсказка: язык последнего сообщения клиента главнее.$prompt$,
  $prompt$- Строка хода «Последнее сообщение клиента - на …» - не подсказка: отвечай на этом языке. Строка «Язык клиента, по оценке системы» - подсказка, когда последнее сообщение язык не показало.$prompt$) AS "content"
FROM "prompts"
WHERE "key" = 'system.style' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0078"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.style' AND "active");--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.style' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0078");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.style', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.style'), "content", true
FROM "prompts_0078";--> statement-breakpoint
DROP TABLE "prompts_0078";
