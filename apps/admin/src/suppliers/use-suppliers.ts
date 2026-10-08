import type { UpdateSupplierRequest } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listSuppliers, syncSupplier, updateSupplier } from '../api/suppliers.js';

/** Cache key of the supplier list. */
export const SUPPLIERS_KEY = ['suppliers'] as const;

/** While a sync is in the queue, the list is asked for again this often, to show how it goes. */
export const SUPPLIERS_POLL_MS = 10_000;

export function useSuppliers() {
  return useQuery({
    queryKey: SUPPLIERS_KEY,
    queryFn: ({ signal }) => listSuppliers(signal),
    refetchInterval: (query) =>
      query.state.data?.suppliers.some((supplier) => supplier.catalog.job !== null)
        ? SUPPLIERS_POLL_MS
        : false,
  });
}

/** A change refreshes the list in the background: the server decides what is stored. */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: SUPPLIERS_KEY });
  };
}

export function useUpdateSupplier() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateSupplierRequest }) =>
      updateSupplier(id, body),
    onSuccess: refresh,
  });
}

export function useSyncSupplier() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => syncSupplier(id),
    onSuccess: refresh,
  });
}
