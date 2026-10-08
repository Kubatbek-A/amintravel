import type { KgsRates } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { SettingsService } from '../settings/settings.service.js';
import type { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierOffer, TravelSupplier } from '../suppliers/travel-supplier.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { toOfferRecord } from './search-results.js';
import type { SearchStore, StoredOffer } from './search-store.js';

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
  price: 1.15,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  stopSale: false,
  request: {},
  details: {},
};

const STORED = {
  id: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
  supplierId: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c',
  supplierCode: 'kompas',
  externalOfferId: OFFER.externalId,
  price: OFFER.price,
  currency: OFFER.currency,
  request: {},
} as unknown as StoredOffer;

/** An OfferRecheck whose supplier answers `now` and whose settings hold `rates`. */
function recheckWith(now: SupplierOffer, rates: KgsRates): OfferRecheck {
  const adapter = {
    capabilities: new Set(['recheck']),
    recheckOffer: () => Promise.resolve({ status: 'same', offer: now }),
  } as unknown as TravelSupplier;
  const suppliers = {
    findById: () => Promise.resolve({ enabled: true }),
    adapterFor: () => adapter,
  } as unknown as SuppliersService;
  const store = { findOffer: () => Promise.resolve(STORED) } as unknown as SearchStore;
  const settings = {
    get: () => Promise.resolve(rates),
  } as unknown as Pick<SettingsService, 'get'>;
  return new OfferRecheck(store, suppliers, settings, { info: () => undefined });
}

describe('OfferRecheck', () => {
  it('counts the som price exactly as the search does', async () => {
    const rates = { USD: 87.5 };
    const searched = toOfferRecord(
      OFFER,
      STORED.supplierId,
      { adults: 2, childrenAges: [] },
      rates,
    );

    const result = await recheckWith(OFFER, rates).recheck(STORED.id);

    // 1.15 × 87.5 = 100.625: 100.63 to the tyiyn, not the 100.62 of a float product.
    expect(searched.priceKgs).toBe(100.63);
    expect(result).toMatchObject({ newPrice: 1.15, newPriceKgs: 100.63, kgsRate: 87.5 });
  });
});
