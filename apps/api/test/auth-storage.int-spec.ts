import { createHash, randomBytes } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LOGIN_WINDOW_MS,
  LoginAttemptsService,
  MAX_FAILURES_PER_USERNAME,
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
import { ManagerUsernameTakenError, ManagersService } from '../src/managers/managers.service.js';
import { createTestApp } from './support/create-test-app.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
/** Test files share one database per run: addresses carry a prefix of this file's own. */
const runId = randomBytes(3).toString('hex');
let counter = 0;
const uniqueUsername = (): string => `storage-${runId}-${(counter += 1)}`;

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
      const username = uniqueUsername();

      const manager = await managersService.create({
        username,
        name: 'Ana',
        password: 'issued-password-1',
        role: 'manager',
      });

      expect(manager).toMatchObject({ username, name: 'Ana', role: 'manager', active: true });
      expect(manager.mustChangePassword).toBe(true);
      expect(manager.passwordHash.startsWith('scrypt$')).toBe(true);
      await expect(verifyPassword('issued-password-1', manager.passwordHash)).resolves.toBe(true);
    });

    it('stores the username lower-cased and finds it regardless of case', async () => {
      const username = uniqueUsername();
      const created = await managersService.create({
        username: username.toUpperCase(),
        name: 'Ana',
        password: 'issued-password-1',
        role: 'admin',
      });

      const found = await managersService.findByUsername(username.toUpperCase());

      expect(found?.id).toBe(created.id);
      expect(found?.username).toBe(username);
      await expect(managersService.findByUsername('nobody')).resolves.toBeUndefined();
    });

    it('refuses a second account with the same username in another case', async () => {
      const username = uniqueUsername();
      await managersService.create({
        username,
        name: 'A',
        password: 'issued-pw-1',
        role: 'manager',
      });

      await expect(
        managersService.create({
          username: username.toUpperCase(),
          name: 'B',
          password: 'issued-pw-2',
          role: 'manager',
        }),
      ).rejects.toBeInstanceOf(ManagerUsernameTakenError);
    });

    it('replaces the password and clears the must-change flag', async () => {
      const manager = await managersService.create({
        username: uniqueUsername(),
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
        username: uniqueUsername(),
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
        username: uniqueUsername(),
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
      expect(found?.manager.username).toBe(manager.username);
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
      fields: { username?: string; ip?: string; ageMs?: number; succeeded?: boolean },
    ): Promise<void> => {
      const rows = Array.from({ length: count }, (_, i) => ({
        username: fields.username ?? `someone${i}`,
        ip: fields.ip ?? freshAddress(),
        succeeded: fields.succeeded ?? false,
        createdAt: new Date(Date.now() - (fields.ageMs ?? 0)),
      }));
      await db.insert(loginAttempts).values(rows);
    };

    it('reserves an attempt as a failure, with the username lower-cased, until it is marked a success', async () => {
      const username = uniqueUsername();
      const ip = freshAddress();

      const reserved = await attempts.reserve(username.toUpperCase(), ip);

      expect(reserved.locked).toBe(false);
      const rows = await db
        .select()
        .from(loginAttempts)
        .where(eq(loginAttempts.username, username));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ ip, succeeded: false });

      if (!reserved.locked) await attempts.markSucceeded(reserved.attemptId);
      const [row] = await db
        .select()
        .from(loginAttempts)
        .where(eq(loginAttempts.username, username));
      expect(row?.succeeded).toBe(true);
    });

    it('locks a username after the limit of failures within the window, counting case-insensitively, and records nothing for a locked attempt', async () => {
      const username = uniqueUsername();
      await insertFailures(MAX_FAILURES_PER_USERNAME - 1, { username });

      await expect(attempts.reserve(username, freshAddress())).resolves.toMatchObject({
        locked: false,
      });
      await expect(attempts.reserve(username.toUpperCase(), freshAddress())).resolves.toEqual({
        locked: true,
      });

      const rows = await db
        .select()
        .from(loginAttempts)
        .where(eq(loginAttempts.username, username));
      expect(rows).toHaveLength(MAX_FAILURES_PER_USERNAME);
    });

    it('locks an address after the limit of failures across any usernames', async () => {
      const ip = freshAddress();
      await insertFailures(MAX_FAILURES_PER_IP - 1, { ip });

      await expect(attempts.reserve(uniqueUsername(), ip)).resolves.toMatchObject({
        locked: false,
      });
      await expect(attempts.reserve(uniqueUsername(), ip)).resolves.toEqual({ locked: true });
    });

    it('does not count failures older than the window, nor successes', async () => {
      const username = uniqueUsername();
      await insertFailures(MAX_FAILURES_PER_USERNAME, {
        username,
        ageMs: LOGIN_WINDOW_MS + MINUTE_MS,
      });
      await insertFailures(MAX_FAILURES_PER_USERNAME, { username, succeeded: true });

      await expect(attempts.reserve(username, freshAddress())).resolves.toMatchObject({
        locked: false,
      });
    });

    it('holds the limit against concurrent attempts: a burst reserves exactly the limit', async () => {
      const username = uniqueUsername();

      const results = await Promise.all(
        Array.from({ length: MAX_FAILURES_PER_USERNAME * 2 }, () =>
          attempts.reserve(username, freshAddress()),
        ),
      );

      expect(results.filter((r) => !r.locked)).toHaveLength(MAX_FAILURES_PER_USERNAME);
      expect(results.filter((r) => r.locked)).toHaveLength(MAX_FAILURES_PER_USERNAME);
      const rows = await db
        .select()
        .from(loginAttempts)
        .where(eq(loginAttempts.username, username));
      expect(rows).toHaveLength(MAX_FAILURES_PER_USERNAME);
    });
  });
});
