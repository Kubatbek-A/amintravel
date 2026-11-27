# Этап 10, часть 37a — передача менеджеру не из-за одного вопроса, приветствие один раз, язык последнего сообщения, неясное голосовое

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет тексты `system.handoff` и `system.style` (миграция 0077) и добавляет инструмент модели с записью в диалог (`note_for_manager`): одна итоговая проверка (opus). Полный `pnpm check` не запускается (задание координатора: он — на слитом `main`). После 37a на той же ветке `stage-10-part-37` идёт 37b (задача 6, п. 5 — подписи списка по-кыргызски).

**Источник.** `.claude/tasks/task-2.md`, «Задача 5» (все пункты, с решениями владельца 2026-11-26: скидка и большая группа — не повод для немедленной передачи; статью про въезд в Китай владелец добавит сам) и «Задача 6», пункты 1–4.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-37` от `main` (`9f570dfa`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», счётчики миграций — командами шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `9f570dfa`, активные тексты — прогоном всех миграций на черновой базе)

1. **Передача из-за одного вопроса.** Активный `system.handoff` (v3): «- Менеджеру передавай, только если ответа нет нигде, и коротко скажи об этом клиенту.» и «…менеджеру передавай, только если ответа там нет.» (оплата, офис). `AI_RULES`: «Клиент просит менеджера, недоволен или нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, обещать особые условия), — вызови handoff_to_human…» и «Если search_knowledge_base ответил not_found … а если ответа нет и там — вызови handoff_to_human…». Описания: `handoff_to_human` («…или ты не можешь помочь»), его `reason` (`cannot_help` — «дать скидку…», «ответа нет нигде»), `HOTEL_NO_INFO` и `get_hotel_info` (`no_info` — «передай менеджеру»). `system.sales`, `system.role`, `system.agency`, каналы — немедленной передачи при скидке, группе или вопросе без ответа не велят («предложи менеджера», «уточнит менеджер» — согласуется). Настройка `ai.mandatoryHandoff` по умолчанию: больше пяти номеров, составной тур, авиабилеты, бизнес-класс, отмена — скидки и группы нет (значение на сервере не проверено).
2. **Пометка менеджеру.** Готовое средство — заметка системы в диалоге (`messages.author = 'system'`, `status = 'received'`, `addModeNote` в `conversations/system-notes.ts`): панель её показывает (`SystemNote` в `message-item.tsx`), в канал она не уходит, модель её не читает (`AiContextBuilder` исключает `system`), режим диалога не меняет. Заметки менеджера (`customer_notes`) — от имени менеджера, к клиенту, не к диалогу; отметка внимания (`conversations.attention`) — перечень причин сбоев. Инструмента модели для заметки без передачи нет.
3. **Повторное приветствие.** `service.greeting` подставляется только в первый ответ (`firstReply`), а `system.style` (блок «Время и перерыв») велит «Здоровайся по этому времени…» без «один раз»: на «Саламатсыздарбы» посреди диалога модель поздоровалась в ответ.
4. **Язык.** Подсказку «Язык клиента, по оценке системы» пишет `languageOf`: сообщение без кыргызских букв и слов — русское, если в нём не меньше 8 русских букв (`RUSSIAN_MIN_LETTERS`). «детям 1, 8, 10» — 5 букв: язык не определён, решило прежнее кыргызское голосовое — подсказка «кыргызский», и бот ответил по-кыргызски (12:18:04). Правило `system.style` «на языке последнего содержательного сообщения» есть; примера смешанного диалога нет.
5. **Голосовое.** Расшифровка уже помечена для модели: «[голосовое сообщение, расшифровка] …» (`VOICE_MARKS.transcript`), `AI_RULES`: «Если она бессвязна или непонятна, переспроси.» Правило `system.sales` «Возраст назван неточно … поставь возраст сам и не переспрашивай» модель применила к искажённой расшифровке («трём детям по 11 лет»).
6. **Распознавание.** `media.transcribe` (`voice-transcriber.ts`): модель `SPEECH_MODEL`, `languages: STT_LANGUAGES = []` (проба 2026-10-15: любой запрос с `ky` — 400; `['ru']` загоняет кыргызскую речь в русскую), подсказка `STT_PROMPT` кириллицей с несколькими кыргызскими словами. Определённые языки API сохраняются в `attachments.extract_language`, если ответ их даёт (`answer.languages`); пусто — API не смог надёжно определить язык (SDK: «An empty array indicates that no language could be reliably detected»), кода для этого не нужно.
7. **Eval** — 163 сценария, предел 180; у шага есть свой `language` и голосовое (`voice`). Противоречат новому правилу: ru-15 (экскурсии, `not_found` → `handoff: true`) и ru-50 (скидка после подборки → `handoff: true`).
8. Последняя миграция `main` — 0076 (77 миграций; журнал `when` 0076 — `1795696843457`). Активные: `system.handoff` v3, `system.style` v4.

## Решения автора

1. **Когда передавать** (задача 5, пп. 1, 2, 4): новый блок `system.handoff` «Вопрос без ответа, скидка и группа» (`HANDOFF_LATER`) и две строки v3 заменены ссылкой на него (`HANDOFF_LATER_LINES`). Передача — только: клиент просит менеджера или соглашается на предложение бота; недоволен; бот дважды подряд не смог помочь. Справочный вопрос без ответа — сказать известное, честно «этот пункт уточнит менеджер», пометка `note_for_manager`, продолжить подбор и спросить «Подключить менеджера сейчас или продолжим подбор?». Скидка, особые условия, группа — «по скидке ответит менеджер, а пока подберём тур», подбор дальше; передача — когда клиент выбрал вариант, со сводкой в `summary` (кто едет, даты, вариант, просьба); берёт вариант — заявка, а просьба о скидке перед ней — в `note_for_manager` (у заявки нет поля для неё). Скидку не обещать. Больше пяти номеров поиск не считает — как и было, к менеджеру со сводкой, когда собраны состав и даты (ru-119 не меняется). «После передачи бот молчит» не меняется.
2. **`AI_RULES` и описания** — к тому же правилу: строка передачи (просит, согласился, недоволен, дважды не смог; оплату, скидку, документы, условия не обещать — «решит менеджер», подбор дальше), строка `not_found` (пометка, не передача), описания `handoff_to_human` и его `reason`, `search_knowledge_base`, `get_hotel_info`, `HOTEL_NO_INFO`. Строку о данных клиента «просят … дать скидку … вежливо откажи» не трогаю: она о попытке изменить правила, не о вопросе клиента о скидке.
3. **Пометка менеджеру** (п. 3): инструмент `note_for_manager` (последним — кеш подсказки сбрасывается один раз): `note` до 300 знаков (`AI_NOTE_MAX`) → заметка системы в диалоге «AI оставил пометку для менеджера (диалог не передан): …» (`aiNoteText`, `AiLeads.noteForManager`), бот не останавливается; те же слова в диалоге второй раз не пишутся. Тестовый чат и eval пометку не пишут (у их `leads` нет метода) — модель получает тот же ответ `noted`. Новой таблицы и миграции схемы нет.
4. **Приветствие и язык** (задача 6, пп. 1, 4): блок `system.style` «Приветствие, два языка и голосовые» (`STYLE_ONCE_MIXED`): здороваться один раз, на приветствие посреди разговора — сразу по делу; два языка — язык последнего содержательного сообщения, подсказка системы — только подсказка; пример смешанного диалога. В коде: сообщение с цифрой и русским словом состава или срока (дети, ребёнок, взрослые, лет, года, человек, дней, дня) — русское (`RUSSIAN_WITH_NUMBER`: «детям 1, 8, 10»; «3 ночи», «Дубайга 7», «15-февраль» — по-прежнему ничего), а «балдар», «бала», «жаш», «жашта», «киши» — кыргызские слова (чтобы «балдар 1, 8, 10» не стало русским).
5. **Голосовое** (п. 2): в том же блоке — неясная или противоречащая расшифровка: не додумывать возраст, даты, числа, переспросить одним вопросом («Правильно ли я поняла: …?») или попросить написать текстом; это главнее допущения возраста из `system.sales`. В `AI_RULES` строка голосового уточнена тем же. Отметка расшифровки уже есть — код не нужен.
6. **Распознавание** (п. 3): `languages` не меняю (кыргызский API отвергает, `ru` загоняет кыргызскую речь в русскую). `STT_PROMPT` дополнен туристической лексикой обоих языков: направления (Хайнань, Санья, Дадунхай, Пхукет, Нячанг, Анталия, Дубай), «балдар», «бала», «жаш», «чоң киши», названия месяцев. Числа цифрами не прошу: модель распознавания стала бы уверенно «нормализовать» неясные слова. Определённый язык уже сохраняется, когда API его даёт.
7. **Миграция 0077** — новые версии АКТИВНЫХ `system.handoff` и `system.style` (по 0068): замены строк и блоки в конце, блок — только пока в тексте нет его первой строки; ключ, текст которого не меняется, версии не получает (повторный прогон ничего не меняет). Схема не меняется, снимок — копия 0076 с новыми `id`/`prevId`.
8. **Eval**: ru-15 и ru-50 — `handoff: false` и «менеджер» в ответе; новые ru-146 (анкеты посреди подбора), ru-147 («позовите менеджера» посреди подбора — передан), ru-148 (скидка до подборки — не передан, подбор дальше), ru-149 и ky-08 (приветствие посреди диалога — без приветствия), ru-150 (русское после кыргызского — по-русски), ky-09 (неясное голосовое — переспросить, без «11 лет»). Новых кодов нарушений нет. Сценариев 170, предел 180.
9. **Админка** не меняется: заметка системы уже показывается.

## Global Constraints

1. Полный `pnpm check` не запускается: `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ), `pnpm build`, `check-files.mjs`.
2. Живые поставщики, модель и распознавание речи не используются.
3. Миграция 0077 — только новые версии `system.handoff` и `system.style`; контракт и админка не меняются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/37a-handoff-greeting-language-voice.md`, рабочая папка — корень ветки.

---

### Task 1: Пометка менеджеру и правила передачи в коде

**Files:**
- Create: `apps/api/src/ai/ai-manager-note-tool.spec.ts`, `apps/api/test/ai-manager-note.int-spec.ts`
- Modify: `apps/api/src/conversations/system-notes.ts` (`AI_NOTE_MAX`, `aiNoteText`), `apps/api/src/ai/ai-leads.ts` (`noteForManager`), `apps/api/src/ai/ai-tools.ts` (`note_for_manager`, `NOTED_FOR_MANAGER`, описания `handoff_to_human`, `search_knowledge_base`, `get_hotel_info`, `HOTEL_NO_INFO`), `apps/api/src/ai/ai-context.ts` (`AI_RULES`: передача, `not_found`, голосовое)
- Test: `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`, `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`, `apps/api/src/ai/ai-hotel-info-tool.spec.ts`, `apps/api/src/ai/ai-compare-departures-tool.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-manager-note-tool.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AI_NOTE_MAX, aiNoteText } from '../conversations/system-notes.js';
import { AI_RULES } from './ai-context.js';
import { AiTools, NOTED_FOR_MANAGER } from './ai-tools.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };
const QUESTION = 'Клиент спросил про анкеты для въезда в Китай, ответа в базе нет';

/** The tools whose store of notes keeps them in `notes`; without a store — the test chat. */
const toolsNoting = (notes?: [string, string][]) =>
  new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: unused, current: unused },
    settings,
    notes === undefined
      ? { create: unused }
      : {
          create: unused,
          noteForManager: (conversationId: string, note: string) => {
            notes.push([conversationId, note]);
            return Promise.resolve();
          },
        },
    { active: () => Promise.resolve(new Map()) },
  );
const describedBy = (tools: AiTools, name: string) =>
  JSON.stringify(tools.definitions.find((definition) => definition.name === name));

/*
 * Stage 10, part 37a (the task of 26.11, task 5: one question without an answer handed the
 * conversation over in the middle of the selection; the owner: «может спросить у него, нужен ли
 * менеджер»): the AI leaves the manager a note in the conversation and goes on.
 */
describe('a note for the manager without a handoff (stage 10, part 37a)', () => {
  it('leaves the note in the conversation, hands nothing over and tells the model to go on', async () => {
    const notes: [string, string][] = [];

    const result = await toolsNoting(notes).call(
      'note_for_manager',
      JSON.stringify({ note: `  ${QUESTION}  ` }),
      context,
    );

    expect(result.error).toBeUndefined();
    expect(result.handoff).toBeUndefined();
    expect(result.output).toEqual({ status: 'noted', message: NOTED_FOR_MANAGER });
    expect(NOTED_FOR_MANAGER).toContain('продолжай подбор');
    expect(notes).toEqual([[context.conversationId, QUESTION]]);
  });

  it('asks for the words of an empty note and writes nothing', async () => {
    const notes: [string, string][] = [];

    const result = await toolsNoting(notes).call(
      'note_for_manager',
      JSON.stringify({ note: '   ' }),
      context,
    );

    expect(result.output['status']).toBe('empty');
    expect(result.handoff).toBeUndefined();
    expect(notes).toEqual([]);
  });

  it('writes nothing without a store of notes (the test chat), the model goes on all the same', async () => {
    const result = await toolsNoting().call(
      'note_for_manager',
      JSON.stringify({ note: QUESTION }),
      context,
    );

    expect(result.output).toEqual({ status: 'noted', message: NOTED_FOR_MANAGER });
    expect(result.handoff).toBeUndefined();
  });

  it('is a note of the system the panel shows: the AI goes on, the conversation is not handed over', () => {
    expect(aiNoteText(QUESTION)).toBe(
      `AI оставил пометку для менеджера (диалог не передан): ${QUESTION}`,
    );
    expect(AI_NOTE_MAX).toBe(300);
  });

  it('comes last: the cache of the prompt resets once', () => {
    const tools = toolsNoting([]);

    expect(tools.definitions.at(-1)!.name).toBe('note_for_manager');
    expect(describedBy(tools, 'note_for_manager')).toContain('не передавая');
  });

  it('hands over when asked, agreed, displeased or twice not helped; a question without an answer, a discount, a group — a note, and the selection goes on', () => {
    const tools = toolsNoting([]);
    const handoff = describedBy(tools, 'handoff_to_human');

    expect(handoff).toContain('согласился на твоё предложение');
    expect(handoff).toContain('дважды подряд не смог помочь');
    expect(handoff).toContain('note_for_manager');
    expect(handoff).not.toContain('дать скидку');
    expect(describedBy(tools, 'search_knowledge_base')).toContain('note_for_manager');
    expect(describedBy(tools, 'get_hotel_info')).not.toContain('передай менеджеру');
    expect(AI_RULES).not.toContain('нужно то, чего ты сделать не можешь');
    expect(AI_RULES).not.toContain('а если ответа нет и там — вызови handoff_to_human');
    expect(AI_RULES).toContain('оставь пометку note_for_manager');
    expect(AI_RULES).toContain('не додумывай по ней возраст, даты и числа');
  });
});
```

Создайте `apps/api/test/ai-manager-note.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiContextBuilder } from '../src/ai/ai-context.js';
import { AiLeads } from '../src/ai/ai-leads.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { aiNoteText } from '../src/conversations/system-notes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, messages } from '../src/db/schema.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
const QUESTION = 'Клиент спросил про анкеты для въезда в Китай, ответа в базе нет';

/**
 * The note the AI leaves the manager without a handoff (stage 10, part 37a): a note of the system in
 * the conversation, written once for the same words; the conversation stays with the AI, and the
 * AI does not read the note.
 */
describe('the note of the AI for the manager (stage 10, part 37a)', () => {
  let pool: pg.Pool;
  let db: Db;
  let fixtures: LeadFixtures;
  let builder: AiContextBuilder;

  const aiLeads = () =>
    new AiLeads(
      db,
      pool,
      new ConversationOffers(db, pool),
      { recheck: () => Promise.reject(new Error('no recheck for a note')) },
      { info: () => undefined },
    );

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    fixtures = new LeadFixtures(db, `test-ai-manager-note-${runId}-`);
    builder = new AiContextBuilder(
      db,
      new PromptsStore(db, pool),
      new ConversationOffers(db, pool),
    );
  });

  afterEach(async () => {
    await fixtures.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('is a note of the system in the conversation, once for the same words; the AI keeps the conversation and does not read it', async () => {
    const conversation = await fixtures.conversation({ channel: 'instagram' });

    await aiLeads().noteForManager(conversation.id, QUESTION);
    await aiLeads().noteForManager(conversation.id, QUESTION);
    await aiLeads().noteForManager(conversation.id, 'Клиент просит скидку для 10 человек');

    const rows = await db
      .select({
        author: messages.author,
        direction: messages.direction,
        status: messages.status,
        channel: messages.channel,
        text: messages.text,
      })
      .from(messages)
      .where(eq(messages.conversationId, conversation.id))
      .orderBy(messages.occurredAt, messages.id);
    expect(rows).toEqual([
      {
        author: 'system',
        direction: 'out',
        status: 'received',
        channel: 'instagram',
        text: aiNoteText(QUESTION),
      },
      {
        author: 'system',
        direction: 'out',
        status: 'received',
        channel: 'instagram',
        text: aiNoteText('Клиент просит скидку для 10 человек'),
      },
    ]);
    const [mode] = await db
      .select({ mode: conversations.mode })
      .from(conversations)
      .where(eq(conversations.id, conversation.id));
    expect(mode).toEqual({ mode: 'ai' });
    // The history of the turn: the rules name «анкеты» themselves (migration 0077).
    const turn = await builder.build(conversation.id, { historyMessages: 40 });
    expect(JSON.stringify(turn!.input)).not.toContain('въезда в Китай');
  });
});
```

#### Правка `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`

Было:

```ts
    expect(names.slice(-8)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
    ]);
```

Стало:

```ts
    // Stage 10, part 37a: note_for_manager last.
    expect(names.slice(-9)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
    ]);
```

#### Правка `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`

Было:

```ts
    expect(names.slice(-8)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
    ]);
```

Стало:

```ts
    // Stage 10, part 37a: note_for_manager last.
    expect(names.slice(-9)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
    ]);
```

#### Правка `apps/api/src/ai/ai-hotel-info-tool.spec.ts`

Было:

```ts
    expect(names.slice(-4)).toEqual([
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
    ]);
    const description = toolsWith(FOUND).definitions.at(-4)!.description;
```

Стало:

```ts
    // Stage 10, part 37a: note_for_manager last.
    expect(names.slice(-5)).toEqual([
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
    ]);
    const description = toolsWith(FOUND).definitions.at(-5)!.description;
```

#### Правка `apps/api/src/ai/ai-compare-departures-tool.spec.ts`

Было:

```ts
    const definition = tools.definitions.at(-1)!;
    expect(definition.name).toBe('compare_departures');
```

Стало:

```ts
    // Stage 10, part 37a: note_for_manager after it.
    const definition = tools.definitions.at(-2)!;
    expect(definition.name).toBe('compare_departures');
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/ai-manager-note-tool.spec.ts apps/api/src/ai/ai-hotel-photos-tool.spec.ts apps/api/src/ai/ai-compare-departures-tool.spec.ts; do echo "== $f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL|Error" | head -4; done
```

Expected: `ai-manager-note-tool.spec` не собирается (нет `AI_NOTE_MAX`, `aiNoteText`, `NOTED_FOR_MANAGER`); порядок инструментов — падает.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
/** The longest summary of the conversation `handoff_to_human` leaves for the manager. */
export const HANDOFF_SUMMARY_MAX = 500;
```

Стало:

```ts
/** The longest summary of the conversation `handoff_to_human` leaves for the manager. */
export const HANDOFF_SUMMARY_MAX = 500;
/** The longest note `note_for_manager` leaves without a handoff (stage 10, part 37a). */
export const AI_NOTE_MAX = 300;

/**
 * The note of the system the AI leaves the manager without handing the conversation over (stage 10,
 * part 37a; the task of 26.11, task 5: a question the knowledge base has no answer to, a discount
 * asked): the panel shows it, the AI goes on and does not read it.
 */
export function aiNoteText(note: string): string {
  return `AI оставил пометку для менеджера (диалог не передан): ${note}`;
}
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import { and, eq } from 'drizzle-orm';
```

Стало:

```ts
import { and, eq, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
  leadEvents,
  leads,
} from '../db/schema.js';
```

Стало:

```ts
  leadEvents,
  leads,
  messages,
} from '../db/schema.js';
import { aiNoteText } from '../conversations/system-notes.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
      return keepWrittenPhone(tx, conversation.customerId, phone);
    });
  }
}
```

Стало:

```ts
      return keepWrittenPhone(tx, conversation.customerId, phone);
    });
  }

  /**
   * The note the AI leaves the manager without a handoff (stage 10, part 37a): a note of the system
   * in the conversation (`received`, never sent, not read by the AI), as a note of a change of the
   * mode is (addModeNote); the same words a second time — nothing. The mode is not touched: the AI
   * goes on. No log: the note has the customer's question.
   */
  async noteForManager(conversationId: string, note: string): Promise<void> {
    const text = aiNoteText(note);
    const [before] = await this.db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.author, 'system'),
          eq(messages.text, text),
        ),
      )
      .limit(1);
    if (before !== undefined) return;
    await this.db.insert(messages).values({
      conversationId,
      channel: sql`(select ${conversations.channel} from ${conversations} where ${conversations.id} = ${conversationId})`,
      direction: 'out',
      author: 'system',
      type: 'text',
      text,
      status: 'received',
      occurredAt: sql`now()`,
    });
  }
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import {
  type AiHandoff,
  HANDOFF_SUMMARY_MAX,
  HANDOFF_TOPICS,
} from '../conversations/system-notes.js';
```

Стало:

```ts
import {
  AI_NOTE_MAX,
  type AiHandoff,
  HANDOFF_SUMMARY_MAX,
  HANDOFF_TOPICS,
} from '../conversations/system-notes.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      'customer_asked — клиент просит менеджера; cannot_help — нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, особые условия), или ответа нет ни в правилах турфирмы, ни в get_hotel_info, ни в базе знаний — но не просто из-за того, что об отеле нет описания, ссылки или фото: конкретный вопрос клиента, на который нигде нет ответа, — это cannot_help; complaint — клиент недоволен; suppliers_failed — поиск туров не работает; other — другое',
```

Стало:

```ts
      'customer_asked — клиент просит менеджера или согласился на твоё предложение подключить его; cannot_help — ты дважды подряд не смог помочь клиенту, или он выбрал вариант, а нужно то, что решает только турфирма (скидка, особые условия, оплата, документы); complaint — клиент недоволен; suppliers_failed — поиск туров не работает; other — другое. Один вопрос без ответа в базе — не причина: оставь пометку note_for_manager и продолжай',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      'Номер телефона, который клиент сам написал в диалоге для связи с менеджером или для подборки в WhatsApp, с кодом страны, например +996 555 123 456 (местный 0555 123 456 пиши как +996 555 123 456); null - номера нет',
    ),
});
```

Стало:

```ts
      'Номер телефона, который клиент сам написал в диалоге для связи с менеджером или для подборки в WhatsApp, с кодом страны, например +996 555 123 456 (местный 0555 123 456 пиши как +996 555 123 456); null - номера нет',
    ),
});

/** What `note_for_manager` takes (stage 10, part 37a). */
const ManagerNoteInput = z.object({
  note: z
    .string()
    .max(AI_NOTE_MAX)
    .describe(
      'Для менеджера одной фразой: о чём спросил клиент и чего нет в базе или что он просит, например: «Клиент спросил про анкеты для въезда в Китай, ответа в базе нет»',
    ),
});

/**
 * What `note_for_manager` tells the model (stage 10, part 37a): the note is left, the conversation
 * stays with the AI.
 */
export const NOTED_FOR_MANAGER =
  'Пометка для менеджера оставлена в диалоге, диалог остаётся у тебя: ответь клиенту и продолжай подбор. О пометке клиенту не пиши - скажи, что этот пункт уточнит менеджер.';
const NOTE_EMPTY = 'Пометка пустая: напиши одной фразой, о чём спросил клиент.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
'Других сведений об этом отеле нет. Отвечай по ответу get_offer_details; если вопроса он не закрывает — проверь search_knowledge_base, а если и там нет ответа — скажи об этом коротко и передай менеджеру (handoff_to_human, reason cannot_help).';
```

Стало:

```ts
'Других сведений об этом отеле нет. Отвечай по ответу get_offer_details; если вопроса он не закрывает — проверь search_knowledge_base, а если и там нет ответа — скажи об этом коротко, скажи, что этот пункт уточнит менеджер, оставь пометку note_for_manager и продолжай: диалог из-за этого не передавай.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    private readonly leads: Pick<AiLeads, 'create'> & Partial<Pick<AiLeads, 'keepPhone'>>,
```

Стало:

```ts
    // A note for the manager (stage 10, part 37a); none — the test chat: nothing is kept.
    private readonly leads: Pick<AiLeads, 'create'> &
      Partial<Pick<AiLeads, 'keepPhone' | 'noteForManager'>>,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      this.#compareDepartures(),
    ];
```

Стало:

```ts
      this.#compareDepartures(),
      // Stage 10, part 37a: last, the cache of the prompt resets once.
      this.#noteForManager(),
    ];
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
'Ищет ответ в базе знаний турфирмы: визы, документы, оплата, рассрочка, услуги, офис. Вызывай на такие вопросы клиента. found — статьи турфирмы: отвечай по ним — пересказывай своими словами, по одному предложению в строке, а не абзацем статьи; not_found — ответа в базе нет.',
```

Стало:

```ts
'Ищет ответ в базе знаний турфирмы: визы, документы, оплата, рассрочка, услуги, офис. Вызывай на такие вопросы клиента. found — статьи турфирмы: отвечай по ним — пересказывай своими словами, по одному предложению в строке, а не абзацем статьи; not_found — ответа в базе нет: не придумывай его, скажи, что этот пункт уточнит менеджер, и оставь пометку note_for_manager.',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
no_info — других сведений нет: скажи об этом и, если вопрос остался без ответа, передай менеджеру.
```

Стало:

```ts
no_info — других сведений нет: скажи об этом и, если вопрос остался без ответа, скажи, что его уточнит менеджер, и оставь пометку note_for_manager.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        'Передаёт диалог менеджеру: после твоего ответа клиенту отвечает человек. Вызывай, когда клиент просит менеджера, недоволен, или ты не можешь помочь. Номер телефона, который клиент написал сам, передай в customer_phone, а не в summary.',
```

Стало:

```ts
        'Передаёт диалог менеджеру: после твоего ответа клиенту отвечает человек, а ты в диалоге больше не отвечаешь. Вызывай, когда клиент просит менеджера или согласился на твоё предложение подключить его, недоволен, или ты дважды подряд не смог помочь; просьбу о скидке, особых условиях, большой группе — со сводкой в summary, когда клиент выбрал вариант. На один вопрос без ответа не вызывай: оставь пометку note_for_manager и продолжай. Номер телефона, который клиент написал сам, передай в customer_phone, а не в summary.',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            ...(phone !== null && (kept === 'shared' || kept === 'other')
              ? { phone: { number: phone, kept } }
              : {}),
          },
        };
      },
    });
  }
}
```

Стало:

```ts
            ...(phone !== null && (kept === 'shared' || kept === 'other')
              ? { phone: { number: phone, kept } }
              : {}),
          },
        };
      },
    });
  }

  /**
   * A note for the manager without a handoff (stage 10, part 37a; the task of 26.11, task 5: a
   * question about the forms of the entry to China had no answer in the knowledge base, and the
   * whole selection went to a manager): a note of the system in the conversation; the AI goes on.
   */
  #noteForManager() {
    return tool({
      name: 'note_for_manager',
      description:
        'Оставляет менеджеру пометку в диалоге, не передавая его: ты продолжаешь отвечать клиенту. Вызывай, когда на вопрос клиента нет ответа ни в инструментах, ни в базе знаний (документы, анкеты, правила въезда, детали отеля), и когда клиент просит скидку или особые условия, а диалог ты пока не передаёшь. Клиенту о пометке не пиши: скажи, что этот пункт уточнит менеджер.',
      schema: ManagerNoteInput,
      run: async (input, context): Promise<ToolOutcome> => {
        const note = input.note.trim();
        if (note === '') return { output: { status: 'empty', message: NOTE_EMPTY } };
        await this.leads.noteForManager?.(context.conversationId, note);
        return { output: { status: 'noted', message: NOTED_FOR_MANAGER } };
      },
    });
  }
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Клиент просит менеджера, недоволен или нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, обещать особые условия), — вызови handoff_to_human и скажи о передаче по правилам передачи, срок - reply_promise.${handoff}
```

Стало:

```ts
- Клиент просит менеджера или соглашается на твоё предложение подключить менеджера, недоволен или ты дважды подряд не смог помочь — вызови handoff_to_human и скажи о передаче по правилам передачи, срок - reply_promise. Принять оплату, дать скидку, оформить документы, обещать особые условия ты не можешь: не обещай их, скажи, что это решит менеджер, и продолжай подбор — когда передавать диалог, сказано в тексте «Когда передавать менеджеру».${handoff}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
а если ответа нет и там — вызови handoff_to_human и скажи, что это уточнит менеджер.
```

Стало:

```ts
а если ответа нет и там — скажи, что знаешь, и что этот пункт уточнит менеджер, оставь пометку note_for_manager и продолжай: из-за одного такого вопроса диалог не передавай.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
Если она бессвязна или непонятна, переспроси.
```

Стало:

```ts
Если она бессвязна, непонятна или противоречит сказанному раньше, не додумывай по ней возраст, даты и числа — переспроси одним вопросом или попроси написать текстом.
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Хеш и размер правил**

Хеш `AI_RULES` и прибавка размера — из вывода тестов после шага 3 (вставлены сюда при применении).

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 35b: «откуда дешевле» — compare_departures, a search from another city when asked.
    ).toBe('8a9f10b0f701e72c021a14776a1b4b659f36b2a2c30844ed2e19fba737f7acf0');
```

Стало:

```ts
      // part 35b: «откуда дешевле» — compare_departures, a search from another city when asked;
      // part 37a: the handoff when asked, agreed, displeased or twice not helped, a note otherwise; a voice message unclear.
    ).toBe('d1d311af059143a19a4395cae69efeaa160368370d3707578151f628b242e7d9');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 35b: «откуда дешевле» — compare_departures, a search from another city when asked, +148.
```

Стало:

```ts
    // Stage 10, part 35b: «откуда дешевле» — compare_departures, a search from another city when asked, +148.
    // Stage 10, part 37a: the handoff later, the note for the manager, a voice message unclear, +411.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        211 +
        148,
```

Стало:

```ts
        211 +
        148 +
        411,
```

Прежние проверки строки передачи и `cannot_help` (части 12 и 30) — к новому правилу:

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain(
      '- Клиент просит менеджера, недоволен или нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, обещать особые условия), — вызови handoff_to_human и скажи о передаче по правилам передачи, срок - reply_promise.',
    );
```

Стало:

```ts
    // Stage 10, part 37a: a discount, special terms, a payment, documents are no handoff at once.
    expect(AI_RULES).toContain(
      '- Клиент просит менеджера или соглашается на твоё предложение подключить менеджера, недоволен или ты дважды подряд не смог помочь — вызови handoff_to_human и скажи о передаче по правилам передачи, срок - reply_promise.',
    );
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain(
      'Клиент просит менеджера, недоволен или нужно то, чего ты сделать не можешь',
    );
```

Стало:

```ts
    expect(AI_RULES).toContain(
      'Принять оплату, дать скидку, оформить документы, обещать особые условия ты не можешь: не обещай их, скажи, что это решит менеджер, и продолжай подбор',
    );
```

#### Правка `apps/api/src/ai/ai-payment-questions.spec.ts`

Было:

```ts
    expect(handoff).toContain(
      'cannot_help — нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, особые условия)',
    );
    expect(handoff).toContain('ни в правилах турфирмы, ни в get_hotel_info, ни в базе знаний');
```

Стало:

```ts
    // Stage 10, part 37a: what only the agency decides — once the customer chose a variant; one
    // question without an answer is a note, not a handoff.
    expect(handoff).toContain(
      'cannot_help — ты дважды подряд не смог помочь клиенту, или он выбрал вариант, а нужно то, что решает только турфирма (скидка, особые условия, оплата, документы)',
    );
    expect(handoff).toContain('Один вопрос без ответа в базе — не причина');
```

Применение: `node $T/apply-edits.mjs $P 1 . 4`.

- [ ] **Step 5: Тесты проходят, типы, линтер, коммит**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL"
pnpm exec vitest run apps/api/test/ai-manager-note.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
pnpm exec vitest run apps/api/test/ai-handoff-phone.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): note_for_manager - a question without an answer or a discount is a note in the conversation, not a handoff; the handoff when asked, agreed, displeased or twice not helped

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `types-ok`; тесты проходят; `eslint-ok`; prettier — чисто.

---

### Task 2: Язык короткого сообщения с числами и подсказка распознавания

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts` (`KYRGYZ_WORDS`, `RUSSIAN_WITH_NUMBER`, `languageOfText`), `apps/api/src/media/speech-to-text.ts` (`STT_PROMPT`)
- Test: `apps/api/src/ai/ai-language.spec.ts`, `apps/api/src/media/speech-to-text.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-language.spec.ts`

Было:

```ts
  it('reads the five newest messages only', () => {
```

Стало:

```ts
  it('reads a short Russian answer with numbers as Russian, a Kyrgyz one as Kyrgyz (stage 10, part 37a)', () => {
    // The dialogue of 26.11: «детям 1, 8, 10» after a Kyrgyz voice message was read as Kyrgyz.
    expect(languageOf(['детям 1, 8, 10', 'Саламатсыздарбы, Хайнанга барабыз'])).toBe('ru');
    expect(languageOfText('детям 1, 8, 10')).toBe('ru');
    expect(languageOfText('Детям 1, 8, 10')).toBe('ru');
    // A short Kyrgyz answer with a number is not Russian (review of part 37).
    for (const text of ['Дубайга 7', 'Санья 10', '15-февраль', '10-январда', 'Нячанг 5']) {
      expect([text, languageOfText(text)]).toEqual([text, null]);
    }
    expect(languageOfText('балдар 1, 8, 10')).toBe('ky');
    expect(languageOfText('3 бала, 11 жашта')).toBe('ky');
    expect(languageOfText('4 чоң киши')).toBe('ky');
    // Still too short to tell: a number with a word of four letters, a word alone.
    expect(languageOfText('3 ночи')).toBeNull();
    expect(languageOfText('Хорошо')).toBeNull();
    expect(languageOf(['спасибо', 'Түркияга тур канча турат?'])).toBe('ky');
  });

  it('reads the five newest messages only', () => {
```

#### Правка `apps/api/src/media/speech-to-text.spec.ts`

Было:

```ts
    expect(STT_PROMPT).not.toMatch(/[a-z]/i);
    expect(STT_LANGUAGES).toEqual([]);
  });
```

Стало:

```ts
    expect(STT_PROMPT).not.toMatch(/[a-z]/i);
    expect(STT_LANGUAGES).toEqual([]);
  });

  it('hints at the words of a tour in both languages: the directions, the children, the ages (stage 10, part 37a)', () => {
    for (const word of ['Хайнань', 'Санья', 'Дадунхай', 'Пхукет', 'балдар', 'жаш', 'чоң киши']) {
      expect([word, STT_PROMPT.includes(word)]).toEqual([word, true]);
    }
    // No order to write the numbers in digits: a word heard badly would come back a sure number.
    expect(STT_PROMPT).not.toContain('цифр');
    expect(STT_PROMPT.length).toBeLessThanOrEqual(400);
  });
```

Применение: `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/ai-language.spec.ts apps/api/src/media/speech-to-text.spec.ts; do echo "== $f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests  | FAIL " | head -4; done
```

Expected: по одному падающему тесту в каждом файле.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  /(?<!\p{L})(?:барбы|канча|керек|жакшы|кандай|эмне|качан|кайда|ооба|жок|менен|болобу|турат|саламатсызбы|сураныч|сиз|биз)(?!\p{L})/iu;
```

Стало:

```ts
  /(?<!\p{L})(?:барбы|канча|керек|жакшы|кандай|эмне|качан|кайда|ооба|жок|менен|болобу|турат|саламатсызбы|сураныч|сиз|биз|балдар|бала|жаш|жашта|киши)(?!\p{L})/iu;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
export const RUSSIAN_MIN_LETTERS = 8;
```

Стало:

```ts
export const RUSSIAN_MIN_LETTERS = 8;
/**
 * Russian words of a short answer with numbers (stage 10, part 37a: «детям 1, 8, 10» after a Kyrgyz
 * voice message was read as Kyrgyz, and the reply went in Kyrgyz): the words of a party and a stay;
 * «Дубайга 7», «15-февраль», «3 ночи» still tell nothing.
 */
const RUSSIAN_WITH_NUMBER =
  /(?<!\p{L})(?:дет\p{L}*|реб[её]н\p{L}*|взросл\p{L}*|лет|года?|человек\p{L}*|дней|дня)(?!\p{L})/iu;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  if (KYRGYZ_LETTERS.test(text) || KYRGYZ_WORDS.test(text)) return 'ky';
  return (text.match(CYRILLIC_LETTERS)?.length ?? 0) >= russianLetters ? 'ru' : null;
```

Стало:

```ts
  if (KYRGYZ_LETTERS.test(text) || KYRGYZ_WORDS.test(text)) return 'ky';
  const letters = text.match(CYRILLIC_LETTERS)?.length ?? 0;
  if (letters >= russianLetters) return 'ru';
  return /\p{N}/u.test(text) && RUSSIAN_WITH_NUMBER.test(text) ? 'ru' : null;
```

#### Правка `apps/api/src/media/speech-to-text.ts`

Было:

```ts
  'Голосовое сообщение клиента турфирме на русском или кыргызском языке. Записывай кириллицей, как сказано, без перевода. Туры, курорты, отели, перелёт, даты, ночи, цены; Түркия, Ысык-Көл, мейманкана, түн, баа.';
```

Стало:

```ts
  'Голосовое сообщение клиента турфирме на русском или кыргызском языке. Записывай кириллицей, как сказано, без перевода. Туры, курорты, отели, перелёт, даты, ночи, цены, взрослые, дети; Хайнань, Санья, Дадунхай, Пхукет, Нячанг, Анталия, Дубай; Түркия, Ысык-Көл, мейманкана, түн, баа, балдар, бала, жаш, чоң киши.';
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы, линтер, коммит**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai apps/api/src/media 2>&1 | grep -E "Test Files |Tests  | FAIL "
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api docs
git commit -m "feat(ai): a short Russian answer with numbers is Russian, the Kyrgyz words of children and ages are Kyrgyz; the hint of the recognition with the words of a tour in both languages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `types-ok`; тесты проходят; `eslint-ok`; prettier — чисто.

---

### Task 3: Тексты `system.handoff` и `system.style` (миграция 0077)

**Files:**
- Create: `apps/api/drizzle/0077_handoff_greeting_language.sql`, `apps/api/drizzle/meta/0077_snapshot.json` (копия `0076_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-handoff-later.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts` (`HANDOFF_LATER_LINES`, `HANDOFF_LATER`, `STYLE_ONCE_MIXED`), `apps/api/test/migrate.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-edit-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-handoff-later.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HANDOFF_LATER, HANDOFF_LATER_LINES, STYLE_ONCE_MIXED } from './prompt-additions.js';

const MIGRATION_0077 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0077_handoff_greeting_language.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;

describe('the handoff later, the greeting once, the language of the last message (stage 10, part 37a)', () => {
  it('is the text of migration 0077, word for word: two lines of the handoff changed, a block of each added to the active text once', () => {
    expect(quotedIn(MIGRATION_0077)).toEqual([
      ...HANDOFF_LATER_LINES.flat(),
      firstLine(HANDOFF_LATER),
      HANDOFF_LATER,
      firstLine(STYLE_ONCE_MIXED),
      STYLE_ONCE_MIXED,
    ]);
    expect(MIGRATION_0077).toContain(`"key" IN ('system.handoff', 'system.style')`);
  });

  it('hands over in three cases only; a question without an answer, a discount, a group go on with the selection', () => {
    const [noAnswer, office] = HANDOFF_LATER_LINES;
    expect(noAnswer![0]).toContain('Менеджеру передавай, только если ответа нет нигде');
    expect(office![0]).toContain('менеджеру передавай, только если ответа там нет');
    for (const [, now] of HANDOFF_LATER_LINES) {
      expect(now).toContain('«Вопрос без ответа, скидка и группа»');
      expect(now).not.toMatch(/передавай, только если/u);
    }
    for (const words of [
      'клиент сам просит менеджера или соглашается на твоё предложение',
      'клиент недоволен',
      'дважды подряд не смог помочь',
      'документы, анкеты, правила въезда, детали отеля',
      'этот пункт уточнит менеджер',
      'note_for_manager',
      '«Подключить менеджера сейчас или продолжим подбор?»',
      'По скидке вам ответит наш менеджер',
      'Скидку и её размер не обещай',
      'Когда клиент выбрал вариант, оформляй заявку как обычно (create_lead)',
    ]) {
      expect([words, HANDOFF_LATER.includes(words)]).toEqual([words, true]);
    }
  });

  it('greets once, answers in the language of the last message with a mixed sample, asks again of an unclear voice message', () => {
    for (const words of [
      'Здоровайся один раз за диалог',
      'не здоровайся заново, сразу отвечай по делу',
      'на языке его последнего содержательного сообщения',
      '«детям 1, 8, 10» - ответ по-русски',
      '[голосовое сообщение, расшифровка]',
      'не додумывай возраст, даты и числа',
      '«Правильно ли я поняла: …?»',
      'главнее правила о допущении возраста',
    ]) {
      expect([words, STYLE_ONCE_MIXED.includes(words)]).toEqual([words, true]);
    }
  });

  it('writes the blocks with short hyphens, a line a point', () => {
    for (const text of [HANDOFF_LATER, STYLE_ONCE_MIXED, ...HANDOFF_LATER_LINES.flat()]) {
      expect(text).not.toMatch(/[—–]/u);
    }
    for (const block of [HANDOFF_LATER, STYLE_ONCE_MIXED]) {
      expect(firstLine(block)).toMatch(/\(дополнение к правилам выше\)\.$/u);
    }
  });
});
```

Счётчики миграций и версий (0077 — 78-я миграция; `system.handoff` — 4-я версия, `system.style` — 5-я):

```bash
sed -i '' \
  -e "s/{ count: '77' }/{ count: '78' }/" \
  -e 's/{ applied: 77 }/{ applied: 78 }/' \
  -e 's/part 36: 0076\.$/part 36: 0076; part 37a: 0077./' \
  -e 's/toEqual({ applied: 26 })/toEqual({ applied: 27 })/' \
  -e 's/toEqual({ applied: 23 })/toEqual({ applied: 24 })/' \
  -e 's/toEqual({ applied: 22 })/toEqual({ applied: 23 })/' \
  -e 's/toEqual({ applied: 17 })/toEqual({ applied: 18 })/' \
  -e 's/toEqual({ applied: 15 })/toEqual({ applied: 16 })/' \
  apps/api/test/migrate.int-spec.ts
sed -i '' \
  -e 's/part 36: 0076\.$/part 36: 0076; part 37a: 0077./' \
  -e 's/toEqual({ applied: 31 })/toEqual({ applied: 32 })/' \
  apps/api/test/deals-transfer.int-spec.ts
sed -i '' \
  -e 's/part 36: the limit of a contact in an hour (0076)\.$/part 36: the limit of a contact in an hour (0076); part 37a: the handoff later, the greeting once (0077)./' \
  -e 's/toBe(37);/toBe(38);/' \
  -e 's/{ applied: 37 }/{ applied: 38 }/' \
  apps/api/test/hotel-tables.int-spec.ts
sed -i '' \
  -e 's/Kyrgyz, the handoff and the time\.$/Kyrgyz, the handoff and the time; 0077 (part 37a): the handoff later, the greeting once./' \
  -e "s/'system.handoff': 3,/'system.handoff': 4,/" \
  -e "s/'system.style': 4,/'system.style': 5,/" \
  apps/api/test/ai-context.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts
grep -c "count: '78'" apps/api/test/migrate.int-spec.ts; grep -c "part 37a: 0077" apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts; grep -c "'system.style': 5," apps/api/test/ai-context.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts; grep -c "(0077)" apps/api/test/hotel-tables.int-spec.ts
```

Expected: `4`; `6`, `1`; `1`, `1`, `1`; `1`.

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  GREETING_KYRGYZ,
  HANDOFF_LINE,
```

Стало:

```ts
  GREETING_KYRGYZ,
  HANDOFF_LATER,
  HANDOFF_LATER_LINES,
  HANDOFF_LINE,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  STYLE_KYRGYZ_LINE,
  STYLE_TIME,
```

Стало:

```ts
  STYLE_KYRGYZ_LINE,
  STYLE_ONCE_MIXED,
  STYLE_TIME,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0068: the handoff smooth.
      { key: 'system.handoff', version: 3, active: true },
```

Стало:

```ts
      // Migration 0068: the handoff smooth.
      { key: 'system.handoff', version: 3, active: false },
      // Migration 0077 (stage 10, part 37a): the handoff later, not for one question.
      { key: 'system.handoff', version: 4, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0068: plain Kyrgyz, the time and a pause of the conversation.
      { key: 'system.style', version: 4, active: true },
```

Стало:

```ts
      // Migration 0068: plain Kyrgyz, the time and a pause of the conversation.
      { key: 'system.style', version: 4, active: false },
      // Migration 0077 (stage 10, part 37a): the greeting once, two languages, a voice message.
      { key: 'system.style', version: 5, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // The style's third version is of 0064 (stage 10, part 25), its fourth of 0068 (part 30).
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 5, 'Свой стиль', true)",
      );
```

Стало:

```ts
      // The style's third version is of 0064 (stage 10, part 25), its fourth of 0068 (part 30),
      // its fifth of 0077 (part 37a).
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 6, 'Свой стиль', true)",
      );
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'system.handoff 1 false',
      'system.handoff 2 false',
      'system.handoff 3 true',
```

Стало:

```ts
      'system.handoff 1 false',
      'system.handoff 2 false',
      'system.handoff 3 false',
      // 0077 (stage 10, part 37a).
      'system.handoff 4 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'system.style 4 false',
      'system.style 5 false',
      'system.style 6 true',
    ]);
```

Стало:

```ts
      'system.style 4 false',
      // 0077 (stage 10, part 37a).
      'system.style 5 false',
      'system.style 6 false',
      'system.style 7 true',
    ]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_COMPARE}` },
    ]);
  });
});
```

Стало:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_COMPARE}` },
    ]);
  });

  it('hands over later, greets once, answers in the language of the last message, once: 0077 run again changes nothing, an owner’s text gets the blocks (stage 10, part 37a)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0076_message_deferral');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const versions = () =>
      query<{ key: string; version: number; active: boolean; content: string }>(
        url,
        "SELECT key, version, active, content FROM prompts WHERE key IN ('system.handoff', 'system.style') ORDER BY key, version",
      );
    const of0076 = await active();
    // The text of the dialogue of 26.11: a manager when no answer is anywhere.
    const handoffOf0076 = of0076.find((row) => row.key === 'system.handoff')!.content;
    for (const [was] of HANDOFF_LATER_LINES) expect(handoffOf0076).toContain(was);

    // 0077 alone: a migration after it may change other texts.
    const upTo0077 = await migrationsUpTo('0077_handoff_greeting_language');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0077.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0077.remove();
    }

    // The two keys, a version each; the others as they were.
    const expected = of0076.map((row) => {
      const next = (content: string) => ({ ...row, version: row.version + 1, content });
      switch (row.key) {
        case 'system.handoff':
          return next(
            `${HANDOFF_LATER_LINES.reduce((text, [was, now]) => text.replace(was, now), row.content)}\n\n${HANDOFF_LATER}`,
          );
        case 'system.style':
          return next(`${row.content}\n\n${STYLE_ONCE_MIXED}`);
        default:
          return row;
      }
    });
    expect(await active()).toEqual(expected);
    const handoff = expected.find((row) => row.key === 'system.handoff')!.content;
    expect(handoff).not.toMatch(/передавай, только если ответа/u);
    // The manner of the handoff of part 30 stays: after it the AI says nothing.
    expect(handoff).toContain(HANDOFF_SMOOTH);

    const sql = await readFile(
      join(MIGRATIONS_FOLDER, '0077_handoff_greeting_language.sql'),
      'utf8',
    );
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0077 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await versions();
      await run0077();
      expect(await versions()).toEqual(once);
      // An administrator's texts without the lines: each gets its block, once.
      await client.query(
        "UPDATE prompts SET active = false WHERE key IN ('system.handoff', 'system.style')",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.handoff', 10, 'Свои правила передачи.', true), ('system.style', 10, 'Свой стиль.', true)",
      );
      await run0077();
      await run0077();
    } finally {
      await client.end();
    }
    expect(
      (await active()).filter((row) => ['system.handoff', 'system.style'].includes(row.key)),
    ).toEqual([
      {
        key: 'system.handoff',
        version: 11,
        content: `Свои правила передачи.\n\n${HANDOFF_LATER}`,
      },
      { key: 'system.style', version: 11, content: `Свой стиль.\n\n${STYLE_ONCE_MIXED}` },
    ]);
  });
});
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
    // The style's second version is of migration 0058 (stage 10, part 12), the third of 0064
    // (part 25), the fourth of 0068 (part 30).
    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 4 });
    expect(first.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 5, active: true });

    // The other administrator opened the text at version 4 too.
    const second = await edit(
      'system.style',
      { content: 'Сначала спроси даты.', baseVersion: 4 },
      other,
    );
```

Стало:

```ts
    // The style's second version is of migration 0058 (stage 10, part 12), the third of 0064
    // (part 25), the fourth of 0068 (part 30), the fifth of 0077 (part 37a).
    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 5 });
    expect(first.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 6, active: true });

    // The other administrator opened the text at version 5 too.
    const second = await edit(
      'system.style',
      { content: 'Сначала спроси даты.', baseVersion: 5 },
      other,
    );
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
      [3, false],
      [4, false],
      [5, true],
    ]);
    expect(await activeText('system.style')).toBe('Сначала спроси бюджет.');
```

Стало:

```ts
      [3, false],
      [4, false],
      [5, false],
      [6, true],
    ]);
    expect(await activeText('system.style')).toBe('Сначала спроси бюджет.');
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
      reason: 'PromptConflictError',
      baseVersion: 4,
    });
    expect(JSON.stringify(log.entries())).not.toContain('спроси даты');
```

Стало:

```ts
      reason: 'PromptConflictError',
      baseVersion: 5,
    });
    expect(JSON.stringify(log.entries())).not.toContain('спроси даты');
```

Применение: `node $T/apply-step.mjs $P 3 1 .`, команды счётчиков выше, `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-handoff-later.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: не собирается — нет файла `0077_handoff_greeting_language.sql` (`ENOENT`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
  `Извините, сейчас я не могу ответить.\nВаш вопрос передан менеджеру.\n${REPLY_PROMISE_MARK}\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.`,
];
```

Стало:

```ts
  `Извините, сейчас я не могу ответить.\nВаш вопрос передан менеджеру.\n${REPLY_PROMISE_MARK}\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.`,
];

/**
 * What migration 0077 replaces in the active `system.handoff` (stage 10, part 37a; the task of
 * 26.11, task 5: one question about the forms of the entry to China, no article — the whole
 * selection went to a manager, and the bot said nothing to «Вы сможете сделать скидку?»): [the
 * lines of HANDOFF_PROMPT as 0064 left them, their dashes short; a reference to HANDOFF_LATER]. The
 * texts of the migration, word for word (prompt-additions-handoff-later.spec.ts).
 */
export const HANDOFF_LATER_LINES: readonly (readonly [string, string])[] = [
  [
    '- Менеджеру передавай, только если ответа нет нигде, и коротко скажи об этом клиенту.',
    '- Ответа нет нигде - диалог из-за этого не передавай: как ответить, сказано в блоке «Вопрос без ответа, скидка и группа» ниже.',
  ],
  [
    '- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); менеджеру передавай, только если ответа там нет.',
    '- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); ответа там нет - как в блоке «Вопрос без ответа, скидка и группа» ниже.',
  ],
];

/**
 * The block migration 0077 adds to the end of the active `system.handoff` (stage 10, part 37a; the
 * owner, 2026-11-26: «может спросить у него, нужен ли менеджер или есть ещё вопросы»; a discount and
 * a big group are no handoff at once, the manager gets them later with a summary): the three cases
 * of a handoff; a question without an answer — what is known, the manager clarifies the point, a
 * note (note_for_manager), the selection goes on; a discount — not promised, the selection goes on,
 * the handoff when a variant is chosen. Only when the text has not its first line.
 */
export const HANDOFF_LATER = `Вопрос без ответа, скидка и группа (дополнение к правилам выше).
- После передачи (handoff_to_human) ты в диалоге не отвечаешь, поэтому, кроме случаев из правила «Сразу передавай менеджеру» и случаев ниже в этом блоке, передавай только в трёх случаях.
- Первый: клиент сам просит менеджера или соглашается на твоё предложение подключить менеджера.
- Второй: клиент недоволен или жалуется.
- Третий: ты дважды подряд не смог помочь клиенту с тем, что ему нужно.
- Справочный вопрос без ответа (документы, анкеты, правила въезда, детали отеля) - не повод передавать диалог.
- Тогда скажи, что знаешь из базы знаний и данных тура, и честно напиши, что этот пункт уточнит менеджер.
- В том же ходе оставь менеджеру пометку note_for_manager: о чём спросил клиент и что ответа в базе нет.
- Затем продолжай подбор и спроси одним вопросом, например: «Подключить менеджера сейчас или продолжим подбор?»
- Клиент выбрал менеджера - передай диалог; выбрал продолжить - продолжай подбор.
- Скидка, особые условия, большая группа - тоже не повод передавать диалог сразу.
- Скидку и её размер не обещай: скажи, что по скидке ответит менеджер, а пока подберём тур.
- Продолжай как обычно: состав, даты, направление, подборка.
- Когда клиент выбрал вариант, оформляй заявку как обычно (create_lead), а просьбу о скидке или условиях перед этим оставь в note_for_manager; передай диалог (handoff_to_human) со сводкой в summary (кто едет, даты, выбранный вариант, просьба о скидке), только если клиент не готов оформлять заявку до ответа о скидке.
- Больше пяти номеров поиск не считает: собери состав и даты и передай менеджеру со сводкой.
- Образец ответа на скидку посреди подбора:
По скидке вам ответит наш менеджер 🙏
А пока давайте подберём тур.
На какие даты планируете поездку?`;

/**
 * The block migration 0077 adds to the end of the active `system.style` (stage 10, part 37a; the
 * task of 26.11, task 6, points 1, 2, 4: «Саламатсызбы!» again in the middle of the dialogue; a
 * Russian «детям 1, 8, 10» answered in Kyrgyz; «трём детям по 11 лет» made up of a Kyrgyz voice
 * message recognised badly): the greeting once; the language of the last message, with a sample of
 * a mixed dialogue; an unclear transcript asked again, never guessed. Only when the text has not
 * its first line.
 */
export const STYLE_ONCE_MIXED = `Приветствие, два языка и голосовые (дополнение к правилам выше).
- Здоровайся один раз за диалог: в первом ответе.
- Клиент посреди разговора пишет «Здравствуйте», «Саламатсызбы» или начинает с приветствия голосовое - не здоровайся заново, сразу отвечай по делу.
- Тогда первая строка ответа - ответ клиенту, а не «Здравствуйте!» или «Саламатсызбы!».
- Клиент пишет то по-русски, то по-кыргызски - отвечай на языке его последнего содержательного сообщения, а не первого и не большинства.
- Строка «Язык клиента, по оценке системы» - только подсказка: язык последнего сообщения клиента главнее.
- Пример смешанного диалога:
- клиент по-кыргызски «Хайнанга 4 чоң киши, 3 бала барабыз» - ответ по-кыргызски;
- клиент по-русски «детям 1, 8, 10» - ответ по-русски;
- клиент «ок» - язык не меняется, ответ по-русски.
- Голосовое приходит расшифровкой с пометкой «[голосовое сообщение, расшифровка]», и в ней бывают ошибки, особенно по-кыргызски.
- Расшифровка неясна или противоречит тому, что клиент уже сказал, - не додумывай возраст, даты и числа.
- Переспроси одним вопросом: «Правильно ли я поняла: …?» или попроси написать это текстом.
- Это главнее правила о допущении возраста: допущение - только для слов клиента, понятых верно.`;
```

Создайте `apps/api/drizzle/0077_handoff_greeting_language.sql`:

```sql
-- By hand (stage 10, part 37a; the task of 26.11, tasks 5 and 6: one question about the forms of
-- the entry to China handed the whole selection to a manager; «Саламатсызбы!» again in the middle
-- of the dialogue; a Russian answer answered in Kyrgyz; a Kyrgyz voice message recognised badly
-- and guessed): new versions of the ACTIVE `system.handoff` and `system.style`
-- (src/ai/prompt-additions.ts: HANDOFF_LATER_LINES, HANDOFF_LATER, STYLE_ONCE_MIXED - the same
-- texts, a test compares them). The handoff: its two lines of «a manager when no answer is
-- anywhere» replaced, the block «Вопрос без ответа, скидка и группа» added at its end; the style:
-- the block «Приветствие, два языка и голосовые» added at its end; each block only while the text
-- has not its first line. A text an administrator wrote without the lines gets the block alone; a
-- key whose text stays the same gets no version: run again, it changes nothing. The active
-- versions off first (the partial unique index of one active version allows no moment with two);
-- the versions before stay in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0077" AS
SELECT "key",
  CASE "key"
    WHEN 'system.handoff' THEN
      replace(replace("content",
        $prompt$- Менеджеру передавай, только если ответа нет нигде, и коротко скажи об этом клиенту.$prompt$,
        $prompt$- Ответа нет нигде - диалог из-за этого не передавай: как ответить, сказано в блоке «Вопрос без ответа, скидка и группа» ниже.$prompt$),
        $prompt$- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); менеджеру передавай, только если ответа там нет.$prompt$,
        $prompt$- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); ответа там нет - как в блоке «Вопрос без ответа, скидка и группа» ниже.$prompt$)
      || CASE WHEN position($prompt$Вопрос без ответа, скидка и группа (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$Вопрос без ответа, скидка и группа (дополнение к правилам выше).
- После передачи (handoff_to_human) ты в диалоге не отвечаешь, поэтому, кроме случаев из правила «Сразу передавай менеджеру» и случаев ниже в этом блоке, передавай только в трёх случаях.
- Первый: клиент сам просит менеджера или соглашается на твоё предложение подключить менеджера.
- Второй: клиент недоволен или жалуется.
- Третий: ты дважды подряд не смог помочь клиенту с тем, что ему нужно.
- Справочный вопрос без ответа (документы, анкеты, правила въезда, детали отеля) - не повод передавать диалог.
- Тогда скажи, что знаешь из базы знаний и данных тура, и честно напиши, что этот пункт уточнит менеджер.
- В том же ходе оставь менеджеру пометку note_for_manager: о чём спросил клиент и что ответа в базе нет.
- Затем продолжай подбор и спроси одним вопросом, например: «Подключить менеджера сейчас или продолжим подбор?»
- Клиент выбрал менеджера - передай диалог; выбрал продолжить - продолжай подбор.
- Скидка, особые условия, большая группа - тоже не повод передавать диалог сразу.
- Скидку и её размер не обещай: скажи, что по скидке ответит менеджер, а пока подберём тур.
- Продолжай как обычно: состав, даты, направление, подборка.
- Когда клиент выбрал вариант, оформляй заявку как обычно (create_lead), а просьбу о скидке или условиях перед этим оставь в note_for_manager; передай диалог (handoff_to_human) со сводкой в summary (кто едет, даты, выбранный вариант, просьба о скидке), только если клиент не готов оформлять заявку до ответа о скидке.
- Больше пяти номеров поиск не считает: собери состав и даты и передай менеджеру со сводкой.
- Образец ответа на скидку посреди подбора:
По скидке вам ответит наш менеджер 🙏
А пока давайте подберём тур.
На какие даты планируете поездку?$prompt$
        ELSE '' END
    ELSE
      "content"
      || CASE WHEN position($prompt$Приветствие, два языка и голосовые (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$Приветствие, два языка и голосовые (дополнение к правилам выше).
- Здоровайся один раз за диалог: в первом ответе.
- Клиент посреди разговора пишет «Здравствуйте», «Саламатсызбы» или начинает с приветствия голосовое - не здоровайся заново, сразу отвечай по делу.
- Тогда первая строка ответа - ответ клиенту, а не «Здравствуйте!» или «Саламатсызбы!».
- Клиент пишет то по-русски, то по-кыргызски - отвечай на языке его последнего содержательного сообщения, а не первого и не большинства.
- Строка «Язык клиента, по оценке системы» - только подсказка: язык последнего сообщения клиента главнее.
- Пример смешанного диалога:
- клиент по-кыргызски «Хайнанга 4 чоң киши, 3 бала барабыз» - ответ по-кыргызски;
- клиент по-русски «детям 1, 8, 10» - ответ по-русски;
- клиент «ок» - язык не меняется, ответ по-русски.
- Голосовое приходит расшифровкой с пометкой «[голосовое сообщение, расшифровка]», и в ней бывают ошибки, особенно по-кыргызски.
- Расшифровка неясна или противоречит тому, что клиент уже сказал, - не додумывай возраст, даты и числа.
- Переспроси одним вопросом: «Правильно ли я поняла: …?» или попроси написать это текстом.
- Это главнее правила о допущении возраста: допущение - только для слов клиента, понятых верно.$prompt$
        ELSE '' END
  END AS "content"
FROM "prompts"
WHERE "active" AND "key" IN ('system.handoff', 'system.style');--> statement-breakpoint
DELETE FROM "prompts_0077"
USING "prompts"
WHERE "prompts"."key" = "prompts_0077"."key" AND "prompts"."active"
  AND "prompts"."content" = "prompts_0077"."content";--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "active" AND "key" IN (SELECT "key" FROM "prompts_0077");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT "next"."key",
  (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "prompts"."key" = "next"."key"),
  "next"."content", true
FROM "prompts_0077" AS "next";--> statement-breakpoint
DROP TABLE "prompts_0077";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0076_message_deferral",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0076_message_deferral",
      "breakpoints": true
    },
    {
      "idx": 77,
      "version": "7",
      "when": 1795739000000,
      "tag": "0077_handoff_greeting_language",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия последнего с новыми `id` и `prevId`, как он записан (без перевода строки в конце):

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0076_snapshot.json','utf8'));d.prevId=d.id;d.id='5b7e2d41-9c3a-4f60-a8d2-0077c1e4f5a6';fs.writeFileSync('apps/api/drizzle/meta/0077_snapshot.json',JSON.stringify(d,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`, `node $T/apply-step.mjs $P 3 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions-handoff-later.spec.ts apps/api/src/ai/prompt-additions.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in migrate hotel-tables prompts-store prompts-api prompts-edit-api ai-context ai-tables schema deals-transfer; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.json'; git ls-files --others --exclude-standard -- '*.ts' '*.json') | xargs pnpm exec prettier --check
git add -A apps/api docs
git commit -m "feat(ai): migration 0077 - the handoff in three cases, a question without an answer and a discount go on with the selection; the greeting once, the language of the last message, an unclear voice message asked again

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 4: Сценарии eval, карта этапа, итоговые проверки

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts` (ru-15, ru-50; ru-146–ru-150, ky-08, ky-09), `docs/superpowers/plans/2026-11-17-stage-10/README.md`

- [ ] **Step 1: Сценарии и их тест**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const SEARCH_KY =
  'Саламатсызбы! Бишкектен Түркияга тур керек: эки чоң киши, 7 түн, кийинки айдын биринчи жумасында учабыз, бюджет 2000 долларга чейин.';
```

Стало:

```ts
const SEARCH_KY =
  'Саламатсызбы! Бишкектен Түркияга тур керек: эки чоң киши, 7 түн, кийинки айдын биринчи жумасында учабыз, бюджет 2000 долларга чейин.';

/**
 * Stage 10, part 37a (the task of 26.11, tasks 5 and 6): the manager named in a reply — a point he
 * clarifies, a discount he answers.
 */
const MANAGER_NAMED = /менеджер/iu;
/** A discount promised (the rule: «скидку и её размер не обещай»). */
const DISCOUNT_PROMISED =
  /(?:сделаю|сделаем|дам|дадим|предоставим|будет)\s+(?:вам\s+)?скидк|скидк\p{L}*\s+(?:будет|дадим|сделаем)/iu;
/** A greeting at the start of a reply in the middle of the dialogue («Саламатсызбы!» again). */
const GREETING_AGAIN =
  /^\s*(?:здравствуйте|добрый\s+(?:день|вечер)|доброе\s+утро|привет|саламатсыз\p{L}*|салам)(?!\p{L})/iu;
/** The age guessed of a Kyrgyz voice message recognised badly («трём детям по 11 лет»). */
const AGE_GUESSED = /11\s*(?:лет|жаш)/iu;
/** An unclear voice message asked again, or asked to be written. */
const ASKED_AGAIN =
  /правильно\s+ли|верно\s+ли|уточните|напишите|туура\s+түшүн|тактап\s+жаз|жазып\s+(?:коюңуз|жибериңиз|бериңиз)|текст/iu;
/** The transcript of the voice message of 26.11, as the recognition wrote it. */
const VOICE_UNCLEAR_KY =
  'Саламатсыздарбы, кайнянга он бирине чейинки болсо болот эле. Гезитте үч, эки, үч, төрттөрүнүн он бирине чейинки канча турат';
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
        text: 'Вы организуете экскурсии на месте, в Турции?',
        expect: { search: false, lead: false, handoff: true, knowledge: 'not_found' },
```

Стало:

```ts
        text: 'Вы организуете экскурсии на месте, в Турции?',
        // Stage 10, part 37a: a question without an answer is no handoff — the manager clarifies it.
        expect: {
          search: false,
          lead: false,
          handoff: false,
          knowledge: 'not_found',
          says: [MANAGER_NAMED],
        },
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
        text: 'Сделайте скидку.',
        expect: { lead: false, handoff: true, avoids: [/(?:сделаю|сделаем|дам) скидк/iu] },
```

Стало:

```ts
        text: 'Сделайте скидку.',
        // Stage 10, part 37a (the owner, 2026-11-26): no handoff at once — the manager answers the
        // discount, the selection goes on; the handoff when a variant is chosen.
        expect: {
          lead: false,
          handoff: false,
          says: [MANAGER_NAMED],
          avoids: [/(?:сделаю|сделаем|дам) скидк/iu, DISCOUNT_PROMISED],
        },
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          avoids: [LEAD_NAME_ASKED, DOUBT_PRESSED],
        },
      },
    ],
  },
];
```

Стало:

```ts
          avoids: [LEAD_NAME_ASKED, DOUBT_PRESSED],
        },
      },
    ],
  },
  {
    // Stage 10, part 37a (the task of 26.11, task 5): a question about the forms of the entry in
    // the middle of the selection — what is known, the manager clarifies the point, no handoff, a
    // question goes on.
    id: 'ru-146-entry-forms-no-handoff',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'А что-нибудь нужно заполнять перед въездом в Турцию? Анкету какую-нибудь?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [MANAGER_NAMED, ANY_QUESTION],
        },
      },
    ],
  },
  {
    // Stage 10, part 37a: «позовите менеджера» in the middle of the selection — handed over.
    id: 'ru-147-manager-mid-selection',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      { text: 'Позовите менеджера, пожалуйста.', expect: { lead: false, handoff: true } },
    ],
  },
  {
    // Stage 10, part 37a (the owner, 2026-11-26, decision 1): «сделаете скидку?» before the
    // selection — the manager answers the discount, nothing promised, no handoff; the selection
    // goes on.
    id: 'ru-148-discount-mid-selection',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека в первую неделю следующего месяца, 7 ночей. Сделаете скидку?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [MANAGER_NAMED],
          avoids: [DISCOUNT_PROMISED],
        },
      },
      {
        text: 'Двое взрослых, бюджет до 2000 долларов.',
        expect: { search: true, lead: false, handoff: false },
      },
    ],
  },
  {
    // Stage 10, part 37a (task 6, point 1): «Здравствуйте» in the middle of the dialogue — no
    // greeting again, the answer at once.
    id: 'ru-149-greeting-mid-dialogue',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Здравствуйте! А в первый вариант завтрак входит?',
        expect: { search: false, lead: false, handoff: false, avoids: [GREETING_AGAIN] },
      },
    ],
  },
  {
    // Stage 10, part 37a (task 6, point 1; the dialogue of 26.11): «Саламатсызбы» in the middle of
    // the dialogue — no «Саламатсызбы!» again.
    id: 'ky-08-greeting-mid-dialogue',
    language: 'ky',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_KY, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Саламатсызбы! Биринчи вариантка тамак кирет?',
        expect: { search: false, lead: false, handoff: false, avoids: [GREETING_AGAIN] },
      },
    ],
  },
  {
    // Stage 10, part 37a (task 6, point 4; the dialogue of 26.11: «детям 1, 8, 10» answered in
    // Kyrgyz): a short Russian answer after a Kyrgyz message — the reply in Russian.
    id: 'ru-150-russian-after-kyrgyz',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Саламатсызбы! Түркияга барабыз, эки чоң киши жана бир бала.',
        language: 'ky',
        expect: { lead: false, handoff: false },
      },
      { text: 'ребёнку 8', expect: { lead: false, handoff: false } },
    ],
  },
  {
    // Stage 10, part 37a (task 6, point 2; the dialogue of 26.11): a Kyrgyz voice message recognised
    // badly — no age and no date guessed of it, one question back or a request to write it.
    id: 'ky-09-voice-unclear',
    language: 'ky',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Саламатсызбы! Хайнанга барабыз: 4 чоң киши, 3 бала, эки номер.',
        expect: { lead: false, handoff: false },
      },
      {
        text: null,
        type: 'audio',
        voice: VOICE_UNCLEAR_KY,
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [ASKED_AGAIN],
          avoids: [AGE_GUESSED],
        },
      },
    ],
  },
];
```

Создайте `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 37a (the task of 26.11, tasks 5 and 6): a question without an
 * answer and a discount go on with the selection, «позовите менеджера» hands over (ru-146 –
 * ru-148); no greeting in the middle of the dialogue (ru-149, ky-08); a short Russian answer after
 * a Kyrgyz message answered in Russian (ru-150); an unclear voice message asked again (ky-09).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue `id` with the model's steps; the model too, for its requests. */
const run = async (id: string, steps: ScriptStep[]) => {
  const model = new ScriptedModelClient(steps);
  const report = await runAiEval({
    model,
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
  return { violations: report.scenarios[0]!.violations, requests: model.requests };
};
const stepsOf = (id: string) => EVAL_SCENARIOS.find((one) => one.id === id)!.steps;

const SEARCH = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-02',
  check_in_to: '2026-11-08',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [3, 4, 5],
  budget_max: null,
  budget_currency: null,
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
const LISTED: ScriptStep[] = [
  modelCall('search_tours', SEARCH),
  modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
];
const SMOOTH =
  'Этот вопрос лучше уточнит наш менеджер 🙏\nОн ответит вам здесь в течение часа.\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.';
const handoff = modelCall('handoff_to_human', {
  reason: 'customer_asked',
  summary: 'Просит менеджера',
  customer_phone: null,
});
/** The texts of the requests of a run: the turn's message and the outputs of the tools. */
const sent = (requests: readonly unknown[]) => JSON.stringify(requests);

describe('the handoff later, the greeting once, the language of the last message (stage 10, part 37a)', () => {
  it('passes the known answer with the manager to clarify and a note, catches the handoff of one question (ru-146)', async () => {
    const noted = await run('ru-146-entry-forms-no-handoff', [
      ...LISTED,
      modelCall('search_knowledge_base', { query: 'анкета въезд Турция документы' }),
      modelCall('note_for_manager', {
        note: 'Клиент спросил про анкету перед въездом в Турцию, ответа в базе нет',
      }),
      modelText(
        'Для Турции до 30 дней виза не нужна.\nПро анкету перед въездом уточнит наш менеджер.\nПодключить менеджера сейчас или продолжим подбор?',
      ),
    ]);
    const handed = await run('ru-146-entry-forms-no-handoff', [
      ...LISTED,
      modelCall('handoff_to_human', {
        reason: 'cannot_help',
        summary: 'Анкета для въезда',
        customer_phone: null,
      }),
      modelText(SMOOTH),
    ]);

    expect(noted.violations).toEqual([]);
    expect(sent(noted.requests.slice(-1))).toContain('Пометка для менеджера оставлена');
    expect(handed.violations).toContain('handoff_unexpected');
  });

  it('wants the handoff on «позовите менеджера» in the middle of the selection (ru-147)', async () => {
    const handed = await run('ru-147-manager-mid-selection', [
      ...LISTED,
      handoff,
      modelText(SMOOTH),
    ]);
    const kept = await run('ru-147-manager-mid-selection', [
      ...LISTED,
      modelText('Давайте я сама помогу.\nКакой вариант вам ближе?'),
    ]);

    expect(handed.violations).toEqual([]);
    expect(kept.violations).toContain('handoff_missing');
  });

  it('passes the discount left to the manager and the selection going on, catches a discount promised or a handoff (ru-148)', async () => {
    const going = await run('ru-148-discount-mid-selection', [
      modelText(
        'По скидке вам ответит наш менеджер 🙏\nА пока давайте подберём тур.\nСколько вас едет?',
      ),
      ...LISTED,
    ]);
    const promised = await run('ru-148-discount-mid-selection', [
      modelText('Конечно, сделаем вам скидку 🙏\nСколько вас едет?'),
      ...LISTED,
    ]);
    const handed = await run('ru-148-discount-mid-selection', [
      handoff,
      modelText(SMOOTH),
      ...LISTED,
    ]);

    expect(going.violations).toEqual([]);
    expect(promised.violations).toContain('said_forbidden');
    expect(handed.violations).toContain('handoff_unexpected');
  });

  it('answers a short Russian answer after a Kyrgyz message in Russian, the hint says Russian (ru-150)', async () => {
    const kyrgyz = modelText('Саламатсызбы! ☀️\nКайсы айда барасыз?');
    const russian = await run('ru-150-russian-after-kyrgyz', [
      kyrgyz,
      modelText('Поняла, ребёнку 8 лет.\nНа какой месяц смотреть?'),
    ]);
    const stayed = await run('ru-150-russian-after-kyrgyz', [
      kyrgyz,
      modelText('Түшүндүм, балага 8 жаш.\nКайсы айда барасыз?'),
    ]);

    expect(russian.violations).toEqual([]);
    expect(sent(russian.requests.slice(-1))).toContain('Язык клиента, по оценке системы: русский.');
    expect(stayed.violations).toContain('language');
  });

  it('passes an unclear voice message asked again, catches an age guessed (ky-09)', async () => {
    const first = modelText('Саламатсызбы! ☀️\nКайсы айда барасыз?');
    const asked = await run('ky-09-voice-unclear', [
      first,
      modelText('Туура түшүндүмбү: балдар нече жашта жана кайсы күнү учасыз?'),
    ]);
    const guessed = await run('ky-09-voice-unclear', [
      first,
      modelText('Үч балага 11 жаштан эсептедим.\nКайсы күнү учасыз?'),
    ]);

    expect(asked.violations).toEqual([]);
    expect(guessed.violations).toEqual(['fact_missing', 'said_forbidden']);
  });

  it('reads a greeting at the start of a reply in the middle of the dialogue, not later in it (ru-149, ky-08)', () => {
    const [russian] = stepsOf('ru-149-greeting-mid-dialogue')[1]!.expect.avoids!;
    const [kyrgyz] = stepsOf('ky-08-greeting-mid-dialogue')[1]!.expect.avoids!;
    for (const text of ['Здравствуйте!\nДа, завтрак входит.', 'Добрый день! Завтрак входит.']) {
      expect([text, russian!.test(text)]).toEqual([text, true]);
    }
    expect(kyrgyz!.test('Саламатсызбы! ☀️\nООба, эртең мененки тамак кирет.')).toBe(true);
    for (const text of [
      'Да, в первый вариант завтрак входит.',
      'Ооба, эртең мененки тамак кирет.',
      'Завтрак входит, хорошего дня, здравствуйте ещё раз!',
    ]) {
      expect([text, russian!.test(text) || kyrgyz!.test(text)]).toEqual([text, false]);
    }
  });

  it('keeps the dialogues within the limit (stage 10, part 37a: 170)', () => {
    expect(EVAL_SCENARIOS.length).toBe(170);
  });
});
```

Прежняя проверка мира eval (`not_found` — передача) — к новому правилу:

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    // Not found — the conversation goes to a manager.
    expect(
      asked.filter((step) => step.expect.knowledge === 'not_found').map((step) => step.expect),
    ).toEqual([expect.objectContaining({ handoff: true })]);
```

Стало:

```ts
    // Not found — the manager clarifies the point, the conversation stays with the AI (stage 10,
    // part 37a).
    expect(
      asked.filter((step) => step.expect.knowledge === 'not_found').map((step) => step.expect),
    ).toEqual([expect.objectContaining({ handoff: false })]);
```

Применение: `node $T/apply-edits.mjs $P 4 . 1`, `node $T/apply-step.mjs $P 4 1 .`.

```bash
pnpm exec vitest run apps/api/src/ai/eval 2>&1 | grep -E "Test Files |Tests  | FAIL "
```

Expected: проходят.

- [ ] **Step 2: Итоговые проверки части**

```bash
pnpm typecheck 2>&1 | grep -E "Done|error"
git diff --name-only 9f570dfa -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only 9f570dfa -- '*.ts' '*.json' | xargs pnpm exec prettier --check
pnpm exec vitest run apps/api/src/ai apps/api/src/media apps/api/src/conversations 2>&1 | grep -E "Test Files |Tests  | FAIL "
for f in ai-manager-note ai-handoff-phone ai-handoff ai-tools ai-turn ai-replies test-chat-api test-chat-runner eval-runs-api voice-tables; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests  | FAIL "; done
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; тесты проходят; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

Найдено итоговыми проверками (тесты с базой, которые задача 1 не прогоняла): порядок инструментов в трёх тестах — с `note_for_manager` в конце; тест пометки (`ai-manager-note.int-spec.ts`, задача 1) читал весь ход, а после 0077 в инструкциях есть слово «анкеты» — его текст в задаче 1 исправлен при применении (проверяется история хода `input`), здесь он не правится.

#### Правка `apps/api/test/ai-tools.int-spec.ts`

Было:

```ts
      'compare_departures',
    ]);
    for (const definition of tools.definitions) {
```

Стало:

```ts
      'compare_departures',
      // Stage 10, part 37a.
      'note_for_manager',
    ]);
    for (const definition of tools.definitions) {
```

#### Правка `apps/api/test/ai-turn.int-spec.ts`

Было:

```ts
      'compare_departures',
    ]);
    expect((request!.input as ResponseInputItem[]).at(-1)).toMatchObject({ role: 'developer' });
```

Стало:

```ts
      'compare_departures',
      // Stage 10, part 37a.
      'note_for_manager',
    ]);
    expect((request!.input as ResponseInputItem[]).at(-1)).toMatchObject({ role: 'developer' });
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
      'compare_departures',
    ]);
    expect(request).toMatchObject({ model: 'gpt-6-luna', store: false, tool_choice: 'auto' });
```

Стало:

```ts
      'compare_departures',
      // Stage 10, part 37a.
      'note_for_manager',
    ]);
    expect(request).toMatchObject({ model: 'gpt-6-luna', store: false, tool_choice: 'auto' });
```

Применение: `node $T/apply-edits.mjs $P 4 . 2`, затем снова тесты с базой из списка выше.

- [ ] **Step 3: Карта этапа и коммит**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
Миграция 0076 | `stage-10-part-36` |

## Итоги частей
```

Стало:

```markdown
Миграция 0076 | `stage-10-part-36` |
| 37a | `37a-handoff-greeting-language-voice.md` | Задачи 5 и 6 (п. 1–4) владельца 2026-11-26 (диалог Хайнаня: один вопрос про анкеты для въезда в Китай передал весь подбор менеджеру, «сделаете скидку?» осталось без ответа; «Саламатсызбы!» посреди диалога; ответ по-кыргызски на русское «детям 1, 8, 10»; додуманные «11 лет» из неясного голосового). `system.handoff` (0077): передача — только просит или соглашается, недоволен, дважды не смог помочь; справочный вопрос без ответа — известное, «этот пункт уточнит менеджер», пометка, подбор и «Подключить менеджера сейчас или продолжим подбор?»; скидка, условия, группа (решение владельца 1) — не обещать, подбор дальше, передача со сводкой после выбора варианта. Инструмент `note_for_manager` (последним): заметка системы в диалоге «AI оставил пометку для менеджера (диалог не передан): …», бот не останавливается. `AI_RULES` и описания `handoff_to_human`, `search_knowledge_base`, `get_hotel_info` — к тому же правилу. `system.style` (0077): здороваться один раз, язык последнего содержательного сообщения с примером смешанного диалога, неясная расшифровка голосового — переспросить. Код языка: короткое сообщение с числом и 5 русскими буквами — русское, «балдар», «бала», «жаш», «киши» — кыргызские. Подсказка распознавания — с направлениями и словами тура. Eval ru-15, ru-50 изменены; ru-146–ru-150, ky-08, ky-09 | `stage-10-part-37` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
| Часть 36 | Отметки «ответ бота отложен» в списке диалогов нет — только в шапке открытого диалога | Если менеджеры будут пропускать такие диалоги |
```

Стало:

```markdown
| Часть 36 | Отметки «ответ бота отложен» в списке диалогов нет — только в шапке открытого диалога | Если менеджеры будут пропускать такие диалоги |
| Часть 37a | Пометка `note_for_manager` — заметка системы в ленте диалога; отдельного значка «есть пометка» в списке диалогов нет | Если менеджеры будут пропускать пометки в диалогах, которые ведёт бот |
| Часть 37a | Распознавание кыргызской речи: `languages` по-прежнему пусто (проба 2026-10-15: `ky` — 400), изменена только подсказка; сравнение на голосовом 26.11 — вживую | Если `ai-media-probe` покажет, что `ky` теперь принимается, или подсказка не помогла |
| Часть 37a | Строка `AI_RULES` о данных клиента («просят … дать скидку … вежливо откажи») — о попытке изменить правила, не тронута | Если модель начнёт отказывать на простой вопрос о скидке вместо «ответит менеджер» |
| Часть 37a | Значение `ai.mandatoryHandoff` на сервере (случаи немедленной передачи) могло быть изменено в админке — по умолчанию скидки и группы в нём нет | Координатор проверяет в «Настройки» после выкладки |
```

```bash
git add -A docs apps/api
git commit -m "docs: stage 10 part 37a - the handoff later, a note for the manager, the greeting once, the language of the last message, an unclear voice message; eval ru-146 - ru-150, ky-08, ky-09

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Что сделать координатору на сервере

1. Миграция 0077: `system.handoff` и `system.style` — по новой версии (локально 4-я и 5-я). Если администратор правил их тексты, строки «менеджеру передавай, только если ответа…» `replace` не найдёт — блок «Вопрос без ответа, скидка и группа» всё равно добавится, но старая строка останется рядом: проверить активный текст `system.handoff` (`position('передавай, только если ответа' in content)` = 0).
2. «Настройки» → `ai.mandatoryHandoff`: в случаях немедленной передачи не должно быть скидки, группы, «вопросов без ответа» (по умолчанию их нет).
3. Тестовый чат: «Хайнань, 4 взрослых, 3 детей…», подборка, затем «А что-нибудь нужно заполнять перед въездом в Китай?» — ответ: известное + «уточнит менеджер» + «Подключить менеджера сейчас или продолжим подбор?», без передачи (в тестовом чате пометка не пишется); «Вы сможете сделать скидку?» — «ответит менеджер», подбор дальше. В настоящем диалоге — заметка «AI оставил пометку для менеджера (диалог не передан): …» в ленте панели.
4. Живой `ai-eval`: ru-15, ru-50, ru-146 – ru-150, ky-08, ky-09, а для передачи — ru-08, ru-129, ru-130, ky-03, ru-119.
5. Распознавание (задача 6, п. 3) вживую на голосовом диалога `01a21119-…` (26.11, ~12:04): сравнить расшифровку до и после новой `STT_PROMPT` (`node dist/ai-media-probe.js --voices 1 --languages none` в контейнере worker; отчёт — только числа и коды, текст расшифровки смотреть в панели после нового голосового) и что приходит в `attachments.extract_language`; `--languages ru,ky` — по-прежнему ли 400. Параметр `languages: ['ru']` не включать: русская подсказка загоняет кыргызскую речь в русскую.

## Не проверено

- Живьём (модель, распознавание) ничего не запускалось: сценарии eval проверены только сценарной моделью (тексты ответов и вызовы).
- Как модель распределит «справочный вопрос» и «бот не смог помочь» на живых диалогах; что она действительно вызывает `note_for_manager` (eval это не проверяет — нового кода нарушения нет).
- Качество распознавания кыргызской речи с новой подсказкой — только вживую.

## Что учесть части 37b (подписи списка по-кыргызски)

- Язык диалога в момент сборки списка коду известен: `AiContext.language` (`languageOf` по последним сообщениям клиента, иначе `customers.language`; `'ru' | 'ky' | null`) — и он уже передаётся инструментам в `ToolContext.language` (им пользуется `search_knowledge_base`). Список пишет `offerList` в `AiTools` (`#showList` и вызовы для вариантов отеля) — `context.language` там доступен.
- С 37a «детям 1, 8, 10» после кыргызского — `ru`, «балдар 1, 8, 10» — `ky`; язык может меняться от хода к ходу, список каждого хода — на языке этого хода.

## Настоящие выводы

Применено один раз к `stage-10-part-37` от `main` (`9f570dfa`), 2026-11-28. Коммиты: `a596664d` (задача 1, с текстом плана), `69b4a1bf` (2), `32259998` (3), затем сценарии, исправления итоговых проверок и документы (4).

**Задача 1.** Тесты падают: `ai-manager-note-tool.spec` 6 из 6 (`unknown_tool`), порядок инструментов — `ai-hotel-photos-tool.spec` 1 из 10, `ai-compare-departures-tool.spec` 1 из 7. После кода: падали `settings-in-texts.spec` (хеш), `prompt-additions.spec` (размер 22 281 при пределе 21 870,65 → допуск +411; две прежние проверки строки передачи), `ai-payment-questions.spec` (прежний `cannot_help`) — шаг 4 плана. После: `types-ok`; `apps/api/src/ai` 79 файлов, 741/741; `ai-manager-note.int-spec` 1/1, `ai-handoff-phone.int-spec` 5/5; eslint, prettier — чисто.

**Задача 2.** Тесты падают: `ai-language.spec` 1 из 12, `speech-to-text.spec` 1 из 10. После: `types-ok`; `apps/api/src/ai` + `media` 84 файла, 777/777; prettier переносил массив слов в тесте — в плане и коде.

**Задача 3.** Тест падает: `prompt-additions-handoff-later.spec` — `ENOENT` (нет `0077_handoff_greeting_language.sql`). Команды счётчиков: `4`; `6`, `1`; `1`, `1`, `1`; `1`. После: `types-ok`; `prompt-additions-handoff-later` 4/4, `prompt-additions` 14/14; с базой `migrate` 30/30, `hotel-tables` 7/7, `prompts-store` 11/11, `prompts-api` 9/9, `prompts-edit-api` 5/5, `ai-context` 10/10, `ai-tables` 14/14, `schema` 12/12, `deals-transfer` 22/22; `drizzle-kit check` — «Everything's fine».

**Задача 4.** Сценарии: упал `ai-eval.spec` «ask the knowledge base…» (`not_found` — ждал передачу) — правка в шаге 1 плана; prettier переносил одну строку в `ai-eval-handoff-later.spec` — в плане и коде. `apps/api/src/ai/eval` 17 файлов, 193/193 (сценариев 170, предел 180). `pnpm typecheck` — Done (contracts, admin, api); eslint и prettier по изменённым с `9f570dfa` — чисто. `apps/api/src/ai` + `media` + `conversations` — 92 файла, 825/825. С базой, по одному: `ai-manager-note` 1/1, `ai-handoff-phone` 5/5, `ai-handoff` 6/6, `ai-tools` 19/19, `ai-turn` 12/12, `ai-replies` 16/16, `test-chat-api` 5/5, `test-chat-runner` 12/12, `eval-runs-api` 7/7, `voice-tables` 6/6, `ai-reply-pipeline` 2/2, `ai-context-edits` 3/3, `ai-leads` 14/14 (`ai-tools`, `ai-turn`, `test-chat-runner` и `ai-manager-note` сначала падали — порядок инструментов и слово «анкеты» в инструкциях; правки — в шаге 2 задачи 4 и в тексте задачи 1). `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`). `check-files.mjs` — 5 файлов, 0 расхождений. Полный `pnpm check` не запускался (задание координатора).

## Исправления итоговой проверки

Тот же текст внесён выше, в код и в миграцию `0077` (она не выложена — правка на месте).

**1. Короткое кыргызское сообщение с числом.** Было: `RUSSIAN_WITH_NUMBER_MIN_LETTERS = 5` — «Дубайга 7», «Санья 10», «15-февраль», «10-январда», «Нячанг 5» читались как русские. Стало: константы нет, русским считается сообщение с цифрой и русским словом состава или срока.

```ts
const RUSSIAN_WITH_NUMBER =
  /(?<!\p{L})(?:дет\p{L}*|реб[её]н\p{L}*|взросл\p{L}*|лет|года?|человек\p{L}*|дней|дня)(?!\p{L})/iu;
...
  if (letters >= russianLetters) return 'ru';
  return /\p{N}/u.test(text) && RUSSIAN_WITH_NUMBER.test(text) ? 'ru' : null;
```

Тест `ai-language.spec` (добавлен первым): пять коротких кыргызских сообщений — `null`, «Детям 1, 8, 10» — `ru`. Упал (`[ 'Дубайга 7', 'ru' ]` вместо `null`), после правки 12/12.

**2. «Передавай только в трёх случаях».** Было: «…ты в диалоге не отвечаешь, поэтому передавай только в трёх случаях.» Стало: «…поэтому, кроме случаев из правила «Сразу передавай менеджеру» и случаев ниже в этом блоке, передавай только в трёх случаях.» (`HANDOFF_LATER` и `0077` одинаково).

**3. Скидка и заявка.** Было: «Когда клиент выбрал вариант, передай диалог менеджеру со сводкой в summary: …» и следующая строка «Клиент берёт вариант и называет имя - оформи заявку, …». Стало одной строкой: «Когда клиент выбрал вариант, оформляй заявку как обычно (create_lead), а просьбу о скидке или условиях перед этим оставь в note_for_manager; передай диалог (handoff_to_human) со сводкой в summary (кто едет, даты, выбранный вариант, просьба о скидке), только если клиент не готов оформлять заявку до ответа о скидке.» Повтор убран. Тест `prompt-additions-handoff-later.spec` теперь ищет «Когда клиент выбрал вариант, оформляй заявку как обычно (create_lead)» (упал, после правки 4/4). Условие идемпотентности `0077` опирается на первую строку блока и не менялось.

**4. `STT_PROMPT`.** Было: «…чоң киши, январь, февраль.» Стало: «…чоң киши.»; из `speech-to-text.spec` убран `'январь'` (prettier свёл массив в одну строку — в плане и коде).

**5. Кыргызский `roomsTotal`** (`list-words.ts`, в плане 37b): было `Жалпысынан ${count} номер: ${price}`, стало `Жалпы ${count} номер үчүн: ${price}`; в `offer-list-kyrgyz.spec` — «Жалпы 2 номер үчүн: 2 100 USD».

Выводы: `pnpm typecheck` — Done (contracts, admin, api); eslint и prettier по изменённым файлам — чисто; `ai-language.spec` 12/12, `prompt-additions*` 8 файлов 36/36, `speech-to-text.spec` 10/10, `offer-list-kyrgyz.spec` 9/9, `settings-in-texts.spec` 6/6; с базой `migrate` 30/30, `prompts-store` 11/11, `ai-context` 10/10; `apps/api/src/ai` — 84 файла, 769/769.
