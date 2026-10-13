import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type DeadLetterJobsFilter,
  deleteJob,
  getErrorLogSummary,
  listAiFailures,
  listDeadLetterJobs,
  listDeliveryFailures,
  listSupplierErrors,
  redriveJob,
  type SupplierErrorsFilter,
} from '../api/error-log.js';

/** Cache key of everything in the «Ошибки» section: an action refreshes all of it. */
export const ERROR_LOG_KEY = ['errors'] as const;

export function useErrorLogSummary() {
  return useQuery({
    queryKey: [...ERROR_LOG_KEY, 'summary'],
    queryFn: ({ signal }) => getErrorLogSummary(signal),
  });
}

/** The failed requests of the filter, page by page, newest first. */
export function useSupplierErrors(filter: SupplierErrorsFilter) {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'suppliers', filter],
    queryFn: ({ pageParam, signal }) => listSupplierErrors(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The jobs that failed for good, of the filter, page by page, newest first. */
export function useDeadLetterJobs(filter: DeadLetterJobsFilter) {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'jobs', filter],
    queryFn: ({ pageParam, signal }) => listDeadLetterJobs(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The messages that did not go out, page by page, newest first. */
export function useDeliveryFailures() {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'deliveries'],
    queryFn: ({ pageParam, signal }) => listDeliveryFailures(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The failed passes of the AI and the errors of its tools, page by page, newest first. */
export function useAiFailures() {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'ai'],
    queryFn: ({ pageParam, signal }) => listAiFailures(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** After an action the server decides what is left: the lists and counts load again. */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ERROR_LOG_KEY });
  };
}

export function useRedriveJob() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => redriveJob(id), onSuccess: refresh });
}

export function useDeleteJob() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => deleteJob(id), onSuccess: refresh });
}
