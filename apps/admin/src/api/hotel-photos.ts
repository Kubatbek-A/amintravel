import { type HotelPhotoCoverage, HotelPhotoCoverageSchema } from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The agency's own photos of the hotels of «Отели турфирмы» (stage 10, part 61; the API is in the
 * same part): the managers and the administrators; how many hotels shown in 30 days have photos —
 * the administrators.
 */

export function hotelPhotoCoverage(signal?: AbortSignal): Promise<HotelPhotoCoverage> {
  return apiRequest('/hotel-photos/coverage', { schema: HotelPhotoCoverageSchema, signal });
}
