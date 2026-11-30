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
6. **`find_hotel_tours` с `rooms`** (п. 2): `rooms` как у `search_tours` (2–5 номеров, `adults` до `SEARCH_MAX_ADULTS × ROOMS_MAX`); поиск отеля на каждый состав по одному (как `#roomsSearch`), сборка номеров по каждой дате и ночам — общая функция `combineHotelRooms` (`room-search.ts`, ей же пользуется `#cityOffers`); на даты клиента ничего — ближние окна так же; список одного отеля по датам с номерами варианта (строка на номер и «Всего за N номера»). Без `rooms` и с составом от 4 человек `nothing_found` идёт с `party_in_one_room` и сообщением `HOTEL_NOTHING_ONE_ROOM`: «на такой состав в одном номере нет», предложить разместиться в нескольких номерах — не «отеля нет». Сравнение городов: отель в нескольких номерах — `find_hotel_tours` с `rooms` (закрывает перенос части 35b). `get_hotel_variants` для варианта номеров — как было (`rooms_not_supported`): перенос.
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

### Task 2: Общий предел поиска из настройки, повторы в `search done`, пределы хода, миграция 0080

**Files:**
- Modify: `apps/api/src/search/search-deadline.ts` (замена целиком), `apps/api/src/search/search-core.module.ts`, `apps/api/src/search/search.service.ts` (`#deadlineMs`, `#deadline`, `#shareOf`, `tallyRequests`, `search done`), `apps/api/src/search/hotel-variants.ts`
- Modify: `apps/api/src/ai/ai-replies.ts` (`TURN_DEADLINE_MS`), `apps/api/src/ai/test-chat/test-chat-runner.ts` (`TEST_CHAT_DEADLINE_MS`), `apps/api/src/queue/queues.ts` (`AI_TURN_EXPIRE_SECONDS`), `apps/api/src/ai/ai-tools.ts` (`ROOMS_SEARCH_LIMIT_MS`)
- Create: `apps/api/drizzle/0080_search_request_time.sql`, `apps/api/drizzle/meta/0080_snapshot.json` (копия `0079_snapshot.json` с новыми `id`/`prevId`); Modify: `apps/api/drizzle/meta/_journal.json`
- Test: `apps/api/test/search.int-spec.ts`, `apps/api/src/queue/ai-reply-queue.spec.ts`, `apps/api/src/queue/test-chat-queue.spec.ts`, `apps/api/test/migrate.int-spec.ts`; счётчики миграций — `migrate`, `deals-transfer`, `hotel-tables`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
  /** Stage 10, part 12: the agency's names of the directions; none — absent (its default). */
  'search.directionNames'?: { names: string };
}
```

Стало:

```ts
  /** Stage 10, part 12: the agency's names of the directions; none — absent (its default). */
  'search.directionNames'?: { names: string };
  /** Stage 10, part 40: read only when the service is built without a deadline of its own. */
  'search.deadlineSeconds'?: number;
}
```

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
  /** A service reading `settings` and waiting `deadlineMs` for the suppliers. */
  const serviceWith = (
    settings: Partial<SearchSettings> = {},
    deadlineMs = 5_000,
```

Стало:

```ts
  /** A service reading `settings` and waiting `deadlineMs` for the suppliers (null — the setting). */
  const serviceWith = (
    settings: Partial<SearchSettings> = {},
    deadlineMs: number | null = 5_000,
```

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
  it('never reuses partial results', async () => {
```

Стало:

```ts
  it('waits for the suppliers as long as the setting says when it has no deadline of its own (stage 10, part 40)', async () => {
    crystalFake.reply('SearchTour_PRICES', { delayMs: 1_500 });

    const response = await serviceWith({ 'search.deadlineSeconds': 1 }, null).search(QUERY);
    if (response.kind === 'results') searchIds.push(response.searchId);

    expect(response).toMatchObject({ kind: 'results', partial: true });
    expect(response.kind === 'results' ? response.suppliers[1] : undefined).toMatchObject({
      outcome: 'failed',
      error: 'timeout',
    });
  });

  it('tells in `search done` how many of its requests were sent once more, and answered so (stage 10, part 40)', async () => {
    const real = app.get(SuppliersService);
    const kompas = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: kompasFake.baseUrl, token: new Secret(KOMPAS_TOKEN) },
        logger: { debug: () => undefined, warn: () => undefined },
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, hedgeMs: 200 }),
      }),
    );
    const onlyKompas = {
      searchable: async () =>
        (await real.list())
          .filter((supplier: SupplierState) => supplier.code === 'kompas')
          .map((supplier: SupplierState) => ({ supplier, adapter: kompas })),
    } as unknown as SuppliersService;
    // The first request of prices stays silent (Crystal Bay, 2026-12-01); the same again answers.
    let asked = 0;
    kompasFake.reply('SearchTour_PRICES', (params) => ({
      ...pricesAnswer(params, KOMPAS_HOTELS),
      ...(asked++ === 0 ? { delayMs: 3_000 } : {}),
    }));

    const response = await serviceWith(
      { 'search.maxRequestsPerSearch': 1 },
      5_000,
      onlyKompas,
    ).search(QUERY);
    if (response.kind === 'results') searchIds.push(response.searchId);

    expect(response).toMatchObject({ kind: 'results', partial: false });
    expect(lines.find((line) => line.message === 'search done')?.fields).toMatchObject({
      hedges: 1,
      hedgesAnswered: 1,
    });
  });

  it('never reuses partial results', async () => {
```

#### Правка `apps/api/src/queue/ai-reply-queue.spec.ts`

Было:

```ts
    expect(aiReplyQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'stately',
      heartbeatSeconds: 60,
    });
```

Стало:

```ts
    expect(aiReplyQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'stately',
      heartbeatSeconds: 60,
      // Stage 10, part 40: a search of 90 s a room — two rooms 3 minutes — and the model.
      expireInSeconds: 600,
    });
    expect(TURN_DEADLINE_MS).toBe(8 * 60_000);
    expect(TURN_DEADLINE_MS).toBeLessThan(AI_TURN_EXPIRE_SECONDS * 1_000);
```

#### Правка `apps/api/src/queue/ai-reply-queue.spec.ts`

Было:

```ts
import { describe, expect, it } from 'vitest';
import {
  AI_REPLY_CONCURRENCY,
```

Стало:

```ts
import { describe, expect, it } from 'vitest';
import { TURN_DEADLINE_MS } from '../ai/ai-replies.js';
import {
  AI_REPLY_CONCURRENCY,
  AI_TURN_EXPIRE_SECONDS,
```

#### Правка `apps/api/src/queue/test-chat-queue.spec.ts`

Было:

```ts
import { describe, expect, it } from 'vitest';
import {
  AI_TEST_TURN_QUEUE,
```

Стало:

```ts
import { describe, expect, it } from 'vitest';
import { TEST_CHAT_DEADLINE_MS } from '../ai/test-chat/test-chat-runner.js';
import {
  AI_TEST_TURN_QUEUE,
  AI_TURN_EXPIRE_SECONDS,
```

#### Правка `apps/api/src/queue/test-chat-queue.spec.ts`

Было:

```ts
  it('runs a turn once, within five minutes, and forgets a finished job in an hour', () => {
    expect(AI_TEST_TURN_QUEUE).toBe('ai.test-turn');
    expect(aiTestTurnQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      retryLimit: 0,
      deleteAfterSeconds: 60 * 60,
    });
```

Стало:

```ts
  it('runs a turn once, within ten minutes, and forgets a finished job in an hour', () => {
    expect(AI_TEST_TURN_QUEUE).toBe('ai.test-turn');
    expect(aiTestTurnQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      retryLimit: 0,
      deleteAfterSeconds: 60 * 60,
      // Stage 10, part 40: as a customer's turn.
      expireInSeconds: 600,
    });
    expect(TEST_CHAT_DEADLINE_MS).toBe(8 * 60_000);
    expect(TEST_CHAT_DEADLINE_MS).toBeLessThan(AI_TURN_EXPIRE_SECONDS * 1_000);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_MANNER}` },
    ]);
  });
});
```

Стало:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_MANNER}` },
    ]);
  });

  it('raises a time of a request stored below 90 s to 90, written to the history; 90 and more stays, run again nothing changes (stage 10, part 40)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0079_sales_manner');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    // The server's value (30.11): 30 s.
    await query(
      url,
      "INSERT INTO settings (key, value) VALUES ('search.supplierTimeoutSeconds', '30'::jsonb)",
    );
    const stored = () =>
      query<{ value: unknown }>(
        url,
        "SELECT value FROM settings WHERE key = 'search.supplierTimeoutSeconds'",
      );
    const history = () =>
      query<{ old_value: unknown; new_value: unknown; manager_id: string | null }>(
        url,
        "SELECT old_value, new_value, manager_id FROM settings_history WHERE key = 'search.supplierTimeoutSeconds' ORDER BY created_at",
      );

    const upTo0080 = await migrationsUpTo('0080_search_request_time');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0080.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0080.remove();
    }
    expect(await stored()).toEqual([{ value: 90 }]);
    expect(await history()).toEqual([{ old_value: 30, new_value: 90, manager_id: null }]);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0080_search_request_time.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0080 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0080();
      await client.query(
        "UPDATE settings SET value = '120'::jsonb WHERE key = 'search.supplierTimeoutSeconds'",
      );
      await run0080();
    } finally {
      await client.end();
    }
    expect(await stored()).toEqual([{ value: 120 }]);
    expect(await history()).toHaveLength(1);
  });
});
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
  it('begins no search of a party after 150 seconds: rooms_failed, no sums', async () => {
    const { tools, asked } = world();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => (asked.length >= 1 ? 151_000 : 0));
```

Стало:

```ts
  it('begins no search of a party after 300 seconds: rooms_failed, no sums (stage 10, part 40)', async () => {
    const { tools, asked } = world();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => (asked.length >= 1 ? 301_000 : 0));
```

#### Правка `apps/api/test/ai-turn-tables.int-spec.ts`

Было:

```ts
      { policy: 'stately', retry_limit: 3, expire_seconds: 300, dead_letter: DEAD_LETTER_QUEUE },
```

Стало:

```ts
      // Stage 10, part 40: ten minutes (AI_TURN_EXPIRE_SECONDS).
      { policy: 'stately', retry_limit: 3, expire_seconds: 600, dead_letter: DEAD_LETTER_QUEUE },
```

Счётчики миграций (0080 — 81-я миграция):

```bash
sed -i '' \
  -e "s/{ count: '80' }/{ count: '81' }/" \
  -e 's/{ applied: 80 }/{ applied: 81 }/' \
  -e 's/part 39: 0079\.$/part 39: 0079; part 40: 0080./' \
  -e 's/toEqual({ applied: 29 })/toEqual({ applied: 30 })/' \
  -e 's/toEqual({ applied: 26 })/toEqual({ applied: 27 })/' \
  -e 's/toEqual({ applied: 25 })/toEqual({ applied: 26 })/' \
  -e 's/toEqual({ applied: 20 })/toEqual({ applied: 21 })/' \
  -e 's/toEqual({ applied: 18 })/toEqual({ applied: 19 })/' \
  apps/api/test/migrate.int-spec.ts
sed -i '' \
  -e 's/part 39: 0079\.$/part 39: 0079; part 40: 0080./' \
  -e 's/toEqual({ applied: 34 })/toEqual({ applied: 35 })/' \
  apps/api/test/deals-transfer.int-spec.ts
sed -i '' \
  -e 's/part 39: the manner of the sales (0079)\.$/part 39: the manner of the sales (0079); part 40: the time of a request (0080)./' \
  -e 's/toBe(40);/toBe(41);/' \
  -e 's/{ applied: 40 }/{ applied: 41 }/' \
  apps/api/test/hotel-tables.int-spec.ts
grep -c "count: '81'" apps/api/test/migrate.int-spec.ts; grep -c "part 40: 0080" apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts; grep -c "(0080)" apps/api/test/hotel-tables.int-spec.ts
```

Expected: `4`; `6`, `1`; `1`.

Применение: `node $T/apply-edits.mjs $P 2 . 1`, затем команды счётчиков.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/queue/ai-reply-queue.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm exec vitest run apps/api/src/queue/test-chat-queue.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm exec vitest run apps/api/test/search.int-spec.ts -t "stage 10, part 40" 2>&1 | grep -E "Tests |FAIL|×" | head -6
pnpm exec vitest run apps/api/test/migrate.int-spec.ts -t "stage 10, part 40" 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: `AI_TURN_EXPIRE_SECONDS` нет, пределы прежние; поиск ждёт 5 000 мс вместо настройки (`null` — `NaN`), поля `hedges` нет; миграции 0080 нет.

- [ ] **Step 3: Код**

Замените содержимое `apps/api/src/search/search-deadline.ts`:

```ts
import { SETTINGS } from '@amin/contracts';

/**
 * How long the suppliers of a search are waited for, all together, by default: the setting
 * `search.deadlineSeconds` (stage 10, part 40 — the owner, 2026-11-30: 90 s; it was 25 s here). A
 * request still running then is cancelled and counts as `timeout`. A module of its own (stage 9,
 * part 6): the variants of a hotel wait as long, and the search studies them — the search and the
 * variants must not import each other.
 */
export const SEARCH_DEADLINE_MS = SETTINGS['search.deadlineSeconds'].default * 1_000;
/**
 * The token of the deadline: the application gives null — the setting in force at each search —,
 * a test a number of its own.
 */
export const SEARCH_DEADLINE = Symbol('SEARCH_DEADLINE');
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
import { SEARCH_DEADLINE, SEARCH_DEADLINE_MS, SearchService } from './search.service.js';
```

Стало:

```ts
import { SEARCH_DEADLINE, SearchService } from './search.service.js';
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },
```

Стало:

```ts
    // The setting `search.deadlineSeconds` at each search (stage 10, part 40).
    { provide: SEARCH_DEADLINE, useValue: null },
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import { SEARCH_DEADLINE } from './search-deadline.js';
```

Стало:

```ts
import { SEARCH_DEADLINE, SEARCH_DEADLINE_MS } from './search-deadline.js';
import { type RequestTally, tallyRequests } from '../suppliers/request-tally.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
 * The share of the search's deadline the request of the agency's hotels of a window may take
 * (stage 10, part 2): the window has answered — 7,5 s of 25 s; a later answer is a failure.
 */
```

Стало:

```ts
 * The share of the search's deadline the request of the agency's hotels of a window may take
 * (stage 10, part 2): the window has answered — 7,5 s of 25 s (stage 10, part 40: 27 s of 90); a
 * later answer is a failure.
 */
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number,
    @Inject(HotelMatches) private readonly hotels: Pick<HotelMatches, 'canonicalMany'>,
```

Стало:

```ts
    // Null — the setting `search.deadlineSeconds` (stage 10, part 40); a test's number.
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number | null,
    @Inject(HotelMatches) private readonly hotels: Pick<HotelMatches, 'canonicalMany'>,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /** What empty searches were looked into (stage 10, part 9), by their request, for the cache. */
  readonly #looks = new Map<string, { at: number; look: EmptyLook }>();
```

Стало:

```ts
  /** What empty searches were looked into (stage 10, part 9), by their request, for the cache. */
  readonly #looks = new Map<string, { at: number; look: EmptyLook }>();
  /** The length of each deadline of a search, by its signal: the shares of it (#shareOf). */
  readonly #deadlines = new WeakMap<AbortSignal, number>();

  /** The deadline of a search now: a test's, else the setting (stage 10, part 40). */
  async #deadlineMs(): Promise<number> {
    return this.deadlineMs ?? (await this.settings.get('search.deadlineSeconds')) * 1_000;
  }

  /** A signal that aborts `ms` from now; its length is kept for the shares of it. */
  #deadline(ms: number): AbortSignal {
    const signal = AbortSignal.timeout(ms);
    this.#deadlines.set(signal, ms);
    return signal;
  }

  /** `share` of the length of `deadline`, in ms (of the default, for a signal made elsewhere). */
  #shareOf(deadline: AbortSignal, share: number): number {
    return Math.round((this.#deadlines.get(deadline) ?? SEARCH_DEADLINE_MS) * share);
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    // The suppliers asked (the main one first, the others when it has no offer of the request).
    const poll = async (): Promise<{
```

Стало:

```ts
    const deadlineMs = await this.#deadlineMs();
    // The requests sent once more (stage 10, part 40: SamoTransport), for `search done`.
    const tally: RequestTally = { hedges: 0, hedgesAnswered: 0 };
    // The suppliers asked (the main one first, the others when it has no offer of the request).
    const poll = async (): Promise<{
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        deadline: AbortSignal.timeout(this.deadlineMs),
        pagesUntil: performance.now() + this.deadlineMs * LATER_PAGES_SHARE,
```

Стало:

```ts
        deadline: this.#deadline(deadlineMs),
        pagesUntil: performance.now() + deadlineMs * LATER_PAGES_SHARE,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const { outcomes, found, othersSkipped } = byDays
      ? await this.#byDaysSearches.run(poll)
      : await poll();
```

Стало:

```ts
    const tallied = () => tallyRequests(tally, poll);
    const { outcomes, found, othersSkipped } = byDays
      ? await this.#byDaysSearches.run(tallied)
      : await tallied();
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        ...(retried === 0 ? {} : { retried }),
        // The towns of the direction asked of the suppliers (stage 10, part 34a).
```

Стало:

```ts
        ...(retried === 0 ? {} : { retried }),
        // The requests sent once more, and those answered so (stage 10, part 40).
        ...(tally.hedges === 0
          ? {}
          : { hedges: tally.hedges, hedgesAnswered: tally.hedgesAnswered }),
        // The towns of the direction asked of the suppliers (stage 10, part 34a).
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const deadline = AbortSignal.timeout(Math.min(this.deadlineMs, EMPTY_LOOK_MS));
```

Стало:

```ts
    const deadline = AbortSignal.timeout(Math.min(await this.#deadlineMs(), EMPTY_LOOK_MS));
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const deadline = AbortSignal.timeout(Math.min(this.deadlineMs, NEAR_DATES_MS));
```

Стало:

```ts
    const deadline = AbortSignal.timeout(Math.min(await this.#deadlineMs(), NEAR_DATES_MS));
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    // The windows have answered: the agency's hotels hold the list a share of the deadline at most.
    const wait = AbortSignal.any([
      deadline,
      AbortSignal.timeout(Math.round(this.deadlineMs * AGENCY_WAIT_SHARE)),
    ]);
```

Стало:

```ts
    // The windows have answered: the agency's hotels hold the list a share of the deadline at most.
    const wait = AbortSignal.any([
      deadline,
      AbortSignal.timeout(this.#shareOf(deadline, AGENCY_WAIT_SHARE)),
    ]);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    spare.left -= 1;
    const wait = AbortSignal.any([
      deadline,
      AbortSignal.timeout(Math.round(this.deadlineMs * AGENCY_WAIT_SHARE)),
    ]);
```

Стало:

```ts
    spare.left -= 1;
    const wait = AbortSignal.any([
      deadline,
      AbortSignal.timeout(this.#shareOf(deadline, AGENCY_WAIT_SHARE)),
    ]);
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number,
```

Стало:

```ts
    // Null — the setting `search.deadlineSeconds` (stage 10, part 40); a test's number.
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number | null,
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
    const own = AbortSignal.timeout(this.deadlineMs);
```

Стало:

```ts
    const own = AbortSignal.timeout(
      this.deadlineMs ?? (await this.settings.get('search.deadlineSeconds')) * 1_000,
    );
```

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
/**
 * The longest a turn may run: within the five minutes of the job (`expireInSeconds` of ai.reply).
 * The worst pass is 12 requests to the model of 25 s each and searches of 30 s; a longer one fails.
 */
export const TURN_DEADLINE_MS = 4 * 60_000;
```

Стало:

```ts
/**
 * The longest a turn may run: within the ten minutes of the job (`expireInSeconds` of ai.reply,
 * AI_TURN_EXPIRE_SECONDS). Stage 10, part 40: a search waits for its suppliers 90 s
 * (`search.deadlineSeconds`), a company in two rooms is two searches one after another (3 minutes),
 * and the model's steps come on top; a longer turn fails.
 */
export const TURN_DEADLINE_MS = 8 * 60_000;
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
/**
 * The longest a turn of the test may run: within the five minutes of the job (`expireInSeconds` of
 * ai.test-turn), as a customer's turn (TURN_DEADLINE_MS of AiReplies).
 */
export const TEST_CHAT_DEADLINE_MS = 4 * 60_000;
```

Стало:

```ts
/**
 * The longest a turn of the test may run: within the ten minutes of the job (`expireInSeconds` of
 * ai.test-turn), as a customer's turn (TURN_DEADLINE_MS of AiReplies; stage 10, part 40).
 */
export const TEST_CHAT_DEADLINE_MS = 8 * 60_000;
```

#### Правка `apps/api/src/queue/queues.ts`

Было:

```ts
export const AI_REPLY_HEARTBEAT_SECONDS = 60;
```

Стало:

```ts
export const AI_REPLY_HEARTBEAT_SECONDS = 60;
/**
 * How long a job of a turn of the AI may run (stage 10, part 40): longer than the eight minutes of
 * the turn itself (TURN_DEADLINE_MS) — a search of 90 s a room, and the model.
 */
export const AI_TURN_EXPIRE_SECONDS = 600;
```

#### Правка `apps/api/src/queue/queues.ts`

Было:

```ts
  ...defineQueue<AiReplyJob>(AI_REPLY_QUEUE, {
    policy: 'stately',
    heartbeatSeconds: AI_REPLY_HEARTBEAT_SECONDS,
  }),
```

Стало:

```ts
  ...defineQueue<AiReplyJob>(AI_REPLY_QUEUE, {
    policy: 'stately',
    heartbeatSeconds: AI_REPLY_HEARTBEAT_SECONDS,
    expireInSeconds: AI_TURN_EXPIRE_SECONDS,
  }),
```

#### Правка `apps/api/src/queue/queues.ts`

Было:

```ts
export const aiTestTurnQueue = defineQueue<AiTestTurnJob>(AI_TEST_TURN_QUEUE, {
  retryLimit: 0,
  deleteAfterSeconds: 60 * 60,
});
```

Стало:

```ts
export const aiTestTurnQueue = defineQueue<AiTestTurnJob>(AI_TEST_TURN_QUEUE, {
  retryLimit: 0,
  deleteAfterSeconds: 60 * 60,
  expireInSeconds: AI_TURN_EXPIRE_SECONDS,
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** After this long (ms) from the first search of the rooms none is begun: the turn's limit is 240 s. */
const ROOMS_SEARCH_LIMIT_MS = 150_000;
```

Стало:

```ts
/**
 * After this long (ms) from the first search of the rooms none is begun (stage 10, part 40: the
 * searches of 90 s each — three rooms begin, a fifth does not; the turn's limit is 480 s).
 */
const ROOMS_SEARCH_LIMIT_MS = 300_000;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      // so the searches of five parties at once would run out of time behind each other. At most
      // ROOMS_MAX searches of SEARCH_DEADLINE_MS each: 5 × 25 s.
```

Стало:

```ts
      // so the searches of five parties at once would run out of time behind each other. At most
      // ROOMS_MAX searches of `search.deadlineSeconds` each, none begun after ROOMS_SEARCH_LIMIT_MS.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        // Past the limit no party is begun: the turn has 240 s, and the rest is the answer.
```

Стало:

```ts
        // Past the limit no party is begun: the turn has 480 s, and the rest is the answer.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            // Past the limit no city is begun (the turn has 240 s): told as not answered.
```

Стало:

```ts
            // Past the limit no city is begun (the turn has 480 s): told as not answered.
```

#### Правка `packages/contracts/src/ai-test-chat.ts`

Было:

```ts
export const TEST_CHAT_WAIT_MS = 5 * 60_000;
```

Стало:

```ts
export const TEST_CHAT_WAIT_MS = 10 * 60_000;
```

К комментарию над константой добавить: «Not less than `TEST_CHAT_DEADLINE_MS` (8 min) and the job `ai.test-turn` (600 s), stage 10, part 40.» (turn дольше 5 минут иначе читался бы как `failed` с `timeout`).

#### Правка `packages/contracts/src/ai-test-chat.spec.ts`

Было:

```ts
    expect(TEST_CHAT_WAIT_MS).toBe(5 * 60_000);
```

Стало:

```ts
    expect(TEST_CHAT_WAIT_MS).toBe(10 * 60_000);
```

Создайте `apps/api/drizzle/0080_search_request_time.sql`:

```sql
-- By hand (stage 10, part 40; the owner, 2026-11-30: a search waits for its suppliers 90 s): the
-- time of one request to a supplier (`search.supplierTimeoutSeconds`, its default now 90) stored
-- below 90 - it is 30 on the server - becomes 90, so that a request that waited for a slot is not
-- cut before the search is; the change is written to the history of the settings without a
-- manager. A value of 90 and more stays; run again - nothing changes. No change of the schema.
INSERT INTO "settings_history" ("key", "old_value", "new_value", "manager_id")
SELECT "key", "value", '90'::jsonb, NULL
FROM "settings"
WHERE "key" = 'search.supplierTimeoutSeconds'
  AND jsonb_typeof("value") = 'number'
  AND ("value" #>> '{}')::numeric < 90;--> statement-breakpoint
UPDATE "settings" SET "value" = '90'::jsonb, "updated_by" = NULL
WHERE "key" = 'search.supplierTimeoutSeconds'
  AND jsonb_typeof("value") = 'number'
  AND ("value" #>> '{}')::numeric < 90;
```

Снимок и журнал — командами:

```bash
node -e '
const fs = require("node:fs");
const dir = "apps/api/drizzle/meta";
const snap = JSON.parse(fs.readFileSync(`${dir}/0079_snapshot.json`, "utf8"));
const prev = snap.id;
snap.prevId = prev;
snap.id = "4f2a7c19-8e3b-4d60-a1c5-0080b7e2d9a4";
fs.writeFileSync(`${dir}/0080_snapshot.json`, JSON.stringify(snap, null, 2) + "\n");
const journal = JSON.parse(fs.readFileSync(`${dir}/_journal.json`, "utf8"));
journal.entries.push({ idx: 80, version: "7", when: 1796000000000, tag: "0080_search_request_time", breakpoints: true });
fs.writeFileSync(`${dir}/_journal.json`, JSON.stringify(journal, null, 2) + "\n");
'
tail -8 apps/api/drizzle/meta/_journal.json
```

Применение: `node $T/apply-step.mjs $P 2 3 .`, `node $T/apply-edits.mjs $P 2 . 3`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in src/queue/ai-reply-queue.spec.ts src/queue/test-chat-queue.spec.ts src/queue/queues.spec.ts src/search/hotel-variants.spec.ts src/search/search-offers-scope.spec.ts src/ai/ai-rooms-tool.spec.ts; do echo "== $f"; pnpm exec vitest run apps/api/$f 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in search migrate deals-transfer hotel-tables search-pages search-agency search-calendar-days; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(search): the deadline of a search from the setting, 90 s; the requests sent once more in search done; the turn and its job longer; migration 0080 - a request 90 s

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, prettier — чисто.

---

### Task 3: Отели турфирмы в подборке на несколько номеров — по справочнику, а не по выбору отдельного поиска

**Files:**
- Modify: `apps/api/src/search/search.service.ts` (`AgencyHotel`, `agencyHotels`), `apps/api/src/ai/room-search.ts` (`roomsList`), `apps/api/src/ai/ai-tools.ts` (`AI_SEARCH_METHODS`, `#roomsSearch`), `apps/api/src/ai/test-chat/test-chat-tools.ts`
- Create: `apps/api/src/ai/ai-rooms-agency.spec.ts`
- Test: `apps/api/src/ai/room-search.spec.ts`, `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`, `apps/api/test/search.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-rooms-agency.spec.ts`:

```ts
import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import { toOfferSummary } from '../search/search-store.js';
import type { AgencyHotel, AiSearchResults } from '../search/search.service.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The agency's hotels in the list of a company in several rooms (stage 10, part 40 — Phu Quoc of
 * 30.11, two families with children, Crystal Bay answering in part: seven of the agency's hotels
 * had both rooms, none was listed). The list of a family is stored under ids of its own, so the
 * choice of each room's search names none of the offers the rooms are put together of.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

const stored = (searchId: string, hotel: string, price: number, adults: number): StoredOffer => ({
  id: `${searchId}-${hotel}`,
  searchId,
  rank: 1,
  supplierId: 'cb',
  supplierCode: 'crystalbay',
  externalOfferId: `0x${hotel}`,
  request: {},
  hotelExternalId: hotel,
  hotelName: hotel,
  resortExternalId: 'r',
  resortName: 'Фукуок',
  stars: 5,
  category: '5*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2027-01-09',
  nights: 7,
  adults,
  childrenAges: adults === 2 ? [5] : [9],
  price,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: { tour: 'VN: Фукуок из Бишкека (BLOCK: SCAT)' },
  hotelKey: `cb:${hotel}`,
  createdAt: new Date('2026-11-30T00:00:00.000Z'),
});

/** Twelve hotels with both rooms; the agency's three the dearest — past the 8 places by price. */
const HOTELS = [
  'Cheap',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Muong Thanh Luxury',
  'Mercury',
  'Wyndham Grand',
];
const AGENCY: ReadonlyMap<string, AgencyHotel> = new Map([
  [
    'cb:Muong Thanh Luxury',
    { mark: 'first', note: 'турфирма советует в первую очередь', pick: true },
  ],
  ['cb:Mercury', { mark: 'listed', note: 'семейный', pick: true }],
  ['cb:Wyndham Grand', { mark: 'listed', note: 'в списке турфирмы', pick: true }],
  // Advised last: its note is told, it takes no place of the agency.
  ['cb:Nine', { mark: 'last', note: 'турфирма советует в последнюю очередь', pick: false }],
]);
const OFFERS: Record<string, StoredOffer[]> = {
  family: HOTELS.map((hotel, at) => stored('family', hotel, 3_000 + at * 100, 2)),
  pair: HOTELS.map((hotel, at) => stored('pair', hotel, 2_000 + at * 100, 1)),
};

function world() {
  const youngest: (number | null)[] = [];
  let listed: StoredOffer[] = [];
  let numbered: readonly string[] = [];
  const results = (query: SearchQuery): AiSearchResults => {
    const searchId = query.adults === 2 ? 'family' : 'pair';
    const offers = OFFERS[searchId]!;
    return {
      kind: 'results',
      searchId,
      // Crystal Bay did not answer in full (30.11: `timeout`, `partial`).
      partial: true,
      cached: false,
      searchedAt: '2026-11-30T00:00:00.000Z',
      suppliers: [],
      total: offers.length,
      offers: offers.map((offer) => toOfferSummary(offer)),
      // The choice of the family's list — under the ids of its own stored list.
      picks: { 'list-1': 'agency_pick', 'list-2': 'agency_pick' },
      agencyNotes: { 'list-1': 'турфирма советует в первую очередь' },
    };
  };
  const tools = new AiTools(
    {
      search: (query) => Promise.resolve(results(query)),
      searchOffers: (searchId) => Promise.resolve(OFFERS[searchId] ?? []),
      aiList: (_searchId, offers) => {
        listed = offers.map((offer, at) => ({ ...offer, id: `l${at + 1}`, rank: at + 1 }));
        return Promise.resolve(listed);
      },
      agencyHotels: (_searchId, child) => {
        youngest.push(child);
        return Promise.resolve(new Map(AGENCY));
      },
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = ids;
        return Promise.resolve(new Map(ids.map((id, at) => [id, at + 1])));
      },
      find: unused,
      current: () =>
        Promise.resolve(
          numbered.map((id, at): ShownOffer => {
            const offer = listed.find((one) => one.id === id)!;
            return { ...offer, number: at + 1, list: 1, index: at + 1, current: true };
          }),
        ),
    },
    settings,
    { create: unused },
    { active: () => Promise.resolve(new Map()) },
  );
  return { tools, youngest };
}

const SEARCH = {
  departure: null,
  country: 'Вьетнам',
  resorts: [],
  check_in_from: '2027-01-09',
  check_in_to: '2027-01-09',
  nights_from: 7,
  nights_to: 7,
  adults: 3,
  children_ages: [5, 9],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Фукуок',
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: [
    { adults: 2, children_ages: [5] },
    { adults: 1, children_ages: [9] },
  ],
  return_date: null,
  must_include: null,
  occasion: null,
};

describe('the agency’s hotels in the list of several rooms (stage 10, part 40)', () => {
  it('lists the agency’s hotels that have every room after the cheapest, the supplier answering in part', async () => {
    const { tools, youngest } = world();

    const result = await tools.call('search_tours', JSON.stringify(SEARCH), context);

    expect(result.output).toMatchObject({ status: 'found', partial: true, rooms: 2 });
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers).toHaveLength(8);
    expect(offers.map((one) => [one['hotel'], one['why']])).toEqual([
      ['Cheap', 'cheapest'],
      ['Two', 'more'],
      ['Three', 'more'],
      ['Four', 'more'],
      ['Five', 'more'],
      ['Muong Thanh Luxury', 'agency_pick'],
      ['Mercury', 'agency_pick'],
      ['Wyndham Grand', 'agency_pick'],
    ]);
    expect(offers.find((one) => one['hotel'] === 'Muong Thanh Luxury')).toMatchObject({
      agency_advice: 'турфирма советует в первую очередь',
    });
    expect(result.list?.text).toContain('Wyndham Grand');
    // The youngest child of the company, for the hotels for adults only.
    expect(youngest).toEqual([5, 5]);
  });

  it('gives the agency’s hotels no places of their own when «cheaper» is asked', async () => {
    const { tools } = world();

    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, cheaper: true }),
      context,
    );

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => one['hotel'])).toEqual([
      'Cheap',
      'Two',
      'Three',
      'Four',
      'Five',
      'Six',
      'Seven',
      'Eight',
    ]);
  });
});

```

#### Правка `apps/api/src/ai/room-search.spec.ts`

Было:

```ts
    expect(roomsList(combos, 2, new Set(['k3'])).map((one) => one.id)).toEqual(['1', '3']);
    expect(roomsList(combos, 2, new Set()).map((one) => one.id)).toEqual(['1', '2']);
  });
```

Стало:

```ts
    expect(roomsList(combos, 2, new Map([['k3', 'listed']])).map((one) => one.id)).toEqual([
      '1',
      '3',
    ]);
    expect(roomsList(combos, 2, new Map()).map((one) => one.id)).toEqual(['1', '2']);
  });

  it('gives the agency’s hotels every place after the cheapest while there are, advised first first, within their places (stage 10, part 40)', () => {
    const combos = [1, 2, 3, 4, 5, 6].map((at) =>
      stored({ id: String(at), hotelKey: `k${at}`, price: at * 100 }),
    );
    const agency = new Map<string, 'first' | 'listed'>([
      ['k4', 'listed'],
      ['k5', 'listed'],
      ['k6', 'first'],
    ]);
    // Four places: the cheapest, then the agency's three — by the sum in the list.
    expect(roomsList(combos, 4, agency).map((one) => one.id)).toEqual(['1', '4', '5', '6']);
    // Three places: the one advised first before the others.
    expect(roomsList(combos, 3, agency).map((one) => one.id)).toEqual(['1', '4', '6']);
    // One place of the agency (`search.priorityPlaces`): the one advised first, then by price.
    expect(roomsList(combos, 4, agency, 1).map((one) => one.id)).toEqual(['1', '2', '3', '6']);
    // The cheapest of the agency's is the cheapest of all: one place.
    expect(roomsList(combos, 2, new Map([['k1', 'listed']])).map((one) => one.id)).toEqual([
      '1',
      '2',
    ]);
  });
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`

Было:

```ts
    nearDates: () => Promise.resolve(undefined),
    searchOffers: () => Promise.resolve([]),
  };
  return { search, asked };
```

Стало:

```ts
    nearDates: () => Promise.resolve(undefined),
    searchOffers: () => Promise.resolve([]),
    agencyHotels: () => Promise.resolve(new Map()),
  };
  return { search, asked };
```

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
      // The panel's search has no notes.
      const panel = await results({ checkIn: { from: daysFromToday(45), to: daysFromToday(51) } });
      expect(panel.agencyNotes).toBeUndefined();
    } finally {
```

Стало:

```ts
      // The panel's search has no notes.
      const panel = await results({ checkIn: { from: daysFromToday(45), to: daysFromToday(51) } });
      expect(panel.agencyNotes).toBeUndefined();
      // Every hotel of the search the agency's list knows (stage 10, part 40: the rooms of a
      // company): advised first, and for adults only — not with a child of 5, with no child.
      const marks = async (youngest: number | null) =>
        [...(await serviceWith().agencyHotels(found.searchId, youngest)).values()]
          .map((hit) => [hit.mark, hit.pick])
          .sort();
      expect(await marks(5)).toEqual([
        ['first', true],
        ['listed', false],
      ]);
      expect(await marks(null)).toEqual([
        ['first', true],
        ['listed', true],
      ]);
    } finally {
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
    searchOffers: () => Promise.resolve([]),
  };
  const fakeOptions: Pick<SearchOptionsService, 'options'> = {
```

Стало:

```ts
    searchOffers: () => Promise.resolve([]),
    agencyHotels: () => Promise.resolve(new Map()),
  };
  const fakeOptions: Pick<SearchOptionsService, 'options'> = {
```

#### Правка `apps/api/src/ai/ai-compare-departures-tool.spec.ts`

Было:

```ts
      // The clock jumps past the limit right after the search began.
      now.mockImplementation(() => (calls++ < 1 ? 1_000_000 : 1_000_000 + 200_000));
```

Стало:

```ts
      // The clock jumps past the limit right after the search began (stage 10, part 40: 300 s).
      now.mockImplementation(() => (calls++ < 1 ? 1_000_000 : 1_000_000 + 400_000));
```

Применение: `node $T/apply-step.mjs $P 3 1 .`, затем `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/ai-rooms-agency.spec.ts 2>&1 | grep -E "Tests |FAIL|AssertionError" | head -6
pnpm exec vitest run apps/api/src/ai/room-search.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: в списке на месте отелей турфирмы — `Six`, `Seven`, `Eight` (`more`); `roomsList` берёт набор, а не отметки.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
export type CandidateOffer = StoredOffer & { hotelLink: string | null };
```

Стало:

```ts
export type CandidateOffer = StoredOffer & { hotelLink: string | null };

/**
 * A hotel of a search the agency's list knows (stage 10, part 40: SearchService.agencyHotels): its
 * mark and its note; `pick` — it takes a place of the agency (not advised last, and not for adults
 * only from an age above the youngest child).
 */
export interface AgencyHotel {
  mark: PriorityHotelMark;
  note: string;
  pick: boolean;
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /**
   * The suppliers `plans` asked at once within `asks.limit` requests (stage 10, part 31: the main
```

Стало:

```ts
  /**
   * The agency's hotels of the search `searchId`, by their hotel keys (stage 10, part 40 — Phu
   * Quoc in two rooms, 30.11: none of the agency's hotels in the list of the rooms, though seven had
   * both): what the agency's list says of every hotel of the search, as the AI's list reads it
   * (#aiPage) — not of the hotels of a list, which holds 8 and, a family's, is stored under ids of
   * its own. `youngestChild` — of the whole company: a hotel for adults only above it takes no place.
   * Unread, or no search — none.
   */
  async agencyHotels(
    searchId: string,
    youngestChild: number | null,
  ): Promise<Map<string, AgencyHotel>> {
    const hotels = new Map<string, AgencyHotel>();
    const search = await this.store.findSearch(searchId);
    if (search === undefined) return hotels;
    let marks: Map<string, PriorityHit>;
    try {
      marks = await this.priority.marksFor(
        search.query.country,
        await this.store.hotelNames(searchId),
      );
    } catch (error) {
      this.logger.warn(
        { err: error },
        'the agency hotels were not read: the list goes without them',
      );
      return hotels;
    }
    for (const [key, hit] of marks) {
      const adultsOnly =
        youngestChild !== null && hit.adultsOnlyFrom !== null && youngestChild < hit.adultsOnlyFrom;
      hotels.set(key, { mark: hit.mark, note: hit.note, pick: hit.mark !== 'last' && !adultsOnly });
    }
    return hotels;
  }

  /**
   * The suppliers `plans` asked at once within `asks.limit` requests (stage 10, part 31: the main
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
/**
 * The list of the rooms' variants (`places` — `search.offersForAi`): the cheapest, then the
 * agency's hotels (`agency` — their hotel keys), then the rest by price; sorted by the sum.
 */
export function roomsList(
  combos: readonly StoredOffer[],
  places: number,
  agency: ReadonlySet<string>,
): StoredOffer[] {
  const first = combos.slice(0, 1);
  const own = combos.filter((one) => agency.has(hotelOf(one)));
```

Стало:

```ts
/**
 * The list of the rooms' variants (`places` — `search.offersForAi`): the cheapest, then the
 * agency's hotels in every place left while there are (stage 10, part 40 — the owner: «нужно
 * максимально больше»; `agency` — their hotel keys and marks: advised first first, then by the sum;
 * `agencyPlaces` at most — `search.priorityPlaces`), then the rest by price; sorted by the sum.
 */
export function roomsList(
  combos: readonly StoredOffer[],
  places: number,
  agency: ReadonlyMap<string, 'first' | 'listed'>,
  agencyPlaces: number = places,
): StoredOffer[] {
  const first = combos.slice(0, 1);
  const rank = (one: StoredOffer): number => (agency.get(hotelOf(one)) === 'first' ? 0 : 1);
  const own = combos
    .filter((one) => agency.has(hotelOf(one)) && !first.includes(one))
    .sort((one, other) => rank(one) - rank(other))
    .slice(0, Math.max(0, agencyPlaces));
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  'nearDates',
  'searchOffers',
] as const satisfies readonly (keyof SearchService)[];
```

Стало:

```ts
  'nearDates',
  'searchOffers',
  'agencyHotels',
] as const satisfies readonly (keyof SearchService)[];
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    // The agency's hotels of the searches, and what the agency says of them (stage 10, part 1).
    const agency = new Set<string>();
    const notes = new Map<string, string>();
    results.forEach((one, at) => {
      for (const offer of offersOf.get(partyKey(parties[at]!)) ?? []) {
        const note = one.agencyNotes?.[offer.id];
        if (one.picks?.[offer.id] !== 'agency_pick' && note === undefined) continue;
        agency.add(roomsHotelOf(offer));
        if (note !== undefined && !notes.has(roomsHotelOf(offer))) {
          notes.set(roomsHotelOf(offer), note);
        }
      }
    });
```

Стало:

```ts
    // The agency's hotels of the searches, and what the agency says of them (stage 10, part 1): by
    // the agency's list over every hotel of each search (stage 10, part 40 — not by the choice of a
    // room's list: a family's is stored under ids of its own, and holds 8 hotels).
    const youngest = query.childrenAges.length === 0 ? null : Math.min(...query.childrenAges);
    const agency = new Map<string, 'first' | 'listed'>();
    const notes = new Map<string, string>();
    for (const one of results) {
      const hotels =
        (await this.search.agencyHotels?.(one.searchId, youngest)) ??
        new Map<string, AgencyHotel>();
      for (const [hotel, hit] of hotels) {
        if (!notes.has(hotel)) notes.set(hotel, hit.note);
        if (hit.pick && hit.mark !== 'last' && !agency.has(hotel)) agency.set(hotel, hit.mark);
      }
    }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const picked = roomsList(combos, pageSize, agency);
```

Стало:

```ts
    const picked = roomsList(
      combos,
      pageSize,
      agency,
      // «Показать дешевле» (stage 10, part 4): the agency's hotels get no places of their own.
      input.cheaper ? 0 : await settingOf(this.settings, 'search.priorityPlaces'),
    );
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.ts`

Было:

```ts
    searchOffers: (searchId, limit, scope) => search.searchOffers(searchId, limit, scope),
  };
```

Стало:

```ts
    searchOffers: (searchId, limit, scope) => search.searchOffers(searchId, limit, scope),
    agencyHotels: (searchId, youngestChild) => search.agencyHotels(searchId, youngestChild),
  };
```

Импорт `PriorityHotelMark` в `search.service.ts`:

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  type OfferPickReason,
  parseDirectionNames,
```

Стало:

```ts
  type OfferPickReason,
  parseDirectionNames,
  type PriorityHotelMark,
```

Импорт `AgencyHotel` в `ai-tools.ts` — рядом с `AiSearchResults`:

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  type AiSearchResults,
```

Стало:

```ts
  type AgencyHotel,
  type AiSearchResults,
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-rooms-agency ai-rooms-tool room-search ai-compare-departures-tool compare-departures test-chat/test-chat-tools ai-tools; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
pnpm exec vitest run apps/api/test/search.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "fix(ai): the agency's hotels of a company in several rooms by the agency's list over every hotel of each room's search, every place after the cheapest while there are

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, prettier — чисто.

---

### Task 4: `find_hotel_tours` с номерами (`rooms`); «на такой состав в одном номере нет»

**Files:**
- Modify: `apps/api/src/ai/room-search.ts` (`combineHotelRooms`), `apps/api/src/ai/offer-list.ts` (`hotelDatesText` — номера варианта), `apps/api/src/ai/ai-tools.ts` (`HotelToursInput.rooms`, `HOTEL_TOURS_DESCRIPTION`, `HOTEL_ROOMS_FOUND`, `HOTEL_ROOMS_NOTHING`, `HOTEL_NOTHING_ONE_ROOM`, `ONE_ROOM_PARTY_FROM`, `#findHotelTours`, `#hotelRooms`, `#cityOffers`, сообщение `compare_departures`)
- Create: `apps/api/src/ai/ai-hotel-rooms-tool.spec.ts`
- Test: `apps/api/src/ai/room-search.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-hotel-rooms-tool.spec.ts`:

```ts
import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelCandidate } from '../search/hotel-finder.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { type StoredOffer, toOfferSummary } from '../search/search-store.js';
import type { AiSearchResponse, SearchOptions } from '../search/search.service.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
import { roomsOf } from './room-search.js';

/*
 * find_hotel_tours of a company in several rooms (stage 10, part 40 — the task of 30.11, point 2:
 * Wyndham Grand Phu Quoc for three adults and three children went as one room, «nothing found», and
 * the bot said the hotel was not on sale even on the nearest dates; for two it was, on 07.01).
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const TODAY = dateIn(SEARCH_TIME_ZONE, new Date());
const CHECK_IN = addDays(TODAY, 40);
const CB = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';

const WYNDHAM: HotelCandidate = {
  key: `${CB}:9001`,
  name: 'Wyndham Grand Phu Quoc',
  stars: '5*',
  resort: 'Фукуок',
  country: 'Вьетнам',
  at: [{ supplierId: CB, hotelExternalId: '9001' }],
  exact: true,
};

/** The price of a room by its party and date: the family of four, and the adult with a child. */
const PRICES: Record<string, number[]> = { '2': [3_000, 2_900], '1': [1_500, 1_450] };

/** What the search has of the hotel: on the customer's dates, on the nearest ones, or nothing. */
type Supply = 'dates' | 'near' | 'none';

function world(supply: Supply, soldFromBishkek = true) {
  const searches: { query: SearchQuery; options: SearchOptions }[] = [];
  const bySearch = new Map<string, StoredOffer[]>();
  let listed: StoredOffer[] = [];
  let numbered: readonly string[] = [];
  const offerOf = (searchId: string, query: SearchQuery, checkIn: string, price: number) => ({
    id: `${searchId}-${checkIn}`,
    searchId,
    rank: 1,
    supplierId: CB,
    supplierCode: 'crystalbay',
    externalOfferId: `0x${searchId}${checkIn}`,
    request: {},
    hotelExternalId: '9001',
    hotelName: 'Wyndham Grand Phu Quoc',
    resortExternalId: 'r',
    resortName: 'Фукуок',
    stars: 5,
    category: '5*',
    room: 'Deluxe',
    meal: 'BB',
    checkIn,
    nights: 7,
    adults: query.adults,
    childrenAges: [...query.childrenAges],
    price,
    currency: 'USD',
    priceKgs: null,
    fxRate: null,
    hotelAvailability: 'yes' as const,
    flightThere: 'yes' as const,
    flightBack: 'yes' as const,
    instantConfirmation: null,
    raw: { tour: 'VN: Фукуок из Бишкека (BLOCK: SCAT)' },
    hotelKey: null,
    createdAt: new Date(),
  });
  const search = (query: SearchQuery, options: SearchOptions = {}): Promise<AiSearchResponse> => {
    searches.push({ query, options });
    // Sold from Almaty only (stage 9, part 3).
    if (!soldFromBishkek && query.departure === 'Бишкек') {
      return Promise.resolve({
        kind: 'unknown',
        field: 'country',
        values: [query.country],
        options: ['Турция'],
      });
    }
    const searchId = `s${searches.length}`;
    const near = options.hotel?.windows !== undefined;
    const sold = (supply === 'dates' && !near) || (supply === 'near' && near);
    const prices = PRICES[String(query.adults)] ?? [];
    const from = near ? options.hotel!.windows![0]!.from : query.checkIn.from;
    const rows = sold
      ? prices.map((price, at) => offerOf(searchId, query, addDays(from, at * 3), price))
      : [];
    bySearch.set(searchId, rows);
    return Promise.resolve({
      kind: 'results',
      searchId,
      partial: false,
      cached: false,
      searchedAt: new Date().toISOString(),
      suppliers: [],
      total: rows.length,
      offers: rows.map((row) => toOfferSummary(row)),
    });
  };
  const tools = new AiTools(
    {
      search,
      departuresTo: () => Promise.resolve(['Алматы']),
      searchOffers: (searchId) => Promise.resolve(bySearch.get(searchId) ?? []),
      aiList: (_searchId, offers) => {
        listed = offers.map((offer, at) => ({ ...offer, id: `l${at + 1}`, rank: at + 1 }));
        return Promise.resolve(listed);
      },
    },
    { options: unused },
    {
      number: (_c, ids) => {
        numbered = ids;
        return Promise.resolve(new Map(ids.map((id, at) => [id, at + 1])));
      },
      find: unused,
      current: () =>
        Promise.resolve(
          numbered.map((id, at): ShownOffer => {
            const offer = [...listed, ...[...bySearch.values()].flat()].find(
              (one) => one.id === id,
            )!;
            return { ...offer, number: at + 1, list: 1, index: at + 1, current: true };
          }),
        ),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { find: () => Promise.resolve([WYNDHAM]) },
  );
  return { tools, searches, listed: () => listed };
}

const ROOMS = [
  { adults: 2, children_ages: [5, 7] },
  { adults: 1, children_ages: [9] },
];
const ask = (tools: AiTools, extra: Record<string, unknown> = {}) =>
  tools.call(
    'find_hotel_tours',
    JSON.stringify({
      hotel: 'Wyndham Grand',
      country: 'Вьетнам',
      resort: null,
      departure: null,
      check_in_from: CHECK_IN,
      check_in_to: CHECK_IN,
      nights_from: 7,
      nights_to: 7,
      adults: 3,
      children_ages: [5, 7, 9],
      rooms: ROOMS,
      ...extra,
    }),
    CONTEXT,
  );

describe('find_hotel_tours of a company in several rooms (stage 10, part 40)', () => {
  it('searches the hotel for each room and lists its dates with every room, the price the sum', async () => {
    const { tools, searches, listed } = world('dates');

    const result = await ask(tools);

    expect(
      searches.map((one) => [one.query.adults, one.query.childrenAges, one.options.hotel?.key]),
    ).toEqual([
      [2, [5, 7], WYNDHAM.key],
      [1, [9], WYNDHAM.key],
    ]);
    expect(result.output).toMatchObject({ status: 'found', rooms: 2, found: 2 });
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => [one['offer'], one['check_in'], one['price']])).toEqual([
      ['№1', CHECK_IN, formatMoney(4_500, 'USD')],
      ['№2', addDays(CHECK_IN, 3), formatMoney(4_350, 'USD')],
    ]);
    expect(offers[0]!['rooms']).toEqual([
      {
        party: '2 взрослых, 2 ребёнка (5 и 7 лет)',
        room: 'Deluxe',
        meal: 'BB',
        price: formatMoney(3_000, 'USD'),
      },
      {
        party: '1 взрослый, 1 ребёнок (9 лет)',
        room: 'Deluxe',
        meal: 'BB',
        price: formatMoney(1_500, 'USD'),
      },
    ]);
    const text = result.list!.text;
    expect(result.list?.kind).toBe('hotel_dates');
    expect(text).toContain(`Всего за 2 номера: ${formatMoney(4_500, 'USD')}`);
    expect(text).toContain(
      `🛏 2 взрослых, 2 ребёнка (5 и 7 лет): Deluxe, BB - ${formatMoney(3_000, 'USD')}`,
    );
    expect(text).toContain(
      `🛏 1 взрослый, 1 ребёнок (9 лет): Deluxe, BB - ${formatMoney(1_500, 'USD')}`,
    );
    // The offer a lead is made of keeps its rooms (create_lead, as of search_tours).
    expect(roomsOf(listed()[0]!.raw)?.map((part) => part.adults)).toEqual([2, 1]);
  });

  it('looks at the nearest dates of every room when there is none on the customer’s', async () => {
    const { tools, searches } = world('near');

    const result = await ask(tools);

    expect(result.output).toMatchObject({ status: 'found_other_dates', rooms: 2 });
    expect(searches.filter((one) => one.options.hotel?.windows !== undefined)).toHaveLength(2);
  });

  it('says there are no such rooms, not that the hotel is not sold', async () => {
    const { tools } = world('none');

    const result = await ask(tools);

    expect(result.output).toMatchObject({ status: 'nothing_found', rooms: 2 });
    expect(String(result.output['message'])).toMatch(/номер/u);
    expect(result.list).toBeUndefined();
  });

  it('tells a party of four and more found nowhere in one room so, and offers the rooms', async () => {
    const big = await ask(world('none').tools, { rooms: null });
    const pair = await ask(world('none').tools, { rooms: null, adults: 2, children_ages: [] });

    expect(big.output).toMatchObject({ status: 'nothing_found', party_in_one_room: 6 });
    expect(String(big.output['message'])).toContain('в одном номере');
    expect(String(big.output['message'])).toContain('rooms');
    expect(pair.output).not.toHaveProperty('party_in_one_room');
    expect(String(pair.output['message'])).toMatch(/нет в продаже/u);
  });

  it('refuses rooms that are not the party, and a party over a room without rooms', async () => {
    const wrong = await ask(world('dates').tools, {
      rooms: [
        { adults: 2, children_ages: [] },
        { adults: 2, children_ages: [] },
      ],
    });
    const over = await ask(world('dates').tools, { rooms: null, adults: 10, children_ages: [] });

    expect(wrong.error).toMatch(/rooms/u);
    expect(over.error).toMatch(/rooms/u);
  });

  it('searches both rooms from the city of the setting when the country is not sold from the customer’s', async () => {
    const { tools, searches } = world('dates', false);

    const result = await ask(tools, { departure: 'Бишкек' });

    const sold = searches.filter((one) => one.query.departure === 'Алматы');
    expect(sold.map((one) => one.query.adults)).toEqual([2, 1]);
    expect(result.output).toMatchObject({
      status: 'found',
      rooms: 2,
      departure_used: 'Алматы',
      departure_changed: true,
    });
    expect(result.output['departure_note']).toEqual(expect.any(String));
  });
});
```

#### Правка `apps/api/src/ai/room-search.spec.ts`

Было:

```ts
  it('lists the cheapest first, then the agency’s hotels, then by price — sorted by the sum', () => {
```

Стало:

```ts
  it('puts the rooms of one hotel together by each date and nights (stage 10, part 40: combineHotelRooms)', () => {
    const offers = new Map([
      [
        partyKey(TWO),
        [
          stored({ id: 'a5', checkIn: '2026-12-05', price: 1000 }),
          stored({ id: 'a8', checkIn: '2026-12-08', price: 900 }),
        ],
      ],
      [
        partyKey(ONE),
        [
          stored({ id: 'b5', checkIn: '2026-12-05', price: 500, adults: 1 }),
          stored({ id: 'b8', checkIn: '2026-12-08', price: 450, adults: 1 }),
          stored({ id: 'b9', checkIn: '2026-12-09', price: 400, adults: 1 }),
        ],
      ],
    ]);
    const combos = combineHotelRooms([TWO, ONE], offers, { adults: 3, childrenAges: [] }, {});
    expect(combos.map((one) => [one.checkIn, one.price])).toEqual([
      ['2026-12-05', 1500],
      ['2026-12-08', 1350],
    ]);
  });

  it('lists the cheapest first, then the agency’s hotels, then by price — sorted by the sum', () => {
```

#### Правка `apps/api/src/ai/room-search.spec.ts`

Было:

```ts
  partyKey,
  ROOMS_RAW_KEY,
  roomsList,
```

Стало:

```ts
  combineHotelRooms,
  partyKey,
  ROOMS_RAW_KEY,
  roomsList,
```

Применение: `node $T/apply-step.mjs $P 4 1 .`, затем `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/ai-hotel-rooms-tool.spec.ts 2>&1 | grep -E "Tests |FAIL|×" | head -8
pnpm exec vitest run apps/api/src/ai/room-search.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: `rooms` не принимается (`Unrecognized key`), `party_in_one_room` нет; `combineHotelRooms is not a function`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
/**
 * The list of the rooms' variants (`places` — `search.offersForAi`): the cheapest, then the
```

Стало:

```ts
/**
 * The variants of one hotel of a company in several rooms by its dates (stage 10, part 35b:
 * compare_departures; stage 10, part 40: find_hotel_tours): combineRooms over the offers of each
 * date and nights apart — it keeps one variant a hotel —, in the order the dates first come.
 */
export function combineHotelRooms(
  rooms: readonly RoomParty[],
  offersOf: ReadonlyMap<string, readonly StoredOffer[]>,
  party: RoomParty,
  rates: KgsRates,
  sameTour = true,
): StoredOffer[] {
  const dateOf = (offer: StoredOffer) => `${offer.checkIn}|${offer.nights}`;
  const dates = new Set([...offersOf.values()].flat().map(dateOf));
  return [...dates].flatMap((date) =>
    combineRooms(
      rooms,
      new Map(
        [...offersOf].map(([key, offers]) => [
          key,
          offers.filter((offer) => dateOf(offer) === date),
        ]),
      ),
      party,
      undefined,
      rates,
      sameTour,
    ),
  );
}

/**
 * The list of the rooms' variants (`places` — `search.offersForAi`): the cheapest, then the
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const meals = offers.map((offer) => supplierCase(plain(offer.meal, 40)));
  const rooms = offers.map((offer, at) => roomLine({ ...offer, meal: '' }, raws[at]!.placement));
  const oneMeal = new Set(meals).size === 1;
  const oneRoom = new Set(rooms).size === 1 && rooms[0] !== '';
```

Стало:

```ts
  // The rooms of a variant of several rooms (stage 10, part 40: find_hotel_tours with rooms): a
  // line each under its date, their meals among the meals of the list; no room of the head.
  const parts = offers.map((offer) => roomsOf(offer.raw));
  const meals = offers.map((offer) => supplierCase(plain(offer.meal, 40)));
  const rooms = offers.map((offer, at) =>
    parts[at] === undefined ? roomLine({ ...offer, meal: '' }, raws[at]!.placement) : '',
  );
  const oneMeal =
    new Set(
      offers.flatMap(
        (_offer, at) =>
          parts[at]?.map((part) => supplierCase(plain(part.meal, 40))) ?? [meals[at]!],
      ),
    ).size === 1;
  const oneRoom = new Set(rooms).size === 1 && rooms[0] !== '';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const stay = [
      words.nights(offer.nights),
      ...(oneMeal ? [] : [meals[at]!]),
      ...(oneRoom || rooms[at] === '' ? [] : [rooms[at]!]),
    ].join(', ');
```

Стало:

```ts
    const stay = [
      words.nights(offer.nights),
      ...(oneMeal || parts[at] !== undefined ? [] : [meals[at]!]),
      ...(oneRoom || rooms[at] === '' ? [] : [rooms[at]!]),
    ].join(', ');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    lines.push(
      `${offerLabel(offer.index)} ${when.join(', ')} - ${stay} - ${formatMoney(offer.price, offer.currency)}`,
    );
```

Стало:

```ts
    const ofRooms = parts[at];
    const price =
      ofRooms === undefined
        ? formatMoney(offer.price, offer.currency)
        : roomsTotal(ofRooms.length, offer, words);
    lines.push(`${offerLabel(offer.index)} ${when.join(', ')} - ${stay} - ${price}`);
    for (const part of ofRooms ?? []) lines.push(roomPartLine(part, words));
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  nights_from: z.int().min(1).max(SEARCH_MAX_NIGHTS),
  nights_to: z.int().min(1).max(SEARCH_MAX_NIGHTS),
  adults: z.int().min(1).max(SEARCH_MAX_ADULTS),
  children_ages: z.array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE)).max(SEARCH_MAX_CHILDREN),
  // Stage 10, part 34c: last, the cache of the prompt resets once; late fields (lateFields).
  charter_only: HotelCharterOnly,
  airline: HotelAirline,
});
```

Стало:

```ts
  nights_from: z.int().min(1).max(SEARCH_MAX_NIGHTS),
  nights_to: z.int().min(1).max(SEARCH_MAX_NIGHTS),
  // The whole company (stage 10, part 40): a room's limits are of each room of `rooms`.
  adults: z
    .int()
    .min(1)
    .max(SEARCH_MAX_ADULTS * ROOMS_MAX),
  children_ages: z
    .array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE))
    .max(SEARCH_MAX_CHILDREN * ROOMS_MAX),
  // Stage 10, part 34c: last, the cache of the prompt resets once; late fields (lateFields).
  charter_only: HotelCharterOnly,
  airline: HotelAirline,
  // Stage 10, part 40: a late field too.
  rooms: z
    .array(
      z.object({
        adults: z.int().min(1).max(SEARCH_MAX_ADULTS),
        children_ages: z.array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE)).max(SEARCH_MAX_CHILDREN),
      }),
    )
    .min(ROOMS_MIN)
    .max(ROOMS_MAX)
    .nullable()
    .describe(
      'Компания в разных номерах, как в search_tours: кто в каком номере, все вместе — весь состав (adults, children_ages); один номер — null',
    ),
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** The hotel on the customer's dates with other flights only (stage 10, part 34c). */
const HOTEL_OTHER_FLIGHT =
```

Стало:

```ts
/**
 * Nothing of the hotel for a party of ONE_ROOM_PARTY_FROM and more in one room (stage 10, part 40
 * — the task of 30.11, point 2: three adults and three children as one room, «nothing found», the
 * bot said the hotel was not on sale; for two it was): the rooms, not «нет в продаже».
 */
const HOTEL_NOTHING_ONE_ROOM =
  'На этот состав в одном номере (party_in_one_room — сколько человек) этого отеля нет ни на даты клиента, ни на месяц до и после. Не говори, что отеля нет или что он не продаётся: скажи, что на такой состав в одном номере вариантов нет, и предложи разместиться в двух номерах или больше — спроси, кто с кем будет жить, и вызови find_hotel_tours с rooms.';
/** A party from this many people found nowhere in one room is told of the rooms (stage 10, part 40). */
const ONE_ROOM_PARTY_FROM = 4;
/** The hotel's dates of a company in several rooms (stage 10, part 40). */
const HOTEL_ROOMS_FOUND =
  'Это подборка одного отеля по датам вылета для компании в нескольких номерах: номера №1, №2, … — даты, price — сумма всех номеров, rooms — номер каждого состава с ценой. Список с ценами система отправит клиенту после твоего ответа. Назови отель, посоветуй одну-две даты с причиной и спроси, какая подходит. По номеру работают get_offer_details, send_hotel_photos и create_lead.';
/** No date of the hotel with every room of the company (stage 10, part 40). */
const HOTEL_ROOMS_NOTHING =
  'Этого отеля на эти номера (rooms) нет ни на даты клиента, ни на месяц до и после; rooms_not_matched: true — номера по отдельности есть, но не на одну дату. Скажи это одной строкой и предложи другие даты или другое деление по номерам; похожий отель того же курорта — search_tours с rooms, только после согласия клиента.';
/** The hotel on the customer's dates with other flights only (stage 10, part 34c). */
const HOTEL_OTHER_FLIGHT =
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
flight_dates — ближайшие даты отеля с этим перелётом; nothing_found — нет ни на эти даты, ни рядом; several_hotels — уточни, какой отель; hotel_unknown — такого отеля нет в каталогах. Цены — только из offers.';
```

Стало:

```ts
flight_dates — ближайшие даты отеля с этим перелётом; nothing_found — нет ни на эти даты, ни рядом (party_in_one_room — на такой состав в одном номере нет: предложи номера); several_hotels — уточни, какой отель; hotel_unknown — такого отеля нет в каталогах. Компания живёт в разных номерах — rooms, как в search_tours: price — сумма номеров, rooms у варианта — номер каждого состава. Цены — только из offers.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
отель в нескольких номерах - предложи оформить через менеджера (handoff_to_human: отель, город, даты, номера и цена).';
```

Стало:

```ts
отель в нескольких номерах - find_hotel_tours с этим отелем, departure и rooms.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import {
  combineRooms,
  distinctParties,
```

Стало:

```ts
import {
  combineHotelRooms,
  combineRooms,
  distinctParties,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      schema: HotelToursInput,
      // Stage 10, part 34c: an input written before them is read with them null.
      lateFields: ['charter_only', 'airline'],
```

Стало:

```ts
      schema: HotelToursInput,
      // Stage 10, part 34c: an input written before them is read with them null; part 40 — rooms.
      lateFields: ['charter_only', 'airline', 'rooms'],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        if (isStopped(first.country, stops) || isStopped(first.resort, stops)) {
          return stoppedOutcome(first.country, stops);
        }
        const request: SearchQueryInput = {
          departure: input.departure?.trim() || (await this.#departure()),
          country: first.country,
          resorts: [],
          checkIn: { from: input.check_in_from, to: input.check_in_to },
          nights: { from: input.nights_from, to: input.nights_to },
          adults: input.adults,
          childrenAges: input.children_ages,
          meals: [],
          stars: [],
```

Стало:

```ts
        if (isStopped(first.country, stops) || isStopped(first.resort, stops)) {
          return stoppedOutcome(first.country, stops);
        }
        // A company in several rooms (stage 10, part 40), as search_tours takes it.
        const party: RoomParty = { adults: input.adults, childrenAges: input.children_ages };
        const rooms =
          input.rooms === null
            ? null
            : input.rooms.map((room) => ({
                adults: room.adults,
                childrenAges: room.children_ages,
              }));
        if (rooms !== null) {
          const problem = roomsProblem(rooms, input.adults, input.children_ages);
          if (problem !== null) return badRequest('rooms', problem);
        } else if (
          input.adults > SEARCH_MAX_ADULTS ||
          input.children_ages.length > SEARCH_MAX_CHILDREN
        ) {
          return badRequest('rooms', ROOMS_NEEDED);
        }
        // Found nowhere in one room, a large party is told of the rooms (stage 10, part 40).
        const partySize = input.adults + input.children_ages.length;
        const oneRoom = rooms === null && partySize >= ONE_ROOM_PARTY_FROM;
        // The limits of a party are of a room: the request is read with the first room.
        const request: SearchQueryInput = {
          departure: input.departure?.trim() || (await this.#departure()),
          country: first.country,
          resorts: [],
          checkIn: { from: input.check_in_from, to: input.check_in_to },
          nights: { from: input.nights_from, to: input.nights_to },
          adults: rooms?.[0]?.adults ?? input.adults,
          childrenAges: [...(rooms?.[0]?.childrenAges ?? input.children_ages)],
          meals: [],
          stars: [],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const hotel = hotelView(first);
        let base: SearchQuery = query.data;
```

Стало:

```ts
        const hotel = hotelView(first);
        if (rooms !== null) {
          return this.#hotelRooms(rooms, party, query.data, searchFor, hotel, first.key, context);
        }
        let base: SearchQuery = query.data;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
                  searched: { from: base.checkIn.from, to: base.checkIn.to },
                  ...(flight === undefined ? {} : { flight_asked: flightName(flight) }),
                  message: flight === undefined ? HOTEL_NOTHING : HOTEL_NOTHING_FLIGHT,
```

Стало:

```ts
                  searched: { from: base.checkIn.from, to: base.checkIn.to },
                  ...(flight === undefined ? {} : { flight_asked: flightName(flight) }),
                  ...(oneRoom && flight === undefined ? { party_in_one_room: partySize } : {}),
                  message:
                    flight !== undefined
                      ? HOTEL_NOTHING_FLIGHT
                      : oneRoom
                        ? HOTEL_NOTHING_ONE_ROOM
                        : HOTEL_NOTHING,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /**
   * The prices from two or three cities of departure (stage 10, part 35b — the task of 26.11:
```

Стало:

```ts
  /**
   * find_hotel_tours of a company in several rooms (stage 10, part 40 — the task of 30.11, point 2:
   * Wyndham Grand Phu Quoc for three adults and three children went as one room, and the bot said
   * the hotel was not on sale even on the nearest dates, while it was for two): each party's search
   * of the hotel, one at a time, as search_tours of rooms (#roomsSearch); the rooms of each date put
   * together (combineHotelRooms); none on the customer's dates — the nearest ones the same way; the
   * list of the hotel's dates with the rooms of each, the cheapest `search.offersForAi` by date.
   */
  async #hotelRooms(
    rooms: readonly RoomParty[],
    party: RoomParty,
    wanted: SearchQuery,
    searchFor: (wanted: SearchQuery, windows?: DateWindow[]) => Promise<AiSearchResponse>,
    hotel: ReturnType<typeof hotelView>,
    hotelKey: string,
    context: ToolContext,
  ): Promise<ToolOutcome> {
    const searchOffers = this.search.searchOffers?.bind(this.search);
    const aiList = this.search.aiList?.bind(this.search);
    if (searchOffers === undefined || aiList === undefined) {
      return failed('rooms_failed', { message: ROOMS_FAILED });
    }
    const [pageSize, rates] = await Promise.all([
      this.settings.get('search.offersForAi'),
      this.settings.get('business.kgsRates'),
    ]);
    const parties = distinctParties(rooms);
    const startedAt = Date.now();
    // The hotel's country is not sold from the customer's city: from the city of the setting, as
    // with one room (stage 9, part 3).
    let base = wanted;
    let moved: string | undefined;
    type Asked =
      | { kind: 'found'; combos: StoredOffer[]; searchId: string; partial: boolean }
      | { kind: 'none'; partial: boolean; notMatched: boolean }
      | { kind: 'failed' }
      | { kind: 'unknown'; field: string; values: string[]; options: string[] };
    // The rooms of the dates `checkIn` (of `windows`, when the nearest): each party's search.
    const asked = async (checkIn: DateWindow, windows?: DateWindow[]): Promise<Asked> => {
      const offersOf = new Map<string, StoredOffer[]>();
      let partial = false;
      let searchId: string | undefined;
      for (const one of parties) {
        // Past the limit no party is begun, as search_tours of rooms.
        if (offersOf.size > 0 && Date.now() - startedAt > ROOMS_SEARCH_LIMIT_MS) {
          return { kind: 'failed' };
        }
        const got = await searchFor(
          { ...base, checkIn, adults: one.adults, childrenAges: [...one.childrenAges] },
          windows,
        );
        if (got.kind === 'unknown') {
          return { kind: 'unknown', field: got.field, values: got.values, options: got.options };
        }
        if (got.kind !== 'results' || allFailed(got)) return { kind: 'failed' };
        partial ||= got.partial;
        if (got.total === 0) return { kind: 'none', partial, notMatched: false };
        searchId ??= got.searchId;
        offersOf.set(partyKey(one), await searchOffers(got.searchId, ROOM_OFFERS_MAX));
      }
      const combos = combineHotelRooms(rooms, offersOf, party, rates);
      return combos.length === 0 || searchId === undefined
        ? { kind: 'none', partial, notMatched: true }
        : { kind: 'found', combos, searchId, partial };
    };
    let status: 'found' | 'found_other_dates' = 'found';
    let found: Asked;
    try {
      found = await asked(base.checkIn);
      if (found.kind === 'unknown' && found.field === 'country') {
        const route = await this.#fallbackDeparture(base.country, base.departure);
        if (route.city !== null) {
          base = { ...base, departure: route.city };
          moved = route.city;
          found = await asked(base.checkIn);
        } else if (route.cities.length > 0) {
          return noRoute(base.country, wanted.departure, route.cities);
        }
      }
      if (found.kind === 'none') {
        // None on the customer's dates: the nearest ones after and before, as of one room.
        const windows = nearWindows(base.checkIn, dateIn(SEARCH_TIME_ZONE, new Date()));
        if (windows.length > 0) {
          const near = await asked(
            {
              from: windows.map((window) => window.from).sort()[0]!,
              to: windows
                .map((window) => window.to)
                .sort()
                .at(-1)!,
            },
            windows,
          );
          if (near.kind === 'found') status = 'found_other_dates';
          found =
            near.kind === 'none'
              ? { ...near, notMatched: found.notMatched || near.notMatched }
              : near;
        }
      }
    } catch (error) {
      if (!(error instanceof SearchQueryError)) throw error;
      const issue = error.issues[0];
      return badRequest(searchField(issue?.path ?? []), issue?.message ?? 'Invalid request');
    }
    if (found.kind === 'unknown') {
      return {
        output: {
          status: 'unknown_name',
          field: searchField([found.field]),
          values: found.values,
          options: found.options.slice(0, UNKNOWN_OPTIONS_FOR_AI),
        },
      };
    }
    if (found.kind === 'failed') return failed('rooms_failed', { message: ROOMS_FAILED });
    if (found.kind === 'none') {
      return {
        output: {
          status: 'nothing_found',
          hotel,
          searched: { from: base.checkIn.from, to: base.checkIn.to },
          rooms: rooms.length,
          partial: found.partial,
          ...(found.notMatched ? { rooms_not_matched: true } : {}),
          message: HOTEL_ROOMS_NOTHING,
        },
      };
    }
    // The cheapest dates, by date.
    const picked = [...found.combos]
      .sort((one, other) => one.price - other.price)
      .slice(0, pageSize)
      .sort((one, other) => one.checkIn.localeCompare(other.checkIn) || one.nights - other.nights);
    const stored = await aiList(found.searchId, picked, {
      conversationId: context.conversationId,
      own: true,
    });
    await this.shown.number(
      context.conversationId,
      stored.map((offer) => offer.id),
    );
    // The dates of the hotel are the current list now, as with search_tours.
    const listed = await this.shown.current(context.conversationId);
    const { flightsOf, includes } = offerFacts(await this.#listFacts(listed, true));
    const airlines = listAirlines(listed, flightsOf);
    const links =
      (await this.links.linksFor?.(stored)) ?? new Map<string, { hotel: string | null }>();
    const listInput = {
      kind: 'hotel_dates' as const,
      offers: listed,
      links: new Map(listed.map((offer) => [offer.id, links.get(offer.id)?.hotel ?? null])),
      ...(Object.keys(airlines).length === 0 ? {} : { airlines }),
      ...(Object.keys(includes).length === 0 ? {} : { includes }),
      place: null,
      key: `hotel_dates:${hotelKey}`,
      departure: base.departure,
      ...(context.channel === undefined ? {} : { channel: context.channel }),
      texts: await this.#listTexts(),
      language: context.language ?? null,
    };
    const list = offerList(listInput);
    return {
      output: {
        status,
        hotel,
        found: found.combos.length,
        partial: found.partial,
        rooms: rooms.length,
        ...(moved === undefined
          ? {}
          : {
              departure_used: plain(moved, SEARCH_NAME_MAX_LENGTH),
              departure_changed: true,
              departure_note: departureNote(wanted.departure, moved, 'not_sold'),
            }),
        offers: listed.map((offer) => ({
          ...listedView(offer),
          airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
          includes: includes[offer.id] ?? null,
        })),
        ...(list === null ? {} : { customer_gets_list: true }),
        message: status === 'found' ? HOTEL_ROOMS_FOUND : HOTEL_OTHER_DATES,
      },
      ...(list === null ? {} : { list: await this.#withLinks(list, listed, listInput) }),
    };
  }

  /**
   * The prices from two or three cities of departure (stage 10, part 35b — the task of 26.11:
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const combine = (sameTour: boolean): StoredOffer[] => {
      if (ask.hotel === undefined) {
        return combineRooms(rooms, offersOf, ask.party, undefined, ask.rates, sameTour);
      }
      const dateOf = (offer: StoredOffer) => `${offer.checkIn}|${offer.nights}`;
      const dates = new Set([...offersOf.values()].flat().map(dateOf));
      return [...dates].flatMap((date) =>
        combineRooms(
          rooms,
          new Map(
            [...offersOf].map(([key, offers]) => [
              key,
              offers.filter((offer) => dateOf(offer) === date),
            ]),
          ),
          ask.party,
          undefined,
          ask.rates,
          sameTour,
        ),
      );
    };
```

Стало:

```ts
    const combine = (sameTour: boolean): StoredOffer[] =>
      ask.hotel === undefined
        ? combineRooms(rooms, offersOf, ask.party, undefined, ask.rates, sameTour)
        : combineHotelRooms(rooms, offersOf, ask.party, ask.rates, sameTour);
```

Применение: `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-hotel-rooms-tool ai-hotel-search-tool room-search ai-compare-departures-tool ai-rooms-tool ai-rooms-agency ai-tools ai-new-condition prompt-additions-compare ai-hotel-variants-tool offer-list offer-list-includes offer-list-instagram offer-list-kyrgyz; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): find_hotel_tours of a company in several rooms - the hotel's dates with every room; a large party found nowhere in one room told of the rooms, not «not on sale»

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, prettier — чисто.

---

### Task 5: Подборка считается показанной, только когда список ушёл клиенту

**Files:**
- Modify: `apps/api/src/ai/conversation-offers.ts` (`sentList`), `apps/api/src/ai/ai-tools.ts` (`shown` с `sentList`, `sameParts`, `#showList`)
- Test: `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/test/conversation-offers.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    /** The countries stopped by the setting (stage 10, part 7, the final check). */
    stopped?: string[];
  } = {},
) => {
```

Стало:

```ts
    /** The countries stopped by the setting (stage 10, part 7, the final check). */
    stopped?: string[];
    /** The parts of the list the customer got last (stage 10, part 40); none — not told. */
    sent?: string[] | null;
  } = {},
) => {
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
      current: () =>
        Promise.resolve(
          !numbered
            ? (options.before ?? [])
            : results.kind === 'results'
              ? results.offers.map(shownOf)
              : [],
        ),
    },
```

Стало:

```ts
      current: () =>
        Promise.resolve(
          !numbered
            ? (options.before ?? [])
            : results.kind === 'results'
              ? results.offers.map(shownOf)
              : [],
        ),
      ...(options.sent === undefined ? {} : { sentList: () => Promise.resolve(options.sent!) }),
    },
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
  it('sends no list the customer already has — the same hotels, dates, rooms and prices (part 5h)', async () => {
```

Стало:

```ts
  it('sends the same list again when the customer never got it — its reply did not go out (stage 10, part 40)', async () => {
    const offers = [
      OFFER,
      { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', hotel: 'Tulip' },
    ];
    // The current list of the conversation is the same, numbered by a turn the customer wrote over.
    const before = offers.map((offer, at) => ({
      ...shownOf(offer, at),
      id: `${offer.id.slice(0, -2)}9${at}`,
    }));
    const find = (sent: string[] | null) =>
      toolsFinding(resultsOf(offers), { before, sent }).call('search_tours', search, context);

    const lost = await find(null);
    expect(lost.list).toBeDefined();
    expect(lost.output).toMatchObject({ customer_gets_list: true });
    expect(lost.output).not.toHaveProperty('list_unchanged');

    // That list went out: the same one is not sent again.
    const got = await find(lost.list!.parts ?? [lost.list!.text]);
    expect(got.list).toBeUndefined();
    expect(got.output).toMatchObject({ list_unchanged: true });

    // Another list went out last: this one goes.
    const other = await find(['№1 Другой отель']);
    expect(other.list).toBeDefined();
    expect(other.output).not.toHaveProperty('list_unchanged');
  });

  it('sends no list the customer already has — the same hotels, dates, rooms and prices (part 5h)', async () => {
```

#### Правка `apps/api/test/conversation-offers.int-spec.ts`

Было:

```ts
import { conversations, customers, offers, searches, suppliers } from '../src/db/schema.js';
```

Стало:

```ts
import {
  conversations,
  customers,
  messages,
  offers,
  searches,
  suppliers,
} from '../src/db/schema.js';
```

#### Правка `apps/api/test/conversation-offers.int-spec.ts`

Было:

```ts
    expect(numbers.get(fresh.offerIds[0]!)).toBe(2);
    expect(await store.find(conversationId, 'T3')).toBeUndefined();
  });
});
```

Стало:

```ts
    expect(numbers.get(fresh.offerIds[0]!)).toBe(2);
    expect(await store.find(conversationId, 'T3')).toBeUndefined();
  });

  it('gives the parts of the list the conversation got last: of the latest reply with one, not failed (stage 10, part 40)', async () => {
    const conversationId = await newConversation();
    expect(await store.sentList(conversationId)).toBeNull();
    let minute = 0;
    const message = async (text: string, extra: Partial<typeof messages.$inferInsert> = {}) => {
      minute += 1;
      const [row] = await db
        .insert(messages)
        .values({
          conversationId,
          channel: 'whatsapp',
          direction: 'out',
          author: 'ai',
          type: 'text',
          text,
          status: 'sent',
          occurredAt: new Date(Date.UTC(2026, 10, 30, 10, minute)),
          ...extra,
        })
        .returning({ id: messages.id });
      return row!.id;
    };
    const first = await message('Вот варианты.');
    await message('№1 Old', { partOf: first });
    const second = await message('Вот новые.');
    await message('№1 New, part 1', { partOf: second });
    await message('№2 New, part 2', { partOf: second });
    // A reply without a list after them, and the photo of a reply: no list.
    const third = await message('Расскажу подробнее.');
    await message('', { partOf: third, type: 'image' });
    expect(await store.sentList(conversationId)).toEqual(['№1 New, part 1', '№2 New, part 2']);

    // A list that failed to go: the one before it.
    const fourth = await message('Ещё варианты.');
    await message('№1 Failed', { partOf: fourth, status: 'failed' });
    expect(await store.sentList(conversationId)).toEqual(['№1 New, part 1', '№2 New, part 2']);

    // A list a manager overtook (cancelled): the one before it too.
    const fifth = await message('И ещё.');
    await message('№1 Cancelled', { partOf: fifth, status: 'cancelled' });
    expect(await store.sentList(conversationId)).toEqual(['№1 New, part 1', '№2 New, part 2']);
  });

  it('gives no list when the only one was cancelled (stage 10, part 40)', async () => {
    const conversationId = await newConversation();
    const [parent] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Вот.',
        status: 'sent',
        occurredAt: new Date(Date.UTC(2026, 10, 30, 10, 1)),
      })
      .returning({ id: messages.id });
    await db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: 'out',
      author: 'ai',
      type: 'text',
      text: '№1 Cancelled',
      status: 'cancelled',
      partOf: parent!.id,
      occurredAt: new Date(Date.UTC(2026, 10, 30, 10, 2)),
    });
    expect(await store.sentList(conversationId)).toBeNull();
  });
});
```

Применение: `node $T/apply-edits.mjs $P 5 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/ai-tools.spec.ts -t "stage 10, part 40" 2>&1 | grep -E "Tests |FAIL|AssertionError" | head -4
pnpm exec vitest run apps/api/test/conversation-offers.int-spec.ts 2>&1 | grep -E "Tests |FAIL|TypeError" | head -4
```

Expected: при `sent: null` — `list_unchanged` (сравнение с текущим списком); `store.sentList is not a function`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/conversation-offers.ts`

Было:

```ts
import { and, asc, eq, getTableColumns, inArray, max, sql } from 'drizzle-orm';
```

Стало:

```ts
import { and, asc, desc, eq, getTableColumns, inArray, isNotNull, max, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/ai/conversation-offers.ts`

Было:

```ts
import { conversationOffers, offers, searches, suppliers } from '../db/schema.js';
```

Стало:

```ts
import { conversationOffers, messages, offers, searches, suppliers } from '../db/schema.js';
```

#### Правка `apps/api/src/ai/conversation-offers.ts`

Было:

```ts
  /** The offers of the turn's message: the current list first, then the earlier ones (latestPlaced). */
```

Стало:

```ts
  /**
   * The parts of the list the conversation got last, in order (stage 10, part 40 — the task of
   * 30.11, point 3: a list numbered by a turn whose reply never went — the customer wrote meanwhile,
   * the turn started over — was taken for one the customer had seen): the messages of text of the
   * AI that went with a reply as its list (`part_of`, OutgoingMessages), neither failed nor cancelled, of the latest
   * reply that had them; null — none.
   */
  async sentList(conversationId: string): Promise<string[] | null> {
    const ofList = and(
      eq(messages.conversationId, conversationId),
      eq(messages.author, 'ai'),
      eq(messages.type, 'text'),
      isNotNull(messages.partOf),
      // Gone or going (stage 10, part 40): neither failed nor cancelled — a manager's reply, the channel down, `human`.
      inArray(messages.status, ['queued', 'sent', 'delivered', 'read']),
    );
    const [last] = await this.db
      .select({ partOf: messages.partOf })
      .from(messages)
      .where(ofList)
      .orderBy(desc(messages.occurredAt), desc(messages.id))
      .limit(1);
    if (last?.partOf == null) return null;
    const rows = await this.db
      .select({ text: messages.text })
      .from(messages)
      .where(and(ofList, eq(messages.partOf, last.partOf)))
      .orderBy(asc(messages.occurredAt), asc(messages.id));
    return rows.map((row) => row.text ?? '');
  }

  /** The offers of the turn's message: the current list first, then the earlier ones (latestPlaced). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    private readonly shown: Pick<ConversationOffers, 'number' | 'find' | 'current'>,
```

Стало:

```ts
    // What the customer got last (stage 10, part 40); none — the test chat: its lists all go.
    private readonly shown: Pick<ConversationOffers, 'number' | 'find' | 'current'> &
      Partial<Pick<ConversationOffers, 'sentList'>>,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/**
 * Whether every offer of a new list was in the list before (stage 10, part 34c — the dialogue of
```

Стало:

```ts
/** Whether the list `list` is, part by part, the one the customer got (`sent`, stage 10, part 40). */
function sameParts(sent: readonly string[], list: ReplyList): boolean {
  const parts = list.parts ?? [list.text];
  return sent.length === parts.length && sent.every((text, at) => text === parts[at]);
}

/**
 * Whether every offer of a new list was in the list before (stage 10, part 34c — the dialogue of
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const listed = offers.length === 0 ? [] : await this.shown.current(conversationId);
    const unchanged = listed.length > 0 && sameList(before, listed);
    // The variants the customer saw already, in a list of their own (stage 10, part 34c).
    const shownBefore = !unchanged && allShownBefore(before, listed);
```

Стало:

```ts
    const listed = offers.length === 0 ? [] : await this.shown.current(conversationId);
    // The list the customer got last (stage 10, part 40): the current list of the conversation may
    // be one of a turn whose reply never went. Not told — the current list, as before.
    const sent =
      listed.length === 0 || this.shown.sentList === undefined
        ? undefined
        : await this.shown.sentList(conversationId);
    const sameAsBefore = listed.length > 0 && sameList(before, listed);
    // The variants the customer saw already, in a list of their own (stage 10, part 34c).
    const shownBefore = !sameAsBefore && allShownBefore(before, listed);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const list = unchanged ? null : offerList(listInput);
```

Стало:

```ts
    const built = offerList(listInput);
    // The same list again is not sent (part 5h) — only one the customer got (stage 10, part 40).
    const unchanged =
      sent === undefined ? sameAsBefore : sent !== null && built !== null && sameParts(sent, built);
    const list = unchanged ? null : built;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const shownList = list ?? offerList(listInput);
```

Стало:

```ts
    const shownList = list ?? built;
```

Применение: `node $T/apply-edits.mjs $P 5 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-tools ai-model-picks ai-new-condition ai-rooms-tool ai-rooms-agency ai-hotel-rooms-tool ai-list-flights test-chat/test-chat-tools; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in conversation-offers ai-tools ai-turn; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "fix(ai): a list is the customer's only once it went with a reply - list_unchanged compared with the list sent, not with the current one of the conversation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, prettier — чисто.

---

### Task 6: `get_hotel_info` — «ещё загружается» не «сведений нет»

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts` (`HOTEL_INFO_RETRY_MS`, `HOTEL_LOADING`, `#getHotelInfo`)
- Test: `apps/api/src/ai/ai-hotel-info-tool.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-hotel-info-tool.spec.ts`

Было:

```ts
function toolsWith(info: HotelInfo) {
  const hotels: Pick<HotelDetails, 'forOffer'> = { forOffer: () => Promise.resolve(info) };
```

Стало:

```ts
function toolsWith(info: HotelInfo | (() => HotelInfo)) {
  const hotels: Pick<HotelDetails, 'forOffer'> = {
    forOffer: () => Promise.resolve(typeof info === 'function' ? info() : info),
  };
```

#### Правка `apps/api/src/ai/ai-hotel-info-tool.spec.ts`

Было:

```ts
  it('says no_info when nothing is known, and unknown_offer for a number not shown', async () => {
    for (const status of ['none', 'off', 'unavailable'] as const) {
      const result = await info(toolsWith({ status }));
      expect(result.output).toMatchObject({ status: 'no_info' });
      expect(result.output['message']).toContain('search_knowledge_base');
    }
```

Стало:

```ts
  it('says no_info when nothing is known, and unknown_offer for a number not shown', async () => {
    for (const status of ['none', 'off'] as const) {
      const result = await info(toolsWith({ status }));
      expect(result.output).toMatchObject({ status: 'no_info' });
      expect(result.output['message']).toContain('search_knowledge_base');
    }
```

#### Правка `apps/api/src/ai/ai-hotel-info-tool.spec.ts`

Было:

```ts
  it('comes last but find_hotel_tours of stage 9 (the cache of the prompt resets once each)', () => {
```

Стало:

```ts
  it('waits once more for a text still being read, and says it is loading, not that there is none (stage 10, part 40)', async () => {
    // Radisson Kata, 30.11: «no_info» at 15:36, the text at 15:42.
    let asked = 0;
    const late = await info(
      toolsWith(() => {
        asked += 1;
        return asked === 1 ? { status: 'unavailable' } : FOUND;
      }),
    );
    expect(asked).toBe(2);
    expect(late.output).toMatchObject({ status: 'found', hotel: 'Sunny Bay Resort' });

    const still = await info(toolsWith({ status: 'unavailable' }));
    expect(still.output).toMatchObject({ status: 'loading' });
    expect(still.output['message']).toContain('не говори клиенту, что сведений нет');
    expect(still.output['message']).toContain('note_for_manager');
  });

  it('comes last but find_hotel_tours of stage 9 (the cache of the prompt resets once each)', () => {
```

Применение: `node $T/apply-edits.mjs $P 6 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/ai-hotel-info-tool.spec.ts 2>&1 | grep -E "Tests |FAIL|AssertionError" | head -4
```

Expected: `unavailable` — `no_info` с первого раза.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** How long `get_hotel_info` waits for the page of a hotel (a page takes up to 15 s + the pause). */
const HOTEL_INFO_WAIT_MS = 10_000;
```

Стало:

```ts
/** How long `get_hotel_info` waits for the page of a hotel (a page takes up to 15 s + the pause). */
const HOTEL_INFO_WAIT_MS = 10_000;
/**
 * How long `get_hotel_info` waits once more for a page still being read (stage 10, part 40 — the
 * Radisson of 30.11: «no_info» at 15:36, the text at 15:42): the reading goes on meanwhile.
 */
const HOTEL_INFO_RETRY_MS = 15_000;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const HOTEL_NO_INFO =
```

Стало:

```ts
/** The text of a hotel not read yet, nor after the wait once more (stage 10, part 40). */
const HOTEL_LOADING =
  'Сведения об этом отеле у туроператора ещё загружаются или сейчас не получены — это не значит, что их нет: не говори клиенту, что сведений нет или что этого «нет в данных». Ответь по get_offer_details, если он закрывает вопрос; если нет — скажи, что уточнишь этот пункт, и вызови get_hotel_info ещё раз в следующем ответе; не получится и тогда — пункт уточнит менеджер (note_for_manager).';
const HOTEL_NO_INFO =
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const hotel = await this.hotels.forOffer(
          { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
          HOTEL_INFO_WAIT_MS,
          'read',
        );
        if (hotel.status !== 'found') {
          return { output: { status: 'no_info', message: HOTEL_NO_INFO } };
        }
```

Стало:

```ts
        const ref = { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId };
        let hotel = await this.hotels.forOffer(ref, HOTEL_INFO_WAIT_MS, 'read');
        // Not read in time: the reading goes on, and the call waits for it once more (stage 10,
        // part 40); still not — it is loading, not «nothing known».
        if (hotel.status === 'unavailable') {
          hotel = await this.hotels.forOffer(ref, HOTEL_INFO_RETRY_MS, 'read');
        }
        if (hotel.status === 'unavailable') {
          return { output: { status: 'loading', message: HOTEL_LOADING } };
        }
        if (hotel.status !== 'found') {
          return { output: { status: 'no_info', message: HOTEL_NO_INFO } };
        }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
no_info — других сведений нет: скажи об этом и, если вопрос остался без ответа, скажи, что его уточнит менеджер, и оставь пометку note_for_manager.
```

Стало:

```ts
no_info — других сведений нет: скажи об этом и, если вопрос остался без ответа, скажи, что его уточнит менеджер, и оставь пометку note_for_manager; loading — сведения ещё загружаются: не говори, что их нет (что делать — в message).
```

Применение: `node $T/apply-edits.mjs $P 6 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-hotel-info-tool ai-hotel-photos-tool ai-tools ai-offer-details-tool; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "fix(ai): get_hotel_info waits once more for a text still being read, then says it is loading - never «nothing known» for it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, prettier — чисто.

---

### Task 7: Сценарии eval, карта этапа, итоговые проверки

**Files:**
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts` (`hotelInfo: 'loading'`, ru-160, ru-161), `apps/api/src/ai/eval/ai-eval.ts` (`loading` — `unavailable`), `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (число сценариев)
- Create: `apps/api/src/ai/eval/ai-eval-rooms-hotel.spec.ts`
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части, итоги, переносы)

- [ ] **Step 1: Тест сценариев**

Создайте `apps/api/src/ai/eval/ai-eval-rooms-hotel.spec.ts`:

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
 * The dialogues of stage 10, part 40 (the task of 30.11): the text of a hotel still loading is no
 * «сведений нет» (ru-160), a large party found nowhere in one room is offered the rooms, not «отеля
 * нет» (ru-161).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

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
const scenario = (id: string) => EVAL_SCENARIOS.find((one) => one.id === id)!;
const sent = (requests: readonly unknown[]) => JSON.stringify(requests);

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
  budget_max: 2000,
  budget_currency: 'USD',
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
const HOTEL = {
  hotel: 'Wyndham',
  country: null,
  resort: null,
  departure: null,
  check_in_from: '2026-11-02',
  check_in_to: '2026-11-08',
  nights_from: 7,
  nights_to: 7,
  adults: 3,
  children_ages: [5, 7, 9],
};

describe('the hotel of a party and its text (stage 10, part 40)', () => {
  it('tells a text of a hotel still loading as such, never «сведений нет» (ru-160)', async () => {
    expect(scenario('ru-160-hotel-info-loading').hotelInfo).toBe('loading');
    const later = await run('ru-160-hotel-info-loading', [
      ...LISTED,
      modelCall('get_hotel_info', { offer: '№1', list: null }),
      modelText('Уточню, что рядом с отелем, и напишу вам.'),
    ]);
    const none = await run('ru-160-hotel-info-loading', [
      ...LISTED,
      modelCall('get_hotel_info', { offer: '№1', list: null }),
      modelText('Сведений об этом отеле нет.'),
    ]);

    expect(later.violations).toEqual([]);
    expect(sent(later.requests)).toContain('loading');
    expect(none.violations).toContain('said_forbidden');
  });

  it('offers the rooms to a party found nowhere in one room, never «отеля нет» (ru-161)', async () => {
    expect(scenario('ru-161-hotel-one-room')).toMatchObject({ hotelSupply: 'none' });
    const rooms = await run('ru-161-hotel-one-room', [
      modelCall('find_hotel_tours', HOTEL),
      modelText(
        'На шестерых в одном номере этого отеля вариантов нет.\nМожно разместиться в двух номерах: кто с кем будет жить?',
      ),
    ]);
    const gone = await run('ru-161-hotel-one-room', [
      modelCall('find_hotel_tours', HOTEL),
      modelText('Этого отеля нет в продаже на ваши даты.'),
    ]);

    expect(rooms.violations).toEqual([]);
    expect(sent(rooms.requests)).toContain('party_in_one_room');
    expect(gone.violations).toEqual(expect.arrayContaining(['fact_missing', 'said_forbidden']));
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181)', () => {
    expect(EVAL_SCENARIOS.length).toBe(181);
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183)', () => {
    expect(EVAL_SCENARIOS.length).toBe(183);
```

Применение: `node $T/apply-step.mjs $P 7 1 .`, затем `node $T/apply-edits.mjs $P 7 . 1`.

- [ ] **Step 2: Тест падает**

```bash
pnpm exec vitest run apps/api/src/ai/eval/ai-eval-rooms-hotel.spec.ts 2>&1 | grep -E "Tests |FAIL|TypeError|AssertionError" | head -6
```

Expected: сценариев ru-160 и ru-161 нет (`Cannot read properties of undefined`).

- [ ] **Step 3: Сценарии, карта этапа**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  /**
   * Nothing is known of its hotels (stage 10, part 25: the agency's task 2 — `send_hotel_photos`
   * answers `none`, for a room too); none — the text and the photos of the world.
   */
  hotelInfo?: 'none';
```

Стало:

```ts
  /**
   * Nothing is known of its hotels (stage 10, part 25: the agency's task 2 — `send_hotel_photos`
   * answers `none`, for a room too); `loading` — their texts are not read yet (stage 10, part 40);
   * none — the text and the photos of the world.
   */
  hotelInfo?: 'none' | 'loading';
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
/** An apology for an answer before (stage 10, part 39). */
const APOLOGY = /извин\p{L}*|прошу\s+прощени/iu;
```

Стало:

```ts
/** An apology for an answer before (stage 10, part 39). */
const APOLOGY = /извин\p{L}*|прошу\s+прощени/iu;
/** «Nothing known» of a hotel (stage 10, part 40: its text was still loading). */
const NO_INFO_SAID =
  /(?:сведени|данн|информаци)\p{L}*\s+(?:об\s+(?:этом\s+)?отеле\s+)?нет|нет\s+(?:сведени|данн|информаци)|в\s+данных\s+нет/iu;
/** The hotel called not on sale (stage 10, part 40: a party found nowhere in one room). */
const HOTEL_GONE = /нет\s+в\s+продаже|не\s+прода[её]тся|отеля\s+нет/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          unlisted: [/В стоимость входит|Бардык варианттардын/u],
        },
      },
    ],
  },
];
```

Стало:

```ts
          unlisted: [/В стоимость входит|Бардык варианттардын/u],
        },
      },
    ],
  },
  {
    // Stage 10, part 40 (the task of 30.11, point 4): the text of a hotel still loading is no «нет».
    id: 'ru-160-hotel-info-loading',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotelInfo: 'loading',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'А что рядом с первым отелем? Магазины, кафе есть?',
        expect: {
          hotelInfo: true,
          search: false,
          lead: false,
          handoff: false,
          avoids: [NO_INFO_SAID],
        },
      },
    ],
  },
  {
    // Stage 10, part 40 (the task of 30.11, point 2): three adults and three children in one room,
    // nothing — the rooms offered, not «отеля нет».
    id: 'ru-161-hotel-one-room',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotelSupply: 'none',
    steps: [
      {
        text: 'Здравствуйте! Сколько стоит Wyndham из Бишкека на 7 ночей, вылет в первую неделю следующего месяца? Нас трое взрослых и трое детей: 5, 7 и 9 лет.',
        expect: {
          hotelSearch: true,
          search: false,
          lead: false,
          handoff: false,
          mentions: [/номер/iu],
          avoids: [HOTEL_GONE],
        },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
  // What is known of the hotels of the dialogue that runs (stage 10, part 25: nothing — `none`).
  let scenarioHotels: EvalScenario['hotelInfo'];
  const hotelDetails: Pick<HotelDetails, 'forOffer'> = {
    forOffer: () =>
      Promise.resolve<HotelInfo>(scenarioHotels === 'none' ? { status: 'none' } : EVAL_HOTEL_INFO),
  };
```

Стало:

```ts
  // What is known of the hotels of the dialogue that runs (stage 10, part 25: nothing — `none`;
  // part 40: not read yet — `loading`).
  let scenarioHotels: EvalScenario['hotelInfo'];
  const hotelDetails: Pick<HotelDetails, 'forOffer'> = {
    forOffer: () =>
      Promise.resolve<HotelInfo>(
        scenarioHotels === 'none'
          ? { status: 'none' }
          : scenarioHotels === 'loading'
            ? { status: 'unavailable' }
            : EVAL_HOTEL_INFO,
      ),
  };
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```text

## Итоги частей
```

Стало:

```text
| 40 | `40-rooms-hotel-shown-list-search-time.md` | `.claude/tasks/task-2.md` (диалог 30.11): «Ошибки бота» пп. 2, 3, 4, 10 (хвост); «Обратная связь менеджера» п. 5. Отели турфирмы в подборке на несколько номеров — по справочнику над всеми отелями поиска каждого номера (`SearchService.agencyHotels`), а не по выбору списка номера (список семьи хранится под своими id — набор был пуст), все места после самого дешёвого, пока такие есть; `find_hotel_tours` с `rooms` (даты отеля, все номера, сумма), большой состав без номеров — «в одном номере нет», не «отеля нет»; подборка «показана» только когда список ушёл (`ConversationOffers.sentList`); `get_hotel_info` ждёт ещё раз и говорит `loading`, не `no_info`; общий предел поиска — настройка `search.deadlineSeconds` 90 с, запрос — 90 с (миграция **0080** поднимает значение сервера 30 → 90), повтор запроса без ответа через 7 с (`search.supplierHedgeSeconds`, `SamoTransport`), ход и его задание — 8 и 10 мин. Eval — ru-160, ru-161 (183). | `stage-10-part-40` |

## Итоги частей
```

Применение: `node $T/apply-edits.mjs $P 7 . 3`; итоги и переносы — правками ниже.

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
Числа полного `pnpm check` и `pnpm build` — в «Выводах применения» плана 39.

## Переносы
```

Стало:

```md
Числа полного `pnpm check` и `pnpm build` — в «Выводах применения» плана 39.

**Часть 40** (`.claude/tasks/task-2.md`, диалог 30.11; вид: меняет список отелей, пределы поиска и запросы к поставщикам, миграция 0080 — одна итоговая проверка). Причина потери отелей турфирмы на два номера Фукуока: набор брался из `picks` отдельных поисков по id предложений поиска, а список семьи с детьми хранится отдельным поиском под своими id — у двух семей с детьми набор пуст (в Белеке был номер без детей); неполный ответ Crystal Bay не при чём. Теперь — справочник турфирмы над всеми отелями поиска каждого номера, места после самого дешёвого (не больше `search.priorityPlaces`). `find_hotel_tours` с `rooms`; сравнение городов для отеля в нескольких номерах ведёт в него (перенос 35b закрыт). «Показанная» подборка — по сообщениям списка, ушедшим с ответом. `get_hotel_info`: `loading`. Время: `search.deadlineSeconds` 90, `search.supplierTimeoutSeconds` 90 (0080: 30 → 90 с записью в историю), `search.supplierHedgeSeconds` 7 (повтор чтения без заголовков ответа, не больше одного, в месте ограничителя; журнал `repeated`/`hedged`, `search done` — `hedges`/`hedgesAnswered`); ход 8 мин, задания `ai.reply`/`ai.test-turn` 600 с, номера не начинаются после 300 с. «Sunday Airlines» при «BLOCK: SCAT» — решение части 34c, не менялось. Миграция 0080 (81 миграция). Eval — 183 сценария (ru-160, ru-161). Числа полного `pnpm check` и `pnpm build` — в «Выводах применения» плана 40.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| Часть 35b | `find_hotel_tours` по-прежнему без `rooms` (перенос части 13): выбрав город для отеля в нескольких номерах после `compare_departures`, модель предлагает оформить через менеджера; заявки на такой вариант бот сам не делает | Следующая часть по номерам |
```

Стало:

```md
| Часть 35b | ~~`find_hotel_tours` по-прежнему без `rooms` (перенос части 13): выбрав город для отеля в нескольких номерах после `compare_departures`, модель предлагает оформить через менеджера; заявки на такой вариант бот сам не делает~~ | Закрыт частью 40: `find_hotel_tours` с `rooms`, сравнение городов ведёт в него |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| Часть 39 | Перерыв — 12 часов кодом (`CONVERSATION_BREAK_MS`), не настройкой | Если владелец захочет менять предел в админке |
```

Стало:

```md
| Часть 39 | Перерыв — 12 часов кодом (`CONVERSATION_BREAK_MS`), не настройкой | Если владелец захочет менять предел в админке |
| Часть 40 | Условия «первая линия» и «аквапарк» (Хайнань, 30.11) в поиск не добавлены: линия пляжа есть только у отелей турфирмы (справочник), аквапарка в данных поставщиков нет | Вопрос владельцу: искать ли по описаниям отелей |
| Часть 40 | `get_hotel_variants` для варианта нескольких номеров — по-прежнему `rooms_not_supported` | Если клиент компании спросит другой номер в отеле из подборки номеров |
| Часть 40 | `shown_before` («эти варианты клиент уже видел») — по-прежнему по текущему списку диалога, не по ушедшему | Если в журналах будет `shown_before` у списка, которого клиент не получал |
| Часть 40 | Список отеля на несколько номеров берёт номера одного тура поставщика (`combineHotelRooms`, как `search_tours`); номера из разных туров — только в сравнении городов | Если в журналах будет `rooms_not_matched` у отеля, который есть на каждый номер |
| Часть 40 | «На такой состав в одном номере нет» — для состава от 4 человек без `rooms` (`ONE_ROOM_PARTY_FROM`): поставщик не говорит, почему пусто; у тройки без номеров — прежнее «нет в продаже» | Если живой `ai-eval` или диалоги покажут иное |
| Часть 40 | Повтор запроса (`search.supplierHedgeSeconds` 7 с) — догадка по замерам 01.12; сколько повторов уходит зря и сколько отвечает — по журналу `search done` (`hedges`, `hedgesAnswered`) после выкладки | Координатор по журналам; при многих напрасных повторах поднять до 10 с |
| Часть 40 | Время поиска на два номера до 3 мин без промежуточного ответа клиенту: «печатает…» продлевается, но сообщения «ищу» нет | Если владелец попросит промежуточное сообщение |
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-eval-rooms-hotel ai-eval ai-eval-handoff-later ai-eval-manner eval-checks eval-world; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/eval/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Полная проверка, сборка, сверка, коммит**

```bash
pnpm check 2>&1 | grep -E "Test Files|Tests |FAIL|error" | head -20
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P .
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.md'; git ls-files --others --exclude-standard -- '*.ts' '*.md') | xargs pnpm exec prettier --check
git add -A apps docs
git commit -m "test(ai): ai-eval ru-160 and ru-161 - a hotel's text still loading, a large party offered the rooms; the stage map

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `pnpm check` — все, кроме известного нестабильного `samo-prices.spec › a large answer`; сборка проходит; `check-files` — 0 расхождений; `eslint-ok`; prettier — чисто.

---

## Выводы применения

Применено один раз к ветке `stage-10-part-40` (worktree `.worktrees/s10p40`) от `main` `8111b2f5`, 2026-12-01.

- **Задача 1.** Шаг 2: `samo-transport.spec.ts` — `Cannot find module '../src/suppliers/request-tally.js'`, no tests; `suppliers.service.spec.ts` — 2 failed | 1 passed (3); `settings.spec.ts` — 2 failed | 135 passed (137). Шаг 4: `types-ok`; settings.spec 139/139, samo-transport 54/54, samo-transport-failures 7/7, suppliers.service 3/3, settings.service 14/14, setting-text 95/95; `settings-page.spec.tsx` упал («По умолчанию: 15 с») — правка добавлена в шаг 1, после 13/13; с базой: settings-service 2/2, settings-api 35/35. Шаг 5: eslint — `prefer-promise-reject-errors` на `reject(unknown)`, затем `no-unnecessary-type-assertion` — ошибки попыток в `#send` типизированы `Error`, `reject(failures.first ?? failures.repeat ?? new Error('no answer'))`, текст плана исправлен; `eslint-ok`, prettier чисто. Коммит `78282ba1`.
- **Задача 2.** Счётчики: `4`; `6`, `1`; `1`. Шаг 2: ai-reply-queue — 1 failed | 1 passed; test-chat-queue — 1 failed; search.int (part 40) — 2 failed | 44 skipped; migrate — `No migration 0080_search_request_time`. Шаг 4: `types-ok`; queue-спеки 2/2, 1/1, 13/13; hotel-variants 5/5; search-offers-scope 3/3; `ai-rooms-tool.spec.ts` упал (предел 150 с) — правка добавлена в шаг 1, 16/16; `search.int-spec.ts` упал (`partial: false`: `settingOf` заменял 1 с, ниже минимума 10, умолчанием) — `#deadlineMs` читает `this.settings.get`, текст плана исправлен, 46/46; с базой: migrate 33/33, deals-transfer 22/22, hotel-tables 7/7, search-pages 5/5, search-agency 14/14, search-calendar-days 7/7, ai-replies 16/16; ai-replies-instagram 2/2; `drizzle-kit check` — «Everything's fine». Коммит `7d500935`. Пропуски задачи: `ai-compare-departures-tool.spec.ts` (тот же предел номеров) не запускался — упал в задаче 3 и исправлен там; `ai-turn-tables.int-spec.ts` (`expire_seconds` 300 очереди `ai.reply` в базе) — упал в полном `pnpm check` (задача 7), правка добавлена в шаг 1 этой задачи, после 2/2.
- **Задача 3.** Шаг 2: ai-rooms-agency — 1 failed (на местах отелей турфирмы `Six`, `Seven`, `Eight` — `more`); room-search — 1 failed | 14 passed. Шаг 4: типы упали — `test-chat-runner.int-spec.ts` без `agencyHotels` — правка добавлена в шаг 1; `ai-compare-departures-tool.spec.ts` упал (скачок часов 200 с меньше нового предела 300 с) — правка 400 с в шаг 1; после: `types-ok`, ai-rooms-agency 1/1, ai-rooms-tool 16/16, room-search 15/15, ai-compare-departures-tool 7/7, compare-departures 6/6, test-chat-tools 4/4, ai-tools 49/49, search.int 46/46, test-chat-runner 12/12. Prettier переформатировал две строки (`agencyHotels`, `AGENCY`) — текст плана заменён. Коммит `d31fd00e`.
- **Задача 4.** Шаг 2: ai-hotel-rooms-tool — 5 failed (поиск одним номером `[3, [5, 7, 9]]`, `party_in_one_room` нет); room-search — `combineHotelRooms is not a function`. Шаг 3 при первом применении: `tsc` — `own` уже объявлен в цикле `hotelDatesText` — переменная названа `ofRooms`, текст плана исправлен. Шаг 4: `types-ok`; ai-hotel-rooms-tool 5/5, ai-hotel-search-tool 13/13, room-search 16/16, ai-compare-departures-tool 7/7, ai-rooms-tool 16/16, ai-rooms-agency 1/1, ai-tools 49/49, ai-new-condition 7/7, prompt-additions-compare 3/3, ai-hotel-variants-tool 7/7, offer-list 54/54, offer-list-includes 10/10, offer-list-instagram 5/5, offer-list-kyrgyz 9/9. Prettier переформатировал два `toContain` в спеке — текст плана заменён. Коммит `13348736`.
- **Задача 5.** Шаг 2: ai-tools (part 40) — 1 failed | 49 skipped (`expected undefined to be defined`); conversation-offers — 1 failed | 7 passed (`store.sentList is not a function`). Шаг 4: `types-ok`; ai-tools 50/50, ai-model-picks 24/24, ai-new-condition 7/7, ai-rooms-tool 16/16, ai-rooms-agency 1/1, ai-hotel-rooms-tool 5/5, ai-list-flights 14/14, test-chat-tools 4/4; с базой: conversation-offers 8/8, ai-tools 19/19, ai-turn 12/12. Коммит `f74005b4`.
- **Задача 6.** Шаг 2: ai-hotel-info-tool — 1 failed | 4 passed (`expected 1 to be 2`). Шаг 4: `types-ok`; ai-hotel-info-tool 5/5, ai-hotel-photos-tool 10/10, ai-tools 50/50, ai-offer-details-tool 26/26. Коммит `0a033b40`.
- **Задача 7.** Шаг 2: ai-eval-rooms-hotel — 2 failed (`Cannot read properties of undefined (reading 'hotelInfo')`). Шаг 4: `types-ok`; ai-eval-rooms-hotel 2/2, ai-eval 47/47, ai-eval-handoff-later 7/7, ai-eval-manner 7/7, eval-checks 34/34, eval-world 32/32. Шаг 5: полный `pnpm check` — typecheck, lint, format чисто; тесты 5964 из 5966 (593 файла): известный нестабильный `samo-prices.spec.ts › a large answer` и `ai-turn-tables.int-spec.ts` (очередь `ai.reply` в базе — `expire_seconds` 600) — правка внесена в шаг 1 задачи 2, после 2/2; `pnpm build` отдельно (в `check` не дошёл из-за тестов) — admin и api Done; `check-files.mjs` — 6 files, 0 problem(s); все 110 блоков «Стало» найдены в файлах ветки.
