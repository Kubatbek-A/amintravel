import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { crmCounts, listCrmRows } from '../api/crm.js';
import { todayKey } from '../deals/deals-keys.js';
import { type CrmAddress, countsParams, rowsParams } from './crm-address.js';

/*
 * The data of the CRM page (stage 10, part 62). The keys lie under the queue «Сегодня»: every live
 * event that reads the queue again reads the page again, at the queue's pace (`use-realtime.ts`).
 */
export const crmKey = () => [...todayKey(), 'crm'] as const;

/** A case can come with no event: a deal stands long enough, a due date comes. */
const CRM_REFRESH_MS = 60_000;

/**
 * The rows page by page; «Нужно действие» — the first `limit` of the queue, one page. The old rows
 * stay on screen while another list loads.
 */
export function useCrmRows(address: CrmAddress, limit: number) {
  const query = rowsParams(address, limit).toString();
  return useInfiniteQuery({
    queryKey: [...crmKey(), 'rows', query],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams(query);
      if (pageParam !== undefined) params.set('before', pageParam);
      return listCrmRows(params.toString(), signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: CRM_REFRESH_MS,
  });
}

/** The counts of the tabs and the stages, one request. */
export function useCrmCounts(address: CrmAddress, enabled = true) {
  const query = countsParams(address).toString();
  return useQuery({
    enabled,
    queryKey: [...crmKey(), 'counts', query],
    queryFn: ({ signal }) => crmCounts(query, signal),
    placeholderData: keepPreviousData,
    refetchInterval: CRM_REFRESH_MS,
  });
}
