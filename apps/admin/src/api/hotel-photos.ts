import {
  type HotelPhoto,
  type HotelPhotoChange,
  type HotelPhotoCoverage,
  HotelPhotoCoverageSchema,
  type HotelPhotoLinksRun,
  HotelPhotoLinksRunSchema,
  type HotelPhotoListResponse,
  HotelPhotoListResponseSchema,
  type HotelPhotoReading,
  type HotelPhotoReadingRun,
  HotelPhotoReadingRunSchema,
  HotelPhotoReadingSchema,
  HotelPhotoSchema,
  type HotelRoomListResponse,
  HotelRoomListResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The photos kept of the hotels of «Отели турфирмы» (stage 10, part 61; part 72 — those of
 * Booking.com): the managers and the administrators see them with the types of rooms and change
 * what a photo shows, its caption, its place, its type of room, hide it; no one uploads one. How
 * many hotels shown in 30 days have photos, and the reading of Booking.com — the administrators.
 */

const photosPath = (hotelId: string) => `/priority-hotels/${encodeURIComponent(hotelId)}/photos`;

export function listHotelPhotos(
  hotelId: string,
  signal?: AbortSignal,
): Promise<HotelPhotoListResponse> {
  return apiRequest(photosPath(hotelId), { schema: HotelPhotoListResponseSchema, signal });
}

export function listHotelRooms(
  hotelId: string,
  signal?: AbortSignal,
): Promise<HotelRoomListResponse> {
  return apiRequest(`/priority-hotels/${encodeURIComponent(hotelId)}/rooms`, {
    schema: HotelRoomListResponseSchema,
    signal,
  });
}

export function changeHotelPhoto(
  hotelId: string,
  photoId: string,
  change: HotelPhotoChange,
): Promise<HotelPhoto> {
  return apiRequest(`${photosPath(hotelId)}/${encodeURIComponent(photoId)}`, {
    method: 'PUT',
    body: change,
    schema: HotelPhotoSchema,
  });
}

export function orderHotelPhotos(
  hotelId: string,
  ids: readonly string[],
): Promise<HotelPhotoListResponse> {
  return apiRequest(`${photosPath(hotelId)}/order`, {
    method: 'PUT',
    body: { ids },
    schema: HotelPhotoListResponseSchema,
  });
}

export function hotelPhotoCoverage(signal?: AbortSignal): Promise<HotelPhotoCoverage> {
  return apiRequest('/hotel-photos/coverage', { schema: HotelPhotoCoverageSchema, signal });
}

export function hotelPhotoReading(signal?: AbortSignal): Promise<HotelPhotoReading> {
  return apiRequest('/hotel-photos/reading', { schema: HotelPhotoReadingSchema, signal });
}

export function readHotelPhotosNow(): Promise<HotelPhotoReadingRun> {
  return apiRequest('/hotel-photos/reading/run', {
    method: 'POST',
    schema: HotelPhotoReadingRunSchema,
  });
}

/** Stage 10, part 76: «Найти ссылки Booking» — the searches of the pages of the hotels of the list. */
export function findBookingLinks(): Promise<HotelPhotoLinksRun> {
  return apiRequest('/hotel-photos/reading/links', {
    method: 'POST',
    schema: HotelPhotoLinksRunSchema,
  });
}
