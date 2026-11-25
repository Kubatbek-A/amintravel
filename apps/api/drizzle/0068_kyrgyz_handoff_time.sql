-- By hand (stage 10, part 30; the owner, 2026-11-25: Kyrgyz plain and in its own alphabet; the
-- handoff smooth, with the term of the manager's answer; the time of the day and a pause of the
-- conversation; the manner - by the prompts): new versions of the ACTIVE `system.style`,
-- `system.handoff`, `service.greeting` and `service.handoff` (src/ai/prompt-additions.ts:
-- STYLE_KYRGYZ_LINE, STYLE_KYRGYZ, STYLE_TIME, HANDOFF_LINE, HANDOFF_SMOOTH, GREETING_KYRGYZ,
-- SERVICE_HANDOFF - the same texts, a test compares them). The style: the line of Kyrgyz of 0050
-- taken away, the blocks «По-кыргызски» and «Время и перерыв в диалоге» added at its end, each only
-- while the text has not its first line. The handoff: its line of the request for a manager
-- replaced, the block «Как передать менеджеру» added the same way. The greeting and the text of
-- the handoff: a phrase replaced, as 0059. A text an administrator wrote without a phrase keeps it;
-- a key whose text stays the same gets no version: run again, it changes nothing. The active
-- versions off first (the partial unique index of one active version allows no moment with two);
-- the versions before stay in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0068" AS
SELECT "key",
  CASE "key"
    WHEN 'system.style' THEN
      replace("content", E'\n' || $prompt$По-кыргызски - так же, на «Сиз», без «эже» и «байке».$prompt$, '')
      || CASE WHEN position($prompt$По-кыргызски (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$По-кыргызски (дополнение к правилам выше).
- Пиши так, как менеджер в Бишкеке пишет клиенту в WhatsApp: простыми разговорными словами, короткими фразами.
- Книжных и канцелярских слов не пиши: «талап кылынбайт», «ыктымал», «тариздөө», «тастыктайт», «жарактуу», «сапар», «каалайсыз».
- Слова, которые в разговоре все говорят по-русски, оставляй как есть: тур, виза, отель, номер, менеджер, паспорт, заявка, трансфер, названия месяцев.
- Этим словам не подбирай редкие кыргызские замены.
- Пиши вежливо, на «Сиз», без «эже» и «байке», без просторечия и сленга.
- Остальные правила стиля те же: одно предложение в строке, вопросы пунктами, смайлики, короткий дефис.
- Пиши кириллицей с буквами ң, ө, ү: не заменяй их на н, о, у и не пиши латиницей.
- Так пиши, даже если клиент сам пишет без этих букв или латиницей.
- Так нельзя - так нужно:
- «виза талап кылынбайт» - «виза керек эмес»
- «Кайсы багытка барууну каалайсыз?» - «Кайда баргыңыз келет?»
- «менеджер тастыктайт» - «менеджер тактап берет»
- «жаан-чачындуу болушу ыктымал» - «жамгыр жаашы мүмкүн»
- «паспорт 6 ай жарактуу болушу керек» - «паспорттун мөөнөтү дагы 6 ай болушу керек»$prompt$
        ELSE '' END
      || CASE WHEN position($prompt$Время и перерыв в диалоге (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$Время и перерыв в диалоге (дополнение к правилам выше).
- Время Бишкека и рабочее ли сейчас время турфирмы, говорит строка «Сейчас» в «Сведениях хода».
- Здоровайся по этому времени: до 12:00 «Доброе утро!», с 18:00 «Добрый вечер!», днём «Здравствуйте!»; по-кыргызски всегда «Саламатсызбы!».
- В нерабочее время не обещай, что менеджер ответит сейчас или скоро: срок называй по reply_promise.
- Есть строка «Клиент вернулся после перерыва»: цены и места прежних подборок могли измениться.
- Тогда прежние цены не называй как сегодняшние: предложи проверить варианты заново и, когда клиент согласится, повтори поиск.$prompt$
        ELSE '' END
    WHEN 'system.handoff' THEN
      replace("content",
        $prompt$- Клиент просит менеджера или недоволен - вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.$prompt$,
        $prompt$- Клиент просит менеджера или недоволен - вызови handoff_to_human и скажи клиенту о передаче, как в блоке «Как передать менеджеру» ниже.$prompt$)
      || CASE WHEN position($prompt$Как передать менеджеру (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$Как передать менеджеру (дополнение к правилам выше).
- После передачи (handoff_to_human) ты в диалоге больше не отвечаешь: дальше клиенту пишет менеджер.
- Поэтому в ответе с передачей не задавай вопросов, на которые должен ответить ты: ни «есть ли ещё вопросы?», ни «чем ещё помочь?».
- Первой строкой коротко скажи, почему передаёшь: например, «Этот вопрос лучше уточнит наш менеджер».
- Следующей строкой назови срок ответа менеджера по reply_promise из ответа handoff_to_human, своими словами и на языке клиента.
- Затем пригласи написать остальное: «Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.»
- Заверши тепло; на жалобу и недовольство - без смайликов или один сдержанный 🙏.
- Образец в рабочее время:
Этот вопрос лучше уточнит наш менеджер 🙏
Он ответит вам здесь в течение часа.
Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.
- Вне рабочего времени срок тоже из reply_promise: например, «Сейчас нерабочее время, менеджер ответит вам здесь в ближайший рабочий день после 10:00.»$prompt$
        ELSE '' END
    WHEN 'service.greeting' THEN
      replace("content",
        $prompt$Амин Трэвел ассистенти байланышта, турду тандоого жардам берем.$prompt$,
        $prompt$Амин Трэвел ассистентимин, тур тандоого жардам берем.$prompt$)
    ELSE
      replace("content",
        $prompt$Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.$prompt$,
        $prompt$Извините, сейчас я не могу ответить.
Ваш вопрос передан менеджеру.
{срок ответа}
Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.$prompt$)
  END AS "content"
FROM "prompts"
WHERE "active" AND "key" IN ('system.style', 'system.handoff', 'service.greeting', 'service.handoff');--> statement-breakpoint
DELETE FROM "prompts_0068"
USING "prompts"
WHERE "prompts"."key" = "prompts_0068"."key" AND "prompts"."active"
  AND "prompts"."content" = "prompts_0068"."content";--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "active" AND "key" IN (SELECT "key" FROM "prompts_0068");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT "next"."key",
  (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "prompts"."key" = "next"."key"),
  "next"."content", true
FROM "prompts_0068" AS "next";--> statement-breakpoint
DROP TABLE "prompts_0068";
