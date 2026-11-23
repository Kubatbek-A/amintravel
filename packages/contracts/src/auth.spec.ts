import { describe, expect, it } from 'vitest';
import {
  ChangePasswordRequestSchema,
  CurrentManagerSchema,
  EMAIL_MAX_LENGTH,
  LoginRequestSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './auth.js';

describe('LoginRequestSchema', () => {
  it('trims and keeps the email as typed, and keeps the password byte for byte', () => {
    const parsed = LoginRequestSchema.parse({ email: '  Ana@Example.com ', password: ' pw ' });

    expect(parsed).toEqual({ email: 'Ana@Example.com', password: ' pw ' });
  });

  it.each([
    ['no at sign', { email: 'ana.example.com', password: 'x' }],
    ['empty password', { email: 'ana@example.com', password: '' }],
    [
      'password over the limit',
      { email: 'ana@example.com', password: 'x'.repeat(PASSWORD_MAX_LENGTH + 1) },
    ],
    [
      'email over the limit',
      { email: `${'a'.repeat(EMAIL_MAX_LENGTH)}@example.com`, password: 'x' },
    ],
    ['missing fields', {}],
  ])('rejects %s', (_name, body) => {
    expect(LoginRequestSchema.safeParse(body).success).toBe(false);
  });

  it('drops unknown properties', () => {
    const parsed = LoginRequestSchema.parse({ email: 'a@b.co', password: 'x', remember: true });

    expect(parsed).toEqual({ email: 'a@b.co', password: 'x' });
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
      email: 'ana@example.com',
      name: 'Ana',
      role: 'admin',
      mustChangePassword: false,
    };

    expect(CurrentManagerSchema.parse({ ...manager, passwordHash: 'x' })).toEqual(manager);
  });

  it('rejects an unknown role', () => {
    const result = CurrentManagerSchema.safeParse({
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
      email: 'ana@example.com',
      name: 'Ana',
      role: 'owner',
      mustChangePassword: false,
    });

    expect(result.success).toBe(false);
  });
});
