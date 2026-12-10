import { readFileSync } from 'node:fs';
import path from 'node:path';
import { inArray, sql } from 'drizzle-orm';
import type { Db } from '../../src/db/client.js';
import {
  searches,
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
} from '../../src/db/schema.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../../src/search/search-plan.js';
import { type FakeSamoReply, SAMO_FIXTURES_DIR } from './fake-samo-server.js';

/** The ids of the two suppliers of the migrations. */
export interface SearchSuppliers {
  kompas: string;
  crystalbay: string;
}

/**
 * A small catalog of both suppliers, as a sync would leave it. Kompas sells Turkey from Bishkek
 * and Osh and Egypt from Bishkek, has two resorts in Turkey (Antalya `50`, Kemer `51`), the meal
 * groups AI and UAI and two hotels (`*****` in group 5, `****` in groups 4 and 45). Crystal Bay sells
 * Turkey and the Emirates from Bishkek (its own ids), has Antalya `500`, AI and one hotel `4*`
 * (group 14). Inactive rows of both (a city, a route, a resort) must never count.
 */
export async function seedSearchCatalog(db: Db, ids: SearchSuppliers): Promise<void> {
  const { kompas, crystalbay } = ids;
  await clearSearchCatalog(db, ids);
  await db.insert(supplierDepartures).values([
    { supplierId: kompas, externalId: '1', name: 'Бишкек', latinName: 'Bishkek' },
    { supplierId: kompas, externalId: '2', name: 'Ош', latinName: 'Osh' },
    { supplierId: kompas, externalId: '3', name: 'Алматы', active: false },
    { supplierId: crystalbay, externalId: '7', name: 'Бишкек' },
  ]);
  await db.insert(supplierCountries).values([
    { supplierId: kompas, externalId: '6', name: 'Турция', latinName: 'Turkey' },
    { supplierId: kompas, externalId: '5', name: 'Египет', latinName: 'Egypt' },
    { supplierId: crystalbay, externalId: '60', name: 'Турция' },
    { supplierId: crystalbay, externalId: '61', name: 'ОАЭ' },
  ]);
  await db.insert(supplierRoutes).values([
    { supplierId: kompas, departureExternalId: '1', countryExternalId: '6' },
    { supplierId: kompas, departureExternalId: '1', countryExternalId: '5' },
    { supplierId: kompas, departureExternalId: '2', countryExternalId: '6' },
    { supplierId: kompas, departureExternalId: '2', countryExternalId: '5', active: false },
    { supplierId: crystalbay, departureExternalId: '7', countryExternalId: '60' },
    { supplierId: crystalbay, departureExternalId: '7', countryExternalId: '61' },
  ]);
  await db.insert(supplierResorts).values([
    {
      supplierId: kompas,
      externalId: '50',
      countryExternalId: '6',
      name: 'Анталья',
      latinName: 'Antalya',
    },
    {
      supplierId: kompas,
      externalId: '51',
      countryExternalId: '6',
      name: 'Кемер',
      latinName: 'Kemer',
    },
    { supplierId: kompas, externalId: '52', countryExternalId: '6', name: 'Сиде', active: false },
    { supplierId: crystalbay, externalId: '500', countryExternalId: '60', name: 'Анталья' },
  ]);
  await db.insert(supplierMeals).values([
    { supplierId: kompas, externalId: '126', name: 'AI' },
    { supplierId: kompas, externalId: '127', name: 'UAI' },
    { supplierId: crystalbay, externalId: '1', name: 'AI' },
  ]);
  await db.insert(supplierHotels).values([
    {
      supplierId: kompas,
      externalId: '1001',
      countryExternalId: '6',
      resortExternalId: '50',
      name: 'Kompas Five',
      stars: '*****',
      starGroupKeys: ['5'],
    },
    {
      supplierId: kompas,
      externalId: '1002',
      countryExternalId: '6',
      resortExternalId: '51',
      name: 'Kompas Four',
      stars: '****',
      starGroupKeys: ['4', '45'],
    },
    {
      supplierId: crystalbay,
      externalId: '2001',
      countryExternalId: '60',
      resortExternalId: '500',
      name: 'Crystal Four',
      stars: '4*',
      starGroupKeys: ['14'],
    },
  ]);
}

/** Removes the catalogs of both suppliers and every search that has their offers. */
export async function clearSearchCatalog(db: Db, ids: SearchSuppliers): Promise<void> {
  const both = [ids.kompas, ids.crystalbay];
  await db.delete(searches).where(
    sql`${searches.id} IN (SELECT search_id FROM offers WHERE supplier_id IN (${sql.join(
      both.map((id) => sql`${id}`),
      sql`, `,
    )}))`,
  );
  for (const table of [
    supplierDepartures,
    supplierCountries,
    supplierRoutes,
    supplierResorts,
    supplierMeals,
    supplierHotels,
  ]) {
    await db.delete(table).where(inArray(table.supplierId, both));
  }
}

/** The one price of the fixture: the documentation's example. */
const PRICE = (
  JSON.parse(readFileSync(path.join(SAMO_FIXTURES_DIR, 'SearchTour_PRICES.json'), 'utf8')) as {
    SearchTour_PRICES: { prices: Record<string, unknown>[] };
  }
).SearchTour_PRICES.prices[0]!;

/** A hotel's price in a scripted answer: what differs from the fixture's price. */
export interface ScriptedPrice {
  hotelKey: string;
  hotel: string;
  price: number;
  currency?: string;
  star?: string;
  /** Any other field of the price (`stopSale`, `hotelAvailability`, `freights`). */
  fields?: Record<string, unknown>;
}

/**
 * The placement a supplier writes of the party of a request (stage 10, part 92: whether a variant
 * holds the party is read of it): one adult `SNGL` (the fixture's), two `DBL`, three `TRPL`, more
 * `N PAX`; with children `N+M` and a place of each child that does not tell its bed.
 */
export function placementOf(params: Record<string, string>): string {
  const adults = Number(params['ADULT'] ?? '1');
  const children = Number(params['CHILD'] ?? '0');
  if (children > 0) return `${adults}+${children}${'(0-11,99)'.repeat(children)}`;
  return adults === 1 ? 'SNGL' : adults === 2 ? 'DBL' : adults === 3 ? 'TRPL' : `${adults} PAX`;
}

/**
 * An answer of `SearchTour_PRICES` to a request: each scripted hotel once, departing on the first
 * date and staying the shortest stay the request asks for, with places everywhere unless the
 * script says otherwise; ids differ per date and nights, as a supplier's would. The placement is
 * the party's (placementOf).
 */
export function pricesAnswer(
  params: Record<string, string>,
  hotels: readonly ScriptedPrice[],
): FakeSamoReply {
  const checkIn = params['CHECKIN_BEG'] ?? '';
  const nights = params['NIGHTS_FROM'] ?? '';
  return {
    json: {
      SearchTour_PRICES: {
        prices: hotels.map((hotel) => ({
          ...PRICE,
          id: `0x${hotel.hotelKey}-${checkIn}-${nights}`,
          checkIn,
          nights,
          hotelKey: hotel.hotelKey,
          hotel: hotel.hotel,
          townKey: '50',
          town: 'Antalya',
          price: String(hotel.price),
          currency: hotel.currency ?? 'USD',
          star: hotel.star ?? '****',
          hotelAvailability: 'YYYY',
          freights: { econom: { in: 'Y', out: 'Y' } },
          stopSale: '',
          stopSpog: '',
          htPlace: placementOf(params),
          ...hotel.fields,
        })),
      },
    },
  };
}

/** The ISO date `days` from today in Bishkek: searches never ask for dates that have passed. */
export const daysFromToday = (days: number): string =>
  addDays(dateIn(SEARCH_TIME_ZONE, new Date()), days);
