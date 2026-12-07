import { describe, expect, it } from 'vitest';
import {
  ChangePasswordRequestSchema,
  CurrentManagerSchema,
  LOGIN_USERNAME_MAX_LENGTH,
  LoginRequestSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  UsernameSchema,
} from './auth.js';

describe('LoginRequestSchema', () => {
  it('trims and lower-cases the username, and keeps the password byte for byte', () => {
    const parsed = LoginRequestSchema.parse({ username: '  Ana.Ivanova ', password: ' pw ' });

    expect(parsed).toEqual({ username: 'ana.ivanova', password: ' pw ' });
  });

  it('takes a username that cannot exist: the answer is the one of a wrong password', () => {
    expect(LoginRequestSchema.safeParse({ username: 'ana@example.com', password: 'x' }).success).toBe(
      true,
    );
  });

  it.each([
    ['a blank username', { username: '   ', password: 'x' }],
    ['empty password', { username: 'ana', password: '' }],
    [
      'password over the limit',
      { username: 'ana', password: 'x'.repeat(PASSWORD_MAX_LENGTH + 1) },
    ],
    [
      'username over the limit',
      { username: 'a'.repeat(LOGIN_USERNAME_MAX_LENGTH + 1), password: 'x' },
    ],
    ['the email instead of the username', { email: 'ana@example.com', password: 'x' }],
    ['missing fields', {}],
  ])('rejects %s', (_name, body) => {
    expect(LoginRequestSchema.safeParse(body).success).toBe(false);
  });

  it('drops unknown properties', () => {
    const parsed = LoginRequestSchema.parse({ username: 'ana', password: 'x', remember: true });

    expect(parsed).toEqual({ username: 'ana', password: 'x' });
  });
});

describe('ChangePasswordRequestSchema', () => {
  it('asks a new password of 6 characters at least (the owner, 2026-11-23)', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(6);
    expect(
      ChangePasswordRequestSchema.safeParse({ currentPassword: 'old', newPassword: 'abcdef' })
        .success,
    ).toBe(true);
    expect(
      ChangePasswordRequestSchema.safeParse({ currentPassword: 'old', newPassword: 'abcde' })
        .success,
    ).toBe(false);
  });

  it('requires a new password of at least the minimum length', () => {
    const tooShort = 'x'.repeat(PASSWORD_MIN_LENGTH - 1);
    const longEnough = 'x'.repeat(PASSWORD_MIN_LENGTH);

    expect(
      ChangePasswordRequestSchema.safeParse({ currentPassword: 'old', newPassword: tooShort })
        .success,
    ).toBe(false);
    expect(
      ChangePasswordRequestSchema.parse({ currentPassword: 'old', newPassword: longEnough }),
    ).toEqual({ currentPassword: 'old', newPassword: longEnough });
  });

  it('caps the new password at the maximum length', () => {
    const result = ChangePasswordRequestSchema.safeParse({
      currentPassword: 'old',
      newPassword: 'x'.repeat(PASSWORD_MAX_LENGTH + 1),
    });

    expect(result.success).toBe(false);
  });
});

describe('CurrentManagerSchema', () => {
  it('describes the signed-in manager without the password hash', () => {
    const manager = {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
      username: 'ana',
      name: 'Ana',
      role: 'admin',
      mustChangePassword: false,
    };

    expect(CurrentManagerSchema.parse({ ...manager, passwordHash: 'x' })).toEqual(manager);
  });

  it('rejects an unknown role', () => {
    const result = CurrentManagerSchema.safeParse({
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
      username: 'ana',
      name: 'Ana',
      role: 'owner',
      mustChangePassword: false,
    });

    expect(result.success).toBe(false);
  });
});

describe('UsernameSchema', () => {
  it('trims and lower-cases', () => {
    expect(UsernameSchema.parse('  Ana_Ivanova-2.kg ')).toBe('ana_ivanova-2.kg');
  });

  it.each([
    ['too short', 'ab'],
    ['too long', 'a'.repeat(USERNAME_MAX_LENGTH + 1)],
    ['an at sign', 'ana@example.com'],
    ['a space inside', 'ana ivanova'],
    ['Cyrillic letters', 'анна'],
    ['a dot first', '.ana'],
    ['a hyphen first', '-ana'],
  ])('rejects %s', (_name, username) => {
    expect(UsernameSchema.safeParse(username).success).toBe(false);
  });

  it('takes the shortest and the longest', () => {
    expect(UsernameSchema.safeParse('a1_').success).toBe(true);
    expect(UsernameSchema.safeParse('a'.repeat(USERNAME_MAX_LENGTH)).success).toBe(true);
  });
});
