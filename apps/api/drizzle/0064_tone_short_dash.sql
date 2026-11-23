-- By hand (stage 10, part 25; the agency's tasks 5 and 2 of 23.11: the replies dry, «Египет сейчас
-- не продаём.», the lost days of Hainan in the list of the directions, the long dash of the
-- prompts copied by the model, one emoji at most, the photos of the hotel offered after `none`;
-- the owner, 2026-11-23: the manner — by the prompts): a new version of EVERY active prompt whose
-- text changes — its long and middle dashes made short hyphens (any text, an administrator's too);
-- `system.style` without the line of the emoji and with the block «Тон, смайлики и тире»,
-- `system.sales` with the block «Отказ, неудобства направления и фото» (src/ai/prompt-additions.ts,
-- STYLE_EMOJI_LINE, STYLE_TONE and SALES_TONE: the same texts, a test compares them) — each block
-- only while the active text has not its first line. A key whose text stays the same gets no
-- version: run again, it changes nothing. The active versions off first (the partial unique index
-- of one active version allows no moment with two); the versions before stay in the history. No
-- change of the schema.
CREATE TEMPORARY TABLE "prompts_0064" AS
SELECT "key", replace(replace(
  CASE "key"
    WHEN 'system.style' THEN
      regexp_replace("content", E'\\nЭмодзи [—–-] не больше одного[^\\n]*', '')
      || CASE WHEN position($prompt$Тон, смайлики и тире (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$Тон, смайлики и тире (дополнение к правилам выше).
- Пиши приветливо и мягко, как доброжелательный менеджер, но конкретно: даты, цены и названия не размывай.
- «Ничего не расхваливай» значит не придумывай достоинств, которых нет в данных: тёплые слова и вежливые обороты к месту можно.
- Отказ или плохую новость смягчай («к сожалению», «пока», «временно») и в том же ответе предлагай, что можно вместо этого.
- Смайлики ставь к месту, 1-3 на сообщение: в приветствии, в хорошей новости, у пунктов списка направлений.
- В ответе на жалобу, в отказе в скидке или в деньгах и при передаче менеджеру - без смайликов или один сдержанный 🙏.
- Длинное и среднее тире не пиши нигде: ни в пунктах списка, ни в предложениях, ни между числами.
- Вместо них - только короткий дефис: пункт списка начинай с «- », промежуток пиши «6-8 ночей».
- Так нельзя: «Египет сейчас не продаём.»
- Так нужно:
К сожалению, туры в Египет сейчас временно не продаём 🙏
Зато на январь есть отличные варианты:$prompt$
        ELSE '' END
    WHEN 'system.handoff' THEN
      replace("content", 'предложи фото (ссылка на отель уже есть в списке клиента)', 'предложи фото, если send_hotel_photos не ответил none (ссылка на отель уже есть в списке клиента)')
    WHEN 'system.sales' THEN
      "content"
      || CASE WHEN position($prompt$Отказ, неудобства направления и фото (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$Отказ, неудобства направления и фото (дополнение к правилам выше).
- Направление не продаётся (destination_stopped): мягко скажи, что туры туда временно не продаём, причину назови только словами reason.
- Сразу, в том же ответе предложи другие направления: вызови suggest_destinations и назови два-три с причиной.
- В перечне направлений называй, чем хорошо каждое: сезон, прямой перелёт, готовый пакет.
- Неудобства направления (поздний прилёт, ранний вылет, потерянные дни отдыха, пересадка) в перечне направлений не называй.
- О них скажи, когда клиент выбрал это направление: одной строкой в ответе со списком и в подробностях варианта.
- send_hotel_photos ответил none или no_room_photos с hotel_photos: false: фото отеля нет, скажи об этом одной строкой и фото отеля не предлагай.
- Вместо фото предложи следующий шаг: ссылка на отель есть в списке под этим вариантом, остальное уточнит менеджер.$prompt$
        ELSE '' END
    ELSE "content"
  END,
  '—', '-'), '–', '-') AS "content"
FROM "prompts"
WHERE "active";--> statement-breakpoint
DELETE FROM "prompts_0064"
USING "prompts"
WHERE "prompts"."key" = "prompts_0064"."key" AND "prompts"."active"
  AND "prompts"."content" = "prompts_0064"."content";--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "active" AND "key" IN (SELECT "key" FROM "prompts_0064");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT "next"."key",
  (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "prompts"."key" = "next"."key"),
  "next"."content", true
FROM "prompts_0064" AS "next";--> statement-breakpoint
DROP TABLE "prompts_0064";
