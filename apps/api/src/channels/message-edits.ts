import { EDIT_WINDOW_MINUTES } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ContactPolicy } from '../conversations/contact-policy.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
import { MessageChanges } from '../conversations/message-changes.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { conversations, customerIdentities, type MessageStatus, messages } from '../db/schema.js';
import { sessionClient, type WahaClient } from './whatsapp/waha-client.js';
import { chatIdOfAddress } from './whatsapp/waha-ids.js';
import { WAHA_CLIENT } from './whatsapp/waha.providers.js';

/** The longest the edit waits for WAHA: a manager waits for the answer. */
export const EDIT_TIMEOUT_MS = 10_000;
/** How long after it went a message can be edited (WhatsApp's own limit). */
export const EDIT_WINDOW_MS = EDIT_WINDOW_MINUTES * 60_000;

/** The statuses of a message that went out: only such a one is edited. */
const GONE_OUT: readonly MessageStatus[] = ['sent', 'delivered', 'read'];

/** An edit a manager asks for: the new text of their own message. */
export interface MessageEdit {
  conversationId: string;
  messageId: string;
  managerId: string;
  text: string;
}

/**
 * What became of an edit: `edited` — WhatsApp took it and the message shows it; `unchanged` — the
 * text is the same; `missing` — no such message in the conversation; `not-editable` — not the
 * manager's own text from the panel, not gone out yet, deleted, or older than EDIT_WINDOW_MS;
 * `refused` — the contact is no longer on the allow-list; `not-configured` — WhatsApp is not
 * configured; `failed` — WAHA did not take it (the message is as it was).
 */
export type EditOutcome =
  'edited' | 'unchanged' | 'missing' | 'not-editable' | 'refused' | 'not-configured' | 'failed';

/**
 * A manager edits their own message from the panel (stage 3, live fixes): WhatsApp lets the
 * sender edit a text within 15 minutes, and the customer sees it marked edited. The edit goes to
 * WAHA at once — the manager waits for the answer — and only to the contact's first listed number,
 * the one replies go to, the message named as WAHA names our own (`true_<chat>_<id>`); WAHA took
 * it, the message gets the new text and the old one goes to its
 * history, as an edit of the customer's does (MessageChanges.recordEdit: the echo of the edit WAHA
 * sends back changes nothing then). Nothing goes to WAHA for a message that cannot be edited. The
 * log and the errors name our ids only.
 */
@Injectable()
export class MessageEdits {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    private readonly policy: ContactPolicy,
    private readonly changes: MessageChanges,
    @InjectPinoLogger(MessageEdits.name) private readonly logger: PinoLogger,
  ) {}

  async edit(edit: MessageEdit, now = new Date()): Promise<EditOutcome> {
    const [message] = await withoutCustomerData('read a message', () =>
      this.db
        .select({
          conversationId: messages.conversationId,
          channel: messages.channel,
          account: messages.account,
          author: messages.author,
          managerId: messages.managerId,
          type: messages.type,
          text: messages.text,
          status: messages.status,
          deletedAt: messages.deletedAt,
          externalId: messages.externalId,
          occurredAt: messages.occurredAt,
          customerId: conversations.customerId,
        })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(eq(messages.id, edit.messageId)),
    );
    if (message === undefined || message.conversationId !== edit.conversationId) return 'missing';
    if (
      message.author !== 'manager' ||
      message.managerId !== edit.managerId ||
      message.type !== 'text' ||
      !GONE_OUT.includes(message.status) ||
      message.deletedAt !== null ||
      message.externalId === null ||
      now.getTime() - message.occurredAt.getTime() > EDIT_WINDOW_MS
    ) {
      return 'not-editable';
    }
    if (message.text === edit.text) return 'unchanged';
    const identities = await withoutCustomerData('read the contact of a message', () =>
      this.db
        .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.customerId, message.customerId),
            eq(customerIdentities.channel, message.channel),
          ),
        ),
    );
    const [number] = await this.policy.listedNumbers(message.channel, identities);
    if (number === undefined) return 'refused';
    if (this.client === null) return 'not-configured';
    try {
      const chatId = chatIdOfAddress(number);
      // Through the session of the number the message went from (stage 10, part 54).
      await sessionClient(this.client, message.account).editMessage(
        chatId,
        `true_${chatId}_${message.externalId}`,
        edit.text,
        AbortSignal.timeout(EDIT_TIMEOUT_MS),
      );
    } catch (error) {
      this.logger.warn(
        { messageId: edit.messageId, reason: describeError(error) },
        'message not edited',
      );
      return 'failed';
    }
    await this.changes.recordEdit(
      { channel: message.channel, account: message.account, externalId: message.externalId },
      edit.text,
      now,
    );
    this.logger.info({ messageId: edit.messageId }, 'message edited');
    return 'edited';
  }
}
