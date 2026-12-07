import { ApiErrorSchema, AuthErrorCode, PASSWORD_MIN_LENGTH } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOGIN_WINDOW_MS, MAX_FAILURES_PER_USERNAME } from '../src/auth/login-attempts.service.js';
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
  const login = (username: string, password: string) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username, password },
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
    expect((await login(signedIn.manager.username, TEST_PASSWORD)).statusCode).toBe(401);
    expect((await login(signedIn.manager.username, NEW_PASSWORD)).statusCode).toBe(200);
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
    expect((await login(signedIn.manager.username, TEST_PASSWORD)).statusCode).toBe(200);
    const failures = await db
      .select()
      .from(loginAttempts)
      .where(
        and(
          eq(loginAttempts.username, signedIn.manager.username),
          eq(loginAttempts.succeeded, false),
        ),
      );
    expect(failures).toHaveLength(1);
  });

  it('answers 429 after the login limit of wrong current passwords: a stolen session cannot guess', async () => {
    const signedIn = await signIn(app);
    for (let i = 0; i < MAX_FAILURES_PER_USERNAME; i += 1) {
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
    expect((await login(signedIn.manager.username, TEST_PASSWORD)).statusCode).toBe(429);
    expect((await login(signedIn.manager.username, TEST_PASSWORD)).statusCode).toBe(429);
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
