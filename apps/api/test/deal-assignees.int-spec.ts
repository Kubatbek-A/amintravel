import { DealAssigneesResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createTestManager, signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/** Who a deal can be given to (stage 8, part 6): over HTTP, in a database of its own. */
describe('GET /deals/assignees', () => {
  const created: string[] = [];
  let app: NestFastifyApplication;
  let manager: SignedInManager;
  let admin: SignedInManager;

  const read = (cookie?: string) =>
    app.inject({
      method: 'GET',
      url: '/api/deals/assignees',
      headers: cookie === undefined ? {} : { cookie },
    });

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    app = await createTestApp({ databaseUrl: database.url });
    manager = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('needs a session', async () => {
    expect((await read()).statusCode).toBe(401);
  });

  it('gives a manager and an administrator the active accounts, by name', async () => {
    const off = await createTestManager(app, { active: false });
    for (const cookie of [manager.cookie, admin.cookie]) {
      const response = await read(cookie);
      expect(response.statusCode).toBe(200);
      const { managers } = DealAssigneesResponseSchema.parse(response.json());
      expect(managers.map((entry) => entry.id)).toEqual(
        expect.arrayContaining([manager.manager.id, admin.manager.id]),
      );
      expect(managers.map((entry) => entry.id)).not.toContain(off.manager.id);
      const names = managers.map((entry) => entry.name);
      expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    }
  });

  it('holds nothing but the id and the name', async () => {
    const response = await read(manager.cookie);
    const body = response.json<{ managers: Record<string, unknown>[] }>();
    for (const entry of body.managers) expect(Object.keys(entry).sort()).toEqual(['id', 'name']);
    expect(response.body).not.toContain(manager.manager.username);
  });
});
