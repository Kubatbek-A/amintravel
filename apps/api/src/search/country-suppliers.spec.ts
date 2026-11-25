import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { isSupplierNamed, mainSupplierOf } from './country-suppliers.js';

describe('the main supplier of a country (stage 10, part 31)', () => {
  const rule = SETTINGS['search.countrySuppliers'].default;

  it('is Kompas for every country but Vietnam, Crystal Bay for Vietnam, by default', () => {
    expect(mainSupplierOf(rule, 'Таиланд')).toBe('Kompas');
    expect(mainSupplierOf(rule, 'Турция')).toBe('Kompas');
    expect(mainSupplierOf(rule, 'Вьетнам')).toBe('Crystal Bay');
    expect(mainSupplierOf(rule, ' вьетнам ')).toBe('Crystal Bay');
  });

  it('is none when the setting names none', () => {
    expect(mainSupplierOf({ main: '', countries: '' }, 'Таиланд')).toBeUndefined();
    expect(
      mainSupplierOf({ main: ' ', countries: 'Вьетнам: Crystal Bay' }, 'Таиланд'),
    ).toBeUndefined();
    expect(mainSupplierOf({ main: '', countries: 'Вьетнам: Crystal Bay' }, 'Вьетнам')).toBe(
      'Crystal Bay',
    );
  });

  it('knows a supplier by its name or its code, without regard to case and spaces', () => {
    const crystal = { code: 'crystalbay', name: 'Crystal Bay' };
    expect(isSupplierNamed(crystal, 'Crystal Bay')).toBe(true);
    expect(isSupplierNamed(crystal, 'crystal bay')).toBe(true);
    expect(isSupplierNamed(crystal, 'CrystalBay')).toBe(true);
    expect(isSupplierNamed(crystal, 'crystalbay')).toBe(true);
    expect(isSupplierNamed(crystal, 'Kompas')).toBe(false);
    expect(isSupplierNamed(crystal, ' ')).toBe(false);
    expect(isSupplierNamed({ code: 'kompas', name: 'Kompas' }, 'KOMPAS')).toBe(true);
  });
});
