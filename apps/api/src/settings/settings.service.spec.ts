import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredSetting } from './settings-store.js';
import { SETTINGS_CACHE_MS, SettingsService, type SettingsLogger } from './settings.service.js';

/** A stand-in for the database: what it holds now, and how many times it was read. */
function fakeSource(initial: StoredSetting[] = []) {
  const source = {
    rows: initial,
    reads: 0,
    failure: undefined as Error | undefined,
    /** When set, a read waits until the test resolves it. */
    gate: undefined as Promise<void> | undefined,
    async load(): Promise<StoredSetting[]> {
      source.reads += 1;
      if (source.gate) await source.gate;
      if (source.failure) throw source.failure;
      // A copy: the service must not see a later change of the test's rows until it reads again.
      return source.rows.map((row) => ({ ...row }));
    },
  };
  return source;
}

function recordingLogger() {
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger: SettingsLogger = {
    warn: (fields, message) => {
      lines.push({ fields, message });
    },
  };
  return { logger, lines };
}

/** A promise that stays pending until the test opens it. */
function gate() {
  let open = (): void => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

/** Lets a read started in the background finish (the timers of the test are real). */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('SettingsService', () => {
  beforeEach(() => {
    // Only the clock of the cache period is fake; setImmediate stays real for `settle`.
    vi.useFakeTimers({ toFake: ['performance'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the default of a setting nothing is stored for', async () => {
    const service = new SettingsService(fakeSource(), recordingLogger().logger);

    expect(await service.get('search.supplierTimeoutSeconds')).toBe(90);
    expect(await service.get('business.kgsRates')).toEqual({});
  });

  it('gives a stored value that passes its schema, frozen', async () => {
    const source = fakeSource([
      { key: 'search.supplierConcurrency', value: 4 },
      { key: 'business.kgsRates', value: { USD: 87.45 } },
    ]);
    const service = new SettingsService(source, recordingLogger().logger);

    expect(await service.get('search.supplierConcurrency')).toBe(4);
    const rates = await service.get('business.kgsRates');
    expect(rates).toEqual({ USD: 87.45 });
    expect(Object.isFrozen(rates)).toBe(true);
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(90);
  });

  it('reads the database once per cache period, then picks up what changed in the background', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('search.supplierConcurrency')).toBe(4);

    source.rows = [{ key: 'search.supplierConcurrency', value: 1 }];
    vi.advanceTimersByTime(SETTINGS_CACHE_MS - 1);
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(90);
    expect(source.reads).toBe(1);

    vi.advanceTimersByTime(1);
    // The period is over: the values read before at once, the next read in the background.
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);
    await settle();
    expect(await service.get('search.supplierConcurrency')).toBe(1);
    expect(source.reads).toBe(2);
  });

  it('lets callers that arrive before the first read wait for it instead of reading again', async () => {
    const source = fakeSource([{ key: 'search.offersForAi', value: 5 }]);
    const first = gate();
    source.gate = first.opened;
    const service = new SettingsService(source, recordingLogger().logger);

    const values = Array.from({ length: 10 }, () => service.get('search.offersForAi'));
    first.open();

    expect(await Promise.all(values)).toEqual(Array.from({ length: 10 }, () => 5));
    expect(source.reads).toBe(1);
  });

  it('does not wait for the database while the values read before are less than two periods old', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    await service.get('search.supplierConcurrency');
    const hanging = gate();
    source.gate = hanging.opened;
    source.rows = [{ key: 'search.supplierConcurrency', value: 1 }];
    vi.advanceTimersByTime(2 * SETTINGS_CACHE_MS - 1);

    // The read now hangs; the callers get the values read before without waiting for it.
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);

    // Once the hung read ends, its values are in force, and the next period reads again.
    hanging.open();
    await settle();
    expect(await service.get('search.supplierConcurrency')).toBe(1);
    source.gate = undefined;
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    await service.get('search.supplierConcurrency');
    expect(source.reads).toBe(3);
  });

  it('waits for the read after a quiet spell, so no long-replaced value is given', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 10 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('search.supplierConcurrency')).toBe(10);

    source.rows = [{ key: 'search.supplierConcurrency', value: 1 }];
    vi.advanceTimersByTime(24 * 60 * 60 * 1_000);

    expect(await service.get('search.supplierConcurrency')).toBe(1);
    expect(source.reads).toBe(2);
  });

  it('gives the default for a stored value that no longer passes its schema, and says so once', async () => {
    const source = fakeSource([
      { key: 'search.supplierTimeoutSeconds', value: 'fast' },
      { key: 'business.kgsRates', value: { USD: 87.45, GBP: 110 } },
    ]);
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);

    expect(await service.get('search.supplierTimeoutSeconds')).toBe(90);
    expect(await service.get('business.kgsRates')).toEqual({});
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    await service.get('search.supplierTimeoutSeconds');
    await settle();
    expect(await service.get('search.supplierTimeoutSeconds')).toBe(90);
    expect(source.reads).toBe(2);

    expect(lines).toEqual([
      {
        fields: { key: 'search.supplierTimeoutSeconds', path: [], problem: 'invalid_type' },
        message: 'stored setting ignored: it does not pass its schema, the default is in force',
      },
      {
        fields: { key: 'business.kgsRates', path: [], problem: 'unrecognized_keys' },
        message: 'stored setting ignored: it does not pass its schema, the default is in force',
      },
    ]);
  });

  it('says so again for another value that does not pass, and for one that comes back', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 0 }]);
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);
    await service.get('search.supplierConcurrency');
    /** Stores `value` and lets the next read of the service see it. */
    const store = async (value: unknown) => {
      source.rows = [{ key: 'search.supplierConcurrency', value }];
      vi.advanceTimersByTime(SETTINGS_CACHE_MS);
      await service.get('search.supplierConcurrency');
      await settle();
    };

    await store(99);
    await store(3);
    await store(0);

    expect(await service.get('search.supplierConcurrency')).toBe(8);
    expect(lines.map((line) => line.fields['problem'])).toEqual([
      'too_small',
      'too_big',
      'too_small',
    ]);
  });

  it('leaves out a stored key the code does not know', async () => {
    const source = fakeSource([
      { key: 'search.removedLongAgo', value: 1 },
      { key: 'toString', value: 1 },
    ]);
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);

    expect(await service.get('search.supplierConcurrency')).toBe(8);
    expect(lines).toEqual([]);
  });

  it('keeps the defaults when the database cannot be read, and tries again a cache period later', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    source.failure = new Error('connection refused');
    const { logger, lines } = recordingLogger();
    const service = new SettingsService(source, logger);

    expect(await service.get('search.supplierConcurrency')).toBe(8);
    expect(await service.get('search.supplierConcurrency')).toBe(8);
    expect(source.reads).toBe(1);
    expect(lines).toEqual([
      {
        fields: { err: source.failure },
        message: 'settings could not be read; the values read before stay in force',
      },
    ]);

    source.failure = undefined;
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    // No read has succeeded yet: this caller waits for the read.
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);
  });

  it('keeps the values read before when a later read fails', async () => {
    const source = fakeSource([{ key: 'search.supplierConcurrency', value: 4 }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('search.supplierConcurrency')).toBe(4);

    source.failure = new Error('connection refused');
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    expect(await service.get('search.supplierConcurrency')).toBe(4);
    await settle();

    expect(await service.get('search.supplierConcurrency')).toBe(4);
    expect(source.reads).toBe(2);
  });

  it('reads the value stored now for `current`, whatever the cache holds, and keeps it', async () => {
    const source = fakeSource([{ key: 'whatsapp.allowedNumbers', value: ['996555000001'] }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);

    source.rows = [{ key: 'whatsapp.allowedNumbers', value: [] }];

    expect(await service.current('whatsapp.allowedNumbers')).toEqual([]);
    expect(source.reads).toBe(2);
    // The cache took the new value: `get` gives it without another read.
    expect(await service.get('whatsapp.allowedNumbers')).toEqual([]);
    expect(source.reads).toBe(2);
  });

  it('fails `current` when the database cannot be read, instead of giving the values read before', async () => {
    const source = fakeSource([{ key: 'whatsapp.allowedNumbers', value: ['996555000001'] }]);
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);

    source.failure = new Error('connection refused');

    await expect(service.current('whatsapp.allowedNumbers')).rejects.toThrow('connection refused');
  });

  it('reads again at the next `get` once invalidated, not with a read that began before', async () => {
    let rows: StoredSetting[] = [{ key: 'whatsapp.allowedNumbers', value: ['996555000001'] }];
    const held = gate();
    let reads = 0;
    const source = {
      async load(): Promise<StoredSetting[]> {
        reads += 1;
        // What the database held when the read began.
        const seen = rows.map((row) => ({ ...row }));
        if (reads === 2) await held.opened;
        return seen;
      },
    };
    const service = new SettingsService(source, recordingLogger().logger);
    expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);
    // A background read begins with the old list and is held up.
    vi.advanceTimersByTime(SETTINGS_CACHE_MS);
    expect(await service.get('whatsapp.allowedNumbers')).toEqual(['996555000001']);

    // The list changes and this process forgets what it read.
    rows = [{ key: 'whatsapp.allowedNumbers', value: [] }];
    service.invalidate();

    expect(await service.get('whatsapp.allowedNumbers')).toEqual([]);
    held.open();
    await settle();
    // The read that began before the change finished last, and was not kept.
    expect(await service.get('whatsapp.allowedNumbers')).toEqual([]);
    expect(reads).toBe(3);
  });
});
