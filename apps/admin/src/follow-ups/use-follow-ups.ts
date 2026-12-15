import type {
  FollowUpBulkInput,
  FollowUpCreateInput,
  FollowUpManagerOutcome,
  FollowUpScope,
  FollowUpUpdateInput,
} from '@amin/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  bulkFollowUps,
  createFollowUp,
  customerFollowUps,
  deleteFollowUp,
  followUpCounts,
  listFollowUps,
  markFollowUpDone,
  updateFollowUp,
} from '../api/follow-ups.js';
import { followUpsKey, todayKey } from '../deals/deals-keys.js';

/** The count of the menu is read again this often too: today becomes tomorrow by itself. */
const COUNTS_REFRESH_MS = 5 * 60_000;

/** The calendar under its filters; `query` — the parameters of `GET /follow-ups`. */
export function useFollowUps(query: string) {
  return useQuery({
    queryKey: [...followUpsKey(), 'list', query],
    queryFn: ({ signal }) => listFollowUps(query, signal),
    placeholderData: keepPreviousData,
  });
}

/** «Сегодня + просрочено» of the menu (stage 10, part 107). */
export function useFollowUpCounts(scope: FollowUpScope, enabled = true) {
  return useQuery({
    queryKey: [...followUpsKey(), 'counts', scope],
    queryFn: ({ signal }) => followUpCounts(scope, signal),
    enabled,
    refetchInterval: COUNTS_REFRESH_MS,
  });
}

/** The block «Отметки» of the card of a customer: the open ones, the done ones, the history. */
export function useCustomerFollowUps(customerId: string) {
  return useQuery({
    queryKey: [...followUpsKey(), 'customer', customerId],
    queryFn: ({ signal }) => customerFollowUps(customerId, signal),
  });
}

/**
 * What a manager does with the follow-ups: each reads the calendar, the card and the queue «Нужно
 * действие» again after it (the live updates bring the others' changes).
 */
export function useFollowUpActions() {
  const client = useQueryClient();
  const after = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: followUpsKey() }),
      client.invalidateQueries({ queryKey: todayKey() }),
    ]);
  };
  const create = useMutation({
    mutationFn: (body: FollowUpCreateInput) => createFollowUp(body),
    onSuccess: after,
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: FollowUpUpdateInput }) =>
      updateFollowUp(id, body),
    onSuccess: after,
  });
  const done = useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: FollowUpManagerOutcome }) =>
      markFollowUpDone(id, { outcome }),
    onSuccess: after,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteFollowUp(id),
    onSuccess: after,
  });
  const bulk = useMutation({
    mutationFn: (body: FollowUpBulkInput) => bulkFollowUps(body),
    onSuccess: after,
  });
  return { create, update, done, remove, bulk };
}
