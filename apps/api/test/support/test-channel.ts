import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  ChannelEventShapeError,
  type ChannelGateway,
  type ChannelUpdate,
  type MediaDownload,
  MediaUnavailableError,
  type OutgoingMessage,
  type PresenceState,
  type PresenceTarget,
  type StoredChannelEvent,
} from '../../src/channels/channel-gateway.js';
import { canonicalMessageId } from '../../src/channels/whatsapp/waha-ids.js';
import type { ContactIdentity } from '../../src/conversations/contact-policy.js';
import type { DeliveryStatus } from '../../src/conversations/message-changes.js';
import type { AccountId } from '../../src/db/schema.js';

/**
 * What an event of the test channel says (its payload, under `test`). Ids of messages go through
 * the canonical form of WhatsApp's ids, so a test can give them as WAHA does (`true_<chat>_<id>`).
 */
export type TestChannelEvent =
  | {
      kind: 'message';
      /** `customer` — the customer wrote it; `phone` — a manager, from the phone. */
      from: 'customer' | 'phone';
      phone?: string;
      lid?: string;
      id: string;
      text: string | null;
      at: string;
      name?: string;
      files?: { mimeType: string }[];
    }
  | { kind: 'edit'; id: string; text: string; at: string }
  | { kind: 'revoke'; id: string; at: string }
  | { kind: 'status'; id: string; status: DeliveryStatus; error?: string }
  | { kind: 'reaction'; id: string; emoji: string | null; at: string }
  | { kind: 'connected'; at: string }
  | { kind: 'unpaired'; at: string }
  | { kind: 'nothing' };

/**
 * The channel of the integration tests (stage 3, part 2): a ChannelGateway for `whatsapp` that
 * reads TestChannelEvent payloads, records what it sends, and serves the files a test gives it.
 * No network: WAHA's own gateway comes in part 3.
 */
export class TestChannel implements ChannelGateway {
  readonly channel = 'whatsapp' as const;
  /** Every message it was asked to send and took, in order. */
  readonly sent: OutgoingMessage[] = [];
  /** Every attempt, taken or not. */
  readonly attempts: OutgoingMessage[] = [];
  /** Failures the next attempts meet, one each, before any is taken. */
  readonly failures: Error[] = [];
  /** The ids `newMessageId` gives next, before random ones. */
  readonly nextIds: string[] = [];
  /** How many ids it gave. */
  idsGiven = 0;
  /** Files by `<event id>:<position>`. */
  readonly files = new Map<string, Buffer>();
  /** Runs inside `send`, before the message is taken: a test holds a send there. */
  beforeSend: (message: OutgoingMessage) => Promise<void> = () => Promise.resolve();
  /** Every message it showed typing for, in order. */
  readonly prepared: OutgoingMessage[] = [];
  /** Runs inside `prepare`; what it throws, `prepare` throws. */
  beforePrepare: (message: OutgoingMessage) => Promise<void> = () => Promise.resolve();
  /** Every reply whose typing it was told to stop, in order. */
  readonly abandoned: Pick<OutgoingMessage, 'messageId' | 'numbers'>[] = [];
  /** Every presence of an AI's turn it showed, in order (stage 4, part 4). */
  readonly presences: { conversationId: string; state: PresenceState; account: AccountId }[] = [];
  /** Runs inside `presence`, before it is recorded; what it throws, `presence` throws. */
  beforePresence: (state: PresenceState) => Promise<void> = () => Promise.resolve();

  /** When the channel was told its session works, each time. */
  readonly connections: Date[] = [];
  /** When the channel was told its session waits to be paired again, each time. */
  readonly unpairings: Date[] = [];

  interpret(event: StoredChannelEvent): Promise<readonly ChannelUpdate[]> {
    // A throw of `#read` becomes the promise's rejection, as for any async gateway.
    return new Promise((resolve) => resolve(this.#read(event)));
  }

  #read(event: StoredChannelEvent): readonly ChannelUpdate[] {
    const test = event.payload['test'] as TestChannelEvent | undefined;
    const canonical = (id: string) => {
      const found = canonicalMessageId(id);
      if (found === undefined) throw new ChannelEventShapeError(event.id);
      return found;
    };
    switch (test?.kind) {
      case 'message': {
        const identities: ContactIdentity[] = [
          ...(test.phone === undefined ? [] : [{ kind: 'phone' as const, externalId: test.phone }]),
          ...(test.lid === undefined ? [] : [{ kind: 'lid' as const, externalId: test.lid }]),
        ];
        const message = {
          channel: this.channel,
          identities,
          externalId: canonical(test.id),
          type:
            test.files === undefined
              ? ('text' as const)
              : test.files[0]?.mimeType.startsWith('audio/') === true
                ? ('audio' as const)
                : ('image' as const),
          text: test.text,
          occurredAt: new Date(test.at),
          attachments: test.files?.map((file) => ({ mimeType: file.mimeType })),
        };
        return test.from === 'customer'
          ? [{ kind: 'inbound', message: { ...message, name: test.name } }]
          : [{ kind: 'from-phone', message }];
      }
      case 'edit':
        return [
          {
            kind: 'edit',
            ref: { channel: this.channel, externalId: canonical(test.id) },
            text: test.text,
            editedAt: new Date(test.at),
          },
        ];
      case 'revoke':
        return [
          {
            kind: 'revoke',
            ref: { channel: this.channel, externalId: canonical(test.id) },
            revokedAt: new Date(test.at),
          },
        ];
      case 'status':
        return [
          {
            kind: 'status',
            ref: { channel: this.channel, externalId: canonical(test.id) },
            status: test.status,
            ...(test.error === undefined ? {} : { error: test.error }),
          },
        ];
      case 'reaction':
        return [
          {
            kind: 'reaction',
            ref: { channel: this.channel, externalId: canonical(test.id) },
            emoji: test.emoji,
            reactedAt: new Date(test.at),
          },
        ];
      case 'connected':
        return [{ kind: 'connected', at: new Date(test.at) }];
      case 'unpaired':
        return [{ kind: 'unpaired', at: new Date(test.at) }];
      case 'nothing':
        return [];
      default:
        throw new ChannelEventShapeError(event.id);
    }
  }

  connected(at: Date): Promise<void> {
    this.connections.push(at);
    return Promise.resolve();
  }

  unpaired(at: Date): Promise<void> {
    this.unpairings.push(at);
    return Promise.resolve();
  }

  newMessageId(): Promise<string> {
    this.idsGiven += 1;
    return Promise.resolve(
      this.nextIds.shift() ?? `3EB0${randomBytes(8).toString('hex').toUpperCase()}`,
    );
  }

  async prepare(message: OutgoingMessage): Promise<void> {
    await this.beforePrepare(message);
    this.prepared.push(message);
  }

  async presence(target: PresenceTarget, state: PresenceState): Promise<void> {
    await this.beforePresence(state);
    // Unset is the first number, as the gateway reads it (stage 10, part 54).
    this.presences.push({
      conversationId: target.conversationId,
      state,
      account: target.account ?? 1,
    });
  }

  abandon(message: Pick<OutgoingMessage, 'messageId' | 'numbers'>): Promise<void> {
    this.abandoned.push(message);
    return Promise.resolve();
  }

  async send(message: OutgoingMessage): Promise<void> {
    this.attempts.push(message);
    await this.beforeSend(message);
    const failure = this.failures.shift();
    if (failure !== undefined) throw failure;
    this.sent.push(message);
  }

  fetchMedia(event: StoredChannelEvent, position: number): Promise<MediaDownload> {
    const file = this.files.get(`${event.id}:${position}`);
    if (file === undefined) {
      return Promise.reject(new MediaUnavailableError('the channel no longer has the file'));
    }
    return Promise.resolve({
      stream: Readable.from([file]),
      mimeType: 'image/jpeg',
      size: file.length,
    });
  }
}
