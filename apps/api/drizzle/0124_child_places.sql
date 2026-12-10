-- By hand (stage 10, part 92 — the owner, 2026-12-10: «зачем вообще показывать номера без доп
-- кроватей или те которые не подходят кол-ву гостей … говорить клиенту только подходящие варианты»;
-- then «если всего 1 ребенок то лучше уточнять нужна отдельная кровать или нет. и показывать потом
-- подходящие»): the table of the question of the bed of the only child of a conversation
-- (`conversation_child_beds`: asked, needed, not needed, let pass — never asked twice of a party),
-- and a new version of the ACTIVE `system.sales` (src/ai/prompt-additions.ts:
-- SALES_CHILD_PLACES_LINES - the same texts, a test compares them): the line that kept the bed of a
-- child till after the search said anew. A line an administrator changed is not found and stays as
-- it is; the same text as the active one (the migration run again) - nothing changes; else the
-- active version off (the partial unique index of one active version allows no moment with two)
-- and the copy the next version, active. The version before stays in the history. Additions only:
-- the release before never reads the table. A short wait for a lock, as 0119.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "conversation_child_beds" (
	"conversation_id" uuid PRIMARY KEY NOT NULL,
	"party" text NOT NULL,
	"state" text NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_child_beds_state_check" CHECK ("conversation_child_beds"."state" in ('asked', 'needed', 'not_needed', 'any')),
	CONSTRAINT "conversation_child_beds_party_check" CHECK (char_length("conversation_child_beds"."party") between 1 and 60)
);--> statement-breakpoint
ALTER TABLE "conversation_child_beds" DROP CONSTRAINT IF EXISTS "conversation_child_beds_conversation_id_conversations_id_fk";--> statement-breakpoint
ALTER TABLE "conversation_child_beds" ADD CONSTRAINT "conversation_child_beds_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
SET LOCAL lock_timeout = DEFAULT;--> statement-breakpoint
CREATE TEMPORARY TABLE "prompts_0124" AS
SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
UPDATE "prompts_0124" SET "content" = replace("content", $prompt$- О кровати ребёнку до поиска не спрашивай: место каждому ребёнку код подбирает сам; о кровати отвечай по child_bed, не перепроверяй и не извиняйся.$prompt$, $prompt$- Ребёнок старше младенца один, а о кровати клиент не говорил - до подбора спроси, нужна ли ему отдельная кровать, тем же сообщением, что и недостающие данные; ответ - в child_places, второй раз не спрашивай. Детей двое и больше - не спрашивай: в списке только номера, где без своего места не больше одного ребёнка. О местах детей отвечай по places и child_bed, не перепроверяй и не извиняйся.$prompt$);--> statement-breakpoint
DELETE FROM "prompts_0124"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
DELETE FROM "prompts_0124" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0124");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0124";--> statement-breakpoint
DROP TABLE "prompts_0124";
