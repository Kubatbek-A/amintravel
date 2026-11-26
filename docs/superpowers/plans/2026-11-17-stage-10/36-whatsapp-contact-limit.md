# Этап 10, часть 36 — лимит сообщений контакту в час: ответы бота не зависают и не уходят вне контекста

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет отправку сообщений клиентам и схему базы (миграция 0076): после неё — одна итоговая проверка (opus). Полный `pnpm check` не запускается (задание координатора: он — на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`, «Задача 4» (диалог `01a21119-…` 26.11: два ответа бота ждали полчаса лимита «30 сообщений одному контакту в час», 15 мест из 30 заняли сообщения менеджера), пункты 1–5. Решения координатора за владельца (рекомендация задачи принята): лимит по умолчанию — 60; сообщения менеджера в лимит бота не считаются и им не задерживаются; список из нескольких частей — одно сообщение лимита; у отложенного сообщения в панели — «отложено до ЧЧ:ММ: лимит сообщений контакту в час»; ответ бота, отложенный лимитом надолго, — предупреждение менеджеру, а при новом сообщении клиента устаревшие отложенные ответы отменяются (подборка со списком не отменяется), бот отвечает один раз свежим ходом.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-36` от `main` (`e04d2664`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», миграция — `db:generate` и замена SQL, счётчики миграций — командами шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `e04d2664`)

1. **Темп.** `nextSendAt` (`apps/api/src/channels/send-pace.ts`) считает три предела: исходящие номера за минуту, исходящие одному диалогу за час (`whatsapp.sendsPerContactHour`), пауза после последнего исходящего диалога. «Ушедшим» считается исходящее `sent`/`delivered`/`read` и `queued` с `typing_until`. Автор не различается: сообщения менеджера (из панели и с телефона) занимают места лимита часа. Каждая часть списка (`#queueList` в `outgoing-messages.ts`, Instagram — несколько частей) и каждое фото (`#queuePhotos`) — отдельное сообщение и отдельное место.
2. **Отсрочка.** `MessageSender.#claim` откладывает сообщение заданием на время (`#deferTo`: `startAfter`), в журнал — `message deferred` с `until`; в базе у сообщения ничего не меняется — `queued` без `typing_until`. Сообщение за отложенным (порядок записи) ждёт «раньше идущего» и тоже откладывается до времени темпа. Причину отсрочки нигде не записывают.
3. **Панель.** `MessageView` (`packages/contracts/src/conversations.ts`) отдаёт `status`, `error`, `heldAt`; `StatusLine` (`apps/admin/src/conversations/message-item.tsx`) у `queued` без `heldAt` рисует часы «🕓» — отложенное лимитом выглядит как зависшее. Изменения сообщения панель узнаёт по триггеру `notify_message_change` (миграция 0018): статус или набор полей (`text`, `held_at`, `occurred_at`, `error`…); новое поле в этот набор надо добавить, иначе панель не обновится.
4. **История хода.** `AiContextBuilder.build` (`ai-context.ts`) берёт историю без `failed` и `cancelled`, но `queued` (отложенные, клиенту не ушедшие) — как сказанное ассистентом. Отменённый ответ модель не видит.
5. **Новое сообщение клиента.** `ConversationsStore.#record` в транзакции (строка диалога заблокирована её обновлением) ставит ход `AiTurnSchedule.schedule` — он возвращает время хода или `null` (диалог у менеджера, отметка внимания, AI выключен). Отложенные ответы бота при этом остаются в очереди и уйдут позже, после нового ответа или вместе с ним.
6. **Готовые средства предупреждения.** Отметки внимания диалога (`CONVERSATION_ATTENTIONS`, `channel_down` части 29) означают «ждёт менеджера» и останавливают бота (`OutgoingMessages`: `late`) — для предупреждения без остановки не годятся. `ChannelAlerts` (`channel-alerts.ts`) — оповещения канала целиком, не диалога. В шапке диалога есть узкие оранжевые строки `Notice` (`conversation-thread.tsx`: ошибка действия, отметка внимания).
7. **Настройка.** `whatsapp.sendsPerContactHour` — 1–120, по умолчанию 20 (`settings.ts` контракта, `SEND_PACE`); в базе хранится только значение, заданное в админке: на сервере 30 — задано вручную, новое значение по умолчанию его не меняет.
8. Последняя миграция `main` — 0075 (76 миграций; `when` 0075 — `1795692000000`).

## Решения автора

1. **Счёт часа** (п. 3, 4). Лимит часа считает только сообщения бота (автор не `manager`), группами: ответ бота и всё, что уходит с ним в одном ходе — части списка и фото, — одна группа (новое поле `messages.part_of` — id ответа; у самого ответа и у всех прочих сообщений пусто, группа — `coalesce(part_of, id)`). Время группы — её последнее ушедшее сообщение. Сообщение группы, которая уже начала уходить в этот час, лимитом часа не задерживается: подборка не застревает посередине. Фото в группу включены — это часть того же ответа (решение автора: «одно сообщение лимита» = один ответ бота; минута номера и пауза диалога на них действуют как раньше).
2. **Сообщения менеджера** (п. 3). Не считаются в лимит часа и сами им не задерживаются (`PacedMessage.manager`). Для них по-прежнему действуют: предел исходящих номера в минуту (`whatsapp.sendsPerMinute`, общий для всех диалогов и каналов), пауза между исходящими диалога с её случайной частью (`whatsapp.pauseSeconds`, `pauseJitterSeconds`; Instagram — не меньше 2 с), «печатает» и порядок сообщений диалога; удержание при неработающем канале и ограничениях WhatsApp (`heldAt`), лимит канала (`rateLimited`) — как раньше.
3. **Лимит по умолчанию** — 60 (контракт и `SEND_PACE`). Миграцию данных настроек не делаю: на сервере 30 задано в админке, его меняет координатор в разделе «Настройки» → «WhatsApp» (без выкладки). Подсказка настройки переписана: что считается и что нет.
4. **Время и причина отсрочки** (п. 1). Новое поле `messages.deferred_until`: `#deferTo` пишет время, когда отсрочку решил лимит часа (`paceWait` называет предел, `PaceLimit`: `minute`, `contact_hour`, `pause`), и стирает его при отсрочке по другой причине, при «печатает» и при отправке. Сообщение за отложенным лимитом (порядок записи) получает то же поле, если его время решил лимит часа. Пишется, только когда значение меняется (каждая запись — событие панели). Журнал: `message deferred` с `limit: 'contact_hour'`. Триггер `notify_message_change` (0076) сообщает панели и об изменении `deferred_until`. Контракт: `MessageView.deferredUntil` (только у `queued`), в панели — оранжевая строка «Отложено до 12:35: лимит сообщений контакту в час».
5. **Предупреждение менеджеру** (п. 2а). Отметку внимания не ставлю (она остановила бы бота). В шапке диалога — оранжевая строка `Notice`, пока у ответа бота отсрочка лимитом больше `LONG_DEFERRAL_MINUTES` = 5 минут от времени, когда он написан (константа контракта; считает админка по загруженным сообщениям): «Ответ бота отложен до ЧЧ:ММ…; если клиент напишет снова — отложенные отменятся и бот ответит заново; ваш ответ отменит их и передаст диалог вам».
6. **Устаревшие ответы** (п. 2б). `cancelStaleAiReplies` (`conversation-modes.ts`): новое сообщение клиента, на которое назначен ход (`schedule` вернул время), — если у диалога есть ответ бота, ждущий лимита часа (`deferred_until`), отменяются все ответы бота, ещё не начавшие «печатать», кроме последнего перед менеджером (`handoff_final`), — группами целиком и только группы без списка вариантов (номера списка — текущие для следующего хода, он уйдёт позже), ни одна часть которых не начала уходить. Статус `cancelled`, новое поле `messages.cancel_reason = 'stale'` (контракт `MessageView.cancelReason`; панель: «Не отправлено: устарело — клиент написал снова»). Задание отменённого сообщения приходит в своё время и ничего не шлёт (`#claim` шлёт только `queued`). Ответ, отложенный меньше чем на 5 минут, тоже отменяется: свежий ответ на всё сказанное лучше старого (стоимость — один ход модели). Без ответа, ждущего лимита часа, новое сообщение клиента ничего не отменяет — обычный порядок не меняется.
7. **История свежего хода.** Отменённые ответы история не берёт (что выяснено, п. 4), отмена — в транзакции сообщения клиента, до хода: модель не считает их сказанными и отвечает на оба сообщения клиента. Отдельной отметки для модели не нужно. Свежий ответ сам подчиняется лимиту часа: окно отмена не освобождает (считается ушедшее), он может быть отложен — тогда при следующем сообщении клиента отменится и он.
8. **Тесты** (п. 5). Новый файл с базой `contact-hour-limit.int-spec.ts`: 30 за час — 31-й откладывается до часа после самого старого из 30, время в базе, в журнале и в API диалога; 29 — 30-й уходит; 30 сообщений менеджера не задерживают ответ бота; 30 ответов бота не задерживают сообщение менеджера; ответ со списком из двух частей и фото — одно место; устаревшие ответы без списка отменяются при новом сообщении клиента, ход назначен, ответ со списком остаётся; без отсрочки ничего не отменяется. `change-notifications.int-spec` — событие панели об отсрочке. Админка: `conversation-deferred.spec.tsx`.

## Global Constraints

1. Полный `pnpm check` не запускается: `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ), `pnpm build`, `bash scripts/e2e-smoke.sh` (затронута админка), `check-files.mjs`.
2. Живые WhatsApp/WAHA, поставщики и модель не используются.
3. Миграция 0076 — три новых поля `messages` (без внешнего ключа у `part_of`: группа читается только внутри диалога, строки удаляются вместе с диалогом), проверка `cancel_reason`, новая версия функции `notify_message_change`; данных не меняет.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/36-whatsapp-contact-limit.md`, рабочая папка — корень ветки.

---

### Task 1: Поля сообщения, контракт, миграция 0076

**Files:**
- Modify: `packages/contracts/src/conversations.ts` (`MESSAGE_CANCEL_REASONS`, `LONG_DEFERRAL_MINUTES`, `MessageView.deferredUntil`, `cancelReason`), `apps/api/src/db/schema.ts` (`messages.partOf`, `deferredUntil`, `cancelReason`, `messages_cancel_reason_check`), `apps/api/src/conversations/conversations-reader.ts` (поля вида), `apps/admin/src/test/conversations.ts` (образец сообщения)
- Create: `apps/api/drizzle/0076_message_deferral.sql`, `apps/api/drizzle/meta/0076_snapshot.json` (drizzle-kit), запись `_journal.json`
- Test: `apps/api/test/change-notifications.int-spec.ts`, `apps/api/test/conversations-api.int-spec.ts`, счётчики миграций в `migrate.int-spec.ts`, `deals-transfer.int-spec.ts`, `hotel-tables.int-spec.ts`

- [ ] **Step 1: Тест события панели**

#### Правка `apps/api/test/change-notifications.int-spec.ts`

Было:

```ts
    expect(await announced()).toEqual([...held, ...held]);
  });
```

Стало:

```ts
    expect(await announced()).toEqual([...held, ...held]);
  });

  it('tells the panel when a message waits for the limit of a contact in an hour, and when the wait changes (stage 10, part 36)', async () => {
    const conversationId = await conversation();
    const messageId = await outgoing(conversationId, {});
    await announced();

    await db
      .update(messages)
      .set({ deferredUntil: new Date('2026-10-10T09:00:00Z') })
      .where(eq(messages.id, messageId));
    await db
      .update(messages)
      .set({ deferredUntil: new Date('2026-10-10T09:00:00Z') })
      .where(eq(messages.id, messageId));
    await db.update(messages).set({ deferredUntil: null }).where(eq(messages.id, messageId));

    const updated = { type: 'message.updated', conversationId, messageId, author: 'ai' };
    expect(await announced()).toEqual([updated, updated]);
  });
```

#### Правка `apps/api/test/conversations-api.int-spec.ts`

Было:

```ts
      status: 'received',
      error: null,
      heldAt: null,
      reaction: '👍',
```

Стало:

```ts
      status: 'received',
      error: null,
      heldAt: null,
      deferredUntil: null,
      cancelReason: null,
      reaction: '👍',
```

Применение: `node $T/apply-edits.mjs $P 1 . 1`. Тест не собирается без поля `deferredUntil` (типы) — проверяется после шага 3.

- [ ] **Step 2: Контракт, схема, вид сообщения**

#### Правка `packages/contracts/src/conversations.ts`

Было:

```ts
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
/**
 * `expired` — the file went
```

Стало:

```ts
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
/**
 * Why an outgoing message was cancelled, when it is not the usual reason (a manager took the
 * conversation): `stale` — an AI reply that waited for the limit of messages to a contact in an
 * hour, cancelled when the customer wrote again; the AI answers once more (stage 10, part 36).
 */
export const MESSAGE_CANCEL_REASONS = ['stale'] as const;
export type MessageCancelReason = (typeof MESSAGE_CANCEL_REASONS)[number];
/**
 * An AI reply held back by the limit of messages to a contact in an hour longer than this after it
 * was written is told to the manager (stage 10, part 36): it would go late, out of its time.
 */
export const LONG_DEFERRAL_MINUTES = 5;
/**
 * `expired` — the file went
```

#### Правка `packages/contracts/src/conversations.ts`

Было:

```ts
  /** It waits for the channel (the session does not work, or WhatsApp restricts the number). */
  heldAt: Iso.nullable(),
```

Стало:

```ts
  /** It waits for the channel (the session does not work, or WhatsApp restricts the number). */
  heldAt: Iso.nullable(),
  /**
   * A message still to go that waits for the limit of messages to a contact in an hour: when it may
   * go (stage 10, part 36). Null for any other.
   */
  deferredUntil: Iso.nullable(),
  /** A cancelled message: why, when not the usual reason (a manager took the conversation). */
  cancelReason: z.enum(MESSAGE_CANCEL_REASONS).nullable(),
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
/**
 * An attachment is `pending`
```

Стало:

```ts
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
/** Why an outgoing message was cancelled, past the usual reason (stage 10, part 36). */
export const MESSAGE_CANCEL_REASONS = ['stale'] as const;
export type MessageCancelReason = (typeof MESSAGE_CANCEL_REASONS)[number];
/**
 * An attachment is `pending`
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    handoffFinal: boolean('handoff_final').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('messages_channel_external_id_key').on(t.channel, t.externalId),
```

Стало:

```ts
    handoffFinal: boolean('handoff_final').notNull().default(false),
    /**
     * The AI's reply this message goes with (stage 10, part 36): a part of its list or a photo
     * after it, queued in the same turn. The reply and what goes with it are one message of the
     * limit of a contact in an hour (paceWait), and a stale reply is cancelled with them whole
     * (cancelStaleAiReplies). Empty for the reply itself and for every other message. No foreign
     * key: it is read within its conversation only, and goes with it.
     */
    partOf: uuid('part_of'),
    /**
     * A message still to go that waits for the limit of messages to a contact in an hour: when it
     * may go (stage 10, part 36; message.send writes it, the panel shows it). Empty otherwise —
     * cleared when it waits for anything else, is typed or sent.
     */
    deferredUntil: timestamp('deferred_until', { withTimezone: true }),
    /** A cancelled message: why, past the usual reason (stage 10, part 36: `stale`). */
    cancelReason: text('cancel_reason', { enum: MESSAGE_CANCEL_REASONS }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('messages_channel_external_id_key').on(t.channel, t.externalId),
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    check('messages_handoff_final_check', sql`not ${t.handoffFinal} or ${t.author} = 'ai'`),
  ],
);
```

Стало:

```ts
    check('messages_handoff_final_check', sql`not ${t.handoffFinal} or ${t.author} = 'ai'`),
    check(
      'messages_cancel_reason_check',
      sql`${t.cancelReason} in ${sqlList(MESSAGE_CANCEL_REASONS)}`,
    ),
  ],
);
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
          heldAt: isoOrNull(message.heldAt),
          reaction: message.reaction,
```

Стало:

```ts
          heldAt: isoOrNull(message.heldAt),
          // Stage 10, part 36: the wait for the limit of a contact in an hour, why it was cancelled.
          deferredUntil: message.status === 'queued' ? isoOrNull(message.deferredUntil) : null,
          cancelReason: message.status === 'cancelled' ? message.cancelReason : null,
          reaction: message.reaction,
```

#### Правка `apps/admin/src/test/conversations.ts`

Было:

```ts
  heldAt: null,
  reaction: null,
  occurredAt: AT,
```

Стало:

```ts
  heldAt: null,
  deferredUntil: null,
  cancelReason: null,
  reaction: null,
  occurredAt: AT,
```

Применение: `node $T/apply-edits.mjs $P 1 . 2`.

- [ ] **Step 3: Миграция**

```bash
pnpm --filter @amin/contracts build >/dev/null
pnpm --filter @amin/api db:generate --name message_deferral 2>&1 | tail -2
```

Expected: drizzle-kit пишет `drizzle/0076_message_deferral.sql`, `meta/0076_snapshot.json` и запись в `_journal.json`. SQL заменяется на повторяемый (как 0067), с новой версией функции триггера 0018 (в набор полей `message.updated` добавлено `deferred_until`):

Замените содержимое `apps/api/drizzle/0076_message_deferral.sql`:

```sql
-- drizzle-kit (`db:generate --name message_deferral`) by schema.ts, then made safe to run again
-- (stage 10, part 36): the AI's reply a message goes with (`part_of`: the parts of its list and
-- its photos are one message of the limit of a contact in an hour with it), when a message that
-- waits for that limit may go (`deferred_until`, shown in the panel), and why a message was
-- cancelled (`cancel_reason`: `stale`). The panel is told of a change of `deferred_until` too: the
-- function of the trigger of migration 0018, with the field in the list of `message.updated`.
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "part_of" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "deferred_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "messages" DROP CONSTRAINT IF EXISTS "messages_cancel_reason_check";--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_cancel_reason_check" CHECK ("messages"."cancel_reason" in ('stale'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_message_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  kind text;
  held_changed boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    kind := 'message.created';
    held_changed := NEW.held_at IS NOT NULL;
  ELSE
    held_changed := OLD.held_at IS DISTINCT FROM NEW.held_at;
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      kind := 'message.status';
    ELSIF (OLD.text, OLD.edited_at, OLD.deleted_at, OLD.reaction, OLD.held_at, OLD.occurred_at,
           OLD.error, OLD.transcript, OLD.deferred_until)
        IS DISTINCT FROM (NEW.text, NEW.edited_at, NEW.deleted_at, NEW.reaction, NEW.held_at,
           NEW.occurred_at, NEW.error, NEW.transcript, NEW.deferred_until) THEN
      kind := 'message.updated';
    ELSE
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify(
    'amin_changes',
    json_build_object(
      'type', kind,
      'conversationId', NEW.conversation_id,
      'messageId', NEW.id,
      'author', NEW.author
    )::text
  );
  IF held_changed THEN
    PERFORM pg_notify(
      'amin_changes',
      json_build_object('type', 'channel.status', 'channel', NEW.channel)::text
    );
  END IF;
  RETURN NULL;
END;
$$;
```

`_journal.json` drizzle-kit пишет без перевода строки в конце — дописать: `printf '\n' >> apps/api/drizzle/meta/_journal.json`.

Счётчики миграций (0076 — 77-я миграция):

```bash
sed -i '' \
  -e "s/{ count: '76' }/{ count: '77' }/" \
  -e 's/{ applied: 76 }/{ applied: 77 }/' \
  -e 's/part 35a: 0074; part 35b: 0075\.$/part 35a: 0074; part 35b: 0075; part 36: 0076./' \
  -e 's/toEqual({ applied: 25 })/toEqual({ applied: 26 })/' \
  -e 's/toEqual({ applied: 22 })/toEqual({ applied: 23 })/' \
  -e 's/toEqual({ applied: 21 })/toEqual({ applied: 22 })/' \
  -e 's/toEqual({ applied: 16 })/toEqual({ applied: 17 })/' \
  -e 's/toEqual({ applied: 14 })/toEqual({ applied: 15 })/' \
  apps/api/test/migrate.int-spec.ts
sed -i '' \
  -e 's/part 35a: 0074; part 35b: 0075\.$/part 35a: 0074; part 35b: 0075; part 36: 0076./' \
  -e 's/{ applied: 30 }/{ applied: 31 }/' \
  apps/api/test/deals-transfer.int-spec.ts
sed -i '' \
  -e 's/compared (0075)\./compared (0075); part 36: the limit of a contact in an hour (0076)./' \
  -e 's/toBe(36)/toBe(37)/' \
  -e 's/{ applied: 36 }/{ applied: 37 }/' \
  apps/api/test/hotel-tables.int-spec.ts
grep -c "count: '77'" apps/api/test/migrate.int-spec.ts; grep -c "part 36: 0076" apps/api/test/migrate.int-spec.ts; grep -c "applied: 31\|part 36: 0076" apps/api/test/deals-transfer.int-spec.ts; grep -c "(0076)\|toBe(37)\|applied: 37" apps/api/test/hotel-tables.int-spec.ts
```

Expected: `4`, `6`, `2`, `3`.

Применение: `node $T/apply-step.mjs $P 1 3 .`; затем `pnpm --filter @amin/api db:check`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in change-notifications conversations-api migrate deals-transfer hotel-tables schema; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Коммит**

```bash
git add -A packages/contracts apps/api apps/admin/src/test
git commit -m "feat(channels): migration 0076 - the group of a reply, the wait for the limit of a contact in an hour and the stale cancel of a message, told to the panel

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Темп — лимит часа по ответам бота, отсрочка видна, устаревшие отменяются

**Files:**
- Modify: `apps/api/src/channels/send-pace.ts` (целиком: `paceWait`, `PaceLimit`, `PacedMessage`, `SEND_PACE.perContactHour` 60), `apps/api/src/channels/message-sender.ts` (`#claim`, `#deferTo`, журнал), `apps/api/src/channels/outgoing-messages.ts` (`part_of` у частей списка и фото), `apps/api/src/conversations/conversation-modes.ts` (`cancelStaleAiReplies`), `apps/api/src/conversations/conversations-store.ts` (отмена при новом сообщении клиента), `packages/contracts/src/settings.ts` (по умолчанию 60), `packages/contracts/src/settings.spec.ts`
- Create: `apps/api/test/contact-hour-limit.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/test/contact-hour-limit.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { MESSAGE_CANCEL_REASONS } from '@amin/contracts';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule, SAID } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsReader } from '../src/conversations/conversations-reader.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import * as schema from '../src/db/schema.js';
import { channelWatch, conversations, customers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9957${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** No limit but the contact's hour, no pause, no typing. */
const paceOf = (perContactHour: number): SendPace => ({
  perMinute: 1_000,
  perContactHour,
  gapMs: 0,
  gapJitterMs: 0,
});
const LIST = {
  kind: 'hotels' as const,
  text: '№1 Rixos 5★\n\n№2 Titanic 5★',
  count: 2,
  parts: ['№1 Rixos 5★', '№2 Titanic 5★'],
};

/**
 * The limit of messages to a contact in an hour (stage 10, part 36 — the dialogue of 26.11: two
 * replies of the AI waited half an hour, 15 of the 30 places taken by a manager): only the AI's
 * replies count, a reply with its list and photos is one, a manager waits for none of it, the
 * panel sees until when a message waits, and the customer's new message cancels the stale ones.
 */
describe('the limit of messages to a contact in an hour (stage 10, part 36)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let channel: TestChannel;
  const created = new Set<string>();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const settingsOf = (values: Record<string, unknown>) =>
    new SettingsService(
      {
        load: () => Promise.resolve(Object.entries(values).map(([key, value]) => ({ key, value }))),
      },
      { warn: () => undefined },
    );
  const allowListOf = (numbers: string[]) =>
    new ContactPolicy(settingsOf({ 'whatsapp.allowedNumbers': numbers }));
  const outgoing = (numbers: string[]) =>
    new OutgoingMessages(pool, allowListOf(numbers), queue, settingsStub({ 'ai.enabled': true }));
  const sender = (numbers: string[], pace: SendPace) =>
    new MessageSender(db, pool, [channel], allowListOf(numbers), queue, pace, logger);
  const reader = (numbers: string[]) => new ConversationsReader(db, allowListOf(numbers));
  const store = (numbers: string[]) =>
    new ConversationsStore(
      pool,
      allowListOf(numbers),
      new AiTurnSchedule(settingsStub({ 'ai.enabled': true }), queue, pool),
    );

  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-hour-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date(Date.now() - 2 * HOUR),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  /**
   * `count` outgoing messages gone out to the conversation, a minute apart from two minutes ago
   * back — none within the minute of the number, whose limit tests of other files keep. Their
   * times, latest first.
   */
  const goneOut = async (conversationId: string, count: number, author: 'ai' | 'manager') => {
    const times = Array.from(
      { length: count },
      (_, at) => new Date(Date.now() - (2 + at) * MINUTE),
    );
    await db.insert(messages).values(
      times.map((occurredAt) => ({
        conversationId,
        channel: 'whatsapp' as const,
        direction: 'out' as const,
        author,
        type: 'text' as const,
        text: 'Ответ',
        status: 'sent' as const,
        occurredAt,
      })),
    );
    return times;
  };
  const reply = async (phone: string, conversationId: string, text = 'Есть тур в Анталью') => {
    const outcome = await outgoing([phone]).queueReply({ conversationId, author: 'ai', text });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };
  /** The AI's reply with a list of two parts (and a photo): the ids of its messages, in order. */
  const replyWithList = async (phone: string, conversationId: string, photo = false) => {
    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: 'Нашла два варианта:',
      list: LIST,
      ...(photo ? { photos: { caption: 'Rixos', urls: ['https://example.test/rixos.jpg'] } } : {}),
    });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    const rows = await db
      .select({ id: messages.id, partOf: messages.partOf })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), eq(messages.status, 'queued')))
      .orderBy(asc(messages.createdAt), asc(messages.id));
    return rows;
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  /** When the jobs of the message start, earliest first. */
  const startsOf = async (messageId: string) =>
    (
      await db.execute<{ start_after: string }>(
        sql`SELECT start_after FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${messageId} ORDER BY start_after`,
      )
    ).rows.map((row) => new Date(row.start_after).getTime());
  const sentIds = () => channel.sent.map((message) => message.messageId);

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    // What a watchdog of another file recorded would hold the messages of this one.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  beforeEach(() => {
    channel = new TestChannel();
    lines.length = 0;
  });

  afterEach(async () => {
    if (created.size > 0) {
      const owned = await db
        .select({ id: messages.id, conversationId: messages.conversationId })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(inArray(conversations.customerId, [...created]));
      if (owned.length > 0) {
        const ids = owned.map((row) => row.id);
        const conversationIds = [...new Set(owned.map((row) => row.conversationId))];
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE (name = 'message.send' AND data ->> 'messageId' IN ${ids}) OR (name = 'ai.reply' AND data ->> 'conversationId' IN ${conversationIds})`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('has the reasons of a cancel of the contract', () => {
    expect([...MESSAGE_CANCEL_REASONS]).toEqual([...schema.MESSAGE_CANCEL_REASONS]);
  });

  it('lets the 30th message of an hour go, and defers the 31st until the oldest of the 30 is an hour old — the panel sees until when', async () => {
    const phone = numberOf();
    const roomy = await conversationWith(phone);
    await goneOut(roomy, 29, 'ai');
    const thirtieth = await reply(phone, roomy);
    await sender([phone], paceOf(30)).send(thirtieth, false);
    expect(sentIds()).toEqual([thirtieth]);

    // Another customer: one conversation of a contact in a channel.
    const other = numberOf();
    const full = await conversationWith(other);
    const times = await goneOut(full, 30, 'ai');
    const messageId = await reply(other, full);

    await sender([other], paceOf(30)).send(messageId, false);

    const until = new Date(times.at(-1)!.getTime() + HOUR);
    expect(sentIds()).toEqual([thirtieth]);
    expect((await messageOf(messageId)).deferredUntil).toEqual(until);
    expect(lines.at(-1)).toEqual({
      message: 'message deferred',
      fields: { messageId, until: until.toISOString(), limit: 'contact_hour' },
    });
    expect((await startsOf(messageId)).at(-1)).toBe(until.getTime());
    const page = await reader([other]).messages(full);
    expect(page!.messages.find((message) => message.id === messageId)).toMatchObject({
      status: 'queued',
      deferredUntil: until.toISOString(),
      cancelReason: null,
    });
  });

  it('counts no message of a manager: thirty of them in the hour hold no reply of the AI back', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await goneOut(conversationId, 30, 'manager');
    const messageId = await reply(phone, conversationId);

    await sender([phone], paceOf(30)).send(messageId, false);

    expect(sentIds()).toEqual([messageId]);
    expect((await messageOf(messageId)).deferredUntil).toBeNull();
  });

  it('holds no message of a manager back by the hour, thirty replies of the AI in it', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await goneOut(conversationId, 30, 'ai');
    const [manager] = await db
      .insert(schema.managers)
      .values({
        email: `hour-${randomUUID()}@example.test`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: schema.managers.id });
    try {
      const outcome = await outgoing([phone]).queueReply({
        conversationId,
        author: 'manager',
        managerId: manager!.id,
        text: 'Сейчас уточню',
      });
      if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);

      await sender([phone], paceOf(30)).send(outcome.messageId, false);

      expect(sentIds()).toEqual([outcome.messageId]);
    } finally {
      await db.delete(conversations).where(eq(conversations.id, conversationId));
      await db.delete(schema.managers).where(eq(schema.managers.id, manager!.id));
    }
  });

  it('counts a reply with the parts of its list and its photo as one message of the hour', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await goneOut(conversationId, 1, 'ai');
    const rows = await replyWithList(phone, conversationId, true);
    const [first, ...rest] = rows;
    expect(rows).toHaveLength(4);
    expect(rest.map((row) => row.partOf)).toEqual([first!.id, first!.id, first!.id]);
    expect(first!.partOf).toBeNull();
    const pace = paceOf(2);

    await sender([phone], pace).send(first!.id, false);
    for (const part of rest) await sender([phone], pace).send(part.id, false);

    expect(sentIds()).toEqual(rows.map((row) => row.id));
    // Two places of two: the one gone before and the reply with its list and photo.
    const next = await reply(phone, conversationId, 'Что-нибудь ещё?');
    await sender([phone], pace).send(next, false);
    expect(sentIds()).not.toContain(next);
    expect((await messageOf(next)).deferredUntil).not.toBeNull();
  });

  it('cancels the replies without a list held back by the hour once the customer writes again, and leaves the reply with a list: the turn that comes answers once', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await goneOut(conversationId, 1, 'ai');
    const plain = await reply(phone, conversationId);
    const rows = await replyWithList(phone, conversationId);
    const listed = rows.filter((row) => row.id !== plain).map((row) => row.id);
    expect(listed).toHaveLength(3);
    const pace = paceOf(1);
    await sender([phone], pace).send(plain, false);
    await sender([phone], pace).send(listed[0]!, false);
    await sender([phone], pace).send(listed[1]!, false);
    await sender([phone], pace).send(listed[2]!, false, false, undefined, 0, true);
    expect((await messageOf(plain)).deferredUntil).not.toBeNull();
    // The parts behind the reply wait for the same hour, and the panel sees it too.
    expect((await messageOf(listed[2]!)).deferredUntil).toEqual(
      (await messageOf(listed[0]!)).deferredUntil,
    );

    await store([phone]).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-hour-${randomUUID()}`,
      type: 'text',
      text: 'А на март есть?',
      occurredAt: new Date(),
    });

    // The reply with its list stays: its numbers are the current list the next turn reads.
    for (const id of listed) {
      expect(await messageOf(id)).toMatchObject({ status: 'queued', cancelReason: null });
    }
    expect(await messageOf(plain)).toMatchObject({
      status: 'cancelled',
      cancelReason: 'stale',
      deferredUntil: null,
    });
    const [row] = await db
      .select({ dueAt: conversations.aiDueAt })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    expect(row!.dueAt).not.toBeNull();
    // The turn reads the cancelled one as never said.
    const said = await db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), SAID));
    expect(said.map((message) => message.id)).not.toEqual(expect.arrayContaining([plain]));
    const page = await reader([phone]).messages(conversationId);
    expect(page!.messages.find((message) => message.id === plain)).toMatchObject({
      status: 'cancelled',
      cancelReason: 'stale',
      deferredUntil: null,
    });
    // Its job comes at its time: nothing goes.
    await sender([phone], pace).send(plain, false);
    expect(channel.sent.map((message) => message.messageId)).not.toContain(plain);
  });

  it('cancels nothing when no reply waits for the hour', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const messageId = await reply(phone, conversationId);

    await store([phone]).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-hour-${randomUUID()}`,
      type: 'text',
      text: 'И ещё вопрос',
      occurredAt: new Date(),
    });

    expect(await messageOf(messageId)).toMatchObject({ status: 'queued', cancelReason: null });
  });
});
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'whatsapp.sendsPerContactHour': 20,
```

Стало:

```ts
      'whatsapp.sendsPerContactHour': 60,
```

Применение: `node $T/apply-step.mjs $P 2 1 .`, `node $T/apply-edits.mjs $P 2 . 1`.

```bash
pnpm exec vitest run apps/api/test/contact-hour-limit.int-spec.ts 2>&1 | grep -E "Tests |✓|×|FAIL" | head -20
pnpm exec vitest run packages/contracts/src/settings.spec.ts 2>&1 | grep -E "Tests |FAIL"
```

Expected: падают 5 из 7 (отсрочка не записана, сообщения менеджера считаются и ждут часа, у частей списка нет `part_of`, отмены нет); `settings.spec` — 1 (по умолчанию 20).

- [ ] **Step 2: Темп**

Замените содержимое `apps/api/src/channels/send-pace.ts`:

```ts
import { and, desc, eq, gt, inArray, isNotNull, max, ne, or, sql } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { type Channel, messages } from '../db/schema.js';
import type { SettingsService } from '../settings/settings.service.js';

/**
 * How fast the number sends (spec, section 8; stage 3 plan, section 7 «Темп»): all outgoing
 * messages of the number in a minute, the AI's replies to one contact in an hour, and the pause
 * between two messages of one conversation with a random part. A message over a limit is not
 * dropped: its job starts again when the limit allows (`startAfter`), the worker never sleeps.
 */
export interface SendPace {
  perMinute: number;
  /**
   * The AI's replies to one contact in an hour (stage 10, part 36): a reply with the parts of its
   * list and its photos is one; a manager's messages do not count, nor wait for it.
   */
  perContactHour: number;
  /** The shortest pause between two outgoing messages of one conversation. */
  gapMs: number;
  /** Up to this much is added to the pause at random. */
  gapJitterMs: number;
  /**
   * How long the customer sees "typing…" before a reply (spec, section 8: a minimum that grows with
   * the length of the reply, with a random part). None: the reply goes at once, without typing.
   */
  typing?: TypingPace;
}

/** The time of typing: `minMs` plus `perCharMs` for each character, at most `maxMs`, plus jitter. */
export interface TypingPace {
  minMs: number;
  perCharMs: number;
  maxMs: number;
  jitterMs: number;
}

/**
 * The starting values, cautious (spec, question 7: WAHA advises 30–60 s between the first and the
 * second message and no more than 4 an hour to a contact who answered, too few for a dialog; the
 * values are tried on the test number). The defaults of the settings of the «WhatsApp» group
 * (stage 3, part 6) are these; paceOfSettings reads them. 60 replies an hour (stage 10, part 36:
 * 30 were spent in 25 minutes of a live dialogue, the owner's choice of the task of 26.11).
 */
export const SEND_PACE: SendPace = {
  perMinute: 6,
  perContactHour: 60,
  gapMs: 5_000,
  gapJitterMs: 5_000,
  // 2 s for a word, 8 s for a paragraph or more, and up to 1.5 s more at random.
  typing: { minMs: 2_000, perCharMs: 40, maxMs: 8_000, jitterMs: 1_500 },
};

/** What lengthens typing for each character of a reply, and its random part: code, not settings. */
const TYPING_PER_CHAR_MS = 40;
const TYPING_JITTER_MS = 1_500;

/**
 * The pace as the settings of the «WhatsApp» group give it, read for each message from the
 * settings' cache (stage 3, part 6; «Переносы из части 3»): a change applies within a minute. The
 * longest typing 0 — replies go at once, without "typing…"; a longest typing shorter than the
 * shortest is read as the shortest.
 */
export function paceOfSettings(settings: Pick<SettingsService, 'get'>): () => Promise<SendPace> {
  return async () => {
    const [perMinute, perContactHour, pause, pauseJitter, typingMin, typingMax] = await Promise.all(
      [
        settings.get('whatsapp.sendsPerMinute'),
        settings.get('whatsapp.sendsPerContactHour'),
        settings.get('whatsapp.pauseSeconds'),
        settings.get('whatsapp.pauseJitterSeconds'),
        settings.get('whatsapp.typingMinSeconds'),
        settings.get('whatsapp.typingMaxSeconds'),
      ],
    );
    return {
      perMinute,
      perContactHour,
      gapMs: pause * 1_000,
      gapJitterMs: pauseJitter * 1_000,
      typing:
        typingMax === 0
          ? undefined
          : {
              minMs: typingMin * 1_000,
              perCharMs: TYPING_PER_CHAR_MS,
              maxMs: Math.max(typingMin, typingMax) * 1_000,
              jitterMs: TYPING_JITTER_MS,
            },
    };
  };
}

/** The shortest pause between two messages of a conversation of Instagram (stage 9, part 3). */
export const INSTAGRAM_MIN_GAP_MS = 2_000;

/**
 * The pause before a part of a list after its first (stage 10, part 32b: the dialogue of 25.11 —
 * each part waited the pause of a message and typed itself whole, 13-24 s, the list took a minute).
 */
export const LIST_PART_GAP_MS = 1_500;

/**
 * The pace of a part of a list after its first (stage 10, part 32b): the limits of the number and
 * of the contact as they are, the pause LIST_PART_GAP_MS without a random part, no typing — the
 * customer saw the list come. Instagram's two seconds stay (paceOfChannel).
 */
export function listPartPace(pace: SendPace): SendPace {
  return {
    perMinute: pace.perMinute,
    perContactHour: pace.perContactHour,
    gapMs: LIST_PART_GAP_MS,
    gapJitterMs: 0,
  };
}

/**
 * The pace of a channel (stage 9, part 3): Instagram keeps INSTAGRAM_MIN_GAP_MS between two
 * messages of a conversation whatever the settings say — the parts of a list went back to back and
 * ran into its limit (code 4).
 */
export function paceOfChannel(channel: Channel, pace: SendPace): SendPace {
  return channel === 'instagram' && pace.gapMs < INSTAGRAM_MIN_GAP_MS
    ? { ...pace, gapMs: INSTAGRAM_MIN_GAP_MS }
    : pace;
}

/**
 * The name of the advisory lock under which a claim of message.send reads and takes the pace of
 * the channel's number (one per channel): the pace holds with any number of workers.
 */
export function paceLockName(channel: Channel): string {
  return `amin:send-pace:${channel}`;
}

/** How long typing shows before a reply of this text (0 without typing). */
export function typingTime(
  text: string,
  pace: SendPace,
  random: () => number = Math.random,
): number {
  if (pace.typing === undefined) return 0;
  const { minMs, perCharMs, maxMs, jitterMs } = pace.typing;
  return Math.min(maxMs, minMs + perCharMs * text.length) + Math.floor(random() * jitterMs);
}

/**
 * What counts as gone out: an outgoing message the channel took, whatever came of it after — and
 * one that is being typed (`queued` with `typing_until`), at the time it will go. Otherwise two
 * replies typed at once would both pass the pace and go out together.
 */
const TAKEN = ['sent', 'delivered', 'read'] as const;
const GONE_OUT = and(
  eq(messages.direction, 'out'),
  or(
    inArray(messages.status, [...TAKEN]),
    and(eq(messages.status, 'queued'), isNotNull(messages.typingUntil)),
  ),
);
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DEFER_TOLERANCE_MS = 1_000;

/** The limit that holds a message back (stage 10, part 36): the panel names the contact's hour. */
export type PaceLimit = 'minute' | 'contact_hour' | 'pause';

/** When a message may go, and which limit says so. */
export interface PaceWait {
  at: Date;
  limit: PaceLimit;
}

/**
 * The message whose time is asked (stage 10, part 36). `manager` — a manager's message: the limit
 * of a contact in an hour does not hold it back. `group` — the AI's reply it goes with
 * (`part_of`), or its own id: once a message of the group has gone out within the hour, the rest
 * of it waits for no hourly limit — a list never stops half sent.
 */
export interface PacedMessage {
  manager: boolean;
  group: string;
}

/**
 * When the next message of the conversation may go out, at `now` or later: the latest of the
 * moments each limit allows; null when it may go now. The time of a message that went out is
 * `occurred_at` (message.send sets it when typing begins — to when it will go — and again when it
 * sends). Reads by the indexes of migration 0014 and
 * by `messages (conversation_id, occurred_at, id)`.
 */
export async function nextSendAt(
  executor: Db | Tx,
  conversationId: string,
  pace: SendPace,
  now: Date,
  random: () => number = Math.random,
  message?: PacedMessage,
): Promise<Date | null> {
  return (await paceWait(executor, conversationId, pace, now, random, message))?.at ?? null;
}

/**
 * nextSendAt with the limit that decides it (stage 10, part 36): message.send writes the wait for
 * the contact's hour for the panel. The hour counts the AI's messages to the conversation by
 * groups (contactHourAt); `message` — the one asked about: a manager's skips the hour, one of a
 * group gone out already too. Of equal moments the limit named first wins: the minute, the hour,
 * the pause.
 */
export async function paceWait(
  executor: Db | Tx,
  conversationId: string,
  pace: SendPace,
  now: Date,
  random: () => number = Math.random,
  message?: PacedMessage,
): Promise<PaceWait | null> {
  const allowed: { at: number; limit: PaceLimit }[] = [];
  const [minute] = await executor
    .select({ at: messages.occurredAt })
    .from(messages)
    .where(and(GONE_OUT, gt(messages.occurredAt, new Date(now.getTime() - MINUTE_MS))))
    .orderBy(desc(messages.occurredAt))
    .offset(pace.perMinute - 1)
    .limit(1);
  if (minute !== undefined) allowed.push({ at: minute.at.getTime() + MINUTE_MS, limit: 'minute' });
  if (message?.manager !== true) {
    const hour = await contactHourAt(
      executor,
      conversationId,
      pace.perContactHour,
      new Date(now.getTime() - HOUR_MS),
      message?.group,
    );
    if (hour !== undefined) allowed.push({ at: hour.getTime() + HOUR_MS, limit: 'contact_hour' });
  }
  const [latest] = await executor
    .select({ at: max(messages.occurredAt) })
    .from(messages)
    .where(and(GONE_OUT, eq(messages.conversationId, conversationId)));
  if (latest?.at != null) {
    allowed.push({
      at: latest.at.getTime() + pace.gapMs + Math.floor(random() * pace.gapJitterMs),
      limit: 'pause',
    });
  }
  let first: { at: number; limit: PaceLimit } = { at: now.getTime(), limit: 'pause' };
  for (const one of allowed) if (one.at > first.at) first = one;
  // A job that waited for its time finds the random part of the pause drawn again: a second or
  // less of it is not worth another wait (and another `message deferred` line).
  return first.at - now.getTime() > DEFER_TOLERANCE_MS
    ? { at: new Date(first.at), limit: first.limit }
    : null;
}

/**
 * The time after which the contact's hour has room for one more (less an hour), or undefined
 * while it has room (stage 10, part 36): of the AI's messages gone out to the conversation since
 * `from` — not a manager's — the groups (a reply with the parts of its list and its photos, by
 * `part_of`), each at its latest message; the `limit`-th latest of them. Undefined as well when a
 * message of `group` has gone out since `from`: the rest of that reply follows it.
 */
async function contactHourAt(
  executor: Db | Tx,
  conversationId: string,
  limit: number,
  from: Date,
  group: string | undefined,
): Promise<Date | undefined> {
  const groupOf = sql`coalesce(${messages.partOf}, ${messages.id})`;
  const within = and(
    GONE_OUT,
    eq(messages.conversationId, conversationId),
    gt(messages.occurredAt, from),
    ne(messages.author, 'manager'),
  );
  if (group !== undefined) {
    const [own] = await executor
      .select({ id: messages.id })
      .from(messages)
      .where(and(within, sql`${groupOf} = ${group}::uuid`))
      .limit(1);
    if (own !== undefined) return undefined;
  }
  const at = max(messages.occurredAt);
  const [row] = await executor
    .select({ at })
    .from(messages)
    .where(within)
    .groupBy(groupOf)
    .orderBy(desc(at))
    .offset(limit - 1)
    .limit(1);
  return row?.at ?? undefined;
}
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  /** Outgoing messages to one customer in an hour. */
  'whatsapp.sendsPerContactHour': integerSetting(
    'whatsapp',
    { min: 1, max: 120, unit: 'count' },
    20,
  ),
```

Стало:

```ts
  /**
   * The AI's replies to one customer in an hour (stage 10, part 36: a reply with its list and its
   * photos is one; a manager's messages neither count nor wait for it; 60 — the owner's choice).
   */
  'whatsapp.sendsPerContactHour': integerSetting(
    'whatsapp',
    { min: 1, max: 120, unit: 'count' },
    60,
  ),
```

Применение: `node $T/apply-step.mjs $P 2 2 .`, `node $T/apply-edits.mjs $P 2 . 2`.

- [ ] **Step 3: Отправка, группа ответа, отмена устаревших**

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
import {
  listPartPace,
  nextSendAt,
  paceLockName,
  paceOfChannel,
  type SendPace,
  typingTime,
} from './send-pace.js';
```

Стало:

```ts
import {
  listPartPace,
  type PacedMessage,
  paceLockName,
  paceOfChannel,
  paceWait,
  type SendPace,
  typingTime,
} from './send-pace.js';
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
  | { deferred: Date }
  | { held: HoldReason };
```

Стало:

```ts
  | { deferred: Date; limit?: 'contact_hour' }
  | { held: HoldReason };
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
    if ('deferred' in claim) {
      this.logger.info({ messageId, until: claim.deferred.toISOString() }, 'message deferred');
      return;
    }
```

Стало:

```ts
    if ('deferred' in claim) {
      this.logger.info(
        {
          messageId,
          until: claim.deferred.toISOString(),
          ...(claim.limit === undefined ? {} : { limit: claim.limit }),
        },
        'message deferred',
      );
      return;
    }
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
        handoffFinal: messages.handoffFinal,
        type: messages.type,
      })
```

Стало:

```ts
        handoffFinal: messages.handoffFinal,
        type: messages.type,
        partOf: messages.partOf,
      })
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
    let typeFirst = false;
    if (message.typingUntil === null) {
```

Стало:

```ts
    let typeFirst = false;
    // Stage 10, part 36: a manager's message waits for no hourly limit; the AI's counts with the
    // reply it goes with.
    const paced: PacedMessage = {
      manager: message.author === 'manager',
      group: message.partOf ?? messageId,
    };
    if (message.typingUntil === null) {
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
        const paceAt = await nextSendAt(tx, owner.conversationId, pace, now);
        const wait = orderWait(now.getTime() - message.createdAt.getTime());
        const at = Math.max(now.getTime() + wait, paceAt?.getTime() ?? 0);
        return this.#deferTo(tx, messageId, new Date(at), listPart);
      }
```

Стало:

```ts
        const paceAt = await paceWait(tx, owner.conversationId, pace, now, Math.random, paced);
        const wait = orderWait(now.getTime() - message.createdAt.getTime());
        const at = Math.max(now.getTime() + wait, paceAt?.at.getTime() ?? 0);
        // Behind a reply that waits for the contact's hour it waits for that hour too (the panel).
        const hourly = paceAt?.limit === 'contact_hour' && paceAt.at.getTime() >= at;
        return this.#deferTo(tx, messageId, new Date(at), listPart, hourly);
      }
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
      const paced = new Date();
      const deferred = await nextSendAt(tx, owner.conversationId, pace, paced);
      if (deferred !== null) return this.#deferTo(tx, messageId, deferred, listPart);
      // An AI reply: the customer saw "typing…" while its turn ran (stage 4, part 4) — only the rest.
      const typed = typingSince === undefined ? 0 : paced.getTime() - typingSince.getTime();
      const typing = Math.max(0, typingTime(outgoing.text, pace) - Math.max(0, typed));
      const until = new Date(paced.getTime() + typing);
      // From now on the message counts for the pace, at the time it will go.
      await tx
        .update(messages)
        .set({ typingUntil: until, occurredAt: until })
        .where(eq(messages.id, messageId));
```

Стало:

```ts
      const pacedAt = new Date();
      const deferred = await paceWait(tx, owner.conversationId, pace, pacedAt, Math.random, paced);
      if (deferred !== null) {
        return this.#deferTo(
          tx,
          messageId,
          deferred.at,
          listPart,
          deferred.limit === 'contact_hour',
        );
      }
      // An AI reply: the customer saw "typing…" while its turn ran (stage 4, part 4) — only the rest.
      const typed = typingSince === undefined ? 0 : pacedAt.getTime() - typingSince.getTime();
      const typing = Math.max(0, typingTime(outgoing.text, pace) - Math.max(0, typed));
      const until = new Date(pacedAt.getTime() + typing);
      // From now on the message counts for the pace, at the time it will go; it waits no more.
      await tx
        .update(messages)
        .set({ typingUntil: until, occurredAt: until, deferredUntil: null })
        .where(eq(messages.id, messageId));
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
    await tx
      .update(messages)
      .set({ sendingUntil: leaseEnd, occurredAt: now })
      .where(eq(messages.id, messageId));
```

Стало:

```ts
    await tx
      .update(messages)
      .set({ sendingUntil: leaseEnd, occurredAt: now, deferredUntil: null })
      .where(eq(messages.id, messageId));
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
  /** The message's job again at `at`; a part of a list stays one (stage 10, part 32b). */
  async #deferTo(tx: Tx, messageId: string, at: Date, listPart: boolean): Promise<Claim> {
    await this.queue.enqueue(
      messageSendQueue,
      { messageId, ...listPartOf(listPart) },
      { tx, startAfter: at },
    );
    return { deferred: at };
  }
```

Стало:

```ts
  /**
   * The message's job again at `at`; a part of a list stays one (stage 10, part 32b). `hourly` —
   * the limit of the contact's hour decides it (stage 10, part 36): the message keeps `at` as
   * `deferred_until` for the panel; any other wait clears it. Written only when it changes: each
   * write tells the open panels.
   */
  async #deferTo(
    tx: Tx,
    messageId: string,
    at: Date,
    listPart: boolean,
    hourly = false,
  ): Promise<Claim> {
    const until = hourly ? at : null;
    await tx
      .update(messages)
      .set({ deferredUntil: until })
      .where(
        and(
          eq(messages.id, messageId),
          until === null
            ? isNotNull(messages.deferredUntil)
            : or(isNull(messages.deferredUntil), ne(messages.deferredUntil, until)),
        ),
      );
    await this.queue.enqueue(
      messageSendQueue,
      { messageId, ...listPartOf(listPart) },
      { tx, startAfter: at },
    );
    return hourly ? { deferred: at, limit: 'contact_hour' } : { deferred: at };
  }
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
import { and, asc, eq, gt, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
```

Стало:

```ts
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
          await this.#queueList(
            tx,
            reply.conversationId,
            conversation.channel,
            reply.list,
            reply.handoff !== undefined,
            options.typingSince,
          );
```

Стало:

```ts
          await this.#queueList(
            tx,
            reply.conversationId,
            conversation.channel,
            reply.list,
            reply.handoff !== undefined,
            options.typingSince,
            message!.id,
          );
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
          await this.#queuePhotos(
            tx,
            reply.conversationId,
            conversation.channel,
            reply.photos,
            reply.handoff !== undefined,
          );
```

Стало:

```ts
          await this.#queuePhotos(
            tx,
            reply.conversationId,
            conversation.channel,
            reply.photos,
            reply.handoff !== undefined,
            message!.id,
          );
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
   * reply's does: the customer saw "typing…" all the turn long, the list goes right after the
   * reply. With the reply's `handoff_final`, as the photos.
   */
  async #queueList(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    list: ReplyList,
    handoffFinal: boolean,
    typingSince: Date | undefined,
  ): Promise<void> {
```

Стало:

```ts
   * reply's does: the customer saw "typing…" all the turn long, the list goes right after the
   * reply. With the reply's `handoff_final`, as the photos; its parts are of the reply
   * (`part_of` = `replyId`, stage 10, part 36): one message of the limit of a contact in an hour.
   */
  async #queueList(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    list: ReplyList,
    handoffFinal: boolean,
    typingSince: Date | undefined,
    replyId: string,
  ): Promise<void> {
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
          text,
          status: 'queued',
          occurredAt: sql`now()`,
          replyToId: null,
          handoffFinal,
        })
```

Стало:

```ts
          text,
          status: 'queued',
          occurredAt: sql`now()`,
          replyToId: null,
          handoffFinal,
          partOf: replyId,
        })
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
   * `handoff_final`: the AI's last messages go although the mode is `human` then.
   */
  async #queuePhotos(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    photos: ReplyPhotos,
    handoffFinal: boolean,
  ): Promise<void> {
```

Стало:

```ts
   * `handoff_final`: the AI's last messages go although the mode is `human` then. Of the reply
   * (`part_of` = `replyId`, stage 10, part 36), as the parts of its list.
   */
  async #queuePhotos(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    photos: ReplyPhotos,
    handoffFinal: boolean,
    replyId: string,
  ): Promise<void> {
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
          text: index === 0 ? photos.caption : null,
          status: 'queued',
          occurredAt: sql`now()`,
          replyToId: null,
          handoffFinal,
        })
```

Стало:

```ts
          text: index === 0 ? photos.caption : null,
          status: 'queued',
          occurredAt: sql`now()`,
          replyToId: null,
          handoffFinal,
          partOf: replyId,
        })
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
import { and, eq, isNull, notInArray, type SQL, sql } from 'drizzle-orm';
```

Стало:

```ts
import { and, eq, isNotNull, isNull, notInArray, type SQL, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
    .returning({ id: messages.id });
  return cancelled.length;
}

/**
 * Cancels the AI's last reply before a manager
```

Стало:

```ts
    .returning({ id: messages.id });
  return cancelled.length;
}

/**
 * Cancels the AI's replies of a conversation the customer's new message made stale (stage 10,
 * part 36 — the dialogue of 26.11: two replies waited half an hour for the limit of messages to a
 * contact in an hour and would have gone out of their time). Only while one of them waits for that
 * limit (`deferred_until`): then every reply of the AI not typed yet is cancelled, marked `stale`
 * for the panel — whole with its photos, and only a reply none of whose messages has begun to go
 * and with no list (its numbers are the current list the next turn reads: it goes later); never
 * the AI's last reply before a manager
 * (`handoff_final`). The turn the new message sets answers once: its history leaves the cancelled
 * out. In the caller's transaction, after the conversation's row is locked (the order of
 * message.send, which sends only a message still `queued`); the number cancelled.
 */
export async function cancelStaleAiReplies(tx: Tx, conversationId: string): Promise<number> {
  const [waiting] = await tx
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
        isNotNull(messages.deferredUntil),
      ),
    )
    .limit(1);
  if (waiting === undefined) return 0;
  const cancelled = await tx
    .update(messages)
    .set({ status: 'cancelled', cancelReason: 'stale', deferredUntil: null, heldAt: null })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
        eq(messages.handoffFinal, false),
        isNull(messages.typingUntil),
        isNull(messages.sendingUntil),
        sql`not exists (select 1 from messages g where g.conversation_id = messages.conversation_id and coalesce(g.part_of, g.id) = coalesce(messages.part_of, messages.id) and (g.status in ('sent', 'delivered', 'read') or (g.status = 'queued' and g.typing_until is not null)))`,
        // A reply with a list stays (its numbers are the current list the next turn reads).
        sql`not exists (select 1 from messages l where l.conversation_id = messages.conversation_id and l.part_of = coalesce(messages.part_of, messages.id) and l.type = 'text')`,
      ),
    )
    .returning({ id: messages.id });
  return cancelled.length;
}

/**
 * Cancels the AI's last reply before a manager
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
import {
  cancelHandoffReplies,
  cancelQueuedAiReplies,
  handToManagers,
  modeBefore,
} from './conversation-modes.js';
```

Стало:

```ts
import {
  cancelHandoffReplies,
  cancelQueuedAiReplies,
  cancelStaleAiReplies,
  handToManagers,
  modeBefore,
} from './conversation-modes.js';
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
          if (pace !== null && this.turns !== undefined) {
            // A fragment («C») waits longer for the rest (stage 10, part 34c).
            await this.turns.schedule(
              tx,
              conversation,
              pace,
              message.type === 'text' ? message.text : null,
            );
          }
```

Стало:

```ts
          if (pace !== null && this.turns !== undefined) {
            // A fragment («C») waits longer for the rest (stage 10, part 34c).
            const due = await this.turns.schedule(
              tx,
              conversation,
              pace,
              message.type === 'text' ? message.text : null,
            );
            // The AI's replies that wait for the limit of the contact's hour are stale now: the
            // turn that comes answers once, all of it (stage 10, part 36).
            if (due !== null) await cancelStaleAiReplies(tx, conversation);
          }
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run packages/contracts/src/settings.spec.ts apps/api/src/channels 2>&1 | grep -E "Test Files |Tests |FAIL"
for f in contact-hour-limit send-pace message-sender-pace message-sender message-hold message-replies ai-reply-queueing held-ai-replies hotel-photos instagram-pipeline conversations-store ai-handoff; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Коммит**

```bash
git add -A packages/contracts apps/api
git commit -m "feat(channels): the hour of a contact counts the AI's replies, a reply with its list and photos as one; a manager waits for none of it; the wait written for the panel; the stale replies cancelled when the customer writes again

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Панель — «отложено до», предупреждение, «устарело»

**Files:**
- Modify: `apps/admin/src/format.ts` (`formatTime`), `apps/admin/src/conversations/message-item.tsx` (`StatusLine`, `longDeferredReply`), `apps/admin/src/conversations/conversation-thread.tsx` (`DeferredNotice`), `apps/admin/src/i18n/ru.ts` (тексты, подсказка настройки)
- Create: `apps/admin/src/pages/conversation-deferred.spec.tsx`

- [ ] **Step 1: Тест**

Создайте `apps/admin/src/pages/conversation-deferred.spec.tsx`:

```tsx
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatTime } from '../format.js';
import {
  AT,
  conversation,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const later = (minutes: number) => new Date(Date.parse(AT) + minutes * 60_000).toISOString();

/**
 * A reply held back by the limit of messages to a contact in an hour (stage 10, part 36 — the
 * dialogue of 26.11: two replies looked hung for half an hour).
 */
describe('a message that waits for the limit of a contact in an hour', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows until when it waits, and tells the manager of a reply of the AI held back long', async () => {
    const until = later(37);
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e06',
        direction: 'out',
        author: 'ai',
        text: 'На какие даты смотреть Хайнань?',
        status: 'queued',
        deferredUntil: until,
      }),
    ]);
    renderApp(`/conversations/${ID}`);

    const [deferred] = await screen.findAllByRole('article');
    expect(
      within(deferred!).getByText(
        `Отложено до ${formatTime(until)}: лимит сообщений контакту в час`,
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(new RegExp(`^Ответ бота отложен до ${formatTime(until)}`, 'u')),
    ).toBeInTheDocument();
  });

  it('tells nothing of a short wait or of a manager’s message, and shows a stale reply as not sent', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e08',
        direction: 'out',
        author: 'manager',
        text: 'Сейчас уточню',
        status: 'queued',
        deferredUntil: later(40),
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e07',
        direction: 'out',
        author: 'ai',
        text: 'Есть тур',
        status: 'queued',
        deferredUntil: later(3),
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e06',
        direction: 'out',
        author: 'ai',
        text: 'На какие даты смотреть Хайнань?',
        status: 'cancelled',
        cancelReason: 'stale',
      }),
    ]);
    renderApp(`/conversations/${ID}`);

    const [stale, short] = await screen.findAllByRole('article');
    expect(
      within(stale!).getByText(
        'Не отправлено: устарело — клиент написал снова',
      ),
    ).toBeInTheDocument();
    expect(
      within(short!).getByText(
        `Отложено до ${formatTime(later(3))}: лимит сообщений контакту в час`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Ответ бота отложен/u)).not.toBeInTheDocument();
  });
});
```

Применение: `node $T/apply-step.mjs $P 3 1 .`.

```bash
pnpm exec vitest run apps/admin/src/pages/conversation-deferred.spec.tsx 2>&1 | grep -E "Tests |FAIL|Error" | head -5
```

Expected: падает (нет `formatTime`).

- [ ] **Step 2: Время, строка состояния, предупреждение**

#### Правка `apps/admin/src/format.ts`

Было:

```ts
/** `2026-10-06T20:30:00Z` → `7 октября 2026 г. в 02:30` (Bishkek time). */
export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}
```

Стало:

```ts
/** `2026-10-06T20:30:00Z` → `7 октября 2026 г. в 02:30` (Bishkek time). */
export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

const timeFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

/** `2026-11-26T06:35:12Z` → `12:35` (Bishkek time; stage 10, part 36). */
export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}
```

#### Правка `apps/admin/src/conversations/message-item.tsx`

Было:

```ts
import {
  type AttachmentView,
  EDIT_WINDOW_MINUTES,
  type MessageStatus,
```

Стало:

```ts
import {
  type AttachmentView,
  EDIT_WINDOW_MINUTES,
  LONG_DEFERRAL_MINUTES,
  type MessageStatus,
```

#### Правка `apps/admin/src/conversations/message-item.tsx`

Было:

```ts
import { formatDateTime } from '../format.js';
```

Стало:

```ts
import { formatDateTime, formatTime } from '../format.js';
```

#### Правка `apps/admin/src/conversations/message-item.tsx`

Было:

```tsx
  if (message.status === 'queued' && message.heldAt !== null) {
    return (
      <Text size="xs" c="orange">
        {t('conversations.message.held')}
      </Text>
    );
  }
```

Стало:

```tsx
  if (message.status === 'queued' && message.heldAt !== null) {
    return (
      <Text size="xs" c="orange">
        {t('conversations.message.held')}
      </Text>
    );
  }
  // Stage 10, part 36: it waits for the limit of a contact in an hour, not hung.
  if (message.status === 'queued' && message.deferredUntil !== null) {
    return (
      <Text size="xs" c="orange">
        {t('conversations.message.deferred', { time: formatTime(message.deferredUntil) })}
      </Text>
    );
  }
  if (message.status === 'cancelled' && message.cancelReason === 'stale') {
    return (
      <Text size="xs" c="dimmed">
        {t('conversations.message.stale')}
      </Text>
    );
  }
```

#### Правка `apps/admin/src/conversations/message-item.tsx`

Было:

```ts
/**
 * Whether the manager `managerId` may edit the message now: their own text sent from the panel,
```

Стало:

```ts
/**
 * The first reply of the AI, of `messages` oldest first, that waits for the limit of a contact in
 * an hour longer than LONG_DEFERRAL_MINUTES after it was written (stage 10, part 36): it would go
 * late, and the manager is told so. Not held for the channel; undefined for none.
 */
export function longDeferredReply(messages: readonly MessageView[]): MessageView | undefined {
  return messages.find(
    (message) =>
      message.author === 'ai' &&
      message.status === 'queued' &&
      message.heldAt === null &&
      message.deferredUntil !== null &&
      Date.parse(message.deferredUntil) - Date.parse(message.occurredAt) >
        LONG_DEFERRAL_MINUTES * 60_000,
  );
}

/**
 * Whether the manager `managerId` may edit the message now: their own text sent from the panel,
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```ts
import { useCurrentManager } from '../auth/session.js';
import { ConversationBadges } from './conversation-badges.js';
```

Стало:

```ts
import { useCurrentManager } from '../auth/session.js';
import { formatTime } from '../format.js';
import { ConversationBadges } from './conversation-badges.js';
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```ts
import { MessageItem } from './message-item.js';
```

Стало:

```ts
import { longDeferredReply, MessageItem } from './message-item.js';
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
/** A narrow line under the header: what needs attention, or what failed; it can be hidden. */
```

Стало:

```tsx
/**
 * A reply of the AI held back by the limit of messages to a contact in an hour for long (stage 10,
 * part 36): the manager is told it goes late, and what the customer's new message or their own
 * reply does to it. Read from the messages loaded (the query the list shares).
 */
function DeferredNotice({ conversationId }: { conversationId: string }) {
  const { t } = useTranslation();
  const messages = useMessages(conversationId);
  const deferred = longDeferredReply(
    (messages.data?.pages ?? []).flatMap((page) => page.messages).reverse(),
  );
  if (deferred?.deferredUntil == null) return null;
  return (
    <Notice color="orange">
      {t('conversations.conversation.deferredNotice', {
        time: formatTime(deferred.deferredUntil),
      })}
    </Notice>
  );
}

/** A narrow line under the header: what needs attention, or what failed; it can be hidden. */
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
            {t(`conversations.conversation.attentionText.${current.attention}`)}
          </Notice>
        )}
```

Стало:

```tsx
            {t(`conversations.conversation.attentionText.${current.attention}`)}
          </Notice>
        )}
        {!erased && <DeferredNotice conversationId={current.id} />}
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      held: 'Ждёт канала: уйдёт, когда WhatsApp снова примет сообщения.',
      reason: 'Причина: {{reason}}',
```

Стало:

```ts
      held: 'Ждёт канала: уйдёт, когда WhatsApp снова примет сообщения.',
      // Stage 10, part 36: MessageView.deferredUntil and cancelReason `stale`.
      deferred: 'Отложено до {{time}}: лимит сообщений контакту в час',
      stale: 'Не отправлено: устарело — клиент написал снова',
      reason: 'Причина: {{reason}}',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      // Why the conversation waits for a manager (CONVERSATION_ATTENTIONS, @amin/contracts).
      attentionText: {
```

Стало:

```ts
      // A reply of the AI held back long by the limit of a contact in an hour (stage 10, part 36).
      deferredNotice:
        'Ответ бота отложен до {{time}}: лимит сообщений контакту в час, он уйдёт с опозданием. Если клиент напишет снова, отложенные ответы отменятся и бот ответит один раз заново; ваш ответ отменит их и передаст диалог вам.',
      // Why the conversation waits for a manager (CONVERSATION_ATTENTIONS, @amin/contracts).
      attentionText: {
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        sendsPerContactHour: {
          label: 'Сообщений клиенту в час',
          hint: 'Сколько сообщений уходит одному клиенту за час. WAHA советует не больше 4 в час тем, кто ответил; меньшее значение замедлит переписку. Настройка действует на все каналы (WhatsApp и Instagram).',
        },
```

Стало:

```ts
        sendsPerContactHour: {
          label: 'Ответов бота клиенту в час',
          hint: 'Сколько ответов бота уходит одному клиенту за час. Ответ со списком вариантов и фото считается одним; сообщения менеджера не считаются и этим пределом не задерживаются. Ответ сверх предела ждёт, в диалоге видно, до какого времени. Чем больше значение, тем выше риск ограничений со стороны WhatsApp (точного порога он не публикует). Настройка действует на все каналы (WhatsApp и Instagram).',
        },
```

Применение: `node $T/apply-edits.mjs $P 3 . 2`.

- [ ] **Step 3: Тесты проходят, типы**

```bash
pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/admin/src/pages/conversation-deferred.spec.tsx apps/admin/src/pages/conversations-page.spec.tsx apps/admin/src/pages/conversation-ticks.spec.tsx apps/admin/src/pages/conversation-attention.spec.tsx apps/admin/src/settings 2>&1 | grep -E "Test Files |Tests |FAIL"
```

Expected: `types-ok`; проходят.

- [ ] **Step 4: Коммит**

```bash
git add -A apps/admin
git commit -m "feat(admin): a message waiting for the limit of a contact in an hour shows until when, a reply of the AI held back long is told to the manager, a stale one shows as not sent

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Документы и итоговые проверки

- [ ] **Step 1: README и карта этапа**

#### Правка `README.md`

Было:

```markdown
сообщений одному клиенту в час (`whatsapp.sendsPerContactHour`, 1–120, 20)
```

Стало:

```markdown
ответов бота одному клиенту в час (`whatsapp.sendsPerContactHour`, 1–120, 60; этап 10, часть 36: ответ со списком и фото — одно, сообщения менеджера не считаются и не ждут; у отложенного в диалоге — «отложено до ЧЧ:ММ», новое сообщение клиента отменяет отложенные ответы бота, и он отвечает заново)
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
Eval ru-144, ru-145 | `stage-10-part-35` |

## Итоги частей
```

Стало:

```markdown
Eval ru-144, ru-145 | `stage-10-part-35` |
| 36 | `36-whatsapp-contact-limit.md` | Задача 4 (26.11: два ответа бота ждали полчаса лимита «30 сообщений контакту в час», 15 мест заняли сообщения менеджера), пункты 1–5; решения координатора за владельца. Лимит часа (`paceWait`, `contactHourAt`) считает только ответы бота, группами: ответ с частями списка и фото — одно место (`messages.part_of`); группа, начавшая уходить, лимитом не держится; сообщения менеджера не считаются и не ждут часа (минута номера, пауза, порядок, удержание канала — как раньше). По умолчанию 60 (на сервере 30 задано в админке — менять там). Отсрочку лимитом часа `message.send` пишет в `messages.deferred_until` (журнал `limit: contact_hour`, триггер панели 0076), `MessageView.deferredUntil` — «Отложено до ЧЧ:ММ: лимит сообщений контакту в час»; ответ бота, отложенный больше 5 минут (`LONG_DEFERRAL_MINUTES`), — оранжевая строка в шапке диалога. Новое сообщение клиента с назначенным ходом отменяет ещё не печатавшиеся ответы бота, пока один из них ждёт часа (`cancelStaleAiReplies`, ответ со списком остаётся, `cancel_reason: stale`, «Не отправлено: устарело»); история хода их не берёт. Миграция 0076 | `stage-10-part-36` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
| Часть 35b | Сравнение без отеля не учитывает бюджет и питание по правилу турфирмы (`search.defaultMeals`): цены «от» — самые дешёвые по всем питаниям | Если владелец попросит правило турфирмы и в сравнении |
```

Стало:

```markdown
| Часть 35b | Сравнение без отеля не учитывает бюджет и питание по правилу турфирмы (`search.defaultMeals`): цены «от» — самые дешёвые по всем питаниям | Если владелец попросит правило турфирмы и в сравнении |
| Часть 36 | Значение `whatsapp.sendsPerContactHour` на сервере (30) задано в админке, новое значение по умолчанию (60) его не меняет | Координатор меняет в «Настройки» → «WhatsApp» после выкладки |
| Часть 36 | Свежий ответ после отмены устаревших сам подчиняется лимиту часа (окно отмена не освобождает): при полном окне он тоже ждёт, предупреждение в панели остаётся | Если в журналах будут `message deferred` с `limit: contact_hour` у свежих ответов |
| Часть 36 | Отложенный ответ, на который клиент больше не пишет, всё равно уходит в своё время (с предупреждением менеджеру); срока, после которого он сам отменяется, нет | Если владелец попросит не отправлять ответы старше N минут |
| Часть 36 | Отметки «ответ бота отложен» в списке диалогов нет — только в шапке открытого диалога | Если менеджеры будут пропускать такие диалоги |
```

Применение: `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Итоговые проверки части**

```bash
pnpm typecheck 2>&1 | grep -E "Done|error"
git diff --name-only e04d2664 -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only e04d2664 -- '*.ts' '*.tsx' '*.json' '*.md' | xargs pnpm exec prettier --check
pnpm exec vitest run apps/api/src/channels apps/api/src/conversations packages/contracts apps/admin/src/pages/conversation apps/admin/src/settings 2>&1 | grep -E "Test Files |Tests |FAIL"
for f in contact-hour-limit today alerts-api whatsapp-watchdog customer-erase-api test-chat-runner; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
pnpm build 2>&1 | tail -3
bash scripts/e2e-smoke.sh 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; тесты проходят; `pnpm build` — Done; e2e-smoke — проходит; `check-files.mjs` — 0 расхождений.

- [ ] **Step 3: Коммит**

```bash
git add -A README.md docs
git commit -m "docs: stage 10 part 36 - the limit of a contact in an hour: the AI's replies only, a list as one, the wait shown, the stale replies cancelled

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Что сделать координатору на сервере

1. Миграция 0076: у `messages` поля `part_of`, `deferred_until`, `cancel_reason`, проверка `messages_cancel_reason_check`; функция `notify_message_change` содержит `deferred_until` (`select prosrc from pg_proc where proname = 'notify_message_change'`).
2. «Настройки» → «WhatsApp» → «Ответов бота клиенту в час»: на сервере 30 (задано вручную) — поставить 60 (решение владельца по рекомендации задачи; без выкладки).
3. Журнал `worker`: `message deferred` с `limit: "contact_hour"` — только у ответов бота; у сообщений менеджера такого нет.
4. Тестовый диалог (живой номер владельца, по желанию): после выкладки отложенное сообщение в панели — «Отложено до ЧЧ:ММ…», а не «🕓».

## Не проверено

- Живьём (WhatsApp, модель) ничего не запускалось: отмена устаревших и свежий ход проверены тестами с базой (ход назначен, отменённые не входят в сказанное), сам ответ модели — нет.
- Число сообщений, после которого WhatsApp ограничивает номер, неизвестно (не публикуется): 60 в час — решение владельца по рекомендации задачи.

## Настоящие выводы

Применено один раз к `stage-10-part-36` от `main` (`e04d2664`), 2026-11-26. Коммиты: `be1c0f3a` (задача 1), `5e53141d` (2), `64f1eaf7` (3), затем документы (4).

**Задача 1.** `db:generate` написал те же четыре строки, что в плане (без `IF NOT EXISTS`), `when` журнала — `1795696843457`; SQL заменён. Команды счётчиков: `4`, `6`, `2`, `3`; `db:check` — «Everything's fine». После: `types-ok` (api, admin); с базой `change-notifications` 7/7, `conversations-api` 15/15, `migrate` 29/29, `deals-transfer` 22/22, `hotel-tables` 7/7, `schema` 12/12.

**Задача 2.** Тесты падают: `contact-hour-limit.int-spec` — 5 из 7 (проходили только проверка причин отмены и «ничего не отменяет»), `settings.spec` — 1 из 137. При применении: в первом тесте второй диалог был у того же номера (один диалог контакта в канале — тот же диалог, 60 сообщений, отсрочка на 15 минут позже ожидаемой): второй диалог — у другого номера (в плане и коде). После: `types-ok`; `settings.spec` и `apps/api/src/channels` — 34 файла, 461/461; с базой `contact-hour-limit` 7/7, `send-pace` 8/8, `message-sender-pace` 9/9, `message-sender` 28/28, `message-hold` 11/11, `message-replies` 4/4, `ai-reply-queueing` 10/10, `held-ai-replies` 3/3, `hotel-photos` 4/4, `instagram-pipeline` 1/1, `conversations-store` 13/13, `ai-handoff` 6/6.

**Задача 3.** Тест падает: `conversation-deferred.spec` — 2 из 2 (`formatTime is not a function`, нет строки «устарело»). После: `types-ok`; `conversation-deferred`, `conversations-page`, `conversation-ticks`, `conversation-attention`, `settings` — 9 файлов, 123/123.

**Задача 4.** `pnpm typecheck` — Done (contracts, admin, api); eslint — чисто; prettier — переносы в `conversation-deferred.spec.tsx` (импорт, строка «устарело») и `contact-hour-limit.int-spec.ts` (`Array.from`) — в плане и коде. `apps/api/src/channels` + `conversations` + `packages/contracts` + `apps/admin/src/pages/conversation*` + `settings` — 95 файлов, 937/937. С базой: `contact-hour-limit` 7/7, `today` 58/58, `alerts-api` 15/15, `whatsapp-watchdog` 30/30, `customer-erase-api` 14/14, `test-chat-runner` 12/12. `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`). `e2e-smoke.sh` — 4 passed, error lines 0. `check-files.mjs` — 4 файла, 0 расхождений. Полный `pnpm check` не запускался (задание координатора).

## Исправления итоговой проверки

**1. Номера вариантов после отмены.** `ConversationOffers.number` делает список текущим ещё во время хода, без связи с доставкой: отменённый ответ со списком оставил бы следующему ходу номера, которых клиент не видел.

Было: `cancelStaleAiReplies` отменял и ответ со списком, группой целиком.
Стало: в `where` добавлено `not exists (select 1 from messages l where l.conversation_id = messages.conversation_id and l.part_of = coalesce(messages.part_of, messages.id) and l.type = 'text')` — часть-список (`part_of` не пуст, `type = 'text'`; фото — `image`, сам ответ — `part_of` пуст) оставляет всю группу в очереди, она уйдёт позже, номера верны. Ответы без списка отменяются как раньше. Тест в `contact-hour-limit.int-spec.ts` переписан: ответ без списка -> `cancelled`/`stale`, ответ со списком и его части -> `queued`. Тест падал на старом коде (`expected ... to match object { status, cancelReason }`), с исправлением проходит.

**2. `deferred_until` после удержания каналом.**
Было: `.set({ heldAt: now })` в ветке `held` метода `#claim`.
Стало: `.set({ heldAt: now, deferredUntil: null })` — удержанное каналом сообщение не считается ждущим часа и не вызывает отмену. Тест `clears the wait for the hour of a message the channel holds` в `message-hold.int-spec.ts` падал, теперь проходит.

**3. Надпись.**
Было: «Не отправлено: устарело — клиент написал снова, бот ответит заново».
Стало: «Не отправлено: устарело — клиент написал снова» (бот может не ответить: бюджет, постоянный клиент, нет ключа). `ru.ts` и `conversation-deferred.spec.tsx` изменены.

Проверки: `pnpm typecheck` — Done; eslint чисто; prettier применён. С базой по одному файлу: `contact-hour-limit` 7/7, `message-sender` 28/28, `message-sender-pace` 9/9, `message-hold` 12/12, `send-pace` 8/8; `conversation-deferred.spec` 2/2. Полный `pnpm check` не запускался.
