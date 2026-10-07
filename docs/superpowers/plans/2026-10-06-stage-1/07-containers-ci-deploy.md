# Этап 1, часть 7. Контейнеры, CI и деплой — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Приложение работает на сервере: один образ для web, worker, миграций и `create-admin`; Compose со всеми сервисами за Caddy с HTTPS; проверки на каждый push в GitHub Actions; выкладка после проверок на `main` — с проверкой нового образа до того, как он начнёт обслуживать, копией базы перед миграциями и автооткатом; скрипт первичной настройки сервера и инструкция. Всё, что можно проверить без сервера, проверено на этой машине и в GitHub Actions; первая выкладка на настоящий сервер — после того, как владелец даст сервер и домен (раздел 9 общего плана).

**Architecture:** `Dockerfile` (в корне) собирает весь workspace и кладёт в итоговый образ только `apps/api` с рабочими зависимостями (`pnpm deploy --prod`) и собранную админку (`/app/admin`); код принадлежит root, процесс — пользователь `node`. Пул соединений с базой получает клиентский тайм-аут запроса и TCP keep-alive (перенос из части 2). `deploy/compose.yaml` на сервере (`/opt/amin`): `db` (PostgreSQL 18.6, том), `migrate` (разовый шаг), `web` и `worker` (проверки здоровья: готовность web и свежесть файла признака жизни worker), `caddy` — единственный открытый наружу сервис (80, 443). Caddy собирается со своим модулем ограничения частоты (`deploy/caddy.Dockerfile`), конфигурация — `deploy/caddy/Caddyfile`. `deploy/deploy.sh` выкладывает релиз под блокировкой и не прерывается обрывом SSH: принимает файлы релиза из `incoming/`, проверяет Caddyfile, скачивает недостающие образы, делает копию базы, применяет миграции, поднимает новые web и worker рядом с работающими и переключает только если они здоровы — иначе релиз отклоняется и его файлы возвращаются прежними; если после переключения они не стали здоровыми — возврат прежнего образа; Caddy пересоздаётся, когда изменилась его конфигурация. `.github/workflows/ci.yml` — на каждый push `pnpm check`, `scripts/e2e-smoke.sh` (собранный сервер в Chrome), сборка обоих образов и запуск образа приложения; `.github/workflows/deploy.yml` — после успешного CI на `main` задача `publish` пушит образы в GitHub Container Registry (только последний коммит `main`), задача `deploy` (окружение `production`, токен только на чтение) запускает на сервере `deploy.sh`, если сервер настроен (`DEPLOY_HOST`). `deploy/setup-server.sh` готовит свежий Ubuntu 26.04.

**Tech Stack:** то же, что в частях 1–6, плюс Docker (образ `node:24.21.0-bookworm-slim`), Docker Compose 2.40 (пакет Ubuntu `docker-compose-v2`), Caddy 2.11.7 с `github.com/mholt/caddy-ratelimit` v0.1.0, GitHub Actions (`actions/checkout` v7.0.1, `pnpm/action-setup` v6.1.0, `actions/setup-node` v7.0.0, `docker/setup-buildx-action` v4.4.1, `docker/login-action` v4.6.0, `docker/build-push-action` v7.4.0 — закреплены по хешу коммита), GitHub Container Registry. Проверочные инструменты (не зависимости проекта): `koalaman/shellcheck:stable`, `rhysd/actionlint:latest` в Docker.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 3 (сервер: один VPS Hetzner, Docker Compose), 12 (безопасность), 13 (эксплуатация). Общий план этапа: `docs/superpowers/plans/2026-10-06-stage-1/README.md` — раздел 5 «Часть 7» и все строки «Учесть … часть 7» (перезапись `X-Request-Id`, закрытый порт web, `stop_grace_period`, `NODE_ENV`/`HOST`, ограничение журналов, сроки Caddy, keep-alive 60 с, ограничение частоты для `/api/auth/*`, `UV_THREADPOOL_SIZE`, проверка worker по времени изменения файла, Chrome в CI, своя учётная запись на прогон e2e).

**Откуда взят код плана.** Как и в частях 1–6: весь код собран в черновой копии задача за задачей, после каждой `pnpm check` завершался с кодом 0; образ, стек, выкладка (в том числе сломанный релиз, откат и восстановление копии базы) проверены на этой машине в Docker; `setup-server.sh` и первая выкладка проверены в контейнере Ubuntu 26.04 с systemd (пакеты Docker и Compose из Ubuntu, `ufw`); CI-workflow проверен на GitHub во временной ветке (`check` и `images` — успешно, 483 теста, сценарий в Chrome — 3 из 3, образ запускается на раннере). Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите.

**Решения части 7** (спецификация их не задаёт; выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Образ | один на все роли; `node:24.21.0-bookworm-slim`; в образе только `apps/api` с рабочими зависимостями и `/app/admin`; код принадлежит root, процесс — `node`; `NODE_ENV=production`, `HOST=0.0.0.0`, `ADMIN_DIST_DIR=/app/admin`, `UV_THREADPOOL_SIZE=8` | `Dockerfile` |
| Пул соединений | клиентский тайм-аут запроса 20 с (на 5 с больше `statement_timeout`), TCP keep-alive через 10 с тишины; у мигратора — только keep-alive (миграция бывает долгой) | `db/client.ts`, `db/migrate.ts` |
| Реестр | GitHub Container Registry: `ghcr.io/kubatbek-a/amintravel:<коммит>` и `ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0`; сервер скачивает образы токеном задачи `deploy` (только чтение пакетов) во временную папку настроек Docker, которая удаляется при любом исходе — долгоживущего токена на сервере нет | `deploy.yml` |
| Секреты выкладки | `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_SSH_KEY` — переменная и секреты окружения `production`, доступного только `main`; сборка (`packages: write`) и выкладка (`packages: read`) — разные задачи | `deploy.yml`, README |
| Caddy | HTTPS (Let's Encrypt), HTTP только перенаправляет; свой `X-Request-Id` и `X-Forwarded-*`; keep-alive к web 60 с; заголовки 10 с, тело 60 с, простой 2 мин; пока web перезапускается — до 30 с повторов соединения вместо 502; `/api/auth/login` и `/api/auth/password` — 30 запросов в минуту с адреса (`caddy-ratelimit`), ответ 429 в формате ошибки API; `admin off`; конфигурация — папкой `caddy/`, пересоздание контейнера при её изменении (`CADDY_CONFIG_SHA`) | `caddy/Caddyfile`, `caddy.Dockerfile`, `compose.yaml` |
| Порты и сеть | наружу только Caddy (80, 443, 443/udp); web, worker, db — во внутренней сети Compose (IPv4); в DNS только запись A, без AAAA — иначе все клиенты IPv6 были бы для приложения одним адресом | `compose.yaml`, `setup-server.sh` |
| Контейнеры приложения | файловая система только для чтения (кроме `/tmp`), `cap_drop: ALL`, `no-new-privileges`; у PostgreSQL `shm_size` 256 МБ | `compose.yaml` |
| Проверки здоровья | web — `GET /api/health/ready` (тайм-аут 8 с, 3 промаха); worker — файл признака жизни моложе 60 с; db — `pg_isready` | `compose.yaml` |
| Остановка | `stop_grace_period`: web и worker 20 с, db 60 с; журналы контейнеров — 5 файлов по 10 МБ | `compose.yaml` |
| Выкладка | блокировка (вторая — код 75), игнор обрыва SSH, журнал `deploy.log` → файлы из `incoming/` (прежние — в `previous/`) → проверка Caddyfile → недостающие образы → копия базы (`pg_dump --format=custom` через `.partial`, 7 последних, отказ без места на две) → миграции → новые web и worker рядом с работающими (до 90 с на здоровье; останавливаются мягко; после отказа прежний worker перезапускается и пишет свои расписания) → переключение (до 120 с) → иначе откат образа и файлов; при любой другой неудаче файлы тоже возвращаются; образы записываются в `.env`; Caddy пересоздаётся при изменении (не поднялся — код 3); лишние и неименованные образы удаляются (новый и прежний остаются); ручной откат на образ, который уже на сервере, — без реестра; сервис `db` выкладка не пересоздаёт | `deploy.sh` |
| Миграции | только добавляющие; удаление и переименование — в два релиза (прежний релиз должен работать на новой схеме) | README |
| CI | на каждый push (pull request из этих же веток повторно не проверяется): `pnpm check` с PostgreSQL в сервис-контейнере, `scripts/e2e-smoke.sh` в Chrome раннера (ошибки консоли, кроме `status of 401`, — провал), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки); тайм-ауты интеграционных тестов подняты (15 с тест, 30 с хук): создание базы на раннере GitHub медленнее; адрес тестового сервера базы проверяется до использования (ошибка разбора адреса содержала бы пароль) | `ci.yml`, `apps/api/vitest.config.ts`, `global-setup.ts` |
| Деплой | после успешного CI на `main` (`workflow_run`), по одному, без отмены идущего; только если коммит всё ещё последний в `main`; без `DEPLOY_HOST` только собирает и публикует образы; SSH с keep-alive | `deploy.yml` |
| Сервер | Ubuntu 26.04, пакеты Ubuntu `docker.io` и `docker-compose-v2` (`live-restore`, ограничение журналов), `ufw` (22, 80, 443), автоматические обновления безопасности с перезагрузкой в 22:30 UTC (часовой пояс сервера — UTC), swap 2 ГБ, пользователь `deploy` в группе `docker`, ключ для GitHub Actions создаётся на сервере, печатается и удаляется (до этого повторный запуск печатает его снова), ключи хоста — из файлов `/etc/ssh`; вход по паролю отключается, если у root уже есть ключ, иначе — громкое предупреждение | `setup-server.sh` |
| Локальная проверка | тот же `compose.yaml` с проектом `amin-local`, портами 8080/8443 и `DOMAIN=localhost` (тестовый сертификат Caddy); `E2E_IGNORE_HTTPS_ERRORS=1` только для неё | README, `playwright.config.ts` |
| Не входит | резервные копии во внешнее хранилище по расписанию, Sentry, внешний мониторинг (спецификация, раздел 13) — этап 2; копии перед каждой выкладкой хранятся на сервере; режим проверки worker без задач, закрепление базовых образов по хешу, ограничения памяти контейнеров, решение `abortOnError` для обеих ролей — этап 2 (раздел 5 общего плана) | — |

**Сколько тестов проходит после каждой задачи:** все пять задач — `Tests  483 passed (483)` в `Test Files  43 passed (43)` (часть 7 не добавляет тестов в `pnpm test`, только меняет `client.spec.ts`: её проверки — сценарии шагов).

**Часть готова, когда** все пять задач закоммичены, `pnpm check` завершается с кодом 0, проверки шагов (образ, стек, выкладка, CI-файлы, скрипт сервера) дают указанный вывод, а первый прогон CI на GitHub после слияния — успешный. Выкладка на настоящий сервер и HTTPS по домену — первый запуск по инструкции README, когда владелец даст сервер и домен.

## Global Constraints

Правила частей 1–6 (разделы Global Constraints их планов) действуют полностью. К ним добавляются:

1. **Секреты не попадают ни в образ, ни в Git, ни в журналы CI.** `.dockerignore` пропускает в контекст сборки только нужные файлы (не `.env`, не `connections.md`); пароль базы — только в `/opt/amin/.env` на сервере (права 600); токен реестра — только токен запуска workflow.
2. **Версии закреплены:** базовые образы по точной версии, действия GitHub по хешу коммита, модуль Caddy по версии.
3. **Наружу открыт только Caddy.** Порт web не публикуется: backend доверяет заголовкам `X-Forwarded-*` от частной сети.
4. **Сломанный релиз не начинает обслуживать:** `deploy.sh` переключает web и worker только после того, как новые экземпляры стали здоровыми рядом с работающими; одна выкладка за раз; обрыв SSH её не прерывает; при любой неудаче файлы релиза возвращаются прежними.
5. **Ключ сервера и токен реестра — минимальные права:** секреты выкладки — только в окружении `production` (только `main`); серверу передаётся токен только на чтение пакетов, в удаляемую папку настроек Docker.
6. **Проверки на этой машине не трогают базу разработки:** стек — проект `amin-local` (или `amin-deploycheck`), свои тома и порты; база разработки — проект `amin`.

## Review Focus

1. **Выкладка и откат:** сломанный релиз отклоняется до переключения, работающий не затронут; сбой после переключения возвращает прежний образ; копия базы перед миграциями; новый Caddyfile применяется, сломанный отклоняется; обрыв вывода не прерывает выкладку; вторая выкладка одновременно — код 75; ручной откат без реестра. Проверка: Task 3, `deploy-check.sh` (в контейнере Ubuntu 26.04, как на сервере).
2. **Безопасность:** что попадает в образ и в контекст сборки, владелец кода и пользователь процесса, файловая система только для чтения, открытые порты, подделанные `X-Forwarded-*`, токен реестра на сервере, ключ GitHub Actions в окружении `production`, вход по паролю, права `.env`, `X-Request-Id`, ограничение частоты. Проверки: Task 1, `image-check.sh`; Task 2, `stack-check.sh`; Task 5, `server-check.sh`.
3. **Поведение на настоящем HTTPS:** cookie `Secure`, проверка `Origin` за прокси, сценарий в браузере через Caddy. Проверка: Task 2, `stack-check.sh` (e2e — 3 из 3).
4. **CI:** то, что запускается в GitHub, совпадает с тем, что проверено здесь; workflow деплоя ничего не делает без `DEPLOY_HOST`; один деплой за раз. Проверка: Task 4, actionlint; прогон на GitHub во временной ветке.
5. **Сервер и инструкция:** первичная настройка (повторный запуск, ключ печатается один раз и не остаётся на сервере), первая выкладка от пользователя `deploy`, первый администратор, журналы, ручной откат, восстановление копии базы (проверено: в пересозданную базу). Task 5, `server-check.sh`.

---

### Task 1: Образ приложения


Один образ для web, worker, миграций и `create-admin`; контекст сборки — только нужные файлы; клиентский тайм-аут запроса и TCP keep-alive у соединений с базой.

**Files:**
- Create: `Dockerfile`
- Create: `.dockerignore`
- Modify: `apps/api/src/db/client.ts` (весь файл: `QUERY_TIMEOUT_MS`, `KEEP_ALIVE_INITIAL_DELAY_MS`, `poolConfig`)
- Modify: `apps/api/src/db/client.spec.ts` (весь файл)
- Modify: `apps/api/src/db/migrate.ts` (весь файл: keep-alive мигратора)

**Interfaces:**
- Consumes (части 1–6): скрипты сборки пакетов, `dist/main.js`, `dist/worker.js`, `dist/migrate.js`, `dist/create-admin.js`, `apps/api/drizzle/`, сборка админки `apps/admin/dist`, переменная `ADMIN_DIST_DIR`.
- Produces: образ, где `WORKDIR` — `/app/api` (`dist`, `drizzle`, `node_modules` с рабочими зависимостями и `@amin/contracts`, владелец root), `/app/admin` — собранная админка; команда по умолчанию `node dist/main.js`; `QUERY_TIMEOUT_MS` (20 000), `KEEP_ALIVE_INITIAL_DELAY_MS` (10 000) в `poolConfig`.

- [ ] **Step 1: Написать файлы**

Создайте `.dockerignore`:

```gitignore
# Everything not needed to build the image stays out of the build context: smaller, faster, and
# no secrets (.env, connections.md) can end up in a layer.
**
!package.json
!pnpm-lock.yaml
!pnpm-workspace.yaml
!tsconfig.base.json
!tsconfig.json
!apps/api/package.json
!apps/api/tsconfig*.json
!apps/api/src/**
!apps/api/drizzle/**
!apps/admin/package.json
!apps/admin/tsconfig.json
!apps/admin/index.html
!apps/admin/vite.config.ts
!apps/admin/public/**
!apps/admin/src/**
!packages/contracts/package.json
!packages/contracts/tsconfig*.json
!packages/contracts/src/**
**/*.spec.ts
**/*.spec.tsx
apps/admin/src/test/**
```

Создайте `Dockerfile`:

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
# web; the other roles override the command: node dist/worker.js | dist/migrate.js | dist/create-admin.js
CMD ["node", "dist/main.js"]
```

Замените содержимое `apps/api/src/db/client.spec.ts` целиком на:

```ts
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import {
  CONNECTION_TIMEOUT_MS,
  connectionStillUsable,
  IDLE_TIMEOUT_MS,
  KEEP_ALIVE_INITIAL_DELAY_MS,
  poolConfig,
  QUERY_TIMEOUT_MS,
  STATEMENT_TIMEOUT_MS,
} from './client.js';

describe('poolConfig', () => {
  it('spells out every limit of the pool', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
      DATABASE_POOL_MAX: '4',
    });

    expect(poolConfig(config, 'amin-web')).toEqual({
      connectionString: 'postgres://amin:amin@127.0.0.1:55432/amin',
      application_name: 'amin-web',
      max: 4,
      idleTimeoutMillis: IDLE_TIMEOUT_MS,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
      statement_timeout: STATEMENT_TIMEOUT_MS,
      query_timeout: QUERY_TIMEOUT_MS,
      keepAlive: true,
      keepAliveInitialDelayMillis: KEEP_ALIVE_INITIAL_DELAY_MS,
    });
  });

  it('keeps the limits in the range a small server can afford', () => {
    expect(STATEMENT_TIMEOUT_MS).toBe(15_000);
    expect(CONNECTION_TIMEOUT_MS).toBe(5_000);
    expect(IDLE_TIMEOUT_MS).toBe(30_000);
    expect(QUERY_TIMEOUT_MS).toBe(20_000);
    expect(KEEP_ALIVE_INITIAL_DELAY_MS).toBe(10_000);
  });
});

describe('connectionStillUsable', () => {
  const pgError = (code: string): Error =>
    Object.assign(new pg.DatabaseError('boom', 0, 'error'), { code });

  it('is true for an error PostgreSQL answered over a working connection', () => {
    expect(connectionStillUsable(pgError('23505'))).toBe(true);
    expect(connectionStillUsable(pgError('57014'))).toBe(true);
  });

  it('is false for connection failures and server shutdowns', () => {
    expect(connectionStillUsable(pgError('08006'))).toBe(false);
    expect(connectionStillUsable(pgError('57P01'))).toBe(false);
  });

  it('is false for anything that is not a PostgreSQL error', () => {
    expect(connectionStillUsable(new Error('socket hang up'))).toBe(false);
    expect(connectionStillUsable(undefined)).toBe(false);
  });

  it('finds the PostgreSQL error behind a wrapping error', () => {
    const wrapped = new Error('Failed query', { cause: pgError('23514') });

    expect(connectionStillUsable(wrapped)).toBe(true);
  });
});
```

Замените содержимое `apps/api/src/db/client.ts` целиком на:

```ts
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { AppConfig } from '../config/config.js';
import { findPgError } from './errors.js';
import * as schema from './schema.js';

export type Schema = typeof schema;
/** The typed query builder: `db.query.managers.findFirst(...)`, `db.insert(managers)...`. */
export type Db = NodePgDatabase<Schema>;
/** What a transaction callback receives: `withTransaction(pool, async (tx) => ...)`. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Longest a single statement of the application may run; the migrator does not use the pool. */
export const STATEMENT_TIMEOUT_MS = 15_000;
/** How long `pool.connect()` waits for a connection before failing instead of waiting forever. */
export const CONNECTION_TIMEOUT_MS = 5_000;
/** Idle connections are closed after this, so a quiet process does not hold its whole pool. */
export const IDLE_TIMEOUT_MS = 30_000;
/**
 * How long the client waits for any answer to a query. `statement_timeout` is enforced by the
 * server, so it cannot help when the server stops answering (a stalled disk, a connection half-open
 * after a network event): this bound does. A little longer than the server's own limit, so a slow
 * statement still ends with the server's error, not this one.
 */
export const QUERY_TIMEOUT_MS = STATEMENT_TIMEOUT_MS + 5_000;
/** TCP keep-alive probes start after this much silence, so a dead peer is noticed. */
export const KEEP_ALIVE_INITIAL_DELAY_MS = 10_000;

/**
 * Every pool option spelled out, so nothing depends on a library default. `statement_timeout`
 * and `application_name` are sent at connection start and so apply to every session of the pool.
 */
export function poolConfig(config: AppConfig, applicationName: string): pg.PoolConfig {
  return {
    connectionString: config.DATABASE_URL,
    application_name: applicationName,
    max: config.DATABASE_POOL_MAX,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
    keepAlive: true,
    keepAliveInitialDelayMillis: KEEP_ALIVE_INITIAL_DELAY_MS,
  };
}

/**
 * One pool per process. `onError` receives errors of idle connections (a server restart, for
 * example); without a listener such an error would crash the process.
 */
export function createPool(
  config: AppConfig,
  applicationName: string,
  onError: (error: Error) => void,
): pg.Pool {
  const pool = new pg.Pool(poolConfig(config, applicationName));
  pool.on('error', onError);
  // A connection that fails while checked out (inside a transaction, for example) reports the
  // error to the pending query. Without a listener of its own it would also be an unhandled
  // 'error' event, which ends the process. The pool discards the broken connection on release.
  pool.on('connect', (client) => {
    client.on('error', () => undefined);
  });
  return pool;
}

export function createDb(pool: pg.Pool): Db {
  return drizzle({ client: pool, schema });
}

/**
 * Runs `work` in one transaction and always returns the connection to the pool.
 *
 * Use this instead of `db.transaction()`: drizzle-orm 0.45 checks a connection out of the pool
 * and sends `BEGIN` before its own try/finally, so a connection that fails at that moment (a
 * server restart during traffic) is never released and the pool shrinks for good. Here the
 * connection is taken explicitly and released in every case; the pool discards a broken one.
 */
export async function withTransaction<T>(pool: pg.Pool, work: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let workError: unknown;
  let failure: unknown;
  try {
    return await drizzle({ client, schema }).transaction(async (tx) => {
      try {
        return await work(tx);
      } catch (error) {
        workError = error;
        throw error;
      }
    });
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    // The connection stays usable after an error of `work` itself (Drizzle rolled back and
    // rethrew it) or after an error PostgreSQL answered (a constraint violation). After anything
    // else — a lost connection most of all — it may not be, and the pool only learns that from
    // the release: a dead connection handed out again would fail one more query.
    const usable = failure === undefined || failure === workError || connectionStillUsable(failure);
    client.release(usable ? undefined : toError(failure));
  }
}

/** True for errors PostgreSQL answered over a working connection, i.e. not connection failures. */
export function connectionStillUsable(error: unknown): boolean {
  const code = findPgError(error)?.code;
  return code !== undefined && !code.startsWith('08') && !code.startsWith('57P');
}

const toError = (value: unknown): Error =>
  value instanceof Error ? value : new Error(String(value));
```

Замените содержимое `apps/api/src/db/migrate.ts` целиком на:

```ts
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { KEEP_ALIVE_INITIAL_DELAY_MS } from './client.js';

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
    // A dead server is noticed (no query timeout here: a migration may legitimately be long).
    keepAlive: true,
    keepAliveInitialDelayMillis: KEEP_ALIVE_INITIAL_DELAY_MS,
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

- [ ] **Step 2: Собрать образ**

Run: `docker build -t amin:local .`

Expected: код выхода 0 (первая сборка — около минуты).

- [ ] **Step 3: Проверить образ**

Нужна база разработки (`pnpm db:up`). Сценарий создаёт свою базу (имя вида `amin_test_<13 цифр>_<6 hex>` — её удалит очистка устаревших тестовых баз). Сохраните его в файл вне репозитория, например `/tmp/amin-image-check.sh` (без строк-ограничителей кода), и запустите `bash /tmp/amin-image-check.sh` из корня репозитория:

```bash
# The application image on its own: contents, user, migrations and the web role against a fresh
# database of the development server, a graceful stop. Run from the repository root after
# `docker build -t amin:local .`.
set -u
docker run --rm amin:local sh -c 'echo "user: $(id -un)"; echo "env: $NODE_ENV $HOST $ADMIN_DIST_DIR $UV_THREADPOOL_SIZE"; echo "admin: $(ls /app/admin | tr "\n" " ")"; echo "dev dependencies: $(test -d node_modules/vitest && echo yes || echo no)"; echo "tsbuildinfo: $(ls dist | grep -c tsbuildinfo)"; echo "code owner: $(stat -c %U dist/main.js), writable by the process: $(touch dist/x 2>/dev/null && echo yes || echo no)"'
DB="amin_test_$(date +%s)000_$(openssl rand -hex 3)"
docker exec amin-db-1 psql -U amin -d postgres -qc "CREATE DATABASE \"$DB\""
URL="postgres://amin:amin@host.docker.internal:55432/$DB"
echo "migrate: $(docker run --rm -e DATABASE_URL="$URL" amin:local node dist/migrate.js 2>&1 | grep -o '"applied":[0-9]*')"
docker run -d --name amin-image-check -e DATABASE_URL="$URL" -p 127.0.0.1:3200:3000 amin:local >/dev/null
for _ in $(seq 1 50); do curl -sf -o /dev/null http://127.0.0.1:3200/api/health/ready && break; sleep 0.2; done
echo "ready: $(curl -s http://127.0.0.1:3200/api/health/ready)"
echo "page: $(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3200/managers)"
echo "admin served: $(docker logs amin-image-check 2>&1 | grep -c '"msg":"admin panel served from /app/admin"')"
docker stop -t 20 amin-image-check >/dev/null
echo "stop exit: $(docker inspect amin-image-check --format '{{.State.ExitCode}}')"
echo "error lines: $(docker logs amin-image-check 2>&1 | grep -c '"level":50')"
docker rm amin-image-check >/dev/null
```

Expected (построчно):

```
user: node
env: production 0.0.0.0 /app/admin 8
admin: assets favicon.svg index.html 
dev dependencies: no
tsbuildinfo: 0
code owner: root, writable by the process: no
migrate: "applied":4
ready: {"status":"ok","database":"ok"}
page: 200 text/html; charset=utf-8
admin served: 1
stop exit: 0
error lines: 0
```

- [ ] **Step 4: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  483 passed (483)`.

- [ ] **Step 5: Коммит**

```bash
git add Dockerfile .dockerignore apps/api/src/db
git commit -m "build: one container image for web, worker, migrations and create-admin; client timeouts for the database pool"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Стек для сервера: Caddy, web, worker, миграции, PostgreSQL


Compose для сервера, Caddy со своим модулем ограничения частоты и его конфигурация, пример `.env` сервера; Playwright может принять тестовый сертификат локальной проверки.

**Files:**
- Create: `deploy/compose.yaml`
- Create: `deploy/caddy/Caddyfile`
- Create: `deploy/caddy.Dockerfile`
- Create: `deploy/env.example`
- Modify: `apps/admin/playwright.config.ts` (весь файл: `ignoreHTTPSErrors` по `E2E_IGNORE_HTTPS_ERRORS=1`)

**Interfaces:**
- Consumes (Task 1): образ приложения; (части 1–4): `GET /api/health/ready`, `WORKER_HEARTBEAT_FILE`, доверие к `X-Forwarded-*` от частной сети, `X-Request-Id`.
- Produces: `compose.yaml` (проект `amin`; сервисы `db`, `migrate`, `web`, `worker`, `caddy`; переменные `APP_IMAGE`, `CADDY_IMAGE`, `CADDY_CONFIG_SHA`, `DOMAIN`, `POSTGRES_PASSWORD`, `LOG_LEVEL`, `HTTP_PORT`, `HTTPS_PORT`; папка `caddy/` монтируется в `/etc/caddy`); образ Caddy с модулем `http.handlers.rate_limit`; `caddy/Caddyfile` на `{$DOMAIN}`.

- [ ] **Step 1: Написать файлы**

Создайте `deploy/caddy.Dockerfile`:

```text
# Caddy with one extra module: rate limiting (sign-in and password change, see Caddyfile).
# Both versions pinned; raising them is a deliberate change like any dependency update.
FROM caddy:2.11.7-builder AS builder
RUN xcaddy build v2.11.7 --with github.com/mholt/caddy-ratelimit@v0.1.0

FROM caddy:2.11.7
COPY --from=builder /usr/bin/caddy /usr/bin/caddy
```

Создайте `deploy/caddy/Caddyfile`:

```text
# The only service reachable from outside: HTTPS (certificates from Let's Encrypt, renewed by
# Caddy), HTTP only to redirect. Everything goes to the web process; it serves both the API and
# the admin panel.
{
	# Nothing reconfigures Caddy at runtime: no admin endpoint inside the container either.
	admin off
	order rate_limit before reverse_proxy
	servers {
		timeouts {
			# A client must send its headers within 10 s and its body within 60 s (the backend's
			# own limit); a connection idle for 2 minutes is closed.
			read_header 10s
			read_body 60s
			idle 2m
		}
	}
}

{$DOMAIN} {
	encode zstd gzip

	# Sign-in and password change cost ~250 ms of CPU each (scrypt). The backend limits failures
	# per email and per address; this limits the raw rate per address before any hashing happens.
	@auth path /api/auth/login /api/auth/password
	rate_limit @auth {
		zone auth_per_address {
			key {remote_host}
			events 30
			window 1m
		}
	}

	reverse_proxy web:3000 {
		# The request id is ours, never the client's: the backend logs it and returns it.
		header_up X-Request-Id {http.request.uuid}
		# While a deploy replaces web (a few seconds), a request waits for it instead of getting
		# 502: a connection that cannot be opened has sent nothing, so any method may be retried.
		lb_try_duration 30s
		lb_try_interval 250ms
		transport http {
			# Below the backend's 72 s keep-alive timeout: Caddy never reuses a connection the
			# backend is about to close (that would answer a POST with 502).
			keepalive 60s
		}
	}

	# The rate limit answers in the API's error shape, so the admin panel shows its own message
	# for too many attempts (the backend's 429 has the same code).
	handle_errors 429 {
		header Content-Type application/json
		respond `{"statusCode":429,"code":"TOO_MANY_ATTEMPTS","message":"Too many requests"}` 429
	}
}
```

Создайте `deploy/compose.yaml`:

```yaml
# Production stack on the server (/opt/amin): Caddy in front, web and worker from the application
# image, migrations as a one-off step before them, PostgreSQL with its data in a volume.
# Values come from /opt/amin/.env (see deploy/env.example); `deploy.sh` sets APP_IMAGE.
name: amin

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
  environment:
    DATABASE_URL: postgres://amin:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is not set}@db:5432/amin
    LOG_LEVEL: ${LOG_LEVEL:-info}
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
      DATABASE_URL: postgres://amin:${POSTGRES_PASSWORD}@db:5432/amin
      LOG_LEVEL: ${LOG_LEVEL:-info}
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

Создайте `deploy/env.example`:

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
```

Замените содержимое `apps/admin/playwright.config.ts` целиком на:

```ts
import { defineConfig } from '@playwright/test';

/**
 * Browser checks of the built panel served by the built API. They need a running server and an
 * account, so `pnpm check` does not run them: the scenario in the README (and CI, part 7) starts
 * both and passes E2E_BASE_URL, E2E_EMAIL and E2E_PASSWORD.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 30_000,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100',
    // The Chrome installed on the machine: nothing to download.
    channel: 'chrome',
    headless: true,
    locale: 'ru-RU',
    // The local production stack (deploy/compose.yaml on localhost) serves Caddy's own test
    // certificate; only that check sets this. Never for a real domain.
    ignoreHTTPSErrors: process.env.E2E_IGNORE_HTTPS_ERRORS === '1',
  },
});
```

- [ ] **Step 2: Собрать образ Caddy**

Run: `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy && docker run --rm amin-caddy:local caddy list-modules | grep rate_limit && docker run --rm -e DOMAIN=localhost -v "$PWD/deploy/caddy:/etc/caddy:ro" amin-caddy:local caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | grep -c 'Valid configuration'`

Expected: код выхода 0 (первая сборка — около двух минут), строки `http.handlers.rate_limit` и `1`.

- [ ] **Step 3: Проверить стек на этой машине**

Нужны образы `amin:local` (Task 1) и `amin-caddy:local`, установленный Google Chrome и свободные порты 8080 и 8443. Сценарий поднимает весь стек под именем проекта `amin-local` (база разработки, проект `amin`, не затрагивается), проверяет HTTPS, прогоняет `pnpm e2e` через Caddy, затем ограничение частоты, останавливает и удаляет стек вместе с его томами. Сохраните его в `/tmp/amin-stack-check.sh` и запустите `bash /tmp/amin-stack-check.sh` из корня репозитория:

```bash
# The production stack (deploy/compose.yaml) on this machine: project amin-local, ports 8080/8443,
# Caddy's own test certificate for localhost. Needs the images amin:local and amin-caddy:local.
# Run from the repository root.
set -u
ENV_FILE=$(mktemp /tmp/amin-local-env.XXXXXX)
printf 'DOMAIN=localhost\nPOSTGRES_PASSWORD=localcheck123\nAPP_IMAGE=amin:local\nCADDY_IMAGE=amin-caddy:local\nHTTP_PORT=8080\nHTTPS_PORT=8443\n' >"$ENV_FILE"
stack() { docker compose -p amin-local --env-file "$ENV_FILE" -f deploy/compose.yaml "$@"; }
stack up -d --wait >/dev/null 2>&1
echo "read-only app: $(docker exec amin-local-web-1 sh -c 'touch /app/x 2>/dev/null && echo writable || echo yes')"
echo "services: $(stack ps --format '{{.Service}}={{.Health}}' | sort | tr '\n' ' ')"
headers=$(curl -sk -D - -o /dev/null https://localhost:8443/api/health/ready)
echo "ready: $(curl -sk https://localhost:8443/api/health/ready)"
echo "no-store: $(printf '%s' "$headers" | grep -ci '^cache-control: no-store')"
echo "hsts: $(printf '%s' "$headers" | grep -ci '^strict-transport-security:')"
echo "client request id replaced: $(curl -sk -H 'X-Request-Id: forged-by-client' -D - -o /dev/null https://localhost:8443/api/health | grep -i '^x-request-id:' | grep -vc forged-by-client)"
echo "page: $(curl -sk -o /dev/null -w '%{http_code} %{content_type}' https://localhost:8443/managers)"
# A client that forges the forwarding headers to pass the Origin check as another site: Caddy
# replaces them with what it saw, so the backend still refuses the cross-site request.
echo "forged forwarding headers: $(curl -sk -o /dev/null -w '%{http_code}' -X POST -H 'Origin: https://evil.example' -H 'X-Forwarded-Host: evil.example' -H 'X-Forwarded-Proto: https' -H 'X-Forwarded-For: 203.0.113.9' https://localhost:8443/api/auth/logout)"
echo "http: $(curl -s -o /dev/null -w '%{http_code}' http://localhost:8080/)"
CREATED=$(stack run --rm --no-deps migrate node dist/create-admin.js --email "stack-$(date +%s)@example.com" --name "Stack Admin" 2>&1)
EMAIL=$(printf '%s\n' "$CREATED" | sed -n 's/^Administrator created: //p')
PASSWORD=$(printf '%s\n' "$CREATED" | sed -n 's/^Password (shown once, must be changed at first login): //p')
E2E_BASE_URL=https://localhost:8443 E2E_IGNORE_HTTPS_ERRORS=1 E2E_EMAIL="$EMAIL" E2E_PASSWORD="$PASSWORD" pnpm e2e >/tmp/amin-stack-e2e.log 2>&1
echo "e2e exit: $? $(grep -oE '[0-9]+ passed' /tmp/amin-stack-e2e.log)"
# Last, after the browser run: both sign-in paths share one limit per address.
# 35 requests to a rate-limited path without a session: the backend answers 401 without hashing
# anything; Caddy lets at most 30 through in a minute and answers the rest itself with 429, so the
# last five are always 429 (how many 401 come first depends on the sign-ins just before).
codes=$(for _ in $(seq 1 35); do curl -sk -o /dev/null -w '%{http_code} ' -X POST -H 'content-type: application/json' -d '{}' https://localhost:8443/api/auth/password; done)
echo "rate limit, codes seen: $(printf '%s' "$codes" | tr ' ' '\n' | sort -u | tr '\n' ' ')"
echo "rate limit, last five: $(printf '%s' "$codes" | awk '{print $31,$32,$33,$34,$35}')"
echo "rate limit answer: $(curl -sk -X POST -H 'content-type: application/json' -d '{}' https://localhost:8443/api/auth/password)"
stack stop >/dev/null 2>&1
echo "stop: $(for s in web worker db caddy; do printf '%s=%s ' "$s" "$(docker inspect "amin-local-$s-1" --format '{{.State.ExitCode}}')"; done)"
echo "error lines: $(docker logs amin-local-web-1 2>&1 | grep -c '"level":50') $(docker logs amin-local-worker-1 2>&1 | grep -c '"level":50')"
stack down -v >/dev/null 2>&1
rm -f "$ENV_FILE" /tmp/amin-stack-e2e.log
```

Expected (построчно):

```
read-only app: yes
services: caddy= db=healthy web=healthy worker=healthy 
ready: {"status":"ok","database":"ok"}
no-store: 1
hsts: 1
client request id replaced: 1
page: 200 text/html; charset=utf-8
forged forwarding headers: 403
http: 308
e2e exit: 0 3 passed
rate limit, codes seen: 401 429 
rate limit, last five: 429 429 429 429 429
rate limit answer: {"statusCode":429,"code":"TOO_MANY_ATTEMPTS","message":"Too many requests"}
stop: web=0 worker=0 db=0 caddy=0 
error lines: 0 0
```

`caddy=` пустое: у Caddy нет своей проверки здоровья. Если сценарий запускается повторно меньше чем через минуту, первые запросы к `/api/auth/*` могут получить 429 — подождите минуту.

- [ ] **Step 4: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  483 passed (483)`.

- [ ] **Step 5: Коммит**

```bash
git add deploy apps/admin/playwright.config.ts
git commit -m "build: the production stack — Caddy with HTTPS and rate limiting, web, worker, migrations, PostgreSQL"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Скрипт выкладки


`deploy.sh`: копия базы, миграции, проверка нового релиза рядом с работающим, переключение, откат.

**Files:**
- Create: `deploy/deploy.sh` (исполняемый)

**Interfaces:**
- Consumes (Task 2): `compose.yaml`, `caddy/Caddyfile`, `.env` сервера (`POSTGRES_PASSWORD`, `APP_IMAGE`, `CADDY_IMAGE`, `DOMAIN`).
- Produces: `deploy.sh <образ приложения> [<образ Caddy>]` (из `/opt/amin/incoming/` — принимает файлы релиза; из `/opt/amin` — работает с текущими); переменные `COMPOSE_PROJECT_NAME` (по умолчанию `amin`), `PULL_CADDY` (`0` — не скачивать образ Caddy заново), `CANDIDATE_TIMEOUT` (90), `SWITCH_TIMEOUT` (120); коды выхода: 0 — новый релиз обслуживает, 75 — идёт другая выкладка, 3 — новый релиз обслуживает, но Caddy не поднялся с новой конфигурацией, иначе — обслуживает прежний со своими файлами (файлы возвращаются при любой неудаче); `deploy.log`, `.deploy.lock`, `previous/`, копии базы в `backups/before-<время>.dump`.

- [ ] **Step 1: Написать скрипт**

Создайте `deploy/deploy.sh`:

```bash
#!/usr/bin/env bash
# Deploys one release on the server:  deploy.sh <application image> [<caddy image>]
#
# The workflow uploads the release's compose.yaml, caddy/Caddyfile and deploy.sh into
# /opt/amin/incoming/ and runs incoming/deploy.sh; by hand (a manual rollback) it is
# /opt/amin/deploy.sh <image that is already on the server>.
#
#   1. one deploy at a time (a lock); a dropped SSH session does not stop it (hang-ups and broken
#      pipes are ignored, everything goes to deploy.log too);
#   2. takes the uploaded files in, keeping the current ones (put back however the deploy fails);
#      checks the Caddyfile;
#   3. pulls the images it does not have yet;
#   4. backs up the database (custom-format pg_dump; the last 7 are kept; refused when the disk
#      cannot hold two more);
#   5. runs the migrations with the new image;
#   6. starts the new web and worker next to the running ones and waits until both are healthy —
#      a release that cannot start is refused here: its files are put back, the running release
#      keeps serving and its worker restarts to write back its own schedules;
#   7. switches web and worker to the new image and waits for their health checks; if that fails,
#      switches back to the previous image and files;
#   8. records the images in .env, recreates Caddy when its configuration changed, removes old
#      images (the new and the previous one stay, for a manual rollback).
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

NEW_IMAGE=${1:?usage: deploy.sh <application image> [<caddy image>]}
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
pull_if_missing "$NEW_IMAGE"
# The Caddy tag names a version, but its image is rebuilt with base-image fixes: pull it again
# whenever the workflow passes it (it is logged in to the registry only then).
if [ -n "$NEW_CADDY_IMAGE" ] && [ "${PULL_CADDY:-1}" = 1 ]; then
  docker pull --quiet "$CADDY_IMAGE" >/dev/null
else
  pull_if_missing "$CADDY_IMAGE"
fi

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
docker run -d --name "${PROJECT}-candidate-web" --network "$NETWORK" \
  --env-file "$candidate_env" "$NEW_IMAGE" >/dev/null
docker run -d --name "${PROJECT}-candidate-worker" --network "$NETWORK" \
  --env-file "$candidate_env" -e WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive \
  "$NEW_IMAGE" node dist/worker.js >/dev/null
web_ready() {
  docker exec "${PROJECT}-candidate-web" node -e \
    "fetch('http://127.0.0.1:3000/api/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" \
    >/dev/null 2>&1
}
worker_alive() { docker exec "${PROJECT}-candidate-worker" test -f /tmp/amin-worker-alive >/dev/null 2>&1; }
deadline=$((SECONDS + CANDIDATE_TIMEOUT))
until web_ready && worker_alive; do
  if [ $SECONDS -ge $deadline ]; then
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
    refuse "the new release did not become healthy within ${CANDIDATE_TIMEOUT}s"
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

Run: `chmod +x deploy/deploy.sh && docker run --rm -v "$PWD/deploy:/mnt" koalaman/shellcheck:stable /mnt/deploy.sh && echo clean`

Expected: `clean`.

- [ ] **Step 2: Проверить выкладку на этой машине**

Скрипт рассчитан на сервер (Ubuntu: `flock`, GNU-совместимые `tee -p`, `sed -i`, `sha256sum`), поэтому проверяется в контейнере Ubuntu 26.04 с клиентом Docker и Compose из пакетов Ubuntu, который управляет Docker этой машины. Нужны `amin:local` и `amin-caddy:local`. Сначала — этот контейнер, сломанный релиз (web падает при старте) и второй исправный; у релизов свои репозитории, потому что `deploy.sh` удаляет остальные образы репозитория, который выкладывает:

```bash
printf 'FROM ubuntu:26.04\nRUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends docker.io docker-compose-v2 curl ca-certificates >/dev/null && rm -rf /var/lib/apt/lists/*\n' | docker build -q -t amin-deploy-tester -
printf 'FROM amin:local\nUSER root\nRUN echo "throw new Error(\\"broken release\\")" > dist/main.js\nUSER node\n' | docker build -q -t amin-broken:1 -
printf "FROM amin:local\nUSER root\nRUN mkdir /app/api/state && chown node /app/api/state && mv dist/main.js dist/real-main.js && printf \"import { writeFileSync } from 'node:fs';\\\\nwriteFileSync('/app/api/state/started', 'yes');\\\\nawait import('./real-main.js');\\\\n\" > dist/main.js\nUSER node\n" | docker build -q -t amin-readonly:1 -
docker tag amin:local amin-again:1
```

`amin-readonly:1` пишет файл при старте: рядом с работающим релизом (проверка) это получается, в стеке с файловой системой только для чтения — нет, поэтому он отклоняется уже после переключения и откатывается.

Затем сохраните сценарий в `/tmp/amin-deploy-check.sh` и запустите `bash /tmp/amin-deploy-check.sh` из корня репозитория (проект `amin-deploycheck`, порты 8180/8543; около двух минут; в конце стек удаляется):

```bash
# Runs deploy/deploy.sh the way the server does — in Ubuntu 26.04 (image amin-deploy-tester: the
# Docker client and Compose of Ubuntu's packages), driving this machine's Docker — against a local
# stack (project amin-deploycheck, ports 8180/8543). Needs amin:local, amin-caddy:local,
# amin-broken:1, amin-readonly:1, amin-again:1 and amin-deploy-tester. Run from the repository root.
# The test images live in repositories of their own: deploy.sh removes the other images of the
# repository it deploys, which would remove the next test image too.
set -u
D=$(mktemp -d /tmp/amin-deploycheck.XXXXXX)
REPO=$PWD
printf 'DOMAIN=localhost\nPOSTGRES_PASSWORD=deploycheck123\nCADDY_IMAGE=amin-caddy:local\nHTTP_PORT=8180\nHTTPS_PORT=8543\n' >"$D/.env"
upload() { # upload [caddyfile]: what the workflow does — the release files into incoming/
  rm -rf "$D/incoming" && mkdir -p "$D/incoming/caddy"
  cp "$REPO/deploy/compose.yaml" "$REPO/deploy/deploy.sh" "$D/incoming/"
  cp "${1:-$REPO/deploy/caddy/Caddyfile}" "$D/incoming/caddy/Caddyfile"
}
on_server() { docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$D:$D" -w "$D" \
  -e COMPOSE_PROJECT_NAME=amin-deploycheck -e CANDIDATE_TIMEOUT -e SWITCH_TIMEOUT amin-deploy-tester bash -c "$1"; }
serves() { curl -sk -o /dev/null -w '%{http_code}' https://localhost:8543/api/health/ready; }
image() { docker inspect amin-deploycheck-web-1 --format '{{.Config.Image}}' 2>/dev/null; }
header() { curl -sk -D - -o /dev/null https://localhost:8543/api/health | grep -ci '^x-deploy-check: 1'; }

upload; on_server "bash incoming/deploy.sh amin:local" >/dev/null 2>&1
echo "first deploy: exit $? serves $(serves) image $(image) files $(ls "$D"/compose.yaml "$D"/deploy.sh "$D"/caddy/Caddyfile | wc -l | tr -d ' ') incoming left $(test -d "$D/incoming" && echo yes || echo no)"
upload; CANDIDATE_TIMEOUT=20 on_server "bash incoming/deploy.sh amin-broken:1" >"$D/2.log" 2>&1
echo "broken release: exit $? serves $(serves) image $(image) refused $(grep -c REFUSED "$D/2.log") shows-error $(grep -c 'broken release' "$D/2.log")"
# amin-readonly:1 writes a file at start: fine next to the running release (the check), not in the
# stack (read-only file system), so it never becomes healthy after the switch: rolled back.
upload; SWITCH_TIMEOUT=30 on_server "bash incoming/deploy.sh amin-readonly:1" >"$D/3.log" 2>&1
echo "rollback after the switch: exit $? serves $(serves) image $(image) rolled-back $(grep -c 'ROLLING BACK' "$D/3.log")"
sed 's|^\t\theader_up X-Request-Id|\t\theader_down X-Deploy-Check 1\n\t\theader_up X-Request-Id|' "$REPO/deploy/caddy/Caddyfile" >"$D/changed.Caddyfile"
upload "$D/changed.Caddyfile"; on_server "bash incoming/deploy.sh amin-again:1" >/dev/null 2>&1
echo "new Caddyfile: exit $? serves $(serves) image $(image) header $(header)"
printf '{$DOMAIN} {\n\treverse_proxy web:3000 {\n' >"$D/broken.Caddyfile"
upload "$D/broken.Caddyfile"; on_server "bash incoming/deploy.sh amin:local" >"$D/5.log" 2>&1
echo "broken Caddyfile: exit $? serves $(serves) image $(image) header $(header) refused $(grep -c 'REFUSED: caddy/Caddyfile is not valid' "$D/5.log")"
# An image that cannot be pulled, uploaded with a different Caddyfile: the deploy fails before any
# check, and the files in place stay the ones that serve (the Caddyfile with the X-Deploy-Check line).
upload; on_server "bash incoming/deploy.sh amin-missing:1" >/dev/null 2>&1
echo "image cannot be pulled: exit $? serves $(serves) image $(image) caddyfile kept $(grep -c X-Deploy-Check "$D/caddy/Caddyfile")"
on_server "bash deploy.sh amin:local | head -c 20 >/dev/null" >/dev/null 2>&1
sleep 5; for _ in $(seq 1 60); do grep -q 'done: amin:local serves' "$D/deploy.log" && break; sleep 2; done
echo "output cut off: image $(image) env $(grep '^APP_IMAGE=' "$D/.env") last done $(grep 'deploy: done:' "$D/deploy.log" | tail -n 1 | sed 's/^.*done: //')"
on_server "bash deploy.sh amin-again:1" >/dev/null 2>&1 &
sleep 3; on_server "bash deploy.sh amin-again:1" >/dev/null 2>&1
echo "second deploy at once: exit $?"
wait
echo "manual rollback: $(on_server "bash deploy.sh amin:local" >/dev/null 2>&1; echo "exit $?") serves $(serves) image $(image) backups $(ls "$D"/backups | grep -c '\.dump$') partial $(ls "$D"/backups | grep -c partial)"
echo "leftover candidates: $(docker ps -a --filter name=amin-deploycheck-candidate -q | wc -l | tr -d ' ')"
docker compose -p amin-deploycheck --env-file "$D/.env" -f "$D/compose.yaml" down -v >/dev/null 2>&1
rm -rf "$D"
```

Expected (построчно):

```
first deploy: exit 0 serves 200 image amin:local files 3 incoming left no
broken release: exit 1 serves 200 image amin:local refused 1 shows-error 2
rollback after the switch: exit 1 serves 200 image amin:local rolled-back 1
new Caddyfile: exit 0 serves 200 image amin-again:1 header 1
broken Caddyfile: exit 1 serves 200 image amin-again:1 header 1 refused 1
image cannot be pulled: exit 1 serves 200 image amin-again:1 caddyfile kept 1
output cut off: image amin:local env APP_IMAGE=amin:local last done amin:local serves
second deploy at once: exit 75
manual rollback: exit 0 serves 200 image amin:local backups 6 partial 0
leftover candidates: 0
```

- [ ] **Step 3: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  483 passed (483)`.

- [ ] **Step 4: Коммит**

```bash
git add deploy/deploy.sh
git commit -m "build: deploy script — checks a release before it serves, backs up before migrating, rolls back"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: CI и выкладка в GitHub Actions


Проверки на каждый push, выкладка после CI на `main`; сценарий проверки собранного сервера в браузере — в репозитории; тайм-ауты интеграционных тестов для медленных машин CI.

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/deploy.yml`
- Create: `scripts/e2e-smoke.sh` (исполняемый)
- Modify: `apps/api/vitest.config.ts` (весь файл: `testTimeout`, `hookTimeout` интеграционных тестов)
- Modify: `apps/api/test/support/global-setup.ts` (весь файл: адрес сервера базы проверяется до использования)
- Modify: `apps/admin/e2e/sign-in.e2e.ts` (весь файл: в консоли допускаются только сообщения `status of 401`)

**Interfaces:**
- Consumes (Task 1–3): `Dockerfile`, `deploy/caddy.Dockerfile`, `deploy/compose.yaml`, `deploy/caddy/Caddyfile`, `deploy/deploy.sh`; (части 5–6): `pnpm e2e`, `pnpm --filter @amin/api migrate|create-admin`.
- Produces: workflow `CI` (jobs `check`, `images` — со сборкой и запуском образа), workflow `Deploy` (`workflow_run` по `CI` на `main`; job `publish` с `packages: write`, только для последнего коммита `main`; job `deploy` с `packages: read` в окружении `production`: переменные `DEPLOY_HOST`, `DEPLOY_USER`, секреты `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`; файлы релиза — в `/opt/amin/incoming/`); `scripts/e2e-smoke.sh` (переменная `TEST_DATABASE_ADMIN_URL`; печатает те же семь строк, что сценарий частей 5–6; код выхода 0 только при успехе).

- [ ] **Step 1: Написать файлы**

Создайте `scripts/e2e-smoke.sh`:

```bash
#!/usr/bin/env bash
# The built server in a real browser: a fresh database, migrations, a first administrator, the
# built web process on port 3100, then `pnpm e2e` (Playwright in Google Chrome). Prints one line
# per check; CI runs it after `pnpm check`, a developer runs it from the repository root.
#
#   TEST_DATABASE_ADMIN_URL  maintenance database of the PostgreSQL server
#                            (default: the development server of `pnpm db:up`)
set -uo pipefail
ADMIN_URL=${TEST_DATABASE_ADMIN_URL:-postgres://amin:amin@127.0.0.1:55432/postgres}
NODE=$PWD/node_modules/node/bin/node
[ -x "$NODE" ] || NODE=node

# Waits up to 20 s for a condition, then reports and moves on instead of hanging.
wait_for() { for _ in $(seq 1 100); do eval "$1" && return 0; sleep 0.2; done; echo "timed out: $1"; return 1; }

# A database of its own, named like the test databases: the stale-database cleanup removes it.
# Checked first: an error about a malformed URL would print the URL, password included.
"$NODE" -e "process.exit(URL.canParse(process.argv[1]) ? 0 : 1)" "$ADMIN_URL" ||
  { echo "TEST_DATABASE_ADMIN_URL is not a valid URL" >&2; exit 1; }
SMOKE_DB="amin_test_$(date +%s)000_$(openssl rand -hex 3)"
(cd apps/api && "$NODE" --input-type=module -e "
  import pg from 'pg';
  const client = new pg.Client({ connectionString: process.argv[1] });
  await client.connect();
  await client.query('CREATE DATABASE \"' + process.argv[2] + '\"');
  await client.end();
" "$ADMIN_URL" "$SMOKE_DB")
DATABASE_URL=$(cd apps/api && "$NODE" -e "const u = new URL(process.argv[1]); u.pathname = '/' + process.argv[2]; console.log(u.href)" "$ADMIN_URL" "$SMOKE_DB")
export DATABASE_URL

echo "migrate: $(pnpm --filter @amin/api migrate 2>&1 | grep -o '"applied":[0-9]*')"
EMAIL="smoke-$(date +%s)@example.com"
CREATED=$(pnpm --filter @amin/api create-admin --email "$EMAIL" --name "Smoke Admin" 2>&1)
PASSWORD=$(printf '%s\n' "$CREATED" | sed -n 's/^Password (shown once, must be changed at first login): //p')
PORT=3100 "$NODE" apps/api/dist/main.js > smoke-web.log 2>&1 &
WEB=$!
wait_for "curl -sf -o /dev/null http://127.0.0.1:3100/api/health"
echo "admin served: $(grep -c '"msg":"admin panel served from' smoke-web.log)"
echo "page: $(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3100/managers)"
echo "api 404: $(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3100/api/nope)"
E2E_BASE_URL=http://127.0.0.1:3100 E2E_EMAIL="$EMAIL" E2E_PASSWORD="$PASSWORD" pnpm e2e > smoke-e2e.log 2>&1
E2E=$?
echo "e2e exit: $E2E $(grep -oE '[0-9]+ passed' smoke-e2e.log)"
kill -TERM $WEB; wait $WEB; WEB_EXIT=$?
echo "web exit: $WEB_EXIT"
echo "error lines: $(grep -c '"level":50' smoke-web.log)"
[ $E2E -ne 0 ] && cat smoke-e2e.log
rm -f smoke-web.log smoke-e2e.log
[ $E2E -eq 0 ] && [ $WEB_EXIT -eq 0 ]
```

Создайте `.github/workflows/ci.yml`:

```yaml
# Every push and pull request: all checks, the built server in a real browser, and the images.
name: CI

# Every branch of this repository is checked on push; pull requests come from these branches too,
# so they are not checked a second time.
on:
  push:
    branches: ['**']

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  check:
    runs-on: ubuntu-24.04
    timeout-minutes: 25
    services:
      postgres:
        image: postgres:18.6
        env:
          POSTGRES_USER: amin
          POSTGRES_PASSWORD: amin
          POSTGRES_DB: amin
        ports:
          - 55432:5432
        options: >-
          --health-cmd "pg_isready -h 127.0.0.1 -U amin -d amin"
          --health-interval 2s --health-timeout 3s --health-retries 15
    env:
      TEST_DATABASE_ADMIN_URL: postgres://amin:amin@127.0.0.1:55432/postgres
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      # Version from package.json `packageManager`.
      - uses: pnpm/action-setup@ea17c68df8912ef543352723c149a84f56e3d413 # v6.1.0
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24.21.0
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm check
      # Google Chrome is installed on the GitHub-hosted Ubuntu runner; Playwright uses it.
      - name: Built server in a real browser
        run: bash scripts/e2e-smoke.sh

  images:
    runs-on: ubuntu-24.04
    timeout-minutes: 25
    services:
      postgres:
        image: postgres:18.6
        env:
          POSTGRES_USER: amin
          POSTGRES_PASSWORD: amin
          POSTGRES_DB: amin
        ports:
          - 55432:5432
        options: >-
          --health-cmd "pg_isready -h 127.0.0.1 -U amin -d amin"
          --health-interval 2s --health-timeout 3s --health-retries 15
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: docker/setup-buildx-action@f87e5991a6d7451dcb8d9637bfbc97413f497069 # v4.4.1
      # Built and started here, not pushed: an image that stopped building or starting fails here,
      # before main.
      - name: Application image
        uses: docker/build-push-action@c3c9e263c25d99ce0380d002d59b67737d91b0dc # v7.4.0
        with:
          context: .
          load: true
          tags: amin:ci
          cache-from: type=gha,scope=app
          cache-to: type=gha,mode=max,scope=app
      - name: The image migrates and serves
        run: |
          url=postgres://amin:amin@127.0.0.1:55432/amin
          docker run --rm --network host -e DATABASE_URL="$url" amin:ci node dist/migrate.js
          docker run -d --name web --network host -e DATABASE_URL="$url" -e PORT=3300 amin:ci
          for _ in $(seq 1 60); do curl -sf http://127.0.0.1:3300/api/health/ready && break; sleep 1; done
          curl -sf -o /dev/null http://127.0.0.1:3300/managers
          docker stop -t 20 web
          test "$(docker inspect web --format '{{.State.ExitCode}}')" = 0
      - name: Caddy image
        uses: docker/build-push-action@c3c9e263c25d99ce0380d002d59b67737d91b0dc # v7.4.0
        with:
          context: deploy
          file: deploy/caddy.Dockerfile
          push: false
          cache-from: type=gha,scope=caddy
          cache-to: type=gha,mode=max,scope=caddy
```

Создайте `.github/workflows/deploy.yml`:

```yaml
# After CI passes on a push to main: build and push the images (job `publish`), then deploy them
# on the server (job `deploy`). The deploy runs only once the server is configured: variable
# DEPLOY_HOST and secrets DEPLOY_SSH_KEY, DEPLOY_KNOWN_HOSTS of the `production` environment, which
# only main may use (Settings → Environments). Until then the images are still built and pushed.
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
        uses: docker/build-push-action@c3c9e263c25d99ce0380d002d59b67737d91b0dc # v7.4.0
        with:
          context: .
          push: true
          tags: ${{ steps.names.outputs.app }}
          cache-from: type=gha,scope=app
          cache-to: type=gha,mode=max,scope=app
      - name: Caddy image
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
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ github.event.workflow_run.head_sha }}
          persist-credentials: false

      - name: Deploy on the server
        if: vars.DEPLOY_HOST != ''
        env:
          DEPLOY_HOST: ${{ vars.DEPLOY_HOST }}
          DEPLOY_USER: ${{ vars.DEPLOY_USER || 'deploy' }}
          DEPLOY_SSH_KEY: ${{ secrets.DEPLOY_SSH_KEY }}
          DEPLOY_KNOWN_HOSTS: ${{ secrets.DEPLOY_KNOWN_HOSTS }}
          REGISTRY_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          APP_IMAGE: ${{ needs.publish.outputs.app }}
          CADDY_IMAGE: ${{ needs.publish.outputs.caddy }}
        run: |
          install -m 700 -d ~/.ssh
          printf '%s\n' "$DEPLOY_SSH_KEY" > ~/.ssh/deploy_key && chmod 600 ~/.ssh/deploy_key
          printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > ~/.ssh/known_hosts
          target="$DEPLOY_USER@$DEPLOY_HOST"
          ssh_opts=(-i ~/.ssh/deploy_key -o StrictHostKeyChecking=yes -o BatchMode=yes
            -o ServerAliveInterval=15 -o ServerAliveCountMax=4)
          # The release files go to incoming/; deploy.sh takes them in under its lock.
          ssh "${ssh_opts[@]}" "$target" 'rm -rf /opt/amin/incoming && mkdir -p /opt/amin/incoming/caddy'
          scp "${ssh_opts[@]}" deploy/compose.yaml deploy/deploy.sh "$target:/opt/amin/incoming/"
          scp "${ssh_opts[@]}" deploy/caddy/Caddyfile "$target:/opt/amin/incoming/caddy/"
          # The job's read-only token lets the server pull this release. The login lives in a
          # temporary Docker configuration that is removed however the deploy ends.
          # $APP_IMAGE, $CADDY_IMAGE and $GITHUB_ACTOR expand here, on the runner, on purpose.
          # shellcheck disable=SC2029
          printf '%s' "$REGISTRY_TOKEN" | ssh "${ssh_opts[@]}" "$target" \
            "set -e; DOCKER_CONFIG=\$(mktemp -d); export DOCKER_CONFIG; trap 'rm -rf \"\$DOCKER_CONFIG\"' EXIT;
             docker login ghcr.io -u '$GITHUB_ACTOR' --password-stdin >/dev/null;
             bash /opt/amin/incoming/deploy.sh '$APP_IMAGE' '$CADDY_IMAGE'"
```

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
          // These tests create databases and wait for the real server; CI machines are slower
          // than a developer's (creating a database there takes up to a second).
          testTimeout: 15_000,
          hookTimeout: 30_000,
          // Creates the database of this run (needs the development server: `pnpm db:up`).
          globalSetup: ['test/support/global-setup.ts'],
        },
      },
    ],
  },
});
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
  // Checked before any use: an error about a malformed URL would carry the URL, password included.
  if (!URL.canParse(adminUrl)) throw new Error('TEST_DATABASE_ADMIN_URL is not a valid URL');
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

Замените содержимое `apps/admin/e2e/sign-in.e2e.ts` целиком на:

```ts
import { expect, test } from '@playwright/test';

const email = process.env.E2E_EMAIL ?? '';
const issuedPassword = process.env.E2E_PASSWORD ?? '';
const chosenPassword = 'chosen in the browser 1';

// The second scenario signs in with the password the first one chose.
test.describe.configure({ mode: 'serial' });

test('a new administrator signs in, replaces the issued password and signs out', async ({
  page,
}) => {
  test.skip(email === '' || issuedPassword === '', 'E2E_EMAIL and E2E_PASSWORD are not set');
  // The page runs under the server's content security policy: anything it blocks shows up here.
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  // A blocked eval that the page catches leaves no console message, only this event.
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();

  await page.getByLabel(/^Почта/).fill(email);
  await page.getByLabel(/^Пароль/).fill(issuedPassword);
  await page.getByRole('button', { name: 'Войти' }).click();

  await expect(page.getByText('Пароль выдан администратором', { exact: false })).toBeVisible();
  await page.getByLabel(/^Текущий пароль/).fill(issuedPassword);
  await page.getByLabel(/^Новый пароль(?! ещё)/).fill(chosenPassword);
  await page.getByLabel(/^Новый пароль ещё раз/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Сменить пароль' }).click();

  await expect(page.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();
  // A reload keeps the session: the cookie, not the page, holds it.
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();

  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();

  await page.getByLabel(/^Почта/).fill(email);
  await page.getByLabel(/^Пароль/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();
  // Expected 401s of GET /api/auth/me (signed out) are logged by Chrome as failed resources.
  expect(consoleErrors.filter((text) => !text.includes('status of 401'))).toEqual([]);
});

test('an administrator opens an account; the manager has no managers section and is signed out when switched off', async ({
  page,
  browser,
}) => {
  test.skip(email === '' || issuedPassword === '', 'E2E_EMAIL and E2E_PASSWORD are not set');
  const managerEmail = `e2e-${Date.now()}@example.com`;

  await page.goto('/login');
  await page.getByLabel(/^Почта/).fill(email);
  await page.getByLabel(/^Пароль/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.getByRole('link', { name: 'Менеджеры' }).click();
  await page.getByRole('button', { name: 'Добавить менеджера' }).click();
  const create = page.getByRole('dialog', { name: 'Новый менеджер' });
  await create.getByLabel(/^Почта/).fill(managerEmail);
  await create.getByLabel(/^Имя/).fill('Менеджер из браузера');
  await create.getByRole('button', { name: 'Добавить' }).click();
  const issued = page.getByRole('dialog', { name: 'Пароль выдан' });
  const managerPassword = await issued.getByLabel('Выданный пароль').inputValue();
  expect(managerPassword.length).toBeGreaterThanOrEqual(12);
  await issued.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByRole('row', { name: /Менеджер из браузера/ })).toBeVisible();

  // The manager signs in in a browser of their own.
  const managerContext = await browser.newContext();
  try {
    const manager = await managerContext.newPage();
    await manager.goto('/login');
    await manager.getByLabel(/^Почта/).fill(managerEmail);
    await manager.getByLabel(/^Пароль/).fill(managerPassword);
    await manager.getByRole('button', { name: 'Войти' }).click();
    await manager.getByLabel(/^Текущий пароль/).fill(managerPassword);
    await manager.getByLabel(/^Новый пароль(?! ещё)/).fill(chosenPassword);
    await manager.getByLabel(/^Новый пароль ещё раз/).fill(chosenPassword);
    await manager.getByRole('button', { name: 'Сменить пароль' }).click();
    await expect(manager.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();
    await expect(manager.getByRole('link', { name: 'Менеджеры' })).toHaveCount(0);
    await manager.goto('/managers');
    await expect(manager.getByRole('heading', { name: 'Нет доступа' })).toBeVisible();

    // The administrator switches the account off: the manager's open session ends at once.
    const row = page.getByRole('row', { name: /Менеджер из браузера/ });
    await row.getByRole('button', { name: 'Отключить' }).click();
    await page
      .getByRole('dialog', { name: 'Отключить учётную запись' })
      .getByRole('button', { name: 'Отключить' })
      .click();
    await expect(row.getByText('Отключён')).toBeVisible();
    await manager.reload();
    await expect(manager.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();
  } finally {
    await managerContext.close();
  }
});

test('an unknown API path answers JSON, not the page', async ({ request }) => {
  const res = await request.get('/api/no-such-route');

  expect(res.status()).toBe(404);
  expect(res.headers()['content-type']).toContain('application/json');
  expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' });
});
```

Run: `chmod +x scripts/e2e-smoke.sh && docker run --rm -v "$PWD/scripts:/mnt" koalaman/shellcheck:stable /mnt/e2e-smoke.sh && docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest -no-color && echo clean`

Expected: `clean` (ни одного замечания shellcheck и actionlint).

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  483 passed (483)`.

- [ ] **Step 3: Проверить собранный сервер в браузере тем же сценарием, что CI**

Run: `bash scripts/e2e-smoke.sh`

Expected (построчно), код выхода 0:

```
migrate: "applied":4
admin served: 1
page: 200 text/html; charset=utf-8
api 404: 404 application/json; charset=utf-8
e2e exit: 0 3 passed
web exit: 0
error lines: 0
```

- [ ] **Step 4: Коммит**

```bash
git add .github scripts apps/api/vitest.config.ts apps/api/test/support/global-setup.ts apps/admin/e2e/sign-in.e2e.ts
git commit -m "ci: checks and the browser run on every push; build, push and deploy after CI on main"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Первичная настройка сервера и инструкция


`setup-server.sh` для свежего Ubuntu 26.04; README: сервер, выкладка, миграции только добавляют, ручные действия, восстановление копии базы, локальная проверка стека.

**Files:**
- Create: `deploy/setup-server.sh` (исполняемый)
- Modify: `README.md` (весь файл: раздел «Сервер и деплой», структура, `pnpm e2e`)

**Interfaces:**
- Consumes (Task 2–4): `compose.yaml`, `deploy.sh`, workflow `Deploy` и его переменные и секреты.
- Produces: `setup-server.sh <домен>` (от root, повторный запуск ничего не ломает); печатает запись DNS, `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_SSH_KEY` (один раз) и команду первого администратора.

- [ ] **Step 1: Написать скрипт и раздел README**

Создайте `deploy/setup-server.sh`:

```bash
#!/usr/bin/env bash
# First setup of a fresh Ubuntu 26.04 server, run once as root:
#
#   scp deploy/setup-server.sh root@<server>:   (from a checkout of this repository)
#   bash setup-server.sh admin.example.com
#
# Installs Docker with Compose (Ubuntu's packages), turns on automatic security updates with a
# nightly reboot window and the firewall (SSH, HTTP, HTTPS only), adds 2 GB of swap, creates the
# `deploy` user that GitHub Actions signs in as, and prepares /opt/amin with a fresh .env. Prints
# what goes into GitHub and DNS. Running it again changes nothing that is already in place, and
# prints the deploy key again until it has been printed once in full.
set -euo pipefail

DOMAIN=${1:?usage: setup-server.sh <domain of the admin panel>}
APP_DIR=/opt/amin
DEPLOY_USER=deploy
# The private half of the deploy key waits here (root only) until it has been printed.
PENDING_KEY=/root/.amin-deploy-key

[ "$(id -u)" = 0 ] || { echo "run as root" >&2; exit 1; }
log() { printf '\n== %s\n' "$*"; }

log "packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq docker.io docker-compose-v2 ufw unattended-upgrades openssl curl
# live-restore: an update of Docker itself (unattended upgrades) does not stop the containers.
systemctl enable --now docker
if [ ! -f /etc/docker/daemon.json ]; then
  printf '{\n  "live-restore": true,\n  "log-driver": "json-file",\n  "log-opts": { "max-size": "10m", "max-file": "5" }\n}\n' \
    >/etc/docker/daemon.json
  # Only now, before any container exists: a later run never restarts Docker.
  systemctl restart docker
fi

log "automatic security updates; reboot when one needs it, at 22:30 UTC (04:30 in Bishkek)"
# The reboot time is the server's local time: the server keeps UTC.
timedatectl set-timezone Etc/UTC
cat >/etc/apt/apt.conf.d/52amin-unattended <<'CONF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "22:30";
CONF
dpkg-reconfigure -f noninteractive unattended-upgrades

log "firewall: SSH, HTTP, HTTPS (HTTP/3 too)"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

if ! swapon --show | grep -q .; then
  log "swap: 2 GB"
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

if [ -s /root/.ssh/authorized_keys ]; then
  log "SSH: keys only (a key for root is already in place)"
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\n' >/etc/ssh/sshd_config.d/10-keys-only.conf
  sshd -t
  systemctl try-reload-or-restart ssh.service
else
  log "WARNING: root has no SSH key, so signing in with a password stays possible."
  echo "Add your key to /root/.ssh/authorized_keys and run this script again to switch passwords off."
fi

log "user $DEPLOY_USER (in the docker group: it controls every container, as root would)"
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$DEPLOY_USER"
fi
usermod -aG docker "$DEPLOY_USER"
home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$home/.ssh"
if [ ! -s "$home/.ssh/authorized_keys" ] && [ ! -f "$PENDING_KEY" ]; then
  # A key only GitHub Actions uses; its private half is printed below and then deleted.
  ssh-keygen -q -t ed25519 -N '' -C "github-actions-deploy@$DOMAIN" -f "$PENDING_KEY"
fi
if [ -f "$PENDING_KEY" ]; then
  install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$PENDING_KEY.pub" "$home/.ssh/authorized_keys"
fi

log "$APP_DIR"
install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR" "$APP_DIR/backups"
if [ ! -f "$APP_DIR/.env" ]; then
  umask 077
  printf 'DOMAIN=%s\nPOSTGRES_PASSWORD=%s\n' "$DOMAIN" "$(openssl rand -hex 24)" >"$APP_DIR/.env"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR/.env"
fi

log "done"
ip=$(curl -fsS4 https://ifconfig.me || hostname -I | cut -d' ' -f1)
cat <<NEXT

Next steps:

1. DNS: only an A record  $DOMAIN -> $ip  — no AAAA record. Over IPv6 every client would reach
   the application as one address (the Docker network is IPv4), and one client could then lock
   sign-in for all of them.

2. GitHub, repository Kubatbek-A/amintravel -> Settings -> Environments -> production
   (create it; Deployment branches and tags: Selected -> main):
   - environment variable DEPLOY_HOST = $ip
   - environment secret   DEPLOY_KNOWN_HOSTS = the lines between the markers:
NEXT
echo '-----BEGIN KNOWN HOSTS-----'
# Straight from the host key files: no connection needed, nothing to intercept.
for key in /etc/ssh/ssh_host_*_key.pub; do
  printf '%s %s\n' "$ip" "$(cut -d' ' -f1,2 "$key")"
done
echo '-----END KNOWN HOSTS-----'
if [ -f "$PENDING_KEY" ]; then
  echo '   - environment secret   DEPLOY_SSH_KEY = the private key below, markers included:'
  cat "$PENDING_KEY"
  rm -f "$PENDING_KEY" "$PENDING_KEY.pub"
  echo '   (printed once: it has been deleted from this server now)'
else
  echo '   - environment secret   DEPLOY_SSH_KEY: unchanged (the deploy user already has its key)'
fi
cat <<NEXT

3. Push to main: after CI, the "Deploy" workflow publishes the images and deploys them to $APP_DIR.

4. First administrator, once the first deploy is done:
   cd $APP_DIR && sudo -u $DEPLOY_USER docker compose run --rm --no-deps migrate node dist/create-admin.js --email <address> --name "<name>"
NEXT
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
- **Первичная настройка** (один раз): скопировать `deploy/setup-server.sh` на сервер и запустить от root с доменом админки (`bash setup-server.sh admin.example.com`). Скрипт ставит Docker и Compose (пакеты Ubuntu; `live-restore` — обновление Docker не останавливает контейнеры), включает автоматические обновления безопасности с перезагрузкой при необходимости в 22:30 UTC (04:30 по Бишкеку) и межсетевой экран (SSH, 80, 443), добавляет swap, создаёт пользователя `deploy` (группа `docker` — то же, что root) и `/opt/amin/.env` со случайным паролем базы, отключает вход по паролю, если у root уже есть SSH-ключ (иначе громко предупреждает). В конце печатает, что внести в GitHub — окружение `production` (Settings → Environments; развёртывание только из `main`): переменную `DEPLOY_HOST`, секреты `DEPLOY_KNOWN_HOSTS` и `DEPLOY_SSH_KEY` (ключ печатается один раз и удаляется с сервера; если вывод потерян до конца, повторный запуск напечатает его снова) — и запись DNS: **только A, без AAAA** (сеть Docker — IPv4: по IPv6 все клиенты были бы для приложения одним адресом, и один мог бы заблокировать вход всем).
- **Выкладка**: каждый push запускает CI — `pnpm check` и `scripts/e2e-smoke.sh` (PostgreSQL в сервис-контейнере, Chrome раннера), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки). После успешного CI на `main` workflow «Deploy» в задаче `publish` собирает образы в GitHub Container Registry (`ghcr.io/kubatbek-a/amintravel:<коммит>`, `ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0`) — только если этот коммит всё ещё последний в `main` (повторный запуск старой выкладки не вернёт старую версию); задача `deploy` (окружение `production`, токен только на чтение пакетов) кладёт `compose.yaml`, `caddy/Caddyfile` и `deploy.sh` в `/opt/amin/incoming/` и запускает их `deploy.sh` с обоими образами; вход в реестр — во временную папку настроек Docker, которая удаляется при любом исходе. Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы.
- **`deploy.sh`**: одна выкладка за раз (вторая получает код 75); обрыв SSH её не прерывает (журнал — `/opt/amin/deploy.log`); принимает новые файлы, сохранив прежние в `previous/`; проверяет Caddyfile; скачивает недостающие образы; сохраняет копию базы в `backups/` (7 последних, `pg_dump --format=custom`; отказ, если на диске нет места на две); применяет миграции; запускает новые web и worker рядом с работающими и ждёт, пока оба станут здоровыми — сломанный релиз отклоняется на этом шаге, его файлы возвращаются прежними, работающий релиз не затронут; переключает web и worker и, если они не стали здоровыми, возвращает прежний образ и файлы; записывает образы в `.env`; пересоздаёт Caddy, если изменились его образ или Caddyfile. Пробный worker во время проверки выполняет настоящие задачи (этап 2 — режим проверки без задач, раздел 5 общего плана). Сервис `db` выкладка не пересоздаёт: его изменения применяются вручную (`docker compose up -d db` в окно обслуживания).
- **Миграции только добавляют**: новая колонка, таблица, индекс. Удаление или переименование — в два релиза (сначала код перестаёт пользоваться старым, затем отдельный релиз его удаляет): так прежний релиз работает на новой схеме, и отклонённый или откатанный релиз не требует отката базы. Миграция остаётся транзакционной (раздел «База данных»). Если выкладка отклонена на шаге миграций, причина — в выводе `migrate` в `deploy.log` (чаще всего — случай с отметкой времени журнала из раздела «База данных»); база при этом не изменена.
- **Вручную**, в `/opt/amin` под пользователем `deploy`: журналы — `docker compose logs -f web worker`; первый администратор — `docker compose run --rm --no-deps migrate node dist/create-admin.js --email <почта> --name "<имя>"`; откат на прежний образ — `./deploy.sh <образ>` (на сервере хранятся только текущий и прежний образы; к более старой версии — `git revert` в `main`, и новый коммит выкладывается обычным порядком, или вход в реестр с токеном только на чтение пакетов и `./deploy.sh <образ>`); журнал выкладок — `deploy.log`, код выхода 3 — новая версия работает, но Caddy не поднялся с новой конфигурацией (причина — в журнале); восстановление копии базы — `docker compose stop web worker`, затем база пересоздаётся пустой (`docker compose exec -T db psql -U amin -d postgres -c 'DROP DATABASE amin WITH (FORCE)' -c 'CREATE DATABASE amin'`) и копия загружается в неё (`docker compose exec -T db pg_restore -U amin -d amin --exit-on-error < backups/<файл>.dump`), затем `docker compose start web worker`; восстановление поверх существующей базы (`--clean`) не годится — оно спотыкается о секционированные таблицы pg-boss. Копии в `backups/` лежат на том же диске, что и база, — это защита от неудачной выкладки, а не резервное копирование (ежедневные копии во внешнее хранилище — этап 2).
- **Локальная проверка стека** без сервера: `docker build -t amin:local .`, `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy`, затем `docker compose -p amin-local --env-file <файл> -f deploy/compose.yaml up -d --wait` с файлом окружения `DOMAIN=localhost`, `POSTGRES_PASSWORD=<буквы и цифры>`, `APP_IMAGE=amin:local`, `CADDY_IMAGE=amin-caddy:local`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`: админка открывается на https://localhost:8443 с тестовым сертификатом Caddy (для `pnpm e2e` — `E2E_IGNORE_HTTPS_ERRORS=1`). Имя проекта `amin-local`, чтобы не задеть базу разработки (проект `amin`). Проверять собранную админку локально — в Chrome: Safari по директиве CSP `upgrade-insecure-requests` переводит загрузки с `http://localhost` на HTTPS.

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

Run: `chmod +x deploy/setup-server.sh && docker run --rm -v "$PWD/deploy:/mnt" koalaman/shellcheck:stable /mnt/setup-server.sh && echo clean`

Expected: `clean`.

- [ ] **Step 2: Проверить настройку сервера и первую выкладку на его замене**

Сервер заменяет привилегированный контейнер Ubuntu 26.04 с systemd: Docker внутри него — на своих томах, `ufw` и SSH — настоящие. Сначала соберите его образ:

```bash
printf 'FROM ubuntu:26.04\nRUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -yq systemd systemd-sysv openssh-server iptables curl ca-certificates >/dev/null && rm -rf /var/lib/apt/lists/*\nCMD ["/sbin/init"]\n' | docker build -q -t amin-fake-server -
```

Затем сохраните сценарий в `/tmp/amin-server-check.sh` и запустите `bash /tmp/amin-server-check.sh` из корня репозитория (нужны `amin:local` и `amin-caddy:local`; около полутора минут; в конце контейнер и его тома удаляются):

```bash
# setup-server.sh and a first deploy on a stand-in for the server: Ubuntu 26.04 with systemd in a
# privileged container (image amin-fake-server), Docker running inside it on volumes of its own.
# Needs amin:local and amin-caddy:local. Run from the repository root. Removes everything at the end.
set -u
docker rm -f amin-fake-server >/dev/null 2>&1
docker volume rm amin-fake-docker amin-fake-containerd >/dev/null 2>&1
docker run -d --name amin-fake-server --privileged --cgroupns=host -v /sys/fs/cgroup:/sys/fs/cgroup:rw \
  --tmpfs /run --tmpfs /run/lock -v amin-fake-docker:/var/lib/docker -v amin-fake-containerd:/var/lib/containerd \
  amin-fake-server >/dev/null
sleep 6
srv() { docker exec amin-fake-server bash -c "$1"; }
docker cp deploy/setup-server.sh amin-fake-server:/root/
srv 'mkdir -p /root/.ssh && ssh-keygen -q -t ed25519 -N "" -f /tmp/rootkey && cp /tmp/rootkey.pub /root/.ssh/authorized_keys'
srv 'bash /root/setup-server.sh admin.example.com' >/tmp/amin-setup-1.log 2>&1
echo "setup: exit $? private key printed $(grep -c 'BEGIN OPENSSH PRIVATE KEY' /tmp/amin-setup-1.log) known hosts $(sed -n '/BEGIN KNOWN HOSTS/,/END KNOWN HOSTS/p' /tmp/amin-setup-1.log | grep -c ' ssh-')"
srv 'bash /root/setup-server.sh admin.example.com' >/tmp/amin-setup-2.log 2>&1
echo "setup again: exit $? private key printed $(grep -c 'BEGIN OPENSSH PRIVATE KEY' /tmp/amin-setup-2.log) key left on the server $(srv 'ls /root/.amin-deploy-key 2>/dev/null | wc -l')"
echo "firewall: $(srv 'ufw status' | grep -c ALLOW) rules, password login $(srv 'sshd -T' | sed -n 's/^passwordauthentication //p')"
echo "docker: $(srv 'systemctl is-active docker') live-restore $(srv 'docker info --format {{.LiveRestoreEnabled}}') deploy in docker group $(srv 'id -nG deploy' | grep -cw docker)"
echo ".env: $(srv 'stat -c "%U %a" /opt/amin/.env')"
srv 'sed -i "s/^DOMAIN=.*/DOMAIN=localhost/" /opt/amin/.env && mkdir -p /opt/amin/incoming/caddy'
docker save amin:local amin-caddy:local | docker exec -i amin-fake-server docker load -q >/dev/null
docker cp deploy/compose.yaml amin-fake-server:/opt/amin/incoming/
docker cp deploy/deploy.sh amin-fake-server:/opt/amin/incoming/
docker cp deploy/caddy/Caddyfile amin-fake-server:/opt/amin/incoming/caddy/
srv 'chown -R deploy:deploy /opt/amin/incoming'
# As the workflow does it, except that the images are already there (PULL_CADDY=0: not in a registry).
docker exec -u deploy amin-fake-server bash -c 'DOCKER_CONFIG=$(mktemp -d); export DOCKER_CONFIG PULL_CADDY=0; trap "rm -rf \"\$DOCKER_CONFIG\"" EXIT; bash /opt/amin/incoming/deploy.sh amin:local amin-caddy:local' >/dev/null 2>&1
echo "first deploy: exit $? ready $(srv 'curl -sk https://localhost/api/health/ready') images $(srv 'grep -c -E "^(APP|CADDY)_IMAGE=" /opt/amin/.env')"
echo "first admin: $(srv 'cd /opt/amin && su deploy -c "docker compose run --rm --no-deps migrate node dist/create-admin.js --email first@example.com --name First"' 2>&1 | grep -c 'Administrator created')"
docker rm -f amin-fake-server >/dev/null
docker volume rm amin-fake-docker amin-fake-containerd >/dev/null
rm -f /tmp/amin-setup-1.log /tmp/amin-setup-2.log
```

Expected (построчно):

```
setup: exit 0 private key printed 1 known hosts 2
setup again: exit 0 private key printed 0 key left on the server 0
firewall: 8 rules, password login no
docker: active live-restore true deploy in docker group 1
.env: deploy 600
first deploy: exit 0 ready {"status":"ok","database":"ok"} images 2
first admin: 1
```

`known hosts 2` — строки `ssh-ed25519` и `ssh-rsa` (третья, `ecdsa-sha2-nistp256`, тоже печатается); `8 rules` — четыре правила для IPv4 и четыре для IPv6.

- [ ] **Step 3: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  483 passed (483)`.

- [ ] **Step 4: Коммит**

```bash
git add deploy/setup-server.sh README.md
git commit -m "docs: first server setup, deploy and recovery; the server setup script"
```

Run: `git status --short`

Expected: пустой вывод.
