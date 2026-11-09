import { randomUUID } from 'node:crypto';
import * as z from 'zod';
import {
  type ChannelGateway,
  ChannelEventShapeError,
  ChannelSendError,
  type ChannelUpdate,
  type MediaDownload,
  MediaUnavailableError,
  type OutgoingMessage,
  type PresenceState,
  type PresenceTarget,
  type StoredChannelEvent,
} from '../channel-gateway.js';
import { InstagramCallError, type InstagramClient } from './instagram-client.js';
import { INSTAGRAM_MESSAGES_EVENT, USERNAME_KEY } from './instagram-intake.js';
import { splitText } from './instagram-text.js';

/** What a send stores when Instagram did not answer: it may have the message. */
export const INSTAGRAM_NO_ANSWER = 'Instagram did not answer';

/**
 * A kept item as the intake stored it (InstagramIntake): a person's text, with the username — none
 * when it is not known (INSTAGRAM_ALLOWED_USERNAMES=`*`).
 */
const StoredItemSchema = z.looseObject({
  sender: z.looseObject({ id: z.string().min(1).max(100) }),
  timestamp: z.number().nonnegative(),
  message: z.looseObject({
    mid: z.string().min(1).max(1_000),
    text: z.string().min(1).max(20_000),
    reply_to: z.looseObject({ mid: z.string().min(1).max(1_000).optional() }).optional(),
  }),
  [USERNAME_KEY]: z.string().min(1).max(100).optional(),
});
const StoredEventSchema = z.looseObject({
  entry: z.array(z.looseObject({ messaging: z.array(StoredItemSchema).max(1_000) })).max(1_000),
});

/**
 * Instagram Direct's gateway (stage 7, the quick test: text only), the worker's side of the
 * channel. The webhook is InstagramIntake; this reads what it kept and sends through the Graph API
 * (InstagramClient), from the connected account to the first address the contact's rule gives (its
 * IGSID, ContactPolicy).
 *
 * A reply: `prepare` — the chat read (`mark_seen`), then "typing…" (`typing_on`); `send` — the text
 * in parts of at most 1000 bytes of UTF-8 (splitText), in order; a photo goes first, as an
 * attachment by its address, its caption after it. Meta gives a message's id only when it took it,
 * and echoes are not read in this test: the id stored before sending is our own (`ig-<uuid>`).
 *
 * A failure is a ChannelSendError named by Meta's numbers only: the token not accepted (190), the
 * 24-hour window closed (10/2534022), the app not allowed to write to people without a role on it
 * (200), the person not receiving messages (551) — lasting; "too many" (613, 4, HTTP 429) — passing;
 * no answer, a timeout or a 5xx — the outcome is unknown and the message is never sent again, as is
 * any failure after the first part went.
 */
export class InstagramGateway implements ChannelGateway {
  readonly channel = 'instagram' as const;

  constructor(
    private readonly client: Pick<InstagramClient, 'sendText' | 'sendImage' | 'senderAction'>,
  ) {}

  interpret(event: StoredChannelEvent): Promise<readonly ChannelUpdate[]> {
    const parsed = StoredEventSchema.safeParse(event.payload);
    if (event.event !== INSTAGRAM_MESSAGES_EVENT || !parsed.success) {
      return Promise.reject(new ChannelEventShapeError(event.id));
    }
    return Promise.resolve(
      parsed.data.entry.flatMap((entry) =>
        entry.messaging.map((item): ChannelUpdate => {
          const username = item[USERNAME_KEY];
          const replyTo = item.message.reply_to?.mid;
          return {
            kind: 'inbound',
            message: {
              channel: 'instagram',
              identities: [
                { kind: 'instagram', externalId: item.sender.id },
                ...(username === undefined
                  ? []
                  : [{ kind: 'instagram_username' as const, externalId: username }]),
              ],
              ...(username === undefined ? {} : { name: username }),
              externalId: item.message.mid,
              type: 'text',
              text: item.message.text,
              occurredAt: new Date(item.timestamp),
              ...(replyTo === undefined ? {} : { replyTo }),
            },
          };
        }),
      ),
    );
  }

  newMessageId(): Promise<string> {
    return Promise.resolve(`ig-${randomUUID()}`);
  }

  async prepare(message: OutgoingMessage, signal: AbortSignal): Promise<void> {
    const person = personOf(message);
    await this.client.senderAction(person, 'mark_seen', signal);
    await this.client.senderAction(person, 'typing_on', signal);
  }

  async presence(target: PresenceTarget, state: PresenceState, signal: AbortSignal): Promise<void> {
    const person = personOf(target);
    switch (state) {
      case 'read':
        await this.client.senderAction(person, 'mark_seen', signal);
        return;
      case 'typing':
        await this.client.senderAction(person, 'typing_on', signal);
        return;
      case 'paused':
        await this.client.senderAction(person, 'typing_off', signal);
        return;
    }
  }

  async abandon(
    message: Pick<OutgoingMessage, 'messageId' | 'numbers'>,
    signal: AbortSignal,
  ): Promise<void> {
    await this.client.senderAction(personOf(message), 'typing_off', signal);
  }

  async send(message: OutgoingMessage, signal: AbortSignal): Promise<void> {
    const person = personOf(message);
    const parts = splitText(message.text);
    if (message.image === undefined && parts.length === 0) {
      throw new ChannelSendError('the message has no text to send', false);
    }
    let sent = 0;
    try {
      if (message.image !== undefined) {
        await this.client.sendImage(person, message.image.url, signal);
        sent += 1;
      }
      for (const part of parts) {
        await this.client.sendText(person, part, signal);
        sent += 1;
      }
    } catch (error) {
      throw sendErrorOf(error, sent);
    }
  }

  fetchMedia(): Promise<MediaDownload> {
    return Promise.reject(
      new MediaUnavailableError('the quick test of Instagram fetches no files'),
    );
  }
}

/** The person a message goes to: the first address of the contact (its IGSID). */
function personOf(message: Pick<OutgoingMessage, 'numbers'>): string {
  const [igsid] = message.numbers;
  if (igsid === undefined) throw new ChannelSendError('the message has no address to go to', false);
  return igsid;
}

/** What a failure of a send means for the message, by Meta's numbers alone. */
export function sendErrorOf(error: unknown, sent: number): ChannelSendError {
  if (sent > 0) {
    // A part went: sending the message again would repeat it.
    return new ChannelSendError(
      `Instagram took ${sent} part(s) of the message, not the rest: ${describe(error)}`,
      false,
      true,
    );
  }
  if (!(error instanceof InstagramCallError) || error.status === undefined) {
    return new ChannelSendError(INSTAGRAM_NO_ANSWER, false, true);
  }
  const { status, metaCode: code, metaSubcode: subcode } = error;
  if (status >= 500) {
    return new ChannelSendError(`Instagram did not take the message: HTTP ${status}`, false, true);
  }
  if (code === 190) {
    return new ChannelSendError(
      'Instagram did not accept the access token (code 190): a new token is needed',
      false,
    );
  }
  if (code === 10 && subcode === 2534022) {
    return new ChannelSendError(
      'the 24-hour window is closed: Instagram takes no message now (code 10/2534022)',
      false,
    );
  }
  if (code === 200) {
    return new ChannelSendError(
      'the app may only message people with a role on it (not published / no advanced access; Instagram code 200)',
      false,
    );
  }
  if (code === 551) {
    return new ChannelSendError(
      'the person is not receiving messages from the account now (Instagram code 551)',
      false,
    );
  }
  if (code === 613 || code === 4 || status === 429) {
    return new ChannelSendError(`Instagram limits the rate of messages: ${describe(error)}`, true);
  }
  return new ChannelSendError(`Instagram refused the message: ${describe(error)}`, false);
}

/** The status and Meta's numbers of a failed call, or that there was no answer. */
function describe(error: unknown): string {
  if (!(error instanceof InstagramCallError) || error.status === undefined) return 'no answer';
  return (
    `HTTP ${error.status}` +
    (error.metaCode === undefined ? '' : `, code ${error.metaCode}`) +
    (error.metaSubcode === undefined ? '' : `/${error.metaSubcode}`)
  );
}
