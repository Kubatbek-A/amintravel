import type { FakeSamoReply, FakeSamoServer } from './fake-samo-server.js';

/** The size of a synthetic SAMO catalog. */
export interface SyntheticCatalogShape {
  departures: number;
  /** Every departure city sells the same countries: their resorts and hotels repeat per city. */
  countries: number;
  resortsPerCountry: number;
  hotelsPerCountry: number;
  meals: number;
  /** A hotel's name; change it between syncs to change the catalog. */
  hotelName?: (countryId: string, index: number) => string;
}

/** Departure city ids `1`…, country ids `100`…, resorts `<country>0<n>`, hotels `<country>9<n>`. */
export const departureIdOf = (index: number) => String(index + 1);
export const countryIdOf = (index: number) => String(100 + index);
export const resortIdOf = (countryId: string, index: number) => `${countryId}0${index}`;
export const hotelIdOf = (countryId: string, index: number) => `${countryId}9${index}`;

/**
 * Answers the directory methods of `fake` with a catalog of the given size, built per request
 * from its `TOWNFROMINC` and `STATEINC` in the JSON form the fixtures use (all values strings).
 * Large shapes are built on the fly, never stored. Returns the replies, so a test can wrap one.
 */
export function serveSyntheticCatalog(
  fake: FakeSamoServer,
  shape: SyntheticCatalogShape,
): Record<string, (params: Record<string, string>) => FakeSamoReply> {
  const hotelName = shape.hotelName ?? ((countryId, index) => `Hotel ${countryId}-${index}`);
  const replies: Record<string, (params: Record<string, string>) => FakeSamoReply> = {
    SearchTour_TOWNFROMS: () => ({
      json: {
        SearchTour_TOWNFROMS: Array.from({ length: shape.departures }, (_, index) => ({
          id: departureIdOf(index),
          name: `City ${index + 1}`,
          nameAlt: `Город ${index + 1}`,
        })),
      },
    }),
    SearchTour_STATES: () => ({
      json: {
        SearchTour_STATES: Array.from({ length: shape.countries }, (_, index) => ({
          id: countryIdOf(index),
          name: `Страна ${index + 1}`,
        })),
      },
    }),
    SearchTour_TOWNS: (params) => {
      const countryId = params['STATEINC'] ?? '';
      return {
        json: {
          SearchTour_TOWNS: Array.from({ length: shape.resortsPerCountry }, (_, index) => ({
            id: resortIdOf(countryId, index),
            name: `Resort ${countryId}-${index}`,
            nameAlt: `Курорт ${countryId}-${index}`,
            region: '',
            regionAlt: '',
            regionKey: '',
            districts: [],
          })),
        },
      };
    },
    SearchTour_MEALS: () => ({
      json: {
        SearchTour_MEALS: Array.from({ length: shape.meals }, (_, index) => ({
          id: String(index + 1),
          name: `M${index + 1}`,
          nameAlt: `M${index + 1}`,
          selected: '',
        })),
      },
    }),
    SearchTour_HOTELS: (params) => {
      const countryId = params['STATEINC'] ?? '';
      return {
        json: {
          SearchTour_HOTELS: Array.from({ length: shape.hotelsPerCountry }, (_, index) => ({
            id: hotelIdOf(countryId, index),
            name: hotelName(countryId, index),
            nameAlt: hotelName(countryId, index),
            townKey: resortIdOf(countryId, index % shape.resortsPerCountry),
            star: '****',
            starAlt: '****',
            starKey: '4',
            starGroupList: '4',
            typeList: '1,2,3',
            selected: '',
            www: '',
            latitude: (36 + (index % 1000) / 1000).toFixed(6),
            longitude: (30 + (index % 1000) / 1000).toFixed(6),
          })),
        },
      };
    },
  };
  for (const [action, reply] of Object.entries(replies)) fake.reply(action, reply);
  return replies;
}
