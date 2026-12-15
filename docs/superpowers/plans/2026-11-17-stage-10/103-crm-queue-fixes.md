# Этап 10, часть 103 — очередь CRM: понятные причины, срок дел, «Ответ не нужен», «Снять вопрос», ответы с телефона

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть меняет доступ и очередь CRM (кто какие дела видит, закрытие диалогов, ответственный клиента) — шаг 1 (автор: план с полным кодом, одно применение, проверки в конце) → шаг 4 (итоговая проверка) → одно исправление → слияние.

**Источник.** Владелец 2026-12-15: «а если диалог закончен там так и будет так стоят ждет ответа?? … например про ждет ответа непонятно кто и кого, также как он меняет эту метку когда диалог продолжает менеджер.» После отчёта о проверке CRM: «да, сделай все и сразу выкладывай. даю все разрешения». Отчёт о проверке (только чтение, 15.12.2026) и согласованный список — входные данные части (ниже «Что выяснено»).

**Откуда код.** Текст написан сразу с полным кодом по `main` `0611452a` (последняя часть в `main` — 102); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `0611452a`), задача за задачей скриптом частей 73–102 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`: блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было», иначе ошибка), коммит на задачу.

## Что выяснено (код `main` `0611452a`)

1. **Источники дел «Нужно действие».** Вид `customer_waiting` дают четыре источника: `customer-waiting` (режим менеджера и клиент последним — `last_message_at = last_customer_message_at`; или пометка AI `attention` в режиме AI), `ai-question` (открытая заметка AI менеджеру за 7 дней, часть 90), `failed-reply` (ответ после последнего слова клиента не ушёл), `ai-idle` (AI выключен, контакт вне правила, слово клиента опоздало — 7 дней, часть 66). Вид `handed_over` — режим менеджера и после смены режима ни одного ушедшего сообщения менеджера. На клиенте все четыре источника `customer_waiting` неразличимы: в строке дела есть только `attention`, и текст — «Ждёт ответа {{time}}» или «Ждёт менеджера: …, {{time}}» (`today-text.ts`, `ru-deals.ts` `today.reasons`, `ru.ts` `conversations.attention`).
2. **Сроков нет** у `customer-waiting` в режиме менеджера, `handed_over` и `failed-reply`: законченный разговор висит в очереди всегда и закрывает собой «Застряли» той же сделки (старшинство «Клиент ждёт» → «Передан» → «Напоминание» → «Застряли» → «Оплата», `today-source.ts` `TODAY_RANK`, `today-reader.ts` `oneForEachDeal`). У `ai-idle` и `ai-question` окно — `AI_IDLE_WINDOW_DAYS` = 7.
3. **«Взять»** (`ConversationModes.takeOver`) ставит `human` и `mode_changed_at = now()` — сразу дело `handed_over` с текстом «AI передал, никто не взял», хотя менеджер только что взял диалог. То же, когда диалог ушёл менеджерам, потому что AI не отвечает клиенту, номеру или Instagram (`handToManagers(tx, id, null)` с заметкой `ai_off`, `number_ai_off`, `instagram_ai_off`): AI ничего не передавал. «Взять себе» назначает ответственного (`customers.manager_id`), дело остаётся (тест «stays for the holder…»).
4. **Ответ с телефона** (`ConversationsStore.#record`, ветка `phone`): `human`, `mode_changed_at` — время сообщения, ответы AI отменяются, но `attention`/`attention_at` остаются (ответ из админки их очищает — `OutgoingMessages.#handToManager`). В «Диалогах» остаются бейдж «Ждёт менеджера: …» и плашка; фильтр «Ждут менеджера» (`ConversationsReader.list`, `attention`) берёт любую пометку, без режима и статуса, а очередь — только пометку в режиме AI открытого диалога. Ответственного телефон не назначает (менеджер неизвестен) — клиент, которого ведут только с телефона, вечно «Без ответственного» с причиной «Передан менеджеру» (`waitsForHolder`: открытый диалог в режиме менеджера).
5. **Время ожидания** — от последнего сообщения клиента (`last_customer_message_at`), не от первого неотвеченного; очередь сортируется по нему. Тест «is a conversation of a manager in which the customer spoke last» закрепляет это.
6. **Оплата** просроченной или наступившей брони, у которой нет движения дольше `crm.stuckDaysLate`, показывается «Нет движения N дней» («Застряли» старше «Оплаты»), а фильтр «Оплата брони» её не находит (`crm-reader.ts` `#actionRows` считает и фильтрует только вид старшего дела). Так же напоминание при старшем деле видно строкой «Напоминание: …», но не входит в счётчик «Напоминания».
7. **Архив** (`customers.archived_at`, часть 46) ни один источник не учитывает. Время архивации есть (`archived_at`). Новое сообщение клиента достаёт его из архива (`ConversationsStore.#customerOf`), но и сообщение с телефона — тоже (`#customerOf` общий для обоих).
8. **Мелочи.** Время `ai-question` — самая старая открытая заметка без окна 7 дней (`ai-question.source.ts`, `SINCE`). Карточка из очереди открывает чат сделки, не тот, где ждёт клиент (`crm-page.tsx` не передаёт `firstChat`). Сообщение клиента Instagram, пришедшее позже своего времени (время раньше последнего исходящего), не двигает `last_message_at` (`greatest`) — в режиме менеджера дела нет.
9. **Экран.** Нет «Ответ не нужен» в строке очереди и в шапке чата (закрыть можно только в меню «⋯» чата); нет снятия вопроса AI. Владелец (админ) по умолчанию видит в «Нужно действие» «Мои и ничьи», красный счётчик меню считается так же (`app-layout.tsx`, `crmAddressOf` без роли). В ячейке «Что сделать» дело «Передан менеджеру» без ответственного показано дважды: «AI передал, никто не взял» и «Передан менеджеру · с …» (`crm-list.tsx` `TodoText`). В ячейке «Ответственный» — «Ответственный: никто» под заголовком «Ответственный» (`Responsible compact`). Колонка «Этап», а в «Сделках» и счётчиках — «Стадия». Подсказки настроек `crm.*` и `instagram.maxReplyAgeMinutes` называют раздел «Сегодня». На телефоне (< 768 px) таблица прокручивается вбок, «Что сделать» — четвёртая колонка.
10. **Закрытие сделки** — `POST /deals/:id/lose` с причиной (`DEAL_LOST_REASONS`, есть `silent` — «Молчит»), в админке `useLoseDeal`; быстрые действия строки (`DealQuickActions`) закрывать не умеют.

## Решения автора (владелец их прочитает)

1. **Признак причины в контракте.** Строка дела (`TodayItem`, `CrmAction`) несёт `cause` — откуда дело: `customer_wrote` (клиент написал менеджеру, ответа нет), `ai_mark` (пометка AI), `ai_idle` (AI не ответит: выключен, контакт вне правила, слово опоздало), `ai_question` (бот ждёт ответа менеджера на свою заметку; текст заметки — `question`, до 120 знаков), `reply_failed` (ответ не ушёл), `handed_over` (AI передал), `ai_off` (диалог ушёл менеджерам, потому что AI не отвечает клиенту, номеру или Instagram); у дел сделки — `null`. Поля необязательные: старая вкладка админки их не знает и отбрасывает (zod), новая без них показывает тексты по `attention`, как раньше. Новых видов дел нет — `TODAY_KINDS` прежний.
2. **Тексты** (везде, где причина показывается: строка очереди, «Что сделать», «Диалоги», плашка чата — бейджи пометок):
   - «Клиент написал, нет ответа · 3 ч» (`customer_wrote`);
   - «Бот ждёт ответа менеджера: <вопрос> · 3 ч» (`ai_question`; без текста — «Бот ждёт ответа менеджера · 3 ч»);
   - «Ответ клиенту не ушёл · 3 ч» (`reply_failed`);
   - «Передан менеджеру, ответа ещё нет · 2 ч» (`handed_over`);
   - «Бот здесь не отвечает, ответа ещё нет · 2 ч» (`ai_off`);
   - пометки AI и `ai_idle` — «<пометка> · 3 ч», пометки в одном стиле «Клиент ждёт: …»: «Клиент ждёт: сообщение пришло поздно», «Клиент ждёт: у бота нет ключа», «Клиент ждёт: дневной предел бота», «Клиент ждёт: контакт был до подключения», «Клиент ждёт: бот не смог ответить», «Клиент ждёт: Instagram отключён», «Клиент ждёт: бот выключен», «Клиент ждёт: контакт вне списка, ответить из админки нельзя»;
   - «Застряли», «Оплата», «Напоминание» — как были, только с « · » перед временем у «Нет движения» и «Бронь без срока оплаты» (один вид строки).
   Счётчик вида `customer_waiting` по-прежнему «Клиент ждёт», `handed_over` — «Передан менеджеру».
3. **Срок дел.** `CASE_WINDOW_DAYS` = 7 (те же 7 дней, что окно `AI_IDLE_WINDOW_DAYS` частей 66 и 90 — он теперь от него и берётся; отдельной настройки не заводится, чтобы окна дел AI и менеджера не разошлись): «Клиент написал, нет ответа» — пока последнее слово клиента моложе 7 дней; «Передан менеджеру» — пока передаче меньше 7 дней; «Ответ клиенту не ушёл» — пока последнему слову клиента меньше 7 дней. После срока дело уходит из этих видов, и по открытой сделке действует «Застряли» по своим порогам (`crm.stuckDaysEarly` 5 дней, `crm.stuckDaysLate` 2 дня — к 7 дням они уже прошли).
4. **«Взять» и «Передан менеджеру».** Дело «Передан» — только когда диалог отдал AI: после смены режима нет заметки о действии менеджера (заметки системы, начинающиеся с «Менеджер»: «Менеджер … взял диалог.», «… отметил: AI не отвечает этому клиенту…», «… снял отметку…»). Ушёл менеджерам потому, что AI здесь не отвечает (заметки `ai_off` без менеджера, `number_ai_off`, `instagram_ai_off`) — дело остаётся, с текстом «Бот здесь не отвечает, ответа ещё нет». Взятый диалог с неотвеченным словом клиента остаётся «Клиент написал, нет ответа». **«Взять себе»** по делу «Передан»: назначение ответственного убирает клиента из «Без ответственного» (это и было «никто не взял»), а дело «Передан менеджеру, ответа ещё нет» остаётся до ответа клиенту, «Ответ не нужен» или 7 дней — новый текст не говорит «никто не взял».
5. **Ответ с телефона** очищает `attention`/`attention_at`, как ответ из админки (только сообщение новее смены режима — то, которое передаёт диалог менеджеру; старое сообщение сверки пометку не трогает). Фильтр «Ждут менеджера» — пометка в режиме AI открытого диалога, как в очереди. Instagram-эхо и сообщения Zernio, которые в базу не пишутся, — как были (их не учитывает и очередь).
6. **Ведут только с телефона.** Вариант «исключать диалоги, где ответил менеджер»: клиент без ответственного ждёт менеджера по диалогу, только если после последнего слова клиента не было ушедшего сообщения менеджера (с телефона в том числе). Написал снова — снова «Без ответственного», пока ему не ответят. Своей причины «Отвечают с телефона» нет: менеджер с телефона неизвестен, назначить некого, а дело ему не нужно — ответ уже ушёл.
7. **Время ожидания** — от первого сообщения клиента после последнего ушедшего (или уходящего) ответа менеджера или AI (`WAITS_SINCE`); нет такого (слово опоздало) — от последнего слова клиента. Так у «Клиент написал», «Ответ не ушёл» и `ai_idle`; очередь сортируется по нему. Тест части 62 переписан на это.
8. **Оплата над «Застряли».** Из нескольких дел сделки показывается старшее по порядку «Клиент ждёт» → «Передан» → «Напоминание» → «Оплата» → «Застряли» (`TODAY_SENIORITY`); место в очереди — по лучшему приоритету дел сделки (оплата, закрывшая «Застряли», стоит среди «Застряли», а не в конце). Счётчики «Напоминания» и «Оплата брони» вкладки и их фильтры считают и находят и клиента, у которого это дело младшее (`also`), — сумма счётчиков видов может быть больше «Все»; строка под старшим делом показывает и строку оплаты (напоминание показывалось и раньше).
9. **Архив.** Клиент в архиве не даёт ни одного дела. Новое сообщение клиента достаёт его из архива (как было) — тогда он снова в очереди; сообщение менеджера с телефона из архива больше не достаёт. Миграции нет.
10. **Мелочи.** Время `ai-question` — по заметкам в окне 7 дней. Карточка из очереди открывает чат, где ждёт клиент (`firstChat` = `action.conversationId`). Опоздавшее слово клиента (время раньше последнего ответа, а записано позже него) — «Клиент написал, нет ответа» в режиме менеджера.
11. **Кнопки.** В строке очереди дела диалога («Клиент ждёт», «Передан»): «Ответ не нужен» — `POST /conversations/:id/close` (то же действие, что «Закрыть диалог» в меню; новое сообщение клиента откроет диалог снова). Дело `ai_question` — ещё «Снять вопрос»: `POST /conversations/:id/dismiss-questions` пишет заметку системы «Вопрос бота снят: менеджер <имя> решил, что ответ клиенту не нужен.» — открытые заметки AI до неё закрыты (`openNote`), клиенту ничего не уходит, режим не меняется; второй вопрос AI после неё снова откроет дело. Права — любой вошедший менеджер или админ (как «Взять», «Закрыть»). Живые обновления: закрытие — `conversation.updated` триггера, снятие — `announce(conversation.updated)`. В шапке чата рядом с «⋯» — те же две кнопки («Ответ не нужен» — у открытого диалога; «Снять вопрос» — когда `aiQuestion`). Дело «Застряли» открытой сделки — «Молчит — закрыть»: `POST /deals/:id/lose` с причиной `silent` (то же, что закрытие в карточке).
12. **Экран.** «Что сделать» — второй колонкой; уже 768 px — строкой под именем клиента (колонки нет). Админ по умолчанию видит «Все» (менеджер — «Мои и ничьи»), счётчик меню считается так же; выбранное явно пишется в адрес. Двойной «Передан менеджеру» убран (строка «Без ответственного» в ячейке — только с причиной «Заявка»). В ячейке «Ответственный» — только имя (или «никто» и «Взять себе»). Колонка «Стадия», «Без стадии». Подсказки настроек — «Нужно действие».

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts exec tsc --noEmit`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin exec tsc --noEmit`), eslint и prettier по изменённым файлам, тесты затронутых файлов. Интеграционные — на временном PostgreSQL 16 со стабом `uuidv7()` (порт 55437, свой каталог) и местной подменой `RETURNING old.mode` подзапросом (не коммитится); проекту нужен 18 — полный прогон делает CI. В конце — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`, `bash scripts/e2e-smoke.sh`.
2. Совместимость на время выкладки: новый API со старой админкой (новые поля необязательные, видов и пометок новых нет, новый путь `dismiss-questions` старая админка не зовёт); миграции нет.
3. Не трогаются: AI, его ходы и заметки, отправка сообщений, сделки и их стадии, «Сделки» и «Клиенты». Живых запросов нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/103-crm-queue-fixes.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---
### Task 1: Причина дела в контракте, срок 7 дней, время от первого неотвеченного слова, «Взять» — не передача

**Files:**
- Modify: `packages/contracts/src/today.ts`, `apps/api/src/conversations/system-notes.ts`, `apps/api/src/deals/today-sources/today-source.ts`, `apps/api/src/deals/today-sources/today-rows.ts`, `apps/api/src/deals/today-sources/customer-waiting.source.ts`, `apps/api/src/deals/today-sources/ai-question.source.ts`, `apps/api/src/deals/today-sources/failed-reply.source.ts`, `apps/api/src/deals/today-sources/handed-over.source.ts`, `apps/api/src/deals/today-sources/ai-idle.source.ts`, `apps/api/src/deals/today-reader.ts`, `apps/api/src/deals/crm-reader.ts`
- Modify (тесты): `packages/contracts/src/today.spec.ts`, `apps/api/test/today.int-spec.ts`, `apps/api/test/today-ai-idle.int-spec.ts`

- [ ] **Step 1: Тесты**

Контракт: `cause` и `question` строки дела — известные значения, без них (старый API) — тоже. Очередь: время «Клиент написал» — от первого слова после последнего ответа (тест части 62 переписан), опоздавшее слово Instagram — дело, всё старше 7 дней — не дело и по сделке «Застряли», `ai_question` — время по заметкам окна и слова заметки (длинные — 119 знаков и «…»), «Взять» — не «Передан», ушёл менеджерам из-за выключенного AI — `ai_off`, «Передан» старше 7 дней — не дело, `cause` у каждого источника.

#### Правка `packages/contracts/src/today.spec.ts`

Было:

```ts
import {
  TODAY_ATTENTIONS,
  TODAY_ITEMS_MAX,
```

Стало:

```ts
import {
  TODAY_ATTENTIONS,
  TODAY_CAUSES,
  TODAY_ITEMS_MAX,
```

#### Правка `packages/contracts/src/today.spec.ts`

Было:

```ts
  it('reads a reminder of a deal and a case without a conversation (stage 10, part 46)', () => {
```

Стало:

```ts
  it('tells where a case comes from, and the words of the note of the AI (stage 10, part 103)', () => {
    expect(TODAY_CAUSES).toEqual([
      'customer_wrote',
      'ai_mark',
      'ai_idle',
      'ai_question',
      'reply_failed',
      'handed_over',
      'ai_off',
    ]);
    expect(
      TodayItemSchema.parse({ ...ITEM, cause: 'ai_question', question: 'Есть ли аквапарк?' }),
    ).toMatchObject({ cause: 'ai_question', question: 'Есть ли аквапарк?' });
    // The API before the part gives neither: the old item still reads.
    expect(TodayItemSchema.safeParse(ITEM).success).toBe(true);
    expect(TodayItemSchema.safeParse({ ...ITEM, cause: 'other' }).success).toBe(false);
  });

  it('reads a reminder of a deal and a case without a conversation (stage 10, part 46)', () => {
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
import { aiNoteText, aiQuestionText } from '../src/conversations/system-notes.js';
```

Стало:

```ts
import { aiNoteText, aiQuestionText, noteText } from '../src/conversations/system-notes.js';
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
      status: status as 'sent',
      heldAt,
    });
  };

  beforeAll(async () => {
```

Стало:

```ts
      status: status as 'sent',
      heldAt,
    });
  };
  /** A message of the conversation; `createdAt` — when it was stored (stage 10, part 103). */
  const said = async (
    conversationId: string,
    author: 'customer' | 'manager',
    occurredAt: Date,
    createdAt: Date = occurredAt,
  ) => {
    await world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: author === 'customer' ? 'in' : 'out',
      author,
      type: 'text',
      text: 'x',
      occurredAt,
      createdAt,
      status: author === 'customer' ? 'received' : 'sent',
    });
  };
  /** A note of the system in the conversation. */
  const systemNote = (conversationId: string, occurredAt: Date, text: string) =>
    world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: 'out',
      author: 'system',
      type: 'text',
      text,
      occurredAt,
      status: 'received',
    });

  beforeAll(async () => {
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
    it('is a conversation of a manager in which the customer spoke last', async () => {
      const conversation = await waitingChat();

      const { items, counts } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        since: ago(HOUR).toISOString(),
        attention: null,
      });
      expect(counts.customer_waiting).toBe(1);
    });

    it('is a conversation the AI could not answer, since it began to wait', async () => {
      const conversation = await chat({ attention: 'ai_failed', attentionAt: ago(2 * HOUR) });

      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        attention: 'ai_failed',
```

Стало:

```ts
    // Stage 10, part 103: since the first word after the last reply, not the last word.
    it('is a conversation of a manager in which the customer spoke last, since their first word after the last reply', async () => {
      const conversation = await waitingChat();
      await said(conversation.id, 'customer', ago(5 * HOUR));
      await said(conversation.id, 'manager', ago(4 * HOUR));
      await said(conversation.id, 'customer', ago(3 * HOUR));
      await said(conversation.id, 'customer', ago(HOUR));

      const { items, counts } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        cause: 'customer_wrote',
        conversationId: conversation.id,
        since: ago(3 * HOUR).toISOString(),
        attention: null,
        question: null,
      });
      expect(counts.customer_waiting).toBe(1);
    });

    it('is a conversation the AI could not answer, since it began to wait', async () => {
      const conversation = await chat({ attention: 'ai_failed', attentionAt: ago(2 * HOUR) });

      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        cause: 'ai_mark',
        conversationId: conversation.id,
        attention: 'ai_failed',
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        since: ago(HOUR).toISOString(),
      });
    });

    it('stays when a reply of the AI did not go', async () => {
```

Стало:

```ts
      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        cause: 'reply_failed',
        conversationId: conversation.id,
        since: ago(HOUR).toISOString(),
      });
    });

    it('stays when a reply of the AI did not go', async () => {
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
      await managerSaid(conversation.id, ago(MINUTE), 'queued', ago(MINUTE));
      await update(conversation.id, { lastMessageAt: ago(MINUTE) });

      await expect(read()).resolves.toMatchObject({ counts: { customer_waiting: 1 } });
    });
  });
```

Стало:

```ts
      await managerSaid(conversation.id, ago(MINUTE), 'queued', ago(MINUTE));
      await update(conversation.id, { lastMessageAt: ago(MINUTE) });

      await expect(read()).resolves.toMatchObject({ counts: { customer_waiting: 1 } });
    });

    it('is a word come late after the reply, older than it: a message of Instagram (stage 10, part 103)', async () => {
      const conversation = await chat({
        channel: 'instagram',
        mode: 'human',
        lastCustomerMessageAt: ago(20 * MINUTE),
        lastMessageAt: ago(10 * MINUTE),
      });
      await said(conversation.id, 'manager', ago(10 * MINUTE));
      // Written before the reply, stored after it.
      await said(conversation.id, 'customer', ago(20 * MINUTE), ago(MINUTE));

      const { items } = await read();

      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        cause: 'customer_wrote',
        conversationId: conversation.id,
        since: ago(20 * MINUTE).toISOString(),
      });

      // An answer after it ends it.
      const now = new Date();
      await said(conversation.id, 'manager', now, now);
      await update(conversation.id, { lastMessageAt: now });
      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('goes after the days of the window: the stuck deal shows then (stage 10, part 103)', async () => {
      const deal = await stuck('lead');
      await update(deal.conversation.id, {
        mode: 'human',
        lastCustomerMessageAt: ago(8 * DAY),
        lastMessageAt: ago(8 * DAY),
      });
      const failed = await waitingChat({
        lastCustomerMessageAt: ago(8 * DAY),
        lastMessageAt: ago(8 * DAY),
      });
      await managerSaid(failed.id, ago(8 * DAY - HOUR), 'failed');

      const { items, counts } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ kind: 'deal_stuck', dealId: deal.id });
      expect(counts.customer_waiting).toBe(0);

      await update(deal.conversation.id, {
        lastCustomerMessageAt: ago(6 * DAY),
        lastMessageAt: ago(6 * DAY),
      });
      await expect(read()).resolves.toMatchObject({
        items: [{ kind: 'customer_waiting', cause: 'customer_wrote', dealId: deal.id }],
      });
    });
  });
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
      expect(items.find((item) => item.conversationId === conversation.id)).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        since: ago(3 * HOUR).toISOString(),
        attention: null,
      });
      expect(counts.customer_waiting).toBe(2);
    });
```

Стало:

```ts
      expect(items.find((item) => item.conversationId === conversation.id)).toMatchObject({
        kind: 'customer_waiting',
        cause: 'ai_question',
        conversationId: conversation.id,
        since: ago(3 * HOUR).toISOString(),
        attention: null,
        question: 'Есть ли бесплатный вход в парки?',
      });
      expect(counts.customer_waiting).toBe(2);
    });

    it('counts from the oldest note of the window and gives its words, a long one cut (stage 10, part 103)', async () => {
      const conversation = await chat();
      await noted(conversation.id, ago(8 * DAY), aiQuestionText('Есть ли аквапарк?'));
      await noted(conversation.id, ago(2 * HOUR), aiNoteText('Клиент просит скидку 5%'));
      await noted(conversation.id, ago(HOUR), aiQuestionText('А пляж песчаный?'));
      const long = await chat();
      await noted(long.id, ago(HOUR), aiQuestionText('Б'.repeat(200)));

      const { items } = await read();

      expect(items.find((item) => item.conversationId === conversation.id)).toMatchObject({
        cause: 'ai_question',
        since: ago(2 * HOUR).toISOString(),
        question: 'Клиент просит скидку 5%',
      });
      expect(items.find((item) => item.conversationId === long.id)?.question).toBe(
        `${'Б'.repeat(119)}…`,
      );
    });
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
      expect(items[0]).toMatchObject({
        kind: 'handed_over',
        conversationId: conversation.id,
        since: ago(2 * HOUR).toISOString(),
      });
      expect(counts.handed_over).toBe(1);
    });
```

Стало:

```ts
      expect(items[0]).toMatchObject({
        kind: 'handed_over',
        cause: 'handed_over',
        conversationId: conversation.id,
        since: ago(2 * HOUR).toISOString(),
      });
      expect(counts.handed_over).toBe(1);
    });

    it('is not a conversation a manager took: «Взять» hands over nothing (stage 10, part 103)', async () => {
      const conversation = await chat();

      const taken = await world.call('POST', `/conversations/${conversation.id}/takeover`);
      expect(taken.statusCode).toBe(200);

      await expect(read('?scope=all')).resolves.toMatchObject({ total: 0 });
    });

    it('says the AI does not answer there when the conversation went to the managers for it (stage 10, part 103)', async () => {
      const conversation = await chat({ mode: 'human', modeChangedAt: ago(HOUR) });
      await systemNote(conversation.id, ago(HOUR), noteText({ reason: 'number_ai_off' }, null));

      await expect(read()).resolves.toMatchObject({
        items: [{ kind: 'handed_over', cause: 'ai_off', since: ago(HOUR).toISOString() }],
      });
    });

    it('goes after the days of the window (stage 10, part 103)', async () => {
      await chat({ mode: 'human', modeChangedAt: ago(8 * DAY) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });
```

#### Правка `apps/api/test/today-ai-idle.int-spec.ts`

Было:

```ts
      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        attention: DISABLED,
        since: ago(HOUR).toISOString(),
      });
      expect(counts.customer_waiting).toBe(1);
```

Стало:

```ts
      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        cause: 'ai_idle',
        conversationId: conversation.id,
        attention: DISABLED,
        since: ago(HOUR).toISOString(),
      });
      expect(counts.customer_waiting).toBe(1);
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/contracts exec vitest run src/today.spec.ts`; интеграционные — `test/today.int-spec.ts test/today-ai-idle.int-spec.ts` на временной базе.

Ожидается: `TODAY_CAUSES` нет; у дел нет `cause` и `question`; время — от последнего слова; опоздавшее слово, «Взять», старые дела — неверно.

Вывод при применении: контракты — `Tests  1 failed | 6 passed (7)` (`expected undefined to deeply equal [ 'customer_wrote', 'ai_mark', …(5) ]`); интеграционные — `Test Files  2 failed (2)`, `Tests  12 failed | 96 passed (108)`: у всех дел нет `cause`/`question`, время «Клиент написал» — `ago(HOUR)` вместо `ago(3 * HOUR)`, опоздавшее слово Instagram — не дело, дела старше 7 дней и «Передан» после «Взять» — в очереди, `ai_question` с заметкой 8 дней — время от неё.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/today.ts`

Было:

```ts
export type TodayAttention = (typeof TODAY_ATTENTIONS)[number];
```

Стало:

```ts
export type TodayAttention = (typeof TODAY_ATTENTIONS)[number];

/**
 * Where a case comes from (stage 10, part 103 — the owner: «про ждет ответа непонятно кто и кого»):
 * `customer_wrote` — a manager has the conversation and the customer's word is unanswered;
 * `ai_mark` — the AI could not answer, its mark (`attention`) says why; `ai_idle` — the customer
 * spoke last and the AI will not answer (it is off, the contact is off its rule, the word came too
 * late; `attention` says which); `ai_question` — the AI waits for a manager's answer to its note
 * (`question`); `reply_failed` — the answer the customer was given did not go; `handed_over` — the
 * AI handed the conversation over and no manager has answered; `ai_off` — it went to the managers
 * as the AI does not answer this customer, number or Instagram, and no manager has answered. Null
 * for the cases of a deal.
 */
export const TODAY_CAUSES = [
  'customer_wrote',
  'ai_mark',
  'ai_idle',
  'ai_question',
  'reply_failed',
  'handed_over',
  'ai_off',
] as const;
export type TodayCause = (typeof TODAY_CAUSES)[number];

/** The longest words of the AI's note a case gives (`question`), «…» included. */
export const TODAY_QUESTION_MAX = 120;
```

#### Правка `packages/contracts/src/today.ts`

Было:

```ts
  /** Why the AI could not answer, for `customer_waiting`. */
  attention: z.enum(TODAY_ATTENTIONS).nullable(),
  /** The due date of the payment, for `payment_due`. */
```

Стало:

```ts
  /** Why the AI could not answer, for `customer_waiting`. */
  attention: z.enum(TODAY_ATTENTIONS).nullable(),
  /** Where the case comes from (stage 10, part 103); absent from an API before the part. */
  cause: z.enum(TODAY_CAUSES).nullable().optional(),
  /** `ai_question`: the words of the AI's note, at most TODAY_QUESTION_MAX; null — none. */
  question: z.string().nullable().optional(),
  /** The due date of the payment, for `payment_due`. */
```

#### Правка `packages/contracts/src/crm.ts`

Было:

```ts
import { TODAY_ATTENTIONS, TODAY_ITEMS_MAX, TODAY_KINDS, TODAY_SCOPES } from './today.js';
```

Стало:

```ts
import {
  TODAY_ATTENTIONS,
  TODAY_CAUSES,
  TODAY_ITEMS_MAX,
  TODAY_KINDS,
  TODAY_SCOPES,
} from './today.js';
```

#### Правка `packages/contracts/src/crm.ts`

Было:

```ts
export const CrmActionSchema = z.object({
  kind: z.enum(TODAY_KINDS),
  since: Iso,
  attention: z.enum(TODAY_ATTENTIONS).nullable(),
```

Стало:

```ts
export const CrmActionSchema = z.object({
  kind: z.enum(TODAY_KINDS),
  since: Iso,
  attention: z.enum(TODAY_ATTENTIONS).nullable(),
  /** Where the case comes from (stage 10, part 103); absent from an API before the part. */
  cause: z.enum(TODAY_CAUSES).nullable().optional(),
  /** `ai_question`: the words of the AI's note; null — none. */
  question: z.string().nullable().optional(),
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
/**
 * Writes the note of the system of a change of who answers the conversation (spec, section 7: every
```

Стало:

```ts
/**
 * How a note of a manager's own action begins (stage 10, part 103): taking the conversation
 * («Менеджер … взял диалог.»), the mark «AI не отвечает этому клиенту» set or cleared by a manager.
 * After such a note at the change of the mode or later the conversation is no case of «Передан
 * менеджеру»: a manager has it in hand.
 */
export const MANAGER_NOTE_PREFIX = 'Менеджер';

/**
 * The end of the note of «Взять» while a note of the AI for the manager waited (stage 10, part 103):
 * the conversation stays «Передан менеджеру» until a manager answers.
 */
export const TAKEN_WITH_QUESTIONS = ' Вопрос бота ещё без ответа.';

/** The words of the note of a manager who cleared «AI не отвечает этому клиенту»: no change of the mode. */
export const AI_ON_MARK = 'снял отметку «AI не отвечает этому клиенту»';

/**
 * The notes of a conversation gone to the managers because the AI does not answer there — the
 * customer (by the list of the regular customers, a merge, a turn), the number of WhatsApp,
 * Instagram (stage 10, part 103: «Бот здесь не отвечает, ответа ещё нет»).
 */
export const AI_OFF_NOTES: readonly string[] = [
  noteText({ reason: 'ai_off', managerId: null }, null),
  noteText({ reason: 'number_ai_off' }, null),
  noteText({ reason: 'instagram_ai_off' }, null),
];

/**
 * Writes the note of the system of a change of who answers the conversation (spec, section 7: every
```

#### Правка `apps/api/src/deals/today-sources/today-source.ts`

Было:

```ts
import type { TodayItem, TodayKind, TodayScope } from '@amin/contracts';
```

Стало:

```ts
import type { TodayCause, TodayItem, TodayKind, TodayScope } from '@amin/contracts';
```

#### Правка `apps/api/src/deals/today-sources/today-source.ts`

Было:

```ts
  readonly attention: TodayItem['attention'];
  readonly paymentDueOn: string | null;
```

Стало:

```ts
  readonly attention: TodayItem['attention'];
  /** Where the case comes from (stage 10, part 103); null for the cases of a deal. */
  readonly cause: TodayCause | null;
  /** `ai_question`: the words of the AI's note; null otherwise. */
  readonly question: string | null;
  readonly paymentDueOn: string | null;
```

#### Правка `apps/api/src/deals/today-sources/today-source.ts`

Было:

```ts
/** How many cases one source reads; the counters are true up to this. */
```

Стало:

```ts
/**
 * How long a case of a conversation lives (stage 10, part 103 — the owner: «а если диалог закончен
 * там так и будет так стоят ждет ответа??»): a word of the customer a manager left unanswered, a
 * conversation handed over and never answered, a reply that did not go, a note of the AI, a word
 * the AI will not answer. Past these days the case goes, and an open deal is «Застряли» by its own
 * thresholds (`crm.stuckDaysEarly`, `crm.stuckDaysLate` — shorter). The days of part 66.
 */
export const CASE_WINDOW_DAYS = 7;

/** A time within CASE_WINDOW_DAYS of now. */
export const withinWindow = (time: SQL): SQL =>
  sql`${time} > now() - make_interval(days => ${CASE_WINDOW_DAYS}::int)`;

/** How many cases one source reads; the counters are true up to this. */
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
import { numberNameOfConversation } from '../../channels/whatsapp/whatsapp-accounts.js';
import { and, asc, desc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { conversations, customers, DEAL_IS_OPEN, deals } from '../../db/schema.js';
import { inAudience, type TodayAudience, type TodayRow } from './today-source.js';

/** A reminder of a deal that is due: its day in Bishkek is today or before (stage 10, part 46). */
export const REMINDER_DUE = sql`${deals.reminderOn} <= (now() at time zone 'Asia/Bishkek')::date`;
```

Стало:

```ts
import type { TodayCause } from '@amin/contracts';
import { numberNameOfConversation } from '../../channels/whatsapp/whatsapp-accounts.js';
import { and, asc, desc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { conversations, customers, DEAL_IS_OPEN, deals } from '../../db/schema.js';
import { inAudience, type TodayAudience, type TodayRow } from './today-source.js';

/** A reminder of a deal that is due: its day in Bishkek is today or before (stage 10, part 46). */
export const REMINDER_DUE = sql`${deals.reminderOn} <= (now() at time zone 'Asia/Bishkek')::date`;

/** The time of the last reply of a manager or the AI of the conversation that went or goes. */
const LAST_REPLY_AT = sql`coalesce((select max(r.occurred_at) from messages r where r.conversation_id = ${conversations.id} and r.direction = 'out' and r.author in ('manager', 'ai') and r.status not in ('failed', 'cancelled')), '-infinity'::timestamptz)`;

/**
 * Since when the customer of the conversation waits (stage 10, part 103): their first message after
 * the last reply that went or goes — a reply that failed or was cancelled is none; without such a
 * message (a word that came late, its time older than the reply) — their latest one.
 */
export const WAITS_SINCE = sql<Date>`coalesce((select min(f.occurred_at) from messages f where f.conversation_id = ${conversations.id} and f.author = 'customer' and f.occurred_at > ${LAST_REPLY_AT}), ${conversations.lastCustomerMessageAt}, ${conversations.createdAt})`;

/** What a source of conversations tells of each case: where it comes from, the AI's note. */
export interface CaseOf {
  readonly cause: SQL<TodayCause>;
  readonly question?: SQL<string | null>;
}
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
export function conversationRowsQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  condition: SQL,
  since: SQL<Date>,
) {
```

Стало:

```ts
export function conversationRowsQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  condition: SQL,
  since: SQL<Date>,
  of: CaseOf,
) {
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
      attention: sql<
        TodayRow['attention']
      >`case when ${conversations.mode} = 'ai' then ${conversations.attention} end`,
      reminderOn: deal.reminderOn,
      reminderText: deal.reminderText,
    })
    .from(conversations)
```

Стало:

```ts
      attention: sql<
        TodayRow['attention']
      >`case when ${conversations.mode} = 'ai' then ${conversations.attention} end`,
      cause: of.cause,
      question: of.question ?? sql<string | null>`null`,
      reminderOn: deal.reminderOn,
      reminderText: deal.reminderText,
    })
    .from(conversations)
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
export function fromDeals(kind: TodayRow['kind'], rows: readonly DealRow[]): TodayRow[] {
  return rows.map((row) => ({ ...row, kind, attention: null }));
}
```

Стало:

```ts
export function fromDeals(kind: TodayRow['kind'], rows: readonly DealRow[]): TodayRow[] {
  return rows.map((row) => ({ ...row, kind, attention: null, cause: null, question: null }));
}
```

#### Файл `apps/api/src/deals/today-sources/customer-waiting.source.ts`

```ts
import type { TodayCause } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations, WAITS_SINCE } from './today-rows.js';
import {
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
  withinWindow,
} from './today-source.js';

/**
 * A word of the customer that came late (stage 10, part 103): a message of Instagram whose time is
 * older than the last reply leaves `last_message_at` at the reply, yet it was stored after the
 * latest reply of a manager or the AI that went or goes.
 */
const CAME_AFTER_REPLY = sql`${conversations.channel} = 'instagram' and exists (select 1 from messages l where l.conversation_id = ${conversations.id} and l.author = 'customer' and ${withinWindow(sql`l.occurred_at`)} and l.created_at > (select max(o.created_at) from messages o where o.conversation_id = ${conversations.id} and o.direction = 'out' and o.author in ('manager', 'ai') and o.status not in ('failed', 'cancelled')))`;

/**
 * A manager has the conversation and the customer's word is unanswered — its last word of the
 * window (stage 10, part 103: CASE_WINDOW_DAYS).
 */
const CUSTOMER_WROTE = sql`${conversations.mode} = 'human' and ${withinWindow(sql`${conversations.lastCustomerMessageAt}`)} and (${conversations.lastMessageAt} = ${conversations.lastCustomerMessageAt} or ${CAME_AFTER_REPLY})`;

const WAITING = sql`${conversations.status} = 'open' and ((${conversations.attention} is not null and ${conversations.mode} = 'ai') or (${CUSTOMER_WROTE}))`;

const SINCE =
  sql<Date>`coalesce(case when ${conversations.mode} = 'ai' then ${conversations.attentionAt} end, ${WAITS_SINCE})`.mapWith(
    conversations.createdAt,
  );

const CAUSE = sql<TodayCause>`case when ${conversations.mode} = 'ai' then 'ai_mark' else 'customer_wrote' end`;

export const customerWaitingQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, WAITING, SINCE, { cause: CAUSE });

/** The AI could not answer, or a manager has the conversation and the customer spoke last. */
@Injectable()
export class CustomerWaitingSource implements TodaySource {
  readonly kind = 'customer_waiting' as const;
  readonly rank = TODAY_RANK.customer_waiting;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(this.kind, await customerWaitingQuery(this.db, audience, limit));
  }
}
```

#### Файл `apps/api/src/deals/today-sources/ai-question.source.ts`

```ts
import { TODAY_QUESTION_MAX, type TodayCause } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { OPEN_NOTE } from '../../conversations/ai-questions.js';
import { AI_NOTE_PREFIX, AI_QUESTION_MARK } from '../../conversations/system-notes.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, messages } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import {
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
  withinWindow,
} from './today-source.js';

/** A note of the AI for the manager (a question, a discount) waiting, of the window. */
const NOTE = sql`${OPEN_NOTE} and ${withinWindow(sql`${messages.occurredAt}`)}`;

const WAITING = sql`${conversations.status} = 'open' and ${conversations.mode} = 'ai' and exists (select 1 from ${messages} where ${NOTE})`;

/** Since the oldest of them (stage 10, part 103: one older than the window counts no more). */
const SINCE =
  sql<Date>`(select min(${messages.occurredAt}) from ${messages} where ${NOTE})`.mapWith(
    conversations.createdAt,
  );

/** The words of a note: after its prefix, and after the mark of a question without an answer. */
const AFTER_PREFIX = sql`substr(${messages.text}, ${AI_NOTE_PREFIX.length + 1}::int)`;
const WORDS = sql`case when starts_with(${AFTER_PREFIX}, ${AI_QUESTION_MARK}) then substr(${AFTER_PREFIX}, ${AI_QUESTION_MARK.length + 1}::int) else ${AFTER_PREFIX} end`;

/** The words of the oldest of them, cut to TODAY_QUESTION_MAX with «…». */
const QUESTION = sql<
  string | null
>`(select case when length(${WORDS}) > ${TODAY_QUESTION_MAX}::int then left(${WORDS}, ${TODAY_QUESTION_MAX - 1}::int) || '…' else ${WORDS} end from ${messages} where ${NOTE} order by ${messages.occurredAt}, ${messages.id} limit 1)`;

export const aiQuestionQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, WAITING, SINCE, {
    cause: sql<TodayCause>`'ai_question'`,
    question: QUESTION,
  });

/**
 * The AI told the customer a manager will answer a point (stage 10, part 90: `find_facts` found
 * nothing in the sources, or `note_for_manager` — a discount, a form of entry) and goes on with the
 * conversation: the customer waits for a manager's answer — until a manager answers in the
 * conversation, its mode changes or a manager takes the question off («Снять вопрос», stage 10,
 * part 103). Within CASE_WINDOW_DAYS, as an old word is no task any more.
 */
@Injectable()
export class AiQuestionSource implements TodaySource {
  readonly kind = 'customer_waiting' as const;
  readonly rank = TODAY_RANK.customer_waiting;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(this.kind, await aiQuestionQuery(this.db, audience, limit));
  }
}
```

#### Файл `apps/api/src/deals/today-sources/failed-reply.source.ts`

```ts
import type { TodayCause } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, messages } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations, WAITS_SINCE } from './today-rows.js';
import {
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
  withinWindow,
} from './today-source.js';

/*
 * A reply after the customer's last message did not go, and nothing has gone since. The time of
 * the conversation moved when the reply was taken for sending, so `customer_waiting` no longer
 * sees it; a failed reply of the AI leaves no `attention`. Within CASE_WINDOW_DAYS of the
 * customer's last word (stage 10, part 103).
 */
const REPLY_FAILED = sql`${conversations.status} = 'open' and ${withinWindow(sql`${conversations.lastCustomerMessageAt}`)} and exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.direction} = 'out' and ${messages.author} in ('manager', 'ai') and ${messages.status} = 'failed' and ${messages.occurredAt} >= ${conversations.lastCustomerMessageAt}) and not exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.direction} = 'out' and ${messages.author} in ('manager', 'ai') and ${messages.status} not in ('failed', 'cancelled') and ${messages.heldAt} is null and ${messages.occurredAt} >= ${conversations.lastCustomerMessageAt})`;

const SINCE = sql<Date>`${WAITS_SINCE}`.mapWith(conversations.createdAt);

/** The customer waits: the answer they were given did not go. */
@Injectable()
export class FailedReplySource implements TodaySource {
  readonly kind = 'customer_waiting' as const;
  readonly rank = TODAY_RANK.customer_waiting;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(
      this.kind,
      await conversationRowsQuery(this.db, audience, limit, REPLY_FAILED, SINCE, {
        cause: sql<TodayCause>`'reply_failed'`,
      }),
    );
  }
}
```

#### Файл `apps/api/src/deals/today-sources/handed-over.source.ts`

```ts
import type { TodayCause } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import {
  AI_OFF_NOTES,
  AI_ON_MARK,
  MANAGER_NOTE_PREFIX,
  TAKEN_WITH_QUESTIONS,
} from '../../conversations/system-notes.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, messages } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import {
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
  withinWindow,
} from './today-source.js';

/** A note of the system of the conversation at the change of its mode or after it. */
const NOTE_SINCE_CHANGE = sql`${messages.conversationId} = ${conversations.id} and ${messages.author} = 'system' and ${messages.occurredAt} >= ${conversations.modeChangedAt}`;

/**
 * A manager changed it himself (stage 10, part 103): took the conversation («Взять»), set or cleared
 * «AI не отвечает этому клиенту» — no hand-over of the AI.
 */
const BY_MANAGER = sql`exists (select 1 from ${messages} where ${NOTE_SINCE_CHANGE} and starts_with(${messages.text}, ${MANAGER_NOTE_PREFIX}) and right(${messages.text}, ${TAKEN_WITH_QUESTIONS.length}::int) <> ${TAKEN_WITH_QUESTIONS} and strpos(${messages.text}, ${AI_ON_MARK}) = 0)`;

/** It went to the managers as the AI does not answer the customer, the number or Instagram. */
const AI_OFF = sql`exists (select 1 from ${messages} where ${NOTE_SINCE_CHANGE} and ${messages.text} in (${sql.join(
  AI_OFF_NOTES.map((text) => sql`${text}`),
  sql`, `,
)}))`;

/*
 * Mode `human` and no message of a manager since the change — a message
 * that did not go is not an answer. `>=` on purpose: a message from the phone moves the mode at its
 * own time. Stage 10, part 57: the holder of the customer is not a condition — the bot hands over a customer
 * who has a holder too; to whom the case is shown is the audience's (the holder's «Мои», nobody's
 * customer to everyone, everything in `scope=all`). A customer who waits is `customer_waiting`.
 * Stage 10, part 103: not a change a manager made, and within CASE_WINDOW_DAYS of the change.
 */
const HANDED_OVER = sql`${conversations.status} = 'open' and ${conversations.mode} = 'human' and ${conversations.modeChangedAt} is not null and ${withinWindow(sql`${conversations.modeChangedAt}`)} and not exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.author} = 'manager' and ${messages.status} not in ('failed', 'cancelled') and ${messages.occurredAt} >= ${conversations.modeChangedAt}) and not ${BY_MANAGER}`;

const SINCE = sql<Date>`${conversations.modeChangedAt}`.mapWith(conversations.createdAt);

const CAUSE = sql<TodayCause>`case when ${AI_OFF} then 'ai_off' else 'handed_over' end`;

export const handedOverQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, HANDED_OVER, SINCE, { cause: CAUSE });

/** The AI handed the conversation over and no manager has answered since. */
@Injectable()
export class HandedOverSource implements TodaySource {
  readonly kind = 'handed_over' as const;
  readonly rank = TODAY_RANK.handed_over;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(this.kind, await handedOverQuery(this.db, audience, limit));
  }
}
```

#### Правка `apps/api/src/deals/today-sources/ai-idle.source.ts`

Было:

```ts
import { Injectable } from '@nestjs/common';
import { inArray, type SQL, sql } from 'drizzle-orm';
```

Стало:

```ts
import type { TodayCause } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { inArray, type SQL, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/deals/today-sources/ai-idle.source.ts`

Было:

```ts
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

/**
 * How long a case of this source lives after the customer's last word. Past it, an open deal (not
 * `paid` or `in_trip`) is `deal_stuck` from `crm.stuckDaysEarly` (5 days by default) on; a customer
 * without such a deal stays only unread in «Диалоги». Without the window, a word left unanswered in
 * any earlier spell of the AI being off comes back on top of the queue the next time it is off.
 */
export const AI_IDLE_WINDOW_DAYS = 7;
```

Стало:

```ts
import { conversationRowsQuery, fromConversations, WAITS_SINCE } from './today-rows.js';
import {
  CASE_WINDOW_DAYS,
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
} from './today-source.js';

/**
 * How long a case of this source lives after the customer's last word. Past it, an open deal (not
 * `paid` or `in_trip`) is `deal_stuck` from `crm.stuckDaysEarly` (5 days by default) on; a customer
 * without such a deal stays only unread in «Диалоги». Without the window, a word left unanswered in
 * any earlier spell of the AI being off comes back on top of the queue the next time it is off.
 * Stage 10, part 103: the window of every case of a conversation.
 */
export const AI_IDLE_WINDOW_DAYS = CASE_WINDOW_DAYS;
```

#### Правка `apps/api/src/deals/today-sources/ai-idle.source.ts`

Было:

```ts
const SINCE = sql<Date>`${conversations.lastCustomerMessageAt}`.mapWith(conversations.createdAt);
```

Стало:

```ts
/** Since the first word after the last reply (stage 10, part 103). */
const SINCE = sql<Date>`${WAITS_SINCE}`.mapWith(conversations.createdAt);

const CAUSE = { cause: sql<TodayCause>`'ai_idle'` };
```

#### Правка `apps/api/src/deals/today-sources/ai-idle.source.ts`

Было:

```ts
    : UNANSWERED;
  return conversationRowsQuery(db, audience, limit, condition, SINCE);
}
```

Стало:

```ts
    : UNANSWERED;
  return conversationRowsQuery(db, audience, limit, condition, SINCE, CAUSE);
}
```

#### Правка `apps/api/src/deals/today-sources/ai-idle.source.ts`

Было:

```ts
  const condition = sql`${UNANSWERED} and not ${refusedByRules(rules)} and ${conversations.aiDueAt} is null and not ${TURN_RUNNING} and ${conversations.lastCustomerMessageAt} < now() - make_interval(mins => (case when ${conversations.channel} = 'instagram' then ${instagramMaxReplyAgeMinutes} else ${maxReplyAgeMinutes} end)::int)`;
  return conversationRowsQuery(db, audience, limit, condition, SINCE);
```

Стало:

```ts
  const condition = sql`${UNANSWERED} and not ${refusedByRules(rules)} and ${conversations.aiDueAt} is null and not ${TURN_RUNNING} and ${conversations.lastCustomerMessageAt} < now() - make_interval(mins => (case when ${conversations.channel} = 'instagram' then ${instagramMaxReplyAgeMinutes} else ${maxReplyAgeMinutes} end)::int)`;
  return conversationRowsQuery(db, audience, limit, condition, SINCE, CAUSE);
```

#### Правка `apps/api/src/deals/today-reader.ts`

Было:

```ts
          attention: row.attention,
          paymentDueOn: row.paymentDueOn,
          reminder:
            row.reminderOn === null || row.reminderText === null
              ? null
              : { on: row.reminderOn, text: row.reminderText },
        },
      ];
```

Стало:

```ts
          attention: row.attention,
          cause: row.cause,
          question: row.question,
          paymentDueOn: row.paymentDueOn,
          reminder:
            row.reminderOn === null || row.reminderText === null
              ? null
              : { on: row.reminderOn, text: row.reminderText },
        },
      ];
```

#### Правка `apps/api/src/deals/crm-reader.ts`

Было:

```ts
                kind: item.kind,
                since: item.since.toISOString(),
                attention: item.attention,
                paymentDueOn: item.paymentDueOn,
```

Стало:

```ts
                kind: item.kind,
                since: item.since.toISOString(),
                attention: item.attention,
                cause: item.cause,
                question: item.question,
                paymentDueOn: item.paymentDueOn,
```

- [ ] **Step 4: Тесты проходят**

Run: тот же набор; `tsc` контрактов и API; eslint и prettier по изменённым файлам; интеграционные очереди — `test/today.int-spec.ts test/today-ai-idle.int-spec.ts test/today-speed.int-spec.ts test/crm-api.int-spec.ts`.

Вывод при применении: контракты — `Tests  7 passed (7)`; `tsc` контрактов, API и админки — без ошибок; prettier переформатировал `SINCE` в `ai-question.source.ts` и `customer-waiting.source.ts` (блоки плана сверены); eslint — чисто; интеграционные `today`, `today-ai-idle`, `today-speed`, `crm-api` — `Test Files  4 passed (4)`, `Tests  116 passed (116)`; модульные `src/deals src/conversations` — `Tests  122 passed (122)`.

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts/src/today.ts packages/contracts/src/crm.ts packages/contracts/src/today.spec.ts apps/api/src/conversations/system-notes.ts apps/api/src/deals/today-sources apps/api/src/deals/today-reader.ts apps/api/src/deals/crm-reader.ts apps/api/test/today.int-spec.ts apps/api/test/today-ai-idle.int-spec.ts
git commit -m "feat: the queue tells where a case comes from, its cases of a conversation live 7 days, from the first word unanswered, a take no hand-over (stage 10, part 103)"
```

---
### Task 2: Оплата над «Застряли», младшие дела в счётчиках и фильтре, архив, чат дела

**Files:**
- Modify: `packages/contracts/src/crm.ts`, `apps/api/src/deals/today-sources/today-source.ts`, `apps/api/src/deals/today-sources/today-rows.ts`, `apps/api/src/deals/today-reader.ts`, `apps/api/src/deals/crm-reader.ts`
- Modify (тесты): `apps/api/test/today.int-spec.ts`, `apps/api/test/crm-api.int-spec.ts`

- [ ] **Step 1: Тесты**

Просроченная оплата брони без движения — «Оплата брони» на месте «Застряли»; клиент в архиве — ни одного дела; строка CRM клиента, который ждёт, с просроченной оплатой и напоминанием по сделке: дело «Клиент ждёт», `also` — напоминание и оплата, `conversationId` — чат, где ждёт; счётчики «Напоминания» и «Оплата брони» +1, их фильтры находят клиента.

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
    it('for two conversations of a customer, the older of the two', async () => {
```

Стало:

```ts
    it('is the payment of a booking over its stuck deal, in the place of the stuck one (stage 10, part 103)', async () => {
      const due = await stuck('booked', { paymentDueOn: inDays(-12) });
      const other = await stuck('discovery', {
        stageChangedAt: ago(10 * DAY),
        touchedAt: ago(10 * DAY),
      });

      const { items, counts } = await read();

      expect(items.map((item) => item.dealId)).toEqual([due.id, other.id]);
      expect(items[0]).toMatchObject({ kind: 'payment_due', paymentDueOn: inDays(-12) });
      expect(counts).toMatchObject({ payment_due: 1, deal_stuck: 1 });
    });

    it('for two conversations of a customer, the older of the two', async () => {
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
  describe('the limit', () => {
```

Стало:

```ts
  describe('customers in the archive (stage 10, part 103)', () => {
    const archive = async (customerId: string) => {
      await world.db
        .update(customers)
        .set({ archivedAt: ago(HOUR) })
        .where(eq(customers.id, customerId));
    };

    it('leave every source', async () => {
      await archive((await waitingChat()).customerId);
      await archive((await chat({ attention: 'ai_failed', attentionAt: ago(HOUR) })).customerId);
      await archive((await chat({ mode: 'human', modeChangedAt: ago(HOUR) })).customerId);
      await archive((await stuck('lead')).customerId);
      await archive((await world.deal('booked', [], { paymentDueOn: inDays(0) })).customerId);
      const reminded = await world.deal('lead', [], {
        reminderOn: inDays(-1),
        reminderText: 'Перезвонить',
      });
      expect((await read('?scope=all')).total).toBe(1);
      await archive(reminded.customerId);

      await expect(read('?scope=all')).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('the limit', () => {
```

#### Правка `apps/api/test/crm-api.int-spec.ts`

Было:

```ts
import { CrmCountsSchema, CrmRowsResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
```

Стало:

```ts
import { CrmCountsSchema, CrmRowsResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
```

#### Правка `apps/api/test/crm-api.int-spec.ts`

Было:

```ts
    for (const row of body.rows) expect(row.action).not.toBeNull();
  });
});
```

Стало:

```ts
    for (const row of body.rows) expect(row.action).not.toBeNull();
  });

  it('counts and finds a payment and a reminder under the senior case, and names the conversation of the case (stage 10, part 103)', async () => {
    // A read of the queue serves the requests of 2 s of one manager: each read here is another's.
    const [first, second] = [
      await signIn(app, { role: 'admin' }),
      await signIn(app, { role: 'admin' }),
    ];
    const queueOf = async (as: SignedInManager, kind?: string) => {
      const response = await get(
        `/crm/rows?tab=action&scope=all${kind === undefined ? '' : `&kind=${kind}`}`,
        as,
      );
      expect(response.statusCode).toBe(200);
      return CrmRowsResponseSchema.parse(response.json());
    };
    const before = (await queueOf(first)).queue!;
    const id = await customer('Ждёт Оплаты');
    const chatId = await chat(id);
    const now = new Date();
    await db
      .update(conversations)
      .set({ mode: 'human', lastCustomerMessageAt: now, lastMessageAt: now })
      .where(eq(conversations.id, chatId));
    await db.insert(deals).values({
      customerId: id,
      conversationId: chatId,
      stage: 'booked',
      factsSince: now,
      paymentDueOn: '2020-01-01',
      reminderOn: '2020-01-01',
      reminderText: 'Перезвонить',
    });

    const body = await queueOf(second);

    const row = body.rows.find((item) => item.customer.id === id);
    expect(row?.action).toMatchObject({
      kind: 'customer_waiting',
      cause: 'customer_wrote',
      conversationId: chatId,
      paymentDueOn: '2020-01-01',
      also: ['reminder', 'payment_due'],
    });
    expect(body.queue!.total).toBe(before.total + 1);
    expect(body.queue!.counts).toMatchObject({
      customer_waiting: before.counts.customer_waiting + 1,
      reminder: before.counts.reminder + 1,
      payment_due: before.counts.payment_due + 1,
    });
    for (const kind of ['reminder', 'payment_due']) {
      const found = await queueOf(second, kind);
      expect(found.rows.map((item) => item.customer.id)).toContain(id);
    }
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `test/today.int-spec.ts test/crm-api.int-spec.ts` на временной базе.

Ожидается: просроченная бронь без движения — `deal_stuck`; клиенты архива — в очереди; у строки CRM нет `conversationId`, `also`, младшие дела не считаются.

Вывод при применении: `Test Files  2 failed (2)`, `Tests  3 failed | 71 passed (74)` — просроченная бронь `expected { kind: 'deal_stuck', … } to match object { kind: 'payment_due', … }`, архив `expected 6 to be 1`, строка CRM без `conversationId`/`also`.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/crm.ts`

Было:

```ts
  /** `ai_question`: the words of the AI's note; null — none. */
  question: z.string().nullable().optional(),
```

Стало:

```ts
  /** `ai_question`: the words of the AI's note; null — none. */
  question: z.string().nullable().optional(),
  /**
   * The conversation of the case — where the customer waits; null for a deal without one (stage 10,
   * part 103: the card opens its chat).
   */
  conversationId: z.uuid().nullable().optional(),
  /**
   * The junior cases of the customer the row shows under this one, counted and found by their
   * filter too: a reminder, a payment (stage 10, part 103).
   */
  also: z.array(z.enum(TODAY_KINDS)).optional(),
```

#### Правка `apps/api/src/deals/today-sources/today-source.ts`

Было:

```ts
  /** The reminder of the deal when it is due (stage 10, part 46), whatever the kind. */
  readonly reminderOn: string | null;
  readonly reminderText: string | null;
}
```

Стало:

```ts
  /** The reminder of the deal when it is due (stage 10, part 46), whatever the kind. */
  readonly reminderOn: string | null;
  readonly reminderText: string | null;
  /** The junior cases of the deal or customer, of ALSO_KINDS (stage 10, part 103). */
  readonly also?: readonly TodayKind[];
}
```

#### Правка `apps/api/src/deals/today-sources/today-source.ts`

Было:

```ts
/** How many cases one source reads; the counters are true up to this. */
```

Стало:

```ts
/**
 * Which case of a deal shows when it has several (stage 10, part 103: an overdue payment of a
 * booking is «Оплата», not «Застряли»): the customer, a hand-over, a reminder, a payment, a stuck
 * deal. The place in the queue is the best priority of the cases of the deal.
 */
export const TODAY_SENIORITY: readonly TodayKind[] = [
  'customer_waiting',
  'handed_over',
  'reminder',
  'payment_due',
  'deal_stuck',
];

/**
 * The kinds a row of the CRM shows, counts and finds by their filter under its senior case too
 * (stage 10, part 103): a reminder, a payment.
 */
export const ALSO_KINDS: readonly TodayKind[] = ['reminder', 'payment_due'];

/** How many cases one source reads; the counters are true up to this. */
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
 * The cases over the conversations: the customers' erased ones are out, and each row carries the
 * deal of its customer — the open one, or the newest closed one (the quiet term of section 4.3).
 * A case is held by the holder of the customer (stage 10, part 57).
 */
```

Стало:

```ts
 * The cases over the conversations: the customers' erased ones are out, and each row carries the
 * deal of its customer — the open one, or the newest closed one (the quiet term of section 4.3).
 * A case is held by the holder of the customer (stage 10, part 57). A customer in the archive has
 * none (stage 10, part 103): their new message takes them out of it (ConversationsStore).
 */
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
    .from(conversations)
    .innerJoin(
      customers,
      and(eq(customers.id, conversations.customerId), isNull(customers.erasedAt)),
    )
```

Стало:

```ts
    .from(conversations)
    .innerJoin(
      customers,
      and(
        eq(customers.id, conversations.customerId),
        isNull(customers.erasedAt),
        isNull(customers.archivedAt),
      ),
    )
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
 * conversation (stage 10, part 46) has none. The holder is the customer's. The customers' erased
 * ones are out.
 */
```

Стало:

```ts
 * conversation (stage 10, part 46) has none. The holder is the customer's. The customers' erased
 * ones are out, and those in the archive (stage 10, part 103).
 */
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
    .innerJoin(customers, and(eq(customers.id, deals.customerId), isNull(customers.erasedAt)))
```

Стало:

```ts
    .innerJoin(
      customers,
      and(
        eq(customers.id, deals.customerId),
        isNull(customers.erasedAt),
        isNull(customers.archivedAt),
      ),
    )
```

#### Правка `apps/api/src/deals/today-reader.ts`

Было:

```ts
import {
  TODAY_SOURCE_LIMIT,
  TODAY_SOURCES,
  type TodayRow,
  type TodaySource,
} from './today-sources/today-source.js';

export type Ranked = TodayRow & { readonly rank: number };

/** One case for a deal (or for a conversation without one): the senior one. */
function oneForEachDeal(rows: readonly Ranked[]): Ranked[] {
  const senior = [...rows].sort(
    (a, b) =>
      a.rank - b.rank ||
      TODAY_KINDS.indexOf(a.kind) - TODAY_KINDS.indexOf(b.kind) ||
      a.since.getTime() - b.since.getTime(),
  );
  const kept = new Map<string, Ranked>();
  for (const row of senior) {
    const key = row.dealId ?? row.conversationId ?? row.customerId;
    const first = kept.get(key);
    if (first === undefined) kept.set(key, row);
    // Within one priority a case keeps the longest wait of its deal.
    else if (first.rank === row.rank && row.since < first.since) {
      kept.set(key, { ...first, since: row.since });
    }
  }
  return [...kept.values()];
}
```

Стало:

```ts
import {
  ALSO_KINDS,
  TODAY_RANK,
  TODAY_SENIORITY,
  TODAY_SOURCE_LIMIT,
  TODAY_SOURCES,
  type TodayRow,
  type TodaySource,
} from './today-sources/today-source.js';

export type Ranked = TodayRow & { readonly rank: number };

/**
 * `first` with what `other`, a case of the same deal or customer, adds (stage 10, part 103): its
 * kind and its own junior ones among ALSO_KINDS, and the due date of a payment.
 */
export function withJunior(first: Ranked, other: Ranked): Ranked {
  const also = new Set(first.also ?? []);
  for (const kind of [other.kind, ...(other.also ?? [])]) {
    if (kind !== first.kind && ALSO_KINDS.includes(kind)) also.add(kind);
  }
  return {
    ...first,
    also: TODAY_SENIORITY.filter((kind) => also.has(kind)),
    paymentDueOn: first.paymentDueOn ?? other.paymentDueOn,
  };
}

/**
 * One case for a deal (or for a conversation without one): the senior one (TODAY_SENIORITY), at the
 * best priority of the deal (stage 10, part 103: a payment over a stuck deal keeps its place).
 */
function oneForEachDeal(rows: readonly Ranked[]): Ranked[] {
  const senior = [...rows].sort(
    (a, b) =>
      TODAY_SENIORITY.indexOf(a.kind) - TODAY_SENIORITY.indexOf(b.kind) ||
      a.since.getTime() - b.since.getTime(),
  );
  const kept = new Map<string, Ranked>();
  for (const row of senior) {
    const key = row.dealId ?? row.conversationId ?? row.customerId;
    const first = kept.get(key);
    if (first === undefined) {
      kept.set(key, row);
      continue;
    }
    // Within one priority a case keeps the longest wait of its deal.
    const since =
      TODAY_RANK[first.kind] === row.rank && row.since < first.since ? row.since : first.since;
    kept.set(key, { ...withJunior(first, row), since, rank: Math.min(first.rank, row.rank) });
  }
  return [...kept.values()];
}
```

#### Правка `apps/api/src/deals/crm-reader.ts`

Было:

```ts
import { type Ranked, TodayReader } from './today-reader.js';
```

Стало:

```ts
import { type Ranked, TodayReader, withJunior } from './today-reader.js';
```

#### Правка `apps/api/src/deals/crm-reader.ts`

Было:

```ts
/** One case for each customer, the first of the queue. */
function oneForEachCustomer(cases: readonly Ranked[]): Map<string, Ranked> {
  const first = new Map<string, Ranked>();
  for (const item of cases) if (!first.has(item.customerId)) first.set(item.customerId, item);
  return first;
}
```

Стало:

```ts
/**
 * One case for each customer, the first of the queue, with the junior reminders and payments of
 * the others (stage 10, part 103).
 */
function oneForEachCustomer(cases: readonly Ranked[]): Map<string, Ranked> {
  const first = new Map<string, Ranked>();
  for (const item of cases) {
    const kept = first.get(item.customerId);
    first.set(item.customerId, kept === undefined ? item : withJunior(kept, item));
  }
  return first;
}

/** The kinds a row is counted and found by: its case and the junior ones (stage 10, part 103). */
const kindsOf = (item: Ranked): readonly TodayKind[] => [item.kind, ...(item.also ?? [])];
```

#### Правка `apps/api/src/deals/crm-reader.ts`

Было:

```ts
    for (const item of cases.values()) {
      if (!passed.has(item.customerId)) continue;
      counts[item.kind] += 1;
      if (query.kind === undefined || item.kind === query.kind) kept.push(item);
    }
```

Стало:

```ts
    for (const item of cases.values()) {
      if (!passed.has(item.customerId)) continue;
      const kinds = kindsOf(item);
      for (const kind of kinds) counts[kind] += 1;
      if (query.kind === undefined || kinds.includes(query.kind)) kept.push(item);
    }
```

#### Правка `apps/api/src/deals/crm-reader.ts`

Было:

```ts
                cause: item.cause,
                question: item.question,
                paymentDueOn: item.paymentDueOn,
```

Стало:

```ts
                cause: item.cause,
                question: item.question,
                conversationId: item.conversationId,
                also: [...(item.also ?? [])],
                paymentDueOn: item.paymentDueOn,
```

- [ ] **Step 4: Тесты проходят**

Run: тот же набор и `test/today-ai-idle.int-spec.ts test/today-speed.int-spec.ts`; `tsc` контрактов и API; eslint и prettier по изменённым файлам.

Вывод при применении: после кода тест CRM ещё падал (`expected undefined to match object`): чтение очереди служит запросам одного менеджера 2 с (`QUEUE_SHARED_MS`), и «после» читалось из того, что прочёл предыдущий тест; тест исправлен — «до» и «после» читают два разных администратора (одинаково в тесте и в плане). Затем `today`, `today-ai-idle`, `today-speed`, `crm-api` — `Test Files  4 passed (4)`, `Tests  119 passed (119)`; `tsc` контрактов, API и админки — без ошибок; eslint, prettier — чисто.

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts/src/crm.ts apps/api/src/deals/today-sources/today-source.ts apps/api/src/deals/today-sources/today-rows.ts apps/api/src/deals/today-reader.ts apps/api/src/deals/crm-reader.ts apps/api/test/today.int-spec.ts apps/api/test/crm-api.int-spec.ts
git commit -m "feat: a payment of a booking over its stuck deal, the junior reminders and payments counted and found, no case of a customer in the archive (stage 10, part 103)"
```

---
### Task 3: Ответ с телефона снимает пометку, «Ждут менеджера» как очередь, «Без ответственного» без отвеченных с телефона, архив — только словом клиента, «Снять вопрос»

**Files:**
- Modify: `packages/contracts/src/conversations.ts`, `apps/api/src/conversations/system-notes.ts`, `apps/api/src/conversations/ai-questions.ts`, `apps/api/src/conversations/conversation-modes.ts`, `apps/api/src/conversations/conversations.controller.ts`, `apps/api/src/conversations/conversations-reader.ts`, `apps/api/src/conversations/conversations-store.ts`, `apps/api/src/customers/customer-holder.ts`, `apps/api/src/customers/customer-holders.ts`
- Modify (тесты): `apps/api/test/conversation-modes.int-spec.ts`, `apps/api/test/conversations-api.int-spec.ts`, `apps/api/test/customer-holder.int-spec.ts`, `apps/api/test/today.int-spec.ts`

- [ ] **Step 1: Тесты**

Сообщение с телефона снимает `attention`; клиента в архиве достаёт только его собственное сообщение; «Ждут менеджера» — только открытый диалог AI с пометкой; клиент, которому ответили с телефона после его последнего слова, не «Без ответственного», пока не напишет снова; «Снять вопрос» — дело уходит, клиенту ничего, режим AI, вторая заметка ничего не меняет, новый вопрос — снова дело, `aiQuestion` диалога.

#### Правка `apps/api/test/conversation-modes.int-spec.ts`

Было:

```ts
    it('is stored once, and refused for a contact the allow-list does not have', async () => {
```

Стало:

```ts
    it('takes away the mark for a manager, as an answer from the panel does (stage 10, part 103)', async () => {
      const phone = numberOf();
      const conversationId = await newConversation(phone);
      await db
        .update(conversations)
        .set({ attention: 'ai_failed', attentionAt: new Date('2026-10-09T08:05:00Z') })
        .where(eq(conversations.id, conversationId));

      stored(await storeListing([phone]).recordFromPhone(fromPhone(phone)));

      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        attention: null,
        attentionAt: null,
      });
    });

    it('leaves the customer in the archive: only their own message takes them out (stage 10, part 103)', async () => {
      const phone = numberOf();
      const conversationId = await newConversation(phone);
      const { customerId } = await conversationOf(conversationId);
      const archivedAt = async () =>
        (
          await db
            .select({ at: customers.archivedAt })
            .from(customers)
            .where(eq(customers.id, customerId))
        )[0]!.at;
      await db
        .update(customers)
        .set({ archivedAt: new Date() })
        .where(eq(customers.id, customerId));

      stored(await storeListing([phone]).recordFromPhone(fromPhone(phone)));
      expect(await archivedAt()).not.toBeNull();

      stored(
        await storeListing([phone]).recordInbound({
          channel: 'whatsapp',
          identities: [{ kind: 'phone', externalId: phone }],
          externalId: `test-modes-${crypto.randomUUID()}`,
          type: 'text',
          text: 'А есть ещё варианты?',
          occurredAt: new Date('2026-10-09T08:20:00Z'),
        }),
      );
      expect(await archivedAt()).toBeNull();
    });

    it('is stored once, and refused for a contact the allow-list does not have', async () => {
```

#### Правка `apps/api/test/conversations-api.int-spec.ts`

Было:

```ts
  it('finds the conversations by a part of a name, a number or an Instagram username, in one channel', async () => {
```

Стало:

```ts
  it('lists as waiting for a manager only an open conversation of the AI with a mark, as the queue does (stage 10, part 103)', async () => {
    const marked = { attention: 'ai_failed' as const, attentionAt: new Date() };
    const waiting = await conversation(1, marked);
    const human = await conversation(2, { ...marked, mode: 'human' });
    const closed = await conversation(3, { ...marked, status: 'closed' });
    const ours = new Set([waiting.id, human.id, closed.id]);

    const ids = (await list('?filter=attention')).conversations
      .map((entry) => entry.id)
      .filter((id) => ours.has(id));

    expect(ids).toEqual([waiting.id]);
  });

  it('finds the conversations by a part of a name, a number or an Instagram username, in one channel', async () => {
```

#### Правка `apps/api/test/customer-holder.int-spec.ts`

Было:

```ts
import { conversations, customerChanges, managers } from '../src/db/schema.js';
```

Стало:

```ts
import { conversations, customerChanges, managers, messages } from '../src/db/schema.js';
```

#### Правка `apps/api/test/customer-holder.int-spec.ts`

Было:

```ts
  it('a switch-off: refused while the manager holds customers, then they go to the one chosen', async () => {
```

Стало:

```ts
  it('a customer answered from the phone after their last word does not wait for a holder, until they write again (stage 10, part 103)', async () => {
    const conversation = await world.fixtures.conversation({ name: 'С телефона' });
    const lastWord = new Date(Date.now() - 60_000);
    await world.db
      .update(conversations)
      .set({
        mode: 'human',
        modeChangedAt: lastWord,
        lastCustomerMessageAt: lastWord,
        lastMessageAt: lastWord,
      })
      .where(eq(conversations.id, conversation.id));
    const waiting = async () =>
      UnheldCustomersResponseSchema.parse(
        (await world.call('GET', '/customers/unheld')).json(),
      ).customers.map((item) => item.customer.id);
    const unheldChats = async () =>
      (await world.call('GET', '/conversations?filter=unheld'))
        .json<{ conversations: { id: string }[] }>()
        .conversations.map((item) => item.id);
    expect(await waiting()).toContain(conversation.customerId);

    // A message from the phone: no manager is known, nobody is given the customer.
    const answered = new Date();
    await world.db.insert(messages).values({
      conversationId: conversation.id,
      channel: 'whatsapp',
      direction: 'out',
      author: 'manager',
      type: 'text',
      text: 'Здравствуйте, это менеджер',
      status: 'sent',
      occurredAt: answered,
    });
    await world.db
      .update(conversations)
      .set({ lastMessageAt: answered })
      .where(eq(conversations.id, conversation.id));
    expect(await waiting()).not.toContain(conversation.customerId);
    expect(await unheldChats()).not.toContain(conversation.id);

    const again = new Date(answered.getTime() + 1_000);
    await world.db
      .update(conversations)
      .set({ lastCustomerMessageAt: again, lastMessageAt: again })
      .where(eq(conversations.id, conversation.id));
    expect(await waiting()).toContain(conversation.customerId);
  });

  it('a switch-off: refused while the manager holds customers, then they go to the one chosen', async () => {
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
import { eq } from 'drizzle-orm';
```

Стало:

```ts
import { asc, eq } from 'drizzle-orm';
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
    it('counts from the oldest note of the window and gives its words, a long one cut (stage 10, part 103)', async () => {
```

Стало:

```ts
    it('ends when a manager takes the question off: nothing goes to the customer, the mode stays (stage 10, part 103)', async () => {
      const conversation = await chat();
      await noted(conversation.id, ago(HOUR), aiQuestionText('Есть ли аквапарк?'));
      const shown = await world.call('GET', `/conversations/${conversation.id}`);
      expect(shown.json()).toMatchObject({ aiQuestion: true });

      const off = await world.call('POST', `/conversations/${conversation.id}/dismiss-questions`);

      expect(off.statusCode).toBe(200);
      expect(off.json()).toMatchObject({ mode: 'ai', status: 'open', aiQuestion: false });
      await expect(read()).resolves.toMatchObject({ total: 0 });
      const notes = await world.db
        .select({ author: messages.author, text: messages.text })
        .from(messages)
        .where(eq(messages.conversationId, conversation.id))
        .orderBy(asc(messages.occurredAt));
      expect(notes.map((note) => note.author)).toEqual(['system', 'system']);
      expect(notes[1]!.text).toMatch(
        /^Вопрос бота снят: менеджер .+ решил, что ответ клиенту не нужен\.$/,
      );

      // Pressed again — nothing to take off; a new question waits again.
      const again = await world.call('POST', `/conversations/${conversation.id}/dismiss-questions`);
      expect(again.statusCode).toBe(200);
      expect(
        await world.db.select().from(messages).where(eq(messages.conversationId, conversation.id)),
      ).toHaveLength(2);
      await noted(
        conversation.id,
        new Date(Date.now() + 1_000),
        aiQuestionText('А пляж песчаный?'),
      );
      await expect(read()).resolves.toMatchObject({ total: 1 });
      const missing = await world.call(
        'POST',
        '/conversations/00000000-0000-7000-8000-000000000000/dismiss-questions',
      );
      expect(missing.statusCode).toBe(404);
    });

    it('counts from the oldest note of the window and gives its words, a long one cut (stage 10, part 103)', async () => {
```

- [ ] **Step 2: Тесты падают**

Run: `test/conversation-modes.int-spec.ts test/conversations-api.int-spec.ts test/customer-holder.int-spec.ts test/today.int-spec.ts` на временной базе.

Ожидается: пометка после ответа с телефона остаётся, архив снимает и телефон, «Ждут менеджера» берёт диалог менеджера и закрытый, отвеченный с телефона — «Без ответственного», пути `dismiss-questions` и поля `aiQuestion` нет.

Вывод при применении: `Test Files  4 failed (4)`, `Tests  5 failed | 101 passed (106)` — пометка после ответа с телефона осталась (`expected { …(19) } to match object { mode, attention, … }`), архив снят сообщением с телефона (`expected null not to be null`), «Ждут менеджера» — три диалога вместо одного, отвеченный с телефона клиент — в «Без ответственного», у диалога нет `aiQuestion`.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/conversations.ts`

Было:

```ts
   * conversation a manager holds; false for the AI's own.
   */
  aiAnswersOnReturn: z.boolean(),
});
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;
```

Стало:

```ts
   * conversation a manager holds; false for the AI's own.
   */
  aiAnswersOnReturn: z.boolean(),
  /**
   * The AI waits for a manager's answer to its note, of the last 7 days, in its own open
   * conversation (stage 10, part 103): «Снять вопрос» takes it off. Absent from an API before it.
   */
  aiQuestion: z.boolean().optional(),
});
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
/** How every note of a question without an answer begins (stage 10, part 90). */
export const AI_QUESTION_PREFIX = aiQuestionText('');
```

Стало:

```ts
/** How every note of a question without an answer begins (stage 10, part 90). */
export const AI_QUESTION_PREFIX = aiQuestionText('');

/**
 * How the note begins that takes the AI's waiting notes off («Снять вопрос», stage 10, part 103):
 * the notes before it wait no more (openNote); nothing goes to the customer, the mode stays.
 */
export const QUESTIONS_DISMISSED_PREFIX = 'Вопрос бота снят: ';

/** The note of «Снять вопрос»; `managerName` — of the manager who pressed it, when known. */
export function questionsDismissedText(managerName: string | null): string {
  const manager = managerName === null ? 'менеджер' : `менеджер ${managerName}`;
  return `${QUESTIONS_DISMISSED_PREFIX}${manager} решил, что ответ клиенту не нужен.`;
}
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
    managerName = manager?.name ?? null;
  }
  await tx.insert(messages).values({
    conversationId,
    channel: sql`(select ${conversations.channel} from ${conversations} where ${conversations.id} = ${conversationId})`,
    direction: 'out',
    author: 'system',
    type: 'text',
    text: noteText(change, managerName),
    status: 'received',
    occurredAt: at ?? sql`now()`,
  });
}
```

Стало:

```ts
    managerName = manager?.name ?? null;
  }
  await addNote(tx, conversationId, noteText(change, managerName), at);
}

/**
 * Writes a note of the system with this text in the conversation, in the caller's transaction: ours,
 * `received`, never sent, not read by the AI. `at` — its time; the transaction's otherwise.
 */
export async function addNote(
  tx: Tx,
  conversationId: string,
  text: string,
  at?: Date,
): Promise<void> {
  await tx.insert(messages).values({
    conversationId,
    channel: sql`(select ${conversations.channel} from ${conversations} where ${conversations.id} = ${conversationId})`,
    direction: 'out',
    author: 'system',
    type: 'text',
    text,
    status: 'received',
    occurredAt: at ?? sql`now()`,
  });
}
```

#### Файл `apps/api/src/conversations/ai-questions.ts`

```ts
import { type SQL, sql } from 'drizzle-orm';
import { conversations, messages } from '../db/schema.js';
import { AI_NOTE_PREFIX, AI_QUESTION_PREFIX, QUESTIONS_DISMISSED_PREFIX } from './system-notes.js';

/**
 * A note of the AI for the manager that waits (stage 10, part 90 — the owner, 2026-12-10:
 * «менеджер получил только пометки. Фактически вопросы клиента повисли»): a note beginning with
 * `prefix` after a manager last answered in the conversation (a message of a manager that went or
 * goes), after its mode last changed — a manager took it or gave it back — and after a manager last
 * took the questions off («Снять вопрос», stage 10, part 103). Of the conversation of the row of
 * `conversations` the query is about.
 */
export function openNote(prefix: string): SQL {
  return sql`${messages.conversationId} = ${conversations.id} and ${messages.author} = 'system' and starts_with(${messages.text}, ${prefix}) and ${messages.occurredAt} > greatest(coalesce(${conversations.modeChangedAt}, '-infinity'::timestamptz), coalesce((select max(m2.occurred_at) from ${messages} m2 where m2.conversation_id = ${conversations.id} and m2.author = 'manager' and m2.status not in ('failed', 'cancelled')), '-infinity'::timestamptz), coalesce((select max(m3.occurred_at) from ${messages} m3 where m3.conversation_id = ${conversations.id} and m3.author = 'system' and starts_with(m3.text, ${QUESTIONS_DISMISSED_PREFIX})), '-infinity'::timestamptz))`;
}

/** Any note of the AI for the manager, waiting (note_for_manager, find_facts). */
export const OPEN_NOTE = openNote(AI_NOTE_PREFIX);
/** A question of the customer the sources did not answer (find_facts), waiting. */
export const OPEN_QUESTION = openNote(AI_QUESTION_PREFIX);

/**
 * How many questions without an answer the conversation `conversationId` has open (a subquery);
 * `text` — only those in these very words.
 */
export function openQuestionsOf(conversationId: string, text?: string): SQL<number> {
  const same = text === undefined ? sql`` : sql` and ${messages.text} = ${text}`;
  return sql<number>`(select count(*)::int from ${messages} join ${conversations} on ${conversations.id} = ${messages.conversationId} where ${conversations.id} = ${conversationId} and ${OPEN_QUESTION}${same})`;
}

/** How many notes of the AI for the manager of any kind the conversation has open (a subquery). */
export function openNotesOf(conversationId: string): SQL<number> {
  return sql<number>`(select count(*)::int from ${messages} join ${conversations} on ${conversations.id} = ${messages.conversationId} where ${conversations.id} = ${conversationId} and ${OPEN_NOTE})`;
}
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
import { type ConversationMode, conversations, customers, messages } from '../db/schema.js';
import { AiTurnSchedule } from './ai-turn-schedule.js';
import { type ChannelAiOff, channelAiOff } from './channel-ai.js';
import { withoutCustomerData } from './data-error.js';
import { addModeNote } from './system-notes.js';
```

Стало:

```ts
import { announce } from '../db/change-notifications.js';
import {
  type ConversationMode,
  conversations,
  customers,
  managers,
  messages,
} from '../db/schema.js';
import { openNotesOf } from './ai-questions.js';
import { AiTurnSchedule } from './ai-turn-schedule.js';
import { type ChannelAiOff, channelAiOff } from './channel-ai.js';
import { withoutCustomerData } from './data-error.js';
import { addModeNote, addNote, questionsDismissedText } from './system-notes.js';
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
  /** A manager read the conversation. */
  async markRead(conversationId: string): Promise<ModeOutcome> {
```

Стало:

```ts
  /**
   * «Снять вопрос» (stage 10, part 103): a manager says the AI's notes waiting in the conversation
   * need no answer — a note of the system with their name closes them (openNote); nothing goes to
   * the customer and the mode stays. `unchanged` when none waits. The row of the conversation is
   * locked first (the order of a reply), and the panels learn of it (`conversation.updated`).
   */
  async dismissQuestions(conversationId: string, managerId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx): Promise<ModeOutcome> => {
        const [row] = await tx
          .select({ id: conversations.id })
          .from(conversations)
          .where(eq(conversations.id, conversationId))
          .for('update');
        if (row === undefined) return 'missing';
        const counted = await tx.execute<{ open: number }>(
          sql`select ${openNotesOf(conversationId)} as open`,
        );
        if (Number(counted.rows[0]?.open ?? 0) === 0) return 'unchanged';
        const [manager] = await tx
          .select({ name: managers.name })
          .from(managers)
          .where(eq(managers.id, managerId));
        await addNote(tx, conversationId, questionsDismissedText(manager?.name ?? null));
        await announce(tx, { type: 'conversation.updated', conversationId });
        return 'changed';
      }),
    );
  }

  /** A manager read the conversation. */
  async markRead(conversationId: string): Promise<ModeOutcome> {
```

#### Правка `apps/api/src/conversations/conversations.controller.ts`

Было:

```ts
  /** A manager read the conversation: its unread count goes to 0. */
  @Post(':id/read')
```

Стало:

```ts
  /**
   * «Снять вопрос» (stage 10, part 103): the AI's notes waiting for a manager need no answer — a note
   * closes them; nothing goes to the customer, the mode stays.
   */
  @Post(':id/dismiss-questions')
  @HttpCode(HttpStatus.OK)
  async dismissQuestions(
    @Param('id', idPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ConversationSummary> {
    return this.#after(id, await this.modes.dismissQuestions(id, auth.manager.id));
  }

  /** A manager read the conversation: its unread count goes to 0. */
  @Post(':id/read')
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
import { waitsForHolder } from '../customers/customer-holder.js';
import { contains, searchOf } from '../customers/customer-search.js';
import { withoutCustomerData } from './data-error.js';
```

Стало:

```ts
import { waitsForHolder } from '../customers/customer-holder.js';
import { contains, searchOf } from '../customers/customer-search.js';
import { withinWindow } from '../deals/today-sources/today-source.js';
import { OPEN_NOTE } from './ai-questions.js';
import { withoutCustomerData } from './data-error.js';
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
  attention: conversations.attention,
  attentionAt: conversations.attentionAt,
  lastMessageAt: conversations.lastMessageAt,
  createdAt: conversations.createdAt,
  cursorMicros: microsOf(conversations.lastMessageAt),
};
```

Стало:

```ts
  attention: conversations.attention,
  attentionAt: conversations.attentionAt,
  lastMessageAt: conversations.lastMessageAt,
  createdAt: conversations.createdAt,
  cursorMicros: microsOf(conversations.lastMessageAt),
  // A note of the AI waits for a manager, as the queue counts it (stage 10, part 103).
  aiQuestion: sql<boolean>`(${conversations.status} = 'open' and ${conversations.mode} = 'ai' and exists (select 1 from ${messages} where ${OPEN_NOTE} and ${withinWindow(sql`${messages.occurredAt}`)}))`,
};
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
      attention: isNotNull(conversations.attention),
```

Стало:

```ts
      // As the queue: a mark of the AI in its own open conversation (stage 10, part 103).
      attention: and(
        isNotNull(conversations.attention),
        eq(conversations.mode, 'ai'),
        eq(conversations.status, 'open'),
      ),
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
            row.channel,
            conditions,
            now,
          ),
      };
    });
  }
}
```

Стало:

```ts
            row.channel,
            conditions,
            now,
          ),
        aiQuestion: row.aiQuestion,
      };
    });
  }
}
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
        const { customerId, otherCustomers } = await this.#customerOf(tx, message);
```

Стало:

```ts
        const { customerId, otherCustomers } = await this.#customerOf(tx, message, from);
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
            .set({
              status: 'open',
              mode: 'human',
              modeChangedAt: message.occurredAt,
              lastMessageAt: latest,
            })
```

Стало:

```ts
            .set({
              status: 'open',
              mode: 'human',
              modeChangedAt: message.occurredAt,
              lastMessageAt: latest,
              // An answer, as one from the panel: the mark for a manager goes (stage 10, part 103).
              attention: null,
              attentionAt: null,
            })
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
  async #customerOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
  ): Promise<{ customerId: string; otherCustomers: string[] }> {
```

Стало:

```ts
  async #customerOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
    from: 'customer' | 'phone',
  ): Promise<{ customerId: string; otherCustomers: string[] }> {
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
      customerId = found.customerId;
      // A customer in the archive who writes again is back in the list (stage 10, part 46).
      const [back] = await tx
        .update(customers)
        .set({ archivedAt: null, updatedAt: sql`now()` })
        .where(and(eq(customers.id, customerId), isNotNull(customers.archivedAt)))
        .returning({ id: customers.id });
      if (back !== undefined) {
```

Стало:

```ts
      customerId = found.customerId;
      // A customer in the archive who writes again is back in the list (stage 10, part 46); a
      // message of a manager from the phone leaves them there (stage 10, part 103).
      const [back] =
        from === 'customer'
          ? await tx
              .update(customers)
              .set({ archivedAt: null, updatedAt: sql`now()` })
              .where(and(eq(customers.id, customerId), isNotNull(customers.archivedAt)))
              .returning({ id: customers.id })
          : [];
      if (back !== undefined) {
```

#### Правка `apps/api/src/customers/customer-holder.ts`

Было:

```ts
/**
 * The customers nobody holds who wait for a manager (task 10, item 5): a lead in work (new, in
 * progress, booked) or an open conversation of a manager (`human`). Not erased, not archived. For a
 * query that has the row of the customer (`customers`); the subqueries name their own tables.
 */
export function waitsForHolder(): SQL {
  // Written out with the names of the tables: drizzle leaves them out of a query of one table,
  // and an unnamed `id` in a subquery is the subquery's own.
  return sql.raw(
    `("customers"."manager_id" is null and "customers"."erased_at" is null and "customers"."archived_at" is null and (exists (select 1 from "leads" "l" where "l"."customer_id" = "customers"."id" and "l"."status" in ('new', 'in_progress', 'booked')) or exists (select 1 from "conversations" "v" where "v"."customer_id" = "customers"."id" and "v"."status" = 'open' and "v"."mode" = 'human')))`,
  );
}
```

Стало:

```ts
/**
 * An open conversation of a manager (`human`), the conversation `"v"`, that waits for one (stage 10,
 * part 103): no message of a manager went or goes after the customer's last word — one from the
 * phone counts too, so a customer the managers answer from the phone alone (no manager is known
 * there, nobody is given the customer) is not «Без ответственного» for ever; their next word is.
 */
export const HANDED_CONVERSATION = `"v"."status" = 'open' and "v"."mode" = 'human' and not exists (select 1 from "messages" "a" where "a"."conversation_id" = "v"."id" and "a"."author" = 'manager' and "a"."status" not in ('failed', 'cancelled') and "a"."occurred_at" >= coalesce("v"."last_customer_message_at", '-infinity'::timestamptz))`;

/**
 * The customers nobody holds who wait for a manager (task 10, item 5): a lead in work (new, in
 * progress, booked) or an open conversation of a manager that waits for one (HANDED_CONVERSATION).
 * Not erased, not archived. For a query that has the row of the customer (`customers`); the
 * subqueries name their own tables.
 */
export function waitsForHolder(): SQL {
  // Written out with the names of the tables: drizzle leaves them out of a query of one table,
  // and an unnamed `id` in a subquery is the subquery's own.
  return sql.raw(
    `("customers"."manager_id" is null and "customers"."erased_at" is null and "customers"."archived_at" is null and (exists (select 1 from "leads" "l" where "l"."customer_id" = "customers"."id" and "l"."status" in ('new', 'in_progress', 'booked')) or "customers"."id" in (select "v"."customer_id" from "conversations" "v" where ${HANDED_CONVERSATION})))`,
  );
}
```

#### Правка `apps/api/src/customers/customer-holders.ts`

Было:

```ts
import { type HolderChange, setHolder, waitsForHolder } from './customer-holder.js';
```

Стало:

```ts
import {
  HANDED_CONVERSATION,
  type HolderChange,
  setHolder,
  waitsForHolder,
} from './customer-holder.js';
```

#### Правка `apps/api/src/customers/customer-holders.ts`

Было:

```ts
/** The oldest open conversation of a manager of the customer, when it changed to `human`. */
const HANDOFF_SINCE = sql.raw(
  `(select min(coalesce("v"."mode_changed_at", "v"."created_at")) from "conversations" "v" where "v"."customer_id" = "customers"."id" and "v"."status" = 'open' and "v"."mode" = 'human')`,
);
```

Стало:

```ts
/**
 * The oldest open conversation of a manager of the customer that waits for one (stage 10, part
 * 103: HANDED_CONVERSATION), when it changed to `human`.
 */
const HANDOFF_SINCE = sql.raw(
  `(select min(coalesce("v"."mode_changed_at", "v"."created_at")) from "conversations" "v" where "v"."customer_id" = "customers"."id" and ${HANDED_CONVERSATION})`,
);
```

Тест части 6, сверяющий весь вид диалога (`toEqual`), получает новое поле (найдено при применении — после кода этот тест упал):

#### Правка `apps/api/test/conversations-api.int-spec.ts`

Было:

```ts
    expect(entries.find((entry) => entry.id === listed.id)).toEqual({
      aiAnswersOnReturn: false,
      id: listed.id,
```

Стало:

```ts
    expect(entries.find((entry) => entry.id === listed.id)).toEqual({
      aiAnswersOnReturn: false,
      aiQuestion: false,
      id: listed.id,
```

- [ ] **Step 4: Тесты проходят**

Run: тот же набор и `test/today-ai-idle.int-spec.ts test/today-speed.int-spec.ts test/crm-api.int-spec.ts test/ai-handoff-phone.int-spec.ts test/ai-lead-phone.int-spec.ts`; модульные `src/conversations src/customers src/ai/ai-leads`; `tsc` контрактов, API и админки; eslint и prettier по изменённым файлам.

Вывод при применении: после кода упал тест части 6 «shows a conversation with its customer…» (`toEqual` всего вида диалога: новое поле `aiQuestion`) — правка теста выше, внесена в этот шаг. Затем `conversation-modes`, `conversations-api`, `customer-holder`, `today`, `today-ai-idle`, `today-speed`, `crm-api`, `ai-handoff-phone`, `ai-lead-phone` — `Test Files  9 passed (9)`, `Tests  168 passed (168)`; затронутые пометками, архивом и «Без ответственного» `ai-handoff`, `conversation-attention`, `customer-profile`, `customers-api`, `customers-manual`, `system-notes`, `waha-gows-forms`, `waha-message-forms`, `leads-api` — `Test Files  9 passed (9)`, `Tests  133 passed (133)`; модульные `src/conversations src/customers src/ai/ai-leads` — `Tests  67 passed (67)`; `tsc` контрактов, API и админки — без ошибок; prettier перенёс одну строку `today.int-spec.ts` (блок плана сверен); eslint — чисто.

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts/src/conversations.ts apps/api/src/conversations apps/api/src/customers/customer-holder.ts apps/api/src/customers/customer-holders.ts apps/api/test/conversation-modes.int-spec.ts apps/api/test/conversations-api.int-spec.ts apps/api/test/customer-holder.int-spec.ts apps/api/test/today.int-spec.ts
git commit -m "feat: an answer from the phone takes the mark away and no holder is waited for after it, «Снять вопрос» closes the AI's notes, the archive left by the customer's word alone (stage 10, part 103)"
```

---
### Task 4: Тексты причин — кто кого ждёт; один «Передан менеджеру»; «Стадия»; подсказки «Нужно действие»

**Files:**
- Modify: `apps/admin/src/today/today-text.ts`, `apps/admin/src/i18n/ru-deals.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/crm/crm-list.tsx`, `apps/admin/src/customers/responsible.tsx`
- Modify (тесты): `apps/admin/src/today/today-text.spec.ts`, `apps/admin/src/pages/crm-action.spec.tsx`, `apps/admin/src/pages/crm-page.spec.tsx`, `apps/admin/src/pages/crm-leads.spec.tsx`, `apps/admin/src/pages/crm-address-update.spec.tsx`, `apps/admin/src/pages/conversation-attention.spec.tsx`, `apps/admin/src/pages/conversations-page.spec.tsx`

- [ ] **Step 1: Тесты**

Тексты каждой причины по `cause`, без `cause` (старый API) — по `attention`, пометки «Клиент ждёт: …»; в ячейке «Что сделать» дело «Передан менеджеру» без ответственного — одной строкой, младшая оплата — строкой под делом; в ячейке «Ответственный» — «Никто» без «Ответственный:»; «Стадия», «Без стадии»; бейджи «Диалогов» и чата — новые тексты.

#### Правка `apps/admin/src/today/today-text.spec.ts`

Было:

```ts
  it('says a customer waits', () => {
    expect(reasonText(todayItem({ since: at(12 * MINUTE) }), NOW, t, common)).toBe(
      'Ждёт ответа 12 мин',
    );
  });

  it('says why the AI could not answer', () => {
    expect(
      reasonText(todayItem({ since: at(12 * MINUTE), attention: 'ai_failed' }), NOW, t, common),
    ).toBe('Ждёт менеджера: AI не смог ответить, 12 мин');
  });

  it('says the AI is off, or the contact is off its list', () => {
    expect(
      reasonText(todayItem({ since: at(12 * MINUTE), attention: 'ai_disabled' }), NOW, t, common),
    ).toBe('Ждёт менеджера: AI выключен, 12 мин');
    expect(
      reasonText(todayItem({ since: at(3 * HOUR), attention: 'ai_not_listed' }), NOW, t, common),
    ).toBe('Контакт вне списка: ответить из админки нельзя, 3 ч');
  });

  it('says a conversation was handed over', () => {
    expect(reasonText(todayItem({ kind: 'handed_over', since: at(HOUR) }), NOW, t, common)).toBe(
      'AI передал, никто не взял: 1 ч',
    );
  });

  it('says a deal stands', () => {
    expect(reasonText(todayItem({ kind: 'deal_stuck', since: at(3 * DAY) }), NOW, t, common)).toBe(
      'Нет движения 3 дня',
    );
  });
```

Стало:

```ts
  // Stage 10, part 103: who waits for whom, by where the case comes from.
  it('says a customer wrote and got no answer', () => {
    expect(
      reasonText(todayItem({ since: at(12 * MINUTE), cause: 'customer_wrote' }), NOW, t, common),
    ).toBe('Клиент написал, нет ответа · 12 мин');
    // An API before the part sends no cause.
    expect(reasonText(todayItem({ since: at(12 * MINUTE) }), NOW, t, common)).toBe(
      'Клиент написал, нет ответа · 12 мин',
    );
  });

  it('says the bot waits for an answer of a manager, with its question', () => {
    const question = (text: string | null) =>
      reasonText(
        todayItem({ since: at(3 * HOUR), cause: 'ai_question', question: text }),
        NOW,
        t,
        common,
      );
    expect(question('Есть ли аквапарк?')).toBe(
      'Бот ждёт ответа менеджера: Есть ли аквапарк? · 3 ч',
    );
    expect(question(null)).toBe('Бот ждёт ответа менеджера · 3 ч');
  });

  it('says the answer did not go', () => {
    expect(
      reasonText(todayItem({ since: at(3 * HOUR), cause: 'reply_failed' }), NOW, t, common),
    ).toBe('Ответ клиенту не ушёл · 3 ч');
  });

  it('says why the AI could not answer: the customer waits', () => {
    expect(
      reasonText(
        todayItem({ since: at(12 * MINUTE), cause: 'ai_mark', attention: 'ai_failed' }),
        NOW,
        t,
        common,
      ),
    ).toBe('Клиент ждёт: бот не смог ответить · 12 мин');
    expect(
      reasonText(todayItem({ since: at(12 * MINUTE), attention: 'late_message' }), NOW, t, common),
    ).toBe('Клиент ждёт: сообщение пришло поздно · 12 мин');
  });

  it('says the AI is off, or the contact is off its list', () => {
    expect(
      reasonText(
        todayItem({ since: at(12 * MINUTE), cause: 'ai_idle', attention: 'ai_disabled' }),
        NOW,
        t,
        common,
      ),
    ).toBe('Клиент ждёт: бот выключен · 12 мин');
    expect(
      reasonText(todayItem({ since: at(3 * HOUR), attention: 'ai_not_listed' }), NOW, t, common),
    ).toBe('Клиент ждёт: контакт вне списка, ответить из админки нельзя · 3 ч');
  });

  it('says a conversation was handed over and nobody answered yet', () => {
    expect(reasonText(todayItem({ kind: 'handed_over', since: at(HOUR) }), NOW, t, common)).toBe(
      'Передан менеджеру, ответа ещё нет · 1 ч',
    );
    expect(
      reasonText(
        todayItem({ kind: 'handed_over', cause: 'ai_off', since: at(2 * HOUR) }),
        NOW,
        t,
        common,
      ),
    ).toBe('Бот здесь не отвечает, ответа ещё нет · 2 ч');
  });

  it('says a deal stands', () => {
    expect(reasonText(todayItem({ kind: 'deal_stuck', since: at(3 * DAY) }), NOW, t, common)).toBe(
      'Нет движения · 3 дня',
    );
  });
```

#### Правка `apps/admin/src/today/today-text.spec.ts`

Было:

```ts
    it('says a booking has no date', () => {
      expect(due(null)).toBe('Бронь без срока оплаты 3 дня');
    });
  });
});
```

Стало:

```ts
    it('says a booking has no date', () => {
      expect(due(null)).toBe('Бронь без срока оплаты · 3 дня');
    });

    it('says the payment of a case under another one, without its time (stage 10, part 103)', () => {
      expect(paymentDueText('2026-11-09', NOW, t)).toBe('Оплата просрочена на 1 день');
      expect(paymentDueText('2026-11-10', NOW, t)).toBe('Срок оплаты сегодня');
      expect(paymentDueText(null, NOW, t)).toBe('Бронь без срока оплаты');
    });
  });
});
```

#### Правка `apps/admin/src/today/today-text.spec.ts`

Было:

```ts
import { elapsedText, reasonText } from './today-text.js';
```

Стало:

```ts
import { elapsedText, paymentDueText, reasonText } from './today-text.js';
```

#### Правка `apps/admin/src/pages/crm-action.spec.tsx`

Было:

```ts
    const row = within(await table()).getByRole('row', { name: /Айгуль/ });
    expect(row).toHaveTextContent('Ждёт ответа 12 мин');
    expect(row).toHaveTextContent('Заявка');
```

Стало:

```ts
    const row = within(await table()).getByRole('row', { name: /Айгуль/ });
    expect(row).toHaveTextContent('Клиент написал, нет ответа · 12 мин');
    expect(row).toHaveTextContent('Заявка');
```

#### Правка `apps/admin/src/pages/crm-action.spec.tsx`

Было:

```ts
    // Changed: «Сделки ещё нет» is «Без этапа»; a click opens the card (its chat), the link of the
    // channel leads to the conversation.
    expect(row).toHaveTextContent('Без этапа');
```

Стало:

```ts
    // Changed: «Сделки ещё нет» is «Без стадии» (stage 10, part 103: «Стадия», as «Сделки»); a click
    // opens the card (its chat), the link of the channel leads to the conversation.
    expect(row).toHaveTextContent('Без стадии');
```

#### Правка `apps/admin/src/pages/crm-action.spec.tsx`

Было:

```ts
  it('shows the title and a loader, not an empty page, while the queue is read', async () => {
```

Стало:

```ts
  it('says «Передан менеджеру» once for a customer nobody holds, and the holder without its label (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({
        action: action({ kind: 'handed_over', cause: 'handed_over', since: since(120) }),
        unheld: { reason: 'handoff', since: since(120), overdue: false },
      }),
    ]);

    renderAt('/');

    const row = within(await table()).getByRole('row', { name: /Айгуль/ });
    expect(row).toHaveTextContent('Передан менеджеру, ответа ещё нет · 2 ч');
    expect(row).not.toHaveTextContent('Передан менеджеру ·');
    expect(within(row).getByText('Никто')).toBeInTheDocument();
    expect(row).not.toHaveTextContent('Ответственный:');
  });

  it('shows a payment under the senior case, and a lead nobody took (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({
        action: action({
          cause: 'ai_question',
          question: 'Есть ли аквапарк?',
          paymentDueOn: '2020-01-01',
          also: ['payment_due'],
        }),
        unheld: { reason: 'lead', since: since(30), overdue: false },
      }),
    ]);

    renderAt('/');

    const row = within(await table()).getByRole('row', { name: /Айгуль/ });
    expect(row).toHaveTextContent('Бот ждёт ответа менеджера: Есть ли аквапарк? · 12 мин');
    expect(row).toHaveTextContent('Оплата просрочена на');
    expect(row).toHaveTextContent('Заявка ·');
  });

  it('shows the title and a loader, not an empty page, while the queue is read', async () => {
```

#### Правка `apps/admin/src/pages/crm-page.spec.tsx`

Было:

```ts
    // Nobody holds the customer: «Взять себе» in the row, as «Без ответственного» had it.
    expect(within(row).getByText('Ответственный: Никто')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Взять себе' })).toBeInTheDocument();
    expect(within(row).getByText(/^Ждёт ответа/)).toBeInTheDocument();
```

Стало:

```ts
    // Nobody holds the customer: «Взять себе» in the row, as «Без ответственного» had it; the cell
    // under «Ответственный» says only «Никто» (stage 10, part 103).
    expect(within(row).getByText('Никто')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Взять себе' })).toBeInTheDocument();
    expect(within(row).getByText(/^Клиент написал, нет ответа/)).toBeInTheDocument();
```

#### Правка `apps/admin/src/pages/crm-page.spec.tsx`

Было:

```ts
    expect(within(bare).getByText('Без этапа')).toBeInTheDocument();
```

Стало:

```ts
    expect(within(bare).getByText('Без стадии')).toBeInTheDocument();
```

#### Правка `apps/admin/src/pages/crm-page.spec.tsx`

Было:

```ts
    await user.click(await screen.findByRole('button', { name: 'Этап' }));

    await waitFor(() => expect(lastRows(api).get('sort')).toBe('stage'));
    expect(lastRows(api).has('before')).toBe(false);
    expect(addressNow().get('sort')).toBe('stage');
    expect(await screen.findByRole('columnheader', { name: /Этап/ })).toHaveAttribute(
```

Стало:

```ts
    await user.click(await screen.findByRole('button', { name: 'Стадия' }));

    await waitFor(() => expect(lastRows(api).get('sort')).toBe('stage'));
    expect(lastRows(api).has('before')).toBe(false);
    expect(addressNow().get('sort')).toBe('stage');
    expect(await screen.findByRole('columnheader', { name: /Стадия/ })).toHaveAttribute(
```

#### Правка `apps/admin/src/pages/crm-leads.spec.tsx`

Было:

```ts
    expect(within(row).getByText('Новая · ещё 1')).toBeInTheDocument();
    expect(within(row).getByText('Ответственный: Никто')).toBeInTheDocument();
```

Стало:

```ts
    expect(within(row).getByText('Новая · ещё 1')).toBeInTheDocument();
    expect(within(row).getByText('Никто')).toBeInTheDocument();
```

#### Правка `apps/admin/src/pages/crm-address-update.spec.tsx`

Было:

```ts
  // the header pressed is «Этап», the order the same kind of change.
```

Стало:

```ts
  // the header pressed is «Стадия» (stage 10, part 103), the order the same kind of change.
```

#### Правка `apps/admin/src/pages/crm-address-update.spec.tsx`

Было:

```ts
    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), 'Айгуль');

    await user.click(within(table).getByRole('button', { name: 'Этап' }));
```

Стало:

```ts
    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), 'Айгуль');

    await user.click(within(table).getByRole('button', { name: 'Стадия' }));
```

#### Правка `apps/admin/src/pages/crm-address-update.spec.tsx`

Было:

```ts
    await screen.findByRole('button', { name: 'Показать ещё' });

    await user.click(within(table).getByRole('button', { name: 'Этап' }));
```

Стало:

```ts
    await screen.findByRole('button', { name: 'Показать ещё' });

    await user.click(within(table).getByRole('button', { name: 'Стадия' }));
```

#### Правка `apps/admin/src/pages/conversation-attention.spec.tsx`

Было:

```ts
    expect(screen.getByText('Ждёт менеджера: дневной предел AI')).toBeInTheDocument();
```

Стало:

```ts
    expect(screen.getByText('Клиент ждёт: дневной предел бота')).toBeInTheDocument();
```

#### Правка `apps/admin/src/pages/conversations-page.spec.tsx`

Было:

```ts
      'Отвечает менеджер',
      'Ждёт менеджера',
      'Ответственный: Анна',
```

Стало:

```ts
      'Отвечает менеджер',
      'Клиент ждёт: сообщение пришло поздно',
      'Ответственный: Анна',
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/admin exec vitest run src/today/today-text.spec.ts src/pages/crm-action.spec.tsx src/pages/crm-page.spec.tsx src/pages/crm-leads.spec.tsx src/pages/crm-address-update.spec.tsx src/pages/conversation-attention.spec.tsx src/pages/conversations-page.spec.tsx`

Ожидается: старые тексты, `paymentDueText` нет, двойной «Передан менеджеру», «Ответственный: Никто», «Этап».

Вывод при применении: `Failed Tests 21` в 7 файлах — `paymentDueText is not a function`, старые тексты («Ждёт ответа 12 мин», «Ждёт менеджера: дневной предел AI», «Ответственный: Никто», «Без этапа»), нет кнопки «Стадия», двойной «Передан менеджеру».

- [ ] **Step 3: Код**

#### Файл `apps/admin/src/today/today-text.ts`

```ts
import type { TodayItem } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { TIME_ZONE } from '../format.js';

const MINUTE = 60_000;
const DAY = 86_400_000;

/** A time as «12 мин», «3 ч», «2 дня». */
export function elapsedText(since: string, now: number, t: TFunction<'deals'>): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / MINUTE));
  if (minutes < 1) return t('today.time.now');
  if (minutes < 60) return t('today.time.minutes', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('today.time.hours', { count: hours });
  return t('today.time.days', { count: Math.floor(hours / 24) });
}

const dayInBishkek = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });

/** What a reason is told from: a case of «Сегодня», or the case of a row of the CRM page. */
export type Reasoned = Pick<
  TodayItem,
  'kind' | 'since' | 'attention' | 'paymentDueOn' | 'reminder' | 'cause' | 'question'
>;

/** Whole days from today to the due date, in Bishkek; below zero — overdue. */
function daysUntil(dueOn: string, now: number): number {
  return Math.round((Date.parse(dueOn) - Date.parse(dayInBishkek.format(now))) / DAY);
}

/**
 * A payment by its due date: today, tomorrow, in N days, overdue. Without a date — a booking with
 * none, without the time (stage 10, part 103: the line of a payment under another case).
 */
export function paymentDueText(
  paymentDueOn: string | null,
  now: number,
  t: TFunction<'deals'>,
): string {
  if (paymentDueOn === null) return t('today.reasons.noDueDateAny');
  const days = daysUntil(paymentDueOn, now);
  if (days === 0) return t('today.reasons.dueToday');
  if (days === 1) return t('today.reasons.dueTomorrow');
  const within = t('today.time.days', { count: Math.abs(days) });
  return days < 0
    ? t('today.reasons.overdue', { days: within })
    : t('today.reasons.dueIn', { days: within });
}

function paymentReason(item: Reasoned, now: number, t: TFunction<'deals'>): string {
  if (item.paymentDueOn === null) {
    return t('today.reasons.noDueDate', { time: elapsedText(item.since, now, t) });
  }
  return paymentDueText(item.paymentDueOn, now, t);
}

/**
 * A customer who waits, by where the case comes from (stage 10, part 103 — the owner: «про ждет
 * ответа непонятно кто и кого»): the customer wrote, the bot waits for a manager's answer, the
 * answer did not go; a mark of the AI or why it will not answer — «Клиент ждёт: …». An API before
 * the part sends no cause: the mark, or «Клиент написал».
 */
function waitingReason(
  item: Reasoned,
  time: string,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  switch (item.cause) {
    case 'ai_question':
      return item.question === null || item.question === undefined || item.question === ''
        ? t('today.reasons.questionAny', { time })
        : t('today.reasons.question', { question: item.question, time });
    case 'reply_failed':
      return t('today.reasons.failed', { time });
    case 'customer_wrote':
      return t('today.reasons.waiting', { time });
    default:
      return item.attention === null
        ? t('today.reasons.waiting', { time })
        : t('today.reasons.marked', {
            mark: common(`conversations.attention.${item.attention}`),
            time,
          });
  }
}

/** Why a case is in the queue, in words. */
export function reasonText(
  item: Reasoned,
  now: number,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  const time = elapsedText(item.since, now, t);
  switch (item.kind) {
    case 'customer_waiting':
      return waitingReason(item, time, t, common);
    case 'handed_over':
      return item.cause === 'ai_off'
        ? t('today.reasons.aiOff', { time })
        : t('today.reasons.handedOver', { time });
    case 'deal_stuck':
      return t('today.reasons.stuck', { time });
    case 'payment_due':
      return paymentReason(item, now, t);
    case 'reminder':
      return reminderReason(item, now, t);
  }
}

/** A reminder (stage 10, part 46): its day — today, or how long overdue. */
function reminderReason(item: Reasoned, now: number, t: TFunction<'deals'>): string {
  if (item.reminder === null) return t('today.reasons.reminderToday');
  const days = daysUntil(item.reminder.on, now);
  return days >= 0
    ? t('today.reasons.reminderToday')
    : t('today.reasons.reminderOverdue', { days: t('today.time.days', { count: -days }) });
}
```

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
    reasons: {
      waiting: 'Ждёт ответа {{time}}',
      handedOver: 'AI передал, никто не взял: {{time}}',
      stuck: 'Нет движения {{time}}',
      noDueDate: 'Бронь без срока оплаты {{time}}',
```

Стало:

```ts
    // Who waits for whom (stage 10, part 103), by TodayItem.cause.
    reasons: {
      waiting: 'Клиент написал, нет ответа · {{time}}',
      question: 'Бот ждёт ответа менеджера: {{question}} · {{time}}',
      questionAny: 'Бот ждёт ответа менеджера · {{time}}',
      failed: 'Ответ клиенту не ушёл · {{time}}',
      // A mark of the AI, or why it will not answer (conversations.attention: «Клиент ждёт: …»).
      marked: '{{mark}} · {{time}}',
      handedOver: 'Передан менеджеру, ответа ещё нет · {{time}}',
      aiOff: 'Бот здесь не отвечает, ответа ещё нет · {{time}}',
      stuck: 'Нет движения · {{time}}',
      noDueDate: 'Бронь без срока оплаты · {{time}}',
      noDueDateAny: 'Бронь без срока оплаты',
```

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
      stage: 'Этап',
```

Стало:

```ts
      stage: 'Стадия',
```

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
    noDeal: 'Без этапа',
    archived: 'В архиве',
```

Стало:

```ts
    noDeal: 'Без стадии',
    archived: 'В архиве',
```

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
    noDealColumn: 'Без этапа',
```

Стало:

```ts
    noDealColumn: 'Без стадии',
```

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
      noDeal:
        'Этапа работы ещё нет: он появится, когда клиент напишет, или нажмите «Новая сделка».',
```

Стало:

```ts
      noDeal: 'Сделки ещё нет: она появится, когда клиент напишет, или нажмите «Новая сделка».',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'Instagram присылает сообщения с опозданием до часа. Сообщение клиента старше этого AI не отвечает: диалог помечается для менеджера и виден в «Сегодня». Если клиент потом напишет вовремя, AI ответит на оба сообщения сразу и снимет пометку — если менеджер за это время не ответил и не взял диалог.',
```

Стало:

```ts
          hint: 'Instagram присылает сообщения с опозданием до часа. Сообщение клиента старше этого AI не отвечает: диалог помечается для менеджера и виден в «Нужно действие». Если клиент потом напишет вовремя, AI ответит на оба сообщения сразу и снимет пометку — если менеджер за это время не ответил и не взял диалог.',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'Сколько дней без движения сделка до заявки считается застрявшей и попадает в «Сегодня».',
```

Стало:

```ts
          hint: 'Сколько дней без движения сделка до заявки считается застрявшей и попадает в «Нужно действие».',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'Сколько дней без движения сделка на стадиях «Заявка» и «Бронь» считается застрявшей и попадает в «Сегодня».',
```

Стало:

```ts
          hint: 'Сколько дней без движения сделка на стадиях «Заявка» и «Бронь» считается застрявшей и попадает в «Нужно действие».',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'За сколько дней до срока оплаты бронь попадает в «Сегодня». Без срока — бронь старше этого числа дней. 0 — только в день срока.',
```

Стало:

```ts
          hint: 'За сколько дней до срока оплаты бронь попадает в «Нужно действие». Без срока — бронь старше этого числа дней. 0 — только в день срока.',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
    // By the mark of a conversation (CONVERSATION_ATTENTIONS, @amin/contracts); `ai_disabled` and
    // `ai_not_listed` are the reasons only the queue «Сегодня» gives (TODAY_ATTENTIONS).
    attention: {
      late_message: 'Ждёт менеджера',
      ai_no_key: 'Ждёт менеджера: у AI нет ключа',
      ai_budget: 'Ждёт менеджера: дневной предел AI',
      preexisting: 'Ждёт менеджера: контакт был до подключения',
      ai_failed: 'Ждёт менеджера: AI не смог ответить',
      channel_down: 'Ждёт менеджера: Instagram отключён',
      ai_disabled: 'Ждёт менеджера: AI выключен',
      ai_not_listed: 'Контакт вне списка: ответить из админки нельзя',
    },
```

Стало:

```ts
    // By the mark of a conversation (CONVERSATION_ATTENTIONS, @amin/contracts); `ai_disabled` and
    // `ai_not_listed` are the reasons only the queue «Нужно действие» gives (TODAY_ATTENTIONS).
    // Stage 10, part 103: one style — who waits («Клиент ждёт»), and why.
    attention: {
      late_message: 'Клиент ждёт: сообщение пришло поздно',
      ai_no_key: 'Клиент ждёт: у бота нет ключа',
      ai_budget: 'Клиент ждёт: дневной предел бота',
      preexisting: 'Клиент ждёт: контакт был до подключения',
      ai_failed: 'Клиент ждёт: бот не смог ответить',
      channel_down: 'Клиент ждёт: Instagram отключён',
      ai_disabled: 'Клиент ждёт: бот выключен',
      ai_not_listed: 'Клиент ждёт: контакт вне списка, ответить из админки нельзя',
    },
```

#### Правка `apps/admin/src/customers/responsible.tsx`

Было:

```ts
  compact = false,
  disabled = false,
}: {
  customerId: string;
  holder: HolderRef | null;
  /** Without the choice of another: the name and «Взять себе» only (a row of a list). */
  compact?: boolean;
  disabled?: boolean;
}) {
```

Стало:

```ts
  compact = false,
  bare = false,
  disabled = false,
}: {
  customerId: string;
  holder: HolderRef | null;
  /** Without the choice of another: the name and «Взять себе» only (a row of a list). */
  compact?: boolean;
  /**
   * `compact` in a column «Ответственный»: the name without the label (stage 10, part 103: not
   * «Ответственный: Никто» under the header «Ответственный»).
   */
  bare?: boolean;
  disabled?: boolean;
}) {
```

#### Правка `apps/admin/src/customers/responsible.tsx`

Было:

```ts
          <Text size="sm">
            {t('responsible.label')}: {holder?.name ?? t('responsible.nobody')}
          </Text>
```

Стало:

```ts
          <Text size="sm">
            {!bare && `${t('responsible.label')}: `}
            {holder?.name ?? t('responsible.nobody')}
          </Text>
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
import { reasonText } from '../today/today-text.js';
```

Стало:

```ts
import { paymentDueText, reasonText } from '../today/today-text.js';
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
/** What is to be done now, and since when: the case of the queue, or nobody holds the customer. */
export function TodoText({ row, now }: { row: CrmRow; now: number }) {
  const { t, common } = useDealsTranslation();
  if (row.action === null && row.unheld === null) {
    return (
      <Text size="sm" c="dimmed">
        {NOTHING}
      </Text>
    );
  }
  return (
    <Stack gap={0}>
      {row.action !== null && (
        <Text size="sm" fw={500} c={row.action.kind === 'customer_waiting' ? 'orange' : undefined}>
          {reasonText(row.action, now, t, common)}
        </Text>
      )}
      {row.action?.reminder != null && row.deal !== null && (
        <ReminderLine dealId={row.deal.id} text={row.action.reminder.text} />
      )}
      {row.unheld !== null && (
        <Text size="xs" c={row.unheld.overdue ? 'red' : 'orange'}>
          {common(`responsible.unheld.${row.unheld.reason}`)} ·{' '}
          {common('responsible.unheld.since', { time: formatDateTime(row.unheld.since) })}
        </Text>
      )}
    </Stack>
  );
}
```

Стало:

```ts
/**
 * What is to be done now, and since when: the case of the queue, a payment under it (stage 10, part
 * 103), or nobody holds the customer. «Передан менеджеру» once: nobody holds a customer the AI
 * handed over — the column «Ответственный» says it; the line «Без ответственного» stays for a lead
 * and for a row without a case.
 */
export function TodoText({ row, now }: { row: CrmRow; now: number }) {
  const { t, common } = useDealsTranslation();
  const { action } = row;
  const unheld =
    row.unheld !== null && (action === null || row.unheld.reason === 'lead') ? row.unheld : null;
  if (action === null && unheld === null) {
    return (
      <Text size="sm" c="dimmed">
        {NOTHING}
      </Text>
    );
  }
  return (
    <Stack gap={0}>
      {action !== null && (
        <Text size="sm" fw={500} c={action.kind === 'customer_waiting' ? 'orange' : undefined}>
          {reasonText(action, now, t, common)}
        </Text>
      )}
      {action !== null &&
        action.kind !== 'payment_due' &&
        action.also?.includes('payment_due') === true && (
          <Text size="xs">{paymentDueText(action.paymentDueOn, now, t)}</Text>
        )}
      {action?.reminder != null && row.deal !== null && (
        <ReminderLine dealId={row.deal.id} text={action.reminder.text} />
      )}
      {unheld !== null && (
        <Text size="xs" c={unheld.overdue ? 'red' : 'orange'}>
          {common(`responsible.unheld.${unheld.reason}`)} ·{' '}
          {common('responsible.unheld.since', { time: formatDateTime(unheld.since) })}
        </Text>
      )}
    </Stack>
  );
}
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
          <Box onClick={(event) => event.stopPropagation()}>
            <Responsible customerId={row.customer.id} holder={null} compact />
          </Box>
```

Стало:

```ts
          <Box onClick={(event) => event.stopPropagation()}>
            <Responsible customerId={row.customer.id} holder={null} compact bare />
          </Box>
```

- [ ] **Step 4: Тесты проходят**

Run: тот же набор, затем все тесты админки (`pnpm --filter @amin/admin exec vitest run`); `tsc` админки; eslint и prettier по изменённым файлам.

Вывод при применении: набор — `Test Files  7 passed (7)`, `Tests  66 passed (66)`; все тесты админки — `Test Files  111 passed (111)`, `Tests  979 passed (979)`; `tsc` админки — без ошибок; prettier, eslint — чисто.

- [ ] **Step 5: Коммит**

```bash
git add apps/admin/src/today apps/admin/src/i18n/ru-deals.ts apps/admin/src/i18n/ru.ts apps/admin/src/crm/crm-list.tsx apps/admin/src/customers/responsible.tsx apps/admin/src/pages/crm-action.spec.tsx apps/admin/src/pages/crm-page.spec.tsx apps/admin/src/pages/crm-leads.spec.tsx apps/admin/src/pages/crm-address-update.spec.tsx apps/admin/src/pages/conversation-attention.spec.tsx apps/admin/src/pages/conversations-page.spec.tsx
git commit -m "feat: the reasons of the queue say who waits for whom, «Передан менеджеру» once, «Стадия», the hints name «Нужно действие» (stage 10, part 103)"
```

---
### Task 5: «Ответ не нужен», «Снять вопрос», «Молчит — закрыть»; чат, где ждёт клиент; админ видит «Все»; «Что сделать» второй колонкой и под именем на телефоне

**Files:**
- Create: `apps/admin/src/pages/conversation-no-answer.spec.tsx`
- Modify: `apps/admin/src/api/conversations.ts`, `apps/admin/src/conversations/use-conversations.ts`, `apps/admin/src/conversations/conversation-thread.tsx`, `apps/admin/src/crm/crm-list.tsx`, `apps/admin/src/crm/crm-address.ts`, `apps/admin/src/pages/crm-page.tsx`, `apps/admin/src/layout/app-layout.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/i18n/ru-deals.ts`
- Modify (тесты): `apps/admin/src/pages/crm-action.spec.tsx`

- [ ] **Step 1: Тесты**

Строка очереди: «Снять вопрос» и «Ответ не нужен» зовут свои пути у чата дела, очередь читается снова, карточка не открывается; «Молчит — закрыть» закрывает застрявшую сделку с причиной `silent`; карточка из очереди открывает чат, где ждёт клиент; админ по умолчанию — «Все» (и счётчик меню), «Мои и ничьи» — в адресе; «Что сделать» — второй колонкой, на телефоне (390 px) — под именем, без колонки. Чат: обе кнопки рядом с «⋯».

#### Правка `apps/admin/src/pages/crm-action.spec.tsx`

Было:

```ts
import { STAFF, conversation, customer, signedIn } from '../test/conversations.js';
import { crmRow, lastRows, rowsCalls, rowsOf, withCard, withCrm } from '../test/crm.js';
import { DEAL, DEAL_2, addressNow, dealCard, dealSummary, renderAt } from '../test/deals.js';
import type { MockResponse } from '../test/fetch-mock.js';
```

Стало:

```ts
import {
  AT,
  ID,
  OTHER,
  STAFF,
  conversation,
  customer,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import {
  crmCountCalls,
  crmRow,
  lastRows,
  rowsCalls,
  rowsOf,
  withCard,
  withCrm,
} from '../test/crm.js';
import { customerCard } from '../test/customers.js';
import { DEAL, DEAL_2, addressNow, dealCard, dealSummary, renderAt } from '../test/deals.js';
import type { MockResponse } from '../test/fetch-mock.js';
import { MANAGER } from '../test/render-app.js';
```

#### Правка `apps/admin/src/pages/crm-action.spec.tsx`

Было:

```ts
  it('shows the title and a loader, not an empty page, while the queue is read', async () => {
```

Стало:

```ts
  it('«Снять вопрос» and «Ответ не нужен» in the row act on the chat of the case, without the card (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({
        action: action({ cause: 'ai_question', question: 'Есть ли аквапарк?', conversationId: ID }),
      }),
    ]);
    api.on('POST', `/conversations/${ID}/dismiss-questions`, {
      status: 200,
      body: conversation({ aiQuestion: false }),
    });
    api.on('POST', `/conversations/${ID}/close`, {
      status: 200,
      body: conversation({ status: 'closed' }),
    });
    const posted = () =>
      api
        .calls()
        .map((call) => call.route)
        .filter((route) => route.startsWith('POST '));
    const { user } = renderAt('/');
    const row = within(await table()).getByRole('row', { name: /Айгуль/ });
    const reads = rowsCalls(api).length;

    await user.click(within(row).getByRole('button', { name: 'Снять вопрос' }));

    await waitFor(() =>
      expect(posted()).toContain(`POST /api/conversations/${ID}/dismiss-questions`),
    );
    await waitFor(() => expect(rowsCalls(api).length).toBeGreaterThan(reads));
    expect(addressNow().has('customer')).toBe(false);

    await user.click(within(row).getByRole('button', { name: 'Ответ не нужен' }));

    await waitFor(() => expect(posted()).toContain(`POST /api/conversations/${ID}/close`));
    expect(addressNow().has('customer')).toBe(false);
  });

  it('offers «Ответ не нужен» for a hand-over, not «Снять вопрос», and nothing for a payment (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({ action: action({ kind: 'handed_over', conversationId: ID }) }),
      crmRow(
        dealSummary({
          id: DEAL_2,
          customer: customer({ id: DEAL_2, name: 'Бакыт', phone: null }),
        }),
        { action: action({ kind: 'payment_due', paymentDueOn: '2020-01-01', conversationId: ID }) },
      ),
    ]);

    renderAt('/');

    const handed = within(await table()).getByRole('row', { name: /Айгуль/ });
    expect(within(handed).getByRole('button', { name: 'Ответ не нужен' })).toBeInTheDocument();
    expect(within(handed).queryByRole('button', { name: 'Снять вопрос' })).toBeNull();
    const due = within(await table()).getByRole('row', { name: /Бакыт/ });
    expect(within(due).queryByRole('button', { name: 'Ответ не нужен' })).toBeNull();
  });

  it('«Молчит — закрыть» closes a stuck deal with the reason «Молчит» (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [caseRow({ action: action({ kind: 'deal_stuck', since: since(3 * 24 * 60) }) })]);
    api.on('POST', `/deals/${DEAL}/lose`, { status: 200, body: dealCard() });
    const { user } = renderAt('/');
    const row = within(await table()).getByRole('row', { name: /Айгуль/ });

    await user.click(within(row).getByRole('button', { name: 'Молчит — закрыть' }));
    // Asked once more: nothing is closed yet.
    expect(
      api.calls().find((call) => call.route === `POST /api/deals/${DEAL}/lose`),
    ).toBeUndefined();
    await user.click(within(row).getByRole('button', { name: 'Да, закрыть' }));

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === `POST /api/deals/${DEAL}/lose`)?.body,
      ).toEqual({ reason: 'silent' }),
    );
    expect(addressNow().has('customer')).toBe(false);
  });

  it('offers no «Молчит — закрыть» for a booked deal (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({
        deal: dealSummary({ stage: 'booked' }),
        action: action({ kind: 'deal_stuck', since: since(3 * 24 * 60) }),
      }),
    ]);
    renderAt('/');
    const row = within(await table()).getByRole('row', { name: /Айгуль/ });

    expect(within(row).queryByRole('button', { name: 'Молчит — закрыть' })).toBeNull();
  });

  it('opens the card on the chat where the customer waits (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    const card = customerCard({
      conversations: [
        {
          id: ID,
          channel: 'whatsapp',
          status: 'open',
          mode: 'ai',
          lastMessageAt: AT,
          whatsappNumber: { id: 1, name: 'Основной' },
        },
        {
          id: OTHER,
          channel: 'instagram',
          status: 'open',
          mode: 'human',
          lastMessageAt: AT,
          whatsappNumber: null,
        },
      ],
    });
    withCard(api, { card, rows: [caseRow({ action: action({ conversationId: OTHER }) })] });
    withConversation(api, conversation({ id: OTHER, channel: 'instagram', whatsappNumber: null }), [
      message(),
    ]);
    const { user } = renderAt('/');

    await user.click(within(await table()).getByRole('row', { name: /Айгуль/ }));

    const chats = await screen.findByRole('tablist', { name: 'Диалоги клиента' });
    expect(within(chats).getByRole('tab', { name: /Instagram/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it("shows an administrator everybody's cases first, and the menu counts them so (stage 10, part 103)", async () => {
    const api = signedIn(MANAGER);
    withCrm(api);
    const { user } = renderAt('/');

    await table();
    expect(new URLSearchParams(rowsCalls(api)[0]?.search).get('scope')).toBe('all');
    expect(addressNow().has('scope')).toBe(false);
    await waitFor(() => expect(crmCountCalls(api).length).toBeGreaterThan(0));
    expect(
      crmCountCalls(api).map((call) => new URLSearchParams(call.search).get('scope')),
    ).not.toContain('mine_or_none');

    await user.click(screen.getByRole('radio', { name: 'Мои и ничьи' }));

    await waitFor(() => expect(lastRows(api).get('scope')).toBe('mine_or_none'));
    expect(addressNow().get('scope')).toBe('mine_or_none');
  });

  it('says what is to be done in the second column, and under the name on a phone (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [caseRow()]);
    renderAt('/');

    const headers = within(await table())
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers.slice(0, 2)).toEqual(['Клиент', 'Что сделать']);
  });

  it('on a phone says what is to be done under the name, without its column (stage 10, part 103)', async () => {
    const dom = (window as unknown as { happyDOM: { setInnerWidth: (width: number) => void } })
      .happyDOM;
    dom.setInnerWidth(390);
    try {
      const api = signedIn(STAFF);
      withCrm(api, [caseRow()]);
      renderAt('/');

      const list = await table();
      await waitFor(() =>
        expect(
          within(list)
            .getAllByRole('columnheader')
            .map((header) => header.textContent),
        ).not.toContain('Что сделать'),
      );
      const [name] = within(list).getAllByRole('cell');
      expect(name).toHaveTextContent('Айгуль');
      expect(name).toHaveTextContent('Клиент написал, нет ответа · 12 мин');
    } finally {
      dom.setInnerWidth(1024);
    }
  });

  it('shows the title and a loader, not an empty page, while the queue is read', async () => {
```

#### Файл `apps/admin/src/pages/conversation-no-answer.spec.tsx`

```tsx
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { conversation, ID, message, signedIn, withConversation } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

/*
 * «Ответ не нужен» and «Снять вопрос» beside «⋯» of a conversation (stage 10, part 103): the first
 * closes it (the action «Закрыть диалог» of the menu), the second takes the bot's questions off.
 */
describe('a conversation that needs no answer', () => {
  it('takes the questions of the bot off, then closes the conversation, by the buttons of its header', async () => {
    const api = signedIn();
    withConversation(api, conversation({ aiQuestion: true }), [message()]);
    api.on('POST', `/conversations/${ID}/dismiss-questions`, {
      status: 200,
      body: conversation({ aiQuestion: false }),
    });
    api.on('POST', `/conversations/${ID}/close`, {
      status: 200,
      body: conversation({ status: 'closed' }),
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Снять вопрос' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Снять вопрос' })).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: 'Ответ не нужен' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Ответ не нужен' })).not.toBeInTheDocument(),
    );
    expect(api.calls().map((call) => call.route)).toEqual(
      expect.arrayContaining([
        `POST /api/conversations/${ID}/dismiss-questions`,
        `POST /api/conversations/${ID}/close`,
      ]),
    );
  });

  it('offers neither for a closed conversation without a question of the bot', async () => {
    const api = signedIn();
    withConversation(api, conversation({ status: 'closed' }), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('button', { name: 'Ещё действия' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ответ не нужен' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Снять вопрос' })).toBeNull();
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/admin exec vitest run src/pages/crm-action.spec.tsx src/pages/conversation-no-answer.spec.tsx`

Ожидается: кнопок нет, карточка открывает чат сделки, админ — «Мои и ничьи», «Что сделать» — четвёртая колонка.

Вывод при применении: `Test Files  2 failed (2)`, `Tests  8 failed | 15 passed (23)` — нет кнопок «Снять вопрос», «Ответ не нужен», «Молчит — закрыть» (строки и чата), карточка открыла чат WhatsApp сделки, админ получил `mine_or_none`, вторая колонка — «Стадия», на 390 px колонка «Что сделать» осталась (ожидание 5 с).

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/api/conversations.ts`

Было:

```ts
/** What a manager does to a conversation besides replying. */
export type ConversationAction = 'takeover' | 'return-to-ai' | 'close' | 'read';
```

Стало:

```ts
/**
 * What a manager does to a conversation besides replying; `dismiss-questions` — «Снять вопрос»
 * (stage 10, part 103).
 */
export type ConversationAction =
  'takeover' | 'return-to-ai' | 'close' | 'read' | 'dismiss-questions';
```

#### Правка `apps/admin/src/conversations/use-conversations.ts`

Было:

```ts
import { customerCardKey } from '../deals/deals-keys.js';
```

Стало:

```ts
import { customerCardKey, todayKey } from '../deals/deals-keys.js';
```

#### Правка `apps/admin/src/conversations/use-conversations.ts`

Было:

```ts
    onSuccess: (conversation, action) => {
      client.setQueryData(conversationKey(id), conversation);
      void client.invalidateQueries({ queryKey: conversationListsKey() });
      if (action !== 'read') void client.invalidateQueries({ queryKey: messagesKey(id) });
    },
```

Стало:

```ts
    onSuccess: (conversation, action) => {
      client.setQueryData(conversationKey(id), conversation);
      void client.invalidateQueries({ queryKey: conversationListsKey() });
      if (action !== 'read') void client.invalidateQueries({ queryKey: messagesKey(id) });
      // The queue at once, not at the pace of the live updates (stage 10, part 103).
      if (action === 'close' || action === 'dismiss-questions') {
        void client.invalidateQueries({ queryKey: todayKey() });
      }
    },
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```ts
        <Group gap="xs" wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
          {actions
            .filter((name) => name !== 'close')
            .map((name) => (
              <Button
                key={name}
                variant={name === 'takeover' ? 'filled' : 'default'}
                loading={action.isPending && action.variables === name}
                disabled={name === 'return-to-ai' && current.aiOff}
                onClick={() => action.mutate(name)}
              >
                {t(`conversations.conversation.actions.${name}`)}
              </Button>
            ))}
          {menu}
        </Group>
```

Стало:

```ts
        <Group
          gap="xs"
          wrap="wrap"
          justify="flex-end"
          ml="auto"
          style={{ flexShrink: 0, maxWidth: '100%' }}
        >
          {actions
            .filter((name) => name !== 'close')
            .map((name) => (
              <Button
                key={name}
                variant={name === 'takeover' ? 'filled' : 'default'}
                loading={action.isPending && action.variables === name}
                disabled={name === 'return-to-ai' && current.aiOff}
                onClick={() => action.mutate(name)}
              >
                {t(`conversations.conversation.actions.${name}`)}
              </Button>
            ))}
          {/*
            Beside «⋯» (stage 10, part 103): the bot's questions need no answer; the conversation
            needs none — «Закрыть диалог» of the menu, the customer's next message opens it again.
          */}
          {current.aiQuestion === true && (
            <Button
              variant="default"
              loading={action.isPending && action.variables === 'dismiss-questions'}
              onClick={() => action.mutate('dismiss-questions')}
            >
              {t('conversations.conversation.actions.dismiss-questions')}
            </Button>
          )}
          {actions.includes('close') && (
            <Button
              variant="default"
              loading={action.isPending && action.variables === 'close'}
              onClick={() => action.mutate('close')}
            >
              {t('conversations.conversation.noAnswer')}
            </Button>
          )}
          {menu}
        </Group>
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      actions: {
        takeover: 'Взять у AI',
        'return-to-ai': 'Вернуть AI',
        close: 'Закрыть диалог',
        read: 'Отметить прочитанным',
      },
```

Стало:

```ts
      actions: {
        takeover: 'Взять у AI',
        'return-to-ai': 'Вернуть AI',
        close: 'Закрыть диалог',
        read: 'Отметить прочитанным',
        // Stage 10, part 103: the bot's questions need no answer.
        'dismiss-questions': 'Снять вопрос',
      },
      // The action «close» beside «⋯» (stage 10, part 103).
      noAnswer: 'Ответ не нужен',
```

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
    reminderDone: 'Готово',
```

Стало:

```ts
    reminderDone: 'Готово',
    // The buttons of a row of the queue (stage 10, part 103).
    actions: {
      noAnswer: 'Ответ не нужен',
      dismissQuestion: 'Снять вопрос',
      silent: 'Молчит — закрыть',
      silentAsk: 'Закрыть сделку с причиной «Молчит»? Её заявки будут отменены.',
      silentYes: 'Да, закрыть',
      silentNo: 'Нет',
    },
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
import {
  Anchor,
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Stack,
  Text,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core';
import { IconBell } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Responsible } from '../customers/responsible.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { todayKey } from '../deals/deals-keys.js';
import { useUpdateDeal } from '../deals/use-deal.js';
import { customerTitle } from '../conversations/conversation-text.js';
```

Стало:

```ts
import {
  Anchor,
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Stack,
  Text,
  UnstyledButton,
  useMatches,
  VisuallyHidden,
} from '@mantine/core';
import { IconBell } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { Responsible } from '../customers/responsible.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { todayKey } from '../deals/deals-keys.js';
import { useLoseDeal, useUpdateDeal } from '../deals/use-deal.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { conversationsErrorMessage } from '../conversations/conversations-error.js';
import { useConversationAction } from '../conversations/use-conversations.js';
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
      {unheld !== null && (
        <Text size="xs" c={unheld.overdue ? 'red' : 'orange'}>
          {common(`responsible.unheld.${unheld.reason}`)} ·{' '}
          {common('responsible.unheld.since', { time: formatDateTime(unheld.since) })}
        </Text>
      )}
    </Stack>
  );
}
```

Стало:

```ts
      {unheld !== null && (
        <Text size="xs" c={unheld.overdue ? 'red' : 'orange'}>
          {common(`responsible.unheld.${unheld.reason}`)} ·{' '}
          {common('responsible.unheld.since', { time: formatDateTime(unheld.since) })}
        </Text>
      )}
      <CaseActions row={row} />
    </Stack>
  );
}

/**
 * What a row of the queue does at once (stage 10, part 103): «Ответ не нужен» — a case of a
 * conversation closes it (the action «Закрыть диалог»; the customer's next message opens it again);
 * «Снять вопрос» — the bot's questions need no answer; «Молчит — закрыть» — a stuck deal closes with
 * the reason «Молчит», as in the card. A button is no click on the row: the card stays closed.
 */
function CaseActions({ row }: { row: CrmRow }) {
  const { action, deal } = row;
  if (action === null) return null;
  const chat = action.conversationId ?? null;
  const ofChat =
    chat !== null && (action.kind === 'customer_waiting' || action.kind === 'handed_over');
  const silent =
    action.kind === 'deal_stuck' &&
    deal !== null &&
    deal.closedAt === null &&
    deal.stage !== 'booked' &&
    deal.customer.erasedAt === null;
  if (!ofChat && !silent) return null;
  return (
    <Group gap={4} mt={4} wrap="wrap">
      {ofChat && chat !== null && (
        <ChatButtons conversationId={chat} question={action.cause === 'ai_question'} />
      )}
      {silent && deal !== null && <SilentButton dealId={deal.id} />}
    </Group>
  );
}

/** «Снять вопрос» (a question of the bot) and «Ответ не нужен» of the chat of a case. */
function ChatButtons({ conversationId, question }: { conversationId: string; question: boolean }) {
  const { t, common } = useDealsTranslation();
  const act = useConversationAction(conversationId);
  return (
    <>
      {question && (
        <Button
          size="compact-xs"
          variant="light"
          loading={act.isPending && act.variables === 'dismiss-questions'}
          onClick={() => act.mutate('dismiss-questions')}
        >
          {t('today.actions.dismissQuestion')}
        </Button>
      )}
      <Button
        size="compact-xs"
        variant="light"
        color="gray"
        loading={act.isPending && act.variables === 'close'}
        onClick={() => act.mutate('close')}
      >
        {t('today.actions.noAnswer')}
      </Button>
      {act.error && (
        <Text size="xs" c="red" role="alert">
          {conversationsErrorMessage(act.error, common)}
        </Text>
      )}
    </>
  );
}

/**
 * «Молчит — закрыть»: asked once more (a tap on a phone is easily a wrong one; the leads of the deal
 * are cancelled with it), then the deal closes with the reason «Молчит»; the queue reads itself again.
 */
function SilentButton({ dealId }: { dealId: string }) {
  const { t, common } = useDealsTranslation();
  const lose = useLoseDeal(dealId);
  const client = useQueryClient();
  const [asked, setAsked] = useState(false);
  return (
    <>
      {asked ? (
        <>
          <Text size="xs">{t('today.actions.silentAsk')}</Text>
          <Button
            size="compact-xs"
            variant="light"
            color="red"
            loading={lose.isPending}
            onClick={() =>
              lose.mutate(
                { reason: 'silent' },
                { onSuccess: () => void client.invalidateQueries({ queryKey: todayKey() }) },
              )
            }
          >
            {t('today.actions.silentYes')}
          </Button>
          <Button
            size="compact-xs"
            variant="subtle"
            color="gray"
            disabled={lose.isPending}
            onClick={() => setAsked(false)}
          >
            {t('today.actions.silentNo')}
          </Button>
        </>
      ) : (
        <Button size="compact-xs" variant="light" color="gray" onClick={() => setAsked(true)}>
          {t('today.actions.silent')}
        </Button>
      )}
      {lose.error && (
        <Text size="xs" c="red" role="alert">
          {dealErrorMessage(lose.error, t, common)}
        </Text>
      )}
    </>
  );
}
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
/** The name opens the card; the number, the Instagram name under it. */
function CustomerCell({
  row,
  address,
  onSelect,
}: {
  row: CrmRow;
  address: CrmAddress;
  onSelect: (id: string) => void;
}) {
```

Стало:

```ts
/**
 * The name opens the card; the number, the Instagram name under it; on a phone what is to be done
 * too (`todo`, stage 10, part 103).
 */
function CustomerCell({
  row,
  address,
  onSelect,
  todo,
}: {
  row: CrmRow;
  address: CrmAddress;
  onSelect: (id: string) => void;
  todo?: ReactNode;
}) {
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
      {row.archivedAt !== null && (
        <Badge size="xs" color="yellow" variant="light">
          {t('crm.archived')}
        </Badge>
      )}
    </>
  );
}
```

Стало:

```ts
      {row.archivedAt !== null && (
        <Badge size="xs" color="yellow" variant="light">
          {t('crm.archived')}
        </Badge>
      )}
      {todo !== undefined && <Box mt={4}>{todo}</Box>}
    </>
  );
}
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
/**
 * The table: from the narrowest window — the customer, the stage, the trip, what is to be done and
 * who holds the customer; from 1200 px the lead and the last message; from 1400 px the channel and
 * the tags. A row opens the card; ⋮ — the stage, the holder, a note without it.
 */
```

Стало:

```ts
/**
 * The table: from the narrowest window — the customer, what is to be done (stage 10, part 103: the
 * second column; under the name on a phone, below 768 px, where the table scrolls sideways), the
 * stage, the trip and who holds the customer; from 1200 px the lead and the last message; from
 * 1400 px the channel and the tags. A row opens the card; ⋮ — the stage, the holder, a note.
 */
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
  const columns: Column<CrmRow>[] = [
    {
      key: 'customer',
      header: t('crm.columns.customer'),
      width: 180,
      cell: (row) => <CustomerCell row={row} address={address} onSelect={onSelect} />,
    },
    {
      key: 'stage',
```

Стало:

```ts
  const phone = useMatches({ base: true, sm: false });
  const todo = (row: CrmRow) => <TodoText row={row} now={now} />;
  const columns: Column<CrmRow>[] = [
    {
      key: 'customer',
      header: t('crm.columns.customer'),
      width: 180,
      cell: (row) => (
        <CustomerCell
          row={row}
          address={address}
          onSelect={onSelect}
          todo={phone ? todo(row) : undefined}
        />
      ),
    },
    ...(phone ? [] : [{ key: 'todo', header: t('crm.columns.todo'), cell: todo }]),
    {
      key: 'stage',
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
    {
      key: 'todo',
      header: t('crm.columns.todo'),
      cell: (row) => <TodoText row={row} now={now} />,
    },
    {
      key: 'holder',
```

Стало:

```ts
    {
      key: 'holder',
```

#### Правка `apps/admin/src/crm/crm-address.ts`

Было:

```ts
  LEAD_STATUSES,
  type LeadStatus,
  TODAY_KINDS,
  type TodayKind,
  type TodayScope,
} from '@amin/contracts';
```

Стало:

```ts
  LEAD_STATUSES,
  type LeadStatus,
  TODAY_KINDS,
  TODAY_SCOPES,
  type TodayKind,
  type TodayScope,
} from '@amin/contracts';
```

#### Правка `apps/admin/src/crm/crm-address.ts`

Было:

```ts
/** Reads the address; what is empty or wrong is dropped, as on «Сделки». */
export function crmAddressOf(params: URLSearchParams): CrmAddress {
```

Стало:

```ts
/**
 * Reads the address; what is empty or wrong is dropped, as on «Сделки». `defaultScope` — the scope
 * without one in the address: everybody's for an administrator (stage 10, part 103), the manager's
 * own and nobody's for a manager.
 */
export function crmAddressOf(
  params: URLSearchParams,
  defaultScope: TodayScope = 'mine_or_none',
): CrmAddress {
```

#### Правка `apps/admin/src/crm/crm-address.ts`

Было:

```ts
    scope: params.get('scope') === 'all' ? 'all' : 'mine_or_none',
```

Стало:

```ts
    scope: TODAY_SCOPES.find((value) => value === params.get('scope')) ?? defaultScope,
```

#### Правка `apps/admin/src/crm/crm-address.ts`

Было:

```ts
/** The address of the page: no empty value and no default. */
export function crmSearchOf(address: CrmAddress, card?: Partial<CardState>): URLSearchParams {
  const params = new URLSearchParams();
  if (address.tab !== TAB_DEFAULT) params.set('tab', address.tab);
  if (address.tab === 'action' && address.scope === 'all') params.set('scope', 'all');
```

Стало:

```ts
/** The address of the page: no empty value and no default (the scope — of `defaultScope`). */
export function crmSearchOf(
  address: CrmAddress,
  card?: Partial<CardState>,
  defaultScope: TodayScope = 'mine_or_none',
): URLSearchParams {
  const params = new URLSearchParams();
  if (address.tab !== TAB_DEFAULT) params.set('tab', address.tab);
  if (address.tab === 'action' && address.scope !== defaultScope) {
    params.set('scope', address.scope);
  }
```

#### Правка `apps/admin/src/pages/crm-page.tsx`

Было:

```ts
import {
  CRM_TABS,
  type CrmRow,
  type CrmTab,
  LEAD_STATUSES,
  TODAY_KINDS,
  UNHELD_LEAD_MINUTES,
} from '@amin/contracts';
```

Стало:

```ts
import {
  CRM_TABS,
  type CrmRow,
  type CrmTab,
  LEAD_STATUSES,
  TODAY_KINDS,
  type TodayScope,
  UNHELD_LEAD_MINUTES,
} from '@amin/contracts';
```

#### Правка `apps/admin/src/pages/crm-page.tsx`

Было:

```ts
import { errorMessage } from '../api/error-message.js';
import {
  type CardTab,
  cardOf,
  type CrmAddress,
  crmAddressOf,
  crmSearchOf,
  isFiltered,
  viewOfTab,
} from '../crm/crm-address.js';
```

Стало:

```ts
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import {
  type CardState,
  type CardTab,
  cardOf,
  type CrmAddress,
  crmAddressOf as addressWithDefault,
  crmSearchOf as searchWithDefault,
  isFiltered,
  viewOfTab,
} from '../crm/crm-address.js';
```

#### Правка `apps/admin/src/pages/crm-page.tsx`

Было:

```ts
export function CrmPage() {
  const { t, common } = useDealsTranslation();
  const [params, setParams] = useSearchParams();
```

Стало:

```ts
export function CrmPage() {
  const { t, common } = useDealsTranslation();
  // An administrator (the owner) sees everybody's cases by default, a manager their own and
  // nobody's (stage 10, part 103); the address names only a scope chosen against it.
  const me = useCurrentManager();
  const defaultScope: TodayScope = me.data?.role === 'admin' ? 'all' : 'mine_or_none';
  const crmAddressOf = (from: URLSearchParams) => addressWithDefault(from, defaultScope);
  const crmSearchOf = (address: CrmAddress, card?: Partial<CardState>) =>
    searchWithDefault(address, card, defaultScope);
  const [params, setParams] = useSearchParams();
```

#### Правка `apps/admin/src/pages/crm-page.tsx`

Было:

```ts
      <CustomerDrawer
        customerId={card.customer}
        tab={card.card}
        lead={card.lead}
```

Стало:

```ts
      <CustomerDrawer
        customerId={card.customer}
        // The chat where the customer of the case waits (stage 10, part 103).
        firstChat={
          card.customer === null ? null : (byId.get(card.customer)?.action?.conversationId ?? null)
        }
        tab={card.card}
        lead={card.lead}
```

#### Правка `apps/admin/src/layout/app-layout.tsx`

Было:

```ts
/** The CRM page as it opens: «Нужно действие», no filter. */
const DEFAULT_CRM = crmAddressOf(new URLSearchParams());
```

Стало:

```ts
/**
 * The CRM page as it opens: «Нужно действие», no filter — everybody's cases for an administrator
 * (stage 10, part 103).
 */
const DEFAULT_CRM = crmAddressOf(new URLSearchParams());
const ADMIN_CRM = crmAddressOf(new URLSearchParams(), 'all');
```

#### Правка `apps/admin/src/layout/app-layout.tsx`

Было:

```ts
  const action = useCrmCounts(DEFAULT_CRM, active).data?.tabs.action ?? 0;
```

Стало:

```ts
  const action =
    useCrmCounts(me.data?.role === 'admin' ? ADMIN_CRM : DEFAULT_CRM, active).data?.tabs.action ??
    0;
```

- [ ] **Step 4: Тесты проходят**

Run: тот же набор, затем все тесты админки; `tsc` админки; eslint и prettier по изменённым файлам.

Вывод при применении: набор — `Test Files  2 passed (2)`, `Tests  23 passed (23)` (ширина 390 px — `window.happyDOM.setInnerWidth`, `useMatches` её видит); все тесты админки — `Test Files  112 passed (112)`, `Tests  988 passed (988)`; `tsc` админки — без ошибок; prettier перенёс `ConversationAction` и вызов `withConversation` теста (блоки плана сверены); eslint — чисто.

- [ ] **Step 5: Коммит**

```bash
git add apps/admin/src/api/conversations.ts apps/admin/src/conversations/use-conversations.ts apps/admin/src/conversations/conversation-thread.tsx apps/admin/src/crm/crm-list.tsx apps/admin/src/crm/crm-address.ts apps/admin/src/pages/crm-page.tsx apps/admin/src/layout/app-layout.tsx apps/admin/src/i18n/ru.ts apps/admin/src/i18n/ru-deals.ts apps/admin/src/pages/crm-action.spec.tsx apps/admin/src/pages/conversation-no-answer.spec.tsx
git commit -m "feat: «Ответ не нужен», «Снять вопрос» and «Молчит — закрыть» in the queue and the chat, the card on the chat of the case, everybody's cases for the owner, what to do second and under the name on a phone (stage 10, part 103)"
```

## Итоговая проверка и исправление

Итоговая проверка (`main..HEAD`) нашла шесть замечаний; исправлены одним коммитом `fix: review of part 103 — …` поверх задач 1–5, и в код ветки, и в текст плана (блоки выше уже содержат исправленный код; здесь — то, чего в них не было).

1. **«Взять» на диалоге с вопросом бота убирало клиента из очереди совсем.** Заметка «Менеджер … взял диалог.» считалась действием менеджера (`BY_MANAGER`), хотя вопрос бота остался без ответа: клиент ждёт. Теперь `takeOver` считает открытые заметки AI (`openNotesOf`) до смены режима и пишет заметку «Менеджер … взял диалог. Вопрос бота ещё без ответа.» (`TAKEN_WITH_QUESTIONS`); `BY_MANAGER` такую заметку действием не считает — остаётся «Передан менеджеру» до ответа клиенту.
2. **«Ответ не нужен» на вопросе бота: после следующего слова клиента старый вопрос возвращался.** `close(conversationId, managerId)` теперь, если открытые заметки есть, пишет ту же заметку о снятии вопросов, что и «Снять вопрос» (`questionsDismissedText`); контроллер передаёт `auth.manager.id`.
3. **«Молчит — закрыть»**: не показывается у сделки на стадии `booked`; нажатие спрашивает ещё раз («Закрыть сделку с причиной «Молчит»? Её заявки будут отменены.» — «Да, закрыть» / «Нет»), закрытие — только после «Да, закрыть».
4. **Производительность.** `CAME_AFTER_REPLY` — только у `channel = 'instagram'` и в окне дел (`withinWindow`); `waitsForHolder` — `"customers"."id" in (select "v"."customer_id" …)` вместо коррелированного `exists` (быстрее на объёме раздела 12; счёт и поведение те же).
5. **Снятие отметки «AI не отвечает этому клиенту»** («Менеджер … снял отметку …», `AI_ON_MARK`) не гасит «Передан менеджеру»: `BY_MANAGER` не считает её действием над передачей AI (режим не менялся).
6. **Текст `ai_off`**: «Бот здесь не отвечает, ответа ещё нет · {{time}}» — он показывается и при выключенном боте для номера и Instagram, не только «для клиента».

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
      reason: 'taken' | 'returned' | 'manager_reply' | 'ai_off' | 'ai_on';
      managerId: string | null;
    }
```

Стало:

```ts
      reason: 'taken' | 'returned' | 'manager_reply' | 'ai_off' | 'ai_on';
      managerId: string | null;
      /** `taken`: a note of the AI for the manager waited — the customer waits still (part 103). */
      questions?: boolean;
    }
```

Было:

```ts
      return `${manager} взял диалог.`;
```

Стало:

```ts
      return `${manager} взял диалог.${change.questions === true ? TAKEN_WITH_QUESTIONS : ''}`;
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
        // (`queueReply`), so the two never wait for each other.
        const changed = await this.#change(tx, conversationId, { mode: 'human', ...ACTED });
```

Стало:

```ts
        // (`queueReply`), so the two never wait for each other.
        // A note of the AI for the manager waits: the customer waits still (stage 10, part 103).
        const counted = await tx.execute<{ open: number }>(
          sql`select ${openNotesOf(conversationId)} as open`,
        );
        const questions = Number(counted.rows[0]?.open ?? 0) > 0;
        const changed = await this.#change(tx, conversationId, { mode: 'human', ...ACTED });
```

Было:

```ts
        if (before === 'ai') await addModeNote(tx, conversationId, { reason: 'taken', managerId });
```

Стало:

```ts
        if (before === 'ai') {
          await addModeNote(tx, conversationId, {
            reason: 'taken',
            managerId,
            ...(questions ? { questions: true } : {}),
          });
        }
```

Было:

```ts
  async close(conversationId: string): Promise<ModeOutcome> {
```

Стало:

```ts
  async close(conversationId: string, managerId: string | null = null): Promise<ModeOutcome> {
```

Было:

```ts
        if (outcome !== 'missing') await cancelQueuedAiReplies(tx, conversationId);
        return outcome;
```

Стало:

```ts
        if (outcome === 'missing') return outcome;
        await cancelQueuedAiReplies(tx, conversationId);
        // «Ответ не нужен» answers the AI's notes too (stage 10, part 103): the customer's next
        // message opens the conversation without them.
        const counted = await tx.execute<{ open: number }>(
          sql`select ${openNotesOf(conversationId)} as open`,
        );
        if (Number(counted.rows[0]?.open ?? 0) > 0) {
          const [manager] =
            managerId === null
              ? []
              : await tx
                  .select({ name: managers.name })
                  .from(managers)
                  .where(eq(managers.id, managerId));
          await addNote(tx, conversationId, questionsDismissedText(manager?.name ?? null));
        }
        return outcome;
```

#### Правка `apps/api/src/conversations/conversations.controller.ts`

Было:

```ts
  async close(@Param('id', idPipe) id: string): Promise<ConversationSummary> {
    return this.#after(id, await this.modes.close(id));
```

Стало:

```ts
  async close(
    @Param('id', idPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ConversationSummary> {
    return this.#after(id, await this.modes.close(id, auth.manager.id));
```

#### Правка `apps/api/test/today.int-spec.ts`

Тесты сценариев замечаний; без кода падают: первый — `[]` вместо `handed_over`, второй — `total: 1` вместо 0, третий — `[]`. С кодом проходят (PostgreSQL 16 со стабом `uuidv7()`; в `today.int-spec.ts` 70 тестов).

Было:

```ts
      expect(counts.customer_waiting).toBe(205);
    });
  });
});
```

Стало:

```ts
      expect(counts.customer_waiting).toBe(205);
    });
  });

  describe('what a manager did to a case of a bot question or a handover (stage 10, part 103)', () => {
    const aiSaid = (conversationId: string, occurredAt: Date) =>
      world.db.insert(messages).values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'передам менеджеру',
        occurredAt,
        status: 'sent',
      });
    /** The customer asked, the bot noted a question for the manager and said it would pass it on. */
    const asked = async () => {
      const conversation = await chat({
        lastCustomerMessageAt: ago(2 * HOUR),
        lastMessageAt: ago(2 * HOUR - MINUTE),
      });
      await said(conversation.id, 'customer', ago(2 * HOUR));
      await systemNote(
        conversation.id,
        ago(2 * HOUR - 30_000),
        aiQuestionText('Есть ли аквапарк?'),
      );
      await aiSaid(conversation.id, ago(2 * HOUR - MINUTE));
      return conversation;
    };

    it('«Взять» without an answer leaves the customer in the queue as «Передан менеджеру»', async () => {
      const conversation = await asked();

      const taken = await world.call('POST', `/conversations/${conversation.id}/takeover`);

      expect(taken.statusCode).toBe(200);
      const { items } = await read('?scope=all');
      expect(items).toMatchObject([{ kind: 'handed_over', conversationId: conversation.id }]);
    });

    it("«Ответ не нужен» answers the question for good: the customer's next word, answered by the bot, is no case", async () => {
      const conversation = await asked();

      const closed = await world.call('POST', `/conversations/${conversation.id}/close`);

      expect(closed.statusCode).toBe(200);
      await said(conversation.id, 'customer', ago(10 * MINUTE));
      await aiSaid(conversation.id, ago(9 * MINUTE));
      await update(conversation.id, {
        status: 'open',
        lastCustomerMessageAt: ago(10 * MINUTE),
        lastMessageAt: ago(9 * MINUTE),
      });
      await expect(read('?scope=all')).resolves.toMatchObject({ total: 0 });
    });

    it('clearing «AI не отвечает этому клиенту» is no action on the handover of the AI', async () => {
      const conversation = await chat({
        mode: 'human',
        modeChangedAt: ago(2 * HOUR),
        lastCustomerMessageAt: ago(2 * HOUR),
        lastMessageAt: ago(2 * HOUR - MINUTE),
      });
      await systemNote(
        conversation.id,
        ago(2 * HOUR),
        'AI передал диалог менеджеру: клиент просит менеджера.',
      );
      await systemNote(
        conversation.id,
        ago(HOUR),
        noteText({ reason: 'ai_on', managerId: null }, 'Анна'),
      );

      const { items } = await read('?scope=all');

      expect(items).toMatchObject([{ kind: 'handed_over', cause: 'handed_over' }]);
    });
  });
});
```

- [ ] **Коммит исправления**

```bash
git add apps/api apps/admin docs/superpowers/plans/2026-11-17-stage-10
git commit -m "fix: review of part 103 — «Взять» keeps the bot's question in the queue, «Ответ не нужен» answers it, «Молчит — закрыть» asks and skips a booked deal, faster queue queries, «Бот здесь не отвечает»"
```

---
## Проверки

Применено один раз, коммиты задач 1–5: `ba3a7fce` (причина дела, срок 7 дней, время от первого неотвеченного слова, «Взять» — не передача), `80e8b945` (оплата над «Застряли», младшие дела в счётчиках и фильтре, архив, чат дела), `6827d99c` (ответ с телефона снимает пометку, «Ждут менеджера», «Без ответственного» без отвеченных с телефона, архив — словом клиента, «Снять вопрос»), `37a555f8` (тексты причин, один «Передан менеджеру», «Стадия», подсказки), `34cfcccc` (кнопки строки и чата, чат дела в карточке, админ — «Все», «Что сделать» второй колонкой и под именем на телефоне); затем этот документ со снимками.

- `pnpm typecheck` — без ошибок (`exit 0`); `pnpm lint` — `exit 0`; `pnpm format:check` — «All matched files use Prettier code style!».
- `pnpm test:unit` — `Test Files  502 passed (502)`, `Tests  5089 passed | 1 skipped (5090)`.
- `pnpm build` — собран (api и admin), `check-no-eval: 65 chunks load without new Function()`.
- `bash scripts/e2e-smoke.sh` (временный PostgreSQL 16, порт 55437) — `migrate: "applied":121`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 5 passed`, `web exit: 0`, `error lines: 0`.
- Интеграционные затронутых путей (PostgreSQL 16 со стабом `uuidv7()`, `RETURNING old.mode` местно заменён подзапросом — в ветку не попал): `today`, `today-ai-idle`, `today-speed`, `crm-api`, `conversation-modes`, `conversations-api`, `customer-holder`, `ai-handoff-phone`, `ai-lead-phone` — `Test Files  9 passed (9)`, `Tests  168 passed (168)`; `ai-handoff`, `conversation-attention`, `customer-profile`, `customers-api`, `customers-manual`, `system-notes`, `waha-gows-forms`, `waha-message-forms`, `leads-api` — `Test Files  9 passed (9)`, `Tests  133 passed (133)`. Время очереди на объёме раздела 12 (`today-speed`) — в пределах проверки. Полный прогон — CI (PostgreSQL 18).
- Снимки собранной админки с ответами API в браузере (`vite preview` папки `dist`, Playwright `page.route`, Chrome системы; скрипт — во временной папке, не в ветке): `103-shots/crm-action-390.png`, `crm-action-360.png` — колонки «Клиент | Стадия | Тур или запрос | Ответственный», «Что сделать» строкой под именем с кнопками, вбок страница не выходит (`sideways: 0`, таблица прокручивается в своей рамке, как было); `crm-action-1280.png` — «Клиент | Что сделать | Стадия | Тур или запрос», тексты всех причин, «Снять вопрос», «Ответ не нужен», в «Ответственный» — «Никто» и «Взять себе».
- Сверка плана с веткой (`check-plan.mjs`): 131 блок; 5 «Стало» не найдены дословно — это блоки задач 1 и 4, которые следующие задачи этой же части дописали (тест `ai_question` в `today.int-spec.ts` — задача 3, `today-source.ts` и вид дела в `crm-reader.ts` — задача 2, тест «Передан менеджеру» в `crm-action.spec.tsx` и `TodoText` — задача 5).

**Не проверено:** живой сервер и настоящие данные (сколько дел уйдёт из очереди по сроку 7 дней и сколько клиентов — из «Без ответственного»; как ведут себя Zernio и эхо Meta — их сообщения в базу не пишутся, очередь их не видит, как и раньше); PostgreSQL 18 — интеграционные тесты здесь шли на 16 с подменой `RETURNING old.mode`; живые обновления «Снять вопрос» в другой вкладке — по коду (`announce(conversation.updated)`, тестом не проверялось); снимки — с подменой API, не с базой.

**Что менеджеру увидеть после выкладки.**
1. «Нужно действие»: тексты «Клиент написал, нет ответа · 3 ч», «Бот ждёт ответа менеджера: <вопрос> · 1 ч», «Ответ клиенту не ушёл · 40 мин», «Передан менеджеру, ответа ещё нет · 2 ч», «Бот здесь не отвечает, ответа ещё нет», «Клиент ждёт: бот не смог ответить · 30 мин»; время — от первого неотвеченного сообщения.
2. Под делом диалога — «Ответ не нужен» (закрывает диалог, дело уходит; новое сообщение клиента откроет его снова), у вопроса бота — ещё «Снять вопрос» (клиенту ничего не уходит, бот продолжает вести диалог); у «Застряли» — «Молчит — закрыть». Те же «Ответ не нужен» и «Снять вопрос» — в шапке чата рядом с «⋯».
3. Старые законченные разговоры (последнее слово клиента или передача старше 7 дней) из «Клиент ждёт» и «Передан» ушли; по открытой сделке они теперь «Застряли». «Взять» больше не создаёт «Передан менеджеру».
4. Ответ с телефона: пометка «Клиент ждёт: …» и плашка в чате пропадают; клиент, которому ответили с телефона, не висит в «Без ответственного», пока не напишет снова.
5. Владелец (админ) открывает «Нужно действие» сразу на «Все», красный счётчик меню считает так же; у менеджера — «Мои и ничьи».
6. Просроченная оплата брони — «Оплата просрочена на N дней», фильтр «Оплата брони» её находит; клиент в архиве в очереди не появляется, пока сам не напишет.
7. На телефоне «Что сделать» — под именем клиента; на компьютере — второй колонкой.
