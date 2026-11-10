# Этап 8, часть 5. Экран «Сделки»: таблица, счётчики, фильтры в адресе — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** Текст написан по `main` `f3d98ad` (части 1–3 CRM слиты), пока часть 4 ещё проверялась. Применяется от `main` после слияния части 4: ``d697ba6``. Рабочая ветка `stage-8-part-5`. **Миграции нет.** Часть 4 файлов панели не трогает (сверено по `stage-8-part-4` `b63fc6d`: меняются только `apps/api`, `packages/contracts`, документы), а контракты чтения, на которых стоит экран, остаются те же.

**Goal:** Менеджер видит раздел «Сделки» (`/deals`): счётчики по стадиям, которые фильтруют таблицу; фильтры в адресе, сохранённые и готовые фильтры; поиск; таблицу с сортировкой и «Показать ещё»; всё обновляется само по `deal.*`. Канбана нет: владелец просил таблицу, удобную при большом числе клиентов. Карточки сделки сбоку и действий над сделкой в этой части нет — это часть 6.

**Architecture:** Всё состояние экрана — адрес страницы. Чистый модуль `apps/admin/src/deals/deal-address.ts` читает адрес (лишнее и неверное отбрасывает), пишет его обратно без пустых параметров и собирает запросы к API и тело сохранённого фильтра. `pages/deals-page.tsx` грузится лениво (`lazySection`), как соседние разделы; вместе с ним едут компоненты `deals/` и тексты `i18n/ru-deals.ts` (пространство имён `deals`, образец — `knowledge-i18n.ts`). В основной файл попадают только ключи кеша `deals/deals-keys.ts` (их читает `use-realtime.ts`), строка меню и маршрут.

**Tech Stack:** TypeScript 6, React 19, React Router 8, TanStack Query 5, Mantine 9, Vitest 5, happy-dom, zod 4. Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-11-09-crm-funnel-design.md` — разделы 4.2, 7.1, 8.1, 8.3, 9, 14; карта: `docs/superpowers/plans/2026-11-09-stage-8/README.md`, строка 5 раздела 4, раздел 3г, переносы раздела 5.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

**Решения части** (спецификация их не задаёт; каждое — **[решение автора]**, строкой в разделе 17 спецификации CRM, задача 4):

| Что | Значение | Почему |
| --- | --- | --- |
| Вид по умолчанию | Адрес без `assignee` — «мои и ничьи», панель шлёт `assignee=mine_or_none`; «Все» в адресе — `assignee=all`, в API параметра нет | Перенос части 3, вопрос 11 карты. Значение `all` живёт только в адресе, API его не знает |
| Неверный или пустой параметр адреса | Отбрасывается при чтении, в API не уходит. Проверка — теми же схемами контрактов | Перенос части 3: `q=`, `stages=` и другие дают 400, `minSilentDays=` читается как 0. Ссылка, поправленная руками, не должна давать ошибку |
| Стадии вне вида | `view=open&stages=lost` — стадия отбрасывается при чтении; смена вида снимает стадии | Иначе таблица молча пуста, а счётчика, чтобы снять фильтр, на экране нет |
| Счётчики | Кнопки-переключатели: можно выбрать несколько стадий; «Все: N» снимает выбор. Показаны стадии текущего вида | Спецификация: «клик фильтрует таблицу», API принимает несколько стадий |
| Сортировка | Заголовки «Стадия», «Даты», «Сумма», «Дней без движения» и выбор «Сортировка» со всеми шестью значениями | У `silent` и `created` нет своего столбца среди столбцов раздела 8.3 |
| `aria-sort` | `other` | Направление задаёт сервер и у столбцов разное: «дней без движения» при `moved` растёт сверху вниз, а время убывает |
| Текстовые поля фильтра | Применяются по Enter и при уходе из поля, без задержки по таймеру | Каждое применение — запись в адрес и запрос; менеджер видит, когда фильтр применился |
| Готовые фильтры | «Мои новые» — `assignee=me`, `stages=new_contact`. «Молчат больше 3 дней» — `assignee=mine_or_none`, `minSilentDays=3` | Спецификация называет только имена; второй фильтр — в той же области, что вид по умолчанию |
| Сохранённый фильтр без `assignee` | Значит «Все» | В сохранённом фильтре смысл как в API: нет параметра — нет ограничения |
| Применение фильтра | Заменяет все фильтры и снимает поиск `q`; сортировку оставляет | В фильтре нет `q` и `sort`. Оставшийся поиск по имени дал бы пустую таблицу |
| Удаление сохранённого фильтра | Без подтверждения | Личная настройка менеджера, не данные; вернуть — сохранить заново |
| Фильтр по одному менеджеру | В адресе и сохранённом фильтре работает (`assignee=<id>`), в списке — строка «Один менеджер»; выбрать конкретного нельзя | `GET /managers` только у `admin`, справочника для роли `manager` нет. Перенос в часть 6: ей он нужен для выбора ответственного |
| Клик по строке | Задаёт `?deal=<id>` (новая запись истории) и подсвечивает строку; список не перечитывается. Канал в строке — ссылка на диалог | Панель `?deal=` — часть 6; часть 5 выкладывается раньше, и без ссылки на диалог из таблицы некуда перейти |
| События | `deal.created`, `deal.updated`, `resync` перечитывают список и счётчики. `customer.updated` — нет | Граница части — `deal.*`; перенос в часть 8 |
| Страницы при событии | Перечитываются все загруженные (поведение `useInfiniteQuery`); пока что-то из списка загружается, перечитывание ждёт | Менеджер не теряет то, что уже пролистал; перечитывание отменило бы страницу «Показать ещё» |
| Панель фильтров | Поиск, вид, ответственный, сортировка; остальные поля — по кнопке «Ещё фильтры», открыты, когда заданы; после снятия значений остаются открытыми с кнопкой «Скрыть фильтры» | При 1366×768 панель занимала экран: было видно 2 строки таблицы |
| Предыдущие числа счётчиков | Видны, пока идёт запрос новых (`keepPreviousData`); для списка так не делается | Для списка старые страницы со старым курсором могли бы дать «Показать ещё» по чужой сортировке |
| Язык | Только русский | Основная спецификация, §9: язык админки — русский, в `i18n.ts` один язык; кыргызского файла нет ни у одного раздела |

**Отступления при применении:** линтер убрал приведение `as z.output<S>` в `read` (`deal-address.ts`: `no-unnecessary-type-assertion`). Форматирование Prettier: блоки `deal-address.ts`, `deals-page.spec.tsx` и `deals-filters.spec.tsx` заменены отформатированными файлами, каждый после применения своей задачи. В трёх спецификах раздела добавлена предзагрузка страницы (`beforeAll`): повторный полный прогон уронил первый тест `deals-filters.spec.tsx`, который под нагрузкой ждал ленивую загрузку дольше 1 с, как `manager-actions`; блоки задач 2–4 приведены к этим файлам. Поведение не менялось. Новых переносов для части 5 часть 4 не добавила; строки раздела 17 получили номера 33–41.

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `check-files.mjs` — 0 расхождений, `pnpm build && bash scripts/e2e-smoke.sh` — код 0, основной файл админки вырос не больше чем на 1 000 байт `gzip -9`.

## Global Constraints

1. Файлы `apps/api/src/ai/**`, `channels/message-sender.ts`, `channels/outgoing-messages.ts`, `conversations/conversations-store.ts` не меняются. Эта часть вообще не трогает `apps/api` и `packages/contracts`.
2. `q` и `sort` никогда не попадают в тело сохранённого фильтра.
3. `before` не живёт в адресе; курсор принадлежит запросу своей сортировки (`queryKey`).
4. В API не уходит ни один пустой параметр.
5. Основной файл сборки растёт не больше чем на 1 000 байт `gzip -9`: код и тексты раздела — в отдельном файле.
6. Время — по Бишкеку, тексты — в i18n. Журнала в этой части нет.

## Review Focus

1. **Адрес** (задача 1): ни один параметр не даёт 400 на настоящей схеме контрактов; `deal` не влияет на запросы; `savedFilterOf` — белый список полей.
2. **Курсор** (задача 2): смена сортировки и фильтра начинает список заново, старый `before` в новый запрос не попадает.
3. **Склейка страниц** (задача 1, `uniqueDeals`): нет повторов ключа, порядок первой встречи, данные — последние.
4. **Размер** (задача 4): в основной файл не попали `deal-address.ts`, контракты сделок и `ru-deals.ts`; `use-realtime.ts` импортирует только `deals-keys.ts`.
5. **Сохранение фильтра** (задача 3): тело проходит `SavedDealFilterSchema` (строгую), ошибки 409 показаны своими словами.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  4129`, `Test Files  423` (первый полный прогон этой части, минус её 23 новых теста и 2 файла; отдельно основа не прогонялась). `load` 3–5, питание от сети.

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  4152` (`4151 passed`, `1 failed` — `samo-prices.spec.ts › a large answer`; отдельно с `--maxWorkers=2` `60 passed`), `Test Files  425`; типы, линтер, формат прошли; `pnpm build` — 0 |
| 2 | `Tests  4163` (`4162 passed`, `1 failed` — `samo-prices`; отдельно с `--maxWorkers=2` `60 passed`), `Test Files  426`; `pnpm build` — 0 |
| 3 | `Tests  4179 passed (4179)`, `Test Files  427 passed (427)`; `pnpm check` — код 0 |
| 4 | `Tests  4183` (`4180 passed`, `3 failed` — `samo-prices` и два теста `ai-replies.int-spec.ts`: `starts over when the customer writes during the turn…` и `comes back for what is left…`, в обоих `later:busy` вместо ожидаемого исхода), `Test Files  428`. `ai-replies` нет в списке известных падений под нагрузкой; часть не меняет `apps/api` (`git diff` — 0 строк). Отдельно с `--maxWorkers=2` оба файла — `Tests  76 passed (76)`, `ai-replies` ещё три раза подряд — `16 passed (16)`. Причина не установлена. `pnpm build` — 0 |
| Повторы на итоговых коммитах | `512e966`: `Tests  4183` (`4181 passed`, `2 failed` — `samo-prices` и первый тест `deals-filters.spec.tsx`, ждал ленивую загрузку; исправлено предзагрузкой). `706491a`: `Tests  4183` (`4182 passed`, `1 failed` — `samo-prices`; отдельно с `--maxWorkers=2` `60 passed`), `Test Files  428`; `ai-replies` прошёл в обоих; `pnpm build` — 0 |
| После построчной проверки | `Tests  4184` (`4183 passed`, `1 failed` — `samo-prices`, 289,6 мс при пределе 250; отдельно с `--maxWorkers=2` `60 passed`), `Test Files  428`; типы, линтер, формат прошли; `pnpm build` — 0 |

---
### Task 1: Адрес списка и тексты строки

**Files:**
- Create: `apps/admin/src/deals/deals-keys.ts`, `apps/admin/src/deals/deal-address.ts`, `apps/admin/src/deals/deal-address.spec.ts`, `apps/admin/src/deals/deal-text.ts`, `apps/admin/src/deals/deal-text.spec.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план, и записать размер основного файла**

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
a8019843adb0809431c84d2052adf47bafae27d5 apps/admin/src/app.tsx
44b232fb4a9b54a7222e63600beae5aaa5d3efc7 apps/admin/src/layout/app-layout.tsx
9f5c7e47e360a7bb3a92ae8151d293e6f0c70b55 apps/admin/src/i18n/i18n.ts
c9f97f024c5558d65d008b86cdd48fdadeb6785a apps/admin/src/i18n/ru.ts
44149cb7c8c73f26f939d9cfc56463fb1802d061 apps/admin/src/realtime/use-realtime.ts
EOF2
echo checked
pnpm build > /dev/null && main=$(grep -o 'assets/index-[^"]*\.js' apps/admin/dist/index.html) && echo "$main $(gzip -9 -c "apps/admin/dist/$main" | wc -c)"
```

Expected: `checked`, ни одной `ОТЛИЧАЕТСЯ`, затем имя основного файла и его размер. Настоящий вывод: `checked`, `assets/index-CFIgQ2Ot.js   135241`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/admin/src/deals/deal-address.spec.ts`:

```ts
import {
  DealCountsQuerySchema,
  DealsQuerySchema,
  type DealSummary,
  SavedDealFilterSchema,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  addressOf,
  countParams,
  type DealsAddress,
  fromSaved,
  isDefaultAddress,
  isFilterDays,
  isTripMonth,
  listParams,
  READY_FILTERS,
  sameFilter,
  savedFilterOf,
  searchOf,
  stagesOfView,
  uniqueDeals,
} from './deal-address.js';

const MANAGER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11';
const read = (search: string): DealsAddress => addressOf(new URLSearchParams(search));

/** What the API's parser makes of an address: a key that repeats is a list. */
const asQuery = (params: URLSearchParams) => ({
  ...Object.fromEntries(params),
  ...(params.has('stages') ? { stages: params.getAll('stages') } : {}),
});

const FULL =
  'view=all&stages=lead&stages=lost&assignee=me&channel=instagram&destination=Турция' +
  '&tripMonth=2027-03&minSilentDays=3&minIdleDays=0&tag=vip&source=ad&q=Айгуль&sort=amount';

describe('the address of the list of deals', () => {
  it('opens on the open deals of the manager and of nobody, by the last move', () => {
    expect(read('')).toEqual({ view: 'open', stages: [], assignee: 'mine_or_none', sort: 'moved' });
  });

  it('keeps nothing of the default view in the address', () => {
    expect(searchOf(read('')).toString()).toBe('');
    expect(isDefaultAddress(read(''))).toBe(true);
    expect(isDefaultAddress(read('sort=amount'))).toBe(false);
  });

  it('reads back what it wrote', () => {
    const address = read(FULL);
    expect(address).toEqual({
      view: 'all',
      stages: ['lead', 'lost'],
      assignee: 'me',
      channel: 'instagram',
      destination: 'Турция',
      tripMonth: '2027-03',
      minSilentDays: 3,
      minIdleDays: 0,
      tag: 'vip',
      source: 'ad',
      q: 'Айгуль',
      sort: 'amount',
    });
    expect(read(searchOf(address).toString())).toEqual(address);
  });

  it('drops the empty parameters: the API refuses them or reads them as 0', () => {
    const empty =
      'q=&destination=&tag=&tripMonth=&channel=&stages=&minSilentDays=&minIdleDays=&source=&view=&sort=&assignee=';
    expect(read(empty)).toEqual(read(''));
    expect(read('q=%20%20&minSilentDays=%20')).toEqual(read(''));
  });

  it('drops what the API would refuse', () => {
    const wrong =
      'view=old&stages=won&assignee=someone&channel=telegram&tripMonth=2027-13&minSilentDays=-1' +
      '&minIdleDays=abc&source=tv&sort=price';
    expect(read(wrong)).toEqual(read(''));
    expect(read(`q=${'а'.repeat(101)}`).q).toBeUndefined();
  });

  it('holds no cursor: a page belongs to its own request', () => {
    expect(listParams(read('before=moved_1_x')).has('before')).toBe(false);
    expect(searchOf(read('before=moved_1_x')).has('before')).toBe(false);
  });

  it('drops the stages that the view does not show', () => {
    expect(read('stages=lost&stages=lead').stages).toEqual(['lead']);
    expect(read('view=closed&stages=lost&stages=lead').stages).toEqual(['lost']);
  });

  it('gives the stages of each view', () => {
    expect(stagesOfView('open')).not.toContain('returned');
    expect(stagesOfView('open')).not.toContain('lost');
    expect(stagesOfView('open')).toHaveLength(8);
    expect(stagesOfView('closed')).toEqual(['returned', 'lost']);
    expect(stagesOfView('all')).toHaveLength(10);
  });

  it('keeps the chosen deal in the address and out of the requests', () => {
    const params = new URLSearchParams(`channel=instagram&deal=${MANAGER}`);
    const address = addressOf(params);
    expect(searchOf(address, params.get('deal')).get('deal')).toBe(MANAGER);
    expect(searchOf(address, null).has('deal')).toBe(false);
    expect(searchOf(address, '').has('deal')).toBe(false);
    expect(listParams(address).has('deal')).toBe(false);
  });
});

describe('the requests of the list of deals', () => {
  it('asks for the deals of the manager and of nobody by default', () => {
    expect(listParams(read('')).get('assignee')).toBe('mine_or_none');
    expect(countParams(read('')).get('assignee')).toBe('mine_or_none');
  });

  it('keeps «Все» in the address and out of the API', () => {
    const address = read('assignee=all');
    expect(address.assignee).toBe('all');
    expect(searchOf(address).get('assignee')).toBe('all');
    expect(listParams(address).has('assignee')).toBe(false);
    expect(countParams(address).has('assignee')).toBe(false);
  });

  it('asks the counters without the stage and the order', () => {
    const params = countParams(read('stages=lead&sort=amount&channel=instagram'));
    expect(params.has('stages')).toBe(false);
    expect(params.has('sort')).toBe(false);
    expect(params.get('channel')).toBe('instagram');
  });

  it('is accepted by the API, however full or empty the address is', () => {
    for (const search of ['', FULL, 'assignee=all', `assignee=${MANAGER}`, 'view=closed']) {
      const address = read(search);
      expect(DealsQuerySchema.safeParse(asQuery(listParams(address))).success).toBe(true);
      expect(DealCountsQuerySchema.safeParse(asQuery(countParams(address))).success).toBe(true);
      for (const value of listParams(address).values()) expect(value).not.toBe('');
    }
  });
});

describe('the saved filters of the list of deals', () => {
  it('saves the filters and never the search or the order', () => {
    const filter = savedFilterOf(read(FULL));
    expect(JSON.parse(JSON.stringify(filter))).toEqual({
      view: 'all',
      stages: ['lead', 'lost'],
      assignee: 'me',
      channel: 'instagram',
      destination: 'Турция',
      tripMonth: '2027-03',
      minSilentDays: 3,
      minIdleDays: 0,
      tag: 'vip',
      source: 'ad',
    });
    expect(SavedDealFilterSchema.safeParse(JSON.parse(JSON.stringify(filter))).success).toBe(true);
  });

  it('saves «Все» as no holder, and leaves out what is not chosen', () => {
    expect(JSON.parse(JSON.stringify(savedFilterOf(read('assignee=all'))))).toEqual({
      view: 'open',
    });
  });

  it('applies a filter over everything but the order, and takes the search off', () => {
    const applied = fromSaved({ channel: 'instagram' }, 'amount');
    expect(applied).toEqual({
      view: 'open',
      stages: [],
      assignee: 'all',
      channel: 'instagram',
      sort: 'amount',
    });
  });

  it('knows when a filter is the one applied', () => {
    const filter = { assignee: 'me', stages: ['new_contact' as const] };
    expect(sameFilter(read('assignee=me&stages=new_contact&q=Анна'), filter)).toBe(true);
    expect(sameFilter(read('assignee=me&stages=lead'), filter)).toBe(false);
  });

  it('has the two ready filters, and each is accepted as a saved one', () => {
    expect(READY_FILTERS.map(({ filter }) => filter)).toEqual([
      { assignee: 'me', stages: ['new_contact'] },
      { assignee: 'mine_or_none', minSilentDays: 3 },
    ]);
    for (const { filter } of READY_FILTERS) {
      expect(SavedDealFilterSchema.safeParse(filter).success).toBe(true);
    }
  });
});

describe('the fields of the filters', () => {
  it('knows a month and a count of days', () => {
    expect(isTripMonth('2027-03')).toBe(true);
    expect(isTripMonth('2027-13')).toBe(false);
    expect(isFilterDays('0')).toBe(true);
    expect(isFilterDays('3650')).toBe(true);
    expect(isFilterDays('3651')).toBe(false);
    expect(isFilterDays('1.5')).toBe(false);
  });
});

describe('the pages of the list of deals', () => {
  const deal = (id: string, destination: string) => ({ id, destination }) as DealSummary;

  it('joins the pages by id: a deal moved between two requests comes once, the latest', () => {
    const joined = uniqueDeals([
      { deals: [deal('a', 'old'), deal('b', 'b')] },
      { deals: [deal('c', 'c'), deal('a', 'new')] },
    ]);
    expect(joined.map(({ id, destination }) => [id, destination])).toEqual([
      ['a', 'new'],
      ['b', 'b'],
      ['c', 'c'],
    ]);
  });
});
```

Создайте `apps/admin/src/deals/deal-text.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { amountText, idleDays, tripDates } from './deal-text.js';

const norm = (text: string) => text.replace(/\s/g, ' ');

describe('the cells of a deal', () => {
  it('writes the dates of a trip: a window, one day, or nothing', () => {
    expect(norm(tripDates({ tripFrom: '2026-11-03', tripTo: '2026-11-10' }))).toBe(
      '3 нояб. 2026 г. – 10 нояб. 2026 г.',
    );
    expect(norm(tripDates({ tripFrom: '2026-11-03', tripTo: '2026-11-03' }))).toBe(
      '3 нояб. 2026 г.',
    );
    expect(norm(tripDates({ tripFrom: null, tripTo: '2026-11-10' }))).toBe('10 нояб. 2026 г.');
    expect(tripDates({ tripFrom: null, tripTo: null })).toBe('—');
  });

  it('writes the sum in its own currency, or nothing', () => {
    expect(norm(amountText({ amount: 1000, currency: 'USD' }))).toBe('1 000 USD');
    expect(amountText({ amount: null, currency: null })).toBe('—');
  });

  it('counts whole days without a move, never below zero', () => {
    const now = Date.parse('2026-11-10T12:00:00.000Z');
    expect(idleDays('2026-11-10T11:00:00.000Z', now)).toBe(0);
    expect(idleDays('2026-11-09T12:00:00.000Z', now)).toBe(1);
    expect(idleDays('2026-11-07T11:59:00.000Z', now)).toBe(3);
    expect(idleDays('2026-11-11T12:00:00.000Z', now)).toBe(0);
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/deals/deal-address.spec.ts apps/admin/src/deals/deal-text.spec.ts`

Expected: FAIL, модулей ещё нет. Настоящий вывод: `Test Files  2 failed (2)`, `Tests  no tests` (модулей `deal-address.js` и `deal-text.js` нет).

- [ ] **Step 4: Написать ключи кеша, адрес и тексты строки**

Создайте `apps/admin/src/deals/deals-keys.ts`:

```ts
/**
 * Cache keys of the «Сделки» section (stage 8, part 5). A file of their own: the live updates
 * (`use-realtime.ts`, the main file of the panel) read them, and nothing else of the section.
 */
export const DEALS_KEY = ['deals'] as const;
export const dealListsKey = () => [...DEALS_KEY, 'list'] as const;
export const dealCountsKey = () => [...DEALS_KEY, 'counts'] as const;
export const dealFiltersKey = () => [...DEALS_KEY, 'filters'] as const;
```

Создайте `apps/admin/src/deals/deal-address.ts`:

```ts
import {
  DEAL_ALL_STAGES,
  DEAL_CLOSED_STAGES,
  DEAL_SORTS,
  type DealSort,
  type DealStage,
  type DealsFilter,
  DealsFilterSchema,
  type DealSummary,
  type DealView,
  type SavedDealFilter,
} from '@amin/contracts';
import type * as z from 'zod';

/** In the address only: no limit on who holds a deal. The API has no such value. */
export const ASSIGNEE_ALL = 'all';
/** The owner's default view (question 11 of the map): the manager's deals and nobody's. */
export const ASSIGNEE_DEFAULT = 'mine_or_none';
const SORT_DEFAULT: DealSort = 'moved';
const VIEW_DEFAULT: DealView = 'open';

/** What narrows the list, each field only when it is set. */
type Narrowing = Pick<
  DealsFilter,
  'channel' | 'destination' | 'tripMonth' | 'minSilentDays' | 'minIdleDays' | 'tag' | 'source' | 'q'
>;

/** The state of the «Сделки» section: it lives in the address, so a link can be sent to a colleague. */
export interface DealsAddress extends Narrowing {
  view: DealView;
  stages: DealStage[];
  /** `me`, `none`, `mine_or_none`, a manager's id, or ASSIGNEE_ALL. */
  assignee: string;
  sort: DealSort;
}

const { shape } = DealsFilterSchema;

/** A value of the address as the API would read it; empty or refused — as if it was not there. */
function read<S extends z.ZodType>(schema: S, raw: string | null): z.output<S> | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

export const isTripMonth = (text: string): boolean => read(shape.tripMonth, text) !== undefined;
export const isFilterDays = (text: string): boolean =>
  read(shape.minSilentDays, text) !== undefined;

const CLOSED: readonly DealStage[] = DEAL_CLOSED_STAGES;

/** The stages a view can show, in the order of the way of a deal. */
export function stagesOfView(view: DealView): readonly DealStage[] {
  if (view === 'all') return DEAL_ALL_STAGES;
  return DEAL_ALL_STAGES.filter((stage) => CLOSED.includes(stage) === (view === 'closed'));
}

/**
 * Reads the address. Whatever is empty or wrong is dropped here and never reaches the API, which
 * would refuse it (400) or read an empty number as 0. A stage the view does not show is dropped too:
 * the table would be empty with no counter to take the filter off.
 */
export function addressOf(params: URLSearchParams): DealsAddress {
  const view = read(shape.view, params.get('view')) ?? VIEW_DEFAULT;
  const stages = params.getAll('stages');
  const assignee = params.get('assignee');
  return {
    view,
    stages: stagesOfView(view).filter((stage) => stages.includes(stage)),
    assignee:
      assignee === ASSIGNEE_ALL
        ? ASSIGNEE_ALL
        : (read(shape.assignee, assignee) ?? ASSIGNEE_DEFAULT),
    channel: read(shape.channel, params.get('channel')),
    destination: read(shape.destination, params.get('destination')),
    tripMonth: read(shape.tripMonth, params.get('tripMonth')),
    minSilentDays: read(shape.minSilentDays, params.get('minSilentDays')),
    minIdleDays: read(shape.minIdleDays, params.get('minIdleDays')),
    tag: read(shape.tag, params.get('tag')),
    source: read(shape.source, params.get('source')),
    q: read(shape.q, params.get('q')),
    sort: DEAL_SORTS.find((sort) => sort === params.get('sort')) ?? SORT_DEFAULT,
  };
}

function put(params: URLSearchParams, name: string, value: string | number | undefined): void {
  if (value !== undefined && value !== '') params.set(name, String(value));
}

/** What the address and the requests write alike. */
function narrowingOf(address: DealsAddress): URLSearchParams {
  const params = new URLSearchParams();
  if (address.view !== VIEW_DEFAULT) params.set('view', address.view);
  put(params, 'channel', address.channel);
  put(params, 'destination', address.destination);
  put(params, 'tripMonth', address.tripMonth);
  put(params, 'minSilentDays', address.minSilentDays);
  put(params, 'minIdleDays', address.minIdleDays);
  put(params, 'tag', address.tag);
  put(params, 'source', address.source);
  put(params, 'q', address.q);
  return params;
}

/** The address of the page, without a single empty value or default; `deal` — the chosen deal. */
export function searchOf(address: DealsAddress, deal?: string | null): URLSearchParams {
  const params = narrowingOf(address);
  for (const stage of address.stages) params.append('stages', stage);
  if (address.assignee !== ASSIGNEE_DEFAULT) params.set('assignee', address.assignee);
  if (address.sort !== SORT_DEFAULT) params.set('sort', address.sort);
  put(params, 'deal', deal ?? undefined);
  return params;
}

export const isDefaultAddress = (address: DealsAddress): boolean =>
  searchOf(address).toString() === '';

/** The query of `GET /deals/counts`: the filters without the stage and the order. */
export function countParams(address: DealsAddress): URLSearchParams {
  const params = narrowingOf(address);
  if (address.assignee !== ASSIGNEE_ALL) params.set('assignee', address.assignee);
  return params;
}

/** The query of the first page of `GET /deals`. The cursor is added page by page (`use-deals.ts`). */
export function listParams(address: DealsAddress): URLSearchParams {
  const params = countParams(address);
  for (const stage of address.stages) params.append('stages', stage);
  params.set('sort', address.sort);
  return params;
}

/**
 * What a saved filter holds, field by field: never the search (it may be a name or a number, section
 * 4.2) and never the order — the API refuses any other key. «Все» is the absence of a holder.
 */
export function savedFilterOf(address: DealsAddress): SavedDealFilter {
  return {
    view: address.view,
    stages: address.stages.length > 0 ? [...address.stages] : undefined,
    assignee: address.assignee === ASSIGNEE_ALL ? undefined : address.assignee,
    channel: address.channel,
    destination: address.destination,
    tripMonth: address.tripMonth,
    minSilentDays: address.minSilentDays,
    minIdleDays: address.minIdleDays,
    tag: address.tag,
    source: address.source,
  };
}

/** A filter over the address: all the filters are its own, the search goes, the order stays. */
export function fromSaved(filter: SavedDealFilter, sort: DealSort): DealsAddress {
  return {
    view: filter.view ?? VIEW_DEFAULT,
    stages: filter.stages ?? [],
    assignee: filter.assignee ?? ASSIGNEE_ALL,
    channel: filter.channel,
    destination: filter.destination,
    tripMonth: filter.tripMonth,
    minSilentDays: filter.minSilentDays,
    minIdleDays: filter.minIdleDays,
    tag: filter.tag,
    source: filter.source,
    sort,
  };
}

/** True when the list is under this filter; the search and the order do not count. */
export function sameFilter(address: DealsAddress, filter: SavedDealFilter): boolean {
  return (
    JSON.stringify(savedFilterOf(address)) ===
    JSON.stringify(savedFilterOf(fromSaved(filter, address.sort)))
  );
}

/** The ready filters (section 4.2): constants of the panel, they take no row of the database. */
export const READY_FILTERS: readonly {
  key: 'myNew' | 'silentThreeDays';
  filter: SavedDealFilter;
}[] = [
  { key: 'myNew', filter: { assignee: 'me', stages: ['new_contact'] } },
  { key: 'silentThreeDays', filter: { assignee: ASSIGNEE_DEFAULT, minSilentDays: 3 } },
];

/**
 * The pages as one list. A deal whose value of the order changed between two requests can come on
 * two pages: it stays where it came first, with what came last.
 */
export function uniqueDeals(pages: readonly { deals: readonly DealSummary[] }[]): DealSummary[] {
  const byId = new Map<string, DealSummary>();
  for (const page of pages) for (const deal of page.deals) byId.set(deal.id, deal);
  return [...byId.values()];
}
```

Создайте `apps/admin/src/deals/deal-text.ts`:

```ts
import type { DealStage, DealSummary } from '@amin/contracts';
import { formatDay } from '../format.js';
import { priceText } from '../search/search-text.js';

/** An empty cell of the table. */
export const NOTHING = '—';

/** The color of a stage: what is new stands out, what is closed does not. */
export const STAGE_COLOR: Record<DealStage, string> = {
  new_contact: 'red',
  discovery: 'orange',
  offers_shown: 'yellow',
  tour_chosen: 'lime',
  lead: 'blue',
  booked: 'violet',
  paid: 'green',
  in_trip: 'teal',
  returned: 'gray',
  lost: 'dark',
};

/** The dates of a trip: a window, one day (only one is known, or they are equal), or nothing. */
export function tripDates({ tripFrom, tripTo }: Pick<DealSummary, 'tripFrom' | 'tripTo'>): string {
  const day = tripFrom ?? tripTo;
  if (day === null) return NOTHING;
  if (tripFrom === null || tripTo === null || tripFrom === tripTo) return formatDay(day);
  return `${formatDay(tripFrom)} – ${formatDay(tripTo)}`;
}

/** The sum of a deal in its own currency. */
export function amountText({ amount, currency }: Pick<DealSummary, 'amount' | 'currency'>): string {
  return amount === null || currency === null ? NOTHING : priceText(amount, currency);
}

const DAY_MS = 86_400_000;

/** Whole days since the last move of a deal. */
export function idleDays(movedAt: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(movedAt)) / DAY_MS));
}
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/deals/deal-address.spec.ts apps/admin/src/deals/deal-text.spec.ts`

Expected: PASS. Настоящий вывод: `Test Files  2 passed (2)`, `Tests  23 passed (23)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0. Настоящий результат — см. строку 1 таблицы в начале плана.

- [ ] **Step 7: Коммит**

```bash
git add apps/admin/src/deals
git commit -m "feat(admin): the address of the list of deals: filters without empty values, requests, saved filters

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Раздел, счётчики, таблица, сортировка, «Показать ещё»

**Files:**
- Create: `apps/admin/src/test/deals.tsx`, `apps/admin/src/pages/deals-page.spec.tsx`, `apps/admin/src/api/deals.ts`, `apps/admin/src/deals/use-deals.ts`, `apps/admin/src/deals/deals-i18n.ts`, `apps/admin/src/i18n/ru-deals.ts`, `apps/admin/src/deals/deal-counters.tsx`, `apps/admin/src/deals/deals-table.tsx`, `apps/admin/src/pages/deals-page.tsx`
- Modify: `apps/admin/src/app.tsx`, `apps/admin/src/layout/app-layout.tsx`, `apps/admin/src/i18n/i18n.ts`, `apps/admin/src/i18n/ru.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/test/deals.tsx`:

```tsx
import {
  DEAL_ALL_STAGES,
  type DealCounts,
  type DealStage,
  type DealSummary,
} from '@amin/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../app.js';
import { createQueryClient } from '../auth/session.js';
import { createI18n } from '../i18n/i18n.js';
import { AT, conversation } from './conversations.js';
import type { FetchMock } from './fetch-mock.js';

/*
 * What the tests of the «Сделки» section share (stage 8, part 5): deals as the API gives them, and
 * the panel at one address with that address readable.
 */

export const DEAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01';
export const DEAL_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02';
export const DEAL_3 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a03';
export const MOVED_CURSOR = `moved_1791435600000000_${DEAL}`;

export const dealSummary = (overrides: Partial<DealSummary> = {}): DealSummary => ({
  id: DEAL,
  customer: conversation().customer,
  conversationId: conversation().id,
  channel: 'whatsapp',
  stage: 'lead',
  stageSource: 'auto',
  stageChangedAt: AT,
  destination: 'Турция',
  tripFrom: '2026-11-03',
  tripTo: '2026-11-10',
  amount: 1_000,
  currency: 'USD',
  paymentDueOn: null,
  lostReason: null,
  assignedManager: null,
  movedAt: AT,
  lastCustomerMessageAt: AT,
  closedAt: null,
  createdAt: AT,
  lastAction: { kind: 'stage', actor: 'auto', manager: null, at: AT },
  ...overrides,
});

/** The answer of the counters: every stage, zero when not named. */
export function countsOf(numbers: Partial<Record<DealStage, number>> = {}): DealCounts {
  const counts = Object.fromEntries(
    DEAL_ALL_STAGES.map((stage) => [stage, numbers[stage] ?? 0]),
  ) as Record<DealStage, number>;
  return { counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) };
}

/** One page of deals, the counters of those deals, no saved filters. */
export function withDeals(api: FetchMock, deals: DealSummary[] = [dealSummary()]): void {
  api.on('GET', '/deals', { status: 200, body: { deals, nextBefore: null } });
  api.on('GET', '/deals/counts', { status: 200, body: countsOf({ lead: deals.length }) });
  api.on('GET', '/deal-filters', { status: 200, body: { filters: [] } });
}

export const listCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/deals');
export const countCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/deals/counts');
/** The parameters of the latest request of the list. */
export const lastList = (api: FetchMock) => new URLSearchParams(listCalls(api).at(-1)?.search);

function Address() {
  const { search } = useLocation();
  return <output data-testid="address">{search}</output>;
}

/** The whole panel at one address, and the address as it changes. */
export function renderAt(path: string) {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App i18n={createI18n()} queryClient={createQueryClient({ retryDelay: 0 })} env="test" />
      <Address />
    </MemoryRouter>,
  );
  return { ...view, user };
}

/** The parameters of the address of the page. */
export const addressNow = () =>
  new URLSearchParams(screen.getByTestId('address').textContent ?? '');
```

Создайте `apps/admin/src/pages/deals-page.spec.tsx`:

```tsx
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, conversation, customer, signedIn, STAFF } from '../test/conversations.js';
import {
  addressNow,
  countCalls,
  countsOf,
  DEAL,
  DEAL_2,
  DEAL_3,
  dealSummary,
  lastList,
  listCalls,
  MOVED_CURSOR,
  renderAt,
  withDeals,
} from '../test/deals.js';

/** The «Сделки» section (stage 8, part 5): the table, the counters, the order, the pages. */
describe('the «Сделки» section', () => {
  /** The section's file is loaded here: under load the first test would wait for it over 1 s. */
  beforeAll(() => import('./deals-page.js'));

  it('stands in the menu right after the home page and shows a deal in a row', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/');

    const menu = await screen.findByRole('navigation', { name: 'Меню' });
    const links = await within(menu).findAllByRole('link');
    expect(links.slice(0, 3).map((link) => link.textContent)).toEqual([
      'Главная',
      'Сделки',
      'Диалоги',
    ]);
    await user.click(within(menu).getByRole('link', { name: 'Сделки' }));

    const table = await screen.findByRole('table', { name: 'Сделки' });
    const row = within(table).getByRole('row', { name: /Айгуль/ });
    expect(within(row).getByText('+996555123456')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
      'href',
      `/conversations/${conversation().id}`,
    );
    expect(within(row).getByText('Заявка')).toBeInTheDocument();
    expect(within(row).getByText('Турция')).toBeInTheDocument();
    expect(within(row).getByText('3 нояб. 2026 г. – 10 нояб. 2026 г.')).toBeInTheDocument();
    expect(within(row).getByText('1 000 USD')).toBeInTheDocument();
    expect(within(row).getByText('никто')).toBeInTheDocument();
    expect(within(row).getByText(/^Автоматически,/)).toBeInTheDocument();
  });

  it('shows the deals of the manager and of nobody by default', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });

    expect(lastList(api).get('assignee')).toBe('mine_or_none');
    expect(new URLSearchParams(countCalls(api).at(-1)?.search).get('assignee')).toBe(
      'mine_or_none',
    );
    expect(addressNow().toString()).toBe('');
  });

  it('shows who made the last move, the reason of a lost deal and an erased customer', async () => {
    const api = signedIn(STAFF);
    withDeals(api, [
      dealSummary({
        assignedManager: { id: STAFF.id, name: 'Анна' },
        lastAction: {
          kind: 'assigned',
          actor: 'manager',
          manager: { id: STAFF.id, name: 'Бакыт' },
          at: AT,
        },
      }),
      dealSummary({
        id: DEAL_2,
        customer: customer({ name: null, phone: null, erasedAt: AT }),
        stage: 'lost',
        lostReason: 'competitor',
        destination: null,
        tripFrom: null,
        tripTo: null,
        amount: null,
        currency: null,
        lastAction: null,
      }),
    ]);
    renderAt('/deals?view=all&assignee=all');
    const table = await screen.findByRole('table', { name: 'Сделки' });

    const held = within(table).getByRole('row', { name: /Айгуль/ });
    expect(within(held).getByText('Анна')).toBeInTheDocument();
    expect(within(held).getByText(/^Бакыт,/)).toBeInTheDocument();

    const lost = within(table).getByRole('row', { name: /Удалённый клиент/ });
    expect(within(lost).getByText('Проиграна')).toBeInTheDocument();
    expect(within(lost).getByText('Ушёл к другим')).toBeInTheDocument();
    expect(within(lost).getAllByText('—').length).toBeGreaterThanOrEqual(3);
  });

  it('filters the table by a counter, and takes the filter off the same way', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('GET', '/deals/counts', {
      status: 200,
      body: countsOf({ lead: 2, new_contact: 1 }),
    });
    const { user } = renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });

    const lead = await screen.findByRole('button', { name: 'Заявка: 2' });
    expect(screen.getByRole('button', { name: 'Все: 3' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /^Вернулся/ })).not.toBeInTheDocument();

    await user.click(lead);
    await waitFor(() => expect(lastList(api).getAll('stages')).toEqual(['lead']));
    expect(addressNow().getAll('stages')).toEqual(['lead']);
    expect(screen.getByRole('button', { name: 'Заявка: 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // The counters do not depend on the stage: they are not asked again.
    expect(countCalls(api)).toHaveLength(1);

    await user.click(await screen.findByRole('button', { name: 'Новый контакт: 1' }));
    await waitFor(() => expect(lastList(api).getAll('stages')).toEqual(['new_contact', 'lead']));

    await user.click(screen.getByRole('button', { name: 'Все: 3' }));
    await waitFor(() => expect(lastList(api).has('stages')).toBe(false));
    expect(addressNow().toString()).toBe('');
  });

  it('adds the next page, and a deal that came on two pages is one row', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('GET', '/deals', (_init, url) => ({
      status: 200,
      body:
        url.searchParams.get('before') === MOVED_CURSOR
          ? {
              deals: [
                dealSummary({ destination: 'Египет' }),
                dealSummary({
                  id: DEAL_3,
                  customer: customer({ name: 'Бакыт', phone: null }),
                }),
              ],
              nextBefore: null,
            }
          : {
              deals: [
                dealSummary(),
                dealSummary({ id: DEAL_2, customer: customer({ name: 'Гуля', phone: null }) }),
              ],
              nextBefore: MOVED_CURSOR,
            },
    }));
    const { user } = renderAt('/deals');
    const table = await screen.findByRole('table', { name: 'Сделки' });

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

    expect(await within(table).findByRole('row', { name: /Бакыт/ })).toBeInTheDocument();
    // The header and three deals.
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getAllByRole('row', { name: /Айгуль/ })).toHaveLength(1);
    expect(within(table).getByText('Египет')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });

  it('starts the list again on another order: a cursor is good for its own order only', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const STAGE_CURSOR = `stage_5_${DEAL}`;
    api.on('GET', '/deals', (_init, url) => ({
      status: 200,
      body: {
        deals: [dealSummary()],
        nextBefore:
          url.searchParams.get('sort') === 'stage'
            ? url.searchParams.has('before')
              ? null
              : STAGE_CURSOR
            : url.searchParams.has('before')
              ? null
              : MOVED_CURSOR,
      },
    }));
    const { user } = renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });
    expect(screen.getByRole('columnheader', { name: /Дней без движения/ })).toHaveAttribute(
      'aria-sort',
      'other',
    );
    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => expect(lastList(api).get('before')).toBe(MOVED_CURSOR));

    await user.click(await screen.findByRole('button', { name: 'Стадия' }));

    await waitFor(() => expect(lastList(api).get('sort')).toBe('stage'));
    expect(lastList(api).has('before')).toBe(false);
    expect(addressNow().get('sort')).toBe('stage');
    expect(await screen.findByRole('columnheader', { name: /Стадия/ })).toHaveAttribute(
      'aria-sort',
      'other',
    );

    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => expect(lastList(api).get('before')).toBe(STAGE_CURSOR));
  });

  it('says so when there are no deals', async () => {
    const api = signedIn(STAFF);
    withDeals(api, []);
    renderAt('/deals');

    expect(await screen.findByText('Сделок по этим условиям нет.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Сделки' })).not.toBeInTheDocument();
  });

  it('shows an error and reads again on «Повторить»', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let broken = true;
    api.on('GET', '/deals', () =>
      broken
        ? { status: 500, body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Failed' } }
        : { status: 200, body: { deals: [dealSummary()], nextBefore: null } },
    );
    const { user } = renderAt('/deals');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Что-то пошло не так. Повторите попытку.',
    );
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('table', { name: 'Сделки' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the table when only the counters fail, and reads them again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let broken = true;
    api.on('GET', '/deals/counts', () =>
      broken
        ? { status: 500, body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Failed' } }
        : { status: 200, body: countsOf({ lead: 1 }) },
    );
    const { user } = renderAt('/deals');

    expect(await screen.findByRole('table', { name: 'Сделки' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('button', { name: 'Заявка: 1' })).toBeInTheDocument();
  });

  it('chooses a deal by its row, keeping the filters and not reading the list again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals?channel=instagram');
    const table = await screen.findByRole('table', { name: 'Сделки' });
    const before = listCalls(api).length;

    await user.click(within(table).getByText('Турция'));

    await waitFor(() => expect(addressNow().get('deal')).toBe(DEAL));
    expect(addressNow().get('channel')).toBe('instagram');
    expect(within(table).getByRole('row', { name: /Айгуль/ })).toHaveAttribute('data-selected');
    expect(listCalls(api)).toHaveLength(before);
  });

  it('chooses a deal by the name of the customer too, a link that can be opened apart', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals?sort=amount');
    const table = await screen.findByRole('table', { name: 'Сделки' });

    const name = within(table).getByRole('link', { name: 'Айгуль' });
    expect(name.getAttribute('href')).toBe(`/deals?sort=amount&deal=${DEAL}`);
    await user.click(name);

    await waitFor(() => expect(addressNow().get('deal')).toBe(DEAL));
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/deals-page.spec.tsx`

Expected: FAIL: раздела и пункта меню ещё нет. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  11 failed (11)`.

- [ ] **Step 3: Написать запросы, тексты и подключить раздел**

Создайте `apps/admin/src/api/deals.ts`:

```ts
import {
  type DealCounts,
  DealCountsSchema,
  type DealFilterCreate,
  type DealFiltersResponse,
  DealFiltersResponseSchema,
  type DealFilterView,
  DealFilterViewSchema,
  type DealsResponse,
  DealsResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

const withQuery = (path: string, query: string) => (query === '' ? path : `${path}?${query}`);

/** A page of the list; `query` comes from `listParams` with the cursor of the page, if any. */
export function listDeals(query: string, signal?: AbortSignal): Promise<DealsResponse> {
  return apiRequest(withQuery('/deals', query), { schema: DealsResponseSchema, signal });
}

/** The counters of the stages; `query` comes from `countParams`. */
export function dealCounts(query: string, signal?: AbortSignal): Promise<DealCounts> {
  return apiRequest(withQuery('/deals/counts', query), { schema: DealCountsSchema, signal });
}

/** The manager's own saved filters. */
export function listDealFilters(signal?: AbortSignal): Promise<DealFiltersResponse> {
  return apiRequest('/deal-filters', { schema: DealFiltersResponseSchema, signal });
}

export function createDealFilter(body: DealFilterCreate): Promise<DealFilterView> {
  return apiRequest('/deal-filters', {
    method: 'POST',
    body,
    schema: DealFilterViewSchema,
  });
}

export function deleteDealFilter(id: string): Promise<undefined> {
  return apiRequest(`/deal-filters/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
```

Создайте `apps/admin/src/deals/use-deals.ts`:

```ts
import type { DealFilterCreate } from '@amin/contracts';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  createDealFilter,
  dealCounts,
  deleteDealFilter,
  listDealFilters,
  listDeals,
} from '../api/deals.js';
import { countParams, type DealsAddress, listParams } from './deal-address.js';
import { dealCountsKey, dealFiltersKey, dealListsKey } from './deals-keys.js';

/**
 * The list page by page. The filters and the order are in the key, so another order is another
 * list that starts without a cursor: a cursor of another order is refused (400). No previous data
 * is kept while a new list loads, so «Показать ещё» cannot act on the pages of the old one.
 */
export function useDeals(address: DealsAddress) {
  const query = listParams(address).toString();
  return useInfiniteQuery({
    queryKey: [...dealListsKey(), query],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams(query);
      if (pageParam !== undefined) params.set('before', pageParam);
      return listDeals(params.toString(), signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The counters under the same filters; the old numbers stay on screen until the new ones come. */
export function useDealCounts(address: DealsAddress) {
  const query = countParams(address).toString();
  return useQuery({
    queryKey: [...dealCountsKey(), query],
    queryFn: ({ signal }) => dealCounts(query, signal),
    placeholderData: keepPreviousData,
  });
}

export function useDealFilters() {
  return useQuery({
    queryKey: dealFiltersKey(),
    queryFn: ({ signal }) => listDealFilters(signal),
  });
}

export function useSaveDealFilter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DealFilterCreate) => createDealFilter(body),
    onSuccess: () => client.invalidateQueries({ queryKey: dealFiltersKey() }),
  });
}

export function useDeleteDealFilter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteDealFilter(id),
    onSettled: () => client.invalidateQueries({ queryKey: dealFiltersKey() }),
  });
}
```

Создайте `apps/admin/src/deals/deals-i18n.ts`:

```ts
import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { deals } from '../i18n/ru-deals.js';

/** The i18n namespace of the «Сделки» section: its texts come with the section's file. */
export const DEALS_NS = 'deals';

/**
 * The texts of the section (`t`) and the panel's common ones (`common`: errors, loading, channels).
 * The namespace joins the panel's i18next the first time the section renders: no request.
 */
export function useDealsTranslation() {
  const { t: common, i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, DEALS_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, DEALS_NS, deals);
  }
  const { t } = useTranslation(DEALS_NS);
  return { t, common };
}
```

Создайте `apps/admin/src/i18n/ru-deals.ts`:

```ts
/** The texts of the «Сделки» section (stage 8, part 5): the namespace `deals`, loaded with it. */
export const deals = {
  title: 'Сделки',
  intro:
    'Все клиенты, которые написали, по стадиям. Счётчики фильтруют таблицу, ссылкой с фильтрами можно поделиться. Список обновляется сам.',
  table: 'Сделки',
  counters: 'Стадии',
  counter: '{{stage}}: {{value}}',
  total: 'Все: {{value}}',
  empty: 'Сделок по этим условиям нет.',
  more: 'Показать ещё',
  nobody: 'никто',
  lastAction: '{{who}}, {{date}}',
  columns: {
    customer: 'Клиент',
    channel: 'Канал',
    stage: 'Стадия',
    destination: 'Куда',
    dates: 'Даты',
    amount: 'Сумма',
    assigned: 'Ответственный',
    lastAction: 'Последнее действие',
    idle: 'Дней без движения',
  },
  // By the stage of a deal (DEAL_ALL_STAGES, @amin/contracts).
  stages: {
    new_contact: 'Новый контакт',
    discovery: 'Выясняем потребности',
    offers_shown: 'Предложены туры',
    tour_chosen: 'Выбран тур',
    lead: 'Заявка',
    booked: 'Бронь',
    paid: 'Оплата',
    in_trip: 'В поездке',
    returned: 'Вернулся',
    lost: 'Проиграна',
  },
  // By the reason of a lost deal (DEAL_ALL_LOST_REASONS, @amin/contracts).
  lostReasons: {
    expensive: 'Дорого',
    wrong_dates: 'Не те даты',
    competitor: 'Ушёл к другим',
    silent: 'Молчит',
    other: 'Другое',
    customer_erased: 'Клиент удалён',
    merged: 'Объединена с другой',
  },
  // Who made the last move when no manager is named (DEAL_EVENT_ACTORS, @amin/contracts).
  actors: {
    auto: 'Автоматически',
    manager: 'Менеджер',
  },
  // By the order of the list (DEAL_SORTS, @amin/contracts).
  sorts: {
    moved: 'Недавно двигались',
    silent: 'Дольше всех молчат',
    stage: 'По стадии',
    tripFrom: 'Ближайшие поездки',
    amount: 'Большие суммы',
    created: 'Новые сделки',
  },
  filters: {
    search: 'Поиск',
    searchHint: 'Имя или номер; Enter — искать',
    view: 'Показать',
    views: { open: 'Открытые', closed: 'Закрытые', all: 'Все' },
    assignee: 'Ответственный',
    assignees: {
      mine_or_none: 'Мои и ничьи',
      me: 'Мои',
      none: 'Ничьи',
      all: 'Все',
      one: 'Один менеджер',
    },
    channel: 'Канал',
    source: 'Источник',
    any: 'Любой',
    destination: 'Куда',
    tripMonth: 'Месяц поездки',
    tripMonthInvalid: 'Укажите месяц',
    minSilentDays: 'Молчит дней, от',
    minIdleDays: 'Без движения дней, от',
    daysInvalid: 'Целое число от 0 до 3650',
    tag: 'Метка',
    sort: 'Сортировка',
    reset: 'Сбросить фильтры',
    more: 'Ещё фильтры',
    less: 'Скрыть фильтры',
  },
  // By where a customer came from (CUSTOMER_SOURCES, @amin/contracts).
  sources: {
    ad: 'Реклама',
    referral: 'Рекомендация',
    instagram: 'Instagram',
    whatsapp: 'WhatsApp',
    repeat: 'Повторный',
    other: 'Другое',
  },
  ready: {
    myNew: 'Мои новые',
    silentThreeDays: 'Молчат больше 3 дней',
  },
  saved: {
    title: 'Быстрые фильтры',
    save: 'Сохранить фильтр',
    dialogTitle: 'Новый сохранённый фильтр',
    name: 'Название',
    hint: 'Сохранятся фильтры. Поиск и сортировка не сохраняются. Фильтр видите только вы.',
    submit: 'Сохранить',
    cancel: 'Отмена',
    delete: 'Удалить фильтр «{{name}}»',
    loadFailed: 'Не удалось загрузить сохранённые фильтры.',
    errors: {
      nameTaken: 'Фильтр с таким названием уже есть',
      limitReached: 'Можно сохранить не больше {{max}} фильтров: удалите ненужный',
      notFound: 'Этого фильтра уже нет',
    },
  },
} as const;
```

Создайте `apps/admin/src/deals/deal-counters.tsx`:

```tsx
import type { DealCounts, DealStage } from '@amin/contracts';
import { Button, Group } from '@mantine/core';
import { type DealsAddress, stagesOfView } from './deal-address.js';
import { STAGE_COLOR } from './deal-text.js';
import { useDealsTranslation } from './deals-i18n.js';

/**
 * The counters of the stages of the view (the spec of the CRM, section 8.3): each one switches its
 * stage in the filter of the table, «Все» takes the filter off.
 */
export function DealCounters({
  address,
  counts,
  onChange,
}: {
  address: DealsAddress;
  counts: DealCounts;
  onChange: (next: DealsAddress) => void;
}) {
  const { t } = useDealsTranslation();
  const toggle = (stage: DealStage) =>
    onChange({
      ...address,
      stages: address.stages.includes(stage)
        ? address.stages.filter((other) => other !== stage)
        : [...address.stages, stage],
    });
  return (
    <Group gap="xs" role="group" aria-label={t('counters')}>
      <Button
        size="compact-sm"
        variant={address.stages.length === 0 ? 'filled' : 'default'}
        aria-pressed={address.stages.length === 0}
        onClick={() => onChange({ ...address, stages: [] })}
      >
        {t('total', { value: counts.total })}
      </Button>
      {stagesOfView(address.view).map((stage) => {
        const pressed = address.stages.includes(stage);
        return (
          <Button
            key={stage}
            size="compact-sm"
            color={STAGE_COLOR[stage]}
            variant={pressed ? 'filled' : 'light'}
            aria-pressed={pressed}
            onClick={() => toggle(stage)}
          >
            {t('counter', { stage: t(`stages.${stage}`), value: counts.counts[stage] })}
          </Button>
        );
      })}
    </Group>
  );
}
```

Создайте `apps/admin/src/deals/deals-table.tsx`:

```tsx
import { type DealSort, type DealSummary, formatPhoneNumber } from '@amin/contracts';
import { Anchor, Badge, Table, Text, UnstyledButton } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { customerTitle } from '../conversations/conversation-text.js';
import { formatDateTime } from '../format.js';
import { type DealsAddress, searchOf } from './deal-address.js';
import { amountText, idleDays, NOTHING, STAGE_COLOR, tripDates } from './deal-text.js';
import { useDealsTranslation } from './deals-i18n.js';

/** A column the table can be ordered by. The direction is the order's own, so `aria-sort` is `other`. */
function SortHeader({
  sort,
  current,
  onSort,
  children,
}: {
  sort: DealSort;
  current: DealSort;
  onSort: (sort: DealSort) => void;
  children: ReactNode;
}) {
  const active = sort === current;
  return (
    <Table.Th aria-sort={active ? 'other' : undefined}>
      <UnstyledButton fw={700} fz="sm" onClick={() => onSort(sort)}>
        {children}
        {active && <span aria-hidden="true"> ▾</span>}
      </UnstyledButton>
    </Table.Th>
  );
}

function DealRow({
  deal,
  address,
  selected,
  now,
  onSelect,
}: {
  deal: DealSummary;
  address: DealsAddress;
  selected: boolean;
  now: number;
  onSelect: (id: string) => void;
}) {
  const { t, common } = useDealsTranslation();
  const title = customerTitle(deal.customer, common);
  const { phone } = deal.customer;
  const action = deal.lastAction;
  return (
    <Table.Tr
      bg={selected ? 'var(--mantine-primary-color-light)' : undefined}
      data-selected={selected || undefined}
      style={{ cursor: 'pointer' }}
      onClick={(event) => {
        // The links of the row do their own work.
        if ((event.target as Element).closest('a') === null) onSelect(deal.id);
      }}
    >
      <Table.Td style={{ overflowWrap: 'anywhere' }}>
        <Anchor component={Link} to={{ search: searchOf(address, deal.id).toString() }} fw={600}>
          {title}
        </Anchor>
        {phone !== null && title !== formatPhoneNumber(phone) && (
          <Text size="xs" c="dimmed">
            {formatPhoneNumber(phone)}
          </Text>
        )}
      </Table.Td>
      <Table.Td>
        <Anchor component={Link} to={`/conversations/${deal.conversationId}`} size="sm">
          {common(`conversations.channels.${deal.channel}`)}
        </Anchor>
      </Table.Td>
      <Table.Td>
        <Badge
          variant="light"
          color={STAGE_COLOR[deal.stage]}
          styles={{ label: { overflow: 'visible' } }}
        >
          {t(`stages.${deal.stage}`)}
        </Badge>
        {deal.lostReason !== null && (
          <Text size="xs" c="dimmed">
            {t(`lostReasons.${deal.lostReason}`)}
          </Text>
        )}
      </Table.Td>
      <Table.Td style={{ overflowWrap: 'anywhere' }}>{deal.destination ?? NOTHING}</Table.Td>
      <Table.Td>{tripDates(deal)}</Table.Td>
      <Table.Td>{amountText(deal)}</Table.Td>
      <Table.Td>{deal.assignedManager?.name ?? t('nobody')}</Table.Td>
      <Table.Td>
        {action === null ? (
          NOTHING
        ) : (
          <Text size="sm">
            {t('lastAction', {
              who: action.manager?.name ?? t(`actors.${action.actor}`),
              date: formatDateTime(action.at),
            })}
          </Text>
        )}
      </Table.Td>
      <Table.Td>{idleDays(deal.movedAt, now)}</Table.Td>
    </Table.Tr>
  );
}

/**
 * The table of the deals (the spec of the CRM, section 8.3). The owner asked for a table instead of
 * a kanban: it stays readable with many customers. A click on a row chooses the deal (`?deal=<id>`),
 * the card that opens from it is part 6; the channel leads to the conversation meanwhile.
 */
export function DealsTable({
  deals,
  address,
  selected,
  now,
  onSort,
  onSelect,
}: {
  deals: readonly DealSummary[];
  address: DealsAddress;
  selected: string | null;
  /** When the rows were read: the count of days follows them in a tab left open for days. */
  now: number;
  onSort: (sort: DealSort) => void;
  onSelect: (id: string) => void;
}) {
  const { t } = useDealsTranslation();
  const header = { current: address.sort, onSort };
  return (
    <Table.ScrollContainer minWidth={1100} w="100%">
      <Table striped highlightOnHover aria-label={t('table')}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('columns.customer')}</Table.Th>
            <Table.Th>{t('columns.channel')}</Table.Th>
            <SortHeader sort="stage" {...header}>
              {t('columns.stage')}
            </SortHeader>
            <Table.Th>{t('columns.destination')}</Table.Th>
            <SortHeader sort="tripFrom" {...header}>
              {t('columns.dates')}
            </SortHeader>
            <SortHeader sort="amount" {...header}>
              {t('columns.amount')}
            </SortHeader>
            <Table.Th>{t('columns.assigned')}</Table.Th>
            <Table.Th>{t('columns.lastAction')}</Table.Th>
            <SortHeader sort="moved" {...header}>
              {t('columns.idle')}
            </SortHeader>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {deals.map((deal) => (
            <DealRow
              key={deal.id}
              deal={deal}
              address={address}
              selected={deal.id === selected}
              now={now}
              onSelect={onSelect}
            />
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
```

Создайте `apps/admin/src/pages/deals-page.tsx`:

```tsx
import { Alert, Button, Center, Loader, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { DealCounters } from '../deals/deal-counters.js';
import { addressOf, type DealsAddress, searchOf, uniqueDeals } from '../deals/deal-address.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { DealsTable } from '../deals/deals-table.js';
import { useDealCounts, useDeals } from '../deals/use-deals.js';

/**
 * The «Сделки» section (stage 8, part 5; the spec of the CRM, section 8.3): the counters of the
 * stages and the table of the deals under the filters of the address, page by page. Every signed-in
 * manager sees every deal; by default — their own and nobody's. The list keeps itself up to date
 * (`deal.*`). Loaded on first visit (app.tsx).
 */
export function DealsPage() {
  const { t, common } = useDealsTranslation();
  const [params, setParams] = useSearchParams();
  const address = addressOf(params);
  const selected = params.get('deal');
  const deals = useDeals(address);
  const counts = useDealCounts(address);

  const change = (next: DealsAddress) => setParams(searchOf(next, selected), { replace: true });

  let list: ReactNode;
  if (deals.data === undefined && !deals.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (deals.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(deals.error, common)}
        </Alert>
        <Button onClick={() => void deals.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const rows = uniqueDeals(deals.data.pages);
    list =
      rows.length === 0 ? (
        <Text c="dimmed">{t('empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <DealsTable
            deals={rows}
            address={address}
            selected={selected}
            now={deals.dataUpdatedAt}
            onSort={(sort) => change({ ...address, sort })}
            onSelect={(id) => setParams(searchOf(address, id))}
          />
          {deals.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(deals.error, common)}
            </Alert>
          )}
          {deals.hasNextPage && (
            <Button
              variant="default"
              loading={deals.isFetchingNextPage}
              onClick={() => void deals.fetchNextPage()}
            >
              {t('more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('title')}</Title>
        <Text c="dimmed">{t('intro')}</Text>
      </Stack>
      {counts.data !== undefined && (
        <DealCounters address={address} counts={counts.data} onChange={change} />
      )}
      {counts.data === undefined && counts.isError && (
        <Stack align="flex-start">
          <Alert color="red" role="alert">
            {errorMessage(counts.error, common)}
          </Alert>
          <Button onClick={() => void counts.refetch()}>{common('errors.retry')}</Button>
        </Stack>
      )}
      {list}
    </Stack>
  );
}
```

Внесите правки в существующие файлы:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/admin/src/app.tsx', [
    (
        "const LeadsPage = lazySection(",
        """const DealsPage = lazySection(() =>
  import('./pages/deals-page.js').then((module) => module.DealsPage),
);
const LeadsPage = lazySection(""",
    ),
    (
        """        <Route path="conversations" element={<ConversationsPage />} />\n""",
        """        <Route path="deals" element={<DealsPage />} />
        <Route path="conversations" element={<ConversationsPage />} />\n""",
    ),
])
edit('apps/admin/src/layout/app-layout.tsx', [
    (
        "    { to: '/conversations', label: t('layout.conversations'), end: false },\n",
        """    { to: '/deals', label: t('layout.deals'), end: false },
    { to: '/conversations', label: t('layout.conversations'), end: false },\n""",
    ),
])
edit('apps/admin/src/i18n/ru.ts', [
    ("    home: 'Главная',\n", "    home: 'Главная',\n    deals: 'Сделки',\n"),
])
edit('apps/admin/src/i18n/i18n.ts', [
    (
        "import type { alertsSystem } from './ru-alerts-system.js';\n",
        "import type { alertsSystem } from './ru-alerts-system.js';\nimport type { deals } from './ru-deals.js';\n",
    ),
    (
        "      alertsSystem: typeof alertsSystem;\n",
        """      alertsSystem: typeof alertsSystem;
      /** The «Сделки» section (stage 8, part 5): added when it first opens (deals/deals-i18n.ts). */
      deals: typeof deals;\n""",
    ),
])
print('wired')
PY
```

Expected: `wired`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/deals-page.spec.tsx`

Expected: PASS. Настоящий вывод: `Test Files  1 passed (1)`, `Tests  11 passed (11)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0. Настоящий результат — см. строку 2 таблицы в начале плана.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): the «Сделки» section: counters of the stages, the table, its order and pages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Панель фильтров, сохранённые и готовые фильтры

**Files:**
- Create: `apps/admin/src/deals/commit-input.tsx`, `apps/admin/src/deals/deals-error.ts`, `apps/admin/src/deals/deal-filter-bar.tsx`, `apps/admin/src/deals/deal-saved-filters.tsx`, `apps/admin/src/pages/deals-filters.spec.tsx`
- Modify: `apps/admin/src/pages/deals-page.tsx`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/deals-filters.spec.tsx`:

```tsx
import type { DealFilterView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import {
  addressNow,
  countCalls,
  DEAL,
  lastList,
  listCalls,
  renderAt,
  withDeals,
} from '../test/deals.js';

const FILTER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01';
const SAVED: DealFilterView = {
  id: FILTER,
  name: 'Инстаграм',
  filter: { view: 'open', stages: ['lead'], assignee: 'mine_or_none', channel: 'instagram' },
  createdAt: AT,
};

const ready = () => screen.findByRole('table', { name: 'Сделки' });

/** The filters of the «Сделки» section (stage 8, part 5): the address, saved and ready filters. */
describe('the filters of the «Сделки» section', () => {
  /** The section's file is loaded here: under load the first test would wait for it over 1 s. */
  beforeAll(() => import('./deals-page.js'));

  it('reads the filters from the address of a link', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt('/deals?channel=instagram&destination=Турция&assignee=none&sort=amount');
    await ready();

    expect(lastList(api).get('channel')).toBe('instagram');
    expect(lastList(api).get('destination')).toBe('Турция');
    expect(lastList(api).get('assignee')).toBe('none');
    expect(lastList(api).get('sort')).toBe('amount');
    expect(screen.getByRole('combobox', { name: 'Канал' })).toHaveValue('instagram');
    expect(screen.getByRole('textbox', { name: 'Куда' })).toHaveValue('Турция');
    expect(screen.getByRole('combobox', { name: 'Ответственный' })).toHaveValue('none');
    expect(screen.getByRole('combobox', { name: 'Сортировка' })).toHaveValue('amount');
  });

  it('sends nothing empty or wrong, however the address was written', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt(
      '/deals?q=&destination=&tag=&tripMonth=&channel=&stages=&minSilentDays=&minIdleDays=&before=moved_1_x&sort=price&assignee=someone',
    );
    await ready();

    expect([...lastList(api).keys()].sort()).toEqual(['assignee', 'sort']);
    expect(lastList(api).get('assignee')).toBe('mine_or_none');
    expect(lastList(api).get('sort')).toBe('moved');
    expect(new URLSearchParams(countCalls(api).at(-1)?.search).has('minSilentDays')).toBe(false);
  });

  it('writes a filter into the address, and takes it away without an empty parameter', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();
    await user.click(screen.getByRole('button', { name: 'Ещё фильтры' }));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Канал' }), 'Instagram');
    await waitFor(() => expect(addressNow().get('channel')).toBe('instagram'));
    await waitFor(() => expect(lastList(api).get('channel')).toBe('instagram'));

    const destination = screen.getByRole('textbox', { name: 'Куда' });
    await user.type(destination, 'Турция');
    // Nothing is asked until the manager is done with the field.
    expect(lastList(api).has('destination')).toBe(false);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(lastList(api).get('destination')).toBe('Турция'));
    expect(addressNow().get('destination')).toBe('Турция');

    await user.clear(destination);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(lastList(api).has('destination')).toBe(false));
    expect(screen.getByTestId('address').textContent).not.toContain('destination');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Канал' }), 'Любой');
    await waitFor(() => expect(addressNow().toString()).toBe(''));
  });

  it('searches by what was typed, on leaving the field', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();

    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), '  Айгуль ');
    await user.tab();

    await waitFor(() => expect(lastList(api).get('q')).toBe('Айгуль'));
    expect(addressNow().get('q')).toBe('Айгуль');
  });

  it('does not apply a count of days out of range, and says so', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();
    await user.click(screen.getByRole('button', { name: 'Ещё фильтры' }));
    const before = listCalls(api).length;

    await user.type(screen.getByRole('spinbutton', { name: 'Молчит дней, от' }), '4000');
    await user.tab();

    expect(await screen.findByText('Целое число от 0 до 3650')).toBeInTheDocument();
    expect(listCalls(api)).toHaveLength(before);
    expect(addressNow().has('minSilentDays')).toBe(false);
  });

  it('shows all the deals when asked, keeping that in the address and out of the API', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Ответственный' }), 'Все');

    await waitFor(() => expect(addressNow().get('assignee')).toBe('all'));
    await waitFor(() => expect(lastList(api).has('assignee')).toBe(false));
  });

  it('shows a filter by one manager from a link', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt(`/deals?assignee=${STAFF.id}`);
    await ready();

    expect(lastList(api).get('assignee')).toBe(STAFF.id);
    expect(screen.getByRole('combobox', { name: 'Ответственный' })).toHaveDisplayValue(
      'Один менеджер',
    );
  });

  it('takes the stages off with the view, and shows the counters of the new view', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals?stages=lead');
    await ready();
    expect(lastList(api).getAll('stages')).toEqual(['lead']);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Показать' }), 'Закрытые');

    await waitFor(() => expect(lastList(api).get('view')).toBe('closed'));
    expect(lastList(api).has('stages')).toBe(false);
    expect(addressNow().has('stages')).toBe(false);
    expect(await screen.findByRole('button', { name: 'Вернулся: 0' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Заявка:/ })).not.toBeInTheDocument();
  });

  it('orders by the choice in the list too, and starts the list again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Сортировка' }), 'Новые сделки');

    await waitFor(() => expect(lastList(api).get('sort')).toBe('created'));
    expect(lastList(api).has('before')).toBe(false);
    expect(addressNow().get('sort')).toBe('created');
  });

  it('resets everything but the chosen deal', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt(`/deals?channel=instagram&sort=amount&deal=${DEAL}`);
    await ready();

    await user.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));

    await waitFor(() => expect(addressNow().toString()).toBe(`deal=${DEAL}`));
    await waitFor(() => expect(lastList(api).has('channel')).toBe(false));
    expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).not.toBeInTheDocument();
  });

  it('applies a ready filter', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();

    await user.click(screen.getByRole('button', { name: 'Мои новые' }));
    await waitFor(() => expect(lastList(api).get('assignee')).toBe('me'));
    expect(lastList(api).getAll('stages')).toEqual(['new_contact']);
    expect(screen.getByRole('button', { name: 'Мои новые' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Молчат больше 3 дней' }));
    await waitFor(() => expect(lastList(api).get('minSilentDays')).toBe('3'));
    expect(lastList(api).get('assignee')).toBe('mine_or_none');
    expect(lastList(api).has('stages')).toBe(false);
  });

  it('saves the filters without the search and the order, and shows the new filter', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let saved: DealFilterView[] = [];
    api.on('GET', '/deal-filters', () => ({ status: 200, body: { filters: saved } }));
    api.on('POST', '/deal-filters', () => {
      saved = [SAVED];
      return { status: 200, body: SAVED };
    });
    const { user } = renderAt('/deals?q=Айгуль&sort=amount&channel=instagram&stages=lead');
    await ready();

    await user.click(screen.getByRole('button', { name: 'Сохранить фильтр' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый сохранённый фильтр' });
    const submit = within(dialog).getByRole('button', { name: 'Сохранить' });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /^Название/ }), ' Инстаграм ');
    await user.click(submit);

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === 'POST /api/deal-filters')?.body).toEqual({
        name: 'Инстаграм',
        filter: {
          view: 'open',
          stages: ['lead'],
          assignee: 'mine_or_none',
          channel: 'instagram',
        },
      }),
    );
    expect(await screen.findByRole('button', { name: 'Инстаграм' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('says why a filter was not saved, and keeps the form open', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('POST', '/deal-filters', {
      status: 409,
      body: { statusCode: 409, code: 'DEAL_FILTER_NAME_TAKEN', message: 'Taken' },
    });
    const { user } = renderAt('/deals');
    await ready();

    await user.click(screen.getByRole('button', { name: 'Сохранить фильтр' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый сохранённый фильтр' });
    await user.type(within(dialog).getByRole('textbox', { name: /^Название/ }), 'Инстаграм');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Фильтр с таким названием уже есть',
    );
  });

  it('applies a saved filter over the others: the search goes, the order stays', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('GET', '/deal-filters', { status: 200, body: { filters: [SAVED] } });
    const { user } = renderAt('/deals?q=Айгуль&sort=amount&source=ad');
    await ready();

    await user.click(await screen.findByRole('button', { name: 'Инстаграм' }));

    await waitFor(() => expect(lastList(api).get('channel')).toBe('instagram'));
    expect(lastList(api).getAll('stages')).toEqual(['lead']);
    expect(lastList(api).get('sort')).toBe('amount');
    expect(lastList(api).has('q')).toBe(false);
    expect(lastList(api).has('source')).toBe(false);
    expect(addressNow().has('q')).toBe(false);
  });

  it('deletes a saved filter', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let saved = [SAVED];
    api.on('GET', '/deal-filters', () => ({ status: 200, body: { filters: saved } }));
    api.on('DELETE', `/deal-filters/${FILTER}`, () => {
      saved = [];
      return { status: 204 };
    });
    const { user } = renderAt('/deals');
    await ready();

    await user.click(await screen.findByRole('button', { name: 'Удалить фильтр «Инстаграм»' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Инстаграм' })).not.toBeInTheDocument(),
    );
  });

  it('keeps the ready filters when the saved ones cannot be read, and reads them again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let broken = true;
    api.on('GET', '/deal-filters', () =>
      broken
        ? { status: 500, body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Failed' } }
        : { status: 200, body: { filters: [SAVED] } },
    );
    const { user } = renderAt('/deals');
    await ready();

    expect(
      await screen.findByText('Не удалось загрузить сохранённые фильтры.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Мои новые' })).toBeInTheDocument();
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('button', { name: 'Инстаграм' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/deals-filters.spec.tsx`

Expected: FAIL: панели фильтров ещё нет. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  15 failed | 1 passed (16)`; проходит `sends nothing empty or wrong…`: чтение адреса — задача 1, панель для него не нужна.

- [ ] **Step 3: Написать панель и сохранённые фильтры**

Создайте `apps/admin/src/deals/commit-input.tsx`:

```tsx
import { TextInput, type TextInputProps } from '@mantine/core';
import { useState } from 'react';

/**
 * A field of the filters: what is typed is applied on Enter or on leaving the field, and only when
 * it is valid. Each application is a change of the address and a request, so not on every key. When
 * the address changes on its own (a filter applied, a reset), the field follows it.
 */
export function CommitInput({
  value,
  onCommit,
  isValid,
  invalidText,
  ...input
}: {
  value: string;
  onCommit: (text: string) => void;
  isValid?: (text: string) => boolean;
  invalidText?: string;
} & Omit<TextInputProps, 'value' | 'onChange' | 'error'>) {
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(value);
  }
  const text = draft.trim();
  const valid = text === '' || isValid === undefined || isValid(text);
  const commit = () => {
    if (valid && text !== value) onCommit(text);
  };
  return (
    <TextInput
      {...input}
      value={draft}
      error={valid ? undefined : invalidText}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
      }}
    />
  );
}
```

Создайте `apps/admin/src/deals/deals-error.ts`:

```ts
import { DEAL_FILTERS_MAX, DealFilterErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused change of the saved filters, by the API's code. */
export function dealFilterErrorMessage(
  error: unknown,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  if (isApiRequestError(error, DealFilterErrorCode.nameTaken)) return t('saved.errors.nameTaken');
  if (isApiRequestError(error, DealFilterErrorCode.limitReached)) {
    return t('saved.errors.limitReached', { max: DEAL_FILTERS_MAX });
  }
  if (isApiRequestError(error, DealFilterErrorCode.notFound)) return t('saved.errors.notFound');
  return errorMessage(error, common);
}
```

Создайте `apps/admin/src/deals/deal-filter-bar.tsx`:

```tsx
import {
  CONVERSATION_CHANNELS,
  CUSTOMER_SOURCES,
  CUSTOMER_TAG_MAX,
  DEAL_DESTINATION_MAX,
  DEAL_FILTER_DAYS_MAX,
  DEAL_SORTS,
  DEAL_VIEWS,
  DEALS_SEARCH_MAX,
} from '@amin/contracts';
import { Button, NativeSelect, SimpleGrid, Stack } from '@mantine/core';
import { useState } from 'react';
import { CommitInput } from './commit-input.js';
import {
  ASSIGNEE_ALL,
  ASSIGNEE_DEFAULT,
  type DealsAddress,
  isFilterDays,
  isTripMonth,
} from './deal-address.js';
import { useDealsTranslation } from './deals-i18n.js';

/** Who holds the deals: the choices every manager has. A manager's id comes from a link. */
const ASSIGNEES = [ASSIGNEE_DEFAULT, 'me', 'none', ASSIGNEE_ALL] as const;
const ANY = '';

/**
 * The filters of the table (the spec of the CRM, section 7.1), each written straight into the
 * address. A change of the view takes the stages off: those of the old view may not exist in it.
 */
export function DealFilterBar({
  address,
  onChange,
}: {
  address: DealsAddress;
  onChange: (next: DealsAddress) => void;
}) {
  const { t, common } = useDealsTranslation();
  const known = ASSIGNEES.some((value) => value === address.assignee);
  // The fields used less often take the place of the rows of the table until they are asked for.
  const inUse = [
    address.channel,
    address.source,
    address.destination,
    address.tripMonth,
    address.minSilentDays,
    address.minIdleDays,
    address.tag,
  ].some((value) => value !== undefined);
  const [open, setOpen] = useState(inUse);
  if (inUse && !open) setOpen(true);
  const days = (field: 'minSilentDays' | 'minIdleDays') => ({
    type: 'number',
    min: 0,
    max: DEAL_FILTER_DAYS_MAX,
    value: String(address[field] ?? ''),
    isValid: isFilterDays,
    invalidText: t('filters.daysInvalid'),
    onCommit: (text: string) =>
      onChange({ ...address, [field]: text === '' ? undefined : Number(text) }),
  });
  const text = (field: 'q' | 'destination' | 'tag' | 'tripMonth') => ({
    value: address[field] ?? '',
    onCommit: (value: string) =>
      onChange({ ...address, [field]: value === '' ? undefined : value }),
  });

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm" verticalSpacing="xs">
        <CommitInput
          label={t('filters.search')}
          placeholder={t('filters.searchHint')}
          maxLength={DEALS_SEARCH_MAX}
          {...text('q')}
        />
        <NativeSelect
          label={t('filters.view')}
          data={DEAL_VIEWS.map((value) => ({ value, label: t(`filters.views.${value}`) }))}
          value={address.view}
          onChange={(event) => {
            const view = DEAL_VIEWS.find((value) => value === event.currentTarget.value);
            if (view !== undefined) onChange({ ...address, view, stages: [] });
          }}
        />
        <NativeSelect
          label={t('filters.assignee')}
          data={[
            ...ASSIGNEES.map((value) => ({ value, label: t(`filters.assignees.${value}`) })),
            ...(known ? [] : [{ value: address.assignee, label: t('filters.assignees.one') }]),
          ]}
          value={address.assignee}
          onChange={(event) => onChange({ ...address, assignee: event.currentTarget.value })}
        />
        <NativeSelect
          label={t('filters.sort')}
          data={DEAL_SORTS.map((value) => ({ value, label: t(`sorts.${value}`) }))}
          value={address.sort}
          onChange={(event) => {
            const sort = DEAL_SORTS.find((value) => value === event.currentTarget.value);
            if (sort !== undefined) onChange({ ...address, sort });
          }}
        />
      </SimpleGrid>
      {open && (
        <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm" verticalSpacing="xs">
          <NativeSelect
            label={t('filters.channel')}
            data={[
              { value: ANY, label: t('filters.any') },
              ...CONVERSATION_CHANNELS.map((value) => ({
                value,
                label: common(`conversations.channels.${value}`),
              })),
            ]}
            value={address.channel ?? ANY}
            onChange={(event) =>
              onChange({
                ...address,
                channel: CONVERSATION_CHANNELS.find((value) => value === event.currentTarget.value),
              })
            }
          />
          <NativeSelect
            label={t('filters.source')}
            data={[
              { value: ANY, label: t('filters.any') },
              ...CUSTOMER_SOURCES.map((value) => ({ value, label: t(`sources.${value}`) })),
            ]}
            value={address.source ?? ANY}
            onChange={(event) =>
              onChange({
                ...address,
                source: CUSTOMER_SOURCES.find((value) => value === event.currentTarget.value),
              })
            }
          />
          <CommitInput
            label={t('filters.destination')}
            maxLength={DEAL_DESTINATION_MAX}
            {...text('destination')}
          />
          <CommitInput
            label={t('filters.tripMonth')}
            type="month"
            isValid={isTripMonth}
            invalidText={t('filters.tripMonthInvalid')}
            {...text('tripMonth')}
          />
          <CommitInput label={t('filters.minSilentDays')} {...days('minSilentDays')} />
          <CommitInput label={t('filters.minIdleDays')} {...days('minIdleDays')} />
          <CommitInput label={t('filters.tag')} maxLength={CUSTOMER_TAG_MAX} {...text('tag')} />
        </SimpleGrid>
      )}
      {!inUse && (
        <Button
          size="compact-sm"
          variant="subtle"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setOpen(!open)}
        >
          {t(open ? 'filters.less' : 'filters.more')}
        </Button>
      )}
    </Stack>
  );
}
```

Создайте `apps/admin/src/deals/deal-saved-filters.tsx`:

```tsx
import { DEAL_FILTER_NAME_MAX, type SavedDealFilter } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import {
  type DealsAddress,
  fromSaved,
  READY_FILTERS,
  sameFilter,
  savedFilterOf,
} from './deal-address.js';
import { dealFilterErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useDealFilters, useDeleteDealFilter, useSaveDealFilter } from './use-deals.js';

/** The form that saves the filters of the list under a name: never the search and the order. */
function SaveFilterDialog({ address, onClose }: { address: DealsAddress; onClose: () => void }) {
  const { t, common } = useDealsTranslation();
  const save = useSaveDealFilter();
  const [name, setName] = useState('');
  const trimmed = name.trim();
  return (
    <Modal opened onClose={onClose} title={t('saved.dialogTitle')}>
      <Stack
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed === '') return;
          save.mutate({ name: trimmed, filter: savedFilterOf(address) }, { onSuccess: onClose });
        }}
      >
        <TextInput
          label={t('saved.name')}
          required
          maxLength={DEAL_FILTER_NAME_MAX}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          data-autofocus
        />
        <Text size="sm" c="dimmed">
          {t('saved.hint')}
        </Text>
        {save.error && (
          <Alert color="red" role="alert">
            {dealFilterErrorMessage(save.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('saved.cancel')}
          </Button>
          <Button type="submit" disabled={trimmed === ''} loading={save.isPending}>
            {t('saved.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * The quick filters above the table: the ready ones (constants of the panel), then the manager's
 * own (section 4.2). A click puts one over the filters of the address.
 */
export function DealSavedFilters({
  address,
  onChange,
}: {
  address: DealsAddress;
  onChange: (next: DealsAddress) => void;
}) {
  const { t, common } = useDealsTranslation();
  const filters = useDealFilters();
  const remove = useDeleteDealFilter();
  const [saving, setSaving] = useState(false);
  const apply = (filter: SavedDealFilter) => onChange(fromSaved(filter, address.sort));
  const variantOf = (filter: SavedDealFilter) =>
    sameFilter(address, filter) ? 'filled' : 'default';

  return (
    <Stack gap="xs">
      <Group gap="xs" role="group" aria-label={t('saved.title')}>
        {READY_FILTERS.map(({ key, filter }) => (
          <Button
            key={key}
            size="compact-sm"
            variant={variantOf(filter)}
            aria-pressed={sameFilter(address, filter)}
            onClick={() => apply(filter)}
          >
            {t(`ready.${key}`)}
          </Button>
        ))}
        {filters.data?.filters.map((saved) => (
          <Button.Group key={saved.id}>
            <Button
              size="compact-sm"
              variant={variantOf(saved.filter)}
              aria-pressed={sameFilter(address, saved.filter)}
              onClick={() => apply(saved.filter)}
            >
              {saved.name}
            </Button>
            <Button
              size="compact-sm"
              variant="default"
              disabled={remove.isPending}
              aria-label={t('saved.delete', { name: saved.name })}
              onClick={() => remove.mutate(saved.id)}
            >
              ×
            </Button>
          </Button.Group>
        ))}
        <Button size="compact-sm" variant="subtle" onClick={() => setSaving(true)}>
          {t('saved.save')}
        </Button>
      </Group>
      {filters.data === undefined && filters.isError && (
        <Group gap="xs">
          <Text size="sm" c="red">
            {t('saved.loadFailed')}
          </Text>
          <Button size="compact-sm" variant="default" onClick={() => void filters.refetch()}>
            {common('errors.retry')}
          </Button>
        </Group>
      )}
      {remove.error && (
        <Alert color="red" role="alert">
          {dealFilterErrorMessage(remove.error, t, common)}
        </Alert>
      )}
      {saving && <SaveFilterDialog address={address} onClose={() => setSaving(false)} />}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/pages/deals-page.tsx`:

```tsx
import { Alert, Button, Center, Group, Loader, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { DealCounters } from '../deals/deal-counters.js';
import {
  addressOf,
  type DealsAddress,
  isDefaultAddress,
  searchOf,
  uniqueDeals,
} from '../deals/deal-address.js';
import { DealFilterBar } from '../deals/deal-filter-bar.js';
import { DealSavedFilters } from '../deals/deal-saved-filters.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { DealsTable } from '../deals/deals-table.js';
import { useDealCounts, useDeals } from '../deals/use-deals.js';

/**
 * The «Сделки» section (stage 8, part 5; the spec of the CRM, section 8.3): the counters of the
 * stages, the filters — all of them in the address, so a link shows a colleague the same list —
 * saved and ready filters, and the table of the deals page by page. Every signed-in manager sees
 * every deal; by default — their own and nobody's. The list keeps itself up to date (`deal.*`).
 * Loaded on first visit (app.tsx).
 */
export function DealsPage() {
  const { t, common } = useDealsTranslation();
  const [params, setParams] = useSearchParams();
  const address = addressOf(params);
  const selected = params.get('deal');
  const deals = useDeals(address);
  const counts = useDealCounts(address);

  const change = (next: DealsAddress) => setParams(searchOf(next, selected), { replace: true });

  let list: ReactNode;
  if (deals.data === undefined && !deals.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (deals.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(deals.error, common)}
        </Alert>
        <Button onClick={() => void deals.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const rows = uniqueDeals(deals.data.pages);
    list =
      rows.length === 0 ? (
        <Text c="dimmed">{t('empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <DealsTable
            deals={rows}
            address={address}
            selected={selected}
            now={deals.dataUpdatedAt}
            onSort={(sort) => change({ ...address, sort })}
            onSelect={(id) => setParams(searchOf(address, id))}
          />
          {deals.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(deals.error, common)}
            </Alert>
          )}
          {deals.hasNextPage && (
            <Button
              variant="default"
              loading={deals.isFetchingNextPage}
              onClick={() => void deals.fetchNextPage()}
            >
              {t('more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Stack gap={4}>
        <Group justify="space-between" wrap="nowrap">
          <Title order={2}>{t('title')}</Title>
          {!isDefaultAddress(address) && (
            <Button
              size="compact-sm"
              variant="subtle"
              onClick={() => change(addressOf(new URLSearchParams()))}
            >
              {t('filters.reset')}
            </Button>
          )}
        </Group>
        <Text c="dimmed">{t('intro')}</Text>
      </Stack>
      {counts.data !== undefined && (
        <DealCounters address={address} counts={counts.data} onChange={change} />
      )}
      {counts.data === undefined && counts.isError && (
        <Stack align="flex-start">
          <Alert color="red" role="alert">
            {errorMessage(counts.error, common)}
          </Alert>
          <Button onClick={() => void counts.refetch()}>{common('errors.retry')}</Button>
        </Stack>
      )}
      <DealSavedFilters address={address} onChange={change} />
      <DealFilterBar address={address} onChange={change} />
      {list}
    </Stack>
  );
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/deals-filters.spec.tsx apps/admin/src/pages/deals-page.spec.tsx`

Expected: PASS. Настоящий вывод: `Test Files  2 passed (2)`, `Tests  27 passed (27)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0. Настоящий результат — см. строку 3 таблицы в начале плана.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): the filters of the deals in the address, saved and ready filters

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Подписка на `deal.*`, документы, размер, итоговая сверка

**Files:**
- Create: `apps/admin/src/realtime/realtime-deals.spec.tsx`
- Modify: `apps/admin/src/realtime/use-realtime.ts`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/specs/2026-11-09-crm-funnel-design.md`, `docs/superpowers/plans/2026-11-09-stage-8/README.md`

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/admin/src/realtime/realtime-deals.spec.tsx`:

```tsx
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversation, customer, signedIn, STAFF } from '../test/conversations.js';
import {
  countCalls,
  DEAL,
  DEAL_3,
  dealSummary,
  listCalls,
  MOVED_CURSOR,
  renderAt,
  withDeals,
} from '../test/deals.js';
import type { FetchMock, MockResponse } from '../test/fetch-mock.js';

/** A WebSocket the test drives: it opens and delivers when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  close(): void {}

  send(): void {}

  open(): void {
    this.onopen?.(new Event('open'));
  }

  deliver(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

const latest = () => FakeSocket.instances.at(-1)!;
const CUSTOMER = conversation().customer.id;

async function opened(api: FetchMock): Promise<void> {
  withDeals(api);
  renderAt('/deals');
  await screen.findByRole('table', { name: 'Сделки' });
  await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
  latest().open();
}

/** The deals in the live updates (stage 8, part 5). */
describe('the live updates of the deals', () => {
  /** The section's file is loaded here: under load the first test would wait for it over 1 s. */
  beforeAll(() => import('../pages/deals-page.js'));

  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['deal.created', 'deal.updated'])(
    'reads the list and the counters again on %s',
    async (type) => {
      const api = signedIn(STAFF);
      await opened(api);
      const lists = listCalls(api).length;
      const counts = countCalls(api).length;

      latest().deliver({ type, dealId: DEAL, customerId: CUSTOMER });

      await waitFor(() => expect(listCalls(api)).toHaveLength(lists + 1));
      await waitFor(() => expect(countCalls(api)).toHaveLength(counts + 1));
    },
  );

  it('reads them once for a burst of events', async () => {
    const api = signedIn(STAFF);
    await opened(api);
    const lists = listCalls(api).length;

    for (let i = 0; i < 5; i += 1) {
      latest().deliver({ type: 'deal.updated', dealId: DEAL, customerId: CUSTOMER });
    }

    await waitFor(() => expect(listCalls(api)).toHaveLength(lists + 1));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(listCalls(api)).toHaveLength(lists + 1);
  });

  it('lets a page of «Показать ещё» come, and only then reads the list again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let release: (response: MockResponse) => void = () => undefined;
    api.on('GET', '/deals', (_init, url) =>
      url.searchParams.has('before')
        ? new Promise<MockResponse>((resolve) => {
            release = resolve;
          })
        : { status: 200, body: { deals: [dealSummary()], nextBefore: MOVED_CURSOR } },
    );
    const { user } = renderAt('/deals');
    const table = await screen.findByRole('table', { name: 'Сделки' });
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => expect(listCalls(api).at(-1)?.search).toContain('before='));
    const lists = listCalls(api).length;

    latest().deliver({ type: 'deal.updated', dealId: DEAL, customerId: CUSTOMER });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(listCalls(api)).toHaveLength(lists);

    release({
      status: 200,
      body: {
        deals: [dealSummary({ id: DEAL_3, customer: customer({ name: 'Бакыт', phone: null }) })],
        nextBefore: null,
      },
    });

    expect(await within(table).findByRole('row', { name: /Бакыт/ })).toBeInTheDocument();
    await waitFor(() => expect(listCalls(api).length).toBeGreaterThan(lists));
  });

  it('reads them again after a gap', async () => {
    const api = signedIn(STAFF);
    await opened(api);
    const lists = listCalls(api).length;
    const counts = countCalls(api).length;

    latest().deliver({ type: 'resync' });

    await waitFor(() => expect(listCalls(api)).toHaveLength(lists + 1));
    await waitFor(() => expect(countCalls(api)).toHaveLength(counts + 1));
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/admin/src/realtime/realtime-deals.spec.tsx`

Expected: FAIL: события пока ничего не перечитывают. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  4 failed (4)`. Пятый тест (`lets a page of «Показать ещё» come…`) добавлен после построчной проверки, когда подписка уже была: до правки `batcher` он падал так: `expected [ …(3) ] to have a length of 2 but got 3` — событие отменяло загрузку страницы и читало список заново.

- [ ] **Step 3: Подписать список и счётчики на события, поправить документы**

```bash
python3 - <<'PY'
import re
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/admin/src/realtime/use-realtime.ts', [
    (
        "import { LEADS_KEY, leadKey, leadListsKey } from '../leads/use-leads.js';\n",
        "import { DEALS_KEY, dealCountsKey, dealListsKey } from '../deals/deals-keys.js';\nimport { LEADS_KEY, leadKey, leadListsKey } from '../leads/use-leads.js';\n",
    ),
    (
        "  void client.invalidateQueries({ queryKey: LEADS_KEY });\n",
        "  void client.invalidateQueries({ queryKey: LEADS_KEY });\n  void client.invalidateQueries({ queryKey: DEALS_KEY });\n",
    ),
    (
        """    // The screens of the deals and the customers read these (stage 8, parts 5–8); none yet.
    case 'deal.created':
    case 'deal.updated':
    case 'customer.updated':
      return;
""",
        """    case 'deal.created':
    case 'deal.updated':
      add(dealListsKey());
      add(dealCountsKey());
      return;
    // The card of a customer reads this (stage 8, part 8); nothing yet.
    case 'customer.updated':
      return;
""",
    ),
    ("      add(LEADS_KEY);\n", "      add(LEADS_KEY);\n      add(DEALS_KEY);\n"),
    (
        "/** Events of one moment are read as one: a burst asks each list once, and cancels nothing. */\n",
        "/** Events of one moment are read as one: a burst asks each list once. */\n",
    ),
    (
        """function batcher(client: QueryClient) {
  const keys = new Map<string, readonly unknown[]>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    timer = undefined;
    const all = [...keys.values()];
    keys.clear();
    for (const queryKey of all) void client.invalidateQueries({ queryKey });
  };
  return {
    add: (queryKey: readonly unknown[]) => {
      keys.set(JSON.stringify(queryKey), queryKey);
      timer ??= setTimeout(flush, BATCH_MS);
    },
    stop: () => clearTimeout(timer),
  };
}
""",
        """const DEAL_LISTS = JSON.stringify(dealListsKey());

function batcher(client: QueryClient) {
  const keys = new Map<string, readonly unknown[]>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const add = (queryKey: readonly unknown[]) => {
    keys.set(JSON.stringify(queryKey), queryKey);
    timer ??= setTimeout(flush, BATCH_MS);
  };
  function flush() {
    timer = undefined;
    const all = [...keys];
    keys.clear();
    for (const [id, queryKey] of all) {
      // Reading a list again cancels what is on its way, the page of «Показать ещё» too: the
      // list of the deals waits for that to come, and a stream of events cannot starve it.
      if (id === DEAL_LISTS && client.isFetching({ queryKey }) > 0) add(queryKey);
      else void client.invalidateQueries({ queryKey });
    }
  }
  return { add, stop: () => clearTimeout(timer) };
}
""",
    ),
])

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    (
        "| Заявки | Очередь заявок",
        "| Сделки | Таблица сделок всех написавших клиентов (этап 8): счётчики по стадиям, фильтры в адресе, сохранённые и готовые фильтры, поиск, сортировка, «Показать ещё»; обновляется сама |\n| Заявки | Очередь заявок",
    ),
    (
        "`lead.created`, `lead.updated`, `channel.status`. Соединение требует",
        "`lead.created`, `lead.updated`, `channel.status`, `conversation.handoff`, `system.alerts`, `deal.created`, `deal.updated`, `customer.updated`, `resync`. Соединение требует",
    ),
])

CRM = 'docs/superpowers/specs/2026-11-09-crm-funnel-design.md'
edit(CRM, [
    (
        "### 8.4. Карточка сделки — сбоку",
        """Уточнения части 5 **[решение автора]**:

- Адрес без `assignee` — «мои и ничьи»; «Все» в адресе — `assignee=all`, в API этого значения нет.
- Пустой или неверный параметр адреса отбрасывается при чтении; стадия не из текущего вида тоже; смена вида снимает стадии.
- Счётчики — переключатели, стадий можно выбрать несколько; видны стадии текущего вида.
- Сортировка: заголовки «Стадия», «Даты», «Сумма», «Дней без движения» и выбор «Сортировка» со всеми шестью значениями.
- Текстовые поля применяются по Enter и при уходе из поля.
- Панель: поиск, вид, ответственный, сортировка; остальные поля — по кнопке «Ещё фильтры», открыты, когда заданы.
- Готовые фильтры: «Мои новые» — `assignee=me`, `stages=new_contact`; «Молчат больше 3 дней» — `assignee=mine_or_none`, `minSilentDays=3`.
- Сохранённый фильтр без ответственного означает «Все». Применение заменяет фильтры и снимает поиск, сортировку оставляет. Удаление без подтверждения.
- Фильтр по одному менеджеру работает из адреса; выбора в списке нет: `GET /managers` только у `admin`.
- Клик по строке задаёт `?deal=<id>` и подсвечивает её (панель — часть 6); канал в строке ведёт в диалог.
- Перечитывают список и счётчики `deal.created`, `deal.updated` и `resync`.

### 8.4. Карточка сделки — сбоку""",
    ),
])

# The rows go after the last row of the authors' table, whatever its number is by now.
path = Path(CRM)
text = path.read_text()
marker = '\n\nРешения координатора (пробелы'
if text.count(marker) != 1:
    raise SystemExit('no single place for the decisions of part 5')
head, tail = text.split(marker)
last = int(re.findall(r'^\| (\d+) \|', head, re.M)[-1])
rows = [
    'Вид по умолчанию в адресе и `assignee=all` только в адресе; неверное и пустое отбрасывается при чтении',
    'Счётчики — переключатели нескольких стадий; смена вида снимает стадии',
    'Сортировка заголовками четырёх столбцов и выбором всех шести; `aria-sort` — `other`',
    'Текстовые фильтры применяются по Enter и при уходе из поля',
    'Что значат готовые фильтры; сохранённый фильтр без ответственного — «Все»; применение снимает поиск и оставляет сортировку; удаление без подтверждения',
    'Фильтр по одному менеджеру — только из адреса, пока нет справочника менеджеров для роли `manager`',
    'До части 6 клик по строке только задаёт `?deal=<id>`, канал ведёт в диалог',
    'Экран перечитывает только `deal.*` и `resync`; интерфейс только на русском, как вся админка',
    'Панель: поиск, вид, ответственный, сортировка; остальные поля — по кнопке «Ещё фильтры», открыты, когда заданы',
]
added = ''.join(f'\n| {last + i + 1} | {row} | 8.3 |' for i, row in enumerate(rows))
path.write_text(head + added + marker + tail)

MAP = 'docs/superpowers/plans/2026-11-09-stage-8/README.md'
path = Path(MAP)
text = path.read_text()
marker = '\n\n## 6. Учесть из этапов 1–7'
if text.count(marker) != 1:
    raise SystemExit('no single place for the carry-overs of part 5')
head, tail = text.split(marker)
added = '''
| Часть 5 | Справочника менеджеров для роли `manager` нет (`GET /managers` только у `admin`): он нужен части 6 для выбора ответственного; после него в фильтр «Ответственный» добавить конкретных менеджеров (`assignee=<id>` экран уже понимает) | Часть 6 |
| Часть 5 | `?deal=<id>` уже в адресе и не входит в запросы списка; строка подсвечивается. Панель читает `deal` из адреса, смена фильтров его сохраняет (`searchOf`); канал в строке пока ведёт в диалог | Часть 6 |
| Часть 5 | `customer.updated` таблицу не перечитывает: новое имя и метка видны после следующего `deal.*` или обновления страницы | Часть 8 |
| Часть 5 | На телефоне касание счётчика при фокусе в текстовом поле: `blur` и `click` приходят в одном такте, смена адреса идёт в `startTransition`, обработчик видит старый адрес; значение поля осталось на экране, а в адрес и запрос не вошло. Нужны обновления адреса функцией от текущего значения | Часть 6 |
| Часть 5 | Заголовок сортировки после ухода из текстового поля требует второго нажатия: таблица заменена загрузкой | Часть 6 |
| Часть 5 | Шапка панели на ширине телефона наезжает на заголовок страницы (видно и на «Заявках», не от этой части) | Отдельная мелкая правка |
| Часть 5 | Нестабильные под нагрузкой тесты: `cleanup.int-spec.ts › runs through the queue like any other job` (`active` вместо `completed`), `ai-replies.int-spec.ts` (`later:busy`, причина не установлена) | Отдельная мелкая правка |'''
| Часть 5 | Нажатие «Показать ещё», пока идёт перечитывание после события, отменяет его (`fetchNextPage` с `cancelRefetch`): загруженные строки остаются старыми до следующего `deal.*` или фокуса вкладки | Отдельная мелкая правка |
| Часть 5 | После изменения сделки панель не инвалидирует `dealListsKey()` напрямую, иначе отменится загрузка страницы: `deal.updated` придёт через `batcher` | Часть 6 |
path.write_text(head + added + marker + tail)
print('live and docs updated')
PY
```

Expected: `live and docs updated`.

- [ ] **Step 4: Убедиться, что тест проходит**

Run: `pnpm vitest run apps/admin/src/realtime/realtime-deals.spec.tsx apps/admin/src/realtime/realtime-leads.spec.tsx apps/admin/src/realtime/realtime.spec.tsx`

Expected: PASS. Настоящий вывод: `Test Files  3 passed (3)`, `Tests  16 passed (16)`.

- [ ] **Step 5: Пустой diff по путям AI**

Run: `git diff main -- apps/api packages/contracts | wc -l`

Expected: `0`: эта часть не трогает сервер и контракты, а значит и пути решения 2 карты.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0. Настоящий результат — см. строку 4 таблицы в начале плана.

- [ ] **Step 7: Размер основного файла и проверка в браузере**

```bash
pnpm build > /dev/null && main=$(grep -o 'assets/index-[^"]*\.js' apps/admin/dist/index.html) && echo "$main $(gzip -9 -c "apps/admin/dist/$main" | wc -c)"; ls apps/admin/dist/assets | grep deals-page; grep -l 'Выясняем потребности' apps/admin/dist/assets/index-*.js; bash scripts/e2e-smoke.sh
```

Expected: основной файл — не больше чем на 1 000 байт `gzip -9` больше числа из шага 1 задачи 1; есть файл `deals-page-*.js`; `grep -l` не называет основной файл; `e2e exit: 0 4 passed`, `error lines: 0`. Настоящий вывод после построчной проверки: `assets/index-Dnofftow.js   135394` (+153 байта при пределе 1 000); `deals-page-DoQoDQ92.js` (6 518 байт `gzip -9`); `grep -l` ничего не назвал; `e2e exit: 0 4 passed`, `migrate: "applied":48`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 8: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-09-stage-8/05-deals-screen.md .`

Expected: `20 files, 0 problem(s)`.

- [ ] **Step 9: Коммит**

```bash
git add apps/admin/src docs
git commit -m "feat(admin): the deals keep themselves up to date; the screen of deals in the specs, carry-overs of part 5

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
