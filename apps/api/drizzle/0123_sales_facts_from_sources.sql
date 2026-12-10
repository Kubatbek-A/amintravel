-- By hand (stage 10, part 90 - the owner, 2026-12-10: «сделай так чтобы бот думал и находил и
-- искал инфо у партнеров, если там нет то в букинге, то в интернете. но без галлюцинаций»; «источник
-- не надо называть»). Two additions.
-- 1. A pass of the AI of a new source: `hotel_question` - a customer's question about a hotel
-- answered in the web (HotelLinkSearch.askWeb), no conversation, as `hotel_facts`. The list of the
-- check only grows: the release before never writes the new value. A short wait for a lock, as 0119.
-- 2. A new version of the ACTIVE `system.sales` (src/ai/prompt-additions.ts: SALES_FACTS - the same
-- text, a test compares them): the block «Справочные вопросы: ответ из источников» added at its end
-- only while the text has not its first line, as 0121. The same text as the active one (the
-- migration run again) - nothing changes; a text the block would make longer than a prompt may be
-- (`prompts_content_check`: 20 000 characters) is left as it is; else the active version off and
-- the copy the next version, active. The version before stays in the history.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_check" CHECK ("ai_runs"."source" in ('chat', 'test_chat', 'hotel_link', 'hotel_facts', 'hotel_photo', 'hotel_question'));--> statement-breakpoint
SET LOCAL lock_timeout = DEFAULT;--> statement-breakpoint
CREATE TEMPORARY TABLE "prompts_0123" AS
SELECT "content" || E'\n\n' || $prompt$Справочные вопросы: ответ из источников (дополнение к правилам выше).
- На справочный вопрос об отеле, номере или туре (экскурсии, парки, входы и билеты, пляж и линия, ремонт и год, аквапарк, анимация, что входит) сначала вызови find_facts; просят отели с признаком («с бесплатным входом в парки») - find_facts со scope last_search, обычную подборку вместо них не давай.
- Отвечай только тем, что есть во фрагментах find_facts, по существу и как факт; откуда сведения (туроператор, сайт, ссылка) клиенту не называй.
- Не обобщай сверх фрагмента: условия, сроки, цены, «бесплатно», «входит» называй, только если они там написаны.
- Фрагменты противоречат друг другу - не выбирай сам: скажи, что это уточнит менеджер, и оставь note_for_manager.
- find_facts ответил none - не угадывай и не отвечай по общим знаниям: скажи, что точного ответа у нас нет, вопрос передан менеджеру и он ответит здесь же, срок - reply_promise; затем продолжай подбор.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Справочные вопросы: ответ из источников (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
DELETE FROM "prompts_0123" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0123");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0123";--> statement-breakpoint
DROP TABLE "prompts_0123";
