import type { HotelPhotoChange } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  changeHotelPhoto,
  findBookingLinks,
  hotelPhotoReading,
  listHotelPhotos,
  listHotelRooms,
  orderHotelPhotos,
  readHotelPhotosNow,
} from '../api/hotel-photos.js';

/** Cache keys of the photos of a hotel of the list and of its types of rooms (stage 10, part 72). */
const photosKey = (hotelId: string) => ['priority-hotels', 'photos', hotelId] as const;
const roomsKey = (hotelId: string) => ['priority-hotels', 'rooms', hotelId] as const;
const READING_KEY = ['priority-hotels', 'reading'] as const;
/** The reading is asked again this often while its job waits or runs. */
const READING_POLL_MS = 30_000;

export function useHotelPhotos(hotelId: string) {
  return useQuery({
    queryKey: photosKey(hotelId),
    queryFn: ({ signal }) => listHotelPhotos(hotelId, signal),
  });
}

export function useHotelRooms(hotelId: string) {
  return useQuery({
    queryKey: roomsKey(hotelId),
    queryFn: ({ signal }) => listHotelRooms(hotelId, signal),
  });
}

function useRefresh(hotelId: string) {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: photosKey(hotelId) });
}

export function useChangeHotelPhoto(hotelId: string) {
  const refresh = useRefresh(hotelId);
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: HotelPhotoChange }) =>
      changeHotelPhoto(hotelId, id, change),
    onSettled: refresh,
  });
}

export function useOrderHotelPhotos(hotelId: string) {
  const refresh = useRefresh(hotelId);
  return useMutation({
    mutationFn: (ids: readonly string[]) => orderHotelPhotos(hotelId, ids),
    onSettled: refresh,
  });
}

/** The reading of Booking.com (administrators): asked again while its job waits or runs. */
export function useHotelPhotoReading() {
  return useQuery({
    queryKey: READING_KEY,
    queryFn: ({ signal }) => hotelPhotoReading(signal),
    refetchInterval: (query) => (query.state.data?.job == null ? false : READING_POLL_MS),
  });
}

export function useReadHotelPhotosNow() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => readHotelPhotosNow(),
    onSettled: () => void client.invalidateQueries({ queryKey: READING_KEY }),
  });
}

/** Stage 10, part 76: the searches of the pages at Booking.com of the hotels of the list. */
export function useFindBookingLinks() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => findBookingLinks(),
    onSettled: () => void client.invalidateQueries({ queryKey: READING_KEY }),
  });
}
