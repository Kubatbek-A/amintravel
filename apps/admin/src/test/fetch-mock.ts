import { vi } from 'vitest';

export interface MockResponse {
  status: number;
  body?: unknown;
  /** Raw text instead of JSON, e.g. a proxy's HTML error page. */
  text?: string;
  headers?: Record<string, string>;
}

/**
 * A function may answer later: return a promise and resolve it when the test wants. It gets the
 * request's URL too, for an answer that depends on the query string.
 */
type Handler =
  MockResponse | ((init: RequestInit, url: URL) => MockResponse | Promise<MockResponse>);

export interface FetchMock {
  /** Answers `METHOD /api/path`; later calls for the same route replace earlier ones. */
  on: (method: string, path: string, handler: Handler) => void;
  /**
   * Every request made so far, as `METHOD /api/path` (without the query string), with its query
   * string (`?page=2`, or empty) and its parsed JSON body.
   */
  calls: () => { route: string; search: string; body: unknown; init: RequestInit }[];
}

/** Replaces `fetch` for one test file: unknown routes answer 404 in the API's error shape. */
export function mockFetch(): FetchMock {
  const routes = new Map<string, Handler>();
  const calls: { route: string; search: string; body: unknown; init: RequestInit }[] = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const parsed = new URL(url, 'http://localhost');
    const route = `${init.method ?? 'GET'} ${parsed.pathname}`;
    calls.push({
      route,
      search: parsed.search,
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      init,
    });
    const handler = routes.get(route);
    const reply =
      handler === undefined
        ? {
            status: 404,
            body: { statusCode: 404, code: 'NOT_FOUND', message: `No mock for ${route}` },
          }
        : typeof handler === 'function'
          ? await handler(init, parsed)
          : handler;
    const body = reply.text ?? (reply.body === undefined ? null : JSON.stringify(reply.body));
    return new Response(reply.status === 204 ? null : body, {
      status: reply.status,
      headers: {
        ...(reply.text === undefined ? { 'content-type': 'application/json' } : {}),
        ...reply.headers,
      },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    on: (method, path, handler) => {
      routes.set(`${method} /api${path}`, handler);
    },
    calls: () => calls,
  };
}
