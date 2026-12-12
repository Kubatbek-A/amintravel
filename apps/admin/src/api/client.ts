import { type ApiError, ApiErrorSchema } from '@amin/contracts';
import type * as z from 'zod';

/** The response was not what the API sends: a proxy's error page, a truncated body, a changed shape. */
export const UNEXPECTED_RESPONSE = 'UNEXPECTED_RESPONSE';
/** The request never got an answer: offline, DNS, connection refused or reset. */
export const NETWORK_ERROR = 'NETWORK_ERROR';

/** Every failed API call ends here, whatever went wrong, so the pages handle one error type. */
export class ApiRequestError extends Error {
  override readonly name = 'ApiRequestError';

  constructor(
    /** HTTP status; 0 when no response arrived. */
    readonly status: number,
    /** `code` of the API's error body, or UNEXPECTED_RESPONSE / NETWORK_ERROR. */
    readonly code: string,
    message: string,
    /** The API's error body, when the response had one. */
    readonly body?: ApiError,
    /** Seconds from the `Retry-After` header (429), when present. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export interface ApiRequestOptions<TSchema extends z.ZodType | undefined> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON; a file (Blob) goes as it is, its type the content-type (stage 10, part 99). */
  body?: unknown;
  /** Checks the successful response; omit for 204 responses. */
  schema?: TSchema;
  signal?: AbortSignal;
}

type Result<TSchema> = TSchema extends z.ZodType ? z.output<TSchema> : undefined;

/**
 * Path under `/api`, e.g. `/auth/me`. The session travels in its HttpOnly cookie. A request
 * cancelled through `signal` rejects with the browser's `AbortError`, not an ApiRequestError:
 * cancelling is not a failure, and nothing should report it as one.
 */
export async function apiRequest<TSchema extends z.ZodType | undefined = undefined>(
  path: string,
  options: ApiRequestOptions<TSchema> = {},
): Promise<Result<TSchema>> {
  const hasBody = options.body !== undefined;
  const file = options.body instanceof Blob ? options.body : null;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      headers:
        file !== null
          ? { 'content-type': file.type || 'application/octet-stream' }
          : hasBody
            ? { 'content-type': 'application/json' }
            : {},
      body: file ?? (hasBody ? JSON.stringify(options.body) : undefined),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiRequestError(0, NETWORK_ERROR, 'Network error');
  }
  if (!response.ok) throw await toApiRequestError(response);
  if (options.schema === undefined) return undefined as Result<TSchema>;
  const parsed = options.schema.safeParse(await readJson(response));
  if (!parsed.success) {
    throw new ApiRequestError(response.status, UNEXPECTED_RESPONSE, 'Unexpected response');
  }
  return parsed.data as Result<TSchema>;
}

async function toApiRequestError(response: Response): Promise<ApiRequestError> {
  const retryAfter = Number(response.headers.get('retry-after'));
  const retryAfterSeconds = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined;
  const parsed = ApiErrorSchema.safeParse(await readJson(response));
  if (!parsed.success) {
    return new ApiRequestError(
      response.status,
      UNEXPECTED_RESPONSE,
      `HTTP ${response.status}`,
      undefined,
      retryAfterSeconds,
    );
  }
  return new ApiRequestError(
    response.status,
    parsed.data.code,
    parsed.data.message,
    parsed.data,
    retryAfterSeconds,
  );
}

/**
 * The body as JSON, or undefined when it is not JSON (an HTML page from a proxy, an empty body).
 * A request cancelled while its body was arriving stays cancelled.
 */
async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    return undefined;
  }
}

export function isApiRequestError(error: unknown, code?: string): error is ApiRequestError {
  return error instanceof ApiRequestError && (code === undefined || error.code === code);
}
