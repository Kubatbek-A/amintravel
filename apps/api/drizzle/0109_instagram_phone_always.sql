-- By hand (stage 10, part 55; the owner, 2026-12-07: «телефон в инстаграм спрашивать всегда»; a
-- refusal - asked a second time with the reason, then the lead without it, «Телефон не дал» for
-- the manager): a new version of the ACTIVE `system.channel.instagram` (src/ai/prompt-additions.ts:
-- INSTAGRAM_PHONE_LINES - the same texts, a test compares them): the lines of 0065 on asking once
-- and leading without the phone replaced; create_lead holds the same rule in the code. A line an
-- administrator changed is not found and stays; the same text as the active one (the migration run
-- again) - nothing changes; a text longer than a prompt may be (20 000 characters) is left as it
-- is; else the active version off (the partial unique index of one active version allows no moment
-- with two) and the copy the next version, active. The version before stays in the history. No
-- change of the schema.
CREATE TEMPORARY TABLE "prompts_0109" AS
SELECT replace(replace(replace(replace("content",
    $prompt$- Номер неизвестен - попроси его один раз за диалог, к месту и с причиной.$prompt$,
    $prompt$- Номер неизвестен - для заявки спрашивай его всегда, к месту и с причиной; известный номер повторно не спрашивай.$prompt$),
    $prompt$- Клиент сам назвал имя, а о телефоне ты ещё не спрашивал: до заявки попроси номер одной строкой.$prompt$,
    $prompt$- Клиент назвал имя без номера: до заявки попроси номер отдельной строкой.$prompt$),
    $prompt$- Номер, который клиент написал для заявки, передай в create_lead в customer_phone, с кодом страны.$prompt$,
    $prompt$- Номер, который клиент написал для заявки, передай в create_lead в customer_phone, с кодом страны; номер без кода (0555 123 456) - киргизский, +996; непонятный номер переспроси один раз.$prompt$),
    $prompt$- Клиент не дал номер или отказал: не переспрашивай и оформляй заявку без телефона (customer_phone: null).$prompt$,
    $prompt$- Клиент не дал номер или отказал: попроси второй раз и объясни зачем - без номера менеджер не сможет позвонить и ответит только здесь, в Instagram.
- Отказал второй раз: оформляй заявку без телефона (customer_phone: null) - менеджер увидит пометку «Телефон не дал»; клиента из-за номера не теряй.$prompt$) AS "content"
FROM "prompts"
WHERE "key" = 'system.channel.instagram' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0109"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.channel.instagram' AND "active");--> statement-breakpoint
DELETE FROM "prompts_0109" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.channel.instagram' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0109");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.channel.instagram', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.channel.instagram'), "content", true
FROM "prompts_0109";--> statement-breakpoint
DROP TABLE "prompts_0109";
