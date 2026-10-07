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
