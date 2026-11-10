import type { DealLose, DealNoteCreate, DealReopen, DealUpdate } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addDealNote,
  deleteDealNote,
  getDeal,
  loseDeal,
  reopenDeal,
  updateDeal,
} from '../api/deals.js';
import { dealCardKey } from './deals-keys.js';

export function useDeal(id: string) {
  return useQuery({
    queryKey: dealCardKey(id),
    queryFn: ({ signal }) => getDeal(id, signal),
  });
}

/*
 * A change answers with the card: it is kept as is. The lists are never read again from here —
 * that would cancel a page of «Показать ещё»; `deal.updated` reaches them through `use-realtime.ts`.
 */

export function useUpdateDeal(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: DealUpdate) => updateDeal(id, change),
    onSuccess: (card) => client.setQueryData(dealCardKey(id), card),
  });
}

export function useLoseDeal(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DealLose) => loseDeal(id, body),
    onSuccess: (card) => client.setQueryData(dealCardKey(id), card),
  });
}

/** Back to work; the date payment is due goes in a second request (`reopen` takes only a stage). */
export function useReopenDeal(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      stage,
      paymentDueOn,
    }: {
      stage: DealReopen['stage'];
      paymentDueOn?: string | undefined;
    }) => {
      const card = await reopenDeal(id, { stage });
      return paymentDueOn === undefined ? card : updateDeal(id, { paymentDueOn });
    },
    onSuccess: (card) => client.setQueryData(dealCardKey(id), card),
  });
}

export function useAddDealNote(dealId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DealNoteCreate) => addDealNote(dealId, body),
    onSuccess: () => client.invalidateQueries({ queryKey: dealCardKey(dealId) }),
  });
}

export function useDeleteDealNote(dealId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) => deleteDealNote(noteId),
    onSuccess: () => client.invalidateQueries({ queryKey: dealCardKey(dealId) }),
  });
}
