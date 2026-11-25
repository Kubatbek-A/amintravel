-- By hand (stage 10, part 32b; the owner, 2026-11-25: «структура текста в Instagram выглядит
-- плохо, разметка должна быть под Instagram» - Instagram makes the lines of «- » a list with «·»
-- and an indent): a new version of the ACTIVE `system.channel.instagram` by the draft of the task
-- (src/ai/prompt-additions.ts, INSTAGRAM_LOOK: the same texts, a test compares them). A text that
-- begins with the five lines of 0050 as 0064 left them (the end of the text or a blank line after
-- them) gets them replaced by the draft - the block «Телефон клиента» of 0065 stays; any other text
-- (an administrator's) gets the draft, a blank line and the whole text after it. Only while the
-- text has not the draft's line «Строку не начинай со знака «-»»: run again, the migration changes
-- nothing. The active version off first (the partial unique index of one active version allows no
-- moment with two); the version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0070" AS
SELECT CASE
    WHEN left("content", length($prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Главное выделяй порядком строк: важное - первой строкой, остальное - короткими пунктами со знаком «- ».
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$)) = $prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Главное выделяй порядком строк: важное - первой строкой, остальное - короткими пунктами со знаком «- ».
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$
      AND substr("content", length($prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Главное выделяй порядком строк: важное - первой строкой, остальное - короткими пунктами со знаком «- ».
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$) + 1, 2) IN ('', E'\n\n')
    THEN $prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Строку не начинай со знака «-»: Instagram сам делает из него список с отступом, и текст выглядит криво. Со знаков «*», «•» и с цифры с точкой тоже не начинай.
В Instagram это правило заменяет знак «- » из общего стиля и из приветствия.
Пункт начинай со смайлика по смыслу: 📅 даты, 👥 кто едет, ✈️ перелёт, 🏨 отель, 💰 цена, ✅ что входит; нет подходящего - с «▫️».
Между частями сообщения ставь пустую строку: после первой строки, после пунктов, перед вопросом.
Вопрос клиенту пиши последней строкой, отдельно от пунктов.
В одном сообщении - не больше четырёх пунктов.
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$ || substr("content", length($prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Главное выделяй порядком строк: важное - первой строкой, остальное - короткими пунктами со знаком «- ».
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$) + 1)
    ELSE $prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Строку не начинай со знака «-»: Instagram сам делает из него список с отступом, и текст выглядит криво. Со знаков «*», «•» и с цифры с точкой тоже не начинай.
В Instagram это правило заменяет знак «- » из общего стиля и из приветствия.
Пункт начинай со смайлика по смыслу: 📅 даты, 👥 кто едет, ✈️ перелёт, 🏨 отель, 💰 цена, ✅ что входит; нет подходящего - с «▫️».
Между частями сообщения ставь пустую строку: после первой строки, после пунктов, перед вопросом.
Вопрос клиенту пиши последней строкой, отдельно от пунктов.
В одном сообщении - не больше четырёх пунктов.
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$ || E'\n\n' || "content"
  END AS "content"
FROM "prompts"
WHERE "key" = 'system.channel.instagram' AND "active"
  AND position($prompt$Строку не начинай со знака «-»$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.channel.instagram' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0070");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.channel.instagram', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.channel.instagram'), "content", true
FROM "prompts_0070";--> statement-breakpoint
DROP TABLE "prompts_0070";
