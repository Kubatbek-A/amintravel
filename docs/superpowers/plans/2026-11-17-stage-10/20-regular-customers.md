# Этап 10, часть 20 — постоянные клиенты: AI им не отвечает

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть содержит миграцию и доступ — после автора одна итоговая проверка (opus) и одно исправление.

**Источник.** `.claude/tasks/task.md`, «Задача 5. Не отвечать постоянным клиентам» — все пункты «Что сделать»; задание координатора 2026-11-20 (поле у клиента, действие, админка, настройка-список, объединение, Instagram, тесты).

**Как сделан план.** Текст плана написан целиком до кода; затем применён ОДИН раз к ветке `stage-10-part-20` от `main` `1bf3dd65` задача за задачей: новые файлы — `apply-step.mjs <план> <задача> <шаг> <каталог>`, правки — `apply-edits.mjs <план> <задача> <каталог> <шаг>` (`.superpowers/stage3-wip/plan-tools/`), коммит на задачу. Второго прогона нет. По решению владельца 2026-11-19 полный `pnpm check` автор не запускает: в конце — типы всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (интеграционные с базой — тоже), тесты админки одним прогоном, `pnpm build`.

## Что меняется

**Отметка клиента** `customers.ai_off` (миграция **0060**, булево, по умолчанию `false`) — «AI не отвечает этому клиенту». Отдельных колонок «кто и когда» нет: историю ведут системные заметки в диалогах (как при взятии диалога, `addModeNote`).

**Включена — каждый диалог клиента в любом канале у менеджеров:**

- новый диалог создаётся сразу в режиме менеджера (`ConversationsStore.#conversationOf`, как для `preexisting`);
- диалог в режиме AI переходит менеджерам тем же способом, что при взятии (`handToManagers` в `conversation-modes.ts` — те же шаги, что `takeOver`: режим `human` и время смены режима, неотправленные ответы AI отменяются `cancelQueuedAiReplies`; если отметку поставил менеджер — диалог и его ничьи заявки назначаются ему, пометка «ждёт менеджера» снимается, как при взятии);
- назначенный ход AI не начинается: задание `ai.reply` находит диалог не в режиме AI (`not_ai`); если отметку поставили между назначением хода и его началом, а диалог ещё в режиме AI (гонка; другой канал) — новая причина отказа `regular` в `AiTurns.#gate` (сразу после «закрыт»), и диалог тут же переходит менеджерам с заметкой. Идущий ход доработает, как при взятии менеджером: его ответ, поставленный в очередь после перехода, не уходит, если он был в очереди в момент перехода (`cancelQueuedAiReplies`) — механика взятия не меняется;
- новое сообщение клиента ход AI не назначает (`AiTurnSchedule.schedule` пишет только для режима AI);
- `returnToAi` отказывает: исход `ai_off`, API — 409 `CONVERSATION_AI_OFF`; в админке «Вернуть AI» отключена с подсказкой «AI не отвечает этому клиенту: снимите отметку в карточке клиента».

**Снята** — режим диалогов сам не меняется (остаются у менеджеров), «Вернуть AI» снова работает. Это сказано в подсказке переключателя.

**Системные заметки** (`noteText`): `ai_off` с менеджером — «Менеджер Айпери отметил: AI не отвечает этому клиенту — диалог ведут менеджеры.» (в каждый диалог клиента, был он у AI или нет); `ai_off` без менеджера (список, объединение, ход) — «AI не отвечает этому клиенту — диалог передан менеджерам.» (только в диалог, который перешёл от AI); `ai_on` — «Менеджер Айпери снял отметку «AI не отвечает этому клиенту»: диалог остаётся у менеджеров, «Вернуть AI» снова доступна.»

**Порядок блокировок.** Переключатель меняется в `PATCH /api/customers/:id` (`CustomersStore.update`, поле `aiOff`): сначала транзакция клиента (как раньше: ни одного диалога она не держит — ход AI блокирует диалог, потом клиента), затем каждый диалог клиента — своей короткой транзакцией (`#afterAiOff`). В `ConversationsStore` отметка из списка ставится в транзакции сообщения после `#customerOf` (он и раньше дописывал клиенту номер и имя до блокировки диалога), и переводится только диалог этого сообщения: чужие диалоги клиента в этой транзакции не блокируются.

**Доступ** (решение координатора, владелец может изменить): переключатель — любой менеджер (`CustomersController` — `@Roles('manager', 'admin')`, как метки и источник); настройка-список — только администратор (`SettingsController` — `@Roles('admin')`, как все настройки).

**Настройка** `whatsapp.regularNumbers` «Постоянные клиенты — AI не отвечает» (до 200 номеров, `REGULAR_NUMBERS_MAX`; формат и проверка — `phoneListSetting`, как у исключений). Читается при каждом сообщении WhatsApp (`ContactPolicy.regular`, значение из базы — `current`, как правило контактов): номер в списке → клиенту ставится отметка (первое сообщение, или следующее, если номер добавили позже, а клиент уже был), его диалог этого сообщения переходит менеджерам. Чаты хранятся и видны. Номер одновременно в «Исключениях» (при включённом «Отвечать всем») — отбрасывается целиком: проверка правила (`policy.admits`) идёт раньше, исключение старше. Список действует при любом положении «Отвечать всем» (номер должен пройти правило контактов). Убрать номер из списка — отметка у клиента остаётся (снимают в карточке); снять отметку у номера, который ещё в списке, — следующее сообщение поставит её снова (сказано в подсказке переключателя). Instagram номеров не называет: там отметку ставят в карточке, а действует она одинаково (тест хода — для обоих каналов).

**Объединение клиентов** (`CustomerMerge`): `mergedCustomerValues` — `aiOff: survivor.aiOff || other.aiOff`; если итог `true` — диалоги AI итоговой карточки переходят менеджерам в той же транзакции (их строки объединение уже держит) с заметкой.

**Админка.** Карточка клиента (`/customers/:id`) — переключатель над «Источник и метки»: подпись «AI не отвечает этому клиенту», подсказка «Для постоянных клиентов: все диалоги клиента в WhatsApp и Instagram ведут менеджеры — AI не отвечает, «Вернуть AI» недоступна. Открытый диалог AI сразу переходит к вам. Если снять отметку, диалоги останутся у менеджеров, а «Вернуть AI» снова станет доступна. Номер из настройки «Постоянные клиенты — AI не отвечает» получит отметку снова при следующем сообщении — уберите его и оттуда.» Метка «Постоянный клиент» — в списке диалогов и в заголовке диалога (`ConversationBadges`). «Вернуть AI» отключена, под ней — «AI не отвечает этому клиенту: снимите отметку в карточке клиента». Ошибка 409 — «AI не отвечает этому клиенту: вернуть AI нельзя, пока в карточке клиента стоит отметка.» Настройка: подпись «Постоянные клиенты — AI не отвечает», подсказка не называет других настроек их названиями.

**Instagram: «клиент писал до подключения»** (пункт 6 задания) — проверки нет. `preexisting` ставит только WhatsApp: `apps/api/src/channels/whatsapp/waha-events.ts:396–401` (WAHA спрашивают, была ли переписка до подключения) и `:430` (`preexisting: true` в сообщении); шлюзы Instagram (`instagram-gateway.ts`, `zernio-gateway.ts`) поле не ставят, а ход AI проверяет его только для WhatsApp со списком номеров (`apps/api/src/ai/ai-turns.ts:334`: `conversation.channel === 'whatsapp' && rule.kind === 'list'`). В Instagram бот отвечает каждому, кого пропускает `INSTAGRAM_ALLOWED_USERNAMES` (при `*` — всем, кто пишет), в том числе тем, кто писал аккаунту до подключения.

**Не затрагивается:** тестовый чат и `ai-eval` (клиента в них нет, `ConversationsStore`/`AiTurns` не вызываются).

## Файлы

- Create: `apps/api/drizzle/0060_regular_customers.sql`, `apps/api/drizzle/meta/0060_snapshot.json` (drizzle-kit), `apps/api/test/regular-customers.int-spec.ts`, `apps/admin/src/customers/customer-ai-off.tsx`
- Modify: `apps/api/drizzle/meta/_journal.json` (drizzle-kit), `apps/api/src/db/schema.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `packages/contracts/src/conversations.ts`, `packages/contracts/src/customers-crm.ts`, `packages/contracts/src/customers-crm.spec.ts`, `apps/api/src/conversations/system-notes.ts`, `apps/api/src/conversations/conversation-modes.ts`, `apps/api/src/conversations/contact-policy.ts`, `apps/api/src/conversations/conversations-store.ts`, `apps/api/src/conversations/conversations-reader.ts`, `apps/api/src/conversations/conversations.controller.ts`, `apps/api/src/ai/ai-turns.ts`, `apps/api/src/customers/customers-store.ts`, `apps/api/src/customers/customers.controller.ts`, `apps/api/src/customers/customers-reader.ts`, `apps/api/src/customers/customer-merge-rules.ts`, `apps/api/src/customers/customer-merge-rules.spec.ts`, `apps/api/src/customers/customer-merge.ts`, `apps/api/test/customers-api.int-spec.ts`, `apps/api/test/customer-merge-api.int-spec.ts`, `apps/api/test/conversations-api.int-spec.ts`, `apps/api/test/settings-api.int-spec.ts`, `apps/api/test/customer-erase-api.int-spec.ts`, `apps/admin/src/test/conversations.ts`, `apps/admin/src/test/customers.ts`, `apps/admin/src/conversations/conversation-badges.tsx`, `apps/admin/src/conversations/conversation-thread.tsx`, `apps/admin/src/conversations/conversations-error.ts`, `apps/admin/src/pages/customer-page.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/i18n/ru-deals.ts`, `apps/admin/src/pages/conversations-page.spec.tsx`, `apps/admin/src/pages/customer-page.spec.tsx`

---

### Task 1: Миграция 0060 — `customers.ai_off`

- [ ] **Step 1: Поле в схеме, тест миграции и счётчики**

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    sourceNote: text('source_note'),
    createdAt: createdAt(),
```

Стало:

```ts
    sourceNote: text('source_note'),
    /**
     * «AI не отвечает этому клиенту» (stage 10, part 20; the agency's task 5: its regular
     * customers): every conversation of the customer, in any channel, is a manager's — a new one
     * begins so, one of the AI goes to the managers, no turn of the AI starts and «Вернуть AI» is
     * refused. Any manager sets and clears it in the card; a number of `whatsapp.regularNumbers`
     * sets it at the customer's message. Who did it and when — the notes of the system in the
     * conversations. Stays after an erasure; a merge keeps it when either record had it.
     */
    aiOff: boolean('ai_off').notNull().default(false),
    createdAt: createdAt(),
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 60 });
    const tables = await query<{ tablename: string }>(
```

Стало:

```ts
    expect(result).toEqual({ applied: 61 });
    const tables = await query<{ tablename: string }>(
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { key: 'system.style', version: 2, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '60' }]);
```

Стало:

```ts
      { key: 'system.style', version: 2, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '61' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '60' }]);
```

Стало:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '61' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(results).toEqual([{ applied: 60 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '60' }]);
```

Стало:

```ts
    expect(results).toEqual([{ applied: 61 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '61' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0054, the line of the beach of part 7 (0055), the sales' budget of part 9 (0056) and the runs
    // of the check of part 10 (0057), the rules in the prompts of part 12 (0058), the budget not
    // asked of part 19 (0059).
    expect(await runMigrations(url)).toEqual({ applied: 6 });
```

Стало:

```ts
    // 0054, the line of the beach of part 7 (0055), the sales' budget of part 9 (0056) and the runs
    // of the check of part 10 (0057), the rules in the prompts of part 12 (0058), the budget not
    // asked of part 19 (0059), the regular customers of part 20 (0060).
    expect(await runMigrations(url)).toEqual({ applied: 7 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0055, the sales' budget of part 9 (0056), the runs of the check of part 10 (0057), the rules
    // in the prompts of part 12 (0058) and the budget not asked of part 19 (0059).
    expect(await runMigrations(url)).toEqual({ applied: 5 });
```

Стало:

```ts
    // 0055, the sales' budget of part 9 (0056), the runs of the check of part 10 (0057), the rules
    // in the prompts of part 12 (0058), the budget not asked of part 19 (0059) and the regular
    // customers of part 20 (0060).
    expect(await runMigrations(url)).toEqual({ applied: 6 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // part 10 (0057), the rules in the prompts of part 12 (0058), the budget not asked of part 19
    // (0059).
    expect(await runMigrations(url)).toEqual({ applied: 9 });
```

Стало:

```ts
    // part 10 (0057), the rules in the prompts of part 12 (0058), the budget not asked of part 19
    // (0059), the regular customers of part 20 (0060).
    expect(await runMigrations(url)).toEqual({ applied: 10 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '60' }]);
```

Стало:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '61' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {
```

Стало:

```ts
  it('gives every customer «AI не отвечает этому клиенту» off, and 0060 runs again unchanged (stage 10, part 20)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0059_sales_no_budget');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    await query(url, "INSERT INTO customers (name) VALUES ('Айгуль')");

    expect(await runMigrations(url)).toEqual({ applied: 1 });
    expect(await query(url, 'SELECT name, ai_off FROM customers')).toEqual([
      { name: 'Айгуль', ai_off: false },
    ]);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0060_regular_customers.sql'), 'utf8');
    await query(url, sql.replaceAll('--> statement-breakpoint', ''));
    await query(url, "UPDATE customers SET ai_off = true WHERE name = 'Айгуль'");
    await query(url, sql.replaceAll('--> statement-breakpoint', ''));
    expect(await query(url, 'SELECT name, ai_off FROM customers')).toEqual([
      { name: 'Айгуль', ai_off: true },
    ]);
  });

  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0055; part 9: 0056; part 10: 0057; part 12: 0058; part 19: 0059).
    expect(await runMigrations(url)).toEqual({ applied: 14 });
```

Стало:

```ts
    // 0055; part 9: 0056; part 10: 0057; part 12: 0058; part 19: 0059; part 20: 0060).
    expect(await runMigrations(url)).toEqual({ applied: 15 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // 0040 to 0059 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked).
    expect(reopened).toBe(20);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 20 });
```

Стало:

```ts
    // 0040 to 0060 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked;
    // part 20: the regular customers).
    expect(reopened).toBe(21);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 21 });
```

- [ ] **Step 2: Тест падает**

Run: `pnpm vitest run apps/api/test/migrate.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|✗|×" | head -12`

Expected: падают проверки 61 миграций и новый тест (миграции 0060 ещё нет).

- [ ] **Step 3: Миграция (drizzle-kit)**

Run: `pnpm --filter @amin/api db:generate --name regular_customers 2>&1 | tail -2`

Expected: код 0, `drizzle/0060_regular_customers.sql`, `0060_snapshot.json` и запись в `_journal.json` — как их написал drizzle-kit; SQL drizzle-kit — `ALTER TABLE "customers" ADD COLUMN "ai_off" boolean DEFAULT false NOT NULL;`.

- [ ] **Step 4: SQL — повторяемый**

Замените содержимое `apps/api/drizzle/0060_regular_customers.sql`:

```sql
-- drizzle-kit (`db:generate --name regular_customers`) by schema.ts, then made safe to run again
-- (stage 10, part 20; the agency's task 5): «AI не отвечает этому клиенту» of a customer — off for
-- every row; a manager sets it in the card, `whatsapp.regularNumbers` at the customer's message.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "ai_off" boolean DEFAULT false NOT NULL;
```

- [ ] **Step 5: Тесты проходят, схема сходится, коммит**

Run: `pnpm vitest run apps/api/test/migrate.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; pnpm vitest run apps/api/test/deals-transfer.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; pnpm vitest run apps/api/test/hotel-tables.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; pnpm vitest run apps/api/test/schema.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; pnpm --filter @amin/api exec drizzle-kit check 2>&1 | tail -1; pnpm --filter @amin/api db:generate --name check 2>&1 | tail -1; tail -c 1 apps/api/drizzle/meta/_journal.json | od -c | head -1`

Expected: тесты проходят; `drizzle-kit check` — «Everything's fine»; повторная генерация — «No schema changes»; журнал кончается переводом строки.

```bash
git add apps/api/src/db/schema.ts apps/api/drizzle apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts
git commit -m "feat(db): migration 0060 — a customer the AI does not answer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Контракты — настройка, отметка, код ошибки

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
  PRIVACY_OPERATOR_MAX,
  SEASON_NOTES_MAX,
```

Стало:

```ts
  PRIVACY_OPERATOR_MAX,
  REGULAR_NUMBERS_MAX,
  SEASON_NOTES_MAX,
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'whatsapp.excludedNumbers': [],
```

Стало:

```ts
      'whatsapp.excludedNumbers': [],
      'whatsapp.regularNumbers': [],
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'whatsapp.excludedNumbers': { kind: 'phones', maxItems: 200 },
```

Стало:

```ts
      'whatsapp.excludedNumbers': { kind: 'phones', maxItems: 200 },
      'whatsapp.regularNumbers': { kind: 'phones', maxItems: 200 },
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
    expect(SETTINGS['whatsapp.answerAll'].schema.safeParse('on').success).toBe(false);
  });
```

Стало:

```ts
    expect(SETTINGS['whatsapp.answerAll'].schema.safeParse('on').success).toBe(false);
  });

  it('takes the regular customers in the same form, up to two hundred (stage 10, part 20)', () => {
    const { schema, input, group } = SETTINGS['whatsapp.regularNumbers'];
    const numbers = (count: number) =>
      Array.from({ length: count }, (_, i) => `99655501${String(i).padStart(4, '0')}`);

    expect(group).toBe('whatsapp');
    expect(input).toEqual({ kind: 'phones', maxItems: REGULAR_NUMBERS_MAX });
    expect(REGULAR_NUMBERS_MAX).toBe(200);
    expect(schema.safeParse(numbers(REGULAR_NUMBERS_MAX)).success).toBe(true);
    expect(schema.safeParse(numbers(REGULAR_NUMBERS_MAX + 1)).success).toBe(false);
    expect(schema.safeParse(['+996555123456']).success).toBe(false);
    expect(schema.safeParse(['996555123456', '996555123456']).success).toBe(false);
    expect(Object.isFrozen(SETTINGS['whatsapp.regularNumbers'].default)).toBe(true);
  });
```

#### Правка `packages/contracts/src/customers-crm.spec.ts`

Было:

```ts
  sourceNote: 'Реклама в Instagram',
  tags: ['vip'],
```

Стало:

```ts
  sourceNote: 'Реклама в Instagram',
  aiOff: false,
  tags: ['vip'],
```

#### Правка `packages/contracts/src/customers-crm.spec.ts`

Было:

```ts
    expect(CustomerUpdateSchema.safeParse({ sourceNote: 'a'.repeat(201) }).success).toBe(false);
  });
```

Стало:

```ts
    expect(CustomerUpdateSchema.safeParse({ sourceNote: 'a'.repeat(201) }).success).toBe(false);
  });

  it('takes «AI не отвечает этому клиенту» alone, on or off (stage 10, part 20)', () => {
    expect(CustomerUpdateSchema.parse({ aiOff: true })).toEqual({ aiOff: true });
    expect(CustomerUpdateSchema.parse({ aiOff: false })).toEqual({ aiOff: false });
    expect(CustomerUpdateSchema.safeParse({ aiOff: 'yes' }).success).toBe(false);
    expect(CustomerCardSchema.safeParse({ ...CARD, aiOff: undefined }).success).toBe(false);
  });
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm vitest run packages/contracts/src/settings.spec.ts packages/contracts/src/customers-crm.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8`

Expected: падают — настройки `whatsapp.regularNumbers` и поля `aiOff` ещё нет.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
export const EXCLUDED_NUMBERS_MAX = 200;
```

Стало:

```ts
export const EXCLUDED_NUMBERS_MAX = 200;
/**
 * The most numbers of the regular customers the AI does not answer (stage 10, part 20; the
 * agency's task 5): as many as the exceptions.
 */
export const REGULAR_NUMBERS_MAX = 200;
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  'whatsapp.excludedNumbers': phoneListSetting('whatsapp', EXCLUDED_NUMBERS_MAX),
```

Стало:

```ts
  'whatsapp.excludedNumbers': phoneListSetting('whatsapp', EXCLUDED_NUMBERS_MAX),
  /**
   * The agency's regular customers (stage 10, part 20; its task 5): a customer who writes from one
   * of these numbers is marked «AI не отвечает этому клиенту» (`customers.ai_off`) at the message —
   * the first, or the next one after the number is added — and their conversations are the
   * managers'. Their chats are stored and shown, unlike the exceptions'; a number that is an
   * exception too is dropped (the exception decides). Read with either rule of the contacts.
   */
  'whatsapp.regularNumbers': phoneListSetting('whatsapp', REGULAR_NUMBERS_MAX),
```

#### Правка `packages/contracts/src/conversations.ts`

Было:

```ts
  /** The contact existed in WhatsApp before the number was connected. */
  preexisting: z.boolean(),
```

Стало:

```ts
  /** The contact existed in WhatsApp before the number was connected. */
  preexisting: z.boolean(),
  /**
   * The AI does not answer the customer (stage 10, part 20: «AI не отвечает этому клиенту», a
   * regular customer of the agency): «Вернуть AI» is refused until a manager clears the mark.
   */
  aiOff: z.boolean(),
```

#### Правка `packages/contracts/src/conversations.ts`

Было:

```ts
  replyTarget: 'REPLY_TARGET_NOT_FOUND',
} as const;
```

Стало:

```ts
  replyTarget: 'REPLY_TARGET_NOT_FOUND',
  /**
   * 409: the AI does not answer the customer (stage 10, part 20: «AI не отвечает этому клиенту»):
   * the conversation is not given back to it.
   */
  aiOff: 'CONVERSATION_AI_OFF',
} as const;
```

#### Правка `packages/contracts/src/customers-crm.ts`

Было:

```ts
/**
 * Body of `PATCH /api/customers/:id`: the whole list of tags, the source, the note about it; null
 * takes the source or the note away. The name is `PUT /customers/:id/name`. At least one field.
 */
export const CustomerUpdateSchema = z
  .strictObject({
    tags: TagListSchema.optional(),
    source: z.enum(CUSTOMER_SOURCES).nullable().optional(),
    sourceNote: SourceNoteSchema.nullable().optional(),
  })
```

Стало:

```ts
/**
 * Body of `PATCH /api/customers/:id`: the whole list of tags, the source, the note about it; null
 * takes the source or the note away; «AI не отвечает этому клиенту» on or off (stage 10, part 20).
 * The name is `PUT /customers/:id/name`. At least one field.
 */
export const CustomerUpdateSchema = z
  .strictObject({
    tags: TagListSchema.optional(),
    source: z.enum(CUSTOMER_SOURCES).nullable().optional(),
    sourceNote: SourceNoteSchema.nullable().optional(),
    aiOff: z.boolean().optional(),
  })
```

#### Правка `packages/contracts/src/customers-crm.ts`

Было:

```ts
  sourceNote: z.string().nullable(),
  tags: z.array(z.string()),
```

Стало:

```ts
  sourceNote: z.string().nullable(),
  /**
   * «AI не отвечает этому клиенту» (stage 10, part 20): every conversation of the customer is the
   * managers'.
   */
  aiOff: z.boolean(),
  tags: z.array(z.string()),
```

- [ ] **Step 4: Тесты проходят, типы, коммит**

Run: `pnpm vitest run packages/contracts/src/settings.spec.ts packages/contracts/src/customers-crm.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: тесты проходят, `types-ok`. Типы `apps/api` и `apps/admin` сходятся после задач 3 и 4 (`ConversationSummary.aiOff`, `CustomerCard.aiOff` обязательны).

```bash
git add packages/contracts/src
git commit -m "feat(contracts): the regular customers — a list of numbers, the mark of a customer, a refusal

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: API — отметка действует: диалоги у менеджеров, хода AI нет, «Вернуть AI» — отказ

- [ ] **Step 1: Тесты**

Создайте `apps/api/test/regular-customers.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import {
  ConversationsStore,
  type InboundMessage,
} from '../src/conversations/conversations-store.js';
import { CustomersStore } from '../src/customers/customers-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { aiTurns, conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `99695${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
};
const MARKED = 'Менеджер Айпери отметил: AI не отвечает этому клиенту — диалог ведут менеджеры.';
const HANDED = 'AI не отвечает этому клиенту — диалог передан менеджерам.';
const CLEARED =
  'Менеджер Айпери снял отметку «AI не отвечает этому клиенту»: диалог остаётся у менеджеров, «Вернуть AI» снова доступна.';

/**
 * The regular customers of the agency (stage 10, part 20; its task 5): «AI не отвечает этому
 * клиенту» of a customer — set by a manager or by `whatsapp.regularNumbers` — keeps every
 * conversation of theirs with the managers, no turn of the AI starts, «Вернуть AI» is refused.
 */
describe('a customer the AI does not answer', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let turns: AiTurns;
  const created = new Set<string>();
  const managerIds: string[] = [];

  const policyOf = (values: { key: string; value: unknown }[]) =>
    new ContactPolicy(
      new SettingsService({ load: () => Promise.resolve(values) }, { warn: () => undefined }),
    );
  /** The store of a listed number, with the regular customers given; the AI on. */
  const storeOf = (phone: string, regular: string[] = []) =>
    new ConversationsStore(
      pool,
      policyOf([
        { key: 'whatsapp.allowedNumbers', value: [phone] },
        { key: 'whatsapp.regularNumbers', value: regular },
      ]),
      new AiTurnSchedule(settingsStub({ 'ai.enabled': true }), queue, pool),
    );
  const fromNumber = (phone: string): InboundMessage => ({
    channel: 'whatsapp',
    identities: [{ kind: 'phone', externalId: phone }],
    externalId: `test-regular-${randomUUID()}`,
    type: 'text',
    text: 'Здравствуйте, нужен тур в Анталью',
    occurredAt: new Date(),
  });
  const record = async (store: ConversationsStore, message: InboundMessage) => {
    const outcome = await store.recordInbound(message);
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const aiOffOf = async (customerId: string) =>
    (
      await db
        .select({ aiOff: customers.aiOff })
        .from(customers)
        .where(eq(customers.id, customerId))
    )[0]!.aiOff;
  const notesOf = async (conversationId: string) =>
    (
      await db
        .select({ text: messages.text })
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), eq(messages.author, 'system')))
        .orderBy(asc(messages.occurredAt), asc(messages.id))
    ).map((row) => row.text);
  const jobsOf = async (conversationId: string) =>
    (
      await pool.query<{ state: string }>(
        'SELECT state FROM pgboss.job WHERE name = $1 AND singleton_key = $2',
        [AI_REPLY_QUEUE, conversationId],
      )
    ).rows;
  const newManager = async () => {
    const [row] = await db
      .insert(managers)
      .values({
        email: `regular-${randomUUID()}@example.com`,
        name: 'Айпери',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerIds.push(row!.id);
    return row!.id;
  };
  /** A reply of the AI waiting in the queue of message.send. */
  const queuedAiReply = async (conversationId: string) => {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Подберу тур, на какие даты?',
        status: 'queued',
        occurredAt: new Date(),
      })
      .returning({ id: messages.id });
    return row!.id;
  };
  const statusOf = async (id: string) =>
    (await db.select({ status: messages.status }).from(messages).where(eq(messages.id, id)))[0]!
      .status;
  /** As the job of the turn finds it when it comes: due now. */
  const dueNow = (conversationId: string) =>
    db
      .update(conversations)
      .set({ aiDueAt: sql`now() - interval '1 second'` })
      .where(eq(conversations.id, conversationId));

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    turns = new AiTurns(pool, policyOf([]), queue, new AiRunLog(db));
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
      );
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    if (managerIds.length > 0) {
      await db.delete(managers).where(inArray(managers.id, managerIds));
      managerIds.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('a number of the list: marked at the first message, the conversation the managers’, no turn of the AI', async () => {
    const phone = numberOf();

    const first = await record(storeOf(phone, [phone]), fromNumber(phone));

    expect(await aiOffOf(first.customerId)).toBe(true);
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      assignedManagerId: null,
      preexisting: false,
      aiDueAt: null,
    });
    expect(await jobsOf(first.conversationId)).toEqual([]);
    // Begun as the managers': nothing was handed over, nothing to note.
    expect(await notesOf(first.conversationId)).toEqual([]);

    await record(storeOf(phone, [phone]), fromNumber(phone));
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
      unreadCount: 2,
    });
    expect(await jobsOf(first.conversationId)).toEqual([]);
  });

  it('a number added to the list later: the next message marks the customer and hands the conversation of the AI over', async () => {
    const phone = numberOf();
    const first = await record(storeOf(phone), fromNumber(phone));
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'ai' });
    const reply = await queuedAiReply(first.conversationId);

    await record(storeOf(phone, [phone]), fromNumber(phone));

    expect(await aiOffOf(first.customerId)).toBe(true);
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      assignedManagerId: null,
    });
    expect(await statusOf(reply)).toBe('cancelled');
    expect(await notesOf(first.conversationId)).toEqual([HANDED]);
    await dueNow(first.conversationId);
    expect(await turns.take(first.conversationId, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'not_ai',
    });
  });

  it('a manager marks the customer: the open conversation of the AI is theirs, its turn and its reply not sent are cancelled', async () => {
    const phone = numberOf();
    const first = await record(storeOf(phone), fromNumber(phone));
    expect((await conversationOf(first.conversationId)).aiDueAt).not.toBeNull();
    const reply = await queuedAiReply(first.conversationId);
    const manager = await newManager();

    expect(await new CustomersStore(pool).update(first.customerId, { aiOff: true }, manager)).toBe(
      'changed',
    );

    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      assignedManagerId: manager,
    });
    expect(await statusOf(reply)).toBe('cancelled');
    expect(await notesOf(first.conversationId)).toEqual([MARKED]);
    await dueNow(first.conversationId);
    expect(await turns.take(first.conversationId, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'not_ai',
    });
    expect(
      await db.select().from(aiTurns).where(eq(aiTurns.conversationId, first.conversationId)),
    ).toEqual([]);

    // The customer writes again: the conversation stays the managers', no turn is set.
    await record(storeOf(phone), fromNumber(phone));
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
    });
    expect(await jobsOf(first.conversationId)).toEqual([]);
  });

  it('refuses «Вернуть AI» while the mark stands; cleared, the conversation stays the managers’ and goes back on request', async () => {
    const phone = numberOf();
    const first = await record(storeOf(phone), fromNumber(phone));
    const manager = await newManager();
    const store = new CustomersStore(pool);
    const modes = new ConversationModes(pool);
    await store.update(first.customerId, { aiOff: true }, manager);

    expect(await modes.returnToAi(first.conversationId, manager)).toBe('ai_off');
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });

    expect(await store.update(first.customerId, { aiOff: false }, manager)).toBe('changed');
    expect(await store.update(first.customerId, { aiOff: false }, manager)).toBe('unchanged');
    expect(await aiOffOf(first.customerId)).toBe(false);
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      assignedManagerId: manager,
    });

    expect(await modes.returnToAi(first.conversationId, manager)).toBe('changed');
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'ai' });
    expect(await notesOf(first.conversationId)).toEqual([
      MARKED,
      CLEARED,
      'Менеджер Айпери вернул диалог AI.',
    ]);
  });

  it('a turn due of a customer marked meanwhile does not start, in Instagram too: the conversation goes to the managers', async () => {
    for (const channel of ['whatsapp', 'instagram'] as const) {
      const [customer] = await db
        .insert(customers)
        .values({ aiOff: true })
        .returning({ id: customers.id });
      created.add(customer!.id);
      const [conversation] = await db
        .insert(conversations)
        .values({
          customerId: customer!.id,
          channel,
          mode: 'ai',
          aiDueAt: new Date(Date.now() - 1_000),
          aiSeriesStartedAt: new Date(Date.now() - 1_000),
        })
        .returning({ id: conversations.id });

      expect(await turns.take(conversation!.id, CONDITIONS)).toEqual({
        kind: 'skipped',
        reason: 'regular',
      });

      expect(await conversationOf(conversation!.id)).toMatchObject({
        mode: 'human',
        assignedManagerId: null,
        aiDueAt: null,
        attention: null,
      });
      expect(await notesOf(conversation!.id)).toEqual([HANDED]);
    }
  });

  it('an exception is older: a number both excluded and regular is dropped, not stored', async () => {
    const phone = numberOf();
    const store = new ConversationsStore(
      pool,
      policyOf([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.excludedNumbers', value: [phone] },
        { key: 'whatsapp.regularNumbers', value: [phone] },
      ]),
    );

    expect(await store.recordInbound(fromNumber(phone))).toEqual({ outcome: 'refused' });
  });

  it('a regular number with «Отвечать всем» on: stored and shown, the managers’', async () => {
    const phone = numberOf();
    const store = new ConversationsStore(
      pool,
      policyOf([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.regularNumbers', value: [phone] },
      ]),
    );

    const first = await record(store, fromNumber(phone));

    expect(await aiOffOf(first.customerId)).toBe(true);
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
  });
});
```

#### Правка `apps/api/src/customers/customer-merge-rules.spec.ts`

Было:

```ts
  source: null,
  sourceNote: null,
  ...overrides,
});
```

Стало:

```ts
  source: null,
  sourceNote: null,
  aiOff: false,
  ...overrides,
});
```

#### Правка `apps/api/src/customers/customer-merge-rules.spec.ts`

Было:

```ts
    ).toMatchObject({ profileCheckedAt: checked });
  });
});
```

Стало:

```ts
    ).toMatchObject({ profileCheckedAt: checked });
  });

  it('keeps «AI не отвечает этому клиенту» when either record had it (stage 10, part 20)', () => {
    expect(mergedCustomerValues(profile(), profile({ aiOff: true })).aiOff).toBe(true);
    expect(mergedCustomerValues(profile({ aiOff: true }), profile()).aiOff).toBe(true);
    expect(mergedCustomerValues(profile(), profile()).aiOff).toBe(false);
  });
});
```

#### Правка `apps/api/test/customer-merge-api.int-spec.ts`

Было:

```ts
    it('notes what did not move, in the name of the manager who merged', async () => {
```

Стало:

```ts
    it('keeps «AI не отвечает этому клиенту» of the other, and hands the conversations of the AI to the managers (stage 10, part 20)', async () => {
      const instagram = await onInstagram(await bare());
      const whatsapp = await onWhatsapp(await bare());
      await world.db
        .update(customers)
        .set({ aiOff: true })
        .where(eq(customers.id, whatsapp.customerId));

      expect((await merge(instagram.customerId, whatsapp.customerId)).statusCode).toBe(200);

      expect(await customerRow(instagram.customerId)).toMatchObject({ aiOff: true });
      const rows = await world.db
        .select({ mode: conversations.mode, assigned: conversations.assignedManagerId })
        .from(conversations)
        .where(eq(conversations.customerId, instagram.customerId));
      expect(rows).toEqual([
        { mode: 'human', assigned: null },
        { mode: 'human', assigned: null },
      ]);
    });

    it('notes what did not move, in the name of the manager who merged', async () => {
```

#### Правка `apps/api/test/customers-api.int-spec.ts`

Было:

```ts
import {
  CrmTagsResponseSchema,
```

Стало:

```ts
import {
  ConversationsErrorCode,
  CrmTagsResponseSchema,
```

#### Правка `apps/api/test/customers-api.int-spec.ts`

Было:

```ts
import { eq } from 'drizzle-orm';
```

Стало:

```ts
import { and, asc, eq } from 'drizzle-orm';
```

#### Правка `apps/api/test/customers-api.int-spec.ts`

Было:

```ts
import { conversations, customerNotes, customers, customerTags, deals } from '../src/db/schema.js';
```

Стало:

```ts
import {
  conversations,
  customerNotes,
  customers,
  customerTags,
  deals,
  messages,
} from '../src/db/schema.js';
```

#### Правка `apps/api/test/customers-api.int-spec.ts`

Было:

```ts
  describe('the suggestions of tags', () => {
```

Стало:

```ts
  describe('«AI не отвечает этому клиенту» (stage 10, part 20)', () => {
    const returnToAi = (id: string) => world.call('POST', `/conversations/${id}/return-to-ai`);
    const conversationRow = async (id: string) =>
      (await world.db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
    const notesOf = async (id: string) =>
      (
        await world.db
          .select({ text: messages.text })
          .from(messages)
          .where(and(eq(messages.conversationId, id), eq(messages.author, 'system')))
          .orderBy(asc(messages.occurredAt), asc(messages.id))
      ).map((row) => row.text);

    it('a manager marks it: the conversation of the AI is theirs, «Вернуть AI» is refused until it is cleared', async () => {
      const deal = await world.deal('lead');
      expect(await read(deal.customerId)).toMatchObject({ aiOff: false });

      const marked = await patch(deal.customerId, { aiOff: true });

      expect(marked.statusCode).toBe(200);
      expect(CustomerCardSchema.parse(marked.json())).toMatchObject({
        aiOff: true,
        conversations: [{ id: deal.conversation.id, mode: 'human' }],
      });
      expect(await conversationRow(deal.conversation.id)).toMatchObject({
        mode: 'human',
        assignedManagerId: world.manager.manager.id,
      });
      const refused = await returnToAi(deal.conversation.id);
      expect(refused.statusCode).toBe(409);
      expect(world.codeOf(refused)).toBe(ConversationsErrorCode.aiOff);
      expect((await conversationRow(deal.conversation.id)).mode).toBe('human');

      const cleared = await patch(deal.customerId, { aiOff: false });

      expect(cleared.statusCode).toBe(200);
      expect(CustomerCardSchema.parse(cleared.json())).toMatchObject({ aiOff: false });
      expect((await conversationRow(deal.conversation.id)).mode).toBe('human');
      expect((await returnToAi(deal.conversation.id)).statusCode).toBe(200);
      expect((await conversationRow(deal.conversation.id)).mode).toBe('ai');
      expect(await notesOf(deal.conversation.id)).toEqual([
        expect.stringContaining('отметил: AI не отвечает этому клиенту'),
        expect.stringContaining('снял отметку «AI не отвечает этому клиенту»'),
        expect.stringContaining('вернул диалог AI'),
      ]);
    });

    it('an administrator marks it too; an erased customer is refused', async () => {
      const deal = await world.deal('lead');
      const asAdmin = await world.call('PATCH', url(deal.customerId), {
        as: world.admin,
        body: { aiOff: true },
      });
      expect(asAdmin.statusCode).toBe(200);

      expect((await erase(deal.customerId)).statusCode).toBe(200);
      expect((await patch(deal.customerId, { aiOff: false })).statusCode).toBe(409);
    });
  });

  describe('the suggestions of tags', () => {
```

#### Правка `apps/api/test/conversations-api.int-spec.ts`

Было:

```ts
      preexisting: false,
      assignedManager: null,
      unreadCount: 2,
```

Стало:

```ts
      preexisting: false,
      aiOff: false,
      assignedManager: null,
      unreadCount: 2,
```

#### Правка `apps/api/test/settings-api.int-spec.ts`

Было:

```ts
      ['PUT', '/settings/search.cacheMinutes', { value: 10 }],
      ['DELETE', '/settings/search.cacheMinutes'],
    ];
```

Стало:

```ts
      ['PUT', '/settings/search.cacheMinutes', { value: 10 }],
      ['DELETE', '/settings/search.cacheMinutes'],
      // Stage 10, part 20: the regular customers are a setting as the others — an administrator's.
      ['PUT', '/settings/whatsapp.regularNumbers', { value: ['996555000004'] }],
    ];
```

#### Правка `apps/api/test/customer-erase-api.int-spec.ts`

Было:

```ts
    const store = new ConversationsStore(pool, {
      admits: () => Promise.resolve(true),
    } as unknown as ContactPolicy);
```

Стало:

```ts
    const store = new ConversationsStore(pool, {
      admits: () => Promise.resolve(true),
      regular: () => Promise.resolve(false),
    } as unknown as ContactPolicy);
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm vitest run apps/api/test/regular-customers.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|Error" | head -8; pnpm vitest run apps/api/src/customers/customer-merge-rules.spec.ts 2>&1 | grep -E "Test Files |Tests " | head -3`

Expected: падают — отметка нигде не действует (`aiOff` не пишется и не читается).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
/**
 * A change of who answers a conversation, as its note tells it: the AI handing it over, a manager
 * taking it (`taken`), giving it back to the AI (`returned`) or answering in the panel
 * (`manager_reply`), a message from the phone (`phone`).
 */
export type ModeChange =
  | AiHandoff
  | { reason: 'taken' | 'returned' | 'manager_reply'; managerId: string | null }
  | { reason: 'phone' };
```

Стало:

```ts
/**
 * A change of who answers a conversation, as its note tells it: the AI handing it over, a manager
 * taking it (`taken`), giving it back to the AI (`returned`) or answering in the panel
 * (`manager_reply`), a message from the phone (`phone`); «AI не отвечает этому клиенту» set
 * (`ai_off`: by a manager, or — `managerId` null — by the list of the regular customers, a merge, a
 * turn that found it) or cleared (`ai_on`) — stage 10, part 20.
 */
export type ModeChange =
  | AiHandoff
  | {
      reason: 'taken' | 'returned' | 'manager_reply' | 'ai_off' | 'ai_on';
      managerId: string | null;
    }
  | { reason: 'phone' };
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
    case 'phone':
      return 'Ответ с телефона — диалог передан менеджеру.';
```

Стало:

```ts
    case 'phone':
      return 'Ответ с телефона — диалог передан менеджеру.';
    case 'ai_off':
      return managerName === null
        ? 'AI не отвечает этому клиенту — диалог передан менеджерам.'
        : `${manager} отметил: AI не отвечает этому клиенту — диалог ведут менеджеры.`;
    case 'ai_on':
      return `${manager} снял отметку «AI не отвечает этому клиенту»: диалог остаётся у менеджеров, «Вернуть AI» снова доступна.`;
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
import { type ConversationMode, conversations, leads, messages } from '../db/schema.js';
```

Стало:

```ts
import { type ConversationMode, conversations, customers, leads, messages } from '../db/schema.js';
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
/** What an action did: `missing` — no such conversation. */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing';
```

Стало:

```ts
/**
 * What an action did: `missing` — no such conversation; `ai_off` — refused: the AI does not answer
 * the customer (`customers.ai_off`, stage 10, part 20).
 */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing' | 'ai_off';
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
const ACTED = { attention: null, attentionAt: null } as const;
```

Стало:

```ts
const ACTED = { attention: null, attentionAt: null } as const;

/**
 * A conversation of the AI of a customer the AI does not answer (`customers.ai_off`, stage 10,
 * part 20) goes to the managers as a manager takes one (ConversationModes.takeOver): `human`, its
 * time of the mode, the AI's replies not sent yet cancelled; a turn due finds it not the AI's and
 * does not start (AiTurns: `not_ai`). `managerId` — the manager who set the mark: the conversation
 * and its leads nobody holds are theirs, and its mark for a manager goes; null (the list of the
 * regular customers, a merge, a turn) — nobody's, its mark stays. In the caller's transaction; the
 * update locks the row. True when it was the AI's.
 */
export async function handToManagers(
  tx: Tx,
  conversationId: string,
  managerId: string | null,
): Promise<boolean> {
  const handed = await tx
    .update(conversations)
    .set({
      mode: 'human',
      modeChangedAt: sql`now()`,
      ...(managerId === null ? {} : { assignedManagerId: managerId, ...ACTED }),
    })
    .where(and(eq(conversations.id, conversationId), eq(conversations.mode, 'ai')))
    .returning({ id: conversations.id });
  if (handed.length === 0) return false;
  if (managerId !== null) await assignLeads(tx, conversationId, managerId);
  await cancelQueuedAiReplies(tx, conversationId);
  return true;
}

/** Whether the AI does not answer the customer of the conversation (`customers.ai_off`). */
async function aiOffOf(tx: Tx, conversationId: string): Promise<boolean> {
  const [row] = await tx
    .select({ aiOff: customers.aiOff })
    .from(conversations)
    .innerJoin(customers, eq(customers.id, conversations.customerId))
    .where(eq(conversations.id, conversationId));
  return row?.aiOff === true;
}
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
   * is answered — the turn is due as for a new one (AiTurnSchedule.afterReturn).
   */
```

Стало:

```ts
   * is answered — the turn is due as for a new one (AiTurnSchedule.afterReturn). Stage 10, part 20:
   * refused (`ai_off`) while the AI does not answer the customer — a manager clears the mark first.
   */
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
      withTransaction(this.pool, async (tx) => {
        const { outcome, before } = await this.#change(tx, conversationId, {
          mode: 'ai',
```

Стало:

```ts
      withTransaction(this.pool, async (tx): Promise<ModeOutcome> => {
        if (await aiOffOf(tx, conversationId)) return 'ai_off';
        const { outcome, before } = await this.#change(tx, conversationId, {
          mode: 'ai',
```

#### Правка `apps/api/src/conversations/contact-policy.ts`

Было:

```ts
  /** True when the channel may store, queue and answer anything of this contact. */
```

Стало:

```ts
  /**
   * Whether the contact is one of the agency's regular customers (stage 10, part 20): one of its
   * numbers is in `whatsapp.regularNumbers` as stored now (`current`, as the rule). WhatsApp's
   * only: Instagram names no number — a regular customer there is marked in the card.
   */
  async regular(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<boolean> {
    if (channel !== 'whatsapp') return false;
    const numbers = await this.settings.current('whatsapp.regularNumbers', executor);
    return identities.some(
      (identity) => identity.kind === 'phone' && numbers.includes(identity.externalId),
    );
  }

  /** True when the channel may store, queue and answer anything of this contact. */
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
import { cancelHandoffReplies, cancelQueuedAiReplies, modeBefore } from './conversation-modes.js';
```

Стало:

```ts
import {
  cancelHandoffReplies,
  cancelQueuedAiReplies,
  handToManagers,
  modeBefore,
} from './conversation-modes.js';
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
    const pace: TurnPace | null =
      from === 'customer' && !late && this.turns !== undefined ? await this.turns.pace() : null;
```

Стало:

```ts
    const pace: TurnPace | null =
      from === 'customer' && !late && this.turns !== undefined ? await this.turns.pace() : null;
    // The list of the regular customers (stage 10, part 20): read before the transaction too.
    const regular = await this.policy.regular(message.channel, message.identities);
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
        const { customerId, otherCustomers } = await this.#customerOf(tx, message);
        const conversation = await this.#conversationOf(tx, message, customerId, from);
```

Стало:

```ts
        const { customerId, otherCustomers } = await this.#customerOf(tx, message);
        const aiOff = await this.#aiOff(tx, customerId, regular);
        const conversation = await this.#conversationOf(tx, message, customerId, from, aiOff);
        // The AI does not answer the customer (stage 10, part 20): a conversation of the AI goes to
        // the managers — marked by the list now, or meanwhile; no turn is set below.
        if (aiOff && (await handToManagers(tx, conversation, null))) {
          await addModeNote(tx, conversation, { reason: 'ai_off', managerId: null });
        }
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
  /**
   * The conversation with the customer in the channel, or a new one — the AI's, unless the contact
   * is preexisting or a manager starts it from the phone; locked until the commit.
   */
  async #conversationOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
    customerId: string,
    from: 'customer' | 'phone',
  ): Promise<string> {
    const preexisting = 'preexisting' in message && message.preexisting === true;
    await tx
      .insert(conversations)
      .values({
        customerId,
        channel: message.channel,
        mode: preexisting || from === 'phone' ? 'human' : 'ai',
```

Стало:

```ts
  /**
   * Whether the AI does not answer the customer (`customers.ai_off`, stage 10, part 20). A number
   * of `whatsapp.regularNumbers` (`listed`) marks the customer first — at the first message, or at
   * the next one after the number was added; the mark a manager cleared comes back so while the
   * number stays listed.
   */
  async #aiOff(tx: Tx, customerId: string, listed: boolean): Promise<boolean> {
    if (listed) {
      await tx
        .update(customers)
        .set({ aiOff: true, updatedAt: sql`now()` })
        .where(and(eq(customers.id, customerId), eq(customers.aiOff, false)));
    }
    const [row] = await tx
      .select({ aiOff: customers.aiOff })
      .from(customers)
      .where(eq(customers.id, customerId));
    return row?.aiOff === true;
  }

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
      .values({
        customerId,
        channel: message.channel,
        mode: preexisting || aiOff || from === 'phone' ? 'human' : 'ai',
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
import { ContactPolicy, ruleAddresses } from '../conversations/contact-policy.js';
import { withoutCustomerData } from '../conversations/data-error.js';
```

Стало:

```ts
import { ContactPolicy, ruleAddresses } from '../conversations/contact-policy.js';
import { handToManagers } from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { addModeNote } from '../conversations/system-notes.js';
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
 * contact had a chat from before the connection; `no_key` — the worker has no key of the model;
 * `budget` — the AI spent its daily limit.
 */
export type SkipReason =
  | 'missing'
  | 'not_ai'
  | 'closed'
```

Стало:

```ts
 * contact had a chat from before the connection; `no_key` — the worker has no key of the model;
 * `budget` — the AI spent its daily limit; `regular` — the AI does not answer the customer
 * (`customers.ai_off`, stage 10, part 20: marked after the turn was set) — the conversation goes to
 * the managers.
 */
export type SkipReason =
  | 'missing'
  | 'not_ai'
  | 'closed'
  | 'regular'
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
    if (conversation.status === 'closed') return { kind: 'skip', reason: 'closed' };
```

Стало:

```ts
    if (conversation.status === 'closed') return { kind: 'skip', reason: 'closed' };
    // The AI does not answer the customer (stage 10, part 20), in any channel: marked meanwhile.
    const [customer] = await tx
      .select({ aiOff: customers.aiOff })
      .from(customers)
      .where(eq(customers.id, conversation.customerId));
    if (customer?.aiOff === true) return { kind: 'skip', reason: 'regular' };
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
    if (runningId !== undefined) await this.#close(tx, runningId, 'done');
    return { kind: 'skipped', reason };
```

Стало:

```ts
    if (runningId !== undefined) await this.#close(tx, runningId, 'done');
    // The customer the AI does not answer (stage 10, part 20): their conversation is the managers'.
    if (reason === 'regular' && (await handToManagers(tx, conversationId, null))) {
      await addModeNote(tx, conversationId, { reason: 'ai_off', managerId: null });
    }
    return { kind: 'skipped', reason };
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
  erasedAt: customers.erasedAt,
  mode: conversations.mode,
```

Стало:

```ts
  erasedAt: customers.erasedAt,
  aiOff: customers.aiOff,
  mode: conversations.mode,
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
        preexisting: row.preexisting,
        assignedManager:
```

Стало:

```ts
        preexisting: row.preexisting,
        aiOff: row.aiOff,
        assignedManager:
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
          row.mode === 'human' &&
          listedNow &&
```

Стало:

```ts
          row.mode === 'human' &&
          !row.aiOff &&
          listedNow &&
```

#### Правка `apps/api/src/conversations/conversations.controller.ts`

Было:

```ts
  async #after(id: string, outcome: ModeOutcome): Promise<ConversationSummary> {
```

Стало:

```ts
  async #after(id: string, outcome: ModeOutcome): Promise<ConversationSummary> {
    if (outcome === 'ai_off') {
      throw new HttpException('The AI does not answer this customer', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.aiOff,
      });
    }
```

#### Правка `apps/api/src/customers/customers-reader.ts`

Было:

```ts
        sourceNote: erased ? null : customer.sourceNote,
```

Стало:

```ts
        sourceNote: erased ? null : customer.sourceNote,
        aiOff: customer.aiOff,
```

#### Правка `apps/api/src/customers/customers-store.ts`

Было:

```ts
import { and, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
```

Стало:

```ts
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { handToManagers } from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { addModeNote } from '../conversations/system-notes.js';
```

#### Правка `apps/api/src/customers/customers-store.ts`

Было:

```ts
import { customerNotes, customers, customerTags } from '../db/schema.js';
```

Стало:

```ts
import { conversations, customerNotes, customers, customerTags } from '../db/schema.js';
```

#### Правка `apps/api/src/customers/customers-store.ts`

Было:

```ts
export type CustomerChangeOutcome = 'changed' | 'unchanged' | 'missing' | 'customer_erased';
```

Стало:

```ts
export type CustomerChangeOutcome = 'changed' | 'unchanged' | 'missing' | 'customer_erased';

/** What the transaction of a change did: its outcome, and the mark of the AI when it changed. */
interface Saved {
  outcome: CustomerChangeOutcome;
  aiOff: boolean | null;
}
```

#### Правка `apps/api/src/customers/customers-store.ts`

Было:

```ts
  /**
   * The tags as a whole, the source and the words about it. The row of the customer is taken
   * `FOR NO KEY UPDATE`, not `FOR KEY SHARE` as a note takes it: this transaction writes the row
   * and replaces the list of tags, and two managers saving at once must not add up to more than
   * the limit. It locks no conversation and no deal, so a reply of the AI (a conversation and then
   * this row) can only wait for it, never go round a circle with it.
   */
  async update(id: string, change: CustomerUpdate): Promise<CustomerChangeOutcome> {
    return withoutCustomerData('change a customer', () =>
      withTransaction(this.pool, async (tx) => {
        const [customer] = await tx
          .select({
            erasedAt: customers.erasedAt,
            source: customers.source,
            sourceNote: customers.sourceNote,
          })
          .from(customers)
          .where(eq(customers.id, id))
          .for('no key update');
        if (customer === undefined) return 'missing';
        if (customer.erasedAt !== null) return 'customer_erased';

        const values: Partial<typeof customers.$inferInsert> = {};
        if (change.source !== undefined && change.source !== customer.source) {
          values.source = change.source;
        }
        if (change.sourceNote !== undefined && change.sourceNote !== customer.sourceNote) {
          values.sourceNote = change.sourceNote;
        }
        const tagsChanged =
          change.tags !== undefined && (await this.#replaceTags(tx, id, change.tags));
        const rowChanged = Object.keys(values).length > 0;
        if (rowChanged) {
          await tx
            .update(customers)
            .set({ ...values, updatedAt: sql`now()` })
            .where(eq(customers.id, id));
          // The triggers of part 1 announce the tags and the notes; nothing announces this row.
          await announce(tx, { type: 'customer.updated', customerId: id });
        }
        return rowChanged || tagsChanged ? 'changed' : 'unchanged';
      }),
    );
  }
```

Стало:

```ts
  /**
   * The tags as a whole, the source and the words about it, «AI не отвечает этому клиенту» (stage
   * 10, part 20). The row of the customer is taken `FOR NO KEY UPDATE`, not `FOR KEY SHARE` as a
   * note takes it: this transaction writes the row and replaces the list of tags, and two managers
   * saving at once must not add up to more than the limit. It locks no conversation and no deal, so
   * a reply of the AI (a conversation and then this row) can only wait for it, never go round a
   * circle with it: the conversations follow a changed mark after it (#afterAiOff). `managerId` —
   * who changed it, named by the notes of the system.
   */
  async update(
    id: string,
    change: CustomerUpdate,
    managerId: string | null = null,
  ): Promise<CustomerChangeOutcome> {
    return withoutCustomerData('change a customer', async () => {
      const saved = await withTransaction(this.pool, async (tx): Promise<Saved> => {
        const [customer] = await tx
          .select({
            erasedAt: customers.erasedAt,
            source: customers.source,
            sourceNote: customers.sourceNote,
            aiOff: customers.aiOff,
          })
          .from(customers)
          .where(eq(customers.id, id))
          .for('no key update');
        if (customer === undefined) return { outcome: 'missing', aiOff: null };
        if (customer.erasedAt !== null) return { outcome: 'customer_erased', aiOff: null };

        const values: Partial<typeof customers.$inferInsert> = {};
        if (change.source !== undefined && change.source !== customer.source) {
          values.source = change.source;
        }
        if (change.sourceNote !== undefined && change.sourceNote !== customer.sourceNote) {
          values.sourceNote = change.sourceNote;
        }
        if (change.aiOff !== undefined && change.aiOff !== customer.aiOff) {
          values.aiOff = change.aiOff;
        }
        const tagsChanged =
          change.tags !== undefined && (await this.#replaceTags(tx, id, change.tags));
        const rowChanged = Object.keys(values).length > 0;
        if (rowChanged) {
          await tx
            .update(customers)
            .set({ ...values, updatedAt: sql`now()` })
            .where(eq(customers.id, id));
          // The triggers of part 1 announce the tags and the notes; nothing announces this row.
          await announce(tx, { type: 'customer.updated', customerId: id });
        }
        return {
          outcome: rowChanged || tagsChanged ? 'changed' : 'unchanged',
          aiOff: values.aiOff ?? null,
        };
      });
      if (saved.aiOff !== null) await this.#afterAiOff(id, saved.aiOff, managerId);
      return saved.outcome;
    });
  }

  /**
   * The conversations of a customer whose mark «AI не отвечает этому клиенту» changed (stage 10,
   * part 20), each in a short transaction of its own after the customer's: set — one of the AI goes
   * to the managers, to the one who set it, as when a manager takes it (handToManagers); cleared —
   * the mode stays (a manager gives it back with «Вернуть AI»). Either way a note of the system names
   * who did it and when, and the panels read the conversation again (`updated_at`).
   */
  async #afterAiOff(customerId: string, aiOff: boolean, managerId: string | null): Promise<void> {
    const rows = await withTransaction(this.pool, (tx) =>
      tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(eq(conversations.customerId, customerId))
        .orderBy(asc(conversations.id)),
    );
    for (const { id } of rows) {
      await withTransaction(this.pool, async (tx) => {
        await tx
          .update(conversations)
          .set({ updatedAt: sql`now()` })
          .where(eq(conversations.id, id));
        if (aiOff) await handToManagers(tx, id, managerId);
        await addModeNote(tx, id, { reason: aiOff ? 'ai_off' : 'ai_on', managerId });
      });
    }
  }
```

#### Правка `apps/api/src/customers/customers.controller.ts`

Было:

```ts
    const outcome = await this.store.update(id, change);
```

Стало:

```ts
    const outcome = await this.store.update(id, change, auth.manager.id);
```

#### Правка `apps/api/src/customers/customers.controller.ts`

Было:

```ts
        sourceNote: change.sourceNote !== undefined,
      },
```

Стало:

```ts
        sourceNote: change.sourceNote !== undefined,
        aiOff: change.aiOff,
      },
```

#### Правка `apps/api/src/customers/customer-merge-rules.ts`

Было:

```ts
  | 'source'
  | 'sourceNote'
>;
```

Стало:

```ts
  | 'source'
  | 'sourceNote'
  | 'aiOff'
>;
```

#### Правка `apps/api/src/customers/customer-merge-rules.ts`

Было:

```ts
    sourceNote: sameSource ? (survivor.sourceNote ?? other.sourceNote) : survivor.sourceNote,
  };
```

Стало:

```ts
    sourceNote: sameSource ? (survivor.sourceNote ?? other.sourceNote) : survivor.sourceNote,
    // «AI не отвечает этому клиенту» (stage 10, part 20): a regular customer of either record.
    aiOff: survivor.aiOff || other.aiOff,
  };
```

#### Правка `apps/api/src/customers/customer-merge.ts`

Было:

```ts
import { withoutCustomerData } from '../conversations/data-error.js';
import { lockIdentitiesOfCustomers } from '../conversations/identity-locks.js';
```

Стало:

```ts
import { handToManagers } from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { lockIdentitiesOfCustomers } from '../conversations/identity-locks.js';
import { addModeNote } from '../conversations/system-notes.js';
```

#### Правка `apps/api/src/customers/customer-merge.ts`

Было:

```ts
    await tx
      .update(customers)
      .set({ ...merged, updatedAt: sql`now()` })
      .where(eq(customers.id, survivorId));
```

Стало:

```ts
    await tx
      .update(customers)
      .set({ ...merged, updatedAt: sql`now()` })
      .where(eq(customers.id, survivorId));
    if (merged.aiOff) {
      // «AI не отвечает этому клиенту» of either record (stage 10, part 20): the conversations of
      // the AI of the record that stays go to the managers; their rows are locked above.
      const ofAi = await tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(and(eq(conversations.customerId, survivorId), eq(conversations.mode, 'ai')))
        .orderBy(asc(conversations.id));
      for (const { id } of ofAi) {
        await handToManagers(tx, id, null);
        await addModeNote(tx, id, { reason: 'ai_off', managerId: null });
      }
    }
```

- [ ] **Step 4: Тесты проходят, типы, коммит**

Run (по одному файлу): `for f in apps/api/test/regular-customers.int-spec.ts apps/api/src/customers/customer-merge-rules.spec.ts apps/api/test/customer-merge-api.int-spec.ts apps/api/test/customers-api.int-spec.ts apps/api/test/conversations-api.int-spec.ts apps/api/test/settings-api.int-spec.ts apps/api/test/customer-erase-api.int-spec.ts apps/api/test/conversation-modes.int-spec.ts apps/api/test/conversations-store.int-spec.ts apps/api/test/ai-turns.int-spec.ts apps/api/test/ai-turn-schedule.int-spec.ts; do echo "== $f"; pnpm vitest run $f 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: всё проходит, `types-ok`.

- [ ] **Step 5: Поправки тестов по прогону шага 4**

Прогон шага 4 нашёл две ошибки тестов (не кода): задание `ai.reply` первого сообщения остаётся в очереди (`created`) — `take` в тесте вызывается напрямую и задание не забирает, а новое не добавляется; и проверка ключей карточки в `customers-api` перечисляет их все.

#### Правка `apps/api/test/regular-customers.int-spec.ts`

Было:

```ts
    // The customer writes again: the conversation stays the managers', no turn is set.
    await record(storeOf(phone), fromNumber(phone));
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
    });
    expect(await jobsOf(first.conversationId)).toEqual([]);
```

Стало:

```ts
    // The customer writes again: the conversation stays the managers', no turn is set — only the
    // job of the first message waits (the test took the turn itself), none is added.
    await record(storeOf(phone), fromNumber(phone));
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
    });
    expect(await jobsOf(first.conversationId)).toEqual([{ state: 'created' }]);
```

#### Правка `apps/api/test/customers-api.int-spec.ts`

Было:

```ts
      expect(Object.keys(card).sort()).toEqual([
        'conversations',
```

Стало:

```ts
      expect(Object.keys(card).sort()).toEqual([
        'aiOff',
        'conversations',
```

Run: `for f in apps/api/test/regular-customers.int-spec.ts apps/api/test/customers-api.int-spec.ts; do pnpm vitest run $f 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done`

Expected: проходят.

```bash
git add apps/api/src apps/api/test
git commit -m "feat(conversations): a customer the AI does not answer — their conversations the managers', no turn, «Вернуть AI» refused

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Админка — переключатель, метка, «Вернуть AI», настройка

- [ ] **Step 1: Тесты и данные тестов**

#### Правка `apps/admin/src/test/conversations.ts`

Было:

```ts
  preexisting: false,
  assignedManager: null,
```

Стало:

```ts
  preexisting: false,
  aiOff: false,
  assignedManager: null,
```

#### Правка `apps/admin/src/test/customers.ts`

Было:

```ts
  sourceNote: null,
  tags: [],
```

Стало:

```ts
  sourceNote: null,
  aiOff: false,
  tags: [],
```

#### Правка `apps/admin/src/pages/conversations-page.spec.tsx`

Было:

```ts
  it('says the AI waits for the customer’s next message when it would not answer at once', async () => {
```

Стало:

```ts
  it('marks a regular customer and keeps «Вернуть AI» off with the reason (stage 10, part 20)', async () => {
    const api = signedIn();
    const held = { mode: 'human' as const, assignedManager: { id: STAFF.id, name: 'Анна' } };
    withConversation(api, conversation({ ...held, aiOff: true, aiAnswersOnReturn: false }), [
      message(),
    ]);
    renderApp(`/conversations/${ID}`);

    expect(
      await screen.findByText('AI не отвечает этому клиенту: снимите отметку в карточке клиента'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вернуть AI' })).toBeDisabled();
    expect(screen.getAllByText('Постоянный клиент').length).toBeGreaterThan(0);
  });

  it('says the AI waits for the customer’s next message when it would not answer at once', async () => {
```

#### Правка `apps/admin/src/pages/customer-page.spec.tsx`

Было:

```ts
  it('breaks a long name instead of widening the page', async () => {
```

Стало:

```ts
  it('lets a manager mark that the AI does not answer the customer, and clear it (stage 10, part 20)', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, { status: 200, body: customerCard({ aiOff: true }) });
    const { user } = renderAt(page);

    const toggle = await screen.findByRole('switch', { name: 'AI не отвечает этому клиенту' });
    expect(toggle).not.toBeChecked();
    expect(
      screen.getByText(/Если снять отметку, диалоги останутся у менеджеров/),
    ).toBeInTheDocument();
    await user.click(toggle);

    await waitFor(() => expect(toggle).toBeChecked());
    expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual({
      aiOff: true,
    });
  });

  it('breaks a long name instead of widening the page', async () => {
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/admin exec vitest run src/pages/conversations-page.spec.tsx src/pages/customer-page.spec.tsx 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8`

Expected: два новых теста падают (нет метки, подсказки и переключателя).

- [ ] **Step 3: Код**

Создайте `apps/admin/src/customers/customer-ai-off.tsx`:

```tsx
import type { CustomerCard } from '@amin/contracts';
import { Alert, Stack, Switch } from '@mantine/core';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useUpdateCustomer } from './use-customer.js';

/**
 * «AI не отвечает этому клиенту» (stage 10, part 20; the agency's task 5: its regular customers):
 * any manager sets it and clears it, at once, by one request; the card that comes back shows it.
 */
export function CustomerAiOffSwitch({ card }: { card: CustomerCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateCustomer(card.customer.id);
  return (
    <Stack gap="xs">
      <Switch
        label={t('customer.aiOff.label')}
        description={t('customer.aiOff.hint')}
        checked={card.aiOff}
        disabled={update.isPending}
        onChange={(event) => update.mutate({ aiOff: event.currentTarget.checked })}
      />
      {update.error && (
        <Alert color="red" role="alert">
          {dealErrorMessage(update.error, t, common)}
        </Alert>
      )}
    </Stack>
  );
}
```

#### Правка `apps/admin/src/pages/customer-page.tsx`

Было:

```tsx
import { CustomerProfileForm } from '../customers/customer-profile-form.js';
```

Стало:

```tsx
import { CustomerAiOffSwitch } from '../customers/customer-ai-off.js';
import { CustomerProfileForm } from '../customers/customer-profile-form.js';
```

#### Правка `apps/admin/src/pages/customer-page.tsx`

Было:

```tsx
      {!erased && (
        <Paper withBorder p="md">
          <CustomerProfileForm card={card} />
        </Paper>
      )}
```

Стало:

```tsx
      {!erased && (
        <Paper withBorder p="md">
          <CustomerAiOffSwitch card={card} />
        </Paper>
      )}
      {!erased && (
        <Paper withBorder p="md">
          <CustomerProfileForm card={card} />
        </Paper>
      )}
```

#### Правка `apps/admin/src/conversations/conversation-badges.tsx`

Было:

```tsx
      {!conversation.listed && (
        <Badge variant="outline" color="red">
          {t('conversations.notListed')}
        </Badge>
      )}
```

Стало:

```tsx
      {!conversation.listed && (
        <Badge variant="outline" color="red">
          {t('conversations.notListed')}
        </Badge>
      )}
      {conversation.aiOff && (
        <Badge variant="outline" color="teal">
          {t('conversations.regular')}
        </Badge>
      )}
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
  if (conversation.status === 'open') actions.push('close');
  return actions;
}
```

Стало:

```tsx
  if (conversation.status === 'open') actions.push('close');
  return actions;
}

/**
 * What the line under «Вернуть AI» says: the AI does not answer the customer (stage 10, part 20),
 * or whether it answers at once (part 14).
 */
function returnHintOf(conversation: ConversationSummary): 'aiOff' | 'now' | 'later' {
  if (conversation.aiOff) return 'aiOff';
  return conversation.aiAnswersOnReturn ? 'now' : 'later';
}
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
                variant={name === 'takeover' ? 'filled' : 'default'}
                loading={action.isPending && action.variables === name}
```

Стало:

```tsx
                variant={name === 'takeover' ? 'filled' : 'default'}
                loading={action.isPending && action.variables === name}
                disabled={name === 'return-to-ai' && current.aiOff}
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
            {t(
              current.aiAnswersOnReturn
                ? 'conversations.conversation.returnHint.now'
                : 'conversations.conversation.returnHint.later',
            )}
```

Стало:

```tsx
            {t(`conversations.conversation.returnHint.${returnHintOf(current)}`)}
```

#### Правка `apps/admin/src/conversations/conversations-error.ts`

Было:

```ts
  if (isApiRequestError(error, ConversationsErrorCode.replyTarget)) {
    return t('conversations.errors.replyTarget');
  }
```

Стало:

```ts
  if (isApiRequestError(error, ConversationsErrorCode.replyTarget)) {
    return t('conversations.errors.replyTarget');
  }
  if (isApiRequestError(error, ConversationsErrorCode.aiOff)) {
    return t('conversations.errors.aiOff');
  }
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
    notListed: 'Номер не в списке',
```

Стало:

```ts
    notListed: 'Номер не в списке',
    // ConversationSummary.aiOff (stage 10, part 20): the AI does not answer the customer.
    regular: 'Постоянный клиент',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        later: 'Если вернуть AI, сразу он не ответит — только на следующее сообщение клиента.',
```

Стало:

```ts
        later: 'Если вернуть AI, сразу он не ответит — только на следующее сообщение клиента.',
        aiOff: 'AI не отвечает этому клиенту: снимите отметку в карточке клиента',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      editFailed: 'WhatsApp не принял правку — попробуйте ещё раз.',
```

Стало:

```ts
      editFailed: 'WhatsApp не принял правку — попробуйте ещё раз.',
      aiOff:
        'AI не отвечает этому клиенту: вернуть AI нельзя, пока в карточке клиента стоит отметка.',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        excludedNumbers: {
          label: 'Исключения «Отвечать всем»',
          hint: 'Номера сотрудников, партнёров и родных: при включённом «Отвечать всем» их чаты отбрасываются при получении — не сохраняются и остаются без ответа. При выключенном не действуют.',
        },
```

Стало:

```ts
        excludedNumbers: {
          label: 'Исключения «Отвечать всем»',
          hint: 'Номера сотрудников, партнёров и родных: при включённом «Отвечать всем» их чаты отбрасываются при получении — не сохраняются и остаются без ответа. При выключенном не действуют.',
        },
        regularNumbers: {
          label: 'Постоянные клиенты — AI не отвечает',
          hint: 'Номера постоянных клиентов турфирмы. Клиент с такого номера при первом сообщении (или при следующем, если номер добавлен позже) получает в карточке отметку «AI не отвечает этому клиенту»: все его диалоги ведут менеджеры, переписка хранится и видна в панели. Номер, который стоит и среди исключений, отбрасывается целиком — исключение важнее. Если убрать номер из списка, отметка в карточке останется — её снимают там.',
        },
```

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
      tagsTooMany: 'Меток больше {{max}}: коллега добавил свои. Уберите лишние, чтобы сохранить.',
      save: 'Сохранить',
    },
```

Стало:

```ts
      tagsTooMany: 'Меток больше {{max}}: коллега добавил свои. Уберите лишние, чтобы сохранить.',
      save: 'Сохранить',
    },
    // «AI не отвечает этому клиенту» (stage 10, part 20): CustomerCard.aiOff.
    aiOff: {
      label: 'AI не отвечает этому клиенту',
      hint: 'Для постоянных клиентов: все диалоги клиента в WhatsApp и Instagram ведут менеджеры — AI не отвечает, «Вернуть AI» недоступна. Открытый диалог AI сразу переходит к вам. Если снять отметку, диалоги останутся у менеджеров, а «Вернуть AI» снова станет доступна. Номер из настройки «Постоянные клиенты — AI не отвечает» получит отметку снова при следующем сообщении — уберите его и оттуда.',
    },
```

- [ ] **Step 4: Тесты админки проходят, типы, коммит**

Run: `pnpm --filter @amin/admin exec vitest run src/pages/conversations-page.spec.tsx src/pages/customer-page.spec.tsx src/settings 2>&1 | grep -E "Test Files |Tests |FAIL" | head -6; pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: проходят, `types-ok`.

- [ ] **Step 5: Поправка теста по прогону шага 4**

Прогон шага 4: переключатель не найден по имени — Mantine оборачивает в `<label>` и подпись, и подсказку, имя переключателя — обе вместе.

#### Правка `apps/admin/src/pages/customer-page.spec.tsx`

Было:

```ts
    const toggle = await screen.findByRole('switch', { name: 'AI не отвечает этому клиенту' });
```

Стало:

```ts
    // Mantine's label holds the hint too: the name begins with the label.
    const toggle = await screen.findByRole('switch', { name: /^AI не отвечает этому клиенту/ });
```

Run: `pnpm --filter @amin/admin exec vitest run src/pages/customer-page.spec.tsx 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4`

Expected: проходит.

```bash
git add apps/admin/src
git commit -m "feat(admin): «AI не отвечает этому клиенту» in the card, «Постоянный клиент» in the conversations, «Вернуть AI» off with its reason

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Проверки конца части

- [ ] **Step 1: Типы, линтер, prettier, тесты, сборка**

Run:

```bash
pnpm -r exec tsc --noEmit -p tsconfig.json && echo types-ok
git diff --name-only main -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only main | xargs pnpm exec prettier --check --ignore-unknown
pnpm --filter @amin/admin exec vitest run 2>&1 | grep -E "Test Files |Tests " | head -3
pnpm build 2>&1 | tail -3
```

Плюс затронутые файлы тестов `apps/api` по одному (как в задаче 3, шаг 4) и `ai-eval`/тестовый чат: `apps/api/src/ai/test-chat`, `apps/api/src/ai/eval` — по одному.

Expected: всё зелёное.

Настоящий вывод prettier: `[warn] apps/admin/src/pages/customer-page.spec.tsx` — одна проверка `toEqual` в новом тесте переносилась иначе; `prettier --write` поправил её отдельным коммитом (`style(admin): prettier …`), текст задачи 4 исправлен под него.

## Настоящие выводы применения

- Задача 1: до миграции — 7 падений `migrate.int-spec.ts` (счётчики и новый тест); drizzle-kit: `[✓] Your SQL migration file ➜ drizzle/0060_regular_customers.sql 🚀`, SQL `ALTER TABLE "customers" ADD COLUMN "ai_off" boolean DEFAULT false NOT NULL;`; `_journal.json` drizzle-kit записал без перевода строки в конце — дописан (`printf '\n'`). После: migrate 15/15, deals-transfer 22/22, hotel-tables 7/7, schema 12/12; `drizzle-kit check` — «Everything's fine 🐶🔥»; повторная генерация — «No schema changes, nothing to migrate 😴».
- Задача 2: до кода — 4 падения из 144; после — 145/145, `types-ok`.
- Задача 3: до кода — `regular-customers` 6 падений (отметка не действует), merge-rules 1 падение из 18; после кода — 2 ошибки тестов (шаг 5), затем: regular-customers 7/7, merge-rules 18/18, customer-merge-api 55/55, customers-api 34/34, conversations-api 15/15, settings-api 35/35, customer-erase-api 14/14, conversation-modes 11/11, conversations-store 13/13, ai-turns 25/25, ai-turn-schedule 12/12; `types-ok`.
- Задача 4: до кода — 2 падения из 33; после — 1 (шаг 5, имя переключателя), затем 19/19 и `src/settings` с conversations-page — 134/134; все тесты админки: `Test Files 88 passed (88)`, `Tests 702 passed (702)`.
- Задача 5: `pnpm -r exec tsc --noEmit` — код 0; eslint по изменённым файлам — без замечаний; prettier — одно замечание (см. выше), после правки «All matched files use Prettier code style!»; `pnpm build` — admin «✓ built», «check-no-eval: 46 chunks load without new Function()», api «Done». Тестовый чат и `ai-eval`: `src/ai/test-chat` 10/10, `src/ai/eval` 140/140, `test-chat-api` 5/5, `eval-run-runner` 6/6; `test-chat-runner` 11/12 — падение и на `main` `1bf3dd65` (`levels: true`, часть 19), не связано с этой частью. Каналы: channel-pipeline 3/3, ai-turns-answer-all 3/3, answer-all-reading 11/11.
- Новых тестов: 18 (regular-customers 7, merge-rules 1, customer-merge-api 1, customers-api 2, settings-api 2 — маршрут в двух проверках доступа, migrate 1, contracts 2, admin 2).

## Исправления итоговой проверки

1. **Ход AI, начатый до отметки, не отправляет ответ.** Если вторая транзакция `CustomersStore.#afterAiOff` упала, отметка `customers.ai_off` уже стоит, а диалог остался в режиме `ai`. (а) `OutgoingMessages.queueReply` для сообщения автора `ai` без `handoff` (прощальный `handoff_final` уходит) читает `customers.ai_off` клиента диалога и при отметке возвращает `{ outcome: 'not-ai' }` — как при режиме `human`; тест в `outgoing-messages.int-spec.ts`. (б) `CustomersStore.update` вызывает `#afterAiOff` при каждом `change.aiOff === true`, даже если в базе уже `true` (`aiOff: values.aiOff ?? (change.aiOff === true ? true : null)`), а системную заметку при установке пишет только если `handToManagers` вернул `true`; тест в `regular-customers.int-spec.ts` («a mark pressed again repairs a half-done one»: диалог у менеджеров, одна заметка, повторное нажатие заметку не добавляет). Коммит `670b3129`.
2. **Номер из списка и сообщение только с LID.** В `ConversationsStore.#record` к `regular` добавлен `#knownRegular`: если сообщение само номера не называет, список сверяется с уже известными телефонами клиента (`customers.phone` и идентификаторы вида `phone`) через `ContactPolicy.regular(channel, known, tx)`. Тест в `regular-customers.int-spec.ts` (клиент известен с телефоном, номер добавлен в список, при «Отвечать всем» сообщение пришло с LID: отметка стоит, диалог у менеджеров). До исправления тест падал. Коммит `efd1c1ff`.
3. **Подсказка настройки.** В `apps/admin/src/i18n/ru.ts` (`regularNumbers.hint`) и в описании `whatsapp.regularNumbers` в `packages/contracts/src/settings.ts` дописано: при выключенном «Отвечать всем» список действует только для разрешённых номеров, остальные чаты по-прежнему не хранятся. Название настройки целиком не повторяется (ссылка в «» — как у соседних подсказок). Все тесты админки: 88 файлов, 702 теста. Коммит `4dc2d004`.
4. **Устаревший тест после части 19.** В `apps/api/test/test-chat-runner.int-spec.ts` ожидание заменено на `expect(searchCalls).toEqual([{ pageSize: 8, forAi: true, levels: true }]);`; файл целиком 12/12. Коммит `4dc2d004`.
