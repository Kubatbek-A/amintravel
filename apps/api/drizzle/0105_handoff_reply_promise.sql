-- By hand (stage 10, part 55; the owner, 2026-12-07: «если это рабочее время, то 15 мин», outside
-- the hours the time the code reckons by `business.workHours`): a new version of the ACTIVE
-- `system.handoff` (src/ai/prompt-additions.ts: HANDOFF_TERM_LINES - the same texts, a test
-- compares them): the term of the manager's answer named in the words of reply_promise, none of
-- the model's own; the samples of 15 minutes and «завтра после 10:00». A line an administrator
-- changed is not found and stays; the same text as the active one (the migration run again) -
-- nothing changes; a text longer than a prompt may be (20 000 characters) is left as it is; else
-- the active version off (the partial unique index of one active version allows no moment with
-- two) and the copy the next version, active. The version before stays in the history. No change
-- of the schema.
CREATE TEMPORARY TABLE "prompts_0105" AS
SELECT replace(replace(replace("content",
    $prompt$- Следующей строкой назови срок ответа менеджера по reply_promise из ответа handoff_to_human, своими словами и на языке клиента.$prompt$,
    $prompt$- Следующей строкой назови срок ответа менеджера из reply_promise ответа handoff_to_human: день и время - как в нём, своих сроков не придумывай; клиенту, который пишет на другом языке, переведи.$prompt$),
    $prompt$Он ответит вам здесь в течение часа.$prompt$,
    $prompt$Он ответит вам здесь в течение 15 минут.$prompt$),
    $prompt$например, «Сейчас нерабочее время, менеджер ответит вам здесь в ближайший рабочий день после 10:00.»$prompt$,
    $prompt$например, «Сейчас нерабочее время, менеджер ответит вам здесь завтра после 10:00.»$prompt$) AS "content"
FROM "prompts"
WHERE "key" = 'system.handoff' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0105"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.handoff' AND "active");--> statement-breakpoint
DELETE FROM "prompts_0105" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.handoff' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0105");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.handoff', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.handoff'), "content", true
FROM "prompts_0105";--> statement-breakpoint
DROP TABLE "prompts_0105";
