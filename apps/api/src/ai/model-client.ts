import type {
  Response,
  ResponseCreateParamsNonStreaming,
} from 'openai/resources/responses/responses';

/*
 * The model behind the AI (stage 4: OpenAI's Responses API, the owner's decision of 2026-10-12).
 * A turn talks to it through ModelClient only: OpenAiModelClient in the worker, ScriptedModelClient
 * in every test — no test ever reaches OpenAI.
 */

/** One request to the model: the Responses API's body, as the SDK types it. */
export type ModelRequest = ResponseCreateParamsNonStreaming;

/** What a turn reads of the model's answer. */
export type ModelResponse = Pick<
  Response,
  'id' | 'status' | 'error' | 'incomplete_details' | 'output' | 'usage'
>;

/**
 * Why a request to the model failed: `rate_limited` — too many requests now (429), try again
 * after `retryAfterMs`; `quota_exceeded` — the project's money or limit is used up (429
 * `insufficient_quota`, `credit_balance_exhausted`); `unavailable` — no answer, or a server error (5xx); `timeout` — no answer
 * in time; `unauthorized` — the key is refused (401, 403); `rejected` — the request is refused
 * (another 4xx: our bug); `cancelled` — the caller gave up (the worker stops); `no_key` — the
 * server has no key (OPENAI_API_KEY unset).
 */
export const MODEL_ERROR_CODES = [
  'rate_limited',
  'quota_exceeded',
  'unavailable',
  'timeout',
  'unauthorized',
  'rejected',
  'cancelled',
  'no_key',
] as const;
export type ModelErrorCode = (typeof MODEL_ERROR_CODES)[number];

export interface ModelErrorDetails {
  /** The HTTP status of OpenAI's answer, when there was one. */
  status?: number;
  /** How long to wait before the next request (429), from the answer's headers. */
  retryAfterMs?: number;
}

/**
 * A failed request to the model. Its message is the code and the HTTP status only: never the
 * request, the answer's body or the SDK's own message, which may carry either (spec, section 12:
 * a job's error is shown in «Ошибки»).
 */
export class ModelError extends Error {
  override readonly name = 'ModelError';
  readonly status: number | undefined;
  readonly retryAfterMs: number | undefined;

  constructor(
    readonly code: ModelErrorCode,
    details: ModelErrorDetails = {},
  ) {
    super(
      `the request to the model failed: ${code}${details.status === undefined ? '' : ` (HTTP ${details.status})`}`,
    );
    this.status = details.status;
    this.retryAfterMs = details.retryAfterMs;
  }
}

/** Asks the model once. Throws ModelError, never retries: the queue repeats a failed turn. */
export interface ModelClient {
  respond(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse>;
}

/** The token of the worker's ModelClient. */
export const MODEL_CLIENT = Symbol('MODEL_CLIENT');

/** The client of a server without OPENAI_API_KEY: every request fails with `no_key`. */
export class NoKeyModelClient implements ModelClient {
  respond(): Promise<ModelResponse> {
    return Promise.reject(new ModelError('no_key'));
  }
}
