-- drizzle-kit (`db:generate --name hotel_text`) by schema.ts, then made safe to run again and
-- extended by hand (stage 6, part 5l; the owner, 2026-11-10). Three things:
--
-- 1. A description of a hotel keeps up to 12 000 characters (it was 3 000): the gala dinner and the
--    extra payments stand past that on the pages at Kompas (measured: up to 6 347 characters).
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_texts_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_texts_check" CHECK (char_length("supplier_hotel_details"."description") <= 12000 and char_length("supplier_hotel_details"."location") <= 3000 and char_length("supplier_hotel_details"."transfer") <= 3000);--> statement-breakpoint
-- 2. The pages read before keep a cut description and no photos of the rooms: they are read again at
--    the next question (HOTEL_PAGE_TTL_MS, 30 days; the old row is given while the page is read).
UPDATE "supplier_hotel_details" SET "fetched_at" = now() - interval '31 days'
WHERE "source" = 'page' AND "status" = 'found' AND "fetched_at" > now() - interval '30 days';--> statement-breakpoint
-- 3. The greeting, in the owner's words, as a new version of the prompt: only when the active text
--    is one of ours (the draft of 0023, or the text of docs/discovery/07-ai-texts.md, spaces around
--    it aside) — a text the owner wrote himself stays. The old version stays too («Восстановить»).
--    The version off first: the partial unique index of one active version allows no moment with two.
UPDATE "prompts" SET "active" = false
WHERE "key" = 'service.greeting' AND "active" AND btrim("content", E' \n\r\t') IN (
  $prompt$Это первый ответ клиенту. Начни его с приветствия: «Здравствуйте! Я ассистент турфирмы, помогу подобрать тур. Ваши сообщения используются только для подбора тура.» Затем ответь на сообщение клиента.$prompt$,
  $prompt$Это первый ответ клиенту. Начни его с приветствия: «Здравствуйте! 😊 Я ассистент Amin Travel, помогу подобрать тур. Ваши сообщения используются только для подбора тура.» Затем ответь на сообщение клиента. Если клиент написал по-кыргызски, поздоровайся по-кыргызски: «Саламатсызбы! 😊 Мен Amin Travel ассистентимин, тур тандоого жардам берем. Сиздин билдирүүлөрүңүз тур тандоо үчүн гана колдонулат.»$prompt$
);--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'service.greeting', max("version") + 1, $prompt$Это первый ответ клиенту. Начни его с приветствия:
«Здравствуйте! ☀️
На связи ассистент Амин Трэвел, буду рада помочь вам с подбором тура.»
Затем ответь на сообщение клиента коротко и по пунктам. Если для подбора чего-то не хватает, спроси пунктами, каждый вопрос с новой строки со знаком «— ». Последней строкой добавь: «Ваши сообщения используются только для подбора тура.»
Если клиент написал по-кыргызски, поздоровайся по-кыргызски:
«Саламатсызбы! ☀️
Амин Трэвел ассистенти байланышта, турду тандоого жардам берем.»
И последняя строка по-кыргызски: «Сиздин билдирүүлөрүңүз тур тандоо үчүн гана колдонулат.»$prompt$, true
FROM "prompts" WHERE "key" = 'service.greeting'
HAVING NOT bool_or("active");
