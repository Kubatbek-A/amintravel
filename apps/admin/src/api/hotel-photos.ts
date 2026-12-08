import {
  type HotelPhoto,
  type HotelPhotoChange,
  type HotelPhotoCoverage,
  HotelPhotoCoverageSchema,
  type HotelPhotoListResponse,
  HotelPhotoListResponseSchema,
  HotelPhotoSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The photos kept of the hotels of «Отели турфирмы» (stage 10, part 61): the managers and the
 * administrators caption, order and delete them — no one uploads (part 65); how many hotels shown
 * in 30 days have photos — the administrators.
 */

const photosPath = (hotelId: string) => `/priority-hotels/${encodeURIComponent(hotelId)}/photos`;

export function listHotelPhotos(
  hotelId: string,
  signal?: AbortSignal,
): Promise<HotelPhotoListResponse> {
  return apiRequest(photosPath(hotelId), { schema: HotelPhotoListResponseSchema, signal });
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

export function deleteHotelPhoto(hotelId: string, photoId: string): Promise<void> {
  return apiRequest(`${photosPath(hotelId)}/${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
  });
}

export function hotelPhotoCoverage(signal?: AbortSignal): Promise<HotelPhotoCoverage> {
  return apiRequest('/hotel-photos/coverage', { schema: HotelPhotoCoverageSchema, signal });
}
