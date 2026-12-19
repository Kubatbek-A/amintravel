-- By hand (stage 10, part 110 - the owner, 2026-12-19, after the targeted advertising of Dubai:
-- «Сделай все эти изменения сам в админке. Все это добавь сам. И включи обратно синхронизацию с
-- поставщиками ночную»). Data only, no change of the schema; run again, nothing changes.
-- 1. «Ночные обновления у поставщиков» (`suppliers.nightlySync`) on: a stored false becomes true,
--    none stored - true is stored (the default is true again since this part); written to the
--    history of the settings without a manager. The row's updated_at is when the syncs came back
--    on: the alert «Каталог поставщика устарел» waits 48 hours from it (SystemReadings).
-- 2. «Город вылета по странам» (`search.countryDepartures`): «ОАЭ: Алматы», unless an
--    administrator stored a value of it; to the history too.
-- 3. «Правила агентства» (`system.agency`): a new active version - the active text and the block
--    «ОАЭ (Дубай):» at its end (src/ai/prompt-additions.ts: AGENCY_UAE, a test compares them). Not
--    when the active text holds the block already, nor over the draft of migration 0029 (version 1,
--    written by no administrator: the owner writes the rules over it whole), nor when the text
--    would be longer than a prompt may be (`prompts_content_check`: 20 000 characters); else the
--    active version off and the copy the next version, active. The version before stays in the
--    history.
-- 4. The knowledge base: the article «Виза в ОАЭ» (Russian, on; UAE_VISA_ARTICLE), its version 1
--    by no administrator, the columns of its search as KnowledgeStore writes them (searchColumns:
--    the title and the tags, the text - folded: lower case, «ё» as «е»; written here as they are,
--    the test compares them with `fold`), unless a Russian article of a visa of the UAE is there
--    (its keywords - the title and the tags, folded - hold «виз» and «оаэ», «эмират» or «дуба»).
INSERT INTO "settings_history" ("key", "old_value", "new_value", "manager_id")
SELECT 'suppliers.nightlySync',
  (SELECT "value" FROM "settings" WHERE "key" = 'suppliers.nightlySync'), 'true'::jsonb, NULL
WHERE NOT EXISTS (
  SELECT 1 FROM "settings" WHERE "key" = 'suppliers.nightlySync' AND "value" = 'true'::jsonb
);--> statement-breakpoint
INSERT INTO "settings" ("key", "value", "updated_by")
VALUES ('suppliers.nightlySync', 'true'::jsonb, NULL)
ON CONFLICT ("key") DO UPDATE SET "value" = 'true'::jsonb, "updated_by" = NULL
WHERE "settings"."value" <> 'true'::jsonb;--> statement-breakpoint
INSERT INTO "settings_history" ("key", "old_value", "new_value", "manager_id")
SELECT 'search.countryDepartures', NULL, '{"departures": "ОАЭ: Алматы"}'::jsonb, NULL
WHERE NOT EXISTS (SELECT 1 FROM "settings" WHERE "key" = 'search.countryDepartures');--> statement-breakpoint
INSERT INTO "settings" ("key", "value", "updated_by")
VALUES ('search.countryDepartures', '{"departures": "ОАЭ: Алматы"}'::jsonb, NULL)
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
CREATE TEMPORARY TABLE "prompts_0134" AS
SELECT "key", "content" || E'\n\n' || $agency0134$ОАЭ (Дубай):
- Туры в ОАЭ ищи в первую очередь с вылетом из Алматы, даже если клиент из Бишкека и не называл город вылета. Первым делом ищи чартер Fly Dubai из Алматы (авиакомпания flydubai); если таких туров на эти даты нет - ищи из Алматы без авиакомпании.
- Первой строкой скажи клиенту, что показываешь вылет из Алматы, потому что оттуда чартерные рейсы и цены выгоднее.
- Из Бишкека ищи, только если клиент сам просит. Предупреди: из Бишкека чартеров нет, только регулярные рейсы, и они дороже, особенно на Новый год.
- Район: в первую очередь предлагай отели в Дубай-Марине. Шарджу и другие дешёвые районы предлагай только если клиент сам просит дешевле или называет их.
- Виза в ОАЭ: взрослая 110 $, детская 40 $. Оформление сейчас занимает от 3 до 7 рабочих дней, подавать лучше минимум за неделю до вылета. Для визы клиент просто присылает нам в этот чат:
  • фото хорошего качества заграничного паспорта (паспорт должен быть действителен не меньше 6 месяцев после поездки);
  • цветное цифровое фото на белом фоне, как на паспорт; подойдёт и селфи на белом фоне.
  Больше ничего не нужно. О визе говори, когда клиент спрашивает о ней, о документах или о полной стоимости поездки. На Новый год напомни, что визу нужно оформить заранее.$agency0134$ AS "content"
FROM "prompts"
WHERE "key" = 'system.agency' AND "active"
  AND NOT ("version" = 1 AND "created_by" IS NULL)
  AND position('ОАЭ (Дубай):' IN "content") = 0;--> statement-breakpoint
DELETE FROM "prompts_0134" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "active" AND "key" IN (SELECT "key" FROM "prompts_0134");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT "new"."key",
  (SELECT coalesce(max("old"."version"), 0) + 1 FROM "prompts" AS "old" WHERE "old"."key" = "new"."key"),
  "new"."content", true
FROM "prompts_0134" AS "new";--> statement-breakpoint
DROP TABLE "prompts_0134";--> statement-breakpoint
WITH "texts" ("head", "body") AS (
  VALUES ($head0134$виза в оаэ виза оаэ дубай эмираты документы$head0134$, $body0134$виза в оаэ: взрослая 110 $, детская 40 $. оформление сейчас занимает от 3 до 7 рабочих дней, подавать лучше минимум за неделю до вылета. для визы клиент просто присылает нам в этот чат:
• фото хорошего качества заграничного паспорта (паспорт должен быть действителен не меньше 6 месяцев после поездки);
• цветное цифровое фото на белом фоне, как на паспорт; подойдет и селфи на белом фоне.
больше ничего не нужно. о визе говори, когда клиент спрашивает о ней, о документах или о полной стоимости поездки. на новый год напомни, что визу нужно оформить заранее.$body0134$)
), "article" AS (
  INSERT INTO "knowledge_articles"
    ("active", "language", "tags", "title", "content", "version", "search", "keywords")
  SELECT true, 'ru', ARRAY['виза', 'оаэ', 'дубай', 'эмираты', 'документы']::text[], 'Виза в ОАЭ',
    $visa0134$Виза в ОАЭ: взрослая 110 $, детская 40 $. Оформление сейчас занимает от 3 до 7 рабочих дней, подавать лучше минимум за неделю до вылета. Для визы клиент просто присылает нам в этот чат:
• фото хорошего качества заграничного паспорта (паспорт должен быть действителен не меньше 6 месяцев после поездки);
• цветное цифровое фото на белом фоне, как на паспорт; подойдёт и селфи на белом фоне.
Больше ничего не нужно. О визе говори, когда клиент спрашивает о ней, о документах или о полной стоимости поездки. На Новый год напомни, что визу нужно оформить заранее.$visa0134$,
    1,
    setweight(to_tsvector('russian'::regconfig, "texts"."head"), 'A')
      || setweight(to_tsvector('russian'::regconfig, "texts"."body"), 'B')
      || setweight(to_tsvector('simple'::regconfig, "texts"."head"), 'A')
      || setweight(to_tsvector('simple'::regconfig, "texts"."body"), 'C'),
    "texts"."head"
  FROM "texts"
  WHERE NOT EXISTS (
    SELECT 1 FROM "knowledge_articles"
    WHERE "language" = 'ru' AND "keywords" LIKE '%виз%'
      AND ("keywords" LIKE '%оаэ%' OR "keywords" LIKE '%эмират%' OR "keywords" LIKE '%дуба%')
  )
  RETURNING "id", "language", "tags", "title", "content"
)
INSERT INTO "knowledge_article_versions"
  ("article_id", "version", "language", "tags", "title", "content", "created_by")
SELECT "id", 1, "language", "tags", "title", "content", NULL FROM "article";
