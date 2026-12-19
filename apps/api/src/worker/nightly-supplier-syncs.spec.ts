import { SETTINGS, type SettingKey } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { NightlySupplierSyncs } from './nightly-supplier-syncs.js';

/** The nightly jobs with the setting `value` (undefined — its default) and the lines they write. */
function syncsWith(value?: boolean) {
  const keys: SettingKey[] = [];
  const lines: { fields: Record<string, unknown>; line: string }[] = [];
  const syncs = new NightlySupplierSyncs(
    {
      get: (key: SettingKey) => {
        keys.push(key);
        return Promise.resolve(value ?? SETTINGS[key].default);
      },
    } as never,
    { info: (fields, line) => lines.push({ fields, line }) },
  );
  return { syncs, keys, lines };
}

/*
 * Stage 10, part 108 (the owner, 2026-12-15: «Выключи ночные синхронизации с поставщиками»): the
 * nightly jobs that ask the suppliers run only while `suppliers.nightlySync` is on.
 */
describe('the nightly jobs of the suppliers', () => {
  it('ask nothing while the nightly syncs are off: a line, and the job is done', async () => {
    const { syncs, keys, lines } = syncsWith(false);
    let ran = 0;

    const output = await syncs.run('destination.sync', () => {
      ran += 1;
      return Promise.resolve({ directions: 3 });
    });

    expect(ran).toBe(0);
    expect(output).toEqual({ skipped: 'nightly_syncs_off' });
    expect(keys).toEqual(['suppliers.nightlySync']);
    expect(lines).toEqual([
      {
        fields: { queue: 'destination.sync' },
        line: 'destination.sync skipped: nightly syncs are off',
      },
    ]);
  });

  it('run the work and give its output while they are on', async () => {
    const { syncs, lines } = syncsWith(true);

    const output = await syncs.run('catalog.sync-all', () =>
      Promise.resolve({ queued: ['kompas'], alreadyQueued: [], skipped: [] }),
    );

    expect(output).toEqual({ queued: ['kompas'], alreadyQueued: [], skipped: [] });
    expect(lines).toEqual([]);
  });

  it('are on by default again (stage 10, part 110): the work runs', async () => {
    expect(SETTINGS['suppliers.nightlySync'].default).toBe(true);
    const { syncs, lines } = syncsWith();
    let ran = 0;

    const output = await syncs.run('destination.sync', () => {
      ran += 1;
      return Promise.resolve({ directions: 3 });
    });

    expect(ran).toBe(1);
    expect(output).toEqual({ directions: 3 });
    expect(lines).toEqual([]);
  });

  it('let a failure of the work through: the job fails as before', async () => {
    const { syncs } = syncsWith(true);

    await expect(
      syncs.run('destination.sync', () => Promise.reject(new Error('supplier down'))),
    ).rejects.toThrow('supplier down');
  });
});
