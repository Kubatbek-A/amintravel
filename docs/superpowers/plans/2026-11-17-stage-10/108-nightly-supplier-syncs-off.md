# Этап 10, часть 108 — ночные обновления у поставщиков и запросы к Booking.com выключены настройками

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: простая часть (две настройки, ночные задания и проверки перед запросами к Booking.com; список отелей, цены, подбор и заявки не меняются, миграции нет) — шаг 1 (автор: план с полным кодом, одно применение, проверки в конце) → слияние координатором. Вид части решает координатор.

**Источник.** Владелец 2026-12-15: «Выключи ночные синхронизации с поставщиками»; дополнение того же дня (через координатора, задача 4): «К букингу тоже все выключи» — все автоматические обращения сервера к Booking.com, отдельным переключателем, по умолчанию выключенным.

**Откуда код.** Текст написан сразу с полным кодом по `main` `87a8e62f` (последняя часть в `main` — 107); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `87a8e62f`), задача за задачей скриптом частей 73–107 (задача 4 дописана в план и применена после дополнения владельца, поверх задач 1–3) (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`: блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было», иначе ошибка), коммит на задачу.

## Что выяснено (код `main` `87a8e62f`)

1. **Ночные задания, которые ходят к поставщикам** (`apps/api/src/queue/queues.ts`, `APP_SCHEDULES`; обработчики — `apps/api/src/worker/worker.module.ts`, `appJobHandlers`):
   - `catalog.sync-all` — `CATALOG_SYNC_CRON` `'0 22 * * *'` (04:00 по Бишкеку): `CatalogJobs.requestAll` ставит `catalog.sync` каждому включённому и настроенному поставщику; сама синхронизация — около `1 + D + 3·R` запросов к SAMO поставщика.
   - `hotel.sync` — `HOTEL_SYNC_CRON` `'30 23 * * *'` (05:30): `HotelJobs.sync` → `HotelSync.run` (карта сайта Kompas `kompastour.com/kg/rus/sitemap/` — запрос к сайту поставщика; затем сопоставление отелей `HotelMatches.run` — только наши таблицы), затем `HotelLinks.queueBackfill` (поиск страниц на Booking.com веб-поиском OpenAI, `hotels.bookingNightly`), `BookingLinkHotels.queueSearches` (страницы Booking.com отелей «Отелей турфирмы», часть 76, пока включено `hotels.bookingPhotos`) и `HotelLinks.queuePageBackfill` (задания `hotel.page` — страницы показанных за 30 дней отелей на сайте Kompas, часть 61).
   - `destination.sync` — `DESTINATION_SYNC_CRON` `'30 0 * * *'` (06:30): `DestinationCalendar.sync` — по каждому направлению из городов `DESTINATION_DEPARTURES` туры и дни вылетов у поставщиков с возможностью `calendar` (Kompas), по одному запросу.
   - Ещё к Kompas ходит `kgs.rates` (курс сома, ежечасно, часть 59) — у него своя настройка «Брать курс у Компаса» (`business.kgsRatesFromKompas`), это не синхронизация каталога: не трогается. `booking.photos` (Booking.com) — не поставщик: не трогается.
2. **Расписания живут в таблице pg-boss.** `JobRunner.onApplicationBootstrap` пишет `APP_SCHEDULES` в `pgboss.schedule` (upsert); расписание, убранное из `APP_SCHEDULES`, остаётся в таблице, пока кто-то не вызовет `unschedule` (комментарий `job-runner.ts`). Поэтому выключение — проверкой настройки в обработчике, расписания остаются.
3. **Других постановок этих трёх заданий нет.** `catalogSyncAllQueue`, `hotelSyncQueue`, `destinationSyncQueue` ставит в очередь только расписание; при старте worker (`onApplicationBootstrap` — `KgsRateStart`, `BookingPhotoStart`, `EvalRunRunner`, …) их никто не ставит; ручного запуска у `hotel.sync` и `destination.sync` нет. Единственный «ручной» путь — «Вернуть в очередь» упавшего задания из «Ошибки» (`redrive`): такое задание выполняется тем же обработчиком и при выключенной настройке тоже ничего не спрашивает.
4. **Ручное обновление каталога** — «Поставщики» → меню поставщика → «Обновить каталог» → `POST /suppliers/:id/sync` → `SuppliersAdminService.requestSync` → `CatalogJobs.requestSync` → `catalog.sync` (`CatalogJobs.runSync`). Это та же очередь `catalog.sync`, что ставит ночное задание, поэтому настройка проверяется в `catalog.sync-all`, а не в `catalog.sync`: ручное обновление работает при любом значении. Страницы отелей у Kompas по запросу (окно тура без описания → `hotel.page`, `hotels.kompasPages`) — тоже не ночные: работают.
5. **Настройки** — в коде (`packages/contracts/src/settings.ts`, `SETTINGS`; в базе только изменённые значения): новая настройка — без миграции. Ключ `<группа>.<имя>`; новая группа — запись в `SETTING_GROUPS`, подпись группы и строки в `apps/admin/src/i18n/ru.ts` (`settings.groups`, `settings.items`; тест админки проверяет, что они есть у каждого ключа и группы), страница группы — `SETTINGS_PAGE_GROUPS` (`apps/admin/src/pages/settings-page.tsx`). Логическая настройка показывается переключателем прямо в строке (`InlineSwitch`). `SettingsService.get` — значение из кэша процесса не старше 30 с: ночному заданию подходит.
6. **Бот и поиск при стареющих данных** (ничего не меняется):
   - **Каталог** (города, страны, курорты, отели, направления) остаётся последним загруженным: поиск и AI сверяют названия и строят запросы по нему; новый отель или направление поставщика не появятся, пока не нажато «Обновить каталог»; отель, снятый поставщиком, ищется по-прежнему — поставщик его просто не вернёт.
   - **Календарь вылетов** (`destination_calendar`): строка старше `CALENDAR_FRESH_DAYS` = 3 дня (`search-calendar.ts`; `CALENDAR_FRESH_MS` в `destination-calendar.ts`) не используется: `calendarDays` даёт `undefined` — поиск спрашивает поставщика по всем дням диапазона, как до части 33 (больше запросов в пределах `search.maxRequestsPerSearch`, дольше ответ); `freshTours`/`freshBlockDates` — туры и дни чартеров неизвестны: поиск по рейсу идёт строкой «отель и тур» без `TOURS`, «ближайшие чартерные даты» не называются; `awayDirections` («из Бишкека туда не летит, из Алматы — летит», часть 95) и `laterDates` (`later_departures`) молчат. Только `suggest_destinations` (`DestinationCalendar.forWindow`) свежесть не проверяет: берёт дни вылета из последних прочитанных строк, попавшие в окно клиента (уже прошедшие дни в окно не попадают; новые рейсы после последнего чтения неизвестны, отменённые — остаются).
   - **Новые отели** не получают страницу Kompas с карты сайта и не дочитываются ночью; страница отеля, открытого в окне тура, читается по запросу, как раньше; сопоставление отелей двух поставщиков ночью идёт (наши таблицы).
7. **«Система»: тревога `catalog_stale`** («Каталог поставщика устарел», `system-readings.ts`, `CATALOG_STALE_MS` = 48 ч): включённый и настроенный поставщик без удачной синхронизации двое суток. При выключенных ночных обновлениях она поднялась бы через двое суток у каждого поставщика и висела бы (и сообщала в монитор `amin-suppliers`). Других тревог о календаре и отелях нет.
8. **Где сервер обращается к Booking.com** (поиск по `booking.com`, `bstatic`, `BOOKING_BROWSER_WS`, `web_search` в `apps/api/src`):
   - **Браузер** (Playwright по `BOOKING_BROWSER_WS`, `priority-hotels/booking-browser.ts`) открывает страницы отелей `www.booking.com/hotel/…ru.html` — только в `BookingNight.run` (задание `booking.photos`); оно же скачивает фото обычным запросом с `cf.bstatic.com` (`booking-photo-fetch.ts`, только внутри ночи). Ставят задание: расписание `BOOKING_PHOTOS_CRON` (01:00 по Бишкеку), `BookingPhotoStart` при запуске worker (`firstPass`, через 10 минут), кнопка «Прочитать сейчас» (`POST /hotel-photos/reading/run` → `BookingPhotoReading.run`) и `BookingLinkHotels.run` (чтение через час после поиска ссылок). Свой переключатель — `hotels.bookingPhotos` (проверяется в `run` ночи, перед каждым отелем, в `firstPass`/`linksPass`, в «Прочитать сейчас» и в отчёте блока).
   - **Веб-поиск OpenAI, ограниченный сайтом booking.com** (`hotels/booking-link-finder.ts`: `find` — страница отеля, `facts` — сведения со страницы; `allowed_domains: ['booking.com']`): сам сервер booking.com не открывает («Our server never opens a page of Booking.com», `hotel-facts.ts`), но это и есть запросы к Booking через поиск. Вызываются только из `HotelLinkSearch.#run` (задание `hotel.link`) и `HotelLinkSearch.#readFacts` (сведения для ответов бота: `AiTools` ждёт их до `HOTEL_FACTS_WAIT_MS` у одного варианта и читает заранее у списка). Задания `hotel.link` ставят: `HotelLinks.#ensure` (отель показан клиенту или открыт менеджером — `linksFor(…, { ensure: true })`: бот `get_offer_details`, окно отеля в поиске), `HotelLinks.queueBackfill` (ночь `hotel.sync`), `BookingLinkHotels.queueSearches`/`run` (ночь, запуск worker, кнопка «Найти ссылки Booking»). Ожидание бота — по `HotelLinks.factsToRead` и `pendingSearches`. Свой переключатель — `hotels.bookingLinks`.
   - **Не к Booking.com:** `HotelLinkSearch.askWeb` (часть 90, `BookingLinkFinder.answer`) — веб-поиск OpenAI **без** ограничения сайта, ответ на вопрос клиента «в интернете»; `find-facts.ts`, `source-search.ts`, `fact-sources.ts` — только сохранённые тексты («never a page of Booking.com»); `booking-page.ts`, `review-page.ts`, `web-answer.ts`, `hotel-facts.ts` — разбор уже полученного, без сети; ссылки Booking.com в текстах клиенту и «Скопировать только отель» (часть 101, `HotelLinks.linksFor` без `ensure` — только чтение базы).
   - **Что сохранено и читается без запросов:** `hotel_links.booking_url` (найденные и заданные вручную ссылки, рейтинг), `hotel_facts` (сведения), `priority_hotel_photos` и файлы фото — бот и админка берут их из базы и папки; у отеля без ссылки Booking — страница Kompas (`HotelLinks.#resolve`: `bookingUrl ?? pageUrl ?? страница из предложения`).

## Решения автора

1. **Настройка `suppliers.nightlySync`** — логическая, **по умолчанию выключена**, новая группа «Поставщики» в «Настройках» (после «Поиск»): «Ночные обновления у поставщиков: каталоги, отели, календарь вылетов» с пояснением (что делается ночью и когда, что перестаёт обновляться без неё, что календарь старше 3 дней не используется, что ручное «Обновить каталог» работает, что Booking.com и курс сома ею не выключаются, что тревога «Каталог поставщика устарел» не поднимается). Миграции нет. Текст раздела «Поставщики» («Каталог обновляется сам раз в сутки, ночью») исправлен: ночью — только при включённой настройке.
2. **`catalog.sync-all` и `destination.sync`** — через `NightlySupplierSyncs.run` (новый `apps/api/src/worker/nightly-supplier-syncs.ts`): выключено — строка журнала `catalog.sync-all skipped: nightly syncs are off` / `destination.sync skipped: nightly syncs are off` (уровень info), ничего не запрашивается, задание завершается успешно с выводом `{ skipped: 'nightly_syncs_off' }`; включено — как было (у `catalog.sync-all` выводом теперь становятся его числа `queued/alreadyQueued/skipped`, раньше вывода не было). `CatalogJobs.requestAll` не меняется. `catalog.sync` (ручное «Обновить каталог») настройку не читает.
3. **`hotel.sync` выключается частично — только обращения к Kompas:** выключено — строка `hotel.sync of Kompas skipped: nightly syncs are off`, карта сайта не запрашивается (`HotelSync.run(signal, false)`, в выводе `sitemapSkipped: true`), страницы показанных отелей у Kompas (`queuePageBackfill`) не ставятся. Сопоставление отелей (наши таблицы) и ночные поиски на Booking.com (`hotels.bookingNightly`, отели «Отелей турфирмы» для фото — часть 76) идут как прежде: это не поставщик, `booking.photos` без них не получал бы новых страниц. Их самих с задачи 4 выключает «Запросы к Booking.com».
4. **Тревога `catalog_stale` при выключенной настройке не поднимается** (`SystemReadings.#suppliers` не смотрит каталоги — `staleCatalogs` 0); уже открытая закрывается при следующем проходе `system.watch`. Тревога о недоступном токене (`supplier_auth`) — как была. Включили настройку днём при каталоге старше 48 ч — тревога появится сразу и закроется после ночного обновления (или кнопки «Обновить каталог»).
5. **Расписания pg-boss не трогаются** (комментарии в `queues.ts` дополнены); включить обратно — переключателем, без выкладки.
6. **Настройка `hotels.bookingRequests`** «Запросы к Booking.com: фото, ссылки и сведения об отелях» — логическая, **по умолчанию выключена**, первой строкой группы «Отели» (там все настройки Booking.com; ключ обязан начинаться с группы, поэтому не `booking.requests`), с пояснением, что перестаёт работать и что остаётся. Это общий выключатель над `hotels.bookingLinks` и `hotels.bookingPhotos`: их значения не меняются, но действуют только под ним (`bookingOn` в новом `apps/api/src/hotels/booking-requests.ts`). Подсказки двух переключателей дополнены «Работает, только пока включены «Запросы к Booking.com»».
7. **Проверка — в каждой точке, откуда уходит запрос или ставится задание:** `BookingNight.run` (первой проверкой: строка `booking.photos skipped: booking requests are off`, вывод `{ outcome: 'requests_off' }`, папка фото проверяется как при выключенном чтении; перед каждым следующим отелем — тоже), `BookingPhotoStart.firstPass`/`linksPass`, `BookingPhotoReading.run`/отчёт/«остановлен», `BookingLinkHotels.queueSearches`/`run`, `HotelLinks.pendingSearches`/`queueBackfill`/`factsToRead`/`#ensure`, `HotelLinkSearch.#run`/`#readFacts` (`off`). Расписание `booking.photos` остаётся.
8. **Бот не ждёт и не падает:** `factsToRead` и `pendingSearches` дают пусто — инструменты сразу отвечают тем, что сохранено (сведения, рейтинг, ссылка); `hotel.link` не ставится; выполненное задание, оставшееся в очереди, отвечает `off` без запроса. Строки `hotel_links` остаются `pending` — при включении поиск продолжится.
9. **Кнопки админки** «Прочитать сейчас» и «Найти ссылки Booking» отвечают прежним `off` (контракт не меняется); тексты отказа и блока чтения названы заново: «Запросы к Booking.com или чтение фото выключены в настройках (Отели) — сначала включите их», «Поиск ссылок выключен в настройках (Отели → «Запросы к Booking.com» или «Искать ссылки на Booking.com») …», «Выключено (Настройки → Отели: «Запросы к Booking.com» или «Фото отелей с Booking.com»)». Ручная ссылка в окне тура (`setBookingUrl`) — не запрос, работает.
10. **`askWeb` (ответ «в интернете», часть 90) не выключается этим переключателем:** это поиск по всему интернету, не по Booking.com; по-прежнему выключается `hotels.bookingLinks`. Если владелец захочет выключить и его — одна строка в `HotelLinkSearch.askWeb`.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json`), eslint и prettier по изменённым файлам, тесты затронутых файлов. Интеграционные — на временном PostgreSQL 16 со стабом `uuidv7()`, упорядоченным по времени (каталог `/tmp/pg108`, порт 55508, от пользователя `postgres`; после проверок остановить и удалить; проекту нужен 18 — полный прогон делает CI). В конце части — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`.
2. Не трогаются: `catalog.sync` и `CatalogJobs.requestAll`, `DestinationCalendar`, поиск, тексты бота, `askWeb`, контракты API, `kgs.rates`, расписания, миграции. Живых запросов нет (поставщик в тестах — `FakeSamoServer`, сайт Kompas — локальный HTTP-сервер теста, модель — `ScriptedModelClient`, браузер и фото Booking — подделки тестов).

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/108-nightly-supplier-syncs-off.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Настройка «Ночные обновления у поставщиков» и её страница в админке

**Files:**
- Modify: `packages/contracts/src/settings.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/pages/settings-page.tsx`
- Tests: `packages/contracts/src/settings.spec.ts`, `apps/admin/src/pages/settings-page.spec.tsx`

- [ ] **Step 1: Тесты**

Значение по умолчанию (`false`), вид ввода (переключатель), новая группа в порядке групп; в админке — группа «Поставщики» после «Поиск», в ней строка с пояснением, переключатель выключен и включается одним запросом.

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.directionNames': { names: '' },
      'hotels.kompasPages': true,
```

Стало:

```ts
      'search.directionNames': { names: '' },
      // Stage 10, part 108: the nightly syncs at the suppliers off (the owner, 2026-12-15).
      'suppliers.nightlySync': false,
      'hotels.kompasPages': true,
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search',
      'hotels',
      'business',
```

Стало:

```ts
      'search',
      'suppliers',
      'hotels',
      'business',
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.directionNames': { kind: 'texts', fields: ['names'], maxLength: 3000 },
      'hotels.kompasPages': { kind: 'switch' },
```

Стало:

```ts
      'search.directionNames': { kind: 'texts', fields: ['names'], maxLength: 3000 },
      'suppliers.nightlySync': { kind: 'switch' },
      'hotels.kompasPages': { kind: 'switch' },
```

#### Правка `apps/admin/src/pages/settings-page.spec.tsx`

Было:

```tsx
      'Поиск',
      'Отели',
```

Стало:

```tsx
      'Поиск',
      'Поставщики',
      'Отели',
```

#### Правка `apps/admin/src/pages/settings-page.spec.tsx`

Было:

```tsx
  it('finds a setting by its name in any group and leads to it', async () => {
```

Стало:

```tsx
  it('switches the nightly updates at the suppliers on in «Поставщики»: off until an administrator does (stage 10, part 108)', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/suppliers.nightlySync', {
      status: 200,
      body: {
        setting: view('suppliers.nightlySync', { value: true, overridden: true }),
        changed: true,
      },
    });
    const { user } = renderApp('/settings/suppliers');
    const label = 'Ночные обновления у поставщиков: каталоги, отели, календарь вылетов';
    const row = await waitFor(() => settingRow('Поставщики', label));
    expect(
      within(row).getByText(/каталог, новые отели и календарь вылетов не обновляются/),
    ).toBeInTheDocument();
    expect(within(row).getByText(/«Поставщики» → «Обновить каталог»/)).toBeInTheDocument();
    const toggle = within(row).getByRole('switch', { name: label });
    expect(toggle).not.toBeChecked();

    await user.click(toggle);

    await waitFor(() => {
      expect(requests(api, 'PUT /api/settings/suppliers.nightlySync')).toHaveLength(1);
    });
    expect(requests(api, 'PUT /api/settings/suppliers.nightlySync')[0]?.body).toEqual({
      value: true,
    });
  });

  it('finds a setting by its name in any group and leads to it', async () => {
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/contracts exec vitest run src/settings.spec.ts` и `pnpm --filter @amin/admin exec vitest run src/pages/settings-page.spec.tsx`

Вывод при применении: контракты — `Test Files  1 failed (1)`, `Tests  3 failed | 155 passed (158)`: значения по умолчанию, порядок групп и виды ввода (`expected { …(97) } to deeply equal { …(98) }`, `expected [ 'ai', 'media', 'pace', …(8) ] to deeply equal [ …(9) ]`); админка — `Tests  2 failed | 14 passed (16)`: в списке групп нет «Поставщики» (`expected [ 'Бизнес', 'CRM', 'Поиск', …(6) ] to deeply equal [ …(7) ]`), новой настройки нет (`TypeError: Cannot read properties of undefined (reading 'group')`).

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  'search',
  'hotels',
  'business',
```

Стало:

```ts
  'search',
  // Stage 10, part 108: the nightly syncs at the suppliers.
  'suppliers',
  'hotels',
  'business',
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  'search.directionNames': oneTextSetting('search', 'names', '', {
    min: 0,
    max: 3_000,
    check: (text) => parseDirectionNames(text).errors,
  }),
```

Стало:

```ts
  'search.directionNames': oneTextSetting('search', 'names', '', {
    min: 0,
    max: 3_000,
    check: (text) => parseDirectionNames(text).errors,
  }),
  /**
   * The nightly jobs that ask the suppliers (stage 10, part 108 — the owner, 2026-12-15: «Выключи
   * ночные синхронизации с поставщиками»): the catalogs (`catalog.sync-all`), the site map and the
   * pages of the hotels at Kompas (`hotel.sync`), the calendar of the departures
   * (`destination.sync`). Off by default: the catalogs, the new hotels and the calendar stay as
   * they are, and no catalog is called stale (`catalog_stale`); a sync of a catalog asked in
   * «Поставщики» goes on, and so do the searches at Booking.com and the som rates of Kompas.
   */
  'suppliers.nightlySync': switchSetting('suppliers', false),
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      search: 'Поиск',
      hotels: 'Отели',
```

Стало:

```ts
      search: 'Поиск',
      suppliers: 'Поставщики',
      hotels: 'Отели',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      // The hotels across the suppliers (stage 6, part 5c).
      hotels: {
```

Стало:

```ts
      // The nightly syncs at the suppliers (stage 10, part 108).
      suppliers: {
        nightlySync: {
          label: 'Ночные обновления у поставщиков: каталоги, отели, календарь вылетов',
          hint: 'Включено — сервер каждую ночь обращается к поставщикам: около 04:00 по Бишкеку обновляет каталоги (города вылета, страны, курорты, отели), в 05:30 находит страницы новых отелей на сайте Компаса и дочитывает страницы показанных отелей, в 06:30 читает календарь вылетов по направлениям. Выключено — ночью к поставщикам не обращается: каталог, новые отели и календарь вылетов не обновляются. Календарь старше 3 дней поиск и AI не используют — поиск спрашивает поставщика по всем дням подряд. Каталог поставщика обновляется вручную: «Поставщики» → «Обновить каталог». Пока выключено, оповещение «Каталог поставщика устарел» не появляется. Поиск ссылок и фото на Booking.com и курс сома у Компаса этой настройкой не выключаются.',
        },
      },
      // The hotels across the suppliers (stage 6, part 5c).
      hotels: {
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      'Отключённого поставщика поиск не спрашивает, его каталог сохраняется. Каталог обновляется сам раз в сутки, ночью.',
```

Стало:

```ts
      'Отключённого поставщика поиск не спрашивает, его каталог сохраняется. Каталог обновляется кнопкой «Обновить каталог» в меню поставщика, а сам ночью — только если включены «Ночные обновления у поставщиков» («Настройки» → «Поставщики»).',
```

#### Правка `apps/admin/src/pages/settings-page.tsx`

Было:

```tsx
  'crm',
  'search',
  'hotels',
```

Стало:

```tsx
  'crm',
  'search',
  'suppliers',
  'hotels',
```

- [ ] **Step 4: Тесты проходят**

Run: те же два файла, затем типы трёх пакетов, тесты текстов настроек админки (`pnpm --filter @amin/admin exec vitest run src/settings src/pages/settings-page.spec.tsx src/pages/suppliers-page.spec.tsx`) и все тесты контрактов (`pnpm --filter @amin/contracts exec vitest run`).

Вывод при применении: контракты `src/settings.spec.ts` — `Tests  159 passed (159)`; админка `settings-page.spec.tsx` — `Tests  16 passed (16)`; `tsc` контрактов, api и админки — без ошибок; админка (`src/settings`, `settings-page`, `suppliers-page`) — `Test Files  7 passed (7)`, `Tests  151 passed (151)`; контракты целиком — `Test Files  44 passed (44)`, `Tests  537 passed (537)`; eslint и prettier изменённых файлов — чисто.

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts/src/settings.ts packages/contracts/src/settings.spec.ts apps/admin/src/i18n/ru.ts apps/admin/src/pages/settings-page.tsx apps/admin/src/pages/settings-page.spec.tsx
git commit -m "feat: the setting «Ночные обновления у поставщиков», off by default, in the new group «Поставщики» (stage 10, part 108)"
```

---

### Task 2: Ночные задания не спрашивают поставщиков, пока настройка выключена

**Files:**
- Create: `apps/api/src/worker/nightly-supplier-syncs.ts`, `apps/api/src/worker/nightly-supplier-syncs.spec.ts`
- Modify: `apps/api/src/worker/worker.module.ts`, `apps/api/src/hotels/hotel-jobs.ts`, `apps/api/src/hotels/hotel-sync.ts`, `apps/api/src/queue/queues.ts` (комментарии)
- Tests: `apps/api/src/hotels/hotel-jobs.spec.ts` (переписан целиком), `apps/api/test/hotel-sync.int-spec.ts`, `apps/api/test/catalog-jobs.int-spec.ts`

- [ ] **Step 1: Тесты**

Модульные: `NightlySupplierSyncs` — выключено (по умолчанию) работа не вызывается, строка журнала, вывод `skipped`; включено — работа и её вывод, её сбой проходит насквозь. `HotelJobs.sync` — включено: как в части 76 (карта сайта спрашивается); выключено: карта сайта не спрашивается, страницы Kompas не ставятся, сопоставление и Booking.com идут, строка журнала. Интеграционные: `HotelSync.run(…, false)` — ни одного запроса к сайту Kompas, отели сопоставлены; worker с поставщиком на `FakeSamoServer` — `catalog.sync-all` и `destination.sync` при настройке по умолчанию завершаются с `skipped`, ни одного запроса к поставщику, `catalog.sync` не поставлен, а ручной `requestSync` работает; при включённой — ночное задание ставит `catalog.sync`, как было.

#### Файл `apps/api/src/worker/nightly-supplier-syncs.spec.ts`

```ts
import { SETTINGS, type SettingKey } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { NightlySupplierSyncs } from './nightly-supplier-syncs.js';

/** The nightly jobs with the setting `value` (undefined — its default) and the lines they write. */
function syncsWith(value?: boolean) {
  const keys: SettingKey[] = [];
  const lines: { fields: Record<string, unknown>; line: string }[] = [];
  const syncs = new NightlySupplierSyncs(
    {
      get: (key: SettingKey) => {
        keys.push(key);
        return Promise.resolve(value ?? SETTINGS[key].default);
      },
    } as never,
    { info: (fields, line) => lines.push({ fields, line }) },
  );
  return { syncs, keys, lines };
}

/*
 * Stage 10, part 108 (the owner, 2026-12-15: «Выключи ночные синхронизации с поставщиками»): the
 * nightly jobs that ask the suppliers run only while `suppliers.nightlySync` is on.
 */
describe('the nightly jobs of the suppliers', () => {
  it('ask nothing while the nightly syncs are off, their default: a line, and the job is done', async () => {
    expect(SETTINGS['suppliers.nightlySync'].default).toBe(false);
    const { syncs, keys, lines } = syncsWith();
    let ran = 0;

    const output = await syncs.run('destination.sync', () => {
      ran += 1;
      return Promise.resolve({ directions: 3 });
    });

    expect(ran).toBe(0);
    expect(output).toEqual({ skipped: 'nightly_syncs_off' });
    expect(keys).toEqual(['suppliers.nightlySync']);
    expect(lines).toEqual([
      {
        fields: { queue: 'destination.sync' },
        line: 'destination.sync skipped: nightly syncs are off',
      },
    ]);
  });

  it('run the work and give its output while they are on', async () => {
    const { syncs, lines } = syncsWith(true);

    const output = await syncs.run('catalog.sync-all', () =>
      Promise.resolve({ queued: ['kompas'], alreadyQueued: [], skipped: [] }),
    );

    expect(output).toEqual({ queued: ['kompas'], alreadyQueued: [], skipped: [] });
    expect(lines).toEqual([]);
  });

  it('let a failure of the work through: the job fails as before', async () => {
    const { syncs } = syncsWith(true);

    await expect(
      syncs.run('destination.sync', () => Promise.reject(new Error('supplier down'))),
    ).rejects.toThrow('supplier down');
  });
});
```

#### Файл `apps/api/src/hotels/hotel-jobs.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import { SETTINGS, type SettingKey } from '@amin/contracts';
import { HotelJobs } from './hotel-jobs.js';
import { NIGHT_PAGES_LIMIT } from './hotel-links.js';

/**
 * HotelJobs with stand-ins that write what they were asked: the order of the steps, the limits, the
 * `sitemap` of each sync, the lines of the log. The settings: `values`, the rest their defaults.
 */
function nightOf(values: Partial<Record<SettingKey, unknown>>) {
  const asked: number[] = [];
  const order: string[] = [];
  const sitemaps: boolean[] = [];
  const lines: string[] = [];
  const failing = { list: false };
  const jobs = new HotelJobs(
    {} as never,
    {} as never,
    {
      run: (_signal: AbortSignal | undefined, sitemap: boolean) => {
        order.push('sync');
        sitemaps.push(sitemap);
        return Promise.resolve({ pages: 0 } as never);
      },
    } as never,
    {
      queueBackfill: (limit: number) => {
        order.push('night');
        asked.push(limit);
        return Promise.resolve(limit);
      },
      queuePageBackfill: (limit: number) => {
        order.push('pages');
        asked.push(limit);
        return Promise.resolve(0);
      },
    } as never,
    {
      queueSearches: (limit: number) => {
        order.push('list');
        asked.push(limit);
        if (failing.list) return Promise.reject(new Error('no catalog'));
        return Promise.resolve({ queued: limit });
      },
    } as never,
    {
      get: (key: SettingKey) =>
        Promise.resolve(Object.hasOwn(values, key) ? values[key] : SETTINGS[key].default),
    } as never,
    {
      info: (_fields: object, line: string) => lines.push(line),
      warn: (_fields: object, line: string) => lines.push(line),
    } as never,
  );
  return { jobs, values, asked, order, sitemaps, lines, failing };
}

/*
 * The night of the hotels (stage 10, part 49 — the task of 01.12: the searches of the links were 91 %
 * of the AI's money, 50 a night of 4127 hotels nobody was shown): the searches of the night are
 * `hotels.bookingNightly`, not half the daily limit.
 */
describe('the night of the hotels', () => {
  it('queues as many searches of links as the setting of the night says, after the sync', async () => {
    const { jobs, values, asked, order, sitemaps, lines, failing } = nightOf({
      'suppliers.nightlySync': true,
      'hotels.bookingNightly': 7,
      'hotels.bookingDailyLimit': 100,
      'hotels.bookingPhotos': true,
    });

    await jobs.sync();
    // Then the hotels of the agency's list waiting for their page at Booking.com, shown or not
    // (stage 10, part 76), the daily limit of them; then the pages at Kompas of the hotels shown and
    // not read (stage 10, part 61).
    expect(order).toEqual(['sync', 'night', 'list', 'pages']);
    expect(asked).toEqual([7, 100, NIGHT_PAGES_LIMIT]);

    values['hotels.bookingNightly'] = 0;
    await jobs.sync();
    expect(asked).toEqual([7, 100, NIGHT_PAGES_LIMIT, 0, 100, NIGHT_PAGES_LIMIT]);

    // The reading of the photos off: the hotels of the list wait for it.
    values['hotels.bookingPhotos'] = false;
    order.length = 0;
    await jobs.sync();
    expect(order).toEqual(['sync', 'night', 'pages']);

    // A failure of the list is a line: the pages at Kompas are read all the same.
    values['hotels.bookingPhotos'] = true;
    failing.list = true;
    order.length = 0;
    await jobs.sync();
    expect(order).toEqual(['sync', 'night', 'list', 'pages']);
    expect(lines).toEqual(['booking link searches of the list not queued']);
    // The site map of Kompas is read every night the syncs are on.
    expect(sitemaps).toEqual([true, true, true, true]);
  });

  it('asks nothing of Kompas while the nightly syncs at the suppliers are off, their default (stage 10, part 108)', async () => {
    expect(SETTINGS['suppliers.nightlySync'].default).toBe(false);
    const { jobs, asked, order, sitemaps, lines } = nightOf({
      'hotels.bookingNightly': 7,
      'hotels.bookingDailyLimit': 100,
    });

    await jobs.sync();

    // The matching of our own tables, without the site map; the searches at Booking.com go on (the
    // photos of the list are on by default); the pages at Kompas are not queued.
    expect(order).toEqual(['sync', 'night', 'list']);
    expect(sitemaps).toEqual([false]);
    expect(asked).toEqual([7, 100]);
    expect(lines).toEqual(['hotel.sync of Kompas skipped: nightly syncs are off']);
  });
});
```

#### Правка `apps/api/test/hotel-sync.int-spec.ts`

Было:

```ts
  let serveSitemap: boolean;
```

Стало:

```ts
  let serveSitemap: boolean;
  /** The requests the site of Kompas got in a test. */
  let requests: number;
```

#### Правка `apps/api/test/hotel-sync.int-spec.ts`

Было:

```ts
    server = createServer((request, response) => {
      if (request.url === '/kg/rus/sitemap/' && serveSitemap) {
```

Стало:

```ts
    server = createServer((request, response) => {
      requests += 1;
      if (request.url === '/kg/rus/sitemap/' && serveSitemap) {
```

#### Правка `apps/api/test/hotel-sync.int-spec.ts`

Было:

```ts
    logs = [];
    serveSitemap = true;
```

Стало:

```ts
    logs = [];
    serveSitemap = true;
    requests = 0;
```

#### Правка `apps/api/test/hotel-sync.int-spec.ts`

Было:

```ts
      sitemapPages: 4,
      sitemapFailed: false,
```

Стало:

```ts
      sitemapPages: 4,
      sitemapFailed: false,
      sitemapSkipped: false,
```

#### Правка `apps/api/test/hotel-sync.int-spec.ts`

Было:

```ts
    expect(result).toMatchObject({ sitemapFailed: true, pagesSet: 0, matching: { matched: 1 } });
    expect(logs.some((log) => log.message === 'hotel site map not read')).toBe(true);
  });
```

Стало:

```ts
    expect(result).toMatchObject({ sitemapFailed: true, pagesSet: 0, matching: { matched: 1 } });
    expect(logs.some((log) => log.message === 'hotel site map not read')).toBe(true);
  });

  it('asks nothing of the site of Kompas without the site map (the nightly syncs off, stage 10, part 108) and matches the hotels', async () => {
    const result = await sync().run(undefined, false);

    expect(requests).toBe(0);
    expect(result).toMatchObject({
      sitemapPages: 0,
      sitemapFailed: false,
      sitemapSkipped: true,
      hotelsWithoutPage: 0,
      pagesSet: 0,
      matching: { matched: 1 },
    });
    expect(await db.select().from(hotelLinks).where(eq(hotelLinks.supplierId, ids.kompas))).toEqual(
      [],
    );
  });
```

#### Правка `apps/api/test/catalog-jobs.int-spec.ts`

Было:

```ts
import { suppliers } from '../src/db/schema.js';
```

Стало:

```ts
import { settings, suppliers } from '../src/db/schema.js';
```

#### Правка `apps/api/test/catalog-jobs.int-spec.ts`

Было:

```ts
  DEAD_LETTER_QUEUE,
} from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
```

Стало:

```ts
  DEAD_LETTER_QUEUE,
  DESTINATION_SYNC_QUEUE,
  destinationSyncQueue,
} from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
```

#### Правка `apps/api/test/catalog-jobs.int-spec.ts`

Было:

```ts
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name IN ('catalog.sync', 'catalog.sync-all', 'dead-letter')`,
    );
```

Стало:

```ts
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name IN ('catalog.sync', 'catalog.sync-all', 'destination.sync', 'dead-letter')`,
    );
    // The nightly syncs back to their default (off, stage 10, part 108).
    await db.delete(settings).where(eq(settings.key, 'suppliers.nightlySync'));
    app.get(SettingsService).invalidate();
```

#### Правка `apps/api/test/catalog-jobs.int-spec.ts`

Было:

```ts
  it('runs the daily job from its queue, on the schedule it writes', async () => {
    serveSyntheticCatalog(fake, SHAPE);

    await app.get(QueueService).enqueue(catalogSyncAllQueue, {});
```

Стало:

```ts
  it('asks nothing of the suppliers at night while the nightly syncs are off, their default (stage 10, part 108)', async () => {
    serveSyntheticCatalog(fake, SHAPE);
    const queue = app.get(QueueService);

    const all = await queue.enqueue(catalogSyncAllQueue, {});
    const destinations = await queue.enqueue(destinationSyncQueue, {});

    const nightly = async (name: string, id: string) => (await boss.findJobs(name, { id }))[0];
    await vi.waitFor(
      async () => {
        expect((await nightly(CATALOG_SYNC_ALL_QUEUE, all!))?.state).toBe('completed');
        expect((await nightly(DESTINATION_SYNC_QUEUE, destinations!))?.state).toBe('completed');
      },
      { timeout: 10_000, interval: 100 },
    );
    expect((await nightly(CATALOG_SYNC_ALL_QUEUE, all!))?.output).toEqual({
      skipped: 'nightly_syncs_off',
    });
    expect((await nightly(DESTINATION_SYNC_QUEUE, destinations!))?.output).toEqual({
      skipped: 'nightly_syncs_off',
    });
    expect(await boss.findJobs(CATALOG_SYNC_QUEUE)).toEqual([]);
    expect(fake.requests).toEqual([]);
    expect(capture.entries().map((entry) => entry['msg'])).toEqual(
      expect.arrayContaining([
        'catalog.sync-all skipped: nightly syncs are off',
        'destination.sync skipped: nightly syncs are off',
      ]),
    );

    // The button «Обновить каталог» of «Поставщики» syncs all the same.
    const id = await jobs.requestSync(kompasId);
    await waitForState(id!, 'completed');
    expect(fake.requests.length).toBeGreaterThan(0);
    expect((await kompas()).lastSyncOutcome).toBe('ok');
  });

  it('runs the daily job from its queue, on the schedule it writes, while the nightly syncs are on', async () => {
    await db
      .insert(settings)
      .values({ key: 'suppliers.nightlySync', value: true })
      .onConflictDoUpdate({ target: settings.key, set: { value: true } });
    app.get(SettingsService).invalidate();
    serveSyntheticCatalog(fake, SHAPE);

    await app.get(QueueService).enqueue(catalogSyncAllQueue, {});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run src/worker/nightly-supplier-syncs.spec.ts src/hotels/hotel-jobs.spec.ts` и интеграционные `apps/api/test/hotel-sync.int-spec.ts apps/api/test/catalog-jobs.int-spec.ts` (скрипт временного PostgreSQL 16).

Вывод при применении: модульные — `Test Files  2 failed (2)`: `Cannot find module './nightly-supplier-syncs.js'`; `hotel-jobs.spec.ts` — `Tests  2 failed`: карта сайта не получает `sitemap` (`expected [ undefined, undefined, …(2) ] to deeply equal [ true, true, true, true ]`), при выключенной настройке страницы Kompas ставятся (`expected [ 'sync', 'night', 'list', 'pages' ] to deeply equal [ 'sync', 'night', 'list' ]`). Интеграционные — `Test Files  2 failed (2)`, `Tests  3 failed | 11 passed (14)`: `catalog.sync-all` без вывода (`expected null to deeply equal { skipped: 'nightly_syncs_off' }`), нет `sitemapSkipped` (`expected { sitemapPages: 4, …(5) } to match object { sitemapPages: 4, …(5) }`), карта сайта запрошена (`expected 1 to be +0`).

- [ ] **Step 3: Код**

#### Файл `apps/api/src/worker/nightly-supplier-syncs.ts`

```ts
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { SettingsService } from '../settings/settings.service.js';

/** The output of a nightly job of the suppliers that did nothing: the nightly syncs are off. */
export interface NightlySyncsOff {
  skipped: 'nightly_syncs_off';
}

/** Where it writes its line. PinoLogger fits it. */
export interface NightlySyncsLogger {
  info(fields: Record<string, unknown>, message: string): void;
}

/**
 * The nightly jobs that ask the suppliers (stage 10, part 108 — the owner, 2026-12-15: «Выключи
 * ночные синхронизации с поставщиками»): `catalog.sync-all` and `destination.sync` do their work
 * only while `suppliers.nightlySync` is on; off — a line of the log, nothing asked, the job done.
 * Their schedules stay in pg-boss (a schedule taken off APP_SCHEDULES stays in its table): the
 * setting is read when the job runs. `hotel.sync` reads it itself (HotelJobs): its searches at
 * Booking.com go on. A sync of a catalog asked in «Поставщики» (`catalog.sync`) is not one of them.
 */
@Injectable()
export class NightlySupplierSyncs {
  constructor(
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(NightlySupplierSyncs.name) private readonly logger: NightlySyncsLogger,
  ) {}

  /** `work` while the nightly syncs are on, its output the job's; off — nothing but a line. */
  async run<T>(queue: string, work: () => Promise<T>): Promise<T | NightlySyncsOff> {
    if (await this.settings.get('suppliers.nightlySync')) return work();
    this.logger.info({ queue }, `${queue} skipped: nightly syncs are off`);
    return { skipped: 'nightly_syncs_off' };
  }
}
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
  JobRunner,
} from './job-runner.js';
```

Стало:

```ts
  JobRunner,
} from './job-runner.js';
import { NightlySupplierSyncs } from './nightly-supplier-syncs.js';
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
  bookingNight: BookingNight,
  followUpSweep: FollowUpSweep,
): JobHandler[] {
```

Стало:

```ts
  bookingNight: BookingNight,
  followUpSweep: FollowUpSweep,
  nightly: NightlySupplierSyncs,
): JobHandler[] {
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
    jobHandler(catalogSyncAllQueue, async () => {
      await catalog.requestAll();
    }),
```

Стало:

```ts
    // Stage 10, part 108: the nightly jobs that ask the suppliers run while `suppliers.nightlySync`
    // is on (NightlySupplierSyncs); a sync asked in «Поставщики» (`catalog.sync` above) always.
    jobHandler(catalogSyncAllQueue, () =>
      nightly.run(catalogSyncAllQueue.name, () => catalog.requestAll()),
    ),
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
    // The daily sync of the hotels (stage 6, part 5c); its counts are the job's output.
```

Стало:

```ts
    // The daily sync of the hotels (stage 6, part 5c); its counts are the job's output. Kompas is
    // asked only while the nightly syncs are on (stage 10, part 108: HotelJobs).
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
    jobHandler(destinationSyncQueue, (job) => destinations.sync(job.signal)),
```

Стало:

```ts
    jobHandler(destinationSyncQueue, (job) =>
      nightly.run(destinationSyncQueue.name, () => destinations.sync(job.signal)),
    ),
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
        HotelSync,
        HotelJobs,
        KgsRateStart,
```

Стало:

```ts
        HotelSync,
        HotelJobs,
        KgsRateStart,
        // The nightly jobs of the suppliers, while `suppliers.nightlySync` is on (stage 10, part 108).
        NightlySupplierSyncs,
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
            BookingNight,
            FollowUpSweep,
          ],
```

Стало:

```ts
            BookingNight,
            FollowUpSweep,
            NightlySupplierSyncs,
          ],
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
            bookingNight: BookingNight,
            followUpSweep: FollowUpSweep,
          ): JobHandler[] => [
```

Стало:

```ts
            bookingNight: BookingNight,
            followUpSweep: FollowUpSweep,
            nightly: NightlySupplierSyncs,
          ): JobHandler[] => [
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
              bookingNight,
              followUpSweep,
            ),
```

Стало:

```ts
              bookingNight,
              followUpSweep,
              nightly,
            ),
```

#### Правка `apps/api/src/hotels/hotel-sync.ts`

Было:

```ts
  sitemapPages: number;
  sitemapFailed: boolean;
```

Стало:

```ts
  sitemapPages: number;
  sitemapFailed: boolean;
  /** Not asked: the nightly syncs at the suppliers are off (stage 10, part 108). */
  sitemapSkipped: boolean;
```

#### Правка `apps/api/src/hotels/hotel-sync.ts`

Было:

```ts
  async run(signal?: AbortSignal): Promise<HotelSyncResult> {
    const result: HotelSyncResult = {
      sitemapPages: 0,
      sitemapFailed: false,
      hotelsWithoutPage: 0,
      pagesSet: 0,
      pagesAmbiguous: 0,
      matching: { ...NO_MATCH_RUN },
    };
    const kompas = await this.suppliers.findByCode(HOTEL_PAGES_SUPPLIER);
```

Стало:

```ts
  /**
   * `sitemap`: false — the site map of Kompas is not asked (stage 10, part 108: the nightly syncs at
   * the suppliers are off); the matching, of our own tables, runs all the same.
   */
  async run(signal?: AbortSignal, sitemap = true): Promise<HotelSyncResult> {
    const result: HotelSyncResult = {
      sitemapPages: 0,
      sitemapFailed: false,
      sitemapSkipped: !sitemap,
      hotelsWithoutPage: 0,
      pagesSet: 0,
      pagesAmbiguous: 0,
      matching: { ...NO_MATCH_RUN },
    };
    const kompas = sitemap ? await this.suppliers.findByCode(HOTEL_PAGES_SUPPLIER) : undefined;
```

#### Правка `apps/api/src/hotels/hotel-jobs.ts`

Было:

```ts
  /** The sync of the night, then the night's searches of links: `hotels.bookingNightly` of them. */
  async sync(signal?: AbortSignal): Promise<HotelSyncResult> {
    const result = await this.hotelSync.run(signal);
```

Стало:

```ts
  /**
   * The sync of the night, then the night's searches of links: `hotels.bookingNightly` of them.
   * Stage 10, part 108: while `suppliers.nightlySync` is off nothing is asked of Kompas — neither
   * its site map nor the pages of the hotels shown —; the matching (our own tables) and the
   * searches at Booking.com go on.
   */
  async sync(signal?: AbortSignal): Promise<HotelSyncResult> {
    const nightly = await this.settings.get('suppliers.nightlySync');
    if (!nightly) this.logger.info({}, 'hotel.sync of Kompas skipped: nightly syncs are off');
    const result = await this.hotelSync.run(signal, nightly);
```

#### Правка `apps/api/src/hotels/hotel-jobs.ts`

Было:

```ts
    // The pages at Kompas of the hotels shown in 30 days, not read yet (stage 10, part 61).
    await this.hotelLinks.queuePageBackfill(NIGHT_PAGES_LIMIT);
```

Стало:

```ts
    // The pages at Kompas of the hotels shown in 30 days, not read yet (stage 10, part 61): while
    // the nightly syncs are on (part 108).
    if (nightly) await this.hotelLinks.queuePageBackfill(NIGHT_PAGES_LIMIT);
```

#### Правка `apps/api/src/queue/queues.ts`

Было:

```ts
/** Daily: puts a `catalog.sync` job in the queue for every enabled, configured supplier. */
```

Стало:

```ts
/**
 * Daily: puts a `catalog.sync` job in the queue for every enabled, configured supplier — while the
 * nightly syncs at the suppliers are on (`suppliers.nightlySync`, stage 10, part 108: off by
 * default; the job then asks nothing, NightlySupplierSyncs). Its schedule stays either way.
 */
```

#### Правка `apps/api/src/queue/queues.ts`

Было:

```ts
 * at most (the site map is 3 MB, the catalogs some ten thousand rows).
 */
```

Стало:

```ts
 * at most (the site map is 3 MB, the catalogs some ten thousand rows). Stage 10, part 108: Kompas
 * is asked only while `suppliers.nightlySync` is on (HotelJobs).
 */
```

#### Правка `apps/api/src/queue/queues.ts`

Было:

```ts
 * a request at Kompas, one at a time).
 */
```

Стало:

```ts
 * a request at Kompas, one at a time). Stage 10, part 108: only while `suppliers.nightlySync` is on
 * (NightlySupplierSyncs).
 */
```

- [ ] **Step 4: Тесты проходят**

Run: те же файлы; типы `apps/api`; соседние модульные (`src/hotels src/worker src/queue src/catalog`) и интеграционные соседи (`worker-queue.int-spec.ts`, `destination-calendar.int-spec.ts`).

Вывод при применении: модульные два файла — `Tests  5 passed (5)`; интеграционные `hotel-sync`, `catalog-jobs` — `Test Files  2 passed (2)`, `Tests  14 passed (14)`; `tsc` api — без ошибок; модульные `src/hotels src/worker src/queue src/catalog` — `Test Files  27 passed (27)`, `Tests  162 passed (162)`; интеграционные `hotel-sync`, `worker-queue`, `destination-calendar` — `Test Files  3 passed (3)`, `Tests  20 passed (20)`; eslint чисто; prettier переносил одно ожидание в `hotel-sync.int-spec.ts` (`expect(await db.select()…).toEqual([])`) — блок плана исправлен под него.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/worker/nightly-supplier-syncs.ts apps/api/src/worker/nightly-supplier-syncs.spec.ts apps/api/src/worker/worker.module.ts apps/api/src/hotels/hotel-jobs.ts apps/api/src/hotels/hotel-jobs.spec.ts apps/api/src/hotels/hotel-sync.ts apps/api/src/queue/queues.ts apps/api/test/hotel-sync.int-spec.ts apps/api/test/catalog-jobs.int-spec.ts
git commit -m "feat: the nightly jobs ask the suppliers nothing while «Ночные обновления у поставщиков» is off; the button of a catalog works (stage 10, part 108)"
```

---

### Task 3: «Каталог поставщика устарел» не поднимается, пока ночные обновления выключены

**Files:**
- Modify: `apps/api/src/system/system-readings.ts`
- Tests: `apps/api/test/system-readings.int-spec.ts`

- [ ] **Step 1: Тесты**

Прежние проверки каталогов — с включённой настройкой; новая — выключена: `staleCatalogs` 0, отказ в доступе (`authErrors`) считается как был.

#### Правка `apps/api/test/system-readings.int-spec.ts`

Было:

```ts
  const readings = (options: Partial<SystemWatchOptions> = {}, lost?: number) =>
    new SystemReadings(
      db,
      settingsStub({ 'ai.dailyBudgetUsd': 5 }),
```

Стало:

```ts
  const readings = (options: Partial<SystemWatchOptions> = {}, lost?: number, nightly = true) =>
    new SystemReadings(
      db,
      // Stage 10, part 108: the catalogs are watched while the nightly syncs are on.
      settingsStub({ 'ai.dailyBudgetUsd': 5, 'suppliers.nightlySync': nightly }),
```

#### Правка `apps/api/test/system-readings.int-spec.ts`

Было:

```ts
  it('watches only what is configured here: no WAHA, no supplier, no disk, no status, no domain', async () => {
```

Стало:

```ts
  it('calls no catalog stale while the nightly syncs at the suppliers are off (stage 10, part 108)', async () => {
    const read = await readings({}, undefined, false).read(NOW);

    expect(read.suppliers).toEqual({
      authErrors: 2,
      authSupplier: 'kompas',
      staleCatalogs: 0,
      staleSupplier: null,
    });
  });

  it('watches only what is configured here: no WAHA, no supplier, no disk, no status, no domain', async () => {
```

- [ ] **Step 2: Тест падает**

Run: `apps/api/test/system-readings.int-spec.ts` (скрипт временного PostgreSQL 16).

Вывод при применении: `Test Files  1 failed (1)`, `Tests  1 failed | 10 passed (11)`: `expected { authErrors: 2, …(3) } to deeply equal { authErrors: 2, …(3) }` (каталог `crystalbay` назван устаревшим — `staleCatalogs: 1`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/system/system-readings.ts`

Было:

```ts
    const configured = [...this.options.suppliers];
    const watched =
      configured.length === 0
        ? sql`false`
```

Стало:

```ts
    const configured = [...this.options.suppliers];
    // Stage 10, part 108: while the nightly syncs at the suppliers are off no catalog is synced at
    // night, and none is called stale (`catalog_stale`).
    const nightly = await this.settings.get('suppliers.nightlySync');
    const watched =
      configured.length === 0 || !nightly
        ? sql`false`
```

- [ ] **Step 4: Тест проходит**

Run: тот же файл; `system-watch.int-spec.ts`, `system-watch-job.int-spec.ts`; модульные `src/system`; типы `apps/api`.

Вывод при применении: `system-readings`, `system-watch`, `system-watch-job` — `Test Files  3 passed (3)`, `Tests  18 passed (18)`; модульные `src/system` — `Test Files  2 passed (2)`, `Tests  23 passed (23)`; `tsc` api — без ошибок; eslint и prettier — чисто.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/system/system-readings.ts apps/api/test/system-readings.int-spec.ts
git commit -m "feat: no alert «Каталог поставщика устарел» while the nightly syncs at the suppliers are off (stage 10, part 108)"
```

---

### Task 4: «Запросы к Booking.com» — сервер не обращается к Booking.com, пока выключено

Дополнение владельца к части (через координатора, 2026-12-15): «К букингу тоже все выключи».

**Files:**
- Create: `apps/api/src/hotels/booking-requests.ts`, `apps/api/src/hotels/booking-requests.spec.ts`
- Modify: `packages/contracts/src/settings.ts`, `apps/api/src/hotels/hotel-links.ts`, `apps/api/src/hotels/hotel-link-search.ts`, `apps/api/src/priority-hotels/booking-link-hotels.ts`, `apps/api/src/priority-hotels/booking-night.ts`, `apps/api/src/priority-hotels/booking-photo-start.ts`, `apps/api/src/priority-hotels/booking-photo-reading.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/i18n/ru-priority-hotels.ts`
- Tests: `packages/contracts/src/settings.spec.ts`, `apps/admin/src/pages/settings-page.spec.tsx`, `apps/admin/src/pages/ai-hotel-photos.spec.tsx`, `apps/api/src/priority-hotels/booking-night.spec.ts`, `apps/api/src/priority-hotels/booking-photo-start.spec.ts`, `apps/api/test/hotel-links.int-spec.ts`, `apps/api/test/booking-link-hotels.int-spec.ts`, `apps/api/test/priority-hotel-photos-api.int-spec.ts`

- [ ] **Step 1: Тесты**

Настройка по умолчанию выключена, переключатель в «Отелях»; `bookingOn` — свой переключатель действует только под общим. Ночь фото: при выключенных запросах браузер не открывается, строка журнала, папка проверяется; запуск worker ничего не ставит. Ссылки и сведения: ни поиска, ни чтения, ни задания `hotel.link`, модель не спрашивается, отель получает страницу Kompas или сохранённую ссылку Booking. Кнопки «Прочитать сейчас» и «Найти ссылки Booking» — `off`, блок чтения — «выключено», поиск ссылок — «остановлен: off»; заданий нет. Прежние тесты этих служб — с включёнными запросами (как было до части).

#### Файл `apps/api/src/hotels/booking-requests.spec.ts`

```ts
import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { type BookingSetting, bookingOn } from './booking-requests.js';

/** The settings of a test: these values. */
const readOf =
  (values: Record<BookingSetting, boolean>) =>
  (key: BookingSetting): Promise<boolean> =>
    Promise.resolve(values[key]);

/*
 * «Запросы к Booking.com» (stage 10, part 108 — the owner, 2026-12-15: «К букингу тоже все
 * выключи»): the switch over every request of the server that reaches Booking.com.
 */
describe('the requests to Booking.com', () => {
  it('are off by default, the switches under them on as before', () => {
    expect(SETTINGS['hotels.bookingRequests'].default).toBe(false);
    expect(SETTINGS['hotels.bookingLinks'].default).toBe(true);
    expect(SETTINGS['hotels.bookingPhotos'].default).toBe(true);
  });

  it('let a switch of Booking.com work only while both are on', async () => {
    const all = { 'hotels.bookingLinks': true, 'hotels.bookingPhotos': true };
    expect(
      await bookingOn(readOf({ ...all, 'hotels.bookingRequests': true }), 'hotels.bookingLinks'),
    ).toBe(true);
    expect(
      await bookingOn(readOf({ ...all, 'hotels.bookingRequests': false }), 'hotels.bookingLinks'),
    ).toBe(false);
    expect(
      await bookingOn(readOf({ ...all, 'hotels.bookingRequests': false }), 'hotels.bookingPhotos'),
    ).toBe(false);
    expect(
      await bookingOn(
        readOf({ ...all, 'hotels.bookingPhotos': false, 'hotels.bookingRequests': true }),
        'hotels.bookingPhotos',
      ),
    ).toBe(false);
  });
});
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'hotels.kompasPages': true,
      'hotels.bookingLinks': true,
```

Стало:

```ts
      'hotels.kompasPages': true,
      // Stage 10, part 108: no request of the server to Booking.com (the owner, 2026-12-15).
      'hotels.bookingRequests': false,
      'hotels.bookingLinks': true,
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'hotels.kompasPages': { kind: 'switch' },
      'hotels.bookingLinks': { kind: 'switch' },
```

Стало:

```ts
      'hotels.kompasPages': { kind: 'switch' },
      'hotels.bookingRequests': { kind: 'switch' },
      'hotels.bookingLinks': { kind: 'switch' },
```

#### Правка `apps/admin/src/pages/settings-page.spec.tsx`

Было:

```tsx
  it('opens the group of the address, and an old link to a group of the AI on «Настройки AI»', async () => {
```

Стало:

```tsx
  it('shows «Запросы к Booking.com» first in «Отели», off, with what stops (stage 10, part 108)', async () => {
    signedInAdmin();
    renderApp('/settings/hotels');
    const label = 'Запросы к Booking.com: фото, ссылки и сведения об отелях';
    const row = await waitFor(() => settingRow('Отели', label));
    expect(within(row).getByRole('switch', { name: label })).not.toBeChecked();
    expect(
      within(row).getByText(/Уже найденные ссылки, рейтинги, сведения и фото остаются/),
    ).toBeInTheDocument();
    const rows = within(screen.getByRole('table', { name: 'Отели' })).getAllByRole('row');
    expect(rows[1]).toBe(row);
  });

  it('opens the group of the address, and an old link to a group of the AI on «Настройки AI»', async () => {
```

#### Правка `apps/admin/src/pages/ai-hotel-photos.spec.tsx`

Было:

```tsx
        'Поиск ссылок выключен в настройках (Отели → «Искать ссылки на Booking.com») или дневной предел поисков — 0.',
```

Стало:

```tsx
        'Поиск ссылок выключен в настройках (Отели → «Запросы к Booking.com» или «Искать ссылки на Booking.com») или дневной предел поисков — 0.',
```

#### Правка `apps/api/src/priority-hotels/booking-night.spec.ts`

Было:

```ts
  /** The reading is switched off by an administrator after this many openings. */
  switchOffAfterOpens?: number;
}) {
```

Стало:

```ts
  /** The reading is switched off by an administrator after this many openings. */
  switchOffAfterOpens?: number;
  /** «Запросы к Booking.com» (stage 10, part 108); on unless said. */
  requests?: boolean;
}) {
```

#### Правка `apps/api/src/priority-hotels/booking-night.spec.ts`

Было:

```ts
      current: () => at(() => state.on),
```

Стало:

```ts
      current: (key: string) =>
        at(() => (key === 'hotels.bookingRequests' ? (options.requests ?? true) : state.on)),
```

#### Правка `apps/api/src/priority-hotels/booking-night.spec.ts`

Было:

```ts
  it('raises the alert of the folder at its share, full at its limit, and closes it below', async () => {
```

Стало:

```ts
  it('opens nothing while «Запросы к Booking.com» is off: one line, the folder watched (stage 10, part 108)', async () => {
    const run = setUp({
      pages: pagesOf(DUBAI),
      requests: false,
      folder: { usedBytes: 1000, limitBytes: 1000, alert: true },
    });

    expect(await run.night.run()).toEqual({ outcome: 'requests_off' });
    expect(run.opened).toEqual([]);
    expect(run.recorded).toEqual([]);
    expect(run.state.swept).toBe(0);
    expect(run.lines).toEqual(['booking.photos skipped: booking requests are off']);
    expect(run.alerts.get('hotel_photos_folder')).toEqual({ code: 'full', value: 100 });
  });

  it('raises the alert of the folder at its share, full at its limit, and closes it below', async () => {
```

#### Правка `apps/api/src/priority-hotels/booking-photo-start.spec.ts`

Было:

```ts
  /** Stage 10, part 78: the hotels of the list due for a reading now. */
  waitingHotels?: number;
}) {
```

Стало:

```ts
  /** Stage 10, part 78: the hotels of the list due for a reading now. */
  waitingHotels?: number;
  /** «Запросы к Booking.com» (stage 10, part 108); on unless said. */
  requests?: boolean;
}) {
```

#### Правка `apps/api/src/priority-hotels/booking-photo-start.spec.ts`

Было:

```ts
    { current: () => Promise.resolve(options.enabled ?? true) } as never,
```

Стало:

```ts
    {
      current: (key: string) =>
        Promise.resolve(
          key === 'hotels.bookingRequests' ? (options.requests ?? true) : (options.enabled ?? true),
        ),
    } as never,
```

#### Правка `apps/api/src/priority-hotels/booking-photo-start.spec.ts`

Было:

```ts
describe('the first reading of Booking.com at the start of the worker', () => {
```

Стало:

```ts
describe('the first reading of Booking.com at the start of the worker', () => {
  it('puts nothing in the queue while «Запросы к Booking.com» is off (stage 10, part 108)', async () => {
    const { start, sent, searches } = started({ requests: false, waitingHotels: 5 });

    expect(await start.firstPass()).toBe('skipped');
    expect(await start.linksPass()).toBe('skipped');
    expect(sent).toEqual([]);
    expect(searches()).toBe(0);
  });

```

#### Правка `apps/api/test/hotel-links.int-spec.ts`

Было:

```ts
    settings = {
      'hotels.bookingLinks': true,
```

Стало:

```ts
    settings = {
      // Stage 10, part 108: the requests to Booking.com on, as before it; a test of its own.
      'hotels.bookingRequests': true,
      'hotels.bookingLinks': true,
```

#### Правка `apps/api/test/hotel-links.int-spec.ts`

Было:

```ts
  it('searches for the hotels of the list only while the day’s AI spend is under half the budget; a hotel shown to a customer — to the whole budget (stage 10, part 76)', async () => {
```

Стало:

```ts
  it('asks Booking.com nothing while «Запросы к Booking.com» is off: no search, no read, no job; what is kept is given (stage 10, part 108)', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    queued = [];
    settings['hotels.bookingRequests'] = false;

    // The links of the results: the page at Kompas, no search put in the queue, nothing to wait for.
    const found = await links().linksFor([kompas], { ensure: true });
    expect(found.get(kompas.id)!.hotel).toBe(
      'https://kompastour.com/kg/rus/country/turkey/antalya/sunny_bay_resort/',
    );
    expect(queued).toEqual([]);
    expect(await links().pendingSearches([kompas])).toEqual([]);
    expect(await links().queueBackfill(10)).toBe(0);
    expect(await links().factsToRead([kompas])).toEqual([]);
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'off' });
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'off' });
    expect(model.requests).toHaveLength(0);
    expect((await row('9001'))?.status).toBe('pending');

    // A page found before: given as it is; its facts are not read anew.
    await withPage();
    expect((await links().linksFor([kompas], { ensure: true })).get(kompas.id)!.hotel).toBe(PAGE);
    expect(await links().factsToRead([kompas])).toEqual([]);
    expect(queued).toEqual([]);
    expect(model.requests).toHaveLength(0);
  });

  it('searches for the hotels of the list only while the day’s AI spend is under half the budget; a hotel shown to a customer — to the whole budget (stage 10, part 76)', async () => {
```

#### Правка `apps/api/test/booking-link-hotels.int-spec.ts`

Было:

```ts
    values = {
      'hotels.bookingPhotoCountries': { countries: 'Атлантида' },
    };
```

Стало:

```ts
    values = {
      'hotels.bookingPhotoCountries': { countries: 'Атлантида' },
      // Stage 10, part 108: the requests to Booking.com on, as before it.
      'hotels.bookingRequests': true,
    };
```

#### Правка `apps/api/test/booking-link-hotels.int-spec.ts`

Было:

```ts
    values = { 'hotels.bookingPhotoCountries': { countries: 'Лемурия' } };
```

Стало:

```ts
    values = {
      'hotels.bookingPhotoCountries': { countries: 'Лемурия' },
      'hotels.bookingRequests': true,
    };
```

#### Правка `apps/api/test/priority-hotel-photos-api.int-spec.ts`

Было:

```ts
    hotelId = hotel!.id;
  });
```

Стало:

```ts
    hotelId = hotel!.id;
    // Stage 10, part 108: the requests to Booking.com on, as before it; a test of its own.
    await db.insert(settings).values({ key: 'hotels.bookingRequests', value: true });
  });
```

#### Правка `apps/api/test/priority-hotel-photos-api.int-spec.ts`

Было:

```ts
  it('searches the pages at Booking.com of the hotels of the list at an administrator’s word, the reading an hour later; the numbers in the reading (stage 10, part 76)', async () => {
```

Стало:

```ts
  it('asks Booking.com nothing at an administrator’s word while «Запросы к Booking.com» is off (stage 10, part 108)', async () => {
    await db
      .update(settings)
      .set({ value: false })
      .where(eq(settings.key, 'hotels.bookingRequests'));
    await db.execute(sql`DELETE FROM pgboss.job WHERE name IN ('booking.photos', 'hotel.link')`);
    try {
      const run = await call('POST', '/hotel-photos/reading/run', { as: admin });
      expect(HotelPhotoReadingRunSchema.parse(run.json())).toEqual({ status: 'off' });
      const links = await call('POST', '/hotel-photos/reading/links', { as: admin });
      expect(HotelPhotoLinksRunSchema.parse(links.json())).toMatchObject({
        status: 'off',
        queued: 0,
        reading: null,
      });
      const reading = HotelPhotoReadingSchema.parse(
        (await call('GET', '/hotel-photos/reading', { as: admin })).json(),
      );
      expect(reading.enabled).toBe(false);
      expect(reading.linkSearch!.stopped).toBe('off');
      const jobs = await db.execute<{ count: number }>(
        sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name IN ('booking.photos', 'hotel.link')`,
      );
      expect(jobs.rows[0]!.count).toBe(0);
    } finally {
      await db
        .update(settings)
        .set({ value: true })
        .where(eq(settings.key, 'hotels.bookingRequests'));
    }
  });

  it('searches the pages at Booking.com of the hotels of the list at an administrator’s word, the reading an hour later; the numbers in the reading (stage 10, part 76)', async () => {
```

- [ ] **Step 2: Тесты падают**

Run: модульные `src/hotels/booking-requests.spec.ts src/priority-hotels/booking-night.spec.ts src/priority-hotels/booking-photo-start.spec.ts`, контракты `src/settings.spec.ts`, админка `src/pages/settings-page.spec.tsx src/pages/ai-hotel-photos.spec.tsx`; интеграционные `hotel-links`, `booking-link-hotels`, `priority-hotel-photos-api`.

Вывод при применении: модульные — `Tests  2 failed | 22 passed (24)` и `Cannot find module './booking-requests.js'`: ночь открывает страницы (`expected { outcome: 'done', …(9) } to deeply equal { outcome: 'requests_off' }`), запуск ставит чтение (`expected 'queued' to be 'skipped'`); контракты — `Tests  2 failed | 157 passed (159)`; админка — `Tests  2 failed | 25 passed (27)` (нет строки «Запросы к Booking.com…», нет нового текста отказа); интеграционные — `Test Files  2 failed | 1 passed (3)`, `Tests  2 failed | 33 passed (35)`: поиск ставится в очередь (`expected [ { queue: 'hotel.link', …(2) } ] to deeply equal []`), «Прочитать сейчас» ставит чтение (`expected { status: 'queued' } to deeply equal { status: 'off' }`).

- [ ] **Step 3: Код**

#### Файл `apps/api/src/hotels/booking-requests.ts`

```ts
/*
 * «Запросы к Booking.com» (stage 10, part 108 — the owner, 2026-12-15: «К букингу тоже все
 * выключи»): `hotels.bookingRequests` is the switch over every request of the server that reaches
 * Booking.com — the web searches of OpenAI limited to the site (the page of a hotel, the facts of its
 * page: HotelLinkSearch, the jobs `hotel.link` put by HotelLinks and BookingLinkHotels), the browser
 * of the night and the photos it fetches from Booking's storage (BookingNight, BookingPhotoStart,
 * «Прочитать сейчас»). A switch of its own (`hotels.bookingLinks`, `hotels.bookingPhotos`) works only
 * under it. What is kept — the links, the ratings, the facts, the photos — is read as before; the
 * links in the texts for the customer are no request.
 */

/** The switches of Booking.com that work under «Запросы к Booking.com». */
export type BookingSwitch = 'hotels.bookingLinks' | 'hotels.bookingPhotos';
export type BookingSetting = BookingSwitch | 'hotels.bookingRequests';

/**
 * Whether `key` is on and the requests to Booking.com are. `read` — `get` or `current` of the
 * settings, as the caller reads its own switch.
 */
export async function bookingOn(
  read: (key: BookingSetting) => Promise<boolean>,
  key: BookingSwitch,
): Promise<boolean> {
  const [own, requests] = await Promise.all([read(key), read('hotels.bookingRequests')]);
  return own && requests;
}
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  /** The description of a hotel is read from its page at kompastour.com (also for Crystal Bay). */
  'hotels.kompasPages': switchSetting('hotels', true),
```

Стало:

```ts
  /**
   * «Запросы к Booking.com»: the switch over every request of the server to Booking.com (stage 10,
   * part 108 — the owner, 2026-12-15: «К букингу тоже все выключи»): the searches and the facts of the pages
   * (`hotels.bookingLinks`), the reading of the pages and their photos (`hotels.bookingPhotos`) work
   * only while it is on. Off by default; what is kept is used as before (booking-requests.ts).
   */
  'hotels.bookingRequests': switchSetting('hotels', false),
  /** The description of a hotel is read from its page at kompastour.com (also for Crystal Bay). */
  'hotels.kompasPages': switchSetting('hotels', true),
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      hotels: {
        kompasPages: {
```

Стало:

```ts
      hotels: {
        // Stage 10, part 108: over every request of the server to Booking.com.
        bookingRequests: {
          label: 'Запросы к Booking.com: фото, ссылки и сведения об отелях',
          hint: 'Главный выключатель всех обращений сервера к Booking.com. Включено — работают «Искать ссылки на Booking.com» и «Фото отелей с Booking.com» ниже: поиск страниц отелей на Booking.com веб-поиском OpenAI, чтение сведений об отеле с его страницы для ответов AI, чтение страниц и фото «Отелей турфирмы» ночью и при запуске сервера, кнопки «Прочитать сейчас» и «Найти ссылки Booking». Выключено — сервер к Booking.com не обращается: новые ссылки, рейтинги, сведения и фото не появляются, кнопки отвечают, что запросы выключены. Уже найденные ссылки, рейтинги, сведения и фото остаются: AI и менеджеры пользуются ими, ссылки идут клиентам; у отеля без ссылки — страница на Kompas. Ссылку можно задать вручную в окне тура. Поиск ответа на вопрос клиента в интернете (не на Booking.com) этим выключателем не выключается.',
        },
        kompasPages: {
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
 Менеджер может задать или очистить ссылку в карточке тура.',
```

Стало:

```ts
 Менеджер может задать или очистить ссылку в карточке тура. Работает, только пока включены «Запросы к Booking.com».',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
 Выключено — не читает, сохранённые фото остаются.',
```

Стало:

```ts
 Выключено — не читает, сохранённые фото остаются. Работает, только пока включены «Запросы к Booking.com».',
```

#### Правка `apps/admin/src/i18n/ru-priority-hotels.ts`

Было:

```ts
    off: 'Выключено (Настройки → Отели)',
```

Стало:

```ts
    off: 'Выключено (Настройки → Отели: «Запросы к Booking.com» или «Фото отелей с Booking.com»)',
```

#### Правка `apps/admin/src/i18n/ru-priority-hotels.ts`

Было:

```ts
        off: 'остановлен: поиск ссылок выключен в настройках или дневной предел — 0',
```

Стало:

```ts
        off: 'остановлен: запросы к Booking.com или поиск ссылок выключены в настройках, или дневной предел — 0',
```

#### Правка `apps/admin/src/i18n/ru-priority-hotels.ts`

Было:

```ts
      off: 'Чтение выключено в настройках — сначала включите его.',
```

Стало:

```ts
      off: 'Запросы к Booking.com или чтение фото выключены в настройках (Отели) — сначала включите их.',
```

#### Правка `apps/admin/src/i18n/ru-priority-hotels.ts`

Было:

```ts
      off: 'Поиск ссылок выключен в настройках (Отели → «Искать ссылки на Booking.com») или дневной предел поисков — 0.',
```

Стало:

```ts
      off: 'Поиск ссылок выключен в настройках (Отели → «Запросы к Booking.com» или «Искать ссылки на Booking.com») или дневной предел поисков — 0.',
```

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
import { BadBookingUrlError, normalizeBookingUrl } from './booking-url.js';
```

Стало:

```ts
import { bookingOn } from './booking-requests.js';
import { BadBookingUrlError, normalizeBookingUrl } from './booking-url.js';
```

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
    @InjectPinoLogger(HotelLinks.name) private readonly logger: HotelLinksLogger,
  ) {}
```

Стало:

```ts
    @InjectPinoLogger(HotelLinks.name) private readonly logger: HotelLinksLogger,
  ) {}

  /** `hotels.bookingLinks`, under «Запросы к Booking.com» (stage 10, part 108). */
  #linksOn(): Promise<boolean> {
    return bookingOn((key) => this.settings.get(key), 'hotels.bookingLinks');
  }
```

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
  async pendingSearches(offers: readonly StoredOffer[]): Promise<HotelLinkJob[]> {
    if (offers.length === 0 || !(await this.settings.get('hotels.bookingLinks'))) return [];
```

Стало:

```ts
  async pendingSearches(offers: readonly StoredOffer[]): Promise<HotelLinkJob[]> {
    if (offers.length === 0 || !(await this.#linksOn())) return [];
```

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
    if (limit <= 0 || !(await this.settings.get('hotels.bookingLinks'))) return 0;
```

Стало:

```ts
    if (limit <= 0 || !(await this.#linksOn())) return 0;
```

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
    now: Date = new Date(),
  ): Promise<HotelLinkJob[]> {
    if (offers.length === 0 || !(await this.settings.get('hotels.bookingLinks'))) return [];
```

Стало:

```ts
    now: Date = new Date(),
  ): Promise<HotelLinkJob[]> {
    if (offers.length === 0 || !(await this.#linksOn())) return [];
```

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
    if (!(await this.settings.get('hotels.bookingLinks'))) return;
```

Стало:

```ts
    if (!(await this.#linksOn())) return;
```

#### Правка `apps/api/src/hotels/hotel-link-search.ts`

Было:

```ts
import { countryCodeOf } from './booking-url.js';
```

Стало:

```ts
import { bookingOn } from './booking-requests.js';
import { countryCodeOf } from './booking-url.js';
```

#### Правка `apps/api/src/hotels/hotel-link-search.ts`

Было:

```ts
        'hotel link search',
      );
      return { outcome };
    };
    if (!(await this.settings.get('hotels.bookingLinks'))) return done('off');
```

Стало:

```ts
        'hotel link search',
      );
      return { outcome };
    };
    // Stage 10, part 108: and «Запросы к Booking.com».
    if (!(await this.#linksOn())) return done('off');
```

#### Правка `apps/api/src/hotels/hotel-link-search.ts`

Было:

```ts
        'hotel facts read',
      );
      return { outcome };
    };
    if (!(await this.settings.get('hotels.bookingLinks'))) return done('off');
```

Стало:

```ts
        'hotel facts read',
      );
      return { outcome };
    };
    if (!(await this.#linksOn())) return done('off');
```

#### Правка `apps/api/src/hotels/hotel-link-search.ts`

Было:

```ts
  /** The passes running in this process, by `hotelJobKey`: a hotel is searched once at a time. */
```

Стало:

```ts
  /**
   * `hotels.bookingLinks`, under «Запросы к Booking.com» (stage 10, part 108): the searches of the
   * pages and the reads of their facts, both at Booking.com. The question in the web (askWeb) is
   * not a request to Booking.com: `hotels.bookingLinks` alone, as before.
   */
  #linksOn(): Promise<boolean> {
    return bookingOn((key) => this.settings.get(key), 'hotels.bookingLinks');
  }

  /** The passes running in this process, by `hotelJobKey`: a hotel is searched once at a time. */
```

#### Правка `apps/api/src/priority-hotels/booking-link-hotels.ts`

Было:

```ts
import { HOTEL_PAGES_SUPPLIER, HotelMatches } from '../hotels/hotel-matches.js';
```

Стало:

```ts
import { bookingOn } from '../hotels/booking-requests.js';
import { HOTEL_PAGES_SUPPLIER, HotelMatches } from '../hotels/hotel-matches.js';
```

#### Правка `apps/api/src/priority-hotels/booking-link-hotels.ts`

Было:

```ts
    @InjectPinoLogger(BookingLinkHotels.name) private readonly logger: BookingLinkHotelsLogger,
  ) {}
```

Стало:

```ts
    @InjectPinoLogger(BookingLinkHotels.name) private readonly logger: BookingLinkHotelsLogger,
  ) {}

  /** A switch of Booking.com, under «Запросы к Booking.com» (stage 10, part 108); `current` — as stored now. */
  #on(key: 'hotels.bookingLinks' | 'hotels.bookingPhotos', current = false): Promise<boolean> {
    return bookingOn((one) => (current ? this.settings.current(one) : this.settings.get(one)), key);
  }
```

#### Правка `apps/api/src/priority-hotels/booking-link-hotels.ts`

Было:

```ts
    if (limit <= 0 || !(await this.settings.get('hotels.bookingLinks'))) {
```

Стало:

```ts
    if (limit <= 0 || !(await this.#on('hotels.bookingLinks'))) {
```

#### Правка `apps/api/src/priority-hotels/booking-link-hotels.ts`

Было:

```ts
      this.settings.current('hotels.bookingLinks'),
```

Стало:

```ts
      this.#on('hotels.bookingLinks', true),
```

#### Правка `apps/api/src/priority-hotels/booking-link-hotels.ts`

Было:

```ts
    if (!(await this.settings.current('hotels.bookingPhotos'))) {
```

Стало:

```ts
    if (!(await this.#on('hotels.bookingPhotos', true))) {
```

#### Правка `apps/api/src/priority-hotels/booking-photo-start.ts`

Было:

```ts
import { SettingsService } from '../settings/settings.service.js';
import { BookingLinkHotels } from './booking-link-hotels.js';
```

Стало:

```ts
import { bookingOn } from '../hotels/booking-requests.js';
import { SettingsService } from '../settings/settings.service.js';
import { BookingLinkHotels } from './booking-link-hotels.js';
```

#### Правка `apps/api/src/priority-hotels/booking-photo-start.ts`

Было:

```ts
    @InjectPinoLogger(BookingPhotoStart.name) private readonly logger: PinoLogger,
  ) {}
```

Стало:

```ts
    @InjectPinoLogger(BookingPhotoStart.name) private readonly logger: PinoLogger,
  ) {}

  /** The reading on, under «Запросы к Booking.com» (stage 10, part 108), as stored now. */
  #readingOn(): Promise<boolean> {
    return bookingOn((key) => this.settings.current(key), 'hotels.bookingPhotos');
  }
```

#### Правка `apps/api/src/priority-hotels/booking-photo-start.ts`

Было:

```ts
  async linksPass(): Promise<BookingLinksStartOutcome> {
    if (!(await this.settings.current('hotels.bookingPhotos'))) return 'skipped';
```

Стало:

```ts
  async linksPass(): Promise<BookingLinksStartOutcome> {
    if (!(await this.#readingOn())) return 'skipped';
```

#### Правка `apps/api/src/priority-hotels/booking-photo-start.ts`

Было:

```ts
  async firstPass(): Promise<BookingStartOutcome> {
    if (!(await this.settings.current('hotels.bookingPhotos'))) return 'skipped';
```

Стало:

```ts
  async firstPass(): Promise<BookingStartOutcome> {
    if (!(await this.#readingOn())) return 'skipped';
```

#### Правка `apps/api/src/priority-hotels/booking-night.ts`

Было:

```ts
import type { BookingPhotoKind } from '../hotels/booking-photo-kinds.js';
```

Стало:

```ts
import type { BookingPhotoKind } from '../hotels/booking-photo-kinds.js';
import { bookingOn } from '../hotels/booking-requests.js';
```

#### Правка `apps/api/src/priority-hotels/booking-night.ts`

Было:

```ts
  | { outcome: 'no_browser_configured' }
  | { outcome: 'off' }
```

Стало:

```ts
  | { outcome: 'no_browser_configured' }
  | { outcome: 'off' }
  // Stage 10, part 108: «Запросы к Booking.com» off.
  | { outcome: 'requests_off' }
```

#### Правка `apps/api/src/priority-hotels/booking-night.ts`

Было:

```ts
  async run(signal?: AbortSignal): Promise<BookingNightOutcome> {
    if (this.connect === null) {
```

Стало:

```ts
  async run(signal?: AbortSignal): Promise<BookingNightOutcome> {
    // Stage 10, part 108: no request to Booking.com at all — no browser, no photo; the folder of
    // the photos kept is watched all the same.
    if (!(await this.settings.current('hotels.bookingRequests'))) {
      await this.#watchFolder(this.options.now());
      this.logger.info({}, 'booking.photos skipped: booking requests are off');
      return { outcome: 'requests_off' };
    }
    if (this.connect === null) {
```

#### Правка `apps/api/src/priority-hotels/booking-night.ts`

Было:

```ts
      if (index > 0 && !(await this.settings.current('hotels.bookingPhotos'))) {
```

Стало:

```ts
      if (
        index > 0 &&
        !(await bookingOn((key) => this.settings.current(key), 'hotels.bookingPhotos'))
      ) {
```

#### Правка `apps/api/src/priority-hotels/booking-photo-reading.ts`

Было:

```ts
import { linkSearchLimited } from '../hotels/hotel-link-search.js';
```

Стало:

```ts
import { bookingOn } from '../hotels/booking-requests.js';
import { linkSearchLimited } from '../hotels/hotel-link-search.js';
```

#### Правка `apps/api/src/priority-hotels/booking-photo-reading.ts`

Было:

```ts
    @Inject(BookingLinkHotels) private readonly links: Pick<BookingLinkHotels, 'run'>,
  ) {}
```

Стало:

```ts
    @Inject(BookingLinkHotels) private readonly links: Pick<BookingLinkHotels, 'run'>,
  ) {}

  /** A switch of Booking.com as stored now, under «Запросы к Booking.com» (stage 10, part 108). */
  #on(key: 'hotels.bookingLinks' | 'hotels.bookingPhotos'): Promise<boolean> {
    return bookingOn((one) => this.settings.current(one), key);
  }
```

#### Правка `apps/api/src/priority-hotels/booking-photo-reading.ts`

Было:

```ts
      this.settings.current('hotels.bookingLinks'),
```

Стало:

```ts
      this.#on('hotels.bookingLinks'),
```

#### Правка `apps/api/src/priority-hotels/booking-photo-reading.ts`

Было:

```ts
    if (!(await this.settings.current('hotels.bookingPhotos'))) return { status: 'off' };
```

Стало:

```ts
    if (!(await this.#on('hotels.bookingPhotos'))) return { status: 'off' };
```

#### Правка `apps/api/src/priority-hotels/booking-photo-reading.ts`

Было:

```ts
        this.settings.current('hotels.bookingPhotos'),
```

Стало:

```ts
        this.#on('hotels.bookingPhotos'),
```

- [ ] **Step 4: Тесты проходят**

Run: те же файлы; типы трёх пакетов; соседние модульные (`src/hotels src/priority-hotels src/ai`), админка (`src/pages src/priority-hotels src/settings`), контракты целиком; интеграционные соседи (`booking-photos`, `hotel-links-api`, `ai-turn`, `ai-turn-lead`, `lead-deal-links`).

Вывод при применении: `tsc` api сначала — `'reading.linkSearch' is possibly 'null'` в новом тесте `priority-hotel-photos-api` → `reading.linkSearch!` (в плане так же); затем `tsc` трёх пакетов — без ошибок. Модульные три файла — `Tests  26 passed (26)`; контракты целиком — `Test Files  44 passed (44)`, `Tests  538 passed (538)`; админка два файла — `Tests  27 passed (27)`; интеграционные `hotel-links`, `booking-link-hotels`, `priority-hotel-photos-api` — `Test Files  3 passed (3)`, `Tests  35 passed (35)`. Соседи: модульные `src/hotels src/priority-hotels src/ai` — `Test Files  183 passed (183)`, `Tests  1463 passed (1463)`; админка `src/pages src/priority-hotels src/settings` — `Test Files  70 passed (70)`, `Tests  677 passed (677)`; интеграционные `booking-photos`, `hotel-links-api`, `ai-turn`, `ai-turn-lead`, `lead-deal-links` — `Test Files  5 passed (5)`, `Tests  65 passed (65)`. prettier сжал два места в строку (`#on` в `booking-link-hotels.ts`, подмена настроек в `booking-photo-start.spec.ts`) — блоки плана исправлены; сверка плана с файлами показала, что правки задачи 4 в `settings.spec.ts` и `settings-page.spec.tsx` разрывали блоки задачи 1 — их места вставки перенесены (после `'hotels.kompasPages'`, перед тестом «opens the group of the address»), в плане и в файлах одинаково; сверка — 0 расхождений.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/hotels/booking-requests.ts apps/api/src/hotels/booking-requests.spec.ts packages/contracts/src/settings.ts packages/contracts/src/settings.spec.ts apps/api/src/hotels/hotel-links.ts apps/api/src/hotels/hotel-link-search.ts apps/api/src/priority-hotels/booking-link-hotels.ts apps/api/src/priority-hotels/booking-night.ts apps/api/src/priority-hotels/booking-photo-start.ts apps/api/src/priority-hotels/booking-photo-reading.ts apps/admin/src/i18n/ru.ts apps/admin/src/i18n/ru-priority-hotels.ts apps/admin/src/pages/settings-page.spec.tsx apps/admin/src/pages/ai-hotel-photos.spec.tsx apps/api/src/priority-hotels/booking-night.spec.ts apps/api/src/priority-hotels/booking-photo-start.spec.ts apps/api/test/hotel-links.int-spec.ts apps/api/test/booking-link-hotels.int-spec.ts apps/api/test/priority-hotel-photos-api.int-spec.ts
git commit -m "feat: «Запросы к Booking.com», off by default — no search, read, page or photo of Booking.com; what is kept is used (stage 10, part 108)"
```

---

## Проверки

Применено один раз к `claude/determined-mendel-z48lat` от `main` `87a8e62f`, по задаче на коммит: задача 1 — `d47307d8`, 2 — `f230d6a8`, 3 — `d3281d5c`, 4 — `a5f83d37` (задача 4 — дополнение владельца «К букингу тоже все выключи», дописана после задач 1–3 и применена так же); затем коммит документов. Интеграционные — на временном PostgreSQL 16 (`/tmp/pg108`, порт 55508, стаб `uuidv7()`), после проверок кластер остановлен и удалён; замен кода на время прогонов не было.

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check` — без ошибок.
- `pnpm test:unit` — `Test Files  515 passed (515)`, `Tests  5202 passed | 1 skipped (5203)`.
- `pnpm build` — собран (контракты, api, админка).
- Интеграционные части вместе: `catalog-jobs`, `hotel-sync`, `system-readings`, `hotel-links`, `booking-link-hotels`, `priority-hotel-photos-api`, `settings-api`, `booking-photos` — `Test Files  8 passed (8)`, `Tests  113 passed (113)`; по задачам ещё `worker-queue`, `destination-calendar`, `system-watch`, `system-watch-job`, `kgs-rates`, `hotel-links-api`, `ai-turn`, `ai-turn-lead`, `lead-deal-links` — проходят (числа в шагах 4).
- Сверка плана с файлами (`check-plan.mjs`) — `checked 96, mismatches 0` до дописывания этого раздела.

**Что перестаёт работать после выкладки (оба переключателя выключены по умолчанию).**

- «Настройки» → **«Поставщики»** → «Ночные обновления у поставщиков: каталоги, отели, календарь вылетов» (выключено): ночью не обновляются каталоги поставщиков (`catalog.sync-all`), карта сайта Kompas и страницы показанных отелей (`hotel.sync`, часть Kompas), календарь вылетов (`destination.sync`). Через 3 дня календарь перестаёт использоваться: поиск AI спрашивает все дни диапазона (больше запросов, дольше), чартерные даты и «из Бишкека не летит — из Алматы летит» не называются; `suggest_destinations` берёт последние прочитанные дни. Каталог — прежний, новые отели и направления — только после «Обновить каталог». Тревога «Каталог поставщика устарел» не поднимается. Работают: «Обновить каталог», страницы отелей по запросу, сопоставление отелей, курс сома.
- «Настройки» → **«Отели»** → первой строкой «Запросы к Booking.com: фото, ссылки и сведения об отелях» (выключено): нет поиска страниц Booking (ни ночью, ни при показе отеля, ни по «Найти ссылки Booking»), нет чтения сведений со страницы для ответов бота, нет ночного и стартового чтения страниц и фото, «Прочитать сейчас» и «Найти ссылки Booking» отвечают отказом с названием настройки. Остаются и используются: найденные и ручные ссылки Booking (в том числе в «Скопировать только отель»), рейтинги, сохранённые сведения и фото; у отеля без ссылки — страница Kompas. Ответ на вопрос клиента «в интернете» (`askWeb`) этим переключателем не выключается (не Booking.com).

**Не проверено:** выкладка и работа на сервере (настоящие задания pg-boss в 22:00/23:30/00:30/19:00 UTC, журналы worker); админка в браузере (переключатели проверены тестами страницы); ход бота живой моделью при выключенных запросах (проверено тестами служб: пустые `factsToRead`/`pendingSearches`, `off` без запроса к модели); PostgreSQL 18 (прогон CI).

**Что проверить после выкладки.** «Настройки» → «Поставщики» и «Отели» — оба переключателя выключены; после 22:00 UTC в журнале worker `catalog.sync-all skipped: nightly syncs are off`, после 23:30 — `hotel.sync of Kompas skipped: nightly syncs are off`, после 00:30 — `destination.sync skipped: nightly syncs are off`, после 19:00 — `booking.photos skipped: booking requests are off`; в «Отели турфирмы» блок чтения — «Выключено (…)», «Прочитать сейчас» — отказ; «Поставщики» → «Обновить каталог» — обновляет.
