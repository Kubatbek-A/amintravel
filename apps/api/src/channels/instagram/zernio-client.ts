import * as z from 'zod';
import type { Secret } from '../../config/secret.js';
import { describeError } from '../../conversations/data-error.js';

/** The base of the Zernio API (docs.zernio.com, «Quickstart»). */
export const ZERNIO_API_URL = 'https://zernio.com/api/v1';
/** The longest one call to Zernio is waited for, whatever the caller's signal allows. */
export const ZERNIO_CALL_TIMEOUT_MS = 8_000;
/** The longest reason of an account's health the panel is given. */
export const ZERNIO_REASON_MAX_LENGTH = 300;

/**
 * An error of the API as it answers one: only its class and stable code are read. `error`, `details`
 * and `platformError` may quote an id, a name or Meta's text, so they are never read.
 */
const ErrorSchema = z.looseObject({
  type: z.string().max(100).optional(),
  code: z.union([z.string().max(100), z.number()]).optional(),
});
const IdSchema = z.string().min(1).max(100);
/** `accounts` of `GET /accounts` (`SocialAccount` of zernio.com/openapi.yaml). */
const AccountsSchema = z.looseObject({
  accounts: z
    .array(
      z.looseObject({
        _id: IdSchema,
        username: z.string().max(100).nullable().optional(),
      }),
    )
    .max(2_000),
});
/** `GET /profiles` (`ProfilesListResponse`): default first, then by creation. */
const ProfilesSchema = z.looseObject({
  profiles: z
    .array(z.looseObject({ _id: IdSchema, isDefault: z.boolean().nullable().optional() }))
    .max(1_000),
});
/**
 * `GET /connect/instagram`: `authUrl` — the page of consent. An account Zernio could re-enable at
 * once comes back instead of an address («the response carries `account` instead»; not checked
 * live, so either form is read).
 */
const ConnectSchema = z.looseObject({
  authUrl: z.string().min(1).max(4_000).optional(),
  account: z.looseObject({ _id: IdSchema }).optional(),
});
/**
 * One account (`SocialAccount`/`ListedAccount`): `profileId` is an id or the profile itself,
 * `platformUserId` — Instagram's own id, stable across reconnects.
 */
const AccountSchema = z.looseObject({
  _id: IdSchema,
  platform: z.string().max(50),
  profileId: z
    .union([IdSchema, z.looseObject({ _id: IdSchema })])
    .nullable()
    .optional(),
  username: z.string().max(100).nullable().optional(),
  platformUserId: z.string().max(100).nullable().optional(),
  isActive: z.boolean().nullable().optional(),
  needsReconnection: z.boolean().nullable().optional(),
});
/**
 * `GET /accounts/{id}/health`. `needsReconnect` and `tokenValid` are of the list of all accounts'
 * health; one account's health has `tokenStatus.valid`, `disconnectReason` and
 * `disconnectionType` — either form is read.
 */
const HealthSchema = z.looseObject({
  status: z.string().max(20).optional(),
  username: z.string().max(100).nullable().optional(),
  needsReconnect: z.boolean().nullable().optional(),
  tokenValid: z.boolean().nullable().optional(),
  tokenStatus: z.looseObject({ valid: z.boolean().nullable().optional() }).nullable().optional(),
  disconnectReason: z.string().max(2_000).nullable().optional(),
  disconnectionType: z.string().max(40).nullable().optional(),
  issues: z.array(z.string().max(2_000)).max(100).optional().catch(undefined),
});
/** One webhook of `GET /webhooks/settings`; `secret` only for the owner's or an admin's key. */
const WebhookSchema = z.looseObject({
  _id: IdSchema,
  url: z.string().max(2_000),
  events: z.array(z.string().max(100)).max(500),
  isActive: z.boolean().nullable().optional(),
  secret: z.string().max(500).nullable().optional(),
});
const WebhooksSchema = z.looseObject({ webhooks: z.array(WebhookSchema).max(200) });

/** A code of the API that may be repeated in a message: a word, never free text. */
const SAFE_CODE = /^[A-Za-z0-9_.-]{1,64}$/;

/** An Instagram account connected in Zernio (the probe): its id in Zernio and its username. */
export interface ZernioAccount {
  id: string;
  username: string | undefined;
}

/** One account as Zernio describes it. */
export interface ZernioAccountDetails {
  id: string;
  platform: string;
  /** The profile it is in; undefined — not said. */
  profileId: string | undefined;
  username: string | undefined;
  platformUserId: string | undefined;
  /** False — Zernio keeps it, inactive, until it is connected again. */
  active: boolean;
  needsReconnection: boolean;
}

/** The health of an account. */
export interface ZernioHealth {
  status: 'healthy' | 'warning' | 'error' | 'unknown';
  /** It must be connected again: its token is dead or revoked, or it was disconnected. */
  needsReconnect: boolean;
  /** Zernio's reason when it is not healthy (about the account, never a customer). */
  reason: string | undefined;
  username: string | undefined;
}

/** One webhook of the Zernio account. */
export interface ZernioWebhook {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  /** Given only to the owner's or an admin's key. */
  secret: string | undefined;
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

/** No Instagram account is connected (stage 10, part 29): there is nobody to send as. */
export class ZernioNoAccountError extends Error {
  override readonly name = 'ZernioNoAccountError';

  constructor() {
    super('no Instagram account is connected');
  }
}

export interface ZernioClientOptions {
  apiKey: Secret;
  /**
   * The connected account, the sender of every message, read for each one (stage 10, part 29: the
   * database's, InstagramAccountStore); null — none is connected.
   */
  accountId: () => Promise<string | null>;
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

/** What `GET /connect/instagram` gave: the page of consent, or the account re-enabled at once. */
export type ZernioConnectAnswer = { authUrl: string } | { accountId: string };

/**
 * The calls of the Zernio API the Instagram channel makes, with the key in the
 * `Authorization: Bearer` header: the messages, and the connection of the account from the panel
 * (stage 10, part 29: profiles, connect, account, health, disconnect, webhooks). No retry here: the
 * jobs retry, the panel's administrator presses again. No redirect is followed: the key would go
 * along to wherever it points.
 */
export class ZernioClient {
  readonly #apiKey: Secret;
  readonly #accountId: () => Promise<string | null>;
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
    const accountId = await this.#accountId();
    if (accountId === null) throw new ZernioNoAccountError();
    const response = await this.#call('send a message', {
      method: 'POST',
      path: `inbox/conversations/${encodeURIComponent(conversationId)}/messages`,
      headers: { 'Idempotency-Key': options.idempotencyKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId,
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
    const answer = await this.#read('list the accounts', AccountsSchema, {
      method: 'GET',
      path: 'accounts?platform=instagram',
      signal,
    });
    return answer.accounts.map((account) => ({
      id: account._id,
      username: account.username ?? undefined,
    }));
  }

  /** `GET /profiles`: the profiles of the Zernio account, the default one first. */
  async profiles(signal: AbortSignal): Promise<{ id: string; isDefault: boolean }[]> {
    const answer = await this.#read('list the profiles', ProfilesSchema, {
      method: 'GET',
      path: 'profiles',
      signal,
    });
    return answer.profiles.map((profile) => ({
      id: profile._id,
      isDefault: profile.isDefault === true,
    }));
  }

  /**
   * `GET /connect/instagram`: where to send the administrator to connect an Instagram account to
   * the profile (Instagram Login, Zernio's default), coming back to `redirectUrl`; with
   * `reconnectAccountId` — that account connected again.
   */
  async connectUrl(
    request: { profileId: string; redirectUrl: string; reconnectAccountId?: string },
    signal: AbortSignal,
  ): Promise<ZernioConnectAnswer> {
    const query = new URLSearchParams({
      profileId: request.profileId,
      redirect_url: request.redirectUrl,
      ...(request.reconnectAccountId === undefined
        ? {}
        : { reconnectAccountId: request.reconnectAccountId }),
    });
    const answer = await this.#read('start connecting the account', ConnectSchema, {
      method: 'GET',
      path: `connect/instagram?${query.toString()}`,
      signal,
    });
    if (answer.authUrl !== undefined) return { authUrl: answer.authUrl };
    if (answer.account !== undefined) return { accountId: answer.account._id };
    throw new ZernioCallError('start connecting the account', 200);
  }

  /** `GET /accounts/{id}`: one account; null — Zernio has none such (404). */
  async account(accountId: string, signal: AbortSignal): Promise<ZernioAccountDetails | null> {
    const answer = await this.#readOrNone(
      'read the account',
      z.looseObject({ account: AccountSchema }),
      { method: 'GET', path: `accounts/${encodeURIComponent(accountId)}`, signal },
    );
    if (answer === null) return null;
    const { account } = answer;
    const profile = account.profileId;
    return {
      id: account._id,
      platform: account.platform,
      profileId: typeof profile === 'string' ? profile : (profile?._id ?? undefined),
      username: account.username === null ? undefined : account.username?.replace(/^@/, ''),
      platformUserId: account.platformUserId ?? undefined,
      active: account.isActive !== false,
      needsReconnection: account.needsReconnection === true,
    };
  }

  /** `GET /accounts/{id}/health`: null — Zernio has no such account (404). */
  async accountHealth(accountId: string, signal: AbortSignal): Promise<ZernioHealth | null> {
    const health = await this.#readOrNone('read the health of the account', HealthSchema, {
      method: 'GET',
      path: `accounts/${encodeURIComponent(accountId)}/health`,
      signal,
    });
    if (health === null) return null;
    const status =
      health.status === 'healthy' || health.status === 'warning' || health.status === 'error'
        ? health.status
        : 'unknown';
    const disconnected =
      status !== 'healthy' &&
      (health.disconnectionType === 'intentional' || health.disconnectionType === 'unintentional');
    const reason = health.disconnectReason ?? (status === 'healthy' ? null : health.issues?.[0]);
    return {
      status,
      needsReconnect:
        health.needsReconnect === true ||
        health.tokenValid === false ||
        health.tokenStatus?.valid === false ||
        disconnected,
      reason:
        reason === null || reason === undefined || reason.trim() === ''
          ? undefined
          : reason.trim().slice(0, ZERNIO_REASON_MAX_LENGTH),
      username: health.username === null ? undefined : health.username?.replace(/^@/, ''),
    };
  }

  /** `DELETE /accounts/{id}`: the account disconnected; one Zernio has no more (404) is done. */
  async deleteAccount(accountId: string, signal: AbortSignal): Promise<void> {
    try {
      const response = await this.#call('disconnect the account', {
        method: 'DELETE',
        path: `accounts/${encodeURIComponent(accountId)}`,
        signal,
      });
      await response.body?.cancel();
    } catch (error) {
      if (error instanceof ZernioCallError && error.status === 404) return;
      throw error;
    }
  }

  /** `GET /webhooks/settings`: the webhooks of the Zernio account. */
  async webhooks(signal: AbortSignal): Promise<ZernioWebhook[]> {
    const answer = await this.#read('list the webhooks', WebhooksSchema, {
      method: 'GET',
      path: 'webhooks/settings',
      signal,
    });
    return answer.webhooks.map((hook) => ({
      id: hook._id,
      url: hook.url,
      events: hook.events,
      active: hook.isActive !== false,
      secret: hook.secret ?? undefined,
    }));
  }

  /** `POST /webhooks/settings`: a webhook to `url`, signed with `secret`, of `events`. */
  async createWebhook(
    webhook: { name: string; url: string; secret: string; events: readonly string[] },
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.#call('create the webhook', {
      method: 'POST',
      path: 'webhooks/settings',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...webhook, events: [...webhook.events], isActive: true }),
      signal,
    });
    await response.body?.cancel();
  }

  /** `PUT /webhooks/settings`: the webhook's events, switched on, and its secret when given. */
  async updateWebhook(
    webhook: { id: string; events: readonly string[]; secret?: string },
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.#call('update the webhook', {
      method: 'PUT',
      path: 'webhooks/settings',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        webhookId: webhook.id,
        events: [...webhook.events],
        isActive: true,
        ...(webhook.secret === undefined ? {} : { secret: webhook.secret }),
      }),
      signal,
    });
    await response.body?.cancel();
  }

  /** A call whose answer is read by `schema`; an answer of another form is the call's failure. */
  async #read<T>(
    operation: string,
    schema: z.ZodType<T>,
    call: { method: 'GET'; path: string; signal: AbortSignal },
  ): Promise<T> {
    const response = await this.#call(operation, { ...call, headers: {} });
    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch (error) {
      throw new ZernioCallError(operation, response.status, undefined, undefined, error);
    }
    const answer = schema.safeParse(parsed);
    if (!answer.success) throw new ZernioCallError(operation, response.status);
    return answer.data;
  }

  /** The same; null when Zernio has no such thing (404). */
  async #readOrNone<T>(
    operation: string,
    schema: z.ZodType<T>,
    call: { method: 'GET'; path: string; signal: AbortSignal },
  ): Promise<T | null> {
    try {
      return await this.#read(operation, schema, call);
    } catch (error) {
      if (error instanceof ZernioCallError && error.status === 404) return null;
      throw error;
    }
  }

  async #call(
    operation: string,
    call: {
      method: 'GET' | 'POST' | 'PUT' | 'DELETE';
      path: string;
      headers?: Record<string, string>;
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
