import {
  AuthErrorCode,
  type ChangePasswordRequest,
  type CurrentManager,
  type LoginRequest,
} from '@amin/contracts';
import {
  MutationCache,
  QueryCache,
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { changePassword, fetchCurrentManager, login, logout } from '../api/auth.js';
import { ApiRequestError, isApiRequestError } from '../api/client.js';

/** Cache key of the signed-in manager: `null` means signed out. */
export const CURRENT_MANAGER_KEY = ['auth', 'me'] as const;

const isCurrentManagerKey = (key: readonly unknown[]): boolean =>
  key.length === CURRENT_MANAGER_KEY.length &&
  key.every((part, i) => part === CURRENT_MANAGER_KEY[i]);

export interface QueryClientOptions {
  /** Delay before a retry, in ms; by default TanStack's growing delay (1 s, 2 s). Tests pass 0. */
  retryDelay?: number;
}

/**
 * One query client for the panel. Any request answered 401 means the session is gone (expired,
 * revoked by a password change elsewhere, manager deactivated): everything cached is dropped and
 * the manager is marked signed out, which sends every page to the sign-in form. A 403
 * PASSWORD_CHANGE_REQUIRED or FORBIDDEN means the cached manager is out of date: it is fetched
 * again, and the pages follow what the server says.
 */
export function createQueryClient(options: QueryClientOptions = {}): QueryClient {
  const onError = (error: unknown) => {
    // Any 401, a failed sign-in (INVALID_CREDENTIALS) included: there is nothing cached then.
    if (error instanceof ApiRequestError && error.status === 401) void signOutLocally(client);
    // The cached manager is out of date (a required password change, a role taken away while the
    // panel was open): ask the server again, and the pages follow what it says.
    if (
      isApiRequestError(error, AuthErrorCode.passwordChangeRequired) ||
      isApiRequestError(error, 'FORBIDDEN')
    ) {
      void client.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
    }
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError,
      // The server said "signed out" (GET /auth/me answered null): nothing of the previous
      // manager may stay in the cache for whoever signs in next in this tab.
      onSuccess: (data, query) => {
        if (data === null && isCurrentManagerKey(query.queryKey)) dropPreviousManagerData(client);
        // A manager is signed in again, maybe from another tab: a later 401 keeps its return page.
        if (data != null && isCurrentManagerKey(query.queryKey)) signedOutOnPurpose.delete(client);
      },
    }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        // A 4xx will not change by asking again; a network blip or a 5xx may.
        retry: (failureCount, error) =>
          failureCount < 2 &&
          !(error instanceof ApiRequestError && error.status >= 400 && error.status < 500),
        ...(options.retryDelay === undefined ? {} : { retryDelay: options.retryDelay }),
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  });
  return client;
}

/** Drops everything cached for the previous manager except the current-manager entry itself. */
function dropPreviousManagerData(client: QueryClient): void {
  client.removeQueries({ predicate: (query) => !isCurrentManagerKey(query.queryKey) });
  // Results of actions (an issued password among them) must not outlive the session either.
  client.getMutationCache().clear();
}

/** Forgets the signed-in manager and everything cached for them, at once. */
function clearSignedInState(client: QueryClient): void {
  dropPreviousManagerData(client);
  client.setQueryData(CURRENT_MANAGER_KEY, null);
}

/**
 * A GET /auth/me already on its way may still carry the manager: it is cancelled first, so it
 * cannot sign them back in on screen after the server has ended the session.
 */
function cancelCurrentManagerCheck(client: QueryClient): Promise<void> {
  return client.cancelQueries({ queryKey: CURRENT_MANAGER_KEY });
}

/**
 * Clients whose manager signed out on purpose, until the next sign-in. The router applies a
 * navigation as a transition, while the cache tells the pages about the sign-out as an urgent
 * update: a guarded page can still render at its old address after the sign-out, and it must not
 * then give the sign-in form a page to return to. A sign-out the server forces (a 401) is not
 * marked: the manager comes back to the page they were on.
 */
const signedOutOnPurpose = new WeakSet<QueryClient>();

/** True between a confirmed sign-out and the next sign-in. */
export function wasSignedOutOnPurpose(client: QueryClient): boolean {
  return signedOutOnPurpose.has(client);
}

async function signOutLocally(client: QueryClient): Promise<void> {
  await cancelCurrentManagerCheck(client);
  clearSignedInState(client);
}

/** The signed-in manager: `undefined` while loading, `null` when signed out. */
export function useCurrentManager() {
  return useQuery<CurrentManager | null>({
    queryKey: CURRENT_MANAGER_KEY,
    queryFn: ({ signal }) => fetchCurrentManager(signal),
    staleTime: 60_000,
  });
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginRequest) => login(body),
    onSuccess: async ({ manager }) => {
      // A GET /auth/me sent before the sign-in (focus, mount) may still be on its way with
      // "signed out": it must not overwrite the manager who has just signed in.
      await client.cancelQueries({ queryKey: CURRENT_MANAGER_KEY });
      signedOutOnPurpose.delete(client);
      client.setQueryData(CURRENT_MANAGER_KEY, manager);
    },
  });
}

/**
 * Signs out on the server. Only a confirmed sign-out (or a 401: there was no session) signs out
 * here: if the request failed, the session is still valid on the server, and showing the sign-in
 * form would leave it open for the next person at this computer. The page shows the error instead.
 * The sign-in form opens without a page to return to: whoever signs in next starts at home.
 */
export function useLogout() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => logout(),
    onSuccess: async () => {
      await cancelCurrentManagerCheck(client);
      // In this order, in one go: the sign-in form must not see the manager and send them home.
      void navigate('/login', { replace: true });
      signedOutOnPurpose.add(client);
      clearSignedInState(client);
    },
  });
}

export function useChangePassword() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) => changePassword(body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
    },
  });
}
