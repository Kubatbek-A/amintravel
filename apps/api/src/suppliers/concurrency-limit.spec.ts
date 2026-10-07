import { describe, expect, it } from 'vitest';
import { ConcurrencyLimit } from './concurrency-limit.js';

/** A piece of work that runs until the test lets it finish. */
function gate() {
  let open = (): void => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

/** Lets every queued callback and promise continuation run. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('ConcurrencyLimit', () => {
  it('runs at most max pieces of work at a time and starts the waiting ones in arrival order', async () => {
    const limit = new ConcurrencyLimit(2);
    const gates = [gate(), gate(), gate(), gate()];
    const started: number[] = [];
    const runs = gates.map((g, index) =>
      limit.run(async () => {
        started.push(index);
        await g.opened;
        return index;
      }),
    );
    await settle();

    expect(started).toEqual([0, 1]);
    expect([limit.active, limit.waiting]).toEqual([2, 2]);

    gates[1]!.open();
    await settle();
    expect(started).toEqual([0, 1, 2]);
    expect([limit.active, limit.waiting]).toEqual([2, 1]);

    gates[0]!.open();
    gates[2]!.open();
    gates[3]!.open();
    expect(await Promise.all(runs)).toEqual([0, 1, 2, 3]);
    expect(started).toEqual([0, 1, 2, 3]);
    expect([limit.active, limit.waiting]).toEqual([0, 0]);
  });

  it('takes a waiter whose signal aborts out of the queue, with the signal reason', async () => {
    const limit = new ConcurrencyLimit(1);
    const first = gate();
    const running = limit.run(() => first.opened);
    const controller = new AbortController();
    const started: string[] = [];
    const record = (name: string) => () => {
      started.push(name);
      return Promise.resolve();
    };
    const leaving = limit.run(record('aborted one'), controller.signal);
    const staying = limit.run(record('next one'));
    await settle();
    expect(limit.waiting).toBe(2);

    const reason = new Error('caller gave up');
    controller.abort(reason);

    await expect(leaving).rejects.toBe(reason);
    expect(limit.waiting).toBe(1);
    first.open();
    await running;
    await staying;
    expect(started).toEqual(['next one']);
    expect([limit.active, limit.waiting]).toEqual([0, 0]);
  });

  it('does not queue a caller whose signal has already aborted', async () => {
    const limit = new ConcurrencyLimit(1);
    const reason = new Error('already over');

    await expect(limit.run(() => Promise.resolve('ran'), AbortSignal.abort(reason))).rejects.toBe(
      reason,
    );
    expect([limit.active, limit.waiting]).toEqual([0, 0]);
  });

  it('frees the slot when the work fails', async () => {
    const limit = new ConcurrencyLimit(1);

    await expect(limit.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');

    expect(await limit.run(() => Promise.resolve('next'))).toBe('next');
    expect(limit.active).toBe(0);
  });

  it('ignores an abort that comes after the work has started', async () => {
    const limit = new ConcurrencyLimit(1);
    const controller = new AbortController();
    const work = gate();
    const run = limit.run(async () => {
      await work.opened;
      return 'done';
    }, controller.signal);
    await settle();

    controller.abort();
    work.open();

    expect(await run).toBe('done');
    expect(limit.active).toBe(0);
  });

  it.each([0, -1, 1.5, Number.NaN])('refuses the limit %d', (max) => {
    expect(() => new ConcurrencyLimit(max)).toThrow(RangeError);
  });

  it('starts waiting callers at once, in arrival order, when the limit is raised', async () => {
    const limit = new ConcurrencyLimit(1);
    const gates = [gate(), gate(), gate(), gate()];
    const started: number[] = [];
    const runs = gates.map((g, index) =>
      limit.run(async () => {
        started.push(index);
        await g.opened;
      }),
    );
    await settle();
    expect(started).toEqual([0]);

    limit.setMax(3);
    await settle();

    expect(started).toEqual([0, 1, 2]);
    expect([limit.max, limit.active, limit.waiting]).toEqual([3, 3, 1]);
    for (const g of gates) g.open();
    await Promise.all(runs);
    expect(started).toEqual([0, 1, 2, 3]);
  });

  it('lets running work finish when the limit is lowered, and keeps the waiting callers in line', async () => {
    const limit = new ConcurrencyLimit(3);
    const gates = [gate(), gate(), gate(), gate(), gate()];
    const started: number[] = [];
    const runs = gates.map((g, index) =>
      limit.run(async () => {
        started.push(index);
        await g.opened;
      }),
    );
    await settle();
    expect(started).toEqual([0, 1, 2]);

    limit.setMax(1);
    gates[0]!.open();
    await settle();
    // Two still run, more than the new limit allows: nothing starts.
    expect(started).toEqual([0, 1, 2]);
    expect([limit.active, limit.waiting]).toEqual([2, 2]);

    gates[1]!.open();
    await settle();
    expect(started).toEqual([0, 1, 2]);
    expect([limit.active, limit.waiting]).toEqual([1, 2]);

    gates[2]!.open();
    await settle();
    expect(started).toEqual([0, 1, 2, 3]);
    expect([limit.active, limit.waiting]).toEqual([1, 1]);

    gates[3]!.open();
    gates[4]!.open();
    await Promise.all(runs);
    expect(started).toEqual([0, 1, 2, 3, 4]);
    expect([limit.active, limit.waiting]).toEqual([0, 0]);
  });

  it.each([0, -1, 1.5, Number.NaN])(
    'refuses to change the limit to %d, keeping the old one',
    (max) => {
      const limit = new ConcurrencyLimit(2);

      expect(() => limit.setMax(max)).toThrow(RangeError);
      expect(limit.max).toBe(2);
    },
  );
});
