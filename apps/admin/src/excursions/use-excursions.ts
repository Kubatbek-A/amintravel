import type { ExcursionDatesInput, ExcursionTourInput } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createExcursionTour,
  deleteExcursionDate,
  deleteExcursionTour,
  getExcursionTour,
  listExcursionTours,
  setExcursionDates,
  updateExcursionTour,
} from '../api/excursions.js';

/** Cache keys of the excursion tours: a change of a tour refreshes everything under it. */
export const EXCURSIONS_KEY = ['excursion-tours'] as const;

export function useExcursionTours() {
  return useQuery({
    queryKey: [...EXCURSIONS_KEY, 'list'],
    queryFn: ({ signal }) => listExcursionTours(signal),
  });
}

/** A tour with every text and date of it; nothing asked while `id` is null. */
export function useExcursionTour(id: string | null) {
  return useQuery({
    queryKey: [...EXCURSIONS_KEY, 'tour', id],
    queryFn: ({ signal }) => getExcursionTour(id!, signal),
    enabled: id !== null,
  });
}

function useRefreshExcursions() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: EXCURSIONS_KEY });
}

/** A new tour (`id` null) or a tour as it should be. */
export interface ExcursionTourSave {
  id: string | null;
  tour: ExcursionTourInput;
}

export function useSaveExcursionTour() {
  const refresh = useRefreshExcursions();
  return useMutation({
    mutationFn: (save: ExcursionTourSave) =>
      save.id === null ? createExcursionTour(save.tour) : updateExcursionTour(save.id, save.tour),
    onSuccess: refresh,
  });
}

export function useDeleteExcursionTour() {
  const refresh = useRefreshExcursions();
  return useMutation({ mutationFn: (id: string) => deleteExcursionTour(id), onSuccess: refresh });
}

export function useSetExcursionDates() {
  const refresh = useRefreshExcursions();
  return useMutation({
    mutationFn: ({ id, dates }: { id: string; dates: ExcursionDatesInput }) =>
      setExcursionDates(id, dates),
    onSuccess: refresh,
  });
}

export function useDeleteExcursionDate() {
  const refresh = useRefreshExcursions();
  return useMutation({
    mutationFn: ({ id, day }: { id: string; day: string }) => deleteExcursionDate(id, day),
    onSuccess: refresh,
  });
}
