import { CurrentManagerSchema } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { apiRequest, ApiRequestError, NETWORK_ERROR, UNEXPECTED_RESPONSE } from './client.js';

const MANAGER = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  username: 'ana',
  name: 'Ana',
  role: 'admin',
  mustChangePassword: false,
} as const;

async function rejection(promise: Promise<unknown>): Promise<ApiRequestError> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ApiRequestError);
  return error as ApiRequestError;
}

describe('apiRequest', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the checked body of a successful response', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, extra: 1 } });

    await expect(apiRequest('/auth/me', { schema: CurrentManagerSchema })).resolves.toEqual(
      MANAGER,
    );
  });

  it('sends the session cookie of this site and a JSON body', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/login', { status: 200, body: { manager: MANAGER } });

    await apiRequest('/auth/login', { method: 'POST', body: { username: 'ana', password: 'x' } });

    const [call] = api.calls();
    expect(call?.route).toBe('POST /api/auth/login');
    expect(call?.body).toEqual({ username: 'ana', password: 'x' });
    expect(call?.init.credentials).toBe('same-origin');
    expect(call?.init.headers).toEqual({ 'content-type': 'application/json' });
  });

  it('resolves to undefined for a response without a body (204)', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/logout', { status: 204 });

    await expect(apiRequest('/auth/logout', { method: 'POST' })).resolves.toBeUndefined();
  });

  it('turns an error in the API shape into ApiRequestError with its code and message', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/login', {
      status: 401,
      body: {
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid username or password',
      },
    });

    const error = await rejection(apiRequest('/auth/login', { method: 'POST', body: {} }));

    expect(error).toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid username or password',
    });
  });

  it('reads Retry-After of a 429', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/login', {
      status: 429,
      body: { statusCode: 429, code: 'TOO_MANY_ATTEMPTS', message: 'Too many' },
      headers: { 'retry-after': '900' },
    });

    const error = await rejection(apiRequest('/auth/login', { method: 'POST', body: {} }));

    expect(error).toMatchObject({ code: 'TOO_MANY_ATTEMPTS', retryAfterSeconds: 900 });
  });

  it('survives an error page that is not in the API shape (a proxy answering 502)', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 502, text: '<html><body>Bad Gateway</body></html>' });

    const error = await rejection(apiRequest('/auth/me', { schema: CurrentManagerSchema }));

    expect(error).toMatchObject({ status: 502, code: UNEXPECTED_RESPONSE });
  });

  it('refuses a successful response that does not match the expected shape', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: { id: 'not-a-uuid' } });

    const error = await rejection(apiRequest('/auth/me', { schema: CurrentManagerSchema }));

    expect(error).toMatchObject({ status: 200, code: UNEXPECTED_RESPONSE });
  });

  it('reports a request that got no answer as a network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    const error = await rejection(apiRequest('/auth/me', { schema: CurrentManagerSchema }));

    expect(error).toMatchObject({ status: 0, code: NETWORK_ERROR });
  });

  it.each([
    [
      'before the response arrives',
      () => Promise.reject(new DOMException('Aborted', 'AbortError')),
    ],
    [
      'while the body is arriving',
      () =>
        Promise.resolve({
          ok: false,
          status: 500,
          headers: new Headers(),
          json: () => Promise.reject(new DOMException('Aborted', 'AbortError')),
        } as unknown as Response),
    ],
  ])('keeps a request cancelled %s cancelled, not a failure', async (_when, answer) => {
    vi.stubGlobal('fetch', vi.fn(answer));

    const error = await apiRequest('/auth/me', { schema: CurrentManagerSchema }).catch(
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(DOMException);
    expect(error).toMatchObject({ name: 'AbortError' });
  });
});
