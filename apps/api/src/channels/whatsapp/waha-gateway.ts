import * as z from 'zod';
import { type AccountId, type ChannelRestriction, FIRST_ACCOUNT } from '../../db/schema.js';
import type { QueueService } from '../../queue/queue.module.js';
import { WHATSAPP_CONTACTS_KEY, whatsappContactsQueue } from '../../queue/queues.js';
import {
  type ChannelGateway,
  type ChannelUpdate,
  ChannelSendError,
  type MediaDownload,
  MediaUnavailableError,
  type OutgoingMessage,
  type PresenceState,
  type PresenceTarget,
  type StoredChannelEvent,
} from '../channel-gateway.js';
import { WahaCallError, type WahaClient, sessionClient } from './waha-client.js';
import type { WahaEventReader } from './waha-events.js';
import { canonicalMessageId, chatIdOf, chatIdOfAddress } from './waha-ids.js';
import type { WhatsAppContacts } from './whatsapp-contacts.js';

/**
 * The message of a stored `message.any` whose file is fetched: its id and its sides. GOWS leaves
 * `to` null either way and names a customer by LID (`<LID>@lid`): the chat is read as the event
 * reader reads it (chatIdOf), never from `to` alone (the live check of 2026-10-12: every file
 * failed so).
 */
const StoredMessageSchema = z.looseObject({
  payload: z.looseObject({
    id: z.string().min(1).max(300),
    from: z.string().max(200).nullish(),
    to: z.string().max(200).nullish(),
    fromMe: z.boolean(),
  }),
});

/** What a send stores when WAHA did not answer (a restart may mend it). */
export const WAHA_NO_ANSWER = 'WAHA did not answer';
/** The start of what a send stores when WAHA did not take the message (5xx, 408; a restart may mend it). */
export const WAHA_NOT_TAKEN = 'WAHA did not take the message:';
/** The longest the presence of a session that began to work is waited for. */
export const PRESENCE_TIMEOUT_MS = 5_000;

/**
 * WhatsApp's gateway: WAHA (spec, section 8), the worker's side of the channel. The webhook is
 * WahaIntake; what an event means is WahaEventReader; this sends, and fetches files.
 *
 * A reply goes as a person's would (spec, section 8 «Порядок на каждый ответ»): `prepare` — the
 * chat read (`sendSeen`), then "typing…" (`startTyping`); after the pause of typing (a job of its
 * own, MessageSender), `send` — `stopTyping`, `sendText` with the id given before (`id`: a repeat
 * is the same message), then the presence `offline`, so the owner's phone keeps its notifications.
 * Only to the first address the contact's rule gives (ContactPolicy.listedNumbers): a number as
 * `<number>@c.us`, or the chat of a LID as it is (chatIdOfAddress); a reply that answers a
 * particular message quotes it (`reply_to`: `<fromMe>_<chat>_<id>`, stage 3 live fixes). The steps
 * around the text
 * are a courtesy: their failures do not stop the text; a failure of the text is a ChannelSendError —
 * a restriction of WhatsApp for 463 and 475, lasting for another refusal (HTTP 4xx but 408 and
 * 429), passing otherwise.
 *
 * Every error names the operation and an HTTP status at most (WahaCallError): never the number,
 * the chat, the text or an address of WAHA.
 */
export class WahaGateway implements ChannelGateway {
  readonly channel = 'whatsapp' as const;

  constructor(
    private readonly client: WahaClient,
    private readonly events: WahaEventReader,
    private readonly contacts: WhatsAppContacts,
    private readonly queue: QueueService,
  ) {}

  interpret(event: StoredChannelEvent): Promise<readonly ChannelUpdate[]> {
    return this.events.read(event);
  }

  /**
   * The session works: its first moment is kept, the listed numbers are resolved again, and the
   * account's presence is set to `offline`. WhatsApp sends no push notifications to the phone while
   * a linked device is online (WAHA's documentation, «Presence»); until now the platform said
   * `offline` only after a reply it sent, and the owner's phone stayed silent during the live check
   * of 2026-10-12. Only a courtesy: a failure of it changes nothing else.
   */
  async connected(at: Date, account: AccountId = FIRST_ACCOUNT): Promise<void> {
    await this.contacts.markConnected(at, account);
    await this.queue.enqueue(whatsappContactsQueue, {}, { singletonKey: WHATSAPP_CONTACTS_KEY });
    await this.#client(account)
      .presence('offline', AbortSignal.timeout(PRESENCE_TIMEOUT_MS))
      .catch(() => undefined);
  }

  /**
   * The session waits for a QR code again: the number was unlinked (from the phone, or WhatsApp
   * dropped the device). What the platform knew of it before that moment is forgotten — the moment
   * of connection and the LIDs — so a number paired next starts afresh (its history is not added).
   */
  async unpaired(at: Date, account: AccountId = FIRST_ACCOUNT): Promise<void> {
    await this.contacts.forgetBefore(at, account);
  }

  async newMessageId(signal: AbortSignal, account: AccountId = FIRST_ACCOUNT): Promise<string> {
    const id = canonicalMessageId(await this.#client(account).newMessageId(signal));
    if (id === undefined) throw new Error('WAHA gave a message id of another form');
    return id;
  }

  async prepare(message: OutgoingMessage, signal: AbortSignal): Promise<void> {
    const chatId = chatOf(message);
    const client = this.#client(message.account);
    await client.sendSeen(chatId, signal);
    await client.startTyping(chatId, signal);
  }

  /**
   * What the customer sees while the AI's turn runs (stage 4, part 4): `read` — `sendSeen`; `typing`
   * — `startTyping` alone (the turn repeats it every 20 s: the chat is read once); `paused` —
   * `stopTyping`, then `offline`, as after a reply. A failure of `offline` changes nothing.
   */
  async presence(target: PresenceTarget, state: PresenceState, signal: AbortSignal): Promise<void> {
    const chatId = chatOf(target);
    const client = this.#client(target.account);
    switch (state) {
      case 'read':
        await client.sendSeen(chatId, signal);
        return;
      case 'typing':
        await client.startTyping(chatId, signal);
        return;
      case 'paused':
        await client.stopTyping(chatId, signal);
        await client.presence('offline', signal).catch(() => undefined);
        return;
    }
  }

  /** "Typing…" stops, and the presence goes back to `offline`, for a reply that will not go. */
  async abandon(
    message: Pick<OutgoingMessage, 'messageId' | 'numbers' | 'account'>,
    signal: AbortSignal,
  ): Promise<void> {
    const chatId = chatOf(message);
    const client = this.#client(message.account);
    await client.stopTyping(chatId, signal);
    await client.presence('offline', signal).catch(() => undefined);
  }

  async send(message: OutgoingMessage, signal: AbortSignal): Promise<void> {
    const chatId = chatOf(message);
    // From the number of the conversation (stage 10, part 54), never another.
    const client = this.#client(message.account);
    await client.stopTyping(chatId, signal).catch(() => undefined);
    try {
      if (message.document !== undefined) {
        // The PDF of a program (stage 10, part 99): by its address, its name, the text as the caption.
        await client.sendFile(
          {
            chatId,
            id: message.externalId,
            url: message.document.url,
            mimeType: message.document.mimeType,
            fileName: message.document.fileName,
            caption: message.text,
          },
          signal,
        );
      } else if (message.image !== undefined) {
        // A photo of a hotel (stage 6, part 5c): by its address, the text as the caption.
        await client.sendImage(
          {
            chatId,
            id: message.externalId,
            url: message.image.url,
            mimeType: message.image.mimeType,
            caption: message.text,
          },
          signal,
        );
      } else {
        await client.sendText(
          {
            chatId,
            text: message.text,
            id: message.externalId,
            ...(message.replyTo === undefined
              ? {}
              : { replyTo: `${message.replyTo.fromMe}_${chatId}_${message.replyTo.externalId}` }),
          },
          signal,
        );
      }
    } catch (error) {
      const status = error instanceof WahaCallError ? error.status : undefined;
      const restriction = status === undefined ? undefined : RESTRICTION_OF_STATUS[status];
      if (restriction !== undefined) {
        // WhatsApp refused it, and says why: the number may not write to new contacts for now.
        throw new ChannelSendError(
          `WhatsApp restricts messages to new contacts: HTTP ${status}`,
          false,
          false,
          restriction,
        );
      }
      const lasting =
        status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429;
      // Only a refusal (4xx) or "too many" (429) proves WAHA did not send it; anything else —
      // no answer, a timeout, a 5xx, a 408 — may have reached WhatsApp (owner question 1).
      const unknown = !lasting && status !== 429;
      throw new ChannelSendError(
        status === undefined
          ? WAHA_NO_ANSWER
          : lasting
            ? `WAHA refused the message: HTTP ${status}`
            : `${WAHA_NOT_TAKEN} HTTP ${status}`,
        !lasting && !unknown,
        unknown,
      );
    }
    await client.presence('offline', signal).catch(() => undefined);
  }

  async fetchMedia(
    event: StoredChannelEvent,
    position: number,
    signal: AbortSignal,
  ): Promise<MediaDownload> {
    const parsed = StoredMessageSchema.safeParse(event.payload);
    // A WhatsApp message has one file at most.
    if (!parsed.success || position !== 0) {
      throw new MediaUnavailableError('the event names no file of WAHA');
    }
    const message = parsed.data.payload;
    const chatId = chatIdOf(message);
    if (chatId === undefined) throw new MediaUnavailableError('the event names no file of WAHA');
    // WAHA wants the chat in the path, and the message by the id the event gave (GOWS keeps the
    // chat of a customer it names by LID under that LID).
    // The session the event came from keeps the file (stage 10, part 54).
    const client = this.#client(event.account);
    const url = await client.mediaUrlOf(chatId, message.id, signal);
    if (url === null) throw new MediaUnavailableError('WAHA no longer has the file');
    const file = await client.file(url, signal);
    if (file === null) throw new MediaUnavailableError('WAHA no longer has the file');
    return file;
  }

  /** The client of the session of a number (stage 10, part 54); none named — the first's. */
  #client(account: AccountId | undefined): WahaClient {
    return sessionClient(this.client, account ?? FIRST_ACCOUNT);
  }
}

/**
 * WhatsApp's limits on new contacts as WAHA answers a send (spec, section 8; 07-channels-refresh):
 * 463 — the reachout timelock, 475 — the quota of new chats is used up.
 */
const RESTRICTION_OF_STATUS: Record<number, ChannelRestriction | undefined> = {
  463: 'timelock',
  475: 'capping',
};

/** The chat a reply goes to: the first address of the customer (chatIdOfAddress). */
function chatOf(message: Pick<OutgoingMessage, 'numbers'>): string {
  const [number] = message.numbers;
  if (number === undefined) throw new ChannelSendError('the message has no number to go to', false);
  return chatIdOfAddress(number);
}
