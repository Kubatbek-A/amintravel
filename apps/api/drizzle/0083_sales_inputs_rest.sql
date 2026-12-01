-- By hand (stage 10, part 42, the rest of the review): migration 0082 in its first form was already
-- applied on the server, so its later replacements (the nights asked with the rest, the
-- destination asked with the rest, the photos offered to the doubting, no budget before the
-- search, the rooms of four with three grown) did not reach the active `system.sales` there. The
-- same replacements here (src/ai/prompt-additions.ts: SALES_INPUTS_REST_LINES - the same texts, a
-- test compares them), over the ACTIVE text, whoever wrote it last: a fragment that is not in the
-- text changes nothing. The text of a fresh database (0082 in its present form) has none of the
-- old fragments - nothing changes, no version is made; else the active version off (the partial
-- unique index of one active version allows no moment with two) and the copy the next version,
-- active. A text the change would make longer than a prompt may be (20 000 characters) is left
-- as it is. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0083" AS
SELECT replace(
  replace(
    replace(
      replace(
        replace(
          replace("content",
              $prompt$(взрослых трое и больше или всех пятеро и больше)$prompt$,
              $prompt$(взрослых трое и больше, всех пятеро и больше или четверо, из них трое старше 11 лет)$prompt$),
            $prompt$Нужны три вещи: куда, когда (даты или месяц) и кто едет (взрослые и возраст детей); ночи не названы - ищи 6-8.$prompt$,
            $prompt$Нужны четыре вещи: куда, когда (даты или месяц), на сколько ночей и кто едет (взрослые и возраст детей); ночи не названы - спроси их вместе с остальным, «не знаю» или «около недели» - ищи 6-8.$prompt$),
          $prompt$- Направление не названо - первым спроси его, а взрослых и детей объедини в один вопрос.$prompt$,
          $prompt$- Направление не названо - спроси его вместе со всем недостающим одним сообщением.$prompt$),
        $prompt$11. Сомневается в отеле - покажи: фото, ссылка на отель.$prompt$,
        $prompt$11. Сомневается в отеле - предложи фото (отправь, когда клиент согласится) и дай ссылку на отель.$prompt$),
      $prompt$ Фото ты отправлял сам, без просьбы клиента, - об отсутствии фото не пиши.$prompt$,
      $prompt$$prompt$),
    $prompt$бюджет, звёзды и питание - необязательной строкой в том же сообщении.$prompt$,
    $prompt$бюджет и звёзды до поиска не спрашивай.$prompt$) AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0083"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
DELETE FROM "prompts_0083" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0083");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0083";--> statement-breakpoint
DROP TABLE "prompts_0083";
