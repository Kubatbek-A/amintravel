import { describe, expect, it } from 'vitest';
import {
  CreateManagerRequestSchema,
  MANAGER_NAME_MAX_LENGTH,
  ManagerSchema,
  UpdateManagerRequestSchema,
} from './managers.js';

describe('CreateManagerRequestSchema', () => {
  it('trims the username and the name, and lower-cases the username', () => {
    const parsed = CreateManagerRequestSchema.parse({
      username: ' Ana.Ivanova ',
      name: '  Анна Иванова ',
      role: 'manager',
    });

    expect(parsed).toEqual({ username: 'ana.ivanova', name: 'Анна Иванова', role: 'manager' });
  });

  it.each([
    ['an unknown role', { username: 'abc', name: 'A', role: 'owner' }],
    ['a blank name', { username: 'abc', name: '   ', role: 'manager' }],
    [
      'a name over the limit',
      { username: 'abc', name: 'x'.repeat(MANAGER_NAME_MAX_LENGTH + 1), role: 'manager' },
    ],
    ['a username against the rule', { username: 'a@b.co', name: 'A', role: 'manager' }],
    ['an email instead of a username', { email: 'a@b.co', name: 'A', role: 'manager' }],
    ['missing fields', { password: 'x'.repeat(20) }],
  ])('rejects %s', (_name, body) => {
    expect(CreateManagerRequestSchema.safeParse(body).success).toBe(false);
  });

  it('drops a password the caller tries to choose: the server always generates it', () => {
    const parsed = CreateManagerRequestSchema.parse({
      username: 'abc',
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
    [{ username: 'boris' }],
  ])('accepts %j', (body) => {
    expect(UpdateManagerRequestSchema.safeParse(body).success).toBe(true);
  });

  it.each([
    ['an empty body', {}],
    ['only unknown fields', { email: 'new@b.co' }],
    ['a blank name', { name: ' ' }],
    ['a username too short', { username: 'bo' }],
    ['active as a string', { active: 'false' }],
  ])('rejects %s', (_name, body) => {
    expect(UpdateManagerRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('ManagerSchema', () => {
  it('takes the shape the API sends', () => {
    const manager = {
      id: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
      username: 'ana',
      name: 'Анна',
      role: 'manager',
      active: true,
      mustChangePassword: false,
      createdAt: '2026-10-07T09:30:00.000Z',
    };

    expect(ManagerSchema.parse(manager)).toEqual(manager);
  });
});
