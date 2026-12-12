import type {
  ExcursionDatesInput,
  ExcursionPosterInput,
  ExcursionTour,
  ExcursionTourInput,
} from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createExcursionPoster,
  createExcursionTour,
  deleteExcursionDate,
  deleteExcursionFile,
  deleteExcursionPoster,
  deleteExcursionTour,
  getExcursionTour,
  listExcursionTours,
  setExcursionDates,
  updateExcursionPoster,
  updateExcursionTour,
  uploadExcursionProgram,
  uploadPosterPhoto,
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

/**
 * A change of the posters or the files of a tour (stage 10, part 99): the tour the API answers with
 * is the one shown at once, the list refreshed.
 */
function useTourChange<T>(id: string, change: (input: T) => Promise<ExcursionTour>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (tour) => {
      client.setQueryData([...EXCURSIONS_KEY, 'tour', id], tour);
      void client.invalidateQueries({ queryKey: [...EXCURSIONS_KEY, 'list'] });
    },
  });
}

/** A poster saved: a new one (`posterId` null) or as it should be. */
export function useSaveExcursionPoster(id: string) {
  return useTourChange(
    id,
    ({ posterId, poster }: { posterId: string | null; poster: ExcursionPosterInput }) =>
      posterId === null
        ? createExcursionPoster(id, poster)
        : updateExcursionPoster(id, posterId, poster),
  );
}

export function useDeleteExcursionPoster(id: string) {
  return useTourChange(id, (posterId: string) => deleteExcursionPoster(id, posterId));
}

export function useUploadPosterPhoto(id: string) {
  return useTourChange(id, ({ posterId, file }: { posterId: string; file: File }) =>
    uploadPosterPhoto(id, posterId, file),
  );
}

export function useUploadExcursionProgram(id: string) {
  return useTourChange(id, (file: File) => uploadExcursionProgram(id, file));
}

export function useDeleteExcursionFile(id: string) {
  return useTourChange(id, (fileId: string) => deleteExcursionFile(id, fileId));
}

export function useDeleteExcursionDate() {
  const refresh = useRefreshExcursions();
  return useMutation({
    mutationFn: ({ id, day }: { id: string; day: string }) => deleteExcursionDate(id, day),
    onSuccess: refresh,
  });
}
