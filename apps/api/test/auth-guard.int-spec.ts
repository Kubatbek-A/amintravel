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
  whoAmI(@CurrentAuth() auth: AuthContext): { username: string; sessionId: string } {
    return { username: auth.manager.username, sessionId: auth.session.id };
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
      expect(res.json()).toEqual({
        username: signedIn.manager.username,
        sessionId: signedIn.session.id,
      });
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
        username: signedIn.manager.username,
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
