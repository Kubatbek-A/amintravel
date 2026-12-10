# Этап 10, часть 83 — строки ответов поставщиков в «Поиске туров»: сколько пришло, что отброшено и почему

> Порядок — `docs/superpowers/PROCESS.md`. Вид части решает координатор; автор предлагает «часть с итоговой проверкой»: отбор поиска не меняется, миграции нет, но добавлен маршрут только для роли `admin` (доступ) и в `searches.supplier_results` сохраняются строки ответов поставщиков (без личных данных клиентов).

**Источник.** Владелец 2026-12-10, снимок результатов поиска в кабинете Kompas (online.kz.kompastour.com): ОАЭ из Алматы, вылет 13.01.2027, 5 ночей, 2 взрослых, туры «AE: Шарджа из Алматы (Air Arabia)» и «AE: Дубай из Алматы (BLOCK: Flydubai)». Часть строк подсвечена зелёным, у них зелёные полоски наличия мест в отеле (у остальных — серые), например:

- Al Maha Regency Hotel Suites* 2* (Sharjah) — ROOM ONLY, Studio suite / 2ADL — 1 148 USD (Flydubai); BB — 1 179 USD (Air Arabia);
- Copthorne Hotel Sharjah* 4* (Sharjah) — BB, SUPERIOR ROOM / 2ADL — 1 179 USD;
- GSS Palace Hotel* 3* (Deira) — ROOM ONLY, STANDARD ROOM / 2ADL — 1 184 USD;
- Queen Elizabeth 2 Hotel* 4* (Bur Dubai) — BB, CLASSIC ROOM / 2ADL — 1 184 USD; STANDARD ROOM — 1 199 USD.

Звёздочка после названия есть и у некоторых не зелёных строк (Al Seef Hotel* 3*, Aryana Hotel Sharjah* 5*, Nihal Hotel Dubai* 3*). На той же странице Kompas красное предупреждение: «Dynamic туры не подлежат изменению, бронь автоматически отправляется в отель и имеет статус подтверждения…». Слова владельца: «Почему в поиске Туров и вообще везде не выходит в результатах такие помеченные туры (зеленые строки). Серые и дельные еще есть. Связаны с местами. В компасе есть но у нас в админке не отображаются», и после объяснения про склейку копий отеля: «такого тура вообще нет которые помечены зеленым».

**Откуда код.** Текст написан сразу с полным кодом по `main` `76a65ad` (последняя часть в `main` — 82); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (перед началом `git merge --ff-only origin/main` — равна `main` `76a65ad`), коммит на задачу.

## Четыре кандидата причины (без догадок)

Причина по коду не установлена: в записанных ответах поставщиков (`apps/api/test/fixtures/samo`) таких строк нет, живого доступа к поставщику из среды автора нет. Эта часть добавляет учёт, который подтверждает или исключает каждого кандидата одним снимком из админки.

1. **Строка приходит от Kompas, но отбрасывается у нас.** `toSupplierOffer`: `stopSale: price.stopSale === true || price.stopSpog === true`; `stopFlag = samoOptionalBoolean.catch(true)` — значение неожиданной формы (не `true`/`false`/`1`/`0`/`"1"`/`"0"`/`""`/`null`) читается как «остановлено»; смысл `stopSpog` в документации SAMO «не расшифрован» (`samo-wiki/summary/searchtour.md`, ~334) — наше толкование не проверено. Дальше `keepsOffer`: `hotelAvailability` с `N` в любой четверти — «нет мест», рейс туда/обратно `N`; звёзды и бюджет формы; фильтр питания страницы («BB и лучше», `fitsMealFrom`). Строка, не прошедшая `PriceSchema`, пропускается при построчном чтении (`readRows`) — считается только число и путь первых трёх.
2. **Строка от Kompas не приходит: динамические (внешние) туры.** Для них SAMO описывает двухступенчатый поиск (`DYN_SEPARATE=1` → `searchKey` → опрос `SearchHotel_SEARCH_PRICE_CHECK` → второй `SearchTour_PRICES` с `EXTERNAL_SEARCH_ID`; справочник, ~478–488), у нас `DYN_SEPARATE: false`. В живой пробе (справочник, вопросы 7 и 16) `searchKey` у Kompas всегда `""`, но на другом направлении.
3. **Строка не приходит из-за группировки и страницы.** `PARTITION_PRICE=32` — одна самая дешёвая строка на отель, читается первая страница (100 строк; «Найти больше туров» — следующие). Кроме того, мы шлём `FREIGHT=1` и `FILTER=1` (`SAMO_PRICE_FLAGS`): по документации поставщик сам не отдаёт туры без мест на рейсах и отели в стоп-продаже — такие строки до нас не доходят вовсе.
4. **Строка приходит и сохраняется, но спрятана** в карточке отеля-представителя (копии «Отель» и «Отель*» склеены через `hotel_matches`). Владелец говорит, что тура нет вовсе.

## Что выяснено (код `main` `76a65ad`)

- Транспорт отдаёт схеме весь объект под именем метода (`samo-transport.ts`: `body[action]`), `PricesPageSchema` — `looseObject` с `prices` и `pager`: `searchKey` верхнего уровня читается добавлением одного поля, переделки транспорта не нужно.
- `readRows` (`samo-adapter.ts`) отдаёт `items`, `skipped` и `problems` (путь первых трёх, без значений); строк больше `unreadableRowsAllowed` — вся страница `unknown`.
- Путь поиска страницы: `SearchService.search` → `#askPlans` → `#askSupplier` → `#ask`/`#more` → `#request` (`adapter.searchOffers`) → `#recordsOf` (свой отель поиска одного отеля, рейс бота, `keepsOffer`, `keep` = `fitsMealFrom`) → статусы `statusOf(…, kept)` → `store.save({ supplierResults })`. Для страницы (`forAi` нет) после `#recordsOf` ничего не отбрасывается (двойники, Room Only и чартер — только у бота).
- `searches.supplier_results` — `jsonb` массив `SearchSupplierStatus`; его отдают `POST /api/search` (`#results`), `GET /api/searches/:id/panel` (`SearchPanel.panel`) и копирует список бота (`#storedList`). Других читателей нет.
- Маршруты поиска — `@Roles('manager', 'admin')` на классе; `@Roles('admin')` на методе перекрывает (`RolesGuard`: `getAllAndOverride`).

## Решения автора

1. **Учёт — на пути поиска страницы, сохраняется только для него.** Тот же `#recordsOf` считает для всех поисков (дёшево: счётчики и до 200 образцов на поставщика), но сохраняется только поиск без `forAi` — страница «Поиск туров» и «Найти больше туров» под отелем. Ответы бота не меняются: статусы поиска бота сохраняются как были.
2. **Хранение — без миграции**: поле `rows` у статуса поставщика в `searches.supplier_results` (тот же срок жизни, что у поиска). Ответы `POST /api/search`, `GET /api/searches/:id/panel` и копия списка бота его вырезают (`answerStatus`), так что менеджер и бот его не получают. Читает только `GET /api/searches/:id/rows` (`@Roles('admin')`); сохранённое иной формы — «нет учёта».
3. **`searchKey`**: `PricesPageSchema` читает его (текст или число; пустой — нет) и отдаёт только признак `dynamic: true`; сам ключ не хранится и не показывается. Документация говорит «`searchKey` возвращается всегда», а у Kompas он всегда `""` (справочник, вопросы 7 и 16) — непустой у Kompas и есть признак.
4. **Причина отбрасывания** — `dropReasonOf` в `search-results.ts`; `keepsOffer` теперь `dropReasonOf(…) === undefined` (тот же `isSellable`, тот же порядок звёзд и бюджета) — поведение то же, его тесты не менялись. Причины `#recordsOf`: `other_hotel` (поиск одного отеля), `flight_asked` (рейс бота), причины `dropReasonOf`, `meal` (фильтр страницы).
5. **Какой флаг остановил** — адаптер (`stopBy`): `stopSale` как он есть → `stop_sale`, иначе `stopSpog` → `stop_spog`, иначе (значение неожиданной формы) → `stop_flag`; для `stop_flag` учёт держит счётчик по тексту обоих флагов (`stopSale="Y" stopSpog=""`).
6. **Сырые значения** (`rowFacts`) — JSON-текст значения как пришло (`""`, `"1"`, `0`, `true`), до 200 знаков: `stopSale`, `stopSpog`, `hotelAvailability`, `momentConfirm`, `bron`, `spo`, `packetType`, `external`, `externalInfo`, `color`, `best`, `freights.econom.in/out`. `color` и `best` добавлены сверх задания: в ответе SAMO есть поле `color` (`"white"` в записанном ответе Kompas) — возможно, им кабинет и красит строки. У сохранённых вариантов `stopSale`, `stopSpog`, `momentConfirm` как пришли — в `details.supplierFlags` (`offers.raw`); `hotelAvailability` там уже был. В карточке тура не показываются — перенос.
7. **Образцы** — до `SEARCH_ROW_SAMPLES_MAX` = 200 на поставщика, по порядку ответов (в каждом ответе сначала непрочитанные строки); числа считаются по всем строкам.
8. **Страницы** — суммой по окнам дат поиска: «Прочитано страниц: X из Y», когда Y больше X.
9. **Админка** — блок «Строки ответов поставщиков» внизу «Сводки по поставщикам» (только у администратора, запрос делается только для него) и окно «Отброшенные варианты» с поиском по названию отеля на клиенте.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), тесты затронутых файлов. В конце части — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`; интеграционные затронутых файлов и `e2e-smoke.sh` — на временном PostgreSQL 16.
2. Отбор поиска, ответы бота и менеджера не меняются. Миграций нет. Живых запросов к поставщикам нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/83-search-dropped-rows.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Контракты и адаптер SAMO — что сказала строка, какой флаг остановил, непрочитанные строки, `searchKey`

**Files:**
- Modify: `packages/contracts/src/search-panel.ts`, `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-prices.ts`, `apps/api/src/suppliers/samo/samo-adapter.ts`
- Tests: `packages/contracts/src/search-panel.spec.ts`, `apps/api/src/suppliers/samo/samo-prices.spec.ts`, `apps/api/test/samo-adapter-search.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/search-panel.spec.ts`

Было:

```ts
  PanelHotelListResponseSchema,
  SEARCH_PANEL_HOTEL_LIST_MAX,
} from './search-panel.js';
import { SEARCH_MAX_RESORTS } from './search.js';
```

Стало:

```ts
  PanelHotelListResponseSchema,
  SEARCH_PANEL_HOTEL_LIST_MAX,
  SEARCH_ROW_SAMPLES_MAX,
  type SearchRowSample,
  SearchRowsResponseSchema,
  SupplierRowReportSchema,
} from './search-panel.js';
import { SEARCH_MAX_RESORTS } from './search.js';

describe('the rows of the answers of a search (stage 10, part 83)', () => {
  const sample: SearchRowSample = {
    reason: 'stop_spog',
    field: null,
    hotel: 'Al Maha Regency Hotel Suites*',
    category: '2*',
    resort: 'Sharjah',
    room: 'Studio suite',
    meal: 'ROOM ONLY',
    checkIn: '2027-01-13',
    nights: 5,
    price: 1148,
    currency: 'USD',
    tour: 'AE: Дубай из Алматы (BLOCK: Flydubai)',
    raw: { stopSale: '""', stopSpog: '"1"' },
  };
  const report = {
    rows: 2,
    kept: 1,
    reasons: { stop_spog: 1 },
    unreadable: {},
    oddFlags: {},
    dynamic: false,
    pages: { read: 1, total: 1 },
    samples: [sample],
  };

  it('reads the report of a supplier and the answer of the route', () => {
    expect(SupplierRowReportSchema.parse(report)).toEqual(report);
    expect(
      SearchRowsResponseSchema.parse({
        searchId: 's1',
        suppliers: [
          { supplier: 'kompas', name: 'Kompas', report },
          { supplier: 'crystalbay', name: 'Crystal Bay', report: null },
        ],
      }).suppliers[1]!.report,
    ).toBeNull();
  });

  it('takes no reason it does not know and no more rows than its limit', () => {
    expect(
      SupplierRowReportSchema.safeParse({ ...report, samples: [{ ...sample, reason: 'green' }] })
        .success,
    ).toBe(false);
    expect(
      SupplierRowReportSchema.safeParse({
        ...report,
        samples: Array.from({ length: SEARCH_ROW_SAMPLES_MAX + 1 }, () => sample),
      }).success,
    ).toBe(false);
    expect(SupplierRowReportSchema.safeParse({ ...report, rows: -1 }).success).toBe(false);
  });
});
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.spec.ts`

Было:

```ts
            // The check-in a day after the flight, and the id of the currency (stage 9, part 5).
            hotelCheckIn: '2014-02-16',
            currencyId: '2',
          },
        },
      ],
      skipped: 0,
      problems: [],
    });
  });
```

Стало:

```ts
            // The check-in a day after the flight, and the id of the currency (stage 9, part 5).
            hotelCheckIn: '2014-02-16',
            currencyId: '2',
            // The stop flags and the instant confirmation as they came (stage 10, part 83).
            supplierFlags: 'stopSale="" stopSpog="" momentConfirm=""',
          },
          // What the price said of its sale, as it came (stage 10, part 83).
          rowFacts: {
            stopSale: '""',
            stopSpog: '""',
            hotelAvailability: '"YYFR"',
            momentConfirm: '""',
            bron: '"1"',
            spo: '""',
            packetType: '"0"',
            external: '"0"',
            color: '"white"',
            best: '"0"',
            'freights.econom.in': '"Y"',
            'freights.econom.out': '"Y"',
          },
        },
      ],
      skipped: 0,
      problems: [],
    });
  });
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.spec.ts`

Было:

```ts
        currencyId: '2',
        // The meal group of the price (stage 10, part 4).
        mealGroup: 'ROOM ONLY',
      },
    });
  });
```

Стало:

```ts
        currencyId: '2',
        // The meal group of the price (stage 10, part 4).
        mealGroup: 'ROOM ONLY',
        // The stop flags and the instant confirmation as they came (stage 10, part 83).
        supplierFlags: 'stopSale="" stopSpog="" momentConfirm=""',
      },
      rowFacts: {
        stopSale: '""',
        stopSpog: '""',
        hotelAvailability: '"RRRR"',
        momentConfirm: '""',
        bron: 'true',
        spo: '"DXB_BSZ_578-FZ-G+ GDS"',
        packetType: '0',
        external: '0',
        color: '"white"',
        best: '0',
        'freights.econom.in': '"Y"',
        'freights.econom.out': '"Y"',
      },
    });
  });

  // Stage 10, part 83 (the owner, 2026-12-10: the green rows of Kompas not in «Поиск туров»).
  describe('what a row said, for the report of the rows of a search (stage 10, part 83)', () => {
    it('keeps the values the sale is decided by as they came, and the flags in the details', () => {
      const offer = one({ momentConfirm: '1', external: 0, externalInfo: { 7: { external: 1 } } });

      expect(offer.rowFacts).toMatchObject({
        stopSale: '""',
        stopSpog: '""',
        momentConfirm: '"1"',
        external: '0',
        externalInfo: '{"7":{"external":1}}',
      });
      expect(offer.details).toMatchObject({
        supplierFlags: 'stopSale="" stopSpog="" momentConfirm="1"',
      });
      expect(offer).not.toHaveProperty('stopBy');
      // A flag the price does not have is not said.
      const without = offersOf([
        Object.fromEntries(Object.entries(PRICE).filter(([name]) => name !== 'stopSpog')),
      ])[0]!;
      expect(without.rowFacts).not.toHaveProperty('stopSpog');
      expect(without.details).toMatchObject({ supplierFlags: 'stopSale="" momentConfirm=""' });
    });

    it('cuts a long value', () => {
      const facts = one({ externalInfo: 'x'.repeat(500) }).rowFacts!;
      expect(facts['externalInfo']).toHaveLength(200);
      expect(facts['externalInfo']!.endsWith('…')).toBe(true);
    });

    it('tells which flag stopped a price: stopSale, stopSpog, or one of an unexpected form', () => {
      expect(one({ stopSale: '1' })).toMatchObject({ stopSale: true, stopBy: 'stop_sale' });
      expect(one({ stopSpog: '1' })).toMatchObject({ stopSale: true, stopBy: 'stop_spog' });
      expect(one({ stopSale: true, stopSpog: 1 })).toMatchObject({ stopBy: 'stop_sale' });
      const odd = one({ stopSpog: 'Y' });
      expect(odd).toMatchObject({ stopSale: true, stopBy: 'stop_flag' });
      expect(odd.rowFacts).toMatchObject({ stopSale: '""', stopSpog: '"Y"' });
      // A proper stopSpog with an odd stopSale: the special offer is stopped.
      expect(one({ stopSale: 'Y', stopSpog: '1' })).toMatchObject({ stopBy: 'stop_spog' });
      expect(one({ stopSale: '0', stopSpog: '' })).not.toHaveProperty('stopBy');
    });

    it('keeps a row left out: the first field it failed on, what of it could be read, its flags', () => {
      const listing = readPrices(
        [PRICE, { ...PRICE, hotel: '  ', hotelAvailability: 'NNNN' }],
        CONTEXT,
      );

      expect(listing).toMatchObject({ skipped: 1, problems: ['[1].hotel'] });
      expect(listing.items).toHaveLength(1);
      expect(listing.unread).toEqual([
        {
          field: 'hotel',
          text: {
            category: '*****',
            resort: 'Antalya',
            room: 'STD ROOM',
            meal: 'UAI',
            checkIn: '20140215',
            nights: '13',
            price: '601',
            currency: 'USD',
            tour: 'Antalya for online',
          },
          facts: expect.objectContaining({ hotelAvailability: '"NNNN"', stopSpog: '""' }) as object,
        },
      ]);
      // A row that is not an object: the row itself.
      expect(readPrices([PRICE, 'row'], CONTEXT).unread).toEqual([
        { field: '', text: {}, facts: {} },
      ]);
      // Nothing left out: no list of them.
      expect(readPrices([PRICE], CONTEXT)).not.toHaveProperty('unread');
    });

    it('says an answer has dynamic tours when its searchKey is not empty', () => {
      expect(PricesPageSchema.parse({ prices: [], searchKey: 'CAT_1$42#dynamic_7' })).toEqual({
        prices: [],
        dynamic: true,
      });
      expect(PricesPageSchema.parse({ prices: [], searchKey: 42 })).toMatchObject({
        dynamic: true,
      });
      // Kompas: `""` always (reference, section 7, questions 7 and 16).
      expect(PricesPageSchema.parse(live.SearchTour_PRICES)).not.toHaveProperty('dynamic');
      expect(PricesPageSchema.parse({ prices: [], searchKey: '  ' })).toEqual({ prices: [] });
      expect(PricesPageSchema.parse({ prices: [], searchKey: { key: 1 } })).toEqual({
        prices: [],
      });
    });
  });
```

#### Правка `apps/api/test/samo-adapter-search.spec.ts`

Было:

```ts
  it('asks for the currency of the direction once, then for prices in it, and reads the offers', async () => {
```

Стало:

```ts
  it('passes on the rows left out and a searchKey of the answer (stage 10, part 83)', async () => {
    fake.reply('SearchTour_PRICES', {
      json: {
        SearchTour_PRICES: {
          prices: [PRICE, { ...PRICE, hotelKey: 'x' }],
          searchKey: 'CAT_1$42#dynamic_7',
          pager: { current: 1, total: 3 },
        },
      },
    });

    const listing = await adapter.searchOffers(QUERY, 1);

    expect(listing).toMatchObject({ skipped: 1, dynamic: true, pages: { current: 1, total: 3 } });
    expect(listing.items).toHaveLength(1);
    expect(listing.unread).toEqual([
      expect.objectContaining({
        field: 'hotelKey',
        text: expect.objectContaining({ hotel: 'Adora Golf Resort' }) as object,
      }),
    ]);
  });

  it('asks for the currency of the direction once, then for prices in it, and reads the offers', async () => {
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run packages/contracts/src/search-panel.spec.ts apps/api/src/suppliers/samo/samo-prices.spec.ts apps/api/test/samo-adapter-search.spec.ts
```

Ожидается: контракты — нет `SupplierRowReportSchema` (`Cannot read properties of undefined`); `samo-prices.spec.ts` — нет `rowFacts`, `supplierFlags`, `stopBy`, `unread`, `dynamic`; адаптер — нет `dynamic` и `unread`.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
export const SupplierLinkResponseSchema = z.object({
  url: z.url({ protocol: /^https$/ }).nullable(),
  missing: z.enum(SUPPLIER_LINK_MISSING).nullable(),
  choose: z.object({ room: z.string(), meal: z.string() }),
});
export type SupplierLinkResponse = z.infer<typeof SupplierLinkResponseSchema>;
```

Стало:

```ts
export const SupplierLinkResponseSchema = z.object({
  url: z.url({ protocol: /^https$/ }).nullable(),
  missing: z.enum(SUPPLIER_LINK_MISSING).nullable(),
  choose: z.object({ room: z.string(), meal: z.string() }),
});
export type SupplierLinkResponse = z.infer<typeof SupplierLinkResponseSchema>;

/**
 * Why a row of a supplier's answer to a search is not among its results (stage 10, part 83 — the
 * owner, 2026-12-10: the green rows of Kompas, «в компасе есть но у нас в админке не
 * отображаются»): not read (`unreadable`: a field the search needs missing or of another form);
 * stopped — the supplier's stop-sale (`stop_sale`), its stop of the special offer (`stop_spog`), a
 * stop flag of an unexpected form read as stopped (`stop_flag`); no rooms in the hotel
 * (`hotel_no_rooms`); no seats there or back (`flight_there_no`, `flight_back_no`); not the stars
 * or over the budget asked (`stars`, `budget`); a meal below the class the page asked (`meal`);
 * another hotel than the one asked (`other_hotel`); not the flight the customer asked the bot for
 * (`flight_asked`).
 */
export const SEARCH_ROW_REASONS = [
  'unreadable',
  'stop_sale',
  'stop_spog',
  'stop_flag',
  'hotel_no_rooms',
  'flight_there_no',
  'flight_back_no',
  'stars',
  'budget',
  'meal',
  'other_hotel',
  'flight_asked',
] as const;
export type SearchRowReason = (typeof SEARCH_ROW_REASONS)[number];

/** The rows dropped kept of each supplier of a search at most (stage 10, part 83). */
export const SEARCH_ROW_SAMPLES_MAX = 200;
/** The longest text of a row kept: a name, a value as the supplier sent it. */
export const SEARCH_ROW_TEXT_MAX = 200;
/** The longest name of a field of a row. */
export const SEARCH_ROW_FIELD_MAX = 40;

const RowTextSchema = z.string().max(SEARCH_ROW_TEXT_MAX);
const RowFieldSchema = z.string().max(SEARCH_ROW_FIELD_MAX);
const RowCountSchema = z.int().min(0);

/**
 * A row dropped, as the report keeps it: why; the first field an unreadable row failed on (`` — the
 * row itself; null — a row read); the hotel, the room and meal, the date and nights, the price and
 * the tour as far as they could be read; the supplier's own values of the fields the sale is
 * decided by, as it sent them (`stopSpog` → `"1"`).
 */
export const SearchRowSampleSchema = z.object({
  reason: z.enum(SEARCH_ROW_REASONS),
  field: RowFieldSchema.nullable(),
  hotel: RowTextSchema,
  category: RowTextSchema.nullable(),
  resort: RowTextSchema,
  room: RowTextSchema,
  meal: RowTextSchema,
  checkIn: RowTextSchema.nullable(),
  nights: z.int().nullable(),
  price: z.number().nullable(),
  currency: RowTextSchema.nullable(),
  tour: RowTextSchema.nullable(),
  raw: z.record(RowFieldSchema, RowTextSchema),
});
export type SearchRowSample = z.infer<typeof SearchRowSampleSchema>;

/**
 * What one supplier's answers to a search held (stage 10, part 83): the rows (read or not), those
 * kept, those dropped by why; the unreadable by the first field they failed on; the stops by a flag
 * of an unexpected form by the text of the stop flags (`stopSale="Y" stopSpog=""`); an answer with
 * dynamic tours, not asked (a `searchKey`); the pages of the windows read and those the supplier
 * counts, together; the rows dropped, SEARCH_ROW_SAMPLES_MAX at most, in the order of the answers.
 */
export const SupplierRowReportSchema = z.object({
  rows: RowCountSchema,
  kept: RowCountSchema,
  reasons: z.partialRecord(z.enum(SEARCH_ROW_REASONS), RowCountSchema),
  unreadable: z.record(RowFieldSchema, RowCountSchema),
  oddFlags: z.record(RowTextSchema, RowCountSchema),
  dynamic: z.boolean(),
  pages: z.object({ read: RowCountSchema, total: RowCountSchema }),
  samples: z.array(SearchRowSampleSchema).max(SEARCH_ROW_SAMPLES_MAX),
});
export type SupplierRowReport = z.infer<typeof SupplierRowReportSchema>;

/**
 * How a supplier took part in a search as it is stored (`searches.supplier_results`): the status
 * and, of the page's search, what its answers held (stage 10, part 83) — the answers of the search
 * and of its page leave `rows` out.
 */
export type StoredSupplierStatus = SearchSupplierStatus & { rows?: SupplierRowReport };

/**
 * Response of `GET /api/searches/:id/rows` (stage 10, part 83; the administrator's alone): what each
 * supplier's answers held; `report` null — none kept (not asked, a search of the AI, a search before
 * the part).
 */
export const SearchRowsResponseSchema = z.object({
  searchId: z.string(),
  suppliers: z.array(
    z.object({
      supplier: z.string(),
      name: z.string(),
      report: SupplierRowReportSchema.nullable(),
    }),
  ),
});
export type SearchRowsResponse = z.infer<typeof SearchRowsResponseSchema>;
```

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
  SearchQuerySchema,
  SearchSupplierStatusSchema,
} from './search.js';
```

Стало:

```ts
  SearchQuerySchema,
  type SearchSupplierStatus,
  SearchSupplierStatusSchema,
} from './search.js';
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
/**
 * A large directory as read: the rows that could be read, and how many could not. A row without a
 * field we need (an id, a name, a hotel's resort) is left out rather than failing the whole
 * directory; too many such rows fail the call (`unknown`): then it is our reading that is wrong.
 */
export interface SupplierListing<T> {
```

Стало:

```ts
/**
 * The supplier's own values of a row's fields, as they came, by name (stage 10, part 83: the report
 * of the rows of a search) — `stopSpog` → `"1"`.
 */
export type SupplierRowFacts = Readonly<Record<string, string>>;

/** What of a row left out could be read, as text (stage 10, part 83). */
export interface SupplierRowText {
  hotel?: string;
  category?: string;
  resort?: string;
  room?: string;
  meal?: string;
  checkIn?: string;
  nights?: string;
  price?: string;
  currency?: string;
  tour?: string;
}

/** A row of an answer left out as unreadable (stage 10, part 83). */
export interface SupplierUnreadRow {
  /** The first field it failed on (`hotel`); empty — the row itself is not of the form. */
  field: string;
  text: SupplierRowText;
  facts: SupplierRowFacts;
}

/**
 * A large directory as read: the rows that could be read, and how many could not. A row without a
 * field we need (an id, a name, a hotel's resort) is left out rather than failing the whole
 * directory; too many such rows fail the call (`unknown`): then it is our reading that is wrong.
 */
export interface SupplierListing<T> {
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
   * supplier says; absent when it does not say.
   */
  pages?: { current: number; total: number };
}
```

Стало:

```ts
   * supplier says; absent when it does not say.
   */
  pages?: { current: number; total: number };
  /**
   * The rows left out, each with the field it failed on and what of it could be read (stage 10,
   * part 83: the report of the rows of a search); absent when none, or the list does not keep them.
   */
  unread?: SupplierUnreadRow[];
  /**
   * The answer says the supplier has dynamic tours, asked apart (SAMO: a `searchKey`,
   * `DYN_SEPARATE`; stage 10, part 83); absent — not said.
   */
  dynamic?: boolean;
}
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
  /** The supplier stopped selling it (stop-sale). */
  stopSale: boolean;
  request: SupplierOfferRequest;
```

Стало:

```ts
  /** The supplier stopped selling it (stop-sale). */
  stopSale: boolean;
  /**
   * Which flag stopped it (stage 10, part 83: the report of the rows of a search): the supplier's
   * stop-sale (`stop_sale`), its stop of the special offer (`stop_spog`), a flag of an unexpected
   * form read as stopped (`stop_flag`); absent — not stopped, or the adapter does not say.
   */
  stopBy?: 'stop_sale' | 'stop_spog' | 'stop_flag';
  /**
   * The supplier's own values of the fields its sale is decided by (stage 10, part 83): for the
   * report of the rows of a search, never stored with the offer.
   */
  rowFacts?: SupplierRowFacts;
  request: SupplierOfferRequest;
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
import type { OfferAvailability } from '@amin/contracts';
import * as z from 'zod';
import type { SupplierOffer, SupplierSearchQuery } from '../travel-supplier.js';
```

Стало:

```ts
import { type OfferAvailability, SEARCH_ROW_FIELD_MAX, SEARCH_ROW_TEXT_MAX } from '@amin/contracts';
import * as z from 'zod';
import type {
  SupplierOffer,
  SupplierRowText,
  SupplierSearchQuery,
  SupplierUnreadRow,
} from '../travel-supplier.js';
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
/** A page of prices as the answer gives it, and which page of how many it is, when it says. */
export interface SamoPricesPage {
  prices: unknown[];
  pages?: { current: number; total: number };
}

/**
 * The answer: `{prices: [...], pager: {current, total}}` (`prices` empty, `""` or absent is no
 * prices — the page after the last one comes as `{"prices":[],"searchKey":""}`) or a plain list.
 * Each price is checked on its own (`PriceSchema`): an unreadable one is left out and counted.
 */
export const PricesPageSchema = z
  .union([
    samoList(z.unknown()),
    z.looseObject({ prices: samoOptional(samoList(z.unknown())), pager: PagerSchema }),
  ])
  .transform((answer): SamoPricesPage => {
    if (Array.isArray(answer)) return { prices: answer };
    const page: SamoPricesPage = { prices: answer.prices ?? [] };
    if (answer.pager) page.pages = answer.pager;
    return page;
  });
```

Стало:

```ts
/**
 * A page of prices as the answer gives it, and which page of how many it is, when it says;
 * `dynamic` — it has a `searchKey`: the supplier has dynamic tours (stage 10, part 83).
 */
export interface SamoPricesPage {
  prices: unknown[];
  pages?: { current: number; total: number };
  dynamic?: boolean;
}

/**
 * The answer: `{prices: [...], pager: {current, total}}` (`prices` empty, `""` or absent is no
 * prices — the page after the last one comes as `{"prices":[],"searchKey":""}`) or a plain list.
 * Each price is checked on its own (`PriceSchema`): an unreadable one is left out and counted.
 * `searchKey` (stage 10, part 83): the key of the search of the dynamic tours of the two-step
 * search (reference, section 3) — Kompas sends `""` always (section 7, questions 7 and 16), so one
 * not empty says the supplier has such tours, which we do not ask (`DYN_SEPARATE`); the key itself
 * is not kept.
 */
export const PricesPageSchema = z
  .union([
    samoList(z.unknown()),
    z.looseObject({
      prices: samoOptional(samoList(z.unknown())),
      pager: PagerSchema,
      searchKey: extra(z.union([z.string().trim(), z.number()])),
    }),
  ])
  .transform((answer): SamoPricesPage => {
    if (Array.isArray(answer)) return { prices: answer };
    const page: SamoPricesPage = { prices: answer.prices ?? [] };
    if (answer.pager) page.pages = answer.pager;
    if (answer.searchKey !== undefined && answer.searchKey !== '') page.dynamic = true;
    return page;
  });
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
  const value = econom['class'].trim();
  return value === '' || value.length > 20 ? undefined : value;
}
```

Стало:

```ts
  const value = econom['class'].trim();
  return value === '' || value.length > 20 ? undefined : value;
}

/**
 * The fields of a price whose values the report of the rows of a search shows as they came (stage
 * 10, part 83 — the owner, 2026-12-10: the green rows of Kompas not in «Поиск туров»): the stop
 * flags, the rooms of the hotel, the instant confirmation, «can be booked», the special offer, the
 * kind of the package, a tour of an external supplier (`external`, `externalInfo`), and what may
 * mark a row in the operator's own search (`color`, `best`); the seats of the economy class besides
 * (`freights.econom.in`, `.out`).
 */
export const SAMO_ROW_FACTS = [
  'stopSale',
  'stopSpog',
  'hotelAvailability',
  'momentConfirm',
  'bron',
  'spo',
  'packetType',
  'external',
  'externalInfo',
  'color',
  'best',
] as const;

/** The flags of a price kept in its details as they came (stage 10, part 83: `supplierFlags`). */
const KEPT_FLAGS = ['stopSale', 'stopSpog', 'momentConfirm'] as const;

/**
 * A value as it came, as a short text: JSON (`"1"`, `""`, `0`, `true`, `null`), cut to
 * SEARCH_ROW_TEXT_MAX with «…».
 */
export function rawText(value: unknown): string {
  let text: string;
  try {
    text = JSON.stringify(value) ?? 'undefined';
  } catch {
    text = '?';
  }
  return (
    text.length > SEARCH_ROW_TEXT_MAX ? `${text.slice(0, SEARCH_ROW_TEXT_MAX - 1)}…` : text
  ).toWellFormed();
}

/** The values of SAMO_ROW_FACTS a row has, and the seats of its economy class, as they came. */
export function rowFactsOf(row: unknown): Record<string, string> {
  const facts: Record<string, string> = {};
  if (!isRecord(row)) return facts;
  for (const name of SAMO_ROW_FACTS) {
    if (name in row) facts[name] = rawText(row[name]);
  }
  const freights = row['freights'];
  const econom = isRecord(freights) ? freights['econom'] : undefined;
  if (isRecord(econom)) {
    for (const direction of ['in', 'out'] as const) {
      if (direction in econom) facts[`freights.econom.${direction}`] = rawText(econom[direction]);
    }
  }
  return facts;
}

/** The fields of a row shown by name (SupplierRowText), as a price names them. */
const ROW_TEXT_FIELDS = {
  hotel: 'hotel',
  category: 'star',
  resort: 'town',
  room: 'room',
  meal: 'meal',
  checkIn: 'checkIn',
  nights: 'nights',
  price: 'price',
  currency: 'currency',
  tour: 'tour',
} as const satisfies Record<keyof SupplierRowText, string>;

/** What of a row can be read as text, field by field: a text or a number, not empty. */
export function rowTextOf(row: unknown): SupplierRowText {
  const text: SupplierRowText = {};
  if (!isRecord(row)) return text;
  for (const [key, field] of Object.entries(ROW_TEXT_FIELDS) as [keyof SupplierRowText, string][]) {
    const value = row[field];
    if (typeof value !== 'string' && typeof value !== 'number') continue;
    const said = String(value).trim();
    if (said !== '') text[key] = said.slice(0, SEARCH_ROW_TEXT_MAX);
  }
  return text;
}

/**
 * A row left out as unreadable (stage 10, part 83): the first field it failed on (`` — the row
 * itself), what of it could be read, its flags.
 */
export function unreadRowOf(row: unknown, path: readonly PropertyKey[]): SupplierUnreadRow {
  const [first] = path;
  return {
    field: typeof first === 'string' ? first.slice(0, SEARCH_ROW_FIELD_MAX) : '',
    text: rowTextOf(row),
    facts: rowFactsOf(row),
  };
}

/**
 * Which flag stopped a price (stage 10, part 83): `stopSale` as it came, then `stopSpog`; else a
 * flag of an unexpected form, which PriceSchema reads as stopped.
 */
function stopByOf(row: unknown): NonNullable<SupplierOffer['stopBy']> {
  const values: Record<string, unknown> = isRecord(row) ? row : {};
  const sale = samoOptionalBoolean.safeParse(values['stopSale']);
  if (sale.success && sale.data === true) return 'stop_sale';
  const spog = samoOptionalBoolean.safeParse(values['stopSpog']);
  if (spog.success && spog.data === true) return 'stop_spog';
  return 'stop_flag';
}
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
/** A price as an offer of the common model. */
export function toSupplierOffer(price: SamoPrice, context: SamoPriceContext): SupplierOffer {
```

Стало:

```ts
/**
 * A price as an offer of the common model; `row` — the price as it came (stage 10, part 83: what it
 * said of its sale, which flag stopped it).
 */
export function toSupplierOffer(
  price: SamoPrice,
  context: SamoPriceContext,
  row?: unknown,
): SupplierOffer {
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
  const flightClass = flightClassOf(price.freights);
  if (flightClass !== undefined) details['flightClass'] = flightClass;
  const offer: SupplierOffer = {
```

Стало:

```ts
  const flightClass = flightClassOf(price.freights);
  if (flightClass !== undefined) details['flightClass'] = flightClass;
  // What the price said of its sale, as it came (stage 10, part 83): for the report of the rows of
  // a search; its stop flags and instant confirmation are kept in its details too.
  const facts = row === undefined ? undefined : rowFactsOf(row);
  if (facts !== undefined) {
    const flags = KEPT_FLAGS.flatMap((name) =>
      facts[name] === undefined ? [] : [`${name}=${facts[name]}`],
    );
    if (flags.length > 0) details['supplierFlags'] = flags.join(' ');
  }
  const offer: SupplierOffer = {
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
  if (price.star) offer.category = price.star;
  if (price.momentConfirm !== undefined) offer.instantConfirmation = price.momentConfirm;
  return offer;
}
```

Стало:

```ts
  if (price.star) offer.category = price.star;
  if (price.momentConfirm !== undefined) offer.instantConfirmation = price.momentConfirm;
  if (facts !== undefined) {
    offer.rowFacts = facts;
    if (offer.stopSale) offer.stopBy = stopByOf(row);
  }
  return offer;
}
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
  type SupplierTour,
  type TravelSupplier,
} from '../travel-supplier.js';
```

Стало:

```ts
  type SupplierTour,
  type SupplierUnreadRow,
  type TravelSupplier,
} from '../travel-supplier.js';
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
  searchParams,
  toSupplierOffer,
} from './samo-prices.js';
```

Стало:

```ts
  searchParams,
  toSupplierOffer,
  unreadRowOf,
} from './samo-prices.js';
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
/**
 * Rows of an answer read one by one: an unreadable row is left out and counted; more than
 * `unreadableRowsAllowed` of them fail the call with `unknown`, naming where the first one went
 * wrong (never its values).
 */
export function readRows<S extends z.ZodType, T>(
  action: string,
  values: readonly unknown[],
  row: S,
  map: (value: z.output<S>) => T,
): SupplierListing<T> {
  const items: T[] = [];
  const problems: string[] = [];
  let skipped = 0;
  let first: z.core.$ZodIssue | undefined;
  values.forEach((value, index) => {
    const parsed = row.safeParse(value);
    if (parsed.success) {
      items.push(map(parsed.data));
      return;
    }
    skipped += 1;
    const [issue] = parsed.error.issues;
    first ??= issue;
```

Стало:

```ts
/**
 * Rows of an answer read one by one: an unreadable row is left out and counted; more than
 * `unreadableRowsAllowed` of them fail the call with `unknown`, naming where the first one went
 * wrong (never its values). `map` gets the row as it came too, `skip` each row left out with its
 * first issue (stage 10, part 83: the prices of a search).
 */
export function readRows<S extends z.ZodType, T>(
  action: string,
  values: readonly unknown[],
  row: S,
  map: (value: z.output<S>, raw: unknown) => T,
  skip?: (raw: unknown, issue: z.core.$ZodIssue | undefined) => void,
): SupplierListing<T> {
  const items: T[] = [];
  const problems: string[] = [];
  let skipped = 0;
  let first: z.core.$ZodIssue | undefined;
  values.forEach((value, index) => {
    const parsed = row.safeParse(value);
    if (parsed.success) {
      items.push(map(parsed.data, value));
      return;
    }
    skipped += 1;
    const [issue] = parsed.error.issues;
    skip?.(value, issue);
    first ??= issue;
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
/** The prices of a `SearchTour_PRICES` answer as offers, read row by row. */
export function readPrices(
  values: readonly unknown[],
  context: SamoPriceContext,
): SupplierListing<SupplierOffer> {
  return readRows('SearchTour_PRICES', values, PriceSchema, (price) =>
    toSupplierOffer(price, context),
  );
}
```

Стало:

```ts
/**
 * The prices of a `SearchTour_PRICES` answer as offers, read row by row; the rows left out, each
 * with the field it failed on and what of it could be read (stage 10, part 83: `unread`).
 */
export function readPrices(
  values: readonly unknown[],
  context: SamoPriceContext,
): SupplierListing<SupplierOffer> {
  const unread: SupplierUnreadRow[] = [];
  const listing = readRows(
    'SearchTour_PRICES',
    values,
    PriceSchema,
    (price, raw) => toSupplierOffer(price, context, raw),
    (raw, issue) => {
      unread.push(unreadRowOf(raw, issue?.path ?? []));
    },
  );
  return unread.length === 0 ? listing : { ...listing, unread };
}
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
      childrenAges: query.childrenAges,
      currencyId,
    });
    return answer.pages ? { ...listing, pages: answer.pages } : listing;
  }
```

Стало:

```ts
      childrenAges: query.childrenAges,
      currencyId,
    });
    return {
      ...listing,
      ...(answer.pages === undefined ? {} : { pages: answer.pages }),
      // The supplier has dynamic tours, not asked (stage 10, part 83).
      ...(answer.dynamic === true ? { dynamic: true } : {}),
    };
  }
```

Затем — типы и тесты задачи:

```bash
pnpm --filter @amin/contracts build
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run packages/contracts/src/search-panel.spec.ts apps/api/src/suppliers apps/api/test/samo-adapter-search.spec.ts apps/api/test/samo-live-samples.spec.ts
```

- [ ] **Step 4: Коммит**

```bash
git add packages/contracts apps/api
git commit -m "feat(suppliers): stage 10, part 83 — a price says what it said of its sale and which flag stopped it, the rows left out and a searchKey of the answer"
```

### Task 2: Поиск — учёт строк каждого поставщика, хранение у статуса, маршрут администратора

**Files:**
- Create: `apps/api/src/search/row-report.ts`, `apps/api/src/search/row-report.spec.ts`
- Modify: `apps/api/src/search/search-results.ts`, `apps/api/src/search/search.service.ts`, `apps/api/src/search/search-panel.ts`, `apps/api/src/search/search.controller.ts`, `apps/api/src/search/search-store.ts`, `apps/api/src/db/schema.ts`
- Tests: `apps/api/src/search/search-results.spec.ts`, `apps/api/test/search-panel.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/search/search-results.spec.ts`

Было:

```ts
import {
  compareOffers,
  keepsOffer,
```

Стало:

```ts
import {
  compareOffers,
  dropReasonOf,
  keepsOffer,
```

#### Правка `apps/api/src/search/search-results.spec.ts`

Было:

```ts
  it('converts a price into the currency of a budget through som', () => {
```

Стало:

```ts
  // Stage 10, part 83: why an offer does not stay, for the report of the rows of a search.
  it.each([
    ['nothing: it stays', {}, undefined],
    ['a stop-sale the adapter names no flag of', { stopSale: true }, 'stop_sale'],
    ['a stop of the special offer', { stopSale: true, stopBy: 'stop_spog' as const }, 'stop_spog'],
    [
      'a stop flag of an unexpected form',
      { stopSale: true, stopBy: 'stop_flag' as const },
      'stop_flag',
    ],
    ['no rooms', { hotelAvailability: 'no' as const }, 'hotel_no_rooms'],
    [
      'no seats there',
      { flightThere: 'no' as const, flightBack: 'no' as const },
      'flight_there_no',
    ],
    ['no seats back', { flightBack: 'no' as const }, 'flight_back_no'],
    ['a stop before no rooms', { stopSale: true, hotelAvailability: 'no' as const }, 'stop_sale'],
  ])('tells why: %s', (_case, change: Partial<SupplierOffer>, reason) => {
    const offer = { ...OFFER, ...change };

    expect(dropReasonOf(offer, record(change), query, RATES)).toBe(reason);
    expect(keepsOffer(offer, record(change), query, RATES)).toBe(reason === undefined);
  });

  it('tells the stars and the budget, after the sale', () => {
    expect(dropReasonOf(OFFER, record(), { stars: [4] }, RATES)).toBe('stars');
    expect(
      dropReasonOf(OFFER, record(), { stars: [], budget: { max: 600, currency: 'USD' } }, RATES),
    ).toBe('budget');
    expect(dropReasonOf({ ...OFFER, stopSale: true }, record(), { stars: [4] }, RATES)).toBe(
      'stop_sale',
    );
  });

  it('converts a price into the currency of a budget through som', () => {
```

#### Файл `apps/api/src/search/row-report.spec.ts`

```ts
import {
  SEARCH_ROW_SAMPLES_MAX,
  type SearchSupplierStatus,
  SupplierRowReportSchema,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { SupplierOffer, SupplierUnreadRow } from '../suppliers/travel-supplier.js';
import { answerStatus, bothRows, RowTally, rowsResponseOf, withRows } from './row-report.js';

/*
 * What each supplier's answers to a search held (stage 10, part 83 — the owner, 2026-12-10: the
 * green rows of Kompas not in «Поиск туров»): every row counted once, kept or dropped by why.
 */

/** A row of the owner's photo of Kompas: Sharjah, 13.01.2027, 5 nights. */
const OFFER: SupplierOffer = {
  externalId: '0x01',
  hotelExternalId: '501',
  hotelName: 'Al Maha Regency Hotel Suites*',
  resortExternalId: '121',
  resortName: 'Sharjah',
  category: '2*',
  room: 'Studio suite',
  meal: 'ROOM ONLY',
  checkIn: '2027-01-13',
  nights: 5,
  price: 1148,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  stopSale: false,
  request: {},
  details: { tour: 'AE: Дубай из Алматы (BLOCK: Flydubai)' },
  rowFacts: { stopSale: '""', stopSpog: '""', hotelAvailability: '"YYYY"' },
};

const UNREAD: SupplierUnreadRow = {
  field: 'townKey',
  text: {
    hotel: 'Copthorne Hotel Sharjah*',
    category: '4*',
    room: 'SUPERIOR ROOM',
    meal: 'BB',
    checkIn: '20270113',
    nights: '5',
    price: '1179',
    currency: 'USD',
  },
  facts: { stopSale: '""' },
};

const STATUS: SearchSupplierStatus = {
  supplier: 'kompas',
  name: 'Kompas',
  outcome: 'ok',
  requests: 1,
  offers: 1,
  narrowed: false,
  error: null,
  busy: false,
  skipReason: null,
};

describe("the rows of a supplier's answers to a search (stage 10, part 83)", () => {
  it('counts the rows, those kept and those dropped by why: every row once', () => {
    const tally = new RowTally();
    tally.read(
      { offers: [OFFER, OFFER, OFFER, OFFER], unread: [UNREAD], pages: { current: 1, total: 6 } },
      true,
    );
    tally.read({ offers: [OFFER], dynamic: true }, false);
    tally.kept();
    tally.dropped(
      {
        ...OFFER,
        stopSale: true,
        stopBy: 'stop_spog',
        rowFacts: { stopSale: '""', stopSpog: '"1"' },
      },
      'stop_spog',
    );
    tally.dropped(
      {
        ...OFFER,
        stopSale: true,
        stopBy: 'stop_flag',
        rowFacts: { stopSale: '"Y"', stopSpog: '""' },
      },
      'stop_flag',
    );
    tally.dropped({ ...OFFER, hotelAvailability: 'no' }, 'hotel_no_rooms');
    tally.dropped(OFFER, 'meal');

    const report = tally.report();
    expect(report).toMatchObject({
      rows: 6,
      kept: 1,
      reasons: { unreadable: 1, stop_spog: 1, stop_flag: 1, hotel_no_rooms: 1, meal: 1 },
      unreadable: { townKey: 1 },
      oddFlags: { 'stopSale="Y" stopSpog=""': 1 },
      dynamic: true,
      pages: { read: 1, total: 6 },
    });
    const dropped = Object.values(report.reasons).reduce((sum, count) => sum + count, 0);
    expect(report.kept + dropped).toBe(report.rows);
    expect(SupplierRowReportSchema.parse(report)).toEqual(report);
  });

  it('keeps each row dropped with what the supplier said of it', () => {
    const tally = new RowTally();
    tally.read({ offers: [OFFER], unread: [UNREAD] }, true);
    tally.dropped(
      {
        ...OFFER,
        stopSale: true,
        stopBy: 'stop_spog',
        rowFacts: { stopSale: '""', stopSpog: '"1"' },
      },
      'stop_spog',
    );

    expect(tally.report().samples).toEqual([
      {
        reason: 'unreadable',
        field: 'townKey',
        hotel: 'Copthorne Hotel Sharjah*',
        category: '4*',
        resort: '',
        room: 'SUPERIOR ROOM',
        meal: 'BB',
        checkIn: '20270113',
        nights: 5,
        price: 1179,
        currency: 'USD',
        tour: null,
        raw: { stopSale: '""' },
      },
      {
        reason: 'stop_spog',
        field: null,
        hotel: 'Al Maha Regency Hotel Suites*',
        category: '2*',
        resort: 'Sharjah',
        room: 'Studio suite',
        meal: 'ROOM ONLY',
        checkIn: '2027-01-13',
        nights: 5,
        price: 1148,
        currency: 'USD',
        tour: 'AE: Дубай из Алматы (BLOCK: Flydubai)',
        raw: { stopSale: '""', stopSpog: '"1"' },
      },
    ]);
  });

  it('keeps no more rows than its limit, and counts them all', () => {
    const small = new RowTally(2);
    small.read({ offers: [OFFER, OFFER, OFFER] }, true);
    for (let at = 0; at < 3; at += 1) small.dropped(OFFER, 'stars');
    expect(small.report()).toMatchObject({ rows: 3, reasons: { stars: 3 } });
    expect(small.report().samples).toHaveLength(2);

    const tally = new RowTally();
    for (let at = 0; at < SEARCH_ROW_SAMPLES_MAX + 50; at += 1) tally.dropped(OFFER, 'budget');
    expect(tally.report().samples).toHaveLength(SEARCH_ROW_SAMPLES_MAX);
    expect(tally.report().reasons).toEqual({ budget: SEARCH_ROW_SAMPLES_MAX + 50 });
  });

  it('counts the pages of the windows only, a failed window none', () => {
    const tally = new RowTally();
    tally.read({ offers: [], error: 'timeout' }, true);
    tally.read({ offers: [], pages: { current: 2, total: 3 } }, true);
    tally.read({ offers: [] }, true);
    tally.read({ offers: [], pages: { current: 1, total: 9 } }, false);

    expect(tally.report()).toMatchObject({ rows: 0, pages: { read: 3, total: 4 }, dynamic: false });
  });

  it('joins the rows left out and the dynamic tours of two pages of a window', () => {
    expect(bothRows({ unread: [UNREAD] }, { dynamic: true })).toEqual({
      unread: [UNREAD],
      dynamic: true,
    });
    expect(bothRows({}, {})).toEqual({});
  });

  it("keeps the rows with the statuses of the page's search and leaves them out of its answers", () => {
    const crystal = { ...STATUS, supplier: 'crystalbay', name: 'Crystal Bay' };
    const tally = new RowTally();
    tally.read({ offers: [OFFER] }, true);
    tally.kept();

    const stored = withRows([STATUS, crystal], new Map([['kompas', tally]]));

    expect(stored[0]).toEqual({ ...STATUS, rows: tally.report() });
    expect(stored[1]).not.toHaveProperty('rows');
    expect(stored.map(answerStatus)).toEqual([STATUS, crystal]);
    expect(rowsResponseOf('s1', stored)).toEqual({
      searchId: 's1',
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', report: tally.report() },
        { supplier: 'crystalbay', name: 'Crystal Bay', report: null },
      ],
    });
    // Rows of another form (another release) are none.
    const odd = { ...STATUS, rows: { rows: -1 } } as unknown as SearchSupplierStatus;
    expect(rowsResponseOf('s1', [odd]).suppliers[0]!.report).toBeNull();
  });
});
```

#### Правка `apps/api/test/search-panel.int-spec.ts`

Было:

```ts
import {
  ApiErrorSchema,
  PanelChargesResponseSchema,
  PanelHotelOptionsResponseSchema,
  SearchErrorCode,
```

Стало:

```ts
import {
  ApiErrorSchema,
  PanelChargesResponseSchema,
  PanelHotelOptionsResponseSchema,
  SearchErrorCode,
  SearchRowsResponseSchema,
```

#### Правка `apps/api/test/search-panel.int-spec.ts`

Было:

```ts
  let manager: SignedInManager;
  /** Each test its own dates: no search is another's from the cache. */
```

Стало:

```ts
  let manager: SignedInManager;
  let admin: SignedInManager;
  /** Each test its own dates: no search is another's from the cache. */
```

#### Правка `apps/api/test/search-panel.int-spec.ts`

Было:

```ts
    manager = await signIn(app, { role: 'manager' });
    answerAll();
  });
```

Стало:

```ts
    manager = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
    answerAll();
  });
```

#### Правка `apps/api/test/search-panel.int-spec.ts`

Было:

```ts
      ['GET', '/search/hotels?country=Турция&q=Kompas', undefined],
    ] as const) {
```

Стало:

```ts
      ['GET', '/search/hotels?country=Турция&q=Kompas', undefined],
      ['GET', `/searches/${id}/rows`, undefined],
    ] as const) {
```

#### Правка `apps/api/test/search-panel.int-spec.ts`

Было:

```ts
  it('answers 404 for the panel of a search that does not exist', async () => {
```

Стало:

```ts
  // Stage 10, part 83 (the owner, 2026-12-10: the green rows of Kompas not in «Поиск туров»).
  it("counts the rows of each supplier's answers and keeps the dropped for the administrator alone", async () => {
    const row = (
      hotelKey: string,
      hotel: string,
      price: number,
      fields: Record<string, unknown> = {},
    ): ScriptedPrice => ({ hotelKey, hotel, price, star: '4*', fields });
    kompasFake.reply('SearchTour_PRICES', (params) => {
      const answer = pricesAnswer(params, [
        row('1001', 'Kompas Five', 900),
        row('1101', 'Al Maha Regency Hotel Suites*', 1148, { stopSpog: '1' }),
        row('1102', 'Copthorne Hotel Sharjah*', 1179, { stopSale: 'Y' }),
        row('1103', 'GSS Palace Hotel*', 1184, { hotelAvailability: 'NNNN' }),
        row('1104', 'Queen Elizabeth 2 Hotel*', 1199, {
          freights: { econom: { in: 'N', out: 'Y' } },
        }),
        row('1105', 'Al Seef Hotel*', 1200, { townKey: '' }),
      ]);
      const page = (answer.json as { SearchTour_PRICES: Record<string, unknown> })
        .SearchTour_PRICES;
      return {
        json: {
          SearchTour_PRICES: {
            ...page,
            searchKey: 'CAT_1$42#dynamic_7',
            pager: { current: 1, total: 3 },
          },
        },
      };
    });
    const found = await search(queryOf({ suppliers: ['kompas'] }), admin.cookie);
    const url = `/searches/${found.searchId}/rows`;

    // The answers of the search and of its page say nothing of the rows.
    expect(found.suppliers[0]).not.toHaveProperty('rows');
    const panel = await call('GET', `/searches/${found.searchId}/panel`);
    expect(panel.json<{ suppliers: object[] }>().suppliers[0]).not.toHaveProperty('rows');
    // A manager may not read them.
    const refused = await call('GET', url);
    expect(refused.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');

    const res = await call('GET', url, undefined, admin.cookie);
    expect(res.statusCode).toBe(200);
    const rows = SearchRowsResponseSchema.parse(res.json());
    expect(rows.searchId).toBe(found.searchId);
    const kompas = rows.suppliers.find((one) => one.supplier === 'kompas')!;
    expect(kompas.report).toMatchObject({
      rows: 6,
      kept: 1,
      reasons: {
        unreadable: 1,
        stop_spog: 1,
        stop_flag: 1,
        hotel_no_rooms: 1,
        flight_there_no: 1,
      },
      unreadable: { townKey: 1 },
      oddFlags: { 'stopSale="Y" stopSpog=""': 1 },
      dynamic: true,
      pages: { read: 1, total: 3 },
    });
    expect(kompas.report!.samples.map((sample) => [sample.hotel, sample.reason])).toEqual([
      ['Al Seef Hotel*', 'unreadable'],
      ['Al Maha Regency Hotel Suites*', 'stop_spog'],
      ['Copthorne Hotel Sharjah*', 'stop_flag'],
      ['GSS Palace Hotel*', 'hotel_no_rooms'],
      ['Queen Elizabeth 2 Hotel*', 'flight_there_no'],
    ]);
    expect(kompas.report!.samples[1]).toMatchObject({
      field: null,
      price: 1148,
      currency: 'USD',
      raw: { stopSale: '""', stopSpog: '"1"', hotelAvailability: '"YYYY"' },
    });
    // The variant kept is shown.
    const shown = await panelOf(found.searchId);
    expect(shown.offers.map((offer) => offer.hotel)).toEqual(['Kompas Five']);
    // No search of that id: 404.
    const missing = await call(
      'GET',
      '/searches/0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/rows',
      undefined,
      admin.cookie,
    );
    expect(missing.statusCode).toBe(404);
  });

  it('answers 404 for the panel of a search that does not exist', async () => {
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/search-results.spec.ts apps/api/src/search/row-report.spec.ts
```

Ожидается: `dropReasonOf is not a function`; `row-report.spec.ts` — нет модуля `./row-report.js`. Интеграционный тест — на временной базе (Task 5).

- [ ] **Step 3: Код**

#### Файл `apps/api/src/search/row-report.ts`

```ts
import {
  SEARCH_ROW_SAMPLES_MAX,
  SEARCH_ROW_TEXT_MAX,
  type SearchRowReason,
  type SearchRowSample,
  type SearchRowsResponse,
  type SearchSupplierStatus,
  type StoredSupplierStatus,
  type SupplierRowReport,
  SupplierRowReportSchema,
} from '@amin/contracts';
import type { SupplierOffer, SupplierUnreadRow } from '../suppliers/travel-supplier.js';

/*
 * What each supplier's answers to a search held (stage 10, part 83 — the owner, 2026-12-10: the
 * green rows of Kompas, «в компасе есть но у нас в админке не отображаются»): the rows that came,
 * those kept, those dropped and why, the rows dropped themselves up to SEARCH_ROW_SAMPLES_MAX, an
 * answer with dynamic tours, the pages read. Counted on the search's own path (SearchService
 * #recordsOf), which it does not change; kept with the statuses of the page's search
 * (`searches.supplier_results`, `rows`), read by the administrator alone (`GET
 * /api/searches/:id/rows`); the answers of the search and of its page leave it out (answerStatus).
 */

/** What one request of a search read, as the tally counts it. */
export interface RowsRead {
  offers: readonly SupplierOffer[];
  unread?: readonly SupplierUnreadRow[] | undefined;
  dynamic?: boolean | undefined;
  pages?: { current: number; total: number } | undefined;
  error?: string | undefined;
}

/** SAMO's stop flags: a row stopped by one of an unexpected form is counted by their values. */
const STOP_FLAGS = ['stopSale', 'stopSpog'] as const;

/**
 * A text the report keeps: SEARCH_ROW_TEXT_MAX at most, without control characters (`jsonb` refuses
 * `\u0000`) and without half an emoji — either would fail the save of the whole search.
 */
export const cut = (text: string): string =>
  text.slice(0, SEARCH_ROW_TEXT_MAX).replace(/\p{Cc}/gu, ' ').toWellFormed();
export const cutAll = (raw: Readonly<Record<string, string>>): Record<string, string> =>
  Object.fromEntries(Object.entries(raw).map(([name, value]) => [name, cut(value)]));

/** A number of a row read as text, when it is one. */
function numberOf(text: string | undefined): number | null {
  if (text === undefined) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** A row dropped, as the report keeps it. */
export function sampleOf(offer: SupplierOffer, reason: SearchRowReason): SearchRowSample {
  const tour = offer.details['tour'];
  return {
    reason,
    field: null,
    hotel: cut(offer.hotelName),
    category: offer.category === undefined ? null : cut(offer.category),
    resort: cut(offer.resortName),
    room: cut(offer.room),
    meal: cut(offer.meal),
    checkIn: cut(offer.checkIn),
    nights: offer.nights,
    price: offer.price,
    currency: cut(offer.currency),
    tour: typeof tour === 'string' ? cut(tour) : null,
    raw: cutAll(offer.rowFacts ?? {}),
  };
}

/** A row left out as unreadable, as the report keeps it. */
export function unreadSampleOf(row: SupplierUnreadRow): SearchRowSample {
  const nights = numberOf(row.text.nights);
  return {
    reason: 'unreadable',
    field: row.field,
    hotel: cut(row.text.hotel ?? ''),
    category: row.text.category === undefined ? null : cut(row.text.category),
    resort: cut(row.text.resort ?? ''),
    room: cut(row.text.room ?? ''),
    meal: cut(row.text.meal ?? ''),
    checkIn: row.text.checkIn === undefined ? null : cut(row.text.checkIn),
    nights: nights !== null && Number.isSafeInteger(nights) ? nights : null,
    price: numberOf(row.text.price),
    currency: row.text.currency === undefined ? null : cut(row.text.currency),
    tour: row.text.tour === undefined ? null : cut(row.text.tour),
    raw: cutAll(row.facts),
  };
}

/** The rows of one supplier's answers to a search, counted as the search goes through them. */
export class RowTally {
  readonly #limit: number;
  #rows = 0;
  #kept = 0;
  readonly #reasons: Partial<Record<SearchRowReason, number>> = {};
  readonly #unreadable: Record<string, number> = {};
  readonly #oddFlags: Record<string, number> = {};
  #dynamic = false;
  readonly #pages = { read: 0, total: 0 };
  readonly #samples: SearchRowSample[] = [];

  constructor(limit: number = SEARCH_ROW_SAMPLES_MAX) {
    this.#limit = limit;
  }

  /**
   * A request's answer: its rows, read or not, the unreadable among them dropped; a `searchKey`;
   * `paged` — a window of the dates, whose pages count (the agency's hotels and the tours of a
   * charter are a page each, not counted). A request that failed read no page.
   */
  read(request: RowsRead, paged: boolean): void {
    const unread = request.unread ?? [];
    this.#rows += request.offers.length + unread.length;
    for (const row of unread) {
      this.#unreadable[row.field] = (this.#unreadable[row.field] ?? 0) + 1;
      this.#drop('unreadable', unreadSampleOf(row));
    }
    if (request.dynamic === true) this.#dynamic = true;
    if (!paged || (request.error !== undefined && request.pages === undefined)) return;
    const current = request.pages?.current ?? 1;
    this.#pages.read += current;
    this.#pages.total += Math.max(current, request.pages?.total ?? current);
  }

  /** A row among the results. */
  kept(): void {
    this.#kept += 1;
  }

  /** A row read and dropped; one stopped by a flag of an unexpected form — by the stop flags too. */
  dropped(offer: SupplierOffer, reason: SearchRowReason): void {
    if (reason === 'stop_flag') {
      const facts = offer.rowFacts ?? {};
      const key = cut(
        STOP_FLAGS.flatMap((name) =>
          facts[name] === undefined ? [] : [`${name}=${facts[name]}`],
        ).join(' '),
      );
      this.#oddFlags[key] = (this.#oddFlags[key] ?? 0) + 1;
    }
    this.#drop(reason, sampleOf(offer, reason));
  }

  report(): SupplierRowReport {
    return {
      rows: this.#rows,
      kept: this.#kept,
      reasons: { ...this.#reasons },
      unreadable: { ...this.#unreadable },
      oddFlags: { ...this.#oddFlags },
      dynamic: this.#dynamic,
      pages: { ...this.#pages },
      samples: [...this.#samples],
    };
  }

  #drop(reason: SearchRowReason, sample: SearchRowSample): void {
    this.#reasons[reason] = (this.#reasons[reason] ?? 0) + 1;
    if (this.#samples.length < this.#limit) this.#samples.push(sample);
  }
}

/** Two answers of a window together (#more): their rows left out, a `searchKey` of either. */
export function bothRows(
  one: Pick<RowsRead, 'unread' | 'dynamic'>,
  other: Pick<RowsRead, 'unread' | 'dynamic'>,
): { unread?: SupplierUnreadRow[]; dynamic?: boolean } {
  const unread = [...(one.unread ?? []), ...(other.unread ?? [])];
  return {
    ...(unread.length === 0 ? {} : { unread }),
    ...(one.dynamic === true || other.dynamic === true ? { dynamic: true } : {}),
  };
}

/** The statuses of a search with what each supplier's answers held, by its code. */
export function withRows(
  statuses: readonly SearchSupplierStatus[],
  tallies: ReadonlyMap<string, RowTally>,
): StoredSupplierStatus[] {
  return statuses.map((status) => {
    const tally = tallies.get(status.supplier);
    return tally === undefined ? status : { ...status, rows: tally.report() };
  });
}

/** A status as the answers of the search and of its page give it: without its rows. */
export function answerStatus(stored: StoredSupplierStatus): SearchSupplierStatus {
  const { rows, ...status } = stored;
  void rows;
  return status;
}

/**
 * What each supplier's answers to a search held (`GET /api/searches/:id/rows`): a status without
 * rows, or with rows of another form — none.
 */
export function rowsResponseOf(
  searchId: string,
  statuses: readonly StoredSupplierStatus[],
): SearchRowsResponse {
  return {
    searchId,
    suppliers: statuses.map((status) => {
      const report = SupplierRowReportSchema.safeParse(status.rows);
      return {
        supplier: status.supplier,
        name: status.name,
        report: report.success ? report.data : null,
      };
    }),
  };
}
```

#### Правка `apps/api/src/search/search-results.ts`

Было:

```ts
import {
  BUDGET_CURRENCIES,
  type Budget,
  type BudgetCurrency,
  KGS_RATE_CURRENCIES,
  type KgsRateCurrency,
  type KgsRates,
  type SearchQuery,
} from '@amin/contracts';
```

Стало:

```ts
import {
  BUDGET_CURRENCIES,
  type Budget,
  type BudgetCurrency,
  KGS_RATE_CURRENCIES,
  type KgsRateCurrency,
  type KgsRates,
  type SearchQuery,
  type SearchRowReason,
} from '@amin/contracts';
```

#### Правка `apps/api/src/search/search-results.ts`

Было:

```ts
/**
 * Whether an offer stays in the results: it can be sold (places, no stop-sale: `isSellable`), it
 * has the stars asked for (an offer whose stars are not known has not), and it is not over the
 * budget.
 */
export function keepsOffer(
  offer: SupplierOffer,
  record: OfferRecord,
  query: Pick<SearchQuery, 'stars' | 'budget'>,
  rates: KgsRates,
): boolean {
  if (!isSellable(offer)) return false;
  const stars = record.stars ?? null;
  if (query.stars.length > 0 && (stars === null || !query.stars.includes(stars))) return false;
  if (query.budget) {
    const price = priceInBudgetCurrency(record, query.budget, rates);
    if (price !== undefined && price > query.budget.max) return false;
  }
  return true;
}
```

Стало:

```ts
/**
 * Why an offer does not stay in the results (stage 10, part 83: the report of the rows of a search),
 * in the order keepsOffer decides it: it cannot be sold (`isSellable`) — stopped (the flag the
 * adapter names; a stop-sale when it names none), no rooms, no seats there, no seats back; not the
 * stars asked for (an offer whose stars are not known has not); over the budget. Undefined — it
 * stays.
 */
export function dropReasonOf(
  offer: SupplierOffer,
  record: OfferRecord,
  query: Pick<SearchQuery, 'stars' | 'budget'>,
  rates: KgsRates,
): SearchRowReason | undefined {
  if (!isSellable(offer)) {
    if (offer.stopSale) return offer.stopBy ?? 'stop_sale';
    if (offer.hotelAvailability === 'no') return 'hotel_no_rooms';
    return offer.flightThere === 'no' ? 'flight_there_no' : 'flight_back_no';
  }
  const stars = record.stars ?? null;
  if (query.stars.length > 0 && (stars === null || !query.stars.includes(stars))) return 'stars';
  if (query.budget) {
    const price = priceInBudgetCurrency(record, query.budget, rates);
    if (price !== undefined && price > query.budget.max) return 'budget';
  }
  return undefined;
}

/**
 * Whether an offer stays in the results: it can be sold (places, no stop-sale: `isSellable`), it
 * has the stars asked for (an offer whose stars are not known has not), and it is not over the
 * budget — dropReasonOf names nothing.
 */
export function keepsOffer(
  offer: SupplierOffer,
  record: OfferRecord,
  query: Pick<SearchQuery, 'stars' | 'budget'>,
  rates: KgsRates,
): boolean {
  return dropReasonOf(offer, record, query, rates) === undefined;
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
```

Стало:

```ts
import type { SupplierOffer, SupplierUnreadRow } from '../suppliers/travel-supplier.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import {
  compareOffers,
  dropTwinOffers,
  hotelKeyOf,
  keepsOffer,
  missingBudgetRates,
  toOfferRecord,
} from './search-results.js';
```

Стало:

```ts
import {
  compareOffers,
  dropReasonOf,
  dropTwinOffers,
  hotelKeyOf,
  keepsOffer,
  missingBudgetRates,
  toOfferRecord,
} from './search-results.js';
import { answerStatus, bothRows, RowTally, withRows } from './row-report.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
   * (`current`) of `total`; absent — it counts none, one page.
   */
  pages?: { current: number; total: number };
}

/**
 * What the request of the hotels of the agency's list of one window ended with (stage 10, part 2):
```

Стало:

```ts
   * (`current`) of `total`; absent — it counts none, one page.
   */
  pages?: { current: number; total: number };
  /** The rows of its answers left out as unreadable (stage 10, part 83: RowTally). */
  unread?: readonly SupplierUnreadRow[];
  /** An answer had dynamic tours, not asked (stage 10, part 83: a `searchKey`). */
  dynamic?: boolean;
}

/**
 * What the request of the hotels of the agency's list of one window ended with (stage 10, part 2):
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const poll = async (): Promise<{
      outcomes: SupplierOutcome[];
      found: { records: OfferRecord[]; kept: Map<string, number> };
    }> => {
```

Стало:

```ts
    const poll = async (): Promise<{
      outcomes: SupplierOutcome[];
      found: { records: OfferRecord[]; kept: Map<string, number>; tallies: Map<string, RowTally> };
    }> => {
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const { records, kept } = found;
```

Стало:

```ts
    const { records, kept, tallies } = found;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      partial,
      supplierResults: statuses,
      durationMs: Math.round(performance.now() - started),
      offers: offersKept,
    });
```

Стало:

```ts
      partial,
      // What each supplier's answers held (stage 10, part 83): an administrator's search of the
      // page keeps it with its statuses; a manager's and the AI's — not.
      supplierResults:
        options.withRows === true && options.forAi !== true ? withRows(statuses, tallies) : statuses,
      durationMs: Math.round(performance.now() - started),
      offers: offersKept,
    });
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /**
   * The offers of the outcomes of a search it keeps (toOfferRecord, keepsOffer; of a search of one
   * hotel only its own), cheapest first, and how many of each supplier.
   */
  #recordsOf(
    outcomes: readonly SupplierOutcome[],
    hotelIds: ReadonlyMap<SupplierPlan, string[]>,
    query: SearchQuery,
    rates: KgsRates,
    keep?: (record: OfferRecord) => boolean,
  ): { records: OfferRecord[]; kept: Map<string, number> } {
    const records: OfferRecord[] = [];
    const kept = new Map<string, number>();
    for (const outcome of outcomes) {
      // The windows' offers and those of the agency's hotels asked apart (stage 10, part 2) alike,
      // and those of the tours of a charter (part 34b).
      for (const request of [...outcome.requests, ...outcome.agency, ...outcome.charters]) {
        for (const offer of request.offers) {
          // A supplier may answer a search of one hotel with others too: they are not asked for.
          const own = hotelIds.get(outcome.plan);
          if (own !== undefined && !own.includes(offer.hotelExternalId)) continue;
          // The flight the customer asked for (stage 10, part 34b): each offer by its tour.
          const flight = outcome.plan.flight;
          if (flight !== undefined && !detailsFit(offer.details, flight)) continue;
          const record = toOfferRecord(offer, outcome.plan.supplier.id, query, rates);
          if (!keepsOffer(offer, record, query, rates)) continue;
          if (keep !== undefined && !keep(record)) continue;
          records.push(record);
          kept.set(outcome.plan.supplier.id, (kept.get(outcome.plan.supplier.id) ?? 0) + 1);
        }
      }
    }
    records.sort(compareOffers);
    return { records, kept };
  }
```

Стало:

```ts
  /**
   * The offers of the outcomes of a search it keeps (toOfferRecord, keepsOffer; of a search of one
   * hotel only its own), cheapest first, and how many of each supplier; what each supplier's
   * answers held, by its code (stage 10, part 83: RowTally — the rows, those kept, those dropped
   * and why, by the same checks in the same order).
   */
  #recordsOf(
    outcomes: readonly SupplierOutcome[],
    hotelIds: ReadonlyMap<SupplierPlan, string[]>,
    query: SearchQuery,
    rates: KgsRates,
    keep?: (record: OfferRecord) => boolean,
  ): { records: OfferRecord[]; kept: Map<string, number>; tallies: Map<string, RowTally> } {
    const records: OfferRecord[] = [];
    const kept = new Map<string, number>();
    const tallies = new Map<string, RowTally>();
    for (const outcome of outcomes) {
      const tally = new RowTally();
      tallies.set(outcome.plan.supplier.code, tally);
      // The pages of the windows count (stage 10, part 34a); the agency's and the charters' — not.
      for (const request of outcome.requests) tally.read(request, true);
      for (const request of [...outcome.agency, ...outcome.charters]) tally.read(request, false);
      // The windows' offers and those of the agency's hotels asked apart (stage 10, part 2) alike,
      // and those of the tours of a charter (part 34b).
      for (const request of [...outcome.requests, ...outcome.agency, ...outcome.charters]) {
        for (const offer of request.offers) {
          // A supplier may answer a search of one hotel with others too: they are not asked for.
          const own = hotelIds.get(outcome.plan);
          if (own !== undefined && !own.includes(offer.hotelExternalId)) {
            tally.dropped(offer, 'other_hotel');
            continue;
          }
          // The flight the customer asked for (stage 10, part 34b): each offer by its tour.
          const flight = outcome.plan.flight;
          if (flight !== undefined && !detailsFit(offer.details, flight)) {
            tally.dropped(offer, 'flight_asked');
            continue;
          }
          const record = toOfferRecord(offer, outcome.plan.supplier.id, query, rates);
          // keepsOffer, with why not (stage 10, part 83).
          const reason = dropReasonOf(offer, record, query, rates);
          if (reason !== undefined) {
            tally.dropped(offer, reason);
            continue;
          }
          // The meal of a class and above the page asked (stage 10, part 45: fitsMealFrom).
          if (keep !== undefined && !keep(record)) {
            tally.dropped(offer, 'meal');
            continue;
          }
          records.push(record);
          kept.set(outcome.plan.supplier.id, (kept.get(outcome.plan.supplier.id) ?? 0) + 1);
          tally.kept();
        }
      }
    }
    records.sort(compareOffers);
    return { records, kept, tallies };
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        outcome = {
          ...outcome,
          offers: [...outcome.offers, ...next.offers],
          pages: { current: page, total },
        };
```

Стало:

```ts
        outcome = {
          ...outcome,
          offers: [...outcome.offers, ...next.offers],
          pages: { current: page, total },
          // The rows left out and a `searchKey` of both pages (stage 10, part 83).
          ...bothRows(outcome, next),
        };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  ): Promise<{
    offers: SupplierOffer[];
    error?: SupplierErrorKind;
    busy?: boolean;
    pages?: { current: number; total: number };
  }> {
```

Стало:

```ts
  ): Promise<{
    offers: SupplierOffer[];
    error?: SupplierErrorKind;
    busy?: boolean;
    pages?: { current: number; total: number };
    unread?: readonly SupplierUnreadRow[];
    dynamic?: boolean;
  }> {
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      // The pages the supplier counts (stage 10, part 34a: #more reads the later ones).
      return listing.pages === undefined
        ? { offers: listing.items }
        : { offers: listing.items, pages: listing.pages };
```

Стало:

```ts
      // The pages the supplier counts (stage 10, part 34a: #more reads the later ones); the rows
      // left out and a `searchKey` of the answer (stage 10, part 83: RowTally).
      return {
        offers: listing.items,
        ...(listing.pages === undefined ? {} : { pages: listing.pages }),
        ...(listing.unread === undefined ? {} : { unread: listing.unread }),
        ...(listing.dynamic === true ? { dynamic: true } : {}),
      };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      searchedAt: search.createdAt.toISOString(),
      suppliers: search.supplierResults,
      total: search.resultCount,
```

Стало:

```ts
      searchedAt: search.createdAt.toISOString(),
      // Without the rows of the answers (stage 10, part 83): the administrator's alone.
      suppliers: search.supplierResults.map(answerStatus),
      total: search.resultCount,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      queryHash: aiListHash(search.id),
      partial: search.partial,
      supplierResults: search.supplierResults,
```

Стало:

```ts
      queryHash: aiListHash(search.id),
      partial: search.partial,
      supplierResults: search.supplierResults.map(answerStatus),
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
  type SearchPanelResponse,
  type SupplierHotelRef,
} from '@amin/contracts';
```

Стало:

```ts
  type SearchPanelResponse,
  type SearchRowsResponse,
  type SupplierHotelRef,
} from '@amin/contracts';
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
import { hotelKeyOf } from './search-results.js';
```

Стало:

```ts
import { answerStatus, rowsResponseOf } from './row-report.js';
import { hotelKeyOf } from './search-results.js';
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
      searchedAt: search.createdAt.toISOString(),
      suppliers: search.supplierResults,
      hotels: panelHotelsOf(offers, { ratings: byKey, info, agency }),
```

Стало:

```ts
      searchedAt: search.createdAt.toISOString(),
      // Without the rows of the answers (stage 10, part 83): the administrator's alone (`rows`).
      suppliers: search.supplierResults.map(answerStatus),
      hotels: panelHotelsOf(offers, { ratings: byKey, info, agency }),
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
  /**
   * The required extras of the offers `ids` of the search `searchId` (stage 10, part 41: asked of
```

Стало:

```ts
  /**
   * What each supplier's answers to the search `searchId` held (stage 10, part 83): the rows, those
   * shown, those dropped and why, a sample of the dropped; undefined — no such search.
   */
  async rows(searchId: string): Promise<SearchRowsResponse | undefined> {
    const search = await this.store.findSearch(searchId);
    return search === undefined ? undefined : rowsResponseOf(search.id, search.supplierResults);
  }

  /**
   * The required extras of the offers `ids` of the search `searchId` (stage 10, part 41: asked of
```

#### Правка `apps/api/src/search/search.controller.ts`

Было:

```ts
  type SearchProgressResponse,
  type SearchResponse,
  type SupplierLinkResponse,
  parseSupplierPages,
} from '@amin/contracts';
```

Стало:

```ts
  type SearchProgressResponse,
  type SearchResponse,
  type SearchRowsResponse,
  type SupplierLinkResponse,
  parseSupplierPages,
} from '@amin/contracts';
```

#### Правка `apps/api/src/search/search.controller.ts`

Было:

```ts
    const found = await this.panel.panel(id);
    if (!found) throw notFound('Search not found', SearchErrorCode.searchNotFound);
    return found;
  }
```

Стало:

```ts
    const found = await this.panel.panel(id);
    if (!found) throw notFound('Search not found', SearchErrorCode.searchNotFound);
    return found;
  }

  /**
   * What each supplier's answers to the search held (stage 10, part 83 — the owner, 2026-12-10: the
   * green rows of Kompas not in «Поиск туров»): the rows that came, those shown, those dropped and
   * why, a sample of the dropped. The administrator's alone; a search of the AI keeps none.
   */
  @Get('searches/:id/rows')
  @Roles('admin')
  async searchRows(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<SearchRowsResponse> {
    const found = await this.panel.rows(id);
    if (!found) throw notFound('Search not found', SearchErrorCode.searchNotFound);
    return found;
  }
```

#### Правка `apps/api/src/search/search-store.ts`

Было:

```ts
import {
  type OfferSummary,
  type SearchQuery,
  type SearchSupplierStatus,
  SETTINGS,
} from '@amin/contracts';
```

Стало:

```ts
import {
  type OfferSummary,
  type SearchQuery,
  SETTINGS,
  type StoredSupplierStatus,
} from '@amin/contracts';
```

#### Правка `apps/api/src/search/search-store.ts`

Было:

```ts
  partial: boolean;
  supplierResults: SearchSupplierStatus[];
  durationMs: number;
```

Стало:

```ts
  partial: boolean;
  /** With what each supplier's answers held, of the page's search (stage 10, part 83). */
  supplierResults: StoredSupplierStatus[];
  durationMs: number;
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
  SearchQuery,
  SearchSupplierStatus,
  TestChatReport,
```

Стало:

```ts
  SearchQuery,
  StoredSupplierStatus,
  TestChatReport,
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    /** What each supplier did: the `suppliers` of the API's answer. */
    supplierResults: jsonb('supplier_results').$type<SearchSupplierStatus[]>().notNull(),
```

Стало:

```ts
    /**
     * What each supplier did: the `suppliers` of the API's answer; of the page's search, with what
     * its answers held (`rows`, stage 10, part 83), which the answers leave out.
     */
    supplierResults: jsonb('supplier_results').$type<StoredSupplierStatus[]>().notNull(),
```

Затем — типы и тесты задачи:

```bash
pnpm --filter @amin/contracts build
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run apps/api/src/search apps/api/src/suppliers
```

- [ ] **Step 4: Коммит**

```bash
git add apps/api
git commit -m "feat(search): stage 10, part 83 — what each supplier's answers to the page's search held, kept with its status, read by the administrator alone"
```

### Task 3: Админка — строки ответов в «Сводке по поставщикам» и окно «Отброшенные варианты»

**Files:**
- Create: `apps/admin/src/search/supplier-rows.tsx`, `apps/admin/src/pages/search-rows.spec.tsx`
- Modify: `apps/admin/src/api/search.ts`, `apps/admin/src/search/use-search.ts`, `apps/admin/src/search/search-results.tsx`, `apps/admin/src/search/supplier-summary.tsx`, `apps/admin/src/i18n/ru.ts`

- [ ] **Step 1: Тест**

#### Файл `apps/admin/src/pages/search-rows.spec.tsx`

```tsx
import type {
  OfferSummary,
  PanelOffer,
  SearchPanelResponse,
  SearchResults,
  SearchRowSample,
  SearchRowsResponse,
  SearchSupplierStatus,
} from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bishkekDate } from '../search/search-form-values.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/*
 * What each supplier's answers to a search held (stage 10, part 83 — the owner, 2026-12-10: the
 * green rows of Kompas not in «Поиск туров»): the counts in the summary of the suppliers, why rows
 * were dropped, the window of the dropped with a search by the hotel — an administrator's alone.
 */

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
const CHECK_IN = bishkekDate(30);

const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Ttc Lotus',
  resort: 'Фукуок',
  stars: 4,
  category: '4*',
  room: 'Superior',
  meal: 'BB',
  checkIn: CHECK_IN,
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1909,
  currency: 'USD',
  priceKgs: 1909 * 87.5,
  kgsRate: 87.5,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
};

const STATUS: SearchSupplierStatus = {
  supplier: 'kompas',
  name: 'Kompas',
  outcome: 'ok',
  requests: 1,
  offers: 1,
  narrowed: false,
  busy: false,
  error: null,
  skipReason: null,
};

const RESULTS: SearchResults = {
  kind: 'results',
  searchId: SEARCH_ID,
  partial: false,
  cached: false,
  searchedAt: '2026-10-08T05:00:00.000Z',
  suppliers: [STATUS, { ...STATUS, supplier: 'crystalbay', name: 'Crystal Bay', offers: 0 }],
  total: 1,
  offers: [OFFER],
};

const PANEL_OFFER: PanelOffer = {
  ...OFFER,
  hotelKey: 'k:lotus',
  flightKind: 'charter',
  program: 'VN: Фукуок из Бишкека (BLOCK)',
  flight: null,
  mealClass: 'breakfast',
  charges: null,
  placement: null,
  childBed: null,
};

const PANEL: SearchPanelResponse = {
  searchId: SEARCH_ID,
  query: {
    departure: 'Бишкек',
    country: 'Вьетнам',
    resorts: [],
    checkIn: { from: CHECK_IN, to: CHECK_IN },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  },
  partial: false,
  searchedAt: RESULTS.searchedAt,
  suppliers: RESULTS.suppliers,
  hotels: [
    {
      key: 'k:lotus',
      name: 'Ttc Lotus',
      stars: 4,
      category: '4*',
      resort: 'Фукуок',
      rating: null,
      reviews: null,
      photos: [],
      description: null,
      agency: null,
      beachLine: null,
    },
  ],
  offers: [PANEL_OFFER],
  truncated: false,
};

const sample = (
  hotel: string,
  reason: SearchRowSample['reason'],
  fields: Partial<SearchRowSample> = {},
): SearchRowSample => ({
  reason,
  field: null,
  hotel,
  category: '4*',
  resort: 'Sharjah',
  room: 'STANDARD ROOM',
  meal: 'ROOM ONLY',
  checkIn: '2027-01-13',
  nights: 5,
  price: 1184,
  currency: 'USD',
  tour: 'AE: Шарджа из Алматы (Air Arabia)',
  raw: { stopSale: '""', stopSpog: '"1"' },
  ...fields,
});

/** The owner's photo of Kompas of 2026-12-10, as our search would have dropped its rows. */
const ROWS: SearchRowsResponse = {
  searchId: SEARCH_ID,
  suppliers: [
    {
      supplier: 'kompas',
      name: 'Kompas',
      report: {
        rows: 6,
        kept: 1,
        reasons: { stop_spog: 2, hotel_no_rooms: 1, stop_flag: 1, unreadable: 1 },
        unreadable: { townKey: 1 },
        oddFlags: { 'stopSale="Y" stopSpog=""': 1 },
        dynamic: true,
        pages: { read: 1, total: 6 },
        samples: [
          sample('Al Maha Regency Hotel Suites*', 'stop_spog', { category: '2*', price: 1148 }),
          sample('Queen Elizabeth 2 Hotel*', 'stop_spog', { resort: 'Bur Dubai', meal: 'BB' }),
          sample('GSS Palace Hotel*', 'hotel_no_rooms', {
            category: '3*',
            resort: 'Deira',
            raw: { hotelAvailability: '"NNNN"' },
          }),
          sample('Copthorne Hotel Sharjah*', 'stop_flag', {
            meal: 'BB',
            raw: { stopSale: '"Y"', stopSpog: '""' },
          }),
          sample('Al Seef Hotel*', 'unreadable', { field: 'townKey', resort: '', raw: {} }),
        ],
      },
    },
    { supplier: 'crystalbay', name: 'Crystal Bay', report: null },
  ],
};

function signedIn(who: typeof MANAGER | typeof STAFF): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: who });
  api.on('GET', '/search/options', (_init, url) => ({
    status: 200,
    body: {
      departures: ['Бишкек'],
      countries: url.searchParams.get('departure') === null ? [] : ['Вьетнам'],
      resorts: [],
      meals: [],
      stars: [],
      suppliers: [
        { code: 'kompas', name: 'Kompas' },
        { code: 'crystalbay', name: 'Crystal Bay' },
      ],
      unavailable: null,
    },
  }));
  api.on('GET', '/search/hotel-list', { status: 200, body: { hotels: [], truncated: false } });
  api.on('GET', '/search/departure-prices', (_init, url) => ({
    status: 200,
    body: { month: url.searchParams.get('month'), days: [], suppliers: [] },
  }));
  api.on('POST', '/search', { status: 200, body: RESULTS });
  api.on('GET', `/searches/${SEARCH_ID}/panel`, { status: 200, body: PANEL });
  api.on('POST', `/searches/${SEARCH_ID}/charges`, { status: 200, body: { charges: {} } });
  api.on('GET', `/searches/${SEARCH_ID}/rows`, { status: 200, body: ROWS });
  return api;
}

/** Searches Vietnam from Bishkek and waits for the card. */
async function search(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
  await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
  await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
  await user.click(await screen.findByRole('option', { name: 'Вьетнам' }));
  await user.click(screen.getByRole('button', { name: 'Найти туры' }));
  await screen.findByRole('article', { name: 'Ttc Lotus' });
}

describe('the rows of the answers of the suppliers in «Поиск туров» (stage 10, part 83)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows an administrator what came of each supplier and why rows were dropped', async () => {
    signedIn(MANAGER);
    const { user } = renderApp('/search');
    await search(user);

    const rows = within(await screen.findByRole('group', { name: 'Строки ответов поставщиков' }));
    expect(rows.getByText('строк пришло: 6, показано: 1, отброшено: 5')).toBeInTheDocument();
    expect(rows.getByText('остановлено спецпредложение (stopSpog): 2')).toBeInTheDocument();
    expect(rows.getByText('нет мест в отеле: 1')).toBeInTheDocument();
    expect(
      rows.getByText('флаг остановки неожиданного вида — считается остановкой: 1'),
    ).toBeInTheDocument();
    expect(
      rows.getByText('флаг остановки неожиданного вида stopSale="Y" stopSpog="": 1'),
    ).toBeInTheDocument();
    expect(rows.getByText('не прочитана, поле townKey: 1')).toBeInTheDocument();
    expect(
      rows.getByText('У поставщика есть динамические туры: мы их не запрашиваем'),
    ).toBeInTheDocument();
    expect(rows.getByText('Прочитано страниц: 1 из 6')).toBeInTheDocument();
    // A supplier the search kept no rows of is not named.
    expect(rows.queryByText('Crystal Bay')).toBeNull();
  });

  it('lists the dropped rows in a window, found by the name of the hotel', async () => {
    signedIn(MANAGER);
    const { user } = renderApp('/search');
    await search(user);

    await user.click(await screen.findByRole('button', { name: 'Отброшенные варианты' }));
    const window = within(await screen.findByRole('dialog', { name: 'Отброшенные варианты' }));
    // The head and the five rows.
    expect(window.getAllByRole('row')).toHaveLength(6);
    expect(window.getByText('Показано 5 из 5.')).toBeInTheDocument();

    const field = window.getByRole('textbox', { name: 'Название отеля' });
    await user.type(field, 'gss');
    expect(window.getAllByRole('row')).toHaveLength(2);
    const row = within(window.getAllByRole('row')[1]!);
    expect(row.getByText('GSS Palace Hotel*')).toBeInTheDocument();
    expect(row.getByText('3* · Deira')).toBeInTheDocument();
    expect(row.getByText('STANDARD ROOM / ROOM ONLY')).toBeInTheDocument();
    expect(row.getByText('2027-01-13, ночей: 5')).toBeInTheDocument();
    expect(row.getByText('1 184 USD')).toBeInTheDocument();
    expect(row.getByText('нет мест в отеле')).toBeInTheDocument();
    expect(row.getByText('hotelAvailability="NNNN"')).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, 'AL SEEF');
    expect(window.getByText('не прочитана, поле townKey')).toBeInTheDocument();

    await user.clear(field);
    await user.type(field, 'Hilton');
    expect(window.getByText('Ничего не найдено')).toBeInTheDocument();
    expect(window.queryAllByRole('row')).toHaveLength(0);
  });

  it('asks nothing of it for a manager and shows none', async () => {
    const api = signedIn(STAFF);
    const { user } = renderApp('/search');
    await search(user);

    expect(screen.getByRole('region', { name: 'Поставщики' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Строки ответов поставщиков' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Отброшенные варианты' })).toBeNull();
    expect(
      api.calls().filter((call) => call.route === `GET /api/searches/${SEARCH_ID}/rows`),
    ).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Тест падает**

```bash
pnpm exec vitest run apps/admin/src/pages/search-rows.spec.tsx
```

Ожидается: нет группы «Строки ответов поставщиков» и кнопки «Отброшенные варианты».

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/api/search.ts`

Было:

```ts
  type SearchResponse,
  SearchResponseSchema,
  type SupplierLinkResponse,
```

Стало:

```ts
  type SearchResponse,
  SearchResponseSchema,
  type SearchRowsResponse,
  SearchRowsResponseSchema,
  type SupplierLinkResponse,
```

#### Правка `apps/admin/src/api/search.ts`

Было:

```ts
/** The required extras of offers of a search, asked of their suppliers (up to about 6 s). */
```

Стало:

```ts
/**
 * What each supplier's answers to a search held (stage 10, part 83): the rows, those shown, those
 * dropped and why. The administrator's alone.
 */
export function getSearchRows(searchId: string, signal?: AbortSignal): Promise<SearchRowsResponse> {
  return apiRequest(`/searches/${encodeURIComponent(searchId)}/rows`, {
    schema: SearchRowsResponseSchema,
    signal,
  });
}

/** The required extras of offers of a search, asked of their suppliers (up to about 6 s). */
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
  getSearchPanel,
  getSearchProgress,
```

Стало:

```ts
  getSearchPanel,
  getSearchProgress,
  getSearchRows,
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
/** The required extras of offers of a search, asked of their suppliers (stage 10, part 41). */
```

Стало:

```ts
/**
 * What each supplier's answers to the search held (stage 10, part 83): asked only for an
 * administrator (`enabled`), once; a failure shows nothing.
 */
export function useSearchRows(searchId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['search', 'rows', searchId],
    queryFn: ({ signal }) => getSearchRows(searchId, signal),
    staleTime: Infinity,
    retry: false,
    enabled,
  });
}

/** The required extras of offers of a search, asked of their suppliers (stage 10, part 41). */
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
import { useHotelMore, usePanelCharges, useSearchPanel } from './use-search.js';
```

Стало:

```ts
import { useHotelMore, usePanelCharges, useSearchPanel, useSearchRows } from './use-search.js';
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
  const loaded = useSearchPanel(results.searchId);
  const [more, setMore] = useState<ReadonlyMap<string, SearchPanelResponse>>(new Map());
```

Стало:

```ts
  const loaded = useSearchPanel(results.searchId);
  // What each supplier's answers held (stage 10, part 83): asked and shown for an administrator.
  const me = useCurrentManager();
  const admin = me.data?.role === 'admin';
  const rows = useSearchRows(results.searchId, admin);
  const [more, setMore] = useState<ReadonlyMap<string, SearchPanelResponse>>(new Map());
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```ts
            onOpenOffer={(offerId) => openOffer(offerId, allVariants)}
            onClose={() => setSummaryShown(false)}
          />
        )}
```

Стало:

```ts
            onOpenOffer={(offerId) => openOffer(offerId, allVariants)}
            onClose={() => setSummaryShown(false)}
            rows={admin ? rows.data : undefined}
          />
        )}
```

#### Правка `apps/admin/src/search/supplier-summary.tsx`

Было:

```ts
import type { SearchSupplierStatus } from '@amin/contracts';
```

Стало:

```ts
import type { SearchRowsResponse, SearchSupplierStatus } from '@amin/contracts';
```

#### Правка `apps/admin/src/search/supplier-summary.tsx`

Было:

```ts
  supplierColor,
} from './panel-text.js';
```

Стало:

```ts
  supplierColor,
} from './panel-text.js';
import { SupplierRows } from './supplier-rows.js';
```

#### Правка `apps/admin/src/search/supplier-summary.tsx`

Было:

```ts
 * (opens that tour) and the number of its offers, «ответил не полностью» with why; «туров нет» with
 * why; «не ответил» with why.
 */
export function SupplierSummaryBlock({
  summary,
  order,
  hidden,
  currency,
  onToggle,
  onAll,
  onOpenOffer,
  onClose,
}: {
```

Стало:

```ts
 * (opens that tour) and the number of its offers, «ответил не полностью» with why; «туров нет» with
 * why; «не ответил» with why. Under them, for an administrator, what each supplier's answers held
 * (stage 10, part 83: `rows`).
 */
export function SupplierSummaryBlock({
  summary,
  order,
  hidden,
  currency,
  onToggle,
  onAll,
  onOpenOffer,
  onClose,
  rows,
}: {
```

#### Правка `apps/admin/src/search/supplier-summary.tsx`

Было:

```ts
  onOpenOffer: (offerId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const found = summary.filter((one) => one.column === 'found');
```

Стало:

```ts
  onOpenOffer: (offerId: string) => void;
  onClose: () => void;
  /** What each supplier's answers held (stage 10, part 83): an administrator's; none — not shown. */
  rows?: SearchRowsResponse | undefined;
}) {
  const { t } = useTranslation();
  const found = summary.filter((one) => one.column === 'found');
```

#### Правка `apps/admin/src/search/supplier-summary.tsx`

Было:

```ts
        <CloseButton aria-label={t('search.panel.summaryHide')} onClick={onClose} />
      </Group>
    </Paper>
  );
}
```

Стало:

```ts
        <CloseButton aria-label={t('search.panel.summaryHide')} onClick={onClose} />
      </Group>
      {rows !== undefined && <SupplierRows rows={rows} order={order} />}
    </Paper>
  );
}
```

#### Файл `apps/admin/src/search/supplier-rows.tsx`

```tsx
import {
  SEARCH_ROW_REASONS,
  SEARCH_ROW_SAMPLES_MAX,
  type SearchRowSample,
  type SearchRowsResponse,
  type SupplierRowReport,
} from '@amin/contracts';
import {
  Badge,
  Button,
  Group,
  List,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEARCH_LOOK } from '../theme.js';
import { supplierColor } from './panel-text.js';

/*
 * What each supplier's answers to the search held (stage 10, part 83 — the owner, 2026-12-10: the
 * green rows of Kompas, «в компасе есть но у нас в админке не отображаются»): the rows that came,
 * those shown, those dropped and why, an answer with dynamic tours, the pages read; the window of
 * the dropped with a search by the hotel. The administrator's alone: the page neither asks nor
 * shows it to a manager.
 */

type Reported = SearchRowsResponse['suppliers'][number] & { report: SupplierRowReport };

/** The rows a report dropped: every row not kept. */
export const droppedOf = (report: SupplierRowReport): number => report.rows - report.kept;

/** Why a row was dropped, in words; an unreadable one with the field it failed on. */
export function reasonText(
  sample: Pick<SearchRowSample, 'reason' | 'field'>,
  t: TFunction,
): string {
  const reason = t(`search.panel.rows.reason.${sample.reason}`);
  if (sample.reason !== 'unreadable' || sample.field === null) return reason;
  return t('search.panel.rows.field', {
    reason,
    field: sample.field === '' ? t('search.panel.rows.wholeRow') : sample.field,
  });
}

/** The supplier's values of a row as one line: `stopSale="" stopSpog="1"`. */
export const rawLine = (raw: Readonly<Record<string, string>>): string =>
  Object.entries(raw)
    .map(([name, value]) => `${name}=${value}`)
    .join(' ');

/** Whether the hotel of a row has `words` in its name, any case; no words — every row. */
export function hotelHas(sample: Pick<SearchRowSample, 'hotel'>, words: string): boolean {
  const needle = words.trim().toLocaleLowerCase('ru');
  return needle === '' || sample.hotel.toLocaleLowerCase('ru').includes(needle);
}

const PRICE = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

function SupplierBadge({ supplier, order }: { supplier: Reported; order: readonly string[] }) {
  return (
    <Badge
      color={supplierColor(supplier.supplier, order)}
      variant="light"
      radius="sm"
      style={{ textTransform: 'none' }}
    >
      {supplier.name}
    </Badge>
  );
}

/** The block under the summary: a line of each supplier kept, and the window of the dropped. */
export function SupplierRows({
  rows,
  order,
}: {
  rows: SearchRowsResponse;
  order: readonly string[];
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const reported = rows.suppliers.filter((one): one is Reported => one.report !== null);
  // A search a manager ran keeps no rows: the administrator is told how to get them.
  if (reported.length === 0) {
    return (
      <Text size="xs" c="dimmed" mt="sm" role="note">
        {t('search.panel.rows.none')}
      </Text>
    );
  }
  return (
    <Stack
      gap={6}
      mt="sm"
      pt="sm"
      style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
      role="group"
      aria-label={t('search.panel.rows.title')}
    >
      <Group justify="space-between" gap="xs" wrap="wrap">
        <Text size="sm" fw={600}>
          {t('search.panel.rows.title')}
        </Text>
        <Button size="compact-sm" variant="light" onClick={() => setOpen(true)}>
          {t('search.panel.rows.open')}
        </Button>
      </Group>
      {reported.map((one) => (
        <SupplierRowsLine key={one.supplier} supplier={one} order={order} />
      ))}
      <DroppedRowsWindow
        opened={open}
        onClose={() => setOpen(false)}
        suppliers={reported}
        order={order}
      />
    </Stack>
  );
}

/** One supplier: the counts, the dynamic tours, the pages, why the rows were dropped (folded). */
function SupplierRowsLine({ supplier, order }: { supplier: Reported; order: readonly string[] }) {
  const { t } = useTranslation();
  const { report } = supplier;
  const dropped = droppedOf(report);
  // The unreadable are told by their fields.
  const reasons = SEARCH_ROW_REASONS.flatMap((reason) => {
    const count = report.reasons[reason] ?? 0;
    return reason === 'unreadable' || count === 0 ? [] : [{ reason, count }];
  });
  return (
    <Stack gap={2}>
      <Group gap={6} wrap="wrap">
        <SupplierBadge supplier={supplier} order={order} />
        <Text size="xs">
          {t('search.panel.rows.counts', { rows: report.rows, kept: report.kept, dropped })}
        </Text>
      </Group>
      {report.dynamic && (
        <Text size="xs" c="orange">
          {t('search.panel.rows.dynamic')}
        </Text>
      )}
      {report.pages.total > report.pages.read && (
        <Text size="xs" c="dimmed">
          {t('search.panel.rows.pages', { read: report.pages.read, total: report.pages.total })}
        </Text>
      )}
      {dropped > 0 && (
        <details>
          <summary>
            <Text span size="xs" c="dimmed">
              {t('search.panel.rows.reasons')}
            </Text>
          </summary>
          <List size="xs" spacing={0} ml="sm">
            {reasons.map(({ reason, count }) => (
              <List.Item key={reason}>
                {t('search.panel.rows.reasonCount', {
                  reason: t(`search.panel.rows.reason.${reason}`),
                  count,
                })}
              </List.Item>
            ))}
            {Object.entries(report.oddFlags).map(([value, count]) => (
              <List.Item key={`odd:${value}`}>
                {t('search.panel.rows.oddFlag', { value, count })}
              </List.Item>
            ))}
            {Object.entries(report.unreadable).map(([field, count]) => (
              <List.Item key={`field:${field}`}>
                {t('search.panel.rows.unreadableField', {
                  field: field === '' ? t('search.panel.rows.wholeRow') : field,
                  count,
                })}
              </List.Item>
            ))}
          </List>
        </details>
      )}
    </Stack>
  );
}

/** The price of a row as the table shows it. */
const priceLine = (sample: SearchRowSample): string =>
  sample.price === null ? '—' : `${PRICE.format(sample.price)} ${sample.currency ?? ''}`.trim();

/** The date and nights of a row as the supplier gave them. */
function dateLine(sample: SearchRowSample, t: TFunction): string {
  if (sample.checkIn === null) return '—';
  return sample.nights === null
    ? sample.checkIn
    : t('search.panel.rows.date', { date: sample.checkIn, nights: sample.nights });
}

/** The window «Отброшенные варианты»: every row kept of every supplier, by the name of the hotel. */
function DroppedRowsWindow({
  opened,
  onClose,
  suppliers,
  order,
}: {
  opened: boolean;
  onClose: () => void;
  suppliers: readonly Reported[];
  order: readonly string[];
}) {
  const { t } = useTranslation();
  const phone = useMediaQuery(SEARCH_LOOK.phone) ?? false;
  const [words, setWords] = useState('');
  const all = suppliers.flatMap((supplier) =>
    supplier.report.samples.map((sample, at) => ({
      key: `${supplier.supplier}:${at}`,
      supplier,
      sample,
    })),
  );
  const shown = all.filter(({ sample }) => hotelHas(sample, words));
  const cut = suppliers.some((one) => droppedOf(one.report) > one.report.samples.length);
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('search.panel.rows.window')}
      size="90%"
      fullScreen={phone}
    >
      <Stack gap="sm">
        <TextInput
          label={t('search.panel.rows.hotelSearch')}
          value={words}
          onChange={(event) => setWords(event.currentTarget.value)}
          data-autofocus
        />
        <Text size="xs" c="dimmed">
          {t('search.panel.rows.shown', { shown: shown.length, all: all.length })}
          {cut ? ` ${t('search.panel.rows.cut', { count: SEARCH_ROW_SAMPLES_MAX })}` : ''}
        </Text>
        {shown.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('search.panel.rows.nothing')}
          </Text>
        ) : phone ? (
          // A table of seven columns does not fit a phone: a card of a row, the reason in it.
          <Stack gap="xs">
            {shown.map(({ key, supplier, sample }) => (
              <Paper key={key} withBorder p="xs" radius="sm">
                <Group gap={6} wrap="wrap">
                  <SupplierBadge supplier={supplier} order={order} />
                  <Text size="xs" fw={600}>
                    {sample.hotel === '' ? '—' : sample.hotel}
                  </Text>
                </Group>
                <Text size="xs">
                  {[sample.room, sample.meal].filter((one) => one !== '').join(' / ') || '—'} ·{' '}
                  {dateLine(sample, t)}
                </Text>
                <Text size="xs">{priceLine(sample)}</Text>
                <Text size="xs" fw={600}>
                  {reasonText(sample, t)}
                </Text>
                <Text size="xs" c="dimmed" ff="monospace" style={{ wordBreak: 'break-all' }}>
                  {rawLine(sample.raw)}
                </Text>
              </Paper>
            ))}
          </Stack>
        ) : (
          <Table.ScrollContainer minWidth={960}>
            <Table
              striped
              withTableBorder
              verticalSpacing={4}
              fz="xs"
              aria-label={t('search.panel.rows.window')}
            >
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('search.panel.rows.col.supplier')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.hotel')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.room')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.date')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.price')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.reason')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.raw')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {shown.map(({ key, supplier, sample }) => (
                  <Table.Tr key={key}>
                    <Table.Td>
                      <SupplierBadge supplier={supplier} order={order} />
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" fw={600}>
                        {sample.hotel === '' ? '—' : sample.hotel}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {[sample.category ?? '', sample.resort]
                          .filter((one) => one !== '')
                          .join(' · ')}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {[sample.room, sample.meal].filter((one) => one !== '').join(' / ') || '—'}
                    </Table.Td>
                    <Table.Td>{dateLine(sample, t)}</Table.Td>
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>
                      {priceLine(sample)}
                    </Table.Td>
                    <Table.Td>{reasonText(sample, t)}</Table.Td>
                    <Table.Td>
                      <Text size="xs" c="dimmed" ff="monospace" style={{ wordBreak: 'break-all' }}>
                        {rawLine(sample.raw)}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Stack>
    </Modal>
  );
}
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      summaryHide: 'Скрыть',
      allSuppliers: 'Все поставщики',
```

Стало:

```ts
      summaryHide: 'Скрыть',
      // What each supplier's answers held (stage 10, part 83): an administrator's.
      rows: {
        title: 'Строки ответов поставщиков',
        none: 'Отчёт о строках есть только у поиска, который запустил администратор: нажмите «Найти туры» ещё раз',
        counts: 'строк пришло: {{rows}}, показано: {{kept}}, отброшено: {{dropped}}',
        dynamic: 'У поставщика есть динамические туры: мы их не запрашиваем',
        pages: 'Прочитано страниц: {{read}} из {{total}}',
        reasons: 'Почему отброшены',
        reasonCount: '{{reason}}: {{count}}',
        oddFlag: 'флаг остановки неожиданного вида {{value}}: {{count}}',
        unreadableField: 'не прочитана, поле {{field}}: {{count}}',
        field: '{{reason}}, поле {{field}}',
        wholeRow: 'строка целиком',
        open: 'Отброшенные варианты',
        window: 'Отброшенные варианты',
        hotelSearch: 'Название отеля',
        shown: 'Показано {{shown}} из {{all}}.',
        cut: 'Отброшено больше: у каждого поставщика сохранены первые {{count}}.',
        nothing: 'Ничего не найдено',
        date: '{{date}}, ночей: {{nights}}',
        col: {
          supplier: 'Поставщик',
          hotel: 'Отель',
          room: 'Номер / питание',
          date: 'Вылет',
          price: 'Цена',
          reason: 'Причина',
          raw: 'Значения поставщика',
        },
        reason: {
          unreadable: 'не прочитана',
          stop_sale: 'стоп-продажа (stopSale)',
          stop_spog: 'остановлено спецпредложение (stopSpog)',
          stop_flag: 'флаг остановки неожиданного вида — считается остановкой',
          hotel_no_rooms: 'нет мест в отеле',
          flight_there_no: 'нет мест на рейс туда',
          flight_back_no: 'нет мест на рейс обратно',
          stars: 'не та категория',
          budget: 'дороже бюджета',
          meal: 'питание ниже выбранного',
          other_hotel: 'другой отель',
          flight_asked: 'не тот рейс',
        },
      },
      allSuppliers: 'Все поставщики',
```

Затем — типы и тесты задачи:

```bash
pnpm --filter @amin/admin typecheck
pnpm exec vitest run apps/admin/src/pages/search-rows.spec.tsx apps/admin/src/pages/search-page.spec.tsx apps/admin/src/pages/search-budget.spec.tsx apps/admin/src/search
```

- [ ] **Step 4: Коммит**

```bash
git add apps/admin
git commit -m "feat(admin): stage 10, part 83 — the rows of the suppliers' answers in the summary of «Поиск туров» and the window of the dropped, an administrator's"
```

### Task 4: Мок снимков и снимки окна

**Files:**
- Modify: `apps/admin/e2e/search-mock.ts`, `apps/admin/e2e/shots.ts`
- Create: `docs/superpowers/plans/2026-11-17-stage-10/83-shots/*.png`

- [ ] **Step 1: Мок и маршрут снимка**

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
      if (path === `/searches/${SEARCH_ID}/panel`) return json(route, PANEL);
```

Стало:

```ts
      if (path === `/searches/${SEARCH_ID}/panel`) return json(route, PANEL);
      // What each supplier's answers held (stage 10, part 83): the mock signs in an administrator.
      if (path === `/searches/${SEARCH_ID}/rows`) return json(route, ROWS);
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
function details(seed: OfferSeed) {
```

Стало:

```ts
/** A row dropped of the made-up search (stage 10, part 83). */
const dropped = (
  hotel: string,
  reason: string,
  fields: Record<string, unknown> = {},
): Record<string, unknown> => ({
  reason,
  field: null,
  hotel,
  category: '4*',
  resort: 'Фукуок',
  room: 'DELUXE ROOM',
  meal: 'BB',
  checkIn: day(0),
  nights: 9,
  price: 1_240,
  currency: 'USD',
  tour: 'VN: Фукуок из Алматы (BLOCK)',
  raw: {
    stopSale: '""',
    stopSpog: '"1"',
    hotelAvailability: '"YYYY"',
    momentConfirm: '""',
    bron: 'true',
    color: '"white"',
    'freights.econom.in': '"Y"',
    'freights.econom.out': '"Y"',
  },
  ...fields,
});

/**
 * What each supplier's answers held (stage 10, part 83): Kompas — rows stopped by the special
 * offer, by a flag of an unexpected form, without rooms, one unreadable, dynamic tours and six pages;
 * Crystal Bay — one row without seats back.
 */
const ROWS = {
  searchId: SEARCH_ID,
  suppliers: [
    {
      supplier: 'kompas',
      name: 'Kompas',
      report: {
        rows: 13,
        kept: 7,
        reasons: { stop_spog: 3, stop_flag: 1, hotel_no_rooms: 1, unreadable: 1 },
        unreadable: { townKey: 1 },
        oddFlags: { 'stopSale="Y" stopSpog=""': 1 },
        dynamic: true,
        pages: { read: 1, total: 6 },
        samples: [
          dropped('Sol by Melia Phu Quoc*', 'stop_spog', { price: 1_148, meal: 'ROOM ONLY' }),
          dropped('Vinpearl Resort & Spa Phu Quoc*', 'stop_spog', {
            category: '5*',
            price: 1_179,
            room: 'SUPERIOR ROOM',
          }),
          dropped('Seashells Phu Quoc Hotel & Spa*', 'stop_spog', { category: '5*', price: 1_184 }),
          dropped('Lahana Resort Phu Quoc*', 'stop_flag', {
            category: '3*',
            price: 1_199,
            raw: { stopSale: '"Y"', stopSpog: '""', hotelAvailability: '"YYYY"' },
          }),
          dropped('Novotel Phu Quoc Resort*', 'hotel_no_rooms', {
            price: 1_310,
            raw: { stopSale: '""', stopSpog: '""', hotelAvailability: '"YNNY"' },
          }),
          dropped('Ocean Pearl Hotel', 'unreadable', {
            field: 'townKey',
            resort: '',
            category: '3*',
            price: 1_350,
            raw: { stopSale: '""', stopSpog: '""' },
          }),
        ],
      },
    },
    {
      supplier: 'crystalbay',
      name: 'Crystal Bay',
      report: {
        rows: 5,
        kept: 4,
        reasons: { flight_back_no: 1 },
        unreadable: {},
        oddFlags: {},
        dynamic: false,
        pages: { read: 1, total: 1 },
        samples: [
          dropped('Wyndham Grand Phu Quoc', 'flight_back_no', {
            category: '5*',
            price: 1_420,
            tour: 'VN: Phu Quoc GDS',
            raw: {
              stopSale: '""',
              stopSpog: '""',
              'freights.econom.in': '"Y"',
              'freights.econom.out': '"N"',
            },
          }),
        ],
      },
    },
  ],
};

function details(seed: OfferSeed) {
```

#### Правка `apps/admin/e2e/shots.ts`

Было:

```ts
    { name: 'search-results', path: '/search', steps: [...found, { into: results }] },
```

Стало:

```ts
    { name: 'search-results', path: '/search', steps: [...found, { into: results }] },
    // The window of the rows dropped (stage 10, part 83): an administrator's.
    {
      name: 'search-rows-window',
      path: '/search',
      steps: [...found, { role: 'button', name: 'Отброшенные варианты' }, { wait: 800 }],
    },
    // On a phone the summary is folded: opened first from the drawer of the order.
    {
      name: 'search-rows-phone',
      path: '/search',
      steps: [
        ...found,
        { role: 'button', name: 'Сортировка' },
        { wait: 400 },
        { role: 'button', name: 'Сводка по поставщикам' },
        { wait: 300 },
        { css: '.mantine-Drawer-close' },
        { wait: 400 },
        { role: 'button', name: 'Отброшенные варианты' },
        { wait: 800 },
      ],
    },
```

- [ ] **Step 2: Снимки**

```bash
pnpm --filter @amin/admin exec vite --port 5273   # в фоне
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 83-shots search-rows-window --mock --widths=1440
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 83-shots search-rows-phone --mock --widths=390
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 83-shots search-results --mock --widths=1440
```

- [ ] **Step 3: Коммит**

```bash
git add apps/admin/e2e docs/superpowers/plans/2026-11-17-stage-10/83-shots
git commit -m "test(admin): stage 10, part 83 — the rows of the made-up search and the shots of the window of the dropped"
```

### Task 5: Документы, проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`
- Create: этот план

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
«Поиск ссылок: осталось N» с причиной остановки. Миграций нет | `stage-10-part-81` |
```

Стало:

```md
«Поиск ссылок: осталось N» с причиной остановки. Миграций нет | `stage-10-part-81` |
| 83 | `83-search-dropped-rows.md` | Владелец 2026-12-10, снимок Kompas (ОАЭ из Алматы, 13.01.2027, 5 ночей, 2 взрослых): зелёные строки (Al Maha Regency, Copthorne Sharjah, GSS Palace, Queen Elizabeth 2) — «в компасе есть но у нас в админке не отображаются», «такого тура вообще нет». Причина по коду не установлена — диагностика без изменения отбора: путь поиска страницы считает по каждому поставщику строки ответа, показанные и отброшенные по причинам (`stop_sale`/`stop_spog`/`stop_flag` — флаг неожиданной формы, нет мест в отеле, рейс туда/обратно, звёзды, бюджет, питание страницы, не прочитана — с полем), непустой `searchKey` (динамические туры), страницы; до 200 отброшенных строк с сырыми значениями (`stopSale`, `stopSpog`, `hotelAvailability`, `momentConfirm`, `bron`, `spo`, `packetType`, `external`, `externalInfo`, `color`, `best`, места эконома). Хранится полем `rows` статуса в `searches.supplier_results` (без миграции), ответы поиска и страницы его вырезают; `GET /api/searches/:id/rows` — только `admin`. Админка: «Строки ответов поставщиков» в сводке и окно «Отброшенные варианты» с поиском по отелю. У сохранённых вариантов — `details.supplierFlags`. Миграций нет | `claude/determined-mendel-z48lat` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
- После выкладки: окно тура прочитанного отеля — «Номера (N)»; «Отели турфирмы» — колонка «Booking» и фильтр; блок чтения ночью — «Сейчас читает: прочитано X из Y…».

## Переносы
```

Стало:

```md
- После выкладки: окно тура прочитанного отеля — «Номера (N)»; «Отели турфирмы» — колонка «Booking» и фильтр; блок чтения ночью — «Сейчас читает: прочитано X из Y…».

### Часть 83 — строки ответов поставщиков: сколько пришло, что отброшено и почему

- Ветка `claude/determined-mendel-z48lat`, равна `main` `76a65ad` перед началом; план `83-search-dropped-rows.md` применён один раз, коммит на задачу. Миграций нет.
- Владелец 2026-12-10 (снимок Kompas: ОАЭ из Алматы, 13.01.2027, 5 ночей, 2 взрослых; зелёные строки с зелёными полосками мест — Al Maha Regency Hotel Suites*, Copthorne Hotel Sharjah*, GSS Palace Hotel*, Queen Elizabeth 2 Hotel*; красное «Dynamic туры не подлежат изменению…»): «Почему в поиске Туров и вообще везде не выходит в результатах такие помеченные туры (зеленые строки)… В компасе есть но у нас в админке не отображаются»; «такого тура вообще нет которые помечены зеленым».
- Причина по коду не установлена (в записанных ответах таких строк нет, живого доступа нет). Четыре кандидата — в начале плана: (1) строка приходит и отбрасывается у нас (`stopSale`/`stopSpog`, флаг неожиданной формы читается как остановка, `N` в местах, строка не прочитана, питание, звёзды, бюджет); (2) не приходит — динамические туры, двухступенчатого поиска у нас нет; (3) не приходит — `PARTITION_PRICE=32` (самая дешёвая строка отеля), первая страница, `FREIGHT=1`/`FILTER=1`; (4) приходит и спрятана в карточке отеля-представителя.
- Сервер: адаптер отдаёт сырые значения строки (`rowFacts`), какой флаг остановил (`stopBy`), непрочитанные строки с полем (`unread`), `dynamic` по непустому `searchKey`; `SearchService.#recordsOf` считает (`RowTally`, `row-report.ts`) теми же проверками в том же порядке (`keepsOffer` = `dropReasonOf(…) === undefined`); поиск страницы сохраняет отчёт полем `rows` статуса поставщика, поиск бота — нет; `POST /api/search` и `GET /api/searches/:id/panel` его вырезают; `GET /api/searches/:id/rows` — `@Roles('admin')`.
- Админка: «Строки ответов поставщиков» внизу «Сводки по поставщикам» (строк пришло / показано / отброшено, причины свёрнуто, «У поставщика есть динамические туры: мы их не запрашиваем», «Прочитано страниц: X из Y»), окно «Отброшенные варианты» с полем «Название отеля»; менеджер не запрашивает и не видит.
- Проверено: см. «Выводы применения» плана; снимки — `83-shots/`.
- **Что владелец делает после выкладки.** Войти администратором → «Поиск туров»: Алматы → ОАЭ, вылет 13.01.2027–13.01.2027, ночей 5–5, 2 взрослых, все поставщики → «Найти туры» → в «Сводке по поставщикам» блок «Строки ответов поставщиков» (раскрыть «Почему отброшены») → «Отброшенные варианты» → в поле «Название отеля» по очереди «Al Maha», «Queen Elizabeth», «Copthorne», «GSS». Прислать снимок блока сводки и окна по каждому названию.
- **Как понять, какой кандидат верен.** Отель есть в окне — кандидат 1, причина и сырые значения в строке (например `stopSpog="1"` — Kompas помечает строку остановленным спецпредложением; `stopSale="Y"` — флаг неожиданной формы; `hotelAvailability="NNNN"` — мест нет; `color`, `external` — как Kompas помечает строку). Отеля в окне нет, а в сводке «У поставщика есть динамические туры: мы их не запрашиваем» — кандидат 2 (следующая часть: двухступенчатый поиск). Отеля нет ни в окне, ни на странице, динамических туров нет, «Прочитано страниц: 1 из N» — кандидат 3 (проверить «Найти больше туров» и поиск этого отеля по названию в форме). Отель есть в списке страницы (поиск Ctrl+F по названию со звёздочкой и без) — кандидат 4. Ничего из этого — строки нет в ответе нашему API при наших флагах (`FILTER=1`, `FREIGHT=1`, `PARTITION_PRICE=32`): следующая часть — проба этого отеля с `FILTER=0` и `PARTITION_PRICE=63`.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| Часть 81 | Старая вкладка (админка до части 81) до перезагрузки красит дни без цены серыми, как в частях 77–80 | Не мешает |
```

Стало:

```md
| Часть 81 | Старая вкладка (админка до части 81) до перезагрузки красит дни без цены серыми, как в частях 77–80 | Не мешает |
| Часть 83 | После выкладки: поиск ОАЭ из Алматы 13.01.2027, 5 ночей, 2 взрослых → «Отброшенные варианты» → «Al Maha», «Queen Elizabeth», «Copthorne», «GSS»; снимки сводки и окна — владелец; по ним выбрать кандидата (README, «Итоги частей», часть 83) и следующую часть | Владелец, затем координатор |
| Часть 83 | Сырые значения у сохранённых вариантов (`details.supplierFlags`: `stopSale`, `stopSpog`, `momentConfirm` как пришли) хранятся в `offers.raw`, в карточке тура не показываются | Если понадобится — карточка тура для администратора |
| Часть 83 | Учёт строк — только у поиска страницы («Поиск туров», «Найти больше туров»); у поиска бота, календаря цен и ближних дат не сохраняется | Если понадобится |
| Часть 83 | Строки, которые поставщик не отдаёт при `FILTER=1`/`FREIGHT=1` и `PARTITION_PRICE=32` (не самая дешёвая строка отеля), учёт не видит | Проба с `FILTER=0`, `PARTITION_PRICE=63`, если снимок владельца не укажет кандидата |
| Часть 83 | Поиски, сделанные до выкладки, и поиск из кэша, сделанный ботом, учёта не имеют — блока в сводке нет | Не мешает |
```

- [ ] **Step 2: Проверки**

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm exec vitest run --project 'api (integration)' apps/api/test/search-panel.int-spec.ts apps/api/test/search-api.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-store.int-spec.ts apps/api/test/search-conversation.int-spec.ts   # на временном PostgreSQL 16
bash scripts/e2e-smoke.sh   # на временной базе
```

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 83 — the rows of the suppliers' answers: what came, what was dropped and why"
```

## Выводы применения

- Номер части: перед началом и в конце (`git ls-tree origin/main …/2026-11-17-stage-10`, `origin/main` `76a65ad`) последняя — 82, 83 свободен.
- Задача 1 применена один раз: `STEP=1` — `Test Files  3 failed (3)`, `Tests  10 failed | 130 passed (140)` (контракты: `Cannot read properties of undefined (reading 'parse')`; `samo-prices.spec.ts`: нет `rowFacts`/`supplierFlags`/`stopBy`/`unread`/`dynamic` — `expected { items: [ { …(19) } ] } to deeply equal { items: [ { …(20) } ] }`; адаптер — `to match object { skipped: 1, dynamic: true, … }`). `STEP=3` — типы `contracts` и `api` без ошибок; `search-panel.spec.ts`, `apps/api/src/suppliers`, `samo-adapter-search.spec.ts`, `samo-live-samples.spec.ts` — `Test Files  21 passed (21)`, `Tests  440 passed (440)`. Prettier перенёс две строки тестов — поправлено в плане. Коммит `db037a8`.
- Задача 2 применена один раз: `STEP=1` — `dropReasonOf is not a function` (9 тестов), `Cannot find module './row-report.js'`. `STEP=3` — типы без ошибок; `apps/api/src/search`, `apps/api/src/suppliers` — `Test Files  53 passed (53)`, `Tests  861 passed (861)`. ESLint: `no-unnecessary-type-assertion` в интеграционном тесте (`panel.json() as …`) → `panel.json<…>()`; prettier перенёс строки двух тестов — то и другое поправлено в плане. Интеграционный тест на временном PostgreSQL 16: с кодом задачи `search-panel.int-spec.ts` — `Tests  15 passed (15)`; с файлами кода задачи из `HEAD` (до кода) — `Tests  2 failed | 13 passed (15)` (`GET …/rows: expected 404 to be 401`, `expected 404 to be 403`); файлы возвращены. Коммит `4ee9396`.
- Задача 3 применена один раз: `STEP=1` — `Tests  2 failed | 1 passed (3)` (`Unable to find role="group" and name "Строки ответов поставщиков"`, `… role="button" and name "Отброшенные варианты"`; тест менеджера проходит и до кода). `STEP=3` — `pnpm --filter @amin/admin typecheck` без ошибок; `search-rows.spec.tsx` — `Tests  3 passed (3)`; `search-page.spec.tsx`, `search-budget.spec.tsx`, `offer-card.spec.tsx`, `apps/admin/src/search` — `Test Files  11 passed (11)`, `Tests  157 passed (157)`. Prettier — две строки, поправлено в плане. Коммит `d6e1acf`.
- Задача 4: мок и маршрут снимков. Первый прогон снимков показал: на 390 сводка свёрнута — шаг «Отброшенные варианты» не находится; маршрут телефона (`search-rows-phone`) открывает сводку из «Сортировки», настольный назван `search-rows-window` (фильтр `shots.ts` — по вхождению имени); числа мока Kompas и Crystal Bay приведены к «предложений: 7» и «4» сводки. Снимки (мок, `vite --port 5273`): `1440 search-rows-window x=0 y=0 drop=0`, `390 search-rows-phone x=0 y=0 drop=0`, `1440 search-results x=0 y=1 drop=0`. На снимках: блок «Строки ответов поставщиков» под тремя колонками сводки (Kompas: «строк пришло: 13, показано: 7, отброшено: 6», «У поставщика есть динамические туры…», «Прочитано страниц: 1 из 6»; Crystal Bay: «5, 4, 1»), окно — 7 строк, сырые значения моноширинным шрифтом; на телефоне окно во весь экран, таблица прокручивается вбок внутри окна. Коммит `8984ba6`.
- Задача 5: документы (`STEP=1`; первый запуск инструмента применения остановился на блоке README, внутри которого строка `## Переносы` была принята за конец задачи, — успел вписать одну строку таблицы; README возвращён к `HEAD`, инструмент исправлен, задача применена). «План = дерево» (`check-plan.mjs`: каждый «Файл» равен файлу, каждое «Стало» есть в файле) — 74 блока, 0 расхождений. Проверки на всей ветке:
  - `pnpm test:unit` — `Test Files  449 passed (449)`, `Tests  4661 passed | 1 skipped (4662)`;
  - `pnpm typecheck`, `pnpm lint` — код 0; `pnpm format:check` (весь репозиторий) — «All matched files use Prettier code style!»;
  - `pnpm build` — код 0 (admin: «check-no-eval: 71 chunks load without new Function()»);
  - интеграционные на PostgreSQL 16 во временной папке (`/tmp/pg83`, порт 55432, `uuidv7()` в `template1`, как в частях 65, 73–81; без `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`/`NODE_PATH`): `search-panel`, `search-api`, `search`, `search-store`, `search-conversation`, `search-pages` — `Test Files  6 passed (6)`, `Tests  110 passed (110)`;
  - `bash scripts/e2e-smoke.sh` (та же база, собранный сервер): `migrate: "applied":113`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`; база остановлена и удалена.
- Полный `pnpm check` не запускался: интеграционные тесты в этой среде целиком падают на PostgreSQL 16 (часть 65); полный прогон — CI. Живых запросов к поставщикам нет.
- `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (тот же смысл, что в частях 65, 73–81; вне репозитория).

## Исправление итоговой проверки

Замены итоговой проверки внесены в код ветки и в текст плана (места с `cut`, `unreadSampleOf`, `rawText`, `supplierResults`, `oddFlag`, окно «Отброшенные варианты»). Остальное — по пунктам.

1. **Образцы не должны ронять сохранение поиска.** В `row-report.ts` `cut` — `slice(0, SEARCH_ROW_TEXT_MAX)`, `\p{Cc}` → пробел, `.toWellFormed()` (Node 22 и `lib: es2025` это есть); `cutAll` — для `raw`; все текстовые поля образца и непрочитанной строки — через `cut`. `rawText` в `samo-prices.ts` — `.toWellFormed()`; `details.supplierFlags` собирается из `rowFactsOf` (значения уже прошли `rawText`), отдельной очистки не требует. Тесты: `row-report.spec.ts › keeps no text the database refuses…` и `samo-prices.spec.ts › the text of a value kept for the report of the rows`. Без кода — оба падают (`Tests  2 failed`), с кодом — `Tests  82 passed (82)`.
2. **Отчёт только у поиска администратора.** `SearchOptions.withRows`: контроллер ставит его в `POST /search` и `hotel-more` при `auth.manager.role === 'admin'`; `supplierResults` — `withRows(…)` только при `withRows` и не `forAi`, иначе голые статусы (учёт `RowTally` считается как раньше — он дёшев). Кэш: для администратора найденный в кэше поиск без `rows` (`hasRows`) не берётся — поставщиков спрашивают заново; сохранённый поиск администратора становится последним в кэше и далее отдаётся всем (менеджеру `rows` вырезаются как прежде). Решение записано здесь: `search.cacheMinutes` не менялся, пропуск кэша — только для администратора и только без отчёта. В админке у администратора при отсутствии отчёта в блоке строка «Отчёт о строках есть только у поиска, который запустил администратор: нажмите «Найти туры» ещё раз». Тесты: `search-panel.int-spec.ts` — поиск менеджера без `rows`, администратора с `rows`, администратор над кэшем менеджера идёт к поставщику (без кода — `expected true to be false`, с кодом `Tests  16 passed (16)`); строка отчёта читается поиском администратора. В `search-api.int-spec.ts › answers a repeated request from the cache` номер поиска больше не сравнивается с первым: администратор прошлого теста спросил поставщиков заново, кэш отдаёт последний.
3. **Окно на телефоне.** `supplier-rows.tsx`: на телефоне вместо таблицы — карточки (`Paper`), цена тем же `priceLine`, что у таблицы. Тест `search-rows.spec.tsx › lists the dropped rows as cards on a phone…` (телефон — `matchMedia` по `SEARCH_LOOK.phone`). Снимок `83-shots/search-rows-phone-390.png` переснят `shots.ts … search-rows-phone --mock --widths=390` (vite на 5273 уже работал из `apps/admin`).
4. **Пустой поиск.** `search-results.tsx`: при пустом результате у администратора и свёрнутой сводке блок `SupplierRows` показывается над `EmptyState` на любом экране. Тест `shows the rows of a search that found nothing, on a phone too`.
5. **Мелочи.** `oddFlag` — «флаг остановки неожиданного вида {{value}}: {{count}}» и ожидание теста; комментарий в `search-panel.int-spec.ts` — «The variant kept is shown.»; README этапа — отчёт только у поиска администратора, владельцу запускать поиск под своей учётной записью.

Без изменений кода админки тесты `search-rows.spec.tsx` — `Tests  4 failed | 2 passed (6)`, с кодом — `Tests  6 passed (6)`.

Проверено: типы `@amin/contracts`, `@amin/api`, `@amin/admin` без ошибок; `pnpm lint` чисто; `pnpm format:check` чисто; `apps/api/src/search`, `apps/api/src/suppliers/samo` — `Test Files  45 passed (45)`, `Tests  775 passed (775)`; `apps/admin/src/search`, `search-page.spec.tsx`, `search-rows.spec.tsx` — `Test Files  10 passed (10)`, `Tests  136 passed (136)`; интеграционные на временном PostgreSQL 16 (`/tmp/pg83`, порт 55432, `uuidv7()` в `template1`): `search-panel` + `search-api` — `Tests  37 passed (37)`, `search`, `search-store`, `search-conversation` — `Tests  69 passed (69)`.
