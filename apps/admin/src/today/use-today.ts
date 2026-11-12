import type { TodayScope } from '@amin/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getToday } from '../api/today.js';
import { todayKey } from '../deals/deals-keys.js';

/** A case can appear with no event at all: a deal stands long enough, a due date comes. */
const TODAY_REFRESH_MS = 60_000;

/** Cases asked for at first, and added by each «Показать ещё». */
export const TODAY_PAGE = 50;

/** The queue; the old rows stay on screen while another scope or more of it loads. */
export function useToday(scope: TodayScope, limit: number = TODAY_PAGE) {
  return useQuery({
    queryKey: [...todayKey(), scope, limit],
    queryFn: ({ signal }) => getToday(scope, limit, signal),
    placeholderData: keepPreviousData,
    refetchInterval: TODAY_REFRESH_MS,
  });
}
