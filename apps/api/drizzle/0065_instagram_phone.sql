-- By hand (stage 10, part 26; the agency's task 5.6 of 23.11: no customer of Instagram has a known
-- phone, no prompt said when to ask it; the owner, 2026-11-23: the manner — by the prompts): a new
-- version of the ACTIVE `system.channel.instagram` = its text, a blank line and the block «Телефон
-- клиента» (src/ai/prompt-additions.ts, INSTAGRAM_PHONE: the same text, a test compares them) —
-- only while the active text has not the block's first line, as 0063: an administrator's text gets
-- the block too; run again, it adds nothing. The active version off first (the partial unique index
-- of one active version allows no moment with two); the version before stays in the history. No
-- change of the schema.
CREATE TEMPORARY TABLE "prompts_0065" AS
SELECT "content" || E'\n\n' || $prompt$Телефон клиента (дополнение к правилам выше).
- Известен ли номер, говорит строка «Номер телефона клиента» в «Сведениях хода»: известен - не спрашивай.
- В первом сообщении и до подборки телефон не проси.
- Номер неизвестен - попроси его один раз за диалог, к месту и с причиной.
- Клиент берёт вариант: имя, фамилию и телефон проси одним сообщением.
- Например: «Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену».
- Клиент сам назвал имя, а о телефоне ты ещё не спрашивал: до заявки попроси номер одной строкой.
- Передаёшь диалог менеджеру (handoff_to_human): в том же ответе попроси оставить номер - менеджер напишет или позвонит.
- Клиенту понравился вариант, но заявку он не оформляет: предложи прислать подборку в WhatsApp, если он напишет номер.
- Клиент написал номер для подборки: передай диалог менеджеру (handoff_to_human, reason other), номер в summary не пиши.
- Номер, который клиент написал для заявки, передай в create_lead в customer_phone, с кодом страны.
- Клиент не дал номер или отказал: не переспрашивай и оформляй заявку без телефона (customer_phone: null).$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.channel.instagram' AND "active"
  AND position($prompt$Телефон клиента (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.channel.instagram' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0065");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.channel.instagram', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.channel.instagram'), "content", true
FROM "prompts_0065";--> statement-breakpoint
DROP TABLE "prompts_0065";
