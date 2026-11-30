# Этап 10, часть 40 — отель на несколько номеров, отели турфирмы в подборке номеров, «показанный» список, сведения об отеле, время поиска и повтор запроса без ответа

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет список отелей (отели турфирмы в подборке на несколько номеров, список одного отеля на несколько номеров), пределы поиска и запросы к поставщикам, миграция 0080: одна итоговая проверка (opus). Полный `pnpm check` и `pnpm build` — один раз в конце части (задача 7).

**Источник.** `.claude/tasks/task-2.md` (диалог 30.11 `01a21119-…`): первый файл «Ошибки бота» — пункты 2 (`rooms` в `find_hotel_tours`), 3 (подборка, которую клиент не получил), 4 («сведений нет», хотя они есть), 10 (хвост: «Sunday Airlines» и «BLOCK: SCAT»); второй файл «Обратная связь менеджера» — пункт 5 (отели турфирмы на два номера, общий предел поиска 90 с — решение владельца, медленный Crystal Bay — живые запросы координатора 01.12). Раздел 1 первого файла (гала-ужин, доплаты, окончательная цена) — часть 41.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-40` от `main` (`8111b2f5`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», однотипные замены чисел в тестах — командами шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `8111b2f5`)

1. **Отели турфирмы на два номера (отзыв, п. 5).** `#roomsSearch` (`ai-tools.ts`) берёт набор отелей турфирмы так: предложения каждого номера `searchOffers(searchId, ROOM_OFFERS_MAX)` (первые 500 по цене, id предложений поиска) и отметка `one.picks[offer.id] === 'agency_pick'` или `one.agencyNotes[offer.id]` того же поиска. Но `picks` и `agencyNotes` — по id предложений **списка** поиска (`#aiPage`), а у семьи с детьми список изучается (`needsStudy` — есть дети; `#studied`) и, когда в нём есть вариант изучения, сохраняется отдельным поиском (`#storedList`) — под новыми id. Ни одно предложение `searchOffers` с ними не совпадает: набор пуст, `roomsList` ставит после самого дешёвого просто дешёвые. В Белеке сработало: там был номер «2 взрослых» без детей — его список не изучается, id совпали. Во Фукуоке оба номера с детьми (3 взрослых и 3 детей на две семьи) — потеряно всё. Кроме того, даже без изучения `picks` знает только отели первых 8 мест списка этого номера. Неполный ответ Crystal Bay (`partial`, `agency` 0 предложений: отели турфирмы уже были среди обычных и в отдельный запрос не попали — `priced`) причиной не является.
2. **Общий предел поиска.** `SEARCH_DEADLINE_MS = 25_000` (`search-deadline.ts`), провайдер `SEARCH_DEADLINE` (`search-core.module.ts`), читают `SearchService` (окна, поздние страницы `LATER_PAGES_SHARE` 0,6, отели турфирмы и чартеры `AGENCY_WAIT_SHARE` 0,3, «пусто» `EMPTY_LOOK_MS` 8 с, ближние даты `NEAR_DATES_MS` 6 с) и `HotelVariants`. Тесты передают число в конструктор. `search.supplierTimeoutSeconds` — по умолчанию 15, на сервере 30 (диапазон 3–120); один запрос с ожиданием места.
3. **Пределы хода.** `TURN_DEADLINE_MS` 4 мин (`ai-replies.ts`), задание `ai.reply` — `expireInSeconds` 300 по умолчанию (`QUEUE_DEFAULTS`), «печатает…» и продление аренды хода — каждые 20 с (`TYPING_REFRESH_MS`, аренда 60 с), тестовый чат `TEST_CHAT_DEADLINE_MS` 4 мин (задание `ai.test-turn` — 300 с), модель — 25 с на запрос (`MODEL_TIMEOUT_MS`, к поиску не относится), номера одного поиска — `ROOMS_SEARCH_LIMIT_MS` 150 с («после этого номер не начинается»; комментарий «5 × 25 s»). Отдельного предела на вызов инструмента нет. При 90 с на поиск два номера — до 180 с, три — третий начался бы после 150 с и не начался бы вовсе (`rooms_failed`); четыре минуты хода с моделью не хватает. Очереди обновляются при запуске (`createQueue`/`updateQueue`, `queue/pg-boss.ts`).
4. **Транспорт SAMO.** `SamoTransport.call` — один `fetch` в месте ограничителя (`ConcurrencyLimit`), предел времени с ожиданием места, журнал — строка на запрос. Повтора нет. Все вызовы адаптеров — чтение (`SearchTour_*`, `Hotels_*`, `Permissions_*`); `Booking_*` код не вызывает. Медленный справочник отелей идёт с `minTimeoutMs`.
5. **`find_hotel_tours` (п. 2).** `HotelToursInput` без `rooms`, `adults` до `SEARCH_MAX_ADULTS`; поиск отеля — `search(..., { hotel })`, нет на даты — ближние окна, нет и там — `nothing_found` с `HOTEL_NOTHING` («Этого отеля нет в продаже…»). Сборка номеров одного отеля по датам уже есть в `#cityOffers` (`compare_departures`): `combineRooms` по каждой дате. Сообщение сравнения велит отель в нескольких номерах «оформить через менеджера» (перенос части 35b). Список одного отеля (`hotelDatesText`) номеров варианта не показывает.
6. **«Подборка показана» (п. 3).** `#showList`: `before = shown.current(…)` — текущий список диалога, то есть пронумерованный любым ходом, и тем, чей ответ не ушёл (`AiReplies.#queue` — `superseded`, транзакция ответа откатывается). Список уходит сообщениями ИИ с `part_of` = id ответа (`OutgoingMessages.#queueList`; фото — тоже `part_of`, но `type` `image`); сообщения ответа без списка `part_of` не имеют.
7. **`get_hotel_info` (п. 4).** `HotelDetails.forOffer(…, 10 000, 'read')`: страница не успела — `unavailable` (чтение продолжается, повторный вызов присоединяется к нему, `#load`), у поставщика нет — `none`, выключено — `off`. Инструмент на всё, кроме `found`, отвечает `no_info` («Других сведений об этом отеле нет»).
8. **«Sunday Airlines» и «BLOCK: SCAT» (п. 10).** `flight-filter.ts` (часть 34c): SCAT летает чартерами как Sunday Airlines, одна авиакомпания для клиента, названа как в рейсах — то же решение; кода не меняю. Условия «первая линия» и «аквапарк» в поиск не добавляются (переносы).
9. Последняя миграция `main` — 0079 (80 миграций; журнал `when` 0079 — `1795900000000`). Eval — 181 сценарий, предел 200.

## Решения автора

1. **Отели турфирмы в номерах** (отзыв, п. 5): набор — не из выбора отдельных поисков, а из справочника турфирмы по отелям поисков: новый метод `SearchService.agencyHotels(searchId, youngestChild)` — `PriorityHotels.marksFor` по всем отелям поиска (как `#aiPage`), отели «советует» и «в списке» (не «в последнюю очередь»), не «только для взрослых» старше младшего ребёнка компании; заметки — оттуда же. `roomsList` — после самого дешёвого отели турфирмы (сначала «советует первым», затем по цене) не больше `search.priorityPlaces`, затем остальные. Метод добавлен в `AI_SEARCH_METHODS` и тестовый чат.
2. **Общий предел поиска** — настройка `search.deadlineSeconds` (10–180 с, по умолчанию 90 — решение владельца). Провайдер `SEARCH_DEADLINE` — `null` («из настройки»), тесты по-прежнему передают число. Длина предела запоминается при сигнале (`WeakMap`), доли (`AGENCY_WAIT_SHARE`, `LATER_PAGES_SHARE`) — от неё.
3. **`search.supplierTimeoutSeconds`** — по умолчанию 90 (не короче общего предела по умолчанию; запрос, ждавший места, иначе обрывался бы раньше поиска); миграция 0080 поднимает сохранённое значение меньше 90 до 90 и пишет строку в `settings_history` (без менеджера).
4. **Пределы хода**: `TURN_DEADLINE_MS` и `TEST_CHAT_DEADLINE_MS` — 8 мин, задания `ai.reply` и `ai.test-turn` — `expireInSeconds` 600 (`AI_TURN_EXPIRE_SECONDS`); `ROOMS_SEARCH_LIMIT_MS` — 300 с (три номера по 90 с начинаются, пятый — нет). «Печатает…» и аренда продлеваются каждые 20 с — их не трогаю.
5. **Страховочный повтор** — настройка `search.supplierHedgeSeconds` (0–60 с, 0 — без повтора), по умолчанию **7 с**: обычный ответ Crystal Bay — 0,25–1,3 с, ответ Kompas с ожиданием места — 2–3 с (31 запрос по 8 — 9,9 с); 7 с — с запасом больше медленного обычного ответа (повторы зря почти не уходят) и в восемь раз меньше 73 с зависания; при 90 с поиска остаётся 83 с. Повтор — только когда не начали приходить даже заголовки ответа (медленное тело большого ответа не повторяется), не для вызова с `minTimeoutMs` (справочник целиком), не для `Booking_*`; не больше одного; занимает место ограничителя; первый ответ берётся, другой запрос обрывается; оба упали — ошибка первого. Журнал запроса: `repeated: true` (повтор отправлен), `hedged: true` (ответ пришёл с повтора). Счёт для `search done` — `AsyncLocalStorage` (`request-tally.ts`): поля `hedges` и `hedgesAnswered`, если были.
6. **`find_hotel_tours` с `rooms`** (п. 2): `rooms` как у `search_tours` (2–5 номеров, `adults` до `SEARCH_MAX_ADULTS × ROOMS_MAX`); поиск отеля на каждый состав по одному (как `#roomsSearch`), сборка номеров по каждой дате и ночам — общая функция `combineHotelRooms` (`room-search.ts`, ей же пользуется `#cityOffers`); на даты клиента ничего — ближние окна так же; список одного отеля по датам с номерами варианта (строка на номер и «Всего за N номера»). Без `rooms` и с составом от 3 человек `nothing_found` идёт с `party_in_one_room` и сообщением `HOTEL_NOTHING_ONE_ROOM`: «на такой состав в одном номере нет», предложить разместиться в нескольких номерах — не «отеля нет». Сравнение городов: отель в нескольких номерах — `find_hotel_tours` с `rooms` (закрывает перенос части 35b). `get_hotel_variants` для варианта номеров — как было (`rooms_not_supported`): перенос.
7. **Показанный список** (п. 3): `ConversationOffers.sentList` — тексты последнего списка, который ушёл в составе ответа (сообщения ИИ с `part_of`, `type` `text`, не `failed`, последнего `part_of`); `#showList` строит список и считает его прежним, только если его части совпадают с ушедшими. Без `sentList` (миры тестов) — прежнее сравнение с текущим списком. `shown_before` — по-прежнему по текущему списку (перенос).
8. **`get_hotel_info`** (п. 4): `unavailable` — подождать ещё раз (`HOTEL_INFO_RETRY_MS` 15 с: чтение страницы до 15 с), не пришло — `status: 'loading'` и `HOTEL_LOADING`: сведения ещё загружаются — не говорить «нет сведений», ответить по `get_offer_details`, вопрос без ответа — «уточню» и пометка менеджеру, в следующем ходе можно вызвать снова. `none`/`off` — `no_info`, как было.
9. **Миграция 0080** — только значение настройки и строка истории; схема не меняется, снимок — копия 0079 с новыми `id`/`prevId`.
10. **Eval**: `hotelInfo: 'loading'` в мире сценариев; ru-160 (сведения загружаются — не «нет сведений»), ru-161 (отеля на большой состав в одном номере нет — не «отеля нет», предложить номера); предел 200.

## Global Constraints

1. После каждой задачи — `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json` (и `@amin/contracts`, `@amin/admin`, если затронуты), eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ). Полный `pnpm check` и `pnpm build` — один раз в задаче 7.
2. Живые поставщики и модель не используются.
3. Раздел 1 задания (доплаты, гала-ужин, окончательная цена) не трогается.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/40-rooms-hotel-shown-list-search-time.md`, рабочая папка — корень ветки.

---

### Task 1: Настройки времени поиска и повтора; страховочный повтор запроса без ответа в `SamoTransport`

**Files:**
- Modify: `packages/contracts/src/settings.ts` (`search.supplierTimeoutSeconds` 90, `search.deadlineSeconds`, `search.supplierHedgeSeconds`), `packages/contracts/src/settings.spec.ts`
- Modify: `apps/admin/src/i18n/ru.ts` (подписи двух настроек)
- Create: `apps/api/src/suppliers/request-tally.ts`
- Modify: `apps/api/src/suppliers/samo/samo-transport.ts` (`hedgeMs`, `#send`, `#request`), `apps/api/src/suppliers/suppliers.service.ts` (`supplierLimits`)
- Test: `apps/api/test/samo-transport.spec.ts`, `apps/api/src/suppliers/suppliers.service.spec.ts`, `apps/api/src/settings/settings.service.spec.ts`, `apps/api/test/settings-service.int-spec.ts`, `apps/api/test/settings-api.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/test/samo-transport.spec.ts`

Было:

```ts
import { UNDOCUMENTED_AUTH_TEXT } from '../src/suppliers/samo/samo-errors.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
```

Стало:

```ts
import { UNDOCUMENTED_AUTH_TEXT } from '../src/suppliers/samo/samo-errors.js';
import { type RequestTally, tallyRequests } from '../src/suppliers/request-tally.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
```

#### Правка `apps/api/test/samo-transport.spec.ts`

Было:

```ts
    expect(SAMO_TRANSPORT_DEFAULTS).toEqual({
      timeoutMs: 15_000,
      maxConcurrency: 8,
      maxResponseBytes: 32 * 1024 * 1024,
    });
  });
```

Стало:

```ts
    expect(SAMO_TRANSPORT_DEFAULTS).toEqual({
      timeoutMs: 90_000,
      maxConcurrency: 8,
      maxResponseBytes: 32 * 1024 * 1024,
      hedgeMs: 7_000,
    });
  });

  describe('a read not answered in time, sent once more (stage 10, part 40)', () => {
    /** The answer of each request of the method in turn; the last one for the rest. */
    const inTurn = (...replies: Parameters<FakeSamoServer['reply']>[1][]) => {
      let at = 0;
      return () => {
        const reply = replies[Math.min(at, replies.length - 1)]!;
        at += 1;
        return typeof reply === 'function' ? reply({}) : reply;
      };
    };
    const tally = (): RequestTally => ({ hedges: 0, hedgesAnswered: 0 });

    it('takes the answer of the repeat when the first one stays silent, and cancels the first', async () => {
      fake.reply(
        'SearchTour_PRICES',
        inTurn(
          { delayMs: 3_000, json: { SearchTour_PRICES: { from: 'first' } } },
          { json: { SearchTour_PRICES: { from: 'repeat' } } },
        ),
      );
      const counted = tally();
      const started = performance.now();

      const value = await tallyRequests(counted, () =>
        transport({ hedgeMs: 200 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(value).toEqual({ from: 'repeat' });
      expect(performance.now() - started).toBeLessThan(1_500);
      expect(fake.requests).toHaveLength(2);
      expect(await eventually(() => fake.requests[0]!.closed, 1_000)).toBe(true);
      expect(fake.requests[0]!.finished).toBe(false);
      expect(counted).toEqual({ hedges: 1, hedgesAnswered: 1 });
      expect(logger.lines).toHaveLength(1);
      expect(logger.lines[0]).toMatchObject({
        level: 'debug',
        message: 'supplier request',
        fields: { outcome: 'ok', repeated: true, hedged: true },
      });
    });

    it('takes the first answer when it comes while the repeat waits, and cancels the repeat', async () => {
      fake.reply(
        'SearchTour_PRICES',
        inTurn(
          { delayMs: 400, json: { SearchTour_PRICES: { from: 'first' } } },
          { delayMs: 3_000, json: { SearchTour_PRICES: { from: 'repeat' } } },
        ),
      );
      const counted = tally();

      const value = await tallyRequests(counted, () =>
        transport({ hedgeMs: 100 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(value).toEqual({ from: 'first' });
      expect(fake.requests).toHaveLength(2);
      expect(await eventually(() => fake.requests[1]!.closed, 1_000)).toBe(true);
      expect(counted).toEqual({ hedges: 1, hedgesAnswered: 0 });
      expect(logger.lines[0]!.fields).toMatchObject({ outcome: 'ok', repeated: true });
      expect(logger.lines[0]!.fields).not.toHaveProperty('hedged');
    });

    it('sends no repeat when the answer begins in time, for a call of a least time of its own, or with the repeat off', async () => {
      fake.reply('SearchTour_PRICES', { delayMs: 300, json: { SearchTour_PRICES: [] } });
      const counted = tally();

      await tallyRequests(counted, async () => {
        await transport({ hedgeMs: 1_000 }).call('SearchTour_PRICES', z.unknown());
        await transport({ hedgeMs: 100 }).call(
          'SearchTour_PRICES',
          z.unknown(),
          {},
          { minTimeoutMs: 2_000 },
        );
        await transport({ hedgeMs: 0 }).call('SearchTour_PRICES', z.unknown());
      });

      expect(fake.requests).toHaveLength(3);
      expect(counted).toEqual({ hedges: 0, hedgesAnswered: 0 });
      expect(logger.lines.every((line) => line.fields.repeated === undefined)).toBe(true);
    });

    it('sends no repeat of a booking, nor of an answer whose body is slow once it began', async () => {
      fake.reply('Booking_Init', { delayMs: 300, json: { Booking_Init: {} } });
      fake.reply('SearchTour_HOTELS', {
        raw: JSON.stringify({ SearchTour_HOTELS: [] }),
        contentType: 'application/json',
        chunkBytes: 4,
        chunkDelayMs: 40,
      });

      await transport({ hedgeMs: 100 }).call('Booking_Init', z.unknown());
      await transport({ hedgeMs: 100 }).call('SearchTour_HOTELS', z.unknown());

      expect(fake.requests.map((request) => request.action)).toEqual([
        'Booking_Init',
        'SearchTour_HOTELS',
      ]);
    });

    it('waits for the other one when one fails, and fails with the first one’s failure when both do', async () => {
      fake.reply(
        'SearchTour_PRICES',
        inTurn(
          { delayMs: 400, samoError: 5000001, message: 'first failed' },
          { samoError: 5000001, message: 'repeat failed' },
        ),
      );

      const error = await supplierError(
        transport({ hedgeMs: 100 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(fake.requests).toHaveLength(2);
      expect(error.detail).toBe('first failed');
    });

    it('takes a place of the limit for the repeat: none free — the repeat waits, the first answer is taken', async () => {
      fake.reply(
        'SearchTour_PRICES',
        inTurn(
          { delayMs: 500, json: { SearchTour_PRICES: { from: 'first' } } },
          { json: { SearchTour_PRICES: { from: 'repeat' } } },
        ),
      );

      const value = await transport({ hedgeMs: 100, maxConcurrency: 1 }).call(
        'SearchTour_PRICES',
        z.unknown(),
      );

      expect(value).toEqual({ from: 'first' });
      expect(fake.requests).toHaveLength(1);
      expect(fake.maxInFlight).toBe(1);
    });
  });
```

#### Правка `apps/api/src/suppliers/suppliers.service.spec.ts`

Было:

```ts
      maxResponseBytes: SETTINGS['search.supplierMaxResponseMebibytes'].default * 1_048_576,
    });
  });
```

Стало:

```ts
      maxResponseBytes: SETTINGS['search.supplierMaxResponseMebibytes'].default * 1_048_576,
      hedgeMs: SETTINGS['search.supplierHedgeSeconds'].default * 1_000,
    });
    // Stage 10, part 40: a request is not cut before the search's deadline, a repeat after 7 s.
    expect(SAMO_TRANSPORT_DEFAULTS.timeoutMs).toBe(90_000);
    expect(SAMO_TRANSPORT_DEFAULTS.hedgeMs).toBe(7_000);
  });
```

#### Правка `apps/api/src/suppliers/suppliers.service.spec.ts`

Было:

```ts
        'search.supplierMaxResponseMebibytes': 4,
      }),
    );

    expect(limits).toEqual({ timeoutMs: 40_000, maxConcurrency: 1, maxResponseBytes: 4_194_304 });
```

Стало:

```ts
        'search.supplierMaxResponseMebibytes': 4,
        'search.supplierHedgeSeconds': 5,
      }),
    );

    expect(limits).toEqual({
      timeoutMs: 40_000,
      maxConcurrency: 1,
      maxResponseBytes: 4_194_304,
      hedgeMs: 5_000,
    });
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.supplierTimeoutSeconds': 15,
      'search.supplierConcurrency': 8,
```

Стало:

```ts
      'search.supplierTimeoutSeconds': 90,
      'search.deadlineSeconds': 90,
      'search.supplierHedgeSeconds': 7,
      'search.supplierConcurrency': 8,
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.supplierTimeoutSeconds': { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
      'search.supplierConcurrency': { kind: 'integer', min: 1, max: 10, unit: 'count' },
```

Стало:

```ts
      'search.supplierTimeoutSeconds': { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
      'search.deadlineSeconds': { kind: 'integer', min: 10, max: 180, unit: 'seconds' },
      'search.supplierHedgeSeconds': { kind: 'integer', min: 0, max: 60, unit: 'seconds' },
      'search.supplierConcurrency': { kind: 'integer', min: 1, max: 10, unit: 'count' },
```

Числа умолчания `search.supplierTimeoutSeconds` в тестах настроек (15 → 90) — командой:

```bash
sed -i '' "s/get('search.supplierTimeoutSeconds')).toBe(15)/get('search.supplierTimeoutSeconds')).toBe(90)/" apps/api/src/settings/settings.service.spec.ts apps/api/test/settings-service.int-spec.ts
grep -c "toBe(90)" apps/api/src/settings/settings.service.spec.ts apps/api/test/settings-service.int-spec.ts
```

#### Правка `apps/api/test/settings-api.int-spec.ts`

Было:

```ts
        key: 'search.supplierTimeoutSeconds',
        group: 'search',
        value: 15,
        default: 15,
```

Стало:

```ts
        key: 'search.supplierTimeoutSeconds',
        group: 'search',
        value: 90,
        default: 90,
```

#### Правка `apps/admin/src/pages/settings-page.spec.tsx`

Было:

```tsx
    expect(within(timeout).getByTitle('По умолчанию: 15 с')).toBeInTheDocument();
```

Стало:

```tsx
    expect(within(timeout).getByTitle('По умолчанию: 90 с')).toBeInTheDocument();
```

Применение: `node $T/apply-edits.mjs $P 1 . 1`, затем команда `sed` выше.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/test/samo-transport.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -8
pnpm exec vitest run apps/api/src/suppliers/suppliers.service.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm exec vitest run packages/contracts/src/settings.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: `request-tally.js` не найден; `supplierHedgeSeconds` нет в реестре; умолчания прежние.

- [ ] **Step 3: Код**

Создайте `apps/api/src/suppliers/request-tally.ts`:

```ts
import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * What the requests to the suppliers of one piece of work did (stage 10, part 40: the search tells
 * in `search done` how many of its requests SamoTransport sent once more): counted by the transport
 * for whatever work runs them, without passing anything down the adapters.
 */
export interface RequestTally {
  /** Requests sent once more beside one that got no answer in time (SamoTransport's hedge). */
  hedges: number;
  /** Of them, those whose answer was taken. */
  hedgesAnswered: number;
}

const tallies = new AsyncLocalStorage<RequestTally>();

/** Runs `work` with `tally` counting the requests it makes, however deep they are made. */
export function tallyRequests<T>(tally: RequestTally, work: () => Promise<T>): Promise<T> {
  return tallies.run(tally, work);
}

/** A request was sent once more; `answered` — its answer was taken. Outside a tally — nothing. */
export function countHedge(answered: boolean): void {
  const tally = tallies.getStore();
  if (tally === undefined) return;
  if (answered) tally.hedgesAnswered += 1;
  else tally.hedges += 1;
}
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
import { ConcurrencyLimit } from '../concurrency-limit.js';
```

Стало:

```ts
import { ConcurrencyLimit } from '../concurrency-limit.js';
import { countHedge } from '../request-tally.js';
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
  /** Longest answer read, in bytes; a longer one is cut off and fails. */
  maxResponseBytes: number;
}
```

Стало:

```ts
  /** Longest answer read, in bytes; a longer one is cut off and fails. */
  maxResponseBytes: number;
  /**
   * A read whose answer has not begun this long is sent once more beside it (stage 10, part 40:
   * SamoTransport.#send); 0 — never.
   */
  hedgeMs: number;
}

/**
 * Methods never sent twice: they write at the supplier (SAMO's booking). Every other method the
 * code calls reads (`SearchTour_*`, `Hotels_*`, `Permissions_*`).
 */
const NEVER_REPEATED = /^Booking_/;
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
  maxResponseBytes: SETTINGS['search.supplierMaxResponseMebibytes'].default * MEBIBYTE,
});
```

Стало:

```ts
  maxResponseBytes: SETTINGS['search.supplierMaxResponseMebibytes'].default * MEBIBYTE,
  hedgeMs: SETTINGS['search.supplierHedgeSeconds'].default * 1_000,
});
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
      // Nobody waits while a slot is free: the call waits exactly when every slot is taken now.
      if (this.#limit.active >= this.#limit.max) queuedAt = performance.now();
      const value = await this.#limit.run(() => {
        sentAt = performance.now();
        return this.#request(url, action, signal, limits.maxResponseBytes);
      }, signal);
      const parsed = schema.safeParse(value);
      if (!parsed.success) throw this.#unexpected(action, parsed.error);
      this.#logger.debug({ ...fields(), outcome: 'ok' }, 'supplier request');
      return parsed.data;
```

Стало:

```ts
      // Nobody waits while a slot is free: the call waits exactly when every slot is taken now.
      if (this.#limit.active >= this.#limit.max) queuedAt = performance.now();
      // A read only, and not one known to be slow (stage 10, part 40).
      const hedgeMs =
        options.minTimeoutMs === undefined && !NEVER_REPEATED.test(action) ? limits.hedgeMs : 0;
      const got = await this.#send(url, action, signal, limits.maxResponseBytes, hedgeMs, () => {
        sentAt ??= performance.now();
      });
      const parsed = schema.safeParse(got.value);
      if (!parsed.success) throw this.#unexpected(action, parsed.error);
      this.#logger.debug(
        {
          ...fields(),
          outcome: 'ok',
          // Sent once more (stage 10, part 40), and the answer taken that of the repeat.
          ...(got.repeated ? { repeated: true } : {}),
          ...(got.hedged ? { hedged: true } : {}),
        },
        'supplier request',
      );
      return parsed.data;
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
  async #request(
    url: string,
    action: string,
    signal: AbortSignal,
    maxResponseBytes: number,
  ): Promise<unknown> {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      // A redirect would carry the token to wherever it points: it is a failure instead.
      redirect: 'manual',
      signal,
    });
    const status = response.status;
```

Стало:

```ts
  /**
   * The request in a slot of the limit. With `hedgeMs` (stage 10, part 40 — Crystal Bay, the live
   * requests of 2026-12-01: about one request of prices in three gets no answer at all, not even its
   * headers, while the same request sent again at once answers in 0.25–1.3 s; light requests and
   * the connection are fine): a request whose answer has not begun within `hedgeMs` is sent once
   * more beside it, in a slot of its own (it waits for one like any request), the first left
   * running; the first answer that comes is taken and the other request cancelled. One failing —
   * the other is waited for; both failing — the first one's failure. `onSent` — the first is sent.
   */
  #send(
    url: string,
    action: string,
    signal: AbortSignal,
    maxResponseBytes: number,
    hedgeMs: number,
    onSent: () => void,
  ): Promise<{ value: unknown; repeated: boolean; hedged: boolean }> {
    if (hedgeMs <= 0) {
      return this.#limit
        .run(() => {
          onSent();
          return this.#request(url, action, signal, maxResponseBytes);
        }, signal)
        .then((value) => ({ value, repeated: false, hedged: false }));
    }
    return new Promise((resolve, reject) => {
      const own = { first: new AbortController(), repeat: new AbortController() };
      let settled = false;
      let repeated = false;
      let running = 1;
      let timer: NodeJS.Timeout | undefined;
      // The failures are the transport's own (SupplierError) or a signal's reason.
      const failures: { first?: Error; repeat?: Error } = {};
      const attempt = (which: 'first' | 'repeat'): void => {
        const attemptSignal = AbortSignal.any([signal, own[which].signal]);
        this.#limit
          .run(() => {
            if (which === 'first') {
              onSent();
              timer = setTimeout(repeat, hedgeMs);
            }
            return this.#request(url, action, attemptSignal, maxResponseBytes, () => {
              // The answer of the first has begun: no repeat for a body that is only slow.
              if (which === 'first') clearTimeout(timer);
            });
          }, attemptSignal)
          .then(
            (value) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              own[which === 'first' ? 'repeat' : 'first'].abort();
              if (which === 'repeat') countHedge(true);
              resolve({ value, repeated, hedged: which === 'repeat' });
            },
            (error: unknown) => {
              if (settled) return;
              failures[which] = error as Error;
              running -= 1;
              if (which === 'first') clearTimeout(timer);
              if (running > 0) return;
              settled = true;
              reject(failures.first ?? failures.repeat ?? new Error('no answer'));
            },
          );
      };
      const repeat = (): void => {
        if (settled || signal.aborted) return;
        repeated = true;
        running += 1;
        countHedge(false);
        attempt('repeat');
      };
      attempt('first');
    });
  }

  async #request(
    url: string,
    action: string,
    signal: AbortSignal,
    maxResponseBytes: number,
    onHeaders?: () => void,
  ): Promise<unknown> {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      // A redirect would carry the token to wherever it points: it is a failure instead.
      redirect: 'manual',
      signal,
    });
    onHeaders?.();
    const status = response.status;
```

#### Правка `apps/api/src/suppliers/suppliers.service.ts`

Было:

```ts
  const [timeoutSeconds, concurrency, maxMebibytes] = await Promise.all([
    settings.get('search.supplierTimeoutSeconds'),
    settings.get('search.supplierConcurrency'),
    settings.get('search.supplierMaxResponseMebibytes'),
  ]);
  return {
    timeoutMs: timeoutSeconds * 1_000,
    maxConcurrency: concurrency,
    maxResponseBytes: maxMebibytes * MEBIBYTE,
  };
```

Стало:

```ts
  const [timeoutSeconds, concurrency, maxMebibytes, hedgeSeconds] = await Promise.all([
    settings.get('search.supplierTimeoutSeconds'),
    settings.get('search.supplierConcurrency'),
    settings.get('search.supplierMaxResponseMebibytes'),
    settings.get('search.supplierHedgeSeconds'),
  ]);
  return {
    timeoutMs: timeoutSeconds * 1_000,
    maxConcurrency: concurrency,
    maxResponseBytes: maxMebibytes * MEBIBYTE,
    hedgeMs: hedgeSeconds * 1_000,
  };
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
 * (`SAMO_TRANSPORT_DEFAULTS`): 15 s, 2 requests at a time, 32 MiB, 6 requests per search, 5
 * minutes of cache; the AI gets the 8 best offers (spec, section 6).
 */
export const SETTINGS = {
  /** Time for one request to a supplier, the wait for a free slot included. */
  'search.supplierTimeoutSeconds': integerSetting(
    'search',
    { min: 3, max: 120, unit: 'seconds' },
    15,
  ),
```

Стало:

```ts
 * (`SAMO_TRANSPORT_DEFAULTS`): 90 s (stage 10, part 40), 2 requests at a time, 32 MiB, 6 requests
 * per search, 5 minutes of cache; the AI gets the 8 best offers (spec, section 6).
 */
export const SETTINGS = {
  /**
   * Time for one request to a supplier, the wait for a free slot included. Stage 10, part 40: 90 —
   * no shorter than the deadline of a search (`search.deadlineSeconds`): a request that waited for
   * a slot was cut before the search was (Crystal Bay, 30.11: 15 s, on the server 30).
   */
  'search.supplierTimeoutSeconds': integerSetting(
    'search',
    { min: 3, max: 120, unit: 'seconds' },
    90,
  ),
  /**
   * How long the suppliers of one search are waited for, all together (stage 10, part 40 — the
   * owner, 2026-11-30: «общий предел поиска - 90 секунд»; it was 25 s in the code): what has not
   * answered then is cancelled, the search shows what came. A company in several rooms is a search
   * a room, one after another.
   */
  'search.deadlineSeconds': integerSetting('search', { min: 10, max: 180, unit: 'seconds' }, 90),
  /**
   * A read whose answer has not begun this long is sent once more beside it, the first answer of
   * the two taken (stage 10, part 40: SamoTransport — Crystal Bay leaves about one request of prices
   * in three without an answer, the same one again answers within 1.3 s); 0 — never. 7: well above
   * the slowest usual answer (Kompas, waiting for a slot, 2–3 s), far below the 73 s of a request
   * that hangs.
   */
  'search.supplierHedgeSeconds': integerSetting('search', { min: 0, max: 60, unit: 'seconds' }, 7),
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'Сколько ждать ответа поставщика, считая очередь к нему. Запрос дольше считается неудачным.',
        },
```

Стало:

```ts
          hint: 'Сколько ждать ответа поставщика, считая очередь к нему. Запрос дольше считается неудачным. Не меньше общего времени поиска.',
        },
        deadlineSeconds: {
          label: 'Общее время поиска',
          hint: 'Сколько ждать всех поставщиков одного поиска вместе. Что не ответило к этому времени, обрывается, и поиск показывает то, что успело прийти. Подбор на несколько номеров ищет каждый номер отдельно, один за другим.',
        },
        supplierHedgeSeconds: {
          label: 'Повтор запроса без ответа',
          hint: 'Если поставщик за это время не начал отвечать, тот же запрос отправляется ещё раз, первый не обрывается; берётся ответ, который придёт раньше. 0 — не повторять.',
        },
```

Применение: `node $T/apply-step.mjs $P 1 3 .`, затем `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run packages/contracts/src/settings.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
for f in apps/api/test/samo-transport.spec.ts apps/api/test/samo-transport-failures.spec.ts apps/api/src/suppliers/suppliers.service.spec.ts apps/api/src/settings/settings.service.spec.ts apps/admin/src/settings/setting-text.spec.ts apps/admin/src/pages/settings-page.spec.tsx; do echo "== $f"; pnpm exec vitest run $f 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in settings-service settings-api; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts' '*.tsx'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.tsx'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps packages
git commit -m "feat(suppliers): a read not answered in 7 s sent once more, the first answer taken; the deadline of a search and the repeat in the settings; 90 s for a request

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, prettier — чисто.

---

