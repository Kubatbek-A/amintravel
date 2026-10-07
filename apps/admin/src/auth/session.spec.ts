import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCurrentManager } from '../api/auth.js';
import { apiRequest, ApiRequestError, NETWORK_ERROR, UNEXPECTED_RESPONSE } from '../api/client.js';
import { type MockResponse, mockFetch } from '../test/fetch-mock.js';
import { CURRENT_MANAGER_KEY, createQueryClient } from './session.js';

const UNAUTHORIZED = {
  status: 401,
  body: { statusCode: 401, code: 'UNAUTHORIZED', message: 'Sign in required' },
};

describe('createQueryClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('treats a missing session as signed out, not as an error', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', UNAUTHORIZED);

    await expect(fetchCurrentManager()).resolves.toBeNull();
  });

  it('marks the manager signed out and drops cached data when any request answers 401', async () => {
    const api = mockFetch();
    api.on('GET', '/things', UNAUTHORIZED);
    const client = createQueryClient();
    client.setQueryData(CURRENT_MANAGER_KEY, { id: 'x' });
    client.setQueryData(['other'], 'cached');
    // A finished action whose result must not outlive the session (an issued password).
    await client
      .getMutationCache()
      .build(client, { mutationFn: () => Promise.resolve('issued password') })
      .execute(undefined);

    await client
      .fetchQuery({ queryKey: ['things'], queryFn: () => apiRequest('/things'), retry: false })
      .catch(() => undefined);

    await vi.waitFor(() => {
      expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    });
    expect(client.getQueryData(['other'])).toBeUndefined();
    expect(client.getMutationCache().getAll()).toHaveLength(0);
  });

  it('does not let a session check already on its way sign the manager back in after a 401', async () => {
    const api = mockFetch();
    let answerLateCheck: ((reply: MockResponse) => void) | undefined;
    api.on(
      'GET',
      '/auth/me',
      () =>
        new Promise<MockResponse>((resolve) => {
          answerLateCheck = resolve;
        }),
    );
    api.on('GET', '/things', UNAUTHORIZED);
    const client = createQueryClient();
    client.setQueryData(CURRENT_MANAGER_KEY, { id: 'x' });
    // A check that left while the manager was still signed in, answered only later.
    const lateCheck = client
      .fetchQuery({
        queryKey: CURRENT_MANAGER_KEY,
        queryFn: ({ signal }) => fetchCurrentManager(signal),
      })
      .catch(() => undefined);
    await vi.waitFor(() => {
      expect(answerLateCheck).toBeDefined();
    });

    await client
      .fetchQuery({ queryKey: ['things'], queryFn: () => apiRequest('/things'), retry: false })
      .catch(() => undefined);
    await vi.waitFor(() => {
      expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    });
    answerLateCheck?.({ status: 200, body: { id: 'x' } });
    await lateCheck;

    expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
  });

  it('drops cached data when the server reports no session', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', UNAUTHORIZED);
    const client = createQueryClient();
    client.setQueryData(['other'], 'cached');

    await client.fetchQuery({
      queryKey: CURRENT_MANAGER_KEY,
      queryFn: () => fetchCurrentManager(),
    });

    expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    expect(client.getQueryData(['other'])).toBeUndefined();
  });

  it('drops the results of actions when the server reports no session', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', UNAUTHORIZED);
    const client = createQueryClient();
    // A finished action whose result must not outlive the session (an issued password).
    await client
      .getMutationCache()
      .build(client, { mutationFn: () => Promise.resolve('issued password') })
      .execute(undefined);

    await client.fetchQuery({
      queryKey: CURRENT_MANAGER_KEY,
      queryFn: () => fetchCurrentManager(),
    });

    expect(client.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    expect(client.getMutationCache().getAll()).toHaveLength(0);
  });

  it.each([
    ['needs a password change first', 'PASSWORD_CHANGE_REQUIRED'],
    ['needs another role', 'FORBIDDEN'],
  ])('marks the signed-in manager out of date when a request %s', async (_case, code) => {
    const api = mockFetch();
    api.on('GET', '/things', {
      status: 403,
      body: { statusCode: 403, code, message: 'Refused' },
    });
    const client = createQueryClient();
    client.setQueryData(CURRENT_MANAGER_KEY, { id: 'x', mustChangePassword: false });

    await client
      .fetchQuery({ queryKey: ['things'], queryFn: () => apiRequest('/things'), retry: false })
      .catch(() => undefined);

    // Invalidated: the page that shows the manager (an active query) fetches it again at once.
    await vi.waitFor(() => {
      expect(client.getQueryState(CURRENT_MANAGER_KEY)?.isInvalidated).toBe(true);
    });
  });

  it('retries a failed request at most twice, and never one the API refused (4xx)', () => {
    const client = createQueryClient();
    const retry = client.getDefaultOptions().queries?.retry as (n: number, e: unknown) => boolean;

    expect(retry(0, new ApiRequestError(403, 'FORBIDDEN', 'Forbidden'))).toBe(false);
    expect(retry(0, new ApiRequestError(502, UNEXPECTED_RESPONSE, 'HTTP 502'))).toBe(true);
    expect(retry(1, new ApiRequestError(0, NETWORK_ERROR, 'Network error'))).toBe(true);
    expect(retry(2, new ApiRequestError(0, NETWORK_ERROR, 'Network error'))).toBe(false);
  });
});
