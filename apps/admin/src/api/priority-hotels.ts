import {
  type PriorityHotel,
  type PriorityHotelInput,
  type PriorityHotelListResponse,
  PriorityHotelListResponseSchema,
  type PriorityHotelMark,
  type PriorityHotelReadingState,
  PriorityHotelSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The agency's list of hotels of the «AI» section (stage 10, part 1; the API is in the same part):
 * administrators only. The list comes a page at a time by country, resort and name.
 */

/** Which rows the list shows: words (trimmed; empty — any), a country, a mark, a state (null — any). */
export interface PriorityHotelFilter {
  q: string;
  country: string | null;
  mark: PriorityHotelMark | null;
  active: boolean | null;
  /** The state of the reading of Booking.com (stage 10, part 82); null — any. */
  reading?: PriorityHotelReadingState | null;
}

const hotelPath = (id: string) => `/priority-hotels/${encodeURIComponent(id)}`;

/** A page of the rows from `offset` (the previous page's `nextOffset`). */
export function listPriorityHotels(
  filter: PriorityHotelFilter,
  offset: number | undefined,
  signal?: AbortSignal,
): Promise<PriorityHotelListResponse> {
  const query = new URLSearchParams();
  if (filter.q !== '') query.set('q', filter.q);
  if (filter.country !== null) query.set('country', filter.country);
  if (filter.mark !== null) query.set('mark', filter.mark);
  if (filter.active !== null) query.set('active', String(filter.active));
  if (filter.reading != null) query.set('reading', filter.reading);
  if (offset !== undefined) query.set('offset', String(offset));
  const text = query.toString();
  return apiRequest(`/priority-hotels${text === '' ? '' : `?${text}`}`, {
    schema: PriorityHotelListResponseSchema,
    signal,
  });
}

export function createPriorityHotel(hotel: PriorityHotelInput): Promise<PriorityHotel> {
  return apiRequest('/priority-hotels', {
    method: 'POST',
    body: hotel,
    schema: PriorityHotelSchema,
  });
}

export function updatePriorityHotel(id: string, hotel: PriorityHotelInput): Promise<PriorityHotel> {
  return apiRequest(hotelPath(id), { method: 'PUT', body: hotel, schema: PriorityHotelSchema });
}

export function deletePriorityHotel(id: string): Promise<void> {
  return apiRequest(hotelPath(id), { method: 'DELETE' });
}

/** A row as the API takes it back. */
export function inputOf(hotel: PriorityHotel): PriorityHotelInput {
  return {
    country: hotel.country,
    resort: hotel.resort,
    name: hotel.name,
    kind: hotel.kind,
    aliases: hotel.aliases,
    segment: hotel.segment,
    first: hotel.first,
    last: hotel.last,
    adultsOnlyFrom: hotel.adultsOnlyFrom,
    beachLine: hotel.beachLine,
    note: hotel.note,
    active: hotel.active,
  };
}
