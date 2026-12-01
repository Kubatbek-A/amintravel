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

/** The fields a manager writes over the offer (stage 10, part 46). */
describe('the entry of the history of the fields of the trip', () => {
  const NONE = {
    ...EMPTY,
    hotelName: null,
    resortName: null,
    checkIn: null,
    nights: null,
    adults: null,
    childrenAges: null,
    amount: null,
    currency: 'USD',
    paymentDueOn: null,
    tour: null,
    assignedManager: null,
  };

  it('tells each one, before and after', () => {
    expect(
      fieldChangesText(NONE, {
        hotelName: 'Rixos',
        resortName: 'Кемер',
        checkIn: '2027-06-01',
        nights: 7,
        adults: 2,
        childrenAges: [5, 9],
        amount: 2400,
        paymentDueOn: '2027-05-20',
        tour: 'DBL, AI',
      }),
    ).toBe(
      [
        'Отель: не задан → Rixos',
        'Направление: не задано → Кемер',
        'Заезд: не задан → 01.06.2027',
        'Ночей: не задано → 7',
        'Взрослых: не задано → 2',
        'Дети: не заданы → 5, 9',
        'Сумма: не задана → 2400 USD',
        'Срок оплаты: не задан → 20.05.2027',
        'Тур: не задан → DBL, AI',
      ].join('\n'),
    );
  });

  it('tells the manager by name, and a change of the currency with the sum', () => {
    expect(
      fieldChangesText(
        { ...NONE, amount: 100, assignedManager: 'Анна' },
        { amount: 120, currency: 'EUR', assignedManager: 'Бакыт' },
      ),
    ).toBe('Сумма: 100 USD → 120 EUR\nМенеджер: Анна → Бакыт');
    expect(fieldChangesText({ ...NONE, childrenAges: [5] }, { childrenAges: [5] })).toBeNull();
  });
});
