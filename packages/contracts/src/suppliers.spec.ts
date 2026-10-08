import { describe, expect, it } from 'vitest';
import {
  CommissionPercentSchema,
  SupplierListResponseSchema,
  type SupplierView,
  UpdateSupplierRequestSchema,
} from './suppliers.js';

const SUPPLIER: SupplierView = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  code: 'kompas',
  name: 'Kompas',
  envIndex: 1,
  configured: true,
  enabled: true,
  commissionPercent: 7.5,
  catalog: {
    lastSuccessAt: '2026-10-07T22:01:00.000Z',
    lastAttemptAt: '2026-10-07T22:00:00.000Z',
    outcome: 'ok',
    error: null,
    summary: {
      departures: 2,
      countries: 10,
      routes: 14,
      resorts: 120,
      meals: 8,
      hotels: 4000,
      skipped: { resorts: 0, meals: 0, hotels: 3 },
      held: { all: false, countries: [], departures: [], routes: 0, resorts: 0, hotels: 0 },
    },
    job: {
      state: 'waiting_retry',
      requestedAt: '2026-10-08T05:00:00.000Z',
      retryAt: '2026-10-08T05:07:30.000Z',
    },
  },
};

describe('CommissionPercentSchema', () => {
  it.each([0, 7.5, 12.34, 100])('accepts %s', (value) => {
    expect(CommissionPercentSchema.safeParse(value).success).toBe(true);
  });

  it.each([
    ['below zero', -0.01],
    ['above 100', 100.01],
    ['three decimals', 12.345],
    ['a string', '7.5'],
    ['not a number', Number.NaN],
  ])('refuses %s', (_name, value) => {
    expect(CommissionPercentSchema.safeParse(value).success).toBe(false);
  });
});

describe('UpdateSupplierRequestSchema', () => {
  it.each([
    [{ enabled: false }],
    [{ commissionPercent: 10 }],
    [{ commissionPercent: null }],
    [{ enabled: true, commissionPercent: 0 }],
  ])('accepts %j', (body) => {
    expect(UpdateSupplierRequestSchema.safeParse(body).success).toBe(true);
  });

  it.each([
    ['an empty body', {}],
    ['only fields it does not change', { code: 'other', envIndex: 3 }],
    ['enabled as a string', { enabled: 'false' }],
    ['a commission out of range', { commissionPercent: 101 }],
  ])('refuses %s', (_name, body) => {
    expect(UpdateSupplierRequestSchema.safeParse(body).success).toBe(false);
  });

  it('drops the fields an administrator cannot change', () => {
    const parsed = UpdateSupplierRequestSchema.parse({ enabled: false, envIndex: 3 });

    expect(parsed).toEqual({ enabled: false });
  });
});

describe('SupplierListResponseSchema', () => {
  it('reads a supplier with its catalog state and a sync waiting for a retry', () => {
    const parsed = SupplierListResponseSchema.parse({
      suppliers: [SUPPLIER],
      unusedEnvIndexes: [3],
    });

    expect(parsed.suppliers[0]).toEqual(SUPPLIER);
    expect(parsed.unusedEnvIndexes).toEqual([3]);
  });

  it('reads a supplier that has never been synced', () => {
    const never: SupplierView = {
      ...SUPPLIER,
      configured: false,
      commissionPercent: null,
      catalog: {
        lastSuccessAt: null,
        lastAttemptAt: null,
        outcome: null,
        error: null,
        summary: null,
        job: null,
      },
    };

    expect(SupplierListResponseSchema.parse({ suppliers: [never], unusedEnvIndexes: [] })).toEqual({
      suppliers: [never],
      unusedEnvIndexes: [],
    });
  });

  it('refuses an outcome it does not know', () => {
    const odd = { ...SUPPLIER, catalog: { ...SUPPLIER.catalog, outcome: 'exploded' } };

    expect(
      SupplierListResponseSchema.safeParse({ suppliers: [odd], unusedEnvIndexes: [] }).success,
    ).toBe(false);
  });
});
