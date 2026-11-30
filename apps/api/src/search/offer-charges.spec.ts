import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readExtras, readPackage } from '../suppliers/samo/samo-offer-contents.js';
import type { SupplierExtra } from '../suppliers/travel-supplier.js';
import { CHARGES_RAW_KEY, isDinner, offerCharges, storedCharges } from './offer-charges.js';

/** The answers of the probe of 2026-12-01 (`apps/api/test/fixtures/samo/charges`, see its README). */
const DIR = path.resolve(import.meta.dirname, '../../test/fixtures/samo/charges');
const NOT_SECRET = (): boolean => false;
const answer = (file: string, action: string): unknown =>
  (JSON.parse(readFileSync(path.join(DIR, file), 'utf8')) as Record<string, unknown>)[action];
const extras = (tour: string, currency = ''): SupplierExtra[] =>
  readExtras(
    answer(
      `${tour}.SearchTour_ADDITIONAL_SERVICES${currency}.json`,
      'SearchTour_ADDITIONAL_SERVICES',
    ),
    NOT_SECRET,
  )!;
const packageOf = (tour: string) =>
  readPackage(answer(`${tour}.SearchTour_PACKET.json`, 'SearchTour_PACKET'), NOT_SECRET);
const GALA = 'TR: NEW YEAR GALA DINNER';

describe('the total of an offer with its required extras (stage 10, part 41)', () => {
  it('adds the gala dinner of each room: Innvista, two rooms, 200 + 150 EUR (the task of 30.11)', () => {
    const charges = offerCharges({
      price: 3437.68,
      currency: 'EUR',
      rooms: [extras('kompas.ny-belek-innvista'), extras('kompas.ny-belek-innvista-child')],
      items: packageOf('kompas.ny-belek-innvista'),
      overNewYear: true,
    });

    expect(charges).toEqual({
      status: 'found',
      complete: true,
      tour: 3437.68,
      currency: 'EUR',
      total: 3787.68,
      required: [
        {
          name: GALA,
          date: '2026-12-31',
          amount: 350,
          currency: 'EUR',
          rooms: [200, 150],
          dinner: true,
        },
      ],
      otherCurrency: [],
      optional: [],
      dinner: 'required',
    });
  });

  it('adds the gala dinner of one room: 1 865,66 + 200 = 2 065,66 EUR', () => {
    const charges = offerCharges({
      price: 1865.66,
      currency: 'EUR',
      rooms: [extras('kompas.ny-belek-innvista')],
      items: null,
      overNewYear: true,
    });
    expect(charges.total).toBe(2065.66);
    expect(charges.required.map((one) => one.rooms)).toEqual([[200]]);
  });

  it('keeps a required extra of another currency apart: not added to the price', () => {
    const charges = offerCharges({
      price: 1865.66,
      currency: 'EUR',
      rooms: [extras('kompas.ny-belek-innvista', '.usd')],
      items: null,
      overNewYear: true,
    });
    expect(charges).toMatchObject({
      status: 'found',
      total: 1865.66,
      required: [],
      dinner: 'required',
    });
    expect(charges.otherCurrency).toEqual([
      { name: GALA, date: '2026-12-31', amount: 219, currency: 'USD', rooms: [219], dinner: true },
    ]);
  });

  it('adds a second required extra (Buffet dinner) and keeps the optional ones apart', () => {
    const charges = offerCharges({
      price: 3100,
      currency: 'USD',
      rooms: [extras('kompas.china-buffet')],
      items: null,
      overNewYear: false,
    });
    expect(charges.total).toBe(3235);
    expect(charges.required.map((one) => [one.name, one.amount, one.dinner])).toEqual([
      ['CN: Питание: Buffet dinner (once per stay)', 135, false],
    ]);
    expect(charges.optional.map((one) => [one.name, one.amount])).toEqual([
      ['CN: Ind: A/P Sanya - Hotel', 60],
    ]);
    // Not over the New Year: nothing is said of a dinner.
    expect(charges.dinner).toBeNull();
  });

  it('adds the dinner rounded as SAMO gives it: 2 223,30 + 179 (the draft prices 178,57)', () => {
    const charges = offerCharges({
      price: 2223.3,
      currency: 'USD',
      rooms: [extras('kompas.ny-phuket-aochalong')],
      items: null,
      overNewYear: true,
    });
    expect(charges.total).toBe(2402.3);
    expect(charges.optional.map((one) => one.amount)).toEqual([409, 52, 52]);
  });

  it('tells the dinner of Crystal Bay included by its line of the package, no extra', () => {
    const charges = offerCharges({
      price: 8529,
      currency: 'USD',
      rooms: [[]],
      items: packageOf('crystalbay.ny-phuquoc'),
      overNewYear: true,
    });
    expect(charges).toMatchObject({ status: 'none', total: 8529, dinner: 'included' });
  });

  it('says «none» for an empty list and an empty string, and a dinner not known over the New Year', () => {
    for (const tour of ['kompas.ny-belek-bellis', 'kompas.ny-belek-spice']) {
      expect(
        offerCharges({
          price: 2000,
          currency: 'EUR',
          rooms: [extras(tour)],
          items: packageOf('kompas.ny-belek-innvista'),
          overNewYear: true,
        }),
        tour,
      ).toMatchObject({ status: 'none', complete: true, total: 2000, dinner: 'unknown' });
    }
  });

  it('tells an optional gala dinner as optional, never added', () => {
    const charges = offerCharges({
      price: 2000,
      currency: 'USD',
      rooms: [extras('kompas.thai-optional-gala')],
      items: null,
      overNewYear: true,
    });
    expect(charges).toMatchObject({ status: 'none', total: 2000, dinner: 'optional' });
    expect(charges.optional.map((one) => [one.amount, one.dinner])).toEqual([[150, true]]);
  });

  it('tells a room that did not answer: unknown alone, the known rooms added', () => {
    expect(
      offerCharges({ price: 2000, currency: 'EUR', rooms: [null], items: null, overNewYear: true }),
    ).toMatchObject({ status: 'unknown', complete: false, total: 2000, dinner: 'unknown' });
    const half = offerCharges({
      price: 3437.68,
      currency: 'EUR',
      rooms: [extras('kompas.ny-belek-innvista'), null],
      items: null,
      overNewYear: true,
    });
    expect(half).toMatchObject({ status: 'found', complete: false, total: 3637.68 });
    expect(half.required[0]?.rooms).toEqual([200, null]);
  });

  it('knows the words of a New Year dinner', () => {
    for (const name of [
      GALA,
      'Gala Dinner: New Year Gala Dinner',
      'Праздничный ужин: New Year Gala Dinner',
      'New Year Dinner',
      'Новогодний ужин',
      'NEW YEAR GALA DINNER',
    ]) {
      expect([name, isDinner(name)]).toEqual([name, true]);
    }
    for (const name of [
      'Питание: Buffet dinner (once per stay)',
      'Трансфер: Group',
      'Экскурсии',
      'Galaxy Hotel',
      'Galata',
    ]) {
      expect([name, isDinner(name)]).toEqual([name, false]);
    }
  });

  it('is kept with the offer and read back; anything else is none', () => {
    const charges = offerCharges({
      price: 1865.66,
      currency: 'EUR',
      rooms: [extras('kompas.ny-belek-innvista')],
      items: null,
      overNewYear: true,
    });
    expect(storedCharges({ tour: 'x', [CHARGES_RAW_KEY]: charges })).toEqual(charges);
    expect(storedCharges({ [CHARGES_RAW_KEY]: { status: 'found' } })).toBeUndefined();
    expect(storedCharges(null)).toBeUndefined();
  });
});
