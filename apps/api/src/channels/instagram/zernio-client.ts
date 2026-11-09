import * as z from 'zod';
import type { Secret } from '../../config/secret.js';
import { describeError } from '../../conversations/data-error.js';

/** The base of the Zernio API (docs.zernio.com, «Quickstart»). */
export const ZERNIO_API_URL = 'https://zernio.com/api/v1';
/** The longest one call to Zernio is waited for, whatever the caller's signal allows. */
export const ZERNIO_CALL_TIMEOUT_MS = 8_000;

/**
 * An error of the API as it answers one: only its class and stable code are read. `error`, `details`
 * and `platformError` may quote an id, a name or Meta's text, so they are never read.
 */
const ErrorSchema = z.looseObject({
  type: z.string().max(100).optional(),
  code: z.union([z.string().max(100), z.number()]).optional(),
});
/** `accounts` of `GET /accounts` (`SocialAccount` of zernio.com/openapi.yaml). */
const AccountsSchema = z.looseObject({
  accounts: z
    .array(
      z.looseObject({
        _id: z.string().min(1).max(100),
        username: z.string().max(100).nullable().optional(),
      }),
    )
    .max(2_000),
});

/** A code of the API that may be repeated in a message: a word, never free text. */
const SAFE_CODE = /^[A-Za-z0-9_.-]{1,64}$/;

/** An Instagram account connected in Zernio (the probe): its id in Zernio and its username. */
export interface ZernioAccount {
  id: string;
  username: string | undefined;
}

/**
 * A call to Zernio failed. The message names the operation, the HTTP status and the API's code only
 * — never the address (it names the conversation), the body, the key or the API's own text.
 */
export class ZernioCallError extends Error {
  override readonly name = 'ZernioCallError';

  constructor(
    readonly operation: string,
    /** The HTTP status Zernio answered with; undefined when it did not answer. */
    readonly status: number | undefined,
    /** The API's `type`, when it gave one (`platform_error`: Meta refused). */
    readonly errorType?: string,
    /** The API's `code`, when it gave a word for one. */
    readonly code?: string,
    cause?: unknown,
  ) {
    super(
      status === undefined
        ? `Zernio could not ${operation}: ${describeError(cause)}`
        : `Zernio could not ${operation}: HTTP ${status}` +
            (code === undefined ? '' : `, code ${code}`),
    );
  }
}

export interface ZernioClientOptions {
  apiKey: Secret;
  /** ZERNIO_ACCOUNT_ID: the connected account, the sender of every message. */
  accountId: string;
  /** `fetch`, or a test's stand-in. */
  fetch?: typeof fetch;
  /** ZERNIO_CALL_TIMEOUT_MS unless a test says otherwise. */
  timeoutMs?: number;
}

/** How one text or photo is sent. */
export interface ZernioSendOptions {
  /** Stays the same on every attempt of this part: Zernio replays a 2xx instead of sending again. */
  idempotencyKey: string;
  /** Sent with Meta's `HUMAN_AGENT` tag: only for a text a person really wrote. */
  humanAgent?: boolean;
}

/**
 * The few calls of the Zernio API the Instagram channel makes, with the key in the
 * `Authorization: Bearer` header. No retry here: the jobs retry. No redirect is followed: the key
 * would go along to wherever it points.
 */
export class ZernioClient {
  readonly #apiKey: Secret;
  readonly #accountId: string;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;

  constructor(options: ZernioClientOptions) {
    this.#apiKey = options.apiKey;
    this.#accountId = options.accountId;
    this.#fetch = options.fetch ?? fetch;
    this.#timeoutMs = options.timeoutMs ?? ZERNIO_CALL_TIMEOUT_MS;
  }

  /** `POST /inbox/conversations/{id}/messages`: one text into the conversation. */
  async sendText(
    conversationId: string,
    text: string,
    options: ZernioSendOptions,
    signal: AbortSignal,
  ): Promise<void> {
    await this.#sendMessage(conversationId, { message: text }, options, signal);
  }

  /**
   * The same call with one photo at a public address and no text (part 5l). The caption is a text
   * of its own: given both, Zernio answers 200 even when Instagram refused the text
   * (`partialFailure`), and that refusal would be lost.
   */
  async sendImage(
    conversationId: string,
    url: string,
    options: ZernioSendOptions,
    signal: AbortSignal,
  ): Promise<void> {
    await this.#sendMessage(
      conversationId,
      { attachmentUrl: url, attachmentType: 'image' },
      options,
      signal,
    );
  }

  async #sendMessage(
    conversationId: string,
    content: Record<string, string>,
    options: ZernioSendOptions,
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.#call('send a message', {
      method: 'POST',
      path: `inbox/conversations/${encodeURIComponent(conversationId)}/messages`,
      headers: { 'Idempotency-Key': options.idempotencyKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId: this.#accountId,
        ...content,
        ...(options.humanAgent === true
          ? { messagingType: 'MESSAGE_TAG', messageTag: 'HUMAN_AGENT' }
          : {}),
      }),
      signal,
    });
    await response.body?.cancel();
  }

  /** The Instagram accounts connected in Zernio (the probe): these are the owner's own. */
  async instagramAccounts(signal: AbortSignal): Promise<ZernioAccount[]> {
    const response = await this.#call('list the accounts', {
      method: 'GET',
      path: 'accounts?platform=instagram',
      headers: {},
      signal,
    });
    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch (error) {
      throw new ZernioCallError('list the accounts', response.status, undefined, undefined, error);
    }
    const answer = AccountsSchema.safeParse(parsed);
    if (!answer.success) throw new ZernioCallError('list the accounts', response.status);
    return answer.data.accounts.map((account) => ({
      id: account._id,
      username: account.username ?? undefined,
    }));
  }

  async #call(
    operation: string,
    call: {
      method: 'GET' | 'POST';
      path: string;
      headers: Record<string, string>;
      body?: string;
      signal: AbortSignal;
    },
  ): Promise<Response> {
    let response: Response;
    try {
      response = await this.#fetch(`${ZERNIO_API_URL}/${call.path}`, {
        method: call.method,
        headers: {
          Authorization: `Bearer ${this.#apiKey.reveal()}`,
          Accept: 'application/json',
          ...call.headers,
        },
        ...(call.body === undefined ? {} : { body: call.body }),
        signal: AbortSignal.any([call.signal, AbortSignal.timeout(this.#timeoutMs)]),
        redirect: 'error',
      });
    } catch (error) {
      throw new ZernioCallError(operation, undefined, undefined, undefined, error);
    }
    if (response.ok) return response;
    let type: string | undefined;
    let code: string | undefined;
    try {
      const read = ErrorSchema.safeParse(await response.json());
      if (read.success) {
        type = read.data.type;
        const given = read.data.code === undefined ? undefined : String(read.data.code);
        code = given !== undefined && SAFE_CODE.test(given) ? given : undefined;
      }
    } catch {
      // Not JSON: the status alone says what happened.
    }
    throw new ZernioCallError(operation, response.status, type, code);
  }
}
