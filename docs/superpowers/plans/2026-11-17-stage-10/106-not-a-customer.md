# Этап 10, часть 106 — отметка «Не клиент»: контакт вне CRM, очереди и аналитики, бот ему не отвечает

> Порядок — `docs/superpowers/PROCESS.md`. Вид части (решает координатор; автор предлагает): **данные клиентов, миграция, доступ к действиям с клиентом** — шаг 1 → шаг 4 (итоговая проверка) → одно исправление → слияние.

**Источник.** Владелец 2026-12-15: «среди диалогов есть контакты которые не клиенты. как их убирать из crm? а то он портит данные там и в аналитике». Координатор предложил отметку, владелец: «Делай отметку». Согласовано: отметка «Не клиент» у контакта с видом («Партнёр / поставщик», «Сотрудник», «Личный контакт», «Спам», «Другое»), кнопка в карточке клиента и в шапке чата («Диалоги» и чат в карточке), ставят менеджер и администратор; контакт пропадает из CRM (списки, «Нужно действие», счётчики меню, «Без ответственного»), его открытая сделка закрывается служебной причиной, аналитика не считает его за всё время, бот не отвечает и сделок не открывает; переписка остаётся в «Диалогах» с фильтром «Не клиенты»; «Это клиент» снимает отметку. Исключения WhatsApp (`whatsapp.excludedNumbers`) не трогаются — их чаты не сохраняются.

**Откуда код.** Текст написан сразу с полным кодом по `main` `d8415bdc` (последняя часть в `main` — 105); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `d8415bdc`), задача за задачей скриптом частей 73–105 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`: блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было», иначе ошибка), коммит на задачу. Снимок drizzle — командой, приведённой в плане (`drizzle-kit generate` в копии папки миграций: в самой папке он назвал бы файлы по `idx` и перезаписал бы чужой снимок — так было в частях 97/98).

## Что выяснено (код `main` `d8415bdc`)

- **Отметка «AI не отвечает этому клиенту»** (`customers.ai_off`, часть 20) — образец: `CustomersStore.update` ставит её в транзакции клиента (`FOR NO KEY UPDATE`), запись в историю (`customer_changes`, поле `aiOff`), затем по диалогу короткие транзакции `#afterAiOff`: `handToManagers` (диалог AI → `human`, отмена неотправленных ответов AI) и служебная заметка `addModeNote` («Менеджер … отметил: AI не отвечает…»). Проверки: `AiTurns.#gate` (`regular`), `OutgoingMessages.#aiOff` (ответ AI не уходит), `ConversationsStore.#record` (новый диалог — `human`, диалог AI уходит менеджерам), `ConversationModes.returnToAi` (`ai_off` — «Вернуть AI» отказ 409). Права: `CustomersController` — `@Roles('manager', 'admin')`; `SameOriginGuard` — глобальный (`APP_GUARD`) для `POST/PUT/PATCH/DELETE`.
- **Служебные причины закрытия сделки** — `DEAL_SERVICE_LOST_REASONS = ['customer_erased', 'merged']` (`packages/contracts/src/deal-lost.ts`), список схемы `DEAL_ALL_LOST_REASONS` (`schema.ts`), ограничение `deals_lost_reason_check` (миграция 0046, тест `deals-tables` сверяет списки). Менеджеру предлагаются только `DEAL_LOST_REASONS` (`deal-lost-dialog.tsx`); «Почему отказались» аналитики — только они же (`lost()` в `analytics-sql.ts`); воронка и обращения — `REAL_DEAL` (не `merged`, не `customer_erased`). Закрытие сделки менеджером (`DealsStore.lose`): блокировка клиента, сделки, заявок (`deal-links.ts`), `cancelLivingLeads` (заявки «Новая», «В работе», «Бронь» → «Отменена»), `lostValues`, событие `lost`; при оплате — подтверждение (`paid_confirm_required`). «Вернуть в работу» отказывает сделке `merged`.
- **Очередь «Нужно действие»** (часть 103): все источники (`customer-waiting`, `ai-question`, `failed-reply`, `handed-over`, `ai-idle` — по диалогам; `deal-stuck`, `payment-due`, `reminder` — по сделкам) строятся двумя запросами `conversationRowsQuery` и `dealRowsQuery` (`today-rows.ts`), оба соединяют клиента с условием «не удалён, не в архиве». Счётчик меню «Нужно действие» — `tabs.action` из `GET /crm/counts`; «Без ответственного» (меню, вкладка, «Диалоги») — `waitsForHolder()` (`customer-holder.ts`). Вкладки CRM `mine`, `open`, `closed`, счётчики стадий — `CrmReader` через `filtersOf` (применяется ко всем вкладкам и к фильтру очереди `#passing`). Список «Клиенты» (`GET /customers`, поиск «Новой сделки») — `CustomersList.list`; старый список сделок `GET /deals` — `DealsReader` (`whereOf`).
- **Новые сделки** открывает `deal.sweep` (`deal-sweep.service.ts`): шаг 1 — заявки без сделки (`leadsWithoutDeal`), шаг 2 — диалоги с новым словом клиента (`conversationsForNewDeal`), оба исключают удалённых клиентов в SQL, а транзакция перепроверяет (`#customer`). Вручную — `DealsStore.create` (по диалогу), `createForCustomer`, `LeadsStore.create` (заявка по клиенту открывает сделку «Заявка»); «Вернуть в работу» — `DealsStore.reopen`.
- **Аналитика** (часть 105, `analytics-sql.ts`): каждый запрос соединяет клиента и фильтрует `LIVE` (`c.erased_at is null`) — новые клиенты, обращения, брони/оплаты, заявки, «бот довёл/передал», отказы, «в работе» по менеджеру, ответы (через подзапрос диалогов живых клиентов), спрос, поиски; «ждут» — очередь `TodayReader.queue('all')`. Сделки — ещё `REAL_DEAL`.
- **«Диалоги»** (`ConversationsReader.list`): фильтры `open`, `mine`, `unheld`, `attention` («Ждут менеджера» — пометка в диалоге AI), `closed` (`CONVERSATION_FILTERS`); сводка диалога несёт `aiOff`. Шапка чата — `ConversationThread` (страница диалога и чат в карточке), меню «⋯», кнопки «Взять у AI»/«Вернуть AI» (выключена при `aiOff`).
- **Объединение клиентов** (`CustomerMerge`): значения — `mergedCustomerValues` (`customer-merge-rules.ts`, `aiOff` — «или»), заметка о неперенесённом — `mergeNoteText`; окно — `CustomerMergeReader.preview`.
- **Удаление данных клиента** (`customer-erasure.ts`) стирает слова менеджера (`source_note`), отметки (`ai_off`, источник) оставляет.
- **Последняя миграция** — `0131_phone_answered_marks` (`idx 121`, `when` `1797325200000` = 15.12.2026 09:00 UTC, снимок `e2df1194-3355-41cd-82bf-6d2461a57cd6`). Счётчики числа миграций в интеграционных тестах (по коммиту 0131 `cbc9bbff`): `migrate.int-spec.ts` (122 — весь прогон, оба бегуна, четыре `count`; 68, 67, 62, 60, 71), `deals-transfer` (76), `hotel-tables` (82 — `reopened` и `applied`), `booking-photos-migration` (13 — три места), `two-whatsapp-numbers` (14), `excursion-tours-migration` (4 — три места), `excursion-posters-migration` (2 — три места), `phone-marks-migration` (1 — три места). Остальные считают через `migrationsUpTo` или `toBeGreaterThanOrEqual`; `customer-holder.int-spec.ts` повторяет последнюю миграцию (`applied: 1` — остаётся).

## Решения автора (владелец их прочитает)

1. **Данные.** У клиента четыре поля: `not_customer` (вид: `partner`, `staff`, `personal`, `spam`, `other`; пусто — клиент), `not_customer_note` (необязательный комментарий до 200 знаков — к любому виду, в окне подсказка «например: водитель трансфера»), `not_customer_at`, `not_customer_by` (менеджер; `ON DELETE SET NULL`). Ограничения: вид из списка; вид и время вместе; комментарий только при виде. Служебная причина закрытия сделки `not_customer` (в `DEAL_SERVICE_LOST_REASONS`: менеджеру не предлагается, «Почему отказались» её не показывает, обращения и воронка такую сделку не считают — `REAL_DEAL`). История клиента — поле `notCustomer` (до/после — код вида). Миграция `0132_not_customer` только добавляет столбцы и расширяет три ограничения; старый код новых столбцов не читает, сделок с `not_customer` не пишет — совместима на время выкладки.
2. **Кто ставит.** Менеджер и администратор: `PUT /customers/:id/not-customer` (`{ kind, note? }`) и `DELETE /customers/:id/not-customer` («Это клиент») в `CustomersController` (`@Roles('manager', 'admin')`, `SameOriginGuard` глобальный); оба отвечают карточкой клиента. Удалённому клиенту — отказ (`DEAL_CUSTOMER_ERASED`, как прочие изменения).
3. **Что делает отметка** (одна транзакция; клиент `FOR UPDATE`, как удаление данных: ручная сделка, заявка, `deal.sweep` берут клиента `FOR KEY SHARE` и ждут её, затем видят отметку): открытая сделка закрывается `lost` с причиной `not_customer` (событие `lost` от менеджера, без комментария), её заявки «Новая» и «В работе» отменяются (`cancelLivingLeads`, в истории заявки — менеджер); так же — живые заявки клиента, ещё не привязанные к сделке (`deal_id` пуст), иначе `deal.sweep` после «Это клиент» открыл бы из них сделку; поэтому шаг 1 `deal.sweep` не берёт отменённые заявки (`l.status <> 'cancelled'`). **Бронь и оплата — отказ:** открытая сделка на «Бронь», «Оплата», «В поездке», оплаченная заявка открытой сделки или забронированная заявка клиента — `409 CUSTOMER_NOT_CUSTOMER_BOOKED` («У контакта бронь или оплата — … Сначала закройте сделку или отмените бронь»): деньги и брони решает менеджер, не отметка. Запись в истории клиента. Затем по каждому диалогу — короткая транзакция: диалог AI уходит менеджерам (`handToManagers`, без «ответственного»: спам не закрепляется за менеджером), пометка «Ждёт менеджера» снимается, служебная заметка «Менеджер … отметил контакт: не клиент (вид) — бот не отвечает, сделки не открываются». Повторное нажатие с тем же видом и словами ничего не пишет, но доделывает диалоги.
4. **Где его больше нет** (условие `not_customer is null` у уже соединённого клиента — дешёвое): оба запроса очереди (`today-rows.ts`: все восемь источников, счётчик меню и вкладка «Нужно действие», «ждут» аналитики), `filtersOf` CRM (все вкладки, счётчики вкладок и стадий), `waitsForHolder` («Без ответственного» — меню, вкладка, фильтр «Диалогов»), `GET /customers`, `GET /deals`, `deal.sweep` (шаги 1 и 2 и проверка в транзакции), аналитика — `LIVE` (все запросы, за всё время, включая списки за цифрами) и `REAL_DEAL` (сделка, закрытая отметкой, — не обращение и после снятия отметки).
5. **Бот.** Как «AI не отвечает»: ход AI пропускается (`#gate`, причина `not_customer`; если диалог ещё у AI — уходит менеджерам с заметкой без имени), ответ AI не уходит (`OutgoingMessages`), новое сообщение не ставит ход: новый диалог такого контакта — `human`, диалог AI уходит менеджерам с заметкой «Контакт отмечен «Не клиент» — бот не отвечает, диалог у менеджеров.»; «Вернуть AI» — отказ `409 CONVERSATION_NOT_CUSTOMER`, кнопка в шапке выключена с подсказкой. Сделка по новому сообщению не открывается (п. 4), дела в очереди не появляется. Вручную «Новая сделка», «Новая заявка» по клиенту и «Вернуть в работу» — отказ `409 DEAL_NOT_CUSTOMER` («сначала нажмите «Это клиент»»).
6. **«Диалоги».** Переписка остаётся, писать можно. В обычных списках («Открытые», «Мои», «Закрытые») такие диалоги **показываются** с серым бейджем «Не клиент · вид»; «Ждут менеджера» и «Без ответственного» их не включают; новый фильтр «Не клиенты» — только они (`not_customers`). Счётчик непрочитанных «Диалогов» в меню их считает: это переписка, а не CRM.
7. **«Это клиент»** снимает отметку (поля пустые, история, заметка в каждом диалоге «Менеджер … снял отметку «Не клиент»: контакт снова в CRM. Диалог остаётся у менеджеров, «Вернуть AI» снова доступна.»). Контакт возвращается во все списки. **Закрытые отметкой сделки не переоткрываются:** следующее сообщение клиента откроет новую сделку как обычно (`crm.newDealQuietDays` после закрытия, как после любой проигранной; или раньше, если бот снова ищет туры), менеджер может «Вернуть в работу» сам; отменённые заявки остаются отменёнными. Диалоги остаются у менеджеров — «Вернуть AI» снова доступна.
8. **Объединение клиентов.** Итог «Не клиент», только если отмечены **обе** записи (вид, слова, время, кто — оставшейся). Если отмечена одна — итог клиент: отметка снимается, заметка объединения говорит «отметка «Не клиент» (вид): у другой записи её не было», окно объединения предупреждает заранее («Отметка «Не клиент» будет снята…»); если отметка была у оставшейся записи — запись в истории. Так у «не клиента» не окажется открытой сделки второй записи.
9. **Удаление данных** стирает комментарий отметки (слова менеджера), вид и время остаются (как `ai_off` и источник).
10. **Интерфейс** (тексты в `ru.ts`, раздел `notCustomer`): в карточке клиента — кнопка «Не клиент…» среди действий и серый бейдж в шапке; у отмеченного — серая плашка «Не клиент: вид» с комментарием, «Отметил(а) имя, дата» и кнопкой «Это клиент»; в шапке чата — пункт меню «⋯» «Не клиент…», у отмеченного — та же плашка под шапкой. Окно «Отметить: не клиент»: вид — пять вариантов, комментарий, что произойдёт, «Отметить». В «Диалогах» — фильтр «Не клиенты» (ряд фильтров на телефоне прокручивается).

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts exec tsc --noEmit`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin exec tsc --noEmit`), eslint и prettier по изменённым файлам, тесты затронутых файлов. Интеграционные — на временном PostgreSQL 16 со стабом `uuidv7()`, упорядоченным по времени (свой каталог `/tmp/pg106`, порт 55506, от пользователя `postgres`; `RETURNING old.mode` в `conversation-modes.ts` на время прогона местно заменяется подзапросом и в коммит не попадает; после проверок кластер остановить и удалить; проекту нужен 18 — полный прогон делает CI). В конце части — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`, `bash scripts/e2e-smoke.sh`.
2. Условие отметки во всех запросах — по уже соединённой строке клиента (`customers.not_customer is null`), без новых подзапросов; тесты скорости `today-speed`, `analytics-speed`, `deals-speed`, `deal-sweep-speed` проходят.
3. Тесты без `ORDER BY` по тексту без `COLLATE "C"` и без одинаковых времён там, где важен порядок; строки сравниваются по `id` или множеством.
4. Живых запросов нет. `.env` и `connections.md` не читаются.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/106-not-a-customer.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---
### Task 1: Данные отметки: виды, служебная причина, поле истории; миграция 0132, снимок, счётчики миграций

**Files:**
- Create: `packages/contracts/src/not-customer.ts`, `packages/contracts/src/not-customer.spec.ts`
- Modify: `packages/contracts/src/index.ts`, `packages/contracts/src/deal-lost.ts`, `packages/contracts/src/deals.spec.ts`, `packages/contracts/src/customers-crm.ts`
- Modify: `apps/api/src/db/schema.ts`
- Create: `apps/api/drizzle/0132_not_customer.sql`, `apps/api/drizzle/meta/0132_snapshot.json` (командой), `apps/api/test/not-customer-migration.int-spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`; счётчики: `apps/api/test/migrate.int-spec.ts`, `deals-transfer.int-spec.ts`, `hotel-tables.int-spec.ts`, `booking-photos-migration.int-spec.ts`, `two-whatsapp-numbers.int-spec.ts`, `excursion-tours-migration.int-spec.ts`, `excursion-posters-migration.int-spec.ts`, `phone-marks-migration.int-spec.ts`
- Modify (тексты для типов): `apps/admin/src/i18n/ru.ts`, `apps/admin/src/i18n/ru-deals.ts`, `apps/admin/src/customers/customer-history.tsx`

- [ ] **Step 1: Тесты**

#### Файл `packages/contracts/src/not-customer.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import { CUSTOMER_CHANGE_FIELDS } from './customers-crm.js';
import { DEAL_LOST_REASONS, DEAL_SERVICE_LOST_REASONS } from './deal-lost.js';
import {
  NOT_CUSTOMER_KINDS,
  NOT_CUSTOMER_NOTE_MAX,
  NotCustomerMarkSchema,
} from './not-customer.js';

/** «Не клиент» (stage 10, part 106): what a manager marks a contact with. */
describe('the mark «Не клиент»', () => {
  it('has the five kinds the owner agreed', () => {
    expect(NOT_CUSTOMER_KINDS).toEqual(['partner', 'staff', 'personal', 'spam', 'other']);
    expect(NOT_CUSTOMER_NOTE_MAX).toBe(200);
  });

  it('takes a kind, and a few words trimmed', () => {
    expect(NotCustomerMarkSchema.parse({ kind: 'spam' })).toEqual({ kind: 'spam' });
    expect(NotCustomerMarkSchema.parse({ kind: 'other', note: '  водитель трансфера ' })).toEqual({
      kind: 'other',
      note: 'водитель трансфера',
    });
    expect(
      NotCustomerMarkSchema.parse({ kind: 'partner', note: 'я'.repeat(NOT_CUSTOMER_NOTE_MAX) }),
    ).toMatchObject({ kind: 'partner' });
  });

  it('refuses an unknown kind, empty or too long words, a NUL and anything else', () => {
    for (const body of [
      {},
      { kind: 'boss' },
      { kind: 'other', note: '   ' },
      { kind: 'other', note: 'я'.repeat(NOT_CUSTOMER_NOTE_MAX + 1) },
      { kind: 'other', note: 'a\u0000b' },
      { kind: 'spam', reason: 'x' },
    ]) {
      expect(NotCustomerMarkSchema.safeParse(body).success).toBe(false);
    }
  });

  it('closes a deal by a reason of the system, never offered to a manager', () => {
    expect(DEAL_SERVICE_LOST_REASONS).toContain('not_customer');
    expect(DEAL_LOST_REASONS).not.toContain('not_customer');
  });

  it('is in the history of a customer', () => {
    expect(CUSTOMER_CHANGE_FIELDS).toContain('notCustomer');
  });
});
```

#### Правка `packages/contracts/src/deals.spec.ts`

Было:

```ts
    expect(DEAL_SERVICE_LOST_REASONS).toEqual(['customer_erased', 'merged']);
```

Стало:

```ts
    expect(DEAL_SERVICE_LOST_REASONS).toEqual(['customer_erased', 'merged', 'not_customer']);
```

#### Файл `apps/api/test/not-customer-migration.int-spec.ts`

```ts
import { NOT_CUSTOMER_KINDS as CONTRACT_KINDS } from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { NOT_CUSTOMER_KINDS, NOT_CUSTOMER_NOTE_MAX } from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0132 (stage 10, part 106), in a database of its own that stands as before it: the mark
 * «Не клиент» of a customer — its kind, a manager's words, when and who — every customer there is a
 * customer still; a deal is lost by the reason of the system `not_customer`; the history records
 * the mark. The code before the part reads none of it. Run again, nothing changes.
 */

const CHECK_VIOLATION = '23514';

describe('migration 0132_not_customer', () => {
  let database: { name: string; url: string };
  let client: pg.Client;
  let customerId: string;
  let managerId: string;
  let dealId: string;

  /** The code of the error of a statement; null — it went through. */
  async function refusal(text: string, values: unknown[]): Promise<string | null> {
    try {
      await client.query('SAVEPOINT probe');
      await client.query(text, values);
      await client.query('RELEASE SAVEPOINT probe');
      return null;
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT probe');
      return (error as { code?: string }).code ?? 'unknown';
    }
  }

  beforeAll(async () => {
    database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    const before = await migrationsUpTo('0131_phone_answered_marks');
    try {
      await runMigrations(database.url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    const { rows: managers } = await client.query<{ id: string }>(
      `INSERT INTO managers (username, name, password_hash, role)
       VALUES ('marks-106', 'Айпери', 'scrypt$placeholder', 'manager') RETURNING id`,
    );
    managerId = managers[0]!.id;
    const { rows: customers } = await client.query<{ id: string }>(
      "INSERT INTO customers (name) VALUES ('Водитель') RETURNING id",
    );
    customerId = customers[0]!.id;
    const { rows: deals } = await client.query<{ id: string }>(
      `INSERT INTO deals (customer_id, stage, facts_since) VALUES ($1, 'discovery', now())
       RETURNING id`,
      [customerId],
    );
    dealId = deals[0]!.id;
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(inject('adminUrl'), database.name);
  });

  it('adds the mark; every customer there is stays a customer', async () => {
    expect(await runMigrations(database.url)).toEqual({ applied: 1 });

    const { rows } = await client.query(
      `SELECT not_customer, not_customer_note, not_customer_at, not_customer_by
         FROM customers WHERE id = $1`,
      [customerId],
    );
    expect(rows).toEqual([
      { not_customer: null, not_customer_note: null, not_customer_at: null, not_customer_by: null },
    ]);
  });

  it('takes a kind with its time and words, and refuses what does not hold together', async () => {
    await client.query('BEGIN');
    try {
      const mark = (kind: string | null, at: string | null, note: string | null) =>
        refusal(
          `UPDATE customers SET not_customer = $2, not_customer_at = $3, not_customer_note = $4,
             not_customer_by = $5 WHERE id = $1`,
          [customerId, kind, at, note, managerId],
        );
      expect(await mark('partner', '2026-12-15T10:00:00Z', 'поставщик трансфера')).toBeNull();
      expect(await mark('spam', '2026-12-15T10:00:00Z', null)).toBeNull();
      expect(await mark('boss', '2026-12-15T10:00:00Z', null)).toBe(CHECK_VIOLATION);
      expect(await mark('spam', null, null)).toBe(CHECK_VIOLATION);
      expect(await mark(null, '2026-12-15T10:00:00Z', null)).toBe(CHECK_VIOLATION);
      expect(await mark(null, null, 'слова без отметки')).toBe(CHECK_VIOLATION);
      expect(await mark('other', '2026-12-15T10:00:00Z', '')).toBe(CHECK_VIOLATION);
      expect(
        await mark('other', '2026-12-15T10:00:00Z', 'я'.repeat(NOT_CUSTOMER_NOTE_MAX + 1)),
      ).toBe(CHECK_VIOLATION);
      // A manager deleted: who marked is forgotten, the mark stays.
      await client.query('UPDATE customers SET not_customer_by = NULL WHERE id = $1', [customerId]);
      const { rows } = await client.query(
        'SELECT not_customer, not_customer_note FROM customers WHERE id = $1',
        [customerId],
      );
      expect(rows).toEqual([{ not_customer: 'spam', not_customer_note: null }]);
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('closes a deal by the reason not_customer and records the mark in the history', async () => {
    await client.query('BEGIN');
    try {
      expect(
        await refusal(
          `UPDATE deals SET stage = 'lost', lost_reason = 'not_customer', lost_from_stage = 'discovery',
             closed_at = now() WHERE id = $1`,
          [dealId],
        ),
      ).toBeNull();
      expect(
        await refusal(
          `INSERT INTO customer_changes (customer_id, manager_id, field, before, after)
           VALUES ($1, $2, 'notCustomer', NULL, 'partner')`,
          [customerId, managerId],
        ),
      ).toBeNull();
      expect(
        await refusal("UPDATE deals SET lost_reason = 'not_a_reason' WHERE id = $1", [dealId]),
      ).toBe(CHECK_VIOLATION);
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('changes nothing when run again', async () => {
    const before = await client.query('SELECT * FROM customers WHERE id = $1', [customerId]);

    expect(await reopenMigrationsFrom(client, '0132_not_customer')).toBe(1);
    expect(await runMigrations(database.url)).toEqual({ applied: 1 });

    const after = await client.query('SELECT * FROM customers WHERE id = $1', [customerId]);
    expect(after.rows).toEqual(before.rows);
  });

  it('keeps the kinds of the schema and of the contracts the same', () => {
    expect([...NOT_CUSTOMER_KINDS]).toEqual([...CONTRACT_KINDS]);
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/contracts exec vitest run src/not-customer.spec.ts src/deals.spec.ts`; интеграционный `test/not-customer-migration.int-spec.ts` на временном PostgreSQL 16.
Expected: FAIL — нет файла `./not-customer.js`; `DEAL_SERVICE_LOST_REASONS` без `not_customer`; нет миграции 0132 (`{ applied: 0 }` вместо `{ applied: 1 }`, у схемы нет `NOT_CUSTOMER_KINDS`).

- [ ] **Step 3: Код**

#### Файл `packages/contracts/src/not-customer.ts`

```ts
import * as z from 'zod';

/*
 * «Не клиент» (stage 10, part 106; the owner: «среди диалогов есть контакты которые не клиенты …
 * Делай отметку»): a contact of «Диалоги» who is not a customer — a partner or a supplier, an
 * employee, a personal contact, spam, another. The contact is out of the CRM, the queue «Нужно
 * действие» and «Аналитика», for all time; the bot does not answer them and no deal is opened for
 * them. Their conversations stay in «Диалоги», where a manager writes to them as before. «Это
 * клиент» takes the mark away. A file of its own: the conversations and the customers both need it.
 */

/** The kinds of a contact who is not a customer. */
export const NOT_CUSTOMER_KINDS = ['partner', 'staff', 'personal', 'spam', 'other'] as const;
export type NotCustomerKind = (typeof NOT_CUSTOMER_KINDS)[number];

/** The longest words of a manager about such a contact. */
export const NOT_CUSTOMER_NOTE_MAX = 200;

/** Body of `PUT /api/customers/:id/not-customer`: the kind, and a few words if any. */
export const NotCustomerMarkSchema = z.strictObject({
  kind: z.enum(NOT_CUSTOMER_KINDS),
  note: z
    .string()
    .trim()
    .min(1)
    .max(NOT_CUSTOMER_NOTE_MAX)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' })
    .optional(),
});
export type NotCustomerMark = z.infer<typeof NotCustomerMarkSchema>;
export type NotCustomerMarkInput = z.input<typeof NotCustomerMarkSchema>;
```

#### Правка `packages/contracts/src/index.ts`

Было:

```ts
export * from './meal-rules.js';
export * from './media.js';
```

Стало:

```ts
export * from './meal-rules.js';
export * from './media.js';
export * from './not-customer.js';
```

#### Правка `packages/contracts/src/deal-lost.ts`

Было:

```ts
/** The reasons only the system writes: never offered to a manager. */
export const DEAL_SERVICE_LOST_REASONS = ['customer_erased', 'merged'] as const;
```

Стало:

```ts
/**
 * The reasons only the system writes: never offered to a manager. `not_customer` (stage 10, part
 * 106): the contact was marked «Не клиент» — the deal was no request, «Аналитика» counts it nowhere.
 */
export const DEAL_SERVICE_LOST_REASONS = ['customer_erased', 'merged', 'not_customer'] as const;
```

#### Правка `packages/contracts/src/customers-crm.ts`

Было:

```ts
  'archived',
  'aiOff',
  'manager',
] as const;
export type CustomerChangeField = (typeof CUSTOMER_CHANGE_FIELDS)[number];
```

Стало:

```ts
  'archived',
  'aiOff',
  'manager',
  // «Не клиент» (stage 10, part 106): the kind before and after; null — a customer.
  'notCustomer',
] as const;
export type CustomerChangeField = (typeof CUSTOMER_CHANGE_FIELDS)[number];
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
  'archived',
  'aiOff',
  'manager',
] as const;
export type CustomerChangeField = (typeof CUSTOMER_CHANGE_FIELDS)[number];
```

Стало:

```ts
  'archived',
  'aiOff',
  'manager',
  'notCustomer',
] as const;
export type CustomerChangeField = (typeof CUSTOMER_CHANGE_FIELDS)[number];
/**
 * «Не клиент» (stage 10, part 106): the kinds of a contact who is not a customer and the longest
 * words about one — `NOT_CUSTOMER_KINDS`, `NOT_CUSTOMER_NOTE_MAX` of @amin/contracts (a test checks).
 */
export const NOT_CUSTOMER_KINDS = ['partner', 'staff', 'personal', 'spam', 'other'] as const;
export type NotCustomerKind = (typeof NOT_CUSTOMER_KINDS)[number];
export const NOT_CUSTOMER_NOTE_MAX = 200;
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    aiOff: boolean('ai_off').notNull().default(false),
    /**
     * The customer's Instagram username as a manager wrote it (stage 10, part 46); empty — none
```

Стало:

```ts
    aiOff: boolean('ai_off').notNull().default(false),
    /**
     * «Не клиент» (stage 10, part 106; the owner: «Делай отметку»): the contact is not a customer —
     * a partner or a supplier, an employee, a personal contact, spam, another. Out of the CRM, the
     * queue and «Аналитика» for all time; the bot does not answer them, no deal is opened for them;
     * their conversations stay in «Диалоги». Empty — a customer. A manager or an administrator sets
     * it and takes it away («Это клиент»); the history of the customer and the notes of the
     * conversations tell of both. Stays after an erasure (its words go); a merge keeps it only when
     * both records had it.
     */
    notCustomer: text('not_customer', { enum: NOT_CUSTOMER_KINDS }),
    /** A manager's words about the contact; empty — none. Goes with an erasure. */
    notCustomerNote: text('not_customer_note'),
    /** When it was marked: set with the mark, empty without it. */
    notCustomerAt: timestamp('not_customer_at', { withTimezone: true }),
    /** Who marked; empty — a manager since deleted. */
    notCustomerBy: uuid('not_customer_by').references(() => managers.id, { onDelete: 'set null' }),
    /**
     * The customer's Instagram username as a manager wrote it (stage 10, part 46); empty — none
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    check(
      'customers_city_check',
      sql`char_length(${t.city}) between 1 and ${sql.raw(String(CUSTOMER_CITY_MAX))}`,
    ),
  ],
);
```

Стало:

```ts
    check(
      'customers_city_check',
      sql`char_length(${t.city}) between 1 and ${sql.raw(String(CUSTOMER_CITY_MAX))}`,
    ),
    check('customers_not_customer_check', sql`${t.notCustomer} in ${sqlList(NOT_CUSTOMER_KINDS)}`),
    // The kind and its time together; words only with a kind.
    check(
      'customers_not_customer_mark_check',
      sql`(${t.notCustomer} is null) = (${t.notCustomerAt} is null) and (${t.notCustomerNote} is null or ${t.notCustomer} is not null) and char_length(${t.notCustomerNote}) between 1 and ${sql.raw(String(NOT_CUSTOMER_NOTE_MAX))}`,
    ),
  ],
);
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
  'customer_erased',
  'merged',
] as const;
export const DEAL_EVENT_KINDS = [
```

Стало:

```ts
  'customer_erased',
  'merged',
  // Stage 10, part 106: the contact was marked «Не клиент».
  'not_customer',
] as const;
export const DEAL_EVENT_KINDS = [
```

#### Файл `apps/api/drizzle/0132_not_customer.sql`

```sql
-- drizzle-kit (`generate --name not_customer` in a copy of the folder of the migrations, as the plan
-- of the part tells why) by schema.ts, then made safe to run again by hand (stage 10, part 106 —
-- the owner: «среди диалогов есть контакты которые не клиенты … Делай отметку»). «Не клиент» of a
-- customer: its kind, a manager's words, when and who; a deal the mark closes is lost by the reason
-- of the system `not_customer`; the history of the customer records the mark (`notCustomer`). No
-- row is written: every customer there is stays a customer until a manager marks them. The code
-- before the part reads none of it.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "not_customer" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "not_customer_note" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "not_customer_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "not_customer_by" uuid;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_not_customer_by_managers_id_fk";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_not_customer_by_managers_id_fk" FOREIGN KEY ("not_customer_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_not_customer_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_not_customer_check" CHECK ("customers"."not_customer" in ('partner', 'staff', 'personal', 'spam', 'other'));--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_not_customer_mark_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_not_customer_mark_check" CHECK (("customers"."not_customer" is null) = ("customers"."not_customer_at" is null) and ("customers"."not_customer_note" is null or "customers"."not_customer" is not null) and char_length("customers"."not_customer_note") between 1 and 200);--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_lost_reason_check";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_lost_reason_check" CHECK ("deals"."lost_reason" in ('expensive', 'wrong_dates', 'competitor', 'silent', 'other', 'customer_erased', 'merged', 'not_customer'));--> statement-breakpoint
ALTER TABLE "customer_changes" DROP CONSTRAINT IF EXISTS "customer_changes_field_check";--> statement-breakpoint
ALTER TABLE "customer_changes" ADD CONSTRAINT "customer_changes_field_check" CHECK ("customer_changes"."field" in ('created', 'name', 'phones', 'instagram', 'email', 'birthday', 'city', 'source', 'sourceNote', 'tags', 'note', 'archived', 'aiOff', 'manager', 'notCustomer'));
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0131_phone_answered_marks",
      "breakpoints": true
    }
  ]
}
```

Стало:

```json
      "tag": "0131_phone_answered_marks",
      "breakpoints": true
    },
    {
      "idx": 122,
      "version": "7",
      "when": 1797336000000,
      "tag": "0132_not_customer",
      "breakpoints": true
    }
  ]
}
```

`when` `1797336000000` — 15.12.2026 12:00 UTC: позже 0131 (09:00) и не позже 13:00 (тест `migrate.int-spec.ts` «dates the migrations in their order»).

Снимок `apps/api/drizzle/meta/0132_snapshot.json` — `drizzle-kit generate` по новой `schema.ts` в копии папки миграций (в самой папке он записал бы `0122_…` поверх чужого снимка); из копии берётся только снимок, SQL — файл выше (сверяется с тем, что выдал drizzle-kit: те же операторы без `IF NOT EXISTS`):

```bash
S=/tmp/claude-0/s/524875595464/scratchpad/p106/kit && rm -rf "$S" && mkdir -p "$S"
cp -r apps/api/drizzle "$S/drizzle" && rm "$S/drizzle/0132_not_customer.sql"
node -e "const f='$S/drizzle/meta/_journal.json',j=JSON.parse(require('fs').readFileSync(f));j.entries=j.entries.filter(e=>e.tag!=='0132_not_customer');require('fs').writeFileSync(f,JSON.stringify(j,null,2))"
# drizzle-kit takes `out` relative to the folder it runs in.
REL=$(realpath --relative-to=apps/api "$S/drizzle")
cat > "$S/drizzle.config.ts" <<EOF
import { defineConfig } from 'drizzle-kit';
export default defineConfig({ dialect: 'postgresql', schema: './src/db/schema.ts', out: '$REL', strict: true });
EOF
(cd apps/api && pnpm exec drizzle-kit generate --config "$S/drizzle.config.ts" --name not_customer)
cp "$S"/drizzle/meta/0122_snapshot.json apps/api/drizzle/meta/0132_snapshot.json
cat "$S"/drizzle/0122_not_customer.sql
(cd apps/api && pnpm exec drizzle-kit check)
```

Проверка снимка: тот же `generate` в свежей копии с новым снимком 0132 и журналом — «No schema changes, nothing to migrate».

#### Счётчики числа миграций

Правки механические (0132 — ещё одна миграция): к перечню в комментарии — 0132 части 106, число применённых +1. Скрипт из корня репозитория (`python3 bump106.py`; в репозиторий не кладётся); каждая замена проверяет, сколько раз встречается её текст:

```python
# Part 106: the counts of the migrations in the integration tests after migration 0132.
T = 'apps/api/test/'
EDITS = {
    'migrate.int-spec.ts': [
        ('part 99: 0129, 0130; part 104: 0131.', 'part 99: 0129, 0130; part 104: 0131; part 106: 0132.', 6),
        ('applied: 122', 'applied: 123', 2),
        ("count: '122'", "count: '123'", 4),
        ('applied: 68 }', 'applied: 69 }', 1),
        ('applied: 67 }', 'applied: 68 }', 1),
        ('applied: 62 }', 'applied: 63 }', 1),
        ('applied: 60 }', 'applied: 61 }', 1),
        ('applied: 71 }', 'applied: 72 }', 1),
    ],
    'deals-transfer.int-spec.ts': [
        ('part 99: 0129, 0130; part 104: 0131.', 'part 99: 0129, 0130; part 104: 0131; part 106: 0132.', 1),
        ('applied: 76 }', 'applied: 77 }', 1),
    ],
    'hotel-tables.int-spec.ts': [
        ('part 104: the old marks of the phone (0131).',
         'part 104: the old marks of the phone (0131); part 106: the mark «Не клиент» (0132).', 1),
        ('expect(reopened).toBe(82);', 'expect(reopened).toBe(83);', 1),
        ('applied: 82 }', 'applied: 83 }', 1),
    ],
    'booking-photos-migration.int-spec.ts': [
        ('0131 of part 104 after it.', '0131 of part 104, 0132 of part 106 after it.', 1),
        ('0131 (part 104).', '0131 (part 104), 0132 (part 106).', 1),
        ('applied: 13 }', 'applied: 14 }', 2),
        ('expect(reopened).toBe(13);', 'expect(reopened).toBe(14);', 1),
    ],
    'two-whatsapp-numbers.int-spec.ts': [
        ('0131, part 104).', '0131, part 104; 0132, part 106).', 1),
        ('applied: 14 }', 'applied: 15 }', 1),
    ],
    'excursion-tours-migration.int-spec.ts': [
        ('part 104: 0131).', 'part 104: 0131; part 106: 0132).', 1),
        ('expect(reopened).toBe(4);', 'expect(reopened).toBe(5);', 1),
        ('applied: 4 }', 'applied: 5 }', 2),
        ('0131 of part 104.', '0131 of part 104, 0132 of part 106.', 1),
    ],
    'excursion-posters-migration.int-spec.ts': [
        ("'0130_excursion_posters_partner')).toBe(2);", "'0130_excursion_posters_partner')).toBe(3);", 1),
        ('// 0130 and 0131 of part 104.', '// 0130, 0131 of part 104 and 0132 of part 106.', 1),
        ('applied: 2 }', 'applied: 3 }', 2),
    ],
    'phone-marks-migration.int-spec.ts': [
        ("expect(await runMigrations(database.url)).toEqual({ applied: 1 });",
         "// 0131 and 0132 of part 106.\n    expect(await runMigrations(database.url)).toEqual({ applied: 2 });", 2),
        ("'0131_phone_answered_marks')).toBe(1);", "'0131_phone_answered_marks')).toBe(2);", 1),
    ],
}
for name, edits in EDITS.items():
    path = T + name
    text = open(path, encoding='utf8').read()
    for was, now, times in edits:
        found = text.count(was)
        if found != times:
            raise SystemExit(f'{name}: {was!r} {found} times, not {times}')
        text = text.replace(was, now)
    open(path, 'w', encoding='utf8').write(text)
```

#### Тексты админки (типы: новая причина и поле истории)

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
    customer_erased: 'Клиент удалён',
    merged: 'Объединена с другой',
  },
```

Стало:

```ts
    customer_erased: 'Клиент удалён',
    merged: 'Объединена с другой',
    // Stage 10, part 106: the contact was marked «Не клиент».
    not_customer: 'Не клиент',
  },
```

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
        aiOff: 'AI не отвечает',
        manager: 'Ответственный',
      },
```

Стало:

```ts
        aiOff: 'AI не отвечает',
        manager: 'Ответственный',
        notCustomer: 'Не клиент',
      },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
  conversations: {
    title: 'Диалоги',
```

Стало:

```ts
  // «Не клиент» (stage 10, part 106): a contact of «Диалоги» who is not a customer.
  notCustomer: {
    // By the kind (NOT_CUSTOMER_KINDS, @amin/contracts).
    kinds: {
      partner: 'Партнёр / поставщик',
      staff: 'Сотрудник',
      personal: 'Личный контакт',
      spam: 'Спам',
      other: 'Другое',
    },
  },
  conversations: {
    title: 'Диалоги',
```

#### Правка `apps/admin/src/customers/customer-history.tsx`

Было:

```ts
import {
  CUSTOMER_SOURCES,
  type CustomerCard,
  type CustomerChangeView,
  formatPhoneNumber,
} from '@amin/contracts';
```

Стало:

```ts
import {
  CUSTOMER_SOURCES,
  type CustomerCard,
  type CustomerChangeView,
  formatPhoneNumber,
  NOT_CUSTOMER_KINDS,
} from '@amin/contracts';
```

#### Правка `apps/admin/src/customers/customer-history.tsx`

Было:

```ts
/** A value of the history as a manager reads it: a number with `+`, a source by its name. */
function valueText(
  change: CustomerChangeView,
  value: string | null,
  t: TFunction<'deals'>,
): string {
  if (value === null) return t('customer.history.emptyValue');
  switch (change.field) {
```

Стало:

```ts
/**
 * A value of the history as a manager reads it: a number with `+`, a source by its name, the kind
 * of «Не клиент» by its name (stage 10, part 106: `common` — the texts of the panel).
 */
function valueText(
  change: CustomerChangeView,
  value: string | null,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  if (value === null) return t('customer.history.emptyValue');
  switch (change.field) {
    case 'notCustomer': {
      const kind = NOT_CUSTOMER_KINDS.find((code) => code === value);
      return kind === undefined ? value : common(`notCustomer.kinds.${kind}`);
    }
```

#### Правка `apps/admin/src/customers/customer-history.tsx`

Было:

```ts
function lineOf(
  change: CustomerChangeView,
  t: TFunction<'deals'>,
): { title: string; rest: string[] } {
```

Стало:

```ts
function lineOf(
  change: CustomerChangeView,
  t: TFunction<'deals'>,
  common: TFunction,
): { title: string; rest: string[] } {
```

#### Правка `apps/admin/src/customers/customer-history.tsx`

Было:

```ts
      t('customer.history.was', { value: valueText(change, change.before, t) }),
      t('customer.history.now', { value: valueText(change, change.after, t) }),
```

Стало:

```ts
      t('customer.history.was', { value: valueText(change, change.before, t, common) }),
      t('customer.history.now', { value: valueText(change, change.after, t, common) }),
```

#### Правка `apps/admin/src/customers/customer-history.tsx`

Было:

```ts
  const { t } = useDealsTranslation();
  if (card.changes.length === 0) return <Text c="dimmed">{t('customer.history.empty')}</Text>;
```

Стало:

```ts
  const { t, common } = useDealsTranslation();
  if (card.changes.length === 0) return <Text c="dimmed">{t('customer.history.empty')}</Text>;
```

#### Правка `apps/admin/src/customers/customer-history.tsx`

Было:

```ts
        const line = lineOf(change, t);
```

Стало:

```ts
        const line = lineOf(change, t, common);
```

- [ ] **Step 4: Тесты проходят**

Run: контракты — `src/not-customer.spec.ts`, `src/deals.spec.ts`, `src/customers-crm.spec.ts`; интеграционные (временный PostgreSQL 16): `test/not-customer-migration.int-spec.ts`, `test/migrate.int-spec.ts`, `test/deals-transfer.int-spec.ts`, `test/hotel-tables.int-spec.ts`, `test/booking-photos-migration.int-spec.ts`, `test/two-whatsapp-numbers.int-spec.ts`, `test/excursion-tours-migration.int-spec.ts`, `test/excursion-posters-migration.int-spec.ts`, `test/phone-marks-migration.int-spec.ts`, `test/customer-holder.int-spec.ts`, `test/deals-tables.int-spec.ts`, `test/customer-profile.int-spec.ts`, `test/schema.int-spec.ts`; `cd apps/api && pnpm exec drizzle-kit check`; типы трёх пакетов; eslint и prettier по изменённым файлам.
Expected: PASS; «Everything's fine».

- [ ] **Step 5: Коммит** `feat: the data of «Не клиент» - the kinds, the reason of the system not_customer, the history; migration 0132 and the counts of the migrations (stage 10, part 106)`

### Task 2: API «Не клиент» и «Это клиент»: закрытие сделки, отказ при брони и оплате, заметки, история, карточка

**Files:**
- Modify: `packages/contracts/src/customers-crm.ts` (`NotCustomerViewSchema`, `CustomerCard.notCustomer`, `CustomerErrorCode.notCustomerBooked`), `packages/contracts/src/deals.ts` (`DealErrorCode.notCustomer`)
- Create: `apps/api/src/customers/not-customers.ts`, `apps/api/test/not-customer-api.int-spec.ts`
- Modify (тест): `apps/api/test/customers-api.int-spec.ts`
- Modify: `apps/api/src/customers/customers.controller.ts`, `apps/api/src/customers/customers-admin.module.ts`, `apps/api/src/customers/customers-reader.ts`, `apps/api/src/conversations/system-notes.ts`, `apps/api/src/conversations/customer-erasure.ts`, `apps/api/src/deals/deal-links.ts`, `apps/api/src/deals/deals-store.ts`, `apps/api/src/deals/deal-refusals.ts`, `apps/api/src/leads/leads-store.ts`, `apps/api/src/leads/leads.controller.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/test/not-customer-api.int-spec.ts`

```ts
import {
  ApiErrorSchema,
  CUSTOMER_ERASE_WORD,
  type CustomerCard,
  CustomerCardSchema,
} from '@amin/contracts';
import { and, asc, eq } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { noteText } from '../src/conversations/system-notes.js';
import { conversations, customers, deals, leads, messages } from '../src/db/schema.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld } from './support/deal-world.js';
import { settingsStub } from './support/worker-test-module.js';

/*
 * «Не клиент» (stage 10, part 106): a manager or an administrator marks a contact who is not a
 * customer and takes the mark away («Это клиент»). The open deal is lost by the reason of the
 * system, its living leads cancelled; a booking or a payment refuses the mark; the conversations of
 * the AI go to the managers with a note; the history and the card tell who did it and when. While
 * the mark is on, no deal is opened by hand, no lead by hand, no deal goes back in work.
 */
describe('PUT and DELETE /customers/:id/not-customer', () => {
  let world: DealWorld;

  const mark = (customerId: string, body: object, as?: SignedInManager | null) =>
    world.call('PUT', `/customers/${customerId}/not-customer`, { body, as });
  const unmark = (customerId: string, as?: SignedInManager | null) =>
    world.call('DELETE', `/customers/${customerId}/not-customer`, { as });
  const cardOf = (response: { json: () => unknown }): CustomerCard =>
    CustomerCardSchema.parse(response.json());
  const notesOf = async (conversationId: string) =>
    (
      await world.db
        .select({ text: messages.text })
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), eq(messages.author, 'system')))
        .orderBy(asc(messages.occurredAt), asc(messages.id))
    ).map((row) => row.text);
  const conversationOf = async (id: string) => {
    const [row] = await world.db.select().from(conversations).where(eq(conversations.id, id));
    return row!;
  };
  const customerOf = async (id: string) => {
    const [row] = await world.db.select().from(customers).where(eq(customers.id, id));
    return row!;
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  it('closes the open deal by the reason of the system and cancels its living leads', async () => {
    const deal = await world.deal('offers_shown', ['new', 'in_progress', 'cancelled']);

    const response = await mark(deal.customerId, {
      kind: 'partner',
      note: '  поставщик трансфера ',
    });

    expect(response.statusCode).toBe(200);
    const card = cardOf(response);
    expect(card.notCustomer).toEqual({
      kind: 'partner',
      note: 'поставщик трансфера',
      at: expect.any(String) as string,
      by: { id: world.manager.manager.id, name: world.manager.manager.name },
    });
    expect(card.changes[0]).toMatchObject({
      field: 'notCustomer',
      before: null,
      after: 'partner',
      manager: { id: world.manager.manager.id },
    });
    const row = await world.row(deal.id);
    expect(row).toMatchObject({
      stage: 'lost',
      lostReason: 'not_customer',
      lostFromStage: 'offers_shown',
      lostComment: null,
    });
    expect(row.closedAt).not.toBeNull();
    expect((await world.events(deal.id)).at(-1)).toMatchObject({
      kind: 'lost',
      actor: 'manager',
      managerId: world.manager.manager.id,
      fromStage: 'offers_shown',
      toStage: 'lost',
    });
    const statuses = await Promise.all(
      deal.leadIds.map(async (id) => (await world.lead(id)).status),
    );
    expect(statuses).toEqual(['cancelled', 'cancelled', 'cancelled']);
    // The lead cancelled before stays as it was: two leads changed, each in its history.
    expect((await world.leadEvents(deal.leadIds[0]!)).at(-1)).toMatchObject({
      fromStatus: 'new',
      toStatus: 'cancelled',
      managerId: world.manager.manager.id,
    });
    expect(await world.leadEvents(deal.leadIds[2]!)).toEqual([]);
  });

  it('hands the conversation of the AI to the managers, to nobody, with a note', async () => {
    const deal = await world.deal('discovery');
    await world.db
      .update(conversations)
      .set({ attention: 'late_message', attentionAt: new Date() })
      .where(eq(conversations.id, deal.conversation.id));

    expect((await mark(deal.customerId, { kind: 'spam' }, world.admin)).statusCode).toBe(200);

    const conversation = await conversationOf(deal.conversation.id);
    expect(conversation).toMatchObject({ mode: 'human', attention: null, attentionAt: null });
    expect(conversation.modeChangedAt).not.toBeNull();
    expect(await world.holderOf(deal.customerId)).toBeNull();
    expect(await notesOf(deal.conversation.id)).toEqual([
      noteText(
        { reason: 'not_customer', managerId: world.admin.manager.id, kind: 'spam' },
        world.admin.manager.name,
      ),
    ]);
  });

  it.each([
    { name: 'a booked deal', stage: 'booked', leads: [] },
    { name: 'a paid deal', stage: 'paid', leads: [] },
    { name: 'a deal in the trip', stage: 'in_trip', leads: [] },
    { name: 'a booked lead', stage: 'lead', leads: ['booked'] },
    { name: 'a paid lead', stage: 'lead', leads: ['in_progress', 'paid'] },
  ] as const)('refuses a contact with $name and changes nothing', async ({ stage, leads }) => {
    const deal = await world.deal(stage, leads);

    const response = await mark(deal.customerId, { kind: 'staff' });

    expect(response.statusCode).toBe(409);
    expect(world.codeOf(response)).toBe('CUSTOMER_NOT_CUSTOMER_BOOKED');
    expect((await world.row(deal.id)).stage).toBe(stage);
    expect((await customerOf(deal.customerId)).notCustomer).toBeNull();
    expect((await conversationOf(deal.conversation.id)).mode).toBe('ai');
  });

  it('writes nothing when pressed again; another kind is a change of its own', async () => {
    const chat = await world.fixtures.conversation({ name: 'Брат' });

    const first = cardOf(await mark(chat.customerId, { kind: 'personal' }));
    const again = cardOf(await mark(chat.customerId, { kind: 'personal' }));

    expect(again.changes).toHaveLength(first.changes.length);
    expect(await notesOf(chat.id)).toHaveLength(1);

    const other = cardOf(await mark(chat.customerId, { kind: 'other', note: 'двоюродный брат' }));
    expect(other.notCustomer).toMatchObject({ kind: 'other', note: 'двоюродный брат' });
    expect(other.changes[0]).toMatchObject({ before: 'personal', after: 'other' });
    expect(await notesOf(chat.id)).toHaveLength(2);
  });

  it('cancels the living leads no deal holds yet; after «Это клиент» the sweep opens no deal from them', async () => {
    const deal = await world.deal('lead', ['new']);
    const leadId = deal.leadIds[0]!;
    await world.db.update(leads).set({ dealId: null }).where(eq(leads.id, leadId));
    await world.db.delete(deals).where(eq(deals.id, deal.id));

    expect((await mark(deal.customerId, { kind: 'partner' })).statusCode).toBe(200);

    expect(await world.lead(leadId)).toMatchObject({ status: 'cancelled', dealId: null });
    expect(await world.leadEvents(leadId)).toMatchObject([
      { fromStatus: 'new', toStatus: 'cancelled', managerId: world.manager.manager.id },
    ]);
    await unmark(deal.customerId);
    const logger = { warn: () => undefined, info: () => undefined } as unknown as PinoLogger;
    const outcome = await new DealSweep(world.db, world.pool, settingsStub({}), logger).run();
    expect(outcome.failed).toBe(0);
    // The lead is cancelled and the sweep leaves it alone: it opens no deal and holds none.
    expect(await world.lead(leadId)).toMatchObject({ status: 'cancelled', dealId: null });
    const opened = await world.db
      .select({ stage: deals.stage })
      .from(deals)
      .where(eq(deals.customerId, deal.customerId));
    expect(opened).toEqual([]);
  });

  it('takes the mark away with «Это клиент»; the deal it closed stays closed', async () => {
    const deal = await world.deal('discovery');
    await mark(deal.customerId, { kind: 'partner' });

    const response = await unmark(deal.customerId);

    expect(response.statusCode).toBe(200);
    const card = cardOf(response);
    expect(card.notCustomer).toBeNull();
    expect(card.changes[0]).toMatchObject({ field: 'notCustomer', before: 'partner', after: null });
    expect(await customerOf(deal.customerId)).toMatchObject({
      notCustomer: null,
      notCustomerNote: null,
      notCustomerAt: null,
      notCustomerBy: null,
    });
    expect(await world.row(deal.id)).toMatchObject({ stage: 'lost', lostReason: 'not_customer' });
    // The conversation stays with the managers; a note tells who took the mark away.
    expect((await conversationOf(deal.conversation.id)).mode).toBe('human');
    expect((await notesOf(deal.conversation.id)).at(-1)).toBe(
      noteText(
        { reason: 'customer_again', managerId: world.manager.manager.id },
        world.manager.manager.name,
      ),
    );
    // Again: nothing more.
    expect(cardOf(await unmark(deal.customerId)).changes).toHaveLength(card.changes.length);
  });

  it('refuses a new deal, a lead by hand and a deal back in work while the mark is on', async () => {
    const deal = await world.deal('discovery');
    await mark(deal.customerId, { kind: 'staff' });

    for (const response of [
      await world.call('POST', '/deals', { body: { conversationId: deal.conversation.id } }),
      await world.call('POST', '/deals', { body: { customerId: deal.customerId } }),
      await world.call('POST', '/leads', { body: { customerId: deal.customerId, hotel: 'Отель' } }),
      await world.call('POST', `/deals/${deal.id}/reopen`, { body: { stage: 'discovery' } }),
    ]) {
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe('DEAL_NOT_CUSTOMER');
    }
    const [open] = await world.db
      .select({ id: deals.id })
      .from(deals)
      .where(and(eq(deals.customerId, deal.customerId), eq(deals.stage, 'new_contact')));
    expect(open).toBeUndefined();

    await unmark(deal.customerId);
    const back = await world.call('POST', `/deals/${deal.id}/reopen`, {
      body: { stage: 'discovery' },
    });
    expect(back.statusCode).toBe(200);
  });

  it('is for the managers and the administrators, from the panel only', async () => {
    const chat = await world.fixtures.conversation({ name: 'Кто-то' });

    expect((await mark(chat.customerId, { kind: 'spam' }, null)).statusCode).toBe(401);
    expect((await unmark(chat.customerId, null)).statusCode).toBe(401);
    const crossSite = await world.app.inject({
      method: 'PUT',
      url: `/api/customers/${chat.customerId}/not-customer`,
      headers: { cookie: world.manager.cookie, origin: 'https://evil.example' },
      payload: { kind: 'spam' },
    });
    expect(crossSite.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(crossSite.json()).code).toBe('CROSS_SITE_REQUEST');
    expect((await mark(chat.customerId, { kind: 'boss' })).statusCode).toBe(400);
    expect((await mark(chat.customerId, { kind: 'other', note: '' })).statusCode).toBe(400);
    const missing = await mark('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7fff', { kind: 'spam' });
    expect(missing.statusCode).toBe(404);
    expect(world.codeOf(missing)).toBe('CUSTOMER_NOT_FOUND');
    expect((await customerOf(chat.customerId)).notCustomer).toBeNull();
  });

  it('refuses an erased customer; the erasure takes the words of a mark away and keeps it', async () => {
    const erased = await world.fixtures.conversation({ name: 'Удалённый' });
    await world.db
      .update(customers)
      .set({ erasedAt: new Date() })
      .where(eq(customers.id, erased.customerId));
    const refused = await mark(erased.customerId, { kind: 'spam' });
    expect(refused.statusCode).toBe(409);
    expect(world.codeOf(refused)).toBe('DEAL_CUSTOMER_ERASED');
    expect(world.codeOf(await unmark(erased.customerId))).toBe('DEAL_CUSTOMER_ERASED');

    const marked = await world.fixtures.conversation({ name: 'Поставщик' });
    await mark(marked.customerId, { kind: 'partner', note: 'Иван, трансферы' });
    const erase = await world.call('POST', `/customers/${marked.customerId}/erase`, {
      as: world.admin,
      body: { confirm: CUSTOMER_ERASE_WORD },
    });
    expect(erase.statusCode).toBe(200);
    expect(await customerOf(marked.customerId)).toMatchObject({
      notCustomer: 'partner',
      notCustomerNote: null,
    });
  });
});
```

#### Правка `apps/api/test/customers-api.int-spec.ts`

Карточка отдаёт новое поле (у клиента — `null`):

Было:

```ts
        'email',
        'instagram',
        'notes',
        'phones',
        'source',
        'sourceNote',
        'tags',
      ]);
    });
```

Стало:

```ts
        'email',
        'instagram',
        'notCustomer',
        'notes',
        'phones',
        'source',
        'sourceNote',
        'tags',
      ]);
      expect(card.notCustomer).toBeNull();
    });
```

- [ ] **Step 2: Тесты падают**

Run: интеграционный `test/not-customer-api.int-spec.ts` на временном PostgreSQL 16.
Expected: FAIL — маршрута нет (`404` вместо `200`, `CUSTOMER_NOT_CUSTOMER_BOOKED`, `DEAL_NOT_CUSTOMER`), у карточки нет `notCustomer`, у `noteText` нет причин `not_customer`, `customer_again`.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/customers-crm.ts`

Было:

```ts
const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });
```

Стало:

```ts
const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });

/**
 * The mark «Не клиент» of a customer (stage 10, part 106): the kind, a manager's words (null — none;
 * gone with an erasure), when and who marked (null — a manager since deleted).
 */
export const NotCustomerViewSchema = z.object({
  kind: z.enum(NOT_CUSTOMER_KINDS),
  note: z.string().nullable(),
  at: Iso,
  by: ManagerRefSchema.nullable(),
});
export type NotCustomerView = z.infer<typeof NotCustomerViewSchema>;
```

#### Правка `packages/contracts/src/customers-crm.ts`

Было:

```ts
import { ErrorLogCursorSchema } from './error-log.js';
import { normalizePhoneNumber } from './phone-numbers.js';
```

Стало:

```ts
import { ErrorLogCursorSchema } from './error-log.js';
import { NOT_CUSTOMER_KINDS } from './not-customer.js';
import { normalizePhoneNumber } from './phone-numbers.js';
```

#### Правка `packages/contracts/src/customers-crm.ts`

Было:

```ts
  aiOff: z.boolean(),
  /** The holder of the customer (stage 10, part 57): one for all their conversations, leads, deals. */
  assignedManager: ManagerRefSchema.nullable(),
  tags: z.array(z.string()),
  /** The latest DEAL_NOTES_MAX notes, newest first. */
```

Стало:

```ts
  aiOff: z.boolean(),
  /**
   * «Не клиент» (stage 10, part 106): out of the CRM and «Аналитика», the bot does not answer; null
   * — a customer. Absent from an API before the part.
   */
  notCustomer: NotCustomerViewSchema.nullable().optional(),
  /** The holder of the customer (stage 10, part 57): one for all their conversations, leads, deals. */
  assignedManager: ManagerRefSchema.nullable(),
  tags: z.array(z.string()),
  /** The latest DEAL_NOTES_MAX notes, newest first. */
```

#### Правка `packages/contracts/src/customers-crm.ts`

Было:

```ts
  /** 422: the holder named is not an active manager (stage 10, part 57). */
  managerUnknown: 'CUSTOMER_MANAGER_UNKNOWN',
} as const;
```

Стало:

```ts
  /** 422: the holder named is not an active manager (stage 10, part 57). */
  managerUnknown: 'CUSTOMER_MANAGER_UNKNOWN',
  /**
   * 409: «Не клиент» is refused while the contact has a booking or money (stage 10, part 106): an
   * open deal at «Бронь», «Оплата», «В поездке», a paid lead of it, a booked lead.
   */
  notCustomerBooked: 'CUSTOMER_NOT_CUSTOMER_BOOKED',
} as const;
```

#### Правка `packages/contracts/src/deals.ts`

Было:

```ts
  /** 409: `reopen` of a deal closed by a merge of its customers: its leads went to the other. */
  merged: 'DEAL_MERGED',
} as const;
```

Стало:

```ts
  /** 409: `reopen` of a deal closed by a merge of its customers: its leads went to the other. */
  merged: 'DEAL_MERGED',
  /**
   * 409: the customer is marked «Не клиент» (stage 10, part 106): no new deal, no lead by hand, no
   * deal back in work until «Это клиент».
   */
  notCustomer: 'DEAL_NOT_CUSTOMER',
} as const;
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
import { formatPhoneNumber } from '@amin/contracts';
```

Стало:

```ts
import { formatPhoneNumber, type NotCustomerKind } from '@amin/contracts';
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
  | { reason: 'phone' }
  /**
   * «AI отвечает на этом номере» is off for the number of the conversation (stage 10, part 54);
```

Стало:

```ts
  | { reason: 'phone' }
  /**
   * «Не клиент» (stage 10, part 106): set by a manager (`kind` — what the contact is), or found by
   * a message or a turn of the AI (no kind: the conversation of the AI went to the managers); taken
   * away by a manager (`customer_again`).
   */
  | { reason: 'not_customer'; managerId: string | null; kind?: NotCustomerKind }
  | { reason: 'customer_again'; managerId: string | null }
  /**
   * «AI отвечает на этом номере» is off for the number of the conversation (stage 10, part 54);
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
/** The text of the note of a change; `managerName` — of the manager who made it, when known. */
export function noteText(change: ModeChange, managerName: string | null): string {
```

Стало:

```ts
/** The kinds of «Не клиент» in the words of a note (stage 10, part 106). */
export const NOT_CUSTOMER_WORDS: Record<NotCustomerKind, string> = {
  partner: 'партнёр или поставщик',
  staff: 'сотрудник',
  personal: 'личный контакт',
  spam: 'спам',
  other: 'другое',
};

/**
 * The note of a conversation of the AI of a contact marked «Не клиент» that went to the managers
 * by a message or a turn (stage 10, part 106).
 */
const NOT_CUSTOMER_FOUND = 'Контакт отмечен «Не клиент» — бот не отвечает, диалог у менеджеров.';

/** The text of the note of a change; `managerName` — of the manager who made it, when known. */
export function noteText(change: ModeChange, managerName: string | null): string {
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
    case 'ai_on':
      return `${manager} снял отметку «AI не отвечает этому клиенту»: диалог остаётся у менеджеров, «Вернуть AI» снова доступна.`;
  }
}
```

Стало:

```ts
    case 'ai_on':
      return `${manager} снял отметку «AI не отвечает этому клиенту»: диалог остаётся у менеджеров, «Вернуть AI» снова доступна.`;
    case 'not_customer':
      return change.kind === undefined
        ? NOT_CUSTOMER_FOUND
        : `${manager} отметил контакт: не клиент (${NOT_CUSTOMER_WORDS[change.kind]}) — бот не отвечает, сделки не открываются.`;
    case 'customer_again':
      return `${manager} снял отметку «Не клиент»: контакт снова в CRM. Диалог остаётся у менеджеров — «Вернуть AI», чтобы бот снова отвечал.`;
  }
}
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
export const AI_OFF_NOTES: readonly string[] = [
  noteText({ reason: 'ai_off', managerId: null }, null),
  noteText({ reason: 'number_ai_off' }, null),
  noteText({ reason: 'instagram_ai_off' }, null),
];
```

Стало:

```ts
export const AI_OFF_NOTES: readonly string[] = [
  noteText({ reason: 'ai_off', managerId: null }, null),
  noteText({ reason: 'number_ai_off' }, null),
  noteText({ reason: 'instagram_ai_off' }, null),
  // Stage 10, part 106: a contact marked «Не клиент».
  noteText({ reason: 'not_customer', managerId: null }, null),
];
```

#### Файл `apps/api/src/customers/not-customers.ts`

```ts
import type { NotCustomerMark } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type pg from 'pg';
import { handToManagers } from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { addModeNote, type ModeChange } from '../conversations/system-notes.js';
import { announce } from '../db/change-notifications.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  conversations,
  customers,
  DEAL_IS_OPEN,
  dealEvents,
  deals,
  leadEvents,
  leads,
} from '../db/schema.js';
import {
  cancelLivingLeads,
  leadsOfDeal,
  lostValues,
  type SettableStage,
} from '../deals/deal-links.js';
import { changeOf, recordChanges } from './customer-changes.js';

/** What a mark did; `booked` — refused: the contact has a booking or money. */
export type NotCustomerOutcome = 'changed' | 'unchanged' | 'missing' | 'customer_erased' | 'booked';

/** The stages of an open deal with a booking or money on it: the mark is refused. */
const BOOKED_STAGES: readonly string[] = ['booked', 'paid', 'in_trip'];

/**
 * «Не клиент» (stage 10, part 106; the owner: «Делай отметку»): a manager marks a contact who is not
 * a customer, and takes the mark away («Это клиент»). The mark is one transaction that locks the
 * customer `FOR UPDATE`, as an erasure does: a deal by hand, a lead by hand and `deal.sweep` take the
 * customer `FOR KEY SHARE` (deal-links.ts), wait for it and see the mark after. The open deal is lost
 * by the reason of the system `not_customer` and its living leads are cancelled, as a manager
 * closing it would (DealsStore.lose); a booking or money refuses the mark (`booked`) — a manager
 * decides them, not the mark. The conversations follow after, each in a short transaction of its
 * own (as «AI не отвечает этому клиенту», CustomersStore): one of the AI goes to the managers — to
 * nobody: such a contact is no manager's customer — its mark for a manager goes, and a note of the
 * system tells who did it. Taking the mark away reopens nothing: the customer's next message opens
 * a deal as usual.
 */
@Injectable()
export class NotCustomers {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  async mark(
    customerId: string,
    mark: NotCustomerMark,
    managerId: string,
  ): Promise<NotCustomerOutcome> {
    return withoutCustomerData('mark a contact not a customer', async () => {
      const done = await withTransaction(this.pool, (tx) =>
        this.#mark(tx, customerId, mark, managerId),
      );
      // Pressed again: nothing is written, the conversations are made to follow it once more.
      if (done.outcome === 'changed' || done.outcome === 'unchanged') {
        await this.#follow(
          customerId,
          true,
          done.noted ? { reason: 'not_customer', managerId, kind: mark.kind } : null,
        );
      }
      return done.outcome;
    });
  }

  async unmark(
    customerId: string,
    managerId: string,
  ): Promise<Exclude<NotCustomerOutcome, 'booked'>> {
    return withoutCustomerData('take the mark «Не клиент» away', async () => {
      const outcome = await withTransaction(this.pool, async (tx) => {
        const customer = await this.#lock(tx, customerId);
        if (customer === undefined) return 'missing' as const;
        if (customer.erasedAt !== null) return 'customer_erased' as const;
        if (customer.notCustomer === null) return 'unchanged' as const;
        await tx
          .update(customers)
          .set({
            notCustomer: null,
            notCustomerNote: null,
            notCustomerAt: null,
            notCustomerBy: null,
            updatedAt: sql`now()`,
          })
          .where(eq(customers.id, customerId));
        await recordChanges(
          tx,
          customerId,
          managerId,
          changeOf('notCustomer', customer.notCustomer, null),
        );
        await announce(tx, { type: 'customer.updated', customerId });
        return 'changed' as const;
      });
      if (outcome === 'changed') {
        await this.#follow(customerId, false, { reason: 'customer_again', managerId });
      }
      return outcome;
    });
  }

  /** The customer `FOR UPDATE`: a deal, a lead, `deal.sweep` of them wait for it. */
  async #lock(tx: Tx, customerId: string) {
    const [customer] = await tx
      .select({
        erasedAt: customers.erasedAt,
        notCustomer: customers.notCustomer,
        notCustomerNote: customers.notCustomerNote,
      })
      .from(customers)
      .where(eq(customers.id, customerId))
      .for('update');
    return customer;
  }

  /** The mark in one transaction; `noted` — the kind changed: the conversations get a note. */
  async #mark(
    tx: Tx,
    customerId: string,
    mark: NotCustomerMark,
    managerId: string,
  ): Promise<{ outcome: NotCustomerOutcome; noted: boolean }> {
    const customer = await this.#lock(tx, customerId);
    if (customer === undefined) return { outcome: 'missing', noted: false };
    if (customer.erasedAt !== null) return { outcome: 'customer_erased', noted: false };
    const note = mark.note ?? null;
    if (customer.notCustomer === mark.kind && customer.notCustomerNote === note) {
      return { outcome: 'unchanged', noted: false };
    }
    // In the order of `deal-links.ts`: the customer, the deal, its leads.
    const [open] = await tx
      .select()
      .from(deals)
      .where(and(eq(deals.customerId, customerId), DEAL_IS_OPEN))
      .for('update');
    const [booked] = await tx
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.customerId, customerId), eq(leads.status, 'booked')))
      .limit(1);
    if (booked !== undefined || (open !== undefined && BOOKED_STAGES.includes(open.stage))) {
      return { outcome: 'booked', noted: false };
    }
    const at = new Date();
    if (open !== undefined) {
      const rows = await leadsOfDeal(tx, open.id);
      if (rows.some((lead) => lead.status === 'paid')) return { outcome: 'booked', noted: false };
      await cancelLivingLeads(tx, rows, managerId);
      await tx
        .update(deals)
        .set({
          ...lostValues(open.stage as SettableStage, 'not_customer', null, at),
          touchedAt: at,
        })
        .where(eq(deals.id, open.id));
      await tx.insert(dealEvents).values({
        dealId: open.id,
        at,
        kind: 'lost',
        actor: 'manager',
        managerId,
        fromStage: open.stage,
        toStage: 'lost',
      });
    }
    // The living leads no deal holds yet (deal.sweep links them later): cancelled as well — the
    // window says «Заявки «Новая» и «В работе» отменятся»; after «Это клиент» none opens a deal.
    const unlinked = await tx
      .select({ id: leads.id, status: leads.status })
      .from(leads)
      .where(
        and(
          eq(leads.customerId, customerId),
          isNull(leads.dealId),
          inArray(leads.status, ['new', 'in_progress']),
        ),
      )
      .for('update');
    for (const lead of unlinked) {
      await tx.update(leads).set({ status: 'cancelled' }).where(eq(leads.id, lead.id));
      await tx.insert(leadEvents).values({
        leadId: lead.id,
        managerId,
        fromStatus: lead.status,
        toStatus: 'cancelled',
        comment: null,
      });
    }
    await tx
      .update(customers)
      .set({
        notCustomer: mark.kind,
        notCustomerNote: note,
        notCustomerAt: at,
        notCustomerBy: managerId,
        updatedAt: sql`now()`,
      })
      .where(eq(customers.id, customerId));
    await recordChanges(
      tx,
      customerId,
      managerId,
      changeOf('notCustomer', customer.notCustomer, mark.kind),
    );
    await announce(tx, { type: 'customer.updated', customerId });
    return { outcome: 'changed', noted: customer.notCustomer !== mark.kind };
  }

  /**
   * The conversations of the customer after the mark changed, each in a short transaction of its
   * own: the panels read them again (`updated_at`); `marked` — one of the AI goes to the managers,
   * to nobody, and its mark for a manager goes; `note` — the note of the system to write in each.
   */
  async #follow(customerId: string, marked: boolean, note: ModeChange | null): Promise<void> {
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
          .set({
            updatedAt: sql`now()`,
            ...(marked ? { attention: null, attentionAt: null } : {}),
          })
          .where(eq(conversations.id, id));
        if (marked) await handToManagers(tx, id, null);
        if (note !== null) await addModeNote(tx, id, note);
      });
    }
  }
}
```

#### Правка `apps/api/src/customers/customers-admin.module.ts`

Было:

```ts
import { CustomersStore } from './customers-store.js';
```

Стало:

```ts
import { CustomersStore } from './customers-store.js';
import { NotCustomers } from './not-customers.js';
```

#### Правка `apps/api/src/customers/customers-admin.module.ts`

Было:

```ts
    CustomerMergeReader,
    fileStorageProvider,
  ],
```

Стало:

```ts
    CustomerMergeReader,
    // «Не клиент» (stage 10, part 106).
    NotCustomers,
    fileStorageProvider,
  ],
```

#### Правка `apps/api/src/customers/customers.controller.ts`

Было:

```ts
  type DealNoteView,
  type UnheldCustomersResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
```

Стало:

```ts
  type DealNoteView,
  type NotCustomerMark,
  NotCustomerMarkSchema,
  type UnheldCustomersResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
```

#### Правка `apps/api/src/customers/customers.controller.ts`

Было:

```ts
import { CustomersStore } from './customers-store.js';

/** An id that is not a UUID is a malformed request (400). */
```

Стало:

```ts
import { CustomersStore } from './customers-store.js';
import { NotCustomers } from './not-customers.js';

/** An id that is not a UUID is a malformed request (400). */
```

#### Правка `apps/api/src/customers/customers.controller.ts`

Было:

```ts
    private readonly holders: CustomerHolders,
    @InjectPinoLogger(CustomersController.name) private readonly logger: PinoLogger,
  ) {}
```

Стало:

```ts
    private readonly holders: CustomerHolders,
    private readonly notCustomers: NotCustomers,
    @InjectPinoLogger(CustomersController.name) private readonly logger: PinoLogger,
  ) {}
```

#### Правка `apps/api/src/customers/customers.controller.ts`

Было:

```ts
  @Post(':id/notes')
  async addNote(
```

Стало:

```ts
  /**
   * «Не клиент» (stage 10, part 106): the kind and a manager's words; the open deal closes, a
   * booking or money refuses the mark (409). Answers with the card. The log names the ids, the kind,
   * whether words were given and the outcome — never the words.
   */
  @Put(':id/not-customer')
  async markNotCustomer(
    @Param('id', customerIdPipe) id: string,
    @Body(new ZodValidationPipe(NotCustomerMarkSchema)) body: NotCustomerMark,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerCard> {
    const outcome = await this.notCustomers.mark(id, body, auth.manager.id);
    if (outcome === 'missing') throw customerMissing();
    if (outcome === 'customer_erased') throw dealRefusal('customer_erased');
    if (outcome === 'booked') {
      throw new HttpException('The contact has a booking or money', HttpStatus.CONFLICT, {
        errorCode: CustomerErrorCode.notCustomerBooked,
      });
    }
    this.logger.info(
      {
        customerId: id,
        managerId: auth.manager.id,
        kind: body.kind,
        note: body.note !== undefined,
        outcome,
      },
      'customer marked not a customer',
    );
    return this.#read(id);
  }

  /** «Это клиент» (stage 10, part 106): the mark goes; the deals it closed stay closed. */
  @Delete(':id/not-customer')
  async unmarkNotCustomer(
    @Param('id', customerIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerCard> {
    const outcome = await this.notCustomers.unmark(id, auth.manager.id);
    if (outcome === 'missing') throw customerMissing();
    if (outcome === 'customer_erased') throw dealRefusal('customer_erased');
    this.logger.info(
      { customerId: id, managerId: auth.manager.id, outcome },
      'customer is a customer again',
    );
    return this.#read(id);
  }

  @Post(':id/notes')
  async addNote(
```

#### Правка `apps/api/src/customers/customers-reader.ts`

Было:

```ts
      const holder = holders[0] ?? null;
      return {
```

Стало:

```ts
      const holder = holders[0] ?? null;
      // Who marked «Не клиент» (stage 10, part 106): read only for a contact marked.
      const [marker] =
        customer.notCustomerBy === null
          ? []
          : await this.db
              .select({ id: managers.id, name: managers.name })
              .from(managers)
              .where(eq(managers.id, customer.notCustomerBy));
      return {
```

#### Правка `apps/api/src/customers/customers-reader.ts`

Было:

```ts
        aiOff: customer.aiOff,
        assignedManager: holder,
```

Стало:

```ts
        aiOff: customer.aiOff,
        notCustomer:
          customer.notCustomer === null || customer.notCustomerAt === null
            ? null
            : {
                kind: customer.notCustomer,
                note: erased ? null : customer.notCustomerNote,
                at: customer.notCustomerAt.toISOString(),
                by: marker ?? null,
              },
        assignedManager: holder,
```

#### Правка `apps/api/src/conversations/customer-erasure.ts`

Было:

```ts
        sourceNote: null,
        instagram: null,
```

Стало:

```ts
        sourceNote: null,
        // A manager's words about a contact marked «Не клиент» (stage 10, part 106); the mark stays.
        notCustomerNote: null,
        instagram: null,
```

#### Правка `apps/api/src/deals/deal-links.ts`

Было:

```ts
export async function lockCustomer(tx: Tx, customerId: string) {
  const [customer] = await tx
    .select({ erasedAt: customers.erasedAt })
```

Стало:

```ts
export async function lockCustomer(tx: Tx, customerId: string) {
  const [customer] = await tx
    // «Не клиент» (stage 10, part 106): a mark waited for is seen, as an erasure is.
    .select({ erasedAt: customers.erasedAt, notCustomer: customers.notCustomer })
```

#### Правка `apps/api/src/deals/deal-links.ts`

Было:

```ts
): Promise<{ deal: DealRow; erased: boolean } | undefined> {
```

Стало:

```ts
): Promise<{ deal: DealRow; erased: boolean; notCustomer: boolean } | undefined> {
```

#### Правка `apps/api/src/deals/deal-links.ts`

Было:

```ts
    return deal === undefined ? undefined : { deal, erased: customer.erasedAt !== null };
```

Стало:

```ts
    return deal === undefined
      ? undefined
      : { deal, erased: customer.erasedAt !== null, notCustomer: customer.notCustomer !== null };
```

#### Правка `apps/api/src/deals/deal-links.ts`

Было:

```ts
    if (customer !== undefined) return { ...conversation, erasedAt: customer.erasedAt };
```

Стало:

```ts
    if (customer !== undefined) {
      return { ...conversation, erasedAt: customer.erasedAt, notCustomer: customer.notCustomer };
    }
```

#### Правка `apps/api/src/deals/deal-refusals.ts`

Было:

```ts
  merged: [
    HttpStatus.CONFLICT,
    DealErrorCode.merged,
    'The deal closed in a merge of its customers',
  ],
```

Стало:

```ts
  merged: [
    HttpStatus.CONFLICT,
    DealErrorCode.merged,
    'The deal closed in a merge of its customers',
  ],
  not_customer: [
    HttpStatus.CONFLICT,
    DealErrorCode.notCustomer,
    'The contact is marked as not a customer',
  ],
```

#### Правка `apps/api/src/deals/deals-store.ts`

Было:

```ts
  | 'customer_erased'
  | 'open_exists'
  | 'manager_unknown';

/** What a deal for a customer is opened with (`POST /deals` with `customerId`). */
```

Стало:

```ts
  | 'customer_erased'
  | 'open_exists'
  | 'manager_unknown'
  // «Не клиент» (stage 10, part 106).
  | 'not_customer';

/** What a deal for a customer is opened with (`POST /deals` with `customerId`). */
```

#### Правка `apps/api/src/deals/deals-store.ts`

Было:

```ts
export type DealReopenOutcome =
  'reopened' | 'missing' | 'not_closed' | 'customer_erased' | 'open_exists' | 'merged';
```

Стало:

```ts
export type DealReopenOutcome =
  | 'reopened'
  | 'missing'
  | 'not_closed'
  | 'customer_erased'
  | 'open_exists'
  | 'merged'
  | 'not_customer';
```

#### Правка `apps/api/src/deals/deals-store.ts`

Было:

```ts
        if (conversation.erasedAt !== null) return 'customer_erased' as const;
```

Стало:

```ts
        if (conversation.erasedAt !== null) return 'customer_erased' as const;
        // «Не клиент» (stage 10, part 106): «Это клиент» first.
        if (conversation.notCustomer !== null) return 'not_customer' as const;
```

#### Правка `apps/api/src/deals/deals-store.ts`

Было:

```ts
        if (customer.erasedAt !== null) return 'customer_erased' as const;
```

Стало:

```ts
        if (customer.erasedAt !== null) return 'customer_erased' as const;
        if (customer.notCustomer !== null) return 'not_customer' as const;
```

#### Правка `apps/api/src/deals/deals-store.ts`

Было:

```ts
          const { deal, erased } = locked;
          if (!isClosedStage(deal.stage)) return 'not_closed';
          // Its leads went to the deal that stayed; back in work it would split one customer again.
          if (deal.lostReason === 'merged') return 'merged';
          if (erased) return 'customer_erased';
```

Стало:

```ts
          const { deal, erased, notCustomer } = locked;
          if (!isClosedStage(deal.stage)) return 'not_closed';
          // Its leads went to the deal that stayed; back in work it would split one customer again.
          if (deal.lostReason === 'merged') return 'merged';
          if (erased) return 'customer_erased';
          // «Не клиент» (stage 10, part 106): «Это клиент» first, then the deal back in work.
          if (notCustomer) return 'not_customer';
```

#### Правка `apps/api/src/leads/leads-store.ts`

Было:

```ts
  | 'owner_missing'
  | 'customer_erased'
  | 'closed'
  | 'manager_unknown';
```

Стало:

```ts
  | 'owner_missing'
  | 'customer_erased'
  | 'closed'
  | 'manager_unknown'
  // «Не клиент» (stage 10, part 106): no lead, no deal by hand.
  | 'not_customer';
```

#### Правка `apps/api/src/leads/leads-store.ts`

Было:

```ts
          if (customer.erasedAt !== null) return 'customer_erased';
```

Стало:

```ts
          if (customer.erasedAt !== null) return 'customer_erased';
          if (customer.notCustomer !== null) return 'not_customer';
```

#### Правка `apps/api/src/leads/leads.controller.ts`

Было:

```ts
    if (outcome === 'customer_erased' || outcome === 'closed') throw dealRefusal(outcome);
```

Стало:

```ts
    if (outcome === 'customer_erased' || outcome === 'closed' || outcome === 'not_customer') {
      throw dealRefusal(outcome);
    }
```

- [ ] **Step 4: Тесты проходят**

Run: интеграционные `test/not-customer-api.int-spec.ts`, `test/customers-api.int-spec.ts`, `test/customer-profile.int-spec.ts`, `test/deals-manual.int-spec.ts`, `test/leads-manual.int-spec.ts`, `test/deal-changes-api.int-spec.ts`, `test/customer-erase-api.int-spec.ts`, `test/system-notes.int-spec.ts`, `test/today.int-spec.ts`; контракты `src/customers-crm.spec.ts`, `src/deals.spec.ts`; типы трёх пакетов; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: «Не клиент» and «Это клиент» for a customer - the open deal lost by the reason of the system, a booking or money refuses it, the conversations to the managers with a note, the history, the card; no deal or lead by hand meanwhile (stage 10, part 106)`

### Task 3: Вне CRM: очередь «Нужно действие», вкладки и счётчики CRM, «Без ответственного», списки клиентов и сделок, `deal.sweep`

**Files:**
- Create: `apps/api/test/not-customer-crm.int-spec.ts`
- Modify: `apps/api/src/deals/today-sources/today-rows.ts`, `apps/api/src/deals/crm-reader.ts`, `apps/api/src/customers/customer-holder.ts`, `apps/api/src/customers/customers-list.ts`, `apps/api/src/deals/deals-reader.ts`, `apps/api/src/deals/deal-sweep.service.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/test/not-customer-crm.int-spec.ts`

```ts
import {
  CrmCountsSchema,
  CrmRowsResponseSchema,
  CustomersResponseSchema,
  DealsResponseSchema,
  TodayResponseSchema,
  UnheldCustomersResponseSchema,
} from '@amin/contracts';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { aiQuestionText } from '../src/conversations/system-notes.js';
import { conversations, customers, deals, leads, messages, suppliers } from '../src/db/schema.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import { DealWorld } from './support/deal-world.js';
import { settingsStub } from './support/worker-test-module.js';

const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW - ms);
const bishkekDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' });
const inDays = (days: number) => bishkekDay.format(NOW + days * DAY);

/*
 * A contact marked «Не клиент» (stage 10, part 106) is out of the CRM: every source of the queue
 * «Нужно действие» and its counts, every tab of the CRM and its counts, «Без ответственного», the
 * lists of the customers and of the deals; `deal.sweep` opens no deal for their new message and
 * links no lead of theirs. The same customers are there before the mark.
 */
describe('a contact marked «Не клиент» is out of the CRM', () => {
  let world: DealWorld;
  /** One customer for each case of the queue, by its name. */
  let cases: Record<string, string>;

  const get = async (url: string) => {
    const response = await world.call('GET', url, { as: world.admin });
    expect(response.statusCode).toBe(200);
    return response.json<unknown>();
  };
  const markAll = (ids: readonly string[]) =>
    world.db
      .update(customers)
      .set({ notCustomer: 'partner', notCustomerAt: new Date() })
      .where(inArray(customers.id, [...ids]));
  const chat = async (values: Partial<typeof conversations.$inferInsert>) => {
    const conversation = await world.fixtures.conversation({ name: 'Контакт' });
    await world.db.update(conversations).set(values).where(eq(conversations.id, conversation.id));
    return conversation;
  };
  const say = (
    conversationId: string,
    author: 'customer' | 'manager' | 'system',
    occurredAt: Date,
    values: Partial<typeof messages.$inferInsert> = {},
  ) =>
    world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: author === 'customer' ? 'in' : 'out',
      author,
      type: 'text',
      text: 'x',
      occurredAt,
      status: author === 'manager' ? 'sent' : 'received',
      ...values,
    });

  /** Who is in the queue of everybody, in «Без ответственного», in the tabs and the lists. */
  const seen = async () => {
    const today = TodayResponseSchema.parse(await get('/today?scope=all&limit=200'));
    const counts = CrmCountsSchema.parse(await get('/crm/counts?scope=all&tab=open'));
    const unheld = UnheldCustomersResponseSchema.parse(await get('/customers/unheld'));
    const tab = async (name: string) =>
      CrmRowsResponseSchema.parse(await get(`/crm/rows?scope=all&tab=${name}`)).rows.map(
        (row) => row.customer.id,
      );
    const list = CustomersResponseSchema.parse(await get('/customers')).customers;
    const dealList = DealsResponseSchema.parse(await get('/deals?view=all')).deals;
    return {
      queue: new Set(today.items.map((item) => item.customer.id)),
      total: today.total,
      counts,
      unheld: new Set(unheld.customers.map((item) => item.customer.id)),
      action: new Set(await tab('action')),
      open: new Set(await tab('open')),
      closed: new Set(await tab('closed')),
      customers: new Set(list.map((item) => item.customer.id)),
      deals: new Set(dealList.map((item) => item.customer.id)),
    };
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
    // A manager has the conversation, the customer's word is unanswered.
    const wrote = await chat({
      mode: 'human',
      lastCustomerMessageAt: ago(HOUR),
      lastMessageAt: ago(HOUR),
    });
    // A mark of the AI for a manager.
    const marked = await chat({ attention: 'late_message', attentionAt: ago(HOUR) });
    // A question of the bot waits for a manager.
    const question = await chat({ lastMessageAt: ago(HOUR) });
    await say(question.id, 'system', ago(HOUR), { text: aiQuestionText('Есть ли трансфер?') });
    // A reply that did not go.
    const failed = await chat({ lastCustomerMessageAt: ago(2 * HOUR), lastMessageAt: ago(HOUR) });
    await say(failed.id, 'manager', ago(HOUR), { status: 'failed' });
    // Handed to the managers, nobody answered; nobody holds the customer.
    const handed = await chat({
      mode: 'human',
      modeChangedAt: ago(HOUR),
      lastCustomerMessageAt: ago(3 * HOUR),
      lastMessageAt: ago(2 * HOUR),
    });
    // The AI will not answer the customer's last word.
    const idle = await chat({ lastCustomerMessageAt: ago(2 * HOUR), lastMessageAt: ago(2 * HOUR) });
    const stuck = await world.deal('discovery', [], {
      stageChangedAt: ago(21 * DAY),
      touchedAt: ago(21 * DAY),
    });
    const payment = await world.deal('booked', [], { paymentDueOn: inDays(-1) });
    const reminder = await world.deal('discovery', [], {
      reminderOn: inDays(0),
      reminderText: 'Перезвонить',
    });
    cases = {
      wrote: wrote.customerId,
      marked: marked.customerId,
      question: question.customerId,
      failed: failed.customerId,
      handed: handed.customerId,
      idle: idle.customerId,
      stuck: stuck.customerId,
      payment: payment.customerId,
      reminder: reminder.customerId,
    };
  });

  it('is in no case of the queue, no tab, no count and no list', async () => {
    const before = await seen();
    for (const [name, id] of Object.entries(cases)) {
      expect([name, before.queue.has(id)]).toEqual([name, true]);
      expect([name, before.action.has(id)]).toEqual([name, true]);
      expect([name, before.customers.has(id)]).toEqual([name, true]);
    }
    expect(before.unheld.has(cases.handed!)).toBe(true);
    expect(before.deals.has(cases.stuck!)).toBe(true);
    expect(before.open.has(cases.stuck!)).toBe(true);
    expect(before.counts.tabs.action).toBe(Object.keys(cases).length);

    await markAll(Object.values(cases));

    const after = await seen();
    expect(after.queue.size).toBe(0);
    expect(after.total).toBe(0);
    expect(after.unheld.size).toBe(0);
    expect(after.action.size).toBe(0);
    expect(after.open.size).toBe(0);
    expect(after.closed.size).toBe(0);
    expect(after.customers.size).toBe(0);
    expect(after.deals.size).toBe(0);
    expect(after.counts.tabs).toEqual({ action: 0, unheld: 0, mine: 0, open: 0, closed: 0 });
    expect(after.counts.noDeal).toBe(0);
    expect(Object.values(after.counts.stages).every((count) => count === 0)).toBe(true);
  });

  it('is out of «Завершённые» too after the mark closed its deal, and back after «Это клиент»', async () => {
    const id = cases.stuck!;
    const marked = await world.call('PUT', `/customers/${id}/not-customer`, {
      body: { kind: 'spam' },
    });
    expect(marked.statusCode).toBe(200);
    const [closed] = await world.db.select().from(deals).where(eq(deals.customerId, id));
    expect(closed).toMatchObject({ stage: 'lost', lostReason: 'not_customer' });
    let now = await seen();
    expect(now.closed.has(id)).toBe(false);
    expect(now.open.has(id)).toBe(false);
    expect(now.queue.has(id)).toBe(false);

    expect((await world.call('DELETE', `/customers/${id}/not-customer`)).statusCode).toBe(200);
    now = await seen();
    expect(now.closed.has(id)).toBe(true);
    expect(now.customers.has(id)).toBe(true);
    // A closed deal is no case of the queue.
    expect(now.queue.has(id)).toBe(false);
  });

  it('gets no deal by a new message and no lead of theirs is linked; a customer does', async () => {
    const sweep = new DealSweep(world.db, world.pool, settingsStub({}), {
      warn: () => undefined,
      info: () => undefined,
    } as unknown as PinoLogger);
    const wrote = async () => {
      const conversation = await chat({
        lastCustomerMessageAt: ago(MINUTE),
        lastMessageAt: ago(MINUTE),
      });
      await say(conversation.id, 'customer', ago(MINUTE));
      return conversation;
    };
    const stranger = await wrote();
    const customer = await wrote();
    const [supplier] = await world.db.select({ id: suppliers.id }).from(suppliers).limit(1);
    const offers = await world.fixtures.offers(supplier!.id, 2);
    const strangerLead = await world.fixtures.lead(stranger, offers[0]!);
    const customerLead = await world.fixtures.lead(customer, offers[1]!);
    await markAll([stranger.customerId]);

    await sweep.run();

    const dealOf = async (customerId: string) =>
      world.db.select().from(deals).where(eq(deals.customerId, customerId));
    expect(await dealOf(stranger.customerId)).toEqual([]);
    expect(await dealOf(customer.customerId)).toHaveLength(1);
    const linked = await world.db
      .select({ id: leads.id, dealId: leads.dealId })
      .from(leads)
      .where(inArray(leads.id, [strangerLead, customerLead]));
    const byId = new Map(linked.map((row) => [row.id, row.dealId]));
    expect(byId.get(strangerLead)).toBeNull();
    expect(byId.get(customerLead)).not.toBeNull();
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: интеграционный `test/not-customer-crm.int-spec.ts` на временном PostgreSQL 16.
Expected: FAIL — после отметки клиенты по-прежнему в очереди, вкладках, «Без ответственного» и списках; `deal.sweep` открывает сделку и привязывает заявку отмеченного.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
 * A case is held by the holder of the customer (stage 10, part 57). A customer in the archive has
 * none (stage 10, part 103): their new message takes them out of it (ConversationsStore).
 */
```

Стало:

```ts
 * A case is held by the holder of the customer (stage 10, part 57). A customer in the archive has
 * none (stage 10, part 103): their new message takes them out of it (ConversationsStore). Nor has a
 * contact marked «Не клиент» (stage 10, part 106), whatever they write.
 */
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
        eq(customers.id, conversations.customerId),
        isNull(customers.erasedAt),
        isNull(customers.archivedAt),
      ),
```

Стало:

```ts
        eq(customers.id, conversations.customerId),
        isNull(customers.erasedAt),
        isNull(customers.archivedAt),
        isNull(customers.notCustomer),
      ),
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
 * conversation (stage 10, part 46) has none. The holder is the customer's. The customers' erased
 * ones are out, and those in the archive (stage 10, part 103).
 */
```

Стало:

```ts
 * conversation (stage 10, part 46) has none. The holder is the customer's. The customers' erased
 * ones are out, those in the archive (stage 10, part 103), those marked «Не клиент» (part 106).
 */
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
        eq(customers.id, deals.customerId),
        isNull(customers.erasedAt),
        isNull(customers.archivedAt),
      ),
```

Стало:

```ts
        eq(customers.id, deals.customerId),
        isNull(customers.erasedAt),
        isNull(customers.archivedAt),
        isNull(customers.notCustomer),
      ),
```

#### Правка `apps/api/src/deals/crm-reader.ts`

Было:

```ts
/** The filters of «Сделки», of the customer and the current deal. */
function filtersOf(filter: CrmFilter, managerId: string, withStages = true): SQL | undefined {
  return and(
```

Стало:

```ts
/**
 * The filters of «Сделки», of the customer and the current deal. A contact marked «Не клиент»
 * (stage 10, part 106) is in no tab, no count and no list of the CRM.
 */
function filtersOf(filter: CrmFilter, managerId: string, withStages = true): SQL | undefined {
  return and(
    isNull(customers.notCustomer),
```

#### Правка `apps/api/src/customers/customer-holder.ts`

Было:

```ts
 * progress, booked) or an open conversation of a manager that waits for one (HANDED_CONVERSATION).
 * Not erased, not archived. For a query that has the row of the customer (`customers`); the
 * subqueries name their own tables.
 */
```

Стало:

```ts
 * progress, booked) or an open conversation of a manager that waits for one (HANDED_CONVERSATION).
 * Not erased, not archived, not marked «Не клиент» (stage 10, part 106). For a query that has the
 * row of the customer (`customers`); the subqueries name their own tables.
 */
```

#### Правка `apps/api/src/customers/customer-holder.ts`

Было:

```ts
    `("customers"."manager_id" is null and "customers"."erased_at" is null and "customers"."archived_at" is null and (exists
```

Стало:

```ts
    `("customers"."manager_id" is null and "customers"."erased_at" is null and "customers"."archived_at" is null and "customers"."not_customer" is null and (exists
```

#### Правка `apps/api/src/customers/customers-list.ts`

Было:

```ts
        and(
          isNull(customers.erasedAt),
          query.archived === 'yes' ? isNotNull(customers.archivedAt) : isNull(customers.archivedAt),
```

Стало:

```ts
        and(
          isNull(customers.erasedAt),
          // «Не клиент» (stage 10, part 106): no customer of the list, nor of «Новая сделка».
          isNull(customers.notCustomer),
          query.archived === 'yes' ? isNotNull(customers.archivedAt) : isNull(customers.archivedAt),
```

#### Правка `apps/api/src/deals/deals-reader.ts`

Было:

```ts
  const views = { open: DEAL_IS_OPEN, closed: DEAL_IS_CLOSED, all: undefined };
  return and(
    views[filter.view],
```

Стало:

```ts
  const views = { open: DEAL_IS_OPEN, closed: DEAL_IS_CLOSED, all: undefined };
  return and(
    views[filter.view],
    // «Не клиент» (stage 10, part 106): their deals are in no list.
    isNull(customers.notCustomer),
```

#### Правка `apps/api/src/deals/deal-sweep.service.ts`

Было:

```ts
/** The leads no deal holds; the erased customers' are left out of the query, and of the limit (К2). */
export function leadsWithoutDeal(limit: number): SQL {
  return sql`select l.id, l.customer_id as "customerId", l.conversation_id as "conversationId",
      ${epochMs(sql`l.created_at`)} as "createdAtMs", v.channel
    from leads l
    join customers c on c.id = l.customer_id
    join conversations v on v.id = l.conversation_id
    where l.deal_id is null and c.erased_at is null
```

Стало:

```ts
/**
 * The leads no deal holds; the erased customers' are left out of the query, and of the limit (К2),
 * and those marked «Не клиент» (stage 10, part 106): their lead waits for «Это клиент». A cancelled
 * lead is no fact for a deal (the mark cancels the leads no deal holds yet): it opens none.
 */
export function leadsWithoutDeal(limit: number): SQL {
  return sql`select l.id, l.customer_id as "customerId", l.conversation_id as "conversationId",
      ${epochMs(sql`l.created_at`)} as "createdAtMs", v.channel
    from leads l
    join customers c on c.id = l.customer_id
    join conversations v on v.id = l.conversation_id
    where l.deal_id is null and l.status <> 'cancelled' and c.erased_at is null
      and c.not_customer is null
```

#### Правка `apps/api/src/deals/deal-sweep.service.ts`

Было:

```ts
/**
 * The conversations that open a deal now (section 4.3). `last_message_at` is here for its index: it
 * is never earlier than the customer's latest message.
 */
```

Стало:

```ts
/**
 * The conversations that open a deal now (section 4.3). `last_message_at` is here for its index: it
 * is never earlier than the customer's latest message. A contact marked «Не клиент» (stage 10, part
 * 106) opens none.
 */
```

#### Правка `apps/api/src/deals/deal-sweep.service.ts`

Было:

```ts
        and c.erased_at is null
        and not exists (
```

Стало:

```ts
        and c.erased_at is null
        and c.not_customer is null
        and not exists (
```

#### Правка `apps/api/src/deals/deal-sweep.service.ts`

Было:

```ts
  /**
   * The customer, `FOR KEY SHARE` so an erasure (`FOR UPDATE`) is waited for and seen; undefined
   * when erased or gone. Not `FOR SHARE`: a reply of the AI locks its conversation and then writes
   * this row, and the insert of a deal takes the conversation's key: that is a deadlock.
   */
  async #customer(tx: Tx, customerId: string) {
    const [customer] = await tx
      .select({ erasedAt: customers.erasedAt })
      .from(customers)
      .where(eq(customers.id, customerId))
      .for('key share');
    return customer === undefined || customer.erasedAt !== null ? undefined : customer;
  }
```

Стало:

```ts
  /**
   * The customer, `FOR KEY SHARE` so an erasure or the mark «Не клиент» (`FOR UPDATE`; stage 10,
   * part 106) is waited for and seen; undefined when erased, marked or gone. Not `FOR SHARE`: a
   * reply of the AI locks its conversation and then writes this row, and the insert of a deal takes
   * the conversation's key: that is a deadlock.
   */
  async #customer(tx: Tx, customerId: string) {
    const [customer] = await tx
      .select({ erasedAt: customers.erasedAt, notCustomer: customers.notCustomer })
      .from(customers)
      .where(eq(customers.id, customerId))
      .for('key share');
    return customer === undefined || customer.erasedAt !== null || customer.notCustomer !== null
      ? undefined
      : customer;
  }
```

- [ ] **Step 4: Тесты проходят**

Run: интеграционные `test/not-customer-crm.int-spec.ts`, `test/today.int-spec.ts`, `test/today-ai-idle.int-spec.ts`, `test/today-speed.int-spec.ts`, `test/crm-api.int-spec.ts`, `test/customer-holder.int-spec.ts`, `test/customers-api.int-spec.ts`, `test/deals-api.int-spec.ts`, `test/deals-speed.int-spec.ts`, `test/deal-sweep.int-spec.ts`, `test/deal-sweep-speed.int-spec.ts`, `test/not-customer-api.int-spec.ts`; типы API; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: a contact marked «Не клиент» is out of the CRM - every case of the queue, every tab and count, «Без ответственного», the lists of the customers and the deals; deal.sweep opens no deal and links no lead of theirs (stage 10, part 106)`

### Task 4: «Аналитика» не считает отмеченных за всё время; сделка, закрытая отметкой, — не обращение

**Files:**
- Modify: `apps/api/test/analytics-api.int-spec.ts` (два контакта в данных теста: все ожидания прежние)
- Modify: `apps/api/src/analytics/analytics-sql.ts`

- [ ] **Step 1: Тесты**

Два контакта в данных существующего теста «Аналитики»; все его ожидания (итог, воронка, отказы, ответы, «бот довёл/передал», по менеджерам, спрос, списки за цифрами) остаются прежними — значит, ни один не посчитан. **N** — отмечен «Не клиент» 10 декабря, после всего: новый контакт ноября в WhatsApp, менеджерский, сделка до оплаты и возврата, проигранная сделка «Дорого», заявки бота, экскурсии и менеджера, ответы бота и менеджера, передача ботом, поиск без результата. **O** — снова клиент (отметку сняли): клиент сентября, его сделку ноября закрыла отметка (`not_customer`) — она не обращение.

#### Правка `apps/api/test/analytics-api.int-spec.ts`

Было:

```ts
    // A search a supplier failed in (partial) found nothing by its fault, not the bot's.
    await search(a, 'Египет', 0, '2026-11-04T00:00:00Z', true);
```

Стало:

```ts
    // N: marked «Не клиент» (stage 10, part 106) on 10 December, after it all — counts nowhere, for
    // all time: a new WhatsApp contact of November, the manager's, a deal to the payment and back,
    // a deal lost as too expensive, the leads of every kind, the answers of the bot and of the
    // manager, a hand-over of the bot, a search that found nothing.
    const n = await person('N', '2026-11-12T00:00:00Z', 'whatsapp', {
      managerId: manager,
      notCustomer: 'partner',
      notCustomerAt: at('2026-12-10T00:00:00Z'),
    });
    const nDeal = await deal(
      'N',
      n,
      '2026-11-12T00:00:00Z',
      'returned',
      [
        ['offers_shown', '2026-11-12T01:00:00Z'],
        ['booked', '2026-11-13T00:00:00Z'],
        ['paid', '2026-11-14T00:00:00Z'],
        ['returned', '2026-11-20T00:00:00Z'],
      ],
      {
        amount: 800,
        currency: 'USD',
        destination: 'Турция',
        tripFrom: '2027-01-15',
        closedAt: at('2026-11-20T00:00:00Z'),
      },
    );
    await deal('N2', n, '2026-11-21T00:00:00Z', 'lost', [['lost', '2026-11-22T00:00:00Z']], {
      lostReason: 'expensive',
      lostFromStage: 'new_contact',
      closedAt: at('2026-11-22T00:00:00Z'),
      destination: 'Анталия',
    });
    await lead(n, '2026-11-12T02:00:00Z', 'ai', nDeal);
    await lead(n, '2026-11-12T03:00:00Z', 'excursion', nDeal);
    await lead(n, '2026-11-12T04:00:00Z', 'manager', nDeal);
    await say(n, 'customer', '2026-11-12T00:00:00Z');
    await say(n, 'ai', '2026-11-12T00:00:05Z');
    await say(n, 'customer', '2026-11-12T05:00:00Z');
    await say(n, 'manager', '2026-11-12T05:00:10Z', { managerId: manager });
    await say(n, 'system', '2026-11-12T06:00:00Z', {
      text: noteText({ reason: 'asked', topic: 'customer_asked', summary: 'x' }, null),
    });
    await search(n, 'Египет', 0, '2026-11-12T07:00:00Z');

    // O: a customer of September marked and taken back (stage 10, part 106): the deal of November
    // the mark closed was no request — not in the requests, the funnel or the demand.
    const o = await person('O', '2026-09-05T00:00:00Z', 'whatsapp');
    await deal('O', o, '2026-11-17T00:00:00Z', 'lost', [['lost', '2026-11-18T00:00:00Z']], {
      lostReason: 'not_customer',
      lostFromStage: 'discovery',
      closedAt: at('2026-11-18T00:00:00Z'),
      destination: 'Анталия',
      tripFrom: '2027-01-12',
    });

    // A search a supplier failed in (partial) found nothing by its fault, not the bot's.
    await search(a, 'Египет', 0, '2026-11-04T00:00:00Z', true);
```

- [ ] **Step 2: Тесты падают**

Run: интеграционный `test/analytics-api.int-spec.ts` на временном PostgreSQL 16.
Expected: FAIL — N и O посчитаны: новые клиенты 5 вместо 4, обращения 5 вместо 3, заявки, брони, оплаты, суммы, воронка, «Дорого» 2, ответы бота и менеджеров, «бот довёл/передал», оплаты и обращения менеджера, спрос, «Египет», списки за цифрами.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/analytics/analytics-sql.ts`

Было:

```ts
 * rows (AnalyticsReader.items). Aggregates in SQL; no row of a customer leaves the database for a
 * count. Everywhere: an erased customer counts for nothing (a merged one is gone with its row), nor
 * does a deal the system closed (`merged`, `customer_erased`).
 */
```

Стало:

```ts
 * rows (AnalyticsReader.items). Aggregates in SQL; no row of a customer leaves the database for a
 * count. Everywhere: an erased customer counts for nothing (a merged one is gone with its row), nor
 * does a contact marked «Не клиент» (stage 10, part 106) — for all time, not since the mark — nor a
 * deal the system closed (`merged`, `customer_erased`, `not_customer`).
 */
```

#### Правка `apps/api/src/analytics/analytics-sql.ts`

Было:

```ts
/** The customer of `c` is not erased. */
const LIVE = sql`c.erased_at is null`;
/** The deal `d` was not closed by the system: a merge of two customers, an erasure. */
const REAL_DEAL = sql`d.lost_reason is distinct from 'merged' and d.lost_reason is distinct from 'customer_erased'`;
```

Стало:

```ts
/** The customer of `c` is not erased, and is a customer (not «Не клиент», stage 10, part 106). */
const LIVE = sql`c.erased_at is null and c.not_customer is null`;
/**
 * The deal `d` was not closed by the system: a merge of two customers, an erasure, the mark «Не
 * клиент» (stage 10, part 106: the contact taken back, the deal the mark closed was no request).
 */
const REAL_DEAL = sql`d.lost_reason is distinct from 'merged' and d.lost_reason is distinct from 'customer_erased' and d.lost_reason is distinct from 'not_customer'`;
```

- [ ] **Step 4: Тесты проходят**

Run: интеграционные `test/analytics-api.int-spec.ts`, `test/analytics-speed.int-spec.ts`; типы API; eslint и prettier по изменённым файлам.
Expected: PASS; время `analytics-speed` — в пределах теста (замер — в «Выводах применения»).

- [ ] **Step 5: Коммит** `feat: «Аналитика» counts no contact marked «Не клиент», for all time, and no deal the mark closed (stage 10, part 106)`

### Task 5: Бот не отвечает отмеченному, «Вернуть AI» — отказ; «Диалоги»: фильтр «Не клиенты», вид в сводке; объединение клиентов

**Files:**
- Modify: `packages/contracts/src/conversations.ts` (`CONVERSATION_FILTERS`, `ConversationSummary.notCustomer`, `ConversationsErrorCode.notCustomer`), `packages/contracts/src/customer-merge.ts` (`notCustomerDropped`)
- Create: `apps/api/test/not-customer-bot.int-spec.ts`, `apps/api/test/not-customer-dialogs.int-spec.ts`
- Modify (тест): `apps/api/test/conversations-api.int-spec.ts`
- Modify: `apps/api/src/conversations/conversations-store.ts`, `apps/api/src/ai/ai-turns.ts`, `apps/api/src/channels/outgoing-messages.ts`, `apps/api/src/conversations/conversation-modes.ts`, `apps/api/src/conversations/conversations.controller.ts`, `apps/api/src/conversations/conversations-reader.ts`, `apps/api/src/customers/customer-merge-rules.ts`, `apps/api/src/customers/customer-merge-rules.spec.ts`, `apps/api/src/customers/customer-merge.ts`, `apps/api/src/customers/customer-merge-reader.ts`
- Modify (тексты для типов): `apps/admin/src/i18n/ru.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/test/not-customer-bot.int-spec.ts`

```ts
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import {
  ConversationsStore,
  type InboundMessage,
} from '../src/conversations/conversations-store.js';
import { noteText } from '../src/conversations/system-notes.js';
import { NotCustomers } from '../src/customers/not-customers.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { aiTurns, conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `99696${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
};
const FOUND = noteText({ reason: 'not_customer', managerId: null }, null);

/**
 * The bot and a contact marked «Не клиент» (stage 10, part 106), as «AI не отвечает этому клиенту»
 * of part 20: the conversations of the AI go to the managers, no turn of the AI starts — a new
 * message sets none, a turn due finds the mark — no reply of the AI goes, «Вернуть AI» is refused
 * until «Это клиент».
 */
describe('the bot and a contact marked «Не клиент»', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let turns: AiTurns;
  let notCustomers: NotCustomers;
  const created = new Set<string>();
  const managerIds: string[] = [];

  const policyOf = (phone: string) =>
    new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [phone] }]) },
        { warn: () => undefined },
      ),
    );
  /** The store of a listed number; the AI on. */
  const storeOf = (phone: string) =>
    new ConversationsStore(
      pool,
      policyOf(phone),
      new AiTurnSchedule(settingsStub({ 'ai.enabled': true }), queue, pool),
    );
  const fromNumber = (phone: string, account?: 1 | 2): InboundMessage => ({
    channel: 'whatsapp',
    ...(account === undefined ? {} : { account }),
    identities: [{ kind: 'phone', externalId: phone }],
    externalId: `test-not-customer-${randomUUID()}`,
    type: 'text',
    text: 'Добрый день, по трансферу на завтра',
    occurredAt: new Date(),
  });
  const record = async (phone: string, account?: 1 | 2) => {
    const outcome = await storeOf(phone).recordInbound(fromNumber(phone, account));
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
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
        username: `notcust-${randomUUID().slice(0, 13)}`,
        name: 'Айпери',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id, name: managers.name });
    managerIds.push(row!.id);
    return row!;
  };
  /** Marked by the first transaction only: the conversations still as they were. */
  const markedMeanwhile = (customerId: string) =>
    db
      .update(customers)
      .set({ notCustomer: 'spam', notCustomerAt: new Date() })
      .where(eq(customers.id, customerId));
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
    turns = new AiTurns(pool, policyOf(numberOf()), queue, new AiRunLog(db));
    notCustomers = new NotCustomers(pool);
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
      );
      await db.delete(messages).where(
        inArray(
          messages.conversationId,
          db
            .select({ id: conversations.id })
            .from(conversations)
            .where(inArray(conversations.customerId, [...created])),
        ),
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

  it('a manager marks the contact: the conversation is the managers’, its turn and reply go, a new message sets none', async () => {
    const phone = numberOf();
    const first = await record(phone);
    expect((await conversationOf(first.conversationId)).aiDueAt).not.toBeNull();
    const reply = await queuedAiReply(first.conversationId);
    const manager = await newManager();

    expect(await notCustomers.mark(first.customerId, { kind: 'partner' }, manager.id)).toBe(
      'changed',
    );

    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
    expect(await statusOf(reply)).toBe('cancelled');
    expect(await notesOf(first.conversationId)).toEqual([
      noteText({ reason: 'not_customer', managerId: manager.id, kind: 'partner' }, manager.name),
    ]);
    await dueNow(first.conversationId);
    expect(await turns.take(first.conversationId, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'not_ai',
    });
    expect(
      await db.select().from(aiTurns).where(eq(aiTurns.conversationId, first.conversationId)),
    ).toEqual([]);

    // The contact writes again: the conversation stays the managers', no turn is set.
    await record(phone);
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
      unreadCount: 2,
    });
    expect(await jobsOf(first.conversationId)).toEqual([{ state: 'created' }]);
  });

  it('marked meanwhile: the next message hands the conversation of the AI over, a new conversation is the managers’', async () => {
    const phone = numberOf();
    const first = await record(phone);
    await markedMeanwhile(first.customerId);

    await record(phone);

    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
    expect(await notesOf(first.conversationId)).toEqual([FOUND]);

    // The other number of WhatsApp: a conversation begun as the managers', nothing to note.
    const second = await record(phone, 2);
    expect(second.conversationId).not.toBe(first.conversationId);
    expect(await conversationOf(second.conversationId)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
    });
    expect(await jobsOf(second.conversationId)).toEqual([]);
    expect(await notesOf(second.conversationId)).toEqual([]);
  });

  it('a turn due of a contact marked meanwhile does not start: the conversation goes to the managers', async () => {
    const [customer] = await db
      .insert(customers)
      .values({ notCustomer: 'staff', notCustomerAt: new Date() })
      .returning({ id: customers.id });
    created.add(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        aiDueAt: new Date(Date.now() - 1_000),
        aiSeriesStartedAt: new Date(Date.now() - 1_000),
      })
      .returning({ id: conversations.id });

    expect(await turns.take(conversation!.id, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'not_customer',
    });

    expect(await conversationOf(conversation!.id)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
      attention: null,
    });
    expect(await notesOf(conversation!.id)).toEqual([FOUND]);
  });

  it('no reply of the AI goes to a contact marked meanwhile; a manager’s does', async () => {
    const phone = numberOf();
    const first = await record(phone);
    await markedMeanwhile(first.customerId);
    const outgoing = new OutgoingMessages(
      pool,
      policyOf(phone),
      queue,
      settingsStub({ 'ai.enabled': true }),
    );

    expect(
      await outgoing.queueReply({
        conversationId: first.conversationId,
        author: 'ai',
        text: 'Подберу тур',
      }),
    ).toMatchObject({ outcome: 'not-ai' });
    const manager = await newManager();
    expect(
      await outgoing.queueReply({
        conversationId: first.conversationId,
        author: 'manager',
        managerId: manager.id,
        text: 'Добрый день, трансфер в 9:00',
      }),
    ).toMatchObject({ outcome: 'queued' });
  });

  it('refuses «Вернуть AI» while the mark stands; after «Это клиент» the conversation goes back on request', async () => {
    const phone = numberOf();
    const first = await record(phone);
    const manager = await newManager();
    const modes = new ConversationModes(pool);
    await notCustomers.mark(first.customerId, { kind: 'personal' }, manager.id);

    expect(await modes.returnToAi(first.conversationId, manager.id)).toBe('not_customer');
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });

    expect(await notCustomers.unmark(first.customerId, manager.id)).toBe('changed');
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
    expect(await modes.returnToAi(first.conversationId, manager.id)).toBe('changed');
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'ai' });
    expect(await notesOf(first.conversationId)).toEqual([
      noteText({ reason: 'not_customer', managerId: manager.id, kind: 'personal' }, manager.name),
      noteText({ reason: 'customer_again', managerId: manager.id }, manager.name),
      'Менеджер Айпери вернул диалог AI.',
    ]);
  });
});
```

#### Файл `apps/api/test/not-customer-dialogs.int-spec.ts`

```ts
import {
  CUSTOMER_MERGE_WORD,
  type ConversationSummary,
  ConversationSummarySchema,
  ConversationsResponseSchema,
  CustomerCardSchema,
  CustomerMergePreviewSchema,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { conversations, customerNotes, customers } from '../src/db/schema.js';
import { DealWorld } from './support/deal-world.js';

const HOUR = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms);

/*
 * «Диалоги» and a contact marked «Не клиент» (stage 10, part 106): the conversation stays and is
 * shown with the kind in the lists of every day; «Ждут менеджера» and «Без ответственного» leave it
 * out; «Не клиенты» shows them alone; «Вернуть AI» is refused. A merge keeps the mark only when both
 * records had it, and says so before and after.
 */
describe('«Диалоги» and a contact marked «Не клиент»', () => {
  let world: DealWorld;

  const ids = async (query: string) => {
    const response = await world.call('GET', `/conversations${query}`);
    expect(response.statusCode).toBe(200);
    return new Set(
      ConversationsResponseSchema.parse(response.json()).conversations.map((item) => item.id),
    );
  };
  /** A conversation with a message an hour ago; `values` — of the conversation. */
  const chat = async (values: Partial<typeof conversations.$inferInsert> = {}) => {
    const conversation = await world.fixtures.conversation({ name: 'Контакт' });
    await world.db
      .update(conversations)
      .set({ lastMessageAt: ago(HOUR), lastCustomerMessageAt: ago(HOUR), ...values })
      .where(eq(conversations.id, conversation.id));
    return conversation;
  };
  const markAs = (customerId: string, kind: 'partner' | 'spam') =>
    world.db
      .update(customers)
      .set({ notCustomer: kind, notCustomerAt: new Date() })
      .where(eq(customers.id, customerId));

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  it('shows the conversation with its kind; «Ждут менеджера», «Без ответственного» leave it out, «Не клиенты» shows it alone', async () => {
    // Each: a mark of the AI for a manager, and a conversation of a manager nobody answered.
    const customerWaits = await chat({ attention: 'late_message', attentionAt: ago(HOUR) });
    const customerHanded = await chat({ mode: 'human' });
    const strangerWaits = await chat({ attention: 'late_message', attentionAt: ago(HOUR) });
    const strangerHanded = await chat({ mode: 'human' });
    await markAs(strangerWaits.customerId, 'spam');
    await markAs(strangerHanded.customerId, 'partner');

    expect(await ids('?filter=open')).toEqual(
      new Set([customerWaits.id, customerHanded.id, strangerWaits.id, strangerHanded.id]),
    );
    expect(await ids('?filter=attention')).toEqual(new Set([customerWaits.id]));
    expect(await ids('?filter=unheld')).toEqual(new Set([customerHanded.id]));
    expect(await ids('?filter=not_customers')).toEqual(
      new Set([strangerWaits.id, strangerHanded.id]),
    );

    const one = async (id: string): Promise<ConversationSummary> =>
      ConversationSummarySchema.parse((await world.call('GET', `/conversations/${id}`)).json());
    expect((await one(strangerHanded.id)).notCustomer).toBe('partner');
    expect((await one(strangerHanded.id)).aiAnswersOnReturn).toBe(false);
    expect((await one(customerHanded.id)).notCustomer).toBeNull();
  });

  it('refuses «Вернуть AI» with its own code', async () => {
    const stranger = await chat({ mode: 'human' });
    await markAs(stranger.customerId, 'spam');

    const response = await world.call('POST', `/conversations/${stranger.id}/return-to-ai`);

    expect(response.statusCode).toBe(409);
    expect(world.codeOf(response)).toBe('CONVERSATION_NOT_CUSTOMER');
  });

  it('merges: the mark stays when both had it, goes with a warning and a note when one had it', async () => {
    const merge = async (survivorId: string, otherId: string) => {
      const preview = CustomerMergePreviewSchema.parse(
        (
          await world.call('GET', `/customers/${survivorId}/merge-preview?otherId=${otherId}`, {
            as: world.admin,
          })
        ).json(),
      );
      const done = await world.call('POST', `/customers/${survivorId}/merge`, {
        as: world.admin,
        body: { otherId, confirm: CUSTOMER_MERGE_WORD },
      });
      expect(done.statusCode).toBe(200);
      const card = CustomerCardSchema.parse(
        (await world.call('GET', `/customers/${survivorId}`)).json(),
      );
      const notes = await world.db
        .select({ text: customerNotes.text })
        .from(customerNotes)
        .where(eq(customerNotes.customerId, survivorId));
      return { preview, card, notes: notes.map((row) => row.text) };
    };
    const whatsapp = () => world.fixtures.conversation({ name: 'Иван' });
    const instagram = () => world.fixtures.conversation({ name: 'Иван', channel: 'instagram' });

    // Both marked: the record that stays keeps its own.
    const a = await whatsapp();
    const b = await instagram();
    await markAs(a.customerId, 'partner');
    await markAs(b.customerId, 'spam');
    const both = await merge(a.customerId, b.customerId);
    expect(both.preview.notCustomerDropped).toBe(false);
    expect(both.card.notCustomer).toMatchObject({ kind: 'partner' });

    // Only the record that stays was marked: the record is a customer, the history and the note tell.
    const c = await whatsapp();
    const d = await instagram();
    await markAs(c.customerId, 'partner');
    const survivorMarked = await merge(c.customerId, d.customerId);
    expect(survivorMarked.preview.notCustomerDropped).toBe(true);
    expect(survivorMarked.card.notCustomer).toBeNull();
    expect(survivorMarked.card.changes[0]).toMatchObject({
      field: 'notCustomer',
      before: 'partner',
      after: null,
    });
    expect(survivorMarked.notes).toEqual([
      'При объединении с другой записью не перенесено: отметка «Не клиент» (партнёр или поставщик) — у другой записи её не было.',
    ]);

    // Only the other was marked: the record stays a customer.
    const e = await whatsapp();
    const f = await instagram();
    await markAs(f.customerId, 'spam');
    const otherMarked = await merge(e.customerId, f.customerId);
    expect(otherMarked.preview.notCustomerDropped).toBe(true);
    expect(otherMarked.card.notCustomer).toBeNull();
    expect(otherMarked.notes).toEqual([
      'При объединении с другой записью не перенесено: отметка «Не клиент» (спам) — у этой записи её не было.',
    ]);
  });
});
```

#### Правка `apps/api/src/customers/customer-merge-rules.spec.ts`

Было:

```ts
import {
  keptDeal,
  mergedCustomerValues,
  mergeNoteText,
  mergeRefusal,
  type MergeProfile,
  type MergeSide,
  type OpenDealRank,
} from './customer-merge-rules.js';
```

Стало:

```ts
import {
  keptDeal,
  mergedCustomerValues,
  mergeNoteText,
  mergeRefusal,
  type MergeProfile,
  type MergeSide,
  notCustomerDropped,
  type OpenDealRank,
} from './customer-merge-rules.js';
```

#### Правка `apps/api/src/customers/customer-merge-rules.spec.ts`

Было:

```ts
  city: null,
  archivedAt: null,
  ...overrides,
});

const TAGS = (prefix: string, count: number) =>
```

Стало:

```ts
  city: null,
  archivedAt: null,
  notCustomer: null,
  notCustomerNote: null,
  notCustomerAt: null,
  notCustomerBy: null,
  ...overrides,
});

/** «Не клиент» of a record (stage 10, part 106). */
const marked = (kind: 'partner' | 'spam', at: string) =>
  profile({
    notCustomer: kind,
    notCustomerNote: `слова ${kind}`,
    notCustomerAt: new Date(at),
    notCustomerBy: `manager-${kind}`,
  });

describe('«Не клиент» in a merge', () => {
  it('stays when both records had it: the kind, the words, when and who of the record that stays', () => {
    const survivor = marked('partner', '2026-12-10T00:00:00Z');
    const other = marked('spam', '2026-12-11T00:00:00Z');
    expect(mergedCustomerValues(survivor, other)).toMatchObject({
      notCustomer: 'partner',
      notCustomerNote: 'слова partner',
      notCustomerAt: new Date('2026-12-10T00:00:00Z'),
      notCustomerBy: 'manager-partner',
    });
    expect(notCustomerDropped(survivor, other)).toBe(false);
    expect(mergeNoteText(survivor, other, mergedCustomerValues(survivor, other))).toBeNull();
  });

  it('goes when one of them is a customer, and the note says whose it was', () => {
    const one = marked('spam', '2026-12-10T00:00:00Z');
    for (const [survivor, other, whose] of [
      [one, profile(), 'у другой записи'],
      [profile(), one, 'у этой записи'],
    ] as const) {
      const merged = mergedCustomerValues(survivor, other);
      expect(merged).toMatchObject({
        notCustomer: null,
        notCustomerNote: null,
        notCustomerAt: null,
        notCustomerBy: null,
      });
      expect(notCustomerDropped(survivor, other)).toBe(true);
      expect(mergeNoteText(survivor, other, merged)).toBe(
        `При объединении с другой записью не перенесено: отметка «Не клиент» (спам) — ${whose} её не было.`,
      );
    }
    expect(notCustomerDropped(profile(), profile())).toBe(false);
  });
});

const TAGS = (prefix: string, count: number) =>
```

#### Правка `apps/api/test/conversations-api.int-spec.ts`

Сводка диалога отдаёт новое поле (у клиента — `null`):

Было:

```ts
      preexisting: false,
      aiOff: false,
      assignedManager: null,
      unreadCount: 2,
```

Стало:

```ts
      preexisting: false,
      aiOff: false,
      notCustomer: null,
      assignedManager: null,
      unreadCount: 2,
```

- [ ] **Step 2: Тесты падают**

Run: модульный `src/customers/customer-merge-rules.spec.ts`; интеграционные `test/not-customer-bot.int-spec.ts`, `test/not-customer-dialogs.int-spec.ts` на временном PostgreSQL 16.
Expected: FAIL — нет `notCustomerDropped`, отметка не переходит при объединении; новое сообщение отмеченному ставит ход AI, ход AI отмеченного начинается, ответ AI уходит, «Вернуть AI» возвращает диалог AI; фильтра `not_customers` нет (400), «Ждут менеджера» и «Без ответственного» включают отмеченных, у сводки нет `notCustomer`; объединение не предупреждает.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/conversations.ts`

Было:

```ts
import { ErrorLogCursorSchema } from './error-log.js';
```

Стало:

```ts
import { ErrorLogCursorSchema } from './error-log.js';
import { NOT_CUSTOMER_KINDS } from './not-customer.js';
```

#### Правка `packages/contracts/src/conversations.ts`

Было:

```ts
 * `unheld` (stage 10, part 57) — the open ones of the customers nobody holds who wait for a manager
 * (a lead in work or a conversation of a manager).
 */
export const CONVERSATION_FILTERS = ['open', 'mine', 'unheld', 'attention', 'closed'] as const;
```

Стало:

```ts
 * `unheld` (stage 10, part 57) — the open ones of the customers nobody holds who wait for a manager
 * (a lead in work or a conversation of a manager); `not_customers` (stage 10, part 106) — every
 * conversation of the contacts marked «Не клиент», who are in no `attention` and no `unheld`.
 */
export const CONVERSATION_FILTERS = [
  'open',
  'mine',
  'unheld',
  'attention',
  'closed',
  'not_customers',
] as const;
```

#### Правка `packages/contracts/src/conversations.ts`

Было:

```ts
  aiOff: z.boolean(),
  assignedManager: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  /** The customer's messages since a manager last read the conversation. */
```

Стало:

```ts
  aiOff: z.boolean(),
  /**
   * «Не клиент» of the customer (stage 10, part 106): its kind; null — a customer. The bot does not
   * answer and «Вернуть AI» is refused while it stands. Absent from an API before the part.
   */
  notCustomer: z.enum(NOT_CUSTOMER_KINDS).nullable().optional(),
  assignedManager: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  /** The customer's messages since a manager last read the conversation. */
```

#### Правка `packages/contracts/src/conversations.ts`

Было:

```ts
  aiOff: 'CONVERSATION_AI_OFF',
} as const;
```

Стало:

```ts
  aiOff: 'CONVERSATION_AI_OFF',
  /**
   * 409: the contact is marked «Не клиент» (stage 10, part 106): the conversation is not given back
   * to the AI until «Это клиент».
   */
  notCustomer: 'CONVERSATION_NOT_CUSTOMER',
} as const;
```

#### Правка `packages/contracts/src/customer-merge.ts`

Было:

```ts
  tagsAfter: z.number().int(),
  openDeals: MergeOpenDealsSchema.nullable(),
});
export type CustomerMergePreview = z.infer<typeof CustomerMergePreviewSchema>;
```

Стало:

```ts
  tagsAfter: z.number().int(),
  openDeals: MergeOpenDealsSchema.nullable(),
  /**
   * One of the two is marked «Не клиент» and the other is not (stage 10, part 106): the record that
   * stays is a customer, the mark goes. Absent from an API before the part.
   */
  notCustomerDropped: z.boolean().optional(),
});
export type CustomerMergePreview = z.infer<typeof CustomerMergePreviewSchema>;
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
        const aiOff = await this.#aiOff(
          tx,
          customerId,
          regular || (await this.#knownRegular(tx, message.channel, customerId)),
        );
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
```

Стало:

```ts
        const { aiOff, notCustomer } = await this.#aiOff(
          tx,
          customerId,
          regular || (await this.#knownRegular(tx, message.channel, customerId)),
        );
        // «AI отвечает на этом номере» (stage 10, part 54) or «AI отвечает в Instagram» (part 85)
        // off in «Каналы»: the same as for the customer, for the conversations of that number, or
        // of Instagram, alone.
        const channelOff = await inboundAiOff(tx, message.channel, message.account ?? 1);
        const { id: conversation, created } = await this.#conversationOf(
          tx,
          message,
          customerId,
          from,
          aiOff || notCustomer || channelOff !== null,
        );
        // The AI does not answer the customer (stage 10, part 20), nor a contact marked «Не клиент»
        // (part 106): a conversation of the AI goes to the managers — marked by the list now, or
        // meanwhile; no turn is set below.
        if (aiOff || notCustomer || channelOff !== null) {
          if (await handToManagers(tx, conversation, null)) {
            await addModeNote(
              tx,
              conversation,
              notCustomer
                ? { reason: 'not_customer', managerId: null }
                : aiOff
                  ? { reason: 'ai_off', managerId: null }
                  : { reason: channelOff! },
            );
          } else if (!aiOff && !notCustomer && created && from === 'customer') {
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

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
```

Стало:

```ts
  /**
   * Whether the AI does not answer the customer (`customers.ai_off`, stage 10, part 20), and
   * whether the customer is marked «Не клиент» (part 106). A number of `whatsapp.regularNumbers`
   * (`listed`) marks the customer first — at the first message, or at the next one after the
   * number was added; the mark a manager cleared comes back so while the number stays listed.
   */
  async #aiOff(
    tx: Tx,
    customerId: string,
    listed: boolean,
  ): Promise<{ aiOff: boolean; notCustomer: boolean }> {
    if (listed) {
      await tx
        .update(customers)
        .set({ aiOff: true, updatedAt: sql`now()` })
        .where(and(eq(customers.id, customerId), eq(customers.aiOff, false)));
    }
    const [row] = await tx
      .select({ aiOff: customers.aiOff, notCustomer: customers.notCustomer })
      .from(customers)
      .where(eq(customers.id, customerId));
    return {
      aiOff: row?.aiOff === true,
      notCustomer: row !== undefined && row.notCustomer !== null,
    };
  }
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
 * the managers; `channel_down` — Instagram's account is not connected, or must be connected again
 * (stage 10, part 29): nothing the AI wrote would reach the customer.
 */
export type SkipReason =
  | 'missing'
  | 'not_ai'
  | 'closed'
  | 'regular'
```

Стало:

```ts
 * the managers; `channel_down` — Instagram's account is not connected, or must be connected again
 * (stage 10, part 29): nothing the AI wrote would reach the customer; `not_customer` — the contact
 * is marked «Не клиент» (stage 10, part 106: meanwhile) — the conversation goes to the managers.
 */
export type SkipReason =
  | 'missing'
  | 'not_ai'
  | 'closed'
  | 'regular'
  | 'not_customer'
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
    // The AI does not answer the customer (stage 10, part 20), in any channel: marked meanwhile.
    const [customer] = await tx
      .select({ aiOff: customers.aiOff })
      .from(customers)
      .where(eq(customers.id, conversation.customerId));
    if (customer?.aiOff === true) return { kind: 'skip', reason: 'regular' };
```

Стало:

```ts
    // The AI does not answer the customer (stage 10, part 20), nor a contact marked «Не клиент»
    // (part 106), in any channel: marked meanwhile.
    const [customer] = await tx
      .select({ aiOff: customers.aiOff, notCustomer: customers.notCustomer })
      .from(customers)
      .where(eq(customers.id, conversation.customerId));
    if (customer !== undefined && customer.notCustomer !== null) {
      return { kind: 'skip', reason: 'not_customer' };
    }
    if (customer?.aiOff === true) return { kind: 'skip', reason: 'regular' };
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
    if (reason === 'regular' && (await handToManagers(tx, conversationId, null))) {
      await addModeNote(tx, conversationId, { reason: 'ai_off', managerId: null });
    }
```

Стало:

```ts
    if (reason === 'regular' && (await handToManagers(tx, conversationId, null))) {
      await addModeNote(tx, conversationId, { reason: 'ai_off', managerId: null });
    }
    // A contact marked «Не клиент» (stage 10, part 106): the same, with a note of its own.
    if (reason === 'not_customer' && (await handToManagers(tx, conversationId, null))) {
      await addModeNote(tx, conversationId, { reason: 'not_customer', managerId: null });
    }
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
  async #aiOff(tx: Tx, customerId: string): Promise<boolean> {
    const [row] = await tx
      .select({ aiOff: customers.aiOff })
      .from(customers)
      .where(eq(customers.id, customerId));
    return row?.aiOff === true;
  }
```

Стало:

```ts
  /**
   * Whether the AI does not answer the customer: «AI не отвечает этому клиенту» (stage 10, part
   * 20), or the contact is marked «Не клиент» (part 106).
   */
  async #aiOff(tx: Tx, customerId: string): Promise<boolean> {
    const [row] = await tx
      .select({ aiOff: customers.aiOff, notCustomer: customers.notCustomer })
      .from(customers)
      .where(eq(customers.id, customerId));
    return row !== undefined && (row.aiOff || row.notCustomer !== null);
  }
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
/**
 * What an action did: `missing` — no such conversation; `ai_off` — refused: the AI does not answer
 * the customer (`customers.ai_off`, stage 10, part 20).
 */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing' | 'ai_off';
```

Стало:

```ts
/**
 * What an action did: `missing` — no such conversation; `ai_off` — refused: the AI does not answer
 * the customer (`customers.ai_off`, stage 10, part 20); `not_customer` — refused: the contact is
 * marked «Не клиент» (stage 10, part 106).
 */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing' | 'ai_off' | 'not_customer';
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
/** Whether the AI does not answer the customer of the conversation (`customers.ai_off`). */
async function aiOffOf(tx: Tx, conversationId: string): Promise<boolean> {
  const [row] = await tx
    .select({ aiOff: customers.aiOff })
    .from(conversations)
    .innerJoin(customers, eq(customers.id, conversations.customerId))
    .where(eq(conversations.id, conversationId));
  // Or the AI does not answer on the number of the conversation (stage 10, part 54), or in
  // Instagram (part 85).
  return row?.aiOff === true || (await channelAiOff(tx, conversationId)) !== null;
}
```

Стало:

```ts
/**
 * Why the conversation is not given back to the AI: the contact is marked «Не клиент» (stage 10,
 * part 106), the AI does not answer the customer (`customers.ai_off`); null — it may be.
 */
async function aiRefusalOf(
  tx: Tx,
  conversationId: string,
): Promise<'not_customer' | 'ai_off' | null> {
  const [row] = await tx
    .select({ aiOff: customers.aiOff, notCustomer: customers.notCustomer })
    .from(conversations)
    .innerJoin(customers, eq(customers.id, conversations.customerId))
    .where(eq(conversations.id, conversationId));
  if (row !== undefined && row.notCustomer !== null) return 'not_customer';
  // Or the AI does not answer on the number of the conversation (stage 10, part 54), or in
  // Instagram (part 85).
  return row?.aiOff === true || (await channelAiOff(tx, conversationId)) !== null ? 'ai_off' : null;
}
```

#### Правка `apps/api/src/conversations/conversation-modes.ts`

Было:

```ts
        if (await aiOffOf(tx, conversationId)) return 'ai_off';
```

Стало:

```ts
        const refused = await aiRefusalOf(tx, conversationId);
        if (refused !== null) return refused;
```

#### Правка `apps/api/src/conversations/conversations.controller.ts`

Было:

```ts
  async #after(id: string, outcome: ModeOutcome): Promise<ConversationSummary> {
    if (outcome === 'ai_off') {
      throw new HttpException('The AI does not answer this customer', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.aiOff,
      });
    }
```

Стало:

```ts
  async #after(id: string, outcome: ModeOutcome): Promise<ConversationSummary> {
    if (outcome === 'ai_off') {
      throw new HttpException('The AI does not answer this customer', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.aiOff,
      });
    }
    if (outcome === 'not_customer') {
      throw new HttpException('The contact is marked as not a customer', HttpStatus.CONFLICT, {
        errorCode: ConversationsErrorCode.notCustomer,
      });
    }
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
import { and, asc, desc, eq, inArray, isNotNull, type SQL, sql } from 'drizzle-orm';
```

Стало:

```ts
import { and, asc, desc, eq, inArray, isNotNull, isNull, type SQL, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
  aiOff: customers.aiOff,
  mode: conversations.mode,
```

Стало:

```ts
  aiOff: customers.aiOff,
  notCustomer: customers.notCustomer,
  mode: conversations.mode,
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
      // As the queue: a mark of the AI in its own open conversation (stage 10, part 103).
      attention: and(
        isNotNull(conversations.attention),
        eq(conversations.mode, 'ai'),
        eq(conversations.status, 'open'),
      ),
      closed: eq(conversations.status, 'closed'),
    };
```

Стало:

```ts
      // As the queue: a mark of the AI in its own open conversation (stage 10, part 103), not of
      // a contact marked «Не клиент» (part 106).
      attention: and(
        isNotNull(conversations.attention),
        eq(conversations.mode, 'ai'),
        eq(conversations.status, 'open'),
        isNull(customers.notCustomer),
      ),
      closed: eq(conversations.status, 'closed'),
      // Every conversation of the contacts marked «Не клиент» (stage 10, part 106).
      not_customers: isNotNull(customers.notCustomer),
    };
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
        aiOff: row.aiOff,
        assignedManager:
```

Стало:

```ts
        aiOff: row.aiOff,
        notCustomer: row.notCustomer,
        assignedManager:
```

#### Правка `apps/api/src/conversations/conversations-reader.ts`

Было:

```ts
          row.mode === 'human' &&
          !row.aiOff &&
          listedNow &&
```

Стало:

```ts
          row.mode === 'human' &&
          !row.aiOff &&
          row.notCustomer === null &&
          listedNow &&
```

#### Правка `apps/api/src/customers/customer-merge-rules.ts`

Было:

```ts
import type { customers } from '../db/schema.js';
```

Стало:

```ts
import { NOT_CUSTOMER_WORDS } from '../conversations/system-notes.js';
import type { customers } from '../db/schema.js';
```

#### Правка `apps/api/src/customers/customer-merge-rules.ts`

Было:

```ts
  | 'city'
  | 'archivedAt'
>;
```

Стало:

```ts
  | 'city'
  | 'archivedAt'
  | 'notCustomer'
  | 'notCustomerNote'
  | 'notCustomerAt'
  | 'notCustomerBy'
>;
```

#### Правка `apps/api/src/customers/customer-merge-rules.ts`

Было:

```ts
/** The record that stays: what it has, then what the other has. */
export function mergedCustomerValues(survivor: MergeProfile, other: MergeProfile): MergedValues {
  const sameSource = survivor.source === null || survivor.source === other.source;
```

Стало:

```ts
/**
 * «Не клиент» of one record, the other a customer (stage 10, part 106): the record that stays is a
 * customer, the mark goes — a contact who is not a customer would get the other's open deal.
 */
export function notCustomerDropped(
  survivor: Pick<MergeProfile, 'notCustomer'>,
  other: Pick<MergeProfile, 'notCustomer'>,
): boolean {
  return (survivor.notCustomer === null) !== (other.notCustomer === null);
}

/** The record that stays: what it has, then what the other has. */
export function mergedCustomerValues(survivor: MergeProfile, other: MergeProfile): MergedValues {
  const sameSource = survivor.source === null || survivor.source === other.source;
  // «Не клиент» (stage 10, part 106): only when both were; then as the record that stays has it.
  const notCustomer = survivor.notCustomer !== null && other.notCustomer !== null;
```

#### Правка `apps/api/src/customers/customer-merge-rules.ts`

Было:

```ts
    archivedAt:
      survivor.archivedAt !== null && other.archivedAt !== null ? survivor.archivedAt : null,
  };
}
```

Стало:

```ts
    archivedAt:
      survivor.archivedAt !== null && other.archivedAt !== null ? survivor.archivedAt : null,
    notCustomer: notCustomer ? survivor.notCustomer : null,
    notCustomerNote: notCustomer ? survivor.notCustomerNote : null,
    notCustomerAt: notCustomer ? survivor.notCustomerAt : null,
    notCustomerBy: notCustomer ? survivor.notCustomerBy : null,
  };
}
```

#### Правка `apps/api/src/customers/customer-merge-rules.ts`

Было:

```ts
  if (differs(merged.city, other.city)) left.push(`город — ${cut(other.city)}`);
  return left.length === 0
```

Стало:

```ts
  if (differs(merged.city, other.city)) left.push(`город — ${cut(other.city)}`);
  // «Не клиент» of one record only (stage 10, part 106): the record that stays is a customer.
  const kind = survivor.notCustomer ?? other.notCustomer;
  if (notCustomerDropped(survivor, other) && kind !== null) {
    const whose = survivor.notCustomer === null ? 'у этой записи' : 'у другой записи';
    left.push(`отметка «Не клиент» (${NOT_CUSTOMER_WORDS[kind]}) — ${whose} её не было`);
  }
  return left.length === 0
```

#### Правка `apps/api/src/customers/customer-merge.ts`

Было:

```ts
import { setHolder } from './customer-holder.js';
```

Стало:

```ts
import { recordChanges } from './customer-changes.js';
import { setHolder } from './customer-holder.js';
```

#### Правка `apps/api/src/customers/customer-merge.ts`

Было:

```ts
    const merged = mergedCustomerValues(survivor, other);
```

Стало:

```ts
    const merged = mergedCustomerValues(survivor, other);
    // «Не клиент» of the record that stays goes, the other a customer (stage 10, part 106).
    if (survivor.notCustomer !== null && merged.notCustomer === null) {
      await recordChanges(tx, survivorId, managerId, [
        { field: 'notCustomer', before: survivor.notCustomer, after: null },
      ]);
    }
```

#### Правка `apps/api/src/customers/customer-merge-reader.ts`

Было:

```ts
import { keptDeal, mergeRefusal } from './customer-merge-rules.js';
```

Стало:

```ts
import { keptDeal, mergeRefusal, notCustomerDropped } from './customer-merge-rules.js';
```

#### Правка `apps/api/src/customers/customer-merge-reader.ts`

Было:

```ts
        tagsAfter: new Set([...survivor.side.tags, ...other.side.tags]).size,
```

Стало:

```ts
        tagsAfter: new Set([...survivor.side.tags, ...other.side.tags]).size,
        notCustomerDropped: notCustomerDropped(survivor.row, other.row),
```

#### Правка `apps/api/src/customers/customer-merge-reader.ts`

Было:

```ts
    return {
      side: {
        id: row.id,
```

Стало:

```ts
    return {
      row,
      side: {
        id: row.id,
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      attention: 'Ждут менеджера',
      closed: 'Закрытые',
    },
    empty: {
```

Стало:

```ts
      attention: 'Ждут менеджера',
      closed: 'Закрытые',
      // Stage 10, part 106: the contacts marked «Не клиент».
      not_customers: 'Не клиенты',
    },
    empty: {
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      attention: 'Ни один диалог не ждёт менеджера.',
      closed: 'Закрытых диалогов нет.',
    },
```

Стало:

```ts
      attention: 'Ни один диалог не ждёт менеджера.',
      closed: 'Закрытых диалогов нет.',
      not_customers: 'Контактов с отметкой «Не клиент» нет.',
    },
```

- [ ] **Step 4: Тесты проходят**

Run: модульные `src/customers/customer-merge-rules.spec.ts`; интеграционные `test/not-customer-bot.int-spec.ts`, `test/not-customer-dialogs.int-spec.ts`, `test/regular-customers.int-spec.ts`, `test/conversations-api.int-spec.ts`, `test/conversation-modes.int-spec.ts`, `test/conversations-store.int-spec.ts`, `test/outgoing-messages.int-spec.ts`, `test/ai-turns.int-spec.ts`, `test/customer-merge-api.int-spec.ts`, `test/instagram-ai-switch.int-spec.ts`, `test/two-whatsapp-numbers.int-spec.ts`, `test/not-customer-api.int-spec.ts`; контракты; типы трёх пакетов; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: the bot does not answer a contact marked «Не клиент», «Вернуть AI» refused; «Диалоги» - the kind in the summary, «Не клиенты», out of «Ждут менеджера»; a merge keeps the mark only when both had it (stage 10, part 106)`

### Task 6: Админка: «Не клиент…» и «Это клиент» в карточке и в шапке чата, бейдж вида, фильтр «Не клиенты», предупреждение объединения

**Files:**
- Create: `apps/admin/src/customers/not-customer.tsx`, `apps/admin/src/pages/not-customer.spec.tsx`
- Modify (тест): `apps/admin/src/pages/customer-merge.spec.tsx`
- Modify: `apps/admin/src/api/customers.ts`, `apps/admin/src/crm/customer-card.tsx`, `apps/admin/src/conversations/conversation-thread.tsx`, `apps/admin/src/conversations/conversation-badges.tsx`, `apps/admin/src/conversations/conversations-error.ts`, `apps/admin/src/deals/deals-error.ts`, `apps/admin/src/customers/merge-customers.tsx`, `apps/admin/src/pages/conversations-page.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/i18n/ru-deals.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/admin/src/pages/not-customer.spec.tsx`

```tsx
import { type CustomerCard, CustomerErrorCode, DealErrorCode } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../api/client.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { createI18n } from '../i18n/i18n.js';
import { deals } from '../i18n/ru-deals.js';
import {
  AT,
  calls,
  chooseInMenu,
  conversation,
  ID,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import { cardRoute, withCard } from '../test/crm.js';
import { CUSTOMER, customerCard } from '../test/customers.js';
import { renderAt } from '../test/deals.js';
import { renderApp } from '../test/render-app.js';

const MARK = `PUT /api/customers/${CUSTOMER}/not-customer`;
const UNMARK = `DELETE /api/customers/${CUSTOMER}/not-customer`;
const PLAIN = customerCard({ deals: [] });
const MARKED = customerCard({
  deals: [],
  notCustomer: {
    kind: 'partner',
    note: 'Трансферы из аэропорта',
    at: AT,
    by: { id: STAFF.id, name: 'Айпери' },
  },
});

/** The card of the test customer over the CRM; `card` — as the API gives it at each read. */
async function openCard(card: () => CustomerCard) {
  const api = signedIn(STAFF);
  withCard(api, { deal: null });
  api.on('GET', `/customers/${CUSTOMER}`, () => ({ status: 200, body: card() }));
  const view = renderAt(cardRoute());
  const panel = await screen.findByRole('dialog', { name: 'Клиент' });
  return { api, panel, user: view.user };
}

/** «Не клиент» (stage 10, part 106): the mark in the card of a customer and in the chat. */
describe('the mark «Не клиент»', () => {
  beforeAll(() => import('./crm-page.js'));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('marks a contact from the card: the kind and the words, then the card says so', async () => {
    let marked = false;
    const { api, panel, user } = await openCard(() => (marked ? MARKED : PLAIN));
    api.on('PUT', `/customers/${CUSTOMER}/not-customer`, () => {
      marked = true;
      return { status: 200, body: MARKED };
    });

    await user.click(await within(panel).findByRole('button', { name: 'Не клиент…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Отметить: не клиент' });
    const submit = within(dialog).getByRole('button', { name: 'Отметить' });
    expect(submit).toBeDisabled();
    await user.click(within(dialog).getByRole('radio', { name: 'Партнёр / поставщик' }));
    await user.type(
      within(dialog).getByRole('textbox', { name: /Комментарий/ }),
      '  Трансферы из аэропорта ',
    );
    await user.click(submit);

    await waitFor(() => expect(calls(api, MARK)).toHaveLength(1));
    expect(calls(api, MARK)[0]?.body).toEqual({ kind: 'partner', note: 'Трансферы из аэропорта' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Отметить: не клиент' })).not.toBeInTheDocument(),
    );
    expect(await within(panel).findByText('Не клиент: Партнёр / поставщик')).toBeInTheDocument();
    expect(within(panel).getByText('Трансферы из аэропорта')).toBeInTheDocument();
    expect(within(panel).getByText(/отметил\(а\) Айпери/)).toBeInTheDocument();
    expect(within(panel).getByText('Не клиент · Партнёр / поставщик')).toBeInTheDocument();
    // No deal and no lead for a contact who is not a customer.
    expect(within(panel).queryByRole('button', { name: 'Не клиент…' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Новая заявка' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Новая сделка' })).not.toBeInTheDocument();
  });

  it('says why a contact with a booking is not marked', async () => {
    const { api, panel, user } = await openCard(() => PLAIN);
    api.on('PUT', `/customers/${CUSTOMER}/not-customer`, {
      status: 409,
      body: { statusCode: 409, code: CustomerErrorCode.notCustomerBooked, message: 'Booked' },
    });

    await user.click(await within(panel).findByRole('button', { name: 'Не клиент…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Отметить: не клиент' });
    await user.click(within(dialog).getByRole('radio', { name: 'Спам' }));
    await user.click(within(dialog).getByRole('button', { name: 'Отметить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'У контакта бронь или оплата',
    );
    expect(calls(api, MARK)[0]?.body).toEqual({ kind: 'spam' });
  });

  it('takes the mark away with «Это клиент»', async () => {
    let marked = true;
    const { api, panel, user } = await openCard(() => (marked ? MARKED : PLAIN));
    api.on('DELETE', `/customers/${CUSTOMER}/not-customer`, () => {
      marked = false;
      return { status: 200, body: PLAIN };
    });

    await user.click(await within(panel).findByRole('button', { name: 'Это клиент' }));

    await waitFor(() => expect(calls(api, UNMARK)).toHaveLength(1));
    expect(await within(panel).findByRole('button', { name: 'Не клиент…' })).toBeInTheDocument();
    expect(within(panel).queryByText('Не клиент: Партнёр / поставщик')).not.toBeInTheDocument();
  });

  it('shows the kind in the chat, keeps «Вернуть AI» off and takes the mark away there', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation({ mode: 'human', notCustomer: 'spam' }), [message()]);
    api.on('DELETE', `/customers/${CUSTOMER}/not-customer`, { status: 200, body: PLAIN });
    const { user } = renderApp(`/conversations/${ID}`);

    expect(await screen.findByText('Не клиент · Спам')).toBeInTheDocument();
    expect(screen.getByText('Не клиент: Спам')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вернуть AI' })).toBeDisabled();
    expect(
      screen.getByText(/Контакт отмечен «Не клиент»: бот ему не отвечает/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Это клиент' }));
    await waitFor(() => expect(calls(api, UNMARK)).toHaveLength(1));
  });

  it('marks a contact from the menu of the chat', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation(), [message()]);
    api.on('PUT', `/customers/${CUSTOMER}/not-customer`, { status: 200, body: MARKED });
    const { user } = renderApp(`/conversations/${ID}`);

    await chooseInMenu(user, 'Не клиент…');
    const dialog = await screen.findByRole('dialog', { name: 'Отметить: не клиент' });
    await user.click(within(dialog).getByRole('radio', { name: 'Личный контакт' }));
    await user.click(within(dialog).getByRole('button', { name: 'Отметить' }));

    await waitFor(() => expect(calls(api, MARK)).toHaveLength(1));
    expect(calls(api, MARK)[0]?.body).toEqual({ kind: 'personal' });
  });

  it('lists the contacts marked «Не клиент» in «Диалоги» with their kind', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/conversations', {
      status: 200,
      body: { conversations: [conversation({ notCustomer: 'staff' })], nextBefore: null },
    });
    const { user } = renderApp('/conversations');

    expect(await screen.findByText('Не клиент · Сотрудник')).toBeInTheDocument();
    await user.click(screen.getByText('Не клиенты'));
    await waitFor(() =>
      expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe('?filter=not_customers'),
    );
  });

  it('says why a deal, a lead or a deal back in work is refused while the mark stands', () => {
    const i18n = createI18n();
    i18n.addResourceBundle('ru', 'deals', deals);
    const text = dealErrorMessage(
      new ApiRequestError(409, DealErrorCode.notCustomer, 'Not a customer'),
      i18n.getFixedT('ru', 'deals'),
      i18n.getFixedT('ru'),
    );
    expect(text).toBe(
      'Контакт отмечен «Не клиент»: сделку и заявку открыть нельзя. Сначала нажмите «Это клиент».',
    );
  });
});
```

#### Правка `apps/admin/src/pages/customer-merge.spec.tsx`

Было:

```tsx
  it('warns that the term of payment of a booked deal that closes may not move', async () => {
```

Стало:

```tsx
  it('warns that the mark «Не клиент» goes when only one of the two has it (stage 10, part 106)', async () => {
    const api = signedIn(MANAGER);
    withMerge(api, previewOf({ notCustomerDropped: true }));
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);

    expect(
      await within(dialog).findByText(
        'Отметка «Не клиент» будет снята: она есть только у одной из записей, а объединённая запись — клиент.',
      ),
    ).toBeInTheDocument();
  });

  it('warns that the term of payment of a booked deal that closes may not move', async () => {
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/admin exec vitest run src/pages/not-customer.spec.tsx src/pages/customer-merge.spec.tsx`.
Expected: FAIL — нет кнопки «Не клиент…», окна, плашки, бейджа, текста отказа сделки и предупреждения объединения; фильтр «Не клиенты» без бейджа вида.

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/api/customers.ts`

Было:

```ts
  type NoteUpdate,
  type DealNoteCreate,
  type DealNoteView,
  DealNoteViewSchema,
} from '@amin/contracts';
```

Стало:

```ts
  type NoteUpdate,
  type DealNoteCreate,
  type DealNoteView,
  DealNoteViewSchema,
  type NotCustomerMarkInput,
} from '@amin/contracts';
```

#### Правка `apps/admin/src/api/customers.ts`

Было:

```ts
export function addCustomerNote(id: string, body: DealNoteCreate): Promise<DealNoteView> {
```

Стало:

```ts
/** «Не клиент» (stage 10, part 106): answers with the card as it is after the mark. */
export function markNotCustomer(id: string, body: NotCustomerMarkInput): Promise<CustomerCard> {
  return apiRequest(`${customerPath(id)}/not-customer`, {
    method: 'PUT',
    body,
    schema: CustomerCardSchema,
  });
}

/** «Это клиент» (stage 10, part 106): the mark goes; answers with the card. */
export function unmarkNotCustomer(id: string): Promise<CustomerCard> {
  return apiRequest(`${customerPath(id)}/not-customer`, {
    method: 'DELETE',
    schema: CustomerCardSchema,
  });
}

export function addCustomerNote(id: string, body: DealNoteCreate): Promise<DealNoteView> {
```

#### Файл `apps/admin/src/customers/not-customer.tsx`

```tsx
import {
  type CustomerCard,
  CustomerErrorCode,
  DealErrorCode,
  NOT_CUSTOMER_KINDS,
  NOT_CUSTOMER_NOTE_MAX,
  type NotCustomerKind,
  type NotCustomerMarkInput,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Radio, Stack, Text, Textarea } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { markNotCustomer, unmarkNotCustomer } from '../api/customers.js';
import { errorMessage } from '../api/error-message.js';
import { CONVERSATIONS_KEY } from '../conversations/use-conversations.js';
import { customerCardKey, DEALS_KEY } from '../deals/deals-keys.js';
import { formatDateTime } from '../format.js';
import { UNHELD_KEY } from './responsible.js';

/*
 * «Не клиент» (stage 10, part 106; the owner: «Делай отметку»): a manager marks a contact of
 * «Диалоги» who is not a customer — in the card of the customer and in the head of the chat — and
 * takes the mark away («Это клиент»). The same window and the same line everywhere.
 */

/**
 * The mark and its removal: the card that comes back is kept, and every list is read again — the
 * contact leaves the CRM or comes back, the conversations have their notes, «Без ответственного»
 * changes.
 */
export function useNotCustomer(customerId: string) {
  const client = useQueryClient();
  const after = async (card: CustomerCard) => {
    client.setQueryData(customerCardKey(customerId), card);
    await Promise.all(
      [CONVERSATIONS_KEY, DEALS_KEY, UNHELD_KEY].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
  };
  const mark = useMutation({
    mutationFn: (body: NotCustomerMarkInput) => markNotCustomer(customerId, body),
    onSuccess: after,
  });
  const unmark = useMutation({
    mutationFn: () => unmarkNotCustomer(customerId),
    onSuccess: after,
  });
  return { mark, unmark };
}

/** The text of a refused mark: a booking or money, an erased customer. */
function notCustomerError(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, CustomerErrorCode.notCustomerBooked)) {
    return t('notCustomer.errors.booked');
  }
  if (isApiRequestError(error, DealErrorCode.customerErased)) return t('notCustomer.errors.erased');
  return errorMessage(error, t);
}

/** The window «Отметить: не клиент»: who the contact is, a few words, what will happen. */
export function NotCustomerDialog({
  customerId,
  onClose,
}: {
  customerId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { mark } = useNotCustomer(customerId);
  const [kind, setKind] = useState<NotCustomerKind | null>(null);
  const [note, setNote] = useState('');
  const words = note.trim();
  const tooLong = words.length > NOT_CUSTOMER_NOTE_MAX;
  return (
    <Modal opened onClose={onClose} title={t('notCustomer.title')} centered>
      <Stack
        component="form"
        gap="sm"
        onSubmit={(event) => {
          event.preventDefault();
          if (kind === null || tooLong) return;
          mark.mutate({ kind, ...(words === '' ? {} : { note: words }) }, { onSuccess: onClose });
        }}
      >
        <Text size="sm">{t('notCustomer.intro')}</Text>
        <Radio.Group
          label={t('notCustomer.kind')}
          value={kind ?? ''}
          onChange={(value) => setKind(NOT_CUSTOMER_KINDS.find((item) => item === value) ?? null)}
        >
          <Stack gap={8} mt={6}>
            {NOT_CUSTOMER_KINDS.map((value) => (
              <Radio key={value} value={value} label={t(`notCustomer.kinds.${value}`)} />
            ))}
          </Stack>
        </Radio.Group>
        <Textarea
          label={t('notCustomer.note')}
          description={t('notCustomer.noteHint')}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
          autosize
          minRows={2}
          error={tooLong ? t('notCustomer.noteTooLong', { max: NOT_CUSTOMER_NOTE_MAX }) : undefined}
        />
        <Text size="sm" c="dimmed">
          {t('notCustomer.deals')}
        </Text>
        {mark.error && (
          <Alert color="red" role="alert">
            {notCustomerError(mark.error, t)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t('notCustomer.cancel')}
          </Button>
          <Button type="submit" disabled={kind === null || tooLong} loading={mark.isPending}>
            {t('notCustomer.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * The mark as a line of the card or of the chat: the kind, the words, who marked and when (as far
 * as they are known: the chat knows the kind alone), and «Это клиент».
 */
export function NotCustomerNotice({
  customerId,
  kind,
  note = null,
  by = null,
  at = null,
}: {
  customerId: string;
  kind: NotCustomerKind;
  note?: string | null;
  by?: string | null;
  at?: string | null;
}) {
  const { t } = useTranslation();
  const { unmark } = useNotCustomer(customerId);
  const when =
    at === null
      ? ''
      : ` · ${
          by === null
            ? t('notCustomer.markedAt', { time: formatDateTime(at) })
            : t('notCustomer.markedBy', { name: by, time: formatDateTime(at) })
        }`;
  return (
    <Alert color="gray" variant="light" py={6} px="sm">
      <Group justify="space-between" wrap="wrap" gap="xs" align="center">
        <Stack gap={0} style={{ minWidth: 0, flex: '1 1 14rem' }}>
          <Text size="sm" fw={600}>
            {t('notCustomer.marked', { kind: t(`notCustomer.kinds.${kind}`) })}
          </Text>
          {note !== null && (
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
              {note}
            </Text>
          )}
          <Text size="xs" c="dimmed">
            {t('notCustomer.hint')}
            {when}
          </Text>
        </Stack>
        <Button
          size="xs"
          variant="default"
          loading={unmark.isPending}
          onClick={() => unmark.mutate()}
        >
          {t('notCustomer.back')}
        </Button>
      </Group>
      {unmark.error && (
        <Text size="sm" c="red" role="alert" mt={4}>
          {notCustomerError(unmark.error, t)}
        </Text>
      )}
    </Alert>
  );
}
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```tsx
  IconMessages,
  IconSearch,
} from '@tabler/icons-react';
```

Стало:

```tsx
  IconMessages,
  IconSearch,
  IconUserOff,
} from '@tabler/icons-react';
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```tsx
import { CustomerNotes } from '../customers/customer-sections.js';
```

Стало:

```tsx
import { CustomerNotes } from '../customers/customer-sections.js';
import { NotCustomerDialog, NotCustomerNotice } from '../customers/not-customer.js';
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```tsx
  const [merged, setMerged] = useState(false);
  const tabs = CARD_TABS.filter((item) => besideChat === undefined || item !== 'chat');
```

Стало:

```tsx
  const [merged, setMerged] = useState(false);
  // «Не клиент» (stage 10, part 106): its window.
  const [marking, setMarking] = useState(false);
  const tabs = CARD_TABS.filter((item) => besideChat === undefined || item !== 'chat');
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```tsx
  const openDeal = card.deals.find((item) => item.closedAt === null) ?? null;
  const latestChat = card.conversations[0];
```

Стало:

```tsx
  const openDeal = card.deals.find((item) => item.closedAt === null) ?? null;
  const latestChat = card.conversations[0];
  // «Не клиент» (stage 10, part 106): no deal and no lead for such a contact.
  const mark = card.notCustomer ?? null;
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```tsx
                {card.archivedAt !== null && (
                  <Badge size="sm" color="yellow" variant="light">
                    {t('crm.archived')}
                  </Badge>
                )}
```

Стало:

```tsx
                {card.archivedAt !== null && (
                  <Badge size="sm" color="yellow" variant="light">
                    {t('crm.archived')}
                  </Badge>
                )}
                {mark !== null && (
                  <Badge size="sm" color="gray" variant="filled">
                    {common('notCustomer.badge', {
                      kind: common(`notCustomer.kinds.${mark.kind}`),
                    })}
                  </Badge>
                )}
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```tsx
        {erased && <Alert color="gray">{t('customer.erased')}</Alert>}
```

Стало:

```tsx
        {erased && <Alert color="gray">{t('customer.erased')}</Alert>}
        {!erased && mark !== null && (
          <NotCustomerNotice
            customerId={card.customer.id}
            kind={mark.kind}
            note={mark.note}
            by={mark.by?.name ?? null}
            at={mark.at}
          />
        )}
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```tsx
            <Button
              size="xs"
              variant="light"
              leftSection={<IconFileText size={14} aria-hidden />}
              onClick={() => setCreatingLead(true)}
            >
              {t('crm.card.newLead')}
            </Button>
```

Стало:

```tsx
            {mark === null && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconFileText size={14} aria-hidden />}
                onClick={() => setCreatingLead(true)}
              >
                {t('crm.card.newLead')}
              </Button>
            )}
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```tsx
            {openDeal === null && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconBriefcase size={14} aria-hidden />}
```

Стало:

```tsx
            {openDeal === null && mark === null && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconBriefcase size={14} aria-hidden />}
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```tsx
                {t('crm.card.openChat')}
              </Button>
            )}
          </Group>
        )}
```

Стало:

```tsx
                {t('crm.card.openChat')}
              </Button>
            )}
            {mark === null && (
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                leftSection={<IconUserOff size={14} aria-hidden />}
                onClick={() => setMarking(true)}
              >
                {common('notCustomer.open')}
              </Button>
            )}
          </Group>
        )}
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```tsx
            onMerged={() => setMerged(true)}
          />
        </Suspense>
      )}
    </Box>
```

Стало:

```tsx
            onMerged={() => setMerged(true)}
          />
        </Suspense>
      )}
      {marking && (
        <NotCustomerDialog customerId={card.customer.id} onClose={() => setMarking(false)} />
      )}
    </Box>
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
  IconTrash,
  IconUser,
} from '@tabler/icons-react';
```

Стало:

```tsx
  IconTrash,
  IconUser,
  IconUserOff,
} from '@tabler/icons-react';
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
import { Responsible } from '../customers/responsible.js';
```

Стало:

```tsx
import { NotCustomerDialog, NotCustomerNotice } from '../customers/not-customer.js';
import { Responsible } from '../customers/responsible.js';
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
/** The dialogs the menu «⋯» opens. */
type Dialog = 'shown' | 'name' | 'erase';
```

Стало:

```tsx
/** The dialogs the menu «⋯» opens; `notCustomer` — «Не клиент» (stage 10, part 106). */
type Dialog = 'shown' | 'name' | 'erase' | 'notCustomer';
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
/**
 * What the line under «Вернуть AI» says: the AI does not answer the customer (stage 10, part 20),
 * or whether it answers at once (part 14).
 */
function returnHintOf(conversation: ConversationSummary): 'aiOff' | 'now' | 'later' {
  if (conversation.aiOff) return 'aiOff';
```

Стало:

```tsx
/**
 * What the line under «Вернуть AI» says: the contact is marked «Не клиент» (stage 10, part 106),
 * the AI does not answer the customer (part 20), or whether it answers at once (part 14).
 */
function returnHintOf(
  conversation: ConversationSummary,
): 'notCustomer' | 'aiOff' | 'now' | 'later' {
  if ((conversation.notCustomer ?? null) !== null) return 'notCustomer';
  if (conversation.aiOff) return 'aiOff';
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
  const attentionKey =
    current.attention === null ? null : `${current.attention}:${current.attentionAt ?? ''}`;
```

Стало:

```tsx
  const attentionKey =
    current.attention === null ? null : `${current.attention}:${current.attentionAt ?? ''}`;
  // «Не клиент» (stage 10, part 106): the kind; null — a customer.
  const notCustomer = current.notCustomer ?? null;
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
            onClick={() => setDialog('name')}
          >
            {t('conversations.customer.name.edit')}
          </Menu.Item>
        )}
```

Стало:

```tsx
            onClick={() => setDialog('name')}
          >
            {t('conversations.customer.name.edit')}
          </Menu.Item>
        )}
        {!erased && notCustomer === null && (
          <Menu.Item
            leftSection={<IconUserOff size={16} aria-hidden />}
            onClick={() => setDialog('notCustomer')}
          >
            {t('notCustomer.open')}
          </Menu.Item>
        )}
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
                disabled={name === 'return-to-ai' && current.aiOff}
```

Стало:

```tsx
                disabled={name === 'return-to-ai' && (current.aiOff || notCustomer !== null)}
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
              holder={current.assignedManager}
              compact={compact}
            />
          </Box>
        )}
```

Стало:

```tsx
              holder={current.assignedManager}
              compact={compact}
            />
          </Box>
        )}
        {/* The card beside or around the chat says it itself: the page of the chat alone. */}
        {!erased && !compact && notCustomer !== null && (
          <Box mb={6}>
            <NotCustomerNotice customerId={current.customer.id} kind={notCustomer} />
          </Box>
        )}
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```tsx
          customerId={current.customer.id}
        />
      )}
    </Box>
  );
}
```

Стало:

```tsx
          customerId={current.customer.id}
        />
      )}
      {dialog === 'notCustomer' && (
        <NotCustomerDialog customerId={current.customer.id} onClose={() => setDialog(undefined)} />
      )}
    </Box>
  );
}
```

#### Правка `apps/admin/src/conversations/conversation-badges.tsx`

Было:

```tsx
      {conversation.aiOff && (
        <Badge variant="outline" color="teal">
          {t('conversations.regular')}
        </Badge>
      )}
```

Стало:

```tsx
      {conversation.aiOff && (
        <Badge variant="outline" color="teal">
          {t('conversations.regular')}
        </Badge>
      )}
      {/* «Не клиент» with its kind (stage 10, part 106): grey, in the list and the chat. */}
      {conversation.notCustomer != null && (
        <Badge variant="filled" color="gray">
          {t('notCustomer.badge', { kind: t(`notCustomer.kinds.${conversation.notCustomer}`) })}
        </Badge>
      )}
```

#### Правка `apps/admin/src/conversations/conversations-error.ts`

Было:

```ts
  if (isApiRequestError(error, ConversationsErrorCode.aiOff)) {
    return t('conversations.errors.aiOff');
  }
```

Стало:

```ts
  if (isApiRequestError(error, ConversationsErrorCode.aiOff)) {
    return t('conversations.errors.aiOff');
  }
  if (isApiRequestError(error, ConversationsErrorCode.notCustomer)) {
    return t('conversations.errors.notCustomer');
  }
```

#### Правка `apps/admin/src/deals/deals-error.ts`

Было:

```ts
  'noteForbidden',
  'merged',
] as const satisfies readonly (keyof typeof DealErrorCode)[];
```

Стало:

```ts
  'noteForbidden',
  'merged',
  'notCustomer',
] as const satisfies readonly (keyof typeof DealErrorCode)[];
```

#### Правка `apps/admin/src/customers/merge-customers.tsx`

Было:

```tsx
            {openDeals !== null && BOOKED_ON.includes(openDeals.closedStage) && (
              <List.Item>
                {t('customer.merge.closedBooked', {
                  closed: t(`stages.${openDeals.closedStage}`),
                })}
              </List.Item>
            )}
```

Стало:

```tsx
            {openDeals !== null && BOOKED_ON.includes(openDeals.closedStage) && (
              <List.Item>
                {t('customer.merge.closedBooked', {
                  closed: t(`stages.${openDeals.closedStage}`),
                })}
              </List.Item>
            )}
            {preview.notCustomerDropped === true && (
              <List.Item>{t('customer.merge.notCustomerDropped')}</List.Item>
            )}
```

#### Правка `apps/admin/src/pages/conversations-page.tsx`

Было:

```tsx
        <SegmentedControl
          aria-label={t('conversations.filter')}
          value={filter}
          onChange={(value) =>
            write((next) => {
              if (value === 'open') next.delete('filter');
              else next.set('filter', value);
            })
          }
          data={CONVERSATION_FILTERS.map((value) => ({
            value,
            label: t(`conversations.filters.${value}`),
          }))}
        />
```

Стало:

```tsx
        {/* Six lists (stage 10, part 106: «Не клиенты»): on a phone the row scrolls sideways. */}
        <Box style={{ maxWidth: '100%', overflowX: 'auto' }}>
          <SegmentedControl
            aria-label={t('conversations.filter')}
            value={filter}
            onChange={(value) =>
              write((next) => {
                if (value === 'open') next.delete('filter');
                else next.set('filter', value);
              })
            }
            data={CONVERSATION_FILTERS.map((value) => ({
              value,
              label: t(`conversations.filters.${value}`),
            }))}
          />
        </Box>
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      spam: 'Спам',
      other: 'Другое',
    },
  },
  conversations: {
```

Стало:

```ts
      spam: 'Спам',
      other: 'Другое',
    },
    badge: 'Не клиент · {{kind}}',
    open: 'Не клиент…',
    title: 'Отметить: не клиент',
    intro:
      'Для партнёров, сотрудников, личных контактов и спама. Контакт пропадёт из CRM, «Нужно действие» и «Аналитики» — и за прошлое время тоже. Бот перестанет ему отвечать, новые сделки не откроются. Переписка останется в «Диалогах» (фильтр «Не клиенты»), писать ему можно.',
    kind: 'Кто это',
    note: 'Комментарий',
    noteHint: 'Необязательно. Например: «водитель трансфера».',
    noteTooLong: 'Не длиннее {{max}} знаков',
    deals:
      'Открытая сделка закроется без причины отказа и не попадёт в «Почему отказались». Заявки «Новая» и «В работе» отменятся. С бронью или оплатой отметить нельзя.',
    submit: 'Отметить',
    cancel: 'Отмена',
    marked: 'Не клиент: {{kind}}',
    hint: 'Не в CRM и «Аналитике», бот не отвечает',
    markedBy: 'отметил(а) {{name}} {{time}}',
    markedAt: 'отмечено {{time}}',
    back: 'Это клиент',
    errors: {
      booked:
        'У контакта бронь или оплата — отметить «Не клиент» нельзя. Сначала закройте сделку или отмените бронь.',
      erased: 'Данные клиента удалены: отметку изменить нельзя.',
    },
  },
  conversations: {
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        aiOff: 'AI не отвечает этому клиенту: снимите отметку в карточке клиента',
      },
```

Стало:

```ts
        aiOff: 'AI не отвечает этому клиенту: снимите отметку в карточке клиента',
        // Stage 10, part 106.
        notCustomer:
          'Контакт отмечен «Не клиент»: бот ему не отвечает. Чтобы вернуть AI, сначала нажмите «Это клиент».',
      },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      replyTarget:
        'На это сообщение нельзя ответить цитатой: оно ещё не отправлено. Отправьте ответ без цитаты.',
    },
```

Стало:

```ts
      replyTarget:
        'На это сообщение нельзя ответить цитатой: оно ещё не отправлено. Отправьте ответ без цитаты.',
      notCustomer: 'Вернуть AI нельзя: контакт отмечен «Не клиент». Сначала нажмите «Это клиент».',
    },
```

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
      merged: 'Сделка закрыта при объединении клиентов: её заявки перешли к другой сделке',
    },
```

Стало:

```ts
      merged: 'Сделка закрыта при объединении клиентов: её заявки перешли к другой сделке',
      notCustomer:
        'Контакт отмечен «Не клиент»: сделку и заявку открыть нельзя. Сначала нажмите «Это клиент».',
    },
```

#### Правка `apps/admin/src/i18n/ru-deals.ts`

Было:

```ts
      closedBooked:
        'Закрываемая сделка уже на стадии «{{closed}}»: её срок оплаты и напоминание о нём не перейдут, если оставшаяся сделка не на «Брони».',
```

Стало:

```ts
      closedBooked:
        'Закрываемая сделка уже на стадии «{{closed}}»: её срок оплаты и напоминание о нём не перейдут, если оставшаяся сделка не на «Брони».',
      // Stage 10, part 106: CustomerMergePreview.notCustomerDropped.
      notCustomerDropped:
        'Отметка «Не клиент» будет снята: она есть только у одной из записей, а объединённая запись — клиент.',
```

- [ ] **Step 4: Тесты проходят**

Run: `pnpm --filter @amin/admin exec vitest run` (все тесты админки); типы админки; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: «Не клиент…» and «Это клиент» in the card of a customer and in the head of the chat, the grey kind in «Диалоги», «Не клиенты», the warning of a merge (stage 10, part 106)`

### Task 7: Документы

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`
- Create: `docs/superpowers/plans/2026-11-17-stage-10/106-not-a-customer.md` (этот план с выводами применения)

- [ ] **Step 1: Запись в README этапа**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
граница поисков — по Бишкеку. | `claude/determined-mendel-z48lat` |

## Итоги частей
```

Стало:

```markdown
граница поисков — по Бишкеку. | `claude/determined-mendel-z48lat` |
| 106 | `106-not-a-customer.md` | Владелец 2026-12-15: «среди диалогов есть контакты которые не клиенты. как их убирать из crm? а то он портит данные там и в аналитике», затем «Делай отметку». Отметка **«Не клиент»** у клиента (миграция **0132** `0132_not_customer`: `customers.not_customer` — вид `partner`/`staff`/`personal`/`spam`/`other`, `not_customer_note` до 200 знаков, `not_customer_at`, `not_customer_by`; служебная причина сделки `not_customer`; поле истории `notCustomer`): `PUT`/`DELETE /customers/:id/not-customer` (менеджер и администратор) — открытая сделка закрывается `not_customer` (заявки «Новая», «В работе» отменяются), бронь или оплата — отказ `CUSTOMER_NOT_CUSTOMER_BOOKED`; диалоги AI уходят менеджерам с заметкой. Контакт вне CRM: все источники «Нужно действие» и счётчики, вкладки и стадии, «Без ответственного», `GET /customers`, `GET /deals`, `deal.sweep` (сделки и привязки заявок нет); «Аналитика» не считает его за всё время (`LIVE`), сделка, закрытая отметкой, — не обращение (`REAL_DEAL`). Бот: ход пропускается (`not_customer`), ответ AI не уходит, новый диалог — менеджеров, «Вернуть AI» — `CONVERSATION_NOT_CUSTOMER`; ручные сделка, заявка, «Вернуть в работу» — `DEAL_NOT_CUSTOMER`. «Диалоги»: серый бейдж «Не клиент · вид», фильтр «Не клиенты», вне «Ждут менеджера». «Это клиент» снимает отметку, закрытые сделки не переоткрываются. Объединение: отметка остаётся, только если она у обеих записей (предупреждение в окне, заметка, история). Админка: «Не клиент…» в карточке и в меню «⋯» чата, плашка с «Это клиент». Вид: данные клиентов, миграция — шаг 1 → шаг 4 | `claude/determined-mendel-z48lat` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
| Часть 105 | Ожидание, начатое более чем за 7 дней до периода, считается от сообщения внутри периода | Наблюдение |
```

Стало:

```markdown
| Часть 105 | Ожидание, начатое более чем за 7 дней до периода, считается от сообщения внутри периода | Наблюдение |
| Часть 106 | Заявка без сделки (бот создал её за минуту до отметки, `deal.sweep` ещё не привязал) у отмеченного остаётся «Новой» и ждёт «Это клиент» — после снятия отметки `deal.sweep` откроет по ней сделку | Наблюдение |
| Часть 106 | Счётчик непрочитанных «Диалогов» в меню считает и переписку отмеченных (это переписка, не CRM) | Если мешает — не считать их в `unread()` |
| Часть 106 | После «Это клиент» диалоги остаются у менеджеров: бот снова ответит, только когда менеджер нажмёт «Вернуть AI» | Решение автора; владелец может попросить возвращать AI сам |
| Часть 106 | На широком экране страницы чата плашка «Не клиент» видна и под шапкой чата, и в карточке рядом | Мелочь, если заметят |
| Часть 106 | Живой проверки нет: после выкладки отметить тестовый контакт, написать с него — бот молчит, сделки нет, в «Нужно действие» и «Аналитике» его нет; снять отметку | Координатор после выкладки |
```

- [ ] **Step 2: Выводы применения** — раздел «Выводы применения» ниже.
- [ ] **Step 3: Коммит** `docs: stage 10, part 106 - «Не клиент»: out of the CRM, the queue and «Аналитика» for all time, the bot silent, «Это клиент» (migration 0132)`

## Выводы применения

Применено один раз к `claude/determined-mendel-z48lat` от `main` `d8415bdc`, по задаче на коммит: задача 1 — `807355dd`, 2 — `aa00714a`, 3 — `717ee2c2`, 4 — `93d820f1`, 5 — `b65153e0`, 6 — `62c406c2`, 7 — коммит документов. Интеграционные — на временном PostgreSQL 16 (`/tmp/pg106`, порт 55506, стаб `uuidv7()`; `RETURNING old.mode` на время прогонов местно заменялся подзапросом — в коммиты не попал, `git diff` по `conversation-modes.ts` чист).

- **Задача 1.** Падали: контракты — `Cannot find module './not-customer.js'`, `DEAL_SERVICE_LOST_REASONS` без `not_customer` (`1 failed | 2 passed`); миграция — 5 из 5: `{ applied: 0 }` вместо `{ applied: 1 }`, `42703` (нет столбца), `23514` (`deals_lost_reason_check`), `No migration 0132_not_customer`, `NOT_CUSTOMER_KINDS is not iterable`. После кода: контракты (3 файла) — `Tests 19 passed`; интеграционные 13 файлов (миграция, все счётчики, `deals-tables`, `customer-profile`, `schema`) — `Test Files 13 passed`, `Tests 177 passed`. `drizzle-kit generate` в копии папки выдал ровно операторы файла 0132 (без `IF NOT EXISTS`); снимок `0132_snapshot.json` (`id` `e238431b-596b-449d-bd3a-2027149c25d0`, `prevId` — снимок 0131); повторный `generate` в свежей копии — «No schema changes, nothing to migrate»; `drizzle-kit check` — «Everything's fine». Команда снимка в плане поправлена при применении (drizzle-kit берёт `out` относительно папки запуска; из копии убирается сам файл 0132). Prettier перенёс импорт в `not-customer.spec.ts` (блок плана синхронизирован).
- **Задача 2, исправление проверки (заявки без сделки).** Тест «cancels the living leads no deal holds yet» падал: `expected 'new' to be 'cancelled'` (`status`), после кода отметки — `expected [ { stage: 'lead' } ] to deeply equal []`: шаг 1 `deal.sweep` брал и отменённую заявку без сделки и открывал сделку «Заявка»; после `l.status <> 'cancelled'` в `leadsWithoutDeal` — `Tests 13 passed (13)` (`not-customer-api`), вместе с `customer-merge-api`, `deal-sweep*`, `deals*` — без новых падений (`not-customer-bot` падает и без правки: `old.mode` на PostgreSQL 16).
- **Задача 2.** Падали 12 из 12: маршрута нет (`404` вместо `200`/`409`/`401`), карточка без `notCustomer` (ZodError), `DEAL_OPEN_EXISTS` вместо `DEAL_NOT_CUSTOMER`. После кода — `Tests 12 passed`. Соседние файлы: `customers-api` проверяет полный список ключей карточки — в план добавлена правка этого теста (`notCustomer`, у клиента `null`), затем `34 passed`; остальные 9 (`customer-profile`, `deals-manual`, `leads-manual`, `deal-changes-api`, `customer-erase-api`, `system-notes`, `today`, `regular-customers`, `lead-deal-links`) прошли. Prettier: импорт в `not-customers.ts`, строка в тесте (синхронизировано).
- **Задача 3.** До отметки все девять клиентов (по одному на источник очереди) — в очереди, во вкладке «Нужно действие» и в списке; после отметки падали 3 из 3: `expected 9 to be +0` (очередь), «Завершённые» `expected true to be false`, `deal.sweep` открыл сделку отмеченному. После кода: 12 файлов (`not-customer-crm`, `today`, `today-ai-idle`, `today-speed`, `crm-api`, `customer-holder`, `customers-api`, `deals-api`, `deals-speed`, `deal-sweep`, `deal-sweep-speed`, `not-customer-api`) — `Tests 245 passed`. Линтер: `response.json() as unknown` → `response.json<unknown>()` (и в плане).
- **Задача 4.** Падали 7 из 10 тестов «Аналитики»: брони 3→4, новые клиенты 4→5, WhatsApp 2→3, обращения 3→6, заявки 3→6, оплаты 2→3, воронка, бот `{ count: 4, medianSeconds: 45 }` вместо `{ count: 3, medianSeconds: 60 }`, по менеджеру, спрос, списки `[ 'I', 'N', 'A' ]` вместо `[ 'I', 'A' ]`. После кода `analytics-api` + `analytics-speed` — `Tests 11 passed`.
- **Задача 5.** Падали: правила объединения `2 failed | 22 passed`; бот и «Диалоги» `7 failed | 1 passed` (новое сообщение не уводит диалог AI к менеджерам, ход отмеченного не пропускается с причиной `not_customer`, ответ AI `queued` вместо `not-ai`, «Вернуть AI» `changed` вместо `not_customer`, «Ждут менеджера» включает отмеченного, `return-to-ai` `200` вместо `409`, превью без `notCustomerDropped`). Сразу прошёл первый тест бота — отметку менеджером делает код задачи 2, а в диалоге менеджеров ход и так не ставится (тест — защита от регресса). После кода: `24 passed`, `8 passed`; соседние 14 файлов — `conversations-api` сравнивает сводку целиком: в план добавлена правка теста (`notCustomer: null`), затем `17 passed`; остальные 13 (`regular-customers`, `conversation-modes`, `conversations-store`, `outgoing-messages`, `ai-turns`, `customer-merge-api`, `customer-merge-log`, `instagram-ai-switch`, `two-whatsapp-numbers`, `conversation-attention`, `system-notes`, `today`, `not-customer-api`) прошли; контракты — `Test Files 43 passed`, `Tests 529 passed`. Prettier собрал в одну строку возврат `aiRefusalOf` (план поправлен).
- **Задача 6.** Падали `8 failed | 11 passed`: нет кнопки «Не клиент…», «Это клиент», пункта меню, бейджа «Не клиент · Спам»/«· Сотрудник», текста отказа сделки («Что-то пошло не так…»), предупреждения объединения. После кода два теста карточки ещё падали — кнопка искалась до загрузки карточки: `getByRole` → `findByRole` (и в плане); затем `19 passed`; все тесты админки — `Test Files 115 passed`, `Tests 1010 passed`.
- **Скорость.** `today-speed` с `TODAY_MEASURE` (медиана трёх, до → после): «мои и ничьи» 61.6 → 58.5 мс, «все» 46.8 → 51.0, «AI включён, список» 77.9 → 56.0, AI молчит 22.5 → 18.3, «передан» 23.4 → 16.9, «застряли» 28.2 → 29.6, оплаты 12.8 → 12.9. `analytics-speed` с `ANALYTICS_MEASURE` (1 000 000 сообщений; до — `analytics-sql.ts` из `d8415bdc`): месяц 748.7 → 835.8 мс, квартал 1170.9 → 999.0, год 3401.1 → 3143.7, список оплат 25.1 → 26.0, список передач 52.7 → 65.9 — в пределах разброса прогонов; `deals-speed`, `deal-sweep-speed` прошли.
- **Весь интеграционный набор** на PostgreSQL 16: `Test Files 3 failed | 260 passed (263)`, `Tests 4 failed | 2586 passed (2590)`, 891 с. Падения не этой части и известны: `ai-tables` (`23503` вместо `23001` — PostgreSQL 18), `search-retention-race` (2, удаление предложений под заявкой — то же различие), `ai-usage-api` (порядок моделей по тексту в локали этого кластера). Полный прогон на PostgreSQL 18 — CI.
- **Конец части:** `pnpm typecheck` — exit 0; `pnpm lint` — exit 0; `pnpm format:check` — exit 0; `pnpm test:unit` — `Test Files 507 passed (507)`, `Tests 5125 passed | 1 skipped (5126)`; `pnpm build` — exit 0; `bash scripts/e2e-smoke.sh` (временный PostgreSQL 16) — `migrate: "applied":123`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 5 passed`, `web exit: 0`, `error lines: 0`. Сверка плана с кодом (`check-plan.mjs`) — расходится только блок «Стало» `ru.ts` задачи 1: задача 6 вставила тексты внутрь того же раздела `notCustomer` (итог — правка задачи 6).

## Что не проверено

- Живой сервер и настоящие каналы: отметка, новое сообщение отмеченного в WhatsApp/Instagram, тишина бота — только тестами.
- Вид на телефоне глазами (снимков собранной админки нет): кнопки карточки переносятся (`Group wrap`), плашка — `Group wrap`, ряд фильтров «Диалогов» прокручивается вбок.
- Миграция на PostgreSQL 18 и на копии живой базы: ограничения проверяются по всем строкам `deals` и `customers` (одна транзакция миграций, таблицы небольшие).

## После выкладки (менеджеру)

1. Пройти «Диалоги» и отметить «Не клиент…» (меню «⋯» в шапке чата или кнопка в карточке клиента) партнёров, поставщиков, сотрудников, личные контакты и спам — с видом и, если нужно, комментарием. Их открытые сделки закроются сами; если отметка отказала из-за брони или оплаты — сначала закрыть сделку или отменить бронь.
2. Найти отмеченных — фильтр «Не клиенты» в «Диалогах». Ошибся — «Это клиент» в той же плашке; бот снова ответит после «Вернуть AI».
3. «Аналитика» пересчитает прошлые периоды без отмеченных сразу (данные за всё время).
