import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import * as z from 'zod';
import {
  type ChannelGateway,
  ChannelEventShapeError,
  ChannelSendError,
  type ChannelUpdate,
  type MediaDownload,
  MediaUnavailableError,
  type OutgoingMessage,
  type StoredChannelEvent,
} from '../channel-gateway.js';
import { EARLIER_ACCOUNT_PREFIX, type InstagramAccountStore } from './instagram-account.js';
import { splitText } from './instagram-text.js';
import { ZernioCallError, type ZernioClient, ZernioNoAccountError } from './zernio-client.js';
import {
  ZERNIO_ADDRESS_PREFIX,
  ZERNIO_RECEIVED_EVENT,
  ZERNIO_SENT_EVENT,
} from './zernio-intake.js';

/** What a send stores when Zernio did not answer: it may have the message. */
export const ZERNIO_NO_ANSWER = 'Zernio did not answer';

/**
 * How long a text we sent is remembered, to tell its echo from a person's message: long enough for
 * the webhook and the queue, short enough not to swallow a manager's own message of the same words.
 */
export const ZERNIO_ECHO_WINDOW_MS = 5 * 60_000;

const StoredAttachmentSchema = z.looseObject({
  type: z.string().min(1).max(50),
  mimeType: z.string().max(100).optional(),
  url: z.string().max(4_000).optional(),
});
const StoredEventSchema = z.looseObject({
  address: z.string().min(1).max(600),
  platformMessageId: z.string().min(1).max(1_000),
  // Empty for a message of files alone (stage 9, part 3).
  text: z.string().max(20_000),
  attachments: z.array(StoredAttachmentSchema).max(20).optional(),
  sentAt: z.number().nonnegative(),
  username: z.string().min(1).max(200).optional(),
  name: z.string().min(1).max(200).optional(),
});

/**
 * Instagram Direct through Zernio, the worker's side of the channel; the webhook is ZernioIntake.
 *
 * The `instagram` identity of a contact holds Zernio's id of the conversation, `zernio:<id>`, not the
 * IGSID: a reply goes to a conversation (`POST /inbox/conversations/{id}/messages`), so the address
 * has to be recoverable from the contact, and identities are the one place ContactPolicy already
 * hands through unchanged — no migration, no column. The prefix keeps it apart from an IGSID kept
 * from Meta's channel earlier: `send` takes the first address that has it.
 *
 * `send` goes in parts of at most 1000 bytes of UTF-8 (splitText), one POST each, with an
 * `Idempotency-Key` that is the same on every attempt of a part. A text a person wrote and the
 * customer's last message over 24 hours old (OutgoingMessage.humanAgent) goes with Meta's
 * `HUMAN_AGENT` tag; nothing else does. No "read" and no "typing…": the API offers none for
 * Instagram. A photo goes first, by its public address, one POST of its own; its caption follows as
 * the text (part 5l), as on Meta's channel. Its echo has no text, so the intake drops it.
 *
 * `message.sent` with `sentVia` null is a person's message from the Instagram app — but Zernio's
 * docs warn the attribution "can be missing when Meta's echo of a send reaches Zernio before the
 * send is recorded", and taken for a person's, our own reply would hand the conversation to a
 * manager. So a text is remembered before it is sent (a hash, never the text) and its echo within
 * ZERNIO_ECHO_WINDOW_MS changes nothing. The memory is this process's; the worker is one process.
 *
 * Failures are named by the status and the API's code only. Zernio's error `type` and `code` are
 * read; its text, `details` and `platformError` never: they may quote a person.
 */
export class ZernioGateway implements ChannelGateway {
  readonly channel = 'instagram' as const;
  /** The hash of a part we sent → when each such sending expires. */
  readonly #sent = new Map<string, number[]>();

  constructor(
    private readonly client: Pick<ZernioClient, 'sendText' | 'sendImage'>,
    private readonly now: () => number = Date.now,
    /** Fetches a file of a customer from Instagram's CDN (stage 9, part 3). A test gives its own. */
    private readonly fetchFile: (url: string, init: RequestInit) => Promise<Response> = fetch,
    /**
     * The account of the channel (stage 10, part 29): none connected, or one to be connected
     * again — the AI does not answer Instagram (`unavailable`). None — a test's gateway: never.
     */
    private readonly account?: Pick<InstagramAccountStore, 'unavailable'>,
  ) {}

  interpret(event: StoredChannelEvent): Promise<readonly ChannelUpdate[]> {
    const parsed = StoredEventSchema.safeParse(event.payload);
    if (
      !parsed.success ||
      !parsed.data.address.startsWith(ZERNIO_ADDRESS_PREFIX) ||
      (event.event !== ZERNIO_RECEIVED_EVENT && event.event !== ZERNIO_SENT_EVENT)
    ) {
      return Promise.reject(new ChannelEventShapeError(event.id));
    }
    const { address, platformMessageId, text, sentAt, username, name } = parsed.data;
    const files = parsed.data.attachments ?? [];
    if (text.trim() === '' && files.length === 0) {
      return Promise.reject(new ChannelEventShapeError(event.id));
    }
    // The kind of the message is its first file's; a voice message or a photo is fetched (the
    // first of them, as WhatsApp's one file), anything else is its mark in the history.
    const [first] = files;
    const type = first === undefined ? ('text' as const) : messageTypeOf(first.type);
    const fetched = first !== undefined && (type === 'audio' || type === 'image');
    const identities = [
      { kind: 'instagram' as const, externalId: address },
      ...(username === undefined
        ? []
        : [{ kind: 'instagram_username' as const, externalId: username }]),
    ];
    const common = {
      channel: 'instagram' as const,
      identities,
      externalId: platformMessageId,
      type,
      text: text.trim() === '' && type !== 'text' ? null : text,
      occurredAt: new Date(sentAt),
      ...(fetched ? { attachments: [first.mimeType ? { mimeType: first.mimeType } : {}] } : {}),
    };
    if (event.event === ZERNIO_SENT_EVENT) {
      if (type !== 'text' || this.#isEchoOfOurs(address, text)) return Promise.resolve([]);
      return Promise.resolve([{ kind: 'from-phone', message: common }]);
    }
    const displayName = name ?? username;
    return Promise.resolve([
      {
        kind: 'inbound',
        message: { ...common, ...(displayName === undefined ? {} : { name: displayName }) },
      },
    ]);
  }

  newMessageId(): Promise<string> {
    return Promise.resolve(`ig-${randomUUID()}`);
  }

  /** No account is connected, or it must be connected again (stage 10, part 29). */
  unavailable(): Promise<boolean> {
    return this.account?.unavailable() ?? Promise.resolve(false);
  }

  /** Nothing: the API has no "read" or "typing…" for Instagram. */
  prepare(): Promise<void> {
    return Promise.resolve();
  }

  async send(message: OutgoingMessage, signal: AbortSignal): Promise<void> {
    const address = message.numbers.find((number) => number.startsWith(ZERNIO_ADDRESS_PREFIX));
    if (address === undefined) {
      // A customer of the account connected before (stage 10, part 29): its conversation in
      // Zernio is that account's, the account connected now cannot write to it.
      throw new ChannelSendError(
        message.numbers.some((number) => number.startsWith(EARLIER_ACCOUNT_PREFIX))
          ? 'the conversation is of the Instagram account connected before: the account connected now cannot write to it'
          : 'the contact has no conversation in Zernio yet: it must write first',
        false,
      );
    }
    // A file other than a photo never went through Zernio here (stage 10, part 99): not sent.
    if (message.document !== undefined) {
      throw new ChannelSendError('Instagram takes no document here: a text or a photo', false);
    }
    const parts = splitText(message.text);
    if (message.image === undefined && parts.length === 0) {
      throw new ChannelSendError('the message has no text to send', false);
    }
    const conversationId = address.slice(ZERNIO_ADDRESS_PREFIX.length);
    let sent = 0;
    const optionsOf = () => ({
      idempotencyKey: `${message.externalId}:${sent}`,
      ...(message.humanAgent === true ? { humanAgent: true } : {}),
    });
    try {
      if (message.image !== undefined) {
        await this.client.sendImage(conversationId, message.image.url, optionsOf(), signal);
        sent += 1;
      }
      for (const part of parts) {
        this.#rememberSending(address, part);
        await this.client.sendText(conversationId, part, optionsOf(), signal);
        sent += 1;
      }
    } catch (error) {
      throw zernioSendErrorOf(error, sent);
    }
  }

  /**
   * The file `position` of the customer's message (stage 9, part 3), the voice message or the photo
   * the intake kept: from the address Zernio gave, Instagram's CDN only (https, the hosts of
   * INSTAGRAM_FILE_HOSTS, no address of a machine, no redirect), of a kind of media. The address
   * expires: the job runs as the message comes. A file gone, of another kind or elsewhere is not
   * there (MediaUnavailableError); the size is the storage's to limit.
   */
  async fetchMedia(
    event: StoredChannelEvent,
    position: number,
    signal: AbortSignal,
  ): Promise<MediaDownload> {
    const parsed = StoredEventSchema.safeParse(event.payload);
    const files = parsed.success
      ? (parsed.data.attachments ?? []).filter((file) => {
          const type = messageTypeOf(file.type);
          return type === 'audio' || type === 'image';
        })
      : [];
    const url = files[position]?.url;
    if (url === undefined || !isInstagramFile(url)) {
      throw new MediaUnavailableError('the event names no file of Instagram');
    }
    const response = await this.fetchFile(url, { signal, redirect: 'error' });
    const mimeType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (
      !response.ok ||
      response.body === null ||
      mimeType === undefined ||
      !/^(?:audio|image|video)\/|^application\/octet-stream$/u.test(mimeType)
    ) {
      await response.body?.cancel();
      throw new MediaUnavailableError(
        response.ok
          ? 'Instagram gave no file of media'
          : `Instagram no longer has the file: HTTP ${response.status}`,
      );
    }
    const length = Number(response.headers.get('content-length') ?? Number.NaN);
    return {
      stream: Readable.fromWeb(response.body as WebReadableStream<Uint8Array>),
      mimeType,
      ...(Number.isSafeInteger(length) ? { size: length } : {}),
    };
  }

  #rememberSending(address: string, text: string): void {
    const now = this.now();
    for (const [key, expiries] of this.#sent) {
      const live = expiries.filter((expiry) => expiry > now);
      if (live.length === 0) this.#sent.delete(key);
      else this.#sent.set(key, live);
    }
    const key = keyOf(address, text);
    this.#sent.set(key, [...(this.#sent.get(key) ?? []), now + ZERNIO_ECHO_WINDOW_MS]);
  }

  /** Whether this is the echo of a part we sent; each sending answers for one echo only. */
  #isEchoOfOurs(address: string, text: string): boolean {
    const key = keyOf(address, text);
    const now = this.now();
    const live = (this.#sent.get(key) ?? []).filter((expiry) => expiry > now);
    const [, ...rest] = live;
    if (rest.length === 0) this.#sent.delete(key);
    else this.#sent.set(key, rest);
    return live.length > 0;
  }
}

/**
 * The hosts the files of Instagram's messages come from (stage 9, part 3; docs.zernio.com: «a direct
 * platform CDN link»), and the host itself or a name under it: lookaside.fbsbx.com,
 * scontent-*.cdninstagram.com, *.fbcdn.net. Not Zernio's own hosts: its docs give Instagram's files
 * as Meta's CDN links only (its own media address is WhatsApp's, behind the API key).
 */
export const INSTAGRAM_FILE_HOSTS = [
  'fbsbx.com',
  'fbcdn.net',
  'cdninstagram.com',
  'instagram.com',
  'facebook.com',
] as const;

/** Whether an address is a file of Instagram's CDN: https, a known host by its name, no port. */
export function isInstagramFile(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname, port } = new URL(url);
  if (protocol !== 'https:' || port !== '') return false;
  return INSTAGRAM_FILE_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}

/** The kind of a message by the kind of its first file, as Zernio names it. */
function messageTypeOf(type: string): 'audio' | 'image' | 'video' | 'document' | 'other' {
  switch (type) {
    case 'audio':
      return 'audio';
    case 'image':
    case 'sticker':
      return 'image';
    case 'video':
      return 'video';
    case 'file':
      return 'document';
    default:
      return 'other';
  }
}

function keyOf(address: string, text: string): string {
  return createHash('sha256').update(`${address}\n${text.trim()}`).digest('base64');
}

/** What a failure of a send means for the message, by the status and Zernio's code alone. */
export function zernioSendErrorOf(error: unknown, sent: number): ChannelSendError {
  if (sent > 0) {
    // A part went: sending the message again would repeat it.
    return new ChannelSendError(
      `Zernio took ${sent} part(s) of the message, not the rest: ${describe(error)}`,
      false,
      true,
    );
  }
  if (error instanceof ZernioNoAccountError) {
    // Nothing was sent: an administrator connects the account (stage 10, part 29).
    return new ChannelSendError('no Instagram account is connected («Каналы» → Instagram)', false);
  }
  if (!(error instanceof ZernioCallError) || error.status === undefined) {
    return new ChannelSendError(ZERNIO_NO_ANSWER, false, true);
  }
  const { status, errorType, code } = error;
  if (status >= 500) {
    return new ChannelSendError(`Zernio did not take the message: HTTP ${status}`, false, true);
  }
  if (status === 401) {
    return new ChannelSendError('Zernio did not accept the API key (HTTP 401)', false);
  }
  if (status === 403 && errorType === 'platform_error') {
    return new ChannelSendError(
      'the 24-hour window is closed: Instagram takes no message now (through Zernio, HTTP 403)',
      false,
    );
  }
  if (status === 403) {
    return new ChannelSendError(
      'Zernio refused the message: the inbox add-on is required for this API key (HTTP 403)',
      false,
    );
  }
  if (status === 402) {
    return new ChannelSendError('the Zernio balance is used up (HTTP 402)', false);
  }
  if (status === 409 && code === 'not_thread_owner') {
    return new ChannelSendError(
      'another app owns this conversation on Instagram (Zernio, not_thread_owner)',
      false,
    );
  }
  if (status === 429) {
    // Too many for now: waited out (stage 9, part 3).
    return new ChannelSendError(
      `Zernio asks to wait: ${describe(error)}`,
      true,
      false,
      undefined,
      true,
    );
  }
  if (status === 409) {
    // An attempt with the same key is still being processed.
    return new ChannelSendError(`Zernio asks to wait: ${describe(error)}`, true);
  }
  return new ChannelSendError(`Zernio refused the message: ${describe(error)}`, false);
}

/** The status and the API's code of a failed call, or that there was no answer. */
function describe(error: unknown): string {
  if (!(error instanceof ZernioCallError) || error.status === undefined) return 'no answer';
  return `HTTP ${error.status}` + (error.code === undefined ? '' : `, code ${error.code}`);
}
