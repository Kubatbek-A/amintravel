import * as z from 'zod';
import type { Secret } from '../../config/secret.js';
import { describeError } from '../../conversations/data-error.js';

/** The longest one call to the Graph API is waited for, whatever the caller's signal allows. */
export const INSTAGRAM_CALL_TIMEOUT_MS = 8_000;

/** What the person shows of "typing…" and reading (Sender actions). */
export type InstagramSenderAction = 'mark_seen' | 'typing_on' | 'typing_off';

/**
 * An error of the Graph API as it answers one: only Meta's numbers are read. Its `message` may
 * quote an id or a name, so it is never read.
 */
const GraphErrorSchema = z.looseObject({
  error: z.looseObject({
    code: z.number().int().optional(),
    error_subcode: z.number().int().optional(),
  }),
});
const UsernameSchema = z.looseObject({ username: z.string().min(1).max(100).optional() });
/**
 * A moment as the Conversations API writes it: ISO 8601 with the offset without a colon
 * (`2026-11-09T07:34:48+0000`); read as milliseconds.
 */
const GraphTimeSchema = z
  .string()
  .max(40)
  .transform((value, ctx) => {
    const time = Date.parse(value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    if (Number.isNaN(time)) {
      ctx.addIssue({ code: 'custom', message: 'not a time' });
      return z.NEVER;
    }
    return time;
  });
const GraphPersonSchema = z.looseObject({
  id: z.string().min(1).max(100),
  username: z.string().min(1).max(100).optional(),
});
const ConversationsSchema = z.looseObject({
  data: z
    .array(
      z.looseObject({
        id: z.string().min(1).max(1_000),
        updated_time: GraphTimeSchema,
        participants: z.looseObject({ data: z.array(GraphPersonSchema).max(100) }).optional(),
      }),
    )
    .max(100),
});
const ConversationMessagesSchema = z.looseObject({
  messages: z
    .looseObject({
      data: z
        .array(
          z.looseObject({
            id: z.string().min(1).max(1_000),
            from: GraphPersonSchema,
            created_time: GraphTimeSchema,
            message: z.string().max(20_000).optional(),
          }),
        )
        .max(100),
    })
    .optional(),
});

/** One person of a conversation: the IGSID, and the username in lower case when Meta gives it. */
export interface InstagramPerson {
  id: string;
  username?: string;
}

/** A conversation of the connected account (Conversations API). */
export interface InstagramConversation {
  id: string;
  /** When its last message came or went, in milliseconds. */
  updatedTime: number;
  /** The account itself and the other people. */
  participants: InstagramPerson[];
}

/** A message of a conversation (Conversations API). */
export interface InstagramConversationMessage {
  id: string;
  from: InstagramPerson;
  /** In milliseconds. */
  createdTime: number;
  /** Undefined or empty for an attachment alone. */
  text?: string;
}

const SubscribedAppsSchema = z.looseObject({
  data: z
    .array(
      z.looseObject({
        subscribed_fields: z.array(z.string().max(100)).max(100).optional(),
      }),
    )
    .max(100),
});

/**
 * A call to the Graph API failed. The message names the operation, the HTTP status and Meta's
 * numeric code and subcode only — never the address (it names the person), the body, the token or
 * Meta's own text, which may quote them.
 */
export class InstagramCallError extends Error {
  override readonly name = 'InstagramCallError';

  constructor(
    readonly operation: string,
    /** The HTTP status Meta answered with; undefined when it did not answer. */
    readonly status: number | undefined,
    /** Meta's `error.code`, when it gave one. */
    readonly metaCode?: number,
    /** Meta's `error.error_subcode`, when it gave one. */
    readonly metaSubcode?: number,
    cause?: unknown,
  ) {
    super(
      status === undefined
        ? `Instagram could not ${operation}: ${describeError(cause)}`
        : `Instagram could not ${operation}: HTTP ${status}` +
            (metaCode === undefined ? '' : `, code ${metaCode}`) +
            (metaSubcode === undefined ? '' : `/${metaSubcode}`),
    );
  }
}

export interface InstagramClientOptions {
  /** INSTAGRAM_GRAPH_URL: `https://graph.facebook.com/v27.0`, without a trailing slash. */
  graphUrl: string;
  accessToken: Secret;
  /** INSTAGRAM_ACCOUNT_ID: the connected account, the sender of every message. */
  accountId: string;
  /** `fetch`, or a test's stand-in. */
  fetch?: typeof fetch;
  /** INSTAGRAM_CALL_TIMEOUT_MS unless a test says otherwise. */
  timeoutMs?: number;
}

interface Call {
  method?: 'GET' | 'POST';
  /** Path segments, each encoded on its own: an id never breaks out of its place. */
  path: readonly string[];
  query?: Record<string, string>;
  body?: unknown;
  signal: AbortSignal;
}

/**
 * The few calls of the Graph API the quick test of Instagram makes (stage 7;
 * docs/discovery/10-instagram-unified-login.md, sections 0 and 6), with the token in the
 * `Authorization: Bearer` header — never in an address. No retry here: the jobs retry. No redirect
 * is followed (`redirect: 'error'`): the token would go along to wherever it points.
 */
export class InstagramClient {
  readonly #graphUrl: string;
  readonly #accessToken: Secret;
  readonly #accountId: string;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;

  constructor(options: InstagramClientOptions) {
    this.#graphUrl = options.graphUrl;
    this.#accessToken = options.accessToken;
    this.#accountId = options.accountId;
    this.#fetch = options.fetch ?? fetch;
    this.#timeoutMs = options.timeoutMs ?? INSTAGRAM_CALL_TIMEOUT_MS;
  }

  /**
   * The username of a person by the id Instagram gives them for the account (IGSID), in lower
   * case; undefined when Meta gives none (User profile: «User consent is required» — the person
   * wrote first).
   */
  async usernameOf(igsid: string, signal: AbortSignal): Promise<string | undefined> {
    const answer = await this.#json('read a profile', UsernameSchema, {
      path: [igsid],
      query: { fields: 'username' },
      signal,
    });
    return answer.username?.toLowerCase();
  }

  /** The connected account's own username (the probe). */
  async accountUsername(signal: AbortSignal): Promise<string | undefined> {
    const answer = await this.#json('read the account', UsernameSchema, {
      path: [this.#accountId],
      query: { fields: 'username' },
      signal,
    });
    return answer.username;
  }

  /** The fields of the webhook the account is subscribed to, of every app (the probe). */
  async subscribedFields(signal: AbortSignal): Promise<string[]> {
    const answer = await this.#json('read the subscriptions', SubscribedAppsSchema, {
      path: [this.#accountId, 'subscribed_apps'],
      signal,
    });
    return [...new Set(answer.data.flatMap((app) => app.subscribed_fields ?? []))];
  }

  /** Subscribes the account to the field `messages` of the app's webhook (the probe). */
  async subscribeMessages(signal: AbortSignal): Promise<void> {
    await this.#done('subscribe the account', {
      method: 'POST',
      path: [this.#accountId, 'subscribed_apps'],
      query: { subscribed_fields: 'messages' },
      signal,
    });
  }

  /**
   * The conversations of the connected account on Instagram, the latest first, at most `limit`
   * (Conversations API: `GET /<account>/conversations?platform=instagram`). They name people of
   * every chat of the account: the caller keeps only the listed ones and never logs the rest.
   */
  async conversations(limit: number, signal: AbortSignal): Promise<InstagramConversation[]> {
    const answer = await this.#json('list the conversations', ConversationsSchema, {
      path: [this.#accountId, 'conversations'],
      query: {
        platform: 'instagram',
        fields: 'id,updated_time,participants',
        limit: String(limit),
      },
      signal,
    });
    return answer.data.map((conversation) => ({
      id: conversation.id,
      updatedTime: conversation.updated_time,
      participants: (conversation.participants?.data ?? []).map(personOf),
    }));
  }

  /** The latest `limit` messages of a conversation, the latest first (Conversations API). */
  async conversationMessages(
    conversationId: string,
    limit: number,
    signal: AbortSignal,
  ): Promise<InstagramConversationMessage[]> {
    const answer = await this.#json('read a conversation', ConversationMessagesSchema, {
      path: [conversationId],
      query: { fields: `messages.limit(${limit}){id,from,created_time,message}` },
      signal,
    });
    return (answer.messages?.data ?? []).map((message) => ({
      id: message.id,
      from: personOf(message.from),
      createdTime: message.created_time,
      ...(message.message === undefined ? {} : { text: message.message }),
    }));
  }

  /** Sends a text to the person: at most 1000 bytes of UTF-8 (the gateway splits a longer one). */
  async sendText(igsid: string, text: string, signal: AbortSignal): Promise<void> {
    await this.#done('send a text', {
      method: 'POST',
      path: [this.#accountId, 'messages'],
      body: { recipient: { id: igsid }, message: { text } },
      signal,
    });
  }

  /** Sends a picture by its public address: Meta fetches it itself. */
  async sendImage(igsid: string, url: string, signal: AbortSignal): Promise<void> {
    await this.#done('send an image', {
      method: 'POST',
      path: [this.#accountId, 'messages'],
      body: {
        recipient: { id: igsid },
        message: { attachment: { type: 'image', payload: { url } } },
      },
      signal,
    });
  }

  /** Shows the person the chat read, or "typing…", or stops it. */
  async senderAction(
    igsid: string,
    action: InstagramSenderAction,
    signal: AbortSignal,
  ): Promise<void> {
    await this.#done(`show ${action}`, {
      method: 'POST',
      path: [this.#accountId, 'messages'],
      body: { recipient: { id: igsid }, sender_action: action },
      signal,
    });
  }

  async #json<T>(operation: string, schema: z.ZodType<T>, call: Call): Promise<T> {
    const response = await this.#call(operation, call);
    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch (error) {
      throw new InstagramCallError(operation, response.status, undefined, undefined, error);
    }
    const answer = schema.safeParse(parsed);
    if (!answer.success) throw new InstagramCallError(operation, response.status);
    return answer.data;
  }

  /** A call whose answer is not read: only whether it was taken. */
  async #done(operation: string, call: Call): Promise<void> {
    const response = await this.#call(operation, call);
    await response.body?.cancel();
  }

  async #call(operation: string, call: Call): Promise<Response> {
    const url = new URL(
      call.path.map((segment) => encodeURIComponent(segment)).join('/'),
      `${this.#graphUrl}/`,
    );
    for (const [name, value] of Object.entries(call.query ?? {})) {
      url.searchParams.set(name, value);
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.#accessToken.reveal()}`,
      Accept: 'application/json',
    };
    if (call.body !== undefined) headers['Content-Type'] = 'application/json';
    let response: Response;
    try {
      response = await this.#fetch(url, {
        method: call.method ?? 'GET',
        headers,
        ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
        signal: AbortSignal.any([call.signal, AbortSignal.timeout(this.#timeoutMs)]),
        redirect: 'error',
      });
    } catch (error) {
      throw new InstagramCallError(operation, undefined, undefined, undefined, error);
    }
    if (!response.ok) {
      let code: number | undefined;
      let subcode: number | undefined;
      try {
        const error = GraphErrorSchema.safeParse(await response.json());
        if (error.success) {
          code = error.data.error.code;
          subcode = error.data.error.error_subcode;
        }
      } catch {
        // Not JSON: the status alone says what happened.
      }
      throw new InstagramCallError(operation, response.status, code, subcode);
    }
    return response;
  }
}

/** A person as the Graph API names them, the username in lower case. */
function personOf(person: z.infer<typeof GraphPersonSchema>): InstagramPerson {
  return person.username === undefined
    ? { id: person.id }
    : { id: person.id, username: person.username.toLowerCase() };
}
