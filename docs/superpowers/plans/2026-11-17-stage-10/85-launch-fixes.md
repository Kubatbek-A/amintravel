# Этап 10, часть 85 — перед боевым номером: бот не молчит после метки, экстренный стоп отзывает очередь, выключатель AI для Instagram

> Порядок — `docs/superpowers/PROCESS.md`. Вид части решает координатор; автор предлагает «часть с итоговой проверкой»: меняются ход AI и отправка (кто и когда пишет клиенту), добавлен маршрут только для роли `admin` (доступ). Миграции нет.

**Источник.** Владелец скоро подключает бота к боевому номеру WhatsApp и аккаунту Instagram. Координатор разобрал проект и показал владельцу список найденного; владелец 2026-12-10 оставил три пункта («давай делай»):

1. **Бот замолкает после опоздавшего сообщения — и после исчерпанного бюджета.** Сообщение старше `whatsapp.maxReplyAgeMinutes` (30) / `instagram.maxReplyAgeMinutes` (120) ставит диалогу метку `late_message`, а ход AI назначается только при `attention IS NULL` (`AiTurnSchedule.schedule`): новое, вовремя пришедшее сообщение клиента хода не назначает, бот молчит, пока менеджер не ответит или не нажмёт «Вернуть AI». Ветка снятия метки в `#gate` достижима, только если ход уже назначен. Подсказки админки обещают обратное: «Если клиент потом напишет вовремя, AI ответит на оба сообщения», про бюджет — «AI снова ответит после полуночи». То же — метки `ai_budget`, `ai_no_key`, `channel_down`. Сделать, как обещают подсказки: следующее вовремя пришедшее сообщение клиента назначает ход, ход снимает метку, если причины больше нет, иначе оставляет и молчит; ночью без нового сообщения клиента бот не пишет (система не пишет первой). `ai_failed`, `preexisting` и передачи менеджеру — не трогать: там нужен человек.
2. **Экстренный стоп не отзывает ответы в очереди.** Выключение `ai.enabled` («AI отвечает клиентам») перестаёт ставить новые ответы AI в очередь, но уже поставленные (ждут паузы, «печатает», часового лимита, удержаны) уходят: `message.send` `ai.enabled` не проверяет. То же у выключателя номера WhatsApp («AI отвечает на этом номере») и у нового выключателя Instagram.
3. **Отдельного выключателя бота для Instagram нет.** Есть общий `ai.enabled`, выключатель номера WhatsApp и переменная окружения `INSTAGRAM_ALLOWED_USERNAMES` (меняется только перезапуском). Нужен «AI отвечает в Instagram» в карточке Instagram раздела «Каналы» (только `admin`), по умолчанию включён, с тем же смыслом, что у номера WhatsApp.

**Исключено владельцем:** страница `/privacy` — «не нужно»; чистка публичного репозитория — «не надо». **Без решения владельца, не делается:** уведомления менеджерам вне админки, двухфакторный вход.

**Откуда код.** Текст написан сразу с полным кодом по `main` `08f2d6c` (последняя часть в `main` — 84); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (перед началом `git merge --ff-only origin/main` — равна `main` `08f2d6c`), коммит на задачу.

## Что выяснено (код `main` `08f2d6c`)

- `ConversationsStore.#record`: опоздавшее входящее (`late`) хода не назначает (`pace` = null) и ставит `late_message` диалогу режима `ai` без метки; любое другое входящее клиента — `AiTurnSchedule.schedule`, а он пишет `ai_due_at` только при `mode = 'ai' AND attention IS NULL`.
- `AiTurns.#gate`: метка, кроме `late_message`, — `skip: attention`; `late_message` снимается, если последнее входящее не опоздало (`lifts`). Метки `ai_no_key`, `ai_budget`, `channel_down`, `late`, `preexisting` ставит `#skip` через `coalesce` (существующую не перезаписывает). Ход берётся только при назначенном `ai_due_at`; без него задание `ai.reply` — `none`.
- Ответ менеджера (`OutgoingMessages.#handToManager`) — режим `human` и `attention = null`; «Взять», «Закрыть», «Вернуть AI» тоже снимают метку. Значит «менеджер ответил — бот не возвращается» держится режимом `human`.
- `queueReply`: ответ AI при `ai.enabled` = false (из базы, `settings.current(…, tx)`) — `disabled`; прощальный ответ передачи (`handoff`) проходит — «its handoff does». Номер WhatsApp `queueReply` не проверяет.
- `MessageSender.#claim`: ответ AI в диалоге `human` без `handoff_final` — `cancelled` (статус, `heldAt = null`); `ai.enabled` и выключатели не проверяются. Отмена ответа AI (`cancelQueuedAiReplies`) — `cancelled` без причины; причина `stale` — отдельный столбец `cancel_reason` с проверкой `in ('stale')` (новая причина — миграция).
- «Сегодня», источник `ai-idle`: диалог AI без метки, где клиент сказал последним, при выключенном AI — «Ждёт менеджера: AI выключен» (`ai_disabled`). Отменённый ответ AI `last_message_at` не двигает (его двигает только отправка), заметка системы — тоже: такой диалог сам попадает в «Сегодня».
- Выключатель номера (часть 54): `whatsapp_accounts.ai_enabled`, читается из базы в транзакции (`numberAiOff`, `accountAiEnabled`) в записи входящего (новый диалог — `human`, диалог AI — менеджерам с заметкой `number_ai_off`), в `#gate` (`disabled`) и в «Вернуть AI» (`ai_off`).
- Аккаунт Instagram — одна строка `instagram_account` (Zernio), выключателя AI там нет. Настройки (`settings`) пишет `SettingsStore.write` под замком доступа администраторов, с историей.

## Решения автора

1. **Где снимается метка — только в `#gate`.** Запись входящего метку не трогает: `schedule` назначает ход и в диалоге с меткой из `MARKS_THE_CUSTOMER_LIFTS` (`late_message`, `ai_budget`, `ai_no_key`, `channel_down`), а ход снимает её там, где проверена её причина: `late_message` — после проверки возраста последнего входящего (как было), `channel_down` — после проверки аккаунта Instagram, `ai_no_key` — после проверки ключа, `ai_budget` — после проверки бюджета (сутки по Бишкеку). Причина осталась — `#skip` метку не трогает (`coalesce`, `attention_at` прежний). Опоздавшее входящее хода по-прежнему не назначает. Иная причина отказа при такой метке (например, нет ключа при метке бюджета) оставляет прежнюю метку.
2. **«Менеджер ответил или взял диалог — бот не возвращается»** — режимом `human`: `schedule` назначает ход только в режиме `ai`, ничего нового не нужно.
3. **Правка (`afterEdit`) и «Вернуть AI» (`afterReturn`)** идут через тот же `schedule`: правка уже отвеченного сообщения в диалоге с такой меткой тоже назначает ход (ход проверяет причину так же). «Вернуть AI» метку снимает сам.
4. **`handoff_final` при выключенном AI уходит** — так же, как `queueReply` его пропускает («its handoff does»): диалог уже у менеджеров, прощальный ответ говорит клиенту, что ответит менеджер. Одинаково для `ai.enabled`, номера WhatsApp и Instagram.
5. **Что делает `message.send` с ответом AI, если AI выключили после постановки** (`stopAiReplies`, `conversation-modes.ts`): `ai.enabled` выключен — все ещё не отправленные ответы AI диалога, кроме `handoff_final`, — `cancelled` (как при «Взять»), диалог остаётся в режиме `ai`, заметка системы «AI выключен («AI отвечает клиентам») — его ответ клиенту не отправлен. Ответьте клиенту сами.»; в «Сегодня» диалог — «Ждёт менеджера: AI выключен» (существующий `ai_disabled` источника `ai-idle`, новой метки нет). Выключен номер или Instagram — диалог уходит менеджерам (`handToManagers`, отменяя ответы AI) с заметкой `number_ai_off` / `instagram_ai_off`, как при следующем сообщении клиента. Причина отмены в `cancel_reason` не пишется (это миграция) — подпись отменённого сообщения в админке стала нейтральной: «Отменено, клиенту не отправлено».
6. **`ai.enabled` в `message.send`** читается из базы (`SettingsService.current(…, tx)`, как в `queueReply`) — необязательная зависимость `MessageSender` (в приложении она есть всегда; тесты этапа 3, собирающие `MessageSender` руками, её не передают — проверка не делается).
7. **Где хранится выключатель Instagram — настройка `instagram.aiEnabled`** (`switchSetting('instagram', true)`), без миграции. Читается из базы без кэша, в транзакции (`storedSetting`, `apps/api/src/settings/stored-setting.ts`) — запись входящего, `#gate`, «Вернуть AI», `queueReply`, `message.send`. Все проверки «AI выключен в канале» — одна функция `channelAiOff` / `inboundAiOff` (`apps/api/src/conversations/channel-ai.ts`), `numberAiOff` убрана. Пишется маршрутом `PATCH /api/channels/instagram` (`@Roles('admin')`, `SettingsStore.write` — под замком доступа, с историей) и видна также в «Настройки» → Instagram. `INSTAGRAM_ALLOWED_USERNAMES` не трогается.
8. **Новый диалог в выключенном канале** (номер WhatsApp или Instagram) получает ту же заметку, что и диалог AI, ушедший менеджерам: менеджер видит, почему бот молчит. Заметка — один раз, при создании диалога.
9. **`queueReply`** ответ AI (не `handoff`) в выключенном канале — `disabled`, как при `ai.enabled` = false.
10. **Тексты админки**: подсказки опоздавшего сообщения, бюджета, ключа и Instagram, оповещения бюджета, «Вернуть AI» нельзя, `ai.enabled`, выключатель номера — описывают итоговое поведение.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), тесты затронутых файлов. В конце части — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`; интеграционные затронутых файлов и `e2e-smoke.sh` — на временном PostgreSQL 16.
2. Миграций нет. Сценарии `ai-eval` и правила модели не меняются. `INSTAGRAM_ALLOWED_USERNAMES` не трогается.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/85-launch-fixes.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Метка не держит следующее сообщение клиента — `late_message`, `ai_budget`, `ai_no_key`, `channel_down`

**Files:**
- Modify: `apps/api/src/conversations/ai-turn-schedule.ts`, `apps/api/src/ai/ai-turns.ts`, `apps/api/src/conversations/conversations-store.ts`
- Tests: `apps/api/test/ai-turn-schedule.int-spec.ts`, `apps/api/test/ai-turns-instagram-down.int-spec.ts`, `apps/api/test/ai-replies.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/test/ai-turn-schedule.int-spec.ts`

Было:

```ts
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
```

Стало:

```ts
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
```

#### Правка `apps/api/test/ai-turn-schedule.int-spec.ts`

Было:

```ts
import { conversations, customers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
```

Стало:

```ts
import {
  conversations,
  customers,
  managers,
  messages,
  whatsappContacts,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE, MESSAGE_SEND_QUEUE } from '../src/queue/queues.js';
```

#### Правка `apps/api/test/ai-turn-schedule.int-spec.ts`

Было:

```ts
  it("starts no turn in a manager's conversation, one marked for a manager, or for a late message", async () => {
    const human = numberOf();
    const marked = numberOf();
    const late = numberOf();

    const preexisting = await record(storeFor(human), fromNumber(human, { preexisting: true }));
    const first = await record(storeFor(marked), fromNumber(marked));
    await turnTaken(first.conversationId);
    await db
      .update(conversations)
      .set({ attention: 'late_message', attentionAt: new Date() })
      .where(eq(conversations.id, first.conversationId));
    await record(storeFor(marked), fromNumber(marked, { text: 'Алло?' }));
    const old = await record(storeFor(late), fromNumber(late, { late: true }));

    for (const conversationId of [
      preexisting.conversationId,
      first.conversationId,
      old.conversationId,
    ]) {
      expect(await conversationOf(conversationId)).toMatchObject({ aiDueAt: null });
      expect(await jobsOf(conversationId)).toEqual([]);
    }
    expect(await conversationOf(old.conversationId)).toMatchObject({ attention: 'late_message' });
  });
```

Стало:

```ts
  it("starts no turn in a manager's conversation, or for a late message: it marks the conversation", async () => {
    const human = numberOf();
    const late = numberOf();

    const preexisting = await record(storeFor(human), fromNumber(human, { preexisting: true }));
    const old = await record(storeFor(late), fromNumber(late, { late: true }));

    for (const conversationId of [preexisting.conversationId, old.conversationId]) {
      expect(await conversationOf(conversationId)).toMatchObject({ aiDueAt: null });
      expect(await jobsOf(conversationId)).toEqual([]);
    }
    expect(await conversationOf(old.conversationId)).toMatchObject({ attention: 'late_message' });
  });

  it('starts the turn for the next message after a late one, the daily limit, no key or Instagram down — not after a mark a manager must answer (stage 10, part 85)', async () => {
    const outcomes: [string, boolean][] = [];
    for (const attention of [
      'late_message',
      'ai_budget',
      'ai_no_key',
      'channel_down',
      'preexisting',
      'ai_failed',
    ] as const) {
      const phone = numberOf();
      const first = await record(storeFor(phone), fromNumber(phone));
      await turnTaken(first.conversationId);
      await db
        .update(conversations)
        .set({ attention, attentionAt: new Date() })
        .where(eq(conversations.id, first.conversationId));

      await record(storeFor(phone), fromNumber(phone, { text: 'Алло?' }));

      const conversation = await conversationOf(first.conversationId);
      const jobs = await jobsOf(first.conversationId);
      outcomes.push([attention, conversation.aiDueAt !== null && jobs.length === 1]);
      // The message sets the turn; the turn lifts the mark, not the message.
      expect(conversation.attention).toBe(attention);
    }
    expect(outcomes).toEqual([
      ['late_message', true],
      ['ai_budget', true],
      ['ai_no_key', true],
      ['channel_down', true],
      ['preexisting', false],
      ['ai_failed', false],
    ]);
  });
```

#### Правка `apps/api/test/ai-turn-schedule.int-spec.ts`

Было:

```ts
  /**
   * «Вернуть AI» (stage 10, part 14): the conversation a manager held goes back to the AI with the
```

Стало:

```ts
  /**
   * The customer's next message after a mark for a manager (stage 10, part 85 — the owner,
   * 2026-12-10: the bot went silent after a message that came late, and after the daily limit,
   * until a manager acted): a mark the message lifts (MARKS_THE_CUSTOMER_LIFTS) does not hold the
   * turn back; the turn lifts it once its cause is gone and keeps it where not.
   */
  describe('the customer’s next message after a mark (stage 10, part 85)', () => {
    const CONDITIONS: TakeConditions = {
      enabled: true,
      keyed: true,
      dailyBudgetUsd: 100,
      maxReplyAgeMinutes: 30,
    };
    const listed: string[] = [];
    let manager: string | undefined;

    /** A number of the allow-list, not preexisting: its turn is decided at once. */
    const listedNumber = async () => {
      const phone = numberOf();
      listed.push(phone);
      await db.insert(whatsappContacts).values({ number: phone, preexisting: false });
      return phone;
    };
    const turnsFor = (phone: string) =>
      new AiTurns(pool, allowListOf([phone]), queue, new AiRunLog(db));
    /** The job of the turn, as it comes when the turn is due; `none` while nothing is due. */
    const takeDue = async (turns: AiTurns, conversationId: string, conditions = CONDITIONS) => {
      const { aiDueAt } = await conversationOf(conversationId);
      const at = aiDueAt === null ? new Date() : new Date(aiDueAt.getTime() + 100);
      return turns.take(conversationId, conditions, at);
    };
    const managerId = async () => {
      if (manager !== undefined) return manager;
      const [row] = await db
        .insert(managers)
        .values({
          username: `turn-schedule-${randomUUID().slice(0, 13)}`,
          name: 'Айгуль',
          passwordHash: 'scrypt$placeholder',
          role: 'manager',
        })
        .returning({ id: managers.id });
      manager = row!.id;
      return manager;
    };
    const lateMessage = (phone: string) =>
      fromNumber(phone, {
        text: 'Есть туры в Дубай на май?',
        late: true,
        occurredAt: new Date(Date.now() - 40 * 60_000),
      });

    afterEach(async () => {
      if (listed.length > 0) {
        await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, listed));
        listed.length = 0;
      }
      if (created.size > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = ${MESSAGE_SEND_QUEUE} AND data ->> 'messageId' IN (SELECT m.id::text FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.customer_id IN ${[...created]})`,
        );
      }
    });

    afterAll(async () => {
      if (manager !== undefined) await db.delete(managers).where(eq(managers.id, manager));
    });

    it('answers the message in time after a late one: the mark lifted, one turn for both', async () => {
      const phone = await listedNumber();
      const turns = turnsFor(phone);
      const store = storeFor(phone);
      const late = await record(store, lateMessage(phone));
      expect(await conversationOf(late.conversationId)).toMatchObject({
        attention: 'late_message',
        aiDueAt: null,
      });
      expect(await takeDue(turns, late.conversationId)).toEqual({ kind: 'none' });

      await record(store, fromNumber(phone, { text: 'Алло, вы тут?' }));

      expect(await jobsOf(late.conversationId)).toHaveLength(1);
      expect(await takeDue(turns, late.conversationId)).toMatchObject({ kind: 'taken' });
      // One turn reads both messages: nothing else is due.
      expect(await conversationOf(late.conversationId)).toMatchObject({
        attention: null,
        attentionAt: null,
        aiDueAt: null,
      });
    });

    it('starts no turn after a late message once a manager answered: the conversation is the manager’s', async () => {
      const phone = await listedNumber();
      const store = storeFor(phone);
      const late = await record(store, lateMessage(phone));
      const answered = await new OutgoingMessages(
        pool,
        allowListOf([phone]),
        queue,
        settingsStub(ON),
      ).queueReply({
        conversationId: late.conversationId,
        author: 'manager',
        managerId: await managerId(),
        text: 'Здравствуйте! Подбираю варианты.',
      });
      expect(answered.outcome).toBe('queued');

      await record(store, fromNumber(phone, { text: 'Спасибо, жду' }));

      expect(await conversationOf(late.conversationId)).toMatchObject({
        mode: 'human',
        attention: null,
        aiDueAt: null,
      });
      expect(await jobsOf(late.conversationId)).toEqual([]);
      expect(await takeDue(turnsFor(phone), late.conversationId)).toEqual({ kind: 'none' });
    });

    it('keeps the mark of the daily limit while it is spent, never writes first, and answers the next message once it is free', async () => {
      const phone = await listedNumber();
      const turns = turnsFor(phone);
      const store = storeFor(phone);
      const spent = { ...CONDITIONS, dailyBudgetUsd: 0 };
      const first = await record(store, fromNumber(phone));
      expect(await takeDue(turns, first.conversationId, spent)).toEqual({
        kind: 'skipped',
        reason: 'budget',
      });
      const marked = await conversationOf(first.conversationId);
      expect(marked).toMatchObject({ attention: 'ai_budget', aiDueAt: null });

      // The customer writes on while the limit is still spent: the turn comes, finds it spent and
      // leaves the mark as it was.
      await record(store, fromNumber(phone, { text: 'Ау?' }));
      expect(await takeDue(turns, first.conversationId, spent)).toEqual({
        kind: 'skipped',
        reason: 'budget',
      });
      expect(await conversationOf(first.conversationId)).toMatchObject({
        attention: 'ai_budget',
        attentionAt: marked.attentionAt,
        aiDueAt: null,
      });
      // The limit is free again (the next day by Bishkek): nothing comes until the customer writes.
      expect(await takeDue(turns, first.conversationId)).toEqual({ kind: 'none' });

      await record(store, fromNumber(phone, { text: 'Добрый день, ещё актуально?' }));

      expect(await takeDue(turns, first.conversationId)).toMatchObject({ kind: 'taken' });
      expect(await conversationOf(first.conversationId)).toMatchObject({
        attention: null,
        attentionAt: null,
      });
    });

    it('keeps the mark of no key while the key is missing, and answers the next message once it is there', async () => {
      const phone = await listedNumber();
      const turns = turnsFor(phone);
      const store = storeFor(phone);
      const keyless = { ...CONDITIONS, keyed: false };
      const first = await record(store, fromNumber(phone));
      expect(await takeDue(turns, first.conversationId, keyless)).toEqual({
        kind: 'skipped',
        reason: 'no_key',
      });
      const marked = await conversationOf(first.conversationId);

      await record(store, fromNumber(phone, { text: 'Ау?' }));
      expect(await takeDue(turns, first.conversationId, keyless)).toEqual({
        kind: 'skipped',
        reason: 'no_key',
      });
      expect(await conversationOf(first.conversationId)).toMatchObject({
        attention: 'ai_no_key',
        attentionAt: marked.attentionAt,
      });

      await record(store, fromNumber(phone, { text: 'Есть кто?' }));

      expect(await takeDue(turns, first.conversationId)).toMatchObject({ kind: 'taken' });
      expect(await conversationOf(first.conversationId)).toMatchObject({ attention: null });
    });

    it('leaves a mark a manager must answer: the AI failed, a contact from before the connection', async () => {
      for (const attention of ['ai_failed', 'preexisting'] as const) {
        const phone = await listedNumber();
        const store = storeFor(phone);
        const first = await record(store, fromNumber(phone));
        await db
          .update(conversations)
          .set({ attention, attentionAt: new Date() })
          .where(eq(conversations.id, first.conversationId));

        // The turn due before the mark finds it; the next message sets none.
        expect(await takeDue(turnsFor(phone), first.conversationId)).toEqual({
          kind: 'skipped',
          reason: 'attention',
        });
        await record(store, fromNumber(phone, { text: 'Алло?' }));

        expect(await conversationOf(first.conversationId)).toMatchObject({
          attention,
          aiDueAt: null,
        });
      }
    });
  });

  /**
   * «Вернуть AI» (stage 10, part 14): the conversation a manager held goes back to the AI with the
```

#### Правка `apps/api/test/ai-turns-instagram-down.int-spec.ts`

Было:

```ts
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
```

Стало:

```ts
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy, type ContactIdentity } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
```

#### Правка `apps/api/test/ai-turns-instagram-down.int-spec.ts`

Было:

```ts
import { SettingsService } from '../src/settings/settings.service.js';

const CONDITIONS: TakeConditions = {
```

Стало:

```ts
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub } from './support/worker-test-module.js';

const CONDITIONS: TakeConditions = {
```

#### Правка `apps/api/test/ai-turns-instagram-down.int-spec.ts`

Было:

```ts
  let turns: AiTurns;
  let store: ConversationsStore;
  const created = new Set<string>();
```

Стало:

```ts
  let turns: AiTurns;
  let store: ConversationsStore;
  /** The store with the AI's turns: the customer's message sets the turn, due at once. */
  let scheduled: ConversationsStore;
  const created = new Set<string>();
```

#### Правка `apps/api/test/ai-turns-instagram-down.int-spec.ts`

Было:

```ts
    turns = new AiTurns(
      pool,
      policy,
      new QueueService(createBoss({ pool, role: 'web' })),
      new AiRunLog(db),
    );
    store = new ConversationsStore(pool, policy);
  });
```

Стало:

```ts
    const queue = new QueueService(createBoss({ pool, role: 'web' }));
    turns = new AiTurns(pool, policy, queue, new AiRunLog(db));
    store = new ConversationsStore(pool, policy);
    scheduled = new ConversationsStore(
      pool,
      policy,
      new AiTurnSchedule(
        settingsStub({
          'ai.enabled': true,
          'pace.silenceSeconds': 0,
          'pace.seriesSilenceSeconds': 0,
        }),
        queue,
        pool,
      ),
    );
  });
```

#### Правка `apps/api/test/ai-turns-instagram-down.int-spec.ts`

Было:

```ts
  it('answers Instagram as before while its account works', async () => {
```

Стало:

```ts
  it('answers the customer’s next message once the account works again, the mark lifted (stage 10, part 85)', async () => {
    const identities: ContactIdentity[] = [
      { kind: 'instagram', externalId: `zernio:conv-${randomUUID()}` },
      { kind: 'instagram_username', externalId: `client.${randomUUID().slice(0, 8)}` },
    ];
    const write = async (text: string) => {
      const outcome = await scheduled.recordInbound({
        channel: 'instagram',
        identities,
        externalId: `test-ig-down-${randomUUID()}`,
        type: 'text',
        text,
        occurredAt: new Date(),
      });
      if (outcome.outcome === 'refused') throw new Error('refused');
      created.add(outcome.customerId);
      return outcome.conversationId;
    };
    const conversationOf = async (id: string) =>
      (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
    const takeDue = async (id: string, down: boolean) => {
      const { aiDueAt } = await conversationOf(id);
      return turns.take(
        id,
        { ...CONDITIONS, instagramUnavailable: down },
        new Date((aiDueAt ?? new Date()).getTime() + 100),
      );
    };
    const conversationId = await write('Нужен тур в Анталью');
    expect(await takeDue(conversationId, true)).toEqual({
      kind: 'skipped',
      reason: 'channel_down',
    });
    const marked = await conversationOf(conversationId);

    // Still down at the next message: the mark stays as it was.
    await write('Алло?');
    expect(await takeDue(conversationId, true)).toEqual({
      kind: 'skipped',
      reason: 'channel_down',
    });
    expect(await conversationOf(conversationId)).toMatchObject({
      attention: 'channel_down',
      attentionAt: marked.attentionAt,
    });

    await write('Вы на связи?');

    expect(await takeDue(conversationId, false)).toMatchObject({ kind: 'taken' });
    expect(await conversationOf(conversationId)).toMatchObject({ attention: null });
  });

  it('answers Instagram as before while its account works', async () => {
```

#### Правка `apps/api/test/ai-replies.int-spec.ts`

Было:

```ts
  it('queues the list of the offers of the pass before its reply, the run pointing to the reply (stage 6, part 5g; stage 10, part 55)', async () => {
```

Стало:

```ts
  it('answers the message in time after a late one with one reply, the mark lifted (stage 10, part 85)', async () => {
    const phone = numberOf();
    listed.push(phone);
    await db.insert(whatsappContacts).values({ number: phone, preexisting: false });
    const late = await new ConversationsStore(
      pool,
      allowList(),
      new AiTurnSchedule(settingsStub(SETTINGS), queue, pool),
    ).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-ai-replies-${randomUUID()}`,
      type: 'text',
      text: 'Есть туры в Дубай на май?',
      occurredAt: new Date(Date.now() - 40 * 60_000),
      late: true,
    });
    if (late.outcome === 'refused') throw new Error('refused');
    created.add(late.customerId);
    expect(await replies.reply(late.conversationId)).toEqual({ outcome: 'none' });
    expect(await conversationOf(late.conversationId)).toMatchObject({
      attention: 'late_message',
    });

    await write(phone, 'Алло, вы тут?');

    expect(await replies.reply(late.conversationId)).toEqual({ outcome: 'queued' });
    expect(calls).toBe(1);
    expect(await aiMessagesOf(late.conversationId)).toHaveLength(1);
    expect(await conversationOf(late.conversationId)).toMatchObject({
      attention: null,
      aiDueAt: null,
    });
    expect(await replies.reply(late.conversationId)).toEqual({ outcome: 'none' });
  });

  it('queues the list of the offers of the pass before its reply, the run pointing to the reply (stage 6, part 5g; stage 10, part 55)', async () => {
```

- [ ] **Step 2: Тесты падают** (на временном PostgreSQL 16)

```bash
pnpm exec vitest run --project 'api (integration)' apps/api/test/ai-turn-schedule.int-spec.ts apps/api/test/ai-turns-instagram-down.int-spec.ts apps/api/test/ai-replies.int-spec.ts
```

- [ ] **Step 3: Код**

#### Правка `apps/api/src/conversations/ai-turn-schedule.ts`

Было:

```ts
import { and, desc, eq, isNull, ne, notInArray, sql } from 'drizzle-orm';
```

Стало:

```ts
import { and, desc, eq, inArray, isNull, ne, notInArray, or, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/conversations/ai-turn-schedule.ts`

Было:

```ts
  aiTurns,
  type Channel,
  conversations,
  type MessageAuthor,
```

Стало:

```ts
  aiTurns,
  type Channel,
  type ConversationAttention,
  conversations,
  type MessageAuthor,
```

#### Правка `apps/api/src/conversations/ai-turn-schedule.ts`

Было:

```ts
  notInArray(messages.status, ['cancelled', 'failed']),
);
```

Стало:

```ts
  notInArray(messages.status, ['cancelled', 'failed']),
);

/**
 * The marks for a manager the customer's next message does not wait out (stage 10, part 85 — the
 * owner, 2026-12-10: the bot went silent after a message that came late, and after the daily
 * limit, until a manager acted): a message that came late (stage 9, part 3), the daily limit
 * spent, no key of the model, Instagram's account down. The customer's new message sets the turn
 * as in a conversation without a mark; the turn lifts the mark once its cause is gone and keeps it
 * where not (AiTurns). Every other mark — a contact from before the connection, the AI failed —
 * waits for a manager. A message that came late sets no turn (ConversationsStore).
 */
export const MARKS_THE_CUSTOMER_LIFTS: readonly ConversationAttention[] = [
  'late_message',
  'ai_budget',
  'ai_no_key',
  'channel_down',
];
```

#### Правка `apps/api/src/conversations/ai-turn-schedule.ts`

Было:

```ts
   * Sets when the turn is due and queues its job, in the caller's transaction (after the
   * conversation's row is locked). The due time; null when the conversation is not the AI's or
   * waits for a manager — nothing is written then. `text` — of the customer's new message: after a
```

Стало:

```ts
   * Sets when the turn is due and queues its job, in the caller's transaction (after the
   * conversation's row is locked). The due time; null when the conversation is not the AI's or
   * waits for a manager (a mark not in MARKS_THE_CUSTOMER_LIFTS, stage 10, part 85) — nothing is
   * written then. `text` — of the customer's new message: after a
```

#### Правка `apps/api/src/conversations/ai-turn-schedule.ts`

Было:

```ts
          eq(conversations.mode, 'ai'),
          isNull(conversations.attention),
        ),
      )
      .returning({ dueAt: conversations.aiDueAt });
```

Стало:

```ts
          eq(conversations.mode, 'ai'),
          or(
            isNull(conversations.attention),
            inArray(conversations.attention, [...MARKS_THE_CUSTOMER_LIFTS]),
          ),
        ),
      )
      .returning({ dueAt: conversations.aiDueAt });
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
import { numberAiOff } from '../channels/whatsapp/whatsapp-accounts.js';
import { ContactPolicy, ruleAddresses } from '../conversations/contact-policy.js';
```

Стало:

```ts
import { numberAiOff } from '../channels/whatsapp/whatsapp-accounts.js';
import { MARKS_THE_CUSTOMER_LIFTS } from '../conversations/ai-turn-schedule.js';
import { ContactPolicy, ruleAddresses } from '../conversations/contact-policy.js';
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
    // A mark of a message that came late is lifted by one the customer wrote in time after it
    // (stage 9, part 3): the turn reads both and answers once. Any other mark waits for a manager.
    const lifts = conversation.attention === 'late_message';
    if (conversation.attention !== null && !lifts) return { kind: 'skip', reason: 'attention' };
```

Стало:

```ts
    // A mark the customer's next message lifts (MARKS_THE_CUSTOMER_LIFTS: stage 9, part 3 — a
    // message that came late; stage 10, part 85 — the daily limit, no key, Instagram down): the
    // turn goes on and lifts it where its cause is checked and gone (#lift); where not, the skip
    // leaves it as it was (`coalesce`). Any other mark waits for a manager.
    const mark = conversation.attention;
    const lifts = mark !== null && MARKS_THE_CUSTOMER_LIFTS.includes(mark);
    if (mark !== null && !lifts) return { kind: 'skip', reason: 'attention' };
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
    if (now.getTime() > lateAt) {
      return { kind: 'skip', reason: lifts ? 'attention' : 'late' };
    }
    if (lifts) {
      await tx
        .update(conversations)
        .set({ attention: null, attentionAt: null })
        .where(eq(conversations.id, conversationId));
    }
```

Стало:

```ts
    if (now.getTime() > lateAt) {
      return { kind: 'skip', reason: lifts ? 'attention' : 'late' };
    }
    // The customer wrote in time after the message that came late: the turn reads both, answers once.
    if (mark === 'late_message') await this.#lift(tx, conversationId, mark);
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
    if (conversation.channel === 'instagram' && conditions.instagramUnavailable === true) {
      return { kind: 'skip', reason: 'channel_down' };
    }
    if (!conditions.keyed) return { kind: 'skip', reason: 'no_key' };
    // One reader of the spending at a time — the takes and the transcriptions (stage 5, part 4): two
    // never both find the last cents free. The turns and the transcriptions spend one limit.
    await lockDailyBudget(tx);
    if ((await spentSince(tx, bishkekDayStart(now))) >= conditions.dailyBudgetUsd) {
      return { kind: 'skip', reason: 'budget' };
    }
    return { kind: 'go', numbers };
  }
```

Стало:

```ts
    if (conversation.channel === 'instagram' && conditions.instagramUnavailable === true) {
      return { kind: 'skip', reason: 'channel_down' };
    }
    if (mark === 'channel_down') await this.#lift(tx, conversationId, mark);
    if (!conditions.keyed) return { kind: 'skip', reason: 'no_key' };
    if (mark === 'ai_no_key') await this.#lift(tx, conversationId, mark);
    // One reader of the spending at a time — the takes and the transcriptions (stage 5, part 4): two
    // never both find the last cents free. The turns and the transcriptions spend one limit.
    await lockDailyBudget(tx);
    if ((await spentSince(tx, bishkekDayStart(now))) >= conditions.dailyBudgetUsd) {
      return { kind: 'skip', reason: 'budget' };
    }
    // The limit of today (by Bishkek) is free: the limit of the day it was spent is over.
    if (mark === 'ai_budget') await this.#lift(tx, conversationId, mark);
    return { kind: 'go', numbers };
  }

  /**
   * The cause of a mark the customer's message lifts (MARKS_THE_CUSTOMER_LIFTS) is gone: the
   * conversation no longer waits for a manager. In the take's transaction.
   */
  async #lift(tx: Tx, conversationId: string, mark: ConversationAttention): Promise<void> {
    await tx
      .update(conversations)
      .set({ attention: null, attentionAt: null })
      .where(and(eq(conversations.id, conversationId), eq(conversations.attention, mark)));
  }
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
   * The message came too late for the AI to answer it (older than `whatsapp.maxReplyAgeMinutes`
   * when it is stored: the reconcile found it after an outage). A conversation the AI answers is
   * marked for a manager (`attention`); the AI answers none of its messages until a manager acts.
   */
```

Стало:

```ts
   * The message came too late for the AI to answer it (older than `whatsapp.maxReplyAgeMinutes`
   * when it is stored: the reconcile found it after an outage). A conversation the AI answers is
   * marked for a manager (`attention`) and no turn is set; the customer's next message in time
   * sets one, which answers both (stage 10, part 85: MARKS_THE_CUSTOMER_LIFTS), unless a manager
   * answered or took the conversation meanwhile.
   */
```

Затем — типы и тесты задачи:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run --project 'api (integration)' apps/api/test/ai-turn-schedule.int-spec.ts apps/api/test/ai-turns-instagram-down.int-spec.ts apps/api/test/ai-replies.int-spec.ts apps/api/test/late-messages.int-spec.ts apps/api/test/ai-turns.int-spec.ts apps/api/test/ai-turn.int-spec.ts
```

- [ ] **Step 4: Коммит**

```bash
git add apps/api
git commit -m "fix(ai): stage 10, part 85 — the customer's next message is answered after a late one, the daily limit, no key or Instagram down"
```

### Task 2: Выключатель «AI отвечает в Instagram» — настройка, запись входящего, ход, «Вернуть AI», очередь, маршрут

**Files:**
- Create: `apps/api/src/settings/stored-setting.ts`, `apps/api/src/conversations/channel-ai.ts`, `apps/api/test/instagram-ai-switch.int-spec.ts`
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/channels.ts`, `apps/api/src/channels/whatsapp/whatsapp-accounts.ts`, `apps/api/src/conversations/conversations-store.ts`, `apps/api/src/ai/ai-turns.ts`, `apps/api/src/conversations/conversation-modes.ts`, `apps/api/src/channels/outgoing-messages.ts`, `apps/api/src/conversations/system-notes.ts`, `apps/api/src/channels/instagram/instagram-channel-admin.ts`, `apps/api/src/channels/instagram/instagram-channel.controller.ts`, `apps/admin/src/i18n/ru.ts`
- Tests: `packages/contracts/src/settings.spec.ts`, `apps/api/test/instagram-channel-api.int-spec.ts`, `apps/admin/src/pages/channels-instagram.spec.tsx`, `apps/admin/src/pages/channels-page.spec.tsx`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'instagram.maxReplyAgeMinutes': 120,
```

Стало:

```ts
      'instagram.aiEnabled': true,
      'instagram.maxReplyAgeMinutes': 120,
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'instagram.maxReplyAgeMinutes': { kind: 'integer', min: 5, max: 1440, unit: 'minutes' },
```

Стало:

```ts
      'instagram.aiEnabled': { kind: 'switch' },
      'instagram.maxReplyAgeMinutes': { kind: 'integer', min: 5, max: 1440, unit: 'minutes' },
```

#### Файл `apps/api/test/instagram-ai-switch.int-spec.ts`

```ts
import { randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy, type ContactIdentity } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import {
  ConversationsStore,
  type InboundMessage,
} from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, messages, settings } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE, MESSAGE_SEND_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub, type TestSettings } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9956${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
/** The AI on, its turn due at once. */
const ON: TestSettings = {
  'ai.enabled': true,
  'pace.silenceSeconds': 0,
  'pace.seriesSilenceSeconds': 0,
};
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
  instagramMaxReplyAgeMinutes: 120,
};
const NOTE = 'AI не отвечает в Instagram — диалог передан менеджерам.';

/**
 * «AI отвечает в Instagram» off in «Каналы» (stage 10, part 85 — the owner, 2026-12-10: the AI of
 * Instagram alone could not be stopped), as «AI отвечает на этом номере» of WhatsApp (part 54): a
 * new conversation of Instagram is the managers', one of the AI goes to them at the customer's
 * next message, with a note; no turn starts, «Вернуть AI» is refused, the AI's reply is not
 * queued. WhatsApp is not touched. The setting `instagram.aiEnabled` is read as stored.
 */
describe('«AI отвечает в Instagram» (stage 10, part 85)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let store: ConversationsStore;
  let turns: AiTurns;
  let modes: ConversationModes;
  let outgoing: OutgoingMessages;
  const phones: string[] = [];
  const created = new Set<string>();

  const switchInstagram = async (on: boolean) => {
    await db
      .insert(settings)
      .values({ key: 'instagram.aiEnabled', value: on })
      .onConflictDoUpdate({ target: settings.key, set: { value: on } });
  };
  const someone = (): ContactIdentity[] => [
    { kind: 'instagram', externalId: `zernio:conv-${randomUUID()}` },
    { kind: 'instagram_username', externalId: `client.${randomUUID().slice(0, 8)}` },
  ];
  const fromInstagram = (identities: ContactIdentity[], text: string): InboundMessage => ({
    channel: 'instagram',
    identities,
    externalId: `test-ig-ai-${randomUUID()}`,
    type: 'text',
    text,
    occurredAt: new Date(),
  });
  const write = async (message: InboundMessage) => {
    const outcome = await store.recordInbound(message);
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const notesOf = async (id: string) =>
    (
      await db
        .select({ text: messages.text })
        .from(messages)
        .where(and(eq(messages.conversationId, id), eq(messages.author, 'system')))
    ).map((row) => row.text);
  const jobsOf = async (id: string) =>
    (
      await pool.query<{ state: string }>(
        'SELECT state FROM pgboss.job WHERE name = $1 AND singleton_key = $2',
        [AI_REPLY_QUEUE, id],
      )
    ).rows;
  const takeDue = async (id: string) => {
    const { aiDueAt } = await conversationOf(id);
    return turns.take(id, CONDITIONS, new Date((aiDueAt ?? new Date()).getTime() + 100));
  };

  beforeAll(() => {
    const config = loadConfig({
      DATABASE_URL: inject('databaseUrl'),
      ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
      ZERNIO_WEBHOOK_SECRET: 'whsec-0123456789abcdef',
      INSTAGRAM_ALLOWED_USERNAMES: '*',
    });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    const policy = new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: phones }]) },
        { warn: () => undefined },
      ),
      config,
    );
    const schedule = new AiTurnSchedule(settingsStub(ON), queue, pool);
    store = new ConversationsStore(pool, policy, schedule);
    turns = new AiTurns(pool, policy, queue, new AiRunLog(db));
    modes = new ConversationModes(pool, schedule);
    outgoing = new OutgoingMessages(pool, policy, queue, settingsStub(ON));
  });

  afterEach(async () => {
    await db.delete(settings).where(eq(settings.key, 'instagram.aiEnabled'));
    phones.length = 0;
    if (created.size === 0) return;
    const ofTest = sql`(SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN ${ofTest}`,
    );
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${MESSAGE_SEND_QUEUE} AND data ->> 'messageId' IN (SELECT m.id::text FROM messages m WHERE m.conversation_id::text IN ${ofTest})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('starts a new conversation of Instagram with the managers while it is off, with a note once; WhatsApp answers as before', async () => {
    await switchInstagram(false);
    const who = someone();

    const instagram = await write(fromInstagram(who, 'Нужен тур в Дубай'));
    await write(fromInstagram(who, 'На двоих, в мае'));

    expect(await conversationOf(instagram)).toMatchObject({ mode: 'human', aiDueAt: null });
    expect(await jobsOf(instagram)).toEqual([]);
    expect(await notesOf(instagram)).toEqual([NOTE]);
    const phone = numberOf();
    phones.push(phone);
    const whatsapp = await write({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-ig-ai-${randomUUID()}`,
      type: 'text',
      text: 'Нужен тур в Анталью',
      occurredAt: new Date(),
    });
    expect(await conversationOf(whatsapp)).toMatchObject({ mode: 'ai', attention: null });
    expect((await conversationOf(whatsapp)).aiDueAt).not.toBeNull();
    expect(await jobsOf(whatsapp)).toHaveLength(1);
  });

  it('hands a conversation of the AI to the managers at the customer’s next message; the turn due does not start', async () => {
    const who = someone();
    const conversationId = await write(fromInstagram(who, 'Здравствуйте'));
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'ai' });

    await switchInstagram(false);

    expect(await takeDue(conversationId)).toEqual({ kind: 'skipped', reason: 'disabled' });
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'ai', attention: null });
    await write(fromInstagram(who, 'Алло?'));
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'human', aiDueAt: null });
    expect(await notesOf(conversationId)).toEqual([NOTE]);
  });

  it('refuses «Вернуть AI» while it is off; on again, the conversation stays the managers’ until «Вернуть AI»', async () => {
    await switchInstagram(false);
    const who = someone();
    const conversationId = await write(fromInstagram(who, 'Нужен тур'));

    expect(await modes.returnToAi(conversationId)).toBe('ai_off');

    await switchInstagram(true);
    await write(fromInstagram(who, 'Есть кто?'));
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'human', aiDueAt: null });
    expect(await modes.returnToAi(conversationId)).toBe('changed');
    const returned = await conversationOf(conversationId);
    expect(returned.mode).toBe('ai');
    expect(returned.aiDueAt).not.toBeNull();
  });

  it('does not queue a reply of the AI while it is off, but its last reply before a manager', async () => {
    const conversationId = await write(fromInstagram(someone(), 'Нужен тур'));
    await switchInstagram(false);

    expect(
      await outgoing.queueReply({ conversationId, author: 'ai', text: 'Подберу варианты' }),
    ).toEqual({ outcome: 'disabled' });
    expect(
      await outgoing.queueReply({
        conversationId,
        author: 'ai',
        text: 'Передаю ваш вопрос менеджеру',
        handoff: { reason: 'ai_failed' },
      }),
    ).toMatchObject({ outcome: 'queued' });
  });
});
```

#### Правка `apps/api/test/instagram-channel-api.int-spec.ts`

Было:

```ts
import {
  customerIdentities,
  customers,
  instagramAccount,
  instagramConnectMarks,
} from '../src/db/schema.js';
```

Стало:

```ts
import {
  customerIdentities,
  customers,
  instagramAccount,
  instagramConnectMarks,
  settings,
  settingsHistory,
} from '../src/db/schema.js';
```

#### Правка `apps/api/test/instagram-channel-api.int-spec.ts`

Было:

```ts
  const call = (method: 'GET' | 'POST', url: string, cookie?: string, payload?: unknown) =>
```

Стало:

```ts
  const call = (
    method: 'GET' | 'POST' | 'PATCH',
    url: string,
    cookie?: string,
    payload?: unknown,
  ) =>
```

#### Правка `apps/api/test/instagram-channel-api.int-spec.ts`

Было:

```ts
      ['POST', '/disconnect'],
    ] as const) {
```

Стало:

```ts
      ['POST', '/disconnect'],
      ['PATCH', ''],
    ] as const) {
```

#### Правка `apps/api/test/instagram-channel-api.int-spec.ts`

Было:

```ts
    expect(shown).toEqual({
      configured: true,
      state: 'working',
      username: 'agency.kg',
      connectedAt: shown.connectedAt,
      connectedBy: null,
      reason: null,
    });
```

Стало:

```ts
    expect(shown).toEqual({
      configured: true,
      state: 'working',
      username: 'agency.kg',
      connectedAt: shown.connectedAt,
      connectedBy: null,
      reason: null,
      aiEnabled: true,
    });
```

#### Правка `apps/api/test/instagram-channel-api.int-spec.ts`

Было:

```ts
  it('keeps who the account is before disconnecting it: a next one is told apart by that', async () => {
```

Стало:

```ts
  it('switches «AI отвечает в Instagram» for administrators only, stored as «Настройки» stores it (stage 10, part 85)', async () => {
    const manager = await signIn(app, { role: 'manager' });
    expect((await stateOf()).aiEnabled).toBe(true);
    expect((await call('PATCH', '', manager.cookie, { aiEnabled: false })).statusCode).toBe(403);
    expect((await call('PATCH', '', admin.cookie, { aiEnabled: 'no' })).statusCode).toBe(400);

    const off = await call('PATCH', '', admin.cookie, { aiEnabled: false });

    expect(off.statusCode).toBe(200);
    expect(InstagramChannelSchema.parse(off.json()).aiEnabled).toBe(false);
    expect((await stateOf()).aiEnabled).toBe(false);
    expect(
      await db
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, 'instagram.aiEnabled')),
    ).toEqual([{ value: false }]);
    expect(
      await db
        .select({
          oldValue: settingsHistory.oldValue,
          newValue: settingsHistory.newValue,
          managerId: settingsHistory.managerId,
        })
        .from(settingsHistory)
        .where(eq(settingsHistory.key, 'instagram.aiEnabled')),
    ).toEqual([{ oldValue: null, newValue: false, managerId: admin.manager.id }]);
    const on = await call('PATCH', '', admin.cookie, { aiEnabled: true });
    expect(InstagramChannelSchema.parse(on.json()).aiEnabled).toBe(true);
    expect((await stateOf()).aiEnabled).toBe(true);
  });

  it('keeps who the account is before disconnecting it: a next one is told apart by that', async () => {
```

#### Правка `apps/api/test/instagram-channel-api.int-spec.ts`

Было:

```ts
    expect(get.json()).toEqual({
      configured: false,
      state: 'none',
      username: null,
      connectedAt: null,
      connectedBy: null,
      reason: null,
    });
```

Стало:

```ts
    expect(get.json()).toEqual({
      configured: false,
      state: 'none',
      username: null,
      connectedAt: null,
      connectedBy: null,
      reason: null,
      aiEnabled: true,
    });
```

#### Правка `apps/admin/src/pages/channels-instagram.spec.tsx`

Было:

```ts
  connectedBy: null,
  reason: null,
  ...overrides,
});
```

Стало:

```ts
  connectedBy: null,
  reason: null,
  aiEnabled: true,
  ...overrides,
});
```

#### Правка `apps/admin/src/pages/channels-page.spec.tsx`

Было:

```ts
        connectedBy: null,
        reason: null,
      },
    });
```

Стало:

```ts
        connectedBy: null,
        reason: null,
        aiEnabled: true,
      },
    });
```

- [ ] **Step 2: Тесты падают** (на временном PostgreSQL 16)

```bash
pnpm exec vitest run packages/contracts/src/settings.spec.ts
pnpm exec vitest run --project 'api (integration)' apps/api/test/instagram-ai-switch.int-spec.ts apps/api/test/instagram-channel-api.int-spec.ts
```

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  /**
   * The same as `whatsapp.maxReplyAgeMinutes`, of Instagram (stage 9, part 3; the audit of
```

Стало:

```ts
  /**
   * «AI отвечает в Instagram» (stage 10, part 85 — the owner, 2026-12-10): off — the AI does not
   * answer Instagram, as «AI отвечает на этом номере» of WhatsApp (stage 10, part 54): a new
   * conversation of Instagram is the managers', one of the AI goes to them at the customer's next
   * message, «Вернуть AI» is refused, the AI's replies not sent yet do not go. Switched in «Каналы»
   * → Instagram, or here; read as stored (never the cache). On by default: the release changes
   * nothing.
   */
  'instagram.aiEnabled': switchSetting('instagram', true),
  /**
   * The same as `whatsapp.maxReplyAgeMinutes`, of Instagram (stage 9, part 3; the audit of
```

#### Правка `packages/contracts/src/channels.ts`

Было:

```ts
  /** Zernio's reason while the account is not healthy; null otherwise. */
  reason: z.string().max(300).nullable(),
});
export type InstagramChannel = z.infer<typeof InstagramChannelSchema>;
```

Стало:

```ts
  /** Zernio's reason while the account is not healthy; null otherwise. */
  reason: z.string().max(300).nullable(),
  /**
   * «AI отвечает в Instagram» (stage 10, part 85): the setting `instagram.aiEnabled` as stored now.
   * Off — the AI does not answer Instagram, as «AI отвечает на этом номере» of WhatsApp.
   */
  aiEnabled: z.boolean(),
});
export type InstagramChannel = z.infer<typeof InstagramChannelSchema>;

/** Body of `PATCH /api/channels/instagram` (stage 10, part 85): «AI отвечает в Instagram». */
export const InstagramChannelChangeSchema = z.object({ aiEnabled: z.boolean() });
export type InstagramChannelChange = z.infer<typeof InstagramChannelChangeSchema>;
```

#### Файл `apps/api/src/settings/stored-setting.ts`

```ts
import { type SettingKey, type SettingValue, settingDefinition } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { settings } from '../db/schema.js';

/**
 * The value in force of one setting as the database has it now — the stored one, or the default
 * (a stored one that no longer passes its schema gives the default, as SettingsService does) —
 * read through `executor`, the caller's transaction, never the cache of SettingsService: for a
 * switch that must act at once in code that has no SettingsService (stage 10, part 85: «AI
 * отвечает в Instagram», read by the store of messages, the turn, the modes and message.send).
 */
export async function storedSetting<K extends SettingKey>(
  executor: Db | Tx,
  key: K,
): Promise<SettingValue<K>> {
  const [row] = await executor
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key));
  const definition = settingDefinition(key);
  const parsed = row === undefined ? undefined : definition.schema.safeParse(row.value);
  return (parsed?.success === true ? parsed.data : definition.default) as SettingValue<K>;
}
```

#### Файл `apps/api/src/conversations/channel-ai.ts`

```ts
import { eq } from 'drizzle-orm';
import { accountAiEnabled } from '../channels/whatsapp/whatsapp-accounts.js';
import type { Db, Tx } from '../db/client.js';
import { type AccountId, type Channel, conversations } from '../db/schema.js';
import { storedSetting } from '../settings/stored-setting.js';

/**
 * Why the AI does not answer in a channel: «AI отвечает на этом номере» off for the number of
 * WhatsApp (`number_ai_off`, stage 10, part 54), «AI отвечает в Instagram» off
 * (`instagram_ai_off`, part 85). Both in «Каналы», administrators only.
 */
export type ChannelAiOff = 'number_ai_off' | 'instagram_ai_off';

/**
 * Whether the AI answers a message to `account` of `channel` — asked by the store before the
 * conversation exists. Read as stored now, in the caller's transaction; null — it answers.
 */
export async function inboundAiOff(
  executor: Db | Tx,
  channel: Channel,
  account: AccountId,
): Promise<ChannelAiOff | null> {
  if (channel === 'whatsapp') {
    return (await accountAiEnabled(executor, account)) ? null : 'number_ai_off';
  }
  return (await storedSetting(executor, 'instagram.aiEnabled')) ? null : 'instagram_ai_off';
}

/**
 * The same of a conversation (its channel and number): the turn, «Вернуть AI», the AI's reply
 * queued and sent read it. Null for no such conversation.
 */
export async function channelAiOff(
  executor: Db | Tx,
  conversationId: string,
): Promise<ChannelAiOff | null> {
  const [row] = await executor
    .select({ channel: conversations.channel, account: conversations.account })
    .from(conversations)
    .where(eq(conversations.id, conversationId));
  return row === undefined ? null : inboundAiOff(executor, row.channel, row.account);
}
```

#### Правка `apps/api/src/channels/whatsapp/whatsapp-accounts.ts`

Было:

```ts
/**
 * Whether the AI does not answer on the number of the conversation (stage 10, part 54: «AI отвечает
 * на этом номере» off in «Каналы»). Never for Instagram. Read in the caller's transaction.
 */
export async function numberAiOff(executor: Db | Tx, conversationId: string): Promise<boolean> {
  const [row] = await executor
    .select({ off: sql<boolean>`not ${whatsappAccounts.aiEnabled}` })
    .from(conversations)
    .innerJoin(whatsappAccounts, eq(whatsappAccounts.id, conversations.account))
    .where(and(eq(conversations.id, conversationId), eq(conversations.channel, 'whatsapp')));
  return row?.off === true;
}

/** Whether the AI answers on a number (the store asks before a conversation is made). */
```

Стало:

```ts
/**
 * Whether the AI answers on a number (stage 10, part 54: «AI отвечает на этом номере» in «Каналы»):
 * read through `inboundAiOff` and `channelAiOff` (conversations/channel-ai.ts, part 85).
 */
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
  /** «AI отвечает на этом номере» is off for the number of the conversation (stage 10, part 54). */
  | { reason: 'number_ai_off' };
```

Стало:

```ts
  /**
   * «AI отвечает на этом номере» is off for the number of the conversation (stage 10, part 54);
   * «AI отвечает в Instagram» is off (part 85).
   */
  | { reason: 'number_ai_off' | 'instagram_ai_off' };
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
    case 'number_ai_off':
      return 'AI не отвечает на этом номере WhatsApp — диалог передан менеджерам.';
```

Стало:

```ts
    case 'number_ai_off':
      return 'AI не отвечает на этом номере WhatsApp — диалог передан менеджерам.';
    case 'instagram_ai_off':
      return 'AI не отвечает в Instagram — диалог передан менеджерам.';
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
import { withoutCustomerData } from './data-error.js';
import { accountAiEnabled } from '../channels/whatsapp/whatsapp-accounts.js';
import { lockIdentities } from './identity-locks.js';
import { addModeNote } from './system-notes.js';
```

Стало:

```ts
import { withoutCustomerData } from './data-error.js';
import { inboundAiOff } from './channel-ai.js';
import { lockIdentities } from './identity-locks.js';
import { addModeNote } from './system-notes.js';
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
        // «AI отвечает на этом номере» off in «Каналы» (stage 10, part 54): the same as for the
        // customer, for the conversations of that number alone.
        const numberOff =
          message.channel === 'whatsapp' && !(await accountAiEnabled(tx, message.account ?? 1));
        const conversation = await this.#conversationOf(
          tx,
          message,
          customerId,
          from,
          aiOff || numberOff,
        );
        // The AI does not answer the customer (stage 10, part 20): a conversation of the AI goes to
        // the managers — marked by the list now, or meanwhile; no turn is set below.
        if ((aiOff || numberOff) && (await handToManagers(tx, conversation, null))) {
          await addModeNote(
            tx,
            conversation,
            aiOff ? { reason: 'ai_off', managerId: null } : { reason: 'number_ai_off' },
          );
        }
```

Стало:

```ts
        // «AI отвечает на этом номере» (stage 10, part 54) or «AI отвечает в Instagram» (part 85)
        // off in «Каналы»: the same as for the customer, for the conversations of that number, or
        // of Instagram, alone.
        const channelOff = await inboundAiOff(tx, message.channel, message.account ?? 1);
        const { id: conversation, created } = await this.#conversationOf(
          tx,
          message,
          customerId,
          from,
          aiOff || channelOff !== null,
        );
        // The AI does not answer the customer (stage 10, part 20): a conversation of the AI goes to
        // the managers — marked by the list now, or meanwhile; no turn is set below.
        if (aiOff || channelOff !== null) {
          if (await handToManagers(tx, conversation, null)) {
            await addModeNote(
              tx,
              conversation,
              aiOff ? { reason: 'ai_off', managerId: null } : { reason: channelOff! },
            );
          } else if (!aiOff && created && from === 'customer') {
            // A conversation the customer begins while the AI is off in the channel is the
            // managers' from the outset: the note says why the AI is silent (part 85).
            await addModeNote(tx, conversation, { reason: channelOff! });
          }
        }
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
  /**
   * The conversation with the customer in the channel, or a new one — the AI's, unless the contact
   * is preexisting, the AI does not answer the customer (`aiOff`, stage 10, part 20) or a manager
   * starts it from the phone; locked until the commit.
   */
  async #conversationOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
    customerId: string,
    from: 'customer' | 'phone',
    aiOff: boolean,
  ): Promise<string> {
    const preexisting = 'preexisting' in message && message.preexisting === true;
    await tx
      .insert(conversations)
```

Стало:

```ts
  /**
   * The conversation with the customer in the channel, or a new one — the AI's, unless the contact
   * is preexisting, the AI does not answer the customer (`aiOff`, stage 10, part 20; or in the
   * channel, part 54 and part 85) or a manager starts it from the phone; locked until the commit.
   * `created` — made now.
   */
  async #conversationOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
    customerId: string,
    from: 'customer' | 'phone',
    aiOff: boolean,
  ): Promise<{ id: string; created: boolean }> {
    const preexisting = 'preexisting' in message && message.preexisting === true;
    const made = await tx
      .insert(conversations)
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
      .onConflictDoNothing({
        target: [conversations.customerId, conversations.channel, conversations.account],
      });
    const [row] = await tx
```

Стало:

```ts
      .onConflictDoNothing({
        target: [conversations.customerId, conversations.channel, conversations.account],
      })
      .returning({ id: conversations.id });
    const [row] = await tx
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
      .for('update');
    return row!.id;
  }
```

Стало:

```ts
      .for('update');
    return { id: row!.id, created: made.length > 0 };
  }
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
import { numberAiOff } from '../channels/whatsapp/whatsapp-accounts.js';
import { MARKS_THE_CUSTOMER_LIFTS } from '../conversations/ai-turn-schedule.js';
```

Стало:

```ts
import { MARKS_THE_CUSTOMER_LIFTS } from '../conversations/ai-turn-schedule.js';
import { channelAiOff } from '../conversations/channel-ai.js';
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
    // «AI отвечает на этом номере» off in «Каналы» (stage 10, part 54): switched off meanwhile.
    if (conversation.channel === 'whatsapp' && (await numberAiOff(tx, conversationId))) {
      return { kind: 'skip', reason: 'disabled' };
    }
```

Стало:

```ts
    // «AI отвечает на этом номере» (stage 10, part 54) or «AI отвечает в Instagram» (part 85) off
    // in «Каналы»: switched off meanwhile.
    if ((await channelAiOff(tx, conversationId)) !== null) {
      return { kind: 'skip', reason: 'disabled' };
    }
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
import { numberAiOff } from '../channels/whatsapp/whatsapp-accounts.js';
import { type Tx, withTransaction } from '../db/client.js';
```

Стало:

```ts
import { type Tx, withTransaction } from '../db/client.js';
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
import { AiTurnSchedule } from './ai-turn-schedule.js';
import { withoutCustomerData } from './data-error.js';
```

Стало:

```ts
import { AiTurnSchedule } from './ai-turn-schedule.js';
import { channelAiOff } from './channel-ai.js';
import { withoutCustomerData } from './data-error.js';
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
  // Or the AI does not answer on the number of the conversation (stage 10, part 54).
  return row?.aiOff === true || (await numberAiOff(tx, conversationId));
```

Стало:

```ts
  // Or the AI does not answer on the number of the conversation (stage 10, part 54), or in
  // Instagram (part 85).
  return row?.aiOff === true || (await channelAiOff(tx, conversationId)) !== null;
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
import { ContactPolicy } from '../conversations/contact-policy.js';
import { claimCustomerOfConversation } from '../customers/customer-holder.js';
```

Стало:

```ts
import { channelAiOff } from '../conversations/channel-ai.js';
import { ContactPolicy } from '../conversations/contact-policy.js';
import { claimCustomerOfConversation } from '../customers/customer-holder.js';
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
 * `disabled` — an AI reply (not its handoff) while the AI is switched off (`ai.enabled`, read from
 * the database, not the cache: the switch is an emergency stop); `closed` — an AI reply to a closed conversation (stage 4, part 4); `superseded` — an AI reply to
```

Стало:

```ts
 * `disabled` — an AI reply (not its handoff) while the AI is switched off (`ai.enabled`, read from
 * the database, not the cache: the switch is an emergency stop), or switched off in the channel of
 * the conversation (stage 10, part 85: «AI отвечает на этом номере», «AI отвечает в Instagram»);
 * `closed` — an AI reply to a closed conversation (stage 4, part 4); `superseded` — an AI reply to
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
          !(await this.settings.current('ai.enabled', tx))
        ) {
          return { outcome: 'disabled' };
        }
```

Стало:

```ts
          !(await this.settings.current('ai.enabled', tx))
        ) {
          return { outcome: 'disabled' };
        }
        // Switched off in the channel of the conversation while the turn ran (stage 10, part 85):
        // as the AI switched off — its handoff goes.
        if (
          reply.author === 'ai' &&
          reply.handoff === undefined &&
          (await channelAiOff(tx, reply.conversationId)) !== null
        ) {
          return { outcome: 'disabled' };
        }
```

#### Правка `apps/api/src/channels/instagram/instagram-channel-admin.ts`

Было:

```ts
import {
  INSTAGRAM_RETURN_PARAM,
  type InstagramChannel,
  type InstagramConnect,
  type InstagramReturnRequest,
} from '@amin/contracts';
```

Стало:

```ts
import {
  INSTAGRAM_RETURN_PARAM,
  type InstagramChannel,
  type InstagramChannelChange,
  type InstagramConnect,
  type InstagramReturnRequest,
  settingDefinition,
} from '@amin/contracts';
```

#### Правка `apps/api/src/channels/instagram/instagram-channel-admin.ts`

Было:

```ts
import {
  ActorNotAdminError,
  underAdminAccessLock,
} from '../../managers/manager-accounts.service.js';
import { InstagramAccountStore } from './instagram-account.js';
```

Стало:

```ts
import {
  ActorNotAdminError,
  underAdminAccessLock,
} from '../../managers/manager-accounts.service.js';
import { SettingsStore } from '../../settings/settings-store.js';
import { SettingsService } from '../../settings/settings.service.js';
import { InstagramAccountStore } from './instagram-account.js';
```

#### Правка `apps/api/src/channels/instagram/instagram-channel-admin.ts`

Было:

```ts
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(InstagramChannelAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /** What the section shows: the account and its health as Zernio tells it now. */
  async state(): Promise<InstagramChannel> {
    const none: InstagramChannel = {
      configured: this.client !== null,
      state: 'none',
      username: null,
      connectedAt: null,
      connectedBy: null,
      reason: null,
    };
```

Стало:

```ts
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(InstagramChannelAdmin.name) private readonly logger: PinoLogger,
    /** «AI отвечает в Instagram» (stage 10, part 85): the setting, written with its history. */
    private readonly settingsStore: SettingsStore,
    private readonly settings: SettingsService,
  ) {}

  /**
   * What the section shows: the account and its health as Zernio tells it now, and «AI отвечает в
   * Instagram» as stored now (stage 10, part 85).
   */
  async state(): Promise<InstagramChannel> {
    const none: InstagramChannel = {
      configured: this.client !== null,
      state: 'none',
      username: null,
      connectedAt: null,
      connectedBy: null,
      reason: null,
      aiEnabled: await this.settings.current('instagram.aiEnabled'),
    };
```

#### Правка `apps/api/src/channels/instagram/instagram-channel-admin.ts`

Было:

```ts
  async disconnect(actor: Manager): Promise<InstagramChannel> {
```

Стало:

```ts
  /**
   * «AI отвечает в Instagram» (stage 10, part 85): the setting `instagram.aiEnabled`, written as
   * «Настройки» writes it — under the access lock (an administrator only), with its history — and
   * read as stored by the store of messages, the turn, the modes and message.send, so every process
   * follows it at once. The state after it.
   */
  async change(actor: Manager, change: InstagramChannelChange): Promise<InstagramChannel> {
    let changed: boolean;
    try {
      changed = await this.settingsStore.write(actor.id, {
        key: 'instagram.aiEnabled',
        value: change.aiEnabled,
        defaultValue: settingDefinition('instagram.aiEnabled').default,
      });
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn(
          { actorId: actor.id, action: 'ai', reason: error.name },
          'instagram change refused',
        );
      }
      throw error;
    }
    if (changed) this.settings.invalidate();
    this.logger.info(
      { actorId: actor.id, aiEnabled: change.aiEnabled, changed },
      'instagram ai switched',
    );
    return this.state();
  }

  async disconnect(actor: Manager): Promise<InstagramChannel> {
```

#### Правка `apps/api/src/channels/instagram/instagram-channel.controller.ts`

Было:

```ts
import {
  ChannelsErrorCode,
  type InstagramChannel,
  type InstagramConnect,
  type InstagramReturnRequest,
  InstagramReturnRequestSchema,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
```

Стало:

```ts
import {
  ChannelsErrorCode,
  type InstagramChannel,
  type InstagramChannelChange,
  InstagramChannelChangeSchema,
  type InstagramConnect,
  type InstagramReturnRequest,
  InstagramReturnRequestSchema,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
```

#### Правка `apps/api/src/channels/instagram/instagram-channel.controller.ts`

Было:

```ts
  @Post('disconnect')
  @HttpCode(HttpStatus.OK)
  disconnect(@CurrentAuth() auth: AuthContext): Promise<InstagramChannel> {
    return this.#run(() => this.instagram.disconnect(auth.manager));
  }
```

Стало:

```ts
  @Post('disconnect')
  @HttpCode(HttpStatus.OK)
  disconnect(@CurrentAuth() auth: AuthContext): Promise<InstagramChannel> {
    return this.#run(() => this.instagram.disconnect(auth.manager));
  }

  /** «AI отвечает в Instagram» (stage 10, part 85). */
  @Patch()
  change(
    @Body(new ZodValidationPipe(InstagramChannelChangeSchema)) change: InstagramChannelChange,
    @CurrentAuth() auth: AuthContext,
  ): Promise<InstagramChannel> {
    return this.#run(() => this.instagram.change(auth.manager, change));
  }
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      instagram: {
        maxReplyAgeMinutes: {
          label: 'Возраст сообщения без ответа AI в Instagram',
```

Стало:

```ts
      instagram: {
        aiEnabled: {
          label: 'AI отвечает в Instagram',
          hint: 'Выключено — бот не отвечает в Instagram: новые диалоги Instagram сразу ведут менеджеры, диалоги бота уходят менеджерам при следующем сообщении клиента (с заметкой в диалоге), ещё не отправленные ответы бота отменяются. Включено снова — бот отвечает в новых диалогах; диалоги, ушедшие менеджерам, остаются у них до «Вернуть AI». WhatsApp не затрагивает. Тот же выключатель — в «Каналы» → Instagram.',
        },
        maxReplyAgeMinutes: {
          label: 'Возраст сообщения без ответа AI в Instagram',
```

Затем — типы и тесты задачи:

```bash
pnpm --filter @amin/contracts build
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm --filter @amin/admin typecheck
pnpm exec vitest run packages/contracts/src apps/admin/src/pages/channels-instagram.spec.tsx apps/admin/src/pages/channels-page.spec.tsx apps/admin/src/settings
pnpm exec vitest run --project 'api (integration)' apps/api/test/instagram-ai-switch.int-spec.ts apps/api/test/instagram-channel-api.int-spec.ts apps/api/test/ai-turns-instagram-down.int-spec.ts apps/api/test/two-whatsapp-numbers.int-spec.ts apps/api/test/settings-api.int-spec.ts apps/api/test/ai-turn-schedule.int-spec.ts apps/api/test/conversation-modes.int-spec.ts
```

- [ ] **Step 4: Коммит**

```bash
git add packages/contracts apps/api apps/admin
git commit -m "feat(channels): stage 10, part 85 — «AI отвечает в Instagram»: the setting instagram.aiEnabled, its switch in «Каналы» for administrators"
```

### Task 3: Экстренный стоп отзывает ответы AI из очереди — `message.send`

**Files:**
- Modify: `apps/api/src/channels/message-sender.ts`, `apps/api/src/conversations/conversation-modes.ts`, `apps/api/src/conversations/system-notes.ts`
- Tests: `apps/api/test/message-sender.int-spec.ts`, `apps/api/test/instagram-ai-switch.int-spec.ts`, `apps/api/test/channel-pipeline.int-spec.ts`, `apps/api/test/waha-pipeline.int-spec.ts`, `apps/api/test/two-whatsapp-numbers.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/test/message-sender.int-spec.ts`

Было:

```ts
  managers,
  messages,
} from '../src/db/schema.js';
```

Стало:

```ts
  managers,
  messages,
  whatsappAccounts,
} from '../src/db/schema.js';
```

#### Правка `apps/api/test/message-sender.int-spec.ts`

Было:

```ts
  const sender = (numbers: string[], pace = UNLIMITED) =>
    new MessageSender(db, pool, [channel], allowListOf(numbers), queue, pace, logger);
```

Стало:

```ts
  const sender = (
    numbers: string[],
    pace = UNLIMITED,
    settings?: Pick<SettingsService, 'current'>,
  ) => new MessageSender(db, pool, [channel], allowListOf(numbers), queue, pace, logger, settings);
```

#### Правка `apps/api/test/message-sender.int-spec.ts`

Было:

```ts
  it('sends nothing to a contact the allow-list no longer has', async () => {
```

Стало:

```ts
  /**
   * The AI switched off after it queued its replies (stage 10, part 85 — the owner, 2026-12-10:
   * the emergency stop must stop what is queued too).
   */
  describe('the AI switched off after its reply was queued (stage 10, part 85)', () => {
    const off = settingsStub({ 'ai.enabled': false });
    const notesOf = async (conversationId: string) =>
      (
        await db
          .select({ text: messages.text })
          .from(messages)
          .where(
            sql`${messages.conversationId} = ${conversationId} and ${messages.author} = 'system'`,
          )
      ).map((row) => row.text);

    it('cancels the AI’s replies not sent yet, types and sends nothing, and leaves a note; the conversation stays the AI’s', async () => {
      const phone = numberOf();
      const conversationId = await conversationWith(phone);
      const first = await aiReply(phone, conversationId);
      const second = await aiReply(phone, conversationId);

      await sender([phone], UNLIMITED, off).send(first, false);
      await sender([phone], UNLIMITED, off).send(second, false);

      expect((await messageOf(first)).status).toBe('cancelled');
      expect((await messageOf(second)).status).toBe('cancelled');
      expect(channel.attempts).toEqual([]);
      expect(channel.prepared).toEqual([]);
      expect(await modeOf(conversationId)).toBe('ai');
      expect(await notesOf(conversationId)).toEqual([
        'AI выключен («AI отвечает клиентам») — его ответ клиенту не отправлен. Ответьте клиенту сами.',
      ]);
    });

    it('sends the AI’s last reply before a manager and a manager’s reply while the AI is off', async () => {
      const phone = numberOf();
      const conversationId = await conversationWith(phone);
      const handoff = await outgoing([phone]).queueReply({
        conversationId,
        author: 'ai',
        text: 'Передаю ваш вопрос менеджеру',
        handoff: { reason: 'ai_failed' },
      });
      if (handoff.outcome !== 'queued') throw new Error(handoff.outcome);

      await sender([phone], UNLIMITED, off).send(handoff.messageId, false);
      const manager = await outgoing([phone]).queueReply({
        conversationId,
        author: 'manager',
        managerId,
        text: 'Здравствуйте! Я менеджер, помогу.',
      });
      if (manager.outcome !== 'queued') throw new Error(manager.outcome);
      await sender([phone], UNLIMITED, off).send(manager.messageId, false);

      expect((await messageOf(handoff.messageId)).status).toBe('sent');
      expect((await messageOf(manager.messageId)).status).toBe('sent');
      expect(channel.sent.map((message) => message.text)).toEqual([
        'Передаю ваш вопрос менеджеру',
        'Здравствуйте! Я менеджер, помогу.',
      ]);
    });

    it('cancels the AI’s reply of a number switched off and hands its conversation to the managers', async () => {
      const phone = numberOf();
      const conversationId = await conversationWith(phone);
      const messageId = await aiReply(phone, conversationId);
      await db.update(whatsappAccounts).set({ aiEnabled: false }).where(eq(whatsappAccounts.id, 1));
      try {
        await sender([phone]).send(messageId, false);
      } finally {
        await db
          .update(whatsappAccounts)
          .set({ aiEnabled: true })
          .where(eq(whatsappAccounts.id, 1));
      }

      expect((await messageOf(messageId)).status).toBe('cancelled');
      expect(channel.attempts).toEqual([]);
      expect(await modeOf(conversationId)).toBe('human');
      expect(await notesOf(conversationId)).toEqual([
        'AI не отвечает на этом номере WhatsApp — диалог передан менеджерам.',
      ]);
    });
  });

  it('sends nothing to a contact the allow-list no longer has', async () => {
```

#### Правка `apps/api/test/instagram-ai-switch.int-spec.ts`

Было:

```ts
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
```

Стало:

```ts
import type { PinoLogger } from 'nestjs-pino';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
```

#### Правка `apps/api/test/instagram-ai-switch.int-spec.ts`

Было:

```ts
import { settingsStub, type TestSettings } from './support/worker-test-module.js';
```

Стало:

```ts
import { TestChannel } from './support/test-channel.js';
import { settingsStub, type TestSettings } from './support/worker-test-module.js';
```

#### Правка `apps/api/test/instagram-ai-switch.int-spec.ts`

Было:

```ts
  let outgoing: OutgoingMessages;
  const phones: string[] = [];
```

Стало:

```ts
  let outgoing: OutgoingMessages;
  let policy: ContactPolicy;
  const phones: string[] = [];
```

#### Правка `apps/api/test/instagram-ai-switch.int-spec.ts`

Было:

```ts
    const policy = new ContactPolicy(
```

Стало:

```ts
    policy = new ContactPolicy(
```

#### Правка `apps/api/test/instagram-ai-switch.int-spec.ts`

Было:

```ts
  it('does not queue a reply of the AI while it is off, but its last reply before a manager', async () => {
```

Стало:

```ts
  it('cancels a reply of the AI queued before it was switched off, and hands the conversation to the managers', async () => {
    const conversationId = await write(fromInstagram(someone(), 'Нужен тур'));
    const queued = await outgoing.queueReply({
      conversationId,
      author: 'ai',
      text: 'Подберу варианты',
    });
    if (queued.outcome !== 'queued') throw new Error(queued.outcome);
    await switchInstagram(false);
    const gateway = new TestChannel();
    Object.defineProperty(gateway, 'channel', { value: 'instagram' });

    await new MessageSender(
      db,
      pool,
      [gateway],
      policy,
      queue,
      { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 },
      { info: () => undefined, warn: () => undefined } as unknown as PinoLogger,
      settingsStub(ON),
    ).send(queued.messageId, false);

    const [message] = await db.select().from(messages).where(eq(messages.id, queued.messageId));
    expect(message!.status).toBe('cancelled');
    expect(gateway.attempts).toEqual([]);
    expect(gateway.prepared).toEqual([]);
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'human' });
    expect(await notesOf(conversationId)).toEqual([NOTE]);
  });

  it('does not queue a reply of the AI while it is off, but its last reply before a manager', async () => {
```

- [ ] **Step 2: Тесты падают** (на временном PostgreSQL 16)

```bash
pnpm exec vitest run --project 'api (integration)' apps/api/test/message-sender.int-spec.ts apps/api/test/instagram-ai-switch.int-spec.ts
```

- [ ] **Step 3: Код**

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
  | { reason: 'number_ai_off' | 'instagram_ai_off' };
```

Стало:

```ts
  | { reason: 'number_ai_off' | 'instagram_ai_off' }
  /**
   * Not a change of who answers (stage 10, part 85): «AI отвечает клиентам» was switched off after
   * the AI queued its reply, which message.send cancelled (stopAiReplies).
   */
  | { reason: 'ai_disabled_reply' };
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
    case 'instagram_ai_off':
      return 'AI не отвечает в Instagram — диалог передан менеджерам.';
```

Стало:

```ts
    case 'instagram_ai_off':
      return 'AI не отвечает в Instagram — диалог передан менеджерам.';
    case 'ai_disabled_reply':
      return 'AI выключен («AI отвечает клиентам») — его ответ клиенту не отправлен. Ответьте клиенту сами.';
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
import { channelAiOff } from './channel-ai.js';
```

Стало:

```ts
import { type ChannelAiOff, channelAiOff } from './channel-ai.js';
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
/** The values of a conversation a manager's action sets. */
```

Стало:

```ts
/**
 * Why the AI's replies not sent yet stop (stage 10, part 85): `ai_disabled` — «AI отвечает
 * клиентам» off; the channel of the conversation switched off (ChannelAiOff).
 */
export type AiStop = 'ai_disabled' | ChannelAiOff;

/**
 * The AI was switched off after it queued its replies (stage 10, part 85 — the owner, 2026-12-10:
 * the emergency stop must stop what waits in the queue too): message.send, claiming one of them,
 * stops them all, in its transaction, after the conversation's row is locked. The channel
 * switched off («AI отвечает на этом номере», «AI отвечает в Instagram») — the conversation goes
 * to the managers with its note, as at the customer's next message (ConversationsStore), and its
 * replies are cancelled with it. «AI отвечает клиентам» off — the conversation stays the AI's (one
 * switch for all: on again, the AI answers the next message), its replies not sent yet are
 * cancelled — never the AI's last reply before a manager (`handoff_final`), which goes as
 * queueReply lets it — and a note tells the managers; «Сегодня» shows the customer waiting («Ждёт
 * менеджера: AI выключен», AiIdleSource: the cancelled reply never moved `last_message_at`).
 */
export async function stopAiReplies(tx: Tx, conversationId: string, stop: AiStop): Promise<void> {
  if (stop !== 'ai_disabled') {
    if (await handToManagers(tx, conversationId, null)) {
      await addModeNote(tx, conversationId, { reason: stop });
    }
    return;
  }
  const cancelled = await tx
    .update(messages)
    .set({ status: 'cancelled', heldAt: null, deferredUntil: null })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
        eq(messages.handoffFinal, false),
      ),
    )
    .returning({ id: messages.id });
  if (cancelled.length > 0) {
    await addModeNote(tx, conversationId, { reason: 'ai_disabled_reply' });
  }
}

/** The values of a conversation a manager's action sets. */
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
import { Inject, Injectable } from '@nestjs/common';
```

Стало:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
import { ContactPolicy } from '../conversations/contact-policy.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
```

Стало:

```ts
import { channelAiOff } from '../conversations/channel-ai.js';
import { ContactPolicy } from '../conversations/contact-policy.js';
import { stopAiReplies } from '../conversations/conversation-modes.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
import { TerminalJobError } from '../queue/terminal-job-error.js';
```

Стало:

```ts
import { TerminalJobError } from '../queue/terminal-job-error.js';
import { SettingsService } from '../settings/settings.service.js';
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
      skip: 'not-queued' | 'cancelled' | 'refused' | 'missing' | 'unknown-outcome';
```

Стало:

```ts
      skip: 'not-queued' | 'cancelled' | 'ai-off' | 'refused' | 'missing' | 'unknown-outcome';
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
 * 2. The claim, one short transaction: the conversation's row is locked first, then the message's
 *    — the order of ConversationModes and of a message from the phone. Only a message still
 *    `queued` goes on; an AI reply to a conversation a manager took is cancelled; a contact whose
```

Стало:

```ts
 * 2. The claim, one short transaction: the conversation's row is locked first, then the message's
 *    — the order of ConversationModes and of a message from the phone. Only a message still
 *    `queued` goes on; an AI reply to a conversation a manager took is cancelled, and one of the
 *    AI switched off since it was queued is stopped (stage 10, part 85: stopAiReplies); a contact whose
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
    @Inject(PACE_OF_SENDING) private readonly pace: PaceSource,
    @InjectPinoLogger(MessageSender.name) private readonly logger: PinoLogger,
  ) {
```

Стало:

```ts
    @Inject(PACE_OF_SENDING) private readonly pace: PaceSource,
    @InjectPinoLogger(MessageSender.name) private readonly logger: PinoLogger,
    /**
     * `ai.enabled`, read as stored now by the claim of an AI reply (stage 10, part 85: the
     * emergency stop, as queueReply reads it). The application always has it; none (the tests of
     * stage 3 that build the sender by hand) — not read.
     */
    @Optional()
    @Inject(SettingsService)
    private readonly settings?: Pick<SettingsService, 'current'>,
  ) {
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
        abandon:
          message.typingUntil !== null &&
          Date.now() - message.typingUntil.getTime() < ABANDON_WITHIN_MS,
      };
    }
    const identities = await tx
```

Стало:

```ts
        abandon:
          message.typingUntil !== null &&
          Date.now() - message.typingUntil.getTime() < ABANDON_WITHIN_MS,
      };
    }
    // The AI switched off after it queued the reply (stage 10, part 85): «AI отвечает клиентам»
    // (read as stored now — the emergency stop), «AI отвечает на этом номере», «AI отвечает в
    // Instagram». Its replies not sent yet do not go; its last reply before a manager does.
    if (message.author === 'ai' && !message.handoffFinal) {
      const stop =
        this.settings !== undefined && !(await this.settings.current('ai.enabled', tx))
          ? 'ai_disabled'
          : await channelAiOff(tx, owner.conversationId);
      if (stop !== null) {
        await stopAiReplies(tx, owner.conversationId, stop);
        return {
          skip: 'ai-off',
          abandon:
            message.typingUntil !== null &&
            Date.now() - message.typingUntil.getTime() < ABANDON_WITHIN_MS,
        };
      }
    }
    const identities = await tx
```

Тесты, где ответ AI ставится с заглушкой настроек, а отправляет его worker с настоящими (применение показало: `channel-pipeline`, `waha-pipeline`, `two-whatsapp-numbers` — `expected 'cancelled' to be 'sent'`): «AI отвечает клиентам» сохраняется включённым.

#### Правка `apps/api/test/channel-pipeline.int-spec.ts`

Было:

```ts
    const outcome = await new OutgoingMessages(
      app.get(DATABASE_POOL),
      app.get(ContactPolicy),
      app.get(QueueService),
      settingsStub({ 'ai.enabled': true }),
    ).queueReply({ conversationId: conversation!.id, author: 'ai', text: REPLY });

    expect(outcome.outcome).toBe('queued');
```

Стало:

```ts
    // message.send reads «AI отвечает клиентам» as stored (stage 10, part 85): the AI is on.
    await db
      .insert(settings)
      .values({ key: 'ai.enabled', value: true })
      .onConflictDoUpdate({ target: settings.key, set: { value: true } });
    const outcome = await new OutgoingMessages(
      app.get(DATABASE_POOL),
      app.get(ContactPolicy),
      app.get(QueueService),
      settingsStub({ 'ai.enabled': true }),
    ).queueReply({ conversationId: conversation!.id, author: 'ai', text: REPLY });

    expect(outcome.outcome).toBe('queued');
```

#### Правка `apps/api/test/channel-pipeline.int-spec.ts`

Было:

```ts
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
```

Стало:

```ts
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    await db.delete(settings).where(eq(settings.key, 'ai.enabled'));
```

#### Правка `apps/api/test/waha-pipeline.int-spec.ts`

Было:

```ts
    const before = waha.requests.length;

    const outcome = await new OutgoingMessages(
```

Стало:

```ts
    const before = waha.requests.length;
    // message.send reads «AI отвечает клиентам» as stored (stage 10, part 85): the AI is on.
    await db
      .insert(settings)
      .values({ key: 'ai.enabled', value: true })
      .onConflictDoUpdate({ target: settings.key, set: { value: true } });

    const outcome = await new OutgoingMessages(
```

#### Правка `apps/api/test/waha-pipeline.int-spec.ts`

Было:

```ts
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
```

Стало:

```ts
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    await db.delete(settings).where(eq(settings.key, 'ai.enabled'));
```

#### Правка `apps/api/test/two-whatsapp-numbers.int-spec.ts`

Было:

```ts
    const conversation = await conversationOf(2);
    const before = waha.requests.length;

    const outcome = await new OutgoingMessages(
```

Стало:

```ts
    const conversation = await conversationOf(2);
    const before = waha.requests.length;
    // message.send reads «AI отвечает клиентам» as stored (stage 10, part 85): the AI is on.
    await db
      .insert(settings)
      .values({ key: 'ai.enabled', value: true })
      .onConflictDoUpdate({ target: settings.key, set: { value: true } });

    const outcome = await new OutgoingMessages(
```

Затем — типы и тесты задачи:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run --project 'api (integration)' apps/api/test/message-sender.int-spec.ts apps/api/test/instagram-ai-switch.int-spec.ts apps/api/test/message-sender-pace.int-spec.ts apps/api/test/message-hold.int-spec.ts apps/api/test/ai-handoff.int-spec.ts apps/api/test/ai-reply-queueing.int-spec.ts apps/api/test/hotel-photos.int-spec.ts apps/api/test/contact-hour-limit.int-spec.ts apps/api/test/message-replies.int-spec.ts apps/api/test/instagram-pipeline.int-spec.ts apps/api/test/held-ai-replies.int-spec.ts
pnpm exec vitest run --project 'api (integration)' apps/api/test/ai-reply-pipeline.int-spec.ts apps/api/test/channel-pipeline.int-spec.ts apps/api/test/load-channels.int-spec.ts apps/api/test/photo-pipeline.int-spec.ts apps/api/test/voice-pipeline.int-spec.ts apps/api/test/waha-pipeline.int-spec.ts apps/api/test/two-whatsapp-numbers.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts
```

- [ ] **Step 4: Коммит**

```bash
git add apps/api
git commit -m "fix(channels): stage 10, part 85 — message.send stops the AI's replies queued before the AI was switched off, its handoff goes"
```

### Task 4: Админка — выключатель в карточке Instagram и подсказки

**Files:**
- Modify: `apps/admin/src/api/channels.ts`, `apps/admin/src/channels/use-instagram.ts`, `apps/admin/src/channels/instagram-card.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/i18n/ru-alerts-system.ts`
- Tests: `apps/admin/src/pages/channels-instagram.spec.tsx`

- [ ] **Step 1: Тест**

#### Правка `apps/admin/src/pages/channels-instagram.spec.tsx`

Было:

```ts
  it('offers to connect again an account Instagram cut off', async () => {
```

Стало:

```ts
  it('switches «AI отвечает в Instagram» off and on (stage 10, part 85)', async () => {
    const api = signedInAdmin(state({ state: 'working', username: 'agency.kg' }));
    api.on('PATCH', '/channels/instagram', {
      status: 200,
      body: state({ state: 'working', username: 'agency.kg', aiEnabled: false }),
    });
    const { user } = renderApp('/channels');
    const instagram = await card();

    // The label wraps the hint too: the name begins with the label.
    const toggle = await within(instagram).findByRole('switch', {
      name: /^AI отвечает в Instagram/,
    });
    expect(toggle).toBeChecked();
    expect(
      within(instagram).getByText(/Выключено — бот не отвечает в Instagram/),
    ).toBeInTheDocument();
    await user.click(toggle);

    await vi.waitFor(() => expect(toggle).not.toBeChecked());
    expect(
      api
        .calls()
        .filter((call) => call.route === 'PATCH /api/channels/instagram')
        .map((call) => call.body),
    ).toEqual([{ aiEnabled: false }]);
  });

  it('offers to connect again an account Instagram cut off', async () => {
```

- [ ] **Step 2: Тест падает**

```bash
pnpm exec vitest run apps/admin/src/pages/channels-instagram.spec.tsx
```

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/api/channels.ts`

Было:

```ts
import {
  type InstagramChannel,
  InstagramChannelSchema,
```

Стало:

```ts
import {
  type InstagramChannel,
  type InstagramChannelChange,
  InstagramChannelSchema,
```

#### Правка `apps/admin/src/api/channels.ts`

Было:

```ts
/** The account disconnected in Zernio and forgotten. */
```

Стало:

```ts
/** «AI отвечает в Instagram» (stage 10, part 85). */
export function changeInstagram(change: InstagramChannelChange): Promise<InstagramChannel> {
  return apiRequest('/channels/instagram', {
    method: 'PATCH',
    body: change,
    schema: InstagramChannelSchema,
  });
}

/** The account disconnected in Zernio and forgotten. */
```

#### Правка `apps/admin/src/channels/use-instagram.ts`

Было:

```ts
import type { InstagramReturnRequest } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  connectInstagram,
```

Стало:

```ts
import type { InstagramChannelChange, InstagramReturnRequest } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  changeInstagram,
  connectInstagram,
```

#### Правка `apps/admin/src/channels/use-instagram.ts`

Было:

```ts
/** «Отключить», after the confirmation. */
```

Стало:

```ts
/** «AI отвечает в Instagram» (stage 10, part 85): the state after it. */
export function useInstagramChange() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: InstagramChannelChange) => changeInstagram(change),
    onSuccess: (state) => {
      client.setQueryData(INSTAGRAM_KEY, state);
    },
  });
}

/** «Отключить», after the confirmation. */
```

#### Правка `apps/admin/src/channels/instagram-card.tsx`

Было:

```ts
  Modal,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
```

Стало:

```ts
  Modal,
  Stack,
  Switch,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
```

#### Правка `apps/admin/src/channels/instagram-card.tsx`

Было:

```ts
import {
  useInstagram,
  useInstagramConnect,
  useInstagramDisconnect,
  useInstagramReturn,
} from './use-instagram.js';
```

Стало:

```ts
import {
  useInstagram,
  useInstagramChange,
  useInstagramConnect,
  useInstagramDisconnect,
  useInstagramReturn,
} from './use-instagram.js';
```

#### Правка `apps/admin/src/channels/instagram-card.tsx`

Было:

```ts
/** «Аккаунт @… · подключён … · подключил(а) …». */
```

Стало:

```ts
/**
 * «AI отвечает в Instagram» (stage 10, part 85), as «AI отвечает на этом номере» of WhatsApp: off —
 * the bot does not answer Instagram. Shown with or without an account: the switch is a setting.
 */
function AiSwitch({ channel }: { channel: InstagramChannel }) {
  const { t } = useTranslation();
  const change = useInstagramChange();
  return (
    <Stack gap="xs">
      <Switch
        label={t('channels.instagram.aiEnabled')}
        description={t('channels.instagram.aiEnabledHint')}
        checked={channel.aiEnabled}
        disabled={change.isPending}
        onChange={(event) => change.mutate({ aiEnabled: event.currentTarget.checked })}
      />
      {change.error && (
        <Alert color="red" role="alert">
          {instagramErrorMessage(change.error, t)}
        </Alert>
      )}
    </Stack>
  );
}

/** «Аккаунт @… · подключён … · подключил(а) …». */
```

#### Правка `apps/admin/src/channels/instagram-card.tsx`

Было:

```ts
            {connect.error && (
              <Alert color="red" role="alert">
                {instagramErrorMessage(connect.error, t)}
              </Alert>
            )}
```

Стало:

```ts
            <AiSwitch channel={channel} />
            {connect.error && (
              <Alert color="red" role="alert">
                {instagramErrorMessage(connect.error, t)}
              </Alert>
            )}
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'Включённый AI отвечает на сообщения номеров из списка разрешённых в диалогах, которые ведёт AI. Выключен до живой проверки этапа 4: включается, когда на сервере есть ключ OpenAI.',
```

Стало:

```ts
          hint: 'Включённый AI отвечает на сообщения номеров из списка разрешённых в диалогах, которые ведёт AI. Выключение — экстренный стоп: новые ответы бота не ставятся, а ещё не отправленные (ждут паузы, «печатает», часового лимита) отменяются, в диалоге появляется заметка; уходит только прощальное сообщение передачи менеджеру. Выключен до живой проверки этапа 4: включается, когда на сервере есть ключ OpenAI.',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'Только для WhatsApp (для Instagram — своя настройка). Сообщение клиента старше этого (пришло с опозданием или найдено сверкой после сбоя) AI не отвечает: диалог помечается для менеджера. Если клиент потом напишет вовремя, AI ответит на оба сообщения сразу.',
```

Стало:

```ts
          hint: 'Только для WhatsApp (для Instagram — своя настройка). Сообщение клиента старше этого (пришло с опозданием или найдено сверкой после сбоя) AI не отвечает: диалог помечается для менеджера. Если клиент потом напишет вовремя, AI ответит на оба сообщения сразу и снимет пометку — если менеджер за это время не ответил и не взял диалог.',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'Instagram присылает сообщения с опозданием до часа. Сообщение клиента старше этого AI не отвечает: диалог помечается для менеджера и виден в «Сегодня». Если клиент потом напишет вовремя, AI ответит на оба сообщения сразу.',
```

Стало:

```ts
          hint: 'Instagram присылает сообщения с опозданием до часа. Сообщение клиента старше этого AI не отвечает: диалог помечается для менеджера и виден в «Сегодня». Если клиент потом напишет вовремя, AI ответит на оба сообщения сразу и снимет пометку — если менеджер за это время не ответил и не взял диалог.',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        'Диалогов ждут менеджера из-за этого: {{count}}. Ключ OPENAI_API_KEY задаётся на сервере; до тех пор отвечайте клиентам сами.',
```

Стало:

```ts
        'Диалогов ждут менеджера из-за этого: {{count}}. Ключ OPENAI_API_KEY задаётся на сервере; до тех пор отвечайте клиентам сами. Когда ключ появится, AI ответит на следующее сообщение клиента в этих диалогах.',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        'Потрачено {{spent}} из {{budget}}. Диалогов ждут менеджера: {{count}}. AI снова ответит после полуночи по Бишкеку; предел меняется в «AI-ассистент» → «Настройки AI».',
```

Стало:

```ts
        'Потрачено {{spent}} из {{budget}}. Диалогов ждут менеджера: {{count}}. После полуночи по Бишкеку AI ответит на следующее сообщение клиента в этих диалогах (сам он не пишет); предел меняется в «AI-ассистент» → «Настройки AI».',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        cancelled: 'Отменено: диалог взял менеджер',
```

Стало:

```ts
        cancelled: 'Отменено, клиенту не отправлено',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        late_message:
          'Сообщение клиента пришло с опозданием (задержка канала или сверка после сбоя), и AI на него не отвечает. Ответьте сами или верните диалог AI; если клиент напишет снова, AI ответит на оба сообщения.',
        ai_no_key:
          'AI не ответил: на сервере не задан ключ модели. Ответьте сами; администратор видит оповещение.',
        ai_budget:
          'AI не ответил: дневной предел расхода исчерпан. Ответьте сами — AI снова ответит после полуночи по Бишкеку.',
```

Стало:

```ts
        late_message:
          'Сообщение клиента пришло с опозданием (задержка канала или сверка после сбоя), и AI на него не отвечает. Ответьте сами или верните диалог AI; если клиент напишет снова вовремя, AI ответит на оба сообщения и снимет пометку (если вы не ответили и не взяли диалог).',
        ai_no_key:
          'AI не ответил: на сервере не задан ключ модели. Ответьте сами; администратор видит оповещение. Когда ключ появится, AI ответит на следующее сообщение клиента.',
        ai_budget:
          'AI не ответил: дневной предел расхода исчерпан. Ответьте сами — после полуночи по Бишкеку AI ответит на следующее сообщение клиента (сам он не пишет).',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          'AI не ответил: аккаунт Instagram отключён или его нужно подключить заново. Администратор подключает его в разделе «Каналы»; когда аккаунт снова подключён, ответьте сами или верните диалог AI.',
```

Стало:

```ts
          'AI не ответил: аккаунт Instagram отключён или его нужно подключить заново. Администратор подключает его в разделе «Каналы»; когда аккаунт снова подключён, AI ответит на следующее сообщение клиента — или ответьте сами, или верните диалог AI.',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      aiOff:
        'AI не отвечает этому клиенту: вернуть AI нельзя, пока в карточке клиента стоит отметка.',
```

Стало:

```ts
      aiOff:
        'Вернуть AI нельзя: в карточке клиента стоит отметка «AI не отвечает этому клиенту» или в «Каналах» выключен AI на этом номере WhatsApp или в Instagram.',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      aiEnabledHint:
        'Выключено — новые сообщения на этот номер сразу ждут менеджера, бот на них не отвечает. Настройки, промпты и правила — общие для обоих номеров.',
```

Стало:

```ts
      aiEnabledHint:
        'Выключено — новые сообщения на этот номер сразу ждут менеджера, бот на них не отвечает; ещё не отправленные ответы бота с этого номера отменяются. Настройки, промпты и правила — общие для обоих номеров.',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      connected: 'Аккаунт Instagram подключён.',
```

Стало:

```ts
      connected: 'Аккаунт Instagram подключён.',
      // Stage 10, part 85: the setting `instagram.aiEnabled`.
      aiEnabled: 'AI отвечает в Instagram',
      aiEnabledHint:
        'Выключено — бот не отвечает в Instagram: новые диалоги сразу ждут менеджера, диалоги бота уходят менеджерам при следующем сообщении клиента, ещё не отправленные ответы бота отменяются. Диалоги, ушедшие менеджерам, остаются у них до «Вернуть AI». WhatsApp не затрагивает.',
```

#### Правка `apps/admin/src/i18n/ru-alerts-system.ts`

Было:

```ts
      'AI молчит до полуночи по Бишкеку, диалоги ждут менеджеров. Предел — «AI-ассистент» → «Настройки AI».',
```

Стало:

```ts
      'AI молчит до полуночи по Бишкеку, диалоги ждут менеджеров; после неё AI ответит на следующее сообщение клиента. Предел — «AI-ассистент» → «Настройки AI».',
```

Затем — типы и тесты задачи:

```bash
pnpm --filter @amin/admin typecheck
pnpm exec vitest run apps/admin/src/pages apps/admin/src/channels apps/admin/src/settings apps/admin/src/conversations
```

- [ ] **Step 4: Коммит**

```bash
git add apps/admin
git commit -m "feat(admin): stage 10, part 85 — «AI отвечает в Instagram» in the card of Instagram, the hints of the marks and the emergency stop as they now work"
```

### Task 5: Документы и проверки части

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`
- Create: этот план

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
Пункт о зелёной подсветке отменён владельцем 2026-12-10: вид строк вариантов не менялся. Миграций нет | `claude/determined-mendel-z48lat` |
```

Стало:

```md
Пункт о зелёной подсветке отменён владельцем 2026-12-10: вид строк вариантов не менялся. Миграций нет | `claude/determined-mendel-z48lat` |
| 85 | `85-launch-fixes.md` | Владелец 2026-12-10 перед подключением боевого номера и аккаунта («давай делай», три пункта из разбора координатора). (1) Метки `late_message`, `ai_budget`, `ai_no_key`, `channel_down` больше не держат следующее сообщение клиента: оно назначает ход (`MARKS_THE_CUSTOMER_LIFTS`), ход снимает метку, если причины нет (сообщение вовремя, бюджет суток по Бишкеку свободен, ключ есть, Instagram подключён), иначе оставляет и молчит; опоздавшее сообщение хода не назначает, ночью бот не пишет; менеджер ответил или взял диалог — бот не возвращается; `ai_failed`, `preexisting` — как были. (2) `message.send` проверяет перед отправкой ответа AI `ai.enabled` (из базы), номер WhatsApp и Instagram: выключено — ответы AI диалога отменяются (`stopAiReplies`; `ai.enabled` — диалог остаётся у AI с заметкой, «Сегодня» — «AI выключен»; номер/Instagram — диалог менеджерам с заметкой), `handoff_final` и ответы менеджера уходят. (3) «AI отвечает в Instagram» — настройка `instagram.aiEnabled` (по умолчанию включена), выключатель в карточке Instagram «Каналов» (`PATCH /api/channels/instagram`, только `admin`) и в «Настройках»; смысл — как у номера WhatsApp. Не сделано по решению владельца: `/privacy`, чистка репозитория; без решения: уведомления менеджерам вне админки, двухфакторный вход. Миграций нет | `claude/determined-mendel-z48lat` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
и журнал `search done` (`pages`).

## Переносы
```

Стало:

```md
и журнал `search done` (`pages`).

### Часть 85 — перед боевым номером: бот не молчит после метки, экстренный стоп отзывает очередь, выключатель AI для Instagram

- Ветка `claude/determined-mendel-z48lat`, равна `main` `08f2d6c` перед началом; план `85-launch-fixes.md` применён один раз, коммит на задачу. Миграций нет.
- Владелец 2026-12-10 («давай делай») из разбора координатора оставил три пункта; `/privacy` — «не нужно», чистку публичного репозитория — «не надо»; уведомления менеджерам вне админки и двухфакторный вход — без решения, не делались.
- Метки: следующее вовремя пришедшее сообщение клиента назначает ход и в диалоге с меткой `late_message`, `ai_budget`, `ai_no_key` или `channel_down` (`AiTurnSchedule.schedule`, `MARKS_THE_CUSTOMER_LIFTS`); метку снимает только ход (`AiTurns.#gate`, `#lift`) — там, где проверена её причина; причина осталась — метка и её время прежние. Подсказки админки, оповещения бюджета и ключа описывают это так.
- Экстренный стоп: `MessageSender.#claim` перед «печатает» и перед отправкой ответа AI (не `handoff_final`) читает `ai.enabled` из базы, выключатель номера и Instagram (`channelAiOff`); выключено — `stopAiReplies`. Подпись отменённого сообщения — «Отменено, клиенту не отправлено». `queueReply` тоже отказывает ответу AI в выключенном канале (`disabled`).
- Instagram: настройка `instagram.aiEnabled` (`switchSetting('instagram', true)`), читается из базы без кэша (`storedSetting`); выключатель в карточке Instagram и в «Настройки» → Instagram; новый диалог Instagram при выключенном — у менеджеров с заметкой (так же теперь и у выключенного номера WhatsApp).
- Проверено: см. «Выводы применения» плана.
- **Что проверить после выкладки.** (1) Опоздавшее сообщение: тестовый номер, отключить интернет на телефоне, написать, подождать дольше `whatsapp.maxReplyAgeMinutes` (или сверка после сбоя), включить — диалог «Ждёт менеджера»; написать ещё одно — бот отвечает одним ответом на оба, метка снята; то же, но перед вторым сообщением ответить из админки — бот молчит. (2) Выключить «AI отвечает клиентам», пока ответ бота ждёт в очереди (видно «В очереди»/«Отложено до…», удобно при пределе «Ответов бота клиенту в час» = 1): ответ не уходит, «Отменено, клиенту не отправлено», заметка «AI выключен…», диалог в «Сегодня» — «AI выключен»; включить обратно. (3) «Каналы» → Instagram → выключить «AI отвечает в Instagram»: написать в Direct — диалог сразу у менеджеров с заметкой, бот молчит, WhatsApp отвечает; «Вернуть AI» отказывает; включить — новые диалоги снова у бота, прежние — до «Вернуть AI»; журнал `instagram ai switched`.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| Часть 84 | Поиск выбранных отелей хранит до 1 200 строк в `offers`, каждое раскрытие карточки — отдельный сохранённый поиск; отдельной очистки нет | На решение владельца |
```

Стало:

```md
| Часть 84 | Поиск выбранных отелей хранит до 1 200 строк в `offers`, каждое раскрытие карточки — отдельный сохранённый поиск; отдельной очистки нет | На решение владельца |
| Часть 85 | Причина отмены ответа AI из-за выключения не пишется в `messages.cancel_reason` (новое значение — миграция проверки); видна заметкой системы, подпись отменённого — общая «Отменено, клиенту не отправлено» | Если владелец захочет отдельную подпись — добавляющая миграция `cancel_reason` |
| Часть 85 | Метка `ai_budget`/`ai_no_key`/`channel_down` при другой причине отказа хода остаётся прежней (например, бюджет свободен, но нет ключа — метка «предел» до следующего хода) | Не мешает |
| Часть 85 | Правка уже отвеченного сообщения в диалоге с такой меткой тоже назначает ход (через тот же `schedule`) | Не мешает |
| Часть 85 | Интеграционные тесты с `RETURNING old.mode` (PostgreSQL 18) на PostgreSQL 16 автора прогонялись с временной заменой `modeBefore` на подзапрос (в ветку не попала); на настоящем PostgreSQL 18 — CI | CI |
| Часть 85 | Не сделано по решению владельца: страница `/privacy`, чистка публичного репозитория. Без решения владельца: уведомления менеджерам вне админки, двухфакторный вход | Владелец |
```

- [ ] **Step 2: Проверки**

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm exec vitest run --project 'api (integration)' apps/api/test/ai-turn-schedule.int-spec.ts apps/api/test/late-messages.int-spec.ts apps/api/test/ai-replies.int-spec.ts apps/api/test/ai-turns.int-spec.ts apps/api/test/ai-turn.int-spec.ts apps/api/test/ai-turns-instagram-down.int-spec.ts apps/api/test/instagram-ai-switch.int-spec.ts apps/api/test/instagram-channel-api.int-spec.ts apps/api/test/message-sender.int-spec.ts apps/api/test/settings-api.int-spec.ts apps/api/test/conversation-modes.int-spec.ts   # на временном PostgreSQL 16
bash scripts/e2e-smoke.sh   # на временной базе
```

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 85 — before the live number: the bot answers after a mark, the emergency stop recalls the queue, the switch of Instagram"
```

## Выводы применения

- Номер части: перед началом и в конце (`git ls-tree origin/main …/2026-11-17-stage-10`, `origin/main` `08f2d6c`) последняя — 84, 85 свободен.
- **PostgreSQL 16 и `RETURNING old.mode`.** В среде автора только PostgreSQL 16 (доступа к apt.postgresql.org нет); `modeBefore` (`conversation-modes.ts`) читает `old.mode` — синтаксис PostgreSQL 18, и на 16 все пути, где менеджер берёт/возвращает/закрывает диалог, отвечает или передача AI (`#handOver`), падают с `42P01` (и на `main` до части). Для прогонов автор временно заменял `modeBefore` на подзапрос того же снимка (`(select c0.mode from conversations c0 where c0.id = "conversations"."id")`, скрипт вне репозитория) и возвращал после каждого прогона; в коммиты замена не попала (`grep -c old.mode` = 1). Без замены те же 11 файлов: `Tests  26 failed | 156 passed (182)` — все 26 только из-за `old.mode` (в том числе по одному новому тесту в `ai-turn-schedule`, `message-sender` и два в `instagram-ai-switch`); с заменой — `Tests  182 passed (182)`.
- Задача 1 применена один раз: `STEP=1` — `Test Files  3 failed (3)`, `Tests  13 failed | 28 passed (41)`: новые падают по делу (`expected [ [ 'late_message', false ], …(5) ] to deeply equal [ [ 'late_message', true ], …(5) ]`; `expected [] to have a length of 1 but got +0`; `expected { kind: 'none' } to deeply equal { kind: 'skipped', reason: 'budget' }` (второй ход — метка держала сообщение); то же `no_key`, `channel_down`; `ai-replies`: `expected { outcome: 'none' } to deeply equal { outcome: 'queued' }`), остальные 7 — `old.mode` на PostgreSQL 16. `STEP=3` — типы `api` без ошибок; с заменой `modeBefore` `ai-turn-schedule`, `ai-turns-instagram-down`, `ai-replies`, `late-messages`, `ai-turns`, `ai-turn` — `Test Files  6 passed (6)`, `Tests  82 passed (82)`. Коммит `2ca639f`.
- Задача 2 применена один раз: `STEP=1` — контракты `Tests  2 failed | 155 passed (157)`; `instagram-ai-switch`, `instagram-channel-api` — `Tests  8 failed | 12 passed (20)` (`expected { …(19) } to match object { mode: 'human', aiDueAt: null }`, `expected { kind: 'taken', … } to deeply equal { kind: 'skipped', reason: 'disabled' }`, `expected 'unchanged' to be 'ai_off'`, `expected { outcome: 'queued', … } to deeply equal { outcome: 'disabled' }`, `expected 404 to be 401`). `STEP=3` — типы `contracts`/`api`/`admin` без ошибок; `packages/contracts/src`, `channels-instagram`, `channels-page`, `apps/admin/src/settings` — `Test Files  47 passed (47)`, `Tests  643 passed (643)`; интеграционные `instagram-ai-switch`, `instagram-channel-api`, `ai-turns-instagram-down`, `two-whatsapp-numbers`, `settings-api`, `ai-turn-schedule`, `conversation-modes` (с заменой) — `Tests  102 passed (102)`. Линтер нашёл `no-unsafe-return` в `jobsOf` нового теста — `pool.query<{ state: string }>`, поправлено в плане. Коммит `016dc56`.
- Задача 3 применена один раз: `STEP=1` — `Tests  3 failed | 33 passed (36)` (`expected 'sent' to be 'cancelled'` ×3; тест `handoff_final` и ответа менеджера проходит и до кода — так и задумано). `STEP=3` — типы без ошибок; `message-sender`, `instagram-ai-switch`, `message-sender-pace`, `message-hold`, `ai-handoff`, `ai-reply-queueing`, `hotel-photos`, `contact-hour-limit`, `message-replies`, `instagram-pipeline`, `held-ai-replies` — `Test Files  11 passed (11)`, `Tests  92 passed (92)`. Тесты worker с настоящими настройками: `channel-pipeline`, `waha-pipeline`, `two-whatsapp-numbers` — `expected 'cancelled' to be 'sent'` (ответ AI ставился с заглушкой `ai.enabled`, а `message.send` worker читает базу, где AI выключен): в них сохраняется `ai.enabled` = true (правки добавлены в план, задача 3, шаг 3); после — `ai-reply-pipeline`, `channel-pipeline`, `load-channels`, `photo-pipeline`, `voice-pipeline`, `waha-pipeline`, `two-whatsapp-numbers`, `test-chat-runner`, `message-sender`, `instagram-ai-switch` — `Test Files  10 passed (10)`, `Tests  73 passed (73)`. Prettier переложил два места теста `message-sender` — поправлено в плане. Коммит `ca144f6`.
- Задача 4 применена один раз: `STEP=1` — `Unable to find role="switch" and name "AI отвечает в Instagram"`. `STEP=3` — `pnpm --filter @amin/admin typecheck` без ошибок; новый тест всё равно не находил выключатель: у Mantine подпись `Switch` оборачивает и подсказку, имя — «подпись + подсказка»; в тесте имя — `/^AI отвечает в Instagram/` (поправлено в плане). `apps/admin/src/pages`, `channels`, `settings`, `conversations` — `Test Files  65 passed (65)` после правки (до неё `1 failed | 64 passed`). Коммит `cb0cdc6`.
- Задача 5: документы. «План = дерево» (`check-plan.mjs`): 106 блоков, 4 расхождения — промежуточные правки, заменённые следующими задачами (импорт `numberAiOff` в `ai-turns.ts` задачи 1 → задача 2; `system-notes.ts` и импорт `channel-ai` в `conversation-modes.ts` задачи 2 → задача 3; файл `instagram-ai-switch.int-spec.ts` задачи 2 дополнен задачей 3). Проверки на всей ветке:
  - `pnpm test:unit` — `Test Files  450 passed (450)`, `Tests  4682 passed | 1 skipped (4683)`;
  - `pnpm typecheck`, `pnpm lint` — код 0; `pnpm format:check` — «All matched files use Prettier code style!»;
  - `pnpm build` — код 0;
  - интеграционные на PostgreSQL 16 во временной папке (`/tmp/pg85`, порт 55432, `uuidv7()` в `template1`; без `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`/`NODE_PATH`): 11 файлов шага 2 — `Tests  182 passed (182)` с заменой `modeBefore` (без неё — 26 падений `old.mode`, см. выше); файлы worker задачи 3 — `Tests  73 passed (73)`;
  - `bash scripts/e2e-smoke.sh` (та же база, собранный сервер): `migrate: "applied":113`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`.
- Полный `pnpm check` не запускался (интеграционные целиком в этой среде — часть 65); полный прогон на PostgreSQL 18 — CI. `ai-eval` не запускался (правила и сценарии не менялись). `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (как в частях 65, 73–84; вне репозитория).


## Исправление итоговой проверки

Итоговая проверка (opus, 2026-12-10, полная): обязательных замечаний к коду нет; вывод — «можно выкладывать перед боевым запуском». Координатор внёс одно замечание сам: в `apps/api/src/channels/instagram/instagram-channel-admin.ts` комментарий метода `disconnect` стоял над `change()` (два JSDoc подряд) — перенесён к `disconnect`; в блоке правки этого файла выше комментарий показан на прежнем месте. Поведение не менялось. Остальное из проверки — в «Переносы» README этапа (обрывок многочастного ответа при стопе; отложенный ответ при `ai_budget`; тест разделения каналов; заметка о выключенном канале).
