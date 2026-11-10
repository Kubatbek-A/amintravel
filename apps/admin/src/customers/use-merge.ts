import type { CustomerMergeRequest } from '@amin/contracts';
import { useDebouncedValue } from '@mantine/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMergeCandidates, getMergePreview, mergeCustomer } from '../api/customers.js';
import {
  customerCardKey,
  dealCardsKey,
  dealCountsKey,
  dealListsKey,
  todayKey,
} from '../deals/deals-keys.js';

/** How long the input settles before the search is asked. */
const SEARCH_DEBOUNCE_MS = 300;
/** The shortest search the API takes. */
const SEARCH_MIN = 2;

/** Under the card, so the live updates of the customer read them again. */
const mergeCandidatesKey = (id: string, q: string) =>
  [...customerCardKey(id), 'merge-candidates', q] as const;
const mergePreviewKey = (id: string, otherId: string) =>
  [...customerCardKey(id), 'merge-preview', otherId] as const;

export function useMergeCandidates(id: string, typed: string) {
  const [q] = useDebouncedValue(typed.trim(), SEARCH_DEBOUNCE_MS);
  return useQuery({
    queryKey: mergeCandidatesKey(id, q),
    queryFn: ({ signal }) => getMergeCandidates(id, q, signal),
    enabled: q.length >= SEARCH_MIN,
  });
}

export function useMergePreview(id: string, otherId: string | undefined) {
  return useQuery({
    queryKey: mergePreviewKey(id, otherId ?? ''),
    queryFn: ({ signal }) => getMergePreview(id, otherId ?? '', signal),
    enabled: otherId !== undefined,
  });
}

export function useMergeCustomers(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CustomerMergeRequest) => mergeCustomer(id, body),
    onSuccess: () => {
      for (const queryKey of [
        customerCardKey(id),
        dealListsKey(),
        dealCountsKey(),
        dealCardsKey(),
        todayKey(),
      ]) {
        void client.invalidateQueries({ queryKey });
      }
    },
  });
}
