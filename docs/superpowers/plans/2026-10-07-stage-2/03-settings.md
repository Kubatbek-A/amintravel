# Этап 2, часть 3. Настройки — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Администратор меняет настройки поиска и курс сома в разделе «Настройки» админки, без выкладки и перезапуска; каждое изменение записывается в журнал с автором, старым и новым значением. Каждая настройка описана в коде один раз — ключ, группа, схема zod с диапазоном, значение по умолчанию, вид поля — и это описание общее для API и админки. В базе хранятся только изменённые значения. Backend (web и worker) читает настройки с кешем до 30 секунд; сохранённое значение, которое код больше не принимает, заменяется значением по умолчанию и не роняет процесс. Пределы запросов к поставщикам (таймаут, одновременные запросы, размер ответа) теперь берутся из настроек при каждом запросе; изменённый предел одновременных запросов применяется сразу, не теряя ждущих в очереди. Живые API поставщиков не вызываются.

**Architecture:** В `@amin/contracts` — реестр `SETTINGS` (`packages/contracts/src/settings.ts`): группы «Поиск» (`search.*`: время на запрос к поставщику, одновременные запросы, предел размера ответа, запросов на поиск, срок кеша, предложений для AI) и «Бизнес» (`business.kgsRates` — сомов за единицу USD, EUR, RUB, KZT); рядом — контракты API (`settings-api.ts`) и код ошибки `SETTING_NOT_FOUND`. В базе — `settings` (только изменённые значения: `key`, `value` jsonb, `updated_by`, `updated_at`) и `settings_history` (`old_value`, `new_value`, NULL — значение по умолчанию; `manager_id`, `created_at`); миграция `0008_settings.sql` от drizzle-kit и custom `0009_settings_trigger.sql` (триггер `updated_at`). В `apps/api/src/settings/`: `SettingsStore` (чтение; запись — одна транзакция под блокировкой раздела «Менеджеры»: проверка администратора, значение и строка журнала вместе, изменения строго по одному; журнал страницами по id), `SettingsService` (глобальный модуль в web и worker: вся таблица одним запросом не чаще раза в 30 с, общее чтение для одновременных вызовов, проверка схемой, значение по умолчанию вместо непрошедшего, прежние значения при сбое базы), `SettingsAdmin` и `SettingsController` (`GET /api/settings`, `PUT /api/settings/:key`, `DELETE /api/settings/:key`, `GET /api/settings/history`, только `admin`). `ConcurrencyLimit` получает `setMax`; `SamoTransport` вместо трёх чисел получает `limits()` и спрашивает их в начале каждого вызова; `SuppliersService` отдаёт транспорту пределы из настроек (`supplierLimits`); `CatalogJobs` передаёт синхронизации тот же предел одновременных запросов. В админке — раздел «Настройки»: таблицы по группам, форма изменения с проверкой той же схемой, сброс, журнал изменений с подгрузкой.

**Tech Stack:** то же, что в этапе 1 и частях 1–2 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, React 19, Mantine 9, TanStack Query 5, i18next, Vitest 5). Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 4 «Управление» (`settings`: `key`, `value` jsonb, `updated_by`; `settings_history`: `key`, `old_value`, `new_value`, `manager_id`) и «Настройки» (применяются без перезапуска и выкладки, кеш до 30 секунд, проверка диапазона, каждое изменение — в `settings_history`; группы «Поиск» и «Бизнес»), раздел 6 (кеш поиска 5 минут, AI получает до 8 лучших), раздел 9 «Админка» (раздел «Настройки»; `GET /settings`, `PUT /settings/:key`, `GET /settings/history` — только `admin`; тексты в файлах переводов), раздел 12. Общий план этапа: `docs/superpowers/plans/2026-10-07-stage-2/README.md` — разделы 3 (строки «Настройки», «Курс сома», «Админка»), 4 (часть 3), 7, 8 (стартовые пределы: 2 запроса, 6 на поиск, 15 с), 9 «Учесть из части 1» (пределы транспорта становятся настройками: транспорт читает их при каждом вызове, `ConcurrencyLimit` получает `setMax`). План части 2: `02-catalog-sync.md`, строка «Переносы в следующие части»; итоги части 2 — общий план, раздел 9 (синхронизация читает тот же предел одновременных запросов, что транспорт).

**Откуда взят код плана.** План написан без черновой сборки (общий план этапа, «Изменение порядка») на основе `main` 526bcff: каждый файл, который план заменяет целиком, — текущий файл `main` с изменениями этой части (правки итоговой волны части 2 в `catalog-sync.ts`, `catalog-jobs.ts` и `README.md` сохранены). Последняя миграция `main` — `0007_catalog_triggers`. После проверки (ревью и буквальный прогон) и волны исправлений план применён буквально к чистой копии 526bcff задача за задачей (`apply-step.mjs`, команды — как написаны): строки `Tests`, `Test Files` и сообщения шагов «падают» ниже — из этого прогона; после каждой задачи `pnpm check` завершался с кодом 0, рабочая копия после коммита — чистая. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему.

**Решения части 3** (спецификация и общий план их не задают; выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | семь задач: реестр настроек; хранение и журнал; чтение с кешем в web и worker; пределы запросов к поставщикам из настроек; API; раздел админки; описание. `web.module.ts` меняется дважды (модуль настроек в задаче 3, раздел API в задаче 5), `packages/contracts/src/index.ts` — тоже дважды (задачи 1 и 5) | — |
| Где описаны настройки | в `@amin/contracts`, а не в `apps/api`: админка проверяет значение той же схемой, что и сервер, и рисует поле по тому же описанию. Описание: группа, схема zod (её диапазон и есть диапазон настройки), значение по умолчанию, `input` (что нужно полю: `integer` — `min`, `max`, единица; `rates` — валюты, пределы, знаков после запятой). Описание строится вспомогательными функциями (`integerSetting`, `kgsRatesSetting`), поэтому схема и `input` не расходятся | `settings.ts` |
| Подписи настроек | в `apps/admin/src/i18n/ru.ts` (`settings.items.<группа>.<имя>.label`/`.hint`, `settings.groups`), а не в реестре: спецификация (раздел 9) требует, чтобы тексты интерфейса были в файлах переводов. Ключ `search.cacheMinutes` — это и путь `settings.items.search.cacheMinutes` в переводе. Тест админки проверяет, что у каждой настройки и группы есть строки | `ru.ts`, `setting-text.spec.ts` |
| Ключи | `<группа>.<имя>` в camelCase; группа ключа совпадает с группой описания (тест). Новая группа — запись в `SETTING_GROUPS` и в `ru.ts`; остальной код не меняется | `settings.ts` |
| «Поиск» | `search.supplierTimeoutSeconds` 3–120 с, по умолчанию 15; `search.supplierConcurrency` 1–10, 2; `search.supplierMaxResponseMebibytes` 1–256 МиБ, 32; `search.maxRequestsPerSearch` 1–30, 6; `search.cacheMinutes` 0–60 мин, 5 (0 — без кеша); `search.offersForAi` 1–20, 8. Единицы — те, в которых думает администратор (секунды, минуты, МиБ); транспорт переводит в мс и байты (`supplierLimits`). Пределы одни для всех поставщиков: часть 7 покажет, нужны ли разные. «Предложений для AI» — в «Поиске» (это предел выдачи поиска; спецификация относит его к группе AI, которой ещё нет); первые три уже действуют, остальные прочитают часть 4 и этап 4 | `settings.ts` |
| Курс сома | одна настройка `business.kgsRates`: словарь «валюта → сомов за единицу» для USD, EUR, RUB, KZT (валюты операторов региона; другая валюта — изменение кода), любая часть валют; курс от 0,0001 до 10 000, не больше четырёх знаков после запятой (банк публикует тенге как 0,1727); другие ключи, строки, ноль — отказ. По умолчанию курсов нет (`{}`): курс, записанный в код, устареет незаметно, а неверная цена в сомах хуже никакой — у валюты без курса цены в сомах нет. Дата, на которую курс задан, — `updated_at` строки (в API — `updatedAt`, в админке — «когда и кем изменено»), а не отдельное поле значения: второй источник даты расходился бы с первым. Часть 4 сохраняет использованный курс в предложении | `settings.ts` |
| Таблицы | `settings`: `key` (PK), `value` jsonb NOT NULL, `updated_by` → `managers` `ON DELETE SET NULL`, `updated_at` с триггером из `0001` (custom-миграция `0009`, как `0001`, `0005`, `0007`). `settings_history`: `id` uuidv7, `key`, `old_value`/`new_value` jsonb (NULL — сохранённого значения не было или его удалили: действует значение по умолчанию), `manager_id` → `managers` `ON DELETE SET NULL`, `created_at`. Строки журнала только добавляются. Отдельных индексов нет: журнал читается по первичному ключу (id упорядочены по времени), настроек — десятки. Обе миграции только добавляют. Тест схемы `schema.int-spec.ts` очищает `managers` через `TRUNCATE` — список дополнен двумя новыми таблицами (иначе `TRUNCATE` отказывает из-за внешних ключей) | `schema.ts`, `0008`, `0009` |
| Запись | одна короткая транзакция (`SettingsStore.write`): блокировка `MANAGER_ACCESS_LOCK_SQL` раздела «Менеджеры», под ней — проверка, что автор ещё работающий администратор (иначе `ActorNotAdminError` → 403 `FORBIDDEN`, как у «Менеджеров»), чтение сохранённого значения, upsert или удаление, строка журнала. Одна блокировка на все изменения настроек и учётных записей: изменения редки, очередь из них ничего не стоит и не может зациклиться; два изменения одного ключа идут строго по очереди, и старое значение каждой строки журнала — ровно то, что сохранило предыдущее (тест на 8 одновременных изменений). Изменение, после которого действующее значение то же (то же значение — словарь сравнивается без учёта порядка ключей, значение по умолчанию, когда ничего не сохранено, сброс несохранённого), ничего не пишет: `changed: false`, строки журнала нет | `settings-store.ts` |
| Сброс | `DELETE /api/settings/:key` удаляет сохранённое значение (в журнале `new_value` NULL). Спецификация перечисляет `GET`, `PUT` и журнал; сброс — отдельный маршрут, потому что `PUT` значения по умолчанию сохраняет его как выбор администратора (`overridden: true`), и настройка не последует за новым значением по умолчанию в коде | `settings.controller.ts` |
| Чтение | `SettingsService.get(ключ)`: вся таблица одним запросом не чаще раза в 30 с на процесс (`SETTINGS_CACHE_MS`, от начала чтения). Когда период истёк, вызов сразу получает прежние значения, а следующее чтение идёт в фоне — пока им меньше двух периодов (60 с): зависшая база не задерживает запрос к поставщику. До первого удачного чтения и после более долгого простоя вызовы ждут чтения (все — одного и того же), чтобы никто не получил значение, давно заменённое администратором (например, суточная синхронизация каталога после простоя worker). Изменение из админки действует во всех процессах на вызовы, сделанные не раньше чем через минуту после него; админка читает базу напрямую. Значения заморожены (`Object.freeze`; значение по умолчанию курсов — тоже): все получают один и тот же объект. Значение, не прошедшее схему, — значение по умолчанию и одна строка `stored setting ignored: …`, пока оно хранится (исправили и сохранили снова — строка появится снова); ключ, которого код не знает, пропускается молча. Сбой чтения — прежние значения (до первого чтения — значения по умолчанию), строка `settings could not be read; …`, следующая попытка через 30 с; `get` никогда не отклоняется. `SettingsModule` глобальный (как база): один кеш на процесс | `settings.service.ts`, `settings.module.ts` |
| Пределы транспорта | `SamoTransportOptions.limits: () => SamoTransportLimits \| Promise<…>` вместо `timeoutMs`, `maxConcurrency`, `maxResponseBytes`; без него — `SAMO_TRANSPORT_DEFAULTS`. Транспорт спрашивает пределы в начале каждого вызова, до отсчёта таймаута: таймаут вызова неизвестен, пока пределы не получены. Обычно это мгновенно (значения из кеша); ждать чтения базы приходится только до первого удачного чтения настроек и после минуты простоя, и это ожидание ограничено таймаутами базы (5 с на соединение и 20 с на запрос), а вызывающий, чей сигнал прерван, перестаёт ждать сразу. Таймаут и размер — этого вызова, `ConcurrencyLimit.setMax` — до входа в очередь. `setMax`: больший предел сразу запускает ждущих по порядку, меньший не прерывает идущие, ждущие сохраняют место. `timeoutMs` вызова (справочник отелей, 60 с) по-прежнему важнее предела. Сбой получения пределов — `unknown` (`internal error`) без запроса | `concurrency-limit.ts`, `samo-transport.ts`, `suppliers.service.ts` |
| Синхронизация каталога | `CatalogJobs.runSync` читает `search.supplierConcurrency` в начале и передаёт его `CatalogSync.sync` (новый четвёртый параметр, по умолчанию `CATALOG_SYNC_REQUESTS_AT_A_TIME`): синхронизация держит столько же запросов, сколько разрешает транспорт (перенос из части 2). Изменение посреди синхронизации действует со следующей (снижение посреди большой синхронизации даст таймауты части её запросов; редкий случай, синхронизация повторится) | `catalog-jobs.ts`, `catalog-sync.ts` |
| API | только `admin` (`@Roles('admin')`; проверки `Origin`, сессии и смены пароля — общие охранники). `GET /api/settings` — все настройки в порядке реестра: `key`, `group`, `value` (действующее), `default`, `overridden`, `storedValueIgnored`, `input`, `updatedAt`, `updatedBy` (имя). `PUT /api/settings/:key` с `{ value }`: неизвестный ключ — 404 `SETTING_NOT_FOUND` (проверяется до тела; `toString`, `__proto__` — тоже неизвестные), значение проверяется схемой настройки — 400 `VALIDATION_FAILED` с путями внутри `value` (`["value", "KZT"]`); ответ — настройка и `changed`. `GET /api/settings/history?before=&limit=` — новые сначала, по 50 (1–200), курсор `nextBefore` — id последней строки страницы, с именем администратора | `settings-api.ts`, `settings.controller.ts`, `settings-admin.service.ts` |
| Журнал процесса | `setting changed` (info: `actorId`, `key`, `action` — `update`/`reset`), `setting change refused` (warn: то же и `reason`); сами значения — в `settings_history`, не в журнале | `settings-admin.service.ts` |
| Раздел админки | пункт меню «Настройки» только у `admin`, остальным — «Нет доступа» (как «Менеджеры»). Таблица на группу: настройка с пояснением, действующее значение, значение по умолчанию, состояние («Как по умолчанию», «Изменена» с датой и автором, «Сохранённое значение не подходит…»), «Изменить» и «Сбросить» (у изменённых). Сброс — без подтверждения (обратим: прежнее значение в журнале). Форма — обычные текстовые поля (запятая и точка в дроби, пустое поле курса — курса нет), значение проверяется схемой реестра до отправки; отказ сервера показывается в форме. Журнал — таблица с кнопкой «Показать ещё» (`useInfiniteQuery`). Изменение и сброс обновляют настройки и журнал в фоне | `apps/admin/src/settings/`, `settings-page.tsx` |
| Деление сборки | не нужно в этой части: сборка админки — 629,97 кБ до части и 643,67 кБ после (порог предупреждения 1 024 кБ). Загрузку страниц по требованию добавит часть 5 вместе с тяжёлыми страницами | — |
| Переносы в следующие части | Часть 4: поиск читает `search.cacheMinutes`, `search.maxRequestsPerSearch` и `business.kgsRates` (курс сохраняется в предложении). Этап 4: AI читает `search.offersForAi`; группа AI. Часть 5 или позже: защита словаря курсов от одновременной правки двумя администраторами (`expectedUpdatedAt` в `PUT`, 409) и общая функция «блокировка + проверка администратора» для «Менеджеров» и «Настроек». Часть 7: разные пределы для разных поставщиков, если замеры покажут разницу (сейчас одни на всех). Этап 6 или при масштабировании web: предел одновременных запросов считается на процесс (общий план, раздел 7) | — |

**Сколько тестов проходит после каждой задачи.** План основан на `main` 526bcff (часть 2 влита, 16c2718): до части — `Tests  896 passed (896)` и `Test Files  62 passed (62)`. Каждая задача добавляет:

| После задачи | Тестов больше на | Файлов тестов больше на | `Tests` и `Test Files` |
| --- | --- | --- | --- |
| 1 | 34 | 1 | 930 и 63 |
| 2 | 11 | 1 | 941 и 64 |
| 3 | 13 | 2 | 954 и 66 |
| 4 | 16 | 3 | 970 и 69 |
| 5 | 34 | 2 | 1004 и 71 |
| 6 | 23 | 2 | 1027 и 73 |
| 7 | 0 | 0 | 1027 и 73 |

**Часть готова, когда** все семь задач закоммичены и `pnpm check` из корня завершается с кодом 0.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1) и частей 1–2 этапа 2 действуют полностью. К ним добавляются:

1. **Описание настройки — только в `SETTINGS`.** Код сервера и админки берёт диапазон, значение по умолчанию и вид поля из реестра и нигде не повторяет их числами; числа повторяют только тесты, которые закрепляют сами значения, и README.
2. **Значение из базы всегда проходит схему перед использованием;** непрошедшее не роняет процесс и не попадает в код — вместо него значение по умолчанию.
3. **Изменение настройки и строка журнала пишутся одной транзакцией**, под блокировкой раздела «Менеджеры», с повторной проверкой администратора; внутри транзакции нет ничего, кроме этих операторов.
4. **Процесс читает таблицу настроек не чаще раза в `SETTINGS_CACHE_MS`.** Код, которому нужна настройка, вызывает `SettingsService.get` в момент использования, а не запоминает значение при старте.
5. **Тесты не оставляют настроек в общей базе прогона:** каждый файл удаляет свои строки `settings` и `settings_history` (ключи реестра — только в файлах, которые их пишут; тест хранилища — свои ключи `test.settings-store.…`). Токен поставщика по-прежнему только `fake-…`, живые API и `.env` не трогаются.
6. **Миграции только добавляют. Новых зависимостей нет.**

## Review Focus

1. **Журнал без потерь.** Два одновременных изменения пишутся по очереди, старое значение каждой строки — новое значение предыдущей; неизменённое значение не пишется. Тесты: Task 2 (`writes changes made at the same time one after the other, losing none of them`, `writes nothing when the value in force stays the same`, `refuses %s and writes nothing`), Task 5 (`writes two changes made at the same time one after the other`, `records nothing when the value in force stays the same`).
2. **Чтение не падает и не долбит базу.** Тесты: Task 3 (`reads the database once per cache period, then picks up what changed in the background`, `lets callers that arrive before the first read wait for it instead of reading again`, `does not wait for the database while the values read before are less than two periods old`, `waits for the read after a quiet spell, so no long-replaced value is given`, `gives the default for a stored value that no longer passes its schema, and says so once`, `keeps the defaults when the database cannot be read, and tries again a cache period later`, `gives the default for a stored value that does not pass, logging it once`).
3. **Пределы транспорта на каждый запрос.** Тесты: Task 4 (`asks for its limits at the start of every call, and applies what it gets`, `stops waiting for its limits as soon as the caller gives up`, `applies a changed number of requests at a time to the calls that follow`, `lets running work finish when the limit is lowered, and keeps the waiting callers in line`, `sends a supplier as many requests at a time as the setting allows`, `keeps as many requests of a catalog sync under way as it is told`).
4. **Доступ и проверка.** Только администратор, проверка схемой реестра, коды ошибок. Тесты: Task 5 (`access`, `refuses %s with the issues of the value`, `answers 404 for the key %s`), Task 6 (`is neither in the menu nor open to a manager without the admin role`, `changes a number only within its range`, `sets the som rates of some currencies, checking each one`).

---

### Task 1: Реестр настроек

Описание каждой настройки в `@amin/contracts`: группы «Поиск» и «Бизнес», схемы с диапазонами, значения по умолчанию, вид поля для админки.

**Files:**
- Create: `packages/contracts/src/settings.ts`
- Test: `packages/contracts/src/settings.spec.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл: экспорт `settings.js`)

**Interfaces:**
- Consumes: zod 4 (`z.int`, `z.partialRecord`, `z.discriminatedUnion`).
- Produces: `SETTING_GROUPS` (`search`, `business`), `SettingGroup`; `SETTING_UNITS` (`seconds`, `minutes`, `mebibytes`, `count`), `SettingUnit`; `KGS_RATE_CURRENCIES` (`USD`, `EUR`, `RUB`, `KZT`), `KgsRateCurrency`, `KGS_RATE_MIN` (0,0001), `KGS_RATE_MAX` (10 000), `KGS_RATE_FRACTION_DIGITS` (4), `KgsRates`, `KgsRateSchema`; `SettingInputSchema`, `SettingInput` (`{ kind: 'integer', min, max, unit }` или `{ kind: 'rates', currencies, min, max, fractionDigits }`); `SettingDefinition<T>` (`group`, `schema`, `default`, `input`); `SETTINGS` (семь ключей: `search.supplierTimeoutSeconds`, `search.supplierConcurrency`, `search.supplierMaxResponseMebibytes`, `search.maxRequestsPerSearch`, `search.cacheMinutes`, `search.offersForAi`, `business.kgsRates`), `SettingKey`, `SettingValue<K>`, `SETTING_KEYS`, `isSettingKey(key)`, `settingDefinition(key)`.

- [ ] **Step 1: Написать падающий тест**

Создайте `packages/contracts/src/settings.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  isSettingKey,
  KGS_RATE_CURRENCIES,
  SETTING_GROUPS,
  SETTING_KEYS,
  SETTINGS,
  settingDefinition,
} from './settings.js';

describe('the settings registry', () => {
  it('starts from the values of the stage plan', () => {
    expect(
      Object.fromEntries(SETTING_KEYS.map((key) => [key, settingDefinition(key).default])),
    ).toEqual({
      'search.supplierTimeoutSeconds': 15,
      'search.supplierConcurrency': 2,
      'search.supplierMaxResponseMebibytes': 32,
      'search.maxRequestsPerSearch': 6,
      'search.cacheMinutes': 5,
      'search.offersForAi': 8,
      'business.kgsRates': {},
    });
  });

  it.each(SETTING_KEYS)('names %s after its group and accepts its own default', (key) => {
    const definition = settingDefinition(key);

    expect(key.startsWith(`${definition.group}.`)).toBe(true);
    expect(definition.schema.safeParse(definition.default)).toEqual({
      success: true,
      data: definition.default,
    });
  });

  it('has a setting in every group, and lists the groups in the order of the section', () => {
    expect(SETTING_GROUPS).toEqual(['search', 'business']);
    for (const group of SETTING_GROUPS) {
      expect(SETTING_KEYS.some((key) => SETTINGS[key].group === group)).toBe(true);
    }
  });

  it('gives an integer setting the range of its schema as its input', () => {
    const { schema, input } = SETTINGS['search.supplierTimeoutSeconds'];

    expect(input).toEqual({ kind: 'integer', min: 3, max: 120, unit: 'seconds' });
    expect(schema.safeParse(3).success).toBe(true);
    expect(schema.safeParse(120).success).toBe(true);
  });

  it.each([
    ['below the range', 2],
    ['above the range', 121],
    ['a fraction', 15.5],
    ['a string', '15'],
    ['null', null],
    ['nothing', undefined],
  ])('refuses %s for an integer setting', (_name, value) => {
    expect(SETTINGS['search.supplierTimeoutSeconds'].schema.safeParse(value).success).toBe(false);
  });

  it('allows switching the search cache off, and nothing below that', () => {
    const { schema } = SETTINGS['search.cacheMinutes'];

    expect(schema.safeParse(0).success).toBe(true);
    expect(schema.safeParse(-1).success).toBe(false);
  });

  it('takes som rates for some or all of the currencies, with up to four decimals', () => {
    const { schema, input } = SETTINGS['business.kgsRates'];

    expect(input).toEqual({
      kind: 'rates',
      currencies: [...KGS_RATE_CURRENCIES],
      min: 0.0001,
      max: 10_000,
      fractionDigits: 4,
    });
    expect(schema.parse({ USD: 87.45, KZT: 0.1727 })).toEqual({ USD: 87.45, KZT: 0.1727 });
    expect(schema.parse({ USD: 87.45, EUR: 101.2, RUB: 1.08, KZT: 0.1727 })).toEqual({
      USD: 87.45,
      EUR: 101.2,
      RUB: 1.08,
      KZT: 0.1727,
    });
    expect(schema.parse({ EUR: 10_000, RUB: 0.0001 })).toEqual({ EUR: 10_000, RUB: 0.0001 });
    expect(Object.isFrozen(SETTINGS['business.kgsRates'].default)).toBe(true);
  });

  it.each([
    ['a currency outside the list', { USD: 87.45, GBP: 110 }],
    ['a lower-case code', { usd: 87.45 }],
    ['zero', { USD: 0 }],
    ['a negative rate', { USD: -1 }],
    ['a rate over the cap', { USD: 10_000.01 }],
    ['five decimals', { KZT: 0.17271 }],
    ['a rate as a string', { USD: '87.45' }],
    ['a list instead of a map', [87.45]],
    ['null', null],
  ])('refuses som rates with %s', (_name, value) => {
    expect(SETTINGS['business.kgsRates'].schema.safeParse(value).success).toBe(false);
  });

  it.each([
    ['search.supplierTimeoutSeconds', true],
    ['business.kgsRates', true],
    ['search', false],
    ['search.unknown', false],
    ['toString', false],
    ['__proto__', false],
    ['constructor', false],
  ])('knows whether %s is a setting', (key, known) => {
    expect(isSettingKey(key)).toBe(known);
  });
});
```

В файле 34 теста: 9 вызовов `it`/`it.each`, из них `it.each` по семи ключам (7), по шести неверным числам (6), по девяти неверным курсам (9) и по семи ключам для `isSettingKey` (7).

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. Не загружается только `settings.spec.ts`: `Error: Cannot find module './settings.js' imported from …/packages/contracts/src/settings.spec.ts`. Строки `Test Files  1 failed | 62 passed (63)` и `Tests  896 passed (896)`.

- [ ] **Step 3: Написать реестр**

Создайте `packages/contracts/src/settings.ts`:

```ts
import * as z from 'zod';

/*
 * Settings an administrator changes in the «Настройки» section, applied without a release (spec,
 * section 4 «Настройки»). Every setting is described here once, for the API and the admin panel
 * alike: its key, its group, the schema with the allowed range, the default and what the panel
 * needs to draw its input. The database keeps only the values an administrator changed and the
 * log of changes; a key without a stored value has its default.
 *
 * Adding a setting: an entry in SETTINGS built with one of the helpers below (a new group: an
 * entry in SETTING_GROUPS as well), and its label and hint in the admin panel's `ru.ts`
 * (`settings.items`, then `settings.groups` for a new group); a test of the panel checks that
 * every key and group has them. A key removed from SETTINGS leaves its stored value unused:
 * reading ignores keys it does not know.
 */

/** Groups in the order the «Настройки» section shows them. Later stages add theirs (AI, …). */
export const SETTING_GROUPS = ['search', 'business'] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

/** What the number of an integer setting counts; the panel names the unit. */
export const SETTING_UNITS = ['seconds', 'minutes', 'mebibytes', 'count'] as const;
export type SettingUnit = (typeof SETTING_UNITS)[number];

/**
 * Currencies a som rate can be set for: the ones the suppliers quote prices in (SAMO operators
 * of the region: US dollars, euros, roubles, tenge). Another one is a code change: the rates of
 * a currency outside this list would never be read.
 */
export const KGS_RATE_CURRENCIES = ['USD', 'EUR', 'RUB', 'KZT'] as const;
export type KgsRateCurrency = (typeof KGS_RATE_CURRENCIES)[number];
/** Som for one unit of a currency: from a hundredth of a tiyin to ten thousand som. */
export const KGS_RATE_MIN = 0.0001;
export const KGS_RATE_MAX = 10_000;
/** Decimals a rate may have: a bank publishes the rate of tenge as 0.1727. */
export const KGS_RATE_FRACTION_DIGITS = 4;
/** Som per unit of each currency that has a rate; a currency without one gets no som price. */
export type KgsRates = Partial<Record<KgsRateCurrency, number>>;

/** What the admin panel needs to draw the input of a setting; built together with its schema. */
export const SettingInputSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('integer'),
    min: z.int(),
    max: z.int(),
    unit: z.enum(SETTING_UNITS),
  }),
  z.object({
    kind: z.literal('rates'),
    currencies: z.array(z.enum(KGS_RATE_CURRENCIES)),
    min: z.number(),
    max: z.number(),
    fractionDigits: z.int(),
  }),
]);
export type SettingInput = z.infer<typeof SettingInputSchema>;

/** One setting: its group, what values it takes, its value until an administrator sets one. */
export interface SettingDefinition<T = unknown> {
  readonly group: SettingGroup;
  readonly schema: z.ZodType<T>;
  readonly default: T;
  readonly input: SettingInput;
}

/** A whole number from `min` to `max`, counting `unit`. */
function integerSetting(
  group: SettingGroup,
  range: { min: number; max: number; unit: SettingUnit },
  defaultValue: number,
): SettingDefinition<number> {
  return {
    group,
    schema: z.int().min(range.min).max(range.max),
    default: defaultValue,
    input: { kind: 'integer', min: range.min, max: range.max, unit: range.unit },
  };
}

/** True when `value` has at most KGS_RATE_FRACTION_DIGITS decimals (87.45 yes, 0.17271 no). */
function hasRateFractionDigits(value: number): boolean {
  return Number(value.toFixed(KGS_RATE_FRACTION_DIGITS)) === value;
}

/** Som per unit of a currency. */
export const KgsRateSchema = z
  .number()
  .min(KGS_RATE_MIN)
  .max(KGS_RATE_MAX)
  .refine(hasRateFractionDigits, {
    message: `At most ${KGS_RATE_FRACTION_DIGITS} decimals`,
  });

/** The som rates: any of KGS_RATE_CURRENCIES, nothing else. */
function kgsRatesSetting(group: SettingGroup): SettingDefinition<KgsRates> {
  return {
    group,
    schema: z.partialRecord(z.enum(KGS_RATE_CURRENCIES), KgsRateSchema),
    // No rate until an administrator sets one: a rate written into the code would go stale
    // without anyone noticing, and a wrong som price is worse than none. Frozen: every reader
    // gets this same object.
    default: Object.freeze({}),
    input: {
      kind: 'rates',
      currencies: [...KGS_RATE_CURRENCIES],
      min: KGS_RATE_MIN,
      max: KGS_RATE_MAX,
      fractionDigits: KGS_RATE_FRACTION_DIGITS,
    },
  };
}

/**
 * Every setting, by key: `<group>.<name>`, in the order the section shows them. The defaults of
 * «Поиск» are the starting values of the stage plan (README, section 8) and of the SAMO transport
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
  /** Requests to one supplier at a time, per process (web and worker each). */
  'search.supplierConcurrency': integerSetting('search', { min: 1, max: 10, unit: 'count' }, 2),
  /** The longest answer of a supplier read; a longer one fails. */
  'search.supplierMaxResponseMebibytes': integerSetting(
    'search',
    { min: 1, max: 256, unit: 'mebibytes' },
    32,
  ),
  /** Requests to suppliers one search may make (date windows of every supplier together). */
  'search.maxRequestsPerSearch': integerSetting('search', { min: 1, max: 30, unit: 'count' }, 6),
  /** How long the result of a search is reused for the same request; 0 — not at all. */
  'search.cacheMinutes': integerSetting('search', { min: 0, max: 60, unit: 'minutes' }, 5),
  /** How many of the best offers of a search the AI gets. */
  'search.offersForAi': integerSetting('search', { min: 1, max: 20, unit: 'count' }, 8),
  /** Som per unit of a supplier's currency, for the som price shown next to it. */
  'business.kgsRates': kgsRatesSetting('business'),
} as const;

export type SettingKey = keyof typeof SETTINGS;
/** The value of a setting, as its schema gives it. */
export type SettingValue<K extends SettingKey> = (typeof SETTINGS)[K]['default'];

/** Every key, in the order of SETTINGS. */
export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

/** True for a key of SETTINGS; never for a key every object has (`toString`, `__proto__`). */
export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTINGS, key);
}

/** The description of a setting, read through its key as a plain string. */
export function settingDefinition(key: SettingKey): SettingDefinition {
  return SETTINGS[key];
}
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './auth.js';
export * from './errors.js';
export * from './health.js';
export * from './managers.js';
export * from './settings.js';
```

- [ ] **Step 4: Убедиться, что тест проходит**

Run: `pnpm test`

Expected: PASS. `Test Files  63 passed (63)` и `Tests  930 passed (930)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  63 passed (63)` и `Tests  930 passed (930)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src
git commit -m "feat(settings): the settings registry, shared by the API and the admin panel" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Хранение настроек и журнал изменений

Таблицы `settings` и `settings_history`, миграции и `SettingsStore`: чтение сохранённого, запись изменения со строкой журнала в одной транзакции под блокировкой, журнал страницами.

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: таблицы `settings`, `settingsHistory`)
- Create: `apps/api/drizzle/0008_settings.sql`, `apps/api/drizzle/0009_settings_trigger.sql`, `apps/api/drizzle/meta/0008_snapshot.json`, `apps/api/drizzle/meta/0009_snapshot.json` (все четыре создаёт drizzle-kit; содержимое `0009_settings_trigger.sql` пишется руками)
- Modify: `apps/api/drizzle/meta/_journal.json` (дописывает drizzle-kit)
- Create: `apps/api/src/settings/settings-store.ts`
- Test: `apps/api/test/settings-store.int-spec.ts`
- Test: `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/database.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (этап 1): `createdAt()`, `updatedAt()`, функция `set_updated_at()` миграции `0001`, таблица `managers`, `withTransaction`, `Db`, `Tx`, `InjectDb`, `DATABASE_POOL`, `MANAGER_ACCESS_LOCK_SQL`, `ActorNotAdminError` (`managers/manager-accounts.service.ts`).
- Produces: таблицы `settings` (`key` PK, `value`, `updatedBy`, `updatedAt`; внешний ключ `settings_updated_by_managers_id_fk`, триггер `settings_set_updated_at`) и `settingsHistory` (`id`, `key`, `oldValue`, `newValue`, `managerId`, `createdAt`; внешний ключ `settings_history_manager_id_managers_id_fk`); `SettingsStore` (`load(): Promise<StoredSetting[]>`, `loadDetailed(): Promise<StoredSettingDetail[]>`, `findDetailed(key)`, `write(actorId, { key, value, defaultValue }): Promise<boolean>` — `value` undefined удаляет сохранённое, `history({ before?, limit }): Promise<SettingsHistoryPage>`); типы `StoredSetting`, `StoredSettingDetail` (`updatedAt`, `updatedByName`), `SettingChange`, `SettingsHistoryEntry`, `SettingsHistoryPage` (`entries`, `nextBefore`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/settings-store.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import { asc, eq, inArray, like, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { type Manager, managers, settings, settingsHistory } from '../src/db/schema.js';
import { ActorNotAdminError } from '../src/managers/manager-accounts.service.js';
import { SettingsStore } from '../src/settings/settings-store.js';

/**
 * Keys of this file only: the store takes any key, and the settings of the application must not
 * change under other files. Every row of these keys is removed after each test.
 */
const KEY_PREFIX = 'test.settings-store.';
const runId = randomBytes(3).toString('hex');
let counter = 0;
const freshKey = (): string => `${KEY_PREFIX}${runId}.${(counter += 1)}`;

describe('SettingsStore', () => {
  let pool: pg.Pool;
  let db: Db;
  let store: SettingsStore;
  let admin: Manager;
  const created: string[] = [];

  async function createManager(fields: Partial<typeof managers.$inferInsert>): Promise<Manager> {
    const [manager] = await db
      .insert(managers)
      .values({
        email: `settings-store-${runId}-${(counter += 1)}@example.com`,
        name: `Админ ${counter}`,
        passwordHash: 'not-a-hash',
        role: 'admin',
        ...fields,
      })
      .returning();
    created.push(manager!.id);
    return manager!;
  }

  const historyOf = (key: string) =>
    db
      .select()
      .from(settingsHistory)
      .where(eq(settingsHistory.key, key))
      .orderBy(asc(settingsHistory.id));
  const storedOf = async (key: string) =>
    (await db.select().from(settings).where(eq(settings.key, key)))[0];

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    store = new SettingsStore(db, pool);
    admin = await createManager({ name: 'Айгуль' });
  });

  afterEach(async () => {
    await db.delete(settings).where(like(settings.key, `${KEY_PREFIX}%`));
    await db.delete(settingsHistory).where(like(settingsHistory.key, `${KEY_PREFIX}%`));
  });

  afterAll(async () => {
    await db.delete(managers).where(inArray(managers.id, created));
    await pool.end();
  });

  it('stores a value and records the change, with nothing stored before', async () => {
    const key = freshKey();

    expect(await store.write(admin.id, { key, value: { USD: 87.45 }, defaultValue: {} })).toBe(
      true,
    );

    expect(await store.load()).toContainEqual({ key, value: { USD: 87.45 } });
    expect(await storedOf(key)).toMatchObject({ value: { USD: 87.45 }, updatedBy: admin.id });
    expect(await historyOf(key)).toMatchObject([
      { key, oldValue: null, newValue: { USD: 87.45 }, managerId: admin.id },
    ]);
  });

  it('writes nothing when the value in force stays the same', async () => {
    const key = freshKey();

    // The default where nothing is stored, and a reset where nothing is stored.
    expect(await store.write(admin.id, { key, value: 6, defaultValue: 6 })).toBe(false);
    expect(await store.write(admin.id, { key, value: undefined, defaultValue: 6 })).toBe(false);
    expect(await storedOf(key)).toBeUndefined();

    // The same map again, its keys in another order.
    await store.write(admin.id, { key, value: { USD: 87.45, EUR: 101.2 }, defaultValue: {} });
    expect(
      await store.write(admin.id, { key, value: { EUR: 101.2, USD: 87.45 }, defaultValue: {} }),
    ).toBe(false);

    expect(await historyOf(key)).toHaveLength(1);
  });

  it('replaces a stored value, moving its updated_at and updated_by', async () => {
    const key = freshKey();
    const other = await createManager({ name: 'Бакыт' });
    await store.write(admin.id, { key, value: 10, defaultValue: 6 });
    const earlier = new Date(Date.now() - 60_000);
    await db.execute(sql`UPDATE settings SET updated_at = ${earlier} WHERE key = ${key}`);

    expect(await store.write(other.id, { key, value: 12, defaultValue: 6 })).toBe(true);

    const stored = await storedOf(key);
    expect(stored).toMatchObject({ value: 12, updatedBy: other.id });
    expect(stored!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
    expect(await store.findDetailed(key)).toEqual({
      key,
      value: 12,
      updatedAt: stored!.updatedAt,
      updatedByName: 'Бакыт',
    });
    expect(await historyOf(key)).toMatchObject([
      { oldValue: null, newValue: 10, managerId: admin.id },
      { oldValue: 10, newValue: 12, managerId: other.id },
    ]);
  });

  it('removes a stored value to go back to the default, and records that', async () => {
    const key = freshKey();
    await store.write(admin.id, { key, value: 10, defaultValue: 6 });

    expect(await store.write(admin.id, { key, value: undefined, defaultValue: 6 })).toBe(true);

    expect(await storedOf(key)).toBeUndefined();
    expect(await store.findDetailed(key)).toBeUndefined();
    expect(await historyOf(key)).toMatchObject([
      { oldValue: null, newValue: 10 },
      { oldValue: 10, newValue: null },
    ]);
  });

  it('keeps a value equal to the default once one is stored, as an administrator chose it', async () => {
    const key = freshKey();
    await store.write(admin.id, { key, value: 10, defaultValue: 6 });

    expect(await store.write(admin.id, { key, value: 6, defaultValue: 6 })).toBe(true);

    expect(await storedOf(key)).toMatchObject({ value: 6 });
  });

  it.each([
    ['a manager without the admin role', { role: 'manager' as const }],
    ['an administrator who has been switched off', { active: false }],
  ])('refuses %s and writes nothing', async (_name, fields) => {
    const key = freshKey();
    const actor = await createManager(fields);

    await expect(store.write(actor.id, { key, value: 10, defaultValue: 6 })).rejects.toBeInstanceOf(
      ActorNotAdminError,
    );

    expect(await storedOf(key)).toBeUndefined();
    expect(await historyOf(key)).toEqual([]);
  });

  it('writes changes made at the same time one after the other, losing none of them', async () => {
    const key = freshKey();
    const values = [1, 2, 3, 4, 5, 6, 7, 8];

    const results = await Promise.all(
      values.map((value) => store.write(admin.id, { key, value, defaultValue: 0 })),
    );

    expect(results).toEqual(values.map(() => true));
    const history = await historyOf(key);
    expect(history).toHaveLength(values.length);
    // Each change starts from what the one before it stored; the last one is what is stored.
    expect(history[0]!.oldValue).toBeNull();
    for (let index = 1; index < history.length; index += 1) {
      expect(history[index]!.oldValue).toEqual(history[index - 1]!.newValue);
    }
    expect(history.map((row) => Number(row.newValue)).sort((a, b) => a - b)).toEqual(values);
    expect((await storedOf(key))?.value).toEqual(history.at(-1)!.newValue);
  });

  it('gives the stored values with the name of who stored them', async () => {
    const key = freshKey();
    await store.write(admin.id, { key, value: 10, defaultValue: 6 });
    await db.insert(settings).values({ key: freshKey(), value: 'written by hand' });

    const detailed = (await store.loadDetailed()).filter((row) => row.key.startsWith(KEY_PREFIX));

    expect(detailed).toHaveLength(2);
    expect(detailed).toContainEqual({
      key,
      value: 10,
      updatedAt: expect.any(Date) as Date,
      updatedByName: 'Айгуль',
    });
    expect(detailed).toContainEqual(
      expect.objectContaining({ value: 'written by hand', updatedByName: null }),
    );
  });

  it('pages the history newest first, with the name of who made each change', async () => {
    const key = freshKey();
    for (const value of [1, 2, 3, 4, 5]) {
      await store.write(admin.id, { key, value, defaultValue: 0 });
    }
    // Other files' changes may be in the table too: only this key's are counted here.
    const ours = (entries: { key: string; newValue: unknown }[]) =>
      entries.filter((entry) => entry.key === key).map((entry) => entry.newValue);

    const first = await store.history({ limit: 2 });
    expect(ours(first.entries)).toEqual([5, 4]);
    expect(first.entries[0]).toMatchObject({
      key,
      oldValue: 4,
      newValue: 5,
      managerName: 'Айгуль',
      createdAt: expect.any(Date) as Date,
    });
    expect(first.nextBefore).toBe(first.entries[1]!.id);

    const second = await store.history({ before: first.nextBefore!, limit: 2 });
    expect(ours(second.entries)).toEqual([3, 2]);
    const third = await store.history({ before: second.nextBefore!, limit: 2 });
    expect(ours(third.entries)).toEqual([1]);
  });

  it('says there is no older page after the last change', async () => {
    const key = freshKey();
    await store.write(admin.id, { key, value: 1, defaultValue: 0 });
    const [newest] = (await store.history({ limit: 1 })).entries;

    const page = await store.history({ before: newest!.id, limit: 1_000 });

    expect(page.entries.every((entry) => entry.id < newest!.id)).toBe(true);
    expect(page.nextBefore).toBeNull();
  });
});
```

В файле 11 тестов (`it.each` по двум авторам без права — 2).

Тесты миграций, схемы и базы узнают о двух новых таблицах, двух миграциях и триггере. В `migrate.int-spec.ts` миграций становится десять, а тест таймаута блокировки удаляет и новые таблицы, чтобы их миграция снова стала ожидающей; в `schema.int-spec.ts` очистка `managers` захватывает таблицы, которые на неё ссылаются.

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

    expect(result).toEqual({ applied: 10 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'login_attempts',
      'manager_sessions',
      'managers',
      'settings',
      'settings_history',
      'supplier_countries',
      'supplier_departures',
      'supplier_hotels',
      'supplier_meals',
      'supplier_resorts',
      'supplier_routes',
      'suppliers',
    ]);
    const triggers = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_set_updated_at' ORDER BY tgname",
    );
    expect(triggers.map((row) => row.tgname)).toEqual([
      'managers_set_updated_at',
      'settings_set_updated_at',
      'supplier_countries_set_updated_at',
      'supplier_departures_set_updated_at',
      'supplier_hotels_set_updated_at',
      'supplier_meals_set_updated_at',
      'supplier_resorts_set_updated_at',
      'supplier_routes_set_updated_at',
      'suppliers_set_updated_at',
    ]);
    const seeded = await query<{ code: string }>(
      url,
      'SELECT code FROM suppliers ORDER BY env_index',
    );
    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay']);
    expect(await appliedRows(url)).toEqual([{ count: '10' }]);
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
    await query(url, 'DROP TABLE settings, settings_history');
    await query(url, 'DROP SCHEMA pgboss CASCADE');
    await query(
      url,
      'DROP TABLE supplier_departures, supplier_countries, supplier_routes, supplier_resorts, supplier_meals, supplier_hotels, suppliers',
    );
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
    expect(await appliedRows(url)).toEqual([{ count: '10' }]);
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
    expect(results).toEqual([{ applied: 10 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '10' }]);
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
    // Every table that refers to managers goes too: TRUNCATE refuses to leave a reference dangling.
    await pool.query('TRUNCATE TABLE manager_sessions, settings, settings_history, managers');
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
      'settings_history_pkey',
      'settings_pkey',
      'supplier_countries_pkey',
      'supplier_countries_supplier_id_external_id_key',
      'supplier_departures_pkey',
      'supplier_departures_supplier_id_external_id_key',
      'supplier_hotels_pkey',
      'supplier_hotels_supplier_id_country_idx',
      'supplier_hotels_supplier_id_external_id_key',
      'supplier_hotels_supplier_id_resort_idx',
      'supplier_meals_pkey',
      'supplier_meals_supplier_id_external_id_key',
      'supplier_resorts_pkey',
      'supplier_resorts_supplier_id_country_idx',
      'supplier_resorts_supplier_id_external_id_key',
      'supplier_routes_pkey',
      'supplier_routes_supplier_id_country_idx',
      'supplier_routes_supplier_id_departure_country_key',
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
      'settings',
      'settings_history',
      'supplier_countries',
      'supplier_departures',
      'supplier_hotels',
      'supplier_meals',
      'supplier_resorts',
      'supplier_routes',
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

Expected: FAIL, в четырёх файлах:
- `settings-store.int-spec.ts` не загружается: `Error: Cannot find module '../src/settings/settings-store.js' imported from …/apps/api/test/settings-store.int-spec.ts`;
- `schema.int-spec.ts` — все 10 тестов: `beforeEach` падает на `TRUNCATE` (`error: relation "settings" does not exist`);
- `migrate.int-spec.ts` — 4 теста: `applies every migration to an empty database and records each one` (`expected { applied: 8 } to deeply equal { applied: 10 }`), `applies nothing the second time` (`expected [ { count: '8' } ] to deeply equal [ { count: '10' } ]`), `serialises two runners started at the same time: one applies, the other finds nothing` (`expected [ { applied: 8 }, { applied: +0 } ] to deeply equal [ { applied: 10 }, { applied: +0 } ]`), `applies the lock timeout to the migration statements themselves` (`error: table "settings" does not exist`);
- `database.int-spec.ts` — `connects to the database of this run, with the schema migrated` (в списке таблиц нет `settings` и `settings_history`).

Строки `Test Files  4 failed | 60 passed (64)` и `Tests  15 failed | 915 passed (930)`.

- [ ] **Step 3: Схема и миграции**

Замените содержимое `apps/api/src/db/schema.ts` целиком на:

```ts
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  jsonb,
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

/**
 * How the last catalog sync of a supplier ended (`suppliers.last_sync_outcome`): `ok`, a supplier
 * error code (`SUPPLIER_ERROR_CODES`, suppliers/supplier-error.ts), `internal` (a failure on our
 * side: the database, a bug) or `interrupted` (the job was stopped: worker shutdown, expiry). Kept
 * here as plain strings, so the schema does not depend on the supplier code; a test checks that the
 * two lists agree.
 */
export const CATALOG_SYNC_OUTCOMES = [
  'ok',
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'no_results',
  'unavailable',
  'unknown',
  'internal',
  'interrupted',
] as const;
export type CatalogSyncOutcome = (typeof CATALOG_SYNC_OUTCOMES)[number];

/** Rows of each kind of a supplier's catalog. */
export interface CatalogCounts {
  departures: number;
  countries: number;
  routes: number;
  resorts: number;
  meals: number;
  hotels: number;
}

/** What the last successful sync saw (`suppliers.last_sync_counts`). */
export interface CatalogSyncSummary extends CatalogCounts {
  /** Rows of the supplier's answers that could not be read and were left out. */
  skipped: { resorts: number; meals: number; hotels: number };
  /**
   * Rows the supplier no longer listed but that stayed active: a shrink too sharp to trust at
   * once. `all` — the whole catalog (departure cities or countries fell by more than half);
   * `countries` — the countries whose resorts or hotels were kept; `departures` — the departure
   * cities whose routes were kept. The next sync that sees the same takes it as real.
   */
  held: {
    all: boolean;
    countries: string[];
    departures: string[];
    routes: number;
    resorts: number;
    hotels: number;
  };
}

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
    // The state of the catalog sync, for the «Поставщики» section (part 5). All empty until the
    // first sync.
    /** When the last successful sync finished: the catalog is as of this moment. */
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    /** When the last sync, successful or not, started. */
    lastSyncAttemptAt: timestamp('last_sync_attempt_at', { withTimezone: true }),
    lastSyncOutcome: text('last_sync_outcome', { enum: CATALOG_SYNC_OUTCOMES }),
    /**
     * The failure of the last sync in a sentence, without the token or the request; on `ok`, what
     * it held back (see `CatalogSyncSummary.held`), or empty.
     */
    lastSyncError: text('last_sync_error'),
    /** What the last successful sync saw; a failed sync leaves it as it was. */
    lastSyncCounts: jsonb('last_sync_counts').$type<CatalogSyncSummary>(),
  },
  (t) => [
    check('suppliers_adapter_check', sql`${t.adapter} in ('samo')`),
    check('suppliers_env_index_check', sql`${t.envIndex} between 1 and 9`),
    check('suppliers_commission_percent_check', sql`${t.commissionPercent} between 0 and 100`),
    check(
      'suppliers_last_sync_outcome_check',
      sql`${t.lastSyncOutcome} in ('ok', 'auth', 'timeout', 'bad_request', 'narrow_range', 'no_results', 'unavailable', 'unknown', 'internal', 'interrupted')`,
    ),
  ],
);

/*
 * The catalog: each supplier's own departure cities, countries, routes, resorts, meal groups and
 * hotels, as its API numbers them (spec, section 4). A row is keyed by the supplier and the
 * supplier's id (`external_id`, text: SAMO's ids are numbers, another API's need not be). The
 * catalog sync (worker, `catalog.sync`) writes it; search and the admin panel read it.
 *
 * Rows are never deleted: a later offer or lead may refer to one. A row the supplier no longer
 * sends is switched off (`active = false`) by the first complete sync that does not see it, and
 * switched back on if it comes back. Which rows a sync saw is kept in the sync's memory (ids only),
 * not in a column: a "seen in sync N" column would rewrite every row on every sync, and an
 * unchanged catalog is meant to cost no writes at all.
 *
 * `name` is what we show (Russian where the supplier has it), `latin_name` the Latin spelling when
 * the supplier sends one besides (SAMO `name` next to `nameAlt`; reference, question 18).
 */
const catalogSupplierId = () =>
  uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'cascade' });
const catalogActive = () => boolean('active').notNull().default(true);

export const supplierDepartures = pgTable(
  'supplier_departures',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `TOWNFROMINC`. */
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // Also the index of "the departures of a supplier": its leading column is supplier_id.
  (t) => [
    uniqueIndex('supplier_departures_supplier_id_external_id_key').on(t.supplierId, t.externalId),
  ],
);

export const supplierCountries = pgTable(
  'supplier_countries',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `STATEINC`. */
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_countries_supplier_id_external_id_key').on(t.supplierId, t.externalId),
  ],
);

/** Which countries a supplier sells from which departure city (SAMO: STATES of a TOWNFROMINC). */
export const supplierRoutes = pgTable(
  'supplier_routes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    departureExternalId: text('departure_external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Also the index of "the countries from a departure city".
    uniqueIndex('supplier_routes_supplier_id_departure_country_key').on(
      t.supplierId,
      t.departureExternalId,
      t.countryExternalId,
    ),
    // "Which departure cities sell this country": search picks suppliers by it (part 4).
    index('supplier_routes_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
  ],
);

export const supplierResorts = pgTable(
  'supplier_resorts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO town id, the search filter `TOWNS`. */
    externalId: text('external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_resorts_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    // The resorts of a country, for the search form and the AI (parts 4 and 5).
    index('supplier_resorts_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
  ],
);

/**
 * Meal groups (`AI`, `BB`, …): SAMO `SearchTour_MEALS` gives the groups, whose ids are what the
 * search filter `MEALS` takes; a price names its meal by another id (`mealKey`).
 */
export const supplierMeals = pgTable(
  'supplier_meals',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('supplier_meals_supplier_id_external_id_key').on(t.supplierId, t.externalId)],
);

/**
 * Hotels, from SAMO `SearchTour_HOTELS`: what search and the AI need to name, place and filter a
 * hotel. Its description, photos and attributes come later, with hotel details.
 */
export const supplierHotels = pgTable(
  'supplier_hotels',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO hotel id: the search filter `HOTELS` and `hotelKey` of a price. */
    externalId: text('external_id').notNull(),
    /** The country it was listed under: "the hotels of a country" without a join over resorts. */
    countryExternalId: text('country_external_id').notNull(),
    /** SAMO `townKey`. */
    resortExternalId: text('resort_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    /** The category as the supplier writes it (`*****`, `HV-1`, `3+`); empty when it has none. */
    stars: text('stars'),
    /** SAMO `starKey`: the id of that category. */
    starKey: text('star_key'),
    /**
     * SAMO `starGroupList`: the category groups the hotel belongs to, whose ids are what the
     * search filter `STARS` takes (part 4 filters by stars with them).
     */
    starGroupKeys: text('star_group_keys')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Both or neither: a hotel on the map (the AI's "near the sea", part 4). */
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_hotels_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    index('supplier_hotels_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
    index('supplier_hotels_supplier_id_resort_idx')
      .on(t.supplierId, t.resortExternalId)
      .where(sql`${t.active}`),
    check('supplier_hotels_latitude_check', sql`${t.latitude} between -90 and 90`),
    check('supplier_hotels_longitude_check', sql`${t.longitude} between -180 and 180`),
    check(
      'supplier_hotels_coordinates_check',
      sql`(${t.latitude} is null) = (${t.longitude} is null)`,
    ),
  ],
);

/**
 * The settings an administrator changed (spec, section 4 «Настройки»), and only those: a key
 * without a row has the default of its description in code (`SETTINGS`, @amin/contracts). A value
 * is checked against that description whenever it is read, so a row an older release wrote never
 * breaks a newer one: a value that no longer passes falls back to the default.
 */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  /** The administrator who stored the value; empty for a row written outside the admin panel. */
  updatedBy: uuid('updated_by').references(() => managers.id, { onDelete: 'set null' }),
  updatedAt: updatedAt(),
});

/**
 * Every change of a setting: who changed what, from what, to what. Rows are only added. The id is
 * time-ordered (uuidv7) and changes of settings are written one at a time (SettingsStore), so the
 * id gives the order of the changes; the history is read newest first by it.
 */
export const settingsHistory = pgTable('settings_history', {
  id: uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`),
  key: text('key').notNull(),
  /** The stored value before the change; NULL: there was none, the default was in force. */
  oldValue: jsonb('old_value'),
  /** The stored value after the change; NULL: it was removed, the default is in force. */
  newValue: jsonb('new_value'),
  managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

export type Manager = typeof managers.$inferSelect;
export type NewManager = typeof managers.$inferInsert;
export type ManagerSession = typeof managerSessions.$inferSelect;
export type NewManagerSession = typeof managerSessions.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type Supplier = typeof suppliers.$inferSelect;
export type SupplierDepartureRow = typeof supplierDepartures.$inferSelect;
export type SupplierCountryRow = typeof supplierCountries.$inferSelect;
export type SupplierRouteRow = typeof supplierRoutes.$inferSelect;
export type SupplierResortRow = typeof supplierResorts.$inferSelect;
export type SupplierMealRow = typeof supplierMeals.$inferSelect;
export type SupplierHotelRow = typeof supplierHotels.$inferSelect;
```

Run: `pnpm --filter @amin/api db:generate --name settings`

Expected: код выхода 0; в выводе `12 tables`, строки `settings 4 columns 0 indexes 1 fks`, `settings_history 6 columns 0 indexes 1 fks` и `[✓] Your SQL migration file ➜ drizzle/0008_settings.sql 🚀`. Появились `apps/api/drizzle/0008_settings.sql` и `apps/api/drizzle/meta/0008_snapshot.json`, в `_journal.json` — запись `0008_settings`.

Сравните `apps/api/drizzle/0008_settings.sql` с текстом ниже (его выдал drizzle-kit 0.31.11 по этой схеме) — он должен совпасть до символа, кроме перевода строки в конце: drizzle-kit пишет файл без него (например, `diff <(cat apps/api/drizzle/0008_settings.sql; echo) файл-с-текстом-ниже`). Отличие означает расхождение схемы: остановитесь и сообщите.

```sql
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings_history" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"key" text NOT NULL,
	"old_value" jsonb,
	"new_value" jsonb,
	"manager_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_updated_by_managers_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings_history" ADD CONSTRAINT "settings_history_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;
```

Run: `pnpm --filter @amin/api db:generate --custom --name settings_trigger`

Expected: код выхода 0; `Prepared empty file for your custom SQL migration!` и `[✓] Your SQL migration file ➜ drizzle/0009_settings_trigger.sql 🚀`. Появились `apps/api/drizzle/0009_settings_trigger.sql` (заглушка) и `apps/api/drizzle/meta/0009_snapshot.json`, в `_journal.json` — запись `0009_settings_trigger`.

- [ ] **Step 4: Триггер `updated_at`**

Только после команд шага 3 (иначе `--custom` встретит готовый файл):

Замените содержимое `apps/api/drizzle/0009_settings_trigger.sql` целиком на:

```sql
-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit does not model
-- triggers. The settings table keeps its updated_at with the function of migration 0001, like
-- every other table that has one; a write that stores the same value does not move it.
CREATE TRIGGER settings_set_updated_at
BEFORE UPDATE ON settings
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
```

Снимки и журнал остаются такими, какими их создал drizzle-kit (в них случайные `id` и время создания).

Run: `pnpm --filter @amin/api db:check && pnpm --filter @amin/api db:generate`

Expected: код выхода 0; `Everything's fine 🐶🔥`, затем `No schema changes, nothing to migrate 😴`.

- [ ] **Step 5: Хранилище настроек**

Создайте `apps/api/src/settings/settings-store.ts`:

```ts
import { isDeepStrictEqual } from 'node:util';
import { Inject, Injectable } from '@nestjs/common';
import { desc, eq, lt, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { managers, settings, settingsHistory } from '../db/schema.js';
import {
  ActorNotAdminError,
  MANAGER_ACCESS_LOCK_SQL,
} from '../managers/manager-accounts.service.js';

/** A stored value, as the database has it: not yet checked against the setting's schema. */
export interface StoredSetting {
  key: string;
  value: unknown;
}

/** A stored value with when and by whom it was stored: what the «Настройки» section shows. */
export interface StoredSettingDetail extends StoredSetting {
  updatedAt: Date;
  /** The administrator's name; null for a row written outside the admin panel. */
  updatedByName: string | null;
}

/** A change to store: a new value for `key`, or none (`value` undefined) — back to the default. */
export interface SettingChange {
  key: string;
  /** The checked value to store; undefined removes the stored value. */
  value: unknown;
  /** The setting's default: storing it where nothing is stored changes nothing. */
  defaultValue: unknown;
}

/** One change of the history. */
export interface SettingsHistoryEntry {
  id: string;
  key: string;
  /** The stored value before; null: none, the default was in force. */
  oldValue: unknown;
  /** The stored value after; null: removed, the default is in force. */
  newValue: unknown;
  /** The administrator's name; null when the change was not made in the admin panel. */
  managerName: string | null;
  createdAt: Date;
}

export interface SettingsHistoryPage {
  /** Newest first. */
  entries: SettingsHistoryEntry[];
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: string | null;
}

/**
 * The `settings` and `settings_history` tables. Every write is one short transaction under the
 * access lock of the «Менеджеры» section (MANAGER_ACCESS_LOCK_SQL): the administrator is checked
 * again under it (one demoted or switched off a moment ago changes nothing), and two changes of
 * settings, of the same key or not, are written one after the other — so the old value of each
 * history row is exactly what the change before it stored, and no change is lost. Changes of
 * settings are rare: one lock for them and for the accounts costs nothing and cannot deadlock.
 */
@Injectable()
export class SettingsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** Every stored value. A few dozen rows at most: read whole. */
  async load(): Promise<StoredSetting[]> {
    return this.db.select({ key: settings.key, value: settings.value }).from(settings);
  }

  /** Every stored value with when and by whom it was stored. */
  async loadDetailed(): Promise<StoredSettingDetail[]> {
    return this.db
      .select({
        key: settings.key,
        value: settings.value,
        updatedAt: settings.updatedAt,
        updatedByName: managers.name,
      })
      .from(settings)
      .leftJoin(managers, eq(managers.id, settings.updatedBy));
  }

  /** The stored value of one key with when and by whom it was stored; undefined when none. */
  async findDetailed(key: string): Promise<StoredSettingDetail | undefined> {
    const [row] = await this.db
      .select({
        key: settings.key,
        value: settings.value,
        updatedAt: settings.updatedAt,
        updatedByName: managers.name,
      })
      .from(settings)
      .leftJoin(managers, eq(managers.id, settings.updatedBy))
      .where(eq(settings.key, key))
      .limit(1);
    return row;
  }

  /**
   * Stores the change made by the administrator `actorId` and records it in the history, both or
   * neither. Returns false, writing nothing, when the value in force stays the same: the same
   * value again, the default where nothing is stored, a reset where nothing is stored. Throws
   * ActorNotAdminError when the actor is no longer an active administrator.
   */
  async write(actorId: string, change: SettingChange): Promise<boolean> {
    return withTransaction(this.pool, async (tx) => {
      await tx.execute(sql.raw(MANAGER_ACCESS_LOCK_SQL));
      await this.#checkActor(tx, actorId);
      const [current] = await tx
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, change.key));
      const unchanged =
        change.value === undefined
          ? current === undefined
          : isDeepStrictEqual(
              current === undefined ? change.defaultValue : current.value,
              change.value,
            );
      if (unchanged) return false;
      if (change.value === undefined) {
        await tx.delete(settings).where(eq(settings.key, change.key));
      } else {
        await tx
          .insert(settings)
          .values({ key: change.key, value: change.value, updatedBy: actorId })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value: change.value, updatedBy: actorId },
          });
      }
      await tx.insert(settingsHistory).values({
        key: change.key,
        oldValue: current?.value ?? null,
        newValue: change.value ?? null,
        managerId: actorId,
      });
      return true;
    });
  }

  /** A page of the history, newest first: `limit` changes older than the change `before`. */
  async history(options: { before?: string; limit: number }): Promise<SettingsHistoryPage> {
    const rows = await this.db
      .select({
        id: settingsHistory.id,
        key: settingsHistory.key,
        oldValue: settingsHistory.oldValue,
        newValue: settingsHistory.newValue,
        managerName: managers.name,
        createdAt: settingsHistory.createdAt,
      })
      .from(settingsHistory)
      .leftJoin(managers, eq(managers.id, settingsHistory.managerId))
      .where(options.before === undefined ? undefined : lt(settingsHistory.id, options.before))
      .orderBy(desc(settingsHistory.id))
      // One more than asked: whether an older page exists, without counting the table.
      .limit(options.limit + 1);
    const entries = rows.slice(0, options.limit);
    return {
      entries,
      nextBefore: rows.length > options.limit ? entries.at(-1)!.id : null,
    };
  }

  /** The actor, read again under the lock: still an active administrator, or the write stops. */
  async #checkActor(tx: Tx, actorId: string): Promise<void> {
    const [actor] = await tx
      .select({ role: managers.role, active: managers.active })
      .from(managers)
      .where(eq(managers.id, actorId));
    if (actor?.role !== 'admin' || !actor.active) throw new ActorNotAdminError();
  }
}
```

- [ ] **Step 6: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  64 passed (64)` и `Tests  941 passed (941)`.

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  64 passed (64)` и `Tests  941 passed (941)`.

- [ ] **Step 8: Коммит**

```bash
git add apps/api/src apps/api/drizzle apps/api/test
git commit -m "feat(settings): settings and the history of their changes in the database" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Чтение настроек с кешем в web и worker

`SettingsService`: значение в силе для ключа, вся таблица одним запросом не чаще раза в 30 секунд, общее чтение для одновременных вызовов, значение по умолчанию вместо непрошедшего схему, прежние значения при сбое базы. Глобальный `SettingsModule` в обоих процессах.

**Files:**
- Create: `apps/api/src/settings/settings.service.ts`, `apps/api/src/settings/settings.module.ts`
- Test: `apps/api/src/settings/settings.service.spec.ts`, `apps/api/test/settings-service.int-spec.ts`
- Modify: `apps/api/src/web.module.ts`, `apps/api/src/worker/worker.module.ts` (весь файл каждый: `SettingsModule` в imports)

**Interfaces:**
- Consumes (Task 1): `SETTINGS`, `isSettingKey`, `settingDefinition`, `SettingKey`, `SettingValue`; (Task 2): `SettingsStore`, `StoredSetting`.
- Produces: `SETTINGS_CACHE_MS` (30 000), `SettingsService.get<K>(key): Promise<SettingValue<K>>` (никогда не отклоняется; не ждёт базу, пока прочитанному меньше двух периодов; значения заморожены), `SettingsSource`, `SettingsLogger`; `SettingsModule` (глобальный: `SettingsStore`, `SettingsService`); строки журнала `stored setting ignored: it does not pass its schema, the default is in force` (warn: `key`, `path`, `problem`) и `settings could not be read; the values read before stay in force` (warn: `err`), контекст `SettingsService`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/settings/settings.service.spec.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredSetting } from './settings-store.js';
import { SETTINGS_CACHE_MS, SettingsService, type SettingsLogger } from './settings.service.js';

/** A stand-in for the database: what it holds now, and how many times it was read. */
function fakeSource(initial: StoredSetting[] = []) {
  const source = {
    rows: initial,
    reads: 0,
    failure: undefined as Error | undefined,
    /** When set, a read waits until the test resolves it. */
    gate: undefined as Promise<void> | undefined,
    async load(): Promise<StoredSetting[]> {
      source.reads += 1;
      if (source.gate) await source.gate;
      if (source.failure) throw source.failure;
      // A copy: the service must not see a later change of the test's rows until it reads again.
      return source.rows.map((row) => ({ ...row }));
    },
  };
  return source;
}

function recordingLogger() {
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger: SettingsLogger = {
    warn: (fields, message) => {
      lines.push({ fields, message });
    },
  };
  return { logger, lines };
}

/** A promise that stays pending until the test opens it. */
function gate() {
  let open = (): void => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

/** Lets a read started in the background finish (the timers of the test are real). */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('SettingsService', () => {
  beforeEach(() => {
    // Only the clock of the cache period is fake; setImmediate stays real for `settle`.
    vi.useFakeTimers({ toFake: ['performance'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the default of a setting nothing is stored for', async () => {
    const service = new SettingsService(fakeSource(), recordingLogger().logger);

    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
    expect(await service.get('business.kgsRates')).toEqual({});
  });

  it('gives a stored value that passes its schema, frozen', async () => {
    const source = fakeSource([
      { key: 'search.supplierConcurrency', value: 4 },
      { key: 'business.kgsRates', value: { USD: 87.45 } },
    ]);
    const service = new SettingsService(source, recordingLogger().logger);

    expect(await service.get('search.supplierConcurrency')).toBe(4);
    const rates = await service.get('business.kgsRates');
    expect(rates).toEqual({ USD: 87.45 });
    expect(Object.isFrozen(rates)).toBe(true);
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
  });

  it('reads the database once per cache period, then picks up what changed in the background', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('search.supplierConcurrency')).toBe(4);

    source.rows = [{ key: 'search.supplierConcurrency', value: 1 }];
    vi.advanceTimersByTime(SETTINGS_CACHE_MS - 1);
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
    expect(source.reads).toBe(1);

    vi.advanceTimersByTime(1);
    // The period is over: the values read before at once, the next read in the background.
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);
    await settle();
    expect(await service.get('search.supplierConcurrency')).toBe(1);
    expect(source.reads).toBe(2);
  });

  it('lets callers that arrive before the first read wait for it instead of reading again', async () => {
    const source = fakeSource([{ key: 'search.offersForAi', value: 5 }]);
    const first = gate();
    source.gate = first.opened;
    const service = new SettingsService(source, recordingLogger().logger);

    const values = Array.from({ length: 10 }, () => service.get('search.offersForAi'));
    first.open();

    expect(await Promise.all(values)).toEqual(Array.from({ length: 10 }, () => 5));
    expect(source.reads).toBe(1);
  });

  it('does not wait for the database while the values read before are less than two periods old', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    await service.get('search.supplierConcurrency');
    const hanging = gate();
    source.gate = hanging.opened;
    source.rows = [{ key: 'search.supplierConcurrency', value: 1 }];
    vi.advanceTimersByTime(2 * SETTINGS_CACHE_MS - 1);

    // The read now hangs; the callers get the values read before without waiting for it.
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);

    // Once the hung read ends, its values are in force, and the next period reads again.
    hanging.open();
    await settle();
    expect(await service.get('search.supplierConcurrency')).toBe(1);
    source.gate = undefined;
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    await service.get('search.supplierConcurrency');
    expect(source.reads).toBe(3);
  });

  it('waits for the read after a quiet spell, so no long-replaced value is given', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 10 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('search.supplierConcurrency')).toBe(10);

    source.rows = [{ key: 'search.supplierConcurrency', value: 1 }];
    vi.advanceTimersByTime(24 * 60 * 60 * 1_000);

    expect(await service.get('search.supplierConcurrency')).toBe(1);
    expect(source.reads).toBe(2);
  });

  it('gives the default for a stored value that no longer passes its schema, and says so once', async () => {
    const source = fakeSource([
      { key: 'search.supplierTimeoutSeconds', value: 'fast' },
      { key: 'business.kgsRates', value: { USD: 87.45, GBP: 110 } },
    ]);
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);

    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
    expect(await service.get('business.kgsRates')).toEqual({});
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    await service.get('search.supplierTimeoutSeconds');
    await settle();
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
    expect(source.reads).toBe(2);

    expect(lines).toEqual([
      {
        fields: { key: 'search.supplierTimeoutSeconds', path: [], problem: 'invalid_type' },
        message: 'stored setting ignored: it does not pass its schema, the default is in force',
      },
      {
        fields: { key: 'business.kgsRates', path: [], problem: 'unrecognized_keys' },
        message: 'stored setting ignored: it does not pass its schema, the default is in force',
      },
    ]);
  });

  it('says so again for another value that does not pass, and for one that comes back', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 0 }]);
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);
    await service.get('search.supplierConcurrency');
    /** Stores `value` and lets the next read of the service see it. */
    const store = async (value: unknown) => {
      source.rows = [{ key: 'search.supplierConcurrency', value }];
      vi.advanceTimersByTime(SETTINGS_CACHE_MS);
      await service.get('search.supplierConcurrency');
      await settle();
    };

    await store(99);
    await store(3);
    await store(0);

    expect(await service.get('search.supplierConcurrency')).toBe(2);
    expect(lines.map((line) => line.fields['problem'])).toEqual([
      'too_small',
      'too_big',
      'too_small',
    ]);
  });

  it('leaves out a stored key the code does not know', async () => {
    const source = fakeSource([
      { key: 'search.removedLongAgo', value: 1 },
      { key: 'toString', value: 1 },
    ]);
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);

    expect(await service.get('search.supplierConcurrency')).toBe(2);
    expect(lines).toEqual([]);
  });

  it('keeps the defaults when the database cannot be read, and tries again a cache period later', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    source.failure = new Error('connection refused');
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);

    expect(await service.get('search.supplierConcurrency')).toBe(2);
    expect(await service.get('search.supplierConcurrency')).toBe(2);
    expect(source.reads).toBe(1);
    expect(lines).toEqual([
      {
        fields: { err: source.failure },
        message: 'settings could not be read; the values read before stay in force',
      },
    ]);

    source.failure = undefined;
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    // No read has succeeded yet: this caller waits for the read.
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);
  });

  it('keeps the values read before when a later read fails', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('search.supplierConcurrency')).toBe(4);

    source.failure = new Error('connection refused');
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    await settle();

    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);
  });
});
```

Создайте `apps/api/test/settings-service.int-spec.ts`:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { settings } from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

const KEYS = ['search.offersForAi', 'search.cacheMinutes'];

/** The settings as the web process reads them from the database of this run. */
describe('SettingsService in the web process', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let service: SettingsService;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'warn', logDestination: capture.destination });
    db = app.get<Db>(DATABASE);
    service = app.get(SettingsService);
    // Stored before the first read of the process: the application reads settings on demand.
    await db.insert(settings).values([
      { key: 'search.offersForAi', value: 5 },
      { key: 'search.cacheMinutes', value: 'soon' },
    ]);
  });

  afterAll(async () => {
    await db.delete(settings).where(inArray(settings.key, KEYS));
    await app.close();
  });

  it('reads a stored value, and keeps what it read for the cache period', async () => {
    expect(await service.get('search.offersForAi')).toBe(5);

    await db.update(settings).set({ value: 7 }).where(eq(settings.key, 'search.offersForAi'));

    expect(await service.get('search.offersForAi')).toBe(5);
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(15);
  });

  it('gives the default for a stored value that does not pass, logging it once', async () => {
    expect(await service.get('search.cacheMinutes')).toBe(5);
    expect(await service.get('search.cacheMinutes')).toBe(5);

    const ignored = capture
      .entries()
      .filter(
        (entry) =>
          entry['msg'] ===
          'stored setting ignored: it does not pass its schema, the default is in force',
      );
    expect(ignored).toHaveLength(1);
    expect(ignored[0]).toMatchObject({
      level: 40,
      context: 'SettingsService',
      key: 'search.cacheMinutes',
      problem: 'invalid_type',
    });
  });
});
```

Тестов 11 и 2.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Не загружаются оба новых файла: `Error: Cannot find module './settings.service.js' imported from …/apps/api/src/settings/settings.service.spec.ts` и `Error: Cannot find module '../src/settings/settings.service.js' imported from …/apps/api/test/settings-service.int-spec.ts`. Строки `Test Files  2 failed | 64 passed (66)` и `Tests  941 passed (941)`.

- [ ] **Step 3: Сервис и модуль**

Создайте `apps/api/src/settings/settings.service.ts`:

```ts
import {
  isSettingKey,
  type SettingKey,
  type SettingValue,
  settingDefinition,
  SETTINGS,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { SettingsStore, type StoredSetting } from './settings-store.js';

/**
 * How long a process reuses what it read without asking the database again (spec: up to 30
 * seconds). Values up to twice as old are still given at once while the next read runs in the
 * background; older ones make the caller wait for that read. So a change an administrator makes
 * reaches every call, in web and worker, made a minute or later after it.
 */
export const SETTINGS_CACHE_MS = 30_000;

/** Where SettingsService reads the stored values: SettingsStore, or a test's stand-in. */
export interface SettingsSource {
  load(): Promise<StoredSetting[]>;
}

/** Where SettingsService writes its lines. PinoLogger fits it. */
export interface SettingsLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * The settings as the code uses them: `await settings.get('search.supplierConcurrency')` gives the
 * value in force — the stored one, or the default. One process reads the stored values at most once
 * per SETTINGS_CACHE_MS, all of them in one query. When the period is over, a call gets the values
 * read before at once and starts the next read in the background, as long as those values are less
 * than two periods old (a supplier request does not wait on a slow database); before the first
 * successful read, and after a quiet spell longer than that, callers wait — all for the same read —
 * so nobody gets a value an administrator replaced long ago. A read never fails: a stored value
 * that no longer passes its schema (the code changed under it) gives the default and is logged once
 * while it stays stored; a database that cannot be read leaves the values read before in force (the
 * defaults, before the first read) until the next attempt, one cache period later. Values are
 * frozen: every caller gets the same object.
 */
@Injectable()
export class SettingsService {
  /** The stored values that passed their schemas, as the schemas give them. */
  #values: ReadonlyMap<SettingKey, unknown> = new Map();
  /** When the values in #values were read (performance.now()); undefined: no read succeeded yet. */
  #loadedAt: number | undefined;
  /** When the database was last asked (performance.now()), with success or not; undefined: never. */
  #readAt: number | undefined;
  #reading: Promise<void> | undefined;
  /** The stored values reported as not passing their schema (key and value), while stored. */
  #reported = new Set<string>();

  constructor(
    @Inject(SettingsStore) private readonly source: SettingsSource,
    @InjectPinoLogger(SettingsService.name) private readonly logger: SettingsLogger,
  ) {}

  /** The value in force for `key`. */
  async get<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    const now = performance.now();
    if (this.#readAt === undefined || now - this.#readAt >= SETTINGS_CACHE_MS) {
      this.#reading ??= this.#read().finally(() => {
        this.#reading = undefined;
      });
      const tooOld = this.#loadedAt === undefined || now - this.#loadedAt >= 2 * SETTINGS_CACHE_MS;
      if (tooOld) await this.#reading;
    }
    const value = this.#values.has(key) ? this.#values.get(key) : SETTINGS[key].default;
    return value as SettingValue<K>;
  }

  async #read(): Promise<void> {
    const startedAt = performance.now();
    try {
      this.#values = this.#check(await this.source.load());
      this.#loadedAt = startedAt;
    } catch (error) {
      this.logger.warn(
        { err: error },
        'settings could not be read; the values read before stay in force',
      );
    }
    // Counted from the start of the read, and after a failure too: a database that is down is
    // asked again in a cache period, not on every call.
    this.#readAt = startedAt;
  }

  /** The stored values that pass their schemas; a key the code does not know is left out. */
  #check(rows: StoredSetting[]): Map<SettingKey, unknown> {
    const values = new Map<SettingKey, unknown>();
    const reported = new Set<string>();
    for (const row of rows) {
      if (!isSettingKey(row.key)) continue;
      const parsed = settingDefinition(row.key).schema.safeParse(row.value);
      if (parsed.success) {
        values.set(row.key, Object.freeze(parsed.data));
        continue;
      }
      const id = `${row.key}\n${JSON.stringify(row.value)}`;
      reported.add(id);
      if (this.#reported.has(id)) continue;
      const [issue] = parsed.error.issues;
      this.logger.warn(
        { key: row.key, path: issue?.path.map(String) ?? [], problem: issue?.code },
        'stored setting ignored: it does not pass its schema, the default is in force',
      );
    }
    // A value fixed and stored again later is reported again.
    this.#reported = reported;
    return values;
  }
}
```

Создайте `apps/api/src/settings/settings.module.ts`:

```ts
import { Global, Module } from '@nestjs/common';
import { SettingsStore } from './settings-store.js';
import { SettingsService } from './settings.service.js';

/**
 * The settings for every module of the process, web and worker alike (global, like the database):
 * one SettingsService per process, so its cache is shared by everything that reads a setting.
 */
@Global()
@Module({
  providers: [SettingsStore, SettingsService],
  exports: [SettingsStore, SettingsService],
})
export class SettingsModule {}
```

Замените содержимое `apps/api/src/web.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { DestinationStream } from 'pino';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './db/database.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { loggerModule } from './logging/logger.js';
import { ManagersModule } from './managers/managers.module.js';
import { QueueModule } from './queue/queue.module.js';
import { SettingsModule } from './settings/settings.module.js';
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
        SettingsModule,
        AuthModule,
        ManagersModule,
        SuppliersModule,
        CatalogModule,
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
import { CatalogJobs } from '../catalog/catalog-jobs.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import type { AppConfig } from '../config/config.js';
import { ConfigModule } from '../config/config.module.js';
import { DatabaseModule } from '../db/database.module.js';
import { loggerModule } from '../logging/logger.js';
import { QUEUE_POLL_SECONDS } from '../queue/pg-boss.js';
import { QueueModule } from '../queue/queue.module.js';
import { catalogSyncAllQueue, catalogSyncQueue, cleanupQueue } from '../queue/queues.js';
import { SettingsModule } from '../settings/settings.module.js';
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
function appJobHandlers(cleanup: CleanupService, catalog: CatalogJobs): JobHandler[] {
  return [
    jobHandler(cleanupQueue, async () => {
      await cleanup.run();
    }),
    jobHandler(catalogSyncQueue, (job) => catalog.runSync(job)),
    jobHandler(catalogSyncAllQueue, async () => {
      await catalog.requestAll();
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
        SettingsModule,
        SuppliersModule,
        CatalogModule,
      ],
      providers: [
        HeartbeatService,
        CleanupService,
        {
          provide: JOB_HANDLERS,
          inject: [CleanupService, CatalogJobs],
          useFactory: (cleanup: CleanupService, catalog: CatalogJobs): JobHandler[] => [
            ...appJobHandlers(cleanup, catalog),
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

Worker своих тестов настроек в этой задаче не получает: им пользуется `CatalogJobs` с задачи 4, и тесты, которые поднимают worker (`catalog-jobs.int-spec.ts`, `worker.int-spec.ts` и другие), падают, если модуля в нём нет.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  66 passed (66)` и `Tests  954 passed (954)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  66 passed (66)` и `Tests  954 passed (954)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(settings): read the settings with a 30-second cache in web and worker" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Пределы запросов к поставщикам из настроек

`ConcurrencyLimit.setMax`; транспорт SAMO спрашивает пределы в начале каждого вызова; `SuppliersService` отдаёт их из настроек «Поиска»; синхронизация каталога держит столько же запросов, сколько разрешает настройка.

**Files:**
- Modify: `apps/api/src/suppliers/concurrency-limit.ts` (весь файл: `setMax`, `max` — свойство только для чтения)
- Test: `apps/api/src/suppliers/concurrency-limit.spec.ts` (весь файл)
- Modify: `apps/api/src/suppliers/samo/samo-transport.ts` (весь файл: `SamoTransportLimits`, `SamoTransportOptions.limits`)
- Test: `apps/api/test/samo-transport.int-spec.ts`, `apps/api/test/samo-adapter-reference.int-spec.ts` (весь файл каждый: пределы через `limits`)
- Modify: `apps/api/src/suppliers/suppliers.service.ts` (весь файл: `supplierLimits`, зависимость от `SettingsService`)
- Test: `apps/api/src/suppliers/suppliers.service.spec.ts`
- Modify: `apps/api/src/catalog/catalog-sync.ts` (весь файл: параметр `requestsAtATime`), `apps/api/src/catalog/catalog-jobs.ts` (весь файл: предел из настроек)
- Test: `apps/api/src/catalog/catalog-jobs.spec.ts`, `apps/api/test/supplier-limits.int-spec.ts`

**Interfaces:**
- Consumes (Task 3): `SettingsService`; (часть 1): `ConcurrencyLimit`, `SamoTransport`, `SAMO_TRANSPORT_DEFAULTS`, `SuppliersService`; (часть 2): `CatalogSync`, `CatalogJobs`, `CatalogStore`, `serveSyntheticCatalog`.
- Produces: `ConcurrencyLimit.setMax(max)` (RangeError на не целое положительное, прежний предел остаётся), `max` — геттер; `SamoTransportLimits` (`timeoutMs`, `maxConcurrency`, `maxResponseBytes`), `SAMO_TRANSPORT_DEFAULTS: Readonly<SamoTransportLimits>`, `SamoTransportOptions.limits?: () => SamoTransportLimits | Promise<SamoTransportLimits>` (ожидание прерывается сигналом вызывающего; поля `timeoutMs`, `maxConcurrency`, `maxResponseBytes` опций удалены); `supplierLimits(settings: Pick<SettingsService, 'get'>): Promise<SamoTransportLimits>`; `SuppliersService` — четвёртый параметр конструктора `SettingsService`; `CatalogSync.sync(supplier, adapter, signal?, requestsAtATime = CATALOG_SYNC_REQUESTS_AT_A_TIME)`; `CatalogJobs` — четвёртый параметр конструктора `SettingsService` (логгер — пятый).

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/suppliers/concurrency-limit.spec.ts` целиком на:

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

  it('starts waiting callers at once, in arrival order, when the limit is raised', async () => {
    const limit = new ConcurrencyLimit(1);
    const gates = [gate(), gate(), gate(), gate()];
    const started: number[] = [];
    const runs = gates.map((g, index) =>
      limit.run(async () => {
        started.push(index);
        await g.opened;
      }),
    );
    await settle();
    expect(started).toEqual([0]);

    limit.setMax(3);
    await settle();

    expect(started).toEqual([0, 1, 2]);
    expect([limit.max, limit.active, limit.waiting]).toEqual([3, 3, 1]);
    for (const g of gates) g.open();
    await Promise.all(runs);
    expect(started).toEqual([0, 1, 2, 3]);
  });

  it('lets running work finish when the limit is lowered, and keeps the waiting callers in line', async () => {
    const limit = new ConcurrencyLimit(3);
    const gates = [gate(), gate(), gate(), gate(), gate()];
    const started: number[] = [];
    const runs = gates.map((g, index) =>
      limit.run(async () => {
        started.push(index);
        await g.opened;
      }),
    );
    await settle();
    expect(started).toEqual([0, 1, 2]);

    limit.setMax(1);
    gates[0]!.open();
    await settle();
    // Two still run, more than the new limit allows: nothing starts.
    expect(started).toEqual([0, 1, 2]);
    expect([limit.active, limit.waiting]).toEqual([2, 2]);

    gates[1]!.open();
    await settle();
    expect(started).toEqual([0, 1, 2]);
    expect([limit.active, limit.waiting]).toEqual([1, 2]);

    gates[2]!.open();
    await settle();
    expect(started).toEqual([0, 1, 2, 3]);
    expect([limit.active, limit.waiting]).toEqual([1, 1]);

    gates[3]!.open();
    gates[4]!.open();
    await Promise.all(runs);
    expect(started).toEqual([0, 1, 2, 3, 4]);
    expect([limit.active, limit.waiting]).toEqual([0, 0]);
  });

  it.each([0, -1, 1.5, Number.NaN])(
    'refuses to change the limit to %d, keeping the old one',
    (max) => {
      const limit = new ConcurrencyLimit(2);

      expect(() => limit.setMax(max)).toThrow(RangeError);
      expect(limit.max).toBe(2);
    },
  );
});
```

Замените содержимое `apps/api/test/samo-transport.int-spec.ts` целиком на:

```ts
import { type AddressInfo, createServer } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import {
  SAMO_TRANSPORT_DEFAULTS,
  SamoTransport,
  type SamoTransportLimits,
  type SupplierLogger,
} from '../src/suppliers/samo/samo-transport.js';
import { UNDOCUMENTED_AUTH_TEXT } from '../src/suppliers/samo/samo-errors.js';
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

/** Waits until `condition` holds, checking every 10 ms; false if it still does not after `ms`. */
async function eventually(condition: () => boolean, ms: number): Promise<boolean> {
  const until = performance.now() + ms;
  while (!condition()) {
    if (performance.now() > until) return false;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return true;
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

  /** A transport whose limits are the defaults with these changes. */
  const transport = (limits: Partial<SamoTransportLimits> = {}) =>
    new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, ...limits }),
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

  it('refuses a bad parameter name at once, without waiting for a free slot', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 500 });
    const single = transport({ maxConcurrency: 1 });
    const busy = single.call('SearchTour_TOWNFROMS', z.unknown());
    const started = performance.now();

    const error = await supplierError(
      single.call('SearchTour_TOWNFROMS', z.unknown(), { callback: 'x' }),
    );

    expect(error.code).toBe('bad_request');
    expect(performance.now() - started).toBeLessThan(250);
    await busy;
  });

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

    // An access refusal keeps no text of the supplier's but a documented one; this is none.
    const detail = code === 'auth' ? UNDOCUMENTED_AUTH_TEXT : 'Service Unavailable';
    expect(error).toMatchObject({ code, httpStatus: status, detail });
    expect(error.samoCode).toBeUndefined();
  });

  it.each([101, 102, 105])('calls the SAMO error %d narrow_range', async (code) => {
    fake.reply('SearchTour_PRICES', { samoError: code, message: 'reduce the range' });

    const error = await supplierError(transport().call('SearchTour_PRICES', z.unknown()));

    expect(error).toMatchObject({ code: 'narrow_range', samoCode: code });
  });

  it('keeps nothing but the documented text of an access error that repeats the token', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      status: 403,
      json: {
        error: `apiKey provided, but invalid: ${TOKEN} from /export/default.php?oauth_token=${TOKEN}&type=json`,
      },
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error.code).toBe('auth');
    // An access refusal keeps only the documented text it contains.
    expect(error.detail).toBe('apiKey provided, but invalid');
    expect(error.message).not.toContain('LEAKCHECK');
  });

  it.each([
    ['as plain text', 'text'],
    ['as a JSON error', 'json'],
  ] as const)(
    'keeps an access refusal that echoes the token in any encoding, %s, out of everything',
    async (_case, form) => {
      // A token with every character the encodings treat differently, on a server of its own.
      const odd = 'fake+samo/token~LEAKCHECK ==Ж';
      const echoes = [
        odd,
        encodeURIComponent(odd),
        new URLSearchParams({ t: odd }).toString().slice(2),
        encodeURIComponent(odd).toLowerCase(),
        JSON.stringify(odd).slice(1, -1).replaceAll('/', '\\/').replace('Ж', '\\u0416'),
        `oauth_token=${new URLSearchParams({ t: odd }).toString().slice(2)}`,
        `oauth_token%3D${encodeURIComponent(encodeURIComponent(odd))}`,
      ];
      const own = await FakeSamoServer.start(odd);
      try {
        const text = `apiKey provided, but invalid, blacklisted address (88.33.77.99)\n${echoes.join('\n')}`;
        // Plain text or a JSON message: either way only the documented text reaches the detail.
        own.reply(
          'SearchTour_TOWNFROMS',
          form === 'text' ? { status: 403, raw: text } : { status: 403, json: { error: text } },
        );
        const transportOfOwn = new SamoTransport({
          supplierCode: 'kompas',
          credentials: { baseUrl: own.baseUrl, token: new Secret(odd) },
          logger,
        });

        const error = await supplierError(transportOfOwn.call('SearchTour_TOWNFROMS', z.unknown()));

        expect(error).toMatchObject({ code: 'auth', httpStatus: 403 });
        expect(error.detail).toBe(
          'apiKey provided, but invalid, blacklisted address (88.33.77.99)',
        );
        const logged = JSON.stringify(logger.lines);
        expect(logger.lines).toHaveLength(1);
        for (const echo of [...echoes, 'LEAKCHECK', 'leakcheck']) {
          expect(error.message).not.toContain(echo);
          expect(error.detail).not.toContain(echo);
          expect(logged).not.toContain(echo);
        }
      } finally {
        await own.close();
      }
    },
  );

  it('cuts the token out of a SAMO error message that is not about access', async () => {
    fake.reply('SearchTour_PRICES', {
      samoError: 2101,
      message: `no tours for ${TOKEN} at /export/default.php?oauth_token=${TOKEN}&type=json`,
    });

    const error = await supplierError(transport().call('SearchTour_PRICES', z.unknown()));

    expect(error).toMatchObject({
      code: 'no_results',
      detail: 'no tours for [redacted] at /export/default.php?oauth_token=[redacted]&type=json',
    });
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
    // 64 pieces 50 ms apart: the whole body takes over 3 s to send. The cap (60 KiB) sits just
    // under the body, so a client that counted streamed bytes would pass it only at the 61st
    // piece, after about 3 s; one that refuses at the headers closes the connection at once.
    fake.reply('SearchTour_TOWNFROMS', {
      raw: 'x'.repeat(64 * 1024),
      contentType: 'application/json',
      chunkBytes: 1_024,
      chunkDelayMs: 50,
      headers: { 'content-length': String(64 * 1024) },
    });
    const started = performance.now();

    const error = await supplierError(
      transport({ maxResponseBytes: 60 * 1_024 }).call('SearchTour_TOWNFROMS', z.unknown()),
    );

    expect(error).toMatchObject({
      code: 'unknown',
      detail: 'the answer is larger than 61440 bytes',
    });
    // Well before the 3 s that reading up to the cap would take.
    expect(await eventually(() => fake.requests[0]?.closed === true, 1_000)).toBe(true);
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(fake.requests[0]?.finished).toBe(false);
  });

  it('stops reading a streamed answer as soon as it passes the cap', async () => {
    // 64 pieces 50 ms apart: the whole body takes over 3 s. The cap is passed at the fifth piece
    // (about 250 ms); a client that kept reading would hold the connection to the end.
    fake.reply('SearchTour_HOTELS', {
      raw: 'x'.repeat(64 * 1024),
      contentType: 'application/json',
      chunkBytes: 1_024,
      chunkDelayMs: 50,
    });
    const started = performance.now();

    const error = await supplierError(
      transport({ maxResponseBytes: 4 * 1024 }).call('SearchTour_HOTELS', z.unknown()),
    );

    expect(error).toMatchObject({
      code: 'unknown',
      detail: 'the answer is larger than 4096 bytes',
    });
    expect(await eventually(() => fake.requests[0]?.closed === true, 1_500)).toBe(true);
    expect(performance.now() - started).toBeLessThan(1_500);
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

  it('asks for its limits at the start of every call, and applies what it gets', async () => {
    let current: SamoTransportLimits = { ...SAMO_TRANSPORT_DEFAULTS, timeoutMs: 100 };
    let asked = 0;
    const changing = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      // A promise, as the settings give them.
      limits: () => {
        asked += 1;
        return Promise.resolve(current);
      },
    });
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 300 });

    const late = await supplierError(changing.call('SearchTour_TOWNFROMS', z.unknown()));
    expect(late).toMatchObject({ code: 'timeout', detail: 'no complete answer within 100 ms' });

    current = { ...current, timeoutMs: 2_000 };
    await changing.call('SearchTour_TOWNFROMS', z.unknown());

    current = { ...current, maxResponseBytes: 10 };
    const large = await supplierError(changing.call('SearchTour_TOWNFROMS', z.unknown()));
    expect(large).toMatchObject({
      code: 'unknown',
      detail: 'the answer is larger than 10 bytes',
    });
    expect(asked).toBe(3);
  });

  it('applies a changed number of requests at a time to the calls that follow', async () => {
    let current: SamoTransportLimits = { ...SAMO_TRANSPORT_DEFAULTS, maxConcurrency: 1 };
    const changing = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      limits: () => current,
    });
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 100 });
    const calls = (count: number) =>
      Promise.all(
        Array.from({ length: count }, () => changing.call('SearchTour_TOWNFROMS', z.unknown())),
      );

    await calls(3);
    expect(fake.maxInFlight).toBe(1);

    current = { ...current, maxConcurrency: 3 };
    fake.reset();
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 100 });
    await calls(6);
    expect(fake.maxInFlight).toBe(3);
  });

  it('stops waiting for its limits as soon as the caller gives up', async () => {
    const waiting = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      // A settings read that hangs.
      limits: () => new Promise<never>(() => undefined),
    });
    const controller = new AbortController();
    const reason = new Error('the search was cancelled');
    const call = waiting.call(
      'SearchTour_TOWNFROMS',
      z.unknown(),
      {},
      { signal: controller.signal },
    );

    setTimeout(() => controller.abort(reason), 20);

    await expect(call).rejects.toBe(reason);
    expect(fake.requests).toHaveLength(0);
    expect(logger.lines.map((line) => line.fields['outcome'])).toEqual(['cancelled']);
  });

  it('fails with unknown, sending nothing, when its limits cannot be had', async () => {
    const broken = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      limits: () => Promise.reject(new Error('the settings could not be read')),
    });

    const error = await supplierError(broken.call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({ code: 'unknown', detail: 'internal error' });
    expect(fake.requests).toHaveLength(0);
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

  it('lists the meal groups of a country from SearchTour_MEALS', async () => {
    const meals = await adapter.listMeals('2', '6');

    expect(meals.items).toEqual([
      { externalId: '126', name: 'AI', latinName: 'AI' },
      { externalId: '2', name: 'BB', latinName: 'BB' },
      { externalId: '3', name: 'FB', latinName: 'FB' },
      { externalId: '124', name: 'HB', latinName: 'HB' },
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
        latinName: 'Adora Golf Resort',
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
        latinName: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        stars: 'HV-1',
        starKey: '6',
        starGroupKeys: ['14'],
      },
      {
        externalId: '7',
        countryExternalId: '6',
        resortExternalId: '6',
        name: 'La Perla Beldibi (Kem)',
        latinName: 'La Perla Beldibi (Kem)',
        stars: '****',
        starKey: '4',
        starGroupKeys: ['4'],
      },
      {
        externalId: '5',
        countryExternalId: '6',
        resortExternalId: '5',
        name: 'Lara World (Ant)',
        latinName: 'Lara World (Ant)',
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

Создайте `apps/api/src/suppliers/suppliers.service.spec.ts`:

```ts
import { type SettingKey, SETTINGS, type SettingValue } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { SAMO_TRANSPORT_DEFAULTS } from './samo/samo-transport.js';
import { supplierLimits } from './suppliers.service.js';

/** Settings with these values stored; the defaults for the rest. */
function settingsWith(stored: Partial<Record<SettingKey, unknown>>) {
  return {
    get: <K extends SettingKey>(key: K): Promise<SettingValue<K>> =>
      Promise.resolve((key in stored ? stored[key] : SETTINGS[key].default) as SettingValue<K>),
  };
}

describe('supplierLimits', () => {
  it('gives the transport its starting values while the settings have their defaults', async () => {
    expect(await supplierLimits(settingsWith({}))).toEqual(SAMO_TRANSPORT_DEFAULTS);
  });

  it('turns the settings into the units of the transport', async () => {
    const limits = await supplierLimits(
      settingsWith({
        'search.supplierTimeoutSeconds': 40,
        'search.supplierConcurrency': 1,
        'search.supplierMaxResponseMebibytes': 4,
      }),
    );

    expect(limits).toEqual({ timeoutMs: 40_000, maxConcurrency: 1, maxResponseBytes: 4_194_304 });
  });
});
```

Создайте `apps/api/src/catalog/catalog-jobs.spec.ts`:

```ts
import type { SettingKey } from '@amin/contracts';
import type { PinoLogger } from 'nestjs-pino';
import type { Job } from 'pg-boss';
import { describe, expect, it } from 'vitest';
import type { QueueService } from '../queue/queue.module.js';
import type { CatalogSyncJob } from '../queue/queues.js';
import type { SettingsService } from '../settings/settings.service.js';
import type { SupplierState, SuppliersService } from '../suppliers/suppliers.service.js';
import type { TravelSupplier } from '../suppliers/travel-supplier.js';
import { CatalogJobs } from './catalog-jobs.js';
import type { CatalogSync } from './catalog-sync.js';

const SUPPLIER: SupplierState = {
  id: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
  code: 'kompas',
  name: 'Kompas',
  adapter: 'samo',
  envIndex: 1,
  enabled: true,
  configured: true,
};

describe('CatalogJobs', () => {
  it('runs a sync with as many requests at a time as the setting allows', async () => {
    const adapter = { capabilities: new Set(['reference', 'hotels']) } as unknown as TravelSupplier;
    const syncs: unknown[][] = [];
    const asked: SettingKey[] = [];
    const jobs = new CatalogJobs(
      {} as QueueService,
      {
        findById: () => Promise.resolve(SUPPLIER),
        adapterFor: () => adapter,
      } as unknown as SuppliersService,
      {
        sync: (...args: unknown[]) => {
          syncs.push(args);
          return Promise.resolve();
        },
      } as unknown as CatalogSync,
      {
        get: (key: SettingKey) => {
          asked.push(key);
          return Promise.resolve(1);
        },
      } as unknown as SettingsService,
      { info: () => undefined, warn: () => undefined } as unknown as PinoLogger,
    );
    const { signal } = new AbortController();

    await jobs.runSync({ data: { supplierId: SUPPLIER.id }, signal } as Job<CatalogSyncJob>);

    expect(asked).toEqual(['search.supplierConcurrency']);
    expect(syncs).toEqual([[SUPPLIER, adapter, signal, 1]]);
  });
});
```

Создайте `apps/api/test/supplier-limits.int-spec.ts`:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CatalogStore } from '../src/catalog/catalog-store.js';
import { CatalogSync, type CatalogSyncLogger } from '../src/catalog/catalog-sync.js';
import { Secret } from '../src/config/secret.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { settings, suppliers } from '../src/db/schema.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SAMO_TRANSPORT_DEFAULTS, SamoTransport } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import type { TravelSupplier } from '../src/suppliers/travel-supplier.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import { serveSyntheticCatalog } from './support/samo-catalog.js';

const TOKEN = 'fake-samo-token-limits';
const KEYS = ['search.supplierConcurrency', 'search.supplierMaxResponseMebibytes'];
const quiet: CatalogSyncLogger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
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

/**
 * The «Поиск» settings applied to supplier requests: the web process with Kompas on the fake SAMO
 * server and two settings stored before its first read of them.
 */
describe('the limits of supplier requests', () => {
  let fake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let kompas: TravelSupplier;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    app = await createTestApp({
      env: { SUPPLIER_1_BASE_URL: fake.baseUrl, SUPPLIER_1_API_TOKEN: TOKEN },
    });
    db = app.get<Db>(DATABASE);
    await db.insert(settings).values([
      { key: 'search.supplierConcurrency', value: 1 },
      { key: 'search.supplierMaxResponseMebibytes', value: 1 },
    ]);
    const service = app.get(SuppliersService);
    kompas = service.adapterFor((await service.findByCode('kompas'))!)!;
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await db.delete(settings).where(inArray(settings.key, KEYS));
    await app.close();
    await fake.close();
  });

  it('sends a supplier as many requests at a time as the setting allows', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 100 });

    await Promise.all([kompas.listDepartures(), kompas.listDepartures(), kompas.listDepartures()]);

    expect(fake.requests).toHaveLength(3);
    expect(fake.maxInFlight).toBe(1);
  });

  it('refuses an answer longer than the setting allows', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      raw: 'x'.repeat(1024 * 1024 + 1),
      contentType: 'application/json',
    });

    const error = await supplierError(kompas.listDepartures());

    expect(error).toMatchObject({
      code: 'unknown',
      detail: 'the answer is larger than 1048576 bytes',
    });
  });

  it('keeps as many requests of a catalog sync under way as it is told', async () => {
    const pool = app.get<pg.Pool>(DATABASE_POOL);
    const sync = new CatalogSync(new CatalogStore(db, pool), quiet);
    // The transport allows more than the sync is told: what the server sees is the sync's limit.
    const adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'test-limits',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: { debug: () => undefined, warn: () => undefined },
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, maxConcurrency: 4 }),
      }),
    );
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-limits', name: 'Test Limits', adapter: 'samo', envIndex: 9 })
      .returning();
    const supplier = { id: row!.id, code: row!.code };
    try {
      const inFlightWith = async (requestsAtATime: number): Promise<number> => {
        fake.reset();
        serveSyntheticCatalog(fake, {
          departures: 2,
          countries: 2,
          resortsPerCountry: 1,
          hotelsPerCountry: 1,
          meals: 1,
        });
        // Every list of a country takes a while, so the requests of a country overlap.
        for (const action of ['SearchTour_TOWNS', 'SearchTour_MEALS', 'SearchTour_HOTELS']) {
          fake.reply(action, { delayMs: 30, json: { [action]: [] } });
        }
        await sync.sync(supplier, adapter, undefined, requestsAtATime);
        return fake.maxInFlight;
      };

      expect(await inFlightWith(1)).toBe(1);
      expect(await inFlightWith(3)).toBe(3);
    } finally {
      await db.delete(suppliers).where(eq(suppliers.id, supplier.id));
    }
  });
});
```

Новых тестов 16: в `concurrency-limit.spec.ts` — 6 (два теста и `it.each` по четырём неверным пределам), в `samo-transport.int-spec.ts` — 4, в `supplier-limits.int-spec.ts` — 3, в `suppliers.service.spec.ts` — 2, в `catalog-jobs.spec.ts` — 1.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в шести файлах; до реализации транспорт не знает `limits` и работает со своими 15 с, 32 МиБ и двумя запросами:
- `concurrency-limit.spec.ts` — 6 новых тестов: два — `TypeError: limit.setMax is not a function`, четыре `refuses to change the limit to …` — `AssertionError: expected error to be instance of RangeError`;
- `samo-transport.int-spec.ts` — 9 тестов: четыре новых (`asks for its limits …`, `applies a changed number …` — `expected 2 to be 1`, `stops waiting for its limits …` — `promise resolved "[ …(2) ]" instead of rejecting`, `fails with unknown …` — `expected undefined to be an instance of SupplierError`) и пять прежних, которые задают пределы через `limits` (`gives up after the time limit with timeout`, `refuses an answer whose declared length is over the cap without reading it`, `stops reading a streamed answer as soon as it passes the cap`, `lets a caller who gives up while waiting leave without sending anything`, `counts the wait for a free slot against the time limit` — `expected 'fulfilled' to be 'rejected'`);
- `samo-adapter-reference.int-spec.ts` — `gives the hotel directory a minute, more than the transport gives other calls` (`expected undefined to be an instance of SupplierError`);
- `supplier-limits.int-spec.ts` — все 3 (`expected 2 to be 1`; ответ больше 1 МиБ читается целиком и падает как `the answer is not JSON`; синхронизация держит два запроса вместо одного);
- `suppliers.service.spec.ts` — оба: `TypeError: supplierLimits is not a function`;
- `catalog-jobs.spec.ts` — `runs a sync with as many requests at a time as the setting allows` (`expected [] to deeply equal [ 'search.supplierConcurrency' ]`).

Строки `Test Files  6 failed | 63 passed (69)` и `Tests  22 failed | 948 passed (970)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/suppliers/concurrency-limit.ts` целиком на:

```ts
interface Waiter {
  start: () => void;
}

/**
 * At most `max` pieces of work at a time; the rest wait in arrival order. A waiter whose signal
 * aborts leaves the queue at once and rejects with the signal's reason, so a caller that gave up
 * (or ran out of time) never takes a slot later. Counted per process (stage 2 plan, section 7).
 *
 * The limit can change while work runs (`setMax`: a setting an administrator changed): work
 * already running finishes, and waiting callers keep their place and start as soon as fewer than
 * the new limit run.
 */
export class ConcurrencyLimit {
  #max: number;
  #active = 0;
  readonly #queue: Waiter[] = [];

  constructor(max: number) {
    this.#max = checkedMax(max);
  }

  /** Pieces of work allowed at a time. */
  get max(): number {
    return this.#max;
  }

  /** Pieces of work running now; above `max` for a while after the limit was lowered. */
  get active(): number {
    return this.#active;
  }

  /** Callers waiting for a slot. */
  get waiting(): number {
    return this.#queue.length;
  }

  /**
   * Changes the limit from now on. A higher one starts waiting callers at once, in arrival order;
   * a lower one stops nothing that runs, only what would start.
   */
  setMax(max: number): void {
    this.#max = checkedMax(max);
    this.#startWaiting();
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
    // Nobody waits while a slot is free (#startWaiting), so a free slot is this caller's.
    if (this.#active < this.#max) {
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
    this.#startWaiting();
  }

  /** Starts waiting callers, first come first, while there are free slots. */
  #startWaiting(): void {
    while (this.#active < this.#max) {
      const next = this.#queue.shift();
      if (next === undefined) return;
      next.start();
    }
  }
}

function checkedMax(max: number): number {
  if (!Number.isSafeInteger(max) || max < 1) {
    throw new RangeError('the concurrency limit must be a positive integer');
  }
  return max;
}
```

Замените содержимое `apps/api/src/suppliers/samo/samo-transport.ts` целиком на:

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
  samoAuthDetail,
  samoReportKind,
} from './samo-errors.js';

/** The limits of one call to a supplier. */
export interface SamoTransportLimits {
  /** Time for the call, waiting for a free slot included. */
  timeoutMs: number;
  /** Requests to this supplier at a time, per process. */
  maxConcurrency: number;
  /** Longest answer read, in bytes; a longer one is cut off and fails. */
  maxResponseBytes: number;
}

/**
 * Starting values (stage 2 plan, sections 7–8), and the defaults of the «Поиск» settings that
 * replace them in the application (SuppliersService): a reference answer or a page of prices comes
 * well within 15 s; two requests at a time is the conservative share of a supplier whose limits
 * are not published; a whole directory's hotels (`SearchTour_HOTELS`, no paging) can run to
 * megabytes, so the cap is generous and only stops a runaway answer.
 */
export const SAMO_TRANSPORT_DEFAULTS: Readonly<SamoTransportLimits> = Object.freeze({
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
  /**
   * The limits, asked for at the start of every call, so a changed setting applies to the next
   * call without a new transport; SAMO_TRANSPORT_DEFAULTS when omitted. A caller whose signal
   * aborts stops waiting for them at once. A lower number of requests
   * at a time stops none that run, only what would start.
   */
  limits?: () => SamoTransportLimits | Promise<SamoTransportLimits>;
}

/** Method parameters; values are sent as given, so dates and flags arrive already encoded. */
export type SamoParams = Readonly<Record<string, string | number>>;

export interface SamoCallOptions {
  /** Cancels the call; a cancelled call rejects with this signal's reason. */
  signal?: AbortSignal;
  /**
   * Time for this call instead of the transport's: a method known to answer slowly (a whole
   * directory of hotels, no paging) gets more. The wait for a free slot still counts.
   */
  timeoutMs?: number;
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
  readonly #limits: () => SamoTransportLimits | Promise<SamoTransportLimits>;
  readonly #limit = new ConcurrencyLimit(SAMO_TRANSPORT_DEFAULTS.maxConcurrency);

  constructor(options: SamoTransportOptions) {
    this.supplierCode = options.supplierCode;
    this.#credentials = options.credentials;
    this.#logger = options.logger;
    this.#limits = options.limits ?? (() => SAMO_TRANSPORT_DEFAULTS);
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
    let timeoutMs: number | undefined;
    let deadline: AbortSignal | undefined;
    const fields = () => ({
      supplier: this.supplierCode,
      action,
      // Names only: values can be personal (tourists' ages) and are never logged.
      params: Object.keys(params),
      durationMs: Math.round(performance.now() - started),
    });
    try {
      const limits = await untilAborted(Promise.resolve(this.#limits()), options.signal);
      timeoutMs = options.timeoutMs ?? limits.timeoutMs;
      // Started before the wait for a slot: waiting counts against the time limit.
      deadline = AbortSignal.timeout(timeoutMs);
      const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
      // Built (and its parameter names checked) before the wait: a bad name fails at once.
      const url = this.#url(action, params);
      this.#limit.setMax(limits.maxConcurrency);
      const value = await this.#limit.run(
        () => this.#request(url, action, signal, limits.maxResponseBytes),
        signal,
      );
      const parsed = schema.safeParse(value);
      if (!parsed.success) throw this.#unexpected(action, parsed.error);
      this.#logger.debug({ ...fields(), outcome: 'ok' }, 'supplier request');
      return parsed.data;
    } catch (error) {
      if (options.signal?.aborted) {
        this.#logger.debug({ ...fields(), outcome: 'cancelled' }, 'supplier request cancelled');
        throw options.signal.reason;
      }
      const failure = this.#toSupplierError(
        action,
        error,
        deadline?.aborted ? timeoutMs : undefined,
      );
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
    if (status >= 300 && status < 400) {
      await response.body?.cancel();
      throw this.#fail(action, {
        code: 'unknown',
        httpStatus: status,
        detail: 'the supplier redirects the request; check its base URL',
      });
    }
    const text = await this.#readText(action, response, maxResponseBytes);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      // A plain-text access error is still an access error. The body itself never becomes the
      // detail (it can echo the token in any encoding): only the documented text it contains.
      const auth = isSamoAuthText(text);
      throw this.#fail(action, {
        code: auth ? 'auth' : notJsonKind(status),
        httpStatus: status,
        detail: auth ? samoAuthDetail(text) : 'the answer is not JSON',
      });
    }
    const report = readSamoError(action, body);
    if (report) {
      const code = samoReportKind(report, status);
      throw this.#fail(action, {
        code,
        samoCode: report.samoCode,
        httpStatus: status,
        // An access refusal keeps only its documented text, as from a plain-text body: the
        // supplier's own words could repeat the token.
        detail: code === 'auth' ? samoAuthDetail(report.message) : report.message,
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
  async #readText(action: string, response: Response, maxBytes: number): Promise<string> {
    const tooLarge = () =>
      this.#fail(action, {
        code: 'unknown',
        httpStatus: response.status,
        detail: `the answer is larger than ${maxBytes} bytes`,
      });
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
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
        if (received > maxBytes) {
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

  /** `timedOutAfterMs`: the call's time limit, when it ran out. */
  #toSupplierError(
    action: string,
    error: unknown,
    timedOutAfterMs: number | undefined,
  ): SupplierError {
    if (error instanceof SupplierError) return error;
    if (timedOutAfterMs !== undefined) {
      return this.#fail(action, {
        code: 'timeout',
        detail: `no complete answer within ${timedOutAfterMs} ms`,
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

/**
 * `promise`, or a rejection with the signal's reason as soon as `signal` aborts: a caller who gives
 * up does not wait for the limits (a settings read) either.
 */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (signal === undefined) return promise;
  if (signal.aborted) return Promise.reject(signal.reason as Error);
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason as Error);
    signal.addEventListener('abort', onAbort, { once: true });
    void promise.finally(() => signal.removeEventListener('abort', onAbort)).then(resolve, reject);
  });
}

/** A body that is not JSON: a proxy's error page (5xx) or something we cannot read at all. */
function notJsonKind(status: number): SupplierErrorCode {
  return status >= 200 && status < 300 ? 'unknown' : httpStatusKind(status);
}

/**
 * How `fetch` reports a failed connection or a body cut off, when no code comes with it. Node's
 * fetch (undici) gives these TypeErrors no code or class of their own: the message is the only
 * signal.
 */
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

Замените содержимое `apps/api/src/suppliers/suppliers.service.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { AppConfig, SupplierCredentials } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type Supplier, type SupplierAdapter, suppliers } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { SamoAdapter } from './samo/samo-adapter.js';
import { SamoTransport, type SamoTransportLimits } from './samo/samo-transport.js';
import type { TravelSupplier } from './travel-supplier.js';

/** Log context of the supplier clients' lines (one per request). */
export const SUPPLIER_CLIENT_LOG_CONTEXT = 'SupplierClient';

const MEBIBYTE = 1024 * 1024;

/**
 * The limits of a supplier's requests from the «Поиск» settings, as the transport takes them; each
 * request asks for them anew (SettingsService keeps them for 30 s), so a change applies without a
 * restart. One set for every supplier: they differ only once part 7 measures them.
 */
export async function supplierLimits(
  settings: Pick<SettingsService, 'get'>,
): Promise<SamoTransportLimits> {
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
}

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
 * process, and it takes its limits from the settings on every request (supplierLimits). The
 * address and the token go nowhere but into the adapter.
 */
@Injectable()
export class SuppliersService {
  readonly #adapters = new Map<string, TravelSupplier>();

  constructor(
    @InjectDb() private readonly db: Db,
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(SUPPLIER_CLIENT_LOG_CONTEXT) private readonly clientLogger: PinoLogger,
    private readonly settings: SettingsService,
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
            limits: () => supplierLimits(this.settings),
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

Замените содержимое `apps/api/src/catalog/catalog-sync.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { CatalogCounts, CatalogSyncOutcome, CatalogSyncSummary } from '../db/schema.js';
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SAMO_TRANSPORT_DEFAULTS } from '../suppliers/samo/samo-transport.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import type {
  SupplierCallOptions,
  SupplierHotel,
  SupplierListing,
  SupplierMeal,
  SupplierResort,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import { type CatalogDeactivated, type CatalogRoute, CatalogStore } from './catalog-store.js';

/**
 * Requests a sync has under way at once unless its caller says otherwise: the supplier transport's
 * own default limit. The transport would hold any request beyond its limit in its queue, and the
 * wait there counts against the request's time limit, so a sync that handed it all of a country's
 * requests at once would time out the last of them on a large catalog. CatalogJobs passes the
 * setting the transport reads (`search.supplierConcurrency`), so both follow it.
 */
export const CATALOG_SYNC_REQUESTS_AT_A_TIME = SAMO_TRANSPORT_DEFAULTS.maxConcurrency;

/** The supplier a sync is for: its id (the catalog rows) and code (the log lines). */
export interface CatalogSyncTarget {
  id: string;
  code: string;
}

export interface CatalogSyncResult {
  /** Rows of each kind the supplier listed (each once, however many routes listed it). */
  counts: CatalogCounts;
  /** Rows inserted, changed or switched back on. */
  written: CatalogCounts;
  /** Rows switched off: the supplier no longer lists them. */
  deactivated: CatalogDeactivated;
  /** Rows of the supplier's answers that could not be read and were left out. */
  skipped: CatalogSyncSummary['skipped'];
  /** Rows the supplier no longer listed but that stayed active this time (see CatalogStore). */
  held: CatalogSyncSummary['held'];
}

/** Where the sync writes its lines. PinoLogger fits it. */
export interface CatalogSyncLogger {
  debug(fields: Record<string, unknown>, message: string): void;
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * A sync refused by the sync itself, with the outcome it records and whether another attempt may
 * go better: an answer that would wipe out the catalog (no departure cities at all) is much more
 * likely an operator's maintenance than the truth, and passes.
 */
export class CatalogSyncError extends Error {
  override readonly name = 'CatalogSyncError';

  constructor(
    readonly outcome: Exclude<CatalogSyncOutcome, 'ok'>,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/**
 * Supplier failures a later attempt may not meet: no answer in time, the supplier down. A refused
 * token (`auth`), a request the supplier rejects (`bad_request`) or an answer we do not understand
 * (`unknown`) comes back the same until someone changes something, so retrying it only spends the
 * supplier's requests.
 */
const RETRYABLE_SUPPLIER_CODES: ReadonlySet<string> = new Set(['timeout', 'unavailable']);

/**
 * PostgreSQL error classes (the first two characters of SQLSTATE) of a statement that fails the
 * same way however often it runs: cardinality (21), data (22), integrity constraint (23), syntax
 * or schema (42). Our bug, not a passing state of the database; connection (08), resources (53),
 * operator intervention (57), rollback (40) and internal (XX) errors stay retryable.
 */
const LASTING_SQLSTATE = /^(?:21|22|23|42)[0-9A-Z]{3}$/;

/**
 * Whether a failed sync is worth another attempt by the queue: a passing supplier failure, our own
 * passing failure (the database restarting, a connection lost or timed out), an interrupted job
 * and a refusal the sync marks as passing are; a lasting supplier failure is not, and neither is
 * a lasting failure of ours (`isLastingOwnFailure`): retrying it would spend a full sync's
 * supplier requests on each attempt to fail the same way.
 */
export function isRetryableSyncFailure(error: unknown): boolean {
  if (error instanceof SupplierError) return RETRYABLE_SUPPLIER_CODES.has(error.code);
  if (error instanceof CatalogSyncError) return error.retryable;
  return !isLastingOwnFailure(error);
}

/**
 * A failure of ours that comes back the same on every attempt: a PostgreSQL error of a lasting
 * class (`LASTING_SQLSTATE`), or a `TypeError` or `RangeError` (a bug in our code), found on the error or along
 * its `cause` chain — Drizzle wraps the driver's error in its own.
 */
function isLastingOwnFailure(error: unknown): boolean {
  const visited = new Set<unknown>();
  for (let current = error; current instanceof Error && !visited.has(current);) {
    visited.add(current);
    if (current instanceof TypeError || current instanceof RangeError) return true;
    const code: unknown = (current as { code?: unknown }).code;
    if (typeof code === 'string' && LASTING_SQLSTATE.test(code)) return true;
    current = current.cause;
  }
  return false;
}

/**
 * The departure cities or the countries fell to less than half of the last successful sync's, or
 * the meal groups vanished: the whole catalog stays active this time (CatalogStore.finish,
 * `holdAll`). The last success records the smaller numbers even when it holds, so the next sync
 * that sees the same takes it as real, while a further collapse is held once more.
 */
function globalShrink(
  previous: CatalogSyncSummary | undefined,
  departures: number,
  countries: number,
  meals: number,
): string | undefined {
  if (!previous) return undefined;
  if (meals === 0 && previous.meals > 0) {
    return `kept the whole catalog active: the supplier listed no meal groups, last time ${previous.meals}; the next sync takes it as real if it repeats`;
  }
  if (departures * 2 >= previous.departures && countries * 2 >= previous.countries)
    return undefined;
  return `kept the whole catalog active: the supplier listed ${departures} departure cities and ${countries} countries, last time ${previous.departures} and ${previous.countries}; the next sync takes it as real if it repeats`;
}

/**
 * Reads a supplier's whole catalog and writes it: departure cities, then the countries of each
 * (the routes), then country by country the resorts, meal groups and hotels of every departure
 * city that sells it. At most one country's answers are held at a time: they are merged, written,
 * and dropped before the next country is asked for. An entity listed under several departure
 * cities is written once; one listed under several countries keeps the first. Requests run as
 * many at a time as the supplier's transport allows; the first failure cancels the others and
 * fails the sync. Rows the supplier no longer lists are switched off only at the end of a
 * complete sync, and a shrink too sharp to trust is held back for one sync (CatalogStore.finish);
 * a failed sync changes nothing it did not write.
 */
@Injectable()
export class CatalogSync {
  constructor(
    private readonly store: CatalogStore,
    @InjectPinoLogger(CatalogSync.name) private readonly logger: CatalogSyncLogger,
  ) {}

  /**
   * Syncs the supplier's catalog through its adapter, recording the attempt and its outcome on
   * the supplier, with at most `requestsAtATime` requests under way (read once, at the start).
   * Rejects with the failure, after recording it; with `signal` aborted, with the signal's reason
   * (outcome `interrupted`).
   */
  async sync(
    supplier: CatalogSyncTarget,
    adapter: TravelSupplier,
    signal?: AbortSignal,
    requestsAtATime = CATALOG_SYNC_REQUESTS_AT_A_TIME,
  ): Promise<CatalogSyncResult> {
    const started = performance.now();
    await this.store.startAttempt(supplier.id);
    try {
      const result = await this.#sync(supplier, adapter, signal, requestsAtATime);
      this.logger.info(
        { supplier: supplier.code, ...result, ms: Math.round(performance.now() - started) },
        'catalog synced',
      );
      return result;
    } catch (error) {
      const outcome = failureOutcome(error, signal);
      this.logger.warn(
        {
          supplier: supplier.code,
          outcome,
          retry: outcome === 'interrupted' || isRetryableSyncFailure(error),
          err: error,
          ms: Math.round(performance.now() - started),
        },
        'catalog sync failed',
      );
      try {
        await this.store.recordFailure(supplier.id, outcome, failureText(error, outcome));
      } catch (recordError) {
        // The sync's own failure is what the caller must see; this one is only logged.
        this.logger.warn(
          { supplier: supplier.code, err: recordError },
          'catalog sync failure not recorded',
        );
      }
      throw error;
    }
  }

  async #sync(
    supplier: CatalogSyncTarget,
    adapter: TravelSupplier,
    outer: AbortSignal | undefined,
    requestsAtATime: number,
  ): Promise<CatalogSyncResult> {
    // Cancels the requests still running when one of their siblings fails.
    const siblings = new AbortController();
    const signal = outer ? AbortSignal.any([outer, siblings.signal]) : siblings.signal;
    const options: SupplierCallOptions = { signal };
    const limit = new ConcurrencyLimit(requestsAtATime);
    /** A request that starts only when one of the sync's slots is free. */
    const call = <T>(request: () => Promise<T>): Promise<T> => limit.run(request, signal);
    const together = async <T>(calls: Promise<T>[]): Promise<T[]> => {
      try {
        return await Promise.all(calls);
      } catch (error) {
        siblings.abort(error);
        throw error;
      }
    };
    const id = supplier.id;
    const previous = await this.store.previousSummary(id);
    const skipped = { resorts: 0, meals: 0, hotels: 0 };
    /** The rows of a listing; its unreadable rows counted and logged (where, never what). */
    const readable = <T>(
      listing: SupplierListing<T>,
      kind: keyof typeof skipped,
      departureId: string,
      countryId: string,
    ): T[] => {
      if (listing.skipped > 0) {
        skipped[kind] += listing.skipped;
        this.logger.warn(
          {
            supplier: supplier.code,
            kind,
            departure: departureId,
            country: countryId,
            skipped: listing.skipped,
            fields: listing.problems,
          },
          'catalog rows skipped',
        );
      }
      return listing.items;
    };

    const departures = unique(
      await call(() => adapter.listDepartures(options)),
      (row) => row.externalId,
    );
    if (departures.length === 0) {
      throw new CatalogSyncError(
        'unknown',
        'the supplier lists no departure cities; the catalog is kept as it was',
        true,
      );
    }
    const written = { departures: 0, countries: 0, routes: 0, resorts: 0, meals: 0, hotels: 0 };
    written.departures = await this.store.writeDepartures(id, departures);
    signal.throwIfAborted();

    const listed = await together(
      departures.map((departure) =>
        call(() => adapter.listCountries(departure.externalId, options)),
      ),
    );
    const routes: CatalogRoute[] = [];
    // Country id → the departure cities that sell it, in the order the supplier lists them.
    const sellers = new Map<string, string[]>();
    const countries = unique(
      listed.flatMap((countriesOfDeparture, index) => {
        const departureId = departures[index]!.externalId;
        for (const country of unique(countriesOfDeparture, (row) => row.externalId)) {
          routes.push({ departureExternalId: departureId, countryExternalId: country.externalId });
          const known = sellers.get(country.externalId);
          if (known) known.push(departureId);
          else sellers.set(country.externalId, [departureId]);
        }
        return countriesOfDeparture;
      }),
      (row) => row.externalId,
    );
    written.countries = await this.store.writeCountries(id, countries);
    written.routes = await this.store.writeRoutes(id, routes);
    signal.throwIfAborted();

    // Every resort and hotel written by this sync: one listed under a second country keeps the
    // first (otherwise each sync would move it back and forth, rewriting it twice).
    const seenResorts = new Set<string>();
    const seenHotels = new Set<string>();
    // Meal groups are the supplier's, not a country's: a handful, kept until the end.
    const meals = new Map<string, SupplierMeal>();
    for (const [countryId, departureIds] of sellers) {
      const answers = await together(
        departureIds.map((departureId) =>
          Promise.all([
            call(() => adapter.listResorts(departureId, countryId, options)),
            call(() => adapter.listMeals(departureId, countryId, options)),
            call(() => adapter.listHotels(departureId, countryId, options)),
          ]),
        ),
      );
      const resorts = new Map<string, SupplierResort>();
      const hotels = new Map<string, SupplierHotel>();
      answers.forEach(([resortList, mealList, hotelList], index) => {
        const departureId = departureIds[index]!;
        for (const resort of readable(resortList, 'resorts', departureId, countryId)) {
          if (!seenResorts.has(resort.externalId) && !resorts.has(resort.externalId)) {
            resorts.set(resort.externalId, resort);
          }
        }
        for (const meal of readable(mealList, 'meals', departureId, countryId)) {
          if (!meals.has(meal.externalId)) meals.set(meal.externalId, meal);
        }
        for (const hotel of readable(hotelList, 'hotels', departureId, countryId)) {
          if (!seenHotels.has(hotel.externalId) && !hotels.has(hotel.externalId)) {
            hotels.set(hotel.externalId, hotel);
          }
        }
      });
      written.resorts += await this.store.writeResorts(id, [...resorts.values()]);
      written.hotels += await this.store.writeHotels(id, [...hotels.values()]);
      for (const resortId of resorts.keys()) seenResorts.add(resortId);
      for (const hotelId of hotels.keys()) seenHotels.add(hotelId);
      this.logger.debug(
        {
          supplier: supplier.code,
          country: countryId,
          departures: departureIds.length,
          resorts: resorts.size,
          hotels: hotels.size,
        },
        'catalog country synced',
      );
      signal.throwIfAborted();
    }
    written.meals = await this.store.writeMeals(id, [...meals.values()]);

    const seen = {
      departures: departures.map((row) => row.externalId),
      countries: countries.map((row) => row.externalId),
      routes,
      resorts: [...seenResorts],
      meals: [...meals.keys()],
      hotels: [...seenHotels],
    };
    const counts: CatalogCounts = {
      departures: seen.departures.length,
      countries: seen.countries.length,
      routes: seen.routes.length,
      resorts: seen.resorts.length,
      meals: seen.meals.length,
      hotels: seen.hotels.length,
    };
    signal.throwIfAborted();
    const holdAll = globalShrink(previous, counts.departures, counts.countries, counts.meals);
    // What the previous sync held per group — a sync that held the whole catalog records the
    // groups whose own loss was too sharp too: those are taken now, any other is held once.
    const heldBefore = {
      countries: previous?.held.countries ?? [],
      departures: previous?.held.departures ?? [],
    };
    const { deactivated, summary } = await this.store.finish(id, seen, {
      counts,
      skipped,
      heldBefore,
      ...(holdAll === undefined ? {} : { holdAll }),
    });
    if (
      summary.held.all ||
      summary.held.countries.length > 0 ||
      summary.held.departures.length > 0
    ) {
      this.logger.warn({ supplier: supplier.code, held: summary.held }, 'catalog shrink held');
    }
    return { counts, written, deactivated, skipped, held: summary.held };
  }
}

/** The first of each id, in order. */
function unique<T>(rows: readonly T[], key: (row: T) => string): T[] {
  const byKey = new Map<string, T>();
  for (const row of rows) if (!byKey.has(key(row))) byKey.set(key(row), row);
  return [...byKey.values()];
}

function failureOutcome(
  error: unknown,
  signal: AbortSignal | undefined,
): Exclude<CatalogSyncOutcome, 'ok'> {
  if (signal?.aborted) return 'interrupted';
  if (error instanceof SupplierError) return error.code;
  if (error instanceof CatalogSyncError) return error.outcome;
  return 'internal';
}

/**
 * The sentence the admin panel shows. A supplier error's message names the method, the code and
 * the supplier's words, never the request or the token; our own failure stays in the log, where
 * it is written whole.
 */
function failureText(error: unknown, outcome: CatalogSyncOutcome): string {
  if (outcome === 'interrupted') return 'the sync was stopped before it finished';
  if (error instanceof SupplierError || error instanceof CatalogSyncError) return error.message;
  return 'internal error; the worker log has the details';
}
```

Замените содержимое `apps/api/src/catalog/catalog-jobs.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Job } from 'pg-boss';
import { QueueService } from '../queue/queue.module.js';
import { type CatalogSyncJob, catalogSyncQueue } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import { SettingsService } from '../settings/settings.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { CatalogSync, isRetryableSyncFailure } from './catalog-sync.js';

/** What the daily job did with each supplier, by code. */
export interface CatalogSyncAllResult {
  /** A sync job was put in the queue. */
  queued: string[];
  /** A sync of the supplier was already queued, waiting for a retry or running. */
  alreadyQueued: string[];
  /** Switched off by an administrator, or its address and token are not in the environment. */
  skipped: string[];
}

/**
 * The catalog sync as queue work: asking for a sync (the daily job here, the admin panel's button
 * in part 5) and running one (the `catalog.sync` handler of the worker).
 */
@Injectable()
export class CatalogJobs {
  constructor(
    private readonly queue: QueueService,
    private readonly suppliers: SuppliersService,
    private readonly sync: CatalogSync,
    private readonly settings: SettingsService,
    @InjectPinoLogger(CatalogJobs.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Puts a sync of the supplier in the queue. Returns the job's id, or null when a sync of this
   * supplier is already queued, waiting for a retry or running: that one will do.
   */
  requestSync(supplierId: string): Promise<string | null> {
    return this.queue.enqueue(catalogSyncQueue, { supplierId }, { singletonKey: supplierId });
  }

  /** The daily job: a sync for every supplier that is switched on and configured. */
  async requestAll(): Promise<CatalogSyncAllResult> {
    const result: CatalogSyncAllResult = { queued: [], alreadyQueued: [], skipped: [] };
    for (const supplier of await this.suppliers.list()) {
      if (!supplier.enabled || !supplier.configured) {
        result.skipped.push(supplier.code);
        continue;
      }
      const id = await this.requestSync(supplier.id);
      (id === null ? result.alreadyQueued : result.queued).push(supplier.code);
    }
    this.logger.info(result, 'catalog syncs requested');
    return result;
  }

  /**
   * The `catalog.sync` handler. A supplier switched off by an administrator is synced too when
   * someone asks for it (it keeps its catalog; only searches leave it out); one that is gone or
   * not configured is skipped. A failure the next attempt may not meet (supplier down, timeout,
   * our database restarting) fails the attempt, and pg-boss retries it; a lasting one (refused
   * token, a request or an answer we get wrong, a constraint, data or schema error of our
   * database, a TypeError of our code) goes to the dead-letter queue at once (TerminalJobError):
   * retrying would only spend the supplier's requests, and an administrator has to act. Either
   * way the failure is recorded on the supplier first. The sync keeps as many requests under way
   * as the supplier's transport allows (`search.supplierConcurrency`, read when the sync starts).
   */
  async runSync(job: Job<CatalogSyncJob>): Promise<void> {
    const supplier = await this.suppliers.findById(job.data.supplierId);
    if (!supplier) {
      this.logger.warn(
        { supplierId: job.data.supplierId },
        'catalog sync skipped: no such supplier',
      );
      return;
    }
    const adapter = this.suppliers.adapterFor(supplier);
    if (!adapter) {
      this.logger.warn(
        { supplier: supplier.code },
        'catalog sync skipped: supplier not configured',
      );
      return;
    }
    if (!adapter.capabilities.has('reference') || !adapter.capabilities.has('hotels')) {
      this.logger.warn(
        { supplier: supplier.code },
        'catalog sync skipped: the adapter has no reference or hotels',
      );
      return;
    }
    const requestsAtATime = await this.settings.get('search.supplierConcurrency');
    try {
      await this.sync.sync(supplier, adapter, job.signal, requestsAtATime);
    } catch (error) {
      if (job.signal.aborted || isRetryableSyncFailure(error) || !(error instanceof Error)) {
        throw error;
      }
      throw new TerminalJobError(error);
    }
  }
}
```

`SuppliersModule` и `CatalogModule` не меняются: `SettingsModule` глобальный.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  69 passed (69)` и `Tests  970 passed (970)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  69 passed (69)` и `Tests  970 passed (970)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(suppliers): the limits of supplier requests come from the settings" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: API настроек

Контракты API в `@amin/contracts`, `SettingsAdmin` и `SettingsController`: список, изменение, сброс и журнал, только для администратора.

**Files:**
- Create: `packages/contracts/src/settings-api.ts`
- Test: `packages/contracts/src/settings-api.spec.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл: экспорт `settings-api.js`)
- Create: `apps/api/src/settings/settings-admin.service.ts`, `apps/api/src/settings/settings.controller.ts`, `apps/api/src/settings/settings-admin.module.ts`
- Modify: `apps/api/src/web.module.ts` (весь файл: `SettingsAdminModule`)
- Test: `apps/api/test/settings-api.int-spec.ts`

**Interfaces:**
- Consumes (Task 1): `SETTING_GROUPS`, `SettingInputSchema`, `SETTING_KEYS`, `isSettingKey`, `settingDefinition`; (Task 2): `SettingsStore`, `StoredSettingDetail`; (этап 1): `Roles`, `CurrentAuth`, `AuthContext`, `ZodValidationPipe`, `ActorNotAdminError`, `signIn`, `createTestApp`.
- Produces: `SettingViewSchema`/`SettingView`, `SettingListResponseSchema`, `UpdateSettingRequestSchema`, `SettingChangeResponseSchema` (`setting`, `changed`), `SETTINGS_HISTORY_PAGE_SIZE` (50), `SETTINGS_HISTORY_MAX_PAGE_SIZE` (200), `SettingsHistoryQuerySchema` (`before?`, `limit`), `SettingsHistoryEntrySchema`, `SettingsHistoryResponseSchema` (`entries`, `nextBefore`), `SettingsErrorCode.notFound` (`SETTING_NOT_FOUND`); маршруты `GET /api/settings`, `PUT /api/settings/:key`, `DELETE /api/settings/:key`, `GET /api/settings/history`; `toSettingView(key, stored)`, `SettingsAdmin` (`list`, `update`, `reset`, `history`), `SettingsAdminModule`; строки журнала `setting changed`, `setting change refused`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `packages/contracts/src/settings-api.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { SETTINGS_HISTORY_PAGE_SIZE, SettingsHistoryQuerySchema } from './settings-api.js';

const ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

describe('SettingsHistoryQuerySchema', () => {
  it('pages by the default size unless asked otherwise, reading the query string', () => {
    expect(SettingsHistoryQuerySchema.parse({})).toEqual({ limit: SETTINGS_HISTORY_PAGE_SIZE });
    expect(SettingsHistoryQuerySchema.parse({ before: ID, limit: '10' })).toEqual({
      before: ID,
      limit: 10,
    });
  });

  it.each([
    ['a page of nothing', { limit: '0' }],
    ['a page over the cap', { limit: '201' }],
    ['a page size that is not a number', { limit: 'ten' }],
    ['a fractional page size', { limit: '1.5' }],
    ['a cursor that is not an id', { before: 'yesterday' }],
  ])('refuses %s', (_name, query) => {
    expect(SettingsHistoryQuerySchema.safeParse(query).success).toBe(false);
  });
});
```

Создайте `apps/api/test/settings-api.int-spec.ts`:

```ts
import {
  ApiErrorSchema,
  SETTING_KEYS,
  SettingChangeResponseSchema,
  SettingListResponseSchema,
  SettingsErrorCode,
  SettingsHistoryResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { settings, settingsHistory } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

type Method = 'GET' | 'PUT' | 'DELETE';

describe('the «Настройки» routes', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  // The settings of the application are shared by every file of the run: none stays changed.
  afterEach(async () => {
    await db.delete(settings).where(inArray(settings.key, SETTING_KEYS));
    await db.delete(settingsHistory).where(inArray(settingsHistory.key, SETTING_KEYS));
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (method: Method, url: string, cookie: string | undefined, payload?: object) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const put = (key: string, value: unknown, cookie = admin.cookie) =>
    call('PUT', `/settings/${encodeURIComponent(key)}`, cookie, { value });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const settingOf = async (key: string) => {
    const res = await call('GET', '/settings', admin.cookie);
    return SettingListResponseSchema.parse(res.json()).settings.find((s) => s.key === key);
  };
  const history = async (query = '') =>
    SettingsHistoryResponseSchema.parse(
      (await call('GET', `/settings/history${query}`, admin.cookie)).json(),
    );

  describe('access', () => {
    const routes: [Method, string, object?][] = [
      ['GET', '/settings'],
      ['GET', '/settings/history'],
      ['PUT', '/settings/search.cacheMinutes', { value: 10 }],
      ['DELETE', '/settings/search.cacheMinutes'],
    ];

    it.each(routes)('%s %s needs a session', async (method, url, payload) => {
      const res = await call(method, url, undefined, payload);

      expect(res.statusCode).toBe(401);
    });

    it.each(routes)(
      '%s %s is refused to a manager without the admin role',
      async (method, url, payload) => {
        const manager = await signIn(app, { role: 'manager' });

        const res = await call(method, url, manager.cookie, payload);

        expect(res.statusCode).toBe(403);
        expect(errorOf(res).code).toBe('FORBIDDEN');
      },
    );

    it('is refused to an administrator who has not replaced an issued password yet', async () => {
      const fresh = await signIn(app, { role: 'admin', mustChangePassword: true });

      const res = await call('GET', '/settings', fresh.cookie);

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('PASSWORD_CHANGE_REQUIRED');
    });

    it('refuses a change sent from another site', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/api/settings/search.cacheMinutes',
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
        payload: { value: 10 },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      expect((await settingOf('search.cacheMinutes'))?.overridden).toBe(false);
    });
  });

  describe('GET /api/settings', () => {
    it('lists every setting with its default, its range and nothing stored', async () => {
      const res = await call('GET', '/settings', admin.cookie);

      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const { settings: list } = SettingListResponseSchema.parse(res.json());
      expect(list.map((setting) => setting.key)).toEqual(SETTING_KEYS);
      expect(list[0]).toEqual({
        key: 'search.supplierTimeoutSeconds',
        group: 'search',
        value: 15,
        default: 15,
        overridden: false,
        storedValueIgnored: false,
        input: { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
        updatedAt: null,
        updatedBy: null,
      });
      expect(list.find((setting) => setting.key === 'business.kgsRates')).toMatchObject({
        group: 'business',
        value: {},
        input: { kind: 'rates', currencies: ['USD', 'EUR', 'RUB', 'KZT'] },
      });
    });

    it('shows the default, and says so, for a stored value that no longer passes', async () => {
      await db.insert(settings).values({ key: 'search.cacheMinutes', value: 'soon' });

      expect(await settingOf('search.cacheMinutes')).toMatchObject({
        value: 5,
        overridden: false,
        storedValueIgnored: true,
        updatedAt: expect.any(String) as string,
      });
    });
  });

  describe('PUT /api/settings/:key', () => {
    it('stores a value, shows who stored it, and records the change', async () => {
      const res = await put('business.kgsRates', { USD: 87.45, KZT: 0.1727 });

      expect(res.statusCode).toBe(200);
      const { setting, changed } = SettingChangeResponseSchema.parse(res.json());
      expect(changed).toBe(true);
      expect(setting).toMatchObject({
        key: 'business.kgsRates',
        value: { USD: 87.45, KZT: 0.1727 },
        default: {},
        overridden: true,
        storedValueIgnored: false,
        updatedBy: admin.manager.name,
      });
      expect(Date.parse(setting.updatedAt!)).toBeGreaterThan(Date.now() - 60_000);
      expect(await settingOf('business.kgsRates')).toEqual(setting);
      expect((await history()).entries).toMatchObject([
        {
          key: 'business.kgsRates',
          oldValue: null,
          newValue: { USD: 87.45, KZT: 0.1727 },
          managerName: admin.manager.name,
        },
      ]);
    });

    it('records nothing when the value in force stays the same', async () => {
      const unchanged = await put('search.cacheMinutes', 5);
      await put('search.cacheMinutes', 10);
      const again = await put('search.cacheMinutes', 10);

      expect(SettingChangeResponseSchema.parse(unchanged.json())).toMatchObject({
        changed: false,
        setting: { value: 5, overridden: false },
      });
      expect(SettingChangeResponseSchema.parse(again.json())).toMatchObject({
        changed: false,
        setting: { value: 10, overridden: true },
      });
      expect((await history()).entries).toHaveLength(1);
    });

    it.each([
      ['a number out of range', 'search.cacheMinutes', 61, ['value']],
      ['a fraction', 'search.supplierConcurrency', 1.5, ['value']],
      ['a number as a string', 'search.supplierConcurrency', '2', ['value']],
      ['nothing', 'search.supplierConcurrency', undefined, ['value']],
      ['a currency outside the list', 'business.kgsRates', { GBP: 110 }, ['value']],
      ['a rate with five decimals', 'business.kgsRates', { KZT: 0.17271 }, ['value', 'KZT']],
    ])('refuses %s with the issues of the value', async (_name, key, value, path) => {
      const res = await put(key, value);

      expect(res.statusCode).toBe(400);
      const error = errorOf(res);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.[0]?.path).toEqual(path);
      expect((await settingOf(key))?.overridden).toBe(false);
      expect((await history()).entries).toEqual([]);
    });

    it.each(['search.unknown', 'toString', '__proto__'])(
      'answers 404 for the key %s',
      async (key) => {
        const res = await put(key, 10);

        expect(res.statusCode).toBe(404);
        expect(errorOf(res).code).toBe(SettingsErrorCode.notFound);
      },
    );

    it('writes two changes made at the same time one after the other', async () => {
      const [first, second] = await Promise.all([
        put('search.offersForAi', 3),
        put('search.offersForAi', 12),
      ]);

      expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
      const entries = (await history()).entries.toReversed();
      expect(entries).toHaveLength(2);
      expect(entries[0]!.oldValue).toBeNull();
      expect(entries[1]!.oldValue).toEqual(entries[0]!.newValue);
      expect((await settingOf('search.offersForAi'))?.value).toEqual(entries[1]!.newValue);
    });
  });

  describe('DELETE /api/settings/:key', () => {
    it('goes back to the default and records that, once', async () => {
      await put('search.maxRequestsPerSearch', 10);

      const reset = await call('DELETE', '/settings/search.maxRequestsPerSearch', admin.cookie);
      const again = await call('DELETE', '/settings/search.maxRequestsPerSearch', admin.cookie);

      expect(reset.statusCode).toBe(200);
      expect(SettingChangeResponseSchema.parse(reset.json())).toEqual({
        changed: true,
        setting: expect.objectContaining({
          value: 6,
          overridden: false,
          updatedAt: null,
          updatedBy: null,
        }) as object,
      });
      expect(SettingChangeResponseSchema.parse(again.json()).changed).toBe(false);
      expect((await history()).entries).toMatchObject([
        { key: 'search.maxRequestsPerSearch', oldValue: 10, newValue: null },
        { key: 'search.maxRequestsPerSearch', oldValue: null, newValue: 10 },
      ]);
    });

    it('answers 404 for an unknown key', async () => {
      const res = await call('DELETE', '/settings/search.unknown', admin.cookie);

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SettingsErrorCode.notFound);
    });
  });

  describe('GET /api/settings/history', () => {
    it('pages the changes newest first', async () => {
      for (const value of [1, 2, 3]) await put('search.offersForAi', value);

      const first = await history('?limit=2');
      const second = await history(`?limit=2&before=${first.nextBefore}`);

      expect(first.entries.map((entry) => entry.newValue)).toEqual([3, 2]);
      expect(second.entries.map((entry) => entry.newValue)).toEqual([1]);
      expect(second.nextBefore).toBeNull();
    });

    it('refuses a page size out of range', async () => {
      const res = await call('GET', '/settings/history?limit=0', admin.cookie);

      expect(res.statusCode).toBe(400);
      expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    });
  });
});
```

Тестов 6 (`it.each` по пяти запросам — 5) и 28: доступ — 10 (`it.each` по четырём маршрутам дважды и два теста), список — 2, изменение — 12 (`it.each` по шести значениям и по трём ключам), сброс — 2, журнал — 2.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `settings-api.spec.ts` не загружается: `Error: Cannot find module './settings-api.js' imported from …/packages/contracts/src/settings-api.spec.ts`. В `settings-api.int-spec.ts` падают все 28 тестов: маршрутов ещё нет (`expected 404 to be 401`, `… to be 403`, `… to be 400`, `… to be 200`, `expected [ 404, 404 ] to deeply equal [ 200, 200 ]`), а схемы и коды ответа ещё не экспортируются из `@amin/contracts` (`TypeError: Cannot read properties of undefined (reading 'parse')`, `… (reading 'notFound')`). Строки `Test Files  2 failed | 69 passed (71)` и `Tests  28 failed | 970 passed (998)`.

- [ ] **Step 3: Контракты, сервис и маршруты**

Создайте `packages/contracts/src/settings-api.ts`:

```ts
import * as z from 'zod';
import { SETTING_GROUPS, SettingInputSchema } from './settings.js';

/** A setting as the «Настройки» section shows it. */
export const SettingViewSchema = z.object({
  /** A key of SETTINGS. */
  key: z.string(),
  group: z.enum(SETTING_GROUPS),
  /** The value in force: the stored one, or the default. */
  value: z.unknown(),
  default: z.unknown(),
  /** An administrator's value is stored and in force. */
  overridden: z.boolean(),
  /**
   * A value is stored but no longer passes the setting's schema (the code changed under it): the
   * default is in force until an administrator stores another value or resets the setting.
   */
  storedValueIgnored: z.boolean(),
  /** What the input of the setting needs: its kind and range. */
  input: SettingInputSchema,
  /** When the stored value was stored (ISO 8601 with time zone); null when none is stored. */
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
  /** Who stored it; null when none is stored, or it was stored outside the admin panel. */
  updatedBy: z.string().nullable(),
});
export type SettingView = z.infer<typeof SettingViewSchema>;

/** Response of `GET /api/settings`: every setting, in the order of SETTINGS. */
export const SettingListResponseSchema = z.object({
  settings: z.array(SettingViewSchema),
});
export type SettingListResponse = z.infer<typeof SettingListResponseSchema>;

/**
 * Body of `PUT /api/settings/:key`: the new value, which must pass the schema of the setting (the
 * API checks it against SETTINGS; here it is any JSON value).
 */
export const UpdateSettingRequestSchema = z.object({ value: z.unknown() });
export type UpdateSettingRequest = z.infer<typeof UpdateSettingRequestSchema>;

/**
 * Response of `PUT /api/settings/:key` and `DELETE /api/settings/:key` (back to the default): the
 * setting as it is now, and whether anything changed (false: the value in force was already this
 * one, and nothing was written or recorded).
 */
export const SettingChangeResponseSchema = z.object({
  setting: SettingViewSchema,
  changed: z.boolean(),
});
export type SettingChangeResponse = z.infer<typeof SettingChangeResponseSchema>;

/** Changes in a page of the history, unless the request asks for another number. */
export const SETTINGS_HISTORY_PAGE_SIZE = 50;
export const SETTINGS_HISTORY_MAX_PAGE_SIZE = 200;

/** Query of `GET /api/settings/history`: `before` — the `nextBefore` of the previous page. */
export const SettingsHistoryQuerySchema = z.object({
  before: z.uuid().optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(SETTINGS_HISTORY_MAX_PAGE_SIZE)
    .default(SETTINGS_HISTORY_PAGE_SIZE),
});
export type SettingsHistoryQuery = z.infer<typeof SettingsHistoryQuerySchema>;

/** One change of a setting. */
export const SettingsHistoryEntrySchema = z.object({
  id: z.uuid(),
  /** The key as it was stored; it may be one the code no longer has. */
  key: z.string(),
  /** The stored value before; null: none was stored, the default was in force. */
  oldValue: z.unknown(),
  /** The stored value after; null: it was removed, the default is in force. */
  newValue: z.unknown(),
  /** Who made the change; null when it was not made in the admin panel. */
  managerName: z.string().nullable(),
  /** ISO 8601 with time zone. */
  createdAt: z.iso.datetime({ offset: true }),
});
export type SettingsHistoryEntry = z.infer<typeof SettingsHistoryEntrySchema>;

/** Response of `GET /api/settings/history`: newest first. */
export const SettingsHistoryResponseSchema = z.object({
  entries: z.array(SettingsHistoryEntrySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: z.uuid().nullable(),
});
export type SettingsHistoryResponse = z.infer<typeof SettingsHistoryResponseSchema>;

/** `code` values of ApiError the «Настройки» routes answer with. The admin panel translates by code. */
export const SettingsErrorCode = {
  /** 404: no setting with this key (an old key, or a typo). */
  notFound: 'SETTING_NOT_FOUND',
} as const;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './auth.js';
export * from './errors.js';
export * from './health.js';
export * from './managers.js';
export * from './settings-api.js';
export * from './settings.js';
```

Создайте `apps/api/src/settings/settings-admin.service.ts`:

```ts
import {
  type SettingKey,
  type SettingsHistoryResponse,
  type SettingView,
  SETTING_KEYS,
  settingDefinition,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Manager } from '../db/schema.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { SettingsStore, type StoredSettingDetail } from './settings-store.js';

/** The setting as the section shows it, from its description and what is stored for it. */
export function toSettingView(
  key: SettingKey,
  stored: StoredSettingDetail | undefined,
): SettingView {
  const definition = settingDefinition(key);
  const parsed = stored === undefined ? undefined : definition.schema.safeParse(stored.value);
  const overridden = parsed?.success === true;
  return {
    key,
    group: definition.group,
    value: overridden ? parsed.data : definition.default,
    default: definition.default,
    overridden,
    storedValueIgnored: stored !== undefined && !overridden,
    input: definition.input,
    updatedAt: stored?.updatedAt.toISOString() ?? null,
    updatedBy: stored?.updatedByName ?? null,
  };
}

/**
 * What an administrator does in the «Настройки» section. It reads the database directly, not the
 * cache of SettingsService: the section shows what is stored now, and a change made here applies
 * everywhere, this process included, within the cache period. Every change and every refusal is
 * logged with the administrator's id and the key; the values are in the history.
 */
@Injectable()
export class SettingsAdmin {
  constructor(
    private readonly store: SettingsStore,
    @InjectPinoLogger(SettingsAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /** Every setting, in the order of SETTINGS. */
  async list(): Promise<SettingView[]> {
    const stored = new Map((await this.store.loadDetailed()).map((row) => [row.key, row]));
    return SETTING_KEYS.map((key) => toSettingView(key, stored.get(key)));
  }

  /** Stores `value`, already checked against the setting's schema. */
  async update(
    actor: Manager,
    key: SettingKey,
    value: unknown,
  ): Promise<{ setting: SettingView; changed: boolean }> {
    return this.#change(actor, key, value, 'update');
  }

  /** Removes the stored value: the default is in force again. */
  async reset(
    actor: Manager,
    key: SettingKey,
  ): Promise<{ setting: SettingView; changed: boolean }> {
    return this.#change(actor, key, undefined, 'reset');
  }

  /** A page of the history, newest first. */
  async history(options: { before?: string; limit: number }): Promise<SettingsHistoryResponse> {
    const page = await this.store.history(options);
    return {
      entries: page.entries.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
      nextBefore: page.nextBefore,
    };
  }

  async #change(
    actor: Manager,
    key: SettingKey,
    value: unknown,
    action: 'update' | 'reset',
  ): Promise<{ setting: SettingView; changed: boolean }> {
    let changed: boolean;
    try {
      changed = await this.store.write(actor.id, {
        key,
        value,
        defaultValue: settingDefinition(key).default,
      });
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn(
          { actorId: actor.id, key, action, reason: error.name },
          'setting change refused',
        );
      }
      throw error;
    }
    if (changed) {
      this.logger.info({ actorId: actor.id, key, action }, 'setting changed');
    }
    return { setting: toSettingView(key, await this.store.findDetailed(key)), changed };
  }
}
```

Создайте `apps/api/src/settings/settings.controller.ts`:

```ts
import {
  isSettingKey,
  type SettingChangeResponse,
  type SettingKey,
  type SettingListResponse,
  SettingsErrorCode,
  type SettingsHistoryQuery,
  SettingsHistoryQuerySchema,
  type SettingsHistoryResponse,
  settingDefinition,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { SettingsAdmin } from './settings-admin.service.js';

/** The key of a known setting; anything else is a 404 with a code the admin panel translates. */
function knownKey(key: string): SettingKey {
  if (!isSettingKey(key)) {
    throw new HttpException('Setting not found', HttpStatus.NOT_FOUND, {
      errorCode: SettingsErrorCode.notFound,
    });
  }
  return key;
}

/** The same answer the role guard gives: the admin panel then asks who is signed in. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  return error;
}

/** The «Настройки» section: administrators only. */
@Controller('settings')
@Roles('admin')
export class SettingsController {
  constructor(private readonly settings: SettingsAdmin) {}

  @Get()
  async list(): Promise<SettingListResponse> {
    return { settings: await this.settings.list() };
  }

  @Get('history')
  history(
    @Query(new ZodValidationPipe(SettingsHistoryQuerySchema)) query: SettingsHistoryQuery,
  ): Promise<SettingsHistoryResponse> {
    return this.settings.history(query);
  }

  /**
   * Stores a value. The body is checked against the setting's own schema, so the issues of a
   * refused value point into it (`["value", "USD"]`); an unknown key is a 404 whatever the body.
   */
  @Put(':key')
  async update(
    @Param('key') rawKey: string,
    @Body() body: unknown,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SettingChangeResponse> {
    const key = knownKey(rawKey);
    const { value } = new ZodValidationPipe(
      z.object({ value: settingDefinition(key).schema }),
    ).transform(body);
    try {
      return await this.settings.update(auth.manager, key, value);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Removes the stored value: the default is in force again. */
  @Delete(':key')
  async reset(
    @Param('key') rawKey: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SettingChangeResponse> {
    const key = knownKey(rawKey);
    try {
      return await this.settings.reset(auth.manager, key);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
```

Создайте `apps/api/src/settings/settings-admin.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { SettingsAdmin } from './settings-admin.service.js';
import { SettingsController } from './settings.controller.js';

/**
 * The «Настройки» section, for administrators: web only. The store comes from SettingsModule,
 * which both processes have.
 */
@Module({
  controllers: [SettingsController],
  providers: [SettingsAdmin],
})
export class SettingsAdminModule {}
```

Замените содержимое `apps/api/src/web.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { DestinationStream } from 'pino';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './db/database.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { loggerModule } from './logging/logger.js';
import { ManagersModule } from './managers/managers.module.js';
import { QueueModule } from './queue/queue.module.js';
import { SettingsAdminModule } from './settings/settings-admin.module.js';
import { SettingsModule } from './settings/settings.module.js';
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
        SettingsModule,
        AuthModule,
        ManagersModule,
        SettingsAdminModule,
        SuppliersModule,
        CatalogModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  71 passed (71)` и `Tests  1004 passed (1004)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  71 passed (71)` и `Tests  1004 passed (1004)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src apps/api/src apps/api/test
git commit -m "feat(settings): the settings API for administrators" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: Раздел «Настройки» в админке

Пункт меню и страница для администратора: настройки по группам, форма изменения с проверкой схемой реестра, сброс, журнал изменений.

**Files:**
- Create: `apps/admin/src/api/settings.ts`
- Create: `apps/admin/src/settings/use-settings.ts`, `apps/admin/src/settings/setting-text.ts`, `apps/admin/src/settings/settings-error.ts`, `apps/admin/src/settings/edit-setting-dialog.tsx`, `apps/admin/src/settings/settings-history.tsx`
- Create: `apps/admin/src/pages/settings-page.tsx`
- Modify: `apps/admin/src/app.tsx` (весь файл: маршрут `/settings`), `apps/admin/src/layout/app-layout.tsx` (весь файл: пункт меню), `apps/admin/src/i18n/ru.ts` (весь файл: `layout.settings`, `settings`), `apps/admin/src/format.ts` (весь файл: `formatDateTime`)
- Test: `apps/admin/src/pages/settings-page.spec.tsx`, `apps/admin/src/settings/setting-text.spec.ts`, `apps/admin/src/format.spec.ts` (весь файл)
- Test: `apps/admin/src/pages/pages.spec.tsx` (весь файл: этап 1 брал `/settings` за пример несуществующей страницы — теперь `/no-such-page`, как в его последнем тесте)

**Interfaces:**
- Consumes (Tasks 1, 5): `SETTINGS`, `SETTING_KEYS`, `SETTING_GROUPS`, `SETTING_UNITS`, `isSettingKey`, `settingDefinition`, `SettingView`, `SettingInput`, `KgsRateCurrency`, схемы ответов API, `SettingsErrorCode`; (этап 1): `apiRequest`, `isApiRequestError`, `errorMessage`, `RequireRole`, `mockFetch`, `renderApp`, `MANAGER`.
- Produces: `listSettings`, `updateSetting`, `resetSetting`, `listSettingsHistory`; `SETTINGS_KEY`, `SETTINGS_HISTORY_KEY`, `useSettings`, `useSettingsHistory`, `useUpdateSetting`, `useResetSetting`; `formatNumber`, `groupLabel`, `settingLabel`, `settingHint`, `formatSettingValue`, `formatHistoryValue`; `settingsErrorMessage`; `EditSettingDialog`, `SettingsHistory`, `SettingsPage`; `formatDateTime`; маршрут `/settings` и пункт меню «Настройки» (только `admin`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/settings/setting-text.spec.ts`:

```ts
import { SETTING_GROUPS, SETTING_KEYS, SETTING_UNITS, SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { formatHistoryValue, formatSettingValue, settingLabel } from './setting-text.js';

const i18n = createI18n();
const t = i18n.t;

describe('the texts of the settings', () => {
  it.each(SETTING_KEYS)('has a label and a hint for %s', (key) => {
    expect(i18n.exists(`settings.items.${key}.label`)).toBe(true);
    expect(i18n.exists(`settings.items.${key}.hint`)).toBe(true);
  });

  it('names every group and every unit', () => {
    for (const group of SETTING_GROUPS) expect(i18n.exists(`settings.groups.${group}`)).toBe(true);
    for (const unit of SETTING_UNITS) expect(i18n.exists(`settings.units.${unit}`)).toBe(true);
  });

  it('names a setting the panel does not know by its key', () => {
    expect(settingLabel('search.supplierTimeoutSeconds', t)).toBe('Время на запрос к поставщику');
    expect(settingLabel('search.removedLongAgo', t)).toBe('search.removedLongAgo');
  });

  it('shows a number with its unit', () => {
    expect(formatSettingValue(SETTINGS['search.supplierTimeoutSeconds'].input, 15, t)).toBe('15 с');
    expect(formatSettingValue(SETTINGS['search.cacheMinutes'].input, 5, t)).toBe('5 мин');
    expect(formatSettingValue(SETTINGS['search.supplierMaxResponseMebibytes'].input, 32, t)).toBe(
      '32 МиБ',
    );
    expect(formatSettingValue(SETTINGS['search.supplierConcurrency'].input, 2, t)).toBe('2');
  });

  it('shows the som rates in the order of the currencies, or that there are none', () => {
    const { input } = SETTINGS['business.kgsRates'];

    expect(formatSettingValue(input, { KZT: 0.1727, USD: 87.45 }, t)).toBe(
      'USD 87,45 · KZT 0,1727',
    );
    expect(formatSettingValue(input, {}, t)).toBe('не задан');
  });

  it('shows a value of another shape as it is', () => {
    expect(formatSettingValue(SETTINGS['search.cacheMinutes'].input, 'soon', t)).toBe('"soon"');
    expect(formatSettingValue(SETTINGS['business.kgsRates'].input, { GBP: 110 }, t)).toBe(
      '{"GBP":110}',
    );
  });

  it('shows the values of the history, the default as such', () => {
    expect(formatHistoryValue('search.cacheMinutes', null, t)).toBe('по умолчанию');
    expect(formatHistoryValue('search.cacheMinutes', 10, t)).toBe('10 мин');
    expect(formatHistoryValue('search.removedLongAgo', 3, t)).toBe('3');
  });
});
```

Создайте `apps/admin/src/pages/settings-page.spec.tsx`:

```tsx
import { SETTING_KEYS, SETTINGS, type SettingKey, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const CHANGED_AT = '2026-10-06T20:30:00.000Z';
const EARLIER = '2026-10-06T05:00:00.000Z';

/** A setting as the API lists it: its default, unless the test stores something. */
const view = (key: SettingKey, stored: Partial<SettingView> = {}): SettingView => ({
  key,
  group: SETTINGS[key].group,
  value: SETTINGS[key].default,
  default: SETTINGS[key].default,
  overridden: false,
  storedValueIgnored: false,
  input: SETTINGS[key].input,
  updatedAt: null,
  updatedBy: null,
  ...stored,
});

const STORED: Partial<Record<SettingKey, Partial<SettingView>>> = {
  'search.supplierTimeoutSeconds': {
    value: 20,
    overridden: true,
    updatedAt: CHANGED_AT,
    updatedBy: 'Анна',
  },
  'search.cacheMinutes': { storedValueIgnored: true, updatedAt: CHANGED_AT },
  'business.kgsRates': {
    value: { USD: 87.45, KZT: 0.1727 },
    overridden: true,
    updatedAt: CHANGED_AT,
    updatedBy: 'Анна',
  },
};
const LIST = { settings: SETTING_KEYS.map((key) => view(key, STORED[key])) };

const FIRST_PAGE = {
  entries: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e03',
      key: 'search.supplierTimeoutSeconds',
      oldValue: null,
      newValue: 20,
      managerName: 'Анна',
      createdAt: CHANGED_AT,
    },
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
      key: 'business.kgsRates',
      oldValue: { USD: 86 },
      newValue: { USD: 87.45, KZT: 0.1727 },
      managerName: null,
      createdAt: EARLIER,
    },
  ],
  nextBefore: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
};
const SECOND_PAGE = {
  entries: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
      key: 'search.removedLongAgo',
      oldValue: null,
      newValue: 3,
      managerName: 'Борис',
      createdAt: '2026-10-01T05:00:00.000Z',
    },
  ],
  nextBefore: null,
};

function signedInAdmin(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/settings', { status: 200, body: LIST });
  api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
  return api;
}

const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);
/** The row of a setting in the table of its group. */
const settingRow = (group: string, label: string) =>
  within(screen.getByRole('table', { name: group })).getByRole('row', {
    name: new RegExp(label),
  });

describe('the «Настройки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator and shows each setting with its value and default', async () => {
    signedInAdmin();
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Настройки' }));

    expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Поиск' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Бизнес' })).toBeInTheDocument();
    const timeout = settingRow('Поиск', 'Время на запрос к поставщику');
    expect(within(timeout).getByText('20 с')).toBeInTheDocument();
    expect(within(timeout).getByText('15 с')).toBeInTheDocument();
    expect(within(timeout).getByText('Изменена')).toBeInTheDocument();
    expect(within(timeout).getByText(`${formatDateTime(CHANGED_AT)}, Анна`)).toBeInTheDocument();
    const concurrency = settingRow('Поиск', 'Одновременных запросов к поставщику');
    expect(within(concurrency).getAllByText('2')).toHaveLength(2);
    expect(within(concurrency).getByText('Как по умолчанию')).toBeInTheDocument();
    expect(within(concurrency).queryByRole('button', { name: 'Сбросить' })).toBeNull();
    expect(
      within(settingRow('Поиск', 'Срок кеша поиска')).getByText(
        'Сохранённое значение не подходит — действует значение по умолчанию',
      ),
    ).toBeInTheDocument();
    const rates = settingRow('Бизнес', 'Курс сома');
    expect(within(rates).getByText('USD 87,45 · KZT 0,1727')).toBeInTheDocument();
    expect(within(rates).getByText('не задан')).toBeInTheDocument();
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/settings');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Настройки' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.startsWith('GET /api/settings'))).toBe(false);
  });

  it('changes a number only within its range', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/search.supplierTimeoutSeconds', {
      status: 200,
      body: { setting: view('search.supplierTimeoutSeconds', { value: 30 }), changed: true },
    });
    const { user } = renderApp('/settings');
    const row = await waitFor(() => settingRow('Поиск', 'Время на запрос к поставщику'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Время на запрос к поставщику' });
    const field = within(dialog).getByRole('textbox', { name: 'Время на запрос к поставщику' });
    expect(field).toHaveValue('20');
    expect(within(dialog).getByText('Целое число от 3 с до 120 с')).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, '200');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(within(dialog).getByText('Введите целое число от 3 до 120')).toBeInTheDocument();
    expect(requests(api, 'PUT /api/settings/search.supplierTimeoutSeconds')).toHaveLength(0);

    await user.clear(field);
    await user.type(field, '30');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(requests(api, 'PUT /api/settings/search.supplierTimeoutSeconds')[0]?.body).toEqual({
      value: 30,
    });
    await waitFor(() => {
      expect(requests(api, 'GET /api/settings').length).toBeGreaterThan(1);
    });
  });

  it('sets the som rates of some currencies, checking each one', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/business.kgsRates', {
      status: 200,
      body: { setting: view('business.kgsRates'), changed: true },
    });
    const { user } = renderApp('/settings');
    const row = await waitFor(() => settingRow('Бизнес', 'Курс сома'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Курс сома' });
    const field = (currency: string) => within(dialog).getByRole('textbox', { name: currency });
    expect(field('USD')).toHaveValue('87,45');
    expect(field('EUR')).toHaveValue('');
    expect(field('RUB')).toHaveValue('');
    expect(field('KZT')).toHaveValue('0,1727');
    await user.type(field('EUR'), '101,2');
    await user.clear(field('KZT'));
    await user.type(field('KZT'), '0,17271');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      within(dialog).getByText('Число от 0,0001 до 10 000, не больше 4 знаков после запятой'),
    ).toBeInTheDocument();
    expect(requests(api, 'PUT /api/settings/business.kgsRates')).toHaveLength(0);

    await user.clear(field('KZT'));
    await user.type(field('KZT'), '0,1727');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(requests(api, 'PUT /api/settings/business.kgsRates')).toHaveLength(1);
    });
    expect(requests(api, 'PUT /api/settings/business.kgsRates')[0]?.body).toEqual({
      value: { USD: 87.45, EUR: 101.2, KZT: 0.1727 },
    });
  });

  it('keeps the dialog open with the reason when the server refuses the value', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/search.offersForAi', {
      status: 400,
      body: { statusCode: 400, code: 'VALIDATION_FAILED', message: 'Request validation failed' },
    });
    const { user } = renderApp('/settings');
    const row = await waitFor(() => settingRow('Поиск', 'Предложений для AI'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Предложений для AI' });
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Сервер не принял значение');
  });

  it('resets a changed setting to its default', async () => {
    const api = signedInAdmin();
    api.on('DELETE', '/settings/search.supplierTimeoutSeconds', {
      status: 200,
      body: { setting: view('search.supplierTimeoutSeconds'), changed: true },
    });
    const { user } = renderApp('/settings');
    const row = await waitFor(() => settingRow('Поиск', 'Время на запрос к поставщику'));

    await user.click(within(row).getByRole('button', { name: 'Сбросить' }));

    await waitFor(() => {
      expect(requests(api, 'DELETE /api/settings/search.supplierTimeoutSeconds')).toHaveLength(1);
    });
    await waitFor(() => {
      expect(requests(api, 'GET /api/settings').length).toBeGreaterThan(1);
    });
  });

  it('shows the history newest first and loads older changes on request', async () => {
    const api = signedInAdmin();
    let page = 0;
    api.on('GET', '/settings/history', () => {
      page += 1;
      return { status: 200, body: page === 1 ? FIRST_PAGE : SECOND_PAGE };
    });
    const { user } = renderApp('/settings');

    const table = await screen.findByRole('table', { name: 'Журнал изменений' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      `${formatDateTime(CHANGED_AT)}Время на запрос к поставщикупо умолчанию20 сАнна`,
      `${formatDateTime(EARLIER)}Курс сомаUSD 86USD 87,45 · KZT 0,1727—`,
    ]);

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

    expect(await within(table).findByText('search.removedLongAgo')).toBeInTheDocument();
    const urls = vi
      .mocked(fetch)
      .mock.calls.map(([input]) => (typeof input === 'string' ? input : ''));
    expect(urls).toContain(`/api/settings/history?before=${FIRST_PAGE.nextBefore}`);
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });

  it('says when nothing has been changed yet', async () => {
    signedInAdmin();
    renderApp('/settings');

    expect(await screen.findByText('Изменений ещё не было.')).toBeInTheDocument();
  });

  it('offers to retry when the settings cannot be loaded, and shows them once they can', async () => {
    const api = signedInAdmin();
    api.on('GET', '/settings', { status: 502, text: '<html>Bad Gateway</html>' });
    const { user } = renderApp('/settings');

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер сейчас не отвечает');

    api.on('GET', '/settings', { status: 200, body: LIST });
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('heading', { name: 'Поиск' })).toBeInTheDocument();
  });
});
```

Замените содержимое `apps/admin/src/format.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime } from './format.js';

describe('formatDate', () => {
  it('shows the date in Bishkek, which may already be the next day', () => {
    expect(formatDate('2026-10-06T20:30:00Z')).toBe('7 октября 2026 г.');
    expect(formatDate('2026-10-06T17:59:00Z')).toBe('6 октября 2026 г.');
  });
});

describe('formatDateTime', () => {
  it('shows the date and time in Bishkek', () => {
    expect(formatDateTime('2026-10-06T20:30:00Z')).toBe('7 октября 2026 г. в 02:30');
    expect(formatDateTime('2026-10-07T05:05:00Z')).toBe('7 октября 2026 г. в 11:05');
  });
});
```

Тесты страниц этапа 1 открывали `/settings` (и `/settings?tab=ai`) как адрес, которого нет: после этой задачи это раздел «Настройки». Они переходят на `/no-such-page`; число тестов не меняется, и до реализации они проходят.

Замените содержимое `apps/admin/src/pages/pages.spec.tsx` целиком на:

```tsx
import { screen, waitFor } from '@testing-library/react';
import { QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CURRENT_MANAGER_KEY } from '../auth/session.js';
import { mockFetch, type MockResponse } from '../test/fetch-mock.js';
import { MANAGER, renderApp, UNAUTHORIZED } from '../test/render-app.js';

const PASSWORD = 'correct horse battery';

describe('admin panel pages', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('signing in', () => {
    it('sends a visitor without a session to the sign-in form, then back to the page asked for', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', { status: 200, body: { manager: MANAGER } });
      const { user } = renderApp('/no-such-page?tab=ai');

      await user.type(await screen.findByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(
        await screen.findByRole('heading', { name: 'Такой страницы нет' }),
      ).toBeInTheDocument();
      expect(api.calls().find((call) => call.route === 'POST /api/auth/login')?.body).toEqual({
        email: MANAGER.email,
        password: PASSWORD,
      });
    });

    it('opens the home page with the manager’s name after signing in', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', { status: 200, body: { manager: MANAGER } });
      const { user } = renderApp('/login');

      await user.type(await screen.findByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Администратор')).toBeInTheDocument();
    });

    it('checks the form before asking the server', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      const { user } = renderApp('/login');

      await user.type(await screen.findByLabelText('Почта', { exact: false }), 'not-an-email');
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByText('Введите адрес почты')).toBeInTheDocument();
      expect(screen.getByText('Введите пароль')).toBeInTheDocument();
      expect(api.calls().some((call) => call.route === 'POST /api/auth/login')).toBe(false);
    });

    it('says the email or the password is wrong, without saying which', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', {
        status: 401,
        body: {
          statusCode: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password',
        },
      });
      const { user } = renderApp('/login');

      await user.type(await screen.findByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.type(screen.getByLabelText('Пароль', { exact: false }), 'wrong password');
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Неверная почта или пароль');
    });

    it('tells how long to wait after too many attempts', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', {
        status: 429,
        body: { statusCode: 429, code: 'TOO_MANY_ATTEMPTS', message: 'Too many' },
        headers: { 'retry-after': '900' },
      });
      const { user } = renderApp('/login');

      await user.type(await screen.findByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Попробуйте через 15 мин.');
    });

    it('says the server is not answering when a proxy answers instead of the API', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', { status: 502, text: '<html>Bad Gateway</html>' });
      const { user } = renderApp('/login');

      await user.type(await screen.findByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Сервер сейчас не отвечает');
    });

    it('says a password is too long before asking the server', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      const { user } = renderApp('/login');

      await user.type(await screen.findByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.click(screen.getByLabelText('Пароль', { exact: false }));
      await user.paste('x'.repeat(129));
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByText('Не длиннее 128 символов')).toBeInTheDocument();
      expect(api.calls().some((call) => call.route === 'POST /api/auth/login')).toBe(false);
    });

    it('sends a manager with an issued password straight to the password form', async () => {
      const api = mockFetch();
      let signedIn = false;
      const issued = { ...MANAGER, mustChangePassword: true };
      api.on('GET', '/auth/me', () => (signedIn ? { status: 200, body: issued } : UNAUTHORIZED));
      api.on('POST', '/auth/login', () => {
        signedIn = true;
        return { status: 200, body: { manager: issued } };
      });
      const { user } = renderApp('/login');

      await user.type(await screen.findByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(
        await screen.findByText('Пароль выдан администратором', { exact: false }),
      ).toBeInTheDocument();
    });

    it('explains a request refused as coming from another site', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', {
        status: 403,
        body: { statusCode: 403, code: 'CROSS_SITE_REQUEST', message: 'Request from another site' },
      });
      const { user } = renderApp('/login');

      await user.type(await screen.findByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'откройте админку по её основному адресу',
      );
    });

    it('offers to retry when the server cannot be reached at all', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
      );
      renderApp('/');

      expect(await screen.findByText('Нет связи с сервером', { exact: false })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
    });

    it('opens the page once «Повторить» reaches the server again', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
      );
      const { user } = renderApp('/');
      const retry = await screen.findByRole('button', { name: 'Повторить' });

      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      await user.click(retry);

      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();
    });
  });

  describe('a password issued by an administrator', () => {
    it('must be replaced before anything else, then the home page opens', async () => {
      const api = mockFetch();
      let changed = false;
      api.on('GET', '/auth/me', () => ({
        status: 200,
        body: { ...MANAGER, mustChangePassword: !changed },
      }));
      api.on('POST', '/auth/password', () => {
        changed = true;
        return { status: 204 };
      });
      const { user } = renderApp('/');

      expect(
        await screen.findByText('Пароль выдан администратором', { exact: false }),
      ).toBeInTheDocument();
      await user.type(screen.getByLabelText('Текущий пароль', { exact: false }), 'issued-password');
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), PASSWORD);
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();
      expect(api.calls().find((call) => call.route === 'POST /api/auth/password')?.body).toEqual({
        currentPassword: 'issued-password',
        newPassword: PASSWORD,
      });
    });

    it('checks length and the repeated password before asking the server', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, mustChangePassword: true } });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText('Текущий пароль', { exact: false }), 'issued');
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), 'short');
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), 'other');
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByText('Не короче 12 символов')).toBeInTheDocument();
      expect(screen.getByText('Пароли не совпадают')).toBeInTheDocument();
      expect(api.calls().some((call) => call.route === 'POST /api/auth/password')).toBe(false);
    });

    it('lets the manager sign out instead of changing the password now', async () => {
      const api = mockFetch();
      let signedIn = true;
      api.on('GET', '/auth/me', () =>
        signedIn ? { status: 200, body: { ...MANAGER, mustChangePassword: true } } : UNAUTHORIZED,
      );
      api.on('POST', '/auth/logout', () => {
        signedIn = false;
        return { status: 204 };
      });
      const { user } = renderApp('/');

      await user.click(await screen.findByRole('button', { name: 'Выйти' }));

      expect(await screen.findByRole('heading', { name: 'Вход в админку' })).toBeInTheDocument();
    });

    it('asks for the current password before asking the server', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, mustChangePassword: true } });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText(/^Новый пароль(?! ещё)/), PASSWORD);
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByText('Введите текущий пароль')).toBeInTheDocument();
      expect(api.calls().some((call) => call.route === 'POST /api/auth/password')).toBe(false);
    });

    it('tells how long to wait after too many wrong current passwords', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, mustChangePassword: true } });
      api.on('POST', '/auth/password', {
        status: 429,
        body: { statusCode: 429, code: 'TOO_MANY_ATTEMPTS', message: 'Too many failed attempts' },
        headers: { 'retry-after': '900' },
      });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText('Текущий пароль', { exact: false }), 'wrong');
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), PASSWORD);
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Попробуйте через 15 мин.');
    });

    it('says when the current password is wrong', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, mustChangePassword: true } });
      api.on('POST', '/auth/password', {
        status: 403,
        body: {
          statusCode: 403,
          code: 'INVALID_CURRENT_PASSWORD',
          message: 'Current password is wrong',
        },
      });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText('Текущий пароль', { exact: false }), 'wrong');
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), PASSWORD);
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Текущий пароль неверен');
    });

    it('says when the new password is the current one', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, mustChangePassword: true } });
      api.on('POST', '/auth/password', {
        status: 400,
        body: {
          statusCode: 400,
          code: 'PASSWORD_UNCHANGED',
          message: 'New password must differ from the current one',
        },
      });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText('Текущий пароль', { exact: false }), PASSWORD);
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), PASSWORD);
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Новый пароль совпадает с текущим',
      );
    });
  });

  describe('the signed-in frame', () => {
    it('signs out and returns to the sign-in form', async () => {
      const api = mockFetch();
      let signedIn = true;
      api.on('GET', '/auth/me', () => (signedIn ? { status: 200, body: MANAGER } : UNAUTHORIZED));
      api.on('POST', '/auth/logout', () => {
        signedIn = false;
        return { status: 204 };
      });
      const { user } = renderApp('/');

      await user.click(await screen.findByRole('button', { name: 'Выйти' }));

      expect(await screen.findByRole('heading', { name: 'Вход в админку' })).toBeInTheDocument();
      expect(api.calls().some((call) => call.route === 'POST /api/auth/logout')).toBe(true);
    });

    it('stays signed out when a session check sent before the sign-out answers after it', async () => {
      const api = mockFetch();
      let signedIn = true;
      let answerLateCheck: ((reply: MockResponse) => void) | undefined;
      api.on('GET', '/auth/me', () => (signedIn ? { status: 200, body: MANAGER } : UNAUTHORIZED));
      api.on('POST', '/auth/logout', () => {
        signedIn = false;
        return { status: 204 };
      });
      const { queryClient, user } = renderApp('/');
      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();

      // Something that stays on screen across the sign-out (a header, a notification badge)
      // keeps watching the manager: TanStack would otherwise cancel the check itself when every
      // page watching it unmounts, and hide the race.
      const unwatch = new QueryObserver(queryClient, {
        queryKey: CURRENT_MANAGER_KEY,
        enabled: false,
      }).subscribe(() => undefined);
      // A focus refetch leaves while still signed in and is answered only after the sign-out.
      api.on(
        'GET',
        '/auth/me',
        () =>
          new Promise<MockResponse>((resolve) => {
            answerLateCheck = resolve;
          }),
      );
      try {
        const lateCheck = queryClient.refetchQueries({ queryKey: CURRENT_MANAGER_KEY });
        await waitFor(() => {
          expect(answerLateCheck).toBeDefined();
        });
        api.on('GET', '/auth/me', UNAUTHORIZED);
        await user.click(screen.getByRole('button', { name: 'Выйти' }));
        expect(await screen.findByRole('heading', { name: 'Вход в админку' })).toBeInTheDocument();

        answerLateCheck?.({ status: 200, body: MANAGER });
        await lateCheck;
        // TanStack tells the page on the next tick: let it render whatever follows.
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(screen.getByRole('heading', { name: 'Вход в админку' })).toBeInTheDocument();
        expect(queryClient.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
      } finally {
        unwatch();
      }
    });

    it('returns to the sign-in form when the session ends, and back to the same page after it', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      api.on('POST', '/auth/login', { status: 200, body: { manager: MANAGER } });
      const { queryClient, user } = renderApp('/no-such-page');
      expect(
        await screen.findByRole('heading', { name: 'Такой страницы нет' }),
      ).toBeInTheDocument();

      api.on('GET', '/auth/me', UNAUTHORIZED);
      await queryClient.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
      expect(await screen.findByRole('heading', { name: 'Вход в админку' })).toBeInTheDocument();

      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      await user.type(screen.getByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(
        await screen.findByRole('heading', { name: 'Такой страницы нет' }),
      ).toBeInTheDocument();
    });

    it('keeps the page when a background check of the session fails', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      const { queryClient } = renderApp('/');
      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();

      api.on('GET', '/auth/me', { status: 502, text: '<html>Bad Gateway</html>' });
      await queryClient.refetchQueries({ queryKey: CURRENT_MANAGER_KEY });
      await waitFor(() => {
        expect(queryClient.getQueryState(CURRENT_MANAGER_KEY)?.status).toBe('error');
      });
      // TanStack notifies the page on the next tick: let it render the failed check.
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(screen.getByRole('heading', { name: 'Здравствуйте, Анна' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    });

    it('starts whoever signs in after a sign-out at home, not at the previous page', async () => {
      const api = mockFetch();
      let signedIn = true;
      api.on('GET', '/auth/me', () => (signedIn ? { status: 200, body: MANAGER } : UNAUTHORIZED));
      api.on('POST', '/auth/logout', () => {
        signedIn = false;
        return { status: 204 };
      });
      api.on('POST', '/auth/login', () => {
        signedIn = true;
        return { status: 200, body: { manager: MANAGER } };
      });
      const { user } = renderApp('/no-such-page');

      await user.click(await screen.findByRole('button', { name: 'Выйти' }));
      await user.type(await screen.findByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();
    });

    it('stays signed in and says so when signing out fails on the server', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      api.on('POST', '/auth/logout', { status: 503, text: 'Service Unavailable' });
      const { user } = renderApp('/');

      await user.click(await screen.findByRole('button', { name: 'Выйти' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось выйти');
      expect(screen.getByRole('heading', { name: 'Здравствуйте, Анна' })).toBeInTheDocument();
    });

    it('offers the password form from the menu, inside the frame', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      const { user } = renderApp('/');

      await user.click(await screen.findByRole('link', { name: 'Сменить пароль' }));

      expect(await screen.findByRole('heading', { name: 'Смена пароля' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
    });

    it('changes the password from the menu and stays in the frame', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      api.on('POST', '/auth/password', { status: 204 });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText('Текущий пароль', { exact: false }), PASSWORD);
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), 'another long password');
      await user.type(
        screen.getByLabelText('Новый пароль ещё раз', { exact: false }),
        'another long password',
      );
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByRole('status')).toHaveTextContent('Пароль изменён');
      expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
      expect(screen.getByLabelText('Текущий пароль', { exact: false })).toHaveValue('');
    });

    it('shows a not-found page for an unknown address', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      renderApp('/no-such-page');

      expect(
        await screen.findByRole('heading', { name: 'Такой страницы нет' }),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole('link', { name: 'На главную' })).toBeInTheDocument(),
      );
    });
  });
});
```

Новых тестов 23: в `setting-text.spec.ts` — 13 (`it.each` по семи ключам и шесть тестов), в `settings-page.spec.tsx` — 9, в `format.spec.ts` — 1.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в трёх файлах: `setting-text.spec.ts` не загружается (`Error: Failed to resolve import "./setting-text.js" from "apps/admin/src/settings/setting-text.spec.ts". Does the file exist?`); в `settings-page.spec.tsx` падают все 9 тестов — маршрута `/settings` и пункта меню нет (`Unable to find role="table" and name "Поиск"`, `… role="link" and name "Настройки"`, `… role="heading" and name "Нет доступа"`, `… role="alert"`, `Unable to find an element with the text: Изменений ещё не было.`); в `format.spec.ts` — `shows the date and time in Bishkek` (`TypeError: formatDateTime is not a function`). `pages.spec.tsx` проходит. Строки `Test Files  3 failed | 70 passed (73)` и `Tests  10 failed | 1004 passed (1014)`.

- [ ] **Step 3: Написать раздел**

Создайте `apps/admin/src/api/settings.ts`:

```ts
import {
  type SettingChangeResponse,
  SettingChangeResponseSchema,
  type SettingKey,
  type SettingListResponse,
  SettingListResponseSchema,
  type SettingsHistoryResponse,
  SettingsHistoryResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

export function listSettings(signal?: AbortSignal): Promise<SettingListResponse> {
  return apiRequest('/settings', { schema: SettingListResponseSchema, signal });
}

export function updateSetting(key: SettingKey, value: unknown): Promise<SettingChangeResponse> {
  return apiRequest(`/settings/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: { value },
    schema: SettingChangeResponseSchema,
  });
}

/** Removes the stored value: the default is in force again. */
export function resetSetting(key: SettingKey): Promise<SettingChangeResponse> {
  return apiRequest(`/settings/${encodeURIComponent(key)}`, {
    method: 'DELETE',
    schema: SettingChangeResponseSchema,
  });
}

/** A page of the history, newest first; `before`: the `nextBefore` of the previous page. */
export function listSettingsHistory(
  before: string | undefined,
  signal?: AbortSignal,
): Promise<SettingsHistoryResponse> {
  const query = before === undefined ? '' : `?before=${encodeURIComponent(before)}`;
  return apiRequest(`/settings/history${query}`, { schema: SettingsHistoryResponseSchema, signal });
}
```

Создайте `apps/admin/src/settings/use-settings.ts`:

```ts
import type { SettingKey } from '@amin/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listSettings, listSettingsHistory, resetSetting, updateSetting } from '../api/settings.js';

/** Cache key of the settings and, under it, of their history. */
export const SETTINGS_KEY = ['settings'] as const;
export const SETTINGS_HISTORY_KEY = ['settings', 'history'] as const;

export function useSettings() {
  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: ({ signal }) => listSettings(signal),
    select: (response) => response.settings,
  });
}

/** The history page by page, newest first. */
export function useSettingsHistory() {
  return useInfiniteQuery({
    queryKey: SETTINGS_HISTORY_KEY,
    queryFn: ({ pageParam, signal }) => listSettingsHistory(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/**
 * A change refreshes the settings and their history (both under SETTINGS_KEY), in the background:
 * the server decides what is stored and records the change.
 */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: SETTINGS_KEY });
  };
}

export function useUpdateSetting() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ key, value }: { key: SettingKey; value: unknown }) => updateSetting(key, value),
    onSuccess: refresh,
  });
}

export function useResetSetting() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (key: SettingKey) => resetSetting(key),
    onSuccess: refresh,
  });
}
```

Создайте `apps/admin/src/settings/setting-text.ts`:

```ts
import {
  isSettingKey,
  type SettingGroup,
  type SettingInput,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import type { TFunction } from 'i18next';

const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 });

/** `87.45` → `87,45`, `10000` → `10 000`. */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** The name of a group of settings. */
export function groupLabel(group: SettingGroup, t: TFunction): string {
  return t(`settings.groups.${group}`);
}

/** The name of a setting; the key itself for one the panel does not know (an old history row). */
export function settingLabel(key: string, t: TFunction): string {
  return isSettingKey(key) ? t(`settings.items.${key}.label`) : key;
}

/** What a setting is for, in a sentence or two. */
export function settingHint(key: SettingKey, t: TFunction): string {
  return t(`settings.items.${key}.hint`);
}

/**
 * A value as the section shows it: a number with its unit, the som rates of the currencies that
 * have one. A value of another shape (stored by an older release) is shown as it is.
 */
export function formatSettingValue(input: SettingInput, value: unknown, t: TFunction): string {
  if (input.kind === 'integer' && typeof value === 'number') {
    return t(`settings.units.${input.unit}`, { value: formatNumber(value) });
  }
  if (input.kind === 'rates' && typeof value === 'object' && value !== null) {
    const rates = value as Record<string, unknown>;
    const parts = input.currencies.flatMap((currency) => {
      const rate = rates[currency];
      return typeof rate === 'number' ? [`${currency} ${formatNumber(rate)}`] : [];
    });
    if (parts.length === Object.keys(rates).length) {
      return parts.length === 0 ? t('settings.noRates') : parts.join(' · ');
    }
  }
  return JSON.stringify(value);
}

/**
 * A value of the history: null is "no stored value", the default; a key the panel no longer knows
 * shows its value as it is.
 */
export function formatHistoryValue(key: string, value: unknown, t: TFunction): string {
  if (value === null) return t('settings.history.default');
  if (!isSettingKey(key)) return JSON.stringify(value);
  return formatSettingValue(settingDefinition(key).input, value, t);
}
```

Создайте `apps/admin/src/settings/settings-error.ts`:

```ts
import { SettingsErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused change in the «Настройки» section, by the API's code. */
export function settingsErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, SettingsErrorCode.notFound)) return t('settings.errors.notFound');
  if (isApiRequestError(error, 'VALIDATION_FAILED')) return t('settings.errors.invalid');
  return errorMessage(error, t);
}
```

Создайте `apps/admin/src/settings/edit-setting-dialog.tsx`:

```tsx
import {
  type KgsRateCurrency,
  type SettingInput,
  type SettingKey,
  type SettingView,
  settingDefinition,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber, settingHint, settingLabel } from './setting-text.js';
import { settingsErrorMessage } from './settings-error.js';
import { useUpdateSetting } from './use-settings.js';

type IntegerInput = Extract<SettingInput, { kind: 'integer' }>;

/**
 * A number as typed: digits with an optional fraction after `,` or `.`; NaN for anything else, so
 * the setting's schema refuses it. Empty is undefined.
 */
function parseNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  return /^\d+([.,]\d+)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : Number.NaN;
}

/** A number as the field shows it: `87,45`. */
const numberText = (value: number): string => String(value).replace('.', ',');

/**
 * The texts of the fields for a value: `value` for a number, one per currency for the som rates
 * (empty: no rate).
 */
function textsOf(input: SettingInput, value: unknown): Record<string, string> {
  if (input.kind === 'integer') {
    return { value: typeof value === 'number' ? numberText(value) : '' };
  }
  const rates = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  return Object.fromEntries(
    input.currencies.map((currency) => {
      const rate = rates[currency];
      return [currency, typeof rate === 'number' ? numberText(rate) : ''];
    }),
  );
}

/** The value the texts of the fields make, for the setting's schema to check. */
function valueOf(input: SettingInput, texts: Record<string, string>): unknown {
  if (input.kind === 'integer') return parseNumber(texts['value'] ?? '');
  return Object.fromEntries(
    input.currencies.flatMap((currency) => {
      const rate = parseNumber(texts[currency] ?? '');
      return rate === undefined ? [] : [[currency, rate]];
    }),
  );
}

/** The message of a refused field, by the kind of the setting. */
function fieldError(input: SettingInput, t: TFunction): string {
  return input.kind === 'integer'
    ? t('settings.edit.integerInvalid', {
        min: formatNumber(input.min),
        max: formatNumber(input.max),
      })
    : t('settings.edit.rateInvalid', {
        min: formatNumber(input.min),
        max: formatNumber(input.max),
        digits: input.fractionDigits,
      });
}

/**
 * Changes one setting. The value is checked with the setting's own schema (the same the server
 * applies) before anything is sent; the server checks it again.
 */
export function EditSettingDialog({
  setting,
  onClose,
}: {
  setting: SettingView & { key: SettingKey };
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateSetting();
  const { input } = setting;
  const [texts, setTexts] = useState(() => textsOf(input, setting.value));
  /** Fields whose text the schema refused: `value`, or a currency. */
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = settingDefinition(setting.key).schema.safeParse(valueOf(input, texts));
    if (!parsed.success) {
      setRefused(
        new Set(
          parsed.error.issues.map((issue) =>
            input.kind === 'integer' ? 'value' : String(issue.path[0] ?? ''),
          ),
        ),
      );
      return;
    }
    setRefused(new Set());
    update.mutate({ key: setting.key, value: parsed.data }, { onSuccess: onClose });
  };

  const setText = (field: string, text: string) => {
    setTexts((current) => ({ ...current, [field]: text }));
  };

  return (
    <Modal opened onClose={onClose} title={settingLabel(setting.key, t)}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Text size="sm" c="dimmed">
            {settingHint(setting.key, t)}
          </Text>
          {input.kind === 'integer' ? (
            <IntegerField
              input={input}
              label={settingLabel(setting.key, t)}
              text={texts['value'] ?? ''}
              error={refused.has('value') ? fieldError(input, t) : undefined}
              onChange={(text) => setText('value', text)}
            />
          ) : (
            <>
              <Text size="sm">{t('settings.edit.ratesHint')}</Text>
              {input.currencies.map((currency) => (
                <RateField
                  key={currency}
                  currency={currency}
                  text={texts[currency] ?? ''}
                  error={refused.has(currency) ? fieldError(input, t) : undefined}
                  onChange={(text) => setText(currency, text)}
                />
              ))}
            </>
          )}
          {update.error && (
            <Alert color="red" role="alert">
              {settingsErrorMessage(update.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('settings.edit.cancel')}
            </Button>
            <Button type="submit" loading={update.isPending}>
              {t('settings.edit.submit')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function IntegerField({
  input,
  label,
  text,
  error,
  onChange,
}: {
  input: IntegerInput;
  label: string;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextInput
      label={label}
      description={t('settings.edit.integerRange', {
        min: t(`settings.units.${input.unit}`, { value: formatNumber(input.min) }),
        max: t(`settings.units.${input.unit}`, { value: formatNumber(input.max) }),
      })}
      inputMode="numeric"
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
      data-autofocus
    />
  );
}

function RateField({
  currency,
  text,
  error,
  onChange,
}: {
  currency: KgsRateCurrency;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextInput
      label={t('settings.edit.rateLabel', { currency })}
      inputMode="decimal"
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
    />
  );
}
```

Создайте `apps/admin/src/settings/settings-history.tsx`:

```tsx
import { Alert, Button, Center, Loader, Stack, Table, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { formatHistoryValue, settingLabel } from './setting-text.js';
import { useSettingsHistory } from './use-settings.js';

/** Every change of the settings, newest first, a page at a time. */
export function SettingsHistory() {
  const { t } = useTranslation();
  const history = useSettingsHistory();

  let body: ReactNode;
  if (history.data === undefined && !history.isError) {
    body = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (history.data === undefined) {
    body = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(history.error, t)}
        </Alert>
        <Button onClick={() => void history.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const entries = history.data.pages.flatMap((page) => page.entries);
    body =
      entries.length === 0 ? (
        <Text c="dimmed">{t('settings.history.empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={640} w="100%">
            <Table striped aria-label={t('settings.history.title')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('settings.history.when')}</Table.Th>
                  <Table.Th>{t('settings.history.setting')}</Table.Th>
                  <Table.Th>{t('settings.history.from')}</Table.Th>
                  <Table.Th>{t('settings.history.to')}</Table.Th>
                  <Table.Th>{t('settings.history.who')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {entries.map((entry) => (
                  <Table.Tr key={entry.id}>
                    <Table.Td>{formatDateTime(entry.createdAt)}</Table.Td>
                    <Table.Td>{settingLabel(entry.key, t)}</Table.Td>
                    <Table.Td>{formatHistoryValue(entry.key, entry.oldValue, t)}</Table.Td>
                    <Table.Td>{formatHistoryValue(entry.key, entry.newValue, t)}</Table.Td>
                    <Table.Td>{entry.managerName ?? t('settings.history.noManager')}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {history.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(history.error, t)}
            </Alert>
          )}
          {history.hasNextPage && (
            <Button
              variant="default"
              loading={history.isFetchingNextPage}
              onClick={() => void history.fetchNextPage()}
            >
              {t('settings.history.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Title order={3}>{t('settings.history.title')}</Title>
      {body}
    </Stack>
  );
}
```

Создайте `apps/admin/src/pages/settings-page.tsx`:

```tsx
import { isSettingKey, SETTING_GROUPS, type SettingKey, type SettingView } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { EditSettingDialog } from '../settings/edit-setting-dialog.js';
import {
  formatSettingValue,
  groupLabel,
  settingHint,
  settingLabel,
} from '../settings/setting-text.js';
import { settingsErrorMessage } from '../settings/settings-error.js';
import { SettingsHistory } from '../settings/settings-history.js';
import { useResetSetting, useSettings } from '../settings/use-settings.js';

type KnownSetting = SettingView & { key: SettingKey };

/** The settings the panel knows; one the server has and the panel does not waits for a reload. */
const isKnown = (setting: SettingView): setting is KnownSetting => isSettingKey(setting.key);

/** What is stored: changed by whom and when, or a stored value the code no longer accepts. */
function SettingState({ setting }: { setting: KnownSetting }) {
  const { t } = useTranslation();
  if (setting.storedValueIgnored) {
    return (
      <Badge color="red" variant="light">
        {t('settings.storedValueIgnored')}
      </Badge>
    );
  }
  if (!setting.overridden) return <Text c="dimmed">{t('settings.byDefault')}</Text>;
  return (
    <Stack gap={2}>
      <Badge color="blue" variant="light">
        {t('settings.overridden')}
      </Badge>
      {setting.updatedAt !== null && (
        <Text size="xs" c="dimmed">
          {setting.updatedBy === null
            ? formatDateTime(setting.updatedAt)
            : t('settings.changedBy', {
                date: formatDateTime(setting.updatedAt),
                name: setting.updatedBy,
              })}
        </Text>
      )}
    </Stack>
  );
}

/** The «Настройки» section: the settings by group, and the history of their changes. */
export function SettingsPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  const reset = useResetSetting();
  const [editing, setEditing] = useState<KnownSetting>();

  // Only a list that never loaded blocks the page: a failed background refresh keeps it.
  if (settings.data === undefined && !settings.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (settings.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(settings.error, t)}
        </Alert>
        <Button onClick={() => void settings.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  const known = settings.data.filter(isKnown);

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('settings.title')}</Title>
        <Text c="dimmed">{t('settings.intro')}</Text>
      </Stack>
      {reset.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => reset.reset()}>
          {settingsErrorMessage(reset.error, t)}
        </Alert>
      )}
      {SETTING_GROUPS.map((group) => (
        <Stack key={group} gap="xs">
          <Title order={3}>{groupLabel(group, t)}</Title>
          <Table.ScrollContainer minWidth={720}>
            <Table striped aria-label={groupLabel(group, t)}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('settings.setting')}</Table.Th>
                  <Table.Th>{t('settings.value')}</Table.Th>
                  <Table.Th>{t('settings.default')}</Table.Th>
                  <Table.Th>{t('settings.state')}</Table.Th>
                  <Table.Th>{t('settings.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {known
                  .filter((setting) => setting.group === group)
                  .map((setting) => (
                    <Table.Tr key={setting.key}>
                      <Table.Td>
                        <Text>{settingLabel(setting.key, t)}</Text>
                        <Text size="xs" c="dimmed">
                          {settingHint(setting.key, t)}
                        </Text>
                      </Table.Td>
                      <Table.Td>{formatSettingValue(setting.input, setting.value, t)}</Table.Td>
                      <Table.Td>{formatSettingValue(setting.input, setting.default, t)}</Table.Td>
                      <Table.Td>
                        <SettingState setting={setting} />
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} wrap="nowrap">
                          <Button size="xs" variant="subtle" onClick={() => setEditing(setting)}>
                            {t('settings.edit.open')}
                          </Button>
                          {(setting.overridden || setting.storedValueIgnored) && (
                            <Button
                              size="xs"
                              variant="subtle"
                              color="red"
                              loading={reset.isPending && reset.variables === setting.key}
                              onClick={() => reset.mutate(setting.key)}
                            >
                              {t('settings.reset')}
                            </Button>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Stack>
      ))}
      <SettingsHistory />
      {editing && (
        <EditSettingDialog
          key={editing.key}
          setting={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/format.ts` целиком на:

```ts
/** Every date and time in the panel is Bishkek time, whatever the computer's own time zone. */
export const TIME_ZONE = 'Asia/Bishkek';

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** `2026-10-06T20:30:00Z` → `7 октября 2026 г.` (already the 7th in Bishkek). */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

const dateTimeFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** `2026-10-06T20:30:00Z` → `7 октября 2026 г. в 02:30` (Bishkek time). */
export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}
```

Замените содержимое `apps/admin/src/i18n/ru.ts` целиком на:

```ts
/**
 * Every text of the interface. A second language is a second file with the same keys
 * (`satisfies Messages` keeps them in step).
 */
export const ru = {
  app: {
    name: 'Amin',
    loading: 'Загрузка…',
  },
  login: {
    title: 'Вход в админку',
    email: 'Почта',
    password: 'Пароль',
    submit: 'Войти',
    invalidEmail: 'Введите адрес почты',
    passwordRequired: 'Введите пароль',
    passwordTooLong: 'Не длиннее {{max}} символов',
    invalidCredentials: 'Неверная почта или пароль',
    tooManyAttempts: 'Слишком много неудачных попыток. Попробуйте через {{minutes}} мин.',
  },
  changePassword: {
    title: 'Смена пароля',
    required: 'Пароль выдан администратором. Задайте свой, чтобы продолжить.',
    current: 'Текущий пароль',
    currentRequired: 'Введите текущий пароль',
    new: 'Новый пароль',
    confirm: 'Новый пароль ещё раз',
    hint: 'От {{min}} до {{max}} символов',
    submit: 'Сменить пароль',
    tooShort: 'Не короче {{min}} символов',
    tooLong: 'Не длиннее {{max}} символов',
    mismatch: 'Пароли не совпадают',
    invalidCurrent: 'Текущий пароль неверен',
    unchanged: 'Новый пароль совпадает с текущим',
    done: 'Пароль изменён. Остальные сеансы завершены.',
  },
  layout: {
    home: 'Главная',
    changePassword: 'Сменить пароль',
    managers: 'Менеджеры',
    settings: 'Настройки',
    logout: 'Выйти',
    logoutFailed: 'Не удалось выйти: сеанс ещё открыт. Повторите попытку.',
    menu: 'Меню',
  },
  roles: {
    manager: 'Менеджер',
    admin: 'Администратор',
  },
  home: {
    greeting: 'Здравствуйте, {{name}}',
  },
  managers: {
    title: 'Менеджеры',
    name: 'Имя',
    email: 'Почта',
    role: 'Роль',
    status: 'Состояние',
    createdAt: 'Создан',
    you: '(вы)',
    active: 'Работает',
    inactive: 'Отключён',
    mustChangePassword: 'Ждёт смены пароля',
    actions: 'Действия',
    cancel: 'Отмена',
    form: {
      invalidEmail: 'Введите адрес почты',
      nameRequired: 'Введите имя (до {{max}} символов)',
    },
    create: {
      open: 'Добавить менеджера',
      title: 'Новый менеджер',
      submit: 'Добавить',
    },
    edit: {
      open: 'Изменить',
      title: 'Изменить учётную запись',
      submit: 'Сохранить',
      ownRole: 'Свою роль изменить нельзя',
    },
    switchOff: {
      open: 'Отключить',
      title: 'Отключить учётную запись',
      message:
        'Учётная запись «{{name}}» будет отключена: войти с ней нельзя, все её сеансы завершатся сразу. Включить её можно в любой момент.',
      submit: 'Отключить',
    },
    switchOn: 'Включить',
    reset: {
      open: 'Сбросить пароль',
      title: 'Сбросить пароль',
      message:
        'Для «{{name}}» будет выдан новый пароль: текущий перестанет действовать, все сеансы завершатся, при входе нужно будет задать свой.',
      submit: 'Выдать новый пароль',
    },
    issued: {
      title: 'Пароль выдан',
      intro: 'Пароль для «{{name}}»:',
      password: 'Выданный пароль',
      copy: 'Скопировать',
      copied: 'Скопировано',
      once: 'Пароль показывается один раз. Передайте его менеджеру: при первом входе он задаст свой.',
      done: 'Готово',
    },
    errors: {
      emailTaken: 'Эта почта уже занята',
      notFound: 'Учётная запись не найдена: возможно, её уже изменили. Обновите страницу.',
      ownAccess: 'Свою роль изменить и себя отключить нельзя',
      ownPassword: 'Свой пароль меняйте в разделе «Сменить пароль»',
    },
  },
  settings: {
    title: 'Настройки',
    intro: 'Изменение применяется без перезапуска: везде — не позже чем через минуту.',
    groups: {
      search: 'Поиск',
      business: 'Бизнес',
    },
    // One entry per setting of SETTINGS (@amin/contracts), by its key: `search.cacheMinutes` is
    // `items.search.cacheMinutes`. A test checks that every setting has its label and hint.
    items: {
      search: {
        supplierTimeoutSeconds: {
          label: 'Время на запрос к поставщику',
          hint: 'Сколько ждать ответа поставщика, считая очередь к нему. Запрос дольше считается неудачным.',
        },
        supplierConcurrency: {
          label: 'Одновременных запросов к поставщику',
          hint: 'Сколько запросов к одному поставщику идут одновременно в каждом процессе (сайт и фоновые задачи — отдельно). Остальные ждут очереди.',
        },
        supplierMaxResponseMebibytes: {
          label: 'Предел размера ответа поставщика',
          hint: 'Ответ больше этого не дочитывается, и запрос считается неудачным.',
        },
        maxRequestsPerSearch: {
          label: 'Запросов к поставщикам на один поиск',
          hint: 'Широкий диапазон дат делится на окна; запросов у всех поставщиков вместе — не больше этого числа.',
        },
        cacheMinutes: {
          label: 'Срок кеша поиска',
          hint: 'Сколько повтор того же поиска получает готовый результат без запросов к поставщикам. 0 — кеш не используется.',
        },
        offersForAi: {
          label: 'Предложений для AI',
          hint: 'Сколько лучших предложений поиска получает AI.',
        },
      },
      business: {
        kgsRates: {
          label: 'Курс сома',
          hint: 'Сколько сомов за единицу валюты поставщика. По нему считается справочная цена в сомах; у валюты без курса цены в сомах нет.',
        },
      },
    },
    units: {
      seconds: '{{value}} с',
      minutes: '{{value}} мин',
      mebibytes: '{{value}} МиБ',
      count: '{{value}}',
    },
    setting: 'Настройка',
    value: 'Значение',
    default: 'По умолчанию',
    state: 'Состояние',
    actions: 'Действия',
    byDefault: 'Как по умолчанию',
    overridden: 'Изменена',
    changedBy: '{{date}}, {{name}}',
    storedValueIgnored: 'Сохранённое значение не подходит — действует значение по умолчанию',
    noRates: 'не задан',
    reset: 'Сбросить',
    edit: {
      open: 'Изменить',
      submit: 'Сохранить',
      cancel: 'Отмена',
      integerRange: 'Целое число от {{min}} до {{max}}',
      integerInvalid: 'Введите целое число от {{min}} до {{max}}',
      ratesHint: 'Сомов за единицу валюты. Пустое поле — курса нет.',
      rateLabel: '{{currency}}',
      rateInvalid: 'Число от {{min}} до {{max}}, не больше {{digits}} знаков после запятой',
    },
    history: {
      title: 'Журнал изменений',
      when: 'Когда',
      setting: 'Настройка',
      from: 'Было',
      to: 'Стало',
      who: 'Кто',
      noManager: '—',
      default: 'по умолчанию',
      empty: 'Изменений ещё не было.',
      more: 'Показать ещё',
    },
    errors: {
      notFound: 'Такой настройки нет: возможно, админка устарела. Обновите страницу.',
      invalid: 'Сервер не принял значение. Обновите страницу и проверьте его.',
    },
  },
  errors: {
    generic: 'Что-то пошло не так. Повторите попытку.',
    network: 'Нет связи с сервером. Проверьте подключение и повторите.',
    tooManyAttempts: 'Слишком много попыток. Попробуйте через {{minutes}} мин.',
    crossSite: 'Запрос отклонён: откройте админку по её основному адресу.',
    serverUnavailable: 'Сервер сейчас не отвечает. Попробуйте ещё раз через минуту.',
    retry: 'Повторить',
    notFound: 'Такой страницы нет',
    forbidden: 'Нет доступа',
    forbiddenHint: 'Этот раздел доступен только администратору.',
    toHome: 'На главную',
  },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
/** The shape every language file must have. */
export type Messages = Widen<typeof ru>;
```

Замените содержимое `apps/admin/src/app.tsx` целиком на:

```tsx
import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { RequireRole } from './auth/require-role.js';
import { RequireSession } from './auth/require-session.js';
import { AppLayout } from './layout/app-layout.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { HomePage } from './pages/home-page.js';
import { LoginPage } from './pages/login-page.js';
import { ManagersPage } from './pages/managers-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
import { SettingsPage } from './pages/settings-page.js';
import { useCurrentManager } from './auth/session.js';
import { theme } from './theme.js';

/**
 * The password form inside the frame when chosen from the menu, alone when it is required. Once a
 * required change is done (the server says so), the manager goes home: decided from the data, so
 * it does not depend on which component is still on screen when the request finishes.
 */
function ChangePasswordRoute() {
  const me = useCurrentManager();
  const [arrivedForced] = useState(() => me.data?.mustChangePassword === true);
  if (me.data?.mustChangePassword) return <ChangePasswordPage />;
  if (arrivedForced) return <Navigate to="/" replace />;
  return <AppLayout />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequireSession allowPasswordChangeRequired>
            <ChangePasswordRoute />
          </RequireSession>
        }
      >
        <Route index element={<ChangePasswordPage />} />
      </Route>
      <Route
        element={
          <RequireSession>
            <AppLayout />
          </RequireSession>
        }
      >
        <Route index element={<HomePage />} />
        <Route
          path="managers"
          element={
            <RequireRole role="admin">
              <ManagersPage />
            </RequireRole>
          }
        />
        <Route
          path="settings"
          element={
            <RequireRole role="admin">
              <SettingsPage />
            </RequireRole>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export interface AppProps {
  i18n: i18n;
  queryClient: QueryClient;
  /** `test`: Mantine without transitions and portals, so tests see dialogs at once. */
  env?: 'default' | 'test';
}

/** Providers around the routes; the router itself comes from main.tsx (or a test). */
export function App({ i18n, queryClient, env = 'default' }: AppProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme} env={env}>
          <AppRoutes />
        </MantineProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
```

Замените содержимое `apps/admin/src/layout/app-layout.tsx` целиком на:

```tsx
import { Alert, AppShell, Badge, Burger, Button, Group, NavLink, Text, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterNavLink, Outlet } from 'react-router';
import { useCurrentManager, useLogout } from '../auth/session.js';

/** The frame of every signed-in page: name and sign-out on top, the menu on the left. */
export function AppLayout() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const logout = useLogout();
  const [opened, { toggle, close }] = useDisclosure();

  const onLogout = () => {
    logout.mutate();
  };

  const items = [
    { to: '/', label: t('layout.home'), end: true },
    ...(me.data?.role === 'admin'
      ? [
          { to: '/managers', label: t('layout.managers'), end: false },
          { to: '/settings', label: t('layout.settings'), end: false },
        ]
      : []),
    { to: '/change-password', label: t('layout.changePassword'), end: false },
  ];

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={t('layout.menu')}
            />
            <Title order={3}>{t('app.name')}</Title>
          </Group>
          <Group>
            {me.data && (
              <>
                <Text>{me.data.name}</Text>
                <Badge variant="light">{t(`roles.${me.data.role}`)}</Badge>
              </>
            )}
            <Button variant="default" onClick={onLogout} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs" aria-label={t('layout.menu')}>
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={RouterNavLink}
            to={item.to}
            end={item.end}
            label={item.label}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        {logout.isError && (
          <Alert color="red" role="alert" mb="md">
            {t('layout.logoutFailed')}
          </Alert>
        )}
        <Outlet />
      </AppShell.Main>
    </AppShell>
  );
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  73 passed (73)` и `Tests  1027 passed (1027)`.

- [ ] **Step 5: Прогнать все проверки и посмотреть размер сборки**

Run: `pnpm check`

Expected: код выхода 0. В выводе сборки админки — строка `dist/assets/index-….js` около 644 кБ (при проверке плана — 643,67 кБ; до задачи — 629,97 кБ) и нет предупреждения `Some chunks are larger than 1024 kB`: деление сборки не нужно (решение «Деление сборки»).

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): the «Настройки» section" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 7: Описание

Раздел README о настройках; пределы запросов к поставщикам и синхронизации — из настроек.

**Files:**
- Modify: `README.md` (весь файл: раздел «Настройки», пределы в разделах «Поставщики» и «Каталог поставщиков»)

**Interfaces:**
- Consumes: всё, что описывается (задачи 1–6).
- Produces: ничего нового в коде.

- [ ] **Step 1: Убедиться, что README — тот, на котором написан план**

Текст ниже — README из `main` 526bcff с изменениями этой задачи. Если README с тех пор правили, замена потеряла бы эти правки.

Run: `git diff --exit-code 526bcff -- README.md && echo "README как в 526bcff"`

Expected: `README как в 526bcff`. Иначе остановитесь и сообщите: изменения этой задачи нужно перенести на действующий README вручную.

- [ ] **Step 2: Описание**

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
- Обработчик, который бросает `TerminalJobError` (`apps/api/src/queue/terminal-job-error.ts`), проваливает задачу сразу, без оставшихся повторов, и отправляет её в `dead-letter` (`work()` с `perJobResults`).
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; в админке её покажет раздел «Ошибки» с первой части этапа 2; вернуть в работу — `redrive`). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут и сессии — истёкшие, старше 90 дней или деактивированных менеджеров.
- Задача `catalog.sync` обновляет каталог одного поставщика (раздел «Каталог поставщиков»); `catalog.sync-all` раз в сутки (22:00 UTC — 04:00 в Бишкеке) ставит её каждому включённому и настроенному поставщику.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Поставщики

- Записи поставщиков — в таблице `suppliers`; их создают миграции (`0005_suppliers_seed.sql`: `kompas` — Kompas, `crystalbay` — Crystal Bay), админка поставщиков не создаёт. Адреса и токена в базе нет: поставщик с номером `N` (колонка `env_index`) берёт их из переменных `SUPPLIER_<N>_BASE_URL` и `SUPPLIER_<N>_API_TOKEN`. Заданы обе — поставщик настроен; обе не заданы или пусты — не настроен, запросов к нему нет. Адрес — `https://` (`http://` только для `localhost`, `127.0.0.1`, `[::1]` — например `http://[::1]:8080`: токен идёт в строке запроса). Одна переменная без другой, адрес не https или с логином, строкой запроса, якорем, адрес, оканчивающийся на `/export/default.php` (его добавляет клиент: нужен адрес установки), токен с пробелом — процесс не стартует и называет переменную, не печатая значения; если в старом `.env` остался адрес с пустым токеном, закомментируйте адрес. Токен, в котором есть что-то кроме букв, цифр, `-`, `_` и `.`, пишите в одинарных кавычках (`SUPPLIER_1_API_TOKEN='a$b&c'`): `deploy.sh` исполняет `/opt/amin/.env` как bash, а Compose подставляет `$` в значениях. Токен с одинарной кавычкой `'` так не записать (Compose и bash читают её по-разному) — такой токен не поддерживается, попросите у поставщика другой. При `pnpm dev` с заданными переменными процессы держат настоящие токены в памяти. `SUPPLIER_<N>_XMLGATE_TOKEN` не читается: XML Gate не используется. На сервере переменные `SUPPLIER_1_*` и `SUPPLIER_2_*` из `/opt/amin/.env` получают web и worker (и их пробный запуск при выкладке), шаг миграций — нет.
- `SuppliersService` (в web и в worker): поставщики с состоянием (`configured` — переменные заданы, `enabled` — включён администратором), поиск по id и коду, адаптер настроенного поставщика (`adapterFor`; один на поставщика и процесс). Адаптер SAMO (`apps/api/src/suppliers/samo/`) умеет справочники: `listDepartures()` (`SearchTour_TOWNFROMS`), `listCountries(город)` (`SearchTour_STATES`), `listResorts`, `listMeals`, `listHotels` (город, страна; `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS` — SAMO отдаёт их только для пары город вылета и страна); название — русское `nameAlt`, если оно есть, иначе `name`; «ничего не найдено» (`no_results`) — пустой список; курорты, питание и отели приходят с числом пропущенных строк. Поиск и перепроверку добавит часть 4, описание отеля — часть, где впервые показывается карточка отеля.
- Запрос к поставщику — GET `{адрес}/export/default.php?samo_action=api&version=1.0&oauth_token=…&type=json&action=…`: таймаут (ожидание своей очереди входит в него), предел размера ответа и предел одновременных запросов к поставщику в процессе (остальные ждут по порядку) берутся из раздела «Настройки», группа «Поиск» (по умолчанию 15 с, 32 МиБ и два запроса); перенаправления не выполняются. Пределы транспорт спрашивает в начале каждого запроса (`SamoTransportOptions.limits`; `SuppliersService` отдаёт их из настроек), поэтому изменённая настройка действует на запросы, начатые не раньше чем через минуту после неё (раздел «Настройки»); чтение пределов в таймаут запроса не входит — оно ограничено таймаутами базы (до 25 с, и только до первого удачного чтения настроек или после минуты простоя процесса), а отмена вызывающим прерывает и его; меньший предел одновременных запросов не прерывает идущие, а ждущие запросы сохраняют очередь (`ConcurrencyLimit.setMax`). Ответ проверяется схемой: обязательны только используемые поля. Любой сбой, кроме отмены вызывающим (тогда вызов отклоняется причиной его сигнала), — `SupplierError` с кодом из общего набора спецификации (`auth`, `timeout`, `bad_request`, `narrow_range`, `no_results`, `unavailable`, `unknown`), номером ошибки SAMO и HTTP-статусом, если они есть, и коротким пояснением без токена; адреса запроса, тела ответа и исходной ошибки в нём нет. В журнале — одна строка на запрос (`supplier request` уровнем debug, `supplier request failed` уровнем warn, `supplier request cancelled` уровнем debug, когда вызывающий отменил запрос): поставщик, метод, имена параметров (без значений), время и исход.
- Тесты запросов ходят к тестовому серверу SAMO (`apps/api/test/support/fake-samo-server.ts`): он отвечает образцами из `apps/api/test/fixtures/samo/` (производными от примеров документации; часть 7 заменит их обезличенными живыми ответами) или ответом, который задал тест. Живые API поставщиков тесты не вызывают.

## Каталог поставщиков

- У каждого поставщика свой каталог: `supplier_departures` (города вылета), `supplier_countries`, `supplier_routes` (какие страны продаются из какого города), `supplier_resorts`, `supplier_meals` (группы питания — их id принимает фильтр поиска), `supplier_hotels` (курорт, категория как у поставщика и её id, группы категорий для фильтра звёзд, координаты). Ключ строки — поставщик и id у поставщика (`external_id`). `name` — русское название, если поставщик его даёт, `latin_name` — латинское. Строки не удаляются: то, чего поставщик больше не отдаёт, получает `active = false` после первой полной синхронизации без него и включается обратно, если появится снова.
- Синхронизация (`CatalogSync`, worker): города вылета → страны каждого города → по каждой стране курорты, питание и отели всех городов, откуда она продаётся. Одновременно — не больше запросов к поставщику, чем разрешает настройка «Одновременных запросов к поставщику» (по умолчанию два; читается в начале синхронизации); в памяти — ответы одной страны (одинаковые курорты и отели разных городов пишутся один раз); запись — пачками по 1000 строк, меняются только строки, данные которых изменились (повтор неизменного каталога ничего не пишет). Неактивными строки становятся только в конце полностью успешной синхронизации; сбой посередине оставляет прежний каталог рабочим. Слишком резкое сокращение откладывается на одну синхронизацию: если страна, которую поставщик ещё продаёт, теряет больше чем max(20, 30 % активных) своих курортов или отелей, они остаются активными; если город вылета, который поставщик ещё отдаёт, теряет больше половины своих маршрутов (например, пустой ответ `SearchTour_STATES` для одного города), маршруты остаются активными, а с ними и страны, которые продаются только из этого города, с их курортами и отелями (активный маршрут никогда не ведёт в неактивную страну); если городов вылета или стран стало меньше половины прежнего или группы питания пропали совсем, активным остаётся весь каталог (частичная потеря питания принимается сразу: групп мало). Следующая синхронизация, увидевшая то же самое, принимает это как настоящее. Синхронизация, удержавшая весь каталог, всё равно записывает, какие города и страны сами потеряли слишком много: следующая принимает только их, а резкое сокращение другого города или страны, впервые замеченное ею, удерживает один раз. Ответ без единого города вылета считается сбоем (повторяется): каталог не стирается. Города вылета и страны читаются строго (плохая строка — сбой); курорты, питание и отели — построчно: строка без нужного поля пропускается и считается (в журнале — `catalog rows skipped` с путями полей, без значений), больше 1 % строк ответа (не меньше одной, не больше 50) — сбой `unknown`. Неверный формат необязательного поля (категория, координаты, группы категорий) читается как отсутствие поля. Отель или курорт, который поставщик показывает под двумя странами, остаётся под первой.
- Состояние — в `suppliers`: `last_sync_at` (время последней успешной), `last_sync_attempt_at`, `last_sync_outcome` (`ok`, код ошибки поставщика, `internal` — сбой у нас, `interrupted` — задачу остановили), `last_sync_error` (короткий текст без токена и адреса; при `ok` — что удержано от отключения), `last_sync_counts` (сколько чего увидела последняя успешная, сколько строк пропущено и что удержано). Колонки синхронизации не двигают `updated_at` поставщика: он меняется только от его собственных полей.
- Очередь: одна задача на поставщика в очереди или в работе (`exclusive` с id поставщика как `singletonKey`); повторная просьба, пока она есть, получает `null` от `CatalogJobs.requestSync(id)` — этот метод вызовет кнопка раздела «Поставщики» (часть 5). Задача живёт до трёх часов (`expireInSeconds`) и подтверждает работу каждые 30 с (`heartbeatSeconds: 60`): задачу убитого worker супервизор проваливает через минуту-две без пульса, и она уходит в обычный повтор (через 5–10 минут) вместо того, чтобы держать поставщика часами; до повтора место поставщика в очереди занято. `timeout`, `unavailable`, проходящие сбои у нас (`internal`: база перезапускается, соединение потеряно или не дождалось ответа) и пустой список городов повторяются (три раза, через 5–10, 10–20, 20–40 минут); `auth`, `bad_request`, `unknown`, `narrow_range`, `no_results` и устойчивые сбои у нас (`internal`: ошибка PostgreSQL классов SQLSTATE 21, 22, 23, 42 — нарушение ограничения, неверные данные, схема — где угодно в цепочке `cause`, или `TypeError` в нашем коде) — нет: задача сразу уходит в `dead-letter` (строка `job failed` уровнем error с `terminal: true`), ошибка записана у поставщика, вернуть задачу после исправления — `redrive`. Поставщик с токеном, но без разрешённого IP, даёт раз в сутки одну задачу в `dead-letter` (`auth`, строка `job failed` уровня error); до разрешения IP его можно выключить (`enabled = false`). Справочник отелей страны ждёт ответа до 60 с, остальные запросы — сколько разрешает настройка «Время на запрос к поставщику» (по умолчанию 15 с). Выключенный администратором поставщик по расписанию не обновляется, по просьбе — да; ненастроенный пропускается.

## Настройки

- Каждая настройка описана в коде, в `packages/contracts/src/settings.ts` (`SETTINGS`): ключ `<группа>.<имя>`, группа, схема zod с допустимым диапазоном, значение по умолчанию и вид поля для админки (`input`: целое число с единицей или курсы валют). Описание общее для backend и админки: значение проверяется одной и той же схемой в форме и на сервере. Подписи и пояснения — в `apps/admin/src/i18n/ru.ts` (`settings.items`, названия групп — `settings.groups`). Новая настройка — запись в `SETTINGS` (новая группа — ещё и в `SETTING_GROUPS`) и её строки в `ru.ts`; тест админки проверяет, что они есть у каждой.
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три уже действуют (раздел «Поставщики»), остальные прочитают поиск (часть 4) и AI (этап 4). Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Остальные группы спецификации (AI, WhatsApp и другие) добавят их этапы.
- В базе — только изменённые значения: `settings` (`key`, `value` jsonb, `updated_by`, `updated_at`) и журнал `settings_history` (`old_value` и `new_value`, NULL — сохранённого значения не было или оно удалено, то есть действует значение по умолчанию; `manager_id`, `created_at`). Изменение — одна короткая транзакция: запись значения и строки журнала вместе, под той же блокировкой, что и действия раздела «Менеджеры»; под ней администратор проверяется заново, а изменения настроек записываются по одному, поэтому старое значение каждой строки журнала — ровно то, что сохранило изменение перед ней. Изменение, после которого действующее значение то же (то же значение ещё раз, значение по умолчанию, когда ничего не сохранено, сброс несохранённого), ничего не пишет.
- Чтение — `SettingsService.get(ключ)` (`apps/api/src/settings/`, в web и в worker, один на процесс): сохранённое значение или значение по умолчанию. Процесс читает таблицу целиком не чаще раза в 30 с (`SETTINGS_CACHE_MS`). Когда 30 с прошли, вызов сразу получает прочитанное раньше, а новое чтение идёт в фоне — пока прочитанному меньше 60 с; до первого удачного чтения и после более долгого простоя вызовы ждут чтения (все — одного и того же). Поэтому изменение из админки действует во всех процессах на вызовы, сделанные не раньше чем через минуту после него. Сохранённое значение, которое больше не проходит схему (код изменился), заменяется значением по умолчанию, и в журнале один раз появляется `stored setting ignored: …` с ключом и кодом проблемы; ключ, которого код не знает, не читается. Если база не ответила, остаются прежние значения (до первого чтения — значения по умолчанию), в журнале — `settings could not be read; …`, следующая попытка — через 30 с.
- API — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии, как у остальных маршрутов: `GET /api/settings` (каждая настройка: `key`, `group`, `value` — действующее, `default`, `overridden`, `storedValueIgnored`, `input`, `updatedAt`, `updatedBy` — имя администратора), `PUT /api/settings/:key` (`{ value }` → настройка и `changed`; значение вне схемы — 400 `VALIDATION_FAILED` с путями внутри `value`), `DELETE /api/settings/:key` (сброс к значению по умолчанию), `GET /api/settings/history?before=…&limit=…` (новые сначала, по 50, не больше 200; `nextBefore` — для следующей страницы; имя администратора). Неизвестный ключ — 404 `SETTING_NOT_FOUND`. В журнал пишутся `setting changed` (действие, ключ, `actorId`) и `setting change refused`; значения — в `settings_history`.
- В админке — раздел «Настройки» (пункт меню только у `admin`): настройки по группам с действующим значением, значением по умолчанию, кем и когда изменены; «Изменить» открывает форму с проверкой по схеме, «Сбросить» возвращает значение по умолчанию; ниже — журнал изменений с подгрузкой старых записей. Сборка админки остаётся одним файлом: раздел небольшой, деление сборки — в части 5.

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
- **`deploy.sh`**: одна выкладка за раз (вторая получает код 75); обрыв SSH её не прерывает (журнал — `/opt/amin/deploy.log`); принимает новые файлы, сохранив прежние в `previous/`; проверяет Caddyfile; скачивает недостающие образы (заданный по хешу — именно по хешу); сохраняет копию базы в `backups/` (7 последних, `pg_dump --format=custom`; отказ, если на диске нет места на две); применяет миграции; запускает новые web и worker рядом с работающими в тех же условиях, что и стек (файловая система только для чтения, без привилегий Linux, с `AMIN_RELEASE_CHECK=1`), и ждёт, пока оба станут здоровыми — сломанный релиз отклоняется на этом шаге (остановившийся — сразу), его файлы возвращаются прежними, работающий релиз не затронут; переключает web и worker и, если они не стали здоровыми, возвращает прежний образ и файлы; записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря); пересоздаёт Caddy, если изменились его образ или Caddyfile. Пробный worker с `AMIN_RELEASE_CHECK=1` запускает очередь и регистрирует свой экземпляр (`amin-worker-release-check`), но задач не берёт, расписаний не пишет и задач по ним не создаёт (строка журнала `release check: no jobs taken and no schedules written`): работу во время проверки делает работающий релиз. Ручной откат (`deploy.sh` с образом релиза до части 2 этапа 2): его пробный worker о флаге не знает и во время проверки работает как обычный — берёт задачи и пишет свои расписания. Сервис `db` выкладка не пересоздаёт: его изменения применяются вручную (`docker compose up -d db` в окно обслуживания).
- **Миграции только добавляют**: новая колонка, таблица, индекс. Удаление или переименование — в два релиза (сначала код перестаёт пользоваться старым, затем отдельный релиз его удаляет): так прежний релиз работает на новой схеме, и отклонённый или откатанный релиз не требует отката базы. Миграция остаётся транзакционной (раздел «База данных»). Если выкладка отклонена на шаге миграций, причина — в выводе `migrate` в `deploy.log` (чаще всего — случай с отметкой времени журнала из раздела «База данных»); база при этом не изменена.
- **Вручную**: оператор входит на сервер как root и выполняет команды в `/opt/amin` от пользователя `deploy` (`cd /opt/amin && sudo -u deploy …`), иначе в `backups/` и `previous/` остаются файлы root. Журналы — `sudo -u deploy docker compose logs -f web worker`; первый администратор — `sudo -u deploy docker compose run --rm --no-deps migrate node dist/create-admin.js --email <почта> --name "<имя>"`; откат на прежний образ — `sudo -u deploy ./deploy.sh <образ>`, где прежний образ — второй в `docker image ls ghcr.io/kubatbek-a/amintravel` или образ из предпоследней строки `done:` в `deploy.log` (на сервере хранятся только текущий и прежний образы; к более старой версии — `git revert` в `main`, и новый коммит выкладывается обычным порядком, или вход в реестр с токеном только на чтение пакетов и `./deploy.sh <образ>`); журнал выкладок — `deploy.log` (последние 5000 строк). Код выхода 3 — новая версия работает, но Caddy не поднялся с новой конфигурацией (причина — в журнале): вернуть прежнюю — `sudo -u deploy cp previous/caddy_Caddyfile caddy/Caddyfile`, вписать в `.env` прежний `CADDY_IMAGE` и выполнить `sudo -u deploy docker compose up -d --no-deps caddy`. Восстановление копии базы: сначала сохранить текущую базу (`sudo -u deploy sh -c 'docker compose exec -T db pg_dump -U amin -d amin --format=custom > backups/before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump'`) — иначе всё, что изменилось после копии, пропадёт без возврата; затем `sudo -u deploy docker compose stop web worker`, база пересоздаётся пустой (`sudo -u deploy docker compose exec -T db psql -U amin -d postgres -c 'DROP DATABASE amin WITH (FORCE)' -c 'CREATE DATABASE amin'`) и копия загружается в неё (`sudo -u deploy sh -c 'docker compose exec -T db pg_restore -U amin -d amin --exit-on-error < backups/<файл>.dump'`); затем миграции работающего образа — `sudo -u deploy docker compose run --rm --no-deps migrate` (копия снята до миграций той выкладки, что работает сейчас: без этого шага её код работал бы на прежней схеме и без её очередей), и только потом `sudo -u deploy docker compose start web worker`. Восстановление поверх существующей базы (`--clean`) не годится — оно спотыкается о секционированные таблицы pg-boss. Копии в `backups/` лежат на том же диске, что и база, — это защита от неудачной выкладки, а не резервное копирование (ежедневные копии во внешнее хранилище — этап 2).
- **Локальная проверка стека** без сервера: `docker build -t amin:local .`, `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy`, затем `docker compose -p amin-local --env-file <файл> -f deploy/compose.yaml up -d --wait` с файлом окружения `DOMAIN=localhost`, `POSTGRES_PASSWORD=<буквы и цифры>`, `APP_IMAGE=amin:local`, `CADDY_IMAGE=amin-caddy:local`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`: админка открывается на https://localhost:8443 с тестовым сертификатом Caddy (для `pnpm e2e` — `E2E_IGNORE_HTTPS_ERRORS=1`). Имя проекта `amin-local`, чтобы не задеть базу разработки (проект `amin`). Проверять собранную админку локально — в Chrome: Safari по директиве CSP `upgrade-insecure-requests` переводит загрузки с `http://localhost` на HTTPS.

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

- [ ] **Step 3: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  73 passed (73)` и `Tests  1027 passed (1027)`.

- [ ] **Step 4: Коммит**

```bash
git add README.md
git commit -m "docs: settings in the README" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
