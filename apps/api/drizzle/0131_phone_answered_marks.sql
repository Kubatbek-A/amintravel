-- By hand (stage 10, part 104 - the owner: «да убери»): the marks for a manager («Ждёт менеджера»:
-- `attention`, `attention_at`) of the conversations a manager answered from the phone before part
-- 103 was deployed go, as part 103 takes them away from the next answer from the phone on
-- (ConversationsStore, `recordFromPhone`). Exactly where the code of part 103 would have taken the
-- mark away: the conversation is the managers' (`human`), and a message a manager wrote from the
-- phone or the app of the channel (`author` manager, `manager_id` empty: one from the panel names
-- its manager, and took the mark away itself) came after the mark and was the manager's decision of
-- its moment - not older than the last change of the mode (`mode_changed_at`; an older one the code
-- stores and changes neither the mode nor the mark). A conversation of the AI is not touched; a
-- closed one is not left out: the code does not look at the status. Only the two columns the code
-- clears: the mode, the status, the times and the messages stay. Data only, no change of the
-- schema. The triggers of 0013 and 0018 move `updated_at` and announce `conversation.updated` of
-- each conversation changed. Run again, nothing changes.
UPDATE "conversations" AS "c"
SET "attention" = NULL, "attention_at" = NULL
WHERE "c"."attention" IS NOT NULL
  AND "c"."mode" = 'human'
  AND EXISTS (
    SELECT 1
    FROM "messages" AS "m"
    WHERE "m"."conversation_id" = "c"."id"
      AND "m"."author" = 'manager'
      AND "m"."direction" = 'out'
      AND "m"."manager_id" IS NULL
      AND "m"."occurred_at" > "c"."attention_at"
      AND ("c"."mode_changed_at" IS NULL OR "m"."occurred_at" >= "c"."mode_changed_at")
  );
