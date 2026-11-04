import { inspect } from 'node:util';
import OpenAI, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
} from 'openai';
import type { Secret } from '../config/secret.js';
import {
  type ModelClient,
  ModelError,
  type ModelRequest,
  type ModelResponse,
} from './model-client.js';

/** OpenAI's API. Fixed here: the SDK would take another one from OPENAI_BASE_URL. */
export const OPENAI_BASE_URL = 'https://api.openai.com/v1';
/**
 * How long one request to the model may take (stage 4 plan, section 3). A turn has a few; a
 * request that takes longer fails as `timeout`, and the queue repeats the turn.
 */
export const MODEL_TIMEOUT_MS = 25_000;

export interface OpenAiModelClientOptions {
  /** The key of the configuration (OPENAI_API_KEY): the client never reads the environment. */
  apiKey: Secret;
  /** OPENAI_BASE_URL by default; a test's own server. */
  baseURL?: string;
  timeoutMs?: number;
}

/**
 * The model through OpenAI's SDK (`openai`), in the worker only. Everything the SDK would take from
 * the environment is given here instead — the key, the address, the organization and the project
 * (none), the log level (off: the SDK would log the bodies at `debug`) — so no variable of the
 * server changes where a request goes or what is logged (OPENAI_CUSTOM_HEADERS, which the SDK
 * reads anyway, is refused by the configuration). No retries (`maxRetries: 0`): a failed
 * request fails the turn, and the queue repeats it. Failures are read by the SDK's classes and its
 * status, never by its text.
 */
export class OpenAiModelClient implements ModelClient {
  readonly #client: OpenAI;

  constructor(options: OpenAiModelClientOptions) {
    this.#client = new OpenAI({
      apiKey: options.apiKey.reveal(),
      adminAPIKey: null,
      organization: null,
      project: null,
      webhookSecret: null,
      baseURL: options.baseURL ?? OPENAI_BASE_URL,
      timeout: options.timeoutMs ?? MODEL_TIMEOUT_MS,
      maxRetries: 0,
      logLevel: 'off',
    });
  }

  async respond(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    try {
      return await this.#client.responses.create(request, signal ? { signal } : {});
    } catch (error) {
      throw toModelError(error, signal);
    }
  }

  /** Nothing of the client (its key above all) shows in a log line or a printout. */
  toJSON(): string {
    return 'OpenAiModelClient';
  }

  [inspect.custom](): string {
    return 'OpenAiModelClient';
  }
}

/**
 * The ModelError of what the SDK threw. Anything else — a bug of ours — passes as it is (it carries
 * no request: the SDK wraps its own failures).
 */
export function toModelError(error: unknown, signal?: AbortSignal): unknown {
  if (error instanceof ModelError) return error;
  if (error instanceof APIUserAbortError || (signal?.aborted && error instanceof APIError)) {
    return new ModelError('cancelled');
  }
  if (error instanceof APIConnectionTimeoutError) return new ModelError('timeout');
  if (error instanceof APIConnectionError) return new ModelError('unavailable');
  if (!(error instanceof APIError)) return error;
  // `instanceof` gives the class with `any` for its type parameters: read it as the plain one.
  return fromApiError(error as APIError);
}

/** The ModelError of an answer of OpenAI's API with an HTTP status. */
function fromApiError(error: APIError): ModelError {
  const status = error.status;
  if (status === 429) {
    // Money used up: `code` `insufficient_quota`, or (since 2026-11) `type` `insufficient_quota`
    // with `code` `credit_balance_exhausted` — never to be waited out like a limit of the minute.
    if (
      error.code === 'insufficient_quota' ||
      error.code === 'credit_balance_exhausted' ||
      error.type === 'insufficient_quota'
    ) {
      return new ModelError('quota_exceeded', { status });
    }
    const retryAfterMs = retryAfterOf(error.headers);
    return new ModelError('rate_limited', {
      status,
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    });
  }
  if (status === 401 || status === 403) return new ModelError('unauthorized', { status });
  if (status !== undefined && status >= 500) return new ModelError('unavailable', { status });
  return new ModelError('rejected', status === undefined ? {} : { status });
}

/** `retry-after-ms`, or `retry-after` in seconds or as a date; undefined when neither is usable. */
export function retryAfterOf(headers: Headers | undefined, now = Date.now()): number | undefined {
  const rawMs = headers?.get('retry-after-ms')?.trim();
  const ms = rawMs ? Number(rawMs) : Number.NaN;
  if (Number.isFinite(ms) && ms >= 0) return Math.ceil(ms);
  const after = headers?.get('retry-after');
  if (after === null || after === undefined || after.trim() === '') return undefined;
  const seconds = Number(after);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1_000);
  const at = Date.parse(after);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}
