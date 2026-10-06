# Этап 1, часть 2. База данных — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PostgreSQL для разработки и тестов, схема первых двух таблиц с миграциями, которые безопасно запускать при каждом деплое, модуль базы с пулом соединений, общий для web и worker, и проверка готовности `GET /api/health/ready`.

**Architecture:** Локальный PostgreSQL 18.6 поднимается из `compose.dev.yaml` (порт 55432, только с этой машины). Схема описана в `apps/api/src/db/schema.ts` (Drizzle); `drizzle-kit generate` превращает её изменения в SQL-файлы в `apps/api/drizzle/`, которые применяет собственный скрипт `apps/api/dist/migrate.js` под advisory-блокировкой PostgreSQL. `DatabaseModule` создаёт один пул `pg` и один типизированный экземпляр Drizzle на процесс и закрывает пул в `onApplicationShutdown`. Интеграционные тесты получают на каждый прогон отдельную базу: её создаёт и мигрирует `globalSetup` Vitest. Проверка готовности делает `SELECT 1` с коротким таймаутом и отвечает 503 статусом, а не исключением.

**Tech Stack:** то же, что в части 1, плюс pg 8.23.1, @types/pg 8.23.1, drizzle-orm 0.45.3, drizzle-kit 0.31.11, образ `postgres:18.6`.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 3 (устройство), 4 (данные: таблица `managers`), 12 (безопасность), 13 (инфраструктура), 14 (тестирование). Общий план этапа и правила: `docs/superpowers/plans/2026-10-06-stage-1/README.md`, в том числе «Учесть из части 1» для части 2.

**Откуда взят код плана.** Как и в части 1: весь код был собран в черновой копии репозитория задача за задачей; после каждой задачи `pnpm check` завершался с кодом 0, «красные» запуски давали именно те сообщения, что указаны в шагах; текст файлов вставлен скриптом. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите.

**Сколько тестов проходит после каждой задачи** (строка `Tests` в выводе `pnpm test`):

| После задачи | Tests | Test Files |
| --- | --- | --- |
| 1 | 155 passed | 12 passed |
| 2 | 164 passed | 13 passed |
| 3 | 195 passed | 16 passed |
| 4 | 201 passed | 18 passed |
| 5 | 201 passed | 18 passed |

**Часть готова, когда** все пять задач закоммичены, `pnpm check` из корня завершается с кодом 0, `apps/api/dist/migrate.js` на пустой базе применяет две миграции, а повторно — ноль, и собранный сервер отвечает на `GET /api/health/ready` кодом 200 с работающей базой и 503 — без неё.

## Global Constraints

Правила части 1 (раздел Global Constraints её плана) действуют полностью. К ним добавляются:

1. **База для тестов и dev-режима.** Перед `pnpm test` и `pnpm dev` локальный PostgreSQL должен быть запущен: `pnpm db:up` (нужен Docker Desktop). Интеграционные тесты никогда не используют базу `amin` напрямую: каждый прогон создаёт свою базу `amin_test_<время>_<случайно>` и удаляет её в конце; тесты, которым нужна пустая база, создают её сами через `createDatabase()` из `test/support/db-admin.ts` и удаляют в `afterAll`.
2. **`DATABASE_URL` обязателен** и не имеет значения по умолчанию ни в одном окружении. Тесты берут адрес из `inject('databaseUrl')`; модульные тесты, которым база не нужна, передают в `loadConfig` любой адрес вида `postgres://…`.
3. **Пул — один на процесс**, его создаёт только `DatabaseModule`. Прикладной код получает базу через `@InjectDb() db: Db` (Drizzle) или `@Inject(DATABASE_POOL) pool: pg.Pool`; свои пулы и клиенты `pg` не создаёт. Исключения — скрипт миграций (отдельный `pg.Client`, потому что advisory-блокировка живёт в сессии) и тестовые помощники. **Транзакции — только через `withTransaction(pool, async (tx) => …)`** из `apps/api/src/db/client.ts`; `db.transaction()` не использовать: в drizzle-orm 0.45 соединение, на котором не удался `BEGIN`, не возвращается в пул.
4. **Ресурсы, которыми пользуются обработчики запросов, освобождаются в `onApplicationShutdown`** — правило части 1; пул закрывается именно там.
5. **Ошибки базы в журнал — только через `err`.** `serializeError` пишет каждую причину (`cause`) отдельным вложенным объектом с её собственными сообщением и стеком и заменяет `DrizzleQueryError` его причиной на любой глубине цепочки: сообщение Drizzle повторяет SQL и параметры (почту, хеш пароля). Код ошибки PostgreSQL проверяется через `findPgError`/`isUniqueViolation`, а не разбором текста.
6. **Миграции — только через файлы в `apps/api/drizzle/`.** Схема меняется в `schema.ts`, файл миграции создаёт `pnpm db:generate --name <имя>`; созданный SQL читается глазами перед коммитом. Триггеры и другое, чего Drizzle не описывает, — `pnpm db:generate --custom --name <имя>` и SQL вручную. `drizzle-kit push` не используется. Сгенерированные файлы (`apps/api/drizzle/`) не форматируются Prettier и не правятся руками, кроме custom-миграций.
7. **Проверки состояния не бросают исключений.** `GET /api/health/ready` отвечает 503 через статус ответа; смену состояния базы журналирует сам сервис — одной строкой при падении и одной при восстановлении.
8. **Скрипты установки.** В `pnpm-workspace.yaml` появляется `allowBuilds: { esbuild: false }` — единственное разрешённое изменение этого раздела в части; других записей не добавлять.

## Review Focus

1. **База недоступна при старте или во время работы.** Процесс стартует (пул подключается лениво), `GET /api/health` отвечает 200, `GET /api/health/ready` — 503 в формате готовности; в журнале одна строка уровня warn при падении и одна info при восстановлении, ни одной строки уровня error. Обрыв простаивающего соединения (перезапуск сервера) даёт по строке warn на соединение, без привязки к запросу; обрыв занятого соединения (внутри транзакции) не роняет процесс, запрос получает ошибку, следующий — рабочее соединение. Тесты: Task 4, `readiness.service.spec.ts`, `readiness-outage.int-spec.ts`; Task 3, `schema.int-spec.ts` (`survives a connection lost…`).
2. **Два запуска миграций одновременно** (деплой и ручной запуск). Оба завершаются успешно, миграции применяются один раз. Тест: Task 2, `migrate.int-spec.ts` (`serialises two runners…`).
3. **Одна и та же почта в разном регистре** и повторный хеш токена сессии отклоняются базой, а код распознаёт именно нарушение уникальности нужного ограничения. Тесты: Task 3, `schema.int-spec.ts`, `errors.spec.ts`.
4. **Параметры запроса в журнале.** Ошибка Drizzle, записанная через `err` сама по себе или как причина другой ошибки, не содержит параметров запроса. Тесты: Task 3, `logger.spec.ts` (`replaces a Drizzle query error…`, `unwraps a Drizzle query error wherever it sits in a cause chain`).
5. **Остановка во время запроса к базе.** Запрос, который уже выполняется, завершает обращение к базе и получает 200; пул закрывается после. Тест: Task 3, `shutdown.int-spec.ts` (`keeps the database pool open…`).
6. **Неверный или отсутствующий `DATABASE_URL`.** Процесс не стартует и называет переменную. Тест: Task 1, `config.spec.ts`.

---

### Task 1: Локальная база, `DATABASE_URL` и тестовая база на каждый прогон


PostgreSQL для разработки в Docker, обязательная переменная `DATABASE_URL` с проверкой, и помощник Vitest, который создаёт отдельную базу на каждый прогон интеграционных тестов.

**Files:**
- Create: `compose.dev.yaml`
- Modify: `package.json` (весь файл: скрипты `db:up`, `db:down`)
- Modify: `apps/api/package.json` (весь файл: зависимости `pg`, `@types/pg`)
- Modify: `apps/api/src/config/config.ts` (весь файл)
- Modify: `apps/api/src/config/config.spec.ts` (весь файл)
- Modify: `apps/api/src/logging/logger.spec.ts` (весь файл: `loadConfig` получает `DATABASE_URL`)
- Modify: `apps/api/src/worker/heartbeat.service.spec.ts` (весь файл: то же)
- Create: `apps/api/test/support/db-admin.ts`
- Create: `apps/api/test/support/global-setup.ts`
- Modify: `apps/api/vitest.config.ts` (весь файл)
- Modify: `apps/api/test/support/create-test-app.ts` (весь файл)
- Modify: `apps/api/test/worker.int-spec.ts` (весь файл)
- Test: `apps/api/test/database.int-spec.ts`
- Modify: `.env.example` (весь файл)
- Modify: `README.md` (весь файл)
- Generated: `pnpm-lock.yaml`

**Interfaces:**
- Consumes (часть 1): `EnvSchema`, `loadConfig`, `createTestApp`, `TestAppOptions`, корневой `vitest.config.ts`, скрипты корневого `package.json`.
- Produces:
  - `compose.dev.yaml`: проект Compose `amin` (одно имя для всех копий репозитория), сервис `db` — `postgres:18.6`, пользователь/пароль/база `amin`, порт `127.0.0.1:55432`, том `amin-dev-db`, healthcheck;
  - корневые скрипты `pnpm db:up` (`docker compose -f compose.dev.yaml up -d --wait`) и `pnpm db:down`;
  - `AppConfig` получает `DATABASE_URL: string` (обязателен; URL со схемой `postgres` или `postgresql` и хостом) и `DATABASE_POOL_MAX: number` (целое 1…100, по умолчанию 10);
  - `apps/api/test/support/db-admin.ts`: `DEFAULT_ADMIN_URL = 'postgres://amin:amin@127.0.0.1:55432/postgres'`; `databaseUrlFor(adminUrl, database): string`; `createDatabase(adminUrl, prefix): Promise<{ name; url }>` (имя `<prefix>_<13 цифр unix ms>_<6 hex>`); `dropDatabase(adminUrl, name): Promise<void>`; `dropStaleDatabases(adminUrl, prefix, olderThanMs): Promise<string[]>` — удаляет только базы, названные ровно как `createDatabase` их называет, с отметкой времени старше срока; похожие имена не трогает;
  - `apps/api/test/support/global-setup.ts`: `globalSetup` проекта `api (integration)`; сначала удаляет базы `amin_test_*` и `amin_migrate_*` старше часа, затем создаёт базу прогона; через `project.provide` отдаёт `databaseUrl` и `adminUrl`, типы объявлены в `ProvidedContext`; адрес сервера — `TEST_DATABASE_ADMIN_URL` или `DEFAULT_ADMIN_URL`; если сервер недоступен, ошибка называет адрес без пароля и подсказывает `pnpm db:up`; тесты, которые обрывают соединения через `pg_terminate_backend`, всегда ограничивают выборку `datname = current_database()` — на одном сервере могут идти прогоны других копий репозитория;
  - `createTestApp()` передаёт в `loadConfig` `DATABASE_URL: inject('databaseUrl')`; тест worker — то же через `inject`.

- [ ] **Step 1: Локальная база и зависимости**

Создайте `compose.dev.yaml`:

```yaml
# PostgreSQL for local development and tests. Not used on the server (part 7 has its own file).
# `pnpm db:up` starts it, `pnpm db:down` stops it; the data survives restarts in the volume.
# One fixed project name: every checkout and worktree of this repository shares the same server.
name: amin

services:
  db:
    image: postgres:18.6
    environment:
      POSTGRES_USER: amin
      POSTGRES_PASSWORD: amin
      POSTGRES_DB: amin
    ports:
      # Reachable from this machine only; 55432 keeps clear of other local PostgreSQL servers.
      - '127.0.0.1:55432:5432'
    volumes:
      # PostgreSQL 18 keeps its data under /var/lib/postgresql (the older /data path refuses to start).
      - amin-dev-db:/var/lib/postgresql
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -h 127.0.0.1 -U amin -d amin']
      interval: 2s
      timeout: 3s
      retries: 15

volumes:
  amin-dev-db:
```

Замените содержимое `package.json` (в корне) целиком на:

```json
{
  "name": "amin",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@10.34.3",
  "devEngines": {
    "runtime": {
      "name": "node",
      "version": "24.21.0",
      "onFail": "download"
    }
  },
  "scripts": {
    "build": "pnpm -r build",
    "dev": "pnpm --filter @amin/api dev",
    "db:up": "docker compose -f compose.dev.yaml up -d --wait",
    "db:down": "docker compose -f compose.dev.yaml down",
    "typecheck": "tsc -p tsconfig.json && pnpm -r --parallel typecheck",
    "lint": "eslint .",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "test": "vitest run",
    "check": "pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build"
  },
  "devDependencies": {
    "@eslint/js": "10.0.1",
    "@types/node": "catalog:",
    "eslint": "10.12.0",
    "eslint-config-prettier": "10.1.8",
    "prettier": "3.9.9",
    "typescript": "catalog:",
    "typescript-eslint": "8.71.1",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Замените содержимое `apps/api/package.json` целиком на:

```json
{
  "name": "@amin/api",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "files": [
    "dist"
  ],
  "scripts": {
    "build": "tsc -b tsconfig.build.json --force",
    "dev": "trap 'exit 0' INT; export NODE_ENV=\"${NODE_ENV:-development}\"; tsc -b tsconfig.build.json --force && { tsc -b tsconfig.build.json --watch --preserveWatchOutput & node --env-file-if-exists=../../.env --watch --watch-preserve-output dist/main.js & node --env-file-if-exists=../../.env --watch --watch-preserve-output dist/worker.js & wait; }",
    "start": "node dist/main.js",
    "start:worker": "node dist/worker.js",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@amin/contracts": "workspace:*",
    "@fastify/helmet": "13.1.1",
    "@nestjs/common": "12.1.2",
    "@nestjs/core": "12.1.2",
    "@nestjs/platform-fastify": "12.1.2",
    "fastify": "5.12.5",
    "nestjs-pino": "5.3.1",
    "pg": "8.23.1",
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
    "pino-pretty": "13.2.0",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Run: `pnpm install`

Expected: код выхода 0, без предупреждений `Ignored build scripts`.

Run: `pnpm db:up`

Expected: код выхода 0; последние строки — `Container amin-db-1  Waiting` и `Container amin-db-1  Healthy`. Первый запуск скачивает образ и занимает дольше. Если контейнер `amin-db-1` уже запущен из другой копии репозитория, вывод будет `Container amin-db-1  Running` и `Healthy` — это тот же сервер, так и задумано.

- [ ] **Step 2: Написать падающие тесты и тестовый помощник базы**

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

Замените содержимое `apps/api/src/logging/logger.spec.ts` целиком на:

```ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type SerializedRequest, type SerializedResponse, stdSerializers } from 'pino';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import {
  buildLoggerParams,
  isHealthProbe,
  MAX_LOGGED_HEADER_LENGTH,
  MAX_LOGGED_URL_LENGTH,
  serializeError,
  serializeRequest,
  serializeResponse,
} from './logger.js';

/** The variables without defaults; the logger reads none of them. */
const ENV = { DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin' };

describe('isHealthProbe', () => {
  it.each(['/api/health', '/api/health?verbose=1', '/api/health/ready'])(
    'is true for %s',
    (url) => {
      expect(isHealthProbe(url)).toBe(true);
    },
  );

  it.each(['/api/healthy', '/api/managers', '/health', '/', undefined])(
    'is false for %s',
    (url) => {
      expect(isHealthProbe(url)).toBe(false);
    },
  );
});

describe('serializeRequest', () => {
  /** A request the way the logging library hands it to a serializer. */
  const request = (raw: object): SerializedRequest => ({
    id: 'req-1',
    method: 'POST',
    url: '/api/leads?token=query-secret',
    query: { token: 'query-secret' },
    params: {},
    headers: {
      host: 'example.test',
      cookie: 'sid=cookie-secret',
      authorization: 'Bearer bearer-secret',
      'x-api-key': 'key-secret',
      'user-agent': 'vitest',
      'content-type': 'application/json',
      'content-length': '17',
    },
    remoteAddress: '172.18.0.5',
    remotePort: 51_234,
    raw: raw as IncomingMessage,
  });

  it('keeps the id, method, path, client address and the listed headers, and nothing else', () => {
    expect(serializeRequest(request({ ip: '203.0.113.7' }))).toEqual({
      id: 'req-1',
      method: 'POST',
      url: '/api/leads',
      ip: '203.0.113.7',
      headers: {
        'user-agent': 'vitest',
        'content-type': 'application/json',
        'content-length': '17',
      },
    });
  });

  it('falls back to the address of the connection when no client address was resolved', () => {
    expect(serializeRequest(request({}))).toMatchObject({ ip: '172.18.0.5' });
  });

  it('cuts a long header value and marks the cut', () => {
    const long = request({});
    long.headers['user-agent'] = 'a'.repeat(10_000);

    const logged = serializeRequest(long) as { headers: Record<string, string> };

    expect(logged.headers['user-agent']).toBe(`${'a'.repeat(MAX_LOGGED_HEADER_LENGTH)}…`);
    expect(logged.headers['content-type']).toBe('application/json');
  });

  it('cuts a long path and marks the cut', () => {
    const path = `/api/${'p'.repeat(10_000)}`;
    const long = { ...request({}), url: `${path}?token=query-secret` };

    expect(serializeRequest(long).url).toBe(`${path.slice(0, MAX_LOGGED_URL_LENGTH)}…`);
  });
});

describe('serializeResponse', () => {
  it('keeps the status and the listed headers, and nothing else', () => {
    const response: SerializedResponse = {
      statusCode: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-length': '15',
        'set-cookie': 'sid=cookie-secret; HttpOnly',
        'x-request-id': 'req-1',
      },
      raw: {} as ServerResponse,
    };

    expect(serializeResponse(response)).toEqual({
      statusCode: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'content-length': '15' },
    });
  });

  it('keeps a header value that is a number as it is', () => {
    const response: SerializedResponse = {
      statusCode: 200,
      // The type says string, but Node.js keeps a header set as a number as a number.
      headers: { 'content-length': 15 } as unknown as Record<string, string>,
      raw: {} as ServerResponse,
    };

    expect(serializeResponse(response)).toEqual({
      statusCode: 200,
      headers: { 'content-length': 15 },
    });
  });
});

describe('serializeError', () => {
  /** The logging library runs its standard error serializer first, then ours. */
  const serialize = (error: Error): unknown => serializeError(stdSerializers.err(error));

  it('keeps the class, message, stack and code of an error', () => {
    const error = Object.assign(new TypeError('boom'), { code: 'E_BOOM' });

    expect(serialize(error)).toEqual({
      type: 'TypeError',
      message: 'boom',
      stack: error.stack,
      code: 'E_BOOM',
    });
  });

  it('drops everything else a library attached to the error', () => {
    const error = Object.assign(new Error('request failed'), {
      config: { headers: { authorization: 'Bearer bearer-secret' } },
      params: ['param-secret'],
      code: 500,
    });

    const logged = serialize(error);

    expect(Object.keys(logged as object).sort()).toEqual(['message', 'stack', 'type']);
    expect(JSON.stringify(logged)).not.toContain('secret');
  });

  it('keeps the chain of causes in the message and the stack', () => {
    const error = new Error('outer', { cause: new TypeError('inner') });

    const logged = serialize(error) as { message: string; stack: string };

    expect(logged.message).toBe('outer: inner');
    expect(logged.stack).toContain('caused by: TypeError: inner');
  });

  it('treats the errors inside an AggregateError the same way', () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), {
      code: 'ECONNREFUSED',
      address: '127.0.0.1',
    });

    const logged = serialize(new AggregateError([refused], 'all attempts failed'));

    expect(logged).toMatchObject({ type: 'AggregateError', message: 'all attempts failed' });
    expect((logged as { aggregateErrors: unknown[] }).aggregateErrors).toEqual([
      {
        type: 'Error',
        message: 'connect ECONNREFUSED 127.0.0.1:5432',
        stack: refused.stack,
        code: 'ECONNREFUSED',
      },
    ]);
  });

  it('turns a value that is not an error into its type and text', () => {
    expect(serializeError('timed out')).toEqual({ type: 'string', message: 'timed out' });
  });

  it('does not write the contents of an object that is not an error', () => {
    expect(serializeError({ password: 'body-secret' })).toEqual({
      type: 'object',
      message: '[object Object]',
    });
  });
});

describe('buildLoggerParams', () => {
  it('uses the configured level and the serializers of this module', () => {
    const params = buildLoggerParams(loadConfig({ ...ENV, LOG_LEVEL: 'warn' }));

    expect(params.pinoHttp).toMatchObject({
      level: 'warn',
      serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    });
  });

  it('pretty-prints only in development', () => {
    const development = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'development' }));
    const production = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'production' }));
    const test = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'test' }));

    expect(development.pinoHttp).toHaveProperty('transport.target', 'pino-pretty');
    expect(production.pinoHttp).not.toHaveProperty('transport');
    expect(test.pinoHttp).not.toHaveProperty('transport');
  });

  it('writes to the given destination instead of stdout, without a pretty transport', () => {
    const destination = { write: () => undefined };

    const params = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'development' }), destination);

    expect(Array.isArray(params.pinoHttp)).toBe(true);
    const [options, stream] = params.pinoHttp as [object, unknown];
    expect(stream).toBe(destination);
    expect(options).not.toHaveProperty('transport');
  });
});
```

Замените содержимое `apps/api/src/worker/heartbeat.service.spec.ts` целиком на:

```ts
import type { PinoLogger } from 'nestjs-pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config/config.js';
import { HeartbeatService } from './heartbeat.service.js';

const HEARTBEAT_MS = 15_000;

describe('HeartbeatService', () => {
  const logger = { info: vi.fn(), debug: vi.fn() };
  let service: HeartbeatService;

  beforeEach(() => {
    vi.useFakeTimers();
    service = new HeartbeatService(
      loadConfig({
        DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
        WORKER_HEARTBEAT_MS: String(HEARTBEAT_MS),
      }),
      logger as unknown as PinoLogger,
    );
  });

  afterEach(() => {
    service.onApplicationShutdown();
    vi.useRealTimers();
  });

  it('beats once per configured interval, and not before the first one has passed', () => {
    service.onApplicationBootstrap();

    vi.advanceTimersByTime(HEARTBEAT_MS - 1);
    expect(service.beatCount).toBe(0);

    vi.advanceTimersByTime(1);
    expect(service.beatCount).toBe(1);

    vi.advanceTimersByTime(2 * HEARTBEAT_MS);
    expect(service.beatCount).toBe(3);
    expect(logger.debug).toHaveBeenLastCalledWith({ beats: 3 }, 'heartbeat');
  });

  it('does not beat after shutdown', () => {
    service.onApplicationBootstrap();
    vi.advanceTimersByTime(HEARTBEAT_MS);

    service.onApplicationShutdown('SIGTERM');
    vi.advanceTimersByTime(5 * HEARTBEAT_MS);

    expect(service.beatCount).toBe(1);
    expect(logger.info).toHaveBeenLastCalledWith({ signal: 'SIGTERM', beats: 1 }, 'worker stopped');
  });
});
```

Создайте `apps/api/test/support/db-admin.ts`:

```ts
import { randomBytes } from 'node:crypto';
import pg from 'pg';

/** The maintenance database of the development server; tests create their own databases next to it. */
export const DEFAULT_ADMIN_URL = 'postgres://amin:amin@127.0.0.1:55432/postgres';

/** The same server and credentials as `adminUrl`, pointed at another database. */
export function databaseUrlFor(adminUrl: string, database: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

async function withAdmin<T>(adminUrl: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    return await work(admin);
  } finally {
    await admin.end();
  }
}

/** Creates an empty database named `<prefix>_<unix ms>_<6 hex>` and returns its name and URL. */
export async function createDatabase(
  adminUrl: string,
  prefix: string,
): Promise<{ name: string; url: string }> {
  const name = `${prefix}_${Date.now()}_${randomBytes(3).toString('hex')}`;
  await withAdmin(adminUrl, (admin) => admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`));
  return { name, url: databaseUrlFor(adminUrl, name) };
}

/** Drops the database, closing whatever connections are still open to it. */
export async function dropDatabase(adminUrl: string, name: string): Promise<void> {
  await withAdmin(adminUrl, (admin) =>
    admin.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(name)} WITH (FORCE)`),
  );
}

/**
 * Drops the databases a killed run left behind: those named exactly like `createDatabase`
 * names them (`<prefix>_<13-digit unix ms>_<6 hex>`) whose timestamp is older than
 * `olderThanMs`. Any other name, however similar, is left alone. Returns the dropped names.
 */
export async function dropStaleDatabases(
  adminUrl: string,
  prefix: string,
  olderThanMs: number,
): Promise<string[]> {
  const cutoff = Date.now() - olderThanMs;
  const generated = new RegExp(
    `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}_(\\d{13})_[0-9a-f]{6}$`,
  );
  const stale = await withAdmin(adminUrl, async (admin) => {
    const result = await admin.query<{ datname: string }>(
      'SELECT datname FROM pg_database WHERE datname LIKE $1',
      [`${prefix.replaceAll('_', '\\_')}\\_%`],
    );
    return result.rows
      .map((row) => generated.exec(row.datname))
      .filter((match): match is RegExpExecArray => match !== null && Number(match[1]) < cutoff)
      .map((match) => match[0]);
  });
  for (const name of stale) await dropDatabase(adminUrl, name);
  return stale;
}
```

Создайте `apps/api/test/support/global-setup.ts`:

```ts
import type { TestProject } from 'vitest/node';
import { createDatabase, DEFAULT_ADMIN_URL, dropDatabase, dropStaleDatabases } from './db-admin.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** URL of the database created for this test run. */
    databaseUrl: string;
    /** Maintenance database of the same server, for tests that create databases of their own. */
    adminUrl: string;
  }
}

/** Databases of runs that were killed before their teardown are dropped after this long. */
const STALE_AFTER_MS = 60 * 60 * 1000;

/**
 * Runs once per `vitest` run, before any integration test file: creates a database that only
 * this run uses, and drops it afterwards, so runs never see each other's data. Test files
 * receive the URL through `inject('databaseUrl')`.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const adminUrl = process.env.TEST_DATABASE_ADMIN_URL ?? DEFAULT_ADMIN_URL;
  let created: { name: string; url: string };
  try {
    for (const prefix of ['amin_test', 'amin_migrate']) {
      await dropStaleDatabases(adminUrl, prefix, STALE_AFTER_MS);
    }
    created = await createDatabase(adminUrl, 'amin_test');
  } catch (error) {
    const server = new URL(adminUrl);
    server.password = '';
    throw new Error(
      `cannot prepare the test database at ${server.href} (is it running? pnpm db:up)`,
      {
        cause: error,
      },
    );
  }
  project.provide('databaseUrl', created.url);
  project.provide('adminUrl', adminUrl);
  return async () => {
    await dropDatabase(adminUrl, created.name);
  };
}
```

`globalSetup` Vitest 5 выполняется один раз в главном процессе до всех файлов тестов; в рабочие процессы значения попадают только через `project.provide()` / `inject()`. Функция, которую он возвращает, выполняется после всех файлов, даже если тесты упали.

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
    resolve: { conditions: ['@amin/source', ...defaultServerConditions] },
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
    NODE_ENV: 'test',
    LOG_LEVEL: options.logLevel ?? 'silent',
    DATABASE_URL: inject('databaseUrl'),
  });
  const moduleRef = await Test.createTestingModule({
    imports: [WebModule.forRoot(config, { logDestination: options.logDestination })],
    controllers: options.controllers ?? [],
    providers: options.providers ?? [],
  }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter(), {
    bufferLogs: true,
  });
  await configureHttpApp(app, { shutdownGraceMs: options.shutdownGraceMs });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
```

Замените содержимое `apps/api/test/worker.int-spec.ts` целиком на:

```ts
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { HeartbeatService } from '../src/worker/heartbeat.service.js';
import { createLogCapture } from './support/log-capture.js';

// Far below what the environment may set: those limits protect deployments, a test wants speed.
const HEARTBEAT_MS = 20;

// One application for the whole file: the logger is created once per process.
describe('worker role', () => {
  const capture = createLogCapture();
  let app: INestApplicationContext;
  let heartbeat: HeartbeatService;
  let closed = false;

  beforeAll(async () => {
    const config = {
      ...loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'debug', DATABASE_URL: inject('databaseUrl') }),
      WORKER_HEARTBEAT_MS: HEARTBEAT_MS,
    };
    app = await createWorkerApp(config, { logDestination: capture.destination });
    heartbeat = app.get(HeartbeatService);
  });

  afterAll(async () => {
    if (!closed) await app.close();
  });

  it('announces the start once, at info level, with the configured interval', () => {
    const started = capture.entries().filter((entry) => entry.msg === 'worker started');

    expect(started).toHaveLength(1);
    expect(started[0]).toMatchObject({
      level: 30,
      context: 'HeartbeatService',
      heartbeatMs: HEARTBEAT_MS,
    });
  });

  it('keeps beating and logs each beat at debug level', async () => {
    await vi.waitFor(() => {
      expect(heartbeat.beatCount).toBeGreaterThanOrEqual(3);
    });

    const beats = capture.entries().filter((entry) => entry.msg === 'heartbeat');
    expect(beats.length).toBeGreaterThanOrEqual(3);
    expect(beats[0]).toMatchObject({ level: 20, context: 'HeartbeatService', beats: 1 });
    expect(beats[2]).toMatchObject({ level: 20, beats: 3 });
  });

  it('stops beating on close() and reports how many beats it made', async () => {
    await app.close();
    closed = true;
    const beatsAtClose = heartbeat.beatCount;

    await sleep(HEARTBEAT_MS * 4);

    expect(heartbeat.beatCount).toBe(beatsAtClose);
    const stopped = capture.entries().filter((entry) => entry.msg === 'worker stopped');
    expect(stopped).toHaveLength(1);
    expect(stopped[0]).toMatchObject({ level: 30, beats: beatsAtClose });
  });
});
```

Создайте `apps/api/test/database.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { describe, expect, inject, it } from 'vitest';
import { createDatabase, dropDatabase, dropStaleDatabases } from './support/db-admin.js';

describe('test database of this run', () => {
  it('exists, is empty and is the one the URL names', async () => {
    const url = inject('databaseUrl');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const current = await client.query<{ name: string }>('SELECT current_database() AS name');
      expect(current.rows[0]?.name).toBe(new URL(url).pathname.slice(1));
      expect(current.rows[0]?.name).toMatch(/^amin_test_\d+_[0-9a-f]{6}$/);

      const tables = await client.query(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
      );
      expect(tables.rows).toEqual([]);
    } finally {
      await client.end();
    }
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

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Падают 15 тестов `config.spec.ts`: `applies defaults…` и `reads values…` (`AssertionError: expected { NODE_ENV: 'production', …(4) } to deeply equal { NODE_ENV: 'production', …(6) }` и такой же для development), `names every invalid variable in one error` (не находит `DATABASE_URL`), `requires DATABASE_URL`, шесть `rejects DATABASE_URL=…` и пять `rejects DATABASE_POOL_MAX=…` (`AssertionError: expected [Function] to throw an error`). Остальные файлы проходят, включая новый `database.int-spec.ts`: тестовая база уже создаётся. Строки `Test Files  1 failed | 11 passed (12)` и `Tests  15 failed | 140 passed (155)`.

- [ ] **Step 4: Написать реализацию**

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

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  12 passed (12)` и `Tests  155 passed (155)`.

- [ ] **Step 6: Описать базу для разработчика**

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

| Команда             | Что делает                                                                 |
| ------------------- | -------------------------------------------------------------------------- |
| `pnpm install`      | Ставит зависимости                                                         |
| `pnpm db:up`        | Запускает PostgreSQL для разработки в Docker (порт 55432, только локально) |
| `pnpm db:down`      | Останавливает её (данные остаются в томе Docker)                           |
| `pnpm dev`          | Запускает backend (web и worker) с пересборкой и перезапуском при правках  |
| `pnpm check`        | Все проверки подряд: типы, линтер, форматирование, тесты, сборка           |
| `pnpm typecheck`    | Проверка типов                                                             |
| `pnpm lint`         | ESLint                                                                     |
| `pnpm format`       | Форматирует код Prettier                                                   |
| `pnpm format:check` | Проверяет форматирование, ничего не меняя                                  |
| `pnpm test`         | Все тесты                                                                  |
| `pnpm build`        | Сборка в `dist/`                                                           |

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
- Интеграционные тесты создают на каждый прогон отдельную базу `amin_test_…` на том же сервере и удаляют её после прогона; адрес сервера для этого — `TEST_DATABASE_ADMIN_URL` (по умолчанию локальная база).

## Backend

- `apps/api/src/main.ts` — процесс web: HTTP API на `http://127.0.0.1:3000/api`. Проверка, что он жив: `GET /api/health`.
- `apps/api/src/worker.ts` — процесс worker: порт не открывает.
- `pnpm dev` запускает оба процесса в режиме разработки (`NODE_ENV=development`) и перезапускает тот из них, чей код изменился. Останавливать только Ctrl-C: сигнал одному лишь `pnpm` оставляет дочерние процессы работать.
- Собранный код без режима разработки: после `pnpm build` — `pnpm --filter @amin/api start` (web) и `pnpm --filter @amin/api start:worker` (worker).
- Настройки берутся из переменных окружения; при `pnpm dev` они читаются из файла `.env` в корне. Список переменных и значения по умолчанию — в `.env.example`. При неверном значении процесс не стартует и пишет, какая переменная неправильная. Если `NODE_ENV` не задан, процесс работает как в production.
- Журнал — JSON-строки в stdout (при `pnpm dev` — в читаемом виде). О запросе пишется только то, что перечислено в `apps/api/src/logging/logger.ts`: идентификатор запроса, метод, путь без строки запроса, адрес клиента, статус, время и несколько заголовков; об ошибке — класс, сообщение, стек и код. Это действует для полей `req`, `res` и `err`; другие объекты (ответы библиотек, настройки запросов) в журнал не передаются. Секреты и персональные данные нельзя передавать в пути URL и добавлять в сообщения журнала и тексты ошибок.
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/**/*.int-spec.ts` и поднимают настоящее приложение. Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  155 passed (155)`.

Run: `docker exec $(docker compose -f compose.dev.yaml ps -q db) psql -U amin -d postgres -tAc "select count(*) from pg_database where datname like 'amin_test%'"`

Expected: `0` — база прогона удалена (если в этот момент тесты гоняет другая копия репозитория на том же сервере, её база прогона попадёт в счёт — повторите после её завершения).

- [ ] **Step 8: Коммит**

```bash
git add compose.dev.yaml package.json apps/api/package.json pnpm-lock.yaml apps/api/src/config apps/api/src/logging/logger.spec.ts apps/api/src/worker/heartbeat.service.spec.ts apps/api/test apps/api/vitest.config.ts .env.example README.md
git commit -m "feat(api): add the development database, DATABASE_URL and a test database per run"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Схема, миграции и их запуск под блокировкой


Таблицы `managers` и `manager_sessions` в Drizzle, два файла миграций, скрипт, который применяет их под advisory-блокировкой, и тестовая база, которая мигрируется на каждый прогон.

**Files:**
- Modify: `apps/api/package.json` (весь файл: `drizzle-orm`, `drizzle-kit`, скрипты `db:generate`, `db:check`, `migrate`)
- Modify: `pnpm-workspace.yaml` (весь файл: `allowBuilds`)
- Modify: `apps/api/tsconfig.json` (весь файл: `drizzle.config.ts` в `include`)
- Modify: `.prettierignore` (весь файл)
- Create: `apps/api/src/db/schema.ts`
- Create: `apps/api/drizzle.config.ts`
- Generated: `apps/api/drizzle/0000_init.sql`, `apps/api/drizzle/meta/0000_snapshot.json`, `apps/api/drizzle/meta/_journal.json` (создаёт `drizzle-kit generate`, коммитятся)
- Create: `apps/api/drizzle/0001_updated_at_trigger.sql` (файл создаёт `drizzle-kit generate --custom`, содержимое — из плана); `apps/api/drizzle/meta/0001_snapshot.json` — generated
- Create: `apps/api/src/db/migrate.ts`
- Create: `apps/api/src/migrate.ts`
- Modify: `apps/api/src/logging/logger.ts` (весь файл)
- Modify: `apps/api/src/logging/logger.spec.ts` (весь файл)
- Modify: `apps/api/test/support/global-setup.ts` (весь файл)
- Modify: `apps/api/test/database.int-spec.ts` (весь файл)
- Test: `apps/api/test/migrate.int-spec.ts`
- Generated: `pnpm-lock.yaml`

**Interfaces:**
- Consumes (Task 1): `AppConfig.DATABASE_URL`, `createDatabase`, `dropDatabase`, `inject('adminUrl')`, `global-setup.ts`; (часть 1): `loadConfigOrExit`, `serializeError`, `buildLoggerParams`.
- Produces:
  - `apps/api/src/db/schema.ts`: `MANAGER_ROLES = ['manager', 'admin']`, `type ManagerRole`; таблицы `managers` (`id uuid` по умолчанию `uuidv7()`, `email`, `name`, `passwordHash`, `role`, `active`, `mustChangePassword`, `createdAt`, `updatedAt`; уникальный индекс `managers_email_lower_key` по `lower(email)`; CHECK `managers_role_check`) и `managerSessions` (`id`, `managerId` → `managers.id` с каскадным удалением, `tokenHash` уникален как `manager_sessions_token_hash_key`, `expiresAt`, `createdAt`, `lastSeenAt`, `ip`, `userAgent`; индексы `manager_sessions_manager_id_idx`, `manager_sessions_expires_at_idx`); типы `Manager`, `NewManager`, `ManagerSession`, `NewManagerSession`;
  - `apps/api/src/db/migrate.ts`: `MIGRATIONS_FOLDER`, `MIGRATIONS_SCHEMA = 'drizzle'`, `MIGRATIONS_TABLE = '__drizzle_migrations'`, `MIGRATE_CONNECT_TIMEOUT_MS = 10_000`, `MIGRATE_LOCK_TIMEOUT = '10s'`; `runMigrations(connectionString: string, options?: { onLocked?; lockTimeout? }): Promise<{ applied: number }>` — отдельный `pg.Client` с таймаутом подключения; `lock_timeout` выставляется **после** взятия advisory-блокировки (ожидание самой блокировки не ограничено: второй запуск ждёт первого сколько нужно) и ограничивает ожидание блокировок таблиц самими миграциями (проверено тестом с заблокированной таблицей `managers` и ожидающим `CREATE TRIGGER`); обработчик `error` на клиенте — обрыв соединения становится обычной ошибкой с причиной (`57P01`), не падением процесса; блокировку освобождает закрытие сессии;
  - `apps/api/package.json`: `files: ["dist", "drizzle"]` — файлы миграций нужны собранному `dist/migrate.js` и попадают в образ;
  - `apps/api/src/migrate.ts` — точка входа (после сборки `apps/api/dist/migrate.js`): код выхода 0, если база актуальна, 1 — если миграция упала; строка журнала `migrations applied` с полями `applied`, `ms` или `migrations failed` с `err`;
  - `apps/api/src/logging/logger.ts`: `standaloneLoggerOptions(config, name, toStdout?)` и `createStandaloneLogger(config, name, destination?)` — логгер для процесса без NestJS, с теми же уровнем, форматом и сериализатором ошибок;
  - скрипты `apps/api`: `db:generate` (`drizzle-kit generate`), `db:check` (`drizzle-kit check`), `migrate` (`node dist/migrate.js`);
  - база прогона после `globalSetup` мигрирована: таблицы `managers`, `manager_sessions`, схема `drizzle` с таблицей миграций;
  - правило: `apps/api/drizzle/` не форматируется Prettier; `drizzle.config.ts` входит в проверку типов.

- [ ] **Step 1: Зависимости и настройки**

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
    "dev": "trap 'exit 0' INT; export NODE_ENV=\"${NODE_ENV:-development}\"; tsc -b tsconfig.build.json --force && { tsc -b tsconfig.build.json --watch --preserveWatchOutput & node --env-file-if-exists=../../.env --watch --watch-preserve-output dist/main.js & node --env-file-if-exists=../../.env --watch --watch-preserve-output dist/worker.js & wait; }",
    "db:generate": "drizzle-kit generate",
    "db:check": "drizzle-kit check",
    "migrate": "node dist/migrate.js",
    "start": "node dist/main.js",
    "start:worker": "node dist/worker.js",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@amin/contracts": "workspace:*",
    "@fastify/helmet": "13.1.1",
    "@nestjs/common": "12.1.2",
    "@nestjs/core": "12.1.2",
    "@nestjs/platform-fastify": "12.1.2",
    "drizzle-orm": "0.45.3",
    "fastify": "5.12.5",
    "nestjs-pino": "5.3.1",
    "pg": "8.23.1",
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

Замените содержимое `pnpm-workspace.yaml` целиком на:

```yaml
packages:
  - apps/*
  - packages/*

# Single source of truth for versions used by more than one workspace package.
catalog:
  '@types/node': 24.19.1
  typescript: 6.0.3
  vite: 8.3.2
  vitest: 5.0.3
  zod: 4.6.5

# Fail `pnpm install` when a dependency with an unreviewed install script appears.
# Nothing in the current dependency set needs one. Decisions go into `allowBuilds`
# (true = run the script, false = skip it), one line per package.
strictDepBuilds: true
# esbuild's install script only checks and optimises its platform binary; the binary itself comes
# from the @esbuild/<platform> optional dependency, so drizzle-kit works without running it.
allowBuilds:
  esbuild: false
```

`esbuild` приходит через drizzle-kit. Его скрипт установки только проверяет и оптимизирует платформенный бинарник, который и так приходит пакетом `@esbuild/<платформа>`; поэтому скрипт выключен, а не разрешён. Без записи в `allowBuilds` `pnpm install` завершился бы ошибкой `ERR_PNPM_IGNORED_BUILDS` из-за `strictDepBuilds`.

Замените содержимое `apps/api/tsconfig.json` целиком на:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "noEmit": true
  },
  "include": ["src", "test", "vitest.config.ts", "drizzle.config.ts"]
}
```

Замените содержимое `.prettierignore` целиком на:

```gitignore
pnpm-lock.yaml
docs/
.claude/
.worktrees/
.superpowers/
.playwright-mcp/
# Generated by drizzle-kit; kept exactly as written
apps/api/drizzle/
```

Run: `pnpm install`

Expected: код выхода 0, без предупреждений `Ignored build scripts` (строка `WARN  2 deprecated subdependencies found: @esbuild-kit/...` допустима — это транзитивные зависимости drizzle-kit).

- [ ] **Step 2: Схема и миграции**

Создайте `apps/api/src/db/schema.ts`:

```ts
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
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

export type Manager = typeof managers.$inferSelect;
export type NewManager = typeof managers.$inferInsert;
export type ManagerSession = typeof managerSessions.$inferSelect;
export type NewManagerSession = typeof managerSessions.$inferInsert;
```

Создайте `apps/api/drizzle.config.ts`:

```ts
import { defineConfig } from 'drizzle-kit';

// `drizzle-kit generate` and `check` read the schema only; the database URL is used by
// `drizzle-kit studio` or `push`, which this project does not run against real data.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  strict: true,
  verbose: true,
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgres://amin:amin@127.0.0.1:55432/amin' },
  // The same table the runtime migrator uses (src/db/migrate.ts); these are the defaults, spelled out.
  migrations: { schema: 'drizzle', table: '__drizzle_migrations' },
});
```

Run: `pnpm --filter @amin/api db:generate --name init`

Expected: вывод содержит `2 tables`, `manager_sessions 8 columns 2 indexes 1 fks`, `managers 9 columns 1 indexes 0 fks` и `[✓] Your SQL migration file ➜ drizzle/0000_init.sql`. Появляются `apps/api/drizzle/0000_init.sql`, `apps/api/drizzle/meta/0000_snapshot.json`, `apps/api/drizzle/meta/_journal.json`. Файл `0000_init.sql` должен совпадать с этим (кроме, возможно, порядка строк внутри одного `CREATE TABLE` — сравните внимательно; при любом другом отличии остановитесь):

```sql
CREATE TABLE "manager_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip" text,
	"user_agent" text,
	CONSTRAINT "manager_sessions_token_hash_key" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "managers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"must_change_password" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "managers_role_check" CHECK ("managers"."role" in ('manager', 'admin'))
);
--> statement-breakpoint
ALTER TABLE "manager_sessions" ADD CONSTRAINT "manager_sessions_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "manager_sessions_manager_id_idx" ON "manager_sessions" USING btree ("manager_id");--> statement-breakpoint
CREATE INDEX "manager_sessions_expires_at_idx" ON "manager_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "managers_email_lower_key" ON "managers" USING btree (lower("email"));
```

Run: `pnpm --filter @amin/api db:generate --custom --name updated_at_trigger`

Expected: `Prepared empty file for your custom SQL migration!` и `[✓] Your SQL migration file ➜ drizzle/0001_updated_at_trigger.sql`. В `_journal.json` появилась вторая запись с тегом `0001_updated_at_trigger`, в `meta/` — `0001_snapshot.json`.

Замените содержимое `apps/api/drizzle/0001_updated_at_trigger.sql` целиком на:

```sql
-- Custom migration (`drizzle-kit generate --custom`): drizzle-kit cannot model triggers, so this
-- file is written by hand and is not part of the schema snapshot. One function, one trigger per
-- table that has an updated_at column.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- now() is the start of the current transaction, the same clock as the column default.
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER managers_set_updated_at
BEFORE UPDATE ON managers
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
```

Run: `pnpm --filter @amin/api db:check`

Expected: `Everything's fine 🐶🔥`.

- [ ] **Step 3: Написать падающие тесты**

Замените содержимое `apps/api/src/logging/logger.spec.ts` целиком на:

```ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type SerializedRequest, type SerializedResponse, stdSerializers } from 'pino';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import {
  buildLoggerParams,
  createStandaloneLogger,
  isHealthProbe,
  standaloneLoggerOptions,
  MAX_LOGGED_HEADER_LENGTH,
  MAX_LOGGED_URL_LENGTH,
  serializeError,
  serializeRequest,
  serializeResponse,
} from './logger.js';

/** The variables without defaults; the logger reads none of them. */
const ENV = { DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin' };

describe('isHealthProbe', () => {
  it.each(['/api/health', '/api/health?verbose=1', '/api/health/ready'])(
    'is true for %s',
    (url) => {
      expect(isHealthProbe(url)).toBe(true);
    },
  );

  it.each(['/api/healthy', '/api/managers', '/health', '/', undefined])(
    'is false for %s',
    (url) => {
      expect(isHealthProbe(url)).toBe(false);
    },
  );
});

describe('serializeRequest', () => {
  /** A request the way the logging library hands it to a serializer. */
  const request = (raw: object): SerializedRequest => ({
    id: 'req-1',
    method: 'POST',
    url: '/api/leads?token=query-secret',
    query: { token: 'query-secret' },
    params: {},
    headers: {
      host: 'example.test',
      cookie: 'sid=cookie-secret',
      authorization: 'Bearer bearer-secret',
      'x-api-key': 'key-secret',
      'user-agent': 'vitest',
      'content-type': 'application/json',
      'content-length': '17',
    },
    remoteAddress: '172.18.0.5',
    remotePort: 51_234,
    raw: raw as IncomingMessage,
  });

  it('keeps the id, method, path, client address and the listed headers, and nothing else', () => {
    expect(serializeRequest(request({ ip: '203.0.113.7' }))).toEqual({
      id: 'req-1',
      method: 'POST',
      url: '/api/leads',
      ip: '203.0.113.7',
      headers: {
        'user-agent': 'vitest',
        'content-type': 'application/json',
        'content-length': '17',
      },
    });
  });

  it('falls back to the address of the connection when no client address was resolved', () => {
    expect(serializeRequest(request({}))).toMatchObject({ ip: '172.18.0.5' });
  });

  it('cuts a long header value and marks the cut', () => {
    const long = request({});
    long.headers['user-agent'] = 'a'.repeat(10_000);

    const logged = serializeRequest(long) as { headers: Record<string, string> };

    expect(logged.headers['user-agent']).toBe(`${'a'.repeat(MAX_LOGGED_HEADER_LENGTH)}…`);
    expect(logged.headers['content-type']).toBe('application/json');
  });

  it('cuts a long path and marks the cut', () => {
    const path = `/api/${'p'.repeat(10_000)}`;
    const long = { ...request({}), url: `${path}?token=query-secret` };

    expect(serializeRequest(long).url).toBe(`${path.slice(0, MAX_LOGGED_URL_LENGTH)}…`);
  });
});

describe('serializeResponse', () => {
  it('keeps the status and the listed headers, and nothing else', () => {
    const response: SerializedResponse = {
      statusCode: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-length': '15',
        'set-cookie': 'sid=cookie-secret; HttpOnly',
        'x-request-id': 'req-1',
      },
      raw: {} as ServerResponse,
    };

    expect(serializeResponse(response)).toEqual({
      statusCode: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'content-length': '15' },
    });
  });

  it('keeps a header value that is a number as it is', () => {
    const response: SerializedResponse = {
      statusCode: 200,
      // The type says string, but Node.js keeps a header set as a number as a number.
      headers: { 'content-length': 15 } as unknown as Record<string, string>,
      raw: {} as ServerResponse,
    };

    expect(serializeResponse(response)).toEqual({
      statusCode: 200,
      headers: { 'content-length': 15 },
    });
  });
});

describe('serializeError', () => {
  /** The logging library runs its standard error serializer first, then ours. */
  const serialize = (error: Error): unknown => serializeError(stdSerializers.err(error));

  it('keeps the class, message, stack and code of an error', () => {
    const error = Object.assign(new TypeError('boom'), { code: 'E_BOOM' });

    expect(serialize(error)).toEqual({
      type: 'TypeError',
      message: 'boom',
      stack: error.stack,
      code: 'E_BOOM',
    });
  });

  it('drops everything else a library attached to the error', () => {
    const error = Object.assign(new Error('request failed'), {
      config: { headers: { authorization: 'Bearer bearer-secret' } },
      params: ['param-secret'],
      code: 500,
    });

    const logged = serialize(error);

    expect(Object.keys(logged as object).sort()).toEqual(['message', 'stack', 'type']);
    expect(JSON.stringify(logged)).not.toContain('secret');
  });

  it('keeps the chain of causes in the message and the stack', () => {
    const error = new Error('outer', { cause: new TypeError('inner') });

    const logged = serialize(error) as { message: string; stack: string };

    expect(logged.message).toBe('outer: inner');
    expect(logged.stack).toContain('caused by: TypeError: inner');
  });

  it('treats the errors inside an AggregateError the same way', () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), {
      code: 'ECONNREFUSED',
      address: '127.0.0.1',
    });

    const logged = serialize(new AggregateError([refused], 'all attempts failed'));

    expect(logged).toMatchObject({ type: 'AggregateError', message: 'all attempts failed' });
    expect((logged as { aggregateErrors: unknown[] }).aggregateErrors).toEqual([
      {
        type: 'Error',
        message: 'connect ECONNREFUSED 127.0.0.1:5432',
        stack: refused.stack,
        code: 'ECONNREFUSED',
      },
    ]);
  });

  it('turns a value that is not an error into its type and text', () => {
    expect(serializeError('timed out')).toEqual({ type: 'string', message: 'timed out' });
  });

  it('does not write the contents of an object that is not an error', () => {
    expect(serializeError({ password: 'body-secret' })).toEqual({
      type: 'object',
      message: '[object Object]',
    });
  });
});

describe('buildLoggerParams', () => {
  it('uses the configured level and the serializers of this module', () => {
    const params = buildLoggerParams(loadConfig({ ...ENV, LOG_LEVEL: 'warn' }));

    expect(params.pinoHttp).toMatchObject({
      level: 'warn',
      serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    });
  });

  it('pretty-prints only in development', () => {
    const development = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'development' }));
    const production = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'production' }));
    const test = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'test' }));

    expect(development.pinoHttp).toHaveProperty('transport.target', 'pino-pretty');
    expect(production.pinoHttp).not.toHaveProperty('transport');
    expect(test.pinoHttp).not.toHaveProperty('transport');
  });

  it('writes to the given destination instead of stdout, without a pretty transport', () => {
    const destination = { write: () => undefined };

    const params = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'development' }), destination);

    expect(Array.isArray(params.pinoHttp)).toBe(true);
    const [options, stream] = params.pinoHttp as [object, unknown];
    expect(stream).toBe(destination);
    expect(options).not.toHaveProperty('transport');
  });
});

describe('createStandaloneLogger', () => {
  it('writes JSON lines with the process name, at the configured level, through the same error serializer', () => {
    const lines: string[] = [];
    const logger = createStandaloneLogger(loadConfig({ ...ENV, LOG_LEVEL: 'warn' }), 'migrate', {
      write: (line: string) => {
        lines.push(line);
      },
    });

    logger.info('not written: below the level');
    logger.error(
      { err: Object.assign(new Error('failed'), { params: ['param-secret'], code: 'E_X' }) },
      'migrations failed',
    );

    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(entry).toMatchObject({
      level: 50,
      name: 'migrate',
      msg: 'migrations failed',
      err: { type: 'Error', message: 'failed', code: 'E_X' },
    });
    expect(lines[0]).not.toContain('param-secret');
  });

  it('pretty-prints only in development, and never when writing to a given destination', () => {
    const development = standaloneLoggerOptions(
      loadConfig({ ...ENV, NODE_ENV: 'development' }),
      'x',
    );
    const production = standaloneLoggerOptions(loadConfig({ ...ENV, NODE_ENV: 'production' }), 'x');
    const captured = standaloneLoggerOptions(
      loadConfig({ ...ENV, NODE_ENV: 'development' }),
      'x',
      false,
    );

    expect(development).toHaveProperty('transport.target', 'pino-pretty');
    expect(production).not.toHaveProperty('transport');
    expect(captured).not.toHaveProperty('transport');
  });
});
```

Замените содержимое `apps/api/test/support/global-setup.ts` целиком на:

```ts
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/db/migrate.js';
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

Замените содержимое `apps/api/test/database.int-spec.ts` целиком на:

```ts
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { describe, expect, inject, it } from 'vitest';
import { createDatabase, dropDatabase, dropStaleDatabases } from './support/db-admin.js';

describe('test database of this run', () => {
  it('is the one the URL names, with the schema migrated', async () => {
    const url = inject('databaseUrl');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const current = await client.query<{ name: string }>('SELECT current_database() AS name');
      expect(current.rows[0]?.name).toBe(new URL(url).pathname.slice(1));
      expect(current.rows[0]?.name).toMatch(/^amin_test_\d+_[0-9a-f]{6}$/);

      const tables = await client.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
      );
      expect(tables.rows.map((row) => row.tablename)).toEqual(['manager_sessions', 'managers']);
    } finally {
      await client.end();
    }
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

Создайте `apps/api/test/migrate.int-spec.ts`:

```ts
import pg from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { setTimeout as sleep } from 'node:timers/promises';
import { MIGRATIONS_SCHEMA, MIGRATIONS_TABLE, runMigrations } from '../src/db/migrate.js';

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

    expect(result).toEqual({ applied: 2 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual(['manager_sessions', 'managers']);
    const triggers = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname = 'managers_set_updated_at'",
    );
    expect(triggers).toHaveLength(1);
    expect(await appliedRows(url)).toEqual([{ count: '2' }]);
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
    // Make the trigger migration pending again, then hold a lock its CREATE TRIGGER needs.
    await query(
      url,
      `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE id = (SELECT max(id) FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE})`,
    );
    await query(url, 'DROP TRIGGER managers_set_updated_at ON managers');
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

  it('applies nothing the second time', async () => {
    const url = await freshDatabase();
    await runMigrations(url);

    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '2' }]);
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
    expect(results).toEqual([{ applied: 2 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '2' }]);
  });
});
```

- [ ] **Step 4: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, код выхода 1. Vitest останавливается ещё до тестов: `globalSetup` не загружается — в выводе `Error: Failed to load url ../../src/db/migrate.js (resolved id: ../../src/db/migrate.js) in apps/api/test/support/global-setup.ts. Does the file exist?` и `Serialized Error: { code: 'ERR_LOAD_URL' }`. Строк `Test Files` и `Tests` нет.

- [ ] **Step 5: Написать реализацию**

Создайте `apps/api/src/db/migrate.ts`:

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
      migrationsFolder: MIGRATIONS_FOLDER,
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

Advisory-блокировка берётся на отдельном соединении на всё время запуска и освобождается вместе с сессией. Мигратор Drizzle сам блокировку не берёт: два запуска одновременно оба видят «ничего не применено», и второй падает на уже созданной таблице. Мигратор применяет файлы, чья отметка `when` в журнале новее последней применённой: файл со старой отметкой он молча пропустит, поэтому две ветки, добавившие миграции, сливаются с перегенерацией более старой.

Создайте `apps/api/src/migrate.ts`:

```ts
import { loadConfigOrExit } from './config/config.js';
import { runMigrations } from './db/migrate.js';
import { createStandaloneLogger } from './logging/logger.js';

// Migration entrypoint: `node dist/migrate.js`, run before the new version starts (part 7).
// Exit code 0 when the database is up to date afterwards, 1 when a migration failed.
const config = loadConfigOrExit();
const logger = createStandaloneLogger(config, 'migrate');
const started = performance.now();
try {
  const { applied } = await runMigrations(config.DATABASE_URL);
  logger.info({ applied, ms: Math.round(performance.now() - started) }, 'migrations applied');
} catch (error) {
  logger.error({ err: error }, 'migrations failed');
  process.exitCode = 1;
}
```

Замените содержимое `apps/api/src/logging/logger.ts` целиком на:

```ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DynamicModule } from '@nestjs/common';
import { LoggerModule, type Params } from 'nestjs-pino';
import {
  type DestinationStream,
  type Logger,
  type LoggerOptions,
  pino,
  type SerializedError,
  type SerializedRequest,
  type SerializedResponse,
  stdSerializers,
} from 'pino';
import type { Options } from 'pino-http';
import type { AppConfig } from '../config/config.js';

/**
 * The log holds only what this file lists. Of a request: its id, method, path, client address
 * and the headers below. No cookie, no authorization or other header, no query string and no
 * body is written, so a credential cannot leak through a header nobody thought of.
 */
export const LOGGED_REQUEST_HEADERS = Object.freeze([
  'user-agent',
  'content-type',
  'content-length',
] as const);
export const LOGGED_RESPONSE_HEADERS = Object.freeze(['content-type', 'content-length'] as const);
/**
 * Longest header value and path the log keeps, in characters; anything longer is cut. A client
 * controls both, and a 16 KB header must not turn into a 16 KB log line on every request.
 */
export const MAX_LOGGED_HEADER_LENGTH = 256;
export const MAX_LOGGED_URL_LENGTH = 512;

const HEALTH_PATH = '/api/health';

/** Fields the HTTP stack adds to Node's request object before the logging middleware runs. */
type DecoratedRequest = IncomingMessage & { originalUrl?: string; ip?: string };

/** What pino-http is about to write for a request that failed. */
interface FailedRequestFields {
  res: ServerResponse;
  err: Error;
  responseTime: number;
}

/** The path of a URL. The query string is dropped: its values may be secret or personal. */
function pathOf(url: string | undefined): string | undefined {
  return url?.split('?', 1)[0];
}

/** Health probes arrive every few seconds; logging each one would bury real requests. */
export function isHealthProbe(url: string | undefined): boolean {
  const path = pathOf(url);
  return path === HEALTH_PATH || path?.startsWith(`${HEALTH_PATH}/`) === true;
}

/**
 * The logging middleware is mounted under the API prefix, so inside it `req.url` has the
 * prefix cut off (`/health`). `originalUrl` still holds the full path (`/api/health`).
 */
function fullUrl(req: IncomingMessage): string | undefined {
  return (req as DecoratedRequest).originalUrl ?? req.url;
}

/** Cuts a string longer than `max` and marks the cut with `…`; other values pass through. */
function clip(value: unknown, max: number): unknown {
  return typeof value === 'string' && value.length > max ? `${value.slice(0, max)}…` : value;
}

function pickHeaders(
  headers: Readonly<Record<string, unknown>>,
  names: readonly string[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const name of names) {
    if (headers[name] !== undefined) picked[name] = clip(headers[name], MAX_LOGGED_HEADER_LENGTH);
  }
  return picked;
}

export function serializeRequest(req: SerializedRequest): Record<string, unknown> {
  return {
    id: req.id,
    method: req.method,
    url: clip(pathOf(req.url), MAX_LOGGED_URL_LENGTH),
    // The client address as the HTTP stack resolved it: it honours the trusted proxy.
    ip: (req.raw as DecoratedRequest).ip ?? req.remoteAddress,
    headers: pickHeaders(req.headers, LOGGED_REQUEST_HEADERS),
  };
}

export function serializeResponse(res: SerializedResponse): Record<string, unknown> {
  return {
    statusCode: res.statusCode,
    headers: pickHeaders(res.headers, LOGGED_RESPONSE_HEADERS),
  };
}

function isSerializedError(value: unknown): value is SerializedError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { message?: unknown }).message === 'string'
  );
}

/**
 * Of an error the log holds its class, message, stack and code. Libraries attach much more
 * to their errors (request options, SQL parameters, response bodies); none of that is written.
 */
export function serializeError(value: unknown): Record<string, unknown> {
  if (!isSerializedError(value)) return { type: typeof value, message: String(value) };
  const code: unknown = value['code'];
  const nested: unknown = value['aggregateErrors'];
  return {
    type: value.type,
    message: value.message,
    stack: value.stack,
    ...(typeof code === 'string' ? { code } : {}),
    ...(Array.isArray(nested) ? { aggregateErrors: nested.map(serializeError) } : {}),
  };
}

/**
 * @param destination where log lines are written; omit for stdout. Integration tests pass
 *   an in-memory stream to read what was logged.
 */
export function buildLoggerParams(config: AppConfig, destination?: DestinationStream): Params {
  const options: Options = {
    ...baseOptions(config, destination === undefined),
    serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    autoLogging: { ignore: (req) => isHealthProbe(fullUrl(req)) },
    customLogLevel: (_req, res, error) =>
      error !== undefined || res.statusCode >= 500 ? 'error' : 'info',
    // pino-http adds an error it made up ("failed with status code 500") to the line of every
    // 5xx response. The real cause is logged where the exception is handled, so it is left out.
    customErrorObject: (_req, res, _error, fields: FailedRequestFields) =>
      res.statusCode >= 500 ? { res: fields.res, responseTime: fields.responseTime } : fields,
  };
  return destination ? { pinoHttp: [options, destination] } : { pinoHttp: options };
}

/** Level and output format: the same for every process of the application. */
function baseOptions(config: AppConfig, toStdout: boolean): LoggerOptions {
  const options: LoggerOptions = { level: config.LOG_LEVEL };
  if (toStdout && config.NODE_ENV === 'development') {
    // Human-readable lines for local development; JSON on stdout everywhere else.
    // pino-pretty is a devDependency and is only loaded when this branch runs.
    options.transport = {
      target: 'pino-pretty',
      options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' },
    };
  }
  return options;
}

/**
 * Options of a logger for a process that does not run NestJS (the migration entrypoint). Same
 * level, format and error fields as the application; `name` tells the processes apart in a
 * shared log stream.
 */
export function standaloneLoggerOptions(
  config: AppConfig,
  name: string,
  toStdout = true,
): LoggerOptions {
  return {
    ...baseOptions(config, toStdout),
    name,
    // Outside pino-http nothing pre-serializes errors, so the standard serializer runs first.
    serializers: { err: stdSerializers.wrapErrorSerializer(serializeError) },
  };
}

/** @param destination where log lines are written; omit for stdout. */
export function createStandaloneLogger(
  config: AppConfig,
  name: string,
  destination?: DestinationStream,
): Logger {
  return destination
    ? pino(standaloneLoggerOptions(config, name, false), destination)
    : pino(standaloneLoggerOptions(config, name));
}

/** One logger setup shared by the web and worker roles. Import it once, in a root module. */
export function loggerModule(config: AppConfig, destination?: DestinationStream): DynamicModule {
  return LoggerModule.forRoot(buildLoggerParams(config, destination));
}
```

Добавлены `standaloneLoggerOptions` и `createStandaloneLogger`; общие части `buildLoggerParams` вынесены в `baseOptions`. Вне pino-http никто не прогоняет ошибку через стандартный сериализатор, поэтому `wrapErrorSerializer` делает это сам.

- [ ] **Step 6: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  13 passed (13)` и `Tests  164 passed (164)`.

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  164 passed (164)`.

- [ ] **Step 8: Проверить скрипт миграций вручную**

Проверка идёт на отдельной пустой базе `amin_manual`, а не на `amin`: база `amin` могла быть мигрирована файлами другой копии репозитория, и тогда их отметки времени не совпадут с вашими (ошибка `42P07 relation … already exists`). Сценарий — для `bash` (использует `PIPESTATUS`).

```bash
bash <<'EOF'
ADMIN=postgres://amin:amin@127.0.0.1:55432/postgres
DB=postgres://amin:amin@127.0.0.1:55432/amin_manual
docker exec $(docker compose -f compose.dev.yaml ps -q db) psql -U amin -d postgres -q -c "DROP DATABASE IF EXISTS amin_manual WITH (FORCE)" -c "CREATE DATABASE amin_manual"
DATABASE_URL=$DB ./node_modules/node/bin/node apps/api/dist/migrate.js | grep -o '"applied":[0-9]*,"ms":[0-9]*,"msg":"migrations applied"' | sed 's/"ms":[0-9]*,//'
echo "first run exit code: ${PIPESTATUS[0]}"
DATABASE_URL=$DB ./node_modules/node/bin/node apps/api/dist/migrate.js | grep -o '"applied":[0-9]*'
DATABASE_URL=postgres://amin:wrong@127.0.0.1:55432/amin_manual ./node_modules/node/bin/node apps/api/dist/migrate.js > "${TMPDIR:-/tmp}/amin-migrate.log" 2>&1; echo "bad password exit code: $?"
echo "error code in the log: $(grep -o '"code":"[^"]*"' "${TMPDIR:-/tmp}/amin-migrate.log"); password in the log: $(grep -c wrong "${TMPDIR:-/tmp}/amin-migrate.log")"
docker exec $(docker compose -f compose.dev.yaml ps -q db) psql -U amin -d postgres -q -c "DROP DATABASE amin_manual WITH (FORCE)"
EOF
```

Expected:

```text
"applied":2,"msg":"migrations applied"
first run exit code: 0
"applied":0
bad password exit code: 1
error code in the log: "code":"28P01"; password in the log: 0
```

- [ ] **Step 9: Коммит**

```bash
git add apps/api/package.json pnpm-lock.yaml pnpm-workspace.yaml apps/api/tsconfig.json .prettierignore apps/api/src/db apps/api/drizzle.config.ts apps/api/drizzle apps/api/src/migrate.ts apps/api/src/logging apps/api/test
git commit -m "feat(api): add the database schema and migrations that run under a lock"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Пул соединений и модуль базы


Один пул `pg` и один типизированный Drizzle на процесс, модуль, общий для web и worker, различение ошибок PostgreSQL по коду и тесты ограничений схемы.

**Files:**
- Create: `apps/api/src/db/client.ts`
- Test: `apps/api/src/db/client.spec.ts`
- Create: `apps/api/src/db/errors.ts`
- Test: `apps/api/src/db/errors.spec.ts`
- Create: `apps/api/src/db/database.module.ts`
- Modify: `apps/api/src/logging/logger.ts` (весь файл)
- Modify: `apps/api/src/logging/logger.spec.ts` (весь файл)
- Modify: `apps/api/src/web.module.ts` (весь файл)
- Modify: `apps/api/src/worker/worker.module.ts` (весь файл)
- Test: `apps/api/test/schema.int-spec.ts`
- Modify: `apps/api/test/database.int-spec.ts` (весь файл)
- Modify: `apps/api/test/shutdown.int-spec.ts` (весь файл)
- Modify: `apps/api/test/errors.int-spec.ts` (весь файл: ожидание строки журнала с причиной)

**Interfaces:**
- Consumes (Task 2): схема и типы из `schema.ts`, мигрированная база прогона; (часть 1): `APP_CONFIG`, `ConfigModule`, `loggerModule`, `createTestApp`, `PinoLogger`.
- Produces:
  - `apps/api/src/db/client.ts`: типы `Schema`, `Db` (`NodePgDatabase<Schema>`), `Tx`; константы `STATEMENT_TIMEOUT_MS = 15_000`, `CONNECTION_TIMEOUT_MS = 5_000`, `IDLE_TIMEOUT_MS = 30_000`; `poolConfig(config, applicationName): pg.PoolConfig`; `createPool(config, applicationName, onError): pg.Pool` — вешает обработчик `error` и на пул (простаивающие соединения), и на каждое выданное соединение (обрыв внутри транзакции — ошибка запроса, не падение процесса); `createDb(pool): Db`; `withTransaction(pool, work: (tx: Tx) => Promise<T>): Promise<T>` — берёт соединение явно, выполняет `work` в транзакции и всегда возвращает соединение; после ошибки самого `work` или ошибки, которую ответил сервер (нарушение ограничения), соединение остаётся рабочим; после ошибки соединения оно отдаётся пулу как сломанное, чтобы его не выдали ещё раз;
  - `apps/api/src/db/errors.ts`: `PgErrorCode` (`uniqueViolation '23505'`, `foreignKeyViolation '23503'`, `checkViolation '23514'`, `queryCanceled '57014'`); `findPgError(error): pg.DatabaseError | undefined`; `isUniqueViolation(error, constraint?): boolean`;
  - `apps/api/src/db/database.module.ts`: токены `DATABASE_POOL`, `DATABASE`; `InjectDb()`; `DatabaseLifecycle` (закрывает пул в `onApplicationShutdown`, строка `database pool closed`); глобальный `DatabaseModule.forRoot(applicationName: string)` — web передаёт `'amin-web'`, worker — `'amin-worker'`; пул подключается лениво; ошибка простаивающего соединения пишется корневым логгером (без привязки к запросу) строкой `idle database connection failed` уровня warn и не роняет процесс;
  - `serializeError` пишет причины (`cause`) вложенными объектами — у каждой свои `message` и `stack`, не больше пяти уровней — и заменяет `DrizzleQueryError` его причиной (через `raw.cause`) на любом уровне, сохраняя её `code`. Это меняет вид строк части 1: `err.message` больше не содержит текст причины, он в `err.cause.message`;
  - правило для следующих частей: `@InjectDb() private readonly db: Db`; ограничения базы проверяются через `isUniqueViolation(error, 'managers_email_lower_key')` и подобные, а не по тексту.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/db/errors.spec.ts`:

```ts
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { findPgError, isUniqueViolation, PgErrorCode } from './errors.js';

const uniqueViolation = (constraint: string): pg.DatabaseError =>
  Object.assign(
    new pg.DatabaseError('duplicate key value violates unique constraint', 0, 'error'),
    {
      code: PgErrorCode.uniqueViolation,
      constraint,
    },
  );

describe('findPgError', () => {
  it('returns the PostgreSQL error itself', () => {
    const error = uniqueViolation('managers_email_lower_key');

    expect(findPgError(error)).toBe(error);
  });

  it('finds the PostgreSQL error behind the wrappers a query library adds', () => {
    const pgError = uniqueViolation('managers_email_lower_key');
    const wrapped = new Error('Failed query', { cause: new Error('retry', { cause: pgError }) });

    expect(findPgError(wrapped)).toBe(pgError);
  });

  it.each([new Error('plain'), 'text', undefined, null, { cause: { cause: {} } }])(
    'returns undefined for %o',
    (value) => {
      expect(findPgError(value)).toBeUndefined();
    },
  );
});

describe('isUniqueViolation', () => {
  it('is true for a unique violation, of any constraint or of the named one', () => {
    const error = new Error('Failed query', { cause: uniqueViolation('managers_email_lower_key') });

    expect(isUniqueViolation(error)).toBe(true);
    expect(isUniqueViolation(error, 'managers_email_lower_key')).toBe(true);
  });

  it('is false for a unique violation of another constraint', () => {
    expect(isUniqueViolation(uniqueViolation('other_key'), 'managers_email_lower_key')).toBe(false);
  });

  it('is false for other PostgreSQL errors and for non-database errors', () => {
    const checkViolation = Object.assign(new pg.DatabaseError('check', 0, 'error'), {
      code: PgErrorCode.checkViolation,
    });

    expect(isUniqueViolation(checkViolation)).toBe(false);
    expect(isUniqueViolation(new Error('x'))).toBe(false);
  });
});
```

Создайте `apps/api/src/db/client.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import {
  CONNECTION_TIMEOUT_MS,
  IDLE_TIMEOUT_MS,
  poolConfig,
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
    });
  });

  it('keeps the limits in the range a small server can afford', () => {
    expect(STATEMENT_TIMEOUT_MS).toBe(15_000);
    expect(CONNECTION_TIMEOUT_MS).toBe(5_000);
    expect(IDLE_TIMEOUT_MS).toBe(30_000);
  });
});
```

Замените содержимое `apps/api/src/logging/logger.spec.ts` целиком на:

```ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type SerializedRequest, type SerializedResponse, stdSerializers } from 'pino';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import {
  buildLoggerParams,
  createStandaloneLogger,
  isHealthProbe,
  standaloneLoggerOptions,
  MAX_LOGGED_HEADER_LENGTH,
  MAX_LOGGED_URL_LENGTH,
  serializeError,
  serializeRequest,
  serializeResponse,
} from './logger.js';

/** The variables without defaults; the logger reads none of them. */
const ENV = { DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin' };

describe('isHealthProbe', () => {
  it.each(['/api/health', '/api/health?verbose=1', '/api/health/ready'])(
    'is true for %s',
    (url) => {
      expect(isHealthProbe(url)).toBe(true);
    },
  );

  it.each(['/api/healthy', '/api/managers', '/health', '/', undefined])(
    'is false for %s',
    (url) => {
      expect(isHealthProbe(url)).toBe(false);
    },
  );
});

describe('serializeRequest', () => {
  /** A request the way the logging library hands it to a serializer. */
  const request = (raw: object): SerializedRequest => ({
    id: 'req-1',
    method: 'POST',
    url: '/api/leads?token=query-secret',
    query: { token: 'query-secret' },
    params: {},
    headers: {
      host: 'example.test',
      cookie: 'sid=cookie-secret',
      authorization: 'Bearer bearer-secret',
      'x-api-key': 'key-secret',
      'user-agent': 'vitest',
      'content-type': 'application/json',
      'content-length': '17',
    },
    remoteAddress: '172.18.0.5',
    remotePort: 51_234,
    raw: raw as IncomingMessage,
  });

  it('keeps the id, method, path, client address and the listed headers, and nothing else', () => {
    expect(serializeRequest(request({ ip: '203.0.113.7' }))).toEqual({
      id: 'req-1',
      method: 'POST',
      url: '/api/leads',
      ip: '203.0.113.7',
      headers: {
        'user-agent': 'vitest',
        'content-type': 'application/json',
        'content-length': '17',
      },
    });
  });

  it('falls back to the address of the connection when no client address was resolved', () => {
    expect(serializeRequest(request({}))).toMatchObject({ ip: '172.18.0.5' });
  });

  it('cuts a long header value and marks the cut', () => {
    const long = request({});
    long.headers['user-agent'] = 'a'.repeat(10_000);

    const logged = serializeRequest(long) as { headers: Record<string, string> };

    expect(logged.headers['user-agent']).toBe(`${'a'.repeat(MAX_LOGGED_HEADER_LENGTH)}…`);
    expect(logged.headers['content-type']).toBe('application/json');
  });

  it('cuts a long path and marks the cut', () => {
    const path = `/api/${'p'.repeat(10_000)}`;
    const long = { ...request({}), url: `${path}?token=query-secret` };

    expect(serializeRequest(long).url).toBe(`${path.slice(0, MAX_LOGGED_URL_LENGTH)}…`);
  });
});

describe('serializeResponse', () => {
  it('keeps the status and the listed headers, and nothing else', () => {
    const response: SerializedResponse = {
      statusCode: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-length': '15',
        'set-cookie': 'sid=cookie-secret; HttpOnly',
        'x-request-id': 'req-1',
      },
      raw: {} as ServerResponse,
    };

    expect(serializeResponse(response)).toEqual({
      statusCode: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'content-length': '15' },
    });
  });

  it('keeps a header value that is a number as it is', () => {
    const response: SerializedResponse = {
      statusCode: 200,
      // The type says string, but Node.js keeps a header set as a number as a number.
      headers: { 'content-length': 15 } as unknown as Record<string, string>,
      raw: {} as ServerResponse,
    };

    expect(serializeResponse(response)).toEqual({
      statusCode: 200,
      headers: { 'content-length': 15 },
    });
  });
});

describe('serializeError', () => {
  /** The logging library runs its standard error serializer first, then ours. */
  const serialize = (error: Error): unknown => serializeError(stdSerializers.err(error));

  it('keeps the class, message, stack and code of an error', () => {
    const error = Object.assign(new TypeError('boom'), { code: 'E_BOOM' });

    expect(serialize(error)).toEqual({
      type: 'TypeError',
      message: 'boom',
      stack: error.stack,
      code: 'E_BOOM',
    });
  });

  it('drops everything else a library attached to the error', () => {
    const error = Object.assign(new Error('request failed'), {
      config: { headers: { authorization: 'Bearer bearer-secret' } },
      params: ['param-secret'],
      code: 500,
    });

    const logged = serialize(error);

    expect(Object.keys(logged as object).sort()).toEqual(['message', 'stack', 'type']);
    expect(JSON.stringify(logged)).not.toContain('secret');
  });

  it('writes each cause as a nested error with its own message and stack', () => {
    const inner = new TypeError('inner');
    const error = new Error('outer', { cause: inner });

    expect(serialize(error)).toEqual({
      type: 'Error',
      message: 'outer',
      stack: error.stack,
      cause: { type: 'TypeError', message: 'inner', stack: inner.stack },
    });
  });

  it('stops after five causes', () => {
    let error = new Error('level 0');
    for (let level = 1; level <= 7; level += 1)
      error = new Error(`level ${level}`, { cause: error });

    let logged = serialize(error) as { message: string; cause?: unknown };
    let links = 0;
    while (logged.cause) {
      links += 1;
      logged = logged.cause as { message: string; cause?: unknown };
    }

    expect(links).toBe(5);
    expect(logged.message).toBe('level 2');
  });

  it('unwraps a Drizzle query error wherever it sits in a cause chain', () => {
    const pgError = Object.assign(new Error('duplicate key'), { code: '23505' });
    const drizzle = new DrizzleQueryError('insert into managers ...', ['param-secret'], pgError);
    const error = new Error('could not create the manager', { cause: drizzle });

    const logged = serialize(error);

    expect(logged).toMatchObject({
      message: 'could not create the manager',
      cause: { type: 'Error', message: 'duplicate key', code: '23505' },
    });
    expect(JSON.stringify(logged)).not.toContain('param-secret');
  });

  it('treats the errors inside an AggregateError the same way', () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), {
      code: 'ECONNREFUSED',
      address: '127.0.0.1',
    });

    const logged = serialize(new AggregateError([refused], 'all attempts failed'));

    expect(logged).toMatchObject({ type: 'AggregateError', message: 'all attempts failed' });
    expect((logged as { aggregateErrors: unknown[] }).aggregateErrors).toEqual([
      {
        type: 'Error',
        message: 'connect ECONNREFUSED 127.0.0.1:5432',
        stack: refused.stack,
        code: 'ECONNREFUSED',
      },
    ]);
  });

  it('replaces a Drizzle query error, whose message repeats the SQL parameters, by its cause', () => {
    const pgError = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
      constraint: 'managers_email_lower_key',
    });
    const error = new DrizzleQueryError('insert into managers ...', ['param-secret'], pgError);

    const logged = serialize(error);

    expect(logged).toEqual({
      type: 'Error',
      message: 'duplicate key value violates unique constraint',
      stack: pgError.stack,
      code: '23505',
    });
    expect(JSON.stringify(logged)).not.toContain('param-secret');
  });

  it('keeps a Drizzle query error without a cause as it is', () => {
    const error = new DrizzleQueryError('select 1', []);

    expect(serialize(error)).toMatchObject({ type: 'DrizzleQueryError' });
  });

  it('does not fall back to the folded stack when an error has none', () => {
    const pgError = Object.assign(new Error('duplicate key'), { code: '23505' });
    const drizzle = new DrizzleQueryError('insert into managers ...', ['param-secret'], pgError);
    const error = new Error('wrapper', { cause: drizzle });
    error.stack = undefined;

    const logged = serialize(error);

    expect(logged).toMatchObject({ message: 'wrapper', stack: undefined });
    expect(JSON.stringify(logged)).not.toContain('param-secret');
  });

  it('turns a value that is not an error into its type and text', () => {
    expect(serializeError('timed out')).toEqual({ type: 'string', message: 'timed out' });
  });

  it('does not write the contents of an object that is not an error', () => {
    expect(serializeError({ password: 'body-secret' })).toEqual({
      type: 'object',
      message: '[object Object]',
    });
  });
});

describe('buildLoggerParams', () => {
  it('uses the configured level and the serializers of this module', () => {
    const params = buildLoggerParams(loadConfig({ ...ENV, LOG_LEVEL: 'warn' }));

    expect(params.pinoHttp).toMatchObject({
      level: 'warn',
      serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    });
  });

  it('pretty-prints only in development', () => {
    const development = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'development' }));
    const production = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'production' }));
    const test = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'test' }));

    expect(development.pinoHttp).toHaveProperty('transport.target', 'pino-pretty');
    expect(production.pinoHttp).not.toHaveProperty('transport');
    expect(test.pinoHttp).not.toHaveProperty('transport');
  });

  it('writes to the given destination instead of stdout, without a pretty transport', () => {
    const destination = { write: () => undefined };

    const params = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'development' }), destination);

    expect(Array.isArray(params.pinoHttp)).toBe(true);
    const [options, stream] = params.pinoHttp as [object, unknown];
    expect(stream).toBe(destination);
    expect(options).not.toHaveProperty('transport');
  });
});

describe('createStandaloneLogger', () => {
  it('writes JSON lines with the process name, at the configured level, through the same error serializer', () => {
    const lines: string[] = [];
    const logger = createStandaloneLogger(loadConfig({ ...ENV, LOG_LEVEL: 'warn' }), 'migrate', {
      write: (line: string) => {
        lines.push(line);
      },
    });

    logger.info('not written: below the level');
    logger.error(
      { err: Object.assign(new Error('failed'), { params: ['param-secret'], code: 'E_X' }) },
      'migrations failed',
    );

    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(entry).toMatchObject({
      level: 50,
      name: 'migrate',
      msg: 'migrations failed',
      err: { type: 'Error', message: 'failed', code: 'E_X' },
    });
    expect(lines[0]).not.toContain('param-secret');
  });

  it('pretty-prints only in development, and never when writing to a given destination', () => {
    const development = standaloneLoggerOptions(
      loadConfig({ ...ENV, NODE_ENV: 'development' }),
      'x',
    );
    const production = standaloneLoggerOptions(loadConfig({ ...ENV, NODE_ENV: 'production' }), 'x');
    const captured = standaloneLoggerOptions(
      loadConfig({ ...ENV, NODE_ENV: 'development' }),
      'x',
      false,
    );

    expect(development).toHaveProperty('transport.target', 'pino-pretty');
    expect(production).not.toHaveProperty('transport');
    expect(captured).not.toHaveProperty('transport');
  });
});
```

Создайте `apps/api/test/schema.int-spec.ts`:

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
      'manager_sessions_expires_at_idx',
      'manager_sessions_manager_id_idx',
      'manager_sessions_pkey',
      'manager_sessions_token_hash_key',
      'managers_email_lower_key',
      'managers_pkey',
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
    app = await createTestApp({ logLevel: 'warn', logDestination: capture.destination });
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
    expect(tables.rows.map((row) => row.tablename)).toEqual(['manager_sessions', 'managers']);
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

Замените содержимое `apps/api/test/shutdown.int-spec.ts` целиком на:

```ts
import http from 'node:http';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { Controller, Get, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Db } from '../src/db/client.js';
import { InjectDb } from '../src/db/database.module.js';
import { SHUTDOWN_GRACE_MS } from '../src/http/create-http-app.js';
import { createTestApp, type TestAppOptions } from './support/create-test-app.js';

/** Resolved by a handler the moment a request reaches it, so tests never guess with a delay. */
let handlerEntered = Promise.withResolvers<void>();

/** Stands for a database pool: request handlers need it until the application releases it. */
@Injectable()
class Resource implements OnApplicationShutdown {
  released = false;

  onApplicationShutdown(): void {
    this.released = true;
  }
}

/** Test-only routes with known durations. */
@Controller('probe')
class TimingController {
  constructor(
    private readonly resource: Resource,
    @InjectDb() private readonly db: Db,
  ) {}

  @Get('slow')
  async slow(): Promise<{ done: true }> {
    handlerEntered.resolve();
    await sleep(300);
    return { done: true };
  }

  @Get('fast')
  fast(): { ok: true } {
    return { ok: true };
  }

  @Get('database')
  async useDatabase(): Promise<{ ok: true }> {
    handlerEntered.resolve();
    await sleep(300);
    // The pool must still be open when a request that began before shutdown needs it.
    await this.db.execute(sql`SELECT 1`);
    return { ok: true };
  }

  @Get('resource')
  async useResource(): Promise<{ released: boolean }> {
    handlerEntered.resolve();
    await sleep(300);
    // What the handler finds when it reaches for the resource at the end of its work.
    return { released: this.resource.released };
  }

  @Get('stuck')
  async stuck(): Promise<never> {
    handlerEntered.resolve();
    // Never answers within a test. `ref: false`: the timer does not keep the process alive.
    await sleep(60_000, undefined, { ref: false });
    throw new Error('unreachable');
  }
}

interface Reply {
  status: number;
  connection: string | undefined;
  body: string;
}

/** GET over a kept-alive connection, the way a reverse proxy talks to the application. */
function get(port: number, path: string, agent: http.Agent): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const request = http.get({ host: '127.0.0.1', port, path, agent }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        body += chunk;
      });
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, connection: res.headers.connection, body });
      });
    });
    request.on('error', reject);
  });
}

describe('graceful shutdown of the HTTP server', () => {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  let app: NestFastifyApplication | undefined;

  async function start(options: TestAppOptions = {}): Promise<number> {
    handlerEntered = Promise.withResolvers<void>();
    app = await createTestApp({
      controllers: [TimingController],
      providers: [Resource],
      ...options,
    });
    await app.listen({ host: '127.0.0.1', port: 0 });
    return (app.getHttpServer().address() as net.AddressInfo).port;
  }

  afterEach(async () => {
    agent.destroy();
    await app?.close();
    app = undefined;
  });

  it('stays below the time a container runtime gives a process to stop', () => {
    expect(SHUTDOWN_GRACE_MS).toBeLessThan(10_000); // Docker's default stop timeout
  });

  it('finishes the request in flight, then closes without waiting for the keep-alive timeout', async () => {
    const port = await start();
    // Until shutdown begins, connections are kept alive as usual.
    expect(await get(port, '/api/probe/fast', agent)).toMatchObject({ connection: 'keep-alive' });

    const inFlight = get(port, '/api/probe/slow', agent);
    await handlerEntered.promise;
    const closeStarted = Date.now();
    const closing = app!.close();

    // The response asks the client to drop the kept-alive connection...
    expect(await inFlight).toEqual({ status: 200, connection: 'close', body: '{"done":true}' });
    await closing;
    // ...so shutdown does not wait for the client to let go of it.
    expect(Date.now() - closeStarted).toBeLessThan(2_000);
  });

  it('serves a request that is still arriving when shutdown begins', async () => {
    const port = await start();
    const server = app!.getHttpServer();
    const accepted = new Promise<net.Socket>((resolve) => {
      server.once('connection', resolve);
    });
    const socket = net.connect({ host: '127.0.0.1', port });
    let received = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      received += chunk;
    });
    const socketClosed = new Promise<void>((resolve) => {
      socket.once('close', () => {
        resolve();
      });
    });

    socket.write('GET /api/probe/fast HTTP/1.1\r\nHost: te'); // headers not finished yet
    const serverSide = await accepted;
    await vi.waitFor(() => {
      expect(serverSide.bytesRead).toBeGreaterThan(0); // the server has begun to read it
    });
    const closing = app!.close();
    await vi.waitFor(() => {
      expect(server.listening).toBe(false); // shutdown has begun
    });
    socket.write('st\r\n\r\n'); // the rest of the request arrives now
    await socketClosed;
    await closing;

    expect(received).toMatch(/^HTTP\/1\.1 200 /);
    expect(received.toLowerCase()).toContain('connection: close');
    expect(received).toContain('{"ok":true}');
  });

  it('cuts connections that are still busy when the grace period ends', async () => {
    const port = await start({ shutdownGraceMs: 300 });

    const stuck = get(port, '/api/probe/stuck', agent).then(
      () => 'answered',
      (error: NodeJS.ErrnoException) => error.code,
    );
    await handlerEntered.promise;
    const closeStarted = Date.now();
    await app!.close();
    const elapsed = Date.now() - closeStarted;

    expect(elapsed).toBeGreaterThanOrEqual(250);
    expect(elapsed).toBeLessThan(2_000);
    expect(await stuck).toBe('ECONNRESET');
  });

  it('cancels the forced cut when shutdown finishes within the grace period', async () => {
    await start({ shutdownGraceMs: 100 });
    const cut = vi.spyOn(app!.getHttpServer(), 'closeAllConnections');

    await app!.close();
    await sleep(250); // well past the grace period

    expect(cut).not.toHaveBeenCalled();
  });

  it('keeps the database pool open until the requests in flight are answered', async () => {
    const port = await start();

    const inFlight = get(port, '/api/probe/database', agent);
    await handlerEntered.promise;
    await app!.close();

    expect(await inFlight).toMatchObject({ status: 200, body: '{"ok":true}' });
  });

  it('releases what handlers use only after the requests in flight are answered', async () => {
    const port = await start();
    const resource = app!.get(Resource);

    const inFlight = get(port, '/api/probe/resource', agent);
    await handlerEntered.promise;
    await app!.close();

    // The handler was still running when shutdown began, and found the resource usable.
    expect(await inFlight).toMatchObject({ status: 200, body: '{"released":false}' });
    expect(resource.released).toBe(true);
  });
});
```

Замените содержимое `apps/api/test/errors.int-spec.ts` целиком на:

```ts
import { once } from 'node:events';
import net from 'node:net';
import { ApiErrorSchema } from '@amin/contracts';
import { Body, Controller, Get, HttpCode, HttpException, Post } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as z from 'zod';
import { BODY_LIMIT_BYTES } from '../src/http/create-http-app.js';
import { ZodValidationPipe } from '../src/http/zod-validation.pipe.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture, type LogEntry } from './support/log-capture.js';

const ItemSchema = z.object({
  name: z.string().trim().min(1).max(50),
  quantity: z.number().int().min(1).max(5).default(1),
});
type Item = z.output<typeof ItemSchema>;

/** Lets a test hold a handler until the client has gone, then let it fail. */
let handlerEntered = Promise.withResolvers<void>();
let handlerReleased = Promise.withResolvers<void>();

/** Test-only routes that fail in every way the API has to handle. */
@Controller('probe')
class FailureController {
  @Get('slow-boom')
  async slowBoom(): Promise<never> {
    handlerEntered.resolve();
    await handlerReleased.promise;
    throw new Error('db down');
  }

  @Post('items')
  @HttpCode(200)
  createItem(@Body(new ZodValidationPipe(ItemSchema)) item: Item): Item {
    return item;
  }

  @Get('boom')
  boom(): never {
    throw new Error('db password is hunter2');
  }

  @Get('taken')
  taken(): never {
    throw new HttpException('Email is taken', 409, { errorCode: 'EMAIL_TAKEN' });
  }

  @Get('bad-gateway')
  badGateway(): never {
    throw new HttpException('upstream said: internal-detail', 502, {
      cause: new Error('socket hang up'),
    });
  }

  @Get('upstream-401')
  upstream401(): never {
    // What an HTTP client library throws when a supplier answers 401.
    throw Object.assign(new Error('Response status code 401: supplier-detail'), {
      statusCode: 401,
    });
  }
}

describe('error responses', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({
      controllers: [FailureController],
      logLevel: 'error',
      logDestination: capture.destination,
    });
    // One test needs a real connection it can drop; the rest use app.inject().
    await app.listen({ host: '127.0.0.1', port: 0 });
  });

  afterAll(async () => {
    await app.close();
  });

  const postItem = (payload: unknown) =>
    app.inject({ method: 'POST', url: '/api/probe/items', payload: payload as object });

  /** Log lines of the request with this id. The app under test logs errors only. */
  const linesOf = (id: string): LogEntry[] =>
    capture.entries().filter((entry) => (entry.req as { id?: string } | undefined)?.id === id);

  /** Waits for a line with this message: lines are written after the response is sent. */
  const lineOf = (id: string, msg: string): Promise<LogEntry> =>
    vi.waitFor(() => {
      const found = linesOf(id).find((entry) => entry.msg === msg);
      if (!found) throw new Error(`no "${msg}" line yet for request ${id}`);
      return found;
    });

  it('valid input reaches the handler parsed: trimmed, defaults applied, extras dropped', async () => {
    const res = await postItem({ name: '  tea ', admin: true });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ name: 'tea', quantity: 1 });
  });

  it('invalid input -> 400 VALIDATION_FAILED with one issue per field', async () => {
    const res = await postItem({ name: '', quantity: 9 });

    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toContain('application/json');
    const error = ApiErrorSchema.parse(res.json());
    expect(error).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message: 'Request validation failed',
    });
    expect(error.issues?.map((issue) => [issue.path, issue.code])).toEqual([
      [['name'], 'too_small'],
      [['quantity'], 'too_big'],
    ]);
  });

  it('every error carries the request id of the response header', async () => {
    const res = await postItem({ name: '' });

    expect(ApiErrorSchema.parse(res.json()).requestId).toBe(res.headers['x-request-id']);
  });

  it('malformed JSON -> 400 BAD_REQUEST', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/probe/items',
      headers: { 'content-type': 'application/json' },
      payload: '{"name":',
    });

    expect(res.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('BAD_REQUEST');
  });

  it('a JSON content type with an empty body -> 400 BAD_REQUEST', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/probe/items',
      headers: { 'content-type': 'application/json' },
    });

    expect(res.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('BAD_REQUEST');
  });

  it('a body over the size limit -> 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await postItem({ name: 'x'.repeat(BODY_LIMIT_BYTES) });

    expect(res.statusCode).toBe(413);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('a body that is not JSON -> 415 UNSUPPORTED_MEDIA_TYPE', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/probe/items',
      headers: { 'content-type': 'application/xml' },
      payload: '<item/>',
    });

    expect(res.statusCode).toBe(415);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('a URL that cannot be decoded -> 400 BAD_REQUEST, without echoing the URL', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/%?token=query-secret' });

    expect(res.statusCode).toBe(400);
    const error = ApiErrorSchema.parse(res.json());
    expect(error).toMatchObject({ statusCode: 400, code: 'BAD_REQUEST', message: 'Malformed URL' });
    expect(error.requestId).toBe(res.headers['x-request-id']);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).not.toContain('query-secret');
  });

  it.each([
    ['GET', '/api/unknown'],
    ['GET', '/unknown'],
    ['POST', '/api/health'],
  ])('%s %s -> 404 NOT_FOUND as JSON', async (method, url) => {
    const res = await app.inject({ method: method as 'GET' | 'POST', url });

    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/json');
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
  });

  it('a 404 names the path without its query string', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/unknown?token=query-secret' });

    expect(res.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(res.json()).message).toBe('Cannot GET /api/unknown');
    expect(res.body).not.toContain('query-secret');
  });

  it('an HttpException keeps its status, message and errorCode', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/probe/taken' });

    expect(res.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({
      statusCode: 409,
      code: 'EMAIL_TAKEN',
      message: 'Email is taken',
    });
  });

  it('a 5xx HttpException does not reveal its message, and is logged with its cause', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/probe/bad-gateway',
      headers: { 'x-request-id': 'trace-errors-2' },
    });

    expect(res.statusCode).toBe(502);
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
    expect(res.body).not.toContain('internal-detail');

    expect(await lineOf('trace-errors-2', 'Request failed')).toMatchObject({
      level: 50,
      err: {
        type: 'HttpException',
        message: 'upstream said: internal-detail',
        cause: { message: 'socket hang up' },
      },
    });
  });

  it('an error of another library that carries a 4xx status -> 500, not passed on', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/probe/upstream-401' });

    expect(res.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(res.body).not.toContain('supplier-detail');
  });

  it('an unexpected error -> 500 without internals, and the real error is logged', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/probe/boom',
      headers: { 'x-request-id': 'trace-errors-1' },
    });

    expect(res.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(res.json())).toEqual({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      requestId: 'trace-errors-1',
    });
    expect(res.body).not.toContain('hunter2');

    const logged = await lineOf('trace-errors-1', 'Unhandled exception');
    expect(logged).toMatchObject({
      level: 50,
      err: { type: 'Error', message: 'db password is hunter2' },
    });
    expect((logged.err as { stack: string }).stack).toContain('FailureController.boom');
    // The failure is reported once; the line about the response carries no second copy.
    const responseLine = await lineOf('trace-errors-1', 'request errored');
    expect(responseLine).not.toHaveProperty('err');
    expect(linesOf('trace-errors-1')).toHaveLength(2);
  });

  it('a client that drops the connection mid-request is not logged as an error', async () => {
    const server = app.getHttpServer();
    const port = (server.address() as net.AddressInfo).port;
    const accepted = new Promise<net.Socket>((resolve) => {
      server.once('connection', resolve);
    });
    const socket = net.connect({ host: '127.0.0.1', port });
    await once(socket, 'connect');
    socket.write(
      'POST /api/probe/items HTTP/1.1\r\nHost: test\r\nX-Request-Id: trace-errors-5\r\n' +
        'Content-Type: application/json\r\nContent-Length: 1000\r\n\r\n{"name":',
    );
    const serverSide = await accepted;
    await vi.waitFor(() => {
      expect(serverSide.bytesRead).toBeGreaterThan(0); // the server has begun to read it
    });
    const serverSideClosed = new Promise<void>((resolve) => {
      serverSide.once('close', () => {
        resolve();
      });
    });
    socket.destroy();
    await serverSideClosed; // the server has noticed (its parser reports the cut-off request)

    // The later request is logged, so a line about the dropped one would exist by now.
    await app.inject({
      method: 'GET',
      url: '/api/probe/boom',
      headers: { 'x-request-id': 'trace-errors-6' },
    });
    await lineOf('trace-errors-6', 'request errored');
    expect(linesOf('trace-errors-5')).toEqual([]);
  });

  it('a failure after the client gave up on a complete request is still logged', async () => {
    const server = app.getHttpServer();
    const port = (server.address() as net.AddressInfo).port;
    const accepted = new Promise<net.Socket>((resolve) => {
      server.once('connection', resolve);
    });
    handlerEntered = Promise.withResolvers<void>();
    handlerReleased = Promise.withResolvers<void>();
    const socket = net.connect({ host: '127.0.0.1', port });
    await once(socket, 'connect');
    socket.write(
      'GET /api/probe/slow-boom HTTP/1.1\r\nHost: test\r\nX-Request-Id: trace-errors-7\r\n\r\n',
    );
    const serverSide = await accepted;
    await handlerEntered.promise;
    const serverSideClosed = new Promise<void>((resolve) => {
      serverSide.once('close', () => {
        resolve();
      });
    });
    socket.destroy();
    await serverSideClosed; // the client is gone while the handler is still working
    handlerReleased.resolve();

    expect(await lineOf('trace-errors-7', 'Unhandled exception')).toMatchObject({
      level: 50,
      err: { message: 'db down' },
    });
  });

  it('a client error is not logged as an error', async () => {
    await app.inject({
      method: 'GET',
      url: '/api/probe/taken',
      headers: { 'x-request-id': 'trace-errors-3' },
    });
    await app.inject({
      method: 'GET',
      url: '/api/probe/boom',
      headers: { 'x-request-id': 'trace-errors-4' },
    });

    // The later request is logged, so a line about the earlier one would exist by now.
    await lineOf('trace-errors-4', 'request errored');
    expect(linesOf('trace-errors-3')).toEqual([]);
  });
});
```

Новый тест `keeps the database pool open until the requests in flight are answered` закрепляет правило части 1 на настоящем пуле: освобождение пула в `onModuleDestroy` вместо `onApplicationShutdown` его роняет (проверено намеренной поломкой).

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Пять файлов не загружаются: `client.spec.ts` (`Cannot find module './client.js'`), `errors.spec.ts` (`Cannot find module './errors.js'`), `database.int-spec.ts` (`Cannot find module '../src/db/database.module.js'`), `schema.int-spec.ts` и `shutdown.int-spec.ts` (`Cannot find module '../src/db/client.js'`); в `logger.spec.ts` падают пять тестов `serializeError` (`writes each cause as a nested error…`, `stops after five causes`, `unwraps a Drizzle query error wherever…`, `replaces a Drizzle query error…`, `does not fall back to the folded stack…`), в `errors.int-spec.ts` — `a 5xx HttpException … is logged with its cause` (ждёт причину вложенным объектом). Строки `Test Files  7 failed | 9 passed (16)` и `Tests  6 failed | 155 passed (161)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/db/errors.ts`:

```ts
import pg from 'pg';

/** SQLSTATE codes the application branches on (PostgreSQL appendix A). */
export const PgErrorCode = {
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

Создайте `apps/api/src/db/client.ts`:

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
function connectionStillUsable(error: unknown): boolean {
  const code = findPgError(error)?.code;
  return code !== undefined && !code.startsWith('08') && !code.startsWith('57P');
}

const toError = (value: unknown): Error =>
  value instanceof Error ? value : new Error(String(value));
```

Создайте `apps/api/src/db/database.module.ts`:

```ts
import {
  type DynamicModule,
  Global,
  Inject,
  Injectable,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { createDb, createPool, type Db } from './client.js';

export const DATABASE_POOL = Symbol('DATABASE_POOL');
export const DATABASE = Symbol('DATABASE');

/** `constructor(@InjectDb() private readonly db: Db) {}` */
export const InjectDb = (): PropertyDecorator & ParameterDecorator => Inject(DATABASE);

/**
 * Releases the pool in `onApplicationShutdown`, after the HTTP server has drained: requests in
 * flight keep their connections until they are answered.
 */
@Injectable()
export class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(DatabaseLifecycle.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
    this.logger.info('database pool closed');
  }
}

/**
 * One connection pool and one typed Drizzle instance per process, shared by every module.
 * The pool connects lazily: a process starts even while the database is down, and reports it
 * through the readiness check and the first failing query.
 */
@Global()
@Module({})
export class DatabaseModule {
  static forRoot(applicationName: string): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [
        {
          provide: DATABASE_POOL,
          inject: [APP_CONFIG, PinoLogger],
          useFactory: (config: AppConfig, logger: PinoLogger) => {
            logger.setContext(DatabaseModule.name);
            logger.debug({ max: config.DATABASE_POOL_MAX }, 'database pool created');
            // The root logger, on purpose: an idle connection fails outside any request, while a
            // request-bound logger would tag the line with whatever request opened the connection.
            const idle = PinoLogger.root.child({ context: DatabaseModule.name });
            return createPool(config, applicationName, (error) => {
              idle.warn({ err: error }, 'idle database connection failed');
            });
          },
        },
        {
          provide: DATABASE,
          inject: [DATABASE_POOL],
          useFactory: (pool: pg.Pool): Db => createDb(pool),
        },
        DatabaseLifecycle,
      ],
      exports: [DATABASE_POOL, DATABASE],
    };
  }
}
```

Замените содержимое `apps/api/src/logging/logger.ts` целиком на:

```ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DynamicModule } from '@nestjs/common';
import { LoggerModule, type Params } from 'nestjs-pino';
import {
  type DestinationStream,
  type Logger,
  type LoggerOptions,
  pino,
  type SerializedError,
  type SerializedRequest,
  type SerializedResponse,
  stdSerializers,
} from 'pino';
import type { Options } from 'pino-http';
import type { AppConfig } from '../config/config.js';

/**
 * The log holds only what this file lists. Of a request: its id, method, path, client address
 * and the headers below. No cookie, no authorization or other header, no query string and no
 * body is written, so a credential cannot leak through a header nobody thought of.
 */
export const LOGGED_REQUEST_HEADERS = Object.freeze([
  'user-agent',
  'content-type',
  'content-length',
] as const);
export const LOGGED_RESPONSE_HEADERS = Object.freeze(['content-type', 'content-length'] as const);
/**
 * Longest header value and path the log keeps, in characters; anything longer is cut. A client
 * controls both, and a 16 KB header must not turn into a 16 KB log line on every request.
 */
export const MAX_LOGGED_HEADER_LENGTH = 256;
export const MAX_LOGGED_URL_LENGTH = 512;

const HEALTH_PATH = '/api/health';

/** Fields the HTTP stack adds to Node's request object before the logging middleware runs. */
type DecoratedRequest = IncomingMessage & { originalUrl?: string; ip?: string };

/** What pino-http is about to write for a request that failed. */
interface FailedRequestFields {
  res: ServerResponse;
  err: Error;
  responseTime: number;
}

/** The path of a URL. The query string is dropped: its values may be secret or personal. */
function pathOf(url: string | undefined): string | undefined {
  return url?.split('?', 1)[0];
}

/** Health probes arrive every few seconds; logging each one would bury real requests. */
export function isHealthProbe(url: string | undefined): boolean {
  const path = pathOf(url);
  return path === HEALTH_PATH || path?.startsWith(`${HEALTH_PATH}/`) === true;
}

/**
 * The logging middleware is mounted under the API prefix, so inside it `req.url` has the
 * prefix cut off (`/health`). `originalUrl` still holds the full path (`/api/health`).
 */
function fullUrl(req: IncomingMessage): string | undefined {
  return (req as DecoratedRequest).originalUrl ?? req.url;
}

/** Cuts a string longer than `max` and marks the cut with `…`; other values pass through. */
function clip(value: unknown, max: number): unknown {
  return typeof value === 'string' && value.length > max ? `${value.slice(0, max)}…` : value;
}

function pickHeaders(
  headers: Readonly<Record<string, unknown>>,
  names: readonly string[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const name of names) {
    if (headers[name] !== undefined) picked[name] = clip(headers[name], MAX_LOGGED_HEADER_LENGTH);
  }
  return picked;
}

export function serializeRequest(req: SerializedRequest): Record<string, unknown> {
  return {
    id: req.id,
    method: req.method,
    url: clip(pathOf(req.url), MAX_LOGGED_URL_LENGTH),
    // The client address as the HTTP stack resolved it: it honours the trusted proxy.
    ip: (req.raw as DecoratedRequest).ip ?? req.remoteAddress,
    headers: pickHeaders(req.headers, LOGGED_REQUEST_HEADERS),
  };
}

export function serializeResponse(res: SerializedResponse): Record<string, unknown> {
  return {
    statusCode: res.statusCode,
    headers: pickHeaders(res.headers, LOGGED_RESPONSE_HEADERS),
  };
}

function isSerializedError(value: unknown): value is SerializedError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { message?: unknown }).message === 'string'
  );
}

/** How many links of a cause chain are written; deeper causes are left out. */
const MAX_CAUSE_DEPTH = 5;

/**
 * Of an error the log holds its class, message, stack and code, and the same for each cause.
 * Libraries attach much more to their errors (request options, SQL parameters, response
 * bodies); none of that is written. Each link keeps its own message and stack: the standard
 * serializer folds the causes into them, which would carry a cause's text past this filter.
 */
export function serializeError(value: unknown, depth = 0): Record<string, unknown> {
  if (!isSerializedError(value)) return { type: typeof value, message: String(value) };
  const raw = value['raw'] instanceof Error ? value['raw'] : undefined;
  const cause: unknown = raw?.cause;
  // Drizzle's query error repeats the SQL and its parameters (emails, password hashes) in its
  // message. The PostgreSQL error underneath says what went wrong without them.
  if (value.type === 'DrizzleQueryError' && cause instanceof Error) {
    return serializeError(stdSerializers.err(cause), depth);
  }
  const code: unknown = value['code'];
  const nested: unknown = value['aggregateErrors'];
  return {
    type: value.type,
    message: raw?.message ?? value.message,
    // Own stack only: the standard serializer appends the causes' stacks to `value.stack`.
    stack: raw ? raw.stack : value.stack,
    ...(typeof code === 'string' ? { code } : {}),
    ...(Array.isArray(nested)
      ? { aggregateErrors: nested.map((entry) => serializeError(entry, depth)) }
      : {}),
    ...(cause instanceof Error && depth < MAX_CAUSE_DEPTH
      ? { cause: serializeError(stdSerializers.err(cause), depth + 1) }
      : {}),
  };
}

/**
 * @param destination where log lines are written; omit for stdout. Integration tests pass
 *   an in-memory stream to read what was logged.
 */
export function buildLoggerParams(config: AppConfig, destination?: DestinationStream): Params {
  const options: Options = {
    ...baseOptions(config, destination === undefined),
    serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    autoLogging: { ignore: (req) => isHealthProbe(fullUrl(req)) },
    customLogLevel: (_req, res, error) =>
      error !== undefined || res.statusCode >= 500 ? 'error' : 'info',
    // pino-http adds an error it made up ("failed with status code 500") to the line of every
    // 5xx response. The real cause is logged where the exception is handled, so it is left out.
    customErrorObject: (_req, res, _error, fields: FailedRequestFields) =>
      res.statusCode >= 500 ? { res: fields.res, responseTime: fields.responseTime } : fields,
  };
  return destination ? { pinoHttp: [options, destination] } : { pinoHttp: options };
}

/** Level and output format: the same for every process of the application. */
function baseOptions(config: AppConfig, toStdout: boolean): LoggerOptions {
  const options: LoggerOptions = { level: config.LOG_LEVEL };
  if (toStdout && config.NODE_ENV === 'development') {
    // Human-readable lines for local development; JSON on stdout everywhere else.
    // pino-pretty is a devDependency and is only loaded when this branch runs.
    options.transport = {
      target: 'pino-pretty',
      options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' },
    };
  }
  return options;
}

/**
 * Options of a logger for a process that does not run NestJS (the migration entrypoint). Same
 * level, format and error fields as the application; `name` tells the processes apart in a
 * shared log stream.
 */
export function standaloneLoggerOptions(
  config: AppConfig,
  name: string,
  toStdout = true,
): LoggerOptions {
  return {
    ...baseOptions(config, toStdout),
    name,
    // Outside pino-http nothing pre-serializes errors, so the standard serializer runs first.
    serializers: { err: stdSerializers.wrapErrorSerializer(serializeError) },
  };
}

/** @param destination where log lines are written; omit for stdout. */
export function createStandaloneLogger(
  config: AppConfig,
  name: string,
  destination?: DestinationStream,
): Logger {
  return destination
    ? pino(standaloneLoggerOptions(config, name, false), destination)
    : pino(standaloneLoggerOptions(config, name));
}

/** One logger setup shared by the web and worker roles. Import it once, in a root module. */
export function loggerModule(config: AppConfig, destination?: DestinationStream): DynamicModule {
  return LoggerModule.forRoot(buildLoggerParams(config, destination));
}
```

Изменён только `serializeError`: причины пишутся вложенными объектами с собственными сообщением и стеком (стандартный сериализатор pino склеивает их в одно сообщение, через которое текст причины обошёл бы фильтр), `DrizzleQueryError` заменяется причиной на любом уровне. Стандартный сериализатор не копирует `cause` в результат, поэтому причина берётся из исходной ошибки `raw`.

Замените содержимое `apps/api/src/web.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { DestinationStream } from 'pino';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './db/database.module.js';
import { HealthController } from './health/health.controller.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { loggerModule } from './logging/logger.js';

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
      ],
      controllers: [HealthController],
      providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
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
import { HeartbeatService } from './heartbeat.service.js';

export interface WorkerModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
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
      ],
      providers: [HeartbeatService],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  16 passed (16)` и `Tests  195 passed (195)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  195 passed (195)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(api): add the connection pool and database module shared by both roles"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Проверка готовности `GET /api/health/ready`


Ответ 200 или 503 с одинаковым телом `{ status, database }`; состояние базы запоминается, чтобы сбой давал одну строку журнала в начале и одну в конце.

**Files:**
- Modify: `packages/contracts/src/health.ts` (весь файл)
- Create: `apps/api/src/health/readiness.service.ts`
- Test: `apps/api/src/health/readiness.service.spec.ts`
- Modify: `apps/api/src/health/health.controller.ts` (весь файл)
- Modify: `apps/api/src/web.module.ts` (весь файл)
- Modify: `apps/api/test/support/create-test-app.ts` (весь файл)
- Modify: `apps/api/test/health.int-spec.ts` (весь файл)
- Test: `apps/api/test/readiness-outage.int-spec.ts`

**Interfaces:**
- Consumes (Task 3): `DATABASE_POOL`; (часть 1): `HealthController`, `createTestApp`, `createLogCapture`, `isHealthProbe` (путь `/api/health/ready` уже исключён из журнала запросов).
- Produces:
  - `@amin/contracts`: `ReadinessResponseSchema = { status: 'ok' | 'unavailable'; database: 'ok' | 'unavailable' }`, тип `ReadinessResponse`;
  - `apps/api/src/health/readiness.service.ts`: `READINESS_QUERY_TIMEOUT_MS = 2_000`; `ReadinessService.check(): Promise<ReadinessResponse>` — `SELECT 1` через пул с таймаутом запроса; при смене состояния пишет `database unavailable` (warn, с `err`) или `database available again` (info);
  - `GET /api/health/ready` → 200 `{ status: 'ok', database: 'ok' }` или 503 `{ status: 'unavailable', database: 'unavailable' }`;
  - `TestAppOptions` получает `databaseUrl?: string` — заменяет базу прогона (например, на недоступную);
  - требование к части 7: проверка состояния контейнера web использует `/api/health/ready` с таймаутом не меньше 8 секунд (до 5 секунд на подключение плюс 2 на запрос).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/health/readiness.service.spec.ts`:

```ts
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { READINESS_QUERY_TIMEOUT_MS, ReadinessService } from './readiness.service.js';

describe('ReadinessService', () => {
  /** A pool whose probe query succeeds or fails on demand. */
  function build() {
    const query = vi.fn<() => Promise<unknown>>();
    const logger = { info: vi.fn(), warn: vi.fn() };
    const service = new ReadinessService(
      { query } as unknown as pg.Pool,
      logger as unknown as PinoLogger,
    );
    return { service, query, logger };
  }

  it('probes the database with a short query timeout', async () => {
    const { service, query } = build();
    query.mockResolvedValue({ rows: [] });

    await expect(service.check()).resolves.toEqual({ status: 'ok', database: 'ok' });

    expect(query).toHaveBeenCalledWith({
      text: 'SELECT 1',
      query_timeout: READINESS_QUERY_TIMEOUT_MS,
    });
    expect(READINESS_QUERY_TIMEOUT_MS).toBe(2_000);
  });

  it('logs an outage once when it begins and once when it ends, not on every probe', async () => {
    const { service, query, logger } = build();
    const down = new Error('connect ECONNREFUSED 127.0.0.1:1');
    query.mockResolvedValueOnce({ rows: [] });
    query.mockRejectedValueOnce(down);
    query.mockRejectedValueOnce(down);
    query.mockResolvedValueOnce({ rows: [] });
    query.mockResolvedValueOnce({ rows: [] });

    const results = [];
    for (let i = 0; i < 5; i += 1) results.push((await service.check()).status);

    expect(results).toEqual(['ok', 'unavailable', 'unavailable', 'ok', 'ok']);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith({ err: down }, 'database unavailable');
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith('database available again');
  });

  it('does not announce availability on the first successful probe', async () => {
    const { service, query, logger } = build();
    query.mockResolvedValue({ rows: [] });

    await service.check();

    expect(logger.info).not.toHaveBeenCalled();
  });
});
```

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
  await configureHttpApp(app, { shutdownGraceMs: options.shutdownGraceMs });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
```

Замените содержимое `apps/api/test/health.int-spec.ts` целиком на:

```ts
import { HealthResponseSchema, ReadinessResponseSchema } from '@amin/contracts';
import { Controller, Get, Injectable, Req, Res } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REQUEST_TIMEOUT_MS } from '../src/http/create-http-app.js';
import { createTestApp } from './support/create-test-app.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

@Injectable()
class GreetingService {
  greet(): string {
    return 'hello';
  }
}

/** Test-only routes: what the server believes about the caller, and a class-typed injection. */
@Controller('probe')
class ProbeController {
  // Injected by class type only (no @Inject token): proves decorator metadata is emitted.
  constructor(private readonly greetings: GreetingService) {}

  @Get('ip')
  ip(@Req() request: FastifyRequest): { ip: string } {
    return { ip: request.ip };
  }

  @Get('greeting')
  greeting(): { greeting: string } {
    return { greeting: this.greetings.greet() };
  }

  @Get('cacheable')
  cacheable(@Res({ passthrough: true }) reply: FastifyReply): { ok: true } {
    reply.header('cache-control', 'public, max-age=60');
    return { ok: true };
  }
}

describe('web application', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProbeController], providers: [GreetingService] });
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/health', () => {
    it('answers 200 with {status:"ok"} as JSON', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health' });

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('application/json');
      expect(HealthResponseSchema.parse(res.json())).toEqual({ status: 'ok' });
    });

    it('sends security headers', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health' });

      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(res.headers['content-security-policy']).toContain("default-src 'self'");
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('does not allow other origins to read the API (no CORS headers)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/health',
        headers: { origin: 'https://other-site.example' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('forbids caching of API responses', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health' });

      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('forbids caching when the prefix is percent-encoded', async () => {
      const res = await app.inject({ method: 'GET', url: '/%61pi/health' });

      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
    });
  });

  it('lets a route choose its own caching', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/probe/cacheable' });

    expect(res.headers['cache-control']).toBe('public, max-age=60');
  });

  it('leaves caching of paths outside /api alone', async () => {
    const res = await app.inject({ method: 'GET', url: '/favicon.ico' });

    expect(res.statusCode).toBe(404);
    expect(res.headers['cache-control']).toBeUndefined();
  });

  it('limits how long a client may take to send one whole request', () => {
    const server = app.getHttpServer();

    expect(REQUEST_TIMEOUT_MS).toBe(60_000);
    expect(server.requestTimeout).toBe(REQUEST_TIMEOUT_MS);
    // A larger headers limit would become the limit of the whole request.
    expect(server.headersTimeout).toBe(REQUEST_TIMEOUT_MS);
  });

  describe('GET /api/health/ready', () => {
    it('answers 200 with every check ok while the database is reachable', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health/ready' });

      expect(res.statusCode).toBe(200);
      expect(ReadinessResponseSchema.parse(res.json())).toEqual({ status: 'ok', database: 'ok' });
    });
  });

  describe('request id', () => {
    it('generates a UUID when the caller sends none', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health' });

      expect(res.headers['x-request-id']).toMatch(UUID);
    });

    it('keeps a well-formed id sent by the caller', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/health',
        headers: { 'x-request-id': 'trace-123_ABC' },
      });

      expect(res.headers['x-request-id']).toBe('trace-123_ABC');
    });

    it.each(['has space', 'semi;colon', 'a'.repeat(129)])(
      'replaces a malformed id (%s) with a UUID',
      async (incoming) => {
        const res = await app.inject({
          method: 'GET',
          url: '/api/health',
          headers: { 'x-request-id': incoming },
        });

        expect(res.headers['x-request-id']).toMatch(UUID);
      },
    );
  });

  describe('client address behind a proxy', () => {
    it('trusts X-Forwarded-For from a peer on a private network', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/probe/ip',
        remoteAddress: '172.18.0.5',
        headers: { 'x-forwarded-for': '203.0.113.7' },
      });

      expect(res.json()).toEqual({ ip: '203.0.113.7' });
    });

    it('ignores X-Forwarded-For from a peer on a public address', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/probe/ip',
        remoteAddress: '198.51.100.20',
        headers: { 'x-forwarded-for': '203.0.113.7' },
      });

      expect(res.json()).toEqual({ ip: '198.51.100.20' });
    });
  });

  it('injects providers by class type (decorator metadata is emitted)', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/probe/greeting' });

    expect(res.json()).toEqual({ greeting: 'hello' });
  });
});
```

Создайте `apps/api/test/readiness-outage.int-spec.ts`:

```ts
import type { ReadinessResponse } from '@amin/contracts';
import { ReadinessResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

/** Nothing listens on port 1: every connection attempt is refused at once. */
const UNREACHABLE_DATABASE_URL = 'postgres://amin:amin@127.0.0.1:1/amin';

describe('readiness while the database is unreachable', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({
      databaseUrl: UNREACHABLE_DATABASE_URL,
      logLevel: 'info',
      logDestination: capture.destination,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const probe = async (): Promise<{ status: number; body: ReadinessResponse }> => {
    const res = await app.inject({ method: 'GET', url: '/api/health/ready' });
    return { status: res.statusCode, body: ReadinessResponseSchema.parse(res.json()) };
  };

  it('starts anyway and answers 503 in the readiness shape', async () => {
    expect(await probe()).toEqual({
      status: 503,
      body: { status: 'unavailable', database: 'unavailable' },
    });
  });

  it('logs the outage once, at warn level, and not again for the next probes', async () => {
    await probe();
    await probe();

    const outage = capture.entries().filter((entry) => entry.msg === 'database unavailable');
    expect(outage).toHaveLength(1);
    expect(outage[0]).toMatchObject({ level: 40, err: { code: 'ECONNREFUSED' } });
    // Not an exception: no error-level line, and probes stay out of the request log.
    expect(capture.entries().filter((entry) => entry.level === 50)).toEqual([]);
    expect(capture.entries().filter((entry) => 'res' in entry)).toEqual([]);
  });
});
```

Приложение этого файла указывает на порт 1, где никто не слушает: каждая попытка подключения отклоняется сразу, поэтому тест не ждёт таймаутов.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `readiness.service.spec.ts` не загружается (`Cannot find module './readiness.service.js'`); в `health.int-spec.ts` падает `answers 200 with every check ok…` (`AssertionError: expected 404 to be 200`); оба теста `readiness-outage.int-spec.ts` падают с `TypeError: Cannot read properties of undefined (reading 'parse')` — схемы `ReadinessResponseSchema` ещё нет. Строки `Test Files  3 failed | 15 passed (18)` и `Tests  3 failed | 195 passed (198)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `packages/contracts/src/health.ts` целиком на:

```ts
import * as z from 'zod';

/** Response of `GET /api/health`: the process is up. */
export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

const Availability = z.enum(['ok', 'unavailable']);

/** Response of `GET /api/health/ready`: whether the process can serve requests (HTTP 200 or 503). */
export const ReadinessResponseSchema = z.object({
  status: Availability,
  database: Availability,
});
export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;
```

Создайте `apps/api/src/health/readiness.service.ts`:

```ts
import type { ReadinessResponse } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { DATABASE_POOL } from '../db/database.module.js';

/** A probe must answer fast: a database that takes longer than this is reported as unavailable. */
export const READINESS_QUERY_TIMEOUT_MS = 2_000;

// pg honours `query_timeout` on a single query (client.js) but its types list it only per client.
const PROBE: pg.QueryConfig & { query_timeout: number } = {
  text: 'SELECT 1',
  query_timeout: READINESS_QUERY_TIMEOUT_MS,
};

/**
 * Answers the readiness probe. The state is remembered so that an outage produces one log line
 * when it begins and one when it ends, not one per probe.
 */
@Injectable()
export class ReadinessService {
  private databaseAvailable: boolean | undefined;

  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(ReadinessService.name) private readonly logger: PinoLogger,
  ) {}

  async check(): Promise<ReadinessResponse> {
    const database = await this.checkDatabase();
    return { status: database, database };
  }

  private async checkDatabase(): Promise<ReadinessResponse['database']> {
    try {
      await this.pool.query(PROBE);
      if (this.databaseAvailable === false) this.logger.info('database available again');
      this.databaseAvailable = true;
      return 'ok';
    } catch (error) {
      if (this.databaseAvailable !== false) {
        this.logger.warn({ err: error }, 'database unavailable');
      }
      this.databaseAvailable = false;
      return 'unavailable';
    }
  }
}
```

`query_timeout` на отдельный запрос драйвер `pg` поддерживает (читает из объекта запроса), но в его типах поле описано только для клиента, поэтому тип расширен на месте.

Замените содержимое `apps/api/src/health/health.controller.ts` целиком на:

```ts
import type { HealthResponse, ReadinessResponse } from '@amin/contracts';
import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { ReadinessService } from './readiness.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  /** Liveness: the process is up and serving HTTP. Checks no dependency. */
  @Get()
  check(): HealthResponse {
    return { status: 'ok' };
  }

  /**
   * Readiness: the process can serve requests. Answers 503 with the same body shape when it
   * cannot — by status code, not by exception, so an outage is not logged as an error per probe.
   */
  @Get('ready')
  async ready(@Res({ passthrough: true }) reply: FastifyReply): Promise<ReadinessResponse> {
    const result = await this.readiness.check();
    if (result.status !== 'ok') reply.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
```

Замените содержимое `apps/api/src/web.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { DestinationStream } from 'pino';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './db/database.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { loggerModule } from './logging/logger.js';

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
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  18 passed (18)` и `Tests  201 passed (201)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  201 passed (201)`.

- [ ] **Step 6: Проверить собранный сервер с базой и без неё**

```bash
LOG="${TMPDIR:-/tmp}/amin-web.log"   # port 3411 has to be free
PORT=3411 DATABASE_URL=postgres://amin:amin@127.0.0.1:55432/amin ./node_modules/node/bin/node apps/api/dist/main.js > "$LOG" 2>&1 &
WEB_PID=$!
for _ in $(seq 1 50); do curl -sf http://127.0.0.1:3411/api/health > /dev/null && break; sleep 0.2; done
echo "with the database: $(curl -s -w ' %{http_code}' http://127.0.0.1:3411/api/health/ready)"
kill -TERM "$WEB_PID"; wait "$WEB_PID"; echo "exit code after SIGTERM: $?"
PORT=3411 DATABASE_URL=postgres://amin:amin@127.0.0.1:1/amin ./node_modules/node/bin/node apps/api/dist/main.js > "$LOG" 2>&1 &
WEB_PID=$!
for _ in $(seq 1 50); do curl -sf http://127.0.0.1:3411/api/health > /dev/null && break; sleep 0.2; done
echo "without the database: $(curl -s -w ' %{http_code}' http://127.0.0.1:3411/api/health/ready)"
curl -s -o /dev/null http://127.0.0.1:3411/api/health/ready
kill -TERM "$WEB_PID"; wait "$WEB_PID"; echo "exit code after SIGTERM: $?"
echo "outage lines: $(grep -c 'database unavailable' "$LOG"); error-level lines: $(grep -c '"level":50' "$LOG"); pool closed: $(grep -c 'database pool closed' "$LOG")"
```

Expected:

```text
with the database: {"status":"ok","database":"ok"} 200
exit code after SIGTERM: 0
without the database: {"status":"unavailable","database":"unavailable"} 503
exit code after SIGTERM: 0
outage lines: 1; error-level lines: 0; pool closed: 1
```

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src/health.ts apps/api/src apps/api/test
git commit -m "feat(api): add the readiness check backed by the database"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Скрипты базы, миграции при старте dev-режима и описание


Корневые команды `pnpm db:migrate` и `pnpm db:generate`, применение миграций при каждом старте `pnpm dev`, описание работы с базой в README.

**Files:**
- Modify: `package.json` (весь файл)
- Modify: `apps/api/package.json` (весь файл: скрипт `dev`)
- Modify: `README.md` (весь файл)

**Interfaces:**
- Consumes (Task 2): `apps/api/dist/migrate.js`, скрипты `db:generate`, `migrate` пакета api; (Task 4): `GET /api/health/ready`.
- Produces:
  - скрипт `migrate:local` пакета api (`node --env-file-if-exists=../../.env dist/migrate.js`) и корневые скрипты: `pnpm db:migrate` (сборка api и `migrate:local`, то есть `DATABASE_URL` берётся из окружения или из `.env`), `pnpm db:generate` (прокси к `drizzle-kit generate`; имя — `pnpm db:generate --name <имя>`);
  - `pnpm dev` после первой сборки запускает `dist/migrate.js` с переменными из `.env`, и только потом процессы; упавшая миграция останавливает dev-режим;
  - README: раздел «База данных» описывает запуск, миграции, порядок изменения схемы и доступ к базе из кода.

- [ ] **Step 1: Скрипты**

Замените содержимое `package.json` (в корне) целиком на:

```json
{
  "name": "amin",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@10.34.3",
  "devEngines": {
    "runtime": {
      "name": "node",
      "version": "24.21.0",
      "onFail": "download"
    }
  },
  "scripts": {
    "build": "pnpm -r build",
    "dev": "pnpm --filter @amin/api dev",
    "db:up": "docker compose -f compose.dev.yaml up -d --wait",
    "db:down": "docker compose -f compose.dev.yaml down",
    "db:migrate": "pnpm --filter @amin/api build && pnpm --filter @amin/api migrate:local",
    "db:generate": "pnpm --filter @amin/api db:generate",
    "typecheck": "tsc -p tsconfig.json && pnpm -r --parallel typecheck",
    "lint": "eslint .",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "test": "vitest run",
    "check": "pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build"
  },
  "devDependencies": {
    "@eslint/js": "10.0.1",
    "@types/node": "catalog:",
    "eslint": "10.12.0",
    "eslint-config-prettier": "10.1.8",
    "prettier": "3.9.9",
    "typescript": "catalog:",
    "typescript-eslint": "8.71.1",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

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
    "start": "node dist/main.js",
    "start:worker": "node dist/worker.js",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@amin/contracts": "workspace:*",
    "@fastify/helmet": "13.1.1",
    "@nestjs/common": "12.1.2",
    "@nestjs/core": "12.1.2",
    "@nestjs/platform-fastify": "12.1.2",
    "drizzle-orm": "0.45.3",
    "fastify": "5.12.5",
    "nestjs-pino": "5.3.1",
    "pg": "8.23.1",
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

В скрипте `dev` между первой сборкой и запуском процессов добавлен `node --env-file-if-exists=../../.env dist/migrate.js &&`.

- [ ] **Step 2: README**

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

| Команда             | Что делает                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm install`      | Ставит зависимости                                                                       |
| `pnpm db:up`        | Запускает PostgreSQL для разработки в Docker (порт 55432, только локально)               |
| `pnpm db:down`      | Останавливает её (данные остаются в томе Docker)                                         |
| `pnpm db:migrate`   | Собирает backend и применяет миграции к базе из `DATABASE_URL` (из окружения или `.env`) |
| `pnpm db:generate`  | Создаёт файл миграции по изменениям в `apps/api/src/db/schema.ts`                        |
| `pnpm dev`          | Запускает backend (web и worker) с пересборкой и перезапуском при правках                |
| `pnpm check`        | Все проверки подряд: типы, линтер, форматирование, тесты, сборка                         |
| `pnpm typecheck`    | Проверка типов                                                                           |
| `pnpm lint`         | ESLint                                                                                   |
| `pnpm format`       | Форматирует код Prettier                                                                 |
| `pnpm format:check` | Проверяет форматирование, ничего не меняя                                                |
| `pnpm test`         | Все тесты                                                                                |
| `pnpm build`        | Сборка в `dist/`                                                                         |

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
- Схема описана в `apps/api/src/db/schema.ts` (Drizzle); миграции лежат в `apps/api/drizzle/` и применяются скриптом `apps/api/dist/migrate.js` под блокировкой, поэтому его можно запускать с любого числа процессов и при каждом деплое. `pnpm dev` применяет миграции при старте. Порядок изменения схемы: правка `schema.ts` → `pnpm db:generate --name <что_изменилось>` → проверка SQL в новом файле → `pnpm db:migrate`. Триггеры и другое, чего Drizzle не описывает, добавляются файлом `pnpm db:generate --custom --name <имя>`. Все копии репозитория делят одну базу `amin`; если ветки расходятся по миграциям, задайте ветке свою базу через `DATABASE_URL` в `.env`: мигратор применяет файлы по отметке времени в журнале — файл старше последней применённой миграции он молча пропустит, а более новый с теми же таблицами упадёт с `42P07`.
- Из кода база доступна через `DatabaseModule`: `@InjectDb() db: Db` — типизированный Drizzle; пул подключений — `DATABASE_POOL`. Транзакции — только через `withTransaction(pool, async (tx) => …)` из `apps/api/src/db/client.ts` (не `db.transaction()`: в drizzle-orm 0.45 соединение с неудавшимся `BEGIN` не возвращается в пул). Пул закрывается в `onApplicationShutdown`, после ответа на текущие запросы. Ошибки базы различаются по коду через `findPgError` и `isUniqueViolation` из `apps/api/src/db/errors.ts`.

## Backend

- `apps/api/src/main.ts` — процесс web: HTTP API на `http://127.0.0.1:3000/api`. Проверка, что он жив: `GET /api/health`; что готов обслуживать запросы (база доступна): `GET /api/health/ready` — 200 или 503 с одинаковым телом `{ status, database }`.
- `apps/api/src/worker.ts` — процесс worker: порт не открывает.
- `pnpm dev` запускает оба процесса в режиме разработки (`NODE_ENV=development`) и перезапускает тот из них, чей код изменился. Останавливать только Ctrl-C: сигнал одному лишь `pnpm` оставляет дочерние процессы работать.
- Собранный код без режима разработки: после `pnpm build` — `pnpm --filter @amin/api start` (web) и `pnpm --filter @amin/api start:worker` (worker).
- Настройки берутся из переменных окружения; при `pnpm dev` они читаются из файла `.env` в корне. Список переменных и значения по умолчанию — в `.env.example`. При неверном значении процесс не стартует и пишет, какая переменная неправильная. Если `NODE_ENV` не задан, процесс работает как в production.
- Журнал — JSON-строки в stdout (при `pnpm dev` — в читаемом виде). О запросе пишется только то, что перечислено в `apps/api/src/logging/logger.ts`: идентификатор запроса, метод, путь без строки запроса, адрес клиента, статус, время и несколько заголовков; об ошибке — класс, сообщение, стек и код. Это действует для полей `req`, `res` и `err`; другие объекты (ответы библиотек, настройки запросов) в журнал не передаются. Секреты и персональные данные нельзя передавать в пути URL и добавлять в сообщения журнала и тексты ошибок.
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/**/*.int-spec.ts` и поднимают настоящее приложение. Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

- [ ] **Step 3: Проверить dev-режим с базой**

Сохраните сценарий во временный файл и запустите его (порт 3412 должен быть свободен; локальная база запущена).

```bash
cat > "${TMPDIR:-/tmp}/amin-dev-smoke.sh" <<'EOF'
set -u -m
LOG="${TMPDIR:-/tmp}/amin-dev.log"
wait_for_health() { for _ in $(seq 1 150); do curl -sf http://127.0.0.1:3412/api/health > /dev/null && break; sleep 0.2; done; }
PORT=3412 DATABASE_URL=postgres://amin:amin@127.0.0.1:55432/amin pnpm dev > "$LOG" 2>&1 &
PGID=$!
wait_for_health
echo "migrations on start: $(grep -c 'migrations applied' "$LOG")"
echo "ready: $(curl -s -w ' %{http_code}' http://127.0.0.1:3412/api/health/ready)"
kill -INT -- -"$PGID"
wait "$PGID"; code=$?
case $code in 0|130) echo "pnpm dev stopped by Ctrl-C: yes" ;; *) echo "pnpm dev stopped by Ctrl-C: exit code $code" ;; esac
sleep 1
echo "leftover dev processes: $(pgrep -g "$PGID" | wc -l | tr -d ' ')"
EOF
bash "${TMPDIR:-/tmp}/amin-dev-smoke.sh"
```

Expected:

```text
migrations on start: 1
ready: {"status":"ok","database":"ok"} 200
pnpm dev stopped by Ctrl-C: yes
leftover dev processes: 0
```

Между строками может появиться уведомление bash `[1]+  Interrupt: 2 …` — это не ошибка.

- [ ] **Step 4: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  201 passed (201)`.

- [ ] **Step 5: Коммит**

```bash
git add package.json apps/api/package.json README.md
git commit -m "chore: add database scripts, migrate on dev start and document the database"
```

Run: `git status --short`

Expected: пустой вывод.
