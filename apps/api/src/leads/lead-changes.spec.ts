import { describe, expect, it } from 'vitest';
import { fieldChangesText } from './lead-changes.js';

const EMPTY = { supplierBookingRef: null, commissionAmount: null, note: null };

describe('the entry of the history a change of the fields of a lead makes', () => {
  it('tells each changed field in a line of its own, the note without its text', () => {
    expect(
      fieldChangesText(EMPTY, { commissionAmount: 1234.5, supplierBookingRef: 'K-1', note: 'x' }),
    ).toBe('Комиссия: не задана → 1234,5\nНомер у поставщика: не задан → K-1\nЗаметка добавлена');
    expect(
      fieldChangesText(
        { supplierBookingRef: 'K-1', commissionAmount: 0.5, note: 'старая' },
        { commissionAmount: null, supplierBookingRef: null, note: 'новая' },
      ),
    ).toBe('Комиссия: 0,5 → не задана\nНомер у поставщика: K-1 → не задан\nЗаметка изменена');
    expect(fieldChangesText({ ...EMPTY, note: 'старая' }, { note: null })).toBe('Заметка удалена');
  });

  it('is null when no field changes', () => {
    expect(fieldChangesText(EMPTY, {})).toBeNull();
    expect(
      fieldChangesText(
        { supplierBookingRef: 'K-1', commissionAmount: 10, note: null },
        { supplierBookingRef: 'K-1', commissionAmount: 10, note: null },
      ),
    ).toBeNull();
  });
});
