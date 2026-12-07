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
const freshUsername = (): string => `new-${runId}-${(counter += 1)}`;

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

  const login = (username: string, password: string) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username, password },
      remoteAddress: freshAddress(),
    });

  const errorCode = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json()).code;

  describe('access', () => {
    const routes: [Method, string, object?][] = [
      ['GET', '/managers'],
      ['POST', '/managers', { username: 'x-manager', name: 'X', role: 'manager' }],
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
        payload: { username: freshUsername(), name: 'X', role: 'admin' },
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
        username: admin.manager.username,
        role: 'admin',
        active: true,
      });
      expect(res.body).not.toMatch(/password_?hash|scrypt\$/i);
    });
  });

  describe('POST /api/managers', () => {
    it('opens an account whose issued password signs in once and must be replaced', async () => {
      const username = freshUsername();

      const res = await call('POST', '/managers', admin.cookie, {
        username: `  ${username.toUpperCase()} `,
        name: 'Анна',
        role: 'manager',
      });

      expect(res.statusCode).toBe(201);
      const { manager, temporaryPassword } = CreateManagerResponseSchema.parse(res.json());
      expect(manager).toMatchObject({
        username,
        name: 'Анна',
        role: 'manager',
        mustChangePassword: true,
      });
      const signedIn = await login(username, temporaryPassword);
      expect(signedIn.statusCode).toBe(200);
      expect(signedIn.json()).toMatchObject({ manager: { mustChangePassword: true } });
    });

    it('refuses a username that is taken in any case', async () => {
      const res = await call('POST', '/managers', admin.cookie, {
        username: admin.manager.username.toUpperCase(),
        name: 'Дубль',
        role: 'manager',
      });

      expect(res.statusCode).toBe(409);
      expect(errorCode(res)).toBe(ManagersErrorCode.usernameTaken);
    });

    it.each([
      ['an unknown role', { username: 'abc', name: 'A', role: 'owner' }],
      ['a blank name', { username: 'abc', name: ' ', role: 'manager' }],
      ['a username with an at sign', { username: 'a@example.com', name: 'A', role: 'manager' }],
      ['a username too short', { username: 'ab', name: 'A', role: 'manager' }],
      ['a username too long', { username: 'a'.repeat(31), name: 'A', role: 'manager' }],
      ['a username with a space', { username: 'ana ivanova', name: 'A', role: 'manager' }],
      ['the email of before', { email: 'a@example.com', name: 'A', role: 'manager' }],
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

    it('changes the username: the session goes on, the next sign-in is by the new one', async () => {
      const target = await signIn(app);
      const username = freshUsername();

      const res = await call('PATCH', `/managers/${target.manager.id}`, admin.cookie, {
        username: username.toUpperCase(),
      });

      expect(res.statusCode).toBe(200);
      expect(UpdateManagerResponseSchema.parse(res.json()).manager).toMatchObject({ username });
      const me = await call('GET', '/auth/me', target.cookie);
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({ username });
      expect((await login(target.manager.username, target.password)).statusCode).toBe(401);
      expect((await login(username, target.password)).statusCode).toBe(200);
    });

    it('refuses a username another account has', async () => {
      const target = await signIn(app);

      const res = await call('PATCH', `/managers/${target.manager.id}`, admin.cookie, {
        username: admin.manager.username,
      });

      expect(res.statusCode).toBe(409);
      expect(errorCode(res)).toBe(ManagersErrorCode.usernameTaken);
    });

    it('switching an account off signs it out at once', async () => {
      const target = await signIn(app);

      const res = await call('PATCH', `/managers/${target.manager.id}`, admin.cookie, {
        active: false,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ manager: { active: false } });
      expect((await call('GET', '/auth/me', target.cookie)).statusCode).toBe(401);
      expect((await login(target.manager.username, target.password)).statusCode).toBe(401);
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
      expect((await login(target.manager.username, target.password)).statusCode).toBe(401);
      const signedIn = await login(target.manager.username, temporaryPassword);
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
