-- By hand (stage 10, part 95 - the owner's dialogues of 2026-12-11: «вложение мне не видно» of a
-- number with the card of Instagram, «какое объявление вас заинтересовало?», «2» answered with the
-- list in WhatsApp, «посмотреть вылеты из Алматы или другие месяцы?», the answer of the company
-- without a step to the trip): new versions of the ACTIVE `system.channel.instagram`,
-- `system.channel.whatsapp`, `system.style`, `system.handoff` and `system.sales`
-- (src/ai/prompt-additions.ts: DIALOGUE_FIXES_LINES - the same texts, a test compares them), their
-- lines replaced. A line an administrator changed is not found and stays; no new line holds the
-- one it replaces, so a run again changes nothing; a text not changed gets no version; a text
-- longer than a prompt may be (`prompts_content_check`: 20 000 characters) is left as it is; else
-- the active version off (the partial unique index of one active version allows no moment with
-- two) and the copy the next version, active. The versions before stay in the history. No change
-- of the schema.
CREATE TEMPORARY TABLE "prompts_0126" AS
SELECT "key", replace(replace(replace(replace(replace(replace(replace("content",
    $prompt$Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$,
    $prompt$Видео, файлы и другие вложения ты не видишь: о них не пиши, пересказать их или прислать скриншот не проси - отвечай на текст клиента и продолжай подбор.$prompt$),
    $prompt$- Например: «Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену».$prompt$,
    $prompt$- Например: «Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется, проверит наличие и цену и оформит бронь».$prompt$),
    $prompt$- Клиенту понравился вариант, но заявку он не оформляет: предложи прислать подборку в WhatsApp, если он напишет номер.$prompt$,
    $prompt$- Клиент выбрал показанный вариант в ответ на вопрос, какой ближе («2», «второй», название отеля): подтверди выбор одной строкой и веди к заявке на него - попроси имя, фамилию и номер телефона, чтобы менеджер связался, проверил наличие и цену и оформил бронь; прислать подборку в WhatsApp вместо заявки не предлагай.$prompt$),
    $prompt$- Клиент написал номер для подборки: передай диалог менеджеру (handoff_to_human, reason other), номер в summary не пиши.$prompt$,
    $prompt$- Клиент сам просит прислать подборку в WhatsApp и пишет номер: передай диалог менеджеру (handoff_to_human, reason other), номер - в customer_phone, не в summary.$prompt$),
    $prompt$Вопросы клиенту - пунктами, по одному в строке, не больше трёх за раз.$prompt$,
    $prompt$Вопросы клиенту - пунктами, по одному в строке, не больше трёх за раз: так спрашивай недостающие для подбора данные одним сообщением.
В остальном ответ заканчивай не больше чем одним вопросом: не «Посмотреть другие даты или вылеты из другого города?».
Есть два пути - сделай или покажи вероятный, а другой назови утверждением.$prompt$),
    $prompt$- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); ответа там нет - как в блоке «Вопрос без ответа, скидка и группа» ниже.$prompt$,
    $prompt$- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); ответа там нет - как в блоке «Вопрос без ответа, скидка и группа» ниже; спросили о компании, офисе или как вы работаете, а подбор ещё не начат, - после ответа задай один вопрос к подбору: «Куда и когда планируете поездку?»; клиент уже подбирает тур, оформляет заявку или прощается - этот вопрос не добавляй.$prompt$),
    $prompt$Ответил на справочный вопрос клиента - закончи ответом$prompt$,
    $prompt$Ответил на справочный вопрос об отеле или туре - закончи ответом$prompt$) AS "content"
FROM "prompts"
WHERE "key" IN ('system.channel.instagram', 'system.channel.whatsapp', 'system.style', 'system.handoff', 'system.sales')
  AND "active";--> statement-breakpoint
DELETE FROM "prompts_0126" AS "new" USING "prompts" AS "old"
WHERE "old"."key" = "new"."key" AND "old"."active" AND "old"."content" = "new"."content";--> statement-breakpoint
DELETE FROM "prompts_0126" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "active" AND "key" IN (SELECT "key" FROM "prompts_0126");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT "new"."key", (SELECT coalesce(max("old"."version"), 0) + 1 FROM "prompts" AS "old" WHERE "old"."key" = "new"."key"), "new"."content", true
FROM "prompts_0126" AS "new";--> statement-breakpoint
DROP TABLE "prompts_0126";
