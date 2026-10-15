-- Custom migration (`drizzle-kit generate --custom`), written by hand (stage 5, part 5): no table or
-- column changes — the descriptions of photos are kept in the columns of migration 0031
-- (`attachments.extract_*`, `media_runs`). Safe to run again (`reopenMigrationsFrom` in the tests).
--
-- The third version of the prompt of WhatsApp: the second one (migration 0031) told the AI that it
-- does not see photos, which their descriptions now contradict. Only the text of 0031 is replaced,
-- as there: when an administrator has written a version of their own, or gone back to an earlier
-- one after it, nothing changes.
UPDATE prompts SET active = false
WHERE key = 'system.channel.whatsapp' AND version = 2 AND active AND created_by IS NULL
  AND NOT EXISTS (SELECT 1 FROM prompts p WHERE p.key = 'system.channel.whatsapp' AND p.version > 2);--> statement-breakpoint
INSERT INTO prompts (key, version, content, active)
SELECT 'system.channel.whatsapp', 3, $prompt$Канал — WhatsApp. Отвечай одним сообщением обычным текстом. Можно выделить главное *звёздочками* (так WhatsApp показывает жирный шрифт) и писать списки с новой строки. Не используй таблицы, заголовки и ссылки в формате Markdown.

Голосовые сообщения клиента приходят тебе расшифровкой, а фото — коротким описанием того, что на нём, и текстом с картинки. Отвечай на них, как на текст. Видео и файлы ты пока не видишь. Если клиент прислал такое, голосовое не удалось расшифровать или у фото нет описания, вежливо попроси коротко написать текстом.$prompt$, true
WHERE NOT EXISTS (SELECT 1 FROM prompts WHERE key = 'system.channel.whatsapp' AND active);--> statement-breakpoint
-- The photos of the customers from before this release are not described: the history of a turn
-- does not call them "not ready", and no turn waits for them. A file still being fetched is left to
-- the new worker, which describes it.
UPDATE attachments a SET extract_status = 'skipped', extract_error = 'before_photo', extracted_at = now()
FROM messages m
WHERE m.id = a.message_id AND m.type = 'image' AND m.direction = 'in'
  AND a.extract_status IS NULL AND a.status <> 'pending';
