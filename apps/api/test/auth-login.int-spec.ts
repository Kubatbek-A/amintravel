import { randomBytes } from 'node:crypto';
import { ApiErrorSchema, AuthErrorCode, LoginResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LOGIN_WINDOW_MS,
  MAX_FAILURES_PER_USERNAME,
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
        { username: manager.username, password: TEST_PASSWORD },
        { remoteAddress: address, headers: { 'user-agent': 'vitest/1.0' } },
      );

      expect(res.statusCode).toBe(200);
      expect(LoginResponseSchema.parse(res.json())).toEqual({
        manager: {
          id: manager.id,
          username: manager.username,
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
        .where(eq(loginAttempts.username, manager.username));
      expect(attempt).toMatchObject({ ip: address, succeeded: true });
      expect(log.entries().find((entry) => entry['msg'] === 'manager signed in')).toMatchObject({
        level: 30,
        managerId: manager.id,
      });
    });

    it('accepts the username in any case and with spaces at the ends', async () => {
      const { manager } = await createTestManager(app);

      const res = await login({
        username: `  ${manager.username.toUpperCase()} `,
        password: TEST_PASSWORD,
      });

      expect(res.statusCode).toBe(200);
    });

    it('answers 401 with one and the same body for a wrong password, an unknown username (a whole email among them) and a deactivated manager', async () => {
      const { manager } = await createTestManager(app);
      const inactive = await createTestManager(app, { active: false });

      const wrongPassword = await login({
        username: manager.username,
        password: 'not the password',
      });
      const unknownUsername = await login({
        username: 'nobody@example.com',
        password: TEST_PASSWORD,
      });
      const deactivated = await login({
        username: inactive.manager.username,
        password: TEST_PASSWORD,
      });

      for (const res of [wrongPassword, unknownUsername, deactivated]) {
        expect(res.statusCode).toBe(401);
        expect(ApiErrorSchema.parse(res.json())).toMatchObject({
          statusCode: 401,
          code: AuthErrorCode.invalidCredentials,
          message: 'Invalid username or password',
        });
        expect(res.headers['set-cookie']).toBeUndefined();
      }
      const failures = await db
        .select()
        .from(loginAttempts)
        .where(
          and(eq(loginAttempts.username, manager.username), eq(loginAttempts.succeeded, false)),
        );
      expect(failures).toHaveLength(1);
      expect(log.entries().filter((entry) => entry['msg'] === 'sign-in refused')).toContainEqual(
        expect.objectContaining({ level: 40, reason: 'invalid_credentials' }),
      );
    });

    // Sixteen slow logins (a quarter second each) do not fit the default five-second timeout.
    it(
      'takes the same time for an unknown username as for a wrong password',
      { timeout: 30_000 },
      async () => {
        // Two managers, because of the per-username limit: the first one takes the warm-up failure and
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
        await timed({ username: first.manager.username, password: 'wrong password' });
        await timed({ username: 'ghost-warmup', password: 'x' });

        const wrongPassword: number[] = [];
        const unknownUsername: number[] = [];
        for (let i = 0; i < 2 * (MAX_FAILURES_PER_USERNAME - 1) - 1; i += 1) {
          const { manager } = i % 2 === 0 ? first : second;
          wrongPassword.push(
            await timed({ username: manager.username, password: 'wrong password' }),
          );
          unknownUsername.push(await timed({ username: `ghost-${i}`, password: 'x' }));
        }

        const slower = Math.max(median(wrongPassword), median(unknownUsername));
        const faster = Math.min(median(wrongPassword), median(unknownUsername));
        // Both paths hash: an unknown username is checked against a decoy hash. A real difference
        // would be the whole hashing time (hundreds of milliseconds), not a fraction of it.
        expect(slower - faster).toBeLessThan(slower / 2);
      },
    );

    it.each([
      ['a missing password', { username: 'ana' }],
      ['a blank username', { username: '   ', password: TEST_PASSWORD }],
      ['the email field of before', { email: 'ana@example.com', password: TEST_PASSWORD }],
      ['a password over the limit', { username: 'ana', password: 'x'.repeat(129) }],
      ['a JSON body that is not an object', '"ana"'],
    ])('answers 400 to %s without touching the database', async (_name, body) => {
      const before = await db.select().from(loginAttempts);

      const res = await login(body, { headers: { 'content-type': 'application/json' } });

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(await db.select().from(loginAttempts)).toHaveLength(before.length);
    });

    it('locks the username after the limit of failures, even for the right password', async () => {
      const { manager } = await createTestManager(app);
      for (let i = 0; i < MAX_FAILURES_PER_USERNAME; i += 1) {
        const res = await login({ username: manager.username, password: 'wrong password' });
        expect(res.statusCode).toBe(401);
      }

      const res = await login({
        username: `  ${manager.username.toUpperCase()} `,
        password: TEST_PASSWORD,
      });

      expect(res.statusCode).toBe(429);
      expect(ApiErrorSchema.parse(res.json())).toMatchObject({
        code: AuthErrorCode.tooManyAttempts,
      });
      expect(res.headers['retry-after']).toBe(String(LOGIN_WINDOW_MS / 1000));
      // A refused attempt is not an attempt: the lock does not feed itself.
      const rows = await db
        .select()
        .from(loginAttempts)
        .where(eq(loginAttempts.username, manager.username));
      expect(rows).toHaveLength(MAX_FAILURES_PER_USERNAME);
      expect(log.entries().filter((entry) => entry['msg'] === 'sign-in refused')).toContainEqual(
        expect.objectContaining({ level: 40, reason: 'locked' }),
      );
    });

    it('holds the limit against a burst of concurrent attempts', async () => {
      const { manager } = await createTestManager(app);

      const responses = await Promise.all(
        Array.from({ length: MAX_FAILURES_PER_USERNAME * 2 }, () =>
          login({ username: manager.username, password: 'wrong password' }),
        ),
      );

      const statuses = responses.map((res) => res.statusCode).sort();
      expect(statuses.filter((s) => s === 401)).toHaveLength(MAX_FAILURES_PER_USERNAME);
      expect(statuses.filter((s) => s === 429)).toHaveLength(MAX_FAILURES_PER_USERNAME);
      const rows = await db
        .select()
        .from(loginAttempts)
        .where(eq(loginAttempts.username, manager.username));
      expect(rows).toHaveLength(MAX_FAILURES_PER_USERNAME);
    });

    it('locks an address after the limit of failures across any usernames', async () => {
      const { manager } = await createTestManager(app);
      const address = freshAddress();
      await db.insert(loginAttempts).values(
        Array.from({ length: MAX_FAILURES_PER_IP }, (_, i) => ({
          username: `victim-${i}`,
          ip: address,
          succeeded: false,
        })),
      );

      const res = await login(
        { username: manager.username, password: TEST_PASSWORD },
        { remoteAddress: address },
      );

      expect(res.statusCode).toBe(429);
    });

    it('refuses a sign-in posted from another site', async () => {
      const { manager } = await createTestManager(app);

      const res = await login(
        { username: manager.username, password: TEST_PASSWORD },
        { headers: { origin: 'https://evil.example' } },
      );

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ code: AuthErrorCode.crossSiteRequest });
    });

    it('writes neither the password nor the username to the log', async () => {
      const secret = `pw-${randomBytes(8).toString('hex')}`;
      const { manager } = await createTestManager(app, { password: secret });

      await login({ username: manager.username, password: secret });
      await login({ username: manager.username, password: 'wrong password' });

      expect(log.text()).not.toContain(secret);
      expect(log.text()).not.toContain('wrong password');
      expect(log.text()).not.toContain(manager.username);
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
