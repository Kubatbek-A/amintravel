-- Custom migration (`drizzle-kit generate --custom`), written by hand: the second version of the
-- text after a lead (stage 4, part 5). The first one (migration 0023) told the AI to name the
-- manager's time to answer "from the message of the turn", but that time comes in the answer of
-- `create_lead` (`reply_promise`). Only a text nobody edited is replaced: when an administrator has
-- written a version of their own, or gone back to the first one after it, nothing changes.
UPDATE prompts SET active = false
WHERE key = 'service.after_lead' AND version = 1 AND active
  AND NOT EXISTS (SELECT 1 FROM prompts p WHERE p.key = 'service.after_lead' AND p.version > 1);
--> statement-breakpoint
INSERT INTO prompts (key, version, content, active)
SELECT 'service.after_lead', 2, $prompt$Заявка создана. Коротко подтверди её клиенту: отель, дата вылета, ночи и цена из заявки. Скажи, что цена актуальна на момент подбора и менеджер подтвердит её при бронировании, и назови срок ответа менеджера из reply_promise в ответе create_lead. Новых вопросов не задавай.$prompt$, true
WHERE NOT EXISTS (SELECT 1 FROM prompts WHERE key = 'service.after_lead' AND active);
