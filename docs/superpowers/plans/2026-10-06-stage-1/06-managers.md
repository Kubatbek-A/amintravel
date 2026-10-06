# Этап 1, часть 6. Раздел «Менеджеры» — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Администратор ведёт учётные записи из админки: видит список, добавляет менеджера (выданный пароль показывается один раз), меняет имя и роль, отключает и включает, сбрасывает пароль. Нельзя изменить свою роль или отключить себя, действует только работающий администратор (проверка под блокировкой), поэтому система никогда не остаётся без администратора; отключение и сброс пароля сразу завершают сессии менеджера. Менеджер без роли администратора получает 403 и не видит раздела. Заодно закрыто то, что итоговая проверка части 5 перенесла сюда.

**Architecture:** Контракты (`packages/contracts/src/managers.ts`) задают схемы запросов и ответов и коды ошибок раздела. В backend `ManagersService` — доступ к таблице `managers`, `SessionsService.revokeAll` — завершение всех сессий, а правила живут в `ManagerAccountsService`: каждое действие (создание, изменение, сброс пароля) идёт в транзакции под общей рекомендательной блокировкой (`pg_advisory_xact_lock`) и сначала заново читает администратора — работает ли он ещё и есть ли у него роль; отключение, включение и сброс пароля удаляют сессии в той же транзакции; пароль генерирует сервер и хеширует до транзакции. Смена пароля самим менеджером записывает новый хеш, только если в базе всё ещё тот, с которым сверяли текущий пароль, — сброс, случившийся в это время, остаётся в силе. `ManagersController` (`/api/managers`, `@Roles('admin')`) переводит отказы сервиса в ошибки API с кодами. В админке — вызовы API и хуки TanStack Query (`src/managers/`), страница со списком и диалогами (`src/pages/managers-page.tsx`), `RequireRole` и страница «Нет доступа»; пункт меню виден только администратору; ответ 403 `FORBIDDEN` заставляет заново спросить сервер о менеджере.

**Tech Stack:** то же, что в частях 1–5, плюс `eslint-plugin-react-hooks` 7.1.1 (корень, только для линтера).

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 9 («Менеджеры: учётные записи и роли», роли `manager` и `admin`, `GET/POST/PATCH /managers` только для `admin`, время по Бишкеку), 12 (безопасность). Общий план этапа: `docs/superpowers/plans/2026-10-06-stage-1/README.md` — раздел 5 «Часть 6», «Учесть из части 3» (сброс пароля = новый хеш с `must_change_password = true` и `revokeAll` в одной транзакции, хеш до транзакции, `@Roles` с непустым списком), «Учесть из части 5» (что перенесено из итоговой проверки части 5, `eslint-plugin-react-hooks`).

**Откуда взят код плана.** Как и в частях 1–5: весь код собран в черновой копии репозитория задача за задачей; после каждой задачи `pnpm check` завершался с кодом 0, «красные» запуски давали именно те сообщения, что указаны в шагах; текст файлов вставлен скриптом. Сценарий в настоящем Chrome на собранном сервере (вход, смена пароля, создание менеджера администратором, вход менеджера, «Нет доступа», отключение с завершением его сессии) проверен на собранном коде. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите.

**Решения части 6** (спецификация их не задаёт; выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Маршруты | `GET /api/managers`, `POST /api/managers`, `PATCH /api/managers/:id` (любые из `name`, `role`, `active`, хотя бы одно), `POST /api/managers/:id/password-reset`; всё только для `admin` | `managers.controller.ts` |
| Пароль | генерирует сервер (`generatePassword`, 20 символов), возвращается один раз (`temporaryPassword`), в базе только хеш; менеджер обязан заменить его при входе | `manager-accounts.service.ts` |
| Свой доступ | свою роль изменить и себя отключить нельзя (403 `CANNOT_CHANGE_OWN_ACCESS`); переименовать себя можно; свой пароль — только через «Сменить пароль» (403 `CANNOT_RESET_OWN_PASSWORD`); id сравниваются без учёта регистра (контроллер приводит его к нижнему) | `manager-accounts.service.ts`, `managers.controller.ts` |
| Хотя бы один администратор | отдельного правила «последний администратор» нет: действует только работающий администратор (проверяется заново под блокировкой `amin:manager-access`), а себя понизить или отключить нельзя — значит, он сам всегда остаётся; два администратора, одновременно понижающие друг друга, выполняются по очереди, второй получает 403 `FORBIDDEN` | `manager-accounts.service.ts` |
| Сессии | отключение, включение и сброс пароля удаляют все сессии менеджера в той же транзакции (вход, совпавший с отключением, не оживает после включения); новая роль действует со следующего запроса (сессия читает менеджера на каждом запросе) | `manager-accounts.service.ts` |
| Смена пароля против сброса | `AuthService.changePassword` хеширует новый пароль до транзакции и пишет его условно (`replacePassword`: хеш в базе всё ещё тот, с которым сверяли); иначе — 403 `INVALID_CURRENT_PASSWORD`, сброс остаётся в силе | `auth.service.ts`, `managers.service.ts` |
| Ошибки | `MANAGER_EMAIL_TAKEN` (409), `MANAGER_NOT_FOUND` (404), администратор уже без роли — 403 `FORBIDDEN`, id не в формате UUID — 400 `VALIDATION_FAILED` | `managers.controller.ts` |
| Список | все учётные записи, сначала работающие, затем по имени без учёта регистра; без постраничной выдачи — команда маленькая | `managers.service.ts` |
| Журнал | `manager created`, `manager updated` (поля, число завершённых сессий), `manager password reset`, отказы `manager change refused` (действие, причина) — с `actorId` и `managerId`, без почты и пароля | `manager-accounts.service.ts` |
| Админка | пункт меню «Менеджеры» только для `admin`; `/managers` для остальных — «Нет доступа» без запроса к API; 403 `FORBIDDEN` от API — заново спросить «кто я»; даты по Бишкеку (`Asia/Bishkek`); неудачное фоновое обновление списка оставляет список и открытые диалоги | `require-role.tsx`, `session.ts`, `format.ts`, `managers-page.tsx` |
| Диалоги | создание, изменение, отключение (с подтверждением), включение (сразу), сброс пароля (с подтверждением); пока запрос, несущий пароль, идёт и пока пароль на экране, окно закрывается только кнопкой «Готово» (ни Esc, ни крестик, ни щелчок мимо); пароль — в поле только для чтения с подписью | `src/managers/` |
| Отложено | подписи кнопок строки без имени менеджера (кнопки внутри строки таблицы; экранный диктор читает строку); алфавит выданного пароля без похожих символов — см. общий план этапа, раздел 5 | — |
| Пароль не остаётся в памяти вкладки | результаты создания и сброса не хранятся в кеше мутаций (`gcTime: 0`); выход и любой 401 очищают кеш мутаций | `use-managers.ts`, `session.ts` |
| Mantine в тестах | `App` принимает `env="test"` (без анимаций и порталов), тесты страниц передают его | `app.tsx`, `render-app.tsx` |

**Сколько тестов проходит после каждой задачи** (строка `Tests` в выводе `pnpm test`):

| После задачи | Tests | Test Files |
| --- | --- | --- |
| 1 | 431 passed | 39 passed |
| 2 | 456 passed | 40 passed |
| 3 | 463 passed | 40 passed |
| 4 | 470 passed | 42 passed |
| 5 | 481 passed | 43 passed |
| 6 | 481 passed | 43 passed |

**Часть готова, когда** все шесть задач закоммичены, `pnpm check` из корня завершается с кодом 0, а сценарий шага 3 задачи 6 на собранном коде и свежей базе проходит: Playwright в Chrome проходит три сценария — вход и смена пароля администратора; администратор создаёт менеджера, тот входит, меняет пароль, не видит раздела «Менеджеры» и получает «Нет доступа», а после отключения его открытая сессия заканчивается; неизвестный путь под `/api` — JSON 404.

## Global Constraints

Правила частей 1–5 (разделы Global Constraints их планов) действуют полностью. К ним добавляются:

1. **Все маршруты раздела — только для `admin`** (`@Roles('admin')` на контроллере); проверку сессии, смены выданного пароля и `Origin` дают общие guard'ы частей 3.
2. **Правила — в `ManagerAccountsService`, не в контроллере и не в админке.** Админка лишь не предлагает запрещённое (нет кнопок «Отключить» и «Сбросить пароль» у своей строки, своя роль заблокирована); сервер проверяет всё сам.
3. **Каждое действие раздела — в транзакции под блокировкой `MANAGER_ACCESS_LOCK_SQL`**, и первым делом внутри неё — проверка, что администратор всё ещё работает и имеет роль `admin`. Хеш пароля считается до транзакции; смена пароля менеджером пишет новый хеш только условно.
4. **Пароли:** генерирует только сервер; в ответе — один раз; ни пароль, ни почта не попадают в журнал; `passwordHash` не попадает ни в один ответ (`toManagerView`).
5. **Ошибки API раздела — с кодами `ManagersErrorCode`**, админка показывает по ним русские тексты (`managersErrorMessage`); сообщение сервера на странице не показывается.
6. **Новые зависимости** — только `eslint-plugin-react-hooks` 7.1.1, точная версия.

## Review Focus

1. **Администратор всегда есть, гонки.** Два администратора понижают друг друга одновременно — должен остаться один; администратор, которого только что понизили, не завершает уже отправленный запрос; смена пароля, начатая до сброса, не отменяет сброс; свой id в другом регистре не обходит запреты. Тесты: Task 1 (`waits for a change of access in progress and judges by its outcome` — держит ту же блокировку в открытой транзакции, без блокировки в сервисе тест падает; `refuses an administrator who lost the role after the request arrived…`; `stands against a password change that checked the old password before the reset`; `also refuses an own-access change sent with the id in another case`), Task 2 (`refuses an own-access change sent with the id in upper case`).
2. **Сессии.** Отключение, включение и сброс пароля завершают все сессии менеджера и только его; вход, совпавший с отключением, не оживает после включения. Тесты: Task 1, Task 2 (`switching an account off signs it out at once`, `issues a new password, signs the manager out…`); Task 6, сценарий в браузере.
3. **Доступ.** Менеджер без роли `admin` получает 403 на все четыре маршрута, без сессии — 401, администратор с выданным паролем — `PASSWORD_CHANGE_REQUIRED`, запрос с чужого сайта — `CROSS_SITE_REQUEST`. Тест: Task 2. В админке раздел не виден и не открывается. Тест: Task 4.
4. **Секреты.** Пароль только в ответе, в журнале нет ни почты, ни пароля; хеша нет в ответах. Тесты: Task 1, Task 2.
5. **Выданный пароль в админке** показывается один раз и не теряется: ни Esc, ни крестик, ни неудачное обновление списка не закрывают окно, пока идёт запрос — тоже; после выхода пароля нет и в кеше. Тесты: Task 5 (`keeps a password shown once from being closed…`, `cannot be closed while the account is being opened…`, `shows the password at once even when the list refresh after it hangs`), Task 3 (кеш мутаций очищается при 401).
6. **Перенесённое из части 5:** любой 401 сначала отменяет идущий запрос «кто я»; переход после обязательной смены пароля выводится из данных; ответ прокси 5xx — «Сервер сейчас не отвечает»; отмена запроса остаётся отменой. Тесты: Task 3.

---

### Task 1: Правила учётных записей в backend


Схемы и коды ошибок раздела в контрактах; поиск, список, вставка с готовым хешем, изменение, запись выданного пароля и условная замена пароля в `ManagersService`; смена пароля менеджером не отменяет сброс; `SessionsService.revokeAll`; `ManagerAccountsService` с правилами; `@Roles` требует хотя бы одну роль; имя в `create-admin` проверяется общей схемой.

**Files:**
- Create: `packages/contracts/src/managers.ts`
- Test: `packages/contracts/src/managers.spec.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл)
- Modify: `apps/api/src/managers/managers.service.ts` (весь файл: `setPassword` заменён на `replacePassword`)
- Modify: `apps/api/src/auth/auth.service.ts` (весь файл: условная замена пароля)
- Modify: `apps/api/src/managers/create-admin.ts` (весь файл: `ManagerNameSchema`)
- Modify: `apps/api/src/auth/sessions.service.ts` (весь файл: `revokeAll`)
- Modify: `apps/api/src/auth/auth.decorators.ts` (весь файл: `Roles` с непустым списком)
- Create: `apps/api/src/managers/manager-accounts.service.ts`
- Create: `apps/api/src/managers/managers.module.ts`
- Modify: `apps/api/src/web.module.ts` (весь файл: `ManagersModule`)
- Test: `apps/api/test/manager-accounts.int-spec.ts`
- Test: `apps/api/test/auth-storage.int-spec.ts` (весь файл)

**Interfaces:**
- Consumes (части 2–3): `managers`, `managerSessions`, `withTransaction`, `DATABASE_POOL`, `hashPassword`, `generatePassword`, `isUniqueViolation`, `ManagerEmailTakenError`, `AuthModule` (экспортирует `ManagersService`, `SessionsService`); тестовые `createTestManager`, `signIn`, `createDatabase`, `runMigrations`, `createLogCapture`.
- Produces:
  - контракты: `MANAGER_NAME_MAX_LENGTH`, `ManagerNameSchema`, `ManagerSchema` / `Manager`, `ManagerListResponseSchema`, `CreateManagerRequestSchema`, `CreateManagerResponseSchema`, `UpdateManagerRequestSchema` (хотя бы одно поле), `UpdateManagerResponseSchema`, `ResetPasswordResponseSchema`, `IssuedPasswordSchema`, `ManagersErrorCode`;
  - `ManagersService`: `findById(id, executor?)`, `list()`, `insert({ email, name, role, passwordHash }, executor?)` (`create` — через него), `update(id, change, executor?)`, `setIssuedPasswordHash(id, hash, executor?)`, `replacePassword(id, expectedHash, newHash, executor?) → boolean` (вместо `setPassword`); тип `ManagerChange`;
  - `AuthService.changePassword`: новый хеш до транзакции, `replacePassword` с хешем, против которого сверяли; не заменил — `'invalid-current-password'` и строка `password change refused` с `reason: 'reset_meanwhile'`;
  - `SessionsService.revokeAll(managerId, executor?) → number`;
  - `ManagerAccountsService`: `create(actor, { email, name, role }) → { manager, temporaryPassword }`, `update(actor, id, change) → Manager`, `resetPassword(actor, id) → { temporaryPassword }` — все три под `MANAGER_ACCESS_LOCK_SQL` с повторной проверкой администратора; ошибки `ManagerNotFoundError`, `OwnAccessChangeError`, `OwnPasswordResetError`, `ActorNotAdminError`; `MANAGER_ACCESS_LOCK_SQL`;
  - `ManagersModule` (пока только сервис; контроллер — Task 2), подключён в `WebModule`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `packages/contracts/src/managers.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CreateManagerRequestSchema,
  MANAGER_NAME_MAX_LENGTH,
  ManagerSchema,
  UpdateManagerRequestSchema,
} from './managers.js';

describe('CreateManagerRequestSchema', () => {
  it('trims the email and the name', () => {
    const parsed = CreateManagerRequestSchema.parse({
      email: ' Ana@Example.com ',
      name: '  Анна Иванова ',
      role: 'manager',
    });

    expect(parsed).toEqual({ email: 'Ana@Example.com', name: 'Анна Иванова', role: 'manager' });
  });

  it.each([
    ['an unknown role', { email: 'a@b.co', name: 'A', role: 'owner' }],
    ['a blank name', { email: 'a@b.co', name: '   ', role: 'manager' }],
    [
      'a name over the limit',
      { email: 'a@b.co', name: 'x'.repeat(MANAGER_NAME_MAX_LENGTH + 1), role: 'manager' },
    ],
    ['a malformed email', { email: 'a.b.co', name: 'A', role: 'manager' }],
    ['missing fields', { password: 'x'.repeat(20) }],
  ])('rejects %s', (_name, body) => {
    expect(CreateManagerRequestSchema.safeParse(body).success).toBe(false);
  });

  it('drops a password the caller tries to choose: the server always generates it', () => {
    const parsed = CreateManagerRequestSchema.parse({
      email: 'a@b.co',
      name: 'A',
      role: 'admin',
      password: 'chosen by the caller',
    });

    expect(parsed).not.toHaveProperty('password');
  });
});

describe('UpdateManagerRequestSchema', () => {
  it.each([
    [{ name: 'Б' }],
    [{ role: 'admin' }],
    [{ active: false }],
    [{ name: 'Б', role: 'manager', active: true }],
  ])('accepts %j', (body) => {
    expect(UpdateManagerRequestSchema.safeParse(body).success).toBe(true);
  });

  it.each([
    ['an empty body', {}],
    ['only unknown fields', { email: 'new@b.co' }],
    ['a blank name', { name: ' ' }],
    ['active as a string', { active: 'false' }],
  ])('rejects %s', (_name, body) => {
    expect(UpdateManagerRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('ManagerSchema', () => {
  it('takes the shape the API sends', () => {
    const manager = {
      id: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
      email: 'ana@example.com',
      name: 'Анна',
      role: 'manager',
      active: true,
      mustChangePassword: false,
      createdAt: '2026-10-07T09:30:00.000Z',
    };

    expect(ManagerSchema.parse(manager)).toEqual(manager);
  });
});
```

Создайте `apps/api/test/manager-accounts.int-spec.ts`:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { verifyPassword } from '../src/auth/password.js';
import { SessionsService } from '../src/auth/sessions.service.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers, managerSessions } from '../src/db/schema.js';
import { AuthService } from '../src/auth/auth.service.js';
import {
  ActorNotAdminError,
  MANAGER_ACCESS_LOCK_SQL,
  ManagerAccountsService,
  ManagerNotFoundError,
  OwnAccessChangeError,
  OwnPasswordResetError,
} from '../src/managers/manager-accounts.service.js';
import { ManagerEmailTakenError, ManagersService } from '../src/managers/managers.service.js';
import { createTestManager, signIn } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { createLogCapture } from './support/log-capture.js';

const UNKNOWN_ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

/**
 * The rules about administrators count every account in the database, so this file works in a
 * database of its own and empties the accounts before each test.
 */
describe('manager accounts', () => {
  const log = createLogCapture();
  let database: { name: string; url: string };
  let app: NestFastifyApplication;
  let db: Db;
  let accounts: ManagerAccountsService;

  beforeAll(async () => {
    database = await createDatabase(inject('adminUrl'), 'amin_test');
    await runMigrations(database.url);
    app = await createTestApp({
      databaseUrl: database.url,
      logLevel: 'info',
      logDestination: log.destination,
    });
    db = app.get<Db>(DATABASE);
    accounts = app.get(ManagerAccountsService);
  });

  afterAll(async () => {
    // Guarded: if beforeAll failed half-way, the database must still go.
    await app?.close();
    if (database !== undefined) await dropDatabase(inject('adminUrl'), database.name);
  });

  beforeEach(async () => {
    await db.delete(managers);
  });

  const sessionCount = async (managerId: string) =>
    (await db.select().from(managerSessions).where(eq(managerSessions.managerId, managerId)))
      .length;

  describe('create', () => {
    it('opens an account with a generated password that must be replaced at first sign-in', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });

      const { manager, temporaryPassword } = await accounts.create(admin, {
        email: 'Ana@Example.com',
        name: 'Анна',
        role: 'manager',
      });

      expect(manager).toMatchObject({
        email: 'Ana@Example.com',
        name: 'Анна',
        role: 'manager',
        active: true,
        mustChangePassword: true,
      });
      expect(temporaryPassword.length).toBeGreaterThanOrEqual(12);
      expect(manager.passwordHash).not.toContain(temporaryPassword);
      await expect(verifyPassword(temporaryPassword, manager.passwordHash)).resolves.toBe(true);
    });

    it('refuses an email that another account has in any case', async () => {
      const { manager: admin } = await createTestManager(app, {
        role: 'admin',
        email: 'ana@example.com',
      });

      await expect(
        accounts.create(admin, { email: 'ANA@example.com', name: 'Анна', role: 'manager' }),
      ).rejects.toBeInstanceOf(ManagerEmailTakenError);
    });

    it('logs who opened which account, without the email or the password', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });

      const { manager, temporaryPassword } = await accounts.create(admin, {
        email: 'ana@example.com',
        name: 'Анна',
        role: 'admin',
      });

      const entry = log.entries().findLast((e) => e.msg === 'manager created');
      expect(entry).toMatchObject({ actorId: admin.id, managerId: manager.id, role: 'admin' });
      const text = JSON.stringify(log.entries());
      expect(text).not.toContain('ana@example.com');
      expect(text).not.toContain(temporaryPassword);
    });
  });

  describe('list', () => {
    it('lists active accounts first, then by name regardless of case', async () => {
      await createTestManager(app, { email: 'b@example.com' });
      const ids = await Promise.all(
        [
          ['борис', true],
          ['Анна', false],
          ['Вера', true],
          ['алла', true],
        ].map(async ([name, active], i) => {
          const { manager } = await createTestManager(app, {
            email: `m${i}@example.com`,
            active: active as boolean,
          });
          await db
            .update(managers)
            .set({ name: name as string })
            .where(eq(managers.id, manager.id));
          return manager.id;
        }),
      );
      await db.delete(managers).where(eq(managers.email, 'b@example.com'));

      const listed = await app.get(ManagersService).list();

      expect(listed.map((m) => m.name)).toEqual(['алла', 'борис', 'Вера', 'Анна']);
      expect(new Set(listed.map((m) => m.id))).toEqual(new Set(ids));
    });
  });

  describe('update', () => {
    it('renames an account and leaves its sessions alone', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });
      const target = await signIn(app);

      const updated = await accounts.update(admin, target.manager.id, { name: 'Новое имя' });

      expect(updated.name).toBe('Новое имя');
      expect(await sessionCount(target.manager.id)).toBe(1);
    });

    it('changes the role, which the next request of that manager already sees', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });
      const target = await signIn(app);

      await accounts.update(admin, target.manager.id, { role: 'admin' });

      const active = await app.get(SessionsService).findActive(target.token);
      expect(active?.manager.role).toBe('admin');
    });

    it('switching an account off ends all of its sessions, and only its own', async () => {
      const admin = await signIn(app, { role: 'admin' });
      const target = await signIn(app);
      await app.get(SessionsService).create(target.manager.id, {});

      const updated = await accounts.update(admin.manager, target.manager.id, { active: false });

      expect(updated.active).toBe(false);
      expect(await sessionCount(target.manager.id)).toBe(0);
      expect(await sessionCount(admin.manager.id)).toBe(1);
      const entry = log.entries().findLast((e) => e.msg === 'manager updated');
      expect(entry).toMatchObject({
        actorId: admin.manager.id,
        managerId: target.manager.id,
        fields: ['active'],
        revokedSessions: 2,
      });
    });

    it('switching an account back on does not bring its old sessions back', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });
      const target = await signIn(app);
      await accounts.update(admin, target.manager.id, { active: false });

      await accounts.update(admin, target.manager.id, { active: true });

      await expect(app.get(SessionsService).findActive(target.token)).resolves.toBeUndefined();
    });

    it('refuses an administrator who changes their own role or switches themselves off', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });
      await createTestManager(app, { role: 'admin' });

      await expect(accounts.update(admin, admin.id, { role: 'manager' })).rejects.toBeInstanceOf(
        OwnAccessChangeError,
      );
      await expect(accounts.update(admin, admin.id, { active: false })).rejects.toBeInstanceOf(
        OwnAccessChangeError,
      );
    });

    it('lets an administrator rename themselves and repeat their own role', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });

      const updated = await accounts.update(admin, admin.id, {
        name: 'Админ',
        role: 'admin',
        active: true,
      });

      expect(updated).toMatchObject({ name: 'Админ', role: 'admin', active: true });
    });

    it('refuses an administrator who lost the role after the request arrived, and logs it', async () => {
      const { manager: actor } = await createTestManager(app, { role: 'admin' });
      const target = await signIn(app);
      // Another administrator took the role away; this request had already passed the guards.
      await db.update(managers).set({ role: 'manager' }).where(eq(managers.id, actor.id));

      await expect(
        accounts.create(actor, { email: 'x@example.com', name: 'X', role: 'admin' }),
      ).rejects.toBeInstanceOf(ActorNotAdminError);
      await expect(
        accounts.update(actor, target.manager.id, { role: 'admin' }),
      ).rejects.toBeInstanceOf(ActorNotAdminError);
      await expect(accounts.resetPassword(actor, target.manager.id)).rejects.toBeInstanceOf(
        ActorNotAdminError,
      );

      const all = await db.select().from(managers);
      expect(all).toHaveLength(2);
      expect(all.find((m) => m.id === target.manager.id)?.role).toBe('manager');
      expect(await sessionCount(target.manager.id)).toBe(1);
      expect(log.entries().findLast((e) => e.msg === 'manager change refused')).toMatchObject({
        actorId: actor.id,
        managerId: target.manager.id,
        action: 'reset_password',
        reason: 'ActorNotAdminError',
      });
    });

    it('refuses an administrator who was switched off after the request arrived', async () => {
      const { manager: actor } = await createTestManager(app, { role: 'admin' });
      const target = await signIn(app);
      await db.update(managers).set({ active: false }).where(eq(managers.id, actor.id));

      await expect(accounts.update(actor, target.manager.id, { name: 'X' })).rejects.toBeInstanceOf(
        ActorNotAdminError,
      );
    });

    it('also refuses an own-access change sent with the id in another case', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });

      await expect(
        accounts.update(admin, admin.id.toUpperCase(), { active: false }),
      ).rejects.toBeInstanceOf(OwnAccessChangeError);
      expect(log.entries().findLast((e) => e.msg === 'manager change refused')).toMatchObject({
        action: 'update',
        reason: 'OwnAccessChangeError',
      });
      await expect(accounts.resetPassword(admin, admin.id.toUpperCase())).rejects.toBeInstanceOf(
        OwnPasswordResetError,
      );
    });

    it('switching an account on ends any session opened while it was off', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });
      const target = await signIn(app);
      await accounts.update(admin, target.manager.id, { active: false });
      // A sign-in that checked the account just before it was switched off, finishing after.
      await app.get(SessionsService).create(target.manager.id, {});

      await accounts.update(admin, target.manager.id, { active: true });

      expect(await sessionCount(target.manager.id)).toBe(0);
    });

    it('lets an administrator go while another active one remains', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });
      const { manager: other } = await createTestManager(app, { role: 'admin' });

      const updated = await accounts.update(admin, other.id, { role: 'manager' });

      expect(updated.role).toBe('manager');
    });

    it('waits for a change of access in progress and judges by its outcome', async () => {
      const { manager: first } = await createTestManager(app, { role: 'admin' });
      const { manager: second } = await createTestManager(app, { role: 'admin' });
      // `first` demotes `second`, in progress: it holds the lock and has written the change.
      const other = await app.get<pg.Pool>(DATABASE_POOL).connect();
      let committed = false;
      try {
        await other.query('BEGIN');
        await other.query(MANAGER_ACCESS_LOCK_SQL);
        await other.query(`UPDATE managers SET role = 'manager' WHERE id = $1`, [second.id]);

        // Meanwhile `second` demotes `first`: it must wait, then see that it is no longer an admin.
        let settled = false;
        const demoteFirst = accounts.update(second, first.id, { role: 'manager' });
        void demoteFirst.then(
          () => (settled = true),
          () => (settled = true),
        );
        await new Promise((resolve) => setTimeout(resolve, 200));
        expect(settled).toBe(false);

        await other.query('COMMIT');
        committed = true;
        await expect(demoteFirst).rejects.toBeInstanceOf(ActorNotAdminError);
      } finally {
        // Never return a connection to the pool inside a transaction that holds the lock.
        if (!committed) await other.query('ROLLBACK').catch(() => undefined);
        other.release();
      }
      const admins = await db.select().from(managers).where(eq(managers.role, 'admin'));
      expect(admins.map((m) => m.id)).toEqual([first.id]);
    });

    it('answers an unknown account as not found', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });

      await expect(accounts.update(admin, UNKNOWN_ID, { name: 'X' })).rejects.toBeInstanceOf(
        ManagerNotFoundError,
      );
      await expect(accounts.update(admin, UNKNOWN_ID, { active: false })).rejects.toBeInstanceOf(
        ManagerNotFoundError,
      );
    });
  });

  describe('resetPassword', () => {
    it('issues a new password that must be replaced, and ends every session of the manager', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });
      const target = await signIn(app);
      await app.get(SessionsService).create(target.manager.id, {});

      const { temporaryPassword } = await accounts.resetPassword(admin, target.manager.id);

      const [stored] = await db.select().from(managers).where(eq(managers.id, target.manager.id));
      expect(stored!.mustChangePassword).toBe(true);
      await expect(verifyPassword(temporaryPassword, stored!.passwordHash)).resolves.toBe(true);
      await expect(verifyPassword(target.password, stored!.passwordHash)).resolves.toBe(false);
      expect(await sessionCount(target.manager.id)).toBe(0);
      const entry = log.entries().findLast((e) => e.msg === 'manager password reset');
      expect(entry).toMatchObject({
        actorId: admin.id,
        managerId: target.manager.id,
        revokedSessions: 2,
      });
      expect(JSON.stringify(log.entries())).not.toContain(temporaryPassword);
    });

    it('stands against a password change that checked the old password before the reset', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });
      const target = await signIn(app);
      // The manager's change request has loaded the account (with the old hash) and checked the
      // current password; then the administrator resets the password before it writes.
      const loadedBeforeReset = { manager: target.manager, session: target.session };
      const { temporaryPassword } = await accounts.resetPassword(admin, target.manager.id);

      const result = await app
        .get(AuthService)
        .changePassword(loadedBeforeReset, target.password, 'chosen after the reset', '192.0.2.10');

      expect(result).toBe('invalid-current-password');
      const [stored] = await db.select().from(managers).where(eq(managers.id, target.manager.id));
      await expect(verifyPassword(temporaryPassword, stored!.passwordHash)).resolves.toBe(true);
      expect(stored!.mustChangePassword).toBe(true);
    });

    it('refuses an administrator who resets their own password', async () => {
      const admin = await signIn(app, { role: 'admin' });

      await expect(accounts.resetPassword(admin.manager, admin.manager.id)).rejects.toBeInstanceOf(
        OwnPasswordResetError,
      );
      expect(await sessionCount(admin.manager.id)).toBe(1);
    });

    it('answers an unknown account as not found', async () => {
      const { manager: admin } = await createTestManager(app, { role: 'admin' });

      await expect(accounts.resetPassword(admin, UNKNOWN_ID)).rejects.toBeInstanceOf(
        ManagerNotFoundError,
      );
    });
  });
});
```

Замените содержимое `apps/api/test/auth-storage.int-spec.ts` целиком на:

```ts
import { createHash, randomBytes } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LOGIN_WINDOW_MS,
  LoginAttemptsService,
  MAX_FAILURES_PER_EMAIL,
  MAX_FAILURES_PER_IP,
} from '../src/auth/login-attempts.service.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import {
  SESSION_ABSOLUTE_MS,
  SESSION_IDLE_MS,
  SESSION_TOUCH_INTERVAL_MS,
  SessionsService,
} from '../src/auth/sessions.service.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { loginAttempts, managerSessions, managers } from '../src/db/schema.js';
import { ManagerEmailTakenError, ManagersService } from '../src/managers/managers.service.js';
import { createTestApp } from './support/create-test-app.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
/** Test files share one database per run: addresses carry a prefix of this file's own. */
const runId = randomBytes(3).toString('hex');
let counter = 0;
const uniqueEmail = (): string => `storage-${runId}-${(counter += 1)}@example.com`;

describe('authentication storage', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let managersService: ManagersService;
  let sessions: SessionsService;
  let attempts: LoginAttemptsService;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    managersService = app.get(ManagersService);
    sessions = app.get(SessionsService);
    attempts = app.get(LoginAttemptsService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('ManagersService', () => {
    it('creates a manager with a hashed password who must change it at first login', async () => {
      const email = uniqueEmail();

      const manager = await managersService.create({
        email,
        name: 'Ana',
        password: 'issued-password-1',
        role: 'manager',
      });

      expect(manager).toMatchObject({ email, name: 'Ana', role: 'manager', active: true });
      expect(manager.mustChangePassword).toBe(true);
      expect(manager.passwordHash.startsWith('scrypt$')).toBe(true);
      await expect(verifyPassword('issued-password-1', manager.passwordHash)).resolves.toBe(true);
    });

    it('finds a manager by email regardless of case', async () => {
      const email = uniqueEmail();
      const created = await managersService.create({
        email: email.toUpperCase(),
        name: 'Ana',
        password: 'issued-password-1',
        role: 'admin',
      });

      const found = await managersService.findByEmail(email);

      expect(found?.id).toBe(created.id);
      expect(found?.email).toBe(email.toUpperCase());
      await expect(managersService.findByEmail('nobody@example.com')).resolves.toBeUndefined();
    });

    it('refuses a second account with the same email in another case', async () => {
      const email = uniqueEmail();
      await managersService.create({ email, name: 'A', password: 'issued-pw-1', role: 'manager' });

      await expect(
        managersService.create({
          email: email.toUpperCase(),
          name: 'B',
          password: 'issued-pw-2',
          role: 'manager',
        }),
      ).rejects.toBeInstanceOf(ManagerEmailTakenError);
    });

    it('replaces the password and clears the must-change flag', async () => {
      const manager = await managersService.create({
        email: uniqueEmail(),
        name: 'Ana',
        password: 'issued-password-1',
        role: 'manager',
      });

      const replaced = await managersService.replacePassword(
        manager.id,
        manager.passwordHash,
        await hashPassword('chosen-password-22'),
      );

      expect(replaced).toBe(true);
      const [updated] = await db.select().from(managers).where(eq(managers.id, manager.id));
      expect(updated?.mustChangePassword).toBe(false);
      await expect(verifyPassword('chosen-password-22', updated!.passwordHash)).resolves.toBe(true);
      await expect(verifyPassword('issued-password-1', updated!.passwordHash)).resolves.toBe(false);
    });

    it('keeps a password that changed after the current one was checked', async () => {
      const manager = await managersService.create({
        email: uniqueEmail(),
        name: 'Ana',
        password: 'issued-password-1',
        role: 'manager',
      });
      const resetHash = await hashPassword('reset-by-admin-33');
      await db.update(managers).set({ passwordHash: resetHash }).where(eq(managers.id, manager.id));

      const replaced = await managersService.replacePassword(
        manager.id,
        manager.passwordHash,
        await hashPassword('chosen-password-22'),
      );

      expect(replaced).toBe(false);
      const [stored] = await db.select().from(managers).where(eq(managers.id, manager.id));
      expect(stored?.passwordHash).toBe(resetHash);
    });
  });

  describe('SessionsService', () => {
    const createManager = () =>
      managersService.create({
        email: uniqueEmail(),
        name: 'Ana',
        password: 'issued-password-1',
        role: 'manager',
      });

    it('stores only the hash of the token and sets the idle expiry', async () => {
      const manager = await createManager();
      const before = Date.now();

      const { token, session } = await sessions.create(manager.id, {
        ip: '203.0.113.7',
        userAgent: 'vitest',
      });

      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(session.tokenHash).toBe(sha256(token));
      expect(session.managerId).toBe(manager.id);
      expect(session.ip).toBe('203.0.113.7');
      expect(session.userAgent).toBe('vitest');
      expect(session.expiresAt.getTime()).toBeGreaterThanOrEqual(before + SESSION_IDLE_MS);
      expect(session.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + SESSION_IDLE_MS);
    });

    it('finds an active session by its token together with its manager', async () => {
      const manager = await createManager();
      const { token, session } = await sessions.create(manager.id, {});

      const found = await sessions.findActive(token);

      expect(found?.session.id).toBe(session.id);
      expect(found?.manager.id).toBe(manager.id);
      expect(found?.manager.email).toBe(manager.email);
      await expect(sessions.findActive('no-such-token')).resolves.toBeUndefined();
    });

    it('ignores an expired session', async () => {
      const manager = await createManager();
      const { token, session } = await sessions.create(manager.id, {});
      await db
        .update(managerSessions)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(managerSessions.id, session.id));

      await expect(sessions.findActive(token)).resolves.toBeUndefined();
    });

    it('ignores a session older than the absolute limit, whatever its expiry says', async () => {
      const manager = await createManager();
      const { token, session } = await sessions.create(manager.id, {});
      await db
        .update(managerSessions)
        .set({ createdAt: new Date(Date.now() - SESSION_ABSOLUTE_MS - DAY_MS) })
        .where(eq(managerSessions.id, session.id));

      await expect(sessions.findActive(token)).resolves.toBeUndefined();
    });

    it('ignores the sessions of a deactivated manager', async () => {
      const manager = await createManager();
      const { token } = await sessions.create(manager.id, {});
      await db.update(managers).set({ active: false }).where(eq(managers.id, manager.id));

      await expect(sessions.findActive(token)).resolves.toBeUndefined();
    });

    it('extends a session on use, at most once per interval', async () => {
      const manager = await createManager();
      const { session } = await sessions.create(manager.id, {});

      await expect(sessions.touch(session)).resolves.toBeUndefined();

      const lastSeenAt = new Date(Date.now() - SESSION_TOUCH_INTERVAL_MS - MINUTE_MS);
      await db
        .update(managerSessions)
        .set({ lastSeenAt, expiresAt: new Date(Date.now() + DAY_MS) })
        .where(eq(managerSessions.id, session.id));
      const stale = { ...session, lastSeenAt, expiresAt: new Date(Date.now() + DAY_MS) };

      const extended = await sessions.touch(stale);

      expect(extended?.getTime()).toBeGreaterThan(Date.now() + SESSION_IDLE_MS - MINUTE_MS);
      const [row] = await db
        .select()
        .from(managerSessions)
        .where(eq(managerSessions.id, session.id));
      expect(row?.expiresAt).toEqual(extended);
      expect(row!.lastSeenAt.getTime()).toBeGreaterThan(lastSeenAt.getTime());
    });

    it('never extends a session past the absolute limit', async () => {
      const manager = await createManager();
      const { session } = await sessions.create(manager.id, {});
      const createdAt = new Date(Date.now() - SESSION_ABSOLUTE_MS + DAY_MS);
      const lastSeenAt = new Date(Date.now() - SESSION_TOUCH_INTERVAL_MS - MINUTE_MS);
      await db
        .update(managerSessions)
        .set({ createdAt, lastSeenAt })
        .where(eq(managerSessions.id, session.id));

      const extended = await sessions.touch({ ...session, createdAt, lastSeenAt });

      expect(extended).toEqual(new Date(createdAt.getTime() + SESSION_ABSOLUTE_MS));
    });

    it('revokes one session, and all other sessions of a manager', async () => {
      const manager = await createManager();
      const first = await sessions.create(manager.id, {});
      const second = await sessions.create(manager.id, {});
      const third = await sessions.create(manager.id, {});

      await sessions.revoke(third.session.id);
      await expect(sessions.findActive(third.token)).resolves.toBeUndefined();

      await expect(sessions.revokeOthers(manager.id, first.session.id)).resolves.toBe(1);
      await expect(sessions.findActive(first.token)).resolves.toBeDefined();
      await expect(sessions.findActive(second.token)).resolves.toBeUndefined();
    });
  });

  describe('LoginAttemptsService', () => {
    // This file's addresses live in 198.51.100.0/24; the other test files use other blocks, so
    // the per-address limit never adds up across files (they share one database per run).
    let lastAddress = 0;
    const freshAddress = (): string => `198.51.100.${(lastAddress += 1)}`;
    const insertFailures = async (
      count: number,
      fields: { email?: string; ip?: string; ageMs?: number; succeeded?: boolean },
    ): Promise<void> => {
      const rows = Array.from({ length: count }, (_, i) => ({
        email: fields.email ?? `someone${i}@example.com`,
        ip: fields.ip ?? freshAddress(),
        succeeded: fields.succeeded ?? false,
        createdAt: new Date(Date.now() - (fields.ageMs ?? 0)),
      }));
      await db.insert(loginAttempts).values(rows);
    };

    it('reserves an attempt as a failure, with the email lower-cased, until it is marked a success', async () => {
      const email = uniqueEmail();
      const ip = freshAddress();

      const reserved = await attempts.reserve(email.toUpperCase(), ip);

      expect(reserved.locked).toBe(false);
      const rows = await db.select().from(loginAttempts).where(eq(loginAttempts.email, email));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ ip, succeeded: false });

      if (!reserved.locked) await attempts.markSucceeded(reserved.attemptId);
      const [row] = await db.select().from(loginAttempts).where(eq(loginAttempts.email, email));
      expect(row?.succeeded).toBe(true);
    });

    it('locks an email after the limit of failures within the window, counting case-insensitively, and records nothing for a locked attempt', async () => {
      const email = uniqueEmail();
      await insertFailures(MAX_FAILURES_PER_EMAIL - 1, { email });

      await expect(attempts.reserve(email, freshAddress())).resolves.toMatchObject({
        locked: false,
      });
      await expect(attempts.reserve(email.toUpperCase(), freshAddress())).resolves.toEqual({
        locked: true,
      });

      const rows = await db.select().from(loginAttempts).where(eq(loginAttempts.email, email));
      expect(rows).toHaveLength(MAX_FAILURES_PER_EMAIL);
    });

    it('locks an address after the limit of failures across any emails', async () => {
      const ip = freshAddress();
      await insertFailures(MAX_FAILURES_PER_IP - 1, { ip });

      await expect(attempts.reserve(uniqueEmail(), ip)).resolves.toMatchObject({ locked: false });
      await expect(attempts.reserve(uniqueEmail(), ip)).resolves.toEqual({ locked: true });
    });

    it('does not count failures older than the window, nor successes', async () => {
      const email = uniqueEmail();
      await insertFailures(MAX_FAILURES_PER_EMAIL, { email, ageMs: LOGIN_WINDOW_MS + MINUTE_MS });
      await insertFailures(MAX_FAILURES_PER_EMAIL, { email, succeeded: true });

      await expect(attempts.reserve(email, freshAddress())).resolves.toMatchObject({
        locked: false,
      });
    });

    it('holds the limit against concurrent attempts: a burst reserves exactly the limit', async () => {
      const email = uniqueEmail();

      const results = await Promise.all(
        Array.from({ length: MAX_FAILURES_PER_EMAIL * 2 }, () =>
          attempts.reserve(email, freshAddress()),
        ),
      );

      expect(results.filter((r) => !r.locked)).toHaveLength(MAX_FAILURES_PER_EMAIL);
      expect(results.filter((r) => r.locked)).toHaveLength(MAX_FAILURES_PER_EMAIL);
      const rows = await db.select().from(loginAttempts).where(eq(loginAttempts.email, email));
      expect(rows).toHaveLength(MAX_FAILURES_PER_EMAIL);
    });
  });
});
```

Тесты считают учётные записи базы (кто администратор), поэтому файл работает в собственной базе и очищает учётные записи перед каждым тестом. Тест блокировки сам держит её в открытой транзакции: без блокировки в сервисе он падает (проверено).

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `managers.spec.ts` не загружается (`Cannot find module './managers.js'`), `manager-accounts.int-spec.ts` — тоже (`Cannot find module '../src/managers/manager-accounts.service.js'`); в `auth-storage.int-spec.ts` падают `replaces the password and clears the must-change flag` и `keeps a password that changed after the current one was checked` (`TypeError: managersService.replacePassword is not a function`). Строки `Test Files  3 failed | 36 passed (39)` и `Tests  2 failed | 392 passed (394)`.

- [ ] **Step 3: Написать реализацию**

Создайте `packages/contracts/src/managers.ts`:

```ts
import * as z from 'zod';
import { EmailSchema, ManagerRoleSchema } from './auth.js';

/** A display name: trimmed, one to MANAGER_NAME_MAX_LENGTH characters. */
export const MANAGER_NAME_MAX_LENGTH = 100;
export const ManagerNameSchema = z.string().trim().min(1).max(MANAGER_NAME_MAX_LENGTH);

/** A manager account as the «Менеджеры» section shows it. Never the password hash. */
export const ManagerSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  role: ManagerRoleSchema,
  /** False: the account cannot sign in, and none of its sessions works. */
  active: z.boolean(),
  /** True until the manager replaces the password an administrator issued. */
  mustChangePassword: z.boolean(),
  /** ISO 8601 with time zone. */
  createdAt: z.iso.datetime({ offset: true }),
});
export type Manager = z.infer<typeof ManagerSchema>;

/** Response of `GET /api/managers`: every account, active ones first, then by name. */
export const ManagerListResponseSchema = z.object({
  managers: z.array(ManagerSchema),
});
export type ManagerListResponse = z.infer<typeof ManagerListResponseSchema>;

/** Body of `POST /api/managers`. The password is generated by the server. */
export const CreateManagerRequestSchema = z.object({
  email: EmailSchema,
  name: ManagerNameSchema,
  role: ManagerRoleSchema,
});
export type CreateManagerRequest = z.infer<typeof CreateManagerRequestSchema>;

/**
 * Response of `POST /api/managers` and `POST /api/managers/:id/password-reset`: the issued
 * password in clear — the only time it exists outside the manager's head. The manager must
 * replace it at first sign-in.
 */
export const IssuedPasswordSchema = z.string().min(1);
export const CreateManagerResponseSchema = z.object({
  manager: ManagerSchema,
  temporaryPassword: IssuedPasswordSchema,
});
export type CreateManagerResponse = z.infer<typeof CreateManagerResponseSchema>;

/** Body of `PATCH /api/managers/:id`: any of the fields, at least one. */
export const UpdateManagerRequestSchema = z
  .object({
    name: ManagerNameSchema.optional(),
    role: ManagerRoleSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine(
    (body) => body.name !== undefined || body.role !== undefined || body.active !== undefined,
    { message: 'Nothing to change' },
  );
export type UpdateManagerRequest = z.infer<typeof UpdateManagerRequestSchema>;

/** Response of `PATCH /api/managers/:id`. */
export const UpdateManagerResponseSchema = z.object({ manager: ManagerSchema });
export type UpdateManagerResponse = z.infer<typeof UpdateManagerResponseSchema>;

/** Response of `POST /api/managers/:id/password-reset`. */
export const ResetPasswordResponseSchema = z.object({ temporaryPassword: IssuedPasswordSchema });
export type ResetPasswordResponse = z.infer<typeof ResetPasswordResponseSchema>;

/** `code` values of ApiError the «Менеджеры» routes answer with. The admin panel translates by code. */
export const ManagersErrorCode = {
  /** 409: another account already has this email (compared without regard to case). */
  emailTaken: 'MANAGER_EMAIL_TAKEN',
  /** 404: no account with this id. */
  notFound: 'MANAGER_NOT_FOUND',
  /** 403: an administrator cannot change their own role or switch themselves off. */
  ownAccess: 'CANNOT_CHANGE_OWN_ACCESS',
  /** 403: an administrator replaces their own password in `POST /api/auth/password`. */
  ownPassword: 'CANNOT_RESET_OWN_PASSWORD',
} as const;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './auth.js';
export * from './errors.js';
export * from './health.js';
export * from './managers.js';
```

Замените содержимое `apps/api/src/managers/managers.service.ts` целиком на:

```ts
import type { ManagerRole } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { hashPassword } from '../auth/password.js';
import { type Db, type Tx } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { isUniqueViolation } from '../db/errors.js';
import { type Manager, managers } from '../db/schema.js';

/** The unique index on lower(email): `managers_email_lower_key`. */
const EMAIL_UNIQUE_INDEX = 'managers_email_lower_key';

export class ManagerEmailTakenError extends Error {
  override readonly name = 'ManagerEmailTakenError';
  constructor() {
    super('A manager with this email already exists');
  }
}

export interface NewManagerInput {
  email: string;
  name: string;
  /** The password as issued; stored hashed. The manager must replace it at first login. */
  password: string;
  role: ManagerRole;
}

export interface ManagerChange {
  name?: string;
  role?: ManagerRole;
  active?: boolean;
}

/** Manager accounts: lookups and the writes; the rules of who may change what live in ManagerAccountsService. */
@Injectable()
export class ManagersService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Case-insensitive, through the `lower(email)` index. */
  async findByEmail(email: string): Promise<Manager | undefined> {
    const [manager] = await this.db
      .select()
      .from(managers)
      .where(sql`lower(${managers.email}) = lower(${email})`)
      .limit(1);
    return manager;
  }

  async findById(id: string, executor: Db | Tx = this.db): Promise<Manager | undefined> {
    const [manager] = await executor.select().from(managers).where(eq(managers.id, id)).limit(1);
    return manager;
  }

  /**
   * Every account, active ones first, then by name. The team is a handful of people, so the
   * list is not paged; revisit if it ever grows past a few hundred.
   */
  async list(): Promise<Manager[]> {
    return this.db
      .select()
      .from(managers)
      .orderBy(desc(managers.active), asc(sql`lower(${managers.name})`), asc(managers.id));
  }

  /**
   * Writes the given fields; returns the updated account, or nothing when there is no such id.
   * A change of `role` or `active` goes through ManagerAccountsService only: there it is made
   * under the access lock that keeps an active administrator in place.
   */
  async update(
    managerId: string,
    change: ManagerChange,
    executor: Db | Tx = this.db,
  ): Promise<Manager | undefined> {
    const [manager] = await executor
      .update(managers)
      .set(change)
      .where(eq(managers.id, managerId))
      .returning();
    return manager;
  }

  async create(input: NewManagerInput): Promise<Manager> {
    const passwordHash = await hashPassword(input.password);
    return this.insert({ email: input.email, name: input.name, role: input.role, passwordHash });
  }

  /**
   * Stores a new account whose password is already hashed (hashing takes a quarter second and
   * must not run inside a transaction). The manager must replace the password at first sign-in.
   */
  async insert(
    account: { email: string; name: string; role: ManagerRole; passwordHash: string },
    executor: Db | Tx = this.db,
  ): Promise<Manager> {
    try {
      const [manager] = await executor.insert(managers).values(account).returning();
      return manager!;
    } catch (error) {
      if (isUniqueViolation(error, EMAIL_UNIQUE_INDEX)) throw new ManagerEmailTakenError();
      throw error;
    }
  }

  /**
   * Stores a password the manager chose (already hashed): from then on no change is required.
   * Only if the stored hash is still `expectedHash` — the one the current password was checked
   * against. Returns false when it changed in the meantime (an administrator reset it while the
   * new one was being hashed): that reset must stand. Runs on the transaction it is given, so the
   * write commits together with whatever must follow it.
   */
  async replacePassword(
    managerId: string,
    expectedHash: string,
    passwordHash: string,
    executor: Db | Tx = this.db,
  ): Promise<boolean> {
    const updated = await executor
      .update(managers)
      .set({ passwordHash, mustChangePassword: false })
      .where(and(eq(managers.id, managerId), eq(managers.passwordHash, expectedHash)))
      .returning({ id: managers.id });
    return updated.length === 1;
  }

  /**
   * Stores a password an administrator issued (already hashed: hashing takes a quarter second
   * and must not run inside a transaction): the manager must replace it at the next sign-in.
   * Returns the account, or nothing when there is no such id.
   */
  async setIssuedPasswordHash(
    managerId: string,
    passwordHash: string,
    executor: Db | Tx = this.db,
  ): Promise<Manager | undefined> {
    const [manager] = await executor
      .update(managers)
      .set({ passwordHash, mustChangePassword: true })
      .where(eq(managers.id, managerId))
      .returning();
    return manager;
  }
}
```

Замените содержимое `apps/api/src/auth/sessions.service.ts` целиком на:

```ts
import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { and, eq, gt, ne } from 'drizzle-orm';
import { type Db, type Tx } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type Manager, type ManagerSession, managers, managerSessions } from '../db/schema.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A session that is not used for this long ends. Every use moves the end forward. */
export const SESSION_IDLE_MS = 14 * DAY_MS;
/** No session lives longer than this, however busy: the manager signs in again. */
export const SESSION_ABSOLUTE_MS = 90 * DAY_MS;
/**
 * A session is extended at most this often: one UPDATE per session every ten minutes instead
 * of one per request.
 */
export const SESSION_TOUCH_INTERVAL_MS = 10 * 60 * 1000;
/** Longest `User-Agent` kept with a session; a client sends what it likes, the row stays small. */
const USER_AGENT_MAX_LENGTH = 256;

export interface SessionClient {
  ip?: string;
  userAgent?: string;
}

export interface ActiveSession {
  session: ManagerSession;
  manager: Manager;
}

/** 32 random bytes as 43 URL-safe characters: the value the cookie carries. */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** What the database stores instead of the token: a leaked table reveals no usable session. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Sessions live in the database, so any web process can check any session and a session can be
 * revoked at once (logout, password change, deactivation).
 */
@Injectable()
export class SessionsService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Opens a session and returns the token to hand to the client — the only time it exists in clear. */
  async create(
    managerId: string,
    client: SessionClient,
    now = new Date(),
  ): Promise<{ token: string; session: ManagerSession }> {
    const token = generateSessionToken();
    const [session] = await this.db
      .insert(managerSessions)
      .values({
        managerId,
        tokenHash: hashSessionToken(token),
        expiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
        lastSeenAt: now,
        ip: client.ip ?? null,
        userAgent: client.userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
      })
      .returning();
    return { token, session: session! };
  }

  /**
   * The session behind a token, with its manager — or nothing: unknown token, idle too long,
   * older than the absolute limit, or a manager who has been deactivated since.
   */
  async findActive(token: string, now = new Date()): Promise<ActiveSession | undefined> {
    const [row] = await this.db
      .select({ session: managerSessions, manager: managers })
      .from(managerSessions)
      .innerJoin(managers, eq(managers.id, managerSessions.managerId))
      .where(
        and(
          eq(managerSessions.tokenHash, hashSessionToken(token)),
          gt(managerSessions.expiresAt, now),
          gt(managerSessions.createdAt, new Date(now.getTime() - SESSION_ABSOLUTE_MS)),
          eq(managers.active, true),
        ),
      )
      .limit(1);
    return row;
  }

  /**
   * Records use of the session and moves its end forward, unless it was already recorded within
   * the last interval. Returns the new expiry when one was written.
   */
  async touch(session: ManagerSession, now = new Date()): Promise<Date | undefined> {
    if (now.getTime() - session.lastSeenAt.getTime() < SESSION_TOUCH_INTERVAL_MS) return undefined;
    const expiresAt = new Date(
      Math.min(now.getTime() + SESSION_IDLE_MS, session.createdAt.getTime() + SESSION_ABSOLUTE_MS),
    );
    await this.db
      .update(managerSessions)
      .set({ lastSeenAt: now, expiresAt })
      .where(eq(managerSessions.id, session.id));
    return expiresAt;
  }

  async revoke(sessionId: string): Promise<void> {
    await this.db.delete(managerSessions).where(eq(managerSessions.id, sessionId));
  }

  /**
   * Ends every other session of the manager (after a password change). Returns how many.
   * Runs on the transaction it is given, so it commits together with the new password.
   */
  async revokeOthers(
    managerId: string,
    keepSessionId: string,
    executor: Db | Tx = this.db,
  ): Promise<number> {
    const deleted = await executor
      .delete(managerSessions)
      .where(and(eq(managerSessions.managerId, managerId), ne(managerSessions.id, keepSessionId)))
      .returning({ id: managerSessions.id });
    return deleted.length;
  }

  /**
   * Ends every session of the manager (deactivation, a password reset by an administrator).
   * Returns how many. Runs on the transaction it is given, so it commits with the change.
   */
  async revokeAll(managerId: string, executor: Db | Tx = this.db): Promise<number> {
    const deleted = await executor
      .delete(managerSessions)
      .where(eq(managerSessions.managerId, managerId))
      .returning({ id: managerSessions.id });
    return deleted.length;
  }
}
```

Замените содержимое `apps/api/src/auth/auth.service.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import type { Manager, ManagerSession } from '../db/schema.js';
import type { AuthContext } from './auth-context.js';
import { ManagersService } from '../managers/managers.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { generatePassword, hashPassword, verifyPassword } from './password.js';
import { type SessionClient, SessionsService } from './sessions.service.js';

export type ChangePasswordResult =
  | 'changed'
  | 'invalid-current-password'
  | 'unchanged'
  /** As many wrong current passwords as the login limit allows: guessing through a stolen session. */
  | 'locked';

export type LoginResult =
  | { outcome: 'signed-in'; manager: Manager; session: ManagerSession; token: string }
  /** Unknown email, wrong password or a deactivated manager — the caller cannot tell which. */
  | { outcome: 'invalid-credentials' }
  /** The email or the address has exhausted its failures for the current window. */
  | { outcome: 'locked' };

@Injectable()
export class AuthService {
  /**
   * A hash of a password nobody knows, checked when the email is unknown: that way an unknown
   * email costs the same time as a wrong password, and the response time does not say which.
   */
  private readonly decoyHash = hashPassword(generatePassword());

  constructor(
    private readonly managers: ManagersService,
    private readonly sessions: SessionsService,
    private readonly attempts: LoginAttemptsService,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(AuthService.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Reserves the attempt first (a locked attempt is not recorded and costs no hashing), then
   * checks the password; the reservation stays a failure unless the password is right. Neither
   * the email nor the password reaches the log.
   */
  async login(email: string, password: string, client: SessionClient): Promise<LoginResult> {
    const reservation = await this.attempts.reserve(email, client.ip ?? '');
    if (reservation.locked) {
      this.logger.warn({ reason: 'locked' }, 'sign-in refused');
      return { outcome: 'locked' };
    }
    const manager = await this.managers.findByEmail(email);
    const matches = await verifyPassword(password, manager?.passwordHash ?? (await this.decoyHash));
    if (!matches || manager === undefined || !manager.active) {
      this.logger.warn({ reason: 'invalid_credentials' }, 'sign-in refused');
      return { outcome: 'invalid-credentials' };
    }
    await this.attempts.markSucceeded(reservation.attemptId);
    const { token, session } = await this.sessions.create(manager.id, client);
    this.logger.info({ managerId: manager.id }, 'manager signed in');
    return { outcome: 'signed-in', manager, session, token };
  }

  /**
   * The manager proves the current password, chooses a new one, and every other session of
   * theirs ends: whoever else held one (a stolen cookie, a shared computer) is out. Wrong
   * current passwords count like failed logins — the same limits, the same table — so a stolen
   * session cannot be used to guess the password either. The new hash and the revocation
   * commit together: a password never changes while another session survives.
   */
  async changePassword(
    auth: AuthContext,
    currentPassword: string,
    newPassword: string,
    ip: string,
  ): Promise<ChangePasswordResult> {
    const reservation = await this.attempts.reserve(auth.manager.email, ip);
    if (reservation.locked) {
      this.logger.warn({ managerId: auth.manager.id, reason: 'locked' }, 'password change refused');
      return 'locked';
    }
    if (!(await verifyPassword(currentPassword, auth.manager.passwordHash))) {
      this.logger.warn(
        { managerId: auth.manager.id, reason: 'invalid_current_password' },
        'password change refused',
      );
      return 'invalid-current-password';
    }
    await this.attempts.markSucceeded(reservation.attemptId);
    if (newPassword === currentPassword) return 'unchanged';
    // Hashed before the transaction: a quarter second of CPU must not hold a row lock.
    const passwordHash = await hashPassword(newPassword);
    const revokedSessions = await withTransaction(this.pool, async (tx) => {
      const replaced = await this.managers.replacePassword(
        auth.manager.id,
        auth.manager.passwordHash,
        passwordHash,
        tx,
      );
      return replaced ? this.sessions.revokeOthers(auth.manager.id, auth.session.id, tx) : null;
    });
    if (revokedSessions === null) {
      // The password was reset by an administrator after this request checked the current one.
      this.logger.warn(
        { managerId: auth.manager.id, reason: 'reset_meanwhile' },
        'password change refused',
      );
      return 'invalid-current-password';
    }
    this.logger.info({ managerId: auth.manager.id, revokedSessions }, 'password changed');
    return 'changed';
  }

  async logout(session: ManagerSession): Promise<void> {
    await this.sessions.revoke(session.id);
    this.logger.info({ managerId: session.managerId }, 'manager signed out');
  }
}
```

Замените содержимое `apps/api/src/managers/create-admin.ts` целиком на:

```ts
import { parseArgs } from 'node:util';
import { EmailSchema, ManagerNameSchema } from '@amin/contracts';
import * as z from 'zod';
import { generatePassword } from '../auth/password.js';
import type { Db } from '../db/client.js';
import type { Manager } from '../db/schema.js';
import { ManagersService } from './managers.service.js';

export const CREATE_ADMIN_USAGE = 'usage: create-admin --email <address> --name <name>';

const CreateAdminInputSchema = z.object({
  email: EmailSchema,
  name: ManagerNameSchema,
});
export type CreateAdminInput = z.infer<typeof CreateAdminInputSchema>;

export type ParsedArgs = { ok: true; input: CreateAdminInput } | { ok: false; message: string };

/** `--email <address> --name <name>`, validated the way the API validates them. */
export function parseCreateAdminArgs(argv: string[]): ParsedArgs {
  let values: { email?: string; name?: string };
  try {
    ({ values } = parseArgs({
      args: argv,
      options: { email: { type: 'string' }, name: { type: 'string' } },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    return { ok: false, message: `${(error as Error).message}\n${CREATE_ADMIN_USAGE}` };
  }
  const result = CreateAdminInputSchema.safeParse(values);
  if (!result.success) {
    return { ok: false, message: `${z.prettifyError(result.error)}\n${CREATE_ADMIN_USAGE}` };
  }
  return { ok: true, input: result.data };
}

/**
 * The first administrator cannot be created from the admin panel (nobody can sign in yet), so
 * a command does it. The password is generated, shown once by the command and never stored in
 * clear; the administrator replaces it at first login.
 */
export async function createAdmin(
  db: Db,
  input: CreateAdminInput,
): Promise<{ manager: Manager; password: string }> {
  const password = generatePassword();
  const manager = await new ManagersService(db).create({ ...input, password, role: 'admin' });
  return { manager, password };
}
```

Замените содержимое `apps/api/src/auth/auth.decorators.ts` целиком на:

```ts
import type { ManagerRole } from '@amin/contracts';
import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { AuthContext } from './auth-context.js';

export const IS_PUBLIC = 'auth:public';
export const ALLOW_PASSWORD_CHANGE_REQUIRED = 'auth:allowPasswordChangeRequired';
export const REQUIRED_ROLES = 'auth:roles';

/** The route needs no session: health checks, sign-in. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);

/**
 * The route stays reachable while the manager still has to replace an issued password:
 * the routes that let them do so, see who they are, and sign out.
 */
export const AllowPasswordChangeRequired = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_PASSWORD_CHANGE_REQUIRED, true);

/**
 * Only managers with one of these roles may call the route. At least one role: `@Roles()` with
 * none would read as "admins only" but let everyone through, so it does not compile.
 */
export const Roles = (
  ...roles: [ManagerRole, ...ManagerRole[]]
): MethodDecorator & ClassDecorator => SetMetadata(REQUIRED_ROLES, roles);

/** `handler(@CurrentAuth() auth: AuthContext)`: the manager and session behind the request. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const { auth } = ctx.switchToHttp().getRequest<FastifyRequest>();
    // A route that is public has no session; asking for one there is a programming error.
    if (auth === undefined) throw new Error('@CurrentAuth() used on a route without a session');
    return auth;
  },
);
```

Создайте `apps/api/src/managers/manager-accounts.service.ts`:

```ts
import type { ManagerRole } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { generatePassword, hashPassword } from '../auth/password.js';
import { SessionsService } from '../auth/sessions.service.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import type { Manager } from '../db/schema.js';
import { type ManagerChange, ManagersService } from './managers.service.js';

/** No account with this id. */
export class ManagerNotFoundError extends Error {
  override readonly name = 'ManagerNotFoundError';
  constructor() {
    super('Manager not found');
  }
}

/** An administrator tried to change their own role or to switch themselves off. */
export class OwnAccessChangeError extends Error {
  override readonly name = 'OwnAccessChangeError';
  constructor() {
    super('You cannot change your own role or switch yourself off');
  }
}

/** An administrator tried to reset their own password instead of changing it. */
export class OwnPasswordResetError extends Error {
  override readonly name = 'OwnPasswordResetError';
  constructor() {
    super('Change your own password in your profile');
  }
}

/**
 * The administrator lost the role or was switched off after this request passed the guards
 * (another administrator's change committed in between): the request must not finish.
 */
export class ActorNotAdminError extends Error {
  override readonly name = 'ActorNotAdminError';
  constructor() {
    super('This action needs another role');
  }
}

/**
 * Every action of the section takes this lock first and re-reads the administrator under it. So
 * two administrators who demote each other at the same moment are handled one after the other —
 * the second is refused, being no longer an administrator — and an administrator who has just
 * lost the role cannot finish a request already on its way. One lock for all accounts: such
 * actions are rare, and a single lock cannot deadlock.
 */
export const MANAGER_ACCESS_LOCK_SQL =
  "SELECT pg_advisory_xact_lock(hashtextextended('amin:manager-access', 0))";

export interface NewAccountInput {
  email: string;
  name: string;
  role: ManagerRole;
}

/**
 * What an administrator does in the «Менеджеры» section, with its rules: only an active
 * administrator acts (checked under the access lock, not just when the request arrived), and
 * nobody changes their own role or switches themselves off — together these keep at least one
 * active administrator at all times. A switched-off account or a reset password ends every session
 * of that manager at once. Each outcome and each refusal is logged with the ids of the
 * administrator and the account — never the email or a password.
 */
@Injectable()
export class ManagerAccountsService {
  constructor(
    private readonly managers: ManagersService,
    private readonly sessions: SessionsService,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(ManagerAccountsService.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Opens an account with a generated password, returned once; the manager replaces it at first
   * sign-in.
   */
  async create(
    actor: Manager,
    input: NewAccountInput,
  ): Promise<{ manager: Manager; temporaryPassword: string }> {
    const temporaryPassword = generatePassword();
    // Hashed before the transaction: a quarter second of CPU must not hold the lock.
    const passwordHash = await hashPassword(temporaryPassword);
    const manager = await this.underAccessLock(actor, 'create', undefined, (tx) =>
      this.managers.insert({ ...input, passwordHash }, tx),
    );
    this.logger.info(
      { actorId: actor.id, managerId: manager.id, role: manager.role },
      'manager created',
    );
    return { manager, temporaryPassword };
  }

  /**
   * Renames, changes the role, switches on or off. Switching off or on ends every session of the
   * account in the same transaction (a sign-in that raced the switch-off must not come back with
   * the account); a new role applies from the manager's next request.
   */
  async update(actor: Manager, managerId: string, change: ManagerChange): Promise<Manager> {
    const changesAccess = change.role !== undefined || change.active !== undefined;
    if (sameAccount(managerId, actor.id) && changesAccess) {
      const sameRole = change.role === undefined || change.role === actor.role;
      const staysActive = change.active === undefined || change.active;
      if (!sameRole || !staysActive) {
        this.refuse(actor, managerId, new OwnAccessChangeError(), 'update');
      }
    }
    const { manager, revokedSessions } = await this.underAccessLock(
      actor,
      'update',
      managerId,
      async (tx) => {
        const current = await this.managers.findById(managerId, tx);
        if (current === undefined) throw new ManagerNotFoundError();
        const updated = (await this.managers.update(managerId, change, tx))!;
        const switched = current.active !== updated.active;
        return {
          manager: updated,
          revokedSessions: switched ? await this.sessions.revokeAll(managerId, tx) : 0,
        };
      },
    );
    this.logger.info(
      { actorId: actor.id, managerId, fields: Object.keys(change).sort(), revokedSessions },
      'manager updated',
    );
    return manager;
  }

  /**
   * Issues a new password, returned once: the manager must replace it at the next sign-in, and
   * every session they have ends now. For a manager who forgot the password, or a suspected
   * leak. An administrator changes their own password like everyone else, knowing the current one.
   */
  async resetPassword(actor: Manager, managerId: string): Promise<{ temporaryPassword: string }> {
    if (sameAccount(managerId, actor.id)) {
      this.refuse(actor, managerId, new OwnPasswordResetError(), 'reset_password');
    }
    const temporaryPassword = generatePassword();
    // Hashed before the transaction: a quarter second of CPU must not hold the lock.
    const passwordHash = await hashPassword(temporaryPassword);
    const revokedSessions = await this.underAccessLock(
      actor,
      'reset_password',
      managerId,
      async (tx) => {
        const manager = await this.managers.setIssuedPasswordHash(managerId, passwordHash, tx);
        if (manager === undefined) throw new ManagerNotFoundError();
        return this.sessions.revokeAll(managerId, tx);
      },
    );
    this.logger.info({ actorId: actor.id, managerId, revokedSessions }, 'manager password reset');
    return { temporaryPassword };
  }

  /**
   * Runs `work` in a transaction under the access lock, after checking that the actor is still an
   * active administrator. A refusal is logged (who, which account, why) and rethrown.
   */
  private async underAccessLock<T>(
    actor: Manager,
    action: 'create' | 'update' | 'reset_password',
    managerId: string | undefined,
    work: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    try {
      return await withTransaction(this.pool, async (tx) => {
        await tx.execute(sql.raw(MANAGER_ACCESS_LOCK_SQL));
        const current = await this.managers.findById(actor.id, tx);
        if (current?.role !== 'admin' || !current.active) throw new ActorNotAdminError();
        return work(tx);
      });
    } catch (error) {
      if (isRefusal(error)) this.logRefusal(actor, managerId, error, action);
      throw error;
    }
  }

  private refuse(actor: Manager, managerId: string, error: Error, action: string): never {
    this.logRefusal(actor, managerId, error, action);
    throw error;
  }

  private logRefusal(
    actor: Manager,
    managerId: string | undefined,
    error: Error,
    action: string,
  ): void {
    this.logger.warn(
      { actorId: actor.id, managerId, action, reason: error.name },
      'manager change refused',
    );
  }
}

/** Ids compared as UUIDs: case does not matter. */
function sameAccount(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function isRefusal(error: unknown): error is Error {
  return error instanceof ManagerNotFoundError || error instanceof ActorNotAdminError;
}
```

Создайте `apps/api/src/managers/managers.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ManagerAccountsService } from './manager-accounts.service.js';

/** The «Менеджеры» section: accounts and roles, for administrators. */
@Module({
  imports: [AuthModule],
  providers: [ManagerAccountsService],
})
export class ManagersModule {}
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
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  39 passed (39)` и `Tests  431 passed (431)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  431 passed (431)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src apps/api/src apps/api/test
git commit -m "feat(api): manager account rules: open an account, change access, reset a password"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Маршруты `/api/managers`


Контроллер раздела для администраторов: список, создание, изменение, сброс пароля; отказы сервиса — ошибки API с кодами.

**Files:**
- Create: `apps/api/src/managers/managers.controller.ts`
- Modify: `apps/api/src/managers/managers.module.ts` (весь файл: контроллер)
- Test: `apps/api/test/managers-api.int-spec.ts`

**Interfaces:**
- Consumes (Task 1): `ManagerAccountsService` и его ошибки, `ManagersService.list`, `ManagerEmailTakenError`, контракты раздела; (часть 3): `@Roles`, `@CurrentAuth`, `ZodValidationPipe`, ошибка с `errorCode`.
- Produces: `ManagersController` (`@Controller('managers')`, `@Roles('admin')`): `GET /api/managers` → `ManagerListResponse`; `POST /api/managers` → 201 `CreateManagerResponse`; `PATCH /api/managers/:id` → `UpdateManagerResponse`; `POST /api/managers/:id/password-reset` → 200 `ResetPasswordResponse`; `toManagerView(manager)` (без хеша, `createdAt` в ISO); id из пути проверяется как UUID и приводится к нижнему регистру; `ActorNotAdminError` — 403 `FORBIDDEN`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/managers-api.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import {
  ApiErrorSchema,
  CreateManagerResponseSchema,
  ManagerListResponseSchema,
  ManagersErrorCode,
  ResetPasswordResponseSchema,
  UpdateManagerResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const UNKNOWN_ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
/** Addresses from the documentation range: the sign-ins of this file never share a limit with other files. */
let lastAddress = 0;
const freshAddress = (): string => `198.51.100.${(lastAddress += 1)}`;
const runId = randomBytes(3).toString('hex');
let counter = 0;
const freshEmail = (): string => `new-${runId}-${(counter += 1)}@example.com`;

type Method = 'GET' | 'POST' | 'PATCH';

describe('the «Менеджеры» routes', () => {
  let app: NestFastifyApplication;
  let admin: SignedInManager;

  beforeAll(async () => {
    app = await createTestApp();
    admin = await signIn(app, { role: 'admin' });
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

  const login = (email: string, password: string) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password },
      remoteAddress: freshAddress(),
    });

  const errorCode = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json()).code;

  describe('access', () => {
    const routes: [Method, string, object?][] = [
      ['GET', '/managers'],
      ['POST', '/managers', { email: 'x@example.com', name: 'X', role: 'manager' }],
      ['PATCH', `/managers/${UNKNOWN_ID}`, { name: 'X' }],
      ['POST', `/managers/${UNKNOWN_ID}/password-reset`],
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
        expect(errorCode(res)).toBe('FORBIDDEN');
      },
    );

    it('is refused to an administrator who has not replaced an issued password yet', async () => {
      const fresh = await signIn(app, { role: 'admin', mustChangePassword: true });

      const res = await call('GET', '/managers', fresh.cookie);

      expect(res.statusCode).toBe(403);
      expect(errorCode(res)).toBe('PASSWORD_CHANGE_REQUIRED');
    });

    it('refuses a change sent from another site', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/managers',
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
        payload: { email: freshEmail(), name: 'X', role: 'admin' },
      });

      expect(res.statusCode).toBe(403);
      expect(errorCode(res)).toBe('CROSS_SITE_REQUEST');
    });
  });

  describe('GET /api/managers', () => {
    it('lists the accounts without anything secret', async () => {
      const res = await call('GET', '/managers', admin.cookie);

      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const { managers } = ManagerListResponseSchema.parse(res.json());
      expect(managers.find((m) => m.id === admin.manager.id)).toMatchObject({
        email: admin.manager.email,
        role: 'admin',
        active: true,
      });
      expect(res.body).not.toMatch(/password_?hash|scrypt\$/i);
    });
  });

  describe('POST /api/managers', () => {
    it('opens an account whose issued password signs in once and must be replaced', async () => {
      const email = freshEmail();

      const res = await call('POST', '/managers', admin.cookie, {
        email,
        name: 'Анна',
        role: 'manager',
      });

      expect(res.statusCode).toBe(201);
      const { manager, temporaryPassword } = CreateManagerResponseSchema.parse(res.json());
      expect(manager).toMatchObject({
        email,
        name: 'Анна',
        role: 'manager',
        mustChangePassword: true,
      });
      const signedIn = await login(email, temporaryPassword);
      expect(signedIn.statusCode).toBe(200);
      expect(signedIn.json()).toMatchObject({ manager: { mustChangePassword: true } });
    });

    it('refuses an email that is taken in any case', async () => {
      const res = await call('POST', '/managers', admin.cookie, {
        email: admin.manager.email.toUpperCase(),
        name: 'Дубль',
        role: 'manager',
      });

      expect(res.statusCode).toBe(409);
      expect(errorCode(res)).toBe(ManagersErrorCode.emailTaken);
    });

    it.each([
      ['an unknown role', { email: 'a@example.com', name: 'A', role: 'owner' }],
      ['a blank name', { email: 'a@example.com', name: ' ', role: 'manager' }],
      ['a malformed email', { email: 'a.example.com', name: 'A', role: 'manager' }],
    ])('answers %s with a validation error', async (_case, payload) => {
      const res = await call('POST', '/managers', admin.cookie, payload);

      expect(res.statusCode).toBe(400);
      expect(errorCode(res)).toBe('VALIDATION_FAILED');
    });
  });

  describe('PATCH /api/managers/:id', () => {
    it('renames and changes the role', async () => {
      const target = await signIn(app);

      const res = await call('PATCH', `/managers/${target.manager.id}`, admin.cookie, {
        name: 'Новое имя',
        role: 'admin',
      });

      expect(res.statusCode).toBe(200);
      expect(UpdateManagerResponseSchema.parse(res.json()).manager).toMatchObject({
        id: target.manager.id,
        name: 'Новое имя',
        role: 'admin',
      });
      const me = await call('GET', '/auth/me', target.cookie);
      expect(me.json()).toMatchObject({ role: 'admin' });
    });

    it('switching an account off signs it out at once', async () => {
      const target = await signIn(app);

      const res = await call('PATCH', `/managers/${target.manager.id}`, admin.cookie, {
        active: false,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ manager: { active: false } });
      expect((await call('GET', '/auth/me', target.cookie)).statusCode).toBe(401);
      expect((await login(target.manager.email, target.password)).statusCode).toBe(401);
    });

    it('refuses an administrator who changes their own role', async () => {
      const res = await call('PATCH', `/managers/${admin.manager.id}`, admin.cookie, {
        role: 'manager',
      });

      expect(res.statusCode).toBe(403);
      expect(errorCode(res)).toBe(ManagersErrorCode.ownAccess);
    });

    it('refuses an own-access change sent with the id in upper case', async () => {
      const own = admin.manager.id.toUpperCase();

      const patch = await call('PATCH', `/managers/${own}`, admin.cookie, { active: false });
      const reset = await call('POST', `/managers/${own}/password-reset`, admin.cookie);

      expect(patch.statusCode).toBe(403);
      expect(errorCode(patch)).toBe(ManagersErrorCode.ownAccess);
      expect(reset.statusCode).toBe(403);
      expect(errorCode(reset)).toBe(ManagersErrorCode.ownPassword);
      expect((await call('GET', '/auth/me', admin.cookie)).statusCode).toBe(200);
    });

    it('answers an unknown account with 404 and a malformed id with a validation error', async () => {
      const unknown = await call('PATCH', `/managers/${UNKNOWN_ID}`, admin.cookie, { name: 'X' });
      const malformed = await call('PATCH', '/managers/42', admin.cookie, { name: 'X' });

      expect(unknown.statusCode).toBe(404);
      expect(errorCode(unknown)).toBe(ManagersErrorCode.notFound);
      expect(malformed.statusCode).toBe(400);
      expect(errorCode(malformed)).toBe('VALIDATION_FAILED');
    });

    it('answers a body with nothing to change with a validation error', async () => {
      const target = await signIn(app);

      const res = await call('PATCH', `/managers/${target.manager.id}`, admin.cookie, {});

      expect(res.statusCode).toBe(400);
      expect(errorCode(res)).toBe('VALIDATION_FAILED');
    });
  });

  describe('POST /api/managers/:id/password-reset', () => {
    it('issues a new password, signs the manager out and makes them replace it', async () => {
      const target = await signIn(app);

      const res = await call('POST', `/managers/${target.manager.id}/password-reset`, admin.cookie);

      expect(res.statusCode).toBe(200);
      const { temporaryPassword } = ResetPasswordResponseSchema.parse(res.json());
      expect((await call('GET', '/auth/me', target.cookie)).statusCode).toBe(401);
      expect((await login(target.manager.email, target.password)).statusCode).toBe(401);
      const signedIn = await login(target.manager.email, temporaryPassword);
      expect(signedIn.statusCode).toBe(200);
      expect(signedIn.json()).toMatchObject({ manager: { mustChangePassword: true } });
    });

    it('refuses an administrator who resets their own password', async () => {
      const res = await call('POST', `/managers/${admin.manager.id}/password-reset`, admin.cookie);

      expect(res.statusCode).toBe(403);
      expect(errorCode(res)).toBe(ManagersErrorCode.ownPassword);
    });

    it('answers an unknown account with 404', async () => {
      const res = await call('POST', `/managers/${UNKNOWN_ID}/password-reset`, admin.cookie);

      expect(res.statusCode).toBe(404);
      expect(errorCode(res)).toBe(ManagersErrorCode.notFound);
    });
  });
});
```

Вход в тестах идёт с адресов `198.51.100.x`: пределы попыток входа считаются по адресу, а база одна на все файлы прогона.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. маршрутов ещё нет: все 25 тестов `managers-api.int-spec.ts` падают — неизвестный путь отвечает 404 (`AssertionError: expected 404 to be 403`, `expected 404 to be 200`, `expected 404 to be 400`, `expected 'NOT_FOUND' to be 'MANAGER_NOT_FOUND'` и подобные). Строки `Test Files  1 failed | 39 passed (40)` и `Tests  25 failed | 431 passed (456)`.

- [ ] **Step 3: Написать контроллер**

Создайте `apps/api/src/managers/managers.controller.ts`:

```ts
import {
  type CreateManagerRequest,
  CreateManagerRequestSchema,
  type CreateManagerResponse,
  type Manager as ManagerView,
  type ManagerListResponse,
  ManagersErrorCode,
  type ResetPasswordResponse,
  type UpdateManagerRequest,
  UpdateManagerRequestSchema,
  type UpdateManagerResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import type { Manager } from '../db/schema.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import {
  ActorNotAdminError,
  ManagerAccountsService,
  ManagerNotFoundError,
  OwnAccessChangeError,
  OwnPasswordResetError,
} from './manager-accounts.service.js';
import { ManagerEmailTakenError, ManagersService } from './managers.service.js';

/**
 * An id that is not a UUID is a malformed request (400), not a missing account. Lower-cased:
 * the database stores UUIDs in lower case, and the own-account rules compare ids.
 */
const ManagerIdSchema = z.uuid().transform((id) => id.toLowerCase());

/** What the section shows of an account. Never the password hash. */
export function toManagerView(manager: Manager): ManagerView {
  return {
    id: manager.id,
    email: manager.email,
    name: manager.name,
    role: manager.role,
    active: manager.active,
    mustChangePassword: manager.mustChangePassword,
    createdAt: manager.createdAt.toISOString(),
  };
}

/** The service's refusals as API errors with a code the admin panel translates. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ManagerEmailTakenError) {
    return new HttpException(error.message, HttpStatus.CONFLICT, {
      errorCode: ManagersErrorCode.emailTaken,
    });
  }
  if (error instanceof ManagerNotFoundError) {
    return new HttpException(error.message, HttpStatus.NOT_FOUND, {
      errorCode: ManagersErrorCode.notFound,
    });
  }
  if (error instanceof OwnAccessChangeError) {
    return new HttpException(error.message, HttpStatus.FORBIDDEN, {
      errorCode: ManagersErrorCode.ownAccess,
    });
  }
  if (error instanceof OwnPasswordResetError) {
    return new HttpException(error.message, HttpStatus.FORBIDDEN, {
      errorCode: ManagersErrorCode.ownPassword,
    });
  }
  // The same answer the role guard gives: the admin panel then asks who is signed in.
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  return error;
}

/** The «Менеджеры» section: administrators only. */
@Controller('managers')
@Roles('admin')
export class ManagersController {
  constructor(
    private readonly managers: ManagersService,
    private readonly accounts: ManagerAccountsService,
  ) {}

  @Get()
  async list(): Promise<ManagerListResponse> {
    const managers = await this.managers.list();
    return { managers: managers.map(toManagerView) };
  }

  /** Opens an account; the generated password is in the response and nowhere else. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodValidationPipe(CreateManagerRequestSchema)) body: CreateManagerRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CreateManagerResponse> {
    try {
      const { manager, temporaryPassword } = await this.accounts.create(auth.manager, body);
      return { manager: toManagerView(manager), temporaryPassword };
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Renames, changes the role, switches on or off. */
  @Patch(':id')
  async update(
    @Param('id', new ZodValidationPipe(ManagerIdSchema)) id: string,
    @Body(new ZodValidationPipe(UpdateManagerRequestSchema)) body: UpdateManagerRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<UpdateManagerResponse> {
    try {
      const manager = await this.accounts.update(auth.manager, id, body);
      return { manager: toManagerView(manager) };
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Issues a new password; the manager's sessions end and the password must be replaced. */
  @Post(':id/password-reset')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Param('id', new ZodValidationPipe(ManagerIdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ResetPasswordResponse> {
    try {
      return await this.accounts.resetPassword(auth.manager, id);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
```

Замените содержимое `apps/api/src/managers/managers.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ManagerAccountsService } from './manager-accounts.service.js';
import { ManagersController } from './managers.controller.js';

/** The «Менеджеры» section: accounts and roles, for administrators. */
@Module({
  imports: [AuthModule],
  controllers: [ManagersController],
  providers: [ManagerAccountsService],
})
export class ManagersModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  40 passed (40)` и `Tests  456 passed (456)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  456 passed (456)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(api): the managers routes for administrators"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Перенесённое из части 5 и правила хуков React


Любой 401 сначала отменяет идущий запрос «кто я»; переход после обязательной смены пароля выводится из данных; ответ прокси 5xx — «Сервер сейчас не отвечает»; отмена запроса остаётся отменой и при чтении тела; новые тесты страниц; ESLint проверяет правила хуков React.

**Files:**
- Modify: `package.json` (весь файл: `eslint-plugin-react-hooks`)
- Generated: `pnpm-lock.yaml`
- Modify: `eslint.config.js` (весь файл)
- Modify: `apps/admin/src/api/client.ts` (весь файл)
- Modify: `apps/admin/src/api/error-message.ts` (весь файл)
- Modify: `apps/admin/src/i18n/ru.ts` (весь файл)
- Modify: `apps/admin/src/auth/session.ts` (весь файл)
- Modify: `apps/admin/src/app.tsx` (весь файл)
- Modify: `apps/admin/src/pages/change-password-page.tsx` (весь файл)
- Test: `apps/admin/src/api/client.spec.ts`, `apps/admin/src/auth/session.spec.ts`, `apps/admin/src/pages/pages.spec.tsx` (весь файл каждый)

**Interfaces:**
- Consumes (часть 5): клиент API, сессия, страницы и тесты админки.
- Produces: `apiRequest` и `readJson` пробрасывают `AbortError`; `errorMessage` знает `errors.serverUnavailable` (5xx без тела API); в `session.ts` — `clearSignedInState`, `cancelCurrentManagerCheck`, асинхронный `signOutLocally` (сначала отмена, потом очистка), `useLogout` использует их же; `clearSignedInState` очищает и кеш мутаций; `ChangePasswordRoute` запоминает, пришёл ли менеджер на обязательную смену, и после неё ведёт на `/` (`Navigate`); правило `react-hooks` (`reactHooks.configs.flat.recommended`) для `apps/admin/src/**`.

- [ ] **Step 1: Зависимость**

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
    "eslint-plugin-react-hooks": "7.1.1",
    "prettier": "3.9.9",
    "typescript": "catalog:",
    "typescript-eslint": "8.71.1",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

Run: `pnpm install`

Expected: код выхода 0; в `pnpm-lock.yaml` появился `eslint-plugin-react-hooks@7.1.1` (и его зависимости от Babel); известное `WARN 2 deprecated subdependencies` — не ошибка.

- [ ] **Step 2: Написать падающие тесты**

Замените содержимое `apps/admin/src/api/client.spec.ts` целиком на:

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

  it.each([
    [
      'before the response arrives',
      () => Promise.reject(new DOMException('Aborted', 'AbortError')),
    ],
    [
      'while the body is arriving',
      () =>
        Promise.resolve({
          ok: false,
          status: 500,
          headers: new Headers(),
          json: () => Promise.reject(new DOMException('Aborted', 'AbortError')),
        } as unknown as Response),
    ],
  ])('keeps a request cancelled %s cancelled, not a failure', async (_when, answer) => {
    vi.stubGlobal('fetch', vi.fn(answer));

    const error = await apiRequest('/auth/me', { schema: CurrentManagerSchema }).catch(
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(DOMException);
    expect(error).toMatchObject({ name: 'AbortError' });
  });
});
```

Замените содержимое `apps/admin/src/auth/session.spec.ts` целиком на:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCurrentManager } from '../api/auth.js';
import { apiRequest, ApiRequestError, NETWORK_ERROR, UNEXPECTED_RESPONSE } from '../api/client.js';
import { type MockResponse, mockFetch } from '../test/fetch-mock.js';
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
    // A finished action whose result must not outlive the session (an issued password).
    await client
      .getMutationCache()
      .build(client, { mutationFn: () => Promise.resolve('issued password') })
      .execute(undefined);

    await client
      .fetchQuery({ queryKey: ['things'], queryFn: () => apiRequest('/things'), retry: false })
      .catch(() => undefined);

    await vi.waitFor(() => {
      expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    });
    expect(client.getQueryData(['other'])).toBeUndefined();
    expect(client.getMutationCache().getAll()).toHaveLength(0);
  });

  it('does not let a session check already on its way sign the manager back in after a 401', async () => {
    const api = mockFetch();
    let answerLateCheck: ((reply: MockResponse) => void) | undefined;
    api.on(
      'GET',
      '/auth/me',
      () =>
        new Promise<MockResponse>((resolve) => {
          answerLateCheck = resolve;
        }),
    );
    api.on('GET', '/things', UNAUTHORIZED);
    const client = createQueryClient();
    client.setQueryData(CURRENT_MANAGER_KEY, { id: 'x' });
    // A check that left while the manager was still signed in, answered only later.
    const lateCheck = client
      .fetchQuery({
        queryKey: CURRENT_MANAGER_KEY,
        queryFn: ({ signal }) => fetchCurrentManager(signal),
      })
      .catch(() => undefined);
    await vi.waitFor(() => {
      expect(answerLateCheck).toBeDefined();
    });

    await client
      .fetchQuery({ queryKey: ['things'], queryFn: () => apiRequest('/things'), retry: false })
      .catch(() => undefined);
    await vi.waitFor(() => {
      expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    });
    answerLateCheck?.({ status: 200, body: { id: 'x' } });
    await lateCheck;

    expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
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

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. падают четыре теста: `says the server is not answering when a proxy answers instead of the API` (текст ошибки ещё «Что-то пошло не так»), `marks the manager signed out and drops cached data when any request answers 401` (`AssertionError: expected [ Mutation{ mutationId: 1, …(3) } ] to have a length of +0 but got 1`), `does not let a session check already on its way sign the manager back in after a 401` (`Error: Test timed out in 5000ms.` — поздний ответ возвращает менеджера в кеш) и `keeps a request cancelled while the body is arriving cancelled, not a failure` (`AssertionError: expected ApiRequestError: HTTP 500 { …(4) } to be an instance of DOMException`). Строки `Test Files  3 failed | 37 passed (40)` и `Tests  4 failed | 459 passed (463)`.

- [ ] **Step 4: Написать реализацию**

Замените содержимое `apps/admin/src/api/client.ts` целиком на:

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

/**
 * Path under `/api`, e.g. `/auth/me`. The session travels in its HttpOnly cookie. A request
 * cancelled through `signal` rejects with the browser's `AbortError`, not an ApiRequestError:
 * cancelling is not a failure, and nothing should report it as one.
 */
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

/**
 * The body as JSON, or undefined when it is not JSON (an HTML page from a proxy, an empty body).
 * A request cancelled while its body was arriving stays cancelled.
 */
async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    return undefined;
  }
}

export function isApiRequestError(error: unknown, code?: string): error is ApiRequestError {
  return error instanceof ApiRequestError && (code === undefined || error.code === code);
}
```

Замените содержимое `apps/admin/src/api/error-message.ts` целиком на:

```ts
import { AuthErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError, NETWORK_ERROR, UNEXPECTED_RESPONSE } from './client.js';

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
  // A 5xx without the API's error body comes from whatever stands in front of the API (a proxy
  // whose backend is down or restarting), not from the API itself.
  if (isApiRequestError(error, UNEXPECTED_RESPONSE) && error.status >= 500) {
    return t('errors.serverUnavailable');
  }
  if (isApiRequestError(error) && error.status === 429) {
    return t('errors.tooManyAttempts', { minutes: retryMinutes(error.retryAfterSeconds) });
  }
  return t('errors.generic');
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
    serverUnavailable: 'Сервер сейчас не отвечает. Попробуйте ещё раз через минуту.',
    retry: 'Повторить',
    notFound: 'Такой страницы нет',
    toHome: 'На главную',
  },
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
/** The shape every language file must have. */
export type Messages = Widen<typeof ru>;
```

Замените содержимое `apps/admin/src/auth/session.ts` целиком на:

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
    // Any 401, a failed sign-in (INVALID_CREDENTIALS) included: there is nothing cached then.
    if (error instanceof ApiRequestError && error.status === 401) void signOutLocally(client);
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

/** Forgets the signed-in manager and everything cached for them, at once. */
function clearSignedInState(client: QueryClient): void {
  dropAllButCurrentManager(client);
  // Results of actions (an issued password among them) must not outlive the session either.
  client.getMutationCache().clear();
  client.setQueryData(CURRENT_MANAGER_KEY, null);
}

/**
 * A GET /auth/me already on its way may still carry the manager: it is cancelled first, so it
 * cannot sign them back in on screen after the server has ended the session.
 */
function cancelCurrentManagerCheck(client: QueryClient): Promise<void> {
  return client.cancelQueries({ queryKey: CURRENT_MANAGER_KEY });
}

async function signOutLocally(client: QueryClient): Promise<void> {
  await cancelCurrentManagerCheck(client);
  clearSignedInState(client);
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
    onSuccess: async () => {
      await cancelCurrentManagerCheck(client);
      // In this order, in one go: the sign-in form must not see the manager and send them home.
      void navigate('/login', { replace: true });
      clearSignedInState(client);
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

Замените содержимое `apps/admin/src/app.tsx` целиком на:

```tsx
import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { RequireSession } from './auth/require-session.js';
import { AppLayout } from './layout/app-layout.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { HomePage } from './pages/home-page.js';
import { LoginPage } from './pages/login-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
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

Замените содержимое `apps/admin/src/pages/change-password-page.tsx` целиком на:

```tsx
import { AuthErrorCode, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@amin/contracts';
import { Alert, Button, Center, Paper, PasswordInput, Stack, Text, Title } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { useChangePassword, useCurrentManager, useLogout } from '../auth/session.js';

export function ChangePasswordPage() {
  const { t } = useTranslation();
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

Замените содержимое `eslint.config.js` целиком на:

```js
// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier/flat';
import reactHooks from 'eslint-plugin-react-hooks';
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
  {
    // Rules of hooks and the React Compiler's checks, for the admin panel's components.
    files: ['apps/admin/src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
  },
  // Must stay last: switches off stylistic rules that would fight Prettier.
  prettier,
);
```

- [ ] **Step 5: Убедиться, что тесты проходят и линтер видит правила хуков**

Run: `pnpm test`

Expected: PASS. `Test Files  40 passed (40)` и `Tests  463 passed (463)`.

Run: `pnpm lint`

Expected: код выхода 0, замечаний нет (код админки уже соблюдает правила хуков).

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  463 passed (463)`.

- [ ] **Step 7: Коммит**

```bash
git add package.json pnpm-lock.yaml eslint.config.js apps/admin/src
git commit -m "fix(admin): sign out cleanly on any 401, clearer errors, and lint the rules of hooks"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Раздел «Менеджеры»: список и доступ


Вызовы API раздела и хуки, страница со списком (имя, почта, роль, состояние, дата создания по Бишкеку), пункт меню только для администратора, `RequireRole` и «Нет доступа»; 403 `FORBIDDEN` заново запрашивает «кто я».

**Files:**
- Create: `apps/admin/src/api/managers.ts`
- Create: `apps/admin/src/managers/use-managers.ts`
- Create: `apps/admin/src/auth/require-role.tsx`
- Create: `apps/admin/src/pages/forbidden-page.tsx`
- Create: `apps/admin/src/format.ts`
- Test: `apps/admin/src/format.spec.ts`
- Create: `apps/admin/src/pages/managers-page.tsx`
- Test: `apps/admin/src/pages/managers-page.spec.tsx`
- Modify: `apps/admin/src/i18n/ru.ts`, `apps/admin/src/layout/app-layout.tsx`, `apps/admin/src/app.tsx`, `apps/admin/src/api/error-message.ts`, `apps/admin/src/auth/session.ts` (весь файл каждый)
- Test: `apps/admin/src/auth/session.spec.ts` (весь файл)

**Interfaces:**
- Consumes (Task 1): контракты раздела; (Task 3): `apiRequest`, `errorMessage`, `createQueryClient`, `useCurrentManager`.
- Produces: `listManagers`, `createManager`, `updateManager`, `resetManagerPassword`; `MANAGERS_KEY`, `useManagers` (выдаёт массив), `useCreateManager`, `useUpdateManager`, `useResetManagerPassword` (каждый после успеха обновляет список в фоне, не задерживая диалог); `RequireRole({ role, children })`; `ForbiddenPage`; `TIME_ZONE`, `formatDate(iso)`; `ManagersPage` (список; неудачное фоновое обновление оставляет список; действия — Task 5); маршрут `/managers` внутри каркаса; `errorMessage` для `FORBIDDEN` — «Нет доступа» (`errors.forbidden`); мутации создания и сброса — с `gcTime: 0`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/format.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { formatDate } from './format.js';

describe('formatDate', () => {
  it('shows the date in Bishkek, which may already be the next day', () => {
    expect(formatDate('2026-10-06T20:30:00Z')).toBe('7 октября 2026 г.');
    expect(formatDate('2026-10-06T17:59:00Z')).toBe('6 октября 2026 г.');
  });
});
```

Создайте `apps/admin/src/pages/managers-page.spec.tsx`:

```tsx
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const ACCOUNTS = [
  {
    id: MANAGER.id,
    email: MANAGER.email,
    name: MANAGER.name,
    role: 'admin',
    active: true,
    mustChangePassword: false,
    createdAt: '2026-10-06T20:30:00.000Z',
  },
  {
    id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
    email: 'boris@example.com',
    name: 'Борис',
    role: 'manager',
    active: true,
    mustChangePassword: true,
    createdAt: '2026-10-07T05:00:00.000Z',
  },
  {
    id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
    email: 'vera@example.com',
    name: 'Вера',
    role: 'manager',
    active: false,
    mustChangePassword: false,
    createdAt: '2026-09-01T05:00:00.000Z',
  },
];

const rowOf = (name: string) => screen.getByRole('row', { name: new RegExp(name) });

describe('the «Менеджеры» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator and lists every account with its role and state', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/managers', { status: 200, body: { managers: ACCOUNTS } });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Менеджеры' }));

    expect(await screen.findByRole('heading', { name: 'Менеджеры' })).toBeInTheDocument();
    const me = rowOf('Анна');
    expect(within(me).getByText('(вы)')).toBeInTheDocument();
    expect(within(me).getByText('Администратор')).toBeInTheDocument();
    expect(within(me).getByText('7 октября 2026 г.')).toBeInTheDocument();
    const boris = rowOf('Борис');
    expect(within(boris).getByText('Менеджер')).toBeInTheDocument();
    expect(within(boris).getByText('Работает')).toBeInTheDocument();
    expect(within(boris).getByText('Ждёт смены пароля')).toBeInTheDocument();
    expect(within(rowOf('Вера')).getByText('Отключён')).toBeInTheDocument();
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/managers');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Менеджеры' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route === 'GET /api/managers')).toBe(false);
  });

  it('follows the server when the admin role was taken away while the panel was open', async () => {
    const api = mockFetch();
    let role: 'admin' | 'manager' = 'admin';
    api.on('GET', '/auth/me', () => ({ status: 200, body: { ...MANAGER, role } }));
    api.on('GET', '/managers', () => {
      role = 'manager';
      return {
        status: 403,
        body: { statusCode: 403, code: 'FORBIDDEN', message: 'This action needs another role' },
      };
    });
    renderApp('/managers');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Менеджеры' })).not.toBeInTheDocument();
  });

  it('offers to retry when the list cannot be loaded, and shows it once it can', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/managers', { status: 502, text: '<html>Bad Gateway</html>' });
    const { user } = renderApp('/managers');

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер сейчас не отвечает');

    api.on('GET', '/managers', { status: 200, body: { managers: ACCOUNTS } });
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('row', { name: /Борис/ })).toBeInTheDocument();
  });

  it('keeps the list when a background refresh fails', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/managers', { status: 200, body: { managers: ACCOUNTS } });
    const { queryClient } = renderApp('/managers');
    expect(await screen.findByRole('row', { name: /Борис/ })).toBeInTheDocument();

    api.on('GET', '/managers', { status: 502, text: '<html>Bad Gateway</html>' });
    await queryClient.refetchQueries({ queryKey: ['managers'] });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByRole('row', { name: /Борис/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
```

Замените содержимое `apps/admin/src/auth/session.spec.ts` целиком на:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCurrentManager } from '../api/auth.js';
import { apiRequest, ApiRequestError, NETWORK_ERROR, UNEXPECTED_RESPONSE } from '../api/client.js';
import { type MockResponse, mockFetch } from '../test/fetch-mock.js';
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
    // A finished action whose result must not outlive the session (an issued password).
    await client
      .getMutationCache()
      .build(client, { mutationFn: () => Promise.resolve('issued password') })
      .execute(undefined);

    await client
      .fetchQuery({ queryKey: ['things'], queryFn: () => apiRequest('/things'), retry: false })
      .catch(() => undefined);

    await vi.waitFor(() => {
      expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    });
    expect(client.getQueryData(['other'])).toBeUndefined();
    expect(client.getMutationCache().getAll()).toHaveLength(0);
  });

  it('does not let a session check already on its way sign the manager back in after a 401', async () => {
    const api = mockFetch();
    let answerLateCheck: ((reply: MockResponse) => void) | undefined;
    api.on(
      'GET',
      '/auth/me',
      () =>
        new Promise<MockResponse>((resolve) => {
          answerLateCheck = resolve;
        }),
    );
    api.on('GET', '/things', UNAUTHORIZED);
    const client = createQueryClient();
    client.setQueryData(CURRENT_MANAGER_KEY, { id: 'x' });
    // A check that left while the manager was still signed in, answered only later.
    const lateCheck = client
      .fetchQuery({
        queryKey: CURRENT_MANAGER_KEY,
        queryFn: ({ signal }) => fetchCurrentManager(signal),
      })
      .catch(() => undefined);
    await vi.waitFor(() => {
      expect(answerLateCheck).toBeDefined();
    });

    await client
      .fetchQuery({ queryKey: ['things'], queryFn: () => apiRequest('/things'), retry: false })
      .catch(() => undefined);
    await vi.waitFor(() => {
      expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    });
    answerLateCheck?.({ status: 200, body: { id: 'x' } });
    await lateCheck;

    expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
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

  it.each([
    ['needs a password change first', 'PASSWORD_CHANGE_REQUIRED'],
    ['needs another role', 'FORBIDDEN'],
  ])('marks the signed-in manager out of date when a request %s', async (_case, code) => {
    const api = mockFetch();
    api.on('GET', '/things', {
      status: 403,
      body: { statusCode: 403, code, message: 'Refused' },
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

Expected: FAIL. `format.spec.ts` не загружается (`Failed to resolve import "./format.js" …`); все пять тестов `managers-page.spec.tsx` падают с `TestingLibraryElementError` (`Unable to find role="link" and name "Менеджеры"`, `Unable to find role="heading" and name "Нет доступа"`, `Unable to find role="alert"`, `Unable to find role="row" and name `/Борис/``); в `session.spec.ts` падает `marks the signed-in manager out of date when a request needs another role` (`AssertionError: expected false to be true`). Строки `Test Files  3 failed | 39 passed (42)` и `Tests  6 failed | 463 passed (469)`.

- [ ] **Step 3: Написать раздел**

Создайте `apps/admin/src/api/managers.ts`:

```ts
import {
  type CreateManagerRequest,
  type CreateManagerResponse,
  CreateManagerResponseSchema,
  type ManagerListResponse,
  ManagerListResponseSchema,
  type ResetPasswordResponse,
  ResetPasswordResponseSchema,
  type UpdateManagerRequest,
  type UpdateManagerResponse,
  UpdateManagerResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

export function listManagers(signal?: AbortSignal): Promise<ManagerListResponse> {
  return apiRequest('/managers', { schema: ManagerListResponseSchema, signal });
}

export function createManager(body: CreateManagerRequest): Promise<CreateManagerResponse> {
  return apiRequest('/managers', { method: 'POST', body, schema: CreateManagerResponseSchema });
}

export function updateManager(
  id: string,
  body: UpdateManagerRequest,
): Promise<UpdateManagerResponse> {
  return apiRequest(`/managers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
    schema: UpdateManagerResponseSchema,
  });
}

export function resetManagerPassword(id: string): Promise<ResetPasswordResponse> {
  return apiRequest(`/managers/${encodeURIComponent(id)}/password-reset`, {
    method: 'POST',
    schema: ResetPasswordResponseSchema,
  });
}
```

Создайте `apps/admin/src/managers/use-managers.ts`:

```ts
import type { CreateManagerRequest, UpdateManagerRequest } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createManager,
  listManagers,
  resetManagerPassword,
  updateManager,
} from '../api/managers.js';

/** Cache key of the account list. */
export const MANAGERS_KEY = ['managers'] as const;

export function useManagers() {
  return useQuery({
    queryKey: MANAGERS_KEY,
    queryFn: ({ signal }) => listManagers(signal),
    select: (response) => response.managers,
  });
}

/**
 * Every change refreshes the list: the server decides the order and what the change did. In the
 * background: a dialog must not wait for it (a hanging refresh would keep an issued password off
 * the screen).
 */
function useRefreshList() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: MANAGERS_KEY });
  };
}

export function useCreateManager() {
  const refresh = useRefreshList();
  return useMutation({
    mutationFn: (body: CreateManagerRequest) => createManager(body),
    onSuccess: refresh,
    // The issued password is in the result: gone from the cache once the dialog lets go of it.
    gcTime: 0,
  });
}

export function useUpdateManager() {
  const refresh = useRefreshList();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateManagerRequest }) =>
      updateManager(id, body),
    onSuccess: refresh,
  });
}

export function useResetManagerPassword() {
  const refresh = useRefreshList();
  return useMutation({
    mutationFn: (id: string) => resetManagerPassword(id),
    onSuccess: refresh,
    gcTime: 0,
  });
}
```

Создайте `apps/admin/src/format.ts`:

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
```

Создайте `apps/admin/src/pages/forbidden-page.tsx`:

```tsx
import { Button, Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function ForbiddenPage() {
  const { t } = useTranslation();
  return (
    <Stack align="flex-start">
      <Title order={2}>{t('errors.forbidden')}</Title>
      <Text>{t('errors.forbiddenHint')}</Text>
      <Button component={Link} to="/">
        {t('errors.toHome')}
      </Button>
    </Stack>
  );
}
```

Создайте `apps/admin/src/auth/require-role.tsx`:

```tsx
import type { ManagerRole } from '@amin/contracts';
import type { ReactNode } from 'react';
import { ForbiddenPage } from '../pages/forbidden-page.js';
import { useCurrentManager } from './session.js';

/**
 * Shows the page only to a manager with this role; the others see that it is not for them. The
 * server refuses the requests anyway: this only spares them a page of errors. Used inside
 * RequireSession, so the manager is known.
 */
export function RequireRole({ role, children }: { role: ManagerRole; children: ReactNode }) {
  const me = useCurrentManager();
  if (me.data?.role !== role) return <ForbiddenPage />;
  return children;
}
```

Создайте `apps/admin/src/pages/managers-page.tsx`:

```tsx
import type { Manager } from '@amin/contracts';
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
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { formatDate } from '../format.js';
import { useManagers } from '../managers/use-managers.js';

function StatusBadges({ manager }: { manager: Manager }) {
  const { t } = useTranslation();
  return (
    <Group gap={4}>
      {manager.active ? (
        <Badge color="green" variant="light">
          {t('managers.active')}
        </Badge>
      ) : (
        <Badge color="gray" variant="light">
          {t('managers.inactive')}
        </Badge>
      )}
      {manager.active && manager.mustChangePassword && (
        <Badge color="yellow" variant="light">
          {t('managers.mustChangePassword')}
        </Badge>
      )}
    </Group>
  );
}

/** The «Менеджеры» section: every account with its role and state. */
export function ManagersPage() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const managers = useManagers();

  // Only a list that never loaded blocks the page: a failed background refresh keeps the list
  // and any dialog open on it (a password shown once among them).
  if (managers.data === undefined && !managers.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (managers.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(managers.error, t)}
        </Alert>
        <Button onClick={() => void managers.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }

  return (
    <Stack>
      <Title order={2}>{t('managers.title')}</Title>
      <Table.ScrollContainer minWidth={640}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('managers.name')}</Table.Th>
              <Table.Th>{t('managers.email')}</Table.Th>
              <Table.Th>{t('managers.role')}</Table.Th>
              <Table.Th>{t('managers.status')}</Table.Th>
              <Table.Th>{t('managers.createdAt')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {managers.data.map((manager) => (
              <Table.Tr key={manager.id}>
                <Table.Td>
                  {manager.name}
                  {manager.id === me.data?.id && (
                    <Text span c="dimmed">
                      {' '}
                      {t('managers.you')}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>{manager.email}</Table.Td>
                <Table.Td>{t(`roles.${manager.role}`)}</Table.Td>
                <Table.Td>
                  <StatusBadges manager={manager} />
                </Table.Td>
                <Table.Td>{formatDate(manager.createdAt)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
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
      ? [{ to: '/managers', label: t('layout.managers'), end: false }]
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

Замените содержимое `apps/admin/src/api/error-message.ts` целиком на:

```ts
import { AuthErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError, NETWORK_ERROR, UNEXPECTED_RESPONSE } from './client.js';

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
  if (isApiRequestError(error, 'FORBIDDEN')) return t('errors.forbidden');
  // A 5xx without the API's error body comes from whatever stands in front of the API (a proxy
  // whose backend is down or restarting), not from the API itself.
  if (isApiRequestError(error, UNEXPECTED_RESPONSE) && error.status >= 500) {
    return t('errors.serverUnavailable');
  }
  if (isApiRequestError(error) && error.status === 429) {
    return t('errors.tooManyAttempts', { minutes: retryMinutes(error.retryAfterSeconds) });
  }
  return t('errors.generic');
}
```

Замените содержимое `apps/admin/src/auth/session.ts` целиком на:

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
 * PASSWORD_CHANGE_REQUIRED or FORBIDDEN means the cached manager is out of date: it is fetched
 * again, and the pages follow what the server says.
 */
export function createQueryClient(options: QueryClientOptions = {}): QueryClient {
  const onError = (error: unknown) => {
    // Any 401, a failed sign-in (INVALID_CREDENTIALS) included: there is nothing cached then.
    if (error instanceof ApiRequestError && error.status === 401) void signOutLocally(client);
    // The cached manager is out of date (a required password change, a role taken away while the
    // panel was open): ask the server again, and the pages follow what it says.
    if (
      isApiRequestError(error, AuthErrorCode.passwordChangeRequired) ||
      isApiRequestError(error, 'FORBIDDEN')
    ) {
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

/** Forgets the signed-in manager and everything cached for them, at once. */
function clearSignedInState(client: QueryClient): void {
  dropAllButCurrentManager(client);
  // Results of actions (an issued password among them) must not outlive the session either.
  client.getMutationCache().clear();
  client.setQueryData(CURRENT_MANAGER_KEY, null);
}

/**
 * A GET /auth/me already on its way may still carry the manager: it is cancelled first, so it
 * cannot sign them back in on screen after the server has ended the session.
 */
function cancelCurrentManagerCheck(client: QueryClient): Promise<void> {
  return client.cancelQueries({ queryKey: CURRENT_MANAGER_KEY });
}

async function signOutLocally(client: QueryClient): Promise<void> {
  await cancelCurrentManagerCheck(client);
  clearSignedInState(client);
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
    onSuccess: async () => {
      await cancelCurrentManagerCheck(client);
      // In this order, in one go: the sign-in form must not see the manager and send them home.
      void navigate('/login', { replace: true });
      clearSignedInState(client);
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

Expected: PASS. `Test Files  42 passed (42)` и `Tests  470 passed (470)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  470 passed (470)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): the managers section lists every account, for administrators only"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Действия с учётными записями


Добавить менеджера, изменить имя и роль, отключить (с подтверждением), включить, сбросить пароль (с подтверждением); выданный пароль показывается один раз; отказы сервера — по кодам.

**Files:**
- Create: `apps/admin/src/managers/managers-error.ts`
- Create: `apps/admin/src/managers/issued-password.tsx`
- Create: `apps/admin/src/managers/role-picker.tsx`
- Create: `apps/admin/src/managers/create-manager-dialog.tsx`
- Create: `apps/admin/src/managers/edit-manager-dialog.tsx`
- Create: `apps/admin/src/managers/switch-off-dialog.tsx`
- Create: `apps/admin/src/managers/reset-password-dialog.tsx`
- Modify: `apps/admin/src/pages/managers-page.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/app.tsx` (весь файл каждый)
- Modify: `apps/admin/src/test/render-app.tsx` (весь файл: `env="test"`)
- Test: `apps/admin/src/managers/manager-actions.spec.tsx`

**Interfaces:**
- Consumes (Task 4): хуки раздела, `ManagersPage`, `errorMessage`; (Task 1): `CreateManagerRequestSchema`, `ManagerNameSchema`, `ManagersErrorCode`.
- Produces: `managersErrorMessage(error, t)`; `IssuedPassword({ name, password, onDone })` (пароль в поле только для чтения с подписью «Выданный пароль», «Скопировать», предупреждение «показывается один раз»); диалоги создания и сброса не закрываются ничем, кроме «Готово», пока запрос идёт или пароль на экране; `RolePicker`; `CreateManagerDialog({ opened, onClose })`; `EditManagerDialog({ manager, isSelf, onClose })` (отправляет только изменённое); `SwitchOffDialog`, `ResetPasswordDialog`; `App({ …, env })`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/admin/src/test/render-app.tsx` целиком на:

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
      <App i18n={createI18n()} queryClient={queryClient} env="test" />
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

Создайте `apps/admin/src/managers/manager-actions.spec.tsx`:

```tsx
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FetchMock, type MockResponse, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const ME = {
  id: MANAGER.id,
  email: MANAGER.email,
  name: MANAGER.name,
  role: 'admin',
  active: true,
  mustChangePassword: false,
  createdAt: '2026-10-01T05:00:00.000Z',
} as const;
const BORIS = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  email: 'boris@example.com',
  name: 'Борис',
  role: 'manager',
  active: true,
  mustChangePassword: false,
  createdAt: '2026-10-02T05:00:00.000Z',
} as const;
const VERA = {
  ...BORIS,
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  email: 'vera@example.com',
  name: 'Вера',
  active: false,
} as const;

function signedInAdmin(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/managers', { status: 200, body: { managers: [ME, BORIS, VERA] } });
  return api;
}

const rowOf = (name: string) => screen.getByRole('row', { name: new RegExp(name) });
const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);

describe('changing accounts in the «Менеджеры» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens an account and shows its password once', async () => {
    const api = signedInAdmin();
    api.on('POST', '/managers', {
      status: 201,
      body: {
        manager: {
          ...BORIS,
          id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d14',
          email: 'gleb@example.com',
          name: 'Глеб',
          mustChangePassword: true,
        },
        temporaryPassword: 'Xk3-issued-once-pw',
      },
    });
    const { user } = renderApp('/managers');

    await user.click(await screen.findByRole('button', { name: 'Добавить менеджера' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый менеджер' });
    await user.type(within(dialog).getByLabelText('Почта', { exact: false }), ' gleb@example.com ');
    await user.type(within(dialog).getByLabelText('Имя', { exact: false }), 'Глеб');
    await user.click(within(dialog).getByRole('radio', { name: 'Администратор' }));
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    const issued = await screen.findByRole('dialog', { name: 'Пароль выдан' });
    expect(within(issued).getByLabelText('Выданный пароль')).toHaveValue('Xk3-issued-once-pw');
    expect(within(issued).getByText(/показывается один раз/)).toBeInTheDocument();
    expect(requests(api, 'POST /api/managers')[0]?.body).toEqual({
      email: 'gleb@example.com',
      name: 'Глеб',
      role: 'admin',
    });
    await waitFor(() => {
      expect(requests(api, 'GET /api/managers').length).toBeGreaterThan(1);
    });

    await user.click(within(issued).getByRole('button', { name: 'Готово' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByDisplayValue('Xk3-issued-once-pw')).not.toBeInTheDocument();
  });

  it('checks the form before asking the server, and says when the email is taken', async () => {
    const api = signedInAdmin();
    api.on('POST', '/managers', {
      status: 409,
      body: { statusCode: 409, code: 'MANAGER_EMAIL_TAKEN', message: 'Taken' },
    });
    const { user } = renderApp('/managers');
    await user.click(await screen.findByRole('button', { name: 'Добавить менеджера' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый менеджер' });

    await user.type(within(dialog).getByLabelText('Почта', { exact: false }), 'not-an-address');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));
    expect(within(dialog).getByText('Введите адрес почты')).toBeInTheDocument();
    expect(within(dialog).getByText('Введите имя (до 100 символов)')).toBeInTheDocument();
    expect(requests(api, 'POST /api/managers')).toHaveLength(0);

    await user.clear(within(dialog).getByLabelText('Почта', { exact: false }));
    await user.type(within(dialog).getByLabelText('Почта', { exact: false }), BORIS.email);
    await user.type(within(dialog).getByLabelText('Имя', { exact: false }), 'Борис');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    expect(await within(dialog).findByText('Эта почта уже занята')).toBeInTheDocument();
  });

  it('renames and changes the role, sending only what changed', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/managers/${BORIS.id}`, { status: 200, body: { manager: BORIS } });
    const { user } = renderApp('/managers');

    await user.click(
      within(await screen.findByRole('row', { name: /Борис/ })).getByRole('button', {
        name: 'Изменить',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Изменить учётную запись' });
    await user.click(within(dialog).getByRole('radio', { name: 'Администратор' }));
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(requests(api, `PATCH /api/managers/${BORIS.id}`)[0]?.body).toEqual({ role: 'admin' });
  });

  it('keeps an administrator from changing their own role or switching themselves off', async () => {
    signedInAdmin();
    const { user } = renderApp('/managers');

    const own = await screen.findByRole('row', { name: /Анна/ });
    expect(within(own).queryByRole('button', { name: 'Отключить' })).not.toBeInTheDocument();
    expect(within(own).queryByRole('button', { name: 'Сбросить пароль' })).not.toBeInTheDocument();
    await user.click(within(own).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Изменить учётную запись' });
    expect(within(dialog).getByRole('radio', { name: 'Менеджер' })).toBeDisabled();
    expect(within(dialog).getByText('Свою роль изменить нельзя')).toBeInTheDocument();
  });

  it('explains a change refused because the account no longer exists', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/managers/${BORIS.id}`, {
      status: 404,
      body: { statusCode: 404, code: 'MANAGER_NOT_FOUND', message: 'Manager not found' },
    });
    const { user } = renderApp('/managers');

    await user.click(
      within(await screen.findByRole('row', { name: /Борис/ })).getByRole('button', {
        name: 'Изменить',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Изменить учётную запись' });
    await user.click(within(dialog).getByRole('radio', { name: 'Администратор' }));
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Учётная запись не найдена');
  });

  it('keeps a password shown once from being closed by Esc, the X or a failed refresh', async () => {
    const api = signedInAdmin();
    api.on('POST', `/managers/${BORIS.id}/password-reset`, {
      status: 200,
      body: { temporaryPassword: 'Kp2-kept-on-screen' },
    });
    const { user, queryClient } = renderApp('/managers');
    await user.click(
      within(await screen.findByRole('row', { name: /Борис/ })).getByRole('button', {
        name: 'Сбросить пароль',
      }),
    );
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Сбросить пароль' })).getByRole('button', {
        name: 'Выдать новый пароль',
      }),
    );
    const issued = await screen.findByRole('dialog', { name: 'Пароль выдан' });

    await user.keyboard('{Escape}');
    api.on('GET', '/managers', { status: 502, text: '<html>Bad Gateway</html>' });
    await queryClient.refetchQueries({ queryKey: ['managers'] });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByRole('dialog', { name: 'Пароль выдан' })).toBe(issued);
    expect(
      within(issued)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Скопировать', 'Готово']);
    expect(within(issued).getByLabelText('Выданный пароль')).toHaveValue('Kp2-kept-on-screen');
  });

  it('shows the password at once even when the list refresh after it hangs', async () => {
    const api = signedInAdmin();
    api.on('POST', `/managers/${BORIS.id}/password-reset`, () => {
      // From now on the list does not answer at all.
      api.on('GET', '/managers', () => new Promise<MockResponse>(() => undefined));
      return { status: 200, body: { temporaryPassword: 'Hn4-not-waiting' } };
    });
    const { user } = renderApp('/managers');
    await user.click(
      within(await screen.findByRole('row', { name: /Борис/ })).getByRole('button', {
        name: 'Сбросить пароль',
      }),
    );
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Сбросить пароль' })).getByRole('button', {
        name: 'Выдать новый пароль',
      }),
    );

    const issued = await screen.findByRole('dialog', { name: 'Пароль выдан' });
    expect(within(issued).getByLabelText('Выданный пароль')).toHaveValue('Hn4-not-waiting');
  });

  it('cannot be closed while the account is being opened: the answer carries the password', async () => {
    const api = signedInAdmin();
    let answer: ((reply: MockResponse) => void) | undefined;
    api.on(
      'POST',
      '/managers',
      () =>
        new Promise<MockResponse>((resolve) => {
          answer = resolve;
        }),
    );
    const { user } = renderApp('/managers');
    await user.click(await screen.findByRole('button', { name: 'Добавить менеджера' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый менеджер' });
    await user.type(within(dialog).getByLabelText('Почта', { exact: false }), 'gleb@example.com');
    await user.type(within(dialog).getByLabelText('Имя', { exact: false }), 'Глеб');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));
    await waitFor(() => {
      expect(answer).toBeDefined();
    });

    expect(within(dialog).getByRole('button', { name: 'Отмена' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Новый менеджер' })).toBeInTheDocument();

    answer?.({
      status: 201,
      body: {
        manager: {
          ...BORIS,
          id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15',
          email: 'gleb@example.com',
          name: 'Глеб',
        },
        temporaryPassword: 'Gl3-answered-later',
      },
    });
    const issued = await screen.findByRole('dialog', { name: 'Пароль выдан' });
    expect(within(issued).getByLabelText('Выданный пароль')).toHaveValue('Gl3-answered-later');
  });

  it('switches an account off only after a confirmation', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/managers/${BORIS.id}`, {
      status: 200,
      body: { manager: { ...BORIS, active: false } },
    });
    const { user } = renderApp('/managers');

    await user.click(
      within(await screen.findByRole('row', { name: /Борис/ })).getByRole('button', {
        name: 'Отключить',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Отключить учётную запись' });
    expect(within(dialog).getByText(/все её сеансы завершатся сразу/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(requests(api, `PATCH /api/managers/${BORIS.id}`)).toHaveLength(0);

    await user.click(within(rowOf('Борис')).getByRole('button', { name: 'Отключить' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Отключить учётную запись' })).getByRole(
        'button',
        { name: 'Отключить' },
      ),
    );

    await waitFor(() => {
      expect(requests(api, `PATCH /api/managers/${BORIS.id}`)[0]?.body).toEqual({ active: false });
    });
  });

  it('switches an account back on at once', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/managers/${VERA.id}`, {
      status: 200,
      body: { manager: { ...VERA, active: true } },
    });
    const { user } = renderApp('/managers');

    await user.click(
      within(await screen.findByRole('row', { name: /Вера/ })).getByRole('button', {
        name: 'Включить',
      }),
    );

    await waitFor(() => {
      expect(requests(api, `PATCH /api/managers/${VERA.id}`)[0]?.body).toEqual({ active: true });
    });
  });

  it('resets a password after a confirmation and shows the new one once', async () => {
    const api = signedInAdmin();
    api.on('POST', `/managers/${BORIS.id}/password-reset`, {
      status: 200,
      body: { temporaryPassword: 'Nw7-reset-once-pw' },
    });
    const { user } = renderApp('/managers');

    await user.click(
      within(await screen.findByRole('row', { name: /Борис/ })).getByRole('button', {
        name: 'Сбросить пароль',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Сбросить пароль' });
    await user.click(within(dialog).getByRole('button', { name: 'Выдать новый пароль' }));

    const issued = await screen.findByRole('dialog', { name: 'Пароль выдан' });
    expect(within(issued).getByLabelText('Выданный пароль')).toHaveValue('Nw7-reset-once-pw');
    expect(requests(api, `POST /api/managers/${BORIS.id}/password-reset`)).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. все одиннадцать тестов `manager-actions.spec.tsx` падают с `TestingLibraryElementError`: кнопок ещё нет (`Unable to find role="button" and name "Добавить менеджера"`, `Unable to find an accessible element with the role "button" and name "Изменить"`, то же для «Отключить», «Включить», «Сбросить пароль»). Строки `Test Files  1 failed | 42 passed (43)` и `Tests  11 failed | 470 passed (481)`.

- [ ] **Step 3: Написать диалоги**

Создайте `apps/admin/src/managers/managers-error.ts`:

```ts
import { ManagersErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused change in the «Менеджеры» section, by the API's code. */
export function managersErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, ManagersErrorCode.emailTaken))
    return t('managers.errors.emailTaken');
  if (isApiRequestError(error, ManagersErrorCode.notFound)) return t('managers.errors.notFound');
  if (isApiRequestError(error, ManagersErrorCode.ownAccess)) return t('managers.errors.ownAccess');
  if (isApiRequestError(error, ManagersErrorCode.ownPassword)) {
    return t('managers.errors.ownPassword');
  }
  return errorMessage(error, t);
}
```

Создайте `apps/admin/src/managers/issued-password.tsx`:

```tsx
import { Alert, Button, CopyButton, Group, Stack, Text, TextInput } from '@mantine/core';
import { useTranslation } from 'react-i18next';

/**
 * A password the server has just issued. It exists only in this response: once the dialog closes,
 * nobody can see it again (a new one can be issued).
 */
export function IssuedPassword({
  name,
  password,
  onDone,
}: {
  name: string;
  password: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Stack>
      <Text>{t('managers.issued.intro', { name })}</Text>
      <Group gap="xs" wrap="nowrap" align="flex-end">
        <TextInput
          label={t('managers.issued.password')}
          value={password}
          readOnly
          flex={1}
          styles={{ input: { fontFamily: 'monospace' } }}
          onFocus={(event) => event.currentTarget.select()}
        />
        <CopyButton value={password}>
          {({ copied, copy }) => (
            <Button variant="light" size="xs" onClick={copy}>
              {copied ? t('managers.issued.copied') : t('managers.issued.copy')}
            </Button>
          )}
        </CopyButton>
      </Group>
      <Alert color="yellow">{t('managers.issued.once')}</Alert>
      <Group justify="flex-end">
        <Button onClick={onDone}>{t('managers.issued.done')}</Button>
      </Group>
    </Stack>
  );
}
```

Создайте `apps/admin/src/managers/role-picker.tsx`:

```tsx
import type { ManagerRole } from '@amin/contracts';
import { Group, Radio } from '@mantine/core';
import { useTranslation } from 'react-i18next';

export function RolePicker({
  value,
  onChange,
  disabled,
  description,
}: {
  value: ManagerRole;
  onChange: (role: ManagerRole) => void;
  disabled?: boolean;
  description?: string;
}) {
  const { t } = useTranslation();
  return (
    <Radio.Group
      label={t('managers.role')}
      description={description}
      value={value}
      onChange={onChange}
    >
      <Group mt="xs">
        <Radio value="manager" label={t('roles.manager')} disabled={disabled} />
        <Radio value="admin" label={t('roles.admin')} disabled={disabled} />
      </Group>
    </Radio.Group>
  );
}
```

Создайте `apps/admin/src/managers/create-manager-dialog.tsx`:

```tsx
import {
  CreateManagerRequestSchema,
  type CreateManagerResponse,
  MANAGER_NAME_MAX_LENGTH,
  type ManagerRole,
  ManagersErrorCode,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { IssuedPassword } from './issued-password.js';
import { managersErrorMessage } from './managers-error.js';
import { RolePicker } from './role-picker.js';
import { useCreateManager } from './use-managers.js';

/** Opens an account; the generated password is shown once, right here. */
export function CreateManagerDialog({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const create = useCreateManager();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<ManagerRole>('manager');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; name?: string }>({});
  const [created, setCreated] = useState<CreateManagerResponse>();

  const close = () => {
    setEmail('');
    setName('');
    setRole('manager');
    setFieldErrors({});
    setCreated(undefined);
    create.reset();
    onClose();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = CreateManagerRequestSchema.safeParse({ email, name, role });
    if (!parsed.success) {
      const invalid = new Set(parsed.error.issues.map((issue) => issue.path[0]));
      setFieldErrors({
        email: invalid.has('email') ? t('managers.form.invalidEmail') : undefined,
        name: invalid.has('name')
          ? t('managers.form.nameRequired', { max: MANAGER_NAME_MAX_LENGTH })
          : undefined,
      });
      return;
    }
    setFieldErrors({});
    create.mutate(parsed.data, { onSuccess: setCreated });
  };

  const emailTaken = isApiRequestError(create.error, ManagersErrorCode.emailTaken);
  // A password shown once, or a request on its way (its answer carries the password), must not
  // be lost to Esc, the close button or a stray click: only «Готово» closes then.
  const locked = created !== undefined || create.isPending;

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={created ? t('managers.issued.title') : t('managers.create.title')}
      closeOnClickOutside={!locked}
      closeOnEscape={!locked}
      withCloseButton={!locked}
    >
      {created ? (
        <IssuedPassword
          name={created.manager.name}
          password={created.temporaryPassword}
          onDone={close}
        />
      ) : (
        <form onSubmit={onSubmit} noValidate>
          <Stack>
            <TextInput
              label={t('managers.email')}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
              error={
                fieldErrors.email ?? (emailTaken ? t('managers.errors.emailTaken') : undefined)
              }
              required
              data-autofocus
            />
            <TextInput
              label={t('managers.name')}
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              error={fieldErrors.name}
              required
            />
            <RolePicker value={role} onChange={setRole} />
            {create.error && !emailTaken && (
              <Alert color="red" role="alert">
                {managersErrorMessage(create.error, t)}
              </Alert>
            )}
            <Group justify="flex-end">
              <Button variant="default" onClick={close} disabled={create.isPending}>
                {t('managers.cancel')}
              </Button>
              <Button type="submit" loading={create.isPending}>
                {t('managers.create.submit')}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  );
}
```

Создайте `apps/admin/src/managers/edit-manager-dialog.tsx`:

```tsx
import {
  type Manager,
  MANAGER_NAME_MAX_LENGTH,
  ManagerNameSchema,
  type ManagerRole,
  type UpdateManagerRequest,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { managersErrorMessage } from './managers-error.js';
import { RolePicker } from './role-picker.js';
import { useUpdateManager } from './use-managers.js';

/** Renames an account and changes its role. An administrator cannot change their own role. */
export function EditManagerDialog({
  manager,
  isSelf,
  onClose,
}: {
  manager: Manager;
  isSelf: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateManager();
  const [name, setName] = useState(manager.name);
  const [role, setRole] = useState<ManagerRole>(manager.role);
  const [nameError, setNameError] = useState<string>();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsedName = ManagerNameSchema.safeParse(name);
    if (!parsedName.success) {
      setNameError(t('managers.form.nameRequired', { max: MANAGER_NAME_MAX_LENGTH }));
      return;
    }
    setNameError(undefined);
    const body: UpdateManagerRequest = {
      ...(parsedName.data !== manager.name ? { name: parsedName.data } : {}),
      ...(role !== manager.role ? { role } : {}),
    };
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    update.mutate({ id: manager.id, body }, { onSuccess: onClose });
  };

  return (
    <Modal opened onClose={onClose} title={t('managers.edit.title')}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <TextInput
            label={t('managers.name')}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            error={nameError}
            required
            data-autofocus
          />
          <RolePicker
            value={role}
            onChange={setRole}
            disabled={isSelf}
            description={isSelf ? t('managers.edit.ownRole') : undefined}
          />
          {update.error && (
            <Alert color="red" role="alert">
              {managersErrorMessage(update.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('managers.cancel')}
            </Button>
            <Button type="submit" loading={update.isPending}>
              {t('managers.edit.submit')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
```

Создайте `apps/admin/src/managers/switch-off-dialog.tsx`:

```tsx
import type { Manager } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { managersErrorMessage } from './managers-error.js';
import { useUpdateManager } from './use-managers.js';

/** Switching an account off ends its sessions at once, so it is confirmed first. */
export function SwitchOffDialog({ manager, onClose }: { manager: Manager; onClose: () => void }) {
  const { t } = useTranslation();
  const update = useUpdateManager();
  return (
    <Modal opened onClose={onClose} title={t('managers.switchOff.title')}>
      <Stack>
        <Text>{t('managers.switchOff.message', { name: manager.name })}</Text>
        {update.error && (
          <Alert color="red" role="alert">
            {managersErrorMessage(update.error, t)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('managers.cancel')}
          </Button>
          <Button
            color="red"
            loading={update.isPending}
            onClick={() =>
              update.mutate({ id: manager.id, body: { active: false } }, { onSuccess: onClose })
            }
          >
            {t('managers.switchOff.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
```

Создайте `apps/admin/src/managers/reset-password-dialog.tsx`:

```tsx
import type { Manager } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { IssuedPassword } from './issued-password.js';
import { managersErrorMessage } from './managers-error.js';
import { useResetManagerPassword } from './use-managers.js';

/** Issues a new password after a confirmation, and shows it once. */
export function ResetPasswordDialog({
  manager,
  onClose,
}: {
  manager: Manager;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const reset = useResetManagerPassword();
  const issued = reset.data?.temporaryPassword;
  // As in CreateManagerDialog: only «Готово» closes once a password is (or is about to be) shown.
  const locked = issued !== undefined || reset.isPending;
  return (
    <Modal
      opened
      onClose={onClose}
      title={issued ? t('managers.issued.title') : t('managers.reset.title')}
      closeOnClickOutside={!locked}
      closeOnEscape={!locked}
      withCloseButton={!locked}
    >
      {issued ? (
        <IssuedPassword name={manager.name} password={issued} onDone={onClose} />
      ) : (
        <Stack>
          <Text>{t('managers.reset.message', { name: manager.name })}</Text>
          {reset.error && (
            <Alert color="red" role="alert">
              {managersErrorMessage(reset.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={reset.isPending}>
              {t('managers.cancel')}
            </Button>
            <Button color="red" loading={reset.isPending} onClick={() => reset.mutate(manager.id)}>
              {t('managers.reset.submit')}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
```

Замените содержимое `apps/admin/src/pages/managers-page.tsx` целиком на:

```tsx
import type { Manager } from '@amin/contracts';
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
import { useCurrentManager } from '../auth/session.js';
import { formatDate } from '../format.js';
import { CreateManagerDialog } from '../managers/create-manager-dialog.js';
import { EditManagerDialog } from '../managers/edit-manager-dialog.js';
import { managersErrorMessage } from '../managers/managers-error.js';
import { ResetPasswordDialog } from '../managers/reset-password-dialog.js';
import { SwitchOffDialog } from '../managers/switch-off-dialog.js';
import { useManagers, useUpdateManager } from '../managers/use-managers.js';

type Dialog =
  { kind: 'create' } | { kind: 'edit' | 'switchOff' | 'reset'; manager: Manager } | undefined;

function StatusBadges({ manager }: { manager: Manager }) {
  const { t } = useTranslation();
  return (
    <Group gap={4}>
      {manager.active ? (
        <Badge color="green" variant="light">
          {t('managers.active')}
        </Badge>
      ) : (
        <Badge color="gray" variant="light">
          {t('managers.inactive')}
        </Badge>
      )}
      {manager.active && manager.mustChangePassword && (
        <Badge color="yellow" variant="light">
          {t('managers.mustChangePassword')}
        </Badge>
      )}
    </Group>
  );
}

/** The «Менеджеры» section: every account with its role and state. */
export function ManagersPage() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const managers = useManagers();
  const switchOn = useUpdateManager();
  const [dialog, setDialog] = useState<Dialog>();
  const closeDialog = () => setDialog(undefined);

  // Only a list that never loaded blocks the page: a failed background refresh keeps the list
  // and any dialog open on it (a password shown once among them).
  if (managers.data === undefined && !managers.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (managers.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(managers.error, t)}
        </Alert>
        <Button onClick={() => void managers.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>{t('managers.title')}</Title>
        <Button onClick={() => setDialog({ kind: 'create' })}>{t('managers.create.open')}</Button>
      </Group>
      {switchOn.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => switchOn.reset()}>
          {managersErrorMessage(switchOn.error, t)}
        </Alert>
      )}
      <Table.ScrollContainer minWidth={640}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('managers.name')}</Table.Th>
              <Table.Th>{t('managers.email')}</Table.Th>
              <Table.Th>{t('managers.role')}</Table.Th>
              <Table.Th>{t('managers.status')}</Table.Th>
              <Table.Th>{t('managers.createdAt')}</Table.Th>
              <Table.Th>{t('managers.actions')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {managers.data.map((manager) => (
              <Table.Tr key={manager.id}>
                <Table.Td>
                  {manager.name}
                  {manager.id === me.data?.id && (
                    <Text span c="dimmed">
                      {' '}
                      {t('managers.you')}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>{manager.email}</Table.Td>
                <Table.Td>{t(`roles.${manager.role}`)}</Table.Td>
                <Table.Td>
                  <StatusBadges manager={manager} />
                </Table.Td>
                <Table.Td>{formatDate(manager.createdAt)}</Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <Button
                      size="xs"
                      variant="subtle"
                      onClick={() => setDialog({ kind: 'edit', manager })}
                    >
                      {t('managers.edit.open')}
                    </Button>
                    {/* An administrator does not switch themselves off or reset their own password. */}
                    {manager.id !== me.data?.id &&
                      (manager.active ? (
                        <Button
                          size="xs"
                          variant="subtle"
                          color="red"
                          onClick={() => setDialog({ kind: 'switchOff', manager })}
                        >
                          {t('managers.switchOff.open')}
                        </Button>
                      ) : (
                        <Button
                          size="xs"
                          variant="subtle"
                          loading={switchOn.isPending && switchOn.variables.id === manager.id}
                          onClick={() =>
                            switchOn.mutate({ id: manager.id, body: { active: true } })
                          }
                        >
                          {t('managers.switchOn')}
                        </Button>
                      ))}
                    {manager.id !== me.data?.id && (
                      <Button
                        size="xs"
                        variant="subtle"
                        onClick={() => setDialog({ kind: 'reset', manager })}
                      >
                        {t('managers.reset.open')}
                      </Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <CreateManagerDialog opened={dialog?.kind === 'create'} onClose={closeDialog} />
      {dialog?.kind === 'edit' && (
        <EditManagerDialog
          key={dialog.manager.id}
          manager={dialog.manager}
          isSelf={dialog.manager.id === me.data?.id}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === 'switchOff' && (
        <SwitchOffDialog manager={dialog.manager} onClose={closeDialog} />
      )}
      {dialog?.kind === 'reset' && (
        <ResetPasswordDialog manager={dialog.manager} onClose={closeDialog} />
      )}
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  43 passed (43)` и `Tests  481 passed (481)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  481 passed (481)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src
git commit -m "feat(admin): open, change, switch off and reset accounts from the managers section"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: Описание и проверка в браузере


Раздел «Менеджеры» в README; сценарий Playwright: администратор создаёт менеджера, менеджер входит и не видит раздела, после отключения его сессия заканчивается.

**Files:**
- Modify: `README.md` (весь файл: раздел «Менеджеры», описание `pnpm e2e`)
- Modify: `apps/admin/e2e/sign-in.e2e.ts` (весь файл)

**Interfaces:**
- Consumes: всё, что сделали задачи 1–5; `pnpm create-admin`, собранные `apps/api/dist` и `apps/admin/dist`.
- Produces: второй сценарий в `sign-in.e2e.ts` (файл в режиме `serial`: второй сценарий входит с паролем, который выбрал первый); второй браузерный контекст для менеджера.

- [ ] **Step 1: Сценарий и описание**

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
  expect(consoleErrors.filter((text) => !text.includes('401'))).toEqual([]);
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
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; видна в админке с части 6; вернуть в работу — `redrive`). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут и сессии — истёкшие, старше 90 дней или деактивированных менеджеров.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- В разработке (`pnpm dev`) админку отдаёт Vite на http://127.0.0.1:5173 и передаёт запросы `/api` на backend (порт 3000) с исходным заголовком `Host` — для браузера это один сайт, как в production, поэтому cookie и проверка `Origin` работают без исключений. Открывайте админку в разработке только по адресу http://127.0.0.1:5173: backend на порту 3000 может отдавать старую сборку из `apps/admin/dist`, оставшуюся от прежнего `pnpm build`, — на неё не смотрите. Войти можно учётной записью из `pnpm create-admin`.
- В production админку отдаёт сам web-процесс: собранная `apps/admin/dist` (`pnpm build`) раздаётся рядом с API — файлы из `assets/` с кешем на год (в имени хеш содержимого), `index.html` без кеша, любой другой путь вне `/api` (`/managers`, перезагрузка страницы) получает `index.html`, а неизвестный путь под `/api` и отсутствующий файл — ошибку 404 в формате API. Каталог задаёт `ADMIN_DIST_DIR`; без неё используется `apps/admin/dist`, если она собрана. Файлы сборки web находит при старте: после новой сборки админки перезапустите web. Файлы, чьё имя начинается с точки, не раздаются; карты исходников в сборку не попадают.
- Тесты админки — `apps/admin/src/**/*.spec.{ts,tsx}` в happy-dom, входят в `pnpm test`. Проверка в настоящем браузере — `pnpm e2e` (Playwright в установленном Google Chrome): нужен запущенный собранный сервер и учётная запись администратора с выданным паролем (сценарий ещё создаёт через раздел «Менеджеры» учётную запись менеджера и отключает её), адрес и данные передаются через `E2E_BASE_URL`, `E2E_EMAIL`, `E2E_PASSWORD` (сценарий целиком — в планах частей 5 и 6 и в CI части 7). Проверка меняет выданный пароль на новый, поэтому для каждого запуска `pnpm e2e` нужна новая учётная запись из `pnpm create-admin`.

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

Expected: код выхода 0; `Tests  481 passed (481)`. Сборка создаёт `apps/admin/dist` — собранный web раздаёт админку.

- [ ] **Step 3: Проверить собранный сервер и админку в браузере**

Нужен установленный Google Chrome. Сценарий тот же, что в части 5: свежая база (имя вида `amin_test_<13 цифр>_<6 hex>`), миграции, администратор из `pnpm create-admin`, собранный web на порту 3100, `pnpm e2e`. Сохраните его в файл вне репозитория, например `/tmp/amin-admin-smoke.sh` (без строк-ограничителей кода), и запустите `bash /tmp/amin-admin-smoke.sh` из корня репозитория:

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
e2e exit: 0 3 passed
web exit: 0
error lines: 0
```

Если строка `timed out: …` появилась вместо ожидаемой — расхождение, остановитесь и сообщите. После сценария `pgrep -fl dist/main.js` ничего не выводит.

- [ ] **Step 4: Коммит**

```bash
git add README.md apps/admin/e2e
git commit -m "docs: describe the managers section; check it in a real browser"
```

Run: `git status --short`

Expected: пустой вывод.
