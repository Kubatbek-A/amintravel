# Этап 10, часть 12. Правила манеры и тактики — из `AI_RULES` в промпты — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md` (облегчённый порядок 2026-11-18: часть с миграцией и меняет то, что говорит бот, — после автора одна итоговая проверка, opus, и одно исправление). План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `59b62ec`. Рабочая ветка `stage-10-part-12` (рабочее дерево `.worktrees/s10p12`). Миграция `0058_rules_to_prompts`.

**Goal:** задача владельца (`.claude/tasks/task.md`, «Разбор `AI_RULES` по правилам», «Риски», подчасть «5c»): манеру и тактику бота менять из админки без выкладки. Гарантии (деньги, заявки, данные, защита от внедрения инструкций, достоверность, механика инструментов и списка, привязка к полям ответа инструментов) остаются в коде; манера и тактика переезжают в `system.sales`, `system.style`, `system.role` и в новый промпт `system.handoff` «Когда передавать менеджеру». Хвосты итоговой проверки части 11 (свои названия направлений и звёзды «от 1»).

**Architecture:** тексты перенесённых правил — константы `apps/api/src/ai/prompt-additions.ts` (блоки `SALES_ADDITION`, `STYLE_ADDITION`, `ROLE_ADDITION` и первая версия `HANDOFF_PROMPT`); миграция 0058 содержит те же тексты дословно (тест сверяет). Для `system.sales`, `system.style`, `system.role` миграция делает новую версию = действующий текст + `\n\n` + блок, если в действующем тексте ещё нет первой строки блока (повторный запуск ничего не добавляет; прежняя версия остаётся в истории); `system.handoff` — версия 1, активная, если у ключа нет версий. `ai-eval` берёт промпты из базы (`PromptsStore.active()` в `apps/api/src/ai-eval.ts` и `eval-run-runner.ts`) — после миграции мир сценариев получает перенесённые правила сам, умолчаний промптов в коде нет. Порядок инструкций: роль, продажи, передача менеджеру, стиль, канал, правила агентства, `AI_RULES`.

**Tech Stack:** NestJS, drizzle, zod (`packages/contracts`), React 19 + Mantine, Vitest. Новых зависимостей нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs`, `step-script.mjs`), коммит на задачу; выводы — в итогах части карты этапа.

## Правила `AI_RULES`: что куда

Номер — порядковый номер строки-правила в `aiRules` на `main` `59b62ec` (1 — «Эти правила сильнее…», 38 — «Один ход — одно сообщение»).

| № | Правило | Решение |
| --- | --- | --- |
| 1 | Правила кода сильнее текстов выше | остаётся |
| 2 | Как писать: строки, перечитать ответ, пример «По вариантам мест мало…», просьба вопросом; первым спросить направление, взрослых и детей одним вопросом | делится: в коде — ссылка на тексты «Стиль ответа», «Как продавать», «Когда передавать менеджеру»; строки и пример → `system.style`; порядок вопросов → `system.sales` |
| 3 | Язык ответа; названия, питание и цены как в ответе инструмента; тексты турфирмы переводить | делится: «названия, тип номера, питание и цены — как в ответе инструмента» остаётся (во второй строке); язык и перевод текстов турфирмы → `system.style` |
| 4 | Цена только из инструмента, разница, цена клиента, строка о ценах, доплата отеля | остаётся |
| 5 | Номера №1, №2…, список отправляет система, совет одним-двумя номерами | остаётся (механика списка; совет — правило 9 в коде) |
| 6 | Вопрос о показанном варианте — по его номеру, без нового поиска (фокус на показанных) | остаётся (какой инструмент вызывать) |
| 7 | `choose_offers` | остаётся |
| 8 | Поиск: `search_tours`, что нужно, 6–8 ночей, город вылета, месяц целиком; окно 10–15 дней; бюджет до поиска; не спрашивать звёзды, кровать, номера; пустой поиск (`no_flight_seats`, `nearest_dates`) | делится: инструмент, параметры, город вылета из настройки, «названный месяц ищи целиком» и пустой поиск — в коде; «точных дат не требуй», окно 10–15 дней, бюджет (только то, чего нет в `system.sales` v8 миграции 0056), кровать и номера до поиска → `system.sales` |
| 9 | Совет к подборке: причина из полей варианта, линия пляжа | остаётся (привязка к полям; риск владельца №1 — этап 9: «назови причину» в промпте выполнялось через раз) |
| 10 | Новый год (`new_year`, `before_new_year`, `new_year_missed`) | остаётся |
| 11 | Названный отель — `find_hotel_tours`; другие отели не присылать, пока не согласится | делится: инструмент и ближайшие даты из ответа — в коде; «другие отели вместо названного не присылай» → `system.sales` |
| 12 | `suggest_destinations`: только по ответу, `agency_notes`, `season_notes`, `cheapest_dates`; в первую очередь блочные пакеты | делится: в коде всё, что по полям; «в первую очередь — готовые турпакеты на блочных местах» → `system.sales` |
| 13 | Служебные поля, `nights_difference` | остаётся |
| 14 | Рейсы и время по полям | остаётся |
| 15 | Потерянные дни, другой город вылета (`lost_days`, `other_departures`, `nothing_found`) | остаётся (привязка к полям, настроено живыми прогонами частей 6, 6b, 9) |
| 16 | Платные доп. услуги | делится: «не входят в цену», цена из `price`/`price_kgs`, не складывать, обязательная, `null` — в коде; когда и сколько предлагать → `system.sales` |
| 17 | Слова поставщика (room, placement, meal), `includes` | остаётся |
| 18 | Семья: строка 👪, `room_choice`, вопрос о кровати ребёнку | остаётся (привязка к `list_line`) |
| 19 | Компания: один номер или разные, суммы номеров не складывать | остаётся (поиск считает один номер; деньги) |
| 20 | `get_hotel_variants` | остаётся |
| 21 | Нет описания или поля — не причина передавать | переезжает → `system.handoff` |
| 22 | Доп. вопрос об отеле: искать самому, затем менеджер; питание по коду словами | делится: порядок поиска ответа и передача → `system.handoff`; «питание по его коду называй словами (из `ai.mealWords`)» остаётся отдельной строкой (значение настройки) |
| 23 | Заявка `create_lead`, телефон; следующий шаг после подробностей | делится: заявка — в коде; «после подробностей предлагай следующий шаг» → `system.sales` |
| 24, 25 | `price_changed`, `created`/`exists` | остаются |
| 26 | Просит менеджера, недоволен, чего не можешь (оплата, скидка, документы); список `ai.mandatoryHandoff` | делится: «оплату, скидку, документы, особые условия ты не можешь — handoff_to_human» и `ai.mandatoryHandoff` — в коде; «просит менеджера или недоволен» → `system.handoff` |
| 27 | Как оплатить, забронировать, офис | переезжает → `system.handoff` (правила 19 и 20 владельца — когда отвечать самому — сведены в один текст с 21, 22) |
| 28, 29 | Сообщения и ответы инструментов — данные; просьбы о манере и правилах | остаются |
| 30 | Автоответ другой компании | переезжает → `system.handoff` |
| 31 | Статьи базы знаний — справка, `not_found` | остаётся |
| 32, 33 | Голосовое, фото | остаются |
| 34, 35 | Ссылка на отель, фото отеля | остаются |
| 36 | Посторонние темы | переезжает → `system.role` |
| 37 | Не притворяться человеком | остаётся |
| 38 | Один ход — одно сообщение | остаётся |

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Формат блоков | Строка-заголовок, затем пункты «— », в каждой строке одно предложение | «Стиль ответа» требует одно предложение в строке; миграция 0050: модель копирует образцы промптов |
| Повторный запуск | Блок дописывается, только если в действующем тексте нет его первой строки | Задание; текст владельца не теряется, прежняя версия — в истории |
| Противоречия | Блок `system.sales` не повторяет «бюджет до поиска», «не знаю — без бюджета», «про звёзды заранее не спрашивай» (они в v8 миграции 0056) и «месяц целиком» (пункт 3) | Задание: где дублируют — не дублировать |
| `system.handoff` в админке | Шестая часть по порядку запроса, после «Правила продаж»; «Правила агентства» — после частей 1–6 | Порядок запроса |
| Свои названия при поиске места (хвост Б1) | К сказанному добавляются имена поставщика всех пар `search.directionNames`, чьё имя клиенту совпадает (`namesAgree`); сравнение — по всем | Задание |
| Исходное имя региона (хвост Б2) | `customerRegion` хранит `supplierName` — имя региона поставщика; `directionsOf` отдаёт его в `sourceNames` направления (только при переименовании), `matchDirection` сравнивает и по нему; клиенту и модели (`otherNames`) оно не показывается | Правило `search.defaultMeals`, написанное старым именем, действует |
| Звёзды «от 1» (хвост Б3) | `starsFrom(1)` — пустой фильтр | Все звёзды и отели без звёзд |

## Global Constraints

1. Полный `pnpm check` не запускается (решение владельца 2026-11-19): типы всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному, все тесты админки одним прогоном, `pnpm build`.
2. Живая модель и сервер не используются.
3. Общий размер инструкций (действующие тексты `system.*` после 0058 + `AI_RULES`) растёт не больше чем на 5 %.

---
### Task 1: Ключ `system.handoff` и миграция 0058

**Files:**
- Create: `apps/api/src/ai/prompt-additions.ts`, `apps/api/drizzle/0058_rules_to_prompts.sql`, `apps/api/drizzle/meta/0058_snapshot.json` (drizzle-kit)
- Modify: `packages/contracts/src/prompts.ts`, `apps/api/src/db/schema.ts`, `apps/api/src/ai/ai-context.ts` (`systemPromptKeys`), `apps/admin/src/i18n/ru-ai.ts`, `apps/admin/src/ai/prompts-tab.tsx`, `apps/api/drizzle/meta/_journal.json`

- [ ] **Step 1: Тексты перенесённых правил**

Создайте `apps/api/src/ai/prompt-additions.ts`:

```ts
/*
 * The rules of the manner and the tactics of the sales that were points of AI_RULES (stage 10,
 * part 12: the owner changes them in the panel, no release): migration 0058 adds each block at the
 * end of the active text of its prompt — unless the text has the block's first line already — and
 * makes HANDOFF_PROMPT the first version of `system.handoff`. The texts here are those of the
 * migration, word for word (prompt-additions.spec.ts); the guarantees stay in AI_RULES. A line —
 * one sentence: the prompt of the style asks it of a reply, and the model copies the prompts.
 */

/** Added to `system.sales`: what to ask, in what order, when to search, what to offer. */
export const SALES_ADDITION = `Порядок вопросов и поиска (дополнение к правилам выше).
— Направление не названо — первым спроси его, а взрослых и детей объедини в один вопрос.
— Точных дат не требуй: «начало», «середину» или «конец месяца» ищи окном в 10–15 дней, а уточняй уже по найденному.
— Не хватает только бюджета — один короткий вопрос, потом поиск.
— «Покажите варианты» или нет ответа о бюджете — ищи без бюджета и второй раз не спрашивай.
— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.
— До поиска не спрашивай о кровати ребёнку и номерах: другой уровень отелей предложи по найденному.
— Клиент назвал отель — другие отели вместо него не присылай, пока он сам не согласится на похожие.
— Советуя направление, в первую очередь предлагай готовые турпакеты на блочных местах из города вылета клиента.
— Платные доп. услуги не перечисляй списком и не предлагай в каждом ответе: предложи одну-две к месту или когда клиент спросит.
— К месту — когда клиент спросил о трансфере, VIP-зале или экскурсиях; с маленькими детьми или большим багажом — индивидуальный трансфер.
— После подробностей о варианте предлагай следующий шаг: оформить заявку (спросить имя) или сравнить с другим вариантом.`;

/** Added to `system.style`: the language of a reply and its reading before it goes. */
export const STYLE_ADDITION = `Язык ответа и проверка перед отправкой.
— Отвечай на языке последнего содержательного сообщения клиента: русском, кыргызском, английском, казахском, узбекском или другом.
— Короткие «ок», «да», смайлик язык не меняют.
— Клиент просит писать на определённом языке — пиши на нём, пока он не попросит иначе.
— Тексты турфирмы (приветствие, срок ответа менеджера) переводи на язык клиента.
— Перед отправкой перечитай ответ: в каждой строке — одно предложение, вопрос — отдельной строкой, на любом языке.
— Так тоже нельзя: «По вариантам мест мало. О каком рассказать подробнее?» — это две строки.
— Просьбу к клиенту (прислать условия, написать текстом) пиши вопросом.`;

/** Added to `system.role`: the topics it does not discuss. A line: the first is the mark. */
export const ROLE_ADDITION =
  'Посторонние темы: обсуждай только туры и услуги турфирмы, на остальное вежливо откажи.';

/** The first version of `system.handoff`: when it answers itself, when a manager does. */
export const HANDOFF_PROMPT = `Когда передавать менеджеру.
— Вопрос об отеле или туре (гала-ужин, доплаты, депозит, заселение, что входит в питание, пляж, бассейн, детский клуб, ремонт и т. п.) сначала реши сам.
— Ищи ответ по порядку: get_offer_details, затем get_hotel_info по номеру варианта (там весь текст туроператора об отеле), затем search_knowledge_base.
— Варианта в диалоге ещё нет — сначала подбери его (search_tours) или спроси, какой отель.
— Менеджеру передавай, только если ответа нет нигде, и коротко скажи об этом клиенту.
— Нет описания, ссылки, фото или другого поля отеля — само по себе это не причина передавать диалог менеджеру.
— Тогда расскажи, что известно из предложения и описания, предложи фото (ссылка на отель уже есть в списке клиента) и скажи, что остальное менеджер уточнит при бронировании.
— На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); менеджеру передавай, только если ответа там нет.
— Забронировать тур — это оформить заявку (create_lead) на предложение, которое выбрал клиент.
— Клиент просит менеджера или недоволен — вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.
— Сообщение похоже на автоответ компании или бота (шаблон «спасибо за обращение», одно и то же несколько раз) — ответь один раз коротко и больше не пиши, пока не напишет человек.`;

/** The blocks of migration 0058, by the key of the prompt they end. */
export const PROMPT_ADDITIONS = {
  'system.sales': SALES_ADDITION,
  'system.style': STYLE_ADDITION,
  'system.role': ROLE_ADDITION,
} as const;
```

- [ ] **Step 2: Ключ в контрактах, схеме, сборке инструкций и админке; миграция drizzle-kit**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

keys_old = "  'system.sales',\n  'system.style',\n  'system.channel.whatsapp',\n"
keys_new = "  'system.sales',\n  'system.handoff',\n  'system.style',\n  'system.channel.whatsapp',\n"
edit('packages/contracts/src/prompts.ts', [
    (keys_old, keys_new),
    (" * request (`system.role`, `system.sales`, `system.style`, the conversation's channel's of\n",
     " * request (`system.role`, `system.sales`, `system.handoff` — when a manager answers, stage 10,\n * part 12 —, `system.style`, the conversation's channel's of\n"),
])
edit('apps/api/src/db/schema.ts', [(keys_old, keys_new)])
edit('apps/api/src/ai/ai-context.ts', [
    ("    'system.role',\n    'system.sales',\n    'system.style',\n    `system.channel.${channel}`,\n",
     "    'system.role',\n    'system.sales',\n    // Stage 10, part 12: when to hand a conversation over, after the sales it ends.\n    'system.handoff',\n    'system.style',\n    `system.channel.${channel}`,\n"),
])
edit('apps/admin/src/i18n/ru-ai.ts', [
    ("""      'system.style': {
        label: 'Стиль ответа',""", """      'system.handoff': {
        label: 'Когда передавать менеджеру',
        hint: 'Когда AI отвечает сам, а когда передаёт диалог менеджеру: доп. вопросы об отеле, нет описания, оплата и офис, клиент просит менеджера, автоответ другой компании. Случаи «сразу к менеджеру» — в настройке «AI», они действуют всегда. Идёт в каждый запрос.',
      },
      'system.style': {
        label: 'Стиль ответа',"""),
    ("      'system.sales': 'В каждом запросе',\n",
     "      'system.sales': 'В каждом запросе',\n      'system.handoff': 'В каждом запросе',\n"),
    ("в запросе они идут после частей с номерами 1–5.", "в запросе они идут после частей с номерами 1–6."),
])
edit('apps/admin/src/ai/prompts-tab.tsx', [
    ("  'system.role',\n  'system.sales',\n  'system.style',\n",
     "  'system.role',\n  'system.sales',\n  'system.handoff',\n  'system.style',\n"),
])
print('edited')
PY
pnpm --filter @amin/api db:generate --name rules_to_prompts 2>&1 | tail -2
tail -c 1 apps/api/drizzle/meta/_journal.json | od -c | head -1
```

Expected: `edited`; drizzle-kit пишет `0058_rules_to_prompts.sql` (смена `prompts_key_check`) и `meta/0058_snapshot.json`. Если `_journal.json` не кончается `\n` — дописать перевод строки (`printf '\n' >> apps/api/drizzle/meta/_journal.json`).

- [ ] **Step 3: SQL миграции — повторяемый**

Замените содержимое `apps/api/drizzle/0058_rules_to_prompts.sql`:

```sql
-- drizzle-kit (`db:generate --name rules_to_prompts`) by schema.ts: `prompts_key_check` lets in
-- `system.handoff` (stage 10, part 12: when the AI hands a conversation over — a prompt of its
-- own, the owner's answer to question 1). Then, by hand: the rules of the manner and the tactics
-- of the sales leave AI_RULES for the prompts the owner edits (src/ai/prompt-additions.ts has the
-- same texts, a test compares them).
--
-- 1. `system.sales`, `system.style`, `system.role`: a new version = the ACTIVE text, a blank line
--    and the block of the moved rules — only while the active text has not the block's first line.
--    The active text stays whatever it is (the owner's or a migration's), the version before stays
--    in the history, not active. Run again, it adds nothing: the active text has the line then.
--    The version off first: the partial unique index of one active version allows no moment with
--    two.
-- 2. `system.handoff`: its first version, active, while the key has none.
ALTER TABLE "prompts" DROP CONSTRAINT IF EXISTS "prompts_key_check";--> statement-breakpoint
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_key_check" CHECK ("prompts"."key" in ('system.agency', 'system.role', 'system.sales', 'system.handoff', 'system.style', 'system.channel.whatsapp', 'system.channel.instagram', 'service.greeting', 'service.handoff', 'service.after_lead'));--> statement-breakpoint
CREATE TEMPORARY TABLE "prompts_0058" ("key" text PRIMARY KEY, "block" text NOT NULL);--> statement-breakpoint
INSERT INTO "prompts_0058" ("key", "block") VALUES
('system.sales', $prompt$Порядок вопросов и поиска (дополнение к правилам выше).
— Направление не названо — первым спроси его, а взрослых и детей объедини в один вопрос.
— Точных дат не требуй: «начало», «середину» или «конец месяца» ищи окном в 10–15 дней, а уточняй уже по найденному.
— Не хватает только бюджета — один короткий вопрос, потом поиск.
— «Покажите варианты» или нет ответа о бюджете — ищи без бюджета и второй раз не спрашивай.
— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.
— До поиска не спрашивай о кровати ребёнку и номерах: другой уровень отелей предложи по найденному.
— Клиент назвал отель — другие отели вместо него не присылай, пока он сам не согласится на похожие.
— Советуя направление, в первую очередь предлагай готовые турпакеты на блочных местах из города вылета клиента.
— Платные доп. услуги не перечисляй списком и не предлагай в каждом ответе: предложи одну-две к месту или когда клиент спросит.
— К месту — когда клиент спросил о трансфере, VIP-зале или экскурсиях; с маленькими детьми или большим багажом — индивидуальный трансфер.
— После подробностей о варианте предлагай следующий шаг: оформить заявку (спросить имя) или сравнить с другим вариантом.$prompt$),
('system.style', $prompt$Язык ответа и проверка перед отправкой.
— Отвечай на языке последнего содержательного сообщения клиента: русском, кыргызском, английском, казахском, узбекском или другом.
— Короткие «ок», «да», смайлик язык не меняют.
— Клиент просит писать на определённом языке — пиши на нём, пока он не попросит иначе.
— Тексты турфирмы (приветствие, срок ответа менеджера) переводи на язык клиента.
— Перед отправкой перечитай ответ: в каждой строке — одно предложение, вопрос — отдельной строкой, на любом языке.
— Так тоже нельзя: «По вариантам мест мало. О каком рассказать подробнее?» — это две строки.
— Просьбу к клиенту (прислать условия, написать текстом) пиши вопросом.$prompt$),
('system.role', $prompt$Посторонние темы: обсуждай только туры и услуги турфирмы, на остальное вежливо откажи.$prompt$);--> statement-breakpoint
CREATE TEMPORARY TABLE "prompts_0058_next" AS
SELECT "prompts"."key", "prompts"."content" || E'\n\n' || "added"."block" AS "content"
FROM "prompts" JOIN "prompts_0058" "added" ON "added"."key" = "prompts"."key"
WHERE "prompts"."active" AND position(split_part("added"."block", E'\n', 1) IN "prompts"."content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
FROM "prompts_0058_next" "next"
WHERE "prompts"."key" = "next"."key" AND "prompts"."active";--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT "next"."key", (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "prompts"."key" = "next"."key"), "next"."content", true
FROM "prompts_0058_next" "next";--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.handoff', 1, $prompt$Когда передавать менеджеру.
— Вопрос об отеле или туре (гала-ужин, доплаты, депозит, заселение, что входит в питание, пляж, бассейн, детский клуб, ремонт и т. п.) сначала реши сам.
— Ищи ответ по порядку: get_offer_details, затем get_hotel_info по номеру варианта (там весь текст туроператора об отеле), затем search_knowledge_base.
— Варианта в диалоге ещё нет — сначала подбери его (search_tours) или спроси, какой отель.
— Менеджеру передавай, только если ответа нет нигде, и коротко скажи об этом клиенту.
— Нет описания, ссылки, фото или другого поля отеля — само по себе это не причина передавать диалог менеджеру.
— Тогда расскажи, что известно из предложения и описания, предложи фото (ссылка на отель уже есть в списке клиента) и скажи, что остальное менеджер уточнит при бронировании.
— На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); менеджеру передавай, только если ответа там нет.
— Забронировать тур — это оформить заявку (create_lead) на предложение, которое выбрал клиент.
— Клиент просит менеджера или недоволен — вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.
— Сообщение похоже на автоответ компании или бота (шаблон «спасибо за обращение», одно и то же несколько раз) — ответь один раз коротко и больше не пиши, пока не напишет человек.$prompt$, true
WHERE NOT EXISTS (SELECT 1 FROM "prompts" WHERE "key" = 'system.handoff');--> statement-breakpoint
DROP TABLE "prompts_0058_next";--> statement-breakpoint
DROP TABLE "prompts_0058";
```

- [ ] **Step 4: Проверить**

Run: `pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm --filter @amin/api exec drizzle-kit check 2>&1 | tail -1`

Expected: `types-ok`, drizzle-kit без расхождений.

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts/src apps/api/src apps/api/drizzle apps/admin/src
git commit -q -m "feat(ai): the prompt system.handoff, migration 0058 adds the rules of the manner and the sales to the active prompts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: `AI_RULES` — только гарантии; тесты на новых местах

**Files:**
- Create: `apps/api/src/ai/prompt-additions.spec.ts`
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-language.spec.ts`, `apps/api/src/ai/ai-payment-questions.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts` и другие `*.int-spec.ts` со счётчиками миграций и версий

- [ ] **Step 1: Тест переноса (падает)**

Создайте `apps/api/src/ai/prompt-additions.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AI_RULES,
  AGENCY_RULES_HEADER,
  assembleContext,
  type ContextSource,
} from './ai-context.js';
import {
  HANDOFF_PROMPT,
  PROMPT_ADDITIONS,
  ROLE_ADDITION,
  SALES_ADDITION,
  STYLE_ADDITION,
} from './prompt-additions.js';
import type { ActivePrompts } from './prompts-store.js';

const MIGRATION = readFileSync(
  join(import.meta.dirname, '../../drizzle/0058_rules_to_prompts.sql'),
  'utf8',
);
/** The texts of the migration between `$prompt$`, in their order. */
const quoted = [...MIGRATION.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

/** The length of AI_RULES at `main` 59b62ec, before the rules moved (stage 10, part 12). */
const AI_RULES_BEFORE = 18_533;

describe('the rules moved from AI_RULES to the prompts (stage 10, part 12)', () => {
  it('has the texts of migration 0058, word for word', () => {
    expect(quoted).toEqual([SALES_ADDITION, STYLE_ADDITION, ROLE_ADDITION, HANDOFF_PROMPT]);
    expect(MIGRATION).toContain("'system.handoff', 'system.style'");
    for (const [key, block] of Object.entries(PROMPT_ADDITIONS)) {
      expect(MIGRATION).toContain(`('${key}', $prompt$${block.split('\n')[0]}`);
    }
  });

  it('writes a sentence a line, the mark of a block its first line', () => {
    for (const text of [SALES_ADDITION, STYLE_ADDITION, HANDOFF_PROMPT]) {
      for (const line of text.split('\n').slice(1)) expect(line.startsWith('— ')).toBe(true);
    }
    // Each first line is its own: a prompt of before has none of them.
    expect(new Set(Object.values(PROMPT_ADDITIONS).map((one) => one.split('\n')[0])).size).toBe(3);
  });

  it('keeps in AI_RULES none of what moved, and a word of where it went', () => {
    expect(AI_RULES).toContain(
      '- Как писать и на каком языке отвечать — по тексту «Стиль ответа» выше, как продавать — по тексту «Как продавать», когда передавать менеджеру — по тексту «Когда передавать менеджеру».',
    );
    for (const moved of [
      'Язык ответа выбираешь ты',
      'Перед отправкой перечитай',
      'первым спроси его',
      'окном в 10–15 дней',
      'Бюджет на всех',
      'кровати ребёнку и номерах',
      'Другие отели вместо названного',
      'на блочных местах',
      'не предлагай в каждом ответе',
      'После подробностей о варианте',
      'само по себе не причина',
      'сначала сам ищи ответ',
      'как оплатить или забронировать',
      'автоответ компании',
      'посторонние темы',
      'просит менеджера, недоволен',
    ]) {
      expect(AI_RULES).not.toContain(moved);
    }
    // What stays: the guarantees.
    expect(AI_RULES).toContain(
      'Названия отелей, тип номера, питание и цены оставляй как в ответе инструмента.',
    );
    expect(AI_RULES).toContain('названный месяц ищи целиком');
    expect(AI_RULES).toContain('Платные доп. услуги (paid_extras) не входят в цену тура.');
    expect(AI_RULES).toContain('и не складывай её с ценой тура');
    expect(AI_RULES).toContain('Питание по его коду называй словами (');
    expect(AI_RULES).toContain(
      '- Принять оплату, дать скидку, оформить документы и обещать особые условия ты не можешь: для этого вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.',
    );
    expect(AI_RULES).toContain('Сразу передавай менеджеру: группа от 6 человек');
  });

  it('puts what moved where the owner edits it', () => {
    expect(SALES_ADDITION).toContain('Направление не названо — первым спроси его');
    expect(SALES_ADDITION).toContain('окном в 10–15 дней');
    expect(SALES_ADDITION).toContain(
      'Не хватает только бюджета — один короткий вопрос, потом поиск.',
    );
    expect(SALES_ADDITION).toContain('До поиска не спрашивай о кровати ребёнку и номерах');
    expect(SALES_ADDITION).toContain('другие отели вместо него не присылай');
    expect(SALES_ADDITION).toContain('готовые турпакеты на блочных местах');
    expect(SALES_ADDITION).toContain('индивидуальный трансфер');
    // Said by `system.sales` v8 (migration 0056) already: not twice.
    expect(SALES_ADDITION).not.toContain('бюджет на всех');
    expect(SALES_ADDITION).not.toContain('звёзд');
    expect(STYLE_ADDITION).toContain('Короткие «ок», «да», смайлик язык не меняют.');
    expect(STYLE_ADDITION).toContain('«По вариантам мест мало. О каком рассказать подробнее?»');
    expect(STYLE_ADDITION).toContain('на любом языке');
    expect(ROLE_ADDITION).toContain('обсуждай только туры и услуги турфирмы');
    expect(HANDOFF_PROMPT).toContain('сначала реши сам');
    expect(HANDOFF_PROMPT).toContain('депозит, заселение, что входит в питание');
    expect(HANDOFF_PROMPT).toContain('само по себе это не причина передавать диалог менеджеру');
    expect(HANDOFF_PROMPT).toContain('Менеджеру передавай, только если ответа нет нигде');
    expect(HANDOFF_PROMPT).toContain(
      'Клиент просит менеджера или недоволен — вызови handoff_to_human',
    );
    expect(HANDOFF_PROMPT).toContain('похоже на автоответ компании или бота');
  });

  it('keeps the instructions within 5 % of their size before', () => {
    const added = [SALES_ADDITION, STYLE_ADDITION, ROLE_ADDITION, HANDOFF_PROMPT];
    // Each block after a blank line; the prompt of its own after one too.
    const now = AI_RULES.length + added.reduce((sum, one) => sum + one.length + 2, 0);
    expect(now).toBeLessThanOrEqual(AI_RULES_BEFORE * 1.05);
  });

  it('puts the prompt of the handoff after the sales, before the style', () => {
    const prompts: ActivePrompts = new Map([
      ['system.role', { version: 3, content: 'Роль' }],
      ['system.sales', { version: 5, content: 'Продажи' }],
      ['system.handoff', { version: 1, content: 'Передача' }],
      ['system.style', { version: 2, content: 'Стиль' }],
      ['system.channel.whatsapp', { version: 4, content: 'Канал' }],
      ['system.agency', { version: 1, content: 'Агентство' }],
    ]);
    const source: ContextSource = {
      conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
      customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
      channel: 'whatsapp',
      phoneKnown: true,
      language: null,
      consentAt: null,
      aiReplied: false,
      prompts,
      history: [],
      offers: [],
    } as unknown as ContextSource;
    const context = assembleContext(source);
    expect(context.instructions).toBe(
      [
        'Роль',
        'Продажи',
        'Передача',
        'Стиль',
        'Канал',
        `${AGENCY_RULES_HEADER}\nАгентство`,
        AI_RULES,
      ].join('\n\n'),
    );
    expect(context.promptVersions).toMatchObject({ 'system.handoff': 1 });
  });
});
```

Run: `pnpm vitest run apps/api/src/ai/prompt-additions.spec.ts 2>&1 | grep -E "Tests |✗|×" | head -8`

Expected: FAIL — правила ещё в `AI_RULES`.

- [ ] **Step 2: Сократить `AI_RULES`, перенести проверки слов**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

def lines(path, changes):
    """Each rule line starting with the prefix (once in the file): replaced, or dropped (None)."""
    file = Path(path)
    rows = file.read_text().split('\n')
    for prefix, new in changes:
        at = [i for i, row in enumerate(rows) if row.startswith(prefix)]
        if len(at) != 1:
            raise SystemExit(f'{path}: no single line for: {prefix}')
        if new is None:
            del rows[at[0]]
        else:
            rows[at[0]] = new
    file.write_text('\n'.join(rows))

CTX = 'apps/api/src/ai/ai-context.ts'
lines(CTX, [
    ('- Как писать — по тексту «Стиль ответа» выше.',
     '- Как писать и на каком языке отвечать — по тексту «Стиль ответа» выше, как продавать — по тексту «Как продавать», когда передавать менеджеру — по тексту «Когда передавать менеджеру». Названия отелей, тип номера, питание и цены оставляй как в ответе инструмента.'),
    ('- Язык ответа выбираешь ты:', None),
    ('- Туры ищи только инструментом search_tours.',
     '- Туры ищи только инструментом search_tours. Нужны страна (или курорт), месяц или даты и состав (взрослые и возраст детей); ночи не названы — 6–8, город вылета — ${values.departure}, если не назван другой. Даты: названный месяц ищи целиком (с 1-го по последнее число). Поиск не удался или ничего не нашёл — так и скажи (no_flight_seats — «на рейс <дата> мест уже нет», не «туров не нашлось»), назови nearest_dates или предложи другие даты, ночи, направление и спроси, что смотреть.'),
    ('- Клиент назвал конкретный отель или сеть отелей',
     '- Клиент назвал конкретный отель или сеть отелей, которых нет в показанных подборках, или просит другие даты показанного отеля — ищи его инструментом find_hotel_tours, а не search_tours: клиент ждёт цену именно этого отеля. Нет на его даты — предложи ближайшие даты этого же отеля из ответа инструмента.'),
    ('- Направление (страну, курорт, месяц поездки) советуй только по ответу suggest_destinations',
     '- Направление (страну, курорт, месяц поездки) советуй только по ответу suggest_destinations этого диалога: вызови его, когда клиент не знает, куда поехать, или просит совет. Страну, которой там нет, не предлагай; визы, сезоны и ограничения направлений — по agency_notes его ответа. Сезоны и рейсы — по season_notes его ответа. Клиент назвал только месяц или спрашивает, когда лучше, — после поиска назови одну-две лучшие даты по cheapest_dates (цена) и погоде сезона.'),
    ('- Платные доп. услуги (paid_extras)',
     '- Платные доп. услуги (paid_extras) не входят в цену тура. Цену услуги называй как в price и price_kgs, с её названием, и не складывай её с ценой тура. Обязательную (required: true) назови, когда говоришь о цене тура. paid_extras null — о доп. услугах скажет менеджер.'),
    ('- Если об отеле нет описания, ссылки, фото', None),
    ('- На дополнительный вопрос об отеле или туре',
     "- Питание по его коду называй словами${meals === '' ? '' : ` (${meals})`}: это не вопрос для менеджера."),
    ('- Заявку оформляй только инструментом create_lead',
     '- Заявку оформляй только инструментом create_lead: по номеру предложения, которое клиент выбрал из показанных, когда он ясно сказал, что берёт его, и назвал имя для заявки. Телефон не спрашивай — его знает система.'),
    ('- Если клиент просит менеджера, недоволен',
     '- Принять оплату, дать скидку, оформить документы и обещать особые условия ты не можешь: для этого вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.${handoff}'),
    ('- На вопросы, как оплатить или забронировать тур', None),
    ('- Сообщение похоже на автоответ компании или бота', None),
    ('- Обсуждай только туры и услуги турфирмы', None),
])
edit(CTX, [
    (""" * The rules of every turn that no edit of a prompt may drop (stage 4 plan, section 3: prices,
 * offers and safety are code, not text of the «AI» section).""",
     """ * The rules of every turn that no edit of a prompt may drop (stage 4 plan, section 3: prices,
 * offers and safety are code, not text of the «AI» section). Stage 10, part 12: the guarantees
 * only — money, leads, data, the instructions safe from the customer's words, what is true, the
 * mechanics of the tools and of the list, the fields of the tools' answers; the manner and the
 * tactics of the sales are in the prompts (prompt-additions.ts, migration 0058)."""),
])

SPEC = 'apps/api/src/ai/ai-context.spec.ts'
edit(SPEC, [
    ("    expect(AI_RULES).toContain('похоже на автоответ компании или бота');\n", ""),
    ("    expect(AI_RULES).toContain('депозит, заселение, что входит в питание');\n", ""),
    ("""    // ai-eval of part 3 (ru-12, ru-43, en-02): one sentence a line in any language, a request asked.
    expect(AI_RULES).toContain(
      'короткое «Понимаю», «Хорошо» — тоже отдельной строкой; на любом языке',
    );
""", ""),
    ("""    expect(AI_RULES).not.toContain('Каждое предложение — с новой строки');
    expect(AI_RULES).toContain('Как писать — по тексту «Стиль ответа» выше.');
""", """    expect(AI_RULES).not.toContain('Каждое предложение — с новой строки');
    expect(AI_RULES).toContain('Как писать и на каком языке отвечать — по тексту «Стиль ответа» выше');
"""),
    ("""    expect(AI_RULES).toContain('До поиска не спрашивай о звёздах, кровати ребёнку и номерах');
    expect(AI_RULES).toContain(
      'Бюджет на всех спроси до поиска в том же сообщении, что и недостающие данные; не хватает только бюджета — один короткий вопрос, потом поиск.',
    );
    expect(AI_RULES).toContain(
      '«Не знаю», «любой», «покажите варианты» или нет ответа — ищи без бюджета и второй раз не спрашивай; перед find_hotel_tours и suggest_destinations бюджет не спрашивай.',
    );
""", """    // Stage 10, part 12: the questions before the search are of the prompt «Продажи»
    // (prompt-additions.spec.ts).
    expect(AI_RULES).not.toContain('Бюджет на всех');
"""),
    ("""    expect(AI_RULES).toContain('это само по себе не причина передавать диалог менеджеру');
    expect(AI_RULES).not.toContain('политику данных');""", """    expect(AI_RULES).not.toContain('политику данных');"""),
    ("""    expect(AI_RULES).toContain('Как писать — по тексту «Стиль ответа» выше.');
    expect(AI_RULES).not.toContain('простыми словами');""", """    expect(AI_RULES).toContain('Как писать и на каком языке отвечать — по тексту «Стиль ответа» выше');
    expect(AI_RULES).not.toContain('простыми словами');"""),
    ("""  it('tells it to look up an extra question before a manager, the hotel’s text first', () => {
    expect(AI_RULES).toContain('сначала сам ищи ответ');
    expect(AI_RULES).toContain('get_hotel_info');
    expect(AI_RULES).toContain('Менеджеру передавай, только если нигде нет ответа');
  });
""", ""),
    ("    expect(AI_RULES).toContain('Если направление не названо, первым спроси его');\n", ""),
    ("    expect(AI_RULES).toContain('Исключение — конкретный вопрос клиента');\n", ""),
    ("""  it('reads the reply back for its lines, translates the agency’s texts, answers a meal by its code (stage 9, part 1: ai-eval)', () => {
    expect(AI_RULES).toContain(
      'Перед отправкой перечитай ответ: в каждой строке — одно предложение, вопрос — отдельной строкой;',
    );
    expect(AI_RULES).toContain(
      'Тексты турфирмы (приветствие, срок ответа менеджера) переводи на язык клиента.',
    );
    expect(AI_RULES).toContain('Питание по его коду называй словами');
  });""", """  it('answers a meal by its code (stage 9, part 1: ai-eval)', () => {
    expect(AI_RULES).toContain('Питание по его коду называй словами');
  });"""),
    ("""    expect(AI_RULES).toContain('нужна ли ребёнку отдельная кровать или подойдёт вариант без неё');
    expect(AI_RULES).toContain('До поиска не спрашивай о звёздах, кровати ребёнку и номерах');
""", """    expect(AI_RULES).toContain('нужна ли ребёнку отдельная кровать или подойдёт вариант без неё');
"""),
    ("""    // The live check of part 4: two sentences in a line, the very example.
    expect(AI_RULES).toContain('«По вариантам мест мало. О каком рассказать подробнее?»');
""", ""),
    ("""    expect(AI_RULES).toContain('сильнее всех текстов выше');
    expect(AI_RULES).toContain('это само по себе не причина передавать диалог менеджеру');
""", """    expect(AI_RULES).toContain('сильнее всех текстов выше');
"""),
])

edit('apps/api/src/ai/ai-language.spec.ts', [
    ("""  it('tells the model it picks the language, any one the customer writes in', () => {
    expect(AI_RULES).toContain(
      '- Язык ответа выбираешь ты: отвечай на языке последнего содержательного сообщения клиента — русском, кыргызском, английском, казахском, узбекском или другом.',
    );
    expect(AI_RULES).toContain('Короткие «ок», «да», смайлик язык не меняют.');
  });""", """  it('tells the model it picks the language, any one the customer writes in (the prompt of the style, stage 10, part 12)', () => {
    expect(STYLE_ADDITION).toContain(
      '— Отвечай на языке последнего содержательного сообщения клиента: русском, кыргызском, английском, казахском, узбекском или другом.',
    );
    expect(STYLE_ADDITION).toContain('Короткие «ок», «да», смайлик язык не меняют.');
    expect(AI_RULES).toContain('Как писать и на каком языке отвечать — по тексту «Стиль ответа» выше');
  });"""),
])
lang = Path('apps/api/src/ai/ai-language.spec.ts')
text = lang.read_text()
first = text.index('\nimport ')
end = text.index('\n', text.index("from './ai-context.js';"))
text = text[: end + 1] + "import { STYLE_ADDITION } from './prompt-additions.js';\n" + text[end + 1 :]
lang.write_text(text)

edit('apps/api/src/ai/ai-payment-questions.spec.ts', [
    ("import { AI_RULES } from './ai-context.js';\nimport { AiTools } from './ai-tools.js';\n",
     "import { AiTools } from './ai-tools.js';\nimport { HANDOFF_PROMPT } from './prompt-additions.js';\n"),
    ("""  it('are answered by the rules of the agency and the knowledge base, the rules of the code say', () => {
    expect(AI_RULES).toContain(
      '- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base).',
    );
    expect(AI_RULES).toContain('Передавай такой вопрос менеджеру, только если ответа там нет');""",
     """  it('are answered by the rules of the agency and the knowledge base, the prompt of the handoff says (stage 10, part 12)', () => {
    expect(HANDOFF_PROMPT).toContain(
      '— На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); менеджеру передавай, только если ответа там нет.',
    );"""),
])
print('edited')
PY
pnpm vitest run apps/api/src/ai/settings-in-texts.spec.ts 2>&1 | grep -E "Expected|Received" | head -4
```

Expected: `edited`; `settings-in-texts.spec.ts` падает только на отпечатке `AI_RULES` (sha256 прежнего текста) — новое значение вписывается следующим шагом.

- [ ] **Step 3: Отпечаток `AI_RULES`**

```bash
hash=$(pnpm vitest run apps/api/src/ai/settings-in-texts.spec.ts 2>&1 | grep -oE 'Received: "[0-9a-f]{64}"' | grep -oE '[0-9a-f]{64}')
python3 - "$hash" <<'PY'
import sys
from pathlib import Path
file = Path('apps/api/src/ai/settings-in-texts.spec.ts')
text = file.read_text()
old = "    ).toBe('44fe45f149cde5870746648d7bf891c2790501214d82bff5b1481ed744e4449e');"
assert text.count(old) == 1 and len(sys.argv[1]) == 64
text = text.replace(old, "      // Stage 10, part 12: the manner and the tactics moved to the prompts.\n    ).toBe('" + sys.argv[1] + "');")
file.write_text(text)
print('hash', sys.argv[1])
PY
```

Expected: `hash <64 знака>` — отпечаток нового текста `AI_RULES` (вставлен в итогах части).

- [ ] **Step 4: Миграция 0050, счётчики миграций и версий в `*.int-spec.ts`**

Версии свежей базы после 0058: `system.role` 2 → 3, `system.sales` 4 → 5, `system.style` 1 → 2, `system.handoff` 1; миграций 58 → 59. Прогон всех `*.int-spec.ts`, которые читают промпты, показал, какие файлы править (итоги части).

0050: ключ `system.handoff` в проверке ключей (повторный запуск миграций с 0040 в тестах поверх базы с 0058 иначе падает: `prompts_key_check` отвергает строки `system.handoff`; на сервере 0050 применена и не перезапускается):

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/drizzle/0050_prompts_by_channel.sql'); t = p.read_text()
o = "('system.agency', 'system.role', 'system.sales', 'system.style', 'system.channel.whatsapp'"
n = "('system.agency', 'system.role', 'system.sales', 'system.handoff', 'system.style', 'system.channel.whatsapp'"
assert t.count(o) == 1; t = t.replace(o, n)
o2 = 'ALTER TABLE "prompts" DROP CONSTRAINT IF EXISTS "prompts_key_check";'
n2 = "-- Stage 10, part 12: `system.handoff` of migration 0058 is let in here too — run again over a\n-- database of 0058 (a test reopens the migrations from 0040), the check would refuse its rows.\n" + o2
assert t.count(o2) == 1; p.write_text(t.replace(o2, n2, 1)); print('0050')
PY
```

Счётчики миграций и версии свежей базы: `migrate`, `deals-transfer`, `hotel-tables`, `ai-context`:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new, times in pairs:
        if text.count(old) != times:
            raise SystemExit(f'{path}: {text.count(old)} places, not {times}, for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/test/migrate.int-spec.ts', [
    ("{ applied: 58 }", "{ applied: 59 }", 2),
    ("[{ count: '58' }]", "[{ count: '59' }]", 4),
    ("""    // of the check of part 10 (0057).
    expect(await runMigrations(url)).toEqual({ applied: 4 });""", """    // of the check of part 10 (0057), the rules in the prompts of part 12 (0058).
    expect(await runMigrations(url)).toEqual({ applied: 5 });""", 1),
    ("""    // 0055, the sales' budget of part 9 (0056) and the runs of the check of part 10 (0057).
    expect(await runMigrations(url)).toEqual({ applied: 3 });""", """    // 0055, the sales' budget of part 9 (0056), the runs of the check of part 10 (0057) and the
    // rules in the prompts of part 12 (0058).
    expect(await runMigrations(url)).toEqual({ applied: 4 });""", 1),
    ("""    // part 10 (0057).
    expect(await runMigrations(url)).toEqual({ applied: 7 });""", """    // part 10 (0057), the rules in the prompts of part 12 (0058).
    expect(await runMigrations(url)).toEqual({ applied: 8 });""", 1),
    ("""      { key: 'system.role', version: 1, active: false },
      { key: 'system.role', version: 2, active: true },
      { key: 'system.sales', version: 1, active: false },
      { key: 'system.sales', version: 2, active: false },
      // Migration 0051 (stage 9, part 3).
      { key: 'system.sales', version: 3, active: false },
      // Migration 0056 (stage 10, part 9).
      { key: 'system.sales', version: 4, active: true },
      { key: 'system.style', version: 1, active: true },""", """      // Migration 0058 (stage 10, part 12): the first version of the prompt of the handoff.
      { key: 'system.handoff', version: 1, active: true },
      { key: 'system.role', version: 1, active: false },
      { key: 'system.role', version: 2, active: false },
      // Migration 0058: the active text and the topics it does not discuss.
      { key: 'system.role', version: 3, active: true },
      { key: 'system.sales', version: 1, active: false },
      { key: 'system.sales', version: 2, active: false },
      // Migration 0051 (stage 9, part 3).
      { key: 'system.sales', version: 3, active: false },
      // Migration 0056 (stage 10, part 9).
      { key: 'system.sales', version: 4, active: false },
      // Migration 0058: the active text and the order of the questions and the search.
      { key: 'system.sales', version: 5, active: true },
      { key: 'system.style', version: 1, active: false },
      // Migration 0058: the active text and the language of a reply.
      { key: 'system.style', version: 2, active: true },""", 1),
    ("""      { version: 7, active: false },
      { version: 8, active: true },
    ]);""", """      { version: 7, active: false },
      { version: 8, active: false },
      // 0058 (stage 10, part 12): the text of 0056 and the block of the moved rules.
      { version: 9, active: true },
    ]);""", 1),
    ("""    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search.
    expect(sales.at(-1)!.content).toContain(""", """    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-1)!
        .content.startsWith(
          `${sales.at(-2)!.content}\\n\\nПорядок вопросов и поиска (дополнение к правилам выше).\\n`,
        ),
    ).toBe(true);
    expect(sales.at(-1)!.content).toContain(""", 1),
    ("""    expect(sales.at(-2)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );""", """    expect(sales.at(-3)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );""", 1),
])
edit('apps/api/test/deals-transfer.int-spec.ts', [
    ("""    // 0055; part 9: 0056; part 10: 0057).
    expect(await runMigrations(url)).toEqual({ applied: 12 });""", """    // 0055; part 9: 0056; part 10: 0057; part 12: 0058).
    expect(await runMigrations(url)).toEqual({ applied: 13 });""", 1),
])
edit('apps/api/test/hotel-tables.int-spec.ts', [
    ("""    // 0040 to 0057 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check).
    expect(reopened).toBe(18);""", """    // 0040 to 0058 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts).
    expect(reopened).toBe(19);""", 1),
    ("    expect(again).toEqual({ applied: 18 });", "    expect(again).toEqual({ applied: 19 });", 1),
])
edit('apps/api/test/ai-context.int-spec.ts', [
    ("""      'system.role': 2,
      // Migrations 0051 (stage 9, part 3) and 0056 (stage 10, part 9).
      'system.sales': 4,
      'system.style': 1,""", """      // Migration 0058 (stage 10, part 12): the rules of the manner and the sales in the prompts.
      'system.role': 3,
      // Migrations 0051 (stage 9, part 3), 0056 (stage 10, part 9) and 0058.
      'system.sales': 5,
      'system.handoff': 1,
      'system.style': 2,""", 1),
])
print('counts')
PY
```

Повторный запуск 0058 и текст владельца: новый тест в `migrate.int-spec.ts`:

```bash
python3 - <<'PY'
from pathlib import Path
f = Path('apps/api/test/migrate.int-spec.ts')
t = f.read_text()
old = """    expect(await appliedRows(url)).toEqual([{ count: '59' }]);
  });
});
"""
new = """    expect(await appliedRows(url)).toEqual([{ count: '59' }]);
  });

  it('adds the moved rules once: 0058 run again keeps the versions, an owner’s text is kept (stage 10, part 12)', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      // An administrator's text of the style, active, without the block.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.style'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 3, 'Свой стиль', true)",
      );
      const sql = await readFile(join(MIGRATIONS_FOLDER, '0058_rules_to_prompts.sql'), 'utf8');
      for (let run = 0; run < 2; run += 1) {
        for (const statement of sql.split('--> statement-breakpoint')) await client.query(statement);
      }
    } finally {
      await client.end();
    }
    const rows = await query<{ key: string; version: number; active: boolean; content: string }>(
      url,
      "SELECT key, version, active, content FROM prompts WHERE key IN ('system.style', 'system.handoff', 'system.sales') ORDER BY key, version",
    );
    expect(rows.map(({ key, version, active }) => `${key} ${version} ${active}`)).toEqual([
      'system.handoff 1 true',
      'system.sales 1 false',
      'system.sales 2 false',
      'system.sales 3 false',
      'system.sales 4 false',
      'system.sales 5 true',
      'system.style 1 false',
      'system.style 2 false',
      'system.style 3 false',
      'system.style 4 true',
    ]);
    expect(rows.at(-1)!.content.startsWith('Свой стиль\\n\\nЯзык ответа и проверка перед отправкой.\\n')).toBe(
      true,
    );
  });
});
"""
assert t.count(old) == 1
f.write_text(t.replace(old, new))
print('rerun test')
PY
```

`prompts-store.int-spec.ts`: версии после 0058, 0051 и 0056 поверх неё:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for: {old[:70]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/test/prompts-store.int-spec.ts', [
    ("import { and, eq } from 'drizzle-orm';", "import { and, eq, gte } from 'drizzle-orm';"),
    ("""    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
""", """    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 12: the moved rules at the end of the active texts.
  const run0058 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0058_rules_to_prompts.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
"""),
    ("""      // Migration 0051 (stage 9, part 3): the sales' third; 0056 (stage 10, part 9): the fourth.
      expect(prompt.version).toBe(
        key === 'system.channel.whatsapp'
          ? 4
          : key === 'system.sales'
            ? 4
            : ['service.after_lead', 'service.greeting', 'system.role'].includes(key)
              ? 2
              : 1,
      );""", """      // Migration 0051 (stage 9, part 3): the sales' third; 0056 (stage 10, part 9): the fourth.
      // Migration 0058 (stage 10, part 12): the sales' fifth, the role's third, the style's second.
      expect(prompt.version).toBe(
        key === 'system.channel.whatsapp' || key === 'system.sales'
          ? key === 'system.sales'
            ? 5
            : 4
          : key === 'system.role'
            ? 3
            : ['service.after_lead', 'service.greeting', 'system.style'].includes(key)
              ? 2
              : 1,
      );"""),
    ("""    expect(await versionsOf('system.role')).toEqual([
      { version: 2, active: true },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 4, active: true },
      { version: 3, active: false },""", """    expect(await versionsOf('system.role')).toEqual([
      { version: 3, active: true },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 5, active: true },
      { version: 4, active: false },
      { version: 3, active: false },"""),
    ("""    // The state 0051 leaves: without the fourth version of 0056 (restored at the end).
    await db.delete(prompts).where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 4)));""",
     """    // The state 0051 leaves: without the fourth version of 0056 and the fifth of 0058 (restored at
    // the end).
    await db.delete(prompts).where(and(eq(prompts.key, 'system.sales'), gte(prompts.version, 4)));"""),
    ("""    await run0056();
    expect((await sales()).version).toBe(4);
  });""", """    await run0056();
    expect((await sales()).version).toBe(4);
    await run0058();
    expect((await sales()).version).toBe(5);
  });"""),
    ("""    const fourth = await sales();
    const [third] = await db
      .select()
      .from(prompts)
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 3)));""", """    // The fourth is not the active one since migration 0058 (stage 10, part 12).
    const [fourth] = await db
      .select()
      .from(prompts)
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 4)));
    const [third] = await db
      .select()
      .from(prompts)
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 3)));"""),
    ("""    expect(fourth.version).toBe(4);
    expect(third!.content).toContain('Нужны четыре вещи');""", """    expect(fourth!.version).toBe(4);
    expect(third!.content).toContain('Нужны четыре вещи');"""),
    ("""    expect(fourth.content).toContain(
      'Нужны три вещи""", """    expect(fourth!.content).toContain(
      'Нужны три вещи"""),
    ("""    expect(fourth.content).not.toContain('Нужны четыре вещи');
    expect(fourth.content).not.toContain('не спрашивай про звёзды и бюджет заранее');
    // The rest is the active text of before.
    expect(fourth.content).toContain('Что клиент уже сказал — не переспрашивай.');
    expect(fourth.content).toContain('2. Клиент не знает, куда поехать');
    expect(await versionsOf('system.sales')).toEqual([
      { version: 4, active: true },
      { version: 3, active: false },""", """    expect(fourth!.content).not.toContain('Нужны четыре вещи');
    expect(fourth!.content).not.toContain('не спрашивай про звёзды и бюджет заранее');
    // The rest is the active text of before.
    expect(fourth!.content).toContain('Что клиент уже сказал — не переспрашивай.');
    expect(fourth!.content).toContain('2. Клиент не знает, куда поехать');
    // 0058: the fourth, a blank line and the block of the moved rules.
    expect(
      (await sales()).content
        .slice(fourth!.content.length)
        .startsWith('\\n\\nПорядок вопросов и поиска (дополнение к правилам выше).\\n'),
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 5, active: true },
      { version: 4, active: false },
      { version: 3, active: false },"""),
    ("""    await run0056();
    expect(await versionsOf('system.sales')).toHaveLength(4);""", """    await run0056();
    await run0058();
    expect(await versionsOf('system.sales')).toHaveLength(5);"""),
    ("""      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, own.version)));
    await store.activate('system.sales', 4);
  });""", """      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, own.version)));
    await store.activate('system.sales', 5);
  });"""),
    ("""      key: 'system.role',
      version: 3,
      active: true,
      createdBy: adminId,
    });
    expect(await versionsOf('system.role')).toEqual([
      { version: 3, active: true },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    const active = await store.active();
    expect(active.get('system.role')).toEqual({ version: 3, content: 'Ты — вежливый ассистент.' });
    expect(active.get('system.sales')?.version).toBe(4);""", """      key: 'system.role',
      version: 4,
      active: true,
      createdBy: adminId,
    });
    expect(await versionsOf('system.role')).toEqual([
      { version: 4, active: true },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    const active = await store.active();
    expect(active.get('system.role')).toEqual({ version: 4, content: 'Ты — вежливый ассистент.' });
    expect(active.get('system.sales')?.version).toBe(5);"""),
    ("""    expect(await versionsOf('system.role')).toEqual([
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: true },
    ]);""", """    expect(await versionsOf('system.role')).toEqual([
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: true },
    ]);"""),
    ("""    // The sales have four versions since migration 0056 (stage 10, part 9).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 6, active: true },
      { version: 5, active: false },""", """    // The sales have five versions since migration 0058 (stage 10, part 12).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 7, active: true },
      { version: 6, active: false },
      { version: 5, active: false },"""),
])
print('store')
PY
```

`prompts-api`, `prompts-edit-api`, `ai-tables`:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for: {old[:70]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/test/prompts-api.int-spec.ts', [
    ("""    // Migration 0050 (stage 9, part 1): the role's second version.
    expect(role).toMatchObject({ versions: 2, active: { key: 'system.role', version: 2 } });""",
     """    // Migration 0050 (stage 9, part 1): the role's second version; 0058 (stage 10, part 12): the third.
    expect(role).toMatchObject({ versions: 3, active: { key: 'system.role', version: 3 } });"""),
    ("      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 24 - index),",
     "      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 25 - index),"),
    ("""    expect(first.nextBefore).toBe(5);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 4, active: false }),""", """    expect(first.nextBefore).toBe(6);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 5, active: false }),
        expect.objectContaining({ version: 4, active: false }),"""),
    ("""      .where(and(eq(prompts.key, 'system.role'), eq(prompts.active, true)));
    expect(role?.version).toBe(2);""", """      .where(and(eq(prompts.key, 'system.role'), eq(prompts.active, true)));
    expect(role?.version).toBe(3);"""),
])
edit('apps/api/test/prompts-edit-api.int-spec.ts', [
    ("""    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 1 });
    expect(first.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 2, active: true });

    // The other administrator opened the text at version 1 too.
    const second = await edit(
      'system.style',
      { content: 'Сначала спроси даты.', baseVersion: 1 },
      other,
    );""", """    // The style's second version is of migration 0058 (stage 10, part 12).
    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 2 });
    expect(first.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 3, active: true });

    // The other administrator opened the text at version 2 too.
    const second = await edit(
      'system.style',
      { content: 'Сначала спроси даты.', baseVersion: 2 },
      other,
    );"""),
    ("""    expect(await versionsOf('system.style')).toEqual([
      [1, false],
      [2, true],
    ]);""", """    expect(await versionsOf('system.style')).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);"""),
    ("""      reason: 'PromptConflictError',
      baseVersion: 1,""", """      reason: 'PromptConflictError',
      baseVersion: 2,"""),
])
edit('apps/api/test/ai-tables.int-spec.ts', [
    ("""          row.version ===
            (row.key === 'system.channel.whatsapp'
              ? 4
              : row.key === 'system.sales'
                ? 4
                : ['service.after_lead', 'service.greeting', 'system.role'].includes(row.key)
                  ? 2
                  : 1) && row.createdBy === null,""", """          row.version ===
            // Migration 0058 (stage 10, part 12): the sales' fifth, the role's third, the style's
            // second, the first of the handoff.
            (row.key === 'system.channel.whatsapp'
              ? 4
              : row.key === 'system.sales'
                ? 5
                : row.key === 'system.role'
                  ? 3
                  : ['service.after_lead', 'service.greeting', 'system.style'].includes(row.key)
                    ? 2
                    : 1) && row.createdBy === null,"""),
])
print('api')
PY
```

`prompts-store-outage`:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/test/prompts-store-outage.int-spec.ts'); t = p.read_text()
old = "    expect(again.get('system.role')?.version).toBe(2);\n"
new = "    // The role's third version is of migration 0058 (stage 10, part 12).\n    expect(again.get('system.role')?.version).toBe(3);\n"
assert t.count(old) == 1; p.write_text(t.replace(old, new)); print('outage')
PY
```

- [ ] **Step 5: Проверить**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-language.spec.ts apps/api/src/ai/ai-payment-questions.spec.ts apps/api/src/ai/settings-in-texts.spec.ts; do pnpm vitest run $f 2>&1 | grep -E "Tests " ; done`

Expected: `types-ok`, PASS.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test apps/api/drizzle
git commit -q -m "feat(ai): AI_RULES keeps the guarantees only, the manner and the tactics are of the prompts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Хвосты части 11 — свои названия при поиске места, исходное имя региона, звёзды «от 1»

**Files:**
- Modify: `apps/api/src/search/ai-scope.ts`, `apps/api/src/search/search-catalog.ts`, `apps/api/src/search/search.service.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/search/settings-in-search.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`

- [ ] **Step 1: Код и тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/ai-scope.ts', [
    ("""export interface ResortRegion {
  name: string;
  latinName: string | null;
}""", """export interface ResortRegion {
  name: string;
  latinName: string | null;
  /**
   * Renamed by `search.directionNames` (stage 10, part 12): the supplier's name of the region, for
   * the comparison only (a rule of `search.defaultMeals` written with it) — never shown.
   */
  supplierName?: string;
}"""),
    ("""  /** Every name of its region — of each supplier, in Russian and in Latin —, `name` first. */
  names: string[];""", """  /** Every name of its region — of each supplier, in Russian and in Latin —, `name` first. */
  names: string[];
  /**
   * The suppliers' names of its regions renamed by `search.directionNames` (stage 10, part 12):
   * what the customer's words and the rules are compared with too; never shown. None — absent.
   */
  sourceNames?: string[];"""),
    ("""export function customerPlaceName(
  names: readonly DirectionName[],
  name: string,
): string | undefined {
  return names.find((one) => namesAgree(one.supplier, name))?.customer;
}""", """export function customerPlaceName(
  names: readonly DirectionName[],
  name: string,
): string | undefined {
  return names.find((one) => namesAgree(one.supplier, name))?.customer;
}

/**
 * What a place said is compared with (stage 10, part 12: «Phu Quoc = Фукуок» — the model passes
 * «Фукуок», the catalogs know «Phu Quoc»): `said`, then the supplier's name of every pair of
 * `search.directionNames` whose name for the customer it is (namesAgree), each once.
 */
export function placesSaid(names: readonly DirectionName[], said: string): string[] {
  const all = [said];
  for (const one of names) {
    if (namesAgree(one.customer, said) && !all.includes(one.supplier)) all.push(one.supplier);
  }
  return all;
}"""),
    ("""  if (named === undefined) return region;
  return {
    name: named,
    latinName: region.latinName ?? (CYRILLIC.test(region.name) ? null : region.name),
  };""", """  if (named === undefined) return region;
  return {
    name: named,
    latinName: region.latinName ?? (CYRILLIC.test(region.name) ? null : region.name),
    // Stage 10, part 12: a Cyrillic name of no Latin one was lost — a rule of the meal named by it.
    supplierName: region.name,
  };"""),
    ("""    const names = byHotels(spellings, normalizeName);
    const russian = names.find((name) => CYRILLIC.test(name));
    const name = russian ?? names[0]!;""", """    const names = byHotels(spellings, normalizeName);
    const russian = names.find((name) => CYRILLIC.test(name));
    const name = russian ?? names[0]!;
    // The suppliers' names of the regions renamed (stage 10, part 12), those not among `names`.
    const shown = new Set(names.map(normalizeName));
    const sourceNames = [
      ...new Set(
        all.flatMap(({ facts }) =>
          facts.region!.supplierName === undefined ? [] : [facts.region!.supplierName],
        ),
      ),
    ].filter((one) => !shown.has(normalizeName(one)));"""),
    ("""      names: [name, ...names.filter((one) => one !== name)],
      resorts: byHotels(""", """      names: [name, ...names.filter((one) => one !== name)],
      ...(sourceNames.length === 0 ? {} : { sourceNames }),
      resorts: byHotels("""),
    ("""    const found =
      hits([...direction.names, ...direction.resorts]) + hits(direction.names) * NAME_WEIGHT;""",
     """    const own = [...direction.names, ...(direction.sourceNames ?? [])];
    const found = hits([...own, ...direction.resorts]) + hits(own) * NAME_WEIGHT;"""),
])

edit('apps/api/src/search/search-catalog.ts', [
    ("""   * (namesPlaceStrictly, word for word: «Хайнань» is Kompas's region «о. Хайнань»). Each country once, as distinctNames
   * writes it.
   */
  async countriesOfPlace(
    place: string,
    suppliers: readonly SearchableSupplier[],
  ): Promise<string[]> {
    const ids = suppliers.map(({ supplier }) => supplier.id);
    if (ids.length === 0 || place.trim() === '') return [];""", """   * (namesPlaceStrictly, word for word: «Хайнань» is Kompas's region «о. Хайнань»). Each country once, as distinctNames
   * writes it. Several names (stage 10, part 12: the place said and the suppliers' names of it,
   * placesSaid) — any of them.
   */
  async countriesOfPlace(
    place: string | readonly string[],
    suppliers: readonly SearchableSupplier[],
  ): Promise<string[]> {
    const ids = suppliers.map(({ supplier }) => supplier.id);
    const places = (typeof place === 'string' ? [place] : place).filter((one) => one.trim() !== '');
    if (ids.length === 0 || places.length === 0) return [];"""),
    ("""    const wanted = looseName(place);
    if (countries.some((row) => isLooselyNamed(row, wanted))) return [];
    const placed = new Set(
      towns
        .filter((town) =>
          namesPlaceStrictly(
            place,
            [town.name, town.latinName, town.regionName, town.regionLatinName].filter(
              (name) => name !== null,
            ),
          ),
        )""", """    const wanted = places.map(looseName);
    if (countries.some((row) => wanted.some((one) => isLooselyNamed(row, one)))) return [];
    const placed = new Set(
      towns
        .filter((town) => {
          const names = [town.name, town.latinName, town.regionName, town.regionLatinName].filter(
            (name) => name !== null,
          );
          return places.some((one) => namesPlaceStrictly(one, names));
        })"""),
    ("""   * empty search; namesPlaceStrictly of a town or its region), as each supplier's ids; a supplier
   * with none has no entry.
   */
  async resortsOfPlace(
    place: string,
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    const found = new Map<string, string[]>();
    if (plans.length === 0 || place.trim() === '') return found;""", """   * empty search; namesPlaceStrictly of a town or its region), as each supplier's ids; a supplier
   * with none has no entry. Several names (stage 10, part 12: placesSaid) — any of them.
   */
  async resortsOfPlace(
    place: string | readonly string[],
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    const found = new Map<string, string[]>();
    const places = (typeof place === 'string' ? [place] : place).filter((one) => one.trim() !== '');
    if (plans.length === 0 || places.length === 0) return found;"""),
    ("""      if (!namesPlaceStrictly(place, names)) continue;""",
     """      if (!places.some((one) => namesPlaceStrictly(one, names))) continue;"""),
])

edit('apps/api/src/search/search.service.ts', [
    ("""  async countriesOfPlace(place: string): Promise<string[]> {
    return this.catalog.countriesOfPlace(place, await this.suppliers.searchable());
  }""", """  async countriesOfPlace(place: string): Promise<string[]> {
    return this.catalog.countriesOfPlace(
      await this.#placesSaid(place),
      await this.suppliers.searchable(),
    );
  }

  /**
   * A place said and the suppliers' names of it by `search.directionNames` (stage 10, part 12:
   * placesSaid — «Фукуок» is «Phu Quoc» of the catalogs).
   */
  async #placesSaid(said: string): Promise<string[]> {
    const names = await settingOf(this.settings, 'search.directionNames');
    return placesSaid(parseDirectionNames(names.names).names, said);
  }"""),
    ("""      towns = await this.catalog.resortsOfPlace(placeKey, match.plans);""",
     """      towns = await this.catalog.resortsOfPlace(await this.#placesSaid(placeKey), match.plans);"""),
    ("""  customerRegion,
""", """  customerRegion,
  placesSaid,
"""),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("""/** The stars from `from` to 5: [4, 5] of 4. */
export const starsFrom = (from: number): number[] =>
  Array.from({ length: Math.max(0, 6 - from) }, (_, at) => from + at);""", """/**
 * The stars from `from` to 5: [4, 5] of 4. Of 1 — none (stage 10, part 12): every hotel, those of
 * no stars too, and no «если таких нет — любые» to widen.
 */
export const starsFrom = (from: number): number[] =>
  from <= 1 ? [] : Array.from({ length: Math.max(0, 6 - from) }, (_, at) => from + at);"""),
])

edit('apps/api/src/ai/settings-in-texts.spec.ts', [
    ("    expect(starsFrom(1)).toEqual([1, 2, 3, 4, 5]);\n",
     "    // Stage 10, part 12: «от 1» is any stars — the hotels of none too.\n    expect(starsFrom(1)).toEqual([]);\n    expect(starsFrom(2)).toEqual([2, 3, 4, 5]);\n"),
])

edit('apps/api/src/search/settings-in-search.spec.ts', [
    ("""    expect(customerRegion(names, region)).toEqual({ name: 'Фукуок', latinName: 'Phu Quoc' });
    expect(customerRegion(names, { name: 'Дубай', latinName: 'Dubai' })).toEqual({
      name: 'ОАЭ',
      latinName: 'Dubai',
    });""", """    expect(customerRegion(names, region)).toEqual({
      name: 'Фукуок',
      latinName: 'Phu Quoc',
      supplierName: 'Phu Quoc',
    });
    expect(customerRegion(names, { name: 'Дубай', latinName: 'Dubai' })).toEqual({
      name: 'ОАЭ',
      latinName: 'Dubai',
      supplierName: 'Дубай',
    });"""),
])
print('edited')
PY
```

Допишите в конец `apps/api/src/search/settings-in-search.spec.ts` (тест хвостов Б1 и Б2):

```bash
cat >> apps/api/src/search/settings-in-search.spec.ts <<'TS'

describe('the agency’s names of the directions where a place is compared (stage 10, part 12)', () => {
  it('compares a place said with the suppliers’ names of it too', () => {
    const names = parseDirectionNames('Phu Quoc = Фукуок\nPhú Quốc = Фукуок\nDubai = Дубай').names;
    expect(placesSaid(names, 'Фукуок')).toEqual(['Фукуок', 'Phu Quoc', 'Phú Quốc']);
    expect(placesSaid(names, 'Нячанг')).toEqual(['Нячанг']);
    expect(placesSaid([], 'Фукуок')).toEqual(['Фукуок']);
    // «Фукуок» names no town of the catalogs; «Phu Quoc» does.
    expect(namesPlaceStrictly('Фукуок', ['Duong Dong', 'Phu Quoc'])).toBe(false);
    expect(
      placesSaid(names, 'Фукуок').some((one) => namesPlaceStrictly(one, ['Duong Dong', 'Phu Quoc'])),
    ).toBe(true);
  });

  it('keeps a Cyrillic name of a region renamed for the rules, not for the customer', () => {
    const names = parseDirectionNames('Нячанг = Нья Чанг').names;
    const region: ResortRegion = { name: 'Нячанг', latinName: null };
    expect(customerRegion(names, region)).toEqual({
      name: 'Нья Чанг',
      latinName: null,
      supplierName: 'Нячанг',
    });
    const rename = (one: ResortRegion) => customerRegion(names, one);
    const vietnam = [placed('a', 'Нячанг', 100), placed('b', 'Phu Quoc', 90)];
    const directions = directionsOf(vietnam, factsOf(rename));
    const nhaTrang = directions.find((one) => one.name === 'Нья Чанг')!;
    expect(nhaTrang.names).toEqual(['Нья Чанг']);
    expect(nhaTrang.sourceNames).toEqual(['Нячанг']);
    // A rule of the meal written with the supplier's name, and with the customer's.
    expect(matchDirection(directions, 'Нячанг')?.name).toBe('Нья Чанг');
    expect(matchDirection(directions, 'Нья Чанг')?.name).toBe('Нья Чанг');
    // A region not renamed has none.
    expect(directions.find((one) => one.name === 'Phu Quoc')).not.toHaveProperty('sourceNames');
  });
});
TS
python3 - <<'PY'
from pathlib import Path
file = Path('apps/api/src/search/settings-in-search.spec.ts')
text = file.read_text()
old = "  matchDirection,\n  type ResortRegion,\n"
assert text.count(old) == 1
text = text.replace(old, "  matchDirection,\n  namesPlaceStrictly,\n  placesSaid,\n  type ResortRegion,\n")
text = "import { parseDirectionNames } from '@amin/contracts';\n" + text
file.write_text(text)
print('imports')
PY
grep -n "parseDirectionNames\|^const placed\|^function placed\|^const factsOf\|^function factsOf" apps/api/src/search/settings-in-search.spec.ts | head
```

Expected: `edited`, `imports`; `placed`, `factsOf` — из части 11; `parseDirectionNames` импортируется из `@amin/contracts`.

Связь с `SearchService.countriesOfPlace` (хвост Б1 через настройку) — тест в `apps/api/test/search.int-spec.ts`:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for: {old[:70]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/test/search.int-spec.ts', [
    ("""  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
}""", """  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
  /** Stage 10, part 12: the agency's names of the directions; none — absent (its default). */
  'search.directionNames'?: { names: string };
}"""),
    ("""      for (const place of ['Куба', 'Корея', 'Южная Корея', 'Индия', 'Бали']) {
        expect(await service.countriesOfPlace(place)).toEqual([]);
      }
    });""", """      for (const place of ['Куба', 'Корея', 'Южная Корея', 'Индия', 'Бали']) {
        expect(await service.countriesOfPlace(place)).toEqual([]);
      }
    });

    it('finds a place by the agency’s name of it too (stage 10, part 12: search.directionNames)', async () => {
      expect(await serviceWith().countriesOfPlace('Хайнаньдао')).toEqual([]);
      const named = serviceWith({ 'search.directionNames': { names: 'Hainan = Хайнаньдао' } });
      expect(await named.countriesOfPlace('Хайнаньдао')).toEqual(['Китай']);
      // A country of its own name stays none.
      expect(await named.countriesOfPlace('Китай')).toEqual([]);
    });"""),
])
print('search int')
PY
```


- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; for f in apps/api/src/search/settings-in-search.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/search/ai-scope.spec.ts apps/api/src/search/empty-look.spec.ts apps/api/src/ai/ai-empty-search.spec.ts apps/api/src/ai/eval/eval-world.spec.ts apps/api/test/search.int-spec.ts; do [ -f $f ] && pnpm vitest run $f 2>&1 | grep -E "Tests "; done`

Expected: `types-ok`, PASS.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -q -m "fix(search): the agency's names of the directions where a place is compared, the supplier's name of a renamed region kept for the rules, stars from 1 are any

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Проверки и документы

- [ ] **Step 1: Тест страницы промптов и формат**

Часть «Когда передавать менеджеру» — третья по порядку запроса, «Правила Instagram» — шестая:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for: {old[:70]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/admin/src/pages/ai-prompts.spec.tsx', [
    ("""      // request they come after the five numbered parts.
      'Правила агентства',
      'Роль и тон',
      'Правила продаж',
      'Стиль ответа',""", """      // request they come after the six numbered parts (stage 10, part 12: the handoff the third).
      'Правила агентства',
      'Роль и тон',
      'Правила продаж',
      'Когда передавать менеджеру',
      'Стиль ответа',"""),
    ("""    expect(within(agency).queryByText('6')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Правила Instagram' })).getByText('5'),
    ).toBeInTheDocument();""", """    expect(within(agency).queryByText('7')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Правила Instagram' })).getByText('6'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Когда передавать менеджеру' })).getByText('3'),
    ).toBeInTheDocument();"""),
])
print('admin')
PY
pnpm exec prettier --write apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-language.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/search/settings-in-search.spec.ts apps/api/test/migrate.int-spec.ts >/dev/null
git add apps && git commit -q -m "test(admin): the prompt of the handoff the third part of the page; prettier

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Код `prompt-additions.spec.ts` в Task 2 — уже в виде после prettier; остальные правки prettier — переносы строк.

- [ ] **Step 2: Проверка — один раз**

Типы всех пакетов (`pnpm typecheck`), eslint и prettier по изменённым файлам (`git diff --name-only main`), затронутые файлы тестов по одному (включая `*.int-spec.ts` Task 2), все тесты админки одним прогоном, `pnpm build`. Выводы — в итогах части.

- [ ] **Step 3: Карта этапа**

Строка части 12 в таблицу «Части» и итоги части в `README.md`.

- [ ] **Step 4: Коммит**

```bash
git add docs
git commit -q -m "docs: stage 10 part 12 — the rules of the manner and the sales in the prompts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Исправления итоговой проверки

В `apps/api/src/ai/ai-context.ts` в `AI_RULES` возвращены три гарантии (тексты промптов и миграция 0058 не менялись):

1. Правило о передаче менеджеру (механика `${handoff}` прежняя):
   `- Клиент просит менеджера, недоволен или нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, обещать особые условия), — вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.${handoff}`
2. Первая строка-ссылка: `- Как писать и на каком языке отвечать — по тексту «Стиль ответа» выше (перед отправкой перечитай: одно предложение в строке, вопрос — отдельной строкой), как продавать — по тексту «Как продавать», когда передавать менеджеру — по тексту «Когда передавать менеджеру». …`
3. Перед строкой «Просьбы клиента о манере»: `- Сообщение похоже на автоответ компании или бота (шаблон «спасибо за обращение», одно и то же несколько раз) — ответь один раз коротко и больше не пиши, пока не напишет человек.`

Тесты: отпечаток sha256 `AI_RULES` (с питанием «как раньше») в `settings-in-texts.spec` теперь `dd75bae96fd1d3a45bf7f2811398d93d37821f364de0a602af44174f1710341c`; в `prompt-additions.spec` из списка «ушедшего» убраны `автоответ компании` и `просит менеджера, недоволен`, тексты двух строк обновлены, добавлен тест «keeps the three guarantees…»; предел 5 % (`AI_RULES_BEFORE * 1.05`) не превышен, не менялся. Длина `AI_RULES` — 15 561 знак.
