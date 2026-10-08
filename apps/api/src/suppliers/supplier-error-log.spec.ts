import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SUPPLIER_ERROR_LOG_LIMITS,
  SupplierErrorLog,
  type SupplierErrorLogLogger,
  type SupplierErrorLogLimits,
  type SupplierFailure,
} from './supplier-error-log.js';
import type { SupplierErrorRecord, SupplierErrorStore } from './supplier-error-store.js';

const SUPPLIER = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const AT = new Date('2026-10-08T05:00:00.000Z');

const failure = (overrides: Partial<SupplierFailure> = {}): SupplierFailure => ({
  action: 'SearchTour_PRICES',
  code: 'timeout',
  samoCode: undefined,
  httpStatus: undefined,
  detail: 'no complete answer within 15000 ms',
  durationMs: 15_000.4,
  occurredAt: AT,
  ...overrides,
});

/** A store that keeps what it is given, can be made to fail, and counts statements at a time. */
function fakeStore() {
  const batches: SupplierErrorRecord[][] = [];
  let failing = false;
  let running = 0;
  let maxRunning = 0;
  const store = {
    insert: vi.fn(async (records: readonly SupplierErrorRecord[]) => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      if (failing) throw new Error('connect ECONNREFUSED 127.0.0.1:5432');
      batches.push([...records]);
      return records.length;
    }),
  };
  return {
    store: store as unknown as SupplierErrorStore,
    insert: store.insert,
    batches,
    rows: () => batches.flat(),
    fail: (value: boolean) => {
      failing = value;
    },
    maxRunning: () => maxRunning,
  };
}

function fakeLogger() {
  const warnings: { fields: Record<string, unknown>; message: string }[] = [];
  return {
    warnings,
    warn: (fields: Record<string, unknown>, message: string) => warnings.push({ fields, message }),
  };
}

const quick = (limits: Partial<SupplierErrorLogLimits> = {}) => ({
  flushMs: 10,
  batch: 3,
  maxPending: 10,
  warnEveryMs: 60_000,
  shutdownMs: 1_000,
  ...limits,
});

describe('SupplierErrorLog', () => {
  const logs: SupplierErrorLog[] = [];
  const create = (
    store: SupplierErrorStore,
    logger: SupplierErrorLogLogger = fakeLogger(),
    limits = quick(),
  ) => {
    const log = new SupplierErrorLog(store, logger, limits);
    logs.push(log);
    return log;
  };

  afterEach(async () => {
    for (const log of logs.splice(0)) await log.onApplicationShutdown();
  });

  it('writes a failure a moment later, not while the request fails', async () => {
    const fake = fakeStore();
    const log = create(fake.store);

    log.record(SUPPLIER, failure({ samoCode: 101, httpStatus: 200 }));

    expect(fake.insert).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(fake.rows()).toHaveLength(1));
    expect(fake.rows()[0]).toEqual({
      supplierId: SUPPLIER,
      action: 'SearchTour_PRICES',
      code: 'timeout',
      samoCode: 101,
      httpStatus: 200,
      detail: 'no complete answer within 15000 ms',
      durationMs: 15_000,
      occurredAt: AT,
    });
  });

  it('leaves out an empty answer: it is not a failure', async () => {
    const fake = fakeStore();
    const log = create(fake.store);

    log.record(SUPPLIER, failure({ code: 'no_results', samoCode: 2 }));
    log.record(SUPPLIER, failure({ code: 'auth', detail: undefined }));
    await log.flush();

    expect(fake.rows().map((row) => [row.code, row.detail])).toEqual([['auth', null]]);
  });

  it('turns control characters into spaces, so one row cannot fail its batch', async () => {
    const fake = fakeStore();
    const log = create(fake.store);

    log.record(SUPPLIER, failure({ detail: 'bad\u0000byte\u001fhere' }));
    await log.flush();

    expect(fake.rows()[0]!.detail).toBe('bad byte here');
  });

  it('stores a supplier code outside the integer range as null, and writes the rest', async () => {
    const fake = fakeStore();
    const log = create(fake.store);

    log.record(SUPPLIER, failure({ samoCode: 3_000_000_000 }));
    log.record(SUPPLIER, failure({ samoCode: 101 }));
    await log.flush();

    expect(fake.rows().map((row) => row.samoCode)).toEqual([null, 101]);
  });

  it('makes the detail well-formed: an emoji cut in half cannot fail the batch', async () => {
    const fake = fakeStore();
    const log = create(fake.store);
    const cut = '😀'.slice(0, 1);

    log.record(SUPPLIER, failure({ detail: `abc${cut}`, action: `x${cut}y` }));
    await log.flush();

    expect(fake.rows()[0]!.detail).toBe('abc\uFFFD');
    expect(fake.rows()[0]!.action).toBe('x\uFFFDy');
    expect(JSON.stringify(fake.rows()[0]!.detail)).not.toContain('\\ud83d');
  });

  it('does not turn a throwing logger into an unhandled rejection', async () => {
    const fake = fakeStore();
    const logger = {
      warn: vi.fn(() => {
        throw new Error('logger broke');
      }),
    };
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const log = create(fake.store, logger, quick({ batch: 1 }));
      fake.fail(true);
      expect(() => log.record(SUPPLIER, failure())).not.toThrow();
      await vi.waitFor(() => expect(logger.warn).toHaveBeenCalled());
      await log.flush();
      log.record(SUPPLIER, failure());
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('does not retry a down database on every record once a batch is waiting', async () => {
    const fake = fakeStore();
    const log = create(fake.store, fakeLogger(), quick({ flushMs: 200, batch: 2 }));
    fake.fail(true);
    log.record(SUPPLIER, failure());
    log.record(SUPPLIER, failure());
    await vi.waitFor(() => expect(fake.insert).toHaveBeenCalledTimes(1));
    await log.flush();

    for (let index = 0; index < 6; index += 1) log.record(SUPPLIER, failure());
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(fake.insert).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(fake.insert).toHaveBeenCalledTimes(2));
  });

  it('writes full batches at once, one statement at a time', async () => {
    const fake = fakeStore();
    const log = create(fake.store, fakeLogger(), quick({ flushMs: 60_000, batch: 3 }));

    for (let index = 0; index < 7; index += 1) log.record(SUPPLIER, failure());

    // The third failure starts the writing without waiting for the timer (a minute here); what
    // arrives meanwhile follows in the same run, a batch per statement.
    await vi.waitFor(() => expect(fake.rows()).toHaveLength(7));
    expect(fake.batches.map((batch) => batch.length)).toEqual([3, 3, 1]);
    expect(fake.maxRunning()).toBe(1);
  });

  it('keeps no more than its limit while the database is slow, and says how many it lost', async () => {
    const fake = fakeStore();
    const logger = fakeLogger();
    const log = create(fake.store, logger, quick({ flushMs: 60_000, batch: 100, maxPending: 4 }));

    for (let index = 0; index < 6; index += 1) log.record(SUPPLIER, failure());
    await log.flush();
    await log.onApplicationShutdown();

    expect(fake.rows()).toHaveLength(4);
    // The first loss at once; the next one within the minute when the process stops.
    expect(logger.warnings).toEqual([
      { fields: { lost: 1 }, message: 'supplier failures not recorded' },
      { fields: { lost: 1 }, message: 'supplier failures not recorded' },
    ]);
  });

  it('never fails a request when the database is down, and warns once a minute at most', async () => {
    const fake = fakeStore();
    const logger = fakeLogger();
    const log = create(fake.store, logger);
    fake.fail(true);

    for (let index = 0; index < 5; index += 1) {
      expect(() => log.record(SUPPLIER, failure())).not.toThrow();
    }
    await log.flush();
    await vi.waitFor(() => expect(fake.insert).toHaveBeenCalledTimes(2));

    expect(fake.rows()).toEqual([]);
    expect(logger.warnings).toHaveLength(1);
    expect(logger.warnings[0]!.message).toBe('supplier failures not recorded');
    expect(logger.warnings[0]!.fields).toMatchObject({ lost: 3 });
    expect(String((logger.warnings[0]!.fields['err'] as Error).message)).toContain('ECONNREFUSED');
  });

  it('records again once the database is back', async () => {
    const fake = fakeStore();
    const log = create(fake.store, fakeLogger(), quick({ batch: 1 }));
    fake.fail(true);
    log.record(SUPPLIER, failure());
    await log.flush();

    fake.fail(false);
    log.record(SUPPLIER, failure({ code: 'unavailable' }));
    await vi.waitFor(() => expect(fake.rows().map((row) => row.code)).toEqual(['unavailable']));
  });

  it('writes what is pending when the process stops, and counts what comes after', async () => {
    const fake = fakeStore();
    const logger = fakeLogger();
    const log = new SupplierErrorLog(fake.store, logger, quick({ flushMs: 60_000, batch: 100 }));

    log.record(SUPPLIER, failure());
    log.record(SUPPLIER, failure());
    await log.onApplicationShutdown();
    log.record(SUPPLIER, failure());
    await log.flush();

    expect(fake.rows()).toHaveLength(2);
    // The one after the stop is not written, but told.
    expect(logger.warnings).toEqual([
      { fields: { lost: 1 }, message: 'supplier failures not recorded' },
    ]);
  });

  it('does not let a database that never answers hold the shutdown', async () => {
    const insert = vi.fn(() => new Promise<number>(() => undefined));
    const log = new SupplierErrorLog(
      { insert } as unknown as SupplierErrorStore,
      fakeLogger(),
      quick({ shutdownMs: 50 }),
    );
    log.record(SUPPLIER, failure());

    const started = performance.now();
    await log.onApplicationShutdown();

    expect(insert).toHaveBeenCalledTimes(1);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it('starts from a second, batches of 200 and two thousand pending at most', () => {
    expect(SUPPLIER_ERROR_LOG_LIMITS).toEqual({
      flushMs: 1_000,
      batch: 200,
      maxPending: 2_000,
      warnEveryMs: 60_000,
      shutdownMs: 5_000,
    });
  });
});
