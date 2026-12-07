import type { LeadHolderFilter, LeadCreate, LeadStatus, LeadUpdate } from '@amin/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createLead, getLead, listLeads, updateLead } from '../api/leads.js';
import { customerCardKey, dealCardKey } from '../deals/deals-keys.js';

/**
 * Cache keys of the «Заявки» section: the lists (by status) and the card of one lead. The live
 * updates (`lead.created`, `lead.updated`) refresh them by these keys.
 */
export const LEADS_KEY = ['leads'] as const;
export const leadListsKey = () => [...LEADS_KEY, 'list'] as const;
export const leadKey = (id: string) => [...LEADS_KEY, 'one', id] as const;

/**
 * The queue, page by page, newest first: all leads, or those of one status; `q` — those whose
 * customer or hotel holds it.
 */
/** `holder` (stage 10, part 57): the leads of the customers nobody holds, or the manager's own. */
export function useLeads(status: LeadStatus | undefined, q?: string, holder?: LeadHolderFilter) {
  return useInfiniteQuery({
    queryKey: [...leadListsKey(), status ?? 'all', q ?? '', holder ?? 'any'],
    queryFn: ({ pageParam, signal }) => listLeads(status, pageParam, signal, q, holder),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

export function useLead(id: string) {
  return useQuery({
    // An empty id reads nothing (the CRM page, stage 10, part 62).
    enabled: id !== '',
    queryKey: leadKey(id),
    queryFn: ({ signal }) => getLead(id, signal),
  });
}

/** A change answers with the card: it is kept as is, and the lists load again. */
export function useUpdateLead(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: LeadUpdate) => updateLead(id, change),
    onSuccess: (lead) => {
      client.setQueryData(leadKey(id), lead);
      void client.invalidateQueries({ queryKey: leadListsKey() });
    },
  });
}

/** A lead by hand: the lists, the deal and the customer read again. */
export function useCreateLead(customerId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: LeadCreate) => createLead(body),
    onSuccess: (made) => {
      void client.invalidateQueries({ queryKey: leadListsKey() });
      void client.invalidateQueries({ queryKey: dealCardKey(made.dealId) });
      if (customerId !== undefined) {
        void client.invalidateQueries({ queryKey: customerCardKey(customerId) });
      }
    },
  });
}
