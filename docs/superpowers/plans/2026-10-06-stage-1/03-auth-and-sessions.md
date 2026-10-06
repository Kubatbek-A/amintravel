# Этап 1, часть 3. Вход и сессии — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Вход менеджера по почте и паролю, сессии в базе и cookie, обязательная смена выданного пароля, ограничение попыток входа, защита всех маршрутов (сессия, роли, запросы с чужих сайтов) и команда создания первого администратора.

**Architecture:** Пароли хешируются scrypt из Node.js (`apps/api/src/auth/password.ts`); параметры записаны в самом хеше. Сессия — случайный токен в cookie `amin_session`, в таблице `manager_sessions` лежит его SHA-256; все проверки идут в базе, web-процесс состояния не хранит. Попытки входа пишутся в таблицу `login_attempts` (миграция `0002`), по ней считаются ограничения. Три глобальных guard'а в `AuthModule` проходят в порядке: `SameOriginGuard` (заголовок `Origin` у запросов, меняющих данные) → `SessionGuard` (cookie, продление сессии, обязательная смена пароля) → `RolesGuard` (`@Roles()`); открытые маршруты помечены `@Public()`. Маршруты `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/password` — в `AuthController`. Первого администратора создаёт `node dist/create-admin.js`, печатая сгенерированный пароль один раз.

**Tech Stack:** то же, что в частях 1–2, плюс `@fastify/cookie` 11.1.2. Хеширование — `node:crypto` (`scrypt`, `timingSafeEqual`, `randomBytes`), без сторонних библиотек.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 4 (таблица `managers`), 9 (`POST /auth/login`, `/auth/logout`, `/auth/password`), 12 (безопасность: хеш пароля, сессия в защищённой cookie с ограниченным сроком, обязательная смена первого пароля, ограничение попыток входа), 14. Общий план этапа: `docs/superpowers/plans/2026-10-06-stage-1/README.md` — раздел 3 (scrypt N=2^16, r=8, p=2; сессии: случайный токен в cookie HttpOnly/Secure/SameSite=Lax, в базе хеш), раздел 5 «Часть 3» и «Учесть из части 2».

**Откуда взят код плана.** Как и в частях 1–2: весь код собран в черновой копии репозитория задача за задачей; после каждой задачи `pnpm check` завершался с кодом 0, «красные» запуски давали именно те сообщения, что указаны в шагах; текст файлов вставлен скриптом. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите.

**Решения части 3** (спецификация их не задаёт; выбраны здесь, легко поменять — каждое живёт в одной константе):

| Что | Значение | Где |
| --- | --- | --- |
| Срок сессии | 14 дней с последнего использования, не дольше 90 дней со входа; продление пишется не чаще раза в 10 минут | `SESSION_IDLE_MS`, `SESSION_ABSOLUTE_MS`, `SESSION_TOUCH_INTERVAL_MS` в `sessions.service.ts` |
| Пароль | длина 12–128 символов, других правил нет (NIST SP 800-63B); при входе принимается любая длина до 128 | `PASSWORD_MIN_LENGTH`, `PASSWORD_MAX_LENGTH` в `@amin/contracts` |
| Ограничение входа | 5 неудач на почту или 20 с одного адреса за 15 минут → 429 с `Retry-After: 900`; попытка резервируется до проверки пароля в одной транзакции под advisory-блокировками (почта, затем адрес), поэтому и одновременные запросы не обходят предел; заблокированная попытка не записывается. Неверный текущий пароль при смене пароля считается такой же неудачей | `MAX_FAILURES_PER_EMAIL`, `MAX_FAILURES_PER_IP`, `LOGIN_WINDOW_MS` в `login-attempts.service.ts` |
| Cookie | `amin_session`; `Secure` везде, кроме `NODE_ENV=development` (админка в разработке работает по http://localhost) | `session-cookie.ts` |
| Чужие сайты | у POST/PUT/PATCH/DELETE заголовок `Origin`, если он есть, должен совпадать по схеме, хосту и порту с адресом запроса, каким его видит Fastify (с учётом заголовков доверенного прокси); иначе 403 `CROSS_SITE_REQUEST` | `same-origin.guard.ts` |
| Пароль администратора | генерируется (20 символов), печатается один раз, при первом входе обязательно меняется | `create-admin.ts` |
| Сессия после смены пароля | все остальные сессии менеджера завершаются, текущая остаётся; новый хеш и отзыв сессий пишутся одной транзакцией (`withTransaction`) | `AuthService.changePassword` |

**Сколько тестов проходит после каждой задачи** (строка `Tests` в выводе `pnpm test`):

| После задачи | Tests | Test Files |
| --- | --- | --- |
| 1 | 233 passed | 20 passed |
| 2 | 250 passed | 21 passed |
| 3 | 271 passed | 22 passed |
| 4 | 287 passed | 23 passed |
| 5 | 301 passed | 26 passed |

**Часть готова, когда** все пять задач закоммичены, `pnpm check` из корня завершается с кодом 0, и собранный сервер проходит сценарий шага 7 задачи 5 на свежей базе: миграции применены (три), администратор создан командой, вход с неверным паролем — 401, с верным — 200 и cookie, смена пароля — 204, запрос с чужим `Origin` — 403, выход — 204, после него `GET /api/auth/me` — 401; в журнале нет ни почты, ни пароля.

## Global Constraints

Правила частей 1 и 2 (разделы Global Constraints их планов) действуют полностью. К ним добавляются:

1. **Пароли** — только через `hashPassword`/`verifyPassword` из `apps/api/src/auth/password.ts`; параметры хеша — `PASSWORD_HASH_PARAMS` (N=65536, r=8, p=2). Хеш пароля никогда не покидает процесс: наружу менеджер отдаётся только через `toCurrentManager()`.
2. **Сессии** — только через `SessionsService`: в базе хранится SHA-256 токена, сам токен существует в открытом виде только в cookie. Cookie ставится и снимается только функциями `setSessionCookie`/`clearSessionCookie` из `session-cookie.ts` (одни и те же атрибуты всегда).
3. **Все маршруты защищены глобально** тремя guard'ами из `AuthModule` (`APP_GUARD`, порядок: `SameOriginGuard`, `SessionGuard`, `RolesGuard`). Открытый маршрут помечается `@Public()`; маршрут, доступный при обязательной смене пароля, — `@AllowPasswordChangeRequired()`; ограничение по роли — `@Roles('admin')`; обработчик получает менеджера и сессию через `@CurrentAuth()`. Тестовые контроллеры-пробы, которые не проверяют доступ, помечаются `@Public()`.
4. **Один ответ на все неверные данные входа.** Неизвестная почта, неверный пароль и деактивированный менеджер дают 401 `INVALID_CREDENTIALS` с одним текстом; для неизвестной почты пароль сверяется с подставным хешем, чтобы время ответа было тем же.
5. **Журнал без персональных данных входа.** Строки входа и смены пароля содержат только `managerId`, `reason` и `revokedSessions`; почта, пароль, токен и cookie в журнал не попадают (заголовок `cookie` и так не входит в список разрешённых части 1). Ошибка команды `create-admin` пишется через сериализатор ошибок (`err`), не через `String(error)`: сообщение Drizzle повторяет параметры запроса, среди них — свежий хеш пароля.
6. **Попытки входа** — только через `LoginAttemptsService.reserve()` до проверки пароля и `markSucceeded()` после удачной: проверка предела и запись попытки идут в одной транзакции под advisory-блокировками почты и адреса, чтобы пачка одновременных запросов не прошла мимо предела; заблокированная попытка не записывается (блокировка не продлевает сама себя); успешная остаётся в таблице как успех и окно не сбрасывает. Неверный текущий пароль в `POST /api/auth/password` резервируется так же — через украденную сессию пароль не подобрать.
7. **Третье исключение из правила «пул один на процесс»** (часть 2, правило 3): команда `create-admin` создаёт свой пул, как мигратор, потому что работает вне приложения. Транзакции части — `LoginAttemptsService.reserve` и `AuthService.changePassword` — идут через `withTransaction(pool, …)`; сервисам, которым нужно писать внутри чужой транзакции (`setPassword`, `revokeOthers`), передаётся `tx` последним параметром.
8. **Схемы запросов, доступных без входа** (`LoginRequestSchema`), не содержат массивов — правило части 1.
9. **Новая зависимость** только одна: `@fastify/cookie` 11.1.2 (точная версия). Cookie не подписываются: значение — случайный токен, вне таблицы сессий он ничего не значит.
10. **Коды ошибок входа** — константы `AuthErrorCode` из `@amin/contracts`; админка (часть 5) переводит по ним.

## Review Focus

1. **Подбор пароля.** После 5 неудач на почту (в любом регистре) или 20 с одного адреса за 15 минут вход отвечает 429 с `Retry-After`, даже на верный пароль; пачка из десяти одновременных запросов даёт ровно пять записей и пять 401, остальные — 429; заблокированная попытка не записывается; успешный вход окно не сбрасывает; неверный текущий пароль при смене пароля считается и ведёт к тому же 429 — и для смены, и для входа. Тесты: Task 4, `auth-login.int-spec.ts` (`locks the email…`, `holds the limit against a burst…`, `locks an address…`); Task 2, `auth-storage.int-spec.ts` (`LoginAttemptsService`, в том числе `holds the limit against concurrent attempts`); Task 5, `auth-password.int-spec.ts` (`answers 429 after the login limit…`).
2. **Украденная cookie и чужой сайт.** Запрос с чужого сайта, меняющий данные, отклоняется до проверки сессии (403 `CROSS_SITE_REQUEST`; чужим считается и другой порт, и другая схема); выход и смена пароля отзывают сессии; деактивация менеджера делает его сессии недействительными сразу, а вход — невозможным (как неверные данные). Тесты: Task 3, `auth-guard.int-spec.ts` (`requests from other sites`, `refuses a session whose manager was deactivated since`); Task 5, `auth-password.int-spec.ts` (`…ends the other sessions`); Task 4 (`…a deactivated manager`).
3. **Время ответа не выдаёт, существует ли почта.** Медианы времени ответа для неизвестной почты и для неверного пароля отличаются меньше чем вдвое (оба пути хешируют). Тест: Task 4, `takes the same time for an unknown email as for a wrong password`.
4. **Утечки.** Хеш пароля не попадает в ответы (`toCurrentManager`); почта, пароль, токен — в журнал; при неверном `DATABASE_URL`/ошибке базы параметры запроса не попадают в журнал (часть 2). Тесты: Task 3 (`GET /api/auth/me describes…without secrets`), Task 4 (`writes neither the password nor the email to the log`), Task 5 (проверка `log.text()`).
5. **Обязательная смена пароля.** С выданным паролем доступны только `GET /api/auth/me`, `POST /api/auth/password`, `POST /api/auth/logout`; остальное — 403 `PASSWORD_CHANGE_REQUIRED`; после смены флаг снят и всё открыто. Тесты: Task 3 (`password change required`), Task 5 (`replaces the password, clears the must-change flag…`), Task 4 (`is open to a manager who still has to change the password`).
6. **Сессия, которой давно не пользовались или которая слишком стара.** 14 дней без использования или 90 дней со входа — 401 и cookie снята; использование продлевает срок не чаще раза в 10 минут и обновляет `Max-Age` cookie. Тесты: Task 2 (`SessionsService`), Task 3 (`extends the session…`, `leaves a recently used session…alone`).

---

### Task 1: Пароли, контракты входа и помощник части 2


Хеширование паролей scrypt с параметрами внутри хеша, zod-схемы запросов и ответов входа в `@amin/contracts`, и отложенное из части 2: `connectionStillUsable` экспортируется и покрыт тестом.

**Files:**
- Create: `packages/contracts/src/auth.ts`
- Test: `packages/contracts/src/auth.spec.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл)
- Create: `apps/api/src/auth/password.ts`
- Test: `apps/api/src/auth/password.spec.ts`
- Modify: `apps/api/src/db/client.ts` (весь файл: `connectionStillUsable` экспортируется)
- Modify: `apps/api/src/db/client.spec.ts` (весь файл: тесты `connectionStillUsable`)

**Interfaces:**
- Consumes (часть 2): `findPgError` из `apps/api/src/db/errors.ts`; (часть 1): соглашения `@amin/contracts` (только zod и типы, `import * as z from 'zod'`).
- Produces:
  - `@amin/contracts`: `ManagerRoleSchema` (`'manager' | 'admin'`), `type ManagerRole`; `EMAIL_MAX_LENGTH = 254`, `PASSWORD_MIN_LENGTH = 12`, `PASSWORD_MAX_LENGTH = 128`; `LoginRequestSchema` (`{ email, password }`: почта обрезается по краям и проверяется как адрес, пароль — как набран, 1–128 символов) и `type LoginRequest`; `ChangePasswordRequestSchema` (`{ currentPassword, newPassword }`, новый — 12–128) и `type ChangePasswordRequest`; `CurrentManagerSchema` (`{ id, email, name, role, mustChangePassword }`) и `type CurrentManager`; `LoginResponseSchema` (`{ manager: CurrentManager }`) и `type LoginResponse`; `AuthErrorCode` — `invalidCredentials: 'INVALID_CREDENTIALS'`, `tooManyAttempts: 'TOO_MANY_ATTEMPTS'`, `passwordChangeRequired: 'PASSWORD_CHANGE_REQUIRED'`, `invalidCurrentPassword: 'INVALID_CURRENT_PASSWORD'`, `crossSiteRequest: 'CROSS_SITE_REQUEST'` (Task 5 добавит `passwordUnchanged`);
  - `apps/api/src/auth/password.ts`: `PASSWORD_HASH_PARAMS = { N: 65_536, r: 8, p: 2 }`, `type ScryptParams`; `hashPassword(password, params?): Promise<string>` — строка `scrypt$N$r$p$<соль base64url>$<ключ base64url>` (соль 16 байт, ключ 32 байта, пароль нормализуется NFC); `verifyPassword(password, stored): Promise<boolean>` — параметры берёт из `stored`; `false` (а не исключение) для чужого формата, для параметров, которых scrypt не примет (N не степень двойки или 1, r > 32, p > 16) или которые требуют 128 МиБ и больше, и для любой ошибки самого scrypt; `generatePassword(): string` — 20 URL-safe символов (120 бит);
  - `apps/api/src/db/client.ts`: `connectionStillUsable(error: unknown): boolean` теперь экспортируется (поведение прежнее).

- [ ] **Step 1: Написать падающие тесты**

Создайте `packages/contracts/src/auth.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  ChangePasswordRequestSchema,
  CurrentManagerSchema,
  EMAIL_MAX_LENGTH,
  LoginRequestSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './auth.js';

describe('LoginRequestSchema', () => {
  it('trims and keeps the email as typed, and keeps the password byte for byte', () => {
    const parsed = LoginRequestSchema.parse({ email: '  Ana@Example.com ', password: ' pw ' });

    expect(parsed).toEqual({ email: 'Ana@Example.com', password: ' pw ' });
  });

  it.each([
    ['no at sign', { email: 'ana.example.com', password: 'x' }],
    ['empty password', { email: 'ana@example.com', password: '' }],
    [
      'password over the limit',
      { email: 'ana@example.com', password: 'x'.repeat(PASSWORD_MAX_LENGTH + 1) },
    ],
    [
      'email over the limit',
      { email: `${'a'.repeat(EMAIL_MAX_LENGTH)}@example.com`, password: 'x' },
    ],
    ['missing fields', {}],
  ])('rejects %s', (_name, body) => {
    expect(LoginRequestSchema.safeParse(body).success).toBe(false);
  });

  it('drops unknown properties', () => {
    const parsed = LoginRequestSchema.parse({ email: 'a@b.co', password: 'x', remember: true });

    expect(parsed).toEqual({ email: 'a@b.co', password: 'x' });
  });
});

describe('ChangePasswordRequestSchema', () => {
  it('requires a new password of at least the minimum length', () => {
    const tooShort = 'x'.repeat(PASSWORD_MIN_LENGTH - 1);
    const longEnough = 'x'.repeat(PASSWORD_MIN_LENGTH);

    expect(
      ChangePasswordRequestSchema.safeParse({ currentPassword: 'old', newPassword: tooShort })
        .success,
    ).toBe(false);
    expect(
      ChangePasswordRequestSchema.parse({ currentPassword: 'old', newPassword: longEnough }),
    ).toEqual({ currentPassword: 'old', newPassword: longEnough });
  });

  it('caps the new password at the maximum length', () => {
    const result = ChangePasswordRequestSchema.safeParse({
      currentPassword: 'old',
      newPassword: 'x'.repeat(PASSWORD_MAX_LENGTH + 1),
    });

    expect(result.success).toBe(false);
  });
});

describe('CurrentManagerSchema', () => {
  it('describes the signed-in manager without the password hash', () => {
    const manager = {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
      email: 'ana@example.com',
      name: 'Ana',
      role: 'admin',
      mustChangePassword: false,
    };

    expect(CurrentManagerSchema.parse({ ...manager, passwordHash: 'x' })).toEqual(manager);
  });

  it('rejects an unknown role', () => {
    const result = CurrentManagerSchema.safeParse({
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
      email: 'ana@example.com',
      name: 'Ana',
      role: 'owner',
      mustChangePassword: false,
    });

    expect(result.success).toBe(false);
  });
});
```

Создайте `apps/api/src/auth/password.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  generatePassword,
  hashPassword,
  PASSWORD_HASH_PARAMS,
  verifyPassword,
} from './password.js';

describe('password hashing', () => {
  it('writes the algorithm and its parameters into the hash', async () => {
    const hash = await hashPassword('correct horse battery staple');

    const [algorithm, n, r, p, salt, key] = hash.split('$');
    expect(algorithm).toBe('scrypt');
    expect([n, r, p].map(Number)).toEqual([
      PASSWORD_HASH_PARAMS.N,
      PASSWORD_HASH_PARAMS.r,
      PASSWORD_HASH_PARAMS.p,
    ]);
    expect(salt).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('uses the parameters the stage decided on', () => {
    expect(PASSWORD_HASH_PARAMS).toEqual({ N: 65_536, r: 8, p: 2 });
  });

  it('salts: the same password hashes differently twice', async () => {
    const [a, b] = await Promise.all([hashPassword('same'), hashPassword('same')]);

    expect(a).not.toBe(b);
    await expect(verifyPassword('same', a)).resolves.toBe(true);
    await expect(verifyPassword('same', b)).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await hashPassword('right one');

    await expect(verifyPassword('wrong one', hash)).resolves.toBe(false);
  });

  it('verifies with the parameters written in the hash, not the current ones', async () => {
    // A hash made with cheaper parameters (an older deployment) must still verify.
    const cheap = await hashPassword('legacy', { N: 1024, r: 8, p: 1 });

    expect(cheap.startsWith('scrypt$1024$8$1$')).toBe(true);
    await expect(verifyPassword('legacy', cheap)).resolves.toBe(true);
  });

  it.each([
    ['empty', ''],
    ['unknown algorithm', 'bcrypt$10$abc$def'],
    ['too few fields', 'scrypt$65536$8$2$onlysalt'],
    ['non-numeric parameter', 'scrypt$big$8$2$c2FsdA$a2V5'],
    [
      'N that is not a power of two',
      'scrypt$3$8$1$c2FsdHNhbHRzYWx0c2FsdA$a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2U',
    ],
    [
      'N of one',
      'scrypt$1$8$1$c2FsdHNhbHRzYWx0c2FsdA$a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2U',
    ],
    [
      'parameters exactly at the memory limit',
      'scrypt$1048576$1$1$c2FsdHNhbHRzYWx0c2FsdA$a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2U',
    ],
    [
      'r beyond the bound',
      'scrypt$1024$64$1$c2FsdHNhbHRzYWx0c2FsdA$a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2U',
    ],
    [
      'parameters beyond the memory limit',
      'scrypt$1048576$8$1$c2FsdHNhbHRzYWx0c2FsdA$a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2U',
    ],
  ])('answers false for a malformed stored hash (%s)', async (_name, stored) => {
    await expect(verifyPassword('anything', stored)).resolves.toBe(false);
  });

  it('is unicode-safe: a password is compared as the same string the user typed', async () => {
    const hash = await hashPassword('пароль с пробелами и ёлкой 🎄');

    await expect(verifyPassword('пароль с пробелами и ёлкой 🎄', hash)).resolves.toBe(true);
    await expect(verifyPassword('пароль с пробелами и елкой 🎄', hash)).resolves.toBe(false);
  });
});

describe('generatePassword', () => {
  it('gives a 20-character URL-safe password that differs every time', () => {
    const a = generatePassword();
    const b = generatePassword();

    expect(a).toMatch(/^[A-Za-z0-9_-]{20}$/);
    expect(a).not.toBe(b);
  });
});
```

Хеширование одного пароля занимает около четверти секунды (так и задумано), поэтому файл идёт несколько секунд.

Замените содержимое `apps/api/src/db/client.spec.ts` целиком на:

```ts
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import {
  CONNECTION_TIMEOUT_MS,
  connectionStillUsable,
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

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Два файла не загружаются: `packages/contracts/src/auth.spec.ts` (`Cannot find module './auth.js'`) и `apps/api/src/auth/password.spec.ts` (`Cannot find module './password.js'`); в `client.spec.ts` падают четыре теста `connectionStillUsable` (`TypeError: connectionStillUsable is not a function`). Строки `Test Files  3 failed | 17 passed (20)` и `Tests  4 failed | 202 passed (206)`.

- [ ] **Step 3: Написать реализацию**

Создайте `packages/contracts/src/auth.ts`:

```ts
import * as z from 'zod';

/** Roles a manager account can have. The database enforces the same list (`managers_role_check`). */
export const ManagerRoleSchema = z.enum(['manager', 'admin']);
export type ManagerRole = z.infer<typeof ManagerRoleSchema>;

/** RFC 5321 caps an address at 254 characters; longer input is not an address. */
export const EMAIL_MAX_LENGTH = 254;
/**
 * Length is the only password rule (NIST SP 800-63B: no composition rules, no periodic
 * change). The cap bounds the work of hashing: scrypt on a megabyte of input is a cheap
 * way to keep a CPU busy.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const EmailSchema = z.string().trim().max(EMAIL_MAX_LENGTH).pipe(z.email());
/** A password as typed: never trimmed, so a password with spaces at the ends stays valid. */
const TypedPasswordSchema = z.string().min(1).max(PASSWORD_MAX_LENGTH);
const NewPasswordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

/** Body of `POST /api/auth/login`. */
export const LoginRequestSchema = z.object({
  email: EmailSchema,
  password: TypedPasswordSchema,
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

/** Body of `POST /api/auth/password`. */
export const ChangePasswordRequestSchema = z.object({
  currentPassword: TypedPasswordSchema,
  newPassword: NewPasswordSchema,
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

/** The signed-in manager as `GET /api/auth/me` and a successful login return them. */
export const CurrentManagerSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  role: ManagerRoleSchema,
  /** True until the manager replaces the password an administrator issued. */
  mustChangePassword: z.boolean(),
});
export type CurrentManager = z.infer<typeof CurrentManagerSchema>;

/** Response of `POST /api/auth/login`. The session itself travels in an HttpOnly cookie. */
export const LoginResponseSchema = z.object({
  manager: CurrentManagerSchema,
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

/** `code` values of ApiError the authentication routes answer with. The admin panel translates by code. */
export const AuthErrorCode = {
  /** Unknown email, wrong password or a deactivated account: the same answer for all three. */
  invalidCredentials: 'INVALID_CREDENTIALS',
  /** Too many failed logins for this email or from this address; `Retry-After` says when to try again. */
  tooManyAttempts: 'TOO_MANY_ATTEMPTS',
  /** The session is valid, but the issued password must be replaced before anything else. */
  passwordChangeRequired: 'PASSWORD_CHANGE_REQUIRED',
  /** `POST /api/auth/password` with a wrong current password. */
  invalidCurrentPassword: 'INVALID_CURRENT_PASSWORD',
  /** A state-changing request whose `Origin` is another site. */
  crossSiteRequest: 'CROSS_SITE_REQUEST',
} as const;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './auth.js';
export * from './errors.js';
export * from './health.js';
```

Создайте `apps/api/src/auth/password.ts`:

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

function derive(password: string, salt: Buffer, params: ScryptParams): Promise<Buffer> {
  // Runs on the libuv thread pool, so a login does not block the event loop for a quarter second.
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize('NFC'),
      salt,
      KEY_BYTES,
      { ...params, maxmem: MAX_MEMORY_BYTES },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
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

`scrypt` вызывается через callback, а не `util.promisify`: типы `promisify` теряют вариант с параметрами. `maxmem` поднят до 128 МиБ: по умолчанию Node.js разрешает 32 МиБ, а выбранные параметры требуют 64.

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
export function connectionStillUsable(error: unknown): boolean {
  const code = findPgError(error)?.code;
  return code !== undefined && !code.startsWith('08') && !code.startsWith('57P');
}

const toError = (value: unknown): Error =>
  value instanceof Error ? value : new Error(String(value));
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  20 passed (20)` и `Tests  233 passed (233)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  233 passed (233)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src apps/api/src/auth apps/api/src/db/client.ts apps/api/src/db/client.spec.ts
git commit -m "feat(auth): add password hashing, the auth contracts and the connection-usable predicate"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Попытки входа, сессии и менеджеры в базе


Таблица `login_attempts` с миграцией и три сервиса над базой: `SessionsService` (создать, найти действующую, продлить, отозвать), `LoginAttemptsService` (записать, проверить блокировку) и `ManagersService` (найти по почте, создать, сменить пароль). HTTP в этой задаче нет.

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: таблица `loginAttempts`, комментарий к `managerSessions`)
- Generated: `apps/api/drizzle/0002_login_attempts.sql`, `apps/api/drizzle/meta/0002_snapshot.json`, `apps/api/drizzle/meta/_journal.json` (создаёт `drizzle-kit generate`, коммитятся)
- Create: `apps/api/src/auth/sessions.service.ts`
- Create: `apps/api/src/auth/login-attempts.service.ts`
- Create: `apps/api/src/managers/managers.service.ts`
- Create: `apps/api/src/auth/auth.module.ts`
- Modify: `apps/api/src/web.module.ts` (весь файл: импорт `AuthModule`)
- Test: `apps/api/test/auth-storage.int-spec.ts`
- Modify: `apps/api/test/database.int-spec.ts` (весь файл: третья таблица)
- Modify: `apps/api/test/migrate.int-spec.ts` (весь файл: три миграции)
- Modify: `apps/api/test/schema.int-spec.ts` (весь файл: индексы `login_attempts`)

**Interfaces:**
- Consumes (Task 1): `hashPassword`, `type ManagerRole`; (часть 2): `@InjectDb()`, `type Db`, `type Tx`, `withTransaction`, `DATABASE_POOL`, `isUniqueViolation`, таблицы `managers`, `managerSessions`, `createTestApp()`, `DATABASE`.
- Produces:
  - `schema.ts`: таблица `loginAttempts` (`id uuid` по умолчанию `uuidv7()`, `email` (в нижнем регистре), `ip`, `succeeded`, `createdAt`; индексы `login_attempts_email_created_at_idx` (`email, created_at`) и `login_attempts_ip_created_at_idx` (`ip, created_at`)), тип `LoginAttempt`; у `manager_sessions` `updated_at` нет намеренно (меняются только `last_seen_at` и `expires_at`);
  - `sessions.service.ts`: `SESSION_IDLE_MS` (14 дней), `SESSION_ABSOLUTE_MS` (90 дней), `SESSION_TOUCH_INTERVAL_MS` (10 минут); `generateSessionToken(): string` (32 байта base64url, 43 символа), `hashSessionToken(token): string` (SHA-256 hex); `interface SessionClient { ip?; userAgent? }`, `interface ActiveSession { session: ManagerSession; manager: Manager }`; класс `SessionsService` с методами `create(managerId, client, now?) → { token, session }` (`expiresAt = now + 14 дней`, `userAgent` обрезается до 256 символов), `findActive(token, now?) → ActiveSession | undefined` (один запрос с JOIN: хеш совпал, `expires_at > now`, `created_at > now − 90 дней`, менеджер `active`), `touch(session, now?) → Date | undefined` (ничего, если `last_seen_at` моложе 10 минут; иначе UPDATE `last_seen_at = now`, `expires_at = min(now + 14 д, created_at + 90 д)` и возврат нового `expires_at`), `revoke(sessionId)`, `revokeOthers(managerId, keepSessionId, executor?: Db | Tx) → number` (по умолчанию — свой `db`; внутри чужой транзакции — её `tx`);
  - `login-attempts.service.ts`: `LOGIN_WINDOW_MS` (15 минут), `MAX_FAILURES_PER_EMAIL = 5`, `MAX_FAILURES_PER_IP = 20`; `type Reservation = { locked: true } | { locked: false; attemptId }`; класс `LoginAttemptsService` (получает `Db` и `DATABASE_POOL`): `reserve(email, ip, now?) → Reservation` — в одной транзакции (`withTransaction`) берёт `pg_advisory_xact_lock` по хешу почты в нижнем регистре, затем по хешу адреса (всегда в этом порядке), считает неудачи за окно одним запросом с двумя `count(*) filter (…)`; если предел достигнут — `{ locked: true }` и ни одной записи, иначе вставляет попытку как неудачу и возвращает её `attemptId`; `markSucceeded(attemptId)` — помечает попытку успешной;
  - `managers/managers.service.ts`: `class ManagerEmailTakenError extends Error`; `interface NewManagerInput { email; name; password; role }`; класс `ManagersService`: `findByEmail(email) → Manager | undefined` (через `lower(email) = lower($1)` — индекс `managers_email_lower_key`), `create(input) → Manager` (хеширует пароль; нарушение уникальности `managers_email_lower_key` → `ManagerEmailTakenError`), `setPassword(managerId, password, executor?: Db | Tx)` (новый хеш, `must_change_password = false`; внутри чужой транзакции — её `tx`);
  - `auth.module.ts`: `AuthModule` с провайдерами и экспортом трёх сервисов; `WebModule` его импортирует (worker — нет: ему вход не нужен).

- [ ] **Step 1: Таблица попыток входа и её миграция**

Замените содержимое `apps/api/src/db/schema.ts` целиком на:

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

export type Manager = typeof managers.$inferSelect;
export type NewManager = typeof managers.$inferInsert;
export type ManagerSession = typeof managerSessions.$inferSelect;
export type NewManagerSession = typeof managerSessions.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
```

Run: `pnpm --filter @amin/api db:generate --name login_attempts`

Expected: код выхода 0; в выводе `[✓] Your SQL migration file ➜ drizzle/0002_login_attempts.sql 🚀`. Появились `apps/api/drizzle/0002_login_attempts.sql`, `apps/api/drizzle/meta/0002_snapshot.json`, а в `apps/api/drizzle/meta/_journal.json` — третья запись `0002_login_attempts`. Содержимое SQL-файла (прочитайте и сверьте; отличие — расхождение плана с реальностью):

```sql
CREATE TABLE "login_attempts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"email" text NOT NULL,
	"ip" text NOT NULL,
	"succeeded" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "login_attempts_email_created_at_idx" ON "login_attempts" USING btree ("email","created_at");--> statement-breakpoint
CREATE INDEX "login_attempts_ip_created_at_idx" ON "login_attempts" USING btree ("ip","created_at");
```

Run: `pnpm --filter @amin/api db:check`

Expected: `Everything's fine 🐶🔥`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/test/auth-storage.int-spec.ts`:

```ts
import { createHash } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LOGIN_WINDOW_MS,
  LoginAttemptsService,
  MAX_FAILURES_PER_EMAIL,
  MAX_FAILURES_PER_IP,
} from '../src/auth/login-attempts.service.js';
import { verifyPassword } from '../src/auth/password.js';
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
let counter = 0;
const uniqueEmail = (): string => `manager${(counter += 1)}@example.com`;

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

      await managersService.setPassword(manager.id, 'chosen-password-22');

      const [updated] = await db.select().from(managers).where(eq(managers.id, manager.id));
      expect(updated?.mustChangePassword).toBe(false);
      await expect(verifyPassword('chosen-password-22', updated!.passwordHash)).resolves.toBe(true);
      await expect(verifyPassword('issued-password-1', updated!.passwordHash)).resolves.toBe(false);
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

Адреса в тестах получают случайный префикс на файл: все файлы интеграционных тестов делят одну базу прогона, а почта уникальна.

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

Замените содержимое `apps/api/test/migrate.int-spec.ts` целиком на:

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

    expect(result).toEqual({ applied: 3 });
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
    expect(await appliedRows(url)).toEqual([{ count: '3' }]);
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
    expect(await appliedRows(url)).toEqual([{ count: '3' }]);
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
    expect(results).toEqual([{ applied: 3 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '3' }]);
  });
});
```

Тест `applies the lock timeout to the migration statements themselves` теперь откатывает журнал до первой миграции (`id >= 2`) и удаляет таблицу `login_attempts`: мигратор применяет файлы по порядку, и `CREATE TRIGGER` миграции `0001` упирается в блокировку раньше, чем дело доходит до `0002`.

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

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Не загружается только `apps/api/test/auth-storage.int-spec.ts` (`Cannot find module '../src/auth/login-attempts.service.js'`); остальные файлы проходят — миграция `0002` уже применяется к базе прогона, и обновлённые ожидания (`applied: 3`, три таблицы, девять индексов) совпадают. Строки `Test Files  1 failed | 20 passed (21)` и `Tests  233 passed (233)`.

- [ ] **Step 4: Написать реализацию**

Создайте `apps/api/src/auth/sessions.service.ts`:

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
}
```

Создайте `apps/api/src/auth/login-attempts.service.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, or, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { loginAttempts } from '../db/schema.js';

/** Failed logins are counted over this window. */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
/** Failures for one email within the window that lock that email — guessing one account. */
export const MAX_FAILURES_PER_EMAIL = 5;
/** Failures from one address within the window that lock that address — guessing many accounts. */
export const MAX_FAILURES_PER_IP = 20;

export type Reservation = { locked: true } | { locked: false; attemptId: string };

/**
 * Login attempts and the locks they add up to, in the database: the limits hold across web
 * processes and restarts, and a lock cannot be escaped by hitting another process.
 *
 * An attempt is reserved before the password is checked and recorded as a failure until it is
 * marked a success. The check and the reservation happen in one transaction under advisory
 * locks on the email and on the address, so concurrent attempts queue for a few milliseconds
 * and the sixth one sees the five before it — a burst cannot slip past the limit.
 */
@Injectable()
export class LoginAttemptsService {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /**
   * Counts the failures of the window and, unless the email or the address has reached its
   * limit, records this attempt as one more failure. A locked attempt records nothing: the lock
   * does not feed itself.
   */
  async reserve(email: string, ip: string, now = new Date()): Promise<Reservation> {
    const lowered = email.toLowerCase();
    return withTransaction(this.pool, async (tx) => {
      // Always email first, then address: two transactions can never wait for each other.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`login:email:${lowered}`}, 0))`,
      );
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`login:ip:${ip}`}, 0))`);
      if (await this.isLocked(tx, lowered, ip, now)) return { locked: true };
      const [row] = await tx
        .insert(loginAttempts)
        .values({ email: lowered, ip, succeeded: false, createdAt: now })
        .returning({ id: loginAttempts.id });
      return { locked: false, attemptId: row!.id };
    });
  }

  /** The reserved attempt turned out right: it no longer counts towards the limits. */
  async markSucceeded(attemptId: string): Promise<void> {
    await this.db
      .update(loginAttempts)
      .set({ succeeded: true })
      .where(eq(loginAttempts.id, attemptId));
  }

  /** True when the email (lower-cased) or the address has reached its limit of failures within the window. */
  private async isLocked(
    executor: Db | Tx,
    email: string,
    ip: string,
    now: Date,
  ): Promise<boolean> {
    const since = new Date(now.getTime() - LOGIN_WINDOW_MS);
    const [counts] = await executor
      .select({
        byEmail: sql<number>`count(*) filter (where ${loginAttempts.email} = ${email})`.mapWith(
          Number,
        ),
        byIp: sql<number>`count(*) filter (where ${loginAttempts.ip} = ${ip})`.mapWith(Number),
      })
      .from(loginAttempts)
      .where(
        and(
          eq(loginAttempts.succeeded, false),
          gt(loginAttempts.createdAt, since),
          or(eq(loginAttempts.email, email), eq(loginAttempts.ip, ip)),
        ),
      );
    return counts!.byEmail >= MAX_FAILURES_PER_EMAIL || counts!.byIp >= MAX_FAILURES_PER_IP;
  }
}
```

Создайте `apps/api/src/managers/managers.service.ts`:

```ts
import type { ManagerRole } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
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

/** Manager accounts: lookups by email and the writes that touch the password. */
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

  async create(input: NewManagerInput): Promise<Manager> {
    const passwordHash = await hashPassword(input.password);
    try {
      const [manager] = await this.db
        .insert(managers)
        .values({ email: input.email, name: input.name, passwordHash, role: input.role })
        .returning();
      return manager!;
    } catch (error) {
      if (isUniqueViolation(error, EMAIL_UNIQUE_INDEX)) throw new ManagerEmailTakenError();
      throw error;
    }
  }

  /**
   * Stores a password the manager chose: from then on no change is required. Runs on the
   * transaction it is given, so the write commits together with whatever must follow it.
   */
  async setPassword(
    managerId: string,
    password: string,
    executor: Db | Tx = this.db,
  ): Promise<void> {
    const passwordHash = await hashPassword(password);
    await executor
      .update(managers)
      .set({ passwordHash, mustChangePassword: false })
      .where(eq(managers.id, managerId));
  }
}
```

Создайте `apps/api/src/auth/auth.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { ManagersService } from '../managers/managers.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { SessionsService } from './sessions.service.js';

/** Sign-in, sessions and the guards that check them (the guards and routes arrive in later tasks). */
@Module({
  providers: [ManagersService, SessionsService, LoginAttemptsService],
  exports: [ManagersService, SessionsService, LoginAttemptsService],
})
export class AuthModule {}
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
        AuthModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  21 passed (21)` и `Tests  250 passed (250)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  250 passed (250)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src/db/schema.ts apps/api/drizzle apps/api/src/auth apps/api/src/managers apps/api/src/web.module.ts apps/api/test
git commit -m "feat(auth): store sessions and login attempts, and look managers up by email"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Защита маршрутов: cookie, сессия, роли, чужие сайты


Разбор cookie, декораторы `@Public()`, `@AllowPasswordChangeRequired()`, `@Roles()`, `@CurrentAuth()`, три глобальных guard'а и первый маршрут — `GET /api/auth/me`. С этой задачи каждый маршрут без сессии отвечает 401, поэтому проверки состояния и тестовые пробы помечаются `@Public()`.

**Files:**
- Modify: `apps/api/package.json` (весь файл: зависимость `@fastify/cookie`)
- Generated: `pnpm-lock.yaml`
- Create: `apps/api/src/auth/auth-context.ts`
- Create: `apps/api/src/auth/auth.decorators.ts`
- Create: `apps/api/src/auth/session-cookie.ts`
- Create: `apps/api/src/auth/session.guard.ts`
- Create: `apps/api/src/auth/roles.guard.ts`
- Create: `apps/api/src/auth/same-origin.guard.ts`
- Create: `apps/api/src/auth/current-manager.ts`
- Create: `apps/api/src/auth/auth.controller.ts`
- Modify: `apps/api/src/auth/auth.module.ts` (весь файл: контроллер и три `APP_GUARD`)
- Modify: `apps/api/src/health/health.controller.ts` (весь файл: `@Public()`)
- Modify: `apps/api/src/http/create-http-app.ts` (весь файл: регистрация `@fastify/cookie`)
- Create: `apps/api/test/support/auth.ts`
- Test: `apps/api/test/auth-guard.int-spec.ts`
- Modify: `apps/api/test/auth-storage.int-spec.ts` (весь файл: префикс адресов на файл)
- Modify: `apps/api/test/health.int-spec.ts`, `apps/api/test/errors.int-spec.ts`, `apps/api/test/logging.int-spec.ts`, `apps/api/test/shutdown.int-spec.ts` (весь файл каждый: контроллер-проба помечен `@Public()`)

**Interfaces:**
- Consumes (Task 2): `SessionsService` (`findActive`, `touch`, `create`), `ManagersService.create`, `AuthModule`; (Task 1): `CurrentManager`, `AuthErrorCode`, `ManagerRole`; (часть 1): `APP_CONFIG`, `AppConfig`, `HttpException` с `errorCode`, `configureHttpApp`.
- Produces:
  - `auth-context.ts`: `interface AuthContext { manager: Manager; session: ManagerSession }` и расширение `FastifyRequest` полем `auth?: AuthContext`;
  - `auth.decorators.ts`: ключи `IS_PUBLIC`, `ALLOW_PASSWORD_CHANGE_REQUIRED`, `REQUIRED_ROLES`; декораторы `Public()`, `AllowPasswordChangeRequired()`, `Roles(...roles: ManagerRole[])` (на метод или класс; метод важнее класса), параметр `CurrentAuth()` (бросает, если маршрут без сессии);
  - `session-cookie.ts`: `SESSION_COOKIE = 'amin_session'`; `setSessionCookie(reply, config, token, expiresAt, now?)` — `Path=/`, `HttpOnly`, `Secure` (кроме `NODE_ENV=development`), `SameSite=Lax`, `Max-Age` до `expiresAt` (в этой задаче — округление вниз; Task 4 меняет его на округление вверх); `clearSessionCookie(reply, config)` — те же атрибуты, `Max-Age=0`;
  - `session.guard.ts`: `SessionGuard` — пропускает `@Public()`; без cookie → 401 `UNAUTHORIZED` «Sign in required»; с cookie, не открывающей сессии, → 401 и `clearSessionCookie`; иначе `request.auth = { manager, session }`, `touch` (при продлении — `setSessionCookie` с новым `Max-Age`, одни и те же часы для строки и cookie); если `mustChangePassword` и маршрут не `@AllowPasswordChangeRequired()` → 403 `PASSWORD_CHANGE_REQUIRED`. Отказы не журналируются;
  - `roles.guard.ts`: `RolesGuard` — без `@Roles()` пропускает; иначе роль из `request.auth` должна входить в список, иначе 403 `FORBIDDEN`;
  - `same-origin.guard.ts`: `SameOriginGuard` — для `POST`/`PUT`/`PATCH`/`DELETE` с заголовком `Origin` его origin (схема, хост, порт) должен равняться `${request.protocol}://${request.host}` — тому, что видит Fastify с учётом заголовков доверенного прокси (`X-Forwarded-Proto`, `X-Forwarded-Host`); иначе (другой хост, порт или схема, `Origin: null`) 403 `CROSS_SITE_REQUEST`; без `Origin` и для остальных методов пропускает. Следствие для части 5: dev-прокси админки должен передавать `Host` браузера как есть; для части 7: прокси передаёт `X-Forwarded-Proto` и `Host`;
  - `current-manager.ts`: `toCurrentManager(manager): CurrentManager` — пять полей, без хеша;
  - `auth.controller.ts`: `GET /api/auth/me` (`@AllowPasswordChangeRequired()`) → `CurrentManager`;
  - `auth.module.ts`: `controllers: [AuthController]`, `APP_GUARD` × 3 в порядке `SameOriginGuard`, `SessionGuard`, `RolesGuard`;
  - `create-http-app.ts`: `await app.register(fastifyCookie)` после helmet — `request.cookies` доступны во всех guard'ах и обработчиках;
  - `test/support/auth.ts`: `TEST_PASSWORD`, `createTestManager(app, { role?, mustChangePassword? (по умолчанию false), active?, password?, email? }) → { manager, password }`, `signIn(app, options?) → { manager, session, token, cookie, password }` — `cookie` подставляется в заголовок `cookie` запроса. Адреса — `manager-<случайно>-N@example.com`.

- [ ] **Step 1: Зависимость для cookie**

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
    "@fastify/cookie": "11.1.2",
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

Run: `pnpm install`

Expected: код выхода 0; `pnpm-lock.yaml` изменился (`@fastify/cookie@11.1.2`), предупреждений `Ignored build scripts` нет. Два предупреждения `deprecated @esbuild-kit/…` (зависимости drizzle-kit) — известные, не ошибка.

- [ ] **Step 2: Написать падающие тесты и пометить пробы открытыми**

Создайте `apps/api/test/support/auth.ts`:

```ts
import { randomBytes } from 'node:crypto';
import type { ManagerRole } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { SESSION_COOKIE } from '../../src/auth/session-cookie.js';
import { SessionsService } from '../../src/auth/sessions.service.js';
import type { Db } from '../../src/db/client.js';
import { DATABASE } from '../../src/db/database.module.js';
import { type Manager, type ManagerSession, managers } from '../../src/db/schema.js';
import { ManagersService } from '../../src/managers/managers.service.js';

export interface TestManagerOptions {
  role?: ManagerRole;
  /** Defaults to false: a manager who has already chosen a password. */
  mustChangePassword?: boolean;
  active?: boolean;
  password?: string;
  email?: string;
}

export interface SignedInManager {
  manager: Manager;
  session: ManagerSession;
  /** The session token in clear, as the cookie carries it. */
  token: string;
  /** Value of the `cookie` request header that presents this session. */
  cookie: string;
  password: string;
}

/** Every test file gets its own addresses: the files share one database per run. */
const runId = randomBytes(3).toString('hex');
let counter = 0;

/** The password every test manager gets unless the test chooses one. */
export const TEST_PASSWORD = 'correct horse battery';

/** Creates a manager through the real service, with the flags a test asks for. */
export async function createTestManager(
  app: NestFastifyApplication,
  options: TestManagerOptions = {},
): Promise<{ manager: Manager; password: string }> {
  const password = options.password ?? TEST_PASSWORD;
  const created = await app.get(ManagersService).create({
    email: options.email ?? `manager-${runId}-${(counter += 1)}@example.com`,
    name: `Manager ${counter}`,
    password,
    role: options.role ?? 'manager',
  });
  const [manager] = await app
    .get<Db>(DATABASE)
    .update(managers)
    .set({
      mustChangePassword: options.mustChangePassword ?? false,
      active: options.active ?? true,
    })
    .where(eq(managers.id, created.id))
    .returning();
  return { manager: manager!, password };
}

/** A manager with an open session: pass `cookie` as the `cookie` header of a request. */
export async function signIn(
  app: NestFastifyApplication,
  options: TestManagerOptions = {},
): Promise<SignedInManager> {
  const { manager, password } = await createTestManager(app, options);
  const { token, session } = await app.get(SessionsService).create(manager.id, {});
  return { manager, session, token, cookie: `${SESSION_COOKIE}=${token}`, password };
}
```

Создайте `apps/api/test/auth-guard.int-spec.ts`:

```ts
import { ApiErrorSchema, AuthErrorCode, CurrentManagerSchema } from '@amin/contracts';
import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CurrentAuth, Public, Roles } from '../src/auth/auth.decorators.js';
import { SESSION_COOKIE } from '../src/auth/session-cookie.js';
import { SESSION_IDLE_MS, SESSION_TOUCH_INTERVAL_MS } from '../src/auth/sessions.service.js';
import type { AuthContext } from '../src/auth/auth-context.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { managerSessions } from '../src/db/schema.js';
import { signIn } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

/**
 * The session cookie's value, Max-Age and remaining attributes, so a test can state exactly what
 * the browser is told (an `Expires` attribute, which repeats Max-Age, is left out).
 */
function cookieAttributes(header: string | string[] | undefined): {
  value: string;
  maxAge: number;
  attributes: string[];
} {
  const [cookie] = Array.isArray(header) ? header : [header];
  const [pair = '', ...rest] = (cookie ?? '').split('; ');
  const [name, value = ''] = pair.split('=');
  expect(name).toBe(SESSION_COOKIE);
  const maxAge = rest.find((a) => a.startsWith('Max-Age='));
  expect(maxAge).toBeDefined();
  return {
    value,
    maxAge: Number(maxAge!.slice('Max-Age='.length)),
    attributes: rest.filter((a) => !a.startsWith('Max-Age=') && !a.startsWith('Expires=')),
  };
}

/** Test-only routes with every kind of access rule. */
@Controller('probe')
class AccessController {
  @Get('private')
  whoAmI(@CurrentAuth() auth: AuthContext): { email: string; sessionId: string } {
    return { email: auth.manager.email, sessionId: auth.session.id };
  }

  @Post('private')
  @HttpCode(200)
  change(): { ok: true } {
    return { ok: true };
  }

  @Get('admin-only')
  @Roles('admin')
  adminOnly(): { ok: true } {
    return { ok: true };
  }

  @Get('open')
  @Public()
  open(): { ok: true } {
    return { ok: true };
  }
}

describe('route protection', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;

  beforeAll(async () => {
    app = await createTestApp({
      controllers: [AccessController],
      logLevel: 'warn',
      logDestination: log.destination,
    });
    db = app.get<Db>(DATABASE);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('without a session', () => {
    it.each(['/api/probe/private', '/api/auth/me'])('answers 401 on %s', async (url) => {
      const res = await app.inject({ method: 'GET', url });

      expect(res.statusCode).toBe(401);
      expect(ApiErrorSchema.parse(res.json())).toMatchObject({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Sign in required',
      });
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it.each(['/api/health', '/api/health/ready', '/api/probe/open'])(
      'lets %s through: it is public',
      async (url) => {
        const res = await app.inject({ method: 'GET', url });

        expect(res.statusCode).toBe(200);
      },
    );

    it('answers 401 and clears a cookie that holds no valid session', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/probe/private',
        headers: { cookie: `${SESSION_COOKIE}=not-a-session` },
      });

      expect(res.statusCode).toBe(401);
      expect(cookieAttributes(res.headers['set-cookie'])).toEqual({
        value: '',
        maxAge: 0,
        attributes: ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax'],
      });
    });

    it('does not write a line of level warn or above for a refused request', () => {
      expect(log.entries().filter((entry) => Number(entry['level']) >= 40)).toEqual([]);
    });
  });

  describe('with a session', () => {
    it('serves the route and tells the handler who is calling', async () => {
      const signedIn = await signIn(app);

      const res = await app.inject({
        method: 'GET',
        url: '/api/probe/private',
        headers: { cookie: signedIn.cookie },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ email: signedIn.manager.email, sessionId: signedIn.session.id });
    });

    it('GET /api/auth/me describes the signed-in manager without secrets', async () => {
      const signedIn = await signIn(app, { role: 'admin' });

      const res = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: signedIn.cookie },
      });

      expect(res.statusCode).toBe(200);
      expect(CurrentManagerSchema.parse(res.json())).toEqual({
        id: signedIn.manager.id,
        email: signedIn.manager.email,
        name: signedIn.manager.name,
        role: 'admin',
        mustChangePassword: false,
      });
      expect(JSON.stringify(res.json())).not.toContain('scrypt');
    });

    it('refuses a session whose manager was deactivated since', async () => {
      const signedIn = await signIn(app, { active: false });

      const res = await app.inject({
        method: 'GET',
        url: '/api/probe/private',
        headers: { cookie: signedIn.cookie },
      });

      expect(res.statusCode).toBe(401);
    });

    it('extends the session after the touch interval and renews the cookie', async () => {
      const signedIn = await signIn(app);
      const lastSeenAt = new Date(Date.now() - SESSION_TOUCH_INTERVAL_MS - 1000);
      await db
        .update(managerSessions)
        .set({ lastSeenAt })
        .where(eq(managerSessions.id, signedIn.session.id));

      const res = await app.inject({
        method: 'GET',
        url: '/api/probe/private',
        headers: { cookie: signedIn.cookie },
      });

      expect(res.statusCode).toBe(200);
      expect(cookieAttributes(res.headers['set-cookie'])).toEqual({
        value: signedIn.token,
        maxAge: SESSION_IDLE_MS / 1000,
        attributes: ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax'],
      });
      const [row] = await db
        .select()
        .from(managerSessions)
        .where(eq(managerSessions.id, signedIn.session.id));
      expect(row!.lastSeenAt.getTime()).toBeGreaterThan(lastSeenAt.getTime());
    });

    it('leaves a recently used session and its cookie alone', async () => {
      const signedIn = await signIn(app);

      const res = await app.inject({
        method: 'GET',
        url: '/api/probe/private',
        headers: { cookie: signedIn.cookie },
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['set-cookie']).toBeUndefined();
    });
  });

  describe('password change required', () => {
    it('answers 403 on every route but the ones that let the manager change it', async () => {
      const signedIn = await signIn(app, { mustChangePassword: true });

      const refused = await app.inject({
        method: 'GET',
        url: '/api/probe/private',
        headers: { cookie: signedIn.cookie },
      });
      const me = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: signedIn.cookie },
      });

      expect(refused.statusCode).toBe(403);
      expect(refused.json()).toMatchObject({ code: AuthErrorCode.passwordChangeRequired });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({ mustChangePassword: true });
    });
  });

  describe('roles', () => {
    it('answers 403 to a manager on an admin-only route, 200 to an admin', async () => {
      const manager = await signIn(app, { role: 'manager' });
      const admin = await signIn(app, { role: 'admin' });

      const refused = await app.inject({
        method: 'GET',
        url: '/api/probe/admin-only',
        headers: { cookie: manager.cookie },
      });
      const allowed = await app.inject({
        method: 'GET',
        url: '/api/probe/admin-only',
        headers: { cookie: admin.cookie },
      });

      expect(refused.statusCode).toBe(403);
      expect(refused.json()).toMatchObject({ code: 'FORBIDDEN' });
      expect(allowed.statusCode).toBe(200);
    });
  });

  describe('requests from other sites', () => {
    it('refuses a state-changing request whose Origin is another site', async () => {
      const signedIn = await signIn(app);

      const res = await app.inject({
        method: 'POST',
        url: '/api/probe/private',
        headers: { cookie: signedIn.cookie, origin: 'https://evil.example' },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: AuthErrorCode.crossSiteRequest });
    });

    it('refuses an opaque Origin ("null")', async () => {
      const signedIn = await signIn(app);

      const res = await app.inject({
        method: 'POST',
        url: '/api/probe/private',
        headers: { cookie: signedIn.cookie, origin: 'null' },
      });

      expect(res.statusCode).toBe(403);
    });

    it.each([
      ['another port', { host: 'admin.example', origin: 'https://admin.example:8443' }],
      ['another scheme', { host: 'admin.example', origin: 'http://admin.example' }],
    ])('refuses an Origin that differs from the site by %s', async (_name, headers) => {
      const signedIn = await signIn(app);

      const res = await app.inject({
        method: 'POST',
        url: '/api/probe/private',
        // The request arrives through the trusted proxy over HTTPS (part 1: loopback is trusted).
        headers: { cookie: signedIn.cookie, 'x-forwarded-proto': 'https', ...headers },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: AuthErrorCode.crossSiteRequest });
    });

    it('serves a state-changing request from its own site, or from a client without Origin', async () => {
      const signedIn = await signIn(app);

      const sameSite = await app.inject({
        method: 'POST',
        url: '/api/probe/private',
        headers: {
          cookie: signedIn.cookie,
          host: 'admin.example',
          'x-forwarded-proto': 'https',
          origin: 'https://admin.example',
        },
      });
      const noOrigin = await app.inject({
        method: 'POST',
        url: '/api/probe/private',
        headers: { cookie: signedIn.cookie },
      });

      expect(sameSite.statusCode).toBe(200);
      expect(noOrigin.statusCode).toBe(200);
    });

    it('checks the Origin before the session: a cross-site request learns nothing', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/probe/private',
        headers: { origin: 'https://evil.example' },
      });

      expect(res.statusCode).toBe(403);
    });

    it('lets a read request through whatever its Origin: the cookie is SameSite', async () => {
      const signedIn = await signIn(app);

      const res = await app.inject({
        method: 'GET',
        url: '/api/probe/private',
        headers: { cookie: signedIn.cookie, origin: 'https://evil.example' },
      });

      expect(res.statusCode).toBe(200);
    });
  });
});
```

Четыре файла с тестовыми контроллерами получают `@Public()` на классе (иначе с этой задачи их маршруты отвечают 401), в `auth-storage.int-spec.ts` префикс адресов становится случайным на файл.

Замените содержимое `apps/api/test/health.int-spec.ts` целиком на:

```ts
import { HealthResponseSchema, ReadinessResponseSchema } from '@amin/contracts';
import { Controller, Get, Injectable, Req, Res } from '@nestjs/common';
import { Public } from '../src/auth/auth.decorators.js';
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
@Public()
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

Замените содержимое `apps/api/test/errors.int-spec.ts` целиком на:

```ts
import { once } from 'node:events';
import net from 'node:net';
import { ApiErrorSchema } from '@amin/contracts';
import { Body, Controller, Get, HttpCode, HttpException, Post } from '@nestjs/common';
import { Public } from '../src/auth/auth.decorators.js';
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
@Public()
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

Замените содержимое `apps/api/test/logging.int-spec.ts` целиком на:

```ts
import { Controller, Get, Res } from '@nestjs/common';
import { Public } from '../src/auth/auth.decorators.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyReply } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture, type LogEntry } from './support/log-capture.js';

/** Test-only routes: one answers with a Set-Cookie header, the other one fails. */
@Controller('probe')
@Public()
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

Замените содержимое `apps/api/test/shutdown.int-spec.ts` целиком на:

```ts
import http from 'node:http';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { Controller, Get, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Public } from '../src/auth/auth.decorators.js';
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
@Public()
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
import { verifyPassword } from '../src/auth/password.js';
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

      await managersService.setPassword(manager.id, 'chosen-password-22');

      const [updated] = await db.select().from(managers).where(eq(managers.id, manager.id));
      expect(updated?.mustChangePassword).toBe(false);
      await expect(verifyPassword('chosen-password-22', updated!.passwordHash)).resolves.toBe(true);
      await expect(verifyPassword('issued-password-1', updated!.passwordHash)).resolves.toBe(false);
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

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Пять файлов не загружаются с `Cannot find module '../src/auth/auth.decorators.js'`: `auth-guard.int-spec.ts`, `errors.int-spec.ts`, `health.int-spec.ts`, `logging.int-spec.ts`, `shutdown.int-spec.ts`. Строки `Test Files  5 failed | 17 passed (22)` и `Tests  202 passed (202)`.

- [ ] **Step 4: Написать реализацию**

Создайте `apps/api/src/auth/auth-context.ts`:

```ts
import type { Manager, ManagerSession } from '../db/schema.js';

/** Who is calling: set on the request by SessionGuard, read through `@CurrentAuth()`. */
export interface AuthContext {
  manager: Manager;
  session: ManagerSession;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}
```

Создайте `apps/api/src/auth/auth.decorators.ts`:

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

/** Only managers with one of these roles may call the route. */
export const Roles = (...roles: ManagerRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRED_ROLES, roles);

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

Создайте `apps/api/src/auth/session-cookie.ts`:

```ts
import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply } from 'fastify';
import type { AppConfig } from '../config/config.js';

/** Name of the cookie that carries the session token. */
export const SESSION_COOKIE = 'amin_session';

/**
 * HttpOnly: scripts cannot read it. SameSite=Lax: a request another site triggers does not
 * carry it (except a top-level navigation, which is a GET and changes nothing). Secure: only
 * over HTTPS — except in development, where the admin panel runs on plain http://localhost.
 */
function baseOptions(config: AppConfig): CookieSerializeOptions {
  return {
    path: '/',
    httpOnly: true,
    secure: config.NODE_ENV !== 'development',
    sameSite: 'lax',
  };
}

/** Sends the session token to the client, to be kept until the session expires. */
export function setSessionCookie(
  reply: FastifyReply,
  config: AppConfig,
  token: string,
  expiresAt: Date,
  now = new Date(),
): void {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
  reply.setCookie(SESSION_COOKIE, token, { ...baseOptions(config), maxAge });
}

/** Tells the client to forget the cookie: after logout, or when it holds no valid session. */
export function clearSessionCookie(reply: FastifyReply, config: AppConfig): void {
  reply.clearCookie(SESSION_COOKIE, baseOptions(config));
}
```

Создайте `apps/api/src/auth/session.guard.ts`:

```ts
import { AuthErrorCode } from '@amin/contracts';
import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { type AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ALLOW_PASSWORD_CHANGE_REQUIRED, IS_PUBLIC } from './auth.decorators.js';
import { clearSessionCookie, SESSION_COOKIE, setSessionCookie } from './session-cookie.js';
import { SessionsService } from './sessions.service.js';

/**
 * Every route needs a valid session unless it is marked `@Public()`. A valid session whose
 * manager still has to replace an issued password reaches only routes marked
 * `@AllowPasswordChangeRequired()`.
 *
 * A refused request is not logged: a stale cookie after an expired session is everyday
 * traffic, not an incident.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.flag(context, IS_PUBLIC)) return true;
    const http = context.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();

    const token = request.cookies[SESSION_COOKIE];
    if (token === undefined) throw new UnauthorizedException('Sign in required');
    const active = await this.sessions.findActive(token);
    if (active === undefined) {
      // A cookie that opens nothing is dead weight on every request: have the client drop it.
      clearSessionCookie(reply, this.config);
      throw new UnauthorizedException('Sign in required');
    }
    request.auth = active;

    // One clock reading for the row and the cookie, so the cookie's Max-Age matches the row.
    const now = new Date();
    const extended = await this.sessions.touch(active.session, now);
    if (extended !== undefined) setSessionCookie(reply, this.config, token, extended, now);

    if (active.manager.mustChangePassword && !this.flag(context, ALLOW_PASSWORD_CHANGE_REQUIRED)) {
      throw new HttpException('Password change required', HttpStatus.FORBIDDEN, {
        errorCode: AuthErrorCode.passwordChangeRequired,
      });
    }
    return true;
  }

  /** A flag set on the handler wins over one set on the controller. */
  private flag(context: ExecutionContext, key: string): boolean {
    return (
      this.reflector.getAllAndOverride<boolean | undefined>(key, [
        context.getHandler(),
        context.getClass(),
      ]) === true
    );
  }
}
```

Создайте `apps/api/src/auth/roles.guard.ts`:

```ts
import type { ManagerRole } from '@amin/contracts';
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { REQUIRED_ROLES } from './auth.decorators.js';

/** Enforces `@Roles(...)`. Runs after SessionGuard, so the caller is known. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<ManagerRole[] | undefined>(REQUIRED_ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (required === undefined || required.length === 0) return true;
    const { auth } = context.switchToHttp().getRequest<FastifyRequest>();
    if (auth === undefined || !required.includes(auth.manager.role)) {
      throw new ForbiddenException('This action needs another role');
    }
    return true;
  }
}
```

Создайте `apps/api/src/auth/same-origin.guard.ts`:

```ts
import { AuthErrorCode } from '@amin/contracts';
import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Cross-site request forgery: a page on another site makes the browser send a request here
 * with the manager's cookie. SameSite=Lax already withholds the cookie from such requests;
 * this guard is the second line. Browsers send `Origin` with every cross-site request and
 * with every state-changing one, so a state-changing request whose Origin is not this site —
 * another host, another port, another scheme, or opaque (`null`) — is refused before anything
 * else looks at it. A request without Origin comes from a non-browser client or a same-origin
 * GET: both are fine. The site's own origin is what Fastify sees, proxy headers included
 * (`X-Forwarded-Proto`/`X-Forwarded-Host` from a trusted proxy), so the reverse proxy must
 * pass them and the development proxy of the admin panel must keep the browser's `Host`.
 */
@Injectable()
export class SameOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    if (!STATE_CHANGING_METHODS.has(request.method)) return true;
    const origin = request.headers.origin;
    if (origin === undefined || originOf(origin) === `${request.protocol}://${request.host}`) {
      return true;
    }
    throw new HttpException('Request from another site', HttpStatus.FORBIDDEN, {
      errorCode: AuthErrorCode.crossSiteRequest,
    });
  }
}

/** `scheme://host[:port]` of the Origin header, or nothing for an opaque or malformed one. */
function originOf(origin: string): string | undefined {
  try {
    return new URL(origin).origin;
  } catch {
    return undefined;
  }
}
```

Создайте `apps/api/src/auth/current-manager.ts`:

```ts
import type { CurrentManager } from '@amin/contracts';
import type { Manager } from '../db/schema.js';

/** The fields of a manager the API shows to the manager themselves. Never the password hash. */
export function toCurrentManager(manager: Manager): CurrentManager {
  return {
    id: manager.id,
    email: manager.email,
    name: manager.name,
    role: manager.role,
    mustChangePassword: manager.mustChangePassword,
  };
}
```

Создайте `apps/api/src/auth/auth.controller.ts`:

```ts
import type { CurrentManager } from '@amin/contracts';
import { Controller, Get } from '@nestjs/common';
import type { AuthContext } from './auth-context.js';
import { AllowPasswordChangeRequired, CurrentAuth } from './auth.decorators.js';
import { toCurrentManager } from './current-manager.js';

@Controller('auth')
export class AuthController {
  /** Who am I: the admin panel calls it on load to restore the signed-in state. */
  @Get('me')
  @AllowPasswordChangeRequired()
  me(@CurrentAuth() auth: AuthContext): CurrentManager {
    return toCurrentManager(auth.manager);
  }
}
```

Замените содержимое `apps/api/src/auth/auth.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ManagersService } from '../managers/managers.service.js';
import { AuthController } from './auth.controller.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { RolesGuard } from './roles.guard.js';
import { SameOriginGuard } from './same-origin.guard.js';
import { SessionGuard } from './session.guard.js';
import { SessionsService } from './sessions.service.js';

/**
 * Sign-in, sessions and the guards every route of the web role passes through, in this order:
 * requests from other sites are refused first (nothing is looked up for them), then the session
 * is checked, then the role.
 */
@Module({
  controllers: [AuthController],
  providers: [
    ManagersService,
    SessionsService,
    LoginAttemptsService,
    { provide: APP_GUARD, useClass: SameOriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [ManagersService, SessionsService, LoginAttemptsService],
})
export class AuthModule {}
```

Замените содержимое `apps/api/src/health/health.controller.ts` целиком на:

```ts
import type { HealthResponse, ReadinessResponse } from '@amin/contracts';
import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Public } from '../auth/auth.decorators.js';
import { ReadinessService } from './readiness.service.js';

/** Both checks are public: the container runtime and the proxy call them without a session. */
@Controller('health')
@Public()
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

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  22 passed (22)` и `Tests  271 passed (271)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  271 passed (271)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/src/auth apps/api/src/health/health.controller.ts apps/api/src/http/create-http-app.ts apps/api/test
git commit -m "feat(auth): protect every route with the session cookie, roles and a same-origin check"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Вход и выход


`POST /api/auth/login` с ограничением попыток и одинаковым временем ответа, `POST /api/auth/logout`.

**Files:**
- Create: `apps/api/src/auth/auth.service.ts`
- Modify: `apps/api/src/auth/auth.controller.ts` (весь файл: `login`, `logout`)
- Modify: `apps/api/src/auth/auth.module.ts` (весь файл: `AuthService`)
- Modify: `apps/api/src/auth/session-cookie.ts` (весь файл: `Max-Age` округляется вверх)
- Test: `apps/api/test/auth-login.int-spec.ts`

**Interfaces:**
- Consumes (Task 3): `setSessionCookie`, `clearSessionCookie`, `@Public()`, `@AllowPasswordChangeRequired()`, `@CurrentAuth()`, `toCurrentManager`, `signIn`/`createTestManager`; (Task 2): три сервиса; (Task 1): `LoginRequestSchema`, `LoginResponse`, `AuthErrorCode`, `verifyPassword`, `hashPassword`, `generatePassword`; (часть 1): `ZodValidationPipe`, `PinoLogger`.
- Produces:
  - `auth.service.ts`: `type LoginResult = { outcome: 'signed-in'; manager; session; token } | { outcome: 'invalid-credentials' } | { outcome: 'locked' }`; класс `AuthService`: `login(email, password, client) → LoginResult` — сначала `attempts.reserve(email, ip)` (заблокированная попытка не записывается и не хешируется), затем `findByEmail`, `verifyPassword` против хеша менеджера или подставного (`decoyHash`, посчитан один раз при создании сервиса); неудача оставляет резервацию неудачей; при успехе `markSucceeded` и `sessions.create`; журнал: `warn` `sign-in refused` с `reason: 'locked' | 'invalid_credentials'`, `info` `manager signed in` с `managerId`; `logout(session)` — `revoke` и `info` `manager signed out`;
  - `auth.controller.ts`: `POST /api/auth/login` (`@Public()`, 200): тело по `LoginRequestSchema`; `locked` → 429 `TOO_MANY_ATTEMPTS` с заголовком `Retry-After: 900`; `invalid-credentials` → 401 `INVALID_CREDENTIALS` «Invalid email or password»; успех → cookie через `setSessionCookie` и `{ manager }`; `POST /api/auth/logout` (`@AllowPasswordChangeRequired()`, 204): `revoke` текущей сессии и `clearSessionCookie`;
  - `session-cookie.ts`: `Max-Age` считается с округлением вверх — миллисекунды между записью строки сессии и установкой cookie не укорачивают её на секунду.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/auth-login.int-spec.ts`:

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

    it('takes the same time for an unknown email as for a wrong password', async () => {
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
    });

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

Каждый запрос входа идёт с нового адреса из блока `203.0.113.0/24` (у каждого файла тестов свой блок: файлы делят одну базу прогона), чтобы лимит на адрес не накапливался между тестами; тест лимита на адрес сам заполняет `login_attempts` строками. Тест одинакового времени ответа берёт по восемь замеров на путь (два менеджера по четыре неудачи — предел на почту) после прогревочной пары и сравнивает медианы.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Маршрутов ещё нет: в новом файле падают 15 тестов из 16 — ответ 404 вместо ожидаемого (`AssertionError: expected 404 to be 200`, `… to be 401`, `… to be 429`, `… to be 403`, `… to be 400`, `… to be 204`), а тест `holds the limit against a burst…` — с `expected [] to have a length of 5 but got +0` (ни одного 401 среди ответов 404); тест `writes neither the password nor the email to the log` проходит и так. Строки `Test Files  1 failed | 22 passed (23)` и `Tests  15 failed | 272 passed (287)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/auth/auth.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Manager, ManagerSession } from '../db/schema.js';
import { ManagersService } from '../managers/managers.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { generatePassword, hashPassword, verifyPassword } from './password.js';
import { type SessionClient, SessionsService } from './sessions.service.js';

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

  async logout(session: ManagerSession): Promise<void> {
    await this.sessions.revoke(session.id);
    this.logger.info({ managerId: session.managerId }, 'manager signed out');
  }
}
```

Замените содержимое `apps/api/src/auth/auth.controller.ts` целиком на:

```ts
import {
  AuthErrorCode,
  type CurrentManager,
  type LoginRequest,
  LoginRequestSchema,
  type LoginResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { type AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import type { AuthContext } from './auth-context.js';
import { AllowPasswordChangeRequired, CurrentAuth, Public } from './auth.decorators.js';
import { AuthService } from './auth.service.js';
import { toCurrentManager } from './current-manager.js';
import { LOGIN_WINDOW_MS } from './login-attempts.service.js';
import { clearSessionCookie, setSessionCookie } from './session-cookie.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Sign in: on success the session token goes into the cookie and the manager into the body. */
  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LoginResponse> {
    const result = await this.auth.login(body.email, body.password, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    });
    if (result.outcome === 'locked') {
      reply.header('retry-after', String(LOGIN_WINDOW_MS / 1000));
      throw new HttpException('Too many failed sign-in attempts', HttpStatus.TOO_MANY_REQUESTS, {
        errorCode: AuthErrorCode.tooManyAttempts,
      });
    }
    if (result.outcome === 'invalid-credentials') {
      throw new HttpException('Invalid email or password', HttpStatus.UNAUTHORIZED, {
        errorCode: AuthErrorCode.invalidCredentials,
      });
    }
    setSessionCookie(reply, this.config, result.token, result.session.expiresAt);
    return { manager: toCurrentManager(result.manager) };
  }

  /** Sign out: ends this session (other sessions of the manager stay) and drops the cookie. */
  @Post('logout')
  @AllowPasswordChangeRequired()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.auth.logout(auth.session);
    clearSessionCookie(reply, this.config);
  }

  /** Who am I: the admin panel calls it on load to restore the signed-in state. */
  @Get('me')
  @AllowPasswordChangeRequired()
  me(@CurrentAuth() auth: AuthContext): CurrentManager {
    return toCurrentManager(auth.manager);
  }
}
```

Замените содержимое `apps/api/src/auth/auth.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ManagersService } from '../managers/managers.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { RolesGuard } from './roles.guard.js';
import { SameOriginGuard } from './same-origin.guard.js';
import { SessionGuard } from './session.guard.js';
import { SessionsService } from './sessions.service.js';

/**
 * Sign-in, sessions and the guards every route of the web role passes through, in this order:
 * requests from other sites are refused first (nothing is looked up for them), then the session
 * is checked, then the role.
 */
@Module({
  controllers: [AuthController],
  providers: [
    ManagersService,
    SessionsService,
    LoginAttemptsService,
    AuthService,
    { provide: APP_GUARD, useClass: SameOriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [ManagersService, SessionsService, LoginAttemptsService],
})
export class AuthModule {}
```

Замените содержимое `apps/api/src/auth/session-cookie.ts` целиком на:

```ts
import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply } from 'fastify';
import type { AppConfig } from '../config/config.js';

/** Name of the cookie that carries the session token. */
export const SESSION_COOKIE = 'amin_session';

/**
 * HttpOnly: scripts cannot read it. SameSite=Lax: a request another site triggers does not
 * carry it (except a top-level navigation, which is a GET and changes nothing). Secure: only
 * over HTTPS — except in development, where the admin panel runs on plain http://localhost.
 */
function baseOptions(config: AppConfig): CookieSerializeOptions {
  return {
    path: '/',
    httpOnly: true,
    secure: config.NODE_ENV !== 'development',
    sameSite: 'lax',
  };
}

/** Sends the session token to the client, to be kept until the session expires. */
export function setSessionCookie(
  reply: FastifyReply,
  config: AppConfig,
  token: string,
  expiresAt: Date,
  now = new Date(),
): void {
  // Rounded up: the milliseconds between writing the session row and this call must not
  // shorten the cookie by a whole second.
  const maxAge = Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));
  reply.setCookie(SESSION_COOKIE, token, { ...baseOptions(config), maxAge });
}

/** Tells the client to forget the cookie: after logout, or when it holds no valid session. */
export function clearSessionCookie(reply: FastifyReply, config: AppConfig): void {
  reply.clearCookie(SESSION_COOKIE, baseOptions(config));
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  23 passed (23)` и `Tests  287 passed (287)`. Файл `auth-login.int-spec.ts` идёт несколько секунд: каждая проверка пароля — четверть секунды.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  287 passed (287)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/auth apps/api/test/auth-login.int-spec.ts
git commit -m "feat(auth): sign in with a limit on failed attempts, and sign out"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Смена пароля, команда `create-admin` и описание


`POST /api/auth/password`, команда создания первого администратора, скрипты и README. В конце — проверка собранного сервера по всему сценарию входа.

**Files:**
- Modify: `packages/contracts/src/auth.ts` (весь файл: `EmailSchema` экспортируется, код `PASSWORD_UNCHANGED`)
- Modify: `apps/api/src/auth/auth.service.ts` (весь файл: `changePassword`)
- Modify: `apps/api/src/auth/auth.controller.ts` (весь файл: `POST /auth/password`)
- Create: `apps/api/src/managers/create-admin.ts`
- Test: `apps/api/src/managers/create-admin.spec.ts`
- Create: `apps/api/src/create-admin.ts`
- Test: `apps/api/test/auth-password.int-spec.ts`
- Test: `apps/api/test/create-admin.int-spec.ts`
- Modify: `apps/api/package.json` (весь файл: скрипт `create-admin`)
- Modify: `package.json` (весь файл: скрипт `create-admin`)
- Modify: `README.md` (весь файл: раздел «Вход и сессии», команда)

**Interfaces:**
- Consumes (Task 4): `AuthService`, `AuthController`; (Task 2): `ManagersService` (`setPassword`, `create`, `ManagerEmailTakenError`), `SessionsService.revokeOthers`; (Task 1): `ChangePasswordRequestSchema`, `generatePassword`; (часть 2): `createPool`, `createDb`, `loadConfigOrExit`.
- Produces:
  - `@amin/contracts`: `EmailSchema` (экспорт), `AuthErrorCode.passwordUnchanged: 'PASSWORD_UNCHANGED'`;
  - `auth.service.ts`: `type ChangePasswordResult = 'changed' | 'invalid-current-password' | 'unchanged' | 'locked'`; `changePassword(auth, currentPassword, newPassword, ip)` — `attempts.reserve(email менеджера, ip)` (предел исчерпан → `'locked'`), проверка текущего пароля (`warn` `password change refused` с `reason`), `markSucceeded`, отказ, если новый совпадает с текущим, иначе одной транзакцией `setPassword(…, tx)` + `revokeOthers(…, tx)` и `info` `password changed` с `managerId`, `revokedSessions`; `AuthService` получает `DATABASE_POOL`;
  - `auth.controller.ts`: `POST /api/auth/password` (`@AllowPasswordChangeRequired()`, 204): тело по `ChangePasswordRequestSchema`, адрес — `request.ip`; `locked` → 429 `TOO_MANY_ATTEMPTS` с `Retry-After: 900`; `invalid-current-password` → 403 `INVALID_CURRENT_PASSWORD`; `unchanged` → 400 `PASSWORD_UNCHANGED`;
  - `managers/create-admin.ts`: `CREATE_ADMIN_USAGE`; `parseCreateAdminArgs(argv) → { ok: true; input: { email; name } } | { ok: false; message }` (`node:util` `parseArgs`, строгий разбор, проверка zod); `createAdmin(db, input) → { manager, password }` — роль `admin`, сгенерированный пароль, `must_change_password = true`;
  - `apps/api/src/create-admin.ts` — точка входа (`dist/create-admin.js`): свой пул (`amin-create-admin`), печатает почту и пароль в stdout; при занятой почте или неверных аргументах — сообщение в stderr и код выхода 1; любая другая ошибка (база недоступна) — строка `could not create the administrator` через `createStandaloneLogger` с `err` (сериализатор не пропускает параметры запроса, среди которых хеш) и код выхода 1;
  - скрипты: `apps/api` `create-admin` (`node --env-file-if-exists=../../.env dist/create-admin.js`), корень `create-admin` (сборка `@amin/api` и запуск; аргументы проходят насквозь: `pnpm create-admin --email <почта> --name <имя>`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/auth-password.int-spec.ts`:

```ts
import { ApiErrorSchema, AuthErrorCode, PASSWORD_MIN_LENGTH } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOGIN_WINDOW_MS, MAX_FAILURES_PER_EMAIL } from '../src/auth/login-attempts.service.js';
import { SessionsService } from '../src/auth/sessions.service.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { loginAttempts } from '../src/db/schema.js';
import { signIn, TEST_PASSWORD } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

const NEW_PASSWORD = 'a brand new passphrase';

/** This file's addresses live in 192.0.2.0/24: every test file uses its own block (one database per run). */
let lastAddress = 0;
const freshAddress = (): string => `192.0.2.${(lastAddress += 1)}`;

describe('POST /api/auth/password', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;

  const changePassword = (cookie: string | undefined, body: unknown) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/password',
      payload: body as Record<string, unknown>,
      remoteAddress: freshAddress(),
      headers: cookie === undefined ? {} : { cookie },
    });
  const login = (email: string, password: string) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password },
      remoteAddress: freshAddress(),
    });

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: log.destination });
    db = app.get<Db>(DATABASE);
  });

  afterAll(async () => {
    await app.close();
  });

  it('replaces the password, clears the must-change flag and ends the other sessions', async () => {
    const signedIn = await signIn(app, { mustChangePassword: true });
    const other = await app.get(SessionsService).create(signedIn.manager.id, {});

    const res = await changePassword(signedIn.cookie, {
      currentPassword: TEST_PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(res.statusCode).toBe(204);
    const me = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: signedIn.cookie },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ mustChangePassword: false });
    await expect(app.get(SessionsService).findActive(other.token)).resolves.toBeUndefined();
    expect((await login(signedIn.manager.email, TEST_PASSWORD)).statusCode).toBe(401);
    expect((await login(signedIn.manager.email, NEW_PASSWORD)).statusCode).toBe(200);
    expect(log.entries().find((entry) => entry['msg'] === 'password changed')).toMatchObject({
      level: 30,
      managerId: signedIn.manager.id,
      revokedSessions: 1,
    });
    expect(log.text()).not.toContain(NEW_PASSWORD);
    expect(log.text()).not.toContain(TEST_PASSWORD);
  });

  it('answers 403 to a wrong current password, changes nothing and counts it as a failed attempt', async () => {
    const signedIn = await signIn(app);

    const res = await changePassword(signedIn.cookie, {
      currentPassword: 'not the current one',
      newPassword: NEW_PASSWORD,
    });

    expect(res.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({
      code: AuthErrorCode.invalidCurrentPassword,
    });
    expect((await login(signedIn.manager.email, TEST_PASSWORD)).statusCode).toBe(200);
    const failures = await db
      .select()
      .from(loginAttempts)
      .where(
        and(
          eq(loginAttempts.email, signedIn.manager.email.toLowerCase()),
          eq(loginAttempts.succeeded, false),
        ),
      );
    expect(failures).toHaveLength(1);
  });

  it('answers 429 after the login limit of wrong current passwords: a stolen session cannot guess', async () => {
    const signedIn = await signIn(app);
    for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i += 1) {
      const res = await changePassword(signedIn.cookie, {
        currentPassword: 'not the current one',
        newPassword: NEW_PASSWORD,
      });
      expect(res.statusCode).toBe(403);
    }

    const locked = await changePassword(signedIn.cookie, {
      currentPassword: TEST_PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(locked.statusCode).toBe(429);
    expect(locked.json()).toMatchObject({ code: AuthErrorCode.tooManyAttempts });
    expect(locked.headers['retry-after']).toBe(String(LOGIN_WINDOW_MS / 1000));
    // The same limit guards the front door: the account is locked for signing in too.
    expect((await login(signedIn.manager.email, TEST_PASSWORD)).statusCode).toBe(429);
    expect((await login(signedIn.manager.email, TEST_PASSWORD)).statusCode).toBe(429);
  });

  it('answers 400 when the new password is the current one', async () => {
    const signedIn = await signIn(app);

    const res = await changePassword(signedIn.cookie, {
      currentPassword: TEST_PASSWORD,
      newPassword: TEST_PASSWORD,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: AuthErrorCode.passwordUnchanged });
  });

  it('answers 400 to a new password that is too short, before checking the current one', async () => {
    const signedIn = await signIn(app);

    const res = await changePassword(signedIn.cookie, {
      currentPassword: 'whatever',
      newPassword: 'x'.repeat(PASSWORD_MIN_LENGTH - 1),
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      code: 'VALIDATION_FAILED',
      issues: [expect.objectContaining({ path: ['newPassword'] })],
    });
  });

  it('answers 401 without a session', async () => {
    const res = await changePassword(undefined, {
      currentPassword: TEST_PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(res.statusCode).toBe(401);
  });
});
```

Создайте `apps/api/src/managers/create-admin.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parseCreateAdminArgs } from './create-admin.js';

describe('parseCreateAdminArgs', () => {
  it('reads the email and name', () => {
    const parsed = parseCreateAdminArgs(['--email', 'Ana@Example.com', '--name', 'Ana Ivanova']);

    expect(parsed).toEqual({ ok: true, input: { email: 'Ana@Example.com', name: 'Ana Ivanova' } });
  });

  it.each([
    ['no arguments', []],
    ['a missing name', ['--email', 'ana@example.com']],
    ['an email that is not one', ['--email', 'ana', '--name', 'Ana']],
    ['a blank name', ['--email', 'ana@example.com', '--name', '  ']],
    ['an unknown option', ['--email', 'ana@example.com', '--name', 'Ana', '--role', 'admin']],
  ])('explains what is wrong with %s', (_name, argv) => {
    const parsed = parseCreateAdminArgs(argv);

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.message).toContain('--email <address> --name <name>');
    }
  });
});
```

Создайте `apps/api/test/create-admin.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyPassword } from '../src/auth/password.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { createAdmin } from '../src/managers/create-admin.js';
import { ManagerEmailTakenError } from '../src/managers/managers.service.js';
import { createTestApp } from './support/create-test-app.js';

describe('createAdmin', () => {
  let app: NestFastifyApplication;
  let db: Db;
  const email = `admin-${randomBytes(3).toString('hex')}@example.com`;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates an administrator with a generated password that must be changed at first login', async () => {
    const { manager, password } = await createAdmin(db, { email, name: 'Ana' });

    expect(manager).toMatchObject({ email, name: 'Ana', role: 'admin', mustChangePassword: true });
    expect(password).toMatch(/^[A-Za-z0-9_-]{20}$/);
    await expect(verifyPassword(password, manager.passwordHash)).resolves.toBe(true);

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ manager: { role: 'admin', mustChangePassword: true } });
  });

  it('refuses a second account for the same email', async () => {
    await expect(
      createAdmin(db, { email: email.toUpperCase(), name: 'Dup' }),
    ).rejects.toBeInstanceOf(ManagerEmailTakenError);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Два файла не загружаются: `create-admin.spec.ts` (`Cannot find module './create-admin.js'`) и `create-admin.int-spec.ts` (`Cannot find module '../src/managers/create-admin.js'`); в `auth-password.int-spec.ts` падают все шесть тестов — маршрута нет, ответ 404 (`AssertionError: expected 404 to be 204`, `… to be 403`, `… to be 400`, `… to be 401`; тест на 429 падает раньше, на первом ожидаемом 403). Строки `Test Files  3 failed | 23 passed (26)` и `Tests  6 failed | 287 passed (293)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `packages/contracts/src/auth.ts` целиком на:

```ts
import * as z from 'zod';

/** Roles a manager account can have. The database enforces the same list (`managers_role_check`). */
export const ManagerRoleSchema = z.enum(['manager', 'admin']);
export type ManagerRole = z.infer<typeof ManagerRoleSchema>;

/** RFC 5321 caps an address at 254 characters; longer input is not an address. */
export const EMAIL_MAX_LENGTH = 254;
/**
 * Length is the only password rule (NIST SP 800-63B: no composition rules, no periodic
 * change). The cap bounds the work of hashing: scrypt on a megabyte of input is a cheap
 * way to keep a CPU busy.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

/** An email address as the API accepts it: trimmed, at most EMAIL_MAX_LENGTH, well-formed. */
export const EmailSchema = z.string().trim().max(EMAIL_MAX_LENGTH).pipe(z.email());
/** A password as typed: never trimmed, so a password with spaces at the ends stays valid. */
const TypedPasswordSchema = z.string().min(1).max(PASSWORD_MAX_LENGTH);
const NewPasswordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

/** Body of `POST /api/auth/login`. */
export const LoginRequestSchema = z.object({
  email: EmailSchema,
  password: TypedPasswordSchema,
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

/** Body of `POST /api/auth/password`. */
export const ChangePasswordRequestSchema = z.object({
  currentPassword: TypedPasswordSchema,
  newPassword: NewPasswordSchema,
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

/** The signed-in manager as `GET /api/auth/me` and a successful login return them. */
export const CurrentManagerSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  role: ManagerRoleSchema,
  /** True until the manager replaces the password an administrator issued. */
  mustChangePassword: z.boolean(),
});
export type CurrentManager = z.infer<typeof CurrentManagerSchema>;

/** Response of `POST /api/auth/login`. The session itself travels in an HttpOnly cookie. */
export const LoginResponseSchema = z.object({
  manager: CurrentManagerSchema,
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

/** `code` values of ApiError the authentication routes answer with. The admin panel translates by code. */
export const AuthErrorCode = {
  /** Unknown email, wrong password or a deactivated account: the same answer for all three. */
  invalidCredentials: 'INVALID_CREDENTIALS',
  /** Too many failed logins for this email or from this address; `Retry-After` says when to try again. */
  tooManyAttempts: 'TOO_MANY_ATTEMPTS',
  /** The session is valid, but the issued password must be replaced before anything else. */
  passwordChangeRequired: 'PASSWORD_CHANGE_REQUIRED',
  /** `POST /api/auth/password` with a wrong current password. */
  invalidCurrentPassword: 'INVALID_CURRENT_PASSWORD',
  /** `POST /api/auth/password` whose new password is the current one. */
  passwordUnchanged: 'PASSWORD_UNCHANGED',
  /** A state-changing request whose `Origin` is another site. */
  crossSiteRequest: 'CROSS_SITE_REQUEST',
} as const;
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
    const revokedSessions = await withTransaction(this.pool, async (tx) => {
      await this.managers.setPassword(auth.manager.id, newPassword, tx);
      return this.sessions.revokeOthers(auth.manager.id, auth.session.id, tx);
    });
    this.logger.info({ managerId: auth.manager.id, revokedSessions }, 'password changed');
    return 'changed';
  }

  async logout(session: ManagerSession): Promise<void> {
    await this.sessions.revoke(session.id);
    this.logger.info({ managerId: session.managerId }, 'manager signed out');
  }
}
```

Замените содержимое `apps/api/src/auth/auth.controller.ts` целиком на:

```ts
import {
  AuthErrorCode,
  type ChangePasswordRequest,
  ChangePasswordRequestSchema,
  type CurrentManager,
  type LoginRequest,
  LoginRequestSchema,
  type LoginResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { type AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import type { AuthContext } from './auth-context.js';
import { AllowPasswordChangeRequired, CurrentAuth, Public } from './auth.decorators.js';
import { AuthService } from './auth.service.js';
import { toCurrentManager } from './current-manager.js';
import { LOGIN_WINDOW_MS } from './login-attempts.service.js';
import { clearSessionCookie, setSessionCookie } from './session-cookie.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Sign in: on success the session token goes into the cookie and the manager into the body. */
  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LoginResponse> {
    const result = await this.auth.login(body.email, body.password, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    });
    if (result.outcome === 'locked') {
      reply.header('retry-after', String(LOGIN_WINDOW_MS / 1000));
      throw new HttpException('Too many failed sign-in attempts', HttpStatus.TOO_MANY_REQUESTS, {
        errorCode: AuthErrorCode.tooManyAttempts,
      });
    }
    if (result.outcome === 'invalid-credentials') {
      throw new HttpException('Invalid email or password', HttpStatus.UNAUTHORIZED, {
        errorCode: AuthErrorCode.invalidCredentials,
      });
    }
    setSessionCookie(reply, this.config, result.token, result.session.expiresAt);
    return { manager: toCurrentManager(result.manager) };
  }

  /** Sign out: ends this session (other sessions of the manager stay) and drops the cookie. */
  @Post('logout')
  @AllowPasswordChangeRequired()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.auth.logout(auth.session);
    clearSessionCookie(reply, this.config);
  }

  /** Replaces the password; the only route (with `me` and `logout`) open while a change is required. */
  @Post('password')
  @AllowPasswordChangeRequired()
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @Body(new ZodValidationPipe(ChangePasswordRequestSchema)) body: ChangePasswordRequest,
    @CurrentAuth() auth: AuthContext,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    const result = await this.auth.changePassword(
      auth,
      body.currentPassword,
      body.newPassword,
      request.ip,
    );
    if (result === 'locked') {
      reply.header('retry-after', String(LOGIN_WINDOW_MS / 1000));
      throw new HttpException('Too many failed attempts', HttpStatus.TOO_MANY_REQUESTS, {
        errorCode: AuthErrorCode.tooManyAttempts,
      });
    }
    if (result === 'invalid-current-password') {
      throw new HttpException('Current password is wrong', HttpStatus.FORBIDDEN, {
        errorCode: AuthErrorCode.invalidCurrentPassword,
      });
    }
    if (result === 'unchanged') {
      throw new HttpException(
        'New password must differ from the current one',
        HttpStatus.BAD_REQUEST,
        {
          errorCode: AuthErrorCode.passwordUnchanged,
        },
      );
    }
  }

  /** Who am I: the admin panel calls it on load to restore the signed-in state. */
  @Get('me')
  @AllowPasswordChangeRequired()
  me(@CurrentAuth() auth: AuthContext): CurrentManager {
    return toCurrentManager(auth.manager);
  }
}
```

Создайте `apps/api/src/managers/create-admin.ts`:

```ts
import { parseArgs } from 'node:util';
import { EmailSchema } from '@amin/contracts';
import * as z from 'zod';
import { generatePassword } from '../auth/password.js';
import type { Db } from '../db/client.js';
import type { Manager } from '../db/schema.js';
import { ManagersService } from './managers.service.js';

export const CREATE_ADMIN_USAGE = 'usage: create-admin --email <address> --name <name>';

const CreateAdminInputSchema = z.object({
  email: EmailSchema,
  name: z.string().trim().min(1).max(100),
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

Создайте `apps/api/src/create-admin.ts`:

```ts
import { loadConfigOrExit } from './config/config.js';
import { createDb, createPool } from './db/client.js';
import { createStandaloneLogger } from './logging/logger.js';
import { createAdmin, parseCreateAdminArgs } from './managers/create-admin.js';
import { ManagerEmailTakenError } from './managers/managers.service.js';

// Creates an administrator account: `node dist/create-admin.js --email <address> --name <name>`.
// Prints the generated password once, to stdout. Exit code 1 when nothing was created.
const parsed = parseCreateAdminArgs(process.argv.slice(2));
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(1);
}
const config = loadConfigOrExit();
const logger = createStandaloneLogger(config, 'create-admin');
// Its own small pool, like the migrator: the command runs outside the application.
const pool = createPool(config, 'amin-create-admin', () => undefined);
try {
  const { manager, password } = await createAdmin(createDb(pool), parsed.input);
  process.stdout.write(
    `Administrator created: ${manager.email}\nPassword (shown once, must be changed at first login): ${password}\n`,
  );
} catch (error) {
  if (error instanceof ManagerEmailTakenError) {
    process.stderr.write(`${error.message}\n`);
  } else {
    // Through the serializer, never String(error): a query error repeats its parameters, and one
    // of them is the fresh password hash.
    logger.error({ err: error }, 'could not create the administrator');
  }
  process.exitCode = 1;
} finally {
  await pool.end();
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
    "create-admin": "pnpm --filter @amin/api build && pnpm --filter @amin/api create-admin",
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  26 passed (26)` и `Tests  301 passed (301)`.

- [ ] **Step 5: Описать вход для разработчика**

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
- Неверная почта, неверный пароль и деактивированная учётная запись дают один и тот же ответ 401 `INVALID_CREDENTIALS` за одно и то же время (для неизвестной почты пароль сверяется с подставным хешем). После 5 неудач на одну почту или 20 с одного адреса за 15 минут вход отвечает 429 `TOO_MANY_ATTEMPTS` с `Retry-After`; попытки хранятся в таблице `login_attempts` (чистит задача части 4).
- Все маршруты, кроме помеченных `@Public()` (проверки состояния, вход), требуют сессию и отвечают 401 без неё; `@Roles('admin')` ограничивает маршрут ролью (403 `FORBIDDEN`); обработчик получает менеджера и сессию через `@CurrentAuth()`. Запрос, меняющий данные (POST, PUT, PATCH, DELETE), чей заголовок `Origin` указывает не на этот сайт (другая схема, хост или порт — сравнивается с тем, что видит Fastify за доверенным прокси), отклоняется с 403 `CROSS_SITE_REQUEST` ещё до проверки сессии; запросы без `Origin` (не из браузера) проходят.
- В журнал пишутся только исход входа (`manager signed in`, `sign-in refused` с причиной) и смена пароля с идентификатором менеджера — ни почта, ни пароль, ни cookie туда не попадают.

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

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Tests  301 passed (301)`.

- [ ] **Step 7: Проверить собранный сервер по всему сценарию**

Сценарий идёт на свежей базе, которую сам создаёт на сервере разработки: имя вида `amin_test_<13 цифр>_<6 hex>` — такое же, как у баз тестовых прогонов, поэтому следующий `pnpm test` удалит её через час как устаревшую (`dropStaleDatabases`); удалять её руками не нужно. Адрес базы передаётся переменной окружения `DATABASE_URL` — она сильнее `.env`, файл `.env` для шага не нужен. Нужен `curl` не старше 7.76 (`curl --version`): cookie с `Secure` на `http://127.0.0.1` он отдаёт обратно только с этой версии (на macOS — встроенный 8.x). Тела запросов собираются в переменных до подстановки `$(...)`: bash 3.2 на macOS портит экранированные кавычки внутри неё. Сохраните сценарий в файл вне репозитория, например `/tmp/amin-smoke.sh` (без строк-ограничителей кода), и запустите `bash /tmp/amin-smoke.sh` из корня репозитория:

```bash
SMOKE_DB="amin_test_$(date +%s)000_$(openssl rand -hex 3)"
docker exec amin-db-1 psql -U amin -d postgres -qc "CREATE DATABASE \"$SMOKE_DB\""
export DATABASE_URL="postgres://amin:amin@127.0.0.1:55432/$SMOKE_DB"
echo "migrate: $(pnpm db:migrate 2>&1 | grep -o '"applied":[0-9]*')"
EMAIL="smoke-$(date +%s)@example.com"
CREATED=$(pnpm create-admin --email "$EMAIL" --name "Smoke Admin" 2>&1)
PASSWORD=$(printf '%s\n' "$CREATED" | sed -n 's/^Password (shown once, must be changed at first login): //p')
echo "password length: ${#PASSWORD}"
PORT=3100 ./node_modules/node/bin/node apps/api/dist/main.js > smoke-web.log 2>&1 &
WEB=$!
until curl -sf -o /dev/null http://127.0.0.1:3100/api/health; do sleep 0.2; done
JAR=$(mktemp)
API=http://127.0.0.1:3100/api
WRONG='{"email":"'$EMAIL'","password":"wrong-password"}'
RIGHT='{"email":"'$EMAIL'","password":"'$PASSWORD'"}'
CHANGE='{"currentPassword":"'$PASSWORD'","newPassword":"chosen by the admin 1"}'
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
echo "wrong password: $(status --json "$WRONG" $API/auth/login)"
echo "login: $(status -c "$JAR" --json "$RIGHT" $API/auth/login)"
echo "cookie stored as HttpOnly: $(grep -c '^#HttpOnly_' "$JAR")"
echo "me: $(curl -s -b "$JAR" $API/auth/me | sed -E 's/"id":"[^"]*"/"id":"…"/; s/"email":"[^"]*"/"email":"…"/')"
echo "cross-site logout: $(status -b "$JAR" -X POST -H 'origin: https://evil.example' $API/auth/logout)"
echo "change password: $(status -b "$JAR" --json "$CHANGE" $API/auth/password)"
echo "me after change: $(curl -s -b "$JAR" $API/auth/me | sed -E 's/.*"mustChangePassword":([a-z]+).*/mustChangePassword=\1/')"
echo "logout: $(status -b "$JAR" -X POST $API/auth/logout)"
echo "me after logout: $(status -b "$JAR" $API/auth/me)"
kill -TERM $WEB; wait $WEB; echo "web exit: $?"
echo "signed in lines: $(grep -c '"msg":"manager signed in"' smoke-web.log); refused lines: $(grep -c '"msg":"sign-in refused"' smoke-web.log); password changed lines: $(grep -c '"msg":"password changed"' smoke-web.log)"
echo "secrets in log: $(grep -c -e "$PASSWORD" -e "$EMAIL" -e 'chosen by the admin' smoke-web.log)"
rm -f "$JAR" smoke-web.log
```

Expected (построчно; `migrate` — три миграции на пустой базе):

```
migrate: "applied":3
password length: 20
wrong password: 401
login: 200
cookie stored as HttpOnly: 1
me: {"id":"…","email":"…","name":"Smoke Admin","role":"admin","mustChangePassword":true}
cross-site logout: 403
change password: 204
me after change: mustChangePassword=false
logout: 204
me after logout: 401
web exit: 0
signed in lines: 1; refused lines: 1; password changed lines: 1
secrets in log: 0
```

Run: `pnpm create-admin --email nope`

Expected: код выхода 1 (pnpm печатает `ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL` и `ELIFECYCLE  Command failed with exit code 1.`); перед этим в stderr — замечания zod `✖ Invalid email address → at email` и `✖ Invalid input: expected string, received undefined → at name` и строка `usage: create-admin --email <address> --name <name>`. Если файла `.env` нет, Node добавляет строку `../../.env not found` — это не ошибка.

- [ ] **Step 8: Коммит**

```bash
git add packages/contracts/src/auth.ts apps/api/src/auth apps/api/src/managers apps/api/src/create-admin.ts apps/api/test apps/api/package.json package.json README.md
git commit -m "feat(auth): change the password, create the first administrator from the command line"
```

Run: `git status --short`

Expected: пустой вывод.
