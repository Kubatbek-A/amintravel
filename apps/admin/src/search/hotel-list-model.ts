import {
  hotelNameHas,
  hotelNameWords,
  hotelQuerySpellings,
  type PanelHotelListItem,
} from '@amin/contracts';

/*
 * The list of hotels of the search form (stage 10, part 50): every hotel of the direction comes at
 * once (`GET /api/search/hotel-list`); the words of the name narrow it here, as the API's finder
 * reads a name (`hotel-names.ts` of the contracts): each word begins a word of one of the hotel's
 * names, in any case, a Cyrillic word in its Latin spellings too.
 */

/** The hotels shown at first, and added by each «Показать ещё». */
export const HOTEL_LIST_STEP = 100;

/** A hotel of the list with the words of its names, read once a list. */
export interface IndexedHotel {
  hotel: PanelHotelListItem;
  words: string[][];
}

/** The words of the names of each hotel. */
export const indexHotels = (hotels: readonly PanelHotelListItem[]): IndexedHotel[] =>
  hotels.map((hotel) => ({ hotel, words: [hotel.name, ...hotel.aliases].map(hotelNameWords) }));

/** The hotels whose names have every word of `text`, in the order of the list; no words — all. */
export function filterHotels(hotels: readonly IndexedHotel[], text: string): PanelHotelListItem[] {
  const spellings = hotelQuerySpellings(text);
  return hotels.filter((one) => hotelNameHas(one.words, spellings)).map((one) => one.hotel);
}

/** A hotel as a line: its name, stars and resort, those known. */
export const hotelLine = (hotel: { name: string; stars: string | null; resort: string }): string =>
  [hotel.name, hotel.stars, hotel.resort].filter((part) => part !== null && part !== '').join(', ');
