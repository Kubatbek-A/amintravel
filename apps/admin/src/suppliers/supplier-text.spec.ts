import { CATALOG_SYNC_OUTCOMES, type CatalogSyncSummary, type SupplierView } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { formatDateTime } from '../format.js';
import { createI18n } from '../i18n/i18n.js';
import { catalogLines, supplierHealth } from './supplier-text.js';

const i18n = createI18n();
const t = i18n.t;

const AT = '2026-10-07T22:01:00.000Z';
const HELD_NOTHING: CatalogSyncSummary['held'] = {
  all: false,
  countries: [],
  departures: [],
  routes: 0,
  resorts: 0,
  hotels: 0,
};
const SUPPLIER: SupplierView = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  code: 'kompas',
  name: 'Kompas',
  envIndex: 1,
  configured: true,
  enabled: true,
  commissionPercent: null,
  hotelDetails: false,
  catalog: {
    lastSuccessAt: AT,
    lastAttemptAt: AT,
    outcome: 'ok',
    error: null,
    summary: {
      departures: 1,
      countries: 2,
      routes: 2,
      resorts: 4,
      meals: 2,
      hotels: 10,
      skipped: { resorts: 0, meals: 0, hotels: 0 },
      held: HELD_NOTHING,
    },
    job: null,
  },
};
const held = (value: Partial<CatalogSyncSummary['held']>): SupplierView => ({
  ...SUPPLIER,
  catalog: {
    ...SUPPLIER.catalog,
    summary: { ...SUPPLIER.catalog.summary!, held: { ...HELD_NOTHING, ...value } },
  },
});

describe('the texts of the «Поставщики» section', () => {
  it.each(CATALOG_SYNC_OUTCOMES)('names the outcome %s of a sync in Russian', (outcome) => {
    expect(i18n.exists(`suppliers.outcomes.${outcome}`)).toBe(true);
  });

  it('marks a supplier by its last sync: not working only when it refuses us', () => {
    const withOutcome = (outcome: SupplierView['catalog']['outcome']) => ({
      ...SUPPLIER,
      catalog: { ...SUPPLIER.catalog, outcome },
    });

    expect(supplierHealth(withOutcome('ok'))).toBe('working');
    expect(supplierHealth(withOutcome('auth'))).toBe('broken');
    expect(supplierHealth(withOutcome('timeout'))).toBe('failed');
    expect(supplierHealth(withOutcome(null))).toBe('empty');
  });

  it('shows a successful sync with what it saw, and no details', () => {
    expect(catalogLines({ ...SUPPLIER, catalog: { ...SUPPLIER.catalog, error: 'x' } }, t)).toEqual([
      `Обновлён ${formatDateTime(AT)}`,
      'Городов вылета: 1 · стран: 2 · курортов: 4 · питания: 2 · отелей: 10',
    ]);
  });

  it('says the whole catalog was held back, and nothing about its parts', () => {
    const lines = catalogLines(held({ all: true, countries: ['6'], departures: ['1'] }), t);

    expect(lines.at(-1)).toBe(
      'Поставщик прислал намного меньше прежнего: каталог оставлен как был. Если повторится при следующем обновлении, изменения примутся.',
    );
    expect(lines.some((line) => line.startsWith('Оставлены активными'))).toBe(false);
  });

  it('names at most five held countries or cities and how many more', () => {
    const lines = catalogLines(
      held({ departures: ['1', '2', '3', '4', '5', '6', '7'], routes: 12 }),
      t,
    );

    expect(lines.at(-1)).toBe(
      'Оставлены активными, хотя поставщик перестал их присылать, — направлений: 12; города вылета (номера у поставщика): 1, 2, 3, 4, 5 и ещё 2. Если повторится, изменения примутся.',
    );
  });
});
