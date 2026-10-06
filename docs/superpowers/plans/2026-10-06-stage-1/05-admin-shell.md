# Этап 1, часть 5. Каркас админки — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Админка на React с русским интерфейсом: вход, обязательная смена выданного пароля, каркас с меню и выходом, переход на вход при истёкшей сессии; в production её отдаёт тот же web-процесс, что и API, — с кешированием по типу файла и политикой безопасности содержимого; в разработке `pnpm dev` поднимает её вместе с API; вход, смена пароля и выход проверяются в настоящем браузере.

**Architecture:** `apps/admin` — одностраничное приложение (Vite 8, React 19, Mantine 9, React Router 8, TanStack Query 5, i18next). Тексты интерфейса — в `src/i18n/ru.ts`. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и превращает любую неудачу — ответ API, чужую страницу ошибки прокси, обрыв связи — в один тип `ApiRequestError` с `code`. Состояние входа — запрос `GET /api/auth/me` в кеше TanStack Query (`null` — не вошёл); любой ответ 401 очищает кеш и отправляет на форму входа. `RequireSession` пускает к страницам только вошедшего менеджера, а менеджера с выданным паролем — только к форме смены пароля. Backend раздаёт собранную `apps/admin/dist` через `@fastify/static`: файлы `assets/` (имена с хешем) — с кешем на год, `index.html` — без кеша, любой другой путь вне `/api`, который не просит файл (`/assets/…` или расширение скрипта, стиля, картинки, шрифта), — `index.html` (маршруты приложения); неизвестный путь под `/api` и отсутствующий файл — 404 в формате API. В разработке Vite (порт 5173) передаёт `/api` на backend с исходным `Host`.

**Tech Stack:** то же, что в частях 1–4, плюс `@fastify/static` 10.1.5 (backend) и в `apps/admin`: react / react-dom 19.3.0, @mantine/core / hooks / notifications 9.7.1, react-router 8.4.0, @tanstack/react-query 5.104.1, i18next 26.4.2, react-i18next 17.0.16, @vitejs/plugin-react 6.1.2, @testing-library/react 16.3.3, @testing-library/user-event 14.6.7, @testing-library/jest-dom 7.0.1, happy-dom 20.14.5, @types/react / react-dom 19.3.0, @playwright/test 1.63.0.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 9 (админка: разделы, роли, русский интерфейс в файлах переводов), 12 (безопасность), 14. Общий план этапа: `docs/superpowers/plans/2026-10-06-stage-1/README.md` — раздел 3 (стек админки), раздел 5 «Часть 5», «Учесть из части 1» (кеширование только `/api`, ошибки раздачи файлов как 4xx, клиент переживает ответ не в формате API, условие `@amin/source` для сборки Vite) и «Учесть из части 3» (dev-прокси с исходным `Host`, cookie без `Secure` только в development, `Retry-After` у 429, `credentials: 'same-origin'`).

**Откуда взят код плана.** Как и в частях 1–4: весь код собран в черновой копии репозитория задача за задачей; после каждой задачи `pnpm check` завершался с кодом 0, «красные» запуски давали именно те сообщения, что указаны в шагах; текст файлов вставлен скриптом. Поведение `@fastify/static` вместе с маршрутами Nest, режим разработки (`pnpm dev`: страница Vite, API через прокси, Ctrl-C) и сценарий в настоящем Chrome проверены на собранном коде. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите.

**Решения части 5** (спецификация их не задаёт; выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Где живёт админка | тот же сайт и тот же процесс, что API: cookie сессии и проверка `Origin` без исключений | `admin-static.ts` |
| Кеш файлов | `assets/*` — `public, max-age=31536000, immutable`; `index.html` — `no-cache`; прочие файлы (`favicon.svg`) — `public, max-age=3600` | `admin-static.ts` |
| Пути без файла | под `/api` (после раскодирования, `//api` тоже) — JSON 404 с `no-store`; под `/assets/` или с расширением файла из списка (`.js`, `.css`, `.png`, `.woff2`…) — JSON 404; любой другой путь, даже с точкой (`/managers/a.b@c.com`), — `index.html` | `admin-static.ts` |
| Скрытые файлы и карты исходников | файлы с точкой в начале имени не раздаются; карты исходников в сборку не попадают (их раздавал бы сервер всем) | `admin-static.ts`, `vite.config.ts` |
| Новая сборка админки | маршруты файлов создаются при старте web: после пересборки web перезапускают (контейнер и так стартует со своей сборкой) | README |
| Каталог сборки | `ADMIN_DIST_DIR`; без неё — `apps/admin/dist`, если собрана, иначе только API; заданная, но пустая — web не стартует | `config.ts`, `create-http-app.ts` |
| Тесты backend | админку раздают только тесты, которые сами дают каталог (`adminDistDir`) — собранная `apps/admin/dist` на результат тестов не влияет | `create-test-app.ts` |
| Тесты админки | happy-dom, Testing Library; `fetch` подменяется таблицей маршрутов (`mockFetch`) | `vitest.config.ts`, `src/test/` |
| Ошибки на странице | только переведённые тексты по `code`; сообщение сервера (английское, для журнала) не показывается | `error-message.ts`, страницы |
| Повторы запросов | ответ 4xx не повторяется; сбой сети и 5xx — до двух повторов (в тестах без задержки) | `createQueryClient` |
| Фоновая проверка сессии не удалась | страница и формы остаются; экран ошибки с «Повторить» — только если менеджер ещё ни разу не загружен | `require-session.tsx` |
| Выход не удался | сеанс считается открытым (иначе он остался бы для следующего за этим компьютером), админка показывает ошибку; 401 при выходе — уже вышел | `useLogout`, `app-layout.tsx` |
| 403 от API | `PASSWORD_CHANGE_REQUIRED` — заново спросить «кто я» (страницы перейдут к смене пароля); `CROSS_SITE_REQUEST` — «откройте админку по её основному адресу» | `session.ts`, `error-message.ts` |
| zod и CSP | `z.config({ jitless: true })` в `zod-setup.ts`, который `main.tsx` импортирует первым: zod проверяет `new Function` при создании первой схемы (это происходит уже при загрузке `@amin/contracts`), и без настройки браузер сообщает о нарушении CSP при каждой загрузке | `zod-setup.ts`, `main.tsx` |
| Выход | после выхода форма входа открывается без «вернуться на страницу»: следующий вошедший начинает с главной | `useLogout` |
| Меню | «Главная» и «Сменить пароль»; разделы появятся с частями, которые их делают | `app-layout.tsx` |
| Проверка в браузере | Playwright в установленном Google Chrome (`channel: 'chrome'`), ничего не скачивает; в `pnpm check` не входит (нужен запущенный сервер) | `playwright.config.ts`, `pnpm e2e` |

**Сколько тестов проходит после каждой задачи** (строка `Tests` в выводе `pnpm test`):

| После задачи | Tests | Test Files |
| --- | --- | --- |
| 1 | 357 passed | 34 passed |
| 2 | 358 passed | 35 passed |
| 3 | 371 passed | 37 passed |
| 4 | 392 passed | 37 passed |
| 5 | 392 passed | 37 passed |

**Часть готова, когда** все пять задач закоммичены, `pnpm check` из корня завершается с кодом 0, а сценарий шага 4 задачи 5 на собранном коде и свежей базе проходит: web отдаёт админку (`admin panel served from …`), страница `/managers` — HTML, неизвестный путь под `/api` — JSON 404, а Playwright в Chrome проходит вход, обязательную смену пароля, перезагрузку с сохранением сессии, выход и повторный вход.

## Global Constraints

Правила частей 1–4 (разделы Global Constraints их планов) действуют полностью. К ним добавляются:

1. **Админка — тот же сайт, что и API.** Клиент ходит только на относительный `/api…` с `credentials: 'same-origin'`; никаких адресов API в коде и переменных сборки. В разработке Vite передаёт `/api` на `http://127.0.0.1:3000` с `changeOrigin: false` (исходный `Host` нужен проверке `Origin`).
2. **Все запросы к API — только через `apiRequest`** (`src/api/client.ts`): он проверяет успешный ответ zod-схемой из `@amin/contracts` и любую неудачу превращает в `ApiRequestError` (`status`, `code`, `retryAfterSeconds`); ответ не в формате API — `UNEXPECTED_RESPONSE`, отсутствие ответа — `NETWORK_ERROR` (`status: 0`).
3. **Состояние входа — только кеш TanStack Query** под ключом `CURRENT_MANAGER_KEY` (`null` — не вошёл). Пароли, токены и данные менеджера не пишутся в `localStorage`/`sessionStorage`; сессия — только HttpOnly cookie.
4. **Тексты интерфейса — только из `src/i18n/ru.ts`** через `t(…)`; в компонентах нет русских строк. Сообщение сервера на странице не показывается.
5. **Типы и схемы запросов — из `@amin/contracts`**; Vite и Vitest читают пакет из исходников (условие `@amin/source` в `resolve.conditions`), отдельная сборка контрактов перед админкой не нужна.
6. **Раздача админки** не меняет API: `/api` по-прежнему `no-store` и JSON-ошибки; заголовок `cache-control` файлов админки задаёт только `admin-static.ts`; политика безопасности содержимого — общая из helmet (части 1), `script-src 'self'`.
7. **Тесты backend не зависят от собранной админки:** `createTestApp` раздаёт её только при явном `adminDistDir`.
8. **Новые зависимости** — только перечисленные в Tech Stack, точные версии. `@mantine/notifications` входит в зависимости админки для частей 6+ (сообщения о выполненных действиях).
9. **ESLint** проверяет и `.tsx`; результаты Playwright (`test-results/`, `playwright-report/`) не попадают в Git, Prettier и ESLint.

## Review Focus

1. **Сессия кончилась, пока админка открыта** (истекла, отозвана сменой пароля в другом месте, менеджер отключён). Любой ответ 401 очищает кеш, и страница переходит на форму входа; после входа менеджер возвращается на страницу, с которой его отправили. Тесты: Task 4, `pages.spec.tsx` (`returns to the sign-in form when the session ends, and back to the same page after it`, `sends a visitor without a session…`); Task 3, `session.spec.ts`.
2. **Ответ не от API** (страница ошибки прокси 502, обрыв связи). Клиент не падает: на форме — общее сообщение, при недоступном сервере — сообщение о связи и кнопка «Повторить». Тесты: Task 3, `client.spec.ts`; Task 4 (`survives an answer that is not from the API`, `offers to retry when the server cannot be reached at all`).
3. **Перезагрузка страницы и ссылка на внутренний адрес** (`/managers`) отдают админку, а неизвестный путь под `/api` и отсутствующий файл — JSON 404, не HTML. Тесты: Task 1, `admin-static.int-spec.ts`; Task 5, сценарий в браузере.
4. **Обязательная смена пароля** не обходится переходом по адресу: любая страница ведёт на форму смены, после смены открывается главная; с формы можно выйти, не меняя пароль. Тесты: Task 4 (`must be replaced before anything else…`, `lets the manager sign out instead…`); Task 5, сценарий в браузере.
5. **Ошибка запроса показана по-русски и по делу:** неверные данные, блокировка с временем ожидания из `Retry-After`, неверный текущий пароль. Тесты: Task 4.
6. **Кеширование:** новая версия админки видна без очистки кеша (`index.html` — `no-cache`), файлы `assets/` кешируются навсегда, ответы под `/api` — `no-store`, в том числе 404 неизвестного пути. Тест: Task 1.
7. **Сбой не выглядит успехом, выход — настоящий:** после выхода следующий вошедший начинает с главной (`starts whoever signs in after a sign-out at home…`); неудачный выход оставляет менеджера в админке с сообщением; неудачная фоновая проверка сессии не сбрасывает открытую страницу. Тесты: Task 4 (`stays signed in and says so…`, `keeps the page when a background check…`).
8. **Ничего лишнего с сервера:** скрытые файлы и пути с `..` не отдают ничего, кроме `index.html` или 404; карт исходников нет. Тест: Task 1.

---

### Task 1: Backend раздаёт собранную админку


`@fastify/static`, модуль раздачи с кешированием по типу файла и переходом на `index.html` для маршрутов приложения, переменная `ADMIN_DIST_DIR`.

**Files:**
- Modify: `apps/api/package.json` (весь файл: зависимость `@fastify/static`)
- Generated: `pnpm-lock.yaml`
- Create: `apps/api/src/http/admin-static.ts`
- Modify: `apps/api/src/http/create-http-app.ts` (весь файл: `HttpAppOptions.adminDistDir`, регистрация раздачи, выбор каталога в `createHttpApp`)
- Modify: `apps/api/src/config/config.ts` (весь файл: `ADMIN_DIST_DIR`)
- Modify: `apps/api/src/config/config.spec.ts` (весь файл)
- Modify: `apps/api/test/support/create-test-app.ts` (весь файл: `adminDistDir`)
- Test: `apps/api/test/admin-static.int-spec.ts`
- Test: `apps/api/src/http/create-http-app.spec.ts`
- Modify: `.env.example` (весь файл: `ADMIN_DIST_DIR`)

**Interfaces:**
- Consumes (части 1–4): `configureHttpApp`, `createHttpApp`, `API_PREFIX`, helmet и cookie в `configureHttpApp`, `createTestApp`, `loadConfig`, `ApiErrorSchema`.
- Produces:
  - `admin-static.ts`: `DEFAULT_ADMIN_DIST_DIR` (`apps/admin/dist`, найден из `src/http` и `dist/http` одинаково); `ASSET_CACHE_CONTROL`, `INDEX_CACHE_CONTROL`, `PUBLIC_FILE_CACHE_CONTROL`; `hasAdminBundle(dir) → boolean` (есть `index.html`); `registerAdminPanel(app, dir, apiPath)` — `@fastify/static` (`wildcard: false` — маршрут на каждый файл сборки, `index: false`, `dotfiles: 'ignore'`, `cacheControl: false`, `setHeaders(reply, path)` ставит кеш по типу файла) и маршрут `GET /*`: путь (раскодированный, с одним `/` подряд) под `apiPath` → `no-store` и `reply.callNotFound()` (JSON 404 части 1); с расширением из `FILE_EXTENSIONS` → `reply.callNotFound()`; иначе `reply.sendFile('index.html')`;
  - `create-http-app.ts`: `HttpAppOptions.adminDistDir?: string` — при заданном `configureHttpApp` регистрирует раздачу после helmet и cookie; `createHttpApp` берёт `config.ADMIN_DIST_DIR ?? DEFAULT_ADMIN_DIST_DIR`, раздаёт его, если там есть `index.html`, бросает ошибку до создания приложения, если каталог задан явно и пуст, и пишет строку `admin panel served from <dir>` или `admin panel not built: API only`;
  - `config.ts`: `ADMIN_DIST_DIR: z.string().min(1).optional()`;
  - `create-test-app.ts`: `TestAppOptions.adminDistDir?` — передаётся в `configureHttpApp`.

- [ ] **Step 1: Зависимость**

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
    "@fastify/static": "10.1.5",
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

Expected: код выхода 0; в `pnpm-lock.yaml` появился `@fastify/static@10.1.5`; известное `WARN 2 deprecated subdependencies` (от drizzle-kit) — не ошибка.

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/test/admin-static.int-spec.ts`:

```ts
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ApiErrorSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ASSET_CACHE_CONTROL,
  INDEX_CACHE_CONTROL,
  PUBLIC_FILE_CACHE_CONTROL,
} from '../src/http/admin-static.js';
import { createTestApp } from './support/create-test-app.js';

const INDEX_HTML = '<!doctype html><html><body><div id="root"></div></body></html>';
const SCRIPT = 'console.log("admin");'.repeat(10);
const SECRET = 'SUPPLIER_1_API_TOKEN=must-never-be-served';

describe('admin panel served by the web role', () => {
  let app: NestFastifyApplication;
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'amin-admin-dist-'));
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'index.html'), INDEX_HTML);
    await writeFile(join(dir, 'assets', 'index-Bx3k9f2a.js'), SCRIPT);
    await writeFile(join(dir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    // Something that must never leave the server, even if it ends up next to the bundle.
    await writeFile(join(dir, '.env'), SECRET);
    app = await createTestApp({ adminDistDir: dir });
  });

  afterAll(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('serves the page at the root, never cached without asking, with a content security policy', async () => {
    const res = await app.inject({ method: 'GET', url: '/' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toBe(INDEX_HTML);
    expect(res.headers['cache-control']).toBe(INDEX_CACHE_CONTROL);
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it.each(['/managers', '/login', '/settings/history?page=2', '/managers/a.b@c.com'])(
    'serves the page for a client-side route (%s), so a reload or a shared link works',
    async (url) => {
      const res = await app.inject({ method: 'GET', url });

      expect(res.statusCode).toBe(200);
      expect(res.body).toBe(INDEX_HTML);
      expect(res.headers['cache-control']).toBe(INDEX_CACHE_CONTROL);
    },
  );

  it('serves a bundled file with a cache for good: its name changes with its content', async () => {
    const res = await app.inject({ method: 'GET', url: '/assets/index-Bx3k9f2a.js' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('javascript');
    expect(res.body).toBe(SCRIPT);
    expect(res.headers['cache-control']).toBe(ASSET_CACHE_CONTROL);
  });

  it('serves a public file with a short cache', async () => {
    const res = await app.inject({ method: 'GET', url: '/favicon.svg' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe(PUBLIC_FILE_CACHE_CONTROL);
  });

  it.each([
    '/assets/missing.js',
    '/assets/font.woff2',
    '/assets/anything',
    '/robots.txt',
    '/logo.avif',
  ])('answers a missing file (%s) with a JSON 404, never with the page', async (url) => {
    const res = await app.inject({ method: 'GET', url });

    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/json');
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({ code: 'NOT_FOUND' });
  });

  it.each(['/api/unknown', '/api', '/%61pi/unknown', '//api/x'])(
    'answers an unknown API path (%s) with a JSON 404 that is not cached',
    async (url) => {
      const res = await app.inject({ method: 'GET', url });

      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toContain('application/json');
      expect(ApiErrorSchema.parse(res.json())).toMatchObject({ code: 'NOT_FOUND' });
      expect(res.headers['cache-control']).toBe('no-store');
    },
  );

  it('keeps the API as it was: JSON, never cached', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('answers HEAD for the page', async () => {
    const res = await app.inject({ method: 'HEAD', url: '/managers' });

    expect(res.statusCode).toBe(200);
  });

  it('passes a range it cannot satisfy on to the client as 416, not as a server error', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/assets/index-Bx3k9f2a.js',
      headers: { range: 'bytes=100000-200000' },
    });

    expect(res.statusCode).toBe(416);
  });

  it('passes a failed precondition on to the client as 412, not as a server error', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/assets/index-Bx3k9f2a.js',
      headers: { 'if-match': '"not-the-current-etag"' },
    });

    expect(res.statusCode).toBe(412);
  });

  it.each([
    '/.env',
    '/assets/../.env',
    '/%2e%2e/%2e%2e/etc/passwd',
    '/assets/..%2f..%2findex.html',
  ])('never serves a file outside the bundle or a hidden one (%s)', async (url) => {
    const res = await app.inject({ method: 'GET', url });

    expect([200, 404]).toContain(res.statusCode);
    expect(res.body).not.toContain('root:');
    expect(res.body).not.toContain('must-never-be-served');
    if (res.statusCode === 200) expect(res.body).toBe(INDEX_HTML);
  });
});
```

Тест сам создаёт временный каталог с `index.html`, файлом в `assets/`, `favicon.svg` и подложенным `.env` — собранная админка для него не нужна.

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

Создайте `apps/api/src/http/create-http-app.spec.ts`:

```ts
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import { createHttpApp } from './create-http-app.js';

describe('createHttpApp', () => {
  let emptyDir: string;

  beforeAll(async () => {
    emptyDir = await mkdtemp(join(tmpdir(), 'amin-no-admin-'));
  });

  afterAll(async () => {
    await rm(emptyDir, { recursive: true, force: true });
  });

  it('refuses to start when ADMIN_DIST_DIR names a directory without a built panel', async () => {
    const config = loadConfig({
      DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
      LOG_LEVEL: 'silent',
      ADMIN_DIST_DIR: emptyDir,
    });

    await expect(createHttpApp(config)).rejects.toThrow(
      `ADMIN_DIST_DIR has no index.html: ${emptyDir}`,
    );
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `admin-static.int-spec.ts` не загружается (`Cannot find module '../src/http/admin-static.js'`); в `config.spec.ts` падает `takes the admin bundle directory when set and rejects an empty one` (`AssertionError: expected { NODE_ENV: 'production', …(6) } to match object { ADMIN_DIST_DIR: '/srv/admin' }`); в `create-http-app.spec.ts` падает `refuses to start when ADMIN_DIST_DIR names a directory without a built panel` (без `ADMIN_DIST_DIR` в настройках приложение начинает создаваться и падает на `TypeError: Cannot read properties of undefined (reading 'family')`). Строки `Test Files  3 failed | 31 passed (34)` и `Tests  2 failed | 331 passed (333)`.

- [ ] **Step 4: Написать реализацию**

Создайте `apps/api/src/http/admin-static.ts`:

```ts
import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/** The built admin panel, `apps/admin/dist`, found from `src/http` and `dist/http` alike. */
export const DEFAULT_ADMIN_DIST_DIR = path.resolve(import.meta.dirname, '../../../admin/dist');

/** Vite names every bundled file after its content: a changed file is a new URL, cache it for good. */
export const ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/** index.html names the current bundle: the browser must ask every time whether it changed. */
export const INDEX_CACHE_CONTROL = 'no-cache';
/** Files copied as they are (favicon): no hash in the name, a short cache. */
export const PUBLIC_FILE_CACHE_CONTROL = 'public, max-age=3600';

/**
 * Endings of the files a browser asks for on its own (scripts, styles, images, fonts). A missing
 * one, or anything missing under `/assets/`, is a 404; any other path is a page of the app, even
 * with a dot in it (`/managers/a.b@c.com`).
 */
const FILE_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.css',
  '.map',
  '.json',
  '.txt',
  '.xml',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.avif',
  '.webmanifest',
]);

/** True when the directory holds a built admin panel. */
export function hasAdminBundle(dir: string): boolean {
  return existsSync(path.join(dir, 'index.html'));
}

function cacheControlFor(relativePath: string): string {
  if (relativePath === 'index.html') return INDEX_CACHE_CONTROL;
  if (relativePath.startsWith(`assets${path.sep}`)) return ASSET_CACHE_CONTROL;
  return PUBLIC_FILE_CACHE_CONTROL;
}

/** The path as the router sees it: decoded, without the query, with repeated slashes merged. */
function routedPath(url: string): string {
  const raw = url.split('?', 1)[0] ?? '/';
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // A malformed escape never reaches a handler (part 1 answers it first); keep the raw path.
  }
  return decoded.replace(/\/{2,}/g, '/');
}

/**
 * Serves the admin panel from the same origin as the API, so the session cookie and the
 * same-origin check need no exceptions.
 *
 * Every file of the bundle gets its own route, registered at start: after rebuilding the panel,
 * restart the web process (a container always starts with its own bundle). Any other GET outside
 * `/api` that does not ask for a file is a page of the single-page app and gets index.html, so a
 * reload or a shared link to `/managers` works. `/api/...` and missing files never fall back to
 * the page: they are a 404 in the API's JSON error shape, and under `/api` still `no-store`.
 */
export async function registerAdminPanel(
  app: NestFastifyApplication,
  dir: string,
  apiPath: string,
): Promise<void> {
  await app.register(fastifyStatic, {
    root: dir,
    prefix: '/',
    wildcard: false,
    index: false,
    // Never a file whose name starts with a dot (a stray `.env` next to the bundle).
    dotfiles: 'ignore',
    // Cache headers are set below per file; the plugin's own max-age would only get in the way.
    cacheControl: false,
    // @fastify/static 10 hands over the Fastify reply, not the raw response.
    setHeaders: (reply, filePath) => {
      reply.header('cache-control', cacheControlFor(path.relative(dir, filePath)));
    },
  });
  app
    .getHttpAdapter()
    .getInstance()
    .get('/*', (request, reply) => {
      const pathname = routedPath(request.url);
      if (`${pathname}/`.startsWith(apiPath)) {
        // The matched route is `/*`, so the API's no-store hook cannot recognise this request.
        reply.header('cache-control', 'no-store');
        return reply.callNotFound();
      }
      if (
        pathname.startsWith('/assets/') ||
        FILE_EXTENSIONS.has(path.extname(pathname).toLowerCase())
      ) {
        return reply.callNotFound();
      }
      return reply.sendFile('index.html');
    });
}
```

`@fastify/static` 10 передаёт в `setHeaders` объект ответа Fastify, а не сырой ответ Node.js. Маршрут `GET /*` уступает маршрутам Nest и маршрутам файлов сборки: роутер выбирает самый точный путь.

Замените содержимое `apps/api/src/http/create-http-app.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import fastifyCookie from '@fastify/cookie';
import fastifyHelmet from '@fastify/helmet';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { Logger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { WebModule } from '../web.module.js';
import { DEFAULT_ADMIN_DIST_DIR, hasAdminBundle, registerAdminPanel } from './admin-static.js';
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
export const TRUSTED_PROXIES = Object.freeze(['loopback', 'uniquelocal'] as const);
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
    // Fastify's type wants a mutable array; it gets a copy of the frozen list.
    trustProxy: [...TRUSTED_PROXIES],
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
    // Fastify rejects a URL it cannot decode (or one with an over-long parameter) before
    // routing: no hook and no exception filter sees such a request. Answer it in the same
    // shape as every other error.
    frameworkErrors: (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
      const body = toApiError(error, request.id);
      // Fastify's own messages repeat the URL or a part of it; say less. A 5xx already has
      // the generic message.
      if (body.statusCode < 500) body.message = 'Malformed URL';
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
  /** A built admin panel to serve next to the API; omitted, only the API is served. */
  adminDistDir?: string;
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
  // Parses the Cookie header into `request.cookies`; the session cookie is not signed: its
  // value is a random token that means nothing outside the sessions table.
  await app.register(fastifyCookie);
  if (options.adminDistDir !== undefined) {
    await registerAdminPanel(app, options.adminDistDir, API_PATH);
  }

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
  const adminDistDir = config.ADMIN_DIST_DIR ?? DEFAULT_ADMIN_DIST_DIR;
  const serveAdmin = hasAdminBundle(adminDistDir);
  // A deployment that names the directory must have the bundle there; in development the admin
  // panel runs on Vite's own server and the API alone is enough.
  if (!serveAdmin && config.ADMIN_DIST_DIR !== undefined) {
    throw new Error(`ADMIN_DIST_DIR has no index.html: ${config.ADMIN_DIST_DIR}`);
  }
  const app = await NestFactory.create<NestFastifyApplication>(
    WebModule.forRoot(config),
    createFastifyAdapter(),
    { bufferLogs: true },
  );
  await configureHttpApp(app, serveAdmin ? { adminDistDir } : {});
  app
    .get(Logger)
    .log(
      serveAdmin ? `admin panel served from ${adminDistDir}` : 'admin panel not built: API only',
    );
  return app;
}
```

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
  await configureHttpApp(app, {
    shutdownGraceMs: options.shutdownGraceMs,
    adminDistDir: options.adminDistDir,
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
```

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
# Directory of the built admin panel. Unset: apps/admin/dist when it has been built, the API only
# when it has not. Set: the web process refuses to start if index.html is not there
# ADMIN_DIST_DIR=/app/apps/admin/dist
# Most database connections one process keeps open (1 to 100)
# DATABASE_POOL_MAX=10
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  34 passed (34)` и `Tests  357 passed (357)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  357 passed (357)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/src apps/api/test .env.example
git commit -m "feat(api): serve the built admin panel next to the API, with caching per file type"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Приложение админки: Vite, React, Mantine, переводы


Пакет `@amin/admin`: настройки TypeScript, Vite и Vitest, тема, переводы на русский и первая страница; ESLint начинает проверять `.tsx`.

**Files:**
- Create: `apps/admin/package.json`
- Generated: `pnpm-lock.yaml`
- Create: `apps/admin/tsconfig.json`
- Create: `apps/admin/vite.config.ts`
- Create: `apps/admin/vitest.config.ts`
- Create: `apps/admin/index.html`
- Create: `apps/admin/public/favicon.svg`
- Create: `apps/admin/src/test/setup.ts`
- Create: `apps/admin/src/i18n/ru.ts`
- Create: `apps/admin/src/i18n/i18n.ts`
- Create: `apps/admin/src/theme.ts`
- Create: `apps/admin/src/app.tsx`
- Create: `apps/admin/src/zod-setup.ts`
- Create: `apps/admin/src/main.tsx`
- Test: `apps/admin/src/app.spec.tsx`
- Modify: `eslint.config.js` (весь файл: `.tsx`)

**Interfaces:**
- Consumes: `tsconfig.base.json` (условие `@amin/source`), каталог версий (`typescript`, `vite`, `vitest`, `zod`), корневой `vitest.config.ts` (подхватывает `apps/*/vitest.config.ts`).
- Produces:
  - пакет `@amin/admin` со скриптами `dev` (`vite`), `build` (`vite build`), `preview`, `typecheck`; корневые `pnpm build`, `pnpm typecheck`, `pnpm test` начинают включать его;
  - `vite.config.ts`: `resolve.conditions: ['@amin/source', ...defaultClientConditions]`; сервер разработки `127.0.0.1:5173` с прокси `/api` → `http://127.0.0.1:3000`, `changeOrigin: false`; сборка в `dist/` (`assets/` с хешем в имени, без карт исходников, порог предупреждения о размере 1024 КБ);
  - `zod-setup.ts`: `z.config({ jitless: true })`; `main.tsx` импортирует его первым, до любого модуля со схемами;
  - `vitest.config.ts`: проект `admin`, `src/**/*.spec.{ts,tsx}`, окружение happy-dom, `src/test/setup.ts` (матчеры jest-dom, `cleanup` после каждого теста);
  - `src/i18n/ru.ts`: `ru` (тексты), `type Messages`; `src/i18n/i18n.ts`: `createI18n()` — экземпляр i18next с русским, синхронная инициализация, типизированные ключи;
  - `src/theme.ts`: `theme`; `src/app.tsx`: `App({ i18n })` — провайдеры i18next и Mantine, заголовок `app.name`.

- [ ] **Step 1: Пакет и его настройки**

Создайте `apps/admin/package.json`:

```json
{
  "name": "@amin/admin",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@amin/contracts": "workspace:*",
    "@mantine/core": "9.7.1",
    "@mantine/hooks": "9.7.1",
    "@mantine/notifications": "9.7.1",
    "@tanstack/react-query": "5.104.1",
    "i18next": "26.4.2",
    "react": "19.3.0",
    "react-dom": "19.3.0",
    "react-i18next": "17.0.16",
    "react-router": "8.4.0",
    "zod": "catalog:"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "7.0.1",
    "@testing-library/react": "16.3.3",
    "@testing-library/user-event": "14.6.7",
    "@types/react": "19.3.0",
    "@types/react-dom": "19.3.0",
    "@vitejs/plugin-react": "6.1.2",
    "happy-dom": "20.14.5",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Run: `pnpm install`

Expected: код выхода 0; предупреждений `Ignored build scripts` нет.

Создайте `apps/admin/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["es2025", "dom", "dom.iterable"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "types": ["vite/client"],
    "noEmit": true
  },
  "include": ["src", "vite.config.ts", "vitest.config.ts"]
}
```

Создайте `apps/admin/vite.config.ts`:

```ts
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig } from 'vite';

/** Where `pnpm dev` runs the API (apps/api, PORT=3000). */
const API_ORIGIN = 'http://127.0.0.1:3000';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // @amin/contracts is read from its TypeScript source: no build of it is needed first.
    conditions: ['@amin/source', ...defaultClientConditions],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      // The panel and the API look like one site to the browser, as they do in production: the
      // session cookie and the same-origin check need nothing extra. `changeOrigin: false` keeps
      // the browser's Host, which the API compares with Origin.
      '/api': { target: API_ORIGIN, changeOrigin: false },
    },
  },
  build: {
    // Hashed bundles go to dist/assets: the API caches that folder for good.
    assetsDir: 'assets',
    // No source maps in the bundle: the API would serve them to anyone, with the full source and
    // its comments. Turn on locally (`--sourcemap`) when debugging a build.
    sourcemap: false,
    // One bundle for the whole panel: Mantine and React make it ~560 kB (~180 kB gzipped), loaded
    // once and cached for good. Splitting comes with the first heavy page.
    chunkSizeWarningLimit: 1024,
  },
});
```

Создайте `apps/admin/vitest.config.ts`:

```ts
import react from '@vitejs/plugin-react';
import { defaultClientConditions } from 'vite';
import { defineProject } from 'vitest/config';

export default defineProject({
  plugins: [react()],
  resolve: { conditions: ['@amin/source', ...defaultClientConditions] },
  test: {
    name: 'admin',
    include: ['src/**/*.spec.{ts,tsx}'],
    environment: 'happy-dom',
    setupFiles: ['src/test/setup.ts'],
  },
});
```

Замените содержимое `eslint.config.js` целиком на:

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
    files: ['**/*.{ts,tsx,mts,cts,js,mjs,cjs}'],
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

- [ ] **Step 2: Написать падающий тест**

Создайте `apps/admin/src/test/setup.ts`:

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
```

Создайте `apps/admin/src/app.spec.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './app.js';
import { createI18n } from './i18n/i18n.js';

describe('App', () => {
  it('renders the panel in Russian', () => {
    render(<App i18n={createI18n()} />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Amin');
  });
});
```

- [ ] **Step 3: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. `app.spec.tsx` не загружается: `Failed to resolve import "./app.js" from "apps/admin/src/app.spec.tsx". Does the file exist?` (или то же про `"./i18n/i18n.js"` — называется тот отсутствующий файл, который Vite не нашёл первым). Строки `Test Files  1 failed | 34 passed (35)` и `Tests  357 passed (357)`.

- [ ] **Step 4: Написать приложение**

Создайте `apps/admin/index.html`:

```html
<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <title>Amin</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Создайте `apps/admin/public/favicon.svg`:

```text
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#228be6"/><text x="16" y="22" font-size="18" text-anchor="middle" fill="#fff" font-family="sans-serif">A</text></svg>
```

Создайте `apps/admin/src/i18n/ru.ts`:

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
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
/** The shape every language file must have. */
export type Messages = Widen<typeof ru>;
```

Создайте `apps/admin/src/i18n/i18n.ts`:

```ts
import i18next, { type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ru } from './ru.js';

export const DEFAULT_LANGUAGE = 'ru';

/** A ready i18next instance with the bundled languages; no network request, no detection. */
export function createI18n(): i18n {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    resources: { ru: { translation: ru } },
    // React escapes on its own; i18next escaping would double it.
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return instance;
}

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof ru };
  }
}
```

Создайте `apps/admin/src/theme.ts`:

```ts
import { createTheme } from '@mantine/core';

export const theme = createTheme({
  primaryColor: 'blue',
  defaultRadius: 'md',
});
```

Создайте `apps/admin/src/app.tsx`:

```tsx
import '@mantine/core/styles.css';
import { MantineProvider, Title } from '@mantine/core';
import type { i18n } from 'i18next';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { theme } from './theme.js';

function Home() {
  const { t } = useTranslation();
  return <Title order={1}>{t('app.name')}</Title>;
}

export interface AppProps {
  i18n: i18n;
}

/** The whole admin panel: providers around the pages. */
export function App({ i18n }: AppProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <MantineProvider theme={theme}>
        <Home />
      </MantineProvider>
    </I18nextProvider>
  );
}
```

Создайте `apps/admin/src/zod-setup.ts`:

```ts
import * as z from 'zod';

// zod checks whether it may generate code with new Function() as soon as the first object schema is
// built, which happens while @amin/contracts loads. The page's CSP (script-src 'self') forbids
// that, and the browser reports a violation on every load. This module is imported first in
// main.tsx, so the setting is in place before any schema exists. Validation works the same.
z.config({ jitless: true });
```

Создайте `apps/admin/src/main.tsx`:

```tsx
// Must stay the first import: see the module.
import './zod-setup.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.js';
import { createI18n } from './i18n/i18n.js';

const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root element');

createRoot(root).render(
  <StrictMode>
    <App i18n={createI18n()} />
  </StrictMode>,
);
```

- [ ] **Step 5: Убедиться, что тесты проходят и админка собирается**

Run: `pnpm test`

Expected: PASS. `Test Files  35 passed (35)` и `Tests  358 passed (358)`.

Run: `pnpm --filter @amin/admin build`

Expected: код выхода 0; в выводе `dist/index.html`, `dist/assets/index-<хеш>.css` и `dist/assets/index-<хеш>.js` и `✓ built in …`; файлов `.map` нет. Начиная с задачи 4 JS-файл около 560 КБ — предупреждения о размере нет (`chunkSizeWarningLimit`).

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  358 passed (358)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/admin pnpm-lock.yaml eslint.config.js
git commit -m "feat(admin): add the admin panel app with Mantine and Russian translations"
```

Run: `git status --short`

Expected: пустой вывод (`apps/admin/dist/` и `node_modules/` не попадают в Git).

### Task 3: Клиент API и состояние входа


`apiRequest` с одним типом ошибки, вызовы входа, выхода, смены пароля и «кто я», клиент TanStack Query, который по любому 401 переводит админку в состояние «не вошёл».

**Files:**
- Create: `apps/admin/src/api/client.ts`
- Test: `apps/admin/src/api/client.spec.ts`
- Create: `apps/admin/src/api/auth.ts`
- Create: `apps/admin/src/auth/session.ts`
- Test: `apps/admin/src/auth/session.spec.ts`
- Create: `apps/admin/src/test/fetch-mock.ts`

**Interfaces:**
- Consumes (Task 2): пакет и тестовое окружение; (`@amin/contracts`): `ApiErrorSchema`, `CurrentManagerSchema`, `LoginResponseSchema`, типы `LoginRequest`, `ChangePasswordRequest`, `CurrentManager`.
- Produces:
  - `client.ts`: `UNEXPECTED_RESPONSE`, `NETWORK_ERROR`; класс `ApiRequestError` (`status`, `code`, `message`, `body?`, `retryAfterSeconds?`); `apiRequest(path, { method?, body?, schema?, signal? })` — `fetch('/api' + path)` с `credentials: 'same-origin'`, JSON-тело с `content-type`, проверка успешного ответа схемой (без схемы — `undefined`, для 204); `isApiRequestError(error, code?)`;
  - `auth.ts`: `login(body)`, `logout()`, `changePassword(body)`, `fetchCurrentManager(signal?) → CurrentManager | null` (401 → `null`);
  - `session.ts`: `CURRENT_MANAGER_KEY = ['auth', 'me']`; `createQueryClient({ retryDelay? })` — `QueryCache`/`MutationCache` с `onError`: 401 → удалить все запросы, кроме «кто я», и записать в него `null`; 403 `PASSWORD_CHANGE_REQUIRED` → пометить «кто я» устаревшим; ответ «кто я» = `null` → удалить все остальные запросы; повтор запроса — не для 4xx, не больше двух; мутации не повторяются; хуки `useCurrentManager()` (`staleTime` 60 с), `useLogin()` (отменяет идущий запрос «кто я» и записывает менеджера), `useLogout()` («не вошёл» только после успеха или 401; после успеха — на `/login` без `state.from`), `useChangePassword()` (обновляет «кто я»);
  - `src/test/fetch-mock.ts`: `mockFetch() → { on(method, path, handler), calls() }` — подменяет `fetch`; путь без обработчика отвечает 404 в формате API; ответ может быть JSON, текстом (`text`) и с заголовками.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/test/fetch-mock.ts`:

```ts
import { vi } from 'vitest';

export interface MockResponse {
  status: number;
  body?: unknown;
  /** Raw text instead of JSON, e.g. a proxy's HTML error page. */
  text?: string;
  headers?: Record<string, string>;
}

type Handler = MockResponse | ((init: RequestInit) => MockResponse);

export interface FetchMock {
  /** Answers `METHOD /api/path`; later calls for the same route replace earlier ones. */
  on: (method: string, path: string, handler: Handler) => void;
  /** Every request made so far, as `METHOD /api/path`, with its parsed JSON body. */
  calls: () => { route: string; body: unknown; init: RequestInit }[];
}

/** Replaces `fetch` for one test file: unknown routes answer 404 in the API's error shape. */
export function mockFetch(): FetchMock {
  const routes = new Map<string, Handler>();
  const calls: { route: string; body: unknown; init: RequestInit }[] = [];
  const fetchMock = vi.fn((input: string | URL | Request, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const route = `${init.method ?? 'GET'} ${new URL(url, 'http://localhost').pathname}`;
    calls.push({
      route,
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      init,
    });
    const handler = routes.get(route);
    const reply =
      handler === undefined
        ? {
            status: 404,
            body: { statusCode: 404, code: 'NOT_FOUND', message: `No mock for ${route}` },
          }
        : typeof handler === 'function'
          ? handler(init)
          : handler;
    const body = reply.text ?? (reply.body === undefined ? null : JSON.stringify(reply.body));
    return Promise.resolve(
      new Response(reply.status === 204 ? null : body, {
        status: reply.status,
        headers: {
          ...(reply.text === undefined ? { 'content-type': 'application/json' } : {}),
          ...reply.headers,
        },
      }),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    on: (method, path, handler) => {
      routes.set(`${method} /api${path}`, handler);
    },
    calls: () => calls,
  };
}
```

Создайте `apps/admin/src/api/client.spec.ts`:

```ts
import { CurrentManagerSchema } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { apiRequest, ApiRequestError, NETWORK_ERROR, UNEXPECTED_RESPONSE } from './client.js';

const MANAGER = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  email: 'ana@example.com',
  name: 'Ana',
  role: 'admin',
  mustChangePassword: false,
} as const;

async function rejection(promise: Promise<unknown>): Promise<ApiRequestError> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ApiRequestError);
  return error as ApiRequestError;
}

describe('apiRequest', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the checked body of a successful response', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, extra: 1 } });

    await expect(apiRequest('/auth/me', { schema: CurrentManagerSchema })).resolves.toEqual(
      MANAGER,
    );
  });

  it('sends the session cookie of this site and a JSON body', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/login', { status: 200, body: { manager: MANAGER } });

    await apiRequest('/auth/login', { method: 'POST', body: { email: 'a@b.co', password: 'x' } });

    const [call] = api.calls();
    expect(call?.route).toBe('POST /api/auth/login');
    expect(call?.body).toEqual({ email: 'a@b.co', password: 'x' });
    expect(call?.init.credentials).toBe('same-origin');
    expect(call?.init.headers).toEqual({ 'content-type': 'application/json' });
  });

  it('resolves to undefined for a response without a body (204)', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/logout', { status: 204 });

    await expect(apiRequest('/auth/logout', { method: 'POST' })).resolves.toBeUndefined();
  });

  it('turns an error in the API shape into ApiRequestError with its code and message', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/login', {
      status: 401,
      body: { statusCode: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
    });

    const error = await rejection(apiRequest('/auth/login', { method: 'POST', body: {} }));

    expect(error).toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password',
    });
  });

  it('reads Retry-After of a 429', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/login', {
      status: 429,
      body: { statusCode: 429, code: 'TOO_MANY_ATTEMPTS', message: 'Too many' },
      headers: { 'retry-after': '900' },
    });

    const error = await rejection(apiRequest('/auth/login', { method: 'POST', body: {} }));

    expect(error).toMatchObject({ code: 'TOO_MANY_ATTEMPTS', retryAfterSeconds: 900 });
  });

  it('survives an error page that is not in the API shape (a proxy answering 502)', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 502, text: '<html><body>Bad Gateway</body></html>' });

    const error = await rejection(apiRequest('/auth/me', { schema: CurrentManagerSchema }));

    expect(error).toMatchObject({ status: 502, code: UNEXPECTED_RESPONSE });
  });

  it('refuses a successful response that does not match the expected shape', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: { id: 'not-a-uuid' } });

    const error = await rejection(apiRequest('/auth/me', { schema: CurrentManagerSchema }));

    expect(error).toMatchObject({ status: 200, code: UNEXPECTED_RESPONSE });
  });

  it('reports a request that got no answer as a network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    const error = await rejection(apiRequest('/auth/me', { schema: CurrentManagerSchema }));

    expect(error).toMatchObject({ status: 0, code: NETWORK_ERROR });
  });
});
```

Создайте `apps/admin/src/auth/session.spec.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCurrentManager } from '../api/auth.js';
import { apiRequest, ApiRequestError, NETWORK_ERROR, UNEXPECTED_RESPONSE } from '../api/client.js';
import { mockFetch } from '../test/fetch-mock.js';
import { CURRENT_MANAGER_KEY, createQueryClient } from './session.js';

const UNAUTHORIZED = {
  status: 401,
  body: { statusCode: 401, code: 'UNAUTHORIZED', message: 'Sign in required' },
};

describe('createQueryClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('treats a missing session as signed out, not as an error', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', UNAUTHORIZED);

    await expect(fetchCurrentManager()).resolves.toBeNull();
  });

  it('marks the manager signed out and drops cached data when any request answers 401', async () => {
    const api = mockFetch();
    api.on('GET', '/things', UNAUTHORIZED);
    const client = createQueryClient();
    client.setQueryData(CURRENT_MANAGER_KEY, { id: 'x' });
    client.setQueryData(['other'], 'cached');

    await client
      .fetchQuery({ queryKey: ['things'], queryFn: () => apiRequest('/things'), retry: false })
      .catch(() => undefined);

    expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    expect(client.getQueryData(['other'])).toBeUndefined();
  });

  it('drops cached data when the server reports no session', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', UNAUTHORIZED);
    const client = createQueryClient();
    client.setQueryData(['other'], 'cached');

    await client.fetchQuery({
      queryKey: CURRENT_MANAGER_KEY,
      queryFn: () => fetchCurrentManager(),
    });

    expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    expect(client.getQueryData(['other'])).toBeUndefined();
  });

  it('marks the signed-in manager out of date when a request needs a password change first', async () => {
    const api = mockFetch();
    api.on('GET', '/things', {
      status: 403,
      body: {
        statusCode: 403,
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Password change required',
      },
    });
    const client = createQueryClient();
    client.setQueryData(CURRENT_MANAGER_KEY, { id: 'x', mustChangePassword: false });

    await client
      .fetchQuery({ queryKey: ['things'], queryFn: () => apiRequest('/things'), retry: false })
      .catch(() => undefined);

    // Invalidated: the page that shows the manager (an active query) fetches it again at once.
    await vi.waitFor(() => {
      expect(client.getQueryState(CURRENT_MANAGER_KEY)?.isInvalidated).toBe(true);
    });
  });

  it('retries a failed request at most twice, and never one the API refused (4xx)', () => {
    const client = createQueryClient();
    const retry = client.getDefaultOptions().queries?.retry as (n: number, e: unknown) => boolean;

    expect(retry(0, new ApiRequestError(403, 'FORBIDDEN', 'Forbidden'))).toBe(false);
    expect(retry(0, new ApiRequestError(502, UNEXPECTED_RESPONSE, 'HTTP 502'))).toBe(true);
    expect(retry(1, new ApiRequestError(0, NETWORK_ERROR, 'Network error'))).toBe(true);
    expect(retry(2, new ApiRequestError(0, NETWORK_ERROR, 'Network error'))).toBe(false);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `client.spec.ts` и `session.spec.ts` не загружаются (`Failed to resolve import "./client.js" …` и `Failed to resolve import "../api/auth.js" …`; во втором файле может быть назван другой из отсутствующих — `"../api/client.js"` или `"./session.js"`). Строки `Test Files  2 failed | 35 passed (37)` и `Tests  358 passed (358)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/api/client.ts`:

```ts
import { type ApiError, ApiErrorSchema } from '@amin/contracts';
import type * as z from 'zod';

/** The response was not what the API sends: a proxy's error page, a truncated body, a changed shape. */
export const UNEXPECTED_RESPONSE = 'UNEXPECTED_RESPONSE';
/** The request never got an answer: offline, DNS, connection refused or reset. */
export const NETWORK_ERROR = 'NETWORK_ERROR';

/** Every failed API call ends here, whatever went wrong, so the pages handle one error type. */
export class ApiRequestError extends Error {
  override readonly name = 'ApiRequestError';

  constructor(
    /** HTTP status; 0 when no response arrived. */
    readonly status: number,
    /** `code` of the API's error body, or UNEXPECTED_RESPONSE / NETWORK_ERROR. */
    readonly code: string,
    message: string,
    /** The API's error body, when the response had one. */
    readonly body?: ApiError,
    /** Seconds from the `Retry-After` header (429), when present. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export interface ApiRequestOptions<TSchema extends z.ZodType | undefined> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Checks the successful response; omit for 204 responses. */
  schema?: TSchema;
  signal?: AbortSignal;
}

type Result<TSchema> = TSchema extends z.ZodType ? z.output<TSchema> : undefined;

/** Path under `/api`, e.g. `/auth/me`. The session travels in its HttpOnly cookie. */
export async function apiRequest<TSchema extends z.ZodType | undefined = undefined>(
  path: string,
  options: ApiRequestOptions<TSchema> = {},
): Promise<Result<TSchema>> {
  const hasBody = options.body !== undefined;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      headers: hasBody ? { 'content-type': 'application/json' } : {},
      body: hasBody ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiRequestError(0, NETWORK_ERROR, 'Network error');
  }
  if (!response.ok) throw await toApiRequestError(response);
  if (options.schema === undefined) return undefined as Result<TSchema>;
  const parsed = options.schema.safeParse(await readJson(response));
  if (!parsed.success) {
    throw new ApiRequestError(response.status, UNEXPECTED_RESPONSE, 'Unexpected response');
  }
  return parsed.data as Result<TSchema>;
}

async function toApiRequestError(response: Response): Promise<ApiRequestError> {
  const retryAfter = Number(response.headers.get('retry-after'));
  const retryAfterSeconds = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined;
  const parsed = ApiErrorSchema.safeParse(await readJson(response));
  if (!parsed.success) {
    return new ApiRequestError(
      response.status,
      UNEXPECTED_RESPONSE,
      `HTTP ${response.status}`,
      undefined,
      retryAfterSeconds,
    );
  }
  return new ApiRequestError(
    response.status,
    parsed.data.code,
    parsed.data.message,
    parsed.data,
    retryAfterSeconds,
  );
}

/** The body as JSON, or undefined when it is not JSON (an HTML page from a proxy, an empty body). */
async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return undefined;
  }
}

export function isApiRequestError(error: unknown, code?: string): error is ApiRequestError {
  return error instanceof ApiRequestError && (code === undefined || error.code === code);
}
```

Создайте `apps/admin/src/api/auth.ts`:

```ts
import {
  type ChangePasswordRequest,
  type CurrentManager,
  CurrentManagerSchema,
  type LoginRequest,
  type LoginResponse,
  LoginResponseSchema,
} from '@amin/contracts';
import { apiRequest, isApiRequestError } from './client.js';

export function login(body: LoginRequest): Promise<LoginResponse> {
  return apiRequest('/auth/login', { method: 'POST', body, schema: LoginResponseSchema });
}

export function logout(): Promise<undefined> {
  return apiRequest('/auth/logout', { method: 'POST' });
}

export function changePassword(body: ChangePasswordRequest): Promise<undefined> {
  return apiRequest('/auth/password', { method: 'POST', body });
}

/** The signed-in manager, or null when there is no valid session (401). */
export async function fetchCurrentManager(signal?: AbortSignal): Promise<CurrentManager | null> {
  try {
    return await apiRequest('/auth/me', { schema: CurrentManagerSchema, signal });
  } catch (error) {
    if (isApiRequestError(error) && error.status === 401) return null;
    throw error;
  }
}
```

Создайте `apps/admin/src/auth/session.ts`:

```ts
import {
  AuthErrorCode,
  type ChangePasswordRequest,
  type CurrentManager,
  type LoginRequest,
} from '@amin/contracts';
import {
  MutationCache,
  QueryCache,
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { changePassword, fetchCurrentManager, login, logout } from '../api/auth.js';
import { ApiRequestError, isApiRequestError } from '../api/client.js';

/** Cache key of the signed-in manager: `null` means signed out. */
export const CURRENT_MANAGER_KEY = ['auth', 'me'] as const;

const isCurrentManagerKey = (key: readonly unknown[]): boolean =>
  key.length === CURRENT_MANAGER_KEY.length &&
  key.every((part, i) => part === CURRENT_MANAGER_KEY[i]);

export interface QueryClientOptions {
  /** Delay before a retry, in ms; by default TanStack's growing delay (1 s, 2 s). Tests pass 0. */
  retryDelay?: number;
}

/**
 * One query client for the panel. Any request answered 401 means the session is gone (expired,
 * revoked by a password change elsewhere, manager deactivated): everything cached is dropped and
 * the manager is marked signed out, which sends every page to the sign-in form. A 403
 * PASSWORD_CHANGE_REQUIRED means the cached manager is out of date: it is fetched again, and the
 * pages follow what the server says.
 */
export function createQueryClient(options: QueryClientOptions = {}): QueryClient {
  const onError = (error: unknown) => {
    if (error instanceof ApiRequestError && error.status === 401) signOutLocally(client);
    if (isApiRequestError(error, AuthErrorCode.passwordChangeRequired)) {
      void client.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
    }
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError,
      // The server said "signed out" (GET /auth/me answered null): nothing of the previous
      // manager may stay in the cache for whoever signs in next in this tab.
      onSuccess: (data, query) => {
        if (data === null && isCurrentManagerKey(query.queryKey)) dropAllButCurrentManager(client);
      },
    }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        // A 4xx will not change by asking again; a network blip or a 5xx may.
        retry: (failureCount, error) =>
          failureCount < 2 &&
          !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500),
        ...(options.retryDelay === undefined ? {} : { retryDelay: options.retryDelay }),
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  });
  return client;
}

function dropAllButCurrentManager(client: QueryClient): void {
  client.removeQueries({ predicate: (query) => !isCurrentManagerKey(query.queryKey) });
}

function signOutLocally(client: QueryClient): void {
  dropAllButCurrentManager(client);
  client.setQueryData(CURRENT_MANAGER_KEY, null);
}

/** The signed-in manager: `undefined` while loading, `null` when signed out. */
export function useCurrentManager() {
  return useQuery<CurrentManager | null>({
    queryKey: CURRENT_MANAGER_KEY,
    queryFn: ({ signal }) => fetchCurrentManager(signal),
    staleTime: 60_000,
  });
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginRequest) => login(body),
    onSuccess: async ({ manager }) => {
      // A GET /auth/me sent before the sign-in (focus, mount) may still be on its way with
      // "signed out": it must not overwrite the manager who has just signed in.
      await client.cancelQueries({ queryKey: CURRENT_MANAGER_KEY });
      client.setQueryData(CURRENT_MANAGER_KEY, manager);
    },
  });
}

/**
 * Signs out on the server. Only a confirmed sign-out (or a 401: there was no session) signs out
 * here: if the request failed, the session is still valid on the server, and showing the sign-in
 * form would leave it open for the next person at this computer. The page shows the error instead.
 * The sign-in form opens without a page to return to: whoever signs in next starts at home.
 */
export function useLogout() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => logout(),
    onSuccess: () => {
      void navigate('/login', { replace: true });
      signOutLocally(client);
    },
  });
}

export function useChangePassword() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) => changePassword(body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
    },
  });
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  37 passed (37)` и `Tests  371 passed (371)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  371 passed (371)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): call the API with typed errors and keep the signed-in state"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Страницы: вход, смена пароля, каркас с меню


Форма входа с возвратом на запрошенную страницу, обязательная и обычная смена пароля, каркас (`AppShell`) с именем, ролью, меню и выходом, страница «не найдено»; `RequireSession` и маршруты.

**Files:**
- Modify: `apps/admin/src/i18n/ru.ts` (весь файл: тексты страниц)
- Create: `apps/admin/src/api/error-message.ts`
- Create: `apps/admin/src/auth/require-session.tsx`
- Create: `apps/admin/src/pages/login-page.tsx`
- Create: `apps/admin/src/pages/change-password-page.tsx`
- Create: `apps/admin/src/pages/home-page.tsx`
- Create: `apps/admin/src/pages/not-found-page.tsx`
- Create: `apps/admin/src/layout/app-layout.tsx`
- Modify: `apps/admin/src/app.tsx` (весь файл: провайдеры, маршруты)
- Modify: `apps/admin/src/main.tsx` (весь файл: `BrowserRouter`, клиент запросов)
- Create: `apps/admin/src/test/render-app.tsx`
- Test: `apps/admin/src/pages/pages.spec.tsx`
- Delete: `apps/admin/src/app.spec.tsx` (её проверку заменяет `pages.spec.tsx`)

**Interfaces:**
- Consumes (Task 3): `apiRequest`, `isApiRequestError`, `NETWORK_ERROR`, хуки сессии, `createQueryClient`, `CURRENT_MANAGER_KEY`, `mockFetch`; (Task 2): `createI18n`, `theme`; (`@amin/contracts`): `LoginRequestSchema`, `PASSWORD_MIN_LENGTH`, `PASSWORD_MAX_LENGTH`.
- Produces:
  - `error-message.ts`: `retryMinutes(seconds?)` (вверх, не меньше 1), `errorMessage(error, t)` — нет связи / запрос с чужого сайта / слишком много попыток / общее сообщение;
  - `require-session.tsx`: `RequireSession({ children, allowPasswordChangeRequired? })` — менеджер ещё не загружен → индикатор, а при ошибке — сообщение и «Повторить» (ошибка фоновой проверки при известном менеджере страницу не трогает); `null` → `/login` с `state.from`; выданный пароль → `/change-password`;
  - страницы `LoginPage` (проверка формы `LoginRequestSchema` до запроса; `INVALID_CREDENTIALS`, `TOO_MANY_ATTEMPTS` с минутами из `Retry-After`; после входа — `state.from`, если это путь этого сайта, или `/change-password`), `ChangePasswordPage` (текущий пароль не пустой, длина 12–128 и совпадение до запроса; `INVALID_CURRENT_PASSWORD`, `PASSWORD_UNCHANGED`, 429; после обязательной смены — на главную, после обычной — сообщение и пустые поля; при обязательной смене — кнопка «Выйти»), `HomePage` (приветствие по имени), `NotFoundPage`;
  - `app-layout.tsx`: `AppLayout` — `AppShell` с именем, ролью, «Выйти» (переход на вход делает `useLogout`; при сбое выхода — сообщение, менеджер остаётся), меню «Главная» и «Сменить пароль», `Outlet`;
  - `app.tsx`: `AppRoutes`, `App({ i18n, queryClient })` (роутер передаётся снаружи: `BrowserRouter` в `main.tsx`, `MemoryRouter` в тестах); `/change-password` — внутри каркаса, а при обязательной смене — отдельно;
  - `src/test/render-app.tsx`: `renderApp(path)` (клиент запросов без задержки повторов), `MANAGER`, `UNAUTHORIZED`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/test/render-app.tsx`:

```tsx
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../app.js';
import { createQueryClient } from '../auth/session.js';
import { createI18n } from '../i18n/i18n.js';

/** The whole panel at one URL, with a fresh query cache: what a browser tab would show. */
export function renderApp(path = '/') {
  // No waiting between retries: a test of a failed request is not a test of the delay.
  const queryClient = createQueryClient({ retryDelay: 0 });
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App i18n={createI18n()} queryClient={queryClient} />
    </MemoryRouter>,
  );
  return { ...view, user, queryClient };
}

export const MANAGER = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  email: 'ana@example.com',
  name: 'Анна',
  role: 'admin',
  mustChangePassword: false,
} as const;

export const UNAUTHORIZED = {
  status: 401,
  body: { statusCode: 401, code: 'UNAUTHORIZED', message: 'Sign in required' },
};
```

Создайте `apps/admin/src/pages/pages.spec.tsx`:

```tsx
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CURRENT_MANAGER_KEY } from '../auth/session.js';
import { mockFetch } from '../test/fetch-mock.js';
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
      const { user } = renderApp('/settings?tab=ai');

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

    it('survives an answer that is not from the API (a proxy’s error page)', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', { status: 502, text: '<html>Bad Gateway</html>' });
      const { user } = renderApp('/login');

      await user.type(await screen.findByLabelText('Почта', { exact: false }), MANAGER.email);
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Что-то пошло не так');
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

    it('returns to the sign-in form when the session ends, and back to the same page after it', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      api.on('POST', '/auth/login', { status: 200, body: { manager: MANAGER } });
      const { queryClient, user } = renderApp('/settings');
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
      const { user } = renderApp('/settings');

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

Метка обязательного поля в Mantine заканчивается звёздочкой (`Новый пароль *`), поэтому поля ищутся по началу метки.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. страниц ещё нет: все 22 теста `pages.spec.tsx` падают с `TestingLibraryElementError` (`Unable to find a label with the text of: Почта`, `Unable to find role="heading" and name "Здравствуйте, Анна"` и подобными); `app.spec.tsx` пока проходит. Строки `Test Files  1 failed | 37 passed (38)` и `Tests  22 failed | 371 passed (393)`.

- [ ] **Step 3: Написать страницы**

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
  errors: {
    generic: 'Что-то пошло не так. Повторите попытку.',
    network: 'Нет связи с сервером. Проверьте подключение и повторите.',
    tooManyAttempts: 'Слишком много попыток. Попробуйте через {{minutes}} мин.',
    crossSite: 'Запрос отклонён: откройте админку по её основному адресу.',
    retry: 'Повторить',
    notFound: 'Такой страницы нет',
    toHome: 'На главную',
  },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
/** The shape every language file must have. */
export type Messages = Widen<typeof ru>;
```

Создайте `apps/admin/src/api/error-message.ts`:

```ts
import { AuthErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError, NETWORK_ERROR } from './client.js';

/** Minutes to show for a Retry-After, rounded up, at least one. */
export function retryMinutes(seconds: number | undefined): number {
  return Math.max(1, Math.ceil((seconds ?? 60) / 60));
}

/**
 * The text a page shows for a failed request it has no specific message for. Never the server's
 * own message: that is English and meant for logs.
 */
export function errorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, NETWORK_ERROR)) return t('errors.network');
  if (isApiRequestError(error, AuthErrorCode.crossSiteRequest)) return t('errors.crossSite');
  if (isApiRequestError(error) && error.status === 429) {
    return t('errors.tooManyAttempts', { minutes: retryMinutes(error.retryAfterSeconds) });
  }
  return t('errors.generic');
}
```

Создайте `apps/admin/src/auth/require-session.tsx`:

```tsx
import { Alert, Button, Center, Loader, Stack } from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from './session.js';

export interface RequireSessionProps {
  children: ReactNode;
  /** The page stays open while the issued password still has to be replaced. */
  allowPasswordChangeRequired?: boolean;
}

/**
 * Shows the page only to a signed-in manager: anyone else goes to the sign-in form (and comes
 * back here after it), and a manager with an issued password goes to the password form first.
 */
export function RequireSession({
  children,
  allowPasswordChangeRequired = false,
}: RequireSessionProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const me = useCurrentManager();

  // Only a session that was never loaded blocks the page. A background check that fails (laptop
  // waking up, a deploy answering 502) keeps the last known manager and the page with its forms.
  if (me.data === undefined && !me.isError) {
    return (
      <Center h="100vh">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (me.data === undefined) {
    return (
      <Center h="100vh">
        <Stack align="center">
          <Alert color="red">{errorMessage(me.error, t)}</Alert>
          <Button onClick={() => void me.refetch()}>{t('errors.retry')}</Button>
        </Stack>
      </Center>
    );
  }
  if (me.data === null) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search + location.hash }}
      />
    );
  }
  if (me.data.mustChangePassword && !allowPasswordChangeRequired) {
    return <Navigate to="/change-password" replace />;
  }
  return children;
}
```

Создайте `apps/admin/src/pages/login-page.tsx`:

```tsx
import { AuthErrorCode, LoginRequestSchema, PASSWORD_MAX_LENGTH } from '@amin/contracts';
import {
  Alert,
  Button,
  Center,
  Paper,
  PasswordInput,
  Stack,
  TextInput,
  Title,
} from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage, retryMinutes } from '../api/error-message.js';
import { useCurrentManager, useLogin } from '../auth/session.js';

/** Where to go after signing in: the page that sent the manager here, never another site. */
function returnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/';
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const me = useCurrentManager();
  const login = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  if (me.data) return <Navigate to={returnPath(location.state)} replace />;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = LoginRequestSchema.safeParse({ email, password });
    if (!parsed.success) {
      const invalid = new Set(parsed.error.issues.map((issue) => issue.path[0]));
      setFieldErrors({
        email: invalid.has('email') ? t('login.invalidEmail') : undefined,
        password: !invalid.has('password')
          ? undefined
          : password.length > PASSWORD_MAX_LENGTH
            ? t('login.passwordTooLong', { max: PASSWORD_MAX_LENGTH })
            : t('login.passwordRequired'),
      });
      return;
    }
    setFieldErrors({});
    login.mutate(parsed.data, {
      onSuccess: ({ manager }) => {
        void navigate(
          manager.mustChangePassword ? '/change-password' : returnPath(location.state),
          {
            replace: true,
          },
        );
      },
    });
  };

  const failure = login.error;
  const failureText = isApiRequestError(failure, AuthErrorCode.invalidCredentials)
    ? t('login.invalidCredentials')
    : isApiRequestError(failure, AuthErrorCode.tooManyAttempts)
      ? t('login.tooManyAttempts', { minutes: retryMinutes(failure.retryAfterSeconds) })
      : failure
        ? errorMessage(failure, t)
        : undefined;

  return (
    <Center mih="100vh" px="md">
      <Paper withBorder p="xl" w="100%" maw={380} component="form" onSubmit={onSubmit} noValidate>
        <Stack>
          <Title order={2}>{t('login.title')}</Title>
          {failureText && (
            <Alert color="red" role="alert">
              {failureText}
            </Alert>
          )}
          <TextInput
            label={t('login.email')}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.currentTarget.value)}
            error={fieldErrors.email}
            required
          />
          <PasswordInput
            label={t('login.password')}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.currentTarget.value)}
            error={fieldErrors.password}
            required
          />
          <Button type="submit" loading={login.isPending}>
            {t('login.submit')}
          </Button>
        </Stack>
      </Paper>
    </Center>
  );
}
```

Создайте `apps/admin/src/pages/change-password-page.tsx`:

```tsx
import { AuthErrorCode, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@amin/contracts';
import { Alert, Button, Center, Paper, PasswordInput, Stack, Text, Title } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { useChangePassword, useCurrentManager, useLogout } from '../auth/session.js';

export function ChangePasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = useCurrentManager();
  const change = useChangePassword();
  const logout = useLogout();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [currentError, setCurrentError] = useState<string>();
  const [nextError, setNextError] = useState<string>();
  const [confirmError, setConfirmError] = useState<string>();
  const [done, setDone] = useState(false);

  const limits = { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH };
  const forced = me.data?.mustChangePassword === true;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setDone(false);
    setCurrentError(current === '' ? t('changePassword.currentRequired') : undefined);
    const tooShort = next.length < PASSWORD_MIN_LENGTH;
    const tooLong = next.length > PASSWORD_MAX_LENGTH;
    setNextError(
      tooShort
        ? t('changePassword.tooShort', limits)
        : tooLong
          ? t('changePassword.tooLong', limits)
          : undefined,
    );
    setConfirmError(next !== confirm ? t('changePassword.mismatch') : undefined);
    if (tooShort || tooLong || next !== confirm || current === '') return;
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          setCurrent('');
          setNext('');
          setConfirm('');
          setDone(true);
          if (forced) void navigate('/', { replace: true });
        },
      },
    );
  };

  const failure = change.error;
  const failureText = isApiRequestError(failure, AuthErrorCode.invalidCurrentPassword)
    ? t('changePassword.invalidCurrent')
    : isApiRequestError(failure, AuthErrorCode.passwordUnchanged)
      ? t('changePassword.unchanged')
      : failure
        ? errorMessage(failure, t)
        : undefined;

  return (
    <Center mih={forced ? '100vh' : undefined} py="xl" px="md">
      <Paper withBorder p="xl" w="100%" maw={420} component="form" onSubmit={onSubmit} noValidate>
        <Stack>
          <Title order={2}>{t('changePassword.title')}</Title>
          {forced && <Text>{t('changePassword.required')}</Text>}
          {done && !forced && (
            <Alert color="green" role="status">
              {t('changePassword.done')}
            </Alert>
          )}
          {failureText && (
            <Alert color="red" role="alert">
              {failureText}
            </Alert>
          )}
          <PasswordInput
            label={t('changePassword.current')}
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.currentTarget.value)}
            error={currentError}
            required
          />
          <PasswordInput
            label={t('changePassword.new')}
            description={t('changePassword.hint', limits)}
            autoComplete="new-password"
            value={next}
            onChange={(event) => setNext(event.currentTarget.value)}
            error={nextError}
            required
          />
          <PasswordInput
            label={t('changePassword.confirm')}
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.currentTarget.value)}
            error={confirmError}
            required
          />
          <Button type="submit" loading={change.isPending}>
            {t('changePassword.submit')}
          </Button>
          {forced && (
            // Leaving without changing the password is allowed: the server lets sign-out through.
            <Button variant="subtle" onClick={() => logout.mutate()} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          )}
          {logout.isError && (
            <Alert color="red" role="alert">
              {t('layout.logoutFailed')}
            </Alert>
          )}
        </Stack>
      </Paper>
    </Center>
  );
}
```

Создайте `apps/admin/src/pages/home-page.tsx`:

```tsx
import { Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useCurrentManager } from '../auth/session.js';

export function HomePage() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  return <Title order={2}>{t('home.greeting', { name: me.data?.name ?? '' })}</Title>;
}
```

Создайте `apps/admin/src/pages/not-found-page.tsx`:

```tsx
import { Button, Stack, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <Stack align="flex-start">
      <Title order={2}>{t('errors.notFound')}</Title>
      <Button component={Link} to="/">
        {t('errors.toHome')}
      </Button>
    </Stack>
  );
}
```

Создайте `apps/admin/src/layout/app-layout.tsx`:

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

Замените содержимое `apps/admin/src/app.tsx` целиком на:

```tsx
import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { Route, Routes } from 'react-router';
import { RequireSession } from './auth/require-session.js';
import { AppLayout } from './layout/app-layout.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { HomePage } from './pages/home-page.js';
import { LoginPage } from './pages/login-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
import { useCurrentManager } from './auth/session.js';
import { theme } from './theme.js';

/** The password form inside the frame when chosen from the menu, alone when it is required. */
function ChangePasswordRoute() {
  const me = useCurrentManager();
  return me.data?.mustChangePassword ? <ChangePasswordPage /> : <AppLayout />;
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
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export interface AppProps {
  i18n: i18n;
  queryClient: QueryClient;
}

/** Providers around the routes; the router itself comes from main.tsx (or a test). */
export function App({ i18n, queryClient }: AppProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme}>
          <AppRoutes />
        </MantineProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
```

Замените содержимое `apps/admin/src/main.tsx` целиком на:

```tsx
// Must stay the first import: see the module.
import './zod-setup.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './app.js';
import { createQueryClient } from './auth/session.js';
import { createI18n } from './i18n/i18n.js';

const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root element');

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App i18n={createI18n()} queryClient={createQueryClient()} />
    </BrowserRouter>
  </StrictMode>,
);
```

Удалите `apps/admin/src/app.spec.tsx`.

Run: `git rm -q apps/admin/src/app.spec.tsx`

Expected: код выхода 0, пустой вывод.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  37 passed (37)` и `Tests  392 passed (392)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  392 passed (392)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): sign-in, required password change, frame with menu and sign-out"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Режим разработки, описание и проверка в браузере


`pnpm dev` поднимает API и админку вместе; сценарий Playwright в установленном Chrome; README; результаты Playwright исключены из Git, Prettier и ESLint.

**Files:**
- Modify: `apps/admin/package.json` (весь файл: `@playwright/test`, скрипт `e2e`)
- Generated: `pnpm-lock.yaml`
- Create: `apps/admin/playwright.config.ts`
- Create: `apps/admin/e2e/sign-in.e2e.ts`
- Modify: `apps/admin/tsconfig.json` (весь файл: `e2e`, `playwright.config.ts`)
- Modify: `package.json` (весь файл: `dev` — API и админка, `e2e`)
- Modify: `README.md` (весь файл: раздел «Админка», команды)
- Modify: `.gitignore`, `.prettierignore`, `eslint.config.js` (весь файл каждый: `test-results/`, `playwright-report/`)

**Interfaces:**
- Consumes: всё, что сделали задачи 1–4; `pnpm create-admin`, `pnpm db:migrate`, собранные `apps/api/dist` и `apps/admin/dist`.
- Produces:
  - корневые скрипты: `dev` — `pnpm --parallel --filter @amin/api --filter @amin/admin dev` (Ctrl-C останавливает оба), `e2e` — `pnpm --filter @amin/admin e2e`;
  - `playwright.config.ts`: каталог `e2e`, файлы `*.e2e.ts`, `channel: 'chrome'`, `baseURL` из `E2E_BASE_URL` (по умолчанию `http://127.0.0.1:3100`), без повторов;
  - `e2e/sign-in.e2e.ts`: новый администратор входит с выданным паролем, меняет его, перезагружает страницу (сессия жива), выходит и входит с новым паролем; в консоли браузера нет ошибок, кроме ожидаемых 401 запроса «кто я»; нарушения CSP (`securitypolicyviolation`, в том числе перехваченный страницей `eval`, о котором Chrome сам не пишет) сценарий выводит в консоль как ошибки — так видно, что CSP ничего не блокирует; неизвестный путь под `/api` — JSON 404; без `E2E_EMAIL`/`E2E_PASSWORD` первый сценарий пропускается.

- [ ] **Step 1: Playwright**

Замените содержимое `apps/admin/package.json` целиком на:

```json
{
  "name": "@amin/admin",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "e2e": "playwright test"
  },
  "dependencies": {
    "@amin/contracts": "workspace:*",
    "@mantine/core": "9.7.1",
    "@mantine/hooks": "9.7.1",
    "@mantine/notifications": "9.7.1",
    "@tanstack/react-query": "5.104.1",
    "i18next": "26.4.2",
    "react": "19.3.0",
    "react-dom": "19.3.0",
    "react-i18next": "17.0.16",
    "react-router": "8.4.0",
    "zod": "catalog:"
  },
  "devDependencies": {
    "@playwright/test": "1.63.0",
    "@testing-library/jest-dom": "7.0.1",
    "@testing-library/react": "16.3.3",
    "@testing-library/user-event": "14.6.7",
    "@types/react": "19.3.0",
    "@types/react-dom": "19.3.0",
    "@vitejs/plugin-react": "6.1.2",
    "happy-dom": "20.14.5",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Run: `pnpm install`

Expected: код выхода 0; в `pnpm-lock.yaml` появился `@playwright/test@1.63.0`; предупреждений `Ignored build scripts` нет. Браузеры Playwright не скачиваются: сценарий запускается в установленном Google Chrome.

Создайте `apps/admin/playwright.config.ts`:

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
  },
});
```

Создайте `apps/admin/e2e/sign-in.e2e.ts`:

```ts
import { expect, test } from '@playwright/test';

const email = process.env.E2E_EMAIL ?? '';
const issuedPassword = process.env.E2E_PASSWORD ?? '';
const chosenPassword = 'chosen in the browser 1';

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
  expect(consoleErrors.filter((text) => !text.includes('401'))).toEqual([]);
});

test('an unknown API path answers JSON, not the page', async ({ request }) => {
  const res = await request.get('/api/no-such-route');

  expect(res.status()).toBe(404);
  expect(res.headers()['content-type']).toContain('application/json');
  expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' });
});
```

Замените содержимое `apps/admin/tsconfig.json` целиком на:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["es2025", "dom", "dom.iterable"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "types": ["vite/client"],
    "noEmit": true
  },
  "include": ["src", "e2e", "vite.config.ts", "vitest.config.ts", "playwright.config.ts"]
}
```

- [ ] **Step 2: Режим разработки, исключения и описание**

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
    "dev": "pnpm --parallel --filter @amin/api --filter @amin/admin dev",
    "db:up": "docker compose -f compose.dev.yaml up -d --wait",
    "db:down": "docker compose -f compose.dev.yaml down",
    "db:migrate": "pnpm --filter @amin/api build && pnpm --filter @amin/api migrate:local",
    "create-admin": "pnpm --filter @amin/api build && pnpm --filter @amin/api create-admin",
    "db:generate": "pnpm --filter @amin/api db:generate",
    "typecheck": "tsc -p tsconfig.json && pnpm -r --parallel typecheck",
    "lint": "eslint .",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "test": "vitest run",
    "check": "pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build",
    "e2e": "pnpm --filter @amin/admin e2e"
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
# Playwright's run output (pnpm e2e)
test-results/
playwright-report/
.superpowers/
.worktrees/
.claude/worktrees/
.playwright-mcp/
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
# Playwright's run output
test-results/
playwright-report/
# Research notes and reports kept as written
reports/
research_notes/
```

Замените содержимое `eslint.config.js` целиком на:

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
    '**/test-results/',
    '**/playwright-report/',
    '.worktrees/',
    '.claude/',
    '.superpowers/',
    '.playwright-mcp/',
  ]),
  {
    files: ['**/*.{ts,tsx,mts,cts,js,mjs,cjs}'],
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
| `docs`               | Спецификация, исследования, планы                                                           |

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
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут и сессии — истёкшие, старше 90 дней или деактивированных менеджеров.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` заставляет заново спросить сервер о менеджере (и перейти к смене пароля). Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- В разработке (`pnpm dev`) админку отдаёт Vite на http://127.0.0.1:5173 и передаёт запросы `/api` на backend (порт 3000) с исходным заголовком `Host` — для браузера это один сайт, как в production, поэтому cookie и проверка `Origin` работают без исключений. Войти можно учётной записью из `pnpm create-admin`.
- В production админку отдаёт сам web-процесс: собранная `apps/admin/dist` (`pnpm build`) раздаётся рядом с API — файлы из `assets/` с кешем на год (в имени хеш содержимого), `index.html` без кеша, любой другой путь вне `/api` (`/managers`, перезагрузка страницы) получает `index.html`, а неизвестный путь под `/api` и отсутствующий файл — ошибку 404 в формате API. Каталог задаёт `ADMIN_DIST_DIR`; без неё используется `apps/admin/dist`, если она собрана. Файлы сборки web находит при старте: после новой сборки админки перезапустите web. Файлы, чьё имя начинается с точки, не раздаются; карты исходников в сборку не попадают.
- Тесты админки — `apps/admin/src/**/*.spec.tsx` в happy-dom, входят в `pnpm test`. Проверка в настоящем браузере — `pnpm e2e` (Playwright в установленном Google Chrome): нужен запущенный собранный сервер и учётная запись с выданным паролем, адрес и данные передаются через `E2E_BASE_URL`, `E2E_EMAIL`, `E2E_PASSWORD` (сценарий целиком — в плане части 5 и в CI части 7).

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

- [ ] **Step 3: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  392 passed (392)`. Сборка создаёт `apps/admin/dist` — с этого момента собранный web раздаёт админку.

- [ ] **Step 4: Проверить собранный сервер и админку в браузере**

Нужен установленный Google Chrome (`ls "/Applications/Google Chrome.app"`). Сценарий сам создаёт свежую базу (имя вида `amin_test_<13 цифр>_<6 hex>` — её удалит очистка устаревших тестовых баз), применяет миграции, создаёт администратора, поднимает собранный web на порту 3100 и запускает `pnpm e2e`; адрес базы передаётся переменной окружения, файл `.env` не нужен. Сохраните сценарий в файл вне репозитория, например `/tmp/amin-admin-smoke.sh` (без строк-ограничителей кода), и запустите `bash /tmp/amin-admin-smoke.sh` из корня репозитория:

```bash
# Waits up to 20 s for a condition, then reports and moves on instead of hanging.
wait_for() { for _ in $(seq 1 100); do eval "$1" && return 0; sleep 0.2; done; echo "timed out: $1"; return 1; }
SMOKE_DB="amin_test_$(date +%s)000_$(openssl rand -hex 3)"
docker exec amin-db-1 psql -U amin -d postgres -qc "CREATE DATABASE \"$SMOKE_DB\""
export DATABASE_URL="postgres://amin:amin@127.0.0.1:55432/$SMOKE_DB"
echo "migrate: $(pnpm db:migrate 2>&1 | grep -o '"applied":[0-9]*')"
EMAIL="smoke-$(date +%s)@example.com"
CREATED=$(pnpm create-admin --email "$EMAIL" --name "Smoke Admin" 2>&1)
PASSWORD=$(printf '%s\n' "$CREATED" | sed -n 's/^Password (shown once, must be changed at first login): //p')
PORT=3100 ./node_modules/node/bin/node apps/api/dist/main.js > smoke-web.log 2>&1 &
WEB=$!
wait_for "curl -sf -o /dev/null http://127.0.0.1:3100/api/health"
echo "admin served: $(grep -c '"msg":"admin panel served from' smoke-web.log)"
echo "page: $(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3100/managers)"
echo "api 404: $(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3100/api/nope)"
E2E_BASE_URL=http://127.0.0.1:3100 E2E_EMAIL="$EMAIL" E2E_PASSWORD="$PASSWORD" pnpm e2e > smoke-e2e.log 2>&1
echo "e2e exit: $? $(grep -oE '[0-9]+ passed' smoke-e2e.log)"
kill -TERM $WEB; wait $WEB; echo "web exit: $?"
echo "error lines: $(grep -c '"level":50' smoke-web.log)"
rm -f smoke-web.log smoke-e2e.log
```

Expected (построчно):

```
migrate: "applied":4
admin served: 1
page: 200 text/html; charset=utf-8
api 404: 404 application/json; charset=utf-8
e2e exit: 0 2 passed
web exit: 0
error lines: 0
```

Если строка `timed out: …` появилась вместо ожидаемой — расхождение, остановитесь и сообщите. После сценария `pgrep -fl dist/main.js` ничего не выводит.

- [ ] **Step 5: Проверить режим разработки**

Run (в отдельном терминале): `DATABASE_URL=<адрес свежей базы из шага 4> pnpm dev`

Expected: после сборки backend и строки Vite `Local: http://127.0.0.1:5173/` в журнале API есть строка `admin panel served from …/apps/admin/dist` (админка собрана в задаче 5, шаг 3; в разработке её всё равно отдаёт Vite), страница http://127.0.0.1:5173/ открывается (форма входа), `curl -s http://127.0.0.1:5173/api/health` выводит `{"status":"ok"}`; пока backend собирается, Vite пишет `http proxy error: /api/…` — это ожидание, а не ошибка. Ctrl-C останавливает оба процесса; pnpm при этом печатает `ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL … SIGINT` и `ELIFECYCLE … exit code 1` — это его отчёт о прерывании, а не ошибка. После этого `pgrep -fl "vite/bin/vite.js|dist/main.js|dist/worker.js"` ничего не выводит (шаблон без `vitest`: тесты в других копиях не мешают). Общую базу `amin` для этого шага не используйте: в ней могут быть миграции из других копий с другими отметками времени журнала (README, раздел «База данных»).

- [ ] **Step 6: Коммит**

```bash
git add apps/admin package.json pnpm-lock.yaml README.md .gitignore .prettierignore eslint.config.js
git commit -m "feat(admin): run the panel with the API in development and check it in a real browser"
```

Run: `git status --short`

Expected: пустой вывод (`apps/admin/test-results/` от запуска Playwright исключён).
