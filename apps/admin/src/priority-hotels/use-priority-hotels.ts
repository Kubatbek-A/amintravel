import type { PriorityHotelInput } from '@amin/contracts';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import {
  createPriorityHotel,
  deletePriorityHotel,
  listPriorityHotels,
  type PriorityHotelFilter,
  updatePriorityHotel,
} from '../api/priority-hotels.js';

/** Cache keys of the agency's hotels: a change of a row refreshes everything under it. */
export const PRIORITY_HOTELS_KEY = ['priority-hotels'] as const;

/** The rows page by page for `filter`; the previous list stays on screen while the next arrives. */
export function usePriorityHotels(filter: PriorityHotelFilter) {
  return useInfiniteQuery({
    queryKey: [...PRIORITY_HOTELS_KEY, 'list', filter],
    queryFn: ({ pageParam, signal }) => listPriorityHotels(filter, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    placeholderData: keepPreviousData,
  });
}

function useRefreshPriorityHotels() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: PRIORITY_HOTELS_KEY });
}

/** A new row (`id` null) or a row as it should be. */
export interface PriorityHotelSave {
  id: string | null;
  hotel: PriorityHotelInput;
}

export function useSavePriorityHotel() {
  const refresh = useRefreshPriorityHotels();
  return useMutation({
    mutationFn: (save: PriorityHotelSave) =>
      save.id === null ? createPriorityHotel(save.hotel) : updatePriorityHotel(save.id, save.hotel),
    onSuccess: refresh,
  });
}

export function useDeletePriorityHotel() {
  const refresh = useRefreshPriorityHotels();
  return useMutation({ mutationFn: (id: string) => deletePriorityHotel(id), onSuccess: refresh });
}
