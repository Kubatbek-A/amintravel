-- By hand (stage 10, part 9; the final check): the budget is asked before the search. The active
-- `system.sales` — the text of migration 0051 or the one after it — still said «Нужны четыре
-- вещи: … на сколько ночей …» and «не спрашивай про звёзды и бюджет заранее», against the new rule.
-- A new version is made of the ACTIVE text, those two phrases replaced, only when it has the
-- second one; the earlier version stays in the history, not active. An administrator's text
-- without the phrase is left as it is. Run again, it does nothing: the active text has no phrase.
-- No change of the schema.
CREATE TEMPORARY TABLE "prompts_0056" AS
SELECT "content" FROM "prompts"
WHERE "key" = 'system.sales' AND "active" AND position('не спрашивай про звёзды и бюджет заранее' IN "content") > 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND position('не спрашивай про звёзды и бюджет заранее' IN "content") > 0;--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'),
  replace(
    replace(
      "content",
      'Нужны четыре вещи: куда, когда (даты или месяц), на сколько ночей, кто едет (взрослые и возраст детей)',
      'Нужны три вещи: куда, когда (даты или месяц) и кто едет (взрослые и возраст детей); ночи не названы — ищи 6–8'
    ),
    'Как только они известны — сразу ищи, не спрашивай про звёзды и бюджет заранее',
    $prompt$До поиска спроси бюджет на всех — в том же сообщении, что и недостающие данные; «не знаю» или «любой» — ищи без бюджета и не переспрашивай. Про звёзды заранее не спрашивай$prompt$
  ),
  true
FROM "prompts_0056";--> statement-breakpoint
DROP TABLE "prompts_0056";
