# Этап 2, часть 1. Клиент SAMO — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Backend умеет обращаться к поставщикам на SAMO Online API безопасно и предсказуемо. В базе есть записи двух поставщиков (Kompas и Crystal Bay); адрес и токен каждого берутся только из переменных окружения `SUPPLIER_<N>_BASE_URL` и `SUPPLIER_<N>_API_TOKEN`, неверная пара не даёт процессу стартовать. Клиент SAMO строит документированный запрос, держит таймаут, предел размера ответа и предел одновременных запросов на поставщика, сводит любой сбой к общему набору ошибок спецификации и не выпускает токен ни в журнал, ни в тексты ошибок. Контракт адаптера `TravelSupplier` готов к методам частей 2 и 4; адаптер SAMO уже выполняет один справочный метод — `listDepartures()` — от запроса до проверенного результата. Тесты идут к тестовому серверу SAMO с образцами из документации; живые API не вызываются.

**Architecture:** Таблица `suppliers` (миграция `0004_suppliers.sql` от drizzle-kit и написанная руками `0005_suppliers_seed.sql` с триггером `updated_at` и двумя записями) хранит код, название, адаптер (`samo`), номер `env_index` переменных окружения, включён ли поставщик и комиссию; адреса, токена и возможностей в ней нет. `loadConfig` (`config/config.ts`) читает пары `SUPPLIER_<N>_*` для N от 1 до 9 и кладёт настроенных поставщиков в `AppConfig.suppliers` (`Map` по N); токен — объект `Secret`, который при печати и сериализации показывает `[redacted]`. Compose передаёт `SUPPLIER_1_*` и `SUPPLIER_2_*` web и worker (не шагу миграций), `deploy.sh` — пробному запуску по имени переменной. В `apps/api/src/suppliers/` — общая ошибка `SupplierError` с кодами спецификации и очисткой пояснения (`supplier-error.ts`), предел одновременных запросов с очередью по порядку (`concurrency-limit.ts`), контракт адаптера (`travel-supplier.ts`), `SuppliersService` и `SuppliersModule` (в web и worker); в `samo/` — схемы значений SAMO на zod (`samo-codecs.ts`), распознавание ошибок SAMO (`samo-errors.ts`), транспорт (`samo-transport.ts`: GET через глобальный `fetch`, таймаут вместе с сигналом вызывающего, ожидание очереди входит в таймаут, чтение тела с пределом, проверка ответа схемой вызывающего, одна строка журнала на запрос) и адаптер (`samo-adapter.ts`). Тестовый сервер SAMO (`test/support/fake-samo-server.ts`) на 127.0.0.1 проверяет обязательные параметры и токен, отвечает образцами из `test/fixtures/samo/` или ответом, заданным в тесте, и записывает запросы без токена.

**Tech Stack:** то же, что в этапе 1 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, Vitest 5). Новых зависимостей нет: HTTP — глобальный `fetch` Node.js, тестовый сервер — `node:http`.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 4 (таблица `suppliers`; токены только в переменных `SUPPLIER_<N>_API_TOKEN`), 5 (контракт адаптера, возможности, общий набор ошибок, адаптер SAMO, вырезание токена), 11 (сбои: IP не в списке → `auth`), 12 (секреты). Общий план этапа: `docs/superpowers/plans/2026-10-07-stage-2/README.md` — разделы 2 и 3 (адрес и токен только в окружении, возможности объявляет код, записи создаёт миграция, HTTP-клиент без сторонней библиотеки, токен и журнал, проверка ответов схемой, тестовый сервер), 5 («Ошибка в журнал — только под ключом `err`»), 7 (таймаут, предел размера, предел одновременных запросов), 8 (стартовые значения). Справочник SAMO: `docs/discovery/06-samo-api-reference.md`, раздел 1 (запрос, ответ, логические значения, ошибки); примеры — `docs/discovery/samples/samo-docs/`.

**Откуда взят код плана.** Как и в этапе 1: весь код собран в черновой копии репозитория задача за задачей; перед реализацией каждой задачи её тесты запускались и падали с указанными сообщениями; после каждой задачи `pnpm install --frozen-lockfile && pnpm check` в чистой копии на её коммите завершался с кодом 0; текст файлов вставлен скриптом, и повтор плана по его тексту даёт те же файлы, что в черновой копии. Конфигурация Compose проверена командой `docker compose config` с подставными значениями (стек не запускался). Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите.

**Решения части 1** (спецификация и общий план их не задают; выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | семь задач вместо пяти из общего плана: ошибки и предел одновременных запросов отдельно от транспорта, адаптер отдельно от сервиса — у каждой задачи одна забота и свои тесты | — |
| Миграции | `0004_suppliers.sql` создаёт drizzle-kit по `schema.ts`; триггер `updated_at` и две записи — в отдельной custom-миграции `0005_suppliers_seed.sql`, как триггер в `0001`: drizzle-kit не описывает ни триггеры, ни строки. Снимки и журнал drizzle-kit содержат случайные id и время, поэтому план даёт их содержимое целиком, а проверка — `db:generate` без изменений | `apps/api/drizzle/` |
| `suppliers` | `code` и `env_index` уникальны; `adapter` — текст с CHECK (`samo`), как роли менеджеров; `env_index` от 1 до 9; `commission_percent` — `numeric(5,2)` от 0 до 100, пусто, пока администратор не задал; в Drizzle — строка (точное десятичное) | `schema.ts` |
| Переменные поставщика | пустая переменная = не задана (Compose передаёт отсутствующую в `.env` пустой строкой); адрес — абсолютный `https` с хостом (`http` — только для `localhost`, `127.0.0.1`, `::1`: токен идёт в строке запроса, спецификация, раздел 12 — HTTPS для всего), без логина и пароля, строки запроса, якоря и пробелов; завершающий `/` отрезается; токен — без пробельных символов; одна переменная пары без другой — ошибка на недостающей; в сообщениях только имена переменных | `config.ts` |
| Токен в памяти | `Secret`: `toString`, `toJSON` и `util.inspect` дают `[redacted]`, значение — только `reveal()`, который вызывает лишь транспорт; так `AppConfig` с токеном безопасен даже при случайной печати | `secret.ts` |
| Compose и выкладка | `SUPPLIER_1_*`, `SUPPLIER_2_*` получают web и worker (якорь `x-supplier-env`), шаг миграций — нет; пробный запуск в `deploy.sh` получает их как `-e ИМЯ` (значение docker берёт из окружения скрипта, токен не пишется в файл и не виден в командной строке), поэтому неверная пара отклоняет релиз до переключения | `compose.yaml`, `deploy.sh` |
| `.env.example` | строки поставщиков закомментированы: скопированный файл без токенов не должен останавливать `pnpm dev`; в старом `.env` с адресом и пустым токеном адрес нужно закомментировать (README); токен с символами кроме букв, цифр, `-`, `_`, `.` пишется в одинарных кавычках — `deploy.sh` исполняет `.env` как bash, Compose подставляет `$` | `.env.example`, `deploy/env.example`, README |
| Схемы значений | флаг: `true/false`, `1/0`, `"1"/"0"/""` → `boolean`, в запрос — `1`/`0`; целое: число или строка цифр в безопасном диапазоне; десятичное: число или строка `601`/`2753.72` → `number` (цены сравниваются и пересчитываются в сомы как числа; точность до копейки в пределах `number`); дата: `YYYYMMDD` ↔ ISO с проверкой календаря (`z.iso.date`); список — JSON-массив под именем метода (обёртку `items` документация в JSON не показывает; проверит часть 7) | `samo-codecs.ts` |
| Распознавание ошибок | известная ошибка SAMO в теле важнее HTTP-статуса; текст с `apiKey` — `auth`, где бы он ни был (поле `error`, `message`, строка под именем метода, тело не-JSON); коды — по таблице справочника (101/102/105 → `narrow_range`; 2, 3, 2101, 2102, 2105, 2110, 5000033 → `no_results`; 2103, 2104, 2106–2109, 2111–2114 → `bad_request`; прочие → `unknown`); текст без кода и без `apiKey`: при 2xx (сообщения 2026.02 о параметрах) → `unknown`, иначе по HTTP-статусу, как ниже (`{"error":"Service Unavailable"}` под 503 от прокси → `unavailable`); поле `error` со значением `""`, `0`, `"0"`, `false`, `null` — не ошибка | `samo-errors.ts` |
| Ответы без ошибки SAMO | 401, 403 → `auth`; 408, 429, 5xx (страница прокси, HTML 502) → `unavailable`; не-JSON или JSON без имени метода с кодом 2xx → `unknown`; перенаправление не выполняется (унесло бы токен по чужому адресу) → `unknown`; сетевой сбой → `unavailable`, сетевой таймаут (`ETIMEDOUT`, `UND_ERR_*_TIMEOUT`) → `timeout`, с одним только кодом ошибки; сетевым сбоем считается только отказ `fetch` (`TypeError` `fetch failed` или `terminated`), код берётся из его `cause`; любое другое исключение (ошибка нашего кода, схема, которая бросает, даже с кодом Node вроде `ERR_INVALID_ARG_TYPE`) → `unknown` «internal error», без самой ошибки; тело не в UTF-8 → `unknown` | `samo-errors.ts`, `samo-transport.ts` |
| `SupplierError` | `code`, `action`, `samoCode?`, `httpStatus?`, `detail?`; сообщение — `supplier request <метод> failed: <код> (SAMO error …; HTTP …; пояснение)`; без `cause`, адреса, параметров и тела; пояснение — без токена (как есть и в URL-кодировке), без значений `oauth_token=`, пробелы схлопнуты, не длиннее 200 символов | `supplier-error.ts` |
| Отмена вызывающим | вызов отклоняется причиной сигнала вызывающего (не `SupplierError`), строка журнала — debug `supplier request cancelled`; ожидающий в очереди уходит из неё и запроса не отправляет | `samo-transport.ts`, `concurrency-limit.ts` |
| Стартовые значения | таймаут 15 с на вызов (ожидание своей очереди входит), 2 запроса на поставщика одновременно в процессе, ответ до 32 МиБ (справочник отелей направления без страниц может весить мегабайты; предел останавливает только неуправляемый ответ). Это параметры конструктора `SamoTransport` (`SAMO_TRANSPORT_DEFAULTS`). Перенос в часть 3: чтобы настройки менялись без выкладки, транспорт будет читать пределы при каждом вызове (`limits: () => …`), а `ConcurrencyLimit` получит `setMax` — это изменит форму транспорта; в части 1 настроек ещё нет | `samo-transport.ts` |
| Соединения | глобальный `fetch` Node.js: его агент держит пул соединений на каждый адрес, то есть на поставщика, без новой зависимости | `samo-transport.ts` |
| Проверка ответа | `call(action, schema, params, options)` проверяет значение под именем метода схемой вызывающего; расхождение — `unknown` с путём первого замечания и числом остальных, без значений (ключ, не похожий на имя поля, — ключ словаря из ответа — пишется как `.<key>`); поэтому строка журнала о вызове говорит об итоговом исходе | `samo-transport.ts` |
| Параметры метода | имя — латиница, цифры, `_` (PHP превращает `.` и пробел в `_`, `oauth.token` стал бы `oauth_token`); нельзя `samo_action`, `version`, `oauth_token`, `type`, `action` и JSONP-параметры `callback`, `error`; иначе `bad_request` без запроса | `samo-transport.ts` |
| Чтение тела | декодируется по мере прихода (`TextDecoder` с `fatal`), байты не хранятся рядом с текстом. Риск: `JSON.parse` ответа в десятки МиБ занимает цикл событий web на сотни мс (общий план, раздел 7) — замер на больших образцах в частях 2 и 4 | `samo-transport.ts` |
| Журнал | одна строка на вызов с контекстом `SupplierClient`: поставщик, метод, имена параметров (без значений), время, исход; при сбое уровнем warn — ещё `code`, `samoCode`, `httpStatus`, `detail` | `samo-transport.ts`, `suppliers.service.ts` |
| Контракт адаптера | плоский интерфейс: набор `capabilities` и методы; методы `reference`, `hotels`, `search`, `recheck` обязательны (по спецификации эти возможности обязательны у каждого адаптера), методы `booking` будут необязательными (`createBooking?`); части 2 и 4 добавляют методы своих возможностей; `SamoAdapter` пока объявляет только `reference` | `travel-supplier.ts`, `samo-adapter.ts` |
| `listDepartures` | `SearchTour_TOWNFROMS`: обязательны `id` (целое) и непустое `name`, лишние поля пропускаются; `externalId` — id текстом; по справочнику (раздел 2 и JSON-пример этого метода) `name` — латиницей, `nameAlt` — по-русски, поэтому `name` результата — `nameAlt`, если он непуст, а латинское `name` — в `latinName`; без `nameAlt` (XML-пример страницы метода, там `name` по-русски) — `name`. Часть 7 подтверждает на живых ответах | `samo-adapter.ts` |
| Не сделано | отдельное пояснение «ожидание слота» для таймаута до отправки: при одном таймауте на транспорт и очереди по порядку срок ожидающего не раньше срока того, кто держит слот, поэтому вызов не истекает неотправленным (кроме совпадения в один тик); вернуться, если часть 3 сделает таймаут переменным | — |
| `SuppliersService` | записи читаются при каждом вызове (`enabled` меняет администратор); адаптер создаётся один раз на поставщика и процесс, чтобы предел одновременных запросов действовал на весь процесс; `adapterFor` даёт адаптер и выключенного поставщика — решение за вызывающим; маршрутов нет (часть 5) | `suppliers.service.ts` |
| Тестовый сервер SAMO | `node:http` на 127.0.0.1 и случайном порту, путь `/samo/export/default.php` (клиент обязан сохранить путь адреса); неверный или пустой токен — HTTP 403 `{"error":"apiKey provided, but invalid"}` / `apiKey not provided`; ответ теста: задержка, статус, ошибка SAMO с кодом, JSON, сырое тело, тело по частям; учёт одновременных запросов | `test/support/fake-samo-server.ts` |
| Образцы | `SearchTour_TOWNFROMS.json` — единственный JSON-пример справочного метода в документации (страница `onlinest:api`), отформатирован Prettier; в `README.md` папки — источник каждого файла и пометка «производный» | `test/fixtures/samo/` |

**Сколько тестов проходит после каждой задачи** (строка `Tests` в выводе `pnpm test`):

| После задачи | Tests | Test Files |
| --- | --- | --- |
| 1 | 496 passed | 44 passed |
| 2 | 525 passed | 44 passed |
| 3 | 573 passed | 45 passed |
| 4 | 636 passed | 48 passed |
| 5 | 674 passed | 49 passed |
| 6 | 685 passed | 50 passed |
| 7 | 692 passed | 51 passed |

**Часть готова, когда** все семь задач закоммичены, `pnpm check` из корня завершается с кодом 0, а проверка Compose из шага 5 задачи 2 даёт указанный вывод.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1) действуют полностью. К ним добавляются:

1. **Токен поставщика уходит только на адрес, заданный рядом с ним, и только в строке запроса.** Он не попадает ни в журнал, ни в текст или `cause` ошибки, ни в базу, ни в ответ API, ни в снимок теста; в сообщениях — только имя переменной. Код получает его только через `Secret.reveal()` в транспорте.
2. **Файлы `.env` и `connections.md` не читаются и не печатаются; живые API поставщиков не вызываются.** Тесты используют только тестовый сервер SAMO и заведомо поддельные токены (`fake-…`).
3. **Любой сбой обращения к поставщику — `SupplierError` с кодом из `SUPPLIER_ERROR_CODES`,** кроме отмены вызывающим: тогда вызов отклоняется причиной его сигнала (поиск части 4 с общим сроком через сигнал обрабатывает и это). Ошибка `fetch` не становится `cause`: от неё остаётся только код (`ECONNREFUSED`); адрес запроса не попадает в текст ошибки.
4. **Каждый вызов поставщика — с таймаутом, пределом размера ответа и пределом одновременных запросов на поставщика;** значения — параметры конструктора `SamoTransport`, не константы внутри кода.
5. **Ответ поставщика проверяется схемой zod:** обязательны только используемые поля, лишние разрешены; расхождение — `unknown` с путём поля, без значений ответа.
6. **Журнал запросов к поставщику — одна строка на вызов;** без адреса запроса и без значений параметров.
7. **Новых зависимостей нет.**

## Review Focus

1. **Токен нигде не остаётся.** Сообщения о неверных переменных называют переменную без значения; `AppConfig` печатается и сериализуется без токена; токен, который поставщик повторил в тексте ошибки (как есть и в `oauth_token=`), вырезан; ни одна строка журнала транспорта и приложения не содержит токена и адреса запроса. Тесты: Task 2 (`refuses the address …, naming the variable but not the value`, `never shows the token when the configuration is printed or serialized`, `names a bad supplier variable on stderr without its value`), Task 4 (`sanitizeDetail`), Task 5 (`cuts the token out of an error text that repeats it`, проверка журнала после каждого теста), Task 7 (проверка журнала после каждого теста в `suppliers.int-spec.ts`, `afterEach`).
2. **Классификация ошибок** по справочнику: три формы ошибки, тексты доступа, коды поиска цен, 5000033, HTML 502, неверный JSON, ответ без имени метода, перенаправление, отказ соединения, таймаут. Тесты: Task 4 (`samo-errors.spec.ts`), Task 5 (`samo-transport.int-spec.ts`).
3. **Пределы.** Одновременных запросов не больше заданного (сервер считает их сам), ожидающий по порядку, ушедший из очереди ничего не отправляет, ожидание входит в таймаут; объявленная длина больше предела — отказ без чтения, поток больше предела — обрыв на лету. Тесты: Task 4 (`ConcurrencyLimit`), Task 5 (`holds the number of requests at a time at the configured limit`, `lets a caller who gives up while waiting leave without sending anything`, `counts the wait for a free slot against the time limit`, оба теста размера).
4. **Переменные окружения и выкладка.** Пара переменных обязательна целиком; пустая = не задана; web и worker получают переменные в Compose и при пробном запуске, шаг миграций — нет. Тесты: Task 2 (`config.spec.ts`), проверка Compose в шаге 5 задачи 2.
5. **Контракт и сервис.** Адаптер объявляет возможности; схема требует только используемые поля; сервис парует записи с переменными, держит один адаптер на поставщика и читает `enabled` из базы каждый раз; сервис есть и в worker. Тесты: Task 6 (`samo-adapter.int-spec.ts`), Task 7 (`suppliers.int-spec.ts`).

---

### Task 1: Таблица поставщиков


Таблица `suppliers` в схеме Drizzle; миграция таблицы (drizzle-kit) и custom-миграция с триггером `updated_at` и двумя записями: `kompas` (Kompas, `SUPPLIER_1`) и `crystalbay` (Crystal Bay, `SUPPLIER_2`).

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: `SUPPLIER_ADAPTERS`, `suppliers`, `Supplier`)
- Create: `apps/api/drizzle/0004_suppliers.sql`, `apps/api/drizzle/0005_suppliers_seed.sql`, `apps/api/drizzle/meta/0004_snapshot.json`, `apps/api/drizzle/meta/0005_snapshot.json` (все четыре создаёт drizzle-kit, содержимое заменяется эталонным)
- Modify: `apps/api/drizzle/meta/_journal.json` (весь файл)
- Test: `apps/api/test/suppliers-table.int-spec.ts`
- Test: `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/database.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (этап 1): `createdAt()`, `updatedAt()` и функция `set_updated_at()` миграции `0001`; тестовые `createPool`, `createDb`, `findPgError`, `isUniqueViolation`, `PgErrorCode`.
- Produces: `SUPPLIER_ADAPTERS` (`['samo']`), тип `SupplierAdapter`; таблица `suppliers` (`id`, `code`, `name`, `adapter`, `envIndex`, `enabled`, `commissionPercent`, `createdAt`, `updatedAt`; ограничения `suppliers_code_key`, `suppliers_env_index_key`, `suppliers_adapter_check`, `suppliers_env_index_check`, `suppliers_commission_percent_check`; триггер `suppliers_set_updated_at`); тип `Supplier`; записи `kompas`/1 и `crystalbay`/2.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/suppliers-table.int-spec.ts`:

```ts
import { asc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import { suppliers } from '../src/db/schema.js';

/** Codes of the rows this file adds; the seeded rows are never changed here. */
const TEST_CODES = ['test-one', 'test-two'];

/** Rejections are the subject here: returns what an insert threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('suppliers table', () => {
  let pool: pg.Pool;
  let db: Db;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  afterEach(async () => {
    await db.delete(suppliers).where(inArray(suppliers.code, TEST_CODES));
  });

  afterAll(async () => {
    await pool.end();
  });

  const newSupplier = (overrides: Partial<typeof suppliers.$inferInsert> = {}) => ({
    code: 'test-one',
    name: 'Test One',
    adapter: 'samo' as const,
    envIndex: 9,
    ...overrides,
  });

  it('holds the two suppliers of v1, both on the SAMO adapter and enabled', async () => {
    const rows = await db
      .select({
        code: suppliers.code,
        name: suppliers.name,
        adapter: suppliers.adapter,
        envIndex: suppliers.envIndex,
        enabled: suppliers.enabled,
        commissionPercent: suppliers.commissionPercent,
      })
      .from(suppliers)
      .where(inArray(suppliers.code, ['kompas', 'crystalbay']))
      .orderBy(asc(suppliers.envIndex));

    expect(rows).toEqual([
      {
        code: 'kompas',
        name: 'Kompas',
        adapter: 'samo',
        envIndex: 1,
        enabled: true,
        commissionPercent: null,
      },
      {
        code: 'crystalbay',
        name: 'Crystal Bay',
        adapter: 'samo',
        envIndex: 2,
        enabled: true,
        commissionPercent: null,
      },
    ]);
  });

  it('has no column for an address, a token or capabilities', async () => {
    const columns = await pool.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'suppliers' ORDER BY ordinal_position",
    );

    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'id',
      'code',
      'name',
      'adapter',
      'env_index',
      'enabled',
      'commission_percent',
      'created_at',
      'updated_at',
    ]);
  });

  it('keeps the commission as an exact decimal with two places', async () => {
    const [row] = await db
      .insert(suppliers)
      .values(newSupplier({ commissionPercent: '12.5' }))
      .returning();

    expect(row?.commissionPercent).toBe('12.50');
  });

  it('rejects a second supplier with the same code or the same environment number', async () => {
    await db.insert(suppliers).values(newSupplier());

    const sameCode = await rejection(
      db.insert(suppliers).values(newSupplier({ code: 'test-one', envIndex: 8 })),
    );
    const sameIndex = await rejection(
      db.insert(suppliers).values(newSupplier({ code: 'test-two', envIndex: 9 })),
    );

    expect(isUniqueViolation(sameCode, 'suppliers_code_key')).toBe(true);
    expect(isUniqueViolation(sameIndex, 'suppliers_env_index_key')).toBe(true);
  });

  it('rejects an adapter the code does not have', async () => {
    const error = await rejection(
      db.insert(suppliers).values(newSupplier({ adapter: 'xmlgate' as 'samo' })),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_adapter_check',
    });
  });

  it.each([0, 10, -1])('rejects the environment number %d', async (envIndex) => {
    const error = await rejection(db.insert(suppliers).values(newSupplier({ envIndex })));

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_env_index_check',
    });
  });

  it.each(['-0.01', '100.01'])('rejects the commission %s percent', async (commissionPercent) => {
    const error = await rejection(db.insert(suppliers).values(newSupplier({ commissionPercent })));

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_commission_percent_check',
    });
  });

  it.each(['0', '100'])(
    'accepts the commission %s percent, the edge of the range',
    async (value) => {
      const [row] = await db
        .insert(suppliers)
        .values(newSupplier({ commissionPercent: value }))
        .returning();

      expect(Number(row?.commissionPercent)).toBe(Number(value));
    },
  );

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(suppliers)
      .values(newSupplier({ createdAt: earlier, updatedAt: earlier }))
      .returning();

    const [unchanged] = await db
      .update(suppliers)
      .set({ enabled: true })
      .where(eq(suppliers.id, created!.id))
      .returning();
    const [changed] = await db
      .update(suppliers)
      .set({ enabled: false })
      .where(eq(suppliers.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });
});
```

Тесты добавляют свои строки с кодами `test-one` и `test-two` и удаляют их после каждого теста; записи `kompas` и `crystalbay` не меняются — база одна на все файлы прогона.

Замените содержимое `apps/api/test/migrate.int-spec.ts` целиком на:

```ts
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  MIGRATIONS_FOLDER,
  MIGRATIONS_SCHEMA,
  MIGRATIONS_TABLE,
  runMigrations,
} from '../src/db/migrate.js';

import { createDatabase, dropDatabase } from './support/db-admin.js';

/** The SQLSTATE of the PostgreSQL error behind whatever the runner threw. */
function pgCode(error: unknown): string | undefined {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current instanceof pg.DatabaseError) return current.code;
    current = current.cause;
  }
  return undefined;
}

/** Each test migrates a database of its own, so the order of tests does not matter. */
describe('runMigrations', () => {
  const created: string[] = [];

  async function freshDatabase(): Promise<string> {
    const { name, url } = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(name);
    return url;
  }

  async function query<T extends Record<string, unknown>>(url: string, sql: string): Promise<T[]> {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      return (await client.query<T>(sql)).rows;
    } finally {
      await client.end();
    }
  }

  const appliedRows = (url: string) =>
    query<{ count: string }>(
      url,
      `SELECT count(*) AS count FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`,
    );

  afterAll(async () => {
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('applies every migration to an empty database and records each one', async () => {
    const url = await freshDatabase();

    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 6 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'login_attempts',
      'manager_sessions',
      'managers',
      'suppliers',
    ]);
    const triggers = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_set_updated_at' ORDER BY tgname",
    );
    expect(triggers.map((row) => row.tgname)).toEqual([
      'managers_set_updated_at',
      'suppliers_set_updated_at',
    ]);
    const seeded = await query<{ code: string }>(
      url,
      'SELECT code FROM suppliers ORDER BY env_index',
    );
    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay']);
    expect(await appliedRows(url)).toEqual([{ count: '6' }]);
  });

  it('leaves no connection of its own behind', async () => {
    const url = await freshDatabase();

    await runMigrations(url);

    const sessions = await query<{ count: string }>(
      url,
      "SELECT count(*) AS count FROM pg_stat_activity WHERE application_name = 'amin-migrate' AND datname = current_database()",
    );
    expect(sessions).toEqual([{ count: '0' }]);
  });

  it('gives up, instead of hanging, when a table it needs is locked by another session', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    const holder = new pg.Client({ connectionString: url });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        `LOCK TABLE ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} IN ACCESS EXCLUSIVE MODE`,
      );

      const failed = await runMigrations(url, { lockTimeout: '200ms' }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('55P03');
    } finally {
      await holder.end();
    }
  });

  it('applies the lock timeout to the migration statements themselves', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    // Make the trigger migration and everything after it pending again, then hold a lock its
    // CREATE TRIGGER needs: the run stops there, before the later migrations.
    await query(url, `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE id >= 2`);
    await query(url, 'DROP TRIGGER managers_set_updated_at ON managers');
    await query(url, 'DROP TABLE login_attempts');
    await query(url, 'DROP SCHEMA pgboss CASCADE');
    await query(url, 'DROP TABLE suppliers');
    const holder = new pg.Client({ connectionString: url });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE managers IN ROW EXCLUSIVE MODE');

      const failed = await runMigrations(url, { lockTimeout: '200ms' }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('55P03');
      expect(String((failed as Error).message)).toContain('CREATE TRIGGER');
    } finally {
      await holder.end();
    }
  });

  it('reports a connection lost mid-run as an error with its cause, not as a crash', async () => {
    const url = await freshDatabase();

    const failed = await runMigrations(url, {
      onLocked: async () => {
        const admin = new pg.Client({ connectionString: url });
        await admin.connect();
        try {
          await admin.query(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-migrate' AND datname = current_database()",
          );
        } finally {
          await admin.end();
        }
      },
    }).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failed).toBeInstanceOf(Error);
    expect(pgCode(failed)).toBe('57P01');
    expect(await appliedRows(url).catch(() => 'no table')).toBe('no table');
  });

  it('applies every migration in one transaction: a failure after the pg-boss schema undoes it all', async () => {
    const url = await freshDatabase();
    const folder = await mkdtemp(join(tmpdir(), 'amin-migrations-'));
    try {
      await cp(MIGRATIONS_FOLDER, folder, { recursive: true });
      const journalPath = join(folder, 'meta', '_journal.json');
      const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
        entries: { idx: number; when: number; tag: string }[];
      };
      const last = journal.entries.at(-1)!;
      journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: '9999_fails' });
      await writeFile(journalPath, JSON.stringify(journal));
      await writeFile(
        join(folder, '9999_fails.sql'),
        'CREATE TABLE after_pgboss (id int);\n--> statement-breakpoint\nSELECT 1 / 0;',
      );

      const failed = await runMigrations(url, { migrationsFolder: folder }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('22012');
      expect(await appliedRows(url)).toEqual([{ count: '0' }]);
      const left = await query<{ name: string }>(
        url,
        "SELECT tablename AS name FROM pg_tables WHERE schemaname IN ('public', 'pgboss') UNION ALL SELECT nspname FROM pg_namespace WHERE nspname = 'pgboss'",
      );
      expect(left).toEqual([]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it('applies nothing the second time', async () => {
    const url = await freshDatabase();
    await runMigrations(url);

    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '6' }]);
  });

  it('serialises two runners started at the same time: one applies, the other finds nothing', async () => {
    const url = await freshDatabase();
    const order: string[] = [];
    let release = (): void => {};
    const firstIsWorking = new Promise<void>((resolve) => {
      release = resolve;
    });

    const first = runMigrations(url, {
      onLocked: async () => {
        order.push('first locked');
        release();
        // Hold the lock longer than the second runner's lock timeout: that timeout applies to
        // the tables a migration touches, never to the wait for this lock.
        await sleep(400);
      },
    });
    await firstIsWorking;
    const second = runMigrations(url, {
      lockTimeout: '100ms',
      onLocked: () => {
        order.push('second locked');
      },
    });

    const results = await Promise.all([first, second]);

    expect(order).toEqual(['first locked', 'second locked']);
    expect(results).toEqual([{ applied: 6 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '6' }]);
  });
});
```

Замените содержимое `apps/api/test/schema.int-spec.ts` целиком на:

```ts
import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db, withTransaction } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import { managers, managerSessions } from '../src/db/schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Rejections are the subject here: returns what an insert or update threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('schema constraints', () => {
  let pool: pg.Pool;
  let db: Db;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE TABLE manager_sessions, managers');
  });

  afterAll(async () => {
    await pool.end();
  });

  const newManager = (email: string) => ({
    email,
    name: 'Aiperi',
    passwordHash: 'scrypt$placeholder',
    role: 'manager' as const,
  });

  it('fills in the id (time-ordered uuid v7), the flags and the timestamps', async () => {
    const [row] = await db.insert(managers).values(newManager('a@example.test')).returning();

    expect(row?.id).toMatch(UUID);
    expect(row).toMatchObject({ active: true, mustChangePassword: true });
    expect(row?.createdAt).toBeInstanceOf(Date);
    expect(row?.updatedAt).toEqual(row?.createdAt);
  });

  it('rejects a second manager whose email differs only in case', async () => {
    await db.insert(managers).values(newManager('Aiperi@example.test'));

    const error = await rejection(db.insert(managers).values(newManager('aiperi@EXAMPLE.test')));

    expect(isUniqueViolation(error, 'managers_email_lower_key')).toBe(true);
  });

  it('rejects a role outside the allowed list', async () => {
    const error = await rejection(
      db.insert(managers).values({ ...newManager('b@example.test'), role: 'owner' as 'admin' }),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'managers_role_check',
    });
  });

  it('deletes the sessions of a manager together with the manager', async () => {
    const [manager] = await db.insert(managers).values(newManager('c@example.test')).returning();
    await db.insert(managerSessions).values({
      managerId: manager!.id,
      tokenHash: 'hash-1',
      expiresAt: new Date(Date.now() + 60_000),
    });

    await db.delete(managers).where(eq(managers.id, manager!.id));

    expect(await db.select().from(managerSessions)).toEqual([]);
  });

  it('rejects two sessions with the same token hash', async () => {
    const [manager] = await db.insert(managers).values(newManager('d@example.test')).returning();
    const session = {
      managerId: manager!.id,
      tokenHash: 'hash-2',
      expiresAt: new Date(Date.now() + 60_000),
    };
    await db.insert(managerSessions).values(session);

    const error = await rejection(db.insert(managerSessions).values(session));

    expect(isUniqueViolation(error, 'manager_sessions_token_hash_key')).toBe(true);
  });

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(managers)
      .values({ ...newManager('e@example.test'), createdAt: earlier, updatedAt: earlier })
      .returning();

    const [unchanged] = await db
      .update(managers)
      .set({ name: 'Aiperi' })
      .where(eq(managers.id, created!.id))
      .returning();
    const [changed] = await db
      .update(managers)
      .set({ name: 'Aiperi A.' })
      .where(eq(managers.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('has the indexes the lookups of later parts rely on', async () => {
    const indexes = await db.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname`,
    );

    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      'login_attempts_email_created_at_idx',
      'login_attempts_ip_created_at_idx',
      'login_attempts_pkey',
      'manager_sessions_expires_at_idx',
      'manager_sessions_manager_id_idx',
      'manager_sessions_pkey',
      'manager_sessions_token_hash_key',
      'managers_email_lower_key',
      'managers_pkey',
      'suppliers_code_key',
      'suppliers_env_index_key',
      'suppliers_pkey',
    ]);
  });

  it('survives a connection lost in the middle of a transaction', async () => {
    const failed = await rejection(
      withTransaction(pool, async (tx) => {
        await tx.insert(managers).values(newManager('f@example.test'));
        // The server closes this very connection; the transaction cannot complete.
        await tx.execute(sql`SELECT pg_terminate_backend(pg_backend_pid())`);
      }),
    );

    // Drizzle reports the rollback it could not send; the driver's message is underneath.
    expect(failed).toBeInstanceOf(Error);
    expect((failed as Error).cause).toMatchObject({
      message: 'Connection terminated unexpectedly',
    });
    // The process is still here, the pool hands out a working connection, nothing was committed.
    expect(await db.select().from(managers)).toEqual([]);
  });

  it('keeps the connection after an error thrown by the work itself', async () => {
    const removed: unknown[] = [];
    pool.on('remove', (client) => removed.push(client));

    await rejection(
      withTransaction(pool, async (tx) => {
        await tx.insert(managers).values(newManager('g@example.test'));
        throw new Error('business rule failed');
      }),
    );

    expect(await db.select().from(managers)).toEqual([]); // rolled back
    expect(removed).toEqual([]); // the connection went back to the pool as usable
  });

  it('returns the connection to the pool even when the transaction cannot begin', async () => {
    // A pool of one: a leaked connection would make every later query wait forever.
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl'), DATABASE_POOL_MAX: '1' });
    const single = createPool(config, 'amin-test-single', () => undefined);
    try {
      for (let round = 0; round < 3; round += 1) {
        // Open the pool's one connection, then have the server close it while it sits idle;
        // the very next transaction is handed that dead connection and fails at BEGIN.
        await single.query('SELECT 1');
        await pool.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-test-single' AND datname = current_database()",
        );
        await withTransaction(single, async (tx) => {
          await tx.execute(sql`SELECT 1`);
        }).catch(() => undefined);
      }

      expect((await single.query<{ one: number }>('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
    } finally {
      await single.end();
    }
  });
});
```

Замените содержимое `apps/api/test/database.int-spec.ts` целиком на:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase, dropStaleDatabases } from './support/db-admin.js';
import { createLogCapture } from './support/log-capture.js';

describe('database module', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: capture.destination });
  });

  afterAll(async () => {
    await app.close();
  });

  it('connects to the database of this run, with the schema migrated', async () => {
    const db = app.get<Db>(DATABASE);

    const current = await db.execute<{ name: string }>(sql`SELECT current_database() AS name`);
    expect(current.rows[0]?.name).toBe(new URL(inject('databaseUrl')).pathname.slice(1));
    expect(current.rows[0]?.name).toMatch(/^amin_test_\d+_[0-9a-f]{6}$/);

    const tables = await db.execute<{ tablename: string }>(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    expect(tables.rows.map((row) => row.tablename)).toEqual([
      'login_attempts',
      'manager_sessions',
      'managers',
      'suppliers',
    ]);
  });

  it('names the process on its connections and applies the statement timeout', async () => {
    const db = app.get<Db>(DATABASE);

    const settings = await db.execute<{ name: string; timeout: string }>(
      sql`SELECT current_setting('application_name') AS name, current_setting('statement_timeout') AS timeout`,
    );
    expect(settings.rows[0]).toEqual({ name: 'amin-web', timeout: '15s' });
  });

  it('logs a lost idle connection once, at warn level, without a request, and carries on', async () => {
    const db = app.get<Db>(DATABASE);
    await db.execute(sql`SELECT 1`); // leaves one idle connection in the pool
    const admin = new pg.Client({ connectionString: inject('databaseUrl') });
    await admin.connect();
    try {
      await admin.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-web' AND datname = current_database()",
      );
    } finally {
      await admin.end();
    }

    const line = await vi.waitFor(() => {
      const found = capture
        .entries()
        .find((entry) => entry.msg === 'idle database connection failed');
      if (!found) throw new Error('no log line yet');
      return found;
    });
    expect(line).toMatchObject({ level: 40, context: 'DatabaseModule', err: { code: '57P01' } });
    expect(line).not.toHaveProperty('req');
    expect(capture.entries().filter((entry) => entry.level === 50)).toEqual([]);
    expect((await db.execute<{ one: number }>(sql`SELECT 1 AS one`)).rows).toEqual([{ one: 1 }]);
  });

  it('closes the pool when the application closes', async () => {
    const pool = app.get<pg.Pool>(DATABASE_POOL);
    expect(pool.ended).toBe(false);

    await app.close();

    expect(pool.ended).toBe(true);
  });

  it('survives a second close: the pool is ended once and nothing is logged as an error', async () => {
    await expect(app.close()).resolves.toBeUndefined();

    const entries = capture.entries();
    expect(entries.filter((entry) => entry.msg === 'database pool closed')).toHaveLength(1);
    expect(entries.filter((entry) => typeof entry.level === 'number' && entry.level >= 50)).toEqual(
      [],
    );
  });
});

describe('dropStaleDatabases', () => {
  it('drops only the databases of the given prefix whose timestamp is old enough', async () => {
    const adminUrl = inject('adminUrl');
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    // A prefix of this run's own: other runs on the same server must not see these names.
    const prefix = `amin_st${randomBytes(3).toString('hex')}`;
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    const stale = `${prefix}_${twoHoursAgo}_abc123`;
    const recent = await createDatabase(adminUrl, prefix);
    // Names that look similar but were not made by createDatabase: never dropped.
    const lookalikes = [
      `${prefix}x_${twoHoursAgo}_abc123`,
      `${prefix}_1`,
      `${prefix}_99_abc123`,
      `${prefix}_${twoHoursAgo}_backup`,
      `${prefix}_${twoHoursAgo}_abc123_copy`,
    ];
    try {
      for (const name of [stale, ...lookalikes]) {
        await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
      }

      const dropped = await dropStaleDatabases(adminUrl, prefix, 60 * 60 * 1000);

      expect(dropped).toEqual([stale]);
      const left = await admin.query<{ datname: string }>(
        'SELECT datname FROM pg_database WHERE datname LIKE $1 ORDER BY datname',
        [`${prefix}%`],
      );
      expect(left.rows.map((row) => row.datname)).toEqual([...lookalikes, recent.name].sort());
    } finally {
      await admin.end();
      for (const name of [recent.name, stale, ...lookalikes]) await dropDatabase(adminUrl, name);
    }
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Все 13 тестов `suppliers-table.int-spec.ts` падают: в схеме ещё нет `suppliers` (`TypeError: Cannot read properties of undefined (reading 'Symbol(drizzle:Columns)')`, `TypeError: Cannot read properties of undefined (reading 'code')`), таблицы нет в базе (`AssertionError: expected [] to deeply equal [ 'id', 'code', 'name', …(6) ]`); в `migrate.int-spec.ts` — четыре теста (`AssertionError: expected { applied: 4 } to deeply equal { applied: 6 }`, `expected [ { count: '4' } ] to deeply equal [ { count: '6' } ]`, у двух одновременных запусков — `expected [ { applied: 4 }, { applied: +0 } ] to deeply equal [ { applied: 6 }, { applied: +0 } ]`, а тест таймаута блокировки — `error: table "suppliers" does not exist`); в `schema.int-spec.ts` — `has the indexes the lookups of later parts rely on` (`expected [ …(9) ] to deeply equal [ …(12) ]`); в `database.int-spec.ts` — `connects to the database of this run, with the schema migrated` (`expected [ 'login_attempts', …(2) ] to deeply equal [ 'login_attempts', …(3) ]`). Строки `Test Files  4 failed | 40 passed (44)` и `Tests  19 failed | 477 passed (496)`.

- [ ] **Step 3: Схема и генерация миграций**

Замените содержимое `apps/api/src/db/schema.ts` целиком на:

```ts
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Roles are stored as text with a named CHECK constraint, not as a pgEnum: changing the allowed
 * set is then a plain DROP/ADD CONSTRAINT that drizzle-kit generates and that runs inside the
 * usual migration transaction (a pgEnum ADD VALUE cannot be used in the same transaction).
 */
export const MANAGER_ROLES = ['manager', 'admin'] as const;
export type ManagerRole = (typeof MANAGER_ROLES)[number];

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
/**
 * Kept up to date by the BEFORE UPDATE trigger of migration 0001, so every write path (Drizzle,
 * raw SQL, psql) maintains it. Drizzle's `$onUpdate` would cover only Drizzle's own update().
 */
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const managers = pgTable(
  'managers',
  {
    // PostgreSQL 18 generates time-ordered ids natively; Drizzle has no helper for uuidv7().
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    // `enum` narrows the TypeScript type only; the CHECK below is what the database enforces.
    role: text('role', { enum: MANAGER_ROLES }).notNull(),
    active: boolean('active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Case-insensitive uniqueness. A lookup must use lower(email) = lower($1) to hit this index.
    uniqueIndex('managers_email_lower_key').on(sql`lower(${t.email})`),
    check('managers_role_check', sql`${t.role} in ('manager', 'admin')`),
  ],
);

/**
 * No `updated_at` here on purpose: the only columns that change are `last_seen_at` and
 * `expires_at`, and `last_seen_at` already says when the row was last written.
 */
export const managerSessions = pgTable(
  'manager_sessions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    // SHA-256 of the session token, hex. The token itself is never stored.
    tokenHash: text('token_hash').notNull().unique('manager_sessions_token_hash_key'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [
    index('manager_sessions_manager_id_idx').on(t.managerId),
    index('manager_sessions_expires_at_idx').on(t.expiresAt),
  ],
);

/**
 * Every login attempt, so that the limits (per email, per address, within a window) hold across
 * web processes and restarts. Rows older than the window are useless; a cleanup job (part 4)
 * removes them.
 */
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Lower-cased before insert, so the count per address ignores case like the managers index. */
    email: text('email').notNull(),
    ip: text('ip').notNull(),
    succeeded: boolean('succeeded').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('login_attempts_email_created_at_idx').on(t.email, t.createdAt),
    index('login_attempts_ip_created_at_idx').on(t.ip, t.createdAt),
  ],
);

/** Adapters the code has. A new one is new code plus a migration that widens the CHECK below. */
export const SUPPLIER_ADAPTERS = ['samo'] as const;
export type SupplierAdapter = (typeof SUPPLIER_ADAPTERS)[number];

/**
 * The suppliers we sell from. Rows come from migrations, not from the admin panel: a supplier is
 * adapter code plus a row. Neither its address nor its token is stored here: both live in the
 * environment under `SUPPLIER_<env_index>_*`, so a write to this table can never send the token
 * to another server. What an adapter can do is declared by its code, not stored either.
 */
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Stable machine name (`kompas`): log lines and settings refer to the supplier by it. */
    code: text('code').notNull().unique('suppliers_code_key'),
    name: text('name').notNull(),
    adapter: text('adapter', { enum: SUPPLIER_ADAPTERS }).notNull(),
    /** `N` of `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN`, 1 to 9 (config.ts). */
    envIndex: smallint('env_index').notNull().unique('suppliers_env_index_key'),
    /** Switched off by an administrator: kept in the catalog, left out of searches. */
    enabled: boolean('enabled').notNull().default(true),
    /** Our commission on this supplier's prices, percent; unset until an administrator sets it. */
    commissionPercent: numeric('commission_percent', { precision: 5, scale: 2 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('suppliers_adapter_check', sql`${t.adapter} in ('samo')`),
    check('suppliers_env_index_check', sql`${t.envIndex} between 1 and 9`),
    check('suppliers_commission_percent_check', sql`${t.commissionPercent} between 0 and 100`),
  ],
);

export type Manager = typeof managers.$inferSelect;
export type NewManager = typeof managers.$inferInsert;
export type ManagerSession = typeof managerSessions.$inferSelect;
export type NewManagerSession = typeof managerSessions.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type Supplier = typeof suppliers.$inferSelect;
```

Run: `pnpm --filter @amin/api db:generate --name suppliers`

Expected: код выхода 0; в выводе `suppliers 9 columns 0 indexes 0 fks` и `[✓] Your SQL migration file ➜ drizzle/0004_suppliers.sql 🚀`.

Run: `pnpm --filter @amin/api db:generate --custom --name suppliers_seed`

Expected: код выхода 0; `Prepared empty file for your custom SQL migration!` и `[✓] Your SQL migration file ➜ drizzle/0005_suppliers_seed.sql 🚀`. Появились `apps/api/drizzle/0004_suppliers.sql`, `apps/api/drizzle/0005_suppliers_seed.sql` (заглушка), `apps/api/drizzle/meta/0004_snapshot.json`, `apps/api/drizzle/meta/0005_snapshot.json`, в `_journal.json` — записи `0004_suppliers` и `0005_suppliers_seed`.

- [ ] **Step 4: Миграции — эталонное содержимое**

Только после обеих команд шага 3: drizzle-kit пишет в снимки случайные `id`, а в журнал — время создания; чтобы файлы совпали с проверенным кодом, замените их содержимое эталонным. SQL таблицы должен совпасть с тем, что создал drizzle-kit, — отличие в нём означает расхождение схемы, остановитесь и сообщите.

Замените содержимое `apps/api/drizzle/0004_suppliers.sql` целиком на:

```sql
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"adapter" text NOT NULL,
	"env_index" smallint NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"commission_percent" numeric(5, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suppliers_code_key" UNIQUE("code"),
	CONSTRAINT "suppliers_env_index_key" UNIQUE("env_index"),
	CONSTRAINT "suppliers_adapter_check" CHECK ("suppliers"."adapter" in ('samo')),
	CONSTRAINT "suppliers_env_index_check" CHECK ("suppliers"."env_index" between 1 and 9),
	CONSTRAINT "suppliers_commission_percent_check" CHECK ("suppliers"."commission_percent" between 0 and 100)
);
```

Замените содержимое `apps/api/drizzle/0005_suppliers_seed.sql` целиком на:

```sql
-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit models neither
-- triggers nor rows. The suppliers table keeps its updated_at with the function of migration 0001,
-- and gets the two suppliers of v1. env_index is the N of SUPPLIER_<N>_BASE_URL and
-- SUPPLIER_<N>_API_TOKEN; a supplier whose variables are not set stays "not configured".
CREATE TRIGGER suppliers_set_updated_at
BEFORE UPDATE ON suppliers
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
INSERT INTO suppliers (code, name, adapter, env_index) VALUES
  ('kompas', 'Kompas', 'samo', 1),
  ('crystalbay', 'Crystal Bay', 'samo', 2);
```

Замените содержимое `apps/api/drizzle/meta/0004_snapshot.json` целиком на:

```json
{
  "id": "f11fbaf1-44bf-4bac-b33a-aed8c2b04fe5",
  "prevId": "4e6f0b51-d81d-4d46-83ba-072b3d324f9d",
  "version": "7",
  "dialect": "postgresql",
  "tables": {
    "public.login_attempts": {
      "name": "login_attempts",
      "schema": "",
      "columns": {
        "id": {
          "name": "id",
          "type": "uuid",
          "primaryKey": true,
          "notNull": true,
          "default": "uuidv7()"
        },
        "email": {
          "name": "email",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "ip": {
          "name": "ip",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "succeeded": {
          "name": "succeeded",
          "type": "boolean",
          "primaryKey": false,
          "notNull": true
        },
        "created_at": {
          "name": "created_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        }
      },
      "indexes": {
        "login_attempts_email_created_at_idx": {
          "name": "login_attempts_email_created_at_idx",
          "columns": [
            {
              "expression": "email",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            },
            {
              "expression": "created_at",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            }
          ],
          "isUnique": false,
          "concurrently": false,
          "method": "btree",
          "with": {}
        },
        "login_attempts_ip_created_at_idx": {
          "name": "login_attempts_ip_created_at_idx",
          "columns": [
            {
              "expression": "ip",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            },
            {
              "expression": "created_at",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            }
          ],
          "isUnique": false,
          "concurrently": false,
          "method": "btree",
          "with": {}
        }
      },
      "foreignKeys": {},
      "compositePrimaryKeys": {},
      "uniqueConstraints": {},
      "policies": {},
      "checkConstraints": {},
      "isRLSEnabled": false
    },
    "public.manager_sessions": {
      "name": "manager_sessions",
      "schema": "",
      "columns": {
        "id": {
          "name": "id",
          "type": "uuid",
          "primaryKey": true,
          "notNull": true,
          "default": "uuidv7()"
        },
        "manager_id": {
          "name": "manager_id",
          "type": "uuid",
          "primaryKey": false,
          "notNull": true
        },
        "token_hash": {
          "name": "token_hash",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "expires_at": {
          "name": "expires_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true
        },
        "created_at": {
          "name": "created_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        },
        "last_seen_at": {
          "name": "last_seen_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        },
        "ip": {
          "name": "ip",
          "type": "text",
          "primaryKey": false,
          "notNull": false
        },
        "user_agent": {
          "name": "user_agent",
          "type": "text",
          "primaryKey": false,
          "notNull": false
        }
      },
      "indexes": {
        "manager_sessions_manager_id_idx": {
          "name": "manager_sessions_manager_id_idx",
          "columns": [
            {
              "expression": "manager_id",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            }
          ],
          "isUnique": false,
          "concurrently": false,
          "method": "btree",
          "with": {}
        },
        "manager_sessions_expires_at_idx": {
          "name": "manager_sessions_expires_at_idx",
          "columns": [
            {
              "expression": "expires_at",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            }
          ],
          "isUnique": false,
          "concurrently": false,
          "method": "btree",
          "with": {}
        }
      },
      "foreignKeys": {
        "manager_sessions_manager_id_managers_id_fk": {
          "name": "manager_sessions_manager_id_managers_id_fk",
          "tableFrom": "manager_sessions",
          "tableTo": "managers",
          "columnsFrom": [
            "manager_id"
          ],
          "columnsTo": [
            "id"
          ],
          "onDelete": "cascade",
          "onUpdate": "no action"
        }
      },
      "compositePrimaryKeys": {},
      "uniqueConstraints": {
        "manager_sessions_token_hash_key": {
          "name": "manager_sessions_token_hash_key",
          "nullsNotDistinct": false,
          "columns": [
            "token_hash"
          ]
        }
      },
      "policies": {},
      "checkConstraints": {},
      "isRLSEnabled": false
    },
    "public.managers": {
      "name": "managers",
      "schema": "",
      "columns": {
        "id": {
          "name": "id",
          "type": "uuid",
          "primaryKey": true,
          "notNull": true,
          "default": "uuidv7()"
        },
        "email": {
          "name": "email",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "name": {
          "name": "name",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "password_hash": {
          "name": "password_hash",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "role": {
          "name": "role",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "active": {
          "name": "active",
          "type": "boolean",
          "primaryKey": false,
          "notNull": true,
          "default": true
        },
        "must_change_password": {
          "name": "must_change_password",
          "type": "boolean",
          "primaryKey": false,
          "notNull": true,
          "default": true
        },
        "created_at": {
          "name": "created_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        },
        "updated_at": {
          "name": "updated_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        }
      },
      "indexes": {
        "managers_email_lower_key": {
          "name": "managers_email_lower_key",
          "columns": [
            {
              "expression": "lower(\"email\")",
              "asc": true,
              "isExpression": true,
              "nulls": "last"
            }
          ],
          "isUnique": true,
          "concurrently": false,
          "method": "btree",
          "with": {}
        }
      },
      "foreignKeys": {},
      "compositePrimaryKeys": {},
      "uniqueConstraints": {},
      "policies": {},
      "checkConstraints": {
        "managers_role_check": {
          "name": "managers_role_check",
          "value": "\"managers\".\"role\" in ('manager', 'admin')"
        }
      },
      "isRLSEnabled": false
    },
    "public.suppliers": {
      "name": "suppliers",
      "schema": "",
      "columns": {
        "id": {
          "name": "id",
          "type": "uuid",
          "primaryKey": true,
          "notNull": true,
          "default": "uuidv7()"
        },
        "code": {
          "name": "code",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "name": {
          "name": "name",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "adapter": {
          "name": "adapter",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "env_index": {
          "name": "env_index",
          "type": "smallint",
          "primaryKey": false,
          "notNull": true
        },
        "enabled": {
          "name": "enabled",
          "type": "boolean",
          "primaryKey": false,
          "notNull": true,
          "default": true
        },
        "commission_percent": {
          "name": "commission_percent",
          "type": "numeric(5, 2)",
          "primaryKey": false,
          "notNull": false
        },
        "created_at": {
          "name": "created_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        },
        "updated_at": {
          "name": "updated_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        }
      },
      "indexes": {},
      "foreignKeys": {},
      "compositePrimaryKeys": {},
      "uniqueConstraints": {
        "suppliers_code_key": {
          "name": "suppliers_code_key",
          "nullsNotDistinct": false,
          "columns": [
            "code"
          ]
        },
        "suppliers_env_index_key": {
          "name": "suppliers_env_index_key",
          "nullsNotDistinct": false,
          "columns": [
            "env_index"
          ]
        }
      },
      "policies": {},
      "checkConstraints": {
        "suppliers_adapter_check": {
          "name": "suppliers_adapter_check",
          "value": "\"suppliers\".\"adapter\" in ('samo')"
        },
        "suppliers_env_index_check": {
          "name": "suppliers_env_index_check",
          "value": "\"suppliers\".\"env_index\" between 1 and 9"
        },
        "suppliers_commission_percent_check": {
          "name": "suppliers_commission_percent_check",
          "value": "\"suppliers\".\"commission_percent\" between 0 and 100"
        }
      },
      "isRLSEnabled": false
    }
  },
  "enums": {},
  "schemas": {},
  "sequences": {},
  "roles": {},
  "policies": {},
  "views": {},
  "_meta": {
    "columns": {},
    "schemas": {},
    "tables": {}
  }
}
```

Замените содержимое `apps/api/drizzle/meta/0005_snapshot.json` целиком на:

```json
{
  "id": "c10abc2c-81cf-4dce-bc25-386848488c37",
  "prevId": "f11fbaf1-44bf-4bac-b33a-aed8c2b04fe5",
  "version": "7",
  "dialect": "postgresql",
  "tables": {
    "public.login_attempts": {
      "name": "login_attempts",
      "schema": "",
      "columns": {
        "id": {
          "name": "id",
          "type": "uuid",
          "primaryKey": true,
          "notNull": true,
          "default": "uuidv7()"
        },
        "email": {
          "name": "email",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "ip": {
          "name": "ip",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "succeeded": {
          "name": "succeeded",
          "type": "boolean",
          "primaryKey": false,
          "notNull": true
        },
        "created_at": {
          "name": "created_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        }
      },
      "indexes": {
        "login_attempts_email_created_at_idx": {
          "name": "login_attempts_email_created_at_idx",
          "columns": [
            {
              "expression": "email",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            },
            {
              "expression": "created_at",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            }
          ],
          "isUnique": false,
          "with": {},
          "method": "btree",
          "concurrently": false
        },
        "login_attempts_ip_created_at_idx": {
          "name": "login_attempts_ip_created_at_idx",
          "columns": [
            {
              "expression": "ip",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            },
            {
              "expression": "created_at",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            }
          ],
          "isUnique": false,
          "with": {},
          "method": "btree",
          "concurrently": false
        }
      },
      "foreignKeys": {},
      "compositePrimaryKeys": {},
      "uniqueConstraints": {},
      "policies": {},
      "checkConstraints": {},
      "isRLSEnabled": false
    },
    "public.manager_sessions": {
      "name": "manager_sessions",
      "schema": "",
      "columns": {
        "id": {
          "name": "id",
          "type": "uuid",
          "primaryKey": true,
          "notNull": true,
          "default": "uuidv7()"
        },
        "manager_id": {
          "name": "manager_id",
          "type": "uuid",
          "primaryKey": false,
          "notNull": true
        },
        "token_hash": {
          "name": "token_hash",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "expires_at": {
          "name": "expires_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true
        },
        "created_at": {
          "name": "created_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        },
        "last_seen_at": {
          "name": "last_seen_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        },
        "ip": {
          "name": "ip",
          "type": "text",
          "primaryKey": false,
          "notNull": false
        },
        "user_agent": {
          "name": "user_agent",
          "type": "text",
          "primaryKey": false,
          "notNull": false
        }
      },
      "indexes": {
        "manager_sessions_manager_id_idx": {
          "name": "manager_sessions_manager_id_idx",
          "columns": [
            {
              "expression": "manager_id",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            }
          ],
          "isUnique": false,
          "with": {},
          "method": "btree",
          "concurrently": false
        },
        "manager_sessions_expires_at_idx": {
          "name": "manager_sessions_expires_at_idx",
          "columns": [
            {
              "expression": "expires_at",
              "isExpression": false,
              "asc": true,
              "nulls": "last"
            }
          ],
          "isUnique": false,
          "with": {},
          "method": "btree",
          "concurrently": false
        }
      },
      "foreignKeys": {
        "manager_sessions_manager_id_managers_id_fk": {
          "name": "manager_sessions_manager_id_managers_id_fk",
          "tableFrom": "manager_sessions",
          "columnsFrom": [
            "manager_id"
          ],
          "tableTo": "managers",
          "columnsTo": [
            "id"
          ],
          "onUpdate": "no action",
          "onDelete": "cascade"
        }
      },
      "compositePrimaryKeys": {},
      "uniqueConstraints": {
        "manager_sessions_token_hash_key": {
          "name": "manager_sessions_token_hash_key",
          "columns": [
            "token_hash"
          ],
          "nullsNotDistinct": false
        }
      },
      "policies": {},
      "checkConstraints": {},
      "isRLSEnabled": false
    },
    "public.managers": {
      "name": "managers",
      "schema": "",
      "columns": {
        "id": {
          "name": "id",
          "type": "uuid",
          "primaryKey": true,
          "notNull": true,
          "default": "uuidv7()"
        },
        "email": {
          "name": "email",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "name": {
          "name": "name",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "password_hash": {
          "name": "password_hash",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "role": {
          "name": "role",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "active": {
          "name": "active",
          "type": "boolean",
          "primaryKey": false,
          "notNull": true,
          "default": true
        },
        "must_change_password": {
          "name": "must_change_password",
          "type": "boolean",
          "primaryKey": false,
          "notNull": true,
          "default": true
        },
        "created_at": {
          "name": "created_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        },
        "updated_at": {
          "name": "updated_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        }
      },
      "indexes": {
        "managers_email_lower_key": {
          "name": "managers_email_lower_key",
          "columns": [
            {
              "expression": "lower(\"email\")",
              "isExpression": true,
              "asc": true,
              "nulls": "last"
            }
          ],
          "isUnique": true,
          "with": {},
          "method": "btree",
          "concurrently": false
        }
      },
      "foreignKeys": {},
      "compositePrimaryKeys": {},
      "uniqueConstraints": {},
      "policies": {},
      "checkConstraints": {
        "managers_role_check": {
          "name": "managers_role_check",
          "value": "\"managers\".\"role\" in ('manager', 'admin')"
        }
      },
      "isRLSEnabled": false
    },
    "public.suppliers": {
      "name": "suppliers",
      "schema": "",
      "columns": {
        "id": {
          "name": "id",
          "type": "uuid",
          "primaryKey": true,
          "notNull": true,
          "default": "uuidv7()"
        },
        "code": {
          "name": "code",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "name": {
          "name": "name",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "adapter": {
          "name": "adapter",
          "type": "text",
          "primaryKey": false,
          "notNull": true
        },
        "env_index": {
          "name": "env_index",
          "type": "smallint",
          "primaryKey": false,
          "notNull": true
        },
        "enabled": {
          "name": "enabled",
          "type": "boolean",
          "primaryKey": false,
          "notNull": true,
          "default": true
        },
        "commission_percent": {
          "name": "commission_percent",
          "type": "numeric(5, 2)",
          "primaryKey": false,
          "notNull": false
        },
        "created_at": {
          "name": "created_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        },
        "updated_at": {
          "name": "updated_at",
          "type": "timestamp with time zone",
          "primaryKey": false,
          "notNull": true,
          "default": "now()"
        }
      },
      "indexes": {},
      "foreignKeys": {},
      "compositePrimaryKeys": {},
      "uniqueConstraints": {
        "suppliers_code_key": {
          "name": "suppliers_code_key",
          "columns": [
            "code"
          ],
          "nullsNotDistinct": false
        },
        "suppliers_env_index_key": {
          "name": "suppliers_env_index_key",
          "columns": [
            "env_index"
          ],
          "nullsNotDistinct": false
        }
      },
      "policies": {},
      "checkConstraints": {
        "suppliers_adapter_check": {
          "name": "suppliers_adapter_check",
          "value": "\"suppliers\".\"adapter\" in ('samo')"
        },
        "suppliers_env_index_check": {
          "name": "suppliers_env_index_check",
          "value": "\"suppliers\".\"env_index\" between 1 and 9"
        },
        "suppliers_commission_percent_check": {
          "name": "suppliers_commission_percent_check",
          "value": "\"suppliers\".\"commission_percent\" between 0 and 100"
        }
      },
      "isRLSEnabled": false
    }
  },
  "enums": {},
  "schemas": {},
  "views": {},
  "sequences": {},
  "roles": {},
  "policies": {},
  "_meta": {
    "columns": {},
    "schemas": {},
    "tables": {}
  }
}
```

Замените содержимое `apps/api/drizzle/meta/_journal.json` целиком на:

```json
{
  "version": "7",
  "dialect": "postgresql",
  "entries": [
    {
      "idx": 0,
      "version": "7",
      "when": 1791272521443,
      "tag": "0000_init",
      "breakpoints": true
    },
    {
      "idx": 1,
      "version": "7",
      "when": 1791272526320,
      "tag": "0001_updated_at_trigger",
      "breakpoints": true
    },
    {
      "idx": 2,
      "version": "7",
      "when": 1791287717606,
      "tag": "0002_login_attempts",
      "breakpoints": true
    },
    {
      "idx": 3,
      "version": "7",
      "when": 1791305256074,
      "tag": "0003_pgboss",
      "breakpoints": true
    },
    {
      "idx": 4,
      "version": "7",
      "when": 1791359568182,
      "tag": "0004_suppliers",
      "breakpoints": true
    },
    {
      "idx": 5,
      "version": "7",
      "when": 1791359573924,
      "tag": "0005_suppliers_seed",
      "breakpoints": true
    }
  ]
}
```

Run: `pnpm --filter @amin/api db:check && pnpm --filter @amin/api db:generate`

Expected: код выхода 0; `Everything's fine 🐶🔥`, затем `No schema changes, nothing to migrate 😴` — снимок совпадает со схемой.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  44 passed (44)` и `Tests  496 passed (496)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  496 passed (496)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src/db/schema.ts apps/api/drizzle apps/api/test
git commit -m "feat(suppliers): the suppliers table with Kompas and Crystal Bay"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Адрес и токен поставщика из окружения


`loadConfig` читает `SUPPLIER_<N>_BASE_URL` и `SUPPLIER_<N>_API_TOKEN` (N от 1 до 9) и кладёт настроенных поставщиков в `AppConfig.suppliers`; неверные значения останавливают процесс с именем переменной; токен хранится в `Secret`. Compose передаёт переменные web и worker, `deploy.sh` — пробному запуску; описание переменных в `.env.example` и `deploy/env.example`.

**Files:**
- Create: `apps/api/src/config/secret.ts`
- Modify: `apps/api/src/config/config.ts` (весь файл: `SUPPLIER_ENV_INDEXES`, `SupplierCredentials`, `AppConfig.suppliers`)
- Test: `apps/api/src/config/config.spec.ts` (весь файл)
- Modify: `.env.example`, `deploy/env.example`, `deploy/compose.yaml`, `deploy/deploy.sh` (весь файл каждый)

**Interfaces:**
- Consumes (этап 1): `EnvSchema`, `ConfigValidationError`, `loadConfigOrExit`; Compose-якорь `x-app`; `candidate_runtime` в `deploy.sh`.
- Produces: `Secret` (`reveal()`; `toString`, `toJSON`, `util.inspect` → `[redacted]`); `SUPPLIER_ENV_INDEXES` (1–9); `SupplierCredentials` (`baseUrl` без завершающего `/`, `token: Secret`); `AppConfig.suppliers: ReadonlyMap<number, SupplierCredentials>`; сообщения `must be set together with …`, `must be an https:// URL (http:// only for localhost) without credentials, query or fragment`, `must not contain whitespace`; якоря Compose `x-app-env`, `x-supplier-env`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/config/config.spec.ts` целиком на:

```ts
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigValidationError, loadConfig, loadConfigOrExit } from './config.js';

/** The one variable without a default; every test that expects success sets it. */
const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';

describe('loadConfig', () => {
  it('applies defaults when only the required variable is set', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: 3000,
      LOG_LEVEL: 'info',
      WORKER_HEARTBEAT_MS: 15_000,
      DATABASE_URL,
      DATABASE_POOL_MAX: 10,
      suppliers: new Map(),
    });
  });

  it('reads values from the environment and converts numbers', () => {
    const config = loadConfig({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: '8080',
      LOG_LEVEL: 'debug',
      WORKER_HEARTBEAT_MS: '5000',
      DATABASE_URL: 'postgresql://user:pass@db.internal:5432/amin?sslmode=require',
      DATABASE_POOL_MAX: '4',
    });

    expect(config).toEqual({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: 8080,
      LOG_LEVEL: 'debug',
      WORKER_HEARTBEAT_MS: 5000,
      DATABASE_URL: 'postgresql://user:pass@db.internal:5432/amin?sslmode=require',
      DATABASE_POOL_MAX: 4,
      suppliers: new Map(),
    });
  });

  it('takes the admin bundle directory when set and rejects an empty one', () => {
    expect(loadConfig({ DATABASE_URL, ADMIN_DIST_DIR: '/srv/admin' })).toMatchObject({
      ADMIN_DIST_DIR: '/srv/admin',
    });
    expect(loadConfig({ DATABASE_URL }).ADMIN_DIST_DIR).toBeUndefined();
    expect(() => loadConfig({ DATABASE_URL, ADMIN_DIST_DIR: '' })).toThrow(ConfigValidationError);
  });

  it('takes the heartbeat file path when set and rejects an empty one', () => {
    expect(loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_FILE: '/run/amin/alive' })).toMatchObject({
      WORKER_HEARTBEAT_FILE: '/run/amin/alive',
    });
    expect(loadConfig({ DATABASE_URL }).WORKER_HEARTBEAT_FILE).toBeUndefined();
    expect(() => loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_FILE: '' })).toThrow(
      ConfigValidationError,
    );
  });

  it('ignores variables it does not know and leaves the input untouched', () => {
    const env = { DATABASE_URL, PORT: '3001', PATH: '/usr/bin', SUPPLIER_1_XMLGATE_TOKEN: 'xml' };

    const config = loadConfig(env);

    expect(config).not.toHaveProperty('PATH');
    expect(config).not.toHaveProperty('SUPPLIER_1_XMLGATE_TOKEN');
    expect(config.suppliers.size).toBe(0);
    expect(env).toEqual({
      DATABASE_URL,
      PORT: '3001',
      PATH: '/usr/bin',
      SUPPLIER_1_XMLGATE_TOKEN: 'xml',
    });
  });

  it('names every invalid variable in one error', () => {
    const load = () => loadConfig({ NODE_ENV: 'prod', PORT: 'abc', LOG_LEVEL: 'loud' });

    expect(load).toThrow(ConfigValidationError);
    expect(load).toThrow(/NODE_ENV/);
    expect(load).toThrow(/PORT/);
    expect(load).toThrow(/LOG_LEVEL/);
    expect(load).toThrow(/DATABASE_URL/);
  });

  it.each(['0', '65536', '-1', '80.5', ''])('rejects PORT=%j', (port) => {
    expect(() => loadConfig({ DATABASE_URL, PORT: port })).toThrow(/PORT/);
  });

  it('rejects an empty HOST', () => {
    expect(() => loadConfig({ DATABASE_URL, HOST: '' })).toThrow(/HOST/);
  });

  it.each(['0', '-5', '1.5', 'soon', '', '999', '3600001'])(
    'rejects WORKER_HEARTBEAT_MS=%j',
    (value) => {
      expect(() => loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_MS: value })).toThrow(
        /WORKER_HEARTBEAT_MS/,
      );
    },
  );

  it.each([
    ['1000', 1000],
    ['3600000', 3_600_000],
  ])('accepts WORKER_HEARTBEAT_MS=%j, the edge of the allowed range', (value, expected) => {
    expect(loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_MS: value }).WORKER_HEARTBEAT_MS).toBe(
      expected,
    );
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it.each([
    '',
    'amin',
    'mysql://amin@127.0.0.1/amin',
    'postgres://',
    'postgres://with space',
    'postgres://[::1',
  ])('rejects DATABASE_URL=%j', (value) => {
    expect(() => loadConfig({ DATABASE_URL: value })).toThrow(/DATABASE_URL/);
  });

  it.each(['0', '101', '2.5', 'many', ''])('rejects DATABASE_POOL_MAX=%j', (value) => {
    expect(() => loadConfig({ DATABASE_URL, DATABASE_POOL_MAX: value })).toThrow(
      /DATABASE_POOL_MAX/,
    );
  });
});

describe('loadConfig: supplier credentials', () => {
  /** Recognisable in any output it leaks into. */
  const TOKEN = 'fake-token-LEAKCHECK-1';
  const BASE_URL = 'https://samo.example.test/samo';

  /** The message of the ConfigValidationError the environment produces. */
  function failure(env: NodeJS.ProcessEnv): string {
    try {
      loadConfig({ DATABASE_URL, ...env });
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigValidationError);
      return (error as Error).message;
    }
    throw new Error('the environment was accepted');
  }

  it('takes a supplier whose address and token are both set, by its number', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_2_BASE_URL: BASE_URL,
      SUPPLIER_2_API_TOKEN: TOKEN,
      SUPPLIER_9_BASE_URL: 'https://10.0.0.5:8443',
      SUPPLIER_9_API_TOKEN: 'other-token',
    });

    expect([...config.suppliers.keys()]).toEqual([2, 9]);
    expect(config.suppliers.get(2)?.baseUrl).toBe(BASE_URL);
    expect(config.suppliers.get(2)?.token.reveal()).toBe(TOKEN);
    expect(config.suppliers.get(9)?.baseUrl).toBe('https://10.0.0.5:8443');
  });

  it.each([
    ['https://online.kz.kompastour.com/', 'https://online.kz.kompastour.com'],
    ['https://booking.crystalbay.com', 'https://booking.crystalbay.com'],
    ['HTTPS://Samo.Example.TEST:443/samo//', 'https://samo.example.test/samo'],
    ['http://127.0.0.1:1234/samo', 'http://127.0.0.1:1234/samo'],
    ['http://localhost:1234/', 'http://localhost:1234'],
    ['http://[::1]:1234/samo', 'http://[::1]:1234/samo'],
  ])('keeps the address %j as %j, without the trailing slash', (value, expected) => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: value,
      SUPPLIER_1_API_TOKEN: TOKEN,
    });

    expect(config.suppliers.get(1)?.baseUrl).toBe(expected);
  });

  it('treats an empty variable as unset: the supplier is simply not configured', () => {
    const config = loadConfig({ DATABASE_URL, SUPPLIER_1_BASE_URL: '', SUPPLIER_1_API_TOKEN: '' });

    expect(config.suppliers.size).toBe(0);
  });

  it('ignores the XML Gate token', () => {
    const config = loadConfig({ DATABASE_URL, SUPPLIER_1_XMLGATE_TOKEN: TOKEN });

    expect(config.suppliers.size).toBe(0);
  });

  it('refuses an address without its token, and a token without its address', () => {
    const message = failure({
      SUPPLIER_1_BASE_URL: BASE_URL,
      SUPPLIER_2_API_TOKEN: TOKEN,
    });

    expect(message).toMatch(
      /must be set together with SUPPLIER_1_BASE_URL[\s\S]*at SUPPLIER_1_API_TOKEN/,
    );
    expect(message).toMatch(
      /must be set together with SUPPLIER_2_API_TOKEN[\s\S]*at SUPPLIER_2_BASE_URL/,
    );
    expect(message).not.toContain(TOKEN);
    expect(message).not.toContain('samo.example.test');
  });

  it.each([
    'samo.example.test/samo',
    '/samo',
    'ftp://samo.example.test/samo',
    'http://samo.example.test/LEAKCHECK',
    'http://10.0.0.5:8080/LEAKCHECK',
    'https://user:LEAKCHECK@samo.example.test/samo',
    'https://samo.example.test/samo?LEAKCHECK=1',
    'https://samo.example.test/samo?',
    'https://samo.example.test/samo#LEAKCHECK',
    'https://samo.example.test/LEAK CHECK',
    ' https://samo.example.test/LEAKCHECK',
    'https://',
  ])('refuses the address %j, naming the variable but not the value', (value) => {
    const message = failure({ SUPPLIER_3_BASE_URL: value, SUPPLIER_3_API_TOKEN: TOKEN });

    expect(message).toMatch(
      /must be an https:\/\/ URL \(http:\/\/ only for localhost\) without credentials, query or fragment[\s\S]*at SUPPLIER_3_BASE_URL/,
    );
    expect(message).not.toContain('LEAK');
    expect(message).not.toContain(TOKEN);
  });

  it.each(['LEAKCHECK token', ' LEAKCHECK', 'LEAKCHECK\n', 'LEAK\tCHECK'])(
    'refuses the token %j, naming the variable but not the value',
    (token) => {
      const message = failure({ SUPPLIER_4_BASE_URL: BASE_URL, SUPPLIER_4_API_TOKEN: token });

      expect(message).toMatch(/must not contain whitespace[\s\S]*at SUPPLIER_4_API_TOKEN/);
      expect(message).not.toContain('LEAK');
    },
  );

  it('reports supplier problems together with the other variables', () => {
    const message = failure({ PORT: 'abc', SUPPLIER_1_API_TOKEN: TOKEN });

    expect(message).toMatch(/PORT/);
    expect(message).toMatch(/SUPPLIER_1_BASE_URL/);
  });

  it('never shows the token when the configuration is printed or serialized', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: BASE_URL,
      SUPPLIER_1_API_TOKEN: TOKEN,
    });
    const credentials = config.suppliers.get(1)!;

    expect(JSON.stringify({ ...credentials })).not.toContain(TOKEN);
    expect(inspect(config, { depth: 10 })).not.toContain(TOKEN);
    expect(String(credentials.token)).toBe('[redacted]');
    expect(JSON.stringify(credentials.token)).toBe('"[redacted]"');
  });
});

describe('loadConfigOrExit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the config when the environment is valid', () => {
    expect(loadConfigOrExit({ DATABASE_URL, PORT: '4000' }).PORT).toBe(4000);
  });

  it('prints the problem to stderr and exits with code 1 when it is not', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() => loadConfigOrExit({ DATABASE_URL, PORT: 'abc' })).toThrow('process.exit called');

    expect(exit).toHaveBeenCalledWith(1);
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stderr.mock.calls[0]?.[0]).toMatch(/Invalid environment configuration:[\s\S]*PORT/);
  });

  it('names a bad supplier variable on stderr without its value', () => {
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() =>
      loadConfigOrExit({
        DATABASE_URL,
        SUPPLIER_1_BASE_URL: 'https://samo.example.test',
        SUPPLIER_1_API_TOKEN: 'fake LEAKCHECK',
      }),
    ).toThrow('process.exit called');

    expect(stderr.mock.calls[0]?.[0]).toMatch(/SUPPLIER_1_API_TOKEN/);
    expect(stderr.mock.calls[0]?.[0]).not.toMatch(/LEAKCHECK/);
  });
});
```

Каждое отвергнутое значение несёт метку `LEAK`; тест проверяет, что её нет в сообщении.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. В `config.spec.ts` падают 32 теста: у результата ещё нет `suppliers` (`TypeError: Cannot read properties of undefined (reading 'size')`, то же для `'get'` и `'keys'`; `AssertionError: expected { NODE_ENV: 'production', …(6) } to deeply equal { NODE_ENV: 'production', …(7) }` и то же для `'development'`), неверные переменные поставщика пока принимаются (`Error: the environment was accepted`, `AssertionError: expected [Function] to throw an error`, `expected 'Invalid environment configuration:\n✖…' to match /SUPPLIER_1_BASE_URL/`). Строки `Test Files  1 failed | 43 passed (44)` и `Tests  32 failed | 493 passed (525)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/config/secret.ts`:

```ts
import { inspect } from 'node:util';

const REDACTED = '[redacted]';

/**
 * A credential held in memory. Whatever prints it — a log line (JSON), a template string,
 * `console.log`, an assertion message — shows `[redacted]`; only `reveal()` gives the value, and
 * only the code that sends it to its owner calls that.
 */
export class Secret {
  readonly #value: string;

  constructor(value: string) {
    this.#value = value;
  }

  reveal(): string {
    return this.#value;
  }

  toString(): string {
    return REDACTED;
  }

  toJSON(): string {
    return REDACTED;
  }

  [inspect.custom](): string {
    return `Secret(${REDACTED})`;
  }
}
```

Замените содержимое `apps/api/src/config/config.ts` целиком на:

```ts
import * as z from 'zod';
import { Secret } from './secret.js';

const NODE_ENVS = ['development', 'test', 'production'] as const;
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/**
 * Every environment variable the web and worker processes read.
 * Parsed once at startup; the rest of the code receives the typed result.
 * The web role validates worker-only variables too, on purpose: one schema, fail fast.
 */
export const EnvSchema = z.object({
  /**
   * Defaults to production: a deployment that forgets the variable must get the strict
   * behaviour, not the developer conveniences. `pnpm dev` sets `development` itself.
   */
  NODE_ENV: z.enum(NODE_ENVS).default('production'),
  /** Interface the HTTP server binds to. Containers must set 0.0.0.0. */
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  /**
   * How often the worker process reports that it is alive, in milliseconds: from one second
   * to one hour. A value outside that range is a typo or a mix-up of units.
   */
  WORKER_HEARTBEAT_MS: z.coerce.number().int().min(1_000).max(3_600_000).default(15_000),
  /**
   * File the worker rewrites on every heartbeat with the current time. A container health check
   * (part 7) looks at its age. Unset: no file is written.
   */
  WORKER_HEARTBEAT_FILE: z.string().min(1).optional(),
  /**
   * Directory of the built admin panel (`apps/admin/dist`). Unset: that directory is used when it
   * has been built, and the API alone is served when it has not (development, where Vite serves
   * the panel). Set: the bundle must be there, or the web process does not start.
   */
  ADMIN_DIST_DIR: z.string().min(1).optional(),
  /** PostgreSQL connection URL. No default: every environment names its database explicitly. */
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    hostname: /.+/,
    error: 'must be a postgres:// URL with a host',
  }),
  /**
   * Most connections one process keeps open. Web and worker both count against the server's
   * connection limit, so the sum over all processes must stay below it.
   */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
});

/**
 * `N` of `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN`. The suppliers table refers to a
 * supplier's variables by it (`env_index`, the same range).
 */
export const SUPPLIER_ENV_INDEXES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const supplierBaseUrlVariable = (n: number) => `SUPPLIER_${n}_BASE_URL`;
const supplierTokenVariable = (n: number) => `SUPPLIER_${n}_API_TOKEN`;

/** Where and with what a supplier's API is called. Only the supplier client reads the token. */
export interface SupplierCredentials {
  /** Absolute http(s) URL of the supplier's SAMO installation, without a trailing slash. */
  readonly baseUrl: string;
  readonly token: Secret;
}

/** Compose passes a variable the server's .env leaves out as an empty string: the same as unset. */
const unsetWhenEmpty = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

/** Hosts a plain-http address is allowed for: this machine only (the test SAMO server). */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost']);

/**
 * The installation's address, the one place the token is sent to: https, a host, an optional
 * path. The token travels in the query string, so plain http is refused except on this machine
 * (spec, section 12: HTTPS for everything). A user name or password, a query or a fragment would
 * be sent along with every request or silently dropped, so they are refused rather than guessed
 * about. The trailing slash is cut: the client appends `/export/default.php`.
 */
const SupplierBaseUrlSchema = z
  .string()
  .refine(
    (value) => {
      if (/[\s?#]/.test(value) || !URL.canParse(value)) return false;
      const url = new URL(value);
      return (
        (url.protocol === 'https:' ||
          (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname))) &&
        url.hostname !== '' &&
        url.username === '' &&
        url.password === ''
      );
    },
    {
      error:
        'must be an https:// URL (http:// only for localhost) without credentials, query or fragment',
    },
  )
  .transform((value) => {
    const url = new URL(value);
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  });

const SupplierTokenSchema = z
  .string()
  .regex(/^\S+$/, { error: 'must not contain whitespace' })
  .transform((value) => new Secret(value));

/**
 * `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN` for every N: both set, or both unset
 * (the supplier is then "not configured"). Messages name the variable, never its value.
 * `SUPPLIER_<N>_XMLGATE_TOKEN` is not read: XML Gate is not used.
 */
const SupplierEnvSchema = z
  .object(
    Object.fromEntries(
      SUPPLIER_ENV_INDEXES.flatMap((n) => [
        [supplierBaseUrlVariable(n), unsetWhenEmpty(SupplierBaseUrlSchema)],
        [supplierTokenVariable(n), unsetWhenEmpty(SupplierTokenSchema)],
      ]),
    ),
  )
  .superRefine((vars, ctx) => {
    for (const n of SUPPLIER_ENV_INDEXES) {
      const [urlName, tokenName] = [supplierBaseUrlVariable(n), supplierTokenVariable(n)];
      const hasUrl = vars[urlName] !== undefined;
      const hasToken = vars[tokenName] !== undefined;
      if (hasUrl === hasToken) continue;
      ctx.addIssue({
        code: 'custom',
        path: [hasUrl ? tokenName : urlName],
        message: `must be set together with ${hasUrl ? urlName : tokenName}`,
      });
    }
  })
  .transform((vars): ReadonlyMap<number, SupplierCredentials> => {
    const configured = new Map<number, SupplierCredentials>();
    for (const n of SUPPLIER_ENV_INDEXES) {
      const baseUrl = vars[supplierBaseUrlVariable(n)];
      const token = vars[supplierTokenVariable(n)];
      if (typeof baseUrl === 'string' && token instanceof Secret) {
        configured.set(n, { baseUrl, token });
      }
    }
    return configured;
  });

export type AppConfig = z.infer<typeof EnvSchema> & {
  /** Credentials of every configured supplier by its N; an unconfigured one is absent. */
  suppliers: ReadonlyMap<number, SupplierCredentials>;
};

export class ConfigValidationError extends Error {
  override readonly name = 'ConfigValidationError';
}

/** Throws ConfigValidationError listing every invalid variable. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = EnvSchema.safeParse(env);
  const suppliers = SupplierEnvSchema.safeParse(env);
  if (!result.success || !suppliers.success) {
    const issues = [...(result.error?.issues ?? []), ...(suppliers.error?.issues ?? [])];
    throw new ConfigValidationError(
      `Invalid environment configuration:\n${z.prettifyError(new z.ZodError(issues))}`,
    );
  }
  return { ...result.data, suppliers: suppliers.data };
}

/** For process entrypoints: a readable message and exit code 1 instead of a stack trace. */
export function loadConfigOrExit(env: NodeJS.ProcessEnv = process.env): AppConfig {
  try {
    return loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  44 passed (44)` и `Tests  525 passed (525)`.

- [ ] **Step 5: Окружение, Compose и выкладка**

Замените содержимое `.env.example` целиком на:

```bash
# Copy to .env and fill in real values. .env is git-ignored.

# Suppliers (SAMO Online API). N of SUPPLIER_<N>_* is the supplier's env_index in the database.
# Set the address and the token together, or neither: a supplier without them is "not configured"
# and takes no part in searches; one without the other stops the process at start (an older .env
# with an address but an empty token: comment the address out). The address is https:// (http://
# only for localhost) without credentials, query or fragment. A token with anything but letters,
# digits, -, _ and . goes in single quotes: SUPPLIER_1_API_TOKEN='a$b&c' (deploy.sh and Compose
# would expand $ otherwise). The supplier binds the token to the server's IP.
# XML Gate is not used: SUPPLIER_<N>_XMLGATE_TOKEN is ignored.

# Supplier 1 — Kompas Tour
# SUPPLIER_1_BASE_URL=https://online.kz.kompastour.com/
# SUPPLIER_1_API_TOKEN=

# Supplier 2 — Crystal Bay Vietnam
# SUPPLIER_2_BASE_URL=https://booking.crystalbay.com/
# SUPPLIER_2_API_TOKEN=

# Application (apps/api).
# PostgreSQL connection URL; required. This value matches the development database of `pnpm db:up`
DATABASE_URL=postgres://amin:amin@127.0.0.1:55432/amin

# Every line below shows the default; uncomment to change it.
# NODE_ENV is not set in this file: `pnpm dev` runs with NODE_ENV=development, and a
# deployment sets it in its own environment (when unset, the application assumes production).
# Interface the HTTP server binds to. Containers must use 0.0.0.0
# HOST=127.0.0.1
# Port the HTTP server listens on (1–65535)
# PORT=3000
# One of: fatal, error, warn, info, debug, trace, silent
# LOG_LEVEL=info
# How often the worker reports that it is alive, in milliseconds (1000 to 3600000)
# WORKER_HEARTBEAT_MS=15000
# File the worker rewrites on every heartbeat with the current time; a container health check
# looks at its age. Unset: no file is written
# WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive
# Directory of the built admin panel. Unset: apps/admin/dist when it has been built, the API only
# when it has not. Set: the web process refuses to start if index.html is not there
# ADMIN_DIST_DIR=/app/apps/admin/dist
# Most database connections one process keeps open (1 to 100)
# DATABASE_POOL_MAX=10
```

Замените содержимое `deploy/env.example` целиком на:

```text
# /opt/amin/.env on the server (created by setup-server.sh, readable by root and the deploy user
# only). Never commit the real file.

# Public host name of the admin panel; Caddy gets its certificate for it.
DOMAIN=admin.example.com
# PostgreSQL password: letters and digits only (it goes into a connection URL).
POSTGRES_PASSWORD=
# Images: deploy.sh writes both on every deploy (the workflow passes them); never edit by hand.
# APP_IMAGE=ghcr.io/kubatbek-a/amintravel:<commit>
# CADDY_IMAGE=ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0
# LOG_LEVEL=info

# Suppliers (SAMO Online API): web and worker get them. The address and the token together, or
# neither (the supplier is then "not configured"); one without the other stops both processes.
# The address is https://. deploy.sh runs this file as bash and Compose expands $ in values: a token
# with anything but letters, digits, -, _ and . goes in single quotes (SUPPLIER_1_API_TOKEN='a$b&c').
# N is the supplier's env_index: 1 — Kompas, 2 — Crystal Bay.
# SUPPLIER_1_BASE_URL=https://online.kz.kompastour.com/
# SUPPLIER_1_API_TOKEN=
# SUPPLIER_2_BASE_URL=https://booking.crystalbay.com/
# SUPPLIER_2_API_TOKEN=
```

Замените содержимое `deploy/compose.yaml` целиком на:

```yaml
# Production stack on the server (/opt/amin): Caddy in front, web and worker from the application
# image, migrations as a one-off step before them, PostgreSQL with its data in a volume.
# Values come from /opt/amin/.env (see deploy/env.example); `deploy.sh` sets APP_IMAGE.
name: amin

x-app-env: &app-env
  DATABASE_URL: postgres://amin:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is not set}@db:5432/amin
  LOG_LEVEL: ${LOG_LEVEL:-info}

# Supplier addresses and tokens: web and worker only, the migration step has no use for them. A
# variable missing from .env arrives empty, which the application reads as unset.
x-supplier-env: &supplier-env
  SUPPLIER_1_BASE_URL: ${SUPPLIER_1_BASE_URL:-}
  SUPPLIER_1_API_TOKEN: ${SUPPLIER_1_API_TOKEN:-}
  SUPPLIER_2_BASE_URL: ${SUPPLIER_2_BASE_URL:-}
  SUPPLIER_2_API_TOKEN: ${SUPPLIER_2_API_TOKEN:-}

# deploy.sh starts the release check under these same settings (candidate_runtime): keep the two in step.
x-app: &app
  image: ${APP_IMAGE:?APP_IMAGE is not set}
  restart: unless-stopped
  # Nothing in the application writes to disk except /tmp (the worker's heartbeat file).
  read_only: true
  tmpfs:
    - /tmp
  cap_drop:
    - ALL
  security_opt:
    - no-new-privileges:true
  environment: *app-env
  logging: &logging
    driver: json-file
    options:
      max-size: 10m
      max-file: '5'

services:
  db:
    image: postgres:18.6
    restart: unless-stopped
    environment:
      POSTGRES_USER: amin
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is not set}
      POSTGRES_DB: amin
    volumes:
      - db:/var/lib/postgresql
    # Docker's default of 64 MB is too small for PostgreSQL's parallel queries.
    shm_size: 256m
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -h 127.0.0.1 -U amin -d amin']
      interval: 5s
      timeout: 3s
      retries: 12
    # PostgreSQL finishes its checkpoint before it stops.
    stop_grace_period: 60s
    logging: *logging

  migrate:
    <<: *app
    command: ['node', 'dist/migrate.js']
    restart: 'no'
    depends_on:
      db:
        condition: service_healthy

  web:
    <<: *app
    environment:
      <<: [*app-env, *supplier-env]
    depends_on:
      migrate:
        condition: service_completed_successfully
    healthcheck:
      # Ready = the database answers. 8 s timeout: the readiness check itself may take up to ~7 s
      # when the pool is exhausted; three misses in a row before the container counts as unhealthy.
      test:
        - CMD
        - node
        - -e
        - "fetch('http://127.0.0.1:3000/api/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
      interval: 10s
      timeout: 8s
      retries: 3
      start_period: 20s
    # The web process waits up to 8 s for requests in flight, then closes the pool.
    stop_grace_period: 20s

  worker:
    <<: *app
    command: ['node', 'dist/worker.js']
    environment:
      <<: [*app-env, *supplier-env]
      WORKER_HEARTBEAT_FILE: /tmp/amin-worker-alive
    healthcheck:
      # Alive = the heartbeat file was rewritten within the last minute (every 15 s by default).
      test:
        - CMD
        - node
        - -e
        - "process.exit(Date.now() - require('fs').statSync('/tmp/amin-worker-alive').mtimeMs < 60000 ? 0 : 1)"
      interval: 15s
      timeout: 5s
      retries: 3
      start_period: 30s
    # A running job gets 15 s to finish (pg-boss), then the pool closes.
    stop_grace_period: 20s
    depends_on:
      migrate:
        condition: service_completed_successfully

  caddy:
    image: ${CADDY_IMAGE:?CADDY_IMAGE is not set}
    restart: unless-stopped
    environment:
      DOMAIN: ${DOMAIN:?DOMAIN is not set}
      # deploy.sh sets this to a hash of the Caddyfile: a changed file recreates the container,
      # which is how Caddy (no admin endpoint) picks up a new configuration.
      CADDY_CONFIG_SHA: ${CADDY_CONFIG_SHA:-}
    ports:
      - '${HTTP_PORT:-80}:80'
      - '${HTTPS_PORT:-443}:443'
      - '${HTTPS_PORT:-443}:443/udp'
    volumes:
      # The directory, not the file: a file replaced by rename would stay the old one inside.
      - ./caddy:/etc/caddy:ro
      - caddy-data:/data
      - caddy-config:/config
    depends_on:
      web:
        condition: service_healthy
    logging: *logging

volumes:
  db:
  caddy-data:
  caddy-config:
```

Замените содержимое `deploy/deploy.sh` целиком на:

```bash
#!/usr/bin/env bash
# Deploys one release on the server:  deploy.sh <application image> [<caddy image>]
#
# The workflow uploads the release's compose.yaml, caddy/Caddyfile and deploy.sh into
# /opt/amin/incoming/ and runs incoming/deploy.sh with both images by digest
# (name:tag@sha256:…): the exact images it built, whatever the tag in the registry points to now.
# Such an image is pulled by its digest and tagged name:tag here; from then on the script, .env,
# cleanup and manual rollbacks use the tag. By hand (a manual rollback) it is
# /opt/amin/deploy.sh <name:tag of an image that is already on the server>; a plain name:tag is
# pulled only when it is missing.
#
#   1. one deploy at a time (a lock); a dropped SSH session does not stop it (hang-ups and broken
#      pipes are ignored, everything goes to deploy.log too);
#   2. takes the uploaded files in, keeping the current ones (put back however the deploy fails);
#      checks the Caddyfile;
#   3. pulls the images it does not have yet (by digest when given one);
#   4. backs up the database (custom-format pg_dump; the last 7 are kept; refused when the disk
#      cannot hold two more);
#   5. runs the migrations with the new image;
#   6. starts the new web and worker next to the running ones, under the same runtime as the stack
#      (read-only, no capabilities), and waits until both are healthy — a release that cannot start
#      or exits is refused here at once: its files are put back, the running release keeps serving
#      and its worker restarts to write back its own schedules;
#   7. switches web and worker to the new image and waits for their health checks; if that fails,
#      switches back to the previous image and files;
#   8. records the images (and the Caddyfile's hash) in .env, recreates Caddy when its
#      configuration changed, removes old images (the new and the previous one stay, for a manual
#      rollback).
#
# Migrations only ever add (README, «Сервер и деплой»): the previous release keeps working on the
# new schema, so a refused or rolled-back release needs no database rollback.
#
# Exit code 0: the new release serves; 75: another deploy is running; 3: the new release serves
# but Caddy did not start with the new configuration (see deploy.log); anything else: the previous
# release still serves with its own files (or, on the very first deploy, nothing was started).
set -euo pipefail
cd "$(dirname "$0")"
# The workflow runs the uploaded script from incoming/; the application directory is its parent.
# Only that run takes the uploaded files in; a run by hand works with the files in place.
FROM_INCOMING=0
if [ "$(basename "$PWD")" = incoming ]; then
  cd ..
  FROM_INCOMING=1
fi

NEW_IMAGE=${1:?usage: deploy.sh <app image name:tag[@sha256:digest]> [<caddy image, the same>]}
NEW_CADDY_IMAGE=${2:-}
PROJECT=${COMPOSE_PROJECT_NAME:-amin}
NETWORK="${PROJECT}_default"
# Tests shorten these; on the server the defaults apply.
CANDIDATE_TIMEOUT=${CANDIDATE_TIMEOUT:-90}
SWITCH_TIMEOUT=${SWITCH_TIMEOUT:-120}
BACKUPS_KEPT=7
RELEASE_FILES=(compose.yaml caddy/Caddyfile deploy.sh)

exec 9>.deploy.lock
flock -n 9 || { echo "deploy: another deploy is running" >&2; exit 75; }
trap '' HUP PIPE
# Only the newest 5000 lines are kept; trimmed before this run starts writing to the file.
if [ -f deploy.log ]; then
  tail -n 5000 deploy.log >deploy.log.new && mv -f deploy.log.new deploy.log
fi
# tee -p: keeps writing deploy.log when the SSH side of the pipe goes away.
exec > >(tee -p -a deploy.log) 2>&1

log() { printf '%s deploy: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

set_env() { # set_env KEY VALUE: rewrites one line of .env
  if grep -q "^$1=" .env; then
    sed -i "s|^$1=.*|$1=$2|" .env
  else
    printf '%s=%s\n' "$1" "$2" >>.env
  fi
}

set -a
# shellcheck disable=SC1091
. ./.env
set +a
PREVIOUS_IMAGE=${APP_IMAGE:-}
CADDY_IMAGE=${NEW_CADDY_IMAGE:-${CADDY_IMAGE:?CADDY_IMAGE is not set in .env and not given}}
export CADDY_IMAGE

compose() { APP_IMAGE=$1 docker compose -p "$PROJECT" --env-file .env "${@:2}"; }

candidate_env=$(mktemp)
chmod 600 "$candidate_env"
remove_candidates() {
  # Gracefully: a job the candidate worker took is finished or handed back, not left hanging.
  docker stop --time 20 "${PROJECT}-candidate-web" "${PROJECT}-candidate-worker" >/dev/null 2>&1 || true
  docker rm "${PROJECT}-candidate-web" "${PROJECT}-candidate-worker" >/dev/null 2>&1 || true
}
# Set once the new release serves: until then, however the script ends, the files are put back.
accepted=0
files_saved=0
cleanup() {
  remove_candidates
  rm -f "$candidate_env"
  if [ "$accepted" = 0 ] && [ "$files_saved" = 1 ]; then restore_files; fi
  if [ "$FROM_INCOMING" = 1 ]; then rm -rf incoming; fi
}
trap cleanup EXIT

# --- release files ------------------------------------------------------------------------------
mkdir -p previous caddy
rm -f previous/*
for file in "${RELEASE_FILES[@]}"; do
  if [ -f "$file" ]; then cp -p "$file" "previous/${file//\//_}"; fi
done
files_saved=1
restore_files() {
  for file in "${RELEASE_FILES[@]}"; do
    if [ -f "previous/${file//\//_}" ]; then cp -p "previous/${file//\//_}" "$file"; fi
  done
}
if [ "$FROM_INCOMING" = 1 ]; then
  log "taking in the release files"
  for file in "${RELEASE_FILES[@]}"; do
    mkdir -p "$(dirname "$file")"
    # Copy, then rename: a reader never sees half a file (bash keeps reading the old deploy.sh).
    cp "incoming/$file" "$file.new" || exit 1
    mv -f "$file.new" "$file"
  done
fi
refuse() {
  log "REFUSED: $*; the running release stays"
  restore_files
  exit 1
}

# --- images -------------------------------------------------------------------------------------
pull_if_missing() {
  if ! docker image inspect "$1" >/dev/null 2>&1; then
    log "pulling $1"
    docker pull --quiet "$1" >/dev/null
  fi
}
# use_image REF: name:tag@sha256:… is pulled by that digest (a tag in the registry can be moved,
# the digest names the image that was built) and tagged name:tag here; a plain name:tag is used
# as it is. Either way the rest of the script works with name:tag.
use_image() {
  pull_if_missing "$1"
  if [[ $1 == *@* ]]; then docker tag "$1" "${1%@*}"; fi
}
use_image "$NEW_IMAGE"
NEW_IMAGE=${NEW_IMAGE%@*}
use_image "$CADDY_IMAGE"
CADDY_IMAGE=${CADDY_IMAGE%@*}

log "checking the Caddy configuration"
if ! validation=$(docker run --rm -e DOMAIN="$DOMAIN" -v "$PWD/caddy:/etc/caddy:ro" "$CADDY_IMAGE" \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1); then
  printf '%s\n' "$validation" | tail -n 5
  refuse "caddy/Caddyfile is not valid"
fi
CADDY_CONFIG_SHA=$(sha256sum caddy/Caddyfile | cut -c1-16)
export CADDY_CONFIG_SHA

# --- database -----------------------------------------------------------------------------------
log "starting the database"
# Never recreated by a deploy: a change to the db service is applied by hand (README).
compose "$NEW_IMAGE" up -d --no-recreate --wait db

if [ -n "$PREVIOUS_IMAGE" ]; then
  mkdir -p backups
  # Left over by a deploy that was killed during its backup.
  rm -f backups/*.partial
  # Newest first; room for two more copies of the size of the newest is required.
  # shellcheck disable=SC2012
  last=$(ls -1t backups/before-*.dump 2>/dev/null | head -n 1 || true)
  if [ -n "$last" ]; then
    needed_kb=$(($(du -k "$last" | cut -f1) * 2))
    free_kb=$(df -Pk backups | awk 'NR == 2 { print $4 }')
    [ "$free_kb" -ge "$needed_kb" ] || refuse "not enough disk space for a database backup"
  fi
  backup="backups/before-$(date -u +%Y%m%dT%H%M%SZ).dump"
  log "backing up the database to $backup"
  if ! compose "$NEW_IMAGE" exec -T db pg_dump -U amin -d amin --format=custom >"$backup.partial"; then
    rm -f "$backup.partial"
    refuse "the database backup failed"
  fi
  mv "$backup.partial" "$backup"
  # The names are ours (no spaces); everything after the newest $BACKUPS_KEPT goes.
  # shellcheck disable=SC2012
  ls -1t backups/before-*.dump | tail -n +$((BACKUPS_KEPT + 1)) | xargs -r rm -f
fi

log "migrating with $NEW_IMAGE"
compose "$NEW_IMAGE" run --rm --no-deps migrate || refuse "the migrations failed"

# --- the new release next to the running one ----------------------------------------------------
log "checking the new release before it serves"
printf 'DATABASE_URL=postgres://amin:%s@db:5432/amin\n' "$POSTGRES_PASSWORD" >"$candidate_env"
remove_candidates
# The stack's own runtime (compose.yaml, x-app): a release that cannot run under it is refused here,
# not rolled back after the switch. AMIN_RELEASE_CHECK=1: the candidate knows it is a pre-switch
# check (stage 2 can use it for a worker that takes no jobs).
# The supplier variables are passed by name only (`-e NAME`): docker takes each value from this
# script's environment (.env above) and leaves out one that is not set, so no token is written to a
# file or shown on a command line.
candidate_runtime=(--network "$NETWORK" --env-file "$candidate_env" --read-only --tmpfs /tmp
  --cap-drop ALL --security-opt no-new-privileges:true -e LOG_LEVEL="${LOG_LEVEL:-info}"
  -e SUPPLIER_1_BASE_URL -e SUPPLIER_1_API_TOKEN -e SUPPLIER_2_BASE_URL -e SUPPLIER_2_API_TOKEN
  -e AMIN_RELEASE_CHECK=1)
docker run -d --name "${PROJECT}-candidate-web" "${candidate_runtime[@]}" "$NEW_IMAGE" >/dev/null
docker run -d --name "${PROJECT}-candidate-worker" "${candidate_runtime[@]}" \
  -e WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive "$NEW_IMAGE" node dist/worker.js >/dev/null
web_ready() {
  docker exec "${PROJECT}-candidate-web" node -e \
    "fetch('http://127.0.0.1:3000/api/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" \
    >/dev/null 2>&1
}
worker_alive() { docker exec "${PROJECT}-candidate-worker" test -f /tmp/amin-worker-alive >/dev/null 2>&1; }
candidates_running() {
  local role
  for role in web worker; do
    [ "$(docker inspect -f '{{.State.Running}}' "${PROJECT}-candidate-$role" 2>/dev/null)" = true ] || return 1
  done
}
refuse_candidates() { # refuse_candidates REASON: the new release is not taken; the running one stays
  local role
  for role in web worker; do
    echo "--- last lines of the new $role:"
    docker logs --tail 30 "${PROJECT}-candidate-$role" 2>&1 || true
  done
  remove_candidates
  restore_files
  if [ -n "$PREVIOUS_IMAGE" ]; then
    # The candidate worker wrote its schedules at start; the running worker writes its own back.
    compose "$PREVIOUS_IMAGE" restart worker >/dev/null 2>&1 || true
  fi
  refuse "$1"
}
deadline=$((SECONDS + CANDIDATE_TIMEOUT))
until web_ready && worker_alive; do
  # Fail fast: a candidate that exited will not become healthy.
  candidates_running || refuse_candidates "the new release stopped during the check"
  if [ $SECONDS -ge $deadline ]; then
    refuse_candidates "the new release did not become healthy within ${CANDIDATE_TIMEOUT}s"
  fi
  sleep 2
done
remove_candidates

# --- switch -------------------------------------------------------------------------------------
log "switching web and worker to $NEW_IMAGE"
if ! compose "$NEW_IMAGE" up -d --no-deps --wait --wait-timeout "$SWITCH_TIMEOUT" web worker; then
  restore_files
  if [ -n "$PREVIOUS_IMAGE" ]; then
    log "ROLLING BACK to $PREVIOUS_IMAGE: the new release did not stay healthy"
    compose "$PREVIOUS_IMAGE" up -d --no-deps --wait --wait-timeout 300 web worker
  fi
  exit 1
fi

# The new images are the current ones from now on, for every later `docker compose` command too.
set_env APP_IMAGE "$NEW_IMAGE"
set_env CADDY_IMAGE "$CADDY_IMAGE"
# Recorded too: a `docker compose up` by hand then leaves Caddy as it is.
set_env CADDY_CONFIG_SHA "$CADDY_CONFIG_SHA"
accepted=1
# Recreated only when its image or the Caddyfile changed (CADDY_CONFIG_SHA); the configuration was
# checked above.
if ! compose "$NEW_IMAGE" up -d --no-deps --wait caddy; then
  log "the new release serves, but Caddy did not start with the new configuration: see above"
  exit 3
fi

repository=${NEW_IMAGE%:*}
docker image ls "$repository" --format '{{.Repository}}:{{.Tag}}' |
  grep -v -x -F -e "$NEW_IMAGE" -e "${PREVIOUS_IMAGE:-none}" | xargs -r docker image rm >/dev/null 2>&1 || true
# Untagged leftovers (a Caddy image replaced by a newer build of the same tag).
docker image prune -f >/dev/null 2>&1 || true
log "done: $NEW_IMAGE serves"
```

Проверьте, что получает каждый сервис (подставные значения; стек не запускается, токен не печатается):

```bash
APP_IMAGE=app CADDY_IMAGE=caddy DOMAIN=admin.example.test POSTGRES_PASSWORD=dummy \
  SUPPLIER_1_BASE_URL=https://samo.example.test SUPPLIER_1_API_TOKEN=fake-token \
  docker compose -f deploy/compose.yaml --env-file /dev/null config --format json | node -e "
const { services } = JSON.parse(require('fs').readFileSync(0, 'utf8'));
for (const name of ['migrate', 'web', 'worker']) {
  console.log(name + ': ' + Object.keys(services[name].environment).sort().join(' '));
}
console.log('web SUPPLIER_1_BASE_URL: ' + services.web.environment.SUPPLIER_1_BASE_URL);
console.log('worker SUPPLIER_2_BASE_URL: ' + JSON.stringify(services.worker.environment.SUPPLIER_2_BASE_URL));
"; echo "exit: $?"; bash -n deploy/deploy.sh && echo "deploy.sh: syntax ok"
```

Expected (построчно):

```
migrate: DATABASE_URL LOG_LEVEL
web: DATABASE_URL LOG_LEVEL SUPPLIER_1_API_TOKEN SUPPLIER_1_BASE_URL SUPPLIER_2_API_TOKEN SUPPLIER_2_BASE_URL
worker: DATABASE_URL LOG_LEVEL SUPPLIER_1_API_TOKEN SUPPLIER_1_BASE_URL SUPPLIER_2_API_TOKEN SUPPLIER_2_BASE_URL WORKER_HEARTBEAT_FILE
web SUPPLIER_1_BASE_URL: https://samo.example.test
worker SUPPLIER_2_BASE_URL: ""
exit: 0
deploy.sh: syntax ok
```

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  525 passed (525)`.

- [ ] **Step 7: Коммит**

```bash
git add .env.example deploy apps/api/src/config
git commit -m "feat(suppliers): supplier addresses and tokens from the environment"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Схемы значений SAMO


Схемы zod для значений, которые SAMO присылает в разных видах: флаг, целое, десятичное, дата, список; флаг и дата — кодеки, которые дают и вид для запроса.

**Files:**
- Create: `apps/api/src/suppliers/samo/samo-codecs.ts`
- Test: `apps/api/src/suppliers/samo/samo-codecs.spec.ts`

**Interfaces:**
- Consumes: zod 4 (`z.codec`, `z.encode`, `z.iso.date`).
- Produces: `samoBoolean` (кодек: `true/false`, `1/0`, `"1"/"0"/""` ↔ `boolean`, в запрос `1`/`0`), `samoOptionalBoolean`, `samoInteger`, `samoDecimal`, `samoDate` (кодек `YYYYMMDD` ↔ `YYYY-MM-DD`), `samoOptional(schema)` (нет, `null`, `""` → `undefined`), `samoList(item)`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/src/suppliers/samo/samo-codecs.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import {
  samoBoolean,
  samoDate,
  samoDecimal,
  samoInteger,
  samoList,
  samoOptional,
  samoOptionalBoolean,
} from './samo-codecs.js';

/**
 * Values below are taken from the examples of the SAMO documentation
 * (docs/discovery/samples/samo-docs/); the file each comes from is named in the test.
 */
describe('samoBoolean', () => {
  it('reads the older JSON form: "1" is yes, "" is no (SearchTour_PRICES, release 2025.09 "before")', () => {
    const before = { momentConfirm: '1', stats: '1', stopSale: '', stopSpog: '1', bron: '' };

    expect(z.record(z.string(), samoBoolean).parse(before)).toEqual({
      momentConfirm: true,
      stats: true,
      stopSale: false,
      stopSpog: true,
      bron: false,
    });
  });

  it('reads true/false (SearchTour_PRICES, release 2025.09 "after"; SearchTour_ALL, 2025.11)', () => {
    expect(samoBoolean.parse(true)).toBe(true);
    expect(samoBoolean.parse(false)).toBe(false);
  });

  it('reads 1/0 as numbers and "0" as a string (the XML form, carried over to JSON)', () => {
    expect(samoBoolean.parse(1)).toBe(true);
    expect(samoBoolean.parse(0)).toBe(false);
    expect(samoBoolean.parse('0')).toBe(false);
  });

  it.each([2, '2', 'true', 'yes', null, undefined, {}])('rejects %j', (value) => {
    expect(samoBoolean.safeParse(value).success).toBe(false);
  });

  it('encodes a flag for a request as 1 or 0 (FREIGHT=1)', () => {
    expect(z.encode(samoBoolean, true)).toBe(1);
    expect(z.encode(samoBoolean, false)).toBe(0);
  });
});

describe('samoOptionalBoolean', () => {
  it('reads an absent or null flag as undefined and still reads "" as no', () => {
    const schema = z.object({ selected: samoOptionalBoolean });

    expect(schema.parse({})).toEqual({ selected: undefined });
    expect(schema.parse({ selected: null })).toEqual({ selected: undefined });
    expect(schema.parse({ selected: '' })).toEqual({ selected: false });
    expect(schema.parse({ selected: '1' })).toEqual({ selected: true });
  });
});

describe('samoInteger', () => {
  it('reads a string of digits (SearchTour_TOWNFROMS: "id":"2") and a number (PRICES_COMPACT: "hotelKey": 30542)', () => {
    expect(samoInteger.parse('2')).toBe(2);
    expect(samoInteger.parse('1895')).toBe(1895);
    expect(samoInteger.parse(30542)).toBe(30542);
    expect(samoInteger.parse('-1')).toBe(-1);
  });

  it.each(['', ' 2', '2.5', 2.5, '1e3', '0x10', '9007199254740993', Number.NaN, null, true])(
    'rejects %j',
    (value) => {
      expect(samoInteger.safeParse(value).success).toBe(false);
    },
  );
});

describe('samoDecimal', () => {
  it('reads a number (PRICES_COMPACT: "price": 2753.72) and a numeric string (PRICES: externalCancelPenalty "800")', () => {
    expect(samoDecimal.parse(2753.72)).toBe(2753.72);
    expect(samoDecimal.parse('800')).toBe(800);
    expect(samoDecimal.parse('601.50')).toBe(601.5);
    expect(samoDecimal.parse(0)).toBe(0);
  });

  it.each(['', '18030 RUB', '601,50', '.5', '1e3', Number.POSITIVE_INFINITY, null])(
    'rejects %j',
    (value) => {
      expect(samoDecimal.safeParse(value).success).toBe(false);
    },
  );
});

describe('samoDate', () => {
  it('reads YYYYMMDD as an ISO date (PRICES_COMPACT: "checkIn": "20260417")', () => {
    expect(samoDate.parse('20260417')).toBe('2026-04-17');
    expect(samoDate.parse('20140215')).toBe('2014-02-15');
  });

  it('knows the calendar: 29 February only in a leap year', () => {
    expect(samoDate.parse('20280229')).toBe('2028-02-29');
    expect(samoDate.safeParse('20260229').success).toBe(false);
  });

  it.each(['20260230', '20261301', '20260400', '20260431', '2026-04-17', '260417', '', 20260417])(
    'rejects %j',
    (value) => {
      expect(samoDate.safeParse(value).success).toBe(false);
    },
  );

  it('encodes an ISO date for a request (CHECKIN_BEG=20140214)', () => {
    expect(z.encode(samoDate, '2014-02-14')).toBe('20140214');
  });

  it('refuses to encode a date that is not in the calendar', () => {
    expect(() => z.encode(samoDate, '2026-02-30')).toThrow();
  });
});

describe('samoOptional', () => {
  it('reads absent, null and an empty string as undefined (<latitude></latitude>)', () => {
    const schema = z.object({ latitude: samoOptional(samoDecimal) });

    expect(schema.parse({})).toEqual({ latitude: undefined });
    expect(schema.parse({ latitude: null })).toEqual({ latitude: undefined });
    expect(schema.parse({ latitude: '' })).toEqual({ latitude: undefined });
    expect(schema.parse({ latitude: '42.87' })).toEqual({ latitude: 42.87 });
  });

  it('still rejects a value of the wrong form', () => {
    expect(samoOptional(samoDate).safeParse('2026-04-17').success).toBe(false);
  });
});

describe('samoList', () => {
  it('reads the documented JSON list: an array right under the method name (SearchTour_TOWNFROMS)', () => {
    const answer = {
      SearchTour_TOWNFROMS: [
        { id: '2', name: 'Moscow', nameAlt: 'Москва', stateKey: '1895', selected: '1' },
        {
          id: '16',
          name: 'St. Peterburg',
          nameAlt: 'Санкт-Петербург',
          stateKey: '1867',
          selected: '',
        },
      ],
    };
    const item = z.object({ id: samoInteger, name: z.string(), selected: samoOptionalBoolean });

    expect(samoList(item).parse(answer.SearchTour_TOWNFROMS)).toEqual([
      { id: 2, name: 'Moscow', selected: true },
      { id: 16, name: 'St. Peterburg', selected: false },
    ]);
  });

  it('names the path of a bad element', () => {
    const result = samoList(z.object({ id: samoInteger })).safeParse([{ id: '2' }, { id: 'x' }]);

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([1, 'id']);
  });

  it('rejects the XML-style wrapper, which no JSON example shows', () => {
    expect(samoList(z.object({ id: samoInteger })).safeParse({ items: [] }).success).toBe(false);
  });
});
```

Значения взяты из примеров документации; файл-источник назван в имени теста.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. `samo-codecs.spec.ts` не загружается: `Error: Cannot find module './samo-codecs.js' imported from …/apps/api/src/suppliers/samo/samo-codecs.spec.ts`. Строки `Test Files  1 failed | 44 passed (45)` и `Tests  525 passed (525)`.

- [ ] **Step 3: Написать схемы**

Создайте `apps/api/src/suppliers/samo/samo-codecs.ts`:

```ts
import * as z from 'zod';

/**
 * Schemas for the values SAMO Online API sends, as `docs/discovery/06-samo-api-reference.md`
 * (section 1) describes them. The same field comes in several forms depending on the method, the
 * SAMO version and its settings, so each schema accepts every documented form and yields one
 * type. Where a value also goes into a request (dates, flags), the schema is a codec:
 * `z.encode(schema, value)` gives the request form.
 */

/**
 * A flag: `true`/`false` (JSON since 2025.11 and in `SearchTour_PRICES_COMPACT`), `1`/`0`
 * (XML), `"1"`/`"0"`/`""` (JSON of the older format, where an empty string means "no").
 * Encoded as `1`/`0`, the form request parameters take (`FREIGHT=1`).
 */
export const samoBoolean = z.codec(
  z.union([z.boolean(), z.literal([1, 0, '1', '0', ''])]),
  z.boolean(),
  {
    decode: (value) => value === true || value === 1 || value === '1',
    encode: (value) => (value ? 1 : 0),
  },
);

/** An integer (ids, counts, nights): a JSON number or a string of digits; safe range only. */
export const samoInteger = z.codec(z.union([z.number(), z.string().regex(/^-?\d+$/)]), z.int(), {
  decode: (value) => Number(value),
  encode: (value) => value,
});

/** A decimal (prices, rates): a JSON number or a string like `601` or `2753.72`. */
export const samoDecimal = z.codec(
  z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)]),
  z.number(),
  {
    decode: (value) => Number(value),
    encode: (value) => value,
  },
);

/**
 * A date: `YYYYMMDD` in requests and responses (`20140215`), ISO `YYYY-MM-DD` in our code. The
 * ISO schema rejects a date that is not in the calendar (`20260230`). Encoded back to `YYYYMMDD`.
 */
export const samoDate = z.codec(z.string().regex(/^\d{8}$/), z.iso.date(), {
  decode: (value) => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`,
  encode: (value) => value.replaceAll('-', ''),
});

/**
 * A field that may be missing: absent, `null` or, for a number or a date, an empty string
 * (`<latitude></latitude>`) all read as `undefined`. A flag is not wrapped in this: its empty
 * string means "no" (`samoOptionalBoolean`).
 */
export function samoOptional<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (value) => (value === null || value === '' ? undefined : value),
    schema.optional(),
  );
}

/** A flag that may be missing: absent or `null` is `undefined`; `""` is still `false`. */
export const samoOptionalBoolean = z.preprocess(
  (value) => (value === null ? undefined : value),
  samoBoolean.optional(),
);

/**
 * A list: in JSON a plain array right under the method name
 * (`{"SearchTour_TOWNFROMS":[{…},{…}]}`). XML wraps it in `<items><item>`; whether some JSON
 * answers keep that wrapper is not documented (reference, section 7, question 2): part 7 checks
 * it on the live APIs, and this is the one place to change.
 */
export function samoList<T extends z.ZodType>(item: T) {
  return z.array(item);
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  45 passed (45)` и `Tests  573 passed (573)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  573 passed (573)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/suppliers
git commit -m "feat(suppliers): SAMO value codecs for flags, numbers, dates and lists"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Ошибки поставщиков и предел одновременных запросов


Общая ошибка `SupplierError` с кодами спецификации и очисткой пояснения; распознавание ошибок SAMO (три формы ответа, тексты доступа, таблица кодов, HTTP-статусы, сетевые сбои); предел одновременных запросов с очередью по порядку и уходом по сигналу.

**Files:**
- Create: `apps/api/src/suppliers/supplier-error.ts`
- Test: `apps/api/src/suppliers/supplier-error.spec.ts`
- Create: `apps/api/src/suppliers/samo/samo-errors.ts`
- Test: `apps/api/src/suppliers/samo/samo-errors.spec.ts`
- Create: `apps/api/src/suppliers/concurrency-limit.ts`
- Test: `apps/api/src/suppliers/concurrency-limit.spec.ts`

**Interfaces:**
- Consumes: ничего нового.
- Produces: `SUPPLIER_ERROR_CODES`, `SupplierErrorCode`, `MAX_DETAIL_LENGTH` (200), `sanitizeDetail(text, secrets?)`, `SupplierError` (`code`, `action`, `samoCode`, `httpStatus`, `detail`; без `cause`); `SAMO_ERROR_KINDS`, `samoErrorKind(code)`, `isSamoAuthText(text)`, `SamoErrorReport`, `readSamoError(action, body)`, `samoReportKind(report, httpStatus)`, `httpStatusKind(status)`, `networkErrorCode(error)`, `networkErrorKind(code)`; `ConcurrencyLimit(max)` с `run(work, signal?)`, `active`, `waiting`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/suppliers/supplier-error.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  MAX_DETAIL_LENGTH,
  sanitizeDetail,
  SUPPLIER_ERROR_CODES,
  SupplierError,
} from './supplier-error.js';

const TOKEN = 'fake+token/LEAKCHECK==';

describe('sanitizeDetail', () => {
  it('removes the token as is and URL-encoded', () => {
    const text = `apiKey provided, but invalid: ${TOKEN} (${encodeURIComponent(TOKEN)})`;

    const safe = sanitizeDetail(text, [TOKEN]);

    expect(safe).toBe('apiKey provided, but invalid: [redacted] ([redacted])');
    expect(safe).not.toContain('LEAKCHECK');
  });

  it('removes any oauth_token value, even one it was not told about', () => {
    const text =
      'GET /export/default.php?samo_action=api&oauth_token=other-LEAKCHECK&type=json failed';

    expect(sanitizeDetail(text)).toBe(
      'GET /export/default.php?samo_action=api&oauth_token=[redacted]&type=json failed',
    );
  });

  it('collapses whitespace and caps the length', () => {
    const safe = sanitizeDetail(`a\n\n  b\t${'x'.repeat(500)}`);

    expect(safe.startsWith('a b x')).toBe(true);
    expect(safe).toHaveLength(MAX_DETAIL_LENGTH + 1);
    expect(safe.endsWith('…')).toBe(true);
  });
});

describe('SupplierError', () => {
  it('has the common codes of the spec', () => {
    expect(SUPPLIER_ERROR_CODES).toEqual([
      'auth',
      'timeout',
      'bad_request',
      'narrow_range',
      'no_results',
      'unavailable',
      'unknown',
    ]);
  });

  it('says what failed in its message, with the SAMO code, the status and the detail', () => {
    const error = new SupplierError({
      code: 'narrow_range',
      action: 'SearchTour_PRICES',
      samoCode: 101,
      httpStatus: 200,
      detail: 'reduce the date range',
    });

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('SupplierError');
    expect(error.message).toBe(
      'supplier request SearchTour_PRICES failed: narrow_range (SAMO error 101; HTTP 200; reduce the date range)',
    );
    expect(error).toMatchObject({
      code: 'narrow_range',
      action: 'SearchTour_PRICES',
      samoCode: 101,
      httpStatus: 200,
      detail: 'reduce the date range',
    });
    expect(error.cause).toBeUndefined();
  });

  it('keeps the message short when there is nothing more to say', () => {
    expect(new SupplierError({ code: 'timeout', action: 'SearchTour_TOWNFROMS' }).message).toBe(
      'supplier request SearchTour_TOWNFROMS failed: timeout',
    );
  });

  it('sanitizes the detail it is given once more', () => {
    const error = new SupplierError({
      code: 'unknown',
      action: 'SearchTour_TOWNFROMS',
      detail: `see ?oauth_token=LEAKCHECK ${'y'.repeat(400)}`,
    });

    expect(error.message).not.toContain('LEAKCHECK');
    expect(error.detail).toHaveLength(MAX_DETAIL_LENGTH + 1);
  });
});
```

Создайте `apps/api/src/suppliers/samo/samo-errors.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  httpStatusKind,
  isSamoAuthText,
  networkErrorCode,
  networkErrorKind,
  readSamoError,
  SAMO_ERROR_KINDS,
  samoErrorKind,
  samoReportKind,
} from './samo-errors.js';

describe('samoErrorKind', () => {
  it('follows the table of the SAMO reference, section 1 «Ошибки»', () => {
    const byKind = (kind: string) =>
      [...SAMO_ERROR_KINDS].filter(([, value]) => value === kind).map(([code]) => code);

    expect(byKind('narrow_range')).toEqual([101, 102, 105]);
    expect(byKind('no_results')).toEqual([2, 3, 2101, 2102, 2105, 2110, 5000033]);
    expect(byKind('bad_request')).toEqual([
      2103, 2104, 2106, 2107, 2108, 2109, 2111, 2112, 2113, 2114,
    ]);
  });

  it.each([1, 100, 1000204, 2115, 999])(
    'calls the code %d, which is not in the table, unknown',
    (code) => {
      expect(samoErrorKind(code)).toBe('unknown');
    },
  );
});

describe('isSamoAuthText', () => {
  it.each([
    'apiKey not provided',
    'apiKey provided, but invalid',
    'apiKey provided, but invalid, blacklisted source',
    'apiKey provided, but invalid, blacklisted address (88.33.77.99)',
    'apiKey provided, but invalid, unknown source',
    'apiKey provided, but invalid, contact touroperator',
    'apiKey provided, but insufficient scope',
    'apiKey provided, but invalid, forbidden gateway address',
    'apiKey expired',
  ])('recognizes %j (onlinest:api:errors)', (text) => {
    expect(isSamoAuthText(text)).toBe(true);
    expect(samoReportKind({ message: text }, 403)).toBe('auth');
    expect(samoReportKind({ message: text }, 200)).toBe('auth');
  });

  it('does not take other texts for access errors', () => {
    expect(isSamoAuthText('Search is unavailable for this route')).toBe(false);
  });
});

describe('readSamoError', () => {
  it('reads an error with a code and the action under the method name (onlinest:api, Person_Create)', () => {
    const body = {
      Person_Create: {
        error: 1000204,
        action: 'Person_Create',
        message: 'ADDRESS:The field is required',
      },
    };

    expect(readSamoError('Person_Create', body)).toEqual({
      samoCode: 1000204,
      message: 'ADDRESS:The field is required',
    });
  });

  it('reads an error with a code and no action (release 2025.09, SearchTour_TOURS)', () => {
    const body = {
      SearchTour_TOURS: { error: 5000033, message: 'Search is unavailable for this route' },
    };

    const report = readSamoError('SearchTour_TOURS', body);

    expect(report).toEqual({ samoCode: 5000033, message: 'Search is unavailable for this route' });
    expect(samoReportKind(report!, 200)).toBe('no_results');
    expect(samoReportKind(report!, 500)).toBe('no_results');
  });

  it('reads an error that is only a text (onlinest:api:processing: {error: "…"})', () => {
    const report = readSamoError('SearchTour_TOWNFROMS', { error: 'apiKey provided, but invalid' });

    expect(report).toEqual({ message: 'apiKey provided, but invalid' });
    expect(samoReportKind(report!, 200)).toBe('auth');
  });

  it('reads an access text right under the method name (the JSON form is not documented)', () => {
    const report = readSamoError('SearchTour_TOWNFROMS', {
      SearchTour_TOWNFROMS: 'apiKey provided, but invalid, blacklisted address (88.33.77.99)',
    });

    expect(report).toEqual({
      message: 'apiKey provided, but invalid, blacklisted address (88.33.77.99)',
    });
    expect(samoReportKind(report!, 200)).toBe('auth');
  });

  it('reads a code sent as a string and an error with a code but no message', () => {
    expect(readSamoError('SearchTour_PRICES', { SearchTour_PRICES: { error: '101' } })).toEqual({
      samoCode: 101,
      message: '',
    });
  });

  it('calls a text-only error that is not about access unknown', () => {
    const report = readSamoError('SearchTour_PRICES', {
      SearchTour_PRICES: {
        error: 'Значение параметра "Список ночей" не входит в список допустимых.',
      },
    });

    expect(samoReportKind(report!, 200)).toBe('unknown');
  });

  it.each([
    [503, 'unavailable'],
    [429, 'unavailable'],
    [500, 'unavailable'],
    [403, 'auth'],
    [400, 'unknown'],
    [404, 'unknown'],
  ])('lets the status %d decide for a text-only error from outside SAMO: %s', (status, kind) => {
    const report = readSamoError('SearchTour_TOWNFROMS', { error: 'Service Unavailable' });

    expect(samoReportKind(report!, status)).toBe(kind);
  });

  it('finds no error in a successful answer', () => {
    const body = {
      SearchTour_TOWNFROMS: [{ id: '2', name: 'Moscow', nameAlt: 'Москва', stateKey: '1895' }],
    };

    expect(readSamoError('SearchTour_TOWNFROMS', body)).toBeUndefined();
    expect(readSamoError('SearchTour_TOWNFROMS', null)).toBeUndefined();
    expect(readSamoError('SearchTour_TOWNFROMS', [])).toBeUndefined();
    expect(readSamoError('SearchTour_ADULT', { SearchTour_ADULT: 2 })).toBeUndefined();
  });

  it.each(['', 0, '0', false, null])(
    'finds no error in a successful answer whose error field is %j',
    (error) => {
      const body = { SearchTour_TOWNFROMS: [{ id: '2', name: 'Moscow' }], error };

      expect(readSamoError('SearchTour_TOWNFROMS', body)).toBeUndefined();
      expect(
        readSamoError('SearchTour_TOWNFROMS', { SearchTour_TOWNFROMS: { error, message: '' } }),
      ).toBeUndefined();
    },
  );
});

describe('httpStatusKind', () => {
  it.each([
    [401, 'auth'],
    [403, 'auth'],
    [408, 'unavailable'],
    [429, 'unavailable'],
    [500, 'unavailable'],
    [502, 'unavailable'],
    [503, 'unavailable'],
    [200, 'unknown'],
    [302, 'unknown'],
    [404, 'unknown'],
  ])('calls a status %d without a recognized error body %s', (status, kind) => {
    expect(httpStatusKind(status)).toBe(kind);
  });
});

describe('networkErrorCode', () => {
  const fetchFailure = (code: string) =>
    new TypeError('fetch failed', {
      cause: Object.assign(new Error(`connect ${code} 127.0.0.1:9`), { code }),
    });

  it('finds the code of the failure under the fetch error', () => {
    expect(networkErrorCode(fetchFailure('ECONNREFUSED'))).toBe('ECONNREFUSED');
    expect(networkErrorCode(fetchFailure('UND_ERR_SOCKET'))).toBe('UND_ERR_SOCKET');
  });

  it('finds nothing in an error without a code', () => {
    expect(networkErrorCode(new TypeError('fetch failed'))).toBeUndefined();
    expect(networkErrorCode('not an error')).toBeUndefined();
  });

  it('calls a network timeout a timeout and any other failure unavailable', () => {
    expect(networkErrorKind('UND_ERR_CONNECT_TIMEOUT')).toBe('timeout');
    expect(networkErrorKind('ETIMEDOUT')).toBe('timeout');
    expect(networkErrorKind('ECONNREFUSED')).toBe('unavailable');
    expect(networkErrorKind('ENOTFOUND')).toBe('unavailable');
    expect(networkErrorKind(undefined)).toBe('unavailable');
  });
});
```

Создайте `apps/api/src/suppliers/concurrency-limit.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ConcurrencyLimit } from './concurrency-limit.js';

/** A piece of work that runs until the test lets it finish. */
function gate() {
  let open = (): void => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

/** Lets every queued callback and promise continuation run. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('ConcurrencyLimit', () => {
  it('runs at most max pieces of work at a time and starts the waiting ones in arrival order', async () => {
    const limit = new ConcurrencyLimit(2);
    const gates = [gate(), gate(), gate(), gate()];
    const started: number[] = [];
    const runs = gates.map((g, index) =>
      limit.run(async () => {
        started.push(index);
        await g.opened;
        return index;
      }),
    );
    await settle();

    expect(started).toEqual([0, 1]);
    expect([limit.active, limit.waiting]).toEqual([2, 2]);

    gates[1]!.open();
    await settle();
    expect(started).toEqual([0, 1, 2]);
    expect([limit.active, limit.waiting]).toEqual([2, 1]);

    gates[0]!.open();
    gates[2]!.open();
    gates[3]!.open();
    expect(await Promise.all(runs)).toEqual([0, 1, 2, 3]);
    expect(started).toEqual([0, 1, 2, 3]);
    expect([limit.active, limit.waiting]).toEqual([0, 0]);
  });

  it('takes a waiter whose signal aborts out of the queue, with the signal reason', async () => {
    const limit = new ConcurrencyLimit(1);
    const first = gate();
    const running = limit.run(() => first.opened);
    const controller = new AbortController();
    const started: string[] = [];
    const record = (name: string) => () => {
      started.push(name);
      return Promise.resolve();
    };
    const leaving = limit.run(record('aborted one'), controller.signal);
    const staying = limit.run(record('next one'));
    await settle();
    expect(limit.waiting).toBe(2);

    const reason = new Error('caller gave up');
    controller.abort(reason);

    await expect(leaving).rejects.toBe(reason);
    expect(limit.waiting).toBe(1);
    first.open();
    await running;
    await staying;
    expect(started).toEqual(['next one']);
    expect([limit.active, limit.waiting]).toEqual([0, 0]);
  });

  it('does not queue a caller whose signal has already aborted', async () => {
    const limit = new ConcurrencyLimit(1);
    const reason = new Error('already over');

    await expect(limit.run(() => Promise.resolve('ran'), AbortSignal.abort(reason))).rejects.toBe(
      reason,
    );
    expect([limit.active, limit.waiting]).toEqual([0, 0]);
  });

  it('frees the slot when the work fails', async () => {
    const limit = new ConcurrencyLimit(1);

    await expect(limit.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');

    expect(await limit.run(() => Promise.resolve('next'))).toBe('next');
    expect(limit.active).toBe(0);
  });

  it('ignores an abort that comes after the work has started', async () => {
    const limit = new ConcurrencyLimit(1);
    const controller = new AbortController();
    const work = gate();
    const run = limit.run(async () => {
      await work.opened;
      return 'done';
    }, controller.signal);
    await settle();

    controller.abort();
    work.open();

    expect(await run).toBe('done');
    expect(limit.active).toBe(0);
  });

  it.each([0, -1, 1.5, Number.NaN])('refuses the limit %d', (max) => {
    expect(() => new ConcurrencyLimit(max)).toThrow(RangeError);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Три файла не загружаются: `Error: Cannot find module './supplier-error.js'`, `Error: Cannot find module './samo-errors.js'`, `Error: Cannot find module './concurrency-limit.js'`. Строки `Test Files  3 failed | 45 passed (48)` и `Tests  573 passed (573)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/suppliers/supplier-error.ts`:

```ts
/**
 * The error kinds every supplier adapter reduces its failures to (spec, section 5). The search
 * reacts to the kind, never to a supplier's own codes: `narrow_range` — one retry over a smaller
 * range; `no_results` — an empty answer, not a failure; the rest — the supplier is left out and
 * the result is marked partial.
 */
export const SUPPLIER_ERROR_CODES = [
  /** The supplier refused our token (unknown token, IP not in the token's list, wrong scope). */
  'auth',
  /** No complete answer within the time limit. */
  'timeout',
  /** The supplier rejected a parameter of the request. */
  'bad_request',
  /** The date or nights range is wider than the supplier allows. */
  'narrow_range',
  /** The request was fine; nothing matches it. */
  'no_results',
  /** The supplier could not be reached or answered with a server error. */
  'unavailable',
  /** An answer we do not understand: unknown error code, unexpected form, oversize. */
  'unknown',
] as const;
export type SupplierErrorCode = (typeof SUPPLIER_ERROR_CODES)[number];

/** Longest `detail` an error keeps; the rest is cut and marked with `…`. */
export const MAX_DETAIL_LENGTH = 200;

const REDACTED = '[redacted]';

/**
 * Text that came from a supplier (an error message, a status line) made safe to keep in an error
 * and a log line: every given secret (as is and URL-encoded) and any `oauth_token=` value are
 * replaced, whitespace is collapsed, the length is capped.
 */
export function sanitizeDetail(text: string, secrets: readonly string[] = []): string {
  let safe = text;
  for (const secret of secrets) {
    if (secret === '') continue;
    for (const form of new Set([secret, encodeURIComponent(secret)])) {
      safe = safe.replaceAll(form, REDACTED);
    }
  }
  safe = safe
    .replace(/(oauth_token=)[^&\s"'<>]*/gi, `$1${REDACTED}`)
    .replace(/\s+/g, ' ')
    .trim();
  return safe.length > MAX_DETAIL_LENGTH ? `${safe.slice(0, MAX_DETAIL_LENGTH)}…` : safe;
}

export interface SupplierErrorOptions {
  code: SupplierErrorCode;
  /** The supplier's method the request called (`SearchTour_TOWNFROMS`). */
  action: string;
  /** The supplier's own numeric error code, when it sent one. */
  samoCode?: number;
  /** HTTP status of the answer, when there was one. */
  httpStatus?: number;
  /** A short explanation; run through `sanitizeDetail` with the token before it gets here. */
  detail?: string;
}

/**
 * A failed request to a supplier. It carries no request URL, no parameters, no response body and
 * no `cause`: the token travels in the URL and personal data in parameters and bodies, and the
 * log writes an error's message, stack and causes as they are.
 */
export class SupplierError extends Error {
  override readonly name = 'SupplierError';
  readonly code: SupplierErrorCode;
  readonly action: string;
  readonly samoCode: number | undefined;
  readonly httpStatus: number | undefined;
  readonly detail: string | undefined;

  constructor(options: SupplierErrorOptions) {
    const detail = options.detail === undefined ? undefined : sanitizeDetail(options.detail);
    const facts = [
      options.samoCode === undefined ? undefined : `SAMO error ${options.samoCode}`,
      options.httpStatus === undefined ? undefined : `HTTP ${options.httpStatus}`,
      detail,
    ].filter((fact) => fact !== undefined && fact !== '');
    super(
      `supplier request ${options.action} failed: ${options.code}${facts.length > 0 ? ` (${facts.join('; ')})` : ''}`,
    );
    this.code = options.code;
    this.action = options.action;
    this.samoCode = options.samoCode;
    this.httpStatus = options.httpStatus;
    this.detail = detail;
  }
}
```

Создайте `apps/api/src/suppliers/samo/samo-errors.ts`:

```ts
import type { SupplierErrorCode } from '../supplier-error.js';

/**
 * SAMO error codes we know and what they mean for us: the table «Ошибки» of
 * `docs/discovery/06-samo-api-reference.md`, section 1 (price search errors, as refined in SAMO
 * 2022.09, and 5000033 from 2025.09). A code not listed here is `unknown`.
 */
export const SAMO_ERROR_KINDS: ReadonlyMap<number, SupplierErrorCode> = new Map([
  // Prices were found by the first stage, none survived the second (places, stop-sale).
  [2, 'no_results'],
  // No additional data found.
  [3, 'no_results'],
  // Narrow the dates / the nights / the dates or the nights.
  [101, 'narrow_range'],
  [102, 'narrow_range'],
  [105, 'narrow_range'],
  // No tours, tour not found, no programs, no hotels matching the filters.
  [2101, 'no_results'],
  [2102, 'no_results'],
  [2105, 'no_results'],
  [2110, 'no_results'],
  // A filter value the supplier does not accept: promotion, program group, currency, meal,
  // room, category, tour start from / till / both, duration.
  [2103, 'bad_request'],
  [2104, 'bad_request'],
  [2106, 'bad_request'],
  [2107, 'bad_request'],
  [2108, 'bad_request'],
  [2109, 'bad_request'],
  [2111, 'bad_request'],
  [2112, 'bad_request'],
  [2113, 'bad_request'],
  [2114, 'bad_request'],
  // Search is unavailable for this route (Search*_TOURS).
  [5000033, 'no_results'],
]);

export function samoErrorKind(samoCode: number): SupplierErrorCode {
  return SAMO_ERROR_KINDS.get(samoCode) ?? 'unknown';
}

/**
 * Access errors come as text only, every one of them with `apiKey` in it (`apiKey not provided`,
 * `apiKey provided, but invalid, blacklisted address (…)`, `apiKey expired`, …), so the match is
 * by that substring, wherever in the answer the text is.
 */
export function isSamoAuthText(text: string): boolean {
  return text.includes('apiKey');
}

/** What an answer says about a failure, before it is turned into a SupplierError. */
export interface SamoErrorReport {
  /** The numeric code, when the answer has one. */
  samoCode?: number;
  /** The supplier's text: shown (sanitized) as the error's detail. */
  message: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A code sent as a number or as a string of digits; anything else is no code. */
function numericCode(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  if (typeof value === 'string' && /^\d{1,9}$/.test(value)) return Number(value);
  return undefined;
}

/** What an `error` field holds when there is no error: absent, empty, zero, false or null. */
const NO_ERROR: readonly unknown[] = [undefined, null, '', 0, '0', false];

/** `{ error, message }` (with or without `action`) or `{ error: 'text' }`. */
function reportOf(value: Record<string, unknown>): SamoErrorReport | undefined {
  if (NO_ERROR.includes(value['error'])) return undefined;
  const samoCode = numericCode(value['error']);
  const message = typeof value['message'] === 'string' ? value['message'] : undefined;
  if (samoCode !== undefined) return { samoCode, message: message ?? '' };
  if (typeof value['error'] === 'string') return { message: value['error'] };
  return message === undefined ? undefined : { message };
}

/**
 * Recognizes the three documented forms of an error answer:
 * - `{"Person_Create":{"error":1000204,"action":"Person_Create","message":"…"}}` (onlinest:api);
 * - `{"SearchTour_TOURS":{"error":5000033,"message":"…"}}` (release 2025.09);
 * - `{"error":"…"}` (onlinest:api:processing).
 * The JSON form of the access errors is not documented, so an access text right under the method
 * name (`{"SearchTour_TOWNFROMS":"apiKey …"}`) counts too. Returns undefined for an answer that
 * is not an error.
 */
export function readSamoError(action: string, body: unknown): SamoErrorReport | undefined {
  if (!isRecord(body)) return undefined;
  const underAction = body[action];
  if (typeof underAction === 'string' && isSamoAuthText(underAction)) {
    return { message: underAction };
  }
  if (isRecord(underAction)) {
    const report = reportOf(underAction);
    if (report) return report;
  }
  return reportOf(body);
}

/**
 * The kind of a recognized error answer with the HTTP status it came with. An access text wins
 * over a code (access errors have no code anyway), and a code over the status. A text without a
 * code that is not about access says nothing by itself: with a success status (the plain-language
 * messages about bad parameters of SAMO 2026.02) it is `unknown`; otherwise the status decides —
 * `{"error":"Service Unavailable"}` from a proxy under a 503 is `unavailable` (httpStatusKind).
 */
export function samoReportKind(report: SamoErrorReport, httpStatus: number): SupplierErrorCode {
  if (isSamoAuthText(report.message)) return 'auth';
  if (report.samoCode !== undefined) return samoErrorKind(report.samoCode);
  return httpStatus >= 200 && httpStatus < 300 ? 'unknown' : httpStatusKind(httpStatus);
}

/**
 * The kind of an answer whose body is not a recognized SAMO error (an HTML page of a proxy, a
 * body that is not JSON): by its HTTP status. 401 and 403 are a refusal of access (the live
 * check of 2026-10-05 got 403 for an address not in the token's list); 408, 429 and 5xx are a
 * server that cannot serve now; anything else — a success status included — is an answer we do
 * not understand.
 */
export function httpStatusKind(status: number): SupplierErrorCode {
  if (status === 401 || status === 403) return 'auth';
  if (status === 408 || status === 429 || status >= 500) return 'unavailable';
  return 'unknown';
}

/**
 * Network failures `fetch` reports (its `TypeError: fetch failed` has the system or undici error
 * as `cause`), by their code only: the error objects themselves carry the request URL.
 */
const NETWORK_TIMEOUT_CODES = new Set([
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

/** The code of a network failure: on the error or on one of its causes, a few levels deep. */
export function networkErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && isRecord(current); depth += 1) {
    const code = current['code'];
    if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(code)) return code;
    current = current['cause'];
  }
  return undefined;
}

export function networkErrorKind(code: string | undefined): SupplierErrorCode {
  return code !== undefined && NETWORK_TIMEOUT_CODES.has(code) ? 'timeout' : 'unavailable';
}
```

Создайте `apps/api/src/suppliers/concurrency-limit.ts`:

```ts
interface Waiter {
  start: () => void;
}

/**
 * At most `max` pieces of work at a time; the rest wait in arrival order. A waiter whose signal
 * aborts leaves the queue at once and rejects with the signal's reason, so a caller that gave up
 * (or ran out of time) never takes a slot later. Counted per process (stage 2 plan, section 7).
 */
export class ConcurrencyLimit {
  #active = 0;
  readonly #queue: Waiter[] = [];

  constructor(readonly max: number) {
    if (!Number.isSafeInteger(max) || max < 1) {
      throw new RangeError('the concurrency limit must be a positive integer');
    }
  }

  /** Pieces of work running now. */
  get active(): number {
    return this.#active;
  }

  /** Callers waiting for a slot. */
  get waiting(): number {
    return this.#queue.length;
  }

  async run<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    await this.#acquire(signal);
    try {
      return await work();
    } finally {
      this.#release();
    }
  }

  #acquire(signal: AbortSignal | undefined): Promise<void> {
    signal?.throwIfAborted();
    if (this.#active < this.max) {
      this.#active += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const onAbort = (): void => {
        const index = this.#queue.indexOf(waiter);
        if (index !== -1) this.#queue.splice(index, 1);
        reject(signal!.reason as Error);
      };
      const waiter: Waiter = {
        start: () => {
          signal?.removeEventListener('abort', onAbort);
          this.#active += 1;
          resolve();
        },
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.#queue.push(waiter);
    });
  }

  #release(): void {
    this.#active -= 1;
    this.#queue.shift()?.start();
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  48 passed (48)` и `Tests  636 passed (636)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  636 passed (636)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/suppliers
git commit -m "feat(suppliers): common supplier errors, SAMO error recognition and a concurrency limit"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Транспорт SAMO и тестовый сервер


`SamoTransport`: документированный запрос, таймаут вместе с сигналом вызывающего, предел одновременных запросов (ожидание входит в таймаут), предел размера ответа на лету, отказ от перенаправлений, распознавание ошибок, проверка ответа схемой, одна строка журнала на вызов. Тестовый сервер SAMO и образец `SearchTour_TOWNFROMS`.

**Files:**
- Create: `apps/api/src/suppliers/samo/samo-transport.ts`
- Create: `apps/api/test/support/fake-samo-server.ts`
- Create: `apps/api/test/fixtures/samo/SearchTour_TOWNFROMS.json`
- Create: `apps/api/test/fixtures/samo/README.md`
- Test: `apps/api/test/samo-transport.int-spec.ts`

**Interfaces:**
- Consumes (Task 2): `SupplierCredentials`, `Secret`; (Task 4): `SupplierError`, `sanitizeDetail`, `ConcurrencyLimit`, функции `samo-errors.ts`.
- Produces: `SAMO_TRANSPORT_DEFAULTS` (`timeoutMs` 15 000, `maxConcurrency` 2, `maxResponseBytes` 32 МиБ), `SupplierLogger` (`debug`/`warn(fields, message)`; `PinoLogger` подходит), `SamoTransportOptions`, `SamoParams`, `SamoCallOptions`, `SamoTransport` (`supplierCode`, `call(action, schema, params?, options?) → z.output<schema>`; имя параметра — `[A-Za-z][A-Za-z0-9_]*`, не из зарезервированных, включая `callback` и `error`); строки журнала `supplier request` (debug), `supplier request cancelled` (debug), `supplier request failed` (warn); тестовые `FakeSamoServer` (`start(token)`, `baseUrl`, `reply(action, reply)`, `reset()`, `close()`, `requests`, `maxInFlight`), `FakeSamoReply`, `FakeSamoRequest`, `SAMO_FIXTURES_DIR`.

- [ ] **Step 1: Тестовый сервер, образец и падающий тест**

Создайте `apps/api/test/support/fake-samo-server.ts`:

```ts
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** `apps/api/test/fixtures/samo`: `<Action>.json` per method (see the README there). */
export const SAMO_FIXTURES_DIR = path.resolve(import.meta.dirname, '../fixtures/samo');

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
  /** Send `raw` in pieces of this many bytes, `chunkDelayMs` apart, without a Content-Length. */
  chunkBytes?: number;
  chunkDelayMs?: number;
  /** Extra response headers (a redirect's Location). */
  headers?: Record<string, string>;
}

/** A request as the server saw it, without the token. */
export interface FakeSamoRequest {
  action: string;
  /** Every query parameter except `oauth_token`, decoded. */
  params: Record<string, string>;
  /** The query string as sent, with the token's value cut out. */
  rawQuery: string;
  /** The whole answer was written (false: the client went away first). */
  finished: boolean;
}

/**
 * A stand-in for a supplier's SAMO Online API on 127.0.0.1 and a random port. It checks the fixed
 * parameters and the token like SAMO does (a wrong or missing token gets HTTP 403 with the
 * documented text), answers each method from its fixture or from what the test scripted, and
 * records requests without the token.
 */
export class FakeSamoServer {
  readonly requests: FakeSamoRequest[] = [];
  /** Requests being answered right now, and the most there ever were at once. */
  inFlight = 0;
  maxInFlight = 0;
  readonly #replies = new Map<string, FakeSamoReply>();

  private constructor(
    private readonly server: Server,
    private readonly token: string,
    readonly baseUrl: string,
  ) {}

  static async start(token: string): Promise<FakeSamoServer> {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const fake = new FakeSamoServer(server, token, `http://127.0.0.1:${port}${BASE_PATH}`);
    server.on('request', (req, res) => {
      fake.handle(req, res).catch(() => res.destroy());
    });
    return fake;
  }

  /** From now on (until `reset`), `action` gets this answer instead of its fixture. */
  reply(action: string, reply: FakeSamoReply): void {
    this.#replies.set(action, reply);
  }

  /** Forgets scripted answers and recorded requests. */
  reset(): void {
    this.#replies.clear();
    this.requests.length = 0;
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
    };
    this.requests.push(record);
    this.inFlight += 1;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    res.on('close', () => {
      this.inFlight -= 1;
      record.finished = res.writableFinished;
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

    const reply = this.#replies.get(action) ?? {};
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
      path.join(SAMO_FIXTURES_DIR, `${path.basename(action)}.json`),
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
  res.writeHead(status, { 'content-type': contentType });
  for (let offset = 0; offset < body.length; offset += size) {
    if (res.destroyed) return;
    res.write(body.subarray(offset, offset + size));
    if (reply.chunkDelayMs) await sleep(reply.chunkDelayMs);
  }
  if (!res.destroyed) res.end();
}
```

Создайте `apps/api/test/fixtures/samo/SearchTour_TOWNFROMS.json`:

```json
{
  "SearchTour_TOWNFROMS": [
    { "id": "2", "name": "Moscow", "nameAlt": "Москва", "stateKey": "1895", "selected": "1" },
    {
      "id": "16",
      "name": "St. Peterburg",
      "nameAlt": "Санкт-Петербург",
      "stateKey": "1867",
      "selected": ""
    }
  ]
}
```

Создайте `apps/api/test/fixtures/samo/README.md`:

```markdown
# Ответы SAMO для тестов

Тестовый сервер SAMO (`../../support/fake-samo-server.ts`) отдаёт файл `<Action>.json` этой папки на запрос `action=<Action>`, если тест не задал ответ сам.

Все файлы здесь **производные**: собраны из примеров официальной документации SAMO (`docs/discovery/samples/samo-docs/`), а не получены от живых API поставщиков. В части 7 этапа 2 они заменяются обезличенными ответами живых API Kompas и Crystal Bay.

| Файл                        | Источник                                                                                                                       | Что изменено                                                                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SearchTour_TOWNFROMS.json` | `docs/discovery/samples/samo-docs/SearchTour_TOWNFROMS.api-page.json` — пример «Формат ответа» JSON со страницы `onlinest:api` | только отступы (Prettier); данные те же. Поля `stateFromKey` и `stateFromName` из XML-примера страницы метода (`SearchTour_TOWNFROMS.doc.xml`) не добавлены: какой набор полей отдают поставщики, покажет часть 7 |
```

Создайте `apps/api/test/samo-transport.int-spec.ts`:

```ts
import { type AddressInfo, createServer } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import {
  SAMO_TRANSPORT_DEFAULTS,
  SamoTransport,
  type SamoTransportOptions,
  type SupplierLogger,
} from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

/** Obviously fake, and recognisable in anything it might leak into. */
const TOKEN = 'fake-samo-token-LEAKCHECK';

interface LogLine {
  level: 'debug' | 'warn';
  message: string;
  fields: Record<string, unknown>;
}

/** Collects what the transport logs. */
function recordingLogger(): SupplierLogger & { lines: LogLine[] } {
  const lines: LogLine[] = [];
  return {
    lines,
    debug: (fields, message) => lines.push({ level: 'debug', message, fields }),
    warn: (fields, message) => lines.push({ level: 'warn', message, fields }),
  };
}

/** The SupplierError a call rejected with (any other rejection fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

/** A port nothing listens on: taken from the system, then let go. */
async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

describe('SamoTransport against the fake SAMO server', () => {
  let fake: FakeSamoServer;
  let logger: ReturnType<typeof recordingLogger>;

  const transport = (options: Partial<SamoTransportOptions> = {}) =>
    new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      ...options,
    });

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
  });

  // A fresh logger for every test, so each test sees only its own lines.
  beforeEach(() => {
    logger = recordingLogger();
  });

  afterEach(() => {
    fake.reset();
    // Nothing the transport logged, in any field, holds the token or the request URL.
    const logged = JSON.stringify(logger.lines);
    expect(logged).not.toContain('LEAKCHECK');
    expect(logged).not.toContain('127.0.0.1');
  });

  afterAll(async () => {
    await fake.close();
  });

  it('starts from the defaults of the stage plan', () => {
    expect(SAMO_TRANSPORT_DEFAULTS).toEqual({
      timeoutMs: 15_000,
      maxConcurrency: 2,
      maxResponseBytes: 32 * 1024 * 1024,
    });
  });

  it('sends the documented request and returns the value under the method name', async () => {
    const value = await transport().call('SearchTour_TOWNFROMS', z.unknown());

    expect(value).toEqual([
      { id: '2', name: 'Moscow', nameAlt: 'Москва', stateKey: '1895', selected: '1' },
      {
        id: '16',
        name: 'St. Peterburg',
        nameAlt: 'Санкт-Петербург',
        stateKey: '1867',
        selected: '',
      },
    ]);
    expect(fake.requests).toHaveLength(1);
    expect(fake.requests[0]?.params).toEqual({
      samo_action: 'api',
      version: '1.0',
      type: 'json',
      action: 'SearchTour_TOWNFROMS',
    });
    expect(fake.requests[0]?.rawQuery).toBe(
      '?samo_action=api&version=1.0&oauth_token=…&type=json&action=SearchTour_TOWNFROMS',
    );
  });

  it('reads the value with the caller schema and names the first problem without the values', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'PERSONAL-VALUE' },
          { id: 'x-PERSONAL-VALUE', name: 7 },
        ],
      },
    });
    const schema = z.array(z.object({ id: z.string().regex(/^\d+$/), name: z.string() }));

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', schema));

    expect(error).toMatchObject({ code: 'unknown', action: 'SearchTour_TOWNFROMS' });
    expect(error.detail).toMatch(
      /^unexpected answer at SearchTour_TOWNFROMS\[1\]\.id: .+ \(and 1 more\)$/,
    );
    expect(error.message).not.toContain('PERSONAL-VALUE');
    expect(logger.lines.map((line) => [line.level, line.fields['code']])).toEqual([
      ['warn', 'unknown'],
    ]);
    expect(JSON.stringify(logger.lines)).not.toContain('PERSONAL-VALUE');
  });

  it('URL-encodes parameter values (# as %23, as SAMO requires for EXTERNAL_SEARCH_ID)', async () => {
    fake.reply('SearchTour_PRICES', { json: { SearchTour_PRICES: { prices: [] } } });

    await transport().call('SearchTour_PRICES', z.unknown(), {
      TOWNFROMINC: 2,
      CHECKIN_BEG: '20260417',
      EXTERNAL_SEARCH_ID: 'CAT_1$42#dynamic_1 2',
    });

    expect(fake.requests[0]?.params).toMatchObject({
      TOWNFROMINC: '2',
      CHECKIN_BEG: '20260417',
      EXTERNAL_SEARCH_ID: 'CAT_1$42#dynamic_1 2',
    });
    expect(fake.requests[0]?.rawQuery).toContain('EXTERNAL_SEARCH_ID=CAT_1%2442%23dynamic_1+2');
  });

  it.each(['oauth_token', 'action', 'callback', 'error', 'oauth.token', 'TOWN FROM', '1X'])(
    'refuses the parameter name %j: reserved, JSONP, or one PHP would rewrite',
    async (name) => {
      const error = await supplierError(
        transport().call('SearchTour_TOWNFROMS', z.unknown(), { [name]: 'other' }),
      );

      expect(error).toMatchObject({
        code: 'bad_request',
        detail: `${name} cannot be a method parameter`,
      });
      expect(fake.requests).toHaveLength(0);
    },
  );

  it('logs one debug line per successful call: supplier, method, parameter names, duration', async () => {
    fake.reply('SearchTour_STATES', { json: { SearchTour_STATES: [] } });

    await transport().call('SearchTour_STATES', z.unknown(), { TOWNFROMINC: 'PERSONAL-VALUE' });

    expect(logger.lines).toEqual([
      {
        level: 'debug',
        message: 'supplier request',
        fields: {
          supplier: 'kompas',
          action: 'SearchTour_STATES',
          params: ['TOWNFROMINC'],
          durationMs: expect.any(Number) as number,
          outcome: 'ok',
        },
      },
    ]);
    expect(JSON.stringify(logger.lines)).not.toContain('PERSONAL-VALUE');
  });

  it('calls a refused token auth: HTTP 403 with the documented text, and logs it at warn', async () => {
    const wrong = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret('fake-wrong-token') },
      logger,
    });

    const error = await supplierError(wrong.call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({
      code: 'auth',
      action: 'SearchTour_TOWNFROMS',
      httpStatus: 403,
      detail: 'apiKey provided, but invalid',
    });
    expect(error.samoCode).toBeUndefined();
    expect(error.cause).toBeUndefined();
    expect(logger.lines).toEqual([
      {
        level: 'warn',
        message: 'supplier request failed',
        fields: expect.objectContaining({
          supplier: 'kompas',
          action: 'SearchTour_TOWNFROMS',
          outcome: 'failed',
          code: 'auth',
          httpStatus: 403,
        }) as Record<string, unknown>,
      },
    ]);
  });

  it('reads an error with a code and the action under the method name', async () => {
    fake.reply('SearchTour_PRICES', { samoError: 2101, message: 'no tours match the filters' });

    const error = await supplierError(transport().call('SearchTour_PRICES', z.unknown()));

    expect(error).toMatchObject({
      code: 'no_results',
      samoCode: 2101,
      httpStatus: 200,
      detail: 'no tours match the filters',
    });
    expect(logger.lines[0]?.fields).toMatchObject({ code: 'no_results', samoCode: 2101 });
  });

  it('reads an error with a code and no action (5000033)', async () => {
    fake.reply('SearchTour_TOURS', {
      json: {
        SearchTour_TOURS: { error: 5000033, message: 'Search is unavailable for this route' },
      },
    });

    const error = await supplierError(transport().call('SearchTour_TOURS', z.unknown()));

    expect(error).toMatchObject({ code: 'no_results', samoCode: 5000033 });
  });

  it.each([
    [503, 'unavailable'],
    [429, 'unavailable'],
    [403, 'auth'],
    [200, 'unknown'],
  ])('reads an error that is only a text: with HTTP %d it is %s', async (status, code) => {
    fake.reply('SearchTour_TOWNFROMS', { status, json: { error: 'Service Unavailable' } });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({ code, httpStatus: status, detail: 'Service Unavailable' });
    expect(error.samoCode).toBeUndefined();
  });

  it.each([101, 102, 105])('calls the SAMO error %d narrow_range', async (code) => {
    fake.reply('SearchTour_PRICES', { samoError: code, message: 'reduce the range' });

    const error = await supplierError(transport().call('SearchTour_PRICES', z.unknown()));

    expect(error).toMatchObject({ code: 'narrow_range', samoCode: code });
  });

  it('cuts the token out of an error text that repeats it', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      status: 403,
      json: {
        error: `apiKey provided, but invalid: ${TOKEN} from /export/default.php?oauth_token=${TOKEN}&type=json`,
      },
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error.code).toBe('auth');
    expect(error.detail).toBe(
      'apiKey provided, but invalid: [redacted] from /export/default.php?oauth_token=[redacted]&type=json',
    );
    expect(error.message).not.toContain('LEAKCHECK');
  });

  it('calls a proxy error page (HTML 502) unavailable', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      status: 502,
      raw: '<html><body><h1>502 Bad Gateway</h1></body></html>',
      contentType: 'text/html',
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({
      code: 'unavailable',
      httpStatus: 502,
      detail: 'the answer is not JSON',
    });
  });

  it('calls malformed JSON with a success status unknown, without the body', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      raw: '{"SearchTour_TOWNFROMS":[{"id":"2","name":"PERSONAL-VALUE"',
      contentType: 'application/json',
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({
      code: 'unknown',
      httpStatus: 200,
      detail: 'the answer is not JSON',
    });
    expect(error.message).not.toContain('PERSONAL-VALUE');
  });

  it('calls an answer that is not UTF-8 unknown instead of reading it with replaced letters', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      raw: Buffer.concat([
        Buffer.from('{"SearchTour_TOWNFROMS":[{"id":"2","name":"'),
        Buffer.from([0xcc, 0xee, 0xf1, 0xea, 0xe2, 0xe0]), // «Москва» in windows-1251
        Buffer.from('"}]}'),
      ]),
      contentType: 'application/json',
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({ code: 'unknown', detail: 'the answer is not UTF-8' });
  });

  it.each([
    ['without a code', new TypeError('a bug in a schema')],
    [
      'with a Node error code',
      Object.assign(new TypeError('a bug in a schema'), { code: 'ERR_INVALID_ARG_TYPE' }),
    ],
  ])('does not pass a failure of our own code (%s) for a supplier outage', async (_case, bug) => {
    const throwing = z.unknown().transform(() => {
      throw bug;
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', throwing));

    expect(error).toMatchObject({ code: 'unknown', detail: 'internal error' });
    expect(error.message).not.toContain('a bug in a schema');
  });

  it('does not show keys of the answer in the path of a problem', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: { SearchTour_TOWNFROMS: { 'Bishkek-PERSONAL': 'x', 30542: 'y' } },
    });
    const dictionary = z.record(z.string(), z.number());

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', dictionary));

    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS\.<key>: /);
    expect(error.message).not.toContain('PERSONAL');
  });

  it('calls JSON without the method name unknown', async () => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SomethingElse: [] } });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({
      code: 'unknown',
      detail: 'the answer has no SearchTour_TOWNFROMS',
    });
  });

  it('does not follow a redirect, which would carry the token elsewhere', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      status: 302,
      raw: '',
      headers: { location: `${fake.baseUrl}/export/default.php?moved=1` },
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({
      code: 'unknown',
      httpStatus: 302,
      detail: 'the supplier redirects the request; check its base URL',
    });
    expect(fake.requests).toHaveLength(1);
  });

  it('gives up after the time limit with timeout', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 1_000 });
    const started = performance.now();

    const error = await supplierError(
      transport({ timeoutMs: 100 }).call('SearchTour_TOWNFROMS', z.unknown()),
    );

    expect(error).toMatchObject({ code: 'timeout', detail: 'no complete answer within 100 ms' });
    expect(performance.now() - started).toBeLessThan(800);
    expect(logger.lines[0]).toMatchObject({ level: 'warn', fields: { code: 'timeout' } });
  });

  it('refuses an answer whose declared length is over the cap without reading it', async () => {
    fake.reply('SearchTour_TOWNFROMS', { raw: 'x'.repeat(2_049), contentType: 'application/json' });

    const error = await supplierError(
      transport({ maxResponseBytes: 2_048 }).call('SearchTour_TOWNFROMS', z.unknown()),
    );

    expect(error).toMatchObject({
      code: 'unknown',
      detail: 'the answer is larger than 2048 bytes',
    });
  });

  it('stops reading a streamed answer as soon as it passes the cap', async () => {
    fake.reply('SearchTour_HOTELS', {
      raw: 'x'.repeat(64 * 1024),
      contentType: 'application/json',
      chunkBytes: 1_024,
      chunkDelayMs: 5,
    });

    const error = await supplierError(
      transport({ maxResponseBytes: 4 * 1024 }).call('SearchTour_HOTELS', z.unknown()),
    );
    // Let the server notice the closed connection.
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(error).toMatchObject({
      code: 'unknown',
      detail: 'the answer is larger than 4096 bytes',
    });
    expect(fake.requests[0]?.finished).toBe(false);
  });

  it('calls a refused connection unavailable, naming only the error code', async () => {
    const port = await closedPort();
    const nowhere = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: `http://127.0.0.1:${port}/samo`, token: new Secret(TOKEN) },
      logger,
    });

    const error = await supplierError(nowhere.call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({ code: 'unavailable', detail: 'network failure ECONNREFUSED' });
    expect(error.cause).toBeUndefined();
    expect(error.message).not.toContain('127.0.0.1');
  });

  it('holds the number of requests at a time at the configured limit', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 100 });
    const limited = transport({ maxConcurrency: 2 });

    const results = await Promise.all(
      Array.from({ length: 5 }, () => limited.call('SearchTour_TOWNFROMS', z.unknown())),
    );

    expect(results).toHaveLength(5);
    expect(fake.requests).toHaveLength(5);
    expect(fake.maxInFlight).toBe(2);
  });

  it('lets a caller who gives up while waiting leave without sending anything', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 1_000 });
    const single = transport({ maxConcurrency: 1 });
    const first = single.call('SearchTour_TOWNFROMS', z.unknown());
    const controller = new AbortController();
    const reason = new Error('the search was cancelled');
    const second = single.call(
      'SearchTour_TOWNFROMS',
      z.unknown(),
      {},
      { signal: controller.signal },
    );

    setTimeout(() => controller.abort(reason), 20);

    await expect(second).rejects.toBe(reason);
    await first;
    expect(fake.requests).toHaveLength(1);
    expect(logger.lines.map((line) => line.fields['outcome'])).toEqual(['cancelled', 'ok']);
  });

  it('counts the wait for a free slot against the time limit', async () => {
    // The first call takes 800 ms of its 1500 (700 to spare on a slow runner); the second waits
    // those 800 before its own 800, so it cannot finish within 1500 however fast the machine.
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 800 });
    const single = transport({ maxConcurrency: 1, timeoutMs: 1_500 });

    const [first, second] = await Promise.allSettled([
      single.call('SearchTour_TOWNFROMS', z.unknown()),
      single.call('SearchTour_TOWNFROMS', z.unknown()),
    ]);

    expect(first.status).toBe('fulfilled');
    expect(second.status).toBe('rejected');
    expect((second as PromiseRejectedResult).reason).toMatchObject({ code: 'timeout' });
  });
});
```

После каждого теста проверяется, что в строках журнала транспорта нет ни метки токена, ни адреса тестового сервера. Тест отказа соединения берёт у системы свободный порт и сразу его отпускает.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. `samo-transport.int-spec.ts` не загружается: `Error: Cannot find module '../src/suppliers/samo/samo-transport.js' imported from …/apps/api/test/samo-transport.int-spec.ts`. Строки `Test Files  1 failed | 48 passed (49)` и `Tests  636 passed (636)`.

- [ ] **Step 3: Написать транспорт**

Создайте `apps/api/src/suppliers/samo/samo-transport.ts`:

```ts
import type { ReadableStreamReadResult } from 'node:stream/web';
import type * as z from 'zod';
import type { SupplierCredentials } from '../../config/config.js';
import { ConcurrencyLimit } from '../concurrency-limit.js';
import { sanitizeDetail, SupplierError, type SupplierErrorCode } from '../supplier-error.js';
import {
  httpStatusKind,
  isSamoAuthText,
  networkErrorCode,
  networkErrorKind,
  readSamoError,
  samoReportKind,
} from './samo-errors.js';

/**
 * Starting values (stage 2 plan, sections 7–8): a reference answer or a page of prices comes well
 * within 15 s; two requests at a time is the conservative share of a supplier whose limits are not
 * published; a whole directory's hotels (`SearchTour_HOTELS`, no paging) can run to megabytes, so
 * the cap is generous and only stops a runaway answer. Part 3 makes them settings.
 */
export const SAMO_TRANSPORT_DEFAULTS = Object.freeze({
  timeoutMs: 15_000,
  maxConcurrency: 2,
  maxResponseBytes: 32 * 1024 * 1024,
});

/** Where the transport writes its one line per request. PinoLogger fits it. */
export interface SupplierLogger {
  debug(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

export interface SamoTransportOptions {
  /** The supplier's code (`kompas`): it names the supplier in log lines. */
  supplierCode: string;
  credentials: SupplierCredentials;
  logger: SupplierLogger;
  /** Time for one call, waiting for a free slot included. */
  timeoutMs?: number;
  /** Requests to this supplier at a time, per process. */
  maxConcurrency?: number;
  /** Longest answer read, in bytes; a longer one is cut off and fails. */
  maxResponseBytes?: number;
}

/** Method parameters; values are sent as given, so dates and flags arrive already encoded. */
export type SamoParams = Readonly<Record<string, string | number>>;

export interface SamoCallOptions {
  /** Cancels the call; a cancelled call rejects with this signal's reason. */
  signal?: AbortSignal;
}

/**
 * Parameters a method parameter cannot be: the ones the transport sets itself, and `callback` and
 * `error`, which would turn the answer into JSONP (reference, section 1).
 */
const RESERVED_PARAMS = new Set([
  'samo_action',
  'version',
  'oauth_token',
  'type',
  'action',
  'callback',
  'error',
]);

/**
 * The shape of a method parameter name (`TOWNFROMINC`, `CHECKIN_BEG`). PHP turns `.` and spaces
 * in a name into `_`, so `oauth.token` would arrive as `oauth_token`: any other name is refused.
 */
const PARAM_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * One supplier's SAMO Online API: builds the request, enforces the time limit, the answer size and
 * the number of requests at a time, checks the value under the method's name against the caller's
 * schema, and turns every failure into a SupplierError. One log line per call tells how it ended.
 *
 * The request URL holds the token, so it is never logged and never put into an error; errors of
 * `fetch` are reduced to their code. Connections are reused by Node's global HTTP agent, which
 * keeps a pool per origin, so each supplier has its own.
 */
export class SamoTransport {
  readonly supplierCode: string;
  readonly #credentials: SupplierCredentials;
  readonly #logger: SupplierLogger;
  readonly #timeoutMs: number;
  readonly #maxResponseBytes: number;
  readonly #limit: ConcurrencyLimit;

  constructor(options: SamoTransportOptions) {
    this.supplierCode = options.supplierCode;
    this.#credentials = options.credentials;
    this.#logger = options.logger;
    this.#timeoutMs = options.timeoutMs ?? SAMO_TRANSPORT_DEFAULTS.timeoutMs;
    this.#maxResponseBytes = options.maxResponseBytes ?? SAMO_TRANSPORT_DEFAULTS.maxResponseBytes;
    this.#limit = new ConcurrencyLimit(
      options.maxConcurrency ?? SAMO_TRANSPORT_DEFAULTS.maxConcurrency,
    );
  }

  /**
   * Calls `action` and returns the value under its name as `schema` reads it. A value the schema
   * rejects is `unknown`, with the path of the first problem and without the value itself.
   */
  async call<S extends z.ZodType>(
    action: string,
    schema: S,
    params: SamoParams = {},
    options: SamoCallOptions = {},
  ): Promise<z.output<S>> {
    const started = performance.now();
    // Started before the wait for a slot: waiting counts against the time limit.
    const deadline = AbortSignal.timeout(this.#timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
    const fields = () => ({
      supplier: this.supplierCode,
      action,
      // Names only: values can be personal (tourists' ages) and are never logged.
      params: Object.keys(params),
      durationMs: Math.round(performance.now() - started),
    });
    try {
      const value = await this.#limit.run(() => this.#request(action, params, signal), signal);
      const parsed = schema.safeParse(value);
      if (!parsed.success) throw this.#unexpected(action, parsed.error);
      this.#logger.debug({ ...fields(), outcome: 'ok' }, 'supplier request');
      return parsed.data;
    } catch (error) {
      if (options.signal?.aborted) {
        this.#logger.debug({ ...fields(), outcome: 'cancelled' }, 'supplier request cancelled');
        throw options.signal.reason;
      }
      const failure = this.#toSupplierError(action, error, deadline.aborted);
      this.#logger.warn(
        {
          ...fields(),
          outcome: 'failed',
          code: failure.code,
          samoCode: failure.samoCode,
          httpStatus: failure.httpStatus,
          detail: failure.detail,
        },
        'supplier request failed',
      );
      throw failure;
    }
  }

  async #request(action: string, params: SamoParams, signal: AbortSignal): Promise<unknown> {
    const response = await fetch(this.#url(action, params), {
      headers: { accept: 'application/json' },
      // A redirect would carry the token to wherever it points: it is a failure instead.
      redirect: 'manual',
      signal,
    });
    const status = response.status;
    if (status >= 300 && status < 400) {
      await response.body?.cancel();
      throw this.#fail(action, {
        code: 'unknown',
        httpStatus: status,
        detail: 'the supplier redirects the request; check its base URL',
      });
    }
    const text = await this.#readText(action, response);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw this.#fail(action, {
        // A plain-text access error is still an access error.
        code: isSamoAuthText(text) ? 'auth' : notJsonKind(status),
        httpStatus: status,
        detail: isSamoAuthText(text) ? text : 'the answer is not JSON',
      });
    }
    const report = readSamoError(action, body);
    if (report) {
      throw this.#fail(action, {
        code: samoReportKind(report, status),
        samoCode: report.samoCode,
        httpStatus: status,
        detail: report.message,
      });
    }
    if (status < 200 || status >= 300) {
      throw this.#fail(action, { code: httpStatusKind(status), httpStatus: status });
    }
    if (typeof body !== 'object' || body === null || !Object.hasOwn(body, action)) {
      throw this.#fail(action, {
        code: 'unknown',
        httpStatus: status,
        detail: `the answer has no ${action}`,
      });
    }
    return (body as Record<string, unknown>)[action];
  }

  #url(action: string, params: SamoParams): string {
    const query = new URLSearchParams({
      samo_action: 'api',
      version: '1.0',
      oauth_token: this.#credentials.token.reveal(),
      type: 'json',
      action,
    });
    for (const [name, value] of Object.entries(params)) {
      if (RESERVED_PARAMS.has(name) || !PARAM_NAME.test(name)) {
        throw new SupplierError({
          code: 'bad_request',
          action,
          detail: `${name} cannot be a method parameter`,
        });
      }
      query.append(name, String(value));
    }
    return `${this.#credentials.baseUrl}/export/default.php?${query.toString()}`;
  }

  /**
   * The body as UTF-8 text, refusing (and abandoning) one longer than the cap. Decoded as it
   * arrives, so the bytes are not held next to the text; bytes that are not UTF-8 fail rather than
   * turn into `�` in the catalog.
   */
  async #readText(action: string, response: Response): Promise<string> {
    const tooLarge = () =>
      this.#fail(action, {
        code: 'unknown',
        httpStatus: response.status,
        detail: `the answer is larger than ${this.#maxResponseBytes} bytes`,
      });
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > this.#maxResponseBytes) {
      await response.body?.cancel();
      throw tooLarge();
    }
    if (!response.body) return '';
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const parts: string[] = [];
    let received = 0;
    try {
      for (;;) {
        // Node types the body of a global Response loosely; its chunks are bytes.
        const { done, value } = (await reader.read()) as ReadableStreamReadResult<Uint8Array>;
        if (done) break;
        received += value.byteLength;
        if (received > this.#maxResponseBytes) {
          await reader.cancel();
          throw tooLarge();
        }
        parts.push(decoder.decode(value, { stream: true }));
      }
      parts.push(decoder.decode());
    } catch (error) {
      // TextDecoder reports bytes that are not UTF-8 with a TypeError of this code.
      if ((error as { code?: unknown }).code !== 'ERR_ENCODING_INVALID_ENCODED_DATA') throw error;
      await reader.cancel();
      throw this.#fail(action, {
        code: 'unknown',
        httpStatus: response.status,
        detail: 'the answer is not UTF-8',
      });
    }
    return parts.join('');
  }

  #fail(
    action: string,
    failure: { code: SupplierErrorCode; samoCode?: number; httpStatus?: number; detail?: string },
  ): SupplierError {
    return new SupplierError({
      ...failure,
      action,
      detail:
        failure.detail === undefined
          ? undefined
          : sanitizeDetail(failure.detail, [this.#credentials.token.reveal()]),
    });
  }

  /** The first problem the schema found, by its path; the values of the answer stay out. */
  #unexpected(action: string, error: z.ZodError): SupplierError {
    const [first] = error.issues;
    const more = error.issues.length > 1 ? ` (and ${error.issues.length - 1} more)` : '';
    return this.#fail(action, {
      code: 'unknown',
      detail: `unexpected answer at ${action}${pathText(first?.path ?? [])}: ${first?.message ?? 'invalid'}${more}`,
    });
  }

  #toSupplierError(action: string, error: unknown, timedOut: boolean): SupplierError {
    if (error instanceof SupplierError) return error;
    if (timedOut) {
      return this.#fail(action, {
        code: 'timeout',
        detail: `no complete answer within ${this.#timeoutMs} ms`,
      });
    }
    if (!isFetchFailure(error)) {
      // A bug on our side (a schema that throws, say) must not pass for a supplier outage, even
      // when it carries a Node error code (ERR_INVALID_ARG_TYPE). The error itself stays out:
      // what it holds is not known.
      return this.#fail(action, { code: 'unknown', detail: 'internal error' });
    }
    // Only now is a code in the cause chain the network's: ECONNREFUSED, UND_ERR_SOCKET, …
    const code = networkErrorCode(error);
    return this.#fail(action, {
      code: networkErrorKind(code),
      detail: code === undefined ? 'network failure' : `network failure ${code}`,
    });
  }
}

/** A body that is not JSON: a proxy's error page (5xx) or something we cannot read at all. */
function notJsonKind(status: number): SupplierErrorCode {
  return status >= 200 && status < 300 ? 'unknown' : httpStatusKind(status);
}

/** How `fetch` reports a failed connection or a body cut off, when no code comes with it. */
function isFetchFailure(error: unknown): boolean {
  return (
    error instanceof TypeError &&
    (error.message === 'fetch failed' || error.message === 'terminated')
  );
}

/**
 * `[1].id` for the path `[1, 'id']`. A key that does not look like a field name (a key of a
 * dictionary in the answer, such as a hotel id or a name) is data, and shows as `.<key>`.
 */
function pathText(path: readonly PropertyKey[]): string {
  return path
    .map((key) => {
      if (typeof key === 'number') return `[${key}]`;
      return typeof key === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,39}$/.test(key)
        ? `.${key}`
        : '.<key>';
    })
    .join('');
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  49 passed (49)` и `Tests  674 passed (674)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  674 passed (674)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/suppliers apps/api/test
git commit -m "feat(suppliers): the SAMO transport and a fake SAMO server for tests"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: Контракт адаптера и список городов вылета


Контракт `TravelSupplier` с возможностями спецификации; `SamoAdapter.listDepartures()` через `SearchTour_TOWNFROMS` → `{ externalId, name, latinName? }[]`.

**Files:**
- Create: `apps/api/src/suppliers/travel-supplier.ts`
- Create: `apps/api/src/suppliers/samo/samo-adapter.ts`
- Test: `apps/api/test/samo-adapter.int-spec.ts`

**Interfaces:**
- Consumes (Task 3): `samoInteger`, `samoList`, `samoOptional`; (Task 5): `SamoTransport`, `FakeSamoServer`.
- Produces: `SUPPLIER_CAPABILITIES` (`reference`, `hotels`, `search`, `recheck`, `booking`), `SupplierCapability`, `SupplierCallOptions` (`signal`), `SupplierDeparture` (`externalId`, `name` — русское, `latinName?`), `TravelSupplier` (`capabilities`, `listDepartures(options?)`); `SamoAdapter(transport)` с `capabilities` = {`reference`}. Отменённый вызывающим вызов отклоняется причиной его сигнала, не `SupplierError`: вызывающие (части 2 и 4) обрабатывают и это.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/samo-adapter.int-spec.ts`:

```ts
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { SUPPLIER_CAPABILITIES } from '../src/suppliers/travel-supplier.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

const TOKEN = 'fake-samo-token-adapter';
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

describe('SamoAdapter', () => {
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

  it('knows the capabilities of the spec and declares reference, the one it has so far', () => {
    expect(SUPPLIER_CAPABILITIES).toEqual(['reference', 'hotels', 'search', 'recheck', 'booking']);
    expect([...adapter.capabilities]).toEqual(['reference']);
  });

  it('lists the departure cities from SearchTour_TOWNFROMS by their Russian nameAlt, keeping the Latin name', async () => {
    const departures = await adapter.listDepartures();

    expect(departures).toEqual([
      { externalId: '2', name: 'Москва', latinName: 'Moscow' },
      { externalId: '16', name: 'Санкт-Петербург', latinName: 'St. Peterburg' },
    ]);
    expect(fake.requests.map((request) => request.params)).toEqual([
      { samo_action: 'api', version: '1.0', type: 'json', action: 'SearchTour_TOWNFROMS' },
    ]);
  });

  it('reads the field set of the method page and ids sent as numbers', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: 2, name: 'Москва', stateFromKey: 6, stateFromName: 'Россия' },
          { id: '16', name: ' Санкт-Петербург ', stateFromKey: '6', stateFromName: 'Россия' },
        ],
      },
    });

    expect(await adapter.listDepartures()).toEqual([
      { externalId: '2', name: 'Москва' },
      { externalId: '16', name: 'Санкт-Петербург' },
    ]);
  });

  it('falls back to name when nameAlt is empty or null', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'Bishkek', nameAlt: '' },
          { id: '3', name: 'Osh', nameAlt: null },
        ],
      },
    });

    expect(await adapter.listDepartures()).toEqual([
      { externalId: '2', name: 'Bishkek' },
      { externalId: '3', name: 'Osh' },
    ]);
  });

  it('reads an empty list as no departures', async () => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: [] } });

    expect(await adapter.listDepartures()).toEqual([]);
  });

  it('fails with unknown, naming the field, when a field it uses is missing or wrong', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'Bishkek-PERSONAL' },
          { id: '16', nameAlt: 'Ош' },
        ],
      },
    });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS\[1\]\.name: /);
    expect(error.message).not.toContain('PERSONAL');
  });

  it.each([
    ['an id that is not a number', { id: 'two', name: 'Москва' }, '[0].id'],
    ['an empty name', { id: '2', name: '  ' }, '[0].name'],
  ])('fails with unknown on %s', async (_case, item, path) => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: [item] } });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toContain(`SearchTour_TOWNFROMS${path}`);
  });

  it('fails with unknown when the list is not a list', async () => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: { items: [] } } });

    const error = await supplierError(adapter.listDepartures());

    expect(error.code).toBe('unknown');
    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS: /);
  });

  it('passes the supplier errors through: a refused token is auth', async () => {
    const refused = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret('fake-other-token') },
        logger: silent,
      }),
    );

    const error = await supplierError(refused.listDepartures());

    expect(error).toMatchObject({ code: 'auth', action: 'SearchTour_TOWNFROMS', httpStatus: 403 });
  });

  it('stops when the caller cancels a request in flight', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 1_000 });
    const controller = new AbortController();
    const reason = new Error('cancelled by the caller');
    setTimeout(() => controller.abort(reason), 50);
    const started = performance.now();

    await expect(adapter.listDepartures({ signal: controller.signal })).rejects.toBe(reason);
    expect(performance.now() - started).toBeLessThan(800);
    expect(fake.requests).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. `samo-adapter.int-spec.ts` не загружается: `Error: Cannot find module '../src/suppliers/samo/samo-adapter.js' imported from …/apps/api/test/samo-adapter.int-spec.ts`. Строки `Test Files  1 failed | 49 passed (50)` и `Tests  674 passed (674)`.

- [ ] **Step 3: Написать контракт и адаптер**

Создайте `apps/api/src/suppliers/travel-supplier.ts`:

```ts
/**
 * What a supplier adapter can do (spec, section 5). An adapter declares its capabilities; the core
 * checks the declaration before it calls. `reference`, `hotels`, `search` and `recheck` are
 * required of every adapter, so their methods are required members of TravelSupplier: part 1 has
 * `listDepartures`, part 2 adds the rest of `reference` and `hotels`, part 4 `search` and
 * `recheck`. `booking` is optional and no adapter of v1 has it: its methods, when they come, are
 * optional members (`createBooking?`), present only on an adapter that declares `booking`.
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

/** A city tours depart from, as the supplier names and numbers it. */
export interface SupplierDeparture {
  /** The supplier's id, as text (SAMO: `TOWNFROMINC`). */
  externalId: string;
  /** The name to show: Russian where the supplier has it. */
  name: string;
  /** The Latin name, when the supplier sends one besides the Russian. */
  latinName?: string;
}

/**
 * The contract every supplier adapter implements. A method fails with a SupplierError, whose
 * `code` is one of SUPPLIER_ERROR_CODES (supplier-error.ts), except a call the caller cancelled:
 * that one rejects with the reason of the caller's signal, which need not be a SupplierError.
 * Later parts add methods here, one group per capability; the shape stays.
 */
export interface TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability>;

  /** `reference`: the cities tours depart from. */
  listDepartures(options?: SupplierCallOptions): Promise<SupplierDeparture[]>;
}
```

Создайте `apps/api/src/suppliers/samo/samo-adapter.ts`:

```ts
import * as z from 'zod';
import type {
  SupplierCallOptions,
  SupplierCapability,
  SupplierDeparture,
  TravelSupplier,
} from '../travel-supplier.js';
import { samoInteger, samoList, samoOptional } from './samo-codecs.js';
import type { SamoTransport } from './samo-transport.js';

/**
 * `SearchTour_TOWNFROMS`: only the fields we use are required. The documentation shows two field
 * sets (`nameAlt`, `stateKey`, `selected` on the API page; `stateFromKey`, `stateFromName` on the
 * method page); both have `id` and `name`, and any other field is let through unread. By the
 * reference (section 2: towns, hotels, currencies; the JSON example of this method) `name` is
 * Latin and `nameAlt` Russian (`Moscow` / `Москва`); the method page has only `name`, in Russian.
 * So the Russian `nameAlt` is shown when it is there, `name` otherwise; part 7 confirms it on the
 * live answers.
 */
const TownFromsSchema = samoList(
  z.object({
    id: samoInteger,
    name: z.string().trim().min(1),
    nameAlt: samoOptional(z.string().trim()),
  }),
);

/**
 * The adapter for SAMO Online API, the same for every supplier on it (Kompas, Crystal Bay); a
 * supplier differs only in its transport (address, token, limits).
 */
export class SamoAdapter implements TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability> = new Set(['reference']);

  constructor(private readonly transport: SamoTransport) {}

  async listDepartures(options: SupplierCallOptions = {}): Promise<SupplierDeparture[]> {
    const towns = await this.transport.call('SearchTour_TOWNFROMS', TownFromsSchema, {}, options);
    return towns.map((town) =>
      town.nameAlt
        ? { externalId: String(town.id), name: town.nameAlt, latinName: town.name }
        : { externalId: String(town.id), name: town.name },
    );
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  50 passed (50)` и `Tests  685 passed (685)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  685 passed (685)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/suppliers apps/api/test
git commit -m "feat(suppliers): the adapter contract and the SAMO adapter's list of departure cities"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 7: Сервис поставщиков для web и worker


`SuppliersService` парует записи поставщиков с переменными окружения, отдаёт их состояние (`configured`, `enabled`) и адаптер настроенного поставщика; `SuppliersModule` подключён в web и в worker; раздел «Поставщики» в README.

**Files:**
- Create: `apps/api/src/suppliers/suppliers.service.ts`
- Create: `apps/api/src/suppliers/suppliers.module.ts`
- Modify: `apps/api/src/web.module.ts`, `apps/api/src/worker/worker.module.ts` (весь файл каждый: `SuppliersModule`)
- Modify: `apps/api/test/support/create-test-app.ts` (весь файл: параметр `env`)
- Test: `apps/api/test/suppliers.int-spec.ts`
- Modify: `README.md` (весь файл: раздел «Поставщики»)

**Interfaces:**
- Consumes (Task 1): `suppliers`, `Supplier`, `SupplierAdapter`; (Task 2): `AppConfig.suppliers`, `SupplierCredentials`; (Task 5): `SamoTransport`; (Task 6): `SamoAdapter`, `TravelSupplier`; (этап 1): `InjectDb`, `InjectConfig`, `InjectPinoLogger`, `createTestApp`, `createWorkerApp`, `createLogCapture`.
- Produces: `SUPPLIER_CLIENT_LOG_CONTEXT` (`SupplierClient`), `SupplierState` (`id`, `code`, `name`, `adapter`, `envIndex`, `enabled`, `configured`), `SuppliersService` (`list()`, `findById(id)`, `findByCode(code)`, `adapterFor(state) → TravelSupplier | undefined`), `SuppliersModule` (экспортирует сервис) в `WebModule` и `WorkerModule`; `createTestApp({ env })`.

- [ ] **Step 1: Написать падающий тест**

Замените содержимое `apps/api/test/support/create-test-app.ts` целиком на:

```ts
import type { Provider, Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { inject } from 'vitest';
import type { DestinationStream } from 'pino';
import { type AppConfig, loadConfig } from '../../src/config/config.js';
import { configureHttpApp, createFastifyAdapter } from '../../src/http/create-http-app.js';
import { WebModule } from '../../src/web.module.js';

export interface TestAppOptions {
  /** Extra controllers that exist only for the test (routes get the `/api` prefix). */
  controllers?: Type<unknown>[];
  /** Extra providers that exist only for the test. */
  providers?: Provider[];
  /** Tests are silent unless they ask for a level. */
  logLevel?: AppConfig['LOG_LEVEL'];
  /** Where log lines go when a test wants to read them (see createLogCapture). */
  logDestination?: DestinationStream;
  /** Grace period of the HTTP shutdown; tests of the shutdown use a short one. */
  shutdownGraceMs?: number;
  /** Replaces the database of this run, e.g. by one that does not exist, to test an outage. */
  databaseUrl?: string;
  /** A built admin panel to serve; tests never pick up apps/admin/dist on their own. */
  adminDistDir?: string;
  /** More environment variables, read like the real ones (supplier addresses and tokens). */
  env?: Record<string, string>;
}

/**
 * Boots the real web application (same adapter and setup as production) without
 * opening a port. Send requests with `app.inject()`, and call `app.close()` when done.
 *
 * The logging library builds its logger once per process, so every application created in
 * the same test file writes with the level and destination of the FIRST one. A test file
 * that reads the log must create exactly one application.
 */
export async function createTestApp(options: TestAppOptions = {}): Promise<NestFastifyApplication> {
  const config = loadConfig({
    ...options.env,
    NODE_ENV: 'test',
    LOG_LEVEL: options.logLevel ?? 'silent',
    DATABASE_URL: options.databaseUrl ?? inject('databaseUrl'),
  });
  const moduleRef = await Test.createTestingModule({
    imports: [WebModule.forRoot(config, { logDestination: options.logDestination })],
    controllers: options.controllers ?? [],
    providers: options.providers ?? [],
  }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter(), {
    bufferLogs: true,
  });
  await configureHttpApp(app, {
    shutdownGraceMs: options.shutdownGraceMs,
    adminDistDir: options.adminDistDir,
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
```

Создайте `apps/api/test/suppliers.int-spec.ts`:

```ts
import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import { createLogCapture } from './support/log-capture.js';
import { createTestApp } from './support/create-test-app.js';

/** Obviously fake, and recognisable in anything it might leak into. */
const TOKEN = 'fake-samo-token-SUPPLIERS-LEAKCHECK';

// One web application for the whole file: the logger is created once per process.
describe('SuppliersService', () => {
  const capture = createLogCapture();
  let fake: FakeSamoServer;
  let app: NestFastifyApplication;
  let service: SuppliersService;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    // Kompas (1) is configured and points at the fake; Crystal Bay (2) has no variables.
    app = await createTestApp({
      logLevel: 'debug',
      logDestination: capture.destination,
      env: { SUPPLIER_1_BASE_URL: fake.baseUrl, SUPPLIER_1_API_TOKEN: TOKEN },
    });
    service = app.get(SuppliersService);
  });

  // After every test, whatever its order: nothing the application logged holds the token.
  afterEach(() => {
    expect(capture.text()).not.toContain('LEAKCHECK');
  });

  afterAll(async () => {
    await app.close();
    await fake.close();
  });

  it('lists both suppliers with their state: configured by the environment, enabled by the row', async () => {
    const list = await service.list();

    expect(list).toEqual([
      {
        id: expect.any(String) as string,
        code: 'kompas',
        name: 'Kompas',
        adapter: 'samo',
        envIndex: 1,
        enabled: true,
        configured: true,
      },
      {
        id: expect.any(String) as string,
        code: 'crystalbay',
        name: 'Crystal Bay',
        adapter: 'samo',
        envIndex: 2,
        enabled: true,
        configured: false,
      },
    ]);
  });

  it('finds a supplier by id and by code', async () => {
    const kompas = await service.findByCode('kompas');

    expect(kompas?.code).toBe('kompas');
    expect(await service.findById(kompas!.id)).toEqual(kompas);
    expect(await service.findByCode('nobody')).toBeUndefined();
    expect(await service.findById('01890a5d-ac96-774b-bcce-b302099a8057')).toBeUndefined();
  });

  it('gives the adapter of a configured supplier, which calls its own address with its token', async () => {
    const kompas = (await service.findByCode('kompas'))!;

    const departures = await service.adapterFor(kompas)!.listDepartures();

    expect(departures).toEqual([
      { externalId: '2', name: 'Москва', latinName: 'Moscow' },
      { externalId: '16', name: 'Санкт-Петербург', latinName: 'St. Peterburg' },
    ]);
    expect(fake.requests.at(-1)?.action).toBe('SearchTour_TOWNFROMS');
    const lines = capture.entries().filter((entry) => entry.msg === 'supplier request');
    expect(lines.at(-1)).toMatchObject({
      level: 20,
      context: 'SupplierClient',
      supplier: 'kompas',
      action: 'SearchTour_TOWNFROMS',
      outcome: 'ok',
    });
  });

  it('keeps one adapter per supplier, so its limit holds for the whole process', async () => {
    const kompas = (await service.findByCode('kompas'))!;

    expect(service.adapterFor(kompas)).toBe(service.adapterFor((await service.list())[0]!));
  });

  it('gives no adapter for a supplier whose variables are not set', async () => {
    const crystalbay = (await service.findByCode('crystalbay'))!;

    expect(service.adapterFor(crystalbay)).toBeUndefined();
  });

  it('reads enabled from the database every time', async () => {
    const db = app.get<Db>(DATABASE);
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.code, 'crystalbay'));
    try {
      expect((await service.findByCode('crystalbay'))?.enabled).toBe(false);
    } finally {
      await db.update(suppliers).set({ enabled: true }).where(eq(suppliers.code, 'crystalbay'));
    }
    expect((await service.findByCode('crystalbay'))?.enabled).toBe(true);
  });

  it('is available to the worker as well', async () => {
    let worker: INestApplicationContext | undefined;
    try {
      worker = await createWorkerApp(
        loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', DATABASE_URL: inject('databaseUrl') }),
      );
      const fromWorker = worker.get(SuppliersService);

      expect((await fromWorker.list()).map((s) => [s.code, s.configured])).toEqual([
        ['kompas', false],
        ['crystalbay', false],
      ]);
    } finally {
      await worker?.close();
    }
  });
});
```

Kompas в тесте настроен и смотрит на тестовый сервер, у Crystal Bay переменных нет. Последний тест проверяет весь журнал файла — к этому моменту приложение уже сделало запросы с токеном.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. `suppliers.int-spec.ts` не загружается: `Error: Cannot find module '../src/suppliers/suppliers.service.js' imported from …/apps/api/test/suppliers.int-spec.ts`. Строки `Test Files  1 failed | 50 passed (51)` и `Tests  685 passed (685)`.

- [ ] **Step 3: Написать сервис и подключить модуль**

Создайте `apps/api/src/suppliers/suppliers.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { AppConfig, SupplierCredentials } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type Supplier, type SupplierAdapter, suppliers } from '../db/schema.js';
import { SamoAdapter } from './samo/samo-adapter.js';
import { SamoTransport } from './samo/samo-transport.js';
import type { TravelSupplier } from './travel-supplier.js';

/** Log context of the supplier clients' lines (one per request). */
export const SUPPLIER_CLIENT_LOG_CONTEXT = 'SupplierClient';

/** A supplier as the rest of the application sees it. */
export interface SupplierState {
  id: string;
  code: string;
  name: string;
  adapter: SupplierAdapter;
  /** `N` of its `SUPPLIER_<N>_*` variables. */
  envIndex: number;
  /** Switched on by an administrator (the `enabled` column). */
  enabled: boolean;
  /** Its address and token are in the environment, so requests can be made. */
  configured: boolean;
}

/**
 * The suppliers of the database paired with their credentials from the environment. Rows are read
 * on every call (an administrator can switch a supplier off at any time); an adapter is made once
 * per supplier and process and kept, so its limit on requests at a time holds for the whole
 * process. The address and the token go nowhere but into the adapter.
 */
@Injectable()
export class SuppliersService {
  readonly #adapters = new Map<string, TravelSupplier>();

  constructor(
    @InjectDb() private readonly db: Db,
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(SUPPLIER_CLIENT_LOG_CONTEXT) private readonly clientLogger: PinoLogger,
  ) {}

  /** Every supplier, in the order of their environment numbers. A handful of rows: not paged. */
  async list(): Promise<SupplierState[]> {
    const rows = await this.db.select().from(suppliers).orderBy(asc(suppliers.envIndex));
    return rows.map((row) => this.#state(row));
  }

  async findById(id: string): Promise<SupplierState | undefined> {
    const [row] = await this.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    return row && this.#state(row);
  }

  async findByCode(code: string): Promise<SupplierState | undefined> {
    const [row] = await this.db.select().from(suppliers).where(eq(suppliers.code, code)).limit(1);
    return row && this.#state(row);
  }

  /**
   * The adapter of a configured supplier; undefined when its variables are not set. Whether the
   * supplier is switched on is the caller's decision (`enabled`): a search leaves a switched-off
   * supplier out, an administrator may still check it.
   */
  adapterFor(supplier: SupplierState): TravelSupplier | undefined {
    const cached = this.#adapters.get(supplier.id);
    if (cached) return cached;
    const credentials = this.config.suppliers.get(supplier.envIndex);
    if (!credentials) return undefined;
    const adapter = this.#createAdapter(supplier, credentials);
    this.#adapters.set(supplier.id, adapter);
    return adapter;
  }

  #createAdapter(supplier: SupplierState, credentials: SupplierCredentials): TravelSupplier {
    switch (supplier.adapter) {
      case 'samo':
        return new SamoAdapter(
          new SamoTransport({
            supplierCode: supplier.code,
            credentials,
            logger: this.clientLogger,
          }),
        );
    }
  }

  #state(row: Supplier): SupplierState {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      adapter: row.adapter,
      envIndex: row.envIndex,
      enabled: row.enabled,
      configured: this.config.suppliers.has(row.envIndex),
    };
  }
}
```

Создайте `apps/api/src/suppliers/suppliers.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { SuppliersService } from './suppliers.service.js';

/**
 * Suppliers and their adapters, for the web role (search, the admin panel) and the worker
 * (catalog sync) alike. No routes yet: the «Поставщики» section comes in part 5.
 */
@Module({
  providers: [SuppliersService],
  exports: [SuppliersService],
})
export class SuppliersModule {}
```

Замените содержимое `apps/api/src/web.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { DestinationStream } from 'pino';
import { AuthModule } from './auth/auth.module.js';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './db/database.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { loggerModule } from './logging/logger.js';
import { ManagersModule } from './managers/managers.module.js';
import { QueueModule } from './queue/queue.module.js';
import { SuppliersModule } from './suppliers/suppliers.module.js';

export interface WebModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
}

/** Root module of the web role: the HTTP API. */
@Module({})
export class WebModule {
  static forRoot(config: AppConfig, options: WebModuleOptions = {}): DynamicModule {
    return {
      module: WebModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        // QueueModule must stay after DatabaseModule, so it shuts down before the pool closes.
        DatabaseModule.forRoot('amin-web'),
        QueueModule.forRoot('web'),
        AuthModule,
        ManagersModule,
        SuppliersModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

Замените содержимое `apps/api/src/worker/worker.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { DestinationStream } from 'pino';
import type { AppConfig } from '../config/config.js';
import { ConfigModule } from '../config/config.module.js';
import { DatabaseModule } from '../db/database.module.js';
import { loggerModule } from '../logging/logger.js';
import { QUEUE_POLL_SECONDS } from '../queue/pg-boss.js';
import { QueueModule } from '../queue/queue.module.js';
import { cleanupQueue } from '../queue/queues.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { CleanupService } from './cleanup.service.js';
import { HeartbeatService } from './heartbeat.service.js';
import {
  JOB_HANDLERS,
  JOB_RUNNER_OPTIONS,
  type JobHandler,
  jobHandler,
  JobRunner,
} from './job-runner.js';

export interface WorkerModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
  /** Handlers a test adds to the application's own. */
  extraJobHandlers?: readonly JobHandler[];
  /** Between polls of an idle queue, in seconds; tests shorten it. */
  queuePollSeconds?: number;
}

/** The handlers every worker runs. Later parts add theirs here. */
function appJobHandlers(cleanup: CleanupService): JobHandler[] {
  return [
    jobHandler(cleanupQueue, async () => {
      await cleanup.run();
    }),
  ];
}

/** Root module of the worker role: background jobs. No controllers, no HTTP. */
@Module({})
export class WorkerModule {
  static forRoot(config: AppConfig, options: WorkerModuleOptions = {}): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        // QueueModule must stay after DatabaseModule, so it shuts down before the pool closes.
        DatabaseModule.forRoot('amin-worker'),
        QueueModule.forRoot('worker'),
        SuppliersModule,
      ],
      providers: [
        HeartbeatService,
        CleanupService,
        {
          provide: JOB_HANDLERS,
          inject: [CleanupService],
          useFactory: (cleanup: CleanupService): JobHandler[] => [
            ...appJobHandlers(cleanup),
            ...(options.extraJobHandlers ?? []),
          ],
        },
        {
          provide: JOB_RUNNER_OPTIONS,
          useValue: { queuePollSeconds: options.queuePollSeconds ?? QUEUE_POLL_SECONDS },
        },
        JobRunner,
      ],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  51 passed (51)` и `Tests  692 passed (692)`.

- [ ] **Step 5: Описание**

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
- Правила: действует только работающий администратор, и это проверяется заново внутри транзакции под общей блокировкой (`pg_advisory_xact_lock`), а не только при входе запроса: администратор, которого только что понизили или отключили, не завершит уже отправленный запрос (403 `FORBIDDEN`). Свою роль изменить и себя отключить нельзя (403 `CANNOT_CHANGE_OWN_ACCESS`; id сравниваются без учёта регистра), свой пароль меняется в «Сменить пароль», а не сбросом (403 `CANNOT_RESET_OWN_PASSWORD`). Вместе эти правила гарантируют, что работающий администратор есть всегда: действует только он сам, а себя он понизить не может; два администратора, одновременно понижающие друг друга, выполняются по очереди, и второй получает отказ. Почта уникальна без учёта регистра (409 `MANAGER_EMAIL_TAKEN`), неизвестный id — 404 `MANAGER_NOT_FOUND`, id не в формате UUID — 400.
- В журнал пишутся `manager created`, `manager updated` (с перечнем изменённых полей и числом завершённых сессий), `manager password reset` и отказы `manager change refused` (с действием и причиной) — с идентификаторами администратора (`actorId`) и учётной записи (`managerId`); ни почта, ни пароль туда не попадают.

## Очередь задач

- Очередь — [pg-boss](https://pgboss.io) 12 в той же базе, схема `pgboss`. Схему ставит миграция `0003_pgboss.sql` — вывод `getConstructionPlans('pgboss')` без собственной обёртки `BEGIN … COMMIT` (её `COMMIT` завершил бы транзакцию мигратора на середине); файл создаёт `pgbossInstallSql()` из `apps/api/src/queue/pgboss-sql.ts`, руками он не правится, тест сверяет их. Очереди из реестра `apps/api/src/queue/queues.ts` создаёт и обновляет шаг миграции `dist/migrate.js` (`pnpm db:migrate`, `pnpm dev`): ни один процесс не зависит от того, какой стартовал первым. При обновлении pg-boss нужна новая custom-миграция из `getMigrationPlans()`, пропущенная через ту же `withoutTransaction()`, и новое значение `PGBOSS_SCHEMA_VERSION` — иначе worker не стартует.
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; в админке её покажет раздел «Ошибки» с первой части этапа 2; вернуть в работу — `redrive`). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут и сессии — истёкшие, старше 90 дней или деактивированных менеджеров.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Поставщики

- Записи поставщиков — в таблице `suppliers`; их создают миграции (`0005_suppliers_seed.sql`: `kompas` — Kompas, `crystalbay` — Crystal Bay), админка поставщиков не создаёт. Адреса и токена в базе нет: поставщик с номером `N` (колонка `env_index`) берёт их из переменных `SUPPLIER_<N>_BASE_URL` и `SUPPLIER_<N>_API_TOKEN`. Заданы обе — поставщик настроен; обе не заданы или пусты — не настроен, запросов к нему нет. Адрес — `https://` (`http://` только для `localhost`, `127.0.0.1`, `::1`: токен идёт в строке запроса). Одна переменная без другой, адрес не https или с логином, строкой запроса, якорем, токен с пробелом — процесс не стартует и называет переменную, не печатая значения; если в старом `.env` остался адрес с пустым токеном, закомментируйте адрес. Токен, в котором есть что-то кроме букв, цифр, `-`, `_` и `.`, пишите в одинарных кавычках (`SUPPLIER_1_API_TOKEN='a$b&c'`): `deploy.sh` исполняет `/opt/amin/.env` как bash, а Compose подставляет `$` в значениях. При `pnpm dev` с заданными переменными процессы держат настоящие токены в памяти. `SUPPLIER_<N>_XMLGATE_TOKEN` не читается: XML Gate не используется. На сервере переменные `SUPPLIER_1_*` и `SUPPLIER_2_*` из `/opt/amin/.env` получают web и worker (и их пробный запуск при выкладке), шаг миграций — нет.
- `SuppliersService` (в web и в worker): поставщики с состоянием (`configured` — переменные заданы, `enabled` — включён администратором), поиск по id и коду, адаптер настроенного поставщика (`adapterFor`; один на поставщика и процесс). Адаптер SAMO (`apps/api/src/suppliers/samo/`) пока умеет `listDepartures()` (`SearchTour_TOWNFROMS`; название — русское `nameAlt`, если оно есть, иначе `name`); остальные методы контракта `TravelSupplier` добавят части 2 и 4.
- Запрос к поставщику — GET `{адрес}/export/default.php?samo_action=api&version=1.0&oauth_token=…&type=json&action=…`: таймаут 15 с (ожидание своей очереди входит в него), ответ не больше 32 МиБ, не больше двух запросов к поставщику одновременно в процессе (остальные ждут по порядку), перенаправления не выполняются. Ответ проверяется схемой: обязательны только используемые поля. Любой сбой, кроме отмены вызывающим (тогда вызов отклоняется причиной его сигнала), — `SupplierError` с кодом из общего набора спецификации (`auth`, `timeout`, `bad_request`, `narrow_range`, `no_results`, `unavailable`, `unknown`), номером ошибки SAMO и HTTP-статусом, если они есть, и коротким пояснением без токена; адреса запроса, тела ответа и исходной ошибки в нём нет. В журнале — одна строка на запрос (`supplier request` уровнем debug, `supplier request failed` уровнем warn): поставщик, метод, имена параметров (без значений), время и исход.
- Тесты запросов ходят к тестовому серверу SAMO (`apps/api/test/support/fake-samo-server.ts`): он отвечает образцами из `apps/api/test/fixtures/samo/` (производными от примеров документации; часть 7 заменит их обезличенными живыми ответами) или ответом, который задал тест. Живые API поставщиков тесты не вызывают.

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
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
- Образ приложения (`Dockerfile`) один на все роли: `node dist/main.js` (web, по умолчанию), `node dist/worker.js`, `node dist/migrate.js`, `node dist/create-admin.js`. Внутри только рабочие зависимости; код принадлежит root, процесс работает от `node` и изменить его не может; `NODE_ENV=production`, `HOST=0.0.0.0`, `ADMIN_DIST_DIR=/app/admin`, `UV_THREADPOOL_SIZE=8`. Пул соединений с базой ждёт ответа на запрос не дольше 20 с и проверяет соединения TCP keep-alive.
- **Первичная настройка** (один раз): скопировать `deploy/setup-server.sh` на сервер и запустить от root с доменом админки (`bash setup-server.sh admin.example.com`). Скрипт ставит Docker и Compose (пакеты Ubuntu; `live-restore` — обновление Docker не останавливает контейнеры), включает автоматические обновления безопасности с перезагрузкой при необходимости в 22:30 UTC (04:30 по Бишкеку) и межсетевой экран (SSH, 80, 443), добавляет swap, создаёт пользователя `deploy` (группа `docker` — то же, что root) и `/opt/amin/.env` со случайным паролем базы, отключает вход по паролю, если у root уже есть SSH-ключ (иначе громко предупреждает). В конце печатает, что внести в GitHub — окружение `production` (Settings → Environments; развёртывание только из `main`): переменную `DEPLOY_HOST`, секреты `DEPLOY_KNOWN_HOSTS` и `DEPLOY_SSH_KEY` (ключ печатается один раз и удаляется с сервера; если вывод потерян до конца, повторный запуск напечатает его снова; если ключ потерян уже после печати — `rm /home/deploy/.ssh/authorized_keys` и запустить скрипт снова, он выдаст новый) — и запись DNS: **только A, без AAAA** (сеть Docker — IPv4: по IPv6 все клиенты были бы для приложения одним адресом, и один мог бы заблокировать вход всем).
- **Выкладка**: каждый push запускает CI — `pnpm check` и `scripts/e2e-smoke.sh` (PostgreSQL в сервис-контейнере, Chrome раннера), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки). После успешного CI на `main` workflow «Deploy» в задаче `publish` всегда собирает образы этого коммита и публикует их в GitHub Container Registry (`ghcr.io/kubatbek-a/amintravel:<коммит>`, `ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0`); задача `deploy` (окружение `production`, токен только на чтение пакетов) выполняется, только если этот коммит всё ещё последний в `main` (иначе в журнале запуска — замечание «not deployed», поэтому повторный запуск старой выкладки не вернёт старую версию). Она сначала проверяет блокировку выкладки на сервере и, если там ещё идёт выкладка, завершается с ошибкой, ничего не загрузив (код 75 получает запущенный вручную `./deploy.sh`); иначе кладёт `compose.yaml`, `caddy/Caddyfile` и `deploy.sh` в `/opt/amin/incoming/` и запускает их `deploy.sh` с обоими образами по хешу (`<имя>:<тег>@sha256:…`): на сервер попадают ровно собранные этой задачей образы, даже если тег в реестре потом перезаписан из другой ветки; на сервере образ получает свой обычный тег, и `.env`, очистка и ручной откат работают с тегами. Вход в реестр — во временную папку настроек Docker, которая удаляется при любом исходе. Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы. Первая выкладка после настройки сервера, когда в `main` нечего пушить: Actions → Deploy → последний запуск → Re-run all jobs (выкладывает, если его коммит всё ещё последний в `main`). Выкладку, прерванную ночной перезагрузкой (22:30 UTC), — так же перезапустить. Если сервер получает от реестра `denied`: на GitHub в настройках пакета (Package settings → Manage Actions access) добавить репозиторий с правом Read.
- **`deploy.sh`**: одна выкладка за раз (вторая получает код 75); обрыв SSH её не прерывает (журнал — `/opt/amin/deploy.log`); принимает новые файлы, сохранив прежние в `previous/`; проверяет Caddyfile; скачивает недостающие образы (заданный по хешу — именно по хешу); сохраняет копию базы в `backups/` (7 последних, `pg_dump --format=custom`; отказ, если на диске нет места на две); применяет миграции; запускает новые web и worker рядом с работающими в тех же условиях, что и стек (файловая система только для чтения, без привилегий Linux, с `AMIN_RELEASE_CHECK=1`), и ждёт, пока оба станут здоровыми — сломанный релиз отклоняется на этом шаге (остановившийся — сразу), его файлы возвращаются прежними, работающий релиз не затронут, а работающий worker перезапускается и записывает обратно свои расписания; переключает web и worker и, если они не стали здоровыми, возвращает прежний образ и файлы; записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря); пересоздаёт Caddy, если изменились его образ или Caddyfile. Пробный worker во время проверки выполняет настоящие задачи: `AMIN_RELEASE_CHECK=1` ему уже передаётся, но приложение её пока не использует (этап 2 — worker без задач в режиме проверки, раздел 5 общего плана). Сервис `db` выкладка не пересоздаёт: его изменения применяются вручную (`docker compose up -d db` в окно обслуживания).
- **Миграции только добавляют**: новая колонка, таблица, индекс. Удаление или переименование — в два релиза (сначала код перестаёт пользоваться старым, затем отдельный релиз его удаляет): так прежний релиз работает на новой схеме, и отклонённый или откатанный релиз не требует отката базы. Миграция остаётся транзакционной (раздел «База данных»). Если выкладка отклонена на шаге миграций, причина — в выводе `migrate` в `deploy.log` (чаще всего — случай с отметкой времени журнала из раздела «База данных»); база при этом не изменена.
- **Вручную**: оператор входит на сервер как root и выполняет команды в `/opt/amin` от пользователя `deploy` (`cd /opt/amin && sudo -u deploy …`), иначе в `backups/` и `previous/` остаются файлы root. Журналы — `sudo -u deploy docker compose logs -f web worker`; первый администратор — `sudo -u deploy docker compose run --rm --no-deps migrate node dist/create-admin.js --email <почта> --name "<имя>"`; откат на прежний образ — `sudo -u deploy ./deploy.sh <образ>`, где прежний образ — второй в `docker image ls ghcr.io/kubatbek-a/amintravel` или образ из предпоследней строки `done:` в `deploy.log` (на сервере хранятся только текущий и прежний образы; к более старой версии — `git revert` в `main`, и новый коммит выкладывается обычным порядком, или вход в реестр с токеном только на чтение пакетов и `./deploy.sh <образ>`); журнал выкладок — `deploy.log` (последние 5000 строк). Код выхода 3 — новая версия работает, но Caddy не поднялся с новой конфигурацией (причина — в журнале): вернуть прежнюю — `sudo -u deploy cp previous/caddy_Caddyfile caddy/Caddyfile`, вписать в `.env` прежний `CADDY_IMAGE` и выполнить `sudo -u deploy docker compose up -d --no-deps caddy`. Восстановление копии базы: сначала сохранить текущую базу (`sudo -u deploy sh -c 'docker compose exec -T db pg_dump -U amin -d amin --format=custom > backups/before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump'`) — иначе всё, что изменилось после копии, пропадёт без возврата; затем `sudo -u deploy docker compose stop web worker`, база пересоздаётся пустой (`sudo -u deploy docker compose exec -T db psql -U amin -d postgres -c 'DROP DATABASE amin WITH (FORCE)' -c 'CREATE DATABASE amin'`) и копия загружается в неё (`sudo -u deploy sh -c 'docker compose exec -T db pg_restore -U amin -d amin --exit-on-error < backups/<файл>.dump'`); затем миграции работающего образа — `sudo -u deploy docker compose run --rm --no-deps migrate` (копия снята до миграций той выкладки, что работает сейчас: без этого шага её код работал бы на прежней схеме и без её очередей), и только потом `sudo -u deploy docker compose start web worker`. Восстановление поверх существующей базы (`--clean`) не годится — оно спотыкается о секционированные таблицы pg-boss. Копии в `backups/` лежат на том же диске, что и база, — это защита от неудачной выкладки, а не резервное копирование (ежедневные копии во внешнее хранилище — этап 2).
- **Локальная проверка стека** без сервера: `docker build -t amin:local .`, `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy`, затем `docker compose -p amin-local --env-file <файл> -f deploy/compose.yaml up -d --wait` с файлом окружения `DOMAIN=localhost`, `POSTGRES_PASSWORD=<буквы и цифры>`, `APP_IMAGE=amin:local`, `CADDY_IMAGE=amin-caddy:local`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`: админка открывается на https://localhost:8443 с тестовым сертификатом Caddy (для `pnpm e2e` — `E2E_IGNORE_HTTPS_ERRORS=1`). Имя проекта `amin-local`, чтобы не задеть базу разработки (проект `amin`). Проверять собранную админку локально — в Chrome: Safari по директиве CSP `upgrade-insecure-requests` переводит загрузки с `http://localhost` на HTTPS.

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  692 passed (692)`.

- [ ] **Step 7: Коммит**

```bash
git add README.md apps/api/src apps/api/test
git commit -m "feat(suppliers): the suppliers service for web and worker"
```

Run: `git status --short`

Expected: пустой вывод.
