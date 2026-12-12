import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import * as z from 'zod';
import type { Secret } from '../../config/secret.js';
import { describeError } from '../../conversations/data-error.js';
import { chatOf } from './waha-ids.js';
import { type AccountId, FIRST_ACCOUNT } from '../../db/schema.js';
import { sessionOf } from './waha-names.js';

/**
 * The client of the session of a number (stage 10, part 54): the first number's is the client the
 * platform was given as it is; the second's names its own session (WahaClient.forAccount).
 */
export function sessionClient(client: WahaClient, account: AccountId): WahaClient {
  return account === FIRST_ACCOUNT ? client : client.forAccount(account);
}

/**
 * The states of a WAHA session (OpenAPI 2026.9.2, `SessionInfo.status`). PASSKEY_* — pairing by a
 * passkey, which the platform does not use, but must recognise.
 */
export const WAHA_SESSION_STATUSES = [
  'STOPPED',
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
  'WORKING',
  'FAILED',
] as const;
export type WahaSessionStatus = (typeof WAHA_SESSION_STATUSES)[number];

/** The session as WAHA describes it: only what the platform reads. */
const SessionInfoSchema = z.looseObject({
  name: z.string(),
  status: z.enum(WAHA_SESSION_STATUSES),
});
const SessionDtoSchema = SessionInfoSchema;
const NewMessageIdSchema = z.looseObject({ id: z.string().min(1).max(200) });
const Base64FileSchema = z.looseObject({
  mimetype: z.string().max(100),
  data: z.string().max(1_000_000),
});
const LidSchema = z.looseObject({
  lid: z.string().max(200).nullish(),
  pn: z.string().max(200).nullish(),
});
const MessageListSchema = z.array(z.unknown()).max(100);
/** The most messages of one chat the reconcile asks for at once (WAHA's `limit`). */
export const RECENT_MESSAGES_MAX = 100;
/**
 * `ReachoutTimelockData`: whether WhatsApp keeps the account from writing to new contacts (the
 * cause of error 463), and until when (seconds). `enforcementType` is "informational only" and not
 * read.
 */
const TimelockSchema = z.looseObject({
  isActive: z.boolean(),
  timeEnforcementEnds: z.number().nonnegative().max(1e11).nullish(),
});
/**
 * `MessageCappingData`: how close the account is to its quota of new chats (`CAPPED` — new chats
 * are blocked, the cause of error 475) and when the cycle ends (seconds). WhatsApp "may introduce
 * new values" of the status: any string is read, only `CAPPED` blocks.
 */
const CappingSchema = z.looseObject({
  cappingStatus: z.string().max(100),
  cycleEnd: z.number().nonnegative().max(1e11).nullish(),
});
/** A message as WAHA gives it on request: only the file of it is read here. */
const MessageWithMediaSchema = z.looseObject({
  hasMedia: z.boolean(),
  media: z
    .looseObject({
      url: z.string().max(2_000).nullish(),
      mimetype: z.string().max(200).nullish(),
    })
    .nullish(),
});

/**
 * `WAContact` as `GET /api/contacts` gives it: the name the owner's phone has for the contact (the
 * address book) and the one the contact gave themselves (`pushname`). Only these two are read.
 */
const ContactSchema = z.looseObject({
  name: z.string().max(1_000).nullish(),
  pushname: z.string().max(1_000).nullish(),
});
/** `GET /api/contacts/profile-picture`: WhatsApp's address of the picture, null when hidden. */
const ProfilePictureSchema = z.looseObject({
  profilePictureURL: z.string().max(2_000).nullish(),
});
/** WhatsApp's own hosts of profile pictures (`pps.whatsapp.net`): no picture comes from another. */
const PICTURE_HOST = /(?:^|\.)whatsapp\.net$/;
/** The names of a contact WhatsApp gives, longer ones cut: a name, not a text. */
export const CONTACT_NAME_MAX_LENGTH = 200;

/** A name as WhatsApp gives it, without what a name cannot hold; null for none. */
function nameOf(value: string | null | undefined): string | null {
  const cleaned = (value ?? '')
    // The zero-width joiner (U+200D) stays: without it a compound emoji falls apart.
    .replace(/[\p{Cc}\p{Cf}]/gu, (char) => (char === '\u200D' ? char : ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CONTACT_NAME_MAX_LENGTH);
  return cleaned === '' ? null : cleaned;
}

/** A limit of WhatsApp on new contacts as WAHA reports it: in force or not, and until when. */
export interface WahaLimit {
  active: boolean;
  /** When it ends; null when WhatsApp did not say. */
  until: Date | null;
}

const dateOfSeconds = (seconds: number | null | undefined): Date | null =>
  seconds === null || seconds === undefined ? null : new Date(seconds * 1000);

/** The configuration of the session the platform writes (`SessionConfig` of the OpenAPI). */
export interface WahaSessionConfig {
  [field: string]: unknown;
}

/**
 * A call to WAHA failed. The message names the operation and the HTTP status or the error's name
 * only — never the address (it names the chat), the body, the key or WAHA's own text, which may
 * repeat them (stage 3, part 2: the gateway's errors are shown in «Ошибки»).
 */
export class WahaCallError extends Error {
  override readonly name = 'WahaCallError';

  constructor(
    readonly operation: string,
    /** The HTTP status WAHA answered with; undefined when it did not answer. */
    readonly status: number | undefined,
    cause?: unknown,
  ) {
    super(
      status === undefined
        ? `WAHA could not ${operation}: ${describeError(cause)}`
        : `WAHA could not ${operation}: HTTP ${status}`,
    );
  }
}

export interface WahaClientOptions {
  /** WAHA_URL: an origin, `http://waha:3000`. */
  baseUrl: string;
  apiKey: Secret;
  /** `fetch`, or a test's stand-in. */
  fetch?: typeof fetch;
  /** The session every call names; the first number's (`default`) when none is given. */
  session?: string;
}

interface Call {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Path segments, each encoded on its own: a chat id never breaks out of its place. */
  path: readonly string[];
  query?: Record<string, string>;
  body?: unknown;
  signal: AbortSignal;
  /** WAHA answers 404 for a session, a LID or a message it does not have: null then. */
  notFound?: 'null';
}

/**
 * The few calls of WAHA's HTTP API (OpenAPI 2026.9.2) the platform makes, with the key in the
 * `X-Api-Key` header (never in an address). Every answer is checked against the documented fields
 * it is read for; anything else is a WahaCallError. No retry here: the jobs retry. No redirect is
 * followed (`redirect: 'error'`): the key would go along to wherever it points.
 */
export class WahaClient {
  readonly #baseUrl: string;
  readonly #apiKey: Secret;
  readonly #fetch: typeof fetch;
  /** The session of WAHA every call of this client names (stage 10, part 54). */
  readonly sessionName: string;

  constructor(options: WahaClientOptions) {
    this.#baseUrl = options.baseUrl;
    this.#apiKey = options.apiKey;
    this.#fetch = options.fetch ?? fetch;
    this.sessionName = options.session ?? sessionOf(FIRST_ACCOUNT);
  }

  /**
   * The client of the session of a number (stage 10, part 54): the same WAHA, the same key, every
   * call naming that number's session. The first number's is the client itself.
   */
  forAccount(account: AccountId): WahaClient {
    const session = sessionOf(account);
    return session === this.sessionName
      ? this
      : new WahaClient({
          baseUrl: this.#baseUrl,
          apiKey: this.#apiKey,
          fetch: this.#fetch,
          session,
        });
  }

  /** The session, or null when WAHA has none of that name. */
  async session(signal: AbortSignal): Promise<{ status: WahaSessionStatus } | null> {
    const answer = await this.#json('read the session', SessionInfoSchema, {
      path: ['api', 'sessions', this.sessionName],
      signal,
      notFound: 'null',
    });
    return answer === null ? null : { status: answer.status };
  }

  /** Creates the session with its configuration and starts it. */
  async createSession(config: WahaSessionConfig, signal: AbortSignal): Promise<void> {
    await this.#json('create the session', SessionDtoSchema, {
      method: 'POST',
      path: ['api', 'sessions'],
      body: { name: this.sessionName, start: true, config },
      signal,
    });
  }

  /** Writes the configuration of the existing session (WAHA restarts a running one). */
  async updateSession(config: WahaSessionConfig, signal: AbortSignal): Promise<void> {
    await this.#json('update the session', SessionDtoSchema, {
      method: 'PUT',
      path: ['api', 'sessions', this.sessionName],
      body: { config },
      signal,
    });
  }

  /** `start`, `restart`, `stop`, or `logout` (unlinks the number; the configuration stays). */
  async sessionAction(
    action: 'start' | 'restart' | 'stop' | 'logout',
    signal: AbortSignal,
  ): Promise<void> {
    await this.#json(`${action} the session`, SessionDtoSchema, {
      method: 'POST',
      path: ['api', 'sessions', this.sessionName, action],
      signal,
    });
  }

  /**
   * Deletes the session with what WAHA keeps of its number — the messages, the chats, the contacts
   * (`DELETE /api/sessions/{session}`; stage 6, part 5). A session WAHA does not have is deleted.
   */
  async deleteSession(signal: AbortSignal): Promise<void> {
    await this.#do('delete the session', {
      method: 'DELETE',
      path: ['api', 'sessions', this.sessionName],
      signal,
      notFound: 'null',
    });
  }

  /** The QR code to pair the number, as a PNG in base64. */
  async qr(signal: AbortSignal): Promise<{ mimeType: string; data: string }> {
    const answer = await this.#json('give the QR code', Base64FileSchema, {
      path: ['api', this.sessionName, 'auth', 'qr'],
      query: { format: 'image' },
      signal,
    });
    return { mimeType: answer.mimetype, data: answer.data };
  }

  /** The reachout timelock of the account (`GET /api/sessions/{session}/timelock`): error 463. */
  async timelock(signal: AbortSignal): Promise<WahaLimit> {
    const answer = await this.#json('read the reachout timelock', TimelockSchema, {
      path: ['api', 'sessions', this.sessionName, 'timelock'],
      signal,
    });
    return { active: answer.isActive, until: dateOfSeconds(answer.timeEnforcementEnds) };
  }

  /** The quota of new chats of the account (`GET /api/sessions/{session}/capping`): error 475. */
  async capping(signal: AbortSignal): Promise<WahaLimit> {
    const answer = await this.#json('read the message capping', CappingSchema, {
      path: ['api', 'sessions', this.sessionName, 'capping'],
      signal,
    });
    return { active: answer.cappingStatus === 'CAPPED', until: dateOfSeconds(answer.cycleEnd) };
  }

  /**
   * The messages of one chat written at `since` or later (seconds), oldest first, at most `limit`
   * (RECENT_MESSAGES_MAX) and without their files: what the reconcile compares with what is stored.
   * Each comes as WAHA gave it (`WAMessage`); the caller reads the fields it needs. A chat WAHA
   * does not know has none.
   */
  async recentMessages(
    chatId: string,
    since: Date,
    limit: number,
    signal: AbortSignal,
  ): Promise<unknown[]> {
    const answer = await this.#json('read the latest messages of a chat', MessageListSchema, {
      path: ['api', this.sessionName, 'chats', chatId, 'messages'],
      query: {
        limit: String(Math.min(limit, RECENT_MESSAGES_MAX)),
        downloadMedia: 'false',
        sortBy: 'timestamp',
        sortOrder: 'asc',
        'filter.timestamp.gte': String(Math.floor(since.getTime() / 1000)),
      },
      signal,
      notFound: 'null',
    });
    return answer ?? [];
  }

  /** A new id for a message we are about to send, as WAHA gives it. */
  async newMessageId(signal: AbortSignal): Promise<string> {
    const answer = await this.#json('give a message id', NewMessageIdSchema, {
      path: ['api', this.sessionName, 'new-message-id'],
      signal,
    });
    return answer.id;
  }

  /** The chat read: the customer sees the blue ticks. */
  async sendSeen(chatId: string, signal: AbortSignal): Promise<void> {
    await this.#do('mark the chat read', {
      method: 'POST',
      path: ['api', 'sendSeen'],
      body: { session: this.sessionName, chatId },
      signal,
    });
  }

  async startTyping(chatId: string, signal: AbortSignal): Promise<void> {
    await this.#do('start typing', {
      method: 'POST',
      path: ['api', 'startTyping'],
      body: { session: this.sessionName, chatId },
      signal,
    });
  }

  async stopTyping(chatId: string, signal: AbortSignal): Promise<void> {
    await this.#do('stop typing', {
      method: 'POST',
      path: ['api', 'stopTyping'],
      body: { session: this.sessionName, chatId },
      signal,
    });
  }

  /**
   * Sends a text with the id given before (`id`): a repeat of it is the same message. `replyTo`:
   * the message of the chat it answers, quoted (`reply_to`, WAHA's serialized form of its id).
   */
  async sendText(
    message: { chatId: string; text: string; id: string; replyTo?: string },
    signal: AbortSignal,
  ): Promise<void> {
    await this.#do('send the message', {
      method: 'POST',
      path: ['api', 'sendText'],
      body: {
        session: this.sessionName,
        chatId: message.chatId,
        text: message.text,
        id: message.id,
        ...(message.replyTo === undefined ? {} : { reply_to: message.replyTo }),
      },
      signal,
    });
  }

  /**
   * Sends an image at a public address with the id given before (stage 6, part 5c: a photo of a
   * hotel; WAHA fetches the file itself — `file.url`, the engines table of WAHA 2026.9.2 lists
   * `POST /api/sendImage` for GOWS). `caption` — the text under it, when there is one.
   */
  async sendImage(
    message: { chatId: string; id: string; url: string; mimeType: string; caption: string },
    signal: AbortSignal,
  ): Promise<void> {
    await this.#do('send the image', {
      method: 'POST',
      path: ['api', 'sendImage'],
      body: {
        session: this.sessionName,
        chatId: message.chatId,
        id: message.id,
        file: { mimetype: message.mimeType, url: message.url, filename: 'photo.jpg' },
        ...(message.caption === '' ? {} : { caption: message.caption }),
      },
      signal,
    });
  }

  /**
   * Sends a file at a public address with the id given before (stage 10, part 99: the PDF of the
   * program of an excursion tour; `POST /api/sendFile`, WAHA fetches the file itself — `file.url`,
   * as sendImage). `fileName` — the name the customer sees; `caption` — the text under it.
   */
  async sendFile(
    message: {
      chatId: string;
      id: string;
      url: string;
      mimeType: string;
      fileName: string;
      caption: string;
    },
    signal: AbortSignal,
  ): Promise<void> {
    await this.#do('send the file', {
      method: 'POST',
      path: ['api', 'sendFile'],
      body: {
        session: this.sessionName,
        chatId: message.chatId,
        id: message.id,
        file: { mimetype: message.mimeType, url: message.url, filename: message.fileName },
        ...(message.caption === '' ? {} : { caption: message.caption }),
      },
      signal,
    });
  }

  /**
   * Gives our own message a new text (`PUT /api/{session}/chats/{chatId}/messages/{messageId}`;
   * WhatsApp lets its sender edit it within 15 minutes). `messageId` in WAHA's serialized form,
   * `true_<chat>_<id>`.
   */
  async editMessage(
    chatId: string,
    messageId: string,
    text: string,
    signal: AbortSignal,
  ): Promise<void> {
    await this.#do('edit the message', {
      method: 'PUT',
      path: ['api', this.sessionName, 'chats', chatId, 'messages', messageId],
      body: { text },
      signal,
    });
  }

  /**
   * The names WhatsApp has for a contact (`<number>@c.us`): the owner's address book's and the one
   * the contact gave themselves; null for a contact WAHA does not know.
   */
  async contact(
    chatId: string,
    signal: AbortSignal,
  ): Promise<{ name: string | null; pushName: string | null } | null> {
    const answer = await this.#json('read a contact', ContactSchema, {
      path: ['api', 'contacts'],
      query: { contactId: chatId, session: this.sessionName },
      signal,
      notFound: 'null',
    });
    return answer === null
      ? null
      : { name: nameOf(answer.name), pushName: nameOf(answer.pushname) };
  }

  /**
   * WhatsApp's address of a contact's profile picture, from WAHA's cache when it has one (a day);
   * null when there is none, or the contact's privacy hides it.
   */
  async profilePictureUrl(chatId: string, signal: AbortSignal): Promise<string | null> {
    const answer = await this.#json('read a profile picture', ProfilePictureSchema, {
      path: ['api', 'contacts', 'profile-picture'],
      query: { contactId: chatId, session: this.sessionName, refresh: 'false' },
      signal,
      notFound: 'null',
    });
    const url = answer?.profilePictureURL ?? '';
    return url === '' ? null : url;
  }

  /**
   * A profile picture at the address WAHA gave, as a stream: only from WhatsApp's own hosts
   * (`https://….whatsapp.net`), without WAHA's key, a JPEG only. Null when WhatsApp has it no
   * longer (403, 404: its addresses expire) or gives something else.
   */
  async picture(
    url: string,
    signal: AbortSignal,
  ): Promise<{ stream: Readable; size?: number } | null> {
    const target = URL.canParse(url) ? new URL(url) : undefined;
    if (
      target?.protocol !== 'https:' ||
      target.port !== '' ||
      target.username !== '' ||
      !PICTURE_HOST.test(target.hostname)
    ) {
      throw new WahaCallError(
        'fetch a picture WhatsApp did not give',
        undefined,
        new Error('foreign'),
      );
    }
    let response: Response;
    try {
      response = await this.#fetch(target, {
        headers: { accept: 'image/jpeg' },
        signal,
        redirect: 'error',
      });
    } catch (error) {
      throw new WahaCallError('fetch the profile picture', undefined, error);
    }
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (
      response.status === 403 ||
      response.status === 404 ||
      (response.ok && type !== 'image/jpeg')
    ) {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok || response.body === null) {
      await response.body?.cancel();
      throw new WahaCallError('fetch the profile picture', response.status);
    }
    const length = Number(response.headers.get('content-length') ?? Number.NaN);
    return {
      stream: Readable.fromWeb(response.body as WebReadableStream<Uint8Array>),
      size: Number.isSafeInteger(length) ? length : undefined,
    };
  }

  /** The account's presence: `offline` after a reply, so the phone keeps its notifications. */
  async presence(presence: 'offline', signal: AbortSignal): Promise<void> {
    await this.#do('set the presence', {
      method: 'POST',
      path: ['api', this.sessionName, 'presence'],
      body: { presence },
      signal,
    });
  }

  /** The digits of the LID of a number, or null when WAHA does not know one. */
  async lidOf(number: string, signal: AbortSignal): Promise<string | null> {
    const answer = await this.#json('find the LID of a number', LidSchema, {
      path: ['api', this.sessionName, 'lids', 'pn', `${number}@c.us`],
      signal,
      notFound: 'null',
    });
    const lid = answer?.lid ?? undefined;
    const digits = lid === undefined ? undefined : /^(\d{1,20})@lid$/.exec(lid)?.[1];
    return digits ?? null;
  }

  /**
   * The number WAHA knows for a LID (`GET /api/{session}/lids/{lid}@lid`), or null when it knows
   * none, or gives anything but a person's number (stage 6, part 5: a customer «Отвечать всем»
   * admits by a LID nobody resolved yet).
   */
  async numberOfLid(lid: string, signal: AbortSignal): Promise<string | null> {
    const answer = await this.#json('find the number of a LID', LidSchema, {
      path: ['api', this.sessionName, 'lids', `${lid}@lid`],
      signal,
      notFound: 'null',
    });
    const pn = answer?.pn ?? undefined;
    const chat = pn === undefined ? undefined : chatOf(pn);
    return chat?.kind === 'phone' ? chat.number : null;
  }

  /**
   * Whether the chat (`<number>@c.us`, or `<lid>@lid`: GOWS stores some 1:1 chats under the LID)
   * has a message at or before `before` (seconds; a chat WAHA does not know has none): the account talked to it before the platform
   * was connected. One message is asked for, none of it is read.
   */
  async hasMessageBefore(chatId: string, before: Date, signal: AbortSignal): Promise<boolean> {
    const answer = await this.#json('read the history of a chat', MessageListSchema, {
      path: ['api', this.sessionName, 'chats', chatId, 'messages'],
      query: {
        limit: '1',
        downloadMedia: 'false',
        'filter.timestamp.lte': String(Math.floor(before.getTime() / 1000)),
      },
      signal,
      notFound: 'null',
    });
    return (answer?.length ?? 0) > 0;
  }

  /**
   * The address of the file of a message, WAHA downloading it for this request (automatic
   * downloads are off: deploy/compose.yaml). Null when WAHA has no such message or no file of it.
   */
  async mediaUrlOf(chatId: string, messageId: string, signal: AbortSignal): Promise<string | null> {
    const answer = await this.#json('fetch the file of a message', MessageWithMediaSchema, {
      path: ['api', this.sessionName, 'chats', chatId, 'messages', messageId],
      query: { downloadMedia: 'true' },
      signal,
      notFound: 'null',
    });
    return answer?.media?.url ?? null;
  }

  /**
   * The file at an address WAHA gave, as a stream. Only WAHA's own files (`<WAHA_URL>/api/files/…`)
   * are fetched: the key goes with the request, so no other host ever gets it.
   */
  async file(
    url: string,
    signal: AbortSignal,
  ): Promise<{ stream: Readable; mimeType?: string; size?: number } | null> {
    const target = URL.canParse(url) ? new URL(url) : undefined;
    if (target?.origin !== this.#baseUrl || !target.pathname.startsWith('/api/files/')) {
      throw new WahaCallError('fetch a file it did not give', undefined, new Error('foreign'));
    }
    let response: Response;
    try {
      response = await this.#fetch(target, { headers: this.#headers(), signal, redirect: 'error' });
    } catch (error) {
      throw new WahaCallError('fetch the file', undefined, error);
    }
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok || response.body === null) {
      await response.body?.cancel();
      throw new WahaCallError('fetch the file', response.status);
    }
    const length = Number(response.headers.get('content-length') ?? Number.NaN);
    return {
      stream: Readable.fromWeb(response.body as WebReadableStream<Uint8Array>),
      mimeType: response.headers.get('content-type') ?? undefined,
      size: Number.isSafeInteger(length) ? length : undefined,
    };
  }

  #headers(json = false): Record<string, string> {
    return {
      'x-api-key': this.#apiKey.reveal(),
      accept: 'application/json',
      ...(json ? { 'content-type': 'application/json' } : {}),
    };
  }

  async #json<T>(
    operation: string,
    schema: z.ZodType<T>,
    call: Call & { notFound: 'null' },
  ): Promise<T | null>;
  async #json<T>(operation: string, schema: z.ZodType<T>, call: Call): Promise<T>;
  async #json<T>(operation: string, schema: z.ZodType<T>, call: Call): Promise<T | null> {
    const response = await this.#call(operation, call);
    if (response === null) return null;
    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      throw new WahaCallError(operation, undefined, error);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new WahaCallError(operation, undefined, new Error('an answer of another form'));
    }
    return parsed.data;
  }

  /** A call whose answer is not read: its body is let go. */
  async #do(operation: string, call: Call): Promise<void> {
    const response = await this.#call(operation, call);
    await response?.body?.cancel();
  }

  /** The response of a call that succeeded, or null for a 404 the caller expects. */
  async #call(operation: string, call: Call): Promise<Response | null> {
    const url = new URL(
      call.path.map((segment) => encodeURIComponent(segment)).join('/'),
      `${this.#baseUrl}/`,
    );
    for (const [name, value] of Object.entries(call.query ?? {})) {
      url.searchParams.set(name, value);
    }
    let response: Response;
    try {
      response = await this.#fetch(url, {
        method: call.method ?? 'GET',
        headers: this.#headers(call.body !== undefined),
        ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
        signal: call.signal,
        redirect: 'error',
      });
    } catch (error) {
      throw new WahaCallError(operation, undefined, error);
    }
    if (response.status === 404 && call.notFound === 'null') {
      await response.body?.cancel();
      return null;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new WahaCallError(operation, response.status);
    }
    return response;
  }
}
