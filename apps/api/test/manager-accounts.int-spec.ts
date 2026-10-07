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
