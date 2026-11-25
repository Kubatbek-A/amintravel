import type { SettingKey } from '@amin/contracts';
import type { PinoLogger } from 'nestjs-pino';
import type { Job } from 'pg-boss';
import { describe, expect, it } from 'vitest';
import type { QueueService } from '../queue/queue.module.js';
import type { CatalogSyncJob } from '../queue/queues.js';
import type { SettingsService } from '../settings/settings.service.js';
import type { SupplierState, SuppliersService } from '../suppliers/suppliers.service.js';
import type { TravelSupplier } from '../suppliers/travel-supplier.js';
import { CATALOG_SYNC_AT_A_TIME, CatalogJobs } from './catalog-jobs.js';
import type { CatalogSync } from './catalog-sync.js';

const SUPPLIER: SupplierState = {
  id: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
  code: 'kompas',
  name: 'Kompas',
  adapter: 'samo',
  envIndex: 1,
  enabled: true,
  configured: true,
};

/** A sync run by CatalogJobs whose setting of the requests at a time is `concurrency`. */
async function syncWith(concurrency: number) {
  const adapter = { capabilities: new Set(['reference', 'hotels']) } as unknown as TravelSupplier;
  const syncs: unknown[][] = [];
  const asked: SettingKey[] = [];
  const jobs = new CatalogJobs(
    {} as QueueService,
    {
      findById: () => Promise.resolve(SUPPLIER),
      adapterFor: () => adapter,
    } as unknown as SuppliersService,
    {
      sync: (...args: unknown[]) => {
        syncs.push(args);
        return Promise.resolve();
      },
    } as unknown as CatalogSync,
    {
      get: (key: SettingKey) => {
        asked.push(key);
        return Promise.resolve(concurrency);
      },
    } as unknown as SettingsService,
    { info: () => undefined, warn: () => undefined } as unknown as PinoLogger,
  );
  const { signal } = new AbortController();
  await jobs.runSync({ data: { supplierId: SUPPLIER.id }, signal } as Job<CatalogSyncJob>);
  return { adapter, syncs, asked, signal };
}

describe('CatalogJobs', () => {
  it('runs a sync with as many requests at a time as the setting allows', async () => {
    const { adapter, syncs, asked, signal } = await syncWith(1);

    expect(asked).toEqual(['search.supplierConcurrency']);
    expect(syncs).toEqual([[SUPPLIER, adapter, signal, 1]]);
  });

  it('keeps the sync of the night at two requests at a time when the search takes more (stage 10, part 31)', async () => {
    const { adapter, syncs, signal } = await syncWith(8);

    expect(CATALOG_SYNC_AT_A_TIME).toBe(2);
    expect(syncs).toEqual([[SUPPLIER, adapter, signal, 2]]);
  });
});
