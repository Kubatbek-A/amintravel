import type { CustomerCreateInput, CustomerUpdate, DealNoteCreate } from '@amin/contracts';
import { useDebouncedValue } from '@mantine/hooks';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addCustomerNote,
  createCustomer,
  type CustomerFilters,
  getCustomer,
  listCustomers,
  suggestTags,
  updateCustomer,
} from '../api/customers.js';
import { deleteDealNote } from '../api/deals.js';
import { crmTagsKey, customerCardKey, customerListsKey } from '../deals/deals-keys.js';

export function useCustomer(id: string) {
  return useQuery({
    queryKey: customerCardKey(id),
    queryFn: ({ signal }) => getCustomer(id, signal),
  });
}

/** A change answers with the card: it is kept as is. */
export function useUpdateCustomer(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: CustomerUpdate) => updateCustomer(id, change),
    onSuccess: (card) => client.setQueryData(customerCardKey(id), card),
  });
}

export function useAddCustomerNote(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DealNoteCreate) => addCustomerNote(id, body),
    onSuccess: () => client.invalidateQueries({ queryKey: customerCardKey(id) }),
  });
}

export function useDeleteCustomerNote(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) => deleteDealNote(noteId),
    onSuccess: () => client.invalidateQueries({ queryKey: customerCardKey(id) }),
  });
}

/** How long the input settles before the suggestions are asked for. */
const TAGS_DEBOUNCE_MS = 200;

/** The tags to suggest: only while something is typed. */
export function useCrmTags(typed: string) {
  const [prefix] = useDebouncedValue(typed.trim().toLowerCase(), TAGS_DEBOUNCE_MS);
  return useQuery({
    queryKey: crmTagsKey(prefix),
    queryFn: ({ signal }) => suggestTags(prefix, signal),
    enabled: prefix !== '',
    staleTime: 30_000,
  });
}

/** The list of the «Клиенты» section, page by page. */
export function useCustomers(filters: CustomerFilters) {
  return useInfiniteQuery({
    queryKey: [...customerListsKey(), filters],
    queryFn: ({ pageParam, signal }) => listCustomers(filters, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** A customer by hand; the list loads again when one was added. */
export function useCreateCustomer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CustomerCreateInput) => createCustomer(body),
    onSuccess: (response) => {
      if (response.created) void client.invalidateQueries({ queryKey: customerListsKey() });
    },
  });
}
