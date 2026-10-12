import type { DeliveryFailuresQuery, DeliveryFailuresResponse } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { conversations, customers, managers, messages } from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';

/**
 * The failures of message delivery (stage 3, part 6): the outgoing messages that ended `failed`,
 * newest first, page by page by the index of sending (`messages (status, occurred_at) WHERE
 * direction = 'out'`, migration 0014). The reason is the one stored with the message (message.send,
 * the channel's status): a sentence about the channel, never the customer's data or the text.
 */
@Injectable()
export class DeliveryFailures {
  constructor(@InjectDb() private readonly db: Db) {}

  async page(query: DeliveryFailuresQuery): Promise<DeliveryFailuresResponse> {
    const rows = await withoutCustomerData('read the failures of delivery', () =>
      this.db
        .select({
          messageId: messages.id,
          conversationId: messages.conversationId,
          customerName: customers.name,
          customerPhone: customers.phone,
          author: messages.author,
          managerName: managers.name,
          error: messages.error,
          occurredAt: messages.occurredAt,
          cursorMicros: microsOf(messages.occurredAt),
        })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .innerJoin(customers, eq(customers.id, conversations.customerId))
        .leftJoin(managers, eq(managers.id, messages.managerId))
        .where(
          and(
            eq(messages.direction, 'out'),
            eq(messages.status, 'failed'),
            query.before === undefined
              ? undefined
              : olderThan(messages.occurredAt, messages.id, readTimeCursor(query.before)),
          ),
        )
        .orderBy(desc(messages.occurredAt), desc(messages.id))
        // One more than asked: whether an older page exists, without counting.
        .limit(query.limit + 1),
    );
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      failures: page.map((row) => ({
        messageId: row.messageId,
        conversationId: row.conversationId,
        customer: { name: row.customerName, phone: row.customerPhone },
        author: row.author,
        managerName: row.managerName,
        error: row.error,
        occurredAt: row.occurredAt.toISOString(),
      })),
      nextBefore:
        rows.length > query.limit && last !== undefined
          ? writeTimeCursor({ micros: last.cursorMicros, id: last.messageId })
          : null,
    };
  }
}
