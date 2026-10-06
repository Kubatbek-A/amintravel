import type { CreateManagerRequest, UpdateManagerRequest } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createManager,
  listManagers,
  resetManagerPassword,
  updateManager,
} from '../api/managers.js';

/** Cache key of the account list. */
export const MANAGERS_KEY = ['managers'] as const;

export function useManagers() {
  return useQuery({
    queryKey: MANAGERS_KEY,
    queryFn: ({ signal }) => listManagers(signal),
    select: (response) => response.managers,
  });
}

/**
 * Every change refreshes the list: the server decides the order and what the change did. In the
 * background: a dialog must not wait for it (a hanging refresh would keep an issued password off
 * the screen).
 */
function useRefreshList() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: MANAGERS_KEY });
  };
}

export function useCreateManager() {
  const refresh = useRefreshList();
  return useMutation({
    mutationFn: (body: CreateManagerRequest) => createManager(body),
    onSuccess: refresh,
    // The issued password is in the result: gone from the cache once the dialog lets go of it.
    gcTime: 0,
  });
}

export function useUpdateManager() {
  const refresh = useRefreshList();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateManagerRequest }) =>
      updateManager(id, body),
    onSuccess: refresh,
  });
}

export function useResetManagerPassword() {
  const refresh = useRefreshList();
  return useMutation({
    mutationFn: (id: string) => resetManagerPassword(id),
    onSuccess: refresh,
    gcTime: 0,
  });
}
