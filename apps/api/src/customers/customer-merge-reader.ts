import {
  CUSTOMER_MERGE_CANDIDATES,
  type CustomerMergeCandidates,
  type CustomerMergePreview,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type Channel,
  conversations,
  customerIdentities,
  customerNotes,
  customers,
  customerTags,
  DEAL_IS_OPEN,
  deals,
  leads,
} from '../db/schema.js';
import { searchOf } from './customer-search.js';
import { keptDeal, mergeRefusal, notCustomerDropped } from './customer-merge-rules.js';

type CustomerRow = typeof customers.$inferSelect;

const viewOf = (row: CustomerRow) => ({
  id: row.id,
  name: row.name,
  manualName: row.manualName,
  phone: row.phone,
  contactName: row.contactName,
  whatsappName: row.whatsappName,
  avatarUrl: avatarUrlOf(row.id, row.avatarKey, row.profileCheckedAt),
  erasedAt: row.erasedAt?.toISOString() ?? null,
});

/**
 * What the window of a merge shows (stage 8, part 9): nothing is locked, the merge checks it all
 * again. The search offers what the search of the deals finds already, to the same people.
 */
@Injectable()
export class CustomerMergeReader {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Undefined when either customer is not there. */
  async preview(id: string, otherId: string): Promise<CustomerMergePreview | undefined> {
    return withoutCustomerData('read a merge of customers', async () => {
      const [survivor, other] = await Promise.all([this.#party(id), this.#party(otherId)]);
      if (survivor === undefined || other === undefined) return undefined;
      const [mine, theirs] = await Promise.all([this.#openDeal(id), this.#openDeal(otherId)]);
      const kept = mine !== undefined && theirs !== undefined ? keptDeal(mine, theirs) : undefined;
      const closed = kept === undefined ? undefined : kept === mine ? theirs : mine;
      return {
        survivor: survivor.party,
        other: other.party,
        refusal: mergeRefusal(survivor.side, other.side),
        tagsAfter: new Set([...survivor.side.tags, ...other.side.tags]).size,
        notCustomerDropped: notCustomerDropped(survivor.row, other.row),
        openDeals:
          kept === undefined || closed === undefined
            ? null
            : {
                keptId: kept.id,
                keptStage: kept.stage,
                closedId: closed.id,
                closedStage: closed.stage,
              },
      };
    });
  }

  /** Who the other customer can be: never the erased, never the customer itself. */
  async candidates(id: string, q: string): Promise<CustomerMergeCandidates> {
    return withoutCustomerData('search for a customer to merge', async () => {
      const rows = await this.db
        .select()
        .from(customers)
        .where(and(ne(customers.id, id), isNull(customers.erasedAt), searchOf(q)))
        .orderBy(desc(customers.updatedAt), asc(customers.id))
        .limit(CUSTOMER_MERGE_CANDIDATES);
      if (rows.length === 0) return { items: [] };
      const chats = await this.db
        .select({ customerId: conversations.customerId, channel: conversations.channel })
        .from(conversations)
        .where(
          inArray(
            conversations.customerId,
            rows.map((row) => row.id),
          ),
        );
      return {
        items: rows.map((row) => ({
          customer: viewOf(row),
          channels: [
            ...new Set(
              chats.filter((chat) => chat.customerId === row.id).map((chat) => chat.channel),
            ),
          ].sort(),
        })),
      };
    });
  }

  async #openDeal(customerId: string) {
    const [open] = await this.db
      .select({ id: deals.id, stage: deals.stage, createdAt: deals.createdAt })
      .from(deals)
      .where(and(eq(deals.customerId, customerId), DEAL_IS_OPEN))
      .limit(1);
    return open;
  }

  async #party(id: string) {
    const [row] = await this.db.select().from(customers).where(eq(customers.id, id));
    if (row === undefined) return undefined;
    const [chats, identities, tags, leadCount, dealCount, noteCount] = await Promise.all([
      this.db
        .select({ channel: conversations.channel })
        .from(conversations)
        .where(eq(conversations.customerId, id)),
      this.db
        .select({ channel: customerIdentities.channel })
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, id)),
      this.db
        .select({ tag: customerTags.tag })
        .from(customerTags)
        .where(eq(customerTags.customerId, id)),
      this.db.$count(leads, eq(leads.customerId, id)),
      this.db.$count(deals, eq(deals.customerId, id)),
      this.db.$count(customerNotes, eq(customerNotes.customerId, id)),
    ]);
    const channels: Channel[] = [
      ...new Set([...chats, ...identities].map((item) => item.channel)),
    ].sort();
    return {
      row,
      side: {
        id: row.id,
        erasedAt: row.erasedAt,
        phone: row.phone,
        channels,
        tags: tags.map((item) => item.tag),
      },
      party: {
        customer: viewOf(row),
        channels,
        conversations: chats.length,
        leads: leadCount,
        deals: dealCount,
        notes: noteCount,
        tags: tags.length,
      },
    };
  }
}
