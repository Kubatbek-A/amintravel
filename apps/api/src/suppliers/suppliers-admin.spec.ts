import { CATALOG_SYNC_OUTCOMES as CONTRACT_OUTCOMES, SupplierViewSchema } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { CATALOG_SYNC_OUTCOMES, type Supplier } from '../db/schema.js';
import { toSupplierView } from './suppliers-admin.service.js';

const ROW: Supplier = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  code: 'kompas',
  name: 'Kompas',
  adapter: 'samo',
  envIndex: 1,
  enabled: true,
  commissionPercent: null,
  createdAt: new Date('2026-10-01T00:00:00Z'),
  updatedAt: new Date('2026-10-01T00:00:00Z'),
  lastSyncAt: null,
  lastSyncAttemptAt: null,
  lastSyncOutcome: null,
  lastSyncError: null,
  lastSyncCounts: null,
  hotelDetails: false,
};

const SUMMARY = {
  departures: 1,
  countries: 2,
  routes: 2,
  resorts: 4,
  meals: 2,
  hotels: 10,
  skipped: { resorts: 0, meals: 0, hotels: 1 },
  held: { all: false, countries: ['6'], departures: [], routes: 0, resorts: 1, hotels: 3 },
};

describe('toSupplierView', () => {
  it('shows a supplier that has never been synced, nothing in the queue', () => {
    const view = toSupplierView(ROW, false, null);

    expect(view).toEqual({
      id: ROW.id,
      code: 'kompas',
      name: 'Kompas',
      envIndex: 1,
      configured: false,
      enabled: true,
      commissionPercent: null,
      hotelDetails: false,
      catalog: {
        lastSuccessAt: null,
        lastAttemptAt: null,
        outcome: null,
        error: null,
        summary: null,
        job: null,
      },
    });
    expect(SupplierViewSchema.parse(view)).toEqual(view);
  });

  it('shows the commission as a number, the last sync and a sync waiting for a retry', () => {
    const view = toSupplierView(
      {
        ...ROW,
        commissionPercent: '7.50',
        hotelDetails: true,
        lastSyncAt: new Date('2026-10-07T22:01:00Z'),
        lastSyncAttemptAt: new Date('2026-10-08T04:00:00Z'),
        lastSyncOutcome: 'unavailable',
        lastSyncError: 'supplier request SearchTour_HOTELS failed: unavailable (HTTP 503)',
        lastSyncCounts: SUMMARY,
      },
      true,
      {
        state: 'waiting_retry',
        requestedAt: new Date('2026-10-08T04:00:00Z'),
        retryAt: new Date('2026-10-08T04:07:30Z'),
      },
    );

    expect(view).toMatchObject({
      configured: true,
      commissionPercent: 7.5,
      hotelDetails: true,
      catalog: {
        lastSuccessAt: '2026-10-07T22:01:00.000Z',
        lastAttemptAt: '2026-10-08T04:00:00.000Z',
        outcome: 'unavailable',
        error: 'supplier request SearchTour_HOTELS failed: unavailable (HTTP 503)',
        summary: SUMMARY,
        job: {
          state: 'waiting_retry',
          requestedAt: '2026-10-08T04:00:00.000Z',
          retryAt: '2026-10-08T04:07:30.000Z',
        },
      },
    });
    expect(SupplierViewSchema.parse(view)).toEqual(view);
  });

  it('knows the same outcomes of a sync as the contracts', () => {
    expect([...CONTRACT_OUTCOMES]).toEqual([...CATALOG_SYNC_OUTCOMES]);
  });
});
