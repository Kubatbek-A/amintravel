# Этап 1, часть 4. Очередь задач и worker — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Очередь задач pg-boss в той же базе: схема и очереди ставятся шагом миграции, web ставит задачи в одной транзакции с данными, worker выполняет их с повторами и очередью необработанных, останавливается, дождавшись текущей задачи, по расписанию чистит старые попытки входа и мёртвые сессии и пишет признак жизни для проверки состояния контейнера.

**Architecture:** pg-boss 12 работает на пуле соединений приложения через адаптер `{ executeSql }` — своих соединений не открывает, схему и очереди не создаёт. Схему `pgboss` ставит custom-миграция `0003_pgboss.sql` (вывод `getConstructionPlans('pgboss')` без собственной обёртки `BEGIN … COMMIT` — её создаёт `pgbossInstallSql()`), очереди из реестра `apps/api/src/queue/queues.ts` создаёт и обновляет шаг миграции `dist/migrate.js` (`ensureQueuesAt`). `QueueModule` даёт обеим ролям один экземпляр pg-boss и `QueueService.enqueue(очередь, данные, { tx })`; в web pg-boss не стартует (постановка задачи — обычный запрос к базе), в worker стартует с обслуживанием и расписаниями и останавливается до закрытия пула (`graceful`, до 15 с). `JobRunner` регистрирует обработчики (`jobHandler(очередь, async (job) => …)`) и расписания (`APP_SCHEDULES`); исключение из обработчика — неудачная попытка, после `retryLimit` повторов задача копируется в очередь `dead-letter`. `CleanupService` — первая задача: раз в 15 минут удаляет попытки входа старше окна и сессии истёкшие, старше 90 дней или деактивированных менеджеров. `HeartbeatService` при заданном `WORKER_HEARTBEAT_FILE` перезаписывает файл текущим временем на каждом такте.

**Tech Stack:** то же, что в частях 1–3, плюс pg-boss 12.36.0 (приносит `@opentelemetry/api`, `cron-parser`, `rrule-temporal`, `serialize-error`).

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 3 (устройство: web ставит задачи, worker выполняет), 10 (задачи очереди, идемпотентность), 11 (сбои: задача остаётся в очереди при перезапуске), 13, 14. Общий план этапа: `docs/superpowers/plans/2026-10-06-stage-1/README.md` — раздел 3 (pg-boss в той же базе; схема очереди ставится шагом миграции), раздел 5 «Часть 4», «Учесть из части 1» (очередь останавливается раньше пула; таймер признака жизни сам ошибок не ловит) и «Учесть из части 3» (очистка удаляет попытки старше 15 минут и сессии истёкшие, старше 90 дней, деактивированных менеджеров).

**Откуда взят код плана.** Как и в частях 1–3: весь код собран в черновой копии репозитория задача за задачей; после каждой задачи `pnpm check` завершался с кодом 0, «красные» запуски давали именно те сообщения, что указаны в шагах; текст файлов вставлен скриптом. Поведение pg-boss (детерминированный вывод планов схемы и его обёртка `BEGIN … COMMIT`, идемпотентность `createQueue`/`schedule`, постановка в чужой транзакции с откатом, повторы в `dead-letter`, `stop({ graceful })` с таймаутом короче задачи) проверено отдельными пробными скриптами на свежей базе до написания кода. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите.

**Решения части 4** (спецификация их не задаёт; выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Повторы по умолчанию | 3 повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с); задача дольше 300 с отзывается и повторяется | `QUEUE_DEFAULTS` в `queues.ts` |
| Необработанные задачи | одна очередь `dead-letter` на все; задачи хранятся там год (`retentionSeconds`, по умолчанию было бы 14 дней), не повторяются | `DEAD_LETTER_RETENTION_SECONDS`, `APP_QUEUES` |
| Опрос очереди | каждые 2 с (`QUEUE_POLL_SECONDS`), один обработчик на очередь на процесс (`localConcurrency: 1`); LISTEN/NOTIFY не используется (потребовал бы соединения вне пула) | `pg-boss.ts`, `job-runner.ts` |
| Остановка worker | `stop({ graceful: true, timeout: 15 000 })`: ждёт текущую задачу до 15 с, потом она возвращается в очередь; `stop_grace_period` контейнера — 20 с (часть 7) | `QUEUE_STOP_TIMEOUT_MS` в `queue.module.ts` |
| Web и pg-boss | web не стартует pg-boss (только `send`): стартует без базы, как обещала часть 2; версию схемы проверяют worker и шаг миграции | `QueueLifecycle` |
| Расписание очистки | `*/15 * * * *` UTC; сессии и попытки — одним проходом двумя запросами | `CLEANUP_CRON`, `CleanupService` |
| Признак жизни | файл `WORKER_HEARTBEAT_FILE` (не задан — не пишется) с ISO-временем при старте и на каждом такте; проверка смотрит на время изменения файла; ошибка записи — одна строка warn | `HeartbeatService` |
| Сбой старта worker | база недоступна или схема pg-boss другой версии — одна JSON-строка `worker failed to start` и код выхода 1 | `apps/api/src/worker.ts` |
| Тесты и очереди | тестовая база прогона получает очереди реестра тем же шагом (`ensureQueuesAt` в `globalSetup`); тестовые файлы создают свои очереди `test.*` сами | `global-setup.ts` |

**Сколько тестов проходит после каждой задачи** (строка `Tests` в выводе `pnpm test`):

| После задачи | Tests | Test Files |
| --- | --- | --- |
| 1 | 315 passed | 29 passed |
| 2 | 322 passed | 30 passed |
| 3 | 328 passed | 31 passed |
| 4 | 331 passed | 32 passed |
| 5 | 331 passed | 32 passed |

**Часть готова, когда** все пять задач закоммичены, `pnpm check` из корня завершается с кодом 0, и собранный worker на свежей базе проходит сценарий шага 3 задачи 5: миграции применены (четыре) и очереди созданы (две), worker стартует с обработчиком `cleanup.run` и расписанием, пишет файл признака жизни, выполняет поставленную задачу очистки, по SIGTERM останавливает очередь раньше пула и выходит с кодом 0 без строк уровня error.

## Global Constraints

Правила частей 1–3 (разделы Global Constraints их планов) действуют полностью. К ним добавляются:

1. **Схема pg-boss — только миграцией, и миграция транзакционна.** `migrate: false`, `createSchema: false` у каждого экземпляра; схема `pgboss` ставится файлом `apps/api/drizzle/0003_pgboss.sql`, который создаёт `pgbossInstallSql()` (`apps/api/src/queue/pgboss-sql.ts`): вывод `getConstructionPlans('pgboss')` без собственных `BEGIN`/`SET LOCAL`/`COMMIT` — drizzle применяет все миграции и строки журнала одной транзакцией, а вложенный `COMMIT` завершил бы её на середине. Файл не правится руками; тест сверяет его с генератором. Будущая миграция обновления pg-boss (`getMigrationPlans()`) — новая custom-миграция, пропущенная через ту же `withoutTransaction()`. Обновление pg-boss = новая custom-миграция с `getMigrationPlans()` и новое `PGBOSS_SCHEMA_VERSION`.
2. **Очереди — только из реестра** `APP_QUEUES` (`defineQueue<Данные>(имя, параметры)`); создаёт и доводит до параметров реестра шаг миграции (`ensureQueuesAt`, `createQueue` + `updateQueue`). Код приложения очередей не создаёт; тесты создают свои `test.*` очереди сами.
3. **pg-boss без своих соединений.** Экземпляр приложения работает на пуле `DATABASE_POOL` через адаптер `{ executeSql }`; единственное исключение — короткоживущий экземпляр шага миграции (`ensureQueuesAt`, одно соединение, `application_name = 'amin-migrate'`), как у самого мигратора.
4. **Постановка задач — только через `QueueService.enqueue`**; задача, которая должна появиться вместе с данными, ставится с `{ tx }` внутри `withTransaction`. Web не стартует pg-boss и ничего не выполняет.
5. **Выполнение — только в worker** через `jobHandler` в `appJobHandlers`; обработчик получает одну задачу, исключение — неудачная попытка. В журнал пишутся очередь, `jobId`, номер попытки и длительность — данные задачи никогда. Последняя неудачная попытка — уровнем error, остальные — warn.
6. **Порядок остановки:** `QueueModule` зависит от `DATABASE_POOL`, поэтому его `onApplicationShutdown` (`stop({ graceful: true, timeout: 15 000, close: false })`) идёт раньше закрытия пула; пул закрывает только `DatabaseLifecycle`.
7. **Расписания — только из `APP_SCHEDULES`** (cron, UTC); пишет их worker при старте (`boss.schedule` — upsert).
8. **Изменение мигратора части 2:** `runMigrations` получает необязательный `migrationsFolder` — только для теста атомарности.
9. **Новая зависимость** только одна: `pg-boss` 12.36.0 (точная версия). В `apps/api/vitest.config.ts` из условий разрешения убирается `module`: с ним `@opentelemetry/api` разрешается в ESM-сборку без расширений, которую Node не загружает.
10. **Переменная `WORKER_HEARTBEAT_FILE`** необязательна; пустая строка — ошибка настройки. Файл пишется только в worker.

## Review Focus

1. **Откат транзакции убирает и данные, и задачу.** `enqueue(…, { tx })` внутри `withTransaction`, которая бросает исключение, не оставляет ни строки, ни задачи; при фиксации появляются обе. Тест: Task 2, `queue.int-spec.ts` (`puts the job in the same transaction…`, `commits the job together with the data`).
2. **Упавшая задача повторяется и после повторов попадает в `dead-letter`.** Каждая попытка — строка `job failed` с `err`, последняя — уровнем error; исходная задача в состоянии `failed`, копия в `dead-letter` с `sourceId`. Тест: Task 3, `worker-queue.int-spec.ts` (`retries a failing job and then moves it to the dead-letter queue`).
3. **Остановка во время задачи.** `app.close()` ждёт текущую задачу (1,5 с), `queue stopped` идёт раньше `database pool closed`. Тест: Task 3 (`stops the queue after the running job and before the pool closes`); шаг 3 задачи 5 на собранном worker.
4. **База недоступна при старте web.** Web стартует и отвечает на `GET /api/health` (pg-boss в web не стартует). Тест: часть 2, `readiness-outage.int-spec.ts` (не меняется) — Task 2 должен оставить его зелёным.
5. **Сбой миграции после схемы pg-boss.** Миграция, упавшая в том же запуске после `0003`, откатывает всё: ни схемы `pgboss`, ни таблиц, ни строк журнала. Тест: Task 1, `migrate.int-spec.ts` (`applies every migration in one transaction…`) и `pgboss-sql.spec.ts`.
6. **Очистка удаляет только лишнее.** Попытка моложе окна и действующая сессия остаются; истёкшая, старше 90 дней и сессия деактивированного менеджера удаляются. Тест: Task 4, `cleanup.int-spec.ts`.
7. **Данные задачи не попадают в журнал.** Тест: Task 3 (`runs a job and logs its outcome without its data`).

---

### Task 1: Схема pg-boss миграцией и очереди шагом миграции


Зависимость pg-boss, custom-миграция со схемой `pgboss`, реестр очередей, фабрика экземпляра на пуле приложения и создание очередей в шаге миграции.

**Files:**
- Modify: `apps/api/package.json` (весь файл: зависимость `pg-boss`)
- Generated: `pnpm-lock.yaml`
- Modify: `apps/api/vitest.config.ts` (весь файл: условие `module` убрано)
- Create: `apps/api/src/queue/pgboss-sql.ts` (генератор текста миграции)
- Test: `apps/api/src/queue/pgboss-sql.spec.ts`
- Generated: `apps/api/drizzle/0003_pgboss.sql` (файл создаёт `drizzle-kit generate --custom`, содержимое — вывод `pgbossInstallSql()`), `apps/api/drizzle/meta/0003_snapshot.json`, `apps/api/drizzle/meta/_journal.json`
- Create: `apps/api/src/queue/queues.ts`
- Test: `apps/api/src/queue/queues.spec.ts`
- Create: `apps/api/src/queue/pg-boss.ts`
- Modify: `apps/api/src/migrate.ts` (весь файл: создание очередей после миграций)
- Modify: `apps/api/src/db/migrate.ts` (весь файл: необязательный `migrationsFolder`)
- Modify: `apps/api/test/migrate.int-spec.ts` (весь файл: четыре миграции, схема `pgboss`)
- Modify: `apps/api/test/auth-login.int-spec.ts` (весь файл: явный таймаут у теста времени ответа — попутная починка части 3)
- Test: `apps/api/test/queue-schema.int-spec.ts`

**Interfaces:**
- Consumes (часть 2): `runMigrations`, `createStandaloneLogger`, `DATABASE`, `DATABASE_POOL`, `createTestApp()`; (часть 1): `loadConfigOrExit`.
- Produces:
  - `queues.ts`: `DEAD_LETTER_QUEUE = 'dead-letter'`, `DEAD_LETTER_RETENTION_SECONDS` (год), `CLEANUP_QUEUE = 'cleanup.run'`; `QUEUE_DEFAULTS = { retryLimit: 3, retryDelay: 5, retryBackoff: true, expireInSeconds: 300, deadLetter: 'dead-letter' }`; `type QueueSettings = Omit<Queue, 'name'>`; `interface QueueDefinition { name; options }`; `APP_QUEUES` (сначала dead-letter с `retryLimit: 0, retentionSeconds: DEAD_LETTER_RETENTION_SECONDS` — на неё ссылаются остальные; затем `cleanup.run` с параметрами по умолчанию); `queueByName(name)`;
  - `pgboss-sql.ts`: `PGBOSS_SCHEMA = 'pgboss'`, `PGBOSS_SCHEMA_VERSION = 44`; `withoutTransaction(plan)` — убирает обёртку `BEGIN; SET LOCAL …; … COMMIT;` и бросает, если её нет или после неё остался управляющий транзакцией оператор; `pgbossInstallSql()` — заголовок плюс `withoutTransaction(getConstructionPlans('pgboss'))`, точный текст миграции;
  - `apps/api/src/db/migrate.ts`: `RunMigrationsOptions.migrationsFolder?` (по умолчанию `MIGRATIONS_FOLDER`);
  - `pg-boss.ts`: реэкспорт `PGBOSS_SCHEMA`, `PGBOSS_SCHEMA_VERSION`; `QUEUE_POLL_SECONDS = 2`, `type QueueRole = 'web' | 'worker'`; `createBoss({ pool, role })` — экземпляр на пуле приложения (`db: { executeSql }`), `migrate: false`, `createSchema: false`, `supervise`/`schedule`/`registerInstance` только у worker, `instanceName: 'amin-<role>'`; `ensureQueues(boss, queues = APP_QUEUES) → number` — `createQueue`, затем `updateQueue` без `policy` и `partition` (pg-boss не меняет их после создания даже на то же значение); `ensureQueuesAt(connectionString) → number` — экземпляр на одном соединении для шага миграции (`connectionTimeoutMillis` мигратора), создаёт очереди и закрывает соединение и при неудачном старте;
  - `apps/api/src/migrate.ts`: после `migrations applied` — `ensureQueuesAt` и строка `queues ensured` с полем `queues`;
  - `apps/api/vitest.config.ts`: `conditions: ['@amin/source', ...defaultServerConditions.filter((c) => c !== 'module')]`;
  - миграция `0003_pgboss.sql`: схема `pgboss` версии 44 (таблицы `version`, `queue`, `job`, `schedule`, `instance` и другие).

- [ ] **Step 1: Зависимость, разрешение модулей, генератор и миграция со схемой**

Замените содержимое `apps/api/package.json` целиком на:

```json
{
  "name": "@amin/api",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "files": [
    "dist",
    "drizzle"
  ],
  "scripts": {
    "build": "tsc -b tsconfig.build.json --force",
    "dev": "trap 'exit 0' INT; export NODE_ENV=\"${NODE_ENV:-development}\"; tsc -b tsconfig.build.json --force && node --env-file-if-exists=../../.env dist/migrate.js && { tsc -b tsconfig.build.json --watch --preserveWatchOutput & node --env-file-if-exists=../../.env --watch --watch-preserve-output dist/main.js & node --env-file-if-exists=../../.env --watch --watch-preserve-output dist/worker.js & wait; }",
    "db:generate": "drizzle-kit generate",
    "db:check": "drizzle-kit check",
    "migrate": "node dist/migrate.js",
    "migrate:local": "node --env-file-if-exists=../../.env dist/migrate.js",
    "create-admin": "node --env-file-if-exists=../../.env dist/create-admin.js",
    "start": "node dist/main.js",
    "start:worker": "node dist/worker.js",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@amin/contracts": "workspace:*",
    "@fastify/cookie": "11.1.2",
    "@fastify/helmet": "13.1.1",
    "@nestjs/common": "12.1.2",
    "@nestjs/core": "12.1.2",
    "@nestjs/platform-fastify": "12.1.2",
    "drizzle-orm": "0.45.3",
    "fastify": "5.12.5",
    "nestjs-pino": "5.3.1",
    "pg": "8.23.1",
    "pg-boss": "12.36.0",
    "pino": "10.4.0",
    "pino-http": "11.0.0",
    "reflect-metadata": "0.2.2",
    "rxjs": "7.8.2",
    "zod": "catalog:"
  },
  "devDependencies": {
    "@nestjs/testing": "12.1.2",
    "@types/node": "catalog:",
    "@types/pg": "8.23.1",
    "drizzle-kit": "0.31.11",
    "pino-pretty": "13.2.0",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Run: `pnpm install`

Expected: код выхода 0; `pnpm-lock.yaml` изменился (`pg-boss@12.36.0` и его зависимости), предупреждений `Ignored build scripts` нет; известное `WARN 2 deprecated subdependencies` (`@esbuild-kit/*`, от drizzle-kit) — не ошибка.

Замените содержимое `apps/api/vitest.config.ts` целиком на:

```ts
import { defaultServerConditions } from 'vite';
import { defineProject } from 'vitest/config';

export default defineProject({
  // NestJS dependency injection needs legacy decorators and `design:paramtypes` metadata.
  // Set here explicitly, so the test transform does not depend on which tsconfig it finds.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  ssr: {
    // Tests load @amin/contracts from its TypeScript source, so no build is needed first.
    // Tests run in Vite's server environment: the condition has to be set under `ssr`.
    // Without `module`: that condition makes @opentelemetry/api (a dependency of pg-boss) resolve
    // to an ESM build with extensionless imports, which Node cannot load; `node` picks its CJS build.
    resolve: {
      conditions: ['@amin/source', ...defaultServerConditions.filter((c) => c !== 'module')],
    },
  },
  test: {
    name: 'api',
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/**/*.int-spec.ts'],
          // Every file boots a complete application: run the files one at a time.
          fileParallelism: false,
          // Creates the database of this run (needs the development server: `pnpm db:up`).
          globalSetup: ['test/support/global-setup.ts'],
        },
      },
    ],
  },
});
```

Run: `pnpm --filter @amin/api db:generate --custom --name pgboss`

Expected: код выхода 0; `[✓] Your SQL migration file ➜ drizzle/0003_pgboss.sql 🚀`; появились `apps/api/drizzle/0003_pgboss.sql` (с комментарием-заглушкой drizzle-kit), `apps/api/drizzle/meta/0003_snapshot.json`, а в `_journal.json` — четвёртая запись `0003_pgboss`.

Создайте `apps/api/src/queue/pgboss-sql.ts` — генератор текста миграции:

```ts
import { getConstructionPlans } from 'pg-boss';

/** Where pg-boss keeps its tables; installed by migration 0003, never by pg-boss itself. */
export const PGBOSS_SCHEMA = 'pgboss';
/**
 * The schema version migration 0003 installs. pg-boss refuses to start on another version, so
 * upgrading pg-boss means a new custom migration (see `withoutTransaction`) and a new value here.
 */
export const PGBOSS_SCHEMA_VERSION = 44;

const HEADER = [
  "-- Custom migration: the pg-boss schema (version 44) as getConstructionPlans('pgboss') emits it,",
  '-- without its own BEGIN/COMMIT wrapper: drizzle runs every migration inside its own transaction.',
  '-- Generated by pgbossInstallSql() (apps/api/src/queue/pgboss-sql.ts), never edited by hand.',
  '',
].join('\n');

/**
 * pg-boss wraps every plan in `BEGIN … COMMIT` with `SET LOCAL` timeouts. Inside a migration that
 * wrapper is wrong: drizzle applies all pending migrations and their journal rows in ONE
 * transaction, the inner `BEGIN` is ignored, and the inner `COMMIT` ends drizzle's transaction
 * halfway — whatever follows (the journal row, later migrations) would run without a transaction,
 * and a failure there would leave a half-applied schema that no rerun can get past. Strips the
 * wrapper and keeps the rest, including pg-boss's advisory lock. A future upgrade migration from
 * `getMigrationPlans()` goes through the same function.
 */
export function withoutTransaction(plan: string): string {
  const body = plan
    .replace(
      /\n\s*BEGIN;\n\s*SET LOCAL lock_timeout = \d+;\n\s*SET LOCAL idle_in_transaction_session_timeout = \d+;\n/,
      '\n',
    )
    .replace(/\n\s*COMMIT;\s*$/, '\n');
  if (body === plan || /^\s*(BEGIN|COMMIT|ROLLBACK);\s*$/m.test(body)) {
    throw new Error('the pg-boss plan does not have the expected BEGIN … COMMIT wrapper');
  }
  return body;
}

/** The text of migration `0003_pgboss.sql`. */
export function pgbossInstallSql(): string {
  return HEADER + withoutTransaction(getConstructionPlans(PGBOSS_SCHEMA));
}
```

pg-boss оборачивает свой план в `BEGIN … COMMIT`; внутри миграции этот `COMMIT` завершил бы транзакцию, в которой drizzle применяет все миграции и строки журнала, — всё после него шло бы без транзакции, и сбой оставил бы схему наполовину применённой (проверено). Генератор убирает обёртку и отказывается работать, если её вид изменился.

Заполните файл миграции выводом генератора (Node 24 запускает `.ts` сам, без сборки; результат детерминирован):

```bash
./node_modules/node/bin/node --input-type=module -e "import { pgbossInstallSql } from './apps/api/src/queue/pgboss-sql.ts'; process.stdout.write(pgbossInstallSql())" > apps/api/drizzle/0003_pgboss.sql
```

Run: `wc -c apps/api/drizzle/0003_pgboss.sql && grep -cE '^\s*(BEGIN|COMMIT);' apps/api/drizzle/0003_pgboss.sql`

Expected: `19675 apps/api/drizzle/0003_pgboss.sql` и `0`; код выхода всей команды — 1, потому что `grep -c` без совпадений возвращает 1, — так и должно быть (ни одного `BEGIN;`/`COMMIT;` — `BEGIN` без точки с запятой внутри функций plpgsql не в счёт). Первые строки — три строки комментария, затем `SELECT pg_advisory_xact_lock(…)` и `CREATE SCHEMA IF NOT EXISTS pgboss;`. Полное содержимое файла (сверьте глазами начало и конец; отличие в размере — расхождение плана с реальностью):

```sql
-- Custom migration: the pg-boss schema (version 44) as getConstructionPlans('pgboss') emits it,
-- without its own BEGIN/COMMIT wrapper: drizzle runs every migration inside its own transaction.
-- Generated by pgbossInstallSql() (apps/api/src/queue/pgboss-sql.ts), never edited by hand.

    SELECT pg_advisory_xact_lock(('x' || encode(sha224((current_database() || '.pgboss.pgboss')::bytea), 'hex'))::bit(64)::bigint);
CREATE SCHEMA IF NOT EXISTS pgboss;

    CREATE TYPE pgboss.job_state AS ENUM (
      'created',
      'retry',
      'active',
      'completed',
      'cancelled',
      'failed'
    )
  ;

    CREATE FUNCTION pgboss.job_now()
    RETURNS timestamp with time zone AS
    $$
      SELECT pg_catalog.now();
    $$
    LANGUAGE sql STABLE;
  ;

    CREATE TABLE pgboss.version (
      version int primary key,
      cron_on timestamp with time zone,
      bam_on timestamp with time zone,
      flow_on timestamp with time zone,
      reindex_on timestamp with time zone,
      monitor_backoff_on timestamp with time zone
    )
  ;

    CREATE TABLE pgboss.queue (
      name text NOT NULL,
      policy text NOT NULL,
      retry_limit int NOT NULL,
      retry_delay int NOT NULL,
      retry_backoff bool NOT NULL,
      retry_delay_max int,
      expire_seconds int NOT NULL,
      retention_seconds int NOT NULL,
      deletion_seconds int NOT NULL,
      dead_letter text REFERENCES pgboss.queue (name) CHECK (dead_letter IS DISTINCT FROM name),
      partition bool NOT NULL,
      table_name text NOT NULL,
      deferred_count int NOT NULL default 0,
      blocked_count int NOT NULL default 0,
      queued_count int NOT NULL default 0,
      ready_count int NOT NULL default 0,
      warning_queued int NOT NULL default 0,
      active_count int NOT NULL default 0,
      failed_count int NOT NULL default 0,
      total_count int NOT NULL default 0,
      created_delta int NOT NULL default 0,
      completed_delta int NOT NULL default 0,
      failed_delta int NOT NULL default 0,
      delta_on timestamp with time zone,
      delta_seconds int,
      wait_bins int[],
      run_bins int[],
      ready_oldest_seconds int,
      ready_history int[] NOT NULL default '{}',
      heartbeat_seconds int,
      notify bool NOT NULL DEFAULT false,
      singletons_active text[],
      monitor_claim_on timestamp with time zone,
      monitor_on timestamp with time zone,
      maintain_on timestamp with time zone,
      created_on timestamp with time zone not null default now(),
      updated_on timestamp with time zone not null default now(),
      PRIMARY KEY (name)
    )
  ;

    CREATE TABLE pgboss.schedule (
      name text REFERENCES pgboss.queue ON DELETE CASCADE,
      key text not null DEFAULT '',
      kind text not null DEFAULT 'cron' CHECK (kind IN ('cron', 'rrule')),
      cron text not null,
      timezone text DEFAULT 'UTC',
      data jsonb,
      options jsonb,
      created_on timestamp with time zone not null default now(),
      updated_on timestamp with time zone not null default now(),
      last_job_id uuid,
      PRIMARY KEY (name, key)
    )
  ;

    CREATE TABLE pgboss.subscription (
      event text not null,
      name text not null REFERENCES pgboss.queue ON DELETE CASCADE,
      created_on timestamp with time zone not null default now(),
      updated_on timestamp with time zone not null default now(),
      PRIMARY KEY(event, name)
    )
  ;

    CREATE TABLE pgboss.bam (
      id uuid PRIMARY KEY default gen_random_uuid(),
      name text NOT NULL,
      version int NOT NULL,
      status text NOT NULL DEFAULT 'pending',
      queue text,
      table_name text NOT NULL,
      command text NOT NULL,
      error text,
      created_on timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
      started_on timestamp with time zone,
      completed_on timestamp with time zone
    )
  ;

    CREATE FUNCTION pgboss.job_table_format(command text, table_name text)
    RETURNS text AS
    $$
      SELECT format(
        regexp_replace(
          regexp_replace(command, '\.job\y', '.%1$I', 'g'),
          '\yjob_i(\d+)', '%1$s_i\1', 'g'
        ),
        table_name
      );
    $$
    LANGUAGE sql IMMUTABLE;
  ;

    CREATE FUNCTION pgboss.job_table_run(command text, tbl_name text DEFAULT NULL, queue_name text DEFAULT NULL)
    RETURNS VOID AS
    $$
    DECLARE
      tbl RECORD;
    BEGIN
      IF queue_name IS NOT NULL THEN
        SELECT table_name INTO tbl_name FROM pgboss.queue WHERE name = queue_name;
      END IF;

      IF tbl_name IS NOT NULL THEN
        EXECUTE pgboss.job_table_format(command, tbl_name);
        RETURN;
      END IF;

      EXECUTE pgboss.job_table_format(command, 'job_common');

      FOR tbl IN SELECT table_name FROM pgboss.queue WHERE partition = true
      LOOP
        EXECUTE pgboss.job_table_format(command, tbl.table_name);
      END LOOP;
    END;
    $$
    LANGUAGE plpgsql;
  ;

    CREATE FUNCTION pgboss.job_table_run_async(command_name text, version int, command text, tbl_name text DEFAULT NULL, queue_name text DEFAULT NULL)
    RETURNS VOID AS
    $$
    BEGIN
      IF queue_name IS NOT NULL THEN
        SELECT table_name INTO tbl_name FROM pgboss.queue WHERE name = queue_name;
      END IF;

      IF tbl_name IS NOT NULL THEN
        INSERT INTO pgboss.bam (name, version, status, queue, table_name, command)
        VALUES (
          command_name,
          version,
          'pending',
          queue_name,
          tbl_name,
          pgboss.job_table_format(command, tbl_name)
        );
        RETURN;
      END IF;

      INSERT INTO pgboss.bam (name, version, status, queue, table_name, command)
      SELECT
        command_name,
        version,
        'pending',
        NULL,
        'job_common',
        pgboss.job_table_format(command, 'job_common')
      UNION ALL
      SELECT
        command_name,
        version,
        'pending',
        queue.name,
        queue.table_name,
        pgboss.job_table_format(command, queue.table_name)
      FROM pgboss.queue
      WHERE partition = true;
    END;
    $$
    LANGUAGE plpgsql;
  ;

    CREATE TABLE pgboss.job (
      id uuid not null default gen_random_uuid(),
      name text not null,
      priority integer not null default(0),
      data jsonb,
      state pgboss.job_state not null default 'created',
      retry_limit integer not null default 2,
      retry_count integer not null default 0,
      retry_delay integer not null default 0,
      retry_backoff boolean not null default false,
      retry_delay_max integer,
      expire_seconds int not null default 900,
      deletion_seconds int not null default 604800,
      singleton_key text,
      singleton_on timestamp without time zone,
      group_id text,
      group_tier text,
      start_after timestamp with time zone not null default now(),
      created_on timestamp with time zone not null default now(),
      started_on timestamp with time zone,
      completed_on timestamp with time zone,
      keep_until timestamp with time zone NOT NULL default now() + interval '1209600',
      output jsonb,
      dead_letter text,
      policy text,
      heartbeat_on timestamp with time zone,
      heartbeat_seconds int,
      blocked boolean not null default false,
      blocking boolean not null default false,
      pending_dependencies int not null default 0,
      source_name text,
      source_id uuid,
      source_created_on timestamp with time zone,
      source_retry_count int,
      source_output jsonb,
      source_root_id uuid,
      trace_context jsonb
    ) PARTITION BY LIST (name)
  ;
ALTER TABLE pgboss.job ADD PRIMARY KEY (name, id);

    CREATE TABLE pgboss.job_common (LIKE pgboss.job INCLUDING GENERATED INCLUDING DEFAULTS);

    SELECT pgboss.job_table_run($cmd$ALTER TABLE pgboss.job ADD PRIMARY KEY (name, id)$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$ALTER TABLE pgboss.job ADD CONSTRAINT q_fkey FOREIGN KEY (name) REFERENCES pgboss.queue (name) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$ALTER TABLE pgboss.job ADD CONSTRAINT dlq_fkey FOREIGN KEY (dead_letter) REFERENCES pgboss.queue (name) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE UNIQUE INDEX job_i1 ON pgboss.job (name, COALESCE(singleton_key, '')) WHERE state = 'created' AND policy = 'short'$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE UNIQUE INDEX job_i2 ON pgboss.job (name, COALESCE(singleton_key, '')) WHERE state = 'active' AND policy = 'singleton'$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE UNIQUE INDEX job_i3 ON pgboss.job (name, state, COALESCE(singleton_key, '')) WHERE state <= 'active' AND policy = 'stately'$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE UNIQUE INDEX job_i6 ON pgboss.job (name, COALESCE(singleton_key, '')) WHERE state <= 'active' AND policy = 'exclusive'$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE UNIQUE INDEX job_i8 ON pgboss.job (name, singleton_key) WHERE state IN ('active', 'retry', 'failed') AND policy = 'key_strict_fifo'$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE INDEX job_i10 ON pgboss.job (name, singleton_key, state DESC, created_on, id) INCLUDE (start_after) WHERE state < 'active' AND NOT blocked AND policy = 'key_strict_fifo'$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$ALTER TABLE pgboss.job ADD CONSTRAINT job_key_strict_fifo_singleton_key_check CHECK (NOT (policy = 'key_strict_fifo' AND singleton_key IS NULL))$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE UNIQUE INDEX job_i4 ON pgboss.job (name, singleton_on, COALESCE(singleton_key, '')) WHERE state <> 'cancelled' AND singleton_on IS NOT NULL$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE INDEX job_i11 ON pgboss.job (name, priority DESC, created_on, start_after) WHERE state < 'active' AND NOT blocked$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE INDEX job_i7 ON pgboss.job (name, group_id) WHERE state = 'active' AND group_id IS NOT NULL$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE INDEX job_i9 ON pgboss.job (name, id) WHERE blocking AND state = 'completed'$cmd$, 'job_common');
    SELECT pgboss.job_table_run($cmd$CREATE INDEX job_i12 ON pgboss.job (source_root_id) WHERE source_root_id IS NOT NULL$cmd$, 'job_common');

    ALTER TABLE pgboss.job ATTACH PARTITION pgboss.job_common DEFAULT;
  ;

    CREATE TABLE pgboss.warning (
      id uuid PRIMARY KEY default gen_random_uuid(),
      type text NOT NULL,
      message text NOT NULL,
      data jsonb,
      created_on timestamp with time zone NOT NULL DEFAULT now()
    )
  ;
CREATE INDEX warning_i1 ON pgboss.warning (created_on DESC);

    CREATE TABLE pgboss.queue_stats (
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      name text NOT NULL,
      deferred_count int NOT NULL DEFAULT 0,
      queued_count   int NOT NULL DEFAULT 0,
      ready_count    int NOT NULL DEFAULT 0,
      active_count   int NOT NULL DEFAULT 0,
      failed_count   int NOT NULL DEFAULT 0,
      total_count    int NOT NULL DEFAULT 0,
      created_delta   int,
      completed_delta int,
      failed_delta    int,
      delta_seconds   int,
      delta_on        timestamptz,
      wait_bins       int[],
      run_bins        int[],
      ready_oldest_seconds int,
      captured_on timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id, captured_on)
    ) PARTITION BY RANGE (captured_on)
  ;
CREATE INDEX queue_stats_i1 ON pgboss.queue_stats (name, captured_on DESC) INCLUDE (deferred_count, queued_count, ready_count, active_count, failed_count, total_count);

    DO $$
    DECLARE
      d date;
      i int;
      part_name text;
    BEGIN
      FOR i IN 0..1 LOOP
        d := (pgboss.job_now() AT TIME ZONE 'UTC')::date + i;
        part_name := 'queue_stats_' || to_char(d, 'YYYYMMDD');
        IF NOT EXISTS (
          SELECT 1 FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'pgboss' AND c.relname = part_name
        ) THEN
          EXECUTE format(
            'CREATE TABLE pgboss.%I PARTITION OF pgboss.queue_stats FOR VALUES FROM (%L) TO (%L)',
            part_name,
            to_char(d, 'YYYY-MM-DD') || ' 00:00:00+00',
            to_char(d + 1, 'YYYY-MM-DD') || ' 00:00:00+00'
          );
        END IF;
      END LOOP;
    END;
    $$
  ;

    CREATE TABLE pgboss.job_dependency (
      child_name text NOT NULL,
      child_id uuid NOT NULL,
      parent_name text NOT NULL,
      parent_id uuid NOT NULL,
      PRIMARY KEY (child_name, child_id, parent_name, parent_id)
    )
  ;
CREATE INDEX IF NOT EXISTS job_dep_parent_idx ON pgboss.job_dependency (parent_name, parent_id);

    CREATE TABLE pgboss.instance (
      id uuid PRIMARY KEY,
      name text,
      host text NOT NULL,
      pid int NOT NULL,
      version text NOT NULL,
      node_version text NOT NULL,
      application_name text,
      heartbeat_seconds int NOT NULL,
      supervise bool NOT NULL,
      schedule bool NOT NULL,
      migrate bool NOT NULL,
      persist_queue_stats bool NOT NULL,
      persist_warnings bool NOT NULL,
      pool_max int,
      pool_total int,
      pool_idle int,
      pool_waiting int,
      workers jsonb NOT NULL DEFAULT '[]'::jsonb,
      metrics jsonb,
      config jsonb NOT NULL DEFAULT '{}'::jsonb,
      crash_restarts int NOT NULL DEFAULT 0,
      crash_restarts_since timestamptz,
      started_on timestamptz NOT NULL DEFAULT now(),
      heartbeat_on timestamptz NOT NULL DEFAULT now(),
      stopped_on timestamptz
    )
  ;

    CREATE FUNCTION pgboss.create_queue(queue_name text, options jsonb)
    RETURNS VOID AS
    $$
    DECLARE
      tablename varchar := CASE WHEN options->>'partition' = 'true'
                            THEN 'j' || encode(sha224(queue_name::bytea), 'hex')
                            ELSE 'job_common'
                            END;
      queue_created_on timestamptz;
    BEGIN

      WITH q as (
        INSERT INTO pgboss.queue (
          name,
          policy,
          retry_limit,
          retry_delay,
          retry_backoff,
          retry_delay_max,
          expire_seconds,
          retention_seconds,
          deletion_seconds,
          warning_queued,
          dead_letter,
          partition,
          table_name,
          heartbeat_seconds,
          notify,
          created_on,
          updated_on
        )
        VALUES (
          queue_name,
          options->>'policy',
          COALESCE((options->>'retryLimit')::int, 2),
          COALESCE((options->>'retryDelay')::int, 0),
          COALESCE((options->>'retryBackoff')::bool, false),
          (options->>'retryDelayMax')::int,
          COALESCE((options->>'expireInSeconds')::int, 900),
          COALESCE((options->>'retentionSeconds')::int, 1209600),
          COALESCE((options->>'deleteAfterSeconds')::int, 604800),
          COALESCE((options->>'warningQueueSize')::int, 0),
          options->>'deadLetter',
          COALESCE((options->>'partition')::bool, false),
          tablename,
          (options->>'heartbeatSeconds')::int,
          COALESCE((options->>'notify')::bool, false),
          pgboss.job_now(),
          pgboss.job_now()
        )
        ON CONFLICT DO NOTHING
        RETURNING created_on
      )
      SELECT created_on into queue_created_on from q;

      IF queue_created_on IS NULL OR options->>'partition' IS DISTINCT FROM 'true' THEN
        RETURN;
      END IF;

      EXECUTE format('CREATE TABLE pgboss.%I (LIKE pgboss.job INCLUDING DEFAULTS)', tablename);

      EXECUTE pgboss.job_table_format($cmd$ALTER TABLE pgboss.job ADD PRIMARY KEY (name, id)$cmd$, tablename);
      EXECUTE pgboss.job_table_format($cmd$ALTER TABLE pgboss.job ADD CONSTRAINT q_fkey FOREIGN KEY (name) REFERENCES pgboss.queue (name) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED$cmd$, tablename);
      EXECUTE pgboss.job_table_format($cmd$ALTER TABLE pgboss.job ADD CONSTRAINT dlq_fkey FOREIGN KEY (dead_letter) REFERENCES pgboss.queue (name) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED$cmd$, tablename);

      EXECUTE pgboss.job_table_format($cmd$CREATE INDEX job_i11 ON pgboss.job (name, priority DESC, created_on, start_after) WHERE state < 'active' AND NOT blocked$cmd$, tablename);
      EXECUTE pgboss.job_table_format($cmd$CREATE UNIQUE INDEX job_i4 ON pgboss.job (name, singleton_on, COALESCE(singleton_key, '')) WHERE state <> 'cancelled' AND singleton_on IS NOT NULL$cmd$, tablename);
      EXECUTE pgboss.job_table_format($cmd$CREATE INDEX job_i7 ON pgboss.job (name, group_id) WHERE state = 'active' AND group_id IS NOT NULL$cmd$, tablename);
      EXECUTE pgboss.job_table_format($cmd$CREATE INDEX job_i9 ON pgboss.job (name, id) WHERE blocking AND state = 'completed'$cmd$, tablename);
      EXECUTE pgboss.job_table_format($cmd$CREATE INDEX job_i12 ON pgboss.job (source_root_id) WHERE source_root_id IS NOT NULL$cmd$, tablename);

      IF options->>'policy' = 'short' THEN
        EXECUTE pgboss.job_table_format($cmd$CREATE UNIQUE INDEX job_i1 ON pgboss.job (name, COALESCE(singleton_key, '')) WHERE state = 'created' AND policy = 'short'$cmd$, tablename);
      ELSIF options->>'policy' = 'singleton' THEN
        EXECUTE pgboss.job_table_format($cmd$CREATE UNIQUE INDEX job_i2 ON pgboss.job (name, COALESCE(singleton_key, '')) WHERE state = 'active' AND policy = 'singleton'$cmd$, tablename);
      ELSIF options->>'policy' = 'stately' THEN
        EXECUTE pgboss.job_table_format($cmd$CREATE UNIQUE INDEX job_i3 ON pgboss.job (name, state, COALESCE(singleton_key, '')) WHERE state <= 'active' AND policy = 'stately'$cmd$, tablename);
      ELSIF options->>'policy' = 'exclusive' THEN
        EXECUTE pgboss.job_table_format($cmd$CREATE UNIQUE INDEX job_i6 ON pgboss.job (name, COALESCE(singleton_key, '')) WHERE state <= 'active' AND policy = 'exclusive'$cmd$, tablename);
      ELSIF options->>'policy' = 'key_strict_fifo' THEN
        EXECUTE pgboss.job_table_format($cmd$CREATE UNIQUE INDEX job_i8 ON pgboss.job (name, singleton_key) WHERE state IN ('active', 'retry', 'failed') AND policy = 'key_strict_fifo'$cmd$, tablename);
        EXECUTE pgboss.job_table_format($cmd$CREATE INDEX job_i10 ON pgboss.job (name, singleton_key, state DESC, created_on, id) INCLUDE (start_after) WHERE state < 'active' AND NOT blocked AND policy = 'key_strict_fifo'$cmd$, tablename);
        EXECUTE pgboss.job_table_format($cmd$ALTER TABLE pgboss.job ADD CONSTRAINT job_key_strict_fifo_singleton_key_check CHECK (NOT (policy = 'key_strict_fifo' AND singleton_key IS NULL))$cmd$, tablename);
      END IF;

      EXECUTE format('ALTER TABLE pgboss.%I ADD CONSTRAINT cjc CHECK (name=%L)', tablename, queue_name);
      EXECUTE format('ALTER TABLE pgboss.job ATTACH PARTITION pgboss.%I FOR VALUES IN (%L)', tablename, queue_name);
    END;
    $$
    LANGUAGE plpgsql;
  ;

    CREATE FUNCTION pgboss.delete_queue(queue_name text)
    RETURNS VOID AS
    $$
    DECLARE
      v_table varchar;
      v_partition bool;
    BEGIN
      
      SELECT table_name, partition
      FROM pgboss.queue
      WHERE name = queue_name
      INTO v_table, v_partition;

      IF v_partition THEN
        EXECUTE format('DROP TABLE IF EXISTS pgboss.%I', v_table);
      ELSE
        EXECUTE format('DELETE FROM pgboss.%I WHERE name = %L', v_table, queue_name);
      END IF;
    
      DELETE FROM pgboss.queue WHERE name = queue_name;
    END;
    $$
    LANGUAGE plpgsql;
  ;
INSERT INTO pgboss.version(version) VALUES ('44');
```

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/src/queue/pgboss-sql.spec.ts`:

```ts
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { pgbossInstallSql, withoutTransaction } from './pgboss-sql.js';

const MIGRATION = new URL('../../drizzle/0003_pgboss.sql', import.meta.url);

describe('pg-boss schema migration', () => {
  it('is exactly what the generator produces: nobody edited it by hand', async () => {
    expect(await readFile(MIGRATION, 'utf8')).toBe(pgbossInstallSql());
  });

  it('has no transaction control of its own: drizzle owns the transaction', () => {
    const sqlText = pgbossInstallSql();

    // plpgsql function bodies contain `BEGIN` without a semicolon; a statement has one.
    expect(sqlText).not.toMatch(/^\s*(BEGIN|COMMIT|ROLLBACK);\s*$/m);
    expect(sqlText).not.toMatch(/SET LOCAL/);
    expect(sqlText).toContain('CREATE SCHEMA IF NOT EXISTS pgboss;');
    expect(sqlText).toContain('pg_advisory_xact_lock');
  });

  it('refuses a plan whose shape it does not recognise, instead of passing it through', () => {
    expect(() => withoutTransaction('CREATE SCHEMA x;')).toThrow(/expected BEGIN/);
  });
});
```

Создайте `apps/api/src/queue/queues.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  APP_QUEUES,
  CLEANUP_QUEUE,
  DEAD_LETTER_QUEUE,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

describe('queue registry', () => {
  it('names every queue once and routes failures to the dead-letter queue', () => {
    const names = APP_QUEUES.map((queue) => queue.name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain(DEAD_LETTER_QUEUE);
    expect(names).toContain(CLEANUP_QUEUE);
    for (const queue of APP_QUEUES) {
      if (queue.name === DEAD_LETTER_QUEUE) expect(queue.options.deadLetter).toBeUndefined();
      else expect(queue.options.deadLetter).toBe(DEAD_LETTER_QUEUE);
    }
  });

  it('retries a few times with growing delays and lets a stuck job expire', () => {
    expect(QUEUE_DEFAULTS).toEqual({
      retryLimit: 3,
      retryDelay: 5,
      retryBackoff: true,
      expireInSeconds: 300,
      deadLetter: DEAD_LETTER_QUEUE,
    });
  });

  it('finds a queue by name', () => {
    expect(queueByName(CLEANUP_QUEUE)?.name).toBe(CLEANUP_QUEUE);
    expect(queueByName('no.such.queue')).toBeUndefined();
  });
});
```

Создайте `apps/api/test/queue-schema.int-spec.ts`:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import {
  createBoss,
  ensureQueues,
  PGBOSS_SCHEMA,
  PGBOSS_SCHEMA_VERSION,
} from '../src/queue/pg-boss.js';
import {
  APP_QUEUES,
  CLEANUP_QUEUE,
  DEAD_LETTER_QUEUE,
  DEAD_LETTER_RETENTION_SECONDS,
  QUEUE_DEFAULTS,
} from '../src/queue/queues.js';
import { createTestApp } from './support/create-test-app.js';

describe('queue storage', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let pool: pg.Pool;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    pool = app.get<pg.Pool>(DATABASE_POOL);
  });

  afterAll(async () => {
    await app.close();
  });

  it('is installed by the migrations, at the version this pg-boss expects', async () => {
    const version = await db.execute<{ version: number }>(
      sql`SELECT version FROM ${sql.identifier(PGBOSS_SCHEMA)}.version`,
    );

    expect(version.rows[0]?.version).toBe(PGBOSS_SCHEMA_VERSION);
  });

  it('starts a boss over the application pool without migrating', async () => {
    const boss = createBoss({ pool, role: 'web' });

    await boss.start();
    try {
      await expect(boss.isInstalled()).resolves.toBe(true);
      await expect(boss.schemaVersion()).resolves.toBe(PGBOSS_SCHEMA_VERSION);
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('creates every queue of the registry with its options, and again without changing them', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      await ensureQueues(boss);
      await ensureQueues(boss);

      // Other test files create queues of their own in the shared run database: the registry's
      // queues must all be there, whatever else is.
      const queues = await boss.getQueues();
      const names = queues.map((queue) => queue.name);
      for (const queue of APP_QUEUES) expect(names).toContain(queue.name);
      const cleanup = queues.find((queue) => queue.name === CLEANUP_QUEUE);
      expect(cleanup).toMatchObject({
        retryLimit: QUEUE_DEFAULTS.retryLimit,
        retryDelay: QUEUE_DEFAULTS.retryDelay,
        retryBackoff: QUEUE_DEFAULTS.retryBackoff,
        expireInSeconds: QUEUE_DEFAULTS.expireInSeconds,
        deadLetter: QUEUE_DEFAULTS.deadLetter,
      });
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('brings an existing queue up to the registry options', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      await boss.updateQueue(CLEANUP_QUEUE, { retryLimit: 9 });

      await ensureQueues(boss);

      const cleanup = await boss.getQueue(CLEANUP_QUEUE);
      expect(cleanup?.retryLimit).toBe(QUEUE_DEFAULTS.retryLimit);
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('keeps failed jobs in the dead-letter queue for a year, not the default two weeks', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      const deadLetter = await boss.getQueue(DEAD_LETTER_QUEUE);
      expect(deadLetter).toMatchObject({
        retryLimit: 0,
        retentionSeconds: DEAD_LETTER_RETENTION_SECONDS,
      });
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('ensures a queue with a creation-only policy again without failing', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      const singleton = { name: 'test.singleton', options: { policy: 'singleton' as const } };

      await ensureQueues(boss, [singleton]);
      await ensureQueues(boss, [singleton]);

      expect((await boss.getQueue('test.singleton'))?.policy).toBe('singleton');
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('opens no connection of its own: pg-boss works through the application pool', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    await boss.stop({ graceful: true, close: false });

    // pg-boss names the connections of a pool it creates itself `pgboss…`; there must be none.
    const own = await pool.query<{ count: string }>(
      "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND application_name LIKE 'pgboss%'",
    );
    expect(own.rows[0]!.count).toBe('0');
  });
});
```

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

    expect(result).toEqual({ applied: 4 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'login_attempts',
      'manager_sessions',
      'managers',
    ]);
    const triggers = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname = 'managers_set_updated_at'",
    );
    expect(triggers).toHaveLength(1);
    expect(await appliedRows(url)).toEqual([{ count: '4' }]);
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
    expect(await appliedRows(url)).toEqual([{ count: '4' }]);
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
    expect(results).toEqual([{ applied: 4 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '4' }]);
  });
});
```

Тест блокировки теперь удаляет и схему `pgboss` (`DROP SCHEMA pgboss CASCADE`), чтобы повторный прогон миграций с `0001` не упёрся в уже существующую схему `0003`. Новый тест атомарности копирует папку миграций во временную, дописывает падающую миграцию после `0003` и проверяет, что откатилось всё: ни строк журнала, ни таблиц, ни схемы `pgboss`.

Попутно — починка хрупкого теста части 3: тест одинакового времени ответа делает шестнадцать входов по четверти секунды и на загруженной машине не укладывался в пять секунд по умолчанию (один раз упал при проверке этого плана из чистой копии).

Замените содержимое `apps/api/test/auth-login.int-spec.ts` целиком на:

```ts
import { randomBytes } from 'node:crypto';
import { ApiErrorSchema, AuthErrorCode, LoginResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LOGIN_WINDOW_MS,
  MAX_FAILURES_PER_EMAIL,
  MAX_FAILURES_PER_IP,
} from '../src/auth/login-attempts.service.js';
import { SESSION_COOKIE } from '../src/auth/session-cookie.js';
import { SESSION_IDLE_MS } from '../src/auth/sessions.service.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { loginAttempts, managerSessions } from '../src/db/schema.js';
import { createTestManager, signIn, TEST_PASSWORD } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

/**
 * Addresses never repeat within the file, so the per-address limit does not leak between tests.
 * This file's addresses live in 203.0.113.0/24; every test file uses its own block, because the
 * files share one database per run.
 */
let lastAddress = 0;
const freshAddress = (): string => `203.0.113.${(lastAddress += 1)}`;

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
};

describe('sign-in and sign-out', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;

  const login = (
    body: Record<string, unknown> | string,
    options: { remoteAddress?: string; headers?: Record<string, string> } = {},
  ) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: body,
      remoteAddress: options.remoteAddress ?? freshAddress(),
      headers: options.headers ?? {},
    });

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: log.destination });
    db = app.get<Db>(DATABASE);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/auth/login', () => {
    it('opens a session: the cookie carries the token, the body describes the manager', async () => {
      const { manager } = await createTestManager(app, { role: 'admin' });
      const address = freshAddress();

      const res = await login(
        { email: manager.email, password: TEST_PASSWORD },
        { remoteAddress: address, headers: { 'user-agent': 'vitest/1.0' } },
      );

      expect(res.statusCode).toBe(200);
      expect(LoginResponseSchema.parse(res.json())).toEqual({
        manager: {
          id: manager.id,
          email: manager.email,
          name: manager.name,
          role: 'admin',
          mustChangePassword: false,
        },
      });
      const cookie = String(res.headers['set-cookie']);
      const token = cookie.slice(`${SESSION_COOKIE}=`.length, cookie.indexOf(';'));
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(cookie).toContain(`Max-Age=${SESSION_IDLE_MS / 1000}`);
      for (const attribute of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax']) {
        expect(cookie).toContain(attribute);
      }

      const me = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: `${SESSION_COOKIE}=${token}` },
      });
      expect(me.statusCode).toBe(200);

      const [session] = await db
        .select()
        .from(managerSessions)
        .where(eq(managerSessions.managerId, manager.id));
      expect(session).toMatchObject({ ip: address, userAgent: 'vitest/1.0' });
      const [attempt] = await db
        .select()
        .from(loginAttempts)
        .where(eq(loginAttempts.email, manager.email.toLowerCase()));
      expect(attempt).toMatchObject({ ip: address, succeeded: true });
      expect(log.entries().find((entry) => entry['msg'] === 'manager signed in')).toMatchObject({
        level: 30,
        managerId: manager.id,
      });
    });

    it('accepts the email in any case', async () => {
      const { manager } = await createTestManager(app);

      const res = await login({ email: manager.email.toUpperCase(), password: TEST_PASSWORD });

      expect(res.statusCode).toBe(200);
    });

    it('answers 401 with one and the same body for a wrong password, an unknown email and a deactivated manager', async () => {
      const { manager } = await createTestManager(app);
      const inactive = await createTestManager(app, { active: false });

      const wrongPassword = await login({ email: manager.email, password: 'not the password' });
      const unknownEmail = await login({ email: 'nobody@example.com', password: TEST_PASSWORD });
      const deactivated = await login({ email: inactive.manager.email, password: TEST_PASSWORD });

      for (const res of [wrongPassword, unknownEmail, deactivated]) {
        expect(res.statusCode).toBe(401);
        expect(ApiErrorSchema.parse(res.json())).toMatchObject({
          statusCode: 401,
          code: AuthErrorCode.invalidCredentials,
          message: 'Invalid email or password',
        });
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      const failures = await db
        .select()
        .from(loginAttempts)
        .where(
          and(
            eq(loginAttempts.email, manager.email.toLowerCase()),
            eq(loginAttempts.succeeded, false),
          ),
        );
      expect(failures).toHaveLength(1);
      expect(log.entries().filter((entry) => entry['msg'] === 'sign-in refused')).toContainEqual(
        expect.objectContaining({ level: 40, reason: 'invalid_credentials' }),
      );
    });

    // Sixteen slow logins (a quarter second each) do not fit the default five-second timeout.
    it(
      'takes the same time for an unknown email as for a wrong password',
      { timeout: 30_000 },
      async () => {
        // Two managers, because of the per-email limit: the first one takes the warm-up failure and
        // four samples (five, the limit, before the lock engages), the second one three samples.
        const first = await createTestManager(app);
        const second = await createTestManager(app);
        const timed = async (body: Record<string, unknown>): Promise<number> => {
          const started = performance.now();
          const res = await login(body);
          expect(res.statusCode).toBe(401);
          return performance.now() - started;
        };
        // Warm-up: the first requests of each kind pay for module loading and connection setup.
        await timed({ email: first.manager.email, password: 'wrong password' });
        await timed({ email: 'ghost-warmup@example.com', password: 'x' });

        const wrongPassword: number[] = [];
        const unknownEmail: number[] = [];
        for (let i = 0; i < 2 * (MAX_FAILURES_PER_EMAIL - 1) - 1; i += 1) {
          const { manager } = i % 2 === 0 ? first : second;
          wrongPassword.push(await timed({ email: manager.email, password: 'wrong password' }));
          unknownEmail.push(await timed({ email: `ghost-${i}@example.com`, password: 'x' }));
        }

        const slower = Math.max(median(wrongPassword), median(unknownEmail));
        const faster = Math.min(median(wrongPassword), median(unknownEmail));
        // Both paths hash: an unknown email is checked against a decoy hash. A real difference
        // would be the whole hashing time (hundreds of milliseconds), not a fraction of it.
        expect(slower - faster).toBeLessThan(slower / 2);
      },
    );

    it.each([
      ['a missing password', { email: 'ana@example.com' }],
      ['an email that is not one', { email: 'ana', password: TEST_PASSWORD }],
      ['a password over the limit', { email: 'ana@example.com', password: 'x'.repeat(129) }],
      ['a JSON body that is not an object', '"ana@example.com"'],
    ])('answers 400 to %s without touching the database', async (_name, body) => {
      const before = await db.select().from(loginAttempts);

      const res = await login(body, { headers: { 'content-type': 'application/json' } });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await db.select().from(loginAttempts)).toHaveLength(before.length);
    });

    it('locks the email after the limit of failures, even for the right password', async () => {
      const { manager } = await createTestManager(app);
      for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i += 1) {
        const res = await login({ email: manager.email, password: 'wrong password' });
        expect(res.statusCode).toBe(401);
      }

      const res = await login({ email: manager.email.toUpperCase(), password: TEST_PASSWORD });

      expect(res.statusCode).toBe(429);
      expect(ApiErrorSchema.parse(res.json())).toMatchObject({
        code: AuthErrorCode.tooManyAttempts,
      });
      expect(res.headers['retry-after']).toBe(String(LOGIN_WINDOW_MS / 1000));
      // A refused attempt is not an attempt: the lock does not feed itself.
      const rows = await db
        .select()
        .from(loginAttempts)
        .where(eq(loginAttempts.email, manager.email.toLowerCase()));
      expect(rows).toHaveLength(MAX_FAILURES_PER_EMAIL);
      expect(log.entries().filter((entry) => entry['msg'] === 'sign-in refused')).toContainEqual(
        expect.objectContaining({ level: 40, reason: 'locked' }),
      );
    });

    it('holds the limit against a burst of concurrent attempts', async () => {
      const { manager } = await createTestManager(app);

      const responses = await Promise.all(
        Array.from({ length: MAX_FAILURES_PER_EMAIL * 2 }, () =>
          login({ email: manager.email, password: 'wrong password' }),
        ),
      );

      const statuses = responses.map((res) => res.statusCode).sort();
      expect(statuses.filter((s) => s === 401)).toHaveLength(MAX_FAILURES_PER_EMAIL);
      expect(statuses.filter((s) => s === 429)).toHaveLength(MAX_FAILURES_PER_EMAIL);
      const rows = await db
        .select()
        .from(loginAttempts)
        .where(eq(loginAttempts.email, manager.email.toLowerCase()));
      expect(rows).toHaveLength(MAX_FAILURES_PER_EMAIL);
    });

    it('locks an address after the limit of failures across any emails', async () => {
      const { manager } = await createTestManager(app);
      const address = freshAddress();
      await db.insert(loginAttempts).values(
        Array.from({ length: MAX_FAILURES_PER_IP }, (_, i) => ({
          email: `victim-${i}@example.com`,
          ip: address,
          succeeded: false,
        })),
      );

      const res = await login(
        { email: manager.email, password: TEST_PASSWORD },
        { remoteAddress: address },
      );

      expect(res.statusCode).toBe(429);
    });

    it('refuses a sign-in posted from another site', async () => {
      const { manager } = await createTestManager(app);

      const res = await login(
        { email: manager.email, password: TEST_PASSWORD },
        { headers: { origin: 'https://evil.example' } },
      );

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: AuthErrorCode.crossSiteRequest });
    });

    it('writes neither the password nor the email to the log', async () => {
      const secret = `pw-${randomBytes(8).toString('hex')}`;
      const { manager } = await createTestManager(app, { password: secret });

      await login({ email: manager.email, password: secret });
      await login({ email: manager.email, password: 'wrong password' });

      expect(log.text()).not.toContain(secret);
      expect(log.text()).not.toContain('wrong password');
      expect(log.text()).not.toContain(manager.email);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('ends the session and clears the cookie', async () => {
      const signedIn = await signIn(app);

      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: { cookie: signedIn.cookie },
      });

      expect(res.statusCode).toBe(204);
      expect(String(res.headers['set-cookie'])).toMatch(
        new RegExp(`^${SESSION_COOKIE}=; Max-Age=0;`),
      );
      const me = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: signedIn.cookie },
      });
      expect(me.statusCode).toBe(401);
    });

    it('is open to a manager who still has to change the password', async () => {
      const signedIn = await signIn(app, { mustChangePassword: true });

      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: { cookie: signedIn.cookie },
      });

      expect(res.statusCode).toBe(204);
    });

    it('answers 401 without a session', async () => {
      const res = await app.inject({ method: 'POST', url: '/api/auth/logout' });

      expect(res.statusCode).toBe(401);
    });
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Два файла не загружаются: `queues.spec.ts` (`Cannot find module './queues.js'`) и `queue-schema.int-spec.ts` (`Cannot find module '../src/queue/pg-boss.js'`); в `migrate.int-spec.ts` падает `applies every migration in one transaction…` (`AssertionError: expected undefined to be '22012'` — мигратор ещё не знает `migrationsFolder` и применяет настоящую папку без падающей миграции); `pgboss-sql.spec.ts` уже проходит. Строки `Test Files  3 failed | 26 passed (29)` и `Tests  1 failed | 304 passed (305)`.

- [ ] **Step 4: Написать реализацию**

Создайте `apps/api/src/queue/queues.ts`:

```ts
import type { Queue } from 'pg-boss';

/** Options of a queue as `createQueue`/`updateQueue` take them: everything but the name. */
export type QueueSettings = Omit<Queue, 'name'>;

/**
 * A job that fails after all its retries is copied here, with the name of the queue it came from
 * (`sourceName`) and the error (`sourceOutput`). The admin panel shows this queue (part 6) and a
 * fixed job can be sent back with `redrive`.
 */
export const DEAD_LETTER_QUEUE = 'dead-letter';
/**
 * How long a job stays in the dead-letter queue. Nothing ever works that queue, so its jobs stay
 * `created` and pg-boss deletes them once `retentionSeconds` has passed (default 14 days, too
 * short to notice a failure over a holiday). `deleteAfterSeconds` applies to completed jobs only.
 */
export const DEAD_LETTER_RETENTION_SECONDS = 365 * 24 * 60 * 60;
/** Removes expired sessions and old login attempts; scheduled by the worker. */
export const CLEANUP_QUEUE = 'cleanup.run';

/**
 * What every application queue gets unless it says otherwise: three retries with growing,
 * randomised delays (5–10 s, 10–20 s, 20–40 s), a job that runs longer than five minutes is taken
 * back and retried, and whatever still fails lands in the dead-letter queue.
 */
export const QUEUE_DEFAULTS = {
  retryLimit: 3,
  retryDelay: 5,
  retryBackoff: true,
  expireInSeconds: 300,
  deadLetter: DEAD_LETTER_QUEUE,
} as const satisfies QueueSettings;

export interface QueueDefinition {
  name: string;
  options: QueueSettings;
}

/**
 * Every queue the application uses, created by the migration step (`dist/migrate.js`) so that
 * neither role depends on the other having started first. A new queue is added here and nowhere
 * else; the next deployment creates it.
 */
export const APP_QUEUES: readonly QueueDefinition[] = [
  // Failed jobs are kept for inspection, never retried on their own and never dead-lettered again.
  // It comes first: every other queue names it as its dead-letter queue (a foreign key).
  {
    name: DEAD_LETTER_QUEUE,
    options: { retryLimit: 0, retentionSeconds: DEAD_LETTER_RETENTION_SECONDS },
  },
  { name: CLEANUP_QUEUE, options: { ...QUEUE_DEFAULTS } },
];

export function queueByName(name: string): QueueDefinition | undefined {
  return APP_QUEUES.find((queue) => queue.name === name);
}
```

Создайте `apps/api/src/queue/pg-boss.ts`:

```ts
import type pg from 'pg';
import { PgBoss } from 'pg-boss';
import { MIGRATE_CONNECT_TIMEOUT_MS } from '../db/migrate.js';
import { PGBOSS_SCHEMA } from './pgboss-sql.js';
import { APP_QUEUES, type QueueDefinition, type QueueSettings } from './queues.js';

export { PGBOSS_SCHEMA, PGBOSS_SCHEMA_VERSION } from './pgboss-sql.js';
/** Between polls of a queue with no work, in seconds. */
export const QUEUE_POLL_SECONDS = 2;

export type QueueRole = 'web' | 'worker';

export interface BossOptions {
  /** The application pool: pg-boss runs its statements on it and opens no connections of its own. */
  pool: pg.Pool;
  /** web only sends; worker also runs maintenance, schedules and the jobs themselves. */
  role: QueueRole;
}

/**
 * One pg-boss instance per process, on the application pool. Nothing is created or migrated at
 * start: the schema comes from the migrations, the queues from `ensureQueues` in the migrate step.
 */
export function createBoss(options: BossOptions): PgBoss {
  const worker = options.role === 'worker';
  return new PgBoss({
    db: { executeSql: (text, values) => options.pool.query(text, values) },
    schema: PGBOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    supervise: worker,
    schedule: worker,
    // The registry row and its heartbeat belong to a started instance; web never starts one.
    registerInstance: worker,
    instanceName: `amin-${options.role}`,
  });
}

/**
 * Creates every queue of the list and brings an existing one up to its options: `createQueue`
 * alone keeps the options a queue was first created with. `policy` and `partition` are fixed at
 * creation — pg-boss refuses to update them even to the same value — so changing either means a
 * queue under a new name. A queue must come after the dead-letter queue it names (foreign key).
 */
export async function ensureQueues(
  boss: PgBoss,
  queues: readonly QueueDefinition[] = APP_QUEUES,
): Promise<number> {
  for (const queue of queues) {
    await boss.createQueue(queue.name, queue.options);
    const updatable: QueueSettings = { ...queue.options };
    delete updatable.policy;
    delete updatable.partition;
    if (Object.keys(updatable).length > 0) await boss.updateQueue(queue.name, updatable);
  }
  return queues.length;
}

/**
 * The migrate step has no pool: a short-lived pg-boss on one connection creates the queues and
 * leaves. Runs after the SQL migrations, on a database that already has the pg-boss schema.
 */
export async function ensureQueuesAt(connectionString: string): Promise<number> {
  const boss = new PgBoss({
    connectionString,
    application_name: 'amin-migrate',
    max: 1,
    schema: PGBOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    supervise: false,
    schedule: false,
    registerInstance: false,
    connectionTimeoutMillis: MIGRATE_CONNECT_TIMEOUT_MS,
  });
  try {
    await boss.start();
    return await ensureQueues(boss);
  } finally {
    // Also when start() failed (schema missing, server down): close the connection, so the
    // migrate step exits at once instead of after the pool's idle timeout.
    await boss.stop({ graceful: false, close: true }).catch(() => undefined);
  }
}
```

Замените содержимое `apps/api/src/migrate.ts` целиком на:

```ts
import { loadConfigOrExit } from './config/config.js';
import { runMigrations } from './db/migrate.js';
import { createStandaloneLogger } from './logging/logger.js';
import { ensureQueuesAt } from './queue/pg-boss.js';

// Migration entrypoint: `node dist/migrate.js`, run before the new version starts (part 7).
// Applies the SQL migrations, then makes sure every queue of the registry exists with its current
// options. Exit code 0 when the database is up to date afterwards, 1 when a step failed.
const config = loadConfigOrExit();
const logger = createStandaloneLogger(config, 'migrate');
const started = performance.now();
try {
  const { applied } = await runMigrations(config.DATABASE_URL);
  logger.info({ applied, ms: Math.round(performance.now() - started) }, 'migrations applied');
  const queues = await ensureQueuesAt(config.DATABASE_URL);
  logger.info({ queues }, 'queues ensured');
} catch (error) {
  logger.error({ err: error }, 'migrations failed');
  process.exitCode = 1;
}
```

Замените содержимое `apps/api/src/db/migrate.ts` целиком на:

```ts
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

/** `apps/api/drizzle`, next to `src` and `dist` alike. */
export const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, '../../drizzle');
export const MIGRATIONS_SCHEMA = 'drizzle';
export const MIGRATIONS_TABLE = '__drizzle_migrations';

/**
 * Drizzle's migrator takes no lock: it reads the last applied migration, then applies everything
 * newer in one transaction. Two runners started together (two deploys, a deploy and a manual run)
 * would both see "nothing applied" and both run the DDL. A session-level advisory lock, held on a
 * connection of its own for the whole run, makes the second runner wait (for as long as it takes)
 * and then find nothing left to apply.
 */
const LOCK_KEY = `hashtextextended('amin:drizzle-migrations', 0)`;

/** A deploy must not hang on a server that does not answer. */
export const MIGRATE_CONNECT_TIMEOUT_MS = 10_000;
/**
 * Longest a migration statement waits for a table lock held by running queries before it gives
 * up. Set only after the advisory lock is held: that wait must not be limited.
 */
export const MIGRATE_LOCK_TIMEOUT = '10s';

export interface MigrationsResult {
  /** How many migration files this run applied. */
  applied: number;
}

export interface RunMigrationsOptions {
  /** Called once the lock is held, before anything is applied (tests observe the ordering). */
  onLocked?: () => Promise<void> | void;
  /** Overrides MIGRATE_LOCK_TIMEOUT (PostgreSQL duration, e.g. `'200ms'`); tests use a short one. */
  lockTimeout?: string;
  /** Overrides MIGRATIONS_FOLDER; tests run a copy with an extra, failing migration. */
  migrationsFolder?: string;
}

/**
 * Applies the migrations in MIGRATIONS_FOLDER that the database has not seen yet.
 * Safe to run on every deploy and from several processes at once.
 */
export async function runMigrations(
  connectionString: string,
  options: RunMigrationsOptions = {},
): Promise<MigrationsResult> {
  // A dedicated client, not the application pool: the advisory lock is per session, and the
  // pool's statement timeout must not cut a long migration short.
  const client = new pg.Client({
    connectionString,
    application_name: 'amin-migrate',
    connectionTimeoutMillis: MIGRATE_CONNECT_TIMEOUT_MS,
  });
  // A connection lost mid-run fails the pending query; without this listener it would also be
  // an unhandled 'error' event that ends the process without the log line of the entrypoint.
  // The reason (e.g. "terminating connection due to administrator command") is kept as the cause.
  let connectionError: Error | undefined;
  client.on('error', (error) => {
    connectionError ??= error;
  });
  await client.connect();
  try {
    await client.query(`SELECT pg_advisory_lock(${LOCK_KEY})`);
    await client.query('SELECT set_config($1, $2, false)', [
      'lock_timeout',
      options.lockTimeout ?? MIGRATE_LOCK_TIMEOUT,
    ]);
    await options.onLocked?.();
    const before = await countApplied(client);
    await migrate(drizzle({ client }), {
      migrationsFolder: options.migrationsFolder ?? MIGRATIONS_FOLDER,
      migrationsSchema: MIGRATIONS_SCHEMA,
      migrationsTable: MIGRATIONS_TABLE,
    });
    return { applied: (await countApplied(client)) - before };
  } catch (error) {
    // pg may hand the very same Error to the query and to the 'error' event: never self-cause.
    if (
      connectionError !== undefined &&
      error instanceof Error &&
      error !== connectionError &&
      error.cause === undefined
    ) {
      error.cause = connectionError;
    }
    throw error;
  } finally {
    // Ending the session releases its advisory lock; an explicit unlock on a dead connection
    // would only replace the real error with its own.
    await client.end();
  }
}

/** Rows in the migrations table; 0 before the first run, when the table does not exist yet. */
async function countApplied(client: pg.Client): Promise<number> {
  const result = await client.query<{ count: string }>(
    `SELECT count(*) AS count FROM pg_tables WHERE schemaname = $1 AND tablename = $2`,
    [MIGRATIONS_SCHEMA, MIGRATIONS_TABLE],
  );
  if (result.rows[0]?.count === '0') return 0;
  const rows = await client.query<{ count: string }>(
    `SELECT count(*) AS count FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`,
  );
  return Number(rows.rows[0]?.count ?? 0);
}
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  29 passed (29)` и `Tests  315 passed (315)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  315 passed (315)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/vitest.config.ts apps/api/drizzle apps/api/src/queue apps/api/src/migrate.ts apps/api/src/db/migrate.ts apps/api/test
git commit -m "feat(queue): install the pg-boss schema by migration and create the queues in the migrate step"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Постановка задач из web в транзакции с данными


`QueueModule` с одним экземпляром pg-boss на процесс, `QueueService.enqueue` с постановкой в чужой транзакции, типизированные очереди `defineQueue`, тестовая база с очередями реестра.

**Files:**
- Modify: `apps/api/src/queue/queues.ts` (весь файл: `defineQueue`, типизированный `QueueDefinition`)
- Modify: `apps/api/src/queue/queues.spec.ts` (весь файл: тест `defineQueue`)
- Create: `apps/api/src/queue/queue.module.ts`
- Modify: `apps/api/src/web.module.ts` (весь файл: импорт `QueueModule.forRoot('web')`)
- Modify: `apps/api/test/support/global-setup.ts` (весь файл: `ensureQueuesAt` после миграций)
- Test: `apps/api/test/queue.int-spec.ts`

**Interfaces:**
- Consumes (Task 1): `createBoss`, `ensureQueuesAt`, `APP_QUEUES`, `QUEUE_DEFAULTS`; (часть 2): `DATABASE_POOL`, `withTransaction`, `type Tx`; (часть 1): `PinoLogger`.
- Produces:
  - `queues.ts`: `interface QueueDefinition<TData extends object = object> { name; options; readonly data?: TData }` (фантомный тип данных), `defineQueue<TData>(name, options) → QueueDefinition<TData>` (параметры по умолчанию + переданные); `APP_QUEUES` использует `defineQueue` для `cleanup.run`;
  - `queue.module.ts`: токены `QUEUE` (экземпляр `PgBoss`), `QUEUE_ROLE`; `QUEUE_STOP_TIMEOUT_MS = 15_000`; `interface EnqueueOptions extends JobOptions { tx?: Tx }`; класс `QueueService` с `enqueue(queue, data, options?) → Promise<string | null>` (`boss.send(queue.name, data, { …jobOptions, db: fromDrizzle(tx, sql) })` при `tx`; очередь должна существовать — иначе ошибка `Queue … does not exist`); класс `QueueLifecycle`: в роли `worker` — слушатели `error`/`warning` (строки `queue error`/`queue warning`), `boss.start()` и `queue started`; в `onApplicationShutdown` — `stop({ graceful: true, timeout: QUEUE_STOP_TIMEOUT_MS, close: false })` и `queue stopped` с `ms`; в роли `web` — только строка `queue ready`, ни старта, ни остановки; `QueueModule.forRoot(role)` — глобальный модуль, провайдеры `QUEUE` (фабрика от `DATABASE_POOL`), `QueueService`, `QueueLifecycle`, экспорт `QUEUE`, `QueueService`;
  - `web.module.ts`: `QueueModule.forRoot('web')` после `DatabaseModule`;
  - `global-setup.ts`: после `runMigrations` — `ensureQueuesAt(created.url)`: база прогона получает очереди реестра.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/queue/queues.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import {
  APP_QUEUES,
  CLEANUP_QUEUE,
  DEAD_LETTER_QUEUE,
  defineQueue,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

describe('queue registry', () => {
  it('names every queue once and routes failures to the dead-letter queue', () => {
    const names = APP_QUEUES.map((queue) => queue.name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain(DEAD_LETTER_QUEUE);
    expect(names).toContain(CLEANUP_QUEUE);
    for (const queue of APP_QUEUES) {
      if (queue.name === DEAD_LETTER_QUEUE) expect(queue.options.deadLetter).toBeUndefined();
      else expect(queue.options.deadLetter).toBe(DEAD_LETTER_QUEUE);
    }
  });

  it('retries a few times with growing delays and lets a stuck job expire', () => {
    expect(QUEUE_DEFAULTS).toEqual({
      retryLimit: 3,
      retryDelay: 5,
      retryBackoff: true,
      expireInSeconds: 300,
      deadLetter: DEAD_LETTER_QUEUE,
    });
  });

  it('finds a queue by name', () => {
    expect(queueByName(CLEANUP_QUEUE)?.name).toBe(CLEANUP_QUEUE);
    expect(queueByName('no.such.queue')).toBeUndefined();
  });

  it('defines a queue with the defaults unless told otherwise', () => {
    const plain = defineQueue<{ id: string }>('test.plain', {});
    const custom = defineQueue<{ id: string }>('test.custom', { retryLimit: 0 });

    expect(plain.options).toEqual(QUEUE_DEFAULTS);
    expect(custom.options).toEqual({ ...QUEUE_DEFAULTS, retryLimit: 0 });
  });
});
```

Создайте `apps/api/test/queue.int-spec.ts`:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password.js';
import { type Db, withTransaction } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { managers } from '../src/db/schema.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { defineQueue } from '../src/queue/queues.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

/** A queue that exists only in this test: created here, never in the registry. */
const greetings = defineQueue<{ to: string }>('test.greetings', { retryLimit: 0 });

describe('queue in the web role', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let pool: pg.Pool;
  let boss: PgBoss;
  let queue: QueueService;
  let closed = false;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: log.destination });
    db = app.get<Db>(DATABASE);
    pool = app.get<pg.Pool>(DATABASE_POOL);
    boss = app.get<PgBoss>(QUEUE);
    queue = app.get(QueueService);
    await boss.createQueue(greetings.name, greetings.options);
  });

  afterAll(async () => {
    if (!closed) await app.close();
  });

  it('is ready without starting the boss: the web role only sends', async () => {
    const ready = log.entries().filter((entry) => entry['msg'] === 'queue ready');

    expect(ready).toHaveLength(1);
    expect(ready[0]).toMatchObject({ level: 30, context: 'QueueModule', role: 'web' });
    expect(log.entries().some((entry) => entry['msg'] === 'queue started')).toBe(false);
    // No instance registered, no maintenance running: nothing of this process in the registry.
    const instances = await pool.query<{ count: string }>(
      "SELECT count(*) FROM pgboss.instance WHERE name = 'amin-web' AND stopped_on IS NULL",
    );
    expect(instances.rows[0]!.count).toBe('0');
  });

  it('puts a job in the queue with its data', async () => {
    const id = await queue.enqueue(greetings, { to: 'Ana' });

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const [job] = await boss.findJobs<{ to: string }>(greetings.name, { id: id! });
    expect(job).toMatchObject({ name: greetings.name, data: { to: 'Ana' }, state: 'created' });
  });

  it('puts the job in the same transaction as the data: a rollback removes both', async () => {
    const email = `queued-${Date.now()}@example.com`;
    const passwordHash = await hashPassword('irrelevant-password-1');

    const failed = await withTransaction(pool, async (tx) => {
      await tx.insert(managers).values({ email, name: 'Queued', passwordHash, role: 'manager' });
      const id = await queue.enqueue(greetings, { to: email }, { tx });
      expect(id).toBeTruthy();
      throw new Error('rolled back on purpose');
    }).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect((failed as Error).message).toBe('rolled back on purpose');
    expect(await db.select().from(managers).where(eq(managers.email, email))).toHaveLength(0);
    const jobs = await boss.findJobs<{ to: string }>(greetings.name);
    expect(jobs.filter((job) => job.data.to === email)).toHaveLength(0);
  });

  it('commits the job together with the data', async () => {
    const email = `committed-${Date.now()}@example.com`;
    const passwordHash = await hashPassword('irrelevant-password-1');

    await withTransaction(pool, async (tx) => {
      await tx.insert(managers).values({ email, name: 'Committed', passwordHash, role: 'manager' });
      await queue.enqueue(greetings, { to: email }, { tx });
    });

    expect(await db.select().from(managers).where(eq(managers.email, email))).toHaveLength(1);
    const jobs = await boss.findJobs<{ to: string }>(greetings.name);
    expect(jobs.filter((job) => job.data.to === email)).toHaveLength(1);
  });

  it('refuses a job for a queue that does not exist', async () => {
    const ghost = defineQueue<Record<string, never>>('test.ghost', {});

    await expect(queue.enqueue(ghost, {})).rejects.toThrow(/does not exist/);
  });

  it('closes cleanly: nothing to stop in the web role, no error lines', async () => {
    await app.close();
    closed = true;

    const messages = log.entries().map((entry) => entry['msg']);
    expect(messages).not.toContain('queue stopped');
    expect(messages).toContain('database pool closed');
    expect(log.entries().filter((entry) => Number(entry['level']) >= 50)).toEqual([]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. В `queues.spec.ts` падает `defines a queue with the defaults unless told otherwise` (`TypeError: defineQueue is not a function`); `queue.int-spec.ts` не загружается (`Cannot find module '../src/queue/queue.module.js'`). Строки `Test Files  2 failed | 28 passed (30)` и `Tests  1 failed | 315 passed (316)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/queue/queues.ts` целиком на:

```ts
import type { Queue } from 'pg-boss';

/** Options of a queue as `createQueue`/`updateQueue` take them: everything but the name. */
export type QueueSettings = Omit<Queue, 'name'>;

/**
 * A job that fails after all its retries is copied here, with the name of the queue it came from
 * (`sourceName`) and the error (`sourceOutput`). The admin panel shows this queue (part 6) and a
 * fixed job can be sent back with `redrive`.
 */
export const DEAD_LETTER_QUEUE = 'dead-letter';
/**
 * How long a job stays in the dead-letter queue. Nothing ever works that queue, so its jobs stay
 * `created` and pg-boss deletes them once `retentionSeconds` has passed (default 14 days, too
 * short to notice a failure over a holiday). `deleteAfterSeconds` applies to completed jobs only.
 */
export const DEAD_LETTER_RETENTION_SECONDS = 365 * 24 * 60 * 60;
/** Removes expired sessions and old login attempts; scheduled by the worker. */
export const CLEANUP_QUEUE = 'cleanup.run';

/**
 * What every application queue gets unless it says otherwise: three retries with growing,
 * randomised delays (5–10 s, 10–20 s, 20–40 s), a job that runs longer than five minutes is taken
 * back and retried, and whatever still fails lands in the dead-letter queue.
 */
export const QUEUE_DEFAULTS = {
  retryLimit: 3,
  retryDelay: 5,
  retryBackoff: true,
  expireInSeconds: 300,
  deadLetter: DEAD_LETTER_QUEUE,
} as const satisfies QueueSettings;

/**
 * A queue and the shape of its job data. `TData` is never stored at runtime: it is what
 * `QueueService.enqueue` and the worker's handler agree on at compile time.
 */
export interface QueueDefinition<TData extends object = object> {
  name: string;
  options: QueueSettings;
  /** Phantom marker for `TData`; always undefined. */
  readonly data?: TData;
}

/** Declares a queue with the defaults, overridden by whatever `options` names. */
export function defineQueue<TData extends object>(
  name: string,
  options: QueueSettings,
): QueueDefinition<TData> {
  return { name, options: { ...QUEUE_DEFAULTS, ...options } };
}

/**
 * Every queue the application uses, created by the migration step (`dist/migrate.js`) so that
 * neither role depends on the other having started first. A new queue is added here and nowhere
 * else; the next deployment creates it.
 */
export const APP_QUEUES: readonly QueueDefinition[] = [
  // Failed jobs are kept for inspection, never retried on their own and never dead-lettered again.
  // It comes first: every other queue names it as its dead-letter queue (a foreign key).
  {
    name: DEAD_LETTER_QUEUE,
    options: { retryLimit: 0, retentionSeconds: DEAD_LETTER_RETENTION_SECONDS },
  },
  defineQueue<Record<string, never>>(CLEANUP_QUEUE, {}),
];

export function queueByName(name: string): QueueDefinition | undefined {
  return APP_QUEUES.find((queue) => queue.name === name);
}
```

Создайте `apps/api/src/queue/queue.module.ts`:

```ts
import {
  type DynamicModule,
  Global,
  Inject,
  Injectable,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { fromDrizzle, type JobOptions, type PgBoss } from 'pg-boss';
import type { Tx } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { createBoss, type QueueRole } from './pg-boss.js';
import type { QueueDefinition } from './queues.js';

/** The pg-boss instance of this process. Application code goes through `QueueService`. */
export const QUEUE = Symbol('QUEUE');
export const QUEUE_ROLE = Symbol('QUEUE_ROLE');
/**
 * How long shutdown waits for the jobs this process is running. Below the container's stop
 * grace period (20 s, part 7): a job that outlives this is released and retried elsewhere.
 */
export const QUEUE_STOP_TIMEOUT_MS = 15_000;
/** Log context of the queue's own lines; the module class is declared further down. */
const QUEUE_LOG_CONTEXT = 'QueueModule';

export interface EnqueueOptions extends JobOptions {
  /**
   * The transaction the job belongs to: it is committed or rolled back together with whatever
   * else that transaction writes. Without it the job is sent on its own.
   */
  tx?: Tx;
}

/**
 * Puts jobs in queues. Executing them is the worker role's business (`JobRunner`).
 *
 * The first job a process sends to a queue makes pg-boss read that queue's settings on a second
 * pool connection; with `tx` the transaction holds one connection meanwhile. Harmless with the
 * pool limits of this project, but a pool saturated by such transactions would wait for itself.
 */
@Injectable()
export class QueueService {
  constructor(@Inject(QUEUE) private readonly boss: PgBoss) {}

  /**
   * Returns the job id, or null when the queue's policy suppressed the job (a singleton that
   * already exists). Throws when the queue does not exist: queues are created by the migrate
   * step, never on the fly.
   */
  async enqueue<TData extends object>(
    queue: QueueDefinition<TData>,
    data: TData,
    options: EnqueueOptions = {},
  ): Promise<string | null> {
    const { tx, ...jobOptions } = options;
    return this.boss.send(queue.name, data, {
      ...jobOptions,
      ...(tx === undefined ? {} : { db: fromDrizzle(tx, sql) }),
    });
  }
}

/**
 * The worker starts the boss with the application (maintenance, schedules, and later the jobs)
 * and stops it before the pool closes: `QueueModule` depends on `DATABASE_POOL`, so NestJS runs
 * this hook before `DatabaseLifecycle`'s.
 *
 * The web role never starts it: `send` needs only the database, and a started boss would make
 * the web process fail to boot while the database is down — which part 2 promised it never does
 * (the pool connects lazily, readiness answers 503).
 */
@Injectable()
export class QueueLifecycle implements OnApplicationBootstrap, OnApplicationShutdown {
  constructor(
    @Inject(QUEUE) private readonly boss: PgBoss,
    @Inject(QUEUE_ROLE) private readonly role: QueueRole,
    @InjectPinoLogger(QUEUE_LOG_CONTEXT) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.role !== 'worker') {
      this.logger.info({ role: this.role }, 'queue ready');
      return;
    }
    // pg-boss reports failures of its own background work (maintenance, schedules) as events;
    // without a listener an 'error' event ends the process.
    this.boss.on('error', (error) => {
      this.logger.error({ err: error }, 'queue error');
    });
    this.boss.on('warning', (warning) => {
      this.logger.warn({ warning: warning.message }, 'queue warning');
    });
    await this.boss.start();
    this.logger.info({ role: this.role }, 'queue started');
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.role !== 'worker') return;
    const started = performance.now();
    // graceful: lets the jobs in flight finish, up to the timeout. close: false — the pool is
    // the application's, DatabaseLifecycle closes it.
    await this.boss.stop({ graceful: true, timeout: QUEUE_STOP_TIMEOUT_MS, close: false });
    this.logger.info({ ms: Math.round(performance.now() - started) }, 'queue stopped');
  }
}

/** One pg-boss instance per process on the application pool, shared by every module. */
@Global()
@Module({})
export class QueueModule {
  static forRoot(role: QueueRole): DynamicModule {
    return {
      module: QueueModule,
      providers: [
        { provide: QUEUE_ROLE, useValue: role },
        {
          provide: QUEUE,
          inject: [DATABASE_POOL],
          useFactory: (pool: pg.Pool): PgBoss => createBoss({ pool, role }),
        },
        QueueService,
        QueueLifecycle,
      ],
      exports: [QUEUE, QueueService],
    };
  }
}
```

Контекст журнала задан строкой `QUEUE_LOG_CONTEXT`, а не `QueueModule.name`: класс модуля объявлен ниже декоратора, который его использует.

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
import { QueueModule } from './queue/queue.module.js';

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
        DatabaseModule.forRoot('amin-web'),
        QueueModule.forRoot('web'),
        AuthModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

Замените содержимое `apps/api/test/support/global-setup.ts` целиком на:

```ts
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/db/migrate.js';
import { ensureQueuesAt } from '../../src/queue/pg-boss.js';
import { createDatabase, DEFAULT_ADMIN_URL, dropDatabase, dropStaleDatabases } from './db-admin.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** URL of the database created for this test run, with every migration applied. */
    databaseUrl: string;
    /** Maintenance database of the same server, for tests that create databases of their own. */
    adminUrl: string;
  }
}

/** Databases of runs that were killed before their teardown are dropped after this long. */
const STALE_AFTER_MS = 60 * 60 * 1000;

/**
 * Runs once per `vitest` run, before any integration test file: creates a database that only
 * this run uses, migrates it, and drops it afterwards, so runs never see each other's data.
 * Test files receive the URL through `inject('databaseUrl')`.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const adminUrl = process.env.TEST_DATABASE_ADMIN_URL ?? DEFAULT_ADMIN_URL;
  let created: { name: string; url: string } | undefined;
  try {
    for (const prefix of ['amin_test', 'amin_migrate']) {
      await dropStaleDatabases(adminUrl, prefix, STALE_AFTER_MS);
    }
    created = await createDatabase(adminUrl, 'amin_test');
    await runMigrations(created.url);
    // The same step as `dist/migrate.js`: the run database gets the queues of the registry too.
    await ensureQueuesAt(created.url);
  } catch (error) {
    if (created) await dropDatabase(adminUrl, created.name);
    const server = new URL(adminUrl);
    server.password = '';
    throw new Error(
      `cannot prepare the test database at ${server.href} (is it running? pnpm db:up)`,
      {
        cause: error,
      },
    );
  }
  const { name, url } = created;
  project.provide('databaseUrl', url);
  project.provide('adminUrl', adminUrl);
  return async () => {
    await dropDatabase(adminUrl, name);
  };
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  30 passed (30)` и `Tests  322 passed (322)`. `readiness-outage.int-spec.ts` остаётся зелёным: web не стартует pg-boss и поднимается без базы.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  322 passed (322)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/queue apps/api/src/web.module.ts apps/api/test
git commit -m "feat(queue): send jobs from the web role, in the caller's transaction when given one"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Worker выполняет задачи: повторы, dead-letter, остановка, признак жизни


`JobRunner` регистрирует обработчики очередей, журналирует исход без данных; worker стартует pg-boss и останавливает его, дождавшись задачи; `HeartbeatService` пишет файл признака жизни.

**Files:**
- Modify: `apps/api/src/config/config.ts` (весь файл: `WORKER_HEARTBEAT_FILE`)
- Modify: `apps/api/src/config/config.spec.ts` (весь файл)
- Modify: `apps/api/src/worker/heartbeat.service.ts` (весь файл: файл признака жизни)
- Create: `apps/api/src/worker/job-runner.ts`
- Modify: `apps/api/src/worker/worker.module.ts` (весь файл: `QueueModule.forRoot('worker')`, обработчики, `JobRunner`)
- Modify: `apps/api/src/worker.ts` (весь файл: сбой старта — строка журнала и код выхода 1)
- Test: `apps/api/test/worker-queue.int-spec.ts`

**Interfaces:**
- Consumes (Task 2): `QUEUE`, `QueueService`, `QueueModule.forRoot('worker')`, `defineQueue`, `DEAD_LETTER_QUEUE`; (Task 1): `QUEUE_POLL_SECONDS`; (часть 1): `createWorkerApp(config, options)`, `HeartbeatService`, `InjectConfig`.
- Produces:
  - `config.ts`: `WORKER_HEARTBEAT_FILE: z.string().min(1).optional()`;
  - `heartbeat.service.ts`: строка `worker started` получает поле `file`; файл, если задан, пишется сразу при старте и на каждом такте (`writeFile(file, new Date().toISOString())` без ожидания); первая ошибка записи — одна строка warn `heartbeat file not written`;
  - `job-runner.ts`: `interface JobHandler<TData> { queue: QueueDefinition<TData>; handle(job: Job<TData>): Promise<void> }` (метод, а не поле-функция — иначе обработчик конкретного типа не ложится в общий список; обработчик идемпотентен и на долгой работе проверяет `job.signal`); `jobHandler(queue, handle)`; токены `JOB_HANDLERS`, `JOB_RUNNER_OPTIONS` (`{ queuePollSeconds }`); класс `JobRunner` — в `onApplicationBootstrap` для каждого обработчика `boss.work(name, { pollingIntervalSeconds, localConcurrency: 1, includeMetadata: true }, …)` и строка `job handlers registered` с полем `queues`; на задачу — `job completed` (info: `queue`, `jobId`, `attempt`, `attempts` — из `retryLimit` самой задачи, `ms`) или `job failed` (`err`; warn, а на последней попытке — error), исключение пробрасывается дальше;
  - `apps/api/src/worker.ts`: если `createWorkerApp` не поднялся (база недоступна, схема pg-boss другой версии) — строка `worker failed to start` с `err` через `createStandaloneLogger`, код выхода 1, процесс завершается не позже чем через секунду;
  - `worker.module.ts`: `WorkerModuleOptions` получает `extraJobHandlers?` и `queuePollSeconds?`; импортирует `QueueModule.forRoot('worker')`; провайдеры `HeartbeatService`, `JOB_HANDLERS` (список приложения — пока пустой — плюс `extraJobHandlers`), `JOB_RUNNER_OPTIONS`, `JobRunner`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/worker-queue.int-spec.ts`:

```ts
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { DEAD_LETTER_QUEUE, defineQueue } from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { type JobHandler, jobHandler } from '../src/worker/job-runner.js';
import { createLogCapture } from './support/log-capture.js';

const HEARTBEAT_MS = 50;
const POLL_SECONDS = 0.5;

/** Queues that exist only in this test file. */
const echo = defineQueue<{ secret: string }>('test.echo', { retryLimit: 0 });
const flaky = defineQueue<{ attempt: string }>('test.flaky', { retryLimit: 1, retryDelay: 0 });
const slow = defineQueue<{ ms: number }>('test.slow', { retryLimit: 0 });

describe('worker role with the queue', () => {
  const capture = createLogCapture();
  const seen: string[] = [];
  let slowFinished = false;
  let app: INestApplicationContext;
  let boss: PgBoss;
  let queue: QueueService;
  let heartbeatFile: string;
  let closed = false;

  const handlers: JobHandler[] = [
    jobHandler(echo, (job) => {
      seen.push(job.data.secret);
      return Promise.resolve();
    }),
    jobHandler(flaky, () => Promise.reject(new Error('flaky failure'))),
    jobHandler(slow, async (job) => {
      await sleep(job.data.ms);
      slowFinished = true;
    }),
  ];

  beforeAll(async () => {
    heartbeatFile = join(await mkdtemp(join(tmpdir(), 'amin-heartbeat-')), 'alive');
    const config = {
      ...loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'debug',
        DATABASE_URL: inject('databaseUrl'),
        WORKER_HEARTBEAT_FILE: heartbeatFile,
      }),
      WORKER_HEARTBEAT_MS: HEARTBEAT_MS,
    };
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      extraJobHandlers: handlers,
      queuePollSeconds: POLL_SECONDS,
    });
    boss = app.get<PgBoss>(QUEUE);
    queue = app.get(QueueService);
    for (const definition of [echo, flaky, slow]) {
      await boss.createQueue(definition.name, definition.options);
    }
  });

  afterAll(async () => {
    if (!closed) await app.close();
    await rm(dirname(heartbeatFile), { recursive: true, force: true });
  });

  const entries = (msg: string) => capture.entries().filter((entry) => entry['msg'] === msg);

  it('starts the queue after the database and announces the handlers', () => {
    const messages = capture.entries().map((entry) => entry['msg']);

    expect(messages.indexOf('queue started')).toBeGreaterThan(-1);
    const registered = entries('job handlers registered');
    expect(registered).toHaveLength(1);
    expect(registered[0]).toMatchObject({ level: 30, context: 'JobRunner' });
    expect((registered[0]!['queues'] as string[]).sort()).toEqual(
      [echo.name, flaky.name, slow.name].sort(),
    );
  });

  it('runs a job and logs its outcome without its data', async () => {
    const id = await queue.enqueue(echo, { secret: 'payload-must-not-be-logged' });

    await vi.waitFor(() => expect(seen).toContain('payload-must-not-be-logged'), {
      timeout: 5_000,
    });

    const completed = entries('job completed').filter((entry) => entry['jobId'] === id);
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({ level: 30, context: 'JobRunner', queue: echo.name });
    expect(typeof completed[0]!['ms']).toBe('number');
    expect(capture.text()).not.toContain('payload-must-not-be-logged');
  });

  it('retries a failing job and then moves it to the dead-letter queue', async () => {
    const id = await queue.enqueue(flaky, { attempt: 'x' });

    await vi.waitFor(
      async () => {
        const dead = await boss.findJobs<{ attempt: string }>(DEAD_LETTER_QUEUE);
        expect(dead.some((job) => job.sourceId === id)).toBe(true);
      },
      { timeout: 15_000, interval: 200 },
    );

    const [original] = await boss.findJobs(flaky.name, { id: id! });
    expect(original).toMatchObject({ state: 'failed', retryCount: flaky.options.retryLimit });
    const failures = entries('job failed').filter((entry) => entry['jobId'] === id);
    expect(failures).toHaveLength(flaky.options.retryLimit! + 1);
    expect(failures[0]).toMatchObject({ level: 40, attempt: 1, attempts: 2, queue: flaky.name });
    expect(failures[0]!['err']).toMatchObject({ message: 'flaky failure' });
    // The last attempt is an error: nothing will retry this job on its own.
    expect(failures[1]).toMatchObject({ level: 50, attempt: 2, attempts: 2 });
  });

  it('writes the heartbeat file on every beat', async () => {
    await vi.waitFor(async () => {
      const written = await readFile(heartbeatFile, 'utf8');
      expect(written).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  it('stops the queue after the running job and before the pool closes', async () => {
    await queue.enqueue(slow, { ms: 1_500 });
    await vi.waitFor(
      async () => {
        const [job] = await boss.findJobs(slow.name);
        expect(job?.state).toBe('active');
      },
      { timeout: 5_000, interval: 100 },
    );

    const started = performance.now();
    await app.close();
    closed = true;

    expect(slowFinished).toBe(true);
    expect(performance.now() - started).toBeGreaterThan(500);
    const messages = capture.entries().map((entry) => entry['msg']);
    const queueStopped = messages.indexOf('queue stopped');
    const poolClosed = messages.indexOf('database pool closed');
    expect(queueStopped).toBeGreaterThan(-1);
    expect(poolClosed).toBeGreaterThan(queueStopped);
    expect(messages.indexOf('worker stopped')).toBeLessThan(poolClosed);
  });
});
```

Замените содержимое `apps/api/src/config/config.spec.ts` целиком на:

```ts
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
    });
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
    const env = { DATABASE_URL, PORT: '3001', PATH: '/usr/bin', SUPPLIER_1_API_TOKEN: 'secret' };

    const config = loadConfig(env);

    expect(config).not.toHaveProperty('PATH');
    expect(config).not.toHaveProperty('SUPPLIER_1_API_TOKEN');
    expect(env).toEqual({
      DATABASE_URL,
      PORT: '3001',
      PATH: '/usr/bin',
      SUPPLIER_1_API_TOKEN: 'secret',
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
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `worker-queue.int-spec.ts` не загружается (`Cannot find module '../src/worker/job-runner.js'`); в `config.spec.ts` падает `takes the heartbeat file path when set and rejects an empty one` (`AssertionError: expected { NODE_ENV: 'production', …(6) } to match object { Object (WORKER_HEARTBEAT_FILE) }` — переменная пока неизвестна схеме). Строки `Test Files  2 failed | 29 passed (31)` и `Tests  1 failed | 322 passed (323)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/config/config.ts` целиком на:

```ts
import * as z from 'zod';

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

export type AppConfig = z.infer<typeof EnvSchema>;

export class ConfigValidationError extends Error {
  override readonly name = 'ConfigValidationError';
}

/** Throws ConfigValidationError listing every invalid variable. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    throw new ConfigValidationError(
      `Invalid environment configuration:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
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

Замените содержимое `apps/api/src/worker/heartbeat.service.ts` целиком на:

```ts
import { writeFile } from 'node:fs/promises';
import {
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';

/**
 * Proof of life for the worker process. The interval is also what keeps the process
 * running: the worker opens no port, so without an active timer Node.js would exit.
 * When `WORKER_HEARTBEAT_FILE` is set, the start and every beat rewrite that file with the current
 * time, so a container health check can tell a live worker from a stuck one by the file's
 * modification time (not its content: a reader may catch the file mid-write). It proves the
 * process's event loop runs — not that the database answers or jobs are being taken.
 */
@Injectable()
export class HeartbeatService implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private beats = 0;
  private fileErrorLogged = false;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(HeartbeatService.name) private readonly logger: PinoLogger,
  ) {}

  /** Number of heartbeats since start. */
  get beatCount(): number {
    return this.beats;
  }

  onApplicationBootstrap(): void {
    this.logger.info(
      { heartbeatMs: this.config.WORKER_HEARTBEAT_MS, file: this.config.WORKER_HEARTBEAT_FILE },
      'worker started',
    );
    // At once, then on every beat: the health check need not wait a whole interval after start.
    this.touchFile();
    this.timer = setInterval(() => {
      this.beats += 1;
      this.logger.debug({ beats: this.beats }, 'heartbeat');
      this.touchFile();
    }, this.config.WORKER_HEARTBEAT_MS);
  }

  onApplicationShutdown(signal?: string): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.logger.info({ signal, beats: this.beats }, 'worker stopped');
  }

  /** Fire-and-forget: a slow disk must not hold the timer, and one failure is reported once. */
  private touchFile(): void {
    const file = this.config.WORKER_HEARTBEAT_FILE;
    if (file === undefined) return;
    writeFile(file, new Date().toISOString()).catch((error: unknown) => {
      if (this.fileErrorLogged) return;
      this.fileErrorLogged = true;
      this.logger.warn({ err: error }, 'heartbeat file not written');
    });
  }
}
```

Создайте `apps/api/src/worker/job-runner.ts`:

```ts
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Job, JobWithMetadata, PgBoss } from 'pg-boss';
import { QUEUE } from '../queue/queue.module.js';
import type { QueueDefinition } from '../queue/queues.js';

/**
 * The code behind one queue: receives one job at a time; throwing fails the attempt. A job that
 * runs longer than its queue's `expireInSeconds` is failed and retried while this call may still
 * be running: long work checks `job.signal` (aborted at that moment) and stops. Every handler must
 * be idempotent — a retry, or a job that outlived the worker's shutdown, runs it again.
 */
export interface JobHandler<TData extends object = object> {
  queue: QueueDefinition<TData>;
  // A method, not a function-typed property: a handler of a specific data type must be
  // assignable to the list of handlers of any data type.
  handle(job: Job<TData>): Promise<void>;
}

/** Pairs a queue with its code, keeping the job data typed as the queue declares it. */
export function jobHandler<TData extends object>(
  queue: QueueDefinition<TData>,
  handle: (job: Job<TData>) => Promise<void>,
): JobHandler<TData> {
  return { queue, handle };
}

/** The handlers this worker process runs: the application's, plus a test's own. */
export const JOB_HANDLERS = Symbol('JOB_HANDLERS');
export const JOB_RUNNER_OPTIONS = Symbol('JOB_RUNNER_OPTIONS');

/** What `work()` gets; `includeMetadata: true` as a literal type gives the handler `JobWithMetadata`. */
interface JobRunnerWorkOptions {
  pollingIntervalSeconds: number;
  localConcurrency: number;
  includeMetadata: true;
}

export interface JobRunnerOptions {
  /** Between polls of an idle queue, in seconds. Tests shorten it. */
  queuePollSeconds: number;
}

/**
 * Registers every handler with the boss once the queue has started (QueueModule bootstraps
 * before this module: the worker module depends on it). Logs each job's outcome with its id,
 * queue and attempt — never its data, which may hold personal information.
 */
@Injectable()
export class JobRunner implements OnApplicationBootstrap {
  constructor(
    @Inject(QUEUE) private readonly boss: PgBoss,
    @Inject(JOB_HANDLERS) private readonly handlers: readonly JobHandler[],
    @Inject(JOB_RUNNER_OPTIONS) private readonly options: JobRunnerOptions,
    @InjectPinoLogger(JobRunner.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    for (const handler of this.handlers) {
      await this.boss.work<object, void, JobRunnerWorkOptions>(
        handler.queue.name,
        {
          pollingIntervalSeconds: this.options.queuePollSeconds,
          localConcurrency: 1,
          // The job's own retry limit (copied when it was sent), not the registry's current one.
          includeMetadata: true,
        },
        async (jobs: JobWithMetadata[]) => {
          for (const job of jobs) await this.run(handler, job);
        },
      );
    }
    this.logger.info(
      { queues: this.handlers.map((handler) => handler.queue.name) },
      'job handlers registered',
    );
  }

  private async run(handler: JobHandler, job: JobWithMetadata): Promise<void> {
    const started = performance.now();
    // How many times pg-boss will run this job at most: the first run plus the retries.
    const attempts = job.retryLimit + 1;
    const attempt = job.retryCount + 1;
    const fields = { queue: job.name, jobId: job.id, attempt, attempts };
    try {
      await handler.handle(job);
      this.logger.info({ ...fields, ms: Math.round(performance.now() - started) }, 'job completed');
    } catch (error) {
      // The last attempt is an error: nothing will retry this job on its own (it goes to the
      // dead-letter queue). Earlier attempts are warnings: pg-boss retries them.
      const line = { ...fields, err: error, ms: Math.round(performance.now() - started) };
      if (attempt >= attempts) this.logger.error(line, 'job failed');
      else this.logger.warn(line, 'job failed');
      throw error;
    }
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
import { HeartbeatService } from './heartbeat.service.js';
import { JOB_HANDLERS, JOB_RUNNER_OPTIONS, type JobHandler, JobRunner } from './job-runner.js';

export interface WorkerModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
  /** Handlers a test adds to the application's own. */
  extraJobHandlers?: readonly JobHandler[];
  /** Between polls of an idle queue, in seconds; tests shorten it. */
  queuePollSeconds?: number;
}

/** The handlers every worker runs. Later parts add theirs here. */
const APP_JOB_HANDLERS: readonly JobHandler[] = [];

/** Root module of the worker role: background jobs. No controllers, no HTTP. */
@Module({})
export class WorkerModule {
  static forRoot(config: AppConfig, options: WorkerModuleOptions = {}): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        DatabaseModule.forRoot('amin-worker'),
        QueueModule.forRoot('worker'),
      ],
      providers: [
        HeartbeatService,
        {
          provide: JOB_HANDLERS,
          useValue: [...APP_JOB_HANDLERS, ...(options.extraJobHandlers ?? [])],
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

Замените содержимое `apps/api/src/worker.ts` целиком на:

```ts
import { loadConfigOrExit } from './config/config.js';
import { createStandaloneLogger } from './logging/logger.js';
import { createWorkerApp } from './worker/create-worker-app.js';

// Worker role entrypoint: background jobs. Opens no port.
const config = loadConfigOrExit();
try {
  const app = await createWorkerApp(config);
  // useProcessExit: the process ends with exit code 0 on SIGTERM/SIGINT and the logger can flush.
  app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });
} catch (error) {
  // The worker cannot start without its queue (database down, pg-boss schema of another
  // version): one JSON line with the cause, exit code 1, and the container restarts it (part 7).
  createStandaloneLogger(config, 'worker').error({ err: error }, 'worker failed to start');
  process.exitCode = 1;
  // Connections opened during the failed start would keep the process alive until they idle out.
  setTimeout(() => process.exit(1), 1_000).unref();
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  31 passed (31)` и `Tests  328 passed (328)`. Файл `worker-queue.int-spec.ts` идёт 6–10 секунд: повторы и остановка ждут настоящих задач.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  328 passed (328)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/config apps/api/src/worker apps/api/src/worker.ts apps/api/test/worker-queue.int-spec.ts
git commit -m "feat(worker): run queue jobs with retries into the dead-letter queue, stop after the running job, write the heartbeat file"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Задача очистки по расписанию


`CleanupService` удаляет старые попытки входа и мёртвые сессии; обработчик очереди `cleanup.run` и расписание раз в 15 минут.

**Files:**
- Modify: `apps/api/src/queue/queues.ts` (весь файл: `cleanupQueue`, `CLEANUP_CRON`, `APP_SCHEDULES`)
- Create: `apps/api/src/worker/cleanup.service.ts`
- Modify: `apps/api/src/worker/job-runner.ts` (весь файл: расписания после обработчиков)
- Modify: `apps/api/src/worker/worker.module.ts` (весь файл: `CleanupService`, обработчик `cleanup.run`)
- Test: `apps/api/test/cleanup.int-spec.ts`
- Modify: `apps/api/test/worker-queue.int-spec.ts` (весь файл: `cleanup.run` в списке обработчиков)

**Interfaces:**
- Consumes (Task 3): `jobHandler`, `JobRunner`, `WorkerModule`; (Task 2): `QueueService`, `QUEUE`; (часть 3): `LOGIN_WINDOW_MS`, `SESSION_ABSOLUTE_MS`, таблицы `loginAttempts`, `managerSessions`, `managers`.
- Produces:
  - `queues.ts`: `CLEANUP_CRON = '*/15 * * * *'`, `cleanupQueue = defineQueue<Record<string, never>>(CLEANUP_QUEUE, {})`, `interface ScheduleDefinition { queue; cron }`, `APP_SCHEDULES = [{ queue: 'cleanup.run', cron: CLEANUP_CRON }]`;
  - `cleanup.service.ts`: `interface CleanupResult { loginAttempts; sessions }`; класс `CleanupService` с `run(now?) → CleanupResult` — `DELETE FROM login_attempts WHERE created_at < now − 15 мин`; `DELETE FROM manager_sessions WHERE expires_at < now OR created_at < now − 90 дней OR manager_id IN (деактивированные)`; число удалённых строк — из ответа сервера (`rowCount`), без `RETURNING`; строка `cleanup done` с полями результата;
  - `job-runner.ts`: после регистрации обработчиков — `boss.schedule(queue, cron, null, { tz: 'UTC' })` для каждого расписания (upsert: последний стартовавший worker записывает его; расписание, убранное из `APP_SCHEDULES`, остаётся до `unschedule`) и строка `schedules ensured` с полем `schedules`;
  - `worker.module.ts`: провайдер `CleanupService`; `JOB_HANDLERS` — фабрика от `CleanupService`: `appJobHandlers(cleanup)` (обработчик `cleanup.run` → `cleanup.run()`) плюс `extraJobHandlers`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/cleanup.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { LOGIN_WINDOW_MS } from '../src/auth/login-attempts.service.js';
import { hashPassword } from '../src/auth/password.js';
import { SESSION_ABSOLUTE_MS, SESSION_IDLE_MS } from '../src/auth/sessions.service.js';
import { loadConfig } from '../src/config/config.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { loginAttempts, managers, managerSessions } from '../src/db/schema.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { APP_SCHEDULES, CLEANUP_CRON, CLEANUP_QUEUE, cleanupQueue } from '../src/queue/queues.js';
import { CleanupService } from '../src/worker/cleanup.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createLogCapture } from './support/log-capture.js';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const runId = randomBytes(3).toString('hex');
const email = (tag: string): string => `cleanup-${runId}-${tag}@example.com`;

describe('cleanup job', () => {
  const capture = createLogCapture();
  let app: INestApplicationContext;
  let db: Db;
  let boss: PgBoss;
  let cleanup: CleanupService;

  beforeAll(async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL: inject('databaseUrl'),
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
    });
    db = app.get<Db>(DATABASE);
    boss = app.get<PgBoss>(QUEUE);
    cleanup = app.get(CleanupService);
  });

  afterAll(async () => {
    await app.close();
  });

  const seedManager = async (tag: string, active = true): Promise<string> => {
    const [manager] = await db
      .insert(managers)
      .values({
        email: email(tag),
        name: tag,
        passwordHash: await hashPassword('irrelevant-password-1'),
        role: 'manager',
        active,
      })
      .returning({ id: managers.id });
    return manager!.id;
  };
  const seedSession = async (
    managerId: string,
    fields: { expiresAt: Date; createdAt?: Date },
  ): Promise<string> => {
    const [session] = await db
      .insert(managerSessions)
      .values({
        managerId,
        tokenHash: randomBytes(32).toString('hex'),
        expiresAt: fields.expiresAt,
        ...(fields.createdAt === undefined ? {} : { createdAt: fields.createdAt }),
      })
      .returning({ id: managerSessions.id });
    return session!.id;
  };

  it('removes old login attempts and expired, overaged or orphaned sessions, and keeps the rest', async () => {
    const now = new Date();
    const activeManager = await seedManager('active');
    const inactiveManager = await seedManager('inactive', false);
    await db.insert(loginAttempts).values([
      {
        email: email('old'),
        ip: '192.0.2.1',
        succeeded: false,
        createdAt: new Date(now.getTime() - LOGIN_WINDOW_MS - MINUTE_MS),
      },
      {
        email: email('fresh'),
        ip: '192.0.2.2',
        succeeded: false,
        createdAt: new Date(now.getTime() - MINUTE_MS),
      },
    ]);
    const expired = await seedSession(activeManager, {
      expiresAt: new Date(now.getTime() - MINUTE_MS),
    });
    const overaged = await seedSession(activeManager, {
      expiresAt: new Date(now.getTime() + DAY_MS),
      createdAt: new Date(now.getTime() - SESSION_ABSOLUTE_MS - DAY_MS),
    });
    const orphaned = await seedSession(inactiveManager, {
      expiresAt: new Date(now.getTime() + DAY_MS),
    });
    const kept = await seedSession(activeManager, {
      expiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
    });

    const result = await cleanup.run(now);

    expect(result.loginAttempts).toBeGreaterThanOrEqual(1);
    expect(result.sessions).toBeGreaterThanOrEqual(3);
    const attempts = await db
      .select({ email: loginAttempts.email })
      .from(loginAttempts)
      .where(inArray(loginAttempts.email, [email('old'), email('fresh')]));
    expect(attempts.map((row) => row.email)).toEqual([email('fresh')]);
    const sessions = await db
      .select({ id: managerSessions.id })
      .from(managerSessions)
      .where(inArray(managerSessions.id, [expired, overaged, orphaned, kept]));
    expect(sessions.map((row) => row.id)).toEqual([kept]);
    const done = capture.entries().filter((entry) => entry['msg'] === 'cleanup done');
    expect(done.at(-1)).toMatchObject({ level: 30, context: 'CleanupService' });
    expect(done.at(-1)!['loginAttempts']).toBe(result.loginAttempts);
    expect(done.at(-1)!['sessions']).toBe(result.sessions);
  });

  it('is registered as a scheduled job of the queue', async () => {
    const schedules = await boss.getSchedules(CLEANUP_QUEUE);

    expect(schedules).toHaveLength(1);
    expect(schedules[0]).toMatchObject({
      name: CLEANUP_QUEUE,
      cron: CLEANUP_CRON,
      timezone: 'UTC',
    });
    expect(APP_SCHEDULES).toEqual([{ queue: CLEANUP_QUEUE, cron: CLEANUP_CRON }]);
    const ensured = capture.entries().filter((entry) => entry['msg'] === 'schedules ensured');
    expect(ensured).toHaveLength(1);
  });

  it('runs through the queue like any other job', async () => {
    const id = await app.get(QueueService).enqueue(cleanupQueue, {});

    await vi.waitFor(
      () => {
        const completed = capture
          .entries()
          .filter((entry) => entry['msg'] === 'job completed' && entry['jobId'] === id);
        expect(completed).toHaveLength(1);
        expect(completed[0]).toMatchObject({ queue: CLEANUP_QUEUE });
      },
      { timeout: 5_000, interval: 100 },
    );
    const [job] = await boss.findJobs(CLEANUP_QUEUE, { id: id! });
    expect(job?.state).toBe('completed');
    const inactive = await db
      .select()
      .from(managers)
      .where(eq(managers.email, email('inactive')));
    expect(inactive).toHaveLength(1);
  });
});
```

Замените содержимое `apps/api/test/worker-queue.int-spec.ts` целиком на:

```ts
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { DEAD_LETTER_QUEUE, defineQueue } from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { type JobHandler, jobHandler } from '../src/worker/job-runner.js';
import { createLogCapture } from './support/log-capture.js';

const HEARTBEAT_MS = 50;
const POLL_SECONDS = 0.5;

/** Queues that exist only in this test file. */
const echo = defineQueue<{ secret: string }>('test.echo', { retryLimit: 0 });
const flaky = defineQueue<{ attempt: string }>('test.flaky', { retryLimit: 1, retryDelay: 0 });
const slow = defineQueue<{ ms: number }>('test.slow', { retryLimit: 0 });

describe('worker role with the queue', () => {
  const capture = createLogCapture();
  const seen: string[] = [];
  let slowFinished = false;
  let app: INestApplicationContext;
  let boss: PgBoss;
  let queue: QueueService;
  let heartbeatFile: string;
  let closed = false;

  const handlers: JobHandler[] = [
    jobHandler(echo, (job) => {
      seen.push(job.data.secret);
      return Promise.resolve();
    }),
    jobHandler(flaky, () => Promise.reject(new Error('flaky failure'))),
    jobHandler(slow, async (job) => {
      await sleep(job.data.ms);
      slowFinished = true;
    }),
  ];

  beforeAll(async () => {
    heartbeatFile = join(await mkdtemp(join(tmpdir(), 'amin-heartbeat-')), 'alive');
    const config = {
      ...loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'debug',
        DATABASE_URL: inject('databaseUrl'),
        WORKER_HEARTBEAT_FILE: heartbeatFile,
      }),
      WORKER_HEARTBEAT_MS: HEARTBEAT_MS,
    };
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      extraJobHandlers: handlers,
      queuePollSeconds: POLL_SECONDS,
    });
    boss = app.get<PgBoss>(QUEUE);
    queue = app.get(QueueService);
    for (const definition of [echo, flaky, slow]) {
      await boss.createQueue(definition.name, definition.options);
    }
  });

  afterAll(async () => {
    if (!closed) await app.close();
    await rm(dirname(heartbeatFile), { recursive: true, force: true });
  });

  const entries = (msg: string) => capture.entries().filter((entry) => entry['msg'] === msg);

  it('starts the queue after the database and announces the handlers', () => {
    const messages = capture.entries().map((entry) => entry['msg']);

    expect(messages.indexOf('queue started')).toBeGreaterThan(-1);
    const registered = entries('job handlers registered');
    expect(registered).toHaveLength(1);
    expect(registered[0]).toMatchObject({ level: 30, context: 'JobRunner' });
    expect((registered[0]!['queues'] as string[]).sort()).toEqual(
      ['cleanup.run', echo.name, flaky.name, slow.name].sort(),
    );
  });

  it('runs a job and logs its outcome without its data', async () => {
    const id = await queue.enqueue(echo, { secret: 'payload-must-not-be-logged' });

    await vi.waitFor(() => expect(seen).toContain('payload-must-not-be-logged'), {
      timeout: 5_000,
    });

    const completed = entries('job completed').filter((entry) => entry['jobId'] === id);
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({ level: 30, context: 'JobRunner', queue: echo.name });
    expect(typeof completed[0]!['ms']).toBe('number');
    expect(capture.text()).not.toContain('payload-must-not-be-logged');
  });

  it('retries a failing job and then moves it to the dead-letter queue', async () => {
    const id = await queue.enqueue(flaky, { attempt: 'x' });

    await vi.waitFor(
      async () => {
        const dead = await boss.findJobs<{ attempt: string }>(DEAD_LETTER_QUEUE);
        expect(dead.some((job) => job.sourceId === id)).toBe(true);
      },
      { timeout: 15_000, interval: 200 },
    );

    const [original] = await boss.findJobs(flaky.name, { id: id! });
    expect(original).toMatchObject({ state: 'failed', retryCount: flaky.options.retryLimit });
    const failures = entries('job failed').filter((entry) => entry['jobId'] === id);
    expect(failures).toHaveLength(flaky.options.retryLimit! + 1);
    expect(failures[0]).toMatchObject({ level: 40, attempt: 1, attempts: 2, queue: flaky.name });
    expect(failures[0]!['err']).toMatchObject({ message: 'flaky failure' });
    // The last attempt is an error: nothing will retry this job on its own.
    expect(failures[1]).toMatchObject({ level: 50, attempt: 2, attempts: 2 });
  });

  it('writes the heartbeat file on every beat', async () => {
    await vi.waitFor(async () => {
      const written = await readFile(heartbeatFile, 'utf8');
      expect(written).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  it('stops the queue after the running job and before the pool closes', async () => {
    await queue.enqueue(slow, { ms: 1_500 });
    await vi.waitFor(
      async () => {
        const [job] = await boss.findJobs(slow.name);
        expect(job?.state).toBe('active');
      },
      { timeout: 5_000, interval: 100 },
    );

    const started = performance.now();
    await app.close();
    closed = true;

    expect(slowFinished).toBe(true);
    expect(performance.now() - started).toBeGreaterThan(500);
    const messages = capture.entries().map((entry) => entry['msg']);
    const queueStopped = messages.indexOf('queue stopped');
    const poolClosed = messages.indexOf('database pool closed');
    expect(queueStopped).toBeGreaterThan(-1);
    expect(poolClosed).toBeGreaterThan(queueStopped);
    expect(messages.indexOf('worker stopped')).toBeLessThan(poolClosed);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `cleanup.int-spec.ts` не загружается (`Cannot find module '../src/worker/cleanup.service.js'`); в `worker-queue.int-spec.ts` падает `starts the queue after the database and announces the handlers` (`AssertionError: expected [ 'test.echo', 'test.flaky', …(1) ] to deeply equal [ 'cleanup.run', 'test.echo', …(2) ]`). Строки `Test Files  2 failed | 30 passed (32)` и `Tests  1 failed | 327 passed (328)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/queue/queues.ts` целиком на:

```ts
import type { Queue } from 'pg-boss';

/** Options of a queue as `createQueue`/`updateQueue` take them: everything but the name. */
export type QueueSettings = Omit<Queue, 'name'>;

/**
 * A job that fails after all its retries is copied here, with the name of the queue it came from
 * (`sourceName`) and the error (`sourceOutput`). The admin panel shows this queue (part 6) and a
 * fixed job can be sent back with `redrive`.
 */
export const DEAD_LETTER_QUEUE = 'dead-letter';
/**
 * How long a job stays in the dead-letter queue. Nothing ever works that queue, so its jobs stay
 * `created` and pg-boss deletes them once `retentionSeconds` has passed (default 14 days, too
 * short to notice a failure over a holiday). `deleteAfterSeconds` applies to completed jobs only.
 */
export const DEAD_LETTER_RETENTION_SECONDS = 365 * 24 * 60 * 60;
/** Removes expired sessions and old login attempts; scheduled by the worker. */
export const CLEANUP_QUEUE = 'cleanup.run';
/** Every 15 minutes, UTC: as often as the login window, so the attempts table stays small. */
export const CLEANUP_CRON = '*/15 * * * *';

/**
 * What every application queue gets unless it says otherwise: three retries with growing,
 * randomised delays (5–10 s, 10–20 s, 20–40 s), a job that runs longer than five minutes is taken
 * back and retried, and whatever still fails lands in the dead-letter queue.
 */
export const QUEUE_DEFAULTS = {
  retryLimit: 3,
  retryDelay: 5,
  retryBackoff: true,
  expireInSeconds: 300,
  deadLetter: DEAD_LETTER_QUEUE,
} as const satisfies QueueSettings;

/**
 * A queue and the shape of its job data. `TData` is never stored at runtime: it is what
 * `QueueService.enqueue` and the worker's handler agree on at compile time.
 */
export interface QueueDefinition<TData extends object = object> {
  name: string;
  options: QueueSettings;
  /** Phantom marker for `TData`; always undefined. */
  readonly data?: TData;
}

/** Declares a queue with the defaults, overridden by whatever `options` names. */
export function defineQueue<TData extends object>(
  name: string,
  options: QueueSettings,
): QueueDefinition<TData> {
  return { name, options: { ...QUEUE_DEFAULTS, ...options } };
}

/** The cleanup job carries no data. */
export const cleanupQueue = defineQueue<Record<string, never>>(CLEANUP_QUEUE, {});

/**
 * Every queue the application uses, created by the migration step (`dist/migrate.js`) so that
 * neither role depends on the other having started first. A new queue is added here and nowhere
 * else; the next deployment creates it.
 */
export const APP_QUEUES: readonly QueueDefinition[] = [
  // Failed jobs are kept for inspection, never retried on their own and never dead-lettered again.
  // It comes first: every other queue names it as its dead-letter queue (a foreign key).
  {
    name: DEAD_LETTER_QUEUE,
    options: { retryLimit: 0, retentionSeconds: DEAD_LETTER_RETENTION_SECONDS },
  },
  cleanupQueue,
];

export interface ScheduleDefinition {
  queue: string;
  /** Cron expression, evaluated in UTC. */
  cron: string;
}

/**
 * Recurring jobs. The worker writes them into pg-boss's schedule table at start (an upsert, so
 * every worker may do it); pg-boss then creates a job per occurrence.
 */
export const APP_SCHEDULES: readonly ScheduleDefinition[] = [
  { queue: CLEANUP_QUEUE, cron: CLEANUP_CRON },
];

export function queueByName(name: string): QueueDefinition | undefined {
  return APP_QUEUES.find((queue) => queue.name === name);
}
```

Создайте `apps/api/src/worker/cleanup.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { eq, lt, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { LOGIN_WINDOW_MS } from '../auth/login-attempts.service.js';
import { SESSION_ABSOLUTE_MS } from '../auth/sessions.service.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { loginAttempts, managers, managerSessions } from '../db/schema.js';

export interface CleanupResult {
  loginAttempts: number;
  sessions: number;
}

/**
 * Removes what the sign-in part leaves behind: login attempts older than the window they are
 * counted over, and sessions that are expired, older than the absolute limit, or belong to a
 * deactivated manager. Two statements; at the sizes the sign-in limits allow, scanning both tables
 * every 15 minutes is cheap, so no index is added for these predicates.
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
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result = {
      loginAttempts: deletedAttempts.rowCount ?? 0,
      sessions: deletedSessions.rowCount ?? 0,
    };
    this.logger.info(result, 'cleanup done');
    return result;
  }
}
```

Замените содержимое `apps/api/src/worker/job-runner.ts` целиком на:

```ts
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Job, JobWithMetadata, PgBoss } from 'pg-boss';
import { QUEUE } from '../queue/queue.module.js';
import { APP_SCHEDULES, type QueueDefinition } from '../queue/queues.js';

/**
 * The code behind one queue: receives one job at a time; throwing fails the attempt. A job that
 * runs longer than its queue's `expireInSeconds` is failed and retried while this call may still
 * be running: long work checks `job.signal` (aborted at that moment) and stops. Every handler must
 * be idempotent — a retry, or a job that outlived the worker's shutdown, runs it again.
 */
export interface JobHandler<TData extends object = object> {
  queue: QueueDefinition<TData>;
  // A method, not a function-typed property: a handler of a specific data type must be
  // assignable to the list of handlers of any data type.
  handle(job: Job<TData>): Promise<void>;
}

/** Pairs a queue with its code, keeping the job data typed as the queue declares it. */
export function jobHandler<TData extends object>(
  queue: QueueDefinition<TData>,
  handle: (job: Job<TData>) => Promise<void>,
): JobHandler<TData> {
  return { queue, handle };
}

/** The handlers this worker process runs: the application's, plus a test's own. */
export const JOB_HANDLERS = Symbol('JOB_HANDLERS');
export const JOB_RUNNER_OPTIONS = Symbol('JOB_RUNNER_OPTIONS');

/** What `work()` gets; `includeMetadata: true` as a literal type gives the handler `JobWithMetadata`. */
interface JobRunnerWorkOptions {
  pollingIntervalSeconds: number;
  localConcurrency: number;
  includeMetadata: true;
}

export interface JobRunnerOptions {
  /** Between polls of an idle queue, in seconds. Tests shorten it. */
  queuePollSeconds: number;
}

/**
 * Registers every handler with the boss once the queue has started (QueueModule bootstraps
 * before this module: the worker module depends on it), then the recurring schedules. Logs each
 * job's outcome with its id, queue and attempt — never its data, which may hold personal
 * information.
 */
@Injectable()
export class JobRunner implements OnApplicationBootstrap {
  constructor(
    @Inject(QUEUE) private readonly boss: PgBoss,
    @Inject(JOB_HANDLERS) private readonly handlers: readonly JobHandler[],
    @Inject(JOB_RUNNER_OPTIONS) private readonly options: JobRunnerOptions,
    @InjectPinoLogger(JobRunner.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    for (const handler of this.handlers) {
      await this.boss.work<object, void, JobRunnerWorkOptions>(
        handler.queue.name,
        {
          pollingIntervalSeconds: this.options.queuePollSeconds,
          localConcurrency: 1,
          // The job's own retry limit (copied when it was sent), not the registry's current one.
          includeMetadata: true,
        },
        async (jobs: JobWithMetadata[]) => {
          for (const job of jobs) await this.run(handler, job);
        },
      );
    }
    this.logger.info(
      { queues: this.handlers.map((handler) => handler.queue.name) },
      'job handlers registered',
    );
    // An upsert in pg-boss's schedule table: the last worker to start writes it. A schedule removed
    // from APP_SCHEDULES stays in the table until someone calls `unschedule`.
    for (const schedule of APP_SCHEDULES) {
      await this.boss.schedule(schedule.queue, schedule.cron, null, { tz: 'UTC' });
    }
    this.logger.info({ schedules: APP_SCHEDULES.map((s) => s.queue) }, 'schedules ensured');
  }

  private async run(handler: JobHandler, job: JobWithMetadata): Promise<void> {
    const started = performance.now();
    // How many times pg-boss will run this job at most: the first run plus the retries.
    const attempts = job.retryLimit + 1;
    const attempt = job.retryCount + 1;
    const fields = { queue: job.name, jobId: job.id, attempt, attempts };
    try {
      await handler.handle(job);
      this.logger.info({ ...fields, ms: Math.round(performance.now() - started) }, 'job completed');
    } catch (error) {
      // The last attempt is an error: nothing will retry this job on its own (it goes to the
      // dead-letter queue). Earlier attempts are warnings: pg-boss retries them.
      const line = { ...fields, err: error, ms: Math.round(performance.now() - started) };
      if (attempt >= attempts) this.logger.error(line, 'job failed');
      else this.logger.warn(line, 'job failed');
      throw error;
    }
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
        DatabaseModule.forRoot('amin-worker'),
        QueueModule.forRoot('worker'),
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

Expected: PASS. `Test Files  32 passed (32)` и `Tests  331 passed (331)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  331 passed (331)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/queue/queues.ts apps/api/src/worker apps/api/test
git commit -m "feat(worker): clean up old login attempts and dead sessions on a schedule"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Описание и проверка собранного worker


README и `.env.example`, затем сценарий на собранном коде: миграции и очереди на свежей базе, worker с обработчиком, расписанием и файлом признака жизни, выполнение поставленной задачи, остановка в правильном порядке.

**Files:**
- Modify: `.env.example` (весь файл: `WORKER_HEARTBEAT_FILE`)
- Modify: `README.md` (весь файл: раздел «Очередь задач»)

**Interfaces:**
- Consumes: всё, что сделали задачи 1–4.
- Produces: описание очереди для разработчика; подтверждение сценария на собранном коде.

- [ ] **Step 1: Описать очередь для разработчика**

Замените содержимое `.env.example` целиком на:

```bash
# Copy to .env and fill in real values. .env is git-ignored.

# Supplier 1 — Kompas Tour (SAMO Online API)
SUPPLIER_1_BASE_URL=https://online.kz.kompastour.com/
SUPPLIER_1_API_TOKEN=
SUPPLIER_1_XMLGATE_TOKEN=

# Supplier 2 — Crystal Bay Vietnam (SAMO Online API)
SUPPLIER_2_BASE_URL=https://booking.crystalbay.com/
SUPPLIER_2_API_TOKEN=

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
# Most database connections one process keeps open (1 to 100)
# DATABASE_POOL_MAX=10
```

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
| `pnpm dev`          | Запускает backend (web и worker) с пересборкой и перезапуском при правках                          |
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

| Папка                | Что в ней                                                                           |
| -------------------- | ----------------------------------------------------------------------------------- |
| `apps/api`           | Backend на NestJS. Один код, два процесса: web (HTTP API) и worker (фоновые задачи) |
| `packages/contracts` | Схемы и типы запросов и ответов API, общие для backend и админки                    |
| `docs`               | Спецификация, исследования, планы                                                   |

## База данных

- Локальный PostgreSQL 18.6 описан в `compose.dev.yaml`: пользователь, пароль и база — `amin`, порт `127.0.0.1:55432`. Перед `pnpm dev` и `pnpm test` база должна быть запущена: `pnpm db:up`. Проект Compose называется `amin` независимо от папки, поэтому все копии репозитория и рабочие копии git используют один и тот же сервер.
- Адрес базы приложение берёт из `DATABASE_URL` — переменная обязательна, значения по умолчанию нет. Для разработки скопируйте `.env.example` в `.env`: там указан адрес локальной базы.
- Интеграционные тесты создают на каждый прогон отдельную базу `amin_test_…` на том же сервере, применяют к ней миграции и удаляют её после прогона; адрес сервера для этого — `TEST_DATABASE_ADMIN_URL` (по умолчанию локальная база).
- Схема описана в `apps/api/src/db/schema.ts` (Drizzle); миграции лежат в `apps/api/drizzle/` и применяются скриптом `apps/api/dist/migrate.js` под блокировкой, поэтому его можно запускать с любого числа процессов и при каждом деплое. `pnpm dev` применяет миграции при старте; если миграция упала, `pnpm dev` останавливается, не запустив web и worker, и печатает ошибку мигратора — устраните причину (обычно база не запущена или случай с журналом и отметкой времени, описанный ниже) и запустите заново. Порядок изменения схемы: правка `schema.ts` → `pnpm db:generate --name <что_изменилось>` → проверка SQL в новом файле → `pnpm db:migrate`. Триггеры и другое, чего Drizzle не описывает, добавляются файлом `pnpm db:generate --custom --name <имя>`. Все копии репозитория делят одну базу `amin`; если ветки расходятся по миграциям, задайте ветке свою базу через `DATABASE_URL` в `.env` и сначала создайте её на сервере (например, `docker exec amin-db-1 psql -U amin -d postgres -c 'CREATE DATABASE amin_<ветка>'`), иначе `pnpm dev` остановится на миграциях с ошибкой `3D000`. Почему ветке нужна своя база: мигратор применяет файлы по отметке времени в журнале — файл старше последней применённой миграции он молча пропустит, а более новый с теми же таблицами упадёт с `42P07`.
- Из кода база доступна через `DatabaseModule`: `@InjectDb() db: Db` — типизированный Drizzle; пул подключений — `DATABASE_POOL`. Транзакции — только через `withTransaction(pool, async (tx) => …)` из `apps/api/src/db/client.ts` (не `db.transaction()`: в drizzle-orm 0.45 соединение с неудавшимся `BEGIN` не возвращается в пул). Пул закрывается в `onApplicationShutdown`, после ответа на текущие запросы. Ошибки базы различаются по коду через `findPgError` и `isUniqueViolation` из `apps/api/src/db/errors.ts`.

## Вход и сессии

- Учётные записи менеджеров лежат в таблице `managers`; роли — `manager` и `admin`. Первого администратора создаёт команда `pnpm create-admin --email <почта> --name <имя>`: пароль генерируется, печатается один раз и при первом входе его обязательно нужно заменить (`must_change_password`). Пока пароль не заменён, доступны только `GET /api/auth/me`, `POST /api/auth/password` и `POST /api/auth/logout`; остальные маршруты отвечают 403 `PASSWORD_CHANGE_REQUIRED`.
- Пароли хранятся как scrypt (N=2^16, r=8, p=2) в виде `scrypt$N$r$p$соль$ключ`: параметры записаны в самом хеше, поэтому их можно поднять без сброса паролей. Единственное правило для пароля — длина от 12 до 128 символов.
- `POST /api/auth/login` (`{ email, password }`) открывает сессию: в ответе — менеджер, в cookie `amin_session` (HttpOnly, Secure, SameSite=Lax; без Secure только в режиме разработки) — случайный токен, в базе (`manager_sessions`) — его SHA-256. Сессия живёт 14 дней с момента последнего использования и не дольше 90 дней с момента входа; продление записывается не чаще раза в 10 минут. `POST /api/auth/logout` завершает сессию, смена пароля завершает все остальные сессии менеджера, деактивация (`active = false`) делает все его сессии недействительными сразу.
- Неверная почта, неверный пароль и деактивированная учётная запись дают один и тот же ответ 401 `INVALID_CREDENTIALS` за одно и то же время (для неизвестной почты пароль сверяется с подставным хешем). После 5 неудач на одну почту или 20 с одного адреса за 15 минут вход отвечает 429 `TOO_MANY_ATTEMPTS` с `Retry-After`; попытки хранятся в таблице `login_attempts` (чистит задача части 4). Неверный текущий пароль в `POST /api/auth/password` считается такой же неудачей, поэтому через украденную сессию пароль не подобрать; этот маршрут отвечает 429 `TOO_MANY_ATTEMPTS`, 403 `INVALID_CURRENT_PASSWORD` или 400 `PASSWORD_UNCHANGED` (новый пароль совпал с текущим).
- Все маршруты, кроме помеченных `@Public()` (проверки состояния, вход), требуют сессию и отвечают 401 без неё; `@Roles('admin')` ограничивает маршрут ролью (403 `FORBIDDEN`); обработчик получает менеджера и сессию через `@CurrentAuth()`. Запрос, меняющий данные (POST, PUT, PATCH, DELETE), чей заголовок `Origin` указывает не на этот сайт (другая схема, хост или порт — сравнивается с тем, что видит Fastify за доверенным прокси), отклоняется с 403 `CROSS_SITE_REQUEST` ещё до проверки сессии; запросы без `Origin` (не из браузера) проходят.
- В журнал пишутся только исходы: `manager signed in`, `sign-in refused` (с причиной `locked` или `invalid_credentials`), `manager signed out`, `password changed` (с числом отозванных сессий) и `password change refused` (с причиной) — всё с идентификатором менеджера; ни почта, ни пароль, ни cookie туда не попадают.

## Очередь задач

- Очередь — [pg-boss](https://pgboss.io) 12 в той же базе, схема `pgboss`. Схему ставит миграция `0003_pgboss.sql` — вывод `getConstructionPlans('pgboss')` без собственной обёртки `BEGIN … COMMIT` (её `COMMIT` завершил бы транзакцию мигратора на середине); файл создаёт `pgbossInstallSql()` из `apps/api/src/queue/pgboss-sql.ts`, руками он не правится, тест сверяет их. Очереди из реестра `apps/api/src/queue/queues.ts` создаёт и обновляет шаг миграции `dist/migrate.js` (`pnpm db:migrate`, `pnpm dev`): ни один процесс не зависит от того, какой стартовал первым. При обновлении pg-boss нужна новая custom-миграция из `getMigrationPlans()`, пропущенная через ту же `withoutTransaction()`, и новое значение `PGBOSS_SCHEMA_VERSION` — иначе worker не стартует.
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; видна в админке с части 6; вернуть в работу — `redrive`). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки (последняя неудача — уровнем error), данные задачи в журнал не пишутся. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача дольше этого срока вернётся в очередь и выполнится заново — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут и сессии — истёкшие, старше 90 дней или деактивированных менеджеров.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Backend

- `apps/api/src/main.ts` — процесс web: HTTP API на `http://127.0.0.1:3000/api`. Проверка, что он жив: `GET /api/health`; что готов обслуживать запросы (база доступна): `GET /api/health/ready` — 200 или 503 с одинаковым телом `{ status, database }`.
- `apps/api/src/worker.ts` — процесс worker: порт не открывает; выполняет задачи очереди (см. выше).
- `pnpm dev` запускает оба процесса в режиме разработки (`NODE_ENV=development`) и перезапускает тот из них, чей код изменился. Останавливать только Ctrl-C: сигнал одному лишь `pnpm` оставляет дочерние процессы работать.
- Собранный код без режима разработки: после `pnpm build` — `pnpm --filter @amin/api start` (web) и `pnpm --filter @amin/api start:worker` (worker).
- Настройки берутся из переменных окружения; при `pnpm dev` они читаются из файла `.env` в корне. Список переменных и значения по умолчанию — в `.env.example`. При неверном значении процесс не стартует и пишет, какая переменная неправильная. Если `NODE_ENV` не задан, процесс работает как в production.
- Журнал — JSON-строки в stdout (при `pnpm dev` — в читаемом виде). О запросе пишется только то, что перечислено в `apps/api/src/logging/logger.ts`: идентификатор запроса, метод, путь без строки запроса, адрес клиента, статус, время и несколько заголовков; об ошибке — класс, сообщение, стек и код. Это действует для полей `req`, `res` и `err`; другие объекты (ответы библиотек, настройки запросов) в журнал не передаются. Секреты и персональные данные нельзя передавать в пути URL и добавлять в сообщения журнала и тексты ошибок.
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/**/*.int-spec.ts` и поднимают настоящее приложение. Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  331 passed (331)`.

- [ ] **Step 3: Проверить собранный worker по всему сценарию**

Сценарий идёт на свежей базе, которую сам создаёт (имя вида `amin_test_<13 цифр>_<6 hex>` — следующий `pnpm test` удалит её через час как устаревшую); адрес базы и путь файла признака жизни передаются переменными окружения, файл `.env` не нужен. Задачу в очередь ставит короткий скрипт на pg-boss (в проекте пока нет маршрута, который это делает). Сохраните сценарий в файл вне репозитория, например `/tmp/amin-queue-smoke.sh` (без строк-ограничителей кода), и запустите `bash /tmp/amin-queue-smoke.sh` из корня репозитория после `pnpm check` (нужен собранный `dist/`):

```bash
# Waits up to 20 s for a condition, then reports and moves on instead of hanging.
wait_for() { for _ in $(seq 1 100); do eval "$1" && return 0; sleep 0.2; done; echo "timed out: $1"; return 1; }
SMOKE_DB="amin_test_$(date +%s)000_$(openssl rand -hex 3)"
docker exec amin-db-1 psql -U amin -d postgres -qc "CREATE DATABASE \"$SMOKE_DB\""
export DATABASE_URL="postgres://amin:amin@127.0.0.1:55432/$SMOKE_DB"
MIGRATE=$(pnpm db:migrate 2>&1)
echo "migrate: $(printf '%s\n' "$MIGRATE" | grep -o '"applied":[0-9]*') $(printf '%s\n' "$MIGRATE" | grep -o '"queues":[0-9]*')"
export WORKER_HEARTBEAT_FILE="$(mktemp -d)/alive"
WORKER_HEARTBEAT_MS=1000 ./node_modules/node/bin/node apps/api/dist/worker.js > smoke-worker.log 2>&1 &
WORKER=$!
wait_for "grep -q '\"msg\":\"schedules ensured\"' smoke-worker.log"
echo "started: $(grep -c '"msg":"queue started"' smoke-worker.log) handlers: $(grep -o '"queues":\[[^]]*\]' smoke-worker.log | head -1) schedules: $(grep -o '"schedules":\[[^]]*\]' smoke-worker.log)"
wait_for "[ -s '$WORKER_HEARTBEAT_FILE' ]"
echo "heartbeat file: $(cut -c1-4 "$WORKER_HEARTBEAT_FILE")…"
(cd apps/api && ../../node_modules/node/bin/node --input-type=module -e "import { PgBoss } from 'pg-boss'; const boss = new PgBoss({ connectionString: process.env.DATABASE_URL, schema: 'pgboss', migrate: false, supervise: false, schedule: false, registerInstance: false }); await boss.start(); const id = await boss.send('cleanup.run', {}); await boss.stop({ close: true }); console.log('sent', typeof id);")
wait_for "grep -q '\"msg\":\"job completed\"' smoke-worker.log"
# A run that crosses a quarter hour also gets the scheduled cleanup: count at least one.
echo "job: $(grep -o '"queue":"[^"]*","jobId":"[^"]*","attempt":1,"attempts":4' smoke-worker.log | sed -E 's/"jobId":"[^"]*"/"jobId":"…"/' | head -1) cleanup done: $([ "$(grep -c '"msg":"cleanup done"' smoke-worker.log)" -ge 1 ] && echo yes || echo no)"
kill -TERM $WORKER; wait $WORKER; echo "worker exit: $?"
ORDER=$(grep -o '"msg":"\(queue stopped\|database pool closed\|worker stopped\)"' smoke-worker.log | sed 's/"msg"://' | tr '\n' ' ')
echo "shutdown order: $ORDER"
echo "error lines: $(grep -c '"level":50' smoke-worker.log)"
rm -f smoke-worker.log; rm -rf "$(dirname "$WORKER_HEARTBEAT_FILE")"
```

Expected (построчно; `jobId` скрыт):

```
migrate: "applied":4 "queues":2
started: 1 handlers: "queues":["cleanup.run"] schedules: "schedules":["cleanup.run"]
heartbeat file: 2026…
sent string
job: "queue":"cleanup.run","jobId":"…","attempt":1,"attempts":4 cleanup done: yes
worker exit: 0
shutdown order: "worker stopped" "queue stopped" "database pool closed" 
error lines: 0
```

Если строка `timed out: …` появилась вместо ожидаемой — сценарий не дождался события за 20 секунд; это расхождение, остановитесь и сообщите.

- [ ] **Step 4: Коммит**

```bash
git add .env.example README.md
git commit -m "docs: describe the job queue and the worker heartbeat file"
```

Run: `git status --short`

Expected: пустой вывод.
