# Этап 6, часть 3. Подготовка к рабочему потоку: пределы памяти, живость WAHA, сроки шагов выкладки, индексы, сроки хранения, окружение Node, очистка реестра — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` `cfe4c08`** (ветка перенесена координатором на `main` e88c337 — только итоги части 2 в карте; правка карты задачи 7 написана по e88c337) (часть 2 слита: тревоги `system.watch`, миграция `0036_system_alerts`; до части — `Tests  3261`, `Test Files  330`, в полном прогоне одно ложное падение `samo-prices.spec.ts › a large answer`; 37 миграций, последняя `0036_system_alerts`). Рабочая ветка `stage-6-part-3` (worktree `$S/s6p3-run`, `S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad`). **Миграция `0037_ops_indexes`.**

**Goal:** До подключения рабочего номера платформа выдерживает рабочий поток и сама не зависает: у каждого контейнера свой предел памяти (утёкший процесс убивает только себя), WAHA считается живым по своему HTTP-серверу, а не по сессии WhatsApp, каждый шаг выкладки ограничен сроком и не держит блокировки вечно, индексы под сбои AI и срок хода построены, пока таблицы малы, очистка не падает из-за заявки, сделанной в ту же секунду, ходы AI не копятся без срока (проходы — расход по дням — остаются), Node не принимает флагов и сертификатов из окружения, а реестр образов не растёт бесконечно.

**Architecture:** База — миграция `0037` (два индекса, `ai_runs.turn_id` `ON DELETE SET NULL`, `REVOKE CONNECT … FROM PUBLIC`) и шаг `removeOldAiTurns` в `cleanup.run`; `removeOldSearches` перехватывает 23001 (`PgErrorCode.restrictViolation`) и выбирает пачку заново; трасса ответа без хода показывает один его проход. Конфигурация — `EnvSchema` отказывает `NODE_OPTIONS`, `NODE_EXTRA_CA_CERTS`. Выкладка — `compose.yaml` (`mem_limit` у всех, куча V8 в команде web/worker, `GOMEMLIMIT` у Caddy, `healthcheck`/`read_only`/`cap_drop` у WAHA) и `deploy.sh` (пробный релиз под теми же пределами, `bounded` — `timeout` для `exec`/`run`, `--wait-timeout` для `up`, `stop_backends` — `pg_terminate_backend` по `application_name`, `up --wait` у WAHA); workflow «Deploy» — шаг «The images of the server» в задаче `deploy` и задача `cleanup` (`deploy/ghcr-cleanup.ts`). Проверка — статические тесты конфигурации (`deploy/test/runtime.spec.ts`), поддельный GitHub API и реестр (`ghcr-cleanup.spec.ts`), и настоящая выкладка на локальном стеке (задача 6).

**Tech Stack:** TypeScript 6, NestJS 12, Drizzle ORM 0.45, PostgreSQL 18, Node.js 24 (выполняет `.ts` без сборки — `deploy/ghcr-cleanup.ts`, `fetch`), Docker Compose (`mem_limit`, `healthcheck.start_interval`, `up --wait --wait-timeout`), GNU `timeout`, bash; тесты — Vitest 5 (поддельные GitHub API и реестр — `node:http` на 127.0.0.1); `shellcheck` — образ `koalaman/shellcheck:v0.11.0`. Новых зависимостей нет. Новые переменные окружения — только сроки `deploy.sh` (`PULL_TIMEOUT`, `DB_TIMEOUT`, `BACKUP_TIMEOUT`, `MIGRATE_TIMEOUT`, `WAHA_TIMEOUT`, необязательные, по умолчанию — значения плана) и `KEEP`/`DRY_RUN` у `ghcr-cleanup.ts`.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 4 («Работа AI»), 13 (инфраструктура и деплой). Карта этапа: `docs/superpowers/plans/2026-10-16-stage-6/README.md` — раздел 3 («Пределы памяти»), 4 (строка 3), 5 («Переносы из части 1», «из части 2»; этапы 1–4: `mem_limit`, сроки `deploy.sh`, очистка GHCR, 23001, индекс `ai_runs`, срок `ai_turns`, `NODE_OPTIONS`; этап 3, часть 7: `healthcheck`, `REVOKE CONNECT`, `cap_drop`/`read_only` WAHA), 6, 8 («Память»), 9. Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `main` `cfe4c08` (`compose.yaml`, `deploy.sh`, `deploy.yml`, `ci.yml` — закреплённые хеши `actions/checkout` и `actions/setup-node`, `schema.ts` — `aiTurns`, `aiRuns`, `0022_ai_data.sql` — имя внешнего ключа `ai_runs_turn_id_ai_turns_id_fk`, `migrate.ts` — одна транзакция на все миграции, `lock_timeout` 10 с, `application_name: 'amin-migrate'`, `search-retention.ts`, `tool-call-retention.ts` — образец срока пачками, `cleanup.service.ts`, `ai-trace.ts`, `errors.ts`, `config.ts` — `NODE_USE_ENV_PROXY`, `error-log/ai-failures.ts` и `system/system-readings.ts` — запросы к сбоям проходов, `auth/password.ts` — `scrypt` 64 МиБ, `Dockerfile` — `UV_THREADPOOL_SIZE=8`, `queues.ts` — по 2 расшифровки и описания, 4 хода AI одновременно, `docs/discovery/07-channels-refresh.md` — `/ping` WAHA открыт без ключа, в образе WAHA есть `node`, `docker diff` пуст); код отдельно не собирался и не запускался до плана. Затем план применён **один раз** к рабочей ветке задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках, скрипты — как написаны), коммит на задачу; строки `Tests`, `Test Files`, описания падений и числа задачи 6 ниже — из этого прогона. Блоки TypeScript, YAML и JSON выровнены Prettier до прогона (только переносы строк). Отступления прогона — в описании шага «Прогнать все проверки» своей задачи (или шага задачи 6): план исправлен, файлы записаны из плана заново, шаг повторён.

**Решения части** (направление — карта этапа, разделы 3, 5 и 6; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Индексы | `ai_runs_failed_created_at_idx` — `(created_at, id) WHERE status = 'failed'` (страница вкладки «AI» раздела «Ошибки» упорядочена по времени и id; тревога `ai_failing` — 15 минут); `ai_turns_created_at_idx` — `(created_at)` (срок ходов). Других запросов рабочего потока без индекса не нашлось: «Диалоги» и `LostMessages` — замер на третий день первой недели (3в карты), `leads.assigned_manager_id` — фильтра «мои заявки» нет | задача 1 |
| `CREATE INDEX` без `CONCURRENTLY` | мигратор drizzle применяет все новые миграции **одной транзакцией** (`migrate.ts`), а `CREATE INDEX CONCURRENTLY` в транзакции невозможен. Обычный `CREATE INDEX` держит запись в таблицу, пока строит индекс, — на сотнях строк `ai_runs`/`ai_turns` это миллисекунды; ожидание чужой блокировки — не дольше 10 с (`MIGRATE_LOCK_TIMEOUT`), иначе выкладка отказывается, ничего не изменив. После запуска — `CONCURRENTLY` отдельной миграцией вне транзакции (раздел 6 карты) | задача 1 |
| Срок `ai_turns` | 180 дней после начала, только законченные (`running` остаётся), пачками по 1 000, не больше 20 пачек за запуск `cleanup.run`. Удаление хода **каскадом удаляло бы его проходы** `ai_runs` — а они хранятся всегда (расход по дням и вкладка «AI» — решение владельца, этап 4, вопрос 6): внешний ключ `ai_runs.turn_id` меняется на `ON DELETE SET NULL`, столбец — допускает пустое. Трасса старого ответа показывает один его проход | задачи 1, 2 |
| 23001 в `removeOldSearches` | удаление предложений пачки — одна команда: при `RESTRICT` (заявка пришла между выбором и удалением) не удалено ничего; пачка выбирается заново (поиск заявки в неё уже не попадает), выбор считается в пределе пачек запуска — запуск конечен | задача 2 |
| `REVOKE CONNECT` | миграцией, а не в `deploy.sh`: по имени текущей базы (`current_database()`), так что базы тестов получают то же (восстановленная копия — нет: `pg_dump` без `--create` не переносит права базы; после `backup.sh restore` — одна команда из README); владелец `amin` (и суперпользователь) подключается как раньше, роль `waha` — только к своим базам и к `postgres`. Тест — настоящим входом роли без прав (`42501`) | задача 1 |
| `NODE_OPTIONS`, `NODE_EXTRA_CA_CERTS` | отказ всегда (как `NODE_USE_ENV_PROXY`), не только в `production`: флаги процессов amin — в командной строке (`compose.yaml`), отладка — `node --inspect …` | задача 3 |
| Пределы памяти | web 512m/куча 256, worker 768m/куча 512, db 1g, `migrate` 384m, waha 1g, caddy 128m + `GOMEMLIMIT=100MiB` (расчёт — в задаче 4). Отступление от ориентира карты: web 512 МБ вместо 384 — вход хеширует пароль `scrypt` вне кучи (64 МиБ на вход, не больше 4 одновременно — очередь `SCRYPT_CONCURRENCY` в `password.ts`: 8 сразу, как позволяет пул libuv, не помещаются в 512 МБ). Сумма долгоживущих 3 456 МиБ — больше 3,2 ГБ карты на 0,2 ГиБ: это потолки, а не занятая память (~0,75 ГиБ); копия и проверка восстановления ночью (512 + 384 МБ) упираются не в сумму пределов, а в занятую память | задача 4 |
| Куча в команде | `command: ['node', '--max-old-space-size=…', 'dist/…']` у web и worker в `compose.yaml` и у пробного релиза в `deploy.sh` (`WEB_HEAP_MB`, `WORKER_HEAP_MB`); `NODE_OPTIONS` отказан (задача 3). Откат на образ до части 3 — те же флаги, им понятные (Node 24) | задача 4 |
| `healthcheck` WAHA | `node -e fetch('http://127.0.0.1:3000/ping')` (в образе есть `node`; `/ping` открыт без ключа; `curl` тоже есть, `wget` — нет), раз в 30 с, срок 10 с, 3 промаха, `start_period` 60 с с проверкой раз в 5 с. Сессия WhatsApp на это не влияет: короткий сбой WhatsApp — дело сторожа канала (перезапуск сессии через API); Docker нездоровый контейнер **не перезапускает** (только упавший) — состояние нужно `deploy.sh` (`up --wait`, код 4) и видно в `docker ps` | задача 4 |
| `read_only`, `cap_drop` WAHA | включены: `docker diff` WAHA пуст после живых проверок этапа 3 (пишет только в PostgreSQL и `/tmp` — `tmpfs`), привилегии Linux ему не нужны — проверено в задаче 6 на локальном стеке с GOWS (сессия до `SCAN_QR_CODE`) | задачи 4, 6 |
| Сроки `deploy.sh` | `up` — `--wait-timeout` (база 120, переключение 120, откат 300, Caddy 120, WAHA 180); `exec`/`run`/`pull` — `timeout --foreground -k 30` (скачивание 900, роль WAHA 120, `pg_dump` 900 + `--lock-wait-timeout=60s`, миграции 600 — контейнер с именем `<проект>-migrate-run`); `--foreground` — ручной запуск из терминала не останавливается терминалом; после срока — `docker rm -f` контейнера миграций и `pg_terminate_backend` сеансов `amin-deploy-backup`/`amin-migrate` (команда, убитая снаружи контейнера, внутри продолжает работать). Выход по сроку — обычный отказ: файлы прежние, работающий релиз служит, `.deploy.lock` и `.backup.lock` отпущены | задачи 4, 6 |
| Очистка GHCR | задача `cleanup` workflow «Deploy» после удачной `deploy`: права `contents: read`, `packages: write`, без окружения и SSH; список образов сервера (`docker image ls --digests` по SSH — только имена и хеши) — шагом задачи `deploy`, которая и так ходит на сервер. Оставляет 20 последних версий с тегом, образы сервера, их манифесты (дочерние манифесты индекса читаются из реестра: удалить их — сломать скачивание индекса), версии без тега моложе часа; нет образов сервера для пакета или манифест не читается — ничего не удаляется; нет права удалять — предупреждение, код 0 | задача 5 |

**Часть готова, когда** задачи 1–7 закоммичены в рабочую ветку (задача 6 — без коммита), `pnpm check` из корня завершается с кодом 0, `pnpm build && bash scripts/e2e-smoke.sh` — код 0, `shellcheck` — 0 замечаний, `check-files.mjs` — 0 расхождений. **Выкладка:** миграция `0037` (индексы, внешний ключ, `REVOKE`); web, worker, Caddy и WAHA пересоздаются (сессия личного номера переподключается сама); `db` — нет, его предел ставит координатор `docker update` (задача 8). **После выкладки** — координатор (задача 8): пределы, перезапуски и `OOMKilled`, `docker stats`, `REVOKE` и индексы, числа задачи `cleanup`.

## Global Constraints

Правила этапов 1–5 и частей 1–2 действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Часть не касается AI.
2. **Личные данные:** в журнал `cleanup.run`, в вывод `ghcr-cleanup.ts`, в выводы задачи 6 и шагов координатора — только числа, коды, состояния, имена пакетов и контейнеров; ни номеров, ни имён, ни текстов.
3. **Секреты:** токен workflow не попадает ни в вывод, ни в ошибку `ghcr-cleanup.ts` (тест); ключи WAHA локального стека задачи 6 придуманы для него и не печатаются; `.env` и `connections.md` не читаются.
4. **Миграции** транзакционные и только добавляющие или ослабляющие (пустое `turn_id`, `SET NULL`): прежний релиз работает на новой схеме — его код пустого `turn_id` не встречает (ходы удаляет только новый `cleanup.run`), а встретив после отката, трасса показывает пустой список проходов, а не ошибку.
5. **Выкладка и откат:** откат вручную `deploy.sh <прежний образ>` работает с новым `compose.yaml` (команды и флаги понятны любому образу на Node 24) — проверено в задаче 6; `deploy.sh` по-прежнему не пересоздаёт `db`.
6. **Сервер:** автор на сервер не ходит; шаги после выкладки — координатор (задача 8), только числа и коды.

## Review Focus

1. **Пределы** (задача 4): хватает ли 512/768 МБ на обычный пик (два входа, две расшифровки, поиск по двум поставщикам), куча и вне-кучная память, сумма, совпадение `compose.yaml` и `deploy.sh` (тест).
2. **Сроки и блокировки** (задачи 4, 6): каждый шаг, который может зависнуть, ограничен; после срока не остаётся сеанса в базе и контейнера миграций; ручной запуск из терминала; зависший `pg_dump` — проверен вживую.
3. **WAHA** (задачи 4, 6): `healthcheck` не зависит от сессии; `read_only`/`cap_drop` — GOWS стартует и даёт QR; `up --wait` и код 4.
4. **`ai_turns` и внешний ключ** (задачи 1, 2): `SET NULL` вместо каскада — проходы целы; трасса без хода; повтор миграции.
5. **Очистка GHCR** (задача 5): никогда не удаляет образ сервера, прежний и их манифесты; минимальные права; поведение без права удалять и без списка сервера.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` этого прогона). До части — `Tests  3261` (`3260 passed | 1 failed`: `samo-prices.spec.ts › a large answer`, ложное), `Test Files  330`:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  3266 passed (3266)`, `Test Files  331 passed (331)` |
| 2 | `Tests  3273` (`3272 passed`, `1 failed` — ложное `samo-prices.spec.ts`, отдельно `59 passed`), `Test Files  333` |
| 3 | `Tests  3276` (`3275 passed`, `1 failed` — то же ложное), `Test Files  333` |
| 4 | `Tests  3283` (`3282 passed`, `1 failed` — то же ложное), `Test Files  335` (арифметика: +2 теста и +1 файл очереди `scrypt`; измерен только итог задачи 7) |
| 5 | `Tests  3289 passed (3289)`, `Test Files  336 passed (336)` (арифметика, как в задаче 4) |
| 6 | кода нет (уточнение сообщения в `deploy.sh` — тесты `deploy` `49 passed`); `pnpm build && e2e-smoke.sh` — `4 passed` |
| 7 | `Tests  3289` (`3288 passed`, `1 failed` — ложное `samo-prices.spec.ts`, отдельно `59 passed`; измерено после исправлений проверки; документы; 20 ложных падений под нагрузкой — `message-sender`, `channel-pipeline`, `waha-pipeline`, `samo-prices`, отдельно проходят), `Test Files  335` |

---
### Task 1: Миграция 0037 — индексы рабочего потока, проход без хода, `CONNECT` к базе только у владельца

Пока таблицы малы, миграция строит два индекса под рабочий поток: сбои проходов AI (`ai_runs_failed_created_at_idx` — вкладка «AI» раздела «Ошибки» и тревога `ai_failing`) и возраст ходов (`ai_turns_created_at_idx` — очистка ходов старше 180 дней, задача 2). Внешний ключ `ai_runs.turn_id` меняется с `CASCADE` на `SET NULL`: удалённый по сроку ход не уносит свои проходы (счётчики, стоимость и коды хранятся всегда — решение владельца, этап 4, вопрос 6). `REVOKE CONNECT … FROM PUBLIC` закрывает базу платформы от роли `waha` (перенос этапа 3, часть 7): к ней подключается только владелец `amin`.

**Files:**
- Create: `apps/api/drizzle/0037_ops_indexes.sql` (drizzle-kit, затем замена целиком), `apps/api/drizzle/meta/0037_snapshot.json` (drizzle-kit)
- Modify: `apps/api/src/db/schema.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit) — правка скриптом; `apps/api/src/ai/ai-trace.ts` (замена целиком)
- Test: `apps/api/test/ops-tables.int-spec.ts` (новый); `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/customer-name-tables.int-spec.ts` (правка скриптом)

**Interfaces:**
- Produces: `aiRuns.turnId` — `string | null` (`NewAiRun.turnId` необязателен; `AiTraces.ofReply` — проход без хода показывается один); индексы `ai_runs_failed_created_at_idx`, `ai_turns_created_at_idx`; внешний ключ `ai_runs_turn_id_ai_turns_id_fk` `ON DELETE SET NULL`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план меняет правкой скриптом или заменяет, должны быть такими, как в `cfe4c08`: иначе правка потеряет чужие изменения.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
2ca0fb453c866268f5cfa6fe0c3fedf855999e7a apps/api/src/db/schema.ts
bd95bf30d7901f9eadf8855a8803c7987839b02d apps/api/src/db/errors.ts
ddfe179ae8d3a1785b2d23f48fa617d056210f1b apps/api/test/migrate.int-spec.ts
0325205a96e81567e8583c4b90d3d38b6eb18322 apps/api/test/schema.int-spec.ts
0d3811c915711d7fb6885e5baf3fb9f02a76283f apps/api/test/customer-name-tables.int-spec.ts
40e4969be1d6a715d64c1c0a8ed2f7d49e6c2c90 apps/api/src/ai/ai-trace.ts
200b2c2bdc822fcb93bc18096ef19feceb0129fd apps/api/src/search/search-retention.ts
0f3d1f34b1b745ccfaf1c34d6d63dad339aa40ab apps/api/src/worker/cleanup.service.ts
4ba7b2d842827f9feeafed44bbbe49957ed8b91c apps/api/src/config/config.ts
1ac102d138aaba40a29c0f710f158c6776c3cd6e deploy/compose.yaml
4e692d669d8965f5e787c214c8e36592f07ae80a deploy/deploy.sh
96fa75d166c035b76e8a6b550a9405413186fc5c .github/workflows/deploy.yml
5f64228401c6fbc4207897d6688affbd4d554a6c tsconfig.json
5b9b3a27f455607b92ff2ad561b170741e70d375 README.md
91de72c0374953ab4541356652612bea3f3104f7 docs/superpowers/specs/2026-10-05-travel-platform-design.md
234c2ffde10cab8d7f5fdcb11483eda89205bc05 docs/superpowers/plans/2026-10-16-stage-6/README.md
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/test/ops-tables.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, databaseUrlFor, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/**
 * What migration 0037 (stage 6, part 3) prepares for the working number while the tables are small:
 * the indexes of the failed passes of the AI and of the age of the turns, a pass that outlives its
 * turn, and a database only its owner connects to. A database of its own, migrated: no row of these
 * tests reaches another file.
 */
describe('the tables before the working number', () => {
  const created: string[] = [];
  const probeRole = `amin_probe_${randomBytes(3).toString('hex')}`;
  const probePassword = randomBytes(12).toString('hex');
  let url: string;
  let client: pg.Client;

  /** A conversation with one turn `turnAgeDays` old and `passes` passes, the first `failed` failed. */
  const seed = async (passes: number, failed: number, turnAgeDays = 0) => {
    const customer = await client.query<{ id: string }>(
      'INSERT INTO customers DEFAULT VALUES RETURNING id',
    );
    const conversation = await client.query<{ id: string }>(
      `INSERT INTO conversations (customer_id, channel, mode) VALUES ($1, 'whatsapp', 'ai') RETURNING id`,
      [customer.rows[0]!.id],
    );
    const conversationId = conversation.rows[0]!.id;
    const turn = await client.query<{ id: string }>(
      `INSERT INTO ai_turns (conversation_id, status, lease_until, created_at, finished_at)
       VALUES ($1, 'done', now(), now() - make_interval(days => $2::int), now()) RETURNING id`,
      [conversationId, turnAgeDays],
    );
    const turnId = turn.rows[0]!.id;
    const runs = await client.query<{ id: string }>(
      `INSERT INTO ai_runs (turn_id, conversation_id, model, effort, status, error, finished_at)
       SELECT $1, $2, 'gpt-6-luna', 'low',
         CASE WHEN n <= $4::int THEN 'failed' ELSE 'replied' END,
         CASE WHEN n <= $4::int THEN 'model_unavailable' END, now()
       FROM generate_series(1, $3::int) AS n RETURNING id`,
      [turnId, conversationId, passes, failed],
    );
    return { turnId, runIds: runs.rows.map((row) => row.id) };
  };

  /** The plan of `statement` with sequential scans off: which index it can read. */
  const plan = async (statement: string): Promise<string> => {
    await client.query('SET enable_seqscan = off');
    try {
      const { rows } = await client.query<{ 'QUERY PLAN': string }>(`EXPLAIN ${statement}`);
      return rows.map((row) => row['QUERY PLAN']).join('\n');
    } finally {
      await client.query('RESET enable_seqscan');
    }
  };

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
    const admin = new pg.Client({ connectionString: inject('adminUrl') });
    await admin.connect();
    try {
      await admin.query(`DROP ROLE IF EXISTS ${pg.escapeIdentifier(probeRole)}`);
    } finally {
      await admin.end();
    }
  });

  it('reads the failed passes of the AI by an index of their own', async () => {
    await seed(200, 3);
    await client.query('ANALYZE ai_runs');

    const { rows } = await client.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'ai_runs_failed_created_at_idx'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexdef).toContain('(created_at, id)');
    expect(rows[0]!.indexdef).toContain("WHERE (status = 'failed'::text)");
    // The «AI» tab of «Ошибки»: a page of the failed passes of 30 days, newest first.
    expect(
      await plan(`SELECT id FROM ai_runs WHERE status = 'failed'
        AND created_at > now() - interval '30 days' ORDER BY created_at DESC, id DESC LIMIT 51`),
    ).toContain('ai_runs_failed_created_at_idx');
    // The alert ai_failing: the failed passes of 15 minutes.
    expect(
      await plan(`SELECT count(*) FROM ai_runs WHERE created_at > now() - interval '15 minutes'
        AND status = 'failed'
        AND coalesce(error, '') NOT IN ('model_quota_exceeded', 'model_unauthorized')`),
    ).toContain('ai_runs_failed_created_at_idx');
  });

  it('reads the old turns by their age', async () => {
    await seed(1, 0, 200);
    await client.query('ANALYZE ai_turns');

    expect(
      await plan(`SELECT id FROM ai_turns WHERE created_at < now() - interval '180 days'
        AND status <> 'running' ORDER BY created_at LIMIT 1000`),
    ).toContain('ai_turns_created_at_idx');
  });

  it('keeps the passes of a turn that goes, without their turn', async () => {
    const { turnId, runIds } = await seed(2, 1, 200);

    await client.query('DELETE FROM ai_turns WHERE id = $1', [turnId]);

    const { rows } = await client.query<{ id: string; turn_id: string | null }>(
      'SELECT id, turn_id FROM ai_runs WHERE id = ANY($1::uuid[]) ORDER BY id',
      [runIds],
    );
    expect(rows).toEqual(runIds.sort().map((id) => ({ id, turn_id: null })));
  });

  it('lets only the owner connect to the database of the platform, and any role to the others', async () => {
    const admin = new pg.Client({ connectionString: inject('adminUrl') });
    await admin.connect();
    try {
      await admin.query(
        `CREATE ROLE ${pg.escapeIdentifier(probeRole)} LOGIN PASSWORD '${probePassword}'`,
      );
    } finally {
      await admin.end();
    }
    const as = (target: string) => {
      const address = new URL(target);
      address.username = probeRole;
      address.password = probePassword;
      return new pg.Client({ connectionString: address.toString() });
    };

    const refused = as(url);
    const error = await refused.connect().then(
      () => undefined,
      (reason: unknown) => reason,
    );
    await refused.end().catch(() => undefined);
    expect(error).toBeInstanceOf(pg.DatabaseError);
    expect((error as pg.DatabaseError).code).toBe('42501');
    // WAHA's role makes its own databases from the maintenance one: that stays open to it.
    const other = as(databaseUrlFor(inject('adminUrl'), 'postgres'));
    await other.connect();
    await other.end();
    const publicConnect = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM pg_database d,
         aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a
       WHERE d.datname = current_database() AND a.grantee = 0 AND a.privilege_type = 'CONNECT'`,
    );
    expect(publicConnect.rows).toEqual([{ count: 0 }]);
  });

  it('runs 0037 again over itself', async () => {
    const reopened = await reopenMigrationsFrom(client, '0037_ops_indexes');

    expect(reopened).toBe(1);
    expect(await runMigrations(url)).toEqual({ applied: 1 });
    const indexes = await client.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
       WHERE indexname IN ('ai_runs_failed_created_at_idx', 'ai_turns_created_at_idx')
       ORDER BY indexname`,
    );
    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      'ai_runs_failed_created_at_idx',
      'ai_turns_created_at_idx',
    ]);
    const key = await client.query<{ confdeltype: string }>(
      "SELECT confdeltype FROM pg_constraint WHERE conname = 'ai_runs_turn_id_ai_turns_id_fk'",
    );
    expect(key.rows).toEqual([{ confdeltype: 'n' }]);
  });
});
```

Затем прежние тесты, которые знают число миграций и список индексов (скрипт; каждое место — с проверкой, сколько раз оно встречается):

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, times in pairs:
        if text.count(old) != times:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}, expected {times}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/test/migrate.int-spec.ts', [
    ("expect(result).toEqual({ applied: 37 });", "expect(result).toEqual({ applied: 38 });", 1),
    ("[{ count: '37' }]", "[{ count: '38' }]", 3),
    ("[{ applied: 37 }, { applied: 0 }]", "[{ applied: 38 }, { applied: 0 }]", 1),
])
edit('apps/api/test/schema.int-spec.ts', [
    (
        """      'ai_runs_created_at_idx',
      'ai_runs_pkey',
""",
        """      'ai_runs_created_at_idx',
      'ai_runs_failed_created_at_idx',
      'ai_runs_pkey',
""",
        1,
    ),
    (
        """      'ai_turns_conversation_id_idx',
      'ai_turns_pkey',
""",
        """      'ai_turns_conversation_id_idx',
      'ai_turns_created_at_idx',
      'ai_turns_pkey',
""",
        1,
    ),
])
# 0035 run again now runs 0036 and 0037 after it: both are safe to run again.
edit('apps/api/test/customer-name-tables.int-spec.ts', [
    ("expect(reopened).toBe(2);", "expect(reopened).toBe(3);", 1),
    ("expect(await runMigrations(url)).toEqual({ applied: 2 });", "expect(await runMigrations(url)).toEqual({ applied: 3 });", 1),
])
print('tests updated')
PY
```

Expected: `tests updated`.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/ops-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/customer-name-tables.int-spec.ts`

Expected: FAIL — `Test Files  4 failed (4)`, `Tests  10 failed | 17 passed (27)`: `migrate.int-spec.ts` — `expected { applied: 37 } to deeply equal { applied: 38 }` (и `count: '37'`); `schema.int-spec.ts` — `expected [ …(111) ] to deeply equal [ …(113) ]`; `customer-name-tables.int-spec.ts` — `expected 2 to be 3`; `ops-tables.int-spec.ts` — индекса нет (`expected [] to have a length of 1 but got +0`), в плане запроса нет `ai_turns_created_at_idx`, проходы ушли каскадом с ходом (`expected [] to deeply equal [ { …(2) }, { …(2) } ]`), роль без прав вошла (`expected undefined to be an instance of DatabaseError`), `Error: No migration 0037_ops_indexes`.

- [ ] **Step 4: Индексы и внешний ключ в схеме**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

SCHEMA = Path('apps/api/src/db/schema.ts')
edits = [
    (
        """    // The turns of a conversation; also what its removal deletes without reading the table.
    index('ai_turns_conversation_id_idx').on(t.conversationId, t.createdAt),
""",
        """    // The turns of a conversation; also what its removal deletes without reading the table.
    index('ai_turns_conversation_id_idx').on(t.conversationId, t.createdAt),
    // The turns by their age: the cleanup removes those older than 180 days (stage 6, part 3).
    index('ai_turns_created_at_idx').on(t.createdAt),
""",
    ),
    (
        """    turnId: uuid('turn_id')
      .notNull()
      .references(() => aiTurns.id, { onDelete: 'cascade' }),
""",
        """    /**
     * The turn of the pass; empty once the cleanup removed the turn (older than 180 days, stage 6,
     * part 3): the pass itself — counts, cost, codes — stays for good.
     */
    turnId: uuid('turn_id').references(() => aiTurns.id, { onDelete: 'set null' }),
""",
    ),
    (
        """    // The cost by day (the «AI» section) and the daily limit: the runs of a range of time.
    index('ai_runs_created_at_idx').on(t.createdAt),
""",
        """    // The cost by day (the «AI» section) and the daily limit: the runs of a range of time.
    index('ai_runs_created_at_idx').on(t.createdAt),
    // The failed passes by their time (stage 6, part 3): the «AI» tab of «Ошибки» (a page by the
    // time and the id) and the alert ai_failing read them without the passes that did not fail.
    index('ai_runs_failed_created_at_idx')
      .on(t.createdAt, t.id)
      .where(sql`${t.status} = 'failed'`),
""",
    ),
]
text = SCHEMA.read_text()
for old, new in edits:
    if text.count(old) != 1:
        raise SystemExit(f'schema.ts: {text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
SCHEMA.write_text(text)
print('schema.ts updated')
PY
```

Expected: `schema.ts updated`.

Пустой `turn_id` меняет тип `aiRuns.turnId` на `string | null`: трасса ответа читает проходы хода по `turn_id` и без хода — один свой проход (`leftJoin`; ход удаляет очистка задачи 2).

Замените содержимое `apps/api/src/ai/ai-trace.ts` целиком на:

```ts
import {
  AI_TRACE_CALLS_MAX,
  AI_TRACE_RUNS_MAX,
  type AiRunView,
  type AiToolCallView,
  type AiTrace,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { aiRuns, aiTurns, toolCalls } from '../db/schema.js';
import { TOOL_CALL_RETENTION_DAYS } from './tool-call-retention.js';

/**
 * The trace of the AI's turn behind one of its replies (spec, section 9, `GET /messages/:id/trace`;
 * stage 4, part 5). The reply names its pass (`ai_runs.reply_message_id`, a unique index); the
 * trace is every pass of that turn — the ones the customer's new messages superseded too — the
 * latest AI_TRACE_RUNS_MAX of them, oldest first, each with its calls of tools in order: the latest
 * AI_TRACE_CALLS_MAX calls of them all, so a turn of many passes loses the oldest calls, never those
 * of the pass that replied (stage 4, part 6). Three queries by indexes, none of them over the
 * table. A pass the database still calls `running` whose
 * turn is over, or whose lease ran out, was left behind by a worker that stopped: it shows as
 * `interrupted` (stage 4 plan, «Переносы из части 4»). A reply whose turn the cleanup removed
 * (older than 180 days, stage 6, part 3) shows its own pass alone. Errors carry no customer's data.
 */
@Injectable()
export class AiTraces {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The trace of the reply `messageId`; undefined when no pass of the AI queued it. */
  async ofReply(messageId: string): Promise<AiTrace | undefined> {
    return withoutCustomerData('read a trace of the AI', async () => {
      const [replied] = await this.db
        .select({ id: aiRuns.id, turnId: aiRuns.turnId, conversationId: aiRuns.conversationId })
        .from(aiRuns)
        .where(eq(aiRuns.replyMessageId, messageId));
      if (replied === undefined) return undefined;
      const ofTurn =
        replied.turnId === null ? eq(aiRuns.id, replied.id) : eq(aiRuns.turnId, replied.turnId);
      const runs = (
        await this.db
          .select({
            ...getTableColumns(aiRuns),
            leftBehind: sql<boolean>`(${aiTurns.id} is null or ${aiTurns.status} <> 'running' or ${aiTurns.leaseUntil} < now())`,
            toolCallsRemoved: sql<boolean>`(${aiRuns.createdAt} < now() - make_interval(days => ${sql.raw(String(TOOL_CALL_RETENTION_DAYS))}))`,
          })
          .from(aiRuns)
          .leftJoin(aiTurns, eq(aiTurns.id, aiRuns.turnId))
          .where(ofTurn)
          .orderBy(desc(aiRuns.createdAt), desc(aiRuns.id))
          .limit(AI_TRACE_RUNS_MAX)
      ).reverse();
      // The newest calls first (the ids of the passes are uuidv7: they grow with the time they
      // were written), then back in their order for the trace.
      const calls = (
        await this.db
          .select()
          .from(toolCalls)
          .where(
            inArray(
              toolCalls.aiRunId,
              runs.map((run) => run.id),
            ),
          )
          .orderBy(desc(toolCalls.aiRunId), desc(toolCalls.step), desc(toolCalls.createdAt))
          .limit(AI_TRACE_CALLS_MAX)
      ).reverse();
      const callsOf = Map.groupBy(calls, (call) => call.aiRunId);
      return {
        messageId,
        conversationId: replied.conversationId,
        runs: runs.map((run): AiRunView => ({
          id: run.id,
          status: run.status === 'running' && run.leftBehind ? 'interrupted' : run.status,
          model: run.model,
          effort: run.effort,
          promptVersions: run.promptVersions,
          steps: run.steps,
          inputTokens: run.inputTokens,
          cacheReadTokens: run.cacheReadTokens,
          cacheWriteTokens: run.cacheWriteTokens,
          outputTokens: run.outputTokens,
          reasoningTokens: run.reasoningTokens,
          costUsd: run.costUsd,
          durationMs: run.durationMs,
          error: run.error,
          createdAt: run.createdAt.toISOString(),
          finishedAt: run.finishedAt?.toISOString() ?? null,
          reply: run.id === replied.id,
          toolCallsRemoved: run.toolCallsRemoved,
          toolCalls: (callsOf.get(run.id) ?? []).map((call): AiToolCallView => ({
            id: call.id,
            step: call.step,
            name: call.name,
            input: call.input,
            output: call.output,
            status: call.status,
            error: call.error,
            durationMs: call.durationMs,
            createdAt: call.createdAt.toISOString(),
          })),
        })),
      };
    });
  }
}
```

- [ ] **Step 5: Создать миграцию**

Run: `pnpm --filter @amin/api db:generate --name ops_indexes`

Expected: код выхода 0; в конце вывода — `[✓] Your SQL migration file ➜ drizzle/0037_ops_indexes.sql 🚀`; `0037_snapshot.json` — с `prevId` снимка `0036`. drizzle-kit пишет те же изменения, что шаг 6, но без `IF NOT EXISTS`/`IF EXISTS` и без `REVOKE`.

Снимок `0037_snapshot.json` и `_journal.json` остаются как их написал drizzle-kit.

- [ ] **Step 6: Написать миграцию**

Замените содержимое `apps/api/drizzle/0037_ops_indexes.sql` целиком на:

```sql
-- drizzle-kit (`db:generate --name ops_indexes`) by schema.ts, then made safe to run again by hand
-- (stage 6, part 3), as every migration after 0026: an index is made only when missing, the
-- foreign key is dropped when there and made again, the privilege is revoked again.
--
-- Before the working number, while the tables are small. A plain CREATE INDEX holds the writes to
-- its table while it builds — milliseconds at these sizes. CREATE INDEX CONCURRENTLY would not, but
-- it cannot run inside a transaction, and the migrator applies every pending migration in one
-- (migrate.ts); after the launch a new index goes CONCURRENTLY, in a migration of its own outside
-- the transaction (the map of stage 6, section 6). Each statement waits at most 10 s for a lock
-- (MIGRATE_LOCK_TIMEOUT): a deploy that cannot have it is refused, nothing changed.
--
-- The failed passes of the AI by their time: the «AI» tab of «Ошибки» (a page of 30 days by the
-- time and the id) and the alert ai_failing (15 minutes) read them without the passes that did not.
CREATE INDEX IF NOT EXISTS "ai_runs_failed_created_at_idx" ON "ai_runs" USING btree ("created_at","id") WHERE "ai_runs"."status" = 'failed';--> statement-breakpoint
-- The turns by their age: the cleanup removes those older than 180 days.
CREATE INDEX IF NOT EXISTS "ai_turns_created_at_idx" ON "ai_turns" USING btree ("created_at");--> statement-breakpoint
-- A pass outlives its turn: the turn goes after 180 days, the pass (counts, cost, codes — the cost
-- by day) stays for good with turn_id emptied.
ALTER TABLE "ai_runs" ALTER COLUMN "turn_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_turn_id_ai_turns_id_fk";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_turn_id_ai_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."ai_turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Only the owner (and a superuser) connects to the database of the platform: WAHA's role `waha`
-- (deploy.sh) keeps the databases it makes itself and has no business here (stage 3, part 7). By
-- its own name, so the databases of the tests get the same. A restored copy does not: pg_dump
-- leaves the privileges of the database out, and its journal says 0037 is applied (README).
DO $$
BEGIN
  EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM PUBLIC', current_database());
END
$$;
```

- [ ] **Step 7: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/ops-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/customer-name-tables.int-spec.ts && pnpm --filter @amin/api db:check`

Expected: PASS — `Test Files  4 passed (4)`, `Tests  27 passed (27)`; `db:check` — `Everything's fine 🐶🔥`.

- [ ] **Step 8: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3266 passed (3266)`, `Test Files  331 passed (331)`; `prettier`, `eslint` и `pnpm build` — код 0. Отступление прогона (план исправлен, файл записан из плана, шаг повторён): первый полный прогон упал на `typecheck` — `src/ai/ai-trace.ts(48,18): error TS2769: No overload matches this call` (`eq(aiRuns.turnId, replied.turnId)` с пустым `turnId`): замена `ai-trace.ts` перенесена сюда из задачи 2 (шаг 4), тест трассы без хода остался в задаче 2.

- [ ] **Step 9: Коммит**

```bash
git add apps/api/src/db/schema.ts apps/api/src/ai/ai-trace.ts apps/api/drizzle/0037_ops_indexes.sql apps/api/drizzle/meta/0037_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/test/ops-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/customer-name-tables.int-spec.ts
git commit -m "feat(db): indexes of the failed passes and of the age of the turns, a pass outlives its turn, only the owner connects to the database (migration 0037)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Очистка — ходы AI старше 180 дней, гонка заявки с очисткой поисков (23001), трасса прохода без хода

`cleanup.run` получает шаг `removeOldAiTurns`: законченные ходы старше 180 дней удаляются пачками (1 000 за раз, не больше 20 пачек за запуск) по `ai_turns_created_at_idx`; их проходы остаются (`turn_id` пустеет — задача 1). Строк хода немного (~1 на ответ AI), текста в них нет — срок держит таблицу вровень с остальными сроками, а расход по дням не теряется. `removeOldSearches` переживает заявку, сделанную на предложение пачки между выбором и удалением: `RESTRICT` даёт 23001 на удалении предложений этой пачки (ничего не удалено), очистка выбирает пачку заново — поиск заявки уже не попадает — и идёт дальше, а не роняет весь `cleanup.run` (перенос этапа 4, часть 1). Трасса ответа, чей ход удалён, показывает один его проход.

**Files:**
- Create: `apps/api/src/ai/ai-turn-retention.ts`
- Modify: `apps/api/src/search/search-retention.ts`, `apps/api/src/worker/cleanup.service.ts`, `apps/api/src/db/errors.ts` (замена целиком)
- Test: `apps/api/test/ai-turn-retention.int-spec.ts`, `apps/api/test/search-retention-race.int-spec.ts` (новые)

**Interfaces:**
- Consumes: `aiRuns.turnId` `string | null`, `ai_turns_created_at_idx`, `AiTraces.ofReply` для прохода без хода (задача 1).
- Produces: `removeOldAiTurns(db, now, limits?)`, `AI_TURN_RETENTION_DAYS` (180), `AI_TURN_RETENTION_BATCH` (1 000), `AI_TURN_RETENTION_MAX_BATCHES` (20); `CleanupResult.aiTurns`; `PgErrorCode.restrictViolation` (`'23001'`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/ai-turn-retention.int-spec.ts`:

```ts
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import {
  AI_TURN_RETENTION_BATCH,
  AI_TURN_RETENTION_DAYS,
  AI_TURN_RETENTION_MAX_BATCHES,
  removeOldAiTurns,
} from '../src/ai/ai-turn-retention.js';
import { AiTraces } from '../src/ai/ai-trace.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { aiRuns, aiTurns, conversations, customers, messages } from '../src/db/schema.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The turns of the AI are kept 180 days; their passes stay for good (stage 6, part 3). */
describe('the retention of the turns of the AI', () => {
  let pool: pg.Pool;
  let db: Db;
  /** Customers this file created: their conversations (and turns, passes, messages) go after each test. */
  const created: string[] = [];

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    if (created.length === 0) return;
    await db.delete(conversations).where(inArray(conversations.customerId, created));
    await db.delete(customers).where(inArray(customers.id, created));
    created.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  const newConversation = async (): Promise<string> => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!.id;
  };
  /** A turn of a new conversation made `daysAgo` days before `now`, with one pass; over unless running. */
  const seedTurn = async (now: Date, daysAgo: number, status: 'done' | 'running' = 'done') => {
    const conversationId = await newConversation();
    const createdAt = new Date(now.getTime() - daysAgo * DAY_MS);
    const [turn] = await db
      .insert(aiTurns)
      .values({
        conversationId,
        status,
        leaseUntil: createdAt,
        createdAt,
        finishedAt: status === 'running' ? null : createdAt,
      })
      .returning({ id: aiTurns.id });
    const [run] = await db
      .insert(aiRuns)
      .values({
        turnId: turn!.id,
        conversationId,
        model: 'gpt-6-luna',
        effort: 'low',
        status: 'replied',
        costUsd: 0.0004,
        createdAt,
        finishedAt: createdAt,
      })
      .returning({ id: aiRuns.id });
    return { conversationId, turnId: turn!.id, runId: run!.id };
  };
  const turnsLeft = async (ids: string[]) =>
    (await db.select({ id: aiTurns.id }).from(aiTurns).where(inArray(aiTurns.id, ids))).map(
      (row) => row.id,
    );

  it('removes the turns over more than 180 days ago, keeps their passes, a running turn and the rest', async () => {
    const now = new Date();
    const old = await seedTurn(now, AI_TURN_RETENTION_DAYS + 1);
    const running = await seedTurn(now, AI_TURN_RETENTION_DAYS + 2, 'running');
    const kept = await seedTurn(now, AI_TURN_RETENTION_DAYS - 1);

    expect(await removeOldAiTurns(db, now)).toBe(1);

    expect((await turnsLeft([old.turnId, running.turnId, kept.turnId])).sort()).toEqual(
      [running.turnId, kept.turnId].sort(),
    );
    const passes = await db
      .select({ id: aiRuns.id, turnId: aiRuns.turnId, costUsd: aiRuns.costUsd })
      .from(aiRuns)
      .where(inArray(aiRuns.id, [old.runId, kept.runId]))
      .orderBy(aiRuns.createdAt);
    expect(passes).toEqual([
      { id: old.runId, turnId: null, costUsd: 0.0004 },
      { id: kept.runId, turnId: kept.turnId, costUsd: 0.0004 },
    ]);
  });

  it('removes them in batches, oldest first, and no more batches than a run allows', async () => {
    const now = new Date();
    const turns: string[] = [];
    for (let day = 0; day < 5; day += 1)
      turns.push((await seedTurn(now, AI_TURN_RETENTION_DAYS + 10 - day)).turnId);

    expect(await removeOldAiTurns(db, now, { batch: 2, maxBatches: 2 })).toBe(4);
    // The newest of the five is the one left for the next run.
    expect(await turnsLeft(turns)).toEqual([turns[4]]);
    expect(await removeOldAiTurns(db, now, { batch: 2, maxBatches: 2 })).toBe(1);
    expect(await turnsLeft(turns)).toEqual([]);
  });

  it('keeps each run small: a thousand turns a batch, twenty batches a run', () => {
    expect(AI_TURN_RETENTION_DAYS).toBe(180);
    expect(AI_TURN_RETENTION_BATCH).toBe(1000);
    expect(AI_TURN_RETENTION_MAX_BATCHES).toBe(20);
  });

  it('is part of the cleanup job', async () => {
    const now = new Date();
    const old = await seedTurn(now, AI_TURN_RETENTION_DAYS + 1);
    const lines: { fields: unknown; message: string }[] = [];
    const logger = {
      info: (fields: unknown, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;

    const result = await new CleanupService(db, logger).run(now);

    expect(await turnsLeft([old.turnId])).toEqual([]);
    expect(result.aiTurns).toBeGreaterThanOrEqual(1);
    expect(lines).toEqual([{ fields: result, message: 'cleanup done' }]);
  });

  it('shows the trace of a reply whose turn went: its own pass alone', async () => {
    const now = new Date();
    const { conversationId, turnId, runId } = await seedTurn(now, AI_TURN_RETENTION_DAYS + 1);
    const [reply] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Нашёл два тура',
        status: 'sent',
        occurredAt: new Date(now.getTime() - (AI_TURN_RETENTION_DAYS + 1) * DAY_MS),
      })
      .returning({ id: messages.id });
    await db.update(aiRuns).set({ replyMessageId: reply!.id }).where(eq(aiRuns.id, runId));
    // A pass the customer's new message superseded: of the same turn, not the reply.
    await db.insert(aiRuns).values({
      turnId,
      conversationId,
      model: 'gpt-6-luna',
      effort: 'low',
      status: 'superseded',
      createdAt: new Date(now.getTime() - (AI_TURN_RETENTION_DAYS + 2) * DAY_MS),
      finishedAt: new Date(now.getTime() - (AI_TURN_RETENTION_DAYS + 2) * DAY_MS),
    });
    const traces = new AiTraces(db);
    expect((await traces.ofReply(reply!.id))?.runs.map((run) => run.status)).toEqual([
      'superseded',
      'replied',
    ]);

    await removeOldAiTurns(db, now);

    const trace = await traces.ofReply(reply!.id);
    expect(trace?.conversationId).toBe(conversationId);
    expect(
      trace?.runs.map((run) => ({ id: run.id, status: run.status, reply: run.reply })),
    ).toEqual([{ id: runId, status: 'replied', reply: true }]);
  });
});
```

Создайте `apps/api/test/search-retention-race.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, like, type SQL } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, leads, offers, searches, suppliers } from '../src/db/schema.js';
import { removeOldSearches, SEARCH_RETENTION_DAYS } from '../src/search/search-retention.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const runId = randomBytes(3).toString('hex');
/** The searches of this file: removed after each test, whatever the test left. */
const HASH_PREFIX = `test-search-retention-race-${runId}-`;

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

/**
 * A lead made on an offer of an old search between the moment the cleanup picks the search and the
 * moment it removes the offers: RESTRICT refuses the removal (23001). The cleanup passes the search
 * over and goes on, instead of failing as a whole (stage 4, part 1 carry; stage 6, part 3).
 */
describe('the retention of searches when a lead comes meanwhile', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let counter = 0;
  const created: string[] = [];

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(leads).where(inArray(leads.customerId, created));
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(searches).where(like(searches.queryHash, `${HASH_PREFIX}%`));
  });

  afterAll(async () => {
    await pool.end();
  });

  /** A search made `daysAgo` days before `now` with two offers. */
  const seedSearch = async (now: Date, daysAgo: number) => {
    const createdAt = new Date(now.getTime() - daysAgo * DAY_MS);
    const [search] = await db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `${HASH_PREFIX}${(counter += 1)}`,
        partial: false,
        resultCount: 2,
        supplierResults: [],
        durationMs: 10,
        createdAt,
      })
      .returning({ id: searches.id });
    const rows = await db
      .insert(offers)
      .values(
        [1, 2].map((rank) => ({
          searchId: search!.id,
          rank,
          supplierId: kompasId,
          externalOfferId: `0x${rank}`,
          request: {},
          hotelExternalId: '1',
          hotelName: 'Hotel',
          resortExternalId: '2',
          resortName: 'Resort',
          room: 'STD',
          meal: 'AI',
          checkIn: '2026-11-03',
          nights: 7,
          adults: 2,
          price: 1000,
          currency: 'USD',
          hotelAvailability: 'yes' as const,
          flightThere: 'yes' as const,
          flightBack: 'yes' as const,
          raw: {},
          createdAt,
        })),
      )
      .returning({ id: offers.id });
    return { searchId: search!.id, offerIds: rows.map((row) => row.id) };
  };
  /** A lead of a new conversation on `offerId`. */
  const makeLead = async (offerId: string) => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    await db.insert(leads).values({
      conversationId: conversation!.id,
      customerId: customer!.id,
      offerId,
      source: 'ai',
      priceAtSearch: 1000,
      recheckStatus: 'unconfirmed',
      currency: 'USD',
      customerName: 'Айгуль',
    });
  };
  /** `db`, whose first removal of offers makes a lead on `offerId` just before it runs. */
  const racing = (offerId: string): Db => {
    let raced = false;
    return new Proxy(db, {
      get(target, property, receiver) {
        if (property !== 'delete') return Reflect.get(target, property, receiver) as unknown;
        return (table: typeof offers) => {
          const statement = target.delete(table);
          if (table !== offers || raced) return statement;
          raced = true;
          return {
            where: async (condition: SQL | undefined) => {
              await makeLead(offerId);
              return statement.where(condition);
            },
          };
        };
      },
    });
  };
  const searchesLeft = async (ids: string[]) =>
    (await db.select({ id: searches.id }).from(searches).where(inArray(searches.id, ids))).map(
      (row) => row.id,
    );

  it('passes over the search a lead took meanwhile and removes the others of the batch', async () => {
    const now = new Date();
    const ofLead = await seedSearch(now, SEARCH_RETENTION_DAYS + 5);
    const other = await seedSearch(now, SEARCH_RETENTION_DAYS + 4);

    const result = await removeOldSearches(racing(ofLead.offerIds[0]!), now, {
      batch: 2,
      maxBatches: 5,
    });

    expect(result).toEqual({ searches: 1, offers: 2 });
    expect(await searchesLeft([ofLead.searchId, other.searchId])).toEqual([ofLead.searchId]);
    expect(
      await db.select({ id: offers.id }).from(offers).where(eq(offers.searchId, ofLead.searchId)),
    ).toHaveLength(2);
  });

  it('lets the cleanup job finish', async () => {
    const now = new Date();
    const ofLead = await seedSearch(now, SEARCH_RETENTION_DAYS + 5);
    const logger = { info: () => undefined } as unknown as PinoLogger;

    const result = await new CleanupService(racing(ofLead.offerIds[0]!), logger).run(now);

    expect(result.searches).toBeGreaterThanOrEqual(0);
    expect(await searchesLeft([ofLead.searchId])).toEqual([ofLead.searchId]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/ai-turn-retention.int-spec.ts apps/api/test/search-retention-race.int-spec.ts`

Expected: FAIL — `Test Files  2 failed (2)`, `Tests  2 failed (2)`: `ai-turn-retention.int-spec.ts` — `Error: Cannot find module '../src/ai/ai-turn-retention.js'`; `search-retention-race.int-spec.ts` — оба теста: `Failed query: delete from "offers" where "offers"."search_id" in ($1, $2)`, `code: '23001'`, `constraint: 'leads_offer_id_offers_id_fk'` (настоящий `RESTRICT` PostgreSQL).

- [ ] **Step 3: Срок ходов и гонка с заявкой**

Создайте `apps/api/src/ai/ai-turn-retention.ts`:

```ts
import { and, asc, inArray, lt, ne } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { aiTurns } from '../db/schema.js';

/**
 * A turn of the AI is kept this long after it started (stage 6, part 3). It holds no text — a
 * conversation, a status, a lease and times — and its passes (`ai_runs`: counts, cost, codes) stay
 * for good: their turn_id is emptied (ON DELETE SET NULL), the trace of an old reply shows its own
 * pass alone.
 */
export const AI_TURN_RETENTION_DAYS = 180;

/**
 * How much one cleanup removes: AI_TURN_RETENTION_BATCH turns per statement, at most
 * AI_TURN_RETENTION_MAX_BATCHES statements per run (20 000 turns). The cleanup runs every 15
 * minutes; a working number makes a few hundred turns a day.
 */
export const AI_TURN_RETENTION_BATCH = 1_000;
export const AI_TURN_RETENTION_MAX_BATCHES = 20;

export interface AiTurnRetentionLimits {
  batch: number;
  maxBatches: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the turns that started more than AI_TURN_RETENTION_DAYS ago and are over, oldest first,
 * in bounded batches picked by `ai_turns_created_at_idx`; a turn still `running` stays (its lease
 * is the business of `AiTurns`). Returns how many went.
 */
export async function removeOldAiTurns(
  db: Db,
  now: Date,
  limits: AiTurnRetentionLimits = {
    batch: AI_TURN_RETENTION_BATCH,
    maxBatches: AI_TURN_RETENTION_MAX_BATCHES,
  },
): Promise<number> {
  const before = new Date(now.getTime() - AI_TURN_RETENTION_DAYS * DAY_MS);
  let removed = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = db
      .select({ id: aiTurns.id })
      .from(aiTurns)
      .where(and(lt(aiTurns.createdAt, before), ne(aiTurns.status, 'running')))
      .orderBy(asc(aiTurns.createdAt))
      .limit(limits.batch);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result = await db.delete(aiTurns).where(inArray(aiTurns.id, old));
    const count = result.rowCount ?? 0;
    removed += count;
    if (count < limits.batch) break;
  }
  return removed;
}
```

Замените содержимое `apps/api/src/db/errors.ts` целиком на:

```ts
import pg from 'pg';

/** SQLSTATE codes the application branches on (PostgreSQL appendix A). */
export const PgErrorCode = {
  /** A row a foreign key `ON DELETE RESTRICT` refers to was to be removed. */
  restrictViolation: '23001',
  uniqueViolation: '23505',
  foreignKeyViolation: '23503',
  checkViolation: '23514',
  /** The statement ran into `statement_timeout`. */
  queryCanceled: '57014',
} as const;

/**
 * Drizzle wraps every driver error in its own error and keeps the PostgreSQL error on `cause`,
 * so `code` is not on what a caller catches. Walks the cause chain to the PostgreSQL error.
 */
export function findPgError(error: unknown): pg.DatabaseError | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current !== null && current !== undefined; depth += 1) {
    if (current instanceof pg.DatabaseError) return current;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/** True when `error` is, or wraps, a unique violation — of one named constraint or index if given. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const pgError = findPgError(error);
  if (pgError?.code !== PgErrorCode.uniqueViolation) return false;
  return constraint === undefined || pgError.constraint === constraint;
}
```

Замените содержимое `apps/api/src/search/search-retention.ts` целиком на:

```ts
import { and, asc, eq, inArray, lt, notExists } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { findPgError, PgErrorCode } from '../db/errors.js';
import { leads, offers, searches } from '../db/schema.js';

/** Searches and their offers are kept this long (stage 2 plan, section 3). */
export const SEARCH_RETENTION_DAYS = 30;

/**
 * How much one cleanup removes: SEARCH_RETENTION_BATCH searches with their offers per pair of
 * statements (a search has at most a few thousand offers, so a statement stays well within the
 * statement timeout), at most SEARCH_RETENTION_MAX_BATCHES pairs per run. The cleanup runs every
 * 15 minutes, so a backlog — the first run after a long stop — goes away over a few runs instead
 * of one long one.
 */
export const SEARCH_RETENTION_BATCH = 20;
export const SEARCH_RETENTION_MAX_BATCHES = 50;

export interface SearchRetentionLimits {
  batch: number;
  maxBatches: number;
}

export interface SearchRetentionResult {
  searches: number;
  offers: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the searches older than SEARCH_RETENTION_DAYS with their offers, oldest first, in bounded
 * batches. The offers go first, by their search (the index `offers_search_id_rank_key`), then the
 * searches: a run cut short leaves no offer without its search. The numbers the AI gave the offers
 * (`conversation_offers`) go with them.
 *
 * An offer a lead refers to stays, and its search with it: the batch is picked among the searches
 * none of whose offers a lead refers to (the offers of a search by `offers_search_id_rank_key`,
 * their leads by `leads_offer_id_idx`). The foreign key `leads.offer_id` is `ON DELETE RESTRICT`,
 * so a mistake here fails instead of removing what a lead shows. A search kept for its lead is
 * passed over by every later run: there are few leads, and the batch reads past them by
 * `searches_created_at_idx`.
 *
 * A lead made on an offer of the batch between its pick and the removal of its offers (the AI
 * makes leads at any time) makes that removal fail with 23001, as one statement: nothing of the
 * batch went. The batch is picked again — the search of the lead is no longer among it — instead
 * of the whole cleanup failing (stage 4, part 1 carry; stage 6, part 3). Each pick counts against
 * the batches of the run, so a run stays bounded however often it happens.
 */
export async function removeOldSearches(
  db: Db,
  now: Date,
  limits: SearchRetentionLimits = {
    batch: SEARCH_RETENTION_BATCH,
    maxBatches: SEARCH_RETENTION_MAX_BATCHES,
  },
): Promise<SearchRetentionResult> {
  const before = new Date(now.getTime() - SEARCH_RETENTION_DAYS * DAY_MS);
  const result: SearchRetentionResult = { searches: 0, offers: 0 };
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const ofLeads = db
      .select({ id: leads.id })
      .from(leads)
      .innerJoin(offers, eq(offers.id, leads.offerId))
      .where(eq(offers.searchId, searches.id));
    const old = await db
      .select({ id: searches.id })
      .from(searches)
      .where(and(lt(searches.createdAt, before), notExists(ofLeads)))
      .orderBy(asc(searches.createdAt))
      .limit(limits.batch);
    if (old.length === 0) break;
    const ids = old.map((row) => row.id);
    // Counted from the command tags: RETURNING would ship every deleted id back just to count them.
    const removedOffers = await db
      .delete(offers)
      .where(inArray(offers.searchId, ids))
      .then(
        (removed) => removed,
        (error: unknown) => {
          // A lead came meanwhile: nothing of the batch went; pick it again without its search.
          if (findPgError(error)?.code === PgErrorCode.restrictViolation) return undefined;
          throw error;
        },
      );
    if (removedOffers === undefined) continue;
    const removedSearches = await db.delete(searches).where(inArray(searches.id, ids));
    result.offers += removedOffers.rowCount ?? 0;
    result.searches += removedSearches.rowCount ?? 0;
    if (old.length < limits.batch) break;
  }
  return result;
}
```

Замените содержимое `apps/api/src/worker/cleanup.service.ts` целиком на:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import { eq, lt, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { LOGIN_WINDOW_MS } from '../auth/login-attempts.service.js';
import { SESSION_ABSOLUTE_MS } from '../auth/sessions.service.js';
import { removeOldAiTurns } from '../ai/ai-turn-retention.js';
import { removeOldToolCalls } from '../ai/tool-call-retention.js';
import { removeOldChannelEvents } from '../conversations/channel-event-retention.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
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
  /** Events of the channels received more than 30 days ago removed. */
  channelEvents: number;
  /** Calls of the AI's tools made more than 90 days ago removed. */
  toolCalls: number;
  /** Turns of the AI started more than 180 days ago (and over) removed (their passes stay). */
  aiTurns: number;
  /** Files of messages left half-written more than a day ago removed. */
  partialFiles: number;
}

/** A half-written file older than this belongs to no write still under way. */
export const PARTIAL_FILE_MAX_AGE_MS = 24 * 60 * 60_000;

/**
 * Removes what the sign-in part leaves behind: login attempts older than the window they are
 * counted over, and sessions that are expired, older than the absolute limit, or belong to a
 * deactivated manager. Two statements; at the sizes the sign-in limits allow, scanning both tables
 * every 15 minutes is cheap, so no index is added for these predicates. Then the calls of the AI's
 * tools made more than 90 days ago (`removeOldToolCalls`: their input has the customer's name —
 * first, so no later step that fails puts it off), the searches older than 30 days with their
 * offers, in bounded batches (`removeOldSearches`; a lead made meanwhile on one of their offers
 * puts its search off, not the cleanup), the failed requests to suppliers older than 30 days
 * (`removeOldSupplierErrors`), the events of the channels received more than 30 days ago
 * (`removeOldChannelEvents`), the turns of the AI started more than 180 days ago and over (`removeOldAiTurns`;
 * their passes stay), and the files of messages a killed worker left half-written more than a day
 * ago (FileStorage.sweep; none without a storage; in the first quarter of every hour only).
 */
@Injectable()
export class CleanupService {
  constructor(
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CleanupService.name) private readonly logger: PinoLogger,
    @Optional() @Inject(FILE_STORAGE) private readonly storage: FileStorage | null = null,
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
    // The customer's data first: a step that fails after it does not put it off.
    const removedToolCalls = await removeOldToolCalls(this.db, now);
    const removedSearches = await removeOldSearches(this.db, now);
    const removedSupplierErrors = await removeOldSupplierErrors(this.db, now);
    const removedChannelEvents = await removeOldChannelEvents(this.db, now);
    const removedAiTurns = await removeOldAiTurns(this.db, now);
    // Once an hour is enough for files a day old: the tree is not walked every 15 minutes.
    const partialFiles =
      now.getUTCMinutes() < 15
        ? ((await this.storage?.sweep?.(new Date(now.getTime() - PARTIAL_FILE_MAX_AGE_MS))) ?? 0)
        : 0;
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result: CleanupResult = {
      loginAttempts: deletedAttempts.rowCount ?? 0,
      sessions: deletedSessions.rowCount ?? 0,
      ...removedSearches,
      supplierErrors: removedSupplierErrors,
      channelEvents: removedChannelEvents,
      toolCalls: removedToolCalls,
      aiTurns: removedAiTurns,
      partialFiles,
    };
    this.logger.info(result, 'cleanup done');
    return result;
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/ai-turn-retention.int-spec.ts apps/api/test/search-retention-race.int-spec.ts apps/api/test/search-retention.int-spec.ts apps/api/test/ai-retention.int-spec.ts apps/api/test/cleanup-order.int-spec.ts`

Expected: PASS — `Test Files  5 passed (5)`, `Tests  17 passed (17)`

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3273` (`3272 passed | 1 failed`), `Test Files  333`; `prettier`, `eslint` — код 0. В полном прогоне упал по времени `samo-prices.spec.ts › a large answer` (ложное падение) — отдельно `Tests  59 passed (59)`; затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/ai/ai-turn-retention.ts apps/api/src/db/errors.ts apps/api/src/search/search-retention.ts apps/api/src/worker/cleanup.service.ts apps/api/test/ai-turn-retention.int-spec.ts apps/api/test/search-retention-race.int-spec.ts
git commit -m "feat(cleanup): the turns of the AI go after 180 days, their passes stay; a lead made meanwhile puts its search off instead of failing the cleanup (23001)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Окружение процессов — отказ `NODE_OPTIONS` и `NODE_EXTRA_CA_CERTS`

Node читает `NODE_OPTIONS` и `NODE_EXTRA_CA_CERTS` сам, до кода amin: первая даёт процессу флаги (`--use-env-proxy` и `--use-openssl-ca` включают тот же прокси и те же корневые сертификаты, что уже отказанные `NODE_USE_ENV_PROXY` и `NODE_TLS_REJECT_UNAUTHORIZED`; `--require`/`--import` загружают чужой код), вторая добавляет доверенный корневой сертификат ко всем запросам — к OpenAI, поставщикам, WAHA (перенос этапа 4, часть 6). Флаги процессов amin — только в командной строке (`compose.yaml`: размер кучи web и worker, задача 4), поэтому обе переменные отказываются, как `NODE_USE_ENV_PROXY`: процесс не стартует, сообщение называет переменную без значения. Для отладки локально флаги пишутся в команду (`node --inspect dist/main.js`).

**Files:**
- Modify: `apps/api/src/config/config.ts` (правка скриптом), `apps/api/src/config/network-config.spec.ts` (замена целиком)

**Interfaces:**
- Produces: `EnvSchema` отказывает `NODE_OPTIONS` и `NODE_EXTRA_CA_CERTS` (пустые — как не заданные).

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/config/network-config.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';

/** What Node itself reads for every request it makes: refused when it would send one astray. */
describe('the environment of the requests the processes make', () => {
  it.each([
    ['NODE_TLS_REJECT_UNAUTHORIZED', '0'],
    ['NODE_USE_ENV_PROXY', '1'],
    // The flags of the processes go on their command line (compose.yaml), never here: this one
    // would bring the proxy, other root certificates or other code in (stage 6, part 3).
    ['NODE_OPTIONS', '--use-env-proxy'],
    ['NODE_OPTIONS', '--max-old-space-size=256'],
    ['NODE_EXTRA_CA_CERTS', '/etc/ssl/extra.pem'],
  ])('refuses %s, naming it without its value', (name, value) => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL, [name]: `${value}LEAKCHECK` });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain(name);
    expect(message).not.toContain('LEAKCHECK');
    expect(() => loadConfig({ DATABASE_URL, [name]: value })).toThrow(name);
  });

  it('takes the check of certificates left on, and empty values', () => {
    expect(() =>
      loadConfig({ DATABASE_URL, NODE_TLS_REJECT_UNAUTHORIZED: '1', NODE_USE_ENV_PROXY: '' }),
    ).not.toThrow();
    expect(() =>
      loadConfig({
        DATABASE_URL,
        NODE_TLS_REJECT_UNAUTHORIZED: '',
        NODE_USE_ENV_PROXY: '',
        NODE_OPTIONS: '',
        NODE_EXTRA_CA_CERTS: '',
      }),
    ).not.toThrow();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/config/network-config.spec.ts`

Expected: FAIL — `Test Files  1 failed (1)`, `Tests  3 failed | 3 passed (6)`: `refuses NODE_OPTIONS, naming it without its value` (оба значения) — `AssertionError: expected '' to contain 'NODE_OPTIONS'`, `refuses NODE_EXTRA_CA_CERTS…` — `expected '' to contain 'NODE_EXTRA_CA_CERTS'` (переменные принимались молча).

- [ ] **Step 3: Отказ в схеме окружения**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

CONFIG = Path('apps/api/src/config/config.ts')
old = """    NODE_USE_ENV_PROXY: unsetWhenEmpty(
      z.never({
        error: 'is not used by amin: requests go straight to their services; remove it',
      }),
    ),
"""
new = """    NODE_USE_ENV_PROXY: unsetWhenEmpty(
      z.never({
        error: 'is not used by amin: requests go straight to their services; remove it',
      }),
    ),
    /**
     * Read by Node itself before amin's code runs: flags for the process. `--use-env-proxy` and
     * `--use-openssl-ca` would bring in what NODE_USE_ENV_PROXY and other root certificates do,
     * `--require` and `--import` other code. amin's processes take their flags on their command
     * line (compose.yaml: the heap of web and worker), so the variable is refused (stage 4, part 6
     * carry; stage 6, part 3). The message names it, never its value.
     */
    NODE_OPTIONS: unsetWhenEmpty(
      z.never({
        error: 'is not used by amin: the flags of a process go on its command line; remove it',
      }),
    ),
    /**
     * Read by Node itself: one more root certificate trusted by every request it makes — to OpenAI,
     * the suppliers, WAHA —, so whoever holds its key could read a request and its key on the way.
     * Refused (stage 4, part 6 carry; stage 6, part 3).
     */
    NODE_EXTRA_CA_CERTS: unsetWhenEmpty(
      z.never({
        error: 'is not used by amin: requests trust the usual root certificates only; remove it',
      }),
    ),
"""
text = CONFIG.read_text()
if text.count(old) != 1:
    raise SystemExit(f'config.ts: {text.count(old)} places')
CONFIG.write_text(text.replace(old, new))
print('config.ts updated')
PY
```

Expected: `config.ts updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/config/`

Expected: PASS — `Test Files  5 passed (5)`, `Tests  107 passed (107)`

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3276` (`3275 passed | 1 failed`), `Test Files  333`; `prettier`, `eslint` — код 0. В полном прогоне снова упал по времени `samo-prices.spec.ts › a large answer` — отдельно `Tests  59 passed (59)`; затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/config/config.ts apps/api/src/config/network-config.spec.ts
git commit -m "feat(config): NODE_OPTIONS and NODE_EXTRA_CA_CERTS are refused: the flags of a process go on its command line, the requests trust the usual root certificates

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Пределы памяти, проверка живости WAHA и сроки шагов выкладки — `compose.yaml`, `deploy.sh`

Каждый контейнер стека получает предел памяти (`mem_limit`), web и worker — ещё и размер кучи V8 в своей команде (`--max-old-space-size`; `NODE_OPTIONS` отказан, задача 3); пробные web и worker `deploy.sh` проверяются под теми же пределами. WAHA получает `healthcheck` по `/ping` (жив ли его HTTP-сервер, а не сессия WhatsApp), файловую систему только для чтения и ни одной привилегии Linux; выкладка ждёт его здоровья (`up --wait`): код 4 теперь значит «WAHA не поднялся». Каждый шаг `deploy.sh`, который может зависнуть, получает срок: зависший шаг завершает выкладку отказом и освобождает `.deploy.lock` и `.backup.lock`, а оставшийся в базе `pg_dump` или сеанс миграций завершается (`pg_terminate_backend` по `application_name`).

**Пределы** (замер 2026-10-16 на сервере: web 69, worker 88, db 172, waha 408 МиБ, caddy 11 МиБ; сервер 4 ГБ — ~3,7 ГиБ видно системе, swap 2 ГБ):

| Контейнер | `mem_limit` | Куча V8 | Почему столько |
| --- | --- | --- | --- |
| web | 512m | 256 МиБ | вход — `scrypt` 64 МиБ вне кучи на каждый, не больше 4 одновременно (`SCRYPT_CONCURRENCY` в `auth/password.ts`, остальные ждут очереди): 69 + 4 × 64 ≈ 325 МиБ. Без очереди пул libuv (`UV_THREADPOOL_SIZE=8`) дал бы 8 хешей сразу — 69 + 8 × 64 ≈ 580 МиБ, а такие 8 входов набираются с двух адресов без пароля (5 попыток на адрес) и убивали бы web; обычный пик (2–3 входа, живые обновления, ответы API) ≈ 70 + 192 + куча < 300 МиБ. Карта предлагала 384m — меньше 6 одновременных входов |
| worker | 768m | 512 МиБ | обычный пик — две расшифровки (2 × 25 МБ файла + копия для запроса), два описания фото (2 × 5 МБ + base64 в куче), поиск по двум поставщикам (ответ до 4 МиБ на каждого, разбор в куче), 4 хода AI: ~250–350 МиБ; вне кучи (буферы файлов) ≤ ~150 МиБ — 512 + 150 + код ≈ 700 < 768 |
| db | 1g | — | 172 МиБ сейчас; `shared_buffers` 128 МБ, `shm_size` 256m, рост данных на рабочем номере |
| migrate | 384m | — | одноразовый шаг выкладки; столько же у миграций проверки восстановления (часть 1) |
| waha | 1g (было) | — | 408 МиБ на личном номере; рост на рабочем — главное, что смотреть в первую неделю |
| caddy | 128m | — | 11 МиБ; `GOMEMLIMIT=100MiB` — сборщик мусора Go держит кучу ниже предела |

Сумма долгоживущих — 3 456 МиБ (3,4 ГиБ): это потолки, а не занятая память (сейчас ~750 МиБ); упереться в них одновременно всем пяти нельзя без утечки, а утёкший контейнер теперь убивает сам себя, не соседей. Ночью копия (restic 512 МБ) и в воскресенье проверка восстановления (PostgreSQL 512 МБ + миграции 384 МБ) добавляют свои потолки на минуты — при занятых ~1 ГиБ. Docker перезапускает контейнер, убитый за превышение (`restart: unless-stopped`); код выхода 137 и `OOMKilled` видны координатору (задача 8).

**Сроки шагов `deploy.sh`** (секунды; тесты и координатор могут сократить переменной): скачать образ — 900 (`PULL_TIMEOUT`), база здорова — 120 (`DB_TIMEOUT`, и роль WAHA), копия базы — 900 (`BACKUP_TIMEOUT`; `pg_dump --lock-wait-timeout=60s` — не ждать чужой блокировки дольше минуты), миграции — 600 (`MIGRATE_TIMEOUT`; каждая их команда и так ждёт блокировку не дольше 10 с), проверка нового релиза — 90 и переключение — 120 (были), Caddy — 120, WAHA — 180 (`WAHA_TIMEOUT`). Ожидание ночной копии (`flock -w 900`) — как было.

**Files:**
- Modify: `deploy/compose.yaml`, `deploy/deploy.sh`, `apps/api/src/auth/password.ts` (очередь `derive`: не больше 4 `scrypt` сразу) (замена целиком)
- Test: `deploy/test/runtime.spec.ts` (новый), `apps/api/src/auth/password-concurrency.spec.ts` (новый)

**Interfaces:**
- Produces: `WEB_MEMORY`, `WEB_HEAP_MB`, `WORKER_MEMORY`, `WORKER_HEAP_MB`, `PULL_TIMEOUT`, `DB_TIMEOUT`, `BACKUP_TIMEOUT`, `MIGRATE_TIMEOUT`, `WAHA_TIMEOUT` (`deploy.sh`); `healthcheck` сервиса `waha`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `deploy/test/runtime.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DEPLOY = join(import.meta.dirname, '..');
const compose = readFileSync(join(DEPLOY, 'compose.yaml'), 'utf8');
const deploySh = readFileSync(join(DEPLOY, 'deploy.sh'), 'utf8');
const migrateTs = readFileSync(
  join(DEPLOY, '..', 'apps', 'api', 'src', 'db', 'migrate.ts'),
  'utf8',
);

/** The lines of one service of compose.yaml, from its name to the next service or section. */
function service(name: string): string {
  const services = compose.slice(compose.indexOf('\nservices:\n'));
  const start = services.indexOf(`\n  ${name}:\n`);
  if (start < 0) throw new Error(`compose.yaml has no service ${name}`);
  const rest = services.slice(start + 1);
  const end = rest.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n|\n[a-z]/);
  return end < 0 ? rest : rest.slice(0, end + 1);
}

/** `512m`, `1g` in MiB. */
function mebibytes(limit: string): number {
  const match = /^(\d+)([mg])$/.exec(limit);
  if (match === null) throw new Error(`not a limit of memory: ${limit}`);
  return Number(match[1]) * (match[2] === 'g' ? 1024 : 1);
}

function memoryOf(name: string): number {
  const match = /^ {4}mem_limit: (\S+)$/m.exec(service(name));
  if (match === null) throw new Error(`${name} has no mem_limit`);
  return mebibytes(match[1]!);
}

function heapOf(name: string): number | undefined {
  const match = /--max-old-space-size=(\d+)/.exec(service(name));
  return match === null ? undefined : Number(match[1]);
}

/** A variable deploy.sh sets at its top: NAME=value. */
function shellValue(name: string): string {
  const match = new RegExp(`^${name}=(\\S+)$`, 'm').exec(deploySh);
  if (match === null) throw new Error(`deploy.sh sets no ${name}`);
  return match[1]!;
}

/** The memory of the stack (stage 6, part 3): no container takes the server's memory from the others. */
describe('the runtime of the stack', () => {
  it('gives every container a limit of memory, within what the server has', () => {
    const limits = Object.fromEntries(
      ['db', 'migrate', 'web', 'worker', 'waha', 'caddy'].map((name) => [name, memoryOf(name)]),
    );

    expect(limits).toEqual({
      db: 1024,
      migrate: 384,
      web: 512,
      worker: 768,
      waha: 1024,
      caddy: 128,
    });
    // The services that run all the time: 3.4 GiB of the 3.7 GiB the server's system sees.
    const running = limits['db']! + limits['web']! + limits['worker']! + limits['waha']!;
    expect(running + limits['caddy']!).toBeLessThanOrEqual(3456);
  });

  it('leaves web and worker room outside their heap', () => {
    // web: a sign-in takes 64 MiB outside the heap (scrypt), four at most run at once (password.ts).
    expect(heapOf('web')).toBe(256);
    expect(heapOf('web')! + 4 * 64).toBeLessThanOrEqual(memoryOf('web'));
    // worker: the files of two transcriptions and two photos are buffers outside the heap.
    expect(heapOf('worker')).toBe(512);
    expect(heapOf('worker')! / memoryOf('worker')).toBeLessThanOrEqual(0.7);
    expect(service('web')).toMatch(
      /command: \['node', '--max-old-space-size=256', 'dist\/main\.js'\]/,
    );
    expect(service('worker')).toMatch(
      /command: \['node', '--max-old-space-size=512', 'dist\/worker\.js'\]/,
    );
    expect(service('caddy')).toMatch(/GOMEMLIMIT: 100MiB/);
  });

  it('checks the new release under the memory of the running one', () => {
    expect(mebibytes(shellValue('WEB_MEMORY'))).toBe(memoryOf('web'));
    expect(Number(shellValue('WEB_HEAP_MB'))).toBe(heapOf('web'));
    expect(mebibytes(shellValue('WORKER_MEMORY'))).toBe(memoryOf('worker'));
    expect(Number(shellValue('WORKER_HEAP_MB'))).toBe(heapOf('worker'));
    expect(deploySh).toMatch(
      /--memory "\$WEB_MEMORY" \\\n\s+"\$NEW_IMAGE" node --max-old-space-size="\$WEB_HEAP_MB" dist\/main\.js/,
    );
    expect(deploySh).toMatch(
      /"\$NEW_IMAGE" node --max-old-space-size="\$WORKER_HEAP_MB" dist\/worker\.js/,
    );
    expect(deploySh).toMatch(/--memory "\$WORKER_MEMORY"/);
  });

  it('calls WAHA alive when its HTTP server answers, whatever WhatsApp does; read-only, without privileges', () => {
    const waha = service('waha');

    expect(waha).toMatch(/healthcheck:/);
    expect(waha).toContain("fetch('http://127.0.0.1:3000/ping')");
    expect(waha).not.toMatch(/api\/sessions/);
    expect(waha).toMatch(/^ {4}read_only: true$/m);
    expect(waha).toMatch(/^ {4}cap_drop:\n {6}- ALL$/m);
    expect(deploySh).toMatch(
      /COMPOSE_PROFILES=whatsapp compose "\$NEW_IMAGE" up -d --no-deps --wait --wait-timeout "\$WAHA_TIMEOUT" waha/,
    );
  });

  it('bounds every step of a deploy that could hang, and ends what it leaves in the database', () => {
    expect(deploySh).toMatch(/timeout --foreground -k 30 "\$PULL_TIMEOUT" docker pull/);
    expect(deploySh).toMatch(
      /bounded "\$BACKUP_TIMEOUT" "\$NEW_IMAGE" exec -T db pg_dump .*--lock-wait-timeout=60s/,
    );
    expect(deploySh).toMatch(/application_name=amin-deploy-backup/);
    expect(deploySh).toMatch(/stop_backends amin-deploy-backup/);
    expect(deploySh).toMatch(
      /bounded "\$MIGRATE_TIMEOUT" "\$NEW_IMAGE" run -T --rm --no-deps --name "\$\{PROJECT\}-migrate-run" migrate/,
    );
    // The migrations call their sessions so (migrate.ts): that is the name deploy.sh ends.
    expect(migrateTs).toContain("application_name: 'amin-migrate'");
    expect(deploySh).toMatch(/stop_backends amin-migrate/);
    // Every `up` waits a bounded time.
    const ups = deploySh.split('\n').filter((line) => / up -d /.test(line));
    expect(ups.length).toBeGreaterThanOrEqual(5);
    for (const line of ups) expect(line).toMatch(/--wait --wait-timeout /);
    for (const name of ['PULL', 'DB', 'BACKUP', 'MIGRATE', 'WAHA']) {
      expect(
        Number(shellValue(`${name}_TIMEOUT`).replace(/^\$\{\w+:-(\d+)\}$/, '$1')),
      ).toBeGreaterThan(0);
    }
  });
});
```

Создайте `apps/api/src/auth/password-concurrency.spec.ts` (отдельно от `password.spec.ts`, который подвержен ложным падениям по времени):

```ts
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ running: 0, peak: 0 }));

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    // A derivation that takes 20 ms and counts how many run at once.
    // A password `throws` throws at once (as scrypt does for parameters it refuses), `fails` fails
    // in its callback.
    scrypt: (...args: unknown[]) => {
      const callback = args.at(-1) as (error: Error | null, key?: Buffer) => void;
      if (args[0] === 'throws') throw new RangeError('refused');
      calls.running += 1;
      calls.peak = Math.max(calls.peak, calls.running);
      setTimeout(() => {
        calls.running -= 1;
        if (args[0] === 'fails') callback(new Error('failed'));
        else callback(null, Buffer.alloc(32, 1));
      }, 20);
    },
  };
});

const { hashPassword, verifyPassword, SCRYPT_CONCURRENCY } = await import('./password.js');

/** 64 MiB outside the heap each: web (512 MiB) runs at most four at once (stage 6, part 3). */
describe('the derivations of passwords at once', () => {
  it('runs at most SCRYPT_CONCURRENCY of them, the others in turn, and every one ends', async () => {
    const stored = await hashPassword('first');
    calls.peak = 0;

    const results = await Promise.all([
      ...Array.from({ length: 6 }, (_, n) => hashPassword(`password ${n}`)),
      ...Array.from({ length: 4 }, () => verifyPassword('first', stored)),
    ]);

    expect(SCRYPT_CONCURRENCY).toBe(4);
    expect(calls.peak).toBe(SCRYPT_CONCURRENCY);
    expect(calls.running).toBe(0);
    expect(results).toHaveLength(10);
    expect(results.slice(6)).toEqual([true, true, true, true]);
  });

  it('frees the slot of a derivation that fails or throws, waiting or not', async () => {
    const stored = await hashPassword('first');
    calls.peak = 0;

    // Twelve at once: eight of them fail, four of those while waiting their turn.
    const results = await Promise.allSettled([
      ...Array.from({ length: 4 }, () => verifyPassword('fails', stored)),
      ...Array.from({ length: 4 }, () => hashPassword('throws')),
      ...Array.from({ length: 4 }, () => hashPassword('second')),
    ]);
    expect(results.map((result) => result.status)).toEqual([
      ...Array<string>(4).fill('fulfilled'),
      ...Array<string>(4).fill('rejected'),
      ...Array<string>(4).fill('fulfilled'),
    ]);
    expect(
      results.slice(0, 4).map((result) => (result as PromiseFulfilledResult<unknown>).value),
    ).toEqual([false, false, false, false]);
    expect(calls.peak).toBe(SCRYPT_CONCURRENCY);
    expect(calls.running).toBe(0);

    // Every slot is free again: four more run at once, none waits for good.
    calls.peak = 0;
    await Promise.all(Array.from({ length: 4 }, () => hashPassword('third')));
    expect(calls.peak).toBe(SCRYPT_CONCURRENCY);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run deploy/test/runtime.spec.ts apps/api/src/auth/password-concurrency.spec.ts`

Expected: FAIL — `Test Files  2 failed (2)`, `Tests  7 failed (7)`: у очереди — `AssertionError: expected undefined to be 4` и `AssertionError: expected 8 to be undefined` (константы `SCRYPT_CONCURRENCY` ещё нет; с одной константой без очереди первый тест дал бы `expected 10 to be 4`); у `runtime.spec.ts`: `Error: db has no mem_limit`; `expected undefined to be 256` (кучи в команде нет); `Error: deploy.sh sets no WEB_MEMORY`; у `waha` — `expected '  waha:\n    image: devlikeapro/waha:…' to match /healthcheck:/`; `deploy.sh` — `expected '#!/usr/bin/env bash…' to match /timeout --foreground -k 30 "\$PULL_TI…/`.

- [ ] **Step 3: Пределы, WAHA и сроки**

Замените содержимое `deploy/compose.yaml` целиком на:

```yaml
# Production stack on the server (/opt/amin): Caddy in front, web and worker from the application
# image, migrations as a one-off step before them, PostgreSQL with its data in a volume, and WAHA
# (WhatsApp) once its keys are set.
# Values come from /opt/amin/.env (see deploy/env.example); `deploy.sh` sets APP_IMAGE.
#
# Every container has a limit of memory (stage 6, part 3; measured 2026-10-16: web 69, worker 88,
# db 172, waha 408, caddy 11 MiB of the 4 GB server): one that leaks is killed and restarted by
# Docker, the others keep theirs. web and worker get the heap of V8 on their command line too
# (NODE_OPTIONS is refused by the application): what is left of the limit is for the memory outside
# the heap — scrypt of a sign-in (64 MiB each, web), the files of messages (worker).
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

# WhatsApp through WAHA (stage 3): web (webhooks, the «Каналы» section) and worker (sending, files)
# both reach WAHA over the internal network. WAHA_URL is set only together with WAHA_API_KEY, so a
# server without WAHA's keys runs without WhatsApp. MEDIA_DIR is the volume `media`.
x-channel-env: &channel-env
  WAHA_URL: ${WAHA_API_KEY:+http://waha:3000}
  WAHA_API_KEY: ${WAHA_API_KEY:-}
  WAHA_WEBHOOK_HMAC_KEY: ${WAHA_WEBHOOK_HMAC_KEY:-}
  MEDIA_DIR: /var/lib/amin/media

# deploy.sh starts the release check under these same settings (candidate_runtime, and the memory
# of web and worker: WEB_MEMORY, WORKER_MEMORY and their heaps): keep the two in step.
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
    # 172 MiB measured; shared_buffers 128 MB and the shared memory above count against it. A
    # change here is applied by hand (deploy.sh never recreates the database; README).
    mem_limit: 1g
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
    # As the migrations of the restore check (backup-check.sh).
    mem_limit: 384m
    depends_on:
      db:
        condition: service_healthy

  web:
    <<: *app
    # The heap of V8: half the limit — a sign-in hashes its password with scrypt outside the heap
    # (64 MiB each, at most 4 at once: SCRYPT_CONCURRENCY in auth/password.ts).
    command: ['node', '--max-old-space-size=256', 'dist/main.js']
    mem_limit: 512m
    environment:
      <<: [*app-env, *supplier-env, *channel-env]
    volumes:
      - media:/var/lib/amin/media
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
    # The heap of V8: two thirds of the limit — the files of two transcriptions and two photos at
    # once are buffers outside it.
    command: ['node', '--max-old-space-size=512', 'dist/worker.js']
    mem_limit: 768m
    environment:
      <<: [*app-env, *supplier-env, *channel-env]
      WORKER_HEARTBEAT_FILE: /tmp/amin-worker-alive
      # The key of the OpenAI API (stage 4): the worker alone asks the model, web never gets the key.
      # Missing from .env, it arrives empty: the worker starts and the AI does not answer.
      OPENAI_API_KEY: ${OPENAI_API_KEY:-}
      # The alerts of the platform (stage 6, part 2): the panel asked from outside at its domain;
      # the ping key of the external monitor (unset: the alerts stay in the admin panel); the
      # status of the backups, in status/ (deploy.sh makes it, backup.sh writes it).
      DOMAIN: ${DOMAIN:-}
      MONITOR_PING_KEY: ${MONITOR_PING_KEY:-}
      BACKUP_STATUS_FILE: /var/lib/amin/status/backups.json
    volumes:
      - media:/var/lib/amin/media
      # A directory, not the file: a file replaced by rename would stay the old one inside.
      - ./status:/var/lib/amin/status:ro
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

  # WhatsApp's gateway (stage 3), started by deploy.sh once its keys are in .env (profile
  # `whatsapp`). GOWS engine, the amd64 image of 2026.9.2 by its digest (the server runs the amd64
  # application image); updated by hand, first on the test number. No published port: web and
  # worker call it at http://waha:3000, and it delivers its webhooks to http://web:3000. The session
  # (the keys of the linked device) is kept in PostgreSQL, in databases of the role `waha` of its
  # own (deploy.sh creates it): in the nightly backups (backup.sh), not in those deploy.sh makes
  # before a release (they copy the database `amin`).
  waha:
    image: devlikeapro/waha:gows-2026.9.2@sha256:1ae3c6a994ee97e5039bf41103193d7bf9175f1a31db73ba89bdeed6277901bc
    profiles: [whatsapp]
    restart: unless-stopped
    environment:
      WHATSAPP_DEFAULT_ENGINE: GOWS
      WAHA_API_KEY: ${WAHA_API_KEY:-}
      WHATSAPP_SESSIONS_POSTGRESQL_URL: postgres://waha:${WAHA_DB_PASSWORD:-}@db:5432/postgres?sslmode=disable
      # The session starts again after the container restarts (spec, section 8).
      # Both names, until part 4 confirms which one 2026.9.2 reads.
      WHATSAPP_RESTART_ALL_SESSIONS: 'True'
      WAHA_RESTART_ALL_SESSIONS: 'True'
      # The address of its files (media.url) is the internal one; the gateway fetches nothing else.
      WAHA_BASE_URL: http://waha:3000
      # Files are downloaded only when the platform asks for one of a listed chat (media.fetch),
      # never for every chat of the owner's account; a downloaded file lives 3 minutes in /tmp.
      WAHA_EVENTS_DOWNLOAD_MEDIA: 'false'
      WHATSAPP_FILES_LIFETIME: '180'
      # The history GOWS copies when the number is linked: what `preexisting` needs (a month, one
      # message per chat), not the owner's years of personal chats.
      WAHA_GOWS_DEVICE_REQUIRE_FULL_SYNC: 'false'
      WAHA_GOWS_DEVICE_HISTORY_SYNC_FULL_SYNC_DAYS_LIMIT: '30'
      WAHA_GOWS_DEVICE_HISTORY_SYNC_RECENT_SYNC_DAYS_LIMIT: '30'
      # One message per chat is all `preexisting` reads (limit=1): no more personal history is copied.
      WAHA_GOWS_DEVICE_HISTORY_SYNC_INITIAL_SYNC_MAX_MESSAGES_PER_CHAT: '1'
      WAHA_GOWS_DEVICE_HISTORY_SYNC_FULL_SYNC_SIZE_MB_LIMIT: '64'
      WAHA_GOWS_DEVICE_HISTORY_SYNC_STORAGE_QUOTA_MB: '256'
      # A QR code in the log would let anyone who reads it link a device; the phone keeps its
      # notifications while the session is not "online" all the time.
      WAHA_PRINT_QR: 'False'
      WAHA_PRESENCE_AUTO_ONLINE: 'False'
      # Warnings only: WAHA's own lines may name chats.
      WAHA_LOG_LEVEL: warn
      WAHA_LOG_FORMAT: JSON
      # Nothing but the API: no dashboard, no Swagger.
      WAHA_DASHBOARD_ENABLED: 'false'
      WHATSAPP_SWAGGER_ENABLED: 'false'
      # Their passwords all the same: unset, WAHA makes them up at every start and prints them in its
      # log, disabled or not (seen 2026-10-11). deploy.sh makes them once into .env, never shown.
      WAHA_DASHBOARD_USERNAME: amin
      WAHA_DASHBOARD_PASSWORD: ${WAHA_DASHBOARD_PASSWORD:-}
      WHATSAPP_SWAGGER_USERNAME: amin
      WHATSAPP_SWAGGER_PASSWORD: ${WHATSAPP_SWAGGER_PASSWORD:-}
      TZ: Asia/Bishkek
    # It writes only to PostgreSQL and /tmp (`docker diff` empty after the live checks of stage 3)
    # and needs no privilege of Linux (stage 6, part 3: checked on the local stack with GOWS).
    read_only: true
    tmpfs:
      - /tmp
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    # 408 MiB with the owner's number (2026-10-16); the working number is watched in its first week.
    mem_limit: 1g
    healthcheck:
      # Alive = its HTTP server answers /ping (open without the key), not the WhatsApp session: a
      # session that reconnects is the channel watchdog's business (it restarts the session through
      # the API). Docker never restarts a container for being unhealthy: the state lets deploy.sh
      # wait for a WAHA that started (`up --wait`) and shows in `docker ps`.
      # start_interval needs Docker Engine 25 or newer (the server has 29).
      test:
        - CMD
        - node
        - -e
        - "fetch('http://127.0.0.1:3000/ping').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 60s
      start_interval: 5s
    stop_grace_period: 30s
    depends_on:
      db:
        condition: service_healthy
    logging: *logging

  caddy:
    image: ${CADDY_IMAGE:?CADDY_IMAGE is not set}
    restart: unless-stopped
    environment:
      DOMAIN: ${DOMAIN:?DOMAIN is not set}
      # deploy.sh sets this to a hash of the Caddyfile: a changed file recreates the container,
      # which is how Caddy (no admin endpoint) picks up a new configuration.
      CADDY_CONFIG_SHA: ${CADDY_CONFIG_SHA:-}
      # Go's collector keeps the heap under the limit below.
      GOMEMLIMIT: 100MiB
    ports:
      - '${HTTP_PORT:-80}:80'
      - '${HTTPS_PORT:-443}:443'
      - '${HTTPS_PORT:-443}:443/udp'
    volumes:
      # The directory, not the file: a file replaced by rename would stay the old one inside.
      - ./caddy:/etc/caddy:ro
      - caddy-data:/data
      - caddy-config:/config
    # 11 MiB measured.
    mem_limit: 128m
    depends_on:
      web:
        condition: service_healthy
    logging: *logging

volumes:
  db:
  # The files of messages (media.fetch); in the nightly backups (backup.sh).
  media:
  caddy-data:
  caddy-config:
```

Замените содержимое `deploy/deploy.sh` целиком на:

```bash
#!/usr/bin/env bash
# Deploys one release on the server:  deploy.sh <application image> [<caddy image>]
#
# The workflow uploads the release's compose.yaml, caddy/Caddyfile, deploy.sh and the backup
# scripts (backup-lib.sh, backup.sh, backup-check.sh) into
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
#   4. waits up to 15 minutes for a nightly backup or restore check that runs (backup.sh and
#      backup-check.sh share .backup.lock with it: the migrations never wait for their pg_dump);
#      backs up the database (custom-format pg_dump; the last 7 are kept; refused when the disk
#      cannot hold two more);
#   5. runs the migrations with the new image;
#   6. starts the new web and worker next to the running ones, under the same runtime as the stack
#      (read-only, no capabilities, the same limits of memory), and waits until both are healthy —
#      a release that cannot start or exits is refused here at once: its files are put back and the
#      running release keeps serving (the candidate's worker took no jobs and wrote no schedules:
#      AMIN_RELEASE_CHECK);
#   7. switches web and worker to the new image and waits for their health checks; if that fails,
#      switches back to the previous image and files;
#   8. records the images (and the Caddyfile's hash) in .env, writes the crontab of the nightly
#      backup and the weekly restore check (backup.sh install-cron), recreates Caddy when its
#      configuration changed, removes old images (the new and the previous one stay, for a manual
#      rollback);
#   9. once WAHA's keys are in .env (WAHA_API_KEY, WAHA_WEBHOOK_HMAC_KEY, WAHA_DB_PASSWORD): the
#      passwords of WAHA's disabled dashboard and Swagger, made once into .env (unset, WAHA makes
#      up its own and prints them in its log); the PostgreSQL role `waha` (step 4, before the
#      backup) and the `waha` service (profile `whatsapp`) — started or recreated when its
#      configuration changed, and waited for until its HTTP server answers (its health check); a
#      WAHA that does not start does not undo the release (code 4).
#
# Every step that could hang has a time limit (stage 6, part 3; PULL_TIMEOUT, DB_TIMEOUT,
# BACKUP_TIMEOUT, MIGRATE_TIMEOUT, CANDIDATE_TIMEOUT, SWITCH_TIMEOUT, WAHA_TIMEOUT): a hung step
# ends the deploy like any other failure, and with it .deploy.lock and .backup.lock — the next
# deploy and the nightly backup are not kept waiting for good. A pg_dump or migrations stopped so
# are ended inside the database too (stop_backends).
#
# Migrations only ever add (README, «Сервер и деплой»): the previous release keeps working on the
# new schema, so a refused or rolled-back release needs no database rollback.
#
# Exit code 0: the new release serves; 75: another deploy is running; 3: the new release serves
# but Caddy did not start with the new configuration (see deploy.log); 4: the new release serves but
# WAHA did not start or did not become healthy; anything else: the previous release still serves
# with its own files (or, on the very first deploy, nothing was started).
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
# Tests shorten these; on the server the defaults apply. Seconds.
CANDIDATE_TIMEOUT=${CANDIDATE_TIMEOUT:-90}
SWITCH_TIMEOUT=${SWITCH_TIMEOUT:-120}
PULL_TIMEOUT=${PULL_TIMEOUT:-900}
DB_TIMEOUT=${DB_TIMEOUT:-120}
BACKUP_TIMEOUT=${BACKUP_TIMEOUT:-900}
MIGRATE_TIMEOUT=${MIGRATE_TIMEOUT:-600}
WAHA_TIMEOUT=${WAHA_TIMEOUT:-180}
# The new web and worker are checked under the memory compose.yaml gives the running ones: its
# mem_limit and the heap of V8 of its command (a test keeps the two in step).
WEB_MEMORY=512m
WEB_HEAP_MB=256
WORKER_MEMORY=768m
WORKER_HEAP_MB=512
BACKUPS_KEPT=7
RELEASE_FILES=(compose.yaml caddy/Caddyfile deploy.sh backup-lib.sh backup.sh backup-check.sh monitor-setup.sh)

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
# bounded SECONDS IMAGE ARGS…: `compose IMAGE ARGS…`, stopped after SECONDS and killed 30 s later.
# --foreground: a run by hand from a terminal is not stopped by the terminal. A command stopped
# this way (exec, run) may go on inside its container: stop_backends ends what it left in the
# database.
bounded() { APP_IMAGE=$2 timeout --foreground -k 30 "$1" docker compose -p "$PROJECT" --env-file .env "${@:3}"; }
# stop_backends NAME: ends the sessions of the database whose application_name is NAME — what a
# pg_dump or the migrations stopped by their time limit left running, with their locks.
stop_backends() {
  bounded 30 "$NEW_IMAGE" exec -T db psql -q -U amin -d postgres -v ON_ERROR_STOP=1 -c \
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = '$1'" \
    >/dev/null 2>&1 || true
}

# WhatsApp (WAHA) runs once its three values are in .env, and then all three must be: WAHA without
# its database role would not keep the linked number, web without the webhook key refuses every
# webhook. The role's password goes into a connection URL: letters and digits only.
WHATSAPP=0
if [ -n "${WAHA_API_KEY:-}${WAHA_WEBHOOK_HMAC_KEY:-}${WAHA_DB_PASSWORD:-}" ]; then
  WHATSAPP=1
fi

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
  # Copy, then rename, as when they were taken in: a backup.sh that waits for .backup.lock reads on
  # in the file it opened, not in one rewritten under it.
  for file in "${RELEASE_FILES[@]}"; do
    if [ -f "previous/${file//\//_}" ]; then
      cp -p "previous/${file//\//_}" "$file.new"
      mv -f "$file.new" "$file"
    fi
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
# A nightly backup or restore check and this deploy never run together: the migrations would wait
# for the backup's pg_dump and give up after 10 s. Held until the deploy ends,
# and no line of .env is rewritten while a backup appends its password.
exec 7>.backup.lock
flock -w 900 7 || refuse "a backup or restore check is still running after 15 minutes"
# The status of the backups the worker reads (stage 6, part 2): status/ is mounted into it
# read-only. Made here, before the stack starts — Docker would make a missing one as root, and
# backup.sh could not write it — and filled from backups/status.json until the next backup.
mkdir -p status
chmod 755 status
if [ ! -f status/backups.json ] && [ -f backups/status.json ]; then
  cp backups/status.json status/backups.json.new
  chmod 644 status/backups.json.new
  mv -f status/backups.json.new status/backups.json
fi

if [ "$WHATSAPP" = 1 ]; then
  [ -n "${WAHA_API_KEY:-}" ] && [ -n "${WAHA_WEBHOOK_HMAC_KEY:-}" ] && [ -n "${WAHA_DB_PASSWORD:-}" ] ||
    refuse "WAHA_API_KEY, WAHA_WEBHOOK_HMAC_KEY and WAHA_DB_PASSWORD go together in .env"
  [[ $WAHA_DB_PASSWORD =~ ^[A-Za-z0-9]{24,}$ ]] ||
    refuse "WAHA_DB_PASSWORD must be at least 24 letters and digits"
  # WAHA makes up the passwords of its dashboard and Swagger when they are not set, and prints them
  # in its log at every start, though both are disabled (seen 2026-10-11): each is made here once —
  # letters and digits — and written to .env; never shown. One already there is kept.
  for name in WAHA_DASHBOARD_PASSWORD WHATSAPP_SWAGGER_PASSWORD; do
    if [ -z "${!name:-}" ]; then
      value=$(openssl rand -hex 24)
      set_env "$name" "$value"
      export "$name=$value"
    fi
    [[ ${!name} =~ ^[A-Za-z0-9]{24,}$ ]] || refuse "$name must be at least 24 letters and digits"
  done
fi

# --- images -------------------------------------------------------------------------------------
pull_if_missing() {
  if ! docker image inspect "$1" >/dev/null 2>&1; then
    log "pulling $1"
    timeout --foreground -k 30 "$PULL_TIMEOUT" docker pull --quiet "$1" >/dev/null ||
      refuse "$1 could not be pulled: an error, or longer than ${PULL_TIMEOUT}s"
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
compose "$NEW_IMAGE" up -d --no-recreate --wait --wait-timeout "$DB_TIMEOUT" db ||
  refuse "the database did not become healthy within ${DB_TIMEOUT}s"

if [ "$WHATSAPP" = 1 ]; then
  # WAHA keeps its session in databases it creates itself (one per session): a role of its own that
  # may create databases, not a superuser, with a limit of connections. The password comes from .env
  # through psql's standard input, never on a command line; an error prints no statement text and the
  # server does not log it (terse verbosity, log_min_error_statement = panic), so the password stays
  # out of deploy.log and the database log.
  log "ensuring the database role of WAHA"
  printf '\\set pw %s\n%s\n' "$WAHA_DB_PASSWORD" "
\\set VERBOSITY terse
SET log_min_error_statement = panic;
SELECT format('CREATE ROLE waha LOGIN CREATEDB NOSUPERUSER CONNECTION LIMIT 40 PASSWORD %L', :'pw')
  WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'waha') \\gexec
SELECT format('ALTER ROLE waha LOGIN CREATEDB NOSUPERUSER CONNECTION LIMIT 40 PASSWORD %L', :'pw') \\gexec" |
    bounded "$DB_TIMEOUT" "$NEW_IMAGE" exec -T db psql -q -U amin -d amin -v ON_ERROR_STOP=1 >/dev/null ||
    refuse "the database role of WAHA could not be ensured"
fi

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
  # A lock somebody holds is waited for a minute at most; the dump as a whole, BACKUP_TIMEOUT. Its
  # session is named, so one left running by the time limit can be ended.
  if ! bounded "$BACKUP_TIMEOUT" "$NEW_IMAGE" exec -T db pg_dump -U amin --format=custom --lock-wait-timeout=60s \
    -d 'dbname=amin application_name=amin-deploy-backup' >"$backup.partial"; then
    stop_backends amin-deploy-backup
    rm -f "$backup.partial"
    refuse "the database backup failed or took longer than ${BACKUP_TIMEOUT}s"
  fi
  mv "$backup.partial" "$backup"
  # The names are ours (no spaces); everything after the newest $BACKUPS_KEPT goes.
  # shellcheck disable=SC2012
  ls -1t backups/before-*.dump | tail -n +$((BACKUPS_KEPT + 1)) | xargs -r rm -f
fi

log "migrating with $NEW_IMAGE"
# A container of its own name, so one the time limit leaves behind is removed; the migrations run
# in one transaction, which a session ended midway rolls back.
docker rm -f "${PROJECT}-migrate-run" >/dev/null 2>&1 || true
if ! bounded "$MIGRATE_TIMEOUT" "$NEW_IMAGE" run -T --rm --no-deps --name "${PROJECT}-migrate-run" migrate; then
  docker rm -f "${PROJECT}-migrate-run" >/dev/null 2>&1 || true
  stop_backends amin-migrate
  refuse "the migrations failed or took longer than ${MIGRATE_TIMEOUT}s"
fi

# --- the new release next to the running one ----------------------------------------------------
log "checking the new release before it serves"
printf 'DATABASE_URL=postgres://amin:%s@db:5432/amin\n' "$POSTGRES_PASSWORD" >"$candidate_env"
remove_candidates
# The stack's own runtime (compose.yaml, x-app): a release that cannot run under it is refused here,
# not rolled back after the switch. AMIN_RELEASE_CHECK=1: the candidate knows it is a pre-switch
# check; its worker starts the queue but takes no jobs and writes no schedules, so the running
# release keeps doing the work meanwhile.
# The supplier variables are passed by name only (`-e NAME`): docker takes each value from this
# script's environment (.env above) and leaves out one that is not set, so no token is written to a
# file or shown on a command line.
# WAHA's variables as compose.yaml gives them (x-channel-env), the keys by name only like the
# suppliers' ones.
WAHA_URL=${WAHA_API_KEY:+http://waha:3000}
export WAHA_URL
candidate_runtime=(--network "$NETWORK" --env-file "$candidate_env" --read-only --tmpfs /tmp
  --cap-drop ALL --security-opt no-new-privileges:true -e LOG_LEVEL="${LOG_LEVEL:-info}"
  -e SUPPLIER_1_BASE_URL -e SUPPLIER_1_API_TOKEN -e SUPPLIER_2_BASE_URL -e SUPPLIER_2_API_TOKEN
  -e WAHA_URL -e WAHA_API_KEY -e WAHA_WEBHOOK_HMAC_KEY -e MEDIA_DIR=/var/lib/amin/media
  -e AMIN_RELEASE_CHECK=1)
docker run -d --name "${PROJECT}-candidate-web" "${candidate_runtime[@]}" --memory "$WEB_MEMORY" \
  "$NEW_IMAGE" node --max-old-space-size="$WEB_HEAP_MB" dist/main.js >/dev/null
# The key of the OpenAI API goes to the worker alone, as in compose.yaml, by name like the others.
docker run -d --name "${PROJECT}-candidate-worker" "${candidate_runtime[@]}" --memory "$WORKER_MEMORY" \
  -e WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive -e OPENAI_API_KEY -e DOMAIN -e MONITOR_PING_KEY \
  "$NEW_IMAGE" node --max-old-space-size="$WORKER_HEAP_MB" dist/worker.js >/dev/null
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
# The nightly backup and the weekly restore check of this release: the crontab of this user, its
# lines written anew. Without cron the release still serves — without backups.
bash backup.sh install-cron || log "WARNING: the crontab of the backups was not written: no nightly backups"
# Recreated only when its image or the Caddyfile changed (CADDY_CONFIG_SHA); the configuration was
# checked above.
if ! compose "$NEW_IMAGE" up -d --no-deps --wait --wait-timeout 120 caddy; then
  log "the new release serves, but Caddy did not start with the new configuration: see above"
  exit 3
fi

if [ "$WHATSAPP" = 1 ]; then
  # Recreated only when its image or configuration changed: the linked number stays linked (its
  # session is in PostgreSQL and starts again on its own). Waited for until its HTTP server answers
  # (the health check of compose.yaml), not until WhatsApp does.
  log "starting WAHA"
  if ! COMPOSE_PROFILES=whatsapp compose "$NEW_IMAGE" up -d --no-deps --wait --wait-timeout "$WAHA_TIMEOUT" waha; then
    log "the new release serves, but WAHA did not start or did not become healthy within ${WAHA_TIMEOUT}s: see docker compose logs waha"
    exit 4
  fi
fi

repository=${NEW_IMAGE%:*}
docker image ls "$repository" --format '{{.Repository}}:{{.Tag}}' |
  grep -v -x -F -e "$NEW_IMAGE" -e "${PREVIOUS_IMAGE:-none}" | xargs -r docker image rm >/dev/null 2>&1 || true
# Untagged leftovers (a Caddy image replaced by a newer build of the same tag).
docker image prune -f >/dev/null 2>&1 || true
log "done: $NEW_IMAGE serves"
```

Замените содержимое `apps/api/src/auth/password.ts` целиком на (очередь не больше `SCRYPT_CONCURRENCY` хешей сразу, остальные ждут; web с пределом 512 МБ не вместит 8 по 64 МиБ, см. таблицу «Пределы»):

```ts
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export interface ScryptParams {
  readonly N: number;
  readonly r: number;
  readonly p: number;
}

/**
 * OWASP's recommendation for scrypt (N=2^16, r=8, p=2): about 64 MiB of memory and a quarter
 * of a second of CPU per verification on this project's hardware. Slow on purpose: it is what
 * makes a stolen table of hashes expensive to crack.
 */
export const PASSWORD_HASH_PARAMS: ScryptParams = { N: 65_536, r: 8, p: 2 };
const ALGORITHM = 'scrypt';
const SALT_BYTES = 16;
const KEY_BYTES = 32;
/**
 * scrypt needs 128 · N · r bytes; with the parameters above that is 64 MiB. Node's default
 * limit is 32 MiB, so the limit is raised to twice what the current parameters need.
 * A stored hash that asks for more is refused rather than run.
 */
const MAX_MEMORY_BYTES = 128 * 1024 * 1024;

/**
 * Hashes a password for storage as `scrypt$N$r$p$<salt>$<key>` (salt and key in base64url).
 * The parameters travel with the hash, so they can be raised later without resetting
 * anyone's password: an old hash still verifies with its own parameters, and the next
 * password change writes the new ones.
 */
export async function hashPassword(
  password: string,
  params: ScryptParams = PASSWORD_HASH_PARAMS,
): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, params);
  return [ALGORITHM, params.N, params.r, params.p, encode(salt), encode(key)].join('$');
}

/**
 * True when `password` is the one `stored` was made from. False for a wrong password and for
 * a stored value this code cannot read or run (another algorithm, a damaged row, parameters
 * scrypt refuses): a hash that cannot be checked is a hash that does not match, never a crash.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parse(stored);
  if (parsed === undefined) return false;
  let key: Buffer;
  try {
    key = await derive(password, parsed.salt, parsed.params);
  } catch {
    return false;
  }
  return key.length === parsed.key.length && timingSafeEqual(key, parsed.key);
}

/** A random password for an account an administrator creates: 20 URL-safe characters (120 bits). */
export function generatePassword(): string {
  return encode(randomBytes(15));
}

/**
 * At most this many derivations run at once (stage 6, part 3): each takes 64 MiB outside the heap,
 * and web has 512 MiB (compose.yaml) — the eight the thread pool would run at once
 * (UV_THREADPOOL_SIZE) are more than that. The others wait their turn, in order.
 */
export const SCRYPT_CONCURRENCY = 4;
let scryptRunning = 0;
const scryptWaiting: (() => void)[] = [];

async function oneAtATurn<T>(task: () => Promise<T>): Promise<T> {
  if (scryptRunning < SCRYPT_CONCURRENCY) scryptRunning += 1;
  else await new Promise<void>((resolve) => scryptWaiting.push(resolve));
  try {
    return await task();
  } finally {
    // The slot passes to the next one waiting, or is freed.
    const next = scryptWaiting.shift();
    if (next === undefined) scryptRunning -= 1;
    else next();
  }
}

function derive(password: string, salt: Buffer, params: ScryptParams): Promise<Buffer> {
  // Runs on the libuv thread pool, so a login does not block the event loop for a quarter second.
  return oneAtATurn(
    () =>
      new Promise((resolve, reject) => {
        scrypt(
          password.normalize('NFC'),
          salt,
          KEY_BYTES,
          { ...params, maxmem: MAX_MEMORY_BYTES },
          (error, key) => (error ? reject(error) : resolve(key)),
        );
      }),
  );
}

function parse(stored: string): { params: ScryptParams; salt: Buffer; key: Buffer } | undefined {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== ALGORITHM) return undefined;
  const [, n, r, p, salt, key] = parts as [string, string, string, string, string, string];
  const params = { N: Number(n), r: Number(r), p: Number(p) };
  // What scrypt accepts (N a power of two above 1) and what this process is willing to spend
  // (memory strictly below the limit, r and p within sane bounds).
  const wellFormed =
    Number.isInteger(params.N) &&
    params.N > 1 &&
    (params.N & (params.N - 1)) === 0 &&
    Number.isInteger(params.r) &&
    params.r >= 1 &&
    params.r <= 32 &&
    Number.isInteger(params.p) &&
    params.p >= 1 &&
    params.p <= 16;
  if (!wellFormed || 128 * params.N * params.r >= MAX_MEMORY_BYTES) return undefined;
  return { params, salt: Buffer.from(salt, 'base64url'), key: Buffer.from(key, 'base64url') };
}

const encode = (bytes: Buffer): string => bytes.toString('base64url');
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/auth/password-concurrency.spec.ts apps/api/src/auth/password.spec.ts && pnpm vitest run deploy/test/ && docker run --rm --network none -v "$PWD/deploy:/mnt:ro" -w /mnt koalaman/shellcheck:v0.11.0 deploy.sh backup-lib.sh backup.sh backup-check.sh monitor-setup.sh && echo shellcheck-clean`

Сам стек с этими пределами поднимается и выкладывается в задаче 6 (локальная проверка).

Expected: PASS — `Test Files  2 passed (2)`, `Tests  18 passed (18)` (16 прежних в `password.spec.ts` и 2 новых); затем `Test Files  5 passed (5)`, `Tests  43 passed (43)`; `shellcheck-clean`

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3283` (`3282 passed | 1 failed`), `Test Files  335` (арифметика: +2 теста и +1 файл очереди `scrypt`); `prettier` (и `compose.yaml`), `eslint` — код 0. В полном прогоне упал по времени `samo-prices.spec.ts › a large answer` — отдельно `Tests  59 passed (59)`; затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add deploy/compose.yaml deploy/deploy.sh deploy/test/runtime.spec.ts apps/api/src/auth/password.ts apps/api/src/auth/password-concurrency.spec.ts
git commit -m "feat(deploy): a limit of memory for every container and the heap of web and worker, the release check under the same; WAHA alive by its HTTP server, read-only, without privileges; every step of a deploy that could hang has a time limit

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Очистка GitHub Container Registry — 20 последних релизов и образы сервера

Каждый push в `main` публикует образ приложения и пересобирает образ Caddy; старые версии копятся в реестре без срока. После удачной выкладки workflow «Deploy» спрашивает сервер, какие образы у него есть (работающий и прежний — для отката; только имена и хеши), и отдельная задача `cleanup` удаляет из обоих пакетов всё, кроме: 20 последних версий с тегом, образов сервера (какого бы возраста ни были), манифестов, из которых они состоят (индекс образа ссылается на манифест платформы и аттестацию — у них своих тегов нет, а без них образ не скачать), и версий без тега моложе часа (сборка, которая ещё пишет индекс). Права токена задачи — только `contents: read` и `packages: write`; без окружения `production` и без SSH. Токен без права удалять (у репозитория в настройках пакета роль ниже Admin) — предупреждение в журнале запуска и код 0: выкладка остаётся зелёной, ничего не удалено. Сервер не известен (`DEPLOY_HOST` не задан или опрос сервера не удался) — задача не запускается.

Скрипт — `deploy/ghcr-cleanup.ts` (Node 24 выполняет TypeScript сам, без сборки; только встроенные модули), тест — поддельные GitHub API и реестр на `node:http` (127.0.0.1).

**Files:**
- Create: `deploy/ghcr-cleanup.ts`
- Modify: `.github/workflows/deploy.yml`, `tsconfig.json` (замена целиком)
- Test: `deploy/test/ghcr-cleanup.spec.ts` (новый)

**Interfaces:**
- Produces: `node deploy/ghcr-cleanup.ts` (переменные: `GITHUB_TOKEN`, `GITHUB_REPOSITORY`, `GITHUB_ACTOR`, `SERVER_IMAGES`, `KEEP` = 20, `GITHUB_API_URL`, `REGISTRY_URL`, `DRY_RUN=1`); выход задачи `deploy` — `server-images`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `deploy/test/ghcr-cleanup.spec.ts`:

```ts
import { execFile } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = join(import.meta.dirname, '..', 'ghcr-cleanup.ts');
const TOKEN = 'ghs_TOKEN0123456789abcdef';
const OWNER = 'Kubatbek-A';
const NOW = Date.now();
const HOUR = 60 * 60_000;

interface FakeVersion {
  id: number;
  name: string;
  created_at: string;
  metadata: { package_type: 'container'; container: { tags: string[] } };
}

/** A digest made of a number: sha256 and 64 hex digits. */
const digest = (n: number) => `sha256:${n.toString(16).padStart(64, '0')}`;
const version = (id: number, hoursAgo: number, tags: string[] = []): FakeVersion => ({
  id,
  name: digest(id),
  created_at: new Date(NOW - hoursAgo * HOUR).toISOString(),
  metadata: { package_type: 'container', container: { tags } },
});

/**
 * The application: 25 releases (tag = the commit), each an index of an image and an attestation
 * (two untagged versions); an untagged version 10 minutes old (a build still pushing) and one 3
 * days old that nothing names (a leftover). Release r is version 100 + r, its children 1000 + 2r
 * and 1001 + 2r; r = 1 is the newest.
 */
function application() {
  const versions: FakeVersion[] = [];
  const manifests = new Map<string, string[]>();
  for (let r = 1; r <= 25; r += 1) {
    versions.push(version(100 + r, r * 2, [`commit${r}`]));
    versions.push(version(1000 + 2 * r, r * 2 + 0.01), version(1001 + 2 * r, r * 2 + 0.01));
    manifests.set(digest(100 + r), [digest(1000 + 2 * r), digest(1001 + 2 * r)]);
  }
  versions.push(version(9001, 10 / 60), version(9002, 72));
  return { versions, manifests };
}

/** Caddy: one tag, moved by every build; the server runs an older build, untagged by now. */
function caddy() {
  return {
    versions: [version(501, 1, ['2.11.7-ratelimit-0.1.0']), version(502, 30), version(503, 60)],
    manifests: new Map<string, string[]>(),
  };
}

interface Fake {
  server: Server;
  url: string;
  deleted: string[];
  packages: Record<string, ReturnType<typeof application>>;
  /** HTTP status of every DELETE; 204 unless set. */
  deleteStatus: number;
  /** A manifest the registry fails to give. */
  brokenManifest?: string;
}

let fake: Fake;

function answer(response: ServerResponse, status: number, body?: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(body === undefined ? '' : JSON.stringify(body));
}

function handle(request: IncomingMessage, response: ServerResponse): void {
  const url = new URL(request.url ?? '/', 'http://fake');
  const path = url.pathname;
  if (path.startsWith('/api/')) {
    if (request.headers.authorization !== `Bearer ${TOKEN}`) return answer(response, 401);
    if (path === `/api/users/${OWNER}`) return answer(response, 200, { type: 'User' });
    const list = /^\/api\/users\/Kubatbek-A\/packages\/container\/([a-z-]+)\/versions$/.exec(path);
    if (list !== null && request.method === 'GET') {
      const all = fake.packages[list[1]!]?.versions ?? [];
      const page = Number(url.searchParams.get('page') ?? '1');
      const size = Number(url.searchParams.get('per_page') ?? '30');
      return answer(response, 200, all.slice((page - 1) * size, page * size));
    }
    const one = /^\/api\/users\/Kubatbek-A\/packages\/container\/([a-z-]+)\/versions\/(\d+)$/.exec(
      path,
    );
    if (one !== null && request.method === 'DELETE') {
      if (fake.deleteStatus === 204) fake.deleted.push(`${one[1]}/${one[2]}`);
      return answer(response, fake.deleteStatus);
    }
    return answer(response, 404);
  }
  if (path === '/registry/token') {
    const basic = `Basic ${Buffer.from(`ci-actor:${TOKEN}`).toString('base64')}`;
    if (request.headers.authorization !== basic) return answer(response, 401);
    return answer(response, 200, { token: 'registry-bearer' });
  }
  const manifest = /^\/registry\/v2\/kubatbek-a\/([a-z-]+)\/manifests\/(sha256:[0-9a-f]{64})$/.exec(
    path,
  );
  if (manifest !== null) {
    if (request.headers.authorization !== 'Bearer registry-bearer') return answer(response, 401);
    if (manifest[2] === fake.brokenManifest) return answer(response, 500);
    const children = fake.packages[manifest[1]!]?.manifests.get(manifest[2]!);
    return answer(
      response,
      200,
      children === undefined
        ? { schemaVersion: 2, config: { digest: digest(77) }, layers: [] }
        : { schemaVersion: 2, manifests: children.map((child) => ({ digest: child })) },
    );
  }
  return answer(response, 404);
}

beforeEach(async () => {
  const server = createServer(handle);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  fake = {
    server,
    url: `http://127.0.0.1:${port}`,
    deleted: [],
    packages: { amintravel: application(), 'amintravel-caddy': caddy() },
    deleteStatus: 204,
  };
});

afterEach(async () => {
  await new Promise((resolve) => fake.server.close(resolve));
});

/** The images of the server: the release that serves (r = 1), the previous one (r = 23), Caddy's. */
const SERVER_IMAGES = [
  `ghcr.io/kubatbek-a/amintravel@${digest(101)}`,
  `ghcr.io/kubatbek-a/amintravel@${digest(123)}`,
  `ghcr.io/kubatbek-a/amintravel-caddy@${digest(502)}`,
].join(' ');

async function run(env: Record<string, string> = {}): Promise<{ code: number; output: string }> {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [SCRIPT], {
      timeout: 30_000,
      env: {
        PATH: process.env['PATH'] ?? '/usr/bin:/bin',
        GITHUB_TOKEN: TOKEN,
        GITHUB_REPOSITORY: `${OWNER}/amintravel`,
        GITHUB_ACTOR: 'ci-actor',
        GITHUB_API_URL: `${fake.url}/api`,
        REGISTRY_URL: `${fake.url}/registry`,
        SERVER_IMAGES,
        ...env,
      },
    });
    return { code: 0, output: stdout + stderr };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string; stderr?: string };
    return { code: failed.code ?? -1, output: (failed.stdout ?? '') + (failed.stderr ?? '') };
  }
}

/** The ids of the versions of release `r` and its two manifests. */
const release = (r: number) => [`${100 + r}`, `${1000 + 2 * r}`, `${1001 + 2 * r}`];

/** The old versions of the images in GitHub Container Registry (stage 6, part 3). */
describe('ghcr-cleanup.ts', () => {
  it('keeps the newest twenty releases, the images of the server and what they are made of; deletes the rest', async () => {
    const result = await run();

    expect(result.code).toBe(0);
    expect(fake.deleted.sort()).toEqual(
      [
        ...[21, 22, 24, 25].flatMap(release).map((id) => `amintravel/${id}`),
        'amintravel/9002',
        'amintravel-caddy/503',
      ].sort(),
    );
    expect(result.output).toContain('amintravel: 77 versions, 64 kept, 13 deleted');
    expect(result.output).toContain('amintravel-caddy: 3 versions, 2 kept, 1 deleted');
    expect(result.output).not.toContain(TOKEN);
    expect(result.output).not.toContain('registry-bearer');
  });

  it('keeps fewer releases when told, never fewer than two', async () => {
    const three = await run({ KEEP: '3' });

    expect(three.code).toBe(0);
    expect(three.output).toContain('amintravel: 77 versions, 13 kept, 64 deleted');
    fake.deleted = [];
    const one = await run({ KEEP: '1' });
    expect(one.code).toBe(1);
    expect(one.output).toContain('KEEP must be a whole number from 2');
    expect(fake.deleted).toEqual([]);
  });

  it('deletes nothing when the images of the server are not known for a package', async () => {
    for (const images of ['', `ghcr.io/kubatbek-a/amintravel-caddy@${digest(502)}`, 'nonsense']) {
      const result = await run({ SERVER_IMAGES: images });

      expect({ images, code: result.code }).toEqual({ images, code: 1 });
    }
    expect(fake.deleted).toEqual([]);
  });

  it('lists what would go and deletes nothing in a dry run', async () => {
    const result = await run({ DRY_RUN: '1' });

    expect(result.code).toBe(0);
    expect(result.output).toContain('amintravel: 77 versions, 64 kept, 13 to delete (dry run)');
    expect(fake.deleted).toEqual([]);
  });

  it('ends with a warning and code 0 when the token may not delete', async () => {
    fake.deleteStatus = 403;
    const result = await run();

    expect(result.code).toBe(0);
    expect(result.output).toContain('::warning::');
    expect(result.output).toContain('Manage Actions access');
    expect(result.output).not.toContain(TOKEN);
  });

  it('stops before deleting when a manifest of a kept version cannot be read', async () => {
    fake.brokenManifest = digest(105);
    const result = await run();

    expect(result.code).toBe(1);
    expect(result.output).toContain('HTTP 500');
    expect(fake.deleted).toEqual([]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run deploy/test/ghcr-cleanup.spec.ts`

Expected: FAIL — `Test Files  1 failed (1)`, `Tests  5 failed | 1 passed (6)`: скрипта нет — Node завершается с кодом 1 (`expected 1 to be +0`), в выводе нет `HTTP 500`; проходит только «deletes nothing when the images of the server are not known» (код 1 и без скрипта).

- [ ] **Step 3: Скрипт, workflow и проверка типов**

Создайте `deploy/ghcr-cleanup.ts`:

```ts
/**
 * Deletes the old versions of this repository's images from GitHub Container Registry (stage 6,
 * part 3): the workflow «Deploy» runs it after a deploy, as `node deploy/ghcr-cleanup.ts` (Node 24
 * runs TypeScript as it is; built-in modules only). Of each package — the application (`<repo>`)
 * and Caddy (`<repo>-caddy`) — it keeps:
 *
 *   - the newest KEEP (20) versions with a tag: a release each (Caddy's one tag is moved by every
 *     build, so that is one version);
 *   - the versions the server holds (SERVER_IMAGES, `<image>@sha256:…` as `docker image ls` on the
 *     server shows them: the release that serves and the previous one, for a rollback), however
 *     old;
 *   - every manifest a kept version is made of: an image index names the image of the platform and
 *     its attestation, untagged versions of their own that a pull of the index needs;
 *   - an untagged version younger than an hour: a build that may still be pushing its index.
 *
 * Everything else is deleted. Nothing is deleted from a package whose images on the server are not
 * known, or when a manifest of a kept version cannot be read. A token without the right to delete
 * (the package's «Manage Actions access» gives this repository less than Admin) ends the run with
 * a warning and code 0: the deploy stays green, nothing went. Prints the names of the packages and
 * numbers only.
 *
 * Environment: GITHUB_TOKEN, GITHUB_REPOSITORY (`owner/name`), GITHUB_ACTOR, SERVER_IMAGES; KEEP
 * (20, at least 2), GITHUB_API_URL (https://api.github.com), REGISTRY_URL (https://ghcr.io),
 * DRY_RUN=1 (counts what would go, deletes nothing).
 */

interface Version {
  id: number;
  /** The digest of the manifest. */
  name: string;
  created_at: string;
  metadata?: { container?: { tags?: string[] } };
}

/** The API said 403 or 404: this token may not read or delete the package. */
class NoAccess extends Error {}

const KEEP_DEFAULT = 20;
/** An untagged version younger than this may belong to a build that still pushes. */
const YOUNG_MS = 60 * 60_000;
const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const REQUEST_TIMEOUT_MS = 30_000;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const MANIFEST_TYPES = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} is not set`);
  return value;
}

const token = required('GITHUB_TOKEN');
const [owner = '', repository = ''] = required('GITHUB_REPOSITORY').split('/');
const actor = required('GITHUB_ACTOR');
const api = (process.env['GITHUB_API_URL'] || 'https://api.github.com').replace(/\/+$/, '');
const registry = (process.env['REGISTRY_URL'] || 'https://ghcr.io').replace(/\/+$/, '');
const dryRun = process.env['DRY_RUN'] === '1';

async function github(method: 'GET' | 'DELETE', path: string): Promise<Response> {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
      'user-agent': 'amin-ghcr-cleanup',
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 403 || response.status === 404) {
    throw new NoAccess(`${method} ${path}: HTTP ${response.status}`);
  }
  if (!response.ok) throw new Error(`${method} ${path}: HTTP ${response.status}`);
  return response;
}

/** Every version of the package, newest first. */
async function versionsOf(base: string, name: string): Promise<Version[]> {
  const all: Version[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = await github(
      'GET',
      `${base}/packages/container/${name}/versions?per_page=${PAGE_SIZE}&page=${page}`,
    );
    const batch = (await response.json()) as Version[];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return all.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** A token of the registry to read the manifests of the package. */
async function registryToken(name: string): Promise<string> {
  const scope = `repository:${owner.toLowerCase()}/${name}:pull`;
  const response = await fetch(
    `${registry}/token?service=ghcr.io&scope=${encodeURIComponent(scope)}`,
    {
      headers: { authorization: `Basic ${Buffer.from(`${actor}:${token}`).toString('base64')}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );
  if (!response.ok)
    throw new Error(`no token of the registry for ${name}: HTTP ${response.status}`);
  const body = (await response.json()) as { token?: unknown };
  if (typeof body.token !== 'string' || body.token === '') {
    throw new Error(`no token of the registry for ${name}`);
  }
  return body.token;
}

/** The manifests an image index names; none for the manifest of an image. */
async function childrenOf(name: string, bearer: string, digest: string): Promise<string[]> {
  const response = await fetch(
    `${registry}/v2/${owner.toLowerCase()}/${name}/manifests/${digest}`,
    {
      headers: { accept: MANIFEST_TYPES, authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );
  if (!response.ok) {
    throw new Error(
      `a manifest of a kept version of ${name} cannot be read: HTTP ${response.status}`,
    );
  }
  const body = (await response.json()) as { manifests?: { digest?: unknown }[] };
  return (body.manifests ?? []).flatMap((entry) =>
    typeof entry.digest === 'string' ? [entry.digest] : [],
  );
}

/** The digests of the server's images of the package `name`. */
function serverDigests(images: string[], name: string): Set<string> {
  const digests = new Set<string>();
  for (const image of images) {
    const at = image.lastIndexOf('@');
    const reference = image.slice(0, at);
    if (reference.slice(reference.lastIndexOf('/') + 1) === name) digests.add(image.slice(at + 1));
  }
  return digests;
}

async function clean(base: string, name: string, keep: number, onServer: Set<string>) {
  const versions = await versionsOf(base, name);
  const byDigest = new Map(versions.map((found) => [found.name, found]));
  const tagged = versions.filter((found) => (found.metadata?.container?.tags ?? []).length > 0);
  const now = Date.now();
  const roots = [
    ...tagged.slice(0, keep),
    ...versions.filter((found) => onServer.has(found.name)),
    ...versions.filter(
      (found) =>
        (found.metadata?.container?.tags ?? []).length === 0 &&
        now - Date.parse(found.created_at) < YOUNG_MS,
    ),
  ].map((found) => found.name);
  // What the kept versions are made of, read from the registry before anything is deleted.
  const bearer = await registryToken(name);
  const kept = new Set<string>();
  const queue = [...roots];
  while (queue.length > 0) {
    const digest = queue.shift()!;
    if (kept.has(digest)) continue;
    kept.add(digest);
    if (byDigest.has(digest)) queue.push(...(await childrenOf(name, bearer, digest)));
  }
  const doomed = versions.filter((found) => !kept.has(found.name));
  if (!dryRun) {
    for (const found of doomed) {
      await github('DELETE', `${base}/packages/container/${name}/versions/${found.id}`);
    }
  }
  console.log(
    `${name}: ${versions.length} versions, ${versions.length - doomed.length} kept, ${doomed.length} ${dryRun ? 'to delete (dry run)' : 'deleted'}`,
  );
}

async function main(): Promise<void> {
  const keep = Number(process.env['KEEP'] || KEEP_DEFAULT);
  if (!Number.isInteger(keep) || keep < 2) throw new Error('KEEP must be a whole number from 2');
  const images = (process.env['SERVER_IMAGES'] ?? '').split(/\s+/).filter(Boolean);
  for (const image of images) {
    const at = image.lastIndexOf('@');
    if (at < 1 || !DIGEST.test(image.slice(at + 1))) {
      throw new Error('SERVER_IMAGES must be <image>@sha256:<digest> separated by spaces');
    }
  }
  const name = repository.toLowerCase();
  const packages = [name, `${name}-caddy`];
  // Both known before anything goes: a package without the server's images is not cleaned at all.
  for (const pkg of packages) {
    if (serverDigests(images, pkg).size === 0) {
      throw new Error(`the images of the server are not known for ${pkg}: nothing deleted`);
    }
  }
  const who = (await (await github('GET', `/users/${owner}`)).json()) as { type?: unknown };
  const base = who.type === 'Organization' ? `/orgs/${owner}` : `/users/${owner}`;
  for (const pkg of packages) await clean(base, pkg, keep, serverDigests(images, pkg));
}

try {
  await main();
} catch (error) {
  if (error instanceof NoAccess) {
    console.log(
      `::warning::the old images were not cleaned (${error.message}): the token of the workflow needs this repository with the role Admin in the settings of each package (Package settings → Manage Actions access)`,
    );
    process.exit(0);
  }
  console.error(`ghcr-cleanup: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
```

Замените содержимое `tsconfig.json` целиком на:

```json
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true,
    "allowJs": true,
    "checkJs": true
  },
  "include": ["*.ts", "*.js", "deploy/*.ts", "deploy/test/**/*.ts"]
}
```

Замените содержимое `.github/workflows/deploy.yml` целиком на:

```yaml
# After CI passes on a push to main: build and push the images (job `publish`), then deploy them
# on the server (job `deploy`), then delete the old versions of the images from the registry (job
# `cleanup`). The deploy runs only once the server is configured: variable DEPLOY_HOST and secrets
# DEPLOY_SSH_KEY, DEPLOY_KNOWN_HOSTS of the `production` environment, which only main may use
# (Settings → Environments). Until then the images are still built and pushed.
name: Deploy

on:
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]

permissions:
  contents: read

# One deploy at a time; a newer one waits instead of interrupting a deploy in progress.
concurrency:
  group: deploy-production
  cancel-in-progress: false

jobs:
  publish:
    if: github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push'
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    permissions:
      contents: read
      packages: write
    env:
      SHA: ${{ github.event.workflow_run.head_sha }}
    outputs:
      app: ${{ steps.names.outputs.app }}
      caddy: ${{ steps.names.outputs.caddy }}
      # The server pulls exactly the images built here: a tag in the registry can be moved later.
      app-digest: ${{ steps.app.outputs.digest }}
      caddy-digest: ${{ steps.caddy.outputs.digest }}
      current: ${{ steps.current.outputs.current }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ github.event.workflow_run.head_sha }}
          persist-credentials: false

      # Re-running an old Deploy run must not put an old release back: only the commit main points
      # to now is deployed.
      - name: Still the newest commit of main?
        id: current
        env:
          TOKEN: ${{ github.token }}
        run: |
          set -o pipefail
          main=$(git ls-remote "https://x-access-token:$TOKEN@github.com/$GITHUB_REPOSITORY" refs/heads/main | cut -f1)
          [ -n "$main" ] || { echo "::error::cannot read the head of main"; exit 1; }
          if [ "$main" = "$SHA" ]; then
            echo "current=true" >> "$GITHUB_OUTPUT"
          else
            echo "::notice::$SHA is no longer the head of main ($main): not deployed"
            echo "current=false" >> "$GITHUB_OUTPUT"
          fi

      - name: Image names
        id: names
        run: |
          repo="ghcr.io/${GITHUB_REPOSITORY,,}"
          echo "app=$repo:$SHA" >> "$GITHUB_OUTPUT"
          echo "caddy=$repo-caddy:2.11.7-ratelimit-0.1.0" >> "$GITHUB_OUTPUT"

      - uses: docker/setup-buildx-action@f87e5991a6d7451dcb8d9637bfbc97413f497069 # v4.4.1
      - uses: docker/login-action@dbcb813823bdd20940b903addbd779551569679f # v4.6.0
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - name: Application image
        id: app
        uses: docker/build-push-action@c3c9e263c25d99ce0380d002d59b67737d91b0dc # v7.4.0
        with:
          context: .
          push: true
          tags: ${{ steps.names.outputs.app }}
          cache-from: type=gha,scope=app
          cache-to: type=gha,mode=max,scope=app
      - name: Caddy image
        id: caddy
        uses: docker/build-push-action@c3c9e263c25d99ce0380d002d59b67737d91b0dc # v7.4.0
        with:
          context: deploy
          file: deploy/caddy.Dockerfile
          push: true
          tags: ${{ steps.names.outputs.caddy }}
          cache-from: type=gha,scope=caddy
          cache-to: type=gha,mode=max,scope=caddy

  deploy:
    needs: publish
    if: needs.publish.outputs.current == 'true'
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    environment: production
    # The token this job hands to the server can only read packages.
    permissions:
      contents: read
      packages: read
    outputs:
      # The images the server holds, `<image>@sha256:…` separated by spaces: what the cleanup of
      # the registry must keep. Empty when the server is not configured or did not answer.
      server-images: ${{ steps.server.outputs.images }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ github.event.workflow_run.head_sha }}
          persist-credentials: false

      - name: Server not configured
        if: vars.DEPLOY_HOST == ''
        run: |
          echo "::notice::not deployed: the production environment has no DEPLOY_HOST yet"

      - name: Deploy on the server
        if: vars.DEPLOY_HOST != ''
        env:
          DEPLOY_HOST: ${{ vars.DEPLOY_HOST }}
          DEPLOY_USER: ${{ vars.DEPLOY_USER || 'deploy' }}
          DEPLOY_SSH_KEY: ${{ secrets.DEPLOY_SSH_KEY }}
          DEPLOY_KNOWN_HOSTS: ${{ secrets.DEPLOY_KNOWN_HOSTS }}
          REGISTRY_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          APP_IMAGE: ${{ needs.publish.outputs.app }}@${{ needs.publish.outputs.app-digest }}
          CADDY_IMAGE: ${{ needs.publish.outputs.caddy }}@${{ needs.publish.outputs.caddy-digest }}
        run: |
          install -m 700 -d ~/.ssh
          printf '%s\n' "$DEPLOY_SSH_KEY" > ~/.ssh/deploy_key && chmod 600 ~/.ssh/deploy_key
          printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > ~/.ssh/known_hosts
          target="$DEPLOY_USER@$DEPLOY_HOST"
          ssh_opts=(-i ~/.ssh/deploy_key -o StrictHostKeyChecking=yes -o BatchMode=yes
            -o ServerAliveInterval=15 -o ServerAliveCountMax=4)
          # incoming/ is replaced only while no deploy holds the lock of deploy.sh.
          ssh "${ssh_opts[@]}" "$target" 'flock -n /opt/amin/.deploy.lock true' ||
            { echo "::error::a deploy is still running on the server"; exit 1; }
          # The release files go to incoming/; deploy.sh takes them in under its lock.
          ssh "${ssh_opts[@]}" "$target" 'rm -rf /opt/amin/incoming && mkdir -p /opt/amin/incoming/caddy'
          scp "${ssh_opts[@]}" deploy/compose.yaml deploy/deploy.sh deploy/backup-lib.sh deploy/backup.sh deploy/backup-check.sh deploy/monitor-setup.sh "$target:/opt/amin/incoming/"
          scp "${ssh_opts[@]}" deploy/caddy/Caddyfile "$target:/opt/amin/incoming/caddy/"
          # The job's read-only token lets the server pull this release. The login lives in a
          # temporary Docker configuration that is removed however the deploy ends.
          # $APP_IMAGE, $CADDY_IMAGE and $GITHUB_ACTOR expand here, on the runner, on purpose.
          # shellcheck disable=SC2029
          printf '%s' "$REGISTRY_TOKEN" | ssh "${ssh_opts[@]}" "$target" \
            "set -e; DOCKER_CONFIG=\$(mktemp -d); export DOCKER_CONFIG; trap 'rm -rf \"\$DOCKER_CONFIG\"' EXIT;
             docker login ghcr.io -u '$GITHUB_ACTOR' --password-stdin >/dev/null;
             bash /opt/amin/incoming/deploy.sh '$APP_IMAGE' '$CADDY_IMAGE'"

      # The images the server holds after the deploy — the release that serves and the previous
      # one, for a rollback — by their repositories and digests only. The cleanup keeps them; a
      # server that does not answer leaves the registry as it is, the deploy stays green.
      - name: The images of the server
        id: server
        if: vars.DEPLOY_HOST != ''
        continue-on-error: true
        env:
          DEPLOY_HOST: ${{ vars.DEPLOY_HOST }}
          DEPLOY_USER: ${{ vars.DEPLOY_USER || 'deploy' }}
        run: |
          set -o pipefail
          target="$DEPLOY_USER@$DEPLOY_HOST"
          ssh_opts=(-i ~/.ssh/deploy_key -o StrictHostKeyChecking=yes -o BatchMode=yes)
          repo="ghcr.io/${GITHUB_REPOSITORY,,}"
          pattern="^${repo//./\\.}(-caddy)?@sha256:[0-9a-f]{64}\$"
          images=$(ssh "${ssh_opts[@]}" "$target" "docker image ls --digests --format '{{.Repository}}@{{.Digest}}'" |
            { grep -E "$pattern" || true; } | sort -u | tr '\n' ' ')
          echo "server images: $(wc -w <<<"$images")"
          echo "images=$images" >> "$GITHUB_OUTPUT"

  cleanup:
    needs: deploy
    if: needs.deploy.outputs.server-images != ''
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    # Deletes versions of this repository's packages: nothing else, no environment, no SSH.
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      # Node 24 runs the TypeScript of the script as it is.
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24.21.0
      - name: Old versions of the images
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          SERVER_IMAGES: ${{ needs.deploy.outputs.server-images }}
          KEEP: '20'
        run: node deploy/ghcr-cleanup.ts
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run deploy/test/ && pnpm exec tsc -p tsconfig.json && echo tsc-ok && pnpm exec eslint deploy && echo eslint-ok && pnpm exec prettier --check deploy .github`

Expected: PASS — `Test Files  6 passed (6)`, `Tests  49 passed (49)`; `tsc-ok`, `eslint-ok`, `All matched files use Prettier code style!`. Отступление прогона: в команде шага стояло `eslint deploy .github` — ESLint отказывается от каталога, где все файлы вне его настроек (YAML), команда исправлена на `eslint deploy`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3289 passed (3289)`, `Test Files  336 passed (336)` (арифметика, как в задаче 4); `prettier`, `eslint` и `pnpm build` — код 0. Сверх плана проверено `actionlint` 1.7.7 (образ `rhysd/actionlint:1.7.7`, с `shellcheck` шагов) по `deploy.yml` и `ci.yml` — 0 замечаний.

- [ ] **Step 6: Коммит**

```bash
git add deploy/ghcr-cleanup.ts deploy/test/ghcr-cleanup.spec.ts .github/workflows/deploy.yml tsconfig.json
git commit -m "ci(deploy): after a deploy the old versions of the images go from the registry — the newest twenty, the server's two and what they are made of stay; a token of packages: write, no environment

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Локальная проверка — стек с пределами, выкладка, откат, зависший шаг, WAHA с GOWS

Кода нет: собранные образы этой ветки выкладываются настоящим `deploy.sh` на локальный «сервер» — каталог `$S/s6p3-local` и Docker этой машины, проект `amin-s6p3` (не задевает базу разработки `amin`). На macOS у `bash` 3.2 нет того, что нужно `deploy.sh` (`flock`, `tee -p`, GNU `sed`/`timeout`), поэтому скрипт запускается в одноразовом контейнере с Docker CLI и сокетом Docker этой машины — каталог смонтирован по тому же пути, что и снаружи, и пути Compose совпадают. WAHA — с ключами, придуманными здесь же (только для этого стека), без привязанного номера: сессия создаётся и доходит до `SCAN_QR_CODE` (GOWS запущен, QR в журнал не печатается), затем удаляется. В выводе — только коды, состояния и числа.

**Files:** нет — проверка; единственная правка, которую она дала (сообщение отказа скачивания в `deploy/deploy.sh`), внесена в блок задачи 4 и закоммичена шагом 9.

- [ ] **Step 1: Образы ветки и инструмент выкладки**

Run (из корня рабочей ветки; `S` — каталог scratchpad):

```bash
S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad
# deploy.sh ends with `docker image prune -f`: the untagged images this machine already has get a
# tag of their own until step 7, so the check removes nothing but its own.
docker images -q -f dangling=true | sort -u | while read -r id; do docker tag "$id" "s6p3-keep/dangling:$id"; done
docker build -q -t amin:s6p3 . >/dev/null && echo app-built
docker build -q -t amin-caddy:s6p3 -f deploy/caddy.Dockerfile deploy >/dev/null && echo caddy-built
# The «previous release» of the rollback: the same image under the tag of another release.
docker tag amin:s6p3 amin:s6p3-prev
docker build -q -t amin-s6p3-deployer - >/dev/null <<'EOF' && echo deployer-built
FROM docker:29-cli
RUN apk add --no-cache bash coreutils util-linux openssl
EOF
```

Expected: `app-built`, `caddy-built`, `deployer-built`. Шаг 1 метит образы без тега, которые уже есть на этой машине (`docker image prune` в конце `deploy.sh` удалил бы их); шаг 7 снимает метки.

- [ ] **Step 2: Локальный «сервер»**

Run:

```bash
S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad
L=$S/s6p3-local
rm -rf "$L" && mkdir -p "$L/caddy"
cp deploy/compose.yaml deploy/deploy.sh deploy/backup-lib.sh deploy/backup.sh deploy/backup-check.sh deploy/monitor-setup.sh "$L/"
cp deploy/caddy/Caddyfile "$L/caddy/"
umask 077
{
  echo DOMAIN=localhost
  echo "POSTGRES_PASSWORD=$(openssl rand -hex 16)"
  echo CADDY_IMAGE=amin-caddy:s6p3
  echo HTTP_PORT=8080
  echo HTTPS_PORT=8443
  echo "WAHA_API_KEY=$(openssl rand -hex 32)"
  echo "WAHA_WEBHOOK_HMAC_KEY=$(openssl rand -hex 32)"
  echo "WAHA_DB_PASSWORD=$(openssl rand -hex 16)"
} >"$L/.env"
grep -c = "$L/.env"
```

Expected: `8`.

- [ ] **Step 3: Первая выкладка — стек поднимается с пределами, WAHA здоров**

Run:

```bash
S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad
L=$S/s6p3-local
deployer() { docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$L:$L" -w "$L" -e COMPOSE_PROJECT_NAME=amin-s6p3 "$@"; }
start=$(date +%s)
deployer amin-s6p3-deployer bash deploy.sh amin:s6p3-prev >"$S/s6p3-deploy1.log" 2>&1; echo "deploy 1: code $? in $(( $(date +%s) - start )) s"
grep -E 'deploy: (done|REFUSED|ROLLING)|WARNING' "$S/s6p3-deploy1.log" | sed 's/^[^ ]* //'
for c in db web worker waha caddy; do
  docker inspect -f "$c {{.HostConfig.Memory}} restarts={{.RestartCount}} oom={{.State.OOMKilled}} {{if .State.Health}}{{.State.Health.Status}}{{end}}" "amin-s6p3-$c-1"
done
docker inspect -f '{{json .Config.Cmd}}' amin-s6p3-web-1 amin-s6p3-worker-1
docker inspect -f 'waha read_only={{.HostConfig.ReadonlyRootfs}} cap_drop={{.HostConfig.CapDrop}}' amin-s6p3-waha-1
curl -sk -o /dev/null -w 'panel %{http_code}\n' https://localhost:8443/api/health/ready
```

Expected: `deploy 1: code 0 in 217 s` (из них ~3 минуты — скачивание образа WAHA, которого на этой машине не было; на сервере он есть) и `deploy: done: amin:s6p3-prev serves`, строк `WARNING` нет; `db 1073741824 restarts=0 oom=false healthy`, `web 536870912 … healthy`, `worker 805306368 … healthy`, `waha 1073741824 … healthy`, `caddy 134217728 restarts=0 oom=false`; команды `["node","--max-old-space-size=256","dist/main.js"]`, `["node","--max-old-space-size=512","dist/worker.js"]`; `waha read_only=true cap_drop=[ALL]`; `panel 200`. WAHA здоров через 10 с после старта (первая проверка — код 1, вторая через 5 с — 0: `start_interval`).

- [ ] **Step 4: GOWS под `read_only` и без привилегий — сессия доходит до QR**

Run:

```bash
docker exec amin-s6p3-waha-1 node -e "
const h = { 'X-Api-Key': process.env.WAHA_API_KEY, 'content-type': 'application/json' };
const u = 'http://127.0.0.1:3000/api/sessions';
(async () => {
  const made = await fetch(u, { method: 'POST', headers: h, body: JSON.stringify({ name: 'default', start: true }) });
  console.log('create', made.status);
  let status = '';
  for (let i = 0; i < 60 && status !== 'SCAN_QR_CODE'; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    status = (await (await fetch(u + '/default', { headers: h })).json()).status;
  }
  console.log('session', status);
  console.log('delete', (await fetch(u + '/default', { method: 'DELETE', headers: h })).status);
})();
"
docker logs amin-s6p3-waha-1 2>&1 | grep -ciE 'EROFS|read-only file system|EACCES|operation not permitted'
docker inspect -f 'waha restarts={{.RestartCount}} {{.State.Health.Status}}' amin-s6p3-waha-1
```

Expected: `create 201`, `session SCAN_QR_CODE` (GOWS запущен под `read_only` и без привилегий, QR в журнал не печатается), `delete 200`; строк о записи в файловую систему и отказах прав — `0`; `waha restarts=0 healthy`. Процесс WAHA — `root` под `tini`: `cap_drop: ALL` у него отнимает и обход прав файлов — ему не нужен.

- [ ] **Step 5: Вторая выкладка (копия базы, миграции, пробный релиз с пределами) и откат**

Run:

```bash
S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad
L=$S/s6p3-local
deployer() { docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$L:$L" -w "$L" -e COMPOSE_PROJECT_NAME=amin-s6p3 "$@"; }
# The first deploy kept only its own image and the previous one of the repository `amin`: the
# tag amin:s6p3 went with the old images (the image itself stays as amin:s6p3-prev).
docker tag amin:s6p3-prev amin:s6p3
start=$(date +%s)
deployer amin-s6p3-deployer bash deploy.sh amin:s6p3 >"$S/s6p3-deploy2.log" 2>&1; echo "deploy 2: code $? in $(( $(date +%s) - start )) s"
grep -E 'deploy: (backing up|migrating|checking the new|switching|done|REFUSED|ROLLING)' "$S/s6p3-deploy2.log" | sed -E 's/^[^ ]* //; s/before-[0-9TZ]+/before-<time>/'
ls "$L/backups" | grep -c '^before-.*\.dump$'
start=$(date +%s)
deployer amin-s6p3-deployer bash deploy.sh amin:s6p3-prev >"$S/s6p3-deploy3.log" 2>&1; echo "rollback: code $? in $(( $(date +%s) - start )) s"
grep -E 'deploy: (done|REFUSED|ROLLING)' "$S/s6p3-deploy3.log" | sed 's/^[^ ]* //'
grep -c '^APP_IMAGE=amin:s6p3-prev$' "$L/.env"
docker inspect -f '{{.Config.Image}} {{.HostConfig.Memory}} {{.State.Health.Status}}' amin-s6p3-web-1 amin-s6p3-worker-1
```

Expected: `deploy 2: code 0 in 16 s` — `backing up the database to backups/before-<time>.dump`, `migrating with amin:s6p3`, `checking the new release before it serves` (пробные web и worker — с `--memory` и кучей), `switching web and worker to amin:s6p3`, `done: amin:s6p3 serves`; копий `before-*` — `2` (вторая — от отката первой попытки, см. отступление); `rollback: code 0 in 15 s`, `done: amin:s6p3-prev serves`; `APP_IMAGE=amin:s6p3-prev` — `1`; `amin:s6p3-prev 536870912 healthy`, `amin:s6p3-prev 805306368 healthy`. Отступление прогона: первая попытка шага (без `docker tag` в начале) — `deploy 2: code 1 in 3 s`, `REFUSED: amin:s6p3 could not be pulled within 900s`: первая выкладка, как и на сервере, оставила у репозитория `amin` только свой и прежний образы и сняла тег `amin:s6p3` (сам образ остался под `amin:s6p3-prev`) — отказ прошёл чисто (файлы прежние, `code 1`), откат следом — `code 0`. В шаг добавлен `docker tag`, шаг повторён. Сообщение об отказе при ошибке скачивания (а не по сроку) уточнено в `deploy.sh` (задача 4: `could not be pulled: an error, or longer than …`) отдельным коммитом.

- [ ] **Step 6: Зависший шаг — `pg_dump` ждёт чужую блокировку, срок завершает выкладку и отпускает блокировки**

Сеанс `psql` держит `ACCESS EXCLUSIVE` на `managers` 5 минут; выкладка с `BACKUP_TIMEOUT=20` должна отказаться примерно через 20 с, завершить свой сеанс `amin-deploy-backup` в базе, оставить работать прежний релиз и не держать `.deploy.lock` и `.backup.lock`.

Run:

```bash
S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad
L=$S/s6p3-local
deployer() { docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$L:$L" -w "$L" -e COMPOSE_PROJECT_NAME=amin-s6p3 "$@"; }
docker exec -d amin-s6p3-db-1 psql -U amin -d amin -c "BEGIN; LOCK TABLE managers IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(300);"
sleep 2
start=$(date +%s)
deployer -e BACKUP_TIMEOUT=20 amin-s6p3-deployer bash deploy.sh amin:s6p3 >"$S/s6p3-deploy4.log" 2>&1; echo "hung backup: code $? in $(( $(date +%s) - start )) s"
grep -E 'deploy: (REFUSED|done)' "$S/s6p3-deploy4.log" | sed 's/^[^ ]* //'
docker exec amin-s6p3-db-1 psql -U amin -d postgres -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name = 'amin-deploy-backup'"
deployer amin-s6p3-deployer bash -c 'flock -n .deploy.lock true && flock -n .backup.lock true && echo locks-free'
ls "$L/backups" | grep -c '\.partial$'
grep -c '^APP_IMAGE=amin:s6p3-prev$' "$L/.env"
docker exec amin-s6p3-db-1 psql -U amin -d postgres -Atc "SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE query LIKE '%pg_sleep(300)%' AND pid <> pg_backend_pid()"
curl -sk -o /dev/null -w 'panel %{http_code}\n' https://localhost:8443/api/health/ready
```

Expected: `hung backup: code 1 in 22 s`, `deploy: REFUSED: the database backup failed or took longer than 20s; the running release stays`; сеансов `amin-deploy-backup` в базе — `0`; `locks-free`; недописанных `*.partial` — `0`; `APP_IMAGE=amin:s6p3-prev` — `1` (прежний релиз служит); завершён держатель блокировки — `1`; `panel 200`.

- [ ] **Step 7: Память под нагрузкой проверки и уборка**

Run:

```bash
S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad
L=$S/s6p3-local
docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' amin-s6p3-db-1 amin-s6p3-web-1 amin-s6p3-worker-1 amin-s6p3-waha-1 amin-s6p3-caddy-1
for c in db web worker waha caddy; do docker inspect -f "$c restarts={{.RestartCount}} oom={{.State.OOMKilled}}" "amin-s6p3-$c-1"; done
docker compose -p amin-s6p3 --env-file "$L/.env" -f "$L/compose.yaml" --profile whatsapp down -v --remove-orphans >/dev/null 2>&1
docker image rm amin:s6p3 amin:s6p3-prev amin-caddy:s6p3 amin-s6p3-deployer >/dev/null
# The tags of step 1 go; the images stay as they were. WAHA's image was pulled for this check only.
docker images --format '{{.Repository}}:{{.Tag}}' s6p3-keep/dangling | xargs -r docker image rm >/dev/null
docker image rm devlikeapro/waha@sha256:1ae3c6a994ee97e5039bf41103193d7bf9175f1a31db73ba89bdeed6277901bc >/dev/null 2>&1 || true
rm -rf "$L"
docker ps -a --filter name=amin-s6p3 --format '{{.Names}}' | wc -l
```

Expected: `amin-s6p3-db-1 95.02MiB / 1GiB`, `amin-s6p3-web-1 67.45MiB / 512MiB`, `amin-s6p3-worker-1 97.27MiB / 768MiB`, `amin-s6p3-waha-1 368.3MiB / 1GiB`, `amin-s6p3-caddy-1 25.36MiB / 128MiB`; у всех пяти `restarts=0 oom=false` (после двух выкладок, отката, отказа и сессии GOWS); контейнеров `amin-s6p3` — `0`.

- [ ] **Step 8: Сборка и админка в браузере**

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: `pnpm build` — код 0; `e2e-smoke.sh` — `migrate: "applied":38`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 9: Коммит уточнения из шага 5**

Run (после записи `deploy/deploy.sh` из блока задачи 4 заново — `apply-step.mjs <план> 4 3 .`):

```bash
git add deploy/deploy.sh
git commit -m "fix(deploy): a pull that fails is told apart from one that runs out of time (the local check of stage 6, part 3)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 7: Документы — README («Сервер и деплой», очистка, AI), спецификация (§4, §13), карта этапа (строка 3, решения, 3г, «Переносы из части 3», «Итоги»), план

**Files:**
- Create: `docs/superpowers/plans/2026-10-16-stage-6/03-ops.md` (этот план)
- Modify: `README.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-16-stage-6/README.md` (правка скриптом)

- [ ] **Step 1: Обновить документы**

Run:

```bash
S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad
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

edit('README.md', [
    (
        """и недописанные файлы сообщений (`*.part`""",
        """ходы AI старше 180 дней (их проходы остаются, раздел «AI»), и недописанные файлы сообщений (`*.part`""",
    ),
    (
        """С этапа 4 предложения, на которые ссылается заявка, не удаляются.""",
        """С этапа 4 предложения, на которые ссылается заявка, не удаляются. Заявка, сделанная на предложение пачки между её выбором и удалением (`RESTRICT`, код 23001), откладывает только свой поиск: пачка выбирается заново, очистка идёт дальше (этап 6, часть 3).""",
    ),
    (
        """`ai_turns` — ход AI в диалоге (одна строка `running` на диалог, с арендой);""",
        """`ai_turns` — ход AI в диалоге (одна строка `running` на диалог, с арендой; законченные хранятся 180 дней — `cleanup.run` пачками по 1 000, не больше 20 за запуск; проходы `ai_runs` остаются без хода, `turn_id` пустеет, трасса такого ответа показывает один его проход — этап 6, часть 3);""",
    ),
    (
        """предел памяти 1 ГБ.""",
        """предел памяти 1 ГБ; живость — `healthcheck` по `/ping` (отвечает ли его HTTP-сервер, а не сессия WhatsApp: сессию перезапускает сторож канала; Docker нездоровый контейнер не перезапускает — состояние нужно выкладке, `up --wait`, и видно в `docker ps`), файловая система только для чтения (кроме `/tmp`), без привилегий Linux (этап 6, часть 3).""",
    ),
    (
        """журналы контейнеров ограничены 5 файлами по 10 МБ.""",
        """журналы контейнеров ограничены 5 файлами по 10 МБ. **Пределы памяти** (этап 6, часть 3; замер 2026-10-16: web 69, worker 88, db 172, waha 408, caddy 11 МиБ): web 512 МБ и куча V8 256 МиБ (вход хеширует пароль `scrypt` вне кучи — 64 МиБ на вход, не больше 4 одновременно — `SCRYPT_CONCURRENCY`), worker 768 МБ и куча 512 МиБ (файлы двух расшифровок и двух фото — буферы вне кучи), PostgreSQL 1 ГБ, `migrate` 384 МБ, WAHA 1 ГБ, Caddy 128 МБ (`GOMEMLIMIT=100MiB`); сумма долгоживущих — 3,4 ГиБ потолков при ~0,75 ГиБ занятых. Куча задаётся в команде сервиса (`node --max-old-space-size=… dist/main.js`): `NODE_OPTIONS` и `NODE_EXTRA_CA_CERTS` процессы amin отказываются принимать (как `NODE_USE_ENV_PROXY`) — флаги для отладки пишутся в команду. Контейнер, превысивший предел, убивается ядром и перезапускается Docker (`OOMKilled` и `RestartCount` в `docker inspect`). Предел `db` выкладка не применяет (`db` не пересоздаётся): на работающем сервере — `docker update --memory 1g --memory-swap 2g amin-db-1`, при следующем пересоздании его берёт `compose.yaml`.""",
    ),
    (
        """(файловая система только для чтения, без привилегий Linux, с `AMIN_RELEASE_CHECK=1`)""",
        """(файловая система только для чтения, без привилегий Linux, те же пределы памяти и куча, с `AMIN_RELEASE_CHECK=1`)""",
    ),
    (
        """пересоздаёт Caddy, если изменились его образ или Caddyfile.""",
        """пересоздаёт Caddy, если изменились его образ или Caddyfile. У каждого шага, который может зависнуть, — срок (этап 6, часть 3; секунды, переменные окружения скрипта): скачать образ — 900 (`PULL_TIMEOUT`), база здорова — 120 (`DB_TIMEOUT`), копия базы — 900 (`BACKUP_TIMEOUT`; чужую блокировку `pg_dump` ждёт не дольше минуты), миграции — 600 (`MIGRATE_TIMEOUT`), проверка нового релиза — 90, переключение — 120, Caddy — 120, WAHA — 180 (`WAHA_TIMEOUT`, ждёт его `healthcheck`): зависший шаг завершает выкладку отказом, освобождает `.deploy.lock` и `.backup.lock`, а оставленный в базе сеанс `pg_dump` (`amin-deploy-backup`) или миграций (`amin-migrate`) завершает `pg_terminate_backend`.""",
    ),
    (
        """если `waha` не запустился, новый релиз остаётся, код выхода 4.""",
        """если `waha` не запустился или его `healthcheck` не прошёл за 3 минуты, новый релиз остаётся, код выхода 4.""",
    ),
    (
        """Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы.""",
        """Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы. **Очистка реестра** (этап 6, часть 3): после удачной выкладки «Deploy» спрашивает сервер, какие образы у него есть (работающий и прежний — только имена и хеши), и задача `cleanup` (токен `contents: read`, `packages: write`; без окружения и SSH) удаляет из обоих пакетов всё, кроме 20 последних версий с тегом, образов сервера, манифестов, из которых они состоят (индекс образа и его аттестация), и версий без тега моложе часа — `node deploy/ghcr-cleanup.ts`, в журнале задачи — только числа по пакетам; `DRY_RUN=1` — только посчитать. Если у токена нет права удалять, в журнале запуска — предупреждение, выкладка зелёная: в настройках каждого пакета (Package settings → Manage Actions access) репозиторию нужна роль Admin. Сервер не ответил — реестр не трогается. Другой сбой очистки (ответ API, манифест) — задача `cleanup` красная, а выкладка уже прошла и ничего не удалено сверх уже удалённого: смотреть журнал задачи, следующая выкладка повторит.""",
    ),
    (
        """к более старой версии — `git revert` в `main`""",
        """к версии старше 20 последних (их удаляет очистка реестра) и вообще к более старой версии — `git revert` в `main`""",
    ),
])

SPEC = 'docs/superpowers/specs/2026-10-05-travel-platform-design.md'
edit(SPEC, [
    (
        """| `tool_calls` | `ai_run_id`, `name`, `input` (jsonb), `output` (jsonb), `status`, `duration_ms` |
""",
        """| `ai_turns` | `conversation_id`, `status`, `lease_until`, `restarts` — ход AI (одна аренда на диалог); законченные хранятся 180 дней (этап 6), их проходы `ai_runs` остаются (`turn_id` пустеет) |
| `tool_calls` | `ai_run_id`, `name`, `input` (jsonb), `output` (jsonb), `status`, `duration_ms` |
""",
    ),
    (
        """- Docker Compose: `proxy` (HTTPS), `web`, `worker`, `postgres`, `waha`.
""",
        """- Docker Compose: `proxy` (HTTPS), `web`, `worker`, `postgres`, `waha`; у каждого контейнера предел памяти (этап 6: web 512 МБ, worker 768 МБ, PostgreSQL 1 ГБ, WAHA 1 ГБ, Caddy 128 МБ), у WAHA — проверка живости по HTTP (`/ping`), не по сессии WhatsApp.
""",
    ),
    (
        """Откат — запуск предыдущего образа.
""",
        """Откат — запуск предыдущего образа. В реестре образов хранятся 20 последних версий и образы сервера (очистка после каждой выкладки, этап 6); у шагов выкладки — сроки: зависший шаг завершает её отказом.
""",
    ),
])

MAP = 'docs/superpowers/plans/2026-10-16-stage-6/README.md'
text = Path(MAP).read_text()
rows = [line for line in text.split('\n') if line.startswith('| 3 | Подготовка к рабочему потоку |')]
if len(rows) != 1:
    raise SystemExit(f'{MAP}: {len(rows)} rows of part 3')
ROW3 = """| 3 | Подготовка к рабочему потоку (план `03-ops.md`) | Пределы памяти всех контейнеров (web 512 МБ — вход `scrypt` 64 МиБ вне кучи, не больше 4 одновременно, worker 768 МБ, db 1 ГБ, `migrate` 384 МБ, WAHA 1 ГБ, Caddy 128 МБ + `GOMEMLIMIT`) и куча V8 в команде web (256 МиБ) и worker (512 МиБ), пробный релиз `deploy.sh` — под теми же; `healthcheck` у `waha` по `/ping` (HTTP-сервер, не сессия), `read_only` и `cap_drop: ALL` (проверено на локальном стеке с GOWS), `up --wait` — код 4 значит «WAHA не поднялся»; `REVOKE CONNECT ON DATABASE amin FROM PUBLIC` (миграция); сроки шагов `deploy.sh` (скачивание 900, база 120, `pg_dump` 900 и `--lock-wait-timeout=60s`, миграции 600, Caddy 120, WAHA 180 с) — зависший шаг отпускает блокировки, оставленный сеанс завершается; индексы `ai_runs_failed_created_at_idx`, `ai_turns_created_at_idx` обычным `CREATE INDEX` (миграции идут одной транзакцией — `CONCURRENTLY` в ней нельзя; таблицы малы); 23001 в `removeOldSearches` — пачка выбирается заново; `ai_turns` — 180 дней, `ai_runs.turn_id` → `SET NULL` (проходы остаются: расход по дням — навсегда); `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS` — отказ в `EnvSchema`; очистка GHCR задачей `cleanup` workflow «Deploy» (20 версий с тегом, образы сервера и их манифесты, `packages: write`) | — | Тесты: 23001 не роняет `cleanup.run`; удаление `ai_turns` по сроку, проходы целы; отказ `NODE_OPTIONS`; `EXPLAIN` — индексы используются; пределы `compose.yaml` и пробного релиза совпадают; очистка GHCR на поддельном API; `shellcheck`; локально — выкладка, откат, зависший `pg_dump`, WAHA с GOWS; `e2e-smoke.sh`. После выкладки: `docker inspect` — пределы, 0 перезапусков и `OOMKilled` за сутки, `docker stats`; задача `cleanup` — числа | да (`0037_ops_indexes`) | M, 7 задач |"""
text = text.replace(rows[0], ROW3)
Path(MAP).write_text(text)
edit(MAP, [
    (
        """Ориентир: web 384 МБ, worker 768 МБ, db 1 ГБ, Caddy 128 МБ, WAHA 1 ГБ (есть)""",
        """Ориентир: web 384 МБ, worker 768 МБ, db 1 ГБ, Caddy 128 МБ, WAHA 1 ГБ (есть). Часть 3: web 512 МБ (вход — `scrypt` 64 МиБ вне кучи, не больше 4 одновременно), куча web 256 и worker 512 МиБ — в команде (`NODE_OPTIONS` отказан), `migrate` 384 МБ; сумма долгоживущих 3,4 ГиБ""",
    ),
    (
        """| web | 69 МиБ | 384 МБ |""",
        """| web | 69 МиБ | 512 МБ (часть 3; ориентир был 384 МБ) |""",
    ),
    (
        """Сумма пределов ~3,3 ГБ из 4 ГБ плюс 2 ГБ swap""",
        """Сумма пределов ~3,4 ГиБ (часть 3: 3 456 МиБ долгоживущих) из 4 ГБ плюс 2 ГБ swap""",
    ),
    (
        """- Часть 4: §2 «Файлы»""",
        """- Часть 3: §4 «Работа AI» — строка `ai_turns` (180 дней, проходы остаются); §13 — пределы памяти контейнеров и проверка живости WAHA по HTTP; очистка реестра образов (20 версий и образы сервера), сроки шагов выкладки.
- Часть 4: §2 «Файлы»""",
    ),
    (
        """
## 6. Учесть из этапов 1–5
""",
        """
#### Из части 3 (план `03-ops.md`)

- **Часть 4 (хранение и «Удалить данные клиента»):** `cleanup.run` теперь удаляет и ходы AI старше 180 дней (`removeOldAiTurns`, после событий каналов); удаление вложений по сроку — тем же порядком «сначала данные клиента». Проходы `ai_runs` могут быть без хода (`turn_id` пустой) — стирание клиента обезличивает их по `conversation_id`, не по ходу.
- **Часть 4 и дальше (миграции):** до подключения рабочего номера индексы — обычным `CREATE INDEX` (часть 3 так и сделала); после — `CONCURRENTLY` отдельной миграцией вне транзакции (раздел 6). Внешний ключ с новым действием (`SET NULL`) на большой таблице — тоже до запуска или `NOT VALID` + `VALIDATE`.
- **Часть 6 (переход и первая неделя):** каждый день — `docker inspect` (`RestartCount`, `OOMKilled`) и `docker stats --no-stream` всех пяти контейнеров (3в); упёрся в предел — поднять строкой `compose.yaml` (`mem_limit` и куча в команде вместе с `WEB_*`/`WORKER_*` в `deploy.sh` — тест `runtime.spec.ts` держит их вместе). WAHA на рабочем номере растёт — предел 1 ГБ смотреть первым. Предел `db` применяется `docker update` (задача 8 плана), иначе — при пересоздании `db` в окно обслуживания.
- **Выкладка:** первый запуск очистки GHCR удалит накопленные версии (сотни) — числа в журнале задачи `cleanup`; если в журнале предупреждение о праве — владелец даёт репозиторию роль Admin в настройках обоих пакетов (раздел 7), до тех пор реестр не чистится.
- **WAHA:** `read_only` и `cap_drop: ALL` проверены на локальном стеке без номера (сессия до `SCAN_QR_CODE`); первое пересоздание WAHA выкладкой части 3 переподключает сессию личного номера (секунды) — сообщения за это время WhatsApp доставляет после переподключения; при признаках записи в файловую систему в журнале WAHA — убрать `read_only` строкой `compose.yaml`.
- **Оставлено:** перезапуск нездорового WAHA по `healthcheck` (Docker этого не делает; сессию и так перезапускает сторож канала); `memswap_limit` (сейчас контейнер может взять в swap столько же, сколько его предел) — по замеру первой недели.
- **Восстановление:** после `backup.sh restore` на новом сервере — `REVOKE CONNECT ON DATABASE amin FROM PUBLIC` вручную (`docker compose exec -T db psql -U amin -d postgres -c …`): права базы копия не переносит, а миграция 0037 уже записана в её журнале; при следующей правке `backup.sh restore` — сделать это шагом самой команды.

## 6. Учесть из этапов 1–5
""",
    ),
    (
        """ (ключей Healthchecks.io нет — тревоги видны только в админке).
""",
        """ (ключей Healthchecks.io нет — тревоги видны только в админке).
- **Часть 3** — план `03-ops.md` (6 задач кода и проверки, задача документов и шаги координатора после выкладки): миграция `0037_ops_indexes` (индексы `ai_runs_failed_created_at_idx` и `ai_turns_created_at_idx` обычным `CREATE INDEX`, `ai_runs.turn_id` → `SET NULL`, `REVOKE CONNECT` от `PUBLIC`); `removeOldAiTurns` (180 дней) и 23001 в `removeOldSearches`; отказ `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`; пределы памяти и куча в `compose.yaml` и пробном релизе, `healthcheck`/`read_only`/`cap_drop` у WAHA, сроки шагов `deploy.sh`; очистка GHCR (`deploy/ghcr-cleanup.ts`, задача `cleanup`). Основа — `main` cfe4c08 (перенесена на e88c337 — итоги части 2 в карте). Тесты: 3261 → 3289 (файлов 330 → 336). Локальная проверка (задача 6): настоящий `deploy.sh` (в контейнере с Docker CLI) на стеке `amin-s6p3` — первая выкладка с WAHA `code 0` (WAHA здоров через 10 с после старта), пределы `docker inspect` — 1073741824 / 536870912 / 805306368 / 1073741824 / 134217728, кучи 256 и 512 в командах; сессия GOWS под `read_only` и `cap_drop: ALL` — `SCAN_QR_CODE`; вторая выкладка — `code 0` за 16 с (копия, миграции, пробный релиз с пределами), откат — `code 0` за 15 с; зависший `pg_dump` (`BACKUP_TIMEOUT=20`) — отказ `code 1` за 22 с, сеансов `amin-deploy-backup` 0, блокировки свободны, прежний релиз служит; память после всего — db 95, web 67, worker 97, waha 368, caddy 25 МиБ, перезапусков и `OOMKilled` — 0; `e2e-smoke.sh` — `4 passed`. Построчная проверка (opus): CRITICAL 0, IMPORTANT 3 (восемь `scrypt` сразу — 69 + 8 × 64 МиБ больше 512 МБ web, их набирают с двух адресов без пароля — очередь `SCRYPT_CONCURRENCY` 4 в `password.ts`; правка карты задачи 7 после переноса на `main` e88c337; проверки WAHA под `read_only` на живой сессии и откат только `waha`), MINOR 5 (`REVOKE` и восстановленная копия, красная `cleanup` в README, 3 или 4 образа сервера, «started» в комментариях очистки, Docker 25+ для `start_interval`) — внесены коммитом a79065c. Итоговая проверка (opus): 1 правка одним коммитом — тест очереди проверял отказ, который до `scrypt` не доходил (`parse` отклонял хеш раньше): теперь отказ в обратном вызове и исключение `scrypt`, в том числе у ждущих очереди, и после них все 4 места снова свободны (с утечкой места тест зависает); в задаче 8 — `--profile whatsapp` у журнала WAHA шага 1 и `cd /opt/amin` шага 3. Итог ветки: `pnpm check` — `Tests  3289 passed (3289)`, `Test Files  336 passed (336)`; `pnpm build` и `e2e-smoke.sh` — `4 passed`; `db:check` — `Everything's fine`; `check-files` — `19 files, 0 problem(s)`; `shellcheck` 0.11.0 и `actionlint` 1.7.7 — 0.
  - После выкладки (координатор): пределы и перезапуски (`docker inspect`), `docker stats`, `REVOKE` и индексы, задача `cleanup` — числа сюда.
""",
    ),
])
print('documents updated')
PY
cp "$S/plan-s6p3.md" docs/superpowers/plans/2026-10-16-stage-6/03-ops.md
```

Expected: `documents updated`.

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3289` (`3288 passed`, `1 failed` — ложное `samo-prices.spec.ts › a large answer`, отдельно `Tests  59 passed (59)`; измерено после исправлений проверки), `Test Files  336`; `prettier`, `eslint` — код 0. В первом прогоне задачи (до исправлений: `Tests  3287`, `Test Files  335`) правка была только документами; тогда упали под нагрузкой файлы из списка ложных падений — `message-sender.int-spec.ts` (16), `channel-pipeline.int-spec.ts` (2), `waha-pipeline.int-spec.ts` (1), `samo-prices.spec.ts › a large answer` (1); отдельно: первые три и `samo-prices` — `Tests  87 passed (87)`, `waha-pipeline` — `Tests  4 passed (4)`; затем `pnpm build` — код 0.

- [ ] **Step 3: Коммит**

```bash
git add README.md docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-16-stage-6/README.md docs/superpowers/plans/2026-10-16-stage-6/03-ops.md
git commit -m "docs(stage-6): ready for the working number — README, spec (sections 4, 13), the map of stage 6, the plan of part 3

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 8: После выкладки — координатор (на сервере, только числа и коды)

Выполняет координатор после слияния, push и выкладки workflow «Deploy». Числа — в «Итоги частей» карты этапа (часть 3). Ни номеров, ни имён, ни текстов в выводе нет.

Выкладка части 3 пересоздаёт web и worker (новая команда), Caddy (`GOMEMLIMIT`) и WAHA (`healthcheck`, `read_only`, `cap_drop`, сессия личного номера переподключается сама — секунды); `db` выкладка не пересоздаёт — его предел ставит шаг 1.

- [ ] **Step 1: Выкладка прошла, предел `db`**

Run (на сервере, в `/opt/amin`):

```bash
cd /opt/amin
grep -E 'deploy: (done|REFUSED|ROLLING)|WAHA did not' deploy.log | tail -n 2 | sed 's/^[^ ]* //'
sudo -u deploy docker update --memory 1g --memory-swap 2g amin-db-1 >/dev/null && echo db-limited
```

Expected: последняя строка — `deploy: done: ghcr.io/kubatbek-a/amintravel:<коммит слияния> serves` (код 4 «WAHA did not start or did not become healthy» — разбор: `sudo -u deploy docker compose --profile whatsapp logs --since 10m waha 2>&1 | grep -ciE 'EROFS|read-only file system|EACCES|operation not permitted' || true`; при ненулевом — откат ниже, шаг 3); `db-limited`.

- [ ] **Step 2: Пределы, здоровье, команды**

Run:

```bash
for c in db web worker waha caddy; do
  sudo -u deploy docker inspect -f "$c {{.HostConfig.Memory}} restarts={{.RestartCount}} oom={{.State.OOMKilled}} {{if .State.Health}}{{.State.Health.Status}}{{end}}" "amin-$c-1"
done
sudo -u deploy docker inspect -f '{{json .Config.Cmd}}' amin-web-1 amin-worker-1
sudo -u deploy docker inspect -f 'waha read_only={{.HostConfig.ReadonlyRootfs}} cap_drop={{.HostConfig.CapDrop}}' amin-waha-1
sudo -u deploy docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.MemPerc}}'
```

Expected: `db 1073741824`, `web 536870912 … healthy`, `worker 805306368 … healthy`, `waha 1073741824 … healthy`, `caddy 134217728`; везде `restarts=0 oom=false`; команды `["node","--max-old-space-size=256","dist/main.js"]` и `["node","--max-old-space-size=512","dist/worker.js"]`; `waha read_only=true cap_drop=[ALL]`; память каждого — ниже 50 % предела (числа — в «Итоги»).

- [ ] **Step 3: База — `CONNECT`, индексы, WhatsApp, тревоги**

Подождать 5 минут после выкладки.

Run:

```bash
cd /opt/amin
q() { sudo -u deploy docker compose exec -T db psql -U amin -d amin -Atc "$1"; }
q "select count(*) from pg_database d, aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a where d.datname = 'amin' and a.grantee = 0 and a.privilege_type = 'CONNECT'"
q "select count(*) from pg_indexes where indexname in ('ai_runs_failed_created_at_idx', 'ai_turns_created_at_idx')"
q "select session from channel_watch where channel = 'whatsapp'"
q "select kind, code from system_alerts where status = 'open'"
q "select count(*) from ai_turns where created_at < now() - interval '180 days'"
sudo -u deploy docker compose --profile whatsapp logs --since 10m waha 2>&1 | grep -ciE 'EROFS|read-only file system|EACCES|operation not permitted' || true
sudo -u deploy docker diff amin-waha-1 | wc -l
```

Expected: `0`; `2`; `WORKING`; ни одной открытой тревоги (если есть — вид и код в «Итоги» и разбор); `0`; отказов записи в журнале WAHA — `0`; `docker diff` — `0` строк (`/tmp` — `tmpfs`, в `diff` не попадает). Ненулевое — откат: убрать `read_only` и `cap_drop` у `waha` и пересоздать только его (сессия в PostgreSQL от этого не страдает; следующая выкладка вернёт файл релиза — поэтому ещё и отдельный коммит, убирающий их из `deploy/compose.yaml`):

```bash
cd /opt/amin
sudo -u deploy cp compose.yaml compose.yaml.part3
sudo -u deploy awk '/^  waha:/{w=1} w&&/^  [a-z]/&&!/^  waha:/{w=0} !(w&&(/^    read_only: true$/||/^    cap_drop:$/||/^      - ALL$/)){print}' compose.yaml.part3 | sudo -u deploy tee compose.yaml >/dev/null
sudo -u deploy docker compose --profile whatsapp config -q && echo config-ok
app=$(sudo -u deploy docker inspect -f '{{.Config.Image}}' amin-web-1)
sudo -u deploy env APP_IMAGE="$app" docker compose --profile whatsapp up -d --no-deps --wait --wait-timeout 180 waha
sudo -u deploy docker inspect -f 'waha read_only={{.HostConfig.ReadonlyRootfs}} cap_drop={{.HostConfig.CapDrop}}' amin-waha-1
```

Expected при откате: `config-ok`; WAHA `healthy`; `waha read_only=false cap_drop=[]`.

- [ ] **Step 4: Очистка реестра**

Run (там, где есть `gh` с доступом к репозиторию):

```bash
run=$(gh run list --workflow Deploy --limit 1 --json databaseId --jq '.[0].databaseId')
gh run view "$run" --log | grep -E 'server images:|versions, [0-9]+ kept|::warning::' | sed 's/^.*Z //'
```

Или в интерфейсе Actions: запуск «Deploy» этого слияния → задачи `deploy` (шаг «The images of the server»: `server images: 3`) и `cleanup` (две строки `amintravel: N versions, K kept, D deleted`, `amintravel-caddy: …`).

Expected: `server images: 3` (два образа приложения и один Caddy; 4 — если на сервере остался и прежний Caddy, это тоже верно: очистка его сохранит) и по строке на пакет; числа — в «Итоги». Строка `::warning::the old images were not cleaned` — вопрос владельцу (раздел 7 карты: роль Admin репозиторию в настройках пакетов), реестр до тех пор не чистится.

- [ ] **Step 5: Через сутки**

Run: тот же цикл `docker inspect` шага 2 и `sudo -u deploy docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.MemPerc}}'`, затем (схема очередей — `pgboss`, `PGBOSS_SCHEMA` в `apps/api/src/queue/pgboss-sql.ts`):

```bash
cd /opt/amin
sudo -u deploy docker compose --profile whatsapp logs --since 24h waha 2>&1 | grep -ciE 'EROFS|read-only file system|EACCES|operation not permitted' || true
sudo -u deploy docker compose exec -T db psql -U amin -d amin -Atc "select state, count(*) from pgboss.job where name = 'media.fetch' and created_on > now() - interval '24 hours' group by state order by state"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -Atc "select state, count(*) from pgboss.job where name = 'media.fetch' and created_on between now() - interval '48 hours' and now() - interval '24 hours' group by state order by state"
```

Expected: `restarts=0 oom=false` у всех пяти; пиковые числа — в «Итоги» (переносы части 6 — каждый день первой недели); отказов записи WAHA — `0`; у `media.fetch` за сутки нет `failed` (или их не больше, чем в той же строке за предыдущие сутки — вторая команда). Первое фото или голосовое от клиента после выкладки — открыть в админке; при отказах записи — откат шага 3.
