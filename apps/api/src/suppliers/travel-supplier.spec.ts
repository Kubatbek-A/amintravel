import { OFFER_AVAILABILITY, SUPPLIER_ERROR_KINDS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { OFFER_AVAILABILITY_VALUES } from '../db/schema.js';
import { SUPPLIER_ERROR_CODES } from './supplier-error.js';
import { isSellable, type SupplierOffer } from './travel-supplier.js';

const OFFER: SupplierOffer = {
  externalId: '0x01',
  hotelExternalId: '16531',
  hotelName: 'Adora Golf Resort',
  resortExternalId: '5',
  resortName: 'Antalya',
  room: 'STD ROOM',
  meal: 'UAI',
  checkIn: '2026-11-03',
  nights: 7,
  price: 601,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  stopSale: false,
  request: {},
  details: {},
};

describe('isSellable', () => {
  it.each([
    ['places everywhere', {}, true],
    [
      'few places, places on request and places not known',
      { hotelAvailability: 'few', flightThere: 'request', flightBack: 'unknown' },
      true,
    ],
    ['no rooms in the hotel', { hotelAvailability: 'no' }, false],
    ['no seats on the flight there', { flightThere: 'no' }, false],
    ['no seats on the flight back', { flightBack: 'no' }, false],
    ['a stop-sale', { stopSale: true }, false],
  ] as const)('says %s is %s', (_case, change, sellable) => {
    expect(isSellable({ ...OFFER, ...change })).toBe(sellable);
  });
});

describe('the lists shared with the contracts', () => {
  it('has the error kinds the API answers with', () => {
    expect([...SUPPLIER_ERROR_CODES]).toEqual([...SUPPLIER_ERROR_KINDS]);
  });

  it('has the availability values the offers table takes', () => {
    expect([...OFFER_AVAILABILITY_VALUES]).toEqual([...OFFER_AVAILABILITY]);
  });
});
