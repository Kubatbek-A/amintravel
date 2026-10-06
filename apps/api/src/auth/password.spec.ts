import { describe, expect, it } from 'vitest';
import {
  generatePassword,
  hashPassword,
  PASSWORD_HASH_PARAMS,
  verifyPassword,
} from './password.js';

describe('password hashing', () => {
  it('writes the algorithm and its parameters into the hash', async () => {
    const hash = await hashPassword('correct horse battery staple');

    const [algorithm, n, r, p, salt, key] = hash.split('$');
    expect(algorithm).toBe('scrypt');
    expect([n, r, p].map(Number)).toEqual([
      PASSWORD_HASH_PARAMS.N,
      PASSWORD_HASH_PARAMS.r,
      PASSWORD_HASH_PARAMS.p,
    ]);
    expect(salt).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('uses the parameters the stage decided on', () => {
    expect(PASSWORD_HASH_PARAMS).toEqual({ N: 65_536, r: 8, p: 2 });
  });

  it('salts: the same password hashes differently twice', async () => {
    const [a, b] = await Promise.all([hashPassword('same'), hashPassword('same')]);

    expect(a).not.toBe(b);
    await expect(verifyPassword('same', a)).resolves.toBe(true);
    await expect(verifyPassword('same', b)).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await hashPassword('right one');

    await expect(verifyPassword('wrong one', hash)).resolves.toBe(false);
  });

  it('verifies with the parameters written in the hash, not the current ones', async () => {
    // A hash made with cheaper parameters (an older deployment) must still verify.
    const cheap = await hashPassword('legacy', { N: 1024, r: 8, p: 1 });

    expect(cheap.startsWith('scrypt$1024$8$1$')).toBe(true);
    await expect(verifyPassword('legacy', cheap)).resolves.toBe(true);
  });

  it.each([
    ['empty', ''],
    ['unknown algorithm', 'bcrypt$10$abc$def'],
    ['too few fields', 'scrypt$65536$8$2$onlysalt'],
    ['non-numeric parameter', 'scrypt$big$8$2$c2FsdA$a2V5'],
    [
      'N that is not a power of two',
      'scrypt$3$8$1$c2FsdHNhbHRzYWx0c2FsdA$a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2U',
    ],
    [
      'N of one',
      'scrypt$1$8$1$c2FsdHNhbHRzYWx0c2FsdA$a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2U',
    ],
    [
      'parameters exactly at the memory limit',
      'scrypt$1048576$1$1$c2FsdHNhbHRzYWx0c2FsdA$a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2U',
    ],
    [
      'r beyond the bound',
      'scrypt$1024$64$1$c2FsdHNhbHRzYWx0c2FsdA$a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2U',
    ],
    [
      'parameters beyond the memory limit',
      'scrypt$1048576$8$1$c2FsdHNhbHRzYWx0c2FsdA$a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2V5a2U',
    ],
  ])('answers false for a malformed stored hash (%s)', async (_name, stored) => {
    await expect(verifyPassword('anything', stored)).resolves.toBe(false);
  });

  it('is unicode-safe: a password is compared as the same string the user typed', async () => {
    const hash = await hashPassword('пароль с пробелами и ёлкой 🎄');

    await expect(verifyPassword('пароль с пробелами и ёлкой 🎄', hash)).resolves.toBe(true);
    await expect(verifyPassword('пароль с пробелами и елкой 🎄', hash)).resolves.toBe(false);
  });
});

describe('generatePassword', () => {
  it('gives a 20-character URL-safe password that differs every time', () => {
    const a = generatePassword();
    const b = generatePassword();

    expect(a).toMatch(/^[A-Za-z0-9_-]{20}$/);
    expect(a).not.toBe(b);
  });
});
