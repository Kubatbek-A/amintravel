# Этап 10, часть 107 — «Календарь»: отметки «подумаю», «напишу позже», «молчит»; бот ставит отметку, пишет менеджер

> Порядок — `docs/superpowers/PROCESS.md`. Вид части (решает координатор; автор предлагает): **миграция, перенос данных (напоминания сделок), доступ к действиям, поведение бота** — шаг 1 → шаг 4 (итоговая проверка) → одно исправление → слияние.

**Источник.** Владелец 2026-12-15: «что у нас происходит с клиентами которые говорят я подумаю, или перестают отвечать или которые говорят напишу позже или через три дня и т.д.? мне бы добавить календарь очень удобный чтобы отслеживать это все очень удобно. с фильтрами и т.д.». На вопрос «кто в назначенный день пишет клиенту» — «Пишет менеджер»: бот первым клиенту не пишет — ни в назначенный день, ни когда-либо. Дополнение: «также чтобы менеджер мог тоже сам это добавлять и управлять всем этим и т.д.». Где находится — отдельный пункт «Календарь» в «Работе» сразу после «Клиенты», `/calendar`, со счётчиком «сегодня + просрочено»; плюс «Отметка» в карточке клиента, шапке чата и строке «Нужно действие». Анализ старых диалогов не нужен (владелец отказался): отметки — с выкладки, плюс перенос существующих напоминаний сделок.

**Откуда код.** Текст написан сразу с полным кодом по `main` `f1b3a966` (последняя часть в `main` — 106); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `f1b3a966`), задача за задачей скриптом частей 73–106 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`: блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было», иначе ошибка), коммит на задачу; механические правки (счётчики миграций, места инструментов) — скриптами в тексте задач, удаления файлов — `git rm`. Снимок drizzle — командой из плана (`drizzle-kit generate` в копии папки миграций).

## Что выяснено (код `main` `f1b3a966`)

- **«Подумаю»** — правило бота (`prompt-additions.ts`, п. 9 «Как продавать»): не дожимать, предложить помощь одной строкой, оставить думать; отметки нет. **«Напишу позже / через 3 дня»** — ничего. **Молчит** — только «Застряли» (`deal-stuck.source.ts`, `crm.stuckDaysEarly` 5 / `crm.stuckDaysLate` 2 дня без движения) и «Молчит — закрыть» части 103 (закрывает сделку с причиной `silent`).
- **Напоминание сделки** (часть 46): `deals.reminder_on` (день Бишкека) + `reminder_text` (до 200), одно на сделку, ставится `PATCH /deals/:id` (`reminder`), в «Нужно действие» — источник `ReminderSource` (`kind: 'reminder'`, с его дня до «Готово»), на чужом деле той же сделки — поле `reminder` (`TodayRow.reminderOn/Text` из обоих запросов `today-rows.ts`, `REMINDER_DUE`); в админке — блок «Напоминание» на вкладке «Детали» карточки (`deal-reminder.tsx`), кнопка «Напоминание» среди действий карточки, строка «Напоминание: … [Готово]» в очереди (`crm-list.tsx`, `PATCH reminder: null`). Удаление данных клиента стирает текст напоминания (`customer-erasure.ts`).
- **Очередь** (`today-reader.ts`): источники → одно дело на сделку (`oneForEachDeal`, старшинство `TODAY_SENIORITY`, младшие `ALSO_KINDS` = напоминание и оплата едут на старшем деле, `withJunior`), счётчики; CRM (`crm-reader.ts`) — одно дело на клиента. Область — `inAudience` (свои, ничьи и отключённых менеджеров / все). Клиенты «Не клиент» (часть 106), в архиве и удалённые в очереди не бывают (оба запроса).
- **Бот** (`ai-tools.ts`): инструменты — `ToolSpec` в фиксированном порядке (новый — последним: кэш промпта сбрасывается один раз; тесты прежних частей проверяют места с конца), строгая схема (каждое поле обязательно, необязательное — `.nullable()`); то, что бот пишет в базу, — через `AiLeads` (`noteForManager`, `keepPhone` — необязательные методы: у тестового чата и `ai-eval` их нет, ничего не пишется). Правила, которые действуют всегда, — `AI_RULES` (`ai-context.ts`; тест длины в `prompt-additions.spec.ts`). Повтор вызовов в одном проходе — `NOT_REPEATED`.
- **Живые обновления**: триггер `notify_customer_change()` (0046) шлёт `customer.updated` по `customer_id` строки; админка на `customer.updated` и `deal.*` перечитывает списки под `DEALS_KEY`. Задача `deal.sweep` — раз в минуту, одна за раз (`exclusive`), в обработчике воркера.
- **Меню** (`nav.ts`): «Работа» — «Клиенты» (`/`, значок `action`), «Диалоги», «Поиск туров», «Избранное», «Аналитика» (админ). Права соседних действий: сделки меняет любой менеджер; очередь «Нужно действие» — свои и ничьи у менеджера по умолчанию, у администратора все (часть 103).
- **Последняя миграция** — `0132_not_customer` (`idx 122`, `when` `1797336000000` = 15.12.2026 12:00 UTC). Счётчики числа миграций в интеграционных тестах (по коммиту 0132): `migrate.int-spec.ts` (123 — весь прогон, оба бегуна, четыре `count`; 69, 68, 63, 61, 72), `deals-transfer` (77), `hotel-tables` (83), `booking-photos-migration` (14), `two-whatsapp-numbers` (15), `excursion-tours-migration` (5), `excursion-posters-migration` (3), `phone-marks-migration` (2), `not-customer-migration` (1 — два места). Ссылки на `customers` перечисляет тест объединения клиентов.

## Решения автора (владелец их прочитает)

1. **Данные** (миграция `0133_follow_ups`). Таблица `follow_ups`: клиент (обязательно), сделка (открытая сделка клиента в момент постановки; её закрытие закрывает отметку), день `due_on` (день Бишкека), время `due_time` (`HH:MM`, необязательно — сортировка внутри дня и «к 15:00»), причина `reason` (`thinking` «Думает», `will_write` «Обещал написать», `silent` «Молчит», `manager` «Напоминание менеджера»), `approx` («примерно»: день выведен из «после зарплаты», «в следующем месяце»), слова `note` (до 300: что сказал клиент или заметка), кто поставил `author` (`bot` / `manager`; правка менеджером делает отметку менеджерской), кто поставил из менеджеров `created_by`, кто пишет `assignee_id` (пусто — ответственный клиента), «с какого времени» `since_at` (клиент сказал, предложение осталось без ответа), снятие `done_at` + итог `outcome` + `done_by`. Итоги менеджера: «Готово», «Написал», «Клиент ответил», «Не актуально»; сами: `customer_wrote` «Клиент написал сам», `deal_closed` «Сделка закрыта». У клиента может быть несколько открытых отметок. История — `follow_up_events` (поставлена / изменена — с прежним днём при переносе / выполнена / удалена; кто: бот, менеджер, система); удалённая отметка оставляет записи истории. Изменение отметки шлёт админкам `customer.updated` (триггер 0046).
2. **Перенос напоминаний сделок** — в миграции: каждое `reminder_on` становится отметкой менеджера (`reason manager`, `author manager`, слова — текст напоминания, сделка — та же, `since_at` — когда менеджер последний раз трогал сделку); у закрытой сделки — сразу выполненной (`deal_closed`, время закрытия). Повтор миграции ничего не добавляет. Столбцы `reminder_on`/`reminder_text` остаются (старая версия пишет их, пока выкладывается новая; удалить — в следующей части): новый код их не читает и не пишет; поле `reminder` сделки в API всегда `null`, `PATCH /deals/:id` его больше не берёт. Напоминание, поставленное старой версией в минуты выкладки после миграции, не перенесётся (окно — минуты).
3. **День из слов клиента — код, не модель** (`follow-up-dates.ts`): модель передаёт слова клиента о сроке и, если поняла, дату. «Сегодня», «завтра», «послезавтра», «через N дней/недель» — точно; «через месяц», «через полгода», «на днях», «через несколько дней» — «примерно»; день недели — ближайший следующий; «20-го», «20 декабря», «18.12» — ближайший такой день; «после зарплаты» — ближайшее 6-е или 21-е (на следующий день после обычных выплат 5-го и 20-го), «примерно»; «после праздников» / «после Нового года» — 11 января, в марте до Нооруза — 24 марта, иначе через неделю, «примерно»; «на выходных» — ближайшая суббота; «на следующей неделе» — понедельник; «в конце недели» — пятница; «в следующем месяце» / «в начале января» — первое число; «в конце месяца» — 25-е. Не понял слова — дата модели «примерно», нет и её — через 7 дней «примерно»; «подумаю» без срока — через 2 дня. Не раньше сегодня, не дальше 183 дней. Даты выплат и праздников — допущение автора; владелец может их поправить (одна строка кода).
4. **«Молчит» ставит код** — шагом задачи `deal.sweep` (раз в минуту): открытая сделка на стадии «Предложены туры» или «Выбран тур», последний ушедший ответ бота или менеджера старше 3 дней и клиент после него не писал ни в одном диалоге, у клиента нет открытой отметки — отметка `silent` на сегодня с `since_at` = время того ответа; одна на этот ответ (выполненную или удалённую не ставит снова, пока не уйдёт новый ответ). Тем же шагом: отметки **бота** закрываются, когда клиент написал позже (`customer_wrote`): «Молчит» — сразу, «Думает» / «Обещал написать» — если позже чем через 30 минут после отметки (иначе «подумаю … спасибо» одним заходом снимало бы её); отметки менеджера остаются. Отметки закрытой сделки — `deal_closed` (списки и очередь не ждут шага: отметка закрытой сделки в них не показывается сразу). Вычисляемое условие вместо строки не дало бы перенести, закрыть или увидеть «Молчит» в истории.
5. **Бот** — инструмент `set_follow_up` (`thinking` / `will_write`, слова о сроке, дата, слова для менеджера); правило `AI_RULES`: вызвать, клиенту об отметке не писать и не обещать написать первым. Одна открытая отметка бота у клиента: новая заменяет прежнюю (в том числе «Молчит»), отметки менеджера рядом остаются. Тестовый чат и `ai-eval` отметок не пишут (у них нет `AiLeads.followUp`), ответ модели тот же. Клиентам в архиве (новое сообщение достаёт из архива) — ставится; «Не клиент» и удалённым — нет.
6. **Права.** Видеть: как очередь — переключатель «Мои и ничьи» / «Все», по умолчанию менеджеру свои и ничьи, администратору все. Менять (перенести, «Готово», изменить, назначить): менеджер — отметки, которые пишет он, ничьи и отключённых менеджеров; администратор — все (кнопок, которых нельзя, нет; API — `403 FOLLOW_UP_FORBIDDEN`). Удалить: администратор — любую; менеджер — свои и ботовые из тех, что может менять. Добавить — любой менеджер любому клиенту в CRM (кто напишет: выбранный; по умолчанию — ответственный клиента, а если его нет — сам менеджер). День — не раньше сегодня, не дальше двух лет.
7. **«Нужно действие».** Отметка в свой день и просроченная — дело «Напоминания» (`reminder`) клиента: «Обещал написать сегодня», «Думает с 12.12», «Молчит 3 дня», «Напоминание на сегодня», «· просрочено на 2 дня», «· к 15:00», «· примерно»; на другом деле клиента — строкой под ним, как напоминание раньше; «Готово» в строке закрывает её. Кто держит дело — выбранный менеджер отметки, иначе ответственный клиента. **«Застряли» по сделке клиента с открытой будущей отметкой не показываются до её дня** (отметка — план). «Молчит — закрыть» — и в строке «Молчит» (не для «Брони»).
8. **«Календарь»** (`/calendar`, обе роли): виды «Сегодня» (по умолчанию), «Просрочено», «Неделя», «Месяц» (назад/вперёд/«К сегодня»); «Месяц» на широком экране — сетка дней с числом отметок по причинам, день открывает свой список, на телефоне и в других видах — список по дням. Строка: время, клиент (ссылка на карточку), причина, «бот», строка причины, слова, что предлагали (последняя заявка клиента: отель, дата, ночи, цена; иначе последний показанный вариант), стадия и направление сделки, канал, кто пишет, сколько дней клиент молчит; действия — «Написать» (чат), «Перенести» (+1 день, +3 дня от её дня или от сегодня, если он прошёл; «Выбрать дату…»), «Готово» с итогом, «Изменить», «Удалить» (с подтверждением), «Молчит — закрыть». Фильтры (в адресе): чьи, менеджер (и «Ничьи»), причина, канал, стадия, направление (часть слова), «Только просроченные» (неделя, месяц), «Выполненные» (по дню выполнения). Массово: выбрать строки → «Перенести» (+1, +3, через неделю), «Готово», «Назначить ответственного». «Добавить» — поиск клиента по имени, телефону, Instagram (или новый клиент), день с «Завтра», «Через 3 дня», «Через неделю», «В понедельник», время, причина, слова, кто напишет. Живые обновления — как в CRM; счётчик меню перечитывается и каждые 5 минут (смена дня). До 500 строк за раз («Показаны первые 500: уточните фильтры»).
9. **Где ещё.** Карточка клиента: кнопка «Отметка» среди действий (вместо «Напоминание»), на «Деталях» — блок «Отметки» (открытые с действиями, «Добавить», «Выполненные (N)»), на «Истории» — история отметок. Шапка чата («Диалоги» и чат в карточке) — кнопка «Отметка». Строка «Нужно действие» — кнопка «Отметка». У «Не клиент» кнопок нет.
10. **Вне календаря**: «Не клиент» (106), клиенты в архиве и удалённые — нигде не показываются (отметки остаются в базе). Удаление данных клиента стирает слова отметок (время и причина остаются). Объединение клиентов переносит отметки и историю к оставшейся записи, открытые отметки сделки, закрытой объединением, — на оставшуюся сделку.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts exec tsc --noEmit`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin exec tsc --noEmit`), eslint и prettier по изменённым файлам, тесты затронутых файлов. Интеграционные — на временном PostgreSQL 16 со стабом `uuidv7()`, упорядоченным по времени (свой каталог `/tmp/pg107`, порт 55507, от пользователя `postgres`; `RETURNING old.mode` в `conversation-modes.ts` на время прогона местно заменяется подзапросом и в коммит не попадает; после проверок кластер остановить и удалить; проекту нужен 18 — полный прогон делает CI). В конце части — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`, `bash scripts/e2e-smoke.sh`.
2. Скорость: календарь (сегодня, неделя, месяц, просроченные, выполненные), счётчик меню, очередь с отметками и «Застряли» с условием отметки — `follow-ups-speed.int-spec.ts` (20 000 клиентов, 30 000 отметок) с `FOLLOW_UPS_MEASURE`: цель 100 мс; `today-speed`, `deals-speed`, `deal-sweep-speed` проходят.
3. Тесты без `ORDER BY` по тексту без `COLLATE "C"`; порядок строк одного дня — по времени постановки, разные вставки — разные транзакции.
4. Живых запросов к модели, поставщикам и каналам нет. `.env` и `connections.md` не читаются.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/107-follow-up-calendar.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---
### Task 1: Данные отметок: контракты, таблицы `follow_ups` и `follow_up_events`, миграция 0133 с переносом напоминаний сделок, снимок, счётчики миграций

**Files:**
- Create: `packages/contracts/src/follow-ups.ts`, `packages/contracts/src/follow-ups.spec.ts`
- Modify: `packages/contracts/src/index.ts`
- Modify: `apps/api/src/db/schema.ts`
- Create: `apps/api/drizzle/0133_follow_ups.sql`, `apps/api/drizzle/meta/0133_snapshot.json` (командой), `apps/api/test/follow-ups-migration.int-spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/test/database.int-spec.ts`, `apps/api/test/schema.int-spec.ts`; счётчики: `apps/api/test/migrate.int-spec.ts`, `deals-transfer.int-spec.ts`, `hotel-tables.int-spec.ts`, `booking-photos-migration.int-spec.ts`, `two-whatsapp-numbers.int-spec.ts`, `excursion-tours-migration.int-spec.ts`, `excursion-posters-migration.int-spec.ts`, `phone-marks-migration.int-spec.ts`, `not-customer-migration.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `packages/contracts/src/follow-ups.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import {
  FOLLOW_UP_REASONS,
  FOLLOW_UP_SCOPES,
  FollowUpBulkSchema,
  FollowUpCreateSchema,
  FollowUpsQuerySchema,
  FollowUpUpdateSchema,
  followUpToday,
  monthEnd,
  monthStart,
  nextWeekday,
  shiftDay,
  shiftMonths,
  weekdayOf,
  weekStart,
} from './follow-ups.js';
import { daysBetween } from './search.js';
import { TODAY_SCOPES } from './today.js';

const ID = '019244C8-9F2E-7F1A-8A5B-6D6A5E2C7D10';

/** The follow-ups of the calendar (stage 10, part 107). */
describe('the follow-ups', () => {
  it('has the reasons the owner agreed, and the scopes of the queue', () => {
    expect(FOLLOW_UP_REASONS).toEqual(['thinking', 'will_write', 'silent', 'manager']);
    expect([...FOLLOW_UP_SCOPES]).toEqual([...TODAY_SCOPES]);
  });

  it('reads today in Bishkek: the evening in UTC is the next day there', () => {
    expect(followUpToday(new Date('2026-12-15T17:59:00Z'))).toBe('2026-12-15');
    expect(followUpToday(new Date('2026-12-15T18:00:00Z'))).toBe('2026-12-16');
  });

  it('counts the days, the weekdays and the months', () => {
    expect(shiftDay('2026-12-30', 3)).toBe('2027-01-02');
    expect(shiftDay('2027-03-01', -1)).toBe('2027-02-28');
    expect(daysBetween('2026-12-15', '2027-01-01')).toBe(17);
    expect(daysBetween('2026-12-15', '2026-12-12')).toBe(-3);
    // 15.12.2026 is a Tuesday.
    expect(weekdayOf('2026-12-15')).toBe(2);
    expect(weekdayOf('2026-12-20')).toBe(7);
    expect(nextWeekday('2026-12-15', 1)).toBe('2026-12-21');
    expect(nextWeekday('2026-12-15', 2)).toBe('2026-12-22');
    expect(nextWeekday('2026-12-15', 5)).toBe('2026-12-18');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(monthStart('2026-12-15')).toBe('2026-12-01');
    expect(monthEnd('2027-02-10')).toBe('2027-02-28');
    expect(shiftMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(shiftMonths('2026-12-15', 1)).toBe('2027-01-15');
  });

  it('takes a new follow-up: the day, a time, why, the words trimmed, the ids in lower case', () => {
    expect(
      FollowUpCreateSchema.parse({
        customerId: ID,
        dueOn: '2026-12-18',
        dueTime: '15:00',
        reason: 'manager',
        note: '  перезвонить после обеда ',
        assigneeId: ID,
      }),
    ).toEqual({
      customerId: ID.toLowerCase(),
      dueOn: '2026-12-18',
      dueTime: '15:00',
      reason: 'manager',
      note: 'перезвонить после обеда',
      assigneeId: ID.toLowerCase(),
    });
    for (const body of [
      { customerId: ID, dueOn: '18.12.2026', reason: 'manager' },
      { customerId: ID, dueOn: '2026-12-18', reason: 'call' },
      { customerId: ID, dueOn: '2026-12-18', reason: 'manager', dueTime: '24:00' },
      { customerId: ID, dueOn: '2026-12-18', reason: 'manager', note: 'я'.repeat(301) },
      { customerId: ID, dueOn: '2026-12-18', reason: 'manager', note: '   ' },
      { customerId: ID, dueOn: '2026-12-18', reason: 'manager', extra: 1 },
    ]) {
      expect(FollowUpCreateSchema.safeParse(body).success).toBe(false);
    }
  });

  it('changes at least one thing, and takes the time and the words away by null', () => {
    expect(FollowUpUpdateSchema.safeParse({}).success).toBe(false);
    expect(FollowUpUpdateSchema.parse({ dueTime: null, note: null })).toEqual({
      dueTime: null,
      note: null,
    });
  });

  it('takes a bulk action of up to 200 follow-ups', () => {
    expect(FollowUpBulkSchema.parse({ ids: [ID], action: { kind: 'done' } }).action).toEqual({
      kind: 'done',
      outcome: 'done',
    });
    expect(
      FollowUpBulkSchema.parse({ ids: [ID], action: { kind: 'shift', days: 3 } }).action,
    ).toEqual({ kind: 'shift', days: 3 });
    expect(
      FollowUpBulkSchema.safeParse({ ids: Array(201).fill(ID), action: { kind: 'done' } }).success,
    ).toBe(false);
    expect(
      FollowUpBulkSchema.safeParse({ ids: [ID], action: { kind: 'shift', days: 0 } }).success,
    ).toBe(false);
  });

  it('reads the filters of the calendar, empty ones left out', () => {
    expect(
      FollowUpsQuerySchema.parse({
        from: '2026-12-14',
        to: '2026-12-20',
        reason: '',
        manager: 'none',
      }),
    ).toEqual({
      status: 'open',
      from: '2026-12-14',
      to: '2026-12-20',
      scope: 'mine_or_none',
      manager: 'none',
      limit: 500,
    });
    expect(FollowUpsQuerySchema.safeParse({ overdue: 'yes' }).success).toBe(false);
  });
});
```

#### Файл `apps/api/test/follow-ups-migration.int-spec.ts`

```ts
import {
  FOLLOW_UP_ACTORS as CONTRACT_ACTORS,
  FOLLOW_UP_AUTHORS as CONTRACT_AUTHORS,
  FOLLOW_UP_EVENT_KINDS as CONTRACT_EVENT_KINDS,
  FOLLOW_UP_NOTE_MAX as CONTRACT_NOTE_MAX,
  FOLLOW_UP_OUTCOMES as CONTRACT_OUTCOMES,
  FOLLOW_UP_REASONS as CONTRACT_REASONS,
} from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import {
  FOLLOW_UP_ACTORS,
  FOLLOW_UP_AUTHORS,
  FOLLOW_UP_EVENT_KINDS,
  FOLLOW_UP_NOTE_MAX,
  FOLLOW_UP_OUTCOMES,
  FOLLOW_UP_REASONS,
} from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0133 (stage 10, part 107), in a database of its own that stands as before it: the
 * follow-ups of the customers and their history; the reminders of the deals of part 46 come over
 * as a manager's follow-ups — the open deal's open, the closed deal's done by the close; the
 * columns of the deals stay as they were. Run again, nothing changes.
 */

const CHECK_VIOLATION = '23514';

describe('migration 0133_follow_ups', () => {
  let database: { name: string; url: string };
  let client: pg.Client;
  let customerId: string;
  let openDeal: string;
  let lostDeal: string;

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

  const followUps = async () =>
    (
      await client.query<Record<string, unknown>>(
        `SELECT deal_id, due_on::text AS due_on, due_time, reason, approx, note, author, created_by,
           assignee_id, outcome, done_at IS NOT NULL AS done, done_by
         FROM follow_ups ORDER BY due_on, id`,
      )
    ).rows;

  beforeAll(async () => {
    database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    const before = await migrationsUpTo('0132_not_customer');
    try {
      await runMigrations(database.url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    const { rows: customers } = await client.query<{ id: string }>(
      "INSERT INTO customers (name) VALUES ('Айгуль') RETURNING id",
    );
    customerId = customers[0]!.id;
    const { rows: other } = await client.query<{ id: string }>(
      "INSERT INTO customers (name) VALUES ('Бакыт') RETURNING id",
    );
    // A reminder of an open deal, of a lost one, and a deal without one.
    const { rows: open } = await client.query<{ id: string }>(
      `INSERT INTO deals (customer_id, stage, facts_since, reminder_on, reminder_text)
       VALUES ($1, 'discovery', now(), '2026-12-20', 'Перезвонить после обеда') RETURNING id`,
      [customerId],
    );
    openDeal = open[0]!.id;
    const { rows: lost } = await client.query<{ id: string }>(
      `INSERT INTO deals (customer_id, stage, facts_since, reminder_on, reminder_text,
         lost_reason, lost_from_stage, closed_at)
       VALUES ($1, 'lost', now(), '2026-11-01', 'Напомнить об оплате', 'silent', 'lead',
         '2026-11-05T10:00:00Z') RETURNING id`,
      [other[0]!.id],
    );
    lostDeal = lost[0]!.id;
    await client.query(
      `INSERT INTO deals (customer_id, stage, facts_since, lost_reason, lost_from_stage, closed_at)
       VALUES ($1, 'lost', now(), 'other', 'discovery', now())`,
      [customerId],
    );
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(inject('adminUrl'), database.name);
  });

  it('keeps the lists of the schema and of the contracts the same', () => {
    expect([...FOLLOW_UP_REASONS]).toEqual([...CONTRACT_REASONS]);
    expect([...FOLLOW_UP_AUTHORS]).toEqual([...CONTRACT_AUTHORS]);
    expect([...FOLLOW_UP_OUTCOMES]).toEqual([...CONTRACT_OUTCOMES]);
    expect([...FOLLOW_UP_EVENT_KINDS]).toEqual([...CONTRACT_EVENT_KINDS]);
    expect([...FOLLOW_UP_ACTORS]).toEqual([...CONTRACT_ACTORS]);
    expect(FOLLOW_UP_NOTE_MAX).toBe(CONTRACT_NOTE_MAX);
  });

  it('brings the reminders of the deals over as a manager’s follow-ups; the deals stay', async () => {
    expect(await runMigrations(database.url)).toEqual({ applied: 1 });

    expect(await followUps()).toEqual([
      {
        deal_id: lostDeal,
        due_on: '2026-11-01',
        due_time: null,
        reason: 'manager',
        approx: false,
        note: 'Напомнить об оплате',
        author: 'manager',
        created_by: null,
        assignee_id: null,
        outcome: 'deal_closed',
        done: true,
        done_by: null,
      },
      {
        deal_id: openDeal,
        due_on: '2026-12-20',
        due_time: null,
        reason: 'manager',
        approx: false,
        note: 'Перезвонить после обеда',
        author: 'manager',
        created_by: null,
        assignee_id: null,
        outcome: null,
        done: false,
        done_by: null,
      },
    ]);
    const { rows: done } = await client.query<{ at: string }>(
      `SELECT done_at::text AS at FROM follow_ups WHERE deal_id = $1`,
      [lostDeal],
    );
    expect(new Date(done[0]!.at).toISOString()).toBe('2026-11-05T10:00:00.000Z');
    const { rows: events } = await client.query(
      `SELECT e.kind, e.actor, e.manager_id, e.reason, e.due_on::text AS due_on, e.outcome,
         f.deal_id
       FROM follow_up_events e JOIN follow_ups f ON f.id = e.follow_up_id
       ORDER BY f.due_on, e.kind COLLATE "C"`,
    );
    expect(events).toEqual([
      {
        kind: 'created',
        actor: 'system',
        manager_id: null,
        reason: 'manager',
        due_on: '2026-11-01',
        outcome: null,
        deal_id: lostDeal,
      },
      {
        kind: 'done',
        actor: 'system',
        manager_id: null,
        reason: 'manager',
        due_on: '2026-11-01',
        outcome: 'deal_closed',
        deal_id: lostDeal,
      },
      {
        kind: 'created',
        actor: 'system',
        manager_id: null,
        reason: 'manager',
        due_on: '2026-12-20',
        outcome: null,
        deal_id: openDeal,
      },
    ]);
    const { rows: deals } = await client.query(
      'SELECT reminder_on::text AS reminder_on, reminder_text FROM deals WHERE id = $1',
      [openDeal],
    );
    expect(deals).toEqual([
      { reminder_on: '2026-12-20', reminder_text: 'Перезвонить после обеда' },
    ]);
  });

  it('refuses a reason, an author, an outcome, words and a time of the day outside the rules', async () => {
    await client.query('BEGIN');
    try {
      const insert = `INSERT INTO follow_ups (customer_id, due_on, reason, author, note, due_time,
          done_at, outcome) VALUES ($1, '2026-12-20', $2, $3, $4, $5, $6, $7)`;
      const good = [customerId, 'thinking', 'bot', null, null, null, null];
      expect(await refusal(insert, good)).toBeNull();
      expect(await refusal(insert, [customerId, 'later', 'bot', null, null, null, null])).toBe(
        CHECK_VIOLATION,
      );
      expect(await refusal(insert, [customerId, 'thinking', 'ai', null, null, null, null])).toBe(
        CHECK_VIOLATION,
      );
      expect(await refusal(insert, [customerId, 'thinking', 'bot', '', null, null, null])).toBe(
        CHECK_VIOLATION,
      );
      expect(
        await refusal(insert, [customerId, 'thinking', 'bot', 'я'.repeat(301), null, null, null]),
      ).toBe(CHECK_VIOLATION);
      expect(await refusal(insert, [customerId, 'thinking', 'bot', null, '9:00', null, null])).toBe(
        CHECK_VIOLATION,
      );
      expect(
        await refusal(insert, [customerId, 'thinking', 'bot', null, '09:00', null, null]),
      ).toBeNull();
      // Done goes with its outcome.
      expect(
        await refusal(insert, [customerId, 'thinking', 'bot', null, null, new Date(), null]),
      ).toBe(CHECK_VIOLATION);
      expect(await refusal(insert, [customerId, 'thinking', 'bot', null, null, null, 'done'])).toBe(
        CHECK_VIOLATION,
      );
      expect(
        await refusal(insert, [customerId, 'thinking', 'bot', null, null, new Date(), 'later']),
      ).toBe(CHECK_VIOLATION);
      expect(
        await refusal(insert, [customerId, 'thinking', 'bot', null, null, new Date(), 'wrote']),
      ).toBeNull();
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('tells the panels of a change of a follow-up, by its customer', async () => {
    const { rows } = await client.query<{ name: string }>(
      `SELECT tgname AS name FROM pg_trigger WHERE tgrelid = 'follow_ups'::regclass
         AND NOT tgisinternal ORDER BY tgname COLLATE "C"`,
    );
    expect(rows.map((row) => row.name)).toEqual([
      'follow_ups_notify_change',
      'follow_ups_set_updated_at',
    ]);
  });

  it('changes nothing when run again', async () => {
    const before = await followUps();

    expect(await reopenMigrationsFrom(client, '0133_follow_ups')).toBe(1);
    expect(await runMigrations(database.url)).toEqual({ applied: 1 });

    expect(await followUps()).toEqual(before);
    const { rows } = await client.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM follow_up_events',
    );
    expect(rows[0]!.n).toBe(3);
  });
});
```

#### Правка `apps/api/test/database.int-spec.ts`

Было:

```ts
      'file_removals',
      // Stage 10, part 52.
```

Стало:

```ts
      'file_removals',
      // Stage 10, part 107: the calendar of the follow-ups.
      'follow_up_events',
      'follow_ups',
      // Stage 10, part 52.
```

#### Правка `apps/api/test/schema.int-spec.ts`

Было:

```ts
      'file_removals_pkey',
      // Stage 10, part 52: the facts of the hotels at Booking.com.
```

Стало:

```ts
      'file_removals_pkey',
      // Stage 10, part 107 (migration 0133): the follow-ups of the calendar.
      'follow_up_events_customer_id_idx',
      'follow_up_events_follow_up_id_idx',
      'follow_up_events_pkey',
      'follow_ups_customer_id_idx',
      'follow_ups_deal_id_idx',
      'follow_ups_done_idx',
      'follow_ups_open_customer_idx',
      'follow_ups_open_due_idx',
      'follow_ups_pkey',
      // Stage 10, part 52: the facts of the hotels at Booking.com.
```

Таблицы и триггеры новой миграции — и в перечнях `migrate.int-spec.ts` (все таблицы; триггеры `updated_at` и оповещений; таблицы, удаляемые перед проверкой ожидания блокировки) и `schema.int-spec.ts` (очистка: отметки ссылаются на сделки).

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'favourite_tours',
      'file_removals',
      // Migration 0094 (stage 10, part 52): the facts of the hotels at Booking.com.
```

Стало:

```ts
      'favourite_tours',
      'file_removals',
      // Migration 0133 (stage 10, part 107): the calendar of the follow-ups.
      'follow_up_events',
      'follow_ups',
      // Migration 0094 (stage 10, part 52): the facts of the hotels at Booking.com.
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'DROP TABLE favourite_tours, favourite_searches, saved_deal_filters,
```

Стало:

```ts
      'DROP TABLE follow_up_events, follow_ups, favourite_tours, favourite_searches, saved_deal_filters,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'excursion_tours_set_updated_at',
      'hotel_facts_set_updated_at',
```

Стало:

```ts
      'excursion_tours_set_updated_at',
      // Stage 10, part 107.
      'follow_ups_set_updated_at',
      'hotel_facts_set_updated_at',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'deals_notify_change',
      'lead_events_notify_change',
```

Стало:

```ts
      'deals_notify_change',
      // Stage 10, part 107: the follow-ups, by their customer.
      'follow_ups_notify_change',
      'lead_events_notify_change',
```

#### Правка `apps/api/test/schema.int-spec.ts`

Было:

```ts
      'TRUNCATE TABLE manager_sessions, settings, settings_history, customer_notes, deal_events,
```

Стало:

```ts
      'TRUNCATE TABLE manager_sessions, settings, settings_history, follow_up_events, follow_ups, customer_notes, deal_events,
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/contracts exec vitest run src/follow-ups.spec.ts`; интеграционные `test/follow-ups-migration.int-spec.ts`, `test/database.int-spec.ts`, `test/schema.int-spec.ts` на временном PostgreSQL 16.
Expected: FAIL — нет файла `./follow-ups.js`; нет миграции 0133 и таблиц.

- [ ] **Step 3: Код**

#### Файл `packages/contracts/src/follow-ups.ts`

```ts
import * as z from 'zod';
import { CONVERSATION_CHANNELS } from './conversations.js';
import { DEAL_ALL_STAGES, DealCustomerSchema } from './deals.js';

/*
 * The calendar of the follow-ups (stage 10, part 107 — the owner: «что у нас происходит с
 * клиентами которые говорят я подумаю, или перестают отвечать или которые говорят напишу позже
 * или через три дня … мне бы добавить календарь очень удобный», «также чтобы менеджер мог тоже сам
 * это добавлять и управлять всем этим»). A follow-up is a day on which a manager writes to a
 * customer: the customer is thinking, promised to write, is silent after an offer, or a manager
 * wants to be reminded. The bot and the code only set them; nobody but a manager writes to the
 * customer by them («Пишет менеджер»: the bot never writes first).
 */

/**
 * Why: `thinking` — «подумаю», «посоветуюсь»; `will_write` — «напишу через три дня», «после
 * зарплаты»; `silent` — no answer after an offer (the code sets it); `manager` — a manager's own
 * reminder (the reminders of the deals of part 46 came over as these).
 */
export const FOLLOW_UP_REASONS = ['thinking', 'will_write', 'silent', 'manager'] as const;
export type FollowUpReason = (typeof FOLLOW_UP_REASONS)[number];

/** Who set it: the bot (and the code), or a manager. A manager's change makes it a manager's. */
export const FOLLOW_UP_AUTHORS = ['bot', 'manager'] as const;
export type FollowUpAuthor = (typeof FOLLOW_UP_AUTHORS)[number];

/**
 * How it ended: a manager's «Готово» with its outcome (`done` — none told, `wrote` — «Написал»,
 * `answered` — «Клиент ответил», `not_relevant` — «Не актуально»); by itself — the customer wrote
 * before the day (`customer_wrote`, the bot's only), the deal closed (`deal_closed`).
 */
export const FOLLOW_UP_OUTCOMES = [
  'done',
  'wrote',
  'answered',
  'not_relevant',
  'customer_wrote',
  'deal_closed',
] as const;
export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number];
/** The outcomes a manager chooses. */
export const FOLLOW_UP_MANAGER_OUTCOMES = ['done', 'wrote', 'answered', 'not_relevant'] as const;
export type FollowUpManagerOutcome = (typeof FOLLOW_UP_MANAGER_OUTCOMES)[number];

/** The history of a follow-up: set, changed (a new day too), done, deleted. */
export const FOLLOW_UP_EVENT_KINDS = ['created', 'changed', 'done', 'deleted'] as const;
export type FollowUpEventKind = (typeof FOLLOW_UP_EVENT_KINDS)[number];
/** Who did it: the bot, a manager, or the system (the transfer, a closed deal, a message). */
export const FOLLOW_UP_ACTORS = ['bot', 'manager', 'system'] as const;
export type FollowUpActor = (typeof FOLLOW_UP_ACTORS)[number];

/** The longest words of a follow-up: what the customer said, or a manager's note. */
export const FOLLOW_UP_NOTE_MAX = 300;
/** The days after the last reply with an offer that make a customer «Молчит» (the owner's three). */
export const FOLLOW_UP_SILENT_DAYS = 3;
/** «Подумаю» without a day: the bot sets the follow-up this many days ahead. */
export const FOLLOW_UP_THINKING_DAYS = 2;
/** A time the code does not understand: this many days ahead, «примерно». */
export const FOLLOW_UP_UNCLEAR_DAYS = 7;
/** The farthest day the bot sets (about six months). */
export const FOLLOW_UP_BOT_DAYS_MAX = 183;
/** The farthest day a manager sets. */
export const FOLLOW_UP_DAYS_MAX = 730;
/** The rows of one read of the calendar. */
export const FOLLOW_UP_LIST_MAX = 500;
/** The follow-ups of one bulk action. */
export const FOLLOW_UP_BULK_MAX = 200;
/** The days of the calendar are those of Bishkek. */
export const FOLLOW_UP_TIME_ZONE = 'Asia/Bishkek';
/** Whose follow-ups: one's own and nobody's, or everybody's (as the queue, TODAY_SCOPES). */
export const FOLLOW_UP_SCOPES = ['mine_or_none', 'all'] as const;
export type FollowUpScope = (typeof FOLLOW_UP_SCOPES)[number];

const DAY_MS = 86_400_000;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: FOLLOW_UP_TIME_ZONE });

/** Today in Bishkek, `YYYY-MM-DD`. */
export function followUpToday(now: Date = new Date()): string {
  return dayFormat.format(now);
}

/** The day `days` after `day` (before it, below zero). */
export function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The day of the week: 1 — Monday … 7 — Sunday. */
export function weekdayOf(day: string): number {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** The next `weekday` (1 — Monday … 7 — Sunday) after `day`: never `day` itself. */
export function nextWeekday(day: string, weekday: number): string {
  const ahead = (weekday - weekdayOf(day) + 7) % 7;
  return shiftDay(day, ahead === 0 ? 7 : ahead);
}

/** The Monday of the week of `day`. */
export function weekStart(day: string): string {
  return shiftDay(day, 1 - weekdayOf(day));
}

/** The first day of the month of `day`. */
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** The last day of the month of `day`. */
export function monthEnd(day: string): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** The same day of the month `months` later, the last day of a shorter month. */
export function shiftMonths(day: string, months: number): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7)) - 1 + months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const date = Math.min(Number(day.slice(8, 10)), last);
  return new Date(Date.UTC(year, month, date)).toISOString().slice(0, 10);
}

/** A time of the day, `HH:MM`. */
export const FollowUpTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);

const IdSchema = z.uuid().transform((id) => id.toLowerCase());
const NoteSchema = z
  .string()
  .trim()
  .min(1)
  .max(FOLLOW_UP_NOTE_MAX)
  .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' });

/**
 * Body of `POST /api/follow-ups`: the customer, the day, a time if any, why, a few words, who
 * writes (absent — the customer's holder, else the manager asking; null — the customer's holder,
 * whoever that is then).
 */
export const FollowUpCreateSchema = z.strictObject({
  customerId: IdSchema,
  dueOn: z.iso.date(),
  dueTime: FollowUpTimeSchema.nullable().optional(),
  reason: z.enum(FOLLOW_UP_REASONS),
  note: NoteSchema.nullable().optional(),
  assigneeId: IdSchema.nullable().optional(),
});
export type FollowUpCreate = z.infer<typeof FollowUpCreateSchema>;
export type FollowUpCreateInput = z.input<typeof FollowUpCreateSchema>;

/** Body of `PATCH /api/follow-ups/:id`: what changes, at least one. */
export const FollowUpUpdateSchema = z
  .strictObject({
    dueOn: z.iso.date().optional(),
    dueTime: FollowUpTimeSchema.nullable().optional(),
    reason: z.enum(FOLLOW_UP_REASONS).optional(),
    note: NoteSchema.nullable().optional(),
    assigneeId: IdSchema.nullable().optional(),
  })
  .refine((update) => Object.values(update).some((value) => value !== undefined), {
    message: 'Nothing to change',
  });
export type FollowUpUpdate = z.infer<typeof FollowUpUpdateSchema>;
export type FollowUpUpdateInput = z.input<typeof FollowUpUpdateSchema>;

/** Body of `POST /api/follow-ups/:id/done`: the outcome, «Готово» without one by default. */
export const FollowUpDoneSchema = z.strictObject({
  outcome: z.enum(FOLLOW_UP_MANAGER_OUTCOMES).default('done'),
});
export type FollowUpDone = z.infer<typeof FollowUpDoneSchema>;
export type FollowUpDoneInput = z.input<typeof FollowUpDoneSchema>;

/**
 * What a bulk action does: `shift` — so many days after today or after its own day, whichever is
 * later («+1 день», «+3 дня»); `move` — to the day; `done`; `assign` — to the manager (null — the
 * customer's holder).
 */
export const FollowUpBulkActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('shift'), days: z.int().min(1).max(60) }),
  z.strictObject({ kind: z.literal('move'), dueOn: z.iso.date() }),
  z.strictObject({
    kind: z.literal('done'),
    outcome: z.enum(FOLLOW_UP_MANAGER_OUTCOMES).default('done'),
  }),
  z.strictObject({ kind: z.literal('assign'), assigneeId: IdSchema.nullable() }),
]);
export type FollowUpBulkAction = z.infer<typeof FollowUpBulkActionSchema>;

/** Body of `POST /api/follow-ups/bulk`: the follow-ups chosen and the action. */
export const FollowUpBulkSchema = z.strictObject({
  ids: z.array(IdSchema).min(1).max(FOLLOW_UP_BULK_MAX),
  action: FollowUpBulkActionSchema,
});
export type FollowUpBulk = z.infer<typeof FollowUpBulkSchema>;
export type FollowUpBulkInput = z.input<typeof FollowUpBulkSchema>;

/** Response of `POST /api/follow-ups/bulk`: how many changed, how many were left (done, not one's). */
export const FollowUpBulkResponseSchema = z.object({
  changed: z.int().min(0),
  skipped: z.int().min(0),
});
export type FollowUpBulkResponse = z.infer<typeof FollowUpBulkResponseSchema>;

/** The statuses of the calendar: the open follow-ups, or the done ones («Выполненные»). */
export const FOLLOW_UP_STATUSES = ['open', 'done'] as const;
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];

const blankless = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

/**
 * Query of `GET /api/follow-ups`: the open ones by their day (`from`…`to`), or the done ones by the
 * day they were done; `overdue` — only those before today; and the filters of the calendar.
 */
export const FollowUpsQuerySchema = z.object({
  status: z.enum(FOLLOW_UP_STATUSES).default('open'),
  from: z.preprocess(blankless, z.iso.date().optional()),
  to: z.preprocess(blankless, z.iso.date().optional()),
  overdue: z.preprocess(blankless, z.enum(['1']).optional()),
  scope: z.enum(FOLLOW_UP_SCOPES).default('mine_or_none'),
  /** Who writes: a manager, or `none` — nobody. */
  manager: z.preprocess(blankless, z.union([z.literal('none'), IdSchema]).optional()),
  reason: z.preprocess(blankless, z.enum(FOLLOW_UP_REASONS).optional()),
  channel: z.preprocess(blankless, z.enum(CONVERSATION_CHANNELS).optional()),
  stage: z.preprocess(blankless, z.enum(DEAL_ALL_STAGES).optional()),
  /** The place of the deal: its words anywhere in it, any case. */
  destination: z.preprocess(blankless, z.string().trim().min(1).max(100).optional()),
  limit: z.coerce.number().int().min(1).max(FOLLOW_UP_LIST_MAX).default(FOLLOW_UP_LIST_MAX),
});
export type FollowUpsQuery = z.infer<typeof FollowUpsQuerySchema>;

/** Query of `GET /api/follow-ups/counts`: the scope, as the menu reads it. */
export const FollowUpCountsQuerySchema = z.object({
  scope: z.enum(FOLLOW_UP_SCOPES).default('mine_or_none'),
});
export type FollowUpCountsQuery = z.infer<typeof FollowUpCountsQuerySchema>;

/** Response of `GET /api/follow-ups/counts`: the open follow-ups of today and those overdue. */
export const FollowUpCountsSchema = z.object({
  today: z.int().min(0),
  overdue: z.int().min(0),
});
export type FollowUpCounts = z.infer<typeof FollowUpCountsSchema>;

const Iso = z.iso.datetime({ offset: true });
const ManagerRefSchema = z.object({ id: z.uuid(), name: z.string() });

/** One follow-up as the calendar, the card and the chat show it. */
export const FollowUpRowSchema = z.object({
  id: z.uuid(),
  dueOn: z.iso.date(),
  /** `HH:MM`; null — any time of the day. */
  dueTime: z.string().nullable(),
  reason: z.enum(FOLLOW_UP_REASONS),
  /** The day was worked out of «после зарплаты», «в следующем месяце»: about then. */
  approx: z.boolean(),
  note: z.string().nullable(),
  author: z.enum(FOLLOW_UP_AUTHORS),
  /** Since when: the customer said it, the offer went unanswered, the manager set it. */
  setAt: Iso,
  createdAt: Iso,
  /** Who writes: the manager chosen, else the customer's holder; null — nobody. */
  holder: ManagerRefSchema.nullable(),
  /** The manager chosen for it; null — the customer's holder, whoever that is. */
  assignee: ManagerRefSchema.nullable(),
  /** The manager who set it; null — the bot, the code, the transfer. */
  createdBy: ManagerRefSchema.nullable(),
  doneAt: Iso.nullable(),
  outcome: z.enum(FOLLOW_UP_OUTCOMES).nullable(),
  doneBy: ManagerRefSchema.nullable(),
  customer: DealCustomerSchema,
  /** The conversation to write in: the deal's, else the one the customer wrote to last. */
  conversationId: z.uuid().nullable(),
  channel: z.enum(CONVERSATION_CHANNELS).nullable(),
  /** The open deal of the customer, else the deal of the follow-up. */
  deal: z
    .object({
      id: z.uuid(),
      stage: z.enum(DEAL_ALL_STAGES),
      destination: z.string().nullable(),
      tripFrom: z.iso.date().nullable(),
      tripTo: z.iso.date().nullable(),
      amount: z.number().nullable(),
      currency: z.string().nullable(),
      closedAt: Iso.nullable(),
    })
    .nullable(),
  /** What the customer was offered: the newest lead, else the last offer shown; null — nothing. */
  offer: z
    .object({
      source: z.enum(['lead', 'offer']),
      hotel: z.string(),
      checkIn: z.iso.date().nullable(),
      nights: z.int().nullable(),
      price: z.number().nullable(),
      currency: z.string().nullable(),
    })
    .nullable(),
  /** The customer's latest message, in any conversation; null — none. */
  lastCustomerMessageAt: Iso.nullable(),
  /** The manager asking may change it (theirs, nobody's, or an administrator). */
  canChange: z.boolean(),
  /** … and delete it (an administrator; a manager — their own and the bot's). */
  canDelete: z.boolean(),
});
export type FollowUpRow = z.infer<typeof FollowUpRowSchema>;

/** Response of `GET /api/follow-ups`: the rows, whether there are more, and today in Bishkek. */
export const FollowUpsResponseSchema = z.object({
  rows: z.array(FollowUpRowSchema),
  more: z.boolean(),
  today: z.iso.date(),
});
export type FollowUpsResponse = z.infer<typeof FollowUpsResponseSchema>;

/** One entry of the history of the follow-ups of a customer. */
export const FollowUpEventSchema = z.object({
  id: z.uuid(),
  followUpId: z.uuid().nullable(),
  at: Iso,
  kind: z.enum(FOLLOW_UP_EVENT_KINDS),
  actor: z.enum(FOLLOW_UP_ACTORS),
  manager: ManagerRefSchema.nullable(),
  reason: z.enum(FOLLOW_UP_REASONS).nullable(),
  /** The day after the event; with `fromDueOn` — moved from that day. */
  dueOn: z.iso.date().nullable(),
  fromDueOn: z.iso.date().nullable(),
  outcome: z.enum(FOLLOW_UP_OUTCOMES).nullable(),
});
export type FollowUpEvent = z.infer<typeof FollowUpEventSchema>;

/** How many done follow-ups and entries of the history the card of a customer shows. */
export const FOLLOW_UP_CARD_DONE_MAX = 20;
export const FOLLOW_UP_CARD_EVENTS_MAX = 100;

/** Response of `GET /api/follow-ups/customers/:id`: the open ones, the latest done, the history. */
export const CustomerFollowUpsSchema = z.object({
  open: z.array(FollowUpRowSchema),
  done: z.array(FollowUpRowSchema),
  history: z.array(FollowUpEventSchema),
  today: z.iso.date(),
});
export type CustomerFollowUps = z.infer<typeof CustomerFollowUpsSchema>;

/** The error codes of the follow-ups. */
export const FollowUpErrorCode = {
  /** 404: no such follow-up. */
  notFound: 'FOLLOW_UP_NOT_FOUND',
  /** 404: no such customer. */
  customerNotFound: 'FOLLOW_UP_CUSTOMER_NOT_FOUND',
  /** 409: the customer's data were erased. */
  customerErased: 'FOLLOW_UP_CUSTOMER_ERASED',
  /** 409: the contact is marked «Не клиент» (stage 10, part 106). */
  notCustomer: 'FOLLOW_UP_NOT_CUSTOMER',
  /** 409: the follow-up is done already. */
  done: 'FOLLOW_UP_DONE',
  /** 400: the day is before today in Bishkek, or too far. */
  badDay: 'FOLLOW_UP_BAD_DAY',
  /** 400: no such active manager to write. */
  managerUnknown: 'FOLLOW_UP_MANAGER_UNKNOWN',
  /** 403: another manager's follow-up, or one the manager may not delete. */
  forbidden: 'FOLLOW_UP_FORBIDDEN',
} as const;
```

#### Правка `packages/contracts/src/index.ts`

Было:

```ts
export * from './favourites.js';
```

Стало:

```ts
export * from './favourites.js';
export * from './follow-ups.js';
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    /**
     * A manager's reminder on the deal (stage 10, part 46: «перезвонить»): the day it is due and its
     * text; in «Сегодня» from that day in Bishkek until a manager clears it. Both or neither.
     */
    reminderOn: date('reminder_on', { mode: 'string' }),
```

Стало:

```ts
    /**
     * A manager's reminder on the deal (stage 10, part 46: «перезвонить»): the day it is due and its
     * text. Both or neither. Not read and not written since stage 10, part 107: migration 0133 made
     * each a manager's follow-up (`follow_ups`); a later part drops the columns.
     */
    reminderOn: date('reminder_on', { mode: 'string' }),
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
/** A manager's note of a customer; written in a deal's card it remembers the deal. */
export const customerNotes = pgTable(
```

Стало:

```ts
/*
 * The calendar of the follow-ups (stage 10, part 107 — the owner: «что у нас происходит с
 * клиентами которые говорят я подумаю, или перестают отвечать … мне бы добавить календарь»): the
 * day a manager writes to a customer. The lists are those of @amin/contracts (a test checks).
 */
export const FOLLOW_UP_REASONS = ['thinking', 'will_write', 'silent', 'manager'] as const;
export type FollowUpReason = (typeof FOLLOW_UP_REASONS)[number];
export const FOLLOW_UP_AUTHORS = ['bot', 'manager'] as const;
export const FOLLOW_UP_OUTCOMES = [
  'done',
  'wrote',
  'answered',
  'not_relevant',
  'customer_wrote',
  'deal_closed',
] as const;
export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number];
export const FOLLOW_UP_EVENT_KINDS = ['created', 'changed', 'done', 'deleted'] as const;
export const FOLLOW_UP_ACTORS = ['bot', 'manager', 'system'] as const;
export const FOLLOW_UP_NOTE_MAX = 300;

/**
 * A follow-up of a customer: the day in Bishkek (`due_on`) and a time if any, why, «примерно», a
 * few words, who set it (`author`: the bot — and the code — or a manager; a manager's change makes
 * it a manager's), who writes (`assignee_id`; empty — the customer's holder), since when
 * (`since_at`: the customer said it, the offer went unanswered), and how it ended. `deal_id` — the
 * open deal of the customer when it was set: its close ends it. Several open ones per customer.
 */
export const followUps = pgTable(
  'follow_ups',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    dealId: uuid('deal_id').references(() => deals.id, { onDelete: 'set null' }),
    dueOn: date('due_on', { mode: 'string' }).notNull(),
    /** `HH:MM`; empty — any time of the day. */
    dueTime: text('due_time'),
    reason: text('reason', { enum: FOLLOW_UP_REASONS }).notNull(),
    approx: boolean('approx').notNull().default(false),
    note: text('note'),
    author: text('author', { enum: FOLLOW_UP_AUTHORS }).notNull(),
    /** The manager who set it; empty for the bot, the code and the transfer of 0133. */
    createdBy: uuid('created_by').references(() => managers.id, { onDelete: 'set null' }),
    assigneeId: uuid('assignee_id').references(() => managers.id, { onDelete: 'set null' }),
    sinceAt: timestamp('since_at', { withTimezone: true }).notNull().defaultNow(),
    doneAt: timestamp('done_at', { withTimezone: true }),
    outcome: text('outcome', { enum: FOLLOW_UP_OUTCOMES }),
    doneBy: uuid('done_by').references(() => managers.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('follow_ups_open_due_idx')
      .on(t.dueOn, t.id)
      .where(sql`${t.doneAt} is null`),
    index('follow_ups_open_customer_idx')
      .on(t.customerId)
      .where(sql`${t.doneAt} is null`),
    index('follow_ups_customer_id_idx').on(t.customerId, t.createdAt),
    index('follow_ups_deal_id_idx').on(t.dealId),
    index('follow_ups_done_idx')
      .on(t.doneAt, t.id)
      .where(sql`${t.doneAt} is not null`),
    check('follow_ups_reason_check', sql`${t.reason} in ${sqlList(FOLLOW_UP_REASONS)}`),
    check('follow_ups_author_check', sql`${t.author} in ${sqlList(FOLLOW_UP_AUTHORS)}`),
    check('follow_ups_outcome_check', sql`${t.outcome} in ${sqlList(FOLLOW_UP_OUTCOMES)}`),
    check(
      'follow_ups_done_check',
      sql`(${t.doneAt} is null) = (${t.outcome} is null) and (${t.doneBy} is null or ${t.doneAt} is not null)`,
    ),
    check(
      'follow_ups_note_check',
      sql`char_length(${t.note}) between 1 and ${sql.raw(String(FOLLOW_UP_NOTE_MAX))}`,
    ),
    check('follow_ups_due_time_check', sql`${t.dueTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
  ],
);
export type FollowUpRowOfDb = typeof followUps.$inferSelect;

/**
 * The history of the follow-ups of a customer: only added to. `due_on` — the day after the event,
 * `from_due_on` — the day before it when it moved. A deleted follow-up keeps its entries.
 */
export const followUpEvents = pgTable(
  'follow_up_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    followUpId: uuid('follow_up_id').references(() => followUps.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    kind: text('kind', { enum: FOLLOW_UP_EVENT_KINDS }).notNull(),
    actor: text('actor', { enum: FOLLOW_UP_ACTORS }).notNull(),
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    reason: text('reason', { enum: FOLLOW_UP_REASONS }),
    dueOn: date('due_on', { mode: 'string' }),
    fromDueOn: date('from_due_on', { mode: 'string' }),
    outcome: text('outcome', { enum: FOLLOW_UP_OUTCOMES }),
  },
  (t) => [
    index('follow_up_events_customer_id_idx').on(t.customerId, t.at),
    index('follow_up_events_follow_up_id_idx').on(t.followUpId),
    check('follow_up_events_kind_check', sql`${t.kind} in ${sqlList(FOLLOW_UP_EVENT_KINDS)}`),
    check('follow_up_events_actor_check', sql`${t.actor} in ${sqlList(FOLLOW_UP_ACTORS)}`),
    check('follow_up_events_reason_check', sql`${t.reason} in ${sqlList(FOLLOW_UP_REASONS)}`),
    check('follow_up_events_outcome_check', sql`${t.outcome} in ${sqlList(FOLLOW_UP_OUTCOMES)}`),
  ],
);

/** A manager's note of a customer; written in a deal's card it remembers the deal. */
export const customerNotes = pgTable(
```

#### Файл `apps/api/drizzle/0133_follow_ups.sql`

```sql
-- By hand from what drizzle-kit generated (`generate --name follow_ups` in a copy of the folder of
-- the migrations, as the plan of the part tells why), made safe to run again (stage 10, part 107 —
-- the owner: «что у нас происходит с клиентами которые говорят я подумаю, или перестают отвечать
-- … мне бы добавить календарь»): the follow-ups of the customers (`follow_ups`) and their history
-- (`follow_up_events`). The reminders of the deals of part 46 (`deals.reminder_on`, `reminder_text`)
-- come over as a manager's follow-ups: an open deal's open, a closed deal's done by its close. The
-- columns stay: the release before writes them while the new one comes, and reads none of this.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "follow_ups" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"deal_id" uuid,
	"due_on" date NOT NULL,
	"due_time" text,
	"reason" text NOT NULL,
	"approx" boolean DEFAULT false NOT NULL,
	"note" text,
	"author" text NOT NULL,
	"created_by" uuid,
	"assignee_id" uuid,
	"since_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone,
	"outcome" text,
	"done_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follow_ups_reason_check" CHECK ("follow_ups"."reason" in ('thinking', 'will_write', 'silent', 'manager')),
	CONSTRAINT "follow_ups_author_check" CHECK ("follow_ups"."author" in ('bot', 'manager')),
	CONSTRAINT "follow_ups_outcome_check" CHECK ("follow_ups"."outcome" in ('done', 'wrote', 'answered', 'not_relevant', 'customer_wrote', 'deal_closed')),
	CONSTRAINT "follow_ups_done_check" CHECK (("follow_ups"."done_at" is null) = ("follow_ups"."outcome" is null) and ("follow_ups"."done_by" is null or "follow_ups"."done_at" is not null)),
	CONSTRAINT "follow_ups_note_check" CHECK (char_length("follow_ups"."note") between 1 and 300),
	CONSTRAINT "follow_ups_due_time_check" CHECK ("follow_ups"."due_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "follow_up_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"follow_up_id" uuid,
	"customer_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"actor" text NOT NULL,
	"manager_id" uuid,
	"reason" text,
	"due_on" date,
	"from_due_on" date,
	"outcome" text,
	CONSTRAINT "follow_up_events_kind_check" CHECK ("follow_up_events"."kind" in ('created', 'changed', 'done', 'deleted')),
	CONSTRAINT "follow_up_events_actor_check" CHECK ("follow_up_events"."actor" in ('bot', 'manager', 'system')),
	CONSTRAINT "follow_up_events_reason_check" CHECK ("follow_up_events"."reason" in ('thinking', 'will_write', 'silent', 'manager')),
	CONSTRAINT "follow_up_events_outcome_check" CHECK ("follow_up_events"."outcome" in ('done', 'wrote', 'answered', 'not_relevant', 'customer_wrote', 'deal_closed'))
);--> statement-breakpoint
ALTER TABLE "follow_ups" DROP CONSTRAINT IF EXISTS "follow_ups_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" DROP CONSTRAINT IF EXISTS "follow_ups_deal_id_deals_id_fk";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" DROP CONSTRAINT IF EXISTS "follow_ups_created_by_managers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_created_by_managers_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" DROP CONSTRAINT IF EXISTS "follow_ups_assignee_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_assignee_id_managers_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" DROP CONSTRAINT IF EXISTS "follow_ups_done_by_managers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_done_by_managers_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_events" DROP CONSTRAINT IF EXISTS "follow_up_events_follow_up_id_follow_ups_id_fk";--> statement-breakpoint
ALTER TABLE "follow_up_events" ADD CONSTRAINT "follow_up_events_follow_up_id_follow_ups_id_fk" FOREIGN KEY ("follow_up_id") REFERENCES "public"."follow_ups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_events" DROP CONSTRAINT IF EXISTS "follow_up_events_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_up_events" ADD CONSTRAINT "follow_up_events_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_up_events" DROP CONSTRAINT IF EXISTS "follow_up_events_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "follow_up_events" ADD CONSTRAINT "follow_up_events_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_ups_open_due_idx" ON "follow_ups" USING btree ("due_on","id") WHERE "follow_ups"."done_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_ups_open_customer_idx" ON "follow_ups" USING btree ("customer_id") WHERE "follow_ups"."done_at" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_ups_customer_id_idx" ON "follow_ups" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_ups_deal_id_idx" ON "follow_ups" USING btree ("deal_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_ups_done_idx" ON "follow_ups" USING btree ("done_at","id") WHERE "follow_ups"."done_at" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_up_events_customer_id_idx" ON "follow_up_events" USING btree ("customer_id","at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_up_events_follow_up_id_idx" ON "follow_up_events" USING btree ("follow_up_id");--> statement-breakpoint
-- The reminders of the deals: a manager's follow-ups, by the time the manager last touched the deal
-- (when the reminder was set is not kept). A closed deal's is done by its close. Once: a run again
-- finds the follow-up of the deal on that day.
WITH moved AS (
  INSERT INTO "follow_ups" ("customer_id", "deal_id", "due_on", "reason", "note", "author",
    "since_at", "done_at", "outcome", "created_at")
  SELECT d.customer_id, d.id, d.reminder_on, 'manager', d.reminder_text, 'manager', d.touched_at,
    CASE WHEN d.stage IN ('returned', 'lost') THEN coalesce(d.closed_at, now()) END,
    CASE WHEN d.stage IN ('returned', 'lost') THEN 'deal_closed' END,
    d.touched_at
  FROM "deals" d
  WHERE d.reminder_on IS NOT NULL AND d.reminder_text IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM "follow_ups" f
      WHERE f.deal_id = d.id AND f.reason = 'manager' AND f.due_on = d.reminder_on
    )
  RETURNING "id", "customer_id", "due_on", "done_at"
)
INSERT INTO "follow_up_events" ("follow_up_id", "customer_id", "at", "kind", "actor", "reason",
  "due_on", "outcome")
SELECT id, customer_id, now(), 'created', 'system', 'manager', due_on, NULL FROM moved
UNION ALL
SELECT id, customer_id, done_at, 'done', 'system', 'manager', due_on, 'deal_closed' FROM moved
WHERE done_at IS NOT NULL;--> statement-breakpoint
CREATE OR REPLACE TRIGGER follow_ups_set_updated_at BEFORE UPDATE ON "follow_ups" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
-- A change of a follow-up tells the panels of its customer (0046): the calendar, the card, the queue.
CREATE OR REPLACE TRIGGER follow_ups_notify_change AFTER INSERT OR UPDATE OR DELETE ON "follow_ups" FOR EACH ROW EXECUTE FUNCTION notify_customer_change();
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0132_not_customer",
      "breakpoints": true
    }
  ]
}
```

Стало:

```json
      "tag": "0132_not_customer",
      "breakpoints": true
    },
    {
      "idx": 123,
      "version": "7",
      "when": 1797346800000,
      "tag": "0133_follow_ups",
      "breakpoints": true
    }
  ]
}
```

`when` `1797346800000` — 15.12.2026 15:00 UTC: позже 0132 (12:00) и не в будущем (тест `migrate.int-spec.ts` «dates the migrations in their order»).

Снимок `apps/api/drizzle/meta/0133_snapshot.json` — `drizzle-kit generate` по новой `schema.ts` в копии папки миграций (в самой папке он записал бы `0123_…` поверх чужого снимка); из копии берётся только снимок, SQL — файл выше (сверяется с тем, что выдал drizzle-kit: те же таблицы, ограничения, ключи и индексы без `IF NOT EXISTS`; перенос, `SET LOCAL` и триггеры — руками):

```bash
S=/tmp/claude-0/s/524875595464/scratchpad/p107/kit && rm -rf "$S" && mkdir -p "$S"
cp -r apps/api/drizzle "$S/drizzle" && rm "$S/drizzle/0133_follow_ups.sql"
node -e "const f='$S/drizzle/meta/_journal.json',j=JSON.parse(require('fs').readFileSync(f));j.entries=j.entries.filter(e=>e.tag!=='0133_follow_ups');require('fs').writeFileSync(f,JSON.stringify(j,null,2))"
REL=$(realpath --relative-to=apps/api "$S/drizzle")
cat > "$S/drizzle.config.ts" <<EOF
import { defineConfig } from 'drizzle-kit';
export default defineConfig({ dialect: 'postgresql', schema: './src/db/schema.ts', out: '$REL', strict: true });
EOF
(cd apps/api && pnpm exec drizzle-kit generate --config "$S/drizzle.config.ts" --name follow_ups)
cp "$S"/drizzle/meta/0123_snapshot.json apps/api/drizzle/meta/0133_snapshot.json
cat "$S"/drizzle/0123_follow_ups.sql
(cd apps/api && pnpm exec drizzle-kit check)
```

Проверка снимка: тот же `generate` в свежей копии с новым снимком 0133 и журналом — «No schema changes, nothing to migrate».

#### Счётчики числа миграций

Правки механические (0133 — ещё одна миграция): к перечню в комментарии — 0133 части 107, число применённых +1. Скрипт из корня репозитория (`python3 bump107.py`; в репозиторий не кладётся); каждая замена проверяет, сколько раз встречается её текст:

```python
# Part 107: the counts of the migrations in the integration tests after migration 0133.
T = 'apps/api/test/'
EDITS = {
    'migrate.int-spec.ts': [
        ('part 104: 0131; part 106: 0132.', 'part 104: 0131; part 106: 0132; part 107: 0133.', 6),
        ('applied: 123', 'applied: 124', 2),
        ("count: '123'", "count: '124'", 4),
        ('applied: 69 }', 'applied: 70 }', 1),
        ('applied: 68 }', 'applied: 69 }', 1),
        ('applied: 63 }', 'applied: 64 }', 1),
        ('applied: 61 }', 'applied: 62 }', 1),
        ('applied: 72 }', 'applied: 73 }', 1),
    ],
    'deals-transfer.int-spec.ts': [
        ('part 104: 0131; part 106: 0132.', 'part 104: 0131; part 106: 0132; part 107: 0133.', 1),
        ('applied: 77 }', 'applied: 78 }', 1),
    ],
    'hotel-tables.int-spec.ts': [
        ('part 106: the mark «Не клиент» (0132).',
         'part 106: the mark «Не клиент» (0132); part 107: the follow-ups (0133).', 1),
        ('expect(reopened).toBe(83);', 'expect(reopened).toBe(84);', 1),
        ('applied: 83 }', 'applied: 84 }', 1),
    ],
    'booking-photos-migration.int-spec.ts': [
        ('0132 of part 106 after it.', '0132 of part 106, 0133 of part 107 after it.', 1),
        ('0132 (part 106).', '0132 (part 106), 0133 (part 107).', 1),
        ('applied: 14 }', 'applied: 15 }', 2),
        ('expect(reopened).toBe(14);', 'expect(reopened).toBe(15);', 1),
    ],
    'two-whatsapp-numbers.int-spec.ts': [
        ('0132, part 106).', '0132, part 106; 0133, part 107).', 1),
        ('applied: 15 }', 'applied: 16 }', 1),
    ],
    'excursion-tours-migration.int-spec.ts': [
        ('part 106: 0132).', 'part 106: 0132; part 107: 0133).', 1),
        ('expect(reopened).toBe(5);', 'expect(reopened).toBe(6);', 1),
        ('applied: 5 }', 'applied: 6 }', 2),
        ('0132 of part 106.', '0132 of part 106, 0133 of part 107.', 1),
    ],
    'excursion-posters-migration.int-spec.ts': [
        ("'0130_excursion_posters_partner')).toBe(3);", "'0130_excursion_posters_partner')).toBe(4);", 1),
        ('// 0130, 0131 of part 104 and 0132 of part 106.',
         '// 0130, 0131 of part 104, 0132 of part 106 and 0133 of part 107.', 1),
        ('applied: 3 }', 'applied: 4 }', 2),
    ],
    'phone-marks-migration.int-spec.ts': [
        ('// 0131 and 0132 of part 106.', '// 0131, 0132 of part 106 and 0133 of part 107.', 2),
        ('applied: 2 }', 'applied: 3 }', 2),
        ("'0131_phone_answered_marks')).toBe(2);", "'0131_phone_answered_marks')).toBe(3);", 1),
    ],
    'not-customer-migration.int-spec.ts': [
        ("expect(await runMigrations(database.url)).toEqual({ applied: 1 });",
         "// 0132 and 0133 of part 107.\n    expect(await runMigrations(database.url)).toEqual({ applied: 2 });", 2),
        ("'0132_not_customer')).toBe(1);", "'0132_not_customer')).toBe(2);", 1),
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

- [ ] **Step 4: Тесты проходят**

Run: контракты — `src/follow-ups.spec.ts`, `src/today.spec.ts`; интеграционные (временный PostgreSQL 16): `test/follow-ups-migration.int-spec.ts`, `test/database.int-spec.ts`, `test/schema.int-spec.ts`, `test/migrate.int-spec.ts`, `test/deals-transfer.int-spec.ts`, `test/hotel-tables.int-spec.ts`, `test/booking-photos-migration.int-spec.ts`, `test/two-whatsapp-numbers.int-spec.ts`, `test/excursion-tours-migration.int-spec.ts`, `test/excursion-posters-migration.int-spec.ts`, `test/phone-marks-migration.int-spec.ts`, `test/not-customer-migration.int-spec.ts`, `test/customer-holder.int-spec.ts`; `cd apps/api && pnpm exec drizzle-kit check`; типы трёх пакетов; eslint и prettier по изменённым файлам.
Expected: PASS; «Everything's fine».

- [ ] **Step 5: Коммит** `feat: the data of the calendar - follow_ups and their history; migration 0133 brings the reminders of the deals over as a manager's follow-ups (stage 10, part 107)`

### Task 2: Слова клиента о сроке — день отметки по часам Бишкека

**Files:**
- Create: `apps/api/src/follow-ups/follow-up-dates.ts`, `apps/api/src/follow-ups/follow-up-dates.spec.ts`

Модель передаёт слова клиента о сроке («через три дня», «в понедельник», «после зарплаты») и, если поняла, дату; день считает код (решение 3): не раньше сегодняшнего дня Бишкека, не дальше 183 дней; непонятное — через 7 дней «примерно»; «подумаю» без срока — через 2 дня.

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/follow-ups/follow-up-dates.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import { botFollowUpDay, dayOfWords } from './follow-up-dates.js';

/** 15.12.2026, a Tuesday. */
const TODAY = '2026-12-15';

/** The day of a follow-up out of the customer's words (stage 10, part 107). */
describe('the day of the customer’s words', () => {
  it.each([
    ['сегодня вечером', '2026-12-15', false],
    ['завтра', '2026-12-16', false],
    ['Послезавтра напишу', '2026-12-17', false],
    ['через три дня', '2026-12-18', false],
    ['через 3 дня', '2026-12-18', false],
    ['через пару дней', '2026-12-17', false],
    ['через несколько дней', '2026-12-18', true],
    ['на днях', '2026-12-18', true],
    ['через неделю', '2026-12-22', false],
    ['через две недели', '2026-12-29', false],
    ['через месяц', '2027-01-15', true],
    ['через полгода', '2027-06-16', true],
    ['в понедельник', '2026-12-21', false],
    ['в пятницу отпишусь', '2026-12-18', false],
    ['во вторник', '2026-12-22', false],
    ['к среде', '2026-12-16', false],
    ['20-го', '2026-12-20', false],
    ['10 числа', '2027-01-10', false],
    ['20 декабря', '2026-12-20', false],
    ['5 января', '2027-01-05', false],
    ['18.12', '2026-12-18', false],
    ['03.01.2027', '2027-01-03', false],
    ['после зарплаты', '2026-12-21', true],
    ['как получу зп', '2026-12-21', true],
    ['в следующем месяце', '2027-01-01', true],
    ['в начале января', '2027-01-01', true],
    ['после праздников', '2027-01-11', true],
    ['после нового года', '2027-01-11', true],
    ['на выходных', '2026-12-19', true],
    ['на следующей неделе', '2026-12-21', true],
    ['в конце недели', '2026-12-18', true],
    ['в конце месяца', '2026-12-25', true],
  ])('«%s» — %s', (words, dueOn, approx) => {
    expect(dayOfWords(words, TODAY)).toEqual({ dueOn, approx });
  });

  it('does not make up a day of words without one', () => {
    for (const words of ['потом', 'позже напишу', 'посоветуюсь с мужем', '']) {
      expect(dayOfWords(words, TODAY)).toBeNull();
    }
  });

  it('does not take other words for a weekday or a date', () => {
    expect(dayOfWords('когда будут средства', TODAY)).toBeNull();
    expect(dayOfWords('через 1.5 месяца', TODAY)).toBeNull();
    expect(dayOfWords('в среду', TODAY)).toEqual({ dueOn: '2026-12-16', approx: false });
    expect(dayOfWords('по средам', TODAY)).toEqual({ dueOn: '2026-12-16', approx: false });
  });

  it('does not fail on a count that is not a day', () => {
    expect(dayOfWords('через 99999999999 дней', TODAY)).toBeNull();
  });

  it('reads the salary and the holidays by the month', () => {
    expect(dayOfWords('после зарплаты', '2026-12-21')).toEqual({
      dueOn: '2027-01-06',
      approx: true,
    });
    expect(dayOfWords('после зарплаты', '2026-12-03')).toEqual({
      dueOn: '2026-12-06',
      approx: true,
    });
    expect(dayOfWords('после праздников', '2027-03-10')).toEqual({
      dueOn: '2027-03-24',
      approx: true,
    });
    expect(dayOfWords('после праздников', '2027-06-10')).toEqual({
      dueOn: '2027-06-17',
      approx: true,
    });
  });
});

describe('the day of a follow-up the bot sets', () => {
  it('«подумаю» without a day — in two days', () => {
    expect(botFollowUpDay({ reason: 'thinking', when: null, date: null }, TODAY)).toEqual({
      dueOn: '2026-12-17',
      approx: false,
    });
  });

  it('the words first, then the model’s date «примерно», else a week «примерно»', () => {
    expect(
      botFollowUpDay({ reason: 'will_write', when: 'в понедельник', date: '2026-12-30' }, TODAY),
    ).toEqual({ dueOn: '2026-12-21', approx: false });
    expect(
      botFollowUpDay(
        { reason: 'will_write', when: 'когда вернусь из командировки', date: '2026-12-25' },
        TODAY,
      ),
    ).toEqual({ dueOn: '2026-12-25', approx: true });
    expect(botFollowUpDay({ reason: 'will_write', when: 'позже', date: null }, TODAY)).toEqual({
      dueOn: '2026-12-22',
      approx: true,
    });
    expect(botFollowUpDay({ reason: 'thinking', when: 'не знаю', date: 'завтра' }, TODAY)).toEqual({
      dueOn: '2026-12-22',
      approx: true,
    });
  });

  it('does not take a day that is not (the 29th of February of a common year)', () => {
    expect(
      botFollowUpDay({ reason: 'will_write', when: 'потом', date: '2027-02-29' }, TODAY),
    ).toEqual({ dueOn: '2026-12-22', approx: true });
  });

  it('never before today, never past six months', () => {
    expect(botFollowUpDay({ reason: 'will_write', when: null, date: '2026-12-01' }, TODAY)).toEqual(
      { dueOn: '2026-12-22', approx: true },
    );
    expect(
      botFollowUpDay({ reason: 'will_write', when: 'через 300 дней', date: null }, TODAY),
    ).toEqual({ dueOn: '2027-06-16', approx: true });
    expect(botFollowUpDay({ reason: 'will_write', when: null, date: '2027-12-01' }, TODAY)).toEqual(
      { dueOn: '2027-06-16', approx: true },
    );
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run src/follow-ups/follow-up-dates.spec.ts`
Expected: FAIL — нет файла `./follow-up-dates.js`.

- [ ] **Step 3: Код**

#### Файл `apps/api/src/follow-ups/follow-up-dates.ts`

```ts
import {
  daysBetween,
  FOLLOW_UP_BOT_DAYS_MAX,
  FOLLOW_UP_THINKING_DAYS,
  FOLLOW_UP_UNCLEAR_DAYS,
  type FollowUpReason,
  monthEnd,
  nextWeekday,
  shiftDay,
  shiftMonths,
  weekdayOf,
} from '@amin/contracts';

/*
 * The day of a follow-up out of the customer's words (stage 10, part 107 — the owner: «напишу
 * позже или через три дня»): the code counts it by the days of Bishkek, never the model — the
 * model passes the words and, if it understood them, a date (a date of the model alone is «about
 * then»). The rules of the dates of the agency: the salary comes on the 5th and the 20th (the day
 * after — the 6th, the 21st); the holidays of the New Year end on the 10th of January, of Nooruz on
 * the 23rd of March.
 */

/** A day, and whether it was worked out of vague words (`approx`: «после зарплаты»). */
export interface FollowUpDay {
  dueOn: string;
  approx: boolean;
}

/** A word on its own: not a part of another (`ср` is not in `срок`). */
const word = (source: string): RegExp => new RegExp(`(?<!\\p{L})(?:${source})(?!\\p{L})`, 'u');

const COUNTS: Record<string, number> = {
  один: 1,
  одну: 1,
  одного: 1,
  два: 2,
  две: 2,
  пару: 2,
  три: 3,
  четыре: 4,
  пять: 5,
  шесть: 6,
  семь: 7,
  восемь: 8,
  девять: 9,
  десять: 10,
};

const WEEKDAYS: readonly (readonly [RegExp, number])[] = [
  [word('понедельник\\p{L}*|пн'), 1],
  [word('вторник\\p{L}*|вт'), 2],
  [word('сред(?:а|е|у|ы|ам)|ср'), 3],
  [word('четверг\\p{L}*|чт'), 4],
  [word('пятниц\\p{L}*|пт'), 5],
  [word('суббот\\p{L}*|сб'), 6],
  [word('воскресень\\p{L}*|вс'), 7],
];

/** The months by the first letters of their names (январ-, феврал-, …). */
const MONTHS: readonly string[] = [
  'январ',
  'феврал',
  'март',
  'апрел',
  'ма[йя]',
  'июн',
  'июл',
  'август',
  'сентябр',
  'октябр',
  'ноябр',
  'декабр',
];

/** `YYYY-MM-DD` of a year, a month (1…12) and a day, the day held to the month's last. */
function dayOf(year: number, month: number, day: number): string {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const last = Number(monthEnd(first).slice(8, 10));
  return `${first.slice(0, 8)}${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** The day `day` of the month of `today` if not past, else of the next month. */
function nextDayOfMonth(today: string, day: number): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const here = dayOf(year, month, day);
  if (here >= today) return here;
  const next = shiftMonths(`${today.slice(0, 7)}-01`, 1);
  return dayOf(Number(next.slice(0, 4)), Number(next.slice(5, 7)), day);
}

/** The day and month (1…12) in the year of `today`, else of the next year if past. */
function nextDate(today: string, month: number, day: number): string {
  const year = Number(today.slice(0, 4));
  const here = dayOf(year, month, day);
  return here >= today ? here : dayOf(year + 1, month, day);
}

/** A count: digits or a word (`три`, `пару`); none — one. */
function countOf(text: string | undefined): number | null {
  if (text === undefined || text === '') return 1;
  if (/^\d{1,4}$/.test(text)) return Number(text);
  return COUNTS[text] ?? null;
}

const exact = (dueOn: string): FollowUpDay => ({ dueOn, approx: false });
const about = (dueOn: string): FollowUpDay => ({ dueOn, approx: true });

/** «Через три дня», «через неделю», «через месяц»: null — no such words. */
function after(text: string, today: string): FollowUpDay | null {
  if (/через\s+пол\s*года/u.test(text)) return about(shiftDay(today, FOLLOW_UP_BOT_DAYS_MAX));
  if (/через\s+несколько\s+(?:дн|сут)/u.test(text)) return about(shiftDay(today, 3));
  const found = /через\s+(?:(\d+|[а-я]+)\s+)?(дн|ден|сут|недел|месяц|мес)/u.exec(text);
  if (found === null) return null;
  const count = countOf(found[1]);
  if (count === null) return null;
  switch (found[2]) {
    case 'недел':
      return exact(shiftDay(today, 7 * count));
    case 'месяц':
    case 'мес':
      return about(shiftMonths(today, count));
    default:
      return exact(shiftDay(today, count));
  }
}

/**
 * The day the words name, counted from `today` (`YYYY-MM-DD` in Bishkek); null — they name none
 * («потом», «позже»).
 */
export function dayOfWords(words: string, today: string): FollowUpDay | null {
  const text = words.toLowerCase().replaceAll('ё', 'е');
  const month = Number(today.slice(5, 7));
  const date = Number(today.slice(8, 10));

  const numeric =
    /(?<!\d)(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?(?!\d|\s*(?:дн|ден|сут|недел|мес|год|час))/u.exec(
      text,
    );
  if (numeric !== null) {
    const [day, inMonth] = [Number(numeric[1]), Number(numeric[2])];
    if (day >= 1 && day <= 31 && inMonth >= 1 && inMonth <= 12) {
      if (numeric[3] === undefined) return exact(nextDate(today, inMonth, day));
      const year = Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]);
      return exact(dayOf(year, inMonth, day));
    }
  }
  const named = new RegExp(`(?<!\\d)(\\d{1,2})\\s+(${MONTHS.join('|')})`, 'u').exec(text);
  if (named !== null) {
    const inMonth = MONTHS.findIndex((name) => new RegExp(`^${name}`, 'u').test(named[2]!)) + 1;
    const day = Number(named[1]);
    if (day >= 1 && day <= 31 && inMonth >= 1) return exact(nextDate(today, inMonth, day));
  }
  const ofMonth = /(?<!\d)(\d{1,2})\s*(?:-?(?:го|ого|е|му)(?!\p{L})|числ)/u.exec(text);
  if (ofMonth !== null) {
    const day = Number(ofMonth[1]);
    if (day >= 1 && day <= 31) return exact(nextDayOfMonth(today, day));
  }
  if (/послезавтра/u.test(text)) return exact(shiftDay(today, 2));
  if (/завтра/u.test(text)) return exact(shiftDay(today, 1));
  const later = after(text, today);
  if (later !== null) return later;
  if (/на\s+днях/u.test(text)) return about(shiftDay(today, 3));
  if (/зарплат|(?<!\p{L})зп(?!\p{L})|аванс/u.test(text)) {
    const sixth = nextDayOfMonth(shiftDay(today, 1), 6);
    const twentyFirst = nextDayOfMonth(shiftDay(today, 1), 21);
    return about(sixth < twentyFirst ? sixth : twentyFirst);
  }
  if (/нов(?:ого|ый)\s+год|(?<!\p{L})нг(?!\p{L})|праздник/u.test(text)) {
    const newYear = /нов(?:ого|ый)\s+год|(?<!\p{L})нг(?!\p{L})/u.test(text);
    if (newYear || (month === 12 && date >= 15) || (month === 1 && date <= 10)) {
      return about(nextDate(shiftDay(today, 1), 1, 11));
    }
    if (month === 3 && date <= 23) return about(nextDate(today, 3, 24));
    return about(shiftDay(today, FOLLOW_UP_UNCLEAR_DAYS));
  }
  if (/следующ\p{L}*\s+недел|на\s+той\s+недел/u.test(text)) return about(nextWeekday(today, 1));
  if (/конц\p{L}*\s+недел/u.test(text)) return about(nextWeekday(today, 5));
  if (/выходн/u.test(text)) {
    return about(weekdayOf(today) === 6 ? shiftDay(today, 1) : nextWeekday(today, 6));
  }
  if (/следующ\p{L}*\s+месяц|начал\p{L}*\s+(?:следующего\s+)?месяц/u.test(text)) {
    return about(shiftMonths(`${today.slice(0, 7)}-01`, 1));
  }
  const monthStartNamed = new RegExp(`начал\\p{L}*\\s+(${MONTHS.join('|')})`, 'u').exec(text);
  if (monthStartNamed !== null) {
    const inMonth =
      MONTHS.findIndex((name) => new RegExp(`^${name}`, 'u').test(monthStartNamed[1]!)) + 1;
    return about(nextDate(shiftDay(today, 1), inMonth, 1));
  }
  if (/конц\p{L}*\s+месяц/u.test(text)) {
    const end = monthEnd(today);
    const target = `${today.slice(0, 8)}25`;
    if (target > today) return about(target);
    return about(end > today ? end : shiftDay(monthEnd(shiftDay(end, 1)), -6));
  }
  for (const [pattern, weekday] of WEEKDAYS) {
    if (pattern.test(text)) return exact(nextWeekday(today, weekday));
  }
  if (/сегодня|вечером/u.test(text)) return exact(today);
  return null;
}

/**
 * The day of a follow-up the bot sets: of the words, else the model's date «about then», else
 * «подумаю» without words in FOLLOW_UP_THINKING_DAYS, else FOLLOW_UP_UNCLEAR_DAYS «about then».
 * Never before today, never past FOLLOW_UP_BOT_DAYS_MAX (held to it «about then»).
 */
export function botFollowUpDay(
  input: { reason: FollowUpReason; when: string | null; date: string | null },
  today: string,
): FollowUpDay {
  const unclear = about(shiftDay(today, FOLLOW_UP_UNCLEAR_DAYS));
  const told = input.when === null || input.when.trim() === '' ? null : input.when;
  const modelDate =
    input.date !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.date) &&
    !Number.isNaN(Date.parse(input.date)) &&
    // A day that is (2027-02-29 is not: Date.parse takes it as the 1st of March).
    shiftDay(input.date, 0) === input.date
      ? about(input.date)
      : null;
  const found =
    (told === null ? null : dayOfWords(told, today)) ??
    modelDate ??
    (told === null && input.reason === 'thinking'
      ? exact(shiftDay(today, FOLLOW_UP_THINKING_DAYS))
      : unclear);
  if (found.dueOn < today) return unclear;
  if (daysBetween(today, found.dueOn) > FOLLOW_UP_BOT_DAYS_MAX) {
    return about(shiftDay(today, FOLLOW_UP_BOT_DAYS_MAX));
  }
  return found;
}
```

- [ ] **Step 4: Тесты проходят**

Run: `pnpm --filter @amin/api exec vitest run src/follow-ups/follow-up-dates.spec.ts`; типы API; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: the day of a follow-up out of the customer's words, by the days of Bishkek (stage 10, part 107)`

### Task 3: API отметок: календарь с фильтрами, счётчик меню, блок клиента; добавить, изменить, «Готово» с итогом, удалить, массово; права

**Files:**
- Create: `apps/api/src/follow-ups/follow-up-refusals.ts`, `apps/api/src/follow-ups/follow-up-rights.ts`, `apps/api/src/follow-ups/follow-ups-reader.ts`, `apps/api/src/follow-ups/follow-ups-store.ts`, `apps/api/src/follow-ups/follow-ups.controller.ts`, `apps/api/test/follow-ups-api.int-spec.ts`
- Modify: `apps/api/src/deals/deals-admin.module.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/test/follow-ups-api.int-spec.ts`

```ts
import {
  CustomerFollowUpsSchema,
  FollowUpBulkResponseSchema,
  FollowUpCountsSchema,
  FollowUpRowSchema,
  FollowUpsResponseSchema,
  followUpToday,
  shiftDay,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { conversations, customers, followUpEvents, followUps } from '../src/db/schema.js';
import { DealWorld } from './support/deal-world.js';

const TODAY = followUpToday();
const day = (days: number) => shiftDay(TODAY, days);
const MISSING = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d99';

/*
 * The API of the follow-ups (stage 10, part 107): a manager adds one, the calendar reads them by
 * the day and the filters, the menu counts today's and the overdue, the card shows the open ones,
 * the done ones and the history; a manager changes, marks done, deletes one — their own customers'
 * and nobody's, an administrator everybody's — and many at once.
 */
describe('the API of the follow-ups', () => {
  let world: DealWorld;

  const call = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    options: { as?: (typeof world)['manager'] | null; body?: object } = {},
  ) => world.call(method, url, options);
  const list = async (query: string, as = world.admin) => {
    const response = await call('GET', `/follow-ups?${query}`, { as });
    expect(response.statusCode).toBe(200);
    return FollowUpsResponseSchema.parse(response.json());
  };
  const idsOf = async (query: string, as = world.admin) =>
    (await list(query, as)).rows.map((row) => row.id);
  const insert = async (customerId: string, values: Partial<typeof followUps.$inferInsert>) => {
    const [row] = await world.db
      .insert(followUps)
      .values({ customerId, dueOn: TODAY, reason: 'manager', author: 'manager', ...values })
      .returning({ id: followUps.id });
    return row!.id;
  };
  const ofCustomer = async (customerId: string, as = world.manager) => {
    const response = await call('GET', `/follow-ups/customers/${customerId}`, { as });
    expect(response.statusCode).toBe(200);
    return CustomerFollowUpsSchema.parse(response.json());
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  it('adds a manager’s follow-up: the deal, the conversation, who writes, the history', async () => {
    const deal = await world.deal('offers_shown', [], { assignedManagerId: null });

    const response = await call('POST', '/follow-ups', {
      body: {
        customerId: deal.customerId,
        dueOn: day(1),
        dueTime: '15:00',
        reason: 'manager',
        note: '  Перезвонить после обеда ',
      },
    });

    expect(response.statusCode).toBe(201);
    const me = { id: world.manager.manager.id, name: world.manager.manager.name };
    expect(FollowUpRowSchema.parse(response.json())).toMatchObject({
      dueOn: day(1),
      dueTime: '15:00',
      reason: 'manager',
      approx: false,
      note: 'Перезвонить после обеда',
      author: 'manager',
      // Nobody held the customer: the manager who set it writes.
      holder: me,
      assignee: me,
      createdBy: me,
      doneAt: null,
      conversationId: deal.conversation.id,
      channel: 'whatsapp',
      deal: { id: deal.id, stage: 'offers_shown' },
      canChange: true,
      canDelete: true,
    });
    const card = await ofCustomer(deal.customerId);
    expect(card.open).toHaveLength(1);
    expect(card.history).toMatchObject([
      { kind: 'created', actor: 'manager', manager: me, reason: 'manager', dueOn: day(1) },
    ]);

    // A customer the administrator holds: the administrator writes, whoever set it.
    const held = await world.deal('discovery', [], { assignedManagerId: world.admin.manager.id });
    const other = await call('POST', '/follow-ups', {
      body: { customerId: held.customerId, dueOn: day(2), reason: 'thinking' },
    });
    expect(FollowUpRowSchema.parse(other.json())).toMatchObject({
      holder: { id: world.admin.manager.id },
      assignee: null,
      canChange: false,
      canDelete: false,
    });
  });

  it('refuses a past or too far day, an unknown manager, a customer erased, not one, missing', async () => {
    const deal = await world.deal('discovery');
    const add = (body: object) =>
      call('POST', '/follow-ups', {
        body: { customerId: deal.customerId, dueOn: day(1), reason: 'manager', ...body },
      });

    for (const [body, status, code] of [
      [{ dueOn: day(-1) }, 400, 'FOLLOW_UP_BAD_DAY'],
      [{ dueOn: day(731) }, 400, 'FOLLOW_UP_BAD_DAY'],
      [{ assigneeId: MISSING }, 400, 'FOLLOW_UP_MANAGER_UNKNOWN'],
      [{ customerId: MISSING }, 404, 'FOLLOW_UP_CUSTOMER_NOT_FOUND'],
    ] as const) {
      const response = await add(body);
      expect(response.statusCode).toBe(status);
      expect(world.codeOf(response)).toBe(code);
    }
    await world.db
      .update(customers)
      .set({ notCustomer: 'spam', notCustomerAt: new Date() })
      .where(eq(customers.id, deal.customerId));
    expect(world.codeOf(await add({}))).toBe('FOLLOW_UP_NOT_CUSTOMER');
    await world.db
      .update(customers)
      .set({ notCustomer: null, notCustomerAt: null, erasedAt: new Date() })
      .where(eq(customers.id, deal.customerId));
    expect(world.codeOf(await add({}))).toBe('FOLLOW_UP_CUSTOMER_ERASED');
    expect((await call('GET', '/follow-ups', { as: null })).statusCode).toBe(401);
  });

  describe('the calendar', () => {
    let today: string;
    let overdue: string;
    let later: string;
    let done: string;

    beforeEach(async () => {
      // Today: the bot's «Думает», nobody holds the customer, a deal to Turkey.
      const thinking = await world.deal('offers_shown', [], {
        assignedManagerId: null,
        destination: 'Турция, Анталья',
      });
      await world.db
        .update(conversations)
        .set({ lastCustomerMessageAt: new Date('2026-12-01T10:00:00Z') })
        .where(eq(conversations.id, thinking.conversation.id));
      today = await insert(thinking.customerId, {
        reason: 'thinking',
        author: 'bot',
        dealId: thinking.id,
      });
      // Yesterday, overdue: the manager's customer promised to write; a lead of a hotel.
      const promised = await world.deal('lead', ['new'], {
        assignedManagerId: world.manager.manager.id,
        destination: 'ОАЭ',
      });
      overdue = await insert(promised.customerId, { dueOn: day(-1), reason: 'will_write' });
      // In three days, at 10:00: the administrator's customer, Instagram.
      const instagram = await world.fixtures.conversation({ channel: 'instagram', name: 'Инста' });
      await world.holder(instagram.customerId, world.admin.manager.id);
      later = await insert(instagram.customerId, { dueOn: day(3), dueTime: '10:00' });
      // Done yesterday.
      const quiet = await world.deal('discovery', [], { assignedManagerId: null });
      done = await insert(quiet.customerId, {
        dueOn: day(-2),
        doneAt: new Date(Date.now() - 86_400_000),
        outcome: 'answered',
      });
      // Out of the calendar: a customer in the archive, a follow-up of a deal since closed.
      const archived = await world.deal('discovery');
      await world.db
        .update(customers)
        .set({ archivedAt: new Date() })
        .where(eq(customers.id, archived.customerId));
      await insert(archived.customerId, {});
      const lost = await world.deal('lost');
      await insert(lost.customerId, { dealId: lost.id });
    });

    it('reads today, the overdue, a week, the done ones', async () => {
      expect(await idsOf(`scope=all&from=${TODAY}&to=${TODAY}`)).toEqual([today]);
      expect(await idsOf('scope=all&overdue=1')).toEqual([overdue]);
      expect(await idsOf(`scope=all&from=${day(-1)}&to=${day(6)}`)).toEqual([
        overdue,
        today,
        later,
      ]);
      expect(await idsOf(`scope=all&status=done&from=${day(-3)}&to=${TODAY}`)).toEqual([done]);
      const page = await list(`scope=all&from=${day(-1)}&to=${day(6)}&limit=1`);
      expect(page.rows).toHaveLength(1);
      expect(page.more).toBe(true);
      expect(page.today).toBe(TODAY);
    });

    it('filters by the manager, the reason, the channel, the stage, the place, the scope', async () => {
      const week = `from=${day(-1)}&to=${day(6)}`;
      expect(await idsOf(`scope=all&${week}&reason=will_write`)).toEqual([overdue]);
      expect(await idsOf(`scope=all&${week}&channel=instagram`)).toEqual([later]);
      expect(await idsOf(`scope=all&${week}&stage=lead`)).toEqual([overdue]);
      expect(await idsOf(`scope=all&${week}&destination=${encodeURIComponent('Турц')}`)).toEqual([
        today,
      ]);
      expect(await idsOf(`scope=all&${week}&manager=none`)).toEqual([today]);
      expect(await idsOf(`scope=all&${week}&manager=${world.manager.manager.id}`)).toEqual([
        overdue,
      ]);
      // A manager's own and nobody's.
      expect(await idsOf(week, world.manager)).toEqual([overdue, today]);
    });

    it('shows what the customer was offered and since when they are silent', async () => {
      const rows = (await list(`scope=all&from=${day(-1)}&to=${TODAY}`)).rows;
      expect(rows.find((row) => row.id === overdue)?.offer).toMatchObject({
        source: 'lead',
        hotel: 'Hotel 1',
        price: 1_000,
        currency: 'USD',
      });
      const thinking = rows.find((row) => row.id === today);
      expect(thinking?.offer).toBeNull();
      expect(thinking?.lastCustomerMessageAt).toBe('2026-12-01T10:00:00.000Z');
      expect(thinking?.deal?.destination).toBe('Турция, Анталья');
    });

    it('counts today and the overdue of the scope', async () => {
      const counts = async (scope: string, as = world.admin) => {
        const response = await call('GET', `/follow-ups/counts?scope=${scope}`, { as });
        return FollowUpCountsSchema.parse(response.json());
      };
      expect(await counts('all')).toEqual({ today: 1, overdue: 1 });
      expect(await counts('mine_or_none', world.manager)).toEqual({ today: 1, overdue: 1 });
      expect(await counts('mine_or_none', world.admin)).toEqual({ today: 1, overdue: 0 });
    });

    it('changes the day, the time and the words: the bot’s becomes a manager’s', async () => {
      const response = await call('PATCH', `/follow-ups/${today}`, {
        body: { dueOn: day(2), dueTime: '10:30', note: 'Спросить про отель' },
      });

      expect(response.statusCode).toBe(200);
      expect(FollowUpRowSchema.parse(response.json())).toMatchObject({
        dueOn: day(2),
        dueTime: '10:30',
        note: 'Спросить про отель',
        author: 'manager',
        approx: false,
      });
      const events = await world.db
        .select()
        .from(followUpEvents)
        .where(eq(followUpEvents.followUpId, today));
      expect(events).toMatchObject([
        { kind: 'changed', actor: 'manager', dueOn: day(2), fromDueOn: TODAY },
      ]);
      // The same again: nothing changes, nothing is written.
      await call('PATCH', `/follow-ups/${today}`, { body: { dueOn: day(2) } });
      expect(
        await world.db.select().from(followUpEvents).where(eq(followUpEvents.followUpId, today)),
      ).toHaveLength(1);
      const past = await call('PATCH', `/follow-ups/${today}`, { body: { dueOn: day(-1) } });
      expect(world.codeOf(past)).toBe('FOLLOW_UP_BAD_DAY');
    });

    it('marks one done with its outcome; a done one is not changed', async () => {
      const response = await call('POST', `/follow-ups/${overdue}/done`, {
        body: { outcome: 'wrote' },
      });

      expect(response.statusCode).toBe(200);
      expect(FollowUpRowSchema.parse(response.json())).toMatchObject({
        outcome: 'wrote',
        doneBy: { id: world.manager.manager.id },
      });
      expect(await idsOf('scope=all&overdue=1')).toEqual([]);
      const again = await call('PATCH', `/follow-ups/${overdue}`, { body: { dueOn: day(1) } });
      expect(again.statusCode).toBe(409);
      expect(world.codeOf(again)).toBe('FOLLOW_UP_DONE');
      expect((await call('POST', `/follow-ups/${overdue}/done`, { body: {} })).statusCode).toBe(
        200,
      );
    });

    it('lets a manager change their own and nobody’s, an administrator everybody’s', async () => {
      for (const [method, url, body] of [
        ['PATCH', `/follow-ups/${later}`, { note: 'x' }],
        ['POST', `/follow-ups/${later}/done`, {}],
        ['DELETE', `/follow-ups/${later}`, undefined],
      ] as const) {
        const response = await call(method, url, body === undefined ? {} : { body });
        expect(response.statusCode).toBe(403);
        expect(world.codeOf(response)).toBe('FOLLOW_UP_FORBIDDEN');
      }
      expect(
        (await call('PATCH', `/follow-ups/${later}`, { as: world.admin, body: { note: 'x' } }))
          .statusCode,
      ).toBe(200);
    });

    it('deletes the bot’s and one’s own; the history keeps the entry', async () => {
      const response = await call('DELETE', `/follow-ups/${today}`);

      expect(response.statusCode).toBe(204);
      const [customer] = await world.db
        .select({ id: followUpEvents.customerId })
        .from(followUpEvents)
        .where(eq(followUpEvents.kind, 'deleted'));
      const card = await ofCustomer(customer!.id);
      expect(card.open).toEqual([]);
      expect(card.history).toMatchObject([
        { kind: 'deleted', followUpId: null, manager: { id: world.manager.manager.id } },
      ]);
      // An administrator's follow-up of nobody's customer: changed by a manager, not deleted.
      const admins = await world.deal('discovery', [], { assignedManagerId: null });
      const made = FollowUpRowSchema.parse(
        (
          await call('POST', '/follow-ups', {
            as: world.admin,
            body: {
              customerId: admins.customerId,
              dueOn: day(1),
              reason: 'manager',
              assigneeId: null,
            },
          })
        ).json(),
      );
      expect(made).toMatchObject({ holder: null, canChange: true, canDelete: true });
      expect((await call('DELETE', `/follow-ups/${made.id}`)).statusCode).toBe(403);
      expect((await call('DELETE', `/follow-ups/${made.id}`, { as: world.admin })).statusCode).toBe(
        204,
      );
    });

    it('moves, marks done and assigns many at once; another’s are left', async () => {
      const bulk = async (body: object, as = world.manager) =>
        FollowUpBulkResponseSchema.parse(
          (await call('POST', '/follow-ups/bulk', { as, body })).json(),
        );

      expect(
        await bulk({ ids: [today, overdue, later], action: { kind: 'shift', days: 1 } }),
      ).toEqual({ changed: 2, skipped: 1 });
      // One day: by the time each was set.
      expect(await idsOf(`scope=all&from=${day(1)}&to=${day(1)}`)).toEqual([today, overdue]);
      expect(
        await bulk({ ids: [today, overdue, later, MISSING], action: { kind: 'done' } }),
      ).toEqual({ changed: 2, skipped: 2 });
      // A done one is not changed by a move.
      expect(await bulk({ ids: [today], action: { kind: 'shift', days: 1 } })).toEqual({
        changed: 0,
        skipped: 1,
      });
      expect(
        await bulk(
          { ids: [later], action: { kind: 'assign', assigneeId: world.manager.manager.id } },
          world.admin,
        ),
      ).toEqual({ changed: 1, skipped: 0 });
      expect(await idsOf(`from=${day(3)}&to=${day(3)}`, world.manager)).toEqual([later]);
      expect(await bulk({ ids: [later], action: { kind: 'move', dueOn: day(10) } })).toEqual({
        changed: 1,
        skipped: 0,
      });
    });
  });
});
```

- [ ] **Step 2: Тесты падают**

Run (временный PostgreSQL 16): `test/follow-ups-api.int-spec.ts`
Expected: FAIL — маршрутов нет (`404` вместо `201`/`200`).

- [ ] **Step 3: Код**

#### Файл `apps/api/src/follow-ups/follow-up-refusals.ts`

```ts
import { FollowUpErrorCode } from '@amin/contracts';
import { HttpException, HttpStatus } from '@nestjs/common';

const REFUSALS = {
  missing: [HttpStatus.NOT_FOUND, FollowUpErrorCode.notFound, 'No such follow-up'],
  customer_missing: [HttpStatus.NOT_FOUND, FollowUpErrorCode.customerNotFound, 'No such customer'],
  customer_erased: [
    HttpStatus.CONFLICT,
    FollowUpErrorCode.customerErased,
    "The customer's data were erased",
  ],
  not_customer: [
    HttpStatus.CONFLICT,
    FollowUpErrorCode.notCustomer,
    'The contact is marked as not a customer',
  ],
  done: [HttpStatus.CONFLICT, FollowUpErrorCode.done, 'The follow-up is done'],
  bad_day: [HttpStatus.BAD_REQUEST, FollowUpErrorCode.badDay, 'The day is past or too far'],
  manager_unknown: [
    HttpStatus.BAD_REQUEST,
    FollowUpErrorCode.managerUnknown,
    'No such active manager',
  ],
  forbidden: [HttpStatus.FORBIDDEN, FollowUpErrorCode.forbidden, "Another manager's follow-up"],
} as const;

export type FollowUpRefusal = keyof typeof REFUSALS;

/** The error of a refused change of a follow-up: the code tells the panel why. */
export function followUpRefusal(reason: FollowUpRefusal): HttpException {
  const [status, errorCode, message] = REFUSALS[reason];
  return new HttpException(message, status, { errorCode });
}

/** Whether a value is a refusal and not a result. */
export function isRefusal(value: unknown): value is FollowUpRefusal {
  return typeof value === 'string' && value in REFUSALS;
}
```

#### Файл `apps/api/src/follow-ups/follow-up-rights.ts`

```ts
import type { ManagerRole } from '@amin/contracts';

/** Who asks: a manager and their role. */
export interface Actor {
  readonly id: string;
  readonly role: ManagerRole;
}

/** Who writes and whether that manager still works: as the queue «Нужно действие» counts it. */
export interface HolderOf {
  readonly holderId: string | null;
  readonly holderActive: boolean | null;
}

/**
 * A manager changes the follow-ups of their own customers and of nobody's (a switched-off
 * manager's are nobody's, stage 8, part 8); an administrator — everybody's (stage 10, part 107: «как
 * в «Нужно действие»).
 */
export function mayChange(actor: Actor, holder: HolderOf): boolean {
  return (
    actor.role === 'admin' ||
    holder.holderId === null ||
    holder.holderId === actor.id ||
    holder.holderActive === false
  );
}

/**
 * A wrong follow-up is deleted by an administrator, any; by a manager — their own and the bot's of
 * the customers they may change.
 */
export function mayDelete(
  actor: Actor,
  row: HolderOf & { readonly author: 'bot' | 'manager'; readonly createdBy: string | null },
): boolean {
  if (actor.role === 'admin') return true;
  return mayChange(actor, row) && (row.author === 'bot' || row.createdBy === actor.id);
}
```

#### Файл `apps/api/src/follow-ups/follow-ups-reader.ts`

```ts
import {
  type CustomerFollowUps,
  type DealStage,
  FOLLOW_UP_CARD_DONE_MAX,
  FOLLOW_UP_CARD_EVENTS_MAX,
  FOLLOW_UP_TIME_ZONE,
  type FollowUpActor,
  type FollowUpAuthor,
  type FollowUpCounts,
  type FollowUpCountsQuery,
  type FollowUpEvent,
  type FollowUpEventKind,
  type FollowUpOutcome,
  type FollowUpReason,
  type FollowUpRow,
  type FollowUpsQuery,
  type FollowUpsResponse,
  followUpToday,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { contains } from '../customers/customer-search.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import type { Channel } from '../db/schema.js';
import { inAudience } from '../deals/today-sources/today-source.js';
import { type Actor, mayChange, mayDelete } from './follow-up-rights.js';

/*
 * What the calendar, the card of a customer and the menu read of the follow-ups (stage 10, part
 * 107): one query of the page of rows — the follow-up, its customer, the open deal (else the deal
 * of the follow-up, else the newest), the conversation to write in — and, for the page only, the
 * names, what the customer was offered and their latest message. Nothing is written.
 */

/** A time as the API gives it (ISO 8601 in UTC), whatever the settings of the connection. */
const iso = (time: SQL) =>
  sql`to_char(${time} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/** The customer is in the CRM: not erased, not in the archive, not «Не клиент» (part 106). */
export const LIVE_CUSTOMER = sql`c.erased_at is null and c.archived_at is null and c.not_customer is null`;
/**
 * An open follow-up whose deal, if any, is open: one whose deal closed ended with it — FollowUpSweep
 * writes so within a minute, the reads do not wait for it.
 */
export const OPEN_FOLLOW_UP = sql`f.done_at is null and (f.deal_id is null or exists (select 1 from deals x where x.id = f.deal_id and x.stage not in ('returned', 'lost')))`;
/** Who writes: the manager chosen, else the customer's holder. */
export const HOLDER = sql<string | null>`coalesce(f.assignee_id, c.manager_id)`;
/** Today in Bishkek, in SQL. */
export const TODAY_SQL = sql`(now() at time zone ${FOLLOW_UP_TIME_ZONE})::date`;

/** A row of the page as the query gives it. */
interface RowOfDb extends Record<string, unknown> {
  id: string;
  dueOn: string;
  dueTime: string | null;
  reason: FollowUpReason;
  approx: boolean;
  note: string | null;
  author: FollowUpAuthor;
  setAt: string;
  createdAt: string;
  doneAt: string | null;
  outcome: FollowUpOutcome | null;
  createdById: string | null;
  createdByName: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  holderId: string | null;
  holderName: string | null;
  holderActive: boolean | null;
  doneById: string | null;
  doneByName: string | null;
  customerId: string;
  name: string | null;
  manualName: string | null;
  phone: string | null;
  contactName: string | null;
  whatsappName: string | null;
  avatarKey: string | null;
  profileCheckedMs: number | null;
  erasedAt: string | null;
  dealId: string | null;
  stage: DealStage | null;
  destination: string | null;
  tripFrom: string | null;
  tripTo: string | null;
  amount: number | null;
  currency: string | null;
  dealClosedAt: string | null;
  conversationId: string | null;
  channel: Channel | null;
  lastCustomerMessageAt: string | null;
  leadHotel: string | null;
  leadCheckIn: string | null;
  leadNights: number | null;
  leadPrice: number | null;
  leadCurrency: string | null;
  shownHotel: string | null;
  shownCheckIn: string | null;
  shownNights: number | null;
  shownPrice: number | null;
  shownCurrency: string | null;
}

/** The order of the rows: the open ones by their day and time, the done ones newest first. */
export type RowsOrder = 'due' | 'done';

const INNER_ORDER: Record<RowsOrder, SQL> = {
  due: sql`f.due_on, f.due_time nulls last, f.since_at, f.id`,
  done: sql`f.done_at desc, f.id desc`,
};
const OUTER_ORDER: Record<RowsOrder, SQL> = {
  due: sql`page.sort_due, page.sort_time nulls last, page.sort_since, page.id`,
  done: sql`page.sort_done desc, page.id desc`,
};

/**
 * The rows under `where` (over `f` — the follow-up, `c` — the customer, `d` — the deal, `v` — the
 * conversation), in `order`, at most `limit`; what is shown of them is read for these alone.
 */
export function followUpRowsSql(where: SQL, order: RowsOrder, limit: number): SQL {
  return sql`select page.*,
      hm.name as "holderName", hm.active as "holderActive", am.name as "assigneeName",
      cm.name as "createdByName", dm.name as "doneByName",
      ${iso(sql`(select max(w.last_customer_message_at) from conversations w where w.customer_id = page."customerId")`)} as "lastCustomerMessageAt",
      ld.hotel as "leadHotel", ld.check_in as "leadCheckIn", ld.nights as "leadNights",
      ld.price as "leadPrice", ld.currency as "leadCurrency",
      sh.hotel as "shownHotel", sh.check_in as "shownCheckIn", sh.nights as "shownNights",
      sh.price as "shownPrice", sh.currency as "shownCurrency"
    from (
      select f.id, f.due_on::text as "dueOn", f.due_time as "dueTime", f.reason, f.approx, f.note,
        f.author, ${iso(sql`f.since_at`)} as "setAt", ${iso(sql`f.created_at`)} as "createdAt",
        ${iso(sql`f.done_at`)} as "doneAt", f.outcome, f.created_by as "createdById",
        f.assignee_id as "assigneeId", f.done_by as "doneById", ${HOLDER} as "holderId",
        c.id as "customerId", c.name, c.manual_name as "manualName", c.phone,
        c.contact_name as "contactName", c.whatsapp_name as "whatsappName",
        c.avatar_key as "avatarKey",
        floor(extract(epoch from c.profile_checked_at) * 1000)::float8 as "profileCheckedMs",
        ${iso(sql`c.erased_at`)} as "erasedAt",
        d.id as "dealId", d.stage, d.destination, d.trip_from::text as "tripFrom",
        d.trip_to::text as "tripTo", d.amount::float8 as amount, d.currency,
        ${iso(sql`d.closed_at`)} as "dealClosedAt",
        v.id as "conversationId", v.channel,
        f.due_on as sort_due, f.due_time as sort_time, f.since_at as sort_since,
        f.done_at as sort_done
      from follow_ups f
      join customers c on c.id = f.customer_id
      left join lateral (
        select d.id, d.stage, d.destination, d.trip_from, d.trip_to, d.amount, d.currency,
          d.closed_at, d.conversation_id
        from deals d where d.customer_id = f.customer_id
        order by (d.stage not in ('returned', 'lost')) desc, (d.id = f.deal_id) desc nulls last,
          d.created_at desc, d.id desc
        limit 1
      ) d on true
      left join conversations v on v.id = coalesce(d.conversation_id, (
        select w.id from conversations w where w.customer_id = f.customer_id
        order by w.last_message_at desc nulls last, w.id desc limit 1))
      where ${where}
      order by ${INNER_ORDER[order]}
      limit ${limit}
    ) page
    left join managers hm on hm.id = page."holderId"
    left join managers am on am.id = page."assigneeId"
    left join managers cm on cm.id = page."createdById"
    left join managers dm on dm.id = page."doneById"
    left join lateral (
      select coalesce(l.hotel_name, o.hotel_name, '') as hotel,
        (coalesce(l.check_in, o.check_in))::text as check_in,
        (coalesce(l.nights, o.nights))::int as nights,
        (coalesce(l.amount, l.price_at_recheck, case when l.offer_id is not null then l.price_at_search end))::float8 as price,
        l.currency
      from leads l left join offers o on o.id = l.offer_id
      where l.customer_id = page."customerId"
      order by l.created_at desc, l.id desc
      limit 1
    ) ld on true
    left join lateral (
      select o.hotel_name as hotel, o.check_in::text as check_in, o.nights::int as nights,
        o.price::float8 as price, o.currency
      from conversation_offers s
      join conversations w on w.id = s.conversation_id
      join offers o on o.id = s.offer_id
      where w.customer_id = page."customerId"
      order by s.shown_at desc, s.id desc
      limit 1
    ) sh on true
    order by ${OUTER_ORDER[order]}`;
}

/** A row as the API gives it, with what `actor` may do to it. */
export function rowOf(row: RowOfDb, actor: Actor): FollowUpRow {
  const ref = (id: string | null, name: string | null) =>
    id === null || name === null ? null : { id, name };
  const offer =
    row.leadHotel !== null
      ? {
          source: 'lead' as const,
          hotel: row.leadHotel,
          checkIn: row.leadCheckIn,
          nights: row.leadNights,
          price: row.leadPrice,
          currency: row.leadCurrency,
        }
      : row.shownHotel !== null
        ? {
            source: 'offer' as const,
            hotel: row.shownHotel,
            checkIn: row.shownCheckIn,
            nights: row.shownNights,
            price: row.shownPrice,
            currency: row.shownCurrency,
          }
        : null;
  return {
    id: row.id,
    dueOn: row.dueOn,
    dueTime: row.dueTime,
    reason: row.reason,
    approx: row.approx,
    note: row.note,
    author: row.author,
    setAt: row.setAt,
    createdAt: row.createdAt,
    holder: ref(row.holderId, row.holderName),
    assignee: ref(row.assigneeId, row.assigneeName),
    createdBy: ref(row.createdById, row.createdByName),
    doneAt: row.doneAt,
    outcome: row.outcome,
    doneBy: ref(row.doneById, row.doneByName),
    customer: {
      id: row.customerId,
      name: row.name,
      manualName: row.manualName,
      phone: row.phone,
      contactName: row.contactName,
      whatsappName: row.whatsappName,
      avatarUrl: avatarUrlOf(
        row.customerId,
        row.avatarKey,
        row.profileCheckedMs === null ? null : new Date(row.profileCheckedMs),
      ),
      erasedAt: row.erasedAt,
    },
    conversationId: row.conversationId,
    channel: row.channel,
    deal:
      row.dealId === null || row.stage === null
        ? null
        : {
            id: row.dealId,
            stage: row.stage,
            destination: row.destination,
            tripFrom: row.tripFrom,
            tripTo: row.tripTo,
            amount: row.amount,
            currency: row.currency,
            closedAt: row.dealClosedAt,
          },
    offer,
    lastCustomerMessageAt: row.lastCustomerMessageAt,
    canChange: mayChange(actor, row),
    canDelete: mayDelete(actor, { ...row, createdBy: row.createdById }),
  };
}

/** The conditions of the filters of the calendar, over the query of followUpRowsSql. */
function filtersOf(query: FollowUpsQuery, actor: Actor, today: string): SQL[] {
  const day = sql`(f.done_at at time zone ${FOLLOW_UP_TIME_ZONE})::date`;
  const conditions: (SQL | undefined)[] = [
    LIVE_CUSTOMER,
    query.status === 'open' ? OPEN_FOLLOW_UP : sql`f.done_at is not null`,
    query.from === undefined
      ? undefined
      : query.status === 'open'
        ? sql`f.due_on >= ${query.from}::date`
        : sql`${day} >= ${query.from}::date`,
    query.to === undefined
      ? undefined
      : query.status === 'open'
        ? sql`f.due_on <= ${query.to}::date`
        : sql`${day} <= ${query.to}::date`,
    query.overdue === undefined || query.status !== 'open'
      ? undefined
      : sql`f.due_on < ${today}::date`,
    inAudience({ scope: query.scope, managerId: actor.id }, HOLDER),
    query.manager === undefined
      ? undefined
      : query.manager === 'none'
        ? sql`${HOLDER} is null`
        : sql`${HOLDER} = ${query.manager}::uuid`,
    query.reason === undefined ? undefined : sql`f.reason = ${query.reason}`,
    query.channel === undefined ? undefined : sql`v.channel = ${query.channel}`,
    query.stage === undefined ? undefined : sql`d.stage = ${query.stage}`,
    query.destination === undefined
      ? undefined
      : sql`d.destination ilike ${contains(query.destination)}`,
  ];
  return conditions.filter((condition) => condition !== undefined);
}

const and = (conditions: readonly SQL[]): SQL => sql.join([...conditions], sql` and `);

@Injectable()
export class FollowUpsReader {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The calendar: the rows under the filters, at most `limit`, and whether there are more. */
  async list(query: FollowUpsQuery, actor: Actor): Promise<FollowUpsResponse> {
    const today = followUpToday();
    const rows = await this.#rows(
      and(filtersOf(query, actor, today)),
      query.status === 'open' ? 'due' : 'done',
      query.limit + 1,
    );
    return {
      rows: rows.slice(0, query.limit).map((row) => rowOf(row, actor)),
      more: rows.length > query.limit,
      today,
    };
  }

  /**
   * The count of the menu (stage 10, part 107: «сегодня + просрочено»): the open follow-ups of today
   * and before, of the scope.
   */
  async counts(query: FollowUpCountsQuery, actor: Actor): Promise<FollowUpCounts> {
    const today = followUpToday();
    const audience = inAudience({ scope: query.scope, managerId: actor.id }, HOLDER);
    const result = await withoutCustomerData('count the follow-ups', () =>
      this.db.execute<{ today: number; overdue: number }>(sql`
        select count(*) filter (where f.due_on = ${today}::date)::int as today,
          count(*) filter (where f.due_on < ${today}::date)::int as overdue
        from follow_ups f
        join customers c on c.id = f.customer_id
        where f.due_on <= ${today}::date and ${OPEN_FOLLOW_UP} and ${LIVE_CUSTOMER}
          ${audience === undefined ? sql`` : sql`and ${audience}`}`),
    );
    const [row] = result.rows;
    return { today: Number(row?.today ?? 0), overdue: Number(row?.overdue ?? 0) };
  }

  /** One follow-up, whatever its state and customer; undefined — none. */
  async one(id: string, actor: Actor): Promise<FollowUpRow | undefined> {
    const [row] = await this.#rows(sql`f.id = ${id}::uuid`, 'due', 1);
    return row === undefined ? undefined : rowOf(row, actor);
  }

  /** The block of the card of a customer: the open ones, the latest done ones, the history. */
  async ofCustomer(customerId: string, actor: Actor): Promise<CustomerFollowUps> {
    const ofCustomer = sql`f.customer_id = ${customerId}::uuid`;
    const [open, done, history] = await Promise.all([
      this.#rows(and([ofCustomer, OPEN_FOLLOW_UP]), 'due', FOLLOW_UP_CARD_EVENTS_MAX),
      this.#rows(and([ofCustomer, sql`f.done_at is not null`]), 'done', FOLLOW_UP_CARD_DONE_MAX),
      this.#history(customerId),
    ]);
    return {
      open: open.map((row) => rowOf(row, actor)),
      done: done.map((row) => rowOf(row, actor)),
      history,
      today: followUpToday(),
    };
  }

  async #rows(where: SQL, order: RowsOrder, limit: number): Promise<RowOfDb[]> {
    const result = await withoutCustomerData('read the follow-ups', () =>
      this.db.execute<RowOfDb>(followUpRowsSql(where, order, limit)),
    );
    return result.rows;
  }

  async #history(customerId: string): Promise<FollowUpEvent[]> {
    const result = await withoutCustomerData('read the history of the follow-ups', () =>
      this.db.execute<{
        id: string;
        followUpId: string | null;
        at: string;
        kind: FollowUpEventKind;
        actor: FollowUpActor;
        managerId: string | null;
        managerName: string | null;
        reason: FollowUpReason | null;
        dueOn: string | null;
        fromDueOn: string | null;
        outcome: FollowUpOutcome | null;
      }>(sql`
        select e.id, e.follow_up_id as "followUpId", ${iso(sql`e.at`)} as at, e.kind, e.actor,
          e.manager_id as "managerId", m.name as "managerName", e.reason,
          e.due_on::text as "dueOn", e.from_due_on::text as "fromDueOn", e.outcome
        from follow_up_events e
        left join managers m on m.id = e.manager_id
        where e.customer_id = ${customerId}::uuid
        order by e.at desc, e.id desc
        limit ${FOLLOW_UP_CARD_EVENTS_MAX}`),
    );
    return result.rows.map(({ managerId, managerName, ...event }) => ({
      ...event,
      manager:
        managerId === null || managerName === null ? null : { id: managerId, name: managerName },
    }));
  }
}
```

#### Файл `apps/api/src/follow-ups/follow-ups-store.ts`

```ts
import {
  daysBetween,
  FOLLOW_UP_DAYS_MAX,
  type FollowUpBulkAction,
  type FollowUpBulkResponse,
  type FollowUpCreate,
  type FollowUpManagerOutcome,
  type FollowUpUpdate,
  followUpToday,
  shiftDay,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  customers,
  DEAL_IS_OPEN,
  deals,
  followUpEvents,
  followUps,
  managers,
} from '../db/schema.js';
import type { FollowUpRefusal } from './follow-up-refusals.js';
import { type Actor, mayChange, mayDelete } from './follow-up-rights.js';

/** A day a manager sets: today in Bishkek or later, at most FOLLOW_UP_DAYS_MAX ahead. */
export function dayAllowed(dueOn: string, today: string): boolean {
  return dueOn >= today && daysBetween(today, dueOn) <= FOLLOW_UP_DAYS_MAX;
}

/** The open deal of a customer; null — none. */
export async function openDealOf(tx: Tx, customerId: string): Promise<string | null> {
  const [deal] = await tx
    .select({ id: deals.id })
    .from(deals)
    .where(and(eq(deals.customerId, customerId), DEAL_IS_OPEN))
    .limit(1);
  return deal?.id ?? null;
}

async function activeManager(tx: Tx, id: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: managers.id })
    .from(managers)
    .where(and(eq(managers.id, id), eq(managers.active, true)));
  return row !== undefined;
}

type Changed = 'changed' | 'unchanged';

/**
 * What a manager does with the follow-ups (stage 10, part 107 — the owner: «чтобы менеджер мог
 * тоже сам это добавлять и управлять всем этим»): adds one, changes it — the day, the time, why,
 * the words, who writes (the bot's becomes a manager's: it no longer ends by itself when the
 * customer writes), marks it done with an outcome, deletes a wrong one; each also for many at once.
 * Each is one short transaction with its entry in the history; a refusal is decided before
 * anything is written.
 */
@Injectable()
export class FollowUpsStore {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  async create(input: FollowUpCreate, actor: Actor): Promise<{ id: string } | FollowUpRefusal> {
    return withoutCustomerData('set a follow-up', () =>
      withTransaction(this.pool, async (tx) => {
        // The customer shared: an erasure or a merge (FOR UPDATE) waits, or is waited for.
        const [customer] = await tx
          .select({
            id: customers.id,
            erasedAt: customers.erasedAt,
            notCustomer: customers.notCustomer,
            managerId: customers.managerId,
          })
          .from(customers)
          .where(eq(customers.id, input.customerId))
          .for('key share');
        if (customer === undefined) return 'customer_missing' as const;
        if (customer.erasedAt !== null) return 'customer_erased' as const;
        if (customer.notCustomer !== null) return 'not_customer' as const;
        if (!dayAllowed(input.dueOn, followUpToday())) return 'bad_day' as const;
        // Nobody holds the customer: the manager who sets it writes; else whoever holds them.
        const assigneeId =
          input.assigneeId === undefined
            ? customer.managerId === null
              ? actor.id
              : null
            : input.assigneeId;
        if (assigneeId !== null && !(await activeManager(tx, assigneeId))) {
          return 'manager_unknown' as const;
        }
        const [made] = await tx
          .insert(followUps)
          .values({
            customerId: customer.id,
            dealId: await openDealOf(tx, customer.id),
            dueOn: input.dueOn,
            dueTime: input.dueTime ?? null,
            reason: input.reason,
            note: input.note ?? null,
            author: 'manager',
            createdBy: actor.id,
            assigneeId,
          })
          .returning({ id: followUps.id });
        await tx.insert(followUpEvents).values({
          followUpId: made!.id,
          customerId: customer.id,
          kind: 'created',
          actor: 'manager',
          managerId: actor.id,
          reason: input.reason,
          dueOn: input.dueOn,
        });
        return { id: made!.id };
      }),
    );
  }

  async update(
    id: string,
    change: FollowUpUpdate,
    actor: Actor,
  ): Promise<Changed | FollowUpRefusal> {
    return withoutCustomerData('change a follow-up', () =>
      withTransaction(this.pool, (tx) => this.#update(tx, id, change, actor)),
    );
  }

  async done(
    id: string,
    outcome: FollowUpManagerOutcome,
    actor: Actor,
  ): Promise<'done' | FollowUpRefusal> {
    return withoutCustomerData('mark a follow-up done', () =>
      withTransaction(this.pool, (tx) => this.#done(tx, id, outcome, actor)),
    );
  }

  async remove(id: string, actor: Actor): Promise<'removed' | FollowUpRefusal> {
    return withoutCustomerData('delete a follow-up', () =>
      withTransaction(this.pool, async (tx) => {
        const row = await this.#locked(tx, id);
        if (row === undefined) return 'missing' as const;
        if (!mayDelete(actor, row)) return 'forbidden' as const;
        // The entry first: the follow-up deleted, the entry keeps the customer and the day.
        await tx.insert(followUpEvents).values({
          followUpId: row.id,
          customerId: row.customerId,
          kind: 'deleted',
          actor: 'manager',
          managerId: actor.id,
          reason: row.reason,
          dueOn: row.dueOn,
        });
        await tx.delete(followUps).where(eq(followUps.id, row.id));
        return 'removed' as const;
      }),
    );
  }

  /**
   * Many at once («Перенести», «Готово», «Назначить ответственного»): each in a transaction of its
   * own; the done ones, another manager's and the missing ones are left and counted.
   */
  async bulk(
    ids: readonly string[],
    action: FollowUpBulkAction,
    actor: Actor,
  ): Promise<FollowUpBulkResponse> {
    let changed = 0;
    let skipped = 0;
    for (const id of new Set(ids)) {
      const outcome = await withoutCustomerData('change follow-ups at once', () =>
        withTransaction(this.pool, async (tx) => {
          switch (action.kind) {
            case 'done':
              return this.#done(tx, id, action.outcome, actor);
            case 'move':
              return this.#update(tx, id, { dueOn: action.dueOn }, actor);
            case 'assign':
              return this.#update(tx, id, { assigneeId: action.assigneeId }, actor);
            case 'shift': {
              const row = await this.#locked(tx, id);
              if (row === undefined) return 'missing' as const;
              const today = followUpToday();
              const from = row.dueOn > today ? row.dueOn : today;
              return this.#update(tx, id, { dueOn: shiftDay(from, action.days) }, actor);
            }
          }
        }),
      );
      const ok =
        outcome === 'changed' ||
        outcome === 'unchanged' ||
        (action.kind === 'done' && outcome === 'done');
      if (ok) changed += 1;
      else skipped += 1;
    }
    return { changed, skipped };
  }

  /** The follow-up locked, with who writes it and whether that manager still works. */
  async #locked(tx: Tx, id: string) {
    const [row] = await tx
      .select({
        ...getTableColumns(followUps),
        holderId: sql<string | null>`coalesce(${followUps.assigneeId}, ${customers.managerId})`,
        holderActive: sql<
          boolean | null
        >`(select m.active from managers m where m.id = coalesce(${followUps.assigneeId}, ${customers.managerId}))`,
      })
      .from(followUps)
      .innerJoin(customers, eq(customers.id, followUps.customerId))
      .where(eq(followUps.id, id))
      .for('update', { of: followUps });
    return row;
  }

  async #update(
    tx: Tx,
    id: string,
    change: FollowUpUpdate,
    actor: Actor,
  ): Promise<Changed | FollowUpRefusal> {
    const row = await this.#locked(tx, id);
    if (row === undefined) return 'missing';
    if (row.doneAt !== null) return 'done';
    if (!mayChange(actor, row)) return 'forbidden';
    const values: Partial<typeof followUps.$inferInsert> = {};
    if (change.dueOn !== undefined && change.dueOn !== row.dueOn) {
      if (!dayAllowed(change.dueOn, followUpToday())) return 'bad_day';
      values.dueOn = change.dueOn;
      // A day a manager chose is no longer «about then».
      values.approx = false;
    }
    if (change.dueTime !== undefined && change.dueTime !== row.dueTime) {
      values.dueTime = change.dueTime;
    }
    if (change.reason !== undefined && change.reason !== row.reason) values.reason = change.reason;
    if (change.note !== undefined && change.note !== row.note) values.note = change.note;
    if (change.assigneeId !== undefined && change.assigneeId !== row.assigneeId) {
      if (change.assigneeId !== null && !(await activeManager(tx, change.assigneeId))) {
        return 'manager_unknown';
      }
      values.assigneeId = change.assigneeId;
    }
    if (Object.keys(values).length === 0) return 'unchanged';
    // A manager's change makes the bot's follow-up a manager's (the owner: «отметки бота менеджер
    // может править так же»): it no longer ends by itself when the customer writes.
    await tx
      .update(followUps)
      .set({ ...values, author: 'manager' })
      .where(eq(followUps.id, row.id));
    await tx.insert(followUpEvents).values({
      followUpId: row.id,
      customerId: row.customerId,
      kind: 'changed',
      actor: 'manager',
      managerId: actor.id,
      reason: values.reason ?? row.reason,
      dueOn: values.dueOn ?? row.dueOn,
      fromDueOn: values.dueOn === undefined ? null : row.dueOn,
    });
    return 'changed';
  }

  async #done(
    tx: Tx,
    id: string,
    outcome: FollowUpManagerOutcome,
    actor: Actor,
  ): Promise<'done' | FollowUpRefusal> {
    const row = await this.#locked(tx, id);
    if (row === undefined) return 'missing';
    if (row.doneAt !== null) return 'done';
    if (!mayChange(actor, row)) return 'forbidden';
    await tx
      .update(followUps)
      .set({ doneAt: sql`now()`, outcome, doneBy: actor.id })
      .where(eq(followUps.id, row.id));
    await tx.insert(followUpEvents).values({
      followUpId: row.id,
      customerId: row.customerId,
      kind: 'done',
      actor: 'manager',
      managerId: actor.id,
      reason: row.reason,
      dueOn: row.dueOn,
      outcome,
    });
    return 'done';
  }
}
```

#### Файл `apps/api/src/follow-ups/follow-ups.controller.ts`

```ts
import {
  type CustomerFollowUps,
  type FollowUpBulk,
  type FollowUpBulkResponse,
  FollowUpBulkSchema,
  type FollowUpCounts,
  type FollowUpCountsQuery,
  FollowUpCountsQuerySchema,
  type FollowUpCreate,
  FollowUpCreateSchema,
  type FollowUpDone,
  FollowUpDoneSchema,
  type FollowUpRow,
  type FollowUpsQuery,
  FollowUpsQuerySchema,
  type FollowUpsResponse,
  type FollowUpUpdate,
  FollowUpUpdateSchema,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { idPipe } from '../deals/deals.controller.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { followUpRefusal, isRefusal } from './follow-up-refusals.js';
import { FollowUpsReader } from './follow-ups-reader.js';
import { FollowUpsStore } from './follow-ups-store.js';

/**
 * The calendar of the follow-ups (stage 10, part 107): the list under the filters, the count of the
 * menu, the block of the card of a customer, and what a manager does with them. Every signed-in
 * manager of either role; a manager changes their own customers' and nobody's, an administrator
 * everybody's (`follow-up-rights.ts`). A change answers with the follow-up as it is after it.
 */
@Controller('follow-ups')
@Roles('manager', 'admin')
export class FollowUpsController {
  constructor(
    private readonly reader: FollowUpsReader,
    private readonly store: FollowUpsStore,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(FollowUpsQuerySchema)) query: FollowUpsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpsResponse> {
    return this.reader.list(query, auth.manager);
  }

  /** Before `:id`: `counts` and `customers` are not ids. */
  @Get('counts')
  counts(
    @Query(new ZodValidationPipe(FollowUpCountsQuerySchema)) query: FollowUpCountsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpCounts> {
    return this.reader.counts(query, auth.manager);
  }

  @Get('customers/:id')
  ofCustomer(
    @Param('id', idPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerFollowUps> {
    return this.reader.ofCustomer(id, auth.manager);
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(FollowUpCreateSchema)) body: FollowUpCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpRow> {
    const made = await this.store.create(body, auth.manager);
    if (isRefusal(made)) throw followUpRefusal(made);
    return this.#rowOf(made.id, auth);
  }

  @Post('bulk')
  @HttpCode(HttpStatus.OK)
  bulk(
    @Body(new ZodValidationPipe(FollowUpBulkSchema)) body: FollowUpBulk,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpBulkResponse> {
    return this.store.bulk(body.ids, body.action, auth.manager);
  }

  @Patch(':id')
  async update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(FollowUpUpdateSchema)) body: FollowUpUpdate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpRow> {
    const outcome = await this.store.update(id, body, auth.manager);
    if (isRefusal(outcome)) throw followUpRefusal(outcome);
    return this.#rowOf(id, auth);
  }

  @Post(':id/done')
  @HttpCode(HttpStatus.OK)
  async done(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(FollowUpDoneSchema)) body: FollowUpDone,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpRow> {
    const outcome = await this.store.done(id, body.outcome, auth.manager);
    if (isRefusal(outcome) && outcome !== 'done') throw followUpRefusal(outcome);
    return this.#rowOf(id, auth);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', idPipe) id: string, @CurrentAuth() auth: AuthContext): Promise<void> {
    const outcome = await this.store.remove(id, auth.manager);
    if (isRefusal(outcome)) throw followUpRefusal(outcome);
  }

  async #rowOf(id: string, auth: AuthContext): Promise<FollowUpRow> {
    const row = await this.reader.one(id, auth.manager);
    if (row === undefined) throw followUpRefusal('missing');
    return row;
  }
}
```

#### Правка `apps/api/src/deals/deals-admin.module.ts`

Было:

```ts
import { ConversationsModule } from '../conversations/conversations.module.js';
import { CustomerHolders } from '../customers/customer-holders.js';
```

Стало:

```ts
import { ConversationsModule } from '../conversations/conversations.module.js';
import { CustomerHolders } from '../customers/customer-holders.js';
import { FollowUpsController } from '../follow-ups/follow-ups.controller.js';
import { FollowUpsReader } from '../follow-ups/follow-ups-reader.js';
import { FollowUpsStore } from '../follow-ups/follow-ups-store.js';
```

#### Правка `apps/api/src/deals/deals-admin.module.ts`

Было:

```ts
    CrmController,
    AnalyticsController,
  ],
  providers: [
    AnalyticsReader,
```

Стало:

```ts
    CrmController,
    AnalyticsController,
    // Stage 10, part 107: the calendar of the follow-ups.
    FollowUpsController,
  ],
  providers: [
    AnalyticsReader,
    FollowUpsReader,
    FollowUpsStore,
```

- [ ] **Step 4: Тесты проходят**

Run (временный PostgreSQL 16): `test/follow-ups-api.int-spec.ts`; типы API и контрактов; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: the API of the follow-ups - the calendar under its filters, the count of the menu, the block of a customer, add, change, done with an outcome, delete, many at once; a manager's own and nobody's, an administrator everybody's (stage 10, part 107)`

### Task 4: Отметки в «Нужно действие» вместо напоминаний сделок; «Застряли» ждут дня отметки; удаление данных и объединение клиентов

**Files:**
- Modify: `packages/contracts/src/today.ts` (`TodayReminderSchema`), `packages/contracts/src/crm.ts`, `packages/contracts/src/deals.ts` (`reminder` сделки — всегда `null`; `PATCH` сделки перестаёт его брать в задаче 7 вместе с админкой)
- Modify: `apps/api/src/deals/today-sources/today-source.ts`, `today-rows.ts`, `reminder.source.ts`, `deal-stuck.source.ts`, `apps/api/src/deals/today-reader.ts`, `apps/api/src/deals/crm-reader.ts`, `apps/api/src/deals/deals-reader.ts`
- Modify: `apps/api/src/conversations/customer-erasure.ts`, `apps/api/src/customers/customer-merge.ts`
- Create: `apps/api/test/follow-ups-queue.int-spec.ts`, `apps/api/test/follow-ups-speed.int-spec.ts`; Delete: `apps/api/test/deal-reminders.int-spec.ts` (его случаи — в `follow-ups-queue`)
- Modify (тесты): `apps/api/test/crm-api.int-spec.ts`, `today.int-spec.ts`, `not-customer-crm.int-spec.ts`, `customer-profile.int-spec.ts`, `customer-merge-api.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/test/follow-ups-queue.int-spec.ts`

```ts
import {
  CrmRowsResponseSchema,
  followUpToday,
  shiftDay,
  type TodayResponse,
  TodayResponseSchema,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { conversations, customers, followUps } from '../src/db/schema.js';
import { DealWorld } from './support/deal-world.js';

const TODAY = followUpToday();
const day = (days: number) => shiftDay(TODAY, days);
const DAY = 86_400_000;

/*
 * The follow-ups in «Нужно действие» (stage 10, part 107; before it — the reminders of the deals of
 * part 46): one of today or before is a case of its customer — «Обещал написать сегодня», «Думает с
 * 12.12», «Молчит 3 дня» — with its words, its time and its id; on another case of the customer it
 * rides along. A later one waits for its day, and holds «Застряли» of its deal back till then (a
 * follow-up is the plan). A done one, one of a deal since closed, of a customer in the archive or
 * «Не клиент» is none.
 */
describe('the follow-ups in the queue', () => {
  let world: DealWorld;

  const read = async (query = '?scope=all'): Promise<TodayResponse> =>
    TodayResponseSchema.parse(
      (await world.call('GET', `/today${query}`, { as: world.admin })).json(),
    );
  const caseOf = async (customerId: string, query?: string) =>
    (await read(query)).items.find((item) => item.customer.id === customerId);
  const insert = async (customerId: string, values: Partial<typeof followUps.$inferInsert>) => {
    const [row] = await world.db
      .insert(followUps)
      .values({ customerId, dueOn: TODAY, reason: 'manager', author: 'manager', ...values })
      .returning({ id: followUps.id });
    return row!.id;
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  it('is a case from its day, with its reason, words, time and id; a later one waits', async () => {
    const deal = await world.deal('offers_shown');
    const id = await insert(deal.customerId, {
      dealId: deal.id,
      reason: 'will_write',
      author: 'bot',
      note: 'Клиент: напишу после зарплаты',
      dueTime: '15:00',
      approx: true,
      sinceAt: new Date('2026-12-12T09:00:00Z'),
    });
    const later = await world.deal('discovery');
    await insert(later.customerId, { dealId: later.id, dueOn: day(1) });

    const item = await caseOf(deal.customerId);

    expect(item).toMatchObject({
      kind: 'reminder',
      dealId: deal.id,
      conversationId: deal.conversation.id,
      channel: 'whatsapp',
      stage: 'offers_shown',
      reminder: {
        id,
        on: TODAY,
        text: 'Клиент: напишу после зарплаты',
        reason: 'will_write',
        approx: true,
        time: '15:00',
        setAt: '2026-12-12T09:00:00.000Z',
      },
    });
    expect(await caseOf(later.customerId)).toBeUndefined();
  });

  it('an overdue one stays; one without a deal writes in the customer’s conversation', async () => {
    const chat = await world.fixtures.conversation({ name: 'Без сделки' });
    await insert(chat.customerId, { dueOn: day(-3), reason: 'thinking', author: 'bot' });

    expect(await caseOf(chat.customerId)).toMatchObject({
      kind: 'reminder',
      dealId: null,
      conversationId: chat.id,
      reminder: { on: day(-3), text: '', reason: 'thinking' },
    });
  });

  it('rides along another case of the customer, counted and found by its kind', async () => {
    const deal = await world.deal('lead');
    const now = new Date();
    await world.db
      .update(conversations)
      .set({ mode: 'human', lastCustomerMessageAt: now, lastMessageAt: now })
      .where(eq(conversations.id, deal.conversation.id));
    await insert(deal.customerId, { dealId: deal.id, note: 'Перезвонить' });

    const item = await caseOf(deal.customerId);
    expect(item).toMatchObject({ kind: 'customer_waiting', reminder: { text: 'Перезвонить' } });
    const response = await world.call('GET', '/crm/rows?tab=action&scope=all&kind=reminder', {
      as: world.admin,
    });
    const rows = CrmRowsResponseSchema.parse(response.json()).rows;
    expect(rows.find((row) => row.customer.id === deal.customerId)?.action).toMatchObject({
      kind: 'customer_waiting',
      also: ['reminder'],
      reminder: { text: 'Перезвонить' },
    });
  });

  it('is in the scope of the manager who writes it', async () => {
    const deal = await world.deal('discovery', [], { assignedManagerId: null });
    await insert(deal.customerId, { dealId: deal.id, assigneeId: world.admin.manager.id });

    const mine = await world.call('GET', '/today?scope=mine_or_none', { as: world.manager });
    expect(
      TodayResponseSchema.parse(mine.json()).items.some(
        (item) => item.customer.id === deal.customerId,
      ),
    ).toBe(false);
    expect(await caseOf(deal.customerId)).toMatchObject({
      assignedManager: { id: world.admin.manager.id },
    });
  });

  it('is none done, of a closed deal, of a customer in the archive or «Не клиент»', async () => {
    const done = await world.deal('discovery');
    await insert(done.customerId, {
      dealId: done.id,
      doneAt: new Date(),
      outcome: 'done',
    });
    const lost = await world.deal('lost');
    await insert(lost.customerId, { dealId: lost.id });
    const archived = await world.deal('discovery');
    await insert(archived.customerId, { dealId: archived.id });
    await world.db
      .update(customers)
      .set({ archivedAt: new Date() })
      .where(eq(customers.id, archived.customerId));
    const marked = await world.deal('discovery');
    await insert(marked.customerId, { dealId: marked.id });
    await world.db
      .update(customers)
      .set({ notCustomer: 'partner', notCustomerAt: new Date() })
      .where(eq(customers.id, marked.customerId));

    expect((await read()).total).toBe(0);
  });

  it('holds «Застряли» of its deal back till its day', async () => {
    const stuck = await world.deal('discovery', [], {
      stageChangedAt: new Date(Date.now() - 21 * DAY),
      touchedAt: new Date(Date.now() - 21 * DAY),
    });
    await world.db
      .update(conversations)
      .set({ lastMessageAt: new Date(Date.now() - 21 * DAY) })
      .where(eq(conversations.id, stuck.conversation.id));
    expect(await caseOf(stuck.customerId)).toMatchObject({ kind: 'deal_stuck' });

    const plan = await insert(stuck.customerId, { dealId: stuck.id, dueOn: day(2) });
    expect(await caseOf(stuck.customerId)).toBeUndefined();

    await world.db
      .update(followUps)
      .set({ doneAt: new Date(), outcome: 'done' })
      .where(eq(followUps.id, plan));
    expect(await caseOf(stuck.customerId)).toMatchObject({ kind: 'deal_stuck' });
  });
});
```

#### Файл `apps/api/test/follow-ups-speed.int-spec.ts`

```ts
import { appendFileSync, writeFileSync } from 'node:fs';
import { FollowUpsQuerySchema, followUpToday, shiftDay, TodayQuerySchema } from '@amin/contracts';
import { sql, type SQL } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers } from '../src/db/schema.js';
import { TodayReader } from '../src/deals/today-reader.js';
import { DealStuckSource, dealStuckQuery } from '../src/deals/today-sources/deal-stuck.source.js';
import { followUpCasesQuery, ReminderSource } from '../src/deals/today-sources/reminder.source.js';
import { followUpRowsSql, FollowUpsReader } from '../src/follow-ups/follow-ups-reader.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { settingsStub } from './support/worker-test-module.js';

/** Where the plans and the times of a measurement go; unset — no measurement. */
const MEASURE_FILE = process.env['FOLLOW_UPS_MEASURE'];
/** A sanity bound for the suite on a busy machine; the target is checked alone. */
const SUITE_BOUND_MS = 2_000;
/** The target of a read of the calendar and of the queue, ms (section 12 of the spec of the CRM). */
const TARGET_MS = 100;
const RUNS = 3;

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * The calendar and the queue on a volume above the agency's (stage 10, part 107): 20 000 customers,
 * conversations and deals, 5 000 open, 60 000 messages, 30 000 follow-ups — 12 000 open over two
 * months around today, the rest done. `FOLLOW_UPS_MEASURE=<file>` writes the times and the plans.
 */
describe('the speed of the calendar of the follow-ups', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let queue: TodayReader;
  let calendar: FollowUpsReader;
  let manager: { id: string; role: 'manager' };
  const admin = { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10', role: 'admin' as const };

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 6 });
    db = createDb(pool);
    const settings = settingsStub({}) as unknown as SettingsService;
    queue = new TodayReader(db, [new ReminderSource(db), new DealStuckSource(db, settings)]);
    calendar = new FollowUpsReader(db);
    const [row] = await db
      .insert(managers)
      .values({ username: 'calendar', name: 'Calendar', passwordHash: 'x', role: 'manager' })
      .returning({ id: managers.id });
    manager = { id: row!.id, role: 'manager' };
    const client = await pool.connect();
    try {
      await client.query(
        `CREATE TEMP TABLE seed AS
           SELECT i, uuidv7() AS customer_id, uuidv7() AS conversation_id, uuidv7() AS deal_id
           FROM generate_series(1, 20000) i`,
      );
      await client.query(
        `INSERT INTO customers (id, name, phone, manager_id)
           SELECT customer_id, 'Клиент ' || i, '99655' || lpad(i::text, 7, '0'),
             CASE WHEN i % 7 = 0 THEN $1::uuid END
           FROM seed`,
        [manager.id],
      );
      await client.query(
        `INSERT INTO conversations
           (id, customer_id, channel, mode, created_at, last_message_at, last_customer_message_at)
         SELECT conversation_id, customer_id, CASE WHEN i % 5 = 0 THEN 'instagram' ELSE 'whatsapp' END,
           'ai', now() - interval '90 days', now() - (i % 1000) * interval '1 hour',
           now() - ((i % 1000) + 1) * interval '1 hour'
         FROM seed`,
      );
      await client.query(
        `INSERT INTO deals
           (id, customer_id, conversation_id, stage, stage_changed_at, touched_at, facts_since,
            created_at, destination, lost_reason, lost_from_stage, closed_at)
         SELECT deal_id, customer_id, conversation_id,
           CASE
             WHEN i <= 5000 THEN (ARRAY['new_contact','discovery','offers_shown','tour_chosen','lead','booked'])[(i % 6) + 1]
             ELSE 'lost'
           END,
           now() - (i % 700) * interval '1 hour', now() - (i % 800) * interval '1 hour',
           now() - interval '90 days', now() - (i % 2000) * interval '1 hour',
           (ARRAY['Турция', 'ОАЭ', 'Таиланд'])[(i % 3) + 1],
           CASE WHEN i > 5000 THEN 'other' END,
           CASE WHEN i > 5000 THEN 'lead' END,
           CASE WHEN i > 5000 THEN now() - (i % 2000) * interval '1 hour' END
         FROM seed`,
      );
      await client.query(`
        INSERT INTO messages (conversation_id, channel, direction, author, type, text, occurred_at, status)
          SELECT conversation_id, 'whatsapp', 'in', 'customer', 'text', 'x',
                 now() - (i % 900) * interval '1 hour', 'received'
          FROM seed, generate_series(1, 3)
      `);
      // 12 000 open over two months around today; 18 000 done.
      await client.query(`
        INSERT INTO follow_ups (customer_id, deal_id, due_on, reason, author, note, since_at,
            done_at, outcome)
          SELECT s.customer_id, CASE WHEN s.i <= 5000 THEN s.deal_id END,
            (now() at time zone 'Asia/Bishkek')::date + ((s.i + k) % 61) - 30,
            (ARRAY['thinking', 'will_write', 'silent', 'manager'])[((s.i + k) % 4) + 1],
            CASE WHEN (s.i + k) % 4 = 1 THEN 'bot' ELSE 'manager' END, 'x',
            now() - ((s.i + k) % 300) * interval '1 hour',
            CASE WHEN k > 0 THEN now() - ((s.i + k) % 900) * interval '1 hour' END,
            CASE WHEN k > 0 THEN 'done' END
          FROM seed s, generate_series(0, 2) k
          WHERE k = 0 AND s.i <= 12000 OR k > 0 AND s.i <= 9000
      `);
      await client.query('ANALYZE');
    } finally {
      client.release();
    }
  }, 180_000);

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  const today = followUpToday();
  const query = (values: Record<string, string>) => FollowUpsQuerySchema.parse(values);
  const SCENARIOS: readonly {
    name: string;
    target: number | null;
    run: () => Promise<unknown>;
    plan: () => SQL;
  }[] = [
    {
      name: 'the calendar, today, everybody',
      target: TARGET_MS,
      run: () => calendar.list(query({ scope: 'all', from: today, to: today }), admin),
      plan: () => followUpRowsSql(sql`f.done_at is null and f.due_on = ${today}::date`, 'due', 501),
    },
    {
      name: 'the calendar, a week, mine or nobody’s',
      target: TARGET_MS,
      run: () => calendar.list(query({ from: today, to: shiftDay(today, 6) }), manager),
      plan: () =>
        followUpRowsSql(
          sql`f.done_at is null and f.due_on between ${today}::date and ${shiftDay(today, 6)}::date`,
          'due',
          501,
        ),
    },
    {
      name: 'the calendar, a month, everybody, Turkey',
      target: TARGET_MS,
      run: () =>
        calendar.list(
          query({
            scope: 'all',
            from: shiftDay(today, -15),
            to: shiftDay(today, 15),
            destination: 'Турц',
          }),
          admin,
        ),
      plan: () => sql`select 1`,
    },
    {
      name: 'the calendar, the overdue, everybody',
      target: TARGET_MS,
      run: () => calendar.list(query({ scope: 'all', overdue: '1' }), admin),
      plan: () => sql`select 1`,
    },
    {
      name: 'the calendar, the done of a week',
      target: TARGET_MS,
      run: () =>
        calendar.list(
          query({ scope: 'all', status: 'done', from: shiftDay(today, -6), to: today }),
          admin,
        ),
      plan: () => sql`select 1`,
    },
    {
      name: 'the count of the menu, everybody',
      target: TARGET_MS,
      run: () => calendar.counts({ scope: 'all' }, admin),
      plan: () => sql`select 1`,
    },
    {
      name: 'the queue, everybody: follow-ups and stuck deals',
      target: TARGET_MS,
      run: () => queue.today(TodayQuerySchema.parse({ scope: 'all' }), admin.id),
      plan: () => followUpCasesQuery(db, { scope: 'all', managerId: admin.id }, 5_000).getSQL(),
    },
    {
      name: 'stuck deals held back by a follow-up, everybody',
      target: null,
      run: () =>
        dealStuckQuery(db, { scope: 'all', managerId: admin.id }, 5_000, { early: 5, late: 2 }),
      plan: () =>
        dealStuckQuery(db, { scope: 'all', managerId: admin.id }, 5_000, {
          early: 5,
          late: 2,
        }).getSQL(),
    },
  ];

  it('reads each within the bound', async () => {
    if (MEASURE_FILE !== undefined) writeFileSync(MEASURE_FILE, '');
    for (const scenario of SCENARIOS) {
      await scenario.run();
      const times: number[] = [];
      for (let run = 0; run < RUNS; run += 1) {
        const started = performance.now();
        await scenario.run();
        times.push(performance.now() - started);
      }
      const time = median(times);
      expect(time, scenario.name).toBeLessThan(SUITE_BOUND_MS);
      if (MEASURE_FILE !== undefined) {
        const plan = await db.execute(sql`explain analyze ${scenario.plan()}`);
        appendFileSync(
          MEASURE_FILE,
          `## ${scenario.name}: ${time.toFixed(1)} ms\n${plan.rows
            .map((row) => Object.values(row).join(''))
            .join('\n')}\n\n`,
        );
        if (scenario.target !== null) expect(time, scenario.name).toBeLessThan(scenario.target);
      }
    }
  }, 120_000);
});
```

#### Правка `apps/api/test/crm-api.int-spec.ts`

Было:

```ts
import { conversations, customers, deals, leads, messages } from '../src/db/schema.js';
```

Стало:

```ts
import { conversations, customers, deals, followUps, leads, messages } from '../src/db/schema.js';
```

#### Правка `apps/api/test/crm-api.int-spec.ts`

Было:

```ts
    await db.insert(deals).values({
      customerId: id,
      conversationId: chatId,
      stage: 'booked',
      factsSince: now,
      paymentDueOn: '2020-01-01',
      reminderOn: '2020-01-01',
      reminderText: 'Перезвонить',
    });
```

Стало:

```ts
    await db.insert(deals).values({
      customerId: id,
      conversationId: chatId,
      stage: 'booked',
      factsSince: now,
      paymentDueOn: '2020-01-01',
    });
    // Stage 10, part 107: a manager's follow-up, overdue.
    await db.insert(followUps).values({
      customerId: id,
      dueOn: '2020-01-01',
      reason: 'manager',
      author: 'manager',
      note: 'Перезвонить',
    });
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
import { conversations, customers, deals, managers, messages } from '../src/db/schema.js';
```

Стало:

```ts
import {
  conversations,
  customers,
  deals,
  followUps,
  managers,
  messages,
} from '../src/db/schema.js';
```

#### Правка `apps/api/test/today.int-spec.ts`

Было:

```ts
      const reminded = await world.deal('lead', [], {
        reminderOn: inDays(-1),
        reminderText: 'Перезвонить',
      });
```

Стало:

```ts
      // Stage 10, part 107: a manager's follow-up instead of the reminder of the deal.
      const reminded = await world.deal('lead');
      await world.db.insert(followUps).values({
        customerId: reminded.customerId,
        dealId: reminded.id,
        dueOn: inDays(-1),
        reason: 'manager',
        author: 'manager',
        note: 'Перезвонить',
      });
```

#### Правка `apps/api/test/not-customer-crm.int-spec.ts`

Было:

```ts
import { conversations, customers, deals, leads, messages, suppliers } from '../src/db/schema.js';
```

Стало:

```ts
import {
  conversations,
  customers,
  deals,
  followUps,
  leads,
  messages,
  suppliers,
} from '../src/db/schema.js';
```

#### Правка `apps/api/test/not-customer-crm.int-spec.ts`

Было:

```ts
    const reminder = await world.deal('discovery', [], {
      reminderOn: inDays(0),
      reminderText: 'Перезвонить',
    });
```

Стало:

```ts
    // Stage 10, part 107: a manager's follow-up instead of the reminder of the deal.
    const reminder = await world.deal('discovery');
    await world.db.insert(followUps).values({
      customerId: reminder.customerId,
      dealId: reminder.id,
      dueOn: inDays(0),
      reason: 'manager',
      author: 'manager',
      note: 'Перезвонить',
    });
```

#### Правка `apps/api/test/customer-profile.int-spec.ts`

Было:

```ts
  customers,
  deals,
} from '../src/db/schema.js';
```

Стало:

```ts
  customers,
  deals,
  followUps,
} from '../src/db/schema.js';
```

#### Правка `apps/api/test/customer-profile.int-spec.ts`

Было:

```ts
      const reminded = await world.call('PATCH', `/deals/${dealId}`, {
        body: { reminder: { on: '2031-01-01', text: 'перезвонить Айгуль' } },
      });
      expect(reminded.statusCode).toBe(200);
```

Стало:

```ts
      // Stage 10, part 107: the words of a follow-up are a manager's free words too.
      const reminded = await world.call('POST', '/follow-ups', {
        body: {
          customerId: id,
          dueOn: '2027-01-01',
          reason: 'manager',
          note: 'перезвонить Айгуль',
        },
      });
      expect(reminded.statusCode).toBe(201);
```

#### Правка `apps/api/test/customer-profile.int-spec.ts`

Было:

```ts
      const [deal] = await world.db.select().from(deals).where(eq(deals.id, dealId));
      expect(deal).toMatchObject({ reminderText: null, reminderOn: null });
```

Стало:

```ts
      const [deal] = await world.db.select().from(deals).where(eq(deals.id, dealId));
      expect(deal).toMatchObject({ reminderText: null, reminderOn: null });
      const [followUp] = await world.db
        .select()
        .from(followUps)
        .where(eq(followUps.customerId, id));
      expect(followUp).toMatchObject({ note: null, dueOn: '2027-01-01' });
```

Объединение клиентов — отметки и их история уходят к оставшейся записи, открытая отметка сделки, закрытой объединением, переходит на оставшуюся сделку; перечень ссылок на клиента в тесте объединения пополняется двумя таблицами.

#### Правка `apps/api/test/customer-merge-api.int-spec.ts`

Было:

```ts
  deals,
  fileRemovals,
  leads,
```

Стало:

```ts
  deals,
  fileRemovals,
  followUpEvents,
  followUps,
  leads,
```

#### Правка `apps/api/test/customer-merge-api.int-spec.ts`

Было:

```ts
        { tbl: 'favourite_tours', col: 'customer_id' },
        { tbl: 'leads', col: 'customer_id' },
      ]);
    });
```

Стало:

```ts
        { tbl: 'favourite_tours', col: 'customer_id' },
        // Stage 10, part 107: the follow-ups and their history follow the customer.
        { tbl: 'follow_up_events', col: 'customer_id' },
        { tbl: 'follow_ups', col: 'customer_id' },
        { tbl: 'leads', col: 'customer_id' },
      ]);
    });

    it('moves the follow-ups and their history; the open ones of the closed deal go to the kept one (stage 10, part 107)', async () => {
      const survivor = await onWhatsapp(await world.deal('lead', ['new']));
      const other = await onInstagram(await world.deal('discovery'));
      const [followUp] = await world.db
        .insert(followUps)
        .values({
          customerId: other.customerId,
          dealId: other.id,
          dueOn: '2030-01-01',
          reason: 'thinking',
          author: 'bot',
        })
        .returning({ id: followUps.id });
      await world.db.insert(followUpEvents).values({
        followUpId: followUp!.id,
        customerId: other.customerId,
        kind: 'created',
        actor: 'bot',
        reason: 'thinking',
        dueOn: '2030-01-01',
      });

      expect((await merge(survivor.customerId, other.customerId)).statusCode).toBe(200);

      const [moved] = await world.db.select().from(followUps).where(eq(followUps.id, followUp!.id));
      expect(moved).toMatchObject({
        customerId: survivor.customerId,
        dealId: survivor.id,
        doneAt: null,
      });
      const history = await world.db
        .select()
        .from(followUpEvents)
        .where(eq(followUpEvents.followUpId, followUp!.id));
      expect(history).toMatchObject([{ customerId: survivor.customerId, kind: 'created' }]);
    });
```

- [ ] **Step 2: Тесты падают**

Run (временный PostgreSQL 16): `test/follow-ups-queue.int-spec.ts`, `test/crm-api.int-spec.ts`, `test/today.int-spec.ts`, `test/not-customer-crm.int-spec.ts`, `test/customer-profile.int-spec.ts`, `test/customer-merge-api.int-spec.ts`.
Expected: FAIL — в очереди нет отметок (`undefined` вместо дела `reminder`), «Застряли» при будущей отметке остаются, слова отметки после удаления данных остаются, при объединении отметки удаляются вместе со второй записью.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/today.ts`

Было:

```ts
import * as z from 'zod';
import { CONVERSATION_ATTENTIONS, CONVERSATION_CHANNELS } from './conversations.js';
import { DEAL_ALL_STAGES, DealCustomerSchema } from './deals.js';

const Iso = z.iso.datetime({ offset: true });
```

Стало:

```ts
import * as z from 'zod';
import { CONVERSATION_ATTENTIONS, CONVERSATION_CHANNELS } from './conversations.js';
import { DEAL_ALL_STAGES, DealCustomerSchema } from './deals.js';
import { FOLLOW_UP_REASONS } from './follow-ups.js';

const Iso = z.iso.datetime({ offset: true });

/**
 * The follow-up of the customer that is due (stage 10, part 107; before it — the reminder of the
 * deal of part 46, `on` and `text` alone): its day, its words (empty — none), and since the part
 * its id, why, «примерно», the time and since when.
 */
export const TodayReminderSchema = z.object({
  on: z.iso.date(),
  text: z.string(),
  id: z.uuid().optional(),
  reason: z.enum(FOLLOW_UP_REASONS).optional(),
  approx: z.boolean().optional(),
  time: z.string().nullable().optional(),
  setAt: Iso.optional(),
});
export type TodayReminder = z.infer<typeof TodayReminderSchema>;
```

#### Правка `packages/contracts/src/today.ts`

Было:

```ts
  /**
   * The reminder of the deal that is due (stage 10, part 46), whatever the kind of the case: a
   * manager's «перезвонить» shows on the case of its deal; null — none due.
   */
  reminder: z.object({ on: z.iso.date(), text: z.string() }).nullable(),
```

Стало:

```ts
  /**
   * The follow-up of the customer that is due (stage 10, part 107), whatever the kind of the case:
   * it shows on the case of its customer; null — none due.
   */
  reminder: TodayReminderSchema.nullable(),
```

#### Правка `packages/contracts/src/crm.ts`

Было:

```ts
  TODAY_SCOPES,
} from './today.js';
```

Стало:

```ts
  TODAY_SCOPES,
  TodayReminderSchema,
} from './today.js';
```

#### Правка `packages/contracts/src/crm.ts`

Было:

```ts
  paymentDueOn: z.iso.date().nullable(),
  reminder: z.object({ on: z.iso.date(), text: z.string() }).nullable(),
});
export type CrmAction = z.infer<typeof CrmActionSchema>;
```

Стало:

```ts
  paymentDueOn: z.iso.date().nullable(),
  /** The follow-up that is due (stage 10, part 107). */
  reminder: TodayReminderSchema.nullable(),
});
export type CrmAction = z.infer<typeof CrmActionSchema>;
```

#### Правка `packages/contracts/src/deals.ts`

Было:

```ts
  /** A manager's reminder (stage 10, part 46): the day and the text; null — none. */
  reminder: z.object({ on: z.iso.date(), text: z.string() }).nullable(),
```

Стало:

```ts
  /**
   * A manager's reminder (stage 10, part 46): always null since stage 10, part 107 — the reminders
   * are the follow-ups of the customer (`/follow-ups`); kept for the panels of the release before.
   */
  reminder: z.object({ on: z.iso.date(), text: z.string() }).nullable(),
```

#### Правка `apps/api/src/deals/today-sources/today-source.ts`

Было:

```ts
import type { TodayCause, TodayItem, TodayKind, TodayScope } from '@amin/contracts';
```

Стало:

```ts
import type { TodayCause, TodayItem, TodayKind, TodayReminder, TodayScope } from '@amin/contracts';
```

#### Правка `apps/api/src/deals/today-sources/today-source.ts`

Было:

```ts
  /** The reminder of the deal when it is due (stage 10, part 46), whatever the kind. */
  readonly reminderOn: string | null;
  readonly reminderText: string | null;
```

Стало:

```ts
  /**
   * The follow-up of the customer that is due (stage 10, part 107): of the case of the follow-up,
   * and of every case of the customer by withJunior.
   */
  readonly reminder: TodayReminder | null;
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
import { inAudience, type TodayAudience, type TodayRow } from './today-source.js';

/** A reminder of a deal that is due: its day in Bishkek is today or before (stage 10, part 46). */
export const REMINDER_DUE = sql`${deals.reminderOn} <= (now() at time zone 'Asia/Bishkek')::date`;
```

Стало:

```ts
import { inAudience, type TodayAudience, type TodayRow } from './today-source.js';
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
    .select({
      id: deals.id,
      stage: deals.stage,
      reminderOn: sql<
        string | null
      >`case when ${DEAL_IS_OPEN} and ${REMINDER_DUE} then ${deals.reminderOn}::text end`.as(
        'reminder_on',
      ),
      reminderText: sql<
        string | null
      >`case when ${DEAL_IS_OPEN} and ${REMINDER_DUE} then ${deals.reminderText} end`.as(
        'reminder_text',
      ),
    })
```

Стало:

```ts
    .select({ id: deals.id, stage: deals.stage })
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
      question: of.question ?? sql<string | null>`null`,
      reminderOn: deal.reminderOn,
      reminderText: deal.reminderText,
    })
```

Стало:

```ts
      question: of.question ?? sql<string | null>`null`,
    })
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
  return rows.map((row) => ({ ...row, kind, paymentDueOn: null }));
```

Стало:

```ts
  return rows.map((row) => ({ ...row, kind, paymentDueOn: null, reminder: null }));
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
      paymentDueOn: deals.paymentDueOn,
      reminderOn: sql<string | null>`case when ${REMINDER_DUE} then ${deals.reminderOn}::text end`,
      reminderText: sql<string | null>`case when ${REMINDER_DUE} then ${deals.reminderText} end`,
    })
```

Стало:

```ts
      paymentDueOn: deals.paymentDueOn,
    })
```

#### Правка `apps/api/src/deals/today-sources/today-rows.ts`

Было:

```ts
  return rows.map((row) => ({ ...row, kind, attention: null, cause: null, question: null }));
```

Стало:

```ts
  return rows.map((row) => ({
    ...row,
    kind,
    attention: null,
    cause: null,
    question: null,
    reminder: null,
  }));
```

#### Файл `apps/api/src/deals/today-sources/reminder.source.ts`

```ts
import { Injectable } from '@nestjs/common';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { numberNameOfConversation } from '../../channels/whatsapp/whatsapp-accounts.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, customers, DEAL_IS_OPEN, deals, followUps } from '../../db/schema.js';
import {
  inAudience,
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
} from './today-source.js';

/** A follow-up that is due: its day in Bishkek is today or before. */
export const FOLLOW_UP_DUE = sql`${followUps.dueOn} <= (now() at time zone 'Asia/Bishkek')::date`;
/** Its deal, if any, is open: one whose deal closed ended with it (FollowUpSweep). */
const DEAL_STILL_OPEN = sql`(${followUps.dealId} is null or exists (select 1 from deals x where x.id = ${followUps.dealId} and x.stage not in ('returned', 'lost')))`;
/** Since the start of its day in Bishkek. */
const SINCE = sql<Date>`(${followUps.dueOn}::timestamp at time zone 'Asia/Bishkek')`.mapWith(
  followUps.sinceAt,
);

/**
 * The open follow-ups that are due, of the customers in the CRM, the earliest first: the open deal
 * of the customer and the conversation to write in (the deal's, else the one they wrote to last).
 * Who holds the case — the manager chosen for it, else the customer's holder.
 */
export function followUpCasesQuery(db: Db, audience: TodayAudience, limit: number) {
  const holder = sql<string | null>`coalesce(${followUps.assigneeId}, ${customers.managerId})`;
  const deal = db
    .select({ id: deals.id, stage: deals.stage, conversationId: deals.conversationId })
    .from(deals)
    .where(and(eq(deals.customerId, followUps.customerId), DEAL_IS_OPEN))
    .limit(1)
    .as('deal');
  return db
    .select({
      id: followUps.id,
      customerId: followUps.customerId,
      dealId: deal.id,
      stage: deal.stage,
      conversationId: conversations.id,
      channel: conversations.channel,
      numberName: numberNameOfConversation,
      assignedManagerId: holder,
      since: SINCE,
      dueOn: followUps.dueOn,
      dueTime: followUps.dueTime,
      reason: followUps.reason,
      approx: followUps.approx,
      note: followUps.note,
      setAt: followUps.sinceAt,
    })
    .from(followUps)
    .innerJoin(
      customers,
      and(
        eq(customers.id, followUps.customerId),
        isNull(customers.erasedAt),
        isNull(customers.archivedAt),
        isNull(customers.notCustomer),
      ),
    )
    .leftJoinLateral(deal, sql`true`)
    .leftJoin(
      conversations,
      sql`${conversations.id} = coalesce(${deal.conversationId}, (select w.id from conversations w where w.customer_id = ${followUps.customerId} order by w.last_message_at desc nulls last, w.id desc limit 1))`,
    )
    .where(
      and(isNull(followUps.doneAt), FOLLOW_UP_DUE, DEAL_STILL_OPEN, inAudience(audience, holder)),
    )
    .orderBy(asc(followUps.dueOn), sql`${followUps.dueTime} nulls last`, asc(followUps.id))
    .limit(limit);
}

/**
 * The follow-ups of the calendar that are due (stage 10, part 107; before it — the reminders of the
 * deals of part 46): from their day in Bishkek until a manager marks them done, moves them, or they
 * end by themselves. One case for each customer: the earliest of theirs.
 */
@Injectable()
export class ReminderSource implements TodaySource {
  readonly kind = 'reminder' as const;
  readonly rank = TODAY_RANK.reminder;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    const rows = await followUpCasesQuery(this.db, audience, limit);
    const seen = new Set<string>();
    const cases: TodayRow[] = [];
    for (const row of rows) {
      if (seen.has(row.customerId)) continue;
      seen.add(row.customerId);
      cases.push({
        kind: this.kind,
        since: row.since,
        conversationId: row.conversationId,
        customerId: row.customerId,
        channel: row.channel,
        numberName: row.numberName,
        dealId: row.dealId,
        stage: row.stage,
        assignedManagerId: row.assignedManagerId,
        attention: null,
        cause: null,
        question: null,
        paymentDueOn: null,
        reminder: {
          id: row.id,
          on: row.dueOn,
          text: row.note ?? '',
          reason: row.reason,
          approx: row.approx,
          time: row.dueTime,
          setAt: row.setAt.toISOString(),
        },
      });
    }
    return cases;
  }
}
```

#### Правка `apps/api/src/deals/today-sources/deal-stuck.source.ts`

Было:

```ts
  const threshold = sql`case when ${deals.stage} in ('lead', 'booked') then ${days.late}::int else ${days.early}::int end`;
  const stuck = sql`${DEAL_IS_OPEN} and ${deals.stage} not in ('paid', 'in_trip') and ${MOVED_AT} <= now() - make_interval(days => ${threshold})`;
```

Стало:

```ts
  const threshold = sql`case when ${deals.stage} in ('lead', 'booked') then ${days.late}::int else ${days.early}::int end`;
  const stuck = sql`${DEAL_IS_OPEN} and ${deals.stage} not in ('paid', 'in_trip') and ${MOVED_AT} <= now() - make_interval(days => ${threshold}) and ${NO_PLAN}`;
```

#### Правка `apps/api/src/deals/today-sources/deal-stuck.source.ts`

Было:

```ts
export function dealStuckQuery(
```

Стало:

```ts
/**
 * No open follow-up of the customer is ahead (stage 10, part 107 — «отметка — это план»): a deal
 * waits for its day; on the day the follow-up is a case of its own.
 */
const NO_PLAN = sql`not exists (select 1 from follow_ups f where f.customer_id = ${deals.customerId} and f.done_at is null and f.due_on > (now() at time zone 'Asia/Bishkek')::date)`;

export function dealStuckQuery(
```

#### Правка `apps/api/src/deals/today-reader.ts`

Было:

```ts
  return {
    ...first,
    also: TODAY_SENIORITY.filter((kind) => also.has(kind)),
    paymentDueOn: first.paymentDueOn ?? other.paymentDueOn,
  };
```

Стало:

```ts
  return {
    ...first,
    also: TODAY_SENIORITY.filter((kind) => also.has(kind)),
    paymentDueOn: first.paymentDueOn ?? other.paymentDueOn,
    // The follow-up that is due rides along (stage 10, part 107).
    reminder: first.reminder ?? other.reminder,
  };
```

#### Правка `apps/api/src/deals/today-reader.ts`

Было:

```ts
          reminder:
            row.reminderOn === null || row.reminderText === null
              ? null
              : { on: row.reminderOn, text: row.reminderText },
```

Стало:

```ts
          reminder: row.reminder,
```

#### Правка `apps/api/src/deals/crm-reader.ts`

Было:

```ts
                reminder:
                  item.reminderOn === null || item.reminderText === null
                    ? null
                    : { on: item.reminderOn, text: item.reminderText },
```

Стало:

```ts
                reminder: item.reminder,
```

#### Правка `apps/api/src/deals/deals-reader.ts`

Было:

```ts
  childrenAges: deals.childrenAges,
  reminderOn: deals.reminderOn,
  reminderText: deals.reminderText,
  lostReason: deals.lostReason,
```

Стало:

```ts
  childrenAges: deals.childrenAges,
  lostReason: deals.lostReason,
```

#### Правка `apps/api/src/deals/deals-reader.ts`

Было:

```ts
        reminder:
          row.reminderOn === null || row.reminderText === null
            ? null
            : { on: row.reminderOn, text: row.reminderText },
        lostReason: row.lostReason,
```

Стало:

```ts
        // The follow-ups of the customer instead (stage 10, part 107).
        reminder: null,
        lostReason: row.lostReason,
```

#### Правка `apps/api/src/conversations/customer-erasure.ts`

Было:

```ts
  favouriteTours,
  leadEvents,
```

Стало:

```ts
  favouriteTours,
  followUps,
  leadEvents,
```

#### Правка `apps/api/src/conversations/customer-erasure.ts`

Было:

```ts
    await tx.delete(customerChanges).where(eq(customerChanges.customerId, customerId));
```

Стало:

```ts
    await tx.delete(customerChanges).where(eq(customerChanges.customerId, customerId));
    // The words of the follow-ups (stage 10, part 107): what the customer said, a manager's note.
    await tx
      .update(followUps)
      .set({ note: null })
      .where(and(eq(followUps.customerId, customerId), isNotNull(followUps.note)));
```

#### Правка `apps/api/src/customers/customer-merge.ts`

Было:

```ts
import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
```

Стало:

```ts
import { and, asc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/customers/customer-merge.ts`

Было:

```ts
  favouriteTours,
  leads,
  type NewDeal,
} from '../db/schema.js';
```

Стало:

```ts
  favouriteTours,
  followUpEvents,
  followUps,
  leads,
  type NewDeal,
} from '../db/schema.js';
```

#### Правка `apps/api/src/customers/customer-merge.ts`

Было:

```ts
    await tx
      .update(favouriteSearches)
      .set({ customerId: survivorId })
      .where(eq(favouriteSearches.customerId, otherId));
```

Стало:

```ts
    await tx
      .update(favouriteSearches)
      .set({ customerId: survivorId })
      .where(eq(favouriteSearches.customerId, otherId));
    // The follow-ups and their history follow the customer (stage 10, part 107); the open ones of
    // the deal the merge closed go to the deal kept, which goes on.
    if (kept !== undefined && closing !== undefined) {
      await tx
        .update(followUps)
        .set({ dealId: kept.id })
        .where(and(eq(followUps.dealId, closing.id), isNull(followUps.doneAt)));
    }
    await tx
      .update(followUps)
      .set({ customerId: survivorId })
      .where(eq(followUps.customerId, otherId));
    await tx
      .update(followUpEvents)
      .set({ customerId: survivorId })
      .where(eq(followUpEvents.customerId, otherId));
```

Удаление старого теста напоминаний сделок (его случаи — в `follow-ups-queue.int-spec.ts`):

```bash
git rm -q apps/api/test/deal-reminders.int-spec.ts
```

- [ ] **Step 4: Тесты проходят**

Run (временный PostgreSQL 16): `test/follow-ups-queue.int-spec.ts`, `test/follow-ups-api.int-spec.ts`, `test/follow-ups-speed.int-spec.ts` (с `FOLLOW_UPS_MEASURE`), `test/today.int-spec.ts`, `test/today-ai-idle.int-spec.ts`, `test/today-speed.int-spec.ts`, `test/crm-api.int-spec.ts`, `test/not-customer-crm.int-spec.ts`, `test/customer-profile.int-spec.ts`, `test/customer-merge-api.int-spec.ts`, `test/customer-erase-api.int-spec.ts`, `test/deals-api.int-spec.ts`, `test/deals-speed.int-spec.ts`, `test/analytics-api.int-spec.ts`; контракты — все; типы трёх пакетов; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: the follow-ups are the reminders of «Нужно действие» - a case of the customer from its day with why, the words and the time, riding along their other cases; «Застряли» waits for the day of a follow-up; an erasure takes their words, a merge moves them (stage 10, part 107)`

### Task 5: Отметки сами: «Молчит» через 3 дня после предложения, снятие отметок бота, когда клиент написал, и отметок закрытой сделки — в задаче `deal.sweep`

**Files:**
- Create: `apps/api/src/follow-ups/follow-up-sweep.ts`, `apps/api/test/follow-up-sweep.int-spec.ts`
- Modify: `apps/api/src/worker/worker.module.ts`, `apps/api/test/deal-sweep-job.int-spec.ts`

Решение 4: «Молчит» ставит код, не модель, — шагом фоновой задачи `deal.sweep` (раз в минуту, уже есть, одна за раз): отметка — строка таблицы, её видно в календаре, истории и счётчике, её можно перенести и закрыть, как любую. Вычисляемое условие (как источник очереди) этого не даёт. Тем же шагом: отметки бота закрываются, когда клиент написал позже (у «Думает» и «Обещал написать» — позже чем через 30 минут после отметки: «подумаю … спасибо» одним заходом её не снимает), отметки закрытой сделки — «сделка закрыта». Три запроса по множеству строк, каждый — с записью в историю (`system`).

- [ ] **Step 1: Тесты**

#### Файл `apps/api/test/follow-up-sweep.int-spec.ts`

```ts
import { FOLLOW_UP_SILENT_DAYS, followUpToday } from '@amin/contracts';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { conversations, customers, followUpEvents, followUps, messages } from '../src/db/schema.js';
import { FollowUpSweep } from '../src/follow-ups/follow-up-sweep.js';
import { DealWorld } from './support/deal-world.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms);

/*
 * The follow-ups the code keeps (stage 10, part 107), a step of `deal.sweep`: the bot's end when
 * the customer writes after them — «Думает» and «Обещал написать» later than 30 minutes after they
 * were set, «Молчит» at once; a manager's stay. Those of a deal that closed end with it. «Молчит»
 * comes three days after the last reply of an open deal with offers that the customer did not
 * answer, when the customer has no open follow-up — once for that reply.
 */
describe('the follow-ups the code keeps', () => {
  let world: DealWorld;
  let sweep: FollowUpSweep;

  const insert = async (customerId: string, values: Partial<typeof followUps.$inferInsert>) => {
    const [row] = await world.db
      .insert(followUps)
      .values({ customerId, dueOn: followUpToday(), reason: 'thinking', author: 'bot', ...values })
      .returning({ id: followUps.id });
    return row!.id;
  };
  const rowOf = async (id: string) => {
    const [row] = await world.db.select().from(followUps).where(eq(followUps.id, id));
    return row!;
  };
  const wrote = (conversationId: string, at: Date) =>
    world.db
      .update(conversations)
      .set({ lastCustomerMessageAt: at, lastMessageAt: at })
      .where(eq(conversations.id, conversationId));
  const say = (
    conversationId: string,
    author: 'customer' | 'ai' | 'manager',
    occurredAt: Date,
    status: 'received' | 'sent' | 'failed' = author === 'customer' ? 'received' : 'sent',
  ) =>
    world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: author === 'customer' ? 'in' : 'out',
      author,
      type: 'text',
      text: 'x',
      occurredAt,
      status,
    });
  /** A deal with offers: the customer wrote `asked` ago, the reply went `replied` ago. */
  const offered = async (
    asked: number,
    replied: number,
    stage: 'offers_shown' | 'discovery' = 'offers_shown',
  ) => {
    const deal = await world.deal(stage);
    await say(deal.conversation.id, 'customer', ago(asked));
    await say(deal.conversation.id, 'ai', ago(replied));
    await wrote(deal.conversation.id, ago(asked));
    return deal;
  };
  const silentOf = (customerId: string) =>
    world.db
      .select()
      .from(followUps)
      .where(eq(followUps.customerId, customerId))
      .orderBy(asc(followUps.id));

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    sweep = new FollowUpSweep(world.db);
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  it('ends the bot’s when the customer writes after them; a manager’s stay', async () => {
    const answered = await world.deal('offers_shown');
    const answeredId = await insert(answered.customerId, { updatedAt: ago(2 * HOUR) });
    await wrote(answered.conversation.id, ago(HOUR));
    const before = await world.deal('offers_shown');
    const beforeId = await insert(before.customerId, { updatedAt: ago(2 * HOUR) });
    await wrote(before.conversation.id, ago(3 * HOUR));
    // «Подумаю … спасибо»: the second word right after the follow-up does not end it.
    const thanks = await world.deal('offers_shown');
    const thanksId = await insert(thanks.customerId, { updatedAt: ago(20 * MINUTE) });
    await wrote(thanks.conversation.id, ago(5 * MINUTE));
    const silent = await world.deal('offers_shown');
    const silentId = await insert(silent.customerId, {
      reason: 'silent',
      updatedAt: ago(10 * MINUTE),
    });
    await wrote(silent.conversation.id, ago(5 * MINUTE));
    const managers = await world.deal('offers_shown');
    const managersId = await insert(managers.customerId, {
      reason: 'manager',
      author: 'manager',
      updatedAt: ago(2 * HOUR),
    });
    await wrote(managers.conversation.id, ago(HOUR));

    expect(await sweep.run()).toMatchObject({ answered: 2 });

    expect(await rowOf(answeredId)).toMatchObject({ outcome: 'customer_wrote', doneBy: null });
    expect(await rowOf(silentId)).toMatchObject({ outcome: 'customer_wrote' });
    for (const id of [beforeId, thanksId, managersId]) {
      expect((await rowOf(id)).doneAt).toBeNull();
    }
    const events = await world.db
      .select()
      .from(followUpEvents)
      .where(eq(followUpEvents.followUpId, answeredId));
    expect(events).toMatchObject([
      { kind: 'done', actor: 'system', outcome: 'customer_wrote', reason: 'thinking' },
    ]);
    expect(await sweep.run()).toMatchObject({ answered: 0 });
  });

  it('ends the follow-ups of a deal that closed, by its close', async () => {
    const lost = await world.deal('lost');
    const id = await insert(lost.customerId, {
      dealId: lost.id,
      reason: 'manager',
      author: 'manager',
    });

    expect(await sweep.run()).toMatchObject({ closed: 1 });

    const row = await rowOf(id);
    expect(row).toMatchObject({ outcome: 'deal_closed' });
    expect(row.doneAt?.getTime()).toBe((await world.row(lost.id)).closedAt?.getTime());
  });

  it('sets «Молчит» three days after an unanswered offer, once for that reply', async () => {
    const deal = await offered(
      (FOLLOW_UP_SILENT_DAYS + 2) * DAY,
      (FOLLOW_UP_SILENT_DAYS + 1) * DAY,
    );
    // Not yet: two days; the customer answered; no offers yet; a reply that did not go.
    const early = await offered(3 * DAY, 2 * DAY);
    const answered = await offered(3 * DAY, 4 * DAY);
    await say(answered.conversation.id, 'customer', ago(DAY));
    await wrote(answered.conversation.id, ago(DAY));
    const asking = await offered(5 * DAY, 4 * DAY, 'discovery');
    const failed = await world.deal('offers_shown');
    await say(failed.conversation.id, 'customer', ago(5 * DAY));
    await say(failed.conversation.id, 'manager', ago(4 * DAY), 'failed');
    await wrote(failed.conversation.id, ago(5 * DAY));
    // A follow-up open already; a contact «Не клиент».
    const planned = await offered(5 * DAY, 4 * DAY);
    await insert(planned.customerId, { reason: 'manager', author: 'manager', dueOn: '2030-01-01' });
    const marked = await offered(5 * DAY, 4 * DAY);
    await world.db
      .update(customers)
      .set({ notCustomer: 'spam', notCustomerAt: new Date() })
      .where(eq(customers.id, marked.customerId));

    expect(await sweep.run()).toMatchObject({ silent: 1 });

    const [silent] = await silentOf(deal.customerId);
    expect(silent).toMatchObject({
      reason: 'silent',
      author: 'bot',
      dealId: deal.id,
      dueOn: followUpToday(),
      doneAt: null,
      note: null,
    });
    for (const other of [early, answered, asking, failed, marked]) {
      expect(await silentOf(other.customerId)).toEqual([]);
    }
    expect(await silentOf(planned.customerId)).toHaveLength(1);
    const events = await world.db
      .select()
      .from(followUpEvents)
      .where(eq(followUpEvents.followUpId, silent!.id));
    expect(events).toMatchObject([{ kind: 'created', actor: 'system', reason: 'silent' }]);

    // Once for that reply: again — nothing; done by a manager — nothing either.
    expect(await sweep.run()).toMatchObject({ silent: 0 });
    await world.db
      .update(followUps)
      .set({ doneAt: new Date(), outcome: 'wrote' })
      .where(eq(followUps.id, silent!.id));
    expect(await sweep.run()).toMatchObject({ silent: 0 });
    expect(await silentOf(deal.customerId)).toHaveLength(1);

    // Deleted by a manager — not again for that reply either.
    expect(
      (await world.call('DELETE', `/follow-ups/${silent!.id}`, { as: world.admin })).statusCode,
    ).toBe(204);
    expect(await sweep.run()).toMatchObject({ silent: 0 });
  });

  it('does not set «Молчит» again when a manager changed it to their own and closed it', async () => {
    const deal = await offered(
      (FOLLOW_UP_SILENT_DAYS + 2) * DAY,
      (FOLLOW_UP_SILENT_DAYS + 1) * DAY,
    );
    expect(await sweep.run()).toMatchObject({ silent: 1 });
    const [silent] = await silentOf(deal.customerId);
    await world.db
      .update(followUps)
      .set({ reason: 'manager', author: 'manager', doneAt: new Date(), outcome: 'done' })
      .where(eq(followUps.id, silent!.id));
    expect(await sweep.run()).toMatchObject({ silent: 0 });
  });
});
```

#### Правка `apps/api/test/deal-sweep-job.int-spec.ts`

Было:

```ts
    expect(Object.keys(job?.output ?? {}).sort()).toEqual([
      'created',
      'failed',
      'leads',
      'moved',
      'read',
      'stopped',
    ]);
```

Стало:

```ts
    // Stage 10, part 107: and the follow-ups the code keeps.
    expect(Object.keys(job?.output ?? {}).sort()).toEqual([
      'created',
      'failed',
      'followUps',
      'leads',
      'moved',
      'read',
      'stopped',
    ]);
```

- [ ] **Step 2: Тесты падают**

Run (временный PostgreSQL 16): `test/follow-up-sweep.int-spec.ts`, `test/deal-sweep-job.int-spec.ts`
Expected: FAIL — нет файла `follow-up-sweep.js`; у вывода задачи нет `followUps`.

- [ ] **Step 3: Код**

#### Файл `apps/api/src/follow-ups/follow-up-sweep.ts`

```ts
import { FOLLOW_UP_SILENT_DAYS, FOLLOW_UP_TIME_ZONE } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';

/**
 * How long after the bot set «Думает» or «Обещал написать» a word of the customer does not end it:
 * «подумаю … спасибо» is one go of the customer's.
 */
export const FOLLOW_UP_ANSWER_GRACE_MINUTES = 30;
/** The «Молчит» of one run at most; the rest come in the next minute. */
export const FOLLOW_UP_SILENT_LIMIT = 500;

/** What a run did. */
export interface FollowUpSweepOutcome {
  /** The bot's follow-ups that ended: the customer wrote after them. */
  answered: number;
  /** The follow-ups of a deal that closed. */
  closed: number;
  /** The new «Молчит». */
  silent: number;
}

/**
 * The follow-ups the code keeps (stage 10, part 107), a step of `deal.sweep` once a minute: the
 * bot's end when the customer writes after them, a closed deal's end with it, and «Молчит» comes
 * FOLLOW_UP_SILENT_DAYS days after the last reply that went to the customer of an open deal with
 * offers — the stage «Подборка показана» or «Тур выбран» — when the customer did not answer it and
 * has no open follow-up; once for that reply. Nothing is sent to the customer: a manager writes.
 * Three statements over the sets of rows, each with its entries of the history (`system`).
 */
@Injectable()
export class FollowUpSweep {
  constructor(@InjectDb() private readonly db: Db) {}

  async run(): Promise<FollowUpSweepOutcome> {
    return withoutCustomerData('keep the follow-ups', async () => {
      const answered = await this.db.execute(sql`
        with ended as (
          update follow_ups f set done_at = now(), outcome = 'customer_wrote'
          where f.done_at is null and f.author = 'bot'
            and exists (
              select 1 from conversations v
              where v.customer_id = f.customer_id
                and v.last_customer_message_at > f.updated_at + case
                  when f.reason = 'silent' then interval '0 minutes'
                  else make_interval(mins => ${FOLLOW_UP_ANSWER_GRACE_MINUTES}::int) end
            )
          returning f.id, f.customer_id, f.reason, f.due_on
        )
        insert into follow_up_events (follow_up_id, customer_id, kind, actor, reason, due_on, outcome)
        select id, customer_id, 'done', 'system', reason, due_on, 'customer_wrote' from ended`);
      const closed = await this.db.execute(sql`
        with ended as (
          update follow_ups f set done_at = coalesce(d.closed_at, now()), outcome = 'deal_closed'
          from deals d
          where d.id = f.deal_id and f.done_at is null and d.stage in ('returned', 'lost')
          returning f.id, f.customer_id, f.reason, f.due_on, f.done_at
        )
        insert into follow_up_events (follow_up_id, customer_id, at, kind, actor, reason, due_on, outcome)
        select id, customer_id, done_at, 'done', 'system', reason, due_on, 'deal_closed' from ended`);
      const silent = await this.db.execute(sql`
        with candidates as (
          select d.id as deal_id, d.customer_id, r.at as replied_at
          from deals d
          join customers c on c.id = d.customer_id
          join conversations v on v.id = d.conversation_id
          cross join lateral (
            select max(m.occurred_at) as at from messages m
            where m.conversation_id = v.id and m.direction = 'out'
              and m.author in ('ai', 'manager') and m.status not in ('failed', 'cancelled')
          ) r
          where d.stage in ('offers_shown', 'tour_chosen')
            and c.erased_at is null and c.archived_at is null and c.not_customer is null
            and r.at <= now() - make_interval(days => ${FOLLOW_UP_SILENT_DAYS}::int)
            and not exists (
              select 1 from conversations w
              where w.customer_id = d.customer_id and w.last_customer_message_at >= r.at
            )
            and not exists (
              select 1 from follow_ups f where f.customer_id = d.customer_id and f.done_at is null
            )
            and not exists (
              select 1 from follow_up_events e
              where e.customer_id = d.customer_id and e.kind = 'created' and e.reason = 'silent'
                and e.at >= r.at
            )
          order by r.at, d.id
          limit ${FOLLOW_UP_SILENT_LIMIT}
        ), made as (
          insert into follow_ups (customer_id, deal_id, due_on, reason, author, since_at)
          select customer_id, deal_id, (now() at time zone ${FOLLOW_UP_TIME_ZONE})::date, 'silent',
            'bot', replied_at
          from candidates
          returning id, customer_id, due_on
        )
        insert into follow_up_events (follow_up_id, customer_id, kind, actor, reason, due_on)
        select id, customer_id, 'created', 'system', 'silent', due_on from made`);
      return {
        answered: answered.rowCount ?? 0,
        closed: closed.rowCount ?? 0,
        silent: silent.rowCount ?? 0,
      };
    });
  }
}
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
import { DealSweep } from '../deals/deal-sweep.service.js';
```

Стало:

```ts
import { DealSweep } from '../deals/deal-sweep.service.js';
import { FollowUpSweep } from '../follow-ups/follow-up-sweep.js';
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
  kgsRates: KgsRateUpdater,
  bookingNight: BookingNight,
): JobHandler[] {
```

Стало:

```ts
  kgsRates: KgsRateUpdater,
  bookingNight: BookingNight,
  followUpSweep: FollowUpSweep,
): JobHandler[] {
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
    jobHandler(dealSweepQueue, (job) =>
      sweepEnabled ? sweep.run({ signal: job.signal }) : Promise.resolve({ skipped: true }),
    ),
```

Стало:

```ts
    // Stage 10, part 107: after the deals, the follow-ups the code keeps (FollowUpSweep).
    jobHandler(dealSweepQueue, async (job) =>
      sweepEnabled
        ? { ...(await sweep.run({ signal: job.signal })), followUps: await followUpSweep.run() }
        : { skipped: true },
    ),
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
        DealSweep,
        HotelSync,
```

Стало:

```ts
        DealSweep,
        FollowUpSweep,
        HotelSync,
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
            DealSweep,
            KgsRateUpdater,
            BookingNight,
          ],
```

Стало:

```ts
            DealSweep,
            KgsRateUpdater,
            BookingNight,
            FollowUpSweep,
          ],
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
            kgsRates: KgsRateUpdater,
            bookingNight: BookingNight,
          ): JobHandler[] => [
```

Стало:

```ts
            kgsRates: KgsRateUpdater,
            bookingNight: BookingNight,
            followUpSweep: FollowUpSweep,
          ): JobHandler[] => [
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
              kgsRates,
              bookingNight,
            ),
```

Стало:

```ts
              kgsRates,
              bookingNight,
              followUpSweep,
            ),
```

- [ ] **Step 4: Тесты проходят**

Run (временный PostgreSQL 16): `test/follow-up-sweep.int-spec.ts`, `test/deal-sweep-job.int-spec.ts`, `test/deal-sweep.int-spec.ts`, `test/worker.int-spec.ts`; типы API; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: the code keeps the follow-ups - «Молчит» three days after an unanswered offer, the bot's end when the customer writes, a closed deal's end with it; a step of deal.sweep (stage 10, part 107)`

### Task 6: Бот ставит отметку: инструмент `set_follow_up`, правило ответа; клиенту бот не пишет первым

**Files:**
- Create: `apps/api/src/follow-ups/bot-follow-ups.ts`, `apps/api/src/ai/ai-follow-up-tool.spec.ts`, `apps/api/test/bot-follow-ups.int-spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-leads.ts`, `apps/api/src/ai/ai-context.ts` (`AI_RULES`), `apps/api/src/ai/ai-turn.ts` (`NOT_REPEATED`)
- Modify (тесты места инструментов, длины и хэша правил): `apps/api/test/ai-tools.int-spec.ts`, `ai-turn.int-spec.ts`, `test-chat-runner.int-spec.ts` (перечень инструментов), `apps/api/src/ai/prompt-additions.spec.ts`, `settings-in-texts.spec.ts`, `ai-hotel-photos-tool.spec.ts`, `ai-hotel-variants-tool.spec.ts`, `ai-hotel-info-tool.spec.ts`, `ai-compare-departures-tool.spec.ts`, `ai-manager-note-tool.spec.ts`, `ai-find-facts-tool.spec.ts`, `ai-excursion-tools.spec.ts`, `ai-turn-repeat.spec.ts`

Решение 5: инструмент `set_follow_up` (`reason`: `thinking` / `will_write`; `when` — слова клиента о сроке; `date` — дата, если модель её поняла; `note` — для менеджера одной фразой). День считает код (`botFollowUpDay`, задача 2). Отметка пишется через `AiLeads.followUp` (как пометки менеджеру): у тестового чата и проверки `ai-eval` этого метода нет — ничего не пишется, модель получает тот же ответ. Открытая отметка бота у клиента (в том числе «Молчит») — одна: новая её заменяет (день, причина, слова; история — «изменил бот»). Правило `AI_RULES`: вызвать инструмент, клиенту об отметке не писать и не обещать написать первым — пишет менеджер.

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/ai/ai-follow-up-tool.spec.ts`

```ts
import { followUpToday, type SettingKey, settingDefinition, shiftDay } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { AiTools, FOLLOW_UP_SET } from './ai-tools.js';
import { NOT_REPEATED } from './ai-turn.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };

type Set = [string, { reason: string; dueOn: string; approx: boolean; note: string | null }];

/** The tools whose store keeps the follow-ups in `set`; without a store — the test chat. */
const toolsSetting = (set?: Set[]) =>
  new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: unused, current: unused },
    settings,
    set === undefined
      ? { create: unused }
      : {
          create: unused,
          followUp: (conversationId: string, input: Set[1]) => {
            set.push([conversationId, input]);
            return Promise.resolve();
          },
        },
    { active: () => Promise.resolve(new Map()) },
  );

/*
 * Stage 10, part 107 (the owner: «что у нас происходит с клиентами которые говорят я подумаю … или
 * напишу позже»; «Пишет менеджер»): the bot sets a follow-up of the calendar; the day is the code's.
 */
describe('a follow-up the bot sets (stage 10, part 107)', () => {
  it('sets the day of the customer’s words and tells the model not to tell the customer', async () => {
    const set: Set[] = [];

    const result = await toolsSetting(set).call(
      'set_follow_up',
      JSON.stringify({
        reason: 'will_write',
        when: 'через три дня',
        date: null,
        note: '  Думает над Rixos, посоветуется с мужем ',
      }),
      context,
    );

    const dueOn = shiftDay(followUpToday(), 3);
    expect(result.error).toBeUndefined();
    expect(result.handoff).toBeUndefined();
    expect(result.output).toEqual({
      status: 'set',
      due_on: dueOn,
      approx: false,
      message: FOLLOW_UP_SET,
    });
    expect(set).toEqual([
      [
        context.conversationId,
        {
          reason: 'will_write',
          dueOn,
          approx: false,
          note: 'Думает над Rixos, посоветуется с мужем',
        },
      ],
    ]);
    expect(FOLLOW_UP_SET).toContain('не обещай написать первым');
  });

  it('«подумаю» without a day — in two days; empty words are none', async () => {
    const set: Set[] = [];

    await toolsSetting(set).call(
      'set_follow_up',
      JSON.stringify({ reason: 'thinking', when: null, date: null, note: '  ' }),
      context,
    );

    expect(set).toEqual([
      [
        context.conversationId,
        { reason: 'thinking', dueOn: shiftDay(followUpToday(), 2), approx: false, note: null },
      ],
    ]);
  });

  it('writes nothing without a store (the test chat), and answers the same', async () => {
    const result = await toolsSetting().call(
      'set_follow_up',
      JSON.stringify({ reason: 'thinking', when: 'после зарплаты', date: null, note: null }),
      context,
    );

    expect(result.output).toMatchObject({ status: 'set', approx: true });
  });

  it('refuses a reason the bot does not set', async () => {
    const result = await toolsSetting([]).call(
      'set_follow_up',
      JSON.stringify({ reason: 'silent', when: null, date: null, note: null }),
      context,
    );

    expect(result.error).toBe('bad_request: reason');
  });

  it('comes last, is never answered again by the pass, and the rules tell when to call it', () => {
    const tools = toolsSetting([]);

    expect(tools.definitions.at(-1)!.name).toBe('set_follow_up');
    expect(tools.definitions.at(-1)!.description).toContain('Клиенту об отметке не пиши');
    expect(NOT_REPEATED.has('set_follow_up')).toBe(true);
    expect(AI_RULES).toContain('вызови set_follow_up');
    expect(AI_RULES).toContain('не обещай написать первым');
  });
});
```

#### Файл `apps/api/test/bot-follow-ups.int-spec.ts`

```ts
import { followUpToday, shiftDay } from '@amin/contracts';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { customers, followUpEvents, followUps } from '../src/db/schema.js';
import { setBotFollowUp } from '../src/follow-ups/bot-follow-ups.js';
import { DealWorld } from './support/deal-world.js';

const TODAY = followUpToday();
const day = (days: number) => shiftDay(TODAY, days);

/*
 * The follow-up the bot sets (stage 10, part 107): on the customer of the conversation, with their
 * open deal; one open of the bot's for a customer — a new one takes its place; a manager's stays
 * beside it. A customer erased or «Не клиент» gets none.
 */
describe('the follow-up the bot sets', () => {
  let world: DealWorld;

  const of = (customerId: string) =>
    world.db
      .select()
      .from(followUps)
      .where(eq(followUps.customerId, customerId))
      .orderBy(asc(followUps.id));

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  it('sets one on the customer and their open deal, and changes it the next time', async () => {
    const deal = await world.deal('offers_shown');

    expect(
      await setBotFollowUp(world.db, deal.conversation.id, {
        reason: 'thinking',
        dueOn: day(2),
        approx: false,
        note: 'Думает над Rixos',
      }),
    ).toBe('set');
    expect(
      await setBotFollowUp(world.db, deal.conversation.id, {
        reason: 'will_write',
        dueOn: day(10),
        approx: true,
        note: null,
      }),
    ).toBe('changed');

    const rows = await of(deal.customerId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      dealId: deal.id,
      reason: 'will_write',
      dueOn: day(10),
      approx: true,
      // No new words: the words of before stay.
      note: 'Думает над Rixos',
      author: 'bot',
      createdBy: null,
      assigneeId: null,
    });
    const events = await world.db
      .select()
      .from(followUpEvents)
      .where(eq(followUpEvents.followUpId, rows[0]!.id))
      .orderBy(asc(followUpEvents.id));
    expect(events).toMatchObject([
      { kind: 'created', actor: 'bot', reason: 'thinking', dueOn: day(2) },
      { kind: 'changed', actor: 'bot', reason: 'will_write', dueOn: day(10), fromDueOn: day(2) },
    ]);
  });

  it('leaves a manager’s beside it, and replaces the bot’s «Молчит»', async () => {
    const deal = await world.deal('offers_shown');
    await world.db.insert(followUps).values([
      { customerId: deal.customerId, dueOn: day(5), reason: 'manager', author: 'manager' },
      { customerId: deal.customerId, dueOn: TODAY, reason: 'silent', author: 'bot' },
    ]);

    await setBotFollowUp(world.db, deal.conversation.id, {
      reason: 'thinking',
      dueOn: day(2),
      approx: false,
      note: null,
    });

    expect((await of(deal.customerId)).map((row) => [row.reason, row.author])).toEqual([
      ['manager', 'manager'],
      ['thinking', 'bot'],
    ]);
  });

  it('sets none for a customer erased or «Не клиент»', async () => {
    const deal = await world.deal('offers_shown');
    await world.db
      .update(customers)
      .set({ notCustomer: 'partner', notCustomerAt: new Date() })
      .where(eq(customers.id, deal.customerId));

    expect(
      await setBotFollowUp(world.db, deal.conversation.id, {
        reason: 'thinking',
        dueOn: day(2),
        approx: false,
        note: null,
      }),
    ).toBe('none');
    expect(await of(deal.customerId)).toEqual([]);
  });
});
```

Места инструментов в тестах прежних частей и длина правил — механические правки (новый инструмент последним; к длине правил — строка `set_follow_up`, 354 знака с переводом строки). Скрипт из корня репозитория (`python3 tools107.py`; в репозиторий не кладётся), каждая замена проверяет, сколько раз встречается её текст:

```python
# Part 107: set_follow_up comes last; the rules are longer by its line.
A = 'apps/api/src/ai/'
EDITS = {
    'ai-hotel-photos-tool.spec.ts': [
        ('    expect(names.slice(-13)).toEqual([',
         '    // Stage 10, part 107: set_follow_up last.\n    expect(names.slice(-14, -1)).toEqual([', 1),
    ],
    'ai-hotel-variants-tool.spec.ts': [
        ('    expect(names.slice(-13)).toEqual([',
         '    // Stage 10, part 107: set_follow_up last.\n    expect(names.slice(-14, -1)).toEqual([', 1),
    ],
    'ai-hotel-info-tool.spec.ts': [
        ('    expect(names.slice(-9)).toEqual([',
         '    // Stage 10, part 107: set_follow_up last.\n    expect(names.slice(-10, -1)).toEqual([', 1),
        ('definitions.at(-9)!.description', 'definitions.at(-10)!.description', 1),
    ],
    'ai-compare-departures-tool.spec.ts': [
        ('    const definition = tools.definitions.at(-6)!;',
         '    // Stage 10, part 107: set_follow_up last.\n    const definition = tools.definitions.at(-7)!;', 1),
    ],
    'ai-manager-note-tool.spec.ts': [
        ("    expect(tools.definitions.at(-5)!.name).toBe('note_for_manager');",
         "    // Stage 10, part 107: set_follow_up last.\n    expect(tools.definitions.at(-6)!.name).toBe('note_for_manager');", 1),
    ],
    'ai-find-facts-tool.spec.ts': [
        ('    expect(names.slice(-5)).toEqual([',
         '    // Stage 10, part 107: set_follow_up last.\n    expect(names.slice(-6, -1)).toEqual([', 1),
    ],
    'ai-excursion-tools.spec.ts': [
        ('    expect(names.slice(-4)).toEqual([',
         '    // Stage 10, part 107: set_follow_up last.\n    expect(names.slice(-5, -1)).toEqual([', 1),
    ],
    'ai-turn-repeat.spec.ts': [
        ("      'send_hotel_photos',\n    ]);\n    for (const name of NOT_REPEATED)",
         "      'send_hotel_photos',\n      // Stage 10, part 107.\n      'set_follow_up',\n    ]);\n    for (const name of NOT_REPEATED)", 1),
    ],
    '../../test/ai-tools.int-spec.ts': [
        ("      'create_excursion_lead',\n    ]);\n    for (const definition of tools.definitions) {",
         "      'create_excursion_lead',\n      // Stage 10, part 107.\n      'set_follow_up',\n    ]);\n    for (const definition of tools.definitions) {", 1),
    ],
    '../../test/ai-turn.int-spec.ts': [
        ("      'create_excursion_lead',\n    ]);\n    expect((request!.input as ResponseInputItem[]).at(-1))",
         "      'create_excursion_lead',\n      // Stage 10, part 107.\n      'set_follow_up',\n    ]);\n    expect((request!.input as ResponseInputItem[]).at(-1))", 1),
    ],
    '../../test/test-chat-runner.int-spec.ts': [
        ("      'create_excursion_lead',\n    ]);\n    expect(request).toMatchObject({ model: 'gpt-6-luna'",
         "      'create_excursion_lead',\n      // Stage 10, part 107.\n      'set_follow_up',\n    ]);\n    expect(request).toMatchObject({ model: 'gpt-6-luna'", 1),
    ],
    'prompt-additions.spec.ts': [
        ('    // the list of the nearest day of the hotels shown by the code, +235.\n',
         '    // the list of the nearest day of the hotels shown by the code, +235.\n'
         '    // Stage 10, part 107: set_follow_up of «подумаю» and «напишу позже», +354.\n', 1),
        ('        291 +\n        235,\n', '        291 +\n        235 +\n        354,\n', 1),
    ],
}
for name, edits in EDITS.items():
    path = A + name
    text = open(path, encoding='utf8').read()
    for was, now, times in edits:
        found = text.count(was)
        if found != times:
            raise SystemExit(f'{name}: {was!r} {found} times, not {times}')
        text = text.replace(was, now)
    open(path, 'w', encoding='utf8').write(text)
```

Хэш правил по умолчанию (`settings-in-texts.spec.ts`) — новый (строка `set_follow_up`; значение — из вывода теста после правки `AI_RULES`):

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // the list of the nearest day of the hotels shown by the code (nearest_shown, nearest_search).
    ).toBe('618e87a897da455719f7dc3ed4cf58f56a7e8704275842cffb76b2744e395448');
```

Стало:

```ts
      // the list of the nearest day of the hotels shown by the code (nearest_shown, nearest_search).
      // part 107: set_follow_up of «подумаю» and «напишу позже», no word of it to the customer.
    ).toBe('c1b8d563b933052cac37534b6687c0cd008399424f997551dffa593251612f86');
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run src/ai/ai-follow-up-tool.spec.ts src/ai/prompt-additions.spec.ts src/ai/ai-hotel-photos-tool.spec.ts src/ai/ai-hotel-variants-tool.spec.ts src/ai/ai-hotel-info-tool.spec.ts src/ai/ai-compare-departures-tool.spec.ts src/ai/ai-manager-note-tool.spec.ts src/ai/ai-find-facts-tool.spec.ts src/ai/ai-excursion-tools.spec.ts src/ai/ai-turn-repeat.spec.ts`; интеграционный `test/bot-follow-ups.int-spec.ts`.
Expected: FAIL — нет `FOLLOW_UP_SET`, инструмента `set_follow_up` (`unknown_tool`) и файла `bot-follow-ups.js`; места инструментов прежних частей сдвинуты на один.

- [ ] **Step 3: Код**

#### Файл `apps/api/src/follow-ups/bot-follow-ups.ts`

```ts
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { conversations, customers, followUpEvents, followUps } from '../db/schema.js';
import { openDealOf } from './follow-ups-store.js';

/** What the bot sets: the reason, the day the code worked out, «примерно», its words for the manager. */
export interface BotFollowUp {
  reason: 'thinking' | 'will_write';
  dueOn: string;
  approx: boolean;
  note: string | null;
}

/**
 * The follow-up the bot sets on the customer of the conversation (stage 10, part 107): a customer
 * has one open of the bot's at most («Думает», «Обещал написать», «Молчит») — a new one takes its
 * place, its words stay when it brings none; a manager's stays beside it. With the open deal of the
 * customer, whoever holds them writes (`assignee_id` empty). None for a customer erased or «Не
 * клиент». An entry of the history in the bot's name.
 */
export async function setBotFollowUp(
  db: Db,
  conversationId: string,
  input: BotFollowUp,
): Promise<'set' | 'changed' | 'none'> {
  return db.transaction(async (tx) => {
    const [customer] = await tx
      .select({
        id: customers.id,
        erasedAt: customers.erasedAt,
        notCustomer: customers.notCustomer,
      })
      .from(conversations)
      .innerJoin(customers, eq(customers.id, conversations.customerId))
      .where(eq(conversations.id, conversationId))
      .for('key share', { of: customers });
    if (customer === undefined || customer.erasedAt !== null || customer.notCustomer !== null) {
      return 'none' as const;
    }
    const [open] = await tx
      .select()
      .from(followUps)
      .where(
        and(
          eq(followUps.customerId, customer.id),
          isNull(followUps.doneAt),
          eq(followUps.author, 'bot'),
          inArray(followUps.reason, ['thinking', 'will_write', 'silent']),
        ),
      )
      .orderBy(asc(followUps.dueOn), asc(followUps.id))
      .limit(1)
      .for('update');
    if (open !== undefined) {
      await tx
        .update(followUps)
        .set({
          dueOn: input.dueOn,
          reason: input.reason,
          approx: input.approx,
          note: input.note ?? open.note,
          sinceAt: sql`now()`,
        })
        .where(eq(followUps.id, open.id));
      await tx.insert(followUpEvents).values({
        followUpId: open.id,
        customerId: customer.id,
        kind: 'changed',
        actor: 'bot',
        reason: input.reason,
        dueOn: input.dueOn,
        fromDueOn: open.dueOn === input.dueOn ? null : open.dueOn,
      });
      return 'changed' as const;
    }
    const [made] = await tx
      .insert(followUps)
      .values({
        customerId: customer.id,
        dealId: await openDealOf(tx, customer.id),
        dueOn: input.dueOn,
        reason: input.reason,
        approx: input.approx,
        note: input.note,
        author: 'bot',
      })
      .returning({ id: followUps.id });
    await tx.insert(followUpEvents).values({
      followUpId: made!.id,
      customerId: customer.id,
      kind: 'created',
      actor: 'bot',
      reason: input.reason,
      dueOn: input.dueOn,
    });
    return 'set' as const;
  });
}
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
```

Стало:

```ts
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import { type BotFollowUp, setBotFollowUp } from '../follow-ups/bot-follow-ups.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
  /**
   * The note the AI leaves the manager without a handoff (stage 10, part 37a): a note of the system
```

Стало:

```ts
  /**
   * The follow-up the AI sets (stage 10, part 107): «подумаю», «напишу через три дня» — a day of the
   * calendar on which a manager writes to the customer. The AI never writes first.
   */
  async followUp(conversationId: string, input: BotFollowUp): Promise<void> {
    await setBotFollowUp(this.db, conversationId, input);
  }

  /**
   * The note the AI leaves the manager without a handoff (stage 10, part 37a): a note of the system
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  BUDGET_CURRENCIES,
  type ChildPlaces,
  daysBetween,
```

Стало:

```ts
  BUDGET_CURRENCIES,
  type ChildPlaces,
  daysBetween,
  followUpToday,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** What `note_for_manager` takes (stage 10, part 37a). */
const ManagerNoteInput = z.object({
```

Стало:

```ts
/** What `set_follow_up` takes (stage 10, part 107): the day is the code's (botFollowUpDay). */
const FollowUpInput = z.object({
  reason: z
    .enum(['thinking', 'will_write'])
    .describe(
      'thinking - клиент думает («подумаю», «посоветуюсь», «пока думаем»); will_write - обещал написать сам («напишу позже», «через три дня», «после зарплаты»)',
    ),
  when: z
    .string()
    .max(100)
    .nullable()
    .describe(
      'Слова клиента о сроке, как он их написал: «через три дня», «в понедельник», «после зарплаты»; срока нет - null',
    ),
  date: z
    .string()
    .max(10)
    .nullable()
    .describe(
      'Дата срока YYYY-MM-DD, если она ясна из слов клиента; иначе null. День считает система',
    ),
  note: z
    .string()
    .max(200)
    .nullable()
    .describe(
      'Для менеджера одной фразой: что клиент сказал и о каком варианте, например «Думает над Rixos на 20-27.01, посоветуется с мужем»; без телефонов',
    ),
});

/** What `note_for_manager` takes (stage 10, part 37a). */
const ManagerNoteInput = z.object({
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const NOTE_EMPTY = 'Пометка пустая: напиши одной фразой, о чём спросил клиент.';
```

Стало:

```ts
const NOTE_EMPTY = 'Пометка пустая: напиши одной фразой, о чём спросил клиент.';
/** What the model reads when it set a follow-up (stage 10, part 107: «Пишет менеджер»). */
export const FOLLOW_UP_SET =
  'Отметка для менеджера поставлена: в этот день он сам напишет клиенту. Клиенту о ней не пиши и не обещай написать первым; ответь клиенту как обычно.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          'keepPhone' | 'noteForManager' | 'phoneAsks' | 'questionForManager' | 'createExcursion'
```

Стало:

```ts
          | 'keepPhone'
          | 'noteForManager'
          | 'phoneAsks'
          | 'questionForManager'
          | 'createExcursion'
          // A follow-up of the calendar (stage 10, part 107); none — the test chat: none is set.
          | 'followUp'
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      this.#createExcursionLead(),
    ];
```

Стало:

```ts
      this.#createExcursionLead(),
      // Stage 10, part 107: the follow-ups of the calendar, last; the cache of the prompt resets once.
      this.#setFollowUp(),
    ];
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /**
   * A note for the manager without a handoff (stage 10, part 37a; the task of 26.11, task 5: a
```

Стало:

```ts
  /**
   * A follow-up of the calendar (stage 10, part 107 — the owner: «клиенты которые говорят я подумаю
   * … или напишу позже или через три дня»; «Пишет менеджер»): the day a manager writes to the
   * customer, of the customer's words by the code (botFollowUpDay) — never the model's alone. The
   * AI tells the customer nothing of it and never promises to write first.
   */
  #setFollowUp() {
    return tool({
      name: 'set_follow_up',
      description:
        'Ставит менеджеру отметку в календаре: в этот день менеджер сам напишет клиенту. Вызывай, когда клиент говорит, что подумает («подумаю», «посоветуюсь», «пока думаем»), или обещает написать позже сам («напишу через три дня», «в понедельник», «после зарплаты», «в следующем месяце»). День считает система по словам клиента. Клиенту об отметке не пиши и не обещай, что напишешь сам: ответь как обычно.',
      schema: FollowUpInput,
      run: async (input, context): Promise<ToolOutcome> => {
        const day = botFollowUpDay(
          { reason: input.reason, when: input.when, date: input.date },
          followUpToday(),
        );
        const note = input.note?.trim() ?? '';
        await this.leads.followUp?.(context.conversationId, {
          reason: input.reason,
          dueOn: day.dueOn,
          approx: day.approx,
          note: note === '' ? null : note,
        });
        return {
          output: { status: 'set', due_on: day.dueOn, approx: day.approx, message: FOLLOW_UP_SET },
        };
      },
    });
  }

  /**
   * A note for the manager without a handoff (stage 10, part 37a; the task of 26.11, task 5: a
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { FunctionTool } from 'openai/resources/responses/responses';
import * as z from 'zod';
```

Стало:

```ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { FunctionTool } from 'openai/resources/responses/responses';
import * as z from 'zod';
import { botFollowUpDay } from '../follow-ups/follow-up-dates.js';
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
  'note_for_manager',
  'send_hotel_photos',
  CHOOSE_OFFERS,
]);
```

Стало:

```ts
  'note_for_manager',
  'send_hotel_photos',
  // Stage 10, part 107: a follow-up of the calendar.
  'set_follow_up',
  CHOOSE_OFFERS,
]);
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Один ход — одно сообщение клиенту (список вариантов и фото система отправляет сама, отдельно).`;
```

Стало:

```ts
- Клиент говорит, что подумает («подумаю», «посоветуюсь», «пока думаем») или обещает написать позже сам («напишу через три дня», «в понедельник», «после зарплаты») - вызови set_follow_up: срок его словами в when, дату - только если она ясна. Это отметка менеджеру: в этот день клиенту напишет менеджер. Клиенту о ней не пиши и не обещай написать первым.
- Один ход — одно сообщение клиенту (список вариантов и фото система отправляет сама, отдельно).`;
```

- [ ] **Step 4: Тесты проходят**

Run: все тесты `src/ai` (`pnpm --filter @amin/api exec vitest run src/ai`); интеграционные `test/bot-follow-ups.int-spec.ts`, `test/ai-test-chat.int-spec.ts`; типы API; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: the bot sets a follow-up of «подумаю» and «напишу позже» - set_follow_up, the day by the code, the rule of the reply; it tells the customer nothing and never writes first (stage 10, part 107)`

### Task 7: Админка: «Календарь» (вид, фильтры в адресе, массовые действия, счётчик в меню), «Отметка» в карточке, шапке чата и строке «Нужно действие»; напоминание сделки уходит

**Files:**
- Create: `apps/admin/src/api/follow-ups.ts`, `apps/admin/src/follow-ups/use-follow-ups.ts`, `apps/admin/src/follow-ups/follow-up-text.ts`, `apps/admin/src/follow-ups/follow-up-text.spec.ts`, `apps/admin/src/follow-ups/follow-up-dialog.tsx`, `apps/admin/src/follow-ups/follow-up-actions.tsx`, `apps/admin/src/follow-ups/customer-follow-ups.tsx`, `apps/admin/src/pages/calendar-page.tsx`, `apps/admin/src/pages/calendar-page.spec.tsx`, `apps/admin/src/pages/follow-ups.spec.tsx`
- Modify: `apps/admin/src/deals/deals-keys.ts`, `apps/admin/src/layout/nav.ts`, `apps/admin/src/layout/app-layout.tsx`, `apps/admin/src/app.tsx`, `apps/admin/src/i18n/ru-ui.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/crm/crm-list.tsx`, `apps/admin/src/crm/customer-card.tsx`, `apps/admin/src/conversations/conversation-thread.tsx`, `apps/admin/src/today/today-text.ts`, `apps/admin/src/realtime/use-realtime.ts`
- Delete: `apps/admin/src/deals/deal-reminder.tsx`
- Modify (API): `packages/contracts/src/deals.ts` (`DealUpdateSchema` без `reminder`), `apps/api/src/deals/deals-store.ts`
- Modify (тесты): `apps/admin/src/layout/app-layout.spec.tsx`, `apps/admin/src/pages/crm-page.spec.tsx`, `apps/admin/src/pages/crm-conveniences.spec.tsx`, `apps/api/test/follow-ups-queue.int-spec.ts`

Решения 6–8: пункт «Календарь» — в «Работе» сразу после «Клиенты», `/calendar`, для обеих ролей; красный значок — сегодня + просрочено (`GET /follow-ups/counts`, область по умолчанию: менеджеру — свои и ничьи, администратору — все). Вид по умолчанию — «Сегодня»; «Неделя» и «Месяц» — с переходом назад/вперёд; «Месяц» на широком экране — сетка дней с числом отметок по причинам (день открывает свой список), на телефоне и в остальных видах — список по дням. Фильтры — в адресе. Открыть карточку — ссылка на `/?customer=…` (карточка CRM). Окно отметки одно — в календаре, карточке, шапке чата и строке очереди.

- [ ] **Step 1: Тесты**

#### Файл `apps/admin/src/follow-ups/follow-up-text.spec.ts`

```ts
import type { FollowUpEvent } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { priceText } from '../search/search-text.js';
import {
  followUpLine,
  historyLine,
  lineOfReminder,
  offerText,
  quickDay,
  shiftedDay,
  shortDay,
} from './follow-up-text.js';

const t = createI18n().t;
/** 15.12.2026, a Tuesday. */
const TODAY = '2026-12-15';

/** The words of the follow-ups (stage 10, part 107). */
describe('the words of a follow-up', () => {
  const line = (values: Partial<Parameters<typeof followUpLine>[0]>) =>
    followUpLine(
      {
        reason: 'manager',
        dueOn: TODAY,
        dueTime: null,
        setAt: '2026-12-12T09:00:00.000Z',
        approx: false,
        ...values,
      },
      TODAY,
      t,
    );

  it('tells why and since when, as the owner wrote them', () => {
    expect(line({ reason: 'will_write' })).toBe('Обещал написать сегодня');
    expect(line({ reason: 'thinking' })).toBe('Думает с 12.12');
    expect(line({ reason: 'silent' })).toBe('Молчит 3 дня');
    expect(line({})).toBe('Напоминание на сегодня');
    expect(
      line({ reason: 'will_write', dueOn: '2026-12-20', approx: true, dueTime: '15:00' }),
    ).toBe('Обещал написать 20.12 · примерно · к 15:00');
    expect(line({ reason: 'manager', dueOn: '2026-12-13' })).toBe(
      'Напоминание на 13.12 · просрочено на 2 дня',
    );
  });

  it('reads the reminder of an API before the part as a manager’s', () => {
    expect(
      lineOfReminder({ on: TODAY, text: 'Перезвонить' }, Date.parse('2026-12-15T05:00:00Z')),
    ).toMatchObject({
      reason: 'manager',
      dueOn: TODAY,
      approx: false,
    });
  });

  it('tells what was offered', () => {
    expect(
      offerText(
        {
          source: 'lead',
          hotel: 'Rixos Premium',
          checkIn: '2027-01-20',
          nights: 7,
          price: 2_500,
          currency: 'USD',
        },
        t,
      ),
    ).toBe(`Заявка: Rixos Premium · 20.01 · 7 ночей · ${priceText(2_500, 'USD')}`);
    expect(
      offerText(
        {
          source: 'offer',
          hotel: 'Hilton',
          checkIn: null,
          nights: null,
          price: null,
          currency: null,
        },
        t,
      ),
    ).toBe('Предлагали: Hilton');
  });

  it('counts the quick days and the moves', () => {
    expect(quickDay('tomorrow', TODAY)).toBe('2026-12-16');
    expect(quickDay('in3', TODAY)).toBe('2026-12-18');
    expect(quickDay('week', TODAY)).toBe('2026-12-22');
    expect(quickDay('monday', TODAY)).toBe('2026-12-21');
    expect(shiftedDay('2026-12-10', TODAY, 1)).toBe('2026-12-16');
    expect(shiftedDay('2026-12-20', TODAY, 3)).toBe('2026-12-23');
    expect(shortDay('2027-01-05')).toBe('05.01');
  });

  it('tells the history: who, what, when', () => {
    const event = (values: Partial<FollowUpEvent>): FollowUpEvent => ({
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
      followUpId: null,
      at: '2026-12-15T09:00:00.000Z',
      kind: 'created',
      actor: 'bot',
      manager: null,
      reason: 'thinking',
      dueOn: '2026-12-17',
      fromDueOn: null,
      outcome: null,
      ...values,
    });
    expect(historyLine(event({}), t)).toBe('Бот: «Думает» на 17.12');
    expect(
      historyLine(
        event({
          kind: 'changed',
          actor: 'manager',
          manager: { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', name: 'Айпери' },
          fromDueOn: '2026-12-17',
          dueOn: '2026-12-20',
        }),
        t,
      ),
    ).toBe('Айпери: «Думает» перенесена с 17.12 на 20.12');
    expect(
      historyLine(event({ kind: 'done', actor: 'system', outcome: 'customer_wrote' }), t),
    ).toBe('Система: «Думает» — Клиент написал сам');
  });
});
```

#### Файл `apps/admin/src/pages/calendar-page.spec.tsx`

```tsx
import { type FollowUpRow, followUpToday, shiftDay, weekStart } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AT, calls, conversation, signedIn, STAFF } from '../test/conversations.js';
import { CUSTOMER } from '../test/customers.js';
import { addressNow, BAKYT, DEAL, renderAt } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

const TODAY = followUpToday();
const ROW = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e21';
const ROW_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e22';

const followUp = (values: Partial<FollowUpRow> = {}): FollowUpRow => ({
  id: ROW,
  dueOn: TODAY,
  dueTime: null,
  reason: 'will_write',
  approx: false,
  note: 'Напишу после зарплаты',
  author: 'bot',
  setAt: AT,
  createdAt: AT,
  holder: BAKYT,
  assignee: null,
  createdBy: null,
  doneAt: null,
  outcome: null,
  doneBy: null,
  customer: conversation().customer,
  conversationId: conversation().id,
  channel: 'whatsapp',
  deal: {
    id: DEAL,
    stage: 'offers_shown',
    destination: 'Турция',
    tripFrom: null,
    tripTo: null,
    amount: null,
    currency: null,
    closedAt: null,
  },
  offer: {
    source: 'offer',
    hotel: 'Rixos Premium',
    checkIn: '2027-01-20',
    nights: 7,
    price: 2_500,
    currency: 'USD',
  },
  lastCustomerMessageAt: null,
  canChange: true,
  canDelete: true,
  ...values,
});

/** The calendar with these rows at every read, the counts of the menu, the managers. */
function withCalendar(rows: FollowUpRow[] = [followUp()]): FetchMock {
  const api = signedIn(STAFF);
  api.on('GET', '/follow-ups', { status: 200, body: { rows, more: false, today: TODAY } });
  api.on('GET', '/follow-ups/counts', { status: 200, body: { today: 2, overdue: 1 } });
  api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
  api.on('PATCH', `/follow-ups/${ROW}`, { status: 200, body: followUp() });
  api.on('POST', `/follow-ups/${ROW}/done`, { status: 200, body: followUp({ doneAt: AT }) });
  api.on('POST', '/follow-ups/bulk', { status: 200, body: { changed: 2, skipped: 0 } });
  return api;
}

const lists = (api: FetchMock) =>
  calls(api, 'GET /api/follow-ups').map((call) => new URLSearchParams(call.search));

/** «Календарь» (stage 10, part 107). */
describe('the calendar of the follow-ups', () => {
  beforeAll(() => import('./calendar-page.js'));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in «Работа» right after «Клиенты», with today’s and the overdue beside it', async () => {
    const api = withCalendar();
    const { user } = renderAt('/');
    const menu = await screen.findByRole('navigation', { name: 'Меню' });

    const link = await within(menu).findByRole('link', { name: /Календарь/ });
    expect(
      await within(link).findByLabelText('Отметки на сегодня и просроченные: 3'),
    ).toBeInTheDocument();
    const names = within(menu)
      .getAllByRole('link')
      .map((item) => item.getAttribute('href'));
    expect(names.slice(0, 2)).toEqual(['/', '/calendar']);

    await user.click(link);

    expect(await screen.findByRole('heading', { name: 'Календарь' })).toBeInTheDocument();
    await waitFor(() => expect(lists(api).at(-1)?.get('from')).toBe(TODAY));
    expect(Object.fromEntries(lists(api).at(-1)!)).toEqual({
      from: TODAY,
      to: TODAY,
      scope: 'mine_or_none',
    });
    expect(calls(api, 'GET /api/follow-ups/counts')[0]?.search).toBe('?scope=mine_or_none');
  });

  it('shows who, why and since when, what was offered, the stage, the channel, who writes', async () => {
    withCalendar([followUp({ dueTime: '15:00', approx: true, lastCustomerMessageAt: AT })]);
    renderAt('/calendar');

    const row = await screen.findByText('Айгуль');
    const card = row.closest('[data-follow-up]') as HTMLElement;
    expect(row).toHaveAttribute('href', `/?customer=${CUSTOMER}`);
    expect(within(card).getByText('Обещал написать')).toBeInTheDocument();
    expect(
      within(card).getByText('Обещал написать сегодня · примерно · к 15:00'),
    ).toBeInTheDocument();
    expect(within(card).getByText('Напишу после зарплаты')).toBeInTheDocument();
    expect(
      within(card).getByText('Предлагали: Rixos Premium · 20.01 · 7 ночей · 2 500 USD'),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(/Предложены туры, Турция · WhatsApp · Пишет: Бакыт/),
    ).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Написать' })).toHaveAttribute(
      'href',
      `/conversations/${conversation().id}`,
    );
  });

  it('switches the views and keeps the filters in the address', async () => {
    const api = withCalendar();
    const { user } = renderAt('/calendar');
    await screen.findByText('Айгуль');

    await user.click(screen.getByRole('radio', { name: 'Неделя' }));
    await waitFor(() => expect(addressNow().get('view')).toBe('week'));
    await waitFor(() => expect(lists(api).at(-1)?.get('from')).toBe(weekStart(TODAY)));
    expect(lists(api).at(-1)?.get('to')).toBe(shiftDay(weekStart(TODAY), 6));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Причина' }), 'thinking');
    await waitFor(() => expect(addressNow().get('reason')).toBe('thinking'));
    await waitFor(() => expect(lists(api).at(-1)?.get('reason')).toBe('thinking'));

    await user.click(screen.getByRole('radio', { name: 'Просрочено' }));
    await waitFor(() => expect(lists(api).at(-1)?.get('overdue')).toBe('1'));
    expect(lists(api).at(-1)?.get('from')).toBeNull();
    expect(addressNow().get('reason')).toBe('thinking');
  });

  it('moves a row by a day and marks it done with its outcome', async () => {
    const api = withCalendar();
    const { user } = renderAt('/calendar');
    await screen.findByText('Айгуль');

    await user.click(screen.getByRole('button', { name: 'Перенести' }));
    await user.click(await screen.findByRole('menuitem', { name: '+1 день' }));
    await waitFor(() =>
      expect(calls(api, `PATCH /api/follow-ups/${ROW}`)[0]?.body).toEqual({
        dueOn: shiftDay(TODAY, 1),
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Готово' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Написал' }));
    await waitFor(() =>
      expect(calls(api, `POST /api/follow-ups/${ROW}/done`)[0]?.body).toEqual({
        outcome: 'wrote',
      }),
    );
  });

  it('chooses several rows and marks them done at once', async () => {
    const api = withCalendar([
      followUp(),
      followUp({ id: ROW_2, customer: { ...conversation().customer, name: 'Бакыт' } }),
    ]);
    const { user } = renderAt('/calendar');
    await screen.findByText('Айгуль');

    await user.click(screen.getByRole('checkbox', { name: 'Выбрать: Айгуль' }));
    await user.click(screen.getByRole('checkbox', { name: 'Выбрать: Бакыт' }));
    const bar = screen.getByRole('toolbar', { name: 'Действия с выбранными' });
    expect(within(bar).getByText('Выбрано: 2')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Готово' }));

    await waitFor(() =>
      expect(calls(api, 'POST /api/follow-ups/bulk')[0]?.body).toEqual({
        ids: [ROW, ROW_2],
        action: { kind: 'done', outcome: 'done' },
      }),
    );
    expect(await screen.findByText('Изменено: 2, пропущено: 0')).toBeInTheDocument();
  });

  it('adds a follow-up for a customer found by a name, on a quick day', async () => {
    const api = withCalendar([]);
    api.on('GET', '/customers', {
      status: 200,
      body: {
        customers: [
          {
            customer: conversation().customer,
            instagram: null,
            source: null,
            tags: [],
            lastContactAt: AT,
            assignedManager: null,
            openDeal: null,
            archivedAt: null,
            createdAt: AT,
          },
        ],
        nextBefore: null,
      },
    });
    api.on('POST', '/follow-ups', { status: 201, body: followUp() });
    const { user } = renderAt('/calendar');
    await screen.findByText('Отметок нет');

    await user.click(screen.getByRole('button', { name: 'Добавить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая отметка' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Клиент' }), 'Айг');
    await user.click(await within(dialog).findByRole('listitem'));
    await user.click(within(dialog).getByRole('button', { name: 'Через 3 дня' }));
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Причина' }), 'thinking');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(calls(api, 'POST /api/follow-ups')[0]?.body).toEqual({
        customerId: CUSTOMER,
        dueOn: shiftDay(TODAY, 3),
        dueTime: null,
        reason: 'thinking',
        note: null,
      }),
    );
  });
});
```

#### Файл `apps/admin/src/pages/follow-ups.spec.tsx`

```tsx
import { type CustomerFollowUps, type FollowUpRow, followUpToday } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AT,
  calls,
  conversation,
  ID,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import { cardRoute, crmRow, withCard, withCrm } from '../test/crm.js';
import { CUSTOMER } from '../test/customers.js';
import { BAKYT, dealSummary, renderAt } from '../test/deals.js';

const TODAY = followUpToday();
const ROW = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e21';

const followUp = (values: Partial<FollowUpRow> = {}): FollowUpRow => ({
  id: ROW,
  dueOn: TODAY,
  dueTime: null,
  reason: 'thinking',
  approx: false,
  note: 'Посоветуется с мужем',
  author: 'bot',
  setAt: AT,
  createdAt: AT,
  holder: BAKYT,
  assignee: null,
  createdBy: null,
  doneAt: null,
  outcome: null,
  doneBy: null,
  customer: conversation().customer,
  conversationId: conversation().id,
  channel: 'whatsapp',
  deal: null,
  offer: null,
  lastCustomerMessageAt: null,
  canChange: true,
  canDelete: true,
  ...values,
});

const ofCustomer = (values: Partial<CustomerFollowUps> = {}): CustomerFollowUps => ({
  open: [followUp()],
  done: [],
  history: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e31',
      followUpId: ROW,
      at: AT,
      kind: 'created',
      actor: 'bot',
      manager: null,
      reason: 'thinking',
      dueOn: TODAY,
      fromDueOn: null,
      outcome: null,
    },
  ],
  today: TODAY,
  ...values,
});

/** «Отметка» where a manager works with a customer (stage 10, part 107). */
describe('the follow-ups in the card, the chat and the queue', () => {
  beforeAll(async () => {
    await import('./crm-page.js');
    await import('../crm/customer-card.js');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the open ones in «Детали» of the card and the history; adds one there', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', `/follow-ups/customers/${CUSTOMER}`, { status: 200, body: ofCustomer() });
    api.on('POST', '/follow-ups', { status: 201, body: followUp() });
    const { user } = renderAt(cardRoute('details'));
    const panel = await screen.findByRole('dialog', { name: 'Клиент' });

    const block = await within(panel).findByRole('region', { name: 'Отметки' });
    expect(await within(block).findByText('Посоветуется с мужем')).toBeInTheDocument();
    expect(within(block).getByText(/^Думает с /)).toBeInTheDocument();
    await user.click(within(block).getByRole('button', { name: 'Добавить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая отметка' });
    await user.type(
      within(dialog).getByRole('textbox', { name: /Что сказал клиент/ }),
      'Позвонить',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() =>
      expect(calls(api, 'POST /api/follow-ups')[0]?.body).toMatchObject({
        customerId: CUSTOMER,
        reason: 'manager',
        note: 'Позвонить',
      }),
    );

    await user.click(within(panel).getByRole('tab', { name: 'История' }));
    expect(await within(panel).findByText(/Бот: «Думает» на /)).toBeInTheDocument();
  });

  it('opens the window from «Отметка» of the head of the chat', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation(), [message()]);
    api.on('GET', '/deals/assignees', { status: 200, body: { managers: [] } });
    api.on('POST', '/follow-ups', { status: 201, body: followUp() });
    const { user } = renderAt(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Отметка' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая отметка' });
    expect(within(dialog).getByText('Клиент: Айгуль')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'В понедельник' }));
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(calls(api, 'POST /api/follow-ups')).toHaveLength(1));
  });

  it('tells a follow-up of «Нужно действие» by its reason, and «Готово» marks it done', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      crmRow(dealSummary(), {
        action: {
          kind: 'reminder',
          since: AT,
          attention: null,
          paymentDueOn: null,
          reminder: {
            id: ROW,
            on: TODAY,
            text: 'Клиент: напишу в пятницу',
            reason: 'will_write',
            approx: false,
            time: null,
            setAt: AT,
          },
        },
      }),
    ]);
    api.on('POST', `/follow-ups/${ROW}/done`, { status: 200, body: followUp({ doneAt: AT }) });
    const { user } = renderAt('/');

    expect(await screen.findByText('Обещал написать сегодня')).toBeInTheDocument();
    expect(screen.getByText('Напоминание: Клиент: напишу в пятницу')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Готово' }));
    await waitFor(() =>
      expect(calls(api, `POST /api/follow-ups/${ROW}/done`)[0]?.body).toEqual({ outcome: 'done' }),
    );
    expect(screen.getByRole('button', { name: 'Отметка' })).toBeInTheDocument();
  });
});
```

#### Правка `apps/admin/src/layout/app-layout.spec.tsx`

Было:

```ts
    expect(links).toEqual([
      'Клиенты',
      'Диалоги',
```

Стало:

```ts
    // Stage 10, part 107: «Календарь» right after «Клиенты».
    expect(links).toEqual([
      'Клиенты',
      'Календарь',
      'Диалоги',
```

#### Правка `apps/admin/src/layout/app-layout.spec.tsx`

Было:

```ts
    expect(links).toEqual([
      '/',
      '/conversations',
```

Стало:

```ts
    expect(links).toEqual([
      '/',
      // Stage 10, part 107.
      '/calendar',
      '/conversations',
```

#### Правка `apps/admin/src/pages/crm-page.spec.tsx`

Было:

```ts
    expect(links.slice(0, 3).map((link) => link.textContent?.replace(/\d+/g, ''))).toEqual([
      'Клиенты',
      'Диалоги',
      'Поиск туров',
    ]);
```

Стало:

```ts
    // Stage 10, part 107: «Календарь» right after «Клиенты».
    expect(links.slice(0, 3).map((link) => link.textContent?.replace(/\d+/g, ''))).toEqual([
      'Клиенты',
      'Календарь',
      'Диалоги',
    ]);
```

#### Правка `apps/admin/src/pages/crm-conveniences.spec.tsx`

Было:

```ts

  describe('a reminder', () => {
    it('is set in the card of the customer and cleared there', async () => {
      const api = signedIn(STAFF);
      withCard(api, { deal: dealCard() });
      api.on('GET', '/deals/assignees', { status: 200, body: { managers: [] } });
      api.on('PATCH', `/deals/${DEAL}`, (init) => {
        const body = JSON.parse(init.body as string) as {
          reminder: { on: string; text: string } | null;
        };
        return { status: 200, body: dealCard({ reminder: body.reminder }) };
      });
      // The old address of the card of a deal opens the tab «Детали» of its customer.
      const { user } = renderAt(`/deals?deal=${DEAL}&tab=details`);
      const panel = await screen.findByRole('dialog', { name: 'Клиент' });

      const on = await within(panel).findByLabelText('Когда');
      fireEvent.change(on, { target: { value: '2027-01-15' } });
      await user.type(within(panel).getByRole('textbox', { name: 'Что сделать' }), 'Перезвонить');
      await user.click(within(panel).getByRole('button', { name: 'Напомнить' }));
      await waitFor(() =>
        expect(patches(api).at(-1)?.body).toEqual({
          reminder: { on: '2027-01-15', text: 'Перезвонить' },
        }),
      );
      expect(await within(panel).findByText('15 янв. 2027 г.: Перезвонить')).toBeInTheDocument();

      await user.click(within(panel).getByRole('button', { name: 'Готово' }));
      await waitFor(() => expect(patches(api).at(-1)?.body).toEqual({ reminder: null }));
    });

    it('asks for the text under its field', async () => {
      const api = signedIn(STAFF);
      withCard(api, { deal: dealCard() });
      api.on('GET', '/deals/assignees', { status: 200, body: { managers: [] } });
      const { user } = renderAt(`/?tab=open&customer=${CUSTOMER}&card=details`);
      const panel = await screen.findByRole('dialog', { name: 'Клиент' });
      await user.click(await within(panel).findByRole('button', { name: 'Напомнить' }));
      expect(within(panel).getByText('Напишите, что сделать: до 200 знаков')).toBeInTheDocument();
      expect(patches(api)).toHaveLength(0);
    });

    it('is in «Нужно действие» with its text and «Готово»', async () => {
      const api = signedIn(STAFF);
      withCrm(api, [
        crmRow(dealSummary(), {
          action: {
            kind: 'reminder',
            since: dealSummary().movedAt,
            attention: null,
            paymentDueOn: null,
            reminder: { on: '2026-10-10', text: 'Перезвонить после обеда' },
          },
        }),
      ]);
      api.on('PATCH', `/deals/${DEAL}`, { status: 200, body: dealCard() });
      const { user } = renderAt('/');
      expect(await screen.findByText('Напоминание: Перезвонить после обеда')).toBeInTheDocument();
      expect(screen.getByText(/Напоминание просрочено на/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Готово' }));
      await waitFor(() => expect(patches(api).at(-1)?.body).toEqual({ reminder: null }));
    });
  });
```

Стало:

```ts
  // Stage 10, part 107: the reminder of a deal is a follow-up of the calendar (follow-ups.spec.tsx).
```

#### Правка `apps/admin/src/pages/crm-conveniences.spec.tsx`

Было:

```ts
      // Changed: with an open deal «Новая сделка» is not offered (a second one cannot be opened);
      // «Напоминание» is, for that deal.
      expect(within(actions).getByRole('button', { name: 'Напоминание' })).toBeInTheDocument();
```

Стало:

```ts
      // Changed: with an open deal «Новая сделка» is not offered (a second one cannot be opened);
      // «Отметка» of the calendar is (stage 10, part 107: the reminder of the deal before it).
      expect(within(actions).getByRole('button', { name: 'Отметка' })).toBeInTheDocument();
```

#### Правка `apps/admin/src/pages/crm-conveniences.spec.tsx`

Было:

```ts
      expect(within(actions).getByRole('button', { name: 'Новая сделка' })).toBeInTheDocument();
      expect(
        within(actions).queryByRole('button', { name: 'Напоминание' }),
      ).not.toBeInTheDocument();
```

Стало:

```ts
      expect(within(actions).getByRole('button', { name: 'Новая сделка' })).toBeInTheDocument();
      // Stage 10, part 107: «Отметка» without a deal too.
      expect(within(actions).getByRole('button', { name: 'Отметка' })).toBeInTheDocument();
```

#### Правка `apps/api/test/follow-ups-queue.int-spec.ts`

Было:

```ts
    expect(await caseOf(stuck.customerId)).toMatchObject({ kind: 'deal_stuck' });
  });
});
```

Стало:

```ts
    expect(await caseOf(stuck.customerId)).toMatchObject({ kind: 'deal_stuck' });
  });

  it('a deal takes no reminder of its own any more', async () => {
    const deal = await world.deal('discovery');

    const response = await world.call('PATCH', `/deals/${deal.id}`, {
      body: { reminder: { on: TODAY, text: 'Перезвонить' } },
    });

    expect(response.statusCode).toBe(400);
  });
});
```


- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/admin exec vitest run src/follow-ups src/pages/calendar-page.spec.tsx src/pages/follow-ups.spec.tsx src/layout/app-layout.spec.tsx src/pages/crm-conveniences.spec.tsx`; интеграционный `test/follow-ups-queue.int-spec.ts`.
Expected: FAIL — нет файлов `follow-up-text.js`, `calendar-page.js`; нет пункта «Календарь» и кнопок «Отметка»; `PATCH` сделки с `reminder` — `200`.

- [ ] **Step 3: Код**

API: `PATCH /deals/:id` больше не берёт `reminder` (напоминание менеджера — отметка), код записи напоминания сделки уходит.

#### Правка `packages/contracts/src/deals.ts`

Было:

```ts
    /** A reminder: the day and the text; null takes it away («Готово»). */
    reminder: z
      .strictObject({ on: DealDateSchema, text: typed(DEAL_REMINDER_MAX) })
      .nullable()
      .optional(),
    comment: typed(DEAL_COMMENT_MAX).optional(),
```

Стало:

```ts
    // No `reminder` since stage 10, part 107: a manager's reminder is a follow-up (`/follow-ups`).
    comment: typed(DEAL_COMMENT_MAX).optional(),
```

#### Правка `apps/api/src/deals/deals-store.ts`

Было:

```ts
        // A reminder (stage 10, part 46): the day and the text together; null clears it.
        const reminder =
          change.reminder !== undefined && (change.reminder?.on ?? null) !== deal.reminderOn
            ? true
            : change.reminder !== undefined &&
              (change.reminder?.text ?? null) !== deal.reminderText;
        if (reminder) {
          values.reminderOn = change.reminder?.on ?? null;
          values.reminderText = change.reminder?.text ?? null;
        }
        if (Object.keys(details).length > 0 || paymentDue || adults || ages || reminder) {
```

Стало:

```ts
        if (Object.keys(details).length > 0 || paymentDue || adults || ages) {
```


#### Файл `apps/admin/src/api/follow-ups.ts`

```ts
import {
  type CustomerFollowUps,
  CustomerFollowUpsSchema,
  type FollowUpBulkInput,
  type FollowUpBulkResponse,
  FollowUpBulkResponseSchema,
  type FollowUpCounts,
  FollowUpCountsSchema,
  type FollowUpCreateInput,
  type FollowUpDoneInput,
  type FollowUpRow,
  FollowUpRowSchema,
  type FollowUpScope,
  type FollowUpsResponse,
  FollowUpsResponseSchema,
  type FollowUpUpdateInput,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The calendar of the follow-ups (stage 10, part 107): the list, the count of the menu, the block of
 * the card, and what a manager does with them.
 */

const path = (id: string) => `/follow-ups/${encodeURIComponent(id)}`;

/** The calendar; `query` — the parameters of `GET /follow-ups` (calendar-page.tsx). */
export function listFollowUps(query: string, signal?: AbortSignal): Promise<FollowUpsResponse> {
  return apiRequest(`/follow-ups?${query}`, { schema: FollowUpsResponseSchema, signal });
}

export function followUpCounts(
  scope: FollowUpScope,
  signal?: AbortSignal,
): Promise<FollowUpCounts> {
  return apiRequest(`/follow-ups/counts?scope=${scope}`, { schema: FollowUpCountsSchema, signal });
}

export function customerFollowUps(
  customerId: string,
  signal?: AbortSignal,
): Promise<CustomerFollowUps> {
  return apiRequest(`/follow-ups/customers/${encodeURIComponent(customerId)}`, {
    schema: CustomerFollowUpsSchema,
    signal,
  });
}

export function createFollowUp(body: FollowUpCreateInput): Promise<FollowUpRow> {
  return apiRequest('/follow-ups', { method: 'POST', body, schema: FollowUpRowSchema });
}

export function updateFollowUp(id: string, body: FollowUpUpdateInput): Promise<FollowUpRow> {
  return apiRequest(path(id), { method: 'PATCH', body, schema: FollowUpRowSchema });
}

export function markFollowUpDone(id: string, body: FollowUpDoneInput): Promise<FollowUpRow> {
  return apiRequest(`${path(id)}/done`, { method: 'POST', body, schema: FollowUpRowSchema });
}

export function deleteFollowUp(id: string): Promise<void> {
  return apiRequest(path(id), { method: 'DELETE' });
}

export function bulkFollowUps(body: FollowUpBulkInput): Promise<FollowUpBulkResponse> {
  return apiRequest('/follow-ups/bulk', {
    method: 'POST',
    body,
    schema: FollowUpBulkResponseSchema,
  });
}
```

#### Правка `apps/admin/src/deals/deals-keys.ts`

Было:

```ts
export const crmRowsKey = () => [...crmKey(), 'rows'] as const;
```

Стало:

```ts
export const crmRowsKey = () => [...crmKey(), 'rows'] as const;
/**
 * The calendar of the follow-ups (stage 10, part 107): its lists, the count of the menu, the block
 * of a card — under DEALS_KEY, so `resync` reads them again too.
 */
export const followUpsKey = () => [...DEALS_KEY, 'follow-ups'] as const;
```

#### Файл `apps/admin/src/follow-ups/use-follow-ups.ts`

```ts
import type {
  FollowUpBulkInput,
  FollowUpCreateInput,
  FollowUpManagerOutcome,
  FollowUpScope,
  FollowUpUpdateInput,
} from '@amin/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  bulkFollowUps,
  createFollowUp,
  customerFollowUps,
  deleteFollowUp,
  followUpCounts,
  listFollowUps,
  markFollowUpDone,
  updateFollowUp,
} from '../api/follow-ups.js';
import { followUpsKey, todayKey } from '../deals/deals-keys.js';

/** The count of the menu is read again this often too: today becomes tomorrow by itself. */
const COUNTS_REFRESH_MS = 5 * 60_000;

/** The calendar under its filters; `query` — the parameters of `GET /follow-ups`. */
export function useFollowUps(query: string) {
  return useQuery({
    queryKey: [...followUpsKey(), 'list', query],
    queryFn: ({ signal }) => listFollowUps(query, signal),
    placeholderData: keepPreviousData,
  });
}

/** «Сегодня + просрочено» of the menu (stage 10, part 107). */
export function useFollowUpCounts(scope: FollowUpScope, enabled = true) {
  return useQuery({
    queryKey: [...followUpsKey(), 'counts', scope],
    queryFn: ({ signal }) => followUpCounts(scope, signal),
    enabled,
    refetchInterval: COUNTS_REFRESH_MS,
  });
}

/** The block «Отметки» of the card of a customer: the open ones, the done ones, the history. */
export function useCustomerFollowUps(customerId: string) {
  return useQuery({
    queryKey: [...followUpsKey(), 'customer', customerId],
    queryFn: ({ signal }) => customerFollowUps(customerId, signal),
  });
}

/**
 * What a manager does with the follow-ups: each reads the calendar, the card and the queue «Нужно
 * действие» again after it (the live updates bring the others' changes).
 */
export function useFollowUpActions() {
  const client = useQueryClient();
  const after = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: followUpsKey() }),
      client.invalidateQueries({ queryKey: todayKey() }),
    ]);
  };
  const create = useMutation({
    mutationFn: (body: FollowUpCreateInput) => createFollowUp(body),
    onSuccess: after,
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: FollowUpUpdateInput }) =>
      updateFollowUp(id, body),
    onSuccess: after,
  });
  const done = useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: FollowUpManagerOutcome }) =>
      markFollowUpDone(id, { outcome }),
    onSuccess: after,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteFollowUp(id),
    onSuccess: after,
  });
  const bulk = useMutation({
    mutationFn: (body: FollowUpBulkInput) => bulkFollowUps(body),
    onSuccess: after,
  });
  return { create, update, done, remove, bulk };
}
```

#### Файл `apps/admin/src/follow-ups/follow-up-text.ts`

```ts
import {
  daysBetween,
  type FollowUpEvent,
  FollowUpErrorCode,
  type FollowUpReason,
  type FollowUpRow,
  followUpToday,
  nextWeekday,
  shiftDay,
  type TodayReminder,
} from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { priceText } from '../search/search-text.js';

/*
 * The words of the follow-ups (stage 10, part 107): why and since when — «Обещал написать сегодня»,
 * «Думает с 12.12», «Молчит 3 дня» — what the customer was offered, the history, the quick days.
 */

/** `2026-12-15` → `15.12`. */
export const shortDay = (day: string): string => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/** Whole days from a time to `today`, both in Bishkek; never below zero. */
export function daysSince(iso: string, today: string): number {
  return Math.max(0, daysBetween(followUpToday(new Date(iso)), today));
}

/** What the line of a follow-up is told from. */
export interface LineOf {
  reason: FollowUpReason;
  dueOn: string;
  dueTime: string | null;
  setAt: string;
  approx: boolean;
}

/** The follow-up of a case of the queue as a line: an API before the part — a manager's reminder. */
export function lineOfReminder(reminder: TodayReminder, now: number): LineOf {
  return {
    reason: reminder.reason ?? 'manager',
    dueOn: reminder.on,
    dueTime: reminder.time ?? null,
    setAt: reminder.setAt ?? new Date(now).toISOString(),
    approx: reminder.approx ?? false,
  };
}

/** Why and since when, with «примерно», the time and how long overdue. */
export function followUpLine(item: LineOf, today: string, t: TFunction): string {
  const days = (count: number) => t('followUps.days', { count });
  const main = (() => {
    switch (item.reason) {
      case 'thinking':
        return t('followUps.lines.thinking', {
          date: shortDay(followUpToday(new Date(item.setAt))),
        });
      case 'will_write':
        return item.dueOn === today
          ? t('followUps.lines.willWriteToday')
          : t('followUps.lines.willWriteOn', { date: shortDay(item.dueOn) });
      case 'silent':
        return t('followUps.lines.silent', { days: days(daysSince(item.setAt, today)) });
      case 'manager':
        return item.dueOn === today
          ? t('followUps.lines.managerToday')
          : t('followUps.lines.managerOn', { date: shortDay(item.dueOn) });
    }
  })();
  const overdue = daysBetween(item.dueOn, today);
  return [
    main,
    ...(item.approx ? [t('followUps.approx')] : []),
    ...(item.dueTime === null ? [] : [t('followUps.at', { time: item.dueTime })]),
    ...(overdue > 0 ? [t('followUps.overdue', { days: days(overdue) })] : []),
  ].join(' · ');
}

/** What the customer was offered: the hotel, the date and the nights, the price. */
export function offerText(offer: NonNullable<FollowUpRow['offer']>, t: TFunction): string {
  const parts = [
    offer.hotel,
    offer.checkIn === null ? '' : shortDay(offer.checkIn),
    offer.nights === null ? '' : t('followUps.nights', { count: offer.nights }),
    offer.price === null || offer.currency === null ? '' : priceText(offer.price, offer.currency),
  ].filter((part) => part !== '');
  return t(`followUps.offer.${offer.source}`, { text: parts.join(' · ') });
}

/** The quick days of a new follow-up: tomorrow, in three days, in a week, on Monday. */
export const QUICK_DAYS = ['tomorrow', 'in3', 'week', 'monday'] as const;
export type QuickDay = (typeof QUICK_DAYS)[number];

export function quickDay(kind: QuickDay, today: string): string {
  switch (kind) {
    case 'tomorrow':
      return shiftDay(today, 1);
    case 'in3':
      return shiftDay(today, 3);
    case 'week':
      return shiftDay(today, 7);
    case 'monday':
      return nextWeekday(today, 1);
  }
}

/** «+1 день», «+3 дня»: after its own day, or after today if that is past. */
export function shiftedDay(dueOn: string, today: string, days: number): string {
  return shiftDay(dueOn > today ? dueOn : today, days);
}

/** One entry of the history: who did what to which follow-up. */
export function historyLine(event: FollowUpEvent, t: TFunction): string {
  const who =
    event.manager?.name ??
    (event.actor === 'manager' ? t('followUps.who.manager') : t(`followUps.who.${event.actor}`));
  const reason = event.reason === null ? '' : t(`followUps.reasons.${event.reason}`);
  const date = event.dueOn === null ? '' : shortDay(event.dueOn);
  switch (event.kind) {
    case 'created':
      return t('followUps.history.created', { who, reason, date });
    case 'changed':
      return event.fromDueOn === null
        ? t('followUps.history.changed', { who, reason })
        : t('followUps.history.moved', { who, reason, from: shortDay(event.fromDueOn), date });
    case 'done':
      return t('followUps.history.done', {
        who,
        reason,
        outcome: event.outcome === null ? '' : t(`followUps.outcomes.${event.outcome}`),
      });
    case 'deleted':
      return t('followUps.history.deleted', { who, reason });
  }
}

/** The text of a refused change of a follow-up. */
export function followUpErrorMessage(error: unknown, t: TFunction): string {
  const codes: [string, string][] = [
    [FollowUpErrorCode.badDay, 'followUps.errors.badDay'],
    [FollowUpErrorCode.done, 'followUps.errors.done'],
    [FollowUpErrorCode.forbidden, 'followUps.errors.forbidden'],
    [FollowUpErrorCode.notCustomer, 'followUps.errors.notCustomer'],
    [FollowUpErrorCode.customerErased, 'followUps.errors.erased'],
    [FollowUpErrorCode.managerUnknown, 'followUps.errors.managerUnknown'],
    [FollowUpErrorCode.notFound, 'followUps.errors.notFound'],
  ];
  const found = codes.find(([code]) => isApiRequestError(error, code));
  return found === undefined ? errorMessage(error, t) : t(found[1] as 'followUps.errors.done');
}
```

#### Файл `apps/admin/src/follow-ups/follow-up-dialog.tsx`

```tsx
import {
  FOLLOW_UP_NOTE_MAX,
  FOLLOW_UP_REASONS,
  type FollowUpReason,
  type FollowUpRow,
  type FollowUpUpdateInput,
  followUpToday,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { customerTitle } from '../conversations/conversation-text.js';
import { CustomerPicker } from '../deals/new-deal-dialog.js';
import { useAssignees } from '../deals/use-deals.js';
import { followUpErrorMessage, QUICK_DAYS, quickDay, shortDay } from './follow-up-text.js';
import { useFollowUpActions } from './use-follow-ups.js';

/**
 * A new follow-up or a change of one (stage 10, part 107 — the owner: «чтобы менеджер мог тоже сам
 * это добавлять»): the customer (found by a name or a number, when not given), the day — with
 * «Завтра», «Через 3 дня», «Через неделю», «В понедельник» — a time if any, why, a few words, who
 * writes (the customer's holder by default, or the manager who sets it when nobody holds them).
 */
export function FollowUpDialog({
  customer,
  followUp,
  onClose,
}: {
  /** The customer of a new one; none — the dialog asks for one. */
  customer?: { id: string; title: string };
  /** The follow-up to change; none — a new one. */
  followUp?: FollowUpRow;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const today = followUpToday();
  const actions = useFollowUpActions();
  const people = useAssignees().data?.managers ?? [];
  const [chosen, setChosen] = useState(
    customer ??
      (followUp === undefined
        ? undefined
        : { id: followUp.customer.id, title: customerTitle(followUp.customer, t) }),
  );
  const [dueOn, setDueOn] = useState(followUp?.dueOn ?? quickDay('tomorrow', today));
  const [dueTime, setDueTime] = useState(followUp?.dueTime ?? '');
  const [reason, setReason] = useState<FollowUpReason>(followUp?.reason ?? 'manager');
  const [note, setNote] = useState(followUp?.note ?? '');
  const [assignee, setAssignee] = useState(followUp?.assignee?.id ?? '');
  const words = note.trim();
  const tooLong = words.length > FOLLOW_UP_NOTE_MAX;
  const past = dueOn < today && dueOn !== followUp?.dueOn;
  const saving = followUp === undefined ? actions.create : actions.update;
  const valid = chosen !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(dueOn) && !past && !tooLong;

  const submit = () => {
    if (!valid) return;
    if (followUp === undefined) {
      actions.create.mutate(
        {
          customerId: chosen.id,
          dueOn,
          dueTime: dueTime === '' ? null : dueTime,
          reason,
          note: words === '' ? null : words,
          ...(assignee === '' ? {} : { assigneeId: assignee }),
        },
        { onSuccess: onClose },
      );
      return;
    }
    const body: FollowUpUpdateInput = {
      ...(dueOn === followUp.dueOn ? {} : { dueOn }),
      ...((dueTime === '' ? null : dueTime) === followUp.dueTime
        ? {}
        : { dueTime: dueTime === '' ? null : dueTime }),
      ...(reason === followUp.reason ? {} : { reason }),
      ...((words === '' ? null : words) === followUp.note
        ? {}
        : { note: words === '' ? null : words }),
      ...((assignee === '' ? null : assignee) === (followUp.assignee?.id ?? null)
        ? {}
        : { assigneeId: assignee === '' ? null : assignee }),
    };
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    actions.update.mutate({ id: followUp.id, body }, { onSuccess: onClose });
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={
        followUp === undefined ? t('followUps.dialog.addTitle') : t('followUps.dialog.editTitle')
      }
      centered
    >
      {chosen === undefined ? (
        <Stack gap="xs">
          <Text size="sm">{t('followUps.dialog.chooseCustomer')}</Text>
          <CustomerPicker
            onChoose={(picked) => setChosen({ id: picked.id, title: picked.title })}
          />
        </Stack>
      ) : (
        <Stack
          component="form"
          gap="sm"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Text size="sm" fw={600}>
            {t('followUps.dialog.customer')}: {chosen.title}
          </Text>
          <Group gap={4} wrap="wrap" role="group" aria-label={t('followUps.dialog.quick.label')}>
            {QUICK_DAYS.map((kind) => (
              <Button
                key={kind}
                size="compact-xs"
                variant={dueOn === quickDay(kind, today) ? 'filled' : 'light'}
                onClick={() => setDueOn(quickDay(kind, today))}
              >
                {t(`followUps.dialog.quick.${kind}`)}
              </Button>
            ))}
          </Group>
          <Group gap="xs" align="flex-start" wrap="wrap">
            <TextInput
              type="date"
              label={t('followUps.dialog.day')}
              value={dueOn}
              min={today}
              onChange={(event) => setDueOn(event.currentTarget.value)}
              error={past ? t('followUps.dialog.pastDay') : undefined}
              description={/^\d{4}-\d{2}-\d{2}$/.test(dueOn) ? shortDay(dueOn) : undefined}
              w={170}
            />
            <TextInput
              type="time"
              label={t('followUps.dialog.time')}
              description={t('followUps.dialog.timeHint')}
              value={dueTime}
              onChange={(event) => setDueTime(event.currentTarget.value)}
              w={130}
            />
          </Group>
          <NativeSelect
            label={t('followUps.dialog.reason')}
            value={reason}
            onChange={(event) =>
              setReason(
                FOLLOW_UP_REASONS.find((value) => value === event.currentTarget.value) ?? 'manager',
              )
            }
            data={FOLLOW_UP_REASONS.map((value) => ({
              value,
              label: t(`followUps.reasons.${value}`),
            }))}
          />
          <Textarea
            label={t('followUps.dialog.note')}
            value={note}
            onChange={(event) => setNote(event.currentTarget.value)}
            autosize
            minRows={2}
            error={
              tooLong ? t('followUps.dialog.noteTooLong', { max: FOLLOW_UP_NOTE_MAX }) : undefined
            }
          />
          <NativeSelect
            label={t('followUps.dialog.assignee')}
            value={assignee}
            onChange={(event) => setAssignee(event.currentTarget.value)}
            data={[
              {
                value: '',
                label:
                  followUp === undefined
                    ? t('followUps.dialog.assigneeDefault')
                    : t('followUps.dialog.assigneeHolder'),
              },
              ...people.map((person) => ({ value: person.id, label: person.name })),
            ]}
          />
          {saving.error && (
            <Alert color="red" role="alert">
              {followUpErrorMessage(saving.error, t)}
            </Alert>
          )}
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={onClose}>
              {t('followUps.dialog.cancel')}
            </Button>
            <Button type="submit" disabled={!valid} loading={saving.isPending}>
              {t('followUps.dialog.save')}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
```

#### Файл `apps/admin/src/follow-ups/follow-up-actions.tsx`

```tsx
import { FOLLOW_UP_MANAGER_OUTCOMES, type FollowUpRow } from '@amin/contracts';
import { Button, Group, Menu, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { SilentButton } from '../crm/crm-list.js';
import { followUpErrorMessage, shiftedDay } from './follow-up-text.js';
import { useFollowUpActions } from './use-follow-ups.js';

/** The stages a deal closes from by «Молчит — закрыть»: not a booking, not paid, not on the trip. */
const SILENT_CLOSES = new Set(['new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead']);

/**
 * What a manager does with one follow-up (stage 10, part 107): «Написать» (the conversation),
 * «Перенести» (+1 день, +3 дня, a day of one's own), «Готово» with its outcome, «Изменить»,
 * «Удалить» a wrong one (asked once more), and «Молчит — закрыть» of the deal, as in «Нужно
 * действие». What the manager may not do is not offered.
 */
export function FollowUpActions({
  row,
  today,
  onEdit,
}: {
  row: FollowUpRow;
  today: string;
  /** Opens the dialog of the change (a day of one's own too). */
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const actions = useFollowUpActions();
  const [deleting, setDeleting] = useState(false);
  const open = row.doneAt === null;
  const busy = actions.update.isPending || actions.done.isPending || actions.remove.isPending;
  const error = actions.update.error ?? actions.done.error ?? actions.remove.error;
  const move = (days: number) =>
    actions.update.mutate({ id: row.id, body: { dueOn: shiftedDay(row.dueOn, today, days) } });
  const silent =
    open &&
    row.reason === 'silent' &&
    row.deal !== null &&
    row.deal.closedAt === null &&
    SILENT_CLOSES.has(row.deal.stage);
  return (
    <Group gap={4} wrap="wrap" onClick={(event) => event.stopPropagation()}>
      {row.conversationId !== null && (
        <Button
          size="compact-xs"
          variant="light"
          component={Link}
          to={`/conversations/${row.conversationId}`}
        >
          {t('followUps.write')}
        </Button>
      )}
      {open && row.canChange && (
        <Menu position="bottom-start">
          <Menu.Target>
            <Button size="compact-xs" variant="light" color="gray" disabled={busy}>
              {t('followUps.move')}
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item onClick={() => move(1)}>{t('followUps.moves.plus1')}</Menu.Item>
            <Menu.Item onClick={() => move(3)}>{t('followUps.moves.plus3')}</Menu.Item>
            <Menu.Item onClick={onEdit}>{t('followUps.moves.pick')}</Menu.Item>
          </Menu.Dropdown>
        </Menu>
      )}
      {open && row.canChange && (
        <Menu position="bottom-start">
          <Menu.Target>
            <Button size="compact-xs" variant="light" color="green" disabled={busy}>
              {t('followUps.done')}
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {FOLLOW_UP_MANAGER_OUTCOMES.map((outcome) => (
              <Menu.Item key={outcome} onClick={() => actions.done.mutate({ id: row.id, outcome })}>
                {t(`followUps.outcomes.${outcome}`)}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      )}
      {open && row.canChange && (
        <Button size="compact-xs" variant="subtle" color="gray" onClick={onEdit}>
          {t('followUps.edit')}
        </Button>
      )}
      {row.canDelete &&
        (deleting ? (
          <>
            <Text size="xs">{t('followUps.removeAsk')}</Text>
            <Button
              size="compact-xs"
              variant="light"
              color="red"
              loading={actions.remove.isPending}
              onClick={() => actions.remove.mutate(row.id)}
            >
              {t('followUps.removeYes')}
            </Button>
            <Button
              size="compact-xs"
              variant="subtle"
              color="gray"
              onClick={() => setDeleting(false)}
            >
              {t('followUps.removeNo')}
            </Button>
          </>
        ) : (
          <Button size="compact-xs" variant="subtle" color="red" onClick={() => setDeleting(true)}>
            {t('followUps.remove')}
          </Button>
        ))}
      {silent && row.deal !== null && <SilentButton dealId={row.deal.id} />}
      {error && (
        <Text size="xs" c="red" role="alert">
          {followUpErrorMessage(error, t)}
        </Text>
      )}
    </Group>
  );
}
```

#### Файл `apps/admin/src/follow-ups/customer-follow-ups.tsx`

```tsx
import type { FollowUpRow } from '@amin/contracts';
import { Anchor, Badge, Button, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { IconBellPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime, formatDay } from '../format.js';
import { FollowUpActions } from './follow-up-actions.js';
import { FollowUpDialog } from './follow-up-dialog.js';
import { followUpErrorMessage, followUpLine, historyLine } from './follow-up-text.js';
import { useCustomerFollowUps } from './use-follow-ups.js';

/** The colour of the badge of a reason: the same in the calendar and the card. */
export const REASON_COLOR = {
  thinking: 'blue',
  will_write: 'teal',
  silent: 'orange',
  manager: 'grape',
} as const;

/** One follow-up of the card: why and since when, the day, the words, who writes, the actions. */
function Item({
  row,
  today,
  onEdit,
}: {
  row: FollowUpRow;
  today: string;
  onEdit: (row: FollowUpRow) => void;
}) {
  const { t } = useTranslation();
  return (
    <Paper withBorder p="xs" data-follow-up={row.id}>
      <Group gap={6} wrap="wrap">
        <Badge variant="light" color={REASON_COLOR[row.reason]}>
          {t(`followUps.reasons.${row.reason}`)}
        </Badge>
        <Text size="sm" fw={500}>
          {formatDay(row.dueOn)}
        </Text>
      </Group>
      <Text size="sm">{followUpLine(row, today, t)}</Text>
      {row.note !== null && (
        <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
          {row.note}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        {t('followUps.holder', { name: row.holder?.name ?? t('followUps.nobody') })}
        {row.doneAt === null
          ? ''
          : ` · ${t('followUps.doneLine', {
              outcome: row.outcome === null ? '' : t(`followUps.outcomes.${row.outcome}`),
              time: formatDateTime(row.doneAt),
            })}`}
      </Text>
      <FollowUpActions row={row} today={today} onEdit={() => onEdit(row)} />
    </Paper>
  );
}

/**
 * «Отметки» of the card of a customer (stage 10, part 107): the open ones with what a manager does
 * with them, «Добавить», the done ones on demand.
 */
export function CustomerFollowUps({
  customer,
  canAdd,
}: {
  customer: { id: string; title: string };
  canAdd: boolean;
}) {
  const { t } = useTranslation();
  const data = useCustomerFollowUps(customer.id);
  const [editing, setEditing] = useState<FollowUpRow | 'new' | null>(null);
  const [showDone, setShowDone] = useState(false);
  const body = data.data;
  return (
    <Stack gap="xs" role="region" aria-label={t('followUps.block')}>
      <Group justify="space-between">
        <Title order={5}>{t('followUps.block')}</Title>
        {canAdd && (
          <Button
            size="xs"
            variant="light"
            leftSection={<IconBellPlus size={14} aria-hidden />}
            onClick={() => setEditing('new')}
          >
            {t('followUps.add')}
          </Button>
        )}
      </Group>
      {body === undefined ? (
        data.isError ? (
          <Text size="sm" c="red" role="alert">
            {followUpErrorMessage(data.error, t)}
          </Text>
        ) : (
          <Loader size="sm" aria-label={t('app.loading')} />
        )
      ) : (
        <>
          {body.open.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('followUps.none')}
            </Text>
          ) : (
            body.open.map((row) => (
              <Item key={row.id} row={row} today={body.today} onEdit={setEditing} />
            ))
          )}
          {body.done.length > 0 && (
            <Anchor
              component="button"
              type="button"
              size="sm"
              onClick={() => setShowDone(!showDone)}
            >
              {showDone
                ? t('followUps.doneHide')
                : t('followUps.doneShow', { count: body.done.length })}
            </Anchor>
          )}
          {showDone &&
            body.done.map((row) => (
              <Item key={row.id} row={row} today={body.today} onEdit={setEditing} />
            ))}
        </>
      )}
      {editing !== null && (
        <FollowUpDialog
          customer={customer}
          followUp={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Stack>
  );
}

/** The history of the follow-ups of a customer: who set, moved, did, deleted which, and when. */
export function FollowUpHistory({ customerId }: { customerId: string }) {
  const { t } = useTranslation();
  const data = useCustomerFollowUps(customerId);
  const history = data.data?.history ?? [];
  if (data.data === undefined) return null;
  return (
    <Stack gap={2}>
      {history.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('followUps.history.empty')}
        </Text>
      ) : (
        history.map((event) => (
          <Text key={event.id} size="sm">
            <Text span size="xs" c="dimmed">
              {formatDateTime(event.at)}
            </Text>{' '}
            {historyLine(event, t)}
          </Text>
        ))
      )}
    </Stack>
  );
}
```

#### Файл `apps/admin/src/pages/calendar-page.tsx`

```tsx
import {
  CONVERSATION_CHANNELS,
  DEAL_ALL_STAGES,
  FOLLOW_UP_REASONS,
  FOLLOW_UP_SCOPES,
  type FollowUpRow,
  type FollowUpScope,
  followUpToday,
  monthEnd,
  monthStart,
  shiftDay,
  shiftMonths,
  weekdayOf,
  weekStart,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Menu,
  NativeSelect,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
  useMatches,
} from '@mantine/core';
import { useDebouncedCallback } from '@mantine/hooks';
import { IconChevronLeft, IconChevronRight, IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useCurrentManager } from '../auth/session.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { customerHref } from '../crm/crm-address.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useAssignees } from '../deals/use-deals.js';
import { REASON_COLOR } from '../follow-ups/customer-follow-ups.js';
import { FollowUpActions } from '../follow-ups/follow-up-actions.js';
import { FollowUpDialog } from '../follow-ups/follow-up-dialog.js';
import {
  daysSince,
  followUpErrorMessage,
  followUpLine,
  offerText,
  shortDay,
} from '../follow-ups/follow-up-text.js';
import { useFollowUpActions, useFollowUps } from '../follow-ups/use-follow-ups.js';
import { Page } from '../ui/page.js';

/** The views of the calendar: today, the overdue, a week, a month. */
const VIEWS = ['today', 'overdue', 'week', 'month'] as const;
type View = (typeof VIEWS)[number];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The done follow-ups the view «Просрочено» shows: of these last days. */
const DONE_DAYS = 30;
/** The days of the week from Monday, by their names of `followUps.page.weekdays`. */
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
/** The name of the day of the week of `day`. */
const weekdayName = (day: string) => WEEKDAYS[weekdayOf(day) - 1] ?? 'mon';

/** The filters of the calendar, as its address has them. */
interface CalendarFilters {
  view: View;
  /** A day of the week or month shown; none — today's. */
  at: string | null;
  done: boolean;
  overdueOnly: boolean;
  scope: FollowUpScope;
  manager: string;
  reason: string;
  channel: string;
  stage: string;
  destination: string;
}

const FILTER_KEYS = ['manager', 'reason', 'channel', 'stage', 'destination'] as const;

function filtersOf(params: URLSearchParams, defaultScope: FollowUpScope): CalendarFilters {
  const at = params.get('at');
  return {
    view: VIEWS.find((value) => value === params.get('view')) ?? 'today',
    at: at !== null && ISO_DAY.test(at) ? at : null,
    done: params.get('done') === '1',
    overdueOnly: params.get('overdue') === '1',
    scope: FOLLOW_UP_SCOPES.find((value) => value === params.get('scope')) ?? defaultScope,
    manager: params.get('manager') ?? '',
    reason: params.get('reason') ?? '',
    channel: params.get('channel') ?? '',
    stage: params.get('stage') ?? '',
    destination: params.get('destination') ?? '',
  };
}

/** The address of the page: nothing that is a default. */
function paramsOf(filters: CalendarFilters, defaultScope: FollowUpScope): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.view !== 'today') params.set('view', filters.view);
  if (filters.at !== null && (filters.view === 'week' || filters.view === 'month')) {
    params.set('at', filters.at);
  }
  if (filters.done) params.set('done', '1');
  if (filters.overdueOnly) params.set('overdue', '1');
  if (filters.scope !== defaultScope) params.set('scope', filters.scope);
  for (const key of FILTER_KEYS) if (filters[key] !== '') params.set(key, filters[key]);
  return params;
}

/** The days the view shows: [from, to]; none — the overdue (all before today). */
function rangeOf(filters: CalendarFilters, today: string): [string, string] | null {
  const at = filters.at ?? today;
  switch (filters.view) {
    case 'today':
      return [today, today];
    case 'overdue':
      return filters.done ? [shiftDay(today, -DONE_DAYS), today] : null;
    case 'week':
      return [weekStart(at), shiftDay(weekStart(at), 6)];
    case 'month':
      return [monthStart(at), monthEnd(at)];
  }
}

/** The query of `GET /follow-ups` of the filters. */
function queryOf(filters: CalendarFilters, today: string): string {
  const query = new URLSearchParams();
  if (filters.done) query.set('status', 'done');
  const range = rangeOf(filters, today);
  if (range !== null) {
    query.set('from', range[0]);
    query.set('to', range[1]);
  }
  if (!filters.done && (filters.view === 'overdue' || filters.overdueOnly)) {
    query.set('overdue', '1');
  }
  query.set('scope', filters.scope);
  for (const key of FILTER_KEYS) if (filters[key] !== '') query.set(key, filters[key]);
  return query.toString();
}

/** The day a row stands under: its day, or the day it was done. */
const dayOfRow = (row: FollowUpRow) =>
  row.doneAt === null ? row.dueOn : followUpToday(new Date(row.doneAt));

/** One follow-up of the calendar: who, why, what was offered, the channel, who writes, actions. */
function CalendarRow({
  row,
  today,
  selected,
  onSelect,
  onEdit,
}: {
  row: FollowUpRow;
  today: string;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onEdit: () => void;
}) {
  const { t, common } = useDealsTranslation();
  const title = customerTitle(row.customer, common);
  const silent =
    row.lastCustomerMessageAt === null ? null : daysSince(row.lastCustomerMessageAt, today);
  return (
    <Paper withBorder p="xs" data-follow-up={row.id}>
      <Group gap="xs" align="flex-start" wrap="nowrap">
        {row.doneAt === null && row.canChange && (
          <Checkbox
            mt={2}
            checked={selected}
            onChange={(event) => onSelect(event.currentTarget.checked)}
            aria-label={common('followUps.page.select', { name: title })}
          />
        )}
        <Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
          <Group gap={6} wrap="wrap">
            {row.dueTime !== null && (
              <Text size="sm" fw={700}>
                {row.dueTime}
              </Text>
            )}
            <Anchor component={Link} to={customerHref(row.customer.id)} fw={600} size="sm">
              {title}
            </Anchor>
            <Badge variant="light" color={REASON_COLOR[row.reason]}>
              {common(`followUps.reasons.${row.reason}`)}
            </Badge>
            {row.author === 'bot' && (
              <Badge variant="outline" color="gray" size="xs">
                {common('followUps.byBot')}
              </Badge>
            )}
          </Group>
          <Text size="sm">{followUpLine(row, today, common)}</Text>
          {row.note !== null && (
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
              {row.note}
            </Text>
          )}
          {row.offer !== null && (
            <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
              {offerText(row.offer, common)}
            </Text>
          )}
          <Text size="xs" c="dimmed">
            {[
              row.deal === null
                ? null
                : [t(`stages.${row.deal.stage}`), row.deal.destination].filter(Boolean).join(', '),
              row.channel === null ? null : common(`conversations.channels.${row.channel}`),
              common('followUps.holder', {
                name: row.holder?.name ?? common('followUps.nobody'),
              }),
              silent === null
                ? null
                : common('followUps.silentDays', {
                    days: common('followUps.days', { count: silent }),
                  }),
              row.doneAt === null || row.outcome === null
                ? null
                : common(`followUps.outcomes.${row.outcome}`),
            ]
              .filter((part) => part !== null && part !== '')
              .join(' · ')}
          </Text>
          <FollowUpActions row={row} today={today} onEdit={onEdit} />
        </Stack>
      </Group>
    </Paper>
  );
}

/** The rows under their days: «Вт, 15.12 · сегодня». */
function DayList({
  rows,
  today,
  chosen,
  onChoose,
  onEdit,
}: {
  rows: readonly FollowUpRow[];
  today: string;
  chosen: ReadonlySet<string>;
  onChoose: (id: string, on: boolean) => void;
  onEdit: (row: FollowUpRow) => void;
}) {
  const { common } = useDealsTranslation();
  const days = [...new Set(rows.map(dayOfRow))];
  return (
    <Stack gap="md">
      {days.map((day) => (
        <Stack key={day} gap={6} role="group" aria-label={shortDay(day)}>
          <Text fw={700} size="sm" c={day < today ? 'red' : undefined}>
            {common(`followUps.page.weekdays.${weekdayName(day)}`)}, {shortDay(day)}
            {day === today ? ` · ${common('followUps.page.today')}` : ''}
          </Text>
          {rows
            .filter((row) => dayOfRow(row) === day)
            .map((row) => (
              <CalendarRow
                key={row.id}
                row={row}
                today={today}
                selected={chosen.has(row.id)}
                onSelect={(on) => onChoose(row.id, on)}
                onEdit={() => onEdit(row)}
              />
            ))}
        </Stack>
      ))}
    </Stack>
  );
}

/** A month on a wide screen: the days with how many follow-ups each; a day opens its list. */
function MonthGrid({
  from,
  rows,
  today,
  day,
  onDay,
}: {
  from: string;
  rows: readonly FollowUpRow[];
  today: string;
  day: string | null;
  onDay: (day: string) => void;
}) {
  const { common } = useDealsTranslation();
  const first = weekStart(from);
  const last = monthEnd(from);
  const cells: string[] = [];
  for (let at = first; at <= last || weekdayOf(at) !== 1; at = shiftDay(at, 1)) cells.push(at);
  return (
    <SimpleGrid cols={7} spacing={4} role="grid" aria-label={common('followUps.page.views.month')}>
      {WEEKDAYS.map((weekday) => (
        <Text key={weekday} size="xs" c="dimmed" ta="center">
          {common(`followUps.page.weekdays.${weekday}`)}
        </Text>
      ))}
      {cells.map((cell) => {
        const ofDay = rows.filter((row) => dayOfRow(row) === cell);
        const inMonth = cell.slice(0, 7) === from.slice(0, 7);
        return (
          <UnstyledButton
            key={cell}
            onClick={() => onDay(cell)}
            aria-pressed={day === cell}
            aria-label={common('followUps.page.dayCount', {
              day: shortDay(cell),
              count: ofDay.length,
            })}
            p={4}
            mih={64}
            style={{
              border: '1px solid var(--mantine-color-default-border)',
              borderRadius: 'var(--mantine-radius-sm)',
              opacity: inMonth ? 1 : 0.45,
              background:
                day === cell
                  ? 'var(--mantine-color-blue-light)'
                  : cell === today
                    ? 'var(--mantine-color-yellow-light)'
                    : undefined,
            }}
          >
            <Text size="xs" fw={cell === today ? 700 : 400}>
              {Number(cell.slice(8, 10))}
            </Text>
            {ofDay.length > 0 && (
              <Group gap={2}>
                {FOLLOW_UP_REASONS.map((reason) => {
                  const count = ofDay.filter((row) => row.reason === reason).length;
                  return count === 0 ? null : (
                    <Badge key={reason} size="xs" variant="light" color={REASON_COLOR[reason]}>
                      {count}
                    </Badge>
                  );
                })}
              </Group>
            )}
          </UnstyledButton>
        );
      })}
    </SimpleGrid>
  );
}

/**
 * «Календарь» (stage 10, part 107 — the owner: «мне бы добавить календарь очень удобный чтобы
 * отслеживать это все очень удобно. с фильтрами»): the follow-ups of the customers — today, the
 * overdue, a week, a month (a grid on a wide screen, the list by days on a phone); the filters —
 * whose, the manager, why, the channel, the stage, the place, only the overdue, the done ones — in
 * the address; a row — who, why and since when, what was offered, what to do; many at once —
 * «Перенести», «Готово», «Назначить ответственного». «Добавить» finds the customer. A manager writes
 * to the customer: the bot only sets follow-ups.
 */
export function CalendarPage() {
  const { t, common } = useDealsTranslation();
  const me = useCurrentManager();
  const defaultScope: FollowUpScope = me.data?.role === 'admin' ? 'all' : 'mine_or_none';
  const [params, setParams] = useSearchParams();
  const filters = filtersOf(params, defaultScope);
  const today = followUpToday();
  const [typed, setTyped] = useState(filters.destination);
  const list = useFollowUps(queryOf(filters, today));
  const people = useAssignees().data?.managers ?? [];
  const actions = useFollowUpActions();
  const wide = useMatches({ base: false, md: true });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FollowUpRow | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [day, setDay] = useState<string | null>(null);
  const [assignTo, setAssignTo] = useState('');

  const write = (next: Partial<CalendarFilters>) => {
    setChosen(new Set());
    setDay(null);
    setParams(paramsOf({ ...filters, ...next }, defaultScope), { replace: true });
  };
  // The place goes to the address when the manager stops typing.
  const writeDestination = useDebouncedCallback((value: string) => {
    if (value.trim() !== filters.destination) write({ destination: value.trim() });
  }, 400);

  const rows = list.data?.rows ?? [];
  const range = rangeOf(filters, today);
  const shown =
    filters.view === 'month' && wide && day !== null
      ? rows.filter((row) => dayOfRow(row) === day)
      : rows;
  const ids = [...chosen].filter((id) => rows.some((row) => row.id === id));
  const choose = (id: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  };
  const bulk = (action: Parameters<typeof actions.bulk.mutate>[0]['action']) =>
    actions.bulk.mutate({ ids, action }, { onSuccess: () => setChosen(new Set()) });
  const step = (forward: boolean) => {
    const at = filters.at ?? today;
    write({
      at:
        filters.view === 'week'
          ? shiftDay(weekStart(at), forward ? 7 : -7)
          : shiftMonths(monthStart(at), forward ? 1 : -1),
    });
  };

  return (
    <Page
      title={common('followUps.title')}
      description={common('followUps.intro')}
      actions={
        <Button leftSection={<IconPlus size={16} aria-hidden />} onClick={() => setAdding(true)}>
          {common('followUps.add')}
        </Button>
      }
    >
      <Stack gap="sm">
        <Group gap="xs" wrap="wrap">
          <SegmentedControl
            aria-label={common('followUps.page.view')}
            value={filters.view}
            onChange={(value) =>
              write({ view: VIEWS.find((item) => item === value) ?? 'today', at: null })
            }
            data={VIEWS.map((value) => ({
              value,
              label: common(`followUps.page.views.${value}`),
            }))}
          />
          {(filters.view === 'week' || filters.view === 'month') && range !== null && (
            <Group gap={4} wrap="nowrap">
              <ActionIcon
                variant="default"
                aria-label={common('followUps.page.prev')}
                onClick={() => step(false)}
              >
                <IconChevronLeft size={16} aria-hidden />
              </ActionIcon>
              <Text size="sm" fw={600}>
                {shortDay(range[0])} – {shortDay(range[1])}
              </Text>
              <ActionIcon
                variant="default"
                aria-label={common('followUps.page.next')}
                onClick={() => step(true)}
              >
                <IconChevronRight size={16} aria-hidden />
              </ActionIcon>
              <Button size="compact-sm" variant="subtle" onClick={() => write({ at: null })}>
                {common('followUps.page.toToday')}
              </Button>
            </Group>
          )}
          <SegmentedControl
            aria-label={common('followUps.page.scope')}
            value={filters.scope}
            onChange={(value) => write({ scope: value === 'all' ? 'all' : 'mine_or_none' })}
            data={FOLLOW_UP_SCOPES.map((value) => ({
              value,
              label: common(`followUps.page.scopes.${value}`),
            }))}
          />
        </Group>
        <Group
          gap="xs"
          wrap="wrap"
          align="flex-end"
          role="group"
          aria-label={common('followUps.page.filters.title')}
        >
          <NativeSelect
            aria-label={common('followUps.page.filters.manager')}
            value={filters.manager}
            onChange={(event) => write({ manager: event.currentTarget.value })}
            data={[
              { value: '', label: common('followUps.page.filters.anyManager') },
              { value: 'none', label: common('followUps.page.filters.noManager') },
              ...people.map((person) => ({ value: person.id, label: person.name })),
            ]}
            w={170}
          />
          <NativeSelect
            aria-label={common('followUps.page.filters.reason')}
            value={filters.reason}
            onChange={(event) => write({ reason: event.currentTarget.value })}
            data={[
              { value: '', label: common('followUps.page.filters.anyReason') },
              ...FOLLOW_UP_REASONS.map((value) => ({
                value,
                label: common(`followUps.reasons.${value}`),
              })),
            ]}
            w={190}
          />
          <NativeSelect
            aria-label={common('followUps.page.filters.channel')}
            value={filters.channel}
            onChange={(event) => write({ channel: event.currentTarget.value })}
            data={[
              { value: '', label: common('followUps.page.filters.anyChannel') },
              ...CONVERSATION_CHANNELS.map((value) => ({
                value,
                label: common(`conversations.channels.${value}`),
              })),
            ]}
            w={150}
          />
          <NativeSelect
            aria-label={common('followUps.page.filters.stage')}
            value={filters.stage}
            onChange={(event) => write({ stage: event.currentTarget.value })}
            data={[
              { value: '', label: common('followUps.page.filters.anyStage') },
              ...DEAL_ALL_STAGES.map((value) => ({ value, label: t(`stages.${value}`) })),
            ]}
            w={190}
          />
          <TextInput
            aria-label={common('followUps.page.filters.destination')}
            placeholder={common('followUps.page.filters.destination')}
            value={typed}
            onChange={(event) => {
              setTyped(event.currentTarget.value);
              writeDestination(event.currentTarget.value);
            }}
            w={160}
          />
          {(filters.view === 'week' || filters.view === 'month') && !filters.done && (
            <Checkbox
              label={common('followUps.page.filters.overdueOnly')}
              checked={filters.overdueOnly}
              onChange={(event) => write({ overdueOnly: event.currentTarget.checked })}
            />
          )}
          <Checkbox
            label={common('followUps.page.filters.done')}
            checked={filters.done}
            onChange={(event) => write({ done: event.currentTarget.checked })}
          />
        </Group>
        {ids.length > 0 && (
          <Paper withBorder p="xs" role="toolbar" aria-label={common('followUps.page.bulk')}>
            <Group gap="xs" wrap="wrap">
              <Text size="sm" fw={600}>
                {common('followUps.page.selected', { count: ids.length })}
              </Text>
              <Menu position="bottom-start">
                <Menu.Target>
                  <Button size="compact-sm" variant="light" loading={actions.bulk.isPending}>
                    {common('followUps.move')}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item onClick={() => bulk({ kind: 'shift', days: 1 })}>
                    {common('followUps.moves.plus1')}
                  </Menu.Item>
                  <Menu.Item onClick={() => bulk({ kind: 'shift', days: 3 })}>
                    {common('followUps.moves.plus3')}
                  </Menu.Item>
                  <Menu.Item onClick={() => bulk({ kind: 'move', dueOn: shiftDay(today, 7) })}>
                    {common('followUps.moves.week')}
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
              <Button
                size="compact-sm"
                variant="light"
                color="green"
                loading={actions.bulk.isPending}
                onClick={() => bulk({ kind: 'done', outcome: 'done' })}
              >
                {common('followUps.done')}
              </Button>
              <NativeSelect
                aria-label={common('followUps.page.assignTo')}
                value={assignTo}
                onChange={(event) => setAssignTo(event.currentTarget.value)}
                data={[
                  { value: '', label: common('followUps.dialog.assigneeHolder') },
                  ...people.map((person) => ({ value: person.id, label: person.name })),
                ]}
                size="xs"
                w={180}
              />
              <Button
                size="compact-sm"
                variant="light"
                loading={actions.bulk.isPending}
                onClick={() =>
                  bulk({ kind: 'assign', assigneeId: assignTo === '' ? null : assignTo })
                }
              >
                {common('followUps.page.assign')}
              </Button>
              <Button
                size="compact-sm"
                variant="subtle"
                color="gray"
                onClick={() => setChosen(new Set())}
              >
                {common('followUps.page.clear')}
              </Button>
            </Group>
          </Paper>
        )}
        {actions.bulk.data !== undefined && (
          <Text size="sm" c="dimmed">
            {common('followUps.page.bulkDone', actions.bulk.data)}
          </Text>
        )}
        {actions.bulk.error && (
          <Alert color="red" role="alert">
            {followUpErrorMessage(actions.bulk.error, common)}
          </Alert>
        )}
        {list.data === undefined ? (
          list.isError ? (
            <Alert color="red" role="alert">
              <Group gap="xs">
                <Text size="sm">{followUpErrorMessage(list.error, common)}</Text>
                <Button size="compact-sm" variant="default" onClick={() => void list.refetch()}>
                  {common('errors.retry')}
                </Button>
              </Group>
            </Alert>
          ) : (
            <Center py="xl">
              <Loader aria-label={common('app.loading')} />
            </Center>
          )
        ) : (
          <>
            {filters.view === 'month' && wide && range !== null && (
              <MonthGrid
                from={range[0]}
                rows={rows}
                today={today}
                day={day}
                onDay={(next) => setDay(day === next ? null : next)}
              />
            )}
            {shown.length === 0 ? (
              <Text c="dimmed">{common('followUps.page.empty')}</Text>
            ) : (
              <Box>
                <DayList
                  rows={shown}
                  today={today}
                  chosen={chosen}
                  onChoose={choose}
                  onEdit={setEditing}
                />
              </Box>
            )}
            {list.data.more && (
              <Text size="sm" c="dimmed">
                {common('followUps.page.more', { count: rows.length })}
              </Text>
            )}
          </>
        )}
      </Stack>
      {adding && <FollowUpDialog onClose={() => setAdding(false)} />}
      {editing !== null && <FollowUpDialog followUp={editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
  IconBuildingStore,
  IconChartBar,
```

Стало:

```ts
  IconBuildingStore,
  IconCalendarEvent,
  IconChartBar,
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
  | 'customers'
  | 'search'
```

Стало:

```ts
  | 'customers'
  | 'calendar'
  | 'search'
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
  badge?: 'unread' | 'action';
```

Стало:

```ts
  badge?: 'unread' | 'action' | 'calendar';
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
      { to: '/', label: 'customers', icon: IconAddressBook, end: true, badge: 'action' },
```

Стало:

```ts
      { to: '/', label: 'customers', icon: IconAddressBook, end: true, badge: 'action' },
      // Stage 10, part 107: the calendar of the follow-ups, «сегодня + просрочено» beside it.
      { to: '/calendar', label: 'calendar', icon: IconCalendarEvent, badge: 'calendar' },
```

#### Правка `apps/admin/src/layout/app-layout.tsx`

Было:

```ts
import { useCrmCounts } from '../crm/use-crm.js';
```

Стало:

```ts
import { useCrmCounts } from '../crm/use-crm.js';
import { useFollowUpCounts } from '../follow-ups/use-follow-ups.js';
```

#### Правка `apps/admin/src/layout/app-layout.tsx`

Было:

```ts
  const groups = navFor(me.data?.role);
```

Стало:

```ts
  // «Календарь» (stage 10, part 107): today's and the overdue follow-ups of the default scope.
  const followUps = useFollowUpCounts(
    me.data?.role === 'admin' ? 'all' : 'mine_or_none',
    active,
  ).data;
  const calendar = (followUps?.today ?? 0) + (followUps?.overdue ?? 0);
  const groups = navFor(me.data?.role);
```

#### Правка `apps/admin/src/layout/app-layout.tsx`

Было:

```ts
                    ) : item.badge === 'unread' && unread > 0 ? (
```

Стало:

```ts
                    ) : item.badge === 'calendar' && calendar > 0 ? (
                      <Badge
                        size="sm"
                        circle={calendar < 10}
                        color="red"
                        aria-label={t('layout.calendar', { count: calendar })}
                      >
                        {calendar > 99 ? '99+' : calendar}
                      </Badge>
                    ) : item.badge === 'unread' && unread > 0 ? (
```

#### Правка `apps/admin/src/app.tsx`

Было:

```ts
/** The CRM on one page (stage 10, part 62): «Клиенты», the home page of the panel. */
```

Стало:

```ts
/** «Календарь» (stage 10, part 107): the follow-ups of the customers, both roles. */
const CalendarPage = lazySection(() =>
  import('./pages/calendar-page.js').then((module) => module.CalendarPage),
);
/** The CRM on one page (stage 10, part 62): «Клиенты», the home page of the panel. */
```

#### Правка `apps/admin/src/app.tsx`

Было:

```ts
        <Route path="search" element={<SearchPage />} />
```

Стало:

```ts
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="search" element={<SearchPage />} />
```

#### Правка `apps/admin/src/i18n/ru-ui.ts`

Было:

```ts
    customers: 'Клиенты',
    deals: 'Сделки',
```

Стало:

```ts
    customers: 'Клиенты',
    calendar: 'Календарь',
    deals: 'Сделки',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
    action: 'Нужно действие: {{count}}',
```

Стало:

```ts
    action: 'Нужно действие: {{count}}',
    // «Календарь» (stage 10, part 107): today's and the overdue follow-ups.
    calendar: 'Отметки на сегодня и просроченные: {{count}}',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
  // «Не клиент» (stage 10, part 106): a contact of «Диалоги» who is not a customer.
  notCustomer: {
```

Стало:

```ts
  // The calendar of the follow-ups (stage 10, part 107): «Календарь», the card, the chat, the queue.
  followUps: {
    title: 'Календарь',
    intro:
      'Кому и когда написать: клиент думает, обещал написать, молчит после предложения, или менеджер поставил напоминание. Бот только ставит отметки — пишет клиенту менеджер.',
    add: 'Добавить',
    mark: 'Отметка',
    block: 'Отметки',
    none: 'Открытых отметок нет',
    byBot: 'бот',
    // By the reason (FOLLOW_UP_REASONS, @amin/contracts).
    reasons: {
      thinking: 'Думает',
      will_write: 'Обещал написать',
      silent: 'Молчит',
      manager: 'Напоминание менеджера',
    },
    lines: {
      thinking: 'Думает с {{date}}',
      willWriteToday: 'Обещал написать сегодня',
      willWriteOn: 'Обещал написать {{date}}',
      silent: 'Молчит {{days}}',
      managerToday: 'Напоминание на сегодня',
      managerOn: 'Напоминание на {{date}}',
    },
    days_one: '{{count}} день',
    days_few: '{{count}} дня',
    days_many: '{{count}} дней',
    days_other: '{{count}} дня',
    nights_one: '{{count}} ночь',
    nights_few: '{{count}} ночи',
    nights_many: '{{count}} ночей',
    nights_other: '{{count}} ночи',
    approx: 'примерно',
    at: 'к {{time}}',
    overdue: 'просрочено на {{days}}',
    holder: 'Пишет: {{name}}',
    nobody: 'никто',
    silentDays: 'клиент молчит {{days}}',
    offer: {
      lead: 'Заявка: {{text}}',
      offer: 'Предлагали: {{text}}',
    },
    write: 'Написать',
    move: 'Перенести',
    moves: {
      plus1: '+1 день',
      plus3: '+3 дня',
      week: 'Через неделю',
      pick: 'Выбрать дату…',
    },
    done: 'Готово',
    // By the outcome (FOLLOW_UP_OUTCOMES).
    outcomes: {
      done: 'Готово',
      wrote: 'Написал',
      answered: 'Клиент ответил',
      not_relevant: 'Не актуально',
      customer_wrote: 'Клиент написал сам',
      deal_closed: 'Сделка закрыта',
    },
    doneLine: '{{outcome}} {{time}}',
    doneShow: 'Выполненные ({{count}})',
    doneHide: 'Скрыть выполненные',
    edit: 'Изменить',
    remove: 'Удалить',
    removeAsk: 'Удалить отметку?',
    removeYes: 'Да, удалить',
    removeNo: 'Нет',
    who: {
      bot: 'Бот',
      system: 'Система',
      manager: 'Менеджер',
    },
    history: {
      title: 'Отметки',
      empty: 'Отметок ещё не было',
      created: '{{who}}: «{{reason}}» на {{date}}',
      moved: '{{who}}: «{{reason}}» перенесена с {{from}} на {{date}}',
      changed: '{{who}}: «{{reason}}» изменена',
      done: '{{who}}: «{{reason}}» — {{outcome}}',
      deleted: '{{who}}: «{{reason}}» удалена',
    },
    dialog: {
      addTitle: 'Новая отметка',
      editTitle: 'Изменить отметку',
      chooseCustomer: 'Кому написать: найдите клиента.',
      customer: 'Клиент',
      day: 'Когда',
      time: 'Время',
      timeHint: 'Необязательно',
      reason: 'Причина',
      note: 'Что сказал клиент или заметка',
      noteTooLong: 'Не длиннее {{max}} знаков',
      assignee: 'Кто напишет',
      assigneeDefault: 'Ответственный клиента (или я)',
      assigneeHolder: 'Ответственный клиента',
      pastDay: 'Этот день уже прошёл',
      quick: {
        label: 'Быстро выбрать день',
        tomorrow: 'Завтра',
        in3: 'Через 3 дня',
        week: 'Через неделю',
        monday: 'В понедельник',
      },
      save: 'Сохранить',
      cancel: 'Отмена',
    },
    errors: {
      badDay: 'День уже прошёл или дальше двух лет.',
      done: 'Отметка уже выполнена.',
      forbidden: 'Это отметка клиента другого менеджера.',
      notCustomer: 'Контакт отмечен «Не клиент».',
      erased: 'Данные клиента удалены.',
      managerUnknown: 'Такого менеджера нет или он отключён.',
      notFound: 'Отметки уже нет.',
    },
    page: {
      view: 'Что показать',
      views: {
        today: 'Сегодня',
        overdue: 'Просрочено',
        week: 'Неделя',
        month: 'Месяц',
      },
      // By the day of the week.
      weekdays: {
        mon: 'Пн',
        tue: 'Вт',
        wed: 'Ср',
        thu: 'Чт',
        fri: 'Пт',
        sat: 'Сб',
        sun: 'Вс',
      },
      prev: 'Назад',
      next: 'Вперёд',
      toToday: 'К сегодня',
      today: 'сегодня',
      scope: 'Чьи отметки',
      scopes: {
        mine_or_none: 'Мои и ничьи',
        all: 'Все',
      },
      filters: {
        title: 'Фильтры',
        manager: 'Менеджер',
        anyManager: 'Все менеджеры',
        noManager: 'Ничьи',
        reason: 'Причина',
        anyReason: 'Все причины',
        channel: 'Канал',
        anyChannel: 'Все каналы',
        stage: 'Стадия',
        anyStage: 'Все стадии',
        destination: 'Направление',
        overdueOnly: 'Только просроченные',
        done: 'Выполненные',
      },
      dayCount: '{{day}}: отметок {{count}}',
      empty: 'Отметок нет',
      more: 'Показаны первые {{count}}: уточните фильтры',
      select: 'Выбрать: {{name}}',
      selected: 'Выбрано: {{count}}',
      bulk: 'Действия с выбранными',
      assignTo: 'Кому назначить',
      assign: 'Назначить ответственного',
      clear: 'Снять выбор',
      bulkDone: 'Изменено: {{changed}}, пропущено: {{skipped}}',
    },
  },
  // «Не клиент» (stage 10, part 106): a contact of «Диалоги» who is not a customer.
  notCustomer: {
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
import { IconBell } from '@tabler/icons-react';
```

Стало:

```ts
import { IconBell, IconBellPlus } from '@tabler/icons-react';
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
import { todayKey } from '../deals/deals-keys.js';
import { useLoseDeal, useUpdateDeal } from '../deals/use-deal.js';
```

Стало:

```ts
import { followUpsKey, todayKey } from '../deals/deals-keys.js';
import { useLoseDeal } from '../deals/use-deal.js';
import { FollowUpDialog } from '../follow-ups/follow-up-dialog.js';
import {
  followUpErrorMessage,
  followUpLine,
  lineOfReminder,
} from '../follow-ups/follow-up-text.js';
import { useFollowUpActions } from '../follow-ups/use-follow-ups.js';
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
      {action?.reminder != null && row.deal !== null && (
        <ReminderLine dealId={row.deal.id} text={action.reminder.text} />
      )}
```

Стало:

```ts
      {action?.reminder != null && (
        <ReminderLine reminder={action.reminder} riding={action.kind !== 'reminder'} now={now} />
      )}
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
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
```

Стало:

```ts
function CaseActions({ row }: { row: CrmRow }) {
  const { action, deal } = row;
  if (action === null) return null;
  const chat = action.conversationId ?? null;
  const ofChat =
    chat !== null && (action.kind === 'customer_waiting' || action.kind === 'handed_over');
  // «Молчит — закрыть» of a stuck deal, and of «Молчит» of the calendar (stage 10, part 107).
  const silent =
    (action.kind === 'deal_stuck' ||
      (action.kind === 'reminder' && action.reminder?.reason === 'silent')) &&
    deal !== null &&
    deal.closedAt === null &&
    deal.stage !== 'booked' &&
    deal.customer.erasedAt === null;
  return (
    <Group gap={4} mt={4} wrap="wrap">
      {ofChat && chat !== null && (
        <ChatButtons conversationId={chat} question={action.cause === 'ai_question'} />
      )}
      {silent && deal !== null && <SilentButton dealId={deal.id} />}
      {row.customer.erasedAt === null && <MarkButton row={row} />}
    </Group>
  );
}

/** «Отметка» of a row of the queue (stage 10, part 107): a follow-up of this customer. */
function MarkButton({ row }: { row: CrmRow }) {
  const { common } = useDealsTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="compact-xs"
        variant="subtle"
        color="gray"
        leftSection={<IconBellPlus size={12} aria-hidden />}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {common('followUps.mark')}
      </Button>
      {open && (
        <FollowUpDialog
          customer={{ id: row.customer.id, title: customerTitle(row.customer, common) }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
function SilentButton({ dealId }: { dealId: string }) {
```

Стало:

```ts
export function SilentButton({ dealId }: { dealId: string }) {
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
              lose.mutate(
                { reason: 'silent' },
                { onSuccess: () => void client.invalidateQueries({ queryKey: todayKey() }) },
              )
```

Стало:

```ts
              lose.mutate(
                { reason: 'silent' },
                {
                  onSuccess: () => {
                    void client.invalidateQueries({ queryKey: todayKey() });
                    // The follow-ups of the deal end with it (stage 10, part 107).
                    void client.invalidateQueries({ queryKey: followUpsKey() });
                  },
                },
              )
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
/**
 * The text of a reminder that is due, and «Готово» that takes it away (as «Сегодня» had it, stage
 * 10, part 46); the list reads itself again after it.
 */
function ReminderLine({ dealId, text }: { dealId: string; text: string }) {
  const { t, common } = useDealsTranslation();
  const done = useUpdateDeal(dealId);
  const client = useQueryClient();
  return (
    <Group gap={4} wrap="nowrap" align="center" onClick={(event) => event.stopPropagation()}>
      <IconBell size={12} aria-hidden />
      <Text size="xs" style={{ flex: 1, overflowWrap: 'anywhere' }}>
        {t('today.reminder', { text })}
      </Text>
      <Button
        size="compact-xs"
        variant="light"
        loading={done.isPending}
        onClick={() =>
          done.mutate(
            { reminder: null },
            { onSuccess: () => void client.invalidateQueries({ queryKey: todayKey() }) },
          )
        }
      >
        {t('today.reminderDone')}
      </Button>
      {done.error && (
        <Text size="xs" c="red" role="alert">
          {dealErrorMessage(done.error, t, common)}
        </Text>
      )}
    </Group>
  );
}
```

Стало:

```ts
/**
 * The follow-up that is due (stage 10, part 107; before it — the reminder of the deal of part 46):
 * why, when riding along another case, and its words, with «Готово» that marks it done; the list
 * reads itself again after it.
 */
function ReminderLine({
  reminder,
  riding,
  now,
}: {
  reminder: NonNullable<NonNullable<CrmRow['action']>['reminder']>;
  riding: boolean;
  now: number;
}) {
  const { t, common } = useDealsTranslation();
  const { done } = useFollowUpActions();
  const id = reminder.id;
  return (
    <Group gap={4} wrap="nowrap" align="center" onClick={(event) => event.stopPropagation()}>
      <IconBell size={12} aria-hidden />
      <Text size="xs" style={{ flex: 1, overflowWrap: 'anywhere' }}>
        {[
          riding
            ? followUpLine(lineOfReminder(reminder, now), followUpToday(new Date(now)), common)
            : '',
          reminder.text === '' ? '' : t('today.reminder', { text: reminder.text }),
        ]
          .filter((part) => part !== '')
          .join(' · ')}
      </Text>
      {id !== undefined && (
        <Button
          size="compact-xs"
          variant="light"
          loading={done.isPending}
          onClick={() => done.mutate({ id, outcome: 'done' })}
        >
          {t('today.reminderDone')}
        </Button>
      )}
      {done.error && (
        <Text size="xs" c="red" role="alert">
          {followUpErrorMessage(done.error, common)}
        </Text>
      )}
    </Group>
  );
}
```

#### Правка `apps/admin/src/crm/crm-list.tsx`

Было:

```ts
import { type CrmRow, type DealSort, formatPhoneNumber } from '@amin/contracts';
```

Стало:

```ts
import { type CrmRow, type DealSort, followUpToday, formatPhoneNumber } from '@amin/contracts';
```

#### Правка `apps/admin/src/today/today-text.ts`

Было:

```ts
import type { TodayItem } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { TIME_ZONE } from '../format.js';
```

Стало:

```ts
import { followUpToday, type TodayItem } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { TIME_ZONE } from '../format.js';
import { followUpLine, lineOfReminder } from '../follow-ups/follow-up-text.js';
```

#### Правка `apps/admin/src/today/today-text.ts`

Было:

```ts
    case 'reminder':
      return reminderReason(item, now, t);
  }
}

/** A reminder (stage 10, part 46): its day — today, or how long overdue. */
function reminderReason(item: Reasoned, now: number, t: TFunction<'deals'>): string {
  if (item.reminder === null) return t('today.reasons.reminderToday');
```

Стало:

```ts
    case 'reminder':
      return reminderReason(item, now, t, common);
  }
}

/**
 * A follow-up (stage 10, part 107): «Обещал написать сегодня», «Думает с 12.12», «Молчит 3 дня»; of
 * an API before the part — a reminder of a deal (part 46): its day, today or how long overdue.
 */
function reminderReason(
  item: Reasoned,
  now: number,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  if (item.reminder?.reason !== undefined) {
    return followUpLine(lineOfReminder(item.reminder, now), followUpToday(new Date(now)), common);
  }
  if (item.reminder === null) return t('today.reasons.reminderToday');
```

#### Правка `apps/admin/src/realtime/use-realtime.ts`

Было:

```ts
  dealListsKey,
  crmRowsKey,
  todayKey,
} from '../deals/deals-keys.js';
```

Стало:

```ts
  dealListsKey,
  crmRowsKey,
  followUpsKey,
  todayKey,
} from '../deals/deals-keys.js';
```

#### Правка `apps/admin/src/realtime/use-realtime.ts`

Было:

```ts
    case 'deal.created':
    case 'deal.updated':
      add(dealListsKey());
      add(dealCountsKey());
```

Стало:

```ts
    case 'deal.created':
    case 'deal.updated':
      // A closed deal ends its follow-ups (stage 10, part 107).
      add(followUpsKey());
      add(dealListsKey());
      add(dealCountsKey());
```

#### Правка `apps/admin/src/realtime/use-realtime.ts`

Было:

```ts
    case 'customer.updated':
      add(dealListsKey());
      add(dealCountsKey());
```

Стало:

```ts
    case 'customer.updated':
      // The follow-ups of the customer announce themselves so (stage 10, part 107).
      add(followUpsKey());
      add(dealListsKey());
      add(dealCountsKey());
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```ts
  IconArrowMerge,
  IconBell,
  IconBriefcase,
```

Стало:

```ts
  IconArrowMerge,
  IconBellPlus,
  IconBriefcase,
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```ts
import { DealReminder } from '../deals/deal-reminder.js';
```

Стало:

```ts
import { CustomerFollowUps, FollowUpHistory } from '../follow-ups/customer-follow-ups.js';
import { FollowUpDialog } from '../follow-ups/follow-up-dialog.js';
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```ts
      {!erased && (
        <Stack gap="xs">
          <Title order={5}>{t('crm.card.changes')}</Title>
          <CustomerHistory card={card} />
        </Stack>
      )}
```

Стало:

```ts
      {!erased && (
        <Stack gap="xs">
          <Title order={5}>{t('crm.card.changes')}</Title>
          <CustomerHistory card={card} />
        </Stack>
      )}
      {/* Stage 10, part 107: who set, moved, did which follow-up. */}
      <Stack gap="xs">
        <Title order={5}>{common('followUps.history.title')}</Title>
        <FollowUpHistory customerId={card.customer.id} />
      </Stack>
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```ts
  const { t } = useDealsTranslation();
  const [open, setOpen] = useState<string | null>(null);
  const past = card.deals.filter((item) => item.id !== deal?.id);
```

Стало:

```ts
  const { t, common } = useDealsTranslation();
  const [open, setOpen] = useState<string | null>(null);
  const past = card.deals.filter((item) => item.id !== deal?.id);
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```ts
  // «Не клиент» (stage 10, part 106): its window.
  const [marking, setMarking] = useState(false);
```

Стало:

```ts
  // «Не клиент» (stage 10, part 106): its window.
  const [marking, setMarking] = useState(false);
  // A follow-up of the calendar (stage 10, part 107): its window.
  const [following, setFollowing] = useState(false);
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```ts
            {openDeal !== null && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconBell size={14} aria-hidden />}
                onClick={() => onTab('details')}
              >
                {t('crm.card.reminder')}
              </Button>
            )}
```

Стало:

```ts
            {mark === null && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconBellPlus size={14} aria-hidden />}
                onClick={() => setFollowing(true)}
              >
                {common('followUps.mark')}
              </Button>
            )}
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```ts
            {dealCard === null ? (
              <Text size="sm" c="dimmed">
                {t('crm.card.noDeal')}
              </Text>
            ) : (
              <Stack gap="sm">
                <Title order={5}>{t('crm.card.trip')}</Title>
                <DealDetailsForm card={dealCard} />
                <DealReminder key={dealCard.reminder?.on ?? 'none'} card={dealCard} />
              </Stack>
            )}
```

Стало:

```ts
            {!erased && (
              <CustomerFollowUps
                customer={{ id: card.customer.id, title }}
                canAdd={mark === null}
              />
            )}
            {dealCard === null ? (
              <Text size="sm" c="dimmed">
                {t('crm.card.noDeal')}
              </Text>
            ) : (
              <Stack gap="sm">
                <Title order={5}>{t('crm.card.trip')}</Title>
                <DealDetailsForm card={dealCard} />
              </Stack>
            )}
```

#### Правка `apps/admin/src/crm/customer-card.tsx`

Было:

```ts
      {marking && (
        <NotCustomerDialog customerId={card.customer.id} onClose={() => setMarking(false)} />
      )}
```

Стало:

```ts
      {marking && (
        <NotCustomerDialog customerId={card.customer.id} onClose={() => setMarking(false)} />
      )}
      {following && (
        <FollowUpDialog
          customer={{ id: card.customer.id, title }}
          onClose={() => setFollowing(false)}
        />
      )}
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```ts
import {
  IconArrowLeft,
  IconCircleCheck,
```

Стало:

```ts
import {
  IconArrowLeft,
  IconBellPlus,
  IconCircleCheck,
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```ts
import { NotCustomerDialog, NotCustomerNotice } from '../customers/not-customer.js';
```

Стало:

```ts
import { NotCustomerDialog, NotCustomerNotice } from '../customers/not-customer.js';
import { FollowUpDialog } from '../follow-ups/follow-up-dialog.js';
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```ts
/** The dialogs the menu «⋯» opens; `notCustomer` — «Не клиент» (stage 10, part 106). */
type Dialog = 'shown' | 'name' | 'erase' | 'notCustomer';
```

Стало:

```ts
/**
 * The dialogs the menu «⋯» opens; `notCustomer` — «Не клиент» (stage 10, part 106); `followUp` — a
 * follow-up of the calendar, by its button beside «⋯» (part 107).
 */
type Dialog = 'shown' | 'name' | 'erase' | 'notCustomer' | 'followUp';
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```ts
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
```

Стало:

```ts
          {actions.includes('close') && (
            <Button
              variant="default"
              loading={action.isPending && action.variables === 'close'}
              onClick={() => action.mutate('close')}
            >
              {t('conversations.conversation.noAnswer')}
            </Button>
          )}
          {/* Stage 10, part 107: a follow-up of the calendar — the day a manager writes. */}
          {!erased && notCustomer === null && (
            <Button
              variant="default"
              leftSection={<IconBellPlus size={16} aria-hidden />}
              onClick={() => setDialog('followUp')}
            >
              {t('followUps.mark')}
            </Button>
          )}
          {menu}
```

#### Правка `apps/admin/src/conversations/conversation-thread.tsx`

Было:

```ts
      {dialog === 'notCustomer' && (
        <NotCustomerDialog customerId={current.customer.id} onClose={() => setDialog(undefined)} />
      )}
```

Стало:

```ts
      {dialog === 'notCustomer' && (
        <NotCustomerDialog customerId={current.customer.id} onClose={() => setDialog(undefined)} />
      )}
      {dialog === 'followUp' && (
        <FollowUpDialog
          customer={{ id: current.customer.id, title }}
          onClose={() => setDialog(undefined)}
        />
      )}
```

Старое окно напоминания сделки уходит (его место — блок «Отметки» карточки):

```bash
git rm -q apps/admin/src/deals/deal-reminder.tsx
```

- [ ] **Step 4: Тесты проходят**

Run: `pnpm --filter @amin/admin exec vitest run` (все тесты админки); интеграционный `test/follow-ups-queue.int-spec.ts`; типы трёх пакетов; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: «Календарь» of the follow-ups - today, the overdue, a week, a month, the filters in the address, many at once, the count in the menu; «Отметка» in the card, the head of the chat and a row of «Нужно действие»; the reminder of a deal gone (stage 10, part 107)`

### Task 8: Документы

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`
- Create: `docs/superpowers/plans/2026-11-17-stage-10/107-follow-up-calendar.md` (этот план с выводами применения)

- [ ] **Step 1: Запись в README этапа**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
плашка с «Это клиент». Вид: данные клиентов, миграция — шаг 1 → шаг 4 | `claude/determined-mendel-z48lat` |

## Итоги частей
```

Стало:

```markdown
плашка с «Это клиент». Вид: данные клиентов, миграция — шаг 1 → шаг 4 | `claude/determined-mendel-z48lat` |
| 107 | `107-follow-up-calendar.md` | Владелец 2026-12-15: «что у нас происходит с клиентами которые говорят я подумаю, или перестают отвечать или которые говорят напишу позже или через три дня … мне бы добавить календарь очень удобный … с фильтрами», «Пишет менеджер», «чтобы менеджер мог тоже сам это добавлять и управлять всем этим». **Отметки** (миграция **0133** `0133_follow_ups`: `follow_ups` — день Бишкека, время, причина `thinking`/`will_write`/`silent`/`manager`, «примерно», слова до 300, кто поставил (бот/менеджер), кто пишет, с какого времени, итог; история `follow_up_events`; напоминания сделок части 46 перенесены отметками менеджера, столбцы `deals.reminder_*` остаются и не читаются, `PATCH /deals/:id` без `reminder`). Бот — инструмент `set_follow_up` и правило `AI_RULES` (клиенту об отметке не пишет, первым не пишет); день — кодом по словам клиента (`follow-up-dates.ts`: «через три дня», «в понедельник», «20-го», «после зарплаты» — 6-е/21-е «примерно», непонятно — +7 «примерно», «подумаю» — +2, не дальше 183 дней); тестовый чат и `ai-eval` отметок не пишут. Шаг `deal.sweep` (`FollowUpSweep`): «Молчит» через 3 дня после ответа без ответа клиента на стадиях «Предложены туры», «Выбран тур» (раз на ответ), снятие отметок бота, когда клиент написал (+30 мин у «Думает»/«Обещал»), и отметок закрытой сделки. API `/follow-ups` (список с фильтрами, `counts`, `customers/:id`, создать, изменить, `done` с итогом, удалить, `bulk`); права — менеджер свои и ничьи, админ все; удалить — админ любую, менеджер свои и ботовые. «Нужно действие»: отметка дня и просроченная — дело «Напоминания» («Обещал написать сегодня», «Думает с 12.12», «Молчит 3 дня»), «Застряли» ждут дня будущей отметки. Админка: пункт **«Календарь»** (`/calendar`) после «Клиенты» со счётчиком «сегодня + просрочено»; «Сегодня», «Просрочено», «Неделя», «Месяц» (сетка на широком экране), фильтры в адресе, массовые «Перенести», «Готово», «Назначить ответственного»; «Отметка» в карточке (блок «Отметки», история), шапке чата и строке очереди. «Не клиент», архив, удалённые — не показываются; удаление данных стирает слова, объединение переносит. Вид: миграция, перенос данных, доступ, бот — шаг 1 → шаг 4 | `claude/determined-mendel-z48lat` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
но действие» и «Аналитике» его нет; снять отметку | Координатор после выкладки |
```

Стало:

```markdown
но действие» и «Аналитике» его нет; снять отметку | Координатор после выкладки |
| Часть 107 | Столбцы `deals.reminder_on`, `reminder_text` и индекс `deals_reminder_idx` не читаются с части 107 (перенесены в отметки) | Удалить отдельной миграцией в следующей части |
| Часть 107 | Даты «после зарплаты» (6-е и 21-е), «после праздников» (11 января, 24 марта) — допущение автора | Владелец поправит, если у клиентов иначе |
| Часть 107 | «Молчит» ставится по стадии сделки («Предложены туры», «Выбран тур») и последнему ушедшему ответу, без разбора текста ответа | Наблюдение |
| Часть 107 | Напоминание, поставленное или снятое («Готово») старой версией в минуты выкладки после миграции, не перенесётся: новое не появится, снятое останется открытой отметкой | Наблюдение (окно — минуты); менеджер снимает её «Готово» |
| Часть 107 | Шаги FollowUpSweep и FollowUpsStore.#locked блокируют отметку раньше клиента (KEY SHARE через запись истории), объединение и удаление данных — клиента раньше отметок: возможна взаимная блокировка (обрывается одна сторона) | Следующая часть: в #locked сначала lockCustomer по customer_id отметки; в обходе — построчно или с SKIP LOCKED |
| Часть 107 | Отметку менеджера без created_by (перенос 0133, правленая отметка бота) удаляет только администратор | По просьбе владельца |
| Часть 107 | Сценариев `ai-eval` на `set_follow_up` нет; живой модели не проверено, вызывает ли она инструмент на «подумаю» | Координатор после выкладки: тестовый чат «подумаю» / «напишу через три дня» — в разборе хода вызов `set_follow_up` |
```

- [ ] **Step 2: Выводы применения** — раздел «Выводы применения» ниже.
- [ ] **Step 3: Коммит** `docs: stage 10, part 107 - «Календарь» of the follow-ups: the bot sets them, a manager writes (migration 0133)`


## Выводы применения

Применено один раз к `claude/determined-mendel-z48lat` от `main` `f1b3a966`, по задаче на коммит: задача 1 — `85c35b6f`, 2 — `3e4db47b`, 3 — `d301616c`, 4 — `ab6c2adf`, 5 — `d723af09`, 6 — `bf605401`, 7 — `c36e999c`; после полного прогона — `4e86e3d2` (перечни инструментов трёх интеграционных тестов, правка внесена в скрипт задачи 6) и `39ed1f33` (prettier трёх новых файлов админки: проверка по файлам задачи 7 их пропустила — новая папка; блоки плана синхронизированы); 8 — коммит документов. Интеграционные — на временном PostgreSQL 16 (`/tmp/pg107`, порт 55507, стаб `uuidv7()`; `RETURNING old.mode` на время прогонов местно заменялся подзапросом — в коммиты не попал, `git diff` по `conversation-modes.ts` чист).

- **Задача 1.** Падали: контракты — `Cannot find module './follow-ups.js'`; миграция — 5 из 5: `FOLLOW_UP_REASONS is not iterable`, `{ applied: +0 }` вместо `{ applied: 1 }`, `42P01` (нет таблицы). При применении: `daysBetween` уже есть в контрактах (`search.ts`, та же формула; `TS2308`) — `follow-ups.ts` его не объявляет, тест берёт из `search.js`; перечни `migrate.int-spec.ts` (все таблицы, триггеры `updated_at` и оповещений, список `DROP` проверки ожидания блокировки) и `TRUNCATE` в `schema.int-spec.ts` (иначе 19 падений) — правки добавлены в план. `drizzle-kit generate` в копии выдал те же таблицы, ограничения, ключи и индексы, что файл 0133 (без `IF NOT EXISTS`, другой порядок); снимок `0133_snapshot.json`; повторный `generate` в свежей копии — «No schema changes, nothing to migrate»; `drizzle-kit check` — «Everything's fine». После кода: контракты — `Tests 14 passed`; интеграционные 13 файлов — `Test Files 13 passed`, `Tests 145 passed`.
- **Задача 2.** Падало: `Cannot find module './follow-up-dates.js'`. После кода — `Tests 37 passed`. Prettier переформатировал оба файла (блоки синхронизированы).
- **Задача 3.** Падали 11 из 11 (`404` вместо `200`/`201`/`204`/`400`/`403`). При применении: `sql.join` берёт изменяемый массив (`TS2345`) — `[...conditions]`. После кода — `Tests 11 passed` с первого прогона. Prettier: три файла (синхронизированы).
- **Задача 4.** Падали 13 (без замены `old.mode` — из них 3 теста «Взять» `today.int-spec.ts` падают на PostgreSQL 16 и без части): очередь 5 из 5 (дела `reminder` нет — `undefined`), `crm-api` (нет `reminder` в `also`), `not-customer-crm`, `customer-profile` (слова отметки остались после удаления данных), объединение (отметки удалялись со второй записью, перечень ссылок без двух таблиц), `today` «leave every source». После кода (с заменой `old.mode`): 7 файлов — `Tests 175 passed`; соседние и скорость (`today-ai-idle`, `today-speed`, `customer-erase-api`, `deals-api`, `deals-speed`, `analytics-api`, `deal-sweep`, `follow-ups-speed`) — `Test Files 8 passed`, `Tests 133 passed`; контракты — `Test Files 44 passed`, `Tests 536 passed`.
- **Скорость.** `follow-ups-speed` с `FOLLOW_UPS_MEASURE` (20 000 клиентов, 30 000 отметок, медиана трёх): календарь «Сегодня», все — 15.3 мс; неделя, свои и ничьи — 35.9; месяц, все, «Турц» — 21.2; просроченные — 17.0; выполненные за неделю — 32.8; счётчик меню — 6.0; очередь (отметки и «Застряли») — 75.1; «Застряли» с условием отметки — 20.5 (цель 100). `today-speed` с `TODAY_MEASURE`, `main` `f1b3a966` → ветка: свои и ничьи 75.1 → 47.4, все 50.8 → 52.7, AI и список 44.5 → 49.4, AI молчит 17.8 → 19.5, передан 14.7 → 20.5, застряли 19.3 → 26.1, оплаты 8.7 → 12.8 — в пределах разброса прогонов, всё ниже 100 мс.
- **Задача 5.** Падали: нет `follow-up-sweep.js`; у вывода задачи нет `followUps`. После кода: `follow-up-sweep`, `deal-sweep-job`, `deal-sweep`, `worker` — `Tests 56 passed`. Prettier: тест (синхронизирован).
- **Задача 6.** Падали 13 из 98 в 10 файлах (`unknown_tool`; места инструментов прежних частей сдвинулись на один; длина правил). Интеграционный `bot-follow-ups` до кода не запускался. При применении: хэш правил по умолчанию (`settings-in-texts.spec.ts`) — новое значение из вывода теста, правка добавлена в план. После кода: `src/ai` — `Test Files 161 passed`, `Tests 1314 passed`; `bot-follow-ups` и `ai-test-chat` — `Tests 28 passed`. Prettier: одно `describe` (синхронизировано).
- **Задача 7.** Падали: админка `7 failed | 10 passed` в 5 файлах (нет `follow-up-text.js`, `calendar-page.js`, пункта «Календарь», кнопок «Отметка»); API — `PATCH` сделки с `reminder` `200` вместо `400`. При применении: названия дней недели — ключи `mon`…`sun` (числовые ключи не проходят типы i18next, `TS2345`); цена с пробелами `Intl` — тест строит её `priceText`; меню в `crm-page.spec.tsx` (второй — «Календарь») — правка добавлена в план; линтер `react-hooks/set-state-in-effect` — направление пишется в адрес `useDebouncedCallback`, без эффекта; лишний импорт `shiftedDay`. После кода: все тесты админки — `Test Files 118 passed`, `Tests 1021 passed`; `follow-ups-queue`, `deals-api`, `deals-manual` — `Tests 34 passed`.
- **Весь интеграционный набор** на PostgreSQL 16: `Test Files 7 failed | 261 passed (268)`, `Tests 8 failed | 2606 passed (2614)`. Три — перечни инструментов `ai-tools.int-spec.ts`, `ai-turn.int-spec.ts`, `test-chat-runner.int-spec.ts` (нет `set_follow_up`): исправлено (`4e86e3d2`), повторно — проходят. Остальные пять — не этой части: `ai-tables` (`23503` вместо `23001` — PostgreSQL 18), `search-retention-race` (2, то же различие), `ai-usage-api` (порядок моделей по тексту в локали кластера), `channel-event-chats` (план запроса PostgreSQL 16 выбирает другой индекс — на `main` `f1b3a966` падает так же). Полный прогон на PostgreSQL 18 — CI.
- **Исправления итоговой проверки (шаг 3).** Падали 6 тестов: `follow-up-sweep` — оба теста «Молчит» (`silent: 1` вместо `0` после удаления отметки менеджером и после смены причины на `manager` с закрытием); `follow-ups-api` bulk — `{ changed: 1, skipped: 0 }` вместо `{ changed: 0, skipped: 1 }` для выполненной отметки; `follow-up-dates.spec` — `Expected null, got { dueOn: '2026-12-16' }` («когда будут средства»), `RangeError: Invalid time value` («через 99999999999 дней»), `{ dueOn: '2027-02-29' }` вместо `'2026-12-22'`. После кода: `follow-up-sweep`, `follow-ups-api`, `bot-follow-ups` — `Test Files 3 passed`, `Tests 18 passed`; `src/follow-ups` — `Tests 40 passed`. Проверка «Молчит» читает историю (`follow_up_events`, `created`/`silent`), а не отметки: удалённая и переделанная менеджером отметка не возвращается для того же ответа.
- **Конец части:** `pnpm typecheck` — exit 0; `pnpm lint` — exit 0; `pnpm format:check` — exit 0 (после `39ed1f33`); `pnpm test:unit` — `Test Files 513 passed (513)`, `Tests 5185 passed | 1 skipped (5186)`; `pnpm build` — exit 0; `bash scripts/e2e-smoke.sh` (временный PostgreSQL 16) — `migrate: "applied":124`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 5 passed`, `web exit: 0`, `error lines: 0`. Сверка плана с кодом (`check-plan.mjs`): `checked 149, mismatches 1` — блок «Файл» `follow-ups-queue.int-spec.ts` задачи 4 (задача 7 дописала в него тест; итог — правка задачи 7).

## Что не проверено

- Живая модель: вызывает ли она `set_follow_up` на «подумаю», «напишу через три дня» и не пишет ли клиенту об отметке — только правило и тесты кода; сценариев `ai-eval` нет.
- Живой сервер и каналы: «Молчит» на настоящих диалогах, снятие отметок, когда клиент написал, живые обновления календаря.
- Вид на телефоне и сетка месяца глазами (снимков собранной админки нет).
- Миграция на PostgreSQL 18 и на копии живой базы (перенос напоминаний сделок).
- Отметку можно добавить клиенту в архиве (из его карточки) — в календаре и очереди её не видно, пока клиент в архиве (архив скрыт по решению 10).

## После выкладки (менеджеру)

1. Открыть «Календарь» (в меню после «Клиенты»): старые напоминания сделок уже там — «Напоминание менеджера» на их дни; просроченные — во вкладке «Просрочено».
2. Клиенту, который сказал «подумаю», «напишу позже», бот теперь ставит отметку сам; «Молчит» появляется через 3 дня после предложения без ответа. Писать клиенту в назначенный день — менеджеру: «Написать» в строке, затем «Готово» с итогом («Написал», «Клиент ответил», «Не актуально») или «Перенести».
3. Свои отметки — кнопка «Отметка» в карточке клиента, в шапке чата и в строке «Нужно действие», или «Добавить» в календаре (поиск клиента). Ошибочную — «Удалить».
4. Администратору: проверить в тестовом чате «подумаю» и «напишу через три дня» — в разборе хода должен быть вызов `set_follow_up` (у тестового чата отметка не сохраняется).
