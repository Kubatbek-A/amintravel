# Этап 2, часть 6. Ошибки — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Администратор видит в разделе «Ошибки» сбои запросов к поставщикам и задачи очереди, которые не выполнились и после повторов (очередь `dead-letter`). Каждый неудачный запрос к поставщику записывается в таблицу `supplier_errors` (поставщик, метод, код ошибки, номер ошибки SAMO, HTTP-статус, короткое пояснение без токена, длительность, время) так, что запрос этого не ждёт и не может из-за этого упасть: запись идёт пачками в фоне, недоступная база не ломает запросы к поставщикам и не засыпает журнал; записи старше 30 дней удаляет задача очистки. Задачи `dead-letter` видны с очередью, ошибкой, временем и сводкой данных без персональных данных; задачу можно перезапустить (`redrive`, повтор безопасен) или удалить — после подтверждения, с записью в журнал. Раздел — две вкладки, тексты на русском, коды ошибок объяснены простыми словами, страница грузится по требованию. Живые API поставщиков не вызываются.

**Architecture:** В `@amin/contracts` — `error-log.ts`: коды, которые пишет журнал (`LOGGED_SUPPLIER_ERROR_CODES` — все, кроме `no_results`), курсор страниц (время в микросекундах и id), запросы и ответы пяти маршрутов. В базе — `supplier_errors` (миграция `0011_supplier_errors`, только от drizzle-kit) с индексами для списка (новые первыми; по поставщику; по коду) и очистки. В `apps/api/src/suppliers/`: `supplier-error-store.ts` (запись пачки одним запросом, страница, сводка по поставщикам), `supplier-error-log.ts` (`SupplierErrorLog`: очередь в памяти, запись пачками по одной за раз, предел ожидающих, предупреждение не чаще раза в минуту, дозапись при остановке), `supplier-error-retention.ts` (очистка, вызывается из `CleanupService`); транспорт SAMO сообщает о каждом неудачном вызове (`SamoTransportOptions.onFailure`), `SuppliersService` передаёт это журналу. `apps/api/src/db/time-cursor.ts` — курсор «время + id». `apps/api/src/queue/dead-letter-jobs.ts` (`DeadLetterJobs`: страница из таблицы pg-boss, сводка по очередям, `redrive` и удаление). `apps/api/src/error-log/` — `ErrorLogController` (`/api/errors/…`) и `ErrorLogModule` (только web). В админке — `apps/admin/src/error-log/` (клиент API, запросы, тексты, две вкладки), страница `pages/errors-page.tsx`, ленивый маршрут `/errors` и пункт меню.

**Tech Stack:** то же, что в этапе 1 и частях 1–4 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, React 19 и Mantine 9, TanStack Query 5, Vitest 5). Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 9 «Админка» (раздел «Ошибки»: сбои доставки сообщений, инструментов и поставщиков; `GET /errors`; роли), 10 (задачи очереди, идемпотентность), 11 (сбои; `auth` — поставщик помечается неработающим), 12 (токены вырезаются из журналов; персональные данные). Общий план этапа: `docs/superpowers/plans/2026-10-07-stage-2/README.md` — раздел 1 («сбои задач очереди и запросов к поставщикам видны в разделе «Ошибки»»), 3 (админка: страницы грузятся по требованию), 4 (часть 6), 5 (задачи в `dead-letter` — с `sourceName`, `sourceOutput` и `redrive`), 7 (у журнала ошибок поставщиков есть срок хранения и очистка), 9 (переносы частей 1–3). Этап 1, части 4 и 6: очередь `dead-letter` хранит задачи год (`DEAD_LETTER_RETENTION_SECONDS`), `TerminalJobError`.

**Откуда взят код плана.** План написан без черновой сборки (общий план этапа, «Изменение порядка»): код набран в копии, после каждой задачи проверены `tsc` (корень и все пакеты), ESLint и Prettier; SQL миграции — вывод drizzle-kit. Буквальный прогон и построчная проверка нашли три блокирующих расхождения и пять важных и мелких замечаний; после волны исправлений план перебазирован на `main` 5bd92ab (влиты части 4, 5 и исправление zod после части 5; см. «Перенос на 5bd92ab» ниже) и применён буквально к чистой копии `main` задача за задачей (`apply-step.mjs`, команды — как написаны, на базе прогона): строки `Tests`, `Test Files` и сообщения шагов «падают» ниже — из этого прогона, после каждой задачи `pnpm check` завершался с кодом 0. Основа — `main` 5bd92ab (до части — `Tests  1445 passed (1445)` и `Test Files  98 passed (98)`, последняя миграция `0010_search`; шаг 1 задачи 1 проверяет, что заменяемые целиком файлы — те же). Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему.

**Перенос на 5bd92ab.** Каждый файл, который план заменяет целиком, взят из 5bd92ab (правки частей 4 и 5 сохранены), и в него внесены только изменения части 6. По сравнению с планом, написанным на дереве части 4:
- журнал не узнаёт о `timeout` с пометкой `busy` (исправление части 4 в `main`, eeba4d7): `SamoTransport` сообщает о сбое, если вызов ушёл к поставщику и `!failure.busy` — вместо временного флага `sent`; новый тест `tells nothing of a call sent after a wait for its turn that then ran out of time`;
- страница «Ошибки» подключена через `lazySection` и `SectionBoundary` части 5 (`layout/section-boundary.tsx`): своей `LazyPage`, её теста и строк `errors.pageLoadFailed`/`errors.reload` больше нет;
- исправление нестабильного теста `settings-api.int-spec.ts` убрано: часть 5 уже ждёт только блокировку доступа;
- миграция — `0011_supplier_errors` (у части 5 миграций нет; `db:generate` выполнен заново: SQL тот же, снимок — от схемы `main`);
- задачи README нет: README меняет последняя задача кода (Task 7).
- исправление zod после части 5 (b7cad86: `zod` в админке и контрактах подключается через `zod-setup.ts` плагином Vite, подпути `zod/*` ломают сборку, после сборки — `check-no-eval.ts`) файлов плана не касается; код части 6 импортирует только `zod`, без подпутей.

**Решения части 6** (спецификация и общий план их не задают; выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | семь задач: контракты; таблица и хранилище; запись сбоев; очистка; задачи `dead-letter`; HTTP; раздел админки вместе с README | — |
| Что пишется | каждый неудачный вызов транспорта SAMO, который ушёл к поставщику, кроме `no_results` (пустой ответ — не сбой); не пишутся вызов, отменённый вызывающим, вызов, который не ушёл к поставщику, и `timeout` с пометкой `busy` (`SupplierError.busy`, исправление части 4: время вышло в нашей очереди за свободным местом, в том числе у вызова, отправленного после ожидания, — это не сбой поставщика). Кроме того, пишется сбой, который адаптер поднимает сам после удачного запроса: ответ, строки которого он не может прочитать (`unknown`, «… rows unreadable»), — так видно, что поставщик изменил формат; `SuppliersService` оборачивает адаптер и записывает такой `SupplierError`, если транспорт его ещё не видел (`markHandled`/`wasHandled`). `bad_request`, который адаптер поднимает до запроса (неверный id), — отказ нашего ввода, не пишется. `narrow_range` пишется: по нему видно, где поставщику тесно. Пишутся вызовы и web (поиск, перепроверка), и worker (синхронизация каталога). Таблица — `supplier_errors`, а не `supplier_requests` спецификации: та — след каждого запроса инструментов AI (`tool_call_id`, параметры, образец ответа) и появится на этапах 3–4 | `supplier-error-log.ts`, `samo-transport.ts`, `suppliers.service.ts` |
| Поля | поставщик (ссылка, `ON DELETE CASCADE` — поставщики не удаляются, тестовые уносят свои строки), метод, код, номер ошибки SAMO, HTTP-статус, `detail` — пояснение самого транспорта (`SupplierError.detail`: уже без токена, обрезано до 200 символов; тела ответа и параметров запроса там нет), длительность (с ожиданием очереди к поставщику), время сбоя (`occurred_at`, ставит процесс; строка пишется до секунды позже). `updated_at` нет — строки не меняются | `schema.ts`, `0011_supplier_errors.sql` |
| Запись | `record()` только кладёт сбой в память и возвращается; пачка (до 200 строк) пишется одним `INSERT … SELECT FROM jsonb_to_recordset` через секунду после первого сбоя или сразу, когда пачка полна; одна запись за раз. Управляющие символы метода и пояснения заменяются пробелами (`\u0000` `jsonb` не принимает — одна строка уронила бы пачку). Строка поставщика, которого уже нет, пропускается (не роняет пачку). Ждут записи не больше 2 000 сбоев (около мегабайта); остальные не записываются. Пачка, которую база не приняла, отбрасывается (без повторов: следующая — через секунду). О незаписанном — строка `supplier failures not recorded` (warn, `lost`, `err`) не чаще раза в минуту и при остановке; строка `supplier request failed` каждого сбоя остаётся. При остановке ожидающее дописывается (до 5 с) в `onApplicationShutdown`: HTTP уже ответил на всё, пул базы (глобальный модуль) закрывается после; недописанное и пришедшее после остановки (worker дорабатывает задачу, пока очередь останавливается, до 15 с) считается в `lost`. Слушатель, который бросает, не меняет исход вызова | `supplier-error-log.ts`, `samo-transport.ts` |
| Хранение | 30 дней; `cleanup.run` (раз в 15 минут) удаляет старые пачками по 5 000 строк, самые старые первыми, не больше 20 пачек за запуск | `supplier-error-retention.ts` |
| Индексы | `(occurred_at, id)` — список и очистка; `(supplier_id, occurred_at, id)` — список поставщика и его число за сутки; `(code, occurred_at, id)` — список кода. Фильтр «поставщик и код» идёт по индексу поставщика | `schema.ts` |
| Страницы | новые первыми, по 50 (до 200), курсор `before` — `<микросекунды с 1970>_<id>` последней строки (`nextBefore`): время до микросекунды, как в PostgreSQL (`Date` округлил бы до миллисекунды), и само время в курсоре — удалённая между страницами строка (перезапущенная задача) не обрывает листание. Один вид курсора для обоих списков | `time-cursor.ts`, `error-log.ts` |
| Сводка | `GET /api/errors/summary`: по каждому поставщику (по номеру окружения) — сбоев за 24 часа без `narrow_range` (диапазон поиск сужает сам, это не повод действовать; в списке он есть и может быть последним) и последний сбой (код, метод, пояснение, время), задачи `dead-letter` всего и по очередям. Раздел «Поставщики» части 5 показывает исход синхронизации каталога, а не сбои запросов; если ему понадобится последний сбой запросов — он есть в `SupplierErrorStore.summary` (`SuppliersModule` его экспортирует). В подзапросе последнего сбоя столбец внешней таблицы назван полностью (`"suppliers".id`): внутри сырого SQL drizzle пишет столбец без таблицы, и голый `"id"` был бы `e.id` | `supplier-error-store.ts` |
| Задачи `dead-letter` | читаются прямо из `pgboss.job` (у pg-boss нет постраничного списка; `findJobs` отдаёт всё): очередь откуда (`source_name`), время попадания (`created_on`), первая постановка, попыток (`source_retry_count + 1`), ошибка последней попытки — `name` и `message` (до 1 000 символов) из `source_output` в любом виде pg-boss (`{name, message}`, `{value: {message}}`, `{value: '…'}`), стек не читается; срок (`keep_until`) | `dead-letter-jobs.ts` |
| Данные задачи | только ключи верхнего уровня (первые 10 по алфавиту, остальные — числом) и значения, которые являются id (UUID); id поставщика показывается названием. Остальные значения (телефон, текст сообщения — с этапа 3) из базы не читаются вовсе | `dead-letter-jobs.ts` |
| Перезапуск | `boss.redrive('dead-letter', { ids: [id] })`: задача встаёт в свою очередь новой задачей с настройками очереди; повторный вызов ничего не находит — `gone` (повтор кнопки безопасен). Ничего не перемещено: задача читается ещё раз `FOR UPDATE` (pg-boss пропускает задачу, которую держит другой перезапуск, `SKIP LOCKED`; так ответ ждёт его конца) — нет её: `gone`, есть: `conflict`. `conflict` — очередь уже держит задачу, которая может быть одна (`catalog.sync` поставщика, политика `exclusive`): pg-boss её не создаёт и помечает задачу `dead-letter` проваленной (`redrive_conflict`), в списке — пометка; следующий перезапуск сначала возвращает её в ожидание (`boss.retry`), потом снова `redrive`. Очереди нет — `unroutable`. Такую проваленную задачу pg-boss удаляет через 7 дней (`deleteAfterSeconds` очереди) — это сказано на пометке; нетронутую — через год | `dead-letter-jobs.ts` |
| Удаление | `DELETE … WHERE name = 'dead-letter' AND id = …`: только задачи этой очереди; повтор — `deleted: false` | `dead-letter-jobs.ts` |
| Журнал действий | `dead-letter job redriven` (в `finally`: и при исключении pg-boss — исход `failed`) и `dead-letter job deleted` (info): id задачи, очередь, исход, id администратора | `dead-letter-jobs.ts` |
| API | `@Roles('admin')`, проверки `Origin` и сессии общие. `GET /api/errors/summary`, `GET /api/errors/suppliers?supplierId=&code=&before=&limit=`, `GET /api/errors/jobs?source=&before=&limit=`, `POST /api/errors/jobs/:id/redrive` → 200 `{ outcome }`, `DELETE /api/errors/jobs/:id` → 200 `{ deleted }`. Неверный запрос или id не UUID — 400. Блокировки доступа (как у «Менеджеров» и «Настроек») нет: эти действия не пишут в наши таблицы, а роль проверяется на каждом запросе | `error-log.controller.ts` |
| Раздел админки | пункт меню «Ошибки» только у `admin`; вкладки «Поставщики» (карточки поставщиков, фильтры «Поставщик» и «Что случилось», таблица, «Показать ещё») и «Задачи» (фильтр «Очередь», таблица, «Перезапустить» и «Удалить» с подтверждением, итог действия); у вкладок — числа (сбоев за сутки, задач). Вкладка загружает свой список, когда открыта (`keepMounted={false}`). Страница — `lazySection` части 5 (`layout/section-boundary.tsx`), как остальные разделы: индикатор `AppLayout`, пока код грузится, и `SectionBoundary` — если файл страницы не загрузился (после выкладки старого файла на сервере нет), «Админка обновилась — обновите страницу.» вместо белого экрана. Отдельный файл сборки (около 17 кБ), основной не растёт | `pages/errors-page.tsx`, `app.tsx` |
| Тексты | блок `errorLog` в `ru.ts` (после `home`). Коды ошибок поставщика — `errorLog.codes.<код>.label` и `.hint` для всех семи кодов (`no_results` тоже). Короткие тексты тех же кодов части 5 (`suppliers.outcomes` — исход синхронизации, `search.errorKinds` — поиск) не меняются: у них другой смысл и длина; слить их — перенос. Очереди — по тому, что делают их задачи; незнакомая очередь — своим именем | `ru.ts`, `error-log-text.ts` |
| Этапы 3–4 | сбои доставки сообщений (`messages.status = failed`) и инструментов AI (`tool_calls`) — свои списки и вкладки рядом (`/api/errors/deliveries`, `/api/errors/tools`), их число — в сводке | — |
| Переносы в следующие части | Тексты кодов поставщика в трёх местах (`errorLog.codes`, `suppliers.outcomes`, `search.errorKinds`): свести к одному источнику, если они начнут расходиться; последний сбой запросов в разделе «Поставщики» — из `SupplierErrorStore.summary()`, если понадобится. Этапы 3–4: ошибки задач доставки не должны нести персональных данных (телефон, текст) — список показывает `message` задачи как есть, до 1 000 символов; если понадобится, скрывать длинные цифры. Часть 7: сколько сбоев даёт живой поставщик (размер пачки и предел ожидающих). Этап 6: оповещение при `auth` от поставщика (спецификация, раздел 13) — по этой же таблице | — |

**Сколько тестов проходит после каждой задачи.** До части — `Tests  1445 passed (1445)` и `Test Files  98 passed (98)` (`main` 5bd92ab). Числа — из прогона перебазированного плана:

| После задачи | Тестов больше на | Файлов тестов больше на | `Tests` и `Test Files` |
| --- | --- | --- | --- |
| 1 | 16 | 1 | 1461 и 99 |
| 2 | 7 | 1 | 1468 и 100 |
| 3 | 19 | 3 | 1487 и 103 |
| 4 | 4 | 1 | 1491 и 104 |
| 5 | 9 | 1 | 1500 и 105 |
| 6 | 22 | 1 | 1522 и 106 |
| 7 | 16 | 2 | 1538 и 108 |

**Часть готова, когда** все семь задач закоммичены и `pnpm check` из корня завершается с кодом 0.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1) и частей 1–4 этапа 2 действуют полностью. К ним добавляются:

1. **Журнал сбоев не трогает запрос.** Ни ожидания базы, ни исключения журнала в пути запроса к поставщику: `record()` синхронный и не бросает, слушатель транспорта обёрнут в `try/catch`.
2. **Ни токена, ни запроса, ни тела ответа** в `supplier_errors` и в ответах API — только то, что уже есть в `SupplierError` (пояснение прошло `sanitizeDetail` с токеном).
3. **Данные задач — только ключи и id.** Остальные значения данных задачи не читаются из базы; стек ошибки не читается.
4. **Каждое чтение ограничено:** страница — `LIMIT` (до 200), сводка — по строке на поставщика, очистка — пачками. Списки сбоев идут по индексу; список `dead-letter` — по первичному ключу pg-boss `(name, id)` с сортировкой всех задач очереди по времени: подходящего индекса у pg-boss нет, а задач в `dead-letter` за год — десятки или сотни, не больше.
5. **Тесты не оставляют данных в общей базе прогона:** свои поставщики (`test-…`, номер окружения 9 и 8) удаляются вместе со своими сбоями, свои очереди (`test.…-<runId>`) и их задачи в `dead-letter` — в конце файла; строки Kompas — только те, что файл создал (по времени начала). Токены — только `fake-…`, живые API и `.env` не трогаются.
6. **Миграции только добавляют. Новых зависимостей нет.**

## Review Focus

1. **Запрос к поставщику не ждёт журнала и не падает из-за него.** Тесты: Task 3 (`writes a failure a moment later, not while the request fails`, `never fails a request when the database is down, and warns once a minute at most`, `fails the call as before when the listener throws`, `tells nothing of a call that ran out of time waiting for its turn`, `tells nothing of a call sent after a wait for its turn that then ran out of time`, `records an answer the adapter cannot read, though the request itself succeeded`, `writes the failures still waiting when the application stops`).
2. **Ничего лишнего в журнале и в списке задач.** Тесты: Task 3 (`tells what the error says, without the token`), Task 5 (`shows of the data only its keys and the values that are ids`, без стека в `lists the jobs that failed for good …`).
3. **Перезапуск безопасен.** Тесты: Task 5 (`sends a job back to its queue as a new job, once`, `leaves a job its queue may hold only once while it holds one, and sends it later`, `leaves a job whose queue no longer exists`), Task 6 (`POST /api/errors/jobs/:id/redrive …`).
4. **Доступ.** Тесты: Task 6 (`access`), Task 7 (`is neither in the menu nor open to a manager without the admin role`).
5. **Ленивая страница не роняет админку.** Страница подключена `lazySection` части 5; её `SectionBoundary` проверяют тесты части 5 (`section-boundary.spec.tsx`).
6. **Рост таблицы ограничен.** Тесты: Task 4.

---

### Task 1: Журнал ошибок в контрактах

Коды, которые пишет журнал, курсор страниц, запросы и ответы раздела «Ошибки».

**Files:**
- Create: `packages/contracts/src/error-log.ts`
- Test: `packages/contracts/src/error-log.spec.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл: экспорт `error-log.js`)

**Interfaces:**
- Consumes (часть 4): `SupplierErrorKind`, `SUPPLIER_ERROR_KINDS`.
- Produces: `ERROR_LOG_PAGE_SIZE` (50), `ERROR_LOG_MAX_PAGE_SIZE` (200), `LOGGED_SUPPLIER_ERROR_CODES`, `LoggedSupplierErrorCode`, `ErrorLogCursorSchema`; `SupplierErrorsQuerySchema`, `SupplierErrorEntrySchema`, `SupplierErrorsResponseSchema`, `SupplierErrorSummarySchema`; `DeadLetterSourceSchema`, `ErrorLogSummarySchema`; `DeadLetterJobsQuerySchema`, `DEAD_LETTER_MAX_FIELDS` (10), `JobDataFieldSchema`, `DeadLetterJobSchema`, `DeadLetterJobsResponseSchema`; `REDRIVE_OUTCOMES`, `RedriveOutcome`, `RedriveResponseSchema`, `DeleteDeadLetterJobResponseSchema`; типы всех схем.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` 5bd92ab: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
7cf8868eab14199ea15a07459242585edb865971 packages/contracts/src/index.ts
bcc7256c9da241cc895ddcc0b64ac24fe922f1d6 apps/api/src/db/schema.ts
cd0eb7506e40c686bb086581832f710ebc72b00b apps/api/test/migrate.int-spec.ts
bc8320a4d7fa2c976ab67accb56f09ec67b7762e apps/api/test/schema.int-spec.ts
20f19fc2944faea951ff5053440e8f1edc8140e6 apps/api/test/database.int-spec.ts
200535d0d1b62258825b4a83062f01427d3fb257 apps/api/test/catalog-tables.int-spec.ts
f5f2aab21eedee859e26be93e28c0702942e29d2 apps/api/src/suppliers/samo/samo-transport.ts
625a23f67f70625a02d27b5de208464d29ef1349 apps/api/src/suppliers/suppliers.service.ts
1b32930348ca9f99bb536e1038c78a27b2aaee28 apps/api/src/suppliers/suppliers.module.ts
76f4d3bd405b6022c9d23e7f48cf59efe11ddf02 apps/api/src/worker/cleanup.service.ts
6e418144740ccb799b5b3944511b6bd8e563d60f apps/api/src/web.module.ts
101af9dbc3b94a8a47f4851f3e88cb335387a105 apps/admin/src/i18n/ru.ts
efa84a13f86954866611a0f8888233d27523a642 apps/admin/src/layout/app-layout.tsx
0e7eef4bad751e5db561a0c7eacc0d2d4807de70 apps/admin/src/app.tsx
b7be559e57fe049c507db72653fb5f1de5ac3687 README.md
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения части 6 в названных файлах нужно перенести на их действующий текст вручную (они небольшие и перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающий тест**

Создайте `packages/contracts/src/error-log.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  DeadLetterJobSchema,
  DeadLetterJobsQuerySchema,
  ERROR_LOG_PAGE_SIZE,
  ErrorLogCursorSchema,
  LOGGED_SUPPLIER_ERROR_CODES,
  RedriveResponseSchema,
  SupplierErrorEntrySchema,
  SupplierErrorsQuerySchema,
} from './error-log.js';
import { SUPPLIER_ERROR_KINDS } from './search.js';

const ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const CURSOR = `1760000000123456_${ID}`;

describe('the error log contracts', () => {
  it('logs every supplier error kind but an empty answer', () => {
    expect([...LOGGED_SUPPLIER_ERROR_CODES]).toEqual(
      SUPPLIER_ERROR_KINDS.filter((kind) => kind !== 'no_results'),
    );
  });

  it('pages by the default size unless asked otherwise, reading the query string', () => {
    expect(SupplierErrorsQuerySchema.parse({})).toEqual({ limit: ERROR_LOG_PAGE_SIZE });
    expect(
      SupplierErrorsQuerySchema.parse({
        supplierId: ID,
        code: 'auth',
        before: CURSOR,
        limit: '10',
      }),
    ).toEqual({ supplierId: ID, code: 'auth', before: CURSOR, limit: 10 });
    expect(DeadLetterJobsQuerySchema.parse({ source: 'catalog.sync', before: CURSOR })).toEqual({
      source: 'catalog.sync',
      before: CURSOR,
      limit: ERROR_LOG_PAGE_SIZE,
    });
  });

  it.each([
    ['a page of nothing', { limit: '0' }],
    ['a page over the cap', { limit: '201' }],
    ['a fractional page size', { limit: '1.5' }],
    ['a supplier that is not an id', { supplierId: 'kompas' }],
    ['an empty answer as a code', { code: 'no_results' }],
    ['an unknown code', { code: 'teapot' }],
    ['a cursor that is only an id', { before: ID }],
    ['a cursor with a negative time', { before: `-1_${ID}` }],
  ])('refuses %s', (_name, query) => {
    expect(SupplierErrorsQuerySchema.safeParse(query).success).toBe(false);
  });

  it.each([
    ['an empty queue name', { source: '' }],
    ['a queue name too long to be one', { source: 'q'.repeat(101) }],
  ])('refuses a list of jobs with %s', (_name, query) => {
    expect(DeadLetterJobsQuerySchema.safeParse(query).success).toBe(false);
  });

  it('reads the cursor it hands out, and nothing else', () => {
    expect(ErrorLogCursorSchema.safeParse(CURSOR).success).toBe(true);
    expect(ErrorLogCursorSchema.safeParse(`${CURSOR} `).success).toBe(false);
    expect(ErrorLogCursorSchema.safeParse(`1760000000123456_${ID.toUpperCase()}`).success).toBe(
      false,
    );
  });

  it('describes a failed request without anything the request carried', () => {
    const entry = SupplierErrorEntrySchema.parse({
      id: ID,
      supplierId: ID,
      supplierName: 'Kompas',
      action: 'SearchTour_PRICES',
      code: 'narrow_range',
      samoCode: 101,
      httpStatus: 200,
      detail: 'too wide',
      durationMs: 1200,
      occurredAt: '2026-10-08T05:00:00.000Z',
    });

    expect(Object.keys(entry).sort()).toEqual(
      [
        'action',
        'code',
        'detail',
        'durationMs',
        'httpStatus',
        'id',
        'occurredAt',
        'samoCode',
        'supplierId',
        'supplierName',
      ].sort(),
    );
  });

  it('describes a dead-letter job with its hidden fields counted', () => {
    const job = DeadLetterJobSchema.parse({
      id: ID,
      source: 'catalog.sync',
      failedAt: '2026-10-08T05:00:00.000Z',
      firstQueuedAt: null,
      attempts: 4,
      error: { name: 'SupplierError', message: 'supplier request failed: auth' },
      data: [{ key: 'supplierId', value: ID, label: 'Kompas' }],
      moreFields: 0,
      redriveConflict: false,
      keepUntil: '2027-10-08T05:00:00.000Z',
    });

    expect(job.data).toEqual([{ key: 'supplierId', value: ID, label: 'Kompas' }]);
  });

  it('answers a redrive with one of its outcomes', () => {
    expect(RedriveResponseSchema.parse({ outcome: 'gone' })).toEqual({ outcome: 'gone' });
    expect(RedriveResponseSchema.safeParse({ outcome: 'done' }).success).toBe(false);
  });
});
```

В файле 16 тестов: 6 вызовов `it`, `it.each` по 8 и 2 неверным запросам.

- [ ] **Step 3: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. Не загружается только `error-log.spec.ts`: `Error: Cannot find module './error-log.js' imported from …/packages/contracts/src/error-log.spec.ts`. Остальные проходят: строки `Test Files  1 failed | 98 passed (99)` и `Tests  1445 passed (1445)`.

- [ ] **Step 4: Написать контракты**

Создайте `packages/contracts/src/error-log.ts`:

```ts
import * as z from 'zod';
import type { SupplierErrorKind } from './search.js';

/*
 * The «Ошибки» section (spec, section 9): failed requests to suppliers and jobs of the queue that
 * failed for good. Failures of message delivery and of the AI's tools join it in stages 3–4, each
 * as a list of its own next to these two.
 */

/** Entries on a page unless the request asks for another number. */
export const ERROR_LOG_PAGE_SIZE = 50;
export const ERROR_LOG_MAX_PAGE_SIZE = 200;

/**
 * The supplier error kinds the log records: all but `no_results`, which is an empty answer, not a
 * failure. The API's table has the same list (a test checks that the two agree).
 */
export const LOGGED_SUPPLIER_ERROR_CODES = [
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'unavailable',
  'unknown',
] as const satisfies readonly SupplierErrorKind[];
export type LoggedSupplierErrorCode = (typeof LOGGED_SUPPLIER_ERROR_CODES)[number];

/**
 * Where the next, older page starts: the time of the last entry of the page, in microseconds since
 * 1970-01-01 UTC, and its id (`1760000000123456_0199…`). Opaque to the admin panel: it passes back
 * the `nextBefore` it got. An entry removed meanwhile does not break the paging, since the cursor
 * holds the time itself.
 */
export const ErrorLogCursorSchema = z
  .string()
  .regex(/^\d{1,18}_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

const PageLimitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(ERROR_LOG_MAX_PAGE_SIZE)
  .default(ERROR_LOG_PAGE_SIZE);

/** Query of `GET /api/errors/suppliers`: newest first, optionally of one supplier or one code. */
export const SupplierErrorsQuerySchema = z.object({
  supplierId: z.uuid().optional(),
  code: z.enum(LOGGED_SUPPLIER_ERROR_CODES).optional(),
  before: ErrorLogCursorSchema.optional(),
  limit: PageLimitSchema,
});
export type SupplierErrorsQuery = z.infer<typeof SupplierErrorsQuerySchema>;

/** One failed request to a supplier: what the supplier's client knew, never the request itself. */
export const SupplierErrorEntrySchema = z.object({
  id: z.uuid(),
  supplierId: z.uuid(),
  supplierName: z.string(),
  /** The supplier's method (`SearchTour_PRICES`). */
  action: z.string(),
  code: z.enum(LOGGED_SUPPLIER_ERROR_CODES),
  /** The supplier's own error number, when it sent one. */
  samoCode: z.int().nullable(),
  httpStatus: z.int().nullable(),
  /** A short explanation without the token, the request or the answer's body. */
  detail: z.string().nullable(),
  /** From the start of the request to the failure, the wait for a free slot included. */
  durationMs: z.int().min(0),
  /** ISO 8601 with time zone. */
  occurredAt: z.iso.datetime({ offset: true }),
});
export type SupplierErrorEntry = z.infer<typeof SupplierErrorEntrySchema>;

/** Response of `GET /api/errors/suppliers`. */
export const SupplierErrorsResponseSchema = z.object({
  entries: z.array(SupplierErrorEntrySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type SupplierErrorsResponse = z.infer<typeof SupplierErrorsResponseSchema>;

/** A supplier's failures at a glance: how many in the last day and the latest one. */
export const SupplierErrorSummarySchema = z.object({
  supplierId: z.uuid(),
  /** The supplier's machine name (`kompas`). */
  code: z.string(),
  name: z.string(),
  /** Failed requests within the 24 hours before the answer. */
  lastDay: z.int().min(0),
  /** The latest failure the log keeps (30 days); null when there is none. */
  latest: z
    .object({
      code: z.enum(LOGGED_SUPPLIER_ERROR_CODES),
      action: z.string(),
      detail: z.string().nullable(),
      occurredAt: z.iso.datetime({ offset: true }),
    })
    .nullable(),
});
export type SupplierErrorSummary = z.infer<typeof SupplierErrorSummarySchema>;

/** Jobs of one queue of origin waiting in the dead-letter queue; `name` null: not recorded. */
export const DeadLetterSourceSchema = z.object({
  name: z.string().nullable(),
  count: z.int().min(0),
});
export type DeadLetterSource = z.infer<typeof DeadLetterSourceSchema>;

/** Response of `GET /api/errors/summary`: what the tabs of the section count. */
export const ErrorLogSummarySchema = z.object({
  /** Every supplier, in the order of their environment numbers. */
  suppliers: z.array(SupplierErrorSummarySchema),
  jobs: z.object({
    total: z.int().min(0),
    /** Most first. */
    sources: z.array(DeadLetterSourceSchema),
  }),
});
export type ErrorLogSummary = z.infer<typeof ErrorLogSummarySchema>;

/** Query of `GET /api/errors/jobs`: newest first, optionally of one queue of origin. */
export const DeadLetterJobsQuerySchema = z.object({
  source: z.string().min(1).max(100).optional(),
  before: ErrorLogCursorSchema.optional(),
  limit: PageLimitSchema,
});
export type DeadLetterJobsQuery = z.infer<typeof DeadLetterJobsQuerySchema>;

/** Top-level fields of a job's data that a dead-letter entry shows, at most this many. */
export const DEAD_LETTER_MAX_FIELDS = 10;

/**
 * A field of a job's data. Only an id is shown (`value`), with the name of what it refers to when
 * the API knows it (`label`: a supplier); any other value can be personal (a phone number, the
 * text of a message) and stays hidden (`value` null).
 */
export const JobDataFieldSchema = z.object({
  key: z.string(),
  value: z.string().nullable(),
  label: z.string().nullable(),
});
export type JobDataField = z.infer<typeof JobDataFieldSchema>;

/** A job that failed for good and waits in the dead-letter queue. */
export const DeadLetterJobSchema = z.object({
  /** Its id in the dead-letter queue (a redriven job gets a new one in its own queue). */
  id: z.uuid(),
  /** The queue it came from; null when pg-boss did not record it. */
  source: z.string().nullable(),
  /** When it arrived in the dead-letter queue. */
  failedAt: z.iso.datetime({ offset: true }),
  /** When the job was first put in its queue; null when not recorded. */
  firstQueuedAt: z.iso.datetime({ offset: true }).nullable(),
  /** How many times it ran; null when not recorded. */
  attempts: z.int().min(0).nullable(),
  /** The error of its last run, without the stack. */
  error: z.object({ name: z.string().nullable(), message: z.string().nullable() }),
  data: z.array(JobDataFieldSchema),
  /** Fields of the data beyond DEAD_LETTER_MAX_FIELDS, not shown. */
  moreFields: z.int().min(0),
  /**
   * An earlier redrive found its queue holding a job it may not have twice (one catalog sync per
   * supplier): the job stays here until a new redrive succeeds or it is deleted.
   */
  redriveConflict: z.boolean(),
  /** When pg-boss deletes it if nobody acts. */
  keepUntil: z.iso.datetime({ offset: true }),
});
export type DeadLetterJob = z.infer<typeof DeadLetterJobSchema>;

/** Response of `GET /api/errors/jobs`. */
export const DeadLetterJobsResponseSchema = z.object({
  jobs: z.array(DeadLetterJobSchema),
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type DeadLetterJobsResponse = z.infer<typeof DeadLetterJobsResponseSchema>;

/**
 * What `POST /api/errors/jobs/:id/redrive` did: `redriven` — the job is back in its queue as a new
 * job; `conflict` — its queue already has the job it may hold once (a sync of the same supplier),
 * nothing moved; `unroutable` — its queue no longer exists or was not recorded; `gone` — no such
 * job in the dead-letter queue (already redriven or deleted): nothing to do, so a repeated click
 * is harmless.
 */
export const REDRIVE_OUTCOMES = ['redriven', 'conflict', 'unroutable', 'gone'] as const;
export type RedriveOutcome = (typeof REDRIVE_OUTCOMES)[number];

export const RedriveResponseSchema = z.object({ outcome: z.enum(REDRIVE_OUTCOMES) });
export type RedriveResponse = z.infer<typeof RedriveResponseSchema>;

/** Response of `DELETE /api/errors/jobs/:id`: false when there was no such job (already gone). */
export const DeleteDeadLetterJobResponseSchema = z.object({ deleted: z.boolean() });
export type DeleteDeadLetterJobResponse = z.infer<typeof DeleteDeadLetterJobResponseSchema>;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './auth.js';
export * from './error-log.js';
export * from './errors.js';
export * from './health.js';
export * from './managers.js';
export * from './search-options.js';
export * from './search.js';
export * from './settings-api.js';
export * from './settings.js';
export * from './suppliers.js';
```

- [ ] **Step 5: Убедиться, что тест проходит**

Run: `pnpm test`

Expected: PASS. `Test Files  99 passed (99)` и `Tests  1461 passed (1461)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  99 passed (99)` и `Tests  1461 passed (1461)`.

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src
git commit -m "feat(errors): the error log in the contracts" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Таблица сбоев поставщиков

Таблица `supplier_errors`, миграция, курсор «время + id» и `SupplierErrorStore`: запись пачки одним запросом, страница, сводка по поставщикам.

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: таблица `supplierErrors`, `SUPPLIER_ERROR_LOG_CODES`, типы `SupplierErrorRow`, `NewSupplierErrorRow`)
- Create: `apps/api/drizzle/0011_supplier_errors.sql`, `apps/api/drizzle/meta/0011_snapshot.json` (создаёт drizzle-kit)
- Modify: `apps/api/drizzle/meta/_journal.json` (дописывает drizzle-kit)
- Create: `apps/api/src/db/time-cursor.ts`, `apps/api/src/suppliers/supplier-error-store.ts`
- Test: `apps/api/test/supplier-error-store.int-spec.ts`
- Test: `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/database.int-spec.ts`, `apps/api/test/catalog-tables.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (этап 1): `Db`, `InjectDb`; (часть 1): `suppliers`; (Task 1): `LoggedSupplierErrorCode`, `SupplierErrorsQuery`, `SupplierErrorsResponse`, `SupplierErrorEntry`, `SupplierErrorSummary`, `LOGGED_SUPPLIER_ERROR_CODES`.
- Produces: таблица `supplier_errors` (`id`, `supplierId`, `action`, `code`, `samoCode`, `httpStatus`, `detail`, `durationMs`, `occurredAt`; индексы `supplier_errors_occurred_at_idx`, `supplier_errors_supplier_id_occurred_at_idx`, `supplier_errors_code_occurred_at_idx`; ограничения `supplier_errors_code_check`, `supplier_errors_duration_ms_check`); `SUPPLIER_ERROR_LOG_CODES`; `TimeCursor`, `writeTimeCursor`, `readTimeCursor`, `microsOf(column)`, `olderThan(time, id, cursor)`; `SupplierErrorRecord`, `SupplierErrorStore` (`insert(records): Promise<number>`, `page(query)`, `summary(now?)`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/supplier-error-store.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { LOGGED_SUPPLIER_ERROR_CODES } from '@amin/contracts';
import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import { SUPPLIER_ERROR_LOG_CODES, supplierErrors, suppliers } from '../src/db/schema.js';
import {
  type SupplierErrorRecord,
  SupplierErrorStore,
} from '../src/suppliers/supplier-error-store.js';

const TEST_CODES = ['test-errors', 'test-errors-other'];
const HOUR_MS = 60 * 60 * 1000;

describe('SupplierErrorStore', () => {
  let pool: pg.Pool;
  let db: Db;
  let store: SupplierErrorStore;
  let supplierId: string;
  let otherId: string;

  /** A failure of the test's supplier `hoursAgo` hours before `now`. */
  const record = (
    now: Date,
    hoursAgo: number,
    overrides: Partial<SupplierErrorRecord> = {},
  ): SupplierErrorRecord => ({
    supplierId,
    action: 'SearchTour_PRICES',
    code: 'timeout',
    samoCode: null,
    httpStatus: null,
    detail: 'no complete answer within 15000 ms',
    durationMs: 15_000,
    occurredAt: new Date(now.getTime() - hoursAgo * HOUR_MS),
    ...overrides,
  });

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    store = new SupplierErrorStore(db);
  });

  beforeEach(async () => {
    const rows = await db
      .insert(suppliers)
      .values([
        { code: 'test-errors', name: 'Test Errors', adapter: 'samo', envIndex: 9 },
        { code: 'test-errors-other', name: 'Other', adapter: 'samo', envIndex: 8 },
      ])
      .returning({ id: suppliers.id, code: suppliers.code });
    supplierId = rows.find((row) => row.code === 'test-errors')!.id;
    otherId = rows.find((row) => row.code === 'test-errors-other')!.id;
  });

  // The errors of the test suppliers go with them (ON DELETE CASCADE).
  afterEach(async () => {
    await db.delete(suppliers).where(inArray(suppliers.code, TEST_CODES));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('records the codes of the contracts', () => {
    expect([...SUPPLIER_ERROR_LOG_CODES]).toEqual([...LOGGED_SUPPLIER_ERROR_CODES]);
  });

  it("writes a batch and reads it back newest first, with the supplier's name", async () => {
    const now = new Date();
    const written = await store.insert([
      record(now, 3),
      record(now, 1, {
        action: 'SearchTour_TOWNFROMS',
        code: 'auth',
        samoCode: null,
        httpStatus: 403,
        detail: 'blacklisted address 23.88.122.57',
        durationMs: 120,
      }),
      record(now, 2, { code: 'narrow_range', samoCode: 101, httpStatus: 200, detail: 'too wide' }),
    ]);

    const page = await store.page({ supplierId, limit: 50 });

    expect(written).toBe(3);
    expect(page.nextBefore).toBeNull();
    expect(page.entries.map((entry) => entry.code)).toEqual(['auth', 'narrow_range', 'timeout']);
    expect(page.entries[0]).toEqual({
      id: expect.any(String) as string,
      supplierId,
      supplierName: 'Test Errors',
      action: 'SearchTour_TOWNFROMS',
      code: 'auth',
      samoCode: null,
      httpStatus: 403,
      detail: 'blacklisted address 23.88.122.57',
      durationMs: 120,
      occurredAt: new Date(now.getTime() - HOUR_MS).toISOString(),
    });
    expect(page.entries[1]).toMatchObject({ samoCode: 101, httpStatus: 200, detail: 'too wide' });
  });

  it('leaves out a row whose supplier no longer exists, and writes the rest', async () => {
    const now = new Date();

    const written = await store.insert([
      record(now, 1, { supplierId: randomUUID() }),
      record(now, 1),
    ]);

    expect(written).toBe(1);
    expect((await store.page({ supplierId, limit: 50 })).entries).toHaveLength(1);
  });

  it('pages without gaps or repeats, also among failures of the same moment', async () => {
    const now = new Date();
    await store.insert([
      record(now, 0),
      record(now, 0),
      record(now, 0),
      record(now, 1),
      record(now, 2),
    ]);

    const seen: string[] = [];
    let before: string | undefined;
    for (let pages = 0; pages < 3; pages += 1) {
      const page = await store.page({ supplierId, limit: 2, before });
      seen.push(...page.entries.map((entry) => entry.id));
      before = page.nextBefore ?? undefined;
      if (pages < 2) expect(page.nextBefore).toMatch(/^\d+_[0-9a-f-]{36}$/);
      else expect(page.nextBefore).toBeNull();
    }

    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    // The failures of the same moment come by their id, newest first.
    expect(seen.slice(0, 3)).toEqual([...seen.slice(0, 3)].sort().reverse());
  });

  it('lists one supplier or one code', async () => {
    const now = new Date();
    await store.insert([
      record(now, 1),
      record(now, 2, { code: 'auth' }),
      record(now, 3, { supplierId: otherId, code: 'auth' }),
    ]);

    const own = await store.page({ supplierId, limit: 50 });
    const other = await store.page({ supplierId: otherId, limit: 50 });
    const auth = await store.page({ code: 'auth', limit: 200 });
    const ownAuth = await store.page({ supplierId, code: 'auth', limit: 50 });

    expect(own.entries.map((entry) => entry.code)).toEqual(['timeout', 'auth']);
    expect(other.entries.map((entry) => entry.supplierName)).toEqual(['Other']);
    const testAuth = auth.entries.filter((entry) =>
      [supplierId, otherId].includes(entry.supplierId),
    );
    expect(testAuth.map((entry) => entry.supplierName)).toEqual(['Test Errors', 'Other']);
    expect(auth.entries.every((entry) => entry.code === 'auth')).toBe(true);
    expect(ownAuth.entries).toHaveLength(1);
  });

  it("counts each supplier's failures of the last day but a narrowed range, and keeps its latest", async () => {
    const now = new Date();
    await store.insert([
      record(now, 30),
      record(now, 20, { code: 'unavailable', action: 'SearchTour_STATES', detail: null }),
      record(now, 2),
      record(now, 25),
      // Narrowed by the search on its own: listed, but not counted.
      record(now, 3, { code: 'narrow_range', samoCode: 101 }),
    ]);

    const summary = await store.summary(now);

    const own = summary.find((entry) => entry.supplierId === supplierId);
    const other = summary.find((entry) => entry.supplierId === otherId);
    expect(own).toEqual({
      supplierId,
      code: 'test-errors',
      name: 'Test Errors',
      lastDay: 2,
      latest: {
        code: 'timeout',
        action: 'SearchTour_PRICES',
        detail: 'no complete answer within 15000 ms',
        occurredAt: new Date(now.getTime() - 2 * HOUR_MS).toISOString(),
      },
    });
    expect(other).toEqual({
      supplierId: otherId,
      code: 'test-errors-other',
      name: 'Other',
      lastDay: 0,
      latest: null,
    });
    // In the order of the environment numbers: Kompas (1) and Crystal Bay (2) first.
    expect(summary.slice(0, 2).map((entry) => entry.code)).toEqual(['kompas', 'crystalbay']);
  });

  it('refuses a code the log does not record', async () => {
    const error: unknown = await db
      .insert(supplierErrors)
      .values({
        supplierId,
        action: 'SearchTour_PRICES',
        // An empty answer is not a failure: the code is not in the table's list.
        code: 'no_results' as 'timeout',
        durationMs: 1,
        occurredAt: new Date(),
      })
      .then(
        () => undefined,
        (reason: unknown) => reason,
      );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'supplier_errors_code_check',
    });
  });
});
```

В файле 7 тестов.

Тесты миграций, схемы и базы узнают о новой таблице и двенадцатой миграции: в `migrate.int-spec.ts` число миграций 12 и тест таймаута блокировки удаляет и `supplier_errors` (до `suppliers`, на который она ссылается), в `schema.int-spec.ts` — четыре новых индекса, в `database.int-spec.ts` — новая таблица в списке, а в `catalog-tables.int-spec.ts` список индексов каталога (`^supplier_[a-z]+_.*_idx$`) больше не захватывает индексы `supplier_errors`.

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

    expect(result).toEqual({ applied: 12 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'login_attempts',
      'manager_sessions',
      'managers',
      'offers',
      'searches',
      'settings',
      'settings_history',
      'supplier_countries',
      'supplier_departures',
      'supplier_errors',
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
    expect(await appliedRows(url)).toEqual([{ count: '12' }]);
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
    await query(url, 'DROP TABLE offers, searches');
    await query(url, 'DROP TABLE supplier_errors');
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
    expect(await appliedRows(url)).toEqual([{ count: '12' }]);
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
    expect(results).toEqual([{ applied: 12 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '12' }]);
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
    await pool.query(
      'TRUNCATE TABLE manager_sessions, settings, settings_history, offers, searches, managers',
    );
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
      'offers_pkey',
      'offers_search_id_rank_key',
      'searches_created_at_idx',
      'searches_pkey',
      'searches_query_hash_created_at_idx',
      'settings_history_pkey',
      'settings_pkey',
      'supplier_countries_pkey',
      'supplier_countries_supplier_id_external_id_key',
      'supplier_departures_pkey',
      'supplier_departures_supplier_id_external_id_key',
      'supplier_errors_code_occurred_at_idx',
      'supplier_errors_occurred_at_idx',
      'supplier_errors_pkey',
      'supplier_errors_supplier_id_occurred_at_idx',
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
      'offers',
      'searches',
      'settings',
      'settings_history',
      'supplier_countries',
      'supplier_departures',
      'supplier_errors',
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

Замените содержимое `apps/api/test/catalog-tables.int-spec.ts` целиком на:

```ts
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import {
  CATALOG_SYNC_OUTCOMES,
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
  suppliers,
} from '../src/db/schema.js';
import { SUPPLIER_ERROR_CODES } from '../src/suppliers/supplier-error.js';

/** Codes of the suppliers this file adds; the seeded rows are never changed here. */
const TEST_CODES = ['test-catalog'];

/** Rejections are the subject here: returns what an insert threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('catalog tables', () => {
  let pool: pg.Pool;
  let db: Db;
  let supplierId: string;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  beforeEach(async () => {
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-catalog', name: 'Test Catalog', adapter: 'samo', envIndex: 9 })
      .returning();
    supplierId = row!.id;
  });

  afterEach(async () => {
    // The catalog rows go with the supplier (ON DELETE CASCADE).
    await db.delete(suppliers).where(inArray(suppliers.code, TEST_CODES));
  });

  afterAll(async () => {
    await pool.end();
  });

  const hotel = (overrides: Partial<typeof supplierHotels.$inferInsert> = {}) => ({
    supplierId,
    externalId: '16531',
    countryExternalId: '6',
    resortExternalId: '4302',
    name: 'Adora Golf Resort',
    ...overrides,
  });

  it('allows every outcome of a sync the code can record, and nothing else', async () => {
    expect(CATALOG_SYNC_OUTCOMES).toEqual([
      'ok',
      ...SUPPLIER_ERROR_CODES,
      'internal',
      'interrupted',
    ]);

    for (const outcome of CATALOG_SYNC_OUTCOMES) {
      await db
        .update(suppliers)
        .set({ lastSyncOutcome: outcome })
        .where(eq(suppliers.id, supplierId));
    }
    const error = await rejection(
      db
        .update(suppliers)
        .set({ lastSyncOutcome: 'broken' as 'ok' })
        .where(eq(suppliers.id, supplierId)),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_last_sync_outcome_check',
    });
  });

  it('starts a supplier with an empty sync state and keeps the counts as JSON', async () => {
    const [fresh] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
    expect(fresh).toMatchObject({
      lastSyncAt: null,
      lastSyncAttemptAt: null,
      lastSyncOutcome: null,
      lastSyncError: null,
      lastSyncCounts: null,
    });

    const counts = {
      departures: 2,
      countries: 3,
      routes: 4,
      resorts: 5,
      meals: 6,
      hotels: 7,
      skipped: { resorts: 0, meals: 0, hotels: 1 },
      held: { all: false, countries: ['6'], departures: [], routes: 0, resorts: 0, hotels: 12 },
    };
    const [updated] = await db
      .update(suppliers)
      .set({ lastSyncCounts: counts })
      .where(eq(suppliers.id, supplierId))
      .returning();

    expect(updated?.lastSyncCounts).toEqual(counts);
  });

  it("keeps a supplier's updated_at for its own changes, not for the state of its sync", async () => {
    const earlier = new Date(Date.now() - 60_000);
    await db.execute(sql`UPDATE suppliers SET updated_at = ${earlier} WHERE id = ${supplierId}`);
    // The trigger is narrowed to the supplier's own columns, so the line above sticks.
    const [stamped] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
    expect(stamped?.updatedAt).toEqual(earlier);

    const [synced] = await db
      .update(suppliers)
      .set({
        lastSyncAttemptAt: new Date(),
        lastSyncAt: new Date(),
        lastSyncOutcome: 'ok',
        lastSyncError: 'kept',
      })
      .where(eq(suppliers.id, supplierId))
      .returning();
    const [renamed] = await db
      .update(suppliers)
      .set({ name: 'Renamed' })
      .where(eq(suppliers.id, supplierId))
      .returning();

    expect(synced?.updatedAt).toEqual(earlier);
    expect(renamed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('fills in the id, the active flag and the timestamps of a catalog row', async () => {
    const [row] = await db.insert(supplierHotels).values(hotel()).returning();

    expect(row).toMatchObject({
      active: true,
      latinName: null,
      stars: null,
      starKey: null,
      starGroupKeys: [],
      latitude: null,
      longitude: null,
    });
    expect(row?.updatedAt).toEqual(row?.createdAt);
  });

  it('keeps one row per supplier and external id in every table', async () => {
    const tables = [
      [
        supplierDepartures,
        'supplier_departures_supplier_id_external_id_key',
        { externalId: '2', name: 'Москва' },
      ],
      [
        supplierCountries,
        'supplier_countries_supplier_id_external_id_key',
        { externalId: '6', name: 'Турция' },
      ],
      [
        supplierMeals,
        'supplier_meals_supplier_id_external_id_key',
        { externalId: '2', name: 'BB' },
      ],
      [
        supplierResorts,
        'supplier_resorts_supplier_id_external_id_key',
        { externalId: '5', countryExternalId: '6', name: 'Анталия' },
      ],
      [
        supplierRoutes,
        'supplier_routes_supplier_id_departure_country_key',
        { departureExternalId: '2', countryExternalId: '6' },
      ],
      [supplierHotels, 'supplier_hotels_supplier_id_external_id_key', hotel()],
    ] as const;

    for (const [table, constraint, values] of tables) {
      const row = { supplierId, ...values };
      // The tables differ in their columns; each gets the values of its own shape.
      await db.insert(table).values(row as never);
      const error = await rejection(db.insert(table).values(row as never));
      expect(isUniqueViolation(error, constraint)).toBe(true);
    }
  });

  it('keeps the same external id apart for two suppliers', async () => {
    const [other] = await db
      .insert(suppliers)
      .values({ code: 'test-catalog-2', name: 'Other', adapter: 'samo', envIndex: 8 })
      .returning();
    try {
      await db.insert(supplierHotels).values(hotel());
      await db.insert(supplierHotels).values(hotel({ supplierId: other!.id }));

      const rows = await db
        .select({ supplierId: supplierHotels.supplierId })
        .from(supplierHotels)
        .where(eq(supplierHotels.externalId, '16531'));
      expect(rows).toHaveLength(2);
    } finally {
      await db.delete(suppliers).where(eq(suppliers.id, other!.id));
    }
  });

  it.each([
    [{ latitude: 91, longitude: 30 }, 'supplier_hotels_latitude_check'],
    [{ latitude: 36, longitude: -181 }, 'supplier_hotels_longitude_check'],
    [{ latitude: 36.5, longitude: null }, 'supplier_hotels_coordinates_check'],
  ])('rejects the coordinates %o', async (coordinates, constraint) => {
    const error = await rejection(db.insert(supplierHotels).values(hotel(coordinates)));

    expect(findPgError(error)).toMatchObject({ code: PgErrorCode.checkViolation, constraint });
  });

  it('keeps the category groups as a list', async () => {
    const [row] = await db
      .insert(supplierHotels)
      .values(hotel({ stars: '*****', starKey: '5', starGroupKeys: ['484', '14'] }))
      .returning();

    expect(row).toMatchObject({ stars: '*****', starKey: '5', starGroupKeys: ['484', '14'] });
  });

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(supplierHotels)
      .values(hotel({ createdAt: earlier, updatedAt: earlier }))
      .returning();

    const [unchanged] = await db
      .update(supplierHotels)
      .set({ name: 'Adora Golf Resort' })
      .where(eq(supplierHotels.id, created!.id))
      .returning();
    const [changed] = await db
      .update(supplierHotels)
      .set({ active: false })
      .where(eq(supplierHotels.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('gives every catalog table its updated_at trigger', async () => {
    const triggers = await db.execute<{ tgname: string }>(
      sql`SELECT tgname FROM pg_trigger WHERE tgname ~ '^supplier_[a-z]+_set_updated_at$' ORDER BY tgname`,
    );

    expect(triggers.rows.map((row) => row.tgname)).toEqual([
      'supplier_countries_set_updated_at',
      'supplier_departures_set_updated_at',
      'supplier_hotels_set_updated_at',
      'supplier_meals_set_updated_at',
      'supplier_resorts_set_updated_at',
      'supplier_routes_set_updated_at',
    ]);
  });

  it('indexes the reads of later parts: by supplier and parent, active rows only', async () => {
    const indexes = await db.execute<{ indexname: string; indexdef: string }>(
      // The catalog tables only: `supplier_errors` (the «Ошибки» section) has its own test.
      sql`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname ~ '^supplier_[a-z]+_.*_idx$' AND tablename <> 'supplier_errors' ORDER BY indexname`,
    );

    expect(
      indexes.rows.map((row) => `${row.indexname}: ${row.indexdef.replace(/^.* USING /, '')}`),
    ).toEqual([
      'supplier_hotels_supplier_id_country_idx: btree (supplier_id, country_external_id) WHERE active',
      'supplier_hotels_supplier_id_resort_idx: btree (supplier_id, resort_external_id) WHERE active',
      'supplier_resorts_supplier_id_country_idx: btree (supplier_id, country_external_id) WHERE active',
      'supplier_routes_supplier_id_country_idx: btree (supplier_id, country_external_id) WHERE active',
    ]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в четырёх файлах:
- `supplier-error-store.int-spec.ts` не загружается: `Error: Cannot find module '../src/suppliers/supplier-error-store.js' imported from …/apps/api/test/supplier-error-store.int-spec.ts`;
- `migrate.int-spec.ts` — 4 теста: `applies every migration to an empty database and records each one` (`{ applied: 11 }` вместо `{ applied: 12 }`), `applies nothing the second time` (`count: '11'`), `serialises two runners started at the same time: one applies, the other finds nothing` (`applied: 11`), `applies the lock timeout to the migration statements themselves` (`table "supplier_errors" does not exist`);
- `schema.int-spec.ts` — `has the indexes the lookups of later parts rely on` (нет индексов `supplier_errors_*`);
- `database.int-spec.ts` — `connects to the database of this run, with the schema migrated` (нет `supplier_errors`).

`catalog-tables.int-spec.ts` проходит: таблицы ещё нет, и новое условие ничего не меняет.

Строки `Test Files  4 failed | 96 passed (100)` и `Tests  6 failed | 1455 passed (1461)`.

- [ ] **Step 3: Схема и миграция**

Замените содержимое `apps/api/src/db/schema.ts` целиком на:

```ts
import type { SearchQuery, SearchSupplierStatus } from '@amin/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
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

/*
 * Sales (spec, section 4 «Продажа»): every search and every offer it found. An offer is a snapshot
 * of what a supplier answered at that moment — what the manager or the AI showed the customer — and
 * is never updated; a price is never kept as reference data anywhere else. Both are removed 30 days
 * after the search (the cleanup job), except, from stage 4 on, the offers a lead refers to.
 * Stage 4: `leads.offer_id` must reference `offers` with ON DELETE RESTRICT (not CASCADE or SET
 * NULL). `offers.search_id` cascades from `searches`, so only RESTRICT makes a mistaken delete of a
 * lead's offer fail loudly instead of silently taking the offer away.
 */

/**
 * One search: the request as the server read it, what each supplier did, and whether the
 * results are partial. A search whose request was a name no
 * supplier knows is not stored: nobody was asked.
 */
export const searches = pgTable(
  'searches',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Who searched in the admin panel; empty for a search of the AI (stage 4 adds its conversation). */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    query: jsonb('query').$type<SearchQuery>().notNull(),
    /**
     * SHA-256 of the normalized request (hex): the cache finds an earlier search of the same request
     * by it (search/search-plan.ts, `queryHash`).
     */
    queryHash: text('query_hash').notNull(),
    /** A supplier did not answer in full (spec, section 11); such results are never reused. */
    partial: boolean('partial').notNull(),
    /** Offers stored with the search. */
    resultCount: integer('result_count').notNull(),
    /** What each supplier did: the `suppliers` of the API's answer. */
    supplierResults: jsonb('supplier_results').$type<SearchSupplierStatus[]>().notNull(),
    /** From the request to the stored results. */
    durationMs: integer('duration_ms').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The cache: the latest search of a request.
    index('searches_query_hash_created_at_idx').on(t.queryHash, t.createdAt),
    // The cleanup: the oldest searches first.
    index('searches_created_at_idx').on(t.createdAt),
    check('searches_result_count_check', sql`${t.resultCount} >= 0`),
  ],
);

/**
 * Places left, as the search reads them: `OFFER_AVAILABILITY` of @amin/contracts (a test checks
 * that the two lists agree).
 */
export const OFFER_AVAILABILITY_VALUES = ['yes', 'few', 'request', 'no', 'unknown'] as const;
/** The same list as SQL, for the CHECK constraints of the columns: `('yes', 'few', …)`. */
const OFFER_AVAILABILITY_SQL = sql.raw(
  `(${OFFER_AVAILABILITY_VALUES.map((value) => `'${value}'`).join(', ')})`,
);

/**
 * An offer a search found, in the common model, in the order of the results (`rank`, from 1:
 * cheapest first). Everything a recheck needs to ask the supplier again is in `request`, in the
 * adapter's own form; `raw` keeps what else the supplier said of the offer that we may show later
 * (tour, placement, return date, special offer).
 */
export const offers = pgTable(
  'offers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    searchId: uuid('search_id')
      .notNull()
      .references(() => searches.id, { onDelete: 'cascade' }),
    rank: integer('rank').notNull(),
    // No cascade: suppliers are never deleted, and an offer a lead refers to must not vanish.
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    /** The supplier's id of the offer (SAMO: the `id` of a price, `0x…`). */
    externalOfferId: text('external_offer_id').notNull(),
    request: jsonb('request').$type<Record<string, unknown>>().notNull(),
    hotelExternalId: text('hotel_external_id').notNull(),
    hotelName: text('hotel_name').notNull(),
    resortExternalId: text('resort_external_id').notNull(),
    resortName: text('resort_name').notNull(),
    /** 1 to 5, read from `category`; empty when it has no number. */
    stars: smallint('stars'),
    /** The category as the supplier writes it (`*****`, `HV-1`). */
    category: text('category'),
    room: text('room').notNull(),
    meal: text('meal').notNull(),
    checkIn: date('check_in', { mode: 'string' }).notNull(),
    nights: smallint('nights').notNull(),
    adults: smallint('adults').notNull(),
    childrenAges: smallint('children_ages')
      .array()
      .notNull()
      .default(sql`'{}'::smallint[]`),
    /** The supplier's price for the whole party, in `currency`. */
    price: numeric('price', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    /**
     * `price` in som by `fx_rate`, for reference; both empty when the currency had no rate. Wide
     * enough for the largest price a supplier's answer is read with (SAMO_MAX_PRICE, under 1e10)
     * at the largest rate (KGS_RATE_MAX, 1e4): under 1e14, so 16 digits with the cents. At that
     * size the som price passes 2^53 cents, so its last cent may not survive a JS number.
     */
    priceKgs: numeric('price_kgs', { precision: 16, scale: 2, mode: 'number' }),
    /** Som per unit of `currency` from the settings at the time of the search. */
    fxRate: numeric('fx_rate', { precision: 12, scale: 4, mode: 'number' }),
    hotelAvailability: text('hotel_availability', {
      enum: ['yes', 'few', 'request', 'no', 'unknown'],
    }).notNull(),
    flightThere: text('flight_there', {
      enum: ['yes', 'few', 'request', 'no', 'unknown'],
    }).notNull(),
    flightBack: text('flight_back', { enum: ['yes', 'few', 'request', 'no', 'unknown'] }).notNull(),
    /** Confirmed at once on booking; empty when the supplier did not say. */
    instantConfirmation: boolean('instant_confirmation'),
    raw: jsonb('raw').$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // A page of the results; also "the offers of a search" for the cleanup (leading column).
    uniqueIndex('offers_search_id_rank_key').on(t.searchId, t.rank),
    check('offers_rank_check', sql`${t.rank} >= 1`),
    check('offers_stars_check', sql`${t.stars} between 1 and 5`),
    check('offers_price_check', sql`${t.price} >= 0`),
    check('offers_kgs_check', sql`(${t.priceKgs} is null) = (${t.fxRate} is null)`),
    check(
      'offers_hotel_availability_check',
      sql`${t.hotelAvailability} in ${OFFER_AVAILABILITY_SQL}`,
    ),
    check('offers_flight_there_check', sql`${t.flightThere} in ${OFFER_AVAILABILITY_SQL}`),
    check('offers_flight_back_check', sql`${t.flightBack} in ${OFFER_AVAILABILITY_SQL}`),
  ],
);

/**
 * The supplier error kinds the error log records (`supplier_errors.code`): all but `no_results`,
 * an empty answer. `LOGGED_SUPPLIER_ERROR_CODES` of @amin/contracts (a test checks that the two lists
 * agree).
 */
export const SUPPLIER_ERROR_LOG_CODES = [
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'unavailable',
  'unknown',
] as const;
const SUPPLIER_ERROR_LOG_CODES_SQL = sql.raw(
  `(${SUPPLIER_ERROR_LOG_CODES.map((code) => `'${code}'`).join(', ')})`,
);

/**
 * Every failed request to a supplier (the «Ошибки» section, spec, section 9): what the supplier's
 * client knew of the failure — never the request, its parameters, the answer's body or the token.
 * Written in batches by `SupplierErrorLog`, never updated; kept 30 days (the cleanup job). Not the
 * spec's `supplier_requests`, the trace of every request of the AI's tools (stages 3–4).
 */
export const supplierErrors = pgTable(
  'supplier_errors',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    // Suppliers are never deleted; a test's own supplier takes its errors with it.
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    /** The supplier's method (`SearchTour_PRICES`). */
    action: text('action').notNull(),
    code: text('code', { enum: SUPPLIER_ERROR_LOG_CODES }).notNull(),
    /** The supplier's own error number, when it sent one. */
    samoCode: integer('samo_code'),
    httpStatus: smallint('http_status'),
    /** The client's short explanation, without the token (`SupplierError.detail`). */
    detail: text('detail'),
    durationMs: integer('duration_ms').notNull(),
    /** When the request failed; the row is written up to a few seconds later. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    // The list, newest first, and the cleanup, oldest first; `id` breaks ties of the paging.
    index('supplier_errors_occurred_at_idx').on(t.occurredAt, t.id),
    // The list of one supplier, and its count of the last day.
    index('supplier_errors_supplier_id_occurred_at_idx').on(t.supplierId, t.occurredAt, t.id),
    // The list of one code.
    index('supplier_errors_code_occurred_at_idx').on(t.code, t.occurredAt, t.id),
    check('supplier_errors_code_check', sql`${t.code} in ${SUPPLIER_ERROR_LOG_CODES_SQL}`),
    check('supplier_errors_duration_ms_check', sql`${t.durationMs} >= 0`),
  ],
);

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
export type Search = typeof searches.$inferSelect;
export type NewSearch = typeof searches.$inferInsert;
export type Offer = typeof offers.$inferSelect;
export type NewOffer = typeof offers.$inferInsert;
export type SupplierErrorRow = typeof supplierErrors.$inferSelect;
export type NewSupplierErrorRow = typeof supplierErrors.$inferInsert;
```

Run: `pnpm --filter @amin/api db:generate --name supplier_errors`

Expected: код выхода 0; в выводе `15 tables`, строка `supplier_errors 9 columns 3 indexes 1 fks` и `[✓] Your SQL migration file ➜ drizzle/0011_supplier_errors.sql 🚀`. Появились `apps/api/drizzle/0011_supplier_errors.sql` и `apps/api/drizzle/meta/0011_snapshot.json`, в `_journal.json` — запись `0011_supplier_errors`. Снимок и журнал остаются такими, какими их создал drizzle-kit.

Сравните `apps/api/drizzle/0011_supplier_errors.sql` с текстом ниже (его выдал drizzle-kit 0.31.11 по этой схеме) — он должен совпасть до символа, кроме перевода строки в конце: drizzle-kit пишет файл без него (например, `diff <(cat apps/api/drizzle/0011_supplier_errors.sql; echo) файл-с-текстом-ниже`). Отличие означает расхождение схемы: остановитесь и сообщите.

```sql
CREATE TABLE "supplier_errors" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"action" text NOT NULL,
	"code" text NOT NULL,
	"samo_code" integer,
	"http_status" smallint,
	"detail" text,
	"duration_ms" integer NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "supplier_errors_code_check" CHECK ("supplier_errors"."code" in ('auth', 'timeout', 'bad_request', 'narrow_range', 'unavailable', 'unknown')),
	CONSTRAINT "supplier_errors_duration_ms_check" CHECK ("supplier_errors"."duration_ms" >= 0)
);
--> statement-breakpoint
ALTER TABLE "supplier_errors" ADD CONSTRAINT "supplier_errors_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_errors_occurred_at_idx" ON "supplier_errors" USING btree ("occurred_at","id");--> statement-breakpoint
CREATE INDEX "supplier_errors_supplier_id_occurred_at_idx" ON "supplier_errors" USING btree ("supplier_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "supplier_errors_code_occurred_at_idx" ON "supplier_errors" USING btree ("code","occurred_at","id");
```

Рукописной миграции нет: у таблицы нет `updated_at` (строки не меняются), триггер не нужен.

Run: `pnpm --filter @amin/api db:check && pnpm --filter @amin/api db:generate`

Expected: код выхода 0; `Everything's fine 🐶🔥`, затем `No schema changes, nothing to migrate 😴`.

- [ ] **Step 4: Курсор и хранилище**

Создайте `apps/api/src/db/time-cursor.ts`:

```ts
import { type SQL, sql, type SQLWrapper } from 'drizzle-orm';

/**
 * The paging of a list newest first by a time column and the id (`ErrorLogCursorSchema` of
 * @amin/contracts): `<microseconds since 1970>_<id>`. The time is kept to the microsecond, as
 * PostgreSQL keeps it — a JavaScript Date would round it to the millisecond and skip or repeat
 * entries of the same millisecond — and the cursor holds the time itself, so an entry deleted
 * meanwhile (a redriven job) does not end the paging.
 */
export interface TimeCursor {
  /** Microseconds since 1970-01-01 UTC, as decimal digits. */
  micros: string;
  id: string;
}

export function writeTimeCursor(cursor: TimeCursor): string {
  return `${cursor.micros}_${cursor.id}`;
}

/** A cursor that passed `ErrorLogCursorSchema`. */
export function readTimeCursor(text: string): TimeCursor {
  const separator = text.indexOf('_');
  return { micros: text.slice(0, separator), id: text.slice(separator + 1) };
}

/** The microseconds of a `timestamptz` column as text: exact (`extract` returns numeric). */
export function microsOf(column: SQLWrapper): SQL<string> {
  return sql<string>`(extract(epoch from ${column}) * 1000000)::bigint::text`;
}

/** Rows older than the cursor in the order `time DESC, id DESC`. */
export function olderThan(time: SQLWrapper, id: SQLWrapper, cursor: TimeCursor): SQL {
  return sql`(${time}, ${id}) < ('epoch'::timestamptz + ${cursor.micros}::bigint * interval '1 microsecond', ${cursor.id}::uuid)`;
}
```

Создайте `apps/api/src/suppliers/supplier-error-store.ts`:

```ts
import type {
  LoggedSupplierErrorCode,
  SupplierErrorEntry,
  SupplierErrorsQuery,
  SupplierErrorsResponse,
  SupplierErrorSummary,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, ne, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { supplierErrors, suppliers } from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';

/** A failed request as the log writes it. */
export interface SupplierErrorRecord {
  supplierId: string;
  action: string;
  code: LoggedSupplierErrorCode;
  samoCode: number | null;
  httpStatus: number | null;
  detail: string | null;
  durationMs: number;
  occurredAt: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The `supplier_errors` table: written in batches by SupplierErrorLog, read by the «Ошибки»
 * section. Every read goes by an index (`supplier_errors_*_idx`) and is bounded by its page size.
 */
@Injectable()
export class SupplierErrorStore {
  constructor(@InjectDb() private readonly db: Db) {}

  /**
   * Writes a batch in one statement. A row whose supplier no longer exists is left out instead of
   * failing the batch (only tests remove suppliers, and a row may wait a few seconds to be
   * written). Returns the number of rows written.
   */
  async insert(records: readonly SupplierErrorRecord[]): Promise<number> {
    if (records.length === 0) return 0;
    const rows = records.map((record) => ({
      supplier_id: record.supplierId,
      action: record.action,
      code: record.code,
      samo_code: record.samoCode,
      http_status: record.httpStatus,
      detail: record.detail,
      duration_ms: record.durationMs,
      occurred_at: record.occurredAt.toISOString(),
    }));
    const result = await this.db.execute(sql`
      INSERT INTO ${supplierErrors}
        (supplier_id, action, code, samo_code, http_status, detail, duration_ms, occurred_at)
      SELECT r.supplier_id, r.action, r.code, r.samo_code, r.http_status, r.detail, r.duration_ms,
        r.occurred_at
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r (
        supplier_id uuid, action text, code text, samo_code integer, http_status smallint,
        detail text, duration_ms integer, occurred_at timestamptz
      )
      WHERE EXISTS (SELECT 1 FROM ${suppliers} s WHERE s.id = r.supplier_id)
    `);
    return result.rowCount ?? 0;
  }

  /** A page of the log, newest first; `nextBefore` is null on the last page. */
  async page(query: SupplierErrorsQuery): Promise<SupplierErrorsResponse> {
    const cursor = query.before === undefined ? undefined : readTimeCursor(query.before);
    const rows = await this.db
      .select({
        id: supplierErrors.id,
        supplierId: supplierErrors.supplierId,
        supplierName: suppliers.name,
        action: supplierErrors.action,
        code: supplierErrors.code,
        samoCode: supplierErrors.samoCode,
        httpStatus: supplierErrors.httpStatus,
        detail: supplierErrors.detail,
        durationMs: supplierErrors.durationMs,
        occurredAt: supplierErrors.occurredAt,
        micros: microsOf(supplierErrors.occurredAt),
      })
      .from(supplierErrors)
      .innerJoin(suppliers, eq(suppliers.id, supplierErrors.supplierId))
      .where(
        and(
          query.supplierId === undefined
            ? undefined
            : eq(supplierErrors.supplierId, query.supplierId),
          query.code === undefined ? undefined : eq(supplierErrors.code, query.code),
          cursor === undefined
            ? undefined
            : olderThan(supplierErrors.occurredAt, supplierErrors.id, cursor),
        ),
      )
      .orderBy(desc(supplierErrors.occurredAt), desc(supplierErrors.id))
      // One more than asked: whether an older page exists, without counting the table.
      .limit(query.limit + 1);
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      entries: page.map((row): SupplierErrorEntry => ({
        id: row.id,
        supplierId: row.supplierId,
        supplierName: row.supplierName,
        action: row.action,
        code: row.code,
        samoCode: row.samoCode,
        httpStatus: row.httpStatus,
        detail: row.detail,
        durationMs: row.durationMs,
        occurredAt: row.occurredAt.toISOString(),
      })),
      nextBefore:
        rows.length > query.limit && last !== undefined
          ? writeTimeCursor({ micros: last.micros, id: last.id })
          : null,
    };
  }

  /**
   * Every supplier with its failures of the 24 hours before `now` and its latest failure: two
   * lookups per supplier by `supplier_errors_supplier_id_occurred_at_idx`. The count leaves out
   * `narrow_range`: the search narrows the range on its own, so it is not a failure to act on
   * (it stays in the list and can be the latest).
   */
  async summary(now = new Date()): Promise<SupplierErrorSummary[]> {
    const dayAgo = new Date(now.getTime() - DAY_MS);
    const lastDay = this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(supplierErrors)
      .where(
        and(
          eq(supplierErrors.supplierId, suppliers.id),
          gt(supplierErrors.occurredAt, dayAgo),
          ne(supplierErrors.code, 'narrow_range'),
        ),
      );
    const rows = await this.db
      .select({
        supplierId: suppliers.id,
        code: suppliers.code,
        name: suppliers.name,
        lastDay: sql<number>`(${lastDay})`,
        latest: sql<{
          code: LoggedSupplierErrorCode;
          action: string;
          detail: string | null;
          occurredAt: string;
        } | null>`(
          SELECT json_build_object(
            'code', e.code, 'action', e.action, 'detail', e.detail, 'occurredAt', e.occurred_at
          )
          FROM ${supplierErrors} e
          -- Qualified by hand: a column inside raw SQL renders without its table here, and a bare
          -- "id" would be e.id.
          WHERE e.supplier_id = ${suppliers}.id
          ORDER BY e.occurred_at DESC, e.id DESC
          LIMIT 1
        )`,
      })
      .from(suppliers)
      .orderBy(asc(suppliers.envIndex));
    return rows.map((row) => ({
      ...row,
      latest:
        row.latest === null
          ? null
          : { ...row.latest, occurredAt: new Date(row.latest.occurredAt).toISOString() },
    }));
  }
}
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  100 passed (100)` и `Tests  1468 passed (1468)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  100 passed (100)` и `Tests  1468 passed (1468)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src apps/api/drizzle apps/api/test
git commit -m "feat(errors): the supplier_errors table and its store" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Запись сбоев запросов к поставщикам

Транспорт SAMO сообщает о каждом неудачном вызове; `SupplierErrorLog` пишет сбои пачками в фоне, не задерживая и не роняя запросы; `SuppliersService` связывает одно с другим в web и worker.

**Files:**
- Create: `apps/api/src/suppliers/supplier-error-log.ts`
- Modify: `apps/api/src/suppliers/samo/samo-transport.ts` (весь файл: `onFailure`, `#report` — только для ушедшего к поставщику вызова без `busy`, `markHandled`)
- Modify: `apps/api/src/suppliers/suppliers.service.ts` (весь файл: `SupplierErrorLog` в конструкторе, `onFailure` транспорта, адаптер в обёртке `#logged` — сбои, которые адаптер поднимает сам)
- Modify: `apps/api/src/suppliers/suppliers.module.ts` (весь файл: `SupplierErrorStore`, `SupplierErrorLog`)
- Test: `apps/api/src/suppliers/supplier-error-log.spec.ts`, `apps/api/test/samo-transport-failures.int-spec.ts`, `apps/api/test/supplier-error-log.int-spec.ts`

**Interfaces:**
- Consumes (часть 1): `SamoTransport`, `SupplierError`, `SupplierErrorCode`, `FakeSamoServer`, `SuppliersService`; (Task 1): `LOGGED_SUPPLIER_ERROR_CODES`, `LoggedSupplierErrorCode`; (Task 2): `SupplierErrorStore`, `SupplierErrorRecord`, `supplierErrors`.
- Produces: `SupplierFailure`, `SupplierFailureListener`, `SupplierErrorLogLimits`, `SUPPLIER_ERROR_LOG_LIMITS` (`flushMs` 1 000, `batch` 200, `maxPending` 2 000, `warnEveryMs` 60 000, `shutdownMs` 5 000), `SUPPLIER_ERROR_LOG_OPTIONS`, `SupplierErrorLogLogger`, `SupplierErrorLog` (`record(supplierId, failure)`, `flush()`, `onApplicationShutdown()`), `markHandled(error)`, `wasHandled(error)`; `SamoTransportOptions.onFailure`; `SuppliersModule` экспортирует ещё `SupplierErrorStore`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/suppliers/supplier-error-log.spec.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SUPPLIER_ERROR_LOG_LIMITS,
  SupplierErrorLog,
  type SupplierErrorLogLimits,
  type SupplierFailure,
} from './supplier-error-log.js';
import type { SupplierErrorRecord, SupplierErrorStore } from './supplier-error-store.js';

const SUPPLIER = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const AT = new Date('2026-10-08T05:00:00.000Z');

const failure = (overrides: Partial<SupplierFailure> = {}): SupplierFailure => ({
  action: 'SearchTour_PRICES',
  code: 'timeout',
  samoCode: undefined,
  httpStatus: undefined,
  detail: 'no complete answer within 15000 ms',
  durationMs: 15_000.4,
  occurredAt: AT,
  ...overrides,
});

/** A store that keeps what it is given, can be made to fail, and counts statements at a time. */
function fakeStore() {
  const batches: SupplierErrorRecord[][] = [];
  let failing = false;
  let running = 0;
  let maxRunning = 0;
  const store = {
    insert: vi.fn(async (records: readonly SupplierErrorRecord[]) => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      if (failing) throw new Error('connect ECONNREFUSED 127.0.0.1:5432');
      batches.push([...records]);
      return records.length;
    }),
  };
  return {
    store: store as unknown as SupplierErrorStore,
    insert: store.insert,
    batches,
    rows: () => batches.flat(),
    fail: (value: boolean) => {
      failing = value;
    },
    maxRunning: () => maxRunning,
  };
}

function fakeLogger() {
  const warnings: { fields: Record<string, unknown>; message: string }[] = [];
  return {
    warnings,
    warn: (fields: Record<string, unknown>, message: string) => warnings.push({ fields, message }),
  };
}

const quick = (limits: Partial<SupplierErrorLogLimits> = {}) => ({
  flushMs: 10,
  batch: 3,
  maxPending: 10,
  warnEveryMs: 60_000,
  shutdownMs: 1_000,
  ...limits,
});

describe('SupplierErrorLog', () => {
  const logs: SupplierErrorLog[] = [];
  const create = (store: SupplierErrorStore, logger = fakeLogger(), limits = quick()) => {
    const log = new SupplierErrorLog(store, logger, limits);
    logs.push(log);
    return log;
  };

  afterEach(async () => {
    for (const log of logs.splice(0)) await log.onApplicationShutdown();
  });

  it('writes a failure a moment later, not while the request fails', async () => {
    const fake = fakeStore();
    const log = create(fake.store);

    log.record(SUPPLIER, failure({ samoCode: 101, httpStatus: 200 }));

    expect(fake.insert).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(fake.rows()).toHaveLength(1));
    expect(fake.rows()[0]).toEqual({
      supplierId: SUPPLIER,
      action: 'SearchTour_PRICES',
      code: 'timeout',
      samoCode: 101,
      httpStatus: 200,
      detail: 'no complete answer within 15000 ms',
      durationMs: 15_000,
      occurredAt: AT,
    });
  });

  it('leaves out an empty answer: it is not a failure', async () => {
    const fake = fakeStore();
    const log = create(fake.store);

    log.record(SUPPLIER, failure({ code: 'no_results', samoCode: 2 }));
    log.record(SUPPLIER, failure({ code: 'auth', detail: undefined }));
    await log.flush();

    expect(fake.rows().map((row) => [row.code, row.detail])).toEqual([['auth', null]]);
  });

  it('turns control characters into spaces, so one row cannot fail its batch', async () => {
    const fake = fakeStore();
    const log = create(fake.store);

    log.record(SUPPLIER, failure({ detail: 'bad\u0000byte\u001fhere' }));
    await log.flush();

    expect(fake.rows()[0]!.detail).toBe('bad byte here');
  });

  it('writes full batches at once, one statement at a time', async () => {
    const fake = fakeStore();
    const log = create(fake.store, fakeLogger(), quick({ flushMs: 60_000, batch: 3 }));

    for (let index = 0; index < 7; index += 1) log.record(SUPPLIER, failure());

    // The third failure starts the writing without waiting for the timer (a minute here); what
    // arrives meanwhile follows in the same run, a batch per statement.
    await vi.waitFor(() => expect(fake.rows()).toHaveLength(7));
    expect(fake.batches.map((batch) => batch.length)).toEqual([3, 3, 1]);
    expect(fake.maxRunning()).toBe(1);
  });

  it('keeps no more than its limit while the database is slow, and says how many it lost', async () => {
    const fake = fakeStore();
    const logger = fakeLogger();
    const log = create(fake.store, logger, quick({ flushMs: 60_000, batch: 100, maxPending: 4 }));

    for (let index = 0; index < 6; index += 1) log.record(SUPPLIER, failure());
    await log.flush();
    await log.onApplicationShutdown();

    expect(fake.rows()).toHaveLength(4);
    // The first loss at once; the next one within the minute when the process stops.
    expect(logger.warnings).toEqual([
      { fields: { lost: 1 }, message: 'supplier failures not recorded' },
      { fields: { lost: 1 }, message: 'supplier failures not recorded' },
    ]);
  });

  it('never fails a request when the database is down, and warns once a minute at most', async () => {
    const fake = fakeStore();
    const logger = fakeLogger();
    const log = create(fake.store, logger);
    fake.fail(true);

    for (let index = 0; index < 5; index += 1) {
      expect(() => log.record(SUPPLIER, failure())).not.toThrow();
    }
    await log.flush();
    await vi.waitFor(() => expect(fake.insert).toHaveBeenCalledTimes(2));

    expect(fake.rows()).toEqual([]);
    expect(logger.warnings).toHaveLength(1);
    expect(logger.warnings[0]!.message).toBe('supplier failures not recorded');
    expect(logger.warnings[0]!.fields).toMatchObject({ lost: 3 });
    expect(String((logger.warnings[0]!.fields['err'] as Error).message)).toContain('ECONNREFUSED');
  });

  it('records again once the database is back', async () => {
    const fake = fakeStore();
    const log = create(fake.store, fakeLogger(), quick({ batch: 1 }));
    fake.fail(true);
    log.record(SUPPLIER, failure());
    await log.flush();

    fake.fail(false);
    log.record(SUPPLIER, failure({ code: 'unavailable' }));
    await vi.waitFor(() => expect(fake.rows().map((row) => row.code)).toEqual(['unavailable']));
  });

  it('writes what is pending when the process stops, and counts what comes after', async () => {
    const fake = fakeStore();
    const logger = fakeLogger();
    const log = new SupplierErrorLog(fake.store, logger, quick({ flushMs: 60_000, batch: 100 }));

    log.record(SUPPLIER, failure());
    log.record(SUPPLIER, failure());
    await log.onApplicationShutdown();
    log.record(SUPPLIER, failure());
    await log.flush();

    expect(fake.rows()).toHaveLength(2);
    // The one after the stop is not written, but told.
    expect(logger.warnings).toEqual([
      { fields: { lost: 1 }, message: 'supplier failures not recorded' },
    ]);
  });

  it('does not let a database that never answers hold the shutdown', async () => {
    const insert = vi.fn(() => new Promise<number>(() => undefined));
    const log = new SupplierErrorLog(
      { insert } as unknown as SupplierErrorStore,
      fakeLogger(),
      quick({ shutdownMs: 50 }),
    );
    log.record(SUPPLIER, failure());

    const started = performance.now();
    await log.onApplicationShutdown();

    expect(insert).toHaveBeenCalledTimes(1);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('starts from a second, batches of 200 and two thousand pending at most', () => {
    expect(SUPPLIER_ERROR_LOG_LIMITS).toEqual({
      flushMs: 1_000,
      batch: 200,
      maxPending: 2_000,
      warnEveryMs: 60_000,
      shutdownMs: 5_000,
    });
  });
});
```

Создайте `apps/api/test/samo-transport-failures.int-spec.ts`:

```ts
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import { SAMO_TRANSPORT_DEFAULTS, SamoTransport } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierFailure } from '../src/suppliers/supplier-error-log.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

/** Obviously fake, and recognisable in anything it might leak into. */
const TOKEN = 'fake-samo-token-FAILURES-LEAKCHECK';

const quiet = { debug: () => undefined, warn: () => undefined };

/** What a call ended with: its value, or the reason it rejected. */
const outcome = (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    (value) => value,
    (reason: unknown) => reason,
  );

/** The transport tells a listener of every failed call: what the supplier error log records. */
describe('SamoTransport and the listener of failures', () => {
  let fake: FakeSamoServer;
  let failures: SupplierFailure[] = [];

  const transport = (onFailure: (failure: SupplierFailure) => void, timeoutMs?: number) =>
    new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: quiet,
      limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, ...(timeoutMs ? { timeoutMs } : {}) }),
      onFailure,
    });
  const recording = (timeoutMs?: number) =>
    transport((failure) => failures.push(failure), timeoutMs);

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
  });

  afterEach(() => {
    fake.reset();
    // Nothing the listener got holds the token or the address of the request.
    const told = JSON.stringify(failures);
    expect(told).not.toContain('LEAKCHECK');
    expect(told).not.toContain('127.0.0.1');
    failures = [];
  });

  afterAll(async () => {
    await fake.close();
  });

  it('tells what the error says, without the token', async () => {
    fake.reply('SearchTour_PRICES', {
      samoError: 101,
      message: `the range is too wide for ${TOKEN}`,
    });
    const before = Date.now();

    const error = await outcome(recording().call('SearchTour_PRICES', z.unknown()));

    expect(error).toBeInstanceOf(SupplierError);
    expect(failures).toEqual([
      {
        action: 'SearchTour_PRICES',
        code: 'narrow_range',
        samoCode: 101,
        httpStatus: 200,
        detail: 'the range is too wide for [redacted]',
        durationMs: expect.any(Number) as number,
        occurredAt: expect.any(Date) as Date,
      },
    ]);
    expect(failures[0]!.occurredAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(failures[0]!.detail).toBe((error as SupplierError).detail);
  });

  it('tells of a call that ran out of time, with how long it took', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 500 });

    await outcome(recording(100).call('SearchTour_TOWNFROMS', z.unknown()));

    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({
      action: 'SearchTour_TOWNFROMS',
      code: 'timeout',
      samoCode: undefined,
      httpStatus: undefined,
    });
    expect(failures[0]!.durationMs).toBeGreaterThanOrEqual(90);
  });

  it('tells nothing of a call that succeeded or that its caller cancelled', async () => {
    fake.reply('SearchTour_STATES', { delayMs: 500 });
    const caller = new AbortController();

    await recording().call('SearchTour_TOWNFROMS', z.unknown());
    const cancelled = outcome(
      recording().call('SearchTour_STATES', z.unknown(), {}, { signal: caller.signal }),
    );
    caller.abort(new Error('the manager left'));

    expect(await cancelled).toMatchObject({ message: 'the manager left' });
    expect(failures).toEqual([]);
  });

  it('tells nothing of a call that ran out of time waiting for its turn', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 600 });
    // One request at a time; the first call has all the time it needs, the second 150 ms.
    const timeouts = [5_000, 150];
    const oneAtATime = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: quiet,
      limits: () => ({
        ...SAMO_TRANSPORT_DEFAULTS,
        maxConcurrency: 1,
        timeoutMs: timeouts.shift() ?? 5_000,
      }),
      onFailure: (failure) => failures.push(failure),
    });

    const first = oneAtATime.call('SearchTour_TOWNFROMS', z.unknown());
    const waiting = await outcome(oneAtATime.call('SearchTour_STATES', z.unknown()));
    await first;

    // Our own queue, not the supplier: the call failed, the log is not told.
    expect(waiting).toMatchObject({ code: 'timeout', busy: true });
    expect(failures).toEqual([]);
    expect(fake.requests.map((request) => request.action)).toEqual(['SearchTour_TOWNFROMS']);
  });

  it('tells nothing of a call sent after a wait for its turn that then ran out of time', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 300 });
    fake.reply('SearchTour_STATES', { delayMs: 600 });
    // One request at a time; the second call waits about 300 ms of its 500 for the first.
    const timeouts = [5_000, 500];
    const oneAtATime = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: quiet,
      limits: () => ({
        ...SAMO_TRANSPORT_DEFAULTS,
        maxConcurrency: 1,
        timeoutMs: timeouts.shift() ?? 5_000,
      }),
      onFailure: (failure) => failures.push(failure),
    });

    const first = oneAtATime.call('SearchTour_TOWNFROMS', z.unknown());
    const late = await outcome(oneAtATime.call('SearchTour_STATES', z.unknown()));
    await first;

    // Sent, but the supplier never had the whole time: our queue (busy), the log is not told.
    expect(late).toMatchObject({ code: 'timeout', busy: true });
    expect(failures).toEqual([]);
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_TOWNFROMS',
      'SearchTour_STATES',
    ]);
  });

  it('fails the call as before when the listener throws', async () => {
    fake.reply('SearchTour_TOWNFROMS', { status: 503, raw: 'down', contentType: 'text/plain' });

    const error = await outcome(
      transport(() => {
        throw new Error('the log is broken');
      }).call('SearchTour_TOWNFROMS', z.unknown()),
    );

    expect(error).toBeInstanceOf(SupplierError);
    expect(error).toMatchObject({ code: 'unavailable', httpStatus: 503 });
  });
});
```

Создайте `apps/api/test/supplier-error-log.int-spec.ts`:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq, gte } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { supplierErrors } from '../src/db/schema.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import type { TravelSupplier } from '../src/suppliers/travel-supplier.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

/** Obviously fake, and recognisable in anything it might leak into. */
const TOKEN = 'fake-samo-token-ERRORLOG-LEAKCHECK';

/**
 * The web process with Kompas on the fake SAMO server: its failed requests land in
 * `supplier_errors`. The table is read on a pool of the test's own, which outlives the application.
 */
describe('the supplier error log in the application', () => {
  let fake: FakeSamoServer;
  let app: NestFastifyApplication;
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let kompas: TravelSupplier;
  let closed = false;
  const started = new Date();

  const rowsOf = (action: string) =>
    db
      .select()
      .from(supplierErrors)
      .where(
        and(
          eq(supplierErrors.supplierId, kompasId),
          eq(supplierErrors.action, action),
          gte(supplierErrors.occurredAt, started),
        ),
      );

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    app = await createTestApp({
      env: { SUPPLIER_1_BASE_URL: fake.baseUrl, SUPPLIER_1_API_TOKEN: TOKEN },
    });
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const service = app.get(SuppliersService);
    const state = (await service.findByCode('kompas'))!;
    kompasId = state.id;
    kompas = service.adapterFor(state)!;
  });

  afterAll(async () => {
    if (!closed) await app.close();
    // This file's rows only: the other files' failures of Kompas are not this file's to remove.
    await db
      .delete(supplierErrors)
      .where(and(eq(supplierErrors.supplierId, kompasId), gte(supplierErrors.occurredAt, started)));
    await pool.end();
    await fake.close();
  });

  it('records a failed request a moment later, without the token', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      status: 403,
      json: { error: `apiKey provided, but invalid: ${TOKEN}` },
    });

    const error: unknown = await kompas.listDepartures().then(
      () => undefined,
      (reason: unknown) => reason,
    );

    expect(error).toMatchObject({ code: 'auth' });
    await vi.waitFor(
      async () => {
        expect(await rowsOf('SearchTour_TOWNFROMS')).toHaveLength(1);
      },
      { timeout: 5_000, interval: 100 },
    );
    const [row] = await rowsOf('SearchTour_TOWNFROMS');
    expect(row).toMatchObject({ code: 'auth', httpStatus: 403, samoCode: null });
    expect(row!.durationMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(row)).not.toContain('LEAKCHECK');
    fake.reset();
  });

  it('records an answer the adapter cannot read, though the request itself succeeded', async () => {
    // Rows without an id: more unreadable rows than allowed fail the call with `unknown`.
    fake.reply('SearchTour_TOWNS', {
      json: { SearchTour_TOWNS: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] },
    });

    const error: unknown = await kompas.listResorts('2', '6').then(
      () => undefined,
      (reason: unknown) => reason,
    );

    expect(error).toMatchObject({ code: 'unknown', action: 'SearchTour_TOWNS' });
    await vi.waitFor(
      async () => {
        expect(await rowsOf('SearchTour_TOWNS')).toHaveLength(1);
      },
      { timeout: 5_000, interval: 100 },
    );
    const [row] = await rowsOf('SearchTour_TOWNS');
    expect(row).toMatchObject({ code: 'unknown', samoCode: null, httpStatus: null });
    expect(row!.detail).toMatch(/\(3 of 3 rows unreadable\)$/);
    fake.reset();
  });

  it('writes the failures still waiting when the application stops', async () => {
    fake.reply('SearchTour_STATES', { status: 500, raw: 'down', contentType: 'text/plain' });

    await kompas.listCountries('2').catch(() => undefined);
    // At once: the batch would otherwise wait up to a second for others.
    await app.close();
    closed = true;

    const rows = await rowsOf('SearchTour_STATES');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ code: 'unavailable', httpStatus: 500 });
  });
});
```

Новых тестов 19: 10 в `supplier-error-log.spec.ts`, 6 в `samo-transport-failures.int-spec.ts`, 3 в `supplier-error-log.int-spec.ts`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в трёх файлах:
- `supplier-error-log.spec.ts` не загружается: `Error: Cannot find module './supplier-error-log.js' imported from …/apps/api/src/suppliers/supplier-error-log.spec.ts`;
- `samo-transport-failures.int-spec.ts` — 2 теста: `tells what the error says, without the token` и `tells of a call that ran out of time, with how long it took` (слушатель не вызван: `failures` пуст); четыре других проходят (там слушатель и не должен быть вызван);
- `supplier-error-log.int-spec.ts` — все 3 теста: строк в `supplier_errors` нет (первые два ждут их по 5 с).

Строки `Test Files  3 failed | 100 passed (103)` и `Tests  5 failed | 1472 passed (1477)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/suppliers/supplier-error-log.ts`:

```ts
import { LOGGED_SUPPLIER_ERROR_CODES, type LoggedSupplierErrorCode } from '@amin/contracts';
import { Inject, Injectable, type OnApplicationShutdown, Optional } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { SupplierErrorCode } from './supplier-error.js';
import { type SupplierErrorRecord, SupplierErrorStore } from './supplier-error-store.js';

/** A failed request as a supplier's client reports it: the facts of its SupplierError. */
export interface SupplierFailure {
  /** The supplier's method. */
  action: string;
  code: SupplierErrorCode;
  samoCode: number | undefined;
  httpStatus: number | undefined;
  /** Already without the token (`sanitizeDetail`). */
  detail: string | undefined;
  durationMs: number;
  occurredAt: Date;
}

/** What a client calls on every failed request; it returns at once and never throws. */
export type SupplierFailureListener = (failure: SupplierFailure) => void;

/**
 * The SupplierErrors whose fate the log has had a say in: told to it by the transport, or left out
 * on purpose (a request that never left the process). `SuppliersService` records a failure the
 * adapter raises itself only when it is not here, so nothing is recorded twice.
 */
const handled = new WeakSet<object>();

export function markHandled(error: object): void {
  handled.add(error);
}

export function wasHandled(error: object): boolean {
  return handled.has(error);
}

/**
 * Control characters out of a text that goes into JSON for the database: `\u0000` is refused by
 * `jsonb` and would fail the whole batch.
 */
function printable(text: string): string {
  return [...text]
    .map((character) => (character < ' ' || character === '\u007f' ? ' ' : character))
    .join('');
}

export interface SupplierErrorLogLimits {
  /** How long a failure waits for others before the batch is written. */
  flushMs: number;
  /** Rows per statement; a full batch is written at once. */
  batch: number;
  /** Failures kept while the database is slow or down; the ones beyond are not recorded. */
  maxPending: number;
  /** At most one warning about unrecorded failures this often. */
  warnEveryMs: number;
  /** How long the shutdown waits for the last batch. */
  shutdownMs: number;
}

/**
 * Starting values: a failure reaches the list within a second; a supplier that fails every request
 * (IP not allowed yet) at a few requests per second fills a batch at most every minute. A database
 * that does not answer holds at most two thousand rows, about a megabyte.
 */
export const SUPPLIER_ERROR_LOG_LIMITS: Readonly<SupplierErrorLogLimits> = Object.freeze({
  flushMs: 1_000,
  batch: 200,
  maxPending: 2_000,
  warnEveryMs: 60_000,
  shutdownMs: 5_000,
});

/** Overrides SUPPLIER_ERROR_LOG_LIMITS (tests). */
export const SUPPLIER_ERROR_LOG_OPTIONS = Symbol('SUPPLIER_ERROR_LOG_OPTIONS');

/** Where the log warns; PinoLogger fits it. */
export interface SupplierErrorLogLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

const LOGGED = new Set<string>(LOGGED_SUPPLIER_ERROR_CODES);

const isLogged = (code: SupplierErrorCode): code is LoggedSupplierErrorCode => LOGGED.has(code);

/**
 * Records every failed request to a supplier in `supplier_errors`, for the «Ошибки» section,
 * without ever slowing or failing the request: `record` only puts the failure in memory and
 * returns; the rows are written in batches, one statement at a time, at most a second later (or at
 * once when a batch is full). `no_results` is not a failure and is not recorded.
 *
 * When the database is slow or down, failures wait up to `maxPending`; a batch the database refuses
 * is dropped, not retried (the next one is tried a second later), and what was not recorded is
 * counted and reported in one warning a minute at most — the requests themselves go on as before,
 * and their own log line (`supplier request failed`) still has every failure. The last batch is
 * written when the process stops (`onApplicationShutdown`: the HTTP server has drained, and the
 * database pool, a global module's, closes after this non-global one). A failure after that — in
 * the worker, a job finishing its last requests while the queue stops, up to 15 s — is not
 * recorded but counted in the warning; its log line remains.
 */
@Injectable()
export class SupplierErrorLog implements OnApplicationShutdown {
  readonly #limits: SupplierErrorLogLimits;
  #pending: SupplierErrorRecord[] = [];
  #timer: NodeJS.Timeout | undefined;
  #flushing: Promise<void> | undefined;
  #closed = false;
  /** Failures not recorded since the last warning. */
  #lost = 0;
  #lastWarningAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly store: SupplierErrorStore,
    @InjectPinoLogger(SupplierErrorLog.name) private readonly logger: SupplierErrorLogLogger,
    @Optional() @Inject(SUPPLIER_ERROR_LOG_OPTIONS) limits?: Partial<SupplierErrorLogLimits>,
  ) {
    this.#limits = { ...SUPPLIER_ERROR_LOG_LIMITS, ...limits };
  }

  /** A failure of the supplier `supplierId`; returns at once, never throws. */
  record(supplierId: string, failure: SupplierFailure): void {
    if (!isLogged(failure.code)) return;
    if (this.#closed) {
      // In the worker a job may finish its last requests while the queue stops, after the log
      // closed: counted and told, not written.
      this.#lost += 1;
      this.#warn(undefined);
      return;
    }
    if (this.#pending.length >= this.#limits.maxPending) {
      this.#lost += 1;
      this.#warn(undefined);
      return;
    }
    this.#pending.push({
      supplierId,
      action: printable(failure.action),
      code: failure.code,
      samoCode: failure.samoCode ?? null,
      httpStatus: failure.httpStatus ?? null,
      detail: failure.detail === undefined ? null : printable(failure.detail),
      durationMs: Math.max(0, Math.round(failure.durationMs)),
      occurredAt: failure.occurredAt,
    });
    if (this.#pending.length >= this.#limits.batch) {
      this.#cancelTimer();
      void this.flush();
    } else {
      this.#schedule();
    }
  }

  /** Writes what is pending now; resolves when it is written or dropped. Never rejects. */
  flush(): Promise<void> {
    this.#flushing ??= this.#drain().finally(() => {
      this.#flushing = undefined;
      if (this.#pending.length > 0) this.#schedule();
    });
    return this.#flushing;
  }

  async onApplicationShutdown(): Promise<void> {
    this.#closed = true;
    this.#cancelTimer();
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.#limits.shutdownMs);
    });
    // The last rows wait for the database a few seconds at most: shutdown must not hang on it.
    await Promise.race([this.flush(), late]);
    clearTimeout(timer);
    // Left over when the time ran out or the database refused a batch: nothing writes them now.
    this.#lost += this.#pending.splice(0).length;
    // Whatever was lost since the last warning is told once more, whatever the interval.
    if (this.#lost > 0) {
      this.#lastWarningAt = Number.NEGATIVE_INFINITY;
      this.#warn(undefined);
    }
  }

  async #drain(): Promise<void> {
    while (this.#pending.length > 0) {
      const batch = this.#pending.splice(0, this.#limits.batch);
      try {
        await this.store.insert(batch);
      } catch (error) {
        this.#lost += batch.length;
        this.#warn(error);
        // The database is likely down: the rest waits for the next try a `flushMs` later.
        return;
      }
    }
  }

  #schedule(): void {
    if (this.#timer !== undefined || this.#flushing !== undefined || this.#closed) return;
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      void this.flush();
    }, this.#limits.flushMs);
    // A pending batch alone does not keep the process alive; shutdown writes it.
    this.#timer.unref();
  }

  #cancelTimer(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  #warn(error: unknown): void {
    const now = performance.now();
    if (now - this.#lastWarningAt < this.#limits.warnEveryMs) return;
    this.#lastWarningAt = now;
    this.logger.warn(
      { lost: this.#lost, ...(error === undefined ? {} : { err: error }) },
      'supplier failures not recorded',
    );
    this.#lost = 0;
  }
}
```

Замените содержимое `apps/api/src/suppliers/samo/samo-transport.ts` целиком на:

```ts
import type { ReadableStreamReadResult } from 'node:stream/web';
import { SETTINGS } from '@amin/contracts';
import type * as z from 'zod';
import type { SupplierCredentials } from '../../config/config.js';
import { ConcurrencyLimit } from '../concurrency-limit.js';
import { sanitizeDetail, SupplierError, type SupplierErrorCode } from '../supplier-error.js';
import { markHandled, type SupplierFailureListener } from '../supplier-error-log.js';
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
  /**
   * Time for the call, waiting for a free slot included. A call that had to wait and then ran out
   * of time fails with `timeout` marked `busy`: the supplier did not get the whole time.
   */
  timeoutMs: number;
  /** Requests to this supplier at a time, per process. */
  maxConcurrency: number;
  /** Longest answer read, in bytes; a longer one is cut off and fails. */
  maxResponseBytes: number;
}

/** Bytes in a mebibyte, the unit of the answer-size setting. */
export const MEBIBYTE = 1024 * 1024;

/**
 * Starting values (stage 2 plan, sections 7–8): the defaults of the «Поиск» settings, taken from
 * the settings registry and put in the units of the transport. In the application SuppliersService
 * replaces them with the settings in force: a reference answer or a page of prices comes well
 * within the timeout; the default number of requests at a time is the conservative share of a
 * supplier whose limits are not published; a whole directory's hotels (`SearchTour_HOTELS`, no
 * paging) can run to megabytes, so the cap is generous and only stops a runaway answer.
 */
export const SAMO_TRANSPORT_DEFAULTS: Readonly<SamoTransportLimits> = Object.freeze({
  timeoutMs: SETTINGS['search.supplierTimeoutSeconds'].default * 1_000,
  maxConcurrency: SETTINGS['search.supplierConcurrency'].default,
  maxResponseBytes: SETTINGS['search.supplierMaxResponseMebibytes'].default * MEBIBYTE,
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
  /**
   * Told of every failed call that reached the supplier (not of a call its caller cancelled, nor of
   * one that failed before it was sent, nor of a `busy` timeout, spent in our own queue for a free
   * slot), after the log line and before the call rejects: the supplier error log
   * (SupplierErrorLog). It must return at once; whatever it throws is ignored, so it can never
   * change how the call ends.
   */
  onFailure?: SupplierFailureListener;
}

/** Method parameters; values are sent as given, so dates and flags arrive already encoded. */
export type SamoParams = Readonly<Record<string, string | number>>;

export interface SamoCallOptions {
  /** Cancels the call; a cancelled call rejects with this signal's reason. */
  signal?: AbortSignal;
  /**
   * The least time for this call: a method known to answer slowly (a whole directory of hotels,
   * no paging) gets this much, or the transport's time when that is longer. The wait for a free
   * slot still counts.
   */
  minTimeoutMs?: number;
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
  readonly #onFailure: SupplierFailureListener | undefined;

  constructor(options: SamoTransportOptions) {
    this.supplierCode = options.supplierCode;
    this.#credentials = options.credentials;
    this.#logger = options.logger;
    this.#limits = options.limits ?? (() => SAMO_TRANSPORT_DEFAULTS);
    this.#onFailure = options.onFailure;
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
    // Whether the call found every slot taken, and when it got one (undefined: never sent).
    let queuedAt: number | undefined;
    let sentAt: number | undefined;
    const fields = () => ({
      supplier: this.supplierCode,
      action,
      // Names only: values can be personal (tourists' ages) and are never logged.
      params: Object.keys(params),
      durationMs: Math.round(performance.now() - started),
    });
    try {
      const limits = await untilAborted(Promise.resolve(this.#limits()), options.signal);
      timeoutMs = Math.max(options.minTimeoutMs ?? 0, limits.timeoutMs);
      // Started before the wait for a slot: waiting counts against the time limit.
      deadline = AbortSignal.timeout(timeoutMs);
      const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
      // Built (and its parameter names checked) before the wait: a bad name fails at once.
      const url = this.#url(action, params);
      this.#limit.setMax(limits.maxConcurrency);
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
    } catch (error) {
      if (options.signal?.aborted) {
        this.#logger.debug({ ...fields(), outcome: 'cancelled' }, 'supplier request cancelled');
        throw options.signal.reason;
      }
      const timedOutAfterMs = deadline?.aborted ? timeoutMs : undefined;
      const failure =
        timedOutAfterMs !== undefined && queuedAt !== undefined
          ? this.#busy(
              action,
              timedOutAfterMs,
              sentAt === undefined ? undefined : sentAt - queuedAt,
            )
          : this.#toSupplierError(action, error, timedOutAfterMs);
      // A busy timeout is our own queue, not the supplier's failure: logged as such, so an error
      // journal can leave it out of the supplier's record.
      this.#logger.warn(
        {
          ...fields(),
          outcome: failure.busy ? 'busy' : 'failed',
          code: failure.code,
          busy: failure.busy,
          samoCode: failure.samoCode,
          httpStatus: failure.httpStatus,
          detail: failure.detail,
        },
        failure.busy
          ? 'supplier request not answered in time: our own requests held its slots'
          : 'supplier request failed',
      );
      // The error log hears of what the supplier did: not of a call never sent, nor of a busy one.
      if (sentAt !== undefined && !failure.busy) {
        this.#report(failure, Math.round(performance.now() - started));
      }
      // Either way the log has had its say: SuppliersService must not record it again.
      markHandled(failure);
      throw failure;
    }
  }

  /** Tells the listener of failures, if there is one; nothing it does reaches the caller. */
  #report(failure: SupplierError, durationMs: number): void {
    if (this.#onFailure === undefined) return;
    try {
      this.#onFailure({
        action: failure.action,
        code: failure.code,
        samoCode: failure.samoCode,
        httpStatus: failure.httpStatus,
        detail: failure.detail,
        durationMs,
        occurredAt: new Date(),
      });
    } catch {
      // The record of a failure must never become a failure of its own.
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

  /**
   * The time limit ran out for a call that had to wait for a slot: still waiting (`waitedMs`
   * undefined), or sent after `waitedMs` of waiting, with less than the whole time left.
   */
  #busy(action: string, timeoutMs: number, waitedMs: number | undefined): SupplierError {
    return new SupplierError({
      code: 'timeout',
      action,
      busy: true,
      detail:
        waitedMs === undefined
          ? `no free slot within ${timeoutMs} ms`
          : `no complete answer within ${timeoutMs} ms, ${Math.round(waitedMs)} ms of it waiting for a free slot`,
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
 * up does not wait for the limits (a settings read), nor for a request it shares with others.
 */
export function untilAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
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
import { MEBIBYTE, SamoTransport, type SamoTransportLimits } from './samo/samo-transport.js';
import { markHandled, SupplierErrorLog, wasHandled } from './supplier-error-log.js';
import { SupplierError } from './supplier-error.js';
import type { TravelSupplier } from './travel-supplier.js';

/** Log context of the supplier clients' lines (one per request). */
export const SUPPLIER_CLIENT_LOG_CONTEXT = 'SupplierClient';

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

/** A supplier that can be searched now, with its adapter. */
export interface SearchableSupplier {
  supplier: SupplierState;
  adapter: TravelSupplier;
}

/**
 * The suppliers of the database paired with their credentials from the environment. Rows are read
 * on every call (an administrator can switch a supplier off at any time); an adapter is made once
 * per supplier and process and kept, so its limit on requests at a time holds for the whole
 * process, and it takes its limits from the settings on every request (supplierLimits). Every
 * failed request goes to the supplier error log (SupplierErrorLog, the «Ошибки» section). The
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
    private readonly errorLog: SupplierErrorLog,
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
   * The suppliers a search asks, in their order: switched on, configured, with an adapter that
   * searches. The search and the lists of its form (`GET /api/search/options`) both take them from
   * here, so the form never offers what the search would not ask.
   */
  async searchable(): Promise<SearchableSupplier[]> {
    const searchable: SearchableSupplier[] = [];
    for (const supplier of await this.list()) {
      if (!supplier.enabled) continue;
      const adapter = this.adapterFor(supplier);
      if (adapter?.capabilities.has('search')) searchable.push({ supplier, adapter });
    }
    return searchable;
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
    const adapter = this.#logged(supplier, this.#createAdapter(supplier, credentials));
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
            onFailure: (failure) => {
              this.errorLog.record(supplier.id, failure);
            },
          }),
        );
    }
  }

  /**
   * The adapter as the application calls it: a failure the adapter raises itself after the
   * transport's call succeeded — an answer whose rows it cannot read (`unknown`) — goes to the error
   * log too. The transport's own failures are there already (`wasHandled`); `bad_request` the
   * adapter raises refuses our own input before any request and is not the supplier's failure.
   */
  #logged(supplier: SupplierState, adapter: TravelSupplier): TravelSupplier {
    const errorLog = this.errorLog;
    return new Proxy(adapter, {
      get(target, property, receiver) {
        const value: unknown = Reflect.get(target, property, receiver);
        if (typeof value !== 'function') return value;
        const method = value as (...args: unknown[]) => unknown;
        return (...args: unknown[]): unknown => {
          const started = performance.now();
          const result = method.apply(target, args);
          if (!(result instanceof Promise)) return result;
          return result.catch((error: unknown) => {
            if (error instanceof SupplierError && error.code === 'unknown' && !wasHandled(error)) {
              markHandled(error);
              errorLog.record(supplier.id, {
                action: error.action,
                code: error.code,
                samoCode: error.samoCode,
                httpStatus: error.httpStatus,
                detail: error.detail,
                durationMs: performance.now() - started,
                occurredAt: new Date(),
              });
            }
            throw error;
          });
        };
      },
    });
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

Замените содержимое `apps/api/src/suppliers/suppliers.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { SupplierErrorLog } from './supplier-error-log.js';
import { SupplierErrorStore } from './supplier-error-store.js';
import { SuppliersService } from './suppliers.service.js';

/**
 * Suppliers and their adapters, for the web role (search, the admin panel) and the worker
 * (catalog sync) alike, with the log of their failed requests (both roles make requests). The
 * routes of the «Поставщики» section are SuppliersAdminModule's (web only); the «Ошибки» section
 * reads the log through SupplierErrorStore.
 */
@Module({
  providers: [SuppliersService, SupplierErrorStore, SupplierErrorLog],
  exports: [SuppliersService, SupplierErrorStore],
})
export class SuppliersModule {}
```

С этой задачи интеграционные тесты, в которых поставщик отвечает ошибкой через приложение (поиск, синхронизация каталога), тоже оставляют строки Kompas и Crystal Bay в `supplier_errors` базы прогона; тесты этой части смотрят только на свои строки (свой поставщик или время начала файла).

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  103 passed (103)` и `Tests  1487 passed (1487)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  103 passed (103)` и `Tests  1487 passed (1487)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(suppliers): record every failed supplier request, off the request's path" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Очистка старых сбоев

Сбои старше 30 дней удаляются пачками в задаче `cleanup.run`.

**Files:**
- Create: `apps/api/src/suppliers/supplier-error-retention.ts`
- Modify: `apps/api/src/worker/cleanup.service.ts` (весь файл: вызов очистки сбоев, поле `supplierErrors` результата)
- Test: `apps/api/test/supplier-error-retention.int-spec.ts`

**Interfaces:**
- Consumes (этап 1): `CleanupService`, `Db`; (Task 2): `supplierErrors`.
- Produces: `SUPPLIER_ERROR_RETENTION_DAYS` (30), `SUPPLIER_ERROR_RETENTION_BATCH` (5 000), `SUPPLIER_ERROR_RETENTION_MAX_BATCHES` (20), `SupplierErrorRetentionLimits`, `removeOldSupplierErrors(db, now, limits?): Promise<number>`; `CleanupResult.supplierErrors`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/supplier-error-retention.int-spec.ts`:

```ts
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { supplierErrors, suppliers } from '../src/db/schema.js';
import {
  removeOldSupplierErrors,
  SUPPLIER_ERROR_RETENTION_BATCH,
  SUPPLIER_ERROR_RETENTION_DAYS,
  SUPPLIER_ERROR_RETENTION_MAX_BATCHES,
} from '../src/suppliers/supplier-error-retention.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('the retention of supplier errors', () => {
  let pool: pg.Pool;
  let db: Db;
  let supplierId: string;

  /** A failure of the test's supplier `daysAgo` days before `now`; returns its id. */
  const seed = async (now: Date, daysAgo: number): Promise<string> => {
    const [row] = await db
      .insert(supplierErrors)
      .values({
        supplierId,
        action: 'SearchTour_PRICES',
        code: 'timeout',
        durationMs: 15_000,
        occurredAt: new Date(now.getTime() - daysAgo * DAY_MS),
      })
      .returning({ id: supplierErrors.id });
    return row!.id;
  };
  const left = async (ids: string[]) =>
    (
      await db
        .select({ id: supplierErrors.id })
        .from(supplierErrors)
        .where(inArray(supplierErrors.id, ids))
    ).map((row) => row.id);

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  beforeEach(async () => {
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-retention', name: 'Test Retention', adapter: 'samo', envIndex: 9 })
      .returning({ id: suppliers.id });
    supplierId = row!.id;
  });

  // The supplier's errors go with it (ON DELETE CASCADE).
  afterEach(async () => {
    await db.delete(suppliers).where(eq(suppliers.code, 'test-retention'));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('removes the failures older than 30 days and keeps the rest', async () => {
    const now = new Date();
    const old = await seed(now, SUPPLIER_ERROR_RETENTION_DAYS + 1);
    const older = await seed(now, SUPPLIER_ERROR_RETENTION_DAYS + 40);
    const kept = await seed(now, SUPPLIER_ERROR_RETENTION_DAYS - 1);
    const fresh = await seed(now, 0);

    const removed = await removeOldSupplierErrors(db, now);

    expect(removed).toBe(2);
    expect((await left([old, older, kept, fresh])).sort()).toEqual([kept, fresh].sort());
  });

  it('removes them in batches, oldest first, and no more batches than a run allows', async () => {
    const now = new Date();
    const ids: string[] = [];
    for (let day = 0; day < 5; day += 1) {
      ids.push(await seed(now, SUPPLIER_ERROR_RETENTION_DAYS + 10 - day));
    }

    expect(await removeOldSupplierErrors(db, now, { batch: 2, maxBatches: 2 })).toBe(4);
    // The newest of the five is the one left for the next run.
    expect(await left(ids)).toEqual([ids[4]]);
    expect(await removeOldSupplierErrors(db, now, { batch: 2, maxBatches: 2 })).toBe(1);
    expect(await left(ids)).toEqual([]);
  });

  it('keeps each run bounded: 5 000 rows a statement, twenty statements a run', () => {
    expect(SUPPLIER_ERROR_RETENTION_BATCH).toBe(5_000);
    expect(SUPPLIER_ERROR_RETENTION_MAX_BATCHES).toBe(20);
  });

  it('is part of the cleanup job', async () => {
    const now = new Date();
    const old = await seed(now, SUPPLIER_ERROR_RETENTION_DAYS + 1);
    const lines: { fields: unknown; message: string }[] = [];
    const logger = {
      info: (fields: unknown, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;

    const result = await new CleanupService(db, logger).run(now);

    expect(await left([old])).toEqual([]);
    expect(result.supplierErrors).toBeGreaterThanOrEqual(1);
    expect(lines).toEqual([{ fields: result, message: 'cleanup done' }]);
  });
});
```

Тестов 4.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. Не загружается только `supplier-error-retention.int-spec.ts`: `Error: Cannot find module '../src/suppliers/supplier-error-retention.js' imported from …/apps/api/test/supplier-error-retention.int-spec.ts`. Строки `Test Files  1 failed | 103 passed (104)` и `Tests  1487 passed (1487)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/suppliers/supplier-error-retention.ts`:

```ts
import { asc, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { supplierErrors } from '../db/schema.js';

/** Failed requests to suppliers are kept this long (stage 2 plan, section 7). */
export const SUPPLIER_ERROR_RETENTION_DAYS = 30;

/**
 * How much one cleanup removes: SUPPLIER_ERROR_RETENTION_BATCH rows per statement, at most
 * SUPPLIER_ERROR_RETENTION_MAX_BATCHES statements per run (100 000 rows). The cleanup runs every
 * 15 minutes, so even a supplier failing every request for weeks is caught up within a few runs,
 * and no statement comes near the statement timeout.
 */
export const SUPPLIER_ERROR_RETENTION_BATCH = 5_000;
export const SUPPLIER_ERROR_RETENTION_MAX_BATCHES = 20;

export interface SupplierErrorRetentionLimits {
  batch: number;
  maxBatches: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the failures older than SUPPLIER_ERROR_RETENTION_DAYS, oldest first, in bounded batches
 * picked by `supplier_errors_occurred_at_idx`. Returns how many rows went.
 */
export async function removeOldSupplierErrors(
  db: Db,
  now: Date,
  limits: SupplierErrorRetentionLimits = {
    batch: SUPPLIER_ERROR_RETENTION_BATCH,
    maxBatches: SUPPLIER_ERROR_RETENTION_MAX_BATCHES,
  },
): Promise<number> {
  const before = new Date(now.getTime() - SUPPLIER_ERROR_RETENTION_DAYS * DAY_MS);
  let removed = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = db
      .select({ id: supplierErrors.id })
      .from(supplierErrors)
      .where(lt(supplierErrors.occurredAt, before))
      .orderBy(asc(supplierErrors.occurredAt))
      .limit(limits.batch);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result = await db.delete(supplierErrors).where(inArray(supplierErrors.id, old));
    const count = result.rowCount ?? 0;
    removed += count;
    if (count < limits.batch) break;
  }
  return removed;
}
```

Замените содержимое `apps/api/src/worker/cleanup.service.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { eq, lt, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { LOGIN_WINDOW_MS } from '../auth/login-attempts.service.js';
import { SESSION_ABSOLUTE_MS } from '../auth/sessions.service.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { loginAttempts, managers, managerSessions } from '../db/schema.js';
import { removeOldSearches } from '../search/search-retention.js';
import { removeOldSupplierErrors } from '../suppliers/supplier-error-retention.js';

export interface CleanupResult {
  loginAttempts: number;
  sessions: number;
  /** Searches older than 30 days removed, and their offers. */
  searches: number;
  offers: number;
  /** Failed requests to suppliers older than 30 days removed. */
  supplierErrors: number;
}

/**
 * Removes what the sign-in part leaves behind: login attempts older than the window they are
 * counted over, and sessions that are expired, older than the absolute limit, or belong to a
 * deactivated manager. Two statements; at the sizes the sign-in limits allow, scanning both tables
 * every 15 minutes is cheap, so no index is added for these predicates. Then the searches older
 * than 30 days with their offers, in bounded batches (`removeOldSearches`), and the failed
 * requests to suppliers older than 30 days (`removeOldSupplierErrors`).
 */
@Injectable()
export class CleanupService {
  constructor(
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CleanupService.name) private readonly logger: PinoLogger,
  ) {}

  async run(now = new Date()): Promise<CleanupResult> {
    const attemptsBefore = new Date(now.getTime() - LOGIN_WINDOW_MS);
    const createdBefore = new Date(now.getTime() - SESSION_ABSOLUTE_MS);
    const deletedAttempts = await this.db
      .delete(loginAttempts)
      .where(lt(loginAttempts.createdAt, attemptsBefore));
    const inactiveManagers = this.db
      .select({ id: managers.id })
      .from(managers)
      .where(eq(managers.active, false));
    const deletedSessions = await this.db
      .delete(managerSessions)
      .where(
        or(
          lt(managerSessions.expiresAt, now),
          lt(managerSessions.createdAt, createdBefore),
          sql`${managerSessions.managerId} IN ${inactiveManagers}`,
        ),
      );
    const removedSearches = await removeOldSearches(this.db, now);
    const removedSupplierErrors = await removeOldSupplierErrors(this.db, now);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result: CleanupResult = {
      loginAttempts: deletedAttempts.rowCount ?? 0,
      sessions: deletedSessions.rowCount ?? 0,
      ...removedSearches,
      supplierErrors: removedSupplierErrors,
    };
    this.logger.info(result, 'cleanup done');
    return result;
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  104 passed (104)` и `Tests  1491 passed (1491)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  104 passed (104)` и `Tests  1491 passed (1491)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(errors): remove supplier errors older than 30 days in the cleanup job" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Задачи очереди `dead-letter`

`DeadLetterJobs`: страница задач из таблицы pg-boss со сводкой данных без персональных данных, число задач по очередям, перезапуск (`redrive`) и удаление.

**Files:**
- Create: `apps/api/src/queue/dead-letter-jobs.ts`
- Test: `apps/api/test/dead-letter-jobs.int-spec.ts`

**Interfaces:**
- Consumes (этап 1): `QUEUE`, `DEAD_LETTER_QUEUE`, `PGBOSS_SCHEMA`, `Db`, `InjectDb`; (часть 1): `suppliers`; (Task 1): `DEAD_LETTER_MAX_FIELDS`, `DeadLetterJob`, `DeadLetterJobsQuery`, `DeadLetterJobsResponse`, `DeadLetterSource`, `RedriveOutcome`; (Task 2): `microsOf`, `olderThan`, `readTimeCursor`, `writeTimeCursor`.
- Produces: `DeadLetterJobs` (`page(query)`, `sources()`, `redrive(id, actorId): Promise<RedriveOutcome>`, `remove(id, actorId): Promise<boolean>`).

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/dead-letter-jobs.int-spec.ts`:

```ts
import { randomBytes, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { DeadLetterJobs } from '../src/queue/dead-letter-jobs.js';
import { QUEUE } from '../src/queue/queue.module.js';
import { DEAD_LETTER_QUEUE } from '../src/queue/queues.js';
import { createTestApp } from './support/create-test-app.js';

/** Queues of this file only: the database is shared by the files of a run. */
const runId = randomBytes(3).toString('hex');
const PLAIN = `test.dead-plain-${runId}`;
const SINGLE = `test.dead-single-${runId}`;
const GONE = `test.dead-gone-${runId}`;
const ACTOR = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const PHONE = '+996555123456';

describe('DeadLetterJobs', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let boss: PgBoss;
  let jobs: DeadLetterJobs;
  let kompasId: string;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];

  /**
   * Puts a job in `queue`, takes it and fails it there: with no retries left, pg-boss copies it to
   * the dead-letter queue. Returns its id in the dead-letter queue.
   */
  const deadLetter = async (
    queue: string,
    data: object,
    error: object,
    options: { singletonKey?: string } = {},
  ): Promise<string> => {
    const sourceId = await boss.send(queue, data, options);
    const [job] = await boss.fetch(queue);
    expect(job?.id).toBe(sourceId);
    await boss.fail(queue, job!.id, error);
    const { rows } = await db.execute<{ id: string }>(
      sql`SELECT id FROM pgboss.job WHERE name = ${DEAD_LETTER_QUEUE} AND source_id = ${sourceId}::uuid`,
    );
    expect(rows).toHaveLength(1);
    return rows[0]!.id;
  };
  const listed = async (source: string) =>
    (await jobs.page({ source, limit: 200 })).jobs.map((job) => job.id);

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    boss = app.get<PgBoss>(QUEUE);
    const logger = {
      info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;
    jobs = new DeadLetterJobs(db, boss, logger);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
    await boss.createQueue(PLAIN, { retryLimit: 0, deadLetter: DEAD_LETTER_QUEUE });
    await boss.createQueue(SINGLE, {
      retryLimit: 0,
      deadLetter: DEAD_LETTER_QUEUE,
      policy: 'exclusive',
    });
    await boss.createQueue(GONE, { retryLimit: 0, deadLetter: DEAD_LETTER_QUEUE });
  });

  afterAll(async () => {
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${DEAD_LETTER_QUEUE} AND source_name IN (${PLAIN}, ${SINGLE}, ${GONE})`,
    );
    for (const queue of [PLAIN, SINGLE, GONE]) await boss.deleteQueue(queue);
    await app.close();
  });

  it('lists the jobs that failed for good, newest first, with their queue, error and attempts', async () => {
    const first = await deadLetter(
      PLAIN,
      { supplierId: kompasId },
      {
        name: 'SupplierError',
        message: 'supplier request failed: auth',
        stack: 'at sync (x.ts:1)',
      },
    );
    const second = await deadLetter(
      PLAIN,
      { supplierId: kompasId },
      { value: { message: 'job timed out' } },
    );

    const page = await jobs.page({ source: PLAIN, limit: 50 });

    expect(page.jobs.map((job) => job.id).slice(0, 2)).toEqual([second, first]);
    const [timedOut, refused] = page.jobs;
    expect(refused).toMatchObject({
      source: PLAIN,
      attempts: 1,
      error: { name: 'SupplierError', message: 'supplier request failed: auth' },
      data: [{ key: 'supplierId', value: kompasId, label: 'Kompas' }],
      moreFields: 0,
      redriveConflict: false,
    });
    expect(timedOut!.error).toEqual({ name: null, message: 'job timed out' });
    expect(Date.parse(refused!.failedAt)).toBeLessThanOrEqual(Date.parse(timedOut!.failedAt));
    expect(Date.parse(refused!.keepUntil)).toBeGreaterThan(Date.now() + 300 * 24 * 60 * 60 * 1000);
    expect(JSON.stringify(page)).not.toContain('at sync');
  });

  it('shows of the data only its keys and the values that are ids', async () => {
    const personal = await deadLetter(
      PLAIN,
      { phone: PHONE, text: 'Здравствуйте', count: 3, nested: { phone: PHONE }, messageId: ACTOR },
      { message: 'send failed' },
    );
    const wide = await deadLetter(
      PLAIN,
      Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`k${index + 10}`, index])),
      { message: 'too wide' },
    );

    const page = await jobs.page({ source: PLAIN, limit: 50 });

    const shown = page.jobs.find((job) => job.id === personal)!;
    expect(shown.data).toEqual([
      { key: 'count', value: null, label: null },
      { key: 'messageId', value: ACTOR, label: null },
      { key: 'nested', value: null, label: null },
      { key: 'phone', value: null, label: null },
      { key: 'text', value: null, label: null },
    ]);
    expect(JSON.stringify(page)).not.toContain(PHONE);
    expect(JSON.stringify(page)).not.toContain('Здравствуйте');
    const cut = page.jobs.find((job) => job.id === wide)!;
    expect(cut.data.map((field) => field.key)).toEqual(
      Array.from({ length: 10 }, (_, index) => `k${index + 10}`),
    );
    expect(cut.moreFields).toBe(2);
  });

  it('pages with the cursor and lists one queue', async () => {
    const all = await listed(PLAIN);
    expect(all.length).toBeGreaterThanOrEqual(4);

    const seen: string[] = [];
    let before: string | undefined;
    do {
      const page = await jobs.page({ source: PLAIN, limit: 3, before });
      seen.push(...page.jobs.map((job) => job.id));
      before = page.nextBefore ?? undefined;
    } while (before !== undefined);

    expect(seen).toEqual(all);
    const everything = await jobs.page({ limit: 200 });
    expect(everything.jobs.some((job) => job.source === PLAIN)).toBe(true);
  });

  it('counts the jobs by the queue they came from', async () => {
    const sources = await jobs.sources();

    expect(sources).toContainEqual({ name: PLAIN, count: (await listed(PLAIN)).length });
    const counts = sources.map((source) => source.count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });

  it('sends a job back to its queue as a new job, once', async () => {
    const data = { supplierId: kompasId, attempt: 'redrive' };
    const id = await deadLetter(PLAIN, data, { message: 'supplier down' });

    expect(await jobs.redrive(id, ACTOR)).toBe('redriven');
    expect(await jobs.redrive(id, ACTOR)).toBe('gone');

    expect(await listed(PLAIN)).not.toContain(id);
    const waiting = await boss.findJobs(PLAIN, { data, queued: true });
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ state: 'created', data });
    expect(lines).toContainEqual({
      fields: { jobId: id, queue: PLAIN, outcome: 'redriven', managerId: ACTOR },
      message: 'dead-letter job redriven',
    });
    await boss.deleteJob(PLAIN, waiting[0]!.id);
  });

  it('leaves a job its queue may hold only once while it holds one, and sends it later', async () => {
    const id = await deadLetter(
      SINGLE,
      { supplierId: kompasId },
      { message: 'refused' },
      { singletonKey: kompasId },
    );
    const blocking = await boss.send(SINGLE, { supplierId: kompasId }, { singletonKey: kompasId });

    expect(await jobs.redrive(id, ACTOR)).toBe('conflict');
    const [held] = (await jobs.page({ source: SINGLE, limit: 50 })).jobs;
    expect(held).toMatchObject({ id, redriveConflict: true, error: { message: 'refused' } });

    await boss.deleteJob(SINGLE, blocking!);
    expect(await jobs.redrive(id, ACTOR)).toBe('redriven');
    expect(await listed(SINGLE)).toEqual([]);
    const waiting = await boss.findJobs(SINGLE, { key: kompasId, queued: true });
    expect(waiting).toHaveLength(1);
    await boss.deleteJob(SINGLE, waiting[0]!.id);
  });

  it('leaves a job whose queue no longer exists', async () => {
    const id = await deadLetter(GONE, {}, { message: 'lost' });
    await boss.deleteQueue(GONE);

    expect(await jobs.redrive(id, ACTOR)).toBe('unroutable');
    expect(await listed(GONE)).toEqual([id]);
    await boss.createQueue(GONE, { retryLimit: 0, deadLetter: DEAD_LETTER_QUEUE });
  });

  it('deletes a job for good, once', async () => {
    const id = await deadLetter(PLAIN, {}, { message: 'not needed' });

    expect(await jobs.remove(id, ACTOR)).toBe(true);
    expect(await jobs.remove(id, ACTOR)).toBe(false);

    expect(await listed(PLAIN)).not.toContain(id);
    expect(lines).toContainEqual({
      fields: { jobId: id, queue: PLAIN, deleted: true, managerId: ACTOR },
      message: 'dead-letter job deleted',
    });
  });

  it('has nothing to do with a job it does not have', async () => {
    const unknown = randomUUID();

    expect(await jobs.redrive(unknown, ACTOR)).toBe('gone');
    expect(await jobs.remove(unknown, ACTOR)).toBe(false);
  });
});
```

Тестов 9. Задачи попадают в `dead-letter` так же, как у worker: тест ставит задачу в свою очередь без повторов, берёт её (`fetch`) и проваливает (`fail`) — pg-boss web-процесса делает это без запуска, как и `send`.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. Не загружается только `dead-letter-jobs.int-spec.ts`: `Error: Cannot find module '../src/queue/dead-letter-jobs.js' imported from …/apps/api/test/dead-letter-jobs.int-spec.ts`. Строки `Test Files  1 failed | 104 passed (105)` и `Tests  1491 passed (1491)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/queue/dead-letter-jobs.ts`:

```ts
import {
  DEAD_LETTER_MAX_FIELDS,
  type DeadLetterJob,
  type DeadLetterJobsQuery,
  type DeadLetterJobsResponse,
  type DeadLetterSource,
  type RedriveOutcome,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { inArray, type SQL, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { PgBoss } from 'pg-boss';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { suppliers } from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';
import { PGBOSS_SCHEMA } from './pgboss-sql.js';
import { QUEUE } from './queue.module.js';
import { DEAD_LETTER_QUEUE } from './queues.js';

/** pg-boss's tables (migration 0003); the schema name is a constant of ours, never input. */
const JOB_TABLE = sql.raw(`${PGBOSS_SCHEMA}.job`);
const QUEUE_TABLE = sql.raw(`${PGBOSS_SCHEMA}.queue`);
/** The longest error message shown; a stack is never read. */
const MAX_MESSAGE_LENGTH = 1_000;
const MAX_NAME_LENGTH = 200;
const MAX_KEY_LENGTH = 100;
/** A value of a job's data is shown only when it is an id. */
const UUID_PATTERN = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

interface JobRow extends Record<string, unknown> {
  id: string;
  source_name: string | null;
  // Timestamps come as text: drizzle's node-postgres session turns pg's date parsers off.
  created_on: string;
  source_created_on: string | null;
  source_retry_count: number | null;
  keep_until: string;
  error_name: string | null;
  error_message: string | null;
  /** `[key, id or null]` for the first DEAD_LETTER_MAX_FIELDS keys, in key order. */
  fields: [string, string | null][];
  field_count: number;
  redrive_conflict: boolean;
  micros: string;
}

interface FoundJob extends Record<string, unknown> {
  state: string;
  source_name: string | null;
  routable: boolean;
}

/**
 * The dead-letter queue as the «Ошибки» section shows it: jobs that failed for good, newest first,
 * read straight from pg-boss's job table (pg-boss has no paged listing), and the two things an
 * administrator does with one — send it back to its queue (`redrive`, pg-boss's own) or delete it.
 *
 * A job's data is never shown as it is: it can hold personal data (a phone number, the text of a
 * message, from stage 3 on). The listing takes from the database only the top-level keys and the
 * values that are ids; everything else stays in the database.
 */
@Injectable()
export class DeadLetterJobs {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(QUEUE) private readonly boss: PgBoss,
    @InjectPinoLogger(DeadLetterJobs.name) private readonly logger: PinoLogger,
  ) {}

  /** A page of the dead-letter queue, newest first; `nextBefore` is null on the last page. */
  async page(query: DeadLetterJobsQuery): Promise<DeadLetterJobsResponse> {
    const cursor = query.before === undefined ? undefined : readTimeCursor(query.before);
    const conditions: SQL[] = [sql`j.name = ${DEAD_LETTER_QUEUE}`];
    if (query.source !== undefined) conditions.push(sql`j.source_name = ${query.source}`);
    if (cursor !== undefined) conditions.push(olderThan(sql`j.created_on`, sql`j.id`, cursor));
    const { rows } = await this.db.execute<JobRow>(sql`
      SELECT j.id, j.source_name, j.created_on, j.source_created_on, j.source_retry_count,
        j.keep_until,
        left(o.error ->> 'name', ${MAX_NAME_LENGTH}) AS error_name,
        left(coalesce(
          o.error ->> 'message',
          o.error -> 'value' ->> 'message',
          CASE WHEN jsonb_typeof(o.error -> 'value') = 'string' THEN o.error ->> 'value' END,
          CASE WHEN jsonb_typeof(o.error) = 'string' THEN o.error #>> '{}' END
        ), ${MAX_MESSAGE_LENGTH}) AS error_message,
        (
          SELECT coalesce(jsonb_agg(jsonb_build_array(
            left(f.key, ${MAX_KEY_LENGTH}),
            CASE WHEN jsonb_typeof(f.value) = 'string' AND f.value #>> '{}' ~* ${UUID_PATTERN}
              THEN lower(f.value #>> '{}') END
          ) ORDER BY f.key), '[]'::jsonb)
          FROM (
            SELECT key, value FROM jsonb_each(o.object) ORDER BY key LIMIT ${DEAD_LETTER_MAX_FIELDS}
          ) f
        ) AS fields,
        (SELECT count(*)::int FROM jsonb_object_keys(o.object)) AS field_count,
        (j.state = 'failed' AND j.output ->> 'reason' = 'redrive_conflict') IS TRUE
          AS redrive_conflict,
        ${microsOf(sql`j.created_on`)} AS micros
      FROM ${JOB_TABLE} j
      CROSS JOIN LATERAL (
        SELECT
          -- A job failed by an earlier redrive keeps its own error in source_output.
          coalesce(j.source_output, j.output) AS error,
          CASE WHEN jsonb_typeof(j.data) = 'object' THEN j.data ELSE '{}'::jsonb END AS object
      ) o
      WHERE ${sql.join(conditions, sql` AND `)}
      ORDER BY j.created_on DESC, j.id DESC
      LIMIT ${query.limit + 1}
    `);
    const page = rows.slice(0, query.limit);
    const labels = await this.#labels(page);
    const last = page.at(-1);
    return {
      jobs: page.map((row): DeadLetterJob => ({
        id: row.id,
        source: row.source_name,
        failedAt: new Date(row.created_on).toISOString(),
        firstQueuedAt:
          row.source_created_on === null ? null : new Date(row.source_created_on).toISOString(),
        attempts: row.source_retry_count === null ? null : row.source_retry_count + 1,
        error: { name: row.error_name, message: row.error_message },
        data: row.fields.map(([key, value]) => ({
          key,
          value,
          label: value === null ? null : (labels.get(value) ?? null),
        })),
        moreFields: Math.max(0, row.field_count - row.fields.length),
        redriveConflict: row.redrive_conflict,
        keepUntil: new Date(row.keep_until).toISOString(),
      })),
      nextBefore:
        rows.length > query.limit && last !== undefined
          ? writeTimeCursor({ micros: last.micros, id: last.id })
          : null,
    };
  }

  /** How many jobs wait in the dead-letter queue, by the queue they came from, most first. */
  async sources(): Promise<DeadLetterSource[]> {
    const { rows } = await this.db.execute<{ name: string | null; count: number }>(sql`
      SELECT source_name AS name, count(*)::int AS count
      FROM ${JOB_TABLE}
      WHERE name = ${DEAD_LETTER_QUEUE}
      GROUP BY source_name
      ORDER BY count(*) DESC, source_name
    `);
    return rows;
  }

  /**
   * Sends the job back to the queue it came from as a new job (pg-boss `redrive`), at most once:
   * a second call finds nothing and answers `gone`. A job an earlier redrive could not move (its
   * queue held a job it may hold once) is made a candidate again first (pg-boss `retry`).
   */
  async redrive(id: string, actorId: string): Promise<RedriveOutcome> {
    let job: FoundJob | undefined;
    // `failed`: the line is written whatever happens, also when pg-boss throws.
    let outcome: RedriveOutcome | 'failed' = 'failed';
    try {
      job = await this.#find(id);
      if (!job) outcome = 'gone';
      else if (!job.routable) outcome = 'unroutable';
      else {
        if (job.state === 'failed') await this.boss.retry(DEAD_LETTER_QUEUE, id);
        const moved = await this.boss.redrive(DEAD_LETTER_QUEUE, { ids: [id], limit: 1 });
        // Nothing moved. pg-boss skips a job another redrive holds (`SKIP LOCKED`), so the job is
        // read again after that statement is done (`FOR UPDATE`): gone — the other one moved it;
        // still here — its queue refused it (pg-boss marks it `redrive_conflict`).
        outcome = moved > 0 ? 'redriven' : (await this.#find(id, true)) ? 'conflict' : 'gone';
      }
      return outcome;
    } finally {
      this.logger.info(
        { jobId: id, queue: job?.source_name ?? null, outcome, managerId: actorId },
        'dead-letter job redriven',
      );
    }
  }

  /** Deletes the job for good; false when there is no such job (already redriven or deleted). */
  async remove(id: string, actorId: string): Promise<boolean> {
    const { rows } = await this.db.execute<{ source_name: string | null }>(sql`
      DELETE FROM ${JOB_TABLE}
      WHERE name = ${DEAD_LETTER_QUEUE} AND id = ${id}::uuid
      RETURNING source_name
    `);
    const deleted = rows.length > 0;
    this.logger.info(
      { jobId: id, queue: rows[0]?.source_name ?? null, deleted, managerId: actorId },
      'dead-letter job deleted',
    );
    return deleted;
  }

  /** The job in the dead-letter queue; `wait`: after any statement that holds it is done. */
  async #find(id: string, wait = false): Promise<FoundJob | undefined> {
    const { rows } = await this.db.execute<FoundJob>(sql`
      SELECT j.state, j.source_name, (q.name IS NOT NULL) AS routable
      FROM ${JOB_TABLE} j
      LEFT JOIN ${QUEUE_TABLE} q ON q.name = j.source_name
      WHERE j.name = ${DEAD_LETTER_QUEUE} AND j.id = ${id}::uuid
      ${wait ? sql`FOR UPDATE OF j` : sql``}
    `);
    return rows[0];
  }

  /** The names of the suppliers among the ids the page shows. */
  async #labels(rows: readonly JobRow[]): Promise<Map<string, string>> {
    const ids = [...new Set(rows.flatMap((row) => row.fields.flatMap(([, value]) => value ?? [])))];
    if (ids.length === 0) return new Map();
    const found = await this.db
      .select({ id: suppliers.id, name: suppliers.name })
      .from(suppliers)
      .where(inArray(suppliers.id, ids));
    return new Map(found.map((row) => [row.id, row.name]));
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  105 passed (105)` и `Tests  1500 passed (1500)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  105 passed (105)` и `Tests  1500 passed (1500)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(queue): list, redrive and delete the jobs of the dead-letter queue" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: HTTP API раздела «Ошибки»

`ErrorLogController` для администраторов: сводка, два списка, перезапуск и удаление задачи; `ErrorLogModule` в web.

**Files:**
- Create: `apps/api/src/error-log/error-log.controller.ts`, `apps/api/src/error-log/error-log.module.ts`
- Modify: `apps/api/src/web.module.ts` (весь файл: `ErrorLogModule`)
- Test: `apps/api/test/error-log-api.int-spec.ts`

**Interfaces:**
- Consumes (этап 1): `Roles`, `CurrentAuth`, `AuthContext`, `ZodValidationPipe`; (Tasks 1–5): `SupplierErrorsQuerySchema`, `DeadLetterJobsQuerySchema`, ответы, `SupplierErrorStore`, `DeadLetterJobs`.
- Produces: `ErrorLogController` (`GET /api/errors/summary`, `GET /api/errors/suppliers`, `GET /api/errors/jobs`, `POST /api/errors/jobs/:id/redrive`, `DELETE /api/errors/jobs/:id`), `ErrorLogModule`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/error-log-api.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import {
  ApiErrorSchema,
  DeadLetterJobsResponseSchema,
  DeleteDeadLetterJobResponseSchema,
  ErrorLogSummarySchema,
  RedriveResponseSchema,
  SupplierErrorsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { QUEUE } from '../src/queue/queue.module.js';
import { DEAD_LETTER_QUEUE } from '../src/queue/queues.js';
import { SupplierErrorStore } from '../src/suppliers/supplier-error-store.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

type Method = 'GET' | 'POST' | 'DELETE';

const runId = randomBytes(3).toString('hex');
/** A queue of this file only, whose failed jobs land in the dead-letter queue. */
const QUEUE_NAME = `test.errors-api-${runId}`;
const MISSING = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const HOUR_MS = 60 * 60 * 1000;

describe('the «Ошибки» routes', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let boss: PgBoss;
  let admin: SignedInManager;
  let supplierId: string;

  const call = (method: Method, url: string, cookie: string | undefined) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
    });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  /** A job of the test queue that failed for good; its id in the dead-letter queue. */
  const deadLetter = async (data: object): Promise<string> => {
    const sourceId = await boss.send(QUEUE_NAME, data);
    const [job] = await boss.fetch(QUEUE_NAME);
    await boss.fail(QUEUE_NAME, job!.id, { name: 'Error', message: 'it broke' });
    const { rows } = await db.execute<{ id: string }>(
      sql`SELECT id FROM pgboss.job WHERE name = ${DEAD_LETTER_QUEUE} AND source_id = ${sourceId}::uuid`,
    );
    return rows[0]!.id;
  };

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: log.destination });
    db = app.get<Db>(DATABASE);
    boss = app.get<PgBoss>(QUEUE);
    admin = await signIn(app, { role: 'admin' });
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-errors-api', name: 'Test Errors API', adapter: 'samo', envIndex: 9 })
      .returning({ id: suppliers.id });
    supplierId = row!.id;
    const now = Date.now();
    await app.get(SupplierErrorStore).insert(
      [3, 2, 1].map((hoursAgo, index) => ({
        supplierId,
        action: 'SearchTour_PRICES',
        code: index === 2 ? ('auth' as const) : ('timeout' as const),
        samoCode: null,
        httpStatus: index === 2 ? 403 : null,
        detail: null,
        durationMs: 100,
        occurredAt: new Date(now - hoursAgo * HOUR_MS),
      })),
    );
    await boss.createQueue(QUEUE_NAME, { retryLimit: 0, deadLetter: DEAD_LETTER_QUEUE });
  });

  afterAll(async () => {
    await db.delete(suppliers).where(eq(suppliers.code, 'test-errors-api'));
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${DEAD_LETTER_QUEUE} AND source_name = ${QUEUE_NAME}`,
    );
    await boss.deleteQueue(QUEUE_NAME);
    await app.close();
  });

  describe('access', () => {
    const routes: [Method, string][] = [
      ['GET', '/errors/summary'],
      ['GET', '/errors/suppliers'],
      ['GET', '/errors/jobs'],
      ['POST', `/errors/jobs/${MISSING}/redrive`],
      ['DELETE', `/errors/jobs/${MISSING}`],
    ];

    it.each(routes)('%s %s needs a session', async (method, url) => {
      const res = await call(method, url, undefined);

      expect(res.statusCode).toBe(401);
    });

    it.each(routes)('%s %s is refused to a manager without the admin role', async (method, url) => {
      const manager = await signIn(app, { role: 'manager' });

      const res = await call(method, url, manager.cookie);

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('FORBIDDEN');
    });

    it('refuses a redrive sent from another site', async () => {
      const id = await deadLetter({ attempt: 'cross-site' });

      const res = await app.inject({
        method: 'POST',
        url: `/api/errors/jobs/${id}/redrive`,
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      const left = DeadLetterJobsResponseSchema.parse(
        (await call('GET', `/errors/jobs?source=${QUEUE_NAME}`, admin.cookie)).json(),
      );
      expect(left.jobs.map((job) => job.id)).toContain(id);
    });
  });

  it('GET /api/errors/summary counts the failures of each supplier and the waiting jobs', async () => {
    await deadLetter({ attempt: 'summary' });

    const res = await call('GET', '/errors/summary', admin.cookie);

    expect(res.statusCode).toBe(200);
    const summary = ErrorLogSummarySchema.parse(res.json());
    expect(summary.suppliers.find((entry) => entry.supplierId === supplierId)).toMatchObject({
      code: 'test-errors-api',
      lastDay: 3,
      latest: { code: 'auth', action: 'SearchTour_PRICES' },
    });
    const source = summary.jobs.sources.find((entry) => entry.name === QUEUE_NAME);
    expect(source?.count).toBeGreaterThanOrEqual(1);
    expect(summary.jobs.total).toBe(
      summary.jobs.sources.reduce((sum, entry) => sum + entry.count, 0),
    );
  });

  it('GET /api/errors/suppliers lists the failures newest first, a page at a time', async () => {
    const first = SupplierErrorsResponseSchema.parse(
      (
        await call('GET', `/errors/suppliers?supplierId=${supplierId}&limit=2`, admin.cookie)
      ).json(),
    );
    const second = SupplierErrorsResponseSchema.parse(
      (
        await call(
          'GET',
          `/errors/suppliers?supplierId=${supplierId}&limit=2&before=${first.nextBefore}`,
          admin.cookie,
        )
      ).json(),
    );
    const auth = SupplierErrorsResponseSchema.parse(
      (
        await call('GET', `/errors/suppliers?supplierId=${supplierId}&code=auth`, admin.cookie)
      ).json(),
    );

    expect(first.entries.map((entry) => entry.code)).toEqual(['auth', 'timeout']);
    expect(first.entries[0]).toMatchObject({ supplierName: 'Test Errors API', httpStatus: 403 });
    expect(second.entries.map((entry) => entry.code)).toEqual(['timeout']);
    expect(second.nextBefore).toBeNull();
    expect(auth.entries).toHaveLength(1);
  });

  it.each([
    ['a page of nothing', '?limit=0', ['limit']],
    ['an empty answer as a code', '?code=no_results', ['code']],
    ['a cursor of its own making', '?before=yesterday', ['before']],
    ['a supplier by its name', '?supplierId=kompas', ['supplierId']],
  ])('GET /api/errors/suppliers refuses %s', async (_case, query, path) => {
    const res = await call('GET', `/errors/suppliers${query}`, admin.cookie);

    expect(res.statusCode).toBe(400);
    const error = errorOf(res);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.issues?.map((issue) => issue.path)).toContainEqual(path);
  });

  it('GET /api/errors/jobs lists the jobs of a queue that failed for good', async () => {
    const id = await deadLetter({ attempt: 'list' });

    const res = await call('GET', `/errors/jobs?source=${QUEUE_NAME}&limit=1`, admin.cookie);

    expect(res.statusCode).toBe(200);
    const page = DeadLetterJobsResponseSchema.parse(res.json());
    expect(page.jobs).toEqual([
      expect.objectContaining({
        id,
        source: QUEUE_NAME,
        error: { name: 'Error', message: 'it broke' },
        data: [{ key: 'attempt', value: null, label: null }],
      }),
    ]);
    expect(page.nextBefore).not.toBeNull();
  });

  it('POST /api/errors/jobs/:id/redrive sends the job back once, and says who did it', async () => {
    const id = await deadLetter({ attempt: 'redrive' });

    const first = await call('POST', `/errors/jobs/${id}/redrive`, admin.cookie);
    const again = await call('POST', `/errors/jobs/${id}/redrive`, admin.cookie);

    expect(first.statusCode).toBe(200);
    expect(RedriveResponseSchema.parse(first.json())).toEqual({ outcome: 'redriven' });
    expect(RedriveResponseSchema.parse(again.json())).toEqual({ outcome: 'gone' });
    const waiting = await boss.findJobs(QUEUE_NAME, { data: { attempt: 'redrive' }, queued: true });
    expect(waiting).toHaveLength(1);
    const line = log
      .entries()
      .find((entry) => entry['msg'] === 'dead-letter job redriven' && entry['jobId'] === id);
    expect(line).toMatchObject({
      level: 30,
      queue: QUEUE_NAME,
      outcome: 'redriven',
      managerId: admin.manager.id,
    });
    await boss.deleteJob(QUEUE_NAME, waiting[0]!.id);
  });

  it('DELETE /api/errors/jobs/:id deletes the job once', async () => {
    const id = await deadLetter({ attempt: 'delete' });

    const first = await call('DELETE', `/errors/jobs/${id}`, admin.cookie);
    const again = await call('DELETE', `/errors/jobs/${id}`, admin.cookie);

    expect(first.statusCode).toBe(200);
    expect(DeleteDeadLetterJobResponseSchema.parse(first.json())).toEqual({ deleted: true });
    expect(DeleteDeadLetterJobResponseSchema.parse(again.json())).toEqual({ deleted: false });
  });

  it.each([
    ['POST', '/errors/jobs/42/redrive'],
    ['DELETE', '/errors/jobs/42'],
  ] as const)('%s %s refuses an id that is not a UUID', async (method, url) => {
    const res = await call(method, url, admin.cookie);

    expect(res.statusCode).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_FAILED');
  });
});
```

Тестов 22: 6 `it` и `it.each` по 5 маршрутам дважды, 4 неверным запросам и 2 неверным адресам.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. В `error-log-api.int-spec.ts` падают все 22 теста: маршрутов `/api/errors/…` ещё нет, на каждый запрос — 404 `NOT_FOUND` (а не 401, 403, 200 или 400). Строки `Test Files  1 failed | 105 passed (106)` и `Tests  22 failed | 1500 passed (1522)`. Один из 22 падает на разборе ответа схемой контракта (`ZodError`), а не на проверке статуса — тоже из-за 404.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/error-log/error-log.controller.ts`:

```ts
import {
  type DeadLetterJobsQuery,
  DeadLetterJobsQuerySchema,
  type DeadLetterJobsResponse,
  type DeleteDeadLetterJobResponse,
  type ErrorLogSummary,
  type RedriveResponse,
  type SupplierErrorsQuery,
  SupplierErrorsQuerySchema,
  type SupplierErrorsResponse,
} from '@amin/contracts';
import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { DeadLetterJobs } from '../queue/dead-letter-jobs.js';
import { SupplierErrorStore } from '../suppliers/supplier-error-store.js';

/** An id that is not a UUID is a malformed request (400), not a missing job. */
const IdSchema = z.uuid().transform((id) => id.toLowerCase());

/**
 * The «Ошибки» section (spec, section 9, `GET /errors`): administrators only. Failed requests to
 * suppliers and the jobs of the dead-letter queue, with their redrive and deletion. Stages 3–4
 * add the failures of message delivery and of the AI's tools as lists of their own here.
 */
@Controller('errors')
@Roles('admin')
export class ErrorLogController {
  constructor(
    private readonly supplierErrors: SupplierErrorStore,
    private readonly deadLetter: DeadLetterJobs,
  ) {}

  /** What the tabs count: each supplier's failures of the last day, the waiting jobs by queue. */
  @Get('summary')
  async summary(): Promise<ErrorLogSummary> {
    const [suppliers, sources] = await Promise.all([
      this.supplierErrors.summary(),
      this.deadLetter.sources(),
    ]);
    return {
      suppliers,
      jobs: { total: sources.reduce((sum, source) => sum + source.count, 0), sources },
    };
  }

  @Get('suppliers')
  suppliers(
    @Query(new ZodValidationPipe(SupplierErrorsQuerySchema)) query: SupplierErrorsQuery,
  ): Promise<SupplierErrorsResponse> {
    return this.supplierErrors.page(query);
  }

  @Get('jobs')
  jobs(
    @Query(new ZodValidationPipe(DeadLetterJobsQuerySchema)) query: DeadLetterJobsQuery,
  ): Promise<DeadLetterJobsResponse> {
    return this.deadLetter.page(query);
  }

  /** Sends the job back to its queue; repeating it is harmless (`gone`). */
  @Post('jobs/:id/redrive')
  @HttpCode(HttpStatus.OK)
  async redrive(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<RedriveResponse> {
    return { outcome: await this.deadLetter.redrive(id, auth.manager.id) };
  }

  /** Deletes the job for good; repeating it is harmless (`deleted: false`). */
  @Delete('jobs/:id')
  async remove(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DeleteDeadLetterJobResponse> {
    return { deleted: await this.deadLetter.remove(id, auth.manager.id) };
  }
}
```

Создайте `apps/api/src/error-log/error-log.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { DeadLetterJobs } from '../queue/dead-letter-jobs.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { ErrorLogController } from './error-log.controller.js';

/**
 * The «Ошибки» section, for administrators: web only. The supplier error log is written by both
 * processes (SuppliersModule); the dead-letter queue is pg-boss's, read through the web's boss,
 * which never starts but reads and moves jobs like any client.
 */
@Module({
  imports: [SuppliersModule],
  controllers: [ErrorLogController],
  providers: [DeadLetterJobs],
})
export class ErrorLogModule {}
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
import { ErrorLogModule } from './error-log/error-log.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { loggerModule } from './logging/logger.js';
import { ManagersModule } from './managers/managers.module.js';
import { QueueModule } from './queue/queue.module.js';
import { SearchModule } from './search/search.module.js';
import { SettingsAdminModule } from './settings/settings-admin.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SuppliersAdminModule } from './suppliers/suppliers-admin.module.js';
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
        SuppliersAdminModule,
        SearchModule,
        ErrorLogModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

Worker раздела не получает: сбои он пишет через `SuppliersModule` (Task 3), а список и действия — только в web.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  106 passed (106)` и `Tests  1522 passed (1522)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  106 passed (106)` и `Tests  1522 passed (1522)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(errors): the error log routes for administrators" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 7: Раздел «Ошибки» в админке

Пункт меню для администратора, страница с вкладками «Поставщики» и «Задачи», подтверждение перезапуска и удаления, тексты; страница грузится при первом открытии. README: раздел «Ошибки», строки в «Очереди задач», «Поставщиках» и «Админке».

**Files:**
- Create: `apps/admin/src/api/error-log.ts`, `apps/admin/src/error-log/use-error-log.ts`, `apps/admin/src/error-log/error-log-text.ts`, `apps/admin/src/error-log/supplier-errors-tab.tsx`, `apps/admin/src/error-log/dead-letter-tab.tsx`, `apps/admin/src/pages/errors-page.tsx`
- Modify: `apps/admin/src/app.tsx` (весь файл: маршрут `/errors` через `lazySection`), `apps/admin/src/layout/app-layout.tsx` (весь файл: пункт меню), `apps/admin/src/i18n/ru.ts` (весь файл: блок `errorLog`)
- Modify: `README.md` (весь файл: раздел «Ошибки», строки в «Очереди задач», «Поставщиках» и «Админке»)
- Test: `apps/admin/src/error-log/error-log-text.spec.ts`, `apps/admin/src/pages/errors-page.spec.tsx`

**Interfaces:**
- Consumes (этап 1): `apiRequest`, `errorMessage`, `formatDateTime`, `RequireRole`, `mockFetch`, `renderApp`; (часть 5): `lazySection`; (Task 1): схемы и типы `error-log.ts`, `SUPPLIER_ERROR_KINDS`; (Task 6): маршруты.
- Produces: `getErrorLogSummary`, `listSupplierErrors`, `listDeadLetterJobs`, `redriveJob`, `deleteJob`, `SupplierErrorsFilter`, `DeadLetterJobsFilter`; `ERROR_LOG_KEY`, `useErrorLogSummary`, `useSupplierErrors`, `useDeadLetterJobs`, `useRedriveJob`, `useDeleteJob`; `supplierErrorLabel`, `supplierErrorHint`, `queueLabel`, `formatDuration`; `SupplierErrorsTab`, `DeadLetterTab`, `ErrorsPage`; тексты `errorLog.*` (в том числе `errorLog.codes.<код>.label` и `.hint` для всех кодов ошибок поставщика).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/error-log/error-log-text.spec.ts`:

```ts
import { SUPPLIER_ERROR_KINDS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import {
  formatDuration,
  queueLabel,
  supplierErrorHint,
  supplierErrorLabel,
} from './error-log-text.js';

const i18n = createI18n();
const t = i18n.t;

describe('the texts of the «Ошибки» section', () => {
  it.each(SUPPLIER_ERROR_KINDS)('says in plain words what %s means', (code) => {
    expect(i18n.exists(`errorLog.codes.${code}.label`)).toBe(true);
    expect(i18n.exists(`errorLog.codes.${code}.hint`)).toBe(true);
    expect(supplierErrorLabel(code, t)).not.toBe(supplierErrorHint(code, t));
  });

  it('names the queues of the application by what their jobs do, and others by their name', () => {
    expect(queueLabel('catalog.sync', t)).toBe('Обновление каталога поставщика');
    expect(queueLabel('catalog.sync-all', t)).toBe('Ежедневное обновление каталогов');
    expect(queueLabel('cleanup.run', t)).toBe('Очистка старых данных');
    expect(queueLabel('message.send', t)).toBe('message.send');
    expect(queueLabel('toString', t)).toBe('toString');
    expect(queueLabel(null, t)).toBe('Неизвестная очередь');
  });

  it('shows how long a request took in seconds', () => {
    expect(formatDuration(1234, t)).toBe('1,2 с');
    expect(formatDuration(15_000, t)).toBe('15 с');
  });
});
```

Создайте `apps/admin/src/pages/errors-page.spec.tsx`:

```tsx
import type {
  DeadLetterJob,
  DeadLetterJobsResponse,
  ErrorLogSummary,
  SupplierErrorEntry,
  SupplierErrorsResponse,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01';
const CRYSTAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02';
const JOB_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01';
const AT = '2026-10-08T05:00:00.000Z';
const CURSOR = `1791435600000000_${'019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01'}`;

const SUMMARY: ErrorLogSummary = {
  suppliers: [
    {
      supplierId: KOMPAS,
      code: 'kompas',
      name: 'Kompas',
      lastDay: 3,
      latest: { code: 'auth', action: 'SearchTour_TOWNFROMS', detail: null, occurredAt: AT },
    },
    { supplierId: CRYSTAL, code: 'crystalbay', name: 'Crystal Bay', lastDay: 0, latest: null },
  ],
  jobs: { total: 2, sources: [{ name: 'catalog.sync', count: 2 }] },
};

const entry = (overrides: Partial<SupplierErrorEntry> = {}): SupplierErrorEntry => ({
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01',
  supplierId: KOMPAS,
  supplierName: 'Kompas',
  action: 'SearchTour_TOWNFROMS',
  code: 'auth',
  samoCode: null,
  httpStatus: 403,
  detail: 'blacklisted address 23.88.122.57',
  durationMs: 1234,
  occurredAt: AT,
  ...overrides,
});

const JOB: DeadLetterJob = {
  id: JOB_ID,
  source: 'catalog.sync',
  failedAt: AT,
  firstQueuedAt: AT,
  attempts: 4,
  error: { name: 'SupplierError', message: 'supplier request SearchTour_TOWNFROMS failed: auth' },
  data: [
    { key: 'phone', value: null, label: null },
    { key: 'supplierId', value: KOMPAS, label: 'Kompas' },
  ],
  moreFields: 0,
  redriveConflict: false,
  keepUntil: '2027-10-08T05:00:00.000Z',
};

function signedInAdmin(
  errors: SupplierErrorsResponse = { entries: [entry()], nextBefore: null },
  jobs: DeadLetterJobsResponse = { jobs: [JOB], nextBefore: null },
): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/errors/summary', { status: 200, body: SUMMARY });
  api.on('GET', '/errors/suppliers', { status: 200, body: errors });
  api.on('GET', '/errors/jobs', { status: 200, body: jobs });
  return api;
}

const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);
/**
 * Every address `fetch` was called with, query string included: the panel always passes it as a
 * string (api/client.ts).
 */
const urls = () => vi.mocked(fetch).mock.calls.map(([input]) => input as string);

describe('the «Ошибки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is in the menu of an administrator and shows each supplier's failures in plain words", async () => {
    signedInAdmin();
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Ошибки' }));

    expect(await screen.findByRole('heading', { name: 'Ошибки' })).toBeInTheDocument();
    const kompas = screen.getByRole('group', { name: 'Kompas' });
    expect(within(kompas).getByText('За сутки: 3')).toBeInTheDocument();
    expect(
      within(kompas).getByText(`Последний сбой: Нет доступа, ${formatDateTime(AT)}`),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Crystal Bay' })).getByText('Сбоев нет'),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Сбои запросов к поставщикам' });
    const [row] = within(table).getAllByRole('row').slice(1);
    expect(within(row!).getByText('Нет доступа')).toBeInTheDocument();
    expect(within(row!).getByText(/IP сервера не в списке разрешённых/)).toBeInTheDocument();
    expect(within(row!).getByText('SearchTour_TOWNFROMS')).toBeInTheDocument();
    expect(within(row!).getByText('blacklisted address 23.88.122.57')).toBeInTheDocument();
    expect(within(row!).getByText('HTTP 403')).toBeInTheDocument();
    expect(within(row!).getByText('1,2 с')).toBeInTheDocument();
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/errors');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ошибки' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.startsWith('GET /api/errors'))).toBe(false);
  });

  it('asks for the failures of one supplier and one code, and for older ones on request', async () => {
    signedInAdmin({ entries: [entry()], nextBefore: CURSOR });
    const { user } = renderApp('/errors');
    await screen.findByRole('table', { name: 'Сбои запросов к поставщикам' });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Поставщик' }), 'Kompas');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Что случилось' }),
      'Слишком широкий диапазон',
    );
    await waitFor(() => {
      expect(urls()).toContain(`/api/errors/suppliers?supplierId=${KOMPAS}&code=narrow_range`);
    });
    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));

    await waitFor(() => {
      expect(urls()).toContain(
        `/api/errors/suppliers?supplierId=${KOMPAS}&code=narrow_range&before=${CURSOR}`,
      );
    });
  });

  it('lists the jobs that failed for good, showing ids and hiding the rest of their data', async () => {
    signedInAdmin();
    const { user } = renderApp('/errors');

    await user.click(await screen.findByRole('tab', { name: /Задачи/ }));

    const table = await screen.findByRole('table', { name: 'Задачи, которые не выполнились' });
    const [row] = within(table).getAllByRole('row').slice(1);
    expect(within(row!).getByText('Обновление каталога поставщика')).toBeInTheDocument();
    expect(
      within(row!).getByText('supplier request SearchTour_TOWNFROMS failed: auth'),
    ).toBeInTheDocument();
    expect(within(row!).getByText('supplierId: Kompas')).toBeInTheDocument();
    expect(within(row!).getByText('phone: скрыто')).toBeInTheDocument();
    expect(within(row!).getByText('4')).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Очередь' }).querySelectorAll('option')[1],
    ).toHaveTextContent('Обновление каталога поставщика (2)');
  });

  it('sends a job back to its queue after asking, and says so', async () => {
    const api = signedInAdmin();
    api.on('POST', `/errors/jobs/${JOB_ID}/redrive`, {
      status: 200,
      body: { outcome: 'redriven' },
    });
    const { user } = renderApp('/errors');
    await user.click(await screen.findByRole('tab', { name: /Задачи/ }));
    const table = await screen.findByRole('table', { name: 'Задачи, которые не выполнились' });

    await user.click(within(table).getByRole('button', { name: 'Перезапустить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Перезапустить задачу' });
    expect(within(dialog).getByText(/Обновление каталога поставщика/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Перезапустить' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Задача перезапущена: она снова в своей очереди.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests(api, `POST /api/errors/jobs/${JOB_ID}/redrive`)).toHaveLength(1);
    await waitFor(() => {
      expect(requests(api, 'GET /api/errors/jobs').length).toBeGreaterThan(1);
    });
  });

  it('says why a job was not sent back', async () => {
    const api = signedInAdmin();
    api.on('POST', `/errors/jobs/${JOB_ID}/redrive`, {
      status: 200,
      body: { outcome: 'conflict' },
    });
    const { user } = renderApp('/errors');
    await user.click(await screen.findByRole('tab', { name: /Задачи/ }));
    const table = await screen.findByRole('table', { name: 'Задачи, которые не выполнились' });

    await user.click(within(table).getByRole('button', { name: 'Перезапустить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Перезапустить задачу' });
    await user.click(within(dialog).getByRole('button', { name: 'Перезапустить' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Не перезапущена: такая задача уже стоит в очереди.',
    );
  });

  it('deletes a job only once it is confirmed', async () => {
    const api = signedInAdmin();
    api.on('DELETE', `/errors/jobs/${JOB_ID}`, { status: 200, body: { deleted: true } });
    const { user } = renderApp('/errors');
    await user.click(await screen.findByRole('tab', { name: /Задачи/ }));
    const table = await screen.findByRole('table', { name: 'Задачи, которые не выполнились' });

    await user.click(within(table).getByRole('button', { name: 'Удалить' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Удалить задачу' })).getByRole('button', {
        name: 'Отмена',
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(requests(api, `DELETE /api/errors/jobs/${JOB_ID}`)).toHaveLength(0);

    await user.click(within(table).getByRole('button', { name: 'Удалить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Удалить задачу' });
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Задача удалена.');
    expect(requests(api, `DELETE /api/errors/jobs/${JOB_ID}`)).toHaveLength(1);
  });
});
```

Тестов 9 (2 `it` и `it.each` по 7 кодам) и 7.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в двух файлах:
- `error-log-text.spec.ts` не загружается (Vite админки пишет `Error: Failed to resolve import "./error-log-text.js" from "apps/admin/src/error-log/error-log-text.spec.ts". Does the file exist?`);
- `errors-page.spec.tsx` — все 7 тестов: в меню нет «Ошибки», а адрес `/errors` открывает «Такой страницы нет».

Строки `Test Files  2 failed | 106 passed (108)` и `Tests  7 failed | 1522 passed (1529)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/api/error-log.ts`:

```ts
import {
  type DeadLetterJobsResponse,
  DeadLetterJobsResponseSchema,
  type DeleteDeadLetterJobResponse,
  DeleteDeadLetterJobResponseSchema,
  type ErrorLogSummary,
  ErrorLogSummarySchema,
  type LoggedSupplierErrorCode,
  type RedriveResponse,
  RedriveResponseSchema,
  type SupplierErrorsResponse,
  SupplierErrorsResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

export interface SupplierErrorsFilter {
  supplierId?: string;
  code?: LoggedSupplierErrorCode;
}

export interface DeadLetterJobsFilter {
  source?: string;
}

/** `?a=1&b=2` of the values that are set; empty when none is. */
function queryString(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) params.set(name, value);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

export function getErrorLogSummary(signal?: AbortSignal): Promise<ErrorLogSummary> {
  return apiRequest('/errors/summary', { schema: ErrorLogSummarySchema, signal });
}

/** A page of the failed requests, newest first; `before`: the `nextBefore` of the previous page. */
export function listSupplierErrors(
  filter: SupplierErrorsFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<SupplierErrorsResponse> {
  return apiRequest(`/errors/suppliers${queryString({ ...filter, before })}`, {
    schema: SupplierErrorsResponseSchema,
    signal,
  });
}

/** A page of the jobs that failed for good, newest first. */
export function listDeadLetterJobs(
  filter: DeadLetterJobsFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<DeadLetterJobsResponse> {
  return apiRequest(`/errors/jobs${queryString({ ...filter, before })}`, {
    schema: DeadLetterJobsResponseSchema,
    signal,
  });
}

export function redriveJob(id: string): Promise<RedriveResponse> {
  return apiRequest(`/errors/jobs/${encodeURIComponent(id)}/redrive`, {
    method: 'POST',
    schema: RedriveResponseSchema,
  });
}

export function deleteJob(id: string): Promise<DeleteDeadLetterJobResponse> {
  return apiRequest(`/errors/jobs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: DeleteDeadLetterJobResponseSchema,
  });
}
```

Создайте `apps/admin/src/error-log/use-error-log.ts`:

```ts
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type DeadLetterJobsFilter,
  deleteJob,
  getErrorLogSummary,
  listDeadLetterJobs,
  listSupplierErrors,
  redriveJob,
  type SupplierErrorsFilter,
} from '../api/error-log.js';

/** Cache key of everything in the «Ошибки» section: an action refreshes all of it. */
export const ERROR_LOG_KEY = ['errors'] as const;

export function useErrorLogSummary() {
  return useQuery({
    queryKey: [...ERROR_LOG_KEY, 'summary'],
    queryFn: ({ signal }) => getErrorLogSummary(signal),
  });
}

/** The failed requests of the filter, page by page, newest first. */
export function useSupplierErrors(filter: SupplierErrorsFilter) {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'suppliers', filter],
    queryFn: ({ pageParam, signal }) => listSupplierErrors(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The jobs that failed for good, of the filter, page by page, newest first. */
export function useDeadLetterJobs(filter: DeadLetterJobsFilter) {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'jobs', filter],
    queryFn: ({ pageParam, signal }) => listDeadLetterJobs(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** After an action the server decides what is left: the lists and counts load again. */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ERROR_LOG_KEY });
  };
}

export function useRedriveJob() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => redriveJob(id), onSuccess: refresh });
}

export function useDeleteJob() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => deleteJob(id), onSuccess: refresh });
}
```

Создайте `apps/admin/src/error-log/error-log-text.ts`:

```ts
import type { SupplierErrorKind } from '@amin/contracts';
import type { TFunction } from 'i18next';

/** A supplier's failure in a few words (`Нет доступа`). */
export function supplierErrorLabel(code: SupplierErrorKind, t: TFunction): string {
  return t(`errorLog.codes.${code}.label`);
}

/** What the failure means and what to do about it, in a sentence or two. */
export function supplierErrorHint(code: SupplierErrorKind, t: TFunction): string {
  return t(`errorLog.codes.${code}.hint`);
}

/** The texts of the application's queues, by queue (`APP_QUEUES` of the API). */
const QUEUE_TEXTS = {
  'cleanup.run': 'cleanup',
  'catalog.sync': 'catalogSync',
  'catalog.sync-all': 'catalogSyncAll',
} as const;

const isKnownQueue = (name: string): name is keyof typeof QUEUE_TEXTS =>
  Object.hasOwn(QUEUE_TEXTS, name);

/** A queue by what its jobs do; one the panel does not know, by its name. */
export function queueLabel(name: string | null, t: TFunction): string {
  if (name === null) return t('errorLog.jobs.noSource');
  return isKnownQueue(name) ? t(`errorLog.jobs.queues.${QUEUE_TEXTS[name]}`) : name;
}

const secondsFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

/** `1234` → `1,2 с`. */
export function formatDuration(ms: number, t: TFunction): string {
  return t('errorLog.suppliers.seconds', { value: secondsFormat.format(ms / 1000) });
}
```

Создайте `apps/admin/src/error-log/supplier-errors-tab.tsx`:

```tsx
import {
  LOGGED_SUPPLIER_ERROR_CODES,
  type LoggedSupplierErrorCode,
  type SupplierErrorEntry,
  type SupplierErrorSummary,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  NativeSelect,
  Paper,
  SimpleGrid,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SupplierErrorsFilter } from '../api/error-log.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { formatDuration, supplierErrorHint, supplierErrorLabel } from './error-log-text.js';
import { useSupplierErrors } from './use-error-log.js';

const isLoggedCode = (value: string): value is LoggedSupplierErrorCode =>
  (LOGGED_SUPPLIER_ERROR_CODES as readonly string[]).includes(value);

/** A supplier at a glance: its failures of the last day and the latest one. */
function SupplierCard({ summary }: { summary: SupplierErrorSummary }) {
  const { t } = useTranslation();
  return (
    <Paper withBorder p="sm" role="group" aria-label={summary.name}>
      <Text fw={600}>{summary.name}</Text>
      <Text size="sm">{t('errorLog.suppliers.lastDay', { value: summary.lastDay })}</Text>
      <Text size="sm" c={summary.latest === null ? 'dimmed' : undefined}>
        {summary.latest === null
          ? t('errorLog.suppliers.none')
          : t('errorLog.suppliers.latest', {
              label: supplierErrorLabel(summary.latest.code, t),
              date: formatDateTime(summary.latest.occurredAt),
            })}
      </Text>
    </Paper>
  );
}

/** The supplier's own error number and the HTTP status, when there are any. */
function codes(entry: SupplierErrorEntry, t: TFunction): string {
  return [
    entry.samoCode === null
      ? undefined
      : t('errorLog.suppliers.samoCode', { code: entry.samoCode }),
    entry.httpStatus === null
      ? undefined
      : t('errorLog.suppliers.httpStatus', { status: entry.httpStatus }),
  ]
    .filter((part) => part !== undefined)
    .join(' · ');
}

/** The failed requests to suppliers, newest first, by supplier and by code. */
export function SupplierErrorsTab({ suppliers }: { suppliers: SupplierErrorSummary[] }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<SupplierErrorsFilter>({});
  const errors = useSupplierErrors(filter);

  let list: ReactNode;
  if (errors.data === undefined && !errors.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (errors.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(errors.error, t)}
        </Alert>
        <Button onClick={() => void errors.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const entries = errors.data.pages.flatMap((page) => page.entries);
    list =
      entries.length === 0 ? (
        <Text c="dimmed">{t('errorLog.suppliers.empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={800} w="100%">
            <Table striped aria-label={t('errorLog.suppliers.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('errorLog.suppliers.when')}</Table.Th>
                  <Table.Th>{t('errorLog.suppliers.supplier')}</Table.Th>
                  <Table.Th>{t('errorLog.suppliers.code')}</Table.Th>
                  <Table.Th>{t('errorLog.suppliers.action')}</Table.Th>
                  <Table.Th>{t('errorLog.suppliers.detail')}</Table.Th>
                  <Table.Th>{t('errorLog.suppliers.duration')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {entries.map((entry) => (
                  <Table.Tr key={entry.id}>
                    <Table.Td>{formatDateTime(entry.occurredAt)}</Table.Td>
                    <Table.Td>{entry.supplierName}</Table.Td>
                    <Table.Td>
                      <Text size="sm" fw={600}>
                        {supplierErrorLabel(entry.code, t)}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {supplierErrorHint(entry.code, t)}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" ff="monospace">
                        {entry.action}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {entry.detail !== null && <Text size="sm">{entry.detail}</Text>}
                      <Text size="xs" c="dimmed">
                        {codes(entry, t)}
                      </Text>
                    </Table.Td>
                    <Table.Td>{formatDuration(entry.durationMs, t)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {errors.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(errors.error, t)}
            </Alert>
          )}
          {errors.hasNextPage && (
            <Button
              variant="default"
              loading={errors.isFetchingNextPage}
              onClick={() => void errors.fetchNextPage()}
            >
              {t('errorLog.suppliers.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
        {suppliers.map((summary) => (
          <SupplierCard key={summary.supplierId} summary={summary} />
        ))}
      </SimpleGrid>
      <Group align="flex-end">
        <NativeSelect
          label={t('errorLog.suppliers.filterSupplier')}
          value={filter.supplierId ?? ''}
          data={[
            { value: '', label: t('errorLog.suppliers.all') },
            ...suppliers.map((summary) => ({ value: summary.supplierId, label: summary.name })),
          ]}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setFilter((current) => ({ ...current, supplierId: value === '' ? undefined : value }));
          }}
        />
        <NativeSelect
          label={t('errorLog.suppliers.filterCode')}
          value={filter.code ?? ''}
          data={[
            { value: '', label: t('errorLog.suppliers.all') },
            ...LOGGED_SUPPLIER_ERROR_CODES.map((code) => ({
              value: code,
              label: supplierErrorLabel(code, t),
            })),
          ]}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setFilter((current) => ({ ...current, code: isLoggedCode(value) ? value : undefined }));
          }}
        />
      </Group>
      {list}
    </Stack>
  );
}
```

Создайте `apps/admin/src/error-log/dead-letter-tab.tsx`:

```tsx
import type { DeadLetterJob, DeadLetterSource, JobDataField } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  NativeSelect,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { queueLabel } from './error-log-text.js';
import { useDeadLetterJobs, useDeleteJob, useRedriveJob } from './use-error-log.js';

type JobAction = 'redrive' | 'remove';

/** What the panel tells after an action: good news in green, the rest in yellow. */
interface Notice {
  text: string;
  done: boolean;
}

/** A field of the job's data: the name of what an id refers to, the id, or that it is hidden. */
function fieldText(field: JobDataField, t: TFunction): string {
  return `${field.key}: ${field.label ?? field.value ?? t('errorLog.jobs.hidden')}`;
}

/** Both actions change what runs, so each is confirmed first. */
function JobActionDialog({
  action,
  job,
  onClose,
  onDone,
}: {
  action: JobAction;
  job: DeadLetterJob;
  onClose: () => void;
  onDone: (notice: Notice) => void;
}) {
  const { t } = useTranslation();
  const redrive = useRedriveJob();
  const remove = useDeleteJob();
  const pending = redrive.isPending || remove.isPending;
  const failure = redrive.error ?? remove.error;

  const submit = () => {
    if (action === 'redrive') {
      redrive.mutate(job.id, {
        onSuccess: ({ outcome }) =>
          onDone({ text: t(`errorLog.jobs.outcomes.${outcome}`), done: outcome === 'redriven' }),
      });
    } else {
      remove.mutate(job.id, {
        onSuccess: ({ deleted }) =>
          onDone({
            text: t(
              deleted ? 'errorLog.jobs.outcomes.deleted' : 'errorLog.jobs.outcomes.alreadyDeleted',
            ),
            done: deleted,
          }),
      });
    }
  };

  return (
    <Modal opened onClose={onClose} title={t(`errorLog.jobs.${action}.title`)}>
      <Stack>
        <Text>{t(`errorLog.jobs.${action}.message`, { job: queueLabel(job.source, t) })}</Text>
        {failure && (
          <Alert color="red" role="alert">
            {errorMessage(failure, t)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('errorLog.jobs.cancel')}
          </Button>
          <Button
            color={action === 'remove' ? 'red' : undefined}
            loading={pending}
            onClick={submit}
          >
            {t(`errorLog.jobs.${action}.submit`)}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * The jobs that failed for good (the dead-letter queue), newest first, by the queue they came
 * from; each can be sent back to its queue or deleted.
 */
export function DeadLetterTab({ sources }: { sources: DeadLetterSource[] }) {
  const { t } = useTranslation();
  const [source, setSource] = useState<string>();
  const [acting, setActing] = useState<{ action: JobAction; job: DeadLetterJob }>();
  const [notice, setNotice] = useState<Notice>();
  const jobs = useDeadLetterJobs({ source });

  let list: ReactNode;
  if (jobs.data === undefined && !jobs.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (jobs.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(jobs.error, t)}
        </Alert>
        <Button onClick={() => void jobs.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const entries = jobs.data.pages.flatMap((page) => page.jobs);
    list =
      entries.length === 0 ? (
        <Text c="dimmed">{t('errorLog.jobs.empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={880} w="100%">
            <Table striped aria-label={t('errorLog.jobs.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('errorLog.jobs.when')}</Table.Th>
                  <Table.Th>{t('errorLog.jobs.job')}</Table.Th>
                  <Table.Th>{t('errorLog.jobs.error')}</Table.Th>
                  <Table.Th>{t('errorLog.jobs.data')}</Table.Th>
                  <Table.Th>{t('errorLog.jobs.attempts')}</Table.Th>
                  <Table.Th>{t('errorLog.jobs.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {entries.map((job) => (
                  <Table.Tr key={job.id}>
                    <Table.Td>{formatDateTime(job.failedAt)}</Table.Td>
                    <Table.Td>
                      <Text size="sm">{queueLabel(job.source, t)}</Text>
                      {job.redriveConflict && (
                        <Badge color="yellow" variant="light">
                          {t('errorLog.jobs.conflict')}
                        </Badge>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{job.error.message ?? t('errorLog.jobs.noError')}</Text>
                      {job.error.name !== null && (
                        <Text size="xs" c="dimmed">
                          {job.error.name}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {job.data.length === 0 ? (
                        <Text size="sm">{t('errorLog.jobs.noData')}</Text>
                      ) : (
                        job.data.map((field) => (
                          <Text key={field.key} size="xs">
                            {fieldText(field, t)}
                          </Text>
                        ))
                      )}
                      {job.moreFields > 0 && (
                        <Text size="xs" c="dimmed">
                          {t('errorLog.jobs.moreFields', { value: job.moreFields })}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>{job.attempts ?? '—'}</Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <Button
                          size="xs"
                          variant="subtle"
                          onClick={() => setActing({ action: 'redrive', job })}
                        >
                          {t('errorLog.jobs.redrive.open')}
                        </Button>
                        <Button
                          size="xs"
                          variant="subtle"
                          color="red"
                          onClick={() => setActing({ action: 'remove', job })}
                        >
                          {t('errorLog.jobs.remove.open')}
                        </Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {jobs.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(jobs.error, t)}
            </Alert>
          )}
          {jobs.hasNextPage && (
            <Button
              variant="default"
              loading={jobs.isFetchingNextPage}
              onClick={() => void jobs.fetchNextPage()}
            >
              {t('errorLog.jobs.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Text c="dimmed">{t('errorLog.jobs.intro')}</Text>
      <NativeSelect
        label={t('errorLog.jobs.filterQueue')}
        value={source ?? ''}
        w={360}
        data={[
          { value: '', label: t('errorLog.jobs.all') },
          // A job whose queue was not recorded cannot be picked by its queue; it shows under «Все».
          ...sources.flatMap((entry) =>
            entry.name === null
              ? []
              : [
                  {
                    value: entry.name,
                    label: t('errorLog.jobs.option', {
                      label: queueLabel(entry.name, t),
                      number: entry.count,
                    }),
                  },
                ],
          ),
        ]}
        onChange={(event) => {
          const value = event.currentTarget.value;
          setSource(value === '' ? undefined : value);
        }}
      />
      {notice && (
        <Alert
          color={notice.done ? 'green' : 'yellow'}
          role="status"
          withCloseButton
          onClose={() => setNotice(undefined)}
        >
          {notice.text}
        </Alert>
      )}
      {list}
      {acting && (
        <JobActionDialog
          key={`${acting.action}-${acting.job.id}`}
          action={acting.action}
          job={acting.job}
          onClose={() => setActing(undefined)}
          onDone={(next) => {
            setActing(undefined);
            setNotice(next);
          }}
        />
      )}
    </Stack>
  );
}
```

Создайте `apps/admin/src/pages/errors-page.tsx`:

```tsx
import { Alert, Badge, Button, Center, Loader, Stack, Tabs, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { DeadLetterTab } from '../error-log/dead-letter-tab.js';
import { SupplierErrorsTab } from '../error-log/supplier-errors-tab.js';
import { useErrorLogSummary } from '../error-log/use-error-log.js';

type Tab = 'suppliers' | 'jobs';

/**
 * The «Ошибки» section: failed requests to suppliers and jobs that failed for good, a tab each.
 * Loaded on first visit (app.tsx): its code is not in the main bundle.
 */
export function ErrorsPage() {
  const { t } = useTranslation();
  const summary = useErrorLogSummary();
  const [tab, setTab] = useState<Tab>('suppliers');

  // Only a summary that never loaded blocks the page: a failed background refresh keeps it.
  if (summary.data === undefined && !summary.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (summary.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(summary.error, t)}
        </Alert>
        <Button onClick={() => void summary.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  const lastDay = summary.data.suppliers.reduce((sum, supplier) => sum + supplier.lastDay, 0);

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('errorLog.title')}</Title>
        <Text c="dimmed">{t('errorLog.intro')}</Text>
      </Stack>
      <Tabs
        value={tab}
        onChange={(value) => setTab(value === 'jobs' ? 'jobs' : 'suppliers')}
        // Each list loads when its tab is opened, not both at once.
        keepMounted={false}
      >
        <Tabs.List>
          <Tabs.Tab
            value="suppliers"
            rightSection={
              lastDay > 0 ? (
                <Badge size="sm" variant="light" color="red">
                  {lastDay}
                </Badge>
              ) : undefined
            }
          >
            {t('errorLog.tabs.suppliers')}
          </Tabs.Tab>
          <Tabs.Tab
            value="jobs"
            rightSection={
              summary.data.jobs.total > 0 ? (
                <Badge size="sm" variant="light" color="red">
                  {summary.data.jobs.total}
                </Badge>
              ) : undefined
            }
          >
            {t('errorLog.tabs.jobs')}
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="suppliers" pt="md">
          <SupplierErrorsTab suppliers={summary.data.suppliers} />
        </Tabs.Panel>
        <Tabs.Panel value="jobs" pt="md">
          <DeadLetterTab sources={summary.data.jobs.sources} />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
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
    // A section loaded on demand that failed (layout/section-boundary.tsx).
    updated: 'Админка обновилась — обновите страницу.',
    sectionFailed:
      'Раздел не открылся из-за ошибки. Обновите страницу; если не поможет, сообщите разработчику.',
    reload: 'Обновить страницу',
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
    search: 'Поиск туров',
    changePassword: 'Сменить пароль',
    managers: 'Менеджеры',
    suppliers: 'Поставщики',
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
  // The «Ошибки» section, its menu entry included.
  errorLog: {
    menu: 'Ошибки',
    title: 'Ошибки',
    intro:
      'Сбои запросов к поставщикам за последние 30 дней и задачи, которые не выполнились. Сбои доставки сообщений и инструментов AI появятся здесь вместе с ними.',
    tabs: {
      suppliers: 'Поставщики',
      jobs: 'Задачи',
    },
    // One entry per supplier error code (SUPPLIER_ERROR_KINDS of @amin/contracts), for wherever a
    // supplier's failure is shown (the «Поставщики» section too). A test checks every code.
    codes: {
      auth: {
        label: 'Нет доступа',
        hint: 'Поставщик не принял наш токен: токен неверен или IP сервера не в списке разрешённых. Нужно обратиться к поставщику.',
      },
      timeout: {
        label: 'Нет ответа вовремя',
        hint: 'Поставщик не ответил за время из «Настроек». Обычно проходит само; если повторяется часто — увеличьте это время.',
      },
      bad_request: {
        label: 'Неверный запрос',
        hint: 'Поставщик отклонил параметры запроса. Скорее всего, ошибка на нашей стороне — сообщите разработчику.',
      },
      narrow_range: {
        label: 'Слишком широкий диапазон',
        hint: 'Поставщик не ищет по такому широкому диапазону дат или ночей. Поиск сам сужает его один раз.',
      },
      no_results: {
        label: 'Ничего не найдено',
        hint: 'У поставщика нет туров по запросу. Это не сбой.',
      },
      unavailable: {
        label: 'Поставщик недоступен',
        hint: 'Сервер поставщика не отвечает или отвечает ошибкой. Обычно проходит само.',
      },
      unknown: {
        label: 'Непонятный ответ',
        hint: 'Ответ, который мы не смогли разобрать: неизвестная ошибка, другой формат или слишком большой ответ. Сообщите разработчику.',
      },
    },
    suppliers: {
      lastDay: 'За сутки: {{value}}',
      latest: 'Последний сбой: {{label}}, {{date}}',
      none: 'Сбоев нет',
      filterSupplier: 'Поставщик',
      filterCode: 'Что случилось',
      all: 'Все',
      when: 'Когда',
      supplier: 'Поставщик',
      action: 'Запрос',
      code: 'Что случилось',
      detail: 'Пояснение',
      duration: 'Длился',
      seconds: '{{value}} с',
      samoCode: 'ошибка поставщика {{code}}',
      httpStatus: 'HTTP {{status}}',
      table: 'Сбои запросов к поставщикам',
      empty: 'Сбоев нет.',
      more: 'Показать ещё',
    },
    jobs: {
      intro:
        'Задачи, которые не выполнились и после повторов. Когда причина устранена, задачу можно перезапустить: она встанет в свою очередь заново. Задача, которую никто не тронул, удаляется через год.',
      filterQueue: 'Очередь',
      all: 'Все',
      option: '{{label}} ({{number}})',
      when: 'Когда',
      job: 'Задача',
      error: 'Ошибка',
      data: 'Данные',
      attempts: 'Попыток',
      actions: 'Действия',
      hidden: 'скрыто',
      moreFields: 'и ещё {{value}}',
      noData: '—',
      noSource: 'Неизвестная очередь',
      noError: 'Без описания',
      conflict:
        'Не перезапущена: такая задача уже в очереди. Без нового перезапуска удалится через 7 дней',
      table: 'Задачи, которые не выполнились',
      empty: 'Таких задач нет.',
      more: 'Показать ещё',
      cancel: 'Отмена',
      // By queue (APP_QUEUES of the API); a queue without a name here shows as it is.
      queues: {
        cleanup: 'Очистка старых данных',
        catalogSync: 'Обновление каталога поставщика',
        catalogSyncAll: 'Ежедневное обновление каталогов',
      },
      redrive: {
        open: 'Перезапустить',
        title: 'Перезапустить задачу',
        message:
          'Задача «{{job}}» встанет в свою очередь заново и выполнится с начала. Перезапускайте, когда причина сбоя устранена.',
        submit: 'Перезапустить',
      },
      remove: {
        open: 'Удалить',
        title: 'Удалить задачу',
        message: 'Задача «{{job}}» будет удалена и больше не выполнится. Вернуть её нельзя.',
        submit: 'Удалить',
      },
      outcomes: {
        redriven: 'Задача перезапущена: она снова в своей очереди.',
        conflict:
          'Не перезапущена: такая задача уже стоит в очереди. Дождитесь её или удалите эту.',
        unroutable: 'Не перезапущена: её очереди больше нет. Задачу можно только удалить.',
        gone: 'Этой задачи уже нет: её перезапустили или удалили.',
        deleted: 'Задача удалена.',
        alreadyDeleted: 'Этой задачи уже нет: её перезапустили или удалили.',
      },
    },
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
  search: {
    title: 'Поиск туров',
    intro:
      'Поиск спрашивает всех включённых поставщиков сразу и может занять до 30 секунд. Цена — в валюте поставщика, в сомах — справочно, по курсу из настроек.',
    form: {
      departure: 'Город вылета',
      country: 'Страна',
      resorts: 'Курорты',
      anyResort: 'Любой',
      checkInFrom: 'Вылет с',
      checkInTo: 'Вылет по',
      nightsFrom: 'Ночей от',
      nightsTo: 'Ночей до',
      adults: 'Взрослых',
      children: 'Детей',
      childAge: 'Возраст ребёнка {{number}}',
      meals: 'Питание',
      anyMeal: 'Любое',
      stars: 'Звёзды',
      star: '{{value}}★',
      budget: 'Бюджет, не дороже',
      budgetCurrency: 'Валюта бюджета',
      submit: 'Искать',
      searching: 'Ищем у поставщиков…',
    },
    invalid: {
      departure: 'Выберите город вылета',
      country: 'Выберите страну',
      checkIn: 'Даты вылета: первая не позже последней, не больше 31 дня',
      checkInPassed: 'Первая дата вылета уже прошла',
      checkInTooFar: 'Первая дата вылета — не дальше чем через 18 месяцев',
      nights: 'Ночей от 1 до 30, «от» не больше «до»',
      adults: 'Взрослых от 1 до 9',
      children: 'Не больше трёх детей от 0 до 17 лет',
      budget: 'Бюджет — число больше нуля',
      other: 'Проверьте поля формы',
    },
    unavailable: {
      no_suppliers:
        'Искать сейчас не у кого: нет поставщика, который включён и настроен (раздел «Поставщики»).',
      no_catalog:
        'Каталоги поставщиков ещё не загружены: поиск заработает после первого обновления каталога.',
    },
    unknown: {
      departure: 'Такого города вылета у поставщиков нет: {{values}}.',
      country: 'Из этого города не продают: {{values}}.',
      resorts: 'Таких курортов в этой стране нет: {{values}}.',
      meals: 'Такого питания нет: {{values}}.',
      options: 'Есть: {{options}}',
      more: '{{options}} и ещё {{count}}',
    },
    results: {
      title: 'Предложения',
      found: 'Найдено предложений: {{value}}',
      empty: 'Ничего не найдено. Попробуйте другие даты, ночи или условия.',
      cached: 'Тот же запрос недавно уже искали: показан результат от {{date}}.',
      partial: 'Результат может быть неполным: не все поставщики ответили полностью.',
      hotel: 'Отель',
      resort: 'Курорт',
      room: 'Номер и питание',
      dates: 'Вылет',
      nights: '{{value}} ноч.',
      price: 'Цена',
      priceKgs: '≈ {{value}} сом',
      noKgs: 'нет курса',
      places: 'Места',
      supplier: 'Поставщик',
      recheck: 'Перепроверка',
      noStars: 'без звёзд',
      hotelPlaces: 'Отель: {{value}}',
      flightThere: 'Туда: {{value}}',
      flightBack: 'Обратно: {{value}}',
      instant: 'Мгновенное подтверждение',
    },
    // Places left (OFFER_AVAILABILITY, @amin/contracts).
    availability: {
      yes: 'есть',
      few: 'мало',
      request: 'под запрос',
      no: 'нет',
      unknown: 'неизвестно',
    },
    suppliers: {
      ok: '{{name}}: ответил, предложений: {{offers}}',
      partial: '{{name}}: ответил не полностью ({{reason}}), предложений: {{offers}}',
      partialNoReason: '{{name}}: ответил не полностью, предложений: {{offers}}',
      failed: '{{name}}: не ответил ({{reason}})',
      failedNoReason: '{{name}}: не ответил',
      notSearched: '{{name}}: не спрошен ({{reason}})',
      notSearchedNoReason: '{{name}}: не спрошен',
      narrowed: 'диапазон слишком широкий, искали в его части',
      busy: 'занято нашими запросами',
      busyFailed:
        '{{name}}: не спрошен вовремя — занято нашими запросами (другие поиски в это же время). Повторите поиск.',
    },
    // Why a supplier was not asked (SEARCH_SKIP_REASONS, @amin/contracts).
    skipReasons: {
      resorts: 'у него нет этих курортов',
      meals: 'у него нет такого питания',
      request_cap: 'не хватило предела запросов на поиск',
    },
    // A supplier's failure (SUPPLIER_ERROR_KINDS, @amin/contracts).
    errorKinds: {
      auth: 'не пускает нас',
      timeout: 'не успел ответить',
      bad_request: 'отклонил запрос',
      narrow_range: 'диапазон слишком широкий',
      no_results: 'нет результатов',
      unavailable: 'недоступен',
      unknown: 'непонятный ответ',
    },
    recheck: {
      open: 'Перепроверить цену',
      same: 'Цена та же: {{price}}',
      changed: 'Цена изменилась: {{price}}',
      unavailable: 'Предложение больше недоступно',
      unconfirmed: 'Не удалось проверить (поставщик: {{reason}})',
      unconfirmedOff: 'Не удалось проверить: поставщик отключён или не настроен',
    },
    errors: {
      offerNotFound: 'Предложение не найдено: результаты поиска хранятся 30 дней. Повторите поиск.',
      searchNotFound: 'Поиск не найден: результаты хранятся 30 дней. Повторите поиск.',
    },
  },
  suppliers: {
    title: 'Поставщики',
    intro:
      'Отключённого поставщика поиск не спрашивает, его каталог сохраняется. Каталог обновляется сам раз в сутки, ночью.',
    unusedEnv:
      'Заданы переменные {{variables}}, но поставщика с таким номером нет: они не используются. Новый поставщик добавляется в коде.',
    supplier: 'Поставщик',
    connection: 'Подключение',
    catalog: 'Каталог',
    commission: 'Комиссия',
    actions: 'Действия',
    configured: 'Настроен',
    notConfigured: 'Не настроен',
    notConfiguredHint:
      'Не заданы переменные SUPPLIER_{{index}}_BASE_URL и SUPPLIER_{{index}}_API_TOKEN',
    enabled: 'Включён',
    disabled: 'Отключён',
    switchOff: 'Отключить',
    switchOn: 'Включить',
    noCommission: 'не задана',
    percent: '{{value}} %',
    state: {
      working: 'Работает',
      broken: 'Не работает',
      failed: 'Сбой обновления',
      empty: 'Каталог не загружен',
    },
    // How the last catalog sync ended, by `outcome` (CATALOG_SYNC_OUTCOMES, @amin/contracts).
    outcomes: {
      ok: 'Обновлён',
      auth: 'Поставщик не пускает: не принят токен или IP сервера',
      timeout: 'Поставщик не ответил вовремя',
      bad_request: 'Поставщик отклонил запрос',
      narrow_range: 'Поставщик отклонил запрос как слишком широкий',
      no_results: 'Поставщик прислал пустой ответ',
      unavailable: 'Поставщик недоступен',
      unknown: 'Ответ поставщика не удалось разобрать',
      internal: 'Сбой на нашей стороне, подробности — в журнале worker',
      interrupted: 'Обновление прервано (перезапуск или превышение срока)',
    },
    neverSynced: 'Ещё не обновлялся',
    lastSuccess: 'Обновлён {{date}}',
    lastAttempt: 'Последняя попытка {{date}}',
    details: 'Подробности: {{error}}',
    counts:
      'Городов вылета: {{departures}} · стран: {{countries}} · курортов: {{resorts}} · питания: {{meals}} · отелей: {{hotels}}',
    skipped:
      'Не прочитано строк ответа и пропущено — курортов: {{resorts}}, питания: {{meals}}, отелей: {{hotels}}',
    heldAll:
      'Поставщик прислал намного меньше прежнего: каталог оставлен как был. Если повторится при следующем обновлении, изменения примутся.',
    // Countries and cities by the supplier's own ids: the catalog keeps no names for held rows.
    heldCountries:
      'Оставлены активными, хотя поставщик перестал их присылать, — отелей: {{hotels}}, курортов: {{resorts}}; страны (номера у поставщика): {{ids}}. Если повторится, изменения примутся.',
    heldDepartures:
      'Оставлены активными, хотя поставщик перестал их присылать, — направлений: {{routes}}; города вылета (номера у поставщика): {{ids}}. Если повторится, изменения примутся.',
    moreIds: '{{ids}} и ещё {{more}}',
    sync: {
      open: 'Обновить каталог',
      queued: 'В очереди с {{date}}',
      running: 'Обновляется (запрошено {{date}})',
      waitingRetry: 'Попытка не удалась, следующая — {{date}}',
      done: 'Обновление каталога «{{name}}» поставлено в очередь.',
      alreadyQueued: 'Обновление каталога «{{name}}» уже в очереди.',
      alreadyRunning: 'Каталог «{{name}}» уже обновляется.',
      alreadyWaiting:
        'Обновление каталога «{{name}}» уже идёт: попытка не удалась, следующая — {{date}}.',
    },
    edit: {
      title: 'Комиссия: {{name}}',
      label: 'Комиссия, %',
      hint: 'От 0 до 100, не больше двух знаков после запятой. Пустое поле — комиссия не задана.',
      invalid: 'Число от 0 до 100, не больше двух знаков после запятой',
      open: 'Изменить комиссию',
      submit: 'Сохранить',
      cancel: 'Отмена',
    },
    errors: {
      notFound: 'Поставщик не найден: возможно, админка устарела. Обновите страницу.',
      notConfigured:
        'У поставщика не заданы адрес и токен: обновлять каталог не с кем. Их задают на сервере.',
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

Замените содержимое `apps/admin/src/layout/app-layout.tsx` целиком на:

```tsx
import {
  Alert,
  AppShell,
  Badge,
  Burger,
  Button,
  Center,
  Group,
  Loader,
  NavLink,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterNavLink, Outlet } from 'react-router';
import { useCurrentManager, useLogout } from '../auth/session.js';
import { SectionBoundary } from './section-boundary.js';

/**
 * The frame of every signed-in page: name and sign-out on top, the menu on the left, the page —
 * or a loader while a section loaded on demand arrives, or a message if it fails — in the middle.
 */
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
    { to: '/search', label: t('layout.search'), end: false },
    ...(me.data?.role === 'admin'
      ? [
          { to: '/managers', label: t('layout.managers'), end: false },
          { to: '/suppliers', label: t('layout.suppliers'), end: false },
          { to: '/settings', label: t('layout.settings'), end: false },
          { to: '/errors', label: t('errorLog.menu'), end: false },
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
        {/*
          A section loaded on demand (app.tsx) shows the loader while its file arrives; a section
          that fails — its file gone after a deploy, or an error — a message in its place.
        */}
        <Suspense
          fallback={
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          }
        >
          <SectionBoundary>
            <Outlet />
          </SectionBoundary>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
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
import { lazySection } from './layout/section-boundary.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { HomePage } from './pages/home-page.js';
import { LoginPage } from './pages/login-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
import { useCurrentManager } from './auth/session.js';
import { theme } from './theme.js';

/*
 * The sections are loaded when first opened, each a file of its own (stage 2 plan, section 3):
 * the first screen — sign-in, home — does not wait for them, and the bundle stays small as
 * sections are added. AppLayout shows a loader while one arrives, and a message if its file is
 * gone (section-boundary.tsx).
 */
const ManagersPage = lazySection(() =>
  import('./pages/managers-page.js').then((module) => module.ManagersPage),
);
const SettingsPage = lazySection(() =>
  import('./pages/settings-page.js').then((module) => module.SettingsPage),
);
const SuppliersPage = lazySection(() =>
  import('./pages/suppliers-page.js').then((module) => module.SuppliersPage),
);
const SearchPage = lazySection(() =>
  import('./pages/search-page.js').then((module) => module.SearchPage),
);
const ErrorsPage = lazySection(() =>
  import('./pages/errors-page.js').then((module) => module.ErrorsPage),
);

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
        <Route path="search" element={<SearchPage />} />
        <Route
          path="managers"
          element={
            <RequireRole role="admin">
              <ManagersPage />
            </RequireRole>
          }
        />
        <Route
          path="suppliers"
          element={
            <RequireRole role="admin">
              <SuppliersPage />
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
        <Route
          path="errors"
          element={
            <RequireRole role="admin">
              <ErrorsPage />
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

Текст ниже — README основы с изменениями этой части (основа проверена в шаге 1 задачи 1).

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
- `SuppliersService` (в web и в worker): поставщики с состоянием (`configured` — переменные заданы, `enabled` — включён администратором), поиск по id и коду, адаптер настроенного поставщика (`adapterFor`; один на поставщика и процесс). Адаптер SAMO (`apps/api/src/suppliers/samo/`) умеет справочники: `listDepartures()` (`SearchTour_TOWNFROMS`), `listCountries(город)` (`SearchTour_STATES`), `listResorts`, `listMeals`, `listHotels` (город, страна; `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS` — SAMO отдаёт их только для пары город вылета и страна); название — русское `nameAlt`, если оно есть, иначе `name`; «ничего не найдено» (`no_results`) — пустой список; курорты, питание и отели приходят с числом пропущенных строк. Поиск цен (`searchOffers`) и перепроверку предложения (`recheckOffer`) адаптер делает методом `SearchTour_PRICES` (раздел «Поиск»), описание отеля добавит часть, где впервые показывается карточка отеля. О каждом неудачном запросе, который ушёл к поставщику, транспорт сообщает журналу сбоев (`SamoTransportOptions.onFailure` → `SupplierErrorLog`, раздел «Ошибки»), кроме отменённого вызывающим и `busy` (время вышло в нашей очереди за свободным местом); ответ, который адаптер не смог прочитать (`unknown` после удачного запроса), журналу передаёт `SuppliersService`.
- Запрос к поставщику — GET `{адрес}/export/default.php?samo_action=api&version=1.0&oauth_token=…&type=json&action=…`: таймаут (ожидание своей очереди входит в него), предел размера ответа и предел одновременных запросов к поставщику в процессе (остальные ждут по порядку) берутся из раздела «Настройки», группа «Поиск» (по умолчанию 15 с, 32 МиБ и два запроса); перенаправления не выполняются. Пределы транспорт спрашивает в начале каждого запроса (`SamoTransportOptions.limits`; `SuppliersService` отдаёт их из настроек), поэтому изменённая настройка действует на запросы, начатые не раньше чем через минуту после неё (раздел «Настройки»); чтение пределов в таймаут запроса не входит — оно ограничено таймаутами базы (до 25 с, и только до первого удачного чтения настроек или после минуты простоя процесса), а отмена вызывающим прерывает и его; меньший предел одновременных запросов не прерывает идущие, а ждущие запросы сохраняют очередь (`ConcurrencyLimit.setMax`). Ответ проверяется схемой: обязательны только используемые поля. Любой сбой, кроме отмены вызывающим (тогда вызов отклоняется причиной его сигнала), — `SupplierError` с кодом из общего набора спецификации (`auth`, `timeout`, `bad_request`, `narrow_range`, `no_results`, `unavailable`, `unknown`), номером ошибки SAMO и HTTP-статусом, если они есть, и коротким пояснением без токена; адреса запроса, тела ответа и исходной ошибки в нём нет. В журнале — одна строка на запрос (`supplier request` уровнем debug, `supplier request failed` уровнем warn, `supplier request cancelled` уровнем debug, когда вызывающий отменил запрос): поставщик, метод, имена параметров (без значений), время и исход.
- Раздел «Поставщики» админки (пункт меню только у `admin`): каждый поставщик — настроен ли (без адреса и токена: только есть ли переменные), включён ли, комиссия, состояние каталога и задача его обновления. Состояние: «Работает» (последняя синхронизация успешна), «Не работает» (поставщик нас не пускает — `auth`: не принят токен или IP сервера; спецификация, раздел 11), «Сбой обновления» (другой сбой), «Каталог не загружен»; ниже по-русски — исход последней попытки и её время, время последней успешной, что она увидела, сколько строк пропустила и что удержала от отключения, а при сбое — исходный текст ошибки («Подробности»). Задача в очереди: «В очереди», «Обновляется» или «Попытка не удалась, следующая — <время>»; пока она есть, список обновляется сам раз в 10 с. Кнопки: «Обновить каталог» (у ненастроенного недоступна), «Отключить» / «Включить», «Изменить комиссию» (0–100 %, не больше двух знаков после запятой; пустое поле — не задана). Комиссия пока только хранится: применять её будут заявки (этап 4).
- API раздела — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии: `GET /api/suppliers` (поставщики в порядке номеров и `unusedEnvIndexes` — номера `N`, у которых заданы `SUPPLIER_<N>_*`, но нет поставщика), `PATCH /api/suppliers/:id` (любые из `enabled`, `commissionPercent` — число или `null`; под общей блокировкой изменений администратора с повторной проверкой, что он ещё администратор; в журнале `supplier updated` с новыми значениями или `supplier change refused`), `POST /api/suppliers/:id/sync` (→ `queued` и поставщик: `true` — задача поставлена; `false` — задача уже есть, и `catalog.job` говорит, ждёт ли она worker, идёт или ждёт повтора и до какого времени; выключенного поставщика обновить можно, ненастроенного — нет: 409 `SUPPLIER_NOT_CONFIGURED`; в журнале `catalog sync requested`). Нет поставщика — 404 `SUPPLIER_NOT_FOUND`, id не UUID — 400. Ни адрес, ни токен в ответы не попадают.
- Тесты запросов ходят к тестовому серверу SAMO (`apps/api/test/support/fake-samo-server.ts`): он отвечает образцами из `apps/api/test/fixtures/samo/` (производными от примеров документации; часть 7 заменит их обезличенными живыми ответами) или ответом, который задал тест. Живые API поставщиков тесты не вызывают.

## Каталог поставщиков

- У каждого поставщика свой каталог: `supplier_departures` (города вылета), `supplier_countries`, `supplier_routes` (какие страны продаются из какого города), `supplier_resorts`, `supplier_meals` (группы питания — их id принимает фильтр поиска), `supplier_hotels` (курорт, категория как у поставщика и её id, группы категорий для фильтра звёзд, координаты). Ключ строки — поставщик и id у поставщика (`external_id`). `name` — русское название, если поставщик его даёт, `latin_name` — латинское. Строки не удаляются: то, чего поставщик больше не отдаёт, получает `active = false` после первой полной синхронизации без него и включается обратно, если появится снова.
- Синхронизация (`CatalogSync`, worker): города вылета → страны каждого города → по каждой стране курорты, питание и отели всех городов, откуда она продаётся. Одновременно — не больше запросов к поставщику, чем разрешает настройка «Одновременных запросов к поставщику» (по умолчанию два; читается в начале синхронизации); в памяти — ответы одной страны (одинаковые курорты и отели разных городов пишутся один раз); запись — пачками по 1000 строк, меняются только строки, данные которых изменились (повтор неизменного каталога ничего не пишет). Неактивными строки становятся только в конце полностью успешной синхронизации; сбой посередине оставляет прежний каталог рабочим. Слишком резкое сокращение откладывается на одну синхронизацию: если страна, которую поставщик ещё продаёт, теряет больше чем max(20, 30 % активных) своих курортов или отелей, они остаются активными; если город вылета, который поставщик ещё отдаёт, теряет больше половины своих маршрутов (например, пустой ответ `SearchTour_STATES` для одного города), маршруты остаются активными, а с ними и страны, которые продаются только из этого города, с их курортами и отелями (активный маршрут никогда не ведёт в неактивную страну); если городов вылета или стран стало меньше половины прежнего или группы питания пропали совсем, активным остаётся весь каталог (частичная потеря питания принимается сразу: групп мало). Следующая синхронизация, увидевшая то же самое, принимает это как настоящее. Синхронизация, удержавшая весь каталог, всё равно записывает, какие города и страны сами потеряли слишком много: следующая принимает только их, а резкое сокращение другого города или страны, впервые замеченное ею, удерживает один раз. Ответ без единого города вылета считается сбоем (повторяется): каталог не стирается. Города вылета и страны читаются строго (плохая строка — сбой); курорты, питание и отели — построчно: строка без нужного поля пропускается и считается (в журнале — `catalog rows skipped` с путями полей, без значений), больше 1 % строк ответа (не меньше одной, не больше 50) — сбой `unknown`. Неверный формат необязательного поля (категория, координаты, группы категорий) читается как отсутствие поля. Отель или курорт, который поставщик показывает под двумя странами, остаётся под первой.
- Состояние — в `suppliers`: `last_sync_at` (время последней успешной), `last_sync_attempt_at`, `last_sync_outcome` (`ok`, код ошибки поставщика, `internal` — сбой у нас, `interrupted` — задачу остановили), `last_sync_error` (короткий текст без токена и адреса; при `ok` — что удержано от отключения), `last_sync_counts` (сколько чего увидела последняя успешная, сколько строк пропущено и что удержано). Колонки синхронизации не двигают `updated_at` поставщика: он меняется только от его собственных полей.
- Очередь: одна задача на поставщика в очереди или в работе (`exclusive` с id поставщика как `singletonKey`); повторная просьба, пока она есть, получает `null` от `CatalogJobs.requestSync(id)` (его вызывает кнопка «Обновить каталог» раздела «Поставщики»); где задача сейчас — `CatalogJobs.pendingSync(id)` (по `QueueService.findPending`). Задача живёт до трёх часов (`expireInSeconds`) и подтверждает работу каждые 30 с (`heartbeatSeconds: 60`): задачу убитого worker супервизор проваливает через минуту-две без пульса, и она уходит в обычный повтор (через 5–10 минут) вместо того, чтобы держать поставщика часами; до повтора место поставщика в очереди занято. `timeout`, `unavailable`, проходящие сбои у нас (`internal`: база перезапускается, соединение потеряно или не дождалось ответа) и пустой список городов повторяются (три раза, через 5–10, 10–20, 20–40 минут); `auth`, `bad_request`, `unknown`, `narrow_range`, `no_results` и устойчивые сбои у нас (`internal`: ошибка PostgreSQL классов SQLSTATE 21, 22, 23, 42 — нарушение ограничения, неверные данные, схема — где угодно в цепочке `cause`, или `TypeError` в нашем коде) — нет: задача сразу уходит в `dead-letter` (строка `job failed` уровнем error с `terminal: true`), ошибка записана у поставщика, вернуть задачу после исправления — `redrive`. Поставщик с токеном, но без разрешённого IP, даёт раз в сутки одну задачу в `dead-letter` (`auth`, строка `job failed` уровня error); до разрешения IP его можно отключить в разделе «Поставщики». Запросы ждут ответа столько, сколько разрешает настройка «Время на запрос к поставщику» (по умолчанию 15 с); справочник отелей страны — не меньше 60 с (больше, если настройка больше). Выключенный администратором поставщик по расписанию не обновляется, по просьбе — да; ненастроенный пропускается.

## Поиск

- Запрос в общей модели (`packages/contracts/src/search.ts`, `SearchQuerySchema`): город вылета и страна по названию, необязательные курорты и группы питания по названию, даты вылета диапазоном (не больше 31 дня, первая — не раньше сегодняшнего дня в Бишкеке и не дальше 18 месяцев), ночи диапазоном (1–30), взрослые (1–9), возрасты детей (до трёх, 0–17), звёзды (1–5) и бюджет (в сомах или в валюте, у которой может быть курс). Названия сравниваются без учёта регистра, лишних пробелов и `ё`, по-русски и латиницей.
- `SearchService` (`apps/api/src/search/`): названия переводятся в id каждого поставщика по его каталогу (только активные строки); поставщики — включённые и настроенные, у которых есть маршрут «город вылета → страна» (`supplier_routes`). Название, которого не знает ни один такой поставщик (город, страна среди стран этого города, курорт, питание), — ответ `kind: 'unknown'` с подходящими вариантами, поставщики не спрашиваются. Если искать не у кого (ни одного включённого и настроенного поставщика) или в их каталогах ещё нет ни одного города вылета, ответ — `kind: 'unavailable'` (`no_suppliers`, `no_catalog`): это техническое состояние, а не «такого города нет». Поставщик без запрошенных курортов или питания не спрашивается (`not_searched`). Звёзды переводятся в группы категорий `STARS` по отелям каталога; предложения потом всё равно проверяются по звёздам.
- Даты делятся на окна (по неделе, пока позволяет настройка «Запросов к поставщикам на один поиск» и пока окон у поставщика не больше, чем его одновременных запросов — ожидание места входит в таймаут запроса; иначе окна длиннее); поставщик, которому не хватило запросов, не спрашивается, и результат неполный. Все окна всех поставщиков спрашиваются сразу — каждый запрос со своим таймаутом и в пределах одновременных запросов поставщика; поставщиков ждут не дольше 25 с (`SEARCH_DEADLINE_MS`), запрос, не успевший к этому сроку, считается `timeout`. Запрос, которому пришлось ждать места (его занимали наши же запросы — например, другого поиска в то же время) и у которого кончилось время, — тоже `timeout`, но с пометкой `busy`: поставщику не досталось всё время, это наша очередь, а не его сбой; в журнале — строка `outcome: 'busy'`, у поставщика в результате — `busy: true` («занято нашими запросами», а не «не ответил»), если других сбоев у него не было. Ответ «диапазон слишком широк» (`narrow_range`, SAMO 101, 102, 105) — один повтор с первой половиной дат и ночей, если в пределе запросов осталось место (`narrowed: true`); часть диапазона при этом не искалась, поэтому поставщик `partial` и результат неполный. Остальные ошибки — поставщик (или его окно) пропускается, результат помечается `partial`; «ничего не найдено» (`no_results`) — не ошибка. Читается только первая страница каждого запроса (признака следующей страницы в SAMO нет; до части 7).
- Предложения: цена поставщика в его валюте и справочно в сомах по курсу из настроек (курс сохраняется в предложении; у валюты без курса цены в сомах нет, предложение остаётся, в журнале — `no som rate for a currency of the offers …`); без мест в отеле или на рейсе туда или обратно и со stop-sale отбрасываются, как и предложения не тех звёзд и дороже бюджета; сортировка — по цене в сомах, предложения без неё — после, по валюте и цене. Поиск и все его предложения пишутся одной транзакцией, пачками по 1000 строк (`searches`: запрос, хеш запроса, `partial`, состояние поставщиков, время; `offers`: снимок предложения, параметры для перепроверки, место в выдаче); предложения не меняются. Полный (не `partial`) результат того же запроса используется повторно в течение настройки «Срок кеша поиска» (по умолчанию 5 минут; 0 — без кеша); в журнале — `search done`.
- Адаптер SAMO: валюта направления — из `SearchTour_CURRENCIES` (выбранная в форме оператора; адаптер помнит её сутки, одновременные окна делят один запрос; этот запрос — раз в сутки на направление — в предел запросов на поиск не входит), цены — `SearchTour_PRICES` с самой низкой ценой отеля (`PARTITION_PRICE=32`), по возрастанию цены (`SORT=ASC`), с явными флагами (`FREIGHT=1`, `FILTER=1`, остальные 0). Ответ разбирается по строкам: строка без нужного поля пропускается, слишком много таких строк — `unknown`. 2 000 цен (около 5 МБ) разбираются за несколько десятков миллисекунд (время печатает тест `a large answer`: `pnpm exec vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts --silent=false`). Признак `bron` («можно бронировать») сохраняется в `raw.bookable`, но предложение не отбрасывает (до части 7). Перепроверка — тот же запрос на дату, ночи, отель и состав предложения с группировкой по вариантам отеля (`PARTITION_PRICE=63`); предложение ищется по id, иначе по ключам номера, питания, размещения, тура и программы.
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  108 passed (108)` и `Tests  1538 passed (1538)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  108 passed (108)` и `Tests  1538 passed (1538)`; в выводе сборки админки — отдельный файл `dist/assets/errors-page-….js` (около 17 кБ), основной `index-….js` — около 394 кБ, предупреждения о размере нет.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src README.md
git commit -m "feat(admin): the errors section, loaded on first visit" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
