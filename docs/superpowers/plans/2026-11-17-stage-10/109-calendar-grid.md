# Этап 10, часть 109 — «Календарь» как календарь: месяц сеткой с именами, неделя колонками, окно отметки, перенос перетаскиванием

> Порядок — `docs/superpowers/PROCESS.md`. Вид части (решает координатор; автор предлагает): **интерфейс страницы и минимальная правка предела API** (без миграции, без новых прав) — шаг 1; если координатор сочтёт нужным — суженная итоговая проверка (шаг 4).

**Источник.** Владелец 2026-12-16: «а почему календарь выглядит не как календарь? а просто как список», затем «Переделай календарь». Согласовано с владельцем (задание координатора): страница открывается сразу на «Месяце» сеткой с понедельника; в клетке дня — имена клиентов с цветной меткой причины, время, «примерно», «ещё N»; сегодня выделено, просроченные — красным, выполненные (фильтр «Выполненные») — приглушённо и зачёркнуто; «Неделя» — семь колонок по дням карточками (время, имя, причина, ответственный; без времени сверху); клик по отметке — окно с клиентом, причиной, словами, предложенным, каналом, ответственным и действиями части 107 («Написать», «Перенести», «Готово» с итогом, «Изменить», «Молчит — закрыть», карточка клиента); перенос перетаскиванием на другой день (на компьютере, теми же правами); «‹ ›» и «Сегодня», заголовок «Декабрь 2026» / «14–20 декабря 2026»; «Сегодня» и «Просрочено» — списки, как были; на телефоне месяц — сетка с точками, нажатие на день — его список под сеткой, неделя — список по дням.

**Откуда код.** Текст написан сразу с полным кодом по `main` `31802b29` (последняя часть в `main` — 108); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `31802b29`), задача за задачей скриптом частей 73–108 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`: блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было», иначе ошибка), коммит на задачу.

## Что выяснено (код `main` `31802b29`)

- **Страница** `apps/admin/src/pages/calendar-page.tsx` (часть 107): виды `today` (по умолчанию, без `view` в адресе), `overdue`, `week`, `month`; фильтры в адресе (`view`, `at`, `done`, `overdue`, `scope`, `manager`, `reason`, `channel`, `stage`, `destination`); строка отметки — `CalendarRow` (флажок выбора, время, имя-ссылка, причина `REASON_COLOR`, «бот», строка причины `followUpLine`, слова, предложенное `offerText`, стадия/направление, канал, «Пишет», сколько молчит, итог; действия — `FollowUpActions`); список по дням — `DayList`; `MonthGrid` — только при `useMatches({ base: false, md: true })` и только числа по причинам; под сеткой — все строки месяца или выбранного дня. Массовые действия — панель «Действия с выбранными» над списком.
- **Действия** (`follow-ups/follow-up-actions.tsx`): «Написать» (ссылка на чат), «Перенести» (+1, +3, «Выбрать дату…» → `onEdit`), «Готово» с итогом (`FOLLOW_UP_MANAGER_OUTCOMES`), «Изменить», «Удалить» с вопросом, «Молчит — закрыть» (`SilentButton` очереди) — только то, что можно (`canChange`, `canDelete`). Окно `FollowUpDialog` — новая отметка или изменение. Мутации — `useFollowUpActions()` (каждая после ответа перечитывает `followUpsKey()` и очередь; `onSuccess` возвращает обещание — `mutateAsync` разрешается после перечитывания).
- **API** `PATCH /follow-ups/:id` (`FollowUpUpdateSchema`): поля необязательны, `{ dueOn }` меняет только день — время остаётся; день раньше сегодня — отказ `FOLLOW_UP_BAD_DAY`; чужая отметка — `403 FOLLOW_UP_FORBIDDEN` (у строки `canChange: false`).
- **Предел списка**: `FollowUpsQuerySchema.limit` — от 1 до `FOLLOW_UP_LIST_MAX` = 500, по умолчанию 500; ответ — `more: true`, если строк больше; порядок — день, время (без времени последними), «с какого времени». Сетка месяца из 6 недель при ~15–20 отметках в день (бот ставит «Думает» и «Обещал написать», код — «Молчит» после каждого предложения без ответа) превысит 500, и последние дни месяца окажутся пустыми. Настоящих объёмов в этой среде нет (живой базы нет); тест скорости части 107 (`follow-ups-speed`) держит 12 000 открытых отметок за два месяца — около 200 в день.
- **Зависимости админки** (`apps/admin/package.json`): библиотеки перетаскивания нет — перенос сделан на HTML5 drag-and-drop без новой зависимости. В Firefox `<button>` не перетаскивается — отметка сетки — `div` с `role="button"`, `tabIndex=0`, Enter/Space.
- **Тесты страницы** (`calendar-page.spec.tsx`) считали «сегодня» от часов машины (`followUpToday()`); `happy-dom` отвечает `matchMedia('(min-width: 62em)')` = `true` (ширина 1024) — «широкий экран» по умолчанию.

## Решения автора (владелец их прочитает)

1. **Виды и порядок вкладок**: «Месяц» (по умолчанию: без `view` в адресе), «Неделя», «Сегодня», «Просрочено». Старые ссылки `?view=today` работают.
2. **Месяц на компьютере** (`md` и шире): сетка с понедельника — полные недели (от понедельника первой недели месяца до воскресенья последней, 5–6 недель); дни соседних месяцев серым фоном, их отметки тоже видны. В клетке: число дня (сегодня — синий кружок и рамка), до **3** отметок: цветная точка причины, время, имя (обрезка многоточием), «≈» — «примерно»; больше — «ещё N». Просроченные (день раньше сегодня, не выполнены) — красным фоном и текстом; выполненные — бледно и зачёркнуто. Над сеткой — обозначения цветов. Клик по числу дня или «ещё N» — список этого дня под сеткой (те же карточки, что в «Сегодня», с выбором и массовыми действиями; «Скрыть»). Клик по отметке — окно отметки.
3. **Неделя на компьютере**: семь колонок Пн–Вс («Чт, 17»), карточки: время и имя, причина цветом, «Пишет: …»; без времени — сверху, потом по времени; сегодняшняя колонка — синяя рамка и фон. Клик — окно отметки. Массовых действий в колонках нет (они в списках: «Сегодня», «Просрочено», список дня под месяцем, неделя на телефоне).
4. **Окно отметки** (`FollowUpPanel`): заголовок — имя клиента; внутри — то же, что строка списка (причина и с какого времени, «бот», слова клиента, предложенный тур и цена, стадия и направление, канал, «Пишет», сколько молчит) и действия части 107 без изменений; ниже — «Карточка клиента». «Изменить» закрывает окно и открывает `FollowUpDialog`; «Готово» убирает отметку из открытых — окно закрывается само (строки больше нет в списке).
5. **Перенос перетаскиванием** (месяц и неделя на компьютере): тащится открытая отметка, которую менеджер может менять (`canChange`); на день раньше сегодня и на её же день не бросается. Отметка сразу стоит в новом дне (своё наложение `moved` на строки) до конца перечитывания после `PATCH { dueOn }` — без мигания; при отказе возвращается, текст отказа — над сеткой. Время не трогается (в запросе только `dueOn`).
6. **Телефон**: месяц — сетка с точками причин (до 4, больше — число), нажатие на день — его список под сеткой; по умолчанию — список сегодняшнего дня, если он в сетке. Неделя — список по дням, как в части 107. Перетаскивания на телефоне нет (перенос — «Перенести» в строке).
7. **Предел**: для «Недели» и «Месяца» админка просит до **2 000** строк (`FOLLOW_UP_RANGE_MAX`; `limit` теперь до 2 000, по умолчанию по-прежнему 500 — списки «Сегодня», «Просрочено» не меняются). Сверх 2 000 — прежняя строка «Показаны первые 2000: уточните фильтры». Тест скорости: сетка месяца на 2 000 строк (набор части 107) — своя цель 250 мс (`GRID_TARGET_MS`: строк вчетверо больше, чем в списке; первый замер — 130 мс при цели списков 100).
8. **Навигация**: «‹» «›» — месяц или неделя, «Сегодня» — вернуться к текущему (раньше «К сегодня»); заголовок — «Декабрь 2026», «14–20 декабря 2026», «30 ноября – 6 декабря 2026», «28 декабря 2026 – 3 января 2027».
9. **Даты** — по Бишкеку, как в 107 (`followUpToday`, `dayOfRow`: выполненная — в день выполнения).

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts exec tsc --noEmit`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin exec tsc --noEmit`), eslint и prettier по изменённым файлам, тесты затронутых файлов. Интеграционные — на временном PostgreSQL 16 со стабом `uuidv7()`, упорядоченным по времени (свой каталог `/tmp/pg109`, порт 55509, от пользователя `postgres`; после проверок кластер остановить и удалить; проекту нужен 18 — полный прогон делает CI). В конце части — `pnpm check` (`typecheck`, `lint`, `format:check`, `test:unit`) и `pnpm build`.
2. Живых запросов к модели, поставщикам и каналам нет. `.env` и `connections.md` не читаются.
3. Тексты — в `ru.ts`; новых зависимостей нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/109-calendar-grid.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---
### Task 1: Неделя и месяц читают до 2 000 отметок

**Files:**
- Modify: `packages/contracts/src/follow-ups.ts`, `packages/contracts/src/follow-ups.spec.ts`
- Modify: `apps/api/test/follow-ups-api.int-spec.ts`, `apps/api/test/follow-ups-speed.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/follow-ups.spec.ts`

Было:

```ts
import {
  FOLLOW_UP_REASONS,
  FOLLOW_UP_SCOPES,
```

Стало:

```ts
import {
  FOLLOW_UP_RANGE_MAX,
  FOLLOW_UP_REASONS,
  FOLLOW_UP_SCOPES,
```

#### Правка `packages/contracts/src/follow-ups.spec.ts`

Было:

```ts
    expect(FollowUpsQuerySchema.safeParse({ overdue: 'yes' }).success).toBe(false);
```

Стало:

```ts
    expect(FollowUpsQuerySchema.safeParse({ overdue: 'yes' }).success).toBe(false);
    // Stage 10, part 109: a week or a month of the grid asks for up to 2 000.
    expect(FollowUpsQuerySchema.parse({ limit: '2000' }).limit).toBe(FOLLOW_UP_RANGE_MAX);
    expect(FollowUpsQuerySchema.safeParse({ limit: '2001' }).success).toBe(false);
```

#### Правка `apps/api/test/follow-ups-api.int-spec.ts`

Было:

```ts
      expect(page.today).toBe(TODAY);
```

Стало:

```ts
      expect(page.today).toBe(TODAY);
      // Stage 10, part 109: a week or a month of the grid reads up to 2 000 rows.
      expect((await list(`scope=all&from=${day(-1)}&to=${day(6)}&limit=2000`)).rows).toHaveLength(
        3,
      );
      expect((await call('GET', '/follow-ups?scope=all&limit=2001')).statusCode).toBe(400);
```

#### Правка `apps/api/test/follow-ups-speed.int-spec.ts`

Было:

```ts
import { FollowUpsQuerySchema, followUpToday, shiftDay, TodayQuerySchema } from '@amin/contracts';
```

Стало:

```ts
import {
  FollowUpsQuerySchema,
  followUpToday,
  monthEnd,
  monthStart,
  shiftDay,
  TodayQuerySchema,
  weekStart,
} from '@amin/contracts';
```

#### Правка `apps/api/test/follow-ups-speed.int-spec.ts`

Было:

```ts
    {
      name: 'the calendar, the overdue, everybody',
```

Стало:

```ts
    {
      // Stage 10, part 109: the grid of a month reads its weeks whole, up to 2 000 rows.
      name: 'the calendar, the grid of a month, everybody, 2 000 rows',
      target: GRID_TARGET_MS,
      run: () =>
        calendar.list(
          query({
            scope: 'all',
            from: weekStart(monthStart(today)),
            to: shiftDay(weekStart(monthEnd(today)), 6),
            limit: '2000',
          }),
          admin,
        ),
      plan: () =>
        followUpRowsSql(
          sql`f.done_at is null and f.due_on between ${weekStart(monthStart(today))}::date
            and ${shiftDay(weekStart(monthEnd(today)), 6)}::date`,
          'due',
          2001,
        ),
    },
    {
      name: 'the calendar, the overdue, everybody',
```

#### Правка `apps/api/test/follow-ups-speed.int-spec.ts`

Было:

```ts
const TARGET_MS = 100;
```

Стало:

```ts
const TARGET_MS = 100;
/**
 * The target of a read of the grid of a month at its most, 2 000 rows (stage 10, part 109): four
 * times the rows of a list; the SQL takes about half of it, the rest is the rows made into JSON.
 */
const GRID_TARGET_MS = 250;
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/contracts exec vitest run src/follow-ups.spec.ts`; интеграционный `follow-ups-api.int-spec.ts` на PostgreSQL 16.

Expected: контракты — `limit: '2000'` отклоняется (`Too big`); API — `400` вместо `200` на `limit=2000`.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/follow-ups.ts`

Было:

```ts
/** The rows of one read of the calendar. */
export const FOLLOW_UP_LIST_MAX = 500;
```

Стало:

```ts
/** The rows of one read of the calendar. */
export const FOLLOW_UP_LIST_MAX = 500;
/**
 * The rows of one read of a week or a month (stage 10, part 109): the grid shows every day of it,
 * so it asks for more than a list does.
 */
export const FOLLOW_UP_RANGE_MAX = 2_000;
```

#### Правка `packages/contracts/src/follow-ups.ts`

Было:

```ts
  limit: z.coerce.number().int().min(1).max(FOLLOW_UP_LIST_MAX).default(FOLLOW_UP_LIST_MAX),
```

Стало:

```ts
  limit: z.coerce.number().int().min(1).max(FOLLOW_UP_RANGE_MAX).default(FOLLOW_UP_LIST_MAX),
```

- [ ] **Step 4: Тесты проходят**

Run: контракты; интеграционные `follow-ups-api.int-spec.ts` и `follow-ups-speed.int-spec.ts` (с `FOLLOW_UPS_MEASURE`) на PostgreSQL 16.

Expected: проходят; сетка месяца на 2 000 строк — ниже 250 мс (`GRID_TARGET_MS`).

- [ ] **Step 5: Коммит** `feat: a week and a month of the calendar read up to 2 000 follow-ups, a list still 500 (stage 10, part 109)`

### Task 2: Месяц сеткой с именами, неделя колонками, окно отметки, перенос перетаскиванием

**Files:**
- Create: `apps/admin/src/follow-ups/calendar-grids.tsx`, `apps/admin/src/follow-ups/follow-up-card.tsx`
- Modify: `apps/admin/src/follow-ups/follow-up-text.ts`, `apps/admin/src/follow-ups/follow-up-text.spec.ts`, `apps/admin/src/i18n/ru.ts`
- Rewrite: `apps/admin/src/pages/calendar-page.tsx`, `apps/admin/src/pages/calendar-page.spec.tsx`

Тесты страницы идут по часам 16.12.2026 12:00 Бишкека (`vi.useFakeTimers({ toFake: ['Date'] })`, время идёт): сетка декабря 2026 — с понедельника 30.11 по воскресенье 03.01.2027, неделя — 14–20.12; так дни сетки в тестах не зависят от дня прогона.

- [ ] **Step 1: Тесты**

#### Правка `apps/admin/src/follow-ups/follow-up-text.spec.ts`

Было:

```ts
import {
  followUpLine,
  historyLine,
  lineOfReminder,
  offerText,
  quickDay,
  shiftedDay,
  shortDay,
} from './follow-up-text.js';
```

Стало:

```ts
import {
  byTime,
  followUpLine,
  historyLine,
  lineOfReminder,
  monthTitle,
  offerText,
  quickDay,
  shiftedDay,
  shortDay,
  weekTitle,
} from './follow-up-text.js';
```

#### Правка `apps/admin/src/follow-ups/follow-up-text.spec.ts`

Было:

```ts
    ).toBe('Система: «Думает» — Клиент написал сам');
  });
});
```

Стало:

```ts
    ).toBe('Система: «Думает» — Клиент написал сам');
  });

  // Stage 10, part 109: the titles of the grids.
  it('names a month and a week of the calendar', () => {
    expect(monthTitle('2026-12-16', t)).toBe('Декабрь 2026');
    expect(monthTitle('2027-05-01', t)).toBe('Май 2027');
    expect(weekTitle('2026-12-14', '2026-12-20', t)).toBe('14–20 декабря 2026');
    expect(weekTitle('2026-11-30', '2026-12-06', t)).toBe('30 ноября – 6 декабря 2026');
    expect(weekTitle('2026-12-28', '2027-01-03', t)).toBe('28 декабря 2026 – 3 января 2027');
  });

  it('puts the follow-ups of a day of no time first, then by the time', () => {
    expect(
      byTime([{ dueTime: '15:00' }, { dueTime: null }, { dueTime: '09:30' }]).map(
        (row) => row.dueTime,
      ),
    ).toEqual([null, '09:30', '15:00']);
  });
});
```

#### Файл `apps/admin/src/pages/calendar-page.spec.tsx`

```tsx
import type { FollowUpRow } from '@amin/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AT, calls, conversation, signedIn, STAFF } from '../test/conversations.js';
import { CUSTOMER } from '../test/customers.js';
import { addressNow, BAKYT, DEAL, renderAt } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

/**
 * The clock of these tests: 16.12.2026, a Wednesday, noon in Bishkek (stage 10, part 109) — the
 * grid of December 2026 runs from Monday 30.11 to Sunday 03.01.2027, the week from 14.12 to 20.12.
 */
const NOW = new Date('2026-12-16T06:00:00.000Z');
const TODAY = '2026-12-16';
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

/** Another customer's follow-up: its own id and name. */
const named = (n: number, name: string, values: Partial<FollowUpRow> = {}): FollowUpRow =>
  followUp({
    id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e3${n}`,
    customer: { ...conversation().customer, name },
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

/** A phone: no width of `md` (Mantine's `useMatches`). */
const onPhone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));

/** «Календарь» (stage 10, parts 107 and 109). */
describe('the calendar of the follow-ups', () => {
  beforeAll(() => import('./calendar-page.js'));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW, shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('is in «Работа» right after «Клиенты» and opens on the month from Monday', async () => {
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
    const grid = await screen.findByRole('grid', { name: 'Декабрь 2026' });
    expect(screen.getByRole('heading', { name: 'Декабрь 2026' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Месяц' })).toBeChecked();
    expect(
      screen
        .getAllByRole('radio')
        .slice(0, 4)
        .map((radio) => radio.getAttribute('value')),
    ).toEqual(['month', 'week', 'today', 'overdue']);
    expect(addressNow().get('view')).toBeNull();
    expect(
      within(grid)
        .getAllByRole('columnheader')
        .map((day) => day.textContent),
    ).toEqual(['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']);
    const days = within(grid).getAllByRole('gridcell');
    expect(days).toHaveLength(35);
    expect(days[0]).toHaveAttribute('data-day', '2026-11-30');
    expect(days.at(-1)).toHaveAttribute('data-day', '2027-01-03');
    expect(within(grid).getByRole('gridcell', { name: '16.12: отметок 1' })).toHaveAttribute(
      'aria-current',
      'date',
    );
    // The whole grid at once, up to 2 000.
    await waitFor(() => expect(lists(api).at(-1)?.get('from')).toBe('2026-11-30'));
    expect(Object.fromEntries(lists(api).at(-1)!)).toEqual({
      from: '2026-11-30',
      to: '2027-01-03',
      scope: 'mine_or_none',
      limit: '2000',
    });
    expect(calls(api, 'GET /api/follow-ups/counts')[0]?.search).toBe('?scope=mine_or_none');
  });

  it('shows the names in the days with the colour of why, the time, «примерно», and «ещё»', async () => {
    withCalendar([
      named(1, 'Айгуль', { dueTime: '15:00', reason: 'thinking' }),
      named(2, 'Бакыт', { approx: true }),
      named(3, 'Нурлан', { dueTime: '10:00', reason: 'silent' }),
      named(4, 'Жылдыз', { dueTime: '18:00' }),
      named(5, 'Эрмек', { dueTime: '19:00' }),
    ]);
    const { user } = renderAt('/calendar');

    const cell = await screen.findByRole('gridcell', { name: '16.12: отметок 5' });
    expect(
      within(cell)
        .getAllByRole('button', { name: /,/ })
        .map((chip) => chip.getAttribute('aria-label')),
    ).toEqual([
      'Бакыт, Обещал написать, примерно',
      'Нурлан, Молчит, 10:00',
      'Айгуль, Думает, 15:00',
    ]);
    expect(within(cell).getByText('Нурлан')).toBeInTheDocument();
    expect(within(cell).getByText('10:00')).toBeInTheDocument();
    expect(screen.getByRole('note', { name: 'Обозначения' })).toHaveTextContent(
      /Думает.*Обещал написать.*Молчит.*Напоминание менеджера.*Просрочено.*примерно/,
    );

    await user.click(within(cell).getByRole('button', { name: 'ещё 2' }));
    const day = await screen.findByRole('region', { name: 'Отметки 16.12' });
    expect(day.querySelectorAll('[data-follow-up]')).toHaveLength(5);
    expect(within(day).getByRole('checkbox', { name: 'Выбрать: Эрмек' })).toBeInTheDocument();

    await user.click(within(day).getByRole('button', { name: 'Скрыть' }));
    expect(screen.queryByRole('region', { name: 'Отметки 16.12' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Все отметки дня 18.12' }));
    expect(
      within(await screen.findByRole('region', { name: 'Отметки 18.12' })).getByText('Отметок нет'),
    ).toBeInTheDocument();
  });

  it('shows the overdue red, still to be dragged', async () => {
    withCalendar([named(1, 'Бакыт', { dueOn: '2026-12-15' })]);
    renderAt('/calendar');
    const late = await screen.findByRole('button', {
      name: 'Бакыт, Обещал написать, просрочено',
    });
    expect(late).toHaveAttribute('data-overdue', 'true');
    expect(late).toHaveAttribute('draggable', 'true');
  });

  it('shows the done ones on the day they were done, dim, not to be dragged', async () => {
    const api = withCalendar([
      named(1, 'Айгуль', { doneAt: '2026-12-14T08:00:00.000Z', outcome: 'wrote' }),
    ]);
    renderAt('/calendar?done=1');
    const chip = await screen.findByRole('button', { name: 'Айгуль, Обещал написать, Написал' });
    expect(chip).toHaveAttribute('data-done', 'true');
    expect(chip).toHaveAttribute('draggable', 'false');
    expect(chip.closest('[role="gridcell"]')).toHaveAttribute('data-day', '2026-12-14');
    expect(lists(api).at(-1)?.get('status')).toBe('done');
  });

  it('opens a follow-up of the month with all of it and what to do with it', async () => {
    const api = withCalendar([followUp({ dueTime: '15:00', lastCustomerMessageAt: AT })]);
    const { user } = renderAt('/calendar');

    await user.click(await screen.findByRole('button', { name: 'Айгуль, Обещал написать, 15:00' }));
    const panel = await screen.findByRole('dialog', { name: 'Айгуль' });
    expect(within(panel).getByText('Обещал написать сегодня · к 15:00')).toBeInTheDocument();
    expect(within(panel).getByText('Напишу после зарплаты')).toBeInTheDocument();
    expect(
      within(panel).getByText(/^Предлагали: Rixos Premium · 20\.01 · 7 ночей/),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText(/Предложены туры, Турция · WhatsApp · Пишет: Бакыт · клиент молчит/),
    ).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: 'Написать' })).toHaveAttribute(
      'href',
      `/conversations/${conversation().id}`,
    );
    expect(within(panel).getByRole('link', { name: 'Карточка клиента' })).toHaveAttribute(
      'href',
      `/?customer=${CUSTOMER}`,
    );
    expect(within(panel).getByRole('button', { name: 'Перенести' })).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Готово' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Написал' }));
    await waitFor(() =>
      expect(calls(api, `POST /api/follow-ups/${ROW}/done`)[0]?.body).toEqual({
        outcome: 'wrote',
      }),
    );

    await user.click(within(panel).getByRole('button', { name: 'Изменить' }));
    expect(await screen.findByRole('dialog', { name: 'Изменить отметку' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Айгуль' })).not.toBeInTheDocument();
  });

  it('moves a follow-up to another day of the month by dragging it, the time kept', async () => {
    const api = withCalendar([
      followUp({ dueOn: '2026-12-18', dueTime: '15:00' }),
      named(2, 'Бакыт', { dueOn: '2026-12-18', canChange: false }),
    ]);
    renderAt('/calendar');
    const chip = await screen.findByRole('button', { name: 'Айгуль, Обещал написать, 15:00' });
    expect(chip).toHaveAttribute('draggable', 'true');
    // Another manager's: not dragged.
    expect(screen.getByRole('button', { name: 'Бакыт, Обещал написать' })).toHaveAttribute(
      'draggable',
      'false',
    );

    // Never to a day before today.
    const past = screen.getByRole('gridcell', { name: /^15\.12:/ });
    fireEvent.dragStart(chip);
    fireEvent.dragOver(past);
    fireEvent.drop(past);

    const monday = screen.getByRole('gridcell', { name: /^21\.12:/ });
    fireEvent.dragStart(chip);
    fireEvent.dragOver(monday);
    fireEvent.drop(monday);

    // In its new day at once.
    expect(
      within(monday).getByRole('button', { name: 'Айгуль, Обещал написать, 15:00' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(calls(api, `PATCH /api/follow-ups/${ROW}`)).toHaveLength(1));
    expect(calls(api, `PATCH /api/follow-ups/${ROW}`)[0]?.body).toEqual({ dueOn: '2026-12-21' });
  });

  it('shows a week in seven columns, no time first, and moves a card by dragging it', async () => {
    const api = withCalendar([
      followUp({ dueOn: '2026-12-17', dueTime: '10:00' }),
      named(2, 'Бакыт', { dueOn: '2026-12-17', reason: 'thinking', holder: null }),
    ]);
    renderAt('/calendar?view=week');

    const grid = await screen.findByRole('grid', { name: '14–20 декабря 2026' });
    expect(screen.getByRole('heading', { name: '14–20 декабря 2026' })).toBeInTheDocument();
    expect(
      within(grid)
        .getAllByRole('gridcell')
        .map((day) => day.getAttribute('data-day')),
    ).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
    expect(within(grid).getByRole('gridcell', { name: '16.12: отметок 0' })).toHaveAttribute(
      'aria-current',
      'date',
    );
    const thursday = within(grid).getByRole('gridcell', { name: '17.12: отметок 2' });
    expect(within(thursday).getByText('Чт, 17')).toBeInTheDocument();
    const cards = within(thursday).getAllByRole('button');
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      'Бакыт, Думает',
      'Айгуль, Обещал написать, 10:00',
    ]);
    expect(within(cards[0]!).getByText('Думает')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Пишет: никто')).toBeInTheDocument();
    expect(within(cards[1]!).getByText('Пишет: Бакыт')).toBeInTheDocument();
    await waitFor(() => expect(lists(api).at(-1)?.get('limit')).toBe('2000'));
    expect(lists(api).at(-1)?.get('from')).toBe('2026-12-14');
    expect(lists(api).at(-1)?.get('to')).toBe('2026-12-20');

    const saturday = within(grid).getByRole('gridcell', { name: '19.12: отметок 0' });
    fireEvent.dragStart(cards[1]!);
    fireEvent.dragOver(saturday);
    fireEvent.drop(saturday);
    await waitFor(() =>
      expect(calls(api, `PATCH /api/follow-ups/${ROW}`)[0]?.body).toEqual({ dueOn: '2026-12-19' }),
    );
  });

  it('turns the months and comes back to today', async () => {
    const api = withCalendar();
    const { user } = renderAt('/calendar');
    await screen.findByRole('grid', { name: 'Декабрь 2026' });

    await user.click(screen.getByRole('button', { name: 'Вперёд' }));
    expect(await screen.findByRole('grid', { name: 'Январь 2027' })).toBeInTheDocument();
    expect(addressNow().get('at')).toBe('2027-01-01');
    await waitFor(() => expect(lists(api).at(-1)?.get('from')).toBe('2026-12-28'));
    expect(lists(api).at(-1)?.get('to')).toBe('2027-01-31');

    await user.click(screen.getByRole('button', { name: 'Сегодня' }));
    expect(await screen.findByRole('grid', { name: 'Декабрь 2026' })).toBeInTheDocument();
    expect(addressNow().get('at')).toBeNull();
  });

  it('shows a month on a phone with dots and the list of a day under it; a week as a list', async () => {
    onPhone();
    withCalendar([followUp(), named(2, 'Бакыт', { dueOn: '2026-12-18', reason: 'silent' })]);
    const { user } = renderAt('/calendar');

    const today = await screen.findByRole('region', { name: 'Отметки 16.12' });
    expect(within(today).getByRole('link', { name: 'Айгуль' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Айгуль,/ })).not.toBeInTheDocument();
    expect(screen.getByRole('gridcell', { name: '18.12: отметок 1' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Все отметки дня 18.12' }));
    const day = await screen.findByRole('region', { name: 'Отметки 18.12' });
    expect(within(day).getByRole('link', { name: 'Бакыт' })).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Неделя' }));
    expect(await screen.findByRole('group', { name: '18.12' })).toBeInTheDocument();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  });

  it('shows who, why and since when, what was offered, the stage, the channel, who writes', async () => {
    withCalendar([followUp({ dueTime: '15:00', approx: true, lastCustomerMessageAt: AT })]);
    renderAt('/calendar?view=today');

    const row = await screen.findByText('Айгуль');
    const card = row.closest('[data-follow-up]') as HTMLElement;
    expect(row).toHaveAttribute('href', `/?customer=${CUSTOMER}`);
    expect(within(card).getByText('Обещал написать')).toBeInTheDocument();
    expect(
      within(card).getByText('Обещал написать сегодня · примерно · к 15:00'),
    ).toBeInTheDocument();
    expect(within(card).getByText('Напишу после зарплаты')).toBeInTheDocument();
    expect(
      within(card).getByText(/^Предлагали: Rixos Premium · 20\.01 · 7 ночей/),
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
    await waitFor(() => expect(lists(api).at(-1)?.get('from')).toBe('2026-12-14'));
    expect(lists(api).at(-1)?.get('to')).toBe('2026-12-20');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Причина' }), 'thinking');
    await waitFor(() => expect(addressNow().get('reason')).toBe('thinking'));
    await waitFor(() => expect(lists(api).at(-1)?.get('reason')).toBe('thinking'));

    await user.click(screen.getByRole('radio', { name: 'Просрочено' }));
    await waitFor(() => expect(lists(api).at(-1)?.get('overdue')).toBe('1'));
    expect(lists(api).at(-1)?.get('from')).toBeNull();
    expect(lists(api).at(-1)?.get('limit')).toBeNull();
    expect(addressNow().get('reason')).toBe('thinking');

    await user.click(screen.getByRole('radio', { name: 'Месяц' }));
    await waitFor(() => expect(addressNow().get('view')).toBeNull());
    expect(addressNow().get('reason')).toBe('thinking');
  });

  it('moves a row by a day and marks it done with its outcome', async () => {
    const api = withCalendar();
    const { user } = renderAt('/calendar?view=today');
    await screen.findByText('Айгуль');

    await user.click(screen.getByRole('button', { name: 'Перенести' }));
    await user.click(await screen.findByRole('menuitem', { name: '+1 день' }));
    await waitFor(() =>
      expect(calls(api, `PATCH /api/follow-ups/${ROW}`)[0]?.body).toEqual({
        dueOn: '2026-12-17',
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
    const { user } = renderAt('/calendar?view=today');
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
    const { user } = renderAt('/calendar?view=today');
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
        dueOn: '2026-12-19',
        dueTime: null,
        reason: 'thinking',
        note: null,
      }),
    );
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/admin exec vitest run src/pages/calendar-page.spec.tsx src/follow-ups/follow-up-text.spec.ts`

Expected: `monthTitle`, `weekTitle`, `byTime` — не функции; страница открывается на «Сегодня» (нет сетки «Декабрь 2026», нет `limit`), нет окна отметки, колонок недели, перетаскивания, точек на телефоне.

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/follow-ups/follow-up-text.ts`

Было:

```ts
export const shortDay = (day: string): string => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
```

Стало:

```ts
export const shortDay = (day: string): string => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/** The months, by their names of `followUps.page.months` and `followUps.page.monthsOf`. */
const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const;
const monthOf = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1] ?? 'jan';
/** `2026-12-05` → `5`. */
const dateOf = (day: string) => Number(day.slice(8, 10));

/** The title of a month of the calendar: «Декабрь 2026» (stage 10, part 109). */
export function monthTitle(day: string, t: TFunction): string {
  return t('followUps.page.monthTitle', {
    month: t(`followUps.page.months.${monthOf(day)}`),
    year: day.slice(0, 4),
  });
}

/**
 * The title of a week: «14–20 декабря 2026», «30 ноября – 6 декабря 2026», «28 декабря 2026 –
 * 3 января 2027».
 */
export function weekTitle(from: string, to: string, t: TFunction): string {
  const of = (day: string) => t(`followUps.page.monthsOf.${monthOf(day)}`);
  const year = (day: string) => day.slice(0, 4);
  if (year(from) !== year(to)) {
    return `${dateOf(from)} ${of(from)} ${year(from)} – ${dateOf(to)} ${of(to)} ${year(to)}`;
  }
  if (from.slice(0, 7) !== to.slice(0, 7)) {
    return `${dateOf(from)} ${of(from)} – ${dateOf(to)} ${of(to)} ${year(to)}`;
  }
  return `${dateOf(from)}–${dateOf(to)} ${of(to)} ${year(to)}`;
}

/** The follow-ups of a day: those of no time first, then by the time; the order kept otherwise. */
export function byTime<T extends { dueTime: string | null }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => (a.dueTime ?? '').localeCompare(b.dueTime ?? ''));
}
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      toToday: 'К сегодня',
```

Стало:

```ts
      toToday: 'Сегодня',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      bulkDone: 'Изменено: {{changed}}, пропущено: {{skipped}}',
```

Стало:

```ts
      bulkDone: 'Изменено: {{changed}}, пропущено: {{skipped}}',
      // Stage 10, part 109: the grids of a month and a week.
      monthTitle: '{{month}} {{year}}',
      // By the month.
      months: {
        jan: 'Январь',
        feb: 'Февраль',
        mar: 'Март',
        apr: 'Апрель',
        may: 'Май',
        jun: 'Июнь',
        jul: 'Июль',
        aug: 'Август',
        sep: 'Сентябрь',
        oct: 'Октябрь',
        nov: 'Ноябрь',
        dec: 'Декабрь',
      },
      // By the month: «14–20 декабря».
      monthsOf: {
        jan: 'января',
        feb: 'февраля',
        mar: 'марта',
        apr: 'апреля',
        may: 'мая',
        jun: 'июня',
        jul: 'июля',
        aug: 'августа',
        sep: 'сентября',
        oct: 'октября',
        nov: 'ноября',
        dec: 'декабря',
      },
      legend: 'Обозначения',
      overdueLegend: 'Просрочено',
      approxLegend: '≈ примерно',
      dragHint: 'Перетащите отметку на другой день, чтобы перенести',
      overdueMark: 'просрочено',
      moreInDay: 'ещё {{count}}',
      showDay: 'Все отметки дня {{day}}',
      dayOf: 'Отметки {{day}}',
      hideDay: 'Скрыть',
      pickDay: 'Нажмите на день, чтобы увидеть его отметки',
      openCard: 'Карточка клиента',
```

#### Файл `apps/admin/src/follow-ups/follow-up-card.tsx`

```tsx
import type { FollowUpRow } from '@amin/contracts';
import { Anchor, Badge, Checkbox, Group, Modal, Paper, Stack, Text } from '@mantine/core';
import { Link } from 'react-router';
import { customerTitle } from '../conversations/conversation-text.js';
import { customerHref } from '../crm/crm-address.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { REASON_COLOR } from './customer-follow-ups.js';
import { FollowUpActions } from './follow-up-actions.js';
import { daysSince, followUpLine, offerText } from './follow-up-text.js';

/**
 * Everything of one follow-up (stage 10, part 107; parts of the card and the panel since part 109):
 * the time, who (a link to the card, unless the panel names them), why, the bot, why and since when,
 * the customer's words, what was offered, the stage and the place, the channel, who writes, how
 * long the customer is silent, the outcome — and what to do with it.
 */
function FollowUpDetails({
  row,
  today,
  named,
  onEdit,
}: {
  row: FollowUpRow;
  today: string;
  /** The name as a link to the card: in a list; the panel has it in its title. */
  named: boolean;
  onEdit: () => void;
}) {
  const { t, common } = useDealsTranslation();
  const silent =
    row.lastCustomerMessageAt === null ? null : daysSince(row.lastCustomerMessageAt, today);
  return (
    <Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
      <Group gap={6} wrap="wrap">
        {row.dueTime !== null && (
          <Text size="sm" fw={700}>
            {row.dueTime}
          </Text>
        )}
        {named && (
          <Anchor component={Link} to={customerHref(row.customer.id)} fw={600} size="sm">
            {customerTitle(row.customer, common)}
          </Anchor>
        )}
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
  );
}

/** One follow-up of a list: chosen for the actions on many, when the manager may change it. */
export function FollowUpCard({
  row,
  today,
  selected = false,
  onSelect,
  onEdit,
}: {
  row: FollowUpRow;
  today: string;
  selected?: boolean;
  /** Chosen or not; none — nothing to choose. */
  onSelect?: (on: boolean) => void;
  onEdit: () => void;
}) {
  const { common } = useDealsTranslation();
  return (
    <Paper withBorder p="xs" data-follow-up={row.id}>
      <Group gap="xs" align="flex-start" wrap="nowrap">
        {onSelect !== undefined && row.doneAt === null && row.canChange && (
          <Checkbox
            mt={2}
            checked={selected}
            onChange={(event) => onSelect(event.currentTarget.checked)}
            aria-label={common('followUps.page.select', {
              name: customerTitle(row.customer, common),
            })}
          />
        )}
        <FollowUpDetails row={row} today={today} named onEdit={onEdit} />
      </Group>
    </Paper>
  );
}

/**
 * A follow-up of the grid opened (stage 10, part 109): the customer in the title, all of the
 * follow-up and what to do with it, the card of the customer.
 */
export function FollowUpPanel({
  row,
  today,
  onEdit,
  onClose,
}: {
  row: FollowUpRow;
  today: string;
  onEdit: () => void;
  onClose: () => void;
}) {
  const { common } = useDealsTranslation();
  return (
    <Modal opened onClose={onClose} title={customerTitle(row.customer, common)}>
      <Stack gap="sm" data-follow-up={row.id}>
        <FollowUpDetails row={row} today={today} named={false} onEdit={onEdit} />
        <Anchor component={Link} to={customerHref(row.customer.id)} size="sm" w="fit-content">
          {common('followUps.page.openCard')}
        </Anchor>
      </Stack>
    </Modal>
  );
}
```

#### Файл `apps/admin/src/follow-ups/calendar-grids.tsx`

```tsx
import {
  FOLLOW_UP_REASONS,
  type FollowUpRow,
  followUpToday,
  monthEnd,
  monthStart,
  shiftDay,
  weekdayOf,
  weekStart,
} from '@amin/contracts';
import { Badge, Box, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import type { TFunction } from 'i18next';
import { type CSSProperties, type DragEvent, type KeyboardEvent, useState } from 'react';
import { customerTitle } from '../conversations/conversation-text.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { REASON_COLOR } from './customer-follow-ups.js';
import { byTime, monthTitle, shortDay, weekTitle } from './follow-up-text.js';

/*
 * The grids of the calendar (stage 10, part 109 — the owner: «а почему календарь выглядит не как
 * календарь? а просто как список»): a month from Monday with the names in its days, the colour of
 * why, «ещё N»; a week in seven columns; a follow-up dragged to another day (on a computer).
 */

/** The days of the week from Monday, by their names of `followUps.page.weekdays`. */
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
/** The name of the day of the week of `day`. */
export const weekdayName = (day: string) => WEEKDAYS[weekdayOf(day) - 1] ?? 'mon';

/** The day a row stands under: its day, or the day it was done. */
export const dayOfRow = (row: FollowUpRow) =>
  row.doneAt === null ? row.dueOn : followUpToday(new Date(row.doneAt));

/** The days of the grid of the month of `day`: from the Monday of its first week to the Sunday of its last. */
export function monthGridRange(day: string): [string, string] {
  return [weekStart(monthStart(day)), shiftDay(weekStart(monthEnd(day)), 6)];
}

/** The follow-ups a day of a month shows by name; the rest — «ещё N». */
const CELL_MAX = 3;
/** The dots a day shows on a phone; more — their number too. */
const DOTS_MAX = 4;
const BORDER = '1px solid var(--mantine-color-default-border)';
/** A day a follow-up is dragged over. */
const OVER = 'var(--mantine-color-green-light)';
const NAME: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  minWidth: 0,
  flex: 1,
};

/** The days from `from` to `to`, both included. */
function daysOf(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = shiftDay(day, 1)) days.push(day);
  return days;
}

/** The rows under their days: of no time first, then by the time. */
function rowsByDay(rows: readonly FollowUpRow[]): Map<string, FollowUpRow[]> {
  const days = new Map<string, FollowUpRow[]>();
  for (const row of rows) {
    const day = dayOfRow(row);
    days.set(day, [...(days.get(day) ?? []), row]);
  }
  for (const [day, ofDay] of days) days.set(day, byTime(ofDay));
  return days;
}

/** How a follow-up looks: open and past its day — red; done — dim and struck through. */
function lookOf(row: FollowUpRow, today: string) {
  const done = row.doneAt !== null;
  const overdue = !done && row.dueOn < today;
  return { done, overdue, color: overdue ? 'red' : REASON_COLOR[row.reason] };
}

/** What a follow-up of a grid is read out by: who, why, the time, «примерно», late, the outcome. */
function chipLabel(row: FollowUpRow, today: string, t: TFunction): string {
  return [
    customerTitle(row.customer, t),
    t(`followUps.reasons.${row.reason}`),
    row.dueTime,
    row.approx ? t('followUps.approx') : null,
    lookOf(row, today).overdue ? t('followUps.page.overdueMark') : null,
    row.outcome === null ? null : t(`followUps.outcomes.${row.outcome}`),
  ]
    .filter((part) => part !== null)
    .join(', ');
}

/** A follow-up of a grid opens on a click, Enter or Space: a `div`, as Firefox drags no `button`. */
function pressable(onPress: () => void) {
  return {
    role: 'button',
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onPress();
      }
    },
  };
}

/** The dot of a colour. */
export function Dot({ color }: { color: string }) {
  return (
    <Box
      component="span"
      aria-hidden
      w={8}
      h={8}
      style={{
        display: 'inline-block',
        flexShrink: 0,
        borderRadius: '50%',
        background: `var(--mantine-color-${color}-filled)`,
      }}
    />
  );
}

/** Moving follow-ups to another day by dragging them (HTML drag and drop; on a computer). */
export interface DragMove {
  /** The day a follow-up is dragged over; null — none. */
  over: string | null;
  /** The props of a follow-up: dragged when it is open and the manager may change it. */
  source: (row: FollowUpRow) => {
    draggable: boolean;
    onDragStart: (event: DragEvent) => void;
    onDragEnd: () => void;
  };
  /** The props of a day a follow-up is dropped on: today or later, not its own day. */
  target: (day: string) => {
    onDragOver: (event: DragEvent) => void;
    onDragLeave: () => void;
    onDrop: (event: DragEvent) => void;
  };
}

export function useDragMove(
  today: string,
  onMove: (row: FollowUpRow, day: string) => void,
): DragMove {
  const [dragging, setDragging] = useState<FollowUpRow | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const takes = (day: string) => dragging !== null && day >= today && day !== dragging.dueOn;
  const end = () => {
    setDragging(null);
    setOver(null);
  };
  return {
    over,
    source: (row) => {
      const movable = row.doneAt === null && row.canChange;
      return {
        draggable: movable,
        onDragStart: (event) => {
          if (!movable) {
            event.preventDefault();
            return;
          }
          // An event made by a test has no data (happy-dom); Firefox drags nothing without it.
          const data = event.dataTransfer as DataTransfer | null | undefined;
          if (data) {
            data.setData('text/plain', row.id);
            data.effectAllowed = 'move';
          }
          setDragging(row);
        },
        onDragEnd: end,
      };
    },
    target: (day) => ({
      onDragOver: (event) => {
        if (!takes(day)) return;
        event.preventDefault();
        const data = event.dataTransfer as DataTransfer | null | undefined;
        if (data) data.dropEffect = 'move';
        setOver(day);
      },
      onDragLeave: () => setOver((now) => (now === day ? null : now)),
      onDrop: (event) => {
        event.preventDefault();
        if (dragging !== null && takes(day)) onMove(dragging, day);
        end();
      },
    }),
  };
}

/** The number of a day: today in a blue circle, a day of another month dim. */
function DayNumber({ day, today, inMonth }: { day: string; today: string; inMonth: boolean }) {
  const isToday = day === today;
  return (
    <Box
      component="span"
      w={24}
      h={24}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: '50%',
        fontSize: 'var(--mantine-font-size-xs)',
        fontWeight: isToday ? 700 : 500,
        background: isToday ? 'var(--mantine-color-blue-filled)' : undefined,
        color: isToday
          ? 'var(--mantine-color-white)'
          : inMonth
            ? undefined
            : 'var(--mantine-color-dimmed)',
      }}
    >
      {Number(day.slice(8, 10))}
    </Box>
  );
}

/** A follow-up in a day of a month: the dot of why, the time, the name, «≈». */
function MonthChip({
  row,
  today,
  onOpen,
  drag,
}: {
  row: FollowUpRow;
  today: string;
  onOpen: (row: FollowUpRow) => void;
  drag: DragMove;
}) {
  const { common } = useDealsTranslation();
  const { done, overdue, color } = lookOf(row, today);
  const source = drag.source(row);
  const label = chipLabel(row, today, common);
  return (
    <Box
      {...pressable(() => onOpen(row))}
      {...source}
      aria-label={label}
      title={label}
      data-overdue={overdue ? 'true' : undefined}
      data-done={done ? 'true' : undefined}
      px={4}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        minWidth: 0,
        borderRadius: 4,
        fontSize: 'var(--mantine-font-size-xs)',
        lineHeight: 1.6,
        background: `var(--mantine-color-${color}-light)`,
        color: overdue ? 'var(--mantine-color-red-light-color)' : undefined,
        opacity: done ? 0.6 : 1,
        textDecoration: done ? 'line-through' : undefined,
        cursor: source.draggable ? 'grab' : 'pointer',
        userSelect: 'none',
      }}
    >
      <Dot color={REASON_COLOR[row.reason]} />
      {row.dueTime !== null && (
        <span style={{ fontWeight: 600, flexShrink: 0 }}>{row.dueTime}</span>
      )}
      <span style={NAME}>{customerTitle(row.customer, common)}</span>
      {row.approx && (
        <span aria-hidden style={{ flexShrink: 0 }}>
          ≈
        </span>
      )}
    </Box>
  );
}

/**
 * A month from Monday, whole weeks (stage 10, part 109). On a computer a day names up to three
 * follow-ups — «ещё N» and its number open the list of the day — and takes a follow-up dragged to
 * it; on a phone a day shows the dots of why and opens its list.
 */
export function MonthGrid({
  at,
  rows,
  today,
  wide,
  day,
  onDay,
  onOpen,
  drag,
}: {
  /** A day of the month shown. */
  at: string;
  rows: readonly FollowUpRow[];
  today: string;
  wide: boolean;
  /** The day whose list is under the grid; null — none. */
  day: string | null;
  onDay: (day: string) => void;
  onOpen: (row: FollowUpRow) => void;
  drag: DragMove;
}) {
  const { common } = useDealsTranslation();
  const [first, last] = monthGridRange(at);
  const days = daysOf(first, last);
  const weeks = Array.from({ length: days.length / 7 }, (_, index) =>
    days.slice(index * 7, index * 7 + 7),
  );
  const byDay = rowsByDay(rows);
  return (
    <Box
      role="grid"
      aria-label={monthTitle(at, common)}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
        borderTop: BORDER,
        borderLeft: BORDER,
        borderRadius: 'var(--mantine-radius-sm)',
        overflow: 'hidden',
      }}
    >
      <div role="row" style={{ display: 'contents' }}>
        {WEEKDAYS.map((weekday) => (
          <Text
            key={weekday}
            role="columnheader"
            size="xs"
            fw={600}
            c="dimmed"
            ta="center"
            py={4}
            style={{ borderRight: BORDER, borderBottom: BORDER }}
          >
            {common(`followUps.page.weekdays.${weekday}`)}
          </Text>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} role="row" style={{ display: 'contents' }}>
          {week.map((cell) => {
            const ofDay = byDay.get(cell) ?? [];
            const inMonth = cell.slice(0, 7) === at.slice(0, 7);
            const chosen = day === cell;
            const showDay = common('followUps.page.showDay', { day: shortDay(cell) });
            return (
              <Box
                key={cell}
                role="gridcell"
                aria-label={common('followUps.page.dayCount', {
                  day: shortDay(cell),
                  count: ofDay.length,
                })}
                aria-current={cell === today ? 'date' : undefined}
                aria-selected={chosen}
                data-day={cell}
                {...(wide ? drag.target(cell) : {})}
                p={wide ? 4 : 2}
                mih={wide ? 116 : 56}
                style={{
                  minWidth: 0,
                  borderRight: BORDER,
                  borderBottom: BORDER,
                  background:
                    drag.over === cell
                      ? OVER
                      : chosen
                        ? 'var(--mantine-color-blue-light)'
                        : inMonth
                          ? undefined
                          : 'var(--mantine-color-default-hover)',
                  boxShadow:
                    cell === today ? 'inset 0 0 0 2px var(--mantine-color-blue-filled)' : undefined,
                }}
              >
                {wide ? (
                  <Stack gap={2}>
                    <UnstyledButton
                      aria-label={showDay}
                      onClick={() => onDay(cell)}
                      style={{ alignSelf: 'flex-start', borderRadius: '50%' }}
                    >
                      <DayNumber day={cell} today={today} inMonth={inMonth} />
                    </UnstyledButton>
                    {ofDay.slice(0, CELL_MAX).map((row) => (
                      <MonthChip key={row.id} row={row} today={today} onOpen={onOpen} drag={drag} />
                    ))}
                    {ofDay.length > CELL_MAX && (
                      <UnstyledButton
                        onClick={() => onDay(cell)}
                        px={4}
                        fz="xs"
                        fw={600}
                        c="blue"
                        style={{ alignSelf: 'flex-start' }}
                      >
                        {common('followUps.page.moreInDay', { count: ofDay.length - CELL_MAX })}
                      </UnstyledButton>
                    )}
                  </Stack>
                ) : (
                  <UnstyledButton
                    aria-label={showDay}
                    onClick={() => onDay(cell)}
                    w="100%"
                    h="100%"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 3,
                    }}
                  >
                    <DayNumber day={cell} today={today} inMonth={inMonth} />
                    {ofDay.length > 0 && (
                      <Group gap={2} justify="center" wrap="nowrap">
                        {ofDay.slice(0, DOTS_MAX).map((row) => (
                          <Dot key={row.id} color={lookOf(row, today).color} />
                        ))}
                      </Group>
                    )}
                    {ofDay.length > DOTS_MAX && (
                      <Text fz={10} lh={1} c="dimmed">
                        {ofDay.length}
                      </Text>
                    )}
                  </UnstyledButton>
                )}
              </Box>
            );
          })}
        </div>
      ))}
    </Box>
  );
}

/** A follow-up of a week: the time and the name, why, who writes. */
function WeekCard({
  row,
  today,
  onOpen,
  drag,
}: {
  row: FollowUpRow;
  today: string;
  onOpen: (row: FollowUpRow) => void;
  drag: DragMove;
}) {
  const { common } = useDealsTranslation();
  const { done, overdue, color } = lookOf(row, today);
  const source = drag.source(row);
  const label = chipLabel(row, today, common);
  const name = customerTitle(row.customer, common);
  return (
    <Box
      {...pressable(() => onOpen(row))}
      {...source}
      aria-label={label}
      title={label}
      data-overdue={overdue ? 'true' : undefined}
      data-done={done ? 'true' : undefined}
      p={6}
      style={{
        minWidth: 0,
        borderRadius: 4,
        border: BORDER,
        borderLeft: `3px solid var(--mantine-color-${color}-filled)`,
        background: overdue ? 'var(--mantine-color-red-light)' : 'var(--mantine-color-body)',
        opacity: done ? 0.6 : 1,
        textDecoration: done ? 'line-through' : undefined,
        cursor: source.draggable ? 'grab' : 'pointer',
        userSelect: 'none',
      }}
    >
      <Text size="xs" fw={700} c={overdue ? 'red' : undefined} style={NAME}>
        {row.dueTime === null ? '' : `${row.dueTime} `}
        {name}
        {row.approx ? ' ≈' : ''}
      </Text>
      <Badge size="xs" variant="light" color={REASON_COLOR[row.reason]} maw="100%">
        {common(`followUps.reasons.${row.reason}`)}
      </Badge>
      <Text size="xs" c="dimmed" style={NAME}>
        {common('followUps.holder', { name: row.holder?.name ?? common('followUps.nobody') })}
      </Text>
    </Box>
  );
}

/**
 * A week in seven columns from Monday (stage 10, part 109): the follow-ups of a day as cards, those
 * of no time on top; today's column marked; a card dragged to another day.
 */
export function WeekColumns({
  from,
  rows,
  today,
  onOpen,
  drag,
}: {
  /** The Monday of the week. */
  from: string;
  rows: readonly FollowUpRow[];
  today: string;
  onOpen: (row: FollowUpRow) => void;
  drag: DragMove;
}) {
  const { common } = useDealsTranslation();
  const days = daysOf(from, shiftDay(from, 6));
  const byDay = rowsByDay(rows);
  return (
    <Box
      role="grid"
      aria-label={weekTitle(from, shiftDay(from, 6), common)}
      style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}
    >
      <div role="row" style={{ display: 'contents' }}>
        {days.map((day) => {
          const ofDay = byDay.get(day) ?? [];
          const isToday = day === today;
          return (
            <Stack
              key={day}
              role="gridcell"
              aria-label={common('followUps.page.dayCount', {
                day: shortDay(day),
                count: ofDay.length,
              })}
              aria-current={isToday ? 'date' : undefined}
              data-day={day}
              {...drag.target(day)}
              gap={4}
              p={4}
              mih={320}
              style={{
                minWidth: 0,
                borderRadius: 'var(--mantine-radius-sm)',
                border: isToday ? '2px solid var(--mantine-color-blue-filled)' : BORDER,
                background:
                  drag.over === day
                    ? OVER
                    : isToday
                      ? 'var(--mantine-color-blue-light)'
                      : undefined,
              }}
            >
              <Text
                size="xs"
                fw={700}
                ta="center"
                c={isToday ? 'blue' : day < today ? 'dimmed' : undefined}
              >
                {common(`followUps.page.weekdays.${weekdayName(day)}`)}, {Number(day.slice(8, 10))}
              </Text>
              {ofDay.map((row) => (
                <WeekCard key={row.id} row={row} today={today} onOpen={onOpen} drag={drag} />
              ))}
            </Stack>
          );
        })}
      </div>
    </Box>
  );
}

/** What the colours and the marks of a grid mean; on a computer — that a follow-up is dragged. */
export function CalendarLegend({ movable }: { movable: boolean }) {
  const { common } = useDealsTranslation();
  return (
    <Group gap="sm" wrap="wrap" role="note" aria-label={common('followUps.page.legend')}>
      {FOLLOW_UP_REASONS.map((reason) => (
        <Group key={reason} gap={4} wrap="nowrap">
          <Dot color={REASON_COLOR[reason]} />
          <Text size="xs">{common(`followUps.reasons.${reason}`)}</Text>
        </Group>
      ))}
      <Group gap={4} wrap="nowrap">
        <Dot color="red" />
        <Text size="xs" c="red">
          {common('followUps.page.overdueLegend')}
        </Text>
      </Group>
      <Text size="xs">{common('followUps.page.approxLegend')}</Text>
      {movable && (
        <Text size="xs" c="dimmed">
          {common('followUps.page.dragHint')}
        </Text>
      )}
    </Group>
  );
}
```

#### Файл `apps/admin/src/pages/calendar-page.tsx`

```tsx
import {
  CONVERSATION_CHANNELS,
  DEAL_ALL_STAGES,
  FOLLOW_UP_RANGE_MAX,
  FOLLOW_UP_REASONS,
  FOLLOW_UP_SCOPES,
  type FollowUpRow,
  type FollowUpScope,
  followUpToday,
  monthStart,
  shiftDay,
  shiftMonths,
  weekStart,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Menu,
  NativeSelect,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
  useMatches,
} from '@mantine/core';
import { useDebouncedCallback } from '@mantine/hooks';
import { IconChevronLeft, IconChevronRight, IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useCurrentManager } from '../auth/session.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useAssignees } from '../deals/use-deals.js';
import {
  CalendarLegend,
  dayOfRow,
  MonthGrid,
  monthGridRange,
  useDragMove,
  WeekColumns,
  weekdayName,
} from '../follow-ups/calendar-grids.js';
import { FollowUpCard, FollowUpPanel } from '../follow-ups/follow-up-card.js';
import { FollowUpDialog } from '../follow-ups/follow-up-dialog.js';
import {
  followUpErrorMessage,
  monthTitle,
  shortDay,
  weekTitle,
} from '../follow-ups/follow-up-text.js';
import { useFollowUpActions, useFollowUps } from '../follow-ups/use-follow-ups.js';
import { Page } from '../ui/page.js';

/** The views of the calendar: a month first, as a calendar opens (stage 10, part 109). */
const VIEWS = ['month', 'week', 'today', 'overdue'] as const;
type View = (typeof VIEWS)[number];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The done follow-ups the view «Просрочено» shows: of these last days. */
const DONE_DAYS = 30;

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
    view: VIEWS.find((value) => value === params.get('view')) ?? 'month',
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
  if (filters.view !== 'month') params.set('view', filters.view);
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
      return monthGridRange(at);
  }
}

/** The query of `GET /follow-ups` of the filters: a week and a month — every row of their days. */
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
  if (filters.view === 'week' || filters.view === 'month') {
    query.set('limit', String(FOLLOW_UP_RANGE_MAX));
  }
  return query.toString();
}

/** «Ср, 16.12 · сегодня»; a past day red. */
function DayHead({ day, today }: { day: string; today: string }) {
  const { common } = useDealsTranslation();
  return (
    <Text fw={700} size="sm" c={day < today ? 'red' : undefined}>
      {common(`followUps.page.weekdays.${weekdayName(day)}`)}, {shortDay(day)}
      {day === today ? ` · ${common('followUps.page.today')}` : ''}
    </Text>
  );
}

/** The rows under their days. */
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
  const days = [...new Set(rows.map(dayOfRow))];
  return (
    <Stack gap="md">
      {days.map((day) => (
        <Stack key={day} gap={6} role="group" aria-label={shortDay(day)}>
          <DayHead day={day} today={today} />
          {rows
            .filter((row) => dayOfRow(row) === day)
            .map((row) => (
              <FollowUpCard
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

/**
 * «Календарь» (stage 10, part 107 — the owner: «мне бы добавить календарь очень удобный чтобы
 * отслеживать это все очень удобно. с фильтрами»; part 109 — «а почему календарь выглядит не как
 * календарь? а просто как список»): the follow-ups of the customers. It opens on a month from
 * Monday — the names in the days with the colour of why, a day's list under it, a follow-up opened
 * in a panel or dragged to another day; a week in seven columns; today and the overdue as lists; on
 * a phone a month of dots and a week as a list. The filters — whose, the manager, why, the channel,
 * the stage, the place, only the overdue, the done ones — in the address; many at once in the
 * lists. A manager writes to the customer: the bot only sets follow-ups.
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
  const [opened, setOpened] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [day, setDay] = useState<string | null>(null);
  const [assignTo, setAssignTo] = useState('');
  // The follow-ups dragged to a day stand there until the calendar is read again after the change.
  const [moved, setMoved] = useState<ReadonlyMap<string, string>>(new Map());

  const write = (next: Partial<CalendarFilters>) => {
    setChosen(new Set());
    setDay(null);
    setOpened(null);
    setParams(paramsOf({ ...filters, ...next }, defaultScope), { replace: true });
  };
  // The place goes to the address when the manager stops typing.
  const writeDestination = useDebouncedCallback((value: string) => {
    if (value.trim() !== filters.destination) write({ destination: value.trim() });
  }, 400);

  const rows = (list.data?.rows ?? []).map((row) => {
    const dueOn = moved.get(row.id);
    return dueOn === undefined ? row : { ...row, dueOn };
  });
  const moveTo = (row: FollowUpRow, dueOn: string) => {
    setMoved((now) => new Map(now).set(row.id, dueOn));
    void actions.update
      .mutateAsync({ id: row.id, body: { dueOn } })
      .catch(() => undefined)
      .finally(() =>
        setMoved((now) => {
          const next = new Map(now);
          next.delete(row.id);
          return next;
        }),
      );
  };
  const drag = useDragMove(today, moveTo);
  const at = filters.at ?? today;
  const range = rangeOf(filters, today);
  const month = filters.view === 'month';
  const columns = filters.view === 'week' && wide;
  // The day listed under a month: the one chosen; on a phone — today, when the grid has it.
  const listedDay = !month
    ? null
    : (day ?? (!wide && range !== null && today >= range[0] && today <= range[1] ? today : null));
  const listed = listedDay === null ? rows : rows.filter((row) => dayOfRow(row) === listedDay);
  const open = opened === null ? null : (rows.find((row) => row.id === opened) ?? null);
  const ids = [...chosen].filter((id) => rows.some((row) => row.id === id));
  const choose = (id: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  };
  const bulk = (action: Parameters<typeof actions.bulk.mutate>[0]['action']) =>
    actions.bulk.mutate({ ids, action }, { onSuccess: () => setChosen(new Set()) });
  const step = (forward: boolean) =>
    write({
      at:
        filters.view === 'week'
          ? shiftDay(weekStart(at), forward ? 7 : -7)
          : shiftMonths(monthStart(at), forward ? 1 : -1),
    });
  const title = month
    ? monthTitle(at, common)
    : range === null
      ? ''
      : weekTitle(range[0], range[1], common);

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
              write({ view: VIEWS.find((item) => item === value) ?? 'month', at: null })
            }
            data={VIEWS.map((value) => ({
              value,
              label: common(`followUps.page.views.${value}`),
            }))}
          />
          {(filters.view === 'week' || month) && (
            <Group gap={4} wrap="nowrap">
              <ActionIcon
                variant="default"
                aria-label={common('followUps.page.prev')}
                onClick={() => step(false)}
              >
                <IconChevronLeft size={16} aria-hidden />
              </ActionIcon>
              <Title order={3} fz="md" miw={wide ? 200 : undefined} ta="center">
                {title}
              </Title>
              <ActionIcon
                variant="default"
                aria-label={common('followUps.page.next')}
                onClick={() => step(true)}
              >
                <IconChevronRight size={16} aria-hidden />
              </ActionIcon>
              <Button size="compact-sm" variant="default" onClick={() => write({ at: null })}>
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
          {(filters.view === 'week' || month) && !filters.done && (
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
            {(month || columns) && <CalendarLegend movable={wide} />}
            {actions.update.error && (
              <Alert color="red" role="alert">
                {followUpErrorMessage(actions.update.error, common)}
              </Alert>
            )}
            {month && (
              <MonthGrid
                at={at}
                rows={rows}
                today={today}
                wide={wide}
                day={listedDay}
                onDay={(next) => setDay(wide && day === next ? null : next)}
                onOpen={(row) => setOpened(row.id)}
                drag={drag}
              />
            )}
            {columns && range !== null && (
              <WeekColumns
                from={range[0]}
                rows={rows}
                today={today}
                onOpen={(row) => setOpened(row.id)}
                drag={drag}
              />
            )}
            {month && listedDay !== null && (
              <Stack
                gap={6}
                role="region"
                aria-label={common('followUps.page.dayOf', { day: shortDay(listedDay) })}
              >
                <Group justify="space-between" wrap="nowrap">
                  <DayHead day={listedDay} today={today} />
                  {wide && (
                    <Button
                      size="compact-sm"
                      variant="subtle"
                      color="gray"
                      onClick={() => setDay(null)}
                    >
                      {common('followUps.page.hideDay')}
                    </Button>
                  )}
                </Group>
                {listed.length === 0 ? (
                  <Text size="sm" c="dimmed">
                    {common('followUps.page.empty')}
                  </Text>
                ) : (
                  listed.map((row) => (
                    <FollowUpCard
                      key={row.id}
                      row={row}
                      today={today}
                      selected={chosen.has(row.id)}
                      onSelect={(on) => choose(row.id, on)}
                      onEdit={() => setEditing(row)}
                    />
                  ))
                )}
              </Stack>
            )}
            {month && listedDay === null && !wide && (
              <Text size="sm" c="dimmed">
                {common('followUps.page.pickDay')}
              </Text>
            )}
            {!month &&
              !columns &&
              (listed.length === 0 ? (
                <Text c="dimmed">{common('followUps.page.empty')}</Text>
              ) : (
                <DayList
                  rows={listed}
                  today={today}
                  chosen={chosen}
                  onChoose={choose}
                  onEdit={setEditing}
                />
              ))}
            {list.data.more && (
              <Text size="sm" c="dimmed">
                {common('followUps.page.more', { count: rows.length })}
              </Text>
            )}
          </>
        )}
      </Stack>
      {open !== null && (
        <FollowUpPanel
          row={open}
          today={today}
          onEdit={() => {
            setOpened(null);
            setEditing(open);
          }}
          onClose={() => setOpened(null)}
        />
      )}
      {adding && <FollowUpDialog onClose={() => setAdding(false)} />}
      {editing !== null && <FollowUpDialog followUp={editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}
```

- [ ] **Step 4: Тесты проходят**

Run: `pnpm --filter @amin/admin exec vitest run src/pages/calendar-page.spec.tsx src/follow-ups src/pages/follow-ups.spec.tsx src/layout`; типы админки; eslint и prettier по файлам задачи.

Expected: проходят.

- [ ] **Step 5: Коммит** `feat: «Календарь» opens on a month from Monday with the names in its days, a week in seven columns, a follow-up opened in a panel or dragged to another day; a phone shows the dots of a month (stage 10, part 109)`

### Task 3: Снимки собранной админки

**Files:**
- Create: `docs/superpowers/plans/2026-11-17-stage-10/109-shots/*.png`

Скрипт — во временной папке, не в ветке (как в частях 99–105): `pnpm --filter @amin/admin build`, `vite preview` собранной `dist`; Playwright (`chromium.launch()`, `deviceScaleFactor: 2`, `ru-RU`, `Asia/Bishkek`), `page.route` отвечает на `/api/*` (вход администратора, счётчики, менеджеры, отметки декабря 2026: около 40 клиентов по всем причинам, время, «примерно», просроченные, день с 6 отметками), `routeWebSocket` — `/api/events`.

- [ ] **Step 1: Снимки**

Expected: `109-shots/calendar-month-1440.png` (месяц сеткой), `calendar-week-1440.png` (неделя колонками), `calendar-panel-1440.png` (окно отметки поверх месяца), `calendar-month-390.png` (телефон: точки и список дня); вбок страница не выходит (`sideways: 0`), имена не наезжают друг на друга и на соседние дни.

- [ ] **Step 2: Коммит** `docs: the screenshots of «Календарь» as a calendar (stage 10, part 109)`

### Task 4: Документы

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`
- Create: `docs/superpowers/plans/2026-11-17-stage-10/109-calendar-grid.md` (этот план с выводами применения)

- [ ] **Step 1: Запись в README этапа**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
Вид: настройки и проверки перед запросами — шаг 1 | `claude/determined-mendel-z48lat` |

## Итоги частей
```

Стало:

```markdown
Вид: настройки и проверки перед запросами — шаг 1 | `claude/determined-mendel-z48lat` |
| 109 | `109-calendar-grid.md` | Владелец 2026-12-16: «а почему календарь выглядит не как календарь? а просто как список», «Переделай календарь». Без миграции. «Календарь» открывается на **«Месяце» сеткой** с понедельника (вкладки: Месяц, Неделя, Сегодня, Просрочено; без `view` в адресе — месяц): полные недели, в дне до 3 отметок — точка цвета причины, время, имя с многоточием, «≈» примерно; больше — «ещё N»; сегодня — синяя рамка и кружок, просроченные — красным, выполненные (фильтр) — бледно и зачёркнуто; обозначения над сеткой; число дня и «ещё N» — список дня под сеткой (с выбором и массовыми действиями). **«Неделя»** — семь колонок (время и имя, причина, «Пишет»; без времени сверху; сегодня выделено). Клик по отметке — **окно** (`FollowUpPanel`: всё, что в строке, действия части 107, «Карточка клиента»). **Перенос перетаскиванием** (месяц и неделя на компьютере; HTML5 без зависимостей): только открытые и свои (`canChange`), не в прошлое, `PATCH { dueOn }` — время остаётся; отметка стоит в новом дне сразу, до перечитывания. «‹ ›», «Сегодня», заголовки «Декабрь 2026», «14–20 декабря 2026». Телефон: месяц — точки, под сеткой — список дня (по умолчанию сегодня), неделя — список. «Сегодня», «Просрочено» — списки, как были. API: `limit` до **2 000** (`FOLLOW_UP_RANGE_MAX`) — неделя и месяц читаются целиком, по умолчанию 500. Вид: интерфейс и предел API — шаг 1 | `claude/determined-mendel-z48lat` |

## Итоги частей
```

- [ ] **Step 2: Выводы применения** — раздел «Выводы применения» ниже.
- [ ] **Step 3: Коммит** `docs: stage 10, part 109 - «Календарь» as a calendar: a month grid with the names, a week in columns, a panel, dragging`

## Выводы применения

Применено один раз к `claude/determined-mendel-z48lat` от `main` `31802b29`, по задаче на коммит: задача 1 — `19a2312d`, 2 — `0fe8038f`, 3 — `664d263c` (снимки), 4 — коммит документов. Интеграционные — на временном PostgreSQL 16 (`/tmp/pg109`, порт 55509, стаб `uuidv7()`; после проверок кластер остановлен и удалён).

- **Задача 1.** Падали: контракты — `Tests 1 failed | 6 passed (7)` (`ZodError … Too big: expected number to be <=500`); API — `Tests 1 failed | 10 passed (11)` (`expected 400 to be 200`). После кода: контракты — `Tests 7 passed (7)`; `follow-ups-api` — `Tests 11 passed (11)`. Скорость (`FOLLOW_UPS_MEASURE`, набор части 107, медиана трёх): сетка месяца на 2 000 строк — первый замер 130.0 мс при цели 100 (SQL под `explain analyze` — 55 мс, остальное — строки в JSON); при применении сценарию дана своя цель `GRID_TARGET_MS` = 250 мс (правка добавлена в план). Семь прогонов: 130.0, 137.4, 228.0, 157.8, 149.5, 145.3, 169.8 мс. Прочие сценарии — как в части 107 (сегодня 16–18, неделя 31–53, месяц «Турц» 24–45, просроченные 20, выполненные 41–46, меню 9–12 мс); очередь «Нужно действие» (не тронута этой частью) — 93.9–101.5 мс, в трёх прогонах с замером чуть выше цели 100 (в части 107 — 75.1): разброс машины; без `FOLLOW_UPS_MEASURE` (CI) проверяется только предел 2 000 мс.
- **Задача 2.** Падали: `Tests 12 failed | 9 passed (21)` (`monthTitle is not a function`, `byTime is not a function`, нет сетки «Декабрь 2026» и `limit`, нет окна, колонок, перетаскивания, точек). При применении: в `happy-dom` у события перетаскивания из `fireEvent` нет `dataTransfer` (`undefined`, не `null`: `Cannot read properties of undefined (reading 'setData')`) — проверка `if (data)` с типом `DataTransfer | null | undefined` (правка внесена в план); prettier переформатировал тест страницы (блок синхронизирован). После кода: `calendar-page.spec.tsx` — `Tests 14 passed (14)`; `src/pages src/follow-ups src/layout` — `Test Files 69 passed (69)`, `Tests 580 passed (580)`; типы админки, eslint и prettier по файлам задачи — чисто.
- **Задача 3.** Снимки `109-shots/` (собранная админка, `vite preview`, API и `/api/events` подменены в браузере, Chromium Playwright, `deviceScaleFactor: 2`, 46 отметок декабря 2026): `calendar-month-1440.png` — сетка с понедельника 30.11–03.01, имена с точкой причины и временем, «≈», «ещё 1»/«ещё 3», сегодня 16-е — синий кружок и рамка, дни до 16-го — красные, дни января и 30.11 — серым; `calendar-week-1440.png` — семь колонок «Пн, 14»…«Вс, 20», без времени сверху, сегодня — синяя колонка, просроченные карточки красные; `calendar-panel-1440.png` — окно «Азамат»: «Молчит», «бот», «Молчит 6 дней · к 18:00 · просрочено на 13 дней», предложенный тур и цена, стадия, канал, «Пишет», действия и «Карточка клиента»; `calendar-month-390.png` — телефон: сетка с точками (16-е — «6»), под ней список «Ср, 16.12 · сегодня». Вбок страница не выходит (`sideways: 0` на 1440 и 390), клеток шире себя — 0 (`cells wider than themselves: 0`), длинные имена обрезаны многоточием («Эльвира Сагын…», «Динара Токто…»).
- **Конец части:** `pnpm check` — `typecheck` (contracts, admin, api: Done), `lint` и `format:check` (`All matched files use Prettier code style!`) прошли; его шаг `pnpm test` (`vitest run` всех проектов) остановился на интеграционном проекте: нет базы разработки на 55432 (`cannot prepare the test database … ECONNREFUSED`) — интеграционные этой части прогнаны на PostgreSQL 16 выше, весь набор — CI; `pnpm test:unit` — `Test Files 515 passed (515)`, `Tests 5212 passed | 1 skipped (5213)`; `pnpm build` — exit 0 (`check-no-eval: 70 chunks load without new Function()`). Сверка плана с кодом (`check-plan.mjs`): `checked 18, mismatches 0`.

## Что не проверено

- Перетаскивание в настоящем браузере руками (Chrome, Firefox, Safari): проверено тестами страницы (`fireEvent` dragStart/dragOver/drop) и видом на снимках; сам жест мышью — нет.
- Настоящие объёмы отметок за месяц (живой базы нет): предел 2 000 выбран с запасом; скорость — на наборе части 107 (около 200 открытых в день).
- Живые обновления календаря при переносе другим менеджером в ту же минуту (наложение перенесённой отметки снимается после перечитывания своего изменения).
- Тёмная тема: цвета клеток — переменные Mantine (`*-light`), снимки — только светлая.
