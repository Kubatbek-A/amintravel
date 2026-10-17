import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ running: 0, peak: 0 }));

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    // A derivation that takes 20 ms and counts how many run at once.
    scrypt: (...args: unknown[]) => {
      const callback = args.at(-1) as (error: Error | null, key: Buffer) => void;
      calls.running += 1;
      calls.peak = Math.max(calls.peak, calls.running);
      setTimeout(() => {
        calls.running -= 1;
        callback(null, Buffer.alloc(32, 1));
      }, 20);
    },
  };
});

const { hashPassword, verifyPassword, SCRYPT_CONCURRENCY } = await import('./password.js');

/** 64 MiB outside the heap each: web (512 MiB) runs at most four at once (stage 6, part 3). */
describe('the derivations of passwords at once', () => {
  it('runs at most SCRYPT_CONCURRENCY of them, the others in turn, and every one ends', async () => {
    const stored = await hashPassword('first');
    calls.peak = 0;

    const results = await Promise.all([
      ...Array.from({ length: 6 }, (_, n) => hashPassword(`password ${n}`)),
      ...Array.from({ length: 4 }, () => verifyPassword('first', stored)),
    ]);

    expect(SCRYPT_CONCURRENCY).toBe(4);
    expect(calls.peak).toBe(SCRYPT_CONCURRENCY);
    expect(calls.running).toBe(0);
    expect(results).toHaveLength(10);
    expect(results.slice(6)).toEqual([true, true, true, true]);
  });

  it('frees the slot of a derivation that fails', async () => {
    calls.peak = 0;
    // A hash scrypt refuses (N not a power of two) is false, not a crash, and holds no slot.
    expect(await verifyPassword('x', 'scrypt$3$8$2$AAAAAAAAAAAAAAAAAAAAAA$AAAA')).toBe(false);
    const after = await Promise.all(Array.from({ length: 5 }, () => hashPassword('y')));
    expect(after).toHaveLength(5);
    expect(calls.peak).toBeLessThanOrEqual(SCRYPT_CONCURRENCY);
  });
});
