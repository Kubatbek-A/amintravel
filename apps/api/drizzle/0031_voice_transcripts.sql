-- drizzle-kit (`db:generate --name voice_transcripts`) by schema.ts, then made safe to run again by
-- hand (stage 5, part 4), as every migration after 0026 (`reopenMigrationsFrom` in the tests): the
-- same columns, table, checks and indexes, created only when missing, the foreign keys inside the
-- table; then what drizzle-kit does not model — the prompt and the voice messages from before.
--
-- The transcript of a voice message of the customer is kept with its file (`attachments.extract_*`);
-- `media_runs` counts what each request to the recognition of speech cost, against the daily limit
-- of the AI. The columns have no defaults: the table is not rewritten.
ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "extract_status" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "extracted_text" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "extract_language" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "extract_error" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "extracted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_extract_status_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_extract_status_check" CHECK ("attachments"."extract_status" in ('pending', 'done', 'failed', 'skipped'));--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_extracted_text_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_extracted_text_check" CHECK (("attachments"."extract_status" is not distinct from 'done') = ("attachments"."extracted_text" is not null));--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_extracted_text_length_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_extracted_text_length_check" CHECK (char_length("attachments"."extracted_text") <= 10000);--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_extract_error_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_extract_error_check" CHECK (char_length("attachments"."extract_error") between 1 and 100);--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_extract_language_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_extract_language_check" CHECK (char_length("attachments"."extract_language") between 1 and 50);--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_extracted_at_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_extracted_at_check" CHECK (coalesce("attachments"."extract_status" in ('done', 'failed', 'skipped'), false) = ("attachments"."extracted_at" is not null));--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "media_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"attachment_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"model" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"audio_seconds" numeric(9, 3),
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(12, 8) DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "media_runs_attachment_id_attachments_id_fk" FOREIGN KEY ("attachment_id") REFERENCES "public"."attachments"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "media_runs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "media_runs_kind_check" CHECK ("media_runs"."kind" in ('transcribe', 'describe')),
	CONSTRAINT "media_runs_status_check" CHECK ("media_runs"."status" in ('running', 'done', 'failed')),
	CONSTRAINT "media_runs_counts_check" CHECK ("media_runs"."audio_seconds" >= 0 and "media_runs"."input_tokens" >= 0 and "media_runs"."output_tokens" >= 0 and "media_runs"."cost_usd" >= 0 and "media_runs"."duration_ms" >= 0),
	CONSTRAINT "media_runs_error_check" CHECK (char_length("media_runs"."error") between 1 and 100),
	CONSTRAINT "media_runs_finished_at_check" CHECK (("media_runs"."status" = 'running') = ("media_runs"."finished_at" is null))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_runs_created_at_idx" ON "media_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_runs_attachment_id_idx" ON "media_runs" USING btree ("attachment_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_runs_conversation_id_idx" ON "media_runs" USING btree ("conversation_id");--> statement-breakpoint
-- The second version of the prompt of WhatsApp (the carry-over of part 1): the first one (migration
-- 0023) told the AI that it does not see voice messages, which the transcripts now contradict. Only
-- a text nobody edited is replaced, as in 0026: when an administrator has written a version of
-- their own, or gone back to the first one after it, nothing changes.
UPDATE prompts SET active = false
WHERE key = 'system.channel.whatsapp' AND version = 1 AND active
  AND NOT EXISTS (SELECT 1 FROM prompts p WHERE p.key = 'system.channel.whatsapp' AND p.version > 1);--> statement-breakpoint
INSERT INTO prompts (key, version, content, active)
SELECT 'system.channel.whatsapp', 2, $prompt$Канал — WhatsApp. Отвечай одним сообщением обычным текстом. Можно выделить главное *звёздочками* (так WhatsApp показывает жирный шрифт) и писать списки с новой строки. Не используй таблицы, заголовки и ссылки в формате Markdown.

Голосовые сообщения клиента приходят тебе расшифровкой — отвечай на них, как на текст. Фото, видео и файлы ты пока не видишь. Если клиент прислал такое или голосовое не удалось расшифровать, вежливо попроси коротко написать текстом.$prompt$, true
WHERE NOT EXISTS (SELECT 1 FROM prompts WHERE key = 'system.channel.whatsapp' AND active);--> statement-breakpoint
-- The voice messages of the customers from before this release are not transcribed: the history of
-- a turn does not call them "not ready", and no turn waits for them. A file still being fetched is
-- left to the new worker, which transcribes it.
UPDATE attachments a SET extract_status = 'skipped', extract_error = 'before_voice', extracted_at = now()
FROM messages m
WHERE m.id = a.message_id AND m.type = 'audio' AND m.direction = 'in'
  AND a.extract_status IS NULL AND a.status <> 'pending';
