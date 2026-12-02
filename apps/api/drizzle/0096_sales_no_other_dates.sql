-- By hand (stage 10, part 52; the owner of 02.12.2026: «"Есть варианты дешевле, показать?" - давай
-- такие фразы уберем из подборок», «про другие даты тоже убери»): a new version of the ACTIVE
-- `system.sales` (src/ai/prompt-additions.ts: SALES_NO_OFFERS_LINES - the same texts, a test
-- compares them): the line of the dates out of the list says no more «Есть и другие даты,
-- подсказать?» - the answer with the list names no other date and offers none, and tells them only
-- when the customer asks. The text without the line (an administrator's) stays as it is; the same
-- text as the active one (the migration run again) - nothing changes; a text the change would make
-- longer than a prompt may be (`prompts_content_check`: 20 000 characters) is left as it is; else
-- the active version off (the partial unique index of one active version allows no moment with
-- two) and the copy the next version, active. The version before stays in the history. No change
-- of the schema.
CREATE TEMPORARY TABLE "prompts_0096" AS
SELECT replace("content",
    $prompt$- Даты с in_list: false и их цены в этом сообщении не называй: скажи «Есть и другие даты, подсказать?».$prompt$,
    $prompt$- Даты с in_list: false и их цены в этом сообщении не называй и подсказать другие даты не предлагай; называй их, только когда клиент сам спрашивает о других датах («а на другие числа?», «когда дешевле?», «на неделю позже») - по cheapest_dates или новым поиском.$prompt$) AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0096"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
DELETE FROM "prompts_0096" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0096");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0096";--> statement-breakpoint
DROP TABLE "prompts_0096";
