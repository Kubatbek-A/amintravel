# Этап 2, часть 7. Сверка с живыми API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Адаптер SAMO читает живые ответы Kompas так же, как образцы документации: названия справочников показываются по-русски, предложения поиска не теряются из-за длинного `id`, адаптер знает число страниц цен, цены спрашиваются в долларах, перепроверка находит предложение в живом ответе. Живые ответы Kompas (сокращённые, без токена, адреса и персональных данных) лежат образцами рядом с производными, и тестовый сервер SAMO умеет их отдавать. Команда `node dist/supplier-probe.js --supplier <N>` проверяет любого настроенного поставщика читающими запросами и печатает отчёт без значений ответов и без секретов — так же проверяется Crystal Bay, когда она добавит IP сервера. Справочник SAMO отвечает на вопросы «Что проверить на живых API» для Kompas, с замерами времени и объёма каталога; таблица возможностей поставщиков заполнена для Kompas. Включение Kompas на сервере, первая синхронизация и ручной поиск — не задачи кода, а итоговый список действий контролёра в конце плана.

**Architecture:** В `apps/api/test/fixtures/samo/kompas/` — 11 живых образцов (справочники, страница цен, ответ перепроверки, страница после последней, ошибки 101 и 5000033); `FakeSamoServer.start(token, { fixturesDir })` и `KOMPAS_FIXTURES_DIR` в `test/support/fake-samo-server.ts`; `test/samo-live-samples.int-spec.ts` — транспорт и адаптер на живых образцах. В адаптере (`apps/api/src/suppliers/samo/`): `samoNames` (название кириллицей, второе — латинское), `SAMO_MAX_OFFER_ID_LENGTH`, `PricesPageSchema` (цены и `pager`), `SupplierListing.pages`, пробел в `hotelAvailability`, `SAMO_SEARCH_CURRENCY` (USD, если направление его даёт). Команда проверки — `apps/api/src/suppliers/supplier-probe.ts` (`parseProbeArgs`, `probeSupplier`: свой транспорт-наследник записывает каждый запрос — время, исход, поля и типы значений) и точка входа `apps/api/src/supplier-probe.ts`. Документы — `docs/discovery/06-samo-api-reference.md` (раздел 8), `docs/discovery/02-samo-research.md`, README.

**Tech Stack:** то же, что в частях 1–5 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, Vitest 5). Новых зависимостей нет, миграций нет, админка не меняется.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 5 «Поставщики» (адаптер SAMO, перепроверка), раздел 6 (шаг 4: таймаут «фиксируется после замеров»), раздел 12 (токены не попадают в журнал и документы). Общий план этапа: `docs/superpowers/plans/2026-10-07-stage-2/README.md` — разделы 2 («часть 7 заменяет производные образцы живыми», страницы цен), 3 (строка «Тестовый сервер SAMO»: после части 7 он отдаёт живые образцы), 4 (часть 7: команда проверки поставщика, обезличенные образцы, исправление расхождений, замеры и таймауты), 8 (риски «живые ответы отличаются», «объём каталога»), 9 (переносы частей 1–5 в часть 7). Справочник SAMO: `docs/discovery/06-samo-api-reference.md`, раздел 7.

**Откуда взят код плана.** Живой API Kompas проверен с сервера 2026-10-08 пятью прогонами читающих запросов (около 170 запросов, не больше 60 за прогон, в одноразовом контейнере приложения; токен и адрес вырезаны из всего напечатанного); выводы — в разделе 8 справочника (задача 5), образцы — в задаче 1. Код плана собран в клоне `main` 1e22007 (части 1–5), переведён на `main` d6cc04b (влита часть 6 «Ошибки»; из файлов этой части она меняла только `README.md` — правки части 7 перенесены на её текст) и затем применён буквально к чистой копии `main` d6cc04b задача за задачей (`apply-step.mjs`, команды — как написаны): строки `Tests`, `Test Files` и сообщения «падает» ниже — из этого прогона; после каждой задачи `pnpm check` завершался с кодом 0. До части — `Tests  1546 passed (1546)` и `Test Files  108 passed (108)`. Эта часть не трогает файлы журнала ошибок части 6 (`samo-transport.ts`, `suppliers.service.ts`, `suppliers.module.ts`, `supplier-error-*`, админку, `ru.ts`): команда проверки строит свой транспорт без `onFailure` и в журнал сбоев ничего не пишет. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему.

**Решения части 7** (по живым ответам Kompas; спецификация и общий план их не задают):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | пять задач: живые образцы и тестовый сервер; названия; страница цен; валюта и перепроверка; команда проверки, замеры и документы | — |
| Образцы | живые — рядом с производными (`fixtures/samo/kompas/`), а не вместо них: на производных стоят тесты частей 1–6 (ids `2`, `6`, `16531`…), их перевод на живые данные — сотни строк без пользы. Тестовый сервер по умолчанию отдаёт производные, с `fixturesDir: KOMPAS_FIXTURES_DIR` — живые. Сокращены до нескольких строк; значения как пришли; в справочниках и ценах нет ни токена, ни адреса API, ни персональных данных | `fixtures/samo/kompas/`, `fake-samo-server.ts` |
| Названия | живой Kompas: `name` — по-русски, `nameAlt` — латиницей (`Бишкек`/`BISHKEK`) или тот же текст (у отелей и питания — всегда); пример документации — наоборот (`Moscow`/`Москва`). Показывается то, что написано кириллицей; второе — `latinName`, если отличается и само не кириллица; одинаковые — одно название без латинского. Так верно для обеих форм, и для Crystal Bay, чья форма ещё неизвестна. Каталог Kompas на сервере перепишет названия при первой синхронизации | `samo-adapter.ts` (`samoNames`) |
| `id` предложения | 270 символов у Kompas (было разрешено 200 — все 100 строк страницы были нечитаемы и поиск падал `unknown`); предел — 1 000: SAMO кодирует в `id` ключи предложения, у другой установки их может быть больше. Колонка `external_offer_id` — `text`, миграция не нужна | `samo-prices.ts` |
| Страницы | `pager: {current, total}` есть и в обычном `SearchTour_PRICES`; страница — 100 цен; после последней — пустой `prices` без ошибки. Адаптер отдаёт `pages` в `SupplierListing`; поиск по-прежнему читает только первую страницу окна — 100 самых дешёвых отелей (у ОАЭ на неделю их 541 на 6 страницах): самые дешёвые уже в ней, а вторая страница стоила бы ещё 1,4–4,7 с и запрос из предела поиска. `part` страницы не отмечает и не читается | `samo-prices.ts`, `samo-adapter.ts`, `travel-supplier.ts` |
| Валюта запроса | `USD` (по `alias` или `currencyISO` из `SearchTour_CURRENCIES`), если направление её даёт, иначе выбранная в форме оператора, иначе первая. Цены предложений от неё не зависят — `price` и `currency` в валюте тура (ОАЭ — USD, Турция — EUR, Казахстан — USD и KZT вперемешку); от `CURRENCY` зависят `convertedPrice` (по нему SAMO упорядочивает страницу: при смешанных валютах «100 самых дешёвых» считаются в ней) и `COSTMIN`/`COSTMAX` (проверено: в валюте `CURRENCY`). Форма Kompas — в тенге, валюте оператора; доллар — валюта большинства туров, в которой сравнивают менеджеры, у неё есть курс сома в настройках, и он есть во всех проверенных направлениях Kompas | `samo-adapter.ts` (`SAMO_SEARCH_CURRENCY`) |
| Места в отеле | `hotelAvailability` бывает `   R`: пробел — четверть без сведений, решают остальные (`   R` — «под запрос»), одни пробелы — «неизвестно» | `samo-prices.ts` |
| Перепроверка | без изменений в логике: суженный запрос с `PARTITION_PRICE=63` даёт строку на вариант отеля (4–8 строк), `id` того же предложения в новом ответе отличается двумя знаками — находят ключи (номер, питание, размещение, тур, программа), ровно одна строка с той же ценой. Рейс и спецпредложение (`spoKey`) не ключи: у Kompas авиакомпания — часть тура, а правило тарифа — программа; если установка разделит вариант мельче, берётся самая дешёвая строка — перепроверка скажет `changed` или найдёт цену ниже, но не `same` для более дорогого предложения. Тесты на живом ответе: то же предложение — `same`; другое питание, другой номер, нет мест на рейсе обратно — `unavailable` | `samo-prices.ts`, `samo-live-samples.int-spec.ts` |
| Команда проверки | `node dist/supplier-probe.js --supplier <N> [--departure <id>] [--country <id>] [--from <дата>] [--days <N>] [--nights <N>]`: города вылета, страны города (по умолчанию Бишкек), курорты, питание и отели страны (по умолчанию первой), валюта, страница цен (неделя через две недели, 7 ночей, двое взрослых), вторая страница, если есть, перепроверка первого предложения — 9–10 запросов, только читающие методы. Отчёт JSON: по запросу — время, исход, строки, поля строк и типы их значений, `pager`; по шагу — что прочитал адаптер. Значений ответов в отчёте нет по построению (транспорт-наследник записывает только имена полей и типы); имя поля показывается, только если оно похоже на имя поля SAMO (буквы, цифры, `_`, до 40 знаков) и не содержит токена, адреса или хоста (без учёта регистра) — токен из букв и цифр сам похож на имя поля; остальные имена только считаются (`otherFields`). Текст ошибки — `SupplierError.detail`, ещё раз через `sanitizeDetail` с токеном, адресом и хостом с портом и без. Пределы транспорта — по умолчанию (`SAMO_TRANSPORT_DEFAULTS`); база не нужна, но `loadConfig` требует окружение приложения — запускается в контейнере приложения. Код выхода: 0 — шаги без сбоев («ничего не найдено» — не сбой), 1 — сбой или поставщик не настроен, 2 — неверные аргументы | `supplier-probe.ts` (оба) |
| Замеры и значения по умолчанию | не меняются: таймаут 15 с (самый долгий ответ — 5,8 с, первый запрос процесса), 2 одновременных запроса (лимиты не опубликованы; за 170 запросов ни одного отказа), 32 МиБ (самый большой ответ — 0,55 МБ), 6 запросов на поиск, минута на список отелей (самый большой — 1 418 отелей, до 3 с), окна по неделе (неделя — 2–3 с; 30 дней и 3–14 ночей ещё отвечают, 90 дней и 1–21 ночь — ошибка 101). Полная синхронизация Kompas — 911 запросов, около двух минут. Худший поиск — около 20 с из 25 с срока (6 запросов по два, три круга по 4,7 с и первый за процесс запрос валют 5,8 с): укладывается, запас около 5 с. Время одного ответа `SearchTour_HOTELS` — оценка (замер включал ожидание очереди) | `06-samo-api-reference.md`, раздел 8; комментарии `SAMO_HOTELS_TIMEOUT_MS`, `SEARCH_WINDOW_DAYS` |
| Переносы частей 1–5 | закрыты: поля `name`/`nameAlt` (части 1, 2), формат ответа цен, валюта, `PARTITION_PRICE=63`, недельные окна, постоянство `id`, `bron` (часть 4: у всех живых цен `true` — по-прежнему хранится, не отсекает), ведущие нули в id (часть 2: живые id — числа JSON, нулей нет). Остаются: дважды закодированный токен в тексте ошибки (часть 1; живые тексты ошибок токена не повторяют), отели придержанного города (часть 2), совпадение названий двух поставщиков после нормализации (часть 5) — нужен второй живой поставщик | — |
| Crystal Bay | всё то же — после добавления IP: `supplier-probe --supplier 2`, образцы в `fixtures/samo/crystalbay/`, ответы раздела 7 справочника | `06-samo-api-reference.md`, раздел 8 |

**Сколько тестов проходит после каждой задачи.** До части — `Tests  1546 passed (1546)` и `Test Files  108 passed (108)`. Числа — из повторного прогона плана:

| После задачи | Тестов больше на | Файлов тестов больше на | `Tests` и `Test Files` |
| --- | --- | --- | --- |
| 1 | 5 | 1 | 1551 и 109 |
| 2 | 9 | 0 | 1560 и 109 |
| 3 | 15 | 0 | 1575 и 109 |
| 4 | 3 | 0 | 1578 и 109 |
| 5 | 16 | 2 | 1594 и 111 |

**Часть готова, когда** все пять задач закоммичены и `pnpm check` из корня завершается с кодом 0. Затем — «Итоговый список контролёра» в конце плана (на сервере).

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1) и частей 1–5 этапа 2 действуют полностью. К ним добавляются:

1. **Живые API во время выполнения не вызываются.** Ни тесты, ни исполнитель не ходят к поставщикам; образцы задачи 1 — готовые файлы плана, их не получают заново. Живой запуск команды проверки — только в итоговом списке контролёра, на сервере.
2. **Ни токена, ни адреса API, ни персональных данных** в образцах, отчёте команды проверки, документах и журнале. Отчёт строится только из наших имён, чисел, кодов исходов, id города и страны, имён полей без секретов, типов значений и `detail` ошибки, прошедшего `sanitizeDetail` с токеном, адресом и хостом.
3. **Команда проверки только читает:** методы `SearchTour_*` справочников, валют и цен, около десяти запросов за запуск; ни бронирований, ни заявок, ни туристов; ничего не пишет ни в базу, ни в очередь.
4. **Файлы части 6 не трогаются:** `samo-transport.ts`, `suppliers.service.ts`, `suppliers.module.ts`, журнал ошибок, админка, `ru.ts`. Общий файл — только `README.md` (план несёт его текст после части 6).
5. **Значения по умолчанию настроек и миграции не меняются. Новых зависимостей нет.**

## Review Focus

1. **Команда проверки не выдаёт секретов и значений ответов** — ни в тексте ошибки, ни в именах полей (токен из букв и цифр, повторённый поставщиком как ключ строки или ключ рядом с `prices`). Тесты: Task 5 (`never tells the token or the address, whatever the supplier sends back`, `tells the form of an answer: field names and the types of their values, never the values`).
2. **Живой ответ цен читается целиком.** Тесты: Task 3 (`reads a live price of Kompas`, `a page of prices: its offers and how many pages the search has`, `keeps an id of up to 1 000 characters`).
3. **Названия — по-русски в обеих формах.** Тесты: Task 2 (`samoNames: …` — все случаи, `names in Russian, with the Latin name only where the supplier has a different one`).
4. **Перепроверка находит предложение в живом ответе и не путает его с соседним.** Тесты: Task 4 (`a recheck finds the offer of the search by its keys: the id comes back changed`), Task 3 (`a recheck whose answer differs from the offer in …` — питание, номер, места на рейсе).
5. **Валюта запроса.** Тесты: Task 4 (`asks in US dollars when the direction lists them by …`), прежний `takes the first currency when none is selected` не меняется.

---

### Task 1: Живые образцы Kompas

Сокращённые живые ответы Kompas в `fixtures/samo/kompas/`, тестовый сервер SAMO отдаёт их по просьбе теста, README папки образцов говорит, какие откуда. Тест — транспорт и адаптер на живых образцах так, как они работают сейчас (форма справочников, ошибки 101 и 5000033, страница после последней).

**Files:**
- Create: `apps/api/test/fixtures/samo/kompas/SearchTour_TOWNFROMS.json`, `SearchTour_STATES.json`, `SearchTour_TOWNS.json`, `SearchTour_MEALS.json`, `SearchTour_HOTELS.json`, `SearchTour_CURRENCIES.json`, `SearchTour_PRICES.json`, `SearchTour_PRICES.recheck.json`, `SearchTour_PRICES.beyond-last-page.json`, `SearchTour_PRICES.error-101.json`, `SearchTour_PRICES.error-5000033.json`
- Modify: `apps/api/test/support/fake-samo-server.ts` (весь файл: `KOMPAS_FIXTURES_DIR`, `FakeSamoOptions.fixturesDir`)
- Modify: `apps/api/test/fixtures/samo/README.md` (весь файл: два вида образцов, таблица живых)
- Test: `apps/api/test/samo-live-samples.int-spec.ts`

**Interfaces:**
- Consumes (часть 1): `FakeSamoServer`, `SAMO_FIXTURES_DIR`, `SamoTransport`, `SupplierError`; (часть 2): `SamoAdapter` (справочники); (часть 4): `PricesAnswerSchema`.
- Produces: `KOMPAS_FIXTURES_DIR`, `FakeSamoOptions`, `FakeSamoServer.start(token, options?)`; образцы `kompas/*.json`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` d6cc04b: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
6c76fd59f6e2ad3de76a2da189979b22146f4cbd Dockerfile
0a210ac20273842af57e506f2b55680a3a1b81db README.md
1a1382722a99709072ffe6517b82518defb0241f apps/api/src/search/search-plan.ts
3156b0f76c1229b228766ad327349f2562205cb8 apps/api/src/suppliers/samo/samo-adapter.ts
b9bd642c692d706f0b3384ec740978907bcd2257 apps/api/src/suppliers/samo/samo-prices.spec.ts
32cc57e0a7b0adb4af795083213792dbf18032a9 apps/api/src/suppliers/samo/samo-prices.ts
1023cdb376a1e30a807ccb5907c34277319a52e6 apps/api/src/suppliers/samo/samo-reference.spec.ts
6e934760deef9b78e911cea84557ad7e343fde34 apps/api/src/suppliers/travel-supplier.ts
ff6bfd6bbd7f8ceac44097a87fab4a642c184b66 apps/api/test/fixtures/samo/README.md
a8e6faf930e51b30535782ebd0e18a62cf71cdcc apps/api/test/samo-adapter-reference.int-spec.ts
3045c45e0b4357cbb0b3950e9b155ae6aea14e76 apps/api/test/samo-adapter-search.int-spec.ts
6e71ba6a75e19ad6c928e148d26046764b3d06f4 apps/api/test/support/fake-samo-server.ts
7cee1eb965233493fe32dc47eef9514d71c5b79b docs/discovery/02-samo-research.md
59c8c6acc8b40815ec066dceba4412a767fa1f4f docs/discovery/06-samo-api-reference.md
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите. Ожидаемое исключение: `docs/discovery/02-samo-research.md`, если в `main` уже закоммичена заметка «2026-10-08» о добавленном IP (текст задачи 5 её содержит, дополненной, — замена допустима).

- [ ] **Step 2: Написать падающий тест**

Создайте `apps/api/test/samo-live-samples.int-spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { PricesAnswerSchema } from '../src/suppliers/samo/samo-prices.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { FakeSamoServer, KOMPAS_FIXTURES_DIR } from './support/fake-samo-server.js';

/*
 * The live answers of Kompas (`fixtures/samo/kompas`, see the README of `fixtures/samo`) as the
 * transport and the adapter read them: what SAMO really sends, not what its documentation shows.
 */

const TOKEN = 'fake-samo-token-live';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** A live sample of the Kompas folder, as the server sent it. */
const sample = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(KOMPAS_FIXTURES_DIR, file), 'utf8')) as unknown;

/** The SupplierError a call rejected with (any other outcome fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

describe('the live answers of Kompas', () => {
  let fake: FakeSamoServer;
  let transport: SamoTransport;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN, { fixturesDir: KOMPAS_FIXTURES_DIR });
  });

  beforeEach(() => {
    transport = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: silent,
    });
    adapter = new SamoAdapter(transport);
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('come from the Kompas folder: a plain list under the method name, numbers as numbers', async () => {
    const towns = await transport.call('SearchTour_TOWNFROMS', z.array(z.unknown()));

    expect(towns).toHaveLength(4);
    expect(towns[0]).toMatchObject({ id: 538, name: 'Вена', nameAlt: 'VIENNA', selected: 0 });
  });

  it('every directory sample is read without leaving a row out', async () => {
    const [departures, countries, resorts, meals, hotels] = await Promise.all([
      adapter.listDepartures(),
      adapter.listCountries('912'),
      adapter.listResorts('912', '17'),
      adapter.listMeals('912', '17'),
      adapter.listHotels('912', '28'),
    ]);

    expect(departures.map((one) => one.externalId)).toEqual(['538', '1512', '912', '2116']);
    expect(countries.map((one) => one.externalId)).toEqual(['61', '23', '17']);
    expect(resorts).toMatchObject({ skipped: 0, problems: [] });
    expect(resorts.items.map((one) => one.externalId)).toEqual(['95', '29', '1927', '1983']);
    expect(meals).toMatchObject({ skipped: 0, problems: [] });
    expect(meals.items).toHaveLength(6);
    expect(hotels).toMatchObject({ skipped: 0, problems: [] });
    // Two hotels have a place on the map; the other two send `""` for both coordinates.
    expect(hotels.items.map((one) => [one.externalId, one.latitude, one.longitude])).toEqual([
      ['37991', 7.8901, 98.2971],
      ['41949', 7.894899, 98.298869],
      ['45818', undefined, undefined],
      ['43932', undefined, undefined],
    ]);
  });

  it('a range too wide is SAMO error 101 inside an answer of HTTP 200', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.error-101.json') });

    const error = await supplierError(transport.call('SearchTour_PRICES', PricesAnswerSchema));

    expect(error).toMatchObject({ code: 'narrow_range', samoCode: 101, httpStatus: 200 });
  });

  it('a route the supplier does not sell is SAMO error 5000033 with HTTP 422: nothing found', async () => {
    fake.reply('SearchTour_PRICES', {
      status: 422,
      json: sample('SearchTour_PRICES.error-5000033.json'),
    });

    const error = await supplierError(transport.call('SearchTour_PRICES', PricesAnswerSchema));

    expect(error).toMatchObject({ code: 'no_results', samoCode: 5000033, httpStatus: 422 });
    expect(error.detail).toBe('Search is unavailable for this route');
  });

  it('the page after the last one is an answer without prices, not an error', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.beyond-last-page.json') });

    expect(await transport.call('SearchTour_PRICES', PricesAnswerSchema)).toEqual([]);
  });
});
```

В файле 5 тестов.

- [ ] **Step 3: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL, все 5 тестов `samo-live-samples.int-spec.ts`: `KOMPAS_FIXTURES_DIR` ещё нет, поэтому сервер отдаёт производные образцы (`come from the Kompas folder…` — `expected [ …(2) ] to have a length of 4 but got 2`; `every directory sample…` — `expected [ '2', '16' ] to deeply equal [ '538', '1512', '912', '2116' ]`), а три теста с файлами ошибок и последней страницы — `TypeError: The "path" argument must be of type string. Received undefined`. Строки `Test Files  1 failed | 108 passed (109)` и `Tests  5 failed | 1546 passed (1551)`.

- [ ] **Step 4: Добавить образцы и научить тестовый сервер их отдавать**

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_TOWNFROMS.json`:

```json
{
  "SearchTour_TOWNFROMS": [
    {
      "id": 538,
      "name": "Вена",
      "nameAlt": "VIENNA",
      "stateFromKey": 51,
      "stateFromName": "Австрия",
      "stateFromNameAlt": "Austria",
      "packet_type": 0,
      "selected": 0,
      "default": 0
    },
    {
      "id": 1512,
      "name": "Гянджа",
      "nameAlt": "Гянджа",
      "stateFromKey": 61,
      "stateFromName": "Азербайджан",
      "stateFromNameAlt": "Azerbaijan",
      "packet_type": 0,
      "selected": 0,
      "default": 0
    },
    {
      "id": 912,
      "name": "Бишкек",
      "nameAlt": "BISHKEK",
      "stateFromKey": 8,
      "stateFromName": "Кыргызстан",
      "stateFromNameAlt": "Kyrgyzstan",
      "packet_type": 0,
      "selected": 0,
      "default": 0
    },
    {
      "id": 2116,
      "name": "Ош",
      "nameAlt": "Osh",
      "stateFromKey": 8,
      "stateFromName": "Кыргызстан",
      "stateFromNameAlt": "Kyrgyzstan",
      "packet_type": 0,
      "selected": 0,
      "default": 0
    }
  ]
}
```

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_STATES.json`:

```json
{
  "SearchTour_STATES": [
    {
      "id": 61,
      "name": "Азербайджан",
      "nameAlt": "Azerbaijan",
      "selected": 0,
      "stateISO": "031",
      "stateISO3": "AZE",
      "restrict": ""
    },
    {
      "id": 23,
      "name": "ОАЭ",
      "nameAlt": "UAE",
      "selected": 0,
      "stateISO": "784",
      "stateISO3": "ARE",
      "restrict": ""
    },
    {
      "id": 17,
      "name": "Турция",
      "nameAlt": "Turkey",
      "selected": 0,
      "stateISO": "792",
      "stateISO3": "TUR",
      "restrict": ""
    }
  ]
}
```

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_TOWNS.json`:

```json
{
  "SearchTour_TOWNS": [
    {
      "id": 95,
      "name": "Алания",
      "nameAlt": "Alanya",
      "region": "Алания",
      "regionAlt": "Alanya",
      "regionKey": 46,
      "districts": [],
      "districtsSelected": 0,
      "regionSelected": 0,
      "selected": 0
    },
    {
      "id": 29,
      "name": "Анталия",
      "nameAlt": "ANTALYA",
      "region": "Анталия",
      "regionAlt": "Antalya",
      "regionKey": 33,
      "districts": [],
      "districtsSelected": 0,
      "regionSelected": 0,
      "selected": 0
    },
    {
      "id": 1927,
      "name": "Демре",
      "nameAlt": "Demre",
      "region": "Анталия",
      "regionAlt": "Antalya",
      "regionKey": 33,
      "districts": [],
      "districtsSelected": 0,
      "regionSelected": 0,
      "selected": 0
    },
    {
      "id": 1983,
      "name": "Кунду",
      "nameAlt": "Kundu",
      "region": "Анталия",
      "regionAlt": "Antalya",
      "regionKey": 33,
      "districts": [],
      "districtsSelected": 0,
      "regionSelected": 0,
      "selected": 0
    }
  ]
}
```

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_MEALS.json`:

```json
{
  "SearchTour_MEALS": [
    {
      "id": 10001,
      "name": "AI",
      "nameAlt": "AI",
      "selected": 0
    },
    {
      "id": 10003,
      "name": "BB",
      "nameAlt": "BB",
      "selected": 0
    },
    {
      "id": 10014,
      "name": "FB",
      "nameAlt": "FB",
      "selected": 0
    },
    {
      "id": 10002,
      "name": "HB",
      "nameAlt": "HB",
      "selected": 0
    },
    {
      "id": 10004,
      "name": "ROOM ONLY",
      "nameAlt": "ROOM ONLY",
      "selected": 0
    },
    {
      "id": 10009,
      "name": "UAI",
      "nameAlt": "UAI",
      "selected": 0
    }
  ]
}
```

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_HOTELS.json`:

```json
{
  "SearchTour_HOTELS": [
    {
      "id": 37991,
      "name": "AMATA PATONG",
      "starKey": 4,
      "star": "4*",
      "townKey": 1317,
      "typeList": "1000220",
      "starGroupList": "10002",
      "districtKey": "",
      "district": "",
      "latitude": "7.8901",
      "longitude": "98.2971",
      "www": "https://kompastour.com/hotel_redirect.php?redirect_url=/thailand/phuket/amata_resort/",
      "registry_code": "",
      "registry_url": "",
      "registry_date": null,
      "nameAlt": "AMATA PATONG",
      "starAlt": "4*"
    },
    {
      "id": 41949,
      "name": "ANANTARA VACATION CLUB MAI KHAO PHUKET",
      "starKey": 5,
      "star": "5*",
      "townKey": 2167,
      "typeList": "57,1000184",
      "starGroupList": "10001",
      "districtKey": "",
      "district": "",
      "latitude": "7.894899",
      "longitude": "98.298869",
      "www": "https://kompastour.com/hotel_redirect.php?redirect_url=/thailand/phuket/anantara_vacation_club_phuket/",
      "registry_code": "",
      "registry_url": "",
      "registry_date": null,
      "nameAlt": "ANANTARA VACATION CLUB MAI KHAO PHUKET",
      "starAlt": "5*"
    },
    {
      "id": 45818,
      "name": "7 Days Premium Hotel Pattaya",
      "starKey": 3,
      "star": "3*",
      "townKey": 1364,
      "typeList": "",
      "starGroupList": "10006",
      "districtKey": "",
      "district": "",
      "latitude": "",
      "longitude": "",
      "www": "https://kompastour.com/hotel_redirect.php?redirect_url=/thailand/pattajya/7days_premium_hotel_pattaya/",
      "registry_code": "",
      "registry_url": "",
      "registry_date": null,
      "nameAlt": "7 Days Premium Hotel Pattaya",
      "starAlt": "3*"
    },
    {
      "id": 43932,
      "name": "77 PATONG HOTEL & SPA",
      "starKey": 3,
      "star": "3*",
      "townKey": 1317,
      "typeList": "",
      "starGroupList": "10006",
      "districtKey": "",
      "district": "",
      "latitude": "",
      "longitude": "",
      "www": "https://kompastour.com/hotel_redirect.php?redirect_url=/thailand/phuket/77patong_hotel_spa/",
      "registry_code": "",
      "registry_url": "",
      "registry_date": null,
      "nameAlt": "77 PATONG HOTEL & SPA",
      "starAlt": "3*"
    }
  ]
}
```

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_CURRENCIES.json`:

```json
{
  "SearchTour_CURRENCIES": [
    {
      "id": 1,
      "name": "KZT",
      "nameAlt": "KZT",
      "rates": [
        {
          "id": 2,
          "nominal": 1,
          "value": "0.00220264",
          "currencyISO": "USD",
          "alias": "USD"
        }
      ],
      "selected": 1,
      "currencyISO": "KZT",
      "alias": "KZT"
    },
    {
      "id": 2,
      "name": "USD",
      "nameAlt": "USD",
      "rates": [
        {
          "id": 1,
          "nominal": 1,
          "value": "454",
          "currencyISO": "KZT",
          "alias": "KZT"
        },
        {
          "id": 7,
          "nominal": 1,
          "value": "87.5",
          "currencyISO": "KGS",
          "alias": "KGS"
        }
      ],
      "selected": 0,
      "currencyISO": "USD",
      "alias": "USD"
    },
    {
      "id": 7,
      "name": "KGS",
      "nameAlt": "KGS",
      "rates": [
        {
          "id": 2,
          "nominal": 1,
          "value": "0.01142857",
          "currencyISO": "USD",
          "alias": "USD"
        }
      ],
      "selected": 0,
      "currencyISO": "KGS",
      "alias": "KGS"
    }
  ]
}
```

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.json`:

```json
{
  "SearchTour_PRICES": {
    "prices": [
      {
        "id": "0x430A000000080000000390000000170000050800000005059AE384B4E5000000019F01070000841C00000053000013620000000800000000000000000000000100000000B4EC0000070000000000E893100000000202020000636363B4E50000B4EC0000020000000012000000000000000000000000000000000000000000000000000004D8",
        "checkIn": "20261016",
        "checkOut": "20261023",
        "nights": 7,
        "hnights": 7,
        "adult": 2,
        "child": 0,
        "infant": 0,
        "childNoBed": 0,
        "tour": "AE: Дубай из Бишкека (GDS: Flydubai)",
        "tourAlt": "AE: Дубай из Бишкека (GDS: Flydubai)",
        "tourKey": 1288,
        "tourRequest": 1,
        "tourUrl": "",
        "programType": "Стандарт",
        "programTypeAlt": "",
        "programTypeKey": 1,
        "programTypeUrl": "",
        "programTypeOld": "",
        "programTypeOldAlt": "",
        "programTypeOldKey": "",
        "programTypeOldUrl": "",
        "partnerIncoming": "TOUROPERATOR KOMPAS TOO",
        "partnerIncomingAlt": "TOUROPERATOR KOMPAS TOO",
        "partnerIncomingKey": 1,
        "town": "Sharjah",
        "townAlt": "Sharjah",
        "townKey": 121,
        "hotel": "Red Castle Hotel*",
        "hotelAlt": "Red Castle Hotel*",
        "hotelKey": 33820,
        "hotelAvailability": "RRRR",
        "star": "4*",
        "starAlt": "4*",
        "starKey": 4,
        "starGroup": "4*",
        "starGroupAlt": "4*",
        "starGroupKey": 10002,
        "meal": "ROOM ONLY",
        "mealAlt": "ROOM ONLY",
        "mealKey": 8,
        "mealNote": "",
        "mealUrl": "",
        "mealGroup": "ROOM ONLY",
        "mealGroupAlt": "ROOM ONLY",
        "mealGroupKey": 10004,
        "room": "DELUXE SUITE",
        "roomAlt": "DELUXE SUITE",
        "roomKey": 83,
        "htPlace": "2ADL",
        "htPlaceAlt": "2ADL",
        "htPlaceKey": 4962,
        "priceOld": "",
        "price": "1524.2",
        "currency": "USD",
        "currencyKey": 2,
        "convertedPriceOld": "",
        "convertedPrice": "1524 USD",
        "convertedCurrencyKey": 2,
        "convertedCurrency": "USD",
        "convertedPriceNumber": 1524,
        "spo": "DXB_BSZ_578-FZ-G+ GDS",
        "spoKey": 106241,
        "spoNote": "",
        "spoMaxCommission": "",
        "spoFixCommission": "",
        "spoAddCommission": "",
        "spoEarlyBooking": 0,
        "externalCancelDate": null,
        "externalCancelPenalty": "",
        "externalCancelPenaltyCurr": "",
        "stopSale": "",
        "StopSaleDateBeg": null,
        "StopSaleDateEnd": null,
        "stopSpog": "",
        "spoValid": "20261016",
        "spoDateEnd": "20270331",
        "packetType": 0,
        "hotelUrl": "https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/",
        "attributes": [
          {
            "id": 59,
            "name": "Family",
            "icon": 1,
            "note": "",
            "Hotel": 1145,
            "Version": "5304065032"
          },
          {
            "id": 1000152,
            "name": "2-я береговая линия",
            "icon": 1,
            "note": "",
            "Hotel": 5444,
            "Version": "2713872077"
          }
        ],
        "listTime": "",
        "bron": true,
        "momentConfirm": "",
        "crossTour": 0,
        "best": 0,
        "stats": "1",
        "color": "white",
        "freights": {
          "econom": {
            "in": "Y",
            "class": "",
            "out": "Y"
          },
          "busines": {
            "in": "N",
            "class": "",
            "out": "N"
          },
          "comfort": {
            "in": "N",
            "class": "",
            "out": "N"
          },
          "premium": {
            "in": "N",
            "class": "",
            "out": "N"
          }
        },
        "stateFromKey": 8,
        "townFromKey": 912,
        "stateKey": 23,
        "note": "",
        "from_the_best": 0,
        "roomNote": "",
        "packetAttributes": [],
        "freightExternal": "Y",
        "grouped": 1,
        "external": 0,
        "transportCodeKey": 1,
        "HotelLatitude": "",
        "HotelLongitude": "",
        "hotelRegistryCode": "",
        "hotelRegistryUrl": "",
        "hotelRegistryDate": null,
        "flightData": "",
        "programTypeIcon": "0",
        "programTypeNote": ""
      },
      {
        "id": "0x430A000000080000000390000000170000050800000004C1278622B4E5000000019F02070000A9E80000001A000013620000008C00000000000000000000045300000000B4EC0000070000000000EC4E240000000202020000636363B4E50000B4EC0000020000000012000000000000000000000000000000000000000000000000000004D8",
        "checkIn": "20261016",
        "checkOut": "20261023",
        "nights": 7,
        "hnights": 7,
        "adult": 2,
        "child": 0,
        "infant": 0,
        "childNoBed": 0,
        "tour": "AE: Дубай из Бишкека (GDS: Flydubai)",
        "tourAlt": "AE: Дубай из Бишкека (GDS: Flydubai)",
        "tourKey": 1288,
        "tourRequest": 1,
        "tourUrl": "",
        "programType": "Non Refundable",
        "programTypeAlt": "",
        "programTypeKey": 1107,
        "programTypeUrl": "",
        "programTypeOld": "",
        "programTypeOldAlt": "",
        "programTypeOldKey": "",
        "programTypeOldUrl": "",
        "partnerIncoming": "TOUROPERATOR KOMPAS TOO",
        "partnerIncomingAlt": "TOUROPERATOR KOMPAS TOO",
        "partnerIncomingKey": 1,
        "town": "Deira",
        "townAlt": "Deira",
        "townKey": 457,
        "hotel": "Royal Tulip Hotel Dubai",
        "hotelAlt": "Royal Tulip Hotel Dubai",
        "hotelKey": 43496,
        "hotelAvailability": "RRRR",
        "star": "3*",
        "starAlt": "3*",
        "starKey": 3,
        "starGroup": "3*",
        "starGroupAlt": "3*",
        "starGroupKey": 10006,
        "meal": "RO",
        "mealAlt": "RO",
        "mealKey": 140,
        "mealNote": "",
        "mealUrl": "",
        "mealGroup": "ROOM ONLY",
        "mealGroupAlt": "ROOM ONLY",
        "mealGroupKey": 10004,
        "room": "STANDARD ROOM",
        "roomAlt": "STANDARD ROOM",
        "roomKey": 26,
        "htPlace": "2ADL",
        "htPlaceAlt": "2ADL",
        "htPlaceKey": 4962,
        "priceOld": "",
        "price": "1548.65",
        "currency": "USD",
        "currencyKey": 2,
        "convertedPriceOld": "",
        "convertedPrice": "1549 USD",
        "convertedCurrencyKey": 2,
        "convertedCurrency": "USD",
        "convertedPriceNumber": 1549,
        "spo": "DXB_BSZ_579-FZ-G-NRF+ GDS",
        "spoKey": 106242,
        "spoNote": "",
        "spoMaxCommission": "",
        "spoFixCommission": "",
        "spoAddCommission": "",
        "spoEarlyBooking": 0,
        "externalCancelDate": null,
        "externalCancelPenalty": "",
        "externalCancelPenaltyCurr": "",
        "stopSale": "",
        "StopSaleDateBeg": null,
        "StopSaleDateEnd": null,
        "stopSpog": "",
        "spoValid": "20261016",
        "spoDateEnd": "20270331",
        "packetType": 0,
        "hotelUrl": "https://kompastour.com/hotel_redirect.php?redirect_url=/uae/dubai/royal_tulip_hotel_dubai/",
        "attributes": [],
        "listTime": "",
        "bron": true,
        "momentConfirm": "",
        "crossTour": 0,
        "best": 0,
        "stats": "1",
        "color": "white",
        "freights": {
          "econom": {
            "in": "Y",
            "class": "",
            "out": "Y"
          },
          "busines": {
            "in": "N",
            "class": "",
            "out": "N"
          },
          "comfort": {
            "in": "N",
            "class": "",
            "out": "N"
          },
          "premium": {
            "in": "N",
            "class": "",
            "out": "N"
          }
        },
        "stateFromKey": 8,
        "townFromKey": 912,
        "stateKey": 23,
        "note": "",
        "from_the_best": 0,
        "roomNote": "",
        "packetAttributes": [],
        "freightExternal": "Y",
        "grouped": 1,
        "external": 0,
        "transportCodeKey": 1,
        "HotelLatitude": "",
        "HotelLongitude": "",
        "hotelRegistryCode": "",
        "hotelRegistryUrl": "",
        "hotelRegistryDate": null,
        "flightData": "",
        "programTypeIcon": "0",
        "programTypeNote": ""
      },
      {
        "id": "0x430A0000000800000003900000001700000508000000050E65909CB4E5000000019F01070000A97900001050000013620000008C00000000000000000000000100000000B4EC0000070000000000ECADD80000000202020000636363B4E50000B4EC0000020000000012000000000000000000000000000000000000000000000000000004D8",
        "checkIn": "20261016",
        "checkOut": "20261023",
        "nights": 7,
        "hnights": 7,
        "adult": 2,
        "child": 0,
        "infant": 0,
        "childNoBed": 0,
        "tour": "AE: Дубай из Бишкека (GDS: Flydubai)",
        "tourAlt": "AE: Дубай из Бишкека (GDS: Flydubai)",
        "tourKey": 1288,
        "tourRequest": 1,
        "tourUrl": "",
        "programType": "Стандарт",
        "programTypeAlt": "",
        "programTypeKey": 1,
        "programTypeUrl": "",
        "programTypeOld": "",
        "programTypeOldAlt": "",
        "programTypeOldKey": "",
        "programTypeOldUrl": "",
        "partnerIncoming": "TOUROPERATOR KOMPAS TOO",
        "partnerIncomingAlt": "TOUROPERATOR KOMPAS TOO",
        "partnerIncomingKey": 1,
        "town": "Bur Dubai",
        "townAlt": "Bur Dubai",
        "townKey": 458,
        "hotel": "La Quinta By Wyndham Dubai Jumeirah",
        "hotelAlt": "La Quinta By Wyndham Dubai Jumeirah",
        "hotelKey": 43385,
        "hotelAvailability": "RRRR",
        "star": "4*",
        "starAlt": "4*",
        "starKey": 4,
        "starGroup": "4*",
        "starGroupAlt": "4*",
        "starGroupKey": 10002,
        "meal": "RO",
        "mealAlt": "RO",
        "mealKey": 140,
        "mealNote": "",
        "mealUrl": "",
        "mealGroup": "ROOM ONLY",
        "mealGroupAlt": "ROOM ONLY",
        "mealGroupKey": 10004,
        "room": "DELUXE ROOM",
        "roomAlt": "DELUXE ROOM",
        "roomKey": 4176,
        "htPlace": "2ADL",
        "htPlaceAlt": "2ADL",
        "htPlaceKey": 4962,
        "priceOld": "",
        "price": "1551.1",
        "currency": "USD",
        "currencyKey": 2,
        "convertedPriceOld": "",
        "convertedPrice": "1551 USD",
        "convertedCurrencyKey": 2,
        "convertedCurrency": "USD",
        "convertedPriceNumber": 1551,
        "spo": "DXB_BSZ_578-FZ-G+ GDS",
        "spoKey": 106241,
        "spoNote": "",
        "spoMaxCommission": "",
        "spoFixCommission": "",
        "spoAddCommission": "",
        "spoEarlyBooking": 0,
        "externalCancelDate": null,
        "externalCancelPenalty": "",
        "externalCancelPenaltyCurr": "",
        "stopSale": "",
        "StopSaleDateBeg": null,
        "StopSaleDateEnd": null,
        "stopSpog": "",
        "spoValid": "20261016",
        "spoDateEnd": "20270331",
        "packetType": 0,
        "hotelUrl": "https://kompastour.com/hotel_redirect.php?redirect_url=/uae/dubai/la_quinta_bywyndham_jumeirah/",
        "attributes": [],
        "listTime": "",
        "bron": true,
        "momentConfirm": "",
        "crossTour": 0,
        "best": 0,
        "stats": "1",
        "color": "white",
        "freights": {
          "econom": {
            "in": "Y",
            "class": "",
            "out": "Y"
          },
          "busines": {
            "in": "N",
            "class": "",
            "out": "N"
          },
          "comfort": {
            "in": "N",
            "class": "",
            "out": "N"
          },
          "premium": {
            "in": "N",
            "class": "",
            "out": "N"
          }
        },
        "stateFromKey": 8,
        "townFromKey": 912,
        "stateKey": 23,
        "note": "",
        "from_the_best": 0,
        "roomNote": "",
        "packetAttributes": [],
        "freightExternal": "Y",
        "grouped": 1,
        "external": 0,
        "transportCodeKey": 1,
        "HotelLatitude": "",
        "HotelLongitude": "",
        "hotelRegistryCode": "",
        "hotelRegistryUrl": "",
        "hotelRegistryDate": null,
        "flightData": "",
        "programTypeIcon": "0",
        "programTypeNote": ""
      }
    ],
    "searchKey": "",
    "part": "1",
    "pager": {
      "current": 1,
      "total": 6
    },
    "freights": {
      "econom": "1",
      "busines": "",
      "comfort": "",
      "premium": ""
    },
    "surcharge": ""
  }
}
```

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.recheck.json`:

```json
{
  "SearchTour_PRICES": {
    "prices": [
      {
        "id": "0x430A000000080000000390000000170000050800000005059AE384B4E5000000019F01070000841C00000053000013620000000800000000000000000000000100000000B4EC0000070000000000E893100000000202020000636363B4E50000B4EC000002000000000F000000000000000000000000000000000000000000000000000004D8",
        "checkIn": "20261016",
        "checkOut": "20261023",
        "nights": 7,
        "hnights": 7,
        "adult": 2,
        "child": 0,
        "infant": 0,
        "childNoBed": 0,
        "tour": "AE: Дубай из Бишкека (GDS: Flydubai)",
        "tourAlt": "AE: Дубай из Бишкека (GDS: Flydubai)",
        "tourKey": 1288,
        "tourRequest": 1,
        "tourUrl": "",
        "programType": "Стандарт",
        "programTypeAlt": "",
        "programTypeKey": 1,
        "programTypeUrl": "",
        "programTypeOld": "",
        "programTypeOldAlt": "",
        "programTypeOldKey": "",
        "programTypeOldUrl": "",
        "partnerIncoming": "TOUROPERATOR KOMPAS TOO",
        "partnerIncomingAlt": "TOUROPERATOR KOMPAS TOO",
        "partnerIncomingKey": 1,
        "town": "Sharjah",
        "townAlt": "Sharjah",
        "townKey": 121,
        "hotel": "Red Castle Hotel*",
        "hotelAlt": "Red Castle Hotel*",
        "hotelKey": 33820,
        "hotelAvailability": "RRRR",
        "star": "4*",
        "starAlt": "4*",
        "starKey": 4,
        "starGroup": "4*",
        "starGroupAlt": "4*",
        "starGroupKey": 10002,
        "meal": "ROOM ONLY",
        "mealAlt": "ROOM ONLY",
        "mealKey": 8,
        "mealNote": "",
        "mealUrl": "",
        "mealGroup": "ROOM ONLY",
        "mealGroupAlt": "ROOM ONLY",
        "mealGroupKey": 10004,
        "room": "DELUXE SUITE",
        "roomAlt": "DELUXE SUITE",
        "roomKey": 83,
        "htPlace": "2ADL",
        "htPlaceAlt": "2ADL",
        "htPlaceKey": 4962,
        "priceOld": "",
        "price": "1524.2",
        "currency": "USD",
        "currencyKey": 2,
        "convertedPriceOld": "",
        "convertedPrice": "1524 USD",
        "convertedCurrencyKey": 2,
        "convertedCurrency": "USD",
        "convertedPriceNumber": 1524,
        "spo": "DXB_BSZ_578-FZ-G+ GDS",
        "spoKey": 106241,
        "spoNote": "",
        "spoMaxCommission": "",
        "spoFixCommission": "",
        "spoAddCommission": "",
        "spoEarlyBooking": 0,
        "externalCancelDate": null,
        "externalCancelPenalty": "",
        "externalCancelPenaltyCurr": "",
        "stopSale": "",
        "StopSaleDateBeg": null,
        "StopSaleDateEnd": null,
        "stopSpog": "",
        "spoValid": "20261016",
        "spoDateEnd": "20270331",
        "packetType": 0,
        "hotelUrl": "https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/",
        "attributes": [
          {
            "id": 59,
            "name": "Family",
            "icon": 1,
            "note": "",
            "Hotel": 33820,
            "Version": "5304065032"
          },
          {
            "id": 1000152,
            "name": "2-я береговая линия",
            "icon": 1,
            "note": "",
            "Hotel": 33820,
            "Version": "2713872077"
          }
        ],
        "listTime": "",
        "bron": true,
        "momentConfirm": "",
        "crossTour": 0,
        "best": 0,
        "stats": "1",
        "color": "white",
        "freights": {
          "econom": {
            "in": "Y",
            "class": "",
            "out": "Y"
          },
          "busines": {
            "in": "N",
            "class": "",
            "out": "N"
          },
          "comfort": {
            "in": "N",
            "class": "",
            "out": "N"
          },
          "premium": {
            "in": "N",
            "class": "",
            "out": "N"
          }
        },
        "stateFromKey": 8,
        "townFromKey": 912,
        "stateKey": 23,
        "note": "",
        "from_the_best": 0,
        "roomNote": "",
        "packetAttributes": [],
        "freightExternal": "Y",
        "grouped": 1,
        "external": 0,
        "transportCodeKey": 1,
        "HotelLatitude": "",
        "HotelLongitude": "",
        "hotelRegistryCode": "",
        "hotelRegistryUrl": "",
        "hotelRegistryDate": null,
        "flightData": "",
        "programTypeIcon": "0",
        "programTypeNote": ""
      },
      {
        "id": "0x430A000000080000000390000000170000050800000005059AE2ABB4E5000000019F01070000841C00000053000013620000000400000000000000000000000100000000B4EC0000070000000000F52C100000000202020000636363B4E50000B4EC000002000000000F000000000000000000000000000000000000000000000000000004D8",
        "checkIn": "20261016",
        "checkOut": "20261023",
        "nights": 7,
        "hnights": 7,
        "adult": 2,
        "child": 0,
        "infant": 0,
        "childNoBed": 0,
        "tour": "AE: Дубай из Бишкека (GDS: Flydubai)",
        "tourAlt": "AE: Дубай из Бишкека (GDS: Flydubai)",
        "tourKey": 1288,
        "tourRequest": 1,
        "tourUrl": "",
        "programType": "Стандарт",
        "programTypeAlt": "",
        "programTypeKey": 1,
        "programTypeUrl": "",
        "programTypeOld": "",
        "programTypeOldAlt": "",
        "programTypeOldKey": "",
        "programTypeOldUrl": "",
        "partnerIncoming": "TOUROPERATOR KOMPAS TOO",
        "partnerIncomingAlt": "TOUROPERATOR KOMPAS TOO",
        "partnerIncomingKey": 1,
        "town": "Sharjah",
        "townAlt": "Sharjah",
        "townKey": 121,
        "hotel": "Red Castle Hotel*",
        "hotelAlt": "Red Castle Hotel*",
        "hotelKey": 33820,
        "hotelAvailability": "RRRR",
        "star": "4*",
        "starAlt": "4*",
        "starKey": 4,
        "starGroup": "4*",
        "starGroupAlt": "4*",
        "starGroupKey": 10002,
        "meal": "BB",
        "mealAlt": "BB",
        "mealKey": 4,
        "mealNote": "",
        "mealUrl": "",
        "mealGroup": "BB",
        "mealGroupAlt": "BB",
        "mealGroupKey": 10003,
        "room": "DELUXE SUITE",
        "roomAlt": "DELUXE SUITE",
        "roomKey": 83,
        "htPlace": "2ADL",
        "htPlaceAlt": "2ADL",
        "htPlaceKey": 4962,
        "priceOld": "",
        "price": "1606.76",
        "currency": "USD",
        "currencyKey": 2,
        "convertedPriceOld": "",
        "convertedPrice": "1607 USD",
        "convertedCurrencyKey": 2,
        "convertedCurrency": "USD",
        "convertedPriceNumber": 1607,
        "spo": "DXB_BSZ_578-FZ-G+ GDS",
        "spoKey": 106241,
        "spoNote": "",
        "spoMaxCommission": "",
        "spoFixCommission": "",
        "spoAddCommission": "",
        "spoEarlyBooking": 0,
        "externalCancelDate": null,
        "externalCancelPenalty": "",
        "externalCancelPenaltyCurr": "",
        "stopSale": "",
        "StopSaleDateBeg": null,
        "StopSaleDateEnd": null,
        "stopSpog": "",
        "spoValid": "20261016",
        "spoDateEnd": "20270331",
        "packetType": 0,
        "hotelUrl": "https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/",
        "attributes": [
          {
            "id": 59,
            "name": "Family",
            "icon": 1,
            "note": "",
            "Hotel": 33820,
            "Version": "5304065032"
          },
          {
            "id": 1000152,
            "name": "2-я береговая линия",
            "icon": 1,
            "note": "",
            "Hotel": 33820,
            "Version": "2713872077"
          }
        ],
        "listTime": "",
        "bron": true,
        "momentConfirm": "",
        "crossTour": 0,
        "best": 0,
        "stats": "1",
        "color": "white",
        "freights": {
          "econom": {
            "in": "Y",
            "class": "",
            "out": "Y"
          },
          "busines": {
            "in": "N",
            "class": "",
            "out": "N"
          },
          "comfort": {
            "in": "N",
            "class": "",
            "out": "N"
          },
          "premium": {
            "in": "N",
            "class": "",
            "out": "N"
          }
        },
        "stateFromKey": 8,
        "townFromKey": 912,
        "stateKey": 23,
        "note": "",
        "from_the_best": 0,
        "roomNote": "",
        "packetAttributes": [],
        "freightExternal": "Y",
        "grouped": 1,
        "external": 0,
        "transportCodeKey": 1,
        "HotelLatitude": "",
        "HotelLongitude": "",
        "hotelRegistryCode": "",
        "hotelRegistryUrl": "",
        "hotelRegistryDate": null,
        "flightData": "",
        "programTypeIcon": "0",
        "programTypeNote": ""
      }
    ],
    "searchKey": "",
    "part": "",
    "pager": {
      "current": 1,
      "total": 1
    },
    "freights": {
      "econom": "1",
      "busines": "",
      "comfort": "",
      "premium": ""
    },
    "surcharge": ""
  }
}
```

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.beyond-last-page.json`:

```json
{
  "SearchTour_PRICES": {
    "prices": [],
    "searchKey": ""
  }
}
```

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.error-101.json`:

```json
{
  "SearchTour_PRICES": {
    "prices": [],
    "searchKey": "",
    "part": "1",
    "error": 101,
    "errorParam": 31,
    "pager": {
      "current": 1,
      "total": 0
    }
  }
}
```

Создайте `apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.error-5000033.json`:

```json
{
  "SearchTour_PRICES": {
    "error": 5000033,
    "message": "Search is unavailable for this route"
  }
}
```

Замените содержимое `apps/api/test/support/fake-samo-server.ts` целиком на:

```ts
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** `apps/api/test/fixtures/samo`: `<Action>.json` per method (see the README there). */
export const SAMO_FIXTURES_DIR = path.resolve(import.meta.dirname, '../fixtures/samo');

/** Live answers of Kompas, trimmed and without anything secret (the README of the folder above). */
export const KOMPAS_FIXTURES_DIR = path.join(SAMO_FIXTURES_DIR, 'kompas');

export interface FakeSamoOptions {
  /** Where the `<Action>.json` answers come from: SAMO_FIXTURES_DIR by default. */
  fixturesDir?: string;
}

/** The installation's path on the fake server: the client must keep the path of its base URL. */
const BASE_PATH = '/samo';
const ENDPOINT = `${BASE_PATH}/export/default.php`;

/** What a test can make the server answer for one method, instead of its fixture. */
export interface FakeSamoReply {
  /** Before anything is sent. */
  delayMs?: number;
  /** HTTP status; 200 by default. */
  status?: number;
  /** A SAMO error code: answers `{"<Action>":{"error":code,"action":"<Action>","message":…}}`. */
  samoError?: number;
  /** The message that goes with `samoError`. */
  message?: string;
  /** A body sent as JSON. */
  json?: unknown;
  /** A body sent as is, with `contentType`. */
  raw?: string | Buffer;
  contentType?: string;
  /** Send `raw` in pieces of this many bytes, `chunkDelayMs` apart; no Content-Length unless `headers` declares one. */
  chunkBytes?: number;
  chunkDelayMs?: number;
  /** Extra response headers (a redirect's Location; with `chunkBytes`, a declared Content-Length). */
  headers?: Record<string, string>;
}

/**
 * An answer worked out per request from its parameters (`TOWNFROMINC`, `STATEINC`, …): a test that
 * needs a different directory per departure city or country. It runs after the token check.
 */
export type FakeSamoResponder = (params: Record<string, string>) => FakeSamoReply;

/** A request as the server saw it, without the token. */
export interface FakeSamoRequest {
  action: string;
  /** Every query parameter except `oauth_token`, decoded. */
  params: Record<string, string>;
  /** The query string as sent, with the token's value cut out. */
  rawQuery: string;
  /** The whole answer was written (false: the client went away first). */
  finished: boolean;
  /** The connection of this request is closed (answered in full, or the client went away). */
  closed: boolean;
}

/**
 * A stand-in for a supplier's SAMO Online API on 127.0.0.1 and a random port. It checks the fixed
 * parameters and the token like SAMO does (a wrong or missing token gets HTTP 403 with the
 * documented text), answers each method from its fixture (the derived ones, or the live samples of
 * Kompas: `fixturesDir`) or from what the test scripted, and records requests without the token.
 */
export class FakeSamoServer {
  readonly requests: FakeSamoRequest[] = [];
  /** Requests being answered right now, and the most there ever were at once. */
  inFlight = 0;
  maxInFlight = 0;
  readonly #replies = new Map<string, FakeSamoReply | FakeSamoResponder>();
  /** Bumped by `reset`: a request from before it no longer counts in `inFlight` when it closes. */
  #generation = 0;

  private constructor(
    private readonly server: Server,
    private readonly token: string,
    readonly baseUrl: string,
    private readonly fixturesDir: string,
  ) {}

  static async start(token: string, options: FakeSamoOptions = {}): Promise<FakeSamoServer> {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const fake = new FakeSamoServer(
      server,
      token,
      `http://127.0.0.1:${port}${BASE_PATH}`,
      options.fixturesDir ?? SAMO_FIXTURES_DIR,
    );
    server.on('request', (req, res) => {
      fake.handle(req, res).catch(() => res.destroy());
    });
    return fake;
  }

  /**
   * From now on (until `reset`), `action` gets this answer instead of its fixture; a function gets
   * each request's parameters and returns the answer to it.
   */
  reply(action: string, reply: FakeSamoReply | FakeSamoResponder): void {
    this.#replies.set(action, reply);
  }

  /** Forgets scripted answers and recorded requests, and stops counting earlier requests. */
  reset(): void {
    this.#replies.clear();
    this.requests.length = 0;
    this.#generation += 1;
    this.inFlight = 0;
    this.maxInFlight = 0;
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      this.server.close((error) => (error ? reject(error) : resolve())),
    );
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://fake-samo');
    if (url.pathname !== ENDPOINT) return send(res, 404, 'text/plain', 'Not Found');
    const query = url.searchParams;
    const action = query.get('action') ?? '';
    const params = Object.fromEntries([...query].filter(([name]) => name !== 'oauth_token'));
    const record: FakeSamoRequest = {
      action,
      params,
      rawQuery: url.search.replace(/oauth_token=[^&]*/, 'oauth_token=…'),
      finished: false,
      closed: false,
    };
    this.requests.push(record);
    this.inFlight += 1;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    const generation = this.#generation;
    res.on('close', () => {
      if (generation === this.#generation) this.inFlight -= 1;
      record.finished = res.writableFinished;
      record.closed = true;
    });

    if (query.get('samo_action') !== 'api' || query.get('version') !== '1.0') {
      return sendJson(res, 400, { error: 'unknown samo_action or version' });
    }
    if (query.get('type') !== 'json') {
      return sendJson(res, 400, { error: 'this fake answers type=json only' });
    }
    const token = query.get('oauth_token');
    if (token === null || token === '') return sendJson(res, 403, { error: 'apiKey not provided' });
    if (token !== this.token) return sendJson(res, 403, { error: 'apiKey provided, but invalid' });

    const scripted = this.#replies.get(action);
    const reply = typeof scripted === 'function' ? scripted(params) : (scripted ?? {});
    if (reply.delayMs) await sleep(reply.delayMs);
    if (res.destroyed) return;
    const status = reply.status ?? 200;
    if (reply.samoError !== undefined) {
      return sendJson(res, status, {
        [action]: { error: reply.samoError, action, message: reply.message ?? 'error' },
      });
    }
    if (reply.json !== undefined) return sendJson(res, status, reply.json, reply.headers);
    if (reply.raw !== undefined) {
      const type = reply.contentType ?? 'text/plain; charset=utf-8';
      if (reply.chunkBytes) return sendChunked(res, status, type, reply);
      return send(res, status, type, reply.raw, reply.headers);
    }
    const fixture = await readFile(
      path.join(this.fixturesDir, `${path.basename(action)}.json`),
    ).catch(() => undefined);
    if (fixture === undefined) return sendJson(res, 400, { error: `no fixture for ${action}` });
    return send(res, status, 'application/json; charset=utf-8', fixture, reply.headers);
  }
}

function send(
  res: ServerResponse,
  status: number,
  contentType: string,
  body: string | Buffer,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, {
    ...headers,
    'content-type': contentType,
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers?: Record<string, string>,
): void {
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(body), headers);
}

/** Streams the body piece by piece; stops as soon as the client goes away. */
async function sendChunked(
  res: ServerResponse,
  status: number,
  contentType: string,
  reply: FakeSamoReply,
): Promise<void> {
  const body = Buffer.from(reply.raw ?? '');
  const size = reply.chunkBytes ?? body.length;
  res.writeHead(status, { ...reply.headers, 'content-type': contentType });
  for (let offset = 0; offset < body.length; offset += size) {
    if (res.destroyed) return;
    res.write(body.subarray(offset, offset + size));
    if (reply.chunkDelayMs) await sleep(reply.chunkDelayMs);
  }
  if (!res.destroyed) res.end();
}
```

Замените содержимое `apps/api/test/fixtures/samo/README.md` целиком на:

```markdown
# Ответы SAMO для тестов

Тестовый сервер SAMO (`../../support/fake-samo-server.ts`) отдаёт файл `<Action>.json` на запрос `action=<Action>`, если тест не задал ответ сам: из этой папки или, если тест так сказал (`FakeSamoServer.start(token, { fixturesDir: KOMPAS_FIXTURES_DIR })`), из папки `kompas/`.

Здесь два вида образцов:

- **производные** — файлы этой папки: собраны из примеров официальной документации SAMO (`docs/discovery/samples/samo-docs/`), а не получены от поставщиков. На них написаны тесты частей 1–6, поэтому они остаются как есть; где живые ответы оказались другими, это сказано ниже, в «Живые ответы Kompas»;
- **живые** — папка `kompas/`: ответы API Kompas, полученные с сервера 2026-10-08 (часть 7 этапа 2), сокращены до нескольких строк. Образцов Crystal Bay пока нет: у её токена ещё нет IP сервера.

## Живые ответы Kompas (`kompas/`)

Запросы — с города вылета Бишкек (`912`). Значения — как пришли (числа числами, пустые поля пустыми строками или `null`), без изменений, кроме сокращения: в образцах нет токена, адреса API и персональных данных (справочники и цены их не содержат), а `id` цены — внутренний ключ SAMO, не секрет.

| Файл                                      | Запрос                                                                                                          | Что оставлено                                                                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `SearchTour_TOWNFROMS.json`               | без параметров (40 городов)                                                                                     | Вена, Гянджа, Бишкек, Ош: `name` по-русски, `nameAlt` латиницей или тот же, что `name`                                                    |
| `SearchTour_STATES.json`                  | `TOWNFROMINC=912` (14 стран)                                                                                    | Азербайджан, ОАЭ, Турция                                                                                                                  |
| `SearchTour_TOWNS.json`                   | Турция (`STATEINC=17`, 38 курортов)                                                                             | первые 4                                                                                                                                  |
| `SearchTour_MEALS.json`                   | Турция                                                                                                          | все 6 групп питания                                                                                                                       |
| `SearchTour_HOTELS.json`                  | Таиланд (`STATEINC=28`, 967 отелей)                                                                             | два отеля с координатами (строки `"7.8901"`) и два без них (`""`)                                                                         |
| `SearchTour_CURRENCIES.json`              | ОАЭ (`STATEINC=23`)                                                                                             | все 3 валюты: KZT (`selected: 1`), USD, KGS                                                                                               |
| `SearchTour_PRICES.json`                  | ОАЭ, вылет 15–21.10.2026, 7 ночей, 2 взрослых, `CURRENCY=2` (USD), `PARTITION_PRICE=32`, `SORT=ASC`, страница 1 | первые 3 цены из 100 на странице; верхний уровень целиком (`pager: {current: 1, total: 6}`, `part`, `searchKey`, `freights`, `surcharge`) |
| `SearchTour_PRICES.recheck.json`          | перепроверка первой цены поиска: тот же запрос на её дату, ночи и отель (`HOTELS=33820`), `PARTITION_PRICE=63`  | 2 строки из 4 (то же предложение — `id` в двух знаках отличается от `id` в поиске — и тот же номер с другим питанием)                     |
| `SearchTour_PRICES.beyond-last-page.json` | `PRICEPAGE=7` при `pager.total = 6`                                                                             | ответ целиком: `prices` пуст, ошибки нет                                                                                                  |
| `SearchTour_PRICES.error-101.json`        | 90 дней и 1–21 ночь                                                                                             | ответ целиком; пришёл с HTTP 200                                                                                                          |
| `SearchTour_PRICES.error-5000033.json`    | `STATEINC=999999`                                                                                               | ответ целиком; пришёл с HTTP 422                                                                                                          |

Чем живые ответы отличаются от производных образцов: `name` — по-русски, `nameAlt` — латиницей (у отелей и питания оба одинаковые); id, ключи и ночи — числа, цены и координаты — строки (`"1524.2"`, `"7.8901"`); `bron` — `true`, `stopSale` — `""`, `grouped` — `1`; у цены `id` длиной 270 символов; в ответе цен есть `pager`.

## Как XML-пример становится JSON

JSON-пример в документации есть только у `SearchTour_TOWNFROMS`. Для остальных справочников JSON собран из XML-примера страницы метода по правилу, которое документация показывает для JSON (страницы `onlinest:api` и `onlinest:api:processing`; справочник, раздел 1):

- список `<items><item>…</item></items>` — массив объектов прямо под именем метода, без обёртки `items`; вложенный список (`<districts><items>…`) — массив под именем элемента, пустой элемент списка (`<districts></districts>`) — пустой массив;
- каждое значение — строка, как в JSON-примере `SearchTour_TOWNFROMS` (`"id": "2"`); пустой элемент (`<restrict></restrict>`, `<latitude/>`) — пустая строка `""`;
- порядок элементов и полей — как в XML; комментарии XML (`<!-- Доступно с версии … -->`) не переносятся.

| Файл                         | Источник                                                                                                                       | Что изменено                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SearchTour_TOWNFROMS.json`  | `docs/discovery/samples/samo-docs/SearchTour_TOWNFROMS.api-page.json` — пример «Формат ответа» JSON со страницы `onlinest:api` | только отступы (Prettier); данные те же. Поля `stateFromKey` и `stateFromName` из XML-примера страницы метода (`SearchTour_TOWNFROMS.doc.xml`) не добавлены: какой набор полей отдают поставщики, покажет часть 7                                                                                                                                                                                                                                   |
| `SearchTour_STATES.json`     | `SearchTour_STATES.doc.xml` (страница `onlinest:api:searchtour:states`)                                                        | XML → JSON по правилу выше. `nameAlt` в примере нет: `name` здесь по-русски                                                                                                                                                                                                                                                                                                                                                                         |
| `SearchTour_TOWNS.json`      | `SearchTour_TOWNS.doc.xml` (`onlinest:api:searchtour:towns`)                                                                   | XML → JSON по правилу выше                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `SearchTour_MEALS.json`      | `SearchTour_MEALS.doc.xml` (`onlinest:api:searchtour:meals`)                                                                   | XML → JSON по правилу выше                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `SearchTour_HOTELS.json`     | `SearchTour_HOTELS.doc.xml` (`onlinest:api:searchtour:hotels`)                                                                 | XML → JSON по правилу выше. В XML-примере ошибка — `<registry_date>20260403</registry_url>`: перенесено как поле `registry_date` со значением `"20260403"`. Поля `registry_*` есть не у всех отелей — у остальных ключа нет, как в XML (справочник, вопрос 21)                                                                                                                                                                                      |
| `SearchTour_CURRENCIES.json` | `SearchTour_CURRENCIES.doc.xml` (`onlinest:api:searchtour:currencies`)                                                         | XML → JSON по правилу выше; вложенный список `<rates><rate>` — массив `rates`                                                                                                                                                                                                                                                                                                                                                                       |
| `SearchTour_PRICES.json`     | `SearchTour_PRICES.doc.xml` (`onlinest:api:searchtour:prices`)                                                                 | XML → JSON по правилу выше, но значение под именем метода — объект: список `<prices><price>` — массив `prices` (как во фрагменте JSON release notes 2025.11: `prices` рядом с `part`, `surcharge`, `freights`); `<attributes><attribute>` — массив `attributes`, `<freights>` — вложенные объекты (`econom.in`, `busines.surcharge.total.price`); `&amp;` в `hotelUrl` — `&`. Даты примера — 2014 год: тесты, которым важна дата, задают ответ сами |

Большие справочники (тысячи отелей на направление) в файлы не кладутся: тесты синхронизации и объёма строят их сами.
```

- [ ] **Step 5: Убедиться, что тест проходит**

Run: `pnpm test`

Expected: PASS. `Test Files  109 passed (109)` и `Tests  1551 passed (1551)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  109 passed (109)` и `Tests  1551 passed (1551)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/test
git commit -m "test(samo): live answers of Kompas for the fake SAMO server" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Названия справочников

Показывается название, написанное кириллицей, — у Kompas это `name`, в примере документации `nameAlt`; второе остаётся латинским, только если отличается и само не кириллица.

**Files:**
- Modify: `apps/api/src/suppliers/samo/samo-adapter.ts` (весь файл: `samoNames` вместо `names`, комментарий `NAMES`)
- Modify: `apps/api/src/suppliers/samo/samo-reference.spec.ts` (весь файл: `samoNames` — 8 случаев)
- Modify: `apps/api/test/samo-adapter-reference.int-spec.ts` (весь файл: у питания и отелей примера документации оба названия одинаковые — латинского нет)
- Modify: `apps/api/test/samo-live-samples.int-spec.ts` (весь файл: тест названий живых справочников)

**Interfaces:**
- Consumes (часть 2): `SamoAdapter`, `SupplierDeparture` и другие строки каталога (`name`, `latinName?`); (Task 1): живые образцы.
- Produces: `samoNames(entry): { name; latinName? }`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/suppliers/samo/samo-reference.spec.ts` целиком на:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import {
  HotelSchema,
  MealSchema,
  samoNames,
  StatesSchema,
  TownFromsSchema,
  TownSchema,
  unreadableRowsAllowed,
} from './samo-adapter.js';

/** The derived answers of the fake SAMO server (`apps/api/test/fixtures/samo`, see its README). */
const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../../test/fixtures/samo');

function fixture(action: string): unknown {
  const body = JSON.parse(
    readFileSync(path.join(FIXTURES_DIR, `${action}.json`), 'utf8'),
  ) as Record<string, unknown>;
  return body[action];
}

const parse = <S extends z.ZodType>(schema: S, value: unknown): z.output<S> => schema.parse(value);
const rows = <S extends z.ZodType>(schema: S, value: unknown): z.output<S>[] =>
  z.array(schema).parse(value);

/** Each directory schema reads the example of its method page as the fixture carries it. */
describe('SAMO directory schemas on the documentation examples', () => {
  it('SearchTour_TOWNFROMS (onlinest:api)', () => {
    expect(parse(TownFromsSchema, fixture('SearchTour_TOWNFROMS'))).toEqual([
      { id: '2', name: 'Moscow', nameAlt: 'Москва' },
      { id: '16', name: 'St. Peterburg', nameAlt: 'Санкт-Петербург' },
    ]);
  });

  it('SearchTour_STATES (onlinest:api:searchtour:states): Russian name, no nameAlt', () => {
    expect(parse(StatesSchema, fixture('SearchTour_STATES'))).toEqual([
      { id: '1867', name: 'Таиланд' },
      { id: '6', name: 'Турция' },
    ]);
  });

  it('SearchTour_TOWNS (onlinest:api:searchtour:towns)', () => {
    expect(rows(TownSchema, fixture('SearchTour_TOWNS'))).toEqual([
      { id: '14', name: 'Abu-Dhabi', nameAlt: 'Абу Даби' },
      { id: '5', name: 'Antalya', nameAlt: 'Анталия' },
      { id: '4302', name: 'Belek', nameAlt: 'Белек' },
      { id: '6', name: 'Kemer', nameAlt: 'Кемер' },
    ]);
  });

  it('SearchTour_MEALS (onlinest:api:searchtour:meals): meal groups', () => {
    expect(rows(MealSchema, fixture('SearchTour_MEALS'))).toEqual([
      { id: '126', name: 'AI', nameAlt: 'AI' },
      { id: '2', name: 'BB', nameAlt: 'BB' },
      { id: '3', name: 'FB', nameAlt: 'FB' },
      { id: '124', name: 'HB', nameAlt: 'HB' },
    ]);
  });

  it('SearchTour_HOTELS (onlinest:api:searchtour:hotels): empty coordinates are absent', () => {
    expect(rows(HotelSchema, fixture('SearchTour_HOTELS'))).toEqual([
      {
        id: '16531',
        name: 'Adora Golf Resort',
        nameAlt: 'Adora Golf Resort',
        townKey: '4302',
        star: '*****',
        starKey: '5',
        starGroupList: ['484'],
        latitude: 36.574455,
        longitude: 30.582117,
      },
      {
        id: '4',
        name: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        nameAlt: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        townKey: '5',
        star: 'HV-1',
        starKey: '6',
        starGroupList: ['14'],
      },
      {
        id: '7',
        name: 'La Perla Beldibi (Kem)',
        nameAlt: 'La Perla Beldibi (Kem)',
        townKey: '6',
        star: '****',
        starKey: '4',
        starGroupList: ['4'],
      },
      {
        id: '5',
        name: 'Lara World (Ant)',
        nameAlt: 'Lara World (Ant)',
        townKey: '5',
        star: '****',
        starKey: '4',
        starGroupList: ['4'],
      },
    ]);
  });
});

describe('samoNames: the Russian name to show and the Latin one', () => {
  it.each([
    [
      'the live form: Russian name, Latin nameAlt',
      'Бишкек',
      'BISHKEK',
      { name: 'Бишкек', latinName: 'BISHKEK' },
    ],
    [
      'the documented form: Latin name, Russian nameAlt',
      'Moscow',
      'Москва',
      { name: 'Москва', latinName: 'Moscow' },
    ],
    ['the same text in both', 'Гянджа', 'Гянджа', { name: 'Гянджа' }],
    ['the same Latin text in both', 'AMATA PATONG', 'AMATA PATONG', { name: 'AMATA PATONG' }],
    ['no nameAlt', 'Турция', undefined, { name: 'Турция' }],
    ['an empty nameAlt', 'Турция', '', { name: 'Турция' }],
    ['two Latin names', 'Turkiye', 'Turkey', { name: 'Turkiye', latinName: 'Turkey' }],
    ['two different Russian names', 'Анталия', 'Анталья', { name: 'Анталия' }],
  ])('%s', (_case, name, nameAlt, expected) => {
    expect(samoNames({ name, nameAlt })).toEqual(expected);
  });
});

describe('the departure cities and the countries are read strictly', () => {
  it.each([
    ['a negative id', { id: '-1', name: 'Москва' }],
    ['an id that is not a number', { id: 'two', name: 'Москва' }],
    ['an empty name', { id: '2', name: ' ' }],
  ])('refuses %s', (_case, item) => {
    expect(TownFromsSchema.safeParse([item]).success).toBe(false);
    expect(StatesSchema.safeParse([item]).success).toBe(false);
  });
});

describe('a SearchTour_HOTELS row', () => {
  const hotel = { id: '1', name: 'Hotel', townKey: '5' };

  it('needs only the id, the name and the resort', () => {
    expect(parse(HotelSchema, hotel)).toEqual({
      id: '1',
      name: 'Hotel',
      townKey: '5',
      starGroupList: [],
    });
  });

  it('takes the strict types of newer versions: numbers for ids and coordinates', () => {
    expect(
      parse(HotelSchema, {
        id: 1,
        name: 'Hotel',
        townKey: 5,
        starKey: 4,
        starGroupList: 4,
        latitude: 36.5,
        longitude: 30,
      }),
    ).toEqual({
      id: '1',
      name: 'Hotel',
      townKey: '5',
      starKey: '4',
      starGroupList: ['4'],
      latitude: 36.5,
      longitude: 30,
    });
  });

  it('reads null, empty and malformed optional fields as absent', () => {
    expect(
      parse(HotelSchema, {
        ...hotel,
        nameAlt: 7,
        star: '',
        starKey: '-4',
        starGroupList: null,
        latitude: '43,123',
        longitude: { degrees: 30 },
      }),
    ).toEqual({ id: '1', name: 'Hotel', townKey: '5', starGroupList: [] });
  });

  it.each([
    ['484', ['484']],
    ['4,14', ['4', '14']],
    ['4,14,', ['4', '14']],
    [' 4; 14 ', ['4', '14']],
    ['14,4,4', ['4', '14']],
    ['', []],
  ])('reads the category groups %j as %j', (list, keys) => {
    expect(parse(HotelSchema, { ...hotel, starGroupList: list }).starGroupList).toEqual(keys);
  });

  it.each([
    ['a resort that is not a number', { ...hotel, townKey: 'Belek' }, ['townKey']],
    ['a missing resort', { id: '1', name: 'Hotel' }, ['townKey']],
    ['a negative id', { ...hotel, id: -1 }, ['id']],
    ['an empty name', { ...hotel, name: ' ' }, ['name']],
  ])('refuses %s', (_case, item, where) => {
    const result = HotelSchema.safeParse(item);

    expect(result.success).toBe(false);
    expect(result.error!.issues[0]!.path).toEqual(where);
  });
});

describe('unreadableRowsAllowed', () => {
  it.each([
    [0, 1],
    [15, 1],
    [250, 2],
    [2_000, 20],
    [5_000, 50],
    [100_000, 50],
  ])('lets %d rows have %d unreadable', (rowCount, allowed) => {
    expect(unreadableRowsAllowed(rowCount)).toBe(allowed);
  });
});
```

Замените содержимое `apps/api/test/samo-adapter-reference.int-spec.ts` целиком на:

```ts
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SAMO_HOTELS_TIMEOUT_MS, SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import {
  SAMO_TRANSPORT_DEFAULTS,
  SamoTransport,
  type SupplierLogger,
} from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

const TOKEN = 'fake-samo-token-reference';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** The SupplierError a call rejected with (any other rejection fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

/** The method parameters of a request: what the transport adds itself is left out. */
function methodParams(params: Record<string, string>): Record<string, string> {
  const own = { ...params };
  for (const name of ['samo_action', 'version', 'type', 'action']) delete own[name];
  return own;
}

describe('SamoAdapter directories of a departure city and a country', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
      }),
    );
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('lists the countries of a departure city from SearchTour_STATES', async () => {
    const countries = await adapter.listCountries('2');

    expect(countries).toEqual([
      { externalId: '1867', name: 'Таиланд' },
      { externalId: '6', name: 'Турция' },
    ]);
    expect(fake.requests.map((request) => request.action)).toEqual(['SearchTour_STATES']);
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2' });
  });

  it('lists the resorts of a country from SearchTour_TOWNS, Russian names first', async () => {
    const resorts = await adapter.listResorts('2', '6');

    expect(resorts.skipped).toBe(0);
    expect(resorts.items).toEqual([
      { externalId: '14', countryExternalId: '6', name: 'Абу Даби', latinName: 'Abu-Dhabi' },
      { externalId: '5', countryExternalId: '6', name: 'Анталия', latinName: 'Antalya' },
      { externalId: '4302', countryExternalId: '6', name: 'Белек', latinName: 'Belek' },
      { externalId: '6', countryExternalId: '6', name: 'Кемер', latinName: 'Kemer' },
    ]);
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2', STATEINC: '6' });
  });

  it('lists the meal groups of a country from SearchTour_MEALS, one name when both are the same', async () => {
    const meals = await adapter.listMeals('2', '6');

    expect(meals.items).toEqual([
      { externalId: '126', name: 'AI' },
      { externalId: '2', name: 'BB' },
      { externalId: '3', name: 'FB' },
      { externalId: '124', name: 'HB' },
    ]);
    expect(fake.requests[0]).toMatchObject({ action: 'SearchTour_MEALS' });
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2', STATEINC: '6' });
  });

  it('lists the hotels of a country from SearchTour_HOTELS with category, groups and place', async () => {
    const hotels = await adapter.listHotels('2', '6');

    expect(hotels.skipped).toBe(0);
    expect(hotels.items).toEqual([
      {
        externalId: '16531',
        countryExternalId: '6',
        resortExternalId: '4302',
        name: 'Adora Golf Resort',
        stars: '*****',
        starKey: '5',
        starGroupKeys: ['484'],
        latitude: 36.574455,
        longitude: 30.582117,
      },
      {
        externalId: '4',
        countryExternalId: '6',
        resortExternalId: '5',
        name: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        stars: 'HV-1',
        starKey: '6',
        starGroupKeys: ['14'],
      },
      {
        externalId: '7',
        countryExternalId: '6',
        resortExternalId: '6',
        name: 'La Perla Beldibi (Kem)',
        stars: '****',
        starKey: '4',
        starGroupKeys: ['4'],
      },
      {
        externalId: '5',
        countryExternalId: '6',
        resortExternalId: '5',
        name: 'Lara World (Ant)',
        stars: '****',
        starKey: '4',
        starGroupKeys: ['4'],
      },
    ]);
    expect(methodParams(fake.requests[0]!.params)).toEqual({ TOWNFROMINC: '2', STATEINC: '6' });
  });

  it('keeps a hotel without a category, groups or a usable place', async () => {
    fake.reply('SearchTour_HOTELS', {
      json: {
        SearchTour_HOTELS: [
          { id: '1', name: 'Villa', townKey: '5', star: '', starKey: '', starGroupList: '' },
          { id: '2', name: 'Zero', townKey: '5', latitude: '0', longitude: '0' },
          { id: '3', name: 'Half', townKey: '5', latitude: '36.5', longitude: '' },
          { id: '4', name: 'Off the globe', townKey: '5', latitude: '91', longitude: '30' },
          { id: '5', name: 'Groups', townKey: '5', starGroupList: ' 4, 14 ' },
        ],
      },
    });

    const hotels = await adapter.listHotels('2', '6');

    const base = { countryExternalId: '6', resortExternalId: '5', starGroupKeys: [] };
    expect(hotels.items).toEqual([
      { ...base, externalId: '1', name: 'Villa' },
      { ...base, externalId: '2', name: 'Zero' },
      { ...base, externalId: '3', name: 'Half' },
      { ...base, externalId: '4', name: 'Off the globe' },
      { ...base, externalId: '5', name: 'Groups', starGroupKeys: ['4', '14'] },
    ]);
  });

  it('answers each departure city and country with its own directory', async () => {
    fake.reply('SearchTour_STATES', (params) => ({
      json: {
        SearchTour_STATES: [{ id: params['TOWNFROMINC'] === '2' ? '6' : '1867', name: 'Страна' }],
      },
    }));

    expect(await adapter.listCountries('2')).toEqual([{ externalId: '6', name: 'Страна' }]);
    expect(await adapter.listCountries('16')).toEqual([{ externalId: '1867', name: 'Страна' }]);
  });

  it.each([
    ['listDepartures', () => adapter.listDepartures(), 'SearchTour_TOWNFROMS', 2],
    ['listCountries', () => adapter.listCountries('2'), 'SearchTour_STATES', 2],
    ['listDepartures', () => adapter.listDepartures(), 'SearchTour_TOWNFROMS', 5000033],
    ['listCountries', () => adapter.listCountries('2'), 'SearchTour_STATES', 5000033],
  ])(
    '%s reads "nothing found" (SAMO error %i) as an empty list',
    async (_name, call, action, samoError) => {
      fake.reply(action, { samoError, message: 'no data' });

      expect(await call()).toEqual([]);
    },
  );

  it.each([
    ['listResorts', () => adapter.listResorts('2', '6'), 'SearchTour_TOWNS', 2],
    ['listMeals', () => adapter.listMeals('2', '6'), 'SearchTour_MEALS', 2],
    ['listHotels', () => adapter.listHotels('2', '6'), 'SearchTour_HOTELS', 2],
    ['listResorts', () => adapter.listResorts('2', '6'), 'SearchTour_TOWNS', 5000033],
    ['listMeals', () => adapter.listMeals('2', '6'), 'SearchTour_MEALS', 5000033],
    ['listHotels', () => adapter.listHotels('2', '6'), 'SearchTour_HOTELS', 5000033],
  ])(
    '%s reads "nothing found" (SAMO error %i) as an empty directory',
    async (_name, call, action, samoError) => {
      fake.reply(action, { samoError, message: 'no data' });

      expect(await call()).toEqual({ items: [], skipped: 0, problems: [] });
    },
  );

  it('passes the other supplier errors through', async () => {
    fake.reply('SearchTour_HOTELS', { status: 503, raw: 'Service Unavailable' });

    const error = await supplierError(adapter.listHotels('2', '6'));

    expect(error).toMatchObject({ code: 'unavailable', action: 'SearchTour_HOTELS' });
  });

  /** Fifteen hotels, the first `bad` of them without a resort. */
  const hotelsWithBadRows = (bad: number) => ({
    json: {
      SearchTour_HOTELS: Array.from({ length: 15 }, (_, index) =>
        index < bad
          ? { id: String(index + 1), name: `Hotel PERSONAL-${index}` }
          : { id: String(index + 1), name: `Hotel ${index}`, townKey: '5' },
      ),
    },
  });

  it('leaves out an unreadable hotel and keeps the rest, exactly at the threshold (1 of 15)', async () => {
    fake.reply('SearchTour_HOTELS', hotelsWithBadRows(1));

    const hotels = await adapter.listHotels('2', '6');

    expect(hotels.items).toHaveLength(14);
    expect(hotels.skipped).toBe(1);
    expect(hotels.problems).toEqual(['[0].townKey']);
  });

  it('fails with unknown at one unreadable hotel over the threshold (2 of 15, 1 allowed)', async () => {
    fake.reply('SearchTour_HOTELS', hotelsWithBadRows(2));

    const error = await supplierError(adapter.listHotels('2', '6'));

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/\(2 of 15 rows unreadable\)$/);
  });

  it('fails with unknown, naming the first field, when too many hotels are unreadable', async () => {
    fake.reply('SearchTour_HOTELS', hotelsWithBadRows(10));

    const error = await supplierError(adapter.listHotels('2', '6'));

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(
      /^unexpected answer at SearchTour_HOTELS\[0\]\.townKey: .* \(10 of 15 rows unreadable\)$/,
    );
    expect(error.message).not.toContain('PERSONAL');
  });

  it('reads the departure cities strictly: one bad row fails the call', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'Москва' },
          { id: '-3', name: 'Ош' },
        ],
      },
    });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS\[1\]\.id: /);
  });

  it('fails with unknown when a directory is not a list', async () => {
    fake.reply('SearchTour_TOWNS', { json: { SearchTour_TOWNS: { items: [] } } });

    const error = await supplierError(adapter.listResorts('2', '6'));

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNS: /);
  });

  it('gives the hotel directory a minute, more than the transport gives other calls', async () => {
    const quick = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, timeoutMs: 100 }),
      }),
    );
    fake.reply('SearchTour_HOTELS', { delayMs: 300 });
    fake.reply('SearchTour_TOWNS', { delayMs: 300 });

    expect((await quick.listHotels('2', '6')).items).toHaveLength(4);
    const error = await supplierError(quick.listResorts('2', '6'));
    expect(error).toMatchObject({ code: 'timeout', detail: 'no complete answer within 100 ms' });
    expect(SAMO_HOTELS_TIMEOUT_MS).toBe(60_000);
  });

  it.each([
    ['a departure city', () => adapter.listCountries('2&STATEINC=6'), 'TOWNFROMINC'],
    ['a country', () => adapter.listHotels('2', ''), 'STATEINC'],
  ])('refuses %s that is not a SAMO id without a request', async (_case, call, name) => {
    const error = await supplierError(call());

    expect(error.code).toBe('bad_request');
    expect(error.detail).toBe(`${name} must be a SAMO id`);
    expect(fake.requests).toEqual([]);
  });

  it('stops when the caller cancels a request in flight', async () => {
    fake.reply('SearchTour_HOTELS', { delayMs: 1_000 });
    const controller = new AbortController();
    const reason = new Error('cancelled by the caller');
    setTimeout(() => controller.abort(reason), 50);

    await expect(adapter.listHotels('2', '6', { signal: controller.signal })).rejects.toBe(reason);
  });
});
```

Замените содержимое `apps/api/test/samo-live-samples.int-spec.ts` целиком на:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { PricesAnswerSchema } from '../src/suppliers/samo/samo-prices.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { FakeSamoServer, KOMPAS_FIXTURES_DIR } from './support/fake-samo-server.js';

/*
 * The live answers of Kompas (`fixtures/samo/kompas`, see the README of `fixtures/samo`) as the
 * transport and the adapter read them: what SAMO really sends, not what its documentation shows.
 */

const TOKEN = 'fake-samo-token-live';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** A live sample of the Kompas folder, as the server sent it. */
const sample = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(KOMPAS_FIXTURES_DIR, file), 'utf8')) as unknown;

/** The SupplierError a call rejected with (any other outcome fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

describe('the live answers of Kompas', () => {
  let fake: FakeSamoServer;
  let transport: SamoTransport;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN, { fixturesDir: KOMPAS_FIXTURES_DIR });
  });

  beforeEach(() => {
    transport = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: silent,
    });
    adapter = new SamoAdapter(transport);
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('come from the Kompas folder: a plain list under the method name, numbers as numbers', async () => {
    const towns = await transport.call('SearchTour_TOWNFROMS', z.array(z.unknown()));

    expect(towns).toHaveLength(4);
    expect(towns[0]).toMatchObject({ id: 538, name: 'Вена', nameAlt: 'VIENNA', selected: 0 });
  });

  it('every directory sample is read without leaving a row out', async () => {
    const [departures, countries, resorts, meals, hotels] = await Promise.all([
      adapter.listDepartures(),
      adapter.listCountries('912'),
      adapter.listResorts('912', '17'),
      adapter.listMeals('912', '17'),
      adapter.listHotels('912', '28'),
    ]);

    expect(departures.map((one) => one.externalId)).toEqual(['538', '1512', '912', '2116']);
    expect(countries.map((one) => one.externalId)).toEqual(['61', '23', '17']);
    expect(resorts).toMatchObject({ skipped: 0, problems: [] });
    expect(resorts.items.map((one) => one.externalId)).toEqual(['95', '29', '1927', '1983']);
    expect(meals).toMatchObject({ skipped: 0, problems: [] });
    expect(meals.items).toHaveLength(6);
    expect(hotels).toMatchObject({ skipped: 0, problems: [] });
    // Two hotels have a place on the map; the other two send `""` for both coordinates.
    expect(hotels.items.map((one) => [one.externalId, one.latitude, one.longitude])).toEqual([
      ['37991', 7.8901, 98.2971],
      ['41949', 7.894899, 98.298869],
      ['45818', undefined, undefined],
      ['43932', undefined, undefined],
    ]);
  });

  it('names in Russian, with the Latin name only where the supplier has a different one', async () => {
    const [departures, countries, resorts, meals, hotels] = await Promise.all([
      adapter.listDepartures(),
      adapter.listCountries('912'),
      adapter.listResorts('912', '17'),
      adapter.listMeals('912', '17'),
      adapter.listHotels('912', '28'),
    ]);

    expect(departures).toEqual([
      { externalId: '538', name: 'Вена', latinName: 'VIENNA' },
      { externalId: '1512', name: 'Гянджа' },
      { externalId: '912', name: 'Бишкек', latinName: 'BISHKEK' },
      { externalId: '2116', name: 'Ош', latinName: 'Osh' },
    ]);
    expect(countries).toEqual([
      { externalId: '61', name: 'Азербайджан', latinName: 'Azerbaijan' },
      { externalId: '23', name: 'ОАЭ', latinName: 'UAE' },
      { externalId: '17', name: 'Турция', latinName: 'Turkey' },
    ]);
    expect(resorts.items.map(({ name, latinName }) => [name, latinName])).toEqual([
      ['Алания', 'Alanya'],
      ['Анталия', 'ANTALYA'],
      ['Демре', 'Demre'],
      ['Кунду', 'Kundu'],
    ]);
    expect(meals.items.map((meal) => meal.name)).toEqual([
      'AI',
      'BB',
      'FB',
      'HB',
      'ROOM ONLY',
      'UAI',
    ]);
    expect(meals.items.every((meal) => meal.latinName === undefined)).toBe(true);
    expect(hotels.items[0]).toEqual({
      externalId: '37991',
      countryExternalId: '28',
      resortExternalId: '1317',
      name: 'AMATA PATONG',
      stars: '4*',
      starKey: '4',
      starGroupKeys: ['10002'],
      latitude: 7.8901,
      longitude: 98.2971,
    });
  });

  it('a range too wide is SAMO error 101 inside an answer of HTTP 200', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.error-101.json') });

    const error = await supplierError(transport.call('SearchTour_PRICES', PricesAnswerSchema));

    expect(error).toMatchObject({ code: 'narrow_range', samoCode: 101, httpStatus: 200 });
  });

  it('a route the supplier does not sell is SAMO error 5000033 with HTTP 422: nothing found', async () => {
    fake.reply('SearchTour_PRICES', {
      status: 422,
      json: sample('SearchTour_PRICES.error-5000033.json'),
    });

    const error = await supplierError(transport.call('SearchTour_PRICES', PricesAnswerSchema));

    expect(error).toMatchObject({ code: 'no_results', samoCode: 5000033, httpStatus: 422 });
    expect(error.detail).toBe('Search is unavailable for this route');
  });

  it('the page after the last one is an answer without prices, not an error', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.beyond-last-page.json') });

    expect(await transport.call('SearchTour_PRICES', PricesAnswerSchema)).toEqual([]);
  });
});
```

Новых тестов 9: 8 случаев `samoNames` и один тест названий в `samo-live-samples.int-spec.ts`; в `samo-adapter-reference.int-spec.ts` меняются ожидания двух тестов.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в трёх файлах:
- `samo-reference.spec.ts` — все 8 случаев `samoNames`: `TypeError: samoNames is not a function`;
- `samo-adapter-reference.int-spec.ts` — 2 теста (`lists the meal groups …, one name when both are the same`, `lists the hotels … with category, groups and place`): у питания и отелей пока есть `latinName`, равный названию;
- `samo-live-samples.int-spec.ts` — `names in Russian, with the Latin name only where the supplier has a different one`: названия пока латиницей (`VIENNA`, `latinName: 'Вена'`).

Строки `Test Files  3 failed | 106 passed (109)` и `Tests  11 failed | 1549 passed (1560)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/suppliers/samo/samo-adapter.ts` целиком на:

```ts
import * as z from 'zod';
import { centsOf } from '../../money/money.js';
import { SupplierError } from '../supplier-error.js';
import {
  isSellable,
  type SupplierCallOptions,
  type SupplierCapability,
  type SupplierCountry,
  type SupplierDeparture,
  type SupplierHotel,
  type SupplierListing,
  type SupplierMeal,
  type SupplierOffer,
  type SupplierOfferSnapshot,
  type SupplierRecheck,
  type SupplierResort,
  type SupplierSearchQuery,
  type TravelSupplier,
} from '../travel-supplier.js';
import { samoDecimal, samoList, samoOptional, samoOptionalBoolean } from './samo-codecs.js';
import {
  findRechecked,
  PriceSchema,
  PricesAnswerSchema,
  recheckParams,
  type SamoPriceContext,
  SamoOfferRequestSchema,
  searchParams,
  toSupplierOffer,
} from './samo-prices.js';
import { type SamoParams, type SamoTransport, untilAborted } from './samo-transport.js';

/**
 * `SearchTour_HOTELS` has no pages: a large country's whole hotel directory comes in one answer
 * (reference, section 2), so it gets at least a minute, more than the default request timeout
 * (15 s). A request-timeout setting above a minute applies to it as well: the heaviest call never
 * gets less time than the others. The sync asks for one at a time per slot, so the wait for a
 * slot does not eat into it.
 */
export const SAMO_HOTELS_TIMEOUT_MS = 60_000;

/**
 * Rows of a directory that may be unreadable before the whole answer counts as unreadable: one in
 * a hundred, at least one, at most 50. A few odd rows are the supplier's data; more mean that our
 * reading of the answer is wrong, and a catalog read wrongly must not be written.
 */
export function unreadableRowsAllowed(rows: number): number {
  return Math.min(50, Math.max(1, Math.floor(rows / 100)));
}

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we show but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed category must not cost the hotel).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/**
 * The two names of a SAMO directory entry, `name` and `nameAlt`. The documentation's example has
 * `name` in Latin and `nameAlt` in Russian (`Moscow` / `Москва`); the live answers of Kompas have
 * it the other way round (`Бишкек` / `BISHKEK`, `Турция` / `Turkey`), or the same text in both
 * (hotels, meal groups, `Гянджа` / `Гянджа`). So the name shown is the one in Cyrillic, whichever
 * field carries it, and `name` when neither or both do; the other is kept as the Latin name only
 * when it differs and is not Cyrillic itself (reference, section 7, question 18).
 */
const NAMES = {
  name: z.string().trim().min(1),
  nameAlt: extra(z.string().trim()),
};

/** A Cyrillic letter: the name that has one is the Russian name. */
const CYRILLIC = /[\u0400-\u04ff]/;

/** The name to show and the Latin one (see NAMES), from the two names of an entry. */
export function samoNames(entry: { name: string; nameAlt?: string | undefined }): {
  name: string;
  latinName?: string;
} {
  const { name, nameAlt } = entry;
  if (nameAlt === undefined || nameAlt === '' || nameAlt === name) return { name };
  if (CYRILLIC.test(nameAlt)) {
    return CYRILLIC.test(name) ? { name } : { name: nameAlt, latinName: name };
  }
  return { name, latinName: nameAlt };
}

/**
 * The answers of the directory methods. Only the fields we use are required; any other field is
 * let through unread (the documentation shows different field sets for one method, and SAMO adds
 * fields between versions). The field tables are in the reference, section 2.
 */

/**
 * `SearchTour_TOWNFROMS`, read strictly: the documentation shows two field sets (`nameAlt`,
 * `stateKey`, `selected` on the API page; `stateFromKey`, `stateFromName` on the method page);
 * both have `id` and `name`.
 */
export const TownFromsSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_STATES`, read strictly: `id` is `STATEINC`; `stateISO`, `restrict` are not used. */
export const StatesSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_TOWNS`, one row: `id` is the search filter `TOWNS`; regions are not used. */
export const TownSchema = z.object({ id: samoId, ...NAMES });

/** `SearchTour_MEALS`, one row: `id` is a meal GROUP, the search filter `MEALS`. */
export const MealSchema = z.object({ id: samoId, ...NAMES });

/**
 * `starGroupList`: group ids (`484`, `4,14`, one number); any separator, empty pieces dropped, and
 * anything else reads as no groups. Deduplicated and sorted numerically, so a reordered answer
 * does not rewrite the hotel's `star_group_keys`.
 */
const starGroups = z
  .unknown()
  .optional()
  .transform((value): string[] => {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
      return [String(value)];
    if (typeof value !== 'string') return [];
    const pieces = value.split(/\D+/).filter((piece) => piece !== '');
    return [...new Set(pieces)].sort((a, b) => Number(a) - Number(b));
  });

/**
 * `SearchTour_HOTELS`, one row. Required: the id, the name and the resort (`townKey`: without it
 * the hotel cannot be found by resort). The category, its id, the groups and the place are
 * optional and read leniently (a villa has no category; `<latitude/>` in the example). `www`,
 * `typeList`, `registry_*`, `selected` are not used.
 */
export const HotelSchema = z.object({
  id: samoId,
  ...NAMES,
  townKey: samoId,
  star: extra(z.string().trim()),
  starKey: extra(samoId),
  starGroupList: starGroups,
  latitude: extra(samoDecimal),
  longitude: extra(samoDecimal),
});

/**
 * `SearchTour_CURRENCIES` of a direction, one row: the id is what `CURRENCY` of a price request
 * takes; `selected` marks the currency of the operator's search form. Names and rates are not used.
 */
export const CurrencySchema = z.object({
  id: samoId,
  selected: samoOptionalBoolean.catch(undefined),
});

/** The answer of a directory read row by row: a list of anything; each row checked on its own. */
const RowsSchema = samoList(z.unknown());

/** A SAMO id passed as a request parameter: digits only (`TOWNFROMINC=2`). */
const SAMO_ID = /^\d+$/;

/**
 * How long the currency of a direction is reused before it is asked again: an operator's search
 * form rarely changes its currency, and a price request needs one every time.
 */
export const SAMO_CURRENCY_TTL_MS = 24 * 60 * 60 * 1000;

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
    if (problems.length < 3) problems.push(`[${index}]${fieldPath(issue?.path ?? [])}`);
  });
  if (skipped > unreadableRowsAllowed(values.length)) {
    throw new SupplierError({
      code: 'unknown',
      action,
      detail: `unexpected answer at ${action}${problems[0] ?? ''}: ${first?.message ?? 'invalid'} (${skipped} of ${values.length} rows unreadable)`,
    });
  }
  return { items, skipped, problems };
}

/** The prices of a `SearchTour_PRICES` answer as offers, read row by row. */
export function readPrices(
  values: readonly unknown[],
  context: SamoPriceContext,
): SupplierListing<SupplierOffer> {
  return readRows('SearchTour_PRICES', values, PriceSchema, (price) =>
    toSupplierOffer(price, context),
  );
}

/**
 * The adapter for SAMO Online API, the same for every supplier on it (Kompas, Crystal Bay); a
 * supplier differs only in its transport (address, token, limits).
 */
export class SamoAdapter implements TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability> = new Set([
    'reference',
    'hotels',
    'search',
    'recheck',
  ]);
  /** The currency id of each direction (`<TOWNFROMINC>:<STATEINC>`) and until when it is reused. */
  readonly #currencies = new Map<string, { id: string; until: number }>();
  /** Lookups of a direction's currency under way: callers that come meanwhile share one. */
  readonly #currencyLookups = new Map<string, Promise<string | undefined>>();

  constructor(private readonly transport: SamoTransport) {}

  async listDepartures(options: SupplierCallOptions = {}): Promise<SupplierDeparture[]> {
    const towns = await this.#call('SearchTour_TOWNFROMS', TownFromsSchema, {}, options);
    return towns.map((town) => ({ externalId: town.id, ...samoNames(town) }));
  }

  async listCountries(
    departureId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierCountry[]> {
    const states = await this.#call(
      'SearchTour_STATES',
      StatesSchema,
      this.#params('SearchTour_STATES', { TOWNFROMINC: departureId }),
      options,
    );
    return states.map((state) => ({ externalId: state.id, ...samoNames(state) }));
  }

  async listResorts(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierResort>> {
    return this.#rows('SearchTour_TOWNS', TownSchema, departureId, countryId, options, (town) => ({
      externalId: town.id,
      countryExternalId: countryId,
      ...samoNames(town),
    }));
  }

  async listMeals(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierMeal>> {
    return this.#rows('SearchTour_MEALS', MealSchema, departureId, countryId, options, (meal) => ({
      externalId: meal.id,
      ...samoNames(meal),
    }));
  }

  async listHotels(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierHotel>> {
    return this.#rows(
      'SearchTour_HOTELS',
      HotelSchema,
      departureId,
      countryId,
      { ...options, minTimeoutMs: SAMO_HOTELS_TIMEOUT_MS },
      (hotel) => {
        const result: SupplierHotel = {
          externalId: hotel.id,
          countryExternalId: countryId,
          resortExternalId: hotel.townKey,
          ...samoNames(hotel),
          starGroupKeys: hotel.starGroupList,
        };
        if (hotel.star) result.stars = hotel.star;
        if (hotel.starKey !== undefined) result.starKey = hotel.starKey;
        const place = coordinates(hotel.latitude, hotel.longitude);
        if (place) Object.assign(result, place);
        return result;
      },
    );
  }

  /**
   * `SearchTour_PRICES`, page `page`: the cheapest price of each hotel (`PARTITION_PRICE=32`),
   * cheapest first, in the currency of the direction's search form (`CURRENCY`, required since SAMO
   * 2026.02). Prices are read row by row; `no_results` (codes 2, 2101, …) is no offers.
   */
  async searchOffers(
    query: SupplierSearchQuery,
    page: number,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierOffer>> {
    // A caller that has already given up asks nothing, and starts no lookup others would share.
    options.signal?.throwIfAborted();
    const action = 'SearchTour_PRICES';
    this.#params(action, { TOWNFROMINC: query.departureId, STATEINC: query.countryId });
    this.#idList(action, 'TOWNS', query.resortIds);
    this.#idList(action, 'MEALS', query.mealIds);
    this.#idList(action, 'STARS', query.starGroupIds);
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'PRICEPAGE must be 1 or more',
      });
    }
    const currencyId = await this.#currencyOf(query.departureId, query.countryId, options);
    if (currencyId === undefined) return { items: [], skipped: 0, problems: [] };
    const values = await this.#call(
      action,
      PricesAnswerSchema,
      searchParams(query, page, currencyId),
      options,
    );
    return readPrices(values, {
      departureId: query.departureId,
      countryId: query.countryId,
      adults: query.adults,
      childrenAges: query.childrenAges,
      currencyId,
    });
  }

  /**
   * The same price request narrowed to the offer's hotel, date, nights and party, grouped finely
   * enough that the offer is a group of its own (`PARTITION_PRICE=63`); the offer is then found by
   * its id, or by its keys (`findRechecked`). Found and sellable: `same` or `changed` (another price
   * or currency); otherwise — `no_results` included — `unavailable`.
   */
  async recheckOffer(
    snapshot: SupplierOfferSnapshot,
    options: SupplierCallOptions = {},
  ): Promise<SupplierRecheck> {
    // A caller that has already given up asks nothing, and starts no lookup others would share.
    options.signal?.throwIfAborted();
    const action = 'SearchTour_PRICES';
    const parsed = SamoOfferRequestSchema.safeParse(snapshot.request);
    if (!parsed.success) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'the offer was not found by a SAMO search: nothing to ask again',
      });
    }
    const request = parsed.data;
    const values = await this.#call(action, PricesAnswerSchema, recheckParams(request), options);
    const { items } = readPrices(values, { ...request });
    const offer = findRechecked(items, snapshot.externalId, request);
    if (offer === undefined || !isSellable(offer)) return { status: 'unavailable' };
    const same =
      offer.currency === snapshot.currency && centsOf(offer.price) === centsOf(snapshot.price);
    return { status: same ? 'same' : 'changed', offer };
  }

  /**
   * The currency of the direction's search form (`selected`; the first one when none is), from
   * `SearchTour_CURRENCIES`, reused for SAMO_CURRENCY_TTL_MS; undefined when the direction lists
   * none (`no_results` included): nothing is sold there. Callers that ask at the same moment —
   * the windows of a search, and other searches of the process (the adapter is one per supplier)
   * — share one request. It is made with no caller's signal, bounded by the transport's own
   * timeout; each caller waits for it only until its own signal aborts, so one caller giving up
   * neither fails the others nor makes itself wait. Only a currency found is kept: a failure is
   * the failure of the searches that asked, and the next search asks again.
   */
  #currencyOf(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions,
  ): Promise<string | undefined> {
    const key = `${departureId}:${countryId}`;
    const known = this.#currencies.get(key);
    if (known && known.until > performance.now()) return Promise.resolve(known.id);
    let lookup = this.#currencyLookups.get(key);
    if (lookup === undefined) {
      lookup = this.#lookUpCurrency(key, departureId, countryId).finally(() => {
        this.#currencyLookups.delete(key);
      });
      // Every caller may give up before the lookup ends: its failure must never go unhandled.
      lookup.catch(() => undefined);
      this.#currencyLookups.set(key, lookup);
    }
    return untilAborted(lookup, options.signal);
  }

  async #lookUpCurrency(
    key: string,
    departureId: string,
    countryId: string,
  ): Promise<string | undefined> {
    const { items } = await this.#rows(
      'SearchTour_CURRENCIES',
      CurrencySchema,
      departureId,
      countryId,
      {},
      (row) => row,
    );
    const chosen = items.find((currency) => currency.selected === true) ?? items[0];
    if (chosen === undefined) return undefined;
    this.#currencies.set(key, { id: chosen.id, until: performance.now() + SAMO_CURRENCY_TTL_MS });
    return chosen.id;
  }

  /** A directory of a departure city and a country, read row by row (`readRows`). */
  async #rows<S extends z.ZodType, T>(
    action: string,
    row: S,
    departureId: string,
    countryId: string,
    options: SupplierCallOptions & { minTimeoutMs?: number },
    map: (value: z.output<S>) => T,
  ): Promise<SupplierListing<T>> {
    const params = this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId });
    const values = await this.#call(action, RowsSchema, params, options);
    return readRows(action, values, row, map);
  }

  /**
   * A call whose "nothing matches" (`no_results`: a departure city with no countries left, a
   * country with no hotels on sale) is an empty directory, not a failure.
   */
  async #call<S extends z.ZodType<unknown[]>>(
    action: string,
    schema: S,
    params: SamoParams,
    options: SupplierCallOptions & { minTimeoutMs?: number },
  ): Promise<z.output<S>> {
    try {
      return await this.transport.call(action, schema, params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return [] as z.output<S>;
      throw error;
    }
  }

  /** A list of ids for a filter (`TOWNS=5,4302`): each one a SAMO id, refused before a request. */
  #idList(action: string, name: string, ids: readonly string[]): void {
    for (const id of ids) this.#params(action, { [name]: id });
  }

  /** Ids go into the request as they are: anything but a SAMO id is refused before a request. */
  #params(action: string, params: Record<string, string>): SamoParams {
    for (const [name, value] of Object.entries(params)) {
      if (!SAMO_ID.test(value)) {
        throw new SupplierError({
          code: 'bad_request',
          action,
          detail: `${name} must be a SAMO id`,
        });
      }
    }
    return params;
  }
}

/** `.townKey` for the path `['townKey']`; the row schemas are flat, their keys field names. */
function fieldPath(path: readonly PropertyKey[]): string {
  return path.map((key) => (typeof key === 'number' ? `[${key}]` : `.${String(key)}`)).join('');
}

/**
 * A hotel's place on the map: both coordinates within the globe's ranges. `0, 0` (a point in the
 * ocean) is how a missing place is often filled in, and one coordinate without the other places
 * nothing: both mean "no place", not a failed sync.
 */
function coordinates(
  latitude: number | undefined,
  longitude: number | undefined,
): { latitude: number; longitude: number } | undefined {
  if (latitude === undefined || longitude === undefined) return undefined;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  if (latitude === 0 && longitude === 0) return undefined;
  return { latitude, longitude };
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  109 passed (109)` и `Tests  1560 passed (1560)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  109 passed (109)` и `Tests  1560 passed (1560)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "fix(samo): show the Cyrillic one of a directory entry's two names" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Страница цен по живому ответу

`id` предложения до 1 000 символов, число страниц из `pager`, пробел в `hotelAvailability` — четверть без сведений.

**Files:**
- Modify: `apps/api/src/suppliers/samo/samo-prices.ts` (весь файл: `SAMO_MAX_OFFER_ID_LENGTH`, `PricesPageSchema`, `SamoPricesPage`, `PricesAnswerSchema` поверх неё, `hotelAvailabilityOf`, комментарии формы ответа и `bron`)
- Modify: `apps/api/src/suppliers/samo/samo-adapter.ts` (весь файл: `#prices` — страница цен, `no_results` — пустая; `searchOffers` отдаёт `pages`; `recheckOffer` через `#prices`)
- Modify: `apps/api/src/suppliers/travel-supplier.ts` (весь файл: `SupplierListing.pages`, описание `searchOffers`)
- Modify: `apps/api/src/suppliers/samo/samo-prices.spec.ts` (весь файл: живая цена, длинный `id`, страницы, пробелы в четвертях)
- Modify: `apps/api/test/samo-live-samples.int-spec.ts` (весь файл: страница цен через адаптер; перепроверка, когда отличается только питание, номер или места на рейсе)

**Interfaces:**
- Consumes (часть 4): `PriceSchema`, `readPrices`, `toSupplierOffer`, `SupplierListing`; (Task 1): живые образцы.
- Produces: `SAMO_MAX_OFFER_ID_LENGTH` (1 000), `SamoPricesPage`, `PricesPageSchema`; `SupplierListing.pages?: { current; total }`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/suppliers/samo/samo-prices.spec.ts` целиком на:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SupplierError } from '../supplier-error.js';
import type { SupplierOffer, SupplierSearchQuery } from '../travel-supplier.js';
import { readPrices } from './samo-adapter.js';
import {
  availabilityOf,
  findRechecked,
  flightAvailabilityOf,
  hotelAvailabilityOf,
  PricesAnswerSchema,
  PricesPageSchema,
  recheckParams,
  type SamoOfferRequest,
  type SamoPriceContext,
  searchParams,
} from './samo-prices.js';

/** The derived answers of the fake SAMO server (`apps/api/test/fixtures/samo`, see its README). */
const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../../test/fixtures/samo');
const fixtureText = readFileSync(path.join(FIXTURES_DIR, 'SearchTour_PRICES.json'), 'utf8');
const fixture = JSON.parse(fixtureText) as { SearchTour_PRICES: { prices: object[] } };
/** The one price of the documentation's example, as the fixture carries it. */
const PRICE = fixture.SearchTour_PRICES.prices[0] as Record<string, unknown>;
/** The live answer of Kompas: page 1 of a search, three prices of a hundred (`kompas/`). */
const live = JSON.parse(
  readFileSync(path.join(FIXTURES_DIR, 'kompas', 'SearchTour_PRICES.json'), 'utf8'),
) as { SearchTour_PRICES: { prices: Record<string, unknown>[] } };
const LIVE_PRICE = live.SearchTour_PRICES.prices[0]!;

const CONTEXT: SamoPriceContext = {
  departureId: '2',
  countryId: '6',
  adults: 1,
  childrenAges: [],
  currencyId: '1',
};

const QUERY: SupplierSearchQuery = {
  departureId: '2',
  countryId: '6',
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
};

const offersOf = (prices: unknown[], context = CONTEXT) => readPrices(prices, context).items;
const one = (fields: Record<string, unknown> = {}): SupplierOffer =>
  offersOf([{ ...PRICE, ...fields }])[0]!;

describe('a SAMO price as an offer', () => {
  it('reads the example of the documentation', () => {
    const answer = PricesAnswerSchema.parse(fixture.SearchTour_PRICES);

    expect(readPrices(answer, CONTEXT)).toEqual({
      items: [
        {
          externalId:
            '0x0100167AA20000000200000006A2D3000000000003000000000000000D00004093000000040000000500000073000000000000000000000001',
          hotelExternalId: '16531',
          hotelName: 'Adora Golf Resort',
          resortExternalId: '5',
          resortName: 'Antalya',
          category: '*****',
          room: 'STD ROOM',
          meal: 'UAI',
          checkIn: '2014-02-15',
          nights: 13,
          price: 601,
          currency: 'USD',
          // `YYFR`: a quarter of the stay on request.
          hotelAvailability: 'request',
          flightThere: 'yes',
          flightBack: 'yes',
          // `<momentConfirm></momentConfirm>`: an empty flag is "no".
          instantConfirmation: false,
          stopSale: false,
          request: {
            departureId: '2',
            countryId: '6',
            hotelId: '16531',
            checkIn: '2014-02-15',
            nights: 13,
            adults: 1,
            childrenAges: [],
            currencyId: '1',
            roomKey: '4',
            mealKey: '115',
            placementKey: '5',
            tourKey: '3',
            programTypeKey: '1',
          },
          details: {
            tour: 'Antalya for online',
            programType: 'Стандарт',
            placement: 'SNGL',
            checkOut: '2014-02-28',
            hotelAvailability: 'YYFR',
            // `<bron>1</bron>`: kept, not acted on.
            bookable: true,
          },
        },
      ],
      skipped: 0,
      problems: [],
    });
  });

  it('reads a live price of Kompas', () => {
    const context: SamoPriceContext = {
      departureId: '912',
      countryId: '23',
      adults: 2,
      childrenAges: [],
      currencyId: '2',
    };

    const listing = readPrices(PricesAnswerSchema.parse(live.SearchTour_PRICES), context);

    expect(listing).toMatchObject({ skipped: 0, problems: [] });
    expect(listing.items).toHaveLength(3);
    // The id is 270 characters, all of it kept.
    expect(listing.items[0]!.externalId).toHaveLength(270);
    expect(listing.items[0]).toEqual({
      externalId: LIVE_PRICE['id'],
      hotelExternalId: '33820',
      hotelName: 'Red Castle Hotel*',
      resortExternalId: '121',
      resortName: 'Sharjah',
      category: '4*',
      room: 'DELUXE SUITE',
      meal: 'ROOM ONLY',
      checkIn: '2026-10-16',
      nights: 7,
      price: 1524.2,
      currency: 'USD',
      // `RRRR`: every quarter on request.
      hotelAvailability: 'request',
      flightThere: 'yes',
      flightBack: 'yes',
      // `"momentConfirm": ""`.
      instantConfirmation: false,
      stopSale: false,
      request: {
        departureId: '912',
        countryId: '23',
        hotelId: '33820',
        checkIn: '2026-10-16',
        nights: 7,
        adults: 2,
        childrenAges: [],
        currencyId: '2',
        roomKey: '83',
        mealKey: '8',
        placementKey: '4962',
        tourKey: '1288',
        programTypeKey: '1',
      },
      details: {
        tour: 'AE: Дубай из Бишкека (GDS: Flydubai)',
        programType: 'Стандарт',
        placement: '2ADL',
        checkOut: '2026-10-23',
        hotelAvailability: 'RRRR',
        specialOffer: 'DXB_BSZ_578-FZ-G+ GDS',
        // `"bron": true`.
        bookable: true,
      },
    });
  });

  it('keeps an id of up to 1 000 characters', () => {
    const id = `0x${'A'.repeat(998)}`;

    expect(one({ id }).externalId).toBe(id);
  });

  it('reads numbers and flags in every form SAMO sends them', () => {
    expect(
      one({ nights: 7, price: 2753.72, hotelKey: 16531, momentConfirm: true, stopSale: false }),
    ).toMatchObject({
      nights: 7,
      price: 2753.72,
      hotelExternalId: '16531',
      instantConfirmation: true,
    });
    expect(one({ momentConfirm: '1', stopSale: '1' })).toMatchObject({
      instantConfirmation: true,
      stopSale: true,
    });
    expect(one({ stopSpog: 1 }).stopSale).toBe(true);
  });

  it('reads a stop flag of an unexpected form as stopped, and an absent one as not', () => {
    expect(one({ stopSale: 'maybe' }).stopSale).toBe(true);
    expect(one({ stopSpog: '2' }).stopSale).toBe(true);
    expect(one({ stopSale: null, stopSpog: undefined }).stopSale).toBe(false);
  });

  it('leaves out what it keeps but does not need when it is missing or malformed', () => {
    const offer = one({
      star: '',
      room: null,
      roomKey: 'four',
      momentConfirm: 'maybe',
      checkOut: '2014-02',
      freights: 'none',
      hotelAvailability: undefined,
    });

    expect(offer.category).toBeUndefined();
    expect(offer.room).toBe('');
    expect(offer.request).not.toHaveProperty('roomKey');
    expect(offer).not.toHaveProperty('instantConfirmation');
    expect(offer.details).not.toHaveProperty('checkOut');
    expect(offer).toMatchObject({
      flightThere: 'unknown',
      flightBack: 'unknown',
      hotelAvailability: 'unknown',
    });
  });

  it.each([
    ['an object with its prices', { prices: [PRICE] }, 1],
    ['a plain list of prices', [PRICE], 1],
    ['an object with an empty list', { prices: [] }, 0],
    ['an object whose list is an empty element', { prices: '' }, 0],
    ['an object without prices', { part: true }, 0],
  ])('takes the answer as %s', (_form, value, count) => {
    expect(PricesAnswerSchema.parse(value)).toHaveLength(count);
  });

  it.each([
    [
      'an object with its pager',
      { prices: [PRICE], pager: { current: 1, total: 6 } },
      { current: 1, total: 6 },
    ],
    [
      'the pager of an error',
      { prices: [], pager: { current: '1', total: '0' } },
      { current: 1, total: 0 },
    ],
    ['a malformed pager', { prices: [PRICE], pager: { current: 'one' } }, undefined],
    ['an object without a pager', { prices: [PRICE] }, undefined],
    ['a plain list of prices', [PRICE], undefined],
  ])('reads the pages of %s', (_form, value, pages) => {
    expect(PricesPageSchema.parse(value).pages).toEqual(pages);
  });

  it('refuses an answer that is neither a list nor an object with a list', () => {
    expect(PricesAnswerSchema.safeParse({ prices: { price: PRICE } }).success).toBe(false);
    expect(PricesAnswerSchema.safeParse('no prices').success).toBe(false);
  });

  it('leaves out a price without a field an offer needs, saying where, and keeps the rest', () => {
    const prices: Record<string, unknown>[] = Array.from({ length: 150 }, (_, index) => ({
      ...PRICE,
      id: `0x${index}`,
    }));
    prices[3] = { ...PRICE, hotelKey: '' };

    const listing = readPrices(prices, CONTEXT);

    expect(listing.items).toHaveLength(149);
    expect(listing).toMatchObject({ skipped: 1, problems: ['[3].hotelKey'] });
  });

  it.each([
    ['without an id', { id: '' }, '[0].id'],
    ['without a price', { price: '' }, '[0].price'],
    ['with a negative price', { price: '-1' }, '[0].price'],
    ['without a currency', { currency: '' }, '[0].currency'],
    ['with a date out of the calendar', { checkIn: '20140231' }, '[0].checkIn'],
    ['without nights', { nights: '0' }, '[0].nights'],
    ['with a price over what an offer can hold', { price: '10000000000' }, '[0].price'],
    ['with more nights than a year', { nights: '367' }, '[0].nights'],
    ['with an id over 1 000 characters', { id: `0x${'A'.repeat(999)}` }, '[0].id'],
  ])('fails with unknown when every price is %s', (_case, fields, where) => {
    let error: unknown;
    try {
      readPrices(
        [
          { ...PRICE, ...fields },
          { ...PRICE, ...fields },
        ],
        CONTEXT,
      );
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(SupplierError);
    expect(error).toMatchObject({ code: 'unknown', action: 'SearchTour_PRICES' });
    expect((error as SupplierError).detail).toContain(`SearchTour_PRICES${where}`);
  });
});

describe('places', () => {
  it.each([
    ['Y', 'yes'],
    ['F', 'few'],
    ['R', 'request'],
    ['N', 'no'],
    ['y', 'yes'],
    ['', 'unknown'],
    ['4', 'unknown'],
    [undefined, 'unknown'],
  ])('reads the code %j as %s', (code, availability) => {
    expect(availabilityOf(code)).toBe(availability);
  });

  it.each([
    ['YYYY', 'yes'],
    ['YYFY', 'few'],
    ['YFRY', 'request'],
    ['YYYN', 'no'],
    ['YX?N', 'no'],
    ['YYXY', 'unknown'],
    ['   R', 'request'],
    ['Y  F', 'few'],
    ['    ', 'unknown'],
    ['', 'unknown'],
    [undefined, 'unknown'],
  ])('reads the hotel quarters %j as %s', (codes, availability) => {
    expect(hotelAvailabilityOf(codes)).toBe(availability);
  });

  it('reads the flights of the economy class, there and back', () => {
    const freights = { econom: { in: 'F', out: 'N' }, busines: { in: 'Y', out: 'Y' } };

    expect(flightAvailabilityOf(freights, 'in')).toBe('few');
    expect(flightAvailabilityOf(freights, 'out')).toBe('no');
    expect(flightAvailabilityOf({ busines: { in: 'Y' } }, 'in')).toBe('unknown');
    expect(flightAvailabilityOf(undefined, 'in')).toBe('unknown');
  });
});

describe('the parameters of a price request', () => {
  it('asks for the cheapest price of each hotel, cheapest first, with every flag set', () => {
    expect(searchParams(QUERY, 1, '2')).toEqual({
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261101',
      CHECKIN_END: '20261107',
      NIGHTS_FROM: 7,
      NIGHTS_TILL: 10,
      ADULT: 2,
      CHILD: 0,
      CURRENCY: '2',
      FREIGHT: 1,
      FILTER: 1,
      MOMENT_CONFIRM: 0,
      WITHOUT_PROMO: 0,
      CHILD_IN_BED: 0,
      COMFORTABLE_SEATS: 0,
      DYN_SEPARATE: 0,
      PARTITION_PRICE: 32,
      SORT: 'ASC',
      PRICEPAGE: 1,
    });
  });

  it('adds the ages of children and the filters a query has', () => {
    const params = searchParams(
      {
        ...QUERY,
        childrenAges: [3, 12],
        resortIds: ['5', '4302'],
        mealIds: ['126'],
        starGroupIds: ['4', '484'],
      },
      2,
      '2',
    );

    expect(params).toMatchObject({
      CHILD: 2,
      AGES: '3,12',
      TOWNS: '5,4302',
      MEALS: '126',
      STARS: '4,484',
      PRICEPAGE: 2,
    });
  });

  it('rechecks an offer on its own date, nights, hotel and party, grouped by its variants', () => {
    const request: SamoOfferRequest = {
      departureId: '2',
      countryId: '6',
      hotelId: '16531',
      checkIn: '2026-11-03',
      nights: 7,
      adults: 2,
      childrenAges: [5],
      currencyId: '1',
    };

    expect(recheckParams(request)).toEqual({
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261103',
      CHECKIN_END: '20261103',
      NIGHTS_FROM: 7,
      NIGHTS_TILL: 7,
      ADULT: 2,
      CHILD: 1,
      AGES: '5',
      CURRENCY: '1',
      HOTELS: '16531',
      FREIGHT: 1,
      FILTER: 1,
      MOMENT_CONFIRM: 0,
      WITHOUT_PROMO: 0,
      CHILD_IN_BED: 0,
      COMFORTABLE_SEATS: 0,
      DYN_SEPARATE: 0,
      PARTITION_PRICE: 63,
      SORT: 'ASC',
      PRICEPAGE: 1,
    });
  });
});

describe('the offer of a recheck', () => {
  const original = one();
  const request = original.request as SamoOfferRequest;

  it('is the price with the same id', () => {
    const offers = [one({ id: '0xother', price: '500' }), one({ price: '650' })];

    expect(findRechecked(offers, original.externalId, request)?.price).toBe(650);
  });

  it('is the cheapest price with the same keys when the id is not there', () => {
    const offers = [
      one({ id: '0xa', price: '700' }),
      one({ id: '0xb', price: '640' }),
      one({ id: '0xc', price: '500', mealKey: '116' }),
      one({ id: '0xd', price: '400', checkIn: '20140216' }),
    ];

    expect(findRechecked(offers, original.externalId, request)?.externalId).toBe('0xb');
  });

  it('does not take a key the original lacks for any value', () => {
    const withoutRoom = one({ roomKey: 'four' });
    const offers = [
      one({ id: '0xa', price: '500' }),
      one({ id: '0xb', price: '700', roomKey: '' }),
    ];

    expect(
      findRechecked(offers, withoutRoom.externalId, withoutRoom.request as SamoOfferRequest)
        ?.externalId,
    ).toBe('0xb');
  });

  it('is nothing when no price has the same keys', () => {
    const offers = [one({ id: '0xa', roomKey: '9' }), one({ id: '0xb', nights: '12' })];

    expect(findRechecked(offers, original.externalId, request)).toBeUndefined();
  });
});

/**
 * Stage 2 plan, section 7: reading a large answer must not block the process for long — at most a
 * few tens of milliseconds per page. 2 000 prices of the documentation's example (about 5 MB) are
 * parsed from text, checked and turned into offers; the best of three runs counts (the first one
 * warms the code up).
 */
describe('a large answer', () => {
  it('is read within a few tens of milliseconds', () => {
    const PRICES = 2_000;
    const text = JSON.stringify({
      SearchTour_PRICES: {
        prices: Array.from({ length: PRICES }, (_, index) => ({
          ...PRICE,
          id: `0x${index.toString(16)}`,
          hotelKey: String(16_000 + index),
          price: String(500 + index),
        })),
      },
    });
    const runs: { parseMs: number; readMs: number }[] = [];
    let offers = 0;
    for (let run = 0; run < 3; run += 1) {
      const started = performance.now();
      const body = JSON.parse(text) as { SearchTour_PRICES: unknown };
      const parsed = performance.now();
      offers = readPrices(PricesAnswerSchema.parse(body.SearchTour_PRICES), CONTEXT).items.length;
      runs.push({ parseMs: parsed - started, readMs: performance.now() - parsed });
    }
    const best = runs.reduce((fastest, run) =>
      fastest.parseMs + fastest.readMs <= run.parseMs + run.readMs ? fastest : run,
    );

    expect(offers).toBe(PRICES);
    // The bound leaves room for a slow CI machine; the numbers are printed for the record.
    expect(best.parseMs + best.readMs).toBeLessThan(250);
    console.info(
      `SearchTour_PRICES, ${PRICES} prices, ${Math.round(text.length / 1024)} KiB: JSON.parse ${best.parseMs.toFixed(1)} ms, schema and offers ${best.readMs.toFixed(1)} ms`,
    );
  });
});
```

Замените содержимое `apps/api/test/samo-live-samples.int-spec.ts` целиком на:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { PricesAnswerSchema } from '../src/suppliers/samo/samo-prices.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierSearchQuery } from '../src/suppliers/travel-supplier.js';
import { FakeSamoServer, KOMPAS_FIXTURES_DIR } from './support/fake-samo-server.js';

/*
 * The live answers of Kompas (`fixtures/samo/kompas`, see the README of `fixtures/samo`) as the
 * transport and the adapter read them: what SAMO really sends, not what its documentation shows.
 */

const TOKEN = 'fake-samo-token-live';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** The search of the live price sample: Bishkek to the Emirates, a week of dates, 7 nights. */
const QUERY: SupplierSearchQuery = {
  departureId: '912',
  countryId: '23',
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
  checkIn: { from: '2026-10-15', to: '2026-10-21' },
  nights: { from: 7, to: 7 },
  adults: 2,
  childrenAges: [],
};

/** A price row of a live sample, as the server sent it. */
type LivePrice = Record<string, unknown>;

/** A live sample of the Kompas folder, as the server sent it. */
const sample = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(KOMPAS_FIXTURES_DIR, file), 'utf8')) as unknown;

/** The SupplierError a call rejected with (any other outcome fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

describe('the live answers of Kompas', () => {
  let fake: FakeSamoServer;
  let transport: SamoTransport;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN, { fixturesDir: KOMPAS_FIXTURES_DIR });
  });

  beforeEach(() => {
    transport = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: silent,
    });
    adapter = new SamoAdapter(transport);
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('come from the Kompas folder: a plain list under the method name, numbers as numbers', async () => {
    const towns = await transport.call('SearchTour_TOWNFROMS', z.array(z.unknown()));

    expect(towns).toHaveLength(4);
    expect(towns[0]).toMatchObject({ id: 538, name: 'Вена', nameAlt: 'VIENNA', selected: 0 });
  });

  it('every directory sample is read without leaving a row out', async () => {
    const [departures, countries, resorts, meals, hotels] = await Promise.all([
      adapter.listDepartures(),
      adapter.listCountries('912'),
      adapter.listResorts('912', '17'),
      adapter.listMeals('912', '17'),
      adapter.listHotels('912', '28'),
    ]);

    expect(departures.map((one) => one.externalId)).toEqual(['538', '1512', '912', '2116']);
    expect(countries.map((one) => one.externalId)).toEqual(['61', '23', '17']);
    expect(resorts).toMatchObject({ skipped: 0, problems: [] });
    expect(resorts.items.map((one) => one.externalId)).toEqual(['95', '29', '1927', '1983']);
    expect(meals).toMatchObject({ skipped: 0, problems: [] });
    expect(meals.items).toHaveLength(6);
    expect(hotels).toMatchObject({ skipped: 0, problems: [] });
    // Two hotels have a place on the map; the other two send `""` for both coordinates.
    expect(hotels.items.map((one) => [one.externalId, one.latitude, one.longitude])).toEqual([
      ['37991', 7.8901, 98.2971],
      ['41949', 7.894899, 98.298869],
      ['45818', undefined, undefined],
      ['43932', undefined, undefined],
    ]);
  });

  it('names in Russian, with the Latin name only where the supplier has a different one', async () => {
    const [departures, countries, resorts, meals, hotels] = await Promise.all([
      adapter.listDepartures(),
      adapter.listCountries('912'),
      adapter.listResorts('912', '17'),
      adapter.listMeals('912', '17'),
      adapter.listHotels('912', '28'),
    ]);

    expect(departures).toEqual([
      { externalId: '538', name: 'Вена', latinName: 'VIENNA' },
      { externalId: '1512', name: 'Гянджа' },
      { externalId: '912', name: 'Бишкек', latinName: 'BISHKEK' },
      { externalId: '2116', name: 'Ош', latinName: 'Osh' },
    ]);
    expect(countries).toEqual([
      { externalId: '61', name: 'Азербайджан', latinName: 'Azerbaijan' },
      { externalId: '23', name: 'ОАЭ', latinName: 'UAE' },
      { externalId: '17', name: 'Турция', latinName: 'Turkey' },
    ]);
    expect(resorts.items.map(({ name, latinName }) => [name, latinName])).toEqual([
      ['Алания', 'Alanya'],
      ['Анталия', 'ANTALYA'],
      ['Демре', 'Demre'],
      ['Кунду', 'Kundu'],
    ]);
    expect(meals.items.map((meal) => meal.name)).toEqual([
      'AI',
      'BB',
      'FB',
      'HB',
      'ROOM ONLY',
      'UAI',
    ]);
    expect(meals.items.every((meal) => meal.latinName === undefined)).toBe(true);
    expect(hotels.items[0]).toEqual({
      externalId: '37991',
      countryExternalId: '28',
      resortExternalId: '1317',
      name: 'AMATA PATONG',
      stars: '4*',
      starKey: '4',
      starGroupKeys: ['10002'],
      latitude: 7.8901,
      longitude: 98.2971,
    });
  });

  it('a range too wide is SAMO error 101 inside an answer of HTTP 200', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.error-101.json') });

    const error = await supplierError(transport.call('SearchTour_PRICES', PricesAnswerSchema));

    expect(error).toMatchObject({ code: 'narrow_range', samoCode: 101, httpStatus: 200 });
  });

  it('a route the supplier does not sell is SAMO error 5000033 with HTTP 422: nothing found', async () => {
    fake.reply('SearchTour_PRICES', {
      status: 422,
      json: sample('SearchTour_PRICES.error-5000033.json'),
    });

    const error = await supplierError(transport.call('SearchTour_PRICES', PricesAnswerSchema));

    expect(error).toMatchObject({ code: 'no_results', samoCode: 5000033, httpStatus: 422 });
    expect(error.detail).toBe('Search is unavailable for this route');
  });

  it('a page of prices: its offers and how many pages the search has', async () => {
    const listing = await adapter.searchOffers(QUERY, 1);

    expect(listing).toMatchObject({ skipped: 0, problems: [], pages: { current: 1, total: 6 } });
    expect(listing.items.map((offer) => [offer.hotelName, offer.price, offer.currency])).toEqual([
      ['Red Castle Hotel*', 1524.2, 'USD'],
      ['Royal Tulip Hotel Dubai', 1548.65, 'USD'],
      ['La Quinta By Wyndham Dubai Jumeirah', 1551.1, 'USD'],
    ]);
  });

  it.each([
    // The second live row: the same hotel, room, placement, tour and program, another meal.
    ['only its meal', (rows: LivePrice[]) => [rows[1]!]],
    ['only its room', (rows: LivePrice[]) => [{ ...rows[0]!, roomKey: 84 }]],
    [
      'only the seats on the flight back',
      (rows: LivePrice[]) => [
        { ...rows[0]!, freights: { econom: { in: 'Y', class: '', out: 'N' } } },
      ],
    ],
  ])(
    'a recheck whose answer differs from the offer in %s finds it unavailable',
    async (_case, rowsOf) => {
      const [offer] = (await adapter.searchOffers(QUERY, 1)).items;
      const recheck = sample('SearchTour_PRICES.recheck.json') as {
        SearchTour_PRICES: { prices: LivePrice[] };
      };
      fake.reply('SearchTour_PRICES', {
        json: {
          SearchTour_PRICES: {
            ...recheck.SearchTour_PRICES,
            prices: rowsOf(recheck.SearchTour_PRICES.prices),
          },
        },
      });

      const result = await adapter.recheckOffer({
        externalId: offer!.externalId,
        price: offer!.price,
        currency: offer!.currency,
        request: offer!.request,
      });

      expect(result).toEqual({ status: 'unavailable' });
    },
  );

  it('the page after the last one is an answer without prices, not an error', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.beyond-last-page.json') });

    expect(await transport.call('SearchTour_PRICES', PricesAnswerSchema)).toEqual([]);
    expect(await adapter.searchOffers(QUERY, 7)).toEqual({ items: [], skipped: 0, problems: [] });
  });
});
```

Новых тестов 15 (падают 13: случаи четвертей `"    "` и `id` длиннее 1 000 проходят и сейчас): в `samo-prices.spec.ts` — живая цена, `id` в 1 000 символов, 5 случаев страниц, `id` длиннее 1 000, 3 новых случая четвертей; в `samo-live-samples.int-spec.ts` — страница цен и 3 случая перепроверки, где живой ответ отличается от предложения только питанием, только номером или только местами на рейсе обратно (`unavailable`).

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в двух файлах:
- `samo-prices.spec.ts` — 9 тестов: `reads a live price of Kompas` (`unknown`: `… expected string to have <=200 characters (3 of 3 rows unreadable)`) и `keeps an id of up to 1 000 characters` (строка не прочитана: `Cannot read properties of undefined (reading 'externalId')`), 5 случаев `reads the pages of …` (`Cannot read properties of undefined (reading 'parse')`: `PricesPageSchema` ещё нет), четверти `"   R"` и `"Y  F"` (`expected 'unknown' to be 'request'` / `'few'`); случаи `"    "` и `id` длиннее 1 000 проходят и сейчас;
- `samo-live-samples.int-spec.ts` — 4 теста: `a page of prices: its offers and how many pages the search has` и три `a recheck whose answer differs from the offer in …` (предложение для перепроверки берётся из той же страницы): `SupplierError: supplier request SearchTour_PRICES failed: unknown (unexpected answer at SearchTour_PRICES[0].id: Too big: expected string to have <=200 characters (3 of 3 rows unreadable))`.

Строки `Test Files  2 failed | 107 passed (109)` и `Tests  13 failed | 1562 passed (1575)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/suppliers/samo/samo-prices.ts` целиком на:

```ts
import type { OfferAvailability } from '@amin/contracts';
import * as z from 'zod';
import type { SupplierOffer, SupplierSearchQuery } from '../travel-supplier.js';
import {
  samoBoolean,
  samoDate,
  samoDecimal,
  samoInteger,
  samoList,
  samoOptional,
  samoOptionalBoolean,
} from './samo-codecs.js';

/*
 * `SearchTour_PRICES`: its parameters, its answer and how a price becomes an offer of the common
 * model (`docs/discovery/06-samo-api-reference.md`, section 3). The answer is the form the live API
 * of Kompas sends (`apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.json`):
 * `{"SearchTour_PRICES":{"prices":[{…}],"pager":{"current":1,"total":6},"part":…,"searchKey":…}}`,
 * a hundred prices a page; ids, keys and nights as numbers, prices as strings. A plain list of
 * prices is read too.
 */

/**
 * `PARTITION_PRICE` of a search: the cheapest price of each hotel (32), so a page has one row per
 * hotel, cheapest first (`SORT=ASC`). The variants of a hotel are another request.
 */
export const SAMO_SEARCH_GROUPING = 32;

/**
 * `PARTITION_PRICE` of a recheck: the cheapest price of each combination of hotel (32), meal
 * (16), tour (8), placement (4), room (2) and program type (1), so the offer of the search is the
 * cheapest of its own group and comes back among the others. The documentation says a sum of
 * codes groups by each of them; part 7 checks it (reference, section 7, question 10).
 */
export const SAMO_RECHECK_GROUPING = 63;

/**
 * The flags of a price request, sent explicitly: their defaults are not documented and come from
 * the operator's search form (reference, section 3). `FREIGHT` and `FILTER` leave out tours whose
 * flights have no seats and hotels in stop-sale — the search drops those anyway (spec, section 6,
 * step 7), so the one page read holds more that can be sold; the rest restrict nothing: offers
 * confirmed later, promo programs, extra beds and the economy class are all for sale. `DYN_SEPARATE`
 * off: the two-step search of external tours is not used in v1.
 */
export const SAMO_PRICE_FLAGS = {
  FREIGHT: true,
  FILTER: true,
  MOMENT_CONFIRM: false,
  WITHOUT_PROMO: false,
  CHILD_IN_BED: false,
  COMFORTABLE_SEATS: false,
  DYN_SEPARATE: false,
} as const;

/**
 * The largest price and the most nights an offer can have: what the columns of `offers` hold
 * (`numeric(12,2)`, `smallint`), well above anything real. A price beyond is an unreadable row,
 * not a failed write of the whole search.
 */
export const SAMO_MAX_PRICE = 9_999_999_999;
export const SAMO_MAX_NIGHTS = 366;

/**
 * The longest offer id read. The live ids of Kompas are 270 characters (`0x` and hex): SAMO
 * encodes the offer's keys into it, so another installation with more keys may send a longer one;
 * a thousand leaves room for that and still stops a runaway value (the id is stored with every
 * offer and sent back by no request).
 */
export const SAMO_MAX_OFFER_ID_LENGTH = 1_000;

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we keep but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed room note must not cost the offer).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/** A flag we keep but do not need: a value of an unexpected form reads as not said. */
const extraFlag = samoOptionalBoolean.catch(undefined);

/**
 * A stop flag (`stopSale`, `stopSpog`): it decides whether the offer can be sold, so a value of an
 * unexpected form reads as stopped — an offer we cannot be sure of is not offered.
 */
const stopFlag = samoOptionalBoolean.catch(true);

/**
 * One price, read leniently: required are the fields an offer cannot do without — its id, the
 * departure date and nights, the hotel and its resort, the price and its currency; every other
 * field, of any form, is optional; fields not listed here are let through unread.
 */
export const PriceSchema = z.object({
  id: z.string().trim().min(1).max(SAMO_MAX_OFFER_ID_LENGTH),
  checkIn: samoDate,
  nights: samoInteger.pipe(z.int().min(1).max(SAMO_MAX_NIGHTS)),
  townKey: samoId,
  town: extra(z.string().trim()),
  hotelKey: samoId,
  hotel: z.string().trim().min(1),
  star: extra(z.string().trim()),
  room: extra(z.string().trim()),
  roomKey: extra(samoId),
  meal: extra(z.string().trim()),
  mealKey: extra(samoId),
  htPlace: extra(z.string().trim()),
  htPlaceKey: extra(samoId),
  tour: extra(z.string().trim()),
  tourKey: extra(samoId),
  programType: extra(z.string().trim()),
  programTypeKey: extra(samoId),
  checkOut: extra(samoDate),
  price: samoDecimal.pipe(z.number().nonnegative().max(SAMO_MAX_PRICE)),
  currency: z.string().trim().min(1).max(10),
  hotelAvailability: extra(z.string().trim()),
  freights: z.unknown().optional(),
  stopSale: stopFlag,
  stopSpog: stopFlag,
  momentConfirm: extraFlag,
  bron: extraFlag,
  spo: extra(z.string().trim()),
});
export type SamoPrice = z.output<typeof PriceSchema>;

/**
 * `pager` of an answer: page `current` of `total` (`total` 0 with an error, 1 or more otherwise). A
 * malformed one is not said: the prices are what matters.
 */
const PagerSchema = z
  .object({
    current: samoInteger.pipe(z.int().min(0)),
    total: samoInteger.pipe(z.int().min(0)),
  })
  .optional()
  .catch(undefined);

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

/** The prices of an answer (PricesPageSchema), without the pages. */
export const PricesAnswerSchema = PricesPageSchema.transform((page) => page.prices);

/** SAMO's code of places (`Y`, `F`, `R`, `N`) in the common model; anything else is unknown. */
export function availabilityOf(code: unknown): OfferAvailability {
  switch (typeof code === 'string' ? code.trim().toUpperCase() : undefined) {
    case 'Y':
      return 'yes';
    case 'F':
      return 'few';
    case 'R':
      return 'request';
    case 'N':
      return 'no';
    default:
      return 'unknown';
  }
}

/**
 * `hotelAvailability`: a code per quarter of the stay (`YYFR`). A space is a quarter the supplier
 * says nothing of (the live answers of Kompas have `   R`). Rooms run out in any quarter — `no`;
 * otherwise the least certain quarter tells: on request, then few, then yes. A character that is
 * not a code, or no code at all, makes it `unknown` (unless a quarter says `N`).
 */
export function hotelAvailabilityOf(codes: string | undefined): OfferAvailability {
  const quarters = [...(codes ?? '')].filter((code) => code.trim() !== '').map(availabilityOf);
  if (quarters.includes('no')) return 'no';
  if (quarters.length === 0 || quarters.includes('unknown')) return 'unknown';
  if (quarters.includes('request')) return 'request';
  if (quarters.includes('few')) return 'few';
  return 'yes';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Seats on the flight there (`in`) or back (`out`) in the economy class, which the price is for;
 * the other classes cost a surcharge. No `econom` in `freights` — not said.
 */
export function flightAvailabilityOf(
  freights: unknown,
  direction: 'in' | 'out',
): OfferAvailability {
  if (!isRecord(freights)) return 'unknown';
  const econom = freights['econom'];
  return isRecord(econom) ? availabilityOf(econom[direction]) : 'unknown';
}

/**
 * The request of an offer kept for its recheck (`SupplierOffer.request`): the search's party and
 * currency, the offer's hotel, date and nights, and the keys that tell it from the other variants
 * of the hotel. Read back with this schema, so a request stored by an older release that lacks a
 * field fails the recheck clearly instead of asking for something else.
 */
export const SamoOfferRequestSchema = z.object({
  departureId: z.string().regex(/^\d+$/),
  countryId: z.string().regex(/^\d+$/),
  hotelId: z.string().regex(/^\d+$/),
  checkIn: z.iso.date(),
  nights: z.int().min(1),
  adults: z.int().min(1),
  childrenAges: z.array(z.int().min(0)),
  /** `CURRENCY` of the search: the same currency, so the same `convertedPrice` (not used). */
  currencyId: z.string().regex(/^\d+$/),
  roomKey: z.string().optional(),
  mealKey: z.string().optional(),
  placementKey: z.string().optional(),
  tourKey: z.string().optional(),
  programTypeKey: z.string().optional(),
});
export type SamoOfferRequest = z.infer<typeof SamoOfferRequestSchema>;

/** The search a price was found by: what its request repeats. */
export interface SamoPriceContext {
  departureId: string;
  countryId: string;
  adults: number;
  childrenAges: readonly number[];
  currencyId: string;
}

/** A price as an offer of the common model. */
export function toSupplierOffer(price: SamoPrice, context: SamoPriceContext): SupplierOffer {
  const request: SamoOfferRequest = {
    departureId: context.departureId,
    countryId: context.countryId,
    hotelId: price.hotelKey,
    checkIn: price.checkIn,
    nights: price.nights,
    adults: context.adults,
    childrenAges: [...context.childrenAges],
    currencyId: context.currencyId,
  };
  if (price.roomKey !== undefined) request.roomKey = price.roomKey;
  if (price.mealKey !== undefined) request.mealKey = price.mealKey;
  if (price.htPlaceKey !== undefined) request.placementKey = price.htPlaceKey;
  if (price.tourKey !== undefined) request.tourKey = price.tourKey;
  if (price.programTypeKey !== undefined) request.programTypeKey = price.programTypeKey;
  const details: Record<string, string | number | boolean> = {};
  if (price.tour) details['tour'] = price.tour;
  if (price.programType) details['programType'] = price.programType;
  if (price.htPlace) details['placement'] = price.htPlace;
  if (price.checkOut !== undefined) details['checkOut'] = price.checkOut;
  if (price.hotelAvailability) details['hotelAvailability'] = price.hotelAvailability;
  if (price.spo) details['specialOffer'] = price.spo;
  // `bron` (can be booked) is kept, not acted on: every price of the live answers of Kompas has
  // `true`, so what an operator's "no" would mean for a price the search shows is still unseen.
  if (price.bron !== undefined) details['bookable'] = price.bron;
  const offer: SupplierOffer = {
    externalId: price.id,
    hotelExternalId: price.hotelKey,
    hotelName: price.hotel,
    resortExternalId: price.townKey,
    resortName: price.town ?? '',
    room: price.room ?? '',
    meal: price.meal ?? '',
    checkIn: price.checkIn,
    nights: price.nights,
    price: price.price,
    currency: price.currency,
    hotelAvailability: hotelAvailabilityOf(price.hotelAvailability),
    flightThere: flightAvailabilityOf(price.freights, 'in'),
    flightBack: flightAvailabilityOf(price.freights, 'out'),
    // `stopSpog`: the special offer the price comes from is stopped; the price cannot be booked.
    stopSale: price.stopSale === true || price.stopSpog === true,
    request,
    details,
  };
  if (price.star) offer.category = price.star;
  if (price.momentConfirm !== undefined) offer.instantConfirmation = price.momentConfirm;
  return offer;
}

/** The flags as request parameters: `1`/`0`, as the flag codec encodes them. */
function flagParams(): Record<string, number> {
  return Object.fromEntries(
    Object.entries(SAMO_PRICE_FLAGS).map(([name, on]) => [name, Number(z.encode(samoBoolean, on))]),
  );
}

/** The party: `ADULT`, `CHILD` and, with children, their ages (`AGES=3,12`). */
function partyParams(
  adults: number,
  childrenAges: readonly number[],
): Record<string, string | number> {
  return {
    ADULT: adults,
    CHILD: childrenAges.length,
    ...(childrenAges.length > 0 ? { AGES: childrenAges.join(',') } : {}),
  };
}

/** The parameters of a search for page `page` of a query, in currency `currencyId`. */
export function searchParams(
  query: SupplierSearchQuery,
  page: number,
  currencyId: string,
): Record<string, string | number> {
  return {
    TOWNFROMINC: query.departureId,
    STATEINC: query.countryId,
    CHECKIN_BEG: z.encode(samoDate, query.checkIn.from),
    CHECKIN_END: z.encode(samoDate, query.checkIn.to),
    NIGHTS_FROM: query.nights.from,
    NIGHTS_TILL: query.nights.to,
    ...partyParams(query.adults, query.childrenAges),
    CURRENCY: currencyId,
    ...(query.resortIds.length > 0 ? { TOWNS: query.resortIds.join(',') } : {}),
    ...(query.mealIds.length > 0 ? { MEALS: query.mealIds.join(',') } : {}),
    ...(query.starGroupIds.length > 0 ? { STARS: query.starGroupIds.join(',') } : {}),
    ...flagParams(),
    PARTITION_PRICE: SAMO_SEARCH_GROUPING,
    SORT: 'ASC',
    PRICEPAGE: page,
  };
}

/** The parameters of a recheck: the offer's hotel, date, nights and party, its variants apart. */
export function recheckParams(request: SamoOfferRequest): Record<string, string | number> {
  const date = z.encode(samoDate, request.checkIn);
  return {
    TOWNFROMINC: request.departureId,
    STATEINC: request.countryId,
    CHECKIN_BEG: date,
    CHECKIN_END: date,
    NIGHTS_FROM: request.nights,
    NIGHTS_TILL: request.nights,
    ...partyParams(request.adults, request.childrenAges),
    CURRENCY: request.currencyId,
    HOTELS: request.hotelId,
    ...flagParams(),
    PARTITION_PRICE: SAMO_RECHECK_GROUPING,
    SORT: 'ASC',
    PRICEPAGE: 1,
  };
}

/**
 * The offer of a recheck among the prices of its answer: by the supplier's id; when the id is not
 * there (whether SAMO keeps an id between two requests is not documented — reference, section 7,
 * question 13), the cheapest price whose hotel, date, nights and keys (room, meal, placement, tour,
 * program type) are the same; a key the original lacks is not a wildcard — the price must lack it
 * too, or a recheck could answer for another room or meal of the hotel.
 */
export function findRechecked(
  offers: readonly SupplierOffer[],
  externalId: string,
  request: SamoOfferRequest,
): SupplierOffer | undefined {
  const byId = offers.find((offer) => offer.externalId === externalId);
  if (byId) return byId;
  const same = (offer: SupplierOffer) => {
    const other = SamoOfferRequestSchema.safeParse(offer.request);
    if (!other.success) return false;
    const keys = ['roomKey', 'mealKey', 'placementKey', 'tourKey', 'programTypeKey'] as const;
    return (
      offer.hotelExternalId === request.hotelId &&
      offer.checkIn === request.checkIn &&
      offer.nights === request.nights &&
      keys.every((key) => other.data[key] === request[key])
    );
  };
  return offers.filter(same).sort((one, other) => one.price - other.price)[0];
}
```

Замените содержимое `apps/api/src/suppliers/samo/samo-adapter.ts` целиком на:

```ts
import * as z from 'zod';
import { centsOf } from '../../money/money.js';
import { SupplierError } from '../supplier-error.js';
import {
  isSellable,
  type SupplierCallOptions,
  type SupplierCapability,
  type SupplierCountry,
  type SupplierDeparture,
  type SupplierHotel,
  type SupplierListing,
  type SupplierMeal,
  type SupplierOffer,
  type SupplierOfferSnapshot,
  type SupplierRecheck,
  type SupplierResort,
  type SupplierSearchQuery,
  type TravelSupplier,
} from '../travel-supplier.js';
import { samoDecimal, samoList, samoOptional, samoOptionalBoolean } from './samo-codecs.js';
import {
  findRechecked,
  PriceSchema,
  PricesPageSchema,
  recheckParams,
  type SamoPriceContext,
  type SamoPricesPage,
  SamoOfferRequestSchema,
  searchParams,
  toSupplierOffer,
} from './samo-prices.js';
import { type SamoParams, type SamoTransport, untilAborted } from './samo-transport.js';

/**
 * `SearchTour_HOTELS` has no pages: a large country's whole hotel directory comes in one answer
 * (reference, section 2), so it gets at least a minute, more than the default request timeout
 * (15 s). A request-timeout setting above a minute applies to it as well: the heaviest call never
 * gets less time than the others. The sync asks for one at a time per slot, so the wait for a
 * slot does not eat into it.
 */
export const SAMO_HOTELS_TIMEOUT_MS = 60_000;

/**
 * Rows of a directory that may be unreadable before the whole answer counts as unreadable: one in
 * a hundred, at least one, at most 50. A few odd rows are the supplier's data; more mean that our
 * reading of the answer is wrong, and a catalog read wrongly must not be written.
 */
export function unreadableRowsAllowed(rows: number): number {
  return Math.min(50, Math.max(1, Math.floor(rows / 100)));
}

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we show but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed category must not cost the hotel).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/**
 * The two names of a SAMO directory entry, `name` and `nameAlt`. The documentation's example has
 * `name` in Latin and `nameAlt` in Russian (`Moscow` / `Москва`); the live answers of Kompas have
 * it the other way round (`Бишкек` / `BISHKEK`, `Турция` / `Turkey`), or the same text in both
 * (hotels, meal groups, `Гянджа` / `Гянджа`). So the name shown is the one in Cyrillic, whichever
 * field carries it, and `name` when neither or both do; the other is kept as the Latin name only
 * when it differs and is not Cyrillic itself (reference, section 7, question 18).
 */
const NAMES = {
  name: z.string().trim().min(1),
  nameAlt: extra(z.string().trim()),
};

/** A Cyrillic letter: the name that has one is the Russian name. */
const CYRILLIC = /[\u0400-\u04ff]/;

/** The name to show and the Latin one (see NAMES), from the two names of an entry. */
export function samoNames(entry: { name: string; nameAlt?: string | undefined }): {
  name: string;
  latinName?: string;
} {
  const { name, nameAlt } = entry;
  if (nameAlt === undefined || nameAlt === '' || nameAlt === name) return { name };
  if (CYRILLIC.test(nameAlt)) {
    return CYRILLIC.test(name) ? { name } : { name: nameAlt, latinName: name };
  }
  return { name, latinName: nameAlt };
}

/**
 * The answers of the directory methods. Only the fields we use are required; any other field is
 * let through unread (the documentation shows different field sets for one method, and SAMO adds
 * fields between versions). The field tables are in the reference, section 2.
 */

/**
 * `SearchTour_TOWNFROMS`, read strictly: the documentation shows two field sets (`nameAlt`,
 * `stateKey`, `selected` on the API page; `stateFromKey`, `stateFromName` on the method page);
 * both have `id` and `name`.
 */
export const TownFromsSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_STATES`, read strictly: `id` is `STATEINC`; `stateISO`, `restrict` are not used. */
export const StatesSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_TOWNS`, one row: `id` is the search filter `TOWNS`; regions are not used. */
export const TownSchema = z.object({ id: samoId, ...NAMES });

/** `SearchTour_MEALS`, one row: `id` is a meal GROUP, the search filter `MEALS`. */
export const MealSchema = z.object({ id: samoId, ...NAMES });

/**
 * `starGroupList`: group ids (`484`, `4,14`, one number); any separator, empty pieces dropped, and
 * anything else reads as no groups. Deduplicated and sorted numerically, so a reordered answer
 * does not rewrite the hotel's `star_group_keys`.
 */
const starGroups = z
  .unknown()
  .optional()
  .transform((value): string[] => {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
      return [String(value)];
    if (typeof value !== 'string') return [];
    const pieces = value.split(/\D+/).filter((piece) => piece !== '');
    return [...new Set(pieces)].sort((a, b) => Number(a) - Number(b));
  });

/**
 * `SearchTour_HOTELS`, one row. Required: the id, the name and the resort (`townKey`: without it
 * the hotel cannot be found by resort). The category, its id, the groups and the place are
 * optional and read leniently (a villa has no category; `<latitude/>` in the example). `www`,
 * `typeList`, `registry_*`, `selected` are not used.
 */
export const HotelSchema = z.object({
  id: samoId,
  ...NAMES,
  townKey: samoId,
  star: extra(z.string().trim()),
  starKey: extra(samoId),
  starGroupList: starGroups,
  latitude: extra(samoDecimal),
  longitude: extra(samoDecimal),
});

/**
 * `SearchTour_CURRENCIES` of a direction, one row: the id is what `CURRENCY` of a price request
 * takes; `selected` marks the currency of the operator's search form. Names and rates are not used.
 */
export const CurrencySchema = z.object({
  id: samoId,
  selected: samoOptionalBoolean.catch(undefined),
});

/** The answer of a directory read row by row: a list of anything; each row checked on its own. */
const RowsSchema = samoList(z.unknown());

/** A SAMO id passed as a request parameter: digits only (`TOWNFROMINC=2`). */
const SAMO_ID = /^\d+$/;

/**
 * How long the currency of a direction is reused before it is asked again: an operator's search
 * form rarely changes its currency, and a price request needs one every time.
 */
export const SAMO_CURRENCY_TTL_MS = 24 * 60 * 60 * 1000;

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
    if (problems.length < 3) problems.push(`[${index}]${fieldPath(issue?.path ?? [])}`);
  });
  if (skipped > unreadableRowsAllowed(values.length)) {
    throw new SupplierError({
      code: 'unknown',
      action,
      detail: `unexpected answer at ${action}${problems[0] ?? ''}: ${first?.message ?? 'invalid'} (${skipped} of ${values.length} rows unreadable)`,
    });
  }
  return { items, skipped, problems };
}

/** The prices of a `SearchTour_PRICES` answer as offers, read row by row. */
export function readPrices(
  values: readonly unknown[],
  context: SamoPriceContext,
): SupplierListing<SupplierOffer> {
  return readRows('SearchTour_PRICES', values, PriceSchema, (price) =>
    toSupplierOffer(price, context),
  );
}

/**
 * The adapter for SAMO Online API, the same for every supplier on it (Kompas, Crystal Bay); a
 * supplier differs only in its transport (address, token, limits).
 */
export class SamoAdapter implements TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability> = new Set([
    'reference',
    'hotels',
    'search',
    'recheck',
  ]);
  /** The currency id of each direction (`<TOWNFROMINC>:<STATEINC>`) and until when it is reused. */
  readonly #currencies = new Map<string, { id: string; until: number }>();
  /** Lookups of a direction's currency under way: callers that come meanwhile share one. */
  readonly #currencyLookups = new Map<string, Promise<string | undefined>>();

  constructor(private readonly transport: SamoTransport) {}

  async listDepartures(options: SupplierCallOptions = {}): Promise<SupplierDeparture[]> {
    const towns = await this.#call('SearchTour_TOWNFROMS', TownFromsSchema, {}, options);
    return towns.map((town) => ({ externalId: town.id, ...samoNames(town) }));
  }

  async listCountries(
    departureId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierCountry[]> {
    const states = await this.#call(
      'SearchTour_STATES',
      StatesSchema,
      this.#params('SearchTour_STATES', { TOWNFROMINC: departureId }),
      options,
    );
    return states.map((state) => ({ externalId: state.id, ...samoNames(state) }));
  }

  async listResorts(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierResort>> {
    return this.#rows('SearchTour_TOWNS', TownSchema, departureId, countryId, options, (town) => ({
      externalId: town.id,
      countryExternalId: countryId,
      ...samoNames(town),
    }));
  }

  async listMeals(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierMeal>> {
    return this.#rows('SearchTour_MEALS', MealSchema, departureId, countryId, options, (meal) => ({
      externalId: meal.id,
      ...samoNames(meal),
    }));
  }

  async listHotels(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierHotel>> {
    return this.#rows(
      'SearchTour_HOTELS',
      HotelSchema,
      departureId,
      countryId,
      { ...options, minTimeoutMs: SAMO_HOTELS_TIMEOUT_MS },
      (hotel) => {
        const result: SupplierHotel = {
          externalId: hotel.id,
          countryExternalId: countryId,
          resortExternalId: hotel.townKey,
          ...samoNames(hotel),
          starGroupKeys: hotel.starGroupList,
        };
        if (hotel.star) result.stars = hotel.star;
        if (hotel.starKey !== undefined) result.starKey = hotel.starKey;
        const place = coordinates(hotel.latitude, hotel.longitude);
        if (place) Object.assign(result, place);
        return result;
      },
    );
  }

  /**
   * `SearchTour_PRICES`, page `page`: the cheapest price of each hotel (`PARTITION_PRICE=32`),
   * cheapest first, a hundred hotels a page at Kompas, with the number of pages (`pager`). Asked in
   * the currency of the direction (`CURRENCY`, required since SAMO 2026.02). Prices are read row
   * by row; `no_results` (codes 2, 2101, 5000033, …) is no offers.
   */
  async searchOffers(
    query: SupplierSearchQuery,
    page: number,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierOffer>> {
    // A caller that has already given up asks nothing, and starts no lookup others would share.
    options.signal?.throwIfAborted();
    const action = 'SearchTour_PRICES';
    this.#params(action, { TOWNFROMINC: query.departureId, STATEINC: query.countryId });
    this.#idList(action, 'TOWNS', query.resortIds);
    this.#idList(action, 'MEALS', query.mealIds);
    this.#idList(action, 'STARS', query.starGroupIds);
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'PRICEPAGE must be 1 or more',
      });
    }
    const currencyId = await this.#currencyOf(query.departureId, query.countryId, options);
    if (currencyId === undefined) return { items: [], skipped: 0, problems: [] };
    const answer = await this.#prices(searchParams(query, page, currencyId), options);
    const listing = readPrices(answer.prices, {
      departureId: query.departureId,
      countryId: query.countryId,
      adults: query.adults,
      childrenAges: query.childrenAges,
      currencyId,
    });
    return answer.pages ? { ...listing, pages: answer.pages } : listing;
  }

  /**
   * The same price request narrowed to the offer's hotel, date, nights and party, grouped finely
   * enough that the offer is a group of its own (`PARTITION_PRICE=63`); the offer is then found by
   * its id, or by its keys (`findRechecked`). Found and sellable: `same` or `changed` (another price
   * or currency); otherwise — `no_results` included — `unavailable`.
   */
  async recheckOffer(
    snapshot: SupplierOfferSnapshot,
    options: SupplierCallOptions = {},
  ): Promise<SupplierRecheck> {
    // A caller that has already given up asks nothing, and starts no lookup others would share.
    options.signal?.throwIfAborted();
    const action = 'SearchTour_PRICES';
    const parsed = SamoOfferRequestSchema.safeParse(snapshot.request);
    if (!parsed.success) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'the offer was not found by a SAMO search: nothing to ask again',
      });
    }
    const request = parsed.data;
    const answer = await this.#prices(recheckParams(request), options);
    const { items } = readPrices(answer.prices, { ...request });
    const offer = findRechecked(items, snapshot.externalId, request);
    if (offer === undefined || !isSellable(offer)) return { status: 'unavailable' };
    const same =
      offer.currency === snapshot.currency && centsOf(offer.price) === centsOf(snapshot.price);
    return { status: same ? 'same' : 'changed', offer };
  }

  /**
   * The currency of the direction's search form (`selected`; the first one when none is), from
   * `SearchTour_CURRENCIES`, reused for SAMO_CURRENCY_TTL_MS; undefined when the direction lists
   * none (`no_results` included): nothing is sold there. Callers that ask at the same moment —
   * the windows of a search, and other searches of the process (the adapter is one per supplier)
   * — share one request. It is made with no caller's signal, bounded by the transport's own
   * timeout; each caller waits for it only until its own signal aborts, so one caller giving up
   * neither fails the others nor makes itself wait. Only a currency found is kept: a failure is
   * the failure of the searches that asked, and the next search asks again.
   */
  #currencyOf(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions,
  ): Promise<string | undefined> {
    const key = `${departureId}:${countryId}`;
    const known = this.#currencies.get(key);
    if (known && known.until > performance.now()) return Promise.resolve(known.id);
    let lookup = this.#currencyLookups.get(key);
    if (lookup === undefined) {
      lookup = this.#lookUpCurrency(key, departureId, countryId).finally(() => {
        this.#currencyLookups.delete(key);
      });
      // Every caller may give up before the lookup ends: its failure must never go unhandled.
      lookup.catch(() => undefined);
      this.#currencyLookups.set(key, lookup);
    }
    return untilAborted(lookup, options.signal);
  }

  async #lookUpCurrency(
    key: string,
    departureId: string,
    countryId: string,
  ): Promise<string | undefined> {
    const { items } = await this.#rows(
      'SearchTour_CURRENCIES',
      CurrencySchema,
      departureId,
      countryId,
      {},
      (row) => row,
    );
    const chosen = items.find((currency) => currency.selected === true) ?? items[0];
    if (chosen === undefined) return undefined;
    this.#currencies.set(key, { id: chosen.id, until: performance.now() + SAMO_CURRENCY_TTL_MS });
    return chosen.id;
  }

  /** A directory of a departure city and a country, read row by row (`readRows`). */
  async #rows<S extends z.ZodType, T>(
    action: string,
    row: S,
    departureId: string,
    countryId: string,
    options: SupplierCallOptions & { minTimeoutMs?: number },
    map: (value: z.output<S>) => T,
  ): Promise<SupplierListing<T>> {
    const params = this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId });
    const values = await this.#call(action, RowsSchema, params, options);
    return readRows(action, values, row, map);
  }

  /**
   * A call whose "nothing matches" (`no_results`: a departure city with no countries left, a
   * country with no hotels on sale) is an empty directory, not a failure.
   */
  async #call<S extends z.ZodType<unknown[]>>(
    action: string,
    schema: S,
    params: SamoParams,
    options: SupplierCallOptions & { minTimeoutMs?: number },
  ): Promise<z.output<S>> {
    try {
      return await this.transport.call(action, schema, params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return [] as z.output<S>;
      throw error;
    }
  }

  /** A page of `SearchTour_PRICES`; "nothing matches" (`no_results`) is a page without prices. */
  async #prices(params: SamoParams, options: SupplierCallOptions): Promise<SamoPricesPage> {
    try {
      return await this.transport.call('SearchTour_PRICES', PricesPageSchema, params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return { prices: [] };
      throw error;
    }
  }

  /** A list of ids for a filter (`TOWNS=5,4302`): each one a SAMO id, refused before a request. */
  #idList(action: string, name: string, ids: readonly string[]): void {
    for (const id of ids) this.#params(action, { [name]: id });
  }

  /** Ids go into the request as they are: anything but a SAMO id is refused before a request. */
  #params(action: string, params: Record<string, string>): SamoParams {
    for (const [name, value] of Object.entries(params)) {
      if (!SAMO_ID.test(value)) {
        throw new SupplierError({
          code: 'bad_request',
          action,
          detail: `${name} must be a SAMO id`,
        });
      }
    }
    return params;
  }
}

/** `.townKey` for the path `['townKey']`; the row schemas are flat, their keys field names. */
function fieldPath(path: readonly PropertyKey[]): string {
  return path.map((key) => (typeof key === 'number' ? `[${key}]` : `.${String(key)}`)).join('');
}

/**
 * A hotel's place on the map: both coordinates within the globe's ranges. `0, 0` (a point in the
 * ocean) is how a missing place is often filled in, and one coordinate without the other places
 * nothing: both mean "no place", not a failed sync.
 */
function coordinates(
  latitude: number | undefined,
  longitude: number | undefined,
): { latitude: number; longitude: number } | undefined {
  if (latitude === undefined || longitude === undefined) return undefined;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  if (latitude === 0 && longitude === 0) return undefined;
  return { latitude, longitude };
}
```

Замените содержимое `apps/api/src/suppliers/travel-supplier.ts` целиком на:

```ts
import type { OfferAvailability } from '@amin/contracts';

/**
 * What a supplier adapter can do (spec, section 5). An adapter declares its capabilities; the core
 * checks the declaration before it calls. `reference`, `hotels`, `search` and `recheck` are
 * required of every adapter, so their methods are required members of TravelSupplier: parts 1 and
 * 2 have `reference` and `hotels` (hotel details, `getHotel`, come with the first hotel card),
 * part 4 `search` and `recheck`. `booking` is optional and no adapter of v1 has it: its
 * methods, when they come, are optional members (`createBooking?`), present only on an adapter
 * that declares `booking`.
 */
export const SUPPLIER_CAPABILITIES = [
  'reference',
  'hotels',
  'search',
  'recheck',
  'booking',
] as const;
export type SupplierCapability = (typeof SUPPLIER_CAPABILITIES)[number];

export interface SupplierCallOptions {
  /** Cancels the call: the method rejects with the signal's reason. */
  signal?: AbortSignal;
}

/**
 * Names as a supplier gives them. `name` is the one to show: Russian where the supplier has it;
 * `latinName` is the Latin one, when the supplier sends one besides the Russian.
 */
interface SupplierNames {
  name: string;
  latinName?: string;
}

/** A city tours depart from, as the supplier names and numbers it. */
export interface SupplierDeparture extends SupplierNames {
  /** The supplier's id, as text (SAMO: `TOWNFROMINC`). */
  externalId: string;
}

/** A country the supplier sells tours to from a departure city. */
export interface SupplierCountry extends SupplierNames {
  /** SAMO: `STATEINC`. */
  externalId: string;
}

/** A resort (SAMO: a town) of a country. */
export interface SupplierResort extends SupplierNames {
  /** SAMO: the town id, the search filter `TOWNS`. */
  externalId: string;
  countryExternalId: string;
}

/** A meal group (`AI`, `BB`): what a search filters meals by. */
export interface SupplierMeal extends SupplierNames {
  /** SAMO: the meal group id, the search filter `MEALS`. */
  externalId: string;
}

/** A hotel of a country: what is needed to name, place and filter it. */
export interface SupplierHotel extends SupplierNames {
  /** SAMO: the hotel id, the search filter `HOTELS` and `hotelKey` of a price. */
  externalId: string;
  /** The country it was listed under. */
  countryExternalId: string;
  resortExternalId: string;
  /** The category as the supplier writes it (`*****`, `HV-1`); absent when it has none. */
  stars?: string;
  /** The id of that category. */
  starKey?: string;
  /** The category groups it belongs to (SAMO: the search filter `STARS`); may be empty. */
  starGroupKeys: string[];
  /** Both or neither, within the ranges of the globe. */
  latitude?: number;
  longitude?: number;
}

/**
 * A large directory as read: the rows that could be read, and how many could not. A row without a
 * field we need (an id, a name, a hotel's resort) is left out rather than failing the whole
 * directory; too many such rows fail the call (`unknown`): then it is our reading that is wrong.
 */
export interface SupplierListing<T> {
  items: T[];
  /** Rows left out. */
  skipped: number;
  /** Where the first few left-out rows went wrong (`[3].townKey`), without their values. */
  problems: string[];
  /**
   * A list that comes in pages (the offers of a search): this is page `current` of `total`, as the
   * supplier says; absent when it does not say.
   */
  pages?: { current: number; total: number };
}

/**
 * A search as one supplier is asked: the names of the request already turned into this supplier's
 * ids by its catalog, and one window of departure dates. Empty lists filter nothing.
 */
export interface SupplierSearchQuery {
  departureId: string;
  countryId: string;
  /** Resorts (SAMO: `TOWNS`). */
  resortIds: readonly string[];
  /** Meal groups (SAMO: `MEALS`). */
  mealIds: readonly string[];
  /** Hotel category groups (SAMO: `STARS`). */
  starGroupIds: readonly string[];
  /** Departure dates, ISO `YYYY-MM-DD`, both ends included. */
  checkIn: { from: string; to: string };
  nights: { from: number; to: number };
  adults: number;
  childrenAges: readonly number[];
}

/**
 * What an adapter needs to ask for an offer again (`recheckOffer`): its own parameters, plain JSON,
 * kept with the offer as they came. The core stores it and gives it back, never reads it.
 */
export type SupplierOfferRequest = Readonly<Record<string, unknown>>;

/**
 * An offer in the common model (spec, section 4 «Продажа», `offers`): one tour of one hotel, as
 * the supplier priced it for the party of the request.
 */
export interface SupplierOffer {
  /** The supplier's id of the offer (SAMO: the `id` of a price). */
  externalId: string;
  hotelExternalId: string;
  hotelName: string;
  resortExternalId: string;
  resortName: string;
  /** The hotel's category as the supplier writes it (`*****`, `HV-1`); absent when it has none. */
  category?: string;
  room: string;
  meal: string;
  /** The departure date, ISO `YYYY-MM-DD`. */
  checkIn: string;
  nights: number;
  /** The price for the whole party, in `currency` as the supplier names it (`USD`). */
  price: number;
  currency: string;
  hotelAvailability: OfferAvailability;
  flightThere: OfferAvailability;
  flightBack: OfferAvailability;
  /** Confirmed at once on booking; absent when the supplier does not say. */
  instantConfirmation?: boolean;
  /** The supplier stopped selling it (stop-sale). */
  stopSale: boolean;
  request: SupplierOfferRequest;
  /** What else the supplier said of the offer that is worth keeping with it (`offers.raw`). */
  details: Readonly<Record<string, string | number | boolean>>;
}

/** An offer as it was found, for a recheck: the supplier's id, the price and the request. */
export interface SupplierOfferSnapshot {
  externalId: string;
  price: number;
  currency: string;
  request: SupplierOfferRequest;
}

/**
 * What a recheck found (spec, section 5): `same` and `changed` carry the offer as it is now (the
 * new price with `changed`); `unavailable` — it is gone, out of places or stopped.
 */
export type SupplierRecheck =
  | { status: 'same'; offer: SupplierOffer }
  | { status: 'changed'; offer: SupplierOffer }
  | { status: 'unavailable' };

/**
 * An offer that can be sold: places in the hotel and on both flights are not known to be gone, and
 * it is not stopped (spec, section 6, step 7). Places on request and unknown places count as
 * places: the manager asks.
 */
export function isSellable(offer: SupplierOffer): boolean {
  return (
    !offer.stopSale &&
    offer.hotelAvailability !== 'no' &&
    offer.flightThere !== 'no' &&
    offer.flightBack !== 'no'
  );
}

/**
 * The contract every supplier adapter implements. A method fails with a SupplierError, whose
 * `code` is one of SUPPLIER_ERROR_CODES (supplier-error.ts), except a call the caller cancelled:
 * that one rejects with the reason of the caller's signal, which need not be a SupplierError.
 * A list method answers an empty list when the supplier reports that nothing matches
 * (`no_results`). The departure cities and the countries are read strictly (a bad row fails the
 * call: they decide what the rest of the catalog is); the large directories of a country are read
 * row by row (`SupplierListing`), and so are the offers of a search. Later parts add methods here,
 * one group per capability; the shape stays.
 *
 * The lists of a country take the departure city too: SAMO answers them only for a pair of
 * departure city and country (`TOWNFROMINC` and `STATEINC` are both required), so the spec's
 * `listResorts(country)` and `listMeals()` became `(departure, country)`.
 */
export interface TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability>;

  /** `reference`: the cities tours depart from. */
  listDepartures(options?: SupplierCallOptions): Promise<SupplierDeparture[]>;

  /** `reference`: the countries sold from a departure city (the routes). */
  listCountries(departureId: string, options?: SupplierCallOptions): Promise<SupplierCountry[]>;

  /** `reference`: the resorts of a country, as sold from a departure city. */
  listResorts(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierResort>>;

  /** `reference`: the meal groups of a country, as sold from a departure city. */
  listMeals(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierMeal>>;

  /** `hotels`: the hotels of a country, as sold from a departure city; one answer, no pages. */
  listHotels(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierHotel>>;

  /**
   * `search`: page `page` (from 1) of the offers matching the query, cheapest first, as the
   * supplier sorts them, with how many pages there are when the supplier says (`pages`); nothing
   * matches, or a page after the last — an empty listing. Every offer comes as the supplier gave
   * it: one without places or stopped is the caller's to drop (`isSellable`).
   */
  searchOffers(
    query: SupplierSearchQuery,
    page: number,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierOffer>>;

  /**
   * `recheck`: asks for the offer again — the same request narrowed to its hotel, date, nights and
   * party — and finds it in the answer.
   */
  recheckOffer(
    snapshot: SupplierOfferSnapshot,
    options?: SupplierCallOptions,
  ): Promise<SupplierRecheck>;
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  109 passed (109)` и `Tests  1575 passed (1575)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  109 passed (109)` и `Tests  1575 passed (1575)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "fix(samo): read live price pages: long offer ids, the pager, blank availability quarters" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Валюта запроса и перепроверка на живом ответе

Цены спрашиваются в долларах США, если направление их даёт; перепроверка проверена на живом ответе Kompas, где `id` предложения меняется.

**Files:**
- Modify: `apps/api/src/suppliers/samo/samo-adapter.ts` (весь файл: `CurrencySchema` с `alias` и `currencyISO`, `SAMO_SEARCH_CURRENCY`, выбор валюты, комментарий `SAMO_HOTELS_TIMEOUT_MS` с замером)
- Modify: `apps/api/src/suppliers/samo/samo-prices.ts` (весь файл: комментарии `SAMO_RECHECK_GROUPING` и `findRechecked` по живым ответам)
- Modify: `apps/api/test/samo-adapter-search.int-spec.ts` (весь файл: два случая выбора доллара)
- Modify: `apps/api/test/samo-live-samples.int-spec.ts` (весь файл: валюта страницы, перепроверка)

**Interfaces:**
- Consumes (часть 4): `SamoAdapter.searchOffers`, `recheckOffer`, `findRechecked`; (Task 3): `PricesPageSchema`.
- Produces: `SAMO_SEARCH_CURRENCY` (`'USD'`); `CurrencySchema` с `alias`, `currencyISO`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/test/samo-adapter-search.int-spec.ts` целиком на:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type {
  SupplierOffer,
  SupplierOfferSnapshot,
  SupplierSearchQuery,
} from '../src/suppliers/travel-supplier.js';
import {
  type FakeSamoReply,
  FakeSamoServer,
  SAMO_FIXTURES_DIR,
} from './support/fake-samo-server.js';

const TOKEN = 'fake-samo-token-search';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** The one price of the fixture (the documentation's example). */
const PRICE = (
  JSON.parse(readFileSync(path.join(SAMO_FIXTURES_DIR, 'SearchTour_PRICES.json'), 'utf8')) as {
    SearchTour_PRICES: { prices: Record<string, unknown>[] };
  }
).SearchTour_PRICES.prices[0]!;

const prices = (...list: Record<string, unknown>[]): FakeSamoReply => ({
  json: { SearchTour_PRICES: { prices: list } },
});

const QUERY: SupplierSearchQuery = {
  departureId: '2',
  countryId: '6',
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 1,
  childrenAges: [],
};

/** The SupplierError a call rejected with (any other outcome fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

const snapshotOf = (offer: SupplierOffer): SupplierOfferSnapshot => ({
  externalId: offer.externalId,
  price: offer.price,
  currency: offer.currency,
  request: offer.request,
});

describe('SamoAdapter: search and recheck', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  const adapterWith = (token: string) =>
    new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(token) },
        logger: silent,
      }),
    );

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
  });

  beforeEach(() => {
    // A new adapter per test: it keeps the currency of each direction it has asked for.
    adapter = adapterWith(TOKEN);
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('declares search and recheck', () => {
    expect([...adapter.capabilities]).toEqual(['reference', 'hotels', 'search', 'recheck']);
  });

  it('asks for the currency of the direction once, then for prices in it, and reads the offers', async () => {
    const listing = await adapter.searchOffers(QUERY, 1);
    await adapter.searchOffers(QUERY, 1);

    expect(listing).toMatchObject({ skipped: 0, problems: [] });
    expect(listing.items).toHaveLength(1);
    expect(listing.items[0]).toMatchObject({
      hotelName: 'Adora Golf Resort',
      price: 601,
      currency: 'USD',
      request: { departureId: '2', countryId: '6', currencyId: '1', hotelId: '16531' },
    });
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
      'SearchTour_PRICES',
    ]);
    expect(fake.requests[0]!.params).toMatchObject({ TOWNFROMINC: '2', STATEINC: '6' });
    expect(fake.requests[1]!.params).toEqual({
      samo_action: 'api',
      version: '1.0',
      type: 'json',
      action: 'SearchTour_PRICES',
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261101',
      CHECKIN_END: '20261107',
      NIGHTS_FROM: '7',
      NIGHTS_TILL: '10',
      ADULT: '1',
      CHILD: '0',
      // The currency the fixture marks `selected`: the operator's search form shows prices in it.
      CURRENCY: '1',
      FREIGHT: '1',
      FILTER: '1',
      MOMENT_CONFIRM: '0',
      WITHOUT_PROMO: '0',
      CHILD_IN_BED: '0',
      COMFORTABLE_SEATS: '0',
      DYN_SEPARATE: '0',
      PARTITION_PRICE: '32',
      SORT: 'ASC',
      PRICEPAGE: '1',
    });
  });

  it('asks once for the currency of a direction that windows of one search need at the same time', async () => {
    fake.reply('SearchTour_CURRENCIES', { delayMs: 100 });

    const listings = await Promise.all([
      adapter.searchOffers(QUERY, 1),
      adapter.searchOffers({ ...QUERY, checkIn: { from: '2026-11-08', to: '2026-11-14' } }, 1),
    ]);

    expect(listings.map((listing) => listing.items.length)).toEqual([1, 1]);
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
      'SearchTour_PRICES',
    ]);
  });

  it('still gives the currency to a search that waits for it when the one that asked first gives up', async () => {
    fake.reply('SearchTour_CURRENCIES', { delayMs: 200 });
    const first = new AbortController();
    const reason = new Error('the first search gave up');
    const firstSearch = adapter.searchOffers(QUERY, 1, { signal: first.signal });
    const secondSearch = adapter.searchOffers(
      { ...QUERY, checkIn: { from: '2026-11-08', to: '2026-11-14' } },
      1,
      { signal: new AbortController().signal },
    );
    setTimeout(() => first.abort(reason), 50);

    await expect(firstSearch).rejects.toBe(reason);
    expect((await secondSearch).items).toHaveLength(1);
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
    ]);
  });

  it('lets a search that waits for the currency give up at once, without waiting for the request', async () => {
    fake.reply('SearchTour_CURRENCIES', { delayMs: 1_000 });
    const firstSearch = adapter.searchOffers(QUERY, 1);
    const waiting = new AbortController();
    const reason = new Error('the waiting search gave up');
    const waitingSearch = adapter.searchOffers(
      { ...QUERY, checkIn: { from: '2026-11-08', to: '2026-11-14' } },
      1,
      { signal: waiting.signal },
    );
    setTimeout(() => waiting.abort(reason), 50);
    const started = performance.now();

    await expect(waitingSearch).rejects.toBe(reason);
    expect(performance.now() - started).toBeLessThan(500);
    expect((await firstSearch).items).toHaveLength(1);
  });

  it('asks nothing for a caller that has already given up, and leaves no rejection unhandled', async () => {
    fake.reply('SearchTour_CURRENCIES', { status: 503, raw: 'Service Unavailable' });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      const reason = new Error('given up before asking');
      const signal = AbortSignal.abort(reason);

      await expect(adapter.searchOffers(QUERY, 1, { signal })).rejects.toBe(reason);
      await expect(
        adapter.recheckOffer(
          { externalId: '0x1', price: 1, currency: 'USD', request: {} },
          { signal },
        ),
      ).rejects.toBe(reason);
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(fake.requests).toEqual([]);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('leaves no rejection unhandled when every caller of a failing currency lookup gave up', async () => {
    fake.reply('SearchTour_CURRENCIES', { status: 503, raw: 'Service Unavailable', delayMs: 150 });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      const controller = new AbortController();
      const reason = new Error('gave up while the lookup ran');
      const search = adapter.searchOffers(QUERY, 1, { signal: controller.signal });
      setTimeout(() => controller.abort(reason), 30);

      await expect(search).rejects.toBe(reason);
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(fake.requests.map((request) => request.action)).toEqual(['SearchTour_CURRENCIES']);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('asks for the currency again for another direction', async () => {
    await adapter.searchOffers(QUERY, 1);
    await adapter.searchOffers({ ...QUERY, countryId: '1867' }, 1);

    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
    ]);
  });

  it('takes the first currency when none is selected', async () => {
    fake.reply('SearchTour_CURRENCIES', {
      json: {
        SearchTour_CURRENCIES: [
          { id: '3', name: 'euro', selected: '0' },
          { id: '2', name: 'dollar', selected: '' },
        ],
      },
    });

    await adapter.searchOffers(QUERY, 1);

    expect(fake.requests[1]!.params['CURRENCY']).toBe('3');
  });

  it.each([
    [
      'its alias',
      [
        { id: 1, alias: 'KZT', currencyISO: 'KZT', selected: 1 },
        { id: 2, alias: 'USD', currencyISO: 'USD', selected: 0 },
      ],
      '2',
    ],
    [
      'its ISO code alone, in any case',
      [
        { id: '3', currencyISO: 'EUR', selected: '1' },
        { id: '5', currencyISO: 'usd', selected: '' },
      ],
      '5',
    ],
  ])(
    'asks in US dollars when the direction lists them by %s, whatever its form selects',
    async (_case, currencies, id) => {
      fake.reply('SearchTour_CURRENCIES', { json: { SearchTour_CURRENCIES: currencies } });

      await adapter.searchOffers(QUERY, 1);

      expect(fake.requests[1]!.params['CURRENCY']).toBe(id);
    },
  );

  it.each([
    ['an empty list', { json: { SearchTour_CURRENCIES: [] } }],
    ['no results', { samoError: 2 }],
  ])(
    'finds no offers, without asking for prices, where the direction has %s of currencies',
    async (_case, reply: FakeSamoReply) => {
      fake.reply('SearchTour_CURRENCIES', reply);

      expect(await adapter.searchOffers(QUERY, 1)).toEqual({ items: [], skipped: 0, problems: [] });
      expect(fake.requests.map((request) => request.action)).toEqual(['SearchTour_CURRENCIES']);
    },
  );

  it('asks for the currency again when asking for it failed', async () => {
    fake.reply('SearchTour_CURRENCIES', { status: 503, raw: 'Service Unavailable' });
    const error = await supplierError(adapter.searchOffers(QUERY, 1));
    fake.reset();

    await adapter.searchOffers(QUERY, 1);

    expect(error).toMatchObject({ code: 'unavailable', action: 'SearchTour_CURRENCIES' });
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
    ]);
  });

  it.each([101, 102, 105])(
    'fails with narrow_range when the supplier says the range is too wide (%i)',
    async (samoCode) => {
      fake.reply('SearchTour_PRICES', { samoError: samoCode, message: 'уменьшите интервал' });

      const error = await supplierError(adapter.searchOffers(QUERY, 1));

      expect(error).toMatchObject({ code: 'narrow_range', samoCode, action: 'SearchTour_PRICES' });
    },
  );

  it.each([2, 2101])('finds no offers when the supplier has none (%i)', async (samoCode) => {
    fake.reply('SearchTour_PRICES', { samoError: samoCode, message: 'цен не найдено' });

    expect(await adapter.searchOffers(QUERY, 1)).toEqual({ items: [], skipped: 0, problems: [] });
  });

  it('passes a refused token on as auth', async () => {
    const error = await supplierError(adapterWith('fake-other-token').searchOffers(QUERY, 1));

    expect(error).toMatchObject({ code: 'auth', httpStatus: 403 });
  });

  it.each([
    ['a resort', { resortIds: ['5', 'Kemer'] }],
    ['a meal group', { mealIds: ['1;2'] }],
    ['a category group', { starGroupIds: [''] }],
    ['a departure city', { departureId: 'Bishkek' }],
  ])(
    'refuses %s that is not a SAMO id before any request',
    async (_case, change: Partial<SupplierSearchQuery>) => {
      const error = await supplierError(adapter.searchOffers({ ...QUERY, ...change }, 1));

      expect(error.code).toBe('bad_request');
      expect(fake.requests).toEqual([]);
    },
  );

  it('refuses a page before the first', async () => {
    const error = await supplierError(adapter.searchOffers(QUERY, 0));

    expect(error.code).toBe('bad_request');
    expect(fake.requests).toEqual([]);
  });

  describe('recheck', () => {
    let found: SupplierOffer;

    beforeEach(async () => {
      found = (await adapter.searchOffers({ ...QUERY, childrenAges: [5] }, 1)).items[0]!;
      fake.reset();
    });

    it('finds the offer at the same price, asking for its own date, nights, hotel and party', async () => {
      const result = await adapter.recheckOffer(snapshotOf(found));

      expect(result).toEqual({ status: 'same', offer: found });
      expect(fake.requests).toHaveLength(1);
      expect(fake.requests[0]!.params).toMatchObject({
        action: 'SearchTour_PRICES',
        CHECKIN_BEG: '20140215',
        CHECKIN_END: '20140215',
        NIGHTS_FROM: '13',
        NIGHTS_TILL: '13',
        ADULT: '1',
        CHILD: '1',
        AGES: '5',
        CURRENCY: '1',
        HOTELS: '16531',
        PARTITION_PRICE: '63',
      });
    });

    it('reports a new price', async () => {
      fake.reply('SearchTour_PRICES', prices({ ...PRICE, price: '650.5' }));

      const result = await adapter.recheckOffer(snapshotOf(found));

      expect(result).toMatchObject({ status: 'changed', offer: { price: 650.5 } });
    });

    it('compares a price of more than two decimals as the stored one, to the cent, half up', async () => {
      // The search stored 1.005 as 1.01 (half up); 1.005 × 100 is 100.49999… as a float.
      fake.reply('SearchTour_PRICES', prices({ ...PRICE, price: '1.005' }));

      const result = await adapter.recheckOffer({ ...snapshotOf(found), price: 1.01 });

      expect(result).toMatchObject({ status: 'same', offer: { price: 1.005 } });
    });

    it('finds the offer by its keys when the supplier gave it another id', async () => {
      fake.reply(
        'SearchTour_PRICES',
        prices(
          { ...PRICE, id: '0xnew', mealKey: '116', price: '500' },
          { ...PRICE, id: '0xsame', price: '601' },
        ),
      );

      const result = await adapter.recheckOffer(snapshotOf(found));

      expect(result).toMatchObject({ status: 'same', offer: { externalId: '0xsame' } });
    });

    it.each([
      ['the supplier has no prices', { samoError: 2 }],
      ['the offer is not among the prices', prices({ ...PRICE, id: '0xother', roomKey: '9' })],
      ['the hotel stopped selling it', prices({ ...PRICE, stopSale: '1' })],
      [
        'the flight back has no seats',
        prices({ ...PRICE, freights: { econom: { in: 'Y', out: 'N' } } }),
      ],
      ['the hotel has no rooms', prices({ ...PRICE, hotelAvailability: 'YNYY' })],
    ])('is unavailable when %s', async (_case, reply: FakeSamoReply) => {
      fake.reply('SearchTour_PRICES', reply);

      expect(await adapter.recheckOffer(snapshotOf(found))).toEqual({ status: 'unavailable' });
    });

    it('passes a failure of the supplier on', async () => {
      fake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });

      const error = await supplierError(adapter.recheckOffer(snapshotOf(found)));

      expect(error.code).toBe('unavailable');
    });

    it('refuses, without a request, an offer that a SAMO search did not find', async () => {
      const error = await supplierError(
        adapter.recheckOffer({ ...snapshotOf(found), request: { hotel: 'Adora' } }),
      );

      expect(error.code).toBe('bad_request');
      expect(fake.requests).toEqual([]);
    });
  });
});
```

Замените содержимое `apps/api/test/samo-live-samples.int-spec.ts` целиком на:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { PricesAnswerSchema } from '../src/suppliers/samo/samo-prices.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierSearchQuery } from '../src/suppliers/travel-supplier.js';
import { FakeSamoServer, KOMPAS_FIXTURES_DIR } from './support/fake-samo-server.js';

/*
 * The live answers of Kompas (`fixtures/samo/kompas`, see the README of `fixtures/samo`) as the
 * transport and the adapter read them: what SAMO really sends, not what its documentation shows.
 */

const TOKEN = 'fake-samo-token-live';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** The search of the live price sample: Bishkek to the Emirates, a week of dates, 7 nights. */
const QUERY: SupplierSearchQuery = {
  departureId: '912',
  countryId: '23',
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
  checkIn: { from: '2026-10-15', to: '2026-10-21' },
  nights: { from: 7, to: 7 },
  adults: 2,
  childrenAges: [],
};

/** A price row of a live sample, as the server sent it. */
type LivePrice = Record<string, unknown>;

/** A live sample of the Kompas folder, as the server sent it. */
const sample = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(KOMPAS_FIXTURES_DIR, file), 'utf8')) as unknown;

/** The SupplierError a call rejected with (any other outcome fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

describe('the live answers of Kompas', () => {
  let fake: FakeSamoServer;
  let transport: SamoTransport;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN, { fixturesDir: KOMPAS_FIXTURES_DIR });
  });

  beforeEach(() => {
    transport = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: silent,
    });
    adapter = new SamoAdapter(transport);
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('come from the Kompas folder: a plain list under the method name, numbers as numbers', async () => {
    const towns = await transport.call('SearchTour_TOWNFROMS', z.array(z.unknown()));

    expect(towns).toHaveLength(4);
    expect(towns[0]).toMatchObject({ id: 538, name: 'Вена', nameAlt: 'VIENNA', selected: 0 });
  });

  it('every directory sample is read without leaving a row out', async () => {
    const [departures, countries, resorts, meals, hotels] = await Promise.all([
      adapter.listDepartures(),
      adapter.listCountries('912'),
      adapter.listResorts('912', '17'),
      adapter.listMeals('912', '17'),
      adapter.listHotels('912', '28'),
    ]);

    expect(departures.map((one) => one.externalId)).toEqual(['538', '1512', '912', '2116']);
    expect(countries.map((one) => one.externalId)).toEqual(['61', '23', '17']);
    expect(resorts).toMatchObject({ skipped: 0, problems: [] });
    expect(resorts.items.map((one) => one.externalId)).toEqual(['95', '29', '1927', '1983']);
    expect(meals).toMatchObject({ skipped: 0, problems: [] });
    expect(meals.items).toHaveLength(6);
    expect(hotels).toMatchObject({ skipped: 0, problems: [] });
    // Two hotels have a place on the map; the other two send `""` for both coordinates.
    expect(hotels.items.map((one) => [one.externalId, one.latitude, one.longitude])).toEqual([
      ['37991', 7.8901, 98.2971],
      ['41949', 7.894899, 98.298869],
      ['45818', undefined, undefined],
      ['43932', undefined, undefined],
    ]);
  });

  it('names in Russian, with the Latin name only where the supplier has a different one', async () => {
    const [departures, countries, resorts, meals, hotels] = await Promise.all([
      adapter.listDepartures(),
      adapter.listCountries('912'),
      adapter.listResorts('912', '17'),
      adapter.listMeals('912', '17'),
      adapter.listHotels('912', '28'),
    ]);

    expect(departures).toEqual([
      { externalId: '538', name: 'Вена', latinName: 'VIENNA' },
      { externalId: '1512', name: 'Гянджа' },
      { externalId: '912', name: 'Бишкек', latinName: 'BISHKEK' },
      { externalId: '2116', name: 'Ош', latinName: 'Osh' },
    ]);
    expect(countries).toEqual([
      { externalId: '61', name: 'Азербайджан', latinName: 'Azerbaijan' },
      { externalId: '23', name: 'ОАЭ', latinName: 'UAE' },
      { externalId: '17', name: 'Турция', latinName: 'Turkey' },
    ]);
    expect(resorts.items.map(({ name, latinName }) => [name, latinName])).toEqual([
      ['Алания', 'Alanya'],
      ['Анталия', 'ANTALYA'],
      ['Демре', 'Demre'],
      ['Кунду', 'Kundu'],
    ]);
    expect(meals.items.map((meal) => meal.name)).toEqual([
      'AI',
      'BB',
      'FB',
      'HB',
      'ROOM ONLY',
      'UAI',
    ]);
    expect(meals.items.every((meal) => meal.latinName === undefined)).toBe(true);
    expect(hotels.items[0]).toEqual({
      externalId: '37991',
      countryExternalId: '28',
      resortExternalId: '1317',
      name: 'AMATA PATONG',
      stars: '4*',
      starKey: '4',
      starGroupKeys: ['10002'],
      latitude: 7.8901,
      longitude: 98.2971,
    });
  });

  it('a range too wide is SAMO error 101 inside an answer of HTTP 200', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.error-101.json') });

    const error = await supplierError(transport.call('SearchTour_PRICES', PricesAnswerSchema));

    expect(error).toMatchObject({ code: 'narrow_range', samoCode: 101, httpStatus: 200 });
  });

  it('a route the supplier does not sell is SAMO error 5000033 with HTTP 422: nothing found', async () => {
    fake.reply('SearchTour_PRICES', {
      status: 422,
      json: sample('SearchTour_PRICES.error-5000033.json'),
    });

    const error = await supplierError(transport.call('SearchTour_PRICES', PricesAnswerSchema));

    expect(error).toMatchObject({ code: 'no_results', samoCode: 5000033, httpStatus: 422 });
    expect(error.detail).toBe('Search is unavailable for this route');
  });

  it('a page of prices: its offers and how many pages the search has', async () => {
    const listing = await adapter.searchOffers(QUERY, 1);

    expect(listing).toMatchObject({ skipped: 0, problems: [], pages: { current: 1, total: 6 } });
    // In dollars (id 2), though the operator's form selects tenge (id 1).
    expect(fake.requests.map((request) => [request.action, request.params['CURRENCY']])).toEqual([
      ['SearchTour_CURRENCIES', undefined],
      ['SearchTour_PRICES', '2'],
    ]);
    expect(listing.items.map((offer) => [offer.hotelName, offer.price, offer.currency])).toEqual([
      ['Red Castle Hotel*', 1524.2, 'USD'],
      ['Royal Tulip Hotel Dubai', 1548.65, 'USD'],
      ['La Quinta By Wyndham Dubai Jumeirah', 1551.1, 'USD'],
    ]);
  });

  it('a recheck finds the offer of the search by its keys: the id comes back changed', async () => {
    const [offer] = (await adapter.searchOffers(QUERY, 1)).items;
    const recheck = sample('SearchTour_PRICES.recheck.json') as {
      SearchTour_PRICES: { prices: { id: string; meal: string }[] };
    };
    fake.reply('SearchTour_PRICES', { json: recheck });

    const result = await adapter.recheckOffer({
      externalId: offer!.externalId,
      price: offer!.price,
      currency: offer!.currency,
      request: offer!.request,
    });

    const [same] = recheck.SearchTour_PRICES.prices;
    expect(same!.id).not.toBe(offer!.externalId);
    expect(result).toMatchObject({
      status: 'same',
      offer: { externalId: same!.id, price: 1524.2, currency: 'USD', meal: 'ROOM ONLY' },
    });
    expect(fake.requests.at(-1)!.params).toMatchObject({
      CHECKIN_BEG: '20261016',
      CHECKIN_END: '20261016',
      NIGHTS_FROM: '7',
      HOTELS: '33820',
      CURRENCY: '2',
      PARTITION_PRICE: '63',
    });
  });

  it.each([
    // The second live row: the same hotel, room, placement, tour and program, another meal.
    ['only its meal', (rows: LivePrice[]) => [rows[1]!]],
    ['only its room', (rows: LivePrice[]) => [{ ...rows[0]!, roomKey: 84 }]],
    [
      'only the seats on the flight back',
      (rows: LivePrice[]) => [
        { ...rows[0]!, freights: { econom: { in: 'Y', class: '', out: 'N' } } },
      ],
    ],
  ])(
    'a recheck whose answer differs from the offer in %s finds it unavailable',
    async (_case, rowsOf) => {
      const [offer] = (await adapter.searchOffers(QUERY, 1)).items;
      const recheck = sample('SearchTour_PRICES.recheck.json') as {
        SearchTour_PRICES: { prices: LivePrice[] };
      };
      fake.reply('SearchTour_PRICES', {
        json: {
          SearchTour_PRICES: {
            ...recheck.SearchTour_PRICES,
            prices: rowsOf(recheck.SearchTour_PRICES.prices),
          },
        },
      });

      const result = await adapter.recheckOffer({
        externalId: offer!.externalId,
        price: offer!.price,
        currency: offer!.currency,
        request: offer!.request,
      });

      expect(result).toEqual({ status: 'unavailable' });
    },
  );

  it('the page after the last one is an answer without prices, not an error', async () => {
    fake.reply('SearchTour_PRICES', { json: sample('SearchTour_PRICES.beyond-last-page.json') });

    expect(await transport.call('SearchTour_PRICES', PricesAnswerSchema)).toEqual([]);
    expect(await adapter.searchOffers(QUERY, 7)).toEqual({ items: [], skipped: 0, problems: [] });
  });
});
```

Новых тестов 3: два случая выбора доллара и перепроверка на живом ответе; в тесте страницы цен добавлена проверка валюты запроса.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в двух файлах, 4 теста:
- `samo-adapter-search.int-spec.ts` — оба случая `asks in US dollars when the direction lists them by …` (`expected '1' to be '2'`, `expected '3' to be '5'`: спрашивается выбранная валюта);
- `samo-live-samples.int-spec.ts` — `a page of prices…` (цены спрошены с `CURRENCY` `'1'`, тенге) и `a recheck finds the offer of the search by its keys…` (предложение находится, но запрос перепроверки — с `CURRENCY` `'1'`).

Строки `Test Files  2 failed | 107 passed (109)` и `Tests  4 failed | 1574 passed (1578)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/suppliers/samo/samo-adapter.ts` целиком на:

```ts
import * as z from 'zod';
import { centsOf } from '../../money/money.js';
import { SupplierError } from '../supplier-error.js';
import {
  isSellable,
  type SupplierCallOptions,
  type SupplierCapability,
  type SupplierCountry,
  type SupplierDeparture,
  type SupplierHotel,
  type SupplierListing,
  type SupplierMeal,
  type SupplierOffer,
  type SupplierOfferSnapshot,
  type SupplierRecheck,
  type SupplierResort,
  type SupplierSearchQuery,
  type TravelSupplier,
} from '../travel-supplier.js';
import { samoDecimal, samoList, samoOptional, samoOptionalBoolean } from './samo-codecs.js';
import {
  findRechecked,
  PriceSchema,
  PricesPageSchema,
  recheckParams,
  type SamoPriceContext,
  type SamoPricesPage,
  SamoOfferRequestSchema,
  searchParams,
  toSupplierOffer,
} from './samo-prices.js';
import { type SamoParams, type SamoTransport, untilAborted } from './samo-transport.js';

/**
 * `SearchTour_HOTELS` has no pages: a large country's whole hotel directory comes in one answer
 * (reference, section 2), so it gets at least a minute, more than the default request timeout
 * (15 s). A request-timeout setting above a minute applies to it as well: the heaviest call never
 * gets less time than the others. The sync asks for one at a time per slot, so the wait for a
 * slot does not eat into it. Kompas's largest is Thailand from Almaty: 1 418 hotels, about 550 KB;
 * the hotels of all 40 countries of Almaty came in 8.7 s two at a time, so one answer takes a few
 * seconds at most (an estimate: each call's own time was not measured apart from its wait). The
 * minute is kept for an operator with more hotels or a slower server.
 */
export const SAMO_HOTELS_TIMEOUT_MS = 60_000;

/**
 * Rows of a directory that may be unreadable before the whole answer counts as unreadable: one in
 * a hundred, at least one, at most 50. A few odd rows are the supplier's data; more mean that our
 * reading of the answer is wrong, and a catalog read wrongly must not be written.
 */
export function unreadableRowsAllowed(rows: number): number {
  return Math.min(50, Math.max(1, Math.floor(rows / 100)));
}

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we show but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed category must not cost the hotel).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/**
 * The two names of a SAMO directory entry, `name` and `nameAlt`. The documentation's example has
 * `name` in Latin and `nameAlt` in Russian (`Moscow` / `Москва`); the live answers of Kompas have
 * it the other way round (`Бишкек` / `BISHKEK`, `Турция` / `Turkey`), or the same text in both
 * (hotels, meal groups, `Гянджа` / `Гянджа`). So the name shown is the one in Cyrillic, whichever
 * field carries it, and `name` when neither or both do; the other is kept as the Latin name only
 * when it differs and is not Cyrillic itself (reference, section 7, question 18).
 */
const NAMES = {
  name: z.string().trim().min(1),
  nameAlt: extra(z.string().trim()),
};

/** A Cyrillic letter: the name that has one is the Russian name. */
const CYRILLIC = /[\u0400-\u04ff]/;

/** The name to show and the Latin one (see NAMES), from the two names of an entry. */
export function samoNames(entry: { name: string; nameAlt?: string | undefined }): {
  name: string;
  latinName?: string;
} {
  const { name, nameAlt } = entry;
  if (nameAlt === undefined || nameAlt === '' || nameAlt === name) return { name };
  if (CYRILLIC.test(nameAlt)) {
    return CYRILLIC.test(name) ? { name } : { name: nameAlt, latinName: name };
  }
  return { name, latinName: nameAlt };
}

/**
 * The answers of the directory methods. Only the fields we use are required; any other field is
 * let through unread (the documentation shows different field sets for one method, and SAMO adds
 * fields between versions). The field tables are in the reference, section 2.
 */

/**
 * `SearchTour_TOWNFROMS`, read strictly: the documentation shows two field sets (`nameAlt`,
 * `stateKey`, `selected` on the API page; `stateFromKey`, `stateFromName` on the method page);
 * both have `id` and `name`.
 */
export const TownFromsSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_STATES`, read strictly: `id` is `STATEINC`; `stateISO`, `restrict` are not used. */
export const StatesSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_TOWNS`, one row: `id` is the search filter `TOWNS`; regions are not used. */
export const TownSchema = z.object({ id: samoId, ...NAMES });

/** `SearchTour_MEALS`, one row: `id` is a meal GROUP, the search filter `MEALS`. */
export const MealSchema = z.object({ id: samoId, ...NAMES });

/**
 * `starGroupList`: group ids (`484`, `4,14`, one number); any separator, empty pieces dropped, and
 * anything else reads as no groups. Deduplicated and sorted numerically, so a reordered answer
 * does not rewrite the hotel's `star_group_keys`.
 */
const starGroups = z
  .unknown()
  .optional()
  .transform((value): string[] => {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
      return [String(value)];
    if (typeof value !== 'string') return [];
    const pieces = value.split(/\D+/).filter((piece) => piece !== '');
    return [...new Set(pieces)].sort((a, b) => Number(a) - Number(b));
  });

/**
 * `SearchTour_HOTELS`, one row. Required: the id, the name and the resort (`townKey`: without it
 * the hotel cannot be found by resort). The category, its id, the groups and the place are
 * optional and read leniently (a villa has no category; `<latitude/>` in the example). `www`,
 * `typeList`, `registry_*`, `selected` are not used.
 */
export const HotelSchema = z.object({
  id: samoId,
  ...NAMES,
  townKey: samoId,
  star: extra(z.string().trim()),
  starKey: extra(samoId),
  starGroupList: starGroups,
  latitude: extra(samoDecimal),
  longitude: extra(samoDecimal),
});

/**
 * `SearchTour_CURRENCIES` of a direction, one row: the id is what `CURRENCY` of a price request
 * takes; `alias` and `currencyISO` are its ISO code (`USD`); `selected` marks the currency of the
 * operator's search form. Names and rates are not used.
 */
export const CurrencySchema = z.object({
  id: samoId,
  alias: extra(z.string().trim()),
  currencyISO: extra(z.string().trim()),
  selected: samoOptionalBoolean.catch(undefined),
});

/**
 * The currency a price request asks in, when the direction lists it. `CURRENCY` does not change
 * the prices the adapter reads (`price` and `currency` are in the tour's own currency: dollars for
 * the Emirates, euros for Turkey, dollars and tenge mixed for Kazakhstan in the live answers of
 * Kompas); it is the currency of `convertedPrice`, by which SAMO sorts the page — so the hundred
 * cheapest of a page in mixed currencies — and of `COSTMIN`/`COSTMAX`. Kompas's search form is
 * in tenge (`selected`), the operator's own currency; dollars are what most tours are priced in,
 * what managers compare, and a currency of the som rates of the settings. Every direction of
 * Kompas probed lists them.
 */
export const SAMO_SEARCH_CURRENCY = 'USD';

/** The answer of a directory read row by row: a list of anything; each row checked on its own. */
const RowsSchema = samoList(z.unknown());

/** A SAMO id passed as a request parameter: digits only (`TOWNFROMINC=2`). */
const SAMO_ID = /^\d+$/;

/**
 * How long the currency of a direction is reused before it is asked again: an operator's search
 * form rarely changes its currency, and a price request needs one every time.
 */
export const SAMO_CURRENCY_TTL_MS = 24 * 60 * 60 * 1000;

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
    if (problems.length < 3) problems.push(`[${index}]${fieldPath(issue?.path ?? [])}`);
  });
  if (skipped > unreadableRowsAllowed(values.length)) {
    throw new SupplierError({
      code: 'unknown',
      action,
      detail: `unexpected answer at ${action}${problems[0] ?? ''}: ${first?.message ?? 'invalid'} (${skipped} of ${values.length} rows unreadable)`,
    });
  }
  return { items, skipped, problems };
}

/** The prices of a `SearchTour_PRICES` answer as offers, read row by row. */
export function readPrices(
  values: readonly unknown[],
  context: SamoPriceContext,
): SupplierListing<SupplierOffer> {
  return readRows('SearchTour_PRICES', values, PriceSchema, (price) =>
    toSupplierOffer(price, context),
  );
}

/**
 * The adapter for SAMO Online API, the same for every supplier on it (Kompas, Crystal Bay); a
 * supplier differs only in its transport (address, token, limits).
 */
export class SamoAdapter implements TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability> = new Set([
    'reference',
    'hotels',
    'search',
    'recheck',
  ]);
  /** The currency id of each direction (`<TOWNFROMINC>:<STATEINC>`) and until when it is reused. */
  readonly #currencies = new Map<string, { id: string; until: number }>();
  /** Lookups of a direction's currency under way: callers that come meanwhile share one. */
  readonly #currencyLookups = new Map<string, Promise<string | undefined>>();

  constructor(private readonly transport: SamoTransport) {}

  async listDepartures(options: SupplierCallOptions = {}): Promise<SupplierDeparture[]> {
    const towns = await this.#call('SearchTour_TOWNFROMS', TownFromsSchema, {}, options);
    return towns.map((town) => ({ externalId: town.id, ...samoNames(town) }));
  }

  async listCountries(
    departureId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierCountry[]> {
    const states = await this.#call(
      'SearchTour_STATES',
      StatesSchema,
      this.#params('SearchTour_STATES', { TOWNFROMINC: departureId }),
      options,
    );
    return states.map((state) => ({ externalId: state.id, ...samoNames(state) }));
  }

  async listResorts(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierResort>> {
    return this.#rows('SearchTour_TOWNS', TownSchema, departureId, countryId, options, (town) => ({
      externalId: town.id,
      countryExternalId: countryId,
      ...samoNames(town),
    }));
  }

  async listMeals(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierMeal>> {
    return this.#rows('SearchTour_MEALS', MealSchema, departureId, countryId, options, (meal) => ({
      externalId: meal.id,
      ...samoNames(meal),
    }));
  }

  async listHotels(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierHotel>> {
    return this.#rows(
      'SearchTour_HOTELS',
      HotelSchema,
      departureId,
      countryId,
      { ...options, minTimeoutMs: SAMO_HOTELS_TIMEOUT_MS },
      (hotel) => {
        const result: SupplierHotel = {
          externalId: hotel.id,
          countryExternalId: countryId,
          resortExternalId: hotel.townKey,
          ...samoNames(hotel),
          starGroupKeys: hotel.starGroupList,
        };
        if (hotel.star) result.stars = hotel.star;
        if (hotel.starKey !== undefined) result.starKey = hotel.starKey;
        const place = coordinates(hotel.latitude, hotel.longitude);
        if (place) Object.assign(result, place);
        return result;
      },
    );
  }

  /**
   * `SearchTour_PRICES`, page `page`: the cheapest price of each hotel (`PARTITION_PRICE=32`),
   * cheapest first, a hundred hotels a page at Kompas, with the number of pages (`pager`). Asked in
   * the currency of the direction (`CURRENCY`, required since SAMO 2026.02; see
   * SAMO_SEARCH_CURRENCY). Prices are read row by row; `no_results` (codes 2, 2101, 5000033, …) is
   * no offers.
   */
  async searchOffers(
    query: SupplierSearchQuery,
    page: number,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierOffer>> {
    // A caller that has already given up asks nothing, and starts no lookup others would share.
    options.signal?.throwIfAborted();
    const action = 'SearchTour_PRICES';
    this.#params(action, { TOWNFROMINC: query.departureId, STATEINC: query.countryId });
    this.#idList(action, 'TOWNS', query.resortIds);
    this.#idList(action, 'MEALS', query.mealIds);
    this.#idList(action, 'STARS', query.starGroupIds);
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'PRICEPAGE must be 1 or more',
      });
    }
    const currencyId = await this.#currencyOf(query.departureId, query.countryId, options);
    if (currencyId === undefined) return { items: [], skipped: 0, problems: [] };
    const answer = await this.#prices(searchParams(query, page, currencyId), options);
    const listing = readPrices(answer.prices, {
      departureId: query.departureId,
      countryId: query.countryId,
      adults: query.adults,
      childrenAges: query.childrenAges,
      currencyId,
    });
    return answer.pages ? { ...listing, pages: answer.pages } : listing;
  }

  /**
   * The same price request narrowed to the offer's hotel, date, nights and party, grouped finely
   * enough that the offer is a group of its own (`PARTITION_PRICE=63`); the offer is then found by
   * its id, or by its keys (`findRechecked`). Found and sellable: `same` or `changed` (another price
   * or currency); otherwise — `no_results` included — `unavailable`.
   */
  async recheckOffer(
    snapshot: SupplierOfferSnapshot,
    options: SupplierCallOptions = {},
  ): Promise<SupplierRecheck> {
    // A caller that has already given up asks nothing, and starts no lookup others would share.
    options.signal?.throwIfAborted();
    const action = 'SearchTour_PRICES';
    const parsed = SamoOfferRequestSchema.safeParse(snapshot.request);
    if (!parsed.success) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'the offer was not found by a SAMO search: nothing to ask again',
      });
    }
    const request = parsed.data;
    const answer = await this.#prices(recheckParams(request), options);
    const { items } = readPrices(answer.prices, { ...request });
    const offer = findRechecked(items, snapshot.externalId, request);
    if (offer === undefined || !isSellable(offer)) return { status: 'unavailable' };
    const same =
      offer.currency === snapshot.currency && centsOf(offer.price) === centsOf(snapshot.price);
    return { status: same ? 'same' : 'changed', offer };
  }

  /**
   * The currency of a direction's price requests: SAMO_SEARCH_CURRENCY when the direction lists it,
   * otherwise its search form's (`selected`; the first one when none is), from
   * `SearchTour_CURRENCIES`, reused for SAMO_CURRENCY_TTL_MS; undefined when the direction lists
   * none (`no_results` included): nothing is sold there. Callers that ask at the same moment —
   * the windows of a search, and other searches of the process (the adapter is one per supplier)
   * — share one request. It is made with no caller's signal, bounded by the transport's own
   * timeout; each caller waits for it only until its own signal aborts, so one caller giving up
   * neither fails the others nor makes itself wait. Only a currency found is kept: a failure is
   * the failure of the searches that asked, and the next search asks again.
   */
  #currencyOf(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions,
  ): Promise<string | undefined> {
    const key = `${departureId}:${countryId}`;
    const known = this.#currencies.get(key);
    if (known && known.until > performance.now()) return Promise.resolve(known.id);
    let lookup = this.#currencyLookups.get(key);
    if (lookup === undefined) {
      lookup = this.#lookUpCurrency(key, departureId, countryId).finally(() => {
        this.#currencyLookups.delete(key);
      });
      // Every caller may give up before the lookup ends: its failure must never go unhandled.
      lookup.catch(() => undefined);
      this.#currencyLookups.set(key, lookup);
    }
    return untilAborted(lookup, options.signal);
  }

  async #lookUpCurrency(
    key: string,
    departureId: string,
    countryId: string,
  ): Promise<string | undefined> {
    const { items } = await this.#rows(
      'SearchTour_CURRENCIES',
      CurrencySchema,
      departureId,
      countryId,
      {},
      (row) => row,
    );
    const chosen =
      items.find((currency) => isCode(currency, SAMO_SEARCH_CURRENCY)) ??
      items.find((currency) => currency.selected === true) ??
      items[0];
    if (chosen === undefined) return undefined;
    this.#currencies.set(key, { id: chosen.id, until: performance.now() + SAMO_CURRENCY_TTL_MS });
    return chosen.id;
  }

  /** A directory of a departure city and a country, read row by row (`readRows`). */
  async #rows<S extends z.ZodType, T>(
    action: string,
    row: S,
    departureId: string,
    countryId: string,
    options: SupplierCallOptions & { minTimeoutMs?: number },
    map: (value: z.output<S>) => T,
  ): Promise<SupplierListing<T>> {
    const params = this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId });
    const values = await this.#call(action, RowsSchema, params, options);
    return readRows(action, values, row, map);
  }

  /**
   * A call whose "nothing matches" (`no_results`: a departure city with no countries left, a
   * country with no hotels on sale) is an empty directory, not a failure.
   */
  async #call<S extends z.ZodType<unknown[]>>(
    action: string,
    schema: S,
    params: SamoParams,
    options: SupplierCallOptions & { minTimeoutMs?: number },
  ): Promise<z.output<S>> {
    try {
      return await this.transport.call(action, schema, params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return [] as z.output<S>;
      throw error;
    }
  }

  /** A page of `SearchTour_PRICES`; "nothing matches" (`no_results`) is a page without prices. */
  async #prices(params: SamoParams, options: SupplierCallOptions): Promise<SamoPricesPage> {
    try {
      return await this.transport.call('SearchTour_PRICES', PricesPageSchema, params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return { prices: [] };
      throw error;
    }
  }

  /** A list of ids for a filter (`TOWNS=5,4302`): each one a SAMO id, refused before a request. */
  #idList(action: string, name: string, ids: readonly string[]): void {
    for (const id of ids) this.#params(action, { [name]: id });
  }

  /** Ids go into the request as they are: anything but a SAMO id is refused before a request. */
  #params(action: string, params: Record<string, string>): SamoParams {
    for (const [name, value] of Object.entries(params)) {
      if (!SAMO_ID.test(value)) {
        throw new SupplierError({
          code: 'bad_request',
          action,
          detail: `${name} must be a SAMO id`,
        });
      }
    }
    return params;
  }
}

/** Whether a currency of `SearchTour_CURRENCIES` is the one of ISO code `code`. */
function isCode(currency: z.output<typeof CurrencySchema>, code: string): boolean {
  return [currency.alias, currency.currencyISO].some((value) => value?.toUpperCase() === code);
}

/** `.townKey` for the path `['townKey']`; the row schemas are flat, their keys field names. */
function fieldPath(path: readonly PropertyKey[]): string {
  return path.map((key) => (typeof key === 'number' ? `[${key}]` : `.${String(key)}`)).join('');
}

/**
 * A hotel's place on the map: both coordinates within the globe's ranges. `0, 0` (a point in the
 * ocean) is how a missing place is often filled in, and one coordinate without the other places
 * nothing: both mean "no place", not a failed sync.
 */
function coordinates(
  latitude: number | undefined,
  longitude: number | undefined,
): { latitude: number; longitude: number } | undefined {
  if (latitude === undefined || longitude === undefined) return undefined;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  if (latitude === 0 && longitude === 0) return undefined;
  return { latitude, longitude };
}
```

Замените содержимое `apps/api/src/suppliers/samo/samo-prices.ts` целиком на:

```ts
import type { OfferAvailability } from '@amin/contracts';
import * as z from 'zod';
import type { SupplierOffer, SupplierSearchQuery } from '../travel-supplier.js';
import {
  samoBoolean,
  samoDate,
  samoDecimal,
  samoInteger,
  samoList,
  samoOptional,
  samoOptionalBoolean,
} from './samo-codecs.js';

/*
 * `SearchTour_PRICES`: its parameters, its answer and how a price becomes an offer of the common
 * model (`docs/discovery/06-samo-api-reference.md`, section 3). The answer is the form the live API
 * of Kompas sends (`apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.json`):
 * `{"SearchTour_PRICES":{"prices":[{…}],"pager":{"current":1,"total":6},"part":…,"searchKey":…}}`,
 * a hundred prices a page; ids, keys and nights as numbers, prices as strings. A plain list of
 * prices is read too.
 */

/**
 * `PARTITION_PRICE` of a search: the cheapest price of each hotel (32), so a page has one row per
 * hotel, cheapest first (`SORT=ASC`). The variants of a hotel are another request.
 */
export const SAMO_SEARCH_GROUPING = 32;

/**
 * `PARTITION_PRICE` of a recheck: the cheapest price of each combination of hotel (32), meal
 * (16), tour (8), placement (4), room (2) and program type (1), so the offer of the search is the
 * cheapest of its own group and comes back among the others. A sum of codes groups by each of
 * them: at Kompas the narrowed request answers a row per variant of the hotel (4 or 8 rows where
 * 32 alone gives one), and the offer of the search is among them (reference, section 7, question
 * 10).
 */
export const SAMO_RECHECK_GROUPING = 63;

/**
 * The flags of a price request, sent explicitly: their defaults are not documented and come from
 * the operator's search form (reference, section 3). `FREIGHT` and `FILTER` leave out tours whose
 * flights have no seats and hotels in stop-sale — the search drops those anyway (spec, section 6,
 * step 7), so the one page read holds more that can be sold; the rest restrict nothing: offers
 * confirmed later, promo programs, extra beds and the economy class are all for sale. `DYN_SEPARATE`
 * off: the two-step search of external tours is not used in v1.
 */
export const SAMO_PRICE_FLAGS = {
  FREIGHT: true,
  FILTER: true,
  MOMENT_CONFIRM: false,
  WITHOUT_PROMO: false,
  CHILD_IN_BED: false,
  COMFORTABLE_SEATS: false,
  DYN_SEPARATE: false,
} as const;

/**
 * The largest price and the most nights an offer can have: what the columns of `offers` hold
 * (`numeric(12,2)`, `smallint`), well above anything real. A price beyond is an unreadable row,
 * not a failed write of the whole search.
 */
export const SAMO_MAX_PRICE = 9_999_999_999;
export const SAMO_MAX_NIGHTS = 366;

/**
 * The longest offer id read. The live ids of Kompas are 270 characters (`0x` and hex): SAMO
 * encodes the offer's keys into it, so another installation with more keys may send a longer one;
 * a thousand leaves room for that and still stops a runaway value (the id is stored with every
 * offer and sent back by no request).
 */
export const SAMO_MAX_OFFER_ID_LENGTH = 1_000;

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we keep but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed room note must not cost the offer).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/** A flag we keep but do not need: a value of an unexpected form reads as not said. */
const extraFlag = samoOptionalBoolean.catch(undefined);

/**
 * A stop flag (`stopSale`, `stopSpog`): it decides whether the offer can be sold, so a value of an
 * unexpected form reads as stopped — an offer we cannot be sure of is not offered.
 */
const stopFlag = samoOptionalBoolean.catch(true);

/**
 * One price, read leniently: required are the fields an offer cannot do without — its id, the
 * departure date and nights, the hotel and its resort, the price and its currency; every other
 * field, of any form, is optional; fields not listed here are let through unread.
 */
export const PriceSchema = z.object({
  id: z.string().trim().min(1).max(SAMO_MAX_OFFER_ID_LENGTH),
  checkIn: samoDate,
  nights: samoInteger.pipe(z.int().min(1).max(SAMO_MAX_NIGHTS)),
  townKey: samoId,
  town: extra(z.string().trim()),
  hotelKey: samoId,
  hotel: z.string().trim().min(1),
  star: extra(z.string().trim()),
  room: extra(z.string().trim()),
  roomKey: extra(samoId),
  meal: extra(z.string().trim()),
  mealKey: extra(samoId),
  htPlace: extra(z.string().trim()),
  htPlaceKey: extra(samoId),
  tour: extra(z.string().trim()),
  tourKey: extra(samoId),
  programType: extra(z.string().trim()),
  programTypeKey: extra(samoId),
  checkOut: extra(samoDate),
  price: samoDecimal.pipe(z.number().nonnegative().max(SAMO_MAX_PRICE)),
  currency: z.string().trim().min(1).max(10),
  hotelAvailability: extra(z.string().trim()),
  freights: z.unknown().optional(),
  stopSale: stopFlag,
  stopSpog: stopFlag,
  momentConfirm: extraFlag,
  bron: extraFlag,
  spo: extra(z.string().trim()),
});
export type SamoPrice = z.output<typeof PriceSchema>;

/**
 * `pager` of an answer: page `current` of `total` (`total` 0 with an error, 1 or more otherwise). A
 * malformed one is not said: the prices are what matters.
 */
const PagerSchema = z
  .object({
    current: samoInteger.pipe(z.int().min(0)),
    total: samoInteger.pipe(z.int().min(0)),
  })
  .optional()
  .catch(undefined);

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

/** The prices of an answer (PricesPageSchema), without the pages. */
export const PricesAnswerSchema = PricesPageSchema.transform((page) => page.prices);

/** SAMO's code of places (`Y`, `F`, `R`, `N`) in the common model; anything else is unknown. */
export function availabilityOf(code: unknown): OfferAvailability {
  switch (typeof code === 'string' ? code.trim().toUpperCase() : undefined) {
    case 'Y':
      return 'yes';
    case 'F':
      return 'few';
    case 'R':
      return 'request';
    case 'N':
      return 'no';
    default:
      return 'unknown';
  }
}

/**
 * `hotelAvailability`: a code per quarter of the stay (`YYFR`). A space is a quarter the supplier
 * says nothing of (the live answers of Kompas have `   R`). Rooms run out in any quarter — `no`;
 * otherwise the least certain quarter tells: on request, then few, then yes. A character that is
 * not a code, or no code at all, makes it `unknown` (unless a quarter says `N`).
 */
export function hotelAvailabilityOf(codes: string | undefined): OfferAvailability {
  const quarters = [...(codes ?? '')].filter((code) => code.trim() !== '').map(availabilityOf);
  if (quarters.includes('no')) return 'no';
  if (quarters.length === 0 || quarters.includes('unknown')) return 'unknown';
  if (quarters.includes('request')) return 'request';
  if (quarters.includes('few')) return 'few';
  return 'yes';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Seats on the flight there (`in`) or back (`out`) in the economy class, which the price is for;
 * the other classes cost a surcharge. No `econom` in `freights` — not said.
 */
export function flightAvailabilityOf(
  freights: unknown,
  direction: 'in' | 'out',
): OfferAvailability {
  if (!isRecord(freights)) return 'unknown';
  const econom = freights['econom'];
  return isRecord(econom) ? availabilityOf(econom[direction]) : 'unknown';
}

/**
 * The request of an offer kept for its recheck (`SupplierOffer.request`): the search's party and
 * currency, the offer's hotel, date and nights, and the keys that tell it from the other variants
 * of the hotel. Read back with this schema, so a request stored by an older release that lacks a
 * field fails the recheck clearly instead of asking for something else.
 */
export const SamoOfferRequestSchema = z.object({
  departureId: z.string().regex(/^\d+$/),
  countryId: z.string().regex(/^\d+$/),
  hotelId: z.string().regex(/^\d+$/),
  checkIn: z.iso.date(),
  nights: z.int().min(1),
  adults: z.int().min(1),
  childrenAges: z.array(z.int().min(0)),
  /** `CURRENCY` of the search: the same currency, so the same `convertedPrice` (not used). */
  currencyId: z.string().regex(/^\d+$/),
  roomKey: z.string().optional(),
  mealKey: z.string().optional(),
  placementKey: z.string().optional(),
  tourKey: z.string().optional(),
  programTypeKey: z.string().optional(),
});
export type SamoOfferRequest = z.infer<typeof SamoOfferRequestSchema>;

/** The search a price was found by: what its request repeats. */
export interface SamoPriceContext {
  departureId: string;
  countryId: string;
  adults: number;
  childrenAges: readonly number[];
  currencyId: string;
}

/** A price as an offer of the common model. */
export function toSupplierOffer(price: SamoPrice, context: SamoPriceContext): SupplierOffer {
  const request: SamoOfferRequest = {
    departureId: context.departureId,
    countryId: context.countryId,
    hotelId: price.hotelKey,
    checkIn: price.checkIn,
    nights: price.nights,
    adults: context.adults,
    childrenAges: [...context.childrenAges],
    currencyId: context.currencyId,
  };
  if (price.roomKey !== undefined) request.roomKey = price.roomKey;
  if (price.mealKey !== undefined) request.mealKey = price.mealKey;
  if (price.htPlaceKey !== undefined) request.placementKey = price.htPlaceKey;
  if (price.tourKey !== undefined) request.tourKey = price.tourKey;
  if (price.programTypeKey !== undefined) request.programTypeKey = price.programTypeKey;
  const details: Record<string, string | number | boolean> = {};
  if (price.tour) details['tour'] = price.tour;
  if (price.programType) details['programType'] = price.programType;
  if (price.htPlace) details['placement'] = price.htPlace;
  if (price.checkOut !== undefined) details['checkOut'] = price.checkOut;
  if (price.hotelAvailability) details['hotelAvailability'] = price.hotelAvailability;
  if (price.spo) details['specialOffer'] = price.spo;
  // `bron` (can be booked) is kept, not acted on: every price of the live answers of Kompas has
  // `true`, so what an operator's "no" would mean for a price the search shows is still unseen.
  if (price.bron !== undefined) details['bookable'] = price.bron;
  const offer: SupplierOffer = {
    externalId: price.id,
    hotelExternalId: price.hotelKey,
    hotelName: price.hotel,
    resortExternalId: price.townKey,
    resortName: price.town ?? '',
    room: price.room ?? '',
    meal: price.meal ?? '',
    checkIn: price.checkIn,
    nights: price.nights,
    price: price.price,
    currency: price.currency,
    hotelAvailability: hotelAvailabilityOf(price.hotelAvailability),
    flightThere: flightAvailabilityOf(price.freights, 'in'),
    flightBack: flightAvailabilityOf(price.freights, 'out'),
    // `stopSpog`: the special offer the price comes from is stopped; the price cannot be booked.
    stopSale: price.stopSale === true || price.stopSpog === true,
    request,
    details,
  };
  if (price.star) offer.category = price.star;
  if (price.momentConfirm !== undefined) offer.instantConfirmation = price.momentConfirm;
  return offer;
}

/** The flags as request parameters: `1`/`0`, as the flag codec encodes them. */
function flagParams(): Record<string, number> {
  return Object.fromEntries(
    Object.entries(SAMO_PRICE_FLAGS).map(([name, on]) => [name, Number(z.encode(samoBoolean, on))]),
  );
}

/** The party: `ADULT`, `CHILD` and, with children, their ages (`AGES=3,12`). */
function partyParams(
  adults: number,
  childrenAges: readonly number[],
): Record<string, string | number> {
  return {
    ADULT: adults,
    CHILD: childrenAges.length,
    ...(childrenAges.length > 0 ? { AGES: childrenAges.join(',') } : {}),
  };
}

/** The parameters of a search for page `page` of a query, in currency `currencyId`. */
export function searchParams(
  query: SupplierSearchQuery,
  page: number,
  currencyId: string,
): Record<string, string | number> {
  return {
    TOWNFROMINC: query.departureId,
    STATEINC: query.countryId,
    CHECKIN_BEG: z.encode(samoDate, query.checkIn.from),
    CHECKIN_END: z.encode(samoDate, query.checkIn.to),
    NIGHTS_FROM: query.nights.from,
    NIGHTS_TILL: query.nights.to,
    ...partyParams(query.adults, query.childrenAges),
    CURRENCY: currencyId,
    ...(query.resortIds.length > 0 ? { TOWNS: query.resortIds.join(',') } : {}),
    ...(query.mealIds.length > 0 ? { MEALS: query.mealIds.join(',') } : {}),
    ...(query.starGroupIds.length > 0 ? { STARS: query.starGroupIds.join(',') } : {}),
    ...flagParams(),
    PARTITION_PRICE: SAMO_SEARCH_GROUPING,
    SORT: 'ASC',
    PRICEPAGE: page,
  };
}

/** The parameters of a recheck: the offer's hotel, date, nights and party, its variants apart. */
export function recheckParams(request: SamoOfferRequest): Record<string, string | number> {
  const date = z.encode(samoDate, request.checkIn);
  return {
    TOWNFROMINC: request.departureId,
    STATEINC: request.countryId,
    CHECKIN_BEG: date,
    CHECKIN_END: date,
    NIGHTS_FROM: request.nights,
    NIGHTS_TILL: request.nights,
    ...partyParams(request.adults, request.childrenAges),
    CURRENCY: request.currencyId,
    HOTELS: request.hotelId,
    ...flagParams(),
    PARTITION_PRICE: SAMO_RECHECK_GROUPING,
    SORT: 'ASC',
    PRICEPAGE: 1,
  };
}

/**
 * The offer of a recheck among the prices of its answer: by the supplier's id; when the id is not
 * there — at Kompas the id of the same offer differs from one request to the next in two hex
 * digits, so it is usually not (reference, section 7, question 13) — the cheapest price whose
 * hotel, date, nights and keys (room, meal, placement, tour, program type) are the same; a key the
 * original lacks is not a wildcard — the price must lack it too, or a recheck could answer for
 * another room or meal of the hotel. The flight and the special offer (`spoKey`) are not keys: at
 * Kompas the airline is part of the tour and the fare rule of the program, so `PARTITION_PRICE=63`
 * gives one row per meal; were an installation to split a variant further, the cheapest match is
 * taken — a recheck may then say `changed` or find a lower price, never `same` for a dearer offer.
 */
export function findRechecked(
  offers: readonly SupplierOffer[],
  externalId: string,
  request: SamoOfferRequest,
): SupplierOffer | undefined {
  const byId = offers.find((offer) => offer.externalId === externalId);
  if (byId) return byId;
  const same = (offer: SupplierOffer) => {
    const other = SamoOfferRequestSchema.safeParse(offer.request);
    if (!other.success) return false;
    const keys = ['roomKey', 'mealKey', 'placementKey', 'tourKey', 'programTypeKey'] as const;
    return (
      offer.hotelExternalId === request.hotelId &&
      offer.checkIn === request.checkIn &&
      offer.nights === request.nights &&
      keys.every((key) => other.data[key] === request[key])
    );
  };
  return offers.filter(same).sort((one, other) => one.price - other.price)[0];
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  109 passed (109)` и `Tests  1578 passed (1578)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  109 passed (109)` и `Tests  1578 passed (1578)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(samo): ask prices in US dollars where the direction lists them; recheck on a live answer" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Команда проверки поставщика, замеры и документы

`node dist/supplier-probe.js --supplier <N>` — проверка живого API любого настроенного поставщика читающими запросами с отчётом без значений и секретов. Справочник SAMO — ответы раздела 7 для Kompas, замеры, что осталось для Crystal Bay; таблица возможностей; README.

**Files:**
- Create: `apps/api/src/suppliers/supplier-probe.ts`, `apps/api/src/supplier-probe.ts`
- Modify: `apps/api/src/search/search-plan.ts` (весь файл: комментарий `SEARCH_WINDOW_DAYS` с замером)
- Modify: `Dockerfile` (весь файл: `dist/supplier-probe.js` в комментарии о ролях образа)
- Modify: `docs/discovery/06-samo-api-reference.md` (весь файл: статус, строка в начале раздела 7, раздел 8)
- Modify: `docs/discovery/02-samo-research.md` (весь файл: статус, заметка 2026-10-08, таблица возможностей для Kompas)
- Modify: `README.md` (весь файл; пять мест: «Поставщики» — правило названий, образцы `kompas/`, новый пункт «Проверка поставщика»; «Поиск» — первая страница и `pages`, валюта запроса, `bron`, перепроверка по ключам; «Сервер и деплой» — роль `node dist/supplier-probe.js`)
- Test: `apps/api/src/suppliers/supplier-probe.spec.ts`, `apps/api/test/supplier-probe.int-spec.ts`

**Interfaces:**
- Consumes (часть 1): `SamoTransport` (наследник), `SupplierCredentials`, `SUPPLIER_ENV_INDEXES`, `loadConfigOrExit`, `sanitizeDetail`, `SupplierError`; (часть 4): `addDays`, `dateIn`, `SEARCH_TIME_ZONE`, `isSellable`; (Task 1): `KOMPAS_FIXTURES_DIR`; (Tasks 2–4): адаптер.
- Produces: `SUPPLIER_PROBE_USAGE`, `PROBE_DAYS_AHEAD` (14), `ProbeArgs`, `ParsedProbeArgs`, `parseProbeArgs(argv, today)`, `probeToday(now?)`, `ProbeOutcome`, `ProbeError`, `ProbeRequest`, `ProbeStepName`, `ProbeStep`, `ProbeReport`, `probeSupplier(supplierCode, credentials, args)`; точка входа `dist/supplier-probe.js`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/suppliers/supplier-probe.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parseProbeArgs, probeToday } from './supplier-probe.js';

const TODAY = '2026-10-08';

describe('parseProbeArgs', () => {
  it('needs only the supplier: a week of dates two weeks ahead, 7 nights', () => {
    expect(parseProbeArgs(['--supplier', '1'], TODAY)).toEqual({
      ok: true,
      args: { supplier: 1, checkIn: { from: '2026-10-22', to: '2026-10-28' }, nights: 7 },
    });
  });

  it('takes the departure city, the country, the dates and the nights', () => {
    expect(
      parseProbeArgs(
        [
          '--supplier=2',
          '--departure',
          '912',
          '--country',
          '23',
          '--from',
          '2026-12-30',
          '--days',
          '3',
          '--nights',
          '10',
        ],
        TODAY,
      ),
    ).toEqual({
      ok: true,
      args: {
        supplier: 2,
        departureId: '912',
        countryId: '23',
        checkIn: { from: '2026-12-30', to: '2027-01-01' },
        nights: 10,
      },
    });
  });

  it.each([
    ['no supplier', [], 'supplier'],
    ['a supplier out of range', ['--supplier', '10'], 'must be one of 1, 2'],
    ['a departure city that is not an id', ['--supplier', '1', '--departure', 'Бишкек'], 'SAMO id'],
    ['a date out of the calendar', ['--supplier', '1', '--from', '2026-02-30'], 'from'],
    ['too many days', ['--supplier', '1', '--days', '32'], 'days'],
    ['no nights', ['--supplier', '1', '--nights', '0'], 'nights'],
    ['an unknown option', ['--supplier', '1', '--token', 'x'], "Unknown option '--token'"],
    ['a positional argument', ['1'], 'Unexpected argument'],
  ])('refuses %s, with the usage', (_case, argv, says) => {
    const parsed = parseProbeArgs(argv, TODAY);

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.message).toContain(says);
    expect(parsed.message).toContain('usage: supplier-probe --supplier <N>');
  });
});

describe('probeToday', () => {
  it('is the date in Bishkek', () => {
    // 20:00 UTC on the 8th is 02:00 on the 9th in Bishkek (UTC+6).
    expect(probeToday(new Date('2026-10-08T20:00:00Z'))).toBe('2026-10-09');
  });
});
```

Создайте `apps/api/test/supplier-probe.int-spec.ts`:

```ts
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { probeSupplier } from '../src/suppliers/supplier-probe.js';
import { FakeSamoServer, KOMPAS_FIXTURES_DIR } from './support/fake-samo-server.js';

// Letters and digits only, like a real token: a valid field name, so a key that echoes it is caught
// by the secret check, not by the shape of field names.
const TOKEN = 'fakeSamoTokenProbe0123456789abcdef';
const ARGS = { checkIn: { from: '2026-10-15', to: '2026-10-21' }, nights: 7 };

describe('probeSupplier', () => {
  let fake: FakeSamoServer;
  const credentials = (token = TOKEN) => ({ baseUrl: fake.baseUrl, token: new Secret(token) });

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN, { fixturesDir: KOMPAS_FIXTURES_DIR });
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('runs every read method once and reports what came and what the adapter made of it', async () => {
    const report = await probeSupplier('supplier1', credentials(), { ...ARGS, countryId: '23' });

    expect(report).toMatchObject({
      supplier: 'supplier1',
      ok: true,
      // Bishkek, found by its name; the country as asked.
      departureId: '912',
      countryId: '23',
      search: { checkIn: ARGS.checkIn, nights: 7, adults: 2 },
    });
    expect(report.steps.map(({ step, outcome }) => [step, outcome])).toEqual([
      ['departures', 'ok'],
      ['countries', 'ok'],
      ['resorts', 'ok'],
      ['meals', 'ok'],
      ['hotels', 'ok'],
      ['search', 'ok'],
      ['search page 2', 'ok'],
      ['recheck', 'ok'],
    ]);
    expect(report.steps.find((one) => one.step === 'hotels')).toMatchObject({
      count: 4,
      skipped: 0,
      problems: [],
    });
    expect(report.steps.find((one) => one.step === 'search')).toMatchObject({
      count: 3,
      sellable: 3,
      pages: { current: 1, total: 6 },
    });
    expect(report.steps.find((one) => one.step === 'recheck')).toMatchObject({ status: 'same' });
    expect(report.requests.map(({ action, outcome, rows }) => [action, outcome, rows])).toEqual([
      ['SearchTour_TOWNFROMS', 'ok', 4],
      ['SearchTour_STATES', 'ok', 3],
      ['SearchTour_TOWNS', 'ok', 4],
      ['SearchTour_MEALS', 'ok', 6],
      ['SearchTour_HOTELS', 'ok', 4],
      ['SearchTour_CURRENCIES', 'ok', 3],
      ['SearchTour_PRICES', 'ok', 3],
      ['SearchTour_PRICES', 'ok', 3],
      ['SearchTour_PRICES', 'ok', 3],
    ]);
    expect(fake.requests).toHaveLength(9);
  });

  it('tells the form of an answer: field names and the types of their values, never the values', async () => {
    const report = await probeSupplier('supplier1', credentials(), { ...ARGS, countryId: '23' });

    const [towns] = report.requests;
    expect(towns!.fields).toEqual({
      default: 'number',
      id: 'number',
      name: 'string',
      nameAlt: 'string',
      packet_type: 'number',
      selected: 'number',
      stateFromKey: 'number',
      stateFromName: 'string',
      stateFromNameAlt: 'string',
    });
    const prices = report.requests.find((one) => one.action === 'SearchTour_PRICES')!;
    expect(prices).toMatchObject({
      pages: { current: 1, total: 6 },
      top: {
        freights: 'object',
        pager: 'object',
        part: 'string',
        searchKey: 'empty',
        surcharge: 'empty',
      },
    });
    expect(prices.fields).toMatchObject({
      id: 'string',
      price: 'string',
      hotelKey: 'number',
      bron: 'boolean',
      stopSale: 'empty',
      externalCancelDate: 'null',
      attributes: 'array',
    });
    const text = JSON.stringify(report);
    expect(text).not.toContain('Бишкек');
    expect(text).not.toContain('Red Castle');
    expect(text).not.toContain('1524.2');
  });

  it('never tells the token or the address, whatever the supplier sends back', async () => {
    fake.reply('SearchTour_TOWNS', {
      status: 500,
      json: {
        SearchTour_TOWNS: {
          error: 77,
          message: `failed for ${TOKEN} at ${fake.baseUrl} (host 127.0.0.1)`,
        },
      },
    });
    // The token as a key of a row, in any case, and inside a key beside the prices.
    fake.reply('SearchTour_MEALS', {
      json: {
        SearchTour_MEALS: [
          { id: 1, name: TOKEN, [TOKEN]: fake.baseUrl, [`x_${TOKEN.toUpperCase()}`]: 1 },
        ],
      },
    });
    fake.reply('SearchTour_PRICES', {
      json: {
        SearchTour_PRICES: { prices: [], [`t_${TOKEN}`]: '', pager: { current: 1, total: 1 } },
      },
    });

    const report = await probeSupplier('supplier1', credentials(), { ...ARGS, countryId: '23' });

    expect(report.steps.find((one) => one.step === 'resorts')).toMatchObject({
      outcome: 'unknown',
      error: { name: 'SupplierError', samoCode: 77, httpStatus: 500 },
    });
    expect(report.ok).toBe(false);
    const meals = report.requests.find((one) => one.action === 'SearchTour_MEALS')!;
    expect(meals).toMatchObject({ fields: { id: 'number', name: 'string' }, otherFields: 2 });
    const prices = report.requests.find((one) => one.action === 'SearchTour_PRICES')!;
    expect(prices).toMatchObject({ top: { pager: 'object' }, otherFields: 1 });
    const text = JSON.stringify(report);
    expect(text.toLowerCase()).not.toContain(TOKEN.toLowerCase());
    expect(text).not.toContain(fake.baseUrl);
    expect(text).not.toContain(new URL(fake.baseUrl).host);
    expect(text).not.toContain('127.0.0.1');
    expect(text).toContain('[redacted]');
  });

  it('stops at the departure cities when the supplier refuses the token', async () => {
    const report = await probeSupplier('supplier1', credentials('fake-wrong-token'), ARGS);

    expect(report.ok).toBe(false);
    expect(report.steps[0]).toMatchObject({
      step: 'departures',
      outcome: 'auth',
      error: { httpStatus: 403, detail: 'apiKey provided, but invalid' },
    });
    expect(report.steps.slice(1).every((one) => one.outcome === 'skipped')).toBe(true);
    expect(report.requests).toHaveLength(1);
    expect(report).not.toHaveProperty('departureId');
  });

  it('takes nothing found as no failure', async () => {
    fake.reply('SearchTour_PRICES', {
      json: { SearchTour_PRICES: { error: 2, message: 'no prices' } },
    });

    const report = await probeSupplier('supplier1', credentials(), { ...ARGS, countryId: '23' });

    expect(report.ok).toBe(true);
    expect(
      report.steps.slice(-3).map(({ step, outcome, count }) => [step, outcome, count]),
    ).toEqual([
      ['search', 'ok', 0],
      ['search page 2', 'skipped', undefined],
      ['recheck', 'skipped', undefined],
    ]);
  });
});
```

Тестов 11 (2 `it`, `it.each` по 8 неверным строкам и `probeToday`) и 5.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL: оба новых файла не загружаются — `Error: Cannot find module './supplier-probe.js' imported from …/apps/api/src/suppliers/supplier-probe.spec.ts` и `Error: Cannot find module '../src/suppliers/supplier-probe.js' imported from …/apps/api/test/supplier-probe.int-spec.ts`. Строки `Test Files  2 failed | 109 passed (111)` и `Tests  1578 passed (1578)`.

- [ ] **Step 3: Написать команду и документы**

Создайте `apps/api/src/suppliers/supplier-probe.ts`:

```ts
import { parseArgs } from 'node:util';
import * as z from 'zod';
import { SUPPLIER_ENV_INDEXES, type SupplierCredentials } from '../config/config.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { SamoAdapter } from './samo/samo-adapter.js';
import {
  type SamoCallOptions,
  type SamoParams,
  SamoTransport,
  type SupplierLogger,
} from './samo/samo-transport.js';
import { sanitizeDetail, SupplierError, type SupplierErrorCode } from './supplier-error.js';
import {
  isSellable,
  type SupplierListing,
  type SupplierOffer,
  type SupplierSearchQuery,
} from './travel-supplier.js';

/*
 * The check of one supplier's live API (`node dist/supplier-probe.js --supplier N`, stage 2 part
 * 7): every read method the application uses, once, through the same transport and adapter, with
 * a report of how each answered — time, outcome, rows and the form of the rows (field names and
 * value types) — and what the adapter made of it. Only reading methods are called (directories,
 * prices, a recheck: about ten requests); nothing is written anywhere.
 *
 * The report is safe to print and to paste by construction: it holds our own names (methods,
 * steps), numbers, outcome codes, ids of the departure city and the country, field names that look
 * like field names and hold no secret, and the supplier's error text only as the transport keeps it
 * (`detail`, without the token), run again through `sanitizeDetail` with the token, the address and
 * its host (with and without the port). No value of an answer is ever copied into it.
 */

/** `--supplier N --departure ID --country ID --from YYYY-MM-DD --days N --nights N`. */
export const SUPPLIER_PROBE_USAGE =
  'usage: supplier-probe --supplier <N> [--departure <id>] [--country <id>] [--from <YYYY-MM-DD>] [--days <1-31>] [--nights <1-30>]';

/** The default first departure date: two weeks ahead, when tours are on sale everywhere. */
export const PROBE_DAYS_AHEAD = 14;

const SamoIdSchema = z.string().regex(/^\d+$/, { error: 'must be a SAMO id (digits)' });

const ProbeArgsSchema = z.object({
  supplier: z.coerce
    .number()
    .int()
    .refine((value) => (SUPPLIER_ENV_INDEXES as readonly number[]).includes(value), {
      error: `must be one of ${SUPPLIER_ENV_INDEXES.join(', ')}`,
    }),
  departure: SamoIdSchema.optional(),
  country: SamoIdSchema.optional(),
  from: z.iso.date().optional(),
  days: z.coerce.number().int().min(1).max(31).default(7),
  nights: z.coerce.number().int().min(1).max(30).default(7),
});

export interface ProbeArgs {
  /** `N` of `SUPPLIER_<N>_*`. */
  supplier: number;
  /** The departure city; by default Bishkek when the supplier has it, else its first. */
  departureId?: string;
  /** The country; by default the first one sold from the departure city. */
  countryId?: string;
  /** The window of departure dates of the search, ISO, both ends included. */
  checkIn: { from: string; to: string };
  nights: number;
}

export type ParsedProbeArgs = { ok: true; args: ProbeArgs } | { ok: false; message: string };

/** The command line, checked; `today` is the date in Bishkek (the default window starts after it). */
export function parseProbeArgs(argv: string[], today: string): ParsedProbeArgs {
  let values: Record<string, string | undefined>;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        supplier: { type: 'string' },
        departure: { type: 'string' },
        country: { type: 'string' },
        from: { type: 'string' },
        days: { type: 'string' },
        nights: { type: 'string' },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    return { ok: false, message: `${(error as Error).message}\n${SUPPLIER_PROBE_USAGE}` };
  }
  const result = ProbeArgsSchema.safeParse(values);
  if (!result.success) {
    return { ok: false, message: `${z.prettifyError(result.error)}\n${SUPPLIER_PROBE_USAGE}` };
  }
  const { supplier, departure, country, from, days, nights } = result.data;
  const first = from ?? addDays(today, PROBE_DAYS_AHEAD);
  const args: ProbeArgs = {
    supplier,
    checkIn: { from: first, to: addDays(first, days - 1) },
    nights,
  };
  if (departure !== undefined) args.departureId = departure;
  if (country !== undefined) args.countryId = country;
  return { ok: true, args };
}

/** Today in Bishkek, ISO: what the default window counts from. */
export const probeToday = (now = new Date()): string => dateIn(SEARCH_TIME_ZONE, now);

/** How a request or a step ended: `ok`, a supplier error code, or a failure of ours. */
export type ProbeOutcome = 'ok' | SupplierErrorCode | 'failed' | 'skipped';

/** A failure as the report tells it. */
export interface ProbeError {
  /** `SupplierError` for a supplier's failure; the class of ours otherwise. */
  name: string;
  samoCode?: number;
  httpStatus?: number;
  /** The supplier's or the transport's explanation, without the token and the address. */
  detail?: string;
}

/** One request to the supplier: how long, how it ended, the form of what came. */
export interface ProbeRequest {
  action: string;
  ms: number;
  outcome: ProbeOutcome;
  /** Rows of the answer: of the list, or of `prices`. */
  rows?: number;
  /** Every field of the rows and the types of its values (`number`, `string|empty`, …). */
  fields?: Record<string, string>;
  /** The fields of an answer that is an object (`pager`, `part` beside `prices`), and their types. */
  top?: Record<string, string>;
  /** Field names that do not look like field names or contain a secret, counted and left out. */
  otherFields?: number;
  /** `pager` of a price answer. */
  pages?: { current: number; total: number };
  error?: ProbeError;
}

export type ProbeStepName =
  | 'departures'
  | 'countries'
  | 'resorts'
  | 'meals'
  | 'hotels'
  | 'search'
  | 'search page 2'
  | 'recheck';

/** One method of the adapter: what it made of the answers. */
export interface ProbeStep {
  step: ProbeStepName;
  ms: number;
  outcome: ProbeOutcome;
  /** Rows the adapter read: departure cities, countries, resorts, meal groups, hotels, offers. */
  count?: number;
  /** Rows left out as unreadable, and where the first ones went wrong (`[3].townKey`). */
  skipped?: number;
  problems?: string[];
  /** Offers that can be sold (places, no stop-sale). */
  sellable?: number;
  pages?: { current: number; total: number };
  /** What the recheck of the first offer found. */
  status?: 'same' | 'changed' | 'unavailable';
  error?: ProbeError;
}

export interface ProbeReport {
  supplier: string;
  startedAt: string;
  ms: number;
  /** The departure city and the country the steps after `countries` ask for. */
  departureId?: string;
  countryId?: string;
  search: { checkIn: { from: string; to: string }; nights: number; adults: number };
  steps: ProbeStep[];
  requests: ProbeRequest[];
  /**
   * No step failed: each one ended `ok`, found nothing (`no_results`), or was skipped because an
   * earlier one found nothing to go on.
   */
  ok: boolean;
}

/**
 * A field name as SAMO writes them (`hotelKey`, `registry_code`: short, letters, digits and `_`);
 * anything else is not shown, and neither is a name that contains a secret — a token of letters and
 * digits is a valid field name, and a supplier that echoes it as a key must not put it in the report.
 */
const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;

/** Whether `name` may be shown: a field name with no secret in it, compared without case. */
function showable(name: string, secrets: readonly string[]): boolean {
  if (!FIELD_NAME.test(name)) return false;
  const lower = name.toLowerCase();
  return !secrets.some((secret) => secret !== '' && lower.includes(secret.toLowerCase()));
}

/** The type of a value as the report names it: `""` is `empty`, a list `array`. */
function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (value === '') return 'empty';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

/** Field name → the types its values have over `rows`, sorted, joined with `|`. */
function fieldsOf(
  rows: readonly unknown[],
  secrets: readonly string[],
): {
  fields: Record<string, string>;
  otherFields: number;
} {
  const types = new Map<string, Set<string>>();
  let otherFields = 0;
  for (const row of rows) {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) continue;
    for (const [name, value] of Object.entries(row)) {
      if (!showable(name, secrets)) {
        otherFields += 1;
        continue;
      }
      const seen = types.get(name) ?? new Set<string>();
      seen.add(typeOf(value));
      types.set(name, seen);
    }
  }
  const fields = Object.fromEntries(
    [...types].map(([name, seen]) => [name, [...seen].sort().join('|')]),
  );
  return { fields, otherFields };
}

const PagerSchema = z.object({ current: z.coerce.number().int(), total: z.coerce.number().int() });

/** The form of an answer: rows, their fields, the fields beside them, the pages. */
function formOf(value: unknown, secrets: readonly string[]): Partial<ProbeRequest> {
  const isObject = typeof value === 'object' && value !== null && !Array.isArray(value);
  const record = isObject ? (value as Record<string, unknown>) : undefined;
  const rows = Array.isArray(value)
    ? value
    : Array.isArray(record?.['prices'])
      ? (record['prices'] as unknown[])
      : undefined;
  const form: Partial<ProbeRequest> = {};
  if (rows) {
    const { fields, otherFields } = fieldsOf(rows, secrets);
    Object.assign(form, { rows: rows.length, fields });
    if (otherFields > 0) form.otherFields = otherFields;
  }
  if (record) {
    const { fields, otherFields } = fieldsOf(
      [Object.fromEntries(Object.entries(record).filter(([name]) => name !== 'prices'))],
      secrets,
    );
    form.top = fields;
    if (otherFields > 0) form.otherFields = (form.otherFields ?? 0) + otherFields;
    const pager = PagerSchema.safeParse(record['pager']);
    if (pager.success) form.pages = pager.data;
  }
  return form;
}

/** A failure as the report may tell it: codes, and the explanation without the secrets. */
function errorOf(error: unknown, secrets: readonly string[]): ProbeError {
  if (!(error instanceof SupplierError)) {
    return { name: error instanceof Error ? error.name : typeof error };
  }
  const told: ProbeError = { name: error.name };
  if (error.samoCode !== undefined) told.samoCode = error.samoCode;
  if (error.httpStatus !== undefined) told.httpStatus = error.httpStatus;
  if (error.detail) told.detail = sanitizeDetail(error.detail, secrets);
  return told;
}

const outcomeOf = (error: unknown): ProbeOutcome =>
  error instanceof SupplierError ? error.code : 'failed';

/** The transport of the probe: the same requests, each one written down with the form it got. */
class ProbeTransport extends SamoTransport {
  readonly requests: ProbeRequest[] = [];

  constructor(
    supplierCode: string,
    credentials: SupplierCredentials,
    private readonly secrets: readonly string[],
  ) {
    const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };
    super({ supplierCode, credentials, logger: silent });
  }

  override async call<S extends z.ZodType>(
    action: string,
    schema: S,
    params: SamoParams = {},
    options: SamoCallOptions = {},
  ): Promise<z.output<S>> {
    const request: ProbeRequest = { action, ms: 0, outcome: 'ok' };
    this.requests.push(request);
    const started = performance.now();
    // The form is taken from the value as it came, before the caller's schema reads it.
    const noted = z
      .unknown()
      .transform((value) => {
        Object.assign(request, formOf(value, this.secrets));
        return value;
      })
      .pipe(schema);
    try {
      return await super.call(action, noted, params, options);
    } catch (error) {
      request.outcome = outcomeOf(error);
      request.error = errorOf(error, this.secrets);
      throw error;
    } finally {
      request.ms = Math.round(performance.now() - started);
    }
  }
}

/** Bishkek, by either name: the city our customers fly from. */
const BISHKEK = /^(бишкек|bishkek)$/i;

/**
 * Runs the check of one supplier: the departure cities, the countries of one city, the resorts,
 * meal groups and hotels of one country, a search of one window (page 1, and page 2 when there
 * is one), the recheck of the first offer found. A step that fails is reported and the ones that
 * need it are `skipped`; the others still run.
 */
export async function probeSupplier(
  supplierCode: string,
  credentials: SupplierCredentials,
  args: Omit<ProbeArgs, 'supplier'>,
): Promise<ProbeReport> {
  const secrets = [
    credentials.token.reveal(),
    credentials.baseUrl,
    new URL(credentials.baseUrl).host,
    new URL(credentials.baseUrl).hostname,
  ];
  const transport = new ProbeTransport(supplierCode, credentials, secrets);
  const adapter = new SamoAdapter(transport);
  const startedAt = new Date();
  const started = performance.now();
  const steps: ProbeStep[] = [];

  /** Runs one step; its result, or undefined when it failed. */
  async function step<T>(
    name: ProbeStepName,
    run: () => Promise<T>,
    describe: (result: T) => Partial<ProbeStep>,
  ): Promise<T | undefined> {
    const begun = performance.now();
    try {
      const result = await run();
      steps.push({
        step: name,
        ms: Math.round(performance.now() - begun),
        outcome: 'ok',
        ...describe(result),
      });
      return result;
    } catch (error) {
      steps.push({
        step: name,
        ms: Math.round(performance.now() - begun),
        outcome: outcomeOf(error),
        error: errorOf(error, secrets),
      });
      return undefined;
    }
  }
  const skip = (...names: ProbeStepName[]) => {
    for (const name of names) steps.push({ step: name, ms: 0, outcome: 'skipped' });
  };
  const listing = (result: SupplierListing<unknown>): Partial<ProbeStep> => ({
    count: result.items.length,
    skipped: result.skipped,
    problems: result.problems,
  });
  const offers = (result: SupplierListing<SupplierOffer>): Partial<ProbeStep> => ({
    ...listing(result),
    sellable: result.items.filter(isSellable).length,
    ...(result.pages ? { pages: result.pages } : {}),
  });

  const report: ProbeReport = {
    supplier: supplierCode,
    startedAt: startedAt.toISOString(),
    ms: 0,
    search: { checkIn: args.checkIn, nights: args.nights, adults: 2 },
    steps,
    requests: transport.requests,
    ok: false,
  };

  const departures = await step(
    'departures',
    () => adapter.listDepartures(),
    (list) => ({
      count: list.length,
    }),
  );
  const departureId =
    args.departureId ??
    (
      departures?.find((one) => BISHKEK.test(one.name) || BISHKEK.test(one.latinName ?? '')) ??
      departures?.[0]
    )?.externalId;
  if (departureId === undefined) {
    skip('countries', 'resorts', 'meals', 'hotels', 'search', 'search page 2', 'recheck');
  } else {
    report.departureId = departureId;
    const countries = await step(
      'countries',
      () => adapter.listCountries(departureId),
      (list) => ({
        count: list.length,
      }),
    );
    const countryId = args.countryId ?? countries?.[0]?.externalId;
    if (countryId === undefined) {
      skip('resorts', 'meals', 'hotels', 'search', 'search page 2', 'recheck');
    } else {
      report.countryId = countryId;
      await step('resorts', () => adapter.listResorts(departureId, countryId), listing);
      await step('meals', () => adapter.listMeals(departureId, countryId), listing);
      await step('hotels', () => adapter.listHotels(departureId, countryId), listing);
      const query: SupplierSearchQuery = {
        departureId,
        countryId,
        resortIds: [],
        mealIds: [],
        starGroupIds: [],
        checkIn: args.checkIn,
        nights: { from: args.nights, to: args.nights },
        adults: 2,
        childrenAges: [],
      };
      const found = await step('search', () => adapter.searchOffers(query, 1), offers);
      if (found?.pages && found.pages.total > 1) {
        await step('search page 2', () => adapter.searchOffers(query, 2), offers);
      } else {
        skip('search page 2');
      }
      const first = found?.items[0];
      if (first === undefined) {
        skip('recheck');
      } else {
        await step(
          'recheck',
          () =>
            adapter.recheckOffer({
              externalId: first.externalId,
              price: first.price,
              currency: first.currency,
              request: first.request,
            }),
          (result) => ({ status: result.status }),
        );
      }
    }
  }
  report.ms = Math.round(performance.now() - started);
  report.ok = steps.every((one) => ['ok', 'no_results', 'skipped'].includes(one.outcome));
  return report;
}
```

Создайте `apps/api/src/supplier-probe.ts`:

```ts
import { loadConfigOrExit } from './config/config.js';
import { parseProbeArgs, probeSupplier, probeToday } from './suppliers/supplier-probe.js';

// Checks one supplier's live API with read requests only and prints the report as JSON:
// `node dist/supplier-probe.js --supplier <N> [--departure <id>] [--country <id>] [--from <date>]`.
// Exit code 0 when no step failed, 1 when one did or the supplier is not configured, 2 on bad
// arguments. The report never holds the token or the supplier's address.
const parsed = parseProbeArgs(process.argv.slice(2), probeToday());
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(2);
}
const { supplier, ...args } = parsed.args;
const credentials = loadConfigOrExit().suppliers.get(supplier);
if (credentials === undefined) {
  process.stderr.write(
    `supplier ${supplier} is not configured: SUPPLIER_${supplier}_BASE_URL and SUPPLIER_${supplier}_API_TOKEN are not set\n`,
  );
  process.exit(1);
}
const report = await probeSupplier(`supplier${supplier}`, credentials, args);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
process.exitCode = report.ok ? 0 : 1;
```

Замените содержимое `apps/api/src/search/search-plan.ts` целиком на:

```ts
import { createHash } from 'node:crypto';
import { daysBetween, type SearchQuery } from '@amin/contracts';

/*
 * The plan of a search, before any supplier is asked: names compared as people write them, the key
 * of the cache, the date windows and the narrowing of a range a supplier refused. Pure functions.
 */

/**
 * Departure dates asked of a supplier in one request, when the limit of requests allows: a week.
 * The suppliers' own limits are not published (stage 2 plan, section 2); a narrower window also
 * gives the one page read (the cheapest price of each hotel, a hundred hotels at Kompas) more
 * dates. Measured on Kompas (reference, section 8): a week of one night count answers in 2–3 s
 * with six pages of hotels for the Emirates; 30 days and 3–14 nights still answer (6 s), 90 days
 * and 1–21 nights are refused as too wide (SAMO 101).
 */
export const SEARCH_WINDOW_DAYS = 7;

/** The managers' and the customers' time zone: "today" is today in Bishkek. */
export const SEARCH_TIME_ZONE = 'Asia/Bishkek';

/**
 * A name as it is compared: Unicode compatibility form, spaces trimmed and collapsed, lower case,
 * `ё` as `е` («Алания» and « алания », «Шарм-эль-Шейх» and «шарм-эль-шейх» are one name).
 */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase().replaceAll('ё', 'е');
}

/** Without repeats, in code-unit order: the same on every machine, whatever its locale. */
const uniqueNames = (names: readonly string[]): string[] => [...new Set(names)].sort();
const uniqueNumbers = (numbers: readonly number[]): number[] =>
  [...new Set(numbers)].sort((one, other) => one - other);

/**
 * The request in a form that is the same for the same search: names normalized, lists without
 * repeats and in order (the order of resorts, meals, stars and children's ages changes nothing).
 */
export function normalizeQuery(query: SearchQuery): SearchQuery {
  const normalized: SearchQuery = {
    departure: normalizeName(query.departure),
    country: normalizeName(query.country),
    resorts: uniqueNames(query.resorts.map(normalizeName)),
    checkIn: { from: query.checkIn.from, to: query.checkIn.to },
    nights: { from: query.nights.from, to: query.nights.to },
    adults: query.adults,
    childrenAges: [...query.childrenAges].sort((one, other) => one - other),
    meals: uniqueNames(query.meals.map(normalizeName)),
    stars: uniqueNumbers(query.stars),
  };
  if (query.budget) normalized.budget = { max: query.budget.max, currency: query.budget.currency };
  return normalized;
}

/**
 * The key of the cache: SHA-256 (hex) of the normalized request, its keys in a fixed order. Two
 * requests have one key exactly when they ask for the same search.
 */
export function queryHash(query: SearchQuery): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    normalized.departure,
    normalized.country,
    normalized.resorts,
    normalized.checkIn.from,
    normalized.checkIn.to,
    normalized.nights.from,
    normalized.nights.to,
    normalized.adults,
    normalized.childrenAges,
    normalized.meals,
    normalized.stars,
    normalized.budget?.max ?? null,
    normalized.budget?.currency ?? null,
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

/** The date of `now` in `timeZone`, ISO `YYYY-MM-DD`. */
export function dateIn(timeZone: string, now: Date): string {
  // Built from the parts, so the date does not depend on how a locale writes it.
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((one) => one.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** The ISO date `days` after `date`. */
export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Departure dates, both ends included. */
export interface DateWindow {
  from: string;
  to: string;
}

/**
 * The range in `count` windows that follow each other and differ by a day at most (the first ones
 * are the longer); never more windows than days.
 */
export function splitDates(range: DateWindow, count: number): DateWindow[] {
  const days = daysBetween(range.from, range.to) + 1;
  const windows = Math.max(1, Math.min(count, days));
  const base = Math.floor(days / windows);
  const longer = days % windows;
  const result: DateWindow[] = [];
  let from = range.from;
  for (let index = 0; index < windows; index += 1) {
    const length = base + (index < longer ? 1 : 0);
    result.push({ from, to: addDays(from, length - 1) });
    from = addDays(from, length);
  }
  return result;
}

/** How the requests of a search are shared out. */
export interface RequestPlan {
  /** Date windows each supplier asked gets: one request each. */
  windows: number;
  /** Suppliers asked: the first ones, when the limit is smaller than their number. */
  suppliers: number;
  /** Requests left within the limit, for repeats over a narrower range. */
  spare: number;
}

/**
 * Shares the limit of requests per search (`search.maxRequestsPerSearch`) among the suppliers: as
 * many week-long windows as the dates need, but no more than an equal share allows and no more
 * than a supplier takes at a time (`concurrency`, `search.supplierConcurrency`: a window waiting
 * for a slot spends its own time limit waiting, so it would run out of time behind the others);
 * windows then get longer. Whatever is left over pays for repeats over a narrower range. A limit
 * smaller than the number of suppliers asks the first ones, one request each.
 */
export function planRequests(
  range: DateWindow,
  suppliers: number,
  limit: number,
  concurrency: number,
): RequestPlan {
  if (suppliers === 0) return { windows: 0, suppliers: 0, spare: limit };
  if (limit < suppliers) return { windows: 1, suppliers: limit, spare: 0 };
  const wanted = Math.ceil((daysBetween(range.from, range.to) + 1) / SEARCH_WINDOW_DAYS);
  const windows = Math.max(1, Math.min(wanted, Math.floor(limit / suppliers), concurrency));
  return { windows, suppliers, spare: limit - windows * suppliers };
}

/** What one request asks for besides the place and the party: its dates and nights. */
export interface RequestRange {
  checkIn: DateWindow;
  nights: { from: number; to: number };
}

/**
 * The range of a request a supplier refused as too wide (`narrow_range`), narrowed once: the first
 * half of the dates and the first half of the nights, each rounded up (the error does not say which
 * of them is too wide). Undefined when there is nothing left to narrow: one date and one night.
 */
export function narrowRange(range: RequestRange): RequestRange | undefined {
  const days = daysBetween(range.checkIn.from, range.checkIn.to) + 1;
  const nights = range.nights.to - range.nights.from + 1;
  if (days === 1 && nights === 1) return undefined;
  return {
    checkIn: { from: range.checkIn.from, to: addDays(range.checkIn.from, Math.ceil(days / 2) - 1) },
    nights: { from: range.nights.from, to: range.nights.from + Math.ceil(nights / 2) - 1 },
  };
}
```

Замените содержимое `Dockerfile` целиком на:

```dockerfile
# syntax=docker/dockerfile:1.10
# One image for every role: web (default command), worker, migrate and create-admin.

# --- build: the whole workspace with dev dependencies -------------------------------------------
FROM node:24.21.0-bookworm-slim AS build
WORKDIR /src
# pnpm in the exact version of package.json `packageManager`, without corepack downloading it later.
RUN npm install --global --no-fund --no-audit pnpm@10.34.3
# Dependencies first: this layer is reused as long as the lockfile does not change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/admin/package.json apps/admin/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @amin/contracts --filter @amin/api --filter @amin/admin build
# The API with production dependencies only, @amin/contracts copied in as a real package.
RUN pnpm deploy --filter @amin/api --prod --legacy /out \
 && rm -f /out/dist/tsconfig.build.tsbuildinfo

# --- runtime: what the server runs --------------------------------------------------------------
FROM node:24.21.0-bookworm-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    ADMIN_DIST_DIR=/app/admin \
    # A sign-in hashes a password on the libuv thread pool (~250 ms, 64 MiB each): 8 threads let
    # 8 run at once instead of 4. Memory: 8 × 64 MiB at worst.
    UV_THREADPOOL_SIZE=8
WORKDIR /app/api
# Owned by root: the process (user node) can read the code but not change it.
COPY --from=build /out ./
COPY --from=build /src/apps/admin/dist /app/admin
USER node
EXPOSE 3000
# web; the other roles override the command: node dist/worker.js | dist/migrate.js | dist/create-admin.js | dist/supplier-probe.js
CMD ["node", "dist/main.js"]
```

Замените содержимое `docs/discovery/06-samo-api-reference.md` целиком на:

````markdown
# 06 — Справочник SAMO Online API для адаптера

Статус: по официальной документации; живой API Kompas проверен 2026-10-08 (раздел 8), Crystal Bay — нет (у её токена ещё нет IP сервера). Дополняет `02-samo-research.md`, не заменяет его.

Источники (прочитаны 2026-10-07, исходник страниц через `&do=export_raw`):

- https://dokuwiki.samo.ru/doku.php?id=onlinest:api и подстраницы `onlinest:api:processing`, `onlinest:api:errors`, `onlinest:token`, `onlinest:api:searchtour:*`, `onlinest:api:hotels:*`, `onlinest:api:currency:*`;
- страницы «Что нового» `onlinest:new:versija_YYYYMM` (все версии с 2012.05 по 2026.05) — в них есть изменения API, которых нет на страницах методов.

Примеры из документации сохранены без изменений в `samples/samo-docs/` (список — в `samples/samo-docs/README.md`).

Почти все примеры в документации — XML. JSON показан только для `SearchTour_TOWNFROMS` на главной странице, для ошибок, для `SearchTour_PRICES_COMPACT` и во фрагментах release notes. Поэтому форма JSON для большинства методов — **вывод**, а не факт. Такие места помечены «⚠».

`https://kb.samo.ru/wiki/...` (на него ссылается release note 2026.05) требует авторизации — не читался.

## 1. Общее

### Запрос

```
{BASE_URL}/export/default.php?samo_action=api&version=1.0&oauth_token={TOKEN}&type=json&action={ACTION}&ПАРАМЕТР=значение...
```

- `{BASE_URL}` — `http://{HTTP_HOST}{WWWROOT}`, например `http://touroperator.ru/samo`.
- Обязательные: `oauth_token`, `type` (`xml` или `json`), `action`. Плюс `samo_action=api`, `version=1.0`.
- Необязательные: `callback`, `error` — имена JS-функций для JSONP. Нам не нужны.
- Метод: **GET или POST**.
- Параметры метода на страницах показаны как XML-блок `<data>…</data>`. Как его передавать, не сказано. По другим местам документации:
  - GET: параметры в строке запроса (`…&DYN_SEPARATE=1&EXTERNAL_SEARCH_ID=…` — раздел двухступенчатого поиска);
  - POST: JSON-тело с `Content-Type: application/json` (`{"STATEFROM":2,"STATEINC":10953,"TOWNFROMINC":2}` — release note 2025.09).
- Списки значений — через запятую: `TOURS=2,4,6`, `STARS=4,484`.
- Даты — `YYYYMMDD` в запросе и в ответе (`CHECKIN_BEG=20140214`, `<checkIn>20140215</checkIn>`).
- В `EXTERNAL_SEARCH_ID` символ `#` нужно передавать как `%23` (прямо сказано в документации). Значит, URL-кодирование значений — на нашей стороне.
- Кодировка ответа — UTF-8 (`onlinest:api:processing`).

### Ответ

JSON: объект с одним ключом — именем метода.

| Метод | Форма значения | Источник |
|---|---|---|
| справочники (`SearchTour_TOWNFROMS`) | массив объектов, все значения — строки: `{"SearchTour_TOWNFROMS":[{"id":"2",…,"selected":"1"}]}` | `onlinest:api` |
| `SearchTour_PRICES_COMPACT` | объект `{"prices":[…],"searchKey":…,"part":…,"pager":{…},"freights":{…},"surcharge":…,"extendedInfo":{…}}` | `onlinest:api:searchtour:prices_compact` |
| `SearchTour_PRICES` | ⚠ по фрагменту 2025.11 — объект с ключами `prices`, `part`, `surcharge`, `freights` (и `searchKey`) | `onlinest:new:versija_202511` |

XML: корень `<ИмяМетода>`; списки — `<items><item>…</item></items>`. ⚠ В JSON-примере на главной странице обёртки `items` нет — массив сразу под именем метода. Как это выглядит у остальных методов в JSON, не показано.

### Логические значения

- XML: `1` / `0` или `1` / пусто (`<selected></selected>`, `<momentConfirm></momentConfirm>`).
- JSON старого формата: строки `"1"` / `""` (скрытый блок «Было» в 2025.09; пример `selected: "1"` / `""` на главной).
- 2025.11: объявлен переход на `true/false` в `Search*_PRICES` (`momentConfirm`, `stats`, `stopSale`, `stopSpog`, `bron`, `part`, `surcharge`, `freights.*`) и `Search*_ALL` (`FREIGHT`, `FILTER`, `MOMENT_CONFIRM`, `CHILD_IN_BED`, `COMFORTABLE_SEATS`). **По умолчанию не включён**, «будет снова применено в одном из ближайших релизов».
- `SearchTour_PRICES_COMPACT` (с 2026.02): строгие типы — bool как `true/false`, стоимость как float, идентификаторы как int.

Вывод для адаптера: парсер должен принимать `true/false`, `1/0`, `"1"/"0"/""`.

### Ошибки

Форма ошибки в JSON — три разных варианта в документации:

| Вариант | Пример | Источник |
|---|---|---|
| объект под именем метода с кодом | `{"Person_Create":{"error":1000204,"action":"Person_Create","message":"ADDRESS:The field is required"}}` | `onlinest:api` |
| то же без `action` | `{"SearchTour_TOURS":{"error":5000033,"message":"Search is unavailable for this route"}}` | `onlinest:new:versija_202509` |
| строка без кода | `{error: 'текст сообщения об ошибке'}` | `onlinest:api:processing` (схема) |

XML: `<error><error>1000204</error><action>Person_Create</action><message>…</message></error>` — корень `<error>`, не имя метода.

HTTP-коды ошибок в документации не описаны. Живая проверка 2026-10-05 (`02-samo-research.md`): ошибка авторизации — HTTP 403 с JSON-телом.

**Ошибки авторизации** (`onlinest:api:errors`) — текстовые, без числовых кодов:

| Текст | Значение | Наш класс |
|---|---|---|
| `apiKey not provided` | нет `oauth_token` | `auth` |
| `apiKey provided, but invalid` | такого токена нет, либо у партнёра/пользователя нет доступа в Интернет | `auth` |
| `apiKey provided, but invalid, blacklisted source` | сайт запроса не указан в токене | `auth` |
| `apiKey provided, but invalid, blacklisted address` | IP не указан в токене. С 2023.09 IP дописывается в текст: `… blacklisted address (88.33.77.99)` | `auth` |
| `apiKey provided, but invalid, unknown source` | токен для сайта, но сайт не определить | `auth` |
| `apiKey provided, but invalid, contact touroperator` | в токене не заполнено поле «Сайт» | `auth` |
| `apiKey provided, but insufficient scope` | у токена не то «Действие»; нужно «API системы онлайн бронирования» | `auth` |
| `apiKey provided, but invalid, forbidden gateway address` | не совпадают «Разрешённые сайты» партнёра | `auth` |
| `apiKey expired` | истёк токен физлица (Auth_Login) | `auth` |

Совпадение — по подстроке `apiKey`. Точная JSON-форма этих ответов не документирована (⚠). После создания токена оператор должен обновить кеш ключей API в САМО-Туре — иначе новый токен может не работать.

**Ошибки поиска цен** (`onlinest:api:searchtour:prices`, раздел «Ошибки»; уточнялись в 2022.09):

| Код | Текст | Наш класс |
|---|---|---|
| 2 | цен не найдено (первый этап отобрал цены, второй — по местам, stop-sale и прочему — ни одной) | `no_results` |
| 3 | дополнительных данных не найдено | `no_results` |
| 101 | уменьшите интервал дат | `narrow_range` |
| 102 | уменьшите интервал ночей | `narrow_range` |
| 105 | уменьшите интервал дат или количество ночей | `narrow_range` |
| 2101 | нет туров, удовлетворяющих условиям фильтрации | `no_results` |
| 2102 | тур не найден | `no_results` |
| 2103 | недопустимое значение фильтра «акция» | `bad_request` |
| 2104 | недопустимое значение фильтра «группа программ» | `bad_request` |
| 2105 | нет программ, удовлетворяющих условиям фильтрации | `no_results` |
| 2106 | недопустимое значение фильтра «валюта» | `bad_request` |
| 2107 | недопустимое значение фильтра «питание» | `bad_request` |
| 2108 | недопустимое значение фильтра «номер» | `bad_request` |
| 2109 | недопустимое значение фильтра «категория» | `bad_request` |
| 2110 | нет отелей, удовлетворяющих условиям фильтрации | `no_results` |
| 2111 | недопустимое значение фильтра «начало тура от» | `bad_request` |
| 2112 | недопустимое значение фильтра «начало тура до» | `bad_request` |
| 2113 | недопустимое значение фильтров «начало тура» | `bad_request` |
| 2114 | недопустимое значение фильтров «продолжительность» | `bad_request` |

Колонка «Наш класс» — предложение, не документация. В спеке 2 и 2101 → `no_results`, 101/102/105 → `narrow_range`; остальные коды спекой не покрыты.

Прочие коды, встреченные в документации: `1000204` (обязательное поле, Person_Create), `5000033` (поиск по направлению недоступен, Search*_TOURS, с 2025.09). Другие коды формата 1000xxx / 5000xxx не перечислены нигде.

С 2026.02 сообщения при неверных параметрах поиска стали «человекопонятными», пример: «Значение параметра "Список ночей" не входит в список допустимых.» Код при этом не указан (⚠).

Не документировано: где лежит код ошибки поиска цен (в поле `error`?), максимальный диапазон дат и ночей (ограничения настраиваются оператором и сообщаются только ошибками 101/102/105), rate limits, таймауты.

### Постраничность

- Только `PRICEPAGE` в `Search*_PRICES` (и с 2025.11 в `Services_PRICES`). Пусто = 1.
- Размер страницы задаёт оператор в «Профиле ИНТЕРНЕТ» (сказано в release note 2025.09 про `Services_PRICES`: «та же настройка, что для поиска туров»). Значение по умолчанию неизвестно.
- Признак следующей страницы для `SearchTour_PRICES` **не описан**. В XML-примере ничего нет. В JSON `SearchTour_PRICES_COMPACT` есть `"pager": {"current": 1, "total": 1}` и `"part": ""`; в списке bool-полей 2025.11 есть `"part": true` для `SearchTour_PRICES`. Смысл `part` не описан (⚠).
- Справочники и `Hotels_*` постраничности не имеют.

## 2. Справочники поиска тура

Цепочка: `TOWNFROMS` → `STATES(TOWNFROMINC)` → остальные с `TOWNFROMINC` + `STATEINC`. Почти у всех методов одинаковый набор необязательных фильтров:

| Параметр | Значение | С версии |
|---|---|---|
| `FREIGHTTYPE` | тип транспорта (`SearchTour_FREIGHTTYPE`: 0 любой, 1 чартер, 2 регулярный) | 2021.05 |
| `TOURTYPE` | тип тура (`SearchTour_TOUR_TYPES`) | — |
| `TOURGROUP` | группа туров (`SearchTour_TOUR_GROUPS`) | 2020.11 |
| `TOURS` | туры через запятую (`SearchTour_TOURS`) | — |
| `PROGRAMGROUPINC` | группа типов программ | — |
| `PROGRAMINC` | тип программы | — |
| `PRODUCTTYPE` | тип продукта (`SearchTour_PRODUCT_TYPES`: 0 все, 1 статика, 2 динамика) | 2024.08 |

Ниже «общие фильтры» = эта таблица (у каждого метода отмечено, какие из них есть на странице).

Все ответы ниже — по XML-примерам. Тип «строка/число» — как выглядит значение в XML; в JSON старого формата всё, вероятно, строки (⚠).

### SearchTour_TOWNFROMS — города вылета

Страница: `onlinest:api:searchtour:townfroms`. Параметров нет.

| Поле | Тип | Значение |
|---|---|---|
| `id` | число | id города вылета → `TOWNFROMINC` |
| `name` | строка | название |
| `stateFromKey` | число | id страны отправления |
| `stateFromName` | строка | страна отправления |

⚠ Противоречие: пример на главной странице (`onlinest:api`) показывает другие поля — `id`, `name`, `nameAlt`, `stateKey`, `selected`.

Родственный метод `SearchTour_TOWNFROMSBYHOTEL` (с 2025.09): `HOTEL` (обязателен) → города вылета, откуда продаются туры в этот отель.

### SearchTour_STATES — страны

Страница: `onlinest:api:searchtour:states`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `TOWNFROMINC` | да | id города вылета |

| Поле | Тип | Значение | С версии |
|---|---|---|---|
| `id` | число | id страны → `STATEINC` | |
| `name` | строка | название | |
| `stateISO` | число-строка | цифровой код ISO 3166 (`764`) | |
| `stateISO3` | строка | трёхбуквенный ISO (`THA`) | 2024.08 |
| `restrict` | 0/1/2 или пусто | ограничение въезда: 0 нет, 1 границы закрыты, 2 ожидается открытие | 2021.03 |

### SearchTour_ALL — всё для формы поиска одним запросом

Страница: `onlinest:api:searchtour:all`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `TOWNFROMINC` | да | |
| `STATEINC` | да | |
| общие фильтры | нет | все из таблицы выше |

| Поле | Тип | Значение |
|---|---|---|
| `TOURS`, `TOUR_TYPES`, `TOUR_GROUPS`, `PROGRAMS`, `PROGRAM_GROUPS`, `TOWNS`, `STARS`, `HOTEL_TYPES`, `HOTELS`, `MEALS` | списки | в примере пустые — структура элементов не показана (⚠) |
| `CHECKIN_BEG` | объект | `validDates` (пусто, формат неизвестен ⚠), `startDate` YYYYMMDD, `value` YYYYMMDD — дата по умолчанию |
| `CHECKIN_END` | объект | то же |
| `NIGHTS_FROM`, `NIGHTS_TILL` | число | ночи по умолчанию (7 и 15 в примере) |
| `ADULT`, `CHILD` | число | состав по умолчанию |
| `ADULT_MIN`, `ADULT_MAX`, `CHILD_MIN`, `CHILD_MAX` | число | допустимые пределы, с 2026.02 |
| `CURRENCIES/CURRENCY` | список | `id`, `name`, `nameAlt`, `alias` (ISO), `rates`, `selected` |
| `HOTEL_ATTRIBUTES/HOTEL_ATTRIBUTE` | список | `id`, `name`, `nameAlt`, `icon` (URL), `note`, `count` |
| `FREIGHT`, `FILTER` | 0/1 | значения флагов по умолчанию; в JSON с 2025.11 — bool |
| `NOTE` | строка | заметка оператора по направлению, с 2019.08 |

Максимальный диапазон дат и ночей метод **не** возвращает.

### SearchTour_CHECKIN — доступные даты вылета

Страница: `onlinest:api:searchtour:checkin`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `TOWNFROMINC`, `STATEINC` | да | |
| общие фильтры | нет | все |
| `TOWNS`, `HOTELTYPES`, `HOTELS` | нет | через запятую |
| `ADULT`, `CHILD` | нет | |

| Поле | Тип | Значение |
|---|---|---|
| `start` | YYYYMMDD | дата начала отсчёта |
| `valid` | строка цифр | один символ на день начиная с `start` |
| `place_date` | YYYYMMDD | первая дата с местами на рейсах, с 2026.02 |
| `items/item` | список | `checkin` YYYYMMDD, `selected` 0/1 |

Статусы в `valid`: 0 — нет предложений; 1 — есть, места на прямой рейс неизвестны; 2 — есть места на прямой чартер; 3 — мало мест на чартер (но хватает); 5 — места на регулярных рейсах (GDS); 7 — мест нет, разрешён овербукинг. ⚠ В примере встречается `4` — в расшифровке его нет.

В 2026.02 из ответа удалено поле `value`. Пример в документации усечён (`...`).

### SearchTour_NIGHTS — допустимые ночи

Страница: `onlinest:api:searchtour:nights`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `STATEINC`, `TOWNFROMINC` | да | |
| `FREIGHTTYPE`, `TOURTYPE`, `TOURGROUP`, `TOURS`, `PRODUCTTYPE` | нет | |
| `CHECKIN_BEG` + `CHECKIN_END` **или** `CHECKIN_LIST` | нет | YYYYMMDD; `CHECKIN_LIST` с 2025.02 |
| `ADULT`, `CHILD` | нет | с 2016.08 |

| Поле | Тип | Значение |
|---|---|---|
| `nights/night` | список чисел | возможные длительности |
| `places/place` | список чисел | длительности, для которых есть нужное число мест в транспорте; с 2016.08 |
| `default/from`, `default/till` | число | ночи по умолчанию |

### SearchTour_TOWNS — курорты

Страница: `onlinest:api:searchtour:towns`. Параметры: `STATEINC`, `TOWNFROMINC` обязательны; общие фильтры — все.

| Поле | Тип | Значение |
|---|---|---|
| `id` | число | id города → `TOWNS` |
| `name` / `nameAlt` | строка | латиницей / по-русски |
| `region` / `regionAlt` | строка | регион |
| `regionKey` | число | id региона |
| `districts/items/item` | список | `districtKey`, `districtName`, `districtSelected`; часто пусто |

### SearchTour_MEALS — группы питания

Страница: `onlinest:api:searchtour:meals`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `STATEINC`, `TOWNFROMINC` | да | |
| `Hotel` | нет | id отеля, с 2025.09. ⚠ Так и написано — смешанный регистр |

| Поле | Тип | Значение |
|---|---|---|
| `id` | число | id **группы** питания → `MEALS` в цене |
| `name` / `nameAlt` | строка | `AI`, `BB`… |
| `selected` | пусто/1 | |

В цене `mealKey` — id питания, а не группы; группа — `mealGroupKey` (с 2016.03; в текущем примере цены его нет ⚠).

### SearchTour_HOTELS — отели направления

Страница: `onlinest:api:searchtour:hotels`. Параметры: `STATEINC`, `TOWNFROMINC` обязательны; общие фильтры — все. Постраничности нет — ответ может быть большим.

| Поле | Тип | Значение | С версии |
|---|---|---|---|
| `id` | число | id отеля → `HOTELS`, = `hotelKey` в цене | |
| `name` / `nameAlt` | строка | латиницей / по-русски | |
| `townKey` | число | id курорта | |
| `star` / `starAlt` | строка | категория (`*****`, `HV-1`) | |
| `starKey` | число | id категории | |
| `starGroupList` | строка | id групп категорий (`SearchTour_STARS`) | |
| `typeList` | строка через запятую | id типов отеля (`SearchTour_HOTEL_TYPES`) | |
| `selected` | пусто/1 | | |
| `www` | URL | ссылка на описание | 2023.07 |
| `latitude`, `longitude` | число или пусто | координаты | |
| `registry_code` | строка | код в реестре отелей; есть не у всех | 2025.09 |
| `registry_url` | URL | страница в реестре | 2025.11 |
| `registry_date` | YYYYMMDD | срок записи в реестре; в описании тегов не упомянут | — |

⚠ XML-пример невалиден (`<registry_date>…</registry_url>`); поля `registry_*` есть не у всех элементов — в JSON, вероятно, ключ просто отсутствует.

### SearchTour_STARS — группы категорий

Страница: `onlinest:api:searchtour:stars`. Параметры: `STATEINC`, `TOWNFROMINC` обязательны; `PRODUCTTYPE` (2024.08).

Поля: `id` (id **группы** → `STARS` в цене), `name`, `nameAlt`, `selected`.

### SearchTour_CURRENCIES — валюты и курсы

Страница: `onlinest:api:searchtour:currencies`. Параметры: `STATEINC`, `TOWNFROMINC` обязательны; `FREIGHTTYPE`, `TOURTYPE`, `TOURGROUP`, `TOURS`.

| Поле | Тип | Значение |
|---|---|---|
| `id` | число | id валюты → `CURRENCY` в цене |
| `name` / `nameAlt` | строка | `euro` / `евро` |
| `rates/rate` | список | `id`, `nominal`, `value` (дробное), `currencyISO`, `alias` — курс этой валюты к каждой другой |
| `selected` | 0/1 | валюта по умолчанию |
| `currencyISO`, `alias` | строка | ISO-код |

### Прочие справочники поиска (коротко)

| Метод | Параметры (обяз.) | Поля | Страница |
|---|---|---|---|
| `SearchTour_TOURS` | `TOWNFROMINC`, `STATEINC` | `id`, `name`, `type`, `typeKey`, `partner`, `partnerKey`, `withRegularFreight` (2019.08), `gdsTransport`, `gdsHotel`, `url` (2020.02), `groups/group` (2020.11) | `onlinest:api:searchtour:tours` |
| `SearchTour_PROGRAMS` | `TOWNFROMINC`, `STATEINC` | `id`, `name`, `promo` 0/1 | `onlinest:api:searchtour:programs` |
| `SearchTour_HOTEL_TYPES` | `STATEINC`, `TOWNFROMINC` | `id`, `name`, `icon`, `selected` | `onlinest:api:searchtour:hotel_types` |
| `SearchTour_ADULT` | `STATEINC`, `TOWNFROMINC` | одно число: `<SearchTour_ADULT>2</SearchTour_ADULT>` | `onlinest:api:searchtour:adult` |
| `SearchTour_CHILD` | `STATEINC`, `TOWNFROMINC` | одно число | `onlinest:api:searchtour:child` |
| `SearchTour_FREIGHTTYPE` | `TOWNFROMINC`, `STATEINC` | `id`, `name` (с 2021.05) | `onlinest:api:searchtour:freighttype` |
| `SearchTour_PRODUCT_TYPES` | нет (на странице не выделены) | `id`, `name`, `selected` (с 2024.08) | `onlinest:api:searchtour:product_types` |

## 3. SearchTour_PRICES — поиск цен

Страница: `onlinest:api:searchtour:prices`. Описание метода на странице пустое. Пример ответа — только XML.

### Параметры

| Параметр | Обязателен | Формат | Значение | С версии |
|---|---|---|---|---|
| `STATEINC` | да | id | страна | |
| `TOWNFROMINC` | да | id | город вылета | |
| `FREIGHTTYPE` | нет | id | тип транспорта | 2021.05 |
| `TOURTYPE` | нет | id | тип тура | |
| `TOURGROUP` | нет | id | группа туров | 2020.11 |
| `TOURS` | нет | id через запятую | туры | |
| `PROGRAMGROUPINC` | нет | id | группа типов программ | |
| `PROGRAMINC` | нет | id | тип программы | |
| `CHECKIN_BEG`, `CHECKIN_END` | да* | YYYYMMDD | диапазон дат начала тура | |
| `CHECKIN_LIST` | да* | `YYYYMMDD,YYYYMMDD` | точечные даты | 2025.02 |
| `NIGHTS_FROM`, `NIGHTS_TILL` | да** | число | диапазон ночей | |
| `NIGHTS_LIST` | да** | `4,7,8` | точечные длительности | 2025.02 |
| `ADULT` | да | число | взрослые | |
| `CHILD` | да | число | дети | |
| `AGES` | при `CHILD > 0` | до трёх чисел через запятую | возрасты детей | |
| `CURRENCY` | да | id | валюта, в которой считать `convertedPrice` | |
| `COSTMIN`, `COSTMAX` | нет | число | цена от / до (⚠ в какой валюте — не сказано; вероятно в `CURRENCY`) | |
| `HOTELTYPES` | нет | id через запятую | типы отеля | |
| `MEALS` | нет | id через запятую | **группы** питания | |
| `TOWNS` | нет | id через запятую | курорты | |
| `STARS` | нет | id через запятую | **группы** категорий | |
| `HOTELS` | нет | id через запятую | отели | |
| `ROOMINC` | нет | id | номер | |
| `ROOMS` | нет | id через запятую | группы номеров | |
| `FREIGHT` | нет | 0/1 | 1 — не показывать туры с рейсами без мест | |
| `FILTER` | нет | 0/1 | 1 — не показывать отели со stop-sale | |
| `MOMENT_CONFIRM` | нет | 0/1 | 1 — только с моментальным подтверждением | |
| `WITHOUT_PROMO` | нет | 0/1 | 1 — исключить программы PROMO | |
| `CHILD_IN_BED` | нет | 0/1 | 1 — не показывать EXT BED | |
| `COMFORTABLE_SEATS` | нет | 0/1 | 1 — только классы выше эконома | |
| `PRICEPAGE` | да (выделен) | число | номер страницы; пусто = 1 | |
| `PARTITION_PRICE` | нет | битовая маска | группировка, по умолчанию 32 | |
| `CATCLAIM` | нет | id цены | раскрыть группу (`grouped = 1`) | 2019.04 |
| `SORT` | нет | `ASC`/`DESC` | сортировка по цене | 2019.12 |
| `DYN_SEPARATE` | нет | 0/1 | двухступенчатый поиск | 2024.02 |
| `EXTERNAL_SEARCH_ID` | нет | строка | `searchKey` для второго шага, `#` → `%23` | 2024.02 |

\* либо `CHECKIN_BEG` + `CHECKIN_END`, либо `CHECKIN_LIST`.
\*\* либо `NIGHTS_FROM` + `NIGHTS_TILL`, либо `NIGHTS_LIST`.

Значения по умолчанию флагов `FREIGHT`, `FILTER` и т.д. на странице не указаны; `SearchTour_ALL` отдаёт значения формы поиска (в примере `FREIGHT=0`, `FILTER=1`). Передавать их явно.

С 2026.02: при поиске через API действуют те же настройки и ограничения, что в онлайн-форме оператора (например, нельзя искать с недоступным на форме числом туристов). `ADULT`, `CHILD`, `AGES`, ночи и `CURRENCY` — строго обязательны.

### Группировка — важно

`PARTITION_PRICE` по умолчанию 32 = «минимальная цена отеля». То есть **по умолчанию выдаётся одна, самая дешёвая цена на отель**. Сумма кодов группирует по нескольким признакам:

| Признак | Код |
|---|---|
| дата начала тура | 128 |
| количество ночей | 64 |
| минимальная цена отеля | 32 |
| питание | 16 |
| тур | 8 |
| размещение | 4 |
| тип номера | 2 |
| тип программы | 1 |

Если у цены `grouped = 1`, за ней скрыты другие варианты: повторный запрос с `CATCLAIM={id}`, `HOTELS={hotelKey}` и **без** `PARTITION_PRICE`.

⚠ Как получить выдачу совсем без группировки (например, `PARTITION_PRICE=0` или сумма всех кодов = 255), не сказано.

### Ответ (XML-пример, одна цена)

`<SearchTour_PRICES><prices><price>…</price></prices></SearchTour_PRICES>`. Сведений о страницах в примере нет.

| Поле | Тип в примере | Значение | С версии |
|---|---|---|---|
| `id` | строка `0x…` (hex) | уникальный id предложения | |
| `checkIn` | YYYYMMDD | дата вылета туда | |
| `checkOut` | YYYYMMDD | дата вылета обратно | |
| `hotelCheckIn`, `hotelCheckOut` | YYYYMMDD | заселение / выезд из отеля | 2026.02 |
| `nights` | число | ночей в туре | |
| `adult`, `child` | число | состав | |
| `infant` | число | младенцы | 2019.08 |
| `childNoBed` | число | дети без отдельного места | 2019.09 |
| `tour`, `tourKey` | строка, число | тур | |
| `tourRequest` | 0/1 | ⚠ не описано | |
| `tourUrl` | URL/пусто | | |
| `programType`, `programTypeKey`, `programTypeUrl` | | тип программы | |
| `programTypeIcon`, `programTypeNote` | | иконка, примечание типа программы | ⚠ версия не указана |
| `partnerIncoming`, `partnerIncomingKey` | | принимающая сторона | |
| `town`, `townKey` | | курорт отеля | |
| `hotel`, `hotelKey` | | отель | |
| `star`, `starKey` | строка, число | категория (`*****`) | |
| `starGroupKey` | число | группа категорий | 2016.03 (⚠ в текущем примере нет) |
| `meal`, `mealKey` | строка, число | питание (`UAI`) | |
| `mealGroupKey` | число | группа питания | 2016.03 (⚠ в текущем примере нет) |
| `mealNote`, `mealUrl` | строка | | |
| `room`, `roomKey`, `roomNote` | | номер | |
| `htPlace`, `htPlaceKey` | строка, число | размещение (`SNGL`) | |
| `price` | число (`601`) | цена в валюте `currency` | |
| `currency`, `currencyKey` | строка (`USD`), число | валюта цены | |
| `convertedPrice` | **строка с валютой** `18030 RUB` | цена в валюте из `CURRENCY` | |
| `convertedCurrencyKey` | число | валюта из запроса | |
| `hotelAvailability` | строка из 4 символов (`YYFR`) | места в отеле по четвертям срока проживания | |
| `spo`, `spoKey`, `spoNote` | | спецпредложение; `spo` может содержать HTML (пример 2025.04) | |
| `spoMaxCommission`, `spoFixCommission`, `spoAddCommission` | строка/пусто | комиссии | 2015.07 |
| `spoEarlyBooking` | 0/1 | раннее бронирование | 2015.07 |
| `externalCancelDate`, `externalCancelPenalty`, `externalCancelPenaltyCurr` | YYYYMMDD, строка, строка | бесплатная отмена до / штраф внешнего (GDS) отеля | 2025.04 |
| `stopSale`, `stopSpog` | пусто/1 | stop-sale | |
| `packetType` | 0/1/2 | 0 полный пакет, 1 без отелей, 2 без рейсов | |
| `hotelUrl` | URL | `…/hotels?samo_action=hotel&HOTELINC={hotelKey}` | |
| `attributes/attribute` | список | `id`, `name`, `note`, `icon` | |
| `listTime` | строка `18:00, 22:30` | возможное время рейсов туда | |
| `bron` | 0/1 | можно бронировать | |
| `momentConfirm` | пусто/0/1 | моментальное подтверждение | |
| `crossTour` | 0/1 | переездной тур | |
| `best` | 0/1 | лучшее предложение | |
| `paymentschedule`, `stats`, `color` | | ⚠ не описано | |
| `freights` | объект | места на рейсах, см. ниже | |
| `stateFromKey` | число | страна отправления | 2018.12 |
| `townFromKey`, `stateKey` | число | город вылета, страна (вместо `townFrom`, `state`) | 2015.07 |
| `grouped` | 0/1 | 1 — нужна раскрывающая выдача через `CATCLAIM` | 2019.04 |
| `note` | строка | | |
| `freightExternal` | `N`/`Y` | есть GDS-рейсы | |
| `external` | число | не 0 — тур внешнего поставщика | 2020.11 |
| `transportCodeKey` | 1/2/3 | самолёт / автобус / поезд | 2022.04 |
| `HotelLatitude`, `HotelLongitude` | пусто | координаты (регистр — с заглавной ⚠) | |
| `hotelRegistryCode`, `hotelRegistryUrl`, `hotelRegistryDate` | | запись в реестре отелей | ⚠ версия не указана |
| `hotelCount` | число | отелей в туре | 2026.09 |

В JSON с 2025.02 может появиться объект `externalInfo` (ключ — id внешнего источника: `external`, `externalUrl`, `note`). Где он лежит — внутри цены или на верхнем уровне — не сказано (⚠).

**Коды мест** (`hotelAvailability`, `freights.*.in/out`): `Y` — есть, `N` — нет, `F` — мало, `R` — по запросу.

**`freights`**: классы `econom`, `busines` (так, с одной s), `comfort`, `premium`; у каждого `in` (туда) и `out` (обратно). У класса может быть `surcharge` — доплата `in`/`out`/`total`, каждая с `price`, `currencyAlias`, `currencyKey`, `converted` (строка `3000 RUB`).

Верхний уровень JSON, по фрагменту 2025.11: `prices`, `part`, `surcharge`, `freights` (`{econom: bool, …}` — какие классы встречаются в выдаче). Плюс `searchKey` (раздел о двухступенчатом поиске).

### SearchTour_PRICES_COMPACT (с 2026.02)

Страница: `onlinest:api:searchtour:prices_compact`. Те же параметры плюс `ID_ONLY` (ответ с пустым `extendedInfo`). Пример ответа — JSON. Строгие типы. Объём ответа примерно вдвое меньше.

Отличия от `SearchTour_PRICES`:

- названия вынесены в словари `extendedInfo` по id: `towns`, `tours`, `meals` (с `group`), `mealGroups`, `stars` (с `group`), `starGroups`, `programTypes`, `hotels` (с `url`, `latitude`, `longitude`, `registry*`), `rooms`, `htPlaces`, `currencies`, `spo`, `partnerIncoming`, `attributes`, `packetAttributes`. Ключи словарей — строки с id;
- в цене только ключи: `townKey`, `hotelKey`, `starKey`, `mealKey`, `roomKey`, `htPlaceKey`, `currencyKey`, `attributes` — массив id;
- `price` — float (`2753.72`), `convertedPrice` — число (`2754`), без валюты в строке;
- bool: `childNoBed`, `stopSale`, `bron`, `momentConfirm`, `crossTour`, `best`, `stats`, `grouped`, `external`, `daynoconfirm`, `from_the_best`;
- новые поля: `hnights`, `programTypeOldKey`, `priceOld`, `convertedPriceOld`, `StopSaleDateBeg`, `StopSaleDateEnd`, `packetAttributes`, `flightData`, `daynoconfirm`, `freights.*.class` (`ECONOM` / null);
- верхний уровень: `prices`, `searchKey`, `part`, **`pager: {current, total}`**, `freights`, `surcharge`, `extendedInfo`.

Это единственный документированный способ узнать число страниц. Но метод есть только с 2026.02.

⚠ В примере `hotelKey` = 30542, а `extendedInfo.hotels` содержит много отелей — словари, видимо, по всей выдаче, а не по странице. Пример содержит XML-комментарий внутри JSON — невалиден как есть.

### Двухступенчатый поиск (с 2024.02)

Для туров внешних (динамических) поставщиков.

1. `SearchTour_PRICES` с `DYN_SEPARATE=1` → цены только локальных туров + `searchKey` (`"CAT_1$42#dynamic_…"`). `searchKey` возвращается всегда, но используется только при `DYN_SEPARATE=1`. Поиск во внешних источниках запускается всегда.
2. Каждые X секунд (X не указан): `action=SearchHotel_SEARCH_PRICE_CHECK&EXTERNAL_SEARCH_ID={searchKey}` (`#` → `%23`). Ответ: `prc` (процент?), `message`, `status`: `1` — ждать и повторить, `2` — готово, `-2` — ошибка, `-1` — устарело, искать заново.
3. При `status = 2`: тот же `SearchTour_PRICES` + `&DYN_SEPARATE=1&EXTERNAL_SEARCH_ID={searchKey}` → **только** внешние пакеты.

У `SearchHotel_SEARCH_PRICE_CHECK` своей страницы нет; в нём `SearchHotel`, хотя используется для `SearchTour` — так в документации.

Для v1 достаточно `DYN_SEPARATE=0` (по умолчанию). ⚠ Включает ли обычный поиск внешние туры при `DYN_SEPARATE=0` и сколько ждёт — не сказано.

## 4. Каталог отелей (Hotels_*, с 2020.04)

Отдельный модуль «Отели»: страны, города и отели, для которых у оператора **есть описания**. Пример ответов — только XML. Постраничности нет.

| Метод | Параметры | Поля | Страница |
|---|---|---|---|
| `Hotels_STATES` | нет | `id`, `name` | `onlinest:api:hotels:states` |
| `Hotels_ALL` | `STATEINC` | `TOWNS/TOWN` (`id`, `name`, `regionKey`, `region`), `STARS/STAR` (`id`, `name`), `ATTRIBUTES/ATTRIBUTE` (`groupKey`, `group`, `id`, `name`) | `onlinest:api:hotels:all` |
| `Hotels_TOWNS` | `STATEINC` | `id`, `name`, `regionKey`, `region` | `onlinest:api:hotels:towns` |
| `Hotels_STARS` | `STATEINC` | `id`, `name` — группы категорий | `onlinest:api:hotels:stars` |
| `Hotels_ATTRIBUTES` | `STATEINC` | `groupKey`, `group`, `id`, `name` | `onlinest:api:hotels:attributes` |

### Hotels_RESULT — список отелей

Страница: `onlinest:api:hotels:result`.

| Параметр | Обязателен | Значение |
|---|---|---|
| `STATEINC` | да | страна (`Hotels_STATES`) |
| `TOWNS` | нет | города через запятую (`Hotels_TOWNS`) |
| `STARS` | нет | группы категорий через запятую (`Hotels_STARS`) |
| `ATTRIBUTES` | нет | флаги через запятую (`Hotels_ATTRIBUTES`) |

| Поле | Тип | Значение |
|---|---|---|
| `id` | число | id отеля → `HOTELINC` |
| `name` | строка | |
| `url` | URL | сайт отеля |
| `starKey`, `star` | число, строка | категория |
| `groupStarKey`, `groupStar` | число, строка | группа категорий |
| `regionKey`, `region`, `townKey`, `town`, `stateKey`, `state` | | география |
| `address`, `phone`, `phprefix`, `fax`, `email` | строка | контакты |
| `latitude`, `longitude` | число или пусто | |
| `attributeList/attributeList` | список чисел | id атрибутов (⚠ вложенный тег с тем же именем — форма в JSON неизвестна) |

### Hotels_DETAILS — описание отеля

Страница: `onlinest:api:hotels:details`. Параметр: `HOTELINC` (обязателен).

Поля верхнего уровня — как у `Hotels_RESULT` (без `attributeList`), плюс:

| Поле | Тип | Значение | С версии |
|---|---|---|---|
| `description`, `location`, `transfer`, `note` | строка | тексты описания; в примере пусты. ⚠ HTML или текст — не сказано | |
| `attributes/attribute` | список | `groupKey`, `group`, `id`, `name`, `type`, `value` | |
| `rooms/room` | список | `id`, `name`, `description`, `attributes/attribute` (`id`, `name`, `type`, `value`) | |
| `photos/photo` | список | `url`, `note` | |
| `registry_code`, `registry_url` | строка | реестр отелей | ⚠ не указана |
| `registry_date` | YYYYMMDD | срок записи в реестре | 2026.05 |

`type` атрибута: в примере `5` со `value` 0/1 (флаг) и `3` со `value` числом (`до аэропорта (км)` = 35). Справочника типов нет (⚠). `value = 0` означает «нет» — такие атрибуты тоже приходят.

### Hotels_PHOTOS — фото нескольких отелей

Страница: `onlinest:api:hotels:photos`. Параметр: `HOTELS` — id через запятую (обязателен). Ответ: `items/item` с `hotelKey` и `photos/photo` (`url`, `note`); у отеля без фото — пустой `<photos/>`. Предел числа отелей в запросе не указан.

⚠ Совпадают ли id отелей `Hotels_*` с `hotelKey` из `SearchTour_PRICES`: прямо не сказано. В цене `hotelUrl` ведёт на `hotels?samo_action=hotel&HOTELINC={hotelKey}`, а `Hotels_DETAILS` принимает `HOTELINC` — похоже, что совпадают. В примерах страниц `Hotels_TOWNS` и `Hotels_ALL` id одних и тех же городов разные — это просто разные тестовые базы.

## 5. Курсы валют

### Currency_RATES

Страница: `onlinest:api:currency:rates`. Ни один параметр не выделен как обязательный.

| Параметр | Значение |
|---|---|
| `CURRENCY` | id валюты; с 2025.09 — список через запятую |
| `CURRENCYBASE` | id базовой валюты |
| `DATEBEG`, `DATEEND` | YYYYMMDD; по умолчанию — текущая дата |

Ответ: `items/item` на каждую дату — `currencyKey`, `currency`, `currencyAlt`, `currencyISO`, `currencyBaseKey`, `currencyBase`, `currencyBaseAlt`, `currencyBaseISO`, `date`, `dateRate` (дата, на которую установлен курс), `rate` (дробное), `change`. Номинала в ответе нет (⚠ — у `SearchTour_CURRENCIES` он есть).

Смежные: `Currency_CURRENCIES` (с 2016.03, без параметров: `id`, `name`, `currencyISO`); `Currency_TodayRates` (с 2024.08, `CURRENCIES` через запятую + `CURRENCYBASE`; курсы на сегодня и завтра, сгруппированы по ISO-кодам как имена тегов).

Есть ли у поставщиков курс к KGS — неизвестно; в примере `Currency_CURRENCIES` KGS есть (id 7), но это пример.

## 6. Версии

Версия инсталляции у поставщиков неизвестна. Что появилось когда (по страницам методов и release notes):

| Версия | Изменение |
|---|---|
| 2015.07 | PRICES: `spoMaxCommission`, `spoFixCommission`, `spoAddCommission`, `spoEarlyBooking`; `townFromKey`, `stateKey` вместо `townFrom`, `state` |
| 2016.03 | PRICES: `starGroupKey`, `mealGroupKey`; `Currency_CURRENCIES` |
| 2016.08 | NIGHTS: параметры `ADULT`, `CHILD`, поле `places` |
| 2018.12 | PRICES: `stateFromKey` |
| 2019.04 | PRICES: `grouped`, параметр `CATCLAIM` |
| 2019.08 | PRICES: `infant`; ALL: `NOTE`; TOURS: `withRegularFreight` |
| 2019.09 | PRICES: `childNoBed` |
| 2019.12 | PRICES: параметр `SORT` |
| 2020.02 | TOURS: `url`, `gdsTransport`, `gdsHotel` |
| 2020.04 | модуль `Hotels_*` |
| 2020.11 | параметр `TOURGROUP`; PRICES: `external`; TOURS: `groups` |
| 2021.03 | STATES: `restrict` |
| 2021.05 | параметр `FREIGHTTYPE`, метод `SearchTour_FREIGHTTYPE` |
| 2022.04 | PRICES: `transportCodeKey` |
| 2022.09 | уточнён список ошибок поиска цен |
| 2023.07 | HOTELS: `www` |
| 2023.09 | IP дописывается в текст `blacklisted address` |
| 2024.02 | двухступенчатый поиск `DYN_SEPARATE` |
| 2024.08 | `PRODUCTTYPE`, `SearchTour_PRODUCT_TYPES`; STATES: `stateISO3`; `Currency_TodayRates` |
| 2025.02 | PRICES: `CHECKIN_LIST`, `NIGHTS_LIST`, `externalInfo`; NIGHTS: `CHECKIN_LIST` |
| 2025.04 | PRICES: `externalCancelDate`, `externalCancelPenalty`, `externalCancelPenaltyCurr` |
| 2025.09 | MEALS: параметр `Hotel`; `SearchTour_TOWNFROMSBYHOTEL`; `Currency_RATES` со списком валют; HOTELS: `registry_code`; ошибка 5000033 в `Search*_TOURS` |
| 2025.11 | HOTELS: `registry_url`; объявлен (но выключен) переход JSON на `true/false`; токены с IPv6 |
| 2026.02 | `SearchTour_PRICES_COMPACT`; PRICES: `hotelCheckIn`, `hotelCheckOut`; CHECKIN: `place_date`, удалён `value`; ALL: `ADULT_MIN/MAX`, `CHILD_MIN/MAX`; поиск по API подчиняется настройкам онлайн-формы, `ADULT`/`CHILD`/`AGES`/ночи/`CURRENCY` строго обязательны |
| 2026.05 | DETAILS: `registry_date` |
| 2026.09 | PRICES: `hotelCount` (версии ещё нет в списке release notes на сайте) |

Без версии: `hotelRegistry*`, `programTypeIcon`, `programTypeNote` в PRICES.

Следствие: адаптер не должен требовать полей новее ~2019. Новые поля — необязательные.

## 7. Что проверить на живых API

Ответы для Kompas — в разделе 8; для Crystal Bay вопросы открыты.

Общее:

1. Версия САМО у каждого поставщика (косвенно — по набору полей в ответах).
2. Форма JSON-ответа справочников: массив сразу под именем метода или `{items: [...]}`; строки или числа в значениях.
3. Как передавать параметры: строка запроса GET работает? POST с JSON-телом работает?
4. Форма JSON-ошибки: `{Action: {error, action, message}}`, `{Action: {error, message}}` или `{error: "..."}`. HTTP-код для ошибок поиска (2, 101…) и для ошибок авторизации (403 подтверждён для `blacklisted address`).
5. Точные тексты ошибок авторизации (`insufficient scope` и др.) и где они лежат в JSON.
6. Логические значения: `"1"/""`, `1/0` или `true/false` — по каждому полю `SearchTour_PRICES` и `SearchTour_ALL`.

`SearchTour_PRICES`:

7. Верхний уровень JSON: `prices`, `part`, `surcharge`, `freights`, `searchKey` — что из этого есть.
8. Как узнать про следующую страницу: смысл `part`; есть ли `pager` в обычном PRICES; размер страницы у каждого поставщика; что приходит на странице за последней (пусто или ошибка 2).
9. Типы: `price` — число или строка, целое или дробное; `convertedPrice` — `"18030 RUB"` или число.
10. Группировка: что даёт `PARTITION_PRICE` по умолчанию, как получить все варианты (номер, питание, размещение) по отелю; работает ли `PARTITION_PRICE=0`.
11. Какие ошибки при широком диапазоне: точный код (101/102/105) и при каких диапазонах; есть ли код у «человекопонятных» ошибок 2026.02.
12. Есть ли `starGroupKey`, `mealGroupKey`, `hotelCheckIn`, `hotelCount`, `externalCancel*`, `externalInfo`.
13. Длина и стабильность `id` предложения между двумя одинаковыми запросами (для перепроверки: искать исходное предложение по `id` или по набору ключей).
14. Значения `hotelAvailability` и `freights.*` на реальных данных (бывают ли символы кроме Y/N/F/R, всегда ли 4 символа).
15. В какой валюте `COSTMIN/COSTMAX`.
16. Влияет ли `DYN_SEPARATE=0` на время ответа (внешний поиск запускается всегда).
17. Есть ли `SearchTour_PRICES_COMPACT` (если версия ≥ 2026.02 — лучше использовать его).

Справочники:

18. Поля `SearchTour_TOWNFROMS`: `stateFromKey/stateFromName` или `nameAlt/stateKey/selected`. Если `nameAlt` есть — `name` в живом ответе латиницей, а `nameAlt` по-русски (как в примере `Moscow` / `Москва`) или наоборот, и бывают ли они одинаковыми: от этого зависит, какое название показывать (адаптер показывает `nameAlt`, если он есть, иначе `name`).
19. Что внутри `TOWNS`, `HOTELS`, `MEALS`, `STARS` в `SearchTour_ALL`; формат `validDates`.
20. Символы в `SearchTour_CHECKIN.valid` (встречается ли `4`), есть ли `place_date`.
21. Размер ответа `SearchTour_HOTELS` на большом направлении; есть ли `registry_*`.
22. Параметр `Hotel` у `SearchTour_MEALS` — регистр.

Отели и курсы:

23. Совпадают ли id отелей `Hotels_*` с `hotelKey` из цен.
24. Разрешён ли токену модуль `Hotels_*` (scope) и есть ли там описания вообще.
25. Формат `description` в `Hotels_DETAILS` (HTML?), коды `type` атрибутов, абсолютные ли URL фото и доступны ли они без авторизации.
26. Предел числа отелей в `Hotels_PHOTOS`.
27. Есть ли у поставщика KGS; что возвращает `Currency_RATES` без дат и без `CURRENCYBASE`.

## 8. Проверено на живом API Kompas (2026-10-08)

Запросы — с сервера (23.88.122.57), только читающие методы, около 170 запросов за пять прогонов; город вылета Бишкек (`912`), если не сказано иное. Образцы ответов — `apps/api/test/fixtures/samo/kompas/` (README папки). Повторить проверку: `node dist/supplier-probe.js --supplier 1` (README, раздел «Поставщики»). Crystal Bay не проверен: у её токена нет IP сервера.

### Ответы на вопросы раздела 7

| № | Ответ (Kompas) |
| --- | --- |
| 1 | Версия по полям — между 2025.11 и 2026.02: в ценах есть поля 2026.02 (`hnights`, `priceOld`, `programTypeOldKey`, `StopSaleDateBeg`, `flightData`, `from_the_best`, `convertedPriceNumber`), но нет `hotelCheckIn`, `hotelCheckOut`, `hotelCount`; у `SearchTour_CHECKIN` ещё есть `value` (удалён в 2026.02) и нет `place_date`; `SearchTour_PRICES_COMPACT` нет. Точно не определить |
| 2 | Справочник — массив прямо под именем метода, без `items`. id, ключи, ночи, `selected` — числа; цены, курсы и координаты — строки (`"1524.2"`, `"87.5"`, `"7.8901"`); пустое — `""` или `null` (`registry_date`, `externalCancelDate`) |
| 3 | GET со строкой запроса работает (так ходит транспорт). POST с JSON-телом не проверялся: не нужен |
| 4 | `{"SearchTour_PRICES":{"error":5000033,"message":"Search is unavailable for this route"}}` — HTTP 422 (неизвестная страна); 101 — внутри обычного ответа, HTTP 200, без `message`: `{"SearchTour_PRICES":{"prices":[],"searchKey":"","part":"1","error":101,"errorParam":31,"pager":{"current":1,"total":0}}}`; 2 (цен нет, в том числе при валюте, которой нет у направления) — HTTP 200; `Currency_RATES` без параметров — код 400 `Invalid parameter value - CURRENCY`, HTTP 200. Отказ доступа — HTTP 403 (`02-samo-research.md`, 2026-10-05). Транспорт распознаёт все эти формы; живые 101 и 5000033 — в тестах |
| 5 | Тексты отказа доступа не проверялись: токен работает, а другого нет. Подтверждён только `blacklisted address` (2026-10-05) |
| 6 | Вперемешку в одном ответе: `bron` — `true`; `stopSale`, `stopSpog`, `momentConfirm` — `""` и `"1"`; `grouped`, `best`, `crossTour`, `spoEarlyBooking` — числа 0 и 1; `freights` верхнего уровня — `"1"` и `""`; `selected` — 0 и 1. Разбор принимает все виды |
| 7 | `prices`, `searchKey` (всегда `""`), `part`, `pager`, `freights` (`{"econom":"1","busines":"",…}`), `surcharge` (`""`). Страница после последней — только `prices: []` и `searchKey` |
| 8 | `pager: {current, total}` есть и в обычном `SearchTour_PRICES`; страница — 100 цен; страница после последней — пустой `prices` без ошибки. `part` страницы не отмечает (`"1"` при 6 страницах и `""` при 2 и при 6) — не используется |
| 9 | `price` — строка с дробной частью (`"1524.2"`); `convertedPrice` — строка с валютой, округлённая до целых (`"1524 USD"`), рядом число `convertedPriceNumber` и `convertedCurrency` |
| 10 | Без `PARTITION_PRICE` у Kompas не 32: 30 страниц и 66 отелей на 100 строк (с 32 — 6 страниц, строка на отель); `PARTITION_PRICE=0` — так же без группировки по отелю (30 страниц, 59 отелей на 100 строк). 63 работает: суженный до отеля запрос даёт строку на вариант (4 или 8 строк, с 32 — одна) |
| 11 | 90 дней и 1–21 ночь — 101 (`errorParam: 31`); 30 дней и 3–14 ночей — ответ за 5,7 с; неделя и 7 ночей — 2–3 с. Ошибок без кода не встречено |
| 12 | Есть `starGroupKey`, `mealGroupKey` (и `starGroup`, `mealGroup`), `externalCancelDate`, `externalCancelPenalty`, `externalCancelPenaltyCurr` (пустые), `hnights`. Нет `hotelCheckIn`, `hotelCheckOut`, `hotelCount`, `externalInfo` |
| 13 | `id` — 270 символов (`0x` и hex) у каждой цены. Тот же запрос ещё раз — 99 id из 100 те же. Суженный запрос перепроверки — id того же предложения отличается в двух знаках (позиции 212–213; в другой валюте бывает и тем же): по id предложение не найти, по ключам (номер, питание, размещение, тур, программа) находится ровно одна строка с той же ценой |
| 14 | `hotelAvailability` — `RRRR`, `YYYY`, `   R` (пробел — четверть без сведений), всегда 4 символа. `freights` цены — `{"econom":{"in":"Y","out":"Y","class":""},"busines":{"in":"N",…},…}`, коды Y и N |
| 15 | В валюте `CURRENCY`: `COSTMAX=1600` при USD — 11 цен до 1 592,76 USD, при KZT — ничего (ошибка 2) |
| 16 | `DYN_SEPARATE=1` — те же цены за то же время (2,0 с против 2,7 с), `searchKey` пуст |
| 17 | `SearchTour_PRICES_COMPACT` нет: ответ без ключа метода |
| 18 | Оба набора полей сразу (`nameAlt`, `stateFromKey`, `stateFromName`, `stateFromNameAlt`, `selected`, `default`, `packet_type`). `name` — по-русски, `nameAlt` — латиницей (`Бишкек`/`BISHKEK`, `Турция`/`Turkey`, `Алания`/`Alanya`) или тот же текст (`Гянджа`); у отелей и питания оба одинаковые. Русского `nameAlt` при латинском `name` нет ни в одном справочнике Бишкека. Адаптер показывает название, написанное кириллицей, второе хранит как латинское, если оно другое |
| 19 | `SearchTour_ALL` (ОАЭ, 2,2 с, 276 КБ): `TOURS` (`id`, `name`, `type`, `typeKey`, `partner`, `gdsTransport`, `gdsHotel`, `withRegularFreight`, `groups`), `TOUR_TYPES`, `TOUR_GROUPS`, `FREIGHTTYPE`, `CHECKIN_BEG.validDates` — строка цифр по дню, как `valid` у `SearchTour_CHECKIN`. Адаптер его не использует |
| 20 | В `valid` — только 0 и 1 (ОАЭ, Азербайджан); `place_date` нет |
| 21 | Самый большой — Таиланд из Алматы: 1 418 отелей, около 550 КБ; время одного ответа — оценка: отели всех 40 стран Алматы по два одновременно пришли за 8,7 с, а замер каждого запроса включал ожидание очереди. `registry_code` и `registry_url` есть у всех (пустые), `registry_date` — `null`; координаты — строки или `""` (есть у 85 из 4 591 отеля Бишкека) |
| 22 | Не проверялся (`Hotel` у `SearchTour_MEALS` не используется) |
| 23–26 | `Hotels_STATES` токену разрешён, но описаний почти нет: 5 стран (Болгария, Венгрия, …), ни одной из проданных из Бишкека. Остальные `Hotels_*` не вызывались: описаний отелей Kompas через этот модуль не получить (вопрос поставщику) |
| 27 | KGS есть: `SearchTour_CURRENCIES` отдаёт его (id 7) и курс доллара к сому (87,5). `Currency_RATES` без параметров — ошибка 400 `Invalid parameter value - CURRENCY` |

### Что изменено в адаптере

- Название — то, что написано кириллицей (`name` у Kompas, `nameAlt` в примере документации); второе — латинское, если отличается и не кириллица.
- `id` цены — до 1 000 символов (было 200: все строки живого ответа были нечитаемы).
- Страницы цен: адаптер возвращает `pages` из `pager`; поиск по-прежнему читает первую страницу окна — 100 самых дешёвых отелей.
- Валюта запроса цен — доллары США, если направление их даёт (у Kompas — все проверенные: ОАЭ, Казахстан, Узбекистан, Турция, Таиланд, Египет, Вьетнам), иначе выбранная в форме оператора (у Kompas — тенге). Цены предложений от неё не зависят: `price` и `currency` — в валюте тура (ОАЭ — USD, Турция — EUR, Казахстан — USD и KZT вперемешку); от неё зависят `convertedPrice`, по которому SAMO упорядочивает страницу, и `COSTMIN`/`COSTMAX`.
- `hotelAvailability`: пробел — четверть без сведений, решают остальные (`   R` — «под запрос»).
- Перепроверка — как была (суженный запрос, `PARTITION_PRICE=63`, поиск по id, затем по ключам); подтверждено, что находят ключи.

### Замеры

| Метод | Время | Объём |
| --- | --- | --- |
| `SearchTour_TOWNFROMS` | 0,25–0,38 с | 40 городов вылета |
| `SearchTour_STATES` | 0,09–0,25 с; все 40 городов по два одновременно — 1,8 с | 1–40 стран на город |
| `SearchTour_TOWNS`, `SearchTour_MEALS` | 0,1–0,3 с | до 46 курортов, 6 групп питания |
| `SearchTour_HOTELS` | 0,3–3 с (оценка: замер каждого запроса включал ожидание очереди; 40 стран Алматы по два — 8,7 с) | Бишкек: 25–1 074 отеля на страну (Турция — 412 КБ) |
| `SearchTour_CURRENCIES` | 0,1 с; первый запрос процесса — до 5,8 с | 2–4 валюты |
| `SearchTour_CHECKIN`, `SearchTour_NIGHTS` | 0,25–0,8 с | 175 дней |
| `SearchTour_PRICES`, страница | 1,4–4,7 с (неделя, 7 ночей); 30 дней и 3–14 ночей — 5,7 с | 100 цен, около 270 КБ; ОАЭ на неделю — 541 отель на 6 страницах |
| `SearchTour_PRICES`, перепроверка | 0,3–0,7 с | 1–8 строк |

Каталог Kompas: 40 городов вылета, 290 маршрутов «город → страна», 44 страны. Из Бишкека — 14 стран и 4 591 отель (Турция 1 074, Таиланд 967, ОАЭ 615, Египет 318, Мальдивы 312…); из Алматы (больше всех) — 40 стран и 7 750 отелей, 2,9 МБ (по два одновременно — 8,7 с). Полная синхронизация — 1 + 40 + 3 × 290 = 911 запросов; по два одновременно при этих временах — около двух минут, запись — секунды (часть 2: 3 города × 10 стран × 2 000 отелей — 1,6 с). Срок задачи — 3 часа.

Худший поиск при этих временах — 6 запросов по два одновременно, три круга по 4,7 с, и перед ними первый за процесс `SearchTour_CURRENCIES` до 5,8 с: около 20 с из 25 с срока поиска (`SEARCH_DEADLINE_MS`) — укладывается, но запас около 5 с.

Значения по умолчанию не меняются: таймаут 15 с (самый долгий ответ — 5,8 с), два одновременных запроса (лимиты не опубликованы; за 170 запросов ни одного отказа или 429), 32 МиБ (самый большой ответ — 0,55 МБ), 6 запросов на поиск, минута на список отелей, окна по неделе, срок поиска 25 с (худший случай — около 20 с, см. выше).

### Осталось для Crystal Bay

Все вопросы раздела 7 — после того как Crystal Bay добавит IP сервера: `node dist/supplier-probe.js --supplier 2`, затем выборочные запросы, как для Kompas. Сверить в первую очередь: поля названий (правило «кириллица» покрывает обе формы, но не проверено), есть ли USD в `SearchTour_CURRENCIES`, длину `id` и `pager`, группировку без `PARTITION_PRICE`, тексты ошибок и время ответов; положить её образцы рядом (`fixtures/samo/crystalbay/`).
````

Замените содержимое `docs/discovery/02-samo-research.md` целиком на:

````markdown
# 02 — Исследование SAMO Online API и XML Gate

Статус: по официальной документации; API Kompas проверен с сервера 2026-10-08 (справочник `06-samo-api-reference.md`, раздел 8), Crystal Bay — ещё нет.

Источники (прочитаны 2026-10-05):

- https://dokuwiki.samo.ru/doku.php?id=onlinest:api и подстраницы `searchtour:prices`, `searchtour:all`, `errors`, `auth:login`, `claim:documentlist`, `hotels:details`, `payvariant:listforbron`, `tickets:bron`
- https://dokuwiki.samo.ru/doku.php?id=samotour:xml_gate

Не прочитаны подстраницы остальных методов (`Hotels_RESULT`, `HotelStopsale_*`, `Currency_RATES`, `SearchTour_TOWNFROMS` и др.) — их параметры известны только по названию.

## 1. Формат запросов

```
{BASE_URL}/export/default.php?samo_action=api&version=1.0&oauth_token={TOKEN}&type=xml|json&action={ACTION}&...
```

- GET или POST.
- Ответ в XML или JSON (`type`).
- Ошибка: поля `error` (код), `action`, `message`.
- Пагинация описана только для цен: `PRICEPAGE`.
- Rate limits, таймауты и кодировка в документации не описаны (в примерах — UTF-8).

## 2. Аутентификация

- Статический `oauth_token`, создаётся туроператором в САМО-Тур.
- При создании токена оператор может привязать его к IP-адресу и/или домену сайта и задаёт область действия. Соответствующие ошибки: `blacklisted address`, `blacklisted source`, `unknown source`, `forbidden gateway address`, `insufficient scope`.
- `apiKey expired` относится к токенам физических лиц. `Auth_Login` / `Auth_RefreshToken` (с версии 2025.02) требуют B2C-токен партнёра; access-токен живёт 600 с, refresh — около 31 дня (значения из примера). В нашей модели не используется.
- Токен XML Gate — отдельный.

Следствие: запросы к поставщикам должны идти только с backend со статическим исходящим IP.

**Проверено вживую 2026-10-05.** Все три токена (API Kompas, API Crystal Bay, XML Gate Kompas) привязаны к IP: запрос с адреса, которого нет в списке токена, получает `apiKey provided, but invalid, blacklisted address {IP}`. API отвечает HTTP 403 с JSON-телом; XML Gate — HTTP 200 с `<Error>` внутри `<Response>`, то есть ошибку XML Gate нельзя определять по HTTP-коду. Отказ приходит быстро (0,07–0,3 с). Остальные методы не проверены до добавления нашего IP поставщиками.

**2026-10-08.** Kompas добавил IP сервера (23.88.122.57) к API-токену: справочники поиска, `SearchTour_PRICES`, `SearchTour_ALL`, `SearchTour_CURRENCIES`, `SearchTour_CHECKIN`, `SearchTour_NIGHTS` и `Hotels_STATES` с сервера отвечают (HTTP 200, JSON; ответы, замеры и что из них следует — `06-samo-api-reference.md`, раздел 8). С других адресов по-прежнему `blacklisted address`. XML Gate Kompas и токен Crystal Bay с сервера не проверялись.

## 3. Поиск туров

Цепочка зависимых справочников-фильтров: `SearchTour_TOWNFROMS` → `SearchTour_STATES` → `SearchTour_ALL` (допустимые даты, ночи, состав туристов, валюты, типы отелей, питание) → `TOWNS`, `HOTELS`, `STARS`, `MEALS`, `CHECKIN`, `NIGHTS`, `CURRENCIES`, `TOURS`, `PROGRAMS`.

`SearchTour_PRICES`:

- обязательные: `STATEINC`, `TOWNFROMINC`, `CHECKIN_BEG`/`CHECKIN_END` или `CHECKIN_LIST`, `NIGHTS_FROM`/`NIGHTS_TILL` или `NIGHTS_LIST`, `ADULT`, `CHILD`, `AGES` (если есть дети), `CURRENCY`, `PRICEPAGE`;
- фильтры: `TOWNS`, `STARS`, `HOTELS`, `MEALS`, `ROOMS`, `COSTMIN`/`COSTMAX`, `FILTER` (исключить stop-sale), `FREIGHT` (показывать туры без мест на рейсе), `MOMENT_CONFIRM`, `SORT`, `PARTITION_PRICE` (группировка);
- в ответе: `id` предложения, даты, ночи, отель / город / звёзды / номер / размещение / питание с ключами, `price` и `currency`, `convertedPrice`, `hotelAvailability` (Y — есть, N — нет, F — мало, R — под запрос), места на рейсах туда и обратно в `freights`, `bron` (0/1 — можно ли бронировать), `momentConfirm`, `packetType`;
- ошибки 101 / 102 / 105 — слишком широкий диапазон дат или ночей; 2 — цен не найдено;
- двухэтапный поиск `DYN_SEPARATE=1` (с 2024.02) для предложений внешних поставщиков: сначала локальные туры и `searchKey`, затем опрос готовности.

`SearchTour_PRICES_COMPACT` появился в версии 2026.02.

Аналогичные семейства: `SearchHotel_*`, `SearchExcursion_*`, `SearchWohotel_*`, `SearchCrosstour_*`.

## 4. Контент и вспомогательные данные

- `Hotels_RESULT`, `Hotels_DETAILS` (описание, адрес, координаты, атрибуты по группам, номера, фото), `Hotels_PHOTOS`.
- `HotelStopsale_*` — остановки продаж.
- `FreightMonitor_*` — рейсы и места.
- `Currency_CURRENCIES`, `Currency_RATES`, `Currency_TodayRates`.
- `Claim_DocumentList/Get/Download` (с 2025.09) — документы по номеру заявки; идентификатор документа живёт 120 с.

## 5. Жизненный цикл брони — что есть и чего нет

| Этап | В документации | Комментарий |
|---|---|---|
| Search | Есть | `SearchTour_PRICES` |
| Select | Есть косвенно | `id` предложения из выдачи |
| Price check | **Отдельного метода нет** | повторный `SearchTour_PRICES` с теми же параметрами |
| Create booking (пакетный тур) | **Нет** | есть только `Tickets_BRON` (туры «только авиабилеты»), `Services_Bron`, `Insures_Bron` |
| Confirm | **Нет** | |
| Status | **Нет** | нет метода списка или статуса заявок |
| Cancel | **Нет** | |
| Refund | **Нет** | |
| Documents | Есть | `Claim_Document*`, с 2025.09 |
| Payments | Есть, но не для нас | интеграции оператора с конкретными банками |

Вывод: по опубликованной документации полностью автоматизировать бронирование пакетного тура через этот API нельзя. Есть ли такая возможность у конкретного оператора вне документации — вопрос к поставщикам.

## 6. XML Gate

```
{BASE_URL}/export/default.php?samo_action=reference&oauth_token={XMLGATE_TOKEN}&type={TYPE}&...
```

- Назначение — выгрузка справочников и пакетных цен во внешние системы.
- Справочники: `state`, `region`, `town`, `star`, `hotel`, `hotelattributes`, `room`, `htplace`, `meal`, `class`, `port`, `freight`, `servtype`, `service`, `insure`, `visapr`, `currency`, `tour`, `spog`, `frblock`, `stopsale`, `freighttime`, `partner`.
- Инкрементальная синхронизация: `laststamp` (свой на каждый тип) и `delstamp` (общий для удалений), стартовое значение через `type=currentstamp`; до 1000 записей за запрос (500 изменённых + 500 удалённых); удалённые помечены `status="D"`.
- Цены: `type=townstate` → `type=spolist` → `type=price` c `data=0` (даты и ночи), `data=1` (цены пакетов), `data=2` (состав пакета).
- Рекомендованная документацией частота: справочники — раз в сутки; `spog`, `stopsale` — раз в час; `frblock` (места на рейсах) — раз в 10 минут.
- Цены верны только на момент запроса.

Токен XML Gate выдан только Kompas. В v1 XML Gate не используется: каталог синхронизируется методами основного API, одинаково для обоих поставщиков.

## 7. Capability-таблица

Документация общая; фактический набор методов зависит от версии инсталляции оператора и области действия токена. Kompas — по проверке 2026-10-08 (вызывались только читающие методы); Crystal Bay — после того как она добавит IP сервера.

| Capability | Документация SAMO | Kompas | Crystal Bay |
|---|---|---|---|
| Destinations / Countries | `SearchTour_STATES` | работает: 44 страны, из Бишкека — 14 | не проверено |
| Departure cities | `SearchTour_TOWNFROMS` | работает: 40 городов, есть Бишкек и Ош | не проверено |
| Resorts | `SearchTour_TOWNS` | работает | не проверено |
| Hotels | `SearchTour_HOTELS`, `Hotels_*` | `SearchTour_HOTELS` работает (до 1 418 отелей на страну); `Hotels_*`: в `Hotels_STATES` 5 стран, не наших — описаний нет | не проверено |
| Room types | в выдаче цен, `Hotels_DETAILS` | в выдаче цен (`room`, `roomKey`) | не проверено |
| Tours | `SearchTour_TOURS` | есть в `SearchTour_ALL` (не используется) | не проверено |
| Prices / Search | `SearchTour_PRICES` | работает: 100 цен на страницу, `pager`, 1,4–5,7 с | не проверено |
| Availability | поля выдачи, `HotelStopsale_*`, `FreightMonitor_*` | поля выдачи (`hotelAvailability`, `freights`, `stopSale`); `HotelStopsale_*`, `FreightMonitor_*` не вызывались | не проверено |
| Price check | нет отдельного метода | суженный `SearchTour_PRICES`: предложение находится по ключам (id меняется) | — |
| Booking | нет для пакетных туров | — | — |
| Cancellation | нет | — | — |
| Booking status | нет | — | — |
| Documents | `Claim_Document*` (2025.09+) | не проверено (методы заявок не вызываются) | не проверено |
| Payments | банковские интеграции оператора | не применимо | не применимо |
| XML Gate | есть | токен выдан, не проверялся (в v1 не используется) | токен не выдан |

## 8. Вопросы поставщикам

1. Есть ли ограничения на частоту запросов и количество параллельных запросов?
2. Привязан ли токен к IP-адресу или домену? Как добавить IP нашего сервера?
3. Какая версия САМО-Тур / онлайн-бронирования установлена?
4. Доступно ли бронирование пакетного тура через API (создание заявки, статус, аннуляция)? Если да — где документация.
5. Что означает «тестовый доступ»: отдельный стенд или тестовые заявки на боевом с аннуляцией? Какие правила?
6. Откуда брать условия аннуляции и штрафы по туру?
7. Разрешено ли кешировать цены и на какой срок?
8. Crystal Bay: можно ли получить токен XML Gate?
9. Разрешено ли использовать описания и фотографии отелей на нашем сайте?

## 9. Что кешировать (предварительно, до замеров)

| Класс | Данные | Источник истины | Подход |
|---|---|---|---|
| Статические | страны, города, курорты, отели, описания, фото, питание, типы номеров | поставщик (XML Gate или `Hotels_*`) | синхронизация раз в сутки, хранение у нас |
| Полустатические | допустимые даты и ночи, списки туров, курсы валют | поставщик | короткий кеш (часы) |
| Динамические | цена, наличие номеров и мест, stop-sale | поставщик, real-time | не источник истины у нас; выдачу поиска можно держать минуты, перед заявкой — обязательная перепроверка |

Конкретные TTL фиксируются после замеров времени ответа и ответов поставщиков на вопрос 7.
````

Текст ниже — README `main` d6cc04b (с разделом «Ошибки» части 6) с изменениями этой части (основа проверена в шаге 1 задачи 1).

Замените содержимое `README.md` целиком на:

```markdown
# amin

Платформа продажи туров через WhatsApp и Instagram: AI-ассистент подбирает туры у поставщиков и оформляет заявку, менеджеры работают в админке.

- Что и зачем строим: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`
- Требования и журнал решений: `docs/discovery/01-requirements.md`
- Планы реализации: `docs/superpowers/plans/`

## Что нужно на компьютере

- [pnpm](https://pnpm.io) 10.34.3.
- Docker Desktop — для локальной базы PostgreSQL.
- Версию Node.js для проекта подбирать не нужно: при `pnpm install` pnpm сам скачивает Node.js 24.21.0, закреплённый в `package.json`, и запускает им все команды проекта. Системный Node.js может быть другой версии.

## Команды

Все команды запускаются из корня репозитория.

| Команда             | Что делает                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm install`      | Ставит зависимости                                                                                 |
| `pnpm db:up`        | Запускает PostgreSQL для разработки в Docker (порт 55432, только локально)                         |
| `pnpm db:down`      | Останавливает её (данные остаются в томе Docker)                                                   |
| `pnpm db:migrate`   | Собирает backend и применяет миграции к базе из `DATABASE_URL` (из окружения или `.env`)           |
| `pnpm db:generate`  | Создаёт файл миграции по изменениям в `apps/api/src/db/schema.ts`                                  |
| `pnpm dev`          | Запускает backend (web и worker) и админку (Vite, http://127.0.0.1:5173) с пересборкой при правках |
| `pnpm e2e`          | Проверка админки в браузере (Chrome) против запущенного сервера — см. раздел «Админка»             |
| `pnpm create-admin` | Создаёт администратора: `pnpm create-admin --email <почта> --name <имя>`, пароль печатает один раз |
| `pnpm check`        | Все проверки подряд: типы, линтер, форматирование, тесты, сборка                                   |
| `pnpm typecheck`    | Проверка типов                                                                                     |
| `pnpm lint`         | ESLint                                                                                             |
| `pnpm format`       | Форматирует код Prettier                                                                           |
| `pnpm format:check` | Проверяет форматирование, ничего не меняя                                                          |
| `pnpm test`         | Все тесты                                                                                          |
| `pnpm build`        | Сборка в `dist/`                                                                                   |

Перед каждым коммитом `pnpm check` должен проходить.

## Структура

| Папка                | Что в ней                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `apps/api`           | Backend на NestJS. Один код, два процесса: web (HTTP API) и worker (фоновые задачи)         |
| `apps/admin`         | Админка: React, Mantine, React Router, TanStack Query; тексты на русском в `src/i18n/ru.ts` |
| `packages/contracts` | Схемы и типы запросов и ответов API, общие для backend и админки                            |
| `deploy`             | Сервер: Compose, Caddy (`caddy/`), скрипт выкладки, скрипт первичной настройки              |
| `scripts`            | `e2e-smoke.sh` — собранный сервер в настоящем браузере (так же его запускает CI)            |
| `.github/workflows`  | CI на каждый push, выкладка после CI на `main`                                              |
| `docs`               | Спецификация, исследования, планы                                                           |

## База данных

- Локальный PostgreSQL 18.6 описан в `compose.dev.yaml`: пользователь, пароль и база — `amin`, порт `127.0.0.1:55432`. Перед `pnpm dev` и `pnpm test` база должна быть запущена: `pnpm db:up`. Проект Compose называется `amin` независимо от папки, поэтому все копии репозитория и рабочие копии git используют один и тот же сервер.
- Адрес базы приложение берёт из `DATABASE_URL` — переменная обязательна, значения по умолчанию нет. Для разработки скопируйте `.env.example` в `.env`: там указан адрес локальной базы.
- Интеграционные тесты создают на каждый прогон отдельную базу `amin_test_…` на том же сервере, применяют к ней миграции и удаляют её после прогона; адрес сервера для этого — `TEST_DATABASE_ADMIN_URL` (по умолчанию локальная база).
- Схема описана в `apps/api/src/db/schema.ts` (Drizzle); миграции лежат в `apps/api/drizzle/` и применяются скриптом `apps/api/dist/migrate.js` под блокировкой, поэтому его можно запускать с любого числа процессов и при каждом деплое. `pnpm dev` применяет миграции при старте; если миграция упала, `pnpm dev` печатает ошибку мигратора и завершается целиком: web и worker не запускаются, а успевший стартовать Vite останавливается вместе с ним — устраните причину (обычно база не запущена или случай с журналом и отметкой времени, описанный ниже) и запустите заново. Порядок изменения схемы: правка `schema.ts` → `pnpm db:generate --name <что_изменилось>` → проверка SQL в новом файле → `pnpm db:migrate`. Триггеры и другое, чего Drizzle не описывает, добавляются файлом `pnpm db:generate --custom --name <имя>`. Все копии репозитория делят одну базу `amin`; если ветки расходятся по миграциям, задайте ветке свою базу через `DATABASE_URL` в `.env` и сначала создайте её на сервере (например, `docker exec amin-db-1 psql -U amin -d postgres -c 'CREATE DATABASE amin_<ветка>'`), иначе `pnpm dev` остановится на миграциях с ошибкой `3D000`. Почему ветке нужна своя база: мигратор применяет файлы по отметке времени в журнале — файл старше последней применённой миграции он молча пропустит, а более новый с теми же таблицами упадёт с `42P07`.
- Из кода база доступна через `DatabaseModule`: `@InjectDb() db: Db` — типизированный Drizzle; пул подключений — `DATABASE_POOL`. Транзакции — только через `withTransaction(pool, async (tx) => …)` из `apps/api/src/db/client.ts` (не `db.transaction()`: в drizzle-orm 0.45 соединение с неудавшимся `BEGIN` не возвращается в пул). Пул закрывается в `onApplicationShutdown`, после ответа на текущие запросы. Ошибки базы различаются по коду через `findPgError` и `isUniqueViolation` из `apps/api/src/db/errors.ts`.

## Вход и сессии

- Учётные записи менеджеров лежат в таблице `managers`; роли — `manager` и `admin`. Первого администратора создаёт команда `pnpm create-admin --email <почта> --name <имя>`: пароль генерируется, печатается один раз и при первом входе его обязательно нужно заменить (`must_change_password`). Пока пароль не заменён, доступны только `GET /api/auth/me`, `POST /api/auth/password` и `POST /api/auth/logout`; остальные маршруты отвечают 403 `PASSWORD_CHANGE_REQUIRED`.
- Пароли хранятся как scrypt (N=2^16, r=8, p=2) в виде `scrypt$N$r$p$соль$ключ`: параметры записаны в самом хеше, поэтому их можно поднять без сброса паролей. Единственное правило для пароля — длина от 12 до 128 символов.
- `POST /api/auth/login` (`{ email, password }`) открывает сессию: в ответе — менеджер, в cookie `amin_session` (HttpOnly, Secure, SameSite=Lax; без Secure только в режиме разработки) — случайный токен, в базе (`manager_sessions`) — его SHA-256. Сессия живёт 14 дней с момента последнего использования и не дольше 90 дней с момента входа; продление записывается не чаще раза в 10 минут. `POST /api/auth/logout` завершает сессию, смена пароля завершает все остальные сессии менеджера, деактивация (`active = false`) делает все его сессии недействительными сразу.
- Неверная почта, неверный пароль и деактивированная учётная запись дают один и тот же ответ 401 `INVALID_CREDENTIALS` за одно и то же время (для неизвестной почты пароль сверяется с подставным хешем). После 5 неудач на одну почту или 20 с одного адреса за 15 минут вход отвечает 429 `TOO_MANY_ATTEMPTS` с `Retry-After`; попытки хранятся в таблице `login_attempts` (чистит задача части 4). Неверный текущий пароль в `POST /api/auth/password` считается такой же неудачей, поэтому через украденную сессию пароль не подобрать; этот маршрут отвечает 429 `TOO_MANY_ATTEMPTS`, 403 `INVALID_CURRENT_PASSWORD` или 400 `PASSWORD_UNCHANGED` (новый пароль совпал с текущим).
- Все маршруты, кроме помеченных `@Public()` (проверки состояния, вход), требуют сессию и отвечают 401 без неё; `@Roles('admin')` ограничивает маршрут ролью (403 `FORBIDDEN`); обработчик получает менеджера и сессию через `@CurrentAuth()`. Запрос, меняющий данные (POST, PUT, PATCH, DELETE), чей заголовок `Origin` указывает не на этот сайт (другая схема, хост или порт — сравнивается с тем, что видит Fastify за доверенным прокси), отклоняется с 403 `CROSS_SITE_REQUEST` ещё до проверки сессии; запросы без `Origin` (не из браузера) проходят.
- В журнал пишутся только исходы: `manager signed in`, `sign-in refused` (с причиной `locked` или `invalid_credentials`), `manager signed out`, `password changed` (с числом отозванных сессий) и `password change refused` (с причиной) — всё с идентификатором менеджера; ни почта, ни пароль, ни cookie туда не попадают.

## Менеджеры

- Учётными записями управляет администратор в разделе «Менеджеры» админки (пункт меню виден только роли `admin`, остальным страница отвечает «Нет доступа»). API — только для `admin`, остальным 403 `FORBIDDEN`: `GET /api/managers` (все учётные записи: сначала работающие, затем по имени; постраничной выдачи нет — команда маленькая), `POST /api/managers` (`{ email, name, role }` → учётная запись и `temporaryPassword`), `PATCH /api/managers/:id` (любые из `name`, `role`, `active`), `POST /api/managers/:id/password-reset` (→ `temporaryPassword`).
- Пароль при создании и при сбросе генерирует сервер; он есть только в этом ответе (админка показывает его один раз и не даёт закрыть окно с ним иначе как кнопкой «Готово»), в базе — только хеш, и при первом входе менеджер обязан заменить его своим. Сброс пароля и отключение учётной записи завершают все сессии менеджера сразу; новая роль действует со следующего запроса менеджера; включение тоже завершает сессии, поэтому вход, совпавший по времени с отключением, не оживает после включения. Смена пароля самим менеджером, начатая до сброса, сброс не отменяет: новый пароль записывается, только если хеш в базе всё ещё тот, с которым сверяли текущий.
- Правила: действует только работающий администратор, и это проверяется заново внутри транзакции под общей блокировкой (`pg_advisory_xact_lock`, `underAdminAccessLock` в `apps/api/src/managers/manager-accounts.service.ts`; ей же пользуются изменения разделов «Настройки» и «Поставщики»), а не только при входе запроса: администратор, которого только что понизили или отключили, не завершит уже отправленный запрос (403 `FORBIDDEN`). Свою роль изменить и себя отключить нельзя (403 `CANNOT_CHANGE_OWN_ACCESS`; id сравниваются без учёта регистра), свой пароль меняется в «Сменить пароль», а не сбросом (403 `CANNOT_RESET_OWN_PASSWORD`). Вместе эти правила гарантируют, что работающий администратор есть всегда: действует только он сам, а себя он понизить не может; два администратора, одновременно понижающие друг друга, выполняются по очереди, и второй получает отказ. Почта уникальна без учёта регистра (409 `MANAGER_EMAIL_TAKEN`), неизвестный id — 404 `MANAGER_NOT_FOUND`, id не в формате UUID — 400.
- В журнал пишутся `manager created`, `manager updated` (с перечнем изменённых полей и числом завершённых сессий), `manager password reset` и отказы `manager change refused` (с действием и причиной) — с идентификаторами администратора (`actorId`) и учётной записи (`managerId`); ни почта, ни пароль туда не попадают.

## Очередь задач

- Очередь — [pg-boss](https://pgboss.io) 12 в той же базе, схема `pgboss`. Схему ставит миграция `0003_pgboss.sql` — вывод `getConstructionPlans('pgboss')` без собственной обёртки `BEGIN … COMMIT` (её `COMMIT` завершил бы транзакцию мигратора на середине); файл создаёт `pgbossInstallSql()` из `apps/api/src/queue/pgboss-sql.ts`, руками он не правится, тест сверяет их. Очереди из реестра `apps/api/src/queue/queues.ts` создаёт и обновляет шаг миграции `dist/migrate.js` (`pnpm db:migrate`, `pnpm dev`): ни один процесс не зависит от того, какой стартовал первым. При обновлении pg-boss нужна новая custom-миграция из `getMigrationPlans()`, пропущенная через ту же `withoutTransaction()`, и новое значение `PGBOSS_SCHEMA_VERSION` — иначе worker не стартует.
- Обработчик, который бросает `TerminalJobError` (`apps/api/src/queue/terminal-job-error.ts`), проваливает задачу сразу, без оставшихся повторов, и отправляет её в `dead-letter` (`work()` с `perJobResults`).
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; в админке — раздел «Ошибки», вкладка «Задачи»: вернуть в работу — `redrive` — или удалить). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут, сессии — истёкшие, старше 90 дней или деактивированных менеджеров — поиски старше 30 дней вместе с их предложениями (раздел «Поиск») и сбои запросов к поставщикам старше 30 дней (раздел «Ошибки»).
- Задача `catalog.sync` обновляет каталог одного поставщика (раздел «Каталог поставщиков»); `catalog.sync-all` раз в сутки (22:00 UTC — 04:00 в Бишкеке) ставит её каждому включённому и настроенному поставщику.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Поставщики

- Записи поставщиков — в таблице `suppliers`; их создают миграции (`0005_suppliers_seed.sql`: `kompas` — Kompas, `crystalbay` — Crystal Bay), админка поставщиков не создаёт. Адреса и токена в базе нет: поставщик с номером `N` (колонка `env_index`) берёт их из переменных `SUPPLIER_<N>_BASE_URL` и `SUPPLIER_<N>_API_TOKEN`. Заданы обе — поставщик настроен; обе не заданы или пусты — не настроен, запросов к нему нет. Адрес — `https://` (`http://` только для `localhost`, `127.0.0.1`, `[::1]` — например `http://[::1]:8080`: токен идёт в строке запроса). Одна переменная без другой, адрес не https или с логином, строкой запроса, якорем, адрес, оканчивающийся на `/export/default.php` (его добавляет клиент: нужен адрес установки), токен с пробелом — процесс не стартует и называет переменную, не печатая значения; если в старом `.env` остался адрес с пустым токеном, закомментируйте адрес. Токен, в котором есть что-то кроме букв, цифр, `-`, `_` и `.`, пишите в одинарных кавычках (`SUPPLIER_1_API_TOKEN='a$b&c'`): `deploy.sh` исполняет `/opt/amin/.env` как bash, а Compose подставляет `$` в значениях. Токен с одинарной кавычкой `'` так не записать (Compose и bash читают её по-разному) — такой токен не поддерживается, попросите у поставщика другой. При `pnpm dev` с заданными переменными процессы держат настоящие токены в памяти. `SUPPLIER_<N>_XMLGATE_TOKEN` не читается: XML Gate не используется. На сервере переменные `SUPPLIER_1_*` и `SUPPLIER_2_*` из `/opt/amin/.env` получают web и worker (и их пробный запуск при выкладке), шаг миграций — нет. Переменные номера, на который не ссылается ни один поставщик, ничем не используются — раздел «Поставщики» их называет.
- `SuppliersService` (в web и в worker): поставщики с состоянием (`configured` — переменные заданы, `enabled` — включён администратором), поиск по id и коду, адаптер настроенного поставщика (`adapterFor`; один на поставщика и процесс). Адаптер SAMO (`apps/api/src/suppliers/samo/`) умеет справочники: `listDepartures()` (`SearchTour_TOWNFROMS`), `listCountries(город)` (`SearchTour_STATES`), `listResorts`, `listMeals`, `listHotels` (город, страна; `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS` — SAMO отдаёт их только для пары город вылета и страна); название — то из `name` и `nameAlt`, что написано кириллицей (у Kompas это `name`, в примере документации — `nameAlt`), второе сохраняется как латинское, если оно другое (у отелей и питания Kompas оба одинаковые — латинского нет); «ничего не найдено» (`no_results`) — пустой список; курорты, питание и отели приходят с числом пропущенных строк. Поиск цен (`searchOffers`) и перепроверку предложения (`recheckOffer`) адаптер делает методом `SearchTour_PRICES` (раздел «Поиск»), описание отеля добавит часть, где впервые показывается карточка отеля. О каждом неудачном запросе, который ушёл к поставщику, транспорт сообщает журналу сбоев (`SamoTransportOptions.onFailure` → `SupplierErrorLog`, раздел «Ошибки»), кроме отменённого вызывающим и `busy` (время вышло в нашей очереди за свободным местом); ответ, который адаптер не смог прочитать (`unknown` после удачного запроса), журналу передаёт `SuppliersService`.
- Запрос к поставщику — GET `{адрес}/export/default.php?samo_action=api&version=1.0&oauth_token=…&type=json&action=…`: таймаут (ожидание своей очереди входит в него), предел размера ответа и предел одновременных запросов к поставщику в процессе (остальные ждут по порядку) берутся из раздела «Настройки», группа «Поиск» (по умолчанию 15 с, 32 МиБ и два запроса); перенаправления не выполняются. Пределы транспорт спрашивает в начале каждого запроса (`SamoTransportOptions.limits`; `SuppliersService` отдаёт их из настроек), поэтому изменённая настройка действует на запросы, начатые не раньше чем через минуту после неё (раздел «Настройки»); чтение пределов в таймаут запроса не входит — оно ограничено таймаутами базы (до 25 с, и только до первого удачного чтения настроек или после минуты простоя процесса), а отмена вызывающим прерывает и его; меньший предел одновременных запросов не прерывает идущие, а ждущие запросы сохраняют очередь (`ConcurrencyLimit.setMax`). Ответ проверяется схемой: обязательны только используемые поля. Любой сбой, кроме отмены вызывающим (тогда вызов отклоняется причиной его сигнала), — `SupplierError` с кодом из общего набора спецификации (`auth`, `timeout`, `bad_request`, `narrow_range`, `no_results`, `unavailable`, `unknown`), номером ошибки SAMO и HTTP-статусом, если они есть, и коротким пояснением без токена; адреса запроса, тела ответа и исходной ошибки в нём нет. В журнале — одна строка на запрос (`supplier request` уровнем debug, `supplier request failed` уровнем warn, `supplier request cancelled` уровнем debug, когда вызывающий отменил запрос): поставщик, метод, имена параметров (без значений), время и исход.
- Раздел «Поставщики» админки (пункт меню только у `admin`): каждый поставщик — настроен ли (без адреса и токена: только есть ли переменные), включён ли, комиссия, состояние каталога и задача его обновления. Состояние: «Работает» (последняя синхронизация успешна), «Не работает» (поставщик нас не пускает — `auth`: не принят токен или IP сервера; спецификация, раздел 11), «Сбой обновления» (другой сбой), «Каталог не загружен»; ниже по-русски — исход последней попытки и её время, время последней успешной, что она увидела, сколько строк пропустила и что удержала от отключения, а при сбое — исходный текст ошибки («Подробности»). Задача в очереди: «В очереди», «Обновляется» или «Попытка не удалась, следующая — <время>»; пока она есть, список обновляется сам раз в 10 с. Кнопки: «Обновить каталог» (у ненастроенного недоступна), «Отключить» / «Включить», «Изменить комиссию» (0–100 %, не больше двух знаков после запятой; пустое поле — не задана). Комиссия пока только хранится: применять её будут заявки (этап 4).
- API раздела — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии: `GET /api/suppliers` (поставщики в порядке номеров и `unusedEnvIndexes` — номера `N`, у которых заданы `SUPPLIER_<N>_*`, но нет поставщика), `PATCH /api/suppliers/:id` (любые из `enabled`, `commissionPercent` — число или `null`; под общей блокировкой изменений администратора с повторной проверкой, что он ещё администратор; в журнале `supplier updated` с новыми значениями или `supplier change refused`), `POST /api/suppliers/:id/sync` (→ `queued` и поставщик: `true` — задача поставлена; `false` — задача уже есть, и `catalog.job` говорит, ждёт ли она worker, идёт или ждёт повтора и до какого времени; выключенного поставщика обновить можно, ненастроенного — нет: 409 `SUPPLIER_NOT_CONFIGURED`; в журнале `catalog sync requested`). Нет поставщика — 404 `SUPPLIER_NOT_FOUND`, id не UUID — 400. Ни адрес, ни токен в ответы не попадают.
- Тесты запросов ходят к тестовому серверу SAMO (`apps/api/test/support/fake-samo-server.ts`): он отвечает образцами из `apps/api/test/fixtures/samo/` (производными от примеров документации), из `apps/api/test/fixtures/samo/kompas/` (сокращённые живые ответы Kompas 2026-10-08, без токена и адреса; README папки говорит, какой образец откуда) или ответом, который задал тест. Живые API поставщиков тесты не вызывают.
- **Проверка поставщика** (`apps/api/src/suppliers/supplier-probe.ts`): `node dist/supplier-probe.js --supplier <N>` один раз вызывает каждый читающий метод, которым пользуется приложение (города вылета, страны, курорты, питание, отели, валюты, страница цен и вторая, если она есть, перепроверка первого предложения — около десяти запросов; ни бронирований, ни заявок), тем же транспортом и адаптером, и печатает отчёт JSON: по каждому запросу — время, исход, число строк, поля строк и типы их значений, `pager`; по каждому шагу — что прочитал адаптер (строки, пропущенные строки и где, страницы, продаваемые предложения, итог перепроверки). Значений из ответов в отчёте нет, текст ошибки — без токена и адреса, поэтому отчёт можно пересылать. Город вылета по умолчанию — Бишкек, страна — первая из его стран, даты — неделя через две недели, 7 ночей, двое взрослых (`--departure <id> --country <id> --from <дата> --days <N> --nights <N>`). Код выхода 0 — ни один шаг не упал («ничего не найдено» — не сбой), 1 — шаг упал или поставщик не настроен, 2 — неверные аргументы. Пределы транспорта — значения по умолчанию раздела «Настройки»; базу команда не трогает. На сервере: `cd /opt/amin && sudo -u deploy docker compose run --rm --no-deps -T web node dist/supplier-probe.js --supplier 1`.

## Каталог поставщиков

- У каждого поставщика свой каталог: `supplier_departures` (города вылета), `supplier_countries`, `supplier_routes` (какие страны продаются из какого города), `supplier_resorts`, `supplier_meals` (группы питания — их id принимает фильтр поиска), `supplier_hotels` (курорт, категория как у поставщика и её id, группы категорий для фильтра звёзд, координаты). Ключ строки — поставщик и id у поставщика (`external_id`). `name` — русское название, если поставщик его даёт, `latin_name` — латинское. Строки не удаляются: то, чего поставщик больше не отдаёт, получает `active = false` после первой полной синхронизации без него и включается обратно, если появится снова.
- Синхронизация (`CatalogSync`, worker): города вылета → страны каждого города → по каждой стране курорты, питание и отели всех городов, откуда она продаётся. Одновременно — не больше запросов к поставщику, чем разрешает настройка «Одновременных запросов к поставщику» (по умолчанию два; читается в начале синхронизации); в памяти — ответы одной страны (одинаковые курорты и отели разных городов пишутся один раз); запись — пачками по 1000 строк, меняются только строки, данные которых изменились (повтор неизменного каталога ничего не пишет). Неактивными строки становятся только в конце полностью успешной синхронизации; сбой посередине оставляет прежний каталог рабочим. Слишком резкое сокращение откладывается на одну синхронизацию: если страна, которую поставщик ещё продаёт, теряет больше чем max(20, 30 % активных) своих курортов или отелей, они остаются активными; если город вылета, который поставщик ещё отдаёт, теряет больше половины своих маршрутов (например, пустой ответ `SearchTour_STATES` для одного города), маршруты остаются активными, а с ними и страны, которые продаются только из этого города, с их курортами и отелями (активный маршрут никогда не ведёт в неактивную страну); если городов вылета или стран стало меньше половины прежнего или группы питания пропали совсем, активным остаётся весь каталог (частичная потеря питания принимается сразу: групп мало). Следующая синхронизация, увидевшая то же самое, принимает это как настоящее. Синхронизация, удержавшая весь каталог, всё равно записывает, какие города и страны сами потеряли слишком много: следующая принимает только их, а резкое сокращение другого города или страны, впервые замеченное ею, удерживает один раз. Ответ без единого города вылета считается сбоем (повторяется): каталог не стирается. Города вылета и страны читаются строго (плохая строка — сбой); курорты, питание и отели — построчно: строка без нужного поля пропускается и считается (в журнале — `catalog rows skipped` с путями полей, без значений), больше 1 % строк ответа (не меньше одной, не больше 50) — сбой `unknown`. Неверный формат необязательного поля (категория, координаты, группы категорий) читается как отсутствие поля. Отель или курорт, который поставщик показывает под двумя странами, остаётся под первой.
- Состояние — в `suppliers`: `last_sync_at` (время последней успешной), `last_sync_attempt_at`, `last_sync_outcome` (`ok`, код ошибки поставщика, `internal` — сбой у нас, `interrupted` — задачу остановили), `last_sync_error` (короткий текст без токена и адреса; при `ok` — что удержано от отключения), `last_sync_counts` (сколько чего увидела последняя успешная, сколько строк пропущено и что удержано). Колонки синхронизации не двигают `updated_at` поставщика: он меняется только от его собственных полей.
- Очередь: одна задача на поставщика в очереди или в работе (`exclusive` с id поставщика как `singletonKey`); повторная просьба, пока она есть, получает `null` от `CatalogJobs.requestSync(id)` (его вызывает кнопка «Обновить каталог» раздела «Поставщики»); где задача сейчас — `CatalogJobs.pendingSync(id)` (по `QueueService.findPending`). Задача живёт до трёх часов (`expireInSeconds`) и подтверждает работу каждые 30 с (`heartbeatSeconds: 60`): задачу убитого worker супервизор проваливает через минуту-две без пульса, и она уходит в обычный повтор (через 5–10 минут) вместо того, чтобы держать поставщика часами; до повтора место поставщика в очереди занято. `timeout`, `unavailable`, проходящие сбои у нас (`internal`: база перезапускается, соединение потеряно или не дождалось ответа) и пустой список городов повторяются (три раза, через 5–10, 10–20, 20–40 минут); `auth`, `bad_request`, `unknown`, `narrow_range`, `no_results` и устойчивые сбои у нас (`internal`: ошибка PostgreSQL классов SQLSTATE 21, 22, 23, 42 — нарушение ограничения, неверные данные, схема — где угодно в цепочке `cause`, или `TypeError` в нашем коде) — нет: задача сразу уходит в `dead-letter` (строка `job failed` уровнем error с `terminal: true`), ошибка записана у поставщика, вернуть задачу после исправления — `redrive`. Поставщик с токеном, но без разрешённого IP, даёт раз в сутки одну задачу в `dead-letter` (`auth`, строка `job failed` уровня error); до разрешения IP его можно отключить в разделе «Поставщики». Запросы ждут ответа столько, сколько разрешает настройка «Время на запрос к поставщику» (по умолчанию 15 с); справочник отелей страны — не меньше 60 с (больше, если настройка больше). Выключенный администратором поставщик по расписанию не обновляется, по просьбе — да; ненастроенный пропускается.

## Поиск

- Запрос в общей модели (`packages/contracts/src/search.ts`, `SearchQuerySchema`): город вылета и страна по названию, необязательные курорты и группы питания по названию, даты вылета диапазоном (не больше 31 дня, первая — не раньше сегодняшнего дня в Бишкеке и не дальше 18 месяцев), ночи диапазоном (1–30), взрослые (1–9), возрасты детей (до трёх, 0–17), звёзды (1–5) и бюджет (в сомах или в валюте, у которой может быть курс). Названия сравниваются без учёта регистра, лишних пробелов и `ё`, по-русски и латиницей.
- `SearchService` (`apps/api/src/search/`): названия переводятся в id каждого поставщика по его каталогу (только активные строки); поставщики — включённые и настроенные, у которых есть маршрут «город вылета → страна» (`supplier_routes`). Название, которого не знает ни один такой поставщик (город, страна среди стран этого города, курорт, питание), — ответ `kind: 'unknown'` с подходящими вариантами, поставщики не спрашиваются. Если искать не у кого (ни одного включённого и настроенного поставщика) или в их каталогах ещё нет ни одного города вылета, ответ — `kind: 'unavailable'` (`no_suppliers`, `no_catalog`): это техническое состояние, а не «такого города нет». Поставщик без запрошенных курортов или питания не спрашивается (`not_searched`). Звёзды переводятся в группы категорий `STARS` по отелям каталога; предложения потом всё равно проверяются по звёздам.
- Даты делятся на окна (по неделе, пока позволяет настройка «Запросов к поставщикам на один поиск» и пока окон у поставщика не больше, чем его одновременных запросов — ожидание места входит в таймаут запроса; иначе окна длиннее); поставщик, которому не хватило запросов, не спрашивается, и результат неполный. Все окна всех поставщиков спрашиваются сразу — каждый запрос со своим таймаутом и в пределах одновременных запросов поставщика; поставщиков ждут не дольше 25 с (`SEARCH_DEADLINE_MS`), запрос, не успевший к этому сроку, считается `timeout`. Запрос, которому пришлось ждать места (его занимали наши же запросы — например, другого поиска в то же время) и у которого кончилось время, — тоже `timeout`, но с пометкой `busy`: поставщику не досталось всё время, это наша очередь, а не его сбой; в журнале — строка `outcome: 'busy'`, у поставщика в результате — `busy: true` («занято нашими запросами», а не «не ответил»), если других сбоев у него не было. Ответ «диапазон слишком широк» (`narrow_range`, SAMO 101, 102, 105) — один повтор с первой половиной дат и ночей, если в пределе запросов осталось место (`narrowed: true`); часть диапазона при этом не искалась, поэтому поставщик `partial` и результат неполный. Остальные ошибки — поставщик (или его окно) пропускается, результат помечается `partial`; «ничего не найдено» (`no_results`) — не ошибка. Читается только первая страница каждого запроса — у Kompas это 100 самых дешёвых отелей окна; сколько страниц всего, адаптер знает (`pages` из `pager` ответа), но поиск дальше первой не идёт: самые дешёвые уже в ней.
- Предложения: цена поставщика в его валюте и справочно в сомах по курсу из настроек (курс сохраняется в предложении; у валюты без курса цены в сомах нет, предложение остаётся, в журнале — `no som rate for a currency of the offers …`); без мест в отеле или на рейсе туда или обратно и со stop-sale отбрасываются, как и предложения не тех звёзд и дороже бюджета; сортировка — по цене в сомах, предложения без неё — после, по валюте и цене. Поиск и все его предложения пишутся одной транзакцией, пачками по 1000 строк (`searches`: запрос, хеш запроса, `partial`, состояние поставщиков, время; `offers`: снимок предложения, параметры для перепроверки, место в выдаче); предложения не меняются. Полный (не `partial`) результат того же запроса используется повторно в течение настройки «Срок кеша поиска» (по умолчанию 5 минут; 0 — без кеша); в журнале — `search done`.
- Адаптер SAMO: валюта запроса — из `SearchTour_CURRENCIES` (доллары США, если направление их даёт, иначе выбранная в форме оператора; от неё зависят не цены предложений — они в валюте тура, — а `convertedPrice`, по которому SAMO упорядочивает страницу, и `COSTMIN`/`COSTMAX`; адаптер помнит её сутки, одновременные окна делят один запрос; этот запрос — раз в сутки на направление — в предел запросов на поиск не входит), цены — `SearchTour_PRICES` с самой низкой ценой отеля (`PARTITION_PRICE=32`), по возрастанию цены (`SORT=ASC`), с явными флагами (`FREIGHT=1`, `FILTER=1`, остальные 0). Ответ разбирается по строкам: строка без нужного поля пропускается, слишком много таких строк — `unknown`. 2 000 цен (около 5 МБ) разбираются за несколько десятков миллисекунд (время печатает тест `a large answer`: `pnpm exec vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts --silent=false`). Признак `bron` («можно бронировать») сохраняется в `raw.bookable`, но предложение не отбрасывает (в живых ответах Kompas он у всех цен `true`). Перепроверка — тот же запрос на дату, ночи, отель и состав предложения с группировкой по вариантам отеля (`PARTITION_PRICE=63`); предложение ищется по id, иначе по ключам номера, питания, размещения, тура и программы (у Kompas id того же предложения в новом ответе отличается двумя знаками, так что находят его ключи).
- API — для менеджеров и администраторов, с проверкой `Origin` и сессии: `POST /api/search` (запрос → `kind: 'results'` с `searchId`, `partial`, `cached`, состоянием каждого поставщика, `total` и первыми 50 предложениями, `kind: 'unknown'` или `kind: 'unavailable'` — искать не у кого (`no_suppliers`) или каталог ещё пуст (`no_catalog`); ошибки запроса — 400 `VALIDATION_FAILED`), `GET /api/searches/:id/offers?page=N` (следующие страницы по 50; нет поиска — 404 `SEARCH_NOT_FOUND`), `POST /api/offers/:id/recheck` (`same`, `changed` с новой ценой, `unavailable`, `unconfirmed` — поставщик выключен или не ответил; кеш не используется, ничего не записывается; нет предложения — 404 `OFFER_NOT_FOUND`).
- Списки формы поиска — `GET /api/search/options?departure=…&country=…` (менеджерам и администраторам): города вылета и группы питания поставщиков, которых спросил бы поиск (`SuppliersService.searchable()`: включены, настроены, адаптер ищет), страны, которые продаются из выбранного города, курорты и звёзды отелей выбранной страны; страна без города — 400. Только активные строки каталога, чтение по индексам, не больше 5 000 строк на список и 500 названий. Названия разных поставщиков, которые отличаются только регистром, `ё` или пробелами, — одно название (так, как его пишет первый по номеру поставщик): поиск сравнивает названия так же и спрашивает каждого, кто его знает. По тому же правилу (`distinctNames`) собираются варианты ответа `kind: 'unknown'`. Списки одного состояния формы процесс хранит минуту; включение и отключение поставщика видны сразу. Искать не у кого или каталоги пусты — `unavailable` (`no_suppliers`, `no_catalog`), как у поиска.
- Раздел «Поиск туров» админки (пункт меню у всех): форма по спискам каталога (город вылета, страна, курорты, даты вылета и ночи диапазоном, взрослые, дети с возрастами, питание, звёзды, бюджет с валютой); запрос проверяется той же схемой, что на сервере, до отправки. Пока поиск идёт, кнопка «Искать» недоступна. Результаты: пометка неполного результата и как ответил каждый поставщик (отдельно — «занято нашими запросами»: запросы ждали мест, занятых другими нашими поисками, поставщик не виноват), пометка результата из кеша, таблица предложений по цене (отель и категория, курорт, номер и питание, дата вылета и ночи, цена в валюте поставщика и справочно в сомах или «нет курса», места в отеле и на рейсах туда и обратно, мгновенное подтверждение, поставщик) с переходом по страницам и «Перепроверить цену» у каждого предложения (та же цена, новая цена, предложения больше нет, не удалось проверить). Неизвестное название — подсказка с вариантами; искать не у кого или каталоги не загружены — предупреждение, кнопка «Искать» недоступна.
- Поиски и предложения хранятся 30 дней: задача `cleanup.run` удаляет более старые пачками по 20 поисков, не больше 50 пачек за запуск. С этапа 4 предложения, на которые ссылается заявка, не удаляются.

## Настройки

- Каждая настройка описана в коде, в `packages/contracts/src/settings.ts` (`SETTINGS`): ключ `<группа>.<имя>`, группа, схема zod с допустимым диапазоном, значение по умолчанию и вид поля для админки (`input`: целое число с единицей или курсы валют). Описание общее для backend и админки: значение проверяется одной и той же схемой в форме и на сервере. Подписи и пояснения — в `apps/admin/src/i18n/ru.ts` (`settings.items`, названия групп — `settings.groups`). Новая настройка — запись в `SETTINGS` (новая группа — ещё и в `SETTING_GROUPS`) и её строки в `ru.ts`; тест админки проверяет, что они есть у каждой.
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три действуют в каждом запросе к поставщику (раздел «Поставщики»), запросы на поиск и срок кеша — в поиске (раздел «Поиск»), предложения для AI прочитает этап 4. Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Остальные группы спецификации (AI, WhatsApp и другие) добавят их этапы.
- В базе — только изменённые значения: `settings` (`key`, `value` jsonb, `updated_by`, `updated_at`) и журнал `settings_history` (`old_value` и `new_value`, NULL — сохранённого значения не было или оно удалено, то есть действует значение по умолчанию; `manager_id`, `created_at`). Изменение — одна короткая транзакция: запись значения и строки журнала вместе, под той же блокировкой, что и действия раздела «Менеджеры»; под ней администратор проверяется заново, а изменения настроек записываются по одному, поэтому старое значение каждой строки журнала — ровно то, что сохранило изменение перед ней. Изменение, после которого действующее значение то же (то же значение ещё раз, значение по умолчанию, когда ничего не сохранено, сброс несохранённого), ничего не пишет.
- Чтение — `SettingsService.get(ключ)` (`apps/api/src/settings/`, в web и в worker, один на процесс): сохранённое значение или значение по умолчанию. Процесс читает таблицу целиком не чаще раза в 30 с (`SETTINGS_CACHE_MS`). Когда 30 с прошли, вызов сразу получает прочитанное раньше, а новое чтение идёт в фоне — пока прочитанному меньше 60 с; до первого удачного чтения и после более долгого простоя вызовы ждут чтения (все — одного и того же). Поэтому изменение из админки действует во всех процессах на вызовы, сделанные не раньше чем через минуту после него. Сохранённое значение, которое больше не проходит схему (код изменился), заменяется значением по умолчанию, и в журнале один раз появляется `stored setting ignored: …` с ключом и кодом проблемы; ключ, которого код не знает, не читается. Если база не ответила, остаются прежние значения (до первого чтения — значения по умолчанию), в журнале — `settings could not be read; …`, следующая попытка — через 30 с.
- API — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии, как у остальных маршрутов: `GET /api/settings` (каждая настройка: `key`, `group`, `value` — действующее, `default`, `overridden`, `storedValueIgnored`, `input`, `updatedAt`, `updatedBy` — имя администратора), `PUT /api/settings/:key` (`{ value }` → настройка и `changed`; значение вне схемы — 400 `VALIDATION_FAILED` с путями внутри `value`), `DELETE /api/settings/:key` (сброс к значению по умолчанию), `GET /api/settings/history?before=…&limit=…` (новые сначала, по 50, не больше 200; `nextBefore` — для следующей страницы; имя администратора). Неизвестный ключ — 404 `SETTING_NOT_FOUND`. В журнал пишутся `setting changed` (действие, ключ, `actorId`) и `setting change refused`; значения — в `settings_history`.
- В админке — раздел «Настройки» (пункт меню только у `admin`): настройки по группам с действующим значением, значением по умолчанию, кем и когда изменены; «Изменить» открывает форму с проверкой по схеме, «Сбросить» возвращает значение по умолчанию; ниже — журнал изменений с подгрузкой старых записей.

## Ошибки

- Раздел «Ошибки» админки — только для `admin`: вкладка «Поставщики» (сбои запросов к поставщикам) и вкладка «Задачи» (задачи в очереди `dead-letter`). Сбои доставки сообщений и инструментов AI добавят этапы 3–4 — своими списками рядом. Страница грузится при первом открытии, как остальные разделы (`lazySection`, раздел «Админка»).
- Сбои запросов к поставщикам — таблица `supplier_errors` (миграция `0011_supplier_errors`): поставщик, метод SAMO, код ошибки из общего набора (кроме `no_results` — это пустой ответ, а не сбой), номер ошибки SAMO, HTTP-статус, короткое пояснение транспорта без токена (`SupplierError.detail`), длительность и время. Самого запроса, его параметров и тела ответа в ней нет; управляющие символы пояснения заменяются пробелами. Не пишутся: `no_results`, вызов, отменённый вызывающим, вызов, который так и не ушёл к поставщику, и `timeout` с пометкой `busy` (время вышло в нашей очереди за свободным местом, в том числе у вызова, отправленного после ожидания, — это не сбой поставщика). Пишет `SupplierErrorLog` (`apps/api/src/suppliers/`, в web и в worker): запрос не ждёт записи — сбой кладётся в память и пишется пачкой (до 200 строк одним запросом, одна запись за раз) через секунду или сразу, когда пачка полна; оставшееся записывается при остановке процесса (ожидание — до 5 с). Если база медленная или недоступна, в памяти ждут до 2 000 сбоев, а пачка, которую база не приняла, отбрасывается: запросы к поставщикам идут как раньше, а о непопавших в журнал (в том числе пришедших после остановки журнала, пока worker дорабатывает задачу) — одна строка `supplier failures not recorded` (warn, число `lost`) не чаще раза в минуту и при остановке; строка `supplier request failed` каждого сбоя остаётся в журнале процесса. Хранятся 30 дней: `cleanup.run` удаляет более старые пачками по 5 000 строк, не больше 20 пачек за запуск.
- Задачи в `dead-letter` читаются прямо из таблицы pg-boss (`DeadLetterJobs`, `apps/api/src/queue/dead-letter-jobs.ts`): очередь, откуда задача пришла, время сбоя, число попыток, ошибка последней попытки (`name` и `message`, без стека) и данные — только ключи верхнего уровня (до 10) и значения, которые являются id (id поставщика показывается его названием); остальные значения могут быть персональными и из базы не читаются. «Перезапустить» — `redrive` pg-boss: задача встаёт в свою очередь новой задачей; повторный вызов ничего не делает (`gone`). Если в очереди уже есть задача, которая может быть только одна (синхронизация того же поставщика), перезапуска нет (`conflict`): задача остаётся с пометкой, её можно перезапустить позже, а нетронутую pg-boss удаляет через 7 дней; очереди, которой больше нет, — `unroutable`. «Удалить» удаляет задачу совсем. Оба действия — после подтверждения; в журнале процесса — строки `dead-letter job redriven` и `dead-letter job deleted` с id задачи, очередью, исходом и id администратора.
- API — только для `admin`, с проверкой `Origin` и сессии: `GET /api/errors/summary` (по каждому поставщику — сбоев за сутки без `narrow_range`, его поиск сужает сам, и последний сбой; задач в `dead-letter` всего и по очередям), `GET /api/errors/suppliers?supplierId=&code=&before=&limit=` и `GET /api/errors/jobs?source=&before=&limit=` (новые первыми, по 50, до 200; `before` — `nextBefore` предыдущей страницы: время последней записи в микросекундах и её id), `POST /api/errors/jobs/:id/redrive` → 200 `{ outcome: 'redriven' | 'conflict' | 'unroutable' | 'gone' }`, `DELETE /api/errors/jobs/:id` → 200 `{ deleted }`; id не в формате UUID — 400. Контракты — `packages/contracts/src/error-log.ts`.
- Тексты кодов ошибок поставщиков (короткое название и что делать) — `errorLog.codes` в `apps/admin/src/i18n/ru.ts`. Раздел «Поставщики» (исход синхронизации каталога, `suppliers.outcomes`) и поиск (`search.errorKinds`) называют те же коды своими короткими текстами.

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- Разделы («Поиск туров», «Менеджеры», «Поставщики», «Настройки», «Ошибки») загружаются отдельными файлами при первом открытии (`lazySection` в `apps/admin/src/app.tsx`; пока файл идёт — индикатор загрузки): вход и главная страница их не ждут, а новый раздел не утяжеляет основной файл. Раздел, который не открылся, не гасит админку (`SectionBoundary` в `apps/admin/src/layout/section-boundary.tsx`): меню остаётся, а на месте раздела — «Админка обновилась — обновите страницу.» с кнопкой «Обновить страницу», если его файла уже нет (вкладка, открытая до выкладки, просит файлы прежней сборки), или короткое сообщение при любой другой ошибке; другой пункт меню открывается заново. Основной файл сборки — около 390 КБ, сборка предупреждает о файле больше 1024 КБ.
- В разработке (`pnpm dev`) админку отдаёт Vite на http://127.0.0.1:5173 и передаёт запросы `/api` на backend (порт 3000) с исходным заголовком `Host` — для браузера это один сайт, как в production, поэтому cookie и проверка `Origin` работают без исключений. Открывайте админку в разработке только по адресу http://127.0.0.1:5173: backend на порту 3000 может отдавать старую сборку из `apps/admin/dist`, оставшуюся от прежнего `pnpm build`, — на неё не смотрите. Войти можно учётной записью из `pnpm create-admin`.
- В production админку отдаёт сам web-процесс: собранная `apps/admin/dist` (`pnpm build`) раздаётся рядом с API — файлы из `assets/` с кешем на год (в имени хеш содержимого), `index.html` без кеша, любой другой путь вне `/api` (`/managers`, перезагрузка страницы) получает `index.html`, а неизвестный путь под `/api` и отсутствующий файл — ошибку 404 в формате API. Каталог задаёт `ADMIN_DIST_DIR`; без неё используется `apps/admin/dist`, если она собрана. Файлы сборки web находит при старте: после новой сборки админки перезапустите web. Файлы, чьё имя начинается с точки, не раздаются; карты исходников в сборку не попадают.
- Тесты админки — `apps/admin/src/**/*.spec.{ts,tsx}` в happy-dom, входят в `pnpm test`. Проверка в настоящем браузере — `pnpm e2e` (Playwright в установленном Google Chrome): нужен запущенный собранный сервер и учётная запись администратора с выданным паролем (сценарий ещё создаёт через раздел «Менеджеры» учётную запись менеджера и отключает её), адрес и данные передаются через `E2E_BASE_URL`, `E2E_EMAIL`, `E2E_PASSWORD` (всё вместе — свежая база, миграции, администратор, собранный web на порту 3100 и `pnpm e2e` — делает `bash scripts/e2e-smoke.sh`, его же запускает CI). Проверка меняет выданный пароль на новый, поэтому для каждого запуска `pnpm e2e` нужна новая учётная запись из `pnpm create-admin`.

## Backend

- `apps/api/src/main.ts` — процесс web: HTTP API на `http://127.0.0.1:3000/api`. Проверка, что он жив: `GET /api/health`; что готов обслуживать запросы (база доступна): `GET /api/health/ready` — 200 или 503 с одинаковым телом `{ status, database }`.
- `apps/api/src/worker.ts` — процесс worker: порт не открывает; выполняет задачи очереди (см. выше).
- `pnpm dev` запускает оба процесса в режиме разработки (`NODE_ENV=development`) и перезапускает тот из них, чей код изменился. Останавливать только Ctrl-C: сигнал одному лишь `pnpm` оставляет дочерние процессы работать.
- Собранный код без режима разработки: после `pnpm build` — `pnpm --filter @amin/api start` (web) и `pnpm --filter @amin/api start:worker` (worker).
- Настройки берутся из переменных окружения; при `pnpm dev` они читаются из файла `.env` в корне. Список переменных и значения по умолчанию — в `.env.example`. При неверном значении процесс не стартует и пишет, какая переменная неправильная. Если `NODE_ENV` не задан, процесс работает как в production.
- Журнал — JSON-строки в stdout (при `pnpm dev` — в читаемом виде). О запросе пишется только то, что перечислено в `apps/api/src/logging/logger.ts`: идентификатор запроса, метод, путь без строки запроса, адрес клиента, статус, время и несколько заголовков; об ошибке — класс, сообщение, стек и код. Это действует для полей `req`, `res` и `err`; другие объекты (ответы библиотек, настройки запросов) в журнал не передаются. Секреты и персональные данные нельзя передавать в пути URL и добавлять в сообщения журнала и тексты ошибок.
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/**/*.int-spec.ts` и поднимают настоящее приложение. Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).

## Сервер и деплой

- На сервере (Hetzner, Ubuntu 26.04) в `/opt/amin` работает `deploy/compose.yaml`: Caddy — единственный сервис, открытый наружу (HTTPS с сертификатом Let's Encrypt, HTTP только для перенаправления), web и worker из одного образа приложения, миграции отдельным шагом перед ними, PostgreSQL 18.6 с данными в томе `db`. Порт web наружу не открыт. Контейнеры приложения работают с файловой системой только для чтения (кроме `/tmp`), без привилегий Linux; журналы контейнеров ограничены 5 файлами по 10 МБ.
- Caddy (`deploy/caddy/Caddyfile`, образ из `deploy/caddy.Dockerfile` с модулем `caddy-ratelimit`) подставляет свой `X-Request-Id` и свои `X-Forwarded-*` (присланные клиентом не проходят), держит простаивающие соединения к web 60 с (меньше 72 с самого web), ждёт заголовки запроса 10 с и тело 60 с, пока web перезапускается при выкладке — до 30 с повторяет попытку соединения вместо ответа 502, и ограничивает `/api/auth/login` и `/api/auth/password` 30 запросами в минуту с одного адреса — до хеширования пароля; его ответ 429 — в формате ошибки API (`TOO_MANY_ATTEMPTS`).
- Образ приложения (`Dockerfile`) один на все роли: `node dist/main.js` (web, по умолчанию), `node dist/worker.js`, `node dist/migrate.js`, `node dist/create-admin.js`, `node dist/supplier-probe.js` (проверка поставщика, раздел «Поставщики»). Внутри только рабочие зависимости; код принадлежит root, процесс работает от `node` и изменить его не может; `NODE_ENV=production`, `HOST=0.0.0.0`, `ADMIN_DIST_DIR=/app/admin`, `UV_THREADPOOL_SIZE=8`. Пул соединений с базой ждёт ответа на запрос не дольше 20 с и проверяет соединения TCP keep-alive.
- **Первичная настройка** (один раз): скопировать `deploy/setup-server.sh` на сервер и запустить от root с доменом админки (`bash setup-server.sh admin.example.com`). Скрипт ставит Docker и Compose (пакеты Ubuntu; `live-restore` — обновление Docker не останавливает контейнеры), включает автоматические обновления безопасности с перезагрузкой при необходимости в 22:30 UTC (04:30 по Бишкеку) и межсетевой экран (SSH, 80, 443), добавляет swap, создаёт пользователя `deploy` (группа `docker` — то же, что root) и `/opt/amin/.env` со случайным паролем базы, отключает вход по паролю, если у root уже есть SSH-ключ (иначе громко предупреждает). В конце печатает, что внести в GitHub — окружение `production` (Settings → Environments; развёртывание только из `main`): переменную `DEPLOY_HOST`, секреты `DEPLOY_KNOWN_HOSTS` и `DEPLOY_SSH_KEY` (ключ печатается один раз и удаляется с сервера; если вывод потерян до конца, повторный запуск напечатает его снова; если ключ потерян уже после печати — `rm /home/deploy/.ssh/authorized_keys` и запустить скрипт снова, он выдаст новый) — и запись DNS: **только A, без AAAA** (сеть Docker — IPv4: по IPv6 все клиенты были бы для приложения одним адресом, и один мог бы заблокировать вход всем).
- **Выкладка**: каждый push запускает CI — `pnpm check` и `scripts/e2e-smoke.sh` (PostgreSQL в сервис-контейнере, Chrome раннера), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки). После успешного CI на `main` workflow «Deploy» в задаче `publish` всегда собирает образы этого коммита и публикует их в GitHub Container Registry (`ghcr.io/kubatbek-a/amintravel:<коммит>`, `ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0`); задача `deploy` (окружение `production`, токен только на чтение пакетов) выполняется, только если этот коммит всё ещё последний в `main` (иначе в журнале запуска — замечание «not deployed», поэтому повторный запуск старой выкладки не вернёт старую версию). Она сначала проверяет блокировку выкладки на сервере и, если там ещё идёт выкладка, завершается с ошибкой, ничего не загрузив (код 75 получает запущенный вручную `./deploy.sh`); иначе кладёт `compose.yaml`, `caddy/Caddyfile` и `deploy.sh` в `/opt/amin/incoming/` и запускает их `deploy.sh` с обоими образами по хешу (`<имя>:<тег>@sha256:…`): на сервер попадают ровно собранные этой задачей образы, даже если тег в реестре потом перезаписан из другой ветки; на сервере образ получает свой обычный тег, и `.env`, очистка и ручной откат работают с тегами. Вход в реестр — во временную папку настроек Docker, которая удаляется при любом исходе. Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы. Первая выкладка после настройки сервера, когда в `main` нечего пушить: Actions → Deploy → последний запуск → Re-run all jobs (выкладывает, если его коммит всё ещё последний в `main`). Выкладку, прерванную ночной перезагрузкой (22:30 UTC), — так же перезапустить. Если сервер получает от реестра `denied`: на GitHub в настройках пакета (Package settings → Manage Actions access) добавить репозиторий с правом Read.
- **`deploy.sh`**: одна выкладка за раз (вторая получает код 75); обрыв SSH её не прерывает (журнал — `/opt/amin/deploy.log`); принимает новые файлы, сохранив прежние в `previous/`; проверяет Caddyfile; скачивает недостающие образы (заданный по хешу — именно по хешу); сохраняет копию базы в `backups/` (7 последних, `pg_dump --format=custom`; отказ, если на диске нет места на две); применяет миграции; запускает новые web и worker рядом с работающими в тех же условиях, что и стек (файловая система только для чтения, без привилегий Linux, с `AMIN_RELEASE_CHECK=1`), и ждёт, пока оба станут здоровыми — сломанный релиз отклоняется на этом шаге (остановившийся — сразу), его файлы возвращаются прежними, работающий релиз не затронут; переключает web и worker и, если они не стали здоровыми, возвращает прежний образ и файлы; записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря); пересоздаёт Caddy, если изменились его образ или Caddyfile. Пробный worker с `AMIN_RELEASE_CHECK=1` запускает очередь и регистрирует свой экземпляр (`amin-worker-release-check`), но задач не берёт, расписаний не пишет и задач по ним не создаёт (строка журнала `release check: no jobs taken and no schedules written`): работу во время проверки делает работающий релиз. Ручной откат (`deploy.sh` с образом релиза до части 2 этапа 2): его пробный worker о флаге не знает и во время проверки работает как обычный — берёт задачи и пишет свои расписания. Сервис `db` выкладка не пересоздаёт: его изменения применяются вручную (`docker compose up -d db` в окно обслуживания).
- **Миграции только добавляют**: новая колонка, таблица, индекс. Удаление или переименование — в два релиза (сначала код перестаёт пользоваться старым, затем отдельный релиз его удаляет): так прежний релиз работает на новой схеме, и отклонённый или откатанный релиз не требует отката базы. Миграция остаётся транзакционной (раздел «База данных»). Если выкладка отклонена на шаге миграций, причина — в выводе `migrate` в `deploy.log` (чаще всего — случай с отметкой времени журнала из раздела «База данных»); база при этом не изменена.
- **Вручную**: оператор входит на сервер как root и выполняет команды в `/opt/amin` от пользователя `deploy` (`cd /opt/amin && sudo -u deploy …`), иначе в `backups/` и `previous/` остаются файлы root. Журналы — `sudo -u deploy docker compose logs -f web worker`; первый администратор — `sudo -u deploy docker compose run --rm --no-deps migrate node dist/create-admin.js --email <почта> --name "<имя>"`; откат на прежний образ — `sudo -u deploy ./deploy.sh <образ>`, где прежний образ — второй в `docker image ls ghcr.io/kubatbek-a/amintravel` или образ из предпоследней строки `done:` в `deploy.log` (на сервере хранятся только текущий и прежний образы; к более старой версии — `git revert` в `main`, и новый коммит выкладывается обычным порядком, или вход в реестр с токеном только на чтение пакетов и `./deploy.sh <образ>`); журнал выкладок — `deploy.log` (последние 5000 строк). Код выхода 3 — новая версия работает, но Caddy не поднялся с новой конфигурацией (причина — в журнале): вернуть прежнюю — `sudo -u deploy cp previous/caddy_Caddyfile caddy/Caddyfile`, вписать в `.env` прежний `CADDY_IMAGE` и выполнить `sudo -u deploy docker compose up -d --no-deps caddy`. Восстановление копии базы: сначала сохранить текущую базу (`sudo -u deploy sh -c 'docker compose exec -T db pg_dump -U amin -d amin --format=custom > backups/before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump'`) — иначе всё, что изменилось после копии, пропадёт без возврата; затем `sudo -u deploy docker compose stop web worker`, база пересоздаётся пустой (`sudo -u deploy docker compose exec -T db psql -U amin -d postgres -c 'DROP DATABASE amin WITH (FORCE)' -c 'CREATE DATABASE amin'`) и копия загружается в неё (`sudo -u deploy sh -c 'docker compose exec -T db pg_restore -U amin -d amin --exit-on-error < backups/<файл>.dump'`); затем миграции работающего образа — `sudo -u deploy docker compose run --rm --no-deps migrate` (копия снята до миграций той выкладки, что работает сейчас: без этого шага её код работал бы на прежней схеме и без её очередей), и только потом `sudo -u deploy docker compose start web worker`. Восстановление поверх существующей базы (`--clean`) не годится — оно спотыкается о секционированные таблицы pg-boss. Копии в `backups/` лежат на том же диске, что и база, — это защита от неудачной выкладки, а не резервное копирование (ежедневные копии во внешнее хранилище — этап 2).
- **Локальная проверка стека** без сервера: `docker build -t amin:local .`, `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy`, затем `docker compose -p amin-local --env-file <файл> -f deploy/compose.yaml up -d --wait` с файлом окружения `DOMAIN=localhost`, `POSTGRES_PASSWORD=<буквы и цифры>`, `APP_IMAGE=amin:local`, `CADDY_IMAGE=amin-caddy:local`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`: админка открывается на https://localhost:8443 с тестовым сертификатом Caddy (для `pnpm e2e` — `E2E_IGNORE_HTTPS_ERRORS=1`). Имя проекта `amin-local`, чтобы не задеть базу разработки (проект `amin`). Проверять собранную админку локально — в Chrome: Safari по директиве CSP `upgrade-insecure-requests` переводит загрузки с `http://localhost` на HTTPS.

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  111 passed (111)` и `Tests  1594 passed (1594)`.

- [ ] **Step 5: Прогнать все проверки и команду**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  111 passed (111)` и `Tests  1594 passed (1594)`.

Run: `node apps/api/dist/supplier-probe.js --bogus; echo "exit $?"`

Expected:

```text
Unknown option '--bogus'
usage: supplier-probe --supplier <N> [--departure <id>] [--country <id>] [--from <YYYY-MM-DD>] [--days <1-31>] [--nights <1-30>]
exit 2
```

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test docs/discovery README.md Dockerfile
git commit -m "feat(suppliers): a read-only supplier probe command; live API findings in the docs" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---

## Итоговый список контролёра (на сервере, после слияния и выкладки)

Не задачи кода: выполняет контролёр (или владелец), когда ветка части влита в `main` и CI выложил её на сервер. Сейчас Kompas в таблице `suppliers` выключен (`enabled = false`); переменные `SUPPLIER_1_*` есть в `/opt/amin/.env` (их не читать). Всё ниже — только читающие запросы к Kompas и действия администратора в админке.

1. **Выкладка дошла.** `ssh root@23.88.122.57 'tail -n 5 /opt/amin/deploy.log'` — последняя строка `done:` с образцом коммита слияния.
2. **Проверка поставщика на сервере.** `ssh root@23.88.122.57 'cd /opt/amin && sudo -u deploy docker compose run --rm --no-deps -T web node dist/supplier-probe.js --supplier 1' > <scratchpad>/live/probe-kompas-<дата>.json; echo $?` — код 0; в отчёте `"ok": true`, `departureId` `"912"`, все шаги `ok` (или `no_results` у страны без туров — тогда повторить с `--country 23`), у `search` `count` до 100 и `pages.total` больше 1, у `recheck` — `status` `same` или `changed`, в `requests` — 9–10 строк, в каждом поле `fields` — имена и типы, без значений. Сохранённый отчёт безопасен (нет токена и адреса) — приложить к итогу части.
3. **Курсы сома.** В админке «Настройки» → «Бизнес»: курс сома для USD (по НБКР на день; у Kompas USD→KGS 87,5) и, по желанию, EUR и KZT — без курса цены в сомах не считаются (`нет курса`), сортировка идёт по валюте.
4. **Включить Kompas.** Админка «Поставщики» → Kompas → «Включить» (в журнале — `supplier updated`). Не через SQL: изменение должно пройти проверку администратора и попасть в журнал.
5. **Первая синхронизация.** Там же «Обновить каталог» → «В очереди» → «Обновляется» → «Работает» (страница обновляется сама раз в 10 с). Ожидается около двух минут; `sudo -u deploy docker compose logs --since 10m worker | grep -E 'catalog sync'` — строка завершения с числами: около 40 городов вылета, 44 стран, 290 маршрутов, тысячи отелей (у Бишкека — 4 591), пропущенных строк — единицы или ноль. Если «Сбой обновления» — «Подробности» и строка журнала; остановиться и разобрать.
6. **Ручной поиск.** «Поиск туров»: Бишкек → ОАЭ, вылет через 1–2 недели на неделю, 7–10 ночей, двое взрослых → результаты Kompas без пометки неполного, цены в USD и в сомах, места в отеле и на рейсах; «Перепроверить цену» у первого — «Цена та же» (или новая цена). Ещё один поиск: Бишкек → Турция (цены в EUR — сомы, если задан курс EUR). Время поиска — в строке `search done` журнала web (ожидается 3–10 с).
7. **Наблюдать сутки.** Ночная синхронизация (22:00 UTC) проходит; в журнале нет `supplier request failed` кроме ожидаемых (`no_results`); раздел «Ошибки» (часть 6) — без сбоев Kompas, кроме `narrow_range`.
8. **Crystal Bay** — когда она добавит IP сервера: шаг 2 с `--supplier 2`, затем выборочные запросы, как в разделе 8 справочника, образцы в `fixtures/samo/crystalbay/` и ответы раздела 7 — отдельной небольшой частью.
