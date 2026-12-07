import { useQuery } from '@tanstack/react-query';
import { getUnheldCustomers } from '../api/customers.js';
import { UNHELD_KEY } from './responsible.js';

/** How often the list and the count of the menu are read again. */
const UNHELD_REFRESH_MS = 60_000;

/**
 * «Без ответственного» (stage 10, part 57): the customers nobody holds who wait for a manager — the
 * count of the menu and the alert of the CRM page. Their list is a tab of that page (part 62).
 */
export function useUnheldCustomers(enabled = true) {
  return useQuery({
    enabled,
    queryKey: UNHELD_KEY,
    queryFn: ({ signal }) => getUnheldCustomers(signal),
    refetchInterval: UNHELD_REFRESH_MS,
  });
}
