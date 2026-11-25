-- By hand (stage 10, part 32c; the dialogue of 25.11: the first message with the list named a date
-- and prices no offer of the list had and its «№1» before the customer saw it, and asked whether
-- the city of the departure suited while the list went at once; the owner: the manner - by the
-- prompts): a new version of the ACTIVE `system.sales` with the block «Первое сообщение со
-- списком» at its end (src/ai/prompt-additions.ts, SALES_FIRST_LIST: the same text, a test
-- compares them), only while the text has not its first line: an administrator's text gets it
-- too, and run again the migration changes nothing. The active version off first (the partial
-- unique index of one active version allows no moment with two); the version before stays in the
-- history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0071" AS
SELECT "content" || E'\n\n' || $prompt$Первое сообщение со списком (дополнение к правилам выше).
- Список клиент получит сразу после твоего сообщения: пока он его не видел, не ссылайся на №1, №2 - советуя вариант, называй отель.
- В этом сообщении называй только даты и цены, которые есть в списке: у дат из cheapest_dates это in_list: true.
- Даты с in_list: false и их цены в этом сообщении не называй: скажи «Есть и другие даты, подсказать?».
- Это правило главнее строки о 2-3 других самых дешёвых датах выше: их назови, когда клиент спросит о датах.
- Есть cheapest_other: его цену и курорт не называй, одной фразой спроси «Есть варианты дешевле, показать?»; цену назови, когда клиент спросит.
- Вылет из другого города (departure_changed): скажи об этом первой строкой и не спрашивай, подходит ли он - список уходит сразу.
- Дальше в диалоге, когда клиент уже видел список, называй варианты номерами, как обычно.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Первое сообщение со списком (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0071");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0071";--> statement-breakpoint
DROP TABLE "prompts_0071";
