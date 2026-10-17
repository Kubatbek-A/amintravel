import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ running: 0, peak: 0 }));

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    // A derivation that takes 20 ms and counts how many run at once.
    // A password `throws` throws at once (as scrypt does for parameters it refuses), `fails` fails
    // in its callback.
    scrypt: (...args: unknown[]) => {
      const callback = args.at(-1) as (error: Error | null, key?: Buffer) => void;
      if (args[0] === 'throws') throw new RangeError('refused');
      calls.running += 1;
      calls.peak = Math.max(calls.peak, calls.running);
      setTimeout(() => {
        calls.running -= 1;
        if (args[0] === 'fails') callback(new Error('failed'));
        else callback(null, Buffer.alloc(32, 1));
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

  it('frees the slot of a derivation that fails or throws, waiting or not', async () => {
    const stored = await hashPassword('first');
    calls.peak = 0;

    // Twelve at once: eight of them fail, four of those while waiting their turn.
    const results = await Promise.allSettled([
      ...Array.from({ length: 4 }, () => verifyPassword('fails', stored)),
      ...Array.from({ length: 4 }, () => hashPassword('throws')),
      ...Array.from({ length: 4 }, () => hashPassword('second')),
    ]);
    expect(results.map((result) => result.status)).toEqual([
      ...Array<string>(4).fill('fulfilled'),
      ...Array<string>(4).fill('rejected'),
      ...Array<string>(4).fill('fulfilled'),
    ]);
    expect(
      results.slice(0, 4).map((result) => (result as PromiseFulfilledResult<unknown>).value),
    ).toEqual([false, false, false, false]);
    expect(calls.peak).toBe(SCRYPT_CONCURRENCY);
    expect(calls.running).toBe(0);

    // Every slot is free again: four more run at once, none waits for good.
    calls.peak = 0;
    await Promise.all(Array.from({ length: 4 }, () => hashPassword('third')));
    expect(calls.peak).toBe(SCRYPT_CONCURRENCY);
  });
});
