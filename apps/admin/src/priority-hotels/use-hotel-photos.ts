import type { HotelPhotoChange, HotelPhotoUpload } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  changeHotelPhoto,
  deleteHotelPhoto,
  listHotelPhotos,
  orderHotelPhotos,
  uploadHotelPhoto,
} from '../api/hotel-photos.js';

/** Cache keys of the photos of a hotel of the list (stage 10, part 61). */
const photosKey = (hotelId: string) => ['priority-hotels', 'photos', hotelId] as const;

export function useHotelPhotos(hotelId: string) {
  return useQuery({
    queryKey: photosKey(hotelId),
    queryFn: ({ signal }) => listHotelPhotos(hotelId, signal),
  });
}

function useRefresh(hotelId: string) {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: photosKey(hotelId) });
}

export function useUploadHotelPhoto(hotelId: string) {
  const refresh = useRefresh(hotelId);
  return useMutation({
    mutationFn: (photo: HotelPhotoUpload) => uploadHotelPhoto(hotelId, photo),
    onSettled: refresh,
  });
}

export function useChangeHotelPhoto(hotelId: string) {
  const refresh = useRefresh(hotelId);
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: HotelPhotoChange }) =>
      changeHotelPhoto(hotelId, id, change),
    onSuccess: refresh,
  });
}

export function useOrderHotelPhotos(hotelId: string) {
  const refresh = useRefresh(hotelId);
  return useMutation({
    mutationFn: (ids: readonly string[]) => orderHotelPhotos(hotelId, ids),
    onSettled: refresh,
  });
}

export function useDeleteHotelPhoto(hotelId: string) {
  const refresh = useRefresh(hotelId);
  return useMutation({
    mutationFn: (id: string) => deleteHotelPhoto(hotelId, id),
    onSuccess: refresh,
  });
}
