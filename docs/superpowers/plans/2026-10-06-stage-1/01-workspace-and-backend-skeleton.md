# Этап 1, часть 1. Каркас репозитория и backend — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Монорепозиторий с автоматическими проверками качества и запускаемым backend в двух ролях (web и worker): настройки из окружения, журнал, единый формат ошибок, проверка входных данных, корректная остановка.

**Architecture:** pnpm workspace из двух пакетов: `packages/contracts` (zod-схемы и типы API, без серверного кода) и `apps/api` (NestJS 12 на Fastify 5, ESM). Один код собирается в `apps/api/dist` и запускается двумя точками входа: `main.js` — HTTP API (роль web), `worker.js` — фоновые задачи без открытого порта (роль worker). Проверка типов, линтер и тесты читают `@amin/contracts` прямо из исходников через условие экспорта `@amin/source`. Сборка, dev-режим и production читают его `dist`; в dev-режиме `dist` пересобирает `tsc -b --watch` по ссылке `references`.

**Tech Stack:** Node.js 24.21.0 (версию закрепляет и скачивает pnpm), pnpm 10.34.3, TypeScript 6.0.3, NestJS 12.1.2, Fastify 5.12.5, zod 4.6.5, nestjs-pino 5.3.1 + pino 10.4.0, Vitest 5.0.3 + Vite 8.3.2, ESLint 10.12.0 + typescript-eslint 8.71.1, Prettier 3.9.9.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 2 (решения), 3 (устройство системы), 12 (безопасность), 13 (инфраструктура), 14 (тестирование). Общий план этапа и правила выполнения: `docs/superpowers/plans/2026-10-06-stage-1/README.md`.

**Откуда взят код плана.** Весь код и все команды этого плана были выполнены в черновой копии репозитория: после каждой задачи `pnpm check` завершался с кодом 0, а «красный» запуск тестов до реализации давал именно те сообщения, что указаны в шагах. Текст файлов вставлен в план скриптом из той копии, без ручной перепечатки. Если при выполнении результат команды отличается от указанного в шаге, это расхождение плана с реальностью: остановитесь и сообщите, не подгоняйте код наугад.

**После выполнения.** Итоговая проверка ветки внесла небольшие правки отдельными коммитами поверх восьми задач (перечислены в README этапа, раздел 13). Текст плана оставлен как выполненный: его код — состояние до этих правок.

**Сколько тестов проходит после каждой задачи** (строка `Tests` в выводе `pnpm test`):

| После задачи | Tests | Test Files |
| --- | --- | --- |
| 1 | 9 passed | 1 passed |
| 2 | 21 passed | 2 passed |
| 3 | 37 passed | 3 passed |
| 4 | 62 passed | 5 passed |
| 5 | 117 passed | 8 passed |
| 6 | 131 passed | 10 passed |
| 7 | 137 passed | 11 passed |
| 8 | 137 passed | 11 passed |

**Часть готова, когда** все восемь задач закоммичены, `pnpm check` из корня завершается с кодом 0, `./node_modules/node/bin/node apps/api/dist/main.js` отвечает `{"status":"ok"}` на `GET /api/health`, а оба процесса (`main.js`, `worker.js`) завершаются с кодом 0 по сигналу SIGTERM.

## Global Constraints

Эти правила действуют в каждой задаче, даже если в её тексте не повторены.

1. **Рабочая папка и инструменты.** Все команды выполняются из корня репозитория (рабочей копии этой части). Используется только `pnpm` (`pnpm exec`, `pnpm dlx`); `npm` и `npx` не использовать.
2. **Версии — точные.** Node.js 24.21.0, pnpm 10.34.3, TypeScript 6.0.3 (не 7.x), NestJS 12.1.2, Fastify 5.12.5, zod 4.6.5, Vitest 5.0.3, Vite 8.3.2, ESLint 10.12.0, typescript-eslint 8.71.1, Prettier 3.9.9, nestjs-pino 5.3.1, pino 10.4.0, pino-http 11.0.0, pino-pretty 13.2.0, @fastify/helmet 13.1.1. В `package.json` — только точные версии, без `^` и `~`. Версии, общие для нескольких пакетов, берутся из `catalog:` в `pnpm-workspace.yaml`. Зависимости, которых нет в тексте задачи, не добавлять.
3. **Скрипты установки зависимостей.** Если `pnpm install` падает с `ERR_PNPM_IGNORED_BUILDS`, остановиться и сообщить. Не добавлять `allowBuilds` и не отключать `strictDepBuilds` самостоятельно.
4. **ESM.** Все пакеты — `"type": "module"`. В `apps/api` и `packages/contracts` относительные импорты пишутся с расширением `.js` (`./config.js`), хотя файл на диске — `.ts`.
5. **zod** импортируется как пространство имён: `import * as z from 'zod'`; там, где нужны только типы, — `import type * as z from 'zod'`.
6. **`@amin/contracts`** содержит только zod-схемы и выведенные из них типы. Никакого кода NestJS, Node.js API или логики.
7. **Все маршруты API** находятся под префиксом `/api`.
8. **Формат ошибки API** один на все случаи: `{ statusCode, code, message, issues?, requestId? }` (схема `ApiErrorSchema`). `code` — в `UPPER_SNAKE_CASE`. Для ответов 5xx `code` всегда `INTERNAL_ERROR`, `message` всегда `Internal server error`.
9. **Журнал.** В прикладном коде журнал пишется только через `PinoLogger` (`@InjectPinoLogger(...)` из `nestjs-pino`). `console.*` и `Logger` из `@nestjs/common` не использовать. Для полей `req`, `res` и `err` в журнал попадает только то, что перечислено в `apps/api/src/logging/logger.ts`: о запросе — идентификатор, метод, путь без строки запроса, адрес клиента, статус, время и заголовки из списка; об ошибке — класс, сообщение, стек и код. Ошибка передаётся только под ключом `err`; другие объекты (ответы библиотек, настройки запросов) в журнал не передаются — только простые поля с известным содержимым. Пароли, токены и персональные данные нельзя добавлять в сообщения журнала, в тексты ошибок и в путь URL.
10. **Секреты.** Файлы `.env` и `connections.md` не читать, не изменять и не добавлять в Git. Реальные токены и ключи не появляются в коде, тестах, документах и сообщениях коммитов.
11. **Тесты.** Модульные — рядом с кодом, `src/**/*.spec.ts`. Интеграционные — `apps/api/test/**/*.int-spec.ts`; они поднимают настоящее приложение (роль web — через `createTestApp()`, роль worker — через `createWorkerApp()`) и не подменяют его части заглушками. Библиотека журнала создаёт логгер один раз на процесс, поэтому файл интеграционных тестов, который читает журнал, создаёт ровно одно приложение.
12. **Запуск собранного кода.** Когда процессу нужно послать сигнал или проверить код выхода, он запускается напрямую: `./node_modules/node/bin/node <файл>`. Через `pnpm exec node` или `pnpm start` сигнал получает оболочка-обёртка, а не сам процесс.
13. **Язык.** Идентификаторы, комментарии в коде и сообщения коммитов — на английском. `README.md` и файлы в `docs/` — на русском.
14. **Коммиты.** Один коммит на задачу, сообщение в стиле Conventional Commits — оно указано в последнем шаге задачи. Перед коммитом `pnpm check` должен завершиться с кодом 0. `git config` не менять, `git push` не выполнять, ветку `main` не трогать.
15. **Расхождения.** Если команда даёт не тот результат, что указан в шаге, или текст задачи противоречит уже написанному коду, остановиться и сообщить. Не чинить «по месту» другим способом и не расширять задачу.

## Review Focus

Случаи, которые спецификация подразумевает, но прямо не описывает, и которые вероятнее всего проявятся в работе. Для каждого в задаче-владельце есть тест.

1. **Неверное значение в окружении** (опечатка в `NODE_ENV`, пустой `PORT=`, буквы вместо числа). Процесс не должен стартовать с настройками по умолчанию: он завершается с кодом 1 и одним сообщением, где названа каждая неверная переменная. Тесты: Task 2, `config.spec.ts` (`names every invalid variable in one error`, `rejects PORT=%j`, `prints the problem to stderr and exits with code 1`); Task 6 добавляет то же для `WORKER_HEARTBEAT_MS`, включая значения вне допустимого диапазона.
2. **Запрос, который сервер не может разобрать** (битый JSON, пустое тело при `content-type: application/json`, тело больше 1 МиБ, не-JSON тип содержимого, неизвестный путь, неверный метод, адрес с неверным %-кодированием). Ответ всегда в формате ошибки API с кодом 4xx, никогда HTML или стек. Тесты: Task 5, `errors.int-spec.ts`.
3. **Клиент подделывает служебные заголовки** (`X-Forwarded-For` с чужим адресом, `x-request-id` с пробелами или длиной 129 символов). Адрес клиента берётся из заголовка только когда запрос пришёл от прокси из частной сети; некорректный идентификатор заменяется. Тесты: Task 3, `health.int-spec.ts` (`client address behind a proxy`, `request id`).
4. **Учётные данные в журнале.** Cookie, `authorization`, любой другой заголовок с секретом (`x-api-key`, CSRF-токен), значения из строки запроса и `set-cookie` ответа не должны попадать в журнал ни при каком уровне. Журнал устроен как список разрешённого, поэтому новый заголовок с секретом не требует правок. Тесты: Task 4, `logger.spec.ts` и `logging.int-spec.ts` (`never writes credentials: only the listed headers, and no query string`) — второй проверяет текст реального вывода журнала.
5. **Остановка процесса во время запроса** (каждый деплой). Запрос, который уже выполняется, должен получить ответ, и всё, чем пользуется его обработчик, должно быть доступно до этого ответа; остановка не должна ждать, пока прокси сам закроет соединение; зависший запрос обрывается по истечении срока. Тесты: Task 7, `shutdown.int-spec.ts`.
6. **Неожиданная ошибка в обработчике.** Клиент получает 500 без внутренних деталей, а настоящая причина со стеком остаётся в журнале и связана с ответом идентификатором запроса. Тест: Task 5, `errors.int-spec.ts` (`an unexpected error -> 500 without internals, and the real error is logged`).
7. **Запрос с огромным числом ошибок** (массив из сотен тысяч неверных значений, сколько вмещает тело в 1 МиБ). Сервер не падает, а ответ перечисляет только первые 20 замечаний. Тест: Task 5, `zod-validation.pipe.spec.ts` (`reports only the first issues of an input with a huge number of problems`).
8. **Ошибка сторонней библиотеки со статусом 4xx** (HTTP-клиент получил 401 от поставщика и бросил ошибку с `statusCode: 401`). Клиент API не должен получить этот статус и текст: для него это 500 без деталей. Тесты: Task 5, `all-exceptions.filter.spec.ts` и `errors.int-spec.ts` (`an error of another library that carries a 4xx status -> 500, not passed on`).

---

### Task 1: Рабочее пространство, проверки качества и пакет `@amin/contracts`


Создаёт pnpm workspace, закрепляет версию Node.js, настраивает проверку типов, ESLint, Prettier и Vitest, добавляет первый пакет `@amin/contracts` с форматом ошибки API. После задачи работает единая команда `pnpm check`.

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `tsconfig.base.json`
- Create: `tsconfig.json`
- Create: `eslint.config.js`
- Create: `vitest.config.ts`
- Create: `.prettierrc.json`
- Create: `.prettierignore`
- Modify: `.gitignore` (весь файл)
- Create: `packages/contracts/package.json`
- Create: `packages/contracts/tsconfig.json`
- Create: `packages/contracts/tsconfig.build.json`
- Create: `packages/contracts/vitest.config.ts`
- Create: `packages/contracts/src/errors.ts`
- Create: `packages/contracts/src/health.ts`
- Create: `packages/contracts/src/index.ts`
- Test: `packages/contracts/src/errors.spec.ts`
- Generated: `pnpm-lock.yaml` (создаёт `pnpm install`, коммитится)

**Interfaces:**
- Consumes: ничего (первая задача). В репозитории уже есть `.gitignore`, `.env.example` и папка `docs/`.
- Produces:
  - команды из корня: `pnpm typecheck`, `pnpm lint`, `pnpm format`, `pnpm format:check`, `pnpm test`, `pnpm build`, `pnpm check` (все пять проверок подряд);
  - каталог версий в `pnpm-workspace.yaml`: `@types/node`, `typescript`, `vite`, `vitest`, `zod` — пакеты ссылаются на них как `"catalog:"`;
  - `tsconfig.base.json`, от которого наследуются все пакеты для Node.js;
  - пакет `@amin/contracts` с экспортами: `ApiErrorIssueSchema`, `ApiErrorSchema`, `HealthResponseSchema` (zod-схемы) и типами `ApiErrorIssue`, `ApiError`, `HealthResponse`; `ApiErrorSchema` принимает `code` только в `UPPER_SNAKE_CASE`;
  - условие экспорта `@amin/source`: инструменты, которым оно задано, читают `packages/contracts/src/index.ts` вместо `dist`;
  - имена проектов Vitest: `contracts`.

- [ ] **Step 1: Создать файлы рабочего пространства**

Создайте `package.json`:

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

`devEngines.runtime` с `onFail: "download"` заставляет pnpm скачать Node.js 24.21.0 и запускать им все команды проекта, независимо от Node.js, установленного в системе.

Создайте `pnpm-workspace.yaml`:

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
```

Создайте `tsconfig.base.json`:

```json
{
  "$schema": "https://json.schemastore.org/tsconfig",
  "compilerOptions": {
    "target": "es2024",
    "lib": ["es2025"],
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "types": ["node"],

    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,

    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,

    "customConditions": ["@amin/source"],

    "sourceMap": true
  }
}
```

В TypeScript 6 значения по умолчанию изменились: `types` — пустой список, поэтому `["node"]` указан явно; `target` — `es2024` (не `es2025`), значение проверено со всеми инструментами проекта.

Создайте `tsconfig.json` (проверяет типы в конфигурационных файлах корня):

```json
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true,
    "allowJs": true,
    "checkJs": true
  },
  "include": ["*.ts", "*.js"]
}
```

Создайте `eslint.config.js`:

```js
// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier/flat';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // .worktrees and .claude can hold complete copies of this repository (git worktrees).
  globalIgnores([
    '**/dist/',
    '**/coverage/',
    '.worktrees/',
    '.claude/',
    '.superpowers/',
    '.playwright-mcp/',
  ]),
  {
    files: ['**/*.{ts,mts,cts,js,mjs,cjs}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        // Type-aware linting: each file is linted with the nearest tsconfig.json that includes it.
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Both are part of recommendedTypeChecked; listed so nobody turns them off by accident.
      // An unawaited promise in a request or job handler is a silent data-loss bug.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
    },
  },
  // Must stay last: switches off stylistic rules that would fight Prettier.
  prettier,
);
```

Создайте `vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';

// One `vitest run` for the whole workspace. Every package keeps its own vitest.config.ts.
export default defineConfig({
  test: {
    projects: ['apps/*/vitest.config.ts', 'packages/*/vitest.config.ts'],
  },
});
```

Создайте `.prettierrc.json`:

```json
{
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100
}
```

Создайте `.prettierignore`:

```gitignore
pnpm-lock.yaml
docs/
.claude/
```

Замените содержимое `.gitignore` целиком на:

```gitignore
# Secrets — never commit
.env
.env.*
!.env.example
connections.md

# OS / editor
.DS_Store
.idea/
.vscode/

# Dependencies and build output
node_modules/
dist/
coverage/
*.tsbuildinfo

# Local tooling
.superpowers/
.worktrees/
.claude/worktrees/
.playwright-mcp/
```

- [ ] **Step 2: Создать каркас пакета `@amin/contracts`**

Создайте `packages/contracts/package.json`:

```json
{
  "name": "@amin/contracts",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": {
      "@amin/source": "./src/index.ts",
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    }
  },
  "files": [
    "dist"
  ],
  "scripts": {
    "build": "tsc -b tsconfig.build.json",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "zod": "catalog:"
  },
  "devDependencies": {
    "typescript": "catalog:",
    "vitest": "catalog:"
  }
}
```

Порядок ключей в `exports` важен: `@amin/source` стоит первым, поэтому инструменты с этим условием получают исходник, а Node.js, который условия не знает, получает `dist`.

Создайте `packages/contracts/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true
  },
  "include": ["src", "vitest.config.ts"]
}
```

Создайте `packages/contracts/tsconfig.build.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "composite": true,
    "rootDir": "src",
    "outDir": "dist",
    "tsBuildInfoFile": "dist/tsconfig.build.tsbuildinfo",
    "declarationMap": true,
    "types": []
  },
  "include": ["src"],
  "exclude": ["src/**/*.spec.ts"]
}
```

`"types": []` в сборке: в общем коде не должно быть глобальных типов Node.js.

Создайте `packages/contracts/vitest.config.ts`:

```ts
import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'contracts',
    include: ['src/**/*.spec.ts'],
  },
});
```

- [ ] **Step 3: Установить зависимости**

Run: `pnpm install`

Expected: команда завершается с кодом 0; в списке `devDependencies` есть строка `+ node 24.21.0`; предупреждения `Ignored build scripts` нет. Создан файл `pnpm-lock.yaml`.

Run: `pnpm exec node -v`

Expected: `v24.21.0`

- [ ] **Step 4: Написать падающий тест**

Создайте `packages/contracts/src/errors.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ApiErrorSchema } from './errors.js';

describe('ApiErrorSchema', () => {
  it('accepts a validation error body with issues', () => {
    const body = {
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message: 'Request validation failed',
      issues: [{ path: ['items', 0, 'name'], code: 'too_small', message: 'Too small' }],
      requestId: '0f8f2f2e-6f0b-4b7e-9b43-0d5b7b8f0a11',
    };

    expect(ApiErrorSchema.parse(body)).toEqual(body);
  });

  it('accepts the minimal body: statusCode, code and message', () => {
    const body = { statusCode: 404, code: 'NOT_FOUND', message: 'Cannot GET /api/x' };

    expect(ApiErrorSchema.parse(body)).toEqual(body);
  });

  it('rejects a body without a machine-readable code', () => {
    const result = ApiErrorSchema.safeParse({ statusCode: 500, message: 'Internal server error' });

    expect(result.success).toBe(false);
  });

  it('rejects a non-integer status code', () => {
    const result = ApiErrorSchema.safeParse({ statusCode: 400.5, code: 'X', message: 'x' });

    expect(result.success).toBe(false);
  });

  it.each(['not_found', 'NotFound', 'NOT FOUND', '_LEADING', ''])(
    'rejects a code that is not UPPER_SNAKE_CASE: %j',
    (code) => {
      const result = ApiErrorSchema.safeParse({ statusCode: 404, code, message: 'x' });

      expect(result.success).toBe(false);
    },
  );
});
```

- [ ] **Step 5: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. В выводе есть `Error: Cannot find module './errors.js' imported from` с путём к `packages/contracts/src/errors.spec.ts` и строка `Test Files  1 failed (1)`.

- [ ] **Step 6: Написать реализацию**

Создайте `packages/contracts/src/errors.ts`:

```ts
import * as z from 'zod';

/** One failed field of a request that did not pass validation. */
export const ApiErrorIssueSchema = z.object({
  /** Location of the offending value, e.g. `["items", 0, "name"]`. Empty for the root. */
  path: z.array(z.union([z.string(), z.number()])),
  /** Zod issue code, e.g. `too_small`, `invalid_type`. */
  code: z.string(),
  message: z.string(),
});
export type ApiErrorIssue = z.infer<typeof ApiErrorIssueSchema>;

/**
 * Body of every failed API response: HTTP errors, validation errors, unknown
 * `/api/*` paths and unexpected server errors all use this one shape.
 */
export const ApiErrorSchema = z.object({
  statusCode: z.number().int(),
  /** Stable machine-readable code in UPPER_SNAKE_CASE, e.g. `VALIDATION_FAILED`, `NOT_FOUND`. */
  code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  /** Human-readable summary in English. Never contains internals for 5xx responses. */
  message: z.string(),
  /** Present only when `code` is `VALIDATION_FAILED`. */
  issues: z.array(ApiErrorIssueSchema).optional(),
  /** Same value as the `x-request-id` response header and `req.id` in the server log. */
  requestId: z.string().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
```

Создайте `packages/contracts/src/health.ts`:

```ts
import * as z from 'zod';

/** Response of `GET /api/health`. */
export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
```

Создайте `packages/contracts/src/index.ts`:

```ts
export * from './errors.js';
export * from './health.js';
```

- [ ] **Step 7: Убедиться, что тест проходит**

Run: `pnpm test`

Expected: PASS. Строки `Test Files  1 passed (1)` и `Tests  9 passed (9)`.

- [ ] **Step 8: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0. По ходу: проверка типов без ошибок, ESLint без сообщений, `All matched files use Prettier code style!`, `Tests  9 passed (9)`, сборка `@amin/contracts` (`tsc -b tsconfig.build.json`) без ошибок. Появляется папка `packages/contracts/dist` с `index.js` и `index.d.ts`.

- [ ] **Step 9: Коммит**

```bash
git add .gitignore .prettierignore .prettierrc.json eslint.config.js package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json tsconfig.json vitest.config.ts packages/contracts
git commit -m "chore: set up pnpm workspace, quality gates and @amin/contracts"
```

Run: `git status --short`

Expected: пустой вывод (папки `node_modules` и `dist` игнорируются).

### Task 2: Пакет `@amin/api` и настройки из окружения


Создаёт пакет backend и модуль, который читает переменные окружения, проверяет их и отдаёт типизированный объект. Неверное значение останавливает процесс с понятным сообщением.

**Files:**
- Create: `apps/api/package.json`
- Create: `apps/api/tsconfig.json`
- Create: `apps/api/tsconfig.build.json`
- Create: `apps/api/vitest.config.ts`
- Create: `apps/api/src/config/config.ts`
- Test: `apps/api/src/config/config.spec.ts`
- Generated: `pnpm-lock.yaml` (обновляет `pnpm install`)

**Interfaces:**
- Consumes (Task 1): каталог версий (`"catalog:"`), `tsconfig.base.json`, корневой `vitest.config.ts`, который подхватывает `apps/*/vitest.config.ts`.
- Produces (файл `apps/api/src/config/config.ts`):
  - `EnvSchema` — zod-схема переменных окружения;
  - `type AppConfig = { NODE_ENV: 'development' | 'test' | 'production'; HOST: string; PORT: number; LOG_LEVEL: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent' }`;
  - `class ConfigValidationError extends Error`;
  - `loadConfig(env?: NodeJS.ProcessEnv): AppConfig` — бросает `ConfigValidationError`;
  - `loadConfigOrExit(env?: NodeJS.ProcessEnv): AppConfig` — при ошибке пишет сообщение в stderr и завершает процесс с кодом 1;
  - значения по умолчанию: `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT=3000`, `LOG_LEVEL=info`. `NODE_ENV` по умолчанию `production` намеренно: развёртывание, где переменную забыли, должно получить строгое поведение, а не удобства разработки;
  - имя проекта Vitest для модульных тестов backend: `api (unit)`.

- [ ] **Step 1: Создать каркас пакета**

Создайте `apps/api/package.json`:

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
    "build": "tsc -b tsconfig.build.json",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "zod": "catalog:"
  },
  "devDependencies": {
    "@types/node": "catalog:",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Создайте `apps/api/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true
  },
  "include": ["src", "vitest.config.ts"]
}
```

Создайте `apps/api/tsconfig.build.json`:

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "noEmit": false,
    "rootDir": "src",
    "outDir": "dist",
    "tsBuildInfoFile": "dist/tsconfig.build.tsbuildinfo"
  },
  "include": ["src"],
  "exclude": ["src/**/*.spec.ts"]
}
```

`rootDir` указан явно: без него TypeScript 6 кладёт сборку в `dist/src/` и останавливается с ошибкой TS5011.

Создайте `apps/api/vitest.config.ts`:

```ts
import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'api',
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts'] },
      },
    ],
  },
});
```

Run: `pnpm install`

Expected: код выхода 0, без предупреждений `Ignored build scripts`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/src/config/config.spec.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigValidationError, loadConfig, loadConfigOrExit } from './config.js';

describe('loadConfig', () => {
  it('applies defaults when no variable is set', () => {
    expect(loadConfig({})).toEqual({
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: 3000,
      LOG_LEVEL: 'info',
    });
  });

  it('reads values from the environment and converts PORT to a number', () => {
    const config = loadConfig({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: '8080',
      LOG_LEVEL: 'debug',
    });

    expect(config).toEqual({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: 8080,
      LOG_LEVEL: 'debug',
    });
  });

  it('ignores variables it does not know and leaves the input untouched', () => {
    const env = { PORT: '3001', PATH: '/usr/bin', SUPPLIER_1_API_TOKEN: 'secret' };

    const config = loadConfig(env);

    expect(config).not.toHaveProperty('PATH');
    expect(config).not.toHaveProperty('SUPPLIER_1_API_TOKEN');
    expect(env).toEqual({ PORT: '3001', PATH: '/usr/bin', SUPPLIER_1_API_TOKEN: 'secret' });
  });

  it('names every invalid variable in one error', () => {
    const load = () => loadConfig({ NODE_ENV: 'prod', PORT: 'abc', LOG_LEVEL: 'loud' });

    expect(load).toThrow(ConfigValidationError);
    expect(load).toThrow(/NODE_ENV/);
    expect(load).toThrow(/PORT/);
    expect(load).toThrow(/LOG_LEVEL/);
  });

  it.each(['0', '65536', '-1', '80.5', ''])('rejects PORT=%j', (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/PORT/);
  });

  it('rejects an empty HOST', () => {
    expect(() => loadConfig({ HOST: '' })).toThrow(/HOST/);
  });
});

describe('loadConfigOrExit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the config when the environment is valid', () => {
    expect(loadConfigOrExit({ PORT: '4000' }).PORT).toBe(4000);
  });

  it('prints the problem to stderr and exits with code 1 when it is not', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() => loadConfigOrExit({ PORT: 'abc' })).toThrow('process.exit called');

    expect(exit).toHaveBeenCalledWith(1);
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stderr.mock.calls[0]?.[0]).toMatch(/Invalid environment configuration:[\s\S]*PORT/);
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. В выводе `Error: Cannot find module './config.js' imported from` с путём к `apps/api/src/config/config.spec.ts`; строки `Test Files  1 failed | 1 passed (2)` и `Tests  9 passed (9)`.

- [ ] **Step 4: Написать реализацию**

Создайте `apps/api/src/config/config.ts`:

```ts
import * as z from 'zod';

const NODE_ENVS = ['development', 'test', 'production'] as const;
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/**
 * Every environment variable the web and worker processes read.
 * Parsed once at startup; the rest of the code receives the typed result.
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

Expected: PASS. `Test Files  2 passed (2)` и `Tests  21 passed (21)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  21 passed (21)`; собираются оба пакета (`packages/contracts build: Done`, `apps/api build: Done`).

- [ ] **Step 7: Коммит**

```bash
git add apps/api pnpm-lock.yaml
git commit -m "feat(api): add typed environment configuration with fail-fast validation"
```

### Task 3: Запуск web-приложения NestJS и `GET /api/health`


Поднимает NestJS на Fastify: префикс `/api`, заголовки безопасности, запрет кэширования ответов API, идентификатор запроса, доверие заголовкам `X-Forwarded-*` только от частных адресов, предел размера тела и времени приёма запроса целиком, эндпойнт проверки жизни. Добавляет помощник для интеграционных тестов, которым пользуются все следующие задачи.

**Files:**
- Modify: `apps/api/package.json` (весь файл)
- Modify: `apps/api/tsconfig.json` (весь файл)
- Modify: `apps/api/tsconfig.build.json` (весь файл)
- Modify: `apps/api/vitest.config.ts` (весь файл)
- Create: `apps/api/src/config/config.module.ts`
- Create: `apps/api/src/http/create-http-app.ts`
- Create: `apps/api/src/health/health.controller.ts`
- Create: `apps/api/src/web.module.ts`
- Create: `apps/api/src/main.ts`
- Create: `apps/api/test/support/create-test-app.ts`
- Test: `apps/api/test/health.int-spec.ts`
- Generated: `pnpm-lock.yaml`

**Interfaces:**
- Consumes:
  - Task 1: `HealthResponse`, `HealthResponseSchema` из `@amin/contracts`; условие экспорта `@amin/source`;
  - Task 2: `AppConfig`, `loadConfig(env?)`, `loadConfigOrExit(env?)` из `apps/api/src/config/config.ts`.
- Produces:
  - `apps/api/src/config/config.module.ts`: `APP_CONFIG` (символ-токен), `InjectConfig()` (декоратор параметра), `ConfigModule.forRoot(config: AppConfig): DynamicModule` (глобальный модуль);
  - `apps/api/src/web.module.ts`: `WebModule.forRoot(config: AppConfig): DynamicModule` — корневой модуль роли web;
  - `apps/api/src/http/create-http-app.ts`: константы `API_PREFIX = 'api'`, `REQUEST_ID_HEADER = 'x-request-id'`, `BODY_LIMIT_BYTES = 1_048_576`, `REQUEST_TIMEOUT_MS = 60_000`, `TRUSTED_PROXIES = ['loopback', 'uniquelocal']`; функции `createFastifyAdapter(): FastifyAdapter`, `configureHttpApp(app: NestFastifyApplication): Promise<void>`, `createHttpApp(config: AppConfig): Promise<NestFastifyApplication>`;
  - поведение: каждый ответ содержит заголовок `x-request-id`; ответы на пути `/api/...` содержат `cache-control: no-store` (обработчик может заменить это значение своим); решение принимается по сопоставленному маршруту (`request.routeOptions.url`), а не по сырому URL, иначе `/%61pi/...` обходил бы правило; пути вне `/api` заголовок кэширования не получают; запрос, который не пришёл целиком (заголовки и тело) за `REQUEST_TIMEOUT_MS`, получает 408 от самого HTTP-сервера, и соединение закрывается (Node.js проверяет соединения раз в 30 секунд, так что обрыв происходит через 60–90 секунд после начала запроса);
  - `apps/api/src/health/health.controller.ts`: `HealthController` — `GET /api/health` → `{ "status": "ok" }`;
  - `apps/api/src/main.ts` — точка входа роли web (после сборки `apps/api/dist/main.js`);
  - `apps/api/test/support/create-test-app.ts`: `interface TestAppOptions { controllers?: Type<unknown>[]; providers?: Provider[] }` и `createTestApp(options?: TestAppOptions): Promise<NestFastifyApplication>` — настоящее приложение без открытого порта, запросы через `app.inject()`;
  - имя проекта Vitest для интеграционных тестов: `api (integration)`; файлы `apps/api/test/**/*.int-spec.ts` выполняются по одному.

- [ ] **Step 1: Добавить зависимости и настройки сборки**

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
    "build": "tsc -b tsconfig.build.json",
    "start": "node dist/main.js",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@amin/contracts": "workspace:*",
    "@fastify/helmet": "13.1.1",
    "@nestjs/common": "12.1.2",
    "@nestjs/core": "12.1.2",
    "@nestjs/platform-fastify": "12.1.2",
    "fastify": "5.12.5",
    "reflect-metadata": "0.2.2",
    "rxjs": "7.8.2",
    "zod": "catalog:"
  },
  "devDependencies": {
    "@nestjs/testing": "12.1.2",
    "@types/node": "catalog:",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Замените содержимое `apps/api/tsconfig.json` целиком на:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "noEmit": true
  },
  "include": ["src", "test", "vitest.config.ts"]
}
```

`experimentalDecorators` и `emitDecoratorMetadata` нужны внедрению зависимостей NestJS.

Замените содержимое `apps/api/tsconfig.build.json` целиком на:

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "noEmit": false,
    "rootDir": "src",
    "outDir": "dist",
    "tsBuildInfoFile": "dist/tsconfig.build.tsbuildinfo",
    "customConditions": []
  },
  "include": ["src"],
  "exclude": ["src/**/*.spec.ts"],
  "references": [{ "path": "../../packages/contracts/tsconfig.build.json" }]
}
```

`references` заставляет `tsc -b` собрать `@amin/contracts` перед backend и уже само направляет импорты в его `.d.ts`. `"customConditions": []` закрепляет это явно: условие `@amin/source` при сборке выключено, и сборка проверяется по тем `.d.ts`, которые реально попадут в production.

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
        },
      },
    ],
  },
});
```

Run: `pnpm install`

Expected: код выхода 0, без предупреждений `Ignored build scripts`.

- [ ] **Step 2: Написать помощник для тестов и падающие тесты**

Создайте `apps/api/test/support/create-test-app.ts`:

```ts
import type { Provider, Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { loadConfig } from '../../src/config/config.js';
import { configureHttpApp, createFastifyAdapter } from '../../src/http/create-http-app.js';
import { WebModule } from '../../src/web.module.js';

export interface TestAppOptions {
  /** Extra controllers that exist only for the test (routes get the `/api` prefix). */
  controllers?: Type<unknown>[];
  /** Extra providers that exist only for the test. */
  providers?: Provider[];
}

/**
 * Boots the real web application (same adapter and setup as production) without
 * opening a port. Send requests with `app.inject()`, and call `app.close()` when done.
 */
export async function createTestApp(options: TestAppOptions = {}): Promise<NestFastifyApplication> {
  const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' });
  const moduleRef = await Test.createTestingModule({
    imports: [WebModule.forRoot(config)],
    controllers: options.controllers ?? [],
    providers: options.providers ?? [],
  }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter(), {
    logger: false,
  });
  await configureHttpApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
```

Создайте `apps/api/test/health.int-spec.ts`:

```ts
import { HealthResponseSchema } from '@amin/contracts';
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

Тест `injects providers by class type` нужен отдельно: если преобразование кода для тестов перестанет выдавать метаданные декораторов, NestJS не упадёт при старте, а молча подставит `undefined`.

Тест `limits how long a client may take to send one whole request` проверяет только то, что оба предела дошли до сервера: сам обрыв Node.js выполняет при проверке соединений раз в 30 секунд, и ждать его в тестах нельзя. Почему два предела равны: из `requestTimeout` и `headersTimeout` Node.js применяет меньший к заголовкам, а больший — ко всему запросу; при равных значениях один срок действует на всё (проверено запуском: недосланные заголовки и недосланное тело обрываются одинаково, ответ 408).

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. В выводе `Error: Cannot find module '../src/http/create-http-app.js' imported from` с путём к `apps/api/test/health.int-spec.ts`; строки `Test Files  1 failed | 2 passed (3)` и `Tests  21 passed (21)`.

- [ ] **Step 4: Написать реализацию**

Создайте `apps/api/src/config/config.module.ts`:

```ts
import { type DynamicModule, Global, Inject, Module } from '@nestjs/common';
import type { AppConfig } from './config.js';

export const APP_CONFIG = Symbol('APP_CONFIG');

/** `constructor(@InjectConfig() private readonly config: AppConfig) {}` */
export const InjectConfig = (): PropertyDecorator & ParameterDecorator => Inject(APP_CONFIG);

/**
 * The entrypoint parses the environment before NestJS starts (a bad value fails
 * with a readable message, not a bootstrap stack trace). This module only makes
 * the parsed config injectable everywhere.
 */
@Global()
@Module({})
export class ConfigModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: ConfigModule,
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
    };
  }
}
```

Создайте `apps/api/src/http/create-http-app.ts`:

```ts
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import fastifyHelmet from '@fastify/helmet';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { AppConfig } from '../config/config.js';
import { WebModule } from '../web.module.js';

/** Every controller route lives under this prefix: `/api/...`. */
export const API_PREFIX = 'api';
export const REQUEST_ID_HEADER = 'x-request-id';
/** Largest request body the API accepts, in bytes (1 MiB). */
export const BODY_LIMIT_BYTES = 1_048_576;
/**
 * Longest a client may take to send one whole request, headers and body. A request that
 * has not arrived in full by then is answered 408 and its connection is closed. Node.js
 * checks every 30 seconds, so the cut comes within 30 seconds after the deadline.
 */
export const REQUEST_TIMEOUT_MS = 60_000;
/**
 * Who may tell us the real client address through X-Forwarded-* headers: only peers on
 * loopback or a private network (the reverse proxy on the Docker network). A request that
 * reaches the server straight from a public address cannot spoof its IP. This holds only
 * while the server's port is not published outside that network.
 */
export const TRUSTED_PROXIES = ['loopback', 'uniquelocal'];

const API_PATH = `/${API_PREFIX}/`;
const SAFE_REQUEST_ID = /^[\w-]{1,128}$/;

export function createFastifyAdapter(): FastifyAdapter {
  return new FastifyAdapter({
    trustProxy: TRUSTED_PROXIES,
    bodyLimit: BODY_LIMIT_BYTES,
    requestTimeout: REQUEST_TIMEOUT_MS,
    // Node.js applies the smaller of the two limits to the headers and the larger one to
    // the whole request. Equal values make one deadline for everything (measured).
    http: { headersTimeout: REQUEST_TIMEOUT_MS },
    // The request id links a response to its log lines. A well-formed id that arrives with
    // the request is kept, so the reverse proxy can stamp requests with its own id. The proxy
    // has to overwrite the header: otherwise any client on the internet chooses the id.
    genReqId: (req: IncomingMessage) => {
      const incoming = req.headers[REQUEST_ID_HEADER];
      return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)
        ? incoming
        : randomUUID();
    },
  });
}

/** Setup that must be identical in production and in integration tests. */
export async function configureHttpApp(app: NestFastifyApplication): Promise<void> {
  app.setGlobalPrefix(API_PREFIX);

  await app.register(fastifyHelmet);

  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', async (request, reply) => {
      reply.header(REQUEST_ID_HEADER, request.id);
      // API responses carry personal data and change all the time: nothing may cache them.
      // Set before the handler runs, so a route that needs caching can still override it.
      // Decided by the matched route, not the raw URL: `/%61pi/...` routes to `/api/...` too.
      const path = request.routeOptions.url ?? request.url;
      if (path.startsWith(API_PATH)) reply.header('cache-control', 'no-store');
    });
}

export async function createHttpApp(config: AppConfig): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    WebModule.forRoot(config),
    createFastifyAdapter(),
  );
  await configureHttpApp(app);
  return app;
}
```

Создайте `apps/api/src/health/health.controller.ts`:

```ts
import type { HealthResponse } from '@amin/contracts';
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  /** Liveness: the process is up and serving HTTP. Checks no dependency. */
  @Get()
  check(): HealthResponse {
    return { status: 'ok' };
  }
}
```

Создайте `apps/api/src/web.module.ts`:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { HealthController } from './health/health.controller.js';

/** Root module of the web role: the HTTP API. */
@Module({})
export class WebModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: WebModule,
      imports: [ConfigModule.forRoot(config)],
      controllers: [HealthController],
    };
  }
}
```

Создайте `apps/api/src/main.ts`:

```ts
import { loadConfigOrExit } from './config/config.js';
import { createHttpApp } from './http/create-http-app.js';

// Web role entrypoint: the HTTP API.
const config = loadConfigOrExit();
const app = await createHttpApp(config);
// useProcessExit: the process ends with exit code 0 on SIGTERM/SIGINT.
app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });
await app.listen({ host: config.HOST, port: config.PORT });
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  37 passed (37)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  37 passed (37)`.

- [ ] **Step 7: Проверить собранный сервер вручную**

```bash
LOG="${TMPDIR:-/tmp}/amin-web.log"   # port 3411 has to be free
PORT=3411 ./node_modules/node/bin/node apps/api/dist/main.js > "$LOG" 2>&1 &
WEB_PID=$!
for _ in $(seq 1 50); do curl -sf http://127.0.0.1:3411/api/health > /dev/null && break; sleep 0.2; done
curl -s http://127.0.0.1:3411/api/health; echo
kill -TERM "$WEB_PID"; wait "$WEB_PID"; echo "exit code after SIGTERM: $?"
PORT=abc ./node_modules/node/bin/node apps/api/dist/main.js; echo "exit code with a bad PORT: $?"
```

Expected:

```text
{"status":"ok"}
exit code after SIGTERM: 0
Invalid environment configuration:
✖ Invalid input: expected number, received NaN
  → at PORT
exit code with a bad PORT: 1
```

- [ ] **Step 8: Коммит**

```bash
git add apps/api pnpm-lock.yaml
git commit -m "feat(api): bootstrap NestJS web application with health endpoint"
```

### Task 4: Структурный журнал запросов


Подключает pino: одна JSON-строка на запрос с идентификатором запроса. В журнал попадает только перечисленное в коде — ни cookie, ни токены, ни строка запроса туда не пишутся; проверки жизни не журналируются. Добавляет тестовый помощник, который читает реальный вывод журнала.

**Files:**
- Modify: `apps/api/package.json` (весь файл)
- Create: `apps/api/src/logging/logger.ts`
- Test: `apps/api/src/logging/logger.spec.ts`
- Modify: `apps/api/src/web.module.ts` (весь файл)
- Modify: `apps/api/src/http/create-http-app.ts` (весь файл)
- Modify: `apps/api/src/main.ts` (весь файл)
- Create: `apps/api/test/support/log-capture.ts`
- Modify: `apps/api/test/support/create-test-app.ts` (весь файл)
- Test: `apps/api/test/logging.int-spec.ts`
- Generated: `pnpm-lock.yaml`

**Interfaces:**
- Consumes (Task 3): `WebModule.forRoot(config)`, `configureHttpApp(app)`, `createFastifyAdapter()`, `createHttpApp(config)`, `REQUEST_ID_HEADER`, `createTestApp(options?)`, `TestAppOptions`; (Task 2): `AppConfig`, `loadConfig`.
- Produces:
  - `apps/api/src/logging/logger.ts`: списки `LOGGED_REQUEST_HEADERS` (`user-agent`, `content-type`, `content-length`) и `LOGGED_RESPONSE_HEADERS` (`content-type`, `content-length`); сериализаторы `serializeRequest(req: SerializedRequest)`, `serializeResponse(res: SerializedResponse)`, `serializeError(value: unknown)` — каждый возвращает `Record<string, unknown>`; `isHealthProbe(url: string | undefined): boolean`; `buildLoggerParams(config: AppConfig, destination?: DestinationStream): Params`; `loggerModule(config: AppConfig, destination?: DestinationStream): DynamicModule`;
  - правило для следующих частей: новое поле в журнале запроса появляется только через список или сериализатор в этом файле; ошибка в журнал передаётся как `logger.error({ err }, 'message')`;
  - `apps/api/src/web.module.ts`: `interface WebModuleOptions { logDestination?: DestinationStream }`; подпись меняется на `WebModule.forRoot(config: AppConfig, options?: WebModuleOptions)`;
  - поведение: `configureHttpApp(app)` переводит журнал NestJS на pino; `createHttpApp` создаёт приложение с `bufferLogs: true`;
  - `apps/api/test/support/log-capture.ts`: `type LogEntry = Record<string, unknown>`; `interface LogCapture { destination: DestinationStream; entries: () => LogEntry[]; text: () => string }`; `createLogCapture(): LogCapture`;
  - `TestAppOptions` получает поля `logLevel?: AppConfig['LOG_LEVEL']` (по умолчанию `'silent'`) и `logDestination?: DestinationStream`;
  - строка журнала о запросе: `msg: "request completed"` (уровень info) или, для ответов 5xx, `msg: "request errored"` (уровень error, без поля `err`); поля `req.id`, `req.method`, `req.url` (путь без строки запроса), `req.ip`, `req.headers`, `res.statusCode`, `res.headers`, `responseTime`;
  - что в журнал запросов не попадает: запросы к путям вне `/api` (middleware журнала смонтирован под префиксом) и любые запросы к `/api/health…` — с любым методом и любым статусом, потому что проверка идёт по пути. Ошибки 5xx на таких запросах журналирует фильтр исключений (Task 5).

- [ ] **Step 1: Добавить зависимости**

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
    "build": "tsc -b tsconfig.build.json",
    "start": "node dist/main.js",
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
    "pino": "10.4.0",
    "pino-http": "11.0.0",
    "reflect-metadata": "0.2.2",
    "rxjs": "7.8.2",
    "zod": "catalog:"
  },
  "devDependencies": {
    "@nestjs/testing": "12.1.2",
    "@types/node": "catalog:",
    "pino-pretty": "13.2.0",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Run: `pnpm install`

Expected: код выхода 0, без предупреждений `Ignored build scripts`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/src/logging/logger.spec.ts`:

```ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type SerializedRequest, type SerializedResponse, stdSerializers } from 'pino';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import {
  buildLoggerParams,
  isHealthProbe,
  serializeError,
  serializeRequest,
  serializeResponse,
} from './logger.js';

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
    const params = buildLoggerParams(loadConfig({ LOG_LEVEL: 'warn' }));

    expect(params.pinoHttp).toMatchObject({
      level: 'warn',
      serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    });
  });

  it('pretty-prints only in development', () => {
    const development = buildLoggerParams(loadConfig({ NODE_ENV: 'development' }));
    const production = buildLoggerParams(loadConfig({ NODE_ENV: 'production' }));
    const test = buildLoggerParams(loadConfig({ NODE_ENV: 'test' }));

    expect(development.pinoHttp).toHaveProperty('transport.target', 'pino-pretty');
    expect(production.pinoHttp).not.toHaveProperty('transport');
    expect(test.pinoHttp).not.toHaveProperty('transport');
  });

  it('writes to the given destination instead of stdout, without a pretty transport', () => {
    const destination = { write: () => undefined };

    const params = buildLoggerParams(loadConfig({ NODE_ENV: 'development' }), destination);

    expect(Array.isArray(params.pinoHttp)).toBe(true);
    const [options, stream] = params.pinoHttp as [object, unknown];
    expect(stream).toBe(destination);
    expect(options).not.toHaveProperty('transport');
  });
});
```

Создайте `apps/api/test/support/log-capture.ts`:

```ts
import type { DestinationStream } from 'pino';

export type LogEntry = Record<string, unknown>;

export interface LogCapture {
  /** Pass this as `logDestination` when creating the application under test. */
  destination: DestinationStream;
  /** Everything written so far, one parsed JSON object per log line. */
  entries: () => LogEntry[];
  /** Everything written so far as raw text. */
  text: () => string;
}

/**
 * In-memory log destination, so a test can assert on what the application logged.
 * Use one capture and one application per test file: the logger is created once per
 * process and keeps the destination of the first application.
 */
export function createLogCapture(): LogCapture {
  const chunks: string[] = [];
  const text = (): string => chunks.join('');
  return {
    destination: {
      write: (chunk: string) => {
        chunks.push(chunk);
      },
    },
    text,
    entries: () =>
      text()
        .split('\n')
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as LogEntry),
  };
}
```

Замените содержимое `apps/api/test/support/create-test-app.ts` целиком на:

```ts
import type { Provider, Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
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
  const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: options.logLevel ?? 'silent' });
  const moduleRef = await Test.createTestingModule({
    imports: [WebModule.forRoot(config, { logDestination: options.logDestination })],
    controllers: options.controllers ?? [],
    providers: options.providers ?? [],
  }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createFastifyAdapter(), {
    bufferLogs: true,
  });
  await configureHttpApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
```

Создайте `apps/api/test/logging.int-spec.ts`:

```ts
import { Controller, Get, Res } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyReply } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture, type LogEntry } from './support/log-capture.js';

/** Test-only routes: one answers with a Set-Cookie header, the other one fails. */
@Controller('probe')
class ProbeController {
  @Get('cookie')
  setCookie(@Res({ passthrough: true }) reply: FastifyReply): { ok: true } {
    reply.header('set-cookie', 'sid=response-secret; HttpOnly');
    return { ok: true };
  }

  @Get('fail')
  fail(): never {
    throw new Error('probe failure');
  }
}

/** What the log says about one finished request. */
interface RequestLine extends LogEntry {
  req: { id: string; url: string; ip: string; headers: Record<string, unknown> };
  res: { statusCode: number; headers: Record<string, unknown> };
}

describe('request logging', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;

  /** The lines written when a response is finished (they are the ones with `res`). */
  const requestLines = (): RequestLine[] =>
    capture.entries().filter((entry): entry is RequestLine => 'req' in entry && 'res' in entry);

  /** Waits for the line of the request with this id: it is written after the response is sent. */
  const requestLine = (id: string): Promise<RequestLine> =>
    vi.waitFor(() => {
      const found = requestLines().find((line) => line.req.id === id);
      if (!found) throw new Error(`no log line yet for request ${id}`);
      return found;
    });

  beforeAll(async () => {
    app = await createTestApp({
      controllers: [ProbeController],
      logLevel: 'info',
      logDestination: capture.destination,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('writes one JSON line per request, tied to the response by the request id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/probe/cookie',
      headers: { 'x-request-id': 'trace-logging-1' },
    });
    expect(res.statusCode).toBe(200);

    const line = await requestLine('trace-logging-1');

    expect(line).toMatchObject({
      level: 30,
      msg: 'request completed',
      req: { id: 'trace-logging-1', method: 'GET', url: '/api/probe/cookie' },
      res: { statusCode: 200 },
    });
    expect(line.responseTime).toEqual(expect.any(Number));
    expect(res.headers['x-request-id']).toBe('trace-logging-1');
    expect(requestLines().filter((other) => other.req.id === 'trace-logging-1')).toHaveLength(1);
  });

  it('never writes credentials: only the listed headers, and no query string', async () => {
    await app.inject({
      method: 'GET',
      url: '/api/probe/cookie?token=query-secret',
      headers: {
        'x-request-id': 'trace-logging-2',
        cookie: 'sid=cookie-secret',
        authorization: 'Bearer bearer-secret',
        'proxy-authorization': 'Basic proxy-secret',
        'x-api-key': 'key-secret',
        'x-csrf-token': 'csrf-secret',
      },
    });

    const line = await requestLine('trace-logging-2');

    expect(line.req.url).toBe('/api/probe/cookie');
    expect(Object.keys(line.req.headers)).toEqual(['user-agent']);
    expect(Object.keys(line.res.headers).sort()).toEqual(['content-length', 'content-type']);
    // Every credential above, and the cookie the route sets, contains the word "secret".
    expect(capture.text()).not.toContain('secret');
  });

  it('logs the client address reported by a trusted proxy', async () => {
    await app.inject({
      method: 'GET',
      url: '/api/probe/cookie',
      remoteAddress: '172.18.0.5',
      headers: { 'x-request-id': 'trace-logging-3', 'x-forwarded-for': '203.0.113.7' },
    });

    const line = await requestLine('trace-logging-3');

    expect(line.req.ip).toBe('203.0.113.7');
  });

  it('logs a 5xx response at error level, without an invented error object', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/probe/fail',
      headers: { 'x-request-id': 'trace-logging-4' },
    });
    expect(res.statusCode).toBe(500);

    const line = await requestLine('trace-logging-4');

    expect(line).toMatchObject({ level: 50, msg: 'request errored', res: { statusCode: 500 } });
    expect(line).not.toHaveProperty('err');
  });

  it('does not log health probes', async () => {
    await app.inject({ method: 'GET', url: '/api/health' });
    await app.inject({ method: 'GET', url: '/api/health?source=proxy' });
    await app.inject({
      method: 'GET',
      url: '/api/probe/cookie',
      headers: { 'x-request-id': 'trace-logging-5' },
    });

    // The later request is logged, so the earlier probes would have been written by now.
    await requestLine('trace-logging-5');
    const urls = requestLines().map((line) => line.req.url);
    expect(urls.filter((url) => url.startsWith('/api/health'))).toEqual([]);
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `logger.spec.ts` падает с `Error: Cannot find module './logger.js'`; все пять тестов `logging.int-spec.ts` падают, потому что в журнал ничего не пишется (`Error: no log line yet for request trace-logging-1` и так далее до `trace-logging-5`). Строки `Test Files  2 failed | 3 passed (5)` и `Tests  5 failed | 37 passed (42)`. В выводе есть цветная строка `ERROR [ExceptionsHandler] Error: probe failure` — это встроенный журнал NestJS, который задача заменяет.

- [ ] **Step 4: Написать реализацию**

Создайте `apps/api/src/logging/logger.ts`:

```ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DynamicModule } from '@nestjs/common';
import { LoggerModule, type Params } from 'nestjs-pino';
import type {
  DestinationStream,
  SerializedError,
  SerializedRequest,
  SerializedResponse,
} from 'pino';
import type { Options } from 'pino-http';
import type { AppConfig } from '../config/config.js';

/**
 * The log holds only what this file lists. Of a request: its id, method, path, client address
 * and the headers below. No cookie, no authorization or other header, no query string and no
 * body is written, so a credential cannot leak through a header nobody thought of.
 */
export const LOGGED_REQUEST_HEADERS = ['user-agent', 'content-type', 'content-length'];
export const LOGGED_RESPONSE_HEADERS = ['content-type', 'content-length'];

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

function pickHeaders(
  headers: Readonly<Record<string, unknown>>,
  names: readonly string[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const name of names) {
    if (headers[name] !== undefined) picked[name] = headers[name];
  }
  return picked;
}

export function serializeRequest(req: SerializedRequest): Record<string, unknown> {
  return {
    id: req.id,
    method: req.method,
    url: pathOf(req.url),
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
    level: config.LOG_LEVEL,
    serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    autoLogging: { ignore: (req) => isHealthProbe(fullUrl(req)) },
    customLogLevel: (_req, res, error) =>
      error !== undefined || res.statusCode >= 500 ? 'error' : 'info',
    // pino-http adds an error it made up ("failed with status code 500") to the line of every
    // 5xx response. The real cause is logged where the exception is handled, so it is left out.
    customErrorObject: (_req, res, _error, fields: FailedRequestFields) =>
      res.statusCode >= 500 ? { res: fields.res, responseTime: fields.responseTime } : fields,
  };
  if (destination) {
    return { pinoHttp: [options, destination] };
  }
  if (config.NODE_ENV === 'development') {
    // Human-readable lines for local development; JSON on stdout everywhere else.
    // pino-pretty is a devDependency and is only loaded when this branch runs.
    options.transport = {
      target: 'pino-pretty',
      options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' },
    };
  }
  return { pinoHttp: options };
}

/** One logger setup shared by the web and worker roles. Import it once, in a root module. */
export function loggerModule(config: AppConfig, destination?: DestinationStream): DynamicModule {
  return LoggerModule.forRoot(buildLoggerParams(config, destination));
}
```

Функция `fullUrl` обязательна: без неё проверки жизни попадают в журнал, потому что внутри middleware `req.url` приходит без префикса `/api`.

Сериализаторы получают не сам запрос, ответ или ошибку, а объект, который уже подготовил стандартный сериализатор библиотеки (так устроен pino-http). Поэтому `serializeRequest` читает `req.raw.ip`, а модульный тест `serializeError` пропускает ошибку через `stdSerializers.err`.

`customErrorObject` убирает из строки о запросе ошибку, которую pino-http придумывает сам для каждого ответа 5xx (`failed with status code 500` со стеком внутри библиотеки). Настоящую причину записывает тот, кто обработал исключение: до Task 5 — встроенный обработчик NestJS, после — наш фильтр.

Замените содержимое `apps/api/src/web.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { DestinationStream } from 'pino';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { HealthController } from './health/health.controller.js';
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
      imports: [ConfigModule.forRoot(config), loggerModule(config, options.logDestination)],
      controllers: [HealthController],
    };
  }
}
```

Замените содержимое `apps/api/src/http/create-http-app.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import fastifyHelmet from '@fastify/helmet';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { WebModule } from '../web.module.js';

/** Every controller route lives under this prefix: `/api/...`. */
export const API_PREFIX = 'api';
export const REQUEST_ID_HEADER = 'x-request-id';
/** Largest request body the API accepts, in bytes (1 MiB). */
export const BODY_LIMIT_BYTES = 1_048_576;
/**
 * Longest a client may take to send one whole request, headers and body. A request that
 * has not arrived in full by then is answered 408 and its connection is closed. Node.js
 * checks every 30 seconds, so the cut comes within 30 seconds after the deadline.
 */
export const REQUEST_TIMEOUT_MS = 60_000;
/**
 * Who may tell us the real client address through X-Forwarded-* headers: only peers on
 * loopback or a private network (the reverse proxy on the Docker network). A request that
 * reaches the server straight from a public address cannot spoof its IP. This holds only
 * while the server's port is not published outside that network.
 */
export const TRUSTED_PROXIES = ['loopback', 'uniquelocal'];

const API_PATH = `/${API_PREFIX}/`;
const SAFE_REQUEST_ID = /^[\w-]{1,128}$/;

export function createFastifyAdapter(): FastifyAdapter {
  return new FastifyAdapter({
    trustProxy: TRUSTED_PROXIES,
    bodyLimit: BODY_LIMIT_BYTES,
    requestTimeout: REQUEST_TIMEOUT_MS,
    // Node.js applies the smaller of the two limits to the headers and the larger one to
    // the whole request. Equal values make one deadline for everything (measured).
    http: { headersTimeout: REQUEST_TIMEOUT_MS },
    // The request id links a response to its log lines. A well-formed id that arrives with
    // the request is kept, so the reverse proxy can stamp requests with its own id. The proxy
    // has to overwrite the header: otherwise any client on the internet chooses the id.
    genReqId: (req: IncomingMessage) => {
      const incoming = req.headers[REQUEST_ID_HEADER];
      return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)
        ? incoming
        : randomUUID();
    },
  });
}

/** Setup that must be identical in production and in integration tests. */
export async function configureHttpApp(app: NestFastifyApplication): Promise<void> {
  // From here on NestJS itself logs through pino too (lines buffered during startup are flushed).
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);

  await app.register(fastifyHelmet);

  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', async (request, reply) => {
      reply.header(REQUEST_ID_HEADER, request.id);
      // API responses carry personal data and change all the time: nothing may cache them.
      // Set before the handler runs, so a route that needs caching can still override it.
      // Decided by the matched route, not the raw URL: `/%61pi/...` routes to `/api/...` too.
      const path = request.routeOptions.url ?? request.url;
      if (path.startsWith(API_PATH)) reply.header('cache-control', 'no-store');
    });
}

export async function createHttpApp(config: AppConfig): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    WebModule.forRoot(config),
    createFastifyAdapter(),
    { bufferLogs: true },
  );
  await configureHttpApp(app);
  return app;
}
```

Замените содержимое `apps/api/src/main.ts` целиком на:

```ts
import { loadConfigOrExit } from './config/config.js';
import { createHttpApp } from './http/create-http-app.js';

// Web role entrypoint: the HTTP API.
const config = loadConfigOrExit();
const app = await createHttpApp(config);
// useProcessExit: the process ends with exit code 0 on SIGTERM/SIGINT and the logger can flush.
app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });
await app.listen({ host: config.HOST, port: config.PORT });
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  5 passed (5)` и `Tests  62 passed (62)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  62 passed (62)`.

- [ ] **Step 7: Проверить журнал собранного сервера вручную**

```bash
LOG="${TMPDIR:-/tmp}/amin-web.log"   # port 3411 has to be free
NODE_ENV=production PORT=3411 ./node_modules/node/bin/node apps/api/dist/main.js > "$LOG" 2>&1 &
WEB_PID=$!
for _ in $(seq 1 50); do curl -sf http://127.0.0.1:3411/api/health > /dev/null && break; sleep 0.2; done
curl -s -o /dev/null -H 'Cookie: sid=cookie-secret' 'http://127.0.0.1:3411/api/nope?token=query-secret'
kill -TERM "$WEB_PID"; wait "$WEB_PID"; echo "exit code after SIGTERM: $?"
echo "health lines in the log: $(grep -c '"url":"/api/health"' "$LOG")"
echo "lines for /api/nope: $(grep -c '"url":"/api/nope"' "$LOG")"
echo "lines that mention a cookie: $(grep -ci 'cookie' "$LOG")"
echo "lines with a secret value: $(grep -c 'secret' "$LOG")"
```

Expected:

```text
exit code after SIGTERM: 0
health lines in the log: 0
lines for /api/nope: 1
lines that mention a cookie: 0
lines with a secret value: 0
```

Каждая строка файла журнала — отдельный JSON-объект (в production без раскраски).

- [ ] **Step 8: Коммит**

```bash
git add apps/api pnpm-lock.yaml
git commit -m "feat(api): add structured request logging with an allowlist of logged fields"
```

### Task 5: Единый формат ошибок и проверка входных данных


Любая ошибка web-роли превращается в один формат ответа (`ApiError`), а её причина остаётся в журнале. Входные данные обработчиков проверяются zod-схемой; обработчик получает уже разобранное значение.

**Files:**
- Create: `apps/api/src/http/request-validation.exception.ts`
- Create: `apps/api/src/http/zod-validation.pipe.ts`
- Test: `apps/api/src/http/zod-validation.pipe.spec.ts`
- Create: `apps/api/src/http/all-exceptions.filter.ts`
- Test: `apps/api/src/http/all-exceptions.filter.spec.ts`
- Modify: `apps/api/src/web.module.ts` (весь файл)
- Modify: `apps/api/src/http/create-http-app.ts` (весь файл)
- Test: `apps/api/test/errors.int-spec.ts`

**Interfaces:**
- Consumes:
  - Task 1: `ApiError`, `ApiErrorIssue`, `ApiErrorSchema` из `@amin/contracts`;
  - Task 3: `BODY_LIMIT_BYTES`, `REQUEST_ID_HEADER`, `createFastifyAdapter()`, `createTestApp(options?)`;
  - Task 4: `WebModule.forRoot(config, options?)`, `createLogCapture()`, поля `logLevel` и `logDestination` в `TestAppOptions`.
- Produces:
  - `apps/api/src/http/request-validation.exception.ts`: `VALIDATION_FAILED = 'VALIDATION_FAILED'`; `class RequestValidationException extends HttpException` с конструктором `(issues: ApiErrorIssue[])` и полем `issues`; статус 400;
  - `apps/api/src/http/zod-validation.pipe.ts`: `MAX_REPORTED_ISSUES = 20`; `class ZodValidationPipe<TSchema extends z.ZodType>` с конструктором `(schema: TSchema)` и синхронным методом `transform(value: unknown): z.output<TSchema>`; `toApiIssues(issues: readonly z.core.$ZodIssue[]): ApiErrorIssue[]`. Использование: `@Body(new ZodValidationPipe(Schema)) body: z.output<typeof Schema>`;
  - правила для схем следующих частей: схема для `ZodValidationPipe` синхронная (проверки, которым нужен ввод-вывод, выполняет сервис); ответ перечисляет не больше `MAX_REPORTED_ISSUES` замечаний;
  - `apps/api/src/http/all-exceptions.filter.ts`: `toApiError(exception: unknown, requestId: string): ApiError`; `class AllExceptionsFilter` — зарегистрирован в `WebModule` как глобальный фильтр (`APP_FILTER`);
  - правило для собственных ошибок следующих частей: `throw new HttpException('Message', status, { errorCode: 'UPPER_SNAKE_CODE' })` — фильтр вернёт этот `code`;
  - правило для намеренного ответа 5xx (отказала зависимость): `throw new HttpException('Supplier is unavailable', 502, { cause: error })` — клиент получит `INTERNAL_ERROR` без текста, а в журнал попадёт строка `Request failed` с сообщением и причиной;
  - что фильтр пишет в журнал: каждый ответ 5xx, уровень error, поле `err` — `msg: "Unhandled exception"` для любой ошибки, кроме `HttpException` (это дефект), и `msg: "Request failed"` для `HttpException`; ответы 4xx фильтр в журнал не пишет;
  - статус и текст ошибки 4xx проходят к клиенту только от `HttpException`, от ошибок Fastify и его плагинов (поле `code` начинается с `FST_`) и от ошибок семейства `http-errors` с `expose: true` (так помечают свои ошибки плагины вроде раздачи файлов); любая другая ошибка с полем `statusCode` даёт 500;
  - клиент, оборвавший соединение, пока его запрос ещё не пришёл целиком (`request.raw.readableAborted && !request.raw.complete`), получает 400 `Request aborted`, и фильтр ничего не пишет в журнал: строка о запросе и так помечена `request aborted`. Если же запрос пришёл целиком и клиент ушёл во время обработки, ошибка обработчика журналируется как обычно — проверка только по `readableAborted` скрывала бы такие ошибки;
  - `createFastifyAdapter()` получает `frameworkErrors`: адрес, который нельзя раскодировать (`/api/%`), отвечается ошибкой 400 `BAD_REQUEST` с текстом `Malformed URL` (адрес не повторяется), заголовками `x-request-id` и `cache-control: no-store`. Fastify отклоняет такой запрос до маршрутизации, поэтому в журнале запросов его нет;
  - граница формата: ответ не в формате API даёт только сам HTTP-сервер на запрос, которого ещё нет, — неверный HTTP, заголовки больше 16 КБ (431), запрос, не пришедший целиком за `REQUEST_TIMEOUT_MS` (408). Тело такого ответа — JSON Fastify без поля `code`;
  - коды, которые фильтр подставляет по статусу: 400 `BAD_REQUEST`, 401 `UNAUTHORIZED`, 403 `FORBIDDEN`, 404 `NOT_FOUND`, 405 `METHOD_NOT_ALLOWED`, 409 `CONFLICT`, 413 `PAYLOAD_TOO_LARGE`, 415 `UNSUPPORTED_MEDIA_TYPE`, 422 `UNPROCESSABLE_ENTITY`, 429 `TOO_MANY_REQUESTS`, прочие 4xx `HTTP_ERROR`, любые 5xx `INTERNAL_ERROR`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/http/zod-validation.pipe.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { RequestValidationException } from './request-validation.exception.js';
import { MAX_REPORTED_ISSUES, toApiIssues, ZodValidationPipe } from './zod-validation.pipe.js';

const ItemSchema = z.object({
  name: z.string().trim().min(1).max(50),
  quantity: z.number().int().min(1).max(5).default(1),
});

/** Runs the pipe on invalid input and returns the exception it raises. */
function rejection(pipe: ZodValidationPipe<z.ZodType>, value: unknown): RequestValidationException {
  try {
    pipe.transform(value);
  } catch (error) {
    if (error instanceof RequestValidationException) return error;
    throw error;
  }
  throw new Error('the pipe accepted the value');
}

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(ItemSchema);

  it('returns the parsed value: trimmed, with defaults applied', () => {
    expect(pipe.transform({ name: '  tea ' })).toEqual({ name: 'tea', quantity: 1 });
  });

  it('drops properties the schema does not declare', () => {
    expect(pipe.transform({ name: 'tea', admin: true })).toEqual({ name: 'tea', quantity: 1 });
  });

  it('throws RequestValidationException with one issue per problem', () => {
    const exception = rejection(pipe, { name: '', quantity: 9 });

    expect(exception.getStatus()).toBe(400);
    expect(exception.errorCode).toBe('VALIDATION_FAILED');
    expect(exception.message).toBe('Request validation failed');
    expect(exception.issues.map((issue) => [issue.path, issue.code])).toEqual([
      [['name'], 'too_small'],
      [['quantity'], 'too_big'],
    ]);
  });

  it.each([undefined, null, 'text', 42, []])('rejects a body that is not an object: %j', (body) => {
    expect(rejection(pipe, body)).toBeInstanceOf(RequestValidationException);
  });

  it('reports only the first issues of an input with a huge number of problems', () => {
    const ids = new ZodValidationPipe(z.object({ ids: z.array(z.uuid()) }));
    // As many wrong values as fit into the largest request body the server accepts.
    const manyWrongIds = Array.from({ length: 200_000 }, () => 'x');

    const exception = rejection(ids, { ids: manyWrongIds });

    expect(MAX_REPORTED_ISSUES).toBe(20);
    expect(exception.issues).toHaveLength(MAX_REPORTED_ISSUES);
    expect(exception.issues[0]).toMatchObject({ path: ['ids', 0], code: 'invalid_format' });
  });
});

describe('toApiIssues', () => {
  it('keeps string and number path segments and stringifies symbols', () => {
    const issues = toApiIssues([
      { code: 'custom', message: 'bad', path: ['items', 0, Symbol('s')], input: undefined },
    ]);

    expect(issues).toEqual([{ path: ['items', 0, 'Symbol(s)'], code: 'custom', message: 'bad' }]);
  });
});
```

Создайте `apps/api/src/http/all-exceptions.filter.spec.ts`:

```ts
import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { toApiError } from './all-exceptions.filter.js';
import { RequestValidationException } from './request-validation.exception.js';

const REQUEST_ID = 'req-1';

describe('toApiError', () => {
  it.each([
    [400, 'BAD_REQUEST'],
    [401, 'UNAUTHORIZED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [405, 'METHOD_NOT_ALLOWED'],
    [409, 'CONFLICT'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [415, 'UNSUPPORTED_MEDIA_TYPE'],
    [422, 'UNPROCESSABLE_ENTITY'],
    [429, 'TOO_MANY_REQUESTS'],
    [418, 'HTTP_ERROR'],
  ])('maps an HttpException with status %i to code %s', (status, code) => {
    expect(toApiError(new HttpException('Nope', status), REQUEST_ID)).toEqual({
      statusCode: status,
      code,
      message: 'Nope',
      requestId: REQUEST_ID,
    });
  });

  it('prefers the errorCode carried by the exception', () => {
    const exception = new HttpException('Email is taken', 409, { errorCode: 'EMAIL_TAKEN' });

    expect(toApiError(exception, REQUEST_ID)).toMatchObject({
      statusCode: 409,
      code: 'EMAIL_TAKEN',
      message: 'Email is taken',
    });
  });

  it('adds the issues of a validation failure', () => {
    const issues = [{ path: ['name'], code: 'too_small', message: 'Too small' }];

    expect(toApiError(new RequestValidationException(issues), REQUEST_ID)).toEqual({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message: 'Request validation failed',
      issues,
      requestId: REQUEST_ID,
    });
  });

  it('hides the message of a 5xx HttpException', () => {
    const exception = new HttpException('upstream said: internal-detail', 502);

    expect(toApiError(exception, REQUEST_ID)).toEqual({
      statusCode: 502,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      requestId: REQUEST_ID,
    });
  });

  it.each(['FST_ERR_CTP_BODY_TOO_LARGE', 'FST_REQ_FILE_TOO_LARGE'])(
    'keeps status and message of a client error raised by Fastify or its plugins (%s)',
    (code) => {
      const tooLarge = Object.assign(new Error('Request body is too large'), {
        statusCode: 413,
        code,
      });

      expect(toApiError(tooLarge, REQUEST_ID)).toEqual({
        statusCode: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body is too large',
        requestId: REQUEST_ID,
      });
    },
  );

  it('keeps status and message of a 4xx error that says it may be exposed (http-errors)', () => {
    const notSatisfiable = Object.assign(new Error('Range Not Satisfiable'), {
      statusCode: 416,
      expose: true,
    });

    expect(toApiError(notSatisfiable, REQUEST_ID)).toEqual({
      statusCode: 416,
      code: 'HTTP_ERROR',
      message: 'Range Not Satisfiable',
      requestId: REQUEST_ID,
    });
  });

  it.each([
    ['an Error', new Error('db password is hunter2')],
    [
      'a 4xx error that says it must not be exposed',
      Object.assign(new Error('internal-detail'), { statusCode: 403, expose: false }),
    ],
    [
      'an exposable error with a status outside 4xx',
      Object.assign(new Error('Not Modified'), { statusCode: 304, expose: true }),
    ],
    ['an Error with a 5xx statusCode', Object.assign(new Error('boom'), { statusCode: 503 })],
    [
      'a 4xx error of another library, without a code',
      Object.assign(new Error('Response status code 401'), { statusCode: 401 }),
    ],
    [
      'a 4xx error of another library, with its own code',
      Object.assign(new Error('Not Found'), { statusCode: 404, code: 'UND_ERR_RESPONSE' }),
    ],
    [
      'a Fastify error with a 5xx statusCode',
      Object.assign(new Error('boom'), { statusCode: 500, code: 'FST_ERR_REP_ALREADY_SENT' }),
    ],
    ['a string', 'boom'],
    ['undefined', undefined],
    ['a plain object', { statusCode: 400, message: 'not an Error' }],
  ])('turns %s into a 500 without details', (_label, thrown) => {
    expect(toApiError(thrown, REQUEST_ID)).toEqual({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      requestId: REQUEST_ID,
    });
  });
});
```

Создайте `apps/api/test/errors.int-spec.ts`:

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
      err: { type: 'HttpException', message: 'upstream said: internal-detail: socket hang up' },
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

Приложение этого файла дополнительно слушает свободный порт: один тест обрывает настоящее соединение посреди запроса, чего `app.inject()` сделать не может.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Три файла не загружаются: `Cannot find module './all-exceptions.filter.js'`, `Cannot find module './request-validation.exception.js'`, `Cannot find module '../src/http/zod-validation.pipe.js'`. Строки `Test Files  3 failed | 5 passed (8)` и `Tests  62 passed (62)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/http/request-validation.exception.ts`:

```ts
import type { ApiErrorIssue } from '@amin/contracts';
import { HttpException, HttpStatus } from '@nestjs/common';

export const VALIDATION_FAILED = 'VALIDATION_FAILED';

/** A request whose body, query or params did not match its schema. Answered with HTTP 400. */
export class RequestValidationException extends HttpException {
  constructor(readonly issues: ApiErrorIssue[]) {
    super('Request validation failed', HttpStatus.BAD_REQUEST, { errorCode: VALIDATION_FAILED });
  }
}
```

Создайте `apps/api/src/http/zod-validation.pipe.ts`:

```ts
import type { ApiErrorIssue } from '@amin/contracts';
import type { PipeTransform } from '@nestjs/common';
import type * as z from 'zod';
import { RequestValidationException } from './request-validation.exception.js';

/**
 * A response lists at most this many issues. A request can be wrong in hundreds of
 * thousands of places (an array of bad values as large as the body limit allows);
 * listing them all would turn a small request into a response of tens of megabytes.
 */
export const MAX_REPORTED_ISSUES = 20;

/**
 * Validates one handler argument with a zod schema:
 *
 *   create(@Body(new ZodValidationPipe(ItemSchema)) item: Item) {}
 *
 * The handler receives the parsed value (trimmed, defaults applied, unknown properties
 * dropped), never the raw input. Invalid input raises RequestValidationException.
 *
 * The schema must be synchronous: validation that needs I/O (is the email taken?) belongs
 * in the service, not in the schema.
 */
export class ZodValidationPipe<TSchema extends z.ZodType> implements PipeTransform<
  unknown,
  z.output<TSchema>
> {
  constructor(private readonly schema: TSchema) {}

  transform(value: unknown): z.output<TSchema> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new RequestValidationException(
        toApiIssues(result.error.issues.slice(0, MAX_REPORTED_ISSUES)),
      );
    }
    return result.data;
  }
}

export function toApiIssues(issues: readonly z.core.$ZodIssue[]): ApiErrorIssue[] {
  return issues.map((issue) => ({
    path: issue.path.map((segment) => (typeof segment === 'symbol' ? String(segment) : segment)),
    code: issue.code,
    message: issue.message,
  }));
}
```

Создайте `apps/api/src/http/all-exceptions.filter.ts`:

```ts
import type { ApiError } from '@amin/contracts';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { RequestValidationException } from './request-validation.exception.js';

const INTERNAL_ERROR = 'INTERNAL_ERROR';
const INTERNAL_ERROR_MESSAGE = 'Internal server error';
/** Used for a 4xx status that has no entry in CODE_BY_STATUS. */
const HTTP_ERROR = 'HTTP_ERROR';

const CODE_BY_STATUS: Readonly<Record<number, string>> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
};

/**
 * The HTTP layer rejects some requests before a handler runs (malformed JSON, body too
 * large, unsupported content type, an unsatisfiable Range on a static file). Such errors
 * carry a 4xx `statusCode` and say that the caller may see them: Fastify and its plugins
 * through a `code` that starts with `FST_`, the `http-errors` family through `expose: true`.
 *
 * Errors of other libraries may carry a `statusCode` too: an HTTP client whose call to a
 * supplier was answered with 401, for example. That is our failure, not the caller's, so
 * such an error stays a 500 and its message is not passed on.
 */
function isClientError(error: unknown): error is Error & { statusCode: number } {
  if (!(error instanceof Error) || !('statusCode' in error)) return false;
  const { statusCode } = error;
  if (typeof statusCode !== 'number' || statusCode < 400 || statusCode >= 500) return false;
  const code: unknown = 'code' in error ? error.code : undefined;
  const expose: unknown = 'expose' in error ? error.expose : undefined;
  return (typeof code === 'string' && code.startsWith('FST_')) || expose === true;
}

/** The caller dropped the connection before its request had fully arrived. */
function requestAborted(requestId: string): ApiError {
  return { statusCode: 400, code: 'BAD_REQUEST', message: 'Request aborted', requestId };
}

/** Maps anything that was thrown to the one error body the API returns. */
export function toApiError(exception: unknown, requestId: string): ApiError {
  if (exception instanceof HttpException) {
    const statusCode = exception.getStatus();
    if (statusCode >= 500) {
      // A 5xx may carry internal details in its message: never echo it.
      return { statusCode, code: INTERNAL_ERROR, message: INTERNAL_ERROR_MESSAGE, requestId };
    }
    return {
      statusCode,
      code: exception.errorCode ?? CODE_BY_STATUS[statusCode] ?? HTTP_ERROR,
      message: exception.message,
      ...(exception instanceof RequestValidationException && { issues: exception.issues }),
      requestId,
    };
  }
  if (isClientError(exception)) {
    return {
      statusCode: exception.statusCode,
      code: CODE_BY_STATUS[exception.statusCode] ?? HTTP_ERROR,
      message: exception.message,
      requestId,
    };
  }
  return {
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    code: INTERNAL_ERROR,
    message: INTERNAL_ERROR_MESSAGE,
    requestId,
  };
}

/** Catches every exception of the web role and answers in the ApiError shape. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(@InjectPinoLogger(AllExceptionsFilter.name) private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();

    // A client that goes away before its request has fully arrived makes the body stream
    // fail; that is not our error. A client that leaves while a complete request is being
    // handled is different: whatever failed then is still ours to log.
    const body =
      request.raw.readableAborted && !request.raw.complete
        ? requestAborted(request.id)
        : toApiError(exception, request.id);
    if (body.statusCode >= 500) {
      // The client gets no details, so the log is the only place where the cause is recorded.
      // An HttpException was thrown on purpose (a dependency failed); anything else is a bug.
      const message = exception instanceof HttpException ? 'Request failed' : 'Unhandled exception';
      this.logger.error({ err: exception }, message);
    }
    reply.status(body.statusCode).send(body);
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
      imports: [ConfigModule.forRoot(config), loggerModule(config, options.logDestination)],
      controllers: [HealthController],
      providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

Замените содержимое `apps/api/src/http/create-http-app.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import fastifyHelmet from '@fastify/helmet';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { Logger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { WebModule } from '../web.module.js';
import { toApiError } from './all-exceptions.filter.js';

/** Every controller route lives under this prefix: `/api/...`. */
export const API_PREFIX = 'api';
export const REQUEST_ID_HEADER = 'x-request-id';
/** Largest request body the API accepts, in bytes (1 MiB). */
export const BODY_LIMIT_BYTES = 1_048_576;
/**
 * Longest a client may take to send one whole request, headers and body. A request that
 * has not arrived in full by then is answered 408 and its connection is closed. Node.js
 * checks every 30 seconds, so the cut comes within 30 seconds after the deadline.
 */
export const REQUEST_TIMEOUT_MS = 60_000;
/**
 * Who may tell us the real client address through X-Forwarded-* headers: only peers on
 * loopback or a private network (the reverse proxy on the Docker network). A request that
 * reaches the server straight from a public address cannot spoof its IP. This holds only
 * while the server's port is not published outside that network.
 */
export const TRUSTED_PROXIES = ['loopback', 'uniquelocal'];

const API_PATH = `/${API_PREFIX}/`;
const SAFE_REQUEST_ID = /^[\w-]{1,128}$/;

export function createFastifyAdapter(): FastifyAdapter {
  return new FastifyAdapter({
    trustProxy: TRUSTED_PROXIES,
    bodyLimit: BODY_LIMIT_BYTES,
    requestTimeout: REQUEST_TIMEOUT_MS,
    // Node.js applies the smaller of the two limits to the headers and the larger one to
    // the whole request. Equal values make one deadline for everything (measured).
    http: { headersTimeout: REQUEST_TIMEOUT_MS },
    // The request id links a response to its log lines. A well-formed id that arrives with
    // the request is kept, so the reverse proxy can stamp requests with its own id. The proxy
    // has to overwrite the header: otherwise any client on the internet chooses the id.
    genReqId: (req: IncomingMessage) => {
      const incoming = req.headers[REQUEST_ID_HEADER];
      return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)
        ? incoming
        : randomUUID();
    },
    // Fastify rejects a URL it cannot decode before routing: no hook and no exception filter
    // sees such a request. Answer it in the same shape as every other error.
    frameworkErrors: (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
      const body = toApiError(error, request.id);
      // Fastify's own message repeats the URL, query string included; say less.
      if (error.code === 'FST_ERR_BAD_URL') body.message = 'Malformed URL';
      reply
        .header(REQUEST_ID_HEADER, request.id)
        .header('cache-control', 'no-store')
        .status(body.statusCode)
        .send(body);
    },
  });
}

/** Setup that must be identical in production and in integration tests. */
export async function configureHttpApp(app: NestFastifyApplication): Promise<void> {
  // From here on NestJS itself logs through pino too (lines buffered during startup are flushed).
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);

  await app.register(fastifyHelmet);

  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', async (request, reply) => {
      reply.header(REQUEST_ID_HEADER, request.id);
      // API responses carry personal data and change all the time: nothing may cache them.
      // Set before the handler runs, so a route that needs caching can still override it.
      // Decided by the matched route, not the raw URL: `/%61pi/...` routes to `/api/...` too.
      const path = request.routeOptions.url ?? request.url;
      if (path.startsWith(API_PATH)) reply.header('cache-control', 'no-store');
    });
}

export async function createHttpApp(config: AppConfig): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    WebModule.forRoot(config),
    createFastifyAdapter(),
    { bufferLogs: true },
  );
  await configureHttpApp(app);
  return app;
}
```

В этом файле добавлены только обработчик `frameworkErrors` и два импорта для него.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  8 passed (8)` и `Tests  117 passed (117)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  117 passed (117)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api
git commit -m "feat(api): add unified error responses and zod request validation"
```

### Task 6: Роль worker


Вторая точка входа из того же кода: процесс без HTTP, который сообщает о запуске, периодически подаёт признак жизни и корректно останавливается. Очередь задач появится в отдельной части; здесь — каркас процесса.

**Files:**
- Modify: `apps/api/src/config/config.ts` (весь файл)
- Modify: `apps/api/src/config/config.spec.ts` (весь файл)
- Create: `apps/api/src/worker/heartbeat.service.ts`
- Test: `apps/api/src/worker/heartbeat.service.spec.ts`
- Create: `apps/api/src/worker/worker.module.ts`
- Create: `apps/api/src/worker/create-worker-app.ts`
- Create: `apps/api/src/worker.ts`
- Modify: `apps/api/package.json` (весь файл)
- Test: `apps/api/test/worker.int-spec.ts`

**Interfaces:**
- Consumes:
  - Task 2: `EnvSchema`, `AppConfig`, `loadConfig`, `loadConfigOrExit`;
  - Task 3: `ConfigModule.forRoot(config)`, `InjectConfig()`;
  - Task 4: `loggerModule(config, destination?)`, `createLogCapture()`.
- Produces:
  - `AppConfig` получает поле `WORKER_HEARTBEAT_MS: number` (целое от `1000` до `3600000`, по умолчанию `15000`);
  - `apps/api/src/worker/heartbeat.service.ts`: `class HeartbeatService` с геттером `beatCount: number`; пишет в журнал `worker started` (info, поле `heartbeatMs`), `heartbeat` (debug, поле `beats`), `worker stopped` (info, поля `signal`, `beats`);
  - `apps/api/src/worker/worker.module.ts`: `interface WorkerModuleOptions { logDestination?: DestinationStream }`; `WorkerModule.forRoot(config: AppConfig, options?: WorkerModuleOptions): DynamicModule`;
  - `apps/api/src/worker/create-worker-app.ts`: `createWorkerApp(config: AppConfig, options?: WorkerModuleOptions): Promise<INestApplicationContext>`;
  - `apps/api/src/worker.ts` — точка входа роли worker (после сборки `apps/api/dist/worker.js`);
  - скрипт `start:worker` в `apps/api/package.json`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/config/config.spec.ts` целиком на:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigValidationError, loadConfig, loadConfigOrExit } from './config.js';

describe('loadConfig', () => {
  it('applies defaults when no variable is set', () => {
    expect(loadConfig({})).toEqual({
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: 3000,
      LOG_LEVEL: 'info',
      WORKER_HEARTBEAT_MS: 15_000,
    });
  });

  it('reads values from the environment and converts PORT to a number', () => {
    const config = loadConfig({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: '8080',
      LOG_LEVEL: 'debug',
      WORKER_HEARTBEAT_MS: '5000',
    });

    expect(config).toEqual({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: 8080,
      LOG_LEVEL: 'debug',
      WORKER_HEARTBEAT_MS: 5000,
    });
  });

  it('ignores variables it does not know and leaves the input untouched', () => {
    const env = { PORT: '3001', PATH: '/usr/bin', SUPPLIER_1_API_TOKEN: 'secret' };

    const config = loadConfig(env);

    expect(config).not.toHaveProperty('PATH');
    expect(config).not.toHaveProperty('SUPPLIER_1_API_TOKEN');
    expect(env).toEqual({ PORT: '3001', PATH: '/usr/bin', SUPPLIER_1_API_TOKEN: 'secret' });
  });

  it('names every invalid variable in one error', () => {
    const load = () => loadConfig({ NODE_ENV: 'prod', PORT: 'abc', LOG_LEVEL: 'loud' });

    expect(load).toThrow(ConfigValidationError);
    expect(load).toThrow(/NODE_ENV/);
    expect(load).toThrow(/PORT/);
    expect(load).toThrow(/LOG_LEVEL/);
  });

  it.each(['0', '65536', '-1', '80.5', ''])('rejects PORT=%j', (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/PORT/);
  });

  it('rejects an empty HOST', () => {
    expect(() => loadConfig({ HOST: '' })).toThrow(/HOST/);
  });

  it.each(['0', '-5', '1.5', 'soon', '', '999', '3600001'])(
    'rejects WORKER_HEARTBEAT_MS=%j',
    (value) => {
      expect(() => loadConfig({ WORKER_HEARTBEAT_MS: value })).toThrow(/WORKER_HEARTBEAT_MS/);
    },
  );

  it.each([
    ['1000', 1000],
    ['3600000', 3_600_000],
  ])('accepts WORKER_HEARTBEAT_MS=%j, the edge of the allowed range', (value, expected) => {
    expect(loadConfig({ WORKER_HEARTBEAT_MS: value }).WORKER_HEARTBEAT_MS).toBe(expected);
  });
});

describe('loadConfigOrExit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the config when the environment is valid', () => {
    expect(loadConfigOrExit({ PORT: '4000' }).PORT).toBe(4000);
  });

  it('prints the problem to stderr and exits with code 1 when it is not', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() => loadConfigOrExit({ PORT: 'abc' })).toThrow('process.exit called');

    expect(exit).toHaveBeenCalledWith(1);
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stderr.mock.calls[0]?.[0]).toMatch(/Invalid environment configuration:[\s\S]*PORT/);
  });
});
```

Создайте `apps/api/src/worker/heartbeat.service.spec.ts`:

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
      loadConfig({ WORKER_HEARTBEAT_MS: String(HEARTBEAT_MS) }),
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

Этот тест идёт на подставных часах (`vi.useFakeTimers`) и проверяет сам интервал: первый сигнал — не раньше, чем через заданное время, дальше — ровно по одному на интервал.

Создайте `apps/api/test/worker.int-spec.ts`:

```ts
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
      ...loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'debug' }),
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

Интеграционный тест задаёт интервал 20 мс напрямую в объекте настроек, в обход проверки окружения: нижняя граница в одну секунду защищает развёртывания, а тесту нужна скорость.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Два файла не загружаются: `heartbeat.service.spec.ts` (`Error: Cannot find module './heartbeat.service.js'`) и `worker.int-spec.ts` (`Error: Cannot find module '../src/worker/create-worker-app.js'`); в `config.spec.ts` падают 11 тестов (значения по умолчанию, чтение значений, семь случаев `rejects WORKER_HEARTBEAT_MS=...` и два `accepts WORKER_HEARTBEAT_MS=...`). Строки `Test Files  3 failed | 7 passed (10)` и `Tests  11 failed | 115 passed (126)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/config/config.ts` целиком на:

```ts
import * as z from 'zod';

const NODE_ENVS = ['development', 'test', 'production'] as const;
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/**
 * Every environment variable the web and worker processes read.
 * Parsed once at startup; the rest of the code receives the typed result.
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

Создайте `apps/api/src/worker/heartbeat.service.ts`:

```ts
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
 */
@Injectable()
export class HeartbeatService implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private beats = 0;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(HeartbeatService.name) private readonly logger: PinoLogger,
  ) {}

  /** Number of heartbeats since start. */
  get beatCount(): number {
    return this.beats;
  }

  onApplicationBootstrap(): void {
    this.logger.info({ heartbeatMs: this.config.WORKER_HEARTBEAT_MS }, 'worker started');
    this.timer = setInterval(() => {
      this.beats += 1;
      this.logger.debug({ beats: this.beats }, 'heartbeat');
    }, this.config.WORKER_HEARTBEAT_MS);
  }

  onApplicationShutdown(signal?: string): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.logger.info({ signal, beats: this.beats }, 'worker stopped');
  }
}
```

Создайте `apps/api/src/worker/worker.module.ts`:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { DestinationStream } from 'pino';
import type { AppConfig } from '../config/config.js';
import { ConfigModule } from '../config/config.module.js';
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
      imports: [ConfigModule.forRoot(config), loggerModule(config, options.logDestination)],
      providers: [HeartbeatService],
    };
  }
}
```

Создайте `apps/api/src/worker/create-worker-app.ts`:

```ts
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { WorkerModule, type WorkerModuleOptions } from './worker.module.js';

/** Starts the worker role: the same codebase and logger as the web role, without HTTP. */
export async function createWorkerApp(
  config: AppConfig,
  options: WorkerModuleOptions = {},
): Promise<INestApplicationContext> {
  const app = await NestFactory.createApplicationContext(WorkerModule.forRoot(config, options), {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  return app;
}
```

Создайте `apps/api/src/worker.ts`:

```ts
import { loadConfigOrExit } from './config/config.js';
import { createWorkerApp } from './worker/create-worker-app.js';

// Worker role entrypoint: background jobs. Opens no port.
const config = loadConfigOrExit();
const app = await createWorkerApp(config);
// useProcessExit: the process ends with exit code 0 on SIGTERM/SIGINT and the logger can flush.
app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });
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
    "build": "tsc -b tsconfig.build.json",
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
    "pino": "10.4.0",
    "pino-http": "11.0.0",
    "reflect-metadata": "0.2.2",
    "rxjs": "7.8.2",
    "zod": "catalog:"
  },
  "devDependencies": {
    "@nestjs/testing": "12.1.2",
    "@types/node": "catalog:",
    "pino-pretty": "13.2.0",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  10 passed (10)` и `Tests  131 passed (131)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  131 passed (131)`.

- [ ] **Step 6: Проверить собранный worker вручную**

```bash
LOG="${TMPDIR:-/tmp}/amin-worker.log"
NODE_ENV=production LOG_LEVEL=debug WORKER_HEARTBEAT_MS=1000 ./node_modules/node/bin/node apps/api/dist/worker.js > "$LOG" 2>&1 &
WORKER_PID=$!
sleep 4.5
kill -TERM "$WORKER_PID"; wait "$WORKER_PID"; echo "exit code after SIGTERM: $?"
grep -oE '"msg":"(worker started|heartbeat|worker stopped)"' "$LOG" | sort | uniq -c
```

Expected: `exit code after SIGTERM: 0`; в счётчиках ровно по одной строке `"msg":"worker started"` и `"msg":"worker stopped"` и три или четыре строки `"msg":"heartbeat"`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api
git commit -m "feat(api): add worker role with heartbeat and graceful shutdown"
```

### Task 7: Корректная остановка HTTP-сервера


При остановке (каждый деплой) запрос, который уже выполняется, получает ответ; сервер не ждёт, пока клиент сам закроет постоянное соединение; зависший запрос обрывается через заданный срок.

Почему это нужно. Закрытие HTTP-сервера Node.js закрывает только те соединения, что простаивают в этот момент. Постоянное (keep-alive) соединение, занятое запросом, после ответа остаётся открытым, и `app.close()` ждёт, пока клиент — в production это обратный прокси — сам его отпустит. Проверено запуском: без этой задачи `close()` не завершается и через 8 секунд.

**Files:**
- Modify: `apps/api/src/http/create-http-app.ts` (весь файл)
- Modify: `apps/api/test/support/create-test-app.ts` (весь файл)
- Test: `apps/api/test/shutdown.int-spec.ts`

**Interfaces:**
- Consumes (Task 3, Task 4): `createFastifyAdapter()`, `configureHttpApp(app)`, `createHttpApp(config)`, `createTestApp(options?)`, `TestAppOptions`.
- Produces:
  - `apps/api/src/http/create-http-app.ts`: `SHUTDOWN_GRACE_MS = 8_000`; `interface HttpAppOptions { shutdownGraceMs?: number }`; подпись меняется на `configureHttpApp(app: NestFastifyApplication, options?: HttpAppOptions): Promise<void>`;
  - почему 8 секунд: Docker по умолчанию даёт процессу 10 секунд между SIGTERM и SIGKILL, и остановка должна уложиться в этот срок с запасом. Требование к части с контейнерами: `stop_grace_period` сервиса web — не меньше 15 секунд;
  - адаптер создаётся с `return503OnClosing: false`;
  - поведение: каждый ответ, отправленный после начала остановки, содержит заголовок `Connection: close`; через `shutdownGraceMs` после начала остановки все оставшиеся соединения разрываются;
  - правило для следующих частей: ресурс, которым пользуются обработчики запросов (пул соединений с базой, клиент очереди), освобождается в `onApplicationShutdown`, не в `onModuleDestroy` и не в `beforeApplicationShutdown`. Пока NestJS вызывает два последних, запросы ещё принимаются и выполняются; `onApplicationShutdown` вызывается, когда сервер остановлен: каждый запрос получил ответ или был оборван по истечении срока;
  - `TestAppOptions` получает поле `shutdownGraceMs?: number`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/test/support/create-test-app.ts` целиком на:

```ts
import type { Provider, Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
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
  const config = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: options.logLevel ?? 'silent' });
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

Создайте `apps/api/test/shutdown.int-spec.ts`:

```ts
import http from 'node:http';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { Controller, Get, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  constructor(private readonly resource: Resource) {}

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

Эти тесты открывают настоящий порт (`port: 0` — свободный порт выбирает система) и ходят по настоящим соединениям: `app.inject()` сервер не задействует и остановку проверить не может.

Тесты не угадывают момент паузой: обработчик сам сообщает, что запрос до него дошёл (`handlerEntered`), а о начале чтения запроса сервером и о начале остановки тест узнаёт по состоянию соединения и сервера.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, пять тестов `shutdown.int-spec.ts` из шести: `stays below the time…` — `TypeError: actual value must be number or bigint, received "undefined"` (константы `SHUTDOWN_GRACE_MS` ещё нет); `finishes the request in flight…` — `AssertionError` (в ответе `connection: 'keep-alive'` вместо `'close'`); `serves a request that is still arriving…` — `AssertionError` (ответ начинается с `HTTP/1.1 503 Service Unavailable`); `cuts connections that are still busy…` и `releases what handlers use…` — `Error: Test timed out in 5000ms.` Тест `cancels the forced cut…` проходит уже сейчас: он страхует от ошибки в реализации (таймер, оставленный после остановки), которой ещё нет. Строки `Test Files  1 failed | 10 passed (11)` и `Tests  5 failed | 132 passed (137)`. Запуск длится секунд на десять дольше обычного из-за двух таймаутов.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/http/create-http-app.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import fastifyHelmet from '@fastify/helmet';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { Logger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { WebModule } from '../web.module.js';
import { toApiError } from './all-exceptions.filter.js';

/** Every controller route lives under this prefix: `/api/...`. */
export const API_PREFIX = 'api';
export const REQUEST_ID_HEADER = 'x-request-id';
/** Largest request body the API accepts, in bytes (1 MiB). */
export const BODY_LIMIT_BYTES = 1_048_576;
/**
 * Longest a client may take to send one whole request, headers and body. A request that
 * has not arrived in full by then is answered 408 and its connection is closed. Node.js
 * checks every 30 seconds, so the cut comes within 30 seconds after the deadline.
 */
export const REQUEST_TIMEOUT_MS = 60_000;
/**
 * Who may tell us the real client address through X-Forwarded-* headers: only peers on
 * loopback or a private network (the reverse proxy on the Docker network). A request that
 * reaches the server straight from a public address cannot spoof its IP. This holds only
 * while the server's port is not published outside that network.
 */
export const TRUSTED_PROXIES = ['loopback', 'uniquelocal'];
/**
 * How long shutdown waits for requests in flight before it cuts their connections. It has to
 * stay below the time a container runtime leaves between SIGTERM and SIGKILL (Docker: ten
 * seconds unless configured otherwise), or the process is killed in the middle of shutdown.
 */
export const SHUTDOWN_GRACE_MS = 8_000;

const API_PATH = `/${API_PREFIX}/`;
const SAFE_REQUEST_ID = /^[\w-]{1,128}$/;

export function createFastifyAdapter(): FastifyAdapter {
  return new FastifyAdapter({
    trustProxy: TRUSTED_PROXIES,
    bodyLimit: BODY_LIMIT_BYTES,
    requestTimeout: REQUEST_TIMEOUT_MS,
    // Node.js applies the smaller of the two limits to the headers and the larger one to
    // the whole request. Equal values make one deadline for everything (measured).
    http: { headersTimeout: REQUEST_TIMEOUT_MS },
    // A request that is still arriving when shutdown begins is served, not answered
    // with 503: the reverse proxy would pass that 503 on to the user.
    return503OnClosing: false,
    // The request id links a response to its log lines. A well-formed id that arrives with
    // the request is kept, so the reverse proxy can stamp requests with its own id. The proxy
    // has to overwrite the header: otherwise any client on the internet chooses the id.
    genReqId: (req: IncomingMessage) => {
      const incoming = req.headers[REQUEST_ID_HEADER];
      return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)
        ? incoming
        : randomUUID();
    },
    // Fastify rejects a URL it cannot decode before routing: no hook and no exception filter
    // sees such a request. Answer it in the same shape as every other error.
    frameworkErrors: (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
      const body = toApiError(error, request.id);
      // Fastify's own message repeats the URL, query string included; say less.
      if (error.code === 'FST_ERR_BAD_URL') body.message = 'Malformed URL';
      reply
        .header(REQUEST_ID_HEADER, request.id)
        .header('cache-control', 'no-store')
        .status(body.statusCode)
        .send(body);
    },
  });
}

export interface HttpAppOptions {
  /** Overrides SHUTDOWN_GRACE_MS. Integration tests use a short period. */
  shutdownGraceMs?: number;
}

/**
 * Makes `app.close()` finish promptly without dropping work.
 *
 * Closing the server stops new connections and closes the idle ones, but a kept-alive
 * connection that is busy at that instant stays open after its response and would hold
 * the shutdown until the client lets go of it. So every response sent after shutdown has
 * begun tells the client to drop the connection, and whatever is still busy when the
 * grace period ends is cut.
 *
 * Requests keep arriving and running while NestJS calls `onModuleDestroy` and
 * `beforeApplicationShutdown`; `onApplicationShutdown` is called once the server has drained:
 * every request answered, or cut by the grace period. A provider must therefore release what
 * request handlers use (a database pool, a queue client) in `onApplicationShutdown`, never in
 * the earlier hooks.
 */
function closeConnectionsOnShutdown(app: NestFastifyApplication, graceMs: number): void {
  const fastify = app.getHttpAdapter().getInstance();
  let closing = false;
  let force: NodeJS.Timeout | undefined;

  fastify.addHook('onSend', async (_request, reply) => {
    if (closing) reply.header('connection', 'close');
  });
  fastify.addHook('preClose', (done) => {
    closing = true;
    force = setTimeout(() => {
      fastify.server.closeAllConnections();
    }, graceMs);
    done();
  });
  fastify.addHook('onClose', (_instance, done) => {
    clearTimeout(force);
    done();
  });
}

/** Setup that must be identical in production and in integration tests. */
export async function configureHttpApp(
  app: NestFastifyApplication,
  options: HttpAppOptions = {},
): Promise<void> {
  // From here on NestJS itself logs through pino too (lines buffered during startup are flushed).
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);

  await app.register(fastifyHelmet);

  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', async (request, reply) => {
      reply.header(REQUEST_ID_HEADER, request.id);
      // API responses carry personal data and change all the time: nothing may cache them.
      // Set before the handler runs, so a route that needs caching can still override it.
      // Decided by the matched route, not the raw URL: `/%61pi/...` routes to `/api/...` too.
      const path = request.routeOptions.url ?? request.url;
      if (path.startsWith(API_PATH)) reply.header('cache-control', 'no-store');
    });

  closeConnectionsOnShutdown(app, options.shutdownGraceMs ?? SHUTDOWN_GRACE_MS);
}

export async function createHttpApp(config: AppConfig): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    WebModule.forRoot(config),
    createFastifyAdapter(),
    { bufferLogs: true },
  );
  await configureHttpApp(app);
  return app;
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  11 passed (11)` и `Tests  137 passed (137)`.

- [ ] **Step 5: Проверить, что тесты остановки устойчивы**

```bash
passed=0
for _ in $(seq 1 10); do
  pnpm exec vitest run apps/api/test/shutdown.int-spec.ts > /dev/null 2>&1 && passed=$((passed + 1))
done
echo "passed $passed/10"
```

Expected: `passed 10/10`

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  137 passed (137)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api
git commit -m "feat(api): shut the HTTP server down gracefully"
```

### Task 8: Dev-режим, описание переменных окружения и README


Команда `pnpm dev` собирает backend, запускает оба процесса и перезапускает тот из них, чей код изменился. В `.env.example` появляются переменные приложения, в корне — README для разработчика.

**Files:**
- Modify: `apps/api/package.json` (весь файл)
- Modify: `apps/api/tsconfig.build.json` (весь файл)
- Modify: `package.json` (весь файл)
- Modify: `.env.example` (весь файл)
- Create: `README.md`

**Interfaces:**
- Consumes: точки входа `apps/api/dist/main.js` (Task 3) и `apps/api/dist/worker.js` (Task 6); переменные `NODE_ENV`, `HOST`, `PORT`, `LOG_LEVEL` (Task 2) и `WORKER_HEARTBEAT_MS` (Task 6); корневые скрипты (Task 1).
- Produces:
  - `pnpm dev` из корня: `tsc -b --watch` плюс `node --watch` для `dist/main.js` и `dist/worker.js`; переменные читаются из файла `.env` в корне репозитория, если он есть; `NODE_ENV` — `development`, если не задан в оболочке; Ctrl-C останавливает все процессы (код выхода команды — 0 или 130, у pnpm это зависит от того, кто первым получил сигнал);
  - сборка backend становится инкрементальной (`"incremental": true`): в dev-режиме при правке пересобираются только изменённые файлы, поэтому перезапускается только тот процесс, чей код изменился; `pnpm build` и первая сборка в `pnpm dev` собирают всё заново (`tsc -b --force`), иначе удалённый из `dist` файл не восстанавливался бы;
  - `.env.example` перечисляет все переменные приложения со значениями по умолчанию;
  - `README.md` в корне: требования, команды, структура.

- [ ] **Step 1: Добавить скрипты dev-режима**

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
    "pino": "10.4.0",
    "pino-http": "11.0.0",
    "reflect-metadata": "0.2.2",
    "rxjs": "7.8.2",
    "zod": "catalog:"
  },
  "devDependencies": {
    "@nestjs/testing": "12.1.2",
    "@types/node": "catalog:",
    "pino-pretty": "13.2.0",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Скрипт `dev` по частям: `trap 'exit 0' INT` — после Ctrl-C оболочка завершается без ошибки (pnpm сверху может всё же завершиться кодом 130, если сигнал дошёл до него первым); `export NODE_ENV=...` — режим разработки, если `NODE_ENV` не задан в оболочке (приложение без этой переменной работает как в production); первая сборка `tsc -b --force` (полная, чтобы повреждённый `dist` не ломал запуск); затем три фоновых процесса и `wait`.

Замените содержимое `apps/api/tsconfig.build.json` целиком на:

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "noEmit": false,
    "incremental": true,
    "rootDir": "src",
    "outDir": "dist",
    "tsBuildInfoFile": "dist/tsconfig.build.tsbuildinfo",
    "customConditions": []
  },
  "include": ["src"],
  "exclude": ["src/**/*.spec.ts"],
  "references": [{ "path": "../../packages/contracts/tsconfig.build.json" }]
}
```

Добавлена одна строка — `"incremental": true`.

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

- [ ] **Step 2: Описать переменные окружения**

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

# Application (apps/api). Every line below shows the default; uncomment to change it.
# NODE_ENV is not set in this file: `pnpm dev` runs with NODE_ENV=development, and a
# deployment sets it in its own environment (when unset, the application assumes production).
# Interface the HTTP server binds to. Containers must use 0.0.0.0
# HOST=127.0.0.1
# PORT=3000
# One of: fatal, error, warn, info, debug, trace, silent
# LOG_LEVEL=info
# How often the worker reports that it is alive, in milliseconds (1000 to 3600000)
# WORKER_HEARTBEAT_MS=15000
```

- [ ] **Step 3: Написать README**

Создайте `README.md`:

```markdown
# amin

Платформа продажи туров через WhatsApp и Instagram: AI-ассистент подбирает туры у поставщиков и оформляет заявку, менеджеры работают в админке.

- Что и зачем строим: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`
- Требования и журнал решений: `docs/discovery/01-requirements.md`
- Планы реализации: `docs/superpowers/plans/`

## Что нужно на компьютере

- [pnpm](https://pnpm.io) 10.34.3.
- Версию Node.js для проекта подбирать не нужно: при `pnpm install` pnpm сам скачивает Node.js 24.21.0, закреплённый в `package.json`, и запускает им все команды проекта. Системный Node.js может быть другой версии.

## Команды

Все команды запускаются из корня репозитория.

| Команда             | Что делает                                                                |
| ------------------- | ------------------------------------------------------------------------- |
| `pnpm install`      | Ставит зависимости                                                        |
| `pnpm dev`          | Запускает backend (web и worker) с пересборкой и перезапуском при правках |
| `pnpm check`        | Все проверки подряд: типы, линтер, форматирование, тесты, сборка          |
| `pnpm typecheck`    | Проверка типов                                                            |
| `pnpm lint`         | ESLint                                                                    |
| `pnpm format`       | Форматирует код Prettier                                                  |
| `pnpm format:check` | Проверяет форматирование, ничего не меняя                                 |
| `pnpm test`         | Все тесты                                                                 |
| `pnpm build`        | Сборка в `dist/`                                                          |

Перед каждым коммитом `pnpm check` должен проходить.

## Структура

| Папка                | Что в ней                                                                           |
| -------------------- | ----------------------------------------------------------------------------------- |
| `apps/api`           | Backend на NestJS. Один код, два процесса: web (HTTP API) и worker (фоновые задачи) |
| `packages/contracts` | Схемы и типы запросов и ответов API, общие для backend и админки                    |
| `docs`               | Спецификация, исследования, планы                                                   |

## Backend

- `apps/api/src/main.ts` — процесс web: HTTP API на `http://127.0.0.1:3000/api`. Проверка, что он жив: `GET /api/health`.
- `apps/api/src/worker.ts` — процесс worker: порт не открывает.
- `pnpm dev` запускает оба процесса в режиме разработки (`NODE_ENV=development`) и перезапускает тот из них, чей код изменился. Останавливать только Ctrl-C: сигнал одному лишь `pnpm` оставляет дочерние процессы работать.
- Настройки берутся из переменных окружения; при `pnpm dev` они читаются из файла `.env` в корне. Список переменных и значения по умолчанию — в `.env.example`. При неверном значении процесс не стартует и пишет, какая переменная неправильная. Если `NODE_ENV` не задан, процесс работает как в production.
- Журнал — JSON-строки в stdout (при `pnpm dev` — в читаемом виде). О запросе пишется только то, что перечислено в `apps/api/src/logging/logger.ts`: метод, путь без строки запроса, адрес клиента, статус, время и несколько заголовков; об ошибке — класс, сообщение, стек и код. Это действует для полей `req`, `res` и `err`; другие объекты (ответы библиотек, настройки запросов) в журнал не передаются. Секреты и персональные данные нельзя передавать в пути URL и добавлять в сообщения журнала и тексты ошибок.
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/*.int-spec.ts` и поднимают настоящее приложение. Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

- [ ] **Step 4: Проверить dev-режим**

Сохраните сценарий во временный файл и запустите его. Он стартует `pnpm dev` (порт 3412 должен быть свободен), ждёт ответа сервера, дописывает комментарий в исходник web-роли, ждёт, пока перезапущенный процесс стартует, возвращает файл и останавливает всё так же, как Ctrl-C.

```bash
cat > "${TMPDIR:-/tmp}/amin-dev-smoke.sh" <<'EOF'
set -u -m
LOG="${TMPDIR:-/tmp}/amin-dev.log"
web_starts() { grep -c 'Nest application successfully started' "$LOG"; }
wait_for_health() { for _ in $(seq 1 150); do curl -sf http://127.0.0.1:3412/api/health > /dev/null && break; sleep 0.2; done; }
wait_for_web_starts() { for _ in $(seq 1 100); do [ "$(web_starts)" -ge "$1" ] && break; sleep 0.2; done; }
PORT=3412 pnpm dev > "$LOG" 2>&1 &
PGID=$!
wait_for_health
echo "health: $(curl -s http://127.0.0.1:3412/api/health)"
echo "// touched by the dev smoke test" >> apps/api/src/health/health.controller.ts
wait_for_web_starts 2
wait_for_health
echo "starts of the web process: $(web_starts)"
echo "restarts of the worker process: $(grep -c "Restarting 'dist/worker.js'" "$LOG")"
echo "health after the edit: $(curl -s http://127.0.0.1:3412/api/health)"
git checkout -- apps/api/src/health/health.controller.ts
wait_for_web_starts 3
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
health: {"status":"ok"}
starts of the web process: 2
restarts of the worker process: 0
health after the edit: {"status":"ok"}
pnpm dev stopped by Ctrl-C: yes
leftover dev processes: 0
```

Вторая строка о старте web-процесса появляется только после перезапуска, поэтому ответ `health after the edit` даёт уже новый процесс. Worker не перезапускается: правка его кода не коснулась. Последняя строка считает процессы в группе команды `pnpm dev`, а не на всей машине. Между строками может появиться уведомление bash вида `[1]+  Interrupt: 2 PORT=3412 pnpm dev …` — это сообщение об остановленном фоновом задании, не ошибка. Если файла `.env` в корне нет, в журнале `pnpm dev` есть строки `../../.env not found. Continuing without it.` — это нормально.

Run: `git status --short`

Expected: изменены только `.env.example`, `apps/api/package.json`, `apps/api/tsconfig.build.json`, `package.json` и добавлен `README.md`; файл `apps/api/src/health/health.controller.ts` в списке отсутствует.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  137 passed (137)`; `All matched files use Prettier code style!` (Prettier проверяет и `README.md`).

- [ ] **Step 6: Коммит**

```bash
git add .env.example README.md package.json apps/api/package.json apps/api/tsconfig.build.json
git commit -m "chore: add dev workflow, env documentation and project README"
```
