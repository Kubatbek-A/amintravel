import { randomBytes } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyPassword } from '../src/auth/password.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { createAdmin } from '../src/managers/create-admin.js';
import { ManagerUsernameTakenError } from '../src/managers/managers.service.js';
import { createTestApp } from './support/create-test-app.js';

describe('createAdmin', () => {
  let app: NestFastifyApplication;
  let db: Db;
  const username = `admin-${randomBytes(3).toString('hex')}`;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates an administrator with a generated password that must be changed at first login', async () => {
    const { manager, password } = await createAdmin(db, { username, name: 'Ana' });

    expect(manager).toMatchObject({
      username,
      name: 'Ana',
      role: 'admin',
      mustChangePassword: true,
    });
    expect(password).toMatch(/^[A-Za-z0-9_-]{20}$/);
    await expect(verifyPassword(password, manager.passwordHash)).resolves.toBe(true);

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: username.toUpperCase(), password },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ manager: { role: 'admin', mustChangePassword: true } });
  });

  it('refuses a second account for the same username in another case', async () => {
    await expect(
      createAdmin(db, { username: username.toUpperCase(), name: 'Dup' }),
    ).rejects.toBeInstanceOf(ManagerUsernameTakenError);
  });
});
