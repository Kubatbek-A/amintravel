import type { TodayScope } from '@amin/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getToday } from '../api/today.js';
import { todayKey } from '../deals/deals-keys.js';

/** A case can appear with no event at all: a deal stands long enough, a due date comes. */
const TODAY_REFRESH_MS = 60_000;

/** The queue; the old rows stay on screen while another scope loads. */
export function useToday(scope: TodayScope) {
  return useQuery({
    queryKey: [...todayKey(), scope],
    queryFn: ({ signal }) => getToday(scope, signal),
    placeholderData: keepPreviousData,
    refetchInterval: TODAY_REFRESH_MS,
  });
}
