import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LID_CACHE_MS, LidDirectory } from './lid-directory.js';
import { lidKey } from './whatsapp-contacts.js';

const LID = '123456789012345';
const NUMBER = '996555000111';

/** Lets a read started in the background finish (the timers of the test are real). */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('the LIDs the webhook knows', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads them once per period, and picks up a new one in the background after it', async () => {
    let known = new Map<string, string>();
    let reads = 0;
    const directory = new LidDirectory({
      lids: () => {
        reads += 1;
        return Promise.resolve(known);
      },
    });
    expect(await directory.numberOf(LID)).toBeUndefined();

    known = new Map([[lidKey(1, LID), NUMBER]]);
    expect(await directory.numberOf(LID)).toBeUndefined();
    vi.advanceTimersByTime(LID_CACHE_MS);
    // The values read before are given at once while the next read runs.
    expect(await directory.numberOf(LID)).toBeUndefined();
    await settle();

    expect(await directory.numberOf(LID)).toBe(NUMBER);
    expect(reads).toBe(2);
  });

  it('keeps what it read when a later read fails', async () => {
    let failing = false;
    const directory = new LidDirectory({
      lids: () =>
        failing
          ? Promise.reject(new Error('database down'))
          : Promise.resolve(new Map([[lidKey(1, LID), NUMBER]])),
    });
    expect(await directory.numberOf(LID)).toBe(NUMBER);

    failing = true;
    vi.advanceTimersByTime(LID_CACHE_MS);
    await directory.numberOf(LID);
    await settle();

    expect(await directory.numberOf(LID)).toBe(NUMBER);
  });
});
